import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler as createIngestionHandler } from '../../services/ingestion/src/handler.ts';
import { createHandler as createAnalyzerHandler } from '../../services/analyzer/src/handler.ts';

test('feedback flows from ingestion to analyzer and triggers critical path', async () => {
  const publishedEvents: Array<Record<string, unknown>> = [];
  const storedAnalysis: Array<Record<string, unknown>> = [];
  const alerts: Array<Record<string, unknown>> = [];

  const ingestionHandler = createIngestionHandler({
    publishEvent: async (input) => {
      publishedEvents.push(input as unknown as Record<string, unknown>);
    },
    now: () => '2026-03-29T00:00:00.000Z',
    uuid: () => 'generated-feedback-id',
  });

  const analyzerHandler = createAnalyzerHandler({
    hasAnalysisForFeedback: async () => false,
    analyzeFeedback: async () => ({
      sentimentScore: 15,
      sentimentBucket: 'LOW',
      category: 'billing',
      keywords: ['refund', 'charged'],
      summary: 'Customer requests urgent refund.',
      modelId: 'test-model',
    }),
    storeFeedbackAndAnalysis: async (feedback, analysis) => {
      storedAnalysis.push({ feedback, analysis });
    },
    publishCriticalAlert: async (alert) => {
      alerts.push(alert);
    },
    isCriticalAlertsEnabled: () => true,
    now: () => '2026-03-29T00:00:01.000Z',
  });

  const ingestionResponse = await ingestionHandler({
    headers: {},
    requestContext: { requestId: 'req-e2e' },
    body: JSON.stringify({
      customerId: 'customer-1',
      source: 'mobile-app',
      message: 'I was charged twice, refund immediately',
    }),
  } as never);

  assert.equal(ingestionResponse.statusCode, 200);
  assert.equal(publishedEvents.length, 1);

  const detail = (publishedEvents[0].detail ?? {}) as Record<string, string>;
  await analyzerHandler({
    id: 'event-e2e',
    detail: {
      feedbackId: detail.feedbackId,
      customerId: detail.customerId,
      source: detail.source,
      message: detail.message,
      createdAt: detail.createdAt,
      correlationId: detail.correlationId,
      ingestedAt: detail.ingestedAt,
    },
  } as never);

  assert.equal(storedAnalysis.length, 1);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].category, 'billing');
});
