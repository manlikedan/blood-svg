// Generate native Blood candidates from the same original, then screen in
// increasing byte order. No filename, corpus statistics or saved scores enter
// this decision. A larger candidate cannot beat a passing smaller candidate.
import {nativeCandidates,nativePlan} from './native.mjs';
import {raster, VISUAL_LIMITS} from './large-render.mjs';
import {createGate} from './auto-render.mjs';
import {features} from './equivalent.mjs';
import {createHash} from 'node:crypto';

// These proposals require exact pixels, even when another mode emits
// the same SVG and may accept a visual match.
const requiresExact=key=>key==='blood'||key==='logo'||key==='precise'||key==='outline'||key==='lean';

export function selectChecked(source,outputs,options){
  return choose(source,outputs,undefined,options);
}

function choose(source,outputs,plan,{maxSide=128,limits=VISUAL_LIMITS,validate,review=false,minSaving=1,trace,geometry=false,fast=false}={}) {
  if(typeof source!=='string'||!source.length)throw TypeError('Expected an SVG string');
  if(maxSide!==128 && maxSide!==256)throw RangeError('Expected 128 or 256 for maxSide');
  if(!Number.isSafeInteger(minSaving)||minSaving<1)throw RangeError('minSaving must be a positive integer');
  raster.validateLimits(limits);
  const sizes=maxSide===128?[128,256,512,1024]:[256,512,1024];
  const input=Buffer.byteLength(source);
  const modes=plan?.modes??Object.keys(outputs);
  const candidates=modes.map((key,i)=>{
    const bytes=plan?plan.bytes[i]:Buffer.byteLength(outputs[key]);
    return {key,bytes,status:!bytes?'failed':bytes>=input?'no-saving':input-bytes<minSaving?'below-minimum':'skipped'};
  });
  const ranked=plan?plan.rank.map(i=>candidates[i]).filter(c=>c.status==='skipped'):
    candidates.filter(c=>c.status==='skipped').sort((a,b)=>a.bytes-b.bytes);
  const identity=c=>plan?plan.aliases[modes.indexOf(c.key)]:outputs[c.key];
  const result={key:'original',svg:source,bytes:input,exact:null,sizes,candidates,compared:0,proof:false};
  if(!ranked.length)return result;
  const seen=new Map();
  const gate=createGate(source,sizes,limits,trace);
  try {
    for(const entry of ranked){
      const {key,bytes}=entry,id=identity(entry),svg=plan?plan.svg(id):outputs[key];
      let status=seen.get(id);
      if(!status){
        try{validate?.(svg)}
        catch{entry.status='failed';seen.set(id,'failed');continue}
        result.compared++;
        trace?.('candidate-start',{key,bytes});
        // A distinct fallback will reuse the original rasters. For a
        // speculative rewrite, finish resvg first before building Cairo state.
        const speculative=(key==='aggressive'||key==='joined'||key==='logo'||key==='precise'||key==='outline'||key==='lean') &&
          ranked.some(other=>other.bytes>=bytes && identity(other)!==id && other.status==='skipped');
        // An exact-only candidate may reject at the first different byte
        // unless a less restrictive mode shares its underlying verdict.
        const exactOnly=requiresExact(key) &&
          !ranked.some(other=>!requiresExact(other.key) && identity(other)===id);
        status=gate.check(svg,key,speculative,exactOnly,geometry && !review,fast && geometry && !review);
        if(status==='static'||status==='resvg'||status==='cairo'){
          result.proof=true;
          trace?.('geometry-proof',{key,bytes,method:'fast-static-v1',route:status,arithmetic:true,closure:false,
            features:features(source),hash:createHash('sha256').update(svg).digest('hex')});
          status='exact';
        }else if(status==='proof'||status==='arithmetic'||status==='closure'){
          result.proof=true;
          trace?.('geometry-proof',{key,bytes,method:'static-v5',arithmetic:status!=='proof',closure:status==='closure',features:features(source),hash:createHash('sha256').update(svg).digest('hex')});
          status='exact';
        }
        trace?.('candidate-end',{key,status});
        seen.set(id,status);
      }
      // Cache the underlying verdict, not the stricter exact-only acceptance
      // rule. Another mode may have produced the same bytes.
      entry.status=requiresExact(key) && status==='visual'?'failed':status;
      if(result.key==='original' && (entry.status==='exact'||entry.status==='visual')){
        Object.assign(result,{key,svg,bytes,exact:status==='exact'});
        if(!review)break;
      }
    }
  }finally{gate.close()}
  return result;
}

export function automatic(source,options){
  return selectChecked(source,nativeCandidates(source,options?.trace),{geometry:true,...options});
}

// Explicit opt-in. Review and --full-checks bypass every proof.
export function fastAutomatic(source,options){
  const plan=nativePlan(source,options?.trace);
  return choose(source,plan?null:nativeCandidates(source,options?.trace),plan,{geometry:true,...options,fast:true});
}
