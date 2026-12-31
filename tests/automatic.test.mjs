import assert from 'node:assert/strict';
import test from 'node:test';
import {automatic,selectChecked} from '../bench/automatic.mjs';
import {raster,VISUAL_LIMITS} from '../bench/large-render.mjs';
import {pixelVerdict} from '../bench/native.mjs';
import {sampleSvg} from './helpers/sample-svg.mjs';

const document=(colour,pad=0,dimensions='32 24')=>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+dimensions+'"><rect width="5" height="5" fill="'+colour+'"/>'+' '.repeat(pad)+'</svg>';
const input=document('#345678',36);
const options={blood:document('#345678',8),balanced:document('#345678',4),aggressive:document('#345678')};

test('size order, rejection, deduplication, strict Lossless and conservative ties',()=>{
  let result=selectChecked(input,options);
  assert.equal(result.key,'aggressive');
  assert.equal(result.compared,1);
  assert.deepEqual(result.sizes,[128,256,512,1024]);
  assert.equal(result.candidates[0].status,'skipped');
  const tied=document('#345679');
  result=selectChecked(input,{blood:tied,balanced:tied,aggressive:tied},{review:true,maxSide:256});
  assert.equal(result.key,'balanced');
  assert.equal(result.exact,false);
  assert.equal(result.compared,1);
  assert.deepEqual(result.sizes,[256,512,1024]);
  assert.deepEqual(result.candidates.map(c=>c.status),['failed','visual','visual']);
  result=selectChecked(input,{...options,aggressive:document('#445678'),balanced:document('#345678',1,'32 32')});
  assert.equal(result.key,'blood');
  assert.equal(result.compared,3);
  assert.equal(result.exact,true);
});

test('Auto fails closed on blank references, corrupt candidates or failed validation',()=>{
  for(const source of [input,document('none',100),'<svg>'+ ' '.repeat(200)]){
    const result=selectChecked(source,{blood:'<svg',balanced:document('none'),aggressive:options.aggressive},
      {validate(xml){if(xml===options.aggressive)throw Error('invalid')}});
    assert.equal(result.key,'original');
    assert.equal(result.svg,source);
    assert.equal(result.exact,null);
  }
  assert.throws(()=>selectChecked(input,options,{limits:{...VISUAL_LIMITS,peak:NaN}}),RangeError);
  assert.throws(()=>selectChecked(input,options,{maxSide:0}),RangeError);
});

test('a saving threshold keeps all original bytes when a smaller rewrite is not worthwhile',()=>{
  const xml=sampleSvg;
  const result=automatic(xml);
  const minSaving=Buffer.byteLength(xml)-result.bytes;
  assert(minSaving>0);
  assert.equal(automatic(xml,{minSaving}).svg,result.svg);
  const skipped=automatic(xml,{minSaving:minSaving+1});
  assert.equal(skipped.key,'original');
  assert.equal(skipped.svg,xml);
  assert.equal(skipped.compared,0);
  assert.throws(()=>automatic(xml,{minSaving:0}),RangeError);
});

test('native screening agrees with the full JS reference on boundaries and random unaligned image pairs',()=>{
  let checks=[0,0,0],seed=198
  function random(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296)}
  function check(w,h,peak,edit,expected){
    let len=w*h*4,a=Buffer.alloc(len+3,90).subarray(random(4)),b=Buffer.alloc(len+3,90).subarray(random(4))
    a=a.subarray(0,len);b=b.subarray(0,len)
    for(let i=3;i<len;i+=4)a[i]=b[i]=140
    edit(a,b)
    const {visual:v,changedPixels}=raster.compareImages({data:a,width:w,height:h},{data:b,width:w,height:h})
    const want=!changedPixels?2:Number(v.rms<=VISUAL_LIMITS.rms && v.peak<=peak&&v.localRms<=VISUAL_LIMITS.localRms&&v.hotFraction<=VISUAL_LIMITS.hotFraction)
    if(expected!==undefined) assert.equal(want,expected,JSON.stringify(v))
    let got=pixelVerdict(a,b,w,peak)
    assert.equal(got,want,JSON.stringify({w,h,peak,v,got,want}))
    checks[got]++
  }
  check(513,1,0,()=>{},2)
  check(8,8,0,(a,b)=>a[2]++,0)
  check(20,20,13,(a,b)=>a[2]+=13,1)
  check(21,19,13,(a,b)=>a[2]+=13,0)
  check(20,20,12,(a,b)=>a[2]+=13,0)
  check(20,20,12,(a,b)=>{a[2]+=6;b[3]+=7},0)
  check(20,20,13,(a,b)=>{a[2]+=6;b[3]+=7},1)
  check(64,64,48,(a,b)=>a[2]+=48,1)
  check(64,64,49,(a,b)=>a[2]+=49,0)
  check(9,9,12,(a,b)=>a[a.length-1]+=6,1)
  check(9,9,12,(a,b)=>a[a.length-1]+=7,0)
  check(8,8,12,(a,b)=>a[3]+=12,1)
  check(8,8,12,(a,b)=>{a[3]+=12;a[4]++},0)
  for(let k=0;k<2000;k++){
   let w=random(79)+1,h=random(73)+1,peak=[0,1,12,13,32,255][random(6)]
   check(w,h,peak,(a,b)=>{
     let n=[0,1,4,8,Math.floor(w*h/120),Math.floor(w*h/6)][random(6)]
     for(let i=0;i<n;i++){
       let p=random(w*h)*4
       let dest=random(2)?a:b
       if(k%3===0){
         let alpha=dest[p+3]=random(256)
         for(let c=0;c<3;c++)dest[p+c]=random(alpha+1)
       }else{
         dest[p+random(4)]+=random(2)?random(24):random(4)
       }
     }
   })
  }
  assert(checks.every(n=>n>0));
});
