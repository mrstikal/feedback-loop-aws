# AI-Powered Intelligent Feedback Loop

Event-driven AWS demo for real-time customer feedback ingestion, AI analysis with Amazon Bedrock, single-table DynamoDB storage, and critical alerting.

## Architecture

```mermaid
graph TB
    C[Client] -->|POST /feedback| APIGW[API Gateway]
    APIGW --> L1[Ingestion Lambda]
    L1 --> EB[EventBridge]
    EB --> L2[Analyzer Lambda]
    L2 --> BR[Amazon Bedrock]
    L2 --> DDB[DynamoDB]
    L2 -->|if critical| SNS[SNS]
    SNS --> SLACK[Slack]
    SNS --> EMAIL[Email]
```

## Monorepo Layout

- `infra`: AWS CDK stack and custom constructs
- `services/ingestion`: ingestion Lambda
- `services/analyzer`: analyzer Lambda
- `services/notifier`: SNS to Slack notifier Lambda
- `dashboard`: Next.js 14 dashboard
- `tests`: integration and e2e scaffolding

## Prerequisites

- Node.js 20 LTS (recommended: `20.x`)
- AWS CLI configured
- CDK bootstrap done in target account/region

## Local Setup

```bash
npm install
npm run build
npm run test
```

## Run In Browser (localhost)

1. Install dependencies:

```bash
npm install
```

2. Start dashboard dev server from repo root:

```bash
npm run dev:dashboard
```

3. Open:

```text
http://localhost:3000
```

Notes:
- If `FEEDBACK_TABLE_NAME` is not set for the dashboard, page still opens and shows empty data.
- To read real DynamoDB data locally, create `dashboard/.env.local` with:

```bash
FEEDBACK_TABLE_NAME=<your-dynamodb-table-name>
AWS_REGION=<your-region>
```

- Local Next.js API route uses your local AWS credentials (`aws configure` / env vars).

## Demo Feedback Simulator

Use this to generate automatic traffic for recruiter/demo sessions.
Simulator automatically reads variables from repository-root `.env`.

1. Create and fill local `.env` in repository root (required by simulator):

```env
FEEDBACK_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com/feedback
FEEDBACK_SIMULATOR_INTERVAL_MS=1500
FEEDBACK_SIMULATOR_TOTAL=200
FEEDBACK_SIMULATOR_CUSTOMERS=30
```

2. Start simulator:

```bash
npm run simulate:feedback
```

3. Open dashboard:

```text
http://localhost:3000
```

Recommended demo flow:
- Terminal 1: `npm run dev:dashboard`
- Terminal 2: simulator command above
- Wait ~10-30s for ingestion + analysis + DynamoDB writes to appear

One-command mode:

```bash
npm run demo
```

This starts dashboard + simulator in parallel.

## Deploy

```bash
make deploy
```

Destroy resources:

```bash
make destroy
```

## Environment Variables

See `.env.example` and package-level examples in service folders.

## Cost Warning

⚠️ COST WARNING
Before deploying, set up AWS Budgets with a $5 alarm to prevent unexpected charges.
This demo uses real AWS services that incur costs. Always destroy resources with
`make destroy` when done testing.

## Key Production Features

- Idempotent ingestion event IDs (SHA-256 hash)
- Event-driven decoupling via EventBridge
- Single-table DynamoDB with GSIs for sentiment/category access patterns
- DLQs for Lambdas
- Structured logs via Pino
- CloudWatch dashboard widgets for core metrics
- Least-privilege IAM for Bedrock + data plane access
