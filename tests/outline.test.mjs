import test from 'node:test';
import assert from 'node:assert/strict';
import {fillTree} from '../bench/auto-render.mjs';
import {selectChecked} from '../bench/automatic.mjs';
import {nativeCandidates} from '../bench/native.mjs';

const svg=(d,attr='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path '+attr+'d="'+d+'"/></svg>';
const tree=(d,attr='none')=>fillTree(svg(d,'stroke="'+attr+'" '));
test('only the final closing line on a fill may become implicit',()=>{
  const a='M 1 1 L 10 1 L 10 10',b=' M 12 1 L 13 2 L 14 1';
  assert.equal(tree(a+' L 1 1 Z'+b+' Z'),tree(a+b));
  assert.notEqual(tree(a+' Z'+b,'#000000'),tree(a+b,'#000000'));
  assert.notEqual(tree(a+' L 1.000001 1 Z'),tree(a));
  assert.notEqual(tree(a+' Z L 3 2'),tree(a+' L 3 2'));
  assert.notEqual(tree(a+' C 5 5 4 3 1 1 Z'),tree(a));
  assert.notEqual(tree(a+' L 1 1 L 2 3'),tree(a+' L 2 3'));
  assert.notEqual(tree(a+' Z'+b),tree(b.trim()+' Z '+a));
});
test('a closed filled contour can use the parsed-tree check only after exact arithmetic',()=>{
  const input=svg('M.1 .2l.2 .1H18V18Z','      '),candidate=svg('M.1 .2L.3 .3H18V18');
  const events=[];
  const result=selectChecked(input,{outline:candidate},{geometry:true,trace:(k,v)=>events.push({k,...v})});
  assert(result.exact && result.proof);
  assert(events.some(e=>e.k==='geometry-proof' && e.closure && e.arithmetic && e.method==='static-v5'));
  assert.deepEqual(events.filter(e=>e.k==='compare' && e.renderer==='librsvg').map(e=>e.side),result.sizes);
  const full=selectChecked(input,{outline:candidate},{geometry:false});
  assert(full.exact && !full.proof);
  for(const d of ['M.1 .2L.300000001 .3H18V18','M.1 .2L.3 .3H17V18']){
    const r=selectChecked(input.replace('<path','          <path'),{outline:svg(d)},{geometry:true});
    assert(!r.proof);
  }
});
test('Outline rejects visual-only pixels and preserves shared candidate semantics',()=>{
  const a=svg('M1 1H20V20Z','fill="#111111"   '),b=a.replace('111111','121111').replace('   ',' ');
  const r=selectChecked(a,{outline:b,balanced:b},{geometry:true});
  assert.equal(r.key,'balanced');
  assert.equal(r.candidates[0].status,'failed');
  assert.equal(r.exact,false);
  assert.equal(selectChecked(a,{outline:b},{geometry:true}).key,'original');
});
test('a logo keeps its accessibility text and the recalculated pen after an implicit close',()=>{
  const input=svg('M1.00 1h10v10zm11 11h4v3z').replace('<svg ','<svg role="img" ').replace('<path','<title>Red &amp; blue</title><path');
  const {outline}=nativeCandidates(input);
  assert(outline.includes('role="img"'));
  assert(outline.includes('<title>Red &amp; blue</title>'));
  assert(outline.includes('m1 1h4v3'));
  assert(selectChecked(input,{outline},{geometry:false}).exact);
});

test('shared colour leaves the unpainted branch black in both renderers',()=>{
  const input='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30">'+
    '<path fill="#ab3" d="M0 0h10v10H0Z"/><circle cx="16" cy="4" r="2"/>'+
    '<path fill="#ab3" d="M3 14h6v6H3Z"/><path fill="#f90" d="M9 15h2v2H9Z"/>'+
    '<path fill="#ab3" d="M21 16h5v5H21Z"/></svg>';
  const {outline}=nativeCandidates(input);
  assert.match(outline,/<svg [^>]*fill="#ab3">/);
  assert.match(outline,/<circle [^>]*fill="#000"/);
  assert(selectChecked(input,{outline},{geometry:false}).exact);
});
