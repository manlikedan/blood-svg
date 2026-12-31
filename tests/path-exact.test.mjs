import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimise} from '../bench/native.mjs';
import {compareSet} from '../bench/large-render.mjs';

const wrap = (body) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72">' + body + '</svg>';

function checkExact(source, {changed = true} = {}) {
  const output = optimise(source);
  assert(Buffer.byteLength(output) <= Buffer.byteLength(source));
  if (changed) assert.notEqual(output, source, 'fixture should exercise path compression');
  assert.equal(optimise(output), output, 'path compression should be stable on a second pass');
  const result = compareSet(source, {output}, 64).results.output;
  assert(result.ok, JSON.stringify(result));
  for (const engine of ['resvg', 'librsvg']) {
    for (const scale of ['1x', '2x']) {
      const check = result.checks[`${engine}-${scale}`];
      assert.equal(check.changedPixels, 0, `${engine} ${scale}: ${JSON.stringify(check)}`);
      assert.equal(check.maxDelta, 0, `${engine} ${scale}: ${JSON.stringify(check)}`);
    }
  }
  return output;
}

test('path grammar compression preserves repeated movetos, packed arcs, floats, relative subpaths and closes', () => {
  const cases = [
    wrap('<path fill="#db5360" d="M 7,8 L 24,8 24,25 7,25 z M 38 35 L 58 35 58 58 38 58 Z"/>'),
    wrap('<path fill="#f1c744" stroke="#262626" stroke-width="2" d="M 12,36 A 12,12 0 0,1 36,36 A 12,12 0 0,1 12,36 Z"/>'),
    wrap('<path fill="#4869bd" d="M +0007.5000,8.2500 L 60.0000,8.2500 60.0000,60.0000 7.5000,60.0000 Z"/>'),
    wrap('<path fill="#46a879" fill-rule="evenodd" d="M 12 12 l 40 0 v 40 h -40 z m 8 -8 l 0 24 24 0 0 -24 z"/>'),
  ];
  for (const source of cases) checkExact(source);
});

test('cubic and quadratic reflection commands retain their reflected control points', () => {
  const source = wrap('<path fill="#e59a42" stroke="#332b2b" stroke-width="1.5" d="M 7 39 C 7 12 25 12 25 39 S 48 65 61 36 Q 50 13 38 36 T 16 37 Z"/>');
  checkExact(source);
});

test('marker-bearing paths keep endpoint and vertex placement after compression', () => {
  const source = wrap('<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8z" fill="#1d2939"/></marker></defs>' +
    '<path fill="none" stroke="#1d2939" stroke-width="2" marker-start="url(#arrow)" marker-mid="url(#arrow)" marker-end="url(#arrow)" d="M 8 56 L 20 18 34 52 48 18 62 56"/>');
  const output = checkExact(source);
  assert.equal((output.match(/marker-(?:start|mid|end)=/g) ?? []).length, 3);
});

test('an incomplete path command is retained without affecting nearby visible geometry', () => {
  const source = wrap('<path fill="#8a5dbb" d="M 8 8 L 32 8 32 32 8 32 Z"/><path fill="#285c9c" d="M1 2L3"/>');
  const output = checkExact(source, {changed: false});
  assert(output.includes('d="M1 2L3"'));
});

test('only exact reflected handles can become smooth commands', () => {
  const path = (a, b) => wrap('<path d="M 10 11 C 15 50 23 55 33 25 C 43 '+a+' 50 10 55 40 Q 61 45 58 51 Q 55 '+b+' 39 56 Z"/>');
  const exact = checkExact(path('-5', '57'));
  assert.match(exact, /S50 10 55 40/);
  assert.match(exact, /T39 56/);
  const near = checkExact(path('-5.000001', '57.000001'));
  assert.doesNotMatch(near.match(/ d="([^"]+)"/)[1], /[SsTt]/);
  assert.match(near, /-5\.000001/);
});

test('an arc keeps its relative chain until an absolute endpoint resets the pen', () => {
  const output = checkExact(wrap('<path d="M 15 15 A 6.125 7.75 0 1 0 22 25 l -10 -16 22 20 L 34 48 L 35 49"/>'));
  assert.match(output, /A6\.125 7\.75 0 1022 25l-10-16 22 20L34 48l1 1/);
});

test('long decimal coordinates survive beyond the coordinate selector precision', () => {
  const output = checkExact(wrap('<path d="M 13.12345678912 13 L 14.12345678912 60 60 60 60 18 Z"/>'));
  assert.match(output, /13\.12345678912 13L14\.12345678912 60/);
});

test('only an explicit close replaces the return line on an eligible fill', () => {
  const points = 'M 12 10 L 16 32 L 31 12 L 12 10';
  const open = checkExact(wrap('<path d="'+points+'"/>'));
  const closed = checkExact(wrap('<path d="'+points+' Z"/>'));
  const stroked = checkExact(wrap('<path d="'+points+' Z" stroke="red"/>'));
  assert.match(open, /(?:31 12 12 10|15-20-19-2)"/);
  assert.match(closed, /31 12Z"/);
  assert.match(stroked, /(?:31 12 12 10|15-20-19-2)Z"/);
});

test('equal-length command choices look ahead across repeated lines', () => {
  const shape = checkExact(wrap('<path stroke="red" d="M51 50L48 48 46 46Z M40 10H30 28 27 26 25"/>'));
  assert.match(shape, /m51 50-3-2-2-2Z/);
  assert.match(shape, /H30h-2-1-1-1/);
});
