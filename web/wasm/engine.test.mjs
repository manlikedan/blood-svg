import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {prepareEngine, optimiseBytes, declaredMemoryMaximum, MAX_FILE_BYTES, MAX_MEMORY_BYTES} from './engine.mjs';
import {validateStaticSvg} from '../../lib/static-svg.mjs';
import {selectCandidate} from '../public/select-candidate.js';
import {createDemoSvg} from '../public/demo.js';

const binary = readFileSync('bin/blood-svg.wasm');
const module = await prepareEngine(binary);
const modes = ['lossless','balanced','aggressive'];
const sample = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><!-- synthetic --><rect width="8" height="8" /></svg>');
function native(input, mode) {
  return execFileSync('bin/blood-svg',['--mode', mode,'-'],{input,maxBuffer:MAX_FILE_BYTES,timeout:10000});
}

test('the freestanding engine has a real linear-memory maximum',async()=>{
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.equal(declaredMemoryMaximum(binary),MAX_MEMORY_BYTES);
  const unbounded = Uint8Array.of(0,97,115,109,1,0,0,0,5,3,1,0,1);
  await assert.rejects(prepareEngine(unbounded), /bounded/);
  const instance=await WebAssembly.instantiate(module,{});
  assert.throws(()=>instance.exports.memory.grow(MAX_MEMORY_BYTES/65536),RangeError);
});

test('WASM and native output identical bytes for a small static SVG in all modes',async()=>{
  for (const mode of modes) {
    const output=await optimiseBytes(module,sample,mode);
    assert.deepEqual(Buffer.from(output),native(sample,mode));
    assert.ok(output.byteLength<sample.byteLength);
    validateStaticSvg(output);
  }
});

test('WASM input bounds, allowed modes and malformed byte sequences fail closed',async()=>{
  await assert.rejects(optimiseBytes(module,new Uint8Array(0),'lossless'));
  await assert.rejects(optimiseBytes(module,new Uint8Array(MAX_FILE_BYTES+1),'lossless'));
  await assert.rejects(optimiseBytes(module,sample,'unexpected'));
  await assert.rejects(optimiseBytes(module,new Uint8Array([0xff,0xfe]),'lossless'));
});

test('all generated SVG regression fixtures match native bytes in all three modes',async()=>{
  const fixtures=readdirSync('work/input').filter(name=>name.endsWith('.svg')).sort();
  assert.equal(fixtures.length,16);
  for (const file of fixtures) {
    const input=readFileSync('work/input/'+file);
    for(const mode of modes) {
      const actual=await optimiseBytes(module,input,mode);
      assert.deepEqual(Buffer.from(actual),native(input,mode),file+' '+mode);
      global.gc?.();
    }
  }
});

test('browser Aggressive tournament is never larger than any valid single strategy',async()=>{
  const fixtures=readdirSync('work/input').filter(name=>name.endsWith('.svg')).sort();
  const inputs=[['demo',Buffer.from(createDemoSvg())],...fixtures.map(file=>[file,readFileSync('work/input/'+file)])];
  for(const [name,input] of inputs) {
    const outputs=[];
    for(const mode of modes) {
      try {
        const value=await optimiseBytes(module,input,mode);
        validateStaticSvg(value);
        outputs.push({strategy:mode,bytes:value});
      } catch {}
    }
    assert.ok(outputs.length>0,name);
    const winner=await selectCandidate(input,'aggressive',(bytes,mode)=>optimiseBytes(module,bytes,mode), validateStaticSvg);
    const expected=outputs.reduce((best,x)=>x.bytes.length<best.bytes.length?x:best);
    assert.equal(winner.strategy,expected.strategy,name);
    assert.deepEqual(winner.bytes,expected.bytes,name);
  }
});
