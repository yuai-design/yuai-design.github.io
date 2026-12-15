#!/usr/bin/env bash
set -euo pipefail

SITE_DIR="$(cd "$(dirname "$0")" && pwd)"
YUAI_CORE="${YUAI_CORE:-$SITE_DIR/../yuai}"
YUAI_TARGET_WEB="${YUAI_TARGET_WEB:-$SITE_DIR/../yuai-target-web}"
cd "$SITE_DIR"

echo "==> Preparing Yuai and browser runtime"
(cd "$YUAI_CORE" && cargo build -q --bin yuai)
if [ ! -f "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" ]; then
  (cd "$YUAI_CORE" && wasm-pack build . --target web --out-dir target/wasm-runtime --no-default-features --features wasm)
fi
mkdir -p wasm
cp "$YUAI_CORE/target/wasm-runtime/"{yuai.js,yuai_bg.wasm} wasm/
cp "$YUAI_TARGET_WEB/src/dom.mjs" dom.mjs

# Yuai recursively loads the entry directory. Keep the guide out of the live VM.
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp guide/*.yuai site/CodeSamples.yuai "$stage/"
node build.mjs "${CARGO_TARGET_DIR:-$YUAI_CORE/target}/debug/yuai" "$stage"
