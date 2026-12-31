import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createOptimiser} from './server.mjs';
import {createDemoSvg} from './public/demo.js';

const source = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" /></svg>';
const short = source.replace(' />','/>');

async function withServer(optimise, testBody) {
  const server = createOptimiser({optimise});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (body, query='lossless', headers={}) => fetch(origin+'/optimise?mode='+query, {
    method:'POST', headers:{'content-type':'application/octet-stream',origin,...headers}, body
  });
  try { await testBody({origin,post}); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

test('local UI embeds no SVG markup or preloaded image assets; valid request downloads bytes', async () => {
  await withServer(async (input,mode) => {
    assert.equal(input.toString(),source);
    assert.equal(mode,'balanced');
    return Buffer.from(short);
  }, async ({origin,post}) => {
    const page = await fetch(origin);
    assert.equal(page.status,200);
    assert.match(page.headers.get('content-security-policy'),/default-src 'none'/);
    const html=await page.text();
    assert.doesNotMatch(html,/<svg\b|<img[^>]+\bsrc\s*=|gallery/i);
    assert.match(html,/Before &amp; after/);
    assert.match(page.headers.get('content-security-policy'),/img-src blob:/);
    assert.equal((await fetch(origin+'/comparison.js')).status,200);
    for (const path of ['/api/example','/api/index','/favicon.ico','/unknown']) assert.equal((await fetch(origin+path)).status,404);
    const response = await post(source,'balanced');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'application/octet-stream');
    assert.match(response.headers.get('content-disposition'),/^attachment/);
    assert.equal(await response.text(),short);
  });
});

test('invalid inputs, active SVG, foreign origins and modes do not reach native', async () => {
  await withServer(async () => assert.fail('must reject before native'), async ({post}) => {
    assert.equal((await post(source,'lossless',{origin:'https://example.org'})).status,403);
    assert.equal((await post(source,'unknown')).status,400);
    assert.equal((await post(source,'lossless&mode=balanced')).status,400);
    assert.equal((await post(source,'lossless',{'content-type':'text/plain'})).status,415);
    assert.equal((await post('<svg><script/></svg>')).status,422);
    assert.equal((await post('x'.repeat(2*1024*1024+1))).status,413);
  });
});

test('unsafe or oversized optimiser outputs are not downloadable', async () => {
  for (const output of ['<svg><script/></svg>', source+' ']) {
    await withServer(async () => Buffer.from(output), async ({post}) => {
      assert.equal((await post(source)).status,503);
    });
  }
});

test('native failure releases the slot', async () => {
  let calls = 0;
  await withServer(async () => {
    if (++calls===1) throw Error('failure');
    return Buffer.from(short);
  }, async ({post}) => {
    assert.equal((await post(source)).status,503);
    assert.equal((await post(source)).status,200);
  });
});

test('built Blood CLI powers the actual local download', async () => {
  const input = '<?xml version="1.0"?>\n<!-- redundant -->\n'+source;
  await withServer(undefined, async ({post}) => {
    const response = await post(input);
    assert.equal(response.status,200);
    const output = await response.text();
    assert.ok(output.startsWith('<svg'));
    assert.ok(Buffer.byteLength(output)<Buffer.byteLength(input));
    assert.doesNotMatch(output,/redundant/);
  });
});

test('search landing pages, sitemap and canonical metadata are crawlable without JavaScript', async () => {
  await withServer(async () => assert.fail('read-only routes never optimise'), async ({origin}) => {
    for (const path of ['/', '/guide.html', '/benchmarks.html']) {
      const response = await fetch(origin+path);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.ok(html.includes('rel="canonical" href="https://blood-svg.vercel.app'+path+'"'));
      assert.match(html, /<title>[^<]+<\/title>/);
      assert.match(html, /<meta name="description" content="[^"]+"/);
      assert.match(html, /<h1>[^<]+<\/h1>/);
      assert.doesNotMatch(html, /<script[^>]*src="https?:/);
    }
    const robots = await (await fetch(origin+'/robots.txt')).text();
    assert.ok(robots.includes('Sitemap: https://blood-svg.vercel.app/sitemap.xml'));
    const sitemapResponse = await fetch(origin+'/sitemap.xml');
    assert.equal(sitemapResponse.status, 200);
    const sitemap = await sitemapResponse.text();
    for (const path of ['/', '/guide.html', '/benchmarks.html']) {
      assert.ok(sitemap.includes('<loc>https://blood-svg.vercel.app'+path+'</loc>'));
    }
  });
});

test('the original generated demo is self-contained and compresses with the actual native engine', async () => {
  const svg = createDemoSvg();
  assert.match(svg, /Crimson Orbit/);
  await withServer(undefined, async ({origin,post}) => {
    assert.equal((await fetch(origin+'/demo.js')).status, 200);
    const response = await post(svg);
    assert.equal(response.status, 200);
    const result = await response.text();
    assert.ok(Buffer.byteLength(result) < Buffer.byteLength(svg));
    assert.match(result, /<svg\b/);
    // Geometry and attributes are already canonical: this example only strips
    // source formatting, the XML declaration and the nonvisual comment.
    assert.equal(svg.replace(/^<\?xml[^?]*\?>\s*/, '').replace(/<!--[^]*?-->\s*/g, '').replace(/>\s+</g,'><').trim(), result);
  });
});

test('native local web Aggressive returns the smallest strategy on the real demo',async()=>{
  const input=createDemoSvg();
  await withServer(undefined, async ({post})=>{
    const balanced=await post(input,'balanced');
    assert.equal(balanced.status,200);
    const balancedOutput=await balanced.arrayBuffer();
    const aggressive=await post(input,'aggressive');
    assert.equal(aggressive.status,200);
    assert.equal(aggressive.headers.get('X-Blood-Strategy'),'balanced');
    assert.deepEqual(new Uint8Array(await aggressive.arrayBuffer()),new Uint8Array(balancedOutput));
  });
});
