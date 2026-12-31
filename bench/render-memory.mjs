// macOS rusage_info_v4 as defined in <sys/resource.h>. The parent polls
// the child even while its JS event loop is blocked inside a native renderer.
// phys_footprint includes compressed memory. RSS is a separate measurement.
import koffi from 'koffi';
const usage=process.platform==='darwin' ? koffi.load('/usr/lib/libSystem.B.dylib')
  .func('int proc_pid_rusage(int pid, int flavor, void *buffer)') : null;
const data=Buffer.alloc(512);
const read=offset=>Number(data.readBigUInt64LE(offset));
const MiB=2**20;
export const limits={rss:384*MiB,footprint:320*MiB,combinedRss:512*MiB,external:192*MiB};
export function memoryOf(pid=process.pid){
  if(!usage)throw Error('Physical footprint collection requires macOS.');
  if(usage(pid,4,data)){
    const errno=koffi.errno();
    if(errno===3 && pid!==process.pid)return null; // process exited between polls
    throw Error('Could not read renderer memory (errno '+errno+').');
  }
  return {rss:read(64),footprint:read(72),peakFootprint:read(240)};
}
export function checkpoint(){
  const {rss,external,heapUsed}=process.memoryUsage();
  return {rss,external,heapUsed,peakRss:process.resourceUsage().maxRSS*1024,
    ...(usage?memoryOf():{})};
}
export function checkPair(parent,child) {
  if(child.rss>=limits.rss || child.peakFootprint>=limits.footprint ||
     parent.rss+child.rss>=limits.combinedRss)
    throw Error('Renderer memory limit reached in the supervising process.');
}
export function watchChild(child,stop,measure){
  if(!usage)return ()=>{};
  const stats={samples:0,maxGapMs:0,peakRss:0,peakFootprint:0,combinedRss:0,combinedFootprint:0};
  let last=null;
  function sample(){
    if(child.exitCode!==null || child.signalCode!==null || child.killed)return;
    try{
      const w=memoryOf(child.pid);
      if(!w)return;
      const p=memoryOf();
      const now=performance.now();
      if(last!==null)stats.maxGapMs=Math.max(stats.maxGapMs,now-last);
      last=now;
      stats.samples++;
      stats.peakRss=Math.max(stats.peakRss,w.rss);
      stats.peakFootprint=Math.max(stats.peakFootprint,w.peakFootprint);
      stats.combinedRss=Math.max(stats.combinedRss,w.rss+p.rss);
      stats.combinedFootprint=Math.max(stats.combinedFootprint,w.footprint+p.footprint);
      checkPair(p,w);
    }catch(e){stop(e.message)}
  }
  const timer=setInterval(sample,5);
  sample();
  return ()=>{
    clearInterval(timer);
    if(measure)Object.assign(measure,stats,{pid:child.pid});
  };
}
