// No location or account data. A page gets a fresh identity for this visit.
export function visitorGlobe(update) {
  const id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const guides = ["stephen", "manil", "charmaine"];
  const people = new Map([
    [id, { name: "You", city: "", avatar: "🌞", lat: -10, lon: 169 }],
  ]);
  const guests = ["Pineapple", "Mango", "Coconut", "Papaya", "Guava"];
  const avatars = ["🍍", "🥭", "🥥", "🍊", "🍈"];
  const positions = [[-34, 151], [-23, -46], [1, 37], [35, -95], [40, 75]];
  const peers = new Map();
  const channels = new Set();
  const lifetime = new AbortController();
  const timers = new Set();
  const resting = "Drag to spin · Tap a pin to visit";
  let greeting = resting;
  let toast, sender = "", recipient = "";
  function later(fn, delay) {
    const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay);
    timers.add(timer);
    return timer;
  }
  function scene() {
    return { greeting, sender, recipient,
      peers: [...people].map(([id, person]) => ({ id, ...person })) };
  }
  function wave(from, to, message) {
    sender = from;
    recipient = to;
    greeting = message;
    update(scene());
    clearTimeout(toast);
    timers.delete(toast);
    toast = later(() => {
      greeting = resting;
      sender = recipient = "";
      update(scene());
    }, 3800);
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
    if (lifetime.signal.aborted || typeof key !== "string" || key === id || guides.includes(key) ||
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
      const [lat, lon] = positions[slot] ?? [0, Math.random() * 360 - 180];
      people.set(key, { name: guests[slot] ?? "Friend", avatar: avatars[slot] ?? "🌴", city: "", lat, lon });
    }
    peers.get(key).seen = Date.now();
    if (packet.type === "hello") send("here");
    if (packet.type === "wave") wave(key, id, people.get(key).name + " waves hello! 👋");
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

  const waves = setInterval(() => {
    if (document.hidden || greeting !== resting) return;
    const from = guides[next++ % guides.length];
    wave(from, guides[next % guides.length], "A wave around the world 👋");
  }, 24000);
  window.addEventListener("pagehide", () => send("bye"), { signal });
  window.addEventListener("pageshow", () => send("hello"), { signal });
  return {
    scene,
    wave() {
      const from = guides[next++ % guides.length];
      wave(id, from, "You sent a wave! 👋");
      send("wave");
      later(() => wave(from, id, "Aloha back! 👋"), 1650);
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
