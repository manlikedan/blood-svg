import test from 'node:test';
import assert from 'node:assert/strict';
import {verifier,equivalent} from '../bench/equivalent.mjs';
import {selectChecked} from '../bench/automatic.mjs';

const path=(d,attrs='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path '+attrs+'d="'+d+'"/></svg>';
const inspect=(a,b)=>verifier(path(a)).inspect(path(b));

test('a billionth is significant even when binary32 rounds two operands together',()=>{
  assert.equal(inspect('M1 1L12.123456789 4','M1 1H1L12.123456789 4'),'arithmetic');
  assert.equal(inspect('M1 1L12.123456789 4','M1 1L12.123456788 4'),false);
  assert.equal(inspect('M1 1L12.1234567890 4','M1 1L12.123456789 4'),false);
  assert.equal(inspect('M1 1L-0 1','M1 1V1'),false);
  const tooFar='M1 1'+'h99999'.repeat(11);
  assert.equal(inspect(tooFar,tooFar),false);
  assert.equal(inspect('M1 1Q2 2 3 3T4 4T5 5','M1 1Q2 2 3 3 4 4 4 4 4 4 5 5'),'proof');
  assert.equal(inspect('M1 1Q2 2 3 3T4 4T5 5','M1 1Q2 2 3 3 4 4 4 4 4 4.000000001 5 5'),false);
});
test('only a filled closing line can disappear, with the right relative pen',()=>{
  const a='M1 1H12V12L1 1zm2 2h2v2',b='M1 1H12V12zM3 3h2v2';
  assert.equal(inspect(a,b),'arithmetic');
  assert.equal(inspect(a,b.replace('M3 3','m3 3')),false);
  const attrs='stroke="#000" ';
  assert(!equivalent(path(a,attrs),path(b,attrs)));
  assert(!inspect('M1 1H12V12L1 1h1','M1 1H12V12h1'));
});
test('different evaluation and post-arc dependence require independent renderer evidence',()=>{
  assert.equal(inspect('M.1 .2l.2 .1','M.1 .2L.3 .3'),'split');
  assert.equal(inspect('M.1 1h.6','M.1 1H.7'),'tree');
  assert.equal(inspect('M2 3A2 1 0 014 6h2','M2 3A2 1 0 014 6H6'),'split');
  assert(!equivalent(path('M.1 1h.6'),path('M.1 1H.7')));
  assert(!inspect('M2 3A2 1 0 014 6h2','M2 3A2 1 0 004 6H6'));
});
test('binary64 drift retains the whole librsvg ladder and requires a matching resvg tree',()=>{
  const a=path('M.1 .2l.2 .1H18V18Z','       '),b=path('M.1 .2L.3 .3H18V18Z');
  const events=[];
  const r=selectChecked(a,{precise:b},{geometry:true,trace:(k,v)=>events.push({k,...v})});
  assert(r.exact && r.proof);
  assert(events.some(e=>e.k==='geometry-proof' && e.arithmetic && e.method==='static-v5'));
  const compared=events.filter(e=>e.k==='compare');
  assert.deepEqual(compared.filter(e=>e.renderer==='librsvg').map(e=>e.side),r.sizes);
  assert.equal(compared.filter(e=>e.renderer==='resvg').length,1);
  const replay=selectChecked(a,{precise:b},{geometry:false});
  assert(replay.exact && replay.svg===b && !replay.proof);
});
test('Precise may never accept a visual-only result, even with a shared candidate',()=>{
  const a=path('M1 1H18V18Z','fill="#111111"   '),b=a.replace('111111','121111').replace('   ',' ');
  const r=selectChecked(a,{precise:b,balanced:b},{geometry:true});
  assert.equal(r.key,'balanced');
  assert.equal(r.candidates[0].status,'failed');
  assert.equal(r.exact,false);
  assert(!r.proof);
});
