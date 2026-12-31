import {existsSync} from 'node:fs';
import {join} from 'node:path';
import koffi from 'koffi';
import {Resvg} from '@resvg/resvg-js';
import {MAX_SVG_BYTES} from '../lib/static-svg.mjs';

const RSVG_LIB_DIRS = [process.env.RSVG_LIB_DIR, '/opt/homebrew/lib', '/usr/local/lib'].filter(Boolean);

function loadLib(name, version) {
  const file = process.platform === 'darwin' ? `lib${name}.dylib` : `lib${name}.so.${version}`;
  const found = RSVG_LIB_DIRS.map((dir) => join(dir, file)).find((path) => existsSync(path));
  if (!found) throw new Error(`Could not find ${file}. Set RSVG_LIB_DIR to the directory containing librsvg and Cairo.`);
  return koffi.load(found);
}

const rsvg = loadLib('rsvg-2', 2);
const cairo = loadLib('cairo', 2);
const gobject = loadLib('gobject-2.0', 0);

const parseSvg = rsvg.func('void *rsvg_handle_new_from_data(const uint8_t *data, size_t len, void *error)');
const setDpi = rsvg.func('void rsvg_handle_set_dpi(void *handle, double dpi)');
const getIntrinsicSize = rsvg.func('int rsvg_handle_get_intrinsic_size_in_pixels(void *handle, double *width, double *height)');
const getIntrinsicDimensions = rsvg.func('void rsvg_handle_get_intrinsic_dimensions(void *handle, int *hasWidth, void *width, int *hasHeight, void *height, int *hasViewBox, double *viewBox)');
const renderDocument = rsvg.func('int rsvg_handle_render_document(void *handle, void *cr, const double *viewport, void *error)');
const unref = gobject.func('void g_object_unref(void *handle)');
const createSurface = cairo.func('void *cairo_image_surface_create_for_data(uint8_t *data, int format, int width, int height, int stride)');
const destroySurface = cairo.func('void cairo_surface_destroy(void *surface)');
const surfaceStatus = cairo.func('int cairo_surface_status(void *surface)');
const createContext = cairo.func('void *cairo_create(void *surface)');
const destroyContext = cairo.func('void cairo_destroy(void *ctx)');
const contextStatus = cairo.func('int cairo_status(void *ctx)');
const flushSurface = cairo.func('void cairo_surface_flush(void *surface)');

function asSvg(value, label) {
  if (typeof value !== 'string') throw new TypeError(`${label} must be an SVG string`);
  if (value.length === 0 || Buffer.byteLength(value)>MAX_SVG_BYTES) throw new Error(`${label} is empty or exceeds the SVG input limit`);
  return value;
}

function dimensionsFromResvg(svg, label) {
  const scene = new Resvg(svg, {
    font: {loadSystemFonts: /<text\b/i.test(svg)},
  });
  if (!(scene.width > 0 && scene.height > 0 && Number.isFinite(scene.width + scene.height))) {
    throw new Error(`${label}: invalid intrinsic dimensions ${scene.width}×${scene.height}`);
  }
  return {width: scene.width, height: scene.height, scene};
}

function openRsvg(svg, label) {
  const bytes = Buffer.from(svg, 'utf8');
  const handle = parseSvg(bytes, bytes.length, null);
  if (!handle) throw new Error(`${label}: librsvg could not parse the SVG`);
  setDpi(handle, 96);
  return {handle, bytes};
}

function dimensionsFromRsvg(handle, label) {
  const width = new Float64Array(1);
  const height = new Float64Array(1);
  if (getIntrinsicSize(handle, width, height) && width[0] > 0 && height[0] > 0 && Number.isFinite(width[0]+height[0])) {
    return {
      width: width[0],
      height: height[0],
      descriptor: {kind: 'pixels', width: width[0], height: height[0]},
    };
  }

  const hasWidth = new Int32Array(1);
  const hasHeight = new Int32Array(1);
  const hasViewBox = new Int32Array(1);
  const intrinsicWidth = Buffer.alloc(16);
  const intrinsicHeight = Buffer.alloc(16);
  const viewBox = new Float64Array(4);
  getIntrinsicDimensions(handle, hasWidth, intrinsicWidth, hasHeight, intrinsicHeight, hasViewBox, viewBox);
  const widthPart = hasWidth[0]
    ? {value: intrinsicWidth.readDoubleLE(0), unit: intrinsicWidth.readInt32LE(8)}
    : null;
  const heightPart = hasHeight[0]
    ? {value: intrinsicHeight.readDoubleLE(0), unit: intrinsicHeight.readInt32LE(8)}
    : null;

  if (hasViewBox[0] && viewBox[2] > 0 && viewBox[3] > 0 && Number.isFinite(viewBox[2]+viewBox[3])) {
    return {
      width: viewBox[2],
      height: viewBox[3],
      descriptor: {kind: 'viewBox', width: viewBox[2], height: viewBox[3], intrinsicWidth: widthPart, intrinsicHeight: heightPart},
    };
  }

  // A root without resolvable pixel dimensions or a viewBox uses the SVG
  // default 300 by 150 viewport. Retain declared unresolved lengths as well.
  return {
    width: 300,
    height: 150,
    descriptor: {kind: 'default-viewport', width: 300, height: 150, intrinsicWidth: widthPart, intrinsicHeight: heightPart},
  };
}

function viewportFor(dimensions, side) {
  if (!Number.isInteger(side) || side < 1 || side > 2048 || !(dimensions.width>0 && dimensions.height>0 && Number.isFinite(dimensions.width+dimensions.height))) throw new Error('Invalid render viewport');
  const ratio = dimensions.width / dimensions.height;
  if (ratio >= 1) {
    return {width: side, height: Math.max(1, Math.round(side / ratio)), mode: 'width'};
  }
  return {width: Math.max(1, Math.round(side * ratio)), height: side, mode: 'height'};
}

function renderResvg(svg, viewport) {
  const scene = new Resvg(svg, {
    fitTo: {mode: viewport.mode, value: viewport.mode === 'width' ? viewport.width : viewport.height},
    font: {loadSystemFonts: /<text\b/i.test(svg)},
  });
  const image = scene.render();
  return {width: image.width, height: image.height, data: image.pixels};
}

function renderRsvg(handle, viewport, scratch) {
  const width = viewport.width;
  const height = viewport.height;
  const pixels = scratch ? scratch.subarray(0, width * height * 4).fill(0) : Buffer.alloc(width * height * 4);
  if (pixels.length !== width * height * 4) throw Error("Cairo buffer too small");
  const surface = createSurface(pixels, 0, width, height, width * 4);
  if (!surface || surfaceStatus(surface) !== 0) {
    if (surface) destroySurface(surface);
    throw new Error('Cairo failed to create an ARGB32 image surface');
  }
  try {
    const context = createContext(surface);
    if (!context) throw new Error('Cairo failed to create a drawing context');
    try {
      const area = new Float64Array([0, 0, width, height]);
      if (!renderDocument(handle, context, area, null) || contextStatus(context) !== 0) {
        throw new Error('librsvg failed to render the SVG');
      }
      flushSurface(surface);
      if (surfaceStatus(surface) !== 0) throw new Error('Cairo failed to finish the image surface');
      return {width, height, data: pixels};
    } finally {
      destroyContext(context);
    }
  } finally {
    destroySurface(surface);
  }
}

function isBlank(image) {
  // A single non-transparent pixel proves the image is not blank. Try a
  // sparse grid before scanning every alpha byte in thin or empty artwork.
  const {data, width, height} = image;
  const dx = Math.max(1,width >>> 4), dy = Math.max(1,height >>> 4);
  for (let y = dy >>> 1; y < height; y += dy) {
    for (let x = dx >>> 1; x < width; x += dx) {
      if (data[(y * width + x) * 4 + 3] > 0) return false;
    }
  }
  for (let index = 3; index < image.data.length; index += 4) {
    if (image.data[index] !== 0) return false;
  }
  return true;
}

// These cutoffs are a conservative screening heuristic, not a perceptual
// guarantee. Keep the byte-identical result independent of this policy.
export const VISUAL_LIMITS = Object.freeze({rms: 1.5, localRms: 6, peak: 32, hotFraction: 0.0025});
export const VISUAL_HOT_LEVEL = 12;
export const VISUAL_TILE_SIZE = 8;
const metrics = Object.keys(VISUAL_LIMITS);
const exactVisual = Object.freeze({rms: 0, localRms: 0, peak: 0, hotFraction: 0});

function validateLimits(limits) {
  if (limits === VISUAL_LIMITS) return;
  for (const field of metrics) {
    const max = field === 'hotFraction' ? 1 : 255;
    if (!Number.isFinite(limits?.[field]) || limits[field] < 0 || limits[field] > max) {
      throw new RangeError('Expected a visual limit between 0 and ' + max + ' for ' + field);
    }
  }
}

// Keep the worst value of each metric. A small render can never hide an
// outlier at a larger size or a discrepancy in the other renderer.
export function visualSummary(result, limits = VISUAL_LIMITS) {
  validateLimits(limits);
  const summary = {ok: true, ...exactVisual};
  if (result.error || result.resvgError || result.librsvgError ||
      result.resvgReferenceBlank || result.librsvgReferenceBlank) summary.ok = false;
  for (const engine of ['resvg', 'librsvg']) {
    if (result.checks?.[engine + '-intrinsic']?.changedPixels !== 0) summary.ok = false;
    for (const suffix of ['-1x', '-2x']) {
      const check = result.checks?.[engine + suffix];
      if (!check?.visual || check.dimensionMismatch || check.visual.blankMismatch) {
        summary.ok = false;
        if (!check?.visual) continue;
      }
      for (const field of metrics) {
        const value = check.visual[field];
        if (!Number.isFinite(value) || value < 0 || value > limits[field]) summary.ok = false;
        if (value > summary[field]) summary[field] = value;
      }
    }
  }
  return summary;
}

function compareImages(reference, candidate) {
  const width = Math.max(reference.width, candidate.width);
  const height = Math.max(reference.height, candidate.height);
  const a = Buffer.from(reference.data.buffer, reference.data.byteOffset, reference.data.byteLength);
  const b = Buffer.from(candidate.data.buffer, candidate.data.byteOffset, candidate.data.byteLength);
  const sameDimensions = reference.width === candidate.width && reference.height === candidate.height;
  const totalPixels = width * height;
  const check = {
    changedPixels: 0,
    totalPixels,
    maxDelta: 0,
    dimensionMismatch: !sameDimensions,
    referenceDimensions: [reference.width, reference.height],
    candidateDimensions: [candidate.width, candidate.height],
    visual: exactVisual,
  };
  if (sameDimensions && a.equals(b)) return check;

  // The native resvg (RGBA) and little-endian Cairo (BGRA) bytes are
  // premultiplied. The order of RGB does not affect a worst-channel test.
  // On black the channel difference is dc. On white it is dc - da.
  // Every opaque background colour gives a value between those endpoints.
  const tileSize = VISUAL_TILE_SIZE;
  const columns = Math.ceil(width / tileSize);
  const tiles = new Uint32Array(columns * Math.ceil(height / tileSize));
  const aligned = sameDimensions && a.byteOffset % 4 === 0 && b.byteOffset % 4 === 0;
  const wordsA = aligned ? new Uint32Array(a.buffer, a.byteOffset, totalPixels) : null;
  const wordsB = aligned ? new Uint32Array(b.buffer, b.byteOffset, totalPixels) : null;
  let changedPixels = 0, maxDelta = 0;
  let peak = 0, sum = 0, hot = 0;
  let localSquared = 0;
  let nonblankA = false, nonblankB = false;
  for (let pixel = 0; pixel < totalPixels; pixel++) {
    if (aligned && wordsA[pixel] === wordsB[pixel]) continue;
    const y = Math.floor(pixel / width);
    const x = pixel - y * width;
    const ai = sameDimensions ? pixel * 4 :
      x < reference.width && y < reference.height ? (y * reference.width + x) * 4 : -1;
    const bi = sameDimensions ? pixel * 4 :
      x < candidate.width && y < candidate.height ? (y * candidate.width + x) * 4 : -1;
    const aa = ai < 0 ? 0 : a[ai + 3];
    const ab = bi < 0 ? 0 : b[bi + 3];
    const da = aa - ab;
    let delta = Math.abs(da), white = 0;
    for (let c = 0; c < 3; c++) {
      const dc = (ai < 0 ? 0 : a[ai + c]) - (bi < 0 ? 0 : b[bi + c]);
      delta = Math.max(delta, Math.abs(dc));
      white = Math.max(white, Math.abs(dc - da));
    }
    if (delta === 0) continue;
    changedPixels++;
    maxDelta = Math.max(maxDelta, delta);
    if (aa) nonblankA = true;
    if (ab) nonblankB = true;
    const error = Math.max(delta, white);
    if (error > VISUAL_HOT_LEVEL) hot++;
    peak = Math.max(peak, error);
    const squared = error * error;
    sum += squared;
    const tx = Math.floor(x / tileSize);
    const ty = Math.floor(y / tileSize);
    const tile = ty * columns + tx;
    tiles[tile] += squared;
    const area = Math.min(tileSize, width - tx * tileSize) * Math.min(tileSize, height - ty * tileSize);
    localSquared = Math.max(localSquared, tiles[tile] / area);
  }
  // Intrinsic size changes must fail even if all additional pixels are blank.
  check.changedPixels = !sameDimensions && !changedPixels ? 1 : changedPixels;
  check.maxDelta = maxDelta;
  check.visual = {
    rms: Math.sqrt(sum / totalPixels),
    localRms: Math.sqrt(localSquared),
    peak,
    hotFraction: hot / totalPixels,
  };
  // In sparse differences, the unchanged region can contain the only ink.
  if (nonblankA !== nonblankB && (nonblankA ? isBlank(candidate) : isBlank(reference))) {
    check.visual.blankMismatch = true;
  }
  return check;
}

function intrinsicCheck(reference, candidate) {
  const widthDelta = Math.abs(reference.width - candidate.width);
  const heightDelta = Math.abs(reference.height - candidate.height);
  const descriptorChanged = reference.descriptor && candidate.descriptor &&
    JSON.stringify(reference.descriptor) !== JSON.stringify(candidate.descriptor);
  const changed = widthDelta > 1e-7 || heightDelta > 1e-7 || descriptorChanged;
  return {
    changedPixels: changed ? 1 : 0,
    totalPixels: 1,
    maxDelta: Math.max(widthDelta, heightDelta, descriptorChanged ? 1 : 0),
    referenceDimensions: [reference.width, reference.height],
    candidateDimensions: [candidate.width, candidate.height],
    reference: reference.descriptor,
    candidate: candidate.descriptor,
  };
}

/**
 * Compare each supplied optimizer output to a self-contained source SVG.
 * Every engine compares its own rasterizer's reference with its candidate.
 * All Cairo objects and librsvg handles are destroyed before this returns.
 */
export function compareSet(sourceValue, outputs, maxSide = 128, limits = VISUAL_LIMITS) {
  validateLimits(limits);
  const source = asSvg(sourceValue, 'source');
  if (!(Number.isInteger(maxSide) && maxSide > 0 && maxSide <= 1024)) {
    throw new RangeError('maxSide must be a positive integer no greater than 1024');
  }
  if (!outputs || typeof outputs !== 'object' || Array.isArray(outputs)) {
    throw new TypeError('outputs must be an object keyed by optimizer name');
  }

  const entries = Object.entries(outputs);
  if(entries.length>12)throw new RangeError('At most 12 comparison candidates are supported');
  const input = Object.fromEntries(entries.map(([name,value])=>[name,asSvg(value,`${name} output`)]));
  const sourceResvg = dimensionsFromResvg(source, 'source');
  const sourceResvgViewports = [viewportFor(sourceResvg, maxSide), viewportFor(sourceResvg, 2 * maxSide)];
  const sourceResvgImages = sourceResvgViewports.map((viewport) => renderResvg(source, viewport));

  let sourceNativeHandle;
  let sourceNativeInfo;
  let sourceNativeImages;
  let nativeViewports;
  const nativeHandles = [];
  try {
    sourceNativeHandle = openRsvg(source, 'source');
    nativeHandles.push(sourceNativeHandle.handle);
    sourceNativeInfo = {dimensions: dimensionsFromRsvg(sourceNativeHandle.handle, 'source')};
    nativeViewports = [
      viewportFor(sourceNativeInfo.dimensions, maxSide),
      viewportFor(sourceNativeInfo.dimensions, 2 * maxSide),
    ];
    sourceNativeImages = nativeViewports.map((viewport) => renderRsvg(sourceNativeHandle.handle, viewport));
    sourceNativeInfo.blank = sourceNativeImages.every(isBlank);

    const results = {};
    const sourceBlankResvg = sourceResvgImages.every(isBlank);
    if (sourceBlankResvg && sourceNativeInfo.blank) {
      throw new Error('Source SVG renders blank in both resvg and librsvg. Refusing to treat blank output as a fidelity pass.');
    }

    for (const [name, output] of Object.entries(input)) {
      const checks = {};
      let error;
      try {
        const candidate = dimensionsFromResvg(output, `${name} output`);
        checks['resvg-intrinsic'] = intrinsicCheck(sourceResvg, candidate);
        for (const [index, viewport] of sourceResvgViewports.entries()) {
          checks[`resvg-${index === 0 ? '1x' : '2x'}`] = compareImages(
            sourceResvgImages[index],
            renderResvg(output, viewport),
          );
        }
      } catch (caught) {
        error = caught?.message ?? String(caught);
      }
      if (sourceBlankResvg) error = error ? `${error}; reference was blank in resvg` : 'Reference was blank in resvg';
      results[name] = {
        ok: !error && Object.values(checks).every((check) => check.changedPixels === 0),
        checks,
        ...(sourceBlankResvg ? {resvgReferenceBlank: true} : {}),
        ...(error ? {resvgError: error} : {}),
      };
    }

    for (const [name, output] of Object.entries(input)) {
      let candidateHandle;
      let candidateInfo;
      let error;
      try {
        candidateHandle = openRsvg(output, `${name} output`);
        nativeHandles.push(candidateHandle.handle);
        candidateInfo = {dimensions: dimensionsFromRsvg(candidateHandle.handle, `${name} output`)};
      } catch (caught) {
        error = caught?.message ?? String(caught);
      }
      if (error) {
        results[name].ok = false;
        results[name].librsvgError = error;
        continue;
      }
      try {
        const candidateImages = [
          renderRsvg(candidateHandle.handle, nativeViewports[0]),
          renderRsvg(candidateHandle.handle, nativeViewports[1]),
        ];
        results[name].checks['librsvg-intrinsic'] = intrinsicCheck(sourceNativeInfo.dimensions, candidateInfo.dimensions);
        results[name].checks['librsvg-1x'] = compareImages(sourceNativeImages[0], candidateImages[0]);
        results[name].checks['librsvg-2x'] = compareImages(sourceNativeImages[1], candidateImages[1]);
      } catch (caught) {
        results[name].ok = false;
        results[name].librsvgError = caught?.message ?? String(caught);
        continue;
      }
      if (sourceNativeInfo.blank) {
        results[name].librsvgReferenceBlank = true;
        results[name].librsvgError = 'Reference was blank in librsvg';
        results[name].ok = false;
      } else if (Object.values(results[name].checks).some((check) => check.changedPixels !== 0)) {
        results[name].ok = false;
      }
    }

    for (const result of Object.values(results)) result.visual = visualSummary(result, limits);
    return {
      dimensions: [sourceResvg.width, sourceResvg.height],
      results,
    };
  } finally {
    for (let index = nativeHandles.length - 1; index >= 0; index--) unref(nativeHandles[index]);
  }
}

// The selector shares viewport, dimension and rasterisation rules with the
// detailed reference checker. Handles are owned by the calling session.
export const raster = Object.freeze({openRsvg, dimensionsFromRsvg, viewportFor,
  renderRsvg, unref, intrinsicCheck, isBlank, validateLimits, compareImages});
