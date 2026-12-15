#!/usr/bin/env bash
set -euo pipefail

SITE_DIR="$(cd "$(dirname "$0")" && pwd)"
YUAI_CORE="${YUAI_CORE:-$SITE_DIR/../yuai}"
YUAI_TS="${YUAI_TS:-$SITE_DIR/../yuai-ts}"

echo "==> 1. Tokenizing all playground code samples via Yuai compiler..."
ISLAND_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/IslandWeather.yuai" --lang yuai)"
TODO_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/TodoList.yuai" --lang yuai)"
ADAPTIVE_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/AdaptiveCard.yuai" --lang yuai)"
COUNTER_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/Counter.yuai" --lang yuai)"
QUICKSTART_TOKENS="$(cd "$YUAI_CORE" && cargo run -q -- tokenize "$SITE_DIR/samples/quickstart.sh" --lang sh)"

node -e '
const fs = require("fs");
const dataPath = process.argv[1];
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
data["DemoTodos.list"] = [
  { id: "1", title: "Build the forecast card", done: true },
  { id: "2", title: "Connect Open-Meteo", done: true },
  { id: "3", title: "Check the dusk theme", done: false },
  { id: "4", title: "Publish the island guide", done: false }
];
data["CodeSamples.tokens({\"name\":\"island-weather\"})"] = JSON.parse(process.argv[2]);
data["CodeSamples.tokens({\"name\":\"todo-list\"})"] = JSON.parse(process.argv[3]);
data["CodeSamples.tokens({\"name\":\"adaptive-card\"})"] = JSON.parse(process.argv[4]);
data["CodeSamples.tokens({\"name\":\"counter\"})"] = JSON.parse(process.argv[5]);
data["CodeSamples.tokens({\"name\":\"quickstart\"})"] = JSON.parse(process.argv[6]);
fs.writeFileSync(dataPath, JSON.stringify(data, null, 2) + "\n");
' "$SITE_DIR/site/data.json" "$ISLAND_TOKENS" "$TODO_TOKENS" "$ADAPTIVE_TOKENS" "$COUNTER_TOKENS" "$QUICKSTART_TOKENS"

echo "==> 2. Building static-hydrated HTML + app.ybc + app.css via Yuai..."
(cd "$YUAI_CORE" && cargo run -- build-static \
  "$SITE_DIR/site/Main.yuai" \
  -o "$SITE_DIR" \
  -d "$SITE_DIR/site/data.json" \
  --title "Yuai — A UI language for web, iOS, macOS, and the terminal" \
  --description "Compile one set of Yuai components to HTML, native SwiftUI views, and terminal layouts. Try live queries, commands, and platform previews." \
  --hydrate-script "./hydrate.mjs")

node -e '
const fs = require("fs");
const crypto = require("crypto");
const dir = process.argv[1];
const hashOf = (rel) =>
  crypto.createHash("sha256").update(fs.readFileSync(dir + "/" + rel)).digest("hex").slice(0, 8);

// Refresh asset URLs before hashing their containing stylesheet.
const themePath = dir + "/theme.css";
const theme = fs.readFileSync(themePath, "utf8").replace(
  /url\((island\.svg|mark\.svg)(?:\?v=[a-f0-9]+)?\)/g,
  (_, asset) => `url(${asset}?v=${hashOf(asset)})`
);
fs.writeFileSync(themePath, theme);

const themeHash = hashOf("theme.css");
const appHash = hashOf("app.css");
const hydrateHash = hashOf("hydrate.mjs");

const p = dir + "/index.html";
let html = fs.readFileSync(p, "utf8");
html = html.replace(
  "<link rel=\"stylesheet\" href=\"./app.css\" />",
  `<link rel="stylesheet" href="./theme.css?v=${themeHash}" />\n  <link rel="stylesheet" href="./app.css?v=${appHash}" />`
);
html = html.replace(
  "src=\"./hydrate.mjs\"",
  `src="./hydrate.mjs?v=${hydrateHash}&amp;bundle=${hashOf("app.ybc")}"`
);
fs.writeFileSync(p, html);
' "$SITE_DIR"

echo "==> 3. Copying runtime-only Wasm VM & DOM kernel..."
mkdir -p "$SITE_DIR/wasm"
if [ ! -f "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" ]; then
  (cd "$YUAI_CORE" && wasm-pack build . --target web --out-dir target/wasm-runtime --no-default-features --features wasm)
fi
cp "$YUAI_CORE/target/wasm-runtime/yuai.js" "$SITE_DIR/wasm/yuai.js"
cp "$YUAI_CORE/target/wasm-runtime/yuai_bg.wasm" "$SITE_DIR/wasm/yuai_bg.wasm"
cp "$YUAI_TS/src/dom.mjs" "$SITE_DIR/dom.mjs"

echo "==> Done! Ready for GitHub Pages."
