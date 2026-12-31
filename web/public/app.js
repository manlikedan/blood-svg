import {initialiseOptimiser, optimiseFile} from './optimiser.js';
import {clearComparison, showComparison} from './comparison.js';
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
const formatter = new Intl.NumberFormat();
const sizeLabel = size => formatter.format(size) + ' B';
const descriptions = {
  lossless: 'Conservative, with no intentional geometry rounding.',
  balanced: 'Smaller output; some pixels may change.',
  aggressive: 'More permissive rounding; inspect the result.'
};
const limit = 2 * 1024 * 1024;
let source = null;
let result = null;
let busy = false;
let compressedSizes = null;
let pastedSource = false;

// Compression and markup are derived locally from already validated bytes.
async function gzipSize(blob) {
  const stream = blob.stream().pipeThrough(new CompressionStream('gzip'));
  return (await new Response(stream).blob()).size;
}

function renderSizes() {
  const sizes = gzip.checked && compressedSizes ? compressedSizes : [source?.size, result?.size];
  originalSize.textContent = sizes[0] ? sizeLabel(sizes[0]) : '—';
  optimisedSize.textContent = sizes[1] ? sizeLabel(sizes[1]) : '—';
  saving.textContent = sizes[1] ? ((1 - sizes[1] / sizes[0]) * 100).toFixed(1) + '%' : '—';
  sizeBasis.textContent = gzip.checked && compressedSizes ? 'Gzip transfer-size estimate (download remains SVG)' : 'Raw SVG file sizes';
}
gzip.addEventListener('change', renderSizes);

function updateControls() {
  modeInput.disabled = busy;
  fileInput.disabled = busy;
  dropZone.classList.toggle('busy', busy);
  download.disabled = !result || busy;
  reset.disabled = !source || busy;
  pasteInput.disabled = busy;
  pasteOptimise.disabled = busy;
  copy.disabled = !result || busy;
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
    const blob = await optimiseFile(source, modeInput.value);
    if (!blob.size || blob.size > source.size) throw new Error('Invalid result.');
    result = blob;
    const [originalText, optimisedText] = await Promise.all([source.text(), blob.text()]);
    originalMarkup.value = originalText;
    resultMarkup.value = optimisedText;
    markupPanel.hidden = false;
    if (typeof CompressionStream === 'function') {
      try { compressedSizes = await Promise.all([gzipSize(source), gzipSize(blob)]); }
      catch { compressedSizes = null; }
    }
    gzipLabel.hidden = !compressedSizes;
    renderSizes();
    status.textContent = blob.size === source.size ? 'No smaller raw file found. Inspect the result before downloading.' : 'Your optimised SVG is ready to download.';
    if (pastedSource) { pasteInput.value = ''; pastePanel.open = false; }
    void showComparison(source,blob);
  } catch (error) {
    clearResult();
    status.textContent = error.message || 'Optimisation failed.';
    if (pastedSource) pastePanel.open = true;
  } finally {
    busy = false;
    updateControls();
  }
}

function clearSelection(message = 'Ready when you are.') {
  source = null;
  pastedSource = false;
  fileInput.value = '';
  pasteInput.value = '';
  pastePanel.open = false;
  gzip.checked = false;
  dropLabel.textContent = 'Drop your SVG here';
  originalSize.textContent = '—';
  clearResult();
  status.textContent = message;
  updateControls();
}

function choose(files, fromPaste = false) {
  if (busy) return;
  if (files.length !== 1) {
    clearSelection('Drop one SVG file at a time.');
    return;
  }
  const file = files[0];
  if (!file.name.toLowerCase().endsWith('.svg') || !file.size || file.size > limit) {
    clearSelection('Choose one nonempty .svg file up to 2 MiB.');
    return;
  }
  source = file;
  pastedSource = fromPaste;
  if (!fromPaste) { pasteInput.value = ''; pastePanel.open = false; }
  dropLabel.textContent = source.name;
  originalSize.textContent = sizeLabel(source.size);
  void optimise();
}

fileInput.addEventListener('change', () => {
  if (fileInput.files.length) choose(fileInput.files);
  fileInput.value = '';
});
pasteOptimise.addEventListener('click', () => {
  if (busy) return;
  const text = pasteInput.value;
  if (!text.trim()) {
    status.textContent = 'Paste SVG markup first.';
    pasteInput.focus();
    return;
  }
  const file = new File([text], 'pasted.svg', {type: 'image/svg+xml'});
  if (file.size > limit) {
    status.textContent = 'Pasted SVG exceeds 2 MiB.';
    pasteInput.focus();
    return;
  }
  choose([file], true);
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
    status.textContent = 'Optimised SVG selected. Use your device’s copy command.';
  }
});
modeInput.addEventListener('change', () => {
  modeNote.textContent = descriptions[modeInput.value];
  if (source) void optimise();
});
for (const eventName of ['dragenter', 'dragover']) {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    if (!busy) dropZone.classList.add('dragging');
  });
}
dropZone.addEventListener('dragleave', event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('dragging');
});
dropZone.addEventListener('drop', event => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
  if (event.dataTransfer) choose(event.dataTransfer.files);
});
// Do not let a mistargeted file drop navigate away from the tool.
window.addEventListener('dragover', event => event.preventDefault());
window.addEventListener('drop', event => event.preventDefault());

download.addEventListener('click', () => {
  if (!source || !result || busy) return;
  const url = URL.createObjectURL(result);
  const link = document.createElement('a');
  link.href = url;
  link.download = source.name.replace(/\.svg$/i, '') + '.min.svg';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
reset.addEventListener('click', () => {
  if (busy) return;
  clearSelection();
});

// Preload the optimiser before accepting files, so the browser build can run offline.
busy = true;
updateControls();
status.textContent = 'Loading optimiser…';
initialiseOptimiser().then(() => {
  busy = false;
  status.textContent = 'Ready when you are.';
  updateControls();
}).catch(error => {
  status.textContent = error.message || 'Could not load the optimiser. Reload the page to try again.';
});
