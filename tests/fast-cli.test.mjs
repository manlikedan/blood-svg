import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const dir=mkdtempSync(join(tmpdir(),'blood-fast-cli-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const cli='scripts/verified.mjs';
const run=(src,dest,...args)=>spawnSync(process.execPath,
  [cli,'--mode','fast-auto',...args,src,dest],{encoding:'utf8'});
const xml='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">    <path d="M2 2 L12 2 L12 12 Z" />   </svg>';
const src=join(dir,'source.svg');
writeFileSync(src,xml);

test('Fast Auto respects a zero peak and can force every render',()=>{
  const fast=join(dir,'fast.svg'), full=join(dir,'full.svg');
  const a=run(src,fast,'--max-error=0');
  assert.equal(a.status,0,a.stderr);
  assert.match(a.stdout,/VERIFIED fast-auto .*selected/);
  const b=run(src,full,'--full-checks','--max-error','0');
  assert.equal(b.status,0,b.stderr);
  assert.match(b.stdout,/VERIFIED fast-auto .*exact pixels in resvg and librsvg at 128, 256, 512, 1024 px, peak limit 0/);
  assert.deepEqual(readFileSync(fast),readFileSync(full));
  assert.ok(readFileSync(fast).length<Buffer.byteLength(xml));
  assert.equal(run(src,full).status,1);
  assert.equal(readFileSync(src,'utf8'),xml);
});

test('Fast Auto copies the original bytes below the threshold and rejects unsafe requests',()=>{
  const input=join(dir,'bom.svg'), backup=join(dir,'fallback.svg'), dest=join(dir,'unexpected.svg');
  writeFileSync(input,'\uFEFF'+xml);
  const result=run(input,backup,'--min-saving','999');
  assert.equal(result.status,2,result.stderr);
  assert.match(result.stderr,/FALLBACK .*fast-auto.*original unchanged/);
  assert.deepEqual(readFileSync(backup),readFileSync(input));
  for(const arg of ['--min-saving=0','--min-saving=1.5','--max-error=256','--mode=auto']){
    assert.equal(run(src,dest,arg).status,1,arg);
    assert.ok(!existsSync(dest));
  }
  writeFileSync(input,'<svg><script/></svg>');
  assert.equal(run(input,dest).status,1);
  assert.ok(!existsSync(dest));
});

// Supply deterministic proof events so the report contract is tested even
// when native selection changes which candidate wins a particular fixture.
test('Fast Auto distinguishes direct, partial and ordinary proofs and fails closed',()=>{
  for(const name of ['scripts','bench'])mkdirSync(join(dir,name));
  symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir');
  symlinkSync(resolve('lib'),join(dir,'lib'),'dir');
  copyFileSync(cli,join(dir,cli));
  writeFileSync(join(dir,'bench/quality.mjs'),'export function verifyFile(){throw Error("unexpected manual mode")}');
  writeFileSync(join(dir,'bench/automatic.mjs'),`
    export function fastAutomatic(source,settings){
      const route=process.env.TEST_ROUTE;
      const key='precise';
      const svg=source.replace('    ','');
      settings.validate(svg);
      if(route!=='missing')settings.trace('geometry-proof',{key,route,
        method:route==='ordinary'?'static-v5':'fast-static-v1'});
      return {key,svg,exact:true,proof:true,sizes:[128,256,512,1024]};
    }
  `);
  const cases=[
    ['static',/static geometry proof, no renders for this candidate/],
    ['cairo',/resvg at 128, 256, 512, 1024 px and librsvg at 128 px/],
    ['resvg',/resvg at 128 px and librsvg at 128, 256, 512, 1024 px/],
    ['ordinary',/exact geometry and exact pixels in resvg and librsvg at 128 px/],
    ['unknown',null],['missing',null]
  ];
  for(const [route,pattern] of cases){
    const dest=join(dir,'route-'+route+'.svg');
    const p=spawnSync(process.execPath,[join(dir,cli),'--mode=fast-auto',src,dest],
      {encoding:'utf8',env:{...process.env,TEST_ROUTE:route}});
    if(pattern){
      assert.equal(p.status,0,p.stderr);
      assert.match(p.stdout,pattern);
      if(route==='static')assert.doesNotMatch(p.stdout,/exact pixels|resvg|librsvg|\d px/);
    }else{
      assert.equal(p.status,1);
      assert.ok(!existsSync(dest));
    }
  }
});
