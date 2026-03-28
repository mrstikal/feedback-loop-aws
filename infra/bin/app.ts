import * as cdk from 'aws-cdk-lib';
import { FeedbackStack } from '../lib/feedback-stack.js';

const app = new cdk.App();

new FeedbackStack(app, 'FeedbackLoopStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'eu-central-1',
  },
});