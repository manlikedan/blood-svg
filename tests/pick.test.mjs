import assert from 'node:assert/strict';
import test from 'node:test';
import {nativePlan,nativeCandidates} from '../bench/native.mjs';
import {fastAutomatic,selectChecked} from '../bench/automatic.mjs';
import {setImmediate as tick} from 'node:timers/promises';
const svg=(content,attrs='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"'+attrs+'>'+content+'</svg>';
const a='<path d="M 2.123 2 Q 8 10 20 10 T 22 20 Z"/>';
const b='<path d="M2 2H20V22Z" stroke-width="1" stroke="#f00"/>';
const cases=[svg(a),svg(b+a),svg(a+a),svg('<title>Été 雪</title>'+a),
  svg('<g transform="translate(0 0)">'+a+b+'</g>'),svg('<style>.p{fill:#fff}</style>'+a),
  svg(a,' style="flex:none"'),svg(a,' style="enable-background:new 0 0 24 24"'),
  svg(a,' shape-rendering="geometricPrecision"'),svg('<path d="M2 2A3 5 0 0118 8Z"/>')];
test('one native packet retains all mode payloads, byte lengths, ties and aliases',()=>{
  for(const source of cases){
    const outputs=nativeCandidates(source),plan=nativePlan(source);
    const values=Object.values(outputs),bytes=values.map(v=>Buffer.byteLength(v));
    assert.deepEqual(plan.modes,Object.keys(outputs));
    assert.deepEqual(plan.bytes,bytes);
    assert.deepEqual(plan.aliases,values.map(v=>values.indexOf(v)));
    assert.deepEqual(plan.rank,values.map((_,i)=>i).sort((a,b)=>bytes[a]-bytes[b]));
    assert.deepEqual(plan.modes.map((_,i)=>plan.svg(i)),values);
  }
});
test('ranked selection preserves verdicts for duplicate, invalid and below-minimum proposals',async()=>{
  for(const options of [{},{minSaving:1e6},{validate(){throw Error('invalid')}},{review:true,geometry:false}]){
    const src=cases[0];
    const expected=selectChecked(src,nativeCandidates(src),{geometry:true,fast:true,...options});
    await tick();global.gc?.();await tick();
    assert.deepEqual(fastAutomatic(src,options),expected);
    await tick();global.gc?.();await tick();
  }
});
test('large inputs retain the scalar route, broken sources and journal errors fail closed',()=>{
  assert.equal(nativePlan('é'.repeat(262145)),null);
  assert.throws(()=>nativePlan('broken'),/Invalid native/);
  assert.throws(()=>fastAutomatic(cases[0],{trace(e){if(e==='plan-end')throw Error('journal')}}),/journal/);
});
