// A synchronous, per-source raster session. Only the reference is retained
// across candidates. No decision, parsed artwork or image is cached across files.
import {pixelVerdict} from './native.mjs';
import {Resvg} from '@resvg/resvg-js';
import {raster, VISUAL_LIMITS} from './large-render.mjs';
import {verifier} from './equivalent.mjs';

const {openRsvg, dimensionsFromRsvg, viewportFor, renderRsvg, unref, intrinsicCheck, isBlank}=raster;

// Bounded worker-local storage, cleared before each Cairo draw. The reference
// slots remain distinct from the candidate slot until the session is closed.
let pool=[];
function slot(scratch,i,view) {
  const length=view.width*view.height*4;
  if(!scratch[i] || scratch[i].length<length)scratch[i]=Buffer.allocUnsafeSlow(length);
  return scratch[i];
}
function scene(svg,mode,side){
  return new Resvg(svg,{fitTo:{mode,value:side},font:{loadSystemFonts:/<text\b/i.test(svg)}});
}
function firstScene(svg,side){
  const parsed=scene(svg,'width',side);
  const {width,height}=parsed;
  if(!(width>0 && height>0 && Number.isFinite(width+height)))throw Error('Invalid viewport');
  const mode=width>=height?'width':'height';
  return {width,height,mode,parsed:mode==='width'?parsed:scene(svg,mode,side)};
}
function image(parsed){
  const r=parsed.render();
  return {width:r.width,height:r.height,data:r.pixels};
}
function pixels(a,b,limits,exactOnly){
  if(a.width!==b.width || a.height!==b.height)return 0;
  // V8 hands full-buffer equality to the platform implementation. Retain
  // the exact same native threshold test for every non-identical pair.
  if(Buffer.isBuffer(a.data)){
    if(a.data.equals(b.data))return 2;
    if(exactOnly)return 0;
  }
  if(limits.rms===VISUAL_LIMITS.rms && limits.localRms===VISUAL_LIMITS.localRms &&
     limits.hotFraction===VISUAL_LIMITS.hotFraction){
    return pixelVerdict(a.data,b.data,a.width,limits.peak);
  }
  const c=raster.compareImages(a,b);
  if(!c.changedPixels)return 2;
  return Object.keys(VISUAL_LIMITS).every(k=>c.visual[k]<=limits[k])?1:0;
}

// Small differences in path rounding can move a painted edge to a different
// coverage sample on another build of resvg. For standalone, filled, curved
// path drawings with fine decimals require identical pixels in both engines.
// No filename, platform or benchmark-specific exceptions enter the decision.
export function needsExactCurves(svg){
  if(!/<path\b/.test(svg) || /<(?!\/?(?:svg|path|title|desc)\b)[a-z]/i.test(svg) ||
     /\sstroke\s*=/.test(svg))return false;
  for(const m of svg.matchAll(/\sd\s*=\s*(["'])([^"']*)\1/g)){
    if(/[aAcCqQsStT]/.test(m[2]) && /\.\d{3}/.test(m[2]))return true;
  }
  return false;
}

// This operates only on the bounded renderer serialization after exact
// decimal geometry (including the pen after every Z) and paint have matched.
// Normalize only terminal closures on unstroked, absolute contours. Retain
// every other coordinate and every paint, reference and transform verbatim.
export function fillTree(xml){
  if(xml.length>262144)return xml;
  return xml.replace(/<path [^<>]*\/>/g,tag=>{
    if(!tag.includes(' stroke="none" '))return tag;
    return tag.replace(/ d="(M [MLCQA0-9eE.+ Z-]+)"/,(_,d)=>{
      const parts=d.slice(2).split(' M ');
      for(let j=0;j<parts.length;j++){
        let part=parts[j];
        if(part.endsWith(' Z'))part=part.slice(0,-2);
        const start=/^([-+.0-9eE]+ [-+.0-9eE]+) /.exec(part);
        if(start){
          const line=' L '+start[1];
          if(part.endsWith(line) && part.length>line.length+start[1].length)
            part=part.slice(0,-line.length);
        }
        parts[j]=part;
      }
      return ' d="M '+parts.join(' M ')+'"';
    });
  });
}

// resvg serializes arcs as absolute Béziers. Treat every printed number as
// an opaque token (including signs and exponents). Explicitly add the
// implicit fill edge. Only the cut between directed edges may change.
function sceneEdges(part){
  if(part.endsWith(' Z'))part=part.slice(0,-2);
  const words=part.split(' '),edges=[];
  if(words.length>32768)return;
  const scalar=s=>/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(+s);
  if(!scalar(words[0])||!scalar(words[1]))return;
  const point=i=>words[i]+' '+words[i+1];
  const start=point(0);
  let last=start;
  for(let i=2;i<words.length;){
    const cmd=words[i],n=cmd==='L'?2:cmd==='Q'?4:cmd==='C'?6:0;
    if(!n||i+n>=words.length)return;
    for(let j=i+1;j<=i+n;j++)if(!scalar(words[j]))return;
    edges.push(words.slice(i,i+n+1).join(' '));
    last=point(i+n-1);
    i+=n+1;
  }
  if(!edges.length)return;
  if(last!==start)edges.push('L '+start);
  return edges;
}

// Search the doubled sequence in linear time even on repeated vertices.
function sameCycle(a,b){
  if(!a||!b||a.length!==b.length)return false;
  const n=a.length,back=new Uint32Array(n);
  for(let i=1,j=0;i<n;i++){
    while(j && a[j]!==a[i])j=back[j-1];
    if(a[j]===a[i])j++;
    back[i]=j;
  }
  for(let i=0,j=0;i<2*n-1;i++){
    const edge=b[i%n];
    while(j && a[j]!==edge)j=back[j-1];
    if(a[j]===edge && ++j===n)return true;
  }
  return false;
}

// Only called after exact decimal path and paint equivalence. Never use
// the renderer serialization by itself, or compare reordered subpaths.
export function sameFillScene(a,b){
  if(!a.startsWith('<svg ')||a.length>262144||b.length>262144)return false;
  const left=[],right=[];
  const frame=(text,paths)=>text.replace(/<path [^<>]*\/>/g,tag=>{
    if(!tag.includes(' stroke="none" '))return tag;
    return tag.replace(/ d="(M [MLCQ0-9eE.+ Z-]+)"/,(_,d)=>{
      paths.push(d.slice(2));
      return ' d=""';
    });
  });
  if(frame(a,left)!==frame(b,right)||!left.length||left.length!==right.length)return false;
  for(let i=0;i<left.length;i++){
    if(left[i]===right[i])continue;
    const u=left[i].split(' M '),v=right[i].split(' M ');
    if(u.length!==v.length)return false;
    for(let j=0;j<u.length;j++){
      if(u[j]!==v[j]&&!sameCycle(sceneEdges(u[j]),sceneEdges(v[j])))return false;
    }
  }
  return true;
}

export function createGate(source,sizes,limits,trace) {
  const refs=[],views=[];
  let prove;
  // An unavailable journal must abort the job. It is not a visual rejection.
  let recording=false;
  function mark(event,details){
    if(!trace)return;
    recording=true;
    trace(event,details);
    recording=false;
  }
  function render(renderer,key,side,draw){
    mark('render-start',{renderer,key,side});
    const output=draw();
    mark('render-end',{renderer,key,side,width:output.width,height:output.height});
    return output;
  }
  // A validator may itself run Auto. Never lend a live session's reference
  // buffers to a nested invocation.
  const scratch=pool;
  pool=[];
  let handle,dimensions,first,broken=false;
  const strictCurves=needsExactCurves(source);
  // Demand-load each renderer separately. A rejected resvg candidate
  // cannot consume a Cairo surface for a size it never passed.
  function reference(i,renderer){
    const ref=refs[i]??={};
    if(ref[renderer])return ref[renderer];
    const side=sizes[i];
    try {
      let data;
      if(renderer==='resvg'){
        if(!first){
          mark('parse',{renderer,key:'original',side});
          first=firstScene(source,side);
        }
        data=render(renderer,'original',side,()=>image(i===0?first.parsed:scene(source,first.mode,side)));
        if(i===0 && source.length>32768)first.parsed=null;
      }else{
        if(!handle){
          mark('parse',{renderer,key:'original',side});
          handle=openRsvg(source,'source').handle;
          dimensions=dimensionsFromRsvg(handle,'source');
        }
        const view=views[i]=viewportFor(dimensions,side);
        data=render(renderer,'original',side,()=>renderRsvg(handle,view,slot(scratch,i,view)));
      }
      if(isBlank(data))throw Error('Blank source');
      return ref[renderer]=data;
    }catch(error){
      if(recording)throw error;
      mark('source-error',{renderer,side,message:error.message});
      broken=true;
      return null;
    }
  }
  return {
    check(svg,key='candidate',speculative=false,exactOnly=false,geometry=false,fast=false){
      if(broken)return 'unscored';
      let other,candidate,exact=true,closure=false;
      try {
        // Require nonblank source rasters, matching dimensions and identical
        // pixels in both engines at base size even with a structural proof.
        // Failure to recognise a drawing falls through to every larger size.
        // A polygon expressed as an instanced path can differ in Cairo at
        // high zoom even when the mathematical coordinates agree. Screen
        // primitive conversions and inherited stroke rewrites at every size.
        const directPath=key!=='lean' || !/<(?!\/?(?:svg|path|title|desc)\b)[a-z]|\sstroke(?:-|\s*=)/i.test(source);
        let proof=geometry && directPath && !/<(?:polygon|polyline)\b/.test(source) &&
          (prove??=verifier(source)).inspect(svg,key==='lean',fast);
        if(proof==='static')return 'static';
        // The cyclic proof excludes arcs, and the normal Lean proof excludes
        // groups and strokes. Try the stricter, ordered drawing comparison
        // here without rotating any path. Also require resvg's actual scene
        // below. Every librsvg size is still checked for this route.
        if(fast && geometry && key==='lean' && !proof &&
           (!directPath || /\sd\s*=\s*["'][^"']*[aA]/.test(source)) &&
           !/<(?:polygon|polyline)\b/.test(source) &&
           (prove??=verifier(source)).inspect(svg,false))proof='resvg';
        // A rotated arc cannot pass on endpoints alone. Require the
        // renderer's own directed edges as well as base pixels, then
        // check all librsvg sizes. If that comparison fails, only the
        // independent arc-free double proof may shorten the Cairo ladder.
        const assist=fast && geometry && key==='lean' && !proof
          && (prove??=verifier(source)).assisted(svg);
        if(assist)proof='resvg';
        speculative=!proof && (speculative || (strictCurves && key==='balanced'));
        // With binary64 drift, finish every librsvg comparison first. A
        // non-exact result still needs every resvg size for a visual pass.
        let split=proof==='split'||proof==='resvg';
        for(let step=0;step<2*sizes.length;step++){
          const i=split?(step===0?0:step<=sizes.length?step-1:step-sizes.length):
            speculative?step%sizes.length:step>>1;
          const firstEngine=split?step===0||step>sizes.length:speculative?step<sizes.length:step%2===0;
          const side=sizes[i];
          if(firstEngine){
            const a=reference(i,'resvg');
            if(!a)return 'unscored';
            if(i===0){
              mark('parse',{renderer:'resvg',key,side});
              candidate=scene(svg,first.mode,side);
              if(intrinsicCheck(first,candidate).changedPixels)return 'failed';
              if(proof==='tree'||split){
                // Require equality of resvg's own parsed scene, including
                // all commands, paints and transforms. Never compare text
                // alone. Exact decimal geometry and base pixels are required.
                try{
                  const tree=first.tree??=first.parsed.toString();
                  const proposed=candidate.toString();
                  if(!tree.startsWith('<svg '))proof=false;
                  else if(tree!==proposed){
                    closure=(first.filled??=fillTree(tree))===fillTree(proposed);
                    if(!closure){
                      const extra=assist || (fast && geometry && proof==='tree' && prove.assisted(svg));
                      if(extra && sameFillScene(tree,proposed)){
                        proof='resvg';
                        split=true;
                      }else if(extra==='double'){
                        proof='cairo';
                        split=false;
                        speculative=true;
                      }else proof=false;
                    }
                  }
                }catch{proof=false}
              }
            }
            const ra=render('resvg',key,side,()=>image(i===0?candidate:scene(svg,first.mode,side)));
            if(i===0)candidate=null;
            const p=pixels(a,ra,limits,strictCurves||exactOnly);
            mark('compare',{renderer:'resvg',key,side,verdict:p,strictCurves});
            if(!p || p===1 && (strictCurves || exactOnly || isBlank(ra)))return 'failed';
            if(p!==2)exact=false;
            continue;
          }
          const b=reference(i,'librsvg');
          if(!b)return 'unscored';
          if(i===0){
            mark('parse',{renderer:'librsvg',key,side});
            other=openRsvg(svg,'candidate').handle;
            if(intrinsicCheck(dimensions,dimensionsFromRsvg(other,'candidate')).changedPixels)return 'failed';
          }
          const view=views[i];
          const rb=render('librsvg',key,side,()=>renderRsvg(other,view,slot(scratch,sizes.length,view)));
          const q=pixels(b,rb,limits,strictCurves||exactOnly);
          mark('compare',{renderer:'librsvg',key,side,verdict:q,strictCurves});
          if(!q || q===1 && (strictCurves || exactOnly || isBlank(rb)))return 'failed';
          if(q!==2)exact=false;
          if(proof && exact && i===(split?sizes.length-1:0)){
            if(proof==='resvg'||proof==='cairo')return proof;
            if(split)mark('arithmetic-split',{key,renderer:'librsvg',sizes});
            return closure?'closure':proof==='proof'?'proof':'arithmetic';
          }
        }
        return exact?'exact':'visual';
      }catch(error){
        if(recording)throw error;
        mark('candidate-error',{key,message:error.message});
        return 'failed';
      }
      finally{if(other)unref(other)}
    },
    close(){if(handle)unref(handle);handle=null;first=null;broken=true;pool=scratch;}
  };
}
