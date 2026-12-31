import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePixels, selectLosslessOutput} from './public/compare-pixels.js';

test('exact RGBA snapshots match and distinguish transparent pixels',()=>{
  const a=Uint8ClampedArray.of(100,100,100,255,0,0,0,0);
  assert.deepEqual(comparePixels(a,a),{changed:0,maxDelta:0,visibleOriginal:1,visibleOptimised:1});
  const blank=new Uint8ClampedArray(8);
  assert.deepEqual(comparePixels(blank,blank),{changed:0,maxDelta:0,visibleOriginal:0,visibleOptimised:0});
});
test('changed RGB and alpha are counted once per pixel and map is highlighted',()=>{
  const a=Uint8ClampedArray.of(10,30,50,255,0,0,0,0,100,100,100,255);
  const b=Uint8ClampedArray.of(19,30,50,255,0,0,0,12,100,100,100,255);
  const map=new Uint8ClampedArray(a.length);
  assert.deepEqual(comparePixels(a,b,map),{changed:2,maxDelta:12,visibleOriginal:2,visibleOptimised:3});
  assert.deepEqual([...map.slice(0,8)],[255,0,110,255,255,0,110,255]);
  assert.deepEqual([...map.slice(8)],[100,100,100,77]);
});
test('comparison rejects invalid sizes, aliased output and unbounded snapshots',()=>{
  const a=Uint8ClampedArray.of(0,0,0,0);
  assert.throws(()=>comparePixels(a,new Uint8ClampedArray(8)));
  assert.throws(()=>comparePixels(a,a,a));
  assert.throws(()=>comparePixels(new Uint8ClampedArray(3),new Uint8ClampedArray(3)));
  assert.throws(()=>comparePixels(new Uint8ClampedArray(4*1024*1024+4),new Uint8ClampedArray(4*1024*1024+4)));
});

test('strict browser Lossless releases only a verified candidate; otherwise keeps every original byte', async () => {
  const source = new Blob(['<svg><!-- original --></svg>']);
  const candidate = new Blob(['<svg/>']);
  const exact = selectLosslessOutput(source,candidate,{kind:'exact'});
  assert.equal(exact.blob,candidate);
  assert.equal(exact.retainedReason,null);
  for (const verdict of [
    {kind:'changed',detail:'Pixels changed.'},
    {kind:'inconclusive',detail:'Unstable readback.'},
    {kind:'unavailable',detail:'Preview unavailable.'},
    undefined
  ]) {
    const selected = selectLosslessOutput(source,candidate,verdict);
    assert.deepEqual(new Uint8Array(await selected.blob.arrayBuffer()),new Uint8Array(await source.arrayBuffer()));
    assert.match(selected.retainedReason,/not accepted/);
  }
});
