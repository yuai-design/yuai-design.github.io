// Orthographic camera. Coordinates are unit vectors, with positive z toward the viewer.
const { sin, cos, PI, atan2, hypot, exp } = Math;
const rad = PI / 180;
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));
const vector = (lon, lat) => [cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)];
const wrap = a => atan2(sin(a), cos(a));
const grid = [];
for (let i = -180; i < 180; i += 30)
  grid.push(Array.from({ length: 91 }, (_, j) => vector(i * rad, (2*j-90) * rad)));
for (let i = -60; i <= 60; i += 30)
  grid.push(Array.from({ length: 181 }, (_, j) => vector(2*j * rad, i * rad)));

let land;
async function coastlines() {
  const { default: rings } = await import("./land.mjs?v=4f9d7245");
  land ??= rings.map(coords => {
    const points = [];
    for (let i = 0; i < coords.length; i += 2) points.push(vector(coords[i]*rad, coords[i+1]*rad));
    return points;
  });
}

function greatCircle(a, b) {
  const angle = Math.acos(clamp(a.reduce((sum, v, i) => sum + v*b[i], 0), 1));
  if (sin(angle) < 1e-6) return [];
  return Array.from({ length: 81 }, (_, i) => {
    const t = i/80, scale = (1 + .14*sin(PI*t)) / sin(angle);
    return a.map((v,j) => scale*(v*sin(angle*(1-t)) + b[j]*sin(angle*t)));
  });
}

export function mountGlobe(element) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  element.append(canvas);
  const ctx = canvas.getContext("2d");
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  let yaw = PI, pitch = 18*rad, vx = 0, vy = 0, drag, focus, moved, userMoved = false, selfCoords = "";
  let pins = [], route = [], waveStart = 0, waveKey = "";
  let frame, previous = 0, idle = 0, dirty = true, visible = false;
  let w, h, radius, project;
  coastlines().then(() => { dirty = true; }).catch(() => {}); // Grid remains usable offline.

  function sync() {
    pins = Array.from(element.querySelectorAll("[data-person]"), button => {
      const { person, lat, lon } = button.dataset;
      return { button, person, point: vector(Number(lon)*rad, Number(lat)*rad),
        emoji: button.textContent.trim() };
    });
    const selfPin = pins.find(p => p.button.dataset.self === "true");
    if (selfPin) {
      const coords = `${selfPin.button.dataset.lat},${selfPin.button.dataset.lon}`;
      if (coords !== selfCoords) {
        selfCoords = coords;
        if (!userMoved) {
          focus = { lon: Number(selfPin.button.dataset.lon)*rad, lat: Number(selfPin.button.dataset.lat)*rad };
          idle = performance.now() + 4200;
        }
      }
    }
    const { from, to } = element.dataset;
    const key = JSON.stringify([from,to]);
    if (key !== waveKey) {
      waveKey = key;
      const a = pins.find(p => p.person === from), b = pins.find(p => p.person === to);
      route = a && b ? greatCircle(a.point, b.point) : [];
      waveStart = performance.now();
    }
    dirty = true;
  }

  function circle(x, y, r, color, fill = true) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2*PI);
    if (fill) { ctx.fillStyle = color; ctx.fill(); }
    else { ctx.strokeStyle = color; ctx.stroke(); }
  }

  function sphere() {
    const r = radius;
    const water = ctx.createRadialGradient(-r*.42,-r*.5,0,0,0,r);
    water.addColorStop(0, dark ? "#378e98" : "#91ded8");
    water.addColorStop(1, dark ? "#143554" : "#398ea1");
    circle(0,0,r,water);
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    for (const ring of land ?? []) {
      // Clip each small polygon at the horizon before dropping the depth axis.
      let started = false;
      function vertex(x,y) {
        if (started) ctx.lineTo(x,y);
        else ctx.moveTo(x,y);
        started = true;
      }
      let [u,v,d] = project(ring.at(-1));
      for (const p of ring) {
        const [x,y,z] = project(p);
        if ((d < 0) !== (z < 0)) {
          const t = d/(d-z);
          vertex(u+(x-u)*t, v+(y-v)*t);
        }
        if (z >= 0) vertex(x,y);
        u=x; v=y; d=z;
      }
      if (started) ctx.closePath();
    }
    ctx.fillStyle = dark ? "#84c4a1" : "#d1eaba";
    ctx.fill();
    ctx.beginPath();
    for (const line of grid) {
      let pen = false;
      for (const p of line) {
        const [x,y,z] = project(p);
        if (z >= 0) pen ? ctx.lineTo(x,y) : ctx.moveTo(x,y);
        pen = z >= 0;
      }
    }
    ctx.strokeStyle = "#ffffff36";
    ctx.lineWidth = .7;
    ctx.stroke();
    const shade = ctx.createRadialGradient(-r*.35,-r*.44,0,-r*.12,-r*.1,r*1.15);
    shade.addColorStop(0,"#ffffff42");
    shade.addColorStop(.56,"#ffffff00");
    shade.addColorStop(1,"#00264196");
    circle(0,0,r,shade);
    ctx.restore();
    circle(0,0,r,"#9ce9eab0",false);
  }

  function wave(t) {
    if (!route.length || t >= 1 || still.matches) return;
    const end = Math.min(80, Math.floor(104*t));
    let pen = false;
    ctx.beginPath();
    for (let i = Math.max(0,end-60); i <= end; i++) {
      const [x,y,z] = project(route[i]);
      const seen = z >= 0 || hypot(x,y) >= radius;
      if (seen) pen ? ctx.lineTo(x,y) : ctx.moveTo(x,y);
      pen = seen;
    }
    ctx.strokeStyle = "#ffe49c";
    ctx.lineWidth = 2;
    ctx.stroke();
    if (pen) {
      const [x,y] = project(route[end]);
      circle(x,y,4,"#fff6d7");
      circle(x,y,6 + 18*((t*3)%1),"#ffdb88",false);
    }
  }

  function layout(waving) {
    const groups = [];
    for (const pin of pins) {
      const [x,y,z] = project(pin.point), angle = atan2(y,x);
      const group = z < 0 && groups.find(g => g.back && Math.abs(wrap(g.angle-angle)) < .62);
      pin.button.hidden = Boolean(group);
      if (group) group.members.push(pin);
      else groups.push({ x,y,angle,back:z<0,members:[pin] });
    }
    const placed = [];
    for (const { x,y,angle,back,members } of groups.sort((a,b) => b.back-a.back)) {
      const { button } = members[0];
      const label = !back && members.length === 1 && button.dataset.self === "true"
        ? "Change your emoji"
        : "Rotate to " + members.map(p => p.emoji).join(" ");
      if (button.title !== label) {
        button.title = label;
        button.setAttribute("aria-label", label);
      }
      const attrs = { side: back ? "back" : "front", extra: members.length > 1 ? "+"+(members.length-1) : "",
        waving: String(waving && members.some(p => p.person === element.dataset.from)) };
      for (const [k,v] of Object.entries(attrs)) if (button.dataset[k] !== v) button.dataset[k] = v;
      const width = button.offsetWidth, height = button.offsetHeight;
      const anchorX = back ? radius*cos(angle) : x, anchorY = back ? radius*sin(angle) : y;
      let left, top;
      for (let n=0; n<28; n++) {
        const shift = Math.ceil(n/2)*(n%2 ? 1 : -1);
        left = clamp(back ? radius*cos(angle+.16*shift) : x, (w-width)/2);
        top = clamp(back ? radius*sin(angle+.16*shift) : y-24+shift*34, (h-height)/2);
        if (!placed.some(b => Math.abs(b.left-left)<(b.width+width)/2+3 && Math.abs(b.top-top)<(b.height+height)/2+3)) break;
      }
      placed.push({left,top,width,height});
      button.style.left = (w/2+left)+"px";
      button.style.top = (h/2+top)+"px";
      ctx.beginPath();
      ctx.moveTo(left,top);
      ctx.lineTo(anchorX,anchorY);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#fff7d5";
      ctx.stroke();
      circle(anchorX,anchorY,3.2,"#ffae78");
      circle(anchorX,anchorY,3.2,"#fff7d5",false);
    }
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(.05,(now-previous)/1000);
    const t = (now-waveStart)/1500;
    const waving = route.length > 0 && t < 1;
    if (!visible || (!dirty && !focus && !waving && !route.length &&
        (drag || still.matches || (now < idle && !vx && !vy) || dt < .032))) return;
    previous = now;
    dirty = false;
    if (!waving) route = [];
    if (focus) {
      const k = still.matches ? 1 : 1-exp(-8*dt);
      yaw += wrap(focus.lon-yaw)*k;
      pitch += (focus.lat-pitch)*k;
      if (Math.abs(wrap(focus.lon-yaw))+Math.abs(focus.lat-pitch)<.001) focus = null;
    } else if (!drag && !still.matches) {
      yaw += (vx + (now>idle ? .025 : 0))*dt;
      pitch = clamp(pitch + vy*dt, PI/2);
      vx *= exp(-4*dt); vy *= exp(-4*dt);
      if (hypot(vx,vy)<.01) vx=vy=0;
    }
    w = element.clientWidth; h = element.clientHeight;
    if (!w || !h) return;
    radius = Math.min(w,h)/2-17;
    const scale = Math.min(devicePixelRatio,3);
    if (canvas.width !== Math.round(w*scale) || canvas.height !== Math.round(h*scale)) {
      canvas.width = Math.round(w*scale); canvas.height = Math.round(h*scale);
    }
    ctx.setTransform(scale,0,0,scale,scale*w/2,scale*h/2);
    ctx.clearRect(-w/2,-h/2,w,h);
    const a=cos(yaw), b=sin(yaw), c=cos(pitch), d=sin(pitch);
    project = ([x,y,z]) => {
      const depth = b*x+a*z;
      return [radius*(a*x-b*z), radius*(d*depth-c*y), c*depth+d*y];
    };
    sphere();
    wave(t);
    layout(waving);
  }
  const listen = (type, fn) => element.addEventListener(type,fn,{signal:events.signal});
  listen("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    e.target.setPointerCapture(e.pointerId);
    drag = e; moved = false; focus = null; vx=vy=0;
  });
  listen("pointermove", e => {
    if (drag?.pointerId !== e.pointerId) return;
    const dx = drag.clientX-e.clientX, dy = e.clientY-drag.clientY;
    if (!moved && hypot(dx,dy)<4) return;
    moved = true; userMoved = true;
    const dt = Math.max(16,e.timeStamp-drag.timeStamp)/1000;
    yaw += dx/radius;
    pitch = clamp(pitch+dy/radius,PI/2);
    vx = clamp(dx/radius/dt,5); vy = clamp(dy/radius/dt,4);
    drag=e; dirty=true;
  });
  function release(e) {
    if (drag?.pointerId !== e.pointerId) return;
    if (e.timeStamp-drag.timeStamp > 100) vx=vy=0;
    drag=null; idle=performance.now()+3000;
  }
  listen("pointerup",release);
  listen("pointercancel",release);
  listen("click", e => {
    const pin = e.target.closest("[data-person]");
    if (!pin || (moved && e.detail)) return;
    focus = { lon: Number(pin.dataset.lon)*rad, lat: Number(pin.dataset.lat)*rad };
    vx=vy=0;
    idle=performance.now()+4200;
  });
  const observer = new IntersectionObserver(([entry]) => { visible=entry.isIntersecting; dirty=true; });
  observer.observe(element);
  const resize = new ResizeObserver(() => { dirty=true; });
  resize.observe(element);
  frame=requestAnimationFrame(draw);
  return { element, sync, destroy() {
    events.abort(); observer.disconnect(); resize.disconnect(); cancelAnimationFrame(frame); canvas.remove();
  }};
}
