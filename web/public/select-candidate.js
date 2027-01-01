/** Web Aggressive is a size tournament across the three Blood strategies.
 * Candidate validation is a caller-supplied static SVG policy. Each attempt is
 * sequential; the caller owns the existing overall execution deadline.
 */
const STRATEGIES = Object.freeze(['lossless', 'balanced', 'aggressive']);

export async function selectCandidate(
  input,
  requestedMode,
  run,
  validate,
  signal,
) {
  if (
    !(input instanceof Uint8Array) ||
    !input.byteLength ||
    !STRATEGIES.includes(requestedMode)
  ) {
    throw new Error('Invalid SVG candidate request.');
  }
  const modes = requestedMode === 'aggressive' ? STRATEGIES : [requestedMode];
  let best = null;
  for (const strategy of modes) {
    signal?.throwIfAborted();
    try {
      const bytes = await run(input, strategy);
      signal?.throwIfAborted();
      if (
        !(bytes instanceof Uint8Array) ||
        !bytes.byteLength ||
        bytes.byteLength > input.byteLength
      ) {
        throw new Error('Invalid SVG candidate bytes.');
      }
      validate(bytes);
      // Stable ties retain the earlier, more conservative engine strategy.
      if (!best || bytes.byteLength < best.bytes.byteLength)
        best = { bytes, strategy };
    } catch (error) {
      signal?.throwIfAborted();
      if (modes.length === 1) throw error;
      // An invalid or failed candidate is never eligible to win.
    }
  }
  if (!best) throw new Error('No valid SVG candidate was produced.');
  return best;
}
