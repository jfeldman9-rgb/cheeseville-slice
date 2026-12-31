// Draws the effect sheet: every soft puff, hit burst, cheese splash, shockwave, spark and small shape the game throws about.
//   node tools/bake-flipbooks.mjs [--preview=/tmp/look.png]        writes assets/fx/sheet.png
// After changing the sheet, run tools/opt-textures.mjs for its KTX2 and sprite bounds.
// Node only, no packages. The same dice every time, so the same file comes out. Replace a row when Game Art's own `fx_*` sheets arrive.
//
// One 1024 px picture, 8 x 8 frames of 128. Two channels carry the picture, blue is empty:
//   red    how deep inside the shape a pixel is: 0 at the edge, 255 well inside. sprites.js cuts it at a rising level, so
//          a puff eats itself away with a clean edge at any size on screen, instead of just fading.
//   green  light on paint (smoke, cheese), heat in fire (hits, sparks): 0 dark or cool, 255 lit or white-hot. Colour comes from the game.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CELL = 128, GRID = 8, SIZE = CELL * GRID;
// Where each flipbook starts, and how many frames it has. sprites.js has the same list; a test compares the two.
export const BOOKS = { puff: [0, 16], hit: [16, 16], splash: [32, 16], shock: [48, 8], glow: [56, 1], spark: [57, 1], glint: [58, 1], star: [59, 1], crumb: [60, 1], drop: [61, 1], tuft: [62, 1], crown: [63, 1] };

const { sin, cos, abs, min, max, hypot, atan2, sqrt, PI, floor, exp } = Math;
const clamp = v => min(1, max(0, v)), mix = (a, b, k) => a + (b - a) * k, step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, out3 = t => 1 - (1 - clamp(t)) ** 3;
const dice = seed => () => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; let h = Math.imul(seed ^ seed >>> 12, 0x297a2d39); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 974711) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w); let s = 0;
  for (let n = 0; n < 8; n++) s += hash(i + (n & 1), j + (n >> 1 & 1), k + (n >> 2)) * (n & 1 ? a : 1 - a) * (n & 2 ? b : 1 - b) * (n & 4 ? c : 1 - c); return s;
}
const cloudy = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z + 9) * 0.3 + noise(x * 4.3, y * 4.3, z + 17) * 0.15;
const LIGHT = [-0.42, 0.72, 0.55];
const lit = (h, x, y, e = 0.02) => { const a = h(x, y), dx = (h(x + e, y) - a) / e, dy = (h(x, y + e) - a) / e, l = hypot(dx, dy, 1); return (-dx * LIGHT[0] - dy * LIGHT[1] + LIGHT[2]) / l; };

// ---------- flipbooks: (x, y from -1 to 1, y up; f from 0 to 1) => [body, light] ----------
// Smoke and dust: round lobes that swell, drift apart and are eaten away from the thin parts in.
const lobes = (() => { const r = dice(77), l = [[0.02, -0.02, 0.36, 0]]; for (const [n, far, big] of [[6, 0.3, 0.27], [10, 0.52, 0.19]]) for (let i = 0; i < n; i++) { const a = (i + r() * 0.8) / n * PI * 2, d = far * (0.82 + r() * 0.36); l.push([cos(a) * d, sin(a) * d * 0.9, big * (0.72 + r() * 0.6), 0.1 * r() + (far > 0.4 ? 0 : 0.07)]); } return l; })();
const most = (list, k) => { let m = -9; for (const v of list) m = max(m, v); let s = 0; for (const v of list) s += exp((v - m) * k); return m + Math.log(s) / k; };
function puff(x, y, f) {
  const go = out3(f * 1.15), far = 0.42 + 0.66 * go, big = 0.72 + 0.42 * go, wx = x + (cloudy(x * 3 + 3, y * 3 - f, f * 1.5) - 0.5) * 0.17, wy = y + (cloudy(x * 3 - 8, y * 3 - f, f * 1.5 + 4) - 0.5) * 0.17;
  const height = (u, v) => most(lobes.map(([a, b, r, z]) => { const R = r * big, d2 = R * R - (u - a * far) ** 2 - (v - b * far - 0.06 * go) ** 2; return d2 > 0 ? z + sqrt(d2) : z - sqrt(-d2) * 1.6; }), 13);
  const deep = most(lobes.map(([a, b, r]) => r * big - hypot(wx - a * far, wy - b * far - 0.06 * go)), 26); if (deep < 0) return [0, 0.5];
  const eat = step(0.18, 1, f) * (0.12 + 1.25 * cloudy(x * 3.1 - 7, y * 3.1 - f * 1.8, 5)), l = lit(height, wx, wy, 0.03), crease = clamp(1 - height(wx, wy) * 2.3);
  return [clamp(clamp(deep * 5.2) * 1.12 - eat * 0.95) * (1 - step(0.92, 1, f)), clamp(0.4 + 0.52 * l + 0.17 * y - crease * 0.22 + (cloudy(x * 6, y * 6, f * 2) - 0.5) * 0.2)];
}
// A blow: a white-hot heart and long spikes that shoot out, then let go of the middle and thin away, with a ragged ring of fire behind them.
const spikes = (() => { const r = dice(5), l = []; for (let i = 0; i < 22; i++) l.push([(i + (r() - 0.5) * 0.9) / 22 * PI * 2, i % 4 ? 0.34 + r() * 0.36 : 0.8 + r() * 0.17, 0.022 + r() * 0.036 + (i % 4 ? 0 : 0.03), r() * 0.2]); return l; })();
function hit(x, y, f) {
  const r = hypot(x, y) + 1e-6, a = atan2(y, x); let body = 0, heat = 0; const add = (b, h) => { if (b > 0) { heat = max(heat, h * min(1, b * 3)); body = max(body, b); } };
  const heart = 0.5 * step(-0.05, 0.1, f) * (1 - step(0.1, 0.5, f)); if (heart > 0.02) add(clamp((1 - r / heart) * 1.6), 1);
  for (const [at, long, wide, late] of spikes) {
    const t = clamp((f - late * 0.4) / (1 - late * 0.4)), tip = long * out3(t * 3.4) + 0.02, root = tip * step(0.1, 0.8, t) * 0.96, s = (r - root) / max(0.02, tip - root), da = abs(((a - at + PI * 5) % (PI * 2)) - PI); if (s <= 0 || s >= 1 || da > 0.9) continue;
    const w = wide * (1 - s) ** 0.75 * min(1, s * 5 + 0.25) * (1 - t * 0.55) * 2; add(clamp((1 - r * sin(da) / max(w, 0.004)) * 1.4) * (1 - step(0.8, 1, t)), clamp(1.08 - 0.45 * s - t * 0.55));
  }
  const ring = 0.14 + 0.5 * out3(f * 1.3) + 0.12 * (cloudy(cos(a) * 1.7 + 4, sin(a) * 1.7, 2) - 0.5), rag = cloudy(cos(a) * 3.4 + 4, sin(a) * 3.4, f * 2.4 + r * 3.2), shell = 1 - abs(r - ring) / (0.27 * (1 - f * 0.4));
  if (f < 0.75) add(clamp(shell * 1.25 + 0.42 - rag * (1.35 + f * 1.9)) * step(0, 0.07, f), clamp(0.72 - f * 0.75 + (0.5 - rag) * 0.7));
  return [body * (1 - step(0.9, 1, f)), heat];
}
// Melted cheese thrown outward: fingers with heavy tips that pull thin, snap into drops, and fall.
const fingers = (() => { const r = dice(23), l = []; for (let i = 0; i < 12; i++) l.push([(i + (r() - 0.5) * 0.9) / 12 * PI * 2 + 0.2, 0.36 + r() ** 0.7 * 0.5, 0.07 + r() * 0.085]); return l; })();
function splash(x, y, f) {
  const go = out3(f * 1.25), fall = -0.3 * f * f, balls = [[0, fall * 0.4, 0.37 * (1 - f * 0.95)]];
  for (const [a, far, r] of fingers) {
    const reach = far * go, up = sin(a) * reach + fall * (0.6 + far) + 0.12 * sin(f * PI), px = cos(a) * reach; balls.push([px, up, r * (1.1 - 0.45 * f)]);
    for (const k of [0.3, 0.48, 0.64, 0.8]) balls.push([px * k, up * k, r * (0.98 - k * 0.34) * (1 - f * (0.95 + k * 0.55))]); if (f > 0.4) balls.push([px * 0.74, up * 0.74 + 0.05, r * 0.42 * (1 - f * 0.6)]);
  }
  const sd = (u, v) => { let s = 9; for (const [a, b, r] of balls) { if (r <= 0.004) continue; const d = hypot(u - a, v - b) - r, k = 0.075, h = clamp(0.5 + 0.5 * (s - d) / k); s = mix(s, d, h) - k * h * (1 - h); } return s; };
  const d = sd(x, y); if (d > 0) return [0, 0.5]; const h = (u, v) => sqrt(max(0, -sd(u, v)) * 0.36), l = lit(h, x, y, 0.012);
  return [clamp(-d * 11) * (1 - step(0.9, 1, f)), clamp(0.44 + 0.34 * l + 0.55 * step(0.88, 0.97, l))];
}
// A ring thrown out along the ground: a hard bright front, streaks dragged behind it, gaps where it tears.
function shock(x, y, f) {
  const r = hypot(x, y), a = atan2(y, x), R = 0.3 + 0.64 * out3(f * 1.15), tail = 0.34 * (1 - f * 0.55), s = (R - r) / tail; if (s < -0.12 || s > 1) return [0, 0];
  const streak = noise(cos(a) * 9 + 20, sin(a) * 9 + 20, r * 1.2 - f * 2) * 0.65 + noise(cos(a) * 21 + 50, sin(a) * 21 + 50, 3) * 0.35, tear = noise(cos(a) * 3 + 8, sin(a) * 3 + 8, f * 1.4), front = 1 - step(0, 0.2, abs(s - 0.06)), back = s > 0 ? (1 - s) ** 1.5 * step(0.28, 0.72, streak) : 0;
  return [clamp((front * 1.1 + back * 0.8) - step(0.35, 1, f) * (0.35 + tear * 1.1)), clamp(front * (1.1 - f * 0.5) + back * 0.42)];
}

// ---------- single shapes ----------
// How far inside a drawn outline a point is, negative outside.
function inside(points) { return (x, y) => { let d = 9, on = false; for (let i = 0, j = points.length - 1; i < points.length; j = i++) { const [ax, ay] = points[i], [bx, by] = points[j], ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)); d = min(d, hypot(x - ax - ex * t, y - ay - ey * t)); if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) on = !on; } return on ? d : -d; }; }
const starShape = inside(Array.from({ length: 10 }, (_, i) => { const a = i * PI / 5, r = i % 2 ? 0.42 : 0.9; return [sin(a) * r, cos(a) * r]; })), chunk = inside([[-0.62, -0.5], [-0.78, 0.18], [-0.3, 0.66], [0.36, 0.6], [0.76, 0.14], [0.52, -0.56], [-0.06, -0.72]]);
const crownShape = inside([[-0.62, -0.62], [-0.84, 0.34], [-0.42, 0], [-0.24, 0.6], [0, 0.12], [0.24, 0.6], [0.42, 0], [0.84, 0.34], [0.62, -0.62]]);
const hairs = (() => { const r = dice(41); return Array.from({ length: 7 }, (_, i) => [(i - 3) * 0.2 + (r() - 0.5) * 0.08, 0.7 + r() * 0.24, (i - 3) * 0.12]); })();
const ONE = {
  glow: (x, y) => { const k = max(0, 1 - x * x - y * y); return [k * k, k ** 5]; },
  // Its head is up. sprites.js lays that along the way it flies.
  spark: (x, y) => { const t = (y + 0.96) / 1.8, w = t < 0 || t > 1.06 ? 0 : 0.26 * t ** 1.3 * sqrt(max(0, 1 - max(0, (t - 0.86) / 0.2) ** 2)); return w > 0.002 ? [clamp((1 - abs(x) / w) * 1.5), clamp(t * 1.05)] : [0, 0]; },
  glint: (x, y) => { const s = (sqrt(abs(x)) + sqrt(abs(y))) ** 2, r = hypot(x, y); return [clamp((0.97 - s) * 1.6 + max(0, 0.24 - r) * 3), clamp(1.15 - s * 0.7)]; },
  star: (x, y) => { const d = starShape(x, y) + 0.045, k = floor(atan2(x, y) / (PI / 5) + 20) % 2; return [clamp(d * 9), clamp(0.55 + (k ? 0.3 : -0.08) + y * 0.18)]; },
  crumb: (x, y) => { const d = chunk(x, y), hole = min(hypot(x - 0.24, (y + 0.16) * 1.1) - 0.2, hypot(x + 0.36, y - 0.1) - 0.11), top = y > 0.16 + x * 0.24; return [clamp(d * 10), hole < 0 ? 0.12 : clamp((top ? 0.9 : x < -0.1 ? 0.5 : 0.36) + (d < 0.07 ? 0.14 : 0))]; },
  // A round blob with a short tail behind it.
  drop: (x, y) => { const r = 0.6, d = max(r - hypot(x, y + 0.24), y > -0.24 ? 0.6 * (1 - (y + 0.24) / 1.06) ** 1.7 - abs(x) : -1), l = lit((u, v) => sqrt(max(0, r * r - u * u - (v + 0.24) ** 2)), x, min(y, 0.2), 0.02); return [clamp(d * 7), clamp(0.56 + 0.3 * l + (hypot(x + 0.2, y + 0.02) < 0.14 ? 0.5 : 0))]; },
  tuft: (x, y) => { let b = 0, l = 0; for (const [lean, long, at] of hairs) { const t = clamp((y + 0.8) / (long + 0.8)); if (t >= 1 || y < -0.8) continue; const w = 0.105 * (1 - t) ** 0.7, d = (1 - abs(x - at - lean * t * t) / w) * 1.3; if (d > b) { b = d; l = 0.35 + 0.6 * t; } } return [clamp(b), l]; },
  crown: (x, y) => { const d = crownShape(x, y); let gem = 9; for (const [a, b, r] of [[-0.84, 0.4, 0.1], [-0.24, 0.68, 0.11], [0.24, 0.68, 0.11], [0.84, 0.4, 0.1]]) gem = min(gem, hypot(x - a, y - b) - r); const band = y < -0.3 && y > -0.48; return [clamp(max(d, -gem) * 12), gem < 0 ? 1 : clamp(0.55 + y * 0.45 - (band ? 0.32 : 0) + (d < 0.05 ? 0.25 : 0))]; },
};
const FLIP = { puff, hit, splash, shock };

export function bake() {
  const data = new Uint8Array(SIZE * SIZE * 3), S = 3;                    // S x S looks per pixel
  for (const [name, [first, n]] of Object.entries(BOOKS)) for (let i = 0; i < n; i++) {
    const cx = (first + i) % GRID * CELL, cy = floor((first + i) / GRID) * CELL, draw = FLIP[name] || ONE[name], f = n > 1 ? i / (n - 1) : 0;
    // Three empty pixels all round, so that neighbours never bleed into each other in the smaller copies.
    for (let py = 3; py < CELL - 3; py++) for (let px = 3; px < CELL - 3; px++) {
      let b = 0, l = 0; for (let s = 0; s < S * S; s++) { const x = ((px - 3 + (s % S + 0.5) / S) / (CELL - 6) * 2 - 1) * 1.0, y = 1 - (py - 3 + (floor(s / S) + 0.5) / S) / (CELL - 6) * 2, [B, L] = draw(x, y, f); b += B; l += B * L; }
      const o = ((cy + py) * SIZE + cx + px) * 3; data[o] = b / (S * S) * 255 + 0.5; data[o + 1] = b > 0 ? clamp(l / b) * 255 + 0.5 : 0;
    }
  }
  // Light carries on past the edge, or shapes would get a dark rim when they are drawn small.
  for (let g = 0; g < 3; g++) { const was = data.slice(); for (let y = 1; y < SIZE - 1; y++) for (let x = 1; x < SIZE - 1; x++) { const o = (y * SIZE + x) * 3; if (was[o + 1]) continue; let m = 0; for (const d of [-3, 3, -SIZE * 3, SIZE * 3]) m = max(m, was[o + d + 1]); data[o + 1] = m; } }
  return data;
}
// ---------- the file ----------
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0; }), crc = b => { let c = 0xffffffff; for (const v of b) c = TABLE[(c ^ v) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
export function png(w, h, data) {
  const row = w * 3, raw = Buffer.alloc((row + 1) * h), chunk = (type, d) => { const t = Buffer.concat([Buffer.from(type, 'latin1'), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]); };
  // Each row as the difference from the one above or from its left neighbour, whichever is smaller. Soft pictures shrink to a third that way.
  for (let y = 0; y < h; y++) { const o = y * (row + 1); let best = Infinity; for (const [kind, by] of [[1, i => i % row >= 3 ? data[i - 3] : 0], [2, i => i >= row ? data[i - row] : 0]]) { const t = Buffer.alloc(row); let sum = 0; for (let x = 0; x < row; x++) { const v = data[y * row + x] - by(y * row + x) & 255; t[x] = v; sum += v < 128 ? v : 256 - v; } if (sum < best) { best = sum; raw[o] = kind; t.copy(raw, o + 1); } } }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = Date.now(), data = bake(), to = fileURLToPath(new URL('../assets/fx/sheet.png', import.meta.url)), file = png(SIZE, SIZE, data); fs.mkdirSync(new URL('../assets/fx/', import.meta.url), { recursive: true }); fs.writeFileSync(to, file); console.log(`${to}: ${(file.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const look = process.argv.find(a => a.startsWith('--preview='))?.slice(10); if (look) {             // roughly as the game colours it, to check by eye
    const TINT = { puff: [[70, 58, 110], [215, 205, 240]], hit: [[230, 70, 20], [255, 250, 225]], splash: [[196, 84, 12], [255, 214, 84]], shock: [[230, 120, 40], [255, 246, 214]], crumb: [[150, 70, 14], [255, 206, 74]], drop: [[190, 86, 14], [255, 220, 96]], tuft: [[60, 48, 90], [160, 140, 200]] }, p = new Uint8Array(data.length);
    for (const [name, [first, n]] of Object.entries(BOOKS)) for (let i = first; i < first + n; i++) for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) { const o = ((floor(i / GRID) * CELL + y) * SIZE + i % GRID * CELL + x) * 3, a = step(0.02, 0.3, data[o] / 255), l = data[o + 1] / 255, [d, b] = TINT[name] || [[240, 130, 30], [255, 252, 230]]; for (let c = 0; c < 3; c++) p[o + c] = mix([44, 34, 60][c], mix(d[c], b[c], l), a); }
    fs.writeFileSync(look, png(SIZE, SIZE, p));
  }
}
