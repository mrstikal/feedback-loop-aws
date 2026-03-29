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
import { isCriticalAlertsEnabled } from './feature-flags.js';
import { writeAnalyzerAuditLog } from './audit-log.js';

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

interface BatchFeedbackEventDetail {
  records: FeedbackEventDetail[];
}

const logger = pino({ name: 'feedback-analyzer', level: process.env.LOG_LEVEL ?? 'info' });

const SENTIMENT_CRITICAL_THRESHOLD = 20;

interface HandlerDependencies {
  hasAnalysisForFeedback: (feedbackId: string) => Promise<boolean>;
  analyzeFeedback: (input: { message: string; source: string }) => Promise<{
    sentimentScore: number;
    sentimentBucket: 'LOW' | 'MEDIUM' | 'HIGH';
    category: string;
    keywords: string[];
    summary: string;
    modelId: string;
  }>;
  storeFeedbackAndAnalysis: (
    feedback: FeedbackRecord,
    analysis: AnalysisRecord,
  ) => Promise<void>;
  publishCriticalAlert: (alert: {
    feedbackId: string;
    customerId: string;
    sentimentScore: number;
    category: string;
    message: string;
    source: string;
    analyzedAt: string;
  }) => Promise<void>;
  isCriticalAlertsEnabled: () => boolean;
  writeAuditLog?: (entry: {
    feedbackId: string;
    correlationId: string;
    sentimentScore: number;
    sentimentBucket: 'LOW' | 'MEDIUM' | 'HIGH';
    category: string;
    criticalAlertSent: boolean;
    analyzedAt: string;
  }) => Promise<void>;
  now: () => string;
}

export const createHandler =
  (deps: HandlerDependencies) =>
  async (
    event: EventBridgeEvent<'FeedbackReceived', FeedbackEventDetail | BatchFeedbackEventDetail>,
  ) => {
    const records = 'records' in event.detail ? event.detail.records : [event.detail];

    await Promise.all(
      records.map(async (detail) => {
        const correlationId = detail.correlationId || event.id;

        if (await deps.hasAnalysisForFeedback(detail.feedbackId)) {
          logger.info({
            msg: 'Skipping duplicate feedback analysis',
            correlationId,
            feedbackId: detail.feedbackId,
          });
          return;
        }

        const analysis = await deps.analyzeFeedback({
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
          analyzedAt: deps.now(),
          source: detail.source,
          sentimentScore: analysis.sentimentScore,
          sentimentBucket: analysis.sentimentBucket,
          category: analysis.category,
          keywords: analysis.keywords,
          summary: analysis.summary,
          modelId: analysis.modelId,
        };

        await deps.storeFeedbackAndAnalysis(feedbackRecord, analysisRecord);

        let criticalAlertSent = false;
        if (
          deps.isCriticalAlertsEnabled() &&
          analysis.sentimentScore < SENTIMENT_CRITICAL_THRESHOLD
        ) {
          await deps.publishCriticalAlert({
            feedbackId: detail.feedbackId,
            customerId: detail.customerId,
            sentimentScore: analysis.sentimentScore,
            category: analysis.category,
            message: detail.message,
            source: detail.source,
            analyzedAt: analysisRecord.analyzedAt,
          });
          criticalAlertSent = true;
        }

        if (deps.writeAuditLog) {
          try {
            await deps.writeAuditLog({
              feedbackId: detail.feedbackId,
              correlationId,
              sentimentScore: analysis.sentimentScore,
              sentimentBucket: analysis.sentimentBucket,
              category: analysis.category,
              criticalAlertSent,
              analyzedAt: analysisRecord.analyzedAt,
            });
          } catch (auditError) {
            logger.warn({
              msg: 'Audit log write failed',
              feedbackId: detail.feedbackId,
              correlationId,
              error: auditError instanceof Error ? auditError.message : String(auditError),
            });
          }
        }

        logger.info({
          msg: 'Feedback analyzed',
          correlationId,
          feedbackId: detail.feedbackId,
          sentimentScore: analysis.sentimentScore,
          sentimentBucket: analysis.sentimentBucket,
          category: analysis.category,
        });
      })
    );
  };

export const handler = createHandler({
  hasAnalysisForFeedback,
  analyzeFeedback,
  storeFeedbackAndAnalysis,
  publishCriticalAlert,
  isCriticalAlertsEnabled,
  writeAuditLog: writeAnalyzerAuditLog,
  now: () => new Date().toISOString(),
});
