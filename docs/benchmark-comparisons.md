# Competitor benchmark comparisons

Blood SVG has been measured against SVGO 4.1.0 and OXVG 0.0.11 on the same corpus of 30,176 public SVG originals (67,568,632 raw source bytes). These are distinct historical experiments with different Blood prototypes, platforms and verification policies. Do not combine timing or quality figures across them. The hardened public release and WebAssembly build have not been rebenchmarked across the complete corpus.

## 31 December 2026 — direct Balanced optimisation, isolated Linux VM

Latest Logopack prototype, ARM64 Debian guest, one CPU, 1 GiB RAM, worker cap 256 MiB. Timed in-memory calls included binding and conversion overhead; the dual-renderer audit was a separate pass on the saved outputs.

| Optimiser | Paired API time | Raw output bytes | Exact / 30,173 scorable | Within visual limits (including exact) |
| --- | ---: | ---: | ---: | ---: |
| Blood Balanced | 3.177 s | 54,698,304 | 29,891 (99.065%) | 30,070 (99.659%) |
| OXVG 0.0.11 (default) | 6.354 s | 54,724,104 | 6,779 (22.467%) | 12,872 (42.661%) |

Three originals were unscorable. Blood matched 99.0555% of all 30,176 originals exactly and was 2× as fast in the paired timing. It saved 25,800 additional raw bytes overall, while OXVG was smaller on the 7,074-file logo subset (16,799,418 vs 17,789,417 bytes). Full results and the size/error thresholds are in [benchmark-results.md](benchmark-results.md) and [benchmark-method.md](benchmark-method.md).

## 30 December 2026 — earlier three-way direct optimisation (Apple M4)

Blood 0.6.0 historical prototype, Node 25.9.0, Blood compiler 0.0.26, SVGO 4.1.0, OXVG 0.0.11, resvg 2.6.2 and rsvg-convert 2.62.2. These are the raw engine outputs before quality screening or fallbacks, using the Blood default Lossless profile and default competitor settings.

| Optimiser | In-memory time | Raw bytes | Raw saving | Gzip bytes | Exact / 30,173 scorable |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blood Lossless | 1.175 s | 57,541,544 | 14.84% | 24,152,218 | 30,173 (100%) |
| SVGO | 13.161 s | 55,182,399 | 18.33% | 22,631,672 | 10,344 (34.28%) |
| OXVG | 6.015 s | 54,724,089 | 19.01% | 22,453,410 | 7,105 (23.55%) |

Blood Lossless was 11.20× faster than SVGO and 5.12× faster than OXVG in this run. The competitors saved more total bytes at their default settings before quality screening.

Each engine warmed up on 100 inputs. Files were grouped by collection in batches of up to 384 files or 800,000 source bytes. Five tested engine/mode variants ran in rotated positions across three passes per batch; timings sum the median times per batch and include binding and buffer costs, not process startup, disk I/O, gzip or rendering. Quality checks compared dimensions and pixels with both renderers at the tested intrinsic scales; a one-channel difference counts as non-exact. The machine was shared and load varied. Three originals did not have two usable renderer references.

## 30 December 2026 — earlier three-way checked pipelines, isolated Linux VM

In a separate serial ARM64 Debian guest run, all tools processed the same 30,176 originals and kept the original wherever the output failed visual screening or was not smaller. Both renderers had to pass at all required sizes through 1,024 px; passes could contain small pixel differences within the defined limits.

| Pipeline | Raw bytes kept | Saved vs original | Worker time (incl. checks) |
| --- | ---: | ---: | ---: |
| Blood Auto | 54,805,067 | 18.89% | 455.04 s |
| SVGO | 64,073,829 | 5.17% | 565.58 s |
| OXVG | 65,623,694 | 2.88% | 255.71 s |

Blood Auto retained smaller checked outputs overall; OXVG finished fastest with fewer accepted rewrites. Worker time includes startup, quality checks, synchronous logs and exit detection, not VM setup, transfers, safety pauses or offline verification.

## Reproduce and interpret

The source repository includes original synthetic fixture generation and a small reproducible benchmark. See [benchmark methodology](benchmark-method.md), [benchmark sources](benchmark-sources.json) and the [usage guide](usage.md). Historical aggregate measurements are published here; the complete per-file timing, original artwork, saved outputs and render records remain in the local research archive. No artwork is redistributed.
