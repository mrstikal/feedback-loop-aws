# AI-Powered Intelligent Feedback Loop

[![Node.js](https://img.shields.io/badge/Node.js-20+-green)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9+-blue)](https://www.typescriptlang.org/)
[![AWS CDK](https://img.shields.io/badge/AWS%20CDK-2.187+-orange)](https://aws.amazon.com/cdk/)
[![Next.js](https://img.shields.io/badge/Next.js-16+-black)](https://nextjs.org/)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

**Production-grade serverless demo** showcasing real-time customer feedback ingestion, AI sentiment analysis with Amazon Bedrock, single-table DynamoDB storage, and critical alerting with exponential backoff retry strategies.

> **What makes this different from typical demos?** This project implements production-grade patterns: dependency injection for testability, idempotent processing (SHA-256), dead-letter queues, observability with SLO alarms, three-tier AI fallback (Bedrock → Comprehend → heuristic), security headers, API Gateway throttling, and a complete testing pyramid.

## 🏗 Architecture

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

### Component Overview

- **Ingestion Service** – Validates payloads (AJV schema), computes SHA-256 event IDs for idempotency, publishes to EventBridge with audit logging
- **Analyzer Service** – Three-tier AI analysis: Bedrock (Claude) → Comprehend fallback → heuristic with response caching in DynamoDB (TTL)
- **Notifier Service** – Sends critical alerts to Slack with exponential backoff retry (max 3 attempts) and throttling per customer per hour via DynamoDB conditional writes
- **Dashboard** – Next.js 16 with real-time SSE stream, sentiment charts (Recharts), pagination, filtering, and sorting
- **Infrastructure** – CDK with custom constructs for DynamoDB (single-table design), EventBridge, CloudWatch monitoring dashboard with SLO alarms
- **Testing** – Complete pyramid: unit tests with DI mocks, integration tests, e2e workflow tests, cloud smoke tests

## 🛠 Tech Stack

| Component | Technology | Purpose |
|-----------|------------|---------|
| **Runtime** | Node.js 20 LTS | Lambda execution |
| **Language** | TypeScript 5.9 | Type safety across all workspaces |
| **Infrastructure** | AWS CDK 2.187 | Infrastructure as Code |
| **AI/ML** | Amazon Bedrock (Claude) | Primary sentiment analysis |
| **AI Fallback** | Amazon Comprehend | Secondary sentiment analysis |
| **Database** | DynamoDB (single-table) | Feedback storage with GSIs |
| **Event Bus** | Amazon EventBridge | Decoupled service communication |
| **Notifications** | Amazon SNS + Lambda | Critical alert distribution |
| **Frontend** | Next.js 16 (App Router) | Real-time dashboard |
| **Charts** | Recharts | Sentiment visualization |
| **Validation** | AJV | Request schema validation |
| **Logging** | Pino | Structured logging |
| **Monitoring** | CloudWatch + X-Ray | Metrics, alarms, tracing |
| **CI/CD** | GitHub Actions | Automated deployment pipeline |

## 📁 Monorepo Layout

```
feedback-loop/
├── infra/                    # AWS CDK stack and custom constructs
│   ├── lib/                 # DynamoDB, EventBridge, Monitoring constructs
│   └── bin/                 # CDK app entry point
├── services/                # Lambda functions
│   ├── ingestion/           # API Gateway → EventBridge handler
│   ├── analyzer/           # Bedrock/Comprehend analysis with caching
│   └── notifier/           # SNS → Slack with retry logic
├── dashboard/               # Next.js 16 dashboard
│   ├── app/                # App Router pages and API routes
│   ├── components/         # FeedbackTable, SentimentChart
│   └── types/              # TypeScript interfaces
├── tests/                   # Test suite
│   ├── integration/        # API and service integration tests
│   └── e2e/                # End-to-end workflow tests
├── scripts/                 # Build and utility scripts
│   ├── build-lambda-bundles.mjs
│   └── feedback-simulator.mjs
├── .github/workflows/       # CI/CD pipeline
└── package.json             # Root workspace configuration
```

## 🚀 Quick Start

### Prerequisites

- Node.js 20 LTS (recommended: `20.x`)
- AWS CLI configured with credentials
- CDK bootstrap done in target account/region

### Local Setup

```bash
# Install dependencies
npm install

# Build all workspaces
npm run build

# Run tests
npm run test

# Start dashboard + simulator for local demo
npm run demo
```

**One-command demo:** `npm run demo` starts both the Next.js dashboard and feedback simulator in parallel.

### Deploy to AWS

```bash
# Deploy infrastructure
make deploy

# Destroy resources (when done)
make destroy
```

## 📊 Dashboard

The Next.js dashboard provides real-time monitoring of feedback sentiment:

- **Real-time SSE stream** – Live updates every 5 seconds
- **Sentiment trend chart** – Visual timeline of sentiment scores
- **Filterable feedback table** – Search by source, category, text
- **Pagination** – Next/previous with cursor-based pagination
- **Sorting** – By date or sentiment score

**Access:** `http://localhost:3000` (after `npm run dev:dashboard`)

## 🧪 Testing Strategy

| Test Level | Location | Purpose |
|------------|----------|---------|
| **Unit** | Service handler tests | Test business logic with DI mocks |
| **Integration** | `tests/integration/` | Test API endpoints and service interactions |
| **E2E** | `tests/e2e/workflow.test.ts` | Test complete ingestion → analysis → alert flow |
| **Cloud Smoke** | `tests/integration/cloud.smoke.test.ts` | Validate deployed infrastructure |

Run cloud smoke test against deployed stack:

```bash
# Set required environment variables
export FEEDBACK_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com/feedback
export FEEDBACK_TABLE_NAME=<dynamodb-table-name>
export AWS_REGION=<region>

# Run test
npm run test:cloud
```

## 🔧 Production Features

### Idempotent Processing
- SHA-256 hash of canonical payload ensures duplicate events are ignored
- Conditional writes in DynamoDB prevent duplicate analysis

### Three-Tier AI Fallback
1. **Amazon Bedrock** (Claude) – Primary analysis with guardrail support
2. **Amazon Comprehend** – Fallback when Bedrock unavailable
3. **Heuristic analysis** – Local fallback with keyword detection

### Alert Throttling
- DynamoDB conditional writes limit alerts to 1 per customer per hour
- Prevents alert spam while ensuring critical issues are notified

### Exponential Backoff Retry
- Slack webhook failures retry with `500ms → 1000ms → 2000ms` delays
- Configurable max attempts via `SLACK_MAX_ATTEMPTS`

### Observability
- **CloudWatch Dashboard** – Lambda invocations, errors, DynamoDB capacity, DLQ backlog
- **SLO Alarms** – p95 latency alarms for ingestion (<100ms) and analyzer (<2s)
- **X-Ray Tracing** – End-to-end request tracing enabled on all Lambdas
- **Structured Logging** – Pino with correlation IDs across services

### Security
- **API Gateway throttling** – 50 burst, 100 steady-state rate limit
- **Security headers** – `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`
- **Bedrock Guardrails** – Content filtering and safety checks
- **Least-privilege IAM** – Bedrock + data plane access only

### Feature Flags
- `FF_ENABLE_CRITICAL_ALERTS` – Toggle critical alert notifications
- `FF_ENABLE_AUDIT_LOG` – Enable/disable DynamoDB audit logging
- `FF_ENABLE_SLACK_NOTIFICATIONS` – Toggle Slack delivery
- `ENABLE_COMPREHEND_FALLBACK` – Enable Comprehend fallback

## 🎮 Demo Feedback Simulator

Generate realistic feedback traffic for demo sessions:

```bash
# Create .env file with your API endpoint
echo "FEEDBACK_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com/feedback" > .env
echo "FEEDBACK_SIMULATOR_INTERVAL_MS=1500" >> .env
echo "FEEDBACK_SIMULATOR_TOTAL=200" >> .env
echo "FEEDBACK_SIMULATOR_CUSTOMERS=30" >> .env

# Start simulator
npm run simulate:feedback

# Or start dashboard + simulator together
npm run demo
```

**Demo flow (recommended):**
1. Run `npm run demo` – starts both dashboard and simulator in parallel
2. Open `http://localhost:3000`
3. Watch real-time feedback appear in dashboard

**Alternative manual flow:**
1. Terminal 1: `npm run dev:dashboard`
2. Terminal 2: `npm run simulate:feedback`
3. Open `http://localhost:3000`

## ⚙️ Environment Variables

See `.env.example` for complete list:

| Variable | Default | Description |
|----------|---------|-------------|
| `BEDROCK_MODEL_ID` | `anthropic.claude-3-haiku-20240307-v1:0` | Bedrock model ID |
| `BEDROCK_GUARDRAIL_ID` | `zemk0th7xbx2` | Bedrock guardrail ID |
| `BEDROCK_CACHE_ENABLED` | `true` | Enable response caching |
| `BEDROCK_CACHE_TTL_SECONDS` | `86400` | Cache TTL (24h) |
| `ENABLE_COMPREHEND_FALLBACK` | `false` | Enable Comprehend fallback |
| `FF_ENABLE_CRITICAL_ALERTS` | `true` | Enable critical alerts |
| `FF_ENABLE_AUDIT_LOG` | `true` | Enable audit logging |
| `FF_ENABLE_SLACK_NOTIFICATIONS` | `true` | Enable Slack notifications |
| `ENABLE_PROVISIONED_CONCURRENCY` | `false` | Enable Lambda provisioned concurrency |

## ⚠️ Cost Warning

**⚠️ COST WARNING**
Before deploying, set up AWS Budgets with a $5 alarm to prevent unexpected charges.
This demo uses real AWS services that incur costs. Always destroy resources with
`make destroy` when done testing.

## 📈 Key Production Patterns

- **Dependency Injection** – `createHandler` pattern enables easy unit testing
- **Single-table DynamoDB** – Efficient data modeling with GSIs for sentiment/category queries
- **Event-driven decoupling** – Services communicate via EventBridge, not direct calls
- **Dead-letter queues** – DLQs for both ingestion and analyzer Lambdas
- **Structured logging** – Pino with correlation IDs for traceability
- **CloudWatch dashboard widgets** – Pre-built monitoring for core metrics
- **Least-privilege IAM** – Bedrock + data plane access only

## 🔄 CI/CD Pipeline

GitHub Actions workflow (`/.github/workflows/deploy.yml`):
- **PR validation** – Build, lint, test
- **Staging deployment** – Manual trigger with `workflow_dispatch`
- **Production deployment** – Manual trigger with environment approval
- **Cloud smoke tests** – Optional post-deployment validation

## 📄 License

MIT License - see [LICENSE](LICENSE) file for details.