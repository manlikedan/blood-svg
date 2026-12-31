import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimise} from '../bench/native.mjs';
import {compareSet} from '../bench/large-render.mjs';

const wrap = (body, attrs='') => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"'+attrs+'>'+body+'</svg>';

function exact(source) {
  const output = optimise(source);
  assert(Buffer.byteLength(output) <= Buffer.byteLength(source));
  assert.equal(optimise(output),output,'A second pass should be stable for this fixture');
  const result = compareSet(source,{output},128).results.output;
  assert(result.ok,JSON.stringify(result));
  return output;
}

test('inherited paint overrides survive and a truly unpainted path disappears', () => {
  const source=wrap('<g fill="red" stroke="blue"><path fill="#000" stroke="none" d="M4 4h30v30H4z"/>'+
    '<path fill="none" d="M2 20h54"/></g><path fill="none" d="M7 17h30v20z"/>');
  const output=exact(source);
  assert(output.includes('fill="#000" stroke="none"'));
  assert(output.includes('M2 20h54'));
  assert(!output.includes('M7 17'));
});

test('a clip path with no paint still contributes geometry and retains its clip rule', () => {
  const output=exact(wrap('<defs><clipPath id="clip-for-a-square"><path clip-rule="evenodd" fill="none" d="M1 1h62v62H1zM13 13h12v12H13z"/></clipPath></defs>'+
    '<path clip-path="url(#clip-for-a-square)" d="M0 0H70V70H0z"/>'));
  assert(output.includes('clip-rule="evenodd"'));
  assert.match(output,/clip-path="url\(#a\)"/);
});

test('fractional points stay in their original element and integral polygons can use path syntax', () => {
  const output=exact(wrap('<polyline fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" points="19.875 46.59 9.329 28.985 14.739 25.611 25.91 43.573"/>'+
    '<polygon points="40,44 46,48 43,54"/>'));
  assert.match(output,/<polyline .*points="19\.875/);
  assert(!output.includes('<polygon'));
});

test('grouping shares inherited attributes and leaves compositing on individual paths', () => {
  const lines=Array.from({length:6},(_,i)=>'<path stroke="red" stroke-width="3" stroke-linecap="round" opacity=".5" d="M'+(6+i*6)+' 5l20 45"/>').join('');
  const output=exact(wrap(lines));
  assert.equal(output.match(/stroke-width=/g)?.length,1);
  assert.equal(output.match(/ opacity=/g)?.length,6);
  assert(output.includes('<g '));
});

test('a repeated outline can share geometry without merging paint operations', () => {
  const shape='M5 5'+('c1 0 1 1 2 1'.repeat(25))+'v30H5z';
  const output=exact(wrap('<path fill="#ffcc00" d="'+shape+'"/><path d="M2 17h60v8H2z"/>'+
    '<path fill="none" stroke="blue" stroke-width="2" d="'+shape+'"/>'));
  assert.equal(output.match(/<use /g)?.length,2);
  assert(output.includes('<defs>'));
  assert(output.indexOf('<use ')<output.indexOf('M2 17'));
  assert(output.lastIndexOf('<use ')>output.indexOf('M2 17'));
});

test('a large ID table updates local uses and ARIA lists, skipping occupied names', () => {
  const names=Array.from({length:80},(_,i)=>'long-path-reference-'+i);
  const defs=names.map(name=>'<symbol id="'+name+'" overflow="visible"><path d="M0 0h3v3H0z"/></symbol>').join('');
  const uses=names.map((name,i)=>'<use xlink:href="#'+name+'" x="'+(i%10*6)+'" y="'+(Math.floor(i/10)*6)+'"/>').join('');
  const output=exact(wrap('<title id="a">Chart</title><desc id="chart-description">Marks</desc><defs>'+defs+'</defs>'+uses,
    ' xmlns:xlink="http://www.w3.org/1999/xlink" aria-labelledby="a chart-description"'));
  assert(!output.includes('long-path-reference-'));
  assert(!output.includes('<symbol'));
  const ids=[...output.matchAll(/ id="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(new Set(ids).size,82);
  for (const match of output.matchAll(/ href="#([^"]+)"/g)) assert(ids.includes(match[1]));
  assert.equal(output.match(/<use /g)?.length,80);
  const desc=output.match(/<desc id="([^"]+)"/)[1];
  assert(output.includes('aria-labelledby="a '+desc+'"'));
});

test('styles with several properties can shrink while complex selectors retain their hooks', () => {
  const ref='<path class="long-shape" d="M5 5H50V50H5z"/>';
  const out=exact(wrap('<style>.long-shape {fill: #ffcc00; stroke: #123;} .unused {fill:red}</style>'+ref));
  assert(!out.includes('.unused'));
  assert(out.includes('fill:#fc0'));
  const css='<style>g > path.long-shape{fill:#0088ff}</style>';
  const original=wrap(css+'<g>'+ref+'</g>');
  assert.equal(exact(original),original);
});

test('a late script or active handler cancels all earlier rewrites', () => {
  const content='<g id="preserve"><path fill="#000000" d="M 0 0 L 5 0 L 5 5 Z"/></g>';
  for(const extra of ['<g onclick="act()"/>','<script>act()</script>','<animate attributeName="x"/>']) {
    const source=wrap(content+extra);
    assert.equal(optimise(source),source);
  }
});
