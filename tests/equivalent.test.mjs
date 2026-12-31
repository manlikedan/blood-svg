import {test} from 'node:test';
import assert from 'node:assert/strict';
import {equivalent} from '../bench/equivalent.mjs';

const svg=(body,attrs='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"'+attrs+'>'+body+'</svg>';
const shape=d=>svg('<path d="'+d+'"/>');
const same=(a,b)=>{assert(equivalent(a,b));assert(equivalent(b,a))};
const reject=(a,b)=>{assert(!equivalent(a,b));assert(!equivalent(b,a))};

test('standalone syntax, paint inheritance and invisible paths',()=>{
  same(svg('<path stroke="none" d="M0 0h24v24H0z" fill="none" />\n<path d="M3 16v-6a2 2 0 1 1 4 0v6" />',
    ' class="example" fill="none" stroke="currentColor"'),
    svg('<path d="M3 16V10a2 2 0 114 0v6"/>',' stroke="currentColor" fill="none"'));
  same(svg('<g id="g" fill="#ff0000"><path d="M0 0H4V6Z"></path></g>'),
       svg('<path fill="#f00" d="m0 0h4v6z"/>'));
  reject(svg('<g fill="none" stroke="#f00"><path d="M1 1h2v2z"/></g>'),shape('M1 1h2v2z'));
  reject(shape('M0 0h4v2z'),svg('<path d="M0 0h4v2z"/>',' width="20"'));
  reject(shape('M0 0h4v2z'),svg('<path d="M0 0h4v2z"/><path d="M1 1h6v4z"/>'));
  reject(svg('<circle cx="1" cy="2" r="2"/>'),svg('<circle cx="1" cy="3" r="2"/>'));
});

test('same path commands, subpaths, controls, arc flags and implicit groups',()=>{
  same(shape('M1,2 L4,2 4,8 2,8 Z M5 6l1 2'),shape('m1 2h3v6H2zm4 4 1 2'));
  same(shape('M3 4 C4 4 6 6 7 7 Q8 9 10 10'), shape('m3 4c1 0 3 2 4 3q1 2 3 3'));
  same(shape('M.25 .125 1.5 2.625L1.5 3Z'),shape('M.25.125l1.25 2.5V3z'));
  same(shape('M2 3 A2 1 0 0 1 4 6L8 5h1'),shape('M2 3a2 1 0 012 3L8 5H9'));
  same(shape('M2 3 A2 1 0 0 1 4 6h2'),shape('M2 3A2 1 0 014 6l2 0'));
  reject(shape('M2 3 A2 1 0 0 1 4 6h2'),shape('M2 3A2 1 0 014 6H6'));
  // A mathematically zero-length absolute line can reset an approximate
  // arc endpoint before subsequent relative segments.
  reject(shape('M2 3A2 1 0 014 6L4 6h2v2Z'),shape('M2 3A2 1 0 014 6L6 6v2Z'));
  reject(shape('M2 3A2 1 0 014 6'),shape('M2 3A2 1 0 114 6'));
  reject(shape('M1 2C0 0 4 5 6 7'),shape('M1 2C1 0 4 5 6 7'));
  reject(shape('M1 2m3 4z'),shape('M1 2l3 4z'));
  reject(shape('M.1 .2l.2 .1'),shape('M.1 .2L.3 .3'));
  reject(shape('M.3 .4l.2 .1'),shape('M.3 .4l.2 .100001'));
  reject(shape('M1 2H3'),shape('M1 2V3'));
  same(shape('M1 1H2V2Z'),shape('M1 1H2V2'));
  same(shape('M1 1H1H2V2'),shape('M1 1H2V2'));
  same(shape('M1 1C1 2 2 3 3 4S6 7 8 9'),shape('M1 1C1 2 2 3 3 4 4 5 6 7 8 9'));
  reject(shape('M1 1Q2 3 3 4T5 6'),shape('M1 1Q2 3 3 4 4 5.000001 5 6'));
  reject(shape('M1 1H2V2Zm1 1'),shape('M1 1H2V2m1 1'));
  reject(shape('M1 1A1 2 3 014 5'),shape('M1 1A1 2 3 004 5'));
});

test('closure, degenerate lines, stroke inheritance and primitive conversion',()=>{
  const stroke=d=>svg('<g stroke="currentColor"><path d="'+d+'"/></g>');
  reject(stroke('M1 1H2V2Z'),stroke('M1 1H2V2'));
  reject(stroke('M1 1H1H2V2'),stroke('M1 1H2V2'));
  same(svg('<rect x="2" width="10" height="12"/>'),shape('M2 0H12V12H2z'));
  reject(svg('<rect x="2" width="10" height="12" rx="1"/>'),shape('M2 0H12V12H2z'));
  reject(shape('M1 1H2V2'),shape('M1 1H2V2').replace('24 24','24 23'));
  reject(shape('M1 1H2V2'),shape('M1 1H2V2').replace('24 24','24 24.000001'));
});

test('out-of-scope or ambiguous input goes to the renderer',()=>{
  for(const attrs of [' style="stroke:red"',' transform="scale(1,,2)"',' fill="url(#id)"',' stroke="var(--paint)"',
    ' fill="#444" fill="#444"',' onload="go()"',' color="#000"',' marker-end="url(#id)"']) {
    const source=svg('<path d="M1 1h3v4z"'+attrs+'/>');
    reject(source,source);
  }
  for(const d of ['', '1 2', 'M1z', 'M0 0L', 'M0,0l1,,2', 'M1 2A1 1 0 211 2',
    'M1 2L.1234567891 3', 'M0 0h1e5', 'M0 0h1,', 'M0 0Z1 2'])reject(shape(d),shape(d));
  for(const x of ['<style>path { fill: red }</style>','<text>ok</text>', '<use href="#id"/>', '<filter/>','<animate/>']) {
    const source=svg(x+'<path d="M0 0h4v4z"/>');
    reject(source,source);
  }
});

test('transform chains retain order, group inheritance and composite boundaries',()=>{
  const body='<path d="M2 2h8v8z"/><circle cx="4" cy="4" r="2"/>';
  const g=(op,inside=body)=>svg('<g transform="'+op+'">'+inside+'</g>');
  same(g('translate(2, 3) scale(2)'),g('matrix(1 0 0 1 2 3) scale(2 2)'));
  same(g('scale(-1 1) translate(-24,0)'),g('scale(-1,1)','<g transform="translate(-24)">'+body+'</g>'));
  same(g('rotate(3.00,1,4) skewX(2)'),g('rotate(3 1 4) skewX(2.0)'));
  reject(g('scale(2) translate(2)'),g('translate(2) scale(2)'));
  reject(g('rotate(45 2 3)'),g('rotate(45 3 2)'));
  reject(g('scale(2)'),g('scale(2.000001)'));
  for(const bad of ['matrix(1 2 2 4 5 6)','scale(0)','scale(1,,2)','rotate(2 1)','translate(0),','translate(2px)','skewX(90)'])reject(g(bad),g(bad));
  const together=svg('<g opacity=".5" fill="#f00">'+body+'</g>');
  same(together,svg('<g fill="#ff0000"><g opacity="0.50">'+body+'</g></g>'));
  reject(together,svg(body.replaceAll('/>',' fill="#f00" opacity=".5"/>')));
  reject(together,svg('<g opacity=".5" fill="#f00">'+body.split('/>').reverse().join('/>')+'</g>'));
  reject(svg('<g fill="red">'+body+'</g>'),svg(body));
  same(svg('<g transform="translate(2)" />'+body),svg(body));
  same(svg('<polygon points="1,1 5,1 5,5"/>'),shape('M1 1h4v4Z'));
  same(svg('<g stroke="#000"><line x1="1" x2="4"/></g>'),svg('<path stroke="black" d="M1 0H4"/>'));
  reject(svg('<polyline points="1,1 5,1 5,5" stroke="#000"/>'),svg('<path stroke="black" d="M1 1h4v4Z"/>'));
});

test('gradient IDs resolve to ordered stops, units, spread, geometry and transform',()=>{
  const stops='<stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000" stop-opacity=".4"/>';
  const grad=(id,body=stops,attrs='')=>'<linearGradient id="'+id+'" '+attrs+'>'+body+'</linearGradient>';
  const doc=(defs,ref='a')=>svg('<defs>'+defs+'</defs><g fill="url(#'+ref+')"><path d="M1 2H8V9Z"/></g>');
  const source=doc(grad('a',stops,'x2="0.75" gradientTransform="translate(3, 0)"'));
  const template=grad('template',stops,'x2=".75"');
  same(source,doc(grad('b','','href="#template" gradientTransform="translate(3)"')+template,'b'));
  same(doc(grad('a')),doc(grad('z',stops.replace('stop-color="#fff"','style="stop-color: #ffffff;"'),'gradientUnits="objectBoundingBox" spreadMethod="pad"'),'z'));
  for(const attr of ['spreadMethod="repeat"','x1="1"','gradientUnits="userSpaceOnUse"','gradientTransform="rotate(3)"']){
    reject(doc(grad('a')),doc(grad('a',stops,attr)));
  }
  for(const alt of [stops.replace('#fff','#ffe'),stops.replace('.4','.41'),stops.replace('"1"','".999999"'),
                    stops.split('/>').slice(0,2).reverse().join('/>')+'/>']){
    reject(doc(grad('a')),doc(grad('a',alt)));
  }
  const rad=doc('<radialGradient id="a" cx=".4" cy=".3" r=".6" fx=".1" fy=".2">'+stops+'</radialGradient>');
  same(rad,rad.replace('cx=".4"','cx="0.40"'));
  reject(rad,rad.replace('fx=".1"','fx=".2"'));
  for(const bad of [grad('a')+grad('a'),grad('a','','href="#a"'),grad('a','','href="#other"'),grad('a','','href="https://example.org/x"'),grad('b'),grad('a',stops.replace('#fff','currentColor'))]){
    reject(doc(bad),doc(bad));
  }
});

test('only bounded local references to plain defined geometry may expand',()=>{
  const d='M1 2H8V9Z';
  const ref=svg('<defs><path id="a" d="'+d+'"/></defs><g fill="white"><use href="#a"/></g>');
  same(ref,svg('<path fill="#fff" d="'+d+'"/>'));
  reject(ref,ref.replace('H8','H7'));
  reject(ref,ref.replace('#a','#b'));
  reject(ref,ref.replace('id="a"','id="a" fill="#fff"'));
  const huge=svg('<defs><path id="a" d="M0 0'+'h1'.repeat(1000)+'"/></defs>'+'<use href="#a"/>'.repeat(40));
  reject(huge,huge);
});

test('decimal line primitives keep the complete render check when converted to paths',()=>{
  const a=svg('<line x1="27.9113" x2="37.4962" y1="13.4654" y2="13.4654" stroke="#000"/>');
  reject(a,svg('<path d="M27.9113 13.4654h9.5849" stroke="#000"/>'));
});
