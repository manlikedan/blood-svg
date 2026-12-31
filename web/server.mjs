// Local-only upload/download wrapper. No SVG is rendered, served inline, or saved.
import {createServer} from 'node:http';
import {execFile, spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {validateStaticSvg, MAX_WEB_BYTES} from '../lib/static-svg.mjs';
import {selectCandidate} from './public/select-candidate.js';

const maxBytes = MAX_WEB_BYTES;
const host = '127.0.0.1';
const binary = fileURLToPath(new URL('../bin/blood-svg', import.meta.url));
const modes = new Set(['lossless', 'balanced', 'aggressive']);
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ...['guide.html','benchmarks.html'].map(n=>['/'+n,[n,'text/html; charset=utf-8']]),
  ['/robots.txt',['robots.txt','text/plain; charset=utf-8']],
  ['/sitemap.xml',['sitemap.xml','application/xml; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/demo.js', ['demo.js', 'text/javascript; charset=utf-8']],
  ['/select-candidate.js', ['select-candidate.js', 'text/javascript; charset=utf-8']],
  ['/comparison.js', ['comparison.js', 'text/javascript; charset=utf-8']],
  ['/compare-pixels.js', ['compare-pixels.js', 'text/javascript; charset=utf-8']],
  ['/optimiser.js', ['optimiser.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);

function runNative(input, mode, signal) {
  return new Promise((resolve, reject) => {
    // No shell, user-chosen paths, or inherited request parameters.
    const child = spawn(binary, ['--mode', mode, '-'], {stdio: ['pipe', 'pipe', 'ignore'], signal});
    const chunks = [];
    let size = 0;
    let failed = false;
    const timer = setTimeout(() => { failed = true; child.kill('SIGKILL'); }, 10000);
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > input.length) { failed = true; child.kill('SIGKILL'); }
      else chunks.push(chunk);
    });
    child.stdin.on('error', () => { failed = true; });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (failed || code !== 0 || !size) reject(new Error('Native optimisation failed.'));
      else resolve(Buffer.concat(chunks, size));
    });
    child.stdin.end(input);
  });
}

function problem(res, status, message) {
  if (!res.destroyed && !res.headersSent) {
    res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
    res.end(JSON.stringify({error: message}));
  }
}

export function createOptimiser({optimise = runNative} = {}) {
  let busy = false;
  const server = createServer({requestTimeout: 15000, headersTimeout: 5000, keepAliveTimeout: 2000}, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    const expectedHost = host + ':' + req.socket.localPort;
    const origin = 'http://' + expectedHost;
    if (req.headers.host !== expectedHost || (req.headers.origin && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) {
      return problem(res, 403, 'Use the local optimiser address.');
    }
    if (!req.url || req.url.length > 256 || !/^\/(?!\/)/.test(req.url) || req.url.includes('\\')) return problem(res, 400, 'Invalid path.');
    const url = new URL(req.url, origin);
    if (req.method === 'GET' && !url.search && assets.has(url.pathname)) {
      const [name, type] = assets.get(url.pathname);
      res.writeHead(200, {'Content-Type': type});
      return res.end(readFileSync(new URL('public/' + name, import.meta.url)));
    }
    if (req.method !== 'POST' || url.pathname !== '/optimise') return problem(res, 404, 'Not found.');
    if (req.headers.origin !== origin) return problem(res, 403, 'Same-origin request required.');
    const mode = url.searchParams.get('mode');
    if (!modes.has(mode) || [...url.searchParams].length !== 1) return problem(res, 400, 'Choose a valid mode.');
    if (req.headers['content-type'] !== 'application/octet-stream') return problem(res, 415, 'Expected SVG bytes.');
    const length = Number(req.headers['content-length']);
    if (!Number.isSafeInteger(length) || length < 1 || length > maxBytes) return problem(res, 413, 'Use one SVG file up to 2 MiB.');
    if (busy) return problem(res, 429, 'One optimisation is already running.');
    busy = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    res.once('close', () => controller.abort());
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes || size > length) { problem(res, 413, 'Input exceeds the limit.'); return; }
        chunks.push(chunk);
      }
      const input = Buffer.concat(chunks, size);
      if (size !== length) return problem(res, 400, 'Incomplete input.');
      try { validateStaticSvg(input, {maxBytes}); }
      catch { return problem(res, 422, 'Only standalone static UTF-8 SVGs are supported.'); }
      const {bytes:output,strategy} = await selectCandidate(input, mode,
        (bytes, candidateMode) => optimise(bytes, candidateMode, controller.signal),
        bytes => { if (!Buffer.isBuffer(bytes)) throw new Error('Invalid native output.'); validateStaticSvg(bytes,{maxBytes}); },
        controller.signal);
      if (res.destroyed) return;
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="optimised.svg"',
        'Content-Length': output.length,
        'X-Blood-Strategy': strategy
      });
      res.end(output);
    } catch {
      problem(res, 503, 'Optimisation did not complete. Check the local build and try again.');
    } finally { clearTimeout(deadline); busy = false; }
  });
  server.maxConnections = 8;
  server.setTimeout(20000, socket => socket.destroy());
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 4267);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT.');
  const server = createOptimiser();
  server.listen(port, host, () => {
    const address = 'http://' + host + ':' + port + '/';
    console.log('Blood SVG: ' + address + ' (local only; Ctrl-C to stop)');
    if (process.argv.includes('--open') && process.platform === 'darwin') execFile('/usr/bin/open', [address]);
  });
}
