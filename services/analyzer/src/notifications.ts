import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';

const snsClient = new SNSClient({});

interface CriticalAlert {
  feedbackId: string;
  customerId: string;
  sentimentScore: number;
  category: string;
  message: string;
  source: string;
  analyzedAt: string;
}

const notificationState = new Map<string, number>();
const THROTTLE_MS = 60 * 60 * 1000;

export const publishCriticalAlert = async (alert: CriticalAlert): Promise<void> => {
  const topicArn = process.env.ALERTS_TOPIC_ARN;
  if (!topicArn) {
    throw new Error('Missing ALERTS_TOPIC_ARN environment variable');
  }

  const key = alert.customerId;
  const now = Date.now();
  const lastSentAt = notificationState.get(key);
  if (lastSentAt && now - lastSentAt < THROTTLE_MS) {
    return;
  }

  await snsClient.send(
    new PublishCommand({
      TopicArn: topicArn,
      Subject: `Critical feedback alert: ${alert.category}`,
      Message: JSON.stringify(alert),
      MessageAttributes: {
        severity: {
          DataType: 'String',
          StringValue: 'critical',
        },
      },
    }),
  );

  notificationState.set(key, now);
};