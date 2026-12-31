# Blood SVG — build, usage and technical reference

**A fast native optimizer for standalone, static SVG artwork, with optional visual verification.**

[Back to the project overview](../README.md) · **Try the browser optimiser:** [blood-svg.vercel.app](https://blood-svg.vercel.app). Drag in an SVG; the WebAssembly engine optimises and downloads it entirely on your device. The optimization engine and command-line interface are written in [Blood](https://github.com/anomalyco/blood). Use the native executable without Node.js; add the local Node.js tools if you want dual-renderer quality checks, a benchmark, or a simple browser-based optimiser.

> **Pre-1.0 release candidate (0.6.0).** The historical benchmark below describes a specific, separately measured prototype build, not a performance guarantee for every SVG or a rerun of the hardened release candidate. Blood SVG is an optimizer, **not a sanitizer**. Keep your originals, optimize trusted standalone SVGs, and verify the result when fidelity matters.

- [Quick start](#quick-start)
- [Optimization modes](#optimization-modes)
- [Native CLI and C ABI](#native-cli-and-c-abi)
- [Verified CLI](#verified-cli)
- [Browser-only web optimiser (WebAssembly)](#browser-only-web-optimiser-webassembly)
- [Local native web optimiser](#local-web-optimiser)
- [Optimization and verification design](#optimization-and-verification-design)
- [Benchmarks](#benchmarks)
- [Compatibility and limitations](#compatibility-and-limitations)
- [Security](#security)
- [Development and contributions](#development-and-contributions)
- [Licensing](#licensing)

## Why Blood SVG?

SVG output from design and illustration tools often contains redundant spacing, repeated paint declarations, long path coordinate spellings, repeated geometry, and metadata. Reducing those bytes can improve asset storage and transfer. An optimizer must balance size, speed, and visual correctness; a file that is smaller but no longer renders correctly is not necessarily an improvement.

Blood SVG provides three native profiles and optional quality-gated selection. The native engine does not perform rasterization as part of its optimization call. A separate verification tool can compare the original and proposed result in two independent renderers, preserve the original when verification fails, and report the actual checks performed.

### Highlights

- Native executable and shared library written in Blood; no JavaScript runtime needed for raw optimization.
- Conservative default, with opt-in Balanced and Aggressive profiles that can change geometry.
- Path coordinate compaction, shorthand commands, redundant XML/paint removal, safe-scoped style and reference rewriting, repeated geometry handling, and shape conversion.
- Optional Auto and Fast Auto modes that screen several native proposals and select the smallest passing output.
- Independent resvg and librsvg/Cairo checks, including size, alpha and visual error thresholds.
- Optional drag-and-drop web optimiser: native localhost or browser-only WebAssembly, with byte savings and no sample artwork, gallery, pre-generated previews or artwork uploads.
- Bounded input handling, no in-place writes, version-pinned dependencies, reproducible synthetic fixtures, and optional Linux/OS-level isolation for unfamiliar data.

## Quick start

### 1. Prerequisites

| Component | Requirement |
| --- | --- |
| Native compiler | Blood 0.0.26, pinned by the installer |
| Platform | Apple Silicon macOS or Linux x86-64 / ARM64; Windows and Intel Mac builds are not currently supplied |
| Build tools | macOS command-line tools or Clang 16+ on Linux |
| Verification tools | Node.js 22+, npm, librsvg, Cairo, GObject and `rsvg-convert` |

The installer recognizes Apple Silicon macOS, Linux x86-64 and Linux ARM64. Linux ARM64 was tested in an isolated Debian guest; the macOS arm64 candidate was compiled and its artifact architecture checked. The GitHub Linux x86-64 clean-checkout CI has passed.

Install system dependencies as appropriate for your machine. For example:

```sh
# Apple Silicon macOS (Homebrew)
brew install node librsvg pkg-config

# Debian/Ubuntu
sudo apt-get update
sudo apt-get install -y clang librsvg2-bin librsvg2-dev fonts-dejavu-core
```

The native compiler is not bundled in this source repository. From the project directory:

```sh
npm run install:blood       # downloads the pinned compiler archive, checks SHA-256
npm ci --ignore-scripts     # exact versions from package-lock.json; no lifecycle scripts
npm run build               # bin/blood-svg and bin/libsvgopt.{dylib,so}, plus bin/svgopt.h
```

For native-only use, the Node packages are optional: invoke `sh scripts/install-blood.sh` and `sh scripts/build.sh`. Build artifacts and the compiler reside under ignored directories. The compiler database lives outside the Git checkout, by default at `$XDG_CACHE_HOME/blood-svg/0.0.26/db` (or `~/.cache/blood-svg/0.0.26/db`); override `BLOOD_DB` with an external path if needed. The project-local installer does not modify your shell profile.

On Linux, set `RSVG_LIB_DIR` to the system library directory for the optional verification tools if it is not detected by the binding; e.g. `/usr/lib/aarch64-linux-gnu` or `/usr/lib/x86_64-linux-gnu`. On an Apple Silicon Homebrew installation this is normally `/opt/homebrew/lib`.

### 2. Optimize a trusted SVG

```sh
./bin/blood-svg input.svg > example.min.svg
```

The native tool writes SVG bytes to stdout. It never edits the input itself. **Do not redirect stdout to the input path**: the shell truncates a redirection target before the executable opens it. For protected output paths, use the verified CLI instead.

### 3. Check a candidate before using it

```sh
npm run optimise -- --mode=auto input.svg example.checked.svg
```

The output must be a new `.svg` file. If no candidate passes, the verified command writes the original unchanged and exits with status `2`, explicitly reporting the fallback. It never overwrites an existing destination.

### 4. Launch the web optimiser locally

```sh
npm run web
# Open http://127.0.0.1:4267/
```

Drag in a trusted SVG file or browse for one. The result is optimised automatically; select another mode to recalculate and use Download SVG to save it. Compare the selected original and result in a side-by-side preview with linked zoom and pan. There is no example gallery or bundled artwork. Stop with Control-C. On macOS, double-click `Open Blood SVG.command` after installation.

## Optimization modes

| Mode | Native CLI | Verified CLI | Intended use |
| --- | --- | --- | --- |
| Lossless | Default | Yes | Conservative syntax and geometry-preserving candidates; exact-pixel verification recommended |
| Balanced | Yes | Yes | More compact output while retaining comparatively fine geometry |
| Aggressive | Yes | Yes | Smaller output through more permissive coordinate rounding; inspect final artwork |
| Auto | No | Yes | Generate native proposals, rank by raw bytes and select the smallest passing visual candidate |
| Fast Auto | No | Yes | Auto with additional bounded structural proofs for eligible shapes; renders when proofs do not cover the candidate |

Each mode starts from the original input; no compounded quantization between modes. Balanced and Aggressive **may change pixels**. Even a conservative rewrite cannot promise universal equivalence across every renderer, font, animation, external style, and zoom level. Verified Lossless requires exact comparison at the tested sizes. Auto may accept numerically bounded, non-identical pixels for eligible modes.

## Native CLI and C ABI

```sh
./bin/blood-svg --help
./bin/blood-svg --version
./bin/blood-svg --mode lossless input.svg > output.svg
./bin/blood-svg --mode=balanced input.svg > balanced.svg
./bin/blood-svg --mode aggressive input.svg > aggressive.svg
cat input.svg | ./bin/blood-svg - > output.svg
```

The default mode is `lossless`; unknown arguments or modes fail. Input must be valid UTF-8, is capped at 16 MiB, and for an explicit pathname must be a regular file. Unsupported SVG syntax can be returned unchanged. A nonzero exit signals a problem; do not use partial output from a failed invocation.

### Shared library interface

Build generates `bin/svgopt.h`, `bin/libsvgopt.dylib` (macOS) or `bin/libsvgopt.so` (Linux). Include the generated header and link against the matching library on your platform. The primary exports are:

```c
uint64_t svgopt_minify(const uint8_t *src, size_t n,
                       uint8_t *dst, size_t capacity);
uint64_t svgopt_minify_mode(const uint8_t *src, size_t n,
                            uint8_t *dst, size_t capacity, uint8_t mode);
```

Mode `0` = Lossless, `1` = Balanced, `2` = Aggressive. Pass a valid input byte buffer and a valid **separate, non-overlapping** output buffer of at least the input length. The input and output are byte strings, not NUL-terminated text. A positive return is the number of bytes written; `0` means malformed, unsupported, invalid mode, insufficient capacity, or another failure. No successful candidate is larger than the input. See the generated header for the additional proposal/pixel functions, including `svgopt_pixels`. The FFI is an in-process native API: its caller is responsible for correct buffer lifetimes, pointer validity and resource isolation.

The optional Node adapter exposes the same interface for local integration:

```js
import { optimise } from './bench/native.mjs';
import { readFile, writeFile } from 'node:fs/promises';

const input = await readFile('input.svg', 'utf8');
const output = optimise(input, 'balanced');
await writeFile('output.svg', output, { flag: 'wx' });
```

Additional native proposal functions are primarily used by the verifier and may evolve before 1.0. Their output must not be treated as checked merely because the native call succeeded.

## Verified CLI

```sh
npm run optimise -- --mode lossless input.svg checked.svg
npm run optimise -- --mode balanced input.svg balanced.checked.svg
npm run optimise -- --mode auto --max-error 0 input.svg exact-candidate.svg
npm run optimise -- --mode fast-auto --min-saving 64 input.svg fast.checked.svg
npm run optimise -- --mode auto --full-checks input.svg full.checked.svg
```

| Option | Meaning |
| --- | --- |
| `--mode` | `lossless`, `balanced`, `aggressive`, `auto`, `fast-auto` |
| `--max-error 0..255` | Adjust the permitted peak pixel difference for applicable modes; other gates still apply |
| `--min-saving N` | Auto/Fast Auto: require at least N bytes of saving before accepting a candidate |
| `--full-checks` | Auto/Fast Auto: bypass geometry shortcuts and use the complete relevant render ladder |

Exit status: `0` verified candidate written; `2` original copied as an explicitly labelled fallback; `1` error, e.g. rejected input, existing output or invalid options. Output is created exclusively and with restricted permissions; no overwrite. Input paths are opened as bounded regular files without following a final symlink. Verify only trusted self-contained artwork; SVG scripts, active elements, external references, DTDs, embedded raster data and certain complex styles/namespaces are outside the supported checked subset.

### What the verification measures

- **Exact:** same dimensions and identical rendered pixel bytes in both engines for all required sizes (ordinary Lossless uses 1× and 2× intrinsic renders).
- **Within visual limits:** maximum channel error <= 32 by default, whole-image RMS <= 1.5, local 8×8 RMS <= 6, and at most 0.25% of pixels with a difference greater than 12. Alpha and colour are compared over black and white backgrounds. Other gates still apply when `--max-error` changes the peak.
- **Rejected/unscored:** missing or blank reference, changed dimensions, a renderer error, excessive pixel differences, malformed output, a guardrail violation or unavailable quality evidence.

Manual Balanced/Aggressive screening renders at 256 and 512 pixels on the long side. Auto uses additional resolutions through 1,024 px when its proofs do not already establish the required comparisons. Exact checks on one renderer are never substituted silently for another, and the verified command reports the route used. Pixel-equivalent at these checks is not the same as equivalent at every size and in every browser.

## Browser-only web optimiser (WebAssembly)

The same Blood engine can be built as a freestanding WebAssembly module. The optional browser UI drops a single trusted SVG, selects a native mode, shows original and optimised byte counts and lets you download the result. The side-by-side comparison uses only the two files selected and produced by the app. Linked zoom (up to 800%), panning, background selection, and a magenta difference map help inspect details. The browser compares RGBA samples at 512 and 1,024 px along the long side, labels changed pixels rather than asserting universal losslessness, and does not count a blank original as verified. Image previews are bounded, treated as image-only Blob resources, never injected as inline SVG markup, and never uploaded or saved. The engine has no host imports. After the static application and engine load, optimisation and downloads run entirely in a dedicated browser worker; no SVG contents need to leave the device. The worker validates a narrow static SVG subset, caps input at 2 MiB, enforces a 128 MiB Wasm linear-memory maximum and is terminated if a job times out. This is not an SVG sanitizer or a replacement for the dual-renderer verified CLI.

To use an already-built browser distribution on macOS, double-click `Open Blood SVG Browser.command`; alternatively:

```sh
npm run web:wasm  # http://127.0.0.1:4269/
```

### Build from source

Install the pinned Blood compiler, exact Node dependencies and a compatible LLVM Wasm linker (LLVM 22 was tested). Ensure the compiler has sufficient build-time RAM; the runtime memory cap is independent of build-time memory use. Set `WASM_LINKER` if the compatible linker is not on PATH.

```sh
npm run install:blood
npm ci --ignore-scripts
npm run build:wasm
npm run package:web
npm run web:wasm
```

The generated module and static site are ignored by Git. The package step includes upstream Blood and sax licence notices, an engine SHA-256 and only known static assets. No images, corpus, user files or pre-generated previews are included.

Run `npm run build`, `npm run fixtures` and `npm run test:wasm` to compare the generated Wasm binary against native Blood across all modes. The tested candidate used Blood 0.0.26 object compilation on macOS and release LTO linking using LLVM 22 in an isolated Linux guest, matched native bytes on all 16 original synthetic fixtures in all three modes, and was tested in a mobile-sized Chromium browser with network access disabled after assets were loaded. The deployed static site also passed mobile-sized Chromium drag-and-drop, all three modes, downloads and offline-after-load checks. A physical iPhone/Safari test remains outstanding.

### Static hosting

`npm run package:vercel` prepares a static-only [Vercel Build Output API v3](https://vercel.com/docs/build-output-api) artifact under `dist/vercel`. It contains no serverless functions, upload endpoint, stored art or telemetry. The browser-only site is live at [blood-svg.vercel.app](https://blood-svg.vercel.app). The hosted WebAssembly asset matches the locally tested SHA-256, has the expected MIME type and CSP, and passed offline-after-load interaction without network requests after file selection. The GitHub source and the static web distribution have separate release boundaries.

## Local web optimiser

The optional native localhost interface sends a selected file only to the local Blood SVG process on `127.0.0.1`. It supports the three native modes, 2 MiB maximum input, a bounded child process and byte savings. The server does not render an SVG or persist files; the browser renders the selected original and statically validated output as local image resources for comparison. It includes no sample artwork, analytics or third-party scripts. The download is **raw**, not visually verified. Use the verified CLI for pixel checks.

The wrapper is intentionally loopback-only, not a production upload service. Use the separate browser-only build above for a hosted version. Do not deploy this native loopback wrapper to Vercel.

## Optimization and verification design

```text
                         +------------------------------+
 trusted SVG bytes ----> | Blood native engine          | ----> raw candidate
                         | XML / styles / references    |
                         | paths / geometry / paint     |
                         +------------------------------+
                                      |
                                      | optional candidates
                                      v
                  +--------------------------------------+
                  | static input policy + candidate rank |
                  | optional bounded geometry proofs     |
                  | resvg and librsvg/Cairo pixel checks |
                  +--------------------------------------+
                                      |
                                      v
                            verified candidate
                        or original unchanged
```

The engine works on UTF-8 XML and SVG path grammar using bounded, conservative transformations. The coordinate planner tries shorter absolute, relative and shorthand commands, selects equivalent decimal spellings and restricts finite-precision substitutions. Its structural passes handle certain repeated paths, paint classes, local references and plain shape conversions. Eligible filled contours may rotate their implicit closing edge; more sensitive paths keep stricter arithmetic. The optional Logopack improvements recover compact path planning for bounded scientific notation and combine certain monotone integer line runs. Unsupported syntax stays conservative instead of guessing at hidden geometry.

The verifier keeps source and native proposal selection separate from benchmark timing. It compares real renderer outputs at a recorded set of sizes, and uses mathematical proofs only for a narrow supported subset. Candidate selection is based on the input and deterministic output sizes, not names or stored benchmark outcomes. The shared static SVG policy is not a general XML/HTML/CSS sanitizer.

See [architecture notes](architecture.md) for modules, interfaces, trust boundaries and the data flow.

## Benchmarks

### Historical Logopack run, 31 December 2026

The prototype was benchmarked on **30,176** public SVG originals in an isolated ARM64 Debian Linux VM, one CPU, 1 GiB RAM, one worker service at a time (256 MiB kernel memory limit, guest swap disabled). Both optimizers received the same input bytes, timed without rendering. Separate post-hoc rendering compared saved outputs in both resvg and librsvg. Exact rates use 30,173 scorable originals (three unscorable).

| Metric | BLOOD Balanced | OXVG 0.0.11 default |
| --- | ---: | ---: |
| Paired optimizer API time | **3.177 s** | 6.354 s |
| Throughput | **9,497 SVG/s** | 4,749 SVG/s |
| Full raw output size | **54,698,304 bytes** | 54,724,104 bytes |
| Exact-pixel matches | **29,891 (99.065%)** | 6,779 (22.467%) |
| Exact or within visual limits | **30,070 (99.659%)** | 12,872 (42.661%) |
| Outside visual limits | **103** | 17,301 |
| Raw logo subset (7,074 files) | 17,789,417 bytes | **16,799,418 bytes** |

BLOOD was approximately **2.00×** faster for the paired calls and saved 25,800 total raw bytes relative to OXVG in this specific run. The logo-only size goal was **not met**: OXVG produced 989,999 fewer raw logo bytes. Many of those smaller OXVG responses failed the visual gates while BLOOD stayed exact. No quality regressions relative to the earlier Contourfix build were measured. Peak kernel-accounted memory was 193.73 MiB; one host memory guard paused the run and zero additional swap-out pages were recorded. The report does not extrapolate a single known-corpus run into a general performance guarantee.

A separately measured per-file gzip level 6 comparison of the logo subset totaled 8,012,356 versus 7,415,890 bytes; Brotli quality 5 totaled 7,813,846 versus 7,225,446. Raw SVG size, compressed transfer size and actual website loading are different measurements.

**Full results:** [benchmark report](benchmark-results.md) · [logo collections](logo-collections.csv) · [compressed totals](web-weight.json) · [methodology and reproduction](benchmark-method.md).

The report describes the pre-hardening Logopack build. The present release candidate introduces bounds, shared validation, dependency overrides and bounded local file handling; its full 30,176-file performance has not been remeasured. The original research workspace retains the audited input identities, per-file records and native build hashes; no third-party artwork is redistributed in this source release.

### Run your own small benchmark

```sh
npm run fixtures               # deterministic synthetic examples only
npm run bench -- --quick       # bounded sample, saved locally under work/
npm run bench -- --input /path/to/your/authorized/svg-directory --quick
```

The small benchmark reports native Lossless, SVGO and OXVG with timing and visual checks using your installed versions. It is not the exact large historical run. Use a disposable Linux VM or appropriate OS containment for large or unfamiliar collections, and keep inputs/reports out of commits. See the benchmark methodology for evidence requirements, reproduction distinctions and licensing notes.

## Compatibility and limitations

Blood SVG targets standalone, static SVG files. It may change IDs/classes, SVG element types, paths, transforms, or use SVG 2 `href` syntax. Do not use it blindly on inline SVG integrated with host CSS, IDs referenced from outside the document, scripts, animation, interactive SVG, documents requiring editor metadata or legacy viewers. The raw native engine may preserve unsupported markup. Verify meaningful design changes at intended dimensions and in intended rendering environments. Fonts, renderer versions and rendering settings can change the result. There is no universal guarantee of pixel fidelity.

## Security

See [SECURITY.md](../SECURITY.md) for responsible reporting and the supported security boundary. The local static policy and size/time limits reduce accidental resource abuse, but do not make browser/native SVG processing intrinsically safe. Never serve the local web optimiser as a public service. Only process data you are authorized to access. A dependency audit that reports zero known advisories is point-in-time evidence, not proof of security.

## Development and contributions

```sh
npm run check        # Blood check, unit tests, lint, release build, fixtures, Node tests
npm run test:web     # local HTTP boundary regression tests
npm run test:wasm    # after native build, fixture generation and Wasm build
npm audit --package-lock-only --ignore-scripts
```

The CI workflow uses read-only repository permissions and SHA-pinned actions, disables package lifecycle scripts, runs checks and tests and fails on reported dependency advisories. The Linux clean-checkout workflow [has passed on GitHub](https://github.com/manlikedan/blood-svg/actions/runs/52949598259), including the browser comparison update.

The local tests cover source transformations, native and Node ABIs, deterministic malformed-input smoke cases, visual error thresholds, bounded reads, active/external SVG rejection, safe output handling, local web request handling. Contribute small synthetic examples, preserve the original benchmark and never weaken acceptance gates to improve a chart. See [CONTRIBUTING.md](../CONTRIBUTING.md).

### Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Native Blood engine, CLI and C ABI exports, native unit tests |
| `lib/` | Shared JavaScript input policy and bounded file reading |
| `scripts/` | Toolchain install/build, checks and verified CLI |
| `bench/` | Binding, candidate verification, renderers, sample benchmark and fixtures |
| `web/` | Optional native loopback and browser-only WebAssembly interfaces; transient user-file comparison only |
| `tests/` | Integration and security regression tests |
| `docs/` | Architecture, methodology, benchmark aggregates |

## Licensing

Blood SVG is licensed under the [MIT License](../LICENSE), copyright 2026 Daniel Powell. The Blood language/toolchain, Node packages, comparison and rendering engines, and prior benchmark artwork are distinct upstream projects with their own terms. No upstream art, compiler binaries, downloaded corpora or generated native binaries are committed. See [licensing and third-party materials](licensing.md) for the distribution boundaries and provenance.
