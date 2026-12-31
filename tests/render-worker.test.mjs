import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs,{mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {BATCH_SIZE,guardMemory,guardDisk,singleWorker,isolated,boundedMap} from '../bench/render-worker.mjs';

test('preflight rejects parallelism, low disk and excessive memory without making allocations',async()=>{
  assert.equal(singleWorker({}),1);
  for(const n of ['4','2','0','NaN'])assert.throws(()=>singleWorker({SVG_WORKERS:n}),/one process/);
  const MiB=1024*1024;
  guardMemory({rss:100*MiB,external:5*MiB},128*1024);
  assert.throws(()=>guardMemory({rss:384*MiB,external:0},0),/memory/);
  assert.throws(()=>guardMemory({rss:1,external:192*MiB},0),/memory/);
  assert.throws(()=>guardMemory({rss:1,external:0},384*1024),/memory/);
  assert.throws(()=>guardDisk({bavail:8,bsize:4096}),/free/);
  guardDisk({bavail:2**20,bsize:4096});
  assert.equal(BATCH_SIZE,8);
  let calls=0;
  await assert.rejects(boundedMap(new Array(9),()=>calls++),/length/);
  assert.equal(calls,0);
});
test('one child at a time, fresh process per batch, failure and timeout stop the run',async t=>{
  // The production disk guard is tested separately above. Mock its filesystem
  // measurement for this scheduling-only test so it also runs on small CI disks.
  const original=fs.statfsSync;
  fs.statfsSync=()=>({bavail:2**21,bsize:4096});syncBuiltinESMExports();
  t.after(()=>{fs.statfsSync=original;syncBuiltinESMExports();});
  const dir=mkdtempSync(join(tmpdir(),'svg-supervision-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'mock.mjs');
  const url=pathToFileURL(file).href;
  const api=new URL('../bench/render-worker.mjs',import.meta.url).href;
  writeFileSync(file,`import {boundedMap,finishWorker,workerOnly} from ${JSON.stringify(api)};
    workerOnly();
    if(process.argv[3]==='stall')setInterval(()=>{},5000);
    else if(process.argv[3]==='fail')process.exit(2);
    else finishWorker({pid:process.pid,rows:await boundedMap([1,2,3],n=>n*2)});`);
  const first=isolated(url,[],2000);
  await assert.rejects(isolated(url,[],2000),/Concurrent/);
  const result=await first;
  assert.deepEqual(result.rows,[2,4,6]);
  assert.notEqual(result.pid,(await isolated(url,[],2000)).pid);
  await assert.rejects(isolated(url,['stall'],180),/time limit/);
  await assert.rejects(isolated(url,['fail'],2000),/No automatic retry/);
});

test('large and text-containing sources are isolated without changing order',async t=>{
  const {splitBatch}=await import('../bench/render-worker.mjs');
  const dir=mkdtempSync(join(tmpdir(),'svg-batch-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const sources=['<path/>','<path/>','<text x="2"/>','<path/>','<g/>','<text/>'];
  const files=sources.map((s,i)=>{
    const path=join(dir,String(i));
    writeFileSync(path,s);
    return {i,path,bytes:i===4?100000:s.length};
  });
  assert.deepEqual(splitBatch(files).map(b=>b.map(f=>f.i)),[[0,1],[2],[3],[4],[5]]);
  assert.throws(()=>splitBatch(Array(9).fill(files[0])),RangeError);
});

test('supervisor covers physical footprint and live combined RSS in addition to the worker heap',async()=>{
  const {checkPair,limits}=await import('../bench/render-memory.mjs');
  const parent={rss:limits.combinedRss/2};
  const small={rss:1,peakFootprint:1};
  checkPair(parent,small);
  assert.throws(()=>checkPair(parent,{...small,peakFootprint:limits.footprint}),/memory limit/);
  assert.throws(()=>checkPair(parent,{...small,rss:parent.rss}),/memory limit/);
  assert.throws(()=>checkPair({rss:1},{...small,rss:limits.rss}),/memory limit/);
});
