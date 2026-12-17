import initWasm, {
  YuaiVm,
  bundle_css,
  check_source_json,
  compile_source,
  tokenize_yuai_json,
} from "../wasm-playground/yuai.js";
import { applyPatches, bindEvents } from "../dom.mjs";

const BLANK_DEMO = {
  id: "blank",
  file: "Counter.yuai",
  label: "Blank Starter",
  source: `component Main {
  signal count = 0
  signal label = "Aloha"

  style card {
    padding: 16px;
    gap: 12px;
  }

  render {
    <Column::card>
      <Heading>"#{label} (#{count})"</Heading>
      <Input bind={label} placeholder="Greeting..." />
      <Row>
        <Button onClick={count = count + 1}>"Increment"</Button>
        <Button onClick={count = 0}>"Reset"</Button>
      </Row>
    </Column>
  }
}`,
};

const TARGET_PRESETS = {
  web: (scheme) => ({
    port: "web",
    form: "desktop",
    scheme,
    width: 1280,
    capabilities: ["hover", "pointer", "rich_layout"],
  }),
  ios: (scheme) => ({
    port: "ios",
    form: "mobile",
    scheme,
    width: 393,
    capabilities: ["touch", "safe_area", "rich_layout"],
  }),
  tui: (scheme) => ({
    port: "tui",
    form: "terminal",
    scheme,
    width: 80,
    capabilities: ["keyboard"],
  }),
};

// Built-in interactive source simulator so all 6 homepage demos and custom sources work live!
function createMockSources() {
  const todos = [
    { id: "1", title: "Write one UI bundle", done: true },
    { id: "2", title: "Try Target.form on iOS & TUI", done: false },
    { id: "3", title: "Edit this code live", done: false },
  ];
  const rooms = {
    general: [
      { id: "u1", name: "Kai", status: "online" },
      { id: "u2", name: "Leilani", status: "online" },
    ],
    design: [{ id: "u3", name: "Makoa", status: "active" }],
  };
  const weather = {
    Honolulu: { island: "Honolulu", temp_c: 27, condition: "Trade winds", wind_kph: 22, humidity: 64 },
    Maui: { island: "Maui", temp_c: 26, condition: "Sunny & breezy", wind_kph: 26, humidity: 61 },
    Kauai: { island: "Kauai", temp_c: 25, condition: "Passing showers", wind_kph: 19, humidity: 74 },
  };
  let savedNote = "Notes sync cleanly across targets.";

  return {
    resolveDemand(d) {
      const key = `${d.source}.${d.query}`;
      if (key === "PacificWeather.current" || d.query === "current") {
        const island = d.args?.island || "Honolulu";
        return weather[island] || {
          island,
          temp_c: 26,
          condition: "Clear skies",
          wind_kph: 18,
          humidity: 65,
        };
      }
      if (key === "Presence.members" || d.query === "members") {
        const room = d.args?.room || "general";
        return rooms[room] || rooms.general;
      }
      if (d.query === "list" || d.query === "tasks") {
        return todos.map((t) => ({ ...t }));
      }
      if (d.query === "note" || d.query === "load") {
        return savedNote;
      }
      return { ok: true, source: d.source, query: d.query, args: d.args || {} };
    },
    resolveCommand(c) {
      if (c.command === "toggle") {
        const t = todos.find((x) => String(x.id) === String(c.args?.id));
        if (t) t.done = !t.done;
        return t ? { ...t } : { ok: true };
      }
      if (c.command === "add") {
        const next = {
          id: String(todos.length + 1),
          title: String(c.args?.title || c.args?.text || "New item"),
          done: false,
        };
        todos.push(next);
        return next;
      }
      if (c.command === "join") {
        const room = c.args?.room || "general";
        const name = String(c.args?.name || "You");
        rooms[room] = rooms[room] || [];
        if (!rooms[room].some((m) => m.name === name)) {
          rooms[room].push({ id: `u${Date.now()}`, name, status: "online" });
        }
        return { joined: room, name };
      }
      if (c.command === "save") {
        savedNote = String(c.args?.body || c.args?.text || savedNote);
        return savedNote;
      }
      return { ok: true, command: c.command };
    },
  };
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHighlightedWithSquiggles(code, tokens, diagnostics) {
  const diagByLine = new Map();
  for (const d of diagnostics) {
    const lineNum = Math.max(1, Number(d.line) || 1);
    const list = diagByLine.get(lineNum) || [];
    list.push(d);
    diagByLine.set(lineNum, list);
  }

  let line = 1;
  let col = 1;
  let html = "";

  for (const tok of tokens) {
    const parts = tok.text.split("\n");
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) {
        html += "\n";
        line += 1;
        col = 1;
      }
      const seg = parts[i];
      if (!seg) continue;
      const startCol = col;
      const endCol = col + seg.length;
      col = endCol;

      const lineDiags = diagByLine.get(line);
      let matchedDiag = null;
      if (lineDiags) {
        matchedDiag =
          lineDiags.find((d) => {
            const dc = Number(d.col) || 1;
            return dc >= startCol && dc < endCol;
          }) ||
          (startCol === 1 && lineDiags.find((d) => (Number(d.col) || 1) <= 1)) ||
          lineDiags.find((d) => d.prop_name && seg.includes(d.prop_name));
      }

      const cls = `tok-${tok.kind || "plain"}${
        matchedDiag ? (matchedDiag.severity === "error" ? " sq-error" : " sq-warn") : ""
      }`;
      const title = matchedDiag ? ` title="${escapeHtml(matchedDiag.message)}"` : "";
      html += `<span class="${cls}"${title}>${escapeHtml(seg)}</span>`;
    }
  }
  return html + "\n";
}

async function main() {
  const codeInput = document.getElementById("code-input");
  const highlightLayer = document.getElementById("highlight-layer");
  const gutter = document.getElementById("gutter");
  const demoSelect = document.getElementById("demo-select");
  const fileLabel = document.getElementById("file-label");
  const compileBadge = document.getElementById("compile-badge");
  const problemsPanel = document.getElementById("problems-panel");
  const problemsToggle = document.getElementById("problems-toggle");
  const problemsSummary = document.getElementById("problems-summary");
  const problemsList = document.getElementById("problems-list");
  const previewMeta = document.getElementById("preview-meta");
  const previewFrame = document.getElementById("preview-frame");
  const previewRoot = document.getElementById("preview-root");
  const tuiOutput = document.getElementById("tui-output");
  const errorBanner = document.getElementById("error-banner");
  const liveCss = document.getElementById("yuai-live-css");
  const schemeBtn = document.getElementById("scheme-btn");
  const shareBtn = document.getElementById("share-btn");
  const resetBtn = document.getElementById("reset-btn");
  const targetBtns = [...document.querySelectorAll(".pg-seg-btn")];

  let demos = [BLANK_DEMO];
  try {
    const res = await fetch("./demos.json");
    if (res.ok) {
      demos = [...(await res.json()), BLANK_DEMO];
    }
  } catch {
    // Keep blank fallback
  }

  for (const d of demos) {
    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = `${d.label} (${d.file})`;
    demoSelect.appendChild(opt);
  }

  let activeTarget = "web";
  let activeScheme = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  let currentVm = null;
  let unbindEvents = null;
  let mockSources = createMockSources();
  let lastDiagnostics = [];

  function applySchemeUi() {
    document.documentElement.dataset.scheme = activeScheme;
    schemeBtn.textContent = activeScheme === "dark" ? "Dusk" : "Dawn";
  }
  applySchemeUi();

  await initWasm();

  function updateGutter(code, diagnostics) {
    const lines = code.split("\n").length;
    const sevByLine = new Map();
    for (const d of diagnostics) {
      const ln = Number(d.line) || 1;
      const cur = sevByLine.get(ln);
      if (d.severity === "error" || !cur) sevByLine.set(ln, d.severity);
    }
    let out = "";
    for (let i = 1; i <= lines; i++) {
      const sev = sevByLine.get(i);
      const cls = sev === "error" ? " has-error" : sev === "warning" ? " has-warn" : "";
      out += `<div class="pg-gutter-line${cls}">${i}</div>`;
    }
    gutter.innerHTML = out;
  }

  function renderHighlight(code, diagnostics) {
    try {
      const tokens = JSON.parse(tokenize_yuai_json(code));
      highlightLayer.innerHTML = renderHighlightedWithSquiggles(code, tokens, diagnostics);
    } catch {
      highlightLayer.textContent = code;
    }
    updateGutter(code, diagnostics);
  }

  function renderProblems(diagnostics) {
    const errors = diagnostics.filter((d) => d.severity === "error");
    const warns = diagnostics.filter((d) => d.severity !== "error");
    problemsSummary.textContent = `${errors.length} error${errors.length === 1 ? "" : "s"} · ${warns.length} hint${warns.length === 1 ? "" : "s"}`;

    if (errors.length > 0) {
      compileBadge.textContent = `${errors.length} build error${errors.length === 1 ? "" : "s"}`;
      compileBadge.className = "pg-status is-error";
      problemsPanel.classList.remove("is-collapsed");
    } else if (warns.length > 0) {
      compileBadge.textContent = `Compiled · ${warns.length} target hint${warns.length === 1 ? "" : "s"}`;
      compileBadge.className = "pg-status is-warn";
    } else {
      compileBadge.textContent = "Compiled cleanly";
      compileBadge.className = "pg-status";
    }

    problemsList.innerHTML = "";
    if (diagnostics.length === 0) {
      const li = document.createElement("li");
      li.className = "pg-empty-problems";
      li.textContent = "No build errors or target compatibility issues.";
      problemsList.appendChild(li);
      return;
    }
    for (const d of diagnostics) {
      const li = document.createElement("li");
      li.className = "pg-problem-item";
      li.innerHTML = `<span class="pg-sev pg-sev-${d.severity === "error" ? "error" : "warning"}">${escapeHtml(d.code || d.severity)}</span><span class="pg-loc">L${d.line}:${d.col}</span><span>${escapeHtml(d.message)}</span>`;
      li.addEventListener("click", () => jumpToLine(Number(d.line) || 1, Number(d.col) || 1));
      problemsList.appendChild(li);
    }
  }

  function jumpToLine(line, col) {
    const lines = codeInput.value.split("\n");
    let offset = 0;
    for (let i = 0; i < Math.min(line - 1, lines.length); i++) {
      offset += lines[i].length + 1;
    }
    offset += Math.max(0, col - 1);
    codeInput.focus();
    codeInput.setSelectionRange(offset, offset);
  }

  function resolveBatchOnVm(vm, initialBatch) {
    let current = initialBatch;
    const allPatches = [...(initialBatch.patches || [])];
    for (let round = 0; round < 6; round++) {
      const nextDemands = [];
      const nextCommands = [];
      for (const cmd of current.commands || []) {
        const val = mockSources.resolveCommand(cmd);
        const out = JSON.parse(
          vm.dispatch(
            JSON.stringify({
              type: "command_result",
              command_id: cmd.command_id,
              ok: true,
              value: val,
            })
          )
        );
        if (out.patches) allPatches.push(...out.patches);
        if (out.demands) nextDemands.push(...out.demands);
        if (out.commands) nextCommands.push(...out.commands);
      }
      for (const d of current.demands || []) {
        if (d.op !== "subscribe" && d.op !== "refresh") continue;
        const val = mockSources.resolveDemand(d);
        const out = JSON.parse(
          vm.dispatch(
            JSON.stringify({
              type: "data_result",
              demand_id: d.demand_id,
              ok: true,
              value: val,
            })
          )
        );
        if (out.patches) allPatches.push(...out.patches);
        if (out.demands) nextDemands.push(...out.demands);
        if (out.commands) nextCommands.push(...out.commands);
      }
      if (nextDemands.length === 0 && nextCommands.length === 0) break;
      current = { demands: nextDemands, commands: nextCommands };
    }
    return allPatches;
  }

  function renderPreview() {
    if (!currentVm) return;
    previewFrame.classList.toggle("is-ios", activeTarget === "ios");
    previewFrame.classList.toggle("is-tui", activeTarget === "tui");
    const label = activeTarget === "ios" ? "IOS MOBILE" : activeTarget === "tui" ? "TERMINAL TUI" : "WEB DESKTOP";
    previewMeta.textContent = `LIVE VM · ${label} · ${activeScheme.toUpperCase()}`;

    if (activeTarget === "tui") {
      previewRoot.hidden = true;
      tuiOutput.hidden = false;
      tuiOutput.textContent = currentVm.render_tui(false);
    } else {
      tuiOutput.hidden = true;
      previewRoot.hidden = false;
      previewRoot.innerHTML = currentVm.render_html();
    }
  }

  function compileAndRun(code) {
    const check = JSON.parse(check_source_json(code, JSON.stringify(["web", "ios", "tui"])));
    lastDiagnostics = check.diagnostics || [];
    renderHighlight(code, lastDiagnostics);
    renderProblems(lastDiagnostics);

    if (!check.ok) {
      const firstErr = lastDiagnostics[0];
      errorBanner.hidden = false;
      errorBanner.textContent = firstErr
        ? `Build error at L${firstErr.line}:${firstErr.col} — ${firstErr.message}`
        : "Build failed";
      previewFrame.classList.add("is-stale");
      return;
    }

    errorBanner.hidden = true;
    previewFrame.classList.remove("is-stale");

    try {
      const bytes = compile_source(code);
      liveCss.textContent = bundle_css(bytes);
      if (unbindEvents) {
        unbindEvents();
        unbindEvents = null;
      }
      if (currentVm) {
        currentVm.free();
        currentVm = null;
      }

      mockSources = createMockSources();
      const vm = new YuaiVm(bytes, JSON.stringify({ path: "/", params: {} }));
      const initBatch = JSON.parse(vm.take_initial_output() || "{}");
      resolveBatchOnVm(vm, initBatch);
      const targetBatch = JSON.parse(vm.set_target(JSON.stringify(TARGET_PRESETS[activeTarget](activeScheme))));
      resolveBatchOnVm(vm, targetBatch);

      currentVm = vm;
      renderPreview();

      unbindEvents = bindEvents(previewRoot, (userEvent) => {
        if (!currentVm) return;
        const first = JSON.parse(currentVm.dispatch(JSON.stringify(userEvent)));
        const patches = resolveBatchOnVm(currentVm, first);
        if (activeTarget === "tui") {
          tuiOutput.textContent = currentVm.render_tui(false);
        } else {
          applyPatches(previewRoot, patches);
        }
      });
    } catch (err) {
      errorBanner.hidden = false;
      errorBanner.textContent = String(err);
      previewFrame.classList.add("is-stale");
    }
  }

  let debounceTimer = null;
  function scheduleCompile() {
    renderHighlight(codeInput.value, lastDiagnostics);
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => compileAndRun(codeInput.value), 90);
  }

  codeInput.addEventListener("input", scheduleCompile);
  codeInput.addEventListener("scroll", () => {
    highlightLayer.scrollTop = codeInput.scrollTop;
    highlightLayer.scrollLeft = codeInput.scrollLeft;
    gutter.scrollTop = codeInput.scrollTop;
  });
  codeInput.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = codeInput.selectionStart;
      const end = codeInput.selectionEnd;
      codeInput.value = codeInput.value.slice(0, start) + "  " + codeInput.value.slice(end);
      codeInput.selectionStart = codeInput.selectionEnd = start + 2;
      scheduleCompile();
    } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      compileAndRun(codeInput.value);
    }
  });

  function loadDemoById(id) {
    const demo = demos.find((d) => d.id === id) || demos[0];
    demoSelect.value = demo.id;
    fileLabel.textContent = demo.file;
    codeInput.value = demo.source;
    compileAndRun(demo.source);
  }

  demoSelect.addEventListener("change", () => {
    const url = new URL(window.location.href);
    url.searchParams.set("demo", demoSelect.value);
    url.hash = "";
    history.replaceState(null, "", url);
    loadDemoById(demoSelect.value);
  });

  for (const btn of targetBtns) {
    btn.addEventListener("click", () => {
      activeTarget = btn.dataset.target;
      for (const b of targetBtns) b.classList.toggle("is-active", b === btn);
      if (currentVm) {
        const b = JSON.parse(currentVm.set_target(JSON.stringify(TARGET_PRESETS[activeTarget](activeScheme))));
        resolveBatchOnVm(currentVm, b);
        renderPreview();
      }
    });
  }

  schemeBtn.addEventListener("click", () => {
    activeScheme = activeScheme === "dark" ? "light" : "dark";
    applySchemeUi();
    if (currentVm) {
      const b = JSON.parse(currentVm.set_target(JSON.stringify(TARGET_PRESETS[activeTarget](activeScheme))));
      resolveBatchOnVm(currentVm, b);
      renderPreview();
    }
  });

  shareBtn.addEventListener("click", async () => {
    const encoded = btoa(unescape(encodeURIComponent(codeInput.value)));
    const url = new URL(window.location.href);
    url.hash = `code=${encoded}`;
    history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url.toString());
      shareBtn.textContent = "Copied!";
      setTimeout(() => { shareBtn.textContent = "Share"; }, 1400);
    } catch {
      shareBtn.textContent = "Updated URL";
      setTimeout(() => { shareBtn.textContent = "Share"; }, 1400);
    }
  });

  resetBtn.addEventListener("click", () => loadDemoById(demoSelect.value));
  problemsToggle.addEventListener("click", () => {
    const collapsed = problemsPanel.classList.toggle("is-collapsed");
    problemsToggle.setAttribute("aria-expanded", String(!collapsed));
  });

  // Boot from #code=... hash or ?demo=... query parameter
  const hashMatch = window.location.hash.match(/^#code=(.+)$/);
  const params = new URLSearchParams(window.location.search);
  if (hashMatch) {
    try {
      const decoded = decodeURIComponent(escape(atob(hashMatch[1])));
      fileLabel.textContent = "Shared.yuai";
      codeInput.value = decoded;
      compileAndRun(decoded);
      return;
    } catch {
      // Fall back to demo
    }
  }
  loadDemoById(params.get("demo") || demos[0].id);
}

main();
