import test from 'node:test';
import assert from 'node:assert/strict';
import {selectChecked,automatic} from '../bench/automatic.mjs';

const source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs>'+
  '<linearGradient id="myGradient" gradientTransform="translate(0, 0)" spreadMethod="pad" x1="0%" x2="100%">'+
  '<stop offset="0" stop-color="#ff0000"/><stop offset="100%" stop-color="#0000ff"/></linearGradient></defs>'+
  '<g fill="url(#myGradient)" transform="matrix(1, 0, 0, 1, 2, 1)" opacity="0.8">'+
  '<path d="M1 1 L20 1 L20 20 Z"/><circle cx="8" cy="8" r="4"/></g></svg>';
const candidate='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs>'+
  '<linearGradient id="a"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs>'+
  '<g transform="translate(2 1)" opacity=".8"><path fill="url(#a)" d="M1 1H20V20Z"/>'+
  '<circle fill="url(#a)" cx="8" cy="8" r="4"/></g></svg>';
test('group transform and gradient shortcut agrees with both renderers at every size',()=>{
  const events=[];
  const r=selectChecked(source,{logo:candidate},{geometry:true,trace:(k,v)=>events.push({k,...v})});
  assert.equal(r.key,'logo');
  assert(r.proof && r.exact);
  assert.equal(events.filter(x=>x.k==='render-end').length,4);
  const event=events.find(x=>x.k==='geometry-proof');
  assert.deepEqual(event.features,['group','transform','gradient']);
  assert.equal(event.method,'static-v5');
  const replay=selectChecked(source,{logo:candidate},{geometry:false});
  assert(replay.exact && !replay.proof);
  assert.equal(replay.svg,r.svg);
});
test('wrong gradient, opacity or transform must not receive a proof',()=>{
  for(const v of [candidate.replace('#00f','#f00'),candidate.replace('translate(2 1)','translate(2 3)'),
    candidate.replace('opacity=".8"','opacity=".7"'),candidate.replace('url(#a)','url(#b)')]){
    const r=selectChecked(source,{logo:v},{geometry:true});
    assert.equal(r.key,'original');
    assert(!r.proof);
  }
});
test('native selection and review have the same quality result',()=>{
  const a=automatic(source);
  const full=automatic(source,{review:true});
  assert(a.svg.length<source.length && a.exact && full.exact && !full.proof);
  assert.equal(a.svg,full.svg);
});
