import test from 'node:test';
import assert from 'node:assert/strict';
import {compareSet} from '../bench/large-render.mjs';

const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"><rect width="1" height="1" fill="#ffdd77"/></svg>';

test('large benchmark detects a one-step channel change at both resolutions',()=>{
  const {results}=compareSet(svg,{identical:svg,mutated:svg.replace('dd77','dd76')},64);
  assert(results.identical.ok);
  assert(!results.mutated.ok);
  for(const engine of ['resvg','librsvg']){
    for(const scale of [1,2]){
      const check=results.mutated.checks[engine+'-'+scale+'x'];
      assert.deepEqual(check.referenceDimensions,[64*scale,32*scale]);
      assert.equal(check.maxDelta,1);
      assert.equal(check.changedPixels,32*32*scale*scale);
    }
  }
});

test('equal-looking results with changed intrinsic dimensions fail',()=>{
  const input=svg.replace('viewBox','width="16" height="8" viewBox');
  const doubled=input.replace('width="16" height="8"','width="32" height="16"');
  const {results}=compareSet(input,{doubled,broken:'<svg>'},32);
  assert(!results.broken.ok);
  assert(!results.doubled.ok);
  for(const key of ['resvg','librsvg']){
    assert.equal(results.doubled.checks[key+'-intrinsic'].changedPixels,1);
    assert.equal(results.doubled.checks[key+'-1x'].changedPixels,0);
  }
});
test('a transparent reference cannot earn an exact score',()=>{
  const empty=svg.replace('#ffdd77','none');
  assert.throws(()=>compareSet(empty,{same:empty},64),/blank/i);
});
