import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import koffi from 'koffi';
import {nativeCandidates} from '../bench/native.mjs';

const ext=process.platform==='darwin'?'dylib':'so';
const lib=koffi.load(fileURLToPath(new URL('../bin/libsvgopt.'+ext,import.meta.url)));
const signature='(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)';
const complete=lib.func('uint64_t svgopt_lean'+signature);
const finish=lib.func('uint64_t svgopt_finish_lean'+signature);
function run(fn,svg){
  const input=Buffer.from(svg);
  const result=Buffer.alloc(input.length);
  const n=Number(fn(input,input.length,result,result.length));
  assert(n>0 && n<=input.length);
  return result.toString('utf8',0,n);
}
const svg=(body,attrs='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"'+attrs+'>'+body+'</svg>';
const paths='<path fill="#123" d="M20 20L1 1H20Z"/><path fill="#456" d="M2 2h3v3Z"/>';
const cases=[
  svg(paths,' stroke="#111"'),
  svg(paths,' stroke-width="2"'),
  svg(paths.replace('#123','url(#a)')),
  svg('<style>.a{fill:red}</style>'+paths),
  svg('<title>Grüße</title>'+paths,' stroke="none"'),
  svg('<path stroke-width="2" stroke-linecap="round" fill="none" d="M1 1h2v3Z"/>'+
      '<path stroke-width="2" stroke-linecap="round" fill="#abc" d="M3 3h4v3Z"/>',' stroke="#111"'),
];
test('reusing Outline gives the same Lean string, ordering and byte traces',()=>{
  for(const source of cases){
    const events=[];
    const candidates=nativeCandidates(source,(event,data)=>events.push({event,...data}));
    const expected=run(complete,source);
    assert.equal(typeof candidates.outline,'string');
    assert.equal(candidates.lean,expected);
    assert.equal(run(finish,candidates.outline),expected);
    assert.deepEqual(Object.keys(candidates).slice(-2),['outline','lean']);
    assert.deepEqual(events.filter(t=>t.key==='lean'),[
      {event:'optimise-start',key:'lean'},
      {event:'optimise-end',key:'lean',bytes:Buffer.byteLength(expected)}
    ]);
  }
});
test('retain full Lean geometry processing when the document may be rewritten',()=>{
  for(const source of [svg(paths),svg(paths,' style="flex:none"'),
      svg(paths,' style="enable-background:new 0 0 24 24"'),svg(paths,' stroke="none" style="flex:none"')]){
    assert.equal(nativeCandidates(source).lean,run(complete,source));
  }
});
