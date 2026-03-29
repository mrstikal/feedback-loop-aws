import * as cdk from 'aws-cdk-lib';
import { config as loadDotEnv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FeedbackStack } from '../lib/feedback-stack.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv({ path: path.resolve(__dirname, '../../.env') });

const app = new cdk.App();

new FeedbackStack(app, 'FeedbackLoopStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'eu-central-1',
  },
});
