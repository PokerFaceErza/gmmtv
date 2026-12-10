// ============ Pixel backgrounds: Bangkok city, concert stage, Thai beach, cozy café ============
// Each scene is painted pixel by pixel into a raster that also stores a depth
// value and a layer per pixel. A grading pass then applies the time of day
// (ambient light, tint and atmospheric haze by depth) and adds stepped,
// dithered light from windows, lamps and signs. The sky is kept on its own
// layer so clouds, birds and lanterns drift *behind* the scene, and the scene
// itself is split into layers so trains, cars and boats can pass between them.
// The raster is twice as fine as the world grid: classic calls still paint
// whole world pixels, while shapes, foliage, light and small details are drawn
// on the fine grid (the same density as the mascot sprites).

const VW = 480, VH = 270;               // internal pixel resolution
const GROUND_TOP = 212, GROUND_BOT = 262;

// ---------- tiny helpers (rect/rng are also used by main.js) ----------
function rect(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const _rgb = new Map();
function rgb(h) { let v = _rgb.get(h); if (!v) { const n = parseInt(h.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; _rgb.set(h, v); } return v; }
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function hexc(c) { return "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""); }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bay = (x, y) => BAYER[((y & 3) << 2) | (x & 3)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lighten = (h, t) => hexc(mixc(rgb(h), [255, 255, 255], t));
const darken = (h, t) => hexc(mixc(rgb(h), [0, 0, 0], t));

// ---------- Time of day ----------
const TIMES = {
  dawn:  { sky: ["#3a4c9c", "#6a7cc4", "#b494c4", "#f4aea4", "#ffdcb4"], amb: [0.98, 0.9, 0.92], tint: ["#ff9a7a", 0.08], fog: "#eab8bc", fogAmt: 0.7,
           stars: 0.15, lights: 0.5, body: "sunrise", cloud: ["#ffe6d2", "#f4b2aa", "#b47a9c"], charAmb: [1, 0.94, 0.93], birds: "#3a2a4a" },
  day:   { sky: ["#2a64d0", "#3f86e6", "#6aaaf2", "#a6d2fb", "#dcf0ff"], amb: [1, 1, 1], tint: null, fog: "#c6e2fb", fogAmt: 0.62,
           stars: 0, lights: 0, body: "sun", cloud: ["#ffffff", "#e8effc", "#b4c4e6"], charAmb: [1, 1, 1], birds: "#3a3a5a" },
  dusk:  { sky: ["#170f3a", "#3c1f62", "#86336f", "#e05b67", "#ffa35e"], amb: [0.92, 0.74, 0.78], tint: ["#ff6a48", 0.14], fog: "#c9708a", fogAmt: 0.74,
           stars: 0.5, lights: 0.8, body: "sunset", cloud: ["#ffd2a2", "#f08a8a", "#7a3c6e"], charAmb: [1, 0.87, 0.87], birds: "#2a1a3a" },
  night: { sky: ["#02041a", "#071038", "#0f1b52", "#1a2a6a", "#2a3c82"], amb: [0.3, 0.37, 0.66], tint: ["#16206a", 0.08], fog: "#162050", fogAmt: 0.66,
           stars: 1, lights: 1, body: "moon", cloud: ["#5a6aa6", "#323f7a", "#1c2654"], charAmb: [0.68, 0.74, 0.98], birds: null },
};

// colour of a material after grading (for things animated per frame)
function gradeHex(hex, g, z = 0) {
  let c = rgb(hex); const a = g.amb;
  c = [c[0] * a[0], c[1] * a[1], c[2] * a[2]];
  if (g.tint) c = mixc(c, rgb(g.tint[0]), g.tint[1]);
  if (z > 0) c = mixc(c, rgb(g.fog), Math.min(1, z * g.fogAmt));
  return hexc(c);
}

// ---------- raster ----------
const K = 2;                            // fine pixels per world pixel
let RB = null;
function newRaster(w, h) { return { w, h, d: new Uint8ClampedArray(w * h * 4), z: new Float32Array(w * h), m: new Uint8Array(w * h), cz: 0, layer: 0 }; }
// colour functions get (x, y, X, Y): the world pixel and the fine pixel
function Q(X, Y, col) {
  if (X < 0 || Y < 0 || X >= RB.w || Y >= RB.h) return;
  if (typeof col === "function") { col = col(Math.floor(X / K), Math.floor(Y / K), X, Y); if (!col) return; }
  const c = typeof col === "string" ? rgb(col) : col, i = Y * RB.w + X, k = i << 2, d = RB.d;
  d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; RB.z[i] = RB.cz; RB.m[i] = RB.layer;
}
function QA(X, Y, col, a) {
  if (a <= 0.004 || X < 0 || Y < 0 || X >= RB.w || Y >= RB.h) return;
  if (a >= 1) { Q(X, Y, col); return; }
  if (typeof col === "function") { col = col(Math.floor(X / K), Math.floor(Y / K), X, Y); if (!col) return; }
  const c = typeof col === "string" ? rgb(col) : col, i = Y * RB.w + X, k = i << 2, d = RB.d;
  if (!d[k + 3]) { d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = a * 255; RB.z[i] = RB.cz; RB.m[i] = RB.layer; return; }
  d[k] += (c[0] - d[k]) * a; d[k + 1] += (c[1] - d[k + 1]) * a; d[k + 2] += (c[2] - d[k + 2]) * a;
  if (a > 0.5) { RB.z[i] = RB.cz; RB.m[i] = RB.layer; }
}
// a whole world pixel
function P(x, y, col) { const X = Math.floor(x) * K, Y = Math.floor(y) * K; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) Q(X + i, Y + j, col); }
function PA(x, y, col, a) { const X = Math.floor(x) * K, Y = Math.floor(y) * K; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) QA(X + i, Y + j, col, a); }
// one fine pixel at world coordinates (half-pixel precision)
function F(x, y, col, a = 1) { const X = Math.floor(x * K), Y = Math.floor(y * K); if (a >= 1) Q(X, Y, col); else QA(X, Y, col, a); }
function R(x, y, w, h, col) {
  x = Math.round(x); y = Math.round(y);
  const x1 = x + Math.round(w), y1 = y + Math.round(h);
  for (let Y = y * K; Y < y1 * K; Y++) for (let X = x * K; X < x1 * K; X++) Q(X, Y, col);
}
// rectangle on the fine grid
function FR(x, y, w, h, col, a = 1) {
  const X0 = Math.round(x * K), Y0 = Math.round(y * K), X1 = Math.round((x + w) * K), Y1 = Math.round((y + h) * K);
  for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) if (a >= 1) Q(X, Y, col); else QA(X, Y, col, a);
}
function HL(x0, x1, y, col) { for (let x = Math.round(x0); x <= Math.round(x1); x++) P(x, y, col); }
function VL(x, y0, y1, col) { for (let y = Math.round(y0); y <= Math.round(y1); y++) P(x, y, col); }
// every fine pixel whose centre is inside
function fill(x0, y0, x1, y1, inside, col) {
  for (let Y = Math.floor(y0 * K); Y <= Math.ceil(y1 * K); Y++) for (let X = Math.floor(x0 * K); X <= Math.ceil(x1 * K); X++) if (inside((X + 0.5) / K, (Y + 0.5) / K)) Q(X, Y, col);
}
function disc(cx, cy, r, col) { const ox = cx + 0.5, oy = cy + 0.5, rr = (r + 0.5) ** 2; fill(cx - r - 1, cy - r - 1, cx + r + 2, cy + r + 2, (x, y) => (x - ox) ** 2 + (y - oy) ** 2 <= rr, col); }
function ell(cx, cy, rx, ry, col) { const ox = cx + 0.5, oy = cy + 0.5, ax = rx + 0.5, ay = ry + 0.5; fill(cx - rx - 1, cy - ry - 1, cx + rx + 2, cy + ry + 2, (x, y) => ((x - ox) / ax) ** 2 + ((y - oy) / ay) ** 2 <= 1, col); }
function poly(pts, col) {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let Y = Math.floor(minY * K); Y <= Math.ceil(maxY * K); Y++) {
    const yc = (Y + 0.5) / K, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let X = Math.round(xs[i] * K); X < Math.round(xs[i + 1] * K); X++) Q(X, Y, col);
  }
}
// a line one world pixel thick, placed on the fine grid
function line(x0, y0, x1, y1, col, a = 1) {
  if (a < 1) { const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) { const t = i / n; PA(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, col, a); } return; }
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * K));
  for (let i = 0; i <= n; i++) { const t = i / n, X = Math.floor((x0 + (x1 - x0) * t) * K), Y = Math.floor((y0 + (y1 - y0) * t) * K); for (let j = 0; j < K; j++) for (let k = 0; k < K; k++) Q(X + k, Y + j, col); }
}
// a hairline (one fine pixel thick)
function FL(x0, y0, x1, y1, col, a = 1) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * K));
  for (let i = 0; i <= n; i++) { const t = i / n; F(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, col, a); }
}
function glow(cx, cy, r, col, a, steps = 6) {
  const c = rgb(col);
  for (let Y = Math.floor((cy - r) * K); Y <= (cy + r) * K; Y++) for (let X = Math.floor((cx - r) * K); X <= (cx + r) * K; X++) {
    const d = Math.hypot((X + 0.5) / K - cx, (Y + 0.5) / K - cy) / r;
    if (d >= 1) continue;
    const k = Math.floor((1 - d) * (1 - d) * steps + bay(X, Y)) / steps;
    if (k > 0) QA(X, Y, c, k * a);
  }
}
// dithered vertical gradient through colour stops (pixel-art banding)
function vgrad(y0, y1, stops, steps = 6) {
  const cs = stops.map((s) => (typeof s === "string" ? rgb(s) : s)), n = cs.length - 1;
  return (x, y, X, Y) => {
    const fy = Y != null ? (Y + 0.5) / K : y, t = clamp((fy - y0) / Math.max(1, y1 - y0), 0, 0.9999) * n, i = Math.floor(t), f = t - i;
    return mixc(cs[i], cs[i + 1], Math.min(1, Math.floor(f * steps + (X != null ? bay(X, Y) : bay(x, y))) / steps));
  };
}
// plaster wall with a shaded right side and tiny specks
function plaster(base, shadeCol, xShade) {
  const b = rgb(base), s = rgb(shadeCol), bd = mixc(b, [0, 0, 0], 0.06), sd = mixc(s, [0, 0, 0], 0.06), bl = mixc(b, [255, 255, 255], 0.25);
  return (x, y, X = x * K, Y = y * K) => {
    const sh = X >= xShade * K + (bay(X, Y) > 0.5 ? 1 : 0), h = hash(X, Y >> 1);
    return sh ? (h < 0.05 ? sd : s) : h < 0.04 ? bd : h > 0.985 ? bl : b;
  };
}
// tiled roof: courses of 4px with seams, right half in shade
function tiles(yRef, cols, cx, seam = 6) {
  const b = rgb(cols[0]), d = rgb(cols[1]), l = rgb(cols[2]), bs = mixc(b, [0, 0, 0], 0.18), ls = mixc(l, [0, 0, 0], 0.18), bm = mixc(b, d, 0.35), bms = mixc(bs, d, 0.35);
  const H = 4 * K, Wd = seam * K;
  return (x, y, X = x * K, Y = y * K) => {
    const ry = Y - yRef * K, course = Math.floor(ry / H), py = ry - course * H;
    const right = cx != null && X > cx * K + (bay(X, Y) - 0.5) * 12;
    if (py === H - 1) return d;
    if (py === 0) return right ? ls : l;
    const px2 = ((((X + (course & 1) * (Wd >> 1)) % Wd) + Wd) % Wd);
    if (px2 === 0) return d;
    if (py >= H - 3 || px2 === Wd - 1) return right ? bms : bm;
    return right ? bs : b;
  };
}
// stone blocks with bevels and mortar
function stoneFn(x0, y0, cols, bw = 12, bh = 5) {
  const c = cols.map(rgb);
  return (x, y) => {
    const ry = y - y0, row = Math.floor(ry / bh), py = ry - row * bh;
    const rx = x - x0 + (row & 1) * (bw >> 1), ci = Math.floor(rx / bw), px = rx - ci * bw;
    if (py === bh - 1 || px === bw - 1) return c[3];
    if (py === 0 || px === 0) return c[2];
    if (py === bh - 2 || px === bw - 2) return c[1];
    const t = hash(ci, row);
    return t < 0.22 ? c[1] : t > 0.85 ? c[2] : c[0];
  };
}
// leafy clump lit from the top-left (traced on the fine grid)
function clump(cx, cy, r, cols) {
  const c = cols.map(rgb), R0 = r + 0.5, ox = cx + 0.5, oy = cy + 0.5;
  for (let Y = Math.floor((cy - r - 1) * K); Y <= (cy + r + 1) * K; Y++) for (let X = Math.floor((cx - r - 1) * K); X <= (cx + r + 1) * K; X++) {
    const x = (X + 0.5) / K - ox, y = (Y + 0.5) / K - oy, d2 = x * x + y * y;
    if (d2 > R0 * R0) continue;
    const d = Math.sqrt(d2) / R0;
    if (d > 0.8 && hash(X, Y) < (d - 0.8) * 4.5) continue;
    const leaf = hash(X >> 1, (Y + (X >> 1)) >> 1) * 0.65 + hash(X, Y) * 0.35;
    const l = -(x * 0.62 + y * 0.78) / R0 + (leaf - 0.5) * 0.6 + (bay(X, Y) - 0.5) * 0.25;
    Q(X, Y, l > 0.42 ? c[0] : l > -0.06 ? c[1] : l > -0.52 ? c[2] : c[3]);
  }
}

// ---------- sky ----------
function stars(amount, seed, maxY) {
  if (amount <= 0) return;
  const r = rng(seed), n = Math.floor(520 * amount);
  for (let i = 0; i < n; i++) {
    const X = Math.floor(r() * VW * K), Y = Math.floor(r() * maxY * K), s = r(), b = r(), y = Y / K;
    const col = s < 0.12 ? "#fff1c8" : s < 0.25 ? "#c4dcff" : s < 0.33 ? "#ffd0ec" : "#ffffff";
    if (s > 0.975) {
      const X0 = Math.floor(X / K) * K, Y0 = Math.floor(Y / K) * K;
      PA(X0 / K, Y0 / K, col, amount);
      for (const [dx, dy] of [[-1, 0], [-1, 1], [2, 0], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]]) QA(X0 + dx, Y0 + dy, col, 0.55 * amount);
      for (const [dx, dy] of [[-2, 0], [3, 1], [1, -2], [0, 3]]) QA(X0 + dx, Y0 + dy, col, 0.25 * amount);
    }
    else if (s > 0.9) PA(X / K, y, col, clamp(1.15 - y / maxY, 0.2, 1) * (0.4 + b * 0.6) * amount);
    else QA(X, Y, col, clamp(1.15 - y / maxY, 0.15, 1) * (0.35 + b * 0.65) * amount);
  }
}
function skyBody(T, horizon, pos = {}) {
  const k = T.body;
  if (k === "sun") { const [x, y] = pos.sun || [400, 46]; glow(x, y, 64, "#fff8d0", 0.5); disc(x, y, 12, "#fffbea"); disc(x, y, 10, "#fff2bc"); }
  if (k === "sunrise") { const [x, y] = pos.sunrise || [92, horizon - 34]; glow(x, y, 96, "#ffcf9a", 0.6); disc(x, y, 17, "#ffeccc"); disc(x, y, 14, "#ffd596"); }
  if (k === "sunset") {
    const [sx, y] = pos.sunset || [392, horizon - 22]; glow(sx, y, 110, "#ff9a6a", 0.6); disc(sx, y, 20, "#ffdcaa"); disc(sx, y, 17, "#ffa86a");
    for (let i = 0; i < 4; i++) for (let j = 0; j <= (i >> 1); j++) { const yy = y + 5 + i * 4 + j; for (let x = sx - 20; x <= sx + 20; x++) if (Math.hypot(x - sx, yy - y) <= 20) P(x, yy, T.sky[3]); }
  }
  if (k === "moon") {
    const [mx, my] = pos.moon || [396, 50];
    glow(mx, my, 80, "#7d96ff", 0.4); disc(mx, my, 13, "#f7f2de");
    fill(mx - 14, my - 14, mx + 15, my + 15, (x, y) => { const u = x - mx - 0.5, v = y - my - 0.5; return u * u + v * v <= 182 && (u - 5) ** 2 + (v + 3) ** 2 > 200; }, "#d9d2bc");
    disc(mx - 5, my - 5, 3, "#e4dcc2"); disc(mx + 4, my + 6, 2, "#e4dcc2"); disc(mx + 6, my - 7, 1, "#e4dcc2"); disc(mx - 7, my + 5, 1, "#e4dcc2");
  }
}
function cloud(cx, cy, w, seed, cols) {
  const r = rng(seed), n = 4 + Math.floor(w / 14), bl = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), bump = Math.sin(t * Math.PI);
    bl.push([(t - 0.5) * w * 0.82, -bump * w * 0.09 - r() * 3, 3 + bump * w * 0.15 + r() * 3]);
  }
  const inside = (x, y) => { if (y > 3) return false; for (const b of bl) if ((x - b[0]) ** 2 + (y - b[1]) ** 2 <= b[2] * b[2]) return true; return false; };
  const hw = Math.ceil(w / 2 + 10), top = -Math.ceil(w * 0.3 + 10);
  for (let Y = top * K; Y <= 4 * K; Y++) for (let X = -hw * K; X <= hw * K; X++) {
    const x = (X + 0.5) / K, y = (Y + 0.5) / K;
    if (!inside(x, y)) continue;
    const o = bay(X, Y) * 1.2;
    let col = cols[1];
    if (!inside(x - 1, y - 1.5 - o)) col = cols[0];
    else if (y >= 2.2 - o || !inside(x + 1, y + 2.5 + o)) col = cols[2];
    Q(cx * K + X, cy * K + Y, col);
  }
}
function cloudSprite(w, seed, cols) {
  const prev = RB, H = Math.ceil(w * 0.3 + 18), W = w + 24;
  RB = newRaster(W * K, H * K); RB.cz = -1;
  cloud(W >> 1, H - 5, w, seed, cols);
  const cv = makeCanvas(W * K, H * K);
  cv.getContext("2d").putImageData(new ImageData(RB.d, W * K, H * K), 0, 0);
  RB = prev;
  return cv;
}
function paintSky(env, horizon, seed, pos) {
  RB.cz = -1; RB.layer = 0;
  R(0, 0, VW, VH, vgrad(0, horizon, env.T.sky, 7));
  stars(env.T.stars, seed, horizon - 30);
  skyBody(env.T, horizon, pos);
}
function endSky(env) { env.skyData = new Uint8ClampedArray(RB.d); RB.layer = 1; }
function ridge(base, waves, seed, fill, x0 = 0, x1 = VW, bottom = VH) {
  const r = rng(seed), ph = waves.map(() => r() * 100), top = [];
  for (let x = x0; x < x1; x++) {
    let h = base;
    waves.forEach(([a, p], i) => (h -= Math.sin(x / p + ph[i]) * a));
    top[x] = Math.round(h);
    for (let y = top[x]; y < bottom; y++) P(x, y, fill(x, y, y - top[x]));
  }
  return top;
}

// ---------- props ----------
function win(env, x, y, w, h, o = {}) {
  const lit = o.lit != null ? o.lit : env.lk > 0 && hash(x * 3, y * 7) < 0.3 + env.lk * 0.55;
  const fr = o.frame || "#4a2e22";
  R(x - 1, y - 1, w + 2, h + 2, fr);
  if (lit) {
    const cz = RB.cz; RB.cz = -1;
    R(x, y, w, h, vgrad(y, y + h, o.glass || ["#fff3c0", "#ffcc6a", "#ff9d3c"], 3));
    // curtains or a little silhouette in some windows
    const k = hash(x * 5, y * 3);
    if (k < 0.45) { const cc = ["#ff9ab8", "#fff0d8", "#9ad8c8", "#ffd27a"][Math.floor(k * 9) % 4]; FR(x, y, w * 0.28, h, cc); FR(x + w * 0.72, y, w * 0.28, h, cc); FL(x + w * 0.28, y, x + w * 0.2, y + h, darken(cc, 0.2)); }
    else if (k < 0.6) { FR(x + w * 0.55, y + h - 5, 2, 5, "#7a4a3a"); disc(x + w * 0.55 + 0.5, y + h - 7, 1, "#7a4a3a"); }
    RB.cz = cz;
    env.lights.push({ x: x + w / 2, y: y + h / 2, r: Math.max(w, h) * 1.6 + 5, col: o.lightCol || "#ffa646", a: 0.3 });
  } else {
    R(x, y, w, h, (gx, gy, X, Y) => { const u = X - x * K, v = Y - y * K; if (v < 2) return "#222c54"; const d = (u + v) % 16; return d < 3 ? "#8eacd8" : d < 4 ? "#5a6c9c" : v > h * K - 3 ? "#2a3660" : "#34416e"; });
  }
  if (w >= 6) VL(x + (w >> 1), y, y + h - 1, fr);
  if (h >= 9) HL(x, x + w - 1, y + Math.round(h * 0.42), fr);
  if (o.arch) { P(x, y, fr); P(x + w - 1, y, fr); if (w > 6) { P(x + 1, y, fr); P(x + w - 2, y, fr); P(x, y + 1, fr); P(x + w - 1, y + 1, fr); } }
  FL(x - 1, y - 1, x + w, y - 1, lighten(fr, 0.3));
  if (o.sill) R(x - 2, y + h + 1, w + 4, 1, o.sill);
  if (o.box) {
    R(x - 1, y + h + 2, w + 2, 2, "#6b4428");
    for (let i = -1; i <= w; i++) P(x + i, y + h + 1, ["#ff6fa0", "#4fa84a", "#ffd34a", "#4fa84a"][(i + 4) % 4]);
  }
}

function palm(bx, by, lean, h, seed) {
  RB.cz = 0.04;
  const TR = ["#d8a468", "#b07c46", "#8a5a32", "#6a4224"], pts = [];
  for (let Y = by * K; Y >= (by - h) * K; Y--) {
    const i = by - Y / K, t = i / h, x = bx + lean * t * t * 34, w = 3.4 - t * 1.5;
    if (Y % K === 0) pts.push([x, Y / K]);
    for (let X = Math.round((x - w) * K); X <= Math.round((x + w) * K); X++) {
      const u = (X / K - x) / w, ring = ((Y + Math.round(u * 2)) % 9) < 2;
      Q(X, Y, ring ? (u < -0.3 ? TR[2] : TR[3]) : u < -0.55 ? TR[0] : u > 0.5 ? TR[2] : hash(X, Y >> 2) < 0.15 ? TR[2] : TR[1]);
    }
  }
  const [tx, ty] = pts[pts.length - 1], LF = ["#b4e47a", "#6cc256", "#3f9a44", "#2a7036"];
  for (const a of [-2.95, -2.5, -2.05, -1.35, -0.9, -0.4, 0.05, -1.65, -2.75, -0.15]) {
    const len = 26 + hash(seed, Math.round(a * 10) + 50) * 10;
    for (let s2 = 0; s2 < len; s2 += 0.5) {
      const u = s2 / len, x = tx + Math.cos(a) * s2, y = ty + Math.sin(a) * s2 + u * u * 16, dir = Math.sign(Math.cos(a)) || 1;
      F(x, y, LF[0]); F(x, y + 0.5, LF[1]);
      if (Math.round(s2 * 2) % 2 === 0 && s2 > 2) {
        const ll = (1 - u) * 6 + 2;
        for (let k = 0.5; k <= ll; k += 0.5) { F(x + dir * k * 0.35, y + 0.5 + k, k > ll - 1.5 ? LF[3] : k > ll * 0.5 ? LF[2] : LF[1]); F(x - dir * k * 0.25, y + 0.5 + k * 0.8, k > ll - 1 ? LF[3] : LF[2]); }
      }
    }
  }
  for (const [dx, dy, r] of [[-2, 3, 2], [2, 4, 2], [0, 5, 1.6]]) { disc(Math.round(tx) + dx, ty + dy, Math.floor(r), "#7a4a22"); F(Math.round(tx) + dx, ty + dy - 0.5, "#b07a46"); }
}
function rock(cx, by, w, h, moss) {
  const RK = ["#c8c2b4", "#a29c8e", "#7a756a", "#55514a"], MS = ["#8fd468", "#4fa84a"];
  for (let y = by - h; y <= by; y++) for (let x = cx - w; x <= cx + w; x++) {
    const nx = (x - cx) / w, ny = (y - by) / h, d = nx * nx + ny * ny + (hash(x, y >> 1) - 0.5) * 0.15;
    if (d > 1) continue;
    const l = -nx * 0.6 - (ny + 0.5) * 0.9 + (bay(x, y) - 0.5) * 0.3;
    let c = l > 0.75 ? RK[0] : l > 0.35 ? RK[1] : l > -0.1 ? RK[2] : RK[3];
    if (moss && ny < -0.6 && hash(x, y) > 0.25) c = l > 0.5 ? MS[0] : MS[1];
    P(x, y, c);
  }
}

// =====================================================================
// Shared scene bits
// =====================================================================
// RB.layer: 0 = sky, 1..3 = scene layers. Moving things (trains, cars,
// boats) are drawn between layers, so they pass behind poles and palms.
function emissive(fn) { const cz = RB.cz; RB.cz = -1; fn(); RB.cz = cz; }
function bulb(env, x, y, col, r = 9, a = 0.45) {
  if (env.lk > 0) { emissive(() => P(x, y, col)); env.lights.push({ x, y, r, col, a }); } else P(x, y, "#ece6dc");
}
function stringLights(env, x0, y0, x1, y1, sag, cols, every = 6) {
  const n = Math.round(Math.abs(x1 - x0));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag;
    P(x, y, "#3a2e2a");
    if (i % every === every >> 1) bulb(env, x, y + 1, cols[Math.floor(i / every) % cols.length], 8, 0.4);
  }
}
const LEAF = ["#9ad86a", "#58b04c", "#36843e", "#246634"];
function shadeX(x0, w, cols) { return (x) => (x <= x0 ? cols[0] : x >= x0 + w - Math.max(2, Math.round(w * 0.28)) ? cols[2] : cols[1]); }
// squiggly pixel "lettering" for shop signs and menus
const GLYPHS = ["111001101101101", "110101101101111", "101101101101111", "111101101101101", "010101001001011", "101111101101111", "011100110101111", "111100111001111", "110010010010111", "011101111101101"];
function scribble(x, y, w, col, seed) {
  const X0 = Math.round(x * K), Y0 = Math.round(y * K), W = Math.round(w * K);
  for (let gx = 0; gx + 3 <= W; gx += 4) {
    if (hash(X0 + gx, seed + 7) < 0.14) continue;
    const g = GLYPHS[Math.floor(hash(X0 + gx, seed) * GLYPHS.length)];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === "1") Q(X0 + gx + i, Y0 + j, col);
  }
}
function plantPot(x, gy, w, h, leafR) {
  R(x, gy - h, w, h, shadeX(x, w, ["#e8865a", "#c8663a", "#9a4a2a"])); R(x - 1, gy - h, w + 2, 2, "#d8744a");
  const r = rng(x * 7 + 3);
  for (let i = 0; i < leafR * 2; i++) clump(Math.round(x + w / 2 + (r() * 2 - 1) * leafR), Math.round(gy - h - 2 - r() * leafR * 1.6), 2 + Math.floor(r() * 3), LEAF);
}

// =====================================================================
// BANGKOK CITY
// =====================================================================
function tower(env, x, w, top, base, cols, o = {}) {
  const [L, M, D, WN] = cols, sh = x + w - Math.max(2, Math.round(w * 0.3));
  R(x, top, w, base - top, (gx, gy, X, Y) => (X >= sh * K + (bay(X, Y) > 0.5 ? 1 : 0) ? D : X <= x * K ? L : X === x * K + 1 ? lighten(M, 0.12) : M));
  const ws = o.ws || 3, hs = o.hs || 4;
  for (let yy = top + 3; yy < base - 2; yy += hs) {
    if (o.bands) { HL(x + 1, x + w - 2, yy, WN); if (env.lk > 0) for (let xx = x + 2; xx < x + w - 2; xx += 2) if (hash(xx, yy) < 0.35 * env.lk) emissive(() => P(xx, yy, "#ffe9b0")); continue; }
    for (let xx = x + 2; xx < x + w - 2; xx += ws) {
      if (env.lk > 0 && hash(xx * 3 + 1, yy * 5) < (o.lit || 0.45) * env.lk) emissive(() => FR(xx, yy, 1, 1.5, hash(xx, yy) < 0.5 ? "#ffe6a0" : "#fff4d6"));
      else { FR(xx, yy, 1, 1.5, WN); F(xx, yy, lighten(WN, 0.25)); }
    }
  }
  const cx = x + Math.floor(w / 2);
  if (o.crown === "spire") { R(cx - 2, top - 6, 5, 6, M); VL(cx, top - 24, top - 6, D); env.blinkers.push([cx, top - 25]); }
  if (o.crown === "steps") { R(x + 3, top - 6, w - 6, 6, M); R(x + 6, top - 11, w - 12, 5, M); VL(cx, top - 18, top - 11, D); env.blinkers.push([cx, top - 19]); }
  if (o.crown === "dome") {
    const rx = Math.floor(w / 2) - 2;
    for (let y = -7; y <= 0; y++) { const ww = Math.round(rx * Math.sqrt(1 - (y * y) / 49)); for (let i = -ww; i <= ww; i++) P(cx + i, top + y, y < -3 && i < 0 ? L : i > 2 ? D : M); }
    VL(cx, top - 13, top - 8, D);
  }
}
function cityskyline(env) {
  RB.cz = 0.86;
  const r = rng(77), far = ["#b9c6e6", "#a8b6dc", "#93a3d0", "#8292c4"];
  for (let x = -6; x < VW;) { const w = 14 + Math.floor(r() * 20), top = 112 + Math.floor(r() * 36); tower(env, x, w, top, 190, far, { lit: 0.5 }); x += w + Math.floor(r() * 3); }
  RB.cz = 0.66;
  const mid = ["#a4b4d8", "#8a9cc8", "#7486b6", "#6474a6"];
  tower(env, 4, 26, 92, 190, mid, { crown: "steps" });
  tower(env, 96, 22, 70, 190, mid, { crown: "spire" });
  tower(env, 128, 30, 104, 190, mid, { crown: "dome" });
  tower(env, 236, 24, 92, 190, mid, { bands: true });
  tower(env, 384, 24, 38, 190, mid, { crown: "spire" });
  tower(env, 424, 30, 64, 190, mid, { bands: true });
  // a tall glass tower with pixel "cut-outs" spiralling up
  tower(env, 262, 30, 24, 190, ["#c2cce6", "#a6b4da", "#8696c4", "#7080b4"], { ws: 2, hs: 3, lit: 0.55 });
  for (let k = 0; k < 15; k++) {
    const yy = 28 + k * 11, xx = 262 + [22, 16, 8, 0, 6, 14][k % 6];
    R(xx, yy, 8, 6, "#5a6a9c"); HL(xx, xx + 7, yy, "#4a5888");
    if (env.lk > 0 && k % 2) emissive(() => HL(xx + 1, xx + 6, yy + 3, "#ffe6a0"));
  }
  env.blinkers.push([277, 22]);
}
function mall(env) {
  RB.cz = 0.5;
  const x = 286, top = 96;
  R(x, top, VW - x, 186 - top, (gx, gy, X, Y) => {
    const u = (X - x * K) % (12 * K), v = (Y - top * K) % (8 * K);
    if (u === 0) return "#6a7698"; if (u === 1) return "#aab6d0";
    if (v === 0) return "#7e8aac"; if (v === 1) return "#b4c2dc";
    if (u === 6 * K) return "#8a9cc0";
    const r = (X * 0.5 + Y) % 46;
    return r < 7 ? "#d0e2f6" : r < 9 ? "#b0c8e8" : v > 8 * K - 4 ? "#8aa6cc" : "#9ab6dc";
  });
  if (env.lk > 0) for (let yy = top + 1; yy < 184; yy += 8) for (let xx = x + 1; xx < VW; xx += 12) if (hash(xx, yy) < 0.32 * env.lk) emissive(() => R(xx + 1, yy + 1, 10, 5, hash(xx, yy + 1) < 0.5 ? "#ffe2a8" : "#fff2d6"));
  R(x - 2, top - 4, VW - x + 2, 4, (gx, gy) => (gy === top - 4 ? "#ffffff" : "#d8dce8"));
  // roof billboard on a steel frame (pictures are animated on top)
  const bx = 300, by = 50, bw = 76, bh = 38;
  for (const lx of [bx + 10, bx + bw - 13]) R(lx, by + bh, 3, top - 4 - by - bh, "#4a4858");
  line(bx + 12, top - 5, bx + bw - 12, by + bh + 1, "#4a4858"); line(bx + 12, by + bh + 1, bx + bw - 12, top - 5, "#4a4858");
  R(bx - 2, by - 2, bw + 4, bh + 4, "#2a2838");
  emissive(() => R(bx, by, bw, bh, "#1a1430"));
  env.lights.push({ x: bx + bw / 2, y: by + bh / 2, r: 64, col: "#ff7ad0", a: 0.3 });
  env.billboard = [bx, by, bw, bh];
  // entrance canopy
  R(x + 30, 166, 70, 4, "#e8ecf4"); R(x + 34, 170, 62, 16, env.lk > 0 ? "#ffe8c0" : "#4a5470");
  if (env.lk > 0) env.lights.push({ x: x + 65, y: 178, r: 44, col: "#ffd890", a: 0.3 });
}
function skytrainTrack(env) {
  RB.cz = 0.42;
  for (const px2 of [300, 440]) { R(px2 - 5, 128, 11, 58, shadeX(px2 - 5, 11, ["#d6d8e2", "#b4b8c6", "#8e93a4"])); R(px2 - 10, 126, 21, 5, "#9ea3b4"); HL(px2 - 10, px2 + 10, 126, "#c4c8d4"); }
  R(0, 116, VW, 12, (x, y) => (y < 118 ? "#e4e6ee" : y === 121 ? "#3fae6a" : y < 124 ? "#c4c8d4" : y < 126 ? "#a2a7b6" : "#7e8496"));
}
function chedi(env, cx, base) {
  RB.cz = 0.34;
  const G = ["#fff3b0", "#f4cc52", "#cc9c2c", "#9a7018"];
  const gold = (x0, w) => (x) => (x < x0 + w * 0.28 ? G[0] : x > x0 + w * 0.7 ? G[2] : G[1]);
  [[30, 6], [24, 5], [18, 4]].forEach(([w, h], i) => { const y = base - 6 - i * 5 - h; R(cx - w / 2, y, w, h + 1, gold(cx - w / 2, w)); HL(cx - w / 2, cx + w / 2 - 1, y, G[0]); });
  const bt = base - 40;
  ell(cx, bt + 6, 9, 10, (x, y) => (y < bt + 6 && x < cx - 2 ? G[0] : x > cx + 3 ? G[2] : G[1]));
  for (let i = 0; i < 9; i++) { const w = 7 - i * 0.6; HL(cx - w / 2, cx + w / 2, bt - 4 - i * 2, G[1]); HL(cx - w / 2 + 1, cx + w / 2 - 1, bt - 5 - i * 2, G[2]); }
  VL(cx, bt - 34, bt - 22, G[2]); VL(cx - 1, bt - 30, bt - 22, G[0]);
  env.lights.push({ x: cx, y: bt, r: 30, col: "#ffcf6a", a: 0.35 });
}
function thaiTemple(env, cx, base) {
  RB.cz = 0.34;
  const W = 104, x0 = cx - W / 2, top = base - 44, GOLD = "#f2c44a", GD = "#b88a24", RED = "#b8343a", GRN = "#2f8a5a";
  // platform + white walls
  R(x0 - 8, base - 6, W + 16, 6, (x, y) => (y === base - 6 ? "#fbf4e6" : "#e2d6c2"));
  R(x0, top, W, 38, plaster("#fbf5ea", "#e6dcc8", x0 + W - 20));
  // lower roof
  poly([[x0 - 18, top + 5], [x0 + 6, top - 12], [x0 + W - 6, top - 12], [x0 + W + 18, top + 5]], tiles(top - 12, ["#e86a2a", "#a8401c", "#ff9a52"], cx + 20));
  HL(x0 - 18, x0 + W + 17, top + 5, GRN); HL(x0 - 16, x0 + W + 15, top + 6, GD);
  // gold pillars and red doors
  for (const dx of [-46, -24, 22, 44]) { R(cx + dx - 2, top + 7, 5, 31, (x) => (x === cx + dx - 2 ? "#fff0b8" : x === cx + dx + 2 ? GD : GOLD)); R(cx + dx - 3, top + 7, 7, 2, GD); }
  for (const dx of [-35, 0, 33]) {
    const w = dx ? 8 : 12, h = dx ? 20 : 24, x = cx + dx - w / 2, y = base - 6 - h;
    R(x - 2, y - 3, w + 4, h + 3, GOLD); poly([[x - 3, y - 2], [x + w / 2, y - 8], [x + w + 3, y - 2]], GOLD);
    R(x, y, w, h, (gx) => ((gx - x) % 4 === 3 ? "#7a1e22" : RED)); P(x + w / 2, y - 5, "#fff0b8");
    if (env.lk > 0) env.lights.push({ x: x + w / 2, y: y + h / 2, r: 22, col: "#ffc060", a: 0.3 });
  }
  // tall front gable with green borders and gold serrated trim
  const apex = top - 56, yb = top;
  poly([[cx - W / 2 - 2, yb], [cx, apex], [cx + W / 2 + 2, yb]], tiles(apex, ["#ee7430", "#a8401c", "#ffa45a"], cx));
  for (let s = -1; s <= 1; s += 2) {
    line(cx + s * (W / 2 + 2), yb, cx, apex, GRN); line(cx + s * (W / 2 + 1), yb, cx, apex + 1, GRN);
    for (let k = 0; k < 22; k++) { const t = k / 22, x = cx + s * (W / 2 + 2) * (1 - t), y = yb + (apex - yb) * t; P(x, y - 1, GOLD); if (k % 2) P(x - s, y - 2, GOLD); }
  }
  poly([[cx - W / 2 + 16, yb - 4], [cx, apex + 16], [cx + W / 2 - 16, yb - 4]], (x, y) => ((x + y) % 6 === 0 || (x - y + 600) % 6 === 0 ? GD : (x * 3 + y) % 11 === 0 ? "#fff0b8" : GOLD));
  disc(cx, yb - 18, 4, RED); disc(cx, yb - 18, 2, GOLD);
  // finial + eave hooks
  for (let i = 0; i < 8; i++) P(cx + Math.round(Math.sin(i / 3) * 2), apex - 1 - i, GOLD);
  P(cx + 3, apex - 8, GOLD); P(cx + 4, apex - 7, GOLD);
  for (const s of [-1, 1]) { const ex = cx + s * (W / 2 + 2); P(ex + s, yb - 1, GOLD); P(ex + s * 2, yb - 2, GOLD); P(ex + s * 2, yb - 3, GOLD); }
  if (env.lk > 0) env.lights.push({ x: cx, y: top - 20, r: 60, col: "#ffc860", a: 0.25 });
}
function shophouse(env, x, w, top, o) {
  RB.cz = 0.24;
  const base = 186, ww = Math.floor((w - 14) / 2);
  R(x, top, w, base - top, plaster(o.wall, o.shade, x + w - 6));
  R(x - 1, top - 3, w + 2, 3, o.trim); HL(x - 1, x + w, top - 3, "#ffffff");
  if (o.tank) { R(x + w - 16, top - 11, 10, 8, shadeX(x + w - 16, 10, ["#d8e4f0", "#a8b8cc", "#7a8aa0"])); VL(x + 6, top - 16, top - 3, "#4a4858"); HL(x + 3, x + 9, top - 14, "#4a4858"); }
  // upper floors: shuttered windows with grilles, balconies, AC units and plants
  for (let f = 0; top + 26 + f * 24 < 150; f++) {
    const y = top + 6 + f * 24;
    for (const wx of [x + 5, x + w - 5 - ww]) {
      win(env, wx, y, ww, 13, { frame: "#5a4636" });
      for (let gx = wx + 1; gx < wx + ww - 0.5; gx += 2) FL(gx, y, gx, y + 12.5, "#3a3040");
      for (const gy of [y + 3, y + 9.5]) for (let gx = wx + 1; gx < wx + ww - 1; gx += 2) { F(gx + 0.5, gy, "#3a3040"); F(gx + 1, gy + 0.5, "#3a3040"); F(gx + 1.5, gy, "#3a3040"); }
    }
    R(x + 2, y + 15, w - 4, 1, "#6a5a5a"); FL(x + 2, y + 15, x + w - 2.5, y + 15, "#9a8a8a");
    for (let gx = x + 3; gx < x + w - 3; gx += 1.5) FL(gx, y + 16, gx, y + 18, "#6a5a5a");
    HL(x + 2, x + w - 3, y + 18, "#6a5a5a"); FL(x + 2, y + 19, x + w - 2.5, y + 19, "#000000", 0.18);
    for (let i = 0; i < 4; i++) clump(Math.round(x + 6 + i * ((w - 12) / 3)), y + 14, 2, LEAF);
    if (top + 50 + f * 24 < 150) {
      const ax = x + (f % 2 ? w - 14 : 4);
      R(ax, y + 19, 10, 5, "#eceef2"); FL(ax, y + 19, ax + 9.5, y + 19, "#ffffff"); HL(ax, ax + 9, y + 23, "#b8bcc8");
      for (let i = 0; i < 6; i++) FL(ax + 4.5, y + 19.5 + i * 0.5, ax + 8.5, y + 19.5 + i * 0.5, i % 2 ? "#8a8e9c" : "#c8ccd6");
      for (let i = 0; i < 3; i++) FL(ax + 1, y + 20 + i, ax + 3, y + 20 + i, "#a8acb8");
      FL(ax + 9.5, y + 24, ax + 9.5, y + 27, "#7a7e8c");
    }
    // a washing line with tiny clothes
    if (f === 0 && o.laundry) {
      FL(x + 4, y + 20, x + w - 4, y + 20, "#ffffff", 0.7);
      [["#ff8ab0", 3, 4], ["#7ad0ff", 2.5, 3.5], ["#ffffff", 3, 4.5], ["#ffd36a", 2.5, 3]].forEach(([cc, cw, chh], i) => { const cx = x + 8 + i * ((w - 16) / 3); FR(cx, y + 20.5, cw, chh, cc); FL(cx, y + 20.5 + chh, cx + cw - 0.5, y + 20.5 + chh, darken(cc, 0.25)); });
    }
  }
  // shop sign + striped awning + half-open shutter
  const lit = env.lk > 0;
  if (lit) emissive(() => R(x + 2, 150, w - 4, 9, o.sign)); else R(x + 2, 150, w - 4, 9, o.sign);
  HL(x + 2, x + w - 3, 150, "#ffffff");
  scribble(x + 6, 153, w - 12, o.ink, x);
  if (lit) env.lights.push({ x: x + w / 2, y: 154, r: w * 0.8, col: o.glow, a: 0.35 });
  // scalloped, shaded awning
  const aw = rgb(o.awning), wt = rgb("#ffffff");
  for (let X = x * K; X < (x + w) * K; X++) {
    const u = (X % (4 * K)) / (4 * K), bot = 164 * K + Math.round(Math.sin(u * Math.PI) * 2.4);
    for (let Y = 160 * K; Y <= bot; Y++) {
      const c = Math.floor(X / (4 * K)) % 2 ? wt : aw, v = Y - 160 * K;
      Q(X, Y, v < 1 ? mixc(c, [255, 255, 255], 0.35) : v > 6 ? mixc(c, [30, 10, 30], 0.16) : c);
    }
  }
  FR(x, 165.5, w, 1, "#000000", 0.22);
  R(x + 3, 165, w - 6, 21, (gx, gy, X, Y) => (gy < 172 ? ["#8a909c", "#d4d8e0", "#b4b8c2"][Y % 3] : lit ? (Y % (4 * K) === 0 ? "#f0c890" : "#ffe6b0") : Y % (4 * K) === 0 ? "#3a3448" : "#4a4256"));
  FR(x + 3, 172, w - 6, 0.5, "#6a6e7a");
  if (lit) env.lights.push({ x: x + w / 2, y: 180, r: w * 0.7, col: "#ffc070", a: 0.35 });
  for (let i = 0; i < 6; i++) {
    const bx = Math.round(x + 5 + i * ((w - 12) / 5)), by = 178 + (i % 2) * 2, cc = ["#ff6a5a", "#ffd34a", "#5ac8ff", "#7ad07a", "#ff8fd0", "#ffb04a"][i];
    R(bx, by, 4, 8 - (i % 2) * 2, cc); FL(bx, by, bx + 3.5, by, lighten(cc, 0.4)); FR(bx + 0.5, by + 2, 3, 1.5, "#ffffff"); FL(bx + 3.5, by + 0.5, bx + 3.5, 185.5, darken(cc, 0.25));
  }
  // sign: a bright edge
  FL(x + 2, 158.5, x + w - 2.5, 158.5, darken(o.sign, 0.3));
}
function streetPole(x, top) {
  RB.cz = 0.05;
  R(x - 1, top, 3, 214 - top, (gx) => (gx === x - 1 ? "#c8c4cc" : gx === x + 1 ? "#7a7684" : "#a8a4b0"));
  for (const [y, w] of [[top + 4, 10], [top + 12, 8]]) { HL(x - w, x + w, y, "#4a4656"); for (const s of [-w, -w / 2, w / 2, w]) P(x + s, y - 1, "#d8d4e0"); }
  R(x + 2, top + 26, 6, 9, "#5a5868"); HL(x + 2, x + 7, top + 26, "#7a788a");
}
function cables(points, sags, col, birds = []) {
  for (let k = 0; k < points.length - 1; k++) {
    const [x0, y0] = points[k], [x1, y1] = points[k + 1];
    sags.forEach((s, j) => {
      const n = Math.abs(x1 - x0) * K, cy = (t) => y0 + j * 2 + (y1 - y0) * t + Math.sin(t * Math.PI) * s;
      for (let i = 0; i <= n; i++) { const t = i / n; F(x0 + (x1 - x0) * t, cy(t), col); if (j === 1) F(x0 + (x1 - x0) * t, cy(t) + 0.5, col, 0.35); }
      birds.forEach(([bx, bj]) => {
        if (bj !== j || bx < Math.min(x0, x1) || bx >= Math.max(x0, x1)) return;
        const by = cy((bx - x0) / (x1 - x0));
        ell(bx - 0.5, by - 2.5, 1, 1, "#3a3448"); F(bx - 1, by - 3.5, "#3a3448"); F(bx - 1.5, by - 4, "#3a3448"); F(bx + 1, by - 2, "#3a3448"); F(bx + 1.5, by - 1.5, "#3a3448"); F(bx - 2, by - 3.5, "#ffb03a");
      });
    });
  }
}
function foodCart(env, x, gy) {
  RB.cz = 0.05;
  VL(x + 20, gy - 52, gy - 22, "#5a5668");
  for (let y = 0; y < 12; y++) { const w = 4 + y * 2.2; for (let i = -Math.round(w); i <= Math.round(w); i++) P(x + 20 + i, gy - 62 + y, Math.floor((i + 40) / 5) % 2 ? "#ffffff" : "#ff8a3a"); }
  HL(x - 6, x + 46, gy - 50, "#c8602a");
  R(x, gy - 22, 40, 12, (gx, gy2) => (gy2 === gy - 22 ? "#ffffff" : "#dff2ff"));
  for (let i = 0; i < 5; i++) R(x + 3 + i * 7, gy - 17, 5, 6, ["#ff6a5a", "#ffd34a", "#ffa0c0", "#7ad07a", "#ffb04a"][i]);
  R(x - 2, gy - 10, 44, 3, "#d8dce6"); R(x, gy - 7, 40, 4, "#c0342e"); HL(x, x + 39, gy - 7, "#ff6a5a");
  disc(x + 8, gy - 2, 2, "#2a2838"); disc(x + 32, gy - 2, 2, "#2a2838");
  if (env.lk > 0) { emissive(() => HL(x + 14, x + 26, gy - 23, "#fff4c8")); env.lights.push({ x: x + 20, y: gy - 20, r: 30, col: "#ffc070", a: 0.45 }); }
  for (const sx of [x - 12, x + 46]) { R(sx, gy - 6, 7, 2, "#ff4a5a"); VL(sx + 1, gy - 4, gy - 1, "#c02a3a"); VL(sx + 5, gy - 4, gy - 1, "#c02a3a"); }
  env.steam.push([x + 9, gy - 24], [x + 30, gy - 24]);
}
function spiritHouse(env, x, gy) {
  RB.cz = 0.05;
  R(x - 2, gy - 22, 5, 22, (gx) => (gx === x - 2 ? "#ffffff" : gx === x + 2 ? "#b8b0c0" : "#e8e2ec"));
  R(x - 9, gy - 24, 19, 3, "#c89a2a");
  R(x - 7, gy - 34, 15, 10, "#f4cc52"); R(x - 2, gy - 31, 5, 7, "#b8343a");
  poly([[x - 10, gy - 33], [x + 0.5, gy - 44], [x + 11, gy - 33]], "#c0342e"); line(x - 10, gy - 33, x + 0.5, gy - 44, "#f4cc52"); line(x + 11, gy - 33, x + 0.5, gy - 44, "#f4cc52");
  for (let i = -8; i <= 8; i += 2) P(x + i, gy - 22 + Math.abs(i) * 0.2, i % 4 ? "#ffb02a" : "#ffe04a");
  bulb(env, x, gy - 28, "#ffe8a0", 16, 0.5);
}
function streetLamp(env, x, gy, dir) {
  RB.cz = 0.05;
  R(x - 1, gy - 58, 3, 58, (gx) => (gx === x - 1 ? "#9aa0b0" : "#5a5e6e")); R(x - 3, gy - 4, 7, 4, "#4a4e5e");
  for (let i = 0; i < 12; i++) P(x + dir * i, gy - 58 - Math.round(Math.sin((i / 12) * 1.6) * 4), "#5a5e6e");
  const hx = x + dir * 12;
  R(hx - 4, gy - 59, 9, 3, "#4a4e5e");
  if (env.lk > 0) { emissive(() => HL(hx - 3, hx + 3, gy - 56, "#fff2c0")); env.lights.push({ x: hx, y: gy - 54, r: 30, col: "#ffd890", a: 0.5 }); env.lights.push({ x: hx, y: gy + 4, r: 40, sy: 3, col: "#ffc070", a: 0.3 }); }
  else HL(hx - 3, hx + 3, gy - 56, "#e8e6ee");
}
// vehicles are pre-drawn once per scene + time of day
const TUK = [
  "....RRRRRRRRRRRRRRRRRR....",
  "...RRRRRRRRRRRRRRRRRRRR...",
  "...rrrrrrrrrrrrrrrrrrrrr..",
  "...k........k.......k.G...",
  "...k........k.......kGG...",
  "...k.SSSSS..k.......kGGG..",
  "...k.SSSSS..k.......k.GG..",
  "..BBBBBBBBBBBBBBBBBBBBBBB.",
  "..BbbbbbbbbbbbbbbBBBBBBBBy",
  "..BBBBBBBBBBBBBBBBBBBBBBB.",
  "..ddddddddddddddddddddddd.",
  "...wwww............wwww...",
  "..wWWWWw..........wWWWWw..",
  "..wWccWw..........wWccWw..",
  "...wwww............wwww...",
];
const CAR = [
  "...........TTTT...............",
  "........PPPPPPPPPPPP..........",
  ".......PGGGGGPPGGGGGGP........",
  "......PGGGGGGPPGGGGGGGP.......",
  "..PPPPPPPPPPPPPPPPPPPPPPPPPP..",
  ".PPPPPPPPPPPPPPPPPPPPPPPPPPPPy",
  ".PppppppppppppppppppppppppppPy",
  ".PPPPPPPPPPPPPPPPPPPPPPPPPPPP.",
  ".dddwwwwdddddddddddddwwwwdddd.",
  "...wWWWWw...........wWWWWw....",
  "...wWccWw...........wWccWw....",
  "....wwww.............wwww.....",
];
function stampCanvas(rows, pal) {
  const w = Math.max(...rows.map((r) => r.length)), cv = makeCanvas(w, rows.length), c = cv.getContext("2d");
  rows.forEach((r, j) => [...r].forEach((ch, i) => { if (pal[ch]) { c.fillStyle = pal[ch]; c.fillRect(i, j, 1, 1); } }));
  return cv;
}
function mirrorCanvas(src) { const cv = makeCanvas(src.width, src.height), c = cv.getContext("2d"); c.translate(src.width, 0); c.scale(-1, 1); c.drawImage(src, 0, 0); return cv; }
function makeVehicles(bg) {
  const z = 0.12, k = (h) => bg.col(h, z), lit = bg.lk > 0.4;
  const base = { k: k("#2a2632"), d: k("#2a2632"), w: k("#1a1820"), W: k("#3a3846"), c: k("#c8c8d0"), G: lit ? "#ffe9b0" : k("#9ad8ff"), y: lit ? "#fff6c8" : k("#fff2b0") };
  const tuk = (roof, body) => stampCanvas(TUK, Object.assign({}, base, { R: k(roof[0]), r: k(roof[1]), S: k("#c84a5a"), B: k(body[0]), b: k(body[1]) }));
  const car = (body) => stampCanvas(CAR, Object.assign({}, base, { T: lit ? "#fff07a" : k("#ffe066"), P: k(body[0]), p: k(body[1]), G: k("#8ac8f0") }));
  return [
    tuk(["#2a8ae8", "#1a5ab0"], ["#ffd23a", "#2a8ae8"]), car(["#ff6aa8", "#d84a88"]), tuk(["#3ac86a", "#248a48"], ["#ff6a5a", "#ffffff"]),
    car(["#7ad04a", "#ffd23a"]), car(["#ff9a3a", "#d8702a"]), tuk(["#ff5aa8", "#c83a80"], ["#3a8ae8", "#ffd23a"]),
  ].map((img) => ({ r: img, l: mirrorCanvas(img) }));
}
function makeTrain(bg) {
  const lit = bg.lk > 0.4, k = (h) => bg.col(h, 0.42);
  return [0, 1, 2].map((n) => {
    const W = 40, cv = makeCanvas(W, 13), c = cv.getContext("2d"), f = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    f(1, 0, W - 2, 1, k("#c8ccd8")); f(0, 1, W, 10, k("#f4f6fa"));
    for (let x = 3; x < W - 6; x += 7) f(x, 3, 5, 4, lit ? "#ffeec0" : k("#3a4a6a"));
    f(0, 8, W, 1, k("#3fae6a")); f(0, 9, W, 1, k("#2a6ac8")); f(0, 11, W, 2, k("#5a5e6e"));
    if (n === 2) { c.clearRect(W - 1, 0, 1, 3); c.clearRect(W - 2, 0, 1, 1); f(W - 5, 2, 4, 5, lit ? "#ffeec0" : k("#2a3a5a")); f(W - 1, 8, 1, 2, lit ? "#fff6c8" : k("#ffffff")); }
    return cv;
  });
}

// =====================================================================
// CONCERT STAGE
// =====================================================================
function trussV(x, y0, y1, w) {
  FR(x, y0, 1, y1 - y0, "#c4c8d4"); FR(x + w - 1, y0, 1, y1 - y0, "#8e94a6"); FL(x, y0, x, y1, "#ffffff"); FL(x + w - 0.5, y0, x + w - 0.5, y1, "#6a6e80");
  for (let y = y0; y < y1; y += w / 2) { FL(x + 1, y, x + w - 1, y + w / 2, "#aab0c0"); FL(x + 1, y + w / 2, x + w - 1, y, "#7a8094"); FL(x + 1, y, x + w - 1.5, y, "#8e94a6"); }
}
function trussH(x0, x1, y, h) {
  FR(x0, y, x1 - x0, 1, "#d8dce6"); FR(x0, y + h - 1, x1 - x0, 1, "#8e94a6"); FL(x0, y, x1, y, "#ffffff");
  for (let x = x0; x < x1; x += h / 2) { FL(x, y + h - 1, x + h / 2, y + 1, "#aab0c0"); FL(x, y + 1, x + h / 2, y + h - 1, "#7a8094"); FL(x, y + 1, x, y + h - 1.5, "#8e94a6"); }
}
function speaker(x, y, w, h) {
  R(x, y, w, h, (gx, gy, X, Y) => ((X + Y) % 2 === 0 && (X >> 1) % 2 === 0 ? "#2a2834" : "#1e1c26"));
  FL(x, y, x + w - 0.5, y, "#4a4858"); FL(x, y, x, y + h - 0.5, "#3a3846"); FL(x, y + h - 0.5, x + w - 0.5, y + h - 0.5, "#0e0c14");
  const r = Math.min(w, h) / 2 - 2;
  if (r >= 2) {
    const cx = x + w / 2, cy = y + h / 2;
    fill(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (u, v) => (u - cx) ** 2 + (v - cy) ** 2 <= r * r, (gx, gy, X, Y) => { const d = Math.hypot((X + 0.5) / K - cx, (Y + 0.5) / K - cy) / r; return d > 0.85 ? "#4a4858" : d > 0.7 ? "#2a2834" : d < 0.32 ? "#121018" : (X + Y) % 3 === 0 ? "#3a3848" : "#33313f"; });
    F(cx - r * 0.5, cy - r * 0.6, "#7a788a"); F(cx - r * 0.5 + 0.5, cy - r * 0.6, "#5a5868");
  }
}
function stageScene(env) {
  const evening = env.tod === "dusk" || env.tod === "night";
  // stands full of fans at both sides
  RB.cz = 0.6;
  for (const [x0, x1] of [[0, 40], [440, VW]]) {
    R(x0, 120, x1 - x0, 92, (x, y, X, Y) => { const py = (Y - 120 * K) % (6 * K); return py === 0 ? "#7a7498" : py === 1 ? "#6a6488" : py > 6 * K - 3 ? "#3a3456" : "#4a4466"; });
    for (let row = 0; row < 15; row++) for (let x = x0 + 1; x < x1 - 1; x += 2.5) {
      if (hash(Math.round(x * 2), row) > 0.7) continue;
      const y = 120 + row * 6 + 2.5, col = ["#ff9a3a", "#ffd23a", "#ff7aa8", "#4fe0c8", "#ffffff"][Math.floor(hash(Math.round(x * 2), row + 9) * 5)];
      FR(x - 0.5, y + 1.5, 2, 2, evening ? "#2a2238" : col); ell(x, y, 0, 0, ["#2a1e2e", "#3a2a24", "#4a3428"][Math.floor(hash(x, row) * 3)]);
      if (hash(Math.round(x * 2), row + 3) < 0.4) { const sx = x + (hash(x, row + 5) < 0.5 ? -1 : 1.5); if (evening) emissive(() => { FR(sx, y - 3, 0.5, 3, col); F(sx, y - 3.5, "#ffffff"); }); else FR(sx, y - 3, 0.5, 3, col); }
    }
  }
  // backdrop with a dot grid
  RB.cz = 0.3;
  R(40, 30, 400, 172, (x, y, X, Y) => { const u = X % 6, v = Y % 6; return u === 0 || v === 0 ? "#18113a" : u === 3 && v === 3 ? (hash(X, Y) < 0.08 ? "#8a6ad8" : "#4a3c8a") : y < 120 ? "#261c52" : "#1f1746"; });
  for (const lx of [140, 339]) emissive(() => { for (let y = 40; y < 176; y += 0.5) { const c = ["#ff7ac0", "#b88cff", "#7ad8ff"][Math.floor(y / 9) % 3]; if (Math.floor(y * 2) % 3) { F(lx + 0.5, y, "#ffffff"); F(lx, y, c); F(lx + 1, y, c); } F(lx - 0.5, y, c, 0.35); F(lx + 1.5, y, c, 0.35); } });
  neonHeart(env, 98, 150, 8, "#ff6ab4"); neonHeart(env, 382, 150, 8, "#6ad8ff");
  for (const [sx2, sy2, col] of [[60, 136, "#ffe066"], [420, 136, "#ffe066"], [128, 132, "#b88cff"], [352, 132, "#b88cff"]]) emissive(() => { HL(sx2 - 2, sx2 + 2, sy2, col); VL(sx2, sy2 - 2, sy2 + 2, col); });
  emissive(() => R(150, 146, 180, 3, vgrad(146, 149, ["#ff7ac0", "#b88cff"], 2)));
  // main LED screen + side screens (pictures are animated on top)
  R(146, 36, 188, 106, "#2a2838"); HL(146, 333, 36, "#4a4858");
  emissive(() => R(150, 40, 180, 98, "#0c0a18"));
  for (const sx of [64, 346]) { R(sx - 2, 54, 72, 64, "#2a2838"); emissive(() => R(sx, 56, 68, 60, "#0c0a18")); }
  env.lights.push({ x: 240, y: 90, r: 150, sy: 1.4, col: "#c86aff", a: 0.22 });
  // hanging line-array speakers
  for (const sx of [44, 422]) for (let i = 0; i < 6; i++) speaker(Math.round(sx + (sx < 240 ? i * 0.6 : -i * 0.6)), 32 + i * 9, 14, 8);
  // riser with an LED edge
  RB.cz = 0.2;
  R(110, 178, 260, 22, (x, y) => (y === 178 ? "#6a5a9a" : x % 3 === 0 && y % 3 === 0 ? (hash(x, y) < 0.5 ? "#5a3a8a" : "#3a4a8a") : y < 190 ? "#2a2250" : "#241c46"));
  emissive(() => { for (let x = 110; x < 370; x++) P(x, 179, ["#ff7ac0", "#b88cff", "#7ad8ff"][Math.floor(x / 6) % 3]); });
  // truss frame + par cans
  RB.cz = 0.16;
  trussH(24, 456, 16, 10); trussV(24, 16, 212, 10); trussV(446, 16, 212, 10);
  env.pars = [];
  for (let i = 0; i < 10; i++) {
    const x = 58 + i * 40, col = ["#ff6ab0", "#6ad8ff", "#ffe066", "#b08cff", "#ff8a5a"][i % 5];
    R(x - 3, 26, 7, 6, "#1e1c26"); VL(x, 25, 26, "#4a4858");
    for (const dx of [-1, 0, 1]) bulb(env, x + dx, 32, col, dx ? 6 : 20, dx ? 0.3 : 0.55);
    env.pars.push([x, 33, col]);
  }
  for (const sx of [36, 410]) for (let i = 0; i < 3; i++) speaker(sx, 160 + i * 17, 34, 16);
  // glossy stage floor with the screen's reflection
  RB.cz = 0.04;
  R(0, 200, VW, 70, (x, y) => {
    const board = (y - 200) % 9 === 0, refl = x > 160 && x < 320 && y < 236 && bay(x, y) < 0.35 * (1 - (y - 200) / 36);
    return refl ? "#6a3a8a" : board ? "#221a38" : y < 230 ? "#342a58" : "#2e2650";
  });
  // glossy streaks: reflections of the lights and the stage edge
  for (let i = 0; i < 10; i++) { const x = 58 + i * 40, col = ["#ff6ab0", "#6ad8ff", "#ffe066", "#b08cff", "#ff8a5a"][i % 5]; for (let y = 202; y < 262; y += 0.5) if (hash(i, Math.floor(y * 2)) < 0.75 - (y - 202) / 80) F(x + Math.sin(y * 0.8 + i) * 0.5, y, col, 0.5 - (y - 202) / 150); }
  for (let y = 201; y < 262; y += 9) FL(0, y + 0.5, VW, y + 0.5, "#4a3e74", 0.6);
  for (let y = 201; y < 262; y += 9) for (let x = 0; x < VW; x++) if (hash(x >> 3, y) < 0.08) P(x, y + 1, "#3e3460");
  for (const [lx, col] of [[120, "#ff6ab4"], [240, "#b88cff"], [360, "#6ad8ff"]]) env.lights.push({ x: lx, y: 232, r: 70, sy: 3, col, a: 0.4 });
  env.screen = [150, 40, 180, 98];
  env.sideScreens = [[64, 56, 68, 60], [346, 56, 68, 60]];
}
function neonHeart(env, cx, cy, s, col) {
  const inside = (x, y) => { const u = (x - cx) / s, v = -(y - cy) / s + 0.2; return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0; };
  emissive(() => { for (let y = cy - 2 * s; y <= cy + 2 * s; y++) for (let x = cx - 2 * s; x <= cx + 2 * s; x++) if (inside(x, y) && (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1))) P(x, y, col); });
  env.lights.push({ x: cx, y: cy, r: s * 3.5, col, a: 0.4 });
}
function stripeCanvas(w, h, a, b) {
  const cv = makeCanvas(w + 12, h), c = cv.getContext("2d");
  c.fillStyle = b; c.fillRect(0, 0, w + 12, h); c.fillStyle = a;
  for (let y = 0; y < h; y++) for (let x = -(y >> 1) % 12 - 12; x < w + 12; x += 12) c.fillRect(x + (y >> 1), y, 5, 1);
  return cv;
}

// =====================================================================
// THAI BEACH
// =====================================================================
// limestone sea stacks with jungle on top
function karst(env, cx, base, w, h, seed) {
  const r = rng(seed), top = base - h, rows = [];
  for (let Y = top * K; Y < base * K; Y++) {
    const y = Y / K, t = (y - top) / h;
    let half = (w / 2) * (t < 0.22 ? Math.sqrt(t / 0.22) * 0.92 : 1 - (t - 0.22) * 0.12) * (1 + Math.sin(y / 6 + seed) * 0.05);
    if (t > 0.88) half *= 0.9;
    if (Y % K === 0) rows.push([y, half]);
    for (let X = Math.round((cx - half) * K); X <= Math.round((cx + half) * K); X++) {
      const u = (X / K - cx) / half, streak = hash(X >> 2, seed) > 0.72 && hash(X, Y >> 4) > 0.3, crev = hash(X >> 1, seed + 3) > 0.9 && hash(X, Y >> 3) > 0.45;
      const edge = u < -0.6 + (bay(X, Y) - 0.5) * 0.1;
      Q(X, Y, crev ? "#5e5244" : edge ? (hash(X, Y) < 0.1 ? "#d6c6a6" : "#e6d6b6") : u > 0.55 ? (streak ? "#6e604e" : "#8c7c64") : streak ? "#9a8a70" : t > 0.86 ? "#8a7a66" : hash(X, Y >> 1) < 0.06 ? "#b4a284" : "#c6b494");
    }
  }
  for (let i = 0; i < w / 3; i++) { const [y, half] = rows[Math.floor(r() * rows.length * 0.3)]; clump(Math.round(cx + (r() * 2 - 1) * half * 0.9), y, 2 + Math.floor(r() * 4), LEAF); }
  for (let i = 0; i < w / 6; i++) { const [y, half] = rows[Math.floor(rows.length * (0.3 + r() * 0.45))]; clump(Math.round(cx + (r() < 0.5 ? -1 : 1) * half * (0.6 + r() * 0.35)), y, 1 + Math.floor(r() * 3), LEAF); }
  for (let i = 0; i < 8; i++) { const vx = cx + (r() * 2 - 1) * w * 0.4, vy = rows[Math.floor(rows.length * 0.2)][0], len = 6 + r() * 14; for (let k = 0; k < len; k += 0.5) F(vx + Math.sin(k / 3 + i) * 0.8, vy + k, k % 2 ? "#3f9a44" : "#6cc256"); }
  for (let X = Math.round((cx - w / 2 - 2) * K); X <= (cx + w / 2 + 2) * K; X++) if (hash(X, seed) > 0.25) { Q(X, base * K, "#e6f8ff"); if (hash(X, seed + 1) > 0.6) Q(X, base * K + 1, "#bfe8f8"); }
}
function beachShack(env, x, gy) {
  RB.cz = 0.08;
  const BB = ["#e8cc7a", "#c8a050", "#9a7434"];
  for (const px2 of [x + 2, x + 40, x + 78]) R(px2, gy - 52, 4, 52, (gx, gy2) => (gy2 % 7 === 0 ? BB[2] : gx === px2 ? BB[0] : BB[1]));
  R(x + 4, gy - 22, 76, 22, (gx, gy2, X, Y) => { const u = (X - x * K) % (4 * K); return u === 0 ? BB[2] : u === 1 ? BB[0] : hash(X >> 1, Y >> 3) < 0.12 ? "#b8904a" : (Y + X) % 11 === 0 ? "#d8b464" : BB[1]; });
  R(x + 1, gy - 25, 82, 3, "#8a5a34"); HL(x + 1, x + 82, gy - 25, "#b07a46");
  for (const [cx, col] of [[x + 16, "#7ac850"], [x + 30, "#ff8ab0"], [x + 62, "#ffd04a"]]) { disc(cx, gy - 29, 3, "#8a5a2a"); disc(cx - 1, gy - 30, 1, "#b07a46"); VL(cx + 2, gy - 36, gy - 30, col); }
  poly([[x - 10, gy - 48], [x + 10, gy - 70], [x + 74, gy - 70], [x + 94, gy - 48]], (gx, gy2, X, Y) => {
    const st = hash(X, Y >> 3), lay = (Y - (gy - 70) * K) % 10;
    return lay === 0 ? "#a07a3a" : st < 0.18 ? "#b08440" : st > 0.85 ? "#f0d080" : Y > (gy - 52) * K ? "#c89a52" : lay < 3 ? "#e8c878" : "#dcb464";
  });
  for (let i = x - 10; i < x + 94; i += 0.5) FL(i, gy - 49, i + (hash(i * 2, 5) - 0.5), gy - 46 + hash(i * 2, 3) * 2, hash(i * 2, 7) < 0.5 ? "#b08a46" : "#d8b060");
  R(x + 18, gy - 64, 48, 10, "#7a4a2a"); R(x + 19, gy - 63, 46, 8, "#a8683a");
  stringLights(env, x - 8, gy - 47, x + 92, gy - 47, 4, ["#ffd36a", "#ff7ab0", "#7ad8ff", "#a8ff7a"]);
}
function umbrella(env, x, gy) {
  RB.cz = 0.06;
  for (const lx of [x - 44, x + 22]) { R(lx, gy - 8, 24, 3, "#ffffff"); R(lx + (lx < x ? 0 : 21), gy - 14, 3, 7, "#ffffff"); line(lx + 2, gy - 5, lx + 2, gy, "#b8b0c0"); line(lx + 21, gy - 5, lx + 21, gy, "#b8b0c0"); }
  line(x, gy, x + 6, gy - 46, "#e8e2d6");
  const cx = x + 6, cy = gy - 46;
  for (let Y = (cy - 10) * K; Y <= (cy + 3) * K; Y++) {
    const y = Y / K - cy, w = Math.sqrt(Math.max(0, 1 - (y / 11) ** 2)) * 26.5;
    for (let X = Math.round((cx - w) * K); X <= Math.round((cx + w) * K); X++) {
      const i = X / K - cx, seg = Math.floor((Math.atan2(y + 12, i) * 8) / Math.PI), u = ((Math.atan2(y + 12, i) * 8) / Math.PI) % 1;
      if (y > 2 && Math.abs(Math.sin(i / 26.5 * Math.PI * 4.5)) * 2 < y - 2) continue;
      const base = seg % 2 ? "#ffffff" : "#2ac0c0", light = -i * 0.03 - y * 0.06;
      Q(X, Y, u < 0.08 ? darken(base, 0.12) : light > 0.45 ? lighten(base, 0.35) : light < -0.3 ? darken(base, 0.14) : base);
    }
  }
}
function sandcastle(x, gy) {
  RB.cz = 0.04;
  const S = ["#f6e0a8", "#e0c07e", "#c49a5c"];
  R(x - 10, gy - 6, 21, 6, shadeX(x - 10, 21, S)); R(x - 6, gy - 12, 13, 6, shadeX(x - 6, 13, S)); R(x - 3, gy - 17, 7, 5, shadeX(x - 3, 7, S));
  for (const [tx, ty] of [[x - 10, gy - 7], [x - 6, gy - 13], [x + 8, gy - 7], [x + 4, gy - 13]]) { P(tx, ty, S[0]); P(tx + 2, ty, S[1]); }
  VL(x, gy - 25, gy - 17, "#7a5a3a"); R(x + 1, gy - 25, 5, 3, "#ff5a7a");
  P(x + 14, gy - 1, "#ff7ab0"); P(x + 15, gy - 1, "#ff7ab0"); P(x + 14, gy - 2, "#ffb0d0");
}
// long-tail boat (dir 1 = bow on the right)
function drawLongtail(c, x, y, s, bg, t, ph, dir) {
  const L = Math.round(46 * s), z = 0.3;
  const W1 = bg.col("#c8884a", z), W2 = bg.col("#9a5e34", z), W3 = bg.col("#6e3e22", z), CAN = bg.col("#3a8ad8", z), CAN2 = bg.col("#6ab0f0", z), DARK = bg.col("#2a2632", z);
  y += Math.round(Math.sin(t / 700 + ph));
  const X = (i) => (dir > 0 ? x + i : x + L - i);
  for (let i = 0; i <= L; i++) {
    const rise = Math.max(0, i / L - 0.72) ** 2 * 90 * s, top = Math.round(y - 4 - rise);
    px(c, X(i), top, 1, 1, W1); px(c, X(i), top + 1, 1, Math.max(1, y - top - 2), W2); px(c, X(i), y - 1, 1, 1, W3);
  }
  const by = Math.round(y - 4 - 0.28 ** 2 * 90 * s);
  ["#ff5a8a", "#ffd34a", "#5ad07a"].forEach((col, k) => px(c, X(L - 1 - k), by + 1 + k, 1, 2, bg.col(col, z)));
  const c0 = Math.round(L * 0.26), c1 = Math.round(L * 0.62), ct = y - Math.round(12 * s);
  px(c, X(c0), ct, 1, y - 4 - ct, DARK); px(c, X(c1), ct, 1, y - 4 - ct, DARK);
  const cx0 = Math.min(X(c0 - 1), X(c1 + 1));
  px(c, cx0, ct - 1, c1 - c0 + 3, 1, CAN2); px(c, cx0, ct, c1 - c0 + 3, 2, CAN);
  px(c, dir > 0 ? x + 1 : x + L - 4, y - 7, 4, 3, DARK);
  for (let k = 0; k < 9; k++) px(c, X(2 - k), y - 4 + k * 0.5, 1, 1, DARK);
  if (Math.sin(t / 300 + ph) > 0.2) px(c, dir > 0 ? X(-7) : X(-7) - 2, y, 3, 1, bg.col("#ffffff", z), 0.7);
}

// =====================================================================
// COZY CAFE
// =====================================================================
const CAFE = {
  dawn: { amb: [1, 0.95, 0.94], tint: ["#ffb08a", 0.05], fog: "#f8e0d0", fogAmt: 0.2, lk: 0.6, charAmb: [1, 0.97, 0.96] },
  day: { amb: [1, 1, 1], tint: null, fog: "#fff4e4", fogAmt: 0.2, lk: 0.3, charAmb: [1, 1, 1] },
  dusk: { amb: [0.95, 0.86, 0.85], tint: ["#ff8a5a", 0.07], fog: "#f0c8b0", fogAmt: 0.2, lk: 0.85, charAmb: [1, 0.93, 0.91] },
  night: { amb: [0.72, 0.66, 0.76], tint: ["#3a2a6a", 0.06], fog: "#3a3050", fogAmt: 0.2, lk: 1, charAmb: [0.88, 0.84, 0.92] },
};
function pendantLamp(env, x, len) {
  VL(x, 0, len, "#3a3040");
  poly([[x - 7, len + 8], [x - 3, len], [x + 4, len], [x + 8, len + 8]], (gx) => (gx < x - 2 ? "#f2c870" : gx > x + 3 ? "#a8782a" : "#d8a848"));
  bulb(env, x, len + 9, "#fff2c0", 56, 0.42);
}
function cafeScene(env) {
  // the street outside the window (sky layer, so graded by hand)
  const og = (hex) => gradeHex(hex, env.T, 0.45);
  for (let i = 0; i < 7; i++) {
    const bx = 150 + i * 22, top = 104 + Math.round(hash(i, 4) * 16);
    R(bx, top, 20, 40, (gx) => (gx > bx + 14 ? og("#9aa4c8") : og("#b8c2e0")));
    for (let yy = top + 3; yy < 140; yy += 5) for (let xx = bx + 3; xx < bx + 18; xx += 4) P(xx, yy, env.T.lights > 0 && hash(xx, yy) < 0.4 * env.T.lights ? "#ffe6a0" : og("#8a94b8"));
  }
  for (let i = 0; i < 9; i++) clump(150 + i * 18, 128 + (i % 2) * 3, 8, LEAF.map(og));
  endSky(env);
  // wall with tiny polka hearts, wood wainscot
  RB.cz = 0.1;
  const [wx, wy, ww, wh] = [150, 38, 140, 98];
  const HEART5 = ["0101", "1111", "1111", "0110"];
  R(0, 0, VW, 200, (x, y, X, Y) => {
    if (x >= wx && x < wx + ww && y >= wy && y < wy + wh) return null;
    if (y < 6) return Y === 6 * K - 1 ? "#5a3820" : Y === 6 * K - 2 ? "#6a4228" : Y % 4 === 0 ? "#7a4e30" : "#8a5a38";
    if (y < 150) {
      // wallpaper: thin stripes + tiny pink hearts
      const u = X % (14 * K), v = Y % (14 * K), hu = (X + 7 * K) % (14 * K) - 12, hv = (Y + 7 * K) % (14 * K) - 12;
      if (hu >= 0 && hu < 4 && hv >= 0 && hv < 4 && HEART5[hv][hu] === "1") return hv === 0 ? "#ffd0dc" : "#f6a4bc";
      if (u === 0) return "#ecd4b4"; if (u === 1) return "#fbf0dc";
      return Y > 140 * K ? "#f2e0c4" : "#f8e8cf";
    }
    // wainscot: framed panels with bevels and wood grain
    const p = X % (40 * K), q = Y - 150 * K;
    if (q < 2) return q === 0 ? "#e0aa74" : "#c8925e";
    if (q >= 44 * K) return "#6a4228";
    if (p < 2 * K) return p === 0 ? "#6a4228" : "#8a5a38";
    if (q < 4) return "#8a5a38";
    const inPanel = p >= 4 * K && p < 38 * K && q >= 7 * K && q < 42 * K;
    if (!inPanel) return p === 2 * K || q === 4 ? "#d8a06e" : hash(X >> 3, Y) < 0.1 ? "#b47c50" : "#c8925e";
    if (p === 4 * K || q === 7 * K) return "#7a4e30";
    if (p === 38 * K - 1 || q === 42 * K - 1) return "#d8a06e";
    return (Y + Math.floor(Math.sin(X / 9) * 2)) % 7 === 0 ? "#9a6640" : "#a8724a";
  });
  // window frame, mullions, sill + little plants
  R(wx - 4, wy - 4, ww + 8, 4, "#8a5a38"); R(wx - 4, wy + wh, ww + 8, 4, "#8a5a38"); R(wx - 4, wy, 4, wh, "#8a5a38"); R(wx + ww, wy, 4, wh, "#8a5a38");
  R(wx + ww / 2 - 1, wy, 3, wh, "#8a5a38"); R(wx, wy + 46, ww, 3, "#8a5a38");
  HL(wx - 4, wx + ww + 3, wy - 4, "#b07a4e");
  // frame bevels: light on the top/left edges, dark on the bottom/right
  FL(wx - 0.5, wy, wx - 0.5, wy + wh, "#5a3820"); FL(wx + ww, wy, wx + ww, wy + wh, "#b07a4e"); FL(wx, wy - 0.5, wx + ww, wy - 0.5, "#5a3820"); FL(wx, wy + wh, wx + ww, wy + wh, "#b07a4e");
  FL(wx + ww / 2 - 1, wy, wx + ww / 2 - 1, wy + wh, "#b07a4e"); FL(wx + ww / 2 + 1.5, wy, wx + ww / 2 + 1.5, wy + wh, "#5a3820");
  FL(wx, wy + 46, wx + ww, wy + 46, "#b07a4e"); FL(wx, wy + 48.5, wx + ww, wy + 48.5, "#5a3820");
  // glass glints
  for (const [gx0, gy0] of [[wx + 8, wy + 6], [wx + ww / 2 + 8, wy + 6], [wx + 8, wy + 54], [wx + ww / 2 + 8, wy + 54]]) { FL(gx0, gy0 + 10, gx0 + 10, gy0, "#ffffff", 0.45); FL(gx0 + 3, gy0 + 10, gx0 + 13, gy0, "#ffffff", 0.25); }
  R(wx - 8, wy + wh + 4, ww + 16, 4, "#c8925e"); HL(wx - 8, wx + ww + 7, wy + wh + 4, "#e0b080");
  for (let i = 0; i < 5; i++) plantPot(wx + 6 + i * 28, wy + wh + 4, 8, 6, 3);
  // curtains + rod + string lights
  HL(wx - 18, wx + ww + 17, wy - 8, "#6a4228"); HL(wx - 18, wx + ww + 17, wy - 7, "#8a5a38");
  for (const cx0 of [wx - 16, wx + ww + 4]) for (let y = wy - 6; y < wy + wh + 14; y++) {
    const tie = y > wy + 60, w = tie ? 8 + Math.round((y - wy - 60) * 0.12) : 12;
    const x0 = cx0 < wx ? cx0 : cx0 + 12 - w;
    for (let i = 0; i < w * K; i++) {
      const ph = (i + (cx0 < wx ? 0 : 2)) % 8;
      Q(x0 * K + i, y * K, ph === 0 ? "#d8607e" : ph < 2 ? "#ec7c9a" : ph < 4 ? "#ff98b4" : ph < 6 ? "#ffb4c8" : "#ffd0dc");
      Q(x0 * K + i, y * K + 1, ph === 0 ? "#d8607e" : ph < 2 ? "#ec7c9a" : ph < 4 ? "#ff98b4" : ph < 6 ? "#ffb4c8" : "#ffd0dc");
    }
  }
  R(wx - 16, wy + 58, 12, 3, "#ffd36a"); R(wx + ww + 4, wy + 58, 12, 3, "#ffd36a");
  stringLights(env, wx - 4, wy - 3, wx + ww + 4, wy - 3, 6, ["#ffe08a", "#ffb0c8", "#a8e8ff"], 7);
  // neon sign plate (text is drawn by the sign layer) + a cat clock
  R(16, 56, 110, 40, "#3a2a3a"); R(17, 57, 108, 38, "#2a1e2c");
  env.lights.push({ x: 71, y: 76, r: 70, col: "#ff5aa8", a: 0.35 });
  poly([[62, 24], [64, 14], [70, 21]], "#8a5a38"); poly([[72, 21], [78, 14], [80, 24]], "#8a5a38");
  disc(71, 30, 11, "#8a5a38"); disc(71, 30, 9, "#fffaf0");
  for (let h = 0; h < 12; h++) { const a = (h / 12) * Math.PI * 2; P(71 + Math.round(Math.sin(a) * 7), 30 - Math.round(Math.cos(a) * 7), h % 3 ? "#e0c8a8" : "#a8784a"); }
  env.clock = [71, 30];
  // framed doodles of the four mascots' colours
  for (const [fx, col] of [[30, "#ffb054"], [58, "#ffd23a"], [86, "#ff9ac8"], [114, "#8eecd8"]]) { R(fx - 1, 108, 18, 22, "#8a5a38"); R(fx + 1, 110, 14, 18, "#fffaf0"); disc(fx + 8, 119, 4, col); P(fx + 6, 118, "#231a2e"); P(fx + 10, 118, "#231a2e"); }
  // hanging plant in the corner
  VL(8, 0, 14, "#5a4636"); plantPot(2, 24, 12, 8, 5);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 10 + k * 5; i++) P(3 + k * 3 + Math.sin(i / 3 + k) * 1.2, 24 + i, i % 3 ? LEAF[2] : LEAF[1]);
  // armchair + monstera
  RB.cz = 0.06;
  plantPot(8, 212, 18, 18, 10);
  const AR = ["#ffb6c8", "#f28aa6", "#c86a86"];
  R(44, 162, 54, 30, shadeX(44, 54, AR)); ell(71, 164, 27, 6, AR[0]);
  R(38, 178, 12, 26, shadeX(38, 12, AR)); R(92, 178, 12, 26, shadeX(92, 12, AR)); R(48, 190, 46, 12, shadeX(48, 46, AR)); HL(48, 93, 190, "#ffd0dc");
  for (const lx of [41, 100]) VL(lx, 204, 212, "#6a4228");
  R(60, 180, 20, 10, "#fff4d6"); HL(60, 79, 180, "#ffffff");
  // window table + chairs
  const tc = 220;
  for (const [cx0, dir] of [[tc - 34, -1], [tc + 34, 1]]) { R(cx0 - 6, 168, 12, 3, "#8a5a38"); VL(cx0 + dir * 5, 168, 194, "#6a4228"); R(cx0 - 7, 192, 14, 3, "#b07a4e"); VL(cx0 - 6, 195, 212, "#6a4228"); VL(cx0 + 6, 195, 212, "#6a4228"); }
  ell(tc, 180, 26, 4, (x, y) => (y < 179 ? "#d8a06a" : "#b07a4e")); R(tc - 1, 184, 3, 26, "#6a4228"); ell(tc, 211, 9, 2, "#5a3a24");
  R(tc - 14, 172, 6, 6, "#ffffff"); P(tc - 12, 174, "#ff6a9a"); P(tc - 13, 174, "#ff6a9a"); VL(tc - 8, 173, 175, "#ffffff");
  poly([[tc + 6, 177], [tc + 18, 177], [tc + 6, 171]], "#ffc0d6"); HL(tc + 6, tc + 12, 171, "#ff6a8a"); P(tc + 7, 170, "#ff3a5a");
  env.steam.push([tc - 11, 170]);
  // counter, espresso machine, cake case, register
  RB.cz = 0.12;
  R(306, 158, VW - 306, 54, (x, y) => (y > 205 ? "#5a3a24" : (x - 306) % 6 === 0 ? "#8a5a38" : (x - 306) % 6 === 1 ? "#c8925e" : "#a8724a"));
  R(302, 152, VW - 302, 6, (x, y) => (y === 152 ? "#ffffff" : y === 157 ? "#c8bcb0" : hash(x >> 2, y) < 0.15 ? "#e2d8cc" : "#f2ebe2"));
  const ex = 316;
  R(ex, 120, 38, 32, shadeX(ex, 38, ["#eef0f6", "#c8ccd8", "#8e94a6"])); R(ex - 2, 118, 42, 3, "#a8aebe");
  for (let i = 0; i < 4; i++) R(ex + 3 + i * 9, 113, 6, 5, ["#ffffff", "#ffc0d6", "#ffffff", "#c8f0e8"][i]);
  R(ex + 5, 134, 8, 4, "#2a2632"); R(ex + 24, 134, 8, 4, "#2a2632"); HL(ex + 1, ex + 7, 138, "#2a2632"); HL(ex + 22, ex + 30, 138, "#2a2632");
  R(ex + 4, 148, 30, 4, "#6a6e7e"); P(ex + 18, 126, "#ff3a4a"); R(ex + 8, 142, 4, 5, "#ffffff"); R(ex + 26, 142, 4, 5, "#ffffff");
  env.steam.push([ex + 10, 140], [ex + 28, 140]);
  const kx = 370;
  R(kx, 126, 60, 26, (x, y) => (y === 126 || x === kx || x === kx + 59 ? "#ffffff" : y === 139 ? "#d8e8f0" : "#e6f4fa"));
  [["#ffc0d6", "#ff6a8a"], ["#ffe48a", "#ffb03a"], ["#a8724a", "#6a4228"], ["#c8f0d8", "#7ad0a0"]].forEach(([a, b], i) => {
    poly([[kx + 4 + i * 14, 137], [kx + 14 + i * 14, 137], [kx + 4 + i * 14, 131]], a); HL(kx + 4 + i * 14, kx + 9 + i * 14, 131, b);
    R(kx + 5 + i * 14, 146, 8, 5, b); ell(kx + 9 + i * 14, 145, 4, 2, a); P(kx + 9 + i * 14, 142, "#ff3a5a");
  });
  R(442, 138, 24, 14, "#3a3646"); R(445, 140, 18, 8, env.lk > 0.5 ? "#9ad8ff" : "#5a7a9a"); R(450, 148, 8, 4, "#5a5668");
  // chalkboard menu + shelves with jars, mugs, books
  RB.cz = 0.14;
  R(310, 22, 62, 72, "#8a5a38"); R(313, 25, 56, 66, "#2e3a34");
  for (let i = 0; i < 6; i++) { scribble(318, 42 + i * 8, 34, ["#ffffff", "#ffd0e0", "#d0f0ff"][i % 3], i + 4); P(358, 43 + i * 8, "#ffd36a"); P(360, 43 + i * 8, "#ffd36a"); }
  for (const sy of [58, 94]) {
    R(382, sy, 96, 3, "#a8724a"); HL(382, 477, sy, "#c8925e");
    for (let i = 0; i < 8; i++) {
      const ix = 386 + i * 11, kind = (i + sy) % 4;
      if (kind === 0) { R(ix, sy - 9, 7, 9, "#dff2ff"); R(ix + 1, sy - 6, 5, 6, ["#ff9a5a", "#ffd34a", "#a86a3a"][i % 3]); R(ix, sy - 10, 7, 1, "#b8865a"); }
      else if (kind === 1) { R(ix, sy - 6, 6, 6, ["#ff8ab0", "#7ad8ff", "#ffd36a", "#8eecd8"][i % 4]); VL(ix + 6, sy - 5, sy - 3, "#ffffff"); }
      else if (kind === 2) plantPot(ix, sy, 6, 5, 3);
      else for (let b = 0; b < 3; b++) R(ix + b * 2, sy - 9 + (b % 2), 2, 9 - (b % 2), ["#c84a5a", "#4a7ac8", "#e8b84a"][b]);
    }
  }
  pendantLamp(env, 220, 8); pendantLamp(env, 402, 16); pendantLamp(env, 456, 22);
  // wooden floor + rug
  RB.cz = 0.02;
  R(0, 200, VW, 70, (x, y, X, Y) => {
    const ry = Y - 200 * K, row = Math.floor(ry / (7 * K)), py = ry - row * 7 * K, off = (row * 37) % 60, px2 = (X + off * K) % (60 * K), plank = Math.floor((X + off * K) / (60 * K));
    if (py === 7 * K - 1 || px2 === 0) return "#6a4228";
    if (py === 7 * K - 2 || px2 === 60 * K - 1) return "#9a6440";
    if (py === 0 || px2 === 1) return "#e0aa74";
    const tone = hash(plank, row) < 0.5, grain = Math.sin(X * 0.06 + plank * 3 + Math.sin(X * 0.013 + row) * 3 + py * 0.9);
    if (grain > 0.93) return tone ? "#a8703f" : "#9c6a40";
    if (hash(plank * 7, row) < 0.25 && Math.hypot((X - ((plank * 60 - off + 20 + hash(plank, row + 3) * 20) * K)) * 0.6, py - 7) < 2.2) return "#7a4e30";
    return tone ? "#c08654" : "#b47a4a";
  });
  ell(232, 240, 76, 14, (x, y, X, Y) => {
    const u = ((X + 0.5) / K - 232.5) / 76.5, v = ((Y + 0.5) / K - 240.5) / 14.5, d = u * u + v * v;
    if (d > 0.86) return "#f088a8"; if (d > 0.8) return "#ff98b4"; if (d > 0.74) return "#fff0f4";
    if (d > 0.7) return "#ff98b4";
    const a = Math.abs((X % 16) - 8) + Math.abs(((Y * 2) % 16) - 8);
    return a === 6 ? "#ffe0e8" : a < 2 ? "#ff9ab4" : "#ffc2d2";
  });

  // daylight falling through the window onto the floor
  const sun = { dawn: 0.6, day: 1, dusk: 0.45, night: 0 }[env.tod];
  if (sun > 0) for (let y = 204; y < 252; y++) { const s = (y - 204) * 0.7; for (let x = Math.round(wx - 6 + s); x < wx + ww + 6 + s; x++) PA(x, y, "#fff4c8", 0.16 * sun * (1 - (y - 204) / 60)); }
  env.motes = sun > 0 ? [wx, wy, ww] : null;
}

// =====================================================================
const SCENES = {
  city: {
    name: "BANGKOK",
    walk: [GROUND_TOP + 2, GROUND_BOT],
    draw(env) {
      const T = env.T;
      paintSky(env, 190, 5, { sunrise: [205, 70], sunset: [208, 84], sun: [446, 30], moon: [452, 30] });
      cloud(70, 44, 64, 4, T.cloud); cloud(350, 26, 56, 9, T.cloud);
      endSky(env);
      // layer 1: skyline, mall, BTS track (the train runs in front of this)
      cityskyline(env); mall(env); skytrainTrack(env);
      // layer 2: temple, shophouses, road (cars drive in front of this)
      RB.layer = 2;
      thaiTemple(env, 70, 186); chedi(env, 150, 186);
      shophouse(env, 168, 58, 98, { wall: "#f6c8a8", shade: "#d8a688", trim: "#e88a6a", sign: "#ffe46a", ink: "#c0342e", glow: "#ffd86a", awning: "#2ab07a", tank: true });
      shophouse(env, 228, 58, 90, { wall: "#bfe4dc", shade: "#98c4bc", trim: "#5aa89a", sign: "#ff6a9a", ink: "#ffffff", glow: "#ff6aa8", awning: "#ff5a5a", laundry: true });
      RB.cz = 0.12;
      R(0, 186, VW, 26, (x, y, X, Y) => {
        if (Y === 186 * K) return "#8a8898"; if (Y === 186 * K + 1) return "#5a5868";
        if (y === 198 && x % 16 < 8) return Y === 198 * K ? "#fffaf0" : "#e4dfd6";
        if (Y === 208 * K + 1 && x % 6 < 4) return "#d8d0b0";
        const n = hash(X, Y);
        return n < 0.035 ? "#5c5a6e" : n > 0.975 ? "#3c3a48" : y < 192 ? "#4a4858" : y > 205 ? "#46444f" : "#504e60";
      });
      for (const [ox, oy] of [[86, 203], [262, 194], [410, 205]]) ell(ox, oy, 5, 1, "#44424e");
      // layer 3: sidewalk + street furniture (in front of the cars)
      RB.layer = 3; RB.cz = 0.03;
      R(0, 210, VW, 60, (x, y, X, Y) => {
        if (y < 212) return Y === 210 * K ? "#ffffff" : Y === 210 * K + 1 ? "#ece4da" : Y === 212 * K - 1 ? "#7e7270" : "#aa9e98";
        if (y >= 216 && y < 220) { const ty = Y - 216 * K; return ty === 0 ? "#ffe680" : ty === 4 * K - 1 ? "#c89a28" : X % 4 === 1 && ty % 4 === 2 ? "#ffe890" : X % 4 === 2 && ty % 4 === 3 ? "#d0a030" : "#f2c84a"; }
        const ry = Y - 212 * K, row = Math.floor(ry / (8 * K)), py = ry - row * 8 * K, tx = Math.floor(X / (12 * K)), pxx = X - tx * 12 * K;
        if (py === 8 * K - 1 || pxx === 0) return "#9a8882";
        const red = (tx + row) % 2 === 0;
        if (py === 0 || pxx === 1) return red ? "#f0b4a2" : "#fbf4ea";
        if (py === 8 * K - 2 || pxx === 12 * K - 1) return red ? "#c27c68" : "#d6cabe";
        const sh = Y < 224 * K && hash(X, Y) < (224 * K - Y) / (14 * K), n = hash(X, Y >> 1);
        return sh ? (red ? "#b8705e" : "#c8bcb0") : n < 0.06 ? (red ? "#c8846e" : "#dcd0c4") : n > 0.97 ? (red ? "#e8a48c" : "#f6eee4") : red ? "#d8907a" : "#e6dccf";
      });
      for (const [mx, my] of [[120, 246], [352, 238]]) { ell(mx, my, 7, 3, "#8a7a74"); ell(mx, my, 5, 2, "#a8968e"); HL(mx - 3, mx + 3, my, "#8a7a74"); }
      for (const [fx, fy] of [[44, 232], [190, 254], [276, 228], [430, 250], [96, 262], [318, 262]]) { P(fx, fy, "#fff4f0"); P(fx + 1, fy, "#ffe08a"); P(fx, fy - 1, "#fff4f0"); P(fx + 1, fy + 1, "#fff4f0"); }
      cables([[0, 128], [150, 124], [300, 120], [480, 126]], [7, 9, 5], "#2a2632", [[38, 0], [44, 0], [196, 1], [366, 0], [371, 0], [377, 0]]);
      spiritHouse(env, 22, 213); streetLamp(env, 62, 213, 1); streetPole(150, 118); streetPole(300, 114);
      plantPot(104, 213, 8, 7, 4); plantPot(214, 213, 8, 7, 4);
      foodCart(env, 380, 213); streetLamp(env, 458, 213, -1);
      env.cloudSprites = [[0, 30, 70, 1, 0.003], [260, 58, 50, 2, 0.0024]];
      env.birds = true;
    },
    signs: [
      { text: "BANGKOK", x: 180, y: 30, size: 9, color: "#ffffff", glow: "#ff7ad9", outline: "#6a2a7a", arc: true },
      { text: "GMMTV", x: 351, y: 69, size: 6, color: "#ffffff", glow: "#ff5ab4" },
    ],
  },

  stage: {
    name: "CONCERT STAGE",
    walk: [GROUND_TOP, GROUND_BOT],
    draw(env) {
      const T = env.T;
      env.lk = Math.max(0.75, T.lights);
      env.grade = { amb: T.amb.map((v) => v + (1 - v) * 0.55), tint: T.tint, fog: T.fog, fogAmt: 0.25 };
      paintSky(env, 200, 7);
      endSky(env);
      stageScene(env);
      env.confetti = true;
    },
    signs: [
      { text: "GMMTV", x: 240, y: 51, size: 9, color: "#ffffff", glow: "#ff5ab4" },
      { text: "SAMTUABAHT LIVE", x: 240, y: 190, size: 4, color: "#fff0fa", glow: "#c86aff" },
    ],
  },

  beach: {
    name: "THAI BEACH",
    walk: [GROUND_TOP + 2, GROUND_BOT],
    draw(env) {
      const T = env.T;
      paintSky(env, 162, 9, { sunrise: [236, 116], sunset: [236, 130] });
      cloud(84, 116, 66, 3, T.cloud); cloud(300, 52, 52, 8, T.cloud);
      endSky(env);
      const sea = vgrad(160, 206, ["#6ac8ec", "#3aa8d8", "#2a94c8", "#2ab0c0", "#6ad8cc"], 5);
      for (let y = 160; y < 206; y++) { RB.cz = 0.62 - ((y - 160) / 46) * 0.5; for (let x = 0; x < VW; x++) P(x, y, sea); }
      RB.cz = 0.4;
      for (let k = 0; k < 320; k++) { const y = 160.5 + Math.floor(Math.pow(hash(k, 1), 1.4) * 90) / 2, x = hash(k, 2) * VW, len = 1.5 + (y - 160) * 0.22; FL(x, y, x + len, y, hash(k, 4) < 0.5 ? "#c8f0ff" : "#e8fbff"); if (len > 5) FL(x + 1, y + 0.5, x + len - 1, y + 0.5, "#1a7aa8", 0.35); }
      const bx = { sunrise: 236, sunset: 236, sun: 400, moon: 396 }[T.body], bc = T.body === "moon" ? "#dfe6ff" : T.body === "sunset" ? "#ffc080" : "#fff2c0";
      RB.cz = -1;
      for (let y = 161; y < 206; y += 1) { const w = 4 + (y - 160) * 0.45 + hash(y, 7) * 6; if (hash(y, 3) > 0.3) { const x0 = bx - w / 2 + (hash(y, 5) - 0.5) * 6; FL(x0, y, bx + w / 2, y, bc); if (hash(y, 9) > 0.5) FL(x0 + 2, y + 0.5, bx + w / 2 - 3, y + 0.5, bc, 0.5); } }
      RB.cz = 0.8; karst(env, 78, 166, 46, 42, 3); karst(env, 152, 164, 20, 24, 4);
      RB.cz = 0.58; karst(env, 384, 168, 78, 100, 5); karst(env, 448, 166, 44, 64, 6);
      RB.cz = 0.03;
      const sand = vgrad(206, 270, ["#d8bc8a", "#f0d8a8", "#f8e6c0", "#fcf0d8"], 4);
      R(0, 206, VW, 64, (x, y, X, Y) => {
        const h = hash(X, Y), fy = Y / K, fx = X / K;
        if (fy < 208.5 + hash(X >> 3, 1) * 3) return hash(X, Y >> 1) < 0.2 ? "#b89c6c" : "#c8ac7c";
        const rip = Math.sin(fx * 0.07 + fy * 0.95 + Math.sin(fx * 0.031) * 2.4);
        if (rip > 0.95 && hash(X >> 4, Y) > 0.35) return "#e4c894";
        if (rip > 0.9 && rip <= 0.95 && hash(X >> 4, Y) > 0.35) return "#fff4dc";
        return h < 0.05 ? "#d8c092" : h < 0.07 ? "#c8b084" : h > 0.975 ? "#ffffff" : sand(x, y, X, Y);
      });
      // shells (little fans with ridges) and a starfish
      for (const [x, y, c] of [[150, 240, "#ffd0e0"], [318, 256, "#fff4e8"], [70, 258, "#ffc0a0"], [412, 236, "#ffd0e0"], [196, 230, "#ffffff"]]) {
        fill(x - 2, y - 2, x + 3, y + 1.5, (u, v) => { const du = u - x - 0.5, dv = v - y - 0.5; return du * du + dv * dv * 1.6 <= 4 && dv < 0.6; }, (gx, gy, X) => (X % 2 ? darken(c, 0.12) : c));
        FR(x - 0.5, y + 0.5, 2, 0.5, darken(c, 0.25)); FL(x - 1.5, y + 1.5, x + 2.5, y + 1.5, "#c8a878", 0.5);
      }
      { const x = 356.5, y = 247; for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k * Math.PI * 2) / 5; for (let r = 0; r <= 3.2; r += 0.5) { const w = (3.4 - r) * 0.28; for (let q = -w; q <= w; q += 0.5) F(x + Math.cos(a) * r - Math.sin(a) * q, y + Math.sin(a) * r + Math.cos(a) * q, r > 2.6 ? "#ff6a3a" : "#ff8a5a"); } } F(x, y, "#ffd0a0"); F(x + 0.5, y - 1, "#ffc090"); F(x - 1, y + 0.5, "#ffc090"); }
      R(330, 236, 28, 10, (x, y, X, Y) => (Y === 236 * K ? "#ffffff" : Y >= 245 * K ? "#f0e0d0" : X === 330 * K || X === 358 * K - 1 ? "#e8d0b8" : Math.floor((x - 330) / 4) % 2 ? (Y % 6 === 0 ? "#f0c03a" : "#ffd34a") : Y % 6 === 0 ? "#f05a7a" : "#ff6a8a"));
      FR(331, 246, 26, 0.5, "#c8a878");
      fill(168, 234, 177, 243, (x, y) => (x - 172.5) ** 2 + (y - 238.5) ** 2 <= 12.5, (gx, gy, X, Y) => {
        const u = (X + 0.5) / K - 172.5, v = (Y + 0.5) / K - 238.5, a = Math.atan2(v, u), r2 = u * u + v * v;
        if (r2 < 0.8) return "#ffffff";
        const c = a > 1 || a < -2.2 ? "#ff5a5a" : a > -0.6 ? "#4aa8ff" : "#ffd34a";
        return -u * 0.6 - v * 0.8 > 1.6 ? lighten(c, 0.45) : u * 0.6 + v * 0.8 > 1.8 ? darken(c, 0.25) : c;
      });
      for (let k = 0; k < 9; k++) { const fx = 64 + k * 15, fy = 264 - k * 4.5 + (k % 2) * 3; P(fx, fy, "#d8bc8a"); P(fx + 1, fy, "#d8bc8a"); P(fx, fy + 1, "#e0c698"); }
      rock(196, 216, 9, 5, false); rock(206, 216, 5, 3, false);
      // layer 2: things the boats pass behind
      RB.layer = 2;
      beachShack(env, 14, 214);
      umbrella(env, 312, 214);
      sandcastle(256, 216);
      palm(132, 216, 1, 92, 1); palm(466, 226, -1, 106, 2);
      env.boats = [[180, 0.6, 0.011, 1, 0], [197, 0.9, 0.016, -1, 2]];
      env.cloudSprites = [[40, 96, 64, 1, 0.003], [300, 20, 50, 2, 0.0024]];
      env.birds = true; env.seagulls = true;
      env.seaX = bx;
      env.lanterns = T.lights >= 0.8;
    },
    signs: [
      { text: "COCO BAR", x: 56, y: 155, size: 4, color: "#fff4d0", glow: "#ff9a3a" },
      { text: "SAWASDEE", x: 236, y: 30, size: 9, color: "#ffffff", glow: "#4fd8ff", outline: "#0a4a6a", arc: true },
    ],
  },

  cafe: {
    name: "COZY CAFE",
    walk: [GROUND_TOP + 2, GROUND_BOT],
    draw(env) {
      env.grade = CAFE[env.tod]; env.lk = CAFE[env.tod].lk;
      paintSky(env, 140, 12, { sunrise: [190, 104], sunset: [262, 112], sun: [262, 62], moon: [262, 62] });
      cafeScene(env);
      env.cloudSprites = [[140, 52, 40, 1, 0.002], [300, 70, 30, 2, 0.0016]];
      env.birds = true;
    },
    signs: [
      { text: "GMMTV", x: 71, y: 69, size: 7, color: "#fff0f6", glow: "#ff5aa8" },
      { text: "CAFE", x: 71, y: 84, size: 6, color: "#fff7d0", glow: "#ffb04a" },
      { text: "MENU", x: 341, y: 32, size: 4, color: "#ffffff", glow: "#ffffff" },
    ],
  },
};

// ---------- build a background (cached per scene + time of day by main.js) ----------
function finishRaster(g, lights, lk) {
  const d = RB.d, z = RB.z, n = RB.w * RB.h, amb = g.amb, tint = g.tint ? rgb(g.tint[0]) : null, ta = g.tint ? g.tint[1] : 0, fog = rgb(g.fog), fa = g.fogAmt;
  for (let i = 0; i < n; i++) {
    const zz = z[i];
    if (zz < 0) continue;
    const k = i << 2;
    let r = d[k] * amb[0], gg = d[k + 1] * amb[1], b = d[k + 2] * amb[2];
    if (tint) { r += (tint[0] - r) * ta; gg += (tint[1] - gg) * ta; b += (tint[2] - b) * ta; }
    const f = Math.min(1, zz * fa);
    if (f > 0) { r += (fog[0] - r) * f; gg += (fog[1] - gg) * f; b += (fog[2] - b) * f; }
    d[k] = r; d[k + 1] = gg; d[k + 2] = b;
  }
  if (lk <= 0) return;
  for (const L of lights) {
    const c = rgb(L.col), a0 = (L.a || 0.4) * lk, r = L.r * K, sy = L.sy || 1, lx = (L.x + 0.5) * K, ly = (L.y + 0.5) * K;
    for (let y = Math.max(0, Math.floor(ly - r / sy)); y < Math.min(RB.h, Math.ceil(ly + r / sy)); y++)
      for (let x = Math.max(0, Math.floor(lx - r)); x < Math.min(RB.w, Math.ceil(lx + r)); x++) {
        const dd = Math.hypot(x - lx, (y - ly) * sy) / r;
        if (dd >= 1) continue;
        const kk = Math.floor((1 - dd) * (1 - dd) * 7 + bay(x, y)) / 7;
        if (kk <= 0) continue;
        const k = (y * RB.w + x) << 2, a = kk * a0;
        d[k] += c[0] * a; d[k + 1] += c[1] * a; d[k + 2] += c[2] * a;
      }
  }
}

function buildBackground(sceneId, tod) {
  const T = TIMES[tod];
  RB = newRaster(VW * K, VH * K);
  const env = { T, tod, lk: T.lights, lights: [], steam: [], blinkers: [], cloudSprites: [] };
  SCENES[sceneId].draw(env);
  const g = env.grade || T;
  finishRaster(g, env.lights, env.lk);
  // split the scene into its layers
  const fronts = [];
  for (let L = 1; L <= 3; L++) {
    const fd = new ImageData(RB.w, RB.h), o = fd.data;
    let any = false;
    for (let i = 0; i < RB.w * RB.h; i++) if (RB.m[i] === L) { const k = i << 2; o[k] = RB.d[k]; o[k + 1] = RB.d[k + 1]; o[k + 2] = RB.d[k + 2]; o[k + 3] = RB.d[k + 3]; any = true; }
    if (any || L === 1) { const cv = makeCanvas(RB.w, RB.h); cv.getContext("2d").putImageData(fd, 0, 0); fronts[L] = cv; }
  }
  const sky = makeCanvas(RB.w, RB.h);
  sky.getContext("2d").putImageData(new ImageData(env.skyData, RB.w, RB.h), 0, 0);
  const r = rng(sceneId.length * 99 + tod.length);
  const bg = {
    sky, front: fronts[1], fronts, g, tod, scene: sceneId, lk: env.lk,
    steam: env.steam, blinkers: env.blinkers, boats: env.boats, seaX: env.seaX, screen: env.screen, sideScreens: env.sideScreens,
    pars: env.pars, motes: env.motes, clock: env.clock, billboard: env.billboard, lanterns: env.lanterns, confetti: env.confetti,
    birds: env.birds && T.birds ? (env.seagulls ? "#f4f4f8" : T.birds) : null,
    clouds: env.cloudSprites.map(([x, y, w, seed, sp]) => { const img = cloudSprite(w, seed + 40, T.cloud); return { img, w: img.width / K, h: img.height / K, x, y, sp }; }),
    twinkles: Array.from({ length: 36 }, () => [Math.floor(r() * VW), Math.floor(r() * 140), r() * 6.28]),
    cols: {},
  };
  bg.col = (hex, z = 0) => bg.cols[hex + z] || (bg.cols[hex + z] = gradeHex(hex, g, z));
  if (sceneId === "city") { bg.vehicles = makeVehicles(bg); bg.train = makeTrain(bg); }
  if (sceneId === "stage") bg.patterns = [["#ff5ab4", "#6a2098"], ["#ffb03a", "#b02a5a"], ["#5ad8ff", "#2a3ab8"], ["#8eecd8", "#1a7a7a"]].map(([a, b]) => stripeCanvas(180, 98, a, b));
  RB = null;
  return bg;
}

// ---------- animated layers (drawn each frame in internal coordinates) ----------
// "back": behind the scene (clouds, birds, stars, lanterns) · "mid": inside the scene · "front": over the characters
function px(c, x, y, w, h, col, a = 1) { c.globalAlpha = a; c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); c.globalAlpha = 1; }
const MASCOT_COLS = ["#ff9a3a", "#ffd23a", "#ff7aa8", "#4fe0c8"];
// a mascot's head (from its sprite) at any integer scale
function drawHead(c, i, x, y, k, t) {
  const ch = CHARACTERS[i % CHARACTERS.length], s = getSprite(ch, { happy: Math.floor(t / 900) % 3 === 0 });
  const [ix, iy, is] = ch.icon;
  c.drawImage(s, ix, iy, is, is, Math.round(x), Math.round(y), 26 * k, 26 * k);
}
function drawSceneFx(c, sceneId, tod, t, bg, layer) {
  const T = TIMES[tod];
  if (layer === "back") {
    bg.clouds.forEach((cl) => {
      const span = VW + cl.w;
      let x = (cl.x + t * cl.sp) % span; if (x < 0) x += span;
      c.drawImage(cl.img, Math.round((x - cl.w) * K) / K, cl.y, cl.w, cl.h);
    });
    const tw = T.stars;
    if (tw > 0) bg.twinkles.forEach(([x, y, ph], i) => {
      const s = Math.sin(t / 420 + ph * 3);
      if (s > 0.55 && i < 36 * tw) {
        const a = (s - 0.55) / 0.45; px(c, x, y - 1, 1, 3, "#ffffff", a); px(c, x - 1, y, 3, 1, "#ffffff", a);
        if (s > 0.9) { px(c, x, y - 2, 1, 5, "#ffffff", a * 0.5); px(c, x - 2, y, 5, 1, "#ffffff", a * 0.5); }
      }
    });
    if (tw >= 0.5) {
      const cyc = Math.floor(t / 9000), p = (t % 9000) / 1100;
      if (p < 1) {
        const x0 = 40 + hash(cyc, 1) * 320, y0 = 8 + hash(cyc, 2) * 50;
        for (let k = 0; k < 18; k++) { const q = p - k * 0.012; if (q < 0) break; px(c, x0 + q * 140, y0 + q * 56, 1, 1, k ? "#cfe0ff" : "#ffffff", (1 - k / 18) * (1 - p * 0.6)); }
      }
    }
    if (bg.birds) for (let i = 0; i < 5; i++) {
      const x = ((t * 0.016 + i * 19 + (i % 2) * 7) % (VW + 120)) - 60, y = 64 + ((i * 7) % 18) + Math.sin(t / 700 + i) * 3, f = Math.floor(t / 170 + i) % 2;
      px(c, x - 2, y + (f ? -1 : 1), 1, 1, bg.birds); px(c, x + 2, y + (f ? -1 : 1), 1, 1, bg.birds); px(c, x - 1, y, 3, 1, bg.birds);
    }
    // floating lanterns over the sea at dusk and night
    if (bg.lanterns) for (let i = 0; i < 8; i++) {
      const per = 36000 + i * 3100, u = ((t + i * 7919) % per) / per, x = 30 + hash(i, 21) * 420 + Math.sin(t / 2000 + i) * 6 + u * 30, y = 168 - u * 190, f = 0.8 + 0.2 * Math.sin(t / 130 + i * 3);
      px(c, x - 2, y - 3, 7, 9, "#ffb050", 0.16 * f);
      px(c, x - 1, y - 2, 4, 5, "#ff9a3a", f); px(c, x, y - 1, 2, 3, "#ffe6a0", f); px(c, x - 1, y - 2, 4, 1, "#ffc870", f);
    }
    return;
  }

  if (layer === "mid") {
    const wh = bg.col("#ffffff");
    if (sceneId === "city") {
      (bg.blinkers || []).forEach(([x, y], i) => { if ((Math.floor(t / 900) + i) % 2 === 0) { px(c, x, y, 1, 1, "#ff3a3a"); if (bg.lk > 0) px(c, x - 1, y - 1, 3, 3, "#ff3a3a", 0.35); } });
      // billboard: a mascot face + equalizer
      const [bx, by, bw, bh] = bg.billboard, i = Math.floor(t / 3000) % 4;
      c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip();
      px(c, bx, by, bw, bh, "#1a1430");
      for (let k = 0; k < 8; k++) px(c, bx + k * 10 - ((t / 50) % 10), by, 5, bh, MASCOT_COLS[i], 0.25);
      drawHead(c, i, bx + 4, by + 8 + Math.round(Math.abs(Math.sin(t / 300)) * -2), 1, t);
      for (let k = 0; k < 8; k++) { const h = 2 + Math.round((Math.sin(t / 160 + k * 1.7) * 0.5 + 0.5) * 7); px(c, bx + 34 + k * 5, by + bh - 3 - h, 3, h, k % 2 ? "#ffffff" : MASCOT_COLS[i]); }
      c.restore();
      // BTS skytrain
      const tx = ((t % 26000) * 0.09) - 130;
      if (tx < VW) bg.train.forEach((img, k) => c.drawImage(img, Math.round(tx + k * 42), 103));
      c.drawImage(bg.fronts[2], 0, 0, VW, VH);
      // traffic: far lane to the left, near lane to the right
      [[198, -0.03, [0, 3, 1]], [209, 0.042, [2, 4, 5]]].forEach(([ly, sp, list], li) => list.forEach((vi, k) => {
        const v = bg.vehicles[vi], img = sp > 0 ? v.r : v.l, span = VW + 240;
        let x = ((t * Math.abs(sp) + (k * span) / list.length + li * 77) % span) - 120;
        if (sp < 0) x = VW - x - img.width;
        c.drawImage(img, Math.round(x), ly - img.height + 1);
        if (bg.lk > 0.4) { const hx = sp > 0 ? x + img.width : x - 12; px(c, hx, ly - 5, 12, 2, "#fff2c0", 0.22); px(c, sp > 0 ? x - 1 : x + img.width, ly - 4, 1, 1, "#ff3a3a", 0.9); }
      }));
      c.drawImage(bg.fronts[3], 0, 0, VW, VH);
    }
    if (sceneId === "beach") {
      const bc = T.body === "moon" ? "#ffffff" : "#fff6d0", gl = bg.col("#e6f6ff");
      for (let i = 0; i < 46; i++) {
        const y = 162 + Math.floor(Math.pow(hash(i, 11), 1.3) * 42), near = i < 16, x = near ? bg.seaX + (hash(i, 12) - 0.5) * (10 + (y - 160) * 0.6) : hash(i, 13) * VW;
        const s = Math.sin(t / 260 + i * 1.7);
        if (s > 0.6) px(c, x, y, near ? 2 : 1, 1, near ? bc : gl, (s - 0.6) * 2.5);
      }
      bg.boats.forEach(([by, s, sp, dir, ph]) => {
        const L = 46 * s, span = VW + 200, u = (t * sp + ph * 997) % span;
        drawLongtail(c, Math.round(dir > 0 ? u - 100 : VW + 100 - u - L), by, s, bg, t, ph, dir);
      });
      const fy = 206 + Math.sin(t / 1100) * 1.6;
      for (let x = 0; x < VW; x++) if (hash(x >> 2, Math.floor(t / 500) + (x >> 4)) > 0.2) px(c, x, fy + ((x * 7) % 5 === 0 ? 1 : 0), 1, 1, wh, 0.85);
      for (let x = 0; x < VW; x += 3) px(c, x, fy + 3 + Math.sin(x / 13 + t / 700), 2, 1, wh, 0.35);
      c.drawImage(bg.fronts[2], 0, 0, VW, VH);
      // a little crab scuttling along now and then
      const cx = ((t * 0.018) % 1500) - 60;
      if (cx < VW + 10) {
        const cy = 250, st = Math.floor(t / 120) % 2, R1 = bg.col("#ff5a4a"), R2 = bg.col("#c8302a");
        px(c, cx, cy, 6, 2, R1); px(c, cx + 1, cy - 1, 4, 1, R1); px(c, cx, cy + 2, 6, 1, R2);
        px(c, cx + 1, cy - 3, 1, 2, R2); px(c, cx + 4, cy - 3, 1, 2, R2); px(c, cx + 1, cy - 3, 1, 1, "#231a2e"); px(c, cx + 4, cy - 3, 1, 1, "#231a2e");
        px(c, cx - 2, cy - 1 - st, 2, 2, R1); px(c, cx + 6, cy - 1 - (1 - st), 2, 2, R1);
        for (let k = 0; k < 3; k++) { px(c, cx + k * 2, cy + 3 + ((k + st) % 2), 1, 1, R2); }
      }
    }
    if (sceneId === "stage") {
      const [sx, sy, sw, sh] = bg.screen, i = Math.floor(t / 2800) % 4, ph = (t % 2800) / 2800;
      c.drawImage(bg.patterns[i], Math.floor(t / 60) % 12, 0, sw, sh, sx, sy, sw, sh);
      px(c, sx, sy, sw, sh, "#0c0a18", 0.18);
      const pop = Math.min(1, ph * 8), k = pop < 1 ? 1 : 2, hy = sy + 22 + Math.round(Math.abs(Math.sin(t / 260)) * -3);
      drawHead(c, i, sx + sw / 2 - 13 * k, hy + (k === 1 ? 13 : 0), k, t);
      for (let b = 0; b < 16; b++) { const h = 2 + Math.round((Math.sin(t / 140 + b * 1.3) * 0.5 + 0.5) * (6 + (b % 3) * 3)); px(c, sx + 6 + b * 11, sy + sh - 3 - h, 7, h, b % 2 ? "#ffffff" : MASCOT_COLS[i], 0.85); }
      for (let y = sy; y < sy + sh; y += 2) px(c, sx, y, sw, 1, "#000000", 0.12);
      bg.sideScreens.forEach(([x, y, w, h], j) => {
        const m = (i + 1 + j * 2) % 4, ch = CHARACTERS[m];
        px(c, x, y, w, h, "#1a1430"); px(c, x, y, w, h, MASCOT_COLS[m], 0.45); px(c, x, y + h - 10, w, 10, "#ffffff", 0.12);
        for (let q = 0; q < 6; q++) { const s2 = Math.sin(t / 200 + q * 2 + j); if (s2 > 0.3) px(c, x + 4 + hash(q, j + 3) * (w - 8), y + 4 + hash(q, j + 5) * (h - 8), 1, 1, "#ffffff", s2); }
        const spr = getSprite(ch, { pose: ["stand", "L", "stand", "R"][Math.floor(t / 180) % 4], dy: Math.floor(t / 180) % 2, happy: true });
        c.drawImage(spr, x + Math.round((w - SPR_W) / 2), y + h - SPR_H + 2, SPR_W, SPR_H);
        for (let yy = y; yy < y + h; yy += 2) px(c, x, yy, w, 1, "#000000", 0.12);
      });
      // fans' lightsticks in the stands
      for (let q = 0; q < 40; q++) {
        const side = q % 2, x = (side ? 444 : 3) + hash(q, 41) * 33, y = 124 + Math.floor(hash(q, 42) * 14) * 6, w2 = Math.sin(t / 240 + q) > 0 ? 1 : 0;
        px(c, x + w2, y - 2, 1, 2, MASCOT_COLS[q % 4], bg.lk > 0.8 ? 1 : 0.7);
      }
      bg.pars.forEach(([x, y, col], j) => px(c, x - 2, y - 1, 5, 2, col, 0.4 + 0.4 * Math.sin(t / 200 + j)));
    }
    if (sceneId === "cafe") {
      const [cx, cy] = bg.clock, d = new Date(), hA = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, mA = (d.getMinutes() + d.getSeconds() / 60) / 60 * Math.PI * 2, sA = d.getSeconds() / 60 * Math.PI * 2;
      const ink = bg.col("#3a2a3a");
      for (let r = 0; r <= 4; r++) px(c, cx + Math.sin(hA) * r, cy - Math.cos(hA) * r, 1, 1, ink);
      for (let r = 0; r <= 6; r++) px(c, cx + Math.sin(mA) * r, cy - Math.cos(mA) * r, 1, 1, ink);
      for (let r = 2; r <= 7; r++) px(c, cx + Math.sin(sA) * r, cy - Math.cos(sA) * r, 1, 1, bg.col("#ff5a7a"));
      px(c, cx, cy, 1, 1, bg.col("#ff5a7a"));
      if (bg.motes) { const [wx, wy, ww] = bg.motes; for (let i = 0; i < 24; i++) { const u = (t * 0.00004 + hash(i, 31)) % 1, y = wy + 20 + hash(i, 32) * 200, x = wx + hash(i, 33) * ww + (y - wy) * 0.4 + Math.sin(t / 1500 + i) * 4; px(c, x, y - u * 12, 1, 1, "#fff6d0", 0.55 * Math.sin(u * Math.PI)); } }
    }
    (bg.steam || []).forEach(([sx, sy], si) => {
      for (let k = 0; k < 4; k++) {
        const u = (t / 1600 + k * 0.25 + si * 0.37) % 1, x = sx + Math.sin(t / 400 + k * 2 + u * 6) * 1.5, y = sy - u * 14;
        px(c, x, y, 1, 2, wh, (1 - u) * 0.5);
      }
    });
    return;
  }

  // "front" layer
  if (sceneId === "stage") {
    const evening = tod === "dusk" || tod === "night", ba = evening ? 0.09 : 0.05;
    c.globalCompositeOperation = "lighter";
    bg.pars.forEach(([x, y, col], j) => {
      if (j % 2) return;
      const ang = Math.sin(t / 1700 + j * 0.9) * 0.45, tn = Math.tan(ang);
      for (let yy = y + 2; yy < 262; yy += 2) { const d = yy - y, hw = 1 + d * 0.09; px(c, x + tn * d - hw, yy, Math.round(hw * 2), 2, col, ba * (1 - d / 320)); }
    });
    c.globalCompositeOperation = "source-over";
    for (let i = 0; i < 44; i++) {
      const per = 6000 + hash(i, 1) * 4000, u = ((t + hash(i, 2) * per) % per) / per, x = hash(i, 3) * VW + Math.sin(t / 500 + i) * 8, y = -4 + u * 274, f = Math.sin(t / 150 + i * 2) > 0;
      px(c, x, y, f ? 2 : 1, f ? 1 : 2, ["#ff7ab0", "#ffd23a", "#7ad8ff", "#ffffff", "#8eecd8"][i % 5]);
    }
    // front row of fans
    const CR = "#120e1e";
    for (let k = 0; k < 28; k++) {
      const x = k * 18 + (k % 2) * 6 + 4, bob = Math.round(Math.sin(t / 260 + k * 1.3) * 1.5 + 1.5);
      px(c, x - 3, 264 + bob, 7, 8, CR); px(c, x - 2, 263 + bob, 5, 1, CR);
      if (k % 3 !== 1) {
        const ax = x + (k % 2 ? 5 : -5), sw = Math.round(Math.sin(t / 300 + k) * 2), col = MASCOT_COLS[k % 4];
        px(c, ax, 257 + bob, 1, 10, CR);
        px(c, ax + sw - 1, 248 + bob, 4, 10, col, 0.25); px(c, ax + sw, 250 + bob, 2, 7, col); px(c, ax + sw, 250 + bob, 1, 2, "#ffffff");
      }
    }
  }
}
