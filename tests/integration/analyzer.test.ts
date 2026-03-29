import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../services/analyzer/src/handler.ts';

test('analyzer skips duplicate feedback', async () => {
  let analyzedCalled = false;
  const handler = createHandler({
    hasAnalysisForFeedback: async () => true,
    analyzeFeedback: async () => {
      analyzedCalled = true;
      return {
        sentimentScore: 90,
        sentimentBucket: 'HIGH',
        category: 'praise',
        keywords: [],
        summary: 'ok',
        modelId: 'model',
      };
    },
    storeFeedbackAndAnalysis: async () => undefined,
    publishCriticalAlert: async () => undefined,
    isCriticalAlertsEnabled: () => true,
    now: () => '2026-03-29T00:00:00.000Z',
  });

  await handler({
    id: 'event-1',
    detail: {
      feedbackId: 'f-1',
      customerId: 'c-1',
      source: 'web',
      message: 'great',
      createdAt: '2026-03-29T00:00:00.000Z',
      correlationId: 'corr-1',
      ingestedAt: '2026-03-29T00:00:00.000Z',
    },
  } as never);

  assert.equal(analyzedCalled, false);
});

test('analyzer publishes critical alert for low sentiment', async () => {
  let alertPublished = false;
  let stored = false;
  const handler = createHandler({
    hasAnalysisForFeedback: async () => false,
    analyzeFeedback: async () => ({
      sentimentScore: 10,
      sentimentBucket: 'LOW',
      category: 'billing',
      keywords: ['refund'],
      summary: 'critical',
      modelId: 'model',
    }),
    storeFeedbackAndAnalysis: async () => {
      stored = true;
    },
    publishCriticalAlert: async () => {
      alertPublished = true;
    },
    isCriticalAlertsEnabled: () => true,
    now: () => '2026-03-29T00:01:00.000Z',
  });

  await handler({
    id: 'event-2',
    detail: {
      feedbackId: 'f-2',
      customerId: 'c-2',
      source: 'web',
      message: 'I need refund now',
      createdAt: '2026-03-29T00:00:00.000Z',
      correlationId: 'corr-2',
      ingestedAt: '2026-03-29T00:00:00.000Z',
    },
  } as never);

  assert.equal(stored, true);
  assert.equal(alertPublished, true);
});

test('analyzer supports batch event detail records', async () => {
  let processed = 0;
  const handler = createHandler({
    hasAnalysisForFeedback: async () => false,
    analyzeFeedback: async () => ({
      sentimentScore: 75,
      sentimentBucket: 'HIGH',
      category: 'praise',
      keywords: [],
      summary: 'good',
      modelId: 'model',
    }),
    storeFeedbackAndAnalysis: async () => {
      processed += 1;
    },
    publishCriticalAlert: async () => undefined,
    isCriticalAlertsEnabled: () => true,
    now: () => '2026-03-29T00:02:00.000Z',
  });

  await handler({
    id: 'event-batch',
    detail: {
      records: [
        {
          feedbackId: 'f-b1',
          customerId: 'c-b1',
          source: 'web',
          message: 'great app',
          createdAt: '2026-03-29T00:00:00.000Z',
          correlationId: 'corr-b1',
          ingestedAt: '2026-03-29T00:00:00.000Z',
        },
        {
          feedbackId: 'f-b2',
          customerId: 'c-b2',
          source: 'web',
          message: 'excellent support',
          createdAt: '2026-03-29T00:00:00.000Z',
          correlationId: 'corr-b2',
          ingestedAt: '2026-03-29T00:00:00.000Z',
        },
      ],
    },
  } as never);

  assert.equal(processed, 2);
});
