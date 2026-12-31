// Local preview of the exact static build. No optimisation endpoint or file uploads.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve, join} from 'node:path';
import {execFile} from 'node:child_process';

const directory = fileURLToPath(new URL('../dist/web/', import.meta.url));
const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/index.html', ['index.html','text/html; charset=utf-8']],
  ...['guide.html','benchmarks.html'].map(n=>['/'+n,[n,'text/html; charset=utf-8']]),
  ['/robots.txt',['robots.txt','text/plain; charset=utf-8']],
  ['/sitemap.xml',['sitemap.xml','application/xml; charset=utf-8']],
  ...['app.js','demo.js','select-candidate.js','comparison.js','compare-pixels.js','optimiser.js','worker.mjs','engine.mjs','static-svg-core.mjs','sax-browser.mjs'].map(n=>['/'+n,[n,'text/javascript; charset=utf-8']]),
  ['/style.css',['style.css','text/css; charset=utf-8']],
  ['/blood-svg.wasm',['blood-svg.wasm','application/wasm']],
  ...['project-LICENSE.txt','sax-LICENSE.txt','blood-LICENSE.txt','blood-THIRD-PARTY-NOTICES.txt','engine-sha256.txt'].map(n=>['/'+n,[n,'text/plain; charset=utf-8']])
]);
export function createStaticSite() {
  // Read only named build assets once; missing files fail before listening.
  const files = new Map([...assets].map(([path,[name,type]])=>[path,{type,data:readFileSync(join(directory,name))}]));
  const server = createServer({requestTimeout:10000,headersTimeout:5000,keepAliveTimeout:2000}, (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src blob:; worker-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (req.headers.host !== '127.0.0.1:'+req.socket.localPort || (req.method !== 'GET' && req.method !== 'HEAD')) {
      return res.writeHead(405).end();
    }
    const asset = files.get(req.url);
    if (!asset) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':asset.type,'Content-Length':asset.data.length});
    res.end(req.method==='HEAD'?undefined:asset.data);
  });
  server.maxConnections=16;
  server.setTimeout(15000,socket=>socket.destroy());
  return server;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const port=Number(process.env.PORT??4269);
  if (!Number.isInteger(port)||port<1||port>65535) throw new Error('Invalid PORT.');
  const server=createStaticSite();
  server.listen(port,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+port+'/';
    console.log('Blood SVG browser-only: '+url+' (Ctrl-C to stop)');
    if (process.argv.includes('--open') && process.platform==='darwin') execFile('/usr/bin/open',[url]);
  });
}
