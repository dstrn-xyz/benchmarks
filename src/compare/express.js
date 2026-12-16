/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { startServer, stopServer } from '../lib/utils.js';
import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'express';
const pkg = 'express';

export default async function runExpress(runTier, mode = 'json') {
  let expressMod;
  try { expressMod = await import('express'); } catch (err) { process.stderr.write(`express adapter failed: ${err.message}\n`); return null; }
  if (!expressMod) return null;

  const express = expressMod.default || expressMod;
  const app = express();
  // production posture: per response etag hashing and the x-powered-by header are pure overhead for an api payload
  app.disable('etag');
  app.disable('x-powered-by');

  if (mode === 'ssr') {
    app.get('/ssr', (req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.send(markoTemplate.renderSync(ssrData).toString());
    });
  } else {
    app.get('/json', (req, res) => res.json({ message: 'Hello, World!' }));
  }

  const { server, port } = await startServer(app);
  const pathname = mode === 'ssr' ? '/ssr' : '/json';
  const result = await runTier(port, pathname);
  await stopServer(server);
  return result;
}