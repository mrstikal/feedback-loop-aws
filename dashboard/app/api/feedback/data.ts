import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { FeedbackResponse } from '@/types/feedback';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const encodeCursor = (value: Record<string, unknown>): string =>
  Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

const decodeCursor = (value: string): Record<string, unknown> | null => {
  try {
    const decoded = Buffer.from(value, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const allowedKeys = new Set(['PK', 'SK', 'EntityType', 'CreatedAt', 'GSI1PK', 'GSI1SK']);
    const record = parsed as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (!allowedKeys.has(key)) {
        return null;
      }
      const valueType = typeof value;
      if (valueType !== 'string' && valueType !== 'number' && valueType !== 'boolean') {
        return null;
      }
    }
    return record;
  } catch {
    return null;
  }
};

export const parseCursor = (value: string | null): Record<string, unknown> | null => {
  if (!value) {
    return null;
  }
  return decodeCursor(value);
};

export const getFeedbackData = async (args: {
  tableName: string;
  limit: number;
  cursor: Record<string, unknown> | null;
}): Promise<FeedbackResponse> => {
  const result = await client.send(
    new QueryCommand({
      TableName: args.tableName,
      IndexName: 'RecentFeedbackIndex',
      KeyConditionExpression: 'EntityType = :entityType',
      ExpressionAttributeValues: {
        ':entityType': 'ANALYSIS',
      },
      ScanIndexForward: false,
      Limit: args.limit,
      ExclusiveStartKey: args.cursor ?? undefined,
    }),
  );

  const items = (result.Items ?? []).map((item) => ({
    feedbackId: String(item.feedbackId),
    createdAt: String(item.CreatedAt),
    source: String(item.source ?? 'unknown'),
    category: String(item.category ?? 'other'),
    sentimentScore: Number(item.sentimentScore ?? 0),
    message: String(item.summary ?? ''),
  }));

  return {
    items,
    nextCursor: result.LastEvaluatedKey ? encodeCursor(result.LastEvaluatedKey) : null,
  };
};
