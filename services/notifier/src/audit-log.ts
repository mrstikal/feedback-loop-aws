import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { isAuditLogEnabled } from './feature-flags.js';

const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export interface NotifierAuditEntry {
  feedbackId: string;
  messageId: string;
  status: 'DELIVERED' | 'FAILED' | 'SKIPPED';
  errorMessage?: string;
}

export const writeNotifierAuditLog = async (entry: NotifierAuditEntry): Promise<void> => {
  if (!isAuditLogEnabled()) {
    return;
  }

  const tableName = process.env.TABLE_NAME;
  if (!tableName) {
    return;
  }

  const timestamp = new Date().toISOString();
  const ttl = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
  await docClient.send(
    new PutCommand({
      TableName: tableName,
      Item: {
        PK: `AUDIT#${entry.feedbackId}`,
        SK: `NOTIFIED#${timestamp}`,
        EntityType: 'AUDIT',
        GSI1PK: 'AUDIT_EVENT#NOTIFIED',
        GSI1SK: timestamp,
        CreatedAt: timestamp,
        feedbackId: entry.feedbackId,
        messageId: entry.messageId,
        status: entry.status,
        errorMessage: entry.errorMessage,
        service: 'notifier',
        ttl,
      },
    }),
  );
};
