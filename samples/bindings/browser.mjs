import init, { YuaiVm } from "./wasm/yuai.js";
import { bindEvents, applyPatches } from "./dom.mjs";

export async function hydrate(resolveStep) {
  await init();
  const root = document.querySelector("[data-yuai-root]");
  const base64 = document.getElementById("yuai-snapshot").textContent;
  const snap = Uint8Array.from(atob(base64.trim()), c => c.charCodeAt(0));
  const response = await fetch("./app.ybc");
  if (!response.ok) throw Error("Bundle unavailable");
  const vm = YuaiVm.restore(new Uint8Array(await response.arrayBuffer()), snap);
  let pending = Promise.resolve();
  const stop = bindEvents(root, event => {
    pending = pending.then(async () => {
      const first = JSON.parse(vm.dispatch(JSON.stringify(event)));
      const batch = await resolveStep(vm, first);
      applyPatches(root, batch.patches);
    }).catch(console.error);
  });
  return async () => { stop(); await pending; vm.free(); };
}
