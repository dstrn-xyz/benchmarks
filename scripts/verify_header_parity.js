/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { fork } from 'child_process';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { guardChild, waitForPort, stopChild } from '../src/lib/ipc.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const registry = [
  { id: 'dframework', label: 'dframework', pkgs: [] },
  { id: 'node-http', label: 'node.js', pkgs: [] },
  { id: 'fastify', label: 'fastify', pkgs: ['fastify'] },
  { id: 'h3-router', label: 'h3.js', pkgs: ['h3'] },
  { id: 'hono', label: 'hono', pkgs: ['hono', '@hono/node-server'] },
  { id: 'express', label: 'express', pkgs: ['express'] },
  { id: 'hyperexpress', label: 'hyperexpress', pkgs: ['hyper-express'] },
  { id: 'uws', label: 'uwebsockets', pkgs: ['uWebSockets.js'] },
  { id: 'next', label: 'next.js', pkgs: ['next', 'react', 'react-dom'] }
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

async function requestEndpoint(port, requestPath = '/json') {
  return new Promise((resolve, reject) => {
    const req = http.get(`http://127.0.0.1:${port}${requestPath}`, (res) => {
      const chunks = [];
      res.on('data', chunk => { chunks.push(chunk); });
      res.on('end', () => {
        const bodyBuffer = Buffer.concat(chunks);
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: bodyBuffer.toString('utf8'),
          bodyBuffer
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(5000, () => {
      req.destroy(new Error(`timeout fetching ${requestPath}`));
    });
  });
}

export async function inspectFramework(id, mode = 'json') {
  const child = fork(
    path.join(__dirname, 'run_server.js'),
    [id, mode],
    { stdio: 'pipe' }
  );

  guardChild(child);

  try {
    const port = await waitForPort(child, {
      timeoutMessage: (stderr) => {
        const errDetail = stderr.trim() ? `: ${stderr.trim()}` : '';
        return `${id} timeout waiting for port${errDetail}`;
      },
      exitMessage: (code, stderr) => {
        const errDetail = stderr.trim() ? `: ${stderr.trim()}` : '';
        return `${id} exited prematurely with code ${code}${errDetail}`;
      }
    });

    const response = await requestEndpoint(port, `/${mode}`);
    await stopChild(child);
    return response;
  } catch (err) {
    await stopChild(child);
    throw err;
  }
}

function validateJsonResponse(id, res) {
  const contentType = res.headers['content-type'];
  if (!contentType || !contentType.toLowerCase().startsWith('application/json')) {
    throw new Error(`header parity failed for ${id} (/json): expected application/json content-type, received ${contentType}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw new Error(`header parity failed for ${id} (/json): response body is not valid json (${res.body})`);
  }

  if (!parsed || parsed.message !== 'Hello, World!') {
    throw new Error(`header parity failed for ${id} (/json): body mismatch (expected {"message":"Hello, World!"}, received ${res.body})`);
  }
}

function validateSsrResponse(id, res) {
  const contentType = res.headers['content-type'];
  if (!contentType || !contentType.toLowerCase().startsWith('text/html')) {
    throw new Error(`header parity failed for ${id} (/ssr): expected text/html content-type, received ${contentType}`);
  }

  if (typeof res.body !== 'string' || !res.body.includes('<html') || !res.body.includes('rendered 100 items')) {
    throw new Error(`header parity failed for ${id} (/ssr): response body does not contain expected template markup`);
  }
}

export async function verifyHeaderParity(targetIds = null, onProgress = null, mode = 'json') {
  let frameworkIds = targetIds;
  if (!frameworkIds || frameworkIds.length === 0) {
    const installedFlags = await Promise.all(registry.map(r => isInstalled(r.pkgs)));
    frameworkIds = registry.filter((_, i) => installedFlags[i]).map(r => r.id);
  }

  let completed = 0;
  const failures = [];
  const results = await Promise.all(
    frameworkIds.map(async (id) => {
      try {
        const res = await inspectFramework(id, mode);
        return { id, res };
      } catch (err) {
        failures.push({ id, message: err.message });
        return null;
      } finally {
        completed++;
        if (typeof onProgress === 'function') {
          onProgress({ id, completed, total: frameworkIds.length });
        }
      }
    })
  );

  if (failures.length > 0) {
    const detail = failures.map(f => `${f.id}: ${f.message}`).join('; ');
    throw new Error(`header parity failed (/${mode}): ${failures.length} framework(s) not examined (${detail})`);
  }

  const verified = [];
  for (const item of results) {
    if (!item) continue;
    const { id, res } = item;

    if (res.statusCode !== 200) {
      throw new Error(`header parity failed for ${id} (/${mode}): expected status 200, received ${res.statusCode} (body: ${res.body})`);
    }

    const dateVal = res.headers.date;
    if (!dateVal || typeof dateVal !== 'string' || isNaN(Date.parse(dateVal))) {
      throw new Error(`header parity failed for ${id} (/${mode}): missing or invalid date header (${dateVal})`);
    }

    const contentLength = res.headers['content-length'];
    const expectedLen = String(res.bodyBuffer.length);

    if (contentLength === undefined) {
      throw new Error(`header parity failed for ${id} (/${mode}): missing content-length header`);
    }
    if (contentLength !== expectedLen) {
      throw new Error(`header parity failed for ${id} (/${mode}): content-length mismatch (header=${contentLength}, body=${expectedLen})`);
    }

    if (mode === 'ssr') {
      validateSsrResponse(id, res);
    } else {
      validateJsonResponse(id, res);
    }

    verified.push({ id, contentLength, date: dateVal });
  }

  if (verified.length !== frameworkIds.length) {
    throw new Error(`header parity failed (/${mode}): examined ${verified.length} of ${frameworkIds.length} selected frameworks`);
  }

  return {
    verified: true,
    frameworks: verified.map(v => v.id),
    count: verified.length
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  Promise.all([
    verifyHeaderParity(null, null, 'json'),
    verifyHeaderParity(null, null, 'ssr')
  ])
    .then(([jsonRes, ssrRes]) => {
      console.log(`header parity verified across ${jsonRes.count} frameworks (/json, /ssr): ${jsonRes.frameworks.join(', ')}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
