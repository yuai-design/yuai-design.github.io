import initWasm, { YuaiVm } from "./wasm/yuai.js";
import { applyPatches, bindEvents } from "./dom.mjs";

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

  // Boot the runtime-only Yuai Wasm VM & load the static .ybc bundle + catalog data in parallel
  const [, ybcRes, dataRes] = await Promise.all([
    initWasm("./wasm/yuai_bg.wasm"),
    fetch("./app.ybc"),
    fetch("./site/data.json"),
  ]);
  const bundleBytes = new Uint8Array(await ybcRes.arrayBuffer());
  const catalogData = await dataRes.json();
  const snapBytes = decodeBase64(snapEl.textContent || "");

  // Restore exact build-time VM state from embedded snapshot — zero initial re-render!
  const vm = YuaiVm.restore(bundleBytes, snapBytes);

  const sources = {
    Catalog: {
      queries: {
        features({ filter = "" }) {
          const q = String(filter).toLowerCase().trim();
          const all = catalogData["Catalog.features"] || [];
          if (!q) return all;
          return all.filter(
            (f) =>
              f.name.toLowerCase().includes(q) ||
              f.category.toLowerCase().includes(q) ||
              f.summary.toLowerCase().includes(q),
          );
        },
      },
    },
  };

  async function runStep(initialBatch) {
    let batch = initialBatch;
    applyPatches(rootEl, batch.patches);

    for (let round = 0; round < 4; round++) {
      const subs = (batch.demands || []).filter(
        (d) => d.op === "subscribe" || d.op === "refresh",
      );
      if (subs.length === 0) break;

      let nextDemands = [];
      for (const sub of subs) {
        const fn = sources?.[sub.source]?.queries?.[sub.query];
        const value = fn ? await fn(sub.args || {}) : [];
        const stepOut = JSON.parse(
          vm.dispatch(
            JSON.stringify({
              type: "data_result",
              demand_id: sub.demand_id,
              ok: true,
              value,
            }),
          ),
        );
        applyPatches(rootEl, stepOut.patches);
        nextDemands.push(...(stepOut.demands || []));
      }
      batch = { patches: [], demands: nextDemands };
    }
  }

  bindEvents(rootEl, (userEvent) => {
    const out = JSON.parse(vm.dispatch(JSON.stringify(userEvent)));
    runStep(out);
  });

  rootEl.setAttribute("data-yuai-hydrated", "true");
}

hydrateStaticSite().catch((err) => console.error("[yuai hydrate]", err));
