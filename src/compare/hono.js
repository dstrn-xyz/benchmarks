/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'hono';
const pkg = 'hono';

export default async function runHono(runTier, mode = 'json') {
  let honoMod, adapterMod;
  try { honoMod = await import('hono'); } catch (err) { process.stderr.write(`hono adapter failed: ${err.message}\n`); return null; }
  try { adapterMod = await import('@hono/node-server'); } catch (err) { process.stderr.write(`hono adapter failed: ${err.message}\n`); return null; }
  if (!adapterMod) return null;

  const { Hono } = honoMod;
  const { serve } = adapterMod;

  const app = new Hono();
  if (mode === 'ssr') {
    app.get('/ssr', (c) => c.html(markoTemplate.renderSync(ssrData).toString()));
  } else {
    app.get('/json', (c) => c.json({ message: 'Hello, World!' }));
  }

  const { server, port } = await new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, (info) => {
      resolve({ server, port: info.port });
    });
  });

  const pathname = mode === 'ssr' ? '/ssr' : '/json';
  const result = await runTier(port, pathname);

  server.close();
  return result;
}