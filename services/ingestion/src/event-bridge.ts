import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';

const eventBridgeClient = new EventBridgeClient({});

interface PublishFeedbackEventInput {
  id: string;
  source: string;
  detailType: string;
  detail: Record<string, unknown>;
}

export const publishFeedbackEvent = async (input: PublishFeedbackEventInput): Promise<void> => {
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
          TraceHeader: input.id,
          Time: new Date(),
        },
      ],
    }),
  );

  if ((result.FailedEntryCount ?? 0) > 0) {
    throw new Error(`EventBridge put failed: ${JSON.stringify(result.Entries)}`);
  }
};