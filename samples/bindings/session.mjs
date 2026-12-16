import { YuaiVm } from "@yuai-design/source-ts";

export function session(bytes, host) {
  const vm = new YuaiVm(bytes, JSON.stringify({ path: "/tasks" }));
  let revision = 0;
  async function resolve(json) {
    const { patches, routes } = await host.resolveStep(vm, JSON.parse(json));
    return { revision: ++revision, patches, routes };
  }
  return {
    start: () => resolve(vm.take_initial_output()),
    input: (event) => resolve(vm.dispatch(JSON.stringify(event))),
    checkpoint: () => vm.snapshot(),
    close: () => vm.free(),
  };
}
