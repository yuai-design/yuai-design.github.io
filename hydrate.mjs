import initWasm, { YuaiVm } from "./wasm/yuai.js?v=a4c18e1b";
import { applyPatches, bindEvents } from "./dom.mjs?v=e4e1145a";

import { mountDemo } from "./playground/runtime.mjs?v=266ab98f";

function decodeBase64(b64) {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function hydrateStaticSite() {
  const rootEl = document.querySelector("[data-yuai-root]");
  const snapEl = document.getElementById("yuai-snapshot");
  if (!rootEl || !snapEl) return;

  const params = new URL(import.meta.url).searchParams;
  const bundle = params.get("bundle");
  const [, ybcRes, dataRes] = await Promise.all([
    initWasm({ module_or_path: `./wasm/yuai_bg.wasm?v=${params.get("wasm")}` }),
    fetch(bundle ? `./app.ybc?v=${bundle}` : "./app.ybc"),
    fetch(`./site/data.json?v=${params.get("data")}`),
  ]);
  if (!ybcRes.ok || !dataRes.ok) throw Error("Missing homepage bundle or fixtures");
  const bundleBytes = new Uint8Array(await ybcRes.arrayBuffer());
  const catalogData = await dataRes.json();
  const snapBytes = decodeBase64(snapEl.textContent || "");

  const vm = YuaiVm.restore(bundleBytes, snapBytes);

  const host = document.getElementById("demo-host");
  const sessions = new Map();
  let current;

  function createSession(name) {
    const preview = document.createElement("div");
    const terminal = document.createElement("pre");
    terminal.className = "pg-tui";
    const session = mountDemo(new YuaiVm(decodeBase64(catalogData.bundles[name])), preview, terminal);
    const nodes = [preview, terminal];
    if (name === "brew") {
      const switcher = document.createElement("div");
      switcher.className = "demo-switch";
      for (const [id, label] of [["web", "Web"], ["ios", "iOS"], ["tui", "Terminal"]]) {
        const button = document.createElement("button");
        button.textContent = label;
        button.setAttribute("aria-pressed", String(id === "web"));
        button.onclick = () => {
          session.target(id);
          for (const option of switcher.children) option.setAttribute("aria-pressed", String(option === button));
        };
        switcher.append(button);
      }
      nodes.unshift(switcher);
    }
    return { session, nodes };
  }

  function showDemo() {
    const name = host.dataset.sample;
    if (current === name) return;
    // Retain local drafts and timers, but leave the globe when it is hidden.
    if (current === "visitors") {
      sessions.get(current).session.destroy();
      sessions.delete(current);
    }
    current = name;
    if (!sessions.has(name)) sessions.set(name, createSession(name));
    host.replaceChildren(...sessions.get(name).nodes);
    rootEl.querySelector(".y-Playground-codePane").scrollTop = 0;
    rootEl.querySelector(".y-Playground-code").scrollLeft = 0;
  }

  // The sample and page use independent node-ID spaces.
  for (const type of ["click", "input", "change", "submit", "keydown", "focusin", "focusout", "mouseover", "mouseout"]) {
    host.addEventListener(type, event => event.stopPropagation());
  }
  function dispatch(event) {
    const batch = JSON.parse(vm.dispatch(JSON.stringify(event)));
    applyPatches(rootEl, batch.patches);
    for (const demand of batch.demands) {
      if (demand.op === "unsubscribe") continue;
      const key = `CodeSamples.tokens(${JSON.stringify(demand.args)})`;
      dispatch({ type: "data_result", demand_id: demand.demand_id, ok: true, value: catalogData[key] });
    }
    showDemo();
  }
  showDemo();
  bindEvents(rootEl, dispatch);
  rootEl.setAttribute("data-yuai-hydrated", "true");
}

hydrateStaticSite().catch((err) => console.error("[yuai hydrate]", err));
