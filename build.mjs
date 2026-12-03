// Build dell'app: un solo bundle JS con esbuild + copia dei file statici in dist/.
// Uso: `node build.mjs` (produzione) oppure `node build.mjs --serve` (server locale su :8080).
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const serve = process.argv.includes('--serve');
const out = 'dist';

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/assets`, { recursive: true });
cpSync('public', out, { recursive: true });

// Se le dipendenze non sono installate localmente, prova i moduli globali (ambiente di sviluppo di Claude).
const nodePaths = existsSync('node_modules/react') ? [] : ['/opt/npm-tools/node_modules'];

const options = {
  entryPoints: ['src/main.tsx'],
  bundle: true,
  minify: !serve,
  sourcemap: serve,
  format: 'esm',
  target: ['es2020', 'safari15'],
  jsx: 'automatic',
  outfile: `${out}/assets/app.js`,
  nodePaths,
  define: { 'process.env.NODE_ENV': serve ? '"development"' : '"production"', __GOOGLE_API_KEY__: JSON.stringify(process.env.GOOGLE_API_KEY ?? ''), __DATA_BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  logLevel: 'info',
};

await esbuild.build(options);

// Versione del build = hash del bundle: cambia la cache del service worker a ogni rilascio.
const bundle = readFileSync(`${out}/assets/app.js`);
const css = readFileSync(`${out}/assets/app.css`);
const version = createHash('sha256').update(bundle).update(css).digest('hex').slice(0, 12);
const sw = readFileSync(`${out}/sw.js`, 'utf8').replace('__VERSION__', version);
writeFileSync(`${out}/sw.js`, sw);
const html = readFileSync(`${out}/index.html`, 'utf8').replaceAll('__VERSION__', version);
writeFileSync(`${out}/index.html`, html);
console.log(`Build ${version} pronto in ${out}/`);

if (serve) {
  const require = createRequire(import.meta.url);
  const http = require('node:http');
  const path = require('node:path');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(out, url.endsWith('/') ? url + 'index.html' : url);
    if (!existsSync(file)) file = path.join(out, 'index.html');
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(readFileSync(file));
  }).listen(8080, () => console.log('Server su http://localhost:8080/'));
}
