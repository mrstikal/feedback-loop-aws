import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as events from 'aws-cdk-lib/aws-events';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import { Construct } from 'constructs';

interface MonitoringConstructProps {
  ingestionFunction: lambda.IFunction;
  analyzerFunction: lambda.IFunction;
  table: dynamodb.ITable;
  eventBus: events.EventBus;
  ingestionDlq: sqs.IQueue;
  analyzerDlq: sqs.IQueue;
  alertsTopic: sns.ITopic;
}

export class MonitoringConstruct extends Construct {
  constructor(scope: Construct, id: string, props: MonitoringConstructProps) {
    super(scope, id);

    const dashboard = new cloudwatch.Dashboard(this, 'FeedbackDashboard', {
      dashboardName: 'feedback-loop-dashboard',
    });

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Invocations',
        left: [
          props.ingestionFunction.metricInvocations(),
          props.analyzerFunction.metricInvocations(),
        ],
      }),
      new cloudwatch.GraphWidget({
        title: 'Lambda Errors',
        left: [props.ingestionFunction.metricErrors(), props.analyzerFunction.metricErrors()],
      }),
    );

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'DynamoDB Capacity',
        left: [
          props.table.metricConsumedReadCapacityUnits(),
          props.table.metricConsumedWriteCapacityUnits(),
        ],
      }),
      new cloudwatch.GraphWidget({
        title: 'DLQ Backlog',
        left: [
          props.ingestionDlq.metricApproximateNumberOfMessagesVisible(),
          props.analyzerDlq.metricApproximateNumberOfMessagesVisible(),
        ],
      }),
    );

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'EventBridge Throughput',
        left: [
          new cloudwatch.Metric({
            namespace: 'AWS/Events',
            metricName: 'PutEventsApproximateCallCount',
            dimensionsMap: { EventBusName: props.eventBus.eventBusName },
            statistic: 'Sum',
          }),
          new cloudwatch.Metric({
            namespace: 'AWS/Events',
            metricName: 'FailedInvocations',
            dimensionsMap: { EventBusName: props.eventBus.eventBusName },
            statistic: 'Sum',
          }),
        ],
      }),
      new cloudwatch.GraphWidget({
        title: 'SNS Notifications',
        left: [props.alertsTopic.metricNumberOfMessagesPublished()],
      }),
    );

    // Bedrock latency from CloudWatch AWS/Bedrock runtime namespace.
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Bedrock Latency',
        left: [
          new cloudwatch.Metric({
            namespace: 'AWS/Bedrock',
            metricName: 'InvocationLatency',
            statistic: 'Average',
          }),
        ],
      }),
    );
  }
}
