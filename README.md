# Blood SVG

**A fast SVG optimiser, built in [Blood](https://github.com/anomalyco/blood) to reduce file size while preserving visual fidelity.**

[**Try it in your browser →**](https://blood-svg.vercel.app) · [Blood PNG](https://blood-png.vercel.app) for raster images

Blood SVG compresses standalone static SVGs by rewriting paths, geometry, styles and references, rather than relying on aggressive rounding alone.

## How does it compare?

Tested on **30,176 real SVGs** (67,568,632 original bytes) including icons, logos, flags, emoji, diagrams and illustrations.

### Balanced benchmark

| Tool | Optimisation time | Raw output | Pixel-exact |
| --- | ---: | ---: | ---: |
| **Blood Balanced** | **3.177 s** | **54,698,304 B** | **99.07%** |
| OXVG 0.0.11 (default) | 6.354 s | 54,724,104 B | 22.47% |

Blood delivered **2× the optimisation throughput** of OXVG, marginally smaller total raw output and substantially more pixel-identical results. OXVG produced smaller raw output on the logo subset.

### Three-way Lossless benchmark

| Tool | Optimisation time | Raw output | Pixel-exact |
| --- | ---: | ---: | ---: |
| **Blood Lossless** | **1.175 s** | 57,541,544 B | **100%** |
| SVGO 4.1.0 (default) | 13.161 s | 55,182,399 B | 34.28% |
| OXVG 0.0.11 (default) | 6.015 s | **54,724,089 B** | 23.55% |

Blood Lossless was **11.2× faster than SVGO** in that comparison, with a trade-off in raw compression.

These are separate historical prototype measurements on the same corpus, not a fresh end-to-end benchmark of the current release. The latest run used an isolated ARM64 Linux VM; the earlier run used an Apple M4. Timings exclude rendering; exact rates count 30,173 scorable originals across the tested sizes in both renderers. Results vary by SVG and settings.

[Full comparisons](docs/benchmark-comparisons.md) · [Latest results](docs/benchmark-results.md) · [Methodology](docs/benchmark-method.md)

## Built in Blood

The XML, path, geometry and style optimisation passes are implemented directly in Blood, not a wrapper around SVGO or OXVG. The same engine compiles to a native executable, a C-compatible shared library and a freestanding WebAssembly module.

JavaScript is used for the web interface, integration and optional visual checks, not the core optimisation.

## Use Blood SVG

### In the browser

1. Open [blood-svg.vercel.app](https://blood-svg.vercel.app). An original example loads automatically; drop in an SVG or paste its markup anywhere to replace it.
2. Choose Lossless, Balanced or Aggressive. Browser Lossless retains the original bytes if the sampled pixel comparison fails or is inconclusive. Browser Aggressive tries all three underlying strategies and selects the smallest valid raw SVG.
3. Toggle Original or Compare for before and after previews, zoom together and highlight changed pixels at the tested browser sizes (512 and 1,024 px).
4. Compare raw or estimated gzip sizes, then download the optimised file or copy its markup.

The WebAssembly engine runs on your device. SVGs are not uploaded or stored on a server.

### Build the native CLI

Apple Silicon macOS and Linux (x86-64 or ARM64). Install the platform build tools and run:

```sh
git clone https://github.com/manlikedan/blood-svg.git
cd blood-svg
sh scripts/install-blood.sh
sh scripts/build.sh
```

```sh
./bin/blood-svg input.svg > output.svg
./bin/blood-svg --mode balanced input.svg > balanced.svg
./bin/blood-svg --mode aggressive input.svg > aggressive.svg
```

| Mode | Behaviour |
| --- | --- |
| Lossless | Conservative, default optimisation. |
| Balanced | More compact output; can change pixels. |
| Aggressive | More permissive coordinate rounding in the native engine; inspect the result. |

Do not redirect output to the original input path.

### Verified optimisation

For higher-confidence visual checks, install Node.js 22+ and librsvg as described in the [build and usage guide](docs/usage.md).

```sh
npm ci --ignore-scripts
npm run optimise -- --mode auto input.svg checked.svg
```

Auto checks candidates with resvg and librsvg, writes the smallest passing result, or keeps the original if no smaller result passes.

## Documentation

- [Build, CLI, C API and WebAssembly](docs/usage.md)
- [Architecture](docs/architecture.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Blood SVG is an optimiser for trusted standalone static SVG, not a sanitizer. A pixel match at tested sizes does not guarantee equivalence everywhere.

**License:** [MIT](LICENSE)
