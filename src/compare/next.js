/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export { pkg, label };

const label = 'next.js';
const pkg = 'next';

export default async function runNext(runTier, mode = 'json') {
  let NextMod;
  try { NextMod = await import('next'); } catch (err) { process.stderr.write(`next adapter failed: ${err.message}\n`); return null; }
  if (!NextMod) return null;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'next-bench-'));
  const log = (msg) => process.stdout.write(`  ${msg}\n`);

  try {
    const markoPath = path.resolve(__dirname, 'templates', 'ssr.marko.js');
    const dataPath = path.resolve(__dirname, 'data', 'ssr_data.js');

    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({
        name: 'next-bench',
        private: true,
        type: 'module',
        dependencies: {
          next: NextMod.version || '*',
          react: '*',
          'react-dom': '*',
          marko: '*'
        }
      }, null, 2)
    );

    fs.mkdirSync(path.join(tmpDir, 'app'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'app', 'layout.js'),
      'export default function RootLayout({ children }) { return children; }'
    );

    if (mode === 'ssr') {
      fs.mkdirSync(path.join(tmpDir, 'app', 'ssr'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'app', 'ssr', 'route.js'),
        `import markoTemplate from '${markoPath}';
import { ssrData } from '${dataPath}';
export const dynamic = 'force-dynamic';
export async function GET() {
  const html = markoTemplate.renderSync(ssrData).toString();
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-length': String(Buffer.byteLength(html))
    }
  });
}`
      );
    } else {
      fs.mkdirSync(path.join(tmpDir, 'app', 'json'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'app', 'json', 'route.js'),
        `export async function GET() {
  const payload = JSON.stringify({ message: 'Hello, World!' });
  const payloadLen = String(Buffer.byteLength(payload));
  return new Response(payload, {
    headers: {
      'content-type': 'application/json',
      'content-length': payloadLen
    }
  });
}`
      );
    }

    fs.writeFileSync(
      path.join(tmpDir, 'next.config.js'),
      'export default { compress: false, poweredByHeader: false, reactStrictMode: false };'
    );

    const projectModules = path.resolve(__dirname, '..', '..', 'node_modules');
    if (fs.existsSync(projectModules)) {
      try {
        fs.symlinkSync(projectModules, path.join(tmpDir, 'node_modules'), 'dir');
      } catch { }
    }

    if (!fs.existsSync(path.join(tmpDir, 'node_modules'))) {
      const install = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline', '--silent'], {
        cwd: tmpDir,
        stdio: 'pipe',
        timeout: 180000
      });
      if (install.status !== 0) {
        const err = install.stderr ? install.stderr.toString().split('\n').slice(-10).join('\n') : 'unknown';
        log(`${label}: npm install failed`);
        log(err);
        throw new Error(`npm install failed: ${err}`);
      }
    }

    const build = spawnSync('npx', ['--no-install', 'next', 'build'], {
      cwd: tmpDir,
      stdio: 'pipe',
      timeout: 240000
    });
    if (build.status !== 0) {
      const err = build.stderr ? build.stderr.toString().split('\n').slice(-20).join('\n') : 'unknown';
      log(`${label}: next build failed`);
      log(err);
      throw new Error(`next build failed: ${err}`);
    }

    const nextEntry = await import(path.join(tmpDir, 'node_modules', 'next', 'dist', 'server', 'next.js'));
    const NextServer = nextEntry.NextServer || nextEntry.default;

    const nextApp = new NextServer({
      dev: false,
      dir: tmpDir,
      quiet: true,
      conf: { compress: false, poweredByHeader: false, reactStrictMode: false }
    });

    await nextApp.prepare();

    const handler = nextApp.getRequestHandler();
    const server = http.createServer((req, res) => handler(req, res));

    const port = await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve(server.address().port));
    });

    const pathname = mode === 'ssr' ? '/ssr' : '/json';
    const result = await runTier(port, pathname);

    try { await nextApp.close(); } catch { }
    server.close();
    return result;
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { }
  }
}