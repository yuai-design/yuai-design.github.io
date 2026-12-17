// No location or account data. A page gets a fresh identity for this visit.
export function visitorGlobe(update) {
  const id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const people = new Map([
    ["kai", { name: "Kai", city: "Honolulu", avatar: "🏄", spot: "east" }],
    ["moana", { name: "Moana", city: "Auckland", avatar: "🌺", spot: "south" }],
    ["sora", { name: "Sora", city: "Tokyo", avatar: "🧋", spot: "west" }],
    [id, { name: "You", city: "", avatar: "🌞", spot: "you" }],
  ]);
  const guests = ["Pineapple", "Mango", "Coconut", "Papaya", "Guava"];
  const avatars = ["🍍", "🥭", "🥥", "🍊", "🍈"];
  const peers = new Map();
  const channels = new Set();
  const lifetime = new AbortController();
  const timers = new Set();
  const resting = "Three simulated friends wave back.";
  let greeting = resting;
  let toast;
  function later(fn, delay) {
    const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay);
    timers.add(timer);
    return timer;
  }
  function scene() {
    return { greeting, people: [...people].map(([key, person]) => ({
      id: key, ...person, waving: Boolean(person.waving),
    })) };
  }
  function wave(key, message) {
    const person = people.get(key);
    if (!person) return;
    person.waving = true;
    greeting = message;
    update(scene());
    clearTimeout(toast);
    timers.delete(toast);
    toast = later(() => { greeting = resting; update(scene()); }, 4200);
    later(() => { person.waving = false; update(scene()); }, 1400);
  }
  let local;
  function send(type) {
    const packet = { id, type };
    local?.postMessage(packet);
    for (const channel of channels) {
      try {
        if (channel.readyState === "open") channel.send(JSON.stringify(packet));
      } catch { channels.delete(channel); }
    }
  }
  function receive(packet) {
    const key = packet?.id;
    if (lifetime.signal.aborted || typeof key !== "string" || key === id ||
        key.length < 6 || key.length > 64 || !["hello","here","wave","bye"].includes(packet.type)) return;
    if (packet.type === "bye") {
      peers.delete(key);
      if (people.delete(key)) update(scene());
      return;
    }
    const fresh = !peers.has(key);
    if (fresh) {
      const slot = guests.findIndex((_, i) => ![...peers.values()].some(p => p.slot === i));

      peers.set(key, { slot });
      people.set(key, { name: guests[slot] ?? "Friend", avatar: avatars[slot] ?? "🌴", city: "", spot: slot < 0 ? "group" : "peer" + slot });
    }
    peers.get(key).seen = Date.now();
    if (packet.type === "hello") send("here");
    if (packet.type === "wave") wave(key, people.get(key).name + " waves hello! 👋");
    else if (fresh) update(scene());
  }
  try {
    local = new BroadcastChannel("yuai-visitor-globe-v1");
    local.onmessage = e => receive(e.data);
    send("hello");
  } catch { /* Sandboxed or offline. Keep the island guides. */ }

  // Optional signaling adapter provides negotiated RTCDataChannels. Only the
  // anonymous presence packet is shared, never source text or other demos.
  function onChannel(channel) {
    if (lifetime.signal.aborted) return channel.close();
    channels.add(channel);
    channel.onopen = () => send("hello");
    channel.onclose = () => channels.delete(channel);
    channel.onmessage = e => {
      if (typeof e.data !== "string" || e.data.length > 256) return;
      try { receive(JSON.parse(e.data)); } catch { /* Ignore malformed packets. */ }
    };
    if (channel.readyState === "open") send("hello");
  }
  const signal = lifetime.signal;
  const adapter = globalThis.yuaiVisitorRTC;
  if (adapter) Promise.resolve().then(() => adapter.connect({ id, signal, onChannel })).catch(() => {});
  const beat = setInterval(() => {
    send("here");
    for (const [id, peer] of peers) if (Date.now() - peer.seen > 45000) receive({ type: "bye", id });
  }, 12000);
  let next = 0;
  const guides = ["kai", "moana", "sora"];
  const waves = setInterval(() => {
    if (document.hidden || greeting !== resting) return;
    const from = guides[next++ % guides.length];
    wave(from, people.get(from).name + " waves to " + people.get(guides[next % guides.length]).name + " 👋");
  }, 24000);
  window.addEventListener("pagehide", () => send("bye"), { signal });
  window.addEventListener("pageshow", () => send("hello"), { signal });
  return {
    scene,
    wave() {
      wave(id, "You sent a wave across the Pacific! 👋");
      send("wave");
      const from = guides[next++ % guides.length];
      later(() => wave(from, people.get(from).name + " waves back from " + people.get(from).city + "!"), 1650);
    },
    close() {
      lifetime.abort();
      send("bye");
      local?.close();
      for (const channel of channels) channel.close();
      for (const timer of timers) clearTimeout(timer);
      clearInterval(beat);
      clearInterval(waves);
    },
  };
}
