/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { startServer, stopServer } from '../lib/utils.js';
import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'node.js';
const pkg = null;

export default async function runNodeHttp(runTier, mode = 'json') {
  const handler = (req, res) => {
    if (mode === 'ssr') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(markoTemplate.renderSync(ssrData).toString());
      return;
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ message: 'Hello, World!' }));
  };

  const { server, port } = await startServer(handler);
  const pathname = mode === 'ssr' ? '/ssr' : '/json';
  const result = await runTier(port, pathname);
  await stopServer(server);
  return result;
}