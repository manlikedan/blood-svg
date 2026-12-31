#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./scripts/blood-env.sh
case "$(blood --version)" in
  'blood 0.0.26 '*) ;;
  *) echo 'Expected Blood 0.0.26. See README.md.' >&2; exit 1 ;;
esac
WASM_LINKER="${WASM_LINKER:-$(command -v wasm-ld-22 || command -v wasm-ld || true)}"
if [ -z "$WASM_LINKER" ] || [ ! -x "$WASM_LINKER" ]; then
  echo 'Install LLVM lld (wasm-ld), or set WASM_LINKER to its absolute executable path.' >&2
  exit 1
fi
export WASM_LINKER
export BLOOD_WASM_LD="$PWD/scripts/wasm-ld-bounded.sh"
export BLOOD_JOBS="${BLOOD_JOBS:-1}"
mkdir -p bin
cd src
blood build svgopt --release --lto thin --target wasm32-unknown-unknown --emit cdylib -o ../bin/blood-svg.wasm
