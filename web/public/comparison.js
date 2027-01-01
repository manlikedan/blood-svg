import { comparePixels } from './compare-pixels.js';
/** Validated user input or the generated demo. SVG markup is never injected into the page. */
const section = document.querySelector('#comparison');
const main = document.querySelector('main');
const badge = document.querySelector('#comparison-badge');
const controls = document.querySelector('#preview-controls');
const grid = document.querySelector('#preview-grid');
const hint = document.querySelector('#preview-hint');
const note = document.querySelector('#comparison-note');
const before = document.querySelector('#before-image');
const after = document.querySelector('#after-image');
const canvas = document.querySelector('#difference-canvas');
const range = document.querySelector('#zoom-range');
const zoomValue = document.querySelector('#zoom-value');
const zoomIn = document.querySelector('#zoom-in');
const zoomOut = document.querySelector('#zoom-out');
const zoomReset = document.querySelector('#zoom-reset');
const background = document.querySelector('#preview-background');
const difference = document.querySelector('#show-difference');
const afterLabel = document.querySelector('#after-label');
const viewports = [...grid.querySelectorAll('.preview-viewport')];
const MAX_INTRINSIC_SIDE = 8192;
const MAX_INTRINSIC_PIXELS = 16 * 1024 * 1024;
const SCALES = [512, 1024];
const format = new Intl.NumberFormat();

let generation = 0;
let urls = [];
let zoom = 1;
let panX = 0;
let panY = 0;
let drag = null;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
function updateTransform() {
  const margin = (zoom - 1) / 2;
  panX = clamp(panX, -margin, margin);
  panY = clamp(panY, -margin, margin);
  grid.style.setProperty('--preview-zoom', String(zoom));
  grid.style.setProperty('--preview-x', panX * 100 + '%');
  grid.style.setProperty('--preview-y', panY * 100 + '%');
  grid.classList.toggle('is-zoomed', zoom > 1);
  range.value = String(Math.round(zoom * 100));
  zoomValue.textContent = range.value + '%';
  zoomOut.disabled = zoom <= 1;
  zoomIn.disabled = zoom >= 8;
  zoomReset.disabled = zoom === 1;
}
function setZoom(value) {
  zoom = clamp(value, 1, 8);
  updateTransform();
}
function setBadge(text, state) {
  badge.hidden = false;
  badge.textContent = text;
  badge.dataset.state = state;
}
function showDifference(on) {
  after.hidden = on;
  canvas.hidden = !on;
  afterLabel.textContent = on ? 'Differences' : 'Optimised';
}
export function clearComparison(keepLayout = false) {
  generation++;
  for (const image of [before, after]) image.removeAttribute('src');
  for (const url of urls) URL.revokeObjectURL(url);
  urls = [];
  canvas.width = 1;
  canvas.height = 1;
  difference.checked = false;
  difference.disabled = true;
  showDifference(false);
  section.hidden = true;
  badge.hidden = true;
  document.querySelector('#compare-link').hidden = true;
  controls.hidden = true;
  grid.hidden = true;
  hint.hidden = true;
  if (!keepLayout) main.classList.remove('has-preview');
  drag = null;
  grid.classList.remove('is-panning');
  hint.textContent =
    'Zoom both panels together. Drag either image to inspect the same area. Highlight changed pixels in magenta.';
  zoom = 1;
  panX = panY = 0;
  updateTransform();
}

/** Preview only static SVGs already accepted by the optimiser's shared policy.
 * Parse a detached XML document solely to bound declared image dimensions.
 * Never insert any element or content from the document into the active DOM.
 */
async function checkPreviewSize(blob) {
  const xml = await blob.text();
  const root = new DOMParser().parseFromString(
    xml,
    'image/svg+xml',
  ).documentElement;
  if (root.localName !== 'svg')
    throw new Error('Cannot inspect the SVG viewport.');
  const units = {
    '': 1,
    px: 1,
    in: 96,
    cm: 96 / 2.54,
    mm: 96 / 25.4,
    q: 96 / 101.6,
    pt: 96 / 72,
    pc: 16,
    em: 16,
    rem: 16,
    ex: 16,
    ch: 16,
  };
  function dimension(raw) {
    if (raw === null || raw.trim() === 'auto') return null;
    const match = /^([+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(
      raw.trim(),
    );
    if (!match) throw new Error('Preview unavailable for this viewport size.');
    const n = Number(match[1]),
      unit = match[2].toLowerCase();
    if (!Number.isFinite(n) || n <= 0)
      throw new Error('Preview unavailable for this viewport size.');
    if (unit === '%') {
      if (n > 1000) throw new Error('Preview viewport is too large.');
      return null;
    }
    if (!Object.hasOwn(units, unit) || n * units[unit] > MAX_INTRINSIC_SIDE)
      throw new Error('Preview viewport is too large or unsupported.');
    return n * units[unit];
  }
  const width = dimension(root.getAttribute('width'));
  const height = dimension(root.getAttribute('height'));
  if (width && height && width * height > MAX_INTRINSIC_PIXELS)
    throw new Error('Preview viewport exceeds the pixel limit.');
  // CSS may override the intrinsic viewport; conservatively inspect root sizing
  // and explicit sizing declarations. Fixed preview panels and canvas bounds
  // are kept separately from the raw SVG dimensions.
  for (const style of [
    root.getAttribute('style') || '',
    ...Array.from(root.querySelectorAll('style'), (s) => s.textContent || ''),
  ]) {
    for (const match of style.matchAll(
      /(?:^|[;{])\s*(?:width|height|min-width|min-height|max-width|max-height)\s*:\s*([^;}]+)/gi,
    )) {
      const value = match[1].replace(/\s*!important\s*$/i, '').trim();
      if (value !== 'none' && value !== 'auto') dimension(value);
    }
  }
}
function withDeadline(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Image preview took too long.')),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}
function checkNaturalSize(image) {
  const { naturalWidth: w, naturalHeight: h } = image;
  if (
    !w ||
    !h ||
    w > MAX_INTRINSIC_SIDE ||
    h > MAX_INTRINSIC_SIDE ||
    w * h > MAX_INTRINSIC_PIXELS
  ) {
    throw new Error('Image preview dimensions exceed the supported limit.');
  }
}
function drawContain(ctx, image, w, h) {
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const x = image.naturalWidth * scale,
    y = image.naturalHeight * scale;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(image, (w - x) / 2, (h - y) / 2, x, y);
}
function compareAt(longSide, drawDifference) {
  const ratio = longSide / Math.max(before.naturalWidth, before.naturalHeight);
  const w = Math.max(1, Math.round(before.naturalWidth * ratio));
  const h = Math.max(1, Math.round(before.naturalHeight * ratio));
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Browser pixel comparison is unavailable.');
  drawContain(ctx, before, w, h);
  const a = ctx.getImageData(0, 0, w, h);
  drawContain(ctx, after, w, h);
  const b = ctx.getImageData(0, 0, w, h);
  let map;
  if (drawDifference) {
    canvas.width = w;
    canvas.height = h;
    map = canvas.getContext('2d').createImageData(w, h);
  }
  const measurement = comparePixels(a.data, b.data, map?.data ?? null);
  // A repeated read of the same original is a reliability control, not a
  // tolerance or an attempt to undo browser privacy protection.
  let unstableReadback = false;
  if (measurement.changed) {
    drawContain(ctx, before, w, h);
    const repeat = ctx.getImageData(0, 0, w, h);
    unstableReadback = comparePixels(a.data, repeat.data).changed !== 0;
  }

  if (map) canvas.getContext('2d').putImageData(map, 0, 0);
  work.width = 1;
  work.height = 1;
  return { w, h, pixels: w * h, unstableReadback, ...measurement };
}
function nextPaint() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
/** Return a verdict before a strict Lossless candidate can be downloaded.
 * Retained output is the original bytes, not a claimed successful pixel check. */
export async function showComparison(
  source,
  result,
  { requireExact = false, retainedReason = null } = {},
) {
  clearComparison(true);
  const current = generation;
  section.hidden = false;
  document.querySelector('#compare-link').hidden = false;
  main.classList.add('has-preview');
  setBadge('Preparing preview…', 'loading');
  note.textContent = 'Checking the selected SVG viewport.';
  try {
    await Promise.all([checkPreviewSize(source), checkPreviewSize(result)]);
    if (current !== generation) return;
    urls = [source, result].map((blob) =>
      URL.createObjectURL(new Blob([blob], { type: 'image/svg+xml' })),
    );
    before.src = urls[0];
    after.src = urls[1];
    await withDeadline(Promise.all([before.decode(), after.decode()]), 10000);
    if (current !== generation) return;
    checkNaturalSize(before);
    checkNaturalSize(after);
    document.querySelector('#before-preview-size').textContent =
      before.naturalWidth + ' × ' + before.naturalHeight;
    document.querySelector('#after-preview-size').textContent =
      after.naturalWidth + ' × ' + after.naturalHeight;
    if (retainedReason) {
      grid.hidden = false;
      controls.hidden = false;
      setBadge('Original retained', 'neutral');
      afterLabel.textContent = 'Original retained';
      note.textContent =
        retainedReason + ' The downloaded SVG is the original, byte for byte.';
      return { kind: 'retained' };
    }
    if (!requireExact) {
      grid.hidden = false;
      controls.hidden = false;
      hint.hidden = false;
    }
    note.textContent = 'Comparing browser pixels at two bounded sizes…';
    await nextPaint();
    if (current !== generation) return;
    const measurements = [];
    for (const scale of SCALES) {
      measurements.push(compareAt(scale, scale === SCALES.at(-1)));
      await nextPaint();
      if (current !== generation) return;
    }
    const sameDimensions =
      before.naturalWidth === after.naturalWidth &&
      before.naturalHeight === after.naturalHeight;
    const identical = measurements.every((m) => m.changed === 0);
    const visible = measurements.every((m) => m.visibleOriginal > 0);
    const largest = measurements.at(-1);
    const changedScale = measurements.filter((m) => m.changed > 0).at(-1);
    let verdict;
    if (measurements.some((m) => m.unstableReadback)) {
      verdict = {
        kind: 'inconclusive',
        detail:
          'The browser returned different pixels when the same original was rendered twice. Pixel verification is not reliable here.',
      };
    } else if (identical && sameDimensions && !visible) {
      verdict = {
        kind: 'inconclusive',
        detail:
          'The artwork rendered transparent at one or more comparison sizes. Visual fidelity is inconclusive.',
      };
    } else if (identical && sameDimensions) {
      verdict = {
        kind: 'exact',
        detail:
          'No RGBA pixel differences at 512 px or 1,024 px in this browser. Other rendering sizes and engines can differ.',
      };
    } else if (!sameDimensions) {
      verdict = {
        kind: 'changed',
        detail: 'Intrinsic image dimensions changed.',
      };
    } else {
      verdict = {
        kind: 'changed',
        detail:
          format.format(changedScale.changed) +
          ' of ' +
          format.format(changedScale.pixels) +
          ' pixels changed at ' +
          Math.max(changedScale.w, changedScale.h).toLocaleString() +
          ' px. Max channel change: ' +
          changedScale.maxDelta +
          '/255.',
      };
    }
    // A rejected strict candidate never becomes the visible output.
    if (requireExact && verdict.kind !== 'exact') return verdict;
    grid.hidden = false;
    controls.hidden = false;
    hint.hidden = false;
    if (verdict.kind === 'exact') setBadge('Pixel-identical', 'exact');
    else if (verdict.kind === 'inconclusive')
      setBadge(
        visible ? 'Verification inconclusive' : 'No visible reference',
        'neutral',
      );
    else
      setBadge(
        sameDimensions ? 'Pixels changed' : 'Dimensions changed',
        'changed',
      );
    note.textContent =
      verdict.detail +
      (verdict.kind === 'changed'
        ? ' Inspect the artwork before using it.'
        : '');
    if (changedScale && verdict.kind === 'changed') {
      if (!largest.changed)
        compareAt(Math.max(changedScale.w, changedScale.h), true);
      difference.disabled = false;
      hint.textContent =
        'Zoom both panels together. Drag either image to inspect the same area. Magenta marks changed pixels at ' +
        Math.max(changedScale.w, changedScale.h).toLocaleString() +
        ' px.';
    } else
      hint.textContent =
        'Zoom both panels together. Drag either image to inspect the same area.';
    return verdict;
  } catch (error) {
    if (current !== generation) return;
    if (grid.hidden) {
      for (const image of [before, after]) image.removeAttribute('src');
      for (const url of urls) URL.revokeObjectURL(url);
      urls = [];
    }
    const detail =
      error.message.includes('viewport') || error.message.includes('dimensions')
        ? error.message
        : 'The browser could not complete the pixel comparison.';
    if (retainedReason) {
      setBadge('Original retained', 'neutral');
      afterLabel.textContent = 'Original retained';
      note.textContent =
        retainedReason +
        ' Preview unavailable; the downloaded SVG is the original, byte for byte.';
      return { kind: 'retained' };
    }
    if (!requireExact) {
      setBadge('Preview unavailable', 'neutral');
      note.textContent = detail + ' The optimised download is still available.';
    }
    return { kind: 'unavailable', detail };
  }
}

range.addEventListener('input', () => setZoom(Number(range.value) / 100));
zoomIn.addEventListener('click', () => setZoom(zoom + 0.5));
zoomOut.addEventListener('click', () => setZoom(zoom - 0.5));
zoomReset.addEventListener('click', () => {
  panX = panY = 0;
  setZoom(1);
});
background.addEventListener('change', () => {
  grid.dataset.background = background.value;
});
difference.addEventListener('change', () => showDifference(difference.checked));
for (const viewport of viewports) {
  viewport.addEventListener('pointerdown', (event) => {
    if (zoom <= 1 || event.button !== 0) return;
    drag = {
      id: event.pointerId,
      viewport,
      x: event.clientX,
      y: event.clientY,
      panX,
      panY,
    };
    viewport.setPointerCapture(event.pointerId);
    grid.classList.add('is-panning');
    event.preventDefault();
  });
  viewport.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    panX = drag.panX + (event.clientX - drag.x) / drag.viewport.clientWidth;
    panY = drag.panY + (event.clientY - drag.y) / drag.viewport.clientHeight;
    updateTransform();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    viewport.addEventListener(type, (event) => {
      if (drag?.id === event.pointerId) {
        drag = null;
        grid.classList.remove('is-panning');
      }
    });
  viewport.addEventListener('keydown', (event) => {
    if (
      zoom <= 1 ||
      !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
    )
      return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') panX -= 0.08;
    if (event.key === 'ArrowRight') panX += 0.08;
    if (event.key === 'ArrowUp') panY -= 0.08;
    if (event.key === 'ArrowDown') panY += 0.08;
    updateTransform();
  });
}
