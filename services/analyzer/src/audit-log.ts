import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { isAuditLogEnabled } from './feature-flags.js';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export interface AnalyzerAuditEntry {
  feedbackId: string;
  correlationId: string;
  sentimentScore: number;
  sentimentBucket: 'LOW' | 'MEDIUM' | 'HIGH';
  category: string;
  criticalAlertSent: boolean;
  analyzedAt: string;
}

export const writeAnalyzerAuditLog = async (entry: AnalyzerAuditEntry): Promise<void> => {
  if (!isAuditLogEnabled()) {
    return;
  }

  const tableName = process.env.TABLE_NAME;
  if (!tableName) {
    return;
  }

  const timestamp = new Date().toISOString();
  const ttl = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await client.send(
    new PutCommand({
      TableName: tableName,
      Item: {
        PK: `AUDIT#${entry.feedbackId}`,
        SK: `ANALYZED#${timestamp}`,
        EntityType: 'AUDIT',
        GSI1PK: 'AUDIT_EVENT#ANALYZED',
        GSI1SK: timestamp,
        CreatedAt: timestamp,
        feedbackId: entry.feedbackId,
        correlationId: entry.correlationId,
        sentimentScore: entry.sentimentScore,
        sentimentBucket: entry.sentimentBucket,
        category: entry.category,
        criticalAlertSent: entry.criticalAlertSent,
        analyzedAt: entry.analyzedAt,
        service: 'analyzer',
        ttl,
      },
    }),
  );
};
