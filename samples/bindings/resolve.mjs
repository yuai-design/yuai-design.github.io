// SharedTask only. A stream host also needs a subscription registry.
export async function resolveStep(vm, first) {
  const queue = [first], patches = [];
  for (let i = 0; i < queue.length; i++) {
    if (i >= 32) throw Error("Effect loop did not settle");
    const batch = queue[i];
    patches.push(...batch.patches);
    if (batch.listeners.length || batch.routes.length) {
      throw Error("This task adapter has no listener or route handler");
    }
    for (const op of [...batch.commands, ...batch.demands]) {
      if (op.op === "unsubscribe") continue;
      const write = op.command_id !== undefined;
      const reply = write
        ? { type: "command_result", command_id: op.command_id }
        : { type: "data_result", demand_id: op.demand_id, seq: op.seq };
      try {
        if (op.source !== "Tasks") throw Error("Unknown source");
        if (write ? op.command !== "toggle" : op.query !== "current")
          throw Error("Unknown operation");
        reply.value = write ? await toggle(op.args.id) : await current();
        reply.ok = true;
      } catch (error) {
        reply.ok = false;
        reply.value = String(error);
      }
      queue.push(JSON.parse(vm.dispatch(JSON.stringify(reply))));
    }
  }
  return { patches };
}

const task = { id: "7", title: "Pack the maps", done: false };
function current() { return { ...task }; }
function toggle(id) {
  if (id !== task.id) throw Error("Unknown task");
  task.done = !task.done;
  return current();
}
