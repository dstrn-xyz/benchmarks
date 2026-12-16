/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'hyperexpress';
const pkg = 'hyper-express';

export default async function runhyperexpress(runTier, mode = 'json') {
  let mod;
  try {
    mod = await import('hyper-express');
  } catch (err) {
    process.stderr.write(`hyperexpress adapter failed: ${err.message}\n`);
    return null;
  }

  const HyperExpress = mod.default || mod;
  const server = new HyperExpress.Server();

  if (mode === 'ssr') {
    server.get('/ssr', (req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.send(markoTemplate.renderSync(ssrData).toString());
    });
  } else {
    server.get('/json', (req, res) => {
      res.json({ message: 'Hello, World!' });
    });
  }

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const port = server.port;
  const pathname = mode === 'ssr' ? '/ssr' : '/json';
  const result = await runTier(port, pathname);

  try {
    await server.close();
  } catch { }

  return result;
}