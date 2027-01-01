import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateStaticSvg, MAX_SVG_BYTES } from '../lib/static-svg.mjs';
import { readBoundedFile } from '../lib/read-bounded.mjs';
import { optimise } from '../bench/native.mjs';
import { verifyFile } from '../bench/quality.mjs';

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg"><path d="M1 2L3 4"/></svg>';
test('static parser preserves input and permits local fragment references', () => {
  assert.equal(validateStaticSvg(svg), svg);
  const local =
    '<svg><defs><path id="a" d="M1 2"/></defs><use href="#a"/></svg>';
  assert.equal(validateStaticSvg(local), local);
});
test('static parser fails closed on external, active, namespaced and complex material', () => {
  const bad = [
    '<!DOCTYPE svg [<!ENTITY probe "x">]><svg/>',
    '<?xml-stylesheet href="file:///tmp/x"?><svg/>',
    '<svg xmlns:x="http://example.invalid"><x:script/></svg>',
    '<svg xmlns:x="http://example.invalid" x:onload="x"/>',
    '<svg xml:base="file:///tmp/"><path/></svg>',
    '<svg><image href="data:image/png;base64,AAAA"/></svg>',
    '<svg><image href="//example.invalid/a"/></svg>',
    '<svg><use href="&#x68;ttps://example.invalid/p"/></svg>',
    '<svg><path style="fill:u/**/rl(https://example.invalid)"/></svg>',
    '<svg><style>@ import "file:///tmp/x";</style></svg>',
    '<svg><style>path {fill: u\\72l(file:///tmp/x)}</style></svg>',
    '<svg><foreignObject/></svg>',
    '<svg><style>path {fill:url(#a}</style></svg>',
    '<svg>' + '<g>'.repeat(130) + '</g>'.repeat(130) + '</svg>',
    '<svg>' + '<path/>'.repeat(50001) + '</svg>',
    Buffer.from([255, 254]),
  ];
  for (const input of bad)
    assert.throws(() => validateStaticSvg(input), String(input).slice(0, 80));
  assert.throws(() => validateStaticSvg(svg, { maxBytes: 8 }), /size limit/);
});
test('bounded reader rejects oversized inputs and symbolic links', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'blood-security-'));
  try {
    const path = join(dir, 'a.svg'),
      link = join(dir, 'link.svg');
    await writeFile(path, svg);
    await symlink(path, link);
    assert.equal((await readBoundedFile(path, 100)).toString(), svg);
    await assert.rejects(readBoundedFile(path, 8), /size limit/);
    await assert.rejects(readBoundedFile(link, 100));
    await assert.rejects(readBoundedFile(dir, 100));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('native wrapper and CLI fail closed on oversized source', () => {
  const tooLarge = '<svg>' + ' '.repeat(MAX_SVG_BYTES) + '</svg>';
  assert.throws(() => optimise(tooLarge), /input limit/);
  const p = spawnSync('./bin/blood-svg', [], {
    input: tooLarge,
    maxBuffer: 1024 * 1024,
    timeout: 15000,
  });
  assert.notEqual(p.status, 0);
  assert.equal(p.stdout.length, 0);
});

test('standalone pixel verifier rejects active SVG before rendering', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'blood-verify-policy-'));
  try {
    const source = join(directory, 'source.svg'),
      candidate = join(directory, 'candidate.svg');
    const clean =
      '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2"/></svg>';
    await writeFile(source, clean);
    await writeFile(
      candidate,
      clean.replace('</svg>', '<script>void 0</script></svg>'),
    );
    await assert.rejects(
      verifyFile(source, candidate, [1]),
      /self-contained static SVG/i,
    );
    await writeFile(candidate, clean);
    assert.equal((await verifyFile(source, candidate, [1])).ok, true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('concurrent verifiers do not share mismatched reference images', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'blood-concurrent-verify-'));
  try {
    const paths = ['red', 'blue'].map((name) => join(directory, name + '.svg'));
    for (let i = 0; i < paths.length; i++) {
      await writeFile(
        paths[i],
        '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="' +
          (i === 0 ? 'red' : 'blue') +
          '"/></svg>',
      );
    }
    const results = await Promise.all(
      paths.map((path) => verifyFile(path, path, [1, 2])),
    );
    assert.ok(results.every((result) => result.ok));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
