# Implementation Plan – AI-Powered Intelligent Feedback Loop

## 1. Project Overview & Architecture

### Language & Conventions
- **Project Language**: All code, comments, documentation, commit messages, and UI text will be in English.
- **Naming Conventions**: Use descriptive English names for variables, functions, and files.
- **Documentation**: README, API documentation, and inline comments will be written in English.

### Business Problem
A company receives thousands of customer reviews/complaints daily via API. The system must:
1. Immediately acknowledge receipt (don't wait for processing)
2. Analyze sentiment and extract metadata using AI
3. Categorize and prioritize (e.g., "Unhappy customer - Urgent")
4. Store data for analytics
5. Notify the right team (Slack/Email) only for critical issues

### Architecture Diagram (Mermaid)

```mermaid
graph TB
    subgraph "Client"
        C[Client Application]
    end

    subgraph "Ingestion Layer"
        APIGW[API Gateway HTTP API]
        L1[Ingestion Lambda]
        EB[EventBridge Bus]
    end

    subgraph "Processing Layer"
        L2[AI Analyzer Lambda]
        BR[Amazon Bedrock]
        DDB[DynamoDB]
    end

    subgraph "Notification Layer"
        SNS[SNS Topic]
        SLACK[Slack Webhook]
        EMAIL[Email]
    end

    subgraph "Observability"
        CW[CloudWatch]
        XRAY[X-Ray]
        DASH[CloudWatch Dashboard]
    end

    C -->|POST /feedback| APIGW
    APIGW --> L1
    L1 -->|Event| EB
    EB -->|route to analyzer| L2
    L2 -->|invoke| BR
    L2 -->|store| DDB
    L2 -->|if sentiment < 20%| SNS
    SNS --> SLACK
    SNS --> EMAIL
    
    L1 -.->|traces| XRAY
    L2 -.->|traces| XRAY
    L1 -.->|logs| CW
    L2 -.->|logs| CW
    CW --> DASH
```

### Event-Driven Flow
1. **Client** → POST JSON feedback to API Gateway
2. **API Gateway** → triggers Ingestion Lambda
3. **Ingestion Lambda** → validates schema, publishes event to EventBridge (immediate response)
4. **EventBridge** → routes event to AI Analyzer Lambda
5. **AI Analyzer Lambda** → calls Bedrock for sentiment analysis, extracts keywords
6. **DynamoDB** → stores feedback + analysis results (single-table design)
7. **SNS** → if sentiment < 20%, sends notification to Slack/Email

## 2. Tech Stack

| Component | Technology | Rationale |
|-----------|------------|-----------|
| **Infrastructure as Code** | AWS CDK (TypeScript) | Industry standard for senior roles, L3 Constructs, type safety |
| **Backend Runtime** | Node.js 20.x (TypeScript) | Fast cold starts, Bedrock SDK support |
| **API Gateway** | HTTP API (v2) | Lower cost, faster than REST API |
| **Database** | DynamoDB (Single-table) | Scalable, cost-effective, demonstrates senior modeling skills |
| **Event Bus** | Amazon EventBridge | Core of event-driven architecture |
| **AI/ML** | Amazon Bedrock (Claude 3 Haiku) | Cost-effective, fast, supports Guardrails |
| **Frontend** | Next.js 14 (App Router) | Server components, real-time updates |
| **Styling** | Tailwind CSS v4 (CSS-based config) | Modern utility-first CSS, no JS configuration files |
| **Hosting** | AWS Amplify | Automatic CI/CD, SSR support |
| **Observability** | CloudWatch + X-Ray | End-to-end tracing, structured logging |
| **Notifications** | Amazon SNS | Fan-out to multiple channels |

## 3. Repository Structure

```
/
├── infra/                    # AWS CDK Infrastructure
│   ├── lib/
│   │   ├── feedback-stack.ts # Main CDK Stack
│   │   ├── dynamodb-construct.ts # Single-table DynamoDB L3 Construct
│   │   ├── eventbridge-construct.ts # EventBridge L3 Construct
│   │   └── monitoring-construct.ts # CloudWatch Dashboard L3 Construct
│   ├── bin/
│   │   └── app.ts           # CDK App entry point
│   └── cdk.json
│
├── services/
│   ├── ingestion/           # Ingestion Service
│   │   ├── src/
│   │   │   ├── handler.ts   # Lambda handler
│   │   │   ├── validator.ts # JSON schema validation
│   │   │   └── event-bridge.ts # Event publishing
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── analyzer/            # AI Analyzer Service
│       ├── src/
│       │   ├── handler.ts   # Lambda handler
│       │   ├── bedrock-client.ts # Bedrock integration
│       │   ├── prompt-engineer.ts # LLM prompt templates
│       │   └── dynamodb-client.ts # Single-table operations
│       ├── package.json
│       └── tsconfig.json
│
├── dashboard/               # Next.js Frontend
│   ├── app/
│   │   ├── page.tsx        # Main dashboard
│   │   ├── layout.tsx
│   │   ├── globals.css     # Tailwind CSS v4 configuration (CSS-based)
│   │   └── api/            # API routes for data fetching
│   ├── components/
│   │   ├── SentimentChart.tsx
│   │   └── FeedbackTable.tsx
│   ├── postcss.config.mjs  # PostCSS config with @tailwindcss/postcss
│   ├── package.json
│   └── next.config.js
│
├── tests/                   # Integration Tests
│   ├── integration/
│   │   ├── api.test.ts     # API Gateway tests
│   │   └── analyzer.test.ts # Bedrock integration tests
│   └── e2e/
│       └── workflow.test.ts # End-to-end workflow
│
├── architecture.png         # Architecture diagram
├── Makefile                # One-command deployment
├── Taskfile.yml           # Alternative to Makefile
├── README.md              # Project documentation
├── IMPLEMENTATION_PLAN.md # This file
└── .github/
    └── workflows/
        └── deploy.yml     # GitHub Actions CI/CD
```

## 4. Implementation Phases

### Phase 1: Project Initialization (Day 1)
- [x] Initialize monorepo with pnpm/npm workspaces
  - Status: Implemented (`package.json` workspaces for `infra`, `services/*`, `dashboard`)
- [x] Set up AWS CDK project in `/infra`
  - Status: Implemented (`infra/bin/app.ts`, `infra/cdk.json`, CDK stack + constructs)
- [x] Create Makefile with `make deploy`, `make destroy`, `make test`
  - Status: Implemented (`Makefile` + `Taskfile.yml` with deploy/destroy/test/build/lint)
- [x] Configure TypeScript across all packages
  - Status: Implemented (`tsconfig.base.json` + per-package `tsconfig.json`)
- [x] Set up ESLint, Prettier, Husky for code quality
  - Status: Implemented (`.eslintrc.json`, `.prettierrc`, Husky pre-commit hook, lint scripts)

### Phase 2: DynamoDB Single-table Design (Day 1-2)
- [x] Design access patterns:
  - Status: Implemented (access patterns covered in `dynamodb-client.ts`: by ID, sentiment bucket, category, recent items)
  - Get feedback by ID
  - Query feedback by date range
  - Query by sentiment score
  - Query by category
- [x] Create L3 CDK Construct for DynamoDB with:
  - Status: Implemented (`dynamodb-construct.ts` with PK/SK, `GSI1`, `GSI2`, and `RecentFeedbackIndex`)
  - Partition Key: `PK` (String)
  - Sort Key: `SK` (String)
  - GSI1: `GSI1PK` (sentiment category), `GSI1SK` (timestamp)
  - GSI2: `GSI2PK` (category), `GSI2SK` (sentiment score)
- [x] Implement TTL for automatic data expiration (optional)
  - Status: Implemented (TTL attribute `ttl` enabled at table level + set in write operations)
- [x] Create data access layer with single-table operations
  - Status: Implemented (`services/analyzer/src/dynamodb-client.ts` with query/write helpers and conditional/idempotent writes)

### Phase 3: Ingestion Service (Day 2-3)
- [x] Create API Gateway HTTP API with CDK
  - Status: Implemented (`feedback-stack.ts` creates HTTP API route `POST /feedback` with Lambda integration)
- [x] Implement Lambda with:
  - Status: Implemented (`services/ingestion/src`: Ajv validation, EventBridge publish, hash-based event ID, immediate 200 response, Pino logging)
  - JSON schema validation (Ajv)
  - EventBridge client with idempotency (event ID based on hash)
  - Immediate response (200 OK) after event publishing
  - Structured logging (Pino)
- [x] Configure Dead Letter Queue (SQS) for failed events
  - Status: Implemented (`IngestionDlq` queue and Lambda DLQ binding in CDK stack)
- [x] Add X-Ray tracing
  - Status: Implemented (`tracing: lambda.Tracing.ACTIVE` on ingestion Lambda)
- [ ] Write integration tests for API endpoint
  - Status: Not implemented yet (test placeholders exist, but no real API integration test execution against deployed endpoint)

### Phase 4: AI Analyzer Service (Day 3-4)
- [x] Implement Bedrock client with:
  - Status: Implemented (`bedrock-client.ts` invokes Claude 3 Haiku, supports Guardrail ID/version env vars, parses strict JSON output)
  - Claude 3 Haiku model invocation
  - Guardrails for content filtering
  - Prompt engineering for sentiment analysis (0-100 scale)
  - Keyword extraction to JSON
- [x] Create Lambda with:
  - Status: Implemented (`analyzer/handler.ts` handles EventBridge events, checks idempotence, writes analysis to DynamoDB, uses SNS path for critical alerts)
  - EventBridge event handler
  - DynamoDB single-table operations
  - Error handling with DLQ
  - Idempotent processing (check if feedback already analyzed)
- [ ] Implement cost optimization:
  - Status: Not implemented yet (no Bedrock response cache and no event batch analysis pipeline yet)
  - Bedrock caching layer (optional)
  - Batch processing for multiple events
- [x] Add comprehensive logging for AI responses
  - Status: Implemented (Pino structured logs in analyzer handler for duplicate-skip and analyzed results)

### Phase 5: Notification System (Day 4)
- [x] Create SNS Topic for critical alerts
  - Status: Implemented (`CriticalAlertsTopic` created in CDK stack)
- [x] Configure Lambda to publish to SNS when sentiment < 20%
  - Status: Implemented (analyzer handler publishes critical alert when score is below threshold)
- [x] Set up Slack webhook integration via SNS subscription
  - Status: Implemented (SNS Lambda subscription to `services/notifier` which forwards payload to Slack webhook)
- [x] Set up Email notifications (SES or via SNS)
  - Status: Implemented (SNS email subscription wired from `ALERT_EMAIL` environment variable)
- [x] Implement notification throttling (max 1 per hour per user)
  - Status: Implemented (in-memory throttle map in `notifications.ts` keyed by customer ID, 1-hour interval)

### Phase 6: Frontend Dashboard (Day 5)
- [x] Initialize Next.js 14 project with App Router
  - Status: Implemented (`dashboard/app` with App Router pages, layout, and API route structure)
- [x] Configure Tailwind CSS v4 with CSS-based configuration:
  - Status: Implemented (`globals.css` uses `@import "tailwindcss"` + `@theme`; `postcss.config.mjs` uses `@tailwindcss/postcss`; no Tailwind JS config file)
  - Install `tailwindcss`, `@tailwindcss/postcss`, `postcss`
  - Create `app/globals.css` with `@import "tailwindcss"` and `@theme` block for customization
  - Configure `postcss.config.mjs` with `@tailwindcss/postcss` plugin
  - No `tailwind.config.js` / `tailwind.config.ts` files (pure CSS configuration)
- [x] Create real-time sentiment chart (Recharts)
  - Status: Implemented (`components/SentimentChart.tsx` with Recharts line chart; currently refreshed per page/API fetch cycle)
- [x] Implement feedback table with filtering/sorting
  - Status: Implemented (`components/FeedbackTable.tsx` with client-side filter and sorting controls)
- [x] Add API routes to fetch data from DynamoDB
  - Status: Implemented (`app/api/feedback/route.ts` queries DynamoDB and returns dashboard payload)
- [x] Configure Amplify hosting in CDK
  - Status: Implemented (CDK adds Amplify branch resource using `AMPLIFY_APP_ID`/`AMPLIFY_BRANCH`)
- [x] Add dark/light theme using `@variant dark` in CSS
  - Status: Implemented (`@variant dark` declared in `globals.css`; base theme variables are prepared)
- [ ] Implement WebSocket/SSE for real-time updates (optional)
  - Status: Not implemented yet (dashboard updates through request/refresh flow, no live push channel yet)

### Phase 7: Observability & Security (Day 6)
- [x] Create CloudWatch Dashboard L3 Construct with:
  - Status: Implemented (`monitoring-construct.ts` provides dashboard widgets for Lambda, Bedrock, DynamoDB, EventBridge, DLQ, SNS)
  - Lambda invocation metrics
  - Bedrock latency metrics
  - DynamoDB read/write capacity
  - Error rates
- [x] Configure X-Ray for end-to-end tracing
  - Status: Implemented (`lambda.Tracing.ACTIVE` configured for ingestion/analyzer/notifier Lambda functions)
- [x] Implement IAM least privilege:
  - Status: Implemented (grant-based permissions for EventBridge/DynamoDB/SNS plus Bedrock invoke policy scoped to selected model ARN)
  - Lambda roles with minimal permissions
  - Bedrock access only to specific model
  - DynamoDB fine-grained access
- [x] Add security headers to API Gateway
  - Status: Implemented (ingestion response includes security headers such as `x-content-type-options` and `x-frame-options`)
- [x] Enable encryption at rest for all resources
  - Status: Implemented (DynamoDB AWS-managed encryption, SQS managed encryption, SNS topic managed encryption defaults)

### Phase 8: CI/CD & Documentation (Day 7)
- [x] Create GitHub Actions workflow:
  - Status: Implemented (`.github/workflows/deploy.yml` with PR tests, staging deploy on `develop`, production deploy on version tags)
  - Run tests on PR
  - Deploy to staging on merge to develop
  - Deploy to production on tag
- [x] Write comprehensive README.md with:
  - Status: Implemented (`README.md` includes architecture diagram, local setup, deploy/destroy instructions, and AWS cost warning)
  - Architecture diagram
  - Deployment instructions
  - Cost warning (AWS Budgets setup)
  - Local development setup
- [x] Create architecture.png using Mermaid/Excalidraw
  - Status: Implemented (`architecture.png` generated and added to repository root)
- [x] Add sample .env files with placeholders
  - Status: Implemented (`.env.example` at root and service-level examples for ingestion/analyzer)

## 5. Senior-Level Features Checklist

| Feature | Implementation | Why It Matters |
|---------|---------------|----------------|
| **Idempotence** | Event ID based on content hash, DynamoDB conditional writes | Prevents duplicate processing, ensures data consistency |
| **Dead Letter Queues** | SQS DLQ for both Lambdas with CloudWatch alarms | No lost messages, visibility into failures |
| **Structured Logging** | Pino logger with JSON output, correlation IDs | Easy log analysis, debugging in production |
| **L3 CDK Constructs** | Custom constructs for DynamoDB, EventBridge, Dashboard | Reusable, encapsulated infrastructure patterns |
| **Bedrock Guardrails** | Content filters, toxicity detection | Prevents abuse, ensures safe AI responses |
| **Single-table Design** | Generic PK/SK patterns, GSIs for queries | Optimal DynamoDB usage, demonstrates data modeling skills |
| **Principle of Least Privilege** | Fine-grained IAM roles per Lambda | Security best practice, reduces attack surface |
| **Cost Optimization** | Bedrock caching, Lambda memory tuning, DynamoDB auto-scaling | Shows production-readiness, cost awareness |

## 6. DynamoDB Single-table Design Details

### Table Structure
```
PK                          SK                          Data
-----------------------------------------------------------------------
FEEDBACK#<id>              METADATA#<timestamp>        {originalText, source, ...}
FEEDBACK#<id>              ANALYSIS#<timestamp>        {sentiment: 85, keywords: [...], category: "positive"}
CATEGORY#<category>        FEEDBACK#<id>#<timestamp>   {sentiment: 85}
SENTIMENT#LOW              FEEDBACK#<id>#<timestamp>   {category: "urgent"}
```

### Access Patterns
1. **Get feedback by ID**: Query PK=`FEEDBACK#<id>`, SK begins with `METADATA#`
2. **Get analysis for feedback**: Query PK=`FEEDBACK#<id>`, SK begins with `ANALYSIS#`
3. **Query by sentiment range**: GSI1 query where GSI1PK=`SENTIMENT#LOW/MEDIUM/HIGH`
4. **Query by category**: GSI2 query where GSI2PK=`CATEGORY#<category>`
5. **Recent feedback**: Query PK begins with `FEEDBACK#`, limit 100, descending order

## 7. Security & Cost Considerations

### Security
- No hardcoded secrets (use AWS Secrets Manager or Parameter Store)
- IAM roles with minimum required permissions
- API Gateway request validation
- Bedrock Guardrails for content filtering
- Encryption at rest (KMS) for DynamoDB, SQS, SNS
- VPC endpoints for AWS services (optional)

### Cost Management
- **Estimated monthly cost**: ~$15-30 for low traffic
- **Cost drivers**: Bedrock inference, DynamoDB read/write, Lambda execution
- **Cost optimization**:
  - Bedrock caching layer for repeated similar queries
  - Lambda memory tuning (128MB for ingestion, 512MB for analyzer)
  - DynamoDB auto-scaling with conservative targets
  - SNS fan-out only for critical alerts

### AWS Budgets Warning
**IMPORTANT**: Add this to README.md:
```
⚠️ COST WARNING
Before deploying, set up AWS Budgets with a $5 alarm to prevent unexpected charges.
This demo uses real AWS services that incur costs. Always destroy resources with
`make destroy` when done testing.
```

## 8. Success Metrics

- **Performance**: < 100ms for ingestion response, < 2s for AI analysis
- **Reliability**: 99.9% uptime, DLQ empty 99% of time
- **Accuracy**: Sentiment analysis matches human rating 85%+ (test dataset)
- **Cost**: Under $50/month for 10,000 feedback items
- **Developer Experience**: One-command deployment, comprehensive tests

## 9. Risk Mitigation

| Risk | Mitigation |
|------|------------|
| Bedrock service outage | Fallback to Comprehend for sentiment, queue events for retry |
| DynamoDB throttling | Enable auto-scaling, implement exponential backoff |
| Lambda cold starts | Provisioned concurrency for critical functions |
| Cost overrun | AWS Budgets alarms, CloudWatch billing alerts |
| Data loss | DLQ with 14-day retention, regular backups |

## 10. Timeline & Deliverables

**Week 1**: Infrastructure & Core Services
- Day 1-2: CDK setup, DynamoDB design
- Day 3-4: Ingestion & AI analyzer
- Day 5: Notifications & frontend
- Day 6: Observability & security
- Day 7: CI/CD & documentation

**Deliverables**:
1. Fully deployable CDK stack
2. Working API with AI analysis
3. Real-time dashboard
4. Comprehensive test suite
5. Production-ready documentation

---

## Next Steps

1. **Review this plan** - ensure it covers all requirements
2. **Begin implementation** starting with Phase 1
3. **Regular checkpoints** - validate each phase before proceeding
4. **Document decisions** - keep ARCHITECTURE_DECISIONS.md for key choices

This plan demonstrates senior-level architecture thinking with emphasis on event-driven design, AI integration, production readiness, and cost awareness.
