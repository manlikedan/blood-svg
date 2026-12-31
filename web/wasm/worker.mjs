// No SVG document, rendering, storage, network upload or host-native binding.
import sax from './sax-browser.mjs';
import {createStaticSvgValidator} from './static-svg-core.mjs';
import {prepareEngine, optimiseBytes, MAX_FILE_BYTES} from './engine.mjs';

const validate = createStaticSvgValidator(sax, text => new TextEncoder().encode(text).byteLength);
let module;
let busy = false;

try {
  const response = await fetch(new URL('blood-svg.wasm', import.meta.url), {credentials: 'omit'});
  if (!response.ok) throw new Error('Could not load the browser engine.');
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 8 * 1024 * 1024) throw new Error('Invalid engine asset size.');
  module = await prepareEngine(bytes);
  self.postMessage({type: 'ready'});
} catch {
  self.postMessage({type: 'init-error'});
}

self.onmessage = async ({data}) => {
  if (!module || busy || !data || data.type !== 'optimise' || !(data.buffer instanceof ArrayBuffer)) return;
  busy = true;
  try {
    const input = new Uint8Array(data.buffer);
    validate(input, {maxBytes: MAX_FILE_BYTES});
    const result = await optimiseBytes(module, input, data.mode);
    validate(result, {maxBytes: MAX_FILE_BYTES});
    self.postMessage({type: 'result', id: data.id, buffer: result.buffer}, [result.buffer]);
  } catch {
    self.postMessage({type: 'error', id: data.id, error: 'Could not optimise this static SVG within the supported limits.'});
  } finally {
    busy = false;
  }
};
