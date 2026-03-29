import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';

const apiUrl = process.env.FEEDBACK_API_URL;
const tableName = process.env.FEEDBACK_TABLE_NAME;
const region = process.env.AWS_REGION;
const expectSecurityHeaders = process.env.EXPECT_SECURITY_HEADERS === 'true';
const expectCriticalAlertPath = process.env.EXPECT_CRITICAL_ALERT_PATH === 'true';

const canRunCloudSmoke = Boolean(apiUrl && tableName);

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const queryFeedbackItems = async (feedbackId: string) => {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
  const response = await client.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `FEEDBACK#${feedbackId}`,
      },
      ScanIndexForward: true,
    }),
  );
  return response.Items ?? [];
};

const queryThrottleItems = async (customerId: string) => {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
  const response = await client.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `THROTTLE#${customerId}`,
        ':skPrefix': 'ALERT#',
      },
      ScanIndexForward: false,
      Limit: 1,
    }),
  );
  return response.Items ?? [];
};

const queryAlertDeliveryItems = async (feedbackId: string) => {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
  const response = await client.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `ALERT#${feedbackId}`,
        ':skPrefix': 'DELIVERY#',
      },
      ScanIndexForward: false,
      Limit: 1,
    }),
  );
  return response.Items ?? [];
};

test(
  'cloud smoke: ingestion endpoint accepts feedback and analyzer persists results',
  { skip: !canRunCloudSmoke },
  async () => {
    const feedbackId = `smoke-${Date.now()}`;
    const customerId = `smoke-customer-${feedbackId}`;
    const payload = {
      feedbackId,
      customerId,
      source: 'smoke-test',
      message: 'I was charged twice, very unhappy, please issue urgent refund.',
      metadata: { suite: 'cloud-smoke' },
    };

    const response = await fetch(apiUrl as string, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    assert.equal(response.status, 200);
    if (expectSecurityHeaders) {
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
    } else {
      assert.ok(response.headers.get('content-type')?.includes('application/json'));
    }

    const accepted = (await response.json()) as { status: string; eventId: string };
    assert.equal(accepted.status, 'accepted');
    assert.ok(accepted.eventId.length > 0);

    const timeoutMs = 90_000;
    const pollEveryMs = 3_000;
    const started = Date.now();
    let items: Record<string, unknown>[] = [];

    while (Date.now() - started < timeoutMs) {
      items = await queryFeedbackItems(feedbackId);
      const hasAnalysis = items.some((item) => String(item.SK).startsWith('ANALYSIS#'));
      if (hasAnalysis) {
        break;
      }
      await sleep(pollEveryMs);
    }

    const feedbackItem = items.find((item) => String(item.SK).startsWith('METADATA#'));
    const analysisItem = items.find((item) => String(item.SK).startsWith('ANALYSIS#'));

    assert.ok(feedbackItem, 'Feedback metadata item was not persisted in DynamoDB');
    assert.ok(analysisItem, 'Analysis item was not persisted in DynamoDB within timeout');
    assert.equal(String(feedbackItem?.feedbackId), feedbackId);
    assert.equal(String(analysisItem?.feedbackId), feedbackId);
    assert.equal(typeof analysisItem?.sentimentScore, 'number');

    if (expectCriticalAlertPath) {
      const throttleTimeoutMs = 60_000;
      const throttleStart = Date.now();
      let throttleItems: Record<string, unknown>[] = [];

      while (Date.now() - throttleStart < throttleTimeoutMs) {
        throttleItems = await queryThrottleItems(customerId);
        if (throttleItems.length > 0) {
          break;
        }
        await sleep(pollEveryMs);
      }

      const throttleItem = throttleItems[0];
      assert.ok(throttleItem, 'Throttle item was not written for critical alert path');
      assert.equal(String(throttleItem.feedbackId), feedbackId);
      assert.equal(String(throttleItem.status), 'SENT');

      const deliveryTimeoutMs = 60_000;
      const deliveryStart = Date.now();
      let deliveryItems: Record<string, unknown>[] = [];
      while (Date.now() - deliveryStart < deliveryTimeoutMs) {
        deliveryItems = await queryAlertDeliveryItems(feedbackId);
        if (deliveryItems.length > 0) {
          break;
        }
        await sleep(pollEveryMs);
      }

      const deliveryItem = deliveryItems[0];
      assert.ok(deliveryItem, 'Alert delivery audit item was not written');
      assert.equal(String(deliveryItem.feedbackId), feedbackId);
      assert.equal(String(deliveryItem.channel), 'slack');
      assert.equal(String(deliveryItem.status), 'DELIVERED');
    }
  },
);
