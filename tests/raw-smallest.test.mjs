import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeCandidates, nativePlan, smallestUnchecked} from '../bench/native.mjs';

const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + body + '</svg>';
const path = '<path fill="#ffffff" d="M 2.123 2 Q 8 10 20 10 T 22 20 Z"/>';
const expected = source => [source, ...Object.values(nativeCandidates(source))].reduce(
  (best, next) => Buffer.byteLength(next) < Buffer.byteLength(best) ? next : best);

test('unchecked proposal uses the stable UTF-8 minimum without a renderer', () => {
  for (const source of [svg(''), svg(path), svg(path+path), svg('<title>Été 雪</title>'+path),
    svg('<g transform="translate(0 0)">'+path+'</g>'), svg('<path d="M2 2A3 5 0 0118 8Z"/>')]) {
    assert.equal(smallestUnchecked(source), expected(source));
  }
  assert.equal(smallestUnchecked('<svg/>'), '<svg/>');
  assert.throws(() => smallestUnchecked('broken'), /Invalid native/);
});

test('large inputs use the same minimum via the separate generators', () => {
  const source = svg('<!--'+'é'.repeat(262145)+'-->'+path);
  assert.equal(nativePlan(source), null);
  assert.equal(smallestUnchecked(source), expected(source));
});
