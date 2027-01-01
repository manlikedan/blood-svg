import { initialiseOptimiser, optimiseFile } from './optimiser.js';
import { clearComparison, showComparison } from './comparison.js';
import { createDemoSvg } from './demo.js';
import { selectLosslessOutput } from './compare-pixels.js';
const dropZone = document.querySelector('#drop-zone');
const dropLabel = document.querySelector('#drop-label');
const fileInput = document.querySelector('#file');
const modeInput = document.querySelector('#mode');
const modeNote = document.querySelector('#mode-note');
const status = document.querySelector('#status');
const download = document.querySelector('#download');
const reset = document.querySelector('#reset');
const originalSize = document.querySelector('#original-size');
const optimisedSize = document.querySelector('#optimised-size');
const saving = document.querySelector('#saving');
const savingLabel = document.querySelector('#saving-label');
const mobileResultbar = document.querySelector('#mobile-resultbar');
const mobileSummary = document.querySelector('#mobile-result-summary');
const mobileDownload = document.querySelector('#mobile-download');
const openFile = document.querySelector('#open-file');
const pasteButton = document.querySelector('#paste-button');
const demoButton = document.querySelector('#demo-button');
const dropHint = document.querySelector('#drop-hint');
const pastePanel = document.querySelector('#paste-panel');
const pasteInput = document.querySelector('#paste-input');
const pasteOptimise = document.querySelector('#paste-optimise');
const markupPanel = document.querySelector('#markup-panel');
const originalMarkup = document.querySelector('#original-markup');
const resultMarkup = document.querySelector('#result-markup');
const copy = document.querySelector('#copy');
const gzip = document.querySelector('#gzip');
const gzipLabel = document.querySelector('#gzip-label');
const sizeBasis = document.querySelector('#size-basis');
const main = document.querySelector('main');
const choices = [...document.querySelectorAll('[data-view-choice]')];
const compareLink = document.querySelector('#compare-link');
const difference = document.querySelector('#show-difference');
function setView(view) {
  main.dataset.view = view;
  for (const choice of choices)
    choice.setAttribute(
      'aria-pressed',
      String(choice.dataset.viewChoice === view),
    );
  markupPanel.open = view === 'markup';
  if (view === 'original' && difference.checked) difference.click();
}
for (const choice of choices)
  choice.addEventListener('click', () => setView(choice.dataset.viewChoice));
compareLink.addEventListener('click', () => setView('compare'));
const formatter = new Intl.NumberFormat();
const sizeLabel = (size) => formatter.format(size) + ' B';
const descriptions = {
  lossless: 'Verifies sampled pixels; keeps the original if the check fails.',
  balanced: 'Smaller output; some pixels may change.',
  aggressive:
    'Tries all three strategies and keeps the smallest raw SVG. Inspect the result.',
};
const limit = 2 * 1024 * 1024;
let source = null;
let result = null;
let busy = false;
let compressedSizes = null;
let pastedSource = false;
let demoSource = false;
let queuedInput = null;

// Compression and markup are derived locally from already validated bytes.
async function gzipSize(blob) {
  const stream = blob.stream().pipeThrough(new CompressionStream('gzip'));
  return (await new Response(stream).blob()).size;
}

function renderSizes() {
  const sizes =
    gzip.checked && compressedSizes
      ? compressedSizes
      : [source?.size, result?.size];
  originalSize.textContent = sizes[0] ? sizeLabel(sizes[0]) : '—';
  optimisedSize.textContent = sizes[1] ? sizeLabel(sizes[1]) : '—';
  const percent = sizes[1] ? (1 - sizes[1] / sizes[0]) * 100 : null;
  saving.textContent =
    percent === null ? '—' : Math.abs(percent).toFixed(1) + '%';
  savingLabel.textContent =
    percent === null ? 'reduction' : percent < 0 ? 'larger' : 'smaller';
  saving.dataset.growth = String(percent !== null && percent < 0);
  mobileSummary.textContent =
    percent === null
      ? ''
      : `${sizeLabel(sizes[1])}${gzip.checked && compressedSizes ? ' gzip' : ''} · ${saving.textContent} ${savingLabel.textContent}`;
  sizeBasis.textContent =
    gzip.checked && compressedSizes
      ? modeInput.value === 'aggressive'
        ? 'Gzip estimate; strategy selected by raw SVG size'
        : 'Gzip transfer-size estimate (download remains SVG)'
      : 'Raw SVG file sizes';
}
gzip.addEventListener('change', renderSizes);

function updateControls() {
  modeInput.disabled = busy;
  fileInput.disabled = busy;
  openFile.disabled = busy;
  pasteButton.disabled = busy;
  demoButton.disabled = busy;
  dropZone.classList.toggle('busy', busy);
  download.disabled = !result || busy;
  mobileDownload.disabled = !result || busy;
  mobileResultbar.hidden = !result || busy;
  reset.disabled = !source || busy;
  pasteInput.disabled = busy;
  pasteOptimise.disabled = busy;
  copy.disabled = !result || busy;
  for (const choice of choices) choice.disabled = !result || busy;
  gzip.disabled = busy;
}

function clearResult(keepLayout = false) {
  clearComparison(keepLayout);
  result = null;
  compressedSizes = null;
  gzipLabel.hidden = true;
  markupPanel.open = false;
  markupPanel.hidden = true;
  originalMarkup.value = '';
  resultMarkup.value = '';
  renderSizes();
  download.disabled = true;
}

async function optimise() {
  if (!source || busy) return;
  clearResult(true);
  busy = true;
  updateControls();
  status.textContent = 'Optimising…';
  try {
    const selectedMode = modeInput.value;
    let { blob, strategy } = await optimiseFile(source, selectedMode);
    if (!blob.size || blob.size > source.size)
      throw new Error('Invalid result.');
    let retainedReason = null;
    // Lossless is a verified browser output policy, not just an engine option.
    // Keep the download disabled until the actual candidate has been compared.
    if (selectedMode === 'lossless') {
      status.textContent = 'Verifying lossless output…';
      const verdict = await showComparison(source, blob, {
        requireExact: true,
      });
      ({ blob, retainedReason } = selectLosslessOutput(source, blob, verdict));
      if (retainedReason) {
        await showComparison(source, blob, { retainedReason });
      }
    }
    if (selectedMode === 'aggressive') {
      status.textContent = 'Comparing the smallest result…';
      await showComparison(source, blob);
    }
    result = blob;
    const [originalText, optimisedText] = await Promise.all([
      source.text(),
      blob.text(),
    ]);
    originalMarkup.value = originalText;
    resultMarkup.value = optimisedText;
    markupPanel.hidden = false;
    markupPanel.open = main.dataset.view === 'markup';
    if (typeof CompressionStream === 'function') {
      try {
        compressedSizes = await Promise.all([gzipSize(source), gzipSize(blob)]);
      } catch {
        compressedSizes = null;
      }
    }
    gzipLabel.hidden = !compressedSizes;
    renderSizes();
    status.textContent = retainedReason
      ? 'Original retained; no changes to your SVG. Try Balanced for a smaller file.'
      : selectedMode === 'aggressive'
        ? 'Smallest raw output: ' +
          strategy.charAt(0).toUpperCase() +
          strategy.slice(1) +
          ' strategy selected. Inspect the comparison.'
        : demoSource
          ? 'Example loaded. Paste or open your own SVG.'
          : blob.size === source.size
            ? 'No smaller raw file found. Inspect the result before downloading.'
            : 'Your optimised SVG is ready to download.';
    if (pastedSource) {
      pasteInput.value = '';
      pastePanel.open = false;
    }
    if (selectedMode === 'balanced') void showComparison(source, blob);
  } catch (error) {
    clearResult();
    status.textContent = error.message || 'Optimisation failed.';
    if (pastedSource) pastePanel.open = true;
  } finally {
    busy = false;
    updateControls();
    if (queuedInput) {
      const queued = queuedInput;
      queuedInput = null;
      choose([queued.file], queued.options);
    }
  }
}

function clearSelection(message = 'Ready when you are.') {
  source = null;
  pastedSource = false;
  demoSource = false;
  queuedInput = null;
  setView('optimised');
  fileInput.value = '';
  pasteInput.value = '';
  pastePanel.open = false;
  gzip.checked = false;
  dropLabel.textContent = 'Drop your SVG here';
  dropHint.textContent = 'Open a file or paste SVG anywhere';
  originalSize.textContent = '—';
  clearResult();
  status.textContent = message;
  updateControls();
}

function choose(files, options = {}) {
  if (files.length !== 1) {
    status.textContent = 'Drop one SVG file at a time.';
    return;
  }
  const file = files[0];
  if (
    !file.name.toLowerCase().endsWith('.svg') ||
    !file.size ||
    file.size > limit
  ) {
    status.textContent = 'Choose one nonempty .svg file up to 2 MiB.';
    return;
  }
  // A fast paste during start-up or optimisation replaces the previous queued
  // input, not an in-flight worker request. The queue is bounded to one file.
  if (busy) {
    queuedInput = { file, options };
    status.textContent = 'SVG queued…';
    return;
  }
  source = file;
  pastedSource = options.kind === 'paste';
  demoSource = options.kind === 'demo';
  pasteInput.value = pastedSource ? options.markup : '';
  if (!pastedSource) pastePanel.open = false;
  dropLabel.textContent = demoSource ? 'Crimson Orbit (example)' : source.name;
  dropHint.textContent = 'Drop or paste to replace';
  originalSize.textContent = sizeLabel(source.size);
  void optimise();
}

function looksLikeSvg(text) {
  // Classify only; the existing shared validator must still accept the full
  // UTF-8 document before it can reach the optimiser or renderer.
  const head = text.length > limit ? text.slice(0, limit) : text;
  let cursor = 0;
  while (cursor < head.length) {
    while (cursor < head.length && /[\s\uFEFF]/.test(head[cursor])) cursor++;
    if (
      head.startsWith('<svg', cursor) &&
      /[\s/>]/.test(head[cursor + 4] || '')
    )
      return true;
    if (head.startsWith('<!DOCTYPE svg', cursor)) return true;
    const close = head.startsWith('<!--', cursor)
      ? '-->'
      : head.startsWith('<?xml', cursor)
        ? '?>'
        : null;
    if (!close) return false;
    const end = head.indexOf(close, cursor);
    if (end < 0) return false;
    cursor = end + close.length;
  }
  return false;
}

function acceptMarkup(text) {
  if (!looksLikeSvg(text)) return false;
  if (text.length > limit) {
    status.textContent = 'Pasted SVG exceeds 2 MiB.';
    return true;
  }
  const file = new File([text], 'pasted.svg', { type: 'image/svg+xml' });
  if (file.size > limit) {
    status.textContent = 'Pasted SVG exceeds 2 MiB.';
    return true;
  }
  choose([file], { kind: 'paste', markup: text });
  return true;
}

function loadExample() {
  choose(
    [
      new File([createDemoSvg()], 'crimson-orbit.svg', {
        type: 'image/svg+xml',
      }),
    ],
    { kind: 'demo' },
  );
}

openFile.addEventListener('click', () => fileInput.click());
demoButton.addEventListener('click', loadExample);
fileInput.addEventListener('change', () => {
  if (fileInput.files.length) choose(fileInput.files);
  fileInput.value = '';
});

// Keyboard or native mobile paste only. Unrelated clipboard content is not
// intercepted, stored or sent anywhere. Explicit Paste SVG is the alternative.
document.addEventListener('paste', (event) => {
  const clipboard = event.clipboardData;
  if (!clipboard) return;
  const file = clipboard.files.length === 1 ? clipboard.files[0] : null;
  if (file && (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name))) {
    event.preventDefault();
    const svg = /\.svg$/i.test(file.name)
      ? file
      : new File([file], 'pasted.svg', { type: 'image/svg+xml' });
    choose([svg]);
    return;
  }
  const text =
    clipboard.getData('image/svg+xml') || clipboard.getData('text/plain');
  if (acceptMarkup(text)) event.preventDefault();
});

function openManualPaste() {
  pastePanel.open = true;
  pasteInput.focus();
}

pasteButton.addEventListener('click', async () => {
  if (busy) return;
  try {
    if (navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      if (acceptMarkup(text)) return;
    }
  } catch {
    /* Permission denied or unsupported: use the native paste field. */
  }
  openManualPaste();
  status.textContent = 'Paste SVG markup into the field.';
});

pasteOptimise.addEventListener('click', () => {
  if (!acceptMarkup(pasteInput.value)) {
    status.textContent = 'Paste a complete SVG document.';
    pasteInput.focus();
  }
});
copy.addEventListener('click', async () => {
  if (!result || busy) return;
  try {
    await navigator.clipboard.writeText(resultMarkup.value);
    status.textContent = 'Optimised SVG copied.';
  } catch {
    markupPanel.open = true;
    resultMarkup.focus();
    resultMarkup.select();
    status.textContent =
      'Optimised SVG selected. Use your device’s copy command.';
  }
});
modeInput.addEventListener('change', () => {
  modeNote.textContent = descriptions[modeInput.value];
  if (source) void optimise();
});
for (const eventName of ['dragenter', 'dragover']) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    if (event.dataTransfer)
      event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    if (!busy) dropZone.classList.add('dragging');
  });
}
dropZone.addEventListener('dragleave', (event) => {
  if (!dropZone.contains(event.relatedTarget))
    dropZone.classList.remove('dragging');
});
dropZone.addEventListener('drop', (event) => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
  if (event.dataTransfer) choose(event.dataTransfer.files);
});
// Do not let a mistargeted file drop navigate away from the tool.
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => {
  if (event.defaultPrevented) return;
  event.preventDefault();
  if (event.dataTransfer?.files.length) choose(event.dataTransfer.files);
});

function downloadResult() {
  if (!source || !result || busy) return;
  const url = URL.createObjectURL(result);
  const link = document.createElement('a');
  link.href = url;
  link.download = source.name.replace(/\.svg$/i, '') + '.min.svg';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
download.addEventListener('click', downloadResult);
mobileDownload.addEventListener('click', downloadResult);
reset.addEventListener('click', () => {
  if (busy) return;
  clearSelection();
});

// Preload the optimiser before accepting files, so the browser build can run offline.
busy = true;
updateControls();
status.textContent = 'Loading optimiser…';
initialiseOptimiser()
  .then(() => {
    busy = false;
    updateControls();
    if (queuedInput) {
      const queued = queuedInput;
      queuedInput = null;
      choose([queued.file], queued.options);
    } else loadExample();
  })
  .catch((error) => {
    status.textContent =
      error.message ||
      'Could not load the optimiser. Reload the page to try again.';
  });
