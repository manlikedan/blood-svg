import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assess} from '../bench/full/raw-quality.mjs';

const sizes = [128,256,512,1024];
const art = (paint='#324960',w=16,h=24) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 16 24">'+
  '<rect width="16" height="24" fill="'+paint+'"/></svg>';
const source = art();
const result = (status,checks,first=null) => ({status,checks,first});

test('every distinct raw output gets all checks, including a larger file and a clear failure', async () => {
  const outputs = {blood:source, balanced:art('#324961'), aggressive:art('#fff'),
    smallest:art('#fff'), oxvg:source.replace('><rect', '>    <rect')};
  const log = [];
  let collections = 0;
  const got = await assess(source,outputs,sizes,(event,d) => log.push({event,...d}),
                           async () => { collections++; });
  assert.deepEqual(got,{
    blood:result('exact',8), balanced:result('visual',8),
    aggressive:result('failed',8,'resvg:128:pixels'),
    smallest:result('failed',8,'resvg:128:pixels'), oxvg:result('exact',8)
  });
  assert.notEqual(got.aggressive,got.smallest);
  assert.deepEqual(log.slice(0,2),[
    {event:'alias',key:'blood',from:'original'},
    {event:'alias',key:'smallest',from:'aggressive'}
  ]);
  assert(collections>0);
  for(const side of sizes)for(const renderer of ['resvg','librsvg']){
    const at = log.filter(t => t.renderer===renderer && t.side===side);
    for (const event of ['render-start','render-end']) {
      assert.deepEqual(at.filter(t=>t.event===event).map(t=>t.key),
                       ['original','balanced','aggressive','oxvg']);
    }
    for (const d of at.filter(t=>t.event==='render-end')) {
      assert.equal(d.height,side);
      assert(d.width>0 && d.width<side);
    }
    assert.deepEqual(at.filter(t=>t.event==='compare').map(t=>t.verdict),[1,0,2]);
  }
});

test('intrinsic changes, blank candidates and parser errors never become fallback successes',async()=>{
  const log = [];
  const got = await assess(source,{
    blood:art('#324960',32,48), balanced:art('none'), aggressive:'<svg',
    smallest:source,oxvg:source
  },sizes.slice(1),(event,d)=>log.push({event,...d}));
  assert.deepEqual(got.blood,result('failed',6,'resvg:256:intrinsic'));
  assert.deepEqual(got.balanced,result('failed',6,'resvg:256:blank'));
  assert.equal(got.aggressive.status,'failed');
  assert.equal(got.aggressive.first,'resvg:256:error');
  assert.deepEqual(got.smallest,result('exact',6));
  assert.deepEqual(got.oxvg,result('exact',6));
  assert.equal(log.filter(t=>t.event==='intrinsic-mismatch' && t.key==='blood').length,6);
  assert(log.some(t=>t.event==='candidate-error' && t.key==='aggressive'));
});

test('blank or unreadable originals leave even aliases unscored',async()=>{
  for(const input of [art('none'),'<svg']){
    const events=[];
    const outputs={blood:input,balanced:source,aggressive:source,smallest:input,oxvg:source};
    const got=await assess(input,outputs,sizes,(event,d)=>events.push({event,...d}));
    assert.deepEqual(Object.keys(got),Object.keys(outputs));
    for(const r of Object.values(got))assert.deepEqual(r,result('unscored',0,'resvg:128:source'));
    assert.equal(events.at(-1).event,'source-error');
    assert.equal(events.at(-1).key,'original');
    assert(!events.some(t=>t.event==='compare'));
  }
});

test('exactly matching raw inputs still check the original at every size',async()=>{
  const events=[];
  const got=await assess(source,{blood:source,oxvg:source},sizes,(event,d)=>events.push({event,...d}));
  assert.deepEqual(got,{blood:result('exact',8),oxvg:result('exact',8)});
  assert.equal(events.filter(t=>t.event==='render-end' && t.key==='original').length,8);
  assert(!events.some(t=>t.event==='compare'));
});

test('journal or memory guard errors abort the audit',async()=>{
  for(const stop of ['render-start','render-end','compare','candidate-error']){
    const output=stop==='candidate-error'?'<svg':art('#111');
    await assert.rejects(assess(source,{blood:output},[128],event=>{
      if(event===stop)throw Error('journal unavailable');
    }),/journal unavailable/);
  }
  await assert.rejects(assess(source,{oxvg:source},[128],undefined,
    async()=>{throw Error('memory stop')}),/memory stop/);
  await assert.rejects(assess(source,{blood:source},[1025]),/sizes/);
});
