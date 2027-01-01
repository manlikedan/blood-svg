import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'verify-svg-'));
const input = join(dir, 'blood-output.svg');
const data = readFileSync('work/input/whitespace-metadata.svg');
writeFileSync(input, data);
const run = (src, dest, env = {}) =>
  spawnSync(process.execPath, ['scripts/verified.mjs', src, dest], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });

test('verified command writes an exact, smaller SVG and refuses overwrite', () => {
  const dest = join(dir, 'one', 'optimised.svg');
  const p = run(input, dest);
  assert.equal(p.status, 0, p.stderr);
  assert.match(p.stdout, /VERIFIED/);
  const out = readFileSync(dest);
  assert.ok(out.length < data.length);
  assert.equal(run(input, dest).status, 1);
  assert.equal(run(input, input).status, 1);
  assert.deepEqual(readFileSync(input), data);
  assert.deepEqual(readFileSync(dest), out);
});

test('a missing rasterizer produces a labelled byte-identical fallback', () => {
  const dest = join(dir, 'fallback.svg');
  const p = run(input, dest, { RSVG_CONVERT: join(dir, 'missing-renderer') });
  assert.equal(p.status, 2, p.stderr);
  assert.match(p.stderr, /FALLBACK/);
  assert.deepEqual(readFileSync(dest), data);
});

test('a pixel mismatch in just one renderer at 2x restores the original', () => {
  const renderer = join(dir, 'simulated-regression');
  // Simulate a renderer disagreement on only one of the four comparisons.
  writeFileSync(
    renderer,
    [
      '#!/bin/sh',
      'test "$#" -eq 2 || exit 99',
      'content=$(mktemp)',
      'trap \'rm -f "$content"\' EXIT',
      'cat > "$content"',
      'if [ "$2" = 2 ] && ! cmp -s "$content" "$RSVG_TEST_ORIGINAL"; then',
      '  sed "s/#286090/#286091/g" "$content" | rsvg-convert --zoom 2',
      'else rsvg-convert "$@" < "$content"; fi',
      '',
    ].join('\n'),
    { mode: 0o700 },
  );
  const dest = join(dir, 'pixel-fallback.svg');
  const p = run(input, dest, {
    RSVG_CONVERT: renderer,
    RSVG_TEST_ORIGINAL: input,
  });
  assert.equal(p.status, 2, p.stderr);
  assert.match(p.stderr, /librsvg 2x changed [1-9]\d* pixels/);
  assert.deepEqual(readFileSync(dest), data);
});

test('malformed, remote and active inputs create no output', () => {
  const bad = join(dir, 'bad.svg'),
    dest = join(dir, 'unexpected.svg');
  for (const xml of [
    '<svg><g></svg>',
    '<!DOCTYPE svg><svg/>',
    '<svg><image href="file:///example"/></svg>',
    '<svg><style><![CDATA[.a {fill:url(https://example.org/a)}]]></style></svg>',
    '<svg onload="alert(1)"/>',
    '<svg><script>example()</script></svg>',
    Buffer.from([0xff, 0x00]),
  ]) {
    writeFileSync(bad, xml);
    const p = run(bad, dest);
    assert.equal(p.status, 1, p.stderr);
    assert.ok(!existsSync(dest));
  }
});
