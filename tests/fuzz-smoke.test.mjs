import test from 'node:test';
import assert from 'node:assert/strict';
import {optimise, MODES} from '../bench/native.mjs';
import {validateStaticSvg} from '../lib/static-svg.mjs';

// Deterministic bounded smoke coverage. This is not a coverage-guided fuzzer
// and must not be described as a complete native memory-safety audit.
function generator(seed) {
  return n => { seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n; };
}
const pick=generator(0x5a17);
const fixture='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><title>Test</title><g fill="#ffffff"><path d="M1 1L12 1L12 12z"/></g></svg>';
const chars=['<','>','/','"',"'",'&',';','=','0','-','e','M','z',' ','\n','é'];

test('generated valid static inputs stay within output-size contract',()=>{
  for(let i=0;i<160;i++) {
    const n=1+pick(30),m=1+pick(30),k=1+pick(30);
    const source=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><title>Generated ${i}</title><path fill="#ffff00" d="M${n} ${m} L${k} 1 L1 ${k} Z"/></svg>`;
    for(const mode of MODES) {
      const output=optimise(source,mode);
      assert.ok(Buffer.byteLength(output)<=Buffer.byteLength(source));
      assert.equal(validateStaticSvg(output),output);
    }
  }
});

test('mutated SVG stress cases do not crash the native caller',()=>{
  let accepted=0,rejected=0;
  for(let i=0;i<700;i++) {
    let source=fixture;
    for(let j=0;j<1+pick(5);j++){
      const at=pick(source.length+1),c=chars[pick(chars.length)];
      source=pick(2)?source.slice(0,at)+c+source.slice(at):source.slice(0,at)+source.slice(at+1);
    }
    try {const output=optimise(source,MODES[i%MODES.length]);assert.ok(Buffer.byteLength(output)<=Buffer.byteLength(source));accepted++;}
    catch(error) {
      if(error instanceof assert.AssertionError)throw error;
      // A raw optimizer can return unchanged markup or reject malformed input.
      // A native trap is a bug, not an ordinary parser rejection.
      assert.doesNotMatch(error.message,/Blood trap/);rejected++;
    }
  }
  assert.equal(accepted+rejected,700);
});
