/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { setFrameworkBase, resolveFrameworkBase } from './imports.js';
import { createRunId, collectEnvironment } from './runmeta.js';
import { getProfile, getFilter, collectedResults, clearLogs, setActiveBenchmarkFile } from './utils.js';
import { parseCliArgs } from './args.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const backgrounds = {
  accent: '\x1b[48;2;211;172;95m',
  content_d: '\x1b[48;2;100;100;100m',
  reset: '\x1b[49m',
};

const c = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  accent: '\x1b[38;2;211;172;95m',
  muted: '\x1b[38;2;100;100;100m',
  sub: '\x1b[38;2;200;200;200m',
  white: '\x1b[37m',
};
const clr = (color, text) => `${color}${text}${c.reset}`;

const cliArgs = parseCliArgs();
const profile = getProfile();
const filter = getFilter();
const shouldCompare = cliArgs.has(['compare', 'c'], 'compare');

const frameworkBase = resolveFrameworkBase();
setFrameworkBase(frameworkBase);
if (!fs.existsSync(path.resolve(frameworkBase))) {
  console.error(`\n  framework source not found at: ${frameworkBase}`);
  console.error(`  run: npm run setup  (or set DFW_FRAMEWORK_PATH env var)\n`);
  process.exit(1);
}

function renderBanner(prof, base) {
  return `
⠀⠀⠀⠀⠀⠀⠀⠀ ${c.accent}⢀⡤⠚⠁⠉⠲⣄ ${c.reset}
 ⠀⠀⠀⠀⠀⠀⠀ ${c.accent}⣿⣶⣄⠀⢀⡴⠚⢹${c.reset}       
 ⠀⠀${c.accent}⣠⣴⣶⣶⣤⡴⣿⣿⣿⣿⠀⠀⠀⢹${c.reset}       ${c.accent}${c.bold}dframework${c.reset}                                        ${c.muted}elegant by default${c.reset}
 ${c.accent}⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⢀⡴⠚⠁${c.reset}       ${c.muted}────────────────────────────────────────────────────────────────────${c.reset}
 ${c.accent}⣿⣿⣿⣿⡿⠻⣿⣿⣿⡿⠛⠉⠙⠶⣀⠀${c.reset}       ${backgrounds.accent}${c.white} MICROBENCH ${backgrounds.reset}${c.reset}    ${c.sub}${c.bold}framework microbenchmarks${c.reset}
 ${c.accent}⣿⣿⣿⣿⣇⠀⠀ ⣿⣶⣄⠀⢀⣤⠚⢻${c.reset}       ${backgrounds.content_d}${c.white} CONFIG ${backgrounds.reset}${c.reset}        ${c.sub}profile: ${prof.name} · gc: ${global.gc ? 'enabled' : 'disabled'}${c.reset}
 ${c.accent}⠘⣿⣿⣿⣿⣷⣄ ⣿⣿⣿⣿⠀⠀⠀⢹${c.reset}       ${c.muted}────────────────────────────────────────────────────────────────────${c.reset}
 ⠀${c.accent}⠈⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${c.reset}       ${c.muted}source: ${base}${c.reset}
 ⠀⠀⠀⠀${c.accent}⠉⠻⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${c.reset}
 ⠀⠀⠀⠀⠀⠀⠀⠀${c.accent}⠙⠿⣿⣿⢀⡤⠒⠉${c.reset}
\n`;
}

process.stdout.write(renderBanner(profile, frameworkBase));

const resultsDir = path.join(__dirname, '../..', 'outputs', 'results');
try {
  fs.mkdirSync(resultsDir, { recursive: true });
} catch { }

const benchmarksDir = path.join(__dirname, '..', 'benchmarks');
const fileOrder = [
  'router.bench.js',
  'middleware.bench.js',
  'validation.bench.js',
  'orm.bench.js',
  'template.bench.js',
  'request_cycle.bench.js',
  'memory.bench.js',
];
const files = fs.readdirSync(benchmarksDir)
  .filter(f => f.endsWith('.bench.js'))
  .sort((a, b) => {
    const idxA = fileOrder.indexOf(a);
    const idxB = fileOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

const benchFiles = filter
  ? files.filter(f => f.includes(filter))
  : files;

if (benchFiles.length === 0) {
  console.log(`  ${clr(c.muted, 'no benchmarks matched filter:')} ${filter}\n`);
  process.exit(1);
}

clearLogs();
console.log(`  ${clr(c.muted, 'running')} ${clr(c.accent, benchFiles.length)} ${clr(c.muted, 'benchmark files')}`);

const start = Date.now();
const failures = [];

const runLoad = {
  profile: profile.name,
  httpDuration: profile.httpDuration,
  httpWarmup: profile.httpWarmup,
  concurrency: profile.concurrency,
  pipelining: profile.pipelining,
  repetitions: profile.repetitions,
  filter: filter || null
};
let competitorPkgs = [];
try {
  const benchPkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  competitorPkgs = Object.keys(benchPkg.devDependencies || {});
} catch (err) {
  failures.push(`competitor version stamp: ${err.message}`);
  console.error(`  ${clr(c.muted, 'error reading competitor versions:')} ${err.message}`);
}
const runEnvironment = collectEnvironment(runLoad, competitorPkgs);

for (const file of benchFiles) {
  try {
    const fullPath = path.join(benchmarksDir, file);
    setActiveBenchmarkFile(fullPath);
    const mod = await import(fullPath);
    if (typeof mod.default === 'function') { await mod.default(); }
  } catch (err) {
    failures.push(`${file}: ${err.message}`);
    console.error(`\n  ${clr(c.muted, 'error in')} ${file}: ${err.message}`);
  } finally {
    clearLogs();
  }
}

const elapsed = ((Date.now() - start) / 1000).toFixed(1);
console.log(`\n  ${clr(c.muted, 'completed in')} ${clr(c.accent, elapsed + 's')}\n`);

const resultsPath = path.join(resultsDir, 'results.json');
try {
  const runId = createRunId();
  const payload = {
    runId,
    environment: runEnvironment,
    load: runLoad,
    results: collectedResults
  };
  fs.writeFileSync(resultsPath, JSON.stringify(payload, null, 2));
  console.log(`  ${clr(c.muted, 'results saved to')} ${clr(c.dim, resultsPath)} ${clr(c.muted, '(run ' + runId + ')')}\n`);
} catch (err) {
  failures.push(`results write: ${err.message}`);
  console.error(`  ${clr(c.muted, 'error writing')} ${resultsPath}: ${err.message}`);
}

if (shouldCompare) {
  console.log(`  ${clr(c.accent, '◆')} ${clr(c.sub, 'running framework comparison')}\n`);
  try {
    const fwVal = cliArgs.get(['frameworks', 'framework', 'f'], 'frameworks');
    const ids = fwVal ? fwVal.split(',').map(s => s.trim()).filter(Boolean) : undefined;
    const { runComparison } = await import('../../scripts/compare.js');
    await runComparison(ids);
  } catch (err) {
    failures.push(`comparison: ${err.message}`);
    console.error(`  ${clr(c.muted, 'comparison failed:')} ${err.message}`);
  }
}

clearLogs();

if (failures.length > 0) {
  console.error(`  ${clr(c.muted, 'failed:')} ${failures.join('; ')}\n`);
  process.exit(1);
}