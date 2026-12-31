import {sampleSvg} from './helpers/sample-svg.mjs';
import test, {after,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeCandidates,optimise} from '../bench/native.mjs';
import {compareSet} from '../bench/large-render.mjs';

const dir = mkdtempSync(join(tmpdir(),'blood-auto-cli-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const samplePath = join(dir, 'sample.svg');
writeFileSync(samplePath, sampleSvg);
// In capped test services, release native raster references between scenarios.
// This is test-only and is never part of optimizer timing.
afterEach(()=>global.gc?.());
const exactAt=(source,candidate,size)=>{
  const ok=compareSet(source,{candidate},size).results.candidate.ok;
  global.gc?.();
  return ok;
};
const run = (src,dest,...options) => spawnSync(process.execPath,
  ['scripts/verified.mjs','--mode','auto',...options,src,dest],{encoding:'utf8'});

test('auto selects the smallest verified native result and honours a zero peak limit',()=>{
  const src = join(dir,'triangle.svg');
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">'+
    '<!--padding--><path opacity=".1" d="M1.23456 2.34567l3.12345 2.22222 1.99999 2.12345z"/></svg>';
  writeFileSync(src,xml);
  const dest = join(dir,'new','auto.svg');
  const p = run(src,dest);
  assert.equal(p.status,0,p.stderr);
  assert.match(p.stdout,/VERIFIED auto .*aggressive.*within visual limits.*128, 256, 512, 1024 px/);
  assert.equal(readFileSync(dest,'utf8'),optimise(xml,'aggressive'));

  const strict = join(dir,'zero.svg');
  const q = run(src,strict,'--max-error','0');
  assert.equal(q.status,0,q.stderr);
  assert.match(q.stdout,/VERIFIED auto .*(compact|logo|precise|outline|lean).*exact pixels.*peak limit 0/);
  const saved = readFileSync(strict,'utf8');
  const proposals = nativeCandidates(xml);
  const exact = Object.entries(proposals).filter(([,candidate]) =>
    [128,512].every(size=>exactAt(xml,candidate,size)));
  const [name,smallest] = exact.sort((a,b)=>Buffer.byteLength(a[1])-Buffer.byteLength(b[1]))[0];
  assert.ok(q.stdout.includes('selected '+name));
  assert.equal(saved,smallest);
  assert.ok(Buffer.byteLength(saved)<Buffer.byteLength(optimise(xml,'lossless')));
  for (const size of [128,512]) assert.equal(exactAt(xml,saved,size),true);
  assert.equal(run(src,dest).status,1);
  assert.equal(run(src,src).status,1);
  assert.equal(readFileSync(src,'utf8'),xml);
  assert.equal(readFileSync(dest,'utf8'),optimise(xml,'aggressive'));
});

test('auto preserves the original bytes including the BOM if nothing smaller passes',()=>{
  const src = join(dir,'minimal.svg'), dest = join(dir,'fallback.svg');
  const original = Buffer.from('\uFEFF<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle r="9"/></svg>');
  writeFileSync(src,original);
  const p = run(src,dest,'--max-error=255');
  assert.equal(p.status,2,p.stderr);
  assert.match(p.stderr,/FALLBACK .*auto.*original unchanged/);
  assert.deepEqual(readFileSync(dest),original);
});

test('auto rejects invalid peak limits and unsafe input without creating output',()=>{
  const src = join(dir,'invalid.svg'), dest = join(dir,'unexpected.svg');
  writeFileSync(src,'<svg><script/></svg>');
  for (const peak of ['-1','256','NaN']) {
    const p = run(src,dest,'--max-error='+peak);
    assert.equal(p.status,1);
    assert.match(p.stderr,/--max-error/);
    assert.ok(!existsSync(dest));
  }
  const p = run(src,dest);
  assert.equal(p.status,1);
  assert.match(p.stderr,/static/);
  assert.ok(!existsSync(dest));
});

test('Auto minimum savings is opt-in and rejects malformed byte counts',()=>{
  const src=samplePath, dest=join(dir,'threshold.svg');
  for(const value of ['0','-1','NaN','1.2','', '9007199254740993']){
    const r=run(src,dest,'--min-saving='+value);
    assert.equal(r.status,1);
    assert(!existsSync(dest));
  }
  const r=run(src,dest,'--min-saving','256');
  assert.equal(r.status,2,r.stderr);
  assert.deepEqual(readFileSync(dest),readFileSync(src));
});

test('Auto reports only the sizes it rendered and can force every check',()=>{
  const src=join(dir,'geometry.svg'), a=join(dir,'short.svg'), b=join(dir,'full.svg');
  writeFileSync(src,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">    <path d="M2 2 L12 2 L12 12 Z" />   </svg>');
  const proof=run(src,a,'--max-error','0');
  assert.equal(proof.status,0,proof.stderr);
  assert.match(proof.stdout,/exact geometry and exact pixels in resvg and librsvg at 128 px/);
  const full=run(src,b,'--full-checks','--max-error','0');
  assert.equal(full.status,0,full.stderr);
  assert.match(full.stdout,/exact pixels in resvg and librsvg at 128, 256, 512, 1024 px/);
  assert.deepEqual(readFileSync(a),readFileSync(b));
});
