#!/usr/bin/env bash
set -euo pipefail

SITE_DIR="$(cd "$(dirname "$0")" && pwd)"
YUAI_CORE="${YUAI_CORE:-$SITE_DIR/../yuai}"
YUAI_TARGET_WEB="${YUAI_TARGET_WEB:-$SITE_DIR/../yuai-target-web}"
YUAI_PACK_THREEJS="${YUAI_PACK_THREEJS:-$SITE_DIR/../yuai-pack-threejs}"
cd "$SITE_DIR"

echo "==> Preparing Yuai and browser runtime"
(cd "$YUAI_CORE" && cargo build -q --features internal-tools --bin yuai --bin yuai-internal)
(cd "$YUAI_CORE" && wasm-pack build . --target web --out-dir target/wasm-runtime --no-default-features --features wasm)
(cd "$YUAI_CORE" && wasm-pack build . --target web --out-dir target/wasm-playground --no-default-features --features wasm-compiler)
mkdir -p wasm wasm-playground
cp "$YUAI_CORE/target/wasm-runtime/"{yuai.js,yuai_bg.wasm} wasm/
cp "$YUAI_CORE/target/wasm-playground/"{yuai.js,yuai_bg.wasm} wasm-playground/
cp "$YUAI_TARGET_WEB/src/dom.mjs" dom.mjs
cp "$YUAI_PACK_THREEJS/src/index.mjs" playground/three-pack.mjs
cp "$YUAI_PACK_THREEJS/threejs.port.json" playground/threejs.port.json

# Yuai recursively loads the entry directory. Keep the guide out of the live VM.
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp guide/Term.yuai guide/Syntax.yuai guide/CodeWindow.yuai site/CodeSamples.yuai "$stage/"
node --liftoff-only build.mjs "${CARGO_TARGET_DIR:-$YUAI_CORE/target}/debug/yuai" "$stage"
