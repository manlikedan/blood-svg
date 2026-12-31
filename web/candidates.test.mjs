import test from 'node:test';
import assert from 'node:assert/strict';
import {selectCandidate} from './public/select-candidate.js';
import {validateStaticSvg,MAX_WEB_BYTES} from '../lib/static-svg.mjs';

const bytes = text=>Buffer.from(text);
const source = bytes('<svg xmlns="http://www.w3.org/2000/svg"><!-- synthetic content --><rect width="5" height="5"/></svg>');
const valid = tag=>bytes('<svg xmlns="http://www.w3.org/2000/svg">'+tag+'</svg>');
const validate = output=>validateStaticSvg(output,{maxBytes:MAX_WEB_BYTES});

test('Aggressive compares the three strategies and picks the shortest valid raw result', async()=>{
  const outputs={
    lossless:valid('<rect width="5" height="5"/>'),
    balanced:valid('<rect width="5" height="5"/>'),
    aggressive:valid('<path d="M0 0h5v5H0z"/>')
  };
  const calls=[];
  const result=await selectCandidate(source,'aggressive',async (_,mode)=>{calls.push(mode);return outputs[mode]},validate);
  assert.deepEqual(calls,['lossless','balanced','aggressive']);
  assert.equal(result.bytes.length,Math.min(...Object.values(outputs).map(x=>x.length)));
  assert.equal(result.strategy,'aggressive');
  assert.ok(result.bytes.length<=outputs.balanced.length);
});

test('ties prefer the conservative strategy and a larger Aggressive candidate cannot win', async()=>{
  const small=valid('<rect width="5" height="5"/>');
  const big=valid('<rect width="5" height="5" fill="red"/>');
  const result=await selectCandidate(source,'aggressive',async (_,mode)=>mode==='aggressive'?big:small,validate);
  assert.equal(result.strategy,'lossless');
  assert.deepEqual(result.bytes,small);
});

test('invalid, oversized and failed candidates cannot win', async()=>{
  const winner=valid('<rect width="5" height="5"/>');
  const unsafe=valid('<script/>');
  const result=await selectCandidate(source,'aggressive',async (_,mode)=>{
    if(mode==='lossless')return unsafe;
    if(mode==='balanced')return winner;
    return Buffer.concat([source,Buffer.from(' ')]);
  },validate);
  assert.equal(result.strategy,'balanced');
  assert.deepEqual(result.bytes,winner);
  await assert.rejects(selectCandidate(source,'aggressive',async ()=>{throw Error('failed')},validate),/No valid SVG/);
  await assert.rejects(selectCandidate(source,'balanced',async ()=>unsafe,validate));
});

test('non-aggressive modes run only the selected strategy; abort stops the tournament',async()=>{
  const calls=[];
  await selectCandidate(source,'balanced',async (_,mode)=>{calls.push(mode);return source},validate);
  assert.deepEqual(calls,['balanced']);
  const controller=new AbortController();
  await assert.rejects(selectCandidate(source,'aggressive',async ()=>{
    controller.abort();
    return source;
  },validate,controller.signal), {name:'AbortError'});
});
