/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'uwebsockets';
const pkg = 'uWebSockets.js';

export default async function runUws(runTier, mode = 'json') {
  try {
    const uwsMod = await import('uWebSockets.js');
    const uws = uwsMod.default || uwsMod;

    const app = uws.App();

    if (mode === 'ssr') {
      app.get('/ssr', (res, req) => {
        res.onAborted(() => {});
        try {
          const html = markoTemplate.renderSync(ssrData).toString();
          res.cork(() => {
            res.writeHeader('content-type', 'text/html; charset=utf-8').end(html);
          });
        } catch { }
      });
    } else {
      app.get('/json', (res, req) => {
        res.onAborted(() => {});
        try {
          const body = JSON.stringify({ message: 'Hello, World!' });
          res.cork(() => {
            res.writeHeader('content-type', 'application/json').end(body);
          });
        } catch { }
      });
    }

    const server = await new Promise((resolve, reject) => {
      try {
        app.listen('127.0.0.1', 0, (token) => {
          if (!token) return reject(new Error('uws listen returned no token'));
          resolve({ token, port: uws.us_socket_local_port(token) });
        });
      } catch (err) {
        reject(err);
      }
    });

    const port = server.port;
    const pathname = mode === 'ssr' ? '/ssr' : '/json';
    const result = await runTier(port, pathname);

    try { uws.us_listen_socket_close(server.token); } catch { }
    return result;
  } catch (err) {
    process.stderr.write(`uws adapter failed: ${err.message}\n`);
    return null;
  }
}