import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {verifier} from '../bench/equivalent.mjs';
import {sameFillScene} from '../bench/auto-render.mjs';
import {selectChecked} from '../bench/automatic.mjs';

const svg=(d,attrs='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path '+attrs+'d="'+d+'"/></svg>';
const tree=d=>svg(d,'stroke="none" fill="#fff" ');
const arc='M 20 20 L 1 1 A 10 9 0 0 1 20 1 Z';
const cut='M1 1A10 9 0 0 1 20 1V20';

test('assisted contours retain arc radii, flags, sweep, direction and relative pen',()=>{
  const v=verifier(svg(arc));
  assert.equal(v.inspect(svg(cut),true),false);
  assert.equal(v.assisted(svg(cut)),'scene');
  for(const d of [cut.replace('10 9','10 8.999999999'),cut.replace('0 1 20','1 1 20'),
    cut.replace('0 1 20','0 0 20'),cut.replace('V20','V19.999999999'),cut+'m2 3h4']){
    assert.equal(v.assisted(svg(d)),false,d);
  }
  assert.equal(v.assisted(svg(cut,'stroke="red" ')),false);
  assert.equal(v.assisted(svg(cut,'transform="scale(1)" ')),false);
  assert.equal(v.assisted(svg(cut,'fill="#000001" ')),false);
  assert.equal(verifier(svg(arc+'m-3 -2h2v3')).assisted(svg(cut+'m2 3h2v3')),false);
  assert.equal(verifier(svg(arc+'m-3 -2h2v3')).assisted(svg(cut+'M17 18h2v3')),'scene');
});

test('renderer scene rotation compares exact directed tokens, no omitted controls or reordered subpaths',()=>{
  const a=tree('M 20 20 L 1 1 C 2 3 4 5 6 7 L 1 1 Q 8 9 20 1 Z M 2 3 L 4 5 Z');
  const b=tree('M 1 1 Q 8 9 20 1 L 20 20 L 1 1 C 2 3 4 5 6 7 M 2 3 L 4 5 Z');
  assert(sameFillScene(a,b) && sameFillScene(b,a));
  for(const c of [b.replace('4 5 6','4 5.000000001 6'),b.replace('Q 8 9','Q 9 8'),
    b.replace('Q 8','Q e'),b.replace('#fff','#ffe'),b.replace('L 20 20','Z L 20 20'),
    b.replace('M 2 3 L 4 5 Z','M 4 5 L 8 9'),b.replace(' L 1 1 C',' C')]){
    assert(!sameFillScene(a,c));
  }
  assert(!sameFillScene(tree('M 1 1 L 2 2 L 4 1'),tree('M 1 1 L 4 1 L 2 2')));
  assert(!sameFillScene(a.replace('none','red'),b.replace('none','red')));
});

test('binary64 comparison cannot certify arcs, stroke changes or differing reflected controls',()=>{
  const v=verifier(svg('M20 20L.1 1h.6V2Z'));
  assert.equal(v.assisted(svg('M.1 1H.7V2L20 20')),'scene');
  assert.equal(verifier(svg('M.1 1h.6V2')).assisted(svg('M.1 1H.7V2')),'double');
  assert.equal(verifier(svg('M.1 .2l.6 .1H18V18Z')).assisted(svg('M.7 .3H18V18L.1 .2')),false);
  assert.equal(verifier(svg('M.1 .2l.2 .1')).assisted(svg('M.1 .2L.3 .3')),'scene');
  assert.equal(verifier(svg('M2 3A2 1 0 014 6h2')).assisted(svg('M2 3A2 1 0 014 6H6')),'scene');
  assert(!verifier(svg('M1 2Q2 3 4 5T7 8')).assisted(svg('M1 2Q2 3 4 5 6 7.000001 7 8')));
  assert(!verifier(svg(arc,'stroke="black" ')).assisted(svg(cut,'stroke="black" ')));
});

test('Fast Auto always checks base pixels and the unproved renderer, full checks force both ladders',async()=>{
  for(const [before,after] of [[arc,cut],['M 20 20 L .1 1 h .6 V2 Z','M.1 1H.7V2L20 20']]){
    const src=svg(before),out={lean:svg(after)},log=[];
    const fast=selectChecked(src,out,{geometry:true,fast:true,trace:(k,d)=>log.push({k,...d})});
    await tick();global.gc?.();await tick();
    const full=selectChecked(src,out,{geometry:false});
    await tick();global.gc?.();await tick();
    assert.equal(fast.svg,full.svg);
    assert.equal(fast.exact,full.exact);
    if(fast.proof){
      const route=log.find(e=>e.k==='geometry-proof').route;
      assert(['resvg','cairo'].includes(route));
      if(before===arc)assert.equal(route,'resvg');
      for(const renderer of ['resvg','librsvg']){
        const sides=log.filter(e=>e.k==='compare'&&e.renderer===renderer).map(e=>e.side);
        assert.deepEqual(sides,(renderer==='resvg')===(route==='resvg')?[128]:fast.sizes);
      }
    }
  }
});
