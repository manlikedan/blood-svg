# Contributing

Thank you for improving Blood SVG. Start with a minimal synthetic SVG and describe the exact transformation or issue you want to address. Keep private artwork and third-party logo corpora out of commits.

## Setup

Follow the README's prerequisites and run `npm run install:blood`, `npm ci --ignore-scripts`, then `npm run check` and `npm run test:web`. The native sources are under `src/`; the JS support layer and tests are separate. Keep the public C ABI compatible, or propose and document a deliberate versioned change.

## Pull requests

1. Focus each patch on a single concern and describe its motivation and tradeoffs.
2. Add a small Blood unit test and, where relevant, a Node integration/regression test using an original synthetic fixture.
3. Never weaken parse, allocation, verification, memory or isolation guards to obtain a passing benchmark. Return the original when a rewrite is unsupported or not beneficial.
4. For geometry changes, compare both engines at multiple sizes. Distinguish exact bytes, pixel-identical renders, numerical visual limits and unscorable references. Record quality regressions as well as improvements.
5. Time optimizer calls separately from rendering, use the same original inputs and settings, and report raw versus compressed size separately. Do not tune to file names, stored output hashes or benchmark-specific selections.
6. Run tests, lint and dependency advisories before requesting review. Update the README or architecture notes when behavior or public API changes.

## Style

Blood modules use four-space indentation; JavaScript uses two-space indentation. Prefer descriptive names, bounded loops, explicit failure behavior and comments that explain invariants rather than repeat the code. Keep output formats and error messages stable where practical. Do not add generated binaries, dependencies, `.tools`, `work`, or generated reports to the source repository.

Security-sensitive findings should be reported privately as described in [SECURITY.md](SECURITY.md).
