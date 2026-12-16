/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { execSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pipelineScriptPath = path.join(__dirname, 'pipeline.lua');

let cachedWrkPath = null;

export function findWrkBinary() {
  if (cachedWrkPath) return cachedWrkPath;

  if (process.env.WRK_PATH && fs.existsSync(process.env.WRK_PATH)) {
    cachedWrkPath = process.env.WRK_PATH;
    return cachedWrkPath;
  }

  const candidates = [
    '/opt/homebrew/bin/wrk',
    '/usr/local/bin/wrk',
    '/usr/bin/wrk'
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      cachedWrkPath = c;
      return cachedWrkPath;
    }
  }

  try {
    const which = execSync('which wrk', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
    if (which && fs.existsSync(which)) {
      cachedWrkPath = which;
      return cachedWrkPath;
    }
  } catch { }

  throw new Error('wrk binary not found (install via brew install wrk or apt-get install wrk)');
}

function percentileValue(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return null;
  return n;
}

function parseFallback(raw) {
  const reqMatch = raw.match(/Requests\/sec:\s+([\d.]+)/);
  const rps = reqMatch ? parseFloat(reqMatch[1]) : 0;

  const totalMatch = raw.match(/(\d+)\s+requests\s+in\s+([\d.]+)(?:s|m|ms)/);
  const totalReqs = totalMatch ? parseInt(totalMatch[1], 10) : 0;
  const durMatch = raw.match(/\s+in\s+([\d.]+)(s|m|ms)/);
  let duration = 0;
  if (durMatch) {
    const val = parseFloat(durMatch[1]);
    const unit = durMatch[2];
    if (unit === 'ms') {
      duration = val / 1000;
    } else if (unit === 'm') {
      duration = val * 60;
    } else {
      duration = val;
    }
  }

  const parseLatency = (valStr, unit) => {
    const v = parseFloat(valStr);
    if (!Number.isFinite(v)) return 0;
    if (unit === 'us') return v / 1000;
    if (unit === 'ms') return v;
    if (unit === 's') return v * 1000;
    return v;
  };

  const latMatch = raw.match(/Latency\s+([\d.]+)(us|ms|s)\s+([\d.]+)(us|ms|s)\s+([\d.]+)(us|ms|s)/);
  const avgMs = latMatch ? parseLatency(latMatch[1], latMatch[2]) : 0;
  const stddevMs = latMatch ? parseLatency(latMatch[3], latMatch[4]) : 0;
  const maxMs = latMatch ? parseLatency(latMatch[5], latMatch[6]) : 0;

  const p50Match = raw.match(/50%\s+([\d.]+)(us|ms|s)/);
  const p90Match = raw.match(/90%\s+([\d.]+)(us|ms|s)/);
  const p95Match = raw.match(/95%\s+([\d.]+)(us|ms|s)/);
  const p99Match = raw.match(/99%\s+([\d.]+)(us|ms|s)/);
  const medianMs = p50Match ? percentileValue(parseLatency(p50Match[1], p50Match[2])) : null;
  const p90Ms = p90Match ? percentileValue(parseLatency(p90Match[1], p90Match[2])) : null;
  const p95Ms = p95Match ? percentileValue(parseLatency(p95Match[1], p95Match[2])) : null;
  const p99Ms = p99Match ? percentileValue(parseLatency(p99Match[1], p99Match[2])) : null;

  const breakdown = { connect: 0, read: 0, write: 0, status: 0, timeout: 0 };
  const sockErrMatch = raw.match(/Socket errors:\s*connect\s*(\d+),\s*read\s*(\d+),\s*write\s*(\d+),\s*timeout\s*(\d+)/);
  if (sockErrMatch) {
    breakdown.connect = parseInt(sockErrMatch[1], 10);
    breakdown.read = parseInt(sockErrMatch[2], 10);
    breakdown.write = parseInt(sockErrMatch[3], 10);
    breakdown.timeout = parseInt(sockErrMatch[4], 10);
  }
  const non2xxMatch = raw.match(/Non-2xx or 3xx responses:\s*(\d+)/);
  if (non2xxMatch) {
    breakdown.status = parseInt(non2xxMatch[1], 10);
  }
  const errors = breakdown.connect + breakdown.read + breakdown.write + breakdown.status + breakdown.timeout;

  return {
    reqPerSec: rps,
    rps,
    totalReqs,
    requests: totalReqs,
    avgMs,
    medianMs,
    p90Ms,
    p95Ms,
    p99Ms,
    maxMs,
    stddevMs,
    errors,
    errorBreakdown: breakdown,
    percentilesMissing: medianMs === null || p95Ms === null || p99Ms === null,
    bytes: 0,
    duration
  };
}

export function executeLoad(url, options = {}) {
  const wrkBin = findWrkBinary();

  const concurrency = Number(options.concurrency || options.connections) || 100;
  const pipelining = Number(options.pipelining) || 1;

  let durationSec = 10;
  if (Number.isFinite(options.durationSec) && options.durationSec > 0) {
    durationSec = options.durationSec;
  } else if (Number.isFinite(options.duration) && options.duration > 0) {
    durationSec = options.duration > 500 ? Math.max(1, Math.round(options.duration / 1000)) : options.duration;
  }

  const threads = Number.isFinite(options.threads) && options.threads > 0
    ? options.threads
    : Math.min(4, Math.max(1, concurrency));

  const timeoutSec = Number.isFinite(options.timeoutSec) && options.timeoutSec > 0
    ? options.timeoutSec
    : 10;

  const sampleMemory = typeof options.sampleMemory === 'function' ? options.sampleMemory : null;

  return new Promise((resolve) => {
    let timer = null;
    if (sampleMemory) {
      timer = setInterval(sampleMemory, 250);
    }

    const args = [
      `-t${threads}`,
      `-c${concurrency}`,
      `-d${durationSec}s`,
      '--timeout', `${timeoutSec}s`,
      '--latency',
      '-s', pipelineScriptPath,
      url,
      '--',
      String(pipelining)
    ];

    const failedResult = () => ({
      reqPerSec: 0,
      rps: 0,
      totalReqs: 0,
      requests: 0,
      avgMs: 0,
      medianMs: null,
      p95Ms: null,
      p99Ms: null,
      maxMs: 0,
      stddevMs: 0,
      errors: 1,
      errorBreakdown: { connect: 0, read: 0, write: 0, status: 0, timeout: 1 },
      percentilesMissing: true,
      bytes: 0,
      duration: durationSec
    });

    let settled = false;
    let wallTimer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (wallTimer) clearTimeout(wallTimer);
      if (timer) clearInterval(timer);
      resolve(result);
    };

    const wallTimeoutMs = Number.isFinite(options.wallTimeoutMs) && options.wallTimeoutMs > 0
      ? options.wallTimeoutMs
      : durationSec * 1000 + 30000;

    let child;
    try {
      child = spawn(wrkBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      return finish(failedResult());
    }

    wallTimer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { }
      finish(failedResult());
    }, wallTimeoutMs);

    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { out += chunk; });

    child.on('error', () => {
      finish(failedResult());
    });

    child.on('exit', () => {
      if (settled) return;
      const jsonMarker = '__METRICS_JSON__';
      const markerIdx = out.indexOf(jsonMarker);
      if (markerIdx !== -1) {
        try {
          const jsonStr = out.slice(markerIdx + jsonMarker.length).trim().split('\n')[0];
          const parsed = JSON.parse(jsonStr);
          const medianMs = percentileValue(parsed.medianMs);
          const p95Ms = percentileValue(parsed.p95Ms);
          const p99Ms = percentileValue(parsed.p99Ms);
          return finish({
            reqPerSec: parsed.rps || 0,
            rps: parsed.rps || 0,
            totalReqs: parsed.requests || 0,
            requests: parsed.requests || 0,
            avgMs: parsed.avgMs || 0,
            medianMs,
            p95Ms,
            p99Ms,
            maxMs: parsed.maxMs || 0,
            stddevMs: parsed.stddevMs || 0,
            errors: parsed.errors || 0,
            errorBreakdown: {
              connect: parsed.connect || 0,
              read: parsed.read || 0,
              write: parsed.write || 0,
              status: parsed.status || 0,
              timeout: parsed.timeout || 0
            },
            percentilesMissing: medianMs === null || p95Ms === null || p99Ms === null,
            bytes: parsed.bytes || 0,
            duration: parsed.duration || durationSec
          });
        } catch {
          console.warn('wrk metrics marker present but json parse failed, using fallback parser');
        }
      }

      console.warn('wrk metrics marker missing, using fallback parser; missing percentiles are reported as missing');
      const fallback = parseFallback(out);
      finish(fallback);
    });
  });
}