// Browser transport. The only transfer of file contents is to an in-page Worker.
let worker;
let readiness;
let pending;
let sequence = 0;
const TIMEOUT_MS = 15000;

function stop(error) {
  worker?.terminate();
  worker = undefined;
  readiness = undefined;
  if (pending) {
    const task = pending;
    pending = undefined;
    clearTimeout(task.timer);
    task.reject(error);
  }
}

export function initialiseOptimiser() {
  if (readiness) return readiness;
  readiness = new Promise((resolve, reject) => {
    let initialised = false;
    const instance = new Worker(new URL('worker.mjs', import.meta.url), {type: 'module'});
    worker = instance;
    const timer = setTimeout(() => fail(new Error('The browser engine did not load in time.')), TIMEOUT_MS);
    function fail(error) {
      clearTimeout(timer);
      if (!initialised) reject(error);
      if (worker === instance) stop(error);
    }
    instance.onmessage = ({data}) => {
      if (data.type === 'ready') {
        initialised = true;
        clearTimeout(timer);
        resolve();
        return;
      }
      if (data.type === 'init-error') {
        fail(new Error('Could not load the WebAssembly engine.'));
        return;
      }
      if (!pending || data.id !== pending.id) return;
      const task = pending;
      pending = undefined;
      clearTimeout(task.timer);
      if (data.type === 'result' && data.buffer instanceof ArrayBuffer && data.buffer.byteLength <= task.maxBytes && data.buffer.byteLength > 0 &&
          (task.mode === 'aggressive' ? ['lossless','balanced','aggressive'].includes(data.strategy) : data.strategy === task.mode)) {
        task.resolve({blob:new Blob([data.buffer], {type: 'application/octet-stream'}), strategy:data.strategy});
      } else task.reject(new Error(data.error || 'Unexpected engine result.'));
    };
    instance.onerror = () => fail(new Error('The browser optimiser stopped unexpectedly.'));
    instance.onmessageerror = () => fail(new Error('The browser optimiser returned an invalid result.'));
  });
  return readiness;
}

export async function optimiseFile(file, mode) {
  await initialiseOptimiser();
  if (pending) throw new Error('An optimisation is already running.');
  const buffer = await file.arrayBuffer();
  if (!worker) throw new Error('Browser optimiser is not ready.');
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => stop(new Error('Optimisation timed out; the worker was stopped. Try a smaller SVG.')), TIMEOUT_MS);
    pending = {id, timer, resolve, reject, maxBytes: file.size, mode};
    try {
      worker.postMessage({type: 'optimise', id, mode, buffer}, [buffer]);
    } catch {
      stop(new Error('Could not submit the browser optimisation.'));
    }
  });
}
