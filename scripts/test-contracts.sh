#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
tools="$root/.local/forge"
mkdir -p "$tools"

checked_download() {
  local url="$1" target="$2" sha="$3"
  if [[ ! -f "$target" ]]; then
    curl --fail --show-error --silent --location --proto '=https' --retry 2 "$url" -o "$target.part"
    mv "$target.part" "$target"
  fi
  echo "$sha  $target" | shasum -a 256 -c -
}

if [[ -n "${SOLC:-}" ]]; then
  compiler="$(command -v "$SOLC")"
elif [[ "$(uname -sm)" == 'Linux x86_64' ]]; then
  compiler="$tools/solc"
  checked_download \
    https://raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.8.30+commit.73712a01 \
    "$compiler" f3e987dc6ecebd4bd350c48edcbc320b46cf9e3109bd3fc3d88f1acaf4c428f7
  chmod +x "$compiler"
else
  compiler="$(command -v solc)"
fi
"$compiler" --version | grep -F '0.8.30+commit.73712a01'
checked_download \
  https://codeload.github.com/foundry-rs/forge-std/tar.gz/refs/tags/v1.12.0 \
  "$tools/forge-std.tar.gz" dbb032f958ad2b0e34b16dea1d7f827a4f9a6ce795070f7b3e9eae850032edb2
tar -xzf "$tools/forge-std.tar.gz" -C "$tools"

cd contracts
FOUNDRY_ALLOW_PATHS="[$tools]" "$root/node_modules/.bin/forge" test \
  --root . --offline --use "$compiler" -R "forge-std/=$tools/forge-std-1.12.0/src/" "$@"
