import init, { YuaiVm } from "./wasm/yuai.js";
import { hydrateFromHandoff } from "@yuai-design/target-web";

await init();
const root = document.querySelector("[data-yuai-root]");
const mount = await hydrateFromHandoff(root, null, {
  restoreVm: (bundle, snapshot) => YuaiVm.restore(bundle, snapshot),
});
// Call mount.destroy() when leaving the page.
