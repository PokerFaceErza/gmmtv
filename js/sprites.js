// ============ Pixel mascot sprites (original fan pixel art) ============
// The mascots are painted at double pixel density (SD sprite pixels per world
// pixel), the same fine grid the backgrounds use for their details.
// Every body part is a shaded shape with its own coloured outline; parts that
// are painted later overlap earlier ones, which leaves clean contour lines
// between them. The result is tinted for the light of the scene and cached.

const SD = 2;                          // sprite pixels per world pixel
const SPR_W = 56, SPR_H = 60;          // sprite size in world pixels
const FOOT = 56;                       // world row just under the feet
const SW = SPR_W * SD, SH = SPR_H * SD;

function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

// ---------- sprite buffer + painter (all coordinates in sprite pixels) ----------
let SB = null;
const _sc = new Map();
function sc(h) { if (typeof h !== "string") return h; let v = _sc.get(h); if (!v) { const n = parseInt(h.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; _sc.set(h, v); } return v; }
const SBAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const sbay = (x, y) => SBAY[((Math.floor(y) & 3) << 2) | (Math.floor(x) & 3)];
const sclamp = (v, a, b) => Math.max(a, Math.min(b, v));

// one pixel; SB.ox/oy shift whole groups of parts (bobbing, arm swing)
function dot(x, y, col, a = 1) {
  if (!col) return;
  x = Math.floor(x + SB.ox); y = Math.floor(y + SB.oy);
  if (x < 0 || y < 0 || x >= SB.w || y >= SB.h) return;
  const c = sc(col), k = (y * SB.w + x) * 4, d = SB.d;
  if (a >= 1 || !d[k + 3]) { d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = a >= 1 ? 255 : Math.round(a * 255); return; }
  d[k] += (c[0] - d[k]) * a; d[k + 1] += (c[1] - d[k + 1]) * a; d[k + 2] += (c[2] - d[k + 2]) * a;
}
function shift(dx, dy, fn) { SB.ox += dx; SB.oy += dy; fn(); SB.ox -= dx; SB.oy -= dy; }

// fill every pixel whose centre is inside; outline = pixels just outside the edge
function shape(bx0, by0, bx1, by1, inside, color, ol) {
  const x0 = Math.floor(bx0) - 1, y0 = Math.floor(by0) - 1, x1 = Math.ceil(bx1) + 1, y1 = Math.ceil(by1) + 1;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x0 + x + 0.5, y0 + y + 0.5)) m[y * w + x] = 1;
  if (ol) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (m[i]) continue;
    if ((x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w])) dot(x0 + x, y0 + y, typeof ol === "function" ? ol(x0 + x + 0.5, y0 + y + 0.5) : ol);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) dot(x0 + x, y0 + y, typeof color === "function" ? color(x0 + x + 0.5, y0 + y + 0.5) : color);
}

// 5-step colour ramps: [highlight, light, base, shade, deep]
function ramp(r, d) { return d > 0.9 ? r[0] : d > 0.58 ? r[1] : d > 0.2 ? r[2] : d > -0.16 ? r[3] : r[4]; }
// round shading, lit from the upper left (dithered between steps)
function sph(cx, cy, rx, ry, r, o = {}) {
  const lx = o.lx != null ? o.lx : -0.42, ly = o.ly != null ? o.ly : -0.62, lz = Math.sqrt(Math.max(0, 1 - lx * lx - ly * ly)), b = o.bias || 0;
  return (x, y) => {
    const nx = (x - cx) / rx, ny = (y - cy) / ry, nz = Math.sqrt(1 - Math.min(1, nx * nx + ny * ny));
    return ramp(r, lx * nx + ly * ny + lz * nz + b + (sbay(x, y) - 0.5) * 0.16);
  };
}
// flat shading: brightest at (x0,y0), darkest at (x1,y1)
function lin(x0, y0, x1, y1, r, b = 0) {
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
  return (x, y) => ramp(r, 1 - sclamp(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1) * 1.55 + b + (sbay(x, y) - 0.5) * 0.16);
}
function inEll(cx, cy, rx, ry, o = {}) {
  const rot = o.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot), f = o.fluff || 0, lobes = o.lobes || 9, ph = o.ph || 0;
  return (x, y) => {
    const dx = x - cx, dy = y - cy, u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
    let n = (u / rx) ** 2 + (v / ry) ** 2;
    if (f) n /= (1 + f * Math.sin(Math.atan2(v / ry, u / rx) * lobes + ph)) ** 2;
    return n <= 1;
  };
}
function inPoly(pts) {
  return (x, y) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
}
function inHeart(cx, cy, s) { return (x, y) => { const u = (x - cx) / s, v = -(y - cy) / s + 0.25; return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0; }; }
const both = (a, b) => (x, y) => a(x, y) && b(x, y);
const either = (...fs) => (x, y) => fs.some((f) => f(x, y));

// shaded ellipse; r = a 5-step ramp (round shading), a colour function or a plain colour
function blob(cx, cy, rx, ry, r, o = {}) {
  const R = Math.max(rx, ry) * (1 + (o.fluff || 0)) + 1;
  let ins = inEll(cx, cy, rx, ry, o);
  if (o.clip) ins = both(ins, o.clip);
  shape(cx - R, cy - R, cx + R, cy + R, ins, Array.isArray(r) ? sph(cx, cy, rx, ry, r, o) : r, o.ol);
}
function pgon(pts, color, ol, clip) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  shape(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), clip ? both(inPoly(pts), clip) : inPoly(pts), color, ol);
}
function heart(cx, cy, s, col, ol) { shape(cx - 2 * s, cy - 2 * s, cx + 2 * s, cy + 2 * s, inHeart(cx, cy, s), col, ol); }
function seg(x0, y0, x1, y1, col, a = 1) {
  const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1;
  for (let i = 0; i <= n; i++) dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, col, a);
}
function path(pts, col) { for (let i = 1; i < pts.length; i++) seg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], col); }
function dots(list, col) { list.forEach(([x, y]) => dot(x, y, col)); }

// ---------- palettes ----------
const FUR = ["#ffffff", "#fcf9f7", "#f1eae7", "#ddd2d2", "#c3b5ba"], FUR_OL = "#8a7684";
const SNOWR = ["#ffffff", "#f9f9fd", "#ececf4", "#d8d8e6", "#bfc0d4"], SNOW_OL = "#7a7a96";
const INKR = ["#6e6a86", "#4c4862", "#312d42", "#231f32", "#181522"], INK_OL = "#0c0a12";
const EYE = "#241a2c";
const BLUSH = "#ffbccb";

// closed eyes: "happy" = upside-down U, otherwise a soft curved line
function shutEye(cx, cy, w, happy, col = EYE) {
  for (let i = -w; i <= w; i++) {
    const t = i / w, yy = happy ? cy - Math.round((1 - t * t) * 2) : cy + Math.round((1 - t * t) * 1.2);
    dot(cx + i, yy, col);
  }
}

// ---------- Mascots ----------
// top: head top in world px inside the sprite (bubbles, arrow) · hw: half width for clicks
// icon: [x, y, size] crop of the head in sprite px (roster buttons, screens)
const CHARACTERS = [
  {
    id: "muvmuv", name: "MUVMUV", about: "Samoyed pup in a kitty hood, with a pink milk carton", color: "#ffa24a", speed: 1,
    quote: "Muv muv~!", fx: "notes", top: 8, hw: 13, icon: [24, 12, 64],
    draw(o) {
      const OR = ["#ffe3b2", "#ffc574", "#ffaa4e", "#f08a36", "#d26c26"], OR_OL = "#8a4216", ST = "#e2722a";
      const EAR_IN = ["#fff0d6", "#ffe0b4", "#ffd09a", "#f4b878", "#e6a060"];
      // feet (they stay on the ground while the body bobs)
      shift(0, -o.y, () => [[45, o.fl], [67, o.fr]].forEach(([fx, ly]) => {
        blob(fx, 106.5 + ly, 7.6, 4.7, FUR, { ol: FUR_OL, ly: -0.9, lx: -0.2 });
        seg(fx - 2.5, 107 + ly, fx - 2.5, 109.5 + ly, "#cbbcc0"); seg(fx + 2.5, 107 + ly, fx + 2.5, 109.5 + ly, "#cbbcc0");
      }));
      // fluffy samoyed tail peeking out on the right
      blob(80, 85, 9, 8, FUR, { fluff: 0.14, lobes: 7, ph: 1, ol: FUR_OL });
      // round fluffy body
      blob(56, 88, 21.5, 17, FUR, { fluff: 0.045, lobes: 14, ol: FUR_OL });
      dots([[42, 98], [43, 99], [70, 99], [69, 100], [50, 102], [62, 102]], "#ddd2d2");
      // orange bandana with a knot
      pgon([[37, 69], [75, 69], [57.5, 81], [54.5, 81]], lin(40, 68, 64, 82, OR, 0.15), OR_OL);
      seg(45, 72, 54, 78, "#e07a30"); seg(67, 72, 58, 78, "#d26c26");
      // pink milk carton held in front
      milkCarton(56, 84);
      // arms hugging the carton, paws on its sides
      shift(0, o.s, () => {
        blob(39.5, 88, 6.5, 9, FUR, { rot: -0.5, fluff: 0.08, lobes: 6, ol: FUR_OL });
        blob(47, 95.5, 4.2, 3.5, FUR, { ol: FUR_OL }); dot(45.5, 97, "#cbbcc0"); dot(47.5, 97.5, "#cbbcc0");
      });
      shift(0, -o.s, () => {
        blob(72.5, 88, 6.5, 9, FUR, { rot: 0.5, fluff: 0.08, lobes: 6, ol: FUR_OL });
        blob(65, 95.5, 4.2, 3.5, FUR, { ol: FUR_OL }); dot(64.5, 97.5, "#cbbcc0"); dot(66.5, 97, "#cbbcc0");
      });
      // kitty-hood ears
      pgon([[29, 45], [32.5, 14], [51, 30]], lin(30, 15, 47, 42, OR), OR_OL);
      pgon([[83, 45], [79.5, 14], [61, 30]], lin(66, 18, 83, 44, OR, -0.35), OR_OL);
      pgon([[34, 38], [35, 21], [46, 30.5]], lin(35, 22, 44, 36, EAR_IN));
      pgon([[78, 38], [77, 21], [66, 30.5]], lin(70, 24, 78, 38, EAR_IN, -0.3));
      // the hood
      blob(56, 50, 27, 23, OR, { ol: OR_OL });
      // tabby stripes on top and on the sides
      [[48, 33.5], [56, 35.5], [64, 33.5]].forEach(([x, y2]) => pgon([[x - 1.8, 27.4], [x + 1.8, 27.4], [x + 0.8, y2], [x - 0.8, y2]], ST));
      [46, 51.5].forEach((yy) => { pgon([[29.4, yy - 1], [35.5, yy - 0.6], [35.5, yy + 0.6], [29.6, yy + 1.2]], ST); pgon([[82.6, yy - 1], [76.5, yy - 0.6], [76.5, yy + 0.6], [82.4, yy + 1.2]], "#d4682a"); });
      // fluffy white face inside the hood
      blob(56, 55.5, 20, 17.5, FUR, { fluff: 0.04, lobes: 17, ol: "#c78f68", bias: 0.12 });
      dots([[38, 52], [39, 60], [73, 52], [72, 60], [41, 68], [70, 68], [37, 56], [74, 56]], "#e6dcdb");
      // eyes
      [47.5, 64.5].forEach((ex) => {
        if (o.blink || o.happy) shutEye(ex, 55.5, 3, o.happy);
        else {
          blob(ex, 55, 2.7, 3.4, EYE);
          dots([[ex - 1.6, 53], [ex - 0.6, 53], [ex - 1.6, 54]], "#ffffff"); dot(ex + 1, 56.8, "#8a7c9c");
        }
      });
      // blush, tongue, mouth, nose
      blob(42.5, 61.5, 3.8, 2.3, BLUSH); blob(69.5, 61.5, 3.8, 2.3, BLUSH);
      dots([[41, 61], [43, 61], [68, 61], [70, 61]], "#ffd6de");
      blob(56, 65.8, 2.4, 2.6, ["#ffc0c8", "#ff98a6", "#ff7c8e", "#e85c72", "#c8445c"], { ol: "#a8384e" });
      seg(56, 65, 56, 67, "#e2566e");
      path([[52.5, 62.5], [54, 64], [55.5, 63], [56.5, 63], [58, 64], [59.5, 62.5]], "#6a3a4a");
      blob(56, 60.2, 2.9, 2, EYE); dot(55, 59.5, "#7a6a84");
    },
  },
  {
    id: "lunar", name: "LUNAR", about: "Baby panda-duck hatching from an egg, with a forget-me-not", color: "#ffd23a", speed: 0.9,
    quote: "Quack quack!", fx: "moon", top: 12, hw: 13, icon: [24, 18, 64],
    draw(o) {
      const BEAK = ["#fff3b0", "#ffe36a", "#ffcf30", "#f2ac1c", "#d68a10"], BEAK_OL = "#94560c";
      const EGG = ["#ffffff", "#fdfbf4", "#efeadd", "#dcd5c3", "#c2baa4"], EGG_OL = "#857a64";
      const PETAL = ["#e8f6ff", "#b4e0ff", "#84c6f4", "#5aa8e0", "#3a88c4"];
      // yellow duck feet below the egg
      shift(0, -o.y, () => [[46, o.fl, -1], [66, o.fr, 1]].forEach(([fx, ly, d]) => {
        blob(fx + d, 108 + ly, 6.8, 3.4, ["#ffe680", "#ffc83a", "#f5a822", "#e08a14", "#c06e0c"], { ol: "#8a4e08", ly: -0.95, lx: 0 });
        dot(fx - 2 + d, 110 + ly, "#d68a10"); dot(fx + 2 + d, 110 + ly, "#d68a10");
      }));
      // panda shoulders + white chest
      blob(56, 81, 20, 11.5, INKR, { ol: INK_OL });
      blob(56, 85, 10.5, 7.5, SNOWR);
      // cracked eggshell around the lower body (zig-zag rim)
      const zig = (x) => 88.5 + Math.abs(((((x - 34) % 8) + 8) % 8) - 4) * 0.95;
      blob(56, 95, 22, 10.5, EGG, { ol: EGG_OL, clip: (x, y) => y > zig(x) });
      path([[42, 95], [44.5, 98], [43, 100.5]], "#cfc7b2"); path([[66, 97], [68.5, 99], [67.5, 102]], "#cfc7b2");
      dots([[39, 96], [40, 95], [40, 97]], "#ffffff");
      // black arms resting on the shell
      shift(0, o.s, () => blob(37.5, 85, 6, 9.5, INKR, { rot: 0.4, ol: INK_OL }));
      shift(0, -o.s, () => blob(74.5, 85, 6, 9.5, INKR, { rot: -0.4, ol: INK_OL }));
      // round black ears + big round head
      blob(34, 31, 8.5, 8.5, INKR, { ol: INK_OL }); blob(78, 31, 8.5, 8.5, INKR, { ol: INK_OL });
      blob(56, 51.5, 27.5, 23, SNOWR, { ol: SNOW_OL });
      // little heart-shaped tuft on top
      heart(56, 27.6, 2.5, "#ffffff", SNOW_OL);
      // tilted eye patches
      blob(44, 53.5, 7.6, 10.2, INKR, { rot: 0.55 }); blob(68, 53.5, 7.6, 10.2, INKR, { rot: -0.55 });
      if (o.blink || o.happy) { shutEye(45, 52.5, 3.5, o.happy, "#ffffff"); shutEye(67, 52.5, 3.5, o.happy, "#ffffff"); }
      else {
        // left eye: round with a navy pupil and a teal glint
        blob(45, 52, 5, 5, "#ffffff"); blob(45, 52, 5, 5, "#dfe3f0", { clip: (x, y) => y > 55 });
        blob(45.6, 52.6, 3.4, 3.4, "#151a2c");
        dots([[47.6, 54], [46.6, 55], [47.6, 53]], "#4ec6d8");
        dots([[43.6, 50.6], [44.6, 50.6], [43.6, 51.6], [44.6, 51.6]], "#ffffff");
        // right eye: a teal heart for a pupil
        blob(67, 52, 5, 5, "#ffffff"); blob(67, 52, 5, 5, "#dfe3f0", { clip: (x, y) => y > 55 });
        heart(67, 52.4, 2.9, "#2eb0c8", "#18667e");
        dots([[65.6, 50.6], [66.6, 50.6], [65.6, 51.6]], "#d8fbff");
      }
      // blush + duck bill
      blob(36.5, 63, 3.8, 2.3, BLUSH); blob(75.5, 63, 3.8, 2.3, BLUSH);
      blob(56, 64.3, 6.2, 2.8, ["#ffd860", "#f8bc2c", "#eaa21c", "#d4880e", "#b46c08"], { ol: BEAK_OL });
      blob(56, 61.3, 8.4, 4.8, BEAK, { ol: BEAK_OL });
      seg(51, 59.2, 54.5, 58.6, "#fff8d0"); dot(53, 60.5, "#c88a10"); dot(59, 60.5, "#c88a10");
      // forget-me-not on the head
      const fx = 70, fy = 33.5;
      for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k * Math.PI * 2) / 5; blob(fx + Math.cos(a) * 3.6, fy + Math.sin(a) * 3.6, 3.3, 3.3, PETAL, { ol: "#2a6aa0" }); }
      blob(fx, fy, 2.1, 2.1, ["#fff8c0", "#ffe878", "#ffd23a", "#e8b020", "#c89010"], { ol: "#b08010" }); dot(fx - 0.6, fy - 0.6, "#ffffff");
    },
  },
  {
    id: "any", name: "ANY", about: "Little girl in a bunny suit with butterfly wings", color: "#ff7aa8", speed: 1.05, canFly: true,
    quote: "Flutter flutter~", fx: "butterfly", top: 4, hw: 13, icon: [22, 10, 68],
    draw(o) {
      const PINK = ["#ffe8f0", "#ffc4d8", "#ffa2c0", "#f282a8", "#d8648c"];
      const PEACH = ["#ffecd8", "#ffd0a4", "#ffb47a", "#f0925a", "#d47440"];
      const HAIR = ["#6a6486", "#3e3850", "#2a2436", "#1f1a29", "#15111c"];
      const SKIN = ["#fffaf5", "#fff1e8", "#ffe4d6", "#f5ceba", "#e4b29e"];
      // butterfly wings on her back
      anyWings(o);
      // socks + mismatched pink / peach shoes
      shift(0, -o.y, () => [[48, o.fl, PINK, "#b84a76"], [64, o.fr, PEACH, "#a85428"]].forEach(([fx, ly, sh, ol]) => {
        pgon([[fx - 2.6, 99 + ly], [fx + 2.6, 99 + ly], [fx + 2.6, 106 + ly], [fx - 2.6, 106 + ly]], lin(fx - 2, 99, fx + 3, 106, SNOWR), SNOW_OL);
        blob(fx, 107.6 + ly, 5.6, 3.4, sh, { ol, ly: -0.9, lx: -0.3 });
        seg(fx - 3, 106.4 + ly, fx + 1, 106.4 + ly, "#ffffff");
      }));
      // flowing white bunny-suit robe with a soft wavy hem
      const hem = (x) => 101 + Math.sin(((x - 31) / 50) * Math.PI * 3) * 1.4;
      const robeIn = (x, y) => { if (y < 70 || y > hem(x)) return false; const t = (y - 70) / 31; return x > 39 - t * 7.5 && x < 73 + t * 7.5; };
      shape(30, 69, 82, 104, robeIn, (x, y) => {
        const fold = Math.abs(x - 47) < 0.8 || Math.abs(x - 63.5) < 0.8 ? 1 : 0;
        return ramp(SNOWR, 0.95 - (x - 32) / 42 - fold * 0.45 + (sbay(x, y) - 0.5) * 0.16);
      }, SNOW_OL);
      // little orange "Any" butterfly logo
      dots([[65, 91], [66, 90], [66, 91], [67, 92], [69, 91], [70, 90], [70, 91], [68, 93], [68, 94]], "#ff8a3a");
      dots([[66, 93], [70, 93], [67, 94], [69, 94]], "#ff6a8a");
      // sleeves
      shift(0, o.s, () => blob(34.5, 83, 5, 8.5, SNOWR, { rot: 0.5, ol: SNOW_OL }));
      shift(0, -o.s, () => blob(77.5, 83, 5, 8.5, SNOWR, { rot: -0.5, ol: SNOW_OL }));
      // tall bunny ears with pink insides
      blob(44, 22, 6.3, 14.5, SNOWR, { rot: -0.14, ol: SNOW_OL });
      blob(68, 22, 6.3, 14.5, SNOWR, { rot: 0.14, ol: SNOW_OL, bias: -0.15 });
      blob(44.4, 21, 3, 10.5, lin(44, 10, 44, 32, PINK, -0.55), { rot: -0.14 });
      blob(67.6, 21, 3, 10.5, lin(68, 10, 68, 32, PINK, -0.6), { rot: 0.14 });
      // the hood
      blob(56, 54, 25.5, 23.5, SNOWR, { ol: SNOW_OL });
      // black bob haircut, face, blunt bangs
      blob(56, 57.5, 19.5, 17, HAIR, { ol: "#0e0b14" });
      blob(56, 63.5, 13.6, 11, SKIN, { bias: 0.15 });
      const bang = (x) => 57.5 + (Math.floor(x) % 5 === 0 ? 1.4 : 0) + (Math.floor(x) % 7 === 3 ? -0.8 : 0);
      shape(37, 40, 75, 60, both(inEll(56, 57.5, 19.5, 17), (x, y) => y < bang(x) || x < 42.5 || x > 69.5), sph(56, 57.5, 19.5, 17, HAIR));
      // hair shine
      for (let i = 0; i <= 16; i++) { const t = i / 16; dot(45 + t * 16, 47.5 - Math.sin(t * Math.PI) * 2.6, i > 3 && i < 13 ? "#8a84a8" : "#5a5470"); }
      // two hair clips (orange + pink)
      pgon([[62.5, 48.5], [68.5, 44], [69.8, 45.6], [63.8, 50.1]], "#ff9a4a", "#a84a18");
      pgon([[65.5, 51], [71.5, 46.5], [72.8, 48.1], [66.8, 52.6]], "#ff7aa8", "#a83a62");
      // eyes peeking under the bangs, blush, tiny mouth
      if (o.blink || o.happy) { shutEye(50, 61, 2, o.happy); shutEye(62, 61, 2, o.happy); }
      else [50, 62].forEach((ex) => { blob(ex, 61, 1.7, 2.3, EYE); dot(ex - 1, 59.8, "#ffffff"); });
      blob(45.5, 65.5, 3.3, 1.9, BLUSH); blob(66.5, 65.5, 3.3, 1.9, BLUSH);
      if (o.happy) blob(56, 68, 1.8, 1.3, "#d45a72"); else { dot(55.5, 68, "#d45a72"); dot(56.5, 68, "#d45a72"); }
    },
  },
  {
    id: "jewel", name: "JEWEL", about: "White fox with a red ribbon and a glam pink hair roller", color: "#ff5a7a", speed: 1.15,
    quote: "Shine bright~!", fx: "gems", top: 6, hw: 12, icon: [24, 10, 64],
    draw(o) {
      const MAROON = ["#ec7a88", "#c8404e", "#a62a3c", "#841c2e", "#5e1220"], J_OL = "#b07088";
      const BOW = ["#ff7a84", "#e03a4c", "#bc2838", "#94182a", "#6a0e1e"], BOW_OL = "#540a18";
      const IRIS = ["#f0c084", "#d0925a", "#a86a3e", "#804a2a", "#5c3018"];
      // big fluffy tail with a deep-red stripe
      const tx = 84, ty = 86, trot = -0.75, tcs = Math.cos(trot), tsn = Math.sin(trot);
      const tShade = sph(tx, ty, 18, 8.5, FUR), mShade = sph(tx, ty, 18, 8.5, MAROON);
      shape(62, 66, 106, 104, inEll(tx, ty, 18, 8.5, { rot: trot, fluff: 0.08, lobes: 11 }), (x, y) => {
        const dx = x - tx, dy = y - ty, u = (dx * tcs + dy * tsn) / 18, v = (-dx * tsn + dy * tcs) / 8.5;
        return u > -0.6 && u < 0.62 && v > 0.08 - Math.sin(u * 9) * 0.08 ? mShade(x, y) : tShade(x, y);
      }, J_OL);
      heart(tx + 7.5, ty - 2.5, 1.6, "#ff9ac0");
      // legs
      shift(0, -o.y, () => [[50, o.fl], [62, o.fr]].forEach(([fx, ly]) => {
        blob(fx, 104.5 + ly, 4.7, 6.6, FUR, { ol: J_OL });
        dot(fx - 1.5, 109 + ly, "#d8bcc8"); dot(fx + 1.5, 109 + ly, "#d8bcc8");
      }));
      // slim body + arms
      blob(56, 88, 14.5, 14.5, FUR, { ol: J_OL });
      shift(0, o.s, () => blob(42.5, 87, 4.4, 8.6, FUR, { rot: 0.3, ol: J_OL }));
      shift(0, -o.s, () => blob(69.5, 87, 4.4, 8.6, FUR, { rot: -0.3, ol: J_OL }));
      // pink infinity sign on the chest
      for (let i = 0; i < 48; i++) { const t = (i / 48) * Math.PI * 2, d = 1 + Math.sin(t) ** 2; dot(56 + (5 * Math.cos(t)) / d, 88 + (5 * Math.sin(t) * Math.cos(t)) / d, "#f07aa0"); }
      // collar + red ribbon bow
      pgon([[44, 72], [68, 72], [66.5, 75.5], [45.5, 75.5]], lin(46, 72, 66, 76, MAROON), BOW_OL);
      pgon([[56, 75], [47.5, 70.5], [45.8, 75], [47.5, 80]], lin(47, 71, 56, 80, BOW), BOW_OL);
      pgon([[56, 75], [64.5, 70.5], [66.2, 75], [64.5, 80]], lin(57, 71, 66, 80, BOW, -0.2), BOW_OL);
      pgon([[54.5, 76], [51.5, 82.5], [54.5, 81.5]], BOW[3], BOW_OL); pgon([[57.5, 76], [60.5, 82.5], [57.5, 81.5]], BOW[3], BOW_OL);
      blob(56, 75, 2.6, 2.4, BOW, { ol: BOW_OL });
      // tall pointy ears with deep-red insides
      pgon([[31.5, 49], [35.5, 11], [55, 37]], lin(33, 12, 50, 44, FUR), J_OL);
      pgon([[80.5, 49], [76.5, 11], [57, 37]], lin(70, 14, 80, 48, FUR, -0.3), J_OL);
      pgon([[36.5, 43], [38.5, 18], [50.5, 35.5]], lin(37, 19, 48, 40, MAROON));
      pgon([[75.5, 43], [73.5, 18], [61.5, 35.5]], lin(68, 22, 76, 42, MAROON, -0.3));
      // head with fluffy cheek tufts
      const headIn = either(inEll(56, 54, 24.5, 19.5),
        inPoly([[34, 51.5], [25, 58.5], [35.5, 59.5]]), inPoly([[34.5, 57.5], [28, 66.5], [39.5, 64.5]]),
        inPoly([[78, 51.5], [87, 58.5], [76.5, 59.5]]), inPoly([[77.5, 57.5], [84, 66.5], [72.5, 64.5]]));
      shape(24, 34, 88, 74, headIn, sph(56, 52, 27, 21, FUR, { bias: 0.1 }), J_OL);
      dots([[38, 43], [39, 42], [73, 43], [72, 42]], "#ffd6e2");
      // glam pink hair roller + hexagon gem on the forehead
      shape(49.5, 37, 62.5, 43, (x, y) => x > 49.5 && x < 62.5 && y > 37.5 && y < 42.5 && !((x < 50.5 || x > 61.5) && (y < 38.5 || y > 41.5)),
        (x, y) => ([53, 56, 59].some((sx) => Math.abs(x - sx) < 0.6) ? "#e8789e" : y < 39.5 ? "#ffd2e2" : "#ffb0c8"), "#b8507c");
      const hex = [0, 1, 2, 3, 4, 5].map((k) => [65.8 + Math.cos((k * Math.PI) / 3) * 3.8, 40 + Math.sin((k * Math.PI) / 3) * 3.6]);
      pgon(hex, lin(63, 37, 68.5, 43, ["#ffeef4", "#ffc2d8", "#ff94b8", "#e46a96", "#c04c78"]), "#9c3466");
      dot(64.8, 38.6, "#ffffff"); dot(65.8, 38.6, "#ffffff");
      // sharp, captivating eyes with winged lashes
      [[46.5, -1], [65.5, 1]].forEach(([ex, sg]) => {
        const ey = 56.5;
        if (o.blink || o.happy) {
          shutEye(ex, ey, 5, o.happy, "#2a1418");
          seg(ex + sg * 5, ey + (o.happy ? 0 : 1), ex + sg * 7.5, ey - 2, "#2a1418");
        } else {
          const sclera = inEll(ex, ey, 6.2, 4.9);
          shape(ex - 7, ey - 6, ex + 7, ey + 6, sclera, (x, y) => (y > ey + 2.5 ? "#efe6ee" : "#fdfafc"));
          blob(ex - sg * 0.4, ey + 0.5, 4.4, 4.4, lin(ex, ey + 4.5, ex, ey - 4, IRIS), { clip: sclera });
          blob(ex - sg * 0.4, ey + 0.6, 2.4, 2.6, "#2a120c", { clip: sclera });
          dots([[ex - 2.4 - sg * 0.4, ey - 2], [ex - 1.4 - sg * 0.4, ey - 2], [ex - 2.4 - sg * 0.4, ey - 1]], "#ffffff");
          dot(ex + 1.4 - sg * 0.4, ey + 2.2, "#ffe6c8");
          // thick upper lash line ending in a flick
          for (let i = -6.5; i <= 6.5; i += 0.5) { const t = i / 6.6, yy = ey - Math.sqrt(Math.max(0, 1 - t * t)) * 5 - 0.2; dot(ex + i, yy, "#22121a"); if (sg * i > -3) dot(ex + i, yy - 1, "#22121a"); }
          seg(ex + sg * 6.4, ey - 1.5, ex + sg * 8.6, ey - 4, "#22121a"); seg(ex + sg * 6.2, ey - 2.5, ex + sg * 8.2, ey - 5, "#22121a");
          for (let i = 1.5; i <= 6; i += 0.5) dot(ex + sg * i, ey + Math.sqrt(Math.max(0, 1 - (i / 6.4) ** 2)) * 4.9 + 0.6, "#a06a7c");
        }
        // thin, slightly angled brows
        seg(ex - sg * 2.5, 48.5, ex + sg * 5, 46.8, "#6a3a4a");
      });
      // blush, tiny nose, little "w" mouth
      blob(38.5, 63.5, 3.6, 2.2, BLUSH); blob(73.5, 63.5, 3.6, 2.2, BLUSH);
      dots([[37, 63], [38.5, 62.5], [72, 63], [73.5, 62.5]], "#ffd8e2");
      pgon([[54.4, 62], [57.6, 62], [56, 64]], "#e07a98");
      path([[53.3, 65.3], [54.6, 66.6], [56, 65.6], [57.4, 66.6], [58.7, 65.3]], "#8a3a52");
    },
  },
];

// Any's butterfly wings (bigger and flapping while flying)
function anyWings(o) {
  const B = ["#f4fbff", "#d8f0fc", "#b2dcf4", "#90c4e8", "#74aad6"], Pk = ["#fff2f8", "#ffdcec", "#ffc0da", "#f2a2c4", "#d884aa"];
  const fly = !!o.fly, up = fly && o.flap, k = fly ? (up ? 0.72 : 1.2) : 0.92;
  [-1, 1].forEach((sg) => {
    const ux = 56 + sg * (17 + 9 * k), uy = up ? 64 : 70, rot = sg * (up ? 0.25 : 0.7);
    blob(ux, uy, 9.5 * k + 1.5, 13.5, B, { rot, ol: "#6a84b8" });
    blob(ux + sg * 1.5, uy - 2, 5 * k, 7, "#f2dcf6", { rot });
    dot(ux + sg * 3 * k, uy - 6, "#ffffff"); dot(ux + sg * 4 * k, uy - 5, "#ffffff"); dot(ux - sg, uy + 5, "#ffd2ea");
    blob(56 + sg * (15 + 6 * k), up ? 84 : 89, 6.5 * k + 1.5, 8.5, Pk, { rot: -sg * 0.5, ol: "#b86a96" });
    dot(56 + sg * (17 + 6 * k), 91, "#ffffff");
  });
}

// Muvmuv's pink milk carton (x = centre, y = top of the gable)
function milkCarton(x, y) {
  const P1 = ["#ffe6f0", "#ffc2da", "#ffa2c6", "#f282b0", "#d66494"], OL = "#9a3868";
  pgon([[x + 6.5, y + 6], [x + 10, y + 4.5], [x + 10, y + 18.5], [x + 6.5, y + 20]], "#e06e9c", OL);
  pgon([[x, y], [x + 3.5, y - 1.5], [x + 10, y + 4.5], [x + 6.5, y + 6]], "#f08cb6", OL);
  pgon([[x - 6.5, y + 6], [x, y], [x + 6.5, y + 6]], "#ffd0e2", OL);
  pgon([[x - 0.6, y - 0.4], [x + 3.4, y - 2.6], [x + 4.6, y - 1.4], [x + 0.6, y + 0.6]], "#fff0f6", OL);
  pgon([[x - 6.5, y + 6], [x + 6.5, y + 6], [x + 6.5, y + 20], [x - 6.5, y + 20]], lin(x - 6, y + 6, x + 6, y + 20, P1, 0.35), OL);
  heart(x, y + 12, 2.6, "#ffffff", "#ffd2e4");
  seg(x - 5, y + 17.5, x + 5, y + 17.5, "#fff4f8");
}

// light of the scene + a soft dark rim around the silhouette
function finishSprite(buf, amb) {
  const w = buf.w, h = buf.h, d = buf.d, out = new ImageData(w, h), o = out.data;
  o.set(d);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3]) continue;
    let best = -1, bl = 1e9;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = (yy * w + xx) * 4;
      if (d[j + 3] < 200) continue;
      const l = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
      if (l < bl) { bl = l; best = j; }
    }
    if (best < 0) continue;
    o[i] = d[best] * 0.25 + 14; o[i + 1] = d[best + 1] * 0.2 + 8; o[i + 2] = d[best + 2] * 0.28 + 26; o[i + 3] = 120;
  }
  if (amb && (amb[0] !== 1 || amb[1] !== 1 || amb[2] !== 1)) for (let i = 0; i < o.length; i += 4) { o[i] *= amb[0]; o[i + 1] *= amb[1]; o[i + 2] *= amb[2]; }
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
  const pose = o.fly ? "stand" : o.pose || "stand", y = (o.dy || 0) * SD;
  SB = { w: SW, h: SH, d: new Uint8ClampedArray(SW * SH * 4), ox: 0, oy: y };
  ch.draw({ pose, y, s: pose === "L" ? 2 : pose === "R" ? -2 : 0, fl: pose === "L" ? -3 : 0, fr: pose === "R" ? -3 : 0, blink: o.blink, happy: o.happy, fly: o.fly, flap: o.flap });
  s = finishSprite(SB, amb);
  SB = null;
  spriteCache.set(key, s);
  return s;
}

// Head-only icon for roster buttons
function makeIcon(ch, size = 44) {
  const s = getSprite(ch, {}), [ix, iy, is] = ch.icon;
  const c = makeCanvas(size, size), x = c.getContext("2d");
  x.imageSmoothingEnabled = false;
  x.drawImage(s, ix, iy, is, is, 0, 0, size, size);
  return c;
}
