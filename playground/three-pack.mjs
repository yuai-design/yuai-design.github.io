// @yuai-design/pack-threejs — Declarative Three.js WebGL scene pack for Yuai.

const { sin, cos, PI, atan2, hypot, exp, abs } = Math;
const RAD = PI / 180;
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));
const wrap = (a) => atan2(sin(a), cos(a));

/** Convert (lat, lon) in degrees to a 3D point on a sphere of given radius (Three.js Y-up). */
export function latLonToVec3(latDeg, lonDeg, radius = 1) {
  const lat = latDeg * RAD;
  const lon = lonDeg * RAD;
  return [
    radius * cos(lat) * sin(lon),
    radius * sin(lat),
    radius * cos(lat) * cos(lon),
  ];
}

/** Read a typed prop from a Yuai DOM element (`__yuaiProps` or attribute fallback). */
function readProp(el, name, fallback) {
  const props = el.__yuaiProps;
  if (props && name in props && props[name] !== undefined && props[name] !== null) {
    return props[name];
  }
  const attr = el.getAttribute(name) ?? el.getAttribute(name.toLowerCase());
  if (attr === null) return fallback;
  if (typeof fallback === "boolean") return attr !== "false" && attr !== "0";
  if (typeof fallback === "number") {
    const n = Number(attr);
    return Number.isFinite(n) ? n : fallback;
  }
  return attr;
}

/** Bake an equirectangular CanvasTexture with ocean gradient, Natural Earth land polygons, and optional graticule. */
function bakeEarthTexture(THREE, { ocean, oceanDeep, land, graticule, landRings }) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, oceanDeep);
  grad.addColorStop(0.5, ocean);
  grad.addColorStop(1, oceanDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (Array.isArray(landRings) && landRings.length > 0) {
    ctx.fillStyle = land;
    ctx.beginPath();
    for (const ring of landRings) {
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

  if (graticule) {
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
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Group projected anchors so back-hemisphere anchors cluster neatly along the sphere rim. */
export function clusterRimAnchors(items, angleThreshold = 0.62) {
  const groups = [];
  for (const item of items) {
    const group =
      item.back &&
      item.rimCluster &&
      groups.find((g) => g.back && abs(wrap(g.angle - item.angle)) < angleThreshold);
    if (group) {
      group.members.push(item);
    } else {
      groups.push({ ...item, members: [item] });
    }
  }
  return groups;
}

/**
 * Mount a live Three.js WebGL scene onto a Yuai `<Scene>` DOM element.
 * Declarative `<AmbientLight>`, `<DirectionalLight>`, `<Sphere>`, `<BoxMesh>`,
 * and `<Anchor>` children are reconciled on every `sync()` call.
 */
export function mountThreeScene(element, { THREE, landRings = null, loadLand = null } = {}) {
  if (!THREE) throw new Error("mountThreeScene requires { THREE }");

  const overlay = document.createElement("canvas");
  overlay.className = "yuai-three-overlay";
  overlay.setAttribute("aria-hidden", "true");

  let renderer = null;
  let glCanvas = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    glCanvas = renderer.domElement;
    glCanvas.className = "yuai-three-webgl";
    glCanvas.setAttribute("aria-hidden", "true");
    element.prepend(glCanvas, overlay);
  } catch {
    element.prepend(overlay);
  }

  const ctx = overlay.getContext("2d");
  const scene = new THREE.Scene();
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const camera = new THREE.PerspectiveCamera(38, 1.32, 0.1, 100);
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
  const events = new AbortController();

  let orbitEnabled = true;
  let autoRotate = 0.12;
  let distance = 2.95;
  let yaw = PI;
  let pitch = 18 * RAD;
  let vx = 0;
  let vy = 0;
  let drag = null;
  let focus = null;
  let moved = false;
  let userMoved = false;
  let selfCoords = "";
  let anchors = [];
  let sphereRadius = 1.0;
  let loadedLand = landRings;
  let sceneKey = "";
  let frame = 0;
  let previous = 0;
  let idle = 0;
  let dirty = true;
  let visible = true;
  let w = 0;
  let h = 0;
  let projectedRadius = 100;

  if (!loadedLand && typeof loadLand === "function") {
    Promise.resolve(loadLand())
      .then((rings) => {
        if (events.signal.aborted) return;
        loadedLand = rings;
        sceneKey = "";
        sync();
      })
      .catch(() => {});
  }

  function clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children.pop();
      child.geometry?.dispose?.();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          m.map?.dispose?.();
          m.dispose?.();
        }
      }
    }
  }

  function rebuildSceneObjects() {
    orbitEnabled = readProp(element, "orbit", true);
    autoRotate = readProp(element, "autoRotate", 0.12);
    distance = readProp(element, "distance", 2.95);
    const fov = readProp(element, "fov", 38);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    const descriptors = [];
    for (const child of element.children) {
      const tag = child.tagName.toLowerCase();
      if (tag === "ambientlight") {
        descriptors.push({
          tag,
          color: readProp(child, "color", "#ffffff"),
          intensity: readProp(child, "intensity", 0.8),
        });
      } else if (tag === "directionallight") {
        descriptors.push({
          tag,
          color: readProp(child, "color", "#fff6e0"),
          intensity: readProp(child, "intensity", 1.35),
          x: readProp(child, "x", 3),
          y: readProp(child, "y", 2),
          z: readProp(child, "z", 4),
        });
      } else if (tag === "sphere") {
        descriptors.push({
          tag,
          radius: readProp(child, "radius", 1.0),
          ocean: readProp(child, "ocean", "#398ea1"),
          oceanDeep: readProp(child, "oceanDeep", "#143554"),
          land: readProp(child, "land", "#9fd8aa"),
          graticule: readProp(child, "graticule", true),
          atmosphere: readProp(child, "atmosphere", "#9ce9ea"),
        });
      } else if (tag === "boxmesh") {
        descriptors.push({
          tag,
          width: readProp(child, "width", 1),
          height: readProp(child, "height", 1),
          depth: readProp(child, "depth", 1),
          color: readProp(child, "color", "#e2725b"),
          x: readProp(child, "x", 0),
          y: readProp(child, "y", 0),
          z: readProp(child, "z", 0),
        });
      }
    }

    const nextKey = JSON.stringify({ descriptors, hasLand: Boolean(loadedLand) });
    if (nextKey === sceneKey) return;
    sceneKey = nextKey;

    clearGroup(rootGroup);
    sphereRadius = 1.0;

    for (const d of descriptors) {
      if (d.tag === "ambientlight") {
        rootGroup.add(new THREE.AmbientLight(d.color, d.intensity));
      } else if (d.tag === "directionallight") {
        const light = new THREE.DirectionalLight(d.color, d.intensity);
        light.position.set(d.x, d.y, d.z);
        rootGroup.add(light);
      } else if (d.tag === "sphere") {
        sphereRadius = d.radius;
        const geo = new THREE.SphereGeometry(d.radius, 64, 48);
        const tex = bakeEarthTexture(THREE, { ...d, landRings: loadedLand });
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.72,
          metalness: 0.06,
        });
        const mesh = new THREE.Mesh(geo, mat);
        // Align equirectangular prime meridian (lon=0) with +Z (matching latLonToVec3).
        mesh.rotation.y = -PI / 2;
        rootGroup.add(mesh);

        if (d.atmosphere) {
          const haloGeo = new THREE.SphereGeometry(d.radius * 1.035, 48, 32);
          const haloMat = new THREE.MeshBasicMaterial({
            color: d.atmosphere,
            transparent: true,
            opacity: 0.14,
            side: THREE.BackSide,
          });
          rootGroup.add(new THREE.Mesh(haloGeo, haloMat));
        }
      } else if (d.tag === "boxmesh") {
        const geo = new THREE.BoxGeometry(d.width, d.height, d.depth);
        const mat = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.5, metalness: 0.1 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(d.x, d.y, d.z);
        rootGroup.add(mesh);
      }
    }
  }

  function sync() {
    rebuildSceneObjects();
    anchors = Array.from(element.querySelectorAll("anchor"), (anchorEl) => {
      const lat = readProp(anchorEl, "lat", 0);
      const lon = readProp(anchorEl, "lon", 0);
      const r = readProp(anchorEl, "radius", sphereRadius * 1.01);
      const self = readProp(anchorEl, "self", false);
      const rimCluster = readProp(anchorEl, "rimCluster", true);
      const button = anchorEl.querySelector("button") ?? anchorEl.firstElementChild ?? anchorEl;
      const [x, y, z] = latLonToVec3(lat, lon, r);
      return {
        anchorEl,
        button,
        lat,
        lon,
        self,
        rimCluster,
        vec: new THREE.Vector3(x, y, z),
        emoji: button.textContent.trim(),
      };
    });

    const selfAnchor = anchors.find((a) => a.self);
    if (selfAnchor) {
      const coords = `${selfAnchor.lat},${selfAnchor.lon}`;
      if (coords !== selfCoords) {
        selfCoords = coords;
        if (!userMoved) {
          focus = { lon: selfAnchor.lon * RAD, lat: selfAnchor.lat * RAD };
          idle = performance.now() + 4200;
        }
      }
    }
    dirty = true;
  }

  function circle(x, y, r, color, fill = true) {
    if (!ctx) return;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * PI);
    if (fill) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }

  function layoutAnchors() {
    if (!ctx) return;
    const camDir = camera.position.clone().normalize();
    const projected = anchors.map((a) => {
      const p = a.vec.clone().project(camera);
      const sx = p.x * (w / 2);
      const sy = -p.y * (h / 2);
      const back = a.vec.dot(camDir) < 0;
      const angle = atan2(sy, sx);
      return { ...a, x: sx, y: sy, back, angle };
    });

    const groups = clusterRimAnchors(projected);
    for (const g of groups) {
      for (let i = 0; i < g.members.length; i++) {
        g.members[i].button.hidden = i > 0;
      }
    }

    const placed = [];
    for (const g of groups.sort((a, b) => Number(b.back) - Number(a.back))) {
      const { button, x, y, angle, back, members } = g;
      const label =
        !back && members.length === 1 && members[0].self
          ? "Change your emoji"
          : "Rotate to " + members.map((m) => m.emoji).join(" ");
      if (button.title !== label) {
        button.title = label;
        button.setAttribute("aria-label", label);
      }
      const attrs = {
        side: back ? "back" : "front",
        extra: members.length > 1 ? "+" + (members.length - 1) : "",
        rimWaving: String(members.length > 1 && members.some((m) => m.button.dataset.waving === "true")),
      };
      for (const [k, v] of Object.entries(attrs)) {
        if (button.dataset[k] !== v) button.dataset[k] = v;
      }

      const bw = button.offsetWidth || 34;
      const bh = button.offsetHeight || 34;
      const anchorX = back ? projectedRadius * cos(angle) : x;
      const anchorY = back ? projectedRadius * sin(angle) : y;
      let left = anchorX;
      let top = anchorY;
      for (let n = 0; n < 28; n++) {
        const shift = Math.ceil(n / 2) * (n % 2 ? 1 : -1);
        left = clamp(back ? projectedRadius * cos(angle + 0.16 * shift) : x, (w - bw) / 2);
        top = clamp(back ? projectedRadius * sin(angle + 0.16 * shift) : y - 24 + shift * 34, (h - bh) / 2);
        if (
          !placed.some(
            (b) => abs(b.left - left) < (b.width + bw) / 2 + 3 && abs(b.top - top) < (b.height + bh) / 2 + 3
          )
        ) {
          break;
        }
      }
      placed.push({ left, top, width: bw, height: bh });
      button.style.left = w / 2 + left + "px";
      button.style.top = h / 2 + top + "px";

      ctx.beginPath();
      ctx.moveTo(left, top);
      ctx.lineTo(anchorX, anchorY);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#fff7d5";
      ctx.stroke();
      circle(anchorX, anchorY, 3.2, "#ffae78");
      circle(anchorX, anchorY, 3.2, "#fff7d5", false);
    }
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - previous) / 1000);
    if (
      !visible ||
      (!dirty && !focus && (drag || still.matches || (now < idle && !vx && !vy) || dt < 0.016))
    ) {
      return;
    }
    previous = now;
    dirty = false;

    if (focus) {
      const k = still.matches ? 1 : 1 - exp(-8 * dt);
      yaw += wrap(focus.lon - yaw) * k;
      pitch += (focus.lat - pitch) * k;
      if (abs(wrap(focus.lon - yaw)) + abs(focus.lat - pitch) < 0.001) focus = null;
    } else if (!drag && !still.matches) {
      const spin = now > idle ? autoRotate : 0;
      yaw += (vx + spin) * dt;
      pitch = clamp(pitch + vy * dt, (PI / 2) * 0.92);
      vx *= exp(-4 * dt);
      vy *= exp(-4 * dt);
      if (hypot(vx, vy) < 0.01) vx = vy = 0;
    }

    w = element.clientWidth;
    h = element.clientHeight;
    if (!w || !h) return;

    const scale = Math.min(globalThis.devicePixelRatio || 1, 2);
    if (renderer) {
      const targetW = Math.round(w);
      const targetH = Math.round(h);
      if (glCanvas.width !== Math.round(targetW * scale) || glCanvas.height !== Math.round(targetH * scale)) {
        renderer.setPixelRatio(scale);
        renderer.setSize(targetW, targetH, false);
      }
    }
    if (overlay.width !== Math.round(w * scale) || overlay.height !== Math.round(h * scale)) {
      overlay.width = Math.round(w * scale);
      overlay.height = Math.round(h * scale);
    }

    camera.aspect = w / h;
    camera.position.set(
      distance * cos(pitch) * sin(yaw),
      distance * sin(pitch),
      distance * cos(pitch) * cos(yaw)
    );
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // Compute exact projected sphere rim radius in screen pixels.
    const halfFov = (camera.fov * RAD) / 2;
    const sinAlpha = clamp(sphereRadius / distance, 0.98);
    const tanAlpha = sinAlpha / Math.sqrt(1 - sinAlpha * sinAlpha);
    projectedRadius = (h / 2) * (tanAlpha / Math.tan(halfFov));

    if (renderer) renderer.render(scene, camera);
    if (ctx) {
      ctx.setTransform(scale, 0, 0, scale, (scale * w) / 2, (scale * h) / 2);
      ctx.clearRect(-w / 2, -h / 2, w, h);
    }
    layoutAnchors();
  }

  const listen = (type, fn) => element.addEventListener(type, fn, { signal: events.signal });
  listen("pointerdown", (e) => {
    if (!orbitEnabled || !e.isPrimary || e.button !== 0) return;
    e.target.setPointerCapture?.(e.pointerId);
    drag = e;
    moved = false;
    focus = null;
    vx = vy = 0;
  });
  listen("pointermove", (e) => {
    if (drag?.pointerId !== e.pointerId) return;
    const dx = drag.clientX - e.clientX;
    const dy = e.clientY - drag.clientY;
    if (!moved && hypot(dx, dy) < 4) return;
    moved = true;
    userMoved = true;
    const dt = Math.max(16, e.timeStamp - drag.timeStamp) / 1000;
    const denom = Math.max(projectedRadius, 60);
    yaw += dx / denom;
    pitch = clamp(pitch + dy / denom, (PI / 2) * 0.92);
    vx = clamp(dx / denom / dt, 5);
    vy = clamp(dy / denom / dt, 4);
    drag = e;
    dirty = true;
  });
  function release(e) {
    if (drag?.pointerId !== e.pointerId) return;
    if (e.timeStamp - drag.timeStamp > 100) vx = vy = 0;
    drag = null;
    idle = performance.now() + 3000;
  }
  listen("pointerup", release);
  listen("pointercancel", release);
  listen("click", (e) => {
    const anchorEl = e.target.closest("anchor");
    if (!anchorEl || (moved && e.detail)) return;
    const lat = readProp(anchorEl, "lat", 0);
    const lon = readProp(anchorEl, "lon", 0);
    focus = { lon: lon * RAD, lat: lat * RAD };
    vx = vy = 0;
    idle = performance.now() + 4200;
  });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    dirty = true;
  });
  observer.observe(element);
  const resize = new ResizeObserver(() => {
    dirty = true;
  });
  resize.observe(element);

  sync();
  frame = requestAnimationFrame(draw);

  return {
    element,
    sync,
    destroy() {
      events.abort();
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      clearGroup(rootGroup);
      renderer?.dispose?.();
      glCanvas?.remove();
      overlay.remove();
    },
  };
}
