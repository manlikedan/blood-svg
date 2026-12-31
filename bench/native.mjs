import koffi from 'koffi';
import { fileURLToPath } from 'node:url';
import { MAX_SVG_BYTES } from '../lib/static-svg.mjs';
function checkedSource(source) {
  if (typeof source!=='string') throw new TypeError('Expected an SVG string');
  const bytes=Buffer.byteLength(source);
  if (!bytes || bytes>MAX_SVG_BYTES) throw new RangeError('SVG exceeds the input limit or is empty');
  return bytes;
}
const ext = process.platform === 'darwin' ? 'dylib' : 'so';
const lib = koffi.load(fileURLToPath(new URL('../bin/libsvgopt.' + ext, import.meta.url)));
const minify = lib.func('uint64_t svgopt_minify_mode(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity, uint8_t mode)');
export const MODES = Object.freeze(['lossless','balanced','aggressive']);
const trap = lib.func('int32_t blood_last_trap_code(void)');
const trapMessage = lib.func('const char *blood_last_trap_msg(void)');

export function optimise(source, mode = 'lossless') {
  const id = MODES.indexOf(mode);
  if (id === -1) throw new RangeError('Invalid Blood mode: ' + mode);
  checkedSource(source);
  const input = Buffer.from(source, 'utf8');
  const output = Buffer.allocUnsafe(input.byteLength);
  const written = Number(minify(input, input.length, output, output.length, id));
  if (!written || written > output.length) {
    if (trap()) throw Error('Blood trap: ' + trapMessage());
    throw Error('Invalid input or output capacity exceeded');
  }
  return output.toString('utf8',0,written);
}

// Both inputs are read-only slices. Renderers produce premultiplied RGBA
// or BGRA with the alpha byte last. The native checker treats RGB identically.
const comparePixels = lib.func('uint64_t svgopt_pixels(const uint8_t *a, size_t an, const uint8_t *b, size_t bn, uint64_t width, uint64_t peak)');
export function pixelVerdict(a,b,width,peak) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) ||
      a.length>64*1024*1024 || b.length!==a.length || !Number.isSafeInteger(width) || width<1 ||
      !Number.isFinite(peak) || peak<0 || peak>255) return 0;
  const verdict=Number(comparePixels(a,a.length,b,b.length,width,Math.floor(peak)));
  if(!verdict && trap())throw Error('Blood trap: '+trapMessage());
  return verdict;
}

// The three published modes are stable. Auto can also try unscaled decimal
// paths and joined siblings. All proposals must pass the ordinary gate.
const sameGrid = lib.func('uint64_t svgopt_same_grid(const uint8_t *src, size_t n)');
const compact = lib.func('uint64_t svgopt_compact(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');
const join = lib.func('uint64_t svgopt_join(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');
const logo = lib.func('uint64_t svgopt_logo(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');
const precise = lib.func('uint64_t svgopt_precise(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');

const outline = lib.func('uint64_t svgopt_outline(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');

const lean = lib.func('uint64_t svgopt_lean(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');
// Older builds still have the complete svgopt_lean entry point.
let finishLean;
try {
  finishLean=lib.func('uint64_t svgopt_finish_lean(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity)');
} catch(error) {
  if(!String(error).includes('svgopt_finish_lean')) throw error;
}

// In scan(), modes 6 and 7 differ only at lean_path under logo_trim.
// These tokens suppress logo_trim on both scans, including the style
// fallback. Exclude cases where scan could receive a rewritten document.
function shareOutline(source){
  return (source.includes('stroke') || source.includes('url(') || source.includes('<style')) &&
    !source.includes('flex:none') && !source.includes('enable-background:new ');
}


export function nativeCandidates(source,trace){
  checkedSource(source);
  const input=Buffer.from(source), out=Buffer.allocUnsafe(input.length);
  const outputs={};
  function candidate(key,src,fn,mode){
    trace?.('optimise-start',{key});
    const written=Number(mode===undefined?fn(src,src.length,out,out.length):fn(src,src.length,out,out.length,mode));
    if(!written || written>src.length){
      if(trap()) throw Error('Blood trap: '+trapMessage());
      throw Error('Invalid native candidate');
    }
    outputs[key]=out.toString('utf8',0,written);
    trace?.('optimise-end',{key,bytes:written});
  }
  candidate('blood',input,minify,0);
  candidate('balanced',input,minify,1);
  if(Number(sameGrid(input,input.length))===1){
    outputs.aggressive=outputs.balanced;
    trace?.('optimise-reuse',{key:'aggressive',from:'balanced',bytes:Buffer.byteLength(outputs.balanced)});
  }else candidate('aggressive',input,minify,2);
  if(source.includes('<path') && ((source.includes('.') && (outputs.balanced!==outputs.blood ||
      outputs.balanced!==outputs.aggressive || (source.includes('stroke') && source.includes('fill=')))) ||
      source.includes('<g transform='))){
    candidate('compact',input,compact);
  }
  const base=outputs.compact??outputs.balanced;
  if(base.includes('<path ') && (base.includes('/><path ') || base.includes('<g '))){
    candidate('joined',Buffer.from(base),join);
  }
  const mask=optionalModes(source);
  if(mask&32)candidate('logo',input,logo);
  if(mask&64)candidate('precise',input,precise);
  if(mask&128)candidate('outline',input,outline);
  if(mask&256){
    if(outputs.outline!==undefined && shareOutline(source)){
      if(!outputs.outline.includes('stroke-')){
        trace?.('optimise-start',{key:'lean'});
        outputs.lean=outputs.outline;
        trace?.('optimise-end',{key:'lean',bytes:Buffer.byteLength(outputs.lean)});
      }else if(finishLean){
        candidate('lean',Buffer.from(outputs.outline),finishLean);
      }else candidate('lean',input,lean);
    }else candidate('lean',input,lean);
  }
  return outputs;
}

// Fixed ABI ids 5..8. The same syntax filters feed both implementations.
function optionalModes(source){
  let mask=0;
  if(source.includes('<path') && (source.includes('Gradient') || source.includes('flex:none') || source.includes('font-variant-') ||
     /\stransform\s*=\s*["'](?:matrix|translate|rotate|scale)\s*\(/.test(source) ||
     (/\.\d{3}/.test(source) && !source.includes('stroke=') && !source.includes('<text')))){
    mask|=32;
    if(/\sd\s*=\s*["'][^"']*(?:[CcQqTt]|[Zz]\s*[Mm])/.test(source))
      mask|=64;
  }
  // Static filled outlines and local paint servers. Use geometry and
  // attribute syntax only. No asset names enter candidate selection.
  if(source.includes('<path') && !/<(?:text|script|animate|foreignObject)\b/.test(source) &&
     (/\s(?:gradientUnits|gradientTransform|style)\s*=/.test(source) ||
       source.includes(' fill=') && source.indexOf(' fill=')!==source.lastIndexOf(' fill=') ||
       /\sd\s*=\s*["'][^"']*\.\d{2}/.test(source) &&
         (!/\sstroke\s*=/.test(source) || /(?:\sfill=|[CcQq]\s*[-.\d])/.test(source))))
    mask|=128;
  if(!/<(?:text|script|animate|foreignObject)\b/.test(source) &&
     (/\sstroke-(?:width|linecap|linejoin)\s*=/.test(source) ||
      source.includes('<path') && /\sd\s*=\s*["'][^"']*[zZ]/.test(source)))
    mask|=256;
  return mask;
}

const keys=['blood','balanced','aggressive','compact','joined','logo','precise','outline','lean'];
let generate;
try{
  generate=lib.func('uint64_t svgopt_candidates(const uint8_t *src, size_t n, uint8_t *dst, size_t capacity, uint64_t mask)');
}catch(error){
  if(!String(error).includes('svgopt_candidates'))throw error;
}

// Keep the arena local to this input. Decode only proposals that actually
// reach the gate and reuse decoded text for all aliases, even during review.
export function nativePlan(source,trace){
  if(checkedSource(source)>512*1024 || !generate)return null;
  const input=Buffer.from(source), packet=Buffer.allocUnsafe(64+9*input.length);
  const mask=optionalModes(source);
  trace?.('plan-start',{mask});
  const length=Number(generate(input,input.length,packet,packet.length,mask));
  if(!length && trap())throw Error('Blood trap: '+trapMessage());
  const invalid=()=>{throw Error('Invalid native candidate packet')};
  if(!length || length>packet.length)invalid();
  const count=packet[0];
  if(count<3||count>9||length<1+7*count||length>packet.length)invalid();
  let offset=1+7*count,previous=-1,permutation=0,flags=0;
  const modes=[],aliases=[],bytes=[],rank=[],starts=[],decoded=[];
  for(let i=0;i<count;i++){
    const at=1+7*i,id=packet[at],alias=packet[at+1],idx=packet[at+2],n=packet.readUInt32LE(at+3);
    if(id<=previous||id>8||(i<3&&id!==i)||!n||n>input.length||idx>=count||permutation&(1<<idx))invalid();
    if(alias>i||alias<i&&(aliases[alias]!==alias||bytes[alias]!==n))invalid();
    previous=id;
    permutation|=1<<idx;
    if(id>=5)flags|=1<<id;
    modes.push(keys[id]);aliases.push(alias);bytes.push(n);rank.push(idx);
    starts.push(offset);
    if(alias===i)offset+=n;
  }
  if(offset!==length||flags!==mask)invalid();
  for(let i=1;i<count;i++){
    const a=rank[i-1],b=rank[i];
    if(bytes[a]>bytes[b]||bytes[a]===bytes[b]&&a>b)invalid();
  }
  trace?.('plan-end',{modes:[...modes],bytes:[...bytes],aliases:[...aliases],rank:[...rank]});
  return {modes,bytes,aliases,rank,svg(index){
    if(!Number.isInteger(index)||index<0||index>=count)throw new RangeError('Invalid candidate index');
    const i=aliases[index];
    return decoded[i]??=packet.toString('utf8',starts[i],starts[i]+bytes[i]);
  }};
}

// Explicitly unchecked. This exposes the first proposal that Fast Auto
// would test, without importing a renderer or using the result of a test.
export function smallestUnchecked(source){
  const bytes=checkedSource(source);
  const plan=nativePlan(source);
  if(plan){
    const first=plan.rank[0];
    return plan.bytes[first]<bytes?plan.svg(first):source;
  }
  let best=source,n=bytes;
  for(const svg of Object.values(nativeCandidates(source))){
    const length=Buffer.byteLength(svg);
    if(length<n){best=svg;n=length}
  }
  return best;
}
