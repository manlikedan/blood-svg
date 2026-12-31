import assert from 'node:assert/strict';
import test from 'node:test';
import {needsExactCurves} from '../bench/auto-render.mjs';
import {selectChecked} from '../bench/automatic.mjs';
import {raster} from '../bench/large-render.mjs';

const svg=(fill,pad='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'+pad+
  '<path fill="'+fill+'" d="M0 0C1.125 1 4 3 30 0L30 30H0Z"/></svg>';
test('Logo needs exact pixels outside the strict curve rule and cannot poison a visual fallback',()=>{
  const art=(fill,pad)=>svg(fill,pad).replace('1.125','1');
  const source=art('#111111','      '), altered=art('#121111','');
  assert(!needsExactCurves(source));
  const result=selectChecked(source,{logo:altered,balanced:art('#111111',' ')});
  assert.equal(result.key,'balanced');
  assert.equal(result.candidates[0].status,'failed');
  const duplicate=selectChecked(source,{logo:altered,balanced:altered});
  assert.equal(duplicate.key,'balanced');
  assert.equal(duplicate.exact,false);
  assert.equal(duplicate.compared,1);
});
test('detailed curves require exact pixels, even for a one-channel shift',()=>{
  const input=svg('#111111','    ');
  assert(needsExactCurves(input));
  assert(!needsExactCurves(input.replace('1.125','1.1')));
  const log=[];
  const r=selectChecked(input,{aggressive:svg('#121111'),balanced:svg('#111111',' ')},
                         {trace:(k,v)=>log.push({k,...v})});
  assert.equal(r.key,'balanced');
  assert.equal(r.exact,true);
  assert.deepEqual(log.filter(x=>x.k==='render-start' && x.key==='aggressive').map(x=>x.renderer),['resvg']);
  for(const renderer of ['resvg','librsvg']){
    for(const key of ['balanced','original']){
      assert.deepEqual(log.filter(x=>x.k==='render-end' && x.renderer===renderer && x.key===key).map(x=>x.side),[128,256,512,1024]);
    }
  }
});
test('sparse alpha probe checks the entire buffer if no witness is found',()=>{
  for(const [width,height] of [[1,1],[19,33],[128,128],[7,512]]){
    const image={width,height,data:Buffer.alloc(4*width*height)};
    assert(raster.isBlank(image));
    image.data[image.data.length-1]=1;
    assert(!raster.isBlank(image));
  }
});
test('a logging error aborts instead of accepting another candidate',()=>{
  assert.throws(()=>selectChecked(svg('#000','    '),{balanced:svg('#000')},{trace:event=>{
    if(event==='compare')throw Error('journal unavailable');
  }}),/journal unavailable/);
});

test('geometry shortcut requires both exact base renders and a nonblank original',()=>{
  const doc=d=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
  const source=doc('M2 2 L12 2 L12 12 Z').replace('<path','<path id="unused"');
  const candidate=doc('M2 2h10v10Z');
  function run(src,svg,options){
    const log=[];
    const result=selectChecked(src,{blood:svg},{geometry:true,...options,trace:(k,v)=>log.push({k,...v})});
    return {result,log,renders:log.filter(x=>x.k==='render-end')};
  }
  for(const maxSide of [128,256]){
    const {result,log,renders}=run(source,candidate,{maxSide});
    assert(result.proof && result.exact);
    assert.equal(result.svg,candidate);
    assert.equal(renders.length,4);
    assert(renders.every(x=>x.side===maxSide));
    assert.deepEqual(log.filter(x=>x.k==='compare').map(x=>[x.renderer,x.verdict]),[['resvg',2],['librsvg',2]]);
    assert.equal(log.filter(x=>x.k==='geometry-proof').length,1);
  }
  for(const options of [{review:true},{geometry:false}]){
    const {result,renders}=run(source,candidate,options);
    assert(!result.proof && result.exact);
    assert.equal(renders.length,16);
  }
  const changed=run(source,doc('M2 2h11v10Z'));
  assert(!changed.result.proof && changed.result.key==='original');
  const blank=run(doc('M42 42 L52 42 L52 52 Z'),doc('M42 42h10v10Z'));
  assert(!blank.result.proof && blank.result.key==='original');
});
