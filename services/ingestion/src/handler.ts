import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHash, randomUUID } from 'crypto';
import pino from 'pino';
import { validateFeedbackPayload } from './validator.js';
import { publishFeedbackEvent } from './event-bridge.js';
import { writeIngestionAuditLog } from './audit-log.js';

interface FeedbackPayload {
  feedbackId?: string;
  customerId: string;
  source: string;
  message: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

interface EventPublisherInput {
  id: string;
  source: string;
  detailType: string;
  detail: Record<string, unknown>;
}

interface HandlerDependencies {
  publishEvent: (input: EventPublisherInput) => Promise<unknown>;
  writeAuditLog?: (entry: {
    feedbackId: string;
    correlationId: string;
    eventId: string;
    source: string;
    createdAt: string;
  }) => Promise<void>;
  now: () => string;
  uuid: () => string;
}

const logger = pino({ name: 'feedback-ingestion', level: process.env.LOG_LEVEL ?? 'info' });
const MAX_REQUEST_BYTES = Number.parseInt(process.env.MAX_REQUEST_BYTES ?? '16384', 10);

const baseHeaders = {
  'content-type': 'application/json',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
} as const;

const jsonResponse = (
  statusCode: number,
  body: Record<string, unknown>,
  correlationId?: string,
): { statusCode: number; headers: Record<string, string>; body: string } => ({
  statusCode,
  headers: {
    ...baseHeaders,
    ...(correlationId ? { 'x-correlation-id': correlationId } : {}),
  },
  body: JSON.stringify(body),
});

const computeEventId = (payload: FeedbackPayload): string => {
  const canonical = JSON.stringify(
    {
      customerId: payload.customerId,
      source: payload.source,
      message: payload.message,
      createdAt: payload.createdAt ?? '',
    },
    Object.keys({
      customerId: payload.customerId,
      source: payload.source,
      message: payload.message,
      createdAt: payload.createdAt ?? '',
    }).sort(),
  );
  return createHash('sha256').update(canonical).digest('hex');
};

export const createHandler = (deps: HandlerDependencies) => async (event: APIGatewayProxyEventV2) => {
  try {
    const correlationId =
      event.headers['x-correlation-id'] ?? event.requestContext.requestId ?? deps.uuid();

    if (!event.body) {
      logger.warn({ msg: 'Missing request body', correlationId });
      return jsonResponse(400, { error: 'Missing request body' }, correlationId);
    }

    const contentLengthHeader =
      event.headers['content-length'] ?? event.headers['Content-Length'];
    if (contentLengthHeader) {
      const declaredLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
        logger.warn({
          msg: 'Request body too large (declared content-length)',
          correlationId,
          declaredLength,
          maxBytes: MAX_REQUEST_BYTES,
        });
        return jsonResponse(413, { error: 'Payload too large' }, correlationId);
      }
    }

    const bodyByteLength = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').byteLength
      : Buffer.byteLength(event.body, 'utf8');
    if (bodyByteLength > MAX_REQUEST_BYTES) {
      logger.warn({
        msg: 'Request body too large',
        correlationId,
        bodyByteLength,
        maxBytes: MAX_REQUEST_BYTES,
      });
      return jsonResponse(413, { error: 'Payload too large' }, correlationId);
    }

    let payload: FeedbackPayload;
    try {
      payload = JSON.parse(event.body) as FeedbackPayload;
    } catch {
      logger.warn({ msg: 'Invalid JSON payload', correlationId });
      return jsonResponse(400, { error: 'Invalid JSON payload' }, correlationId);
    }

    const validation = validateFeedbackPayload(payload);
    if (!validation.valid) {
      logger.warn({
        msg: 'Schema validation failed',
        correlationId,
        errors: validation.errors,
      });
      return jsonResponse(
        400,
        { error: 'Schema validation failed', details: validation.errors },
        correlationId,
      );
    }

    const eventId = computeEventId(payload);
    const nowIso = deps.now();
    const feedbackId = payload.feedbackId ?? deps.uuid();
    const createdAt = payload.createdAt ?? nowIso;

    await deps.publishEvent({
      id: eventId,
      source: 'feedback.ingestion',
      detailType: 'FeedbackReceived',
      detail: {
        ...payload,
        feedbackId,
        createdAt,
        correlationId,
        ingestedAt: nowIso,
      },
    });
    if (deps.writeAuditLog) {
      try {
        await deps.writeAuditLog({
          feedbackId,
          correlationId,
          eventId,
          source: payload.source,
          createdAt,
        });
      } catch (auditError) {
        logger.warn({
          msg: 'Audit log write failed',
          correlationId,
          error: auditError instanceof Error ? auditError.message : String(auditError),
        });
      }
    }

    logger.info({
      msg: 'Feedback accepted',
      correlationId,
      eventId,
      customerId: payload.customerId,
      source: payload.source,
    });

    return jsonResponse(
      200,
      {
        status: 'accepted',
        eventId,
        correlationId,
      },
      correlationId,
    );
  } catch (error) {
    logger.error({
      msg: 'Unexpected error',
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return jsonResponse(500, {
      error: 'Internal Server Error',
      details: error instanceof Error ? error.message : String(error),
    });
  }
};

export const handler = createHandler({
  publishEvent: publishFeedbackEvent,
  writeAuditLog: writeIngestionAuditLog,
  now: () => new Date().toISOString(),
  uuid: () => randomUUID(),
});
