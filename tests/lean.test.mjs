import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeCandidates} from '../bench/native.mjs';
import {selectChecked} from '../bench/automatic.mjs';
import {verifier} from '../bench/equivalent.mjs';

const svg=(d,attr='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path '+attr+'d="'+d+'"/></svg>';
test('a different initial vertex keeps orientation, polygon order and the actual next pen',()=>{
  const a=svg('M20 20L1 1H20Zm-18 -5h5v5Z');
  const b=svg('M1 1H20V20M2 15h5v5');
  assert.equal(verifier(a).inspect(b,true),'arithmetic');
  const r=selectChecked(a,{lean:b},{geometry:true});
  assert(r.proof && r.exact);
  const draws=[];
  const full=selectChecked(a,{lean:b},{geometry:false,trace:(k,d)=>{if(k==='compare')draws.push(d)}});
  assert(full.exact && !full.proof);
  assert.equal(draws.length,8);
  for(const other of ['M1 1L20 20V1M2 15h5v5','M1 1H20V20m2 15h5v5','M2 15h5v5M1 1H20V20'])
    assert(!verifier(a).inspect(svg(other),true));
});
test('no cyclic fill shortcut for stroked contours',()=>{
  const stroke='stroke="red" ';
  assert(!verifier(svg('M20 20L1 1H20Z',stroke)).inspect(svg('M1 1H20V20',stroke),true));
});
test('a visual-only duplicate cannot be selected as Lean',()=>{
  const a=svg('M1 1H20V20Z','fill="#111111"   '),b=a.replace('111111','121111').replace('   ',' ');
  const r=selectChecked(a,{lean:b,balanced:b},{geometry:true});
  assert.equal(r.key,'balanced');
  assert.equal(r.candidates[0].status,'failed');
  assert.equal(r.exact,false);
  assert.equal(selectChecked(a,{lean:b},{geometry:true}).key,'original');
});
test('a closed fill keeps its accessible name and exact pixels',()=>{
  const a=svg('M 20 20 L 1 1 H 20 Z').replace('<path','<title>Triangle</title><path');
  const {lean}=nativeCandidates(a);
  assert(lean.includes('<title>Triangle</title>'));
  assert(lean.length<a.length);
  assert(selectChecked(a,{lean},{geometry:false}).exact);
});
test('inherited joins retain their own miter limit and restore default caps',()=>{
  const a='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000">'+
    '<g stroke-linejoin="round" stroke-miterlimit="10" stroke-linecap="round"><path d="M1 3h6v4"/></g>'+
    '<g stroke-linejoin="miter" stroke-miterlimit="8"><path d="M3 18l5-6-3 6"/></g>'+
    '<path stroke-linecap="round" d="M12 12h6v4"/></svg>';
  const {lean}=nativeCandidates(a);
  assert(!lean.includes('stroke-miterlimit="10"'));
  assert(lean.includes('stroke-miterlimit="8"'));
  assert(selectChecked(a,{lean},{geometry:false}).exact);
});

test('a polygon converted to reused geometry cannot skip full Cairo checks',()=>{
  const points='46.5,56 36.5,44.8488 26.5,56 26.5,10.9583 46.5,10.9583';
  const head='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72">';
  const source=head+'<polygon fill="#ea5a47" points="'+points+'"/><polygon stroke="#000" stroke-width="2" fill="none" points="'+points+'"/></svg>';
  const lean=head+'<defs><path id="a" d="m46.5 56-10-11.1512L26.5 56V10.9583h20z"/></defs><use href="#a" fill="#ea5a47"/><use href="#a" stroke="#000" stroke-width="2" fill="none"/></svg>';
  assert(lean.length<source.length);
  for(const key of ['lean','outline']){
    const result=selectChecked(source,{[key]:lean},{geometry:true});
    const full=selectChecked(source,{[key]:lean},{geometry:false});
    assert(!result.proof);
    assert.equal(result.key,full.key);
    assert.equal(result.exact,full.exact);
  }
});
