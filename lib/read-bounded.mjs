import {constants} from 'node:fs';
import {open} from 'node:fs/promises';

/** Read a regular file through one descriptor, without following a final
 * symlink, blocking on a pipe, or allocating more than the configured cap. */
export async function readBoundedFile(path, maxBytes) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error('Expected a regular SVG file.');
    if (info.size > maxBytes) throw new Error('SVG exceeds the size limit.');
    const chunks = [];
    let total = 0;
    while (total <= maxBytes) {
      const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, maxBytes + 1 - total));
      const {bytesRead} = await file.read(chunk, 0, chunk.length, total);
      if (!bytesRead) return Buffer.concat(chunks, total);
      total += bytesRead;
      if (total > maxBytes) throw new Error('SVG exceeds the size limit.');
      chunks.push(chunk.subarray(0, bytesRead));
    }
    throw new Error('SVG exceeds the size limit.');
  } finally { await file.close(); }
}
