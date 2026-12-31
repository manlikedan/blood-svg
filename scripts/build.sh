#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./scripts/blood-env.sh
case "$(blood --version)" in
  'blood 0.0.26 '*) ;;
  *) echo 'Expected Blood 0.0.26. See README.md.' >&2; exit 1 ;;
esac
mkdir -p bin
cd src
blood build svgopt.main --release -o ../bin/blood-svg
ext=so
if [ "$(uname -s)" = Darwin ]; then ext=dylib; fi
blood build svgopt --release --emit cdylib --emit-header ../bin/svgopt.h -o "../bin/libsvgopt.$ext"
