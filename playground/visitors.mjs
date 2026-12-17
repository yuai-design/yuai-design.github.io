// Approximate IP geolocation places the viewer on the globe; falls back cleanly offline.
const EMOJIS = [
  "🐢", "🦊", "🦉", "🦋", "🐙", "🐝", "🐬", "🦩",
  "🦚", "🦀", "🐳", "🦜", "🐞", "🐠", "🦭", "🐧",
  "🌞", "🌺", "🍍", "🥭", "🥥", "🌴", "🌈", "⭐",
];

function pickEmoji(used, exclude) {
  const pool = EMOJIS.filter(e => !used.has(e) && e !== exclude);
  const source = pool.length ? pool : EMOJIS.filter(e => e !== exclude);
  return source[Math.floor(Math.random() * source.length)];
}

function validCoords(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function cachedGeo() {
  try {
    const raw = sessionStorage.getItem("yuai-visitor-geo-v1");
    if (!raw) return null;
    const { lat, lon } = JSON.parse(raw);
    return validCoords(lat, lon) ? { lat, lon } : null;
  } catch { return null; }
}

async function lookupGeo(signal) {
  const endpoints = [
    ["https://get.geojs.io/v1/ip/geo.json", d => [Number(d.latitude), Number(d.longitude)]],
    ["https://ipwho.is/", d => d.success !== false ? [Number(d.latitude), Number(d.longitude)] : [NaN, NaN]],
  ];
  for (const [url, parse] of endpoints) {
    try {
      const res = await fetch(url, { signal, mode: "cors" });
      if (!res.ok) continue;
      const [lat, lon] = parse(await res.json());
      if (validCoords(lat, lon)) {
        try { sessionStorage.setItem("yuai-visitor-geo-v1", JSON.stringify({ lat, lon })); } catch {}
        return { lat, lon };
      }
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
}

export function visitorGlobe(update) {
  const id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const guides = ["vancouver", "helsinki", "manila"];
  const used = new Set();
  function nextUnique(exclude) {
    const emoji = pickEmoji(used, exclude);
    used.add(emoji);
    return emoji;
  }
  const initialGeo = cachedGeo() ?? { lat: -10, lon: 169 };
  const people = new Map([
    ["vancouver", { avatar: nextUnique(), lat: 49.28, lon: -123.12, self: false }],
    ["helsinki", { avatar: nextUnique(), lat: 60.17, lon: 24.94, self: false }],
    ["manila", { avatar: nextUnique(), lat: 14.60, lon: 120.98, self: false }],
    [id, { avatar: nextUnique(), lat: initialGeo.lat, lon: initialGeo.lon, self: true }],
  ]);
  const positions = [[-34, 151], [-23, -46], [1, 37], [35, -95], [40, 75]];
  const peers = new Map();
  const channels = new Set();
  const lifetime = new AbortController();
  const timers = new Set();
  const resting = "Drag to spin · Click your emoji to change it";
  let greeting = resting;
  let toast, sender = "", recipient = "";
  function later(fn, delay) {
    const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay);
    timers.add(timer);
    return timer;
  }
  function scene() {
    return {
      greeting, sender, recipient,
      visitors: [...people].map(([key, person]) => ({ id: key, ...person })),
    };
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
    const self = people.get(id);
    const packet = { id, type, avatar: self?.avatar, lat: self?.lat, lon: self?.lon };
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
        key.length < 6 || key.length > 64 || !["hello", "here", "wave", "bye"].includes(packet.type)) return;
    if (packet.type === "bye") {
      peers.delete(key);
      if (people.delete(key)) update(scene());
      return;
    }
    const validAvatar = typeof packet.avatar === "string" && packet.avatar.length >= 1 && packet.avatar.length <= 8
      ? packet.avatar : null;
    const hasCoords = validCoords(Number(packet.lat), Number(packet.lon));
    const fresh = !peers.has(key);
    let changed = fresh;
    if (fresh) {
      const slot = positions.findIndex((_, i) => ![...peers.values()].some(p => p.slot === i));
      peers.set(key, { slot });
      const [fallbackLat, fallbackLon] = positions[slot] ?? [0, Math.random() * 360 - 180];
      const lat = hasCoords ? Number(packet.lat) : fallbackLat;
      const lon = hasCoords ? Number(packet.lon) : fallbackLon;
      const taken = new Set([...people.values()].map(p => p.avatar));
      people.set(key, { avatar: validAvatar ?? pickEmoji(taken), lat, lon, self: false });
    } else {
      const person = people.get(key);
      if (validAvatar && person.avatar !== validAvatar) {
        person.avatar = validAvatar;
        changed = true;
      }
      if (hasCoords && (person.lat !== Number(packet.lat) || person.lon !== Number(packet.lon))) {
        person.lat = Number(packet.lat);
        person.lon = Number(packet.lon);
        changed = true;
      }
    }
    peers.get(key).seen = Date.now();
    if (packet.type === "hello") send("here");
    if (packet.type === "wave") wave(key, id, people.get(key).avatar + " waves hello! 👋");
    else if (changed) update(scene());
  }
  try {
    local = new BroadcastChannel("yuai-visitor-globe-v1");
    local.onmessage = e => receive(e.data);
    send("hello");
  } catch { /* Sandboxed or offline. */ }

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
  if (!cachedGeo()) {
    lookupGeo(signal).then(geo => {
      if (!geo || signal.aborted) return;
      const self = people.get(id);
      if (!self) return;
      self.lat = geo.lat;
      self.lon = geo.lon;
      send("here");
      update(scene());
    });
  }
  const adapter = globalThis.yuaiVisitorRTC;
  if (adapter) Promise.resolve().then(() => adapter.connect({ id, signal, onChannel })).catch(() => {});
  const beat = setInterval(() => {
    send("here");
    for (const [peerId, peer] of peers) if (Date.now() - peer.seen > 45000) receive({ type: "bye", id: peerId });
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
    nextEmoji() {
      const self = people.get(id);
      if (!self) return;
      const taken = new Set([...people.values()].map(p => p.avatar));
      self.avatar = pickEmoji(taken, self.avatar);
      send("here");
      update(scene());
    },
    wave() {
      const from = guides[next++ % guides.length];
      wave(id, from, "You sent a wave! 👋");
      send("wave");
      later(() => wave(from, id, people.get(from).avatar + " waves back! 👋"), 1650);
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
