/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, createMicroStreamer, benchAsync, fwImport } from '../lib/utils.js';

export default async function run() {
  printHeader('router dispatch');
  const streamer = createMicroStreamer();

  const { default: Router } = await fwImport('core/http/Router.js');
  const { default: Request } = await fwImport('core/http/Request.js');
  const { default: Response } = await fwImport('core/http/Response.js');

  const rawRes = { statusCode: 200, setHeader() { }, writeHead() { }, end() { } };
  const makeReq = (method, path) => new Request({ method, url: path, headers: {} });
  const makeRes = (req) => new Response(rawRes, null, req);

  const noop = (req, res, next) => { res.send(''); };

  const staticRouter = new Router(null, { env: 'production' });
  staticRouter.add('GET', '/users', noop).csrf(false);

  const staticResult = await benchAsync('static O(1) lookup', async () => {
    const req = makeReq('GET', '/users');
    await staticRouter.route(req, makeRes(req));
  });
  streamer.addRow(staticResult);

  const dynamicRouter = new Router(null, { env: 'production' });
  dynamicRouter.add('GET', '/users/:id', noop).csrf(false);

  const dynamicResult = await benchAsync('dynamic :id trie', async () => {
    const req = makeReq('GET', '/users/42');
    await dynamicRouter.route(req, makeRes(req));
  });
  streamer.addRow(dynamicResult);

  const deepRouter = new Router(null, { env: 'production' });
  deepRouter.add('GET', '/api/v1/users/:uid/posts/:pid/comments', noop).csrf(false);

  const deepResult = await benchAsync('deep dynamic path', async () => {
    const req = makeReq('GET', '/api/v1/users/42/posts/7/comments');
    await deepRouter.route(req, makeRes(req));
  });
  streamer.addRow(deepResult);

  const missResult = await benchAsync('404 miss', async () => {
    const req = makeReq('GET', '/nonexistent/path/here');
    await staticRouter.route(req, makeRes(req));
  });
  streamer.addRow(missResult);

  const router100 = new Router(null, { env: 'production' });
  for (let i = 0; i < 100; i++) {
    router100.add('GET', `/route${i}/:id`, noop).csrf(false);
  }
  router100.add('GET', '/target/:id', noop).csrf(false);

  const r100Result = await benchAsync('100 routes', async () => {
    const req = makeReq('GET', '/target/99');
    await router100.route(req, makeRes(req));
  });
  streamer.addRow(r100Result);

  const router500 = new Router(null, { env: 'production' });
  for (let i = 0; i < 500; i++) {
    router500.add('GET', `/route${i}/:id`, noop).csrf(false);
  }
  router500.add('GET', '/target/:id', noop).csrf(false);

  const r500Result = await benchAsync('500 routes', async () => {
    const req = makeReq('GET', '/target/99');
    await router500.route(req, makeRes(req));
  });
  streamer.addRow(r500Result);
}