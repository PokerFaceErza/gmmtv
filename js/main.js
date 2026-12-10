// ============ Game loop, mascots, input, UI ============
const canvas = document.getElementById("world");
const ctx = canvas.getContext("2d");
let S = 1, offX = 0, offY = 0, visL = 0, visR = VW;

const state = {
  scene: SCENES[localStorage.getItem("gm-scene")] ? localStorage.getItem("gm-scene") : "city",
  todMode: localStorage.getItem("gm-tod") || "auto",
  tod: "day",
  bg: null,
  bgKey: "",
  selected: null,
  keys: {},
  particles: [],
  bubbles: [],
};

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  canvas.style.width = innerWidth + "px"; canvas.style.height = innerHeight + "px";
  S = Math.max(canvas.width / VW, canvas.height / VH);
  offX = (canvas.width - VW * S) / 2; offY = (canvas.height - VH * S) / 2;
  visL = Math.max(0, -offX / S) + 16; visR = Math.min(VW, (canvas.width - offX) / S) - 16;
}
addEventListener("resize", resize); resize();

// ---------- Mascots ----------
const actors = CHARACTERS.map((ch, i) => ({
  ch,
  x: 70 + i * 70 + Math.random() * 16,
  y: GROUND_TOP + 6 + Math.random() * (GROUND_BOT - GROUND_TOP - 8),
  alt: ch.canFly ? 30 + Math.random() * 24 : 0,
  flying: false,
  facing: Math.random() < 0.5 ? 1 : -1,
  frame: 0, ft: 0, moving: false,
  target: null, wait: Math.random() * 3000,
  jump: 0, spin: 0, ph: Math.random() * 5000,
}));

function selectActor(a) {
  state.selected = a;
  document.querySelectorAll(".roster button").forEach((b) => b.classList.toggle("on", b.dataset.id === a?.ch.id));
  const card = document.getElementById("charCard");
  if (!a) { card.hidden = true; return; }
  card.hidden = false;
  card.style.setProperty("--c", a.ch.color);
  document.getElementById("ccName").textContent = a.ch.name;
  document.getElementById("ccAbout").textContent = a.ch.about;
  const flyBtn = document.getElementById("ccFly");
  flyBtn.hidden = !a.ch.canFly;
  flyBtn.textContent = a.flying ? "WALK" : "FLY";
  a.jump = 1;
}

function toggleFly(a) {
  if (!a || !a.ch.canFly) return;
  a.flying = !a.flying;
  if (a.flying && a.alt < 24) a.alt = 34;
  document.getElementById("ccFly").textContent = a.flying ? "WALK" : "FLY";
}

// ---------- Special moves & particles ----------
function spawn(p) { state.particles.push(Object.assign({ life: 1000, age: 0, vx: 0, vy: 0, g: 0, size: 2 }, p)); }

function doSpecial(a) {
  if (!a) return;
  const fx = a.ch.fx, dir = a.facing, x = a.x + dir * 6, y = a.y - 30 - a.alt, R = Math.random;
  say(a, a.ch.quote, 2200);
  if (fx === "notes") { // a little dance with music notes
    a.spin = 900;
    for (let i = 0; i < 12; i++) spawn({ x: a.x + (R() - 0.5) * 16, y, vx: (R() - 0.5) * 1.4, vy: -0.5 - R() * 0.9, shape: "note", color: ["#ffb054", "#ff7aa8", "#ffffff"][i % 3], life: 1500 });
  }
  if (fx === "moon") { // a ring of moons and stars
    for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2; spawn({ x: a.x + Math.cos(t) * 6, y: y + Math.sin(t) * 4, vx: Math.cos(t) * 1.1, vy: Math.sin(t) * 0.7 - 0.3, shape: i % 2 ? "star" : "moon", color: i % 2 ? "#fff6c8" : "#ffd23a", life: 1200 }); }
  }
  if (fx === "butterfly") { // butterflies flutter out
    for (let i = 0; i < 7; i++) spawn({ x, y, vx: dir * (0.4 + R() * 0.9), vy: -0.4 - R() * 0.8, shape: "butterfly", color: ["#ff8cbe", "#ffae3c", "#ffe066"][i % 3], life: 1800, ph: R() * 6 });
  }
  if (fx === "gems") { // a burst of gems that fall and sparkle
    for (let i = 0; i < 14; i++) spawn({ x, y, vx: (R() - 0.5) * 2.2, vy: -1 - R() * 1.6, g: 0.06, shape: i % 3 ? "gem" : "star", color: ["#ff6fb8", "#4fe0c8", "#8a5ae0", "#ffffff"][i % 4], life: 1300 });
  }
  a.jump = 1;
}

// ---------- Talking ----------
function say(a, text, life = 2400) {
  state.bubbles = state.bubbles.filter((b) => b.a !== a);
  state.bubbles.push({ a, text, age: 0, life });
}
const LINES = {
  muvmuv: ["Muv muv~!", "Let's dance!", "Want some pink milk?", "Hug me~", "So fluffy, right?", "Woof! I mean... meow!", "Sawasdee!"],
  lunar: ["Quack quack!", "Forget me not~", "Panda or duck? Both!", "Waddle waddle~", "Fresh out of my egg!", "Sawasdee!"],
  any: ["Peekaboo!", "Flutter flutter~", "Hop hop, bunny time!", "Let's fly together!", "Hehe~", "Sawasdee!"],
  jewel: ["Shine bright~!", "Sparkle sparkle~", "Foxy and fabulous!", "Like my ribbon?", "You shine too!", "Sawasdee!"],
};
function chatter(a) {
  const lines = LINES[a.ch.id];
  let l; do l = lines[Math.floor(Math.random() * lines.length)]; while (lines.length > 1 && l === a.lastLine);
  a.lastLine = l;
  say(a, l);
}

// ---------- Little scenes when two mascots meet ----------
const byId = (id) => actors.find((a) => a.ch.id === id);
const EVENTS = [
  { a: "muvmuv", b: "lunar", run(m, l) {
      face(m, l);
      say(m, "Lunar, dance with me!", 2400);
      setTimeout(() => say(l, "Quack! Let's go!", 2200), 1000);
      setTimeout(() => { doSpecial(m); doSpecial(l); }, 2000);
  } },
  { a: "any", b: "jewel", run(a, j) {
      face(a, j);
      say(a, "Jewel, you're so sparkly!", 2400);
      setTimeout(() => say(j, "And you can fly! Shine bright~", 2600), 1100);
      setTimeout(() => tossHearts((a.x + j.x) / 2, a.y - 46), 1900);
  } },
  { a: "muvmuv", b: "any", run(m, a) {
      face(m, a);
      say(a, "PEEKABOO!", 1600);
      setTimeout(() => { say(m, "Eek!! ...oh, it's you, Any~", 2600); m.jump = 1; }, 700);
      const l = byId("lunar");
      if (l && l !== state.selected) setTimeout(() => { l.target = [Math.max(visL, Math.min(wanderR(), (m.x + a.x) / 2 + 26)), Math.min(walkBounds()[1], m.y + 4)]; say(l, "Wait for me! Quack!", 2200); }, 1800);
      setTimeout(() => { [m, a, l].forEach((x) => { if (x) { say(x, "SAMTUABAHT!", 2200); x.jump = 1; } }); tossHearts((m.x + a.x) / 2, m.y - 50); }, 4200);
  } },
  { a: "lunar", b: "jewel", run(l, j) {
      face(l, j);
      say(j, "Your flower matches my ribbon!", 2600);
      setTimeout(() => say(l, "Forget-me-not! Quack~", 2400), 1200);
      setTimeout(() => doSpecial(j), 2400);
  } },
  { a: "jewel", b: "muvmuv", run(j, m) {
      face(j, m);
      say(m, "Pink milk, Jewel?", 2400);
      setTimeout(() => { say(j, "Yes please, darling~", 2200); j.happyUntil = performance.now() + 1500; }, 1100);
      setTimeout(() => tossHearts((j.x + m.x) / 2, j.y - 46), 1800);
  } },
];
function face(a, b) { a.facing = b.x > a.x ? 1 : -1; b.facing = -a.facing; a.target = null; b.target = null; a.wait = b.wait = 4500; }
const eventCooldown = {};
let nextEventAt = 6000, nextNudgeAt = 15000;
function checkEvents(t) {
  // now and then, send one mascot to go meet another
  if (t > nextNudgeAt) {
    nextNudgeAt = t + 30000 + Math.random() * 25000;
    const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)];
    const A = byId(ev.a), B = byId(ev.b);
    if (A && B && A !== state.selected && B !== state.selected && (eventCooldown[ev.a + ev.b] || 0) < t)
      B.target = [Math.max(visL, Math.min(wanderR(), A.x + (B.x > A.x ? 26 : -26))), A.y];
  }
  if (t < nextEventAt) return;
  for (const ev of EVENTS) {
    const A = byId(ev.a), B = byId(ev.b);
    if (!A || !B || (eventCooldown[ev.a + ev.b] || 0) > t) continue;
    if (Math.abs(A.x - B.x) < 32 && Math.abs(A.y - B.y) < 14 && Math.abs(A.alt - B.alt) < 40) {
      eventCooldown[ev.a + ev.b] = t + 45000;
      nextEventAt = t + 8000;
      ev.run(A, B);
      return;
    }
  }
}

function tossHearts(x, y) {
  for (let i = 0; i < 5; i++) spawn({ x: x + (Math.random() - 0.5) * 10, y, vx: (Math.random() - 0.5) * 0.8, vy: -0.6 - Math.random() * 0.8, shape: "heart", color: ["#ff4f8b", "#ff8fb6", "#ffffff"][i % 3], life: 1400 });
}

const HEART = ["01010", "11111", "11111", "01110", "00100"];
const MOON = ["0110", "1100", "1100", "1100", "0110"];
function drawParticle(c, p) {
  const k = 1 - p.age / p.life;
  c.globalAlpha = Math.min(1, k * 1.6);
  const x = Math.round(p.x), y = Math.round(p.y);
  if (p.shape === "heart") HEART.forEach((row, ry) => [...row].forEach((v, rx) => v === "1" && rect(c, x + rx, y + ry, 1, 1, p.color)));
  else if (p.shape === "star") { rect(c, x, y - 1, 1, 3, p.color); rect(c, x - 1, y, 3, 1, p.color); }
  else if (p.shape === "note") { rect(c, x - 2, y + 2, 3, 2, p.color); rect(c, x, y - 3, 1, 5, p.color); rect(c, x + 1, y - 3, 2, 1, p.color); rect(c, x + 2, y - 2, 1, 1, p.color); }
  else if (p.shape === "moon") MOON.forEach((row, ry) => [...row].forEach((v, rx) => v === "1" && rect(c, x + rx - 2, y + ry - 2, 1, 1, p.color)));
  else if (p.shape === "gem") { rect(c, x - 1, y - 1, 3, 1, p.color); rect(c, x - 2, y, 5, 1, p.color); rect(c, x - 1, y + 1, 3, 1, p.color); rect(c, x, y + 2, 1, 1, p.color); rect(c, x - 1, y - 1, 1, 1, "#ffffff"); }
  else if (p.shape === "butterfly") {
    const open = Math.sin(p.age / 70 + p.ph) > 0, bx = x + Math.round(Math.sin(p.age / 160 + p.ph) * 3);
    if (open) { rect(c, bx - 3, y - 2, 3, 3, p.color); rect(c, bx + 1, y - 2, 3, 3, p.color); rect(c, bx - 2, y + 1, 2, 2, "#ffffff"); rect(c, bx + 1, y + 1, 2, 2, "#ffffff"); }
    else { rect(c, bx - 1, y - 2, 1, 3, p.color); rect(c, bx + 1, y - 2, 1, 3, p.color); }
    rect(c, bx, y - 2, 1, 4, "#3a2a3a");
  }
  else rect(c, x, y, p.size, p.size, p.color);
  c.globalAlpha = 1;
}

// ---------- Update ----------
function walkBounds() { return SCENES[state.scene].walk; }
// keep wandering mascots out from under the music player
function wanderR() { const ip = document.getElementById("ipod").getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; return Math.max(visL + 60, Math.min(visR, (ip.left * dpr - offX) / S - 14)); }

function updateActor(a, dt, t) {
  const [yTop, yBot] = walkBounds();
  const sp = 0.05 * a.ch.speed * dt;
  let dx = 0, dy = 0, dAlt = 0;
  if (a === state.selected && (state.keys.ArrowLeft || state.keys.ArrowRight || state.keys.ArrowUp || state.keys.ArrowDown)) {
    a.target = null;
    if (state.keys.ArrowLeft) dx -= sp;
    if (state.keys.ArrowRight) dx += sp;
    if (a.flying) { if (state.keys.ArrowUp) dAlt += sp; if (state.keys.ArrowDown) dAlt -= sp; }
    else { if (state.keys.ArrowUp) dy -= sp * 0.6; if (state.keys.ArrowDown) dy += sp * 0.6; }
  } else if (a.target) {
    const tx = a.target[0] - a.x, ty = a.target[1] - a.y, dist = Math.hypot(tx, ty);
    if (dist < 1.5) { a.target = null; a.wait = 1500 + Math.random() * 4000; }
    else { dx = (tx / dist) * sp; dy = (ty / dist) * sp * 0.7; }
  } else if (a !== state.selected) {
    a.wait -= dt;
    if (a.wait <= 0) a.target = [visL + Math.random() * (wanderR() - visL), yTop + 4 + Math.random() * (yBot - yTop - 4)];
  }
  a.x = Math.max(visL, Math.min(visR, a.x + dx));
  a.y = Math.max(yTop, Math.min(yBot, a.y + dy));
  if (a.flying) a.alt = Math.max(12, Math.min(140, a.alt + dAlt));
  else a.alt = Math.max(0, a.alt - dt * 0.08);
  if (dx) a.facing = dx > 0 ? 1 : -1;
  a.moving = !!(dx || dy || dAlt);
  if (a.moving) { a.ft += dt; if (a.ft > 140) { a.ft = 0; a.frame = (a.frame + 1) % 4; } }
  else a.frame = 0;
  if (a.jump > 0) a.jump = Math.max(0, a.jump - dt / 400);
  if (a.spin > 0) { a.spin -= dt; a.facing = Math.floor(a.spin / 150) % 2 ? 1 : -1; }
}

function update(dt, t) {
  actors.forEach((a) => updateActor(a, dt, t));
  checkEvents(t);
  state.particles.forEach((p) => { p.age += dt; p.vy += p.g * dt / 16; p.x += p.vx * dt / 16; p.y += p.vy * dt / 16; });
  state.particles = state.particles.filter((p) => p.age < p.life);
  state.bubbles.forEach((b) => (b.age += dt));
  state.bubbles = state.bubbles.filter((b) => b.age < b.life);
}

// ---------- Render ----------
function actorDrawPos(a, t) {
  const bob = a.flying ? Math.sin(t / 260 + a.ph) * 2 : 0;
  const hop = Math.sin(a.jump * Math.PI) * 8;
  return { x: Math.round(a.x - SPR_W / 2), y: Math.round(a.y - FOOT + 1 - a.alt - bob - hop) };
}
// top of the head in internal coords (for arrows, bubbles, hit tests)
const headTop = (a, p) => p.y + a.ch.top;

// colour of the mascots for the current light (a bit brighter than the scene)
function charAmb() {
  if (state.scene === "cafe") return CAFE[state.tod].charAmb;
  const a = TIMES[state.tod].charAmb;
  return state.scene === "stage" ? a.map((v) => Math.round((v + (1 - v) * 0.6) * 100) / 100) : a;
}
function spriteFor(a, t, amb) {
  let pose = "stand", dy = 0;
  const fly = !!(a.ch.canFly && a.flying);
  if (!fly && a.moving) { pose = ["stand", "L", "stand", "R"][a.frame]; dy = [1, 0, 1, 0][a.frame]; }
  else if (!fly) dy = Math.floor((t + a.ph) / 760) % 2;
  return getSprite(a.ch, {
    pose, dy, fly, amb,
    flap: fly ? Math.floor((t + a.ph) / 110) % 2 : 0,
    blink: (t + a.ph) % 3700 < 130,
    happy: a.jump > 0 || (a.happyUntil || 0) > t,
  });
}

function drawSigns(t) {
  const signs = SCENES[state.scene].signs;
  signs.forEach((s) => {
    const fs = s.size * S * 1.0;
    ctx.font = `${fs}px "Press Start 2P", monospace`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = s.glow; ctx.shadowBlur = 12 * (S / 3);
    ctx.fillStyle = s.color;
    if (s.arc) {
      const letters = [...s.text], spacing = s.size * 1.25;
      const o = Math.max(2, Math.round(S * 0.7));
      letters.forEach((L, i) => {
        const k = i - (letters.length - 1) / 2;
        const lx = offX + (s.x + k * spacing) * S, ly = offY + (s.y + Math.pow(k, 2) * 0.35 + Math.sin(t / 500 + i * 0.6) * 1.5) * S;
        if (s.outline) {
          ctx.fillStyle = s.outline;
          ctx.fillText(L, lx, ly + o);
          ctx.shadowBlur = 0;
          ctx.fillText(L, lx - o, ly); ctx.fillText(L, lx + o, ly); ctx.fillText(L, lx, ly - o); ctx.fillText(L, lx, ly + o * 2);
          ctx.fillStyle = s.color;
        }
        ctx.fillText(L, lx, ly);
        ctx.shadowBlur = 12 * (S / 3);
      });
    } else ctx.fillText(s.text, offX + s.x * S, offY + s.y * S);
    ctx.shadowBlur = 0;
  });
}

function drawBubbles() {
  const placed = [];
  state.bubbles.forEach((b) => {
    const a = b.a, p = actorDrawPos(a, performance.now());
    const fs = Math.max(9, 3.2 * S);
    ctx.font = `${fs}px "Press Start 2P", monospace`;
    const w = ctx.measureText(b.text).width + fs * 1.4, h = fs * 2.2;
    const cx = offX + a.x * S;
    let cy = offY + (headTop(a, p) - 3) * S - h;
    // stack bubbles that would overlap
    for (let k = 0; k < 6; k++) {
      const hit = placed.find((r) => Math.abs(r.cx - cx) < (r.w + w) / 2 + 4 && Math.abs(r.cy - cy) < h + 4);
      if (!hit) break;
      cy = hit.cy - h - 6;
    }
    placed.push({ cx, cy, w });
    ctx.globalAlpha = Math.min(1, (b.life - b.age) / 300);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#1a0f2e"; ctx.lineWidth = Math.max(2, S * 0.6);
    ctx.fillRect(cx - w / 2, cy, w, h); ctx.strokeRect(cx - w / 2, cy, w, h);
    ctx.fillRect(cx - S, cy + h - 1, S * 2, S * 2);
    ctx.fillStyle = "#1a0f2e"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(b.text, cx, cy + h / 2 + 1);
    ctx.globalAlpha = 1;
  });
}

function render(t) {
  const key = state.scene + "|" + state.tod;
  if (key !== state.bgKey) { state.bg = buildBackground(state.scene, state.tod); state.bgKey = key; }
  const bg = state.bg;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#0b0720"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(S, 0, 0, S, offX, offY);
  ctx.drawImage(bg.sky, 0, 0, VW, VH);
  drawSceneFx(ctx, state.scene, state.tod, t, bg, "back");
  ctx.drawImage(bg.front, 0, 0, VW, VH);
  drawSceneFx(ctx, state.scene, state.tod, t, bg, "mid");
  // signs sit in the world, so mascots walk in front of them
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawSigns(t);
  ctx.setTransform(S, 0, 0, S, offX, offY);
  // mascots sorted by depth
  const amb = charAmb();
  const sorted = [...actors].sort((a, b) => a.y - b.y);
  sorted.forEach((a) => {
    // soft oval shadow, shrinking while in the air
    const k = Math.max(0.35, 1 - a.alt / 140), sw = Math.round(24 * k);
    ctx.globalAlpha = 0.26 * k;
    rect(ctx, a.x - sw / 2 + 2, a.y - 1, sw - 4, 1, "#140a24"); rect(ctx, a.x - sw / 2, a.y, sw, 1, "#140a24"); rect(ctx, a.x - sw / 2 + 2, a.y + 1, sw - 4, 1, "#140a24");
    ctx.globalAlpha = 1;
    const spr = spriteFor(a, t, amb);
    const p = actorDrawPos(a, t);
    if (a.facing < 0) { ctx.save(); ctx.translate(p.x + SPR_W, p.y); ctx.scale(-1, 1); ctx.drawImage(spr, 0, 0, SPR_W, SPR_H); ctx.restore(); }
    else ctx.drawImage(spr, p.x, p.y, SPR_W, SPR_H);
    if (a === state.selected) {
      const ay = Math.round(headTop(a, p) - 8 + Math.sin(t / 180) * 1.5), c = a.ch.color;
      rect(ctx, a.x - 3, ay - 1, 7, 1, "#1a0f2e"); rect(ctx, a.x - 3, ay, 7, 1, c); rect(ctx, a.x - 2, ay + 1, 5, 1, c); rect(ctx, a.x - 1, ay + 2, 3, 1, c); rect(ctx, a.x, ay + 3, 1, 1, c);
    }
  });
  state.particles.forEach((p) => drawParticle(ctx, p));
  drawSceneFx(ctx, state.scene, state.tod, t, bg, "front");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBubbles();
}

let last = performance.now();
function loop(t) {
  const dt = Math.min(50, t - last); last = t;
  update(dt, t); render(t);
  requestAnimationFrame(loop);
}

// ---------- Input ----------
function toWorld(e) {
  const dpr = window.devicePixelRatio || 1;
  return [(e.clientX * dpr - offX) / S, (e.clientY * dpr - offY) / S];
}
function hitActor(wx, wy) {
  const t = performance.now();
  return [...actors].sort((a, b) => b.y - a.y).find((a) => {
    const p = actorDrawPos(a, t);
    return Math.abs(wx - a.x) <= a.ch.hw && wy >= headTop(a, p) && wy <= p.y + FOOT;
  });
}
canvas.addEventListener("pointerdown", (e) => {
  const [wx, wy] = toWorld(e);
  const hit = hitActor(wx, wy);
  if (hit) { selectActor(hit); tossHearts(hit.x, hit.y - 50 - hit.alt); chatter(hit); hit.happyUntil = performance.now() + 1200; return; }
  tossHearts(wx, wy);
  const sel = state.selected, [yTop, yBot] = walkBounds();
  if (sel && wy > yTop - 30) sel.target = [Math.max(visL, Math.min(visR, wx)), Math.max(yTop, Math.min(yBot, wy))];
});
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.key.startsWith("Arrow")) { state.keys[e.key] = true; e.preventDefault(); if (!state.selected) selectActor(actors[0]); }
  if (e.code === "Space") { e.preventDefault(); doSpecial(state.selected); }
  if (e.key === "f" || e.key === "F") toggleFly(state.selected);
  if (e.key === "Tab") { e.preventDefault(); const i = actors.indexOf(state.selected); selectActor(actors[(i + 1) % actors.length]); }
});
addEventListener("keyup", (e) => (state.keys[e.key] = false));
addEventListener("blur", () => (state.keys = {}));

// ---------- UI: roster ----------
const roster = document.getElementById("roster");
actors.forEach((a) => {
  const b = document.createElement("button");
  b.dataset.id = a.ch.id; b.title = a.ch.name;
  b.style.setProperty("--c", a.ch.color);
  b.appendChild(makeIcon(a.ch));
  b.addEventListener("click", () => selectActor(a));
  roster.appendChild(b);
});
document.getElementById("ccSpecial").onclick = () => doSpecial(state.selected);
document.getElementById("ccFly").onclick = () => toggleFly(state.selected);
document.getElementById("ccClose").onclick = () => selectActor(null);

// ---------- UI: scenes ----------
document.querySelectorAll("[data-scene]").forEach((b) => {
  b.addEventListener("click", () => setScene(b.dataset.scene));
});
function setScene(id) {
  state.scene = id; localStorage.setItem("gm-scene", id);
  document.querySelectorAll("[data-scene]").forEach((b) => b.classList.toggle("on", b.dataset.scene === id));
  const [yTop, yBot] = walkBounds();
  actors.forEach((a) => (a.y = Math.max(yTop, Math.min(yBot, a.y))));
  const fl = document.getElementById("flash"); fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
}

// ---------- UI: time of day + local clock ----------
function autoTod(h) { return h >= 5 && h < 8 ? "dawn" : h >= 8 && h < 17 ? "day" : h >= 17 && h < 20 ? "dusk" : "night"; }
document.querySelectorAll("[data-tod]").forEach((b) => b.addEventListener("click", () => { state.todMode = b.dataset.tod; localStorage.setItem("gm-tod", state.todMode); tick(); }));
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
const city = (tz.split("/").pop() || "Bangkok").replace(/_/g, " ");
document.getElementById("city").textContent = city;
function tick() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0"), ss = String(d.getSeconds()).padStart(2, "0");
  document.getElementById("clock").innerHTML = `<b>${hh}:${mm}</b>:${ss}`;
  state.tod = state.todMode === "auto" ? autoTod(d.getHours()) : state.todMode;
  document.querySelectorAll("[data-tod]").forEach((b) => b.classList.toggle("on", b.dataset.tod === state.todMode));
  document.body.dataset.tod = state.tod;
}
setInterval(tick, 1000);

// ---------- Start ----------
tick();
setScene(state.scene);
document.fonts?.ready.then(() => (state.bgKey = ""));
requestAnimationFrame(loop);
