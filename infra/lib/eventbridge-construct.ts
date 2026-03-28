import * as events from 'aws-cdk-lib/aws-events';
import { Construct } from 'constructs';

export class EventBridgeConstruct extends Construct {
  readonly bus: events.EventBus;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.bus = new events.EventBus(this, 'FeedbackEventBus', {
      eventBusName: 'feedback-loop-bus',
    });
  }
}