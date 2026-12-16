import { applyPatches, bindEvents } from "@yuai-design/target-web";

export function mount(root, channel) {
  let revision = 0;
  const off = channel.receive(batch => {
    if (batch.revision !== revision + 1) {
      channel.reconnect();
      return;
    }
    applyPatches(root, batch.patches);
    revision = batch.revision;
    for (const route of batch.routes) channel.navigate(route);
  });
  const unbind = bindEvents(root, event => channel.send(event));
  channel.start();
  return () => { unbind(); off(); channel.close(); };
}
