import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../services/ingestion/src/handler.ts';

test('ingestion handler accepts valid payload and emits event', async () => {
  let published: Record<string, unknown> | undefined;
  const handler = createHandler({
    publishEvent: async (input) => {
      published = input as unknown as Record<string, unknown>;
    },
    now: () => '2026-03-29T00:00:00.000Z',
    uuid: () => 'uuid-123',
  });

  const response = await handler({
    headers: {},
    requestContext: { requestId: 'req-1' },
    body: JSON.stringify({
      customerId: 'cust-1',
      source: 'web',
      message: 'Billing issue, need refund',
    }),
  } as never);

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['x-frame-options'], 'DENY');
  assert.equal(response.headers['x-correlation-id'], 'req-1');

  const body = JSON.parse(response.body) as { status: string; eventId: string };
  assert.equal(body.status, 'accepted');
  assert.ok(body.eventId.length > 0);
  assert.equal(
    (published?.detail as Record<string, string>).feedbackId,
    'uuid-123',
  );
});

test('ingestion handler returns 400 for schema violations', async () => {
  const handler = createHandler({
    publishEvent: async () => {
      throw new Error('must not publish');
    },
    now: () => '2026-03-29T00:00:00.000Z',
    uuid: () => 'uuid-123',
  });

  const response = await handler({
    headers: {},
    requestContext: { requestId: 'req-2' },
    body: JSON.stringify({
      customerId: '',
      source: 'web',
      message: 'ok',
    }),
  } as never);

  assert.equal(response.statusCode, 400);
  const body = JSON.parse(response.body) as { error: string; details: unknown[] };
  assert.equal(body.error, 'Schema validation failed');
  assert.ok(body.details.length > 0);
});
