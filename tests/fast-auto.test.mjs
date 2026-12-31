import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate as tick} from 'node:timers/promises';
import {automatic,fastAutomatic,selectChecked} from '../bench/automatic.mjs';
const drawing=(d,attr='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"'+attr+'><path d="'+d+'"/></svg>';
const a=drawing('M 2 2 L 22 2 L 22 22 L 2 22 Z');
const b=drawing('M2 2H22V22H2Z');
async function run(source,candidate,extra={}){
  const events=[];
  const r=selectChecked(source,{lean:candidate},{geometry:true,fast:true,...extra,trace:(k,d)=>events.push({k,...d})});
  await tick();global.gc?.();await tick();
  const full=selectChecked(source,{lean:candidate},{...extra,geometry:false});
  await tick();global.gc?.();await tick();
  assert.equal(r.svg,full.svg);
  assert.equal(r.exact,full.exact);
  return {r,events,proof:events.find(e=>e.k==='geometry-proof'),renders:events.filter(e=>e.k==='render-start')};
}
test('Fast Auto accepts a proved visible fill without a raster',async()=>{
  for(const maxSide of [128,256]){
    const t=await run(a,b,{maxSide});
    assert.equal(t.renders.length,0);
    assert.equal(t.proof.route,'static');
    assert.equal(t.r.exact,true);
    const curve=await run(drawing('M 2 2 C 22 2 22 22 2 22 Z'),drawing('M2 2C22 2 22 22 2 22Z'),{maxSide});
    assert.equal(curve.proof.route,'static');
  }
});
test('regular Auto and full review retain their own independent checks',async()=>{
  const art=a.replace('<path','<path id="removed"');
  const fast=fastAutomatic(art), normal=automatic(art);
  assert.equal(fast.svg,normal.svg);
  assert.equal(fast.exact,normal.exact);
  for(const opt of [{review:true},{geometry:false}]){
    const {r,renders}=await run(a,b,opt);
    assert.equal(renders.length,16);
    assert(!r.proof);
  }
  const ordinary=await run(a,b,{fast:false});
  assert.equal(ordinary.renders.length,4);
  assert.equal(ordinary.proof.method,'static-v5');
});
test('offscreen, cancelled, collinear and zero-opacity drawings cannot bypass blank checks',async()=>{
  for(const [d,attr] of [
    ['M50 50H70V70H50Z',''],['M2 2H22V22H2ZM2 2V22H22V2Z',''],
    ['M1 1L10 10L20 20Z',''],['M2 2H22V22H2Z',' opacity="0"']]){
    const t=await run(drawing(d+'    ',attr),drawing(d,attr));
    assert.equal(t.r.key,'original');
    assert(t.renders.length>0);
  }
});
test('non-equivalent geometry, colour or subpath direction never gets a static proof',async()=>{
  for(const candidate of [drawing('M2 2H20V22H2Z'),drawing('M2 2V22H22V2Z'),b.replace('<path','<path fill="#fff"')]){
    const t=await run(a.replace('<path','<path id="long-unused-attribute"'),candidate);
    assert(!t.proof);
    assert(t.renders.length);
  }
});
test('ordered arc and group proofs require resvg evidence and all Cairo sizes',async()=>{
  const doc='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="#abc"><path d="M2 2H22V22H2Z"/></g></svg>';
  for(const svg of [doc,drawing('M2 2A8 8 0 0 1 18 2V20H2Z')]){
    const t=await run(svg.replace('<path','<path    '),svg);
    assert.equal(t.proof.route,'resvg');
    assert.deepEqual(t.renders.filter(e=>e.key==='lean').map(e=>[e.renderer,e.side]),
      [['resvg',128],['librsvg',128],['librsvg',256],['librsvg',512],['librsvg',1024]]);
  }
});
test('invalid validation and journal failures cannot be bypassed by a proof',async()=>{
  const denied=selectChecked(a,{lean:b},{fast:true,geometry:true,validate(){throw Error('blocked')}});
  assert.equal(denied.key,'original');
  assert.throws(()=>selectChecked(a,{lean:b},{fast:true,geometry:true,trace(e){if(e==='geometry-proof')throw Error('log')}}),/log/);
});
