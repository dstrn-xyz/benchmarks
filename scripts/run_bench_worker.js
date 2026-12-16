/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import path from 'path';

const file = process.argv[2];
const targetIndex = parseInt(process.argv[3], 10);

if (!file || Number.isNaN(targetIndex)) {
  process.stderr.write('usage: node run_bench_worker.js <file> <index>\n');
  process.exit(1);
}

process.env.DFW_BENCH_WORKER = '1';
process.env.DFW_BENCH_INDEX = String(targetIndex);

try {
  const mod = await import(path.resolve(file));
  if (typeof mod.default === 'function') {
    await mod.default();
  }
} catch (err) {
  process.stderr.write(`worker error in ${file}: ${err.message}\n${err.stack}\n`);
  process.exit(1);
}