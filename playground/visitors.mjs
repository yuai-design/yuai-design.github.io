// Approximate IP geolocation places the viewer on the globe; falls back cleanly offline.
const EMOJIS = [
  "🐢", "🦊", "🦉", "🦋", "🐙", "🐝", "🐬", "🦩",
  "🦚", "🦀", "🐳", "🦜", "🐞", "🐠", "🦭", "🐧",
  "🌞", "🌺", "🍍", "🥭", "🥥", "🌴", "🌈", "⭐",
];

const AMBIENT = [
  { id: "vancouver", lat: 49.28, lon: -123.12 },
  { id: "helsinki", lat: 60.17, lon: 24.94 },
  { id: "manila", lat: 14.60, lon: 120.98 },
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

let cachedMapLight = null;
let cachedMapDark = null;

function renderEarthMap(rings, dark) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, dark ? "#112b46" : "#2e7b90");
  grad.addColorStop(0.5, dark ? "#2b7788" : "#5bc4c7");
  grad.addColorStop(1, dark ? "#112b46" : "#2e7b90");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (Array.isArray(rings)) {
    ctx.fillStyle = dark ? "#7fbe9b" : "#cde8b6";
    ctx.beginPath();
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const x = ((ring[i] + 180) / 360) * w;
        const y = ((90 - ring[i + 1]) / 180) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let lon = -150; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * w;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * h;
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
  return canvas.toDataURL("image/png");
}

async function getEarthMap(dark) {
  if (dark && cachedMapDark) return cachedMapDark;
  if (!dark && cachedMapLight) return cachedMapLight;
  const { default: rings } = await import("./land.mjs?v=4f9d7245");
  const url = renderEarthMap(rings, dark);
  if (dark) cachedMapDark = url;
  else cachedMapLight = url;
  return url;
}

export function visitorGlobe(update) {
  const id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const ambientIds = new Set(AMBIENT.map(a => a.id));
  const used = new Set();
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  let globeMap = scheme.matches ? (cachedMapDark ?? "") : (cachedMapLight ?? "");
  function nextUnique(exclude) {
    const emoji = pickEmoji(used, exclude);
    used.add(emoji);
    return emoji;
  }
  const initialGeo = cachedGeo() ?? { lat: -10, lon: 169 };
  const people = new Map([
    ...AMBIENT.map(a => [a.id, { avatar: nextUnique(), lat: a.lat, lon: a.lon, self: false, waving: false }]),
    [id, { avatar: nextUnique(), lat: initialGeo.lat, lon: initialGeo.lon, self: true, waving: false }],
  ]);
  const positions = [[-34, 151], [-23, -46], [1, 37], [35, -95], [40, 75]];
  const peers = new Map();
  const channels = new Set();
  const lifetime = new AbortController();
  const timers = new Set();
  const waveTimers = new Map();

  function later(fn, delay) {
    const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay);
    timers.add(timer);
    return timer;
  }

  function scene() {
    return {
      map: globeMap,
      visitors: [...people].map(([key, person]) => ({ id: key, ...person })),
    };
  }

  function triggerWave(key) {
    const person = people.get(key);
    if (!person) return;
    const prev = waveTimers.get(key);
    if (prev) { clearTimeout(prev); timers.delete(prev); }
    person.waving = true;
    update(scene());
    const timer = later(() => {
      waveTimers.delete(key);
      const current = people.get(key);
      if (current) {
        current.waving = false;
        update(scene());
      }
    }, 1500);
    waveTimers.set(key, timer);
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
    if (lifetime.signal.aborted || typeof key !== "string" || key === id || ambientIds.has(key) ||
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
      people.set(key, { avatar: validAvatar ?? pickEmoji(taken), lat, lon, self: false, waving: false });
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
    if (packet.type === "wave") triggerWave(key);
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
  function refreshMap() {
    getEarthMap(scheme.matches).then(url => {
      if (signal.aborted || globeMap === url) return;
      globeMap = url;
      update(scene());
    }).catch(() => {});
  }
  refreshMap();
  scheme.addEventListener("change", refreshMap, { signal });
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

  // Ambient visitors randomly wave and occasionally come and go.
  function scheduleRandomWave() {
    later(() => {
      if (signal.aborted) return;
      if (!document.hidden) {
        const present = AMBIENT.filter(a => people.has(a.id));
        if (present.length) {
          const who = present[Math.floor(Math.random() * present.length)];
          triggerWave(who.id);
        }
      }
      scheduleRandomWave();
    }, 4500 + Math.random() * 6500);
  }
  scheduleRandomWave();

  function schedulePresenceDrift() {
    later(() => {
      if (signal.aborted) return;
      if (!document.hidden) {
        const absent = AMBIENT.filter(a => !people.has(a.id));
        const present = AMBIENT.filter(a => people.has(a.id));
        if (absent.length && (present.length <= 1 || Math.random() < 0.65)) {
          const who = absent[Math.floor(Math.random() * absent.length)];
          const taken = new Set([...people.values()].map(p => p.avatar));
          people.set(who.id, { avatar: pickEmoji(taken), lat: who.lat, lon: who.lon, self: false, waving: false });
          update(scene());
          later(() => { if (!signal.aborted && people.has(who.id)) triggerWave(who.id); }, 600);
        } else if (present.length > 2) {
          const who = present[Math.floor(Math.random() * present.length)];
          people.delete(who.id);
          update(scene());
        }
      }
      schedulePresenceDrift();
    }, 18000 + Math.random() * 16000);
  }
  schedulePresenceDrift();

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
      triggerWave(id);
      send("wave");
    },
    close() {
      lifetime.abort();
      send("bye");
      local?.close();
      for (const channel of channels) channel.close();
      for (const timer of timers) clearTimeout(timer);
      clearInterval(beat);
    },
  };
}
