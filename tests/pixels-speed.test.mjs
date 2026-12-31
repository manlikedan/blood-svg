import test from 'node:test';
import assert from 'node:assert/strict';
import {pixelVerdict} from '../bench/native.mjs';
import {raster,VISUAL_LIMITS} from '../bench/large-render.mjs';

// Compare against the independent per-pixel implementation. Subarrays
// deliberately begin at different offsets and end before the backing store.
function check(width,height,edits,peak=32,expected){
  const n=width*height*4;
  const a=Buffer.alloc(n+9,80).subarray(1,1+n);
  const b=Buffer.alloc(n+9,80).subarray(3,3+n);
  for(let i=3;i<n;i+=4)a[i]=b[i]=180;
  for(const [x,y,channel,delta] of edits)b[(y*width+x)*4+channel]+=delta;
  const {changedPixels,visual:v}=raster.compareImages({width,height,data:a},{width,height,data:b});
  const ref=!changedPixels?2:Number(v.rms<=VISUAL_LIMITS.rms &&
    v.localRms<=VISUAL_LIMITS.localRms && v.hotFraction<=VISUAL_LIMITS.hotFraction &&
    v.peak<=peak);
  if(expected!==undefined)assert.equal(ref,expected);
  assert.equal(pixelVerdict(a,b,width,peak),ref,JSON.stringify({width,height,peak,edits}));
}

test('unchanged bands, final partial bands and unaligned RGBA tails',()=>{
  check(257,257,[],32,2);
  check(257,257,[],0,2);
  check(257,257,[[256,256,3,1]],0,0);
  check(257,257,[[256,256,3,6]],32,1);
  check(257,257,[[256,256,3,7]],32,0);
  for(const width of [1,7,8,9,15,16,17,33,129,513]){
    for(const row of [0,7,8,15,16,127,128,129]){
      check(width,130,[[width-1,row,0,1],[width-1,row,3,-1]],32,1);
    }
  }
});

test('separated changes share global limits and retain their own clipped tile areas',()=>{
  // 800 pixels allow two hot pixels. The third is several bands away.
  const hot=[[0,0,0,13],[4,33,1,13]];
  check(8,100,hot,13,1);
  check(8,100,[...hot,[0,96,2,13]],13,0);
  // 256 pixels allow four errors of 12 exactly at RMS 1.5.
  const rms=[[1,0,0,12],[2,8,1,12],[3,16,2,12],[4,24,3,12]];
  check(8,32,rms,12,1);
  check(8,32,[...rms,[5,31,0,-1]],12,0);
  // A channel and alpha change in opposite directions on white.
  check(129,128,[[96,87,2,-8],[96,87,3,5]],12,0);
  check(129,128,[[96,87,2,-8],[96,87,3,5]],13,1);
  // One 48-level change reaches the 8×8 tile threshold exactly.
  check(128,128,[[127,127,1,48]],48,1);
  check(128,128,[[127,127,1,48],[120,120,0,1]],48,0);
});
