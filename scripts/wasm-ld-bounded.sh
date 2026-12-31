#!/bin/sh
# Keep a browser job's WebAssembly linear memory at or below 128 MiB.
set -eu
exec "${WASM_LINKER:?Set WASM_LINKER to the wasm-ld executable}" --max-memory=134217728 "$@"
