/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, printSubHeader, printMemoryTable, gcSafe, trackMemory, trackMemoryLive, trackMemoryAsync, fwImport, createBenchDb, collectedResults } from '../lib/utils.js';
import fs from 'fs';
import path from 'path';

const TMP_DIR = '/tmp/dframework-bench-memory';

export default async function run() {
  printHeader('memory pressure');

  if (!global.gc) {
    console.log('  skipped: run with --expose-gc for memory benchmarks\n');
    return;
  }

  const { default: Router } = await fwImport('core/http/Router.js');
  const { default: Request } = await fwImport('core/http/Request.js');
  const { default: Response } = await fwImport('core/http/Response.js');
  const { default: ViewEngine } = await fwImport('core/views/ViewEngine.js');
  const { default: Model } = await fwImport('core/database/Model.js');
  const { default: Config } = await fwImport('core/support/Config.js');

  Config.register('app', { env: 'production', shield: false });

  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.writeFileSync(path.join(TMP_DIR, 'mem_page.d'), '<html><head><title>mem</title></head><body><h1>{{ title }}</h1><ul>\n@foreach(const item of items)\n<li>{{ item.name }}</li>\n@endforeach\n</ul></body></html>', 'utf8');

  const mockReq = new Request({ url: '/', method: 'GET', headers: {} });
  mockReq.locale = 'en';
  mockReq.csrfToken = async () => 'bench';

  const items = Array.from({ length: 20 }, (_, i) => ({ name: `item_${i}` }));

  printSubHeader('allocation pressure');

  const retainedReqs = [];
  const reqResult = trackMemoryLive(() => {
    for (let i = 0; i < 1000; i++) {
      retainedReqs.push(new Request({
        method: 'GET',
        url: '/test',
        headers: { 'content-type': 'text/html', 'accept': '*/*' }
      }));
    }
  });
  reqResult.name = '1000 request objects (real, retained)';
  retainedReqs.length = 0;

  const router = new Router(null, { env: 'production' });
  router.add('GET', '/bench/:id', (req, res) => { }).csrf(false);

  const routerResult = trackMemory(() => {
    for (let i = 0; i < 1000; i++) {
      const req = new Request({
        method: 'GET',
        url: `/bench/${i}`,
        headers: {}
      }, null);
      const res = new Response({
        writableEnded: false,
        headersSent: false,
        end() { }
      }, null, req);
      router.route(req, res);
    }
  });
  routerResult.name = '1000 router dispatches';

  const viewEngine = new ViewEngine(null, { viewsPath: TMP_DIR, env: 'local' });
  await viewEngine.render('mem_page', { title: 'warmup', items }, mockReq);

  const tplResult = await trackMemoryAsync(async () => {
    for (let i = 0; i < 1000; i++) {
      await viewEngine.render('mem_page', { title: `page_${i}`, items }, mockReq);
    }
  });
  tplResult.name = '1000 template renders';

  const mockDb = createBenchDb([]);

  class MemUser extends Model {
    static table = 'users';
    static db() { return mockDb; }
  }

  const row = { id: 1, name: 'test', email: 'test@dstrn.xyz', role: 'user', active: 1 };

  const modelResult = trackMemory(() => {
    const models = [];
    for (let i = 0; i < 1000; i++) {
      models.push(new MemUser({ ...row, id: i }));
    }
  });
  modelResult.name = '1000 model hydrations';

  const allocationResults = [reqResult, routerResult, tplResult, modelResult];
  printMemoryTable(allocationResults);
  for (const r of allocationResults) {
    collectedResults.push({ ...r, category: 'memory pressure', type: 'memory' });
  }

  printSubHeader('sustained heap growth');

  gcSafe();
  const heapBefore = process.memoryUsage().heapUsed;

  for (let batch = 0; batch < 10; batch++) {
    for (let i = 0; i < 1000; i++) {
      await viewEngine.render('mem_page', { title: `sustained_${batch}_${i}`, items }, mockReq);
    }
  }

  gcSafe();
  const heapAfter = process.memoryUsage().heapUsed;
  const delta = heapAfter - heapBefore;

  const fmtBytes = (b) => {
    const abs = Math.abs(b);
    const sign = b < 0 ? '-' : '+';
    if (abs >= 1024 * 1024) return sign + (abs / (1024 * 1024)).toFixed(1) + 'MB';
    if (abs >= 1024) return sign + (abs / 1024).toFixed(1) + 'KB';
    return sign + abs + 'B';
  };

  console.log(`  10k renders heap delta ........ ${fmtBytes(delta)}`);

  collectedResults.push({
    name: '10k renders heap delta',
    category: 'memory pressure',
    type: 'memory',
    heapDelta: delta,
    rssDelta: null,
    externalDelta: null,
    iterations: 10000
  });

  try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch { }
}