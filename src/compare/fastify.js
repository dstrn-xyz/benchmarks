/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { ssrData } from './data/ssr_data.js';
import markoTemplate from './templates/ssr.marko.js';

export { pkg, label };

const label = 'fastify';
const pkg = 'fastify';

export default async function runFastify(runTier, mode = 'json') {
  let mod;
  try { mod = await import('fastify'); } catch (err) { process.stderr.write(`fastify adapter failed: ${err.message}\n`); return null; }

  const fastify = (mod.default || mod)({ logger: false });

  if (mode === 'ssr') {
    fastify.get('/ssr', function (_req, reply) {
      reply.type('text/html; charset=utf-8').send(markoTemplate.renderSync(ssrData).toString());
    });
  } else {
    const schema = {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: { message: { type: 'string' } }
          }
        }
      }
    };
    fastify.get('/json', schema, function (_req, reply) {
      reply.send({ message: 'Hello, World!' });
    });
  }

  await fastify.listen({ port: 0, host: '127.0.0.1' });
  const port = fastify.server.address().port;
  const pathname = mode === 'ssr' ? '/ssr' : '/json';

  const result = await runTier(port, pathname);

  try { await fastify.close(); } catch { }
  return result;
}