# Architecture and invariants

## Native layer

`main.blood` is the stdout-only CLI and primary C ABI. `limits.blood` owns input, nesting and pixel limits. `optimise.blood` is the XML/document scanner and pipeline coordinator. `path.blood`, `coordinates.blood`, `precision.blood`, `exponents.blood`, `contours.blood`, `leanpath.blood` and `linepack.blood` handle syntax, bounded fixed decimal arithmetic, conservative alternative path encodings, closure rules and eligible integer run packing. `shapes.blood`, `rect.blood` and `lines.blood` handle eligible shape conversions. Style, identifier, grouping, reuse and gradient passes are isolated in corresponding modules. `candidates.blood` packs optional proposals and their order; `pixels.blood` performs bounded comparisons of premultiplied byte buffers.

The raw optimizer has no network or file output access through its library functions. The CLI reads input, processes it, and writes stdout. The FFI boundary is an ownership contract: callers must provide correct disjoint buffers and lengths. All exported SVG-input functions reject oversized or empty buffers before copying. The native scan limits XML depth; not every possible input is proven bounded in CPU or native RSS, so unfamiliar data requires OS isolation.

## JavaScript layer

`bench/native.mjs` is a Koffi adapter that verifies input sizes, ABI output lengths and candidate packet indices. `bench/automatic.mjs` chooses candidates ranked by raw UTF-8 bytes, `bench/equivalent.mjs` proves a deliberately narrow subset of geometry/paint equivalence, and `bench/auto-render.mjs` / `bench/large-render.mjs` compare saved candidates in resvg and librsvg/Cairo with explicit viewport and error limits. `bench/quality.mjs` offers exact manual verification at supported intrinsic scales and bounds raster output dimensions, subprocess duration and encoded PNG size. The native optimization timer does not include rasterization.

`lib/static-svg.mjs` implements one shared static policy for the verified wrapper and local web inputs; it rejects unsupported active content rather than silently removing it. `lib/read-bounded.mjs` opens a regular local file once and limits the actual amount read. The verified wrapper never overwrites an existing output and creates the destination only when it has either a checked candidate or a labelled original fallback.

## Optional web interface

`web/server.mjs` binds to loopback and validates the Host and Origin, restricts requests to fixed routes, limits file size and concurrency, and runs the native CLI with a deadline and capped output. It never renders SVG markup, stores artwork or provides a gallery. It is a local tool, not a public upload service. A child process is not an OS sandbox; unfamiliar artwork requires process, filesystem and memory isolation. The static browser implementation builds the same native source as a freestanding Wasm module with no host imports, linked with a 128 MiB linear memory maximum. The worker uses shared static validation and times out from the UI process. Its local static host exposes only named build assets, no SVG upload path.
