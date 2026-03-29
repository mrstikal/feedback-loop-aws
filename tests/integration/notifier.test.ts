import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../services/notifier/src/handler.ts';

test('notifier sends slack and writes audit', async () => {
  process.env.SLACK_WEBHOOK_URL = 'https://example.com/webhook';
  let sent = false;
  let audited = false;

  const handler = createHandler({
    sendSlack: async () => {
      sent = true;
    },
    writeAuditLog: async () => {
      audited = true;
    },
    isSlackNotificationsEnabled: () => true,
    sleep: async () => undefined,
  });

  await handler({
    Records: [
      {
        Sns: {
          MessageId: 'mid-1',
          Message: JSON.stringify({
            feedbackId: 'f-1',
            customerId: 'c-1',
            sentimentScore: 10,
            category: 'billing',
            message: 'refund',
            source: 'web',
            analyzedAt: '2026-03-29T01:00:00.000Z',
          }),
        },
      },
    ],
  } as never);

  assert.equal(sent, true);
  assert.equal(audited, true);
});

test('notifier no-op when webhook is missing', async () => {
  delete process.env.SLACK_WEBHOOK_URL;
  let sent = false;

  const handler = createHandler({
    sendSlack: async () => {
      sent = true;
    },
    writeAuditLog: async () => undefined,
    isSlackNotificationsEnabled: () => true,
    sleep: async () => undefined,
  });

  await handler({
    Records: [
      {
        Sns: {
          MessageId: 'mid-2',
          Message: JSON.stringify({
            feedbackId: 'f-2',
            customerId: 'c-2',
            sentimentScore: 15,
            category: 'billing',
            message: 'refund',
            source: 'web',
            analyzedAt: '2026-03-29T01:00:00.000Z',
          }),
        },
      },
    ],
  } as never);

  assert.equal(sent, false);
});
