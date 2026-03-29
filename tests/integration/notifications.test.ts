import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAlertPublisher,
  type CriticalAlert,
} from '../../services/analyzer/src/notifications.ts';

const sampleAlert: CriticalAlert = {
  feedbackId: 'f-1',
  customerId: 'c-1',
  sentimentScore: 10,
  category: 'billing',
  message: 'urgent refund',
  source: 'web',
  analyzedAt: '2026-03-29T01:00:00.000Z',
};

test('alert publisher skips when throttle reserve returns false', async () => {
  let sent = false;
  const publish = createAlertPublisher({
    topicArn: 'arn:aws:sns:eu-central-1:123:alerts',
    sendSns: async () => {
      sent = true;
    },
    throttleStoreFactory: () => ({
      reserve: async () => false,
      markSent: async () => undefined,
      release: async () => undefined,
    }),
  });

  await publish(sampleAlert);
  assert.equal(sent, false);
});

test('alert publisher marks sent on successful publish', async () => {
  let marked = false;
  const publish = createAlertPublisher({
    topicArn: 'arn:aws:sns:eu-central-1:123:alerts',
    sendSns: async () => undefined,
    throttleStoreFactory: () => ({
      reserve: async () => true,
      markSent: async () => {
        marked = true;
      },
      release: async () => undefined,
    }),
  });

  await publish(sampleAlert);
  assert.equal(marked, true);
});

test('alert publisher releases reservation when publish fails', async () => {
  let released = false;
  const publish = createAlertPublisher({
    topicArn: 'arn:aws:sns:eu-central-1:123:alerts',
    sendSns: async () => {
      throw new Error('sns down');
    },
    throttleStoreFactory: () => ({
      reserve: async () => true,
      markSent: async () => undefined,
      release: async () => {
        released = true;
      },
    }),
  });

  await assert.rejects(() => publish(sampleAlert), /sns down/);
  assert.equal(released, true);
});
