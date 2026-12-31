import {sampleSvg} from './helpers/sample-svg.mjs';
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const dir = mkdtempSync(join(tmpdir(),'blood-verified-modes-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const samplePath = join(dir, 'sample.svg');
writeFileSync(samplePath, sampleSvg);
const cli = 'scripts/verified.mjs';
const run = (script, args, src, dest) =>
  spawnSync(process.execPath,[script,...args,src,dest],{encoding:'utf8'});

test('real Blood CLI accepts all verification modes and preserves the source',()=>{
  const src = samplePath, original = readFileSync(src);
  for (const mode of ['lossless','balanced','aggressive']) {
    const dest = join(dir,mode+'.svg');
    const p = run(cli,['--mode',mode],src,dest);
    assert.equal(p.status,0,p.stderr);
    assert.match(p.stdout,/VERIFIED (lossless|balanced|aggressive)/);
    assert.ok(readFileSync(dest).length < original.length);
    assert.deepEqual(readFileSync(src),original);
  }
});

test('invalid options never create output',()=>{
  const dest = join(dir,'bad.svg');
  for (const args of [['--mode=fast'],['--mode=balanced','--mode=aggressive'],['--max-error=1'],
    ...['NaN','-1','256','','0xff'].map(n=>['--mode=balanced','--max-error='+n])]) {
    const p = run(cli,args,samplePath,dest);
    assert.equal(p.status,1,args.join(' '));
    assert.ok(!existsSync(dest));
  }
});

// Supply controlled differences from a temporary binary while running the real
// wrapper, XML checks, and both rasterizers. One colour step is one peak unit.
const fixture = join(dir,'fixture');
const script = join(fixture,cli);
mkdirSync(join(fixture,'scripts'),{recursive:true});
mkdirSync(join(fixture,'bin'));
copyFileSync(cli,script);
for (const name of ['bench','node_modules','lib']) symlinkSync(resolve(name),join(fixture,name),'dir');
writeFileSync(join(fixture,'bin/blood-svg'),[
  '#!/bin/sh',
  'mode=lossless',
  'if [ "$1" = "--mode" ]; then mode="$2"; shift 2; fi',
  'cmp -s "$1" "$(dirname "$0")/source.svg" || exit 1',
  'cat "$(dirname "$0")/$mode.svg"',
  ''
].join('\n'),{mode:0o700});

const svg = (colour,padding=0)=>'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'+
  '<rect width="8" height="8" fill="#'+colour+'"/>'+' '.repeat(padding)+'</svg>';
const original = svg('123456',32);
const candidates = {lossless:svg('123456',8),balanced:svg('123455',4),aggressive:svg('123454')};
function check(args, overrides={}) {
  const input = join(fixture,'bin','source.svg');
  const dest = join(mkdtempSync(join(dir,'out-')),'out.svg');
  for (const [name,xml] of Object.entries({source:original,...candidates,...overrides}))
    writeFileSync(join(fixture,'bin',name+'.svg'),xml);
  const p = run(script,args,input,dest);
  assert.equal(readFileSync(input,'utf8'),original);
  return {...p, output:existsSync(dest) && readFileSync(dest,'utf8')};
}

test('visual mode reports measurements and steps down as the peak limit tightens',()=>{
  const p = check(['--mode=aggressive']);
  assert.equal(p.status,0,p.stderr);
  assert.equal(p.output,candidates.aggressive);
  assert.match(p.stdout,/VERIFIED aggressive .*peak 2\/32.*RMS.*local RMS.*hot pixels/);

  const b = check(['--mode','aggressive','--max-error','1']);
  assert.equal(b.status,0,b.stderr);
  assert.match(b.stderr,/Rejected aggressive .*peak 2\/1/);
  assert.match(b.stdout,/VERIFIED balanced .*peak 1\/1/);
  assert.equal(b.output,candidates.balanced);

  const strict = check(['--mode=aggressive','--max-error=0']);
  assert.equal(strict.status,0,strict.stderr);
  assert.match(strict.stdout,/VERIFIED lossless .*exact pixels/);
  assert.equal(strict.output,candidates.lossless);
});

test('balanced never chooses aggressive, and a smaller or tied safer result wins',()=>{
  const balanced = check(['--mode=balanced']);
  assert.equal(balanced.output,candidates.balanced);
  for (const padding of [0,4]) {
    const lossless = svg('123456',padding);
    const p = check(['--mode=aggressive'],{lossless,aggressive:svg('123454',4)});
    assert.equal(p.status,0,p.stderr);
    assert.equal(p.output,lossless);
    assert.match(p.stdout,/VERIFIED lossless/);
  }
});

test('a high peak limit preserves other quality gates and falls back to the original',()=>{
  const p = check(['--mode=aggressive','--max-error=255'],{
    aggressive:svg('123466'),
    balanced:svg('123456').replace('width="32"','width="33"'),
    lossless:svg('123455'),
  });
  assert.equal(p.status,2,p.stderr);
  assert.match(p.stderr,/Rejected aggressive .*peak 16\/255.*local RMS 16\/6/);
  assert.match(p.stderr,/Rejected balanced .*dimensions changed/);
  assert.match(p.stderr,/Rejected lossless .*changed/);
  assert.match(p.stderr,/FALLBACK/);
  assert.equal(p.output,original);
});

test('unsafe and oversized outputs are rejected before visual checks',()=>{
  const p = check(['--mode=aggressive'],{
    aggressive:'<svg><script/></svg>', balanced:original+' ',
  });
  assert.equal(p.status,0,p.stderr);
  assert.match(p.stderr,/Rejected aggressive .*static/);
  assert.match(p.stderr,/Rejected balanced .*larger/);
  assert.equal(p.output,candidates.lossless);
});
