import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHash, randomUUID } from 'node:crypto';
import pino from 'pino';
import { validateFeedbackPayload } from './validator.js';
import { publishFeedbackEvent } from './event-bridge.js';

const logger = pino({ name: 'feedback-ingestion', level: process.env.LOG_LEVEL ?? 'info' });

interface FeedbackPayload {
  feedbackId?: string;
  customerId: string;
  source: string;
  message: string;
  metadata?: Record<string, string>;
  createdAt?: string;
}

const computeEventId = (payload: FeedbackPayload): string => {
  const canonical = JSON.stringify({
    customerId: payload.customerId,
    source: payload.source,
    message: payload.message,
    createdAt: payload.createdAt ?? '',
  });
  return createHash('sha256').update(canonical).digest('hex');
};

export const handler = async (event: APIGatewayProxyEventV2) => {
  const correlationId =
    event.headers['x-correlation-id'] ?? event.requestContext.requestId ?? randomUUID();

  if (!event.body) {
    return {
      statusCode: 400,
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': correlationId,
      },
      body: JSON.stringify({ error: 'Missing request body' }),
    };
  }

  let payload: FeedbackPayload;
  try {
    payload = JSON.parse(event.body) as FeedbackPayload;
  } catch {
    return {
      statusCode: 400,
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': correlationId,
      },
      body: JSON.stringify({ error: 'Invalid JSON payload' }),
    };
  }

  const validation = validateFeedbackPayload(payload);
  if (!validation.valid) {
    return {
      statusCode: 400,
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': correlationId,
      },
      body: JSON.stringify({ error: 'Schema validation failed', details: validation.errors }),
    };
  }

  const eventId = computeEventId(payload);
  const nowIso = new Date().toISOString();

  await publishFeedbackEvent({
    id: eventId,
    source: 'feedback.ingestion',
    detailType: 'FeedbackReceived',
    detail: {
      ...payload,
      feedbackId: payload.feedbackId ?? randomUUID(),
      createdAt: payload.createdAt ?? nowIso,
      correlationId,
      ingestedAt: nowIso,
    },
  });

  logger.info({
    msg: 'Feedback accepted',
    eventId,
    correlationId,
    source: payload.source,
    customerId: payload.customerId,
  });

  return {
    statusCode: 200,
    headers: {
      'content-type': 'application/json',
      'x-correlation-id': correlationId,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
    },
    body: JSON.stringify({
      status: 'accepted',
      eventId,
      correlationId,
    }),
  };
};
