import test from 'node:test';
import assert from 'node:assert/strict';
import {verifier} from '../bench/equivalent.mjs';

const svg=(d,attrs='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path '+attrs+'d="'+d+'"/></svg>';
const cycle=(a,b,attrs='')=>verifier(svg(a,attrs)).inspect(svg(b,attrs),true);

test('only Lean can rotate a directed fill containing exact curves or decimals',()=>{
  for(const [a,b] of [
    ['M20 20L1 1Q16 1 20 1Z','M1 1Q16 1 20 1V20'],
    ['M20 20L1.1 1H20Z','M1.1 1H20V20'],
    ['M20 20L1 1C3 4 5 6 7 8S12 16 20 1Z','M1 1c2 3 4 5 6 7C9 10 12 16 20 1V20'],
    ['M20 20L1 1S3 4 20 20Z','M1 1C1 1 3 4 20 20'],
    ['M20 20L1 1Q2 2 3 3T5 5 7 7Zm-18-5h5v5Z','M1 1Q2 2 3 3 4 4 5 5 6 6 7 7L20 20M2 15h5v5'],
    ['M20 20L1.123456789 1Q3.4 2 20 1Z','M1.123456789 1Q3.4 2 20 1V20']
  ]){
    const inspect=verifier(svg(a)).inspect;
    assert.equal(inspect(svg(b)),false,a);
    assert.equal(inspect(svg(b),true),'arithmetic',a);
    assert.equal(cycle(b,a),'arithmetic',b);
    assert.equal(inspect(svg(b)),false,'ordinary cache stays independent');
    assert.equal(cycle(a,b,'stroke="#000" '),false);
  }
});

test('a repeated vertex uses the full directed run without sorting subpaths or reversing winding',()=>{
  const a='M20 20L1 1C2 3 4 5 6 7L1 1Q2 4 9 10Z';
  const b='M1 1Q2 4 9 10L20 20 1 1C2 3 4 5 6 7';
  assert.equal(cycle(a,b),'arithmetic');
  assert.equal(cycle(a,b.replace('4 5','4 6')),false);
  assert.equal(cycle(a+'M2 2h5v5','M2 2h5v5'+b),false);
  assert.equal(cycle('M20 20L1 1Q16 1 20 1Z','M1 1L20 20V1Q16 1 1 1'),false);
});

test('a cyclic proof requires every decimal, binary32 and binary64 coordinate',()=>{
  assert.equal(cycle('M20 20L.1 1h.6V2Z','M.1 1H.7V2L20 20'),false);
  assert.equal(cycle('M20 20L.1 .2l.2 .1V2Z','M.1 .2L.3 .3V2L20 20'),false);
  assert.equal(cycle('M20 20L1 1Q2 2 3 3T5 5Z','M1 1Q2 2 3 3 4 4.000000001 5 5L20 20'),false);
  assert.equal(cycle('M20 20L1 1S3 4 20 20Z','M1 1C2 1 3 4 20 20'),false);
  assert.equal(cycle('M20 20L1 1Q16 1 20 1Zm-18-5h5v5','M1 1Q16 1 20 1V20m2 15h5v5'),false);
  assert.equal(verifier(svg('M.1 1h.6')).inspect(svg('M.1 1H.7')),'tree');
  assert.equal(verifier(svg('M.1 .2l.2 .1')).inspect(svg('M.1 .2L.3 .3')),'split');
});

test('arcs, unknown grammar and unsupported close resets fall back to raster checks',()=>{
  for(const command of ['A4 5 0 0 1 20 1','R3 4 20 1','ZL20 1','Q1.1234567890 1 20 1']){
    assert.equal(cycle('M20 20L1 1'+command+'Z','M1 1'+command+'V20'),false);
  }
});
