import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Resvg } from '@resvg/resvg-js';
import { optimise } from '../bench/native.mjs';
import { verifyFile } from '../bench/quality.mjs';

const cli = './bin/blood-svg';
const wrap = content => '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64">' + content + '</svg>';
const tmp = mkdtempSync(join(tmpdir(),'svgopt-check-'));
const render = s => new Resvg(s, {font: {loadSystemFonts:false},fitTo:{mode:'zoom',value:2}}).render().pixels;

test('CLI pipes, file paths including spaces, UTF-8 and native binding agree', () => {
  const input = wrap('  <title>Vélo &amp; 雪</title>\n  <path fill="#ff00aa" d="M 0.0 1.2 L 8.5 2.000"/>  ');
  const expected = wrap('<title>Vélo &amp; 雪</title><path fill="#f0a" d="M0 1.2L8.5 2"/>');
  const file = join(tmp,'art board.svg');
  writeFileSync(file,input);
  assert.equal(optimise(input),expected);
  for (const args of [[],['-'],[file]]) {
    assert.equal(execFileSync(cli,args,{input,encoding:'utf8'}),expected);
  }
  assert.equal(readFileSync(file,'utf8'),input);
});

test('rejects non-SVG, missing delimiters and mismatched XML instead of returning fragments', () => {
  for (const input of ['','<div/>','<svg>', '<svg><path></svg>', '<svg/><svg/>','<svg id="Unterminated/>']) {
    assert.throws(()=>optimise(input));
    const p = spawnSync(cli, [], {input});
    assert.notEqual(p.status,0);
    assert.equal(p.stdout.length,0);
  }
});

test('preserves xml:space, links, text boundaries, accessibility and licensing',()=>{
  const src = wrap('<!--! Licence --><title id="t"> C </title><desc> 🍞 </desc><text xml:space="preserve">  A <tspan>B</tspan> <tspan>C</tspan>   </text>');
  assert.equal(optimise(src),src);
  const pair = wrap('<g>  <text><tspan>A</tspan> <tspan>B</tspan></text>  </g>');
  assert.ok(optimise(pair).includes('</tspan> <tspan>'));
});

test('only complete non-conflicting simple CSS can be flattened',()=>{
  const rule='<style>.foo { fill: #ff00aa; }</style>';
  const path='<path class="foo" d="M1 1h22v20z"/>';
  assert.equal(optimise(wrap(rule+path)),wrap('<path fill="#f0a" d="M1 1h22v20z"/>'));
  for(const tricky of [
    rule+path.replace('foo','foo other'),
    rule+path.replace('foo','foo&#32;bar'),
    rule+path.replace(' d=', ' fill="red" d='),
    rule+path.replace(' d=', ' style="fill:red" d='),
    rule+rule+path,
    rule.replace('.foo','path.foo')+path,
    rule.replace('.foo','@media print { .foo')+path,
    rule.replace('ff00aa;', 'ff00aa!important;')+path,
    rule.replace('</style>','.foo{fill:#abc}</style>')+path
  ]) {
    const output = optimise(wrap(tricky));
    assert.ok(output.includes('<style>') && output.includes('class='),output);
  }
});

test('dynamic content, DTD, CDATA, namespace extensions and scripting pass through intact',()=>{
  for (const body of ['<script> a() </script>', '<rect onload="f()"/>', '<foreignObject><div/></foreignObject>', '<animate attributeName="opacity"/>','<x:path/>','<![CDATA[ abc ]]>']) {
    const src=wrap('  '+body+'\n');
    assert.equal(optimise(src),src);
  }
  const doc='<!DOCTYPE svg>'+wrap('  ');
  assert.equal(optimise(doc),doc);
});

test('shape conversion requires plain filled rectangles without radii, strokes or units',()=>{
  const src='<rect x="7.50" y="3.000" width="50.0" height="20" fill="#6699cc"/>';
  const converted=optimise(wrap(src));
  assert.ok(converted.includes('<path fill="#69c"'));
  assert.deepEqual(render(wrap(src)),render(converted));
  for (const extra of [' rx="2"', ' stroke="red"',' transform="scale(2)"',' opacity=".4"', ' id="retain"']) {
    assert.ok(optimise(wrap(src.replace('/>',extra+'/>'))).includes('<rect'));
  }
  assert.ok(optimise(wrap(src.replace('50.0','50%'))).includes('<rect'));
});

test('sequential paths, packed arc flags and high precision keep their rendering',()=>{
  for(const d of [
    'M 10,20 A 8 9 0 0118 31 L 20 40Z',
    'M 10.5 19.5 23.123456789 33 17 25 Z',
    'm 2e-1 4.00 c 4.2,+2.25,10,20,0,12 s2,-2 5,15 Z',
    'M12 13 L18 6 L22 25 L35 12 M36 22 50 44 50 55z',
    'M1.3.4Q12.3.4 30.12345678901234 11T33 33z'
  ]) {
    const source = wrap('<path d="'+d+'"/>');
    const out = optimise(source);
    assert.ok(render(source).some(Boolean));
    assert.deepEqual(render(source),render(out));
    assert.ok(out.length<=source.length);
  }
});

test('deterministic random decimal paths at 2x keep every channel',()=>{
  let seed=12345;
  function next(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed%60000/1000).toFixed(5)}
  for(let i=0;i<100;i++){
    const src=wrap('<path fill="#33ff00" d="M '+next()+','+next()+' C '+Array.from({length:6},next).join(' ')+' L '+next()+' '+next()+' Z"/>');
    const out=optimise(src);
    assert.ok(out.length<src.length);
    assert.equal(Buffer.compare(render(src),render(out)),0,src);
  }
});

test('every benchmark fixture is stable, non-expanding and identical over both interfaces',()=>{
  const names=readdirSync('work/input').filter(n=>n.endsWith('.svg'));
  assert.equal(names.length,16);
  for(const file of names) {
    const path=join('work/input',file);
    const src=readFileSync(path,'utf8');
    const output=optimise(src);
    assert.ok(Buffer.byteLength(output)<=Buffer.byteLength(src),file);
    assert.equal(optimise(output)===output,true,'idempotence: '+file);
    assert.equal(execFileSync(cli,[path],{encoding:'utf8',maxBuffer:4*1024*1024})===output,true,'CLI: '+file);
  }
});

test('two renderers actually use distinct sizes and reject a one-channel change',async()=>{
  const a=join(tmp,'a.svg'),b=join(tmp,'b.svg');
  writeFileSync(a,wrap('<rect width="30" height="24" fill="#112233"/>'));
  writeFileSync(b,wrap('<rect width="30" height="24" fill="#112234"/>'));
  const check=await verifyFile(a,b);
  assert.equal(check.ok,false);
  for (const engine of Object.values(check.engines)) {
    assert.deepEqual(engine['1x'].dimensions,[96,64]);
    assert.deepEqual(engine['2x'].dimensions,[192,128]);
    assert.equal(engine['1x'].changedPixels,720);
    assert.equal(engine['2x'].changedPixels,2880);
  }
});
