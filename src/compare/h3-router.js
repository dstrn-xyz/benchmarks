/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { startServer, stopServer } from '../lib/utils.js';
import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'h3.js';
const pkg = 'h3';

export default async function runH3Router(runTier, mode = 'json') {
  let h3Mod, h3NodeMod;
  try { h3Mod = await import('h3'); } catch (err) { process.stderr.write(`h3 adapter failed: ${err.message}\n`); return null; }
  try { h3NodeMod = await import('h3/node'); } catch { }

  const { createApp, createRouter, defineEventHandler } = h3Mod;
  const toNodeHandler = h3NodeMod?.toNodeHandler || h3Mod.toNodeHandler || h3Mod.toNodeListener;
  if (!toNodeHandler) {
    process.stderr.write('h3 adapter failed: no node handler export found\n');
    return null;
  }

  const app = createApp();
  const router = createRouter();

  if (mode === 'ssr') {
    router.get('/ssr', defineEventHandler(() => {
      const html = markoTemplate.renderSync(ssrData).toString();
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': String(Buffer.byteLength(html)) } });
    }));
  } else {
    router.get('/json', defineEventHandler(() => ({ message: 'Hello, World!' })));
  }

  app.use(router);

  const { server, port } = await startServer(toNodeHandler(app));
  const pathname = mode === 'ssr' ? '/ssr' : '/json';
  const result = await runTier(port, pathname);
  await stopServer(server);
  return result;
}