/** ABI bridge for the same Blood SVG native engine compiled as WebAssembly. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_MEMORY_BYTES = 128 * 1024 * 1024;
const MODES = Object.freeze({lossless: 0, balanced: 1, aggressive: 2});

// Read the declared memory section of this freestanding Wasm32 binary.
// A failed memory.grow alone could reflect the host's RAM rather than a limit.
export function declaredMemoryMaximum(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 8 || bytes.byteLength > 8 * 1024 * 1024 ||
      bytes[0] !== 0 || bytes[1] !== 97 || bytes[2] !== 115 || bytes[3] !== 109 ||
      bytes[4] !== 1 || bytes[5] !== 0 || bytes[6] !== 0 || bytes[7] !== 0) {
    throw new Error('Invalid WebAssembly engine header.');
  }
  let position = 8;
  function u32(end) {
    let value = 0;
    for (let i=0; i<5; i++) {
      if (position >= end) throw new Error('Truncated WebAssembly section.');
      const byte = bytes[position++];
      value += (byte & 127) * (128 ** i);
      if (!(byte & 128)) {
        if (value > 0xffffffff) throw new Error('Invalid WebAssembly section length.');
        return value;
      }
    }
    throw new Error('Invalid WebAssembly integer.');
  }
  while (position < bytes.length) {
    const id = bytes[position++];
    const length = u32(bytes.length);
    const end = position + length;
    if (end > bytes.length) throw new Error('Truncated WebAssembly section.');
    if (id === 5) {
      const count = u32(end);
      const flags = u32(end);
      if (count !== 1 || flags !== 1) throw new Error('Expected one bounded, unshared Wasm32 memory.');
      const minimum = u32(end);
      const maximum = u32(end);
      if (position !== end || minimum > maximum || maximum * 65536 > MAX_MEMORY_BYTES) {
        throw new Error('WebAssembly memory exceeds the supported limit.');
      }
      return maximum * 65536;
    }
    position = end;
  }
  throw new Error('WebAssembly memory declaration missing.');
}

export async function prepareEngine(bytes) {
  declaredMemoryMaximum(bytes);
  const module = await WebAssembly.compile(bytes);
  if (WebAssembly.Module.imports(module).length !== 0) {
    throw new Error('The browser engine must be freestanding and have no host imports.');
  }
  const exports = new Map(WebAssembly.Module.exports(module).map(({name, kind}) => [name, kind]));
  for (const [name, kind] of [['memory', 'memory'], ['blood_alloc', 'function'], ['blood_free', 'function'], ['svgopt_minify_mode', 'function']]) {
    if (exports.get(name) !== kind) throw new Error('Unexpected Blood SVG ABI: ' + name);
  }
  return module;
}

export async function optimiseBytes(module, input, mode) {
  if (!(input instanceof Uint8Array) || input.byteLength === 0 || input.byteLength > MAX_FILE_BYTES || !Object.hasOwn(MODES, mode)) {
    throw new Error('Choose one SVG file up to 2 MiB and a valid optimisation mode.');
  }
  // Each file gets independent memory and runtime state. Never reuse an instance
  // following a trap or failed allocation.
  const instance = await WebAssembly.instantiate(module, {});
  const e = instance.exports;
  if (e.memory.buffer.byteLength > MAX_MEMORY_BYTES) throw new Error('Engine memory limit exceeded.');
  e.__wasm_call_ctors?.();
  const n = input.byteLength;
  let src = 0;
  let dst = 0;
  try {
    src = e.blood_alloc(n, 16) >>> 0;
    dst = e.blood_alloc(n, 16) >>> 0;
    if (!src || !dst || src + n > e.memory.buffer.byteLength || dst + n > e.memory.buffer.byteLength ||
        (src < dst+n && dst < src+n)) {
      throw new Error('Engine could not allocate separate input and output buffers.');
    }
    new Uint8Array(e.memory.buffer, src, n).set(input);
    const written = e.svgopt_minify_mode(src, n, dst, n, MODES[mode]);
    if (typeof written !== 'bigint' || written <= 0n || written > BigInt(n) ||
        e.memory.buffer.byteLength > MAX_MEMORY_BYTES || dst + Number(written) > e.memory.buffer.byteLength) {
      throw new Error('The SVG could not be optimised within the supported limits.');
    }
    // Copy before freeing memory or dropping the instance.
    return new Uint8Array(e.memory.buffer, dst, Number(written)).slice();
  } finally {
    if (dst) e.blood_free(dst, n);
    if (src) e.blood_free(src, n);
  }
}
