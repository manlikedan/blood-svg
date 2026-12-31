#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null || [[ ! -f dist/web/blood-svg.wasm ]]; then
  print 'Build the browser version first (see README).'
  exit 1
fi
exec node web/static-server.mjs --open
