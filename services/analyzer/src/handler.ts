import type { EventBridgeEvent } from 'aws-lambda';
import pino from 'pino';
import { analyzeFeedback } from './bedrock-client.js';
import {
  storeFeedbackAndAnalysis,
  hasAnalysisForFeedback,
  type FeedbackRecord,
  type AnalysisRecord,
} from './dynamodb-client.js';
import { publishCriticalAlert } from './notifications.js';

interface FeedbackEventDetail {
  feedbackId: string;
  customerId: string;
  source: string;
  message: string;
  metadata?: Record<string, string>;
  createdAt: string;
  correlationId: string;
  ingestedAt: string;
}

const logger = pino({ name: 'feedback-analyzer', level: process.env.LOG_LEVEL ?? 'info' });

const SENTIMENT_CRITICAL_THRESHOLD = 20;

export const handler = async (event: EventBridgeEvent<'FeedbackReceived', FeedbackEventDetail>) => {
  const detail = event.detail;
  const correlationId = detail.correlationId || event.id;

  if (await hasAnalysisForFeedback(detail.feedbackId)) {
    logger.info({ msg: 'Skipping duplicate feedback analysis', correlationId, feedbackId: detail.feedbackId });
    return;
  }

  const analysis = await analyzeFeedback({
    message: detail.message,
    source: detail.source,
  });

  const feedbackRecord: FeedbackRecord = {
    feedbackId: detail.feedbackId,
    customerId: detail.customerId,
    source: detail.source,
    message: detail.message,
    metadata: detail.metadata ?? {},
    createdAt: detail.createdAt,
  };

  const analysisRecord: AnalysisRecord = {
    feedbackId: detail.feedbackId,
    analyzedAt: new Date().toISOString(),
    sentimentScore: analysis.sentimentScore,
    sentimentBucket: analysis.sentimentBucket,
    category: analysis.category,
    keywords: analysis.keywords,
    summary: analysis.summary,
    modelId: analysis.modelId,
  };

  await storeFeedbackAndAnalysis(feedbackRecord, analysisRecord);

  if (analysis.sentimentScore < SENTIMENT_CRITICAL_THRESHOLD) {
    await publishCriticalAlert({
      feedbackId: detail.feedbackId,
      customerId: detail.customerId,
      sentimentScore: analysis.sentimentScore,
      category: analysis.category,
      message: detail.message,
      source: detail.source,
      analyzedAt: analysisRecord.analyzedAt,
    });
  }

  logger.info({
    msg: 'Feedback analyzed',
    correlationId,
    feedbackId: detail.feedbackId,
    sentimentScore: analysis.sentimentScore,
    sentimentBucket: analysis.sentimentBucket,
    category: analysis.category,
  });
};
