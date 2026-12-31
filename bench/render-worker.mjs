// High-resolution raster buffers live outside V8's heap. Yield between
// images so native finalizers can run. End the process after a short slice
// regardless of what the JS collector, RSS or external byte counts report.
import {watchChild,checkpoint,limits} from './render-memory.mjs';
import {fork} from 'node:child_process';
import {setImmediate as yieldTurn} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {readFileSync,statfsSync} from 'node:fs';

export const BATCH_SIZE=8;
// Keep font loading and larger optimisation trees in separate processes.
// Preserve input order and cap the transient read at one source at a time.
export function splitBatch(group){
  if(!group.length || group.length>BATCH_SIZE)throw RangeError('Invalid batch size');
  const batches=[];
  let small=[];
  for(const f of group){
    if(f.bytes>=100000 || /<text\b/i.test(readFileSync(f.path,'utf8'))){
      if(small.length)batches.push(small);
      batches.push([f]);
      small=[];
    }else small.push(f);
  }
  if(small.length)batches.push(small);
  return batches;
}
const MiB=1024*1024;
export function singleWorker(env=process.env) {
  if(env.SVG_WORKERS!=null && env.SVG_WORKERS!=='1')
    throw Error('High-resolution checks run one process at a time. Unset SVG_WORKERS.');
  return 1;
}
export function guardMemory(memory=process.memoryUsage(),peakKiB=process.resourceUsage().maxRSS) {
  if(memory.rss>=limits.rss || memory.external>=limits.external || peakKiB*1024>=limits.rss || memory.peakFootprint>=limits.footprint)
    throw Error('Stopped at the renderer memory limit. No automatic retry.');
}
export function guardDisk(stats=statfsSync('.')) {
  if(stats.bavail*stats.bsize<4*1024*MiB)
    throw Error('Stopped because the project disk has less than 4 GiB free.');
}
export async function boundedMap(items,task,observations){
  if(!items.length || items.length>BATCH_SIZE)throw RangeError('Invalid renderer batch length');
  const results=[];
  for(const item of items){
    guardMemory();
    results.push(await task(item));
    const measured=checkpoint();
    guardMemory(measured);
    await yieldTurn();
    if(typeof global.gc==='function')global.gc();
    await yieldTurn();
    const settled=checkpoint();
    guardMemory(settled);
    if(observations)observations.push({measured,settled});
  }
  return results;
}
let active=false;
export async function isolated(script,args,timeout=30000,measure){
  singleWorker();
  guardDisk();
  if(active)throw Error('Concurrent render workers are disabled.');
  active=true;
  try {
    return await new Promise((resolve,reject)=>{
      const child=fork(fileURLToPath(script),['--worker',...args.map(String)],{
        execArgv:['--expose-gc','--max-old-space-size=128'],
        stdio:['ignore','inherit','inherit','ipc']});
      let data,failure;
      const stop=reason=>{failure??=Error(reason);child.kill('SIGKILL')};
      const endWatch=watchChild(child,stop,measure);
      const timer=setTimeout(()=>stop('Renderer time limit exceeded.'),timeout);
      const cancel=()=>stop('Renderer cancelled.');
      const signals=['SIGINT','SIGTERM','SIGHUP'];
      for(const name of signals)process.once(name,cancel);
      process.once('exit',cancel);
      child.on('message',msg=>{
        if(measure && Number.isInteger(msg?.progress)){
          measure.currentFile=msg.progress;
          return;
        }
        data=msg;
      });
      child.once('error',error=>{failure=error});
      child.once('close',(code,signal)=>{
        endWatch();
        clearTimeout(timer);
        for(const name of signals)process.off(name,cancel);
        process.off('exit',cancel);
        if(failure || code!==0 || signal || !data)
          reject(failure??Error('Renderer stopped ('+(signal??code)+'). No automatic retry.'));
        else resolve(data);
      });
    });
  }finally{active=false}
}
export function workerOnly() {
  if(!process.send || !process.connected || typeof global.gc!=='function')
    throw Error('Renderer requires a supervising process.');
  process.once('disconnect',()=>process.exit(1));
}

export function finishWorker(value) {
  process.send(value,error=>process.exit(error?1:0));
}
