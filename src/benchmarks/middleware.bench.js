/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, createMicroStreamer, benchAsync, fwImport } from '../lib/utils.js';

export default async function run() {
  printHeader('middleware pipeline');
  const streamer = createMicroStreamer();

  const { default: MiddlewareRunner } = await fwImport('core/http/MiddlewareRunner.js');

  const makeReq = () => ({
    method: 'GET',
    path: '/',
    headers: {},
    body: {},
    params: {}
  });

  const makeRes = () => {
    let ended = false;
    return {
      get writableEnded() { return ended; },
      get headersSent() { return ended; },
      end() { ended = true; }
    };
  };

  const mockRouter = { env: 'production' };

  const passthrough = (req, res, next) => next();
  const endpoint = (req, res, next) => { res.end(); };

  const result1 = await benchAsync('1 middleware', async () => {
    await MiddlewareRunner.run([passthrough, endpoint], makeReq(), makeRes(), mockRouter);
  });
  streamer.addRow(result1);

  const stack5 = [passthrough, passthrough, passthrough, passthrough, passthrough, endpoint];
  const result5 = await benchAsync('5 middleware', async () => {
    await MiddlewareRunner.run(stack5, makeReq(), makeRes(), mockRouter);
  });
  streamer.addRow(result5);

  const stack10 = Array(10).fill(passthrough).concat(endpoint);
  const result10 = await benchAsync('10 middleware', async () => {
    await MiddlewareRunner.run(stack10, makeReq(), makeRes(), mockRouter);
  });
  streamer.addRow(result10);

  const mutating = (req, res, next) => { req._benchProp = true; return next(); };
  const mutStack = Array(5).fill(mutating).concat(endpoint);

  const resultMut = await benchAsync('5 mutating', async () => {
    await MiddlewareRunner.run(mutStack, makeReq(), makeRes(), mockRouter);
  });
  streamer.addRow(resultMut);
}