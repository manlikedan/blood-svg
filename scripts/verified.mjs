#!/usr/bin/env node
// Local verification for trusted, self-contained artwork. All optimisation
// runs in native Blood code. This wrapper is not an SVG sanitiser.
import {execFile} from 'node:child_process';
import {parseArgs, promisify} from 'node:util';
import {mkdir, mkdtemp, rm, stat, writeFile} from 'node:fs/promises';
import {dirname, extname, join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {validateStaticSvg as validate, MAX_SVG_BYTES} from '../lib/static-svg.mjs';
import {readBoundedFile} from '../lib/read-bounded.mjs';
import {verifyFile} from '../bench/quality.mjs';

const binary = fileURLToPath(new URL('../bin/blood-svg', import.meta.url));
const limit = MAX_SVG_BYTES;
const run = promisify(execFile);
const modes = ['lossless','balanced','aggressive','auto','fast-auto'];
const isAuto = mode => mode === 'auto' || mode === 'fast-auto';
const usage = 'Usage: npm run optimise -- [--mode lossless|balanced|aggressive|auto|fast-auto] [--max-error 0..255] [--min-saving bytes] [--full-checks] input.svg new-output.svg';

function options(args) {
  const {values,positionals} = parseArgs({
    args, allowPositionals:true,
    options:{mode:{type:'string',multiple:true},'max-error':{type:'string',multiple:true},
      'min-saving':{type:'string',multiple:true},'full-checks':{type:'boolean',multiple:true}},
  });
  if (Object.values(values).some(v=>v.length>1))
    throw Error('Specify each option only once.');
  const mode = values.mode?.[0] ?? 'lossless';
  if (!modes.includes(mode) || positionals.length !== 2 || positionals.some(p=>extname(p).toLowerCase() !== '.svg'))
    throw Error(usage);
  const peak = values['max-error']?.[0];
  if (peak != null) {
    if (mode === 'lossless') throw Error('--max-error only applies to balanced, aggressive, auto or fast-auto mode.');
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(peak) || Number(peak) > 255)
      throw Error('--max-error must be a number from 0 to 255.');
  }
  const minimum=values['min-saving']?.[0];
  if (minimum!=null && (!isAuto(mode) || !/^[1-9]\d*$/.test(minimum) || !Number.isSafeInteger(Number(minimum))))
    throw Error('--min-saving requires --mode auto or --mode fast-auto and a positive integer byte count.');
  const fullChecks=values['full-checks']?.[0] ?? false;
  if (fullChecks && !isAuto(mode)) throw Error('--full-checks requires --mode auto or --mode fast-auto.');
  return {mode, fullChecks, minSaving:Number(minimum??1), maxError:peak == null ? undefined : Number(peak), paths:positionals.map(p=>resolve(p))};
}

async function exactCheck(original, candidate, bytes) {
  await writeFile(candidate,bytes,{flag:'wx',mode:0o600});
  const result = await verifyFile(original,candidate);
  if (!result.ok) {
    throw Error(Object.entries(result.engines).flatMap(([engine,scales])=>
      Object.entries(scales).filter(([,c])=>!c.ok).map(([scale,c]) =>
        engine+' '+scale+' changed '+(c.changedPixels == null ? 'dimensions' : c.changedPixels+' pixels'))).join(', '));
  }
  return 'exact pixels in resvg and librsvg at 1× and 2×';
}

function measurement(r, limits) {
  const v = r.visual;
  if (r.resvgError || r.librsvgError) return r.resvgError || r.librsvgError;
  if (Object.entries(r.checks).some(([name,c])=>c.dimensionMismatch || (name.endsWith('-intrinsic') && c.changedPixels)))
    return 'dimensions changed';
  if (Object.values(r.checks).some(c=>c.visual?.blankMismatch)) return 'blank rendering mismatch';
  const show = x=>Number.isFinite(x) ? String(Number(x.toPrecision(5))) : 'unavailable';
  return 'resvg and librsvg at 256 and 512 px, peak '+show(v.peak)+'/'+limits.peak+
    ', RMS '+show(v.rms)+'/'+limits.rms+', local RMS '+show(v.localRms)+'/'+limits.localRms+
    ', hot pixels '+show(v.hotFraction*100)+'%/'+show(limits.hotFraction*100)+'%';
}

async function autoCheck(mode, source, maxError, minSaving, fullChecks) {
  const {automatic,fastAutomatic} = await import('../bench/automatic.mjs');
  const settings = {minSaving,maxSide:128,geometry:!fullChecks,validate:svg=>validate(Buffer.from(svg,'utf8'))};
  if (maxError !== undefined) {
    const {VISUAL_LIMITS} = await import('../bench/large-render.mjs');
    settings.limits = {...VISUAL_LIMITS,peak:maxError};
  }
  let split=false, evidence;
  settings.trace=(event,detail)=>{
    if(event==='arithmetic-split')split=true;
    if(event==='geometry-proof')evidence=detail;
  };
  const {key,svg,exact,sizes,proof} = mode==='fast-auto'
    ? fastAutomatic(source,settings) : automatic(source,settings);
  if (key === 'original' || typeof exact !== 'boolean') return;
  const selected = key === 'blood' ? 'lossless' : key;
  const bytes = Buffer.from(svg,'utf8');
  if (Buffer.byteLength(source)-bytes.length < minSaving) return;
  validate(bytes);
  let route;
  if (mode==='fast-auto' && (proof || evidence)) {
    if (fullChecks || !proof || !exact || evidence?.key!==key ||
        !['static-v5','fast-static-v1'].includes(evidence.method))
      throw Error('Missing or inconsistent Fast Auto proof.');
    if (evidence.method==='fast-static-v1') {
      // The route names the renderer covered by proof at larger sizes.
      route=evidence.route;
      if (route==='static')
        return {name:mode,bytes,report:'selected '+selected+' — static geometry proof, no renders for this candidate'};
      if (route!=='resvg' && route!=='cairo') throw Error('Unknown Fast Auto proof route.');
    }
  }
  const status = route ? 'static geometry proof and exact pixels' : proof ? 'exact geometry and exact pixels' :
    exact ? 'exact pixels' : 'pixel differences within visual limits';
  const peak = maxError === undefined ? '' : ', peak limit '+maxError;
  const base=sizes[0], all=sizes.join(', ');
  const checks=route==='cairo' ? ' in resvg at '+all+' px and librsvg at '+base+' px' :
    route==='resvg' || split ? ' in resvg at '+base+' px and librsvg at '+all+' px' :
    ' in resvg and librsvg at '+(proof?base:all)+' px';
  return {name:mode, bytes, report:'selected '+selected+' — '+status+checks+peak};
}

async function writeResult(output, bytes, mode, best) {
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,best?.bytes ?? bytes,{flag:'wx',mode:0o600});
  if (!best) {
    const reason = isAuto(mode) ? mode+' found no smaller verified result' : 'no candidate passed';
    console.warn('FALLBACK — '+reason+'. Copied the original unchanged to '+output);
    process.exitCode=2;
  } else {
    if (best.name !== mode) console.log('Requested '+mode+'. Selected '+best.name+' as the smallest passing candidate, preferring safer modes on ties.');
    console.log('VERIFIED '+best.name+' — '+best.report);
    console.log(bytes.length+' → '+best.bytes.length+' bytes. Wrote '+output);
  }
}

async function main(args) {
  const {mode,maxError,minSaving,fullChecks,paths:[input,output]} = options(args);
  if (input === output) throw Error('Choose a new file for the output');
  try {
    await stat(output);
    throw Error('Output already exists. Choose a different file.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const bytes = await readBoundedFile(input, limit);
  const source = validate(bytes);
  if (isAuto(mode)) return writeResult(output,bytes,mode,await autoCheck(mode,source,maxError,minSaving,fullChecks));
  const dir = await mkdtemp(join(tmpdir(),'blood-svg-'));
  try {
    const original = join(dir,'original.svg');
    const candidate = join(dir,'candidate.svg');
    await writeFile(original,bytes,{flag:'wx', mode:0o600});
    const attempts = modes.slice(0,modes.indexOf(mode)+1).reverse();
    const candidates = new Map(), visual = {};
    for (const name of attempts) {
      // Each mode starts from identical, validated input. Never compound rounding.
      const nativeArgs = name === 'lossless' ? [original] : ['--mode',name,original];
      const {stdout} = await run(binary,nativeArgs,{encoding:'buffer',maxBuffer:limit,timeout:300000});
      const entry = {name,bytes:stdout};
      candidates.set(name,entry);
      try {
        if (stdout.length > bytes.length) throw Error('Candidate is larger than the source');
        const xml = validate(stdout);
        if (name === 'lossless') entry.report = await exactCheck(original,candidate,stdout);
        else visual[name] = xml;
      } catch (error) { entry.reason = error.message || 'Candidate check failed'; }
    }
    if (Object.keys(visual).length) {
      // The default exact mode only needs the original command-line rasterizers.
      try {
        const {compareSet,VISUAL_LIMITS} = await import('../bench/large-render.mjs');
        const limits = {...VISUAL_LIMITS,peak:maxError ?? VISUAL_LIMITS.peak};
        const {results} = compareSet(source,visual,256,limits);
        for (const name of Object.keys(visual)) {
          const result = results[name], entry = candidates.get(name);
          entry.report = measurement(result,limits);
          if (!result.visual.ok) entry.reason = entry.report;
        }
      } catch (error) {
        for (const name of Object.keys(visual)) candidates.get(name).reason = error.message || 'Visual check failed';
      }
    }
    // Prefer the safer mode on a tie. A lossy change without savings is pointless.
    let best;
    for (const entry of candidates.values()) {
      if (!entry.reason && !entry.report) entry.reason = 'No verification result';
      if (!entry.reason && entry.name !== 'lossless' && entry.bytes.length === bytes.length)
        entry.reason = 'no size reduction';
      if (entry.reason) console.warn('Rejected '+entry.name+' — '+entry.reason);
      else if (!best || entry.bytes.length <= best.bytes.length) best = entry;
    }
    await writeResult(output,bytes,mode,best);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode=1;
});
