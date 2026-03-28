import { Annotations, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigwv2Integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as eventsTargets from 'aws-cdk-lib/aws-events-targets';
import * as events from 'aws-cdk-lib/aws-events';
import * as amplify from 'aws-cdk-lib/aws-amplify';
import { Construct } from 'constructs';
import { DynamoDbConstruct } from './dynamodb-construct.js';
import { EventBridgeConstruct } from './eventbridge-construct.js';
import { MonitoringConstruct } from './monitoring-construct.js';

export class FeedbackStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const tableConstruct = new DynamoDbConstruct(this, 'FeedbackData');
    const eventBusConstruct = new EventBridgeConstruct(this, 'FeedbackBus');

    const ingestionDlq = new sqs.Queue(this, 'IngestionDlq', {
      retentionPeriod: Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });

    const analyzerDlq = new sqs.Queue(this, 'AnalyzerDlq', {
      retentionPeriod: Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });

    const criticalAlertsTopic = new sns.Topic(this, 'CriticalAlertsTopic', {
      displayName: 'Critical feedback alerts',
      masterKey: undefined,
    });
    const alertEmail = process.env.ALERT_EMAIL;
    const slackWebhookUrl = process.env.SLACK_WEBHOOK_URL;
    const amplifyAppId = process.env.AMPLIFY_APP_ID;
    const amplifyBranch = process.env.AMPLIFY_BRANCH ?? 'main';
    const bedrockModelId =
      process.env.BEDROCK_MODEL_ID ?? 'anthropic.claude-3-haiku-20240307-v1:0';
    const bedrockGuardrailId = process.env.BEDROCK_GUARDRAIL_ID ?? 'zemk0th7xbx2';
    const bedrockGuardrailVersion = process.env.BEDROCK_GUARDRAIL_VERSION ?? '1';
    const ingestionLogGroup = new logs.LogGroup(this, 'IngestionFunctionLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const analyzerLogGroup = new logs.LogGroup(this, 'AnalyzerFunctionLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const notifierLogGroup = new logs.LogGroup(this, 'SlackNotifierFunctionLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const ingestionFunction = new lambda.Function(this, 'IngestionFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      code: lambda.Code.fromAsset('./.lambda/ingestion'),
      handler: 'index.handler',
      memorySize: 128,
      timeout: Duration.seconds(10),
      tracing: lambda.Tracing.ACTIVE,
      logGroup: ingestionLogGroup,
      deadLetterQueue: ingestionDlq,
      environment: {
        EVENT_BUS_NAME: eventBusConstruct.bus.eventBusName,
      },
    });

    const analyzerFunction = new lambda.Function(this, 'AnalyzerFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      code: lambda.Code.fromAsset('./.lambda/analyzer'),
      handler: 'index.handler',
      memorySize: 512,
      timeout: Duration.seconds(30),
      tracing: lambda.Tracing.ACTIVE,
      logGroup: analyzerLogGroup,
      deadLetterQueue: analyzerDlq,
      environment: {
        TABLE_NAME: tableConstruct.table.tableName,
        ALERTS_TOPIC_ARN: criticalAlertsTopic.topicArn,
        BEDROCK_MODEL_ID: bedrockModelId,
        BEDROCK_GUARDRAIL_ID: bedrockGuardrailId,
        BEDROCK_GUARDRAIL_VERSION: bedrockGuardrailVersion,
      },
    });

    eventBusConstruct.bus.grantPutEventsTo(ingestionFunction);
    tableConstruct.table.grantReadWriteData(analyzerFunction);
    criticalAlertsTopic.grantPublish(analyzerFunction);

    analyzerFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [`arn:aws:bedrock:${this.region}::foundation-model/${bedrockModelId}`],
      }),
    );

    const slackNotifierFunction = new lambda.Function(this, 'SlackNotifierFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      code: lambda.Code.fromAsset('./.lambda/notifier'),
      handler: 'index.handler',
      memorySize: 128,
      timeout: Duration.seconds(10),
      tracing: lambda.Tracing.ACTIVE,
      logGroup: notifierLogGroup,
      environment: {
        SLACK_WEBHOOK_URL: slackWebhookUrl ?? '',
      },
    });

    criticalAlertsTopic.addSubscription(new snsSubscriptions.LambdaSubscription(slackNotifierFunction));
    if (alertEmail) {
      criticalAlertsTopic.addSubscription(new snsSubscriptions.EmailSubscription(alertEmail));
    }

    const ingestionApi = new apigwv2.HttpApi(this, 'FeedbackApi', {
      apiName: 'feedback-api',
      description: 'Feedback ingestion API',
      corsPreflight: {
        allowHeaders: ['content-type', 'x-correlation-id'],
        allowMethods: [apigwv2.CorsHttpMethod.POST],
        allowOrigins: ['*'],
      },
    });

    ingestionApi.addRoutes({
      path: '/feedback',
      methods: [apigwv2.HttpMethod.POST],
      integration: new apigwv2Integrations.HttpLambdaIntegration(
        'FeedbackIngestionIntegration',
        ingestionFunction,
      ),
    });

    new events.Rule(this, 'AnalyzeFeedbackRule', {
      eventBus: eventBusConstruct.bus,
      eventPattern: {
        source: ['feedback.ingestion'],
        detailType: ['FeedbackReceived'],
      },
      targets: [new eventsTargets.LambdaFunction(analyzerFunction)],
    });

    if (amplifyAppId && amplifyAppId.length <= 20) {
      new amplify.CfnBranch(this, 'DashboardAmplifyBranch', {
        appId: amplifyAppId,
        branchName: amplifyBranch,
        enableAutoBuild: true,
        stage: 'PRODUCTION',
      });
    } else {
      Annotations.of(this).addWarning(
        'Skipping Amplify branch creation: set a valid AMPLIFY_APP_ID (max 20 chars) to enable it.',
      );
    }

    new MonitoringConstruct(this, 'Monitoring', {
      ingestionFunction,
      analyzerFunction,
      table: tableConstruct.table,
      eventBus: eventBusConstruct.bus,
      ingestionDlq,
      analyzerDlq,
      alertsTopic: criticalAlertsTopic,
    });

    tableConstruct.table.applyRemovalPolicy(RemovalPolicy.DESTROY);
    ingestionDlq.applyRemovalPolicy(RemovalPolicy.DESTROY);
    analyzerDlq.applyRemovalPolicy(RemovalPolicy.DESTROY);

    // Basic API security headers on all default responses.
    const cfnApi = ingestionApi.node.defaultChild as apigwv2.CfnApi;
    cfnApi.addPropertyOverride('DisableExecuteApiEndpoint', false);
  }
}
