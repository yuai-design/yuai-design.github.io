import { exampleTokens, expandExamples, languages } from "./languages.mjs";
import { highlightCode } from "./highlight.mjs";
import { tracks } from "./chapters.mjs";
import { verifySite, verifySamples } from "./verify.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { relative, dirname, join } from "node:path";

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

// Fingerprint local dependencies from leaves to entry points. Both pages
// import the same host and the editor must fetch the matching compiler.
function fingerprint(path) {
  const source = read(path).replace(
    /"(\.{1,2}\/[-\w./]+\.(?:m?js|css|json|wasm))(?:\?v=[a-f0-9]+)?"/g,
    (_, file) => `"${file}?v=${hash(join(dirname(path), file))}"`
  );
  writeFileSync(path, source);
}

async function samples(path, data, files) {
  for (const [name, file] of Object.entries(files)) {
    const key = `CodeSamples.tokens(${JSON.stringify({ name })})`;
    const input = "samples/" + (file.endsWith(".yuai") && !file.includes("/") ? file.slice(0, -5) + "/" : "") + file;
    const lang = file.split(".").pop();
    if (lang === "sh") execFileSync("bash", ["-n", input]);
    if (lang === "json") JSON.parse(read(input));
    if (lang === "yuai") {
      data[key] = JSON.parse(execFileSync(join(dirname(cli), "yuai-internal"), ["tokenize", input, "--lang", "yuai"]));
    } else {
      data[key] = await highlightCode(read(input), lang);
      if (file.startsWith("bindings/tasks.") && data[key].every(token => token.kind === "plain")) {
        throw Error("Missing provider highlighting for " + file);
      }
    }
  }
  writeJSON(path, data);
}

function build(input, output, data, title, description, hydrate = false) {
  execFileSync(cli, ["build-static", input, "-o", output, "-d", data,
    "--title", title, "--description", description,
    ...(hydrate ? ["--hydrate-script", "./hydrate.mjs"] : [])], { stdio: "inherit" });

  const path = output + "/index.html";
  const stylesheet = relative(output, "theme.css");
  const iconSvg = relative(output, "mark.svg");
  const iconPng = relative(output, "logo.png");
  const html = read(path).replace('href="./app.css"',
    `href="${stylesheet}?v=${hash("theme.css")}" />\n  <link rel="icon" type="image/svg+xml" href="${iconSvg}?v=${hash("mark.svg")}" />\n  <link rel="apple-touch-icon" href="${iconPng}?v=${hash("logo.png")}" />\n  <link rel="stylesheet" href="./app.css?v=${hash(output + "/app.css")}"`);
  writeFileSync(path, hydrate ? html.replace("</head>",
    `<link rel="stylesheet" href="./playground/demos.css?v=${hash("playground/demos.css")}" /></head>`).replace('src="./hydrate.mjs"',
    `src="./hydrate.mjs?v=${hash("hydrate.mjs")}&amp;bundle=${hash("app.ybc")}&amp;data=${hash(data)}&amp;wasm=${hash("wasm/yuai_bg.wasm")}"`) : enhanceDocs(html, output));
}

// Docs ship as static HTML. Native disclosures work even without a script.
function collapseSections(menuHtml) {
  return menuHtml.replace(
    /(<p [^>]*class="y-Reader-group"[^>]*>([\s\S]*?)<\/p>)([\s\S]*?)(?=<p [^>]*class="y-Reader-group"|<\/div>\s*$)/g,
    (_, _p, label, links) => {
      const open = links.includes('aria-current="page"') ? " open" : "";
      return `<details class="docs-section"${open}><summary class="y-Reader-group">${label}</summary><div class="docs-section-links">${links}</div></details>`;
    },
  );
}

function enhanceDocs(html, output) {
  const start = html.indexOf('<div ', html.indexOf('class="y-Reader-menu"') - 40);
  const articleIdx = html.indexOf('<div ', html.indexOf('class="y-Reader-article"') - 40);
  const rawMenu = html.slice(start, articleIdx);
  const menu = collapseSections(rawMenu);
  const title = menu.match(/<a [^>]*aria-current="page"[^>]*>(.*?)<\/a>/)[1].replace(/<[^>]+>/g, "");
  const mobile = menu
    .replace(/ data-y="\d+"/g, "")
    .replace('id="language-picker"', 'data-language-picker="mobile"')
    .replace('aria-label="Documentation"', 'aria-label="Mobile documentation"');
  const drawer = `<details class="docs-drawer"><summary>Chapters<span>${title}</span></summary>${mobile}</details>`;
  html = html.slice(0, start) + menu + drawer + html.slice(articleIdx);
  return html.replace("</head>",
    `<script defer src="${relative(output, "docs.js")}?v=${hash("docs.js")}"></script></head>`);
}

// Both Playground surfaces use the same tested sources and VM host.
const demoFiles = ["Tasks", "Visitors", "Brew", "Aloha"];
const catalog = { bundles: Object.fromEntries(demoFiles.map(name => [
  name.toLowerCase(), readFileSync(stage + "/" + name + ".ybc").toString("base64"),
])) };
await samples("site/data.json", catalog, Object.fromEntries(
  demoFiles.map(name => [name.toLowerCase(), name + ".yuai"])
));
const playgroundDemos = demoFiles.map(name => ({
  id: name.toLowerCase(),
  file: name + ".yuai",
  label: name,
  source: read(`samples/${name}/${name}.yuai`).trim(),
}));
mkdirSync("playground", { recursive: true });
writeFileSync("playground/demos.json", JSON.stringify(playgroundDemos, null, 2));
// The compiler resolves target imports from port definitions. Keep executable
// generic adapters out of the editor so they cannot shadow portable primitives.
const editorPorts = [JSON.parse(read("playground/threejs.port.json"))];
for (const [name, dir] of [
  ["web", process.env.YUAI_TARGET_WEB || "../yuai-target-web"],
  ["ios", "../yuai-target-swiftui"],
  ["tui", "../yuai-target-ratatui"],
]) {
  const { ports } = JSON.parse(read(join(dir, name + ".port.json")));
  const port = ports.find(port => port.name === name);
  if (!port) throw Error("Missing Playground port " + name);
  editorPorts.push(port);
}
writeFileSync("playground/ports.json", JSON.stringify(editorPorts) + "\n");
fingerprint("playground/three-pack.mjs");
fingerprint("playground/runtime.mjs");
fingerprint("playground/playground.mjs");
fingerprint("playground/index.html");
fingerprint("hydrate.mjs");
build("site/Main.yuai", ".", "site/data.json", "Yuai — A meta language for UI",
  "Run one Yuai bundle across the web, native apps and terminals. Try live target profiles and connect your application through typed sources.", true);

const snippets = Object.fromEntries(readdirSync("samples/bindings").filter(file => file.includes(".")).map(file => [file, "bindings/" + file]));
const fixtures = stage + "/data.json";
await samples(fixtures, await exampleTokens(), {
  ...snippets,
  "screen.toml": "Screen/yuai.toml", "chart.toml": "Chart/yuai.toml",
  screen: "Screen.yuai", port: "bindings/screen/screen.port.yuai", pack: "bindings/meters/meters.pack.yuai",
  meter: "Meter.yuai", errors: "LoadError.yuai", workspace: "Workspace.yuai", memory: "Memory.yuai", panel: "Panel.yuai", chart: "Chart.yuai",
  forecast: "IslandWeather.yuai", refresh: "Refresh.yuai", collect: "Collect.yuai", metrics: "Metrics.yuai", patch: "patch.json",
  fields: "FormFields.yuai", scaffold: "scaffold.sh", targets: "targets.sh",
  reading: "Reading.yuai", livePanel: "LivePanel.yuai", filter: "Filter.yuai", signals: "Signals.yuai", navigation: "Navigation.yuai",
  card: "TaskCard.yuai", queue: "Queue.yuai", banner: "Banner.yuai", "banner.toml": "Banner/yuai.toml",
  notebook: "Notebook.yuai",
  modules: "Modules.yuai",
  status: "Status.yuai",
  presence: "Presence.yuai",
  live: "live.json", click: "click.json", command: "command.json", target: "target.json",
  tools: "tools.sh",
  todo: "TodoList.yuai",
  host: "build-host.sh",
  issue: "Issue.yuai", "issue.toml": "Issue/yuai.toml", priority: "Priority.yuai",
  adaptive: "AdaptiveCard.yuai",
  counter: "Counter.yuai",
  install: "install.sh", task: "Task.yuai", preview: "preview.sh", shared: "SharedTask.yuai",
  spec: "spec.sh", fixture: "SharedTask/data.json", test: "test.sh", render: "render.sh", static: "static.sh",
});

// Derive teaching excerpts from the same files exercised by verifySamples.
const excerpts = JSON.parse(read(fixtures));
for (const [sample, view, tests] of [["shared", "task-view", "task-tests"], ["presence", "room"]]) {
  const key = name => `CodeSamples.tokens(${JSON.stringify({ name })})`;
  const full = excerpts[key(sample)];
  const split = full.findIndex(token => token.kind === "kw" && token.text === "test");
  if (split < 1) throw Error("Missing tests in " + sample);
  // Local tests sit inside the component. Keep its closing brace in the view
  // and exclude it from the excerpt readers paste inside the component.
  const body = structuredClone(full.slice(0, split));
  const tail = structuredClone(full.slice(split));
  if (!body.at(-1).text.endsWith("\n  ") || !tail.at(-1).text.endsWith("\n}\n")) {
    throw Error("Expected trailing component-local tests in " + sample);
  }
  body.at(-1).text = body.at(-1).text.trimEnd() + "\n}\n";
  tail[0] = { ...tail[0], text: "  " + tail[0].text };
  tail.at(-1).text = tail.at(-1).text.slice(0, -2);
  excerpts[key(view)] = body;
  if (tests) excerpts[key(tests)] = tail;
}
writeJSON(fixtures, excerpts);

const recipes = Object.fromEntries(readdirSync("guide/recipes").map(file =>
  [file.replace(/\.yuai$/, ""), read("guide/recipes/" + file)]));
const options = languages.map(({ id, label }) =>
  `<Option value="${id}">${JSON.stringify(label)}</Option>`).join("\n");
const reader = read("guide/Reader.yuai").replace("<HostLanguages />", options);
const pages = Object.values(tracks).flat();
const destinations = new Set(pages.map(([, slug]) => slug));
if (destinations.size !== pages.length) throw new Error("Duplicate chapter URL");
const syntaxes = { yuai: "yuai", json: "json", mjs: "javascript", toml: "toml", sh: "shell" };
function codeWindow(tag, filename) {
  const ext = filename === "Terminal" ? "sh" : filename.split(" · ")[0].split(".").pop();
  return tag.includes("syntax=") ? tag : tag.replace("<CodeWindow", `<CodeWindow syntax="${syntaxes[ext] ?? "plain"}"`);
}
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
    ...rows.map(row => `<Link::chapter(${row[1] === slug})${row[1] === slug ? ' aria-current="page"' : ''} href="${href(row)}">${JSON.stringify(row[2])}</Link>`),
  ].join("\n")).join("\n");
  const chapter = expandExamples(read(`guide/${entry}.yuai`), recipes)
    .replace(/<CodeWindow [^>]*filename="([^"]+)"[^>]*\/>/g, codeWindow);
  for (const [, name] of chapter.matchAll(/sample="([^"]+)"/g)) {
    if (!excerpts[`CodeSamples.tokens(${JSON.stringify({ name })})`]) throw new Error(`${entry}: missing sample ${name}`);
  }
  // Only the current article and shared components belong in this entry's bundle.
  const attrs = Object.entries(props).map(([k,v]) => k + "=" + JSON.stringify(v)).join(" ");
  writeFileSync(stage + "/Reader.yuai", reader.replace("<ChapterMenu />", menu));
  writeFileSync(stage + "/Article.yuai", chapter.replace("<Reader>", `<Reader ${attrs}>`));
  build(stage + "/Article.yuai", slug ? "docs/" + slug : "docs", fixtures, title + " — Yuai Docs", description);
}
verifySite();
