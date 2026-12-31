/** Package source-only browser UI + generated engine; no examples or corpus. */
import {copyFile, mkdir, readFile, writeFile, readdir, lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';
import {prepareEngine, MAX_MEMORY_BYTES} from '../web/wasm/engine.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist/web');
const source = join(root, 'bin/blood-svg.wasm');
const engine = await readFile(source);
if (!engine.length || engine.length > 8 * 1024 * 1024) throw new Error('Browser engine size outside supported bounds.');
const module = await prepareEngine(engine);
const instance = await WebAssembly.instantiate(module, {});
// Check the actual linker-imposed maximum, not just an allocation-side check.
try {
  instance.exports.memory.grow(MAX_MEMORY_BYTES / 65536);
  throw new Error('WASM memory maximum was not enforced by the linker.');
} catch (error) {
  if (!(error instanceof RangeError)) throw error;
}

const assets = [
  ['web/public/app.js', 'app.js'],
  ['web/public/demo.js', 'demo.js'],
  ['web/public/select-candidate.js', 'select-candidate.js'],
  ['web/public/comparison.js', 'comparison.js'],
  ['web/public/compare-pixels.js', 'compare-pixels.js'],
  ['web/public/style.css', 'style.css'],
  ...['guide.html','benchmarks.html','robots.txt','sitemap.xml'].map(name=>['web/public/'+name,name]),
  ['web/wasm/client.mjs', 'optimiser.js'],
  ['web/wasm/engine.mjs', 'engine.mjs'],
  ['web/wasm/worker.mjs', 'worker.mjs'],
  ['lib/static-svg-core.mjs', 'static-svg-core.mjs'],
  ['bin/blood-svg.wasm', 'blood-svg.wasm'],
  ['LICENSE', 'project-LICENSE.txt'],
  ['node_modules/sax/LICENSE.md', 'sax-LICENSE.txt'],
  ['.tools/blood/LICENSE', 'blood-LICENSE.txt'],
  ['.tools/blood/THIRD-PARTY-NOTICES.md', 'blood-THIRD-PARTY-NOTICES.txt']
];
// Never publish or overwrite an unknown file from a previous build directory.
await mkdir(join(root, 'dist'), {recursive:true});
if (!(await lstat(join(root,'dist'))).isDirectory()) throw new Error('dist must be a real directory.');
await mkdir(output, {recursive:true});
if (!(await lstat(output)).isDirectory()) throw new Error('dist/web must be a real directory.');
const expected = new Set([...assets.map(([,name])=>name), 'sax-browser.mjs','index.html','engine-sha256.txt']);
for (const name of await readdir(output)) {
  if (!expected.has(name) || !(await lstat(join(output,name))).isFile()) {
    throw new Error('Unexpected file in dist/web: '+name+'; package into a clean build directory.');
  }
}
for (const [from, to] of assets) await copyFile(resolve(root, from), join(output, to));

const parser = await readFile(join(root, 'node_modules/sax/lib/sax.js'), 'utf8');
// sax's upstream UMD wrapper accepts a CommonJS exports object; this adapts
// that object to ESM, without modifying the parser or pulling Node streams in.
if (!parser.includes("typeof exports === 'undefined'")) throw new Error('Unexpected sax distribution format.');
await writeFile(join(output,'sax-browser.mjs'), 'const exports = {};\n' + parser + '\nexport default exports;\n');

const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; worker-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'";
const html = (await readFile(join(root, 'web/public/index.html'), 'utf8'))
  .replace('<title>', '<meta http-equiv="Content-Security-Policy" content="' + csp + '">\n<title>')
  .replace('>LOCAL<', '>IN BROWSER<')
  .replace('Files stay on this computer.', 'Files stay in your browser. No SVG uploads.');
await writeFile(join(output,'index.html'),html);
await writeFile(join(output,'engine-sha256.txt'), createHash('sha256').update(engine).digest('hex')+'  blood-svg.wasm\n');
console.log('Browser-only site packaged:', engine.length, 'WASM bytes, no host imports, 128 MiB memory cap.');
