import type { SNSEvent } from 'aws-lambda';
import pino from 'pino';

const logger = pino({ name: 'feedback-slack-notifier', level: process.env.LOG_LEVEL ?? 'info' });

export const handler = async (event: SNSEvent): Promise<void> => {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;
  if (!webhookUrl) {
    logger.warn({ msg: 'Missing SLACK_WEBHOOK_URL, skipping notification delivery' });
    return;
  }

  for (const record of event.Records) {
    const sns = record.Sns;
    const payload = sns.Message;

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: `:rotating_light: Critical feedback alert\n${payload}`,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      logger.error({
        msg: 'Slack delivery failed',
        status: response.status,
        responseBody: body,
      });
      throw new Error(`Slack webhook failed with status ${response.status}`);
    }

    logger.info({ msg: 'Slack delivery succeeded', messageId: sns.MessageId });
  }
};