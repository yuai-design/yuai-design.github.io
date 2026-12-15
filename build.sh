#!/usr/bin/env bash
set -euo pipefail

SITE_DIR="$(cd "$(dirname "$0")" && pwd)"
YUAI_CORE="${YUAI_CORE:-$SITE_DIR/../yuai}"
YUAI_TS="${YUAI_TS:-$SITE_DIR/../yuai-ts}"

echo "==> 1. Building static-hydrated HTML + app.ybc + app.css via Yuai..."
(cd "$YUAI_CORE" && cargo run -- build-static \
  "$SITE_DIR/site/Main.yuai" \
  -o "$SITE_DIR" \
  -d "$SITE_DIR/site/data.json" \
  --title "Yuai — Isomorphic UI, Untethered" \
  --description "A pure reactive UI language compiled to a tiny bytecode VM with explicit data ports, serializable snapshots, and multi-platform drivers." \
  --hydrate-script "./hydrate.mjs")

# Inject theme.css link right before app.css so the Polynesian base theme applies cleanly
node -e '
const fs = require("fs");
const p = process.argv[1];
let html = fs.readFileSync(p, "utf8");
if (!html.includes("theme.css")) {
  html = html.replace(
    "<link rel=\"stylesheet\" href=\"./app.css\" />",
    "<link rel=\"stylesheet\" href=\"./theme.css\" />\n  <link rel=\"stylesheet\" href=\"./app.css\" />"
  );
  fs.writeFileSync(p, html);
}
' "$SITE_DIR/index.html"

echo "==> 2. Copying runtime-only Wasm VM & DOM kernel..."
mkdir -p "$SITE_DIR/wasm"
if [ ! -f "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" ]; then
  (cd "$YUAI_CORE" && wasm-pack build . --target web --out-dir target/wasm-runtime --no-default-features --features wasm)
fi
cp "$YUAI_CORE/target/wasm-runtime/yuai.js" "$SITE_DIR/wasm/yuai.js"
cp "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" "$SITE_DIR/wasm/yuai_bg.wasm"
cp "$YUAI_TS/src/dom.mjs" "$SITE_DIR/dom.mjs"

echo "==> Done! Ready for GitHub Pages."
