import test from 'node:test';
import assert from 'node:assert/strict';
import {compareSet, visualSummary, VISUAL_LIMITS} from '../bench/large-render.mjs';

const xml = (body, side = 64) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+side+' '+side+'">'+body+'</svg>';
const square = (colour, side = 64, x = 0, y = 0, opacity = 1) =>
  '<rect x="'+x+'" y="'+y+'" width="'+side+'" height="'+side+'" fill="'+colour+'" opacity="'+opacity+'"/>';
const black = xml(square('#000'));
const loose = {rms: 255, localRms: 255, peak: 255, hotFraction: 1};

test('exact pixels and the visual estimate are independent for all five candidates', () => {
  const one = xml(square('#010000'));
  const {results} = compareSet(black, {blood:black, balanced:one, aggressive:one, svgo:one, oxvg:one}, 64);
  assert.deepEqual(results.blood.visual, {ok:true, rms:0, localRms:0, peak:0, hotFraction:0});
  assert(results.blood.ok);
  for (const name of ['balanced','aggressive','svgo','oxvg']) {
    assert(!results[name].ok);
    assert.deepEqual(results[name].visual, {ok:true, rms:1, localRms:1, peak:1, hotFraction:0});
    assert.equal(Object.keys(results[name].checks).length, 6);
    assert(!visualSummary(results[name], {...VISUAL_LIMITS, rms:0.99}).ok);
    assert(visualSummary(results[name], {...VISUAL_LIMITS, rms:1}).ok);
  }
  const changed = compareSet(black, {one}, 64, {...VISUAL_LIMITS, peak:0}).results.one;
  assert(!changed.ok && !changed.visual.ok);
  assert.throws(() => compareSet(black, {one}, 64, {...VISUAL_LIMITS, hotFraction:2}), /hotFraction/);
});

test('white background and transparency can reveal a change larger than the raw byte differences', () => {
  const source = xml(square('#fff', 64, 0, 0, 0.25));
  const out = xml(square('#000', 64, 0, 0, 0.5));
  const {results} = compareSet(source, {out}, 64);
  for (const name of ['resvg-1x', 'resvg-2x', 'librsvg-1x', 'librsvg-2x']) {
    const check = results.out.checks[name];
    assert.equal(check.maxDelta, 64);
    assert.deepEqual(check.visual, {rms:128, localRms:128, peak:128, hotFraction:1});
  }
  assert(!results.out.visual.ok);
});

test('small concentrated changes and strong isolated pixels trigger distinct visual limits', () => {
  const patch = (colour, size) => xml(square('#000') + square(colour, size));
  const {results} = compareSet(black, {
    corner: patch('#070000',8), dot:patch('#210000',1), mild:patch('#0c0000',1), hot:patch('#0d0000',1),
  }, 64);
  const {corner,dot,mild,hot} = results;
  assert.deepEqual(corner.visual, {ok:false, rms:7/8, localRms:7, peak:7, hotFraction:0});
  assert(visualSummary(corner, {...VISUAL_LIMITS, localRms:7}).ok);
  assert(!visualSummary(dot, {...loose, peak:32}).ok);
  assert.equal(dot.visual.peak, 33);
  assert.equal(mild.visual.hotFraction, 0);
  assert.equal(hot.visual.hotFraction, 1/4096);
  assert.equal(hot.checks['resvg-1x'].visual.localRms, 13/8);
  assert.equal(hot.checks['resvg-2x'].visual.localRms, 13/4);
  assert.equal(hot.visual.localRms, 13/4);
  assert(!visualSummary(hot, {...VISUAL_LIMITS, hotFraction:0}).ok);
});

test('partial edge tiles only average over real pixels', () => {
  const source = xml(square('#000',9),9);
  const out = xml(square('#000',9) + square('#080000',1,8,8),9);
  const result = compareSet(source,{out},9).results.out;
  assert.equal(result.visual.localRms, 8);
  assert.equal(result.visual.rms, 8/9);
  assert(!result.visual.ok);
});

test('missing, broken, resized or blank output cannot pass by relaxing error limits', () => {
  const source = xml(square('#000',1,0,0,0.004));
  const resized = source.replace('viewBox', 'width="128" height="128" viewBox');
  const {results} = compareSet(source, {resized,broken:'<svg>',blank:xml('')}, 64, loose);
  for (const result of Object.values(results)) assert(!result.ok && !result.visual.ok);
  assert(results.blank.checks['resvg-1x'].visual.blankMismatch);
  assert(!visualSummary({checks:{}}, loose).ok);
});
