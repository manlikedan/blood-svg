#!/bin/sh
# Project-local verified toolchain for a clean checkout. No shell profile edits.
set -eu
cd "$(dirname "$0")/.."
ver=0.0.26
case "$(uname -sm)" in
    "Darwin arm64")
        platform=macos-arm64
        digest=d057a989731a975d68da322a5cee546b72dff5a0553ae9a7df0bf3cdbe2bf028 ;;
    "Linux x86_64")
        platform=linux-x86_64
        digest=48d8559540831112ae35d5699db990eec5176566eee8e3ac29505fd34e62c1e6 ;;
    "Linux aarch64")
        platform=linux-arm64
        digest=5dfb7513c951b806aa32caf6c2bfedefd07e509571634624f5f27062ad219870 ;;
    *) echo "Set up Blood $ver manually for this platform." >&2; exit 1 ;;
esac
if test -x .tools/blood/blood; then
    .tools/blood/blood --version
    exit 0
fi
mkdir -p .tools
if [ -e .tools/blood ]; then
    echo ".tools/blood exists but is incomplete. Move it aside before installing." >&2
    exit 1
fi
tmp=$(mktemp -d .tools/installer.XXXXXX)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
archive="$tmp/release.tar.gz"
url="https://github.com/anomalyco/blood/releases/download/v$ver/blood-$ver-$platform.tar.gz"
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 180 --max-filesize 268435456 "$url" -o "$archive"
if command -v sha256sum >/dev/null; then
    printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -
else
    printf '%s  %s\n' "$digest" "$archive" | shasum -a 256 -c -
fi
mkdir "$tmp/toolchain"
tar -xzf "$archive" -C "$tmp/toolchain"
"$tmp/toolchain/blood" --version
mv "$tmp/toolchain" .tools/blood
rm "$archive"
rmdir "$tmp"
trap - EXIT HUP INT TERM
