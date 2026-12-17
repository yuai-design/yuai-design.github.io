import * as THREE from "./vendor/three.module.min.js?v=55a51b90";
import { mountThreeScene } from "./three-pack.mjs?v=6164d6cf";
import { applyPatches, bindEvents } from "../dom.mjs?v=e4e1145a";
import { visitorGlobe } from "./visitors.mjs?v=f4d37b00";

const profiles = {
  web: { form: "desktop", width: 1280, capabilities: ["hover", "pointer", "rich_layout"] },
  ios: { form: "mobile", width: 393, capabilities: ["touch", "safe_area", "rich_layout"] },
  tui: { form: "terminal", width: 80, capabilities: ["keyboard"] },
};

function createMockSources() {
  const tasks = [
    { id: "1", title: "Catch the sunrise", priority: "normal", done: true },
    { id: "2", title: "Pack a picnic", priority: "high", done: false },
    { id: "3", title: "Find the tide pools", priority: "normal", done: false },
  ];
  let nextId = 4;
  const notes = [
    { id: "1", face: "🌺", text: "Mahalo for watering my plants!" },
    { id: "2", face: "🌊", text: "Saved you a seat by the sea." },
    { id: "3", face: "☀️", text: "You made my morning, Kai." },
  ];
  const subscriptions = new Map();
  let noteCount = notes.length;
  let globe, publishNote;
  return {
    demand(d, push) {
      subscriptions.get(d.demand_id)?.();
      subscriptions.delete(d.demand_id);
      if (d.op === "unsubscribe") return;
      const stop = fn => subscriptions.set(d.demand_id, fn);
      switch (d.source + "." + d.query) {
        case "Tasks.list":
          push({ items: tasks, active: tasks.filter(t => !t.done).length });
          break;
        case "Clock.seconds": {
          const tick = () => push(Math.floor(Date.now() / 1000));
          tick();
          const timer = setInterval(tick, 1000);
          stop(() => clearInterval(timer));
          break;
        }
        case "VisitorGlobe.visitors":
          globe = visitorGlobe(push);
          push(globe.scene());
          stop(globe.close);
          break;
        case "Community.welcome":
          push(noteCount + " notes shared");
          break;
        case "Community.notes":
          publishNote = push;
          for (const note of notes.slice(-5)) push(note);
          stop(() => { publishNote = null; });
          break;
        default:
          push({ source: d.source, query: d.query, args: d.args });
      }
    },
    command({ source, command, args = {} }) {
      const index = tasks.findIndex(t => t.id === args.id);
      switch (source + "." + command) {
        case "Tasks.add":
          if (args.title) tasks.push({ id: String(nextId++), title: args.title, priority: args.priority || "normal", done: false });
          break;
        case "Tasks.toggle":
          if (index >= 0) tasks[index].done = !tasks[index].done;
          break;
        case "Tasks.rename":
          if (index >= 0 && args.title) tasks[index].title = args.title;
          break;
        case "Tasks.remove":
          if (index >= 0) tasks.splice(index, 1);
          break;
        case "Tasks.move": {
          if (index < 0 || Math.abs(args.step) !== 1) break;
          let dest = index + args.step;
          while (args.filtered && tasks[dest] && tasks[dest].done !== tasks[index].done) dest += args.step;
          if (tasks[dest]) [tasks[index], tasks[dest]] = [tasks[dest], tasks[index]];
          break;
        }
        case "VisitorGlobe.wave": globe?.wave(); break;
        case "VisitorGlobe.nextEmoji": globe?.nextEmoji(); break;
        case "Community.post": {
          if (!args.text) break;
          const note = { ...args, id: String(nextId++) };
          noteCount++;
          notes.push(note);
          if (notes.length > 5) notes.shift();
          publishNote?.(note);
          break;
        }
      }
    },
    close() { for (const stop of subscriptions.values()) stop(); },
  };
}

// Both surfaces use the same VM loop. Queue synchronous stream replies behind
// the command that produced them so DOM patches follow VM dispatch order.
export function mountDemo(vm, root, port = "web") {
  const sources = createMockSources();
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  const queue = [];
  let busy = false, mounted = false;
  let threeScene;
  const loadLand = () => import("./land.mjs?v=4f9d7245").then(m => m.default);
  function syncThree() {
    const element = root.querySelector("scene");
    if (threeScene?.element !== element) {
      threeScene?.destroy();
      threeScene = element ? mountThreeScene(element, { THREE, loadLand }) : null;
    }
    threeScene?.sync();
  }
  function send(event) {
    queue.push(event);
    if (busy) return;
    busy = true;
    try {
      for (let i = 0; i < 100 && queue.length; i++) {
        const input = queue.shift();
        const out = input.type ? JSON.parse(vm.dispatch(JSON.stringify(input))) : input;
        if (mounted) applyPatches(root, out.patches || []);
        for (const d of out.demands || []) {
          sources.demand(d, value => send({ type: "data_result", demand_id: d.demand_id, ok: true, value }));
        }
        for (const cmd of out.commands || []) {
          sources.command(cmd);
          send({ type: "command_result", command_id: cmd.command_id, ok: true, value: null });
        }
      }
      if (queue.length) throw Error("Too many source replies");
      if (mounted) syncThree();
    } finally { busy = false; }
  }
  function target(next) {
    port = next;
    mounted = false;
    send(JSON.parse(vm.set_target(JSON.stringify({
      port, ...profiles[port], scheme: scheme.matches ? "dark" : "light",
    }))));
    root.innerHTML = vm.render_html();
    root.dataset.port = port;
    mounted = true;
    syncThree();
  }
  const refresh = () => target(port);
  send(JSON.parse(vm.take_initial_output() || "{}"));
  refresh();
  const unbind = bindEvents(root, send);
  scheme.addEventListener("change", refresh);
  return {
    target,
    destroy() {
      threeScene?.destroy();
      unbind();
      scheme.removeEventListener("change", refresh);
      sources.close();
      vm.free();
    },
  };
}
