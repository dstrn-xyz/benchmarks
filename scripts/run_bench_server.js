/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { fwImport } from '../src/lib/imports.js';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const scenario = process.argv[2];

const FULLSTACK_DIR = '/tmp/dframework-bench-fullstack';
const BENCH_BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'dfw-bench-'));

if (!scenario) {
  process.stderr.write('usage: node run_bench_server.js <scenario>\n');
  process.exit(1);
}

const { default: Config } = await fwImport('core/support/Config.js');
const { default: App } = await fwImport('core/App.js');
const { default: RouteCompiler } = await fwImport('core/http/RouteCompiler.js');
const { default: ViewEngine } = await fwImport('core/views/ViewEngine.js');
const { default: ViewCompiler } = await fwImport('core/views/ViewCompiler.js');
const { updateAppState } = await fwImport('core/support/AppState.js');
const { getRouterRoutes } = await fwImport('core/http/RouterState.js');

Config.register('app', {
  env: 'production',
  shield: false,
  url: 'http://localhost',
  key: 'bench-csrf-key-1234567890abcdef'
});

const mw1 = (req, res, next) => { req._t1 = true; return next(); };
const mw2 = (req, res, next) => { req._t2 = true; return next(); };
const mw3 = (req, res, next) => { req._t3 = true; return next(); };

const mwAuth = (req, res, next) => { req._authed = true; next(); };
const mwRate = (req, res, next) => { req._rl = true; next(); };
const mwCors = (req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); };

async function startApp(port, setupRouter, customViewEngine = null) {
  const app = new App({ basePath: BENCH_BASE, sessionDriver: 'memory' });
  if (customViewEngine) updateAppState(app, { views: customViewEngine });

  setupRouter(app.router);

  const compiler = new RouteCompiler({
    dcPath: '/tmp/bench-fs-dc',
    rcPath: '/tmp/bench-fs-rc',
    appKey: 'bench'
  });
  await compiler.compile(getRouterRoutes(app.router));

  const server = await app.listen(port);
  return { server, app };
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function getFullstackViewEngine() {
  ensureDir(FULLSTACK_DIR);
  fs.writeFileSync(path.join(FULLSTACK_DIR, 'bench_page.d'),
    '<html><head><title>bench</title></head><body><h1>{{ title }}</h1><ul>\n@foreach(const item of items)\n<li>{{ item.name }}</li>\n@endforeach\n</ul></body></html>', 'utf8');
  return new ViewEngine(null, { viewsPath: FULLSTACK_DIR, env: 'production' });
}

const items = Array.from({ length: 50 }, (_, i) => ({ name: `item_${i}` }));

async function getFullstackAotEngine() {
  const jitEngine = getFullstackViewEngine();
  await jitEngine.render('bench_page', { title: 'warmup', items }, { csrfToken: () => '' });

  const dcDir = path.join(FULLSTACK_DIR, '_compiled');
  ensureDir(dcDir);
  const vCompiler = new ViewCompiler(FULLSTACK_DIR, { outputDir: dcDir });
  await vCompiler.compileAll();

  const aotEngine = new ViewEngine(null, { viewsPath: FULLSTACK_DIR, env: 'production', dcPath: dcDir });
  await aotEngine.preload();
  return aotEngine;
}

process.on('message', (msg) => {
  if ((msg === 'gc' || msg?.type === 'gc') && typeof global.gc === 'function') {
    global.gc();
    if (process.send) process.send({ type: 'gc_done' });
  }
  if ((msg === 'mem' || msg?.type === 'mem') && process.send) {
    const usage = process.memoryUsage();
    const cpu = process.cpuUsage();
    process.send({ type: 'mem', rss: usage.rss, heapUsed: usage.heapUsed, cpuUser: cpu.user, cpuSystem: cpu.system });
  }
});

function sendPort(server) {
  const port = server.address ? server.address().port : 0;
  process.send({ type: 'port', port });
}

async function run() {
  let server;
  let app;

  switch (scenario) {
    case 'raw-node-json': {
      server = http.createServer((req, res) => {
        const payload = JSON.stringify({ hello: 'world' });
        const len = Buffer.byteLength(payload);
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Length', len);
        res.writeHead(200);
        res.end(payload);
      });
      server.listen(0, '127.0.0.1', () => {
        sendPort(server);
      });
      break;
    }

    case 'fullstack-3mw-json': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/', [mw1, mw2, mw3, (req, res) => {
          res.json({ users: [{ id: 1, name: 'bench' }] });
        }]).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'fullstack-session-json': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/', async (req, res) => {
          const user = await req.session.get('user', 'anonymous');
          res.json({ user });
        }).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'fullstack-template-jit': {
      const viewEngine = getFullstackViewEngine();
      await viewEngine.render('bench_page', { title: 'bench', items }, { csrfToken: () => '' });

      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/', async (req, res) => {
          const html = await viewEngine.render('bench_page', {
            title: 'benchmark',
            items
          }, req);
          res.send(html);
        }).csrf(false);
      }, viewEngine);
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'fullstack-3mw-template-jit': {
      const viewEngine = getFullstackViewEngine();
      await viewEngine.render('bench_page', { title: 'bench', items }, { csrfToken: () => '' });

      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/', [mw1, mw2, mw3, async (req, res) => {
          const html = await viewEngine.render('bench_page', {
            title: 'benchmark',
            items
          }, req);
          res.send(html);
        }]).csrf(false);
      }, viewEngine);
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'fullstack-template-aot': {
      const aotEngine = await getFullstackAotEngine();

      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/', async (req, res) => {
          const html = await aotEngine.render('bench_page', {
            title: 'benchmark',
            items
          }, req);
          res.send(html);
        }).csrf(false);
      }, aotEngine);
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'fullstack-3mw-template-aot': {
      const aotEngine = await getFullstackAotEngine();

      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/', [mw1, mw2, mw3, async (req, res) => {
          const html = await aotEngine.render('bench_page', {
            title: 'benchmark',
            items
          }, req);
          res.send(html);
        }]).csrf(false);
      }, aotEngine);
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-json': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/api/data', (req, res) => {
          res.json({ hello: 'world' });
        }).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-track': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/api/data', (req, res) => {
          res.json({ hello: 'world' });
        }).track().csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-3mw-json': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/api/users', [mwAuth, mwRate, mwCors, (req, res) => {
          res.json({ users: [{ id: 1, name: 'bench' }] });
        }]).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-async-json': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/api/data', async (req, res) => {
          await Promise.resolve();
          res.json({ user: 'anonymous' });
        }).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-dynamic-id': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/users/:id', (req, res) => {
          res.json({ id: req.params.id, name: 'bench_user' });
        }).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-text': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/health', (req, res) => {
          res.send('ok');
        }).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    case 'requestcycle-query': {
      const { server: s, app: a } = await startApp(0, (router) => {
        router.add('GET', '/search', (req, res) => {
          res.json({ q: req.query.q, page: req.page });
        }).csrf(false);
      });
      server = s;
      app = a;
      sendPort(server);
      break;
    }

    default:
      process.stderr.write(`unknown scenario: ${scenario}\n`);
      process.exit(1);
  }

  await new Promise((resolve) => {
    const onDone = async (msg) => {
      if (msg === 'done') {
        process.removeListener('message', onDone);
        if (app && typeof app.close === 'function') {
          try { await app.close(); } catch { }
        }
        if (server && server.close) {
          server.close(() => resolve());
          setTimeout(resolve, 2000);
        } else {
          resolve();
        }
      }
    };
    process.on('message', onDone);
  });
}

run().catch(err => {
  process.stderr.write(`bench server error: ${err.message}\n`);
  process.exit(1);
});