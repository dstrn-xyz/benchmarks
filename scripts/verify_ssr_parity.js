/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import path from 'path';
import { fileURLToPath } from 'url';
import { ssrData } from '../src/compare/data/ssr_data.js';
import markoTemplate from '../src/compare/templates/ssr.marko.js';
import { fwImport, setFrameworkBase, resolveFrameworkBase } from '../src/lib/imports.js';
import { inspectFramework } from './verify_header_parity.js';

const registry = [
  { id: 'dframework', pkgs: [] },
  { id: 'node-http', pkgs: [] },
  { id: 'fastify', pkgs: ['fastify'] },
  { id: 'h3-router', pkgs: ['h3'] },
  { id: 'hono', pkgs: ['hono', '@hono/node-server'] },
  { id: 'express', pkgs: ['express'] },
  { id: 'hyperexpress', pkgs: ['hyper-express'] },
  { id: 'uws', pkgs: ['uWebSockets.js'] },
  { id: 'next', pkgs: ['next', 'react', 'react-dom'] }
];

async function isInstalled(pkgs) {
  if (!pkgs || pkgs.length === 0) return true;
  for (const pkg of pkgs) {
    try {
      await import(pkg);
    } catch {
      return false;
    }
  }
  return true;
}

function firstByteDiff(a, b) {
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    if (a[i] !== b[i]) return i;
  }
  return -1;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

export async function renderDframework(data) {
  setFrameworkBase(resolveFrameworkBase());
  const { default: ViewEngine } = await fwImport('core/views/ViewEngine.js');
  const { default: Config } = await fwImport('core/support/Config.js');
  Config.register('app', { env: 'production', shield: false });

  const viewsPath = path.resolve(root, 'src', 'compare', 'templates', 'views');
  const engine = new ViewEngine(null, { viewsPath, env: 'production' });
  return await engine.render('ssr', data);
}

export function renderMarko(data) {
  return markoTemplate.renderSync(data).toString();
}

export async function verifySsrParity(targetIds = null, onProgress = null) {
  const dfwHtml = await renderDframework(ssrData);
  const markoHtml = renderMarko(ssrData);

  const dfwBuf = Buffer.from(dfwHtml);
  const markoBuf = Buffer.from(markoHtml);

  const refDiff = firstByteDiff(dfwBuf, markoBuf);
  if (refDiff !== -1) {
    const dfwSnippet = dfwHtml.slice(Math.max(0, refDiff - 20), refDiff + 40);
    const markoSnippet = markoHtml.slice(Math.max(0, refDiff - 20), refDiff + 40);
    throw new Error(
      `ssr parity mismatch at byte ${refDiff} (lengths: dfw=${dfwBuf.length}, marko=${markoBuf.length})\n` +
      `  dfw:   ${JSON.stringify(dfwSnippet)}\n` +
      `  marko: ${JSON.stringify(markoSnippet)}`
    );
  }

  let frameworkIds = targetIds;
  if (!frameworkIds || frameworkIds.length === 0) {
    const installedFlags = await Promise.all(registry.map(r => isInstalled(r.pkgs)));
    frameworkIds = registry.filter((_, i) => installedFlags[i]).map(r => r.id);
  }

  const examined = [];
  for (let i = 0; i < frameworkIds.length; i++) {
    const id = frameworkIds[i];
    const res = await inspectFramework(id, 'ssr');
    if (res.statusCode !== 200) {
      throw new Error(`ssr parity failed for ${id}: expected status 200, received ${res.statusCode}`);
    }
    const diffAt = firstByteDiff(res.bodyBuffer, dfwBuf);
    if (diffAt !== -1) {
      const gotSnippet = res.body.slice(Math.max(0, diffAt - 20), diffAt + 40);
      const refSnippet = dfwHtml.slice(Math.max(0, diffAt - 20), diffAt + 40);
      throw new Error(
        `ssr parity mismatch for ${id} at byte ${diffAt} (lengths: got=${res.bodyBuffer.length}, reference=${dfwBuf.length})\n` +
        `  got:       ${JSON.stringify(gotSnippet)}\n` +
        `  reference: ${JSON.stringify(refSnippet)}`
      );
    }
    examined.push(id);
    if (typeof onProgress === 'function') {
      onProgress({ id, completed: examined.length, total: frameworkIds.length });
    }
  }

  if (examined.length !== frameworkIds.length) {
    throw new Error(`ssr parity failed: examined ${examined.length} of ${frameworkIds.length} selected frameworks`);
  }

  return {
    byteLength: dfwBuf.length,
    matched: true,
    frameworks: examined,
    count: examined.length
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  verifySsrParity()
    .then(({ byteLength, frameworks }) => {
      console.log(`ssr parity verified: exact byte match against reference render across ${frameworks.length} frameworks (${byteLength} bytes): ${frameworks.join(', ')}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}