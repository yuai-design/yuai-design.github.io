#!/usr/bin/env bash
set -euo pipefail

SITE_DIR="$(cd "$(dirname "$0")" && pwd)"
YUAI_CORE="${YUAI_CORE:-$SITE_DIR/../yuai}"
YUAI_TS="${YUAI_TS:-$SITE_DIR/../yuai-ts}"

echo "==> 1. Tokenizing code samples via Yuai compiler..."
ISLAND_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/IslandWeather.yuai" --lang yuai)"
QUICKSTART_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/quickstart.sh" --lang sh)"

node -e '
const fs = require("fs");
const dataPath = process.argv[1];
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
data["CodeSamples.tokens({\"name\":\"island-weather\"})"] = JSON.parse(process.argv[2]);
data["CodeSamples.tokens({\"name\":\"quickstart\"})"] = JSON.parse(process.argv[3]);
fs.writeFileSync(dataPath, JSON.stringify(data, null, 2) + "\n");
' "$SITE_DIR/site/data.json" "$ISLAND_TOKENS" "$QUICKSTART_TOKENS"

echo "==> 2. Building static-hydrated HTML + app.ybc + app.css via Yuai..."
(cd "$YUAI_CORE" && cargo run -- build-static \
  "$SITE_DIR/site/Main.yuai" \
  -o "$SITE_DIR" \
  -d "$SITE_DIR/site/data.json" \
  --title "Yuai — Write UI Once. Run It Anywhere." \
  --description "Build fast, type-safe interfaces with first-class components, scoped styles, and clean data contracts." \
  --hydrate-script "./hydrate.mjs")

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

echo "==> 3. Copying runtime-only Wasm VM & DOM kernel..."
mkdir -p "$SITE_DIR/wasm"
if [ ! -f "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" ]; then
  (cd "$YUAI_CORE" && wasm-pack build . --target web --out-dir target/wasm-runtime --no-default-features --features wasm)
fi
cp "$YUAI_CORE/target/wasm-runtime/yuai.js" "$SITE_DIR/wasm/yuai.js"
cp "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" "$SITE_DIR/wasm/yuai_bg.wasm"
cp "$YUAI_TS/src/dom.mjs" "$SITE_DIR/dom.mjs"

echo "==> Done! Ready for GitHub Pages."
