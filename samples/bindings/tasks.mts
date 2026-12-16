import { readFileSync } from "node:fs";
import { createHost } from "@yuai-design/source-ts";

const bytes = readFileSync("SharedTask.ybc");
type TaskData = { id: string; title: string; done: boolean };
const task: TaskData = { id: "7", title: "Pack the maps", done: false };
export const host = createHost(bytes, {
  Tasks: {
    queries: { current: () => ({ ...task }) },
    commands: {
      toggle({ id }) {
        if (id !== task.id) throw Error("Unknown task");
        task.done = !task.done;
        return { ...task };
      },
    },
  },
});

const first = await host.ssr({ path: "/tasks" });
const button = first.html.match(/<button[^>]*data-y="(\d+)"/);
if (!button) throw Error("No task button");
const buttonId = Number(button[1]);
const next = await host.handleEvent(first.snapshot, {
  type: "user_event", node_id: buttonId, event: "click",
});
console.log(first.html.includes("Finish"), next.html.includes("Reopen"));
