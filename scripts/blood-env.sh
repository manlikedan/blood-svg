# Source from repository root. Use the pinned local toolchain if present.
# Blood rejects cache databases inside a Git checkout. Keep them outside it.
export XDG_CACHE_HOME="${XDG_CACHE_HOME:-$HOME/.cache}"
export BLOOD_DB="${BLOOD_DB:-$XDG_CACHE_HOME/blood-svg/0.0.26/db}"
export BLOOD_OFFLINE=1
export PATH="$PWD/.tools/blood:$PATH"
