# Architecture Decisions

## ADR-001: Event-driven ingestion
Use API Gateway + Lambda + EventBridge to decouple request handling from AI analysis latency.

## ADR-002: Single-table DynamoDB
Store feedback metadata and analysis as separate entities under same partition key for efficient retrieval.

## ADR-003: Bedrock model
Default model is Claude 3 Haiku for low latency and lower inference cost.

## ADR-004: Critical alert threshold
Sentiment score below 20 triggers SNS fan-out to operations channels.