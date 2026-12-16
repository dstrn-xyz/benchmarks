#!/usr/bin/env node

/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { execSync, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');

const FRAMEWORK_REPO = process.env.DFW_FRAMEWORK_REPO || 'https://github.com/dstrn-xyz/framework.git';
const FRAMEWORK_REF = process.env.DFW_FRAMEWORK_REF || process.env.DFW_FRAMEWORK_BRANCH || null;
const TARGET_DIR = path.join(projectRoot, 'framework-source');

const c = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  accent: '\x1b[38;2;211;172;95m',
  muted: '\x1b[38;2;100;100;100m',
  green: '\x1b[38;2;127;191;140m',
  red: '\x1b[38;2;214;69;69m',
  sub: '\x1b[38;2;200;200;200m',
};
const clr = (color, text) => `${color}${text}${c.reset}`;

function log(msg) {
  console.log(`  ${clr(c.muted, '[setup]')} ${msg}`);
}

function logErr(msg) {
  console.error(`  ${clr(c.red, '[setup]')} ${msg}`);
}

function run(cmd, opts = {}) {
  log(`$ ${cmd}`);
  try {
    execSync(cmd, { stdio: 'inherit', ...opts });
    return true;
  } catch {
    logErr(`Command failed: ${cmd}`);
    return false;
  }
}

function execOut(args) {
  return execFileSync(args[0], args.slice(1), { encoding: 'utf8' }).trim();
}

function isSemverTag(ref) {
  return /^v?\d+\.\d+\.\d+$/.test(ref);
}

function isShaRef(ref) {
  return /^[0-9a-f]{40}$/i.test(ref);
}

function remoteTags(repo) {
  let out = '';
  try {
    out = execOut(['git', 'ls-remote', '--tags', repo]);
  } catch {
    return [];
  }
  const tags = [];
  for (const line of out.split('\n')) {
    const match = line.match(/refs\/tags\/(.+)$/);
    if (match) tags.push(match[1]);
  }
  return tags;
}

function resolveTagName(repo, ref) {
  if (!isSemverTag(ref)) return ref;
  const tags = remoteTags(repo);
  if (tags.includes(ref)) return ref;
  if (!ref.startsWith('v') && tags.includes(`v${ref}`)) return `v${ref}`;
  if (ref.startsWith('v') && tags.includes(ref.slice(1))) return ref.slice(1);
  return ref;
}

function latestTag(repo) {
  const tags = remoteTags(repo).filter(tag => isSemverTag(tag));
  tags.sort((a, b) => {
    const pa = a.replace(/^v/, '').split('.').map(Number);
    const pb = b.replace(/^v/, '').split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pb[i] - pa[i];
    }
    return 0;
  });
  return tags[0] || null;
}

async function assertPinned(ref) {
  let sha = null;
  try {
    sha = execOut(['git', '-C', TARGET_DIR, 'rev-parse', 'HEAD']);
  } catch { }
  if (!sha) {
    logErr('could not resolve framework source HEAD');
    process.exit(1);
  }

  let tag = null;
  try {
    tag = execOut(['git', '-C', TARGET_DIR, 'describe', '--tags', '--exact-match', 'HEAD']);
  } catch { }

  if (isSemverTag(ref)) {
    const expected = ref.startsWith('v') ? ref : `v${ref}`;
    if (tag !== expected && tag !== ref) {
      logErr(`framework source is not pinned to ${ref} (HEAD ${sha}, tag ${tag || 'none'})`);
      process.exit(1);
    }
    log(`framework source pinned to tag ${tag} (${sha})`);
    return;
  }

  if (isShaRef(ref)) {
    if (sha.toLowerCase() !== ref.toLowerCase()) {
      logErr(`framework source HEAD ${sha} does not match pinned sha ${ref}`);
      process.exit(1);
    }
    log(`framework source pinned to sha ${sha} (tag ${tag || 'none'})`);
    return;
  }

  logErr(`framework source ref ${ref} is an unpinned branch tip at ${sha}; set DFW_FRAMEWORK_REF to a tag or sha for reproducible runs`);
  process.exit(1);
}

async function main() {
  const line = clr(c.muted, '\u2500'.repeat(60));
  console.log();
  console.log(`  ${line}`);
  console.log(`  ${clr(c.accent, '\u25c6')} ${clr(c.sub, 'setup dframework benchmarks')}`);
  console.log(`  ${line}\n`);

  const ref = FRAMEWORK_REF || latestTag(FRAMEWORK_REPO);
  if (!ref) {
    logErr('no framework tag found and DFW_FRAMEWORK_REF is not set');
    process.exit(1);
  }
  const checkoutRef = resolveTagName(FRAMEWORK_REPO, ref);
  log(`selected framework ref: ${checkoutRef}`);

  if (fs.existsSync(path.join(TARGET_DIR, '.git'))) {
    log('found existing framework-source. updating...');
    if (!run('git fetch --tags origin', { cwd: TARGET_DIR })) process.exit(1);
    if (isShaRef(ref) && !run(`git fetch origin ${ref}`, { cwd: TARGET_DIR })) process.exit(1);
    if (!run(`git checkout ${checkoutRef}`, { cwd: TARGET_DIR })) process.exit(1);
    if (!run('git reset --hard HEAD', { cwd: TARGET_DIR })) process.exit(1);
    log('framework source updated.');
  } else if (isSemverTag(ref)) {
    log(`cloning ${FRAMEWORK_REPO} (${checkoutRef})...`);
    if (!run(`git clone --branch ${checkoutRef} --depth 1 ${FRAMEWORK_REPO} framework-source`, { cwd: projectRoot })) process.exit(1);
    log('framework source cloned.');
  } else {
    log(`cloning ${FRAMEWORK_REPO} (${checkoutRef})...`);
    if (!run(`git clone ${FRAMEWORK_REPO} framework-source`, { cwd: projectRoot })) process.exit(1);
    if (!run(`git checkout ${checkoutRef}`, { cwd: TARGET_DIR })) process.exit(1);
    log('framework source cloned.');
  }

  await assertPinned(checkoutRef);

  const pkgPath = path.join(TARGET_DIR, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    logErr('package.json not found in framework source');
    process.exit(1);
  }

  log('installing framework dependencies...');
  if (!run('npm ci', { cwd: TARGET_DIR })) process.exit(1);
  log('dependencies installed.');

  log('installing benchmark dependencies...');
  if (!run('npm ci', { cwd: projectRoot })) process.exit(1);
  log('benchmark dependencies installed.');

  log('checking load generator...');
  try {
    const { findWrkBinary } = await import('../src/lib/load.js');
    const wrkBin = findWrkBinary();
    log(`found wrk at ${wrkBin}`);
  } catch {
    logErr('wrk binary not found');
    logErr('install wrk with: brew install wrk (macos) or sudo apt install wrk (linux)');
    process.exit(1);
  }

  console.log(`\n  ${clr(c.muted, 'setup complete. run benchmarks with:')}`);
  console.log(`    ${clr(c.accent, 'npm run bench')}    ${clr(c.dim, '# run benchmarks')}`);
  console.log(`    ${clr(c.accent, 'npm run compare')}  ${clr(c.dim, '# compare frameworks')}`);
  console.log(`    ${clr(c.accent, 'npm run graphs')}   ${clr(c.dim, '# generate graphs')}\n`);
}

main().catch(err => {
  logErr(err.message);
  process.exit(1);
});