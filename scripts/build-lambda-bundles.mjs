#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const infraLambdaDir = path.join(repoRoot, 'infra', '.lambda');

const jobs = [
  {
    name: 'ingestion',
    entry: path.join(repoRoot, 'services', 'ingestion', 'src', 'handler.ts'),
  },
  {
    name: 'analyzer',
    entry: path.join(repoRoot, 'services', 'analyzer', 'src', 'handler.ts'),
  },
  {
    name: 'notifier',
    entry: path.join(repoRoot, 'services', 'notifier', 'src', 'handler.ts'),
  },
];

fs.rmSync(infraLambdaDir, { recursive: true, force: true });
fs.mkdirSync(infraLambdaDir, { recursive: true });

for (const job of jobs) {
  const outdir = path.join(infraLambdaDir, job.name);
  fs.mkdirSync(outdir, { recursive: true });

  await build({
    entryPoints: [job.entry],
    outfile: path.join(outdir, 'index.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    sourcemap: false,
    minify: true,
    external: ['@aws-sdk/*'],
  });

  console.log(`Bundled ${job.name} -> ${path.relative(repoRoot, outdir)}`);
}