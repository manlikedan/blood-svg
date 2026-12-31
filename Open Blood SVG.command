#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null || [[ ! -d node_modules || ! -x bin/blood-svg ]]; then
  print 'Follow the README: install Node, run npm ci --ignore-scripts and npm run build.'
  exit 1
fi
exec node web/server.mjs --open
