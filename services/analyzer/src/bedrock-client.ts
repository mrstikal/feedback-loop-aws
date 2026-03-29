import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { ComprehendClient, DetectSentimentCommand } from '@aws-sdk/client-comprehend';
import { createHash } from 'crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import pino from 'pino';
import { buildPrompt } from './prompt-engineer.js';

const bedrockClient = new BedrockRuntimeClient({});
const comprehendClient = new ComprehendClient({});
const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const logger = pino({ name: 'bedrock-client', level: process.env.LOG_LEVEL ?? 'info' });
const CACHE_TTL_SECONDS = Number.parseInt(process.env.BEDROCK_CACHE_TTL_SECONDS ?? '86400', 10);

interface AnalyzeFeedbackInput {
  message: string;
  source: string;
}

interface AnalyzeFeedbackResult {
  sentimentScore: number;
  sentimentBucket: 'LOW' | 'MEDIUM' | 'HIGH';
  category: string;
  keywords: string[];
  summary: string;
  modelId: string;
}

interface LlmResponse {
  sentimentScore: number;
  category: string;
  keywords: string[];
  summary: string;
}

interface CacheItem {
  sentimentScore: number;
  sentimentBucket: 'LOW' | 'MEDIUM' | 'HIGH';
  category: string;
  keywords: string[];
  summary: string;
  modelId: string;
}

const heuristicAnalysis = (message: string): Omit<AnalyzeFeedbackResult, 'modelId'> => {
  const lower = message.toLowerCase();
  const negativeSignals = [
    'refund',
    'angry',
    'broken',
    'bad',
    'slow',
    'issue',
    'problem',
    'charged',
    'urgent',
    'cannot',
    'failed',
  ];
  const positiveSignals = ['great', 'excellent', 'love', 'fast', 'good', 'awesome', 'thanks'];

  let score = 50;
  for (const token of positiveSignals) {
    if (lower.includes(token)) score += 8;
  }
  for (const token of negativeSignals) {
    if (lower.includes(token)) score -= 10;
  }
  score = Math.max(0, Math.min(100, score));

  const category = lower.includes('refund') || lower.includes('charged')
    ? 'billing'
    : lower.includes('support')
      ? 'support'
      : lower.includes('shipping')
        ? 'shipping'
        : lower.includes('security')
          ? 'security'
          : 'other';

  const keywords = lower
    .replace(/[^a-z0-9\\s]/g, ' ')
    .split(/\\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 8);

  return {
    sentimentScore: score,
    sentimentBucket: mapSentimentBucket(score),
    category,
    keywords,
    summary: message.slice(0, 120),
  };
};

const mapSentimentBucket = (score: number): 'LOW' | 'MEDIUM' | 'HIGH' => {
  if (score < 20) return 'LOW';
  if (score < 70) return 'MEDIUM';
  return 'HIGH';
};

const mapComprehendSentiment = (sentiment?: string): number => {
  switch (sentiment) {
    case 'POSITIVE':
      return 85;
    case 'MIXED':
      return 50;
    case 'NEGATIVE':
      return 15;
    default:
      return 40;
  }
};

const analyzeWithComprehend = async (
  input: AnalyzeFeedbackInput,
  modelId: string,
): Promise<AnalyzeFeedbackResult> => {
  const response = await comprehendClient.send(
    new DetectSentimentCommand({
      LanguageCode: 'en',
      Text: input.message.slice(0, 5000),
    }),
  );
  const sentimentScore = mapComprehendSentiment(response.Sentiment);
  const heuristic = heuristicAnalysis(input.message);
  return {
    sentimentScore,
    sentimentBucket: mapSentimentBucket(sentimentScore),
    category: heuristic.category,
    keywords: heuristic.keywords,
    summary: heuristic.summary,
    modelId: `${modelId}:comprehend-fallback`,
  };
};

const cacheEnabled = (): boolean => process.env.BEDROCK_CACHE_ENABLED !== 'false';

const cacheKeyFor = (input: AnalyzeFeedbackInput): string => {
  const canonical = JSON.stringify({
    source: input.source.trim().toLowerCase(),
    message: input.message.trim().toLowerCase(),
  });
  return createHash('sha256').update(canonical).digest('hex');
};

const getCachedResult = async (tableName: string, key: string): Promise<CacheItem | null> => {
  const result = await docClient.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `CACHE#${key}`,
        SK: 'RESULT',
      },
    }),
  );
  if (!result.Item) {
    return null;
  }
  return {
    sentimentScore: Number(result.Item.sentimentScore),
    sentimentBucket: result.Item.sentimentBucket as 'LOW' | 'MEDIUM' | 'HIGH',
    category: String(result.Item.category),
    keywords: Array.isArray(result.Item.keywords) ? result.Item.keywords.map((k) => String(k)) : [],
    summary: String(result.Item.summary ?? ''),
    modelId: String(result.Item.modelId ?? 'cached-model'),
  };
};

const putCachedResult = async (tableName: string, key: string, value: CacheItem): Promise<void> => {
  const now = Math.floor(Date.now() / 1000);
  await docClient.send(
    new PutCommand({
      TableName: tableName,
      Item: {
        PK: `CACHE#${key}`,
        SK: 'RESULT',
        EntityType: 'CACHE',
        CreatedAt: new Date().toISOString(),
        ...value,
        ttl: now + CACHE_TTL_SECONDS,
      },
    }),
  );
};

export const analyzeFeedback = async (
  input: AnalyzeFeedbackInput,
): Promise<AnalyzeFeedbackResult> => {
  const modelId = process.env.BEDROCK_MODEL_ID;
  if (!modelId) {
    throw new Error('Missing BEDROCK_MODEL_ID environment variable');
  }
  const guardrailIdentifier = process.env.BEDROCK_GUARDRAIL_ID;
  const guardrailVersion = process.env.BEDROCK_GUARDRAIL_VERSION;
  const tableName = process.env.TABLE_NAME;
  const useCache = cacheEnabled() && Boolean(tableName);
  const cacheKey = useCache ? cacheKeyFor(input) : '';

  if (useCache && tableName) {
    const cached = await getCachedResult(tableName, cacheKey);
    if (cached) {
      logger.info({ msg: 'Bedrock cache hit', cacheKey });
      return {
        ...cached,
        modelId: `${cached.modelId}:cache`,
      };
    }
    logger.info({ msg: 'Bedrock cache miss', cacheKey });
  }

  const command = new InvokeModelCommand({
    modelId,
    guardrailIdentifier,
    guardrailVersion,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 350,
      temperature: 0,
      system:
        'You are a feedback classifier. Return strict JSON only. Reject unsafe content in category as security_violation.',
      messages: [{ role: 'user', content: [{ type: 'text', text: buildPrompt(input.message, input.source) }] }],
    }),
  });

  const maxAttempts = Number.parseInt(process.env.BEDROCK_MAX_ATTEMPTS ?? '3', 10);
  const baseDelayMs = Number.parseInt(process.env.BEDROCK_RETRY_BASE_MS ?? '500', 10);
  let attempt = 1;

  while (attempt <= Math.max(1, maxAttempts)) {
    try {
      const response = await bedrockClient.send(command);
      if (!response.body) {
        throw new Error('Bedrock returned empty response body');
      }

      const payload = JSON.parse(new TextDecoder().decode(response.body));
      const text = payload.content?.[0]?.text;
      if (!text) {
        throw new Error('Bedrock returned no textual content');
      }

      const parsed = JSON.parse(text) as LlmResponse;
      const sentimentScore = Math.max(0, Math.min(100, Math.round(parsed.sentimentScore)));

      const analyzed: AnalyzeFeedbackResult = {
        sentimentScore,
        sentimentBucket: mapSentimentBucket(sentimentScore),
        category: parsed.category || 'uncategorized',
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
        summary: parsed.summary || '',
        modelId,
      };
      if (useCache && tableName) {
        await putCachedResult(tableName, cacheKey, analyzed);
      }
      return analyzed;
    } catch (error) {
      const isRetryable = error instanceof Error &&
        (error.name === 'ThrottlingException' ||
         error.name === 'ServiceUnavailableException' ||
         error.name === 'InternalServerException' ||
         error.message.includes('5xx') ||
         error.message.includes('timeout'));

      if (!isRetryable || attempt >= maxAttempts) {
        break;
      }

      const delayMs = baseDelayMs * 2 ** (attempt - 1);
      logger.warn({
        msg: 'Retrying Bedrock invocation',
        attempt,
        maxAttempts,
        delayMs,
        reason: error instanceof Error ? error.message : String(error),
      });
      await new Promise(resolve => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }

  const useComprehendFallback = process.env.ENABLE_COMPREHEND_FALLBACK === 'true';
  const analyzed: AnalyzeFeedbackResult = useComprehendFallback
    ? await analyzeWithComprehend(input, modelId).catch(() => ({
        ...heuristicAnalysis(input.message),
        modelId: `${modelId}:fallback`,
      }))
    : {
        ...heuristicAnalysis(input.message),
        modelId: `${modelId}:fallback`,
      };
  if (useCache && tableName) {
    await putCachedResult(tableName, cacheKey, analyzed);
  }
  return analyzed;
};
