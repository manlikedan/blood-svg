import test from 'node:test';
import assert from 'node:assert/strict';
import {selectChecked} from '../bench/automatic.mjs';

const svg=d=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
test('arc rotations and arithmetic drift always require full rendering',()=>{
  for(const [before,after] of [
    ['M 20 20 L 1 1 A 10 9 0 0 1 20 1 Z','M1 1A10 9 0 0 1 20 1V20'],
    ['M 20 20 L .1 1 h .6 V2 Z','M.1 1H.7V2L20 20'],
    ['M 20 20 L .1 .2 l .2 .1 V2 Z','M.1 .2L.3 .3V2L20 20']
  ]){
    const checks=[];
    const picked=selectChecked(svg(before),{lean:svg(after)},{geometry:true,
      trace:(e,d)=>{if(e==='compare')checks.push([d.renderer,d.side])}});
    const full=selectChecked(svg(before),{lean:svg(after)},{geometry:false});
    assert.equal(picked.svg,full.svg);
    assert.equal(picked.exact,full.exact);
    assert(!picked.proof);
    if(picked.exact)assert.equal(checks.length,8);
  }
});
