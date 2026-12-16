import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { resolveFrameworkBase, frameworkSourceKind } from './imports.js';

const benchmarksRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const MAX_ERROR_RATE = 0.01;
export const CLOSED_LOOP_TOLERANCE = 1.02;

export function createRunId() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = Math.random().toString(16).slice(2, 6);
  return `${stamp}-${suffix}`;
}

// ok tracks throughput validity from the lower implied value while latencyReliable records whether both series stay within bound so divergent stages keep throughput and drop latency
export function validateClosedLoop({ reqPerSec, avgMs, medianMs, concurrency, pipelining }) {
  const rps = Number(reqPerSec) || 0;
  const mean = Number(avgMs);
  const median = Number(medianMs);
  const hasMean = avgMs != null && Number.isFinite(mean) && mean > 0;
  const hasMedian = medianMs != null && Number.isFinite(median) && median > 0;
  const impliedMean = hasMean ? rps * mean / 1000 : null;
  const impliedMedian = hasMedian ? rps * median / 1000 : null;
  const available = [impliedMean, impliedMedian].filter(v => v !== null);
  const impliedMax = available.length ? Math.max(...available) : null;
  const impliedMin = available.length ? Math.min(...available) : null;
  const bound = (Number(concurrency) || 0) * (Number(pipelining) || 0);
  return {
    impliedInFlight: Math.round((impliedMax || 0) * 10) / 10,
    impliedInFlightMean: impliedMean === null ? null : Math.round(impliedMean * 10) / 10,
    impliedInFlightMedian: impliedMedian === null ? null : Math.round(impliedMedian * 10) / 10,
    bound,
    ok: bound > 0 && impliedMin !== null && impliedMin <= bound * CLOSED_LOOP_TOLERANCE,
    latencyReliable: bound > 0 && impliedMax !== null && impliedMax <= bound * CLOSED_LOOP_TOLERANCE
  };
}

export function loadResultProblem(result, { concurrency, pipelining, stage }) {
  const total = Number(result?.totalReqs ?? result?.requests) || 0;
  const errors = Number(result?.errors) || 0;
  if (total <= 0) return `${stage} completed 0 requests (errors=${errors})`;
  if (errors / total > MAX_ERROR_RATE) {
    return `${stage} error rate ${(errors / total * 100).toFixed(2)}% exceeds ${(MAX_ERROR_RATE * 100).toFixed(0)}% threshold (${errors} errors / ${total} requests)`;
  }
  const hasMean = result?.avgMs != null && Number.isFinite(Number(result.avgMs)) && Number(result.avgMs) > 0;
  const hasMedian = result?.medianMs != null && Number.isFinite(Number(result.medianMs)) && Number(result.medianMs) > 0;
  if (!hasMean && !hasMedian) return `${stage} latency unavailable for closed-loop validation`;
  const closedLoop = validateClosedLoop({
    reqPerSec: result.reqPerSec,
    avgMs: result.avgMs,
    medianMs: result.medianMs,
    concurrency,
    pipelining
  });
  if (!closedLoop.ok) {
    return `${stage} closed-loop bound violated: latency*throughput implies ${closedLoop.impliedInFlight} in flight against bound ${closedLoop.bound}`;
  }
  return null;
}

function readJsonVersion(baseDir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(baseDir, 'package.json'), 'utf8'));
    return pkg.version || null;
  } catch {
    return null;
  }
}

function installedVersion(pkgName) {
  const base = path.join(benchmarksRoot, 'node_modules', pkgName);
  return readJsonVersion(base);
}

export function collectEnvironment(load, competitorPkgs = []) {
  const frameworkBase = resolveFrameworkBase();
  let frameworkSha = null;
  try {
    frameworkSha = execFileSync('git', ['-C', frameworkBase, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() || null;
  } catch { }

  let wrkVersion = null;
  const wrkRun = spawnSync('wrk', ['--version'], { encoding: 'utf8' });
  wrkVersion = (wrkRun.stdout || '').trim().split('\n')[0] || null;

  const competitors = {};
  for (const pkg of competitorPkgs) {
    competitors[pkg] = installedVersion(pkg);
  }

  return {
    startedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    wrk: wrkVersion,
    framework: {
      sha: frameworkSha,
      version: readJsonVersion(frameworkBase),
      source: frameworkSourceKind()
    },
    competitors,
    load
  };
}
