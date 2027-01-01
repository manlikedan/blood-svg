#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { readdir, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { readBoundedFile } from '../lib/read-bounded.mjs';
import { MAX_SVG_BYTES, validateStaticSvg } from '../lib/static-svg.mjs';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const DEFAULT_SCALES = [1, 2];
const RSVG_CONVERT = process.env.RSVG_CONVERT ?? 'rsvg-convert';
const MAX_SIDE = 4096;
const MAX_PIXELS = 8 * 1024 * 1024;
const MAX_PNG_BYTES = 40 * 1024 * 1024;
function assertDimensions(width, height) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_SIDE ||
    height > MAX_SIDE ||
    width * height > MAX_PIXELS
  ) {
    throw new Error(
      'Render dimensions exceed the verification limit (4096px side, 8 MiPixels).',
    );
  }
}

function decodePng(bytes, label) {
  try {
    const buffer = Buffer.from(bytes);
    if (
      buffer.length < 24 ||
      !buffer
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      buffer.toString('ascii', 12, 16) !== 'IHDR'
    )
      throw new Error('Invalid PNG header');
    assertDimensions(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
    return PNG.sync.read(buffer);
  } catch (error) {
    throw new Error(
      `${label} did not produce a readable PNG: ${error.message}`,
    );
  }
}

function renderResvg(svgPath, scale, svg) {
  const scene = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: scale },
    font: { loadSystemFonts: svg.includes('<text') || svg.includes(':text') },
  });
  assertDimensions(scene.width * scale, scene.height * scale);
  const image = scene.render();
  assertDimensions(image.width, image.height);
  const { width, height } = image;
  if (
    Math.abs(width - scene.width * scale) > 1 ||
    Math.abs(height - scene.height * scale) > 1
  )
    throw Error(
      `resvg scale mismatch: ${width}×${height} at ${scale}x, base ${scene.width}×${scene.height}`,
    );
  const data = image.pixels;
  if (data.length !== 4 * width * height)
    throw Error('Unexpected raw pixel buffer size');
  return { width, height, data };
}

function renderRsvg(svgPath, scale, svg) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(RSVG_CONVERT, ['--zoom', String(scale)], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const stdout = [],
      stderr = [];
    let total = 0,
      errors = 0,
      failed = false;
    const stop = (message) => {
      if (failed) return;
      failed = true;
      clearTimeout(timer);
      child.kill('SIGKILL');
      rejectPromise(new Error(message));
    };
    const timer = setTimeout(
      () => stop('librsvg verification timed out.'),
      15000,
    );
    child.stdout.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_PNG_BYTES) stop('librsvg PNG exceeds the output limit.');
      if (!failed) stdout.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      errors += chunk.length;
      if (errors <= 65536) stderr.push(chunk);
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      failed = true;
      rejectPromise(error);
    });
    child.stdin.on('error', (error) =>
      stop('librsvg input failed: ' + error.message),
    );
    child.stdin.end(svg);
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (failed) return;
      if (code !== 0) {
        rejectPromise(
          new Error(
            `rsvg-convert failed for ${basename(svgPath)} at ${scale}x (exit ${code ?? signal}): ${Buffer.concat(stderr).toString('utf8').trim()}`,
          ),
        );
        return;
      }
      try {
        resolvePromise(
          decodePng(Buffer.concat(stdout), `rsvg-convert at ${scale}x`),
        );
      } catch (error) {
        rejectPromise(error);
      }
    });
  });
}

function comparePixels(reference, candidate) {
  const sameDimensions =
    reference.width === candidate.width &&
    reference.height === candidate.height;
  if (!sameDimensions) {
    return {
      ok: false,
      dimensions: {
        reference: [reference.width, reference.height],
        candidate: [candidate.width, candidate.height],
      },
      changedPixels: null,
      totalPixels: reference.width * reference.height,
      changedPixelsPercent: null,
      differingChannels: null,
      maxChannelDelta: null,
      meanAbsoluteChannelDelta: null,
    };
  }

  const pixelCount = reference.width * reference.height;
  let changedPixels = 0;
  let differingChannels = 0;
  let maxChannelDelta = 0;
  let totalAbsoluteDelta = 0;
  for (let i = 0; i < reference.data.length; i += 4) {
    let pixelChanged = false;
    for (let channel = 0; channel < 4; channel++) {
      const delta = Math.abs(
        reference.data[i + channel] - candidate.data[i + channel],
      );
      if (delta !== 0) {
        pixelChanged = true;
        differingChannels++;
        totalAbsoluteDelta += delta;
        if (delta > maxChannelDelta) maxChannelDelta = delta;
      }
    }
    if (pixelChanged) changedPixels++;
  }

  return {
    ok: changedPixels === 0,
    dimensions: [reference.width, reference.height],
    changedPixels,
    totalPixels: pixelCount,
    changedPixelsPercent:
      pixelCount === 0
        ? 0
        : Number(((changedPixels * 100) / pixelCount).toFixed(8)),
    differingChannels,
    maxChannelDelta,
    meanAbsoluteChannelDelta:
      reference.data.length === 0
        ? 0
        : Number((totalAbsoluteDelta / reference.data.length).toFixed(8)),
  };
}

function validateScales(scales) {
  if (
    !Array.isArray(scales) ||
    scales.length === 0 ||
    scales.length > 4 ||
    scales.some(
      (scale) =>
        typeof scale !== 'number' ||
        !Number.isFinite(scale) ||
        scale <= 0 ||
        scale > 4,
    )
  ) {
    throw new TypeError(
      'scales must be a non-empty array of finite positive numbers, for example [1, 2].',
    );
  }
  return [...new Set(scales)];
}

// Keep only the last original in memory when comparing consecutive tools.
// This is for self-contained, local fixtures. Never cache candidate images.
let lastReference;
/**
 * Compare one source SVG with one optimized SVG through two rasterizers.
 * Quality passes only when dimensions and every RGBA byte agree for both
 * engines at every requested scale.
 */
export async function verifyFile(
  originalPath,
  optimizedPath,
  scales = DEFAULT_SCALES,
) {
  const requestedScales = validateScales(scales);
  const bytes = await readBoundedFile(originalPath, MAX_SVG_BYTES);
  const candidateBytes = await readBoundedFile(optimizedPath, MAX_SVG_BYTES);
  // Render only the validated, bounded bytes, never reopen caller paths.
  validateStaticSvg(bytes);
  validateStaticSvg(candidateBytes);
  if (
    !lastReference ||
    originalPath !== lastReference.path ||
    !bytes.equals(lastReference.bytes)
  ) {
    lastReference = { path: originalPath, bytes, renders: new Map() };
  }
  // Capture the original-specific cache for this call. A concurrent verifier
  // must never replace the reference renders of an in-flight comparison.
  const referenceCache = lastReference.renders;
  const engines = [
    ['resvg', renderResvg],
    ['librsvg', renderRsvg],
  ];
  const comparisons = {};
  let ok = true;

  for (const [engineName, render] of engines) {
    comparisons[engineName] = {};
    for (const scale of requestedScales) {
      const key = engineName + ':' + scale;
      if (!referenceCache.has(key))
        referenceCache.set(key, render(originalPath, scale, bytes));
      const [reference, candidate] = await Promise.all([
        referenceCache.get(key),
        render(optimizedPath, scale, candidateBytes),
      ]);
      const comparison = comparePixels(reference, candidate);
      comparisons[engineName][`${scale}x`] = comparison;
      if (!comparison.ok) ok = false;
    }
  }

  return {
    ok,
    original: originalPath,
    optimized: optimizedPath,
    scales: requestedScales,
    engines: comparisons,
  };
}

async function svgFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter(
      (entry) => entry.isFile() && extname(entry.name).toLowerCase() === '.svg',
    )
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

export async function verifyDirectories(
  originalDirectory,
  optimizedDirectory,
  scales = DEFAULT_SCALES,
) {
  const [originalNames, optimizedNames] = await Promise.all([
    svgFiles(originalDirectory),
    svgFiles(optimizedDirectory),
  ]);
  const optimizedSet = new Set(optimizedNames);
  const missingOutputs = originalNames.filter(
    (name) => !optimizedSet.has(name),
  );
  const originalSet = new Set(originalNames);
  const unexpectedOutputs = optimizedNames.filter(
    (name) => !originalSet.has(name),
  );
  const files = [];
  for (const name of originalNames) {
    if (optimizedSet.has(name)) {
      files.push(
        await verifyFile(
          join(originalDirectory, name),
          join(optimizedDirectory, name),
          scales,
        ),
      );
    }
  }
  return {
    ok:
      missingOutputs.length === 0 &&
      unexpectedOutputs.length === 0 &&
      files.length > 0 &&
      files.every((file) => file.ok),
    originalDirectory,
    optimizedDirectory,
    scales: validateScales(scales),
    engines: ['resvg', 'librsvg'],
    matchedFiles: files.length,
    missingOutputs,
    unexpectedOutputs,
    files,
  };
}

function printSummary(report) {
  console.log(
    `Visual fidelity: ${report.ok ? 'PASS' : 'FAIL'} (${report.matchedFiles} matched SVGs, scales ${report.scales.map((scale) => `${scale}x`).join(', ')})`,
  );
  if (report.missingOutputs.length)
    console.log(`Missing optimized files: ${report.missingOutputs.join(', ')}`);
  if (report.unexpectedOutputs.length)
    console.log(
      `Unexpected optimized files: ${report.unexpectedOutputs.join(', ')}`,
    );
  for (const file of report.files) {
    const differing = [];
    for (const [engine, scales] of Object.entries(file.engines)) {
      for (const [scale, result] of Object.entries(scales)) {
        if (!result.ok) {
          const dims = Array.isArray(result.dimensions?.reference)
            ? ` dimensions ${result.dimensions.reference.join('×')} → ${result.dimensions.candidate.join('×')}`
            : '';
          differing.push(
            `${engine} ${scale}: ${result.changedPixels ?? 'size'} pixels differ${dims}, max Δ${result.maxChannelDelta ?? '—'}`,
          );
        }
      }
    }
    console.log(
      `  ${file.ok ? '✓' : '✗'} ${basename(file.original)}${differing.length ? ` — ${differing.join('; ')}` : ''}`,
    );
  }
}

async function main(argv) {
  const [, , originalArg, optimizedArg, jsonArg, scalesArg] = argv;
  if (!originalArg || !optimizedArg) {
    console.error(
      'Usage: node bench/quality.mjs ORIGINALS_DIR OPTIMIZED_DIR [report.json] [scales-json]',
    );
    console.error(
      'Example: node bench/quality.mjs bench/fixtures bench/out/svgo bench/out/quality.json "[1,2]"',
    );
    process.exitCode = 2;
    return;
  }
  let scales = DEFAULT_SCALES;
  if (scalesArg) {
    try {
      scales = JSON.parse(scalesArg);
      validateScales(scales);
    } catch (error) {
      console.error(`Invalid scales argument: ${error.message}`);
      process.exitCode = 2;
      return;
    }
  }

  const report = await verifyDirectories(
    resolve(originalArg),
    resolve(optimizedArg),
    scales,
  );
  printSummary(report);
  if (jsonArg) {
    await writeFile(resolve(jsonArg), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`JSON report: ${resolve(jsonArg)}`);
  }
  if (!report.ok) process.exitCode = 1;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv).catch((error) => {
    console.error(error.stack ?? error.message ?? String(error));
    process.exitCode = 1;
  });
}
