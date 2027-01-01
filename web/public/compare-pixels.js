/** Compare RGBA snapshots from an explicitly bounded browser canvas.
 * The optional map highlights changed pixels on a faint grayscale reference.
 */
export function comparePixels(original, optimised, map = null) {
  const limit = 1024 * 1024 * 4;
  if (
    !(original instanceof Uint8ClampedArray) ||
    !(optimised instanceof Uint8ClampedArray) ||
    original.length !== optimised.length ||
    !original.length ||
    original.length % 4 ||
    original.length > limit ||
    (map !== null &&
      (!(map instanceof Uint8ClampedArray) ||
        map.length !== original.length ||
        map.buffer === original.buffer ||
        map.buffer === optimised.buffer))
  ) {
    throw new Error('Invalid bounded RGBA comparison.');
  }
  let changed = 0,
    maxDelta = 0,
    visibleOriginal = 0,
    visibleOptimised = 0;
  for (let i = 0; i < original.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 4; c++)
      delta = Math.max(delta, Math.abs(original[i + c] - optimised[i + c]));
    if (delta) changed++;
    maxDelta = Math.max(maxDelta, delta);
    if (original[i + 3]) visibleOriginal++;
    if (optimised[i + 3]) visibleOptimised++;
    if (map) {
      if (delta) {
        map[i] = 255;
        map[i + 1] = 0;
        map[i + 2] = 110;
        map[i + 3] = 255;
      } else {
        const grey = Math.round(
          0.21 * original[i] + 0.72 * original[i + 1] + 0.07 * original[i + 2],
        );
        map[i] = map[i + 1] = map[i + 2] = grey;
        map[i + 3] = Math.round(original[i + 3] * 0.3);
      }
    }
  }
  return { changed, maxDelta, visibleOriginal, visibleOptimised };
}

/** Strict web Lossless policy. Only an exact, visible, sampled comparison
 * may release a rewritten candidate. Fail closed to the original bytes. */
export function selectLosslessOutput(source, candidate, verdict) {
  if (verdict?.kind === 'exact')
    return { blob: candidate, retainedReason: null };
  return {
    blob: new Blob([source], { type: 'application/octet-stream' }),
    retainedReason:
      'Lossless candidate not accepted. ' +
      (verdict?.detail || 'Pixel verification was inconclusive.'),
  };
}
