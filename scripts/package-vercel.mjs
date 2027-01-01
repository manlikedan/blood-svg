/** Make a local static-only Vercel Build Output API v3 artifact.
 * No login, project linking, upload, environment variables or deployment.
 */
import {
  copyFile,
  mkdir,
  readdir,
  lstat,
  readFile,
  writeFile,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = join(root, 'dist/web');
const deploy = join(root, 'dist/vercel');
const output = join(deploy, '.vercel/output');
const staticDir = join(output, 'static');
const assets = [
  'index.html',
  'guide.html',
  'benchmarks.html',
  'robots.txt',
  'sitemap.xml',
  'app.js',
  'demo.js',
  'select-candidate.js',
  'comparison.js',
  'compare-pixels.js',
  'style.css',
  'optimiser.js',
  'worker.mjs',
  'engine.mjs',
  'static-svg-core.mjs',
  'sax-browser.mjs',
  'blood-svg.wasm',
  'project-LICENSE.txt',
  'blood-LICENSE.txt',
  'blood-THIRD-PARTY-NOTICES.txt',
  'sax-LICENSE.txt',
  'engine-sha256.txt',
];
for (const name of assets)
  if (!(await lstat(join(web, name))).isFile())
    throw new Error('Missing or nonregular site asset: ' + name);
const found = new Set(await readdir(web));
if (found.size !== assets.length || assets.some((name) => !found.has(name)))
  throw new Error('Unexpected static site files.');
const digest = createHash('sha256')
  .update(await readFile(join(web, 'blood-svg.wasm')))
  .digest('hex');
if (
  (await readFile(join(web, 'engine-sha256.txt'), 'utf8')).trim() !==
  digest + '  blood-svg.wasm'
)
  throw new Error('Engine checksum mismatch.');

if (!(await lstat(join(root, 'dist'))).isDirectory())
  throw new Error('dist must be a real directory.');
for (const dir of [deploy, join(deploy, '.vercel'), output, staticDir]) {
  await mkdir(dir, { recursive: true });
  if (!(await lstat(dir)).isDirectory())
    throw new Error('Deployment directory is not regular: ' + dir);
}
const outputNames = await readdir(output);
if (outputNames.some((name) => !['static', 'config.json'].includes(name)))
  throw new Error('Unexpected non-static deployment output.');
if (
  outputNames.includes('config.json') &&
  !(await lstat(join(output, 'config.json'))).isFile()
)
  throw new Error('Nonregular deployment configuration.');
for (const name of await readdir(staticDir)) {
  if (!assets.includes(name) || !(await lstat(join(staticDir, name))).isFile())
    throw new Error('Unexpected deployment asset: ' + name);
}
for (const name of assets)
  await copyFile(join(web, name), join(staticDir, name));

const csp =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src blob:; worker-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const headers = {
  'Content-Security-Policy': csp,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const overrides = { 'blood-svg.wasm': { contentType: 'application/wasm' } };
for (const name of assets.filter((name) => /\.m?js$/.test(name)))
  overrides[name] = { contentType: 'text/javascript; charset=utf-8' };
const config = {
  version: 3,
  routes: [
    {
      src: '/.*',
      methods: ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      status: 405,
    },
    { src: '/.*', headers, continue: true },
    { src: '^/index\\.html$', status: 301, headers: { Location: '/' } },
    { src: '^/$', dest: '/index.html' },
    { handle: 'filesystem' },
  ],
  overrides,
};
await writeFile(
  join(output, 'config.json'),
  JSON.stringify(config, null, 2) + '\n',
);
console.log(
  'Prepared static-only Build Output API artifact under dist/vercel. No deployment performed.',
);
