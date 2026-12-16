/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import fs from 'fs';
import http from 'http';
import { fork, execSync, spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { executeLoad } from './load.js';
import { parseCliArgs } from './args.js';
import { validateClosedLoop, loadResultProblem } from './runmeta.js';
import { guardChild, waitForPort, requestGc, requestMem, stopChild } from './ipc.js';

const __utilsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__utilsDir, '../..');
const logsDir = path.join(projectRoot, 'logs');

const c = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  accent: '\x1b[38;2;211;172;95m',
  muted: '\x1b[38;2;100;100;100m',
  green: '\x1b[38;2;127;191;140m',
  red: '\x1b[38;2;214;69;69m',
  sub: '\x1b[38;2;200;200;200m',
};

const clr = (color, text) => `${color}${text}${c.reset}`;

export const collectedResults = [];
let currentCategory = 'general';
let activeBenchmarkFile = null;
let scenarioCounter = 0;

export function setActiveBenchmarkFile(filePath) {
  activeBenchmarkFile = filePath ? path.resolve(filePath) : null;
  scenarioCounter = 0;
}

const isWorker = process.env.DFW_BENCH_WORKER === '1';
const targetIndex = process.env.DFW_BENCH_INDEX
  ? parseInt(process.env.DFW_BENCH_INDEX, 10)
  : null;
const workerScript = path.resolve(__utilsDir, '../../scripts/run_bench_worker.js');

const PROFILE = {
  httpDuration: 5_000,
  httpWarmup: 2_000,
  concurrency: 100,
  pipelining: 10,
  targetRuntimeMs: 1_500,
  repetitions: 3
};

export function getProfile() {
  const { has } = parseCliArgs();
  if (has(['quick', 'q'], 'quick')) {
    return {
      name: 'quick',
      httpDuration: 5_000,
      httpWarmup: 5_000,
      concurrency: 100,
      pipelining: 10,
      targetRuntimeMs: 1_000,
      repetitions: 1
    };
  }
  return { name: 'standard', ...PROFILE };
}

export function getFilter() {
  const { get, positional } = parseCliArgs();
  const flag = get(['filter', 'f'], 'filter');
  if (flag) return flag;
  if (positional.length > 0 && !positional[0].startsWith('-')) {
    return positional[0];
  }
  return null;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil(sorted.length * p / 100) - 1;
  return sorted[Math.max(0, idx)];
}

function stddev(arr, avg) {
  if (arr.length < 2) return 0;
  const sum = arr.reduce((s, v) => s + (v - avg) ** 2, 0);
  return Math.sqrt(sum / (arr.length - 1));
}

function consumeResult(value, sink) {
  if (value === null || value === undefined) return sink;
  if (typeof value === 'number') return sink + value;
  if (typeof value === 'string') return sink + value.length;
  return sink + 1;
}

function calibrateTimerOverhead() {
  const cal = 10000;
  const start = process.hrtime.bigint();
  for (let i = 0; i < cal; i++) {
    const s = process.hrtime.bigint();
    Number(process.hrtime.bigint() - s);
  }
  const elapsed = Number(process.hrtime.bigint() - start);
  return { overheadNs: elapsed / cal };
}

function calibrate(fn) {
  const cal = 500;
  const start = process.hrtime.bigint();
  for (let i = 0; i < cal; i++) fn();
  const elapsed = Number(process.hrtime.bigint() - start);
  return elapsed / cal;
}

async function calibrateAsync(fn) {
  const cal = 500;
  const start = process.hrtime.bigint();
  for (let i = 0; i < cal; i++) await fn();
  const elapsed = Number(process.hrtime.bigint() - start);
  return elapsed / cal;
}

function computeIterations(nsPerOp, targetMs) {
  const target = targetMs * 1e6;
  const count = Math.round(target / Math.max(nsPerOp, 1));
  return Math.max(1_000, Math.min(count, 10_000_000));
}

function _emitWorkerResult(result) {
  if (typeof process.send === 'function') {
    process.send({ type: 'bench_result', result });
  }
  process.stdout.write(`__BENCH_RESULT__${JSON.stringify(result)}__BENCH_RESULT_END__\n`);
  process.exit(0);
}

function _runSyncWorkerMeasurement(name, fn, opts = {}) {
  const profile = opts.profile || getProfile();
  const reps = opts.repetitions || profile.repetitions;
  const targetMs = opts.targetRuntimeMs || profile.targetRuntimeMs;

  const nsPerOp = calibrate(fn);
  const iterations = opts.iterations || computeIterations(nsPerOp, targetMs);
  const { overheadNs } = calibrateTimerOverhead();
  const allOps = [];
  let checksum = 0;

  for (let rep = 0; rep < reps; rep++) {
    if (global.gc) {
      global.gc();
      global.gc();
    }
    const heapBefore = process.memoryUsage().heapUsed;
    const cpuBefore = process.cpuUsage();
    const timings = new Float64Array(iterations);

    for (let i = 0; i < iterations; i++) {
      const s = process.hrtime.bigint();
      checksum = consumeResult(fn(), checksum);
      timings[i] = Math.max(0, Number(process.hrtime.bigint() - s) - overheadNs);
    }

    const cpuAfter = process.cpuUsage(cpuBefore);
    const heapAfter = process.memoryUsage().heapUsed;
    const sorted = Array.from(timings).sort((a, b) => a - b);
    const total = sorted.reduce((s, v) => s + v, 0);
    const avg = total / iterations;

    allOps.push({
      opsPerSec: avg > 0 ? Math.round(1e9 / avg) : 0,
      avgNs: avg,
      medianNs: percentile(sorted, 50),
      p95Ns: percentile(sorted, 95),
      p99Ns: percentile(sorted, 99),
      minNs: sorted[0],
      maxNs: sorted[sorted.length - 1],
      stddevNs: stddev(Array.from(timings), avg),
      heapDelta: Math.max(0, heapAfter - heapBefore),
      cpuUser: cpuAfter.user,
      cpuSystem: cpuAfter.system,
      iterations
    });
  }

  const medianResult = [...allOps].sort((a, b) => a.avgNs - b.avgNs)[Math.floor(allOps.length / 2)];
  const repAvgs = allOps.map(r => r.avgNs);
  return {
    name,
    category: currentCategory,
    type: 'micro',
    ...medianResult,
    checksum,
    timerOverheadNs: overheadNs,
    repResults: allOps,
    repSpreadNs: Math.max(...repAvgs) - Math.min(...repAvgs)
  };
}

async function _runAsyncWorkerMeasurement(name, fn, opts = {}) {
  const profile = opts.profile || getProfile();
  const reps = opts.repetitions || profile.repetitions;
  const targetMs = opts.targetRuntimeMs || profile.targetRuntimeMs;

  const nsPerOp = await calibrateAsync(fn);
  const iterations = opts.iterations || computeIterations(nsPerOp, targetMs);
  const { overheadNs } = calibrateTimerOverhead();
  const allOps = [];
  let checksum = 0;

  for (let rep = 0; rep < reps; rep++) {
    if (global.gc) {
      global.gc();
      global.gc();
    }
    const heapBefore = process.memoryUsage().heapUsed;
    const cpuBefore = process.cpuUsage();
    const timings = new Float64Array(iterations);

    for (let i = 0; i < iterations; i++) {
      const s = process.hrtime.bigint();
      checksum = consumeResult(await fn(), checksum);
      timings[i] = Math.max(0, Number(process.hrtime.bigint() - s) - overheadNs);
    }

    const cpuAfter = process.cpuUsage(cpuBefore);
    const heapAfter = process.memoryUsage().heapUsed;
    const sorted = Array.from(timings).sort((a, b) => a - b);
    const total = sorted.reduce((s, v) => s + v, 0);
    const avg = total / iterations;

    allOps.push({
      opsPerSec: avg > 0 ? Math.round(1e9 / avg) : 0,
      avgNs: avg,
      medianNs: percentile(sorted, 50),
      p95Ns: percentile(sorted, 95),
      p99Ns: percentile(sorted, 99),
      minNs: sorted[0],
      maxNs: sorted[sorted.length - 1],
      stddevNs: stddev(Array.from(timings), avg),
      heapDelta: Math.max(0, heapAfter - heapBefore),
      cpuUser: cpuAfter.user,
      cpuSystem: cpuAfter.system,
      iterations
    });
  }

  const medianResult = [...allOps].sort((a, b) => a.avgNs - b.avgNs)[Math.floor(allOps.length / 2)];
  const repAvgs = allOps.map(r => r.avgNs);
  return {
    name,
    category: currentCategory,
    type: 'micro',
    ...medianResult,
    checksum,
    timerOverheadNs: overheadNs,
    repResults: allOps,
    repSpreadNs: Math.max(...repAvgs) - Math.min(...repAvgs)
  };
}

export function bench(name, fn, opts = {}) {
  const currentIndex = scenarioCounter++;

  if (isWorker) {
    if (currentIndex !== targetIndex) return null;
    const result = _runSyncWorkerMeasurement(name, fn, opts);
    _emitWorkerResult(result);
    return result;
  }

  const targetFile = activeBenchmarkFile || path.resolve(process.argv[1]);
  const res = spawnSync(process.execPath, [
    '--expose-gc',
    workerScript,
    targetFile,
    String(currentIndex)
  ], {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      DFW_BENCH_WORKER: '1',
      DFW_BENCH_INDEX: String(currentIndex)
    }
  });

  if (res.error) throw res.error;
  const match = res.stdout.match(/__BENCH_RESULT__(.+?)__BENCH_RESULT_END__/);
  if (!match) {
    throw new Error(`failed to parse worker result for ${name} (#${currentIndex}): ${res.stderr || res.stdout}`);
  }
  const result = JSON.parse(match[1]);
  collectedResults.push(result);
  return result;
}

export async function benchAsync(name, fn, opts = {}) {
  const currentIndex = scenarioCounter++;

  if (isWorker) {
    if (currentIndex !== targetIndex) return null;
    const result = await _runAsyncWorkerMeasurement(name, fn, opts);
    _emitWorkerResult(result);
    return result;
  }

  const targetFile = activeBenchmarkFile || path.resolve(process.argv[1]);
  return new Promise((resolve, reject) => {
    const child = fork(
      workerScript,
      [targetFile, String(currentIndex)],
      {
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
        execArgv: ['--expose-gc'],
        env: {
          ...process.env,
          DFW_BENCH_WORKER: '1',
          DFW_BENCH_INDEX: String(currentIndex)
        }
      }
    );

    guardChild(child);

    let result = null;
    let stdoutBuf = '';
    let stderrBuf = '';

    child.stdout?.on('data', d => { stdoutBuf += d.toString(); });
    child.stderr?.on('data', d => { stderrBuf += d.toString(); });

    child.on('message', (msg) => {
      if (msg?.type === 'bench_result') result = msg.result;
    });

    child.on('exit', (code) => {
      if (!result && stdoutBuf) {
        const match = stdoutBuf.match(/__BENCH_RESULT__(.+?)__BENCH_RESULT_END__/);
        if (match) {
          try { result = JSON.parse(match[1]); } catch { }
        }
      }
      if (result) {
        collectedResults.push(result);
        resolve(result);
      } else {
        reject(new Error(`worker for ${name} (#${currentIndex}) exited with code ${code}: ${stderrBuf || stdoutBuf}`));
      }
    });
  });
}

const rssOf = (pid) => {
  try {
    const out = execSync(`ps -p ${pid} -o rss=`, { encoding: 'utf8', timeout: 2000, stdio: ['pipe', 'pipe', 'ignore'] }).trim();
    const kb = parseInt(out, 10);
    if (Number.isFinite(kb)) return kb * 1024;
  } catch { }
  return 0;
};

export async function forkHttpBench(label, scenario, requestPath = '/', opts = {}) {
  const profile = opts.profile || getProfile();
  const duration = opts.duration || profile.httpDuration;
  const warmup = opts.warmup || profile.httpWarmup;
  const concurrency = opts.concurrency || profile.concurrency;
  const pipelining = opts.pipelining || profile.pipelining;

  const child = fork(
    path.resolve(__utilsDir, '../../scripts/run_bench_server.js'),
    [scenario],
    { stdio: 'pipe', execArgv: [...new Set([...process.execArgv, '--expose-gc'])] }
  );

  guardChild(child);

  try {
    const port = await waitForPort(child, {
      timeoutMs: 60000,
      timeoutMessage: () => `timeout waiting for port from ${scenario}`,
      exitMessage: (code) => (!code ? `${scenario} exited before sending port` : null)
    });

    const pid = child.pid;
    const rssBefore = pid ? rssOf(pid) : 0;

    const tierOpts = { concurrency, pipelining, duration, warmup };
    const result = await _runHttpTier(label, port, requestPath, tierOpts, child);

    const rssAfter = pid ? rssOf(pid) : 0;
    const rssDelta = Math.max(0, rssAfter - rssBefore);

    const finalResult = { ...result, rssDelta };
    collectedResults.push({ ...finalResult, category: currentCategory, type: 'http' });
    return finalResult;
  } finally {
    await stopChild(child, { timeoutMs: 1000 });
    clearLogs();
  }
}

async function _runHttpTier(label, port, path, opts, child) {
  const durationSec = Math.max(1, Math.round(opts.duration / 1000));
  const warmupSec = Math.max(1, Math.round(opts.warmup / 1000));
  const url = `http://127.0.0.1:${port}${path}`;

  // warmup load is unmeasured so the closed loop guard applies only to measured stages
  await executeLoad(url, {
    concurrency: opts.concurrency,
    pipelining: opts.pipelining,
    durationSec: warmupSec
  });

  await requestGc(child);
  const memBefore = await requestMem(child);

  const res = await executeLoad(url, {
    concurrency: opts.concurrency,
    pipelining: opts.pipelining,
    durationSec
  });

  await requestGc(child);
  const memAfter = await requestMem(child);

  const closedLoop = validateClosedLoop({
    reqPerSec: res.reqPerSec,
    avgMs: res.avgMs,
    medianMs: res.medianMs,
    concurrency: opts.concurrency,
    pipelining: opts.pipelining
  });
  const problem = loadResultProblem(res, {
    concurrency: opts.concurrency,
    pipelining: opts.pipelining,
    stage: label
  });
  if (problem) throw new Error(problem);

  return {
    name: label,
    concurrency: opts.concurrency,
    pipelining: opts.pipelining,
    closedLoop,
    reqPerSec: res.reqPerSec,
    totalReqs: res.totalReqs,
    errors: res.errors,
    avgMs: closedLoop.latencyReliable ? res.avgMs : null,
    medianMs: closedLoop.latencyReliable ? res.medianMs : null,
    p95Ms: closedLoop.latencyReliable ? res.p95Ms : null,
    p99Ms: closedLoop.latencyReliable ? res.p99Ms : null,
    maxMs: closedLoop.latencyReliable ? res.maxMs : null,
    stddevMs: closedLoop.latencyReliable ? res.stddevMs : null,
    percentilesMissing: res.percentilesMissing === true || !closedLoop.latencyReliable,
    heapDelta: memBefore && memAfter ? memAfter.heapUsed - memBefore.heapUsed : 0,
    cpuUser: memBefore && memAfter ? memAfter.cpuUser - memBefore.cpuUser : 0,
    cpuSystem: memBefore && memAfter ? memAfter.cpuSystem - memBefore.cpuSystem : 0
  };
}

export function trackMemoryLive(fn) {
  if (global.gc) global.gc();
  const before = process.memoryUsage();
  fn();
  const after = process.memoryUsage();
  return {
    heapDelta: after.heapUsed - before.heapUsed,
    externalDelta: after.external - before.external,
    rssDelta: after.rss - before.rss
  };
}

export function trackMemory(fn) {
  if (global.gc) global.gc();
  const before = process.memoryUsage();
  fn();
  if (global.gc) global.gc();
  const after = process.memoryUsage();
  return {
    heapDelta: after.heapUsed - before.heapUsed,
    externalDelta: after.external - before.external,
    rssDelta: after.rss - before.rss
  };
}

export async function trackMemoryAsync(fn) {
  if (global.gc) global.gc();
  const before = process.memoryUsage();
  await fn();
  if (global.gc) global.gc();
  const after = process.memoryUsage();
  return {
    heapDelta: after.heapUsed - before.heapUsed,
    externalDelta: after.external - before.external,
    rssDelta: after.rss - before.rss
  };
}

export function createBenchDb(rows = []) {
  return {
    query: async () => rows,
    insert: async () => ({ insertId: 1, affectedRows: 1 }),
    ensureTableExists: async () => { },
    table(name) {
      const builder = {
        db: this,
        table: name,
        hashFields: [],
        _selects: ['*'],
        _wheres: [],
        _orWheres: [],
        _groups: [],
        _orders: [],
        _limit: null,
        _offset: null,
        where() { return builder; },
        orWhere() { return builder; },
        whereIn() { return builder; },
        whereNotIn() { return builder; },
        whereColumn() { return builder; },
        groupBy() { return builder; },
        orderBy() { return builder; },
        limit() { return builder; },
        offset() { return builder; },
        select() { return builder; },
        async get() { return rows; },
        async first() { return rows[0] || null; },
        async count() { return rows.length; },
        async insert() { return { insertId: 1, affectedRows: 1 }; },
        async update() { return { affectedRows: 1 }; },
        async delete() { return { affectedRows: 1 }; },
        async pluck(col) { return rows.map(r => r[col]); },
        async ensureTable() { },
        then(resolve) { return builder.get().then(resolve); }
      };
      return builder;
    },
    cfg: { database: 'bench_db' }
  };
}

function fmtNs(ns) {
  const n = Number(ns) || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 's';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'ms';
  if (n >= 1e3) return (n / 1e3).toFixed(2) + 'µs';
  return n.toFixed(0) + 'ns';
}

function fmtMs(ms) {
  if (ms === null || ms === undefined) return 'n/a';
  const n = Number(ms) || 0;
  if (n >= 1000) return (n / 1000).toFixed(2) + 's';
  if (n > 0 && n < 0.01) return (n * 1000).toFixed(0) + 'µs';
  return n.toFixed(2) + 'ms';
}

function fmtOps(n) {
  const num = Number(n) || 0;
  if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
  if (num >= 1e3) return (num / 1e3).toFixed(2) + 'K';
  return num.toString();
}

function fmtBytes(b) {
  const num = Number(b) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '+';
  if (abs >= 1024 * 1024) return sign + (abs / (1024 * 1024)).toFixed(1) + 'MB';
  if (abs >= 1024) return sign + (abs / 1024).toFixed(1) + 'KB';
  return sign + abs + 'B';
}

export function createHttpStreamer() {
  if (isWorker) {
    return { addRow() { } };
  }

  const widths = [27, 6, 9, 8, 8, 8, 9, 9, 8, 9, 14];
  const colSpacing = 3;
  const headers = ['scenario', 'conc', 'req/sec', 'avg', 'p50', 'p95', 'p99', 'max', 'σ', 'rss Δ', '% of raw node'];

  const headerRow = '  ' + headers.map((h, i) => {
    const pad = widths[i] + (i < headers.length - 1 ? colSpacing : 0);
    return clr(c.muted, h.padEnd(pad));
  }).join('');

  console.log();
  console.log(headerRow);

  let baseline = null;

  return {
    addRow(r) {
      if (!r) return;
      if (!baseline && (r.name.toLowerCase().includes('raw node') || r.reqPerSec > 0)) {
        baseline = r;
      }
      const memDelta = typeof r.rssDelta === 'number' ? r.rssDelta : r.heapDelta;
      const ratio = baseline && baseline.reqPerSec > 0 ? (r.reqPerSec / baseline.reqPerSec) * 100 : 100;
      const pctStr = `${ratio.toFixed(1)}%`;

      const values = [
        r.name,
        String(r.concurrency),
        fmtOps(r.reqPerSec),
        fmtMs(r.avgMs),
        fmtMs(r.medianMs),
        r.percentilesMissing ? 'n/a' : fmtMs(r.p95Ms),
        r.percentilesMissing ? 'n/a' : fmtMs(r.p99Ms),
        fmtMs(r.maxMs),
        fmtMs(r.stddevMs),
        fmtBytes(memDelta),
        pctStr
      ];

      const rowStr = '  ' + values.map((v, i) => {
        const isFirst = i === 0;
        const pad = widths[i] + (i < values.length - 1 ? colSpacing : 0);
        const str = String(v).padEnd(pad);
        if (isFirst) return clr(c.sub, str);
        if (i === values.length - 1) {
          const num = parseFloat(v);
          let color = c.red;
          if (num >= 90) {
            color = c.green;
          } else if (num >= 50) {
            color = c.accent;
          }
          return clr(color, str);
        }
        return clr(c.accent, str);
      }).join('');

      console.log(rowStr);
    }
  };
}

export function createMicroStreamer() {
  if (isWorker) {
    return { addRow() { } };
  }

  const widths = [31, 9, 9, 9, 9, 9, 10];
  const colSpacing = 3;
  const headers = ['scenario', 'ops/sec', 'avg', 'median', 'p95', 'p99', 'heap Δ'];

  const headerRow = '  ' + headers.map((h, i) => {
    const pad = widths[i] + (i < headers.length - 1 ? colSpacing : 0);
    return clr(c.muted, h.padEnd(pad));
  }).join('');

  console.log();
  console.log(headerRow);

  return {
    addRow(r) {
      if (!r) return;
      const values = [
        r.name,
        fmtOps(r.opsPerSec),
        fmtNs(r.avgNs),
        fmtNs(r.medianNs),
        fmtNs(r.p95Ns),
        fmtNs(r.p99Ns),
        fmtBytes(r.heapDelta)
      ];

      const rowStr = '  ' + values.map((v, i) => {
        const isFirst = i === 0;
        const pad = widths[i] + (i < values.length - 1 ? colSpacing : 0);
        const str = String(v).padEnd(pad);
        return isFirst ? clr(c.sub, str) : clr(c.accent, str);
      }).join('');

      console.log(rowStr);
    }
  };
}

export function printHeader(title) {
  if (isWorker) return;
  currentCategory = title;
  console.log(`\n  ${clr(c.sub, title)}`);
  console.log(`  ${clr(c.muted, '─'.repeat(90))}`);
}

export function printSubHeader(title) {
  if (isWorker) return;
  console.log(`\n  ${clr(c.muted, title)}`);
}

export function printMemoryTable(results) {
  if (isWorker) return;
  const headers = ['scenario', 'heap Δ', 'rss Δ', 'external Δ'];
  const rows = results.map(r => [
    r.name,
    fmtBytes(r.heapDelta),
    fmtBytes(r.rssDelta),
    fmtBytes(r.externalDelta)
  ]);

  _printTable(headers, rows);
}

function _printTable(headers, rows) {
  const colSpacing = 3;
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map(r => String(r[i] || '').length))
  );

  const headerRow = '  ' + headers.map((h, i) => {
    const pad = widths[i] + (i < headers.length - 1 ? colSpacing : 0);
    return clr(c.muted, h.padEnd(pad));
  }).join('');

  console.log();
  console.log(headerRow);

  rows.forEach((r) => {
    const rowStr = '  ' + r.map((v, i) => {
      const isFirst = i === 0;
      const pad = widths[i] + (i < r.length - 1 ? colSpacing : 0);
      const str = String(v).padEnd(pad);
      if (isFirst) return clr(c.sub, str);
      if (headers[i] === '% of raw node') {
        const num = parseFloat(v);
        let color = c.red;
        if (num >= 90) {
          color = c.green;
        } else if (num >= 50) {
          color = c.accent;
        }
        return clr(color, str);
      }
      return clr(c.accent, str);
    }).join('');
    console.log(rowStr);
  });
}

export function startServer(handler, port = 0) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

export function stopServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
    setTimeout(resolve, 2000);
  });
}

export function gcSafe() {
  if (global.gc) global.gc();
}

export function clearLogs() {
  try {
    if (fs.existsSync(logsDir)) {
      fs.rmSync(logsDir, { recursive: true, force: true });
    }
  } catch { }
}

export { fwImport } from './imports.js';