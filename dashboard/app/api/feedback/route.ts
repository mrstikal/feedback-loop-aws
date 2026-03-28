import { NextResponse } from 'next/server';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function GET() {
  const tableName = process.env.FEEDBACK_TABLE_NAME;

  if (!tableName) {
    return NextResponse.json({ items: [] });
  }

  const result = await client.send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'RecentFeedbackIndex',
      KeyConditionExpression: 'EntityType = :entityType',
      ExpressionAttributeValues: {
        ':entityType': 'ANALYSIS',
      },
      ScanIndexForward: false,
      Limit: 50,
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

  return NextResponse.json({ items });
}