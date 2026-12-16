/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, printSubHeader, createMicroStreamer, benchAsync, fwImport } from '../lib/utils.js';
import fs from 'fs';
import path from 'path';

const TMP_DIR = '/tmp/dframework-bench-views';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function writeView(name, content) {
  const file = path.join(TMP_DIR, name.replace(/\./g, path.sep) + '.d');
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, content, 'utf8');
}

function cleanup() {
  try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch { }
}

export default async function run() {
  printHeader('template rendering');

  ensureDir(TMP_DIR);

  const { default: Request } = await fwImport('core/http/Request.js');
  const { default: ViewEngine } = await fwImport('core/views/ViewEngine.js');
  const { default: ViewCompiler } = await fwImport('core/views/ViewCompiler.js');
  const { default: Config } = await fwImport('core/support/Config.js');

  Config.register('app', {
    env: 'production',
    shield: false,
    key: 'bench-key-1234567890abcdef'
  });

  writeView('bench_static', '<html><head><title>bench</title></head><body><h1>hello from dframework</h1><p>static content only</p></body></html>');

  const exprFields = Array.from({ length: 20 }, (_, i) => `field${i}`);
  const exprData = Object.fromEntries(exprFields.map((f, i) => [f, `value_${i}`]));
  writeView('bench_expr', '<html><head><title>bench</title></head><body>' + exprFields.map(f => `<p>{{ ${f} }}</p>`).join('\n') + '</body></html>');

  const users100 = Array.from({ length: 100 }, (_, i) => ({ id: i, name: `user_${i}`, email: `u${i}@dstrn.xyz` }));
  const users1000 = Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `user_${i}`, email: `u${i}@dstrn.xyz` }));

  writeView('bench_loop100', '<html><head><title>bench</title></head><body><ul>\n@foreach(const user of users)\n<li>{{ user.name }} - {{ user.email }}</li>\n@endforeach\n</ul></body></html>');

  writeView('bench_loop1000', '<html><head><title>bench</title></head><body><ul>\n@foreach(const user of users)\n<li>{{ user.name }} - {{ user.email }}</li>\n@endforeach\n</ul></body></html>');

  writeView('layouts.bench_base', '<!DOCTYPE html><html><head><title>@yield(\'title\')</title></head><body><header>nav</header><main>@yield(\'content\')</main><footer>ft</footer></body></html>');
  writeView('partials.bench_sidebar', '<aside><ul><li>link 1</li><li>link 2</li><li>link 3</li></ul></aside>');
  writeView('partials.bench_widget', '<div class="widget"><h3>stats</h3><p>data</p></div>');
  writeView('partials.bench_alert', '<div class="alert">notice</div>');
  writeView('bench_nested', "@extends('layouts.bench_base')\n@section('title')\nbenchmark\n@endsection\n@section('content')\n@include('partials.bench_sidebar')\n@include('partials.bench_widget')\n@include('partials.bench_alert')\n<p>main content</p>\n@endsection");

  writeView('bench_complex', "@extends('layouts.bench_base')\n@section('title')\ndashboard\n@endsection\n@section('content')\n<div>\n@if(showHeader)\n<h1>{{ title }}</h1>\n@else\n<h2>{{ title }}</h2>\n@endif\n<ul>\n@foreach(const user of users)\n<li>{{ $index }}: {{ user.name }} ({{ user.email }})</li>\n@endforeach\n</ul>\n<p>total: {{ users.length }}</p>\n</div>\n@endsection");

  const mockReq = new Request({ url: '/', method: 'GET', headers: {} });
  mockReq.locale = 'en';
  mockReq.csrfToken = () => 'bench-token';

  const jitEngine = new ViewEngine(null, { viewsPath: TMP_DIR, env: 'local' });

  printSubHeader('jit mode (cold start, no cache)');
  const streamerCold = createMicroStreamer();

  streamerCold.addRow(await benchAsync('static html', async () => {
    jitEngine.compiledCache.clear();
    await jitEngine.render('bench_static', {}, mockReq);
  }));

  streamerCold.addRow(await benchAsync('20 expressions', async () => {
    jitEngine.compiledCache.clear();
    await jitEngine.render('bench_expr', { ...exprData }, mockReq);
  }));

  streamerCold.addRow(await benchAsync('foreach 100', async () => {
    jitEngine.compiledCache.clear();
    await jitEngine.render('bench_loop100', { users: users100 }, mockReq);
  }));

  streamerCold.addRow(await benchAsync('nested layout', async () => {
    jitEngine.compiledCache.clear();
    await jitEngine.render('bench_nested', {}, mockReq);
  }));

  streamerCold.addRow(await benchAsync('complex page', async () => {
    jitEngine.compiledCache.clear();
    await jitEngine.render('bench_complex', { users: users100, title: 'dashboard', showHeader: true }, mockReq);
  }));

  printSubHeader('jit mode (warmed, cached)');
  const streamerWarm = createMicroStreamer();

  await jitEngine.render('bench_static', {}, mockReq);
  await jitEngine.render('bench_expr', { ...exprData }, mockReq);
  await jitEngine.render('bench_loop100', { users: users100 }, mockReq);
  await jitEngine.render('bench_nested', {}, mockReq);
  await jitEngine.render('bench_complex', { users: users100, title: 'dashboard', showHeader: true }, mockReq);

  streamerWarm.addRow(await benchAsync('static html', async () => {
    await jitEngine.render('bench_static', {}, mockReq);
  }));

  streamerWarm.addRow(await benchAsync('20 expressions', async () => {
    await jitEngine.render('bench_expr', { ...exprData }, mockReq);
  }));

  streamerWarm.addRow(await benchAsync('foreach 100', async () => {
    await jitEngine.render('bench_loop100', { users: users100 }, mockReq);
  }));

  streamerWarm.addRow(await benchAsync('nested layout', async () => {
    await jitEngine.render('bench_nested', {}, mockReq);
  }));

  streamerWarm.addRow(await benchAsync('complex page', async () => {
    await jitEngine.render('bench_complex', { users: users100, title: 'dashboard', showHeader: true }, mockReq);
  }));

  printSubHeader('aot mode (production)');
  const streamerAot = createMicroStreamer();

  const dcDir = path.join(TMP_DIR, '_compiled');
  ensureDir(dcDir);
  const compiler = new ViewCompiler(TMP_DIR, { outputDir: dcDir });
  await compiler.compileAll();

  const aotEngine = new ViewEngine(null, { viewsPath: TMP_DIR, env: 'production', dcPath: dcDir });
  await aotEngine.preload();

  streamerAot.addRow(await benchAsync('static html', async () => {
    await aotEngine.render('bench_static', {}, mockReq);
  }));

  streamerAot.addRow(await benchAsync('20 expressions', async () => {
    await aotEngine.render('bench_expr', { ...exprData }, mockReq);
  }));

  streamerAot.addRow(await benchAsync('foreach 100', async () => {
    await aotEngine.render('bench_loop100', { users: users100 }, mockReq);
  }));

  streamerAot.addRow(await benchAsync('foreach 1000', async () => {
    await aotEngine.render('bench_loop1000', { users: users1000 }, mockReq);
  }));

  streamerAot.addRow(await benchAsync('nested layout', async () => {
    await aotEngine.render('bench_nested', {}, mockReq);
  }));

  streamerAot.addRow(await benchAsync('complex page', async () => {
    await aotEngine.render('bench_complex', { users: users100, title: 'dashboard', showHeader: true }, mockReq);
  }));

  cleanup();
}