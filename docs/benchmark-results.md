# BLOOD Balanced vs OXVG

Balanced matched 29,891 files exactly, or 99.0654% of scorable originals and 99.0555% of all originals. It used 0.047% fewer raw bytes and delivered 2.000× the paired API throughput of OXVG. 103 Balanced outputs exceeded the limits.

## Logo collections

All 7,074 logos count towards raw SVG bytes. Positive savings mean the current Balanced output was smaller.

| Collection | Files | Contourfix | Balanced now | OXVG | Saved vs prior | Saved vs OXVG |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All logos | 7,074 | 17,791,611 | 17,789,417 | 16,799,418 | +2,194 | -989,999 |
| Simple Icons | 3,480 | 4,845,102 | 4,845,097 | 4,363,186 | +5 | -481,911 |
| Devicon | 2,116 | 9,977,119 | 9,974,930 | 9,640,341 | +2,189 | -334,589 |
| Lobe | 996 | 2,314,084 | 2,314,084 | 2,157,855 | +0 | -156,229 |
| Crypto Logos | 482 | 655,306 | 655,306 | 638,036 | +0 | -17,270 |

| Collection | Scored | Prior exact | Exact now | Exact rate | Within limits only | Failed | OXVG exact | OXVG failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All logos | 7,071 | 6,928 | 6,928 | 97.978% | 82 | 61 | 1,168 | 5,099 |
| Simple Icons | 3,480 | 3,456 | 3,456 | 99.310% | 11 | 13 | 644 | 2,537 |
| Devicon | 2,115 | 2,007 | 2,007 | 94.894% | 64 | 44 | 248 | 1,612 |
| Lobe | 994 | 986 | 986 | 99.195% | 4 | 4 | 156 | 681 |
| Crypto Logos | 482 | 479 | 479 | 99.378% | 3 | 0 | 120 | 269 |

Exact rates use the 7,071 scorable logos. Compared with Contourfix, 0 logos lost an exact match and 0 previously passing logos fell outside the limits. These counts may overlap.

| Paired API | Contourfix | Balanced now | OXVG | Throughput vs prior | Throughput vs OXVG |
| --- | ---: | ---: | ---: | ---: | ---: |
| All logos | 853.07 ms | 816.49 ms | 1376.06 ms | 1.045× | 1.685× |
| Simple Icons | 178.92 ms | 165.80 ms | 383.86 ms | 1.079× | 2.315× |
| Devicon | 525.47 ms | 508.97 ms | 733.51 ms | 1.032× | 1.441× |
| Lobe | 114.16 ms | 108.58 ms | 196.64 ms | 1.051× | 1.811× |
| Crypto Logos | 34.52 ms | 33.13 ms | 62.05 ms | 1.042× | 1.873× |

Times sum the paired API calls for each collection, including unscored files. A ratio above 1 means Balanced processed more files per second.

## Did 99% of files match exactly?

| Balanced | Files | Prior exact | Exact now | Exact rate | Required for 99% | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Scorable originals | 30,173 | 29,891 | 29,891 | 99.0654% | 29,872 | 19 above |
| All originals | 30,176 | 29,891 | 29,891 | 99.0555% | 29,875 | 16 above |

Both rates count only files with identical dimensions and pixels at every tested size in both renderers. The second rate includes 3 unscorable originals in the denominator. The remaining scorable outputs include 179 within the error limits and 103 outside them.

Counting exact matches and small differences within limits together gives 30,070 passes. That covers 99.6586% of scorable files and 99.6487% of all files.

Balanced reduced 30,070 files. Of 30,067 reduced files that could be scored, 29,785 matched exactly (99.062%). Balanced returned the original bytes on 106 inputs.

## Changes in rendering quality

| Set | Scored | Exact before | Exact now | Failed before | Failed now | Fixed | New failures | OXVG failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All | 30,173 | 99.07% | 99.07% | 103 | 103 | 0 | 0 | 17,301 |
| Logos | 7,071 | 97.98% | 97.98% | 61 | 61 | 0 | 0 | 5,099 |
| Flags | 244 | 90.57% | 90.57% | 2 | 2 | 0 | 0 | 88 |
| Emoji | 8,000 | 98.92% | 98.92% | 38 | 38 | 0 | 0 | 5,927 |
| Icons | 14,543 | 99.87% | 99.87% | 1 | 1 | 0 | 0 | 5,951 |
| Diagrams | 132 | 99.24% | 99.24% | 1 | 1 | 0 | 0 | 100 |
| Scenes | 183 | 94.54% | 94.54% | 0 | 0 | 0 | 0 | 136 |

| Previous score | Now exact | Now within limits only | Now failed |
| --- | ---: | ---: | ---: |
| Exact | 29,891 | 0 | 0 |
| Within limits only | 0 | 179 | 0 |
| Failed | 0 | 0 | 103 |

0 files gained exact matches, including 0 previous failures. No quality scores declined.

52 Balanced outputs changed bytes. 0 unchanged outputs received a different classification. The new failures CSV covers every previously passing output that failed. The score decreases CSV also includes losses of exact matches that stayed within limits.

## Compression

Compared with the prior Balanced run, total output size changed by -2,298 bytes (-0.004%). Savings relative to the originals changed by +0.003 percentage points.

| Set | Prior Balanced | Current Balanced | Change in bytes | OXVG | Bytes saved vs OXVG |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 54,700,602 | 54,698,304 | -2,298 | 54,724,104 | +25,800 |
| Logos | 17,791,611 | 17,789,417 | -2,194 | 16,799,418 | -989,999 |
| Flags | 3,028,443 | 3,028,443 | +0 | 3,027,479 | -964 |
| Emoji | 16,701,134 | 16,701,064 | -70 | 16,036,212 | -664,852 |
| Icons | 5,425,872 | 5,425,870 | -2 | 6,008,600 | +582,730 |
| Diagrams | 8,067,701 | 8,067,669 | -32 | 8,961,579 | +893,910 |
| Scenes | 3,685,841 | 3,685,841 | +0 | 3,890,816 | +204,975 |

Raw size counts UTF-8 SVG bytes for all 30,176 files, including larger outputs and failures. Originals totalled 67,568,632 bytes. Balanced saved 19.048% and OXVG saved 19.010%. Positive savings in the last column mean Balanced was smaller.

## Throughput

| Balanced | Prior SVGs/s | Current SVGs/s | Throughput change | Prior time | Current time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Paired API | 9,146.6 | 9,497.4 | +3.83% | 3.299 s | 3.177 s |
| Solo API | 8,805.6 | 9,535.3 | +8.29% | 3.427 s | 3.165 s |
| Solo worker | 933.8 | 1,061.3 | +13.65% | 32.314 s | 28.433 s |

| Optimiser | Raw bytes | Saved vs input | Bytes saved vs OXVG | Paired API | Solo API | Solo worker |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BLOOD Balanced | 54,698,304 | 19.05% | +25,800 | 3.18 s | 3.16 s | 28.43 s |
| OXVG default | 54,724,104 | 19.01% | — | 6.35 s | 6.22 s | 30.11 s |

Each paired worker passed every SVG to both tools. Balanced went first on 15,088 inputs and OXVG on 15,088. All paired output hashes matched their solo runs. API time includes conversion and native calls. Throughput is the file count divided by the corresponding total time.

Solo worker time includes startup, input reads, hashing, logging, saving outputs and garbage collection. Service time also includes supervisor overhead. Checkpoint pauses and the separate quality review are outside these timings. System load can affect single measurements. This is a repeat on a known corpus.

## Review of the saved outputs

| Optimiser | Pixel exact | Exact rate | Within limits only | Outside limits | Within incl. exact | Unscored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BLOOD Balanced | 29,891 | 99.065% | 179 | 103 | 99.659% | 3 |
| OXVG default | 6,779 | 22.467% | 6,093 | 17,301 | 42.661% | 3 |

| Optimiser | Smaller | Same size | Larger | Only BLOOD failed | Both failed | Only OXVG failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BLOOD Balanced | 17,187 | 205 | 12,784 | 8 | 95 | 17,206 |

The quality table uses 30,173 scorable originals for both rates. The review took 474.54 seconds of worker time for both tools combined. It logged 721,393 render attempts and 480,636 comparisons.

Each renderer compared each distinct output with its own original at 128, 256, 512 and 1,024 pixels on the long edge. Scenes and diagrams started at 256. Identical bytes shared a score. We checked every timed output against its SHA-256 and byte count. All optimisation passes finished before the review. No quality result changed any selection.

Both resvg and librsvg must pass at every tested size. The limits are 32 for maximum error, 1.5 for whole-image RMS and 6 for local 8×8 RMS. At most 0.25% of pixels may exceed an error of 12. Error includes alpha and colour over black and white. Blank output, changed dimensions and render errors also fail. Unreadable or blank references are unscorable. Other renderers, fonts and sizes may differ.

OXVG matched the earlier run on all 30,176 output hashes, with 0 changes to its quality classifications.

## Memory and isolation

The isolated Linux VM ran one batch at a time. Each service had a 256 MiB limit including its monitor, with no guest swap.

| Pass | Worker | Service | Samples | Peak MiB | Pauses |
| --- | ---: | ---: | ---: | ---: | ---: |
| BLOOD Balanced | 28.43 s | 44.45 s | 5,753 | 27.99 | 1 |
| OXVG default | 30.11 s | 46.45 s | 6,059 | 31.11 | 0 |
| Alternating order | 36.86 s | 53.25 s | 7,365 | 33.03 | 0 |
| Quality review | 474.54 s | 491.30 s | 91,257 | 193.73 | 0 |

The kernel recorded a peak of 193.73 MiB. The sampler captured 110,434 readings across 4 passes. No measured service hit its limit or an out-of-memory event. The host recorded 3,304 boundary readings, 1 safety pause and 0 new swap-out pages across the run.

The controller pauses on elevated pressure, new swap writes, at least 192 MiB of compressor growth or 4 GiB or less of free disk. The audit includes all full-run pauses and their reasons.

The original benchmark records (per-file results, memory samples, raw outputs, and audit logs) remain in the local research archive and are not included in this source release. [Logo collections](logo-collections.csv) and [per-file compressed total summary](web-weight.json) are included. This is a historical result for the pre-hardening Logopack build. The release candidate adds safety limits and dependency fixes, so it must not be represented as freshly benchmarked on all 30,176 files without a new run.
