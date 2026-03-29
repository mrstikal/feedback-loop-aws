#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function loadEnvFile() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(scriptDir, '..');
  const envPath = path.join(repoRoot, '.env');

  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separatorIndex = line.indexOf('=');
    if (separatorIndex <= 0) continue;

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, '');

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const rawEndpoint = process.env.FEEDBACK_API_URL;
if (!rawEndpoint) {
  console.error(
    'Missing FEEDBACK_API_URL in .env. Example: FEEDBACK_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com/feedback',
  );
  process.exit(1);
}

const endpoint = rawEndpoint.endsWith('/feedback')
  ? rawEndpoint
  : `${rawEndpoint.replace(/\/$/, '')}/feedback`;

const intervalMs = Number.parseInt(process.env.FEEDBACK_SIMULATOR_INTERVAL_MS ?? '2000', 10);
const totalMessages = Number.parseInt(process.env.FEEDBACK_SIMULATOR_TOTAL ?? '0', 10);
const customerPool = Number.parseInt(process.env.FEEDBACK_SIMULATOR_CUSTOMERS ?? '25', 10);

if (Number.isNaN(intervalMs) || intervalMs < 200) {
  console.error('FEEDBACK_SIMULATOR_INTERVAL_MS must be >= 200');
  process.exit(1);
}

const sources = ['web', 'mobile', 'email', 'chat'];

const scenarios = [
  {
    weight: 20,
    category: 'very_positive',
    text: 'Excellent and awesome support. Great, fast, good response and I love the whole experience.',
  },
  {
    weight: 20,
    category: 'positive',
    text: 'Great support and fast resolution. Good update, thanks for the help.',
  },
  {
    weight: 20,
    category: 'neutral',
    text: 'Order arrived on time. Tracking worked, but I still have a few general questions.',
  },
  {
    weight: 20,
    category: 'negative',
    text: 'Payment failed and the flow is slow. I have a problem and this issue is still unresolved.',
  },
  {
    weight: 20,
    category: 'very_negative',
    text: 'I am angry. Payment failed, refund missing, account charged twice, support is slow and cannot help. Urgent problem.',
  },
];

function pickWeighted(items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * total;
  for (const item of items) {
    cursor -= item.weight;
    if (cursor <= 0) return item;
  }
  return items[items.length - 1];
}

function randomCustomerId() {
  const id = Math.floor(Math.random() * customerPool) + 1;
  return `demo-customer-${String(id).padStart(3, '0')}`;
}

function randomSource() {
  return sources[Math.floor(Math.random() * sources.length)];
}

function buildPayload() {
  const scenario = pickWeighted(scenarios);
  return {
    customerId: randomCustomerId(),
    source: randomSource(),
    message: scenario.text,
    metadata: {
      demoScenario: scenario.category,
      generatedBy: 'feedback-simulator',
    },
    createdAt: new Date().toISOString(),
  };
}

let sent = 0;
let stopped = false;

async function sendOne() {
  const payload = buildPayload();
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const bodyText = await response.text();
    let body = {};
    if (bodyText) {
      try {
        body = JSON.parse(bodyText);
      } catch {
        body = { raw: bodyText };
      }
    }

    if (!response.ok) {
      console.error(`[${new Date().toISOString()}] FAIL ${response.status}`, body);
      return;
    }

    sent += 1;
    console.log(
      `[${new Date().toISOString()}] OK #${sent} customer=${payload.customerId} source=${payload.source} eventId=${body.eventId ?? 'n/a'}`,
    );

    if (totalMessages > 0 && sent >= totalMessages) {
      stop(0);
    }
  } catch (error) {
    console.error(`[${new Date().toISOString()}] ERROR`, error instanceof Error ? error.message : error);
  }
}

const timer = setInterval(() => {
  void sendOne();
}, intervalMs);

console.log('Feedback simulator started');
console.log(`Endpoint: ${endpoint}`);
console.log(`Interval: ${intervalMs} ms`);
console.log(`Total: ${totalMessages > 0 ? totalMessages : 'infinite'}`);
console.log('Press Ctrl+C to stop.');

void sendOne();

function stop(code) {
  if (stopped) return;
  stopped = true;
  clearInterval(timer);
  console.log(`Simulator stopped. Sent messages: ${sent}`);
  process.exit(code);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
