import initWasm, { YuaiVm } from "./wasm/yuai.js?v=a4c18e1b";
import { applyPatches, bindEvents } from "./dom.mjs?v=830bd024";

const ISLANDS = {
  honolulu: { label: "Honolulu, Oʻahu", region: "HAWAIʻI  •  LIVE OPEN-METEO", lat: 21.3069, lon: -157.8583 },
  "bora-bora": { label: "Bora Bora", region: "FRENCH POLYNESIA  •  LIVE OPEN-METEO", lat: -16.5004, lon: -151.7415 },
  apia: { label: "Apia, Upolu", region: "SĀMOA  •  LIVE OPEN-METEO", lat: -13.8333, lon: -171.7667 },
  suva: { label: "Suva, Viti Levu", region: "FIJI  •  LIVE OPEN-METEO", lat: -18.1416, lon: 178.4419 },
};

function describeWeatherCode(code) {
  if (code === 0) return "Clear Tropical Skies";
  if (code <= 3) return "Partly Cloudy Trade Winds";
  if (code <= 48) return "Coastal Mist";
  if (code <= 67) return "Warm Island Showers";
  if (code <= 82) return "Passing Reef Squalls";
  return "Tropical Storm";
}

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
    initWasm(`./wasm/yuai_bg.wasm?v=${params.get("wasm")}`),
    fetch(bundle ? `./app.ybc?v=${bundle}` : "./app.ybc"),
    fetch(`./site/data.json?v=${params.get("data")}`),
  ]);
  const bundleBytes = new Uint8Array(await ybcRes.arrayBuffer());
  const catalogData = await dataRes.json();
  const snapBytes = decodeBase64(snapEl.textContent || "");

  const vm = YuaiVm.restore(bundleBytes, snapBytes);

  // In-memory state for the live TodoList.yuai and Presence.yuai playground tabs
  const demoTodos = (catalogData["DemoTodos.list"] || []).map((t) => ({ ...t }));
  const roomCounts = { dock: 4, reef: 2, studio: 7 };
  const activeStreams = new Map();

  function emitStreamValue(demandId, value) {
    const stepOut = JSON.parse(
      vm.dispatch(
        JSON.stringify({
          type: "data_result",
          demand_id: demandId,
          ok: true,
          value,
        }),
      ),
    );
    updateView(stepOut.patches);
    if ((stepOut.demands || []).length > 0 || (stepOut.commands || []).length > 0) {
      runStep({ patches: [], demands: stepOut.demands, commands: stepOut.commands });
    }
  }

  const sources = {
    PacificWeather: {
      queries: {
        async current({ island = "honolulu" }) {
          const meta = ISLANDS[island] || ISLANDS.honolulu;
          const url = `https://api.open-meteo.com/v1/forecast?latitude=${meta.lat}&longitude=${meta.lon}&current=temperature_2m,wind_speed_10m,weather_code`;
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          const cur = json.current || {};
          return {
            island: meta.label,
            region: meta.region,
            tempC: cur.temperature_2m ?? 27.0,
            windKmh: cur.wind_speed_10m ?? 15.0,
            condition: describeWeatherCode(cur.weather_code ?? 1),
          };
        },
      },
    },
    DemoTodos: {
      queries: {
        list({ filter = "" }) {
          const q = String(filter).toLowerCase().trim();
          if (!q) return demoTodos.map((t) => ({ ...t }));
          return demoTodos
            .filter((t) => t.title.toLowerCase().includes(q))
            .map((t) => ({ ...t }));
        },
      },
      commands: {
        toggle({ id }) {
          const found = demoTodos.find((t) => String(t.id) === String(id));
          if (found) found.done = !found.done;
          return found ? { ...found } : null;
        },
      },
    },
    Team: {
      streams: {
        online({ room = "dock" }, demandId) {
          const key = String(room || "dock");
          if (!(key in roomCounts)) roomCounts[key] = 3;
          if (!activeStreams.has(demandId)) {
            let dir = 1;
            const timer = setInterval(() => {
              roomCounts[key] = Math.max(1, roomCounts[key] + dir);
              dir = -dir;
              emitStreamValue(demandId, roomCounts[key]);
            }, 3200);
            activeStreams.set(demandId, () => clearInterval(timer));
          }
          return roomCounts[key];
        },
      },
      commands: {
        join({ room = "dock" }) {
          const key = String(room || "dock");
          roomCounts[key] = (roomCounts[key] ?? 3) + 1;
          return null;
        },
      },
    },
    CodeSamples: {
      queries: {
        tokens({ name = "" }) {
          const key = `CodeSamples.tokens(${JSON.stringify({ name })})`;
          return catalogData[key] || [];
        },
      },
    },
  };

  function updateView(patches) {
    // Structural changes (notably token lists) renumber later VM nodes.
    // Apply sibling changes from the end so inserted IDs cannot shadow
    // pending targets, then restore the VM's preorder anchors.
    const structural = patches.some(p =>
      ["replace_node", "append_child", "remove_node"].includes(p.op)
    );
    if (!structural) return applyPatches(rootEl, patches);

    const target = (patch) => patch.node_id ?? patch.parent_id;
    applyPatches(rootEl, [...patches].sort((a, b) => target(b) - target(a)));
    rootEl.querySelectorAll("[data-y]").forEach((node, index) => {
      const id = String(index + 1);
      if (node.dataset.y !== id) node.dataset.y = id;
    });
  }

  async function runStep(initialBatch) {
    let batch = initialBatch;
    updateView(batch.patches);

    for (let round = 0; round < 6; round++) {
      let nextDemands = [...(batch.demands || [])];
      let nextCommands = [];

      // 1. Execute outbound commands (triggers declarative `invalidates` -> Refresh!)
      for (const cmd of batch.commands || []) {
        const fn = sources?.[cmd.source]?.commands?.[cmd.command];
        try {
          const value = fn ? await fn(cmd.args || {}) : null;
          const stepOut = JSON.parse(
            vm.dispatch(
              JSON.stringify({
                type: "command_result",
                command_id: cmd.command_id,
                ok: true,
                value,
              }),
            ),
          );
          updateView(stepOut.patches);
          nextDemands.push(...(stepOut.demands || []));
          nextCommands.push(...(stepOut.commands || []));
        } catch (err) {
          const stepOut = JSON.parse(
            vm.dispatch(
              JSON.stringify({
                type: "command_result",
                command_id: cmd.command_id,
                ok: false,
                value: String(err),
              }),
            ),
          );
          updateView(stepOut.patches);
        }
      }

      // 2. Release cancelled subscriptions
      for (const unsub of nextDemands.filter((d) => d.op === "unsubscribe")) {
        const stop = activeStreams.get(unsub.demand_id);
        if (stop) {
          stop();
          activeStreams.delete(unsub.demand_id);
        }
      }

      // 3. Resolve subscribed or refreshed demands (queries & live streams)
      const subs = nextDemands.filter(
        (d) => d.op === "subscribe" || d.op === "refresh",
      );
      if (subs.length === 0 && nextCommands.length === 0) break;

      let followDemands = [];
      for (const sub of subs) {
        const fn =
          sources?.[sub.source]?.streams?.[sub.query] ||
          sources?.[sub.source]?.queries?.[sub.query];
        try {
          const value = fn ? await fn(sub.args || {}, sub.demand_id) : null;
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
          updateView(stepOut.patches);
          followDemands.push(...(stepOut.demands || []));
          nextCommands.push(...(stepOut.commands || []));
        } catch (err) {
          const stepOut = JSON.parse(
            vm.dispatch(
              JSON.stringify({
                type: "data_result",
                demand_id: sub.demand_id,
                ok: false,
                value: String(err),
              }),
            ),
          );
          updateView(stepOut.patches);
        }
      }

      batch = { patches: [], demands: followDemands, commands: nextCommands };
    }
  }

  bindEvents(rootEl, (userEvent) => {
    const out = JSON.parse(vm.dispatch(JSON.stringify(userEvent)));
    runStep(out);
  });

  rootEl.setAttribute("data-yuai-hydrated", "true");
}

hydrateStaticSite().catch((err) => console.error("[yuai hydrate]", err));
