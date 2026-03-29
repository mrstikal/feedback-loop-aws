import type { SNSEvent } from 'aws-lambda';
import pino from 'pino';
import { isSlackNotificationsEnabled } from './feature-flags.js';
import { writeNotifierAuditLog } from './audit-log.js';

const logger = pino({ name: 'feedback-slack-notifier', level: process.env.LOG_LEVEL ?? 'info' });

interface AlertPayload {
  feedbackId: string;
  customerId: string;
  sentimentScore: number;
  category: string;
  message: string;
  source: string;
  analyzedAt: string;
}

interface NotifierDependencies {
  sendSlack: (webhookUrl: string, message: string) => Promise<void>;
  writeAuditLog: (entry: {
    feedbackId: string;
    messageId: string;
    status: 'DELIVERED' | 'FAILED' | 'SKIPPED';
    errorMessage?: string;
  }) => Promise<void>;
  isSlackNotificationsEnabled: () => boolean;
  sleep: (ms: number) => Promise<void>;
}

class SlackRequestError extends Error {
  public readonly statusCode?: number;
  public readonly retryable: boolean;

  constructor(message: string, options?: { statusCode?: number; retryable?: boolean }) {
    super(message);
    this.name = 'SlackRequestError';
    this.statusCode = options?.statusCode;
    this.retryable = options?.retryable ?? false;
  }
}

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const isRetryableError = (error: unknown): boolean => {
  if (error instanceof SlackRequestError) {
    return error.retryable;
  }
  return error instanceof TypeError;
};

const sendSlackWithRetry = async (
  deps: NotifierDependencies,
  webhookUrl: string,
  message: string,
): Promise<void> => {
  const maxAttempts = Number.parseInt(process.env.SLACK_MAX_ATTEMPTS ?? '3', 10);
  const baseDelayMs = Number.parseInt(process.env.SLACK_RETRY_BASE_MS ?? '500', 10);
  let attempt = 1;

  while (attempt <= Math.max(1, maxAttempts)) {
    try {
      await deps.sendSlack(webhookUrl, message);
      return;
    } catch (error) {
      const retryable = isRetryableError(error);
      if (!retryable || attempt >= maxAttempts) {
        throw error;
      }

      const delayMs = baseDelayMs * 2 ** (attempt - 1);
      logger.warn({
        msg: 'Retrying Slack delivery',
        attempt,
        maxAttempts,
        delayMs,
        reason: error instanceof Error ? error.message : String(error),
      });
      await deps.sleep(delayMs);
      attempt += 1;
    }
  }
};

const sendSlack = async (webhookUrl: string, message: string): Promise<void> => {
  const timeoutMs = Number.parseInt(process.env.SLACK_TIMEOUT_MS ?? '5000', 10);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: `:rotating_light: Critical feedback alert\n${message}`,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new SlackRequestError(`Slack webhook failed with status ${response.status}: ${body}`, {
        statusCode: response.status,
        retryable: response.status === 429 || response.status >= 500,
      });
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new SlackRequestError(`Slack webhook timed out after ${timeoutMs}ms`, {
        retryable: true,
      });
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};

export const createHandler =
  (deps: NotifierDependencies) =>
  async (event: SNSEvent): Promise<void> => {
    for (const record of event.Records) {
      const sns = record.Sns;
      const payload = sns.Message;
      const parsed = JSON.parse(payload) as AlertPayload;
      const webhookUrl = process.env.SLACK_WEBHOOK_URL;
      if (!deps.isSlackNotificationsEnabled()) {
        logger.info({
          msg: 'Slack notifications are disabled by feature flag',
          messageId: sns.MessageId,
          feedbackId: parsed.feedbackId,
        });
        await deps.writeAuditLog({
          feedbackId: parsed.feedbackId,
          messageId: sns.MessageId,
          status: 'SKIPPED',
        });
        continue;
      }
      if (!webhookUrl) {
        logger.warn({ msg: 'Missing SLACK_WEBHOOK_URL, skipping notification delivery' });
        await deps.writeAuditLog({
          feedbackId: parsed.feedbackId,
          messageId: sns.MessageId,
          status: 'SKIPPED',
        });
        continue;
      }

      try {
        await sendSlackWithRetry(deps, webhookUrl, payload);
        await deps.writeAuditLog({
          feedbackId: parsed.feedbackId,
          messageId: sns.MessageId,
          status: 'DELIVERED',
        });
      } catch (error) {
        await deps.writeAuditLog({
          feedbackId: parsed.feedbackId,
          messageId: sns.MessageId,
          status: 'FAILED',
          errorMessage: error instanceof Error ? error.message : String(error),
        });
        logger.error({
          msg: 'Slack delivery failed',
          status: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }

      logger.info({
        msg: 'Slack delivery succeeded',
        messageId: sns.MessageId,
        feedbackId: parsed.feedbackId,
      });
    }
  };

export const handler = createHandler({
  sendSlack,
  writeAuditLog: writeNotifierAuditLog,
  isSlackNotificationsEnabled,
  sleep,
});
