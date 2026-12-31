// Post-hoc scoring only. No optimiser, fallback, selection or geometry proofs.
// Each distinct byte string in this source's set gets its own complete ladder.
import {setImmediate as tick} from 'node:timers/promises';
import {Resvg} from '@resvg/resvg-js';
import {raster, VISUAL_LIMITS} from '../large-render.mjs';
import {pixelVerdict} from '../native.mjs';

const {openRsvg, dimensionsFromRsvg, viewportFor, renderRsvg, unref,
       intrinsicCheck, isBlank} = raster;

// At most two 1024² BGRA buffers in the pool. Each Cairo draw clears its
// active slice. The reference slot survives only until this size is done.
let pool = [];
function cairo(entry, side, slots, index) {
  const {handle} = openRsvg(entry.svg, entry.key);
  try {
    const dimensions = dimensionsFromRsvg(handle, entry.key);
    const {width, height} = dimensions;
    if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
      throw Error('Invalid intrinsic size');
    const view = viewportFor(dimensions, side);
    const length = view.width * view.height * 4;
    if (!slots[index] || slots[index].length < length)
      slots[index] = Buffer.allocUnsafeSlow(length);
    return {...renderRsvg(handle, view, slots[index]), dimensions};
  } finally {
    unref(handle);
  }
}

function resvg(entry, side) {
  const parse = mode => new Resvg(entry.svg, {
    fitTo: {mode, value:side}, font:{loadSystemFonts: /<text\b/i.test(entry.svg)}
  });
  let tree = parse(entry.mode ?? 'width');
  const {width, height} = tree;
  if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
    throw Error('Invalid intrinsic size');
  // Even a mismatched candidate must remain bounded by the requested long side.
  const mode = width >= height ? 'width' : 'height';
  if ((entry.mode ?? 'width') !== mode) tree = parse(mode);
  entry.mode = mode;
  const image = tree.render();
  return {width:image.width, height:image.height, data:image.pixels,
          dimensions:{width,height}};
}

function fresh() {
  return {status:'exact', checks:0, first:null};
}

function compare(ref, image, at, trace) {
  let reason = null;
  let verdict = 0;
  if (intrinsicCheck(ref.dimensions, image.dimensions).changedPixels) {
    trace('intrinsic-mismatch', at);
    reason = 'intrinsic';
  } else if (ref.width !== image.width || ref.height !== image.height) {
    reason = 'dimensions';
  } else if (isBlank(image)) {
    reason = 'blank';
  } else {
    verdict = pixelVerdict(ref.data, image.data, ref.width, VISUAL_LIMITS.peak);
    if (verdict === 0) reason = 'pixels';
  }
  trace('compare', {...at, verdict});
  return {verdict, reason};
}

function draw(entry, at, slots, trace) {
  const source = entry.key === 'original';
  trace('render-start', at);
  let image;
  try {
    image = at.renderer === 'resvg' ? resvg(entry, at.side) :
      cairo(entry, at.side, slots, source ? 0 : 1);
  } catch (error) {
    trace(source ? 'source-error' : 'candidate-error',
          {...at, message:String(error.message ?? error).slice(0,96)});
    return null;
  }
  trace('render-end', {...at, width:image.width, height:image.height});
  if (source && isBlank(image)) {
    trace('source-error', {...at, message:'Blank source'});
    return null;
  }
  return image;
}

// Keep candidate pixels and native objects out of the async frame. A trace,
// memory check or native comparator failure must escape to the supervisor.
function score(entry, ref, renderer, side, slots, trace) {
  const at = {key:entry.key, renderer, side};
  const image = draw(entry, at, slots, trace);
  const result = entry.result;
  if (image) {
    const {verdict, reason} = compare(ref, image, at, trace);
    result.checks++;
    if (verdict === 2) return;
    if (verdict === 1) {
      if (result.status === 'exact') result.status = 'visual';
      return;
    }
    result.first ??= renderer + ':' + side + ':' + reason;
  } else {
    result.first ??= renderer + ':' + side + ':error';
  }
  result.status = 'failed';
}

export async function assess(source, outputs, sizes, trace = () => {}, collect = async () => {}) {
  if (typeof source !== 'string' || !Array.isArray(sizes) || !sizes.length ||
      sizes.some(s => !Number.isInteger(s) || s < 1 || s > 1024))
    throw TypeError('Expected SVG source and render sizes up to 1024');
  const original = {key:'original', svg:source, result:fresh()};
  const seen = new Map([[source,original]]);
  const unique = [], results = [];
  for (const [key, svg] of Object.entries(outputs)) {
    if (key === 'original' || typeof svg !== 'string') throw TypeError('Invalid output');
    let entry = seen.get(svg);
    if (entry) {
      trace('alias', {key, from:entry.key});
    } else {
      entry = {key, svg, result:fresh()};
      seen.set(svg,entry);
      unique.push(entry);
    }
    results.push([key,entry.result]);
  }
  const slots = pool;
  pool = [];
  let sourceError = null;
  try {
    ladder: for (const side of sizes) {
      for (const renderer of ['resvg','librsvg']) {
        let ref = draw(original, {key:'original',renderer,side}, slots, trace);
        if (!ref) {
          sourceError = renderer + ':' + side + ':source';
          break ladder;
        }
        original.result.checks++;
        // Drop transient parser and render handles before the next expensive
        // draw. collect decides when memory pressure actually warrants GC.
        if (renderer === 'resvg' && side >= 512) await collect();
        for (const entry of unique) {
          score(entry, ref, renderer, side, slots, trace);
          if (renderer === 'resvg' && side >= 512) await collect();
        }
        ref = null;
        if (renderer === 'resvg') await tick();
        await collect();
      }
    }
  } finally {
    pool = slots;
  }
  return Object.fromEntries(results.map(([key, result]) => [key, sourceError ?
    {status:'unscored',checks:result.checks,first:sourceError} : {...result}]));
}
