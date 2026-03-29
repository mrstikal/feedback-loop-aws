import type { PutEventsCommandOutput } from '@aws-sdk/client-eventbridge';

interface PublishFeedbackEventInput {
  id: string;
  source: string;
  detailType: string;
  detail: Record<string, unknown>;
}

export const publishFeedbackEvent = async (
  input: PublishFeedbackEventInput,
): Promise<PutEventsCommandOutput> => {
  const { EventBridgeClient, PutEventsCommand } = await import('@aws-sdk/client-eventbridge');
  const eventBridgeClient = new EventBridgeClient({});
  
  const eventBusName = process.env.EVENT_BUS_NAME;
  if (!eventBusName) {
    throw new Error('Missing EVENT_BUS_NAME environment variable');
  }

  const result = await eventBridgeClient.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: eventBusName,
          Source: input.source,
          DetailType: input.detailType,
          Detail: JSON.stringify(input.detail),
        },
      ],
    }),
  );

  if ((result.FailedEntryCount ?? 0) > 0) {
    throw new Error(`EventBridge put failed: ${JSON.stringify(result.Entries)}`);
  }

  return result;
};
