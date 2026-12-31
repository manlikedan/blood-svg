#!/usr/bin/env node

import { gzipSync } from 'node:zlib';
import { cpus, platform, release, arch } from 'node:os';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimize as optimizeSvgo } from 'svgo';
import { optimise as optimizeOxvg } from '@oxvg/napi';
import { optimise as optimizeBlood } from './native.mjs';
import { verifyFile } from './quality.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(scriptDir, '..');
const DEFAULT_INPUT = join(projectDir, 'work/input');
const OUTPUT_ROOT = join(projectDir, 'work/output');
const RESULTS_ROOT = join(projectDir, 'results');
const QUICK_OUTPUT_ROOT = join(projectDir, 'work/quick-output');
const QUICK_RESULTS_ROOT = join(projectDir, 'work/quick-results');
const TOOLS = [
  { id: 'blood', name: 'Blood', optimize: optimizeBlood },
  { id: 'svgo', name: 'SVGO', optimize: (svg) => optimizeSvgo(svg).data },
  { id: 'oxvg', name: 'OXVG', optimize: optimizeOxvg },
];
const DEFAULT_SCALES = [1, 2];

function parseArgs(argv) {
  const options = { inputDir: DEFAULT_INPUT, filter: null, quick: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--quick') {
      options.quick = true;
    } else if (arg === '--filter') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('--filter requires a regular expression.');
      options.filter = new RegExp(argv[++i]);
    } else if (arg.startsWith('--filter=')) {
      options.filter = new RegExp(arg.slice('--filter='.length));
    } else if (arg === '--input') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('--input requires a directory.');
      options.inputDir = resolve(argv[++i]);
    } else if (arg.startsWith('--input=')) {
      options.inputDir = resolve(arg.slice('--input='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function help() {
  console.log([
    'Usage: node bench/run.mjs [--filter REGEX] [--quick] [--input DIR]',
    '',
    'Reads matched SVGs from work/input, times Blood, SVGO, and OXVG, then',
    'checks pixel equality with resvg and librsvg at 1x and 2x.',
    '--quick writes only to work/quick-output and work/quick-results.',
    '--filter applies a JavaScript regular expression to fixture basenames.',
  ].join('\n'));
}

function categoryFor(name) {
  if (/^css-\d+\.svg$/i.test(name)) return 'CSS scaling';
  if (/^bs-/i.test(name)) return 'Bootstrap icons';
  if (/^flag-/i.test(name)) return 'Flags';
  return 'Generated edge cases';
}

function sampleCount(firstMs) {
  if (firstMs < 5) return 9;
  if (firstMs < 20) return 7;
  if (firstMs < 100) return 5;
  return 3;
}


function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const center = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[center]
    : (sorted[center - 1] + sorted[center]) / 2;
}

function roundMs(value) {
  return Number(value.toFixed(value < 10 ? 6 : 3));
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}

function getGitRevision() {
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
      cwd: projectDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() || null;
  } catch {
    return null;
  }
}

function formatBytes(bytes) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 1048576 ? 1 : 2)} KiB`;
}

function formatMs(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`;
  return `${value.toFixed(value < 0.1 ? 4 : value < 10 ? 2 : 1)} ms`;
}

function formatSpeedup(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}×`;
}

function geoMean(values) {
  const usable = values.filter((value) => value > 0 && Number.isFinite(value));
  return usable.length
    ? Math.exp(usable.reduce((sum, value) => sum + Math.log(value), 0) / usable.length)
    : null;
}

function summarizeGroup(rows, engineId) {
  const usable = rows.filter((row) => row.engines[engineId]?.medianMs != null);
  const times = usable.map((row) => row.engines[engineId].medianMs);
  const baselineRatios = usable
    .filter((row) => row.engines.svgo?.medianMs > 0)
    .map((row) => row.engines.svgo.medianMs / row.engines[engineId].medianMs);
  const originalBytes = rows.reduce((sum, row) => sum + row.input.bytes, 0);
  const outputBytes = rows.reduce(
    (sum, row) => sum + (row.engines[engineId]?.bytes ?? 0),
    0,
  );
  return {
    files: rows.length,
    measured: usable.length,
    medianMs: times.length ? median(times) : null,
    p95Ms: times.length ? percentile(times, 0.95) : null,
    geoMeanSpeedupVsSvgo: engineId === 'svgo' ? 1 : geoMean(baselineRatios),
    inputBytes: originalBytes,
    outputBytes: usable.length === rows.length ? outputBytes : null,
    sizeChangePercent: usable.length === rows.length && originalBytes
      ? ((outputBytes / originalBytes) - 1) * 100
      : null,
    pixelExactFiles: usable.filter((row) => row.engines[engineId].quality?.ok === true).length,
    qualityChecked: usable.filter((row) => row.engines[engineId].quality).length,
    qualityErrors: usable.filter((row) => row.engines[engineId].quality?.error).length,
  };
}

function totals(rows) {
  const subsets = [
    ['All', rows],
    ['Real', rows.filter(r => /^(bs-|flag-)/.test(r.name))],
    ['CSS scaling', rows.filter(r=>r.group === 'CSS scaling')],
    ['Other generated', rows.filter(r=>r.group === 'Generated edge cases')]
  ];
  return subsets.filter(([,files])=>files.length).flatMap(([name,files]) =>
    TOOLS.map(({id,name:tool})=>{
      const results=files.map(f=>f.engines[id]);
      const sum=key=>results.reduce((n,r)=>n+r[key],0);
      const exact=results.filter(r=>r.quality?.ok).length;
      const stats=results.every(r=>r.status==='ok')
        ? [formatMs(sum('medianMs')),sum('bytes'),sum('gzipBytes')] : ['—','—','—'];
      return '| '+[name,tool,...stats,exact+'/'+files.length].join(' | ')+' |';
    }));
}

export function makeMarkdown(report) {
  const lines = [
    '# Blood SVG optimiser benchmark',
    '',
    `Run: ${report.run.startedAt} · ${report.run.node} · ${report.run.os} ${report.run.arch}`,
    `Host: ${report.run.cpu} · corpus: ${report.run.fixtures} SVGs · quality: resvg and librsvg at 1× and 2×`,
    '',
    [report.run.compiler, 'SVGO ' + report.versions.svgo, 'OXVG ' + report.versions['@oxvg/napi'], 'resvg ' + report.versions['@resvg/resvg-js'], report.run.librsvg].join(' · '),
    '',
    '## Overall results',
    '',
    'Times sum the median per-file measurements. The default corpus consists of original generated test fixtures. User-supplied corpora are measured separately. Generated CSS tests can carry disproportionate weight in the combined totals. Optimisers run their own default passes, which differ in scope.',
    '',
    '| Inputs | Optimiser | Time | Raw bytes | Gzip bytes | Exact files |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
    ...totals(report.files),
    '',
    '## Results by corpus group',
    '',
    '| Group | Engine | Median per file | p95 | Geo-mean speed vs SVGO | Raw size change | Pixel exact |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [groupName, groupRows] of Object.entries(splitByGroup(report.files))) {
    for (const engine of TOOLS) {
      const s = summarizeGroup(groupRows, engine.id);
      const size = s.sizeChangePercent == null
        ? '—'
        : `${s.sizeChangePercent >= 0 ? '+' : ''}${s.sizeChangePercent.toFixed(1)}%`;
      lines.push(
        `| ${groupName} | ${engine.name} | ${s.files ? formatMs(s.medianMs) : '—'} | ${s.files ? formatMs(s.p95Ms) : '—'} | ${s.files ? formatSpeedup(s.geoMeanSpeedupVsSvgo) : '—'} | ${size} | ${s.pixelExactFiles}/${s.qualityChecked} |`,
      );
    }
  }
  lines.push(
    '',
    '## Per-file results',
    '',
    'B/S/O lists Blood, SVGO and OXVG. A cross means at least one pixel or dimension changed, even when the difference is too small to see. A dash means no result.',
    '',
    '| SVG | Group | Input | Blood ms | SVGO ms | OXVG ms | Blood gzip | SVGO gzip | OXVG gzip | Exact pixels B/S/O |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  );
  for (const row of report.files) {
    const q = (id) => {
      const result = row.engines[id]?.quality;
      return result ? (result.ok ? '✓' : '✗') : '—';
    };
    lines.push(
      `| ${row.name} | ${row.group} | ${formatBytes(row.input.bytes)} | ${formatMs(row.engines.blood?.medianMs)} | ${formatMs(row.engines.svgo?.medianMs)} | ${formatMs(row.engines.oxvg?.medianMs)} | ${formatBytes(row.engines.blood?.gzipBytes)} | ${formatBytes(row.engines.svgo?.gzipBytes)} | ${formatBytes(row.engines.oxvg?.gzipBytes)} | ${q('blood')} / ${q('svgo')} / ${q('oxvg')} |`,
    );
  }
  lines.push('', '## Reproduction notes', '');
  lines.push(
    `- Warm-up: each engine processes ${report.methodology.warmup.fixture ?? 'no fixture'} once before measurement.`,
    `- Timed repetitions adapt from 3 to 9 based on initial call duration. Short calls are timed in batches of up to 200. Per-file times are medians of per-call sample averages and include native interface and buffer-copy costs.`,
    `- Reading files, writing output, gzip size calculation, and pixel fidelity checks are outside the timed region.`,
    `- Raw output is the optimiser’s actual SVG text before any fallback from the verification wrapper. Gzip byte counts use Node ${report.run.node} and zlib level 6 on each file.`,
    `- Default optimiser settings are used for each tool. Because their preset contents differ, byte-size and speed comparisons describe each tool’s default pipeline.`,
    `- Pixel exact means matching dimensions and every RGBA byte in both resvg and librsvg at 1× and 2×. This corpus check cannot prove equivalence for every SVG renderer or browser.`,
    `- Sample order rotates across engines per file. No candidate output failing to parse can pass quality checks.`,
  );
  if (report.run.quick) lines.push('- This is a quick/debug run and writes into work/quick-results and work/quick-output.');
  const errors = report.files.flatMap((row) => Object.entries(row.engines)
    .filter(([, result]) => result.error || result.quality?.error)
    .map(([id, result]) => `- ${row.name} · ${id}: ${result.error ?? result.quality.error}`));
  if (errors.length) lines.push('', '## Errors', '', ...errors);
  return `${lines.join('\n')}\n`;
}

function splitByGroup(files) {
  const groups = {};
  for (const row of files) (groups[row.group] ??= []).push(row);
  return groups;
}

function timed(engine, svg, count) {
  let result;
  const start = process.hrtime.bigint();
  for (let i = 0; i < count; i++) result = engine.optimize(svg);
  const end = process.hrtime.bigint();
  if (typeof result !== 'string' || !result.length) throw new Error('Expected a non-empty SVG string');
  return { elapsedMs: Number(end - start) / 1e6 / count, svg: result };
}

async function benchEngine(engine, svg, outputPath) {
  const first = timed(engine, svg, 1);
  const optimizedSvg = first.svg;
  const repetitions = sampleCount(first.elapsedMs);
  const batchSize = Math.min(200, Math.max(1, Math.ceil(0.5 / Math.max(first.elapsedMs,0.001))));
  const timings = [];
  if (batchSize === 1) timings.push(first.elapsedMs);
  while (timings.length < repetitions) {
    const next = timed(engine, svg, batchSize);
    timings.push(next.elapsedMs);
  }
  await writeFile(outputPath, optimizedSvg);
  const bytes = Buffer.byteLength(optimizedSvg);
  return {
    status: 'ok',
    medianMs: roundMs(median(timings)),
    minMs: roundMs(Math.min(...timings)),
    maxMs: roundMs(Math.max(...timings)),
    samplesMs: timings.map(roundMs),
    repetitions: timings.length,
    batchSize,
    gzipBytes: gzipSync(Buffer.from(optimizedSvg), { level: 6 }).byteLength,
    bytes,
  };
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options.help) return help();
  const inputDir = resolve(options.inputDir);
  const entries = await readdir(inputDir, { withFileTypes: true });
  let names = entries
    .filter((entry) => entry.isFile() && extname(entry.name).toLowerCase() === '.svg')
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
  if (options.filter) names = names.filter((name) => {
    options.filter.lastIndex = 0;
    return options.filter.test(name);
  });
  if (options.quick && !options.filter) {
    const representative = [
      'simple-icon.svg',
      'css-100.svg',
      'css-cascade.svg',
      'gradients-and-alpha.svg',
      'clip-and-mask.svg',
      'filter-shadow.svg',
      names.find((name) => /^bs-/i.test(name)),
      names.find((name) => /^flag-/i.test(name)),
    ].filter(Boolean);
    names = [...new Set(representative)].filter((name) => names.includes(name));
  }
  if (!names.length) {
    throw new Error(`No SVG files matched in ${inputDir}.`);
  }
  const outputRoot = options.quick ? QUICK_OUTPUT_ROOT : OUTPUT_ROOT;
  const resultsRoot = options.quick ? QUICK_RESULTS_ROOT : RESULTS_ROOT;
  await mkdir(resultsRoot, { recursive: true });
  for (const engine of TOOLS) await mkdir(join(outputRoot, engine.id), { recursive: true });

  const sourceFiles = new Map();
  for (const name of names) {
    sourceFiles.set(name, await readFile(join(inputDir, name), 'utf8'));
  }
  const warmName = names.includes('simple-icon.svg')
    ? 'simple-icon.svg'
    : names.find((name) => Buffer.byteLength(sourceFiles.get(name)) < 2048) ?? names[0];
  const warmup = { fixture: warmName, engines: {} };
  if (warmName) {
    for (const engine of TOOLS) {
      try {
        engine.optimize(sourceFiles.get(warmName));
        warmup.engines[engine.id] = 'ok';
      } catch (error) {
        warmup.engines[engine.id] = `failed: ${error.message}`;
      }
    }
  }
  if (warmup.engines.blood !== 'ok') {
    throw new Error(`Blood warm-up failed: ${warmup.engines.blood ?? 'no warm-up fixture'}`);
  }

  const startedAt = new Date().toISOString();
  const rows = names.map((name) => ({
    name,
    group: categoryFor(name),
    input: { bytes: Buffer.byteLength(sourceFiles.get(name)) },
    engines: {},
  }));
  for (let fileIndex = 0; fileIndex < rows.length; fileIndex++) {
    const row = rows[fileIndex];
    const sourceSvg = sourceFiles.get(row.name);
    const order = TOOLS.map((_, i) => TOOLS[(i + fileIndex) % TOOLS.length]);
    process.stdout.write(`[${fileIndex + 1}/${rows.length}] ${row.name} · `);
    for (const engine of order) {
      const outputPath = join(outputRoot, engine.id, row.name);
      try {
        const result = await benchEngine(engine, sourceSvg, outputPath);
        const resultForReport = {
          status: result.status,
          medianMs: result.medianMs,
          minMs: result.minMs,
          maxMs: result.maxMs,
          samplesMs: result.samplesMs,
          repetitions: result.repetitions,
          batchSize: result.batchSize,
          bytes: result.bytes,
          gzipBytes: result.gzipBytes,
          outputPath: resolve(outputPath),
        };
        row.engines[engine.id] = resultForReport;
        process.stdout.write(`${engine.name} ${formatMs(result.medianMs)} (${result.repetitions}×)  `);
      } catch (error) {
        row.engines[engine.id] = {
          status: 'error',
          medianMs: null,
          minMs: null,
          maxMs: null,
          repetitions: 0,
          bytes: null,
          gzipBytes: null,
          error: error.stack ?? error.message ?? String(error),
        };
        process.stdout.write(`${engine.name} ERROR  `);
      }
    }
    process.stdout.write('\n');
  }

  await writeFile(join(outputRoot, 'timings.json'), JSON.stringify(rows, null, 2));
  for (const row of rows) {
    const originalPath = join(inputDir, row.name);
    for (const engine of TOOLS) {
      const result = row.engines[engine.id];
      if (!result || result.status !== 'ok') continue;
      process.stdout.write(`[quality] ${row.name} · ${engine.name}\n`);
      try {
        result.quality = await verifyFile(
          originalPath,
          join(outputRoot, engine.id, row.name),
          DEFAULT_SCALES,
        );
      } catch (error) {
        result.quality = {
          ok: false,
          error: error.stack ?? error.message ?? String(error),
          scales: DEFAULT_SCALES,
        };
      }
    }
  }

  const groups = splitByGroup(rows);
  const report = {
    schemaVersion: 1,
    versions: JSON.parse(await readFile(join(projectDir, 'package.json'), 'utf8')).devDependencies,
    run: {
      startedAt,
      finishedAt: new Date().toISOString(),
      quick: options.quick,
      filter: options.filter?.source ?? null,
      inputDir,
      outputRoot: resolve(outputRoot),
      fixtureCount: rows.length,
      fixtures: rows.length,
      node: process.version,
      os: `${platform()} ${release()}`,
      arch: arch(),
      cpu: cpus()[0]?.model ?? 'unknown',
      logicalCpus: cpus().length,
      revision: getGitRevision(),
      blood: execFileSync(join(projectDir, 'bin/blood-svg'), ['--version'], {encoding:'utf8'}).trim(),
      compiler: 'Blood 0.0.26 release',
      librsvg: execFileSync(process.env.RSVG_CONVERT ?? 'rsvg-convert', ['--version'], {encoding:'utf8'}).split('\n')[0],
    },
    methodology: {
      input: 'SVG source text read before timing; every engine receives the same decoded UTF-8 string.',
      warmup,
      repetitions: 'One warm-up on a small corpus SVG. Timed repetitions adapt to first-call duration: 9 under 5 ms, 7 under 20 ms, 5 under 100 ms, otherwise 3. Calls below 0.5 ms use batches targeting 0.5 ms (cap 200), excluding the sizing call.',
      timing: 'process.hrtime.bigint around the synchronous optimizer call only, excluding filesystem writes, gzip size, and raster-quality comparisons.',
      order: 'The engine order rotates once per input fixture to spread first/middle/last position.',
      defaults: 'SVGO optimize(svg), OXVG optimise(svg), and Blood optimise(svg) each run their default config/preset.',
      compression: 'gzipSync level 6 with the same Node/zlib runtime for every output.',
      quality: {
        check: 'Exact RGBA byte equality between original and optimized SVGs.',
        scales: DEFAULT_SCALES,
        renderers: ['resvg', 'librsvg'],
        passes: 'Exact dimensions and pixels for both renderers at every listed scale.',
      },
      groups: Object.fromEntries(
        Object.entries(groups).map(([name, group]) => [name, group.length]),
      ),
      caveat: 'Exact pixels across this sample corpus are evidence for those fixtures only and do not establish fidelity across every SVG, browser, font, renderer, or external resource.',
    },
    summary: {
      allPixelExactByEngine: Object.fromEntries(TOOLS.map((engine) => [
        engine.id,
        rows.every((row) => row.engines[engine.id]?.quality?.ok === true),
      ])),
      groups: Object.fromEntries(
        Object.entries(groups).map(([groupName, groupRowsForType]) => [
          groupName,
          Object.fromEntries(TOOLS.map((engine) => [
            engine.id,
            summarizeGroup(groupRowsForType, engine.id),
          ])),
        ]),
      ),
    },
    files: rows,
    engines: TOOLS.map(({ id, name }) => ({ id, name })),
  };
  const jsonPath = join(resultsRoot, 'benchmark.json');
  const markdownPath = join(resultsRoot, 'benchmark.md');
  await writeFile(jsonPath, JSON.stringify(report, null, 2).replaceAll(projectDir + '/', '') + '\n');
  await writeFile(markdownPath, makeMarkdown(report));
  console.log(`\nJSON: ${resolve(jsonPath)}`);
  console.log(`Markdown: ${resolve(markdownPath)}`);
  const qualityFailures = rows.flatMap((row) => Object.entries(row.engines)
    .filter(([, result]) => result.status !== 'ok' || result.quality?.ok !== true)
    .map(([engine]) => `${row.name} · ${engine}`));
  if (qualityFailures.length) {
    console.error(`\nPixel fidelity failed or could not be verified for ${qualityFailures.length} engine/file pairs: ${qualityFailures.join(', ')}`);
    if (!report.summary.allPixelExactByEngine.blood || rows.some(r => TOOLS.some(t => r.engines[t.id].status !== "ok" || r.engines[t.id].quality?.error))) process.exitCode = 1;
  } else {
    console.log(`\nPixel fidelity passed for all ${rows.length * TOOLS.length} SVG/engine pairs.`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.stack ?? error.message ?? String(error));
    process.exitCode = 1;
  }
}
