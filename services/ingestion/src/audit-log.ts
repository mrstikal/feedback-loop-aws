import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const isAuditEnabled = (): boolean => process.env.FF_ENABLE_AUDIT_LOG !== 'false';

export interface IngestionAuditEntry {
  feedbackId: string;
  correlationId: string;
  eventId: string;
  source: string;
  createdAt: string;
}

export const writeIngestionAuditLog = async (entry: IngestionAuditEntry): Promise<void> => {
  if (!isAuditEnabled()) {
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
        SK: `INGESTED#${timestamp}`,
        EntityType: 'AUDIT',
        GSI1PK: 'AUDIT_EVENT#INGESTED',
        GSI1SK: timestamp,
        CreatedAt: timestamp,
        feedbackId: entry.feedbackId,
        correlationId: entry.correlationId,
        eventId: entry.eventId,
        source: entry.source,
        feedbackCreatedAt: entry.createdAt,
        service: 'ingestion',
        ttl,
      },
    }),
  );
};
