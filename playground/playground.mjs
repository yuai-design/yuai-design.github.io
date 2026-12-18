import initWasm, {
  YuaiVm,
  bundle_css,
  check_source_json,
  compile_source,
  tokenize_yuai_json,
} from "../wasm-playground/yuai.js?v=ac59ad66";
import { mountDemo } from "./runtime.mjs?v=4f6450f3";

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
  const previewFrame = document.getElementById("preview-frame");
  const previewRoot = document.getElementById("preview-root");
  const errorBanner = document.getElementById("error-banner");
  const liveCss = document.getElementById("yuai-live-css");
  const shareBtn = document.getElementById("share-btn");
  const resetBtn = document.getElementById("reset-btn");
  const targetBtns = [...document.querySelectorAll(".pg-seg-btn")];

  let demos = [BLANK_DEMO];
  try {
    const res = await fetch("./demos.json?v=059298b3");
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
  let session;
  let lastDiagnostics = [];

  await initWasm({ module_or_path: "../wasm-playground/yuai_bg.wasm?v=9ffeb09e" });
  const extraPortsJson = await fetch("./threejs.port.json?v=7d6ac683").then((r) => (r.ok ? r.text() : "")).catch(() => "");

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

  function compileAndRun(code) {
    const check = JSON.parse(check_source_json(code, JSON.stringify(["web", "ios", "tui"]), extraPortsJson));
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
      const bytes = compile_source(code, extraPortsJson);
      liveCss.textContent = bundle_css(bytes);
      session?.destroy();
      session = null;
      session = mountDemo(new YuaiVm(bytes), previewRoot, activeTarget);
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

  function setTarget(target) {
    activeTarget = target;
    for (const b of targetBtns) b.classList.toggle("is-active", b.dataset.target === activeTarget);
    session?.target(activeTarget);
    previewFrame.classList.toggle("is-ios", activeTarget === "ios");
    previewFrame.classList.toggle("is-tui", activeTarget === "tui");
  }

  function syncTargetAvailability(demoId) {
    const tuiDisabled = demoId === "visitors";
    for (const b of targetBtns) {
      if (b.dataset.target === "tui") {
        b.disabled = tuiDisabled;
        b.title = tuiDisabled ? "TUI mode is not available for the Visitors globe" : "";
      }
    }
    if (tuiDisabled && activeTarget === "tui") setTarget("web");
  }

  function loadDemoById(id) {
    clearTimeout(debounceTimer);
    const demo = demos.find((d) => d.id === id) || demos[0];
    demoSelect.value = demo.id;
    fileLabel.textContent = demo.file;
    codeInput.value = demo.source;
    syncTargetAvailability(demo.id);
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
      if (btn.disabled) return;
      setTarget(btn.dataset.target);
    });
  }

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
