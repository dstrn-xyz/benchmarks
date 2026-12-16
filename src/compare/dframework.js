/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import { fwImport, resolveFrameworkBase } from '../lib/imports.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export { pkg, label };

const label = 'dframework';
const pkg = null;

export default async function runDframework(runTier, mode = 'json') {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'dfw-bench-'));
  let server = null;
  let app;

  try {
    const { default: App } = await fwImport('core/App.js');
    const { default: Config } = await fwImport('core/support/Config.js');
    const fwBase = resolveFrameworkBase();

    const viewsPath = path.resolve(__dirname, 'templates', 'views');
    fs.mkdirSync(path.join(tmpBase, 'routes'), { recursive: true });
    if (mode === 'ssr') {
      fs.cpSync(viewsPath, path.join(tmpBase, 'views'), { recursive: true });
      const ssrDataUrl = pathToFileURL(path.resolve(__dirname, 'data', 'ssr_data.js')).href;
      fs.writeFileSync(
        path.join(tmpBase, 'routes', 'web.js'),
        `import { ssrData } from '${ssrDataUrl}';\nRoute.get('/ssr', (req, res) => res.render('ssr', ssrData)).csrf(false);\n`
      );
    } else {
      fs.writeFileSync(
        path.join(tmpBase, 'routes', 'web.js'),
        `Route.get('/json', (req, res) => res.json({ message: 'Hello, World!' })).csrf(false);\n`
      );
    }

    const appUrl = pathToFileURL(path.join(fwBase, 'core', 'App.js')).href;
    const configUrl = pathToFileURL(path.join(fwBase, 'core', 'support', 'Config.js')).href;
    execFileSync(process.execPath, [
      '--input-type=module',
      '-e',
      `import App from '${appUrl}';
       import Config from '${configUrl}';
       Config.register('app', { env: 'production', shield: false, url: 'http://localhost', key: 'bench-key-1234567890abcdef12345678', basePath: ${JSON.stringify(tmpBase)} });
       const app = new App({ basePath: ${JSON.stringify(tmpBase)}, css: [], js: [] });
       await app.listen(0);
       await app.close();`
    ]);

    Config.register('app', {
      env: 'production',
      shield: false,
      url: 'http://localhost',
      key: 'bench-key-1234567890abcdef12345678',
      basePath: tmpBase
    });

    // other frameworks do not have static assets, public directory symlink, csrf or session implementations
    app = new App({ basePath: tmpBase, css: [], js: [], sessionDriver: 'memory' });

    server = await app.listen(0);
    const port = server.address ? server.address().port : 8250;
    const pathname = mode === 'ssr' ? '/ssr' : '/json';

    const result = await runTier(port, pathname);

    try {
      if (typeof app.close === 'function') await app.close();
      await new Promise((resolve) => {
        server.close(() => resolve());
        setTimeout(resolve, 2000);
      });
    } catch { }

    return result;
  } catch (err) {
    process.stderr.write(`dframework adapter failed: ${err.message}\n`);
    return null;
  } finally {
    try {
      if (fs.existsSync(tmpBase)) {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    } catch { }
  }
}