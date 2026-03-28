import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { buildPrompt } from './prompt-engineer.js';

const bedrockClient = new BedrockRuntimeClient({});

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

const mapSentimentBucket = (score: number): 'LOW' | 'MEDIUM' | 'HIGH' => {
  if (score < 20) return 'LOW';
  if (score < 70) return 'MEDIUM';
  return 'HIGH';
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

  return {
    sentimentScore,
    sentimentBucket: mapSentimentBucket(sentimentScore),
    category: parsed.category || 'uncategorized',
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
    summary: parsed.summary || '',
    modelId,
  };
};
