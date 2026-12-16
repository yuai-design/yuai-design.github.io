import { tracks } from "./chapters.mjs";
import { verifySite, verifySamples } from "./verify.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { relative } from "node:path";

const [, , cli, stage] = process.argv;
await verifySamples(cli, stage);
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
    const input = "samples/" + (file.endsWith(".yuai") && !file.includes("/") ? file.slice(0, -5) + "/" : "") + file;
    const lang = file.split(".").pop();
    if (lang === "sh") execFileSync("bash", ["-n", input]);
    // JSON strings and numbers share the Yuai token palette.
    if (lang === "json") JSON.parse(read(input));
    data[key] = !["yuai", "json", "sh"].includes(lang) ? [{ kind: "plain", text: read(input) }] : JSON.parse(execFileSync(cli, ["tokenize", input, "--lang", lang === "json" ? "yuai" : lang]));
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

const snippets = Object.fromEntries(readdirSync("samples/bindings").filter(file => file.includes(".")).map(file => [file, "bindings/" + file]));
const fixtures = stage + "/data.json";
samples(fixtures, {}, {
  ...snippets,
  "screen.toml": "Screen/yuai.toml", "chart.toml": "Chart/yuai.toml",
  screen: "Screen.yuai", port: "bindings/screen/screen.port.yuai", pack: "bindings/screen/meters.pack.yuai",
  widget: "Widget.yuai", workspace: "Workspace.yuai", memory: "Memory.yuai", panel: "Panel.yuai", chart: "Chart.yuai",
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
  spec: "spec.sh", fixture: "SharedTask/data.json", test: "test.sh", render: "render.sh", static: "static.sh",
});

const pages = Object.values(tracks).flat();
const destinations = new Set(pages.map(([, slug]) => slug));
if (destinations.size !== pages.length) throw new Error("Duplicate chapter URL");
const tokens = JSON.parse(read(fixtures));
for (const [i, [entry, slug, title, description]] of pages.entries()) {
  const base = slug ? "../" : "./";
  const href = row => base + (row[1] ? row[1] + "/" : "");
  const home = base + "../";
  const prev = pages[i - 1], next = pages[i + 1];
  const props = {
    page: title, home, previous: prev?.[2] ?? "Home", back: prev ? href(prev) : home,
    following: next?.[2] ?? "Playground", onward: next ? href(next) : home + "#live-demo",
  };
  const menu = Object.entries(tracks).map(([label, rows]) => [
    `<Text::group>${JSON.stringify(label)}</Text>`,
    ...rows.map(row => `<Link::chapter(${row[1] === slug}) href="${href(row)}">${JSON.stringify(row[2])}</Link>`),
  ].join("\n")).join("\n");
  const chapter = read(`guide/${entry}.yuai`);
  for (const [, name] of chapter.matchAll(/sample="([^"]+)"/g)) {
    if (!tokens[`CodeSamples.tokens(${JSON.stringify({ name })})`]) throw new Error(`${entry}: missing sample ${name}`);
  }
  // Only the current article and shared components belong in this entry's bundle.
  const attrs = Object.entries(props).map(([k,v]) => k + "=" + JSON.stringify(v)).join(" ");
  writeFileSync(stage + "/Reader.yuai", read("guide/Reader.yuai").replace("<ChapterMenu />", menu));
  writeFileSync(stage + "/Article.yuai", chapter.replace("<Reader>", `<Reader ${attrs}>`));
  build(stage + "/Article.yuai", slug ? "docs/" + slug : "docs", fixtures, title + " — Yuai Docs", description);
}
verifySite();
