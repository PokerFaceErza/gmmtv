// ============ Pixel mascot sprites (original fan pixel art) ============
// Each mascot is painted procedurally: shaded ellipses for the big round
// shapes, small ASCII stamps for faces and details. A shaded "sel-out"
// outline is added afterwards, the result is tinted for the time of day
// and cached per pose.

const SPR_W = 36, SPR_H = 44, OX = 8, OY = 8; // canvas size + drawing origin
const FOOT = OY + 33;                          // first canvas row under the feet

function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

// ---------- tiny painter (coordinates relative to the sprite origin) ----------
function sp(c, x, y, col) { if (!col) return; c.fillStyle = col; c.fillRect(OX + Math.round(x), OY + Math.round(y), 1, 1); }
function sRect(c, x, y, w, h, col) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) sp(c, x + i, y + j, col); }
function stamp(c, rows, x, y, pal) { rows.forEach((r, j) => [...r].forEach((ch, i) => pal[ch] && sp(c, x + i, y + j, pal[ch]))); }
// shaded ellipse lit from the top-left; cols = [highlight, base, shade, deep]
function sEll(c, cx, cy, rx, ry, cols, o = {}) {
  const rot = o.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot), R = Math.max(rx, ry) + 2;
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
    let n = (u / rx) ** 2 + (v / ry) ** 2;
    if (o.fluff) { const a = Math.atan2(v / ry, u / rx); n /= (1 + o.fluff * Math.sin(a * (o.lobes || 9) + (o.ph || 0))) ** 2; }
    if (n > 1 || (o.clip && !o.clip(x, y))) continue;
    const l = -(dx / rx) * 0.55 - (dy / ry) * 0.85;
    let col = cols[1];
    if (cols[0] && n > 0.42 && l > 0.42) col = cols[0];
    else if (cols[3] && n > 0.6 && l < -0.75) col = cols[3];
    else if (cols[2] && n > 0.48 && l < -0.4) col = cols[2];
    sp(c, x, y, col);
  }
}
function sTri(c, pts, col) {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) sp(c, x, y, typeof col === "function" ? col(x, y) : col);
  }
}
const EYE_INK = "#231a2e";
// closed (blink) or happy (^ ^) eyes painted over the open ones
function shutEyes(c, spots, w, h, lid, happy) {
  spots.forEach(([x, y]) => {
    sRect(c, x, y, w, h, lid);
    if (happy) { for (let i = 1; i < w - 1; i++) sp(c, x + i, y, EYE_INK); sp(c, x, y + 1, EYE_INK); sp(c, x + w - 1, y + 1, EYE_INK); if (w < 3) { sp(c, x, y, EYE_INK); sp(c, x + 1, y, EYE_INK); } }
    else for (let i = 0; i < w; i++) sp(c, x + i, y + h - 1, EYE_INK);
  });
}
// two feet that take turns lifting while walking
function feetY(o) { return { l: o.pose === "L" ? -1 : 0, r: o.pose === "R" ? -1 : 0 }; }

// ---------- palettes ----------
const WHITE = ["#ffffff", "#fbf7f1", "#e6ddd3", "#cfc4b9"];
const SNOW = ["#ffffff", "#f7f7fc", "#dedfea", "#c6c7d8"];
const INK = ["#5a5470", "#2e2a3c", "#201c2c", "#15121e"];

// ---------- Mascots ----------
const CHARACTERS = [
  {
    id: "muvmuv", name: "MUVMUV", about: "Fluffy friend in a kitty hood", color: "#ffa24a", speed: 1,
    quote: "Muv muv~!", fx: "notes", headY: 0,
    draw(c, o) {
      const dy = o.dy, sw = o.sw, f = feetY(o);
      const OR = ["#ffd795", "#ffb257", "#ee8c38", "#d6702a"], ST = "#e2682a";
      // feet
      sEll(c, 6 - (f.l ? 0.5 : 0), 31.5 + f.l, 2.3, 1.3, ["#f4f1f6", "#dcd6e2", "#bdb5c9"]);
      sEll(c, 13 + (f.r ? 0.5 : 0), 31.5 + f.r, 2.3, 1.3, ["#f4f1f6", "#dcd6e2", "#bdb5c9"]);
      // fluffy body + arms
      sEll(c, 9.5, 25.6 + dy, 7.2, 6.1, WHITE, { fluff: 0.06, lobes: 10 });
      sEll(c, 2.4, 23.6 + dy + sw, 1.9, 2.9, WHITE, { fluff: 0.08, lobes: 6 });
      sEll(c, 16.6, 23.6 + dy - sw, 1.9, 2.9, WHITE, { fluff: 0.08, lobes: 6 });
      // little pink bag on the right arm
      VLs(c, 16, 22 + dy - sw, 25 + dy - sw, "#d9568a");
      stamp(c, ["PWPWP", "PWWWP", "PPWPP", "ppppp"], 15, 26 + dy - sw, { P: "#ff8fbd", p: "#de5f95", W: "#ffffff" });
      // kitty hood with ears and stripes
      sTri(c, [[1.2, 9 + dy], [3.2, -0.6 + dy], [8.6, 4 + dy]], OR[1]);
      sTri(c, [[10.4, 4 + dy], [15.8, -0.6 + dy], [17.8, 9 + dy]], OR[2]);
      sTri(c, [[3, 6 + dy], [3.6, 1.8 + dy], [6.4, 4 + dy]], OR[2]);
      sTri(c, [[12.6, 4 + dy], [15.4, 1.8 + dy], [16, 6 + dy]], OR[3]);
      sEll(c, 9.5, 11.2 + dy, 9.7, 8.6, OR);
      [[7, 3], [9, 2], [10, 2], [12, 3]].forEach(([x, y]) => sRect(c, x, y + dy, 1, 3, ST));
      [[1, 11], [1, 13], [17, 11], [17, 13]].forEach(([x, y]) => sRect(c, x, y + dy, 2, 1, ST));
      // fluffy white face
      sEll(c, 9.5, 12.8 + dy, 6.6, 6, WHITE, { fluff: 0.05, lobes: 12 });
      stamp(c, ["WE", "EE", "EE"], 6, 10 + dy, { W: "#ffffff", E: EYE_INK });
      stamp(c, ["WE", "EE", "EE"], 12, 10 + dy, { W: "#ffffff", E: EYE_INK });
      if (o.blink || o.happy) shutEyes(c, [[6, 10 + dy], [12, 10 + dy]], 2, 3, WHITE[1], o.happy);
      stamp(c, ["bb...NN...bb", "....m..m", ".....TT."], 4, 14 + dy, { N: "#8a4a2a", m: "#7a2a3a", T: "#ff6a7a", b: "#ffa3bf" });
      // orange neckerchief
      stamp(c, ["kkkkKKkkkk", ".kkkkkkkk.", "..kkkkkk..", "...kkkk...", "....kk...."], 5, 19 + dy, { k: "#ff9a3a", K: "#d6702a" });
    },
  },
  {
    id: "lunar", name: "LUNAR", about: "Panda-duck with a flower", color: "#ffd23a", speed: 0.9,
    quote: "Quack quack!", fx: "moon", headY: 1,
    draw(c, o) {
      const dy = o.dy, sw = o.sw, f = feetY(o);
      const Y = { Y: "#ffd23a", y: "#e5a51c" };
      // black legs + yellow duck feet
      sRect(c, 5, 28 + f.l, 3, 3, INK[1]); sRect(c, 12, 28 + f.r, 3, 3, INK[1]);
      stamp(c, [".YYYY.", "YYyYyY"], 3, 31 + f.l, Y);
      stamp(c, [".YYYY.", "YyYyYY"], 11, 31 + f.r, Y);
      // white body with a black shoulder band, black arms
      sEll(c, 9.5, 25.8 + dy, 7.2, 5.6, SNOW);
      sEll(c, 9.5, 25.8 + dy, 7.2, 5.6, INK, { clip: (x, y) => y <= 21 + dy });
      sEll(c, 2.2, 24 + dy + sw, 2, 3.3, INK);
      sEll(c, 16.8, 24 + dy - sw, 2, 3.3, INK);
      // ears, head, heart + flower
      sEll(c, 2.6, 4.3 + dy, 2.8, 2.8, INK);
      sEll(c, 16.4, 4.3 + dy, 2.8, 2.8, INK);
      sEll(c, 9.5, 11.6 + dy, 9.6, 8.4, SNOW);
      stamp(c, ["W.W", "WWW", ".W."], 1, 2 + dy, { W: "#ffffff" });
      stamp(c, [".BB.", "BbYB", "BBbB", ".Bb."], 11, 0 + dy, { B: "#62bdff", b: "#3a8ee0", Y: "#ffe066" });
      // tilted eye patches with big plush eyes
      sEll(c, 6.2, 12.6 + dy, 2.7, 3.3, [null, INK[1], INK[2]], { rot: -0.5 });
      sEll(c, 12.8, 12.6 + dy, 2.7, 3.3, [null, INK[1], INK[2]], { rot: 0.5 });
      stamp(c, ["WWW", "WEE", "WEE"], 5, 11 + dy, { W: "#ffffff", E: "#1b2a6a" });
      stamp(c, ["WWW", "EEW", "EEW"], 12, 11 + dy, { W: "#ffffff", E: "#1b2a6a" });
      if (o.blink || o.happy) shutEyes(c, [[5, 11 + dy], [12, 11 + dy]], 3, 3, INK[1], o.happy);
      if (o.blink || o.happy) [[5, 11], [12, 11]].forEach(([x, y]) => { for (let i = 0; i < 3; i++) sp(c, x + i, y + dy + (o.happy ? (i === 1 ? 0 : 1) : 2), "#ffffff"); });
      // duck bill + blush
      stamp(c, [".hhhhhh.", "YYYYYYYY", ".yyyyyy."], 6, 14 + dy, { h: "#ffe98a", Y: "#ffd23a", y: "#e5a51c" });
      [[3, 15], [4, 15], [15, 15], [16, 15]].forEach(([x, y]) => sp(c, x, y + dy, "#ffb0c8"));
    },
  },
  {
    id: "any", name: "ANY", about: "Little ghost with butterfly wings", color: "#ff7aa8", speed: 1.05, canFly: true,
    quote: "Flutter flutter~", fx: "butterfly", headY: -1,
    draw(c, o) {
      const dy = o.dy, sw = o.sw, f = feetY(o);
      // butterfly wings when flying
      if (o.fly) {
        const k = o.flap ? 0.5 : 1, UP = ["#ffe6f2", "#ffb6d6", "#ff8cbe", "#e0609a"], LO = ["#fff2cc", "#ffd27a", "#ffae3c", "#e88a22"];
        sEll(c, 2 - 2 * k, 15 + dy, 5.4 * k + 0.6, 6.4, UP, { rot: -0.5 }); sEll(c, 17 + 2 * k, 15 + dy, 5.4 * k + 0.6, 6.4, UP, { rot: 0.5 });
        sEll(c, 3 - k, 24 + dy, 3.6 * k + 0.6, 4.2, LO, { rot: 0.5 }); sEll(c, 16 + k, 24 + dy, 3.6 * k + 0.6, 4.2, LO, { rot: -0.5 });
        if (!o.flap) { sp(c, -1, 13 + dy, "#ffffff"); sp(c, 20, 13 + dy, "#ffffff"); }
      }
      // pink shoes under the robe
      sRect(c, 5, 31 + f.l, 3, 2, "#ff93b6"); sRect(c, 12, 31 + f.r, 3, 2, "#ff93b6");
      sRect(c, 5, 32 + f.l, 3, 1, "#e06f94"); sRect(c, 12, 32 + f.r, 3, 1, "#e06f94");
      // white robe with a wavy hem
      for (let y = 19; y <= 31; y++) {
        const half = 5.6 + (y - 19) * 0.33;
        for (let x = Math.round(9.5 - half); x <= Math.round(9.5 + half - 1); x++) {
          if (y >= 30 && (x + (y === 31 ? 2 : 0)) % 4 === 0) continue;
          const u = (x + 0.5 - 9.5) / half;
          sp(c, x, y + dy, u > 0.55 ? SNOW[2] : u < -0.7 ? SNOW[0] : y === 31 ? SNOW[2] : SNOW[1]);
        }
      }
      stamp(c, ["RR.RR", "RRoRR", ".R.R."], 7, 23 + dy, { R: "#ff5a62", o: "#ff9a3a" });
      sEll(c, 2.6, 23.5 + dy + sw, 2, 3, SNOW);
      sEll(c, 16.4, 23.5 + dy - sw, 2, 3, SNOW);
      // ghost hood with a soft pointy tip
      sTri(c, [[6, 6 + dy], [13, 6 + dy], [9.5, -1 + dy], [7.2, -3.2 + dy]], (x) => (x > 9 ? SNOW[2] : SNOW[1]));
      sEll(c, 9.5, 12 + dy, 9.4, 8.8, SNOW);
      // face with a black bob + side-swept bangs
      sEll(c, 9.5, 13.4 + dy, 6.4, 5.6, ["#fff6ee", "#ffe7d8", "#f3c9b6"]);
      sEll(c, 9.5, 13.4 + dy, 6.4, 5.6, ["#4a4458", "#2a2433", "#1c1824"], {
        clip: (x, y) => y - dy < 10.4 + (9.5 - x) * 0.22 + ((x * 7) % 3 === 0 ? 1 : 0) || x < 4.6 || x > 14.4,
      });
      sp(c, 13, 9 + dy, "#ff9a3a"); sp(c, 14, 8 + dy, "#ff9a3a"); sp(c, 14, 10 + dy, "#ff4f6a"); sp(c, 15, 9 + dy, "#ff4f6a");
      stamp(c, ["WE", "EE"], 6, 13 + dy, { W: "#ffffff", E: EYE_INK });
      stamp(c, ["WE", "EE"], 12, 13 + dy, { W: "#ffffff", E: EYE_INK });
      if (o.blink || o.happy) shutEyes(c, [[6, 13 + dy], [12, 13 + dy]], 2, 2, "#ffe7d8", o.happy);
      [[4, 15], [5, 15], [14, 15], [15, 15]].forEach(([x, y]) => sp(c, x, y + dy, "#ffadc4"));
      sp(c, 9, 16 + dy, "#e0647e"); sp(c, 10, 16 + dy, "#e0647e");
    },
  },
  {
    id: "jewel", name: "JEWEL", about: "Sparkly gem kitty (fan-made design)", color: "#4fe0c8", speed: 1.15,
    quote: "Shine bright!", fx: "gems", headY: 1,
    draw(c, o) {
      const dy = o.dy, sw = o.sw, f = feetY(o);
      const MINT = ["#c8fff2", "#8eecd8", "#5ccab6", "#3aa898"], GEM = { p: "#ffc6e8", P: "#ff6fb8", d: "#c8408a", W: "#ffffff" };
      // curly tail with a gem tip
      for (let i = 0; i <= 14; i++) { const t = i / 14, x = 14 + t * 6 - t * t * 1.5, y = 28 - t * 12 + dy; sp(c, x, y, MINT[2]); sp(c, x + 1, y, MINT[1]); }
      stamp(c, [".p.", "pPd", ".d."], 17, 12 + dy, GEM);
      // feet, body, belly, arms
      sEll(c, 6.5, 31.6 + f.l, 2.2, 1.2, MINT); sEll(c, 12.5, 31.6 + f.r, 2.2, 1.2, MINT);
      sEll(c, 9.5, 25.8 + dy, 6.6, 5.8, MINT);
      sEll(c, 9.5, 26.8 + dy, 3.8, 3.6, ["#ffffff", "#f4fffc", "#d8f2ea"]);
      sEll(c, 3.2, 24.5 + dy + sw, 1.7, 2.6, MINT);
      sEll(c, 15.8, 24.5 + dy - sw, 1.7, 2.6, MINT);
      // ears + head
      sTri(c, [[1, 10 + dy], [2.8, 1.4 + dy], [8.6, 5.6 + dy]], MINT[1]);
      sTri(c, [[10.4, 5.6 + dy], [16.2, 1.4 + dy], [18, 10 + dy]], MINT[2]);
      sTri(c, [[2.8, 8 + dy], [3.5, 3.6 + dy], [6.6, 6 + dy]], "#ffb3d6");
      sTri(c, [[12.4, 6 + dy], [15.5, 3.6 + dy], [16.2, 8 + dy]], "#ff9ac8");
      sEll(c, 9.5, 12.6 + dy, 9.3, 7.8, MINT);
      // forehead diamond
      stamp(c, [".pWp.", "pPPPd", ".PPd.", "..d.."], 7, 5 + dy, GEM);
      // sparkly eyes, nose, mouth, blush, whiskers
      stamp(c, ["EEE", "EWV", "EVV"], 5, 11 + dy, { E: EYE_INK, W: "#ffffff", V: "#8a5ae0" });
      stamp(c, ["EEE", "VWE", "VVE"], 12, 11 + dy, { E: EYE_INK, W: "#ffffff", V: "#8a5ae0" });
      if (o.blink || o.happy) shutEyes(c, [[5, 11 + dy], [12, 11 + dy]], 3, 3, MINT[1], o.happy);
      sp(c, 9, 14 + dy, "#ff6fa0"); sp(c, 10, 14 + dy, "#ff6fa0");
      sp(c, 8, 15 + dy, EYE_INK); sp(c, 9, 16 + dy, EYE_INK); sp(c, 10, 16 + dy, EYE_INK); sp(c, 11, 15 + dy, EYE_INK);
      [[3, 14], [4, 14], [15, 14], [16, 14]].forEach(([x, y]) => sp(c, x, y + dy, "#ffa6c8"));
      [[-1, 13], [0, 13], [-1, 15], [0, 15], [19, 13], [20, 13], [19, 15], [20, 15]].forEach(([x, y]) => sp(c, x, y + dy, MINT[3]));
      // pink necklace with a gem
      for (let x = 5; x <= 14; x++) sp(c, x, 20 + dy, GEM.P);
      stamp(c, ["pP", "Pd"], 9, 21 + dy, GEM);
    },
  },
];
function VLs(c, x, y0, y1, col) { for (let y = y0; y <= y1; y++) sp(c, x, y, col); }

// shaded outline: each edge pixel takes a deep, purple-shifted shade of the pixel it touches
function finishSprite(raw, amb) {
  const w = raw.width, h = raw.height, rc = raw.getContext("2d");
  const src = rc.getImageData(0, 0, w, h), d = src.data, out = new ImageData(w, h), o = out.data;
  o.set(d);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3]) continue;
    let best = -1, bl = 1e9;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = (yy * w + xx) * 4;
      if (!d[j + 3]) continue;
      const l = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
      if (l < bl) { bl = l; best = j; }
    }
    if (best < 0) continue;
    o[i] = d[best] * 0.3 + 18; o[i + 1] = d[best + 1] * 0.22 + 10; o[i + 2] = d[best + 2] * 0.3 + 32; o[i + 3] = 255;
  }
  if (amb && (amb[0] !== 1 || amb[1] !== 1 || amb[2] !== 1)) {
    for (let i = 0; i < o.length; i += 4) { o[i] *= amb[0]; o[i + 1] *= amb[1]; o[i + 2] *= amb[2]; }
  }
  const s = makeCanvas(w, h);
  s.getContext("2d").putImageData(out, 0, 0);
  return s;
}

// ---------- cache ----------
const spriteCache = new Map();
// o: { pose: "stand"|"L"|"R", dy, blink, happy, fly, flap, amb:[r,g,b] }
function getSprite(ch, o = {}) {
  const amb = o.amb || [1, 1, 1];
  const key = `${ch.id}|${o.pose || "stand"}|${o.dy || 0}|${o.blink ? 1 : 0}|${o.happy ? 1 : 0}|${o.fly ? 1 : 0}|${o.flap ? 1 : 0}|${amb.join(",")}`;
  let s = spriteCache.get(key);
  if (s) return s;
  const raw = makeCanvas(SPR_W, SPR_H), rc = raw.getContext("2d");
  const pose = o.fly ? "stand" : o.pose || "stand";
  ch.draw(rc, { pose, dy: o.dy || 0, sw: pose === "L" ? 1 : pose === "R" ? -1 : 0, blink: o.blink, happy: o.happy, fly: o.fly, flap: o.flap });
  s = finishSprite(raw, amb);
  spriteCache.set(key, s);
  return s;
}

// Head-only icon for roster buttons
function makeIcon(ch, size = 44) {
  const s = getSprite(ch, {});
  const c = makeCanvas(size, size), x = c.getContext("2d");
  x.imageSmoothingEnabled = false;
  x.drawImage(s, OX - 3, OY - 2, 26, 26, 0, 0, size, size);
  return c;
}
