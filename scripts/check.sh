#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./scripts/blood-env.sh
(cd src && blood check && blood test && blood lint)
sh scripts/build.sh
node bench/corpus.mjs
node --test --test-concurrency=1 tests/*.test.mjs
