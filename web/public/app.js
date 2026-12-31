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

function updateControls() {
  modeInput.disabled = busy;
  fileInput.disabled = busy;
  dropZone.classList.toggle('busy', busy);
  download.disabled = !result || busy;
  reset.disabled = !source || busy;
}

function clearResult(keepLayout = false) {
  clearComparison(keepLayout);
  result = null;
  optimisedSize.textContent = '—';
  saving.textContent = '—';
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
    optimisedSize.textContent = sizeLabel(blob.size);
    saving.textContent = ((1 - blob.size / source.size) * 100).toFixed(1) + '%';
    status.textContent = blob.size === source.size ? 'No smaller result found. The download is unchanged.' : 'Your optimised SVG is ready to download.';
    void showComparison(source,blob);
  } catch (error) {
    clearComparison();
    status.textContent = error.message || 'Optimisation failed.';
  } finally {
    busy = false;
    updateControls();
  }
}

function clearSelection(message = 'Ready when you are.') {
  source = null;
  fileInput.value = '';
  dropLabel.textContent = 'Drop your SVG here';
  originalSize.textContent = '—';
  clearResult();
  status.textContent = message;
  updateControls();
}

function choose(files) {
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
  dropLabel.textContent = source.name;
  originalSize.textContent = sizeLabel(source.size);
  void optimise();
}

fileInput.addEventListener('change', () => {
  if (fileInput.files.length) choose(fileInput.files);
  fileInput.value = '';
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
