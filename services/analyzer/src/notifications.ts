import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';

const snsClient = new SNSClient({});
const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export interface CriticalAlert {
  feedbackId: string;
  customerId: string;
  sentimentScore: number;
  category: string;
  message: string;
  source: string;
  analyzedAt: string;
}

interface ThrottleStore {
  reserve: (alert: CriticalAlert) => Promise<boolean>;
  markSent: (alert: CriticalAlert) => Promise<void>;
  release: (alert: CriticalAlert) => Promise<void>;
}

const THROTTLE_TTL_SECONDS = 2 * 60 * 60;

const toHourWindow = (iso: string): string => iso.slice(0, 13);

const createNoopThrottleStore = (): ThrottleStore => ({
  reserve: async () => true,
  markSent: async () => undefined,
  release: async () => undefined,
});

const createDynamoThrottleStore = (tableName: string): ThrottleStore => ({
  reserve: async (alert) => {
    const window = toHourWindow(alert.analyzedAt);
    const now = Math.floor(Date.now() / 1000);
    await ddbClient.send(
      new PutCommand({
        TableName: tableName,
        Item: {
          PK: `THROTTLE#${alert.customerId}`,
          SK: `ALERT#${window}`,
          EntityType: 'THROTTLE',
          CreatedAt: alert.analyzedAt,
          customerId: alert.customerId,
          feedbackId: alert.feedbackId,
          status: 'RESERVED',
          ttl: now + THROTTLE_TTL_SECONDS,
        },
        ConditionExpression: 'attribute_not_exists(PK) AND attribute_not_exists(SK)',
      }),
    );
    return true;
  },
  markSent: async (alert) => {
    const window = toHourWindow(alert.analyzedAt);
    const now = Math.floor(Date.now() / 1000);
    await ddbClient.send(
      new UpdateCommand({
        TableName: tableName,
        Key: {
          PK: `THROTTLE#${alert.customerId}`,
          SK: `ALERT#${window}`,
        },
        UpdateExpression: 'SET #status = :status, #sentAt = :sentAt, #ttl = :ttl',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#sentAt': 'sentAt',
          '#ttl': 'ttl',
        },
        ExpressionAttributeValues: {
          ':status': 'SENT',
          ':sentAt': new Date().toISOString(),
          ':ttl': now + THROTTLE_TTL_SECONDS,
        },
      }),
    );
  },
  release: async (alert) => {
    const window = toHourWindow(alert.analyzedAt);
    await ddbClient.send(
      new DeleteCommand({
        TableName: tableName,
        Key: {
          PK: `THROTTLE#${alert.customerId}`,
          SK: `ALERT#${window}`,
        },
      }),
    );
  },
});

interface AlertPublisherDependencies {
  topicArn: string;
  tableName?: string;
  sendSns: (alert: CriticalAlert, topicArn: string) => Promise<void>;
  throttleStoreFactory?: (tableName?: string) => ThrottleStore;
}

const defaultThrottleStoreFactory = (tableName?: string): ThrottleStore =>
  tableName ? createDynamoThrottleStore(tableName) : createNoopThrottleStore();

export const createAlertPublisher =
  (deps: AlertPublisherDependencies) =>
  async (alert: CriticalAlert): Promise<void> => {
    const throttleStore = (deps.throttleStoreFactory ?? defaultThrottleStoreFactory)(deps.tableName);

    let reserved = false;
    try {
      reserved = await throttleStore.reserve(alert);
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        return;
      }
      throw error;
    }

    if (!reserved) {
      return;
    }

    try {
      await deps.sendSns(alert, deps.topicArn);
      await throttleStore.markSent(alert);
    } catch (error) {
      await throttleStore.release(alert);
      throw error;
    }
  };

export const publishCriticalAlert = (() => {
  const topicArn = process.env.ALERTS_TOPIC_ARN;
  if (!topicArn) {
    return async () => {
      throw new Error('Missing ALERTS_TOPIC_ARN environment variable');
    };
  }

  return createAlertPublisher({
    topicArn,
    tableName: process.env.TABLE_NAME,
    sendSns: async (alert, configuredTopicArn) => {
      await snsClient.send(
        new PublishCommand({
          TopicArn: configuredTopicArn,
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
    },
  });
})();
