import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export interface FeedbackRecord {
  feedbackId: string;
  customerId: string;
  source: string;
  message: string;
  metadata: Record<string, string>;
  createdAt: string;
}

export interface AnalysisRecord {
  feedbackId: string;
  analyzedAt: string;
  source: string;
  sentimentScore: number;
  sentimentBucket: 'LOW' | 'MEDIUM' | 'HIGH';
  category: string;
  keywords: string[];
  summary: string;
  modelId: string;
}

const getTableName = (): string => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) {
    throw new Error('Missing TABLE_NAME environment variable');
  }
  return tableName;
};

const ttlFromNow = (days: number): number => Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;

export const hasAnalysisForFeedback = async (feedbackId: string): Promise<boolean> => {
  const tableName = getTableName();
  const result = await client.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `FEEDBACK#${feedbackId}`,
        ':skPrefix': 'ANALYSIS#',
      },
      Limit: 1,
    }),
  );

  return (result.Count ?? 0) > 0;
};

export const storeFeedbackAndAnalysis = async (
  feedback: FeedbackRecord,
  analysis: AnalysisRecord,
): Promise<void> => {
  const tableName = getTableName();
  const ttl = ttlFromNow(90);

  await client.send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: tableName,
            Item: {
              PK: `FEEDBACK#${feedback.feedbackId}`,
              SK: `METADATA#${feedback.createdAt}`,
              GSI1PK: `SENTIMENT#${analysis.sentimentBucket}`,
              GSI1SK: feedback.createdAt,
              GSI2PK: `CATEGORY#${analysis.category}`,
              GSI2SK: `${String(analysis.sentimentScore).padStart(3, '0')}#${feedback.createdAt}`,
              EntityType: 'FEEDBACK',
              CreatedAt: feedback.createdAt,
              feedbackId: feedback.feedbackId,
              customerId: feedback.customerId,
              source: feedback.source,
              message: feedback.message,
              metadata: feedback.metadata,
              ttl,
            },
            ConditionExpression: 'attribute_not_exists(PK) AND attribute_not_exists(SK)',
          },
        },
        {
          Put: {
            TableName: tableName,
            Item: {
              PK: `FEEDBACK#${analysis.feedbackId}`,
              SK: `ANALYSIS#${analysis.analyzedAt}`,
              GSI1PK: `SENTIMENT#${analysis.sentimentBucket}`,
              GSI1SK: analysis.analyzedAt,
              GSI2PK: `CATEGORY#${analysis.category}`,
              GSI2SK: `${String(analysis.sentimentScore).padStart(3, '0')}#${analysis.analyzedAt}`,
              EntityType: 'ANALYSIS',
              CreatedAt: analysis.analyzedAt,
              feedbackId: analysis.feedbackId,
              source: analysis.source,
              sentimentScore: analysis.sentimentScore,
              sentimentBucket: analysis.sentimentBucket,
              category: analysis.category,
              keywords: analysis.keywords,
              summary: analysis.summary,
              modelId: analysis.modelId,
              ttl,
            },
            ConditionExpression: 'attribute_not_exists(PK) AND attribute_not_exists(SK)',
          },
        },
      ],
    }),
  );
};

export interface FeedbackListItem {
  feedbackId: string;
  createdAt: string;
  source: string;
  message: string;
  sentimentScore?: number;
  category?: string;
}

export const getRecentFeedback = async (limit = 100): Promise<FeedbackListItem[]> => {
  const tableName = getTableName();
  const response = await client.send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'RecentFeedbackIndex',
      KeyConditionExpression: 'EntityType = :entityType',
      ExpressionAttributeValues: {
        ':entityType': 'FEEDBACK',
      },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return (response.Items ?? []).map((item) => ({
    feedbackId: String(item.feedbackId),
    createdAt: String(item.CreatedAt),
    source: String(item.source),
    message: String(item.message),
  }));
};

export const getFeedbackById = async (feedbackId: string): Promise<Record<string, unknown>[]> => {
  const tableName = getTableName();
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

export const getFeedbackBySentimentBucket = async (
  bucket: 'LOW' | 'MEDIUM' | 'HIGH',
  limit = 100,
): Promise<Record<string, unknown>[]> => {
  const tableName = getTableName();
  const response = await client.send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `SENTIMENT#${bucket}`,
      },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return response.Items ?? [];
};

export const getFeedbackByCategory = async (
  category: string,
  limit = 100,
): Promise<Record<string, unknown>[]> => {
  const tableName = getTableName();
  const response = await client.send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'GSI2',
      KeyConditionExpression: 'GSI2PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `CATEGORY#${category}`,
      },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return response.Items ?? [];
};
