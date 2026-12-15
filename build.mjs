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
    data[key] = lang === "json" ? [{ kind: "text", text: read(input) }]
      : JSON.parse(execFileSync(cli, ["tokenize", input, "--lang", lang]));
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
  "island-weather": "IslandWeather.yuai", "todo-list": "TodoList.yuai",
  "adaptive-card": "AdaptiveCard.yuai", counter: "Counter.yuai",
});
build("site/Main.yuai", ".", "site/data.json", "Yuai — A language for UI",
  "Try Yuai components and see how typed sources and ports keep effects outside the UI.", true);

const fixtures = stage + "/data.json";
samples(fixtures, {}, {
  install: "install.sh", task: "Task.yuai", preview: "preview.sh", shared: "SharedTask.yuai",
  spec: "spec.sh", fixture: "data.json", test: "test.sh", render: "render.sh", static: "static.sh",
});
for (const [entry, slug, title, description] of [
  ["Start", "", "Getting started", "Install Yuai and run your first interactive component."],
  ["Language", "language", "Language", "Learn how state, scoped styles and event handlers describe a view."],
  ["Sources", "sources-and-ports", "Sources and ports", "Trace a query and a command between a component and its host."],
  ["Testing", "testing", "Testing", "Render fixture data and test command output without a database."],
  ["Rendering", "rendering", "Rendering", "Check target capabilities, render bytecode and build a static page."],
]) {
  build(`${stage}/${entry}.yuai`, slug ? "docs/" + slug : "docs", fixtures, title + " — Yuai Docs", description);
}
