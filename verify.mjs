import { BLANK_DEMO } from "./playground/blank.mjs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import assert from "node:assert/strict";
import { initSync, YuaiVm, bundle_manifest } from "./wasm/yuai.js";
import * as editor from "./wasm-playground/yuai.js";
import { resolveStep } from "./samples/bindings/resolve.mjs";
import { draw } from "./samples/bindings/draw.mjs";
import { languages } from "./languages.mjs";
import { tracks } from "./chapters.mjs";

const read = path => readFileSync(path, "utf8");
const fixture = name => JSON.parse(read("samples/" + name + ".json"));

export async function verifySamples(cli, stage) {
  const run = (...args) => execFileSync(cli, args, {encoding: "utf8"});
  initSync({ module: readFileSync("wasm/yuai_bg.wasm") });
  for (const file of readdirSync("samples/bindings").filter(f => f.endsWith(".mjs"))) {
    execFileSync(process.execPath, ["--check", "samples/bindings/" + file]);
  }
  const plugin = run("codegen", "samples/SharedTask/SharedTask.yuai", "--plugin", "./samples/bindings/names.mjs");
  assert.match(plugin, /Tasks.current.*Tasks.toggle/);
  // Keep the generated application outside the recursively compiled guide.
  const project = mkdtempSync(join(tmpdir(), "yuai-scaffold-"));
  try {
    const notes = join(project, "notes");
    run("new", notes, "--source", "ts", "--target", "web");
    const entry = join(notes, "app/main.yuai");
    assert.match(read(entry), /bind=\{draft\}/);
    assert.match(run("test", entry), /1 passed, 0 failed/);
    run("compile", entry);
    assert(existsSync(join(notes, "app/main.ybc")));
  } finally { rmSync(project, { recursive: true, force: true }); }

  let total = 0, tests = 0;
  for (const dir of readdirSync("samples", {withFileTypes: true})) {
    if (!dir.isDirectory() || dir.name === "bindings") continue;
    const file = `samples/${dir.name}/${dir.name}.yuai`;
    run("check", file, "--targets", "web,ios,macos,tui");
    if (dir.name === "Issue") run("check", file, "--targets", "web,ios,android");
    if (dir.name === "Banner") run("check", file, "--targets", "web,gtk4");
    if (dir.name === "Chart") run("check", file, "--targets", "web,garnet");
    if (dir.name === "Screen") run("check", file, "--targets", "web,screen");
    if (dir.name === "Meter") run("check", file, "--targets", "web,dashboard");
    const html = run("render", file);
    if (dir.name === "Issue") {
      assert.match(html, /class="y-Main-layout"/);
      assert.match(html, /<hr\b/);
    }
    run("compile", file, "-o", stage);
    if (dir.name === "Priority") {
      const css = read(join(stage, "Priority.css"));
      for (const key of ["--y-flag--background", "--y-flag--r0--background"]) {
        assert(css.includes("var(" + key + ")") && html.includes(key + ":"), key);
      }
    }
    const binary = join(stage, dir.name + ".ybc");
    assert.equal(JSON.parse(bundle_manifest(readFileSync(binary))).version, 13, file);
    const result = run("test", file);
    const count = Number(result.match(/(\d+) passed/)[1]);
    const declared = [...read(file).matchAll(/^\s*test\s+"/gm)].length;
    assert.equal(count, declared, file + " skipped tests");
    assert.equal(run("test", binary), result, file + " source and bundle disagree");
    if (dir.name === "SharedTask") assert.equal(count, 3);
    tests += count;
    total++;
  }
  assert.match(run("render", "samples/SharedTask/SharedTask.yuai", "-d", "samples/SharedTask/data.json"), /Pack the maps/);
  // Both forms of type must survive the binary round trip into Contract Spec v2.
  const contract = name => JSON.parse(run("spec", join(stage, name + ".ybc")));
  const record = contract("SharedTask").schemas.find(t => t.name === "TaskData");
  assert.deepEqual(record.fields.map(field => field.name), ["id", "title", "done"]);
  const union = contract("LoadError").enums.find(t => t.name === "LoadError");
  assert.deepEqual(union.variants, ["Offline", "Unauthorized", "Http"]);
  assert.deepEqual(union.variant_payloads.Unauthorized, [{ name: "reason", ty: "String" }]);
  assert.deepEqual(union.variant_payloads.Http, [
    { name: "code", ty: "Int" }, { name: "message", ty: "String" },
  ]);
  // Verify both the portable fallback and the actual adapter selected by packs.
  for (const [name, port, pack, marker] of [
    ["Screen", "screen", "meters", "Gauge"],
    ["Chart", "garnet", "garnet_charts", "Telemetry.history"],
  ]) {
    const vm = new YuaiVm(readFileSync(join(stage, name + ".ybc")));
    try {
      assert(!vm.take_initial_output().includes(marker));
      const profile = { port, packs: [pack], form: "desktop", scheme: "dark", width: 1024 };
      if (name === "Screen") profile.version = "1.0";
      const batch = vm.set_target(JSON.stringify(profile));
      assert(batch.includes(marker), name + " pack did not activate");
      if (name === "Screen") {
        const picture = output => JSON.parse(output).patches.find(p => p.node?.tag === "Picture").node;
        const plain = picture(batch);
        assert.equal(plain.props.zoomable, false);
        assert.equal(plain.style_props["photo--corner-radius"], undefined);
        const modern = picture(vm.set_target(JSON.stringify({ ...profile, version: "2.0" })));
        assert.equal(modern.props.zoomable, true);
        assert.equal(modern.style_props["photo--corner-radius"], "8px");
      }
    } finally { vm.free(); }
  }
  for (const manifest of ["screen.port", "meters.pack"]) {
    const path = `samples/bindings/${manifest.split(".")[0]}/${manifest}.yuai`;
    run("check", path, "--targets", "web,ios,macos,tui");
    run("test", path);
    const exported = JSON.parse(execFileSync(join(dirname(cli), "yuai-internal"), ["to-json", path, ...(manifest === "meters.pack"
      ? ["-p", "samples/bindings/screen/screen.port.yuai"] : [])]));
    const port = exported.ports[0];
    assert.equal(port.name, manifest.split(".")[0]);
    if (port.name === "screen") {
      assert.equal(port.default_version, "1.0");
      const picture = port.components.find(c => c.name === "Picture");
      assert.equal(picture.properties.find(p => p.name === "zoomable").availability.since, "2.0");
      assert.equal(port.style_availability["surface::corner-radius"].since, "2.0");
    }
  }
  const task = new YuaiVm(readFileSync(join(stage, "SharedTask.ybc")));
  try {
    const initial = await resolveStep(task, JSON.parse(task.take_initial_output()));
    const inserted = initial.patches.find(p => p.op === "append_child" || p.op === "insert_child");
    let event;
    assert(inserted, "expected a ready task subtree");
    const view = draw([inserted.node], input => { event = input; });
    assert.match(view.text, /Finish/);
    view.actions[0]();
    await resolveStep(task, JSON.parse(task.dispatch(JSON.stringify(event))));
    assert.match(task.render_html(), /Reopen/);
  } finally { task.free(); }

  // The guide promises that a second refresh supersedes a slower first reply.
  const panel = new YuaiVm(readFileSync(join(stage, "LivePanel.ybc")));
  try {
    const start = JSON.parse(panel.take_initial_output());
    assert.deepEqual(start.demands.map(d => d.query), ["summary"]);
    const { demand_id } = start.demands[0];
    const reply = (value, seq) => panel.dispatch(JSON.stringify({
      type: "data_result", demand_id, ok: true, value, seq,
    }));
    const view = draw(start.patches[0].nodes, event => JSON.parse(panel.dispatch(JSON.stringify(event))));
    assert.match(view.text, /1] Refresh/);
    reply("Original");
    const refresh = () => view.actions[0]().demands[0].seq;
    const first = refresh(), second = refresh();
    assert(second > first);
    reply("Newer", second);
    reply("Late", first);
    assert.match(panel.render_html(), /Newer/);
    assert.doesNotMatch(panel.render_html(), /Late/);
  } finally { panel.free(); }

  function replay(name, events) {
    const vm = new YuaiVm(readFileSync(`${stage}/${name}.ybc`));
    try {
      const initial = JSON.parse(vm.take_initial_output());
      return [initial, ...events.map(e => JSON.parse(vm.dispatch(JSON.stringify(fixture(e)))))];
    } finally { vm.free(); }
  }
  const [initial,, click, reply] = replay("Presence", ["live", "click", "command"]);
  assert.equal(initial.demands[0].demand_id, fixture("live").demand_id);
  assert.equal(click.commands[0].command_id, fixture("command").command_id);
  assert.equal(reply.demands[0].op, "refresh");
  assert(replay("AdaptiveCard", ["target"])[1].patches.some(p => p.op === "set_style_prop"));
  assert.match(JSON.stringify(replay("Metrics", ["patch"])[1].patches), /gc-sweep/);
  console.log(`Verified ${total} projects, 2 manifests, ${tests} tests and 4 event replays`);
}

export function verifySite() {
  const files = ["index.html", ...Object.values(tracks).flat().map(([,slug]) => join("docs", slug, "index.html"))];
  const pages = new Map(files.map(file => [resolve(file), read(file)]));
  const docs = [...pages.keys()].slice(1);
  for (const [i, file] of docs.entries()) {
    const html = pages.get(file);
    assert.doesNotMatch(html.replace(/<[^>]+>/g, ""), /\byuai (?:inspect|to-json|tokenize|gen-driver|conformance)\b/, file);
    for (const [, sample, body] of html.matchAll(/data-sample="([^"]+)"[^>]*>([\s\S]*?)<\/pre>/g)) {
      assert(body.includes("-tok"), file + " missing " + sample);
    }
    const targets = part => [...part.matchAll(/<a\b[^>]*? href="([^"]+)"/g)].map(([,href]) =>
      resolve(dirname(file), href.split("#")[0], "index.html"));
    const menu = html.split('aria-label="Documentation"')[1].split('<details class="docs-drawer">')[0];
    const turn = html.split('aria-label="Chapters"')[1].split("</div>")[0];
    const drawer = html.match(/<details class="docs-drawer"><summary>Chapters<span>([^<]+)<\/span><\/summary>([\s\S]*)<\/details><div [^>]*class="y-Reader-article"/);
    assert(drawer, file);
    assert.equal(drawer[1], Object.values(tracks).flat()[i][2], file);
    for (const nav of [menu, drawer[2]]) {
      assert.deepEqual(targets(nav), docs, file);
      assert.equal(nav.match(/class="y-Reader-group"/g).length, Object.keys(tracks).length);
      assert.deepEqual(targets(nav.match(/<a [^>]*aria-current="page"[^>]*>/g).join("")), [file], file);
    }
    const groups = html.split(' data-examples="').slice(1);
    assert.equal(html.match(/docs\.js\?v=/g)?.length, 1, file);
    for (const [, host] of html.matchAll(/ data-host="([^"]+)"/g)) {
      assert(languages.some(lang => lang.id === host), file + " unknown host " + host);
    }
    const picker = html.match(/<select [^>]*aria-label="Host language"[^>]*>(.*?)<\/select>/s);
    assert(picker, file);
    assert.deepEqual([...picker[1].matchAll(/<option [^>]*value="([^"]+)"/g)].map(m => m[1]),
      languages.map(lang => lang.id), file);
    for (const group of groups) {
      const ids = [...group.matchAll(/ data-example="([^"]+)"/g)].map(match => match[1]);
      assert.deepEqual(ids, languages.map(lang => lang.id), file);
      assert.doesNotMatch(group, /data-example="[^"]+"[^>]* hidden/);
    }
    assert.deepEqual(targets(turn), [docs[i-1] ?? resolve("index.html"), docs[i+1] ?? resolve("index.html")], file);
  }
  execFileSync(process.execPath, ["--check", "docs.js"]);
  for (const module of ["hydrate", "playground/playground", "playground/runtime", "playground/visitors", "playground/three-pack", "playground/land"]) {
    execFileSync(process.execPath, ["--check", module + ".mjs"]);
  }
  const editorPage = resolve("playground/index.html");
  pages.set(editorPage, read(editorPage));
  let links = 0;
  for (const [file, html] of pages) {
    for (const [,ref] of html.matchAll(/<(?:a|link|img|script)\b[^>]*?\s(?:href|src)="([^"]*)"/g)) {
      if (/^(?:[a-z]+:|\/\/)/i.test(ref)) continue;
      const [path, id] = ref.split("#");
      const local = decodeURIComponent(path.split("?")[0]);
      let dest = local ? resolve(local.startsWith("/") ? "." : dirname(file), local.replace(/^\//, "")) : file;
      assert(existsSync(dest), `${file}: missing ${ref}`);
      if (statSync(dest).isDirectory()) dest = join(dest, "index.html");
      if (dest.endsWith(".html")) assert(pages.has(dest), `${file}: unknown page ${ref}`);
      if (id) assert(pages.get(dest)?.includes(` id="${id}"`), `${file}: missing fragment ${ref}`);
      links++;
    }
  }
  const bytes = readFileSync("app.ybc");
  for (const file of pages.keys()) {
    if (file === editorPage) continue;
    const bundle = readFileSync(join(dirname(file), "app.ybc"));
    assert.equal(JSON.parse(bundle_manifest(bundle)).version, 13, file);
  }
  const catalog = JSON.parse(read("site/data.json"));
  editor.initSync({ module: readFileSync("wasm-playground/yuai_bg.wasm") });
  const demos = JSON.parse(read("playground/demos.json"));
  const extraPorts = read("playground/ports.json");
  assert.deepEqual(demos.map(d => d.id), ["tasks", "visitors", "brew", "aloha"]);
  for (const tag of ["generic.Column::shell", "ios.NavigationStack::shell", "web.div::hero"]) {
    const text = `<${tag}>`;
    assert.deepEqual(JSON.parse(editor.tokenize_yuai_json(text)), [{ kind: "tag", text }]);
  }
  for (const [target, names, tag] of [
    ["web", "{div, section}", "div"],
    ["ios", "{NavigationStack, Section}", "NavigationStack"],
    ["tui", "Table", "Table"],
  ]) {
    const source = `use ${target}.${names}\ncomponent Main { render { <${tag} /> } }`;
    const check = JSON.parse(editor.check_source_json(source, JSON.stringify([target]), extraPorts));
    assert(check.ok, source + JSON.stringify(check.diagnostics));
    assert(editor.compile_source(source, extraPorts).length > 0, source);
  }
  for (const [name, hint] of [
    ["Button", "qualify it as `<generic.Button>` or import it with `use generic.Button` (or `use generic.*`)"],
    ["div", "web.div"],
  ]) {
    const source = `component Main { render { <${name} /> } }`;
    const result = JSON.parse(editor.check_source_json(source, '["web"]', extraPorts));
    assert(!result.ok && result.diagnostics.some(d => d.message.includes(hint)), name);
  }
  for (const {id, file, source} of [...demos, BLANK_DEMO]) {
    const check = JSON.parse(editor.check_source_json(source, '["web","ios","tui"]', extraPorts));
    assert(check.ok, file + JSON.stringify(check.diagnostics));
    assert.deepEqual(check.diagnostics, [], file);
    const preview = new editor.YuaiVm(editor.compile_source(source, extraPorts));
    try {
      const html = preview.render_html();
      assert(html.includes(id === "blank" ? "Aloha (0)" :
        id === "visitors" ? 'data-ui="visitors"' : `data-demo="${id}"`), file);
    } finally { preview.free(); }
    if (id === "blank") continue;
    const full = read("samples/" + file.slice(0, -5) + "/" + file);
    assert.equal(source, full.trim());
    const tokens = catalog[`CodeSamples.tokens(${JSON.stringify({name: id})})`];
    assert.equal(tokens.map(t => t.text).join("").trim(), source);
    assert.deepEqual(JSON.parse(editor.tokenize_yuai_json(full)), tokens, file + " compiler tokenizer mismatch");
    if (id === "brew") {
      // Check both style and string interpolation, including nested quotes.
      assert(tokens.some((t, i) => t.kind === "interp" && t.text === "#{" && tokens[i+1]?.text.includes("compact")));
      assert(tokens.some(t => t.kind === "interp" && t.text === "}"));
      assert(tokens.some(t => t.kind === "fn" && t.text === "floor"));
      assert(tokens.some(t => t.kind === "str" && t.text === '"0"'));
    }
    const sample = new YuaiVm(Buffer.from(catalog.bundles[id], "base64"));
    try {
      assert(sample.render_html().includes(id === "visitors" ? 'data-ui="visitors"' : `data-demo="${id}"`));
      if (id === "brew") {
        const init = JSON.parse(sample.take_initial_output());
        assert(init.demands.some(d => d.source === "Clock" && d.query === "seconds"),
          "Brew needs a clock reading before the first click");
        for (const [port, form, width, label] of [
          ["ios", "mobile", 390, "Brew to go"], ["tui", "terminal", 80, "ISLAND BREW"], ["web", "desktop", 1280, "Island brew"],
        ]) {
          sample.set_target(JSON.stringify({port, form, width, scheme: "light", capabilities: []}));
          assert(sample.render_tui(false).includes(label));
          const html = sample.render_html();
          assert(html.includes(label) && html.includes("Start") && html.includes("Reset"));
          assert(!html.includes("Device ·") && !html.includes('data-ui="profile"'));
          assert.equal(html.includes('data-ui="meter"'), port === "tui");
        }
      }
    } finally { sample.free(); }
  }
  console.log("Verified 5 Playground demos, target imports, qualified tag highlighting and missing import diagnostics");
  const snapshot = read("index.html").match(/id="yuai-snapshot"[^>]*>([^<]+)/)[1];
  const vm = YuaiVm.restore(bytes, Buffer.from(snapshot, "base64"));
  try {
    assert.equal(vm.take_initial_output(), undefined);
    assert.match(vm.render_html(), /YUAI \/ A META LANGUAGE FOR UI/);
  } finally { vm.free(); }
  console.log(`Verified ${pages.size} pages, ${links} internal references and v13 homepage restore`);
}

// Exercise the same checks against the files on disk without regenerating them.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stage = mkdtempSync(join(tmpdir(), "yuai-verify-"));
  try {
    const target = process.env.CARGO_TARGET_DIR || join(process.env.YUAI_CORE || "../yuai", "target");
    await verifySamples(join(target, "debug", "yuai"), stage);
    verifySite();
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
