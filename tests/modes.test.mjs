import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {optimise, MODES} from '../bench/native.mjs';
import {compareSet} from '../bench/large-render.mjs';

const wrap = (d, attrs='') => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"'+attrs+'><path d="'+d+'"/></svg>';
const cli = (input,args) => spawnSync('./bin/blood-svg',args,{input,encoding:'utf8'});
const art = wrap('M1.23456 2.34567l3.12345 2.22222 1.99999 2.12345z');

test('native modes agree with CLI, preserve default, and never leak across calls',()=>{
  assert.deepEqual(MODES,['lossless','balanced','aggressive']);
  assert.equal(optimise(art),art);
  assert.equal(cli(art,[]).stdout,art);
  const results=MODES.map(mode=>optimise(art,mode));
  assert.notEqual(results[1],results[2]);
  for (const [i,mode] of MODES.entries()){
    for(const args of [['--mode',mode,'-'],['--mode='+mode]]){
      const p=cli(art,args);
      assert.equal(p.status,0,p.stderr);
      assert.equal(p.stdout,results[i]);
    }
    assert.ok(results[i].length <= art.length);
    assert.equal(optimise(art),art);
  }
  // The exact absolute endpoint is shorter than the final pair of deltas.
  assert.equal(results[1],wrap('M1.23456 2.34567l3.12345 2.22222L6.358 6.69134z'));
  assert.match(results[2],/M1\.23 2\.35l3\.13 2\.22 2 2\.12z/);
});

test('invalid modes have no stdout and cannot silently select another profile',()=>{
  assert.throws(()=>optimise(art,'invalid'),RangeError);
  for(const args of [['--mode'],['--mode='],['--mode','fast'],['--mode','balanced','--mode','aggressive']]){
    const result=cli(art,args);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,/Usage/);
  }
});

test('relative deltas follow the original pen after zero-length and implicit lines',()=>{
  const s=wrap('M1 1h.004.004.004.004.004.004.004.004.004.004v8z');
  assert.match(optimise(s,'aggressive'),/M1 1h\.01\.01\.01\.01v8z/);
});

test('a close still resets the origin of the next relative move',()=>{
  const s=wrap('M0 0L10 0V10H0V0Zm5 5h10v10H5z');
  for(const mode of MODES){
    const o=optimise(s,mode);
    assert.match(o,/Z[mM]/);
    assert.ok(compareSet(s,{o}).results.o.ok);
  }
});

test('tiny endpoint tangents, transforms and arc parameters retain precision',()=>{
  for (const mode of MODES.slice(1)) {
    assert.match(optimise(wrap('M10 10Q10 10.0004 11 11Z'),mode),/\.0004/);
    assert.match(optimise(wrap('M0 0H.123456v10z',' transform="scale(100)"'),mode),/\.123456/);
    const arc=wrap('M0 0A.12345.67891 12.34567 0 1 6.91234 3.45678z');
    assert.match(optimise(arc,mode),/\.12345\.67891 12\.34567 01/);
    const active=art.replace('</svg>','<animate attributeName="x" dur="1s"/></svg>');
    assert.equal(optimise(active,mode),active);
  }
});

test('one pass handles unpainted shapes and snaps newly converted lines',()=>{
  const s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><line fill="none" x1="33.45" x2="30.94" y1="27.62" y2="44.63"/><line stroke="red" x1="10.125" x2="54.875" y1="9" y2="17"/><path d="M1 1h2v2z"/></svg>';
  for (const mode of MODES.slice(1)) {
    const o=optimise(s,mode);
    assert.ok(!o.includes('33.45'));
    assert.equal(optimise(o,mode),o);
  }
});

test('Balanced reuses repeated glyph rows and factors reflected placements',()=>{
  const row='<use href="#aa"/><use href="#bb" x="8"/>';
  const rows=Array.from({length:10},(_,i)=>'<g transform="translate(1 '+(i*8+4)+')">'+row+'</g>').join('');
  const labels=Array.from({length:6},(_,i)=>'<use href="#aa" transform="matrix(1 0 0 -1 '+(i*9+30)+' 80)"/>').join('');
  const s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">'+rows+labels+
    '<defs><path id="aa" d="M0 0h4v4H0z"/><path id="bb" d="M0 0v3h5z"/></defs></svg>';
  const o=optimise(s,'balanced');
  assert.ok(o.length<s.length-200);
  assert.ok(o.includes('scale(1 -1)'));
  assert.ok(o.includes('<g id='));
  assert.equal(compareSet(s,{o}).results.o.ok,true);
});

test('Balanced preserves fine primitive strokes and classes only static literals',()=>{
  const lines=Array.from({length:14},(_,i)=>'<line stroke="#aca" stroke-width=".3" x1="3.14159" y1="'+i+'" x2="31.25" y2="'+(i+2)+'"/>').join('');
  const s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'+lines+'</svg>';
  const o=optimise(s,'balanced');
  assert.ok(o.includes('3.14159'));
  assert.ok(o.length<s.length);
  assert.equal(compareSet(s,{o}).results.o.ok,true);
  assert.ok(!optimise(s.replace('<line','<animate attributeName="stroke"/><line'),'balanced').includes('<style>'));
});


test('Balanced keeps fractional origins through chains of closed contours',()=>{
  const edge='a2.333 2.333 0 0 1 4.666 0c.123 3.125-4.543 3.125-4.666 0z';
  const src=wrap('M4.833 40.125'+edge+('m8.333 0'+edge).repeat(13));
  const out=optimise(src,'balanced');
  for(const size of [128,512])assert.ok(compareSet(src,{out},size).results.out.ok);
});

test('Balanced shares inherited classes without merging overlapping fills',()=>{
  const pair='<path class="a" d="M10 10h60v60H10Z"/><path class="a" d="M40 40h60v60H40Z"/>';
  const src='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><style>.a{fill:#c21;fill-opacity:.5}</style>'+pair+'</svg>';
  for(const s of [src,src.replace('fill-opacity','opacity')]){
    const out=optimise(s,'balanced');
    assert.ok(compareSet(s,{out}).results.out.ok);
  }
});
