/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const id = process.argv[2];
const mode = process.argv[3] || 'json';

if (!id) {
  process.stderr.write('usage: node run_server.js <framework_id> [mode]\n');
  process.exit(1);
}

const registryMap = {
  'dframework': { module: '../src/compare/dframework.js' },
  'node-http': { module: '../src/compare/node-http.js' },
  'fastify': { module: '../src/compare/fastify.js' },
  'h3-router': { module: '../src/compare/h3-router.js' },
  'hono': { module: '../src/compare/hono.js' },
  'express': { module: '../src/compare/express.js' },
  'hyperexpress': { module: '../src/compare/hyperexpress.js' },
  'uws': { module: '../src/compare/uws.js' },
  'next': { module: '../src/compare/next.js' },
};

const entry = registryMap[id];
if (!entry) {
  process.stderr.write(`unknown framework: ${id}\n`);
  process.exit(1);
}

const mod = await import(path.resolve(__dirname, entry.module));
if (typeof mod.default !== 'function') {
  process.stderr.write(`no default export for: ${id}\n`);
  process.exit(1);
}

process.on('message', (msg) => {
  if ((msg === 'gc' || msg?.type === 'gc') && typeof global.gc === 'function') {
    global.gc();
    if (process.send) process.send({ type: 'gc_done' });
  }
  if ((msg === 'mem' || msg?.type === 'mem') && process.send) {
    process.send({ type: 'mem', rss: process.memoryUsage().rss });
  }
});

const runTier = (port) => {
  process.send({ type: 'port', port });
  return new Promise((resolve) => {
    const handler = (msg) => {
      if (msg === 'done' || msg?.type === 'done') {
        process.removeListener('message', handler);
        resolve({ reqPerSec: 0, avgMs: 0, p95Ms: 0, p99Ms: 0, errors: 0, rssDelta: 0 });
      }
    };
    process.on('message', handler);
  });
};

try {
  const result = await mod.default(runTier, mode);
  if (result === null) {
    process.stderr.write(`framework ${id} adapter returned null (failed to start; check installed dependencies)\n`);
    process.exit(1);
  }
  process.exit(0);
} catch (err) {
  process.stderr.write(`framework ${id} error: ${err.message}\n`);
  process.exit(1);
}