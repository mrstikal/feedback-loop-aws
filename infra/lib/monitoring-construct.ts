import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as events from 'aws-cdk-lib/aws-events';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import { Duration } from 'aws-cdk-lib';
import { Construct } from 'constructs';

interface MonitoringConstructProps {
  ingestionFunction: lambda.IFunction;
  analyzerFunction: lambda.IFunction;
  notifierFunction: lambda.IFunction;
  table: dynamodb.ITable;
  eventBus: events.EventBus;
  ingestionDlq: sqs.IQueue;
  analyzerDlq: sqs.IQueue;
  alertsTopic: sns.ITopic;
  enableAlarmActions: boolean;
}

export class MonitoringConstruct extends Construct {
  constructor(scope: Construct, id: string, props: MonitoringConstructProps) {
    super(scope, id);
    const bindAlarmActions = (alarm: cloudwatch.Alarm): void => {
      if (!props.enableAlarmActions) {
        return;
      }
      const action = new cloudwatchActions.SnsAction(props.alertsTopic);
      alarm.addAlarmAction(action);
      alarm.addOkAction(action);
    };

    const dashboard = new cloudwatch.Dashboard(this, 'FeedbackDashboard', {
      dashboardName: 'feedback-loop-dashboard',
    });

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Invocations',
        left: [
          props.ingestionFunction.metricInvocations(),
          props.analyzerFunction.metricInvocations(),
          props.notifierFunction.metricInvocations(),
        ],
      }),
      new cloudwatch.GraphWidget({
        title: 'Lambda Errors',
        left: [
          props.ingestionFunction.metricErrors(),
          props.analyzerFunction.metricErrors(),
          props.notifierFunction.metricErrors(),
        ],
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

    const ingestionDurationSloAlarm = new cloudwatch.Alarm(this, 'IngestionDurationSloAlarm', {
      metric: props.ingestionFunction.metricDuration({
        statistic: 'p95',
        period: Duration.minutes(5),
      }),
      threshold: 100,
      evaluationPeriods: 2,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      alarmDescription: 'Ingestion Lambda p95 duration exceeded 100ms SLO.',
    });
    bindAlarmActions(ingestionDurationSloAlarm);

    const analyzerDurationSloAlarm = new cloudwatch.Alarm(this, 'AnalyzerDurationSloAlarm', {
      metric: props.analyzerFunction.metricDuration({
        statistic: 'p95',
        period: Duration.minutes(5),
      }),
      threshold: 2000,
      evaluationPeriods: 2,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      alarmDescription: 'Analyzer Lambda p95 duration exceeded 2s SLO.',
    });
    bindAlarmActions(analyzerDurationSloAlarm);

    const lambdaErrorsAlarm = new cloudwatch.Alarm(this, 'LambdaErrorsAlarm', {
      metric: new cloudwatch.MathExpression({
        expression: 'ing + ana + noti',
        usingMetrics: {
          ing: props.ingestionFunction.metricErrors({ period: Duration.minutes(5) }),
          ana: props.analyzerFunction.metricErrors({ period: Duration.minutes(5) }),
          noti: props.notifierFunction.metricErrors({ period: Duration.minutes(5) }),
        },
        period: Duration.minutes(5),
      }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      alarmDescription: 'Any Lambda error detected in the feedback loop.',
    });
    bindAlarmActions(lambdaErrorsAlarm);

    const dlqBacklogAlarm = new cloudwatch.Alarm(this, 'DlqBacklogAlarm', {
      metric: new cloudwatch.MathExpression({
        expression: 'ingDlq + anaDlq',
        usingMetrics: {
          ingDlq: props.ingestionDlq.metricApproximateNumberOfMessagesVisible({
            period: Duration.minutes(5),
          }),
          anaDlq: props.analyzerDlq.metricApproximateNumberOfMessagesVisible({
            period: Duration.minutes(5),
          }),
        },
        period: Duration.minutes(5),
      }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      alarmDescription: 'Any message visible in DLQs.',
    });
    bindAlarmActions(dlqBacklogAlarm);

    const bedrockLatencyAlarm = new cloudwatch.Alarm(this, 'BedrockLatencyAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AWS/Bedrock',
        metricName: 'InvocationLatency',
        statistic: 'p95',
        period: Duration.minutes(5),
      }),
      threshold: 2000,
      evaluationPeriods: 2,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      alarmDescription: 'Bedrock p95 latency exceeded 2 seconds.',
    });
    bindAlarmActions(bedrockLatencyAlarm);
  }
}
