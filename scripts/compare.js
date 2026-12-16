/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fork, execSync } from 'child_process';
import { verifySsrParity } from './verify_ssr_parity.js';
import { verifyHeaderParity } from './verify_header_parity.js';
import { executeLoad } from '../src/lib/load.js';
import { parseCliArgs } from '../src/lib/args.js';
import { createRunId, collectEnvironment, validateClosedLoop, loadResultProblem } from '../src/lib/runmeta.js';
import { guardChild, waitForPort, requestGc, stopChild } from '../src/lib/ipc.js';

import {
  colors,
  backgrounds,
  styles,
  renderAsciiBanner,
  renderTextBanner,
  selectMultiple
} from '../src/lib/cli_menu.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const compDir = path.join(projectRoot, 'outputs', 'comparisons');
const logsDir = path.join(projectRoot, 'logs');

function clearLogs() {
  try {
    if (fs.existsSync(logsDir)) {
      fs.rmSync(logsDir, { recursive: true, force: true });
    }
  } catch { }
}

const registry = [
  { id: 'dframework', label: 'dframework', module: '../src/compare/dframework.js', pkgs: [] },
  { id: 'node-http', label: 'node.js', module: '../src/compare/node-http.js', pkgs: [] },
  { id: 'fastify', label: 'fastify', module: '../src/compare/fastify.js', pkgs: ['fastify'] },
  { id: 'h3-router', label: 'h3.js', module: '../src/compare/h3-router.js', pkgs: ['h3'] },
  { id: 'hono', label: 'hono', module: '../src/compare/hono.js', pkgs: ['hono', '@hono/node-server'] },
  { id: 'express', label: 'express', module: '../src/compare/express.js', pkgs: ['express'] },
  { id: 'hyperexpress', label: 'hyperexpress', module: '../src/compare/hyperexpress.js', pkgs: ['hyper-express'] },
  { id: 'uws', label: 'uwebsockets', module: '../src/compare/uws.js', pkgs: ['uWebSockets.js'] },
  { id: 'next', label: 'next.js', module: '../src/compare/next.js', pkgs: ['next', 'react', 'react-dom'] },
];

async function checkInstalled(pkgs) {
  if (!pkgs || pkgs.length === 0) return true;
  for (const p of pkgs) {
    try { await import(p); } catch { return false; }
  }
  return true;
}

let aborting = false;

function setupSignalHandlers() {
  const exitGracefully = () => {
    if (aborting) return;
    aborting = true;
    setTimeout(() => process.exit(1), 1000).unref();
  };
  process.on('SIGINT', exitGracefully);
  process.on('SIGTERM', exitGracefully);
}

function fmtOps(n) {
  const num = Number(n) || 0;
  if (num >= 1e6) return (num / 1e6).toFixed(2) + 'm';
  if (num >= 1e3) return (num / 1e3).toFixed(1) + 'k';
  return num.toFixed(0);
}

function fmtBytes(n) {
  const num = Number(n) || 0;
  const val = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (val >= 1024 * 1024 * 1024) return sign + (val / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  if (val >= 1024 * 1024) return sign + (val / (1024 * 1024)).toFixed(1) + ' MB';
  if (val >= 1024) return sign + (val / 1024).toFixed(1) + ' KB';
  return sign + val.toFixed(0) + ' B';
}

function rssOf(pid) {
  if (!pid) return 0;
  try {
    const out = execSync(`ps -p ${pid} -o rss=`, { encoding: 'utf8', timeout: 2000, stdio: ['pipe', 'pipe', 'ignore'] }).trim();
    const kb = parseInt(out, 10);
    if (Number.isFinite(kb)) return kb * 1024;
  } catch { }
  return 0;
}



async function selectFrameworks() {
  const installed = await Promise.all(registry.map(r => checkInstalled(r.pkgs)));
  const items = registry.map((r, i) => ({
    id: r.id,
    label: r.label,
    installed: installed[i]
  }));
  return selectMultiple({
    title: 'framework selection',
    items
  });
}

function formatStatus(status) {
  if (status === 'warmup') {
    return `${backgrounds.content_d}${colors.white} WARMUP ${backgrounds.reset}`;
  }
  if (status === 'measuring_np') {
    return `${backgrounds.blue}${colors.white} 1X MEASURE ${backgrounds.reset}`;
  }
  if (status === 'measuring_p') {
    return `${backgrounds.orange}${colors.white} 10X MEASURE ${backgrounds.reset}`;
  }
  if (status === 'done') {
    return `${backgrounds.green}${colors.white} DONE ${backgrounds.reset}`;
  }
  if (status === 'error') {
    return `${backgrounds.red}${colors.white} ERROR ${backgrounds.reset}`;
  }
  return `${colors.content_d}pending${colors.reset}`;
}

function renderTable(items) {
  const lines = [];
  const colFw = 16;
  const colNp = 18;
  const colP = 18;
  const colLat = 18;
  const colRss = 12;

  const header = `  ${colors.content_d}${'framework'.padEnd(colFw)}${'non pipelined'.padEnd(colNp)}${'pipelined'.padEnd(colP)}${'latency (avg/p99)'.padEnd(colLat)}${'rss'.padEnd(colRss)}status${colors.reset}`;
  lines.push(header);

  items.forEach((item) => {
    const isHome = item.id.includes('dframework');
    const labelClr = isHome ? `${colors.accent}${styles.bold}` : colors.content;
    const labelStr = `${labelClr}${item.label.padEnd(colFw)}${colors.reset}`;

    const npVal = item.nonPipelinedReqs ? `${fmtOps(item.nonPipelinedReqs)} req/s` : '-';
    const npClr = item.nonPipelinedReqs ? colors.content : colors.content_d;
    const npStr = `${npClr}${npVal.padEnd(colNp)}${colors.reset}`;

    const pVal = item.pipelinedReqs ? `${fmtOps(item.pipelinedReqs)} req/s` : '-';
    let pClr = colors.content_d;
    if (item.pipelinedReqs) {
      pClr = isHome ? colors.accent : colors.content;
    }
    const pStr = `${pClr}${pVal.padEnd(colP)}${colors.reset}`;

    const latVal = item.latencyAvg ? `${item.latencyAvg.toFixed(2)}ms / ${item.latencyP99 != null ? item.latencyP99.toFixed(1) : '-'}ms` : '-';
    const latClr = item.latencyAvg ? colors.content_d : colors.content_d;
    const latStr = `${latClr}${latVal.padEnd(colLat)}${colors.reset}`;

    const rssVal = item.peakRss ? fmtBytes(item.peakRss) : '-';
    const rssClr = item.peakRss ? colors.content : colors.content_d;
    const rssStr = `${rssClr}${rssVal.padEnd(colRss)}${colors.reset}`;

    const statusStr = formatStatus(item.status);

    lines.push(`  ${labelStr}${npStr}${pStr}${latStr}${rssStr}${statusStr}`);
  });

  return lines.join('\n');
}

class LiveBenchmarkView {
  constructor(opts) {
    this.concurrency = opts.concurrency;
    this.warmupSec = opts.warmupSec;
    this.durationSec = opts.durationSec;
    this.items = opts.items;
    this.passLabel = opts.passLabel;
    this.passIdx = opts.passIdx;
    this.passTotal = opts.passTotal;
    this.tableLineCount = 0;
    this.isTty = process.stdout.isTTY;
  }

  init() {
    process.stdout.write(renderTextBanner(this.passLabel));
    this.render();
  }

  sortItems() {
    this.items.sort((a, b) => {
      const aDone = a.status === 'done' ? 1 : 0;
      const bDone = b.status === 'done' ? 1 : 0;
      const aScore = a.pipelinedReqs || a.nonPipelinedReqs || 0;
      const bScore = b.pipelinedReqs || b.nonPipelinedReqs || 0;

      if (aScore !== bScore) return bScore - aScore;
      if (aDone !== bDone) return bDone - aDone;
      return a.initialIndex - b.initialIndex;
    });
  }

  render() {
    this.sortItems();
    const rendered = renderTable(this.items);
    const lines = rendered.split('\n');

    if (this.isTty && this.tableLineCount > 0) {
      process.stdout.write(`\x1b[${this.tableLineCount}A`);
      for (const line of lines) {
        process.stdout.write(`\x1b[2K\r${line}\n`);
      }
    } else {
      process.stdout.write(rendered + '\n');
    }

    this.tableLineCount = lines.length;
  }

  finish() {
    this.render();
    process.stdout.write(`\n  ${backgrounds.green}${colors.white} DONE ${backgrounds.reset} ${colors.content}${this.passLabel} completed${colors.reset}\n\n`);
  }
}

function getCliOptions() {
  const { get, has, positional } = parseCliArgs();

  let mode = get(['mode', 'm'], 'mode');
  if (has(['ssr'], 'ssr')) mode = 'ssr';
  if (has(['json'], 'json')) mode = 'json';
  if (!mode) mode = 'both';

  const isQuick = has(['quick', 'q'], 'quick');
  const fwVal = get(['frameworks', 'framework', 'fw', 'f'], 'frameworks')
    || (positional[0] && !positional[0].startsWith('-') ? positional[0] : null);
  const frameworks = fwVal ? fwVal.split(',').map(s => s.trim()).filter(Boolean) : null;

  const defaultWarmup = isQuick ? 5 : 15;
  const defaultDuration = isQuick ? 5 : 15;

  const warmupRaw = get(['warmup', 'w'], 'warmup');
  const durationRaw = get(['duration', 'd'], 'duration');
  const concurrencyRaw = get(['concurrency', 'connections', 'c'], 'concurrency');
  const threadsRaw = get(['threads', 'workers', 't'], 'threads');

  const warmupSec = warmupRaw ? parseInt(warmupRaw, 10) : defaultWarmup;
  const durationSec = durationRaw ? parseInt(durationRaw, 10) : defaultDuration;
  const concurrency = concurrencyRaw ? parseInt(concurrencyRaw, 10) : 100;
  const threads = threadsRaw ? parseInt(threadsRaw, 10) : Math.min(4, Math.max(1, concurrency));

  return {
    frameworks,
    warmupSec: Number.isFinite(warmupSec) && warmupSec > 0 ? warmupSec : defaultWarmup,
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : defaultDuration,
    concurrency: Number.isFinite(concurrency) && concurrency > 0 ? concurrency : 100,
    threads: Number.isFinite(threads) && threads > 0 ? threads : 4,
    mode
  };
}

function savePassResults(item, currentPass, results, runMeta) {
  const { peakRssNonPipelined, peakRssPipelined, nonPipeResult, pipeResult, concurrency } = results;
  const npClosedLoop = validateClosedLoop({ reqPerSec: nonPipeResult.reqPerSec, avgMs: nonPipeResult.avgMs, medianMs: nonPipeResult.medianMs, concurrency, pipelining: 1 });
  const pClosedLoop = validateClosedLoop({ reqPerSec: pipeResult.reqPerSec, avgMs: pipeResult.avgMs, medianMs: pipeResult.medianMs, concurrency, pipelining: 10 });
  const passData = {
    mode: currentPass.id,
    nonPipelined: {
      pipelining: 1,
      requests: { average: nonPipeResult.reqPerSec, total: nonPipeResult.totalReqs },
      latency: { average: npClosedLoop.latencyReliable ? nonPipeResult.avgMs : null, p95: npClosedLoop.latencyReliable ? (nonPipeResult.p95Ms ?? null) : null, p99: npClosedLoop.latencyReliable ? (nonPipeResult.p99Ms ?? null) : null },
      memory: { rss: peakRssNonPipelined || null },
      errors: { total: nonPipeResult.errors || 0, ...(nonPipeResult.errorBreakdown || {}) },
      validation: { closedLoop: npClosedLoop }
    },
    pipelined: {
      pipelining: 10,
      requests: { average: pipeResult.reqPerSec, total: pipeResult.totalReqs },
      latency: { average: pClosedLoop.latencyReliable ? pipeResult.avgMs : null, p95: pClosedLoop.latencyReliable ? (pipeResult.p95Ms ?? null) : null, p99: pClosedLoop.latencyReliable ? (pipeResult.p99Ms ?? null) : null },
      memory: { rss: peakRssPipelined || null },
      errors: { total: pipeResult.errors || 0, ...(pipeResult.errorBreakdown || {}) },
      validation: { closedLoop: pClosedLoop }
    },
    requests: { average: pipeResult.reqPerSec },
    latency: {
      average: pClosedLoop.latencyReliable ? pipeResult.avgMs : null,
      p95: pClosedLoop.latencyReliable ? (pipeResult.p95Ms ?? null) : null,
      p99: pClosedLoop.latencyReliable ? (pipeResult.p99Ms ?? null) : null
    },
    memory: { rss: peakRssPipelined || null, rssDelta: 0 }
  };

  const outPath = path.join(compDir, `${item.id}.json`);
  let existing = {};
  if (fs.existsSync(outPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (parsed.runId === runMeta.runId) existing = parsed;
    } catch {
      existing = {};
    }
  }

  existing.server = item.id;
  existing.runId = runMeta.runId;
  existing.environment = runMeta.environment;
  existing.load = runMeta.load;
  existing[currentPass.id] = passData;
  if (currentPass.id === 'json') {
    existing.nonPipelined = passData.nonPipelined;
    existing.pipelined = passData.pipelined;
    existing.requests = passData.requests;
    existing.latency = passData.latency;
    existing.memory = passData.memory;
  }

  fs.writeFileSync(outPath, JSON.stringify(existing, null, 2));
}

function assertStageHealthy(result, item, currentPass, opts, stage, pipelining) {
  const problem = loadResultProblem(result, { concurrency: opts.concurrency, pipelining, stage });
  if (problem) {
    throw new Error(`${item.id} ${currentPass.id} ${problem}`);
  }
}

async function runFrameworkPass(item, currentPass, opts, view, runMeta) {
  const { concurrency, warmupSec, durationSec, threads } = opts;
  let child = null;
  let peakRssNonPipelined = 0;
  let peakRssPipelined = 0;
  let currentStage = 'warmup';
  let childIpcRss = 0;

  const syncRss = (pid) => {
    const curPs = rssOf(pid);
    const effective = Math.max(curPs, childIpcRss);
    if (currentStage === 'measuring_np') {
      if (effective > peakRssNonPipelined) peakRssNonPipelined = effective;
      item.peakRss = peakRssNonPipelined;
    } else if (currentStage === 'measuring_p') {
      if (effective > peakRssPipelined) peakRssPipelined = effective;
      item.peakRss = peakRssPipelined;
    } else {
      item.peakRss = effective;
    }
  };

  const sampleMemory = () => {
    if (currentStage === 'measuring_np') {
      if (childIpcRss > peakRssNonPipelined) peakRssNonPipelined = childIpcRss;
      item.peakRss = peakRssNonPipelined;
    } else if (currentStage === 'measuring_p') {
      if (childIpcRss > peakRssPipelined) peakRssPipelined = childIpcRss;
      item.peakRss = peakRssPipelined;
    }
  };

  try {
    child = fork(
      path.join(__dirname, 'run_server.js'),
      [item.id, currentPass.id],
      { stdio: 'pipe', execArgv: [...new Set([...process.execArgv, '--expose-gc'])] }
    );

    guardChild(child);

    child.on('message', (msg) => {
      if (msg?.type === 'mem' && msg.rss && msg.rss > childIpcRss) {
        childIpcRss = msg.rss;
      }
    });

    const port = await waitForPort(child, {
      timeoutMessage: (stderr) => {
        const errDetail = stderr.trim() ? `: ${stderr.trim()}` : '';
        return `timeout waiting for port from ${item.id}${errDetail}`;
      },
      exitMessage: (code, stderr) => {
        const errDetail = stderr.trim() ? `: ${stderr.trim()}` : '';
        return `${item.id} exited before sending port with code ${code}${errDetail}`;
      }
    });

    const pid = child.pid;
    syncRss(pid);

    const url = `http://127.0.0.1:${port}${currentPass.path}`;

    currentStage = 'warmup';
    item.status = 'warmup';
    view.render();
    // warmup load is unmeasured so the closed loop guard applies only to measured stages
    for (const depth of [1, 10]) {
      await executeLoad(url, {
        concurrency,
        pipelining: depth,
        durationSec: warmupSec,
        threads,
        sampleMemory: () => {
          if (child.connected) { try { child.send('mem'); } catch { } }
          sampleMemory();
        }
      });
    }

    await new Promise(r => setTimeout(r, 1000));
    await requestGc(child);
    childIpcRss = 0;
    peakRssNonPipelined = 0;

    currentStage = 'measuring_np';
    item.status = 'measuring_np';
    view.render();
    const nonPipeResult = await executeLoad(url, {
      concurrency,
      pipelining: 1,
      durationSec,
      threads,
      sampleMemory: () => {
        if (child.connected) { try { child.send('mem'); } catch { } }
        sampleMemory();
      }
    });
    assertStageHealthy(nonPipeResult, item, currentPass, opts, 'non-pipelined', 1);

    syncRss(pid);
    item.nonPipelinedReqs = nonPipeResult.reqPerSec;
    if (validateClosedLoop({ reqPerSec: nonPipeResult.reqPerSec, avgMs: nonPipeResult.avgMs, medianMs: nonPipeResult.medianMs, concurrency, pipelining: 1 }).latencyReliable) {
      item.latencyAvg = nonPipeResult.avgMs;
      item.latencyP99 = nonPipeResult.p99Ms;
    } else {
      item.latencyAvg = 0;
      item.latencyP99 = 0;
    }
    view.render();

    await new Promise(r => setTimeout(r, 1000));
    await requestGc(child);
    childIpcRss = 0;
    peakRssPipelined = 0;

    currentStage = 'measuring_p';
    item.status = 'measuring_p';
    view.render();
    const pipeResult = await executeLoad(url, {
      concurrency,
      pipelining: 10,
      durationSec,
      threads,
      sampleMemory: () => {
        if (child.connected) { try { child.send('mem'); } catch { } }
        sampleMemory();
      }
    });
    assertStageHealthy(pipeResult, item, currentPass, opts, 'pipelined', 10);

    syncRss(pid);
    item.pipelinedReqs = pipeResult.reqPerSec;
    if (validateClosedLoop({ reqPerSec: pipeResult.reqPerSec, avgMs: pipeResult.avgMs, medianMs: pipeResult.medianMs, concurrency, pipelining: 10 }).latencyReliable) {
      item.latencyAvg = pipeResult.avgMs || item.latencyAvg;
      item.latencyP99 = pipeResult.p99Ms ?? item.latencyP99;
    } else {
      item.latencyAvg = 0;
      item.latencyP99 = 0;
    }
    item.status = 'done';

    await stopChild(child);
    clearLogs();

    savePassResults(item, currentPass, {
      peakRssNonPipelined,
      peakRssPipelined,
      nonPipeResult,
      pipeResult,
      concurrency
    }, runMeta);
    view.render();
  } catch (err) {
    if (child) await stopChild(child);
    clearLogs();
    item.status = 'error';
    item.error = err.message;
    console.error(`\n  ${backgrounds.red}${colors.white} ERROR ${backgrounds.reset} ${colors.content}${err.message}${colors.reset}`);
    view.render();
  }
}

function clearComparisonOutputs() {
  fs.mkdirSync(compDir, { recursive: true });
  for (const file of fs.readdirSync(compDir)) {
    if (file.endsWith('.json')) {
      fs.rmSync(path.join(compDir, file), { force: true });
    }
  }
}

export async function runComparison(selectedIds = null, options = {}) {
  clearLogs();
  fs.mkdirSync(compDir, { recursive: true });
  setupSignalHandlers();

  const cliOpts = getCliOptions();
  const warmupSec = options.warmupSec || cliOpts.warmupSec;
  const durationSec = options.durationSec || cliOpts.durationSec;
  const concurrency = options.concurrency || cliOpts.concurrency;
  const threads = options.threads ?? cliOpts.threads;
  const mode = options.mode || cliOpts.mode;
  if (mode !== 'both' && mode !== 'json' && mode !== 'ssr') {
    throw new Error(`unknown --mode value: ${mode}`);
  }

  let ids = selectedIds || cliOpts.frameworks;
  if (!ids || ids.length === 0) {
    ids = await selectFrameworks();
  }

  const validSet = new Set(registry.map(r => r.id));
  const unknownIds = ids.filter(id => !validSet.has(id));
  if (unknownIds.length > 0) {
    throw new Error(`unknown framework id(s): ${unknownIds.join(', ')}`);
  }
  const activeIds = ids.filter(id => validSet.has(id));

  if (activeIds.length === 0) {
    console.log(`\n  ${colors.content_d}no frameworks selected${colors.reset}\n`);
    return;
  }

  const competitorIds = activeIds.filter(id => (registry.find(r => r.id === id)?.pkgs || []).length > 0);
  if (competitorIds.length > 0) {
    const installedFlags = await Promise.all(
      competitorIds.map(id => checkInstalled(registry.find(r => r.id === id).pkgs))
    );
    if (!installedFlags.some(Boolean)) {
      throw new Error(`zero competitors installed for selected frameworks (${competitorIds.join(', ')}); run npm ci at the repository root first`);
    }
  }

  const passes = [];
  if (mode === 'both' || mode === 'json') {
    passes.push({
      id: 'json',
      label: 'raw json throughput (/json)',
      path: '/json'
    });
  }
  if (mode === 'both' || mode === 'ssr') {
    passes.push({
      id: 'ssr',
      label: 'ssr templating throughput (/ssr)',
      path: '/ssr'
    });
  }

  clearComparisonOutputs();

  const load = { concurrency, threads, warmupSec, durationSec, mode, frameworks: activeIds };
  const competitorPkgs = [...new Set([...registry.flatMap(r => r.pkgs || []), 'marko'])];
  const runMeta = {
    runId: createRunId(),
    load,
    environment: collectEnvironment(load, competitorPkgs)
  };

  const registryMap = Object.fromEntries(registry.map(r => [r.id, r]));

  const overallTitle = passes.length > 1
    ? 'json & ssr templating (/json, /ssr)'
    : passes[0].label;

  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
  }
  process.stdout.write(renderAsciiBanner({
    badge: 'BENCHMARK',
    title: overallTitle,
    config: `${concurrency} connections · ${threads} threads · ${warmupSec}s warmup · ${durationSec}s test`,
    note: 'ctrl+c to abort benchmark'
  }));

  let verifyStarted = false;
  const showVerifyStatus = (msg) => {
    const prefix = !verifyStarted ? '\n' : '';
    verifyStarted = true;
    if (process.stdout.isTTY) {
      process.stdout.write(`${prefix}\x1b[2K\r  ${backgrounds.content_d}${colors.white} VERIFYING ${backgrounds.reset} ${colors.content}${msg}${colors.reset}`);
    } else {
      process.stdout.write(`${prefix}  ${backgrounds.content_d}${colors.white} VERIFYING ${backgrounds.reset} ${colors.content}${msg}${colors.reset}\n`);
    }
  };

  const clearVerifyStatus = () => {
    if (process.stdout.isTTY && verifyStarted) {
      process.stdout.write('\x1b[2K\r\x1b[1A');
    }
  };

  if (passes.some(p => p.id === 'json')) {
    try {
      showVerifyStatus(`checking header parity (/json) (0/${activeIds.length})`);
      await verifyHeaderParity(activeIds, ({ completed, total }) => {
        showVerifyStatus(`checking header parity (/json) (${completed}/${total})`);
      }, 'json');
    } catch (err) {
      clearVerifyStatus();
      console.error(`\n  ${backgrounds.red}${colors.white} ERROR ${backgrounds.reset} ${err.message}\n`);
      process.exit(1);
    }
  }

  if (passes.some(p => p.id === 'ssr')) {
    try {
      showVerifyStatus(`checking header parity (/ssr) (0/${activeIds.length})`);
      await verifyHeaderParity(activeIds, ({ completed, total }) => {
        showVerifyStatus(`checking header parity (/ssr) (${completed}/${total})`);
      }, 'ssr');
      showVerifyStatus(`verifying ssr parity (0/${activeIds.length})`);
      await verifySsrParity(activeIds, ({ completed, total }) => {
        showVerifyStatus(`verifying ssr parity (${completed}/${total})`);
      });
    } catch (err) {
      clearVerifyStatus();
      console.error(`\n  ${backgrounds.red}${colors.white} ERROR ${backgrounds.reset} ${err.message}\n`);
      process.exit(1);
    }
  }

  clearVerifyStatus();

  const failures = [];

  for (let passIdx = 0; passIdx < passes.length; passIdx++) {
    if (aborting) break;

    const currentPass = passes[passIdx];
    const items = activeIds.map((id, index) => ({
      id,
      label: registryMap[id]?.label || id,
      status: 'pending',
      nonPipelinedReqs: 0,
      pipelinedReqs: 0,
      latencyAvg: 0,
      latencyP99: 0,
      peakRss: 0,
      initialIndex: index,
    }));

    const view = new LiveBenchmarkView({
      concurrency,
      warmupSec,
      durationSec,
      items,
      passLabel: currentPass.label,
      passIdx: passIdx + 1,
      passTotal: passes.length
    });
    view.init();

    for (const item of items) {
      if (aborting) break;

      const entry = registryMap[item.id];
      if (!entry) continue;

      await runFrameworkPass(item, currentPass, { concurrency, warmupSec, durationSec, threads }, view, runMeta);
      if (item.status === 'error') {
        failures.push(`${item.id} ${currentPass.id}: ${item.error || 'unknown error'}`);
      }

      if (aborting) break;
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    view.finish();
    clearLogs();

    if (passIdx < passes.length - 1 && !aborting) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  process.stdout.write(`  ${colors.content}results saved to outputs/comparisons/ (run ${runMeta.runId})${colors.reset}\n\n`);
  clearLogs();

  if (aborting) {
    throw new Error('benchmark run aborted');
  }
  if (failures.length > 0) {
    throw new Error(`${failures.length} framework pass(es) failed: ${failures.join('; ')}`);
  }
  return { runId: runMeta.runId, failures: [] };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  runComparison().then(() => process.exit(0)).catch(err => {
    console.error(err.message);
    process.exit(1);
  });
}