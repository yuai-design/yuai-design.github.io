import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

const [, , cli, stage] = process.argv;
const read = path => readFileSync(path, "utf8");
const writeJSON = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 8);
const theme = read("theme.css").replace(
  /url\((island\.svg|mark\.svg)(?:\?v=[a-f0-9]+)?\)/g,
  (_, asset) => `url(${asset}?v=${hash(asset)})`
);
writeFileSync("theme.css", theme);

// Include the runtime dependencies in the importing module's cache key.
const host = read("hydrate.mjs").replace(
  /from "(\.\/(?:dom\.mjs|wasm\/yuai\.js))(?:\?v=[a-f0-9]+)?"/g,
  (_, file) => `from "${file}?v=${hash(file)}"`
);
writeFileSync("hydrate.mjs", host);

function samples(path, data, files) {
  for (const [name, file] of Object.entries(files)) {
    const key = `CodeSamples.tokens(${JSON.stringify({ name })})`;
    const input = "samples/" + file;
    const lang = file.split(".").pop();
    if (lang === "yuai") execFileSync(cli, ["check", input, "--targets", "web,ios,macos,tui"]);
    // JSON strings and numbers share the Yuai token palette.
    if (lang === "json") JSON.parse(read(input));
    data[key] = JSON.parse(execFileSync(cli, ["tokenize", input, "--lang", lang === "json" ? "yuai" : lang]));
  }
  writeJSON(path, data);
}

function build(input, output, data, title, description, hydrate = false) {
  execFileSync(cli, ["build-static", input, "-o", output, "-d", data,
    "--title", title, "--description", description,
    ...(hydrate ? ["--hydrate-script", "./hydrate.mjs"] : [])], { stdio: "inherit" });

  const path = output + "/index.html";
  const stylesheet = relative(output, "theme.css");
  const html = read(path).replace('href="./app.css"',
    `href="${stylesheet}?v=${hash("theme.css")}" />\n  <link rel="stylesheet" href="./app.css?v=${hash(output + "/app.css")}"`);
  writeFileSync(path, hydrate ? html.replace('src="./hydrate.mjs"',
    `src="./hydrate.mjs?v=${hash("hydrate.mjs")}&amp;bundle=${hash("app.ybc")}&amp;data=${hash(data)}&amp;wasm=${hash("wasm/yuai_bg.wasm")}"`) : html);
}

samples("site/data.json", JSON.parse(read("site/data.json")), {
  "island-weather": "IslandWeather.yuai",
  presence: "Presence.yuai",
  "todo-list": "TodoList.yuai",
  notebook: "NotebookDemo.yuai",
  "adaptive-card": "AdaptiveCard.yuai",
});
build("site/Main.yuai", ".", "site/data.json", "Yuai — A meta language for UI",
  "Try Yuai components and see how typed sources, direct target manifests and add-on packs keep effects outside the UI.", true);

const fixtures = stage + "/data.json";
samples(fixtures, {}, {
  memory: "Memory.yuai", panel: "Panel.yuai", chart: "Chart.yuai",
  collect: "Collect.yuai", metrics: "Metrics.yuai", patch: "patch.json",
  filter: "Filter.yuai",
  notebook: "Notebook.yuai",
  modules: "Modules.yuai",
  status: "Status.yuai",
  presence: "Presence.yuai",
  live: "live.json", click: "click.json", command: "command.json", target: "target.json",
  tools: "tools.sh",
  todo: "TodoList.yuai",
  host: "build-host.sh",
  adaptive: "AdaptiveCard.yuai",
  counter: "Counter.yuai",
  install: "install.sh", task: "Task.yuai", preview: "preview.sh", shared: "SharedTask.yuai",
  spec: "spec.sh", fixture: "data.json", test: "test.sh", render: "render.sh", static: "static.sh",
});
for (const [entry, slug, title, description] of [
  ["Start", "", "Getting started", "Install Yuai and run your first interactive component."],
  ["Language", "language", "Language", "Read expressions, branch on values and render keyed lists."],
  ["Composition", "components", "Components", "Pass properties, compose slots and handle accessible input."],
  ["Styling", "styling", "Styling", "Apply scoped styles and adapt rules to the host target."],
  ["Modules", "modules", "Modules", "Organize components with directories, inline modules and imports."],
  ["Sources", "sources-and-ports", "Sources and ports", "Define schemas, queries and commands and generate host contracts."],
  ["Streams", "streams", "Streams", "Subscribe to live data, refresh stale values and release subscriptions."],
  ["Testing", "testing", "Testing", "Replay deterministic reads and writes with fixtures and events."],
  ["Tooling", "tooling", "Tooling", "Check capabilities, fix styles and configure development tools."],
  ["Rendering", "rendering", "Rendering", "Compile bytecode and publish server-rendered views with Wasm hydration."],
  ["Hosts", "hosts", "Hosts", "Drive the VM through patches, native bindings and signed snapshots."],
]) {
  build(`${stage}/${entry}.yuai`, slug ? "docs/" + slug : "docs", fixtures, title + " — Yuai Docs", description);
}
