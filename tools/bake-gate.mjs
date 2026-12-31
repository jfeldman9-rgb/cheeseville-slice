// Draws the pictures the ground of the Gate district is made of. Node only, no packages. Run it again whenever the layout or the town changes:
//   node tools/bake-gate.mjs             all three pictures and assets/bake/gate.json (about 20 seconds)
//   node tools/bake-gate.mjs --check     says whether what is in assets/bake/ still fits the layout, and draws nothing
// After changing the PNGs, run tools/opt-textures.mjs to refresh the compressed maps too.
//
//   assets/bake/gate_plan.png     every stone of the district, seen from above, 3.5 cm a pixel. Nothing in it repeats.
//                                 r: how far it is to the edge of the stone, g: its tone (high four bits) and its own number (low four)
//   assets/bake/gate_shade.png    7 cm a pixel. r: how much sky the ground sees, g: dirt and moss, b: how high water stands
//   assets/env/ground/stone.png   the face of a stone, 2.4 m square, and it repeats. rg: which way it leans, b: height. Every stone cuts its own piece out of it.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as LAYOUT from '../src/config.js';
import { BOX } from '../src/glow.js';
import { writePng } from './grade.mjs';

const { HOME, HOUSES, LAMPS, SPOTS, STORES, AREAS, NODES, EDGES, COURT_R, ARC_R } = LAYOUT;
const { min, max, abs, floor, round, hypot, sin, cos, sqrt, PI, atan2, exp } = Math, at = p => fileURLToPath(new URL('../' + p, import.meta.url));
export const VERSION = 3;                                    // raise it when the drawing below changes, so that an old bake is noticed
export const PLAN = [1024, 1365], SHADE = [512, 683], FACE = 512, FACE_M = 2.4, EDGE = [-0.03, 0.22];      // EDGE: metres at 0 and at 255 in the plan's red
export const FILES = { plan: 'assets/bake/gate_plan.png', shade: 'assets/bake/gate_shade.png', face: 'assets/env/ground/stone.png', note: 'assets/bake/gate.json' };

// ---------- is the bake still true? ----------
// The parts of config.js that decide where anything stands. Prices, waves and speeds are nobody's business here.
export const signature = (l = LAYOUT) => crypto.createHash('sha256').update(JSON.stringify([VERSION, BOX, PLAN, SHADE, l.HOUSES, l.LAMPS, l.SPOTS.map(({ id, kind, x, z, w }) => [id, kind, x, z, w]), l.STORES, l.HOME, l.AREAS.map(({ x0, x1, z0, z1 }) => [x0, x1, z0, z1]), l.NODES, l.EDGES, l.COURT_R, l.ARC_R])).digest('hex').slice(0, 16);
// Where something stands, one letter for every metre: how tall it is in half metres. Small props may change without a new bake; walls and houses may not.
export function footprint(high, [w, h] = PLAN) {
  let s = ''; for (let z = 0; z < BOX.d; z++) for (let x = 0; x < BOX.w; x++) { let n = 0, up = 0; for (let j = floor(z * h / BOX.d); j < floor((z + 1) * h / BOX.d); j += 3) for (let i = floor(x * w / BOX.w); i < floor((x + 1) * w / BOX.w); i += 3) { n++; if (high[j * w + i] > 0.4) up++; } s += up / n > 0.5 ? '#' : up / n > 0.12 ? '+' : '.'; }
  return s;
}
export const moved = (a, b) => { let n = 0; for (let i = 0; i < max(a.length, b.length); i++) if ((a[i] === '#') !== (b[i] === '#')) n++; return n / BOX.w / BOX.d; };

// ---------- dice ----------
const mix = (a, b, c) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 974711) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 16, 2246822519); return (h ^ h >>> 15) >>> 0; };
const rnd = (a, b = 0, c = 0) => mix(a, b, c) / 4294967296, soft = v => v * v * (3 - 2 * v), step = (a, b, v) => soft(min(1, max(0, (v - a) / (b - a))));
// Smooth noise from 0 to 1. per: it repeats after that many cells.
function noise(x, y, s, per = 0) {
  const i = floor(x), j = floor(y), u = soft(x - i), v = soft(y - j), w = per ? k => ((k % per) + per) % per : k => k;
  const a = rnd(w(i), w(j), s), b = rnd(w(i + 1), w(j), s), c = rnd(w(i), w(j + 1), s), d = rnd(w(i + 1), w(j + 1), s); return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

// ---------- the paving ----------
// Each pattern says which stone a spot belongs to. key: its number (0: no stone, only dirt). tone: 0 dark slate to 1 pale. gap: half a joint, in metres.
let key = 0, tone = 0, gap = 0;
const is = (k, t, g) => { key = k || 1; tone = t; gap = g; };
// Courses of cut stone along u. w, h: size of a stone. Courses are uneven, some stones are halved, and one in nine slabs has cracked.
function bond(u, v, w, h, s, base, vary, g, split = 0.2, crack = 0) {
  const c = k => (k + 0.22 * (rnd(k, 3, s) - 0.5)) * h; let j = floor(v / h); if (v < c(j)) j--; else if (v >= c(j + 1)) j++;
  const x = u + rnd(j, 5, s) * w * 3, b = k => (k + 0.44 * (rnd(k, j, s + 1) - 0.5)) * w; let i = floor(x / w); if (x < b(i)) i--; else if (x >= b(i + 1)) i++;
  let part = 0; const lo = b(i), hi = b(i + 1), mid = (lo + hi) / 2, t = base + (rnd(i, j, s + 4) - 0.5) * vary;
  if (rnd(i, j, s + 2) < split) part = x < lo + (hi - lo) * (0.36 + 0.28 * rnd(i, j, s + 3)) ? 1 : 2;
  else if (rnd(i, j, s + 5) < crack) { const a = (rnd(i, j, s + 6) - 0.5) * 1.9, y = v - (c(j) + c(j + 1)) / 2; part = (x - mid + (rnd(i, j, s + 7) - 0.5) * w * 0.4) * cos(a) + y * sin(a) + 0.02 * sin(y * 40) > 0 ? 3 : 4; }
  is(mix(i * 8 + part, j, s), part === 1 || part === 2 ? t + (part - 1.5) * 0.16 : t, part > 2 ? g * 0.45 : g);
}
// Rings round a middle. at: the radii between them. len: how long a stone is, one for every ring.
function rings(x, z, at, len, s, tones, g) {
  const r = hypot(x, z); let k = 0; while (k < at.length - 2 && r >= at[k + 1]) k++; const n = round(2 * PI * (at[k] + at[k + 1]) / 2 / len[k]), a = (atan2(x, z) / 2 / PI + 1) * n + rnd(k, 1, s), b = m => m + 0.24 * (rnd(((m % n) + n) % n, k, s + 1) - 0.5);
  let i = floor(a); if (a < b(i)) i--; else if (a >= b(i + 1)) i++; i = ((i % n) + n) % n; is(mix(i, k, s), tones[k] + (rnd(i, k, s + 2) - 0.5) * 0.26, g);
}
// Setts laid in fans, as in old European squares: half circles W wide, each row over the one behind it like fish scales, and rings of setts in every one. Plain columns
// of arcs would be simpler, but seen from the side they look like a row of barrels.
function fans(x, z, W, h, len, s, base, vary, g) {
  const r = W / 2; for (let j = Math.ceil(z / r) + 1; ; j--) {
    const c = round(x / W - (j & 1) / 2), dx = x - (c + (j & 1) / 2) * W, dz = z - j * r, d = hypot(dx, dz); if (d >= r) continue;
    const k = floor((r - d) / h), n = max(3, round(2 * PI * max(h / 2, r - (k + 0.5) * h) / len)), a = (atan2(dx, -dz) / 2 / PI + 1) * n + (k & 1) / 2, b = m => m + 0.26 * (rnd(((m % n) + n) % n, k, s + c * 7 + j * 131) - 0.5);
    let i = floor(a); if (a < b(i)) i--; else if (a >= b(i + 1)) i++; i = ((i % n) + n) % n; is(mix(i + k * 64, j, s + c * 131), base + (k ? 0 : 0.15) + (rnd(i + k * 64, j, s + c + 2) - 0.5) * vary, g); return;
  }
}
// Field stones of no shape at all.
function rubble(x, z, d, s, base, vary, g) {
  const i = floor(x / d), j = floor(z / d); let best = 9, bi = 0, bj = 0;
  for (let m = i - 1; m <= i + 1; m++) for (let n = j - 1; n <= j + 1; n++) { const px = (m + 0.5 + 0.72 * (rnd(m, n, s) - 0.5)) * d - x, pz = (n + 0.5 + 0.72 * (rnd(m, n, s + 1) - 0.5)) * d - z, q = px * px + pz * pz; if (q < best) { best = q; bi = m; bj = n; } }
  is(mix(bi, bj, s), base + (rnd(bi, bj, s + 2) - 0.5) * vary, g);
}
const APRON = [6.2, 7.02, 7.34, 7.96, 8.56, 8.9], WHEEL = [0, 1.92, 2.2, 2.78, 3.36, 3.94, 4.26];
// Which stone lies at (x, z). The street leads the eye: big calm slabs where the fight is, small setts along its sides, rings round the court and the Great Wheel.
function pave(x0, z0) {
  const x = x0 + 0.034 * (noise(x0 * 1.7, z0 * 1.7, 11) - 0.5) + 0.018 * (noise(x0 * 6.1, z0 * 6.1, 12) - 0.5) + 0.009 * (noise(x0 * 17, z0 * 17, 13) - 0.5);
  const z = z0 + 0.034 * (noise(x0 * 1.7, z0 * 1.7, 14) - 0.5) + 0.018 * (noise(x0 * 6.1, z0 * 6.1, 15) - 0.5) + 0.009 * (noise(x0 * 17, z0 * 17, 16) - 0.5);
  const r = hypot(x, z), home = hypot(x - HOME[0], z - HOME[1]), side = abs(x), loose = 0.004 * noise(x0 * 3.3, z0 * 3.3, 17);
  if (home < WHEEL.at(-1)) return rings(x - HOME[0], z - HOME[1], WHEEL, [0.6, 0.34, 0.62, 0.66, 0.7, 0.36], 70, [0.4, 0.8, 0.34, 0.56, 0.3, 0.84], 0.013 + loose);
  if (r < APRON.at(-1) && !(z < -8.2 && side > 3.4)) return rings(x, z, APRON, [0.7, 0.4, 0.7, 0.76, 0.38], 71, [0.4, 0.82, 0.46, 0.38, 0.76], 0.014 + loose);
  if (z < -17.35) { if (side > 2.9 + 0.5 * noise(z * 0.7, 3, 18)) return is(0, 0.2, 0); rubble(x, z, 0.66, 72, 0.36, 0.4, 0.026 + loose); if (rnd(key, 1) < 0.12) is(0, 0.2, 0); return; }
  if (side < 3.7 && (z > 0 ? z < 13.9 : z > -17.4)) {
    if (side < 1.94) return bond(x + 9, z, 0.86, 0.57, 73, 0.52, 0.34, 0.009 + loose, 0.16, 0.14);
    if (side < 2.24) return bond(z, x > 0 ? x - 1.94 : x + 2.24, 0.62, 0.3, x > 0 ? 74 : 75, 0.14, 0.12, 0.01 + loose, 0, 0.1);      // the gutter
    return bond(x, z, 0.35, 0.27, 76, 0.42, 0.42, 0.0065 + loose * 0.6, 0.05);
  }
  if (x < -10.3 && z > -8.3 && z < 11.6) {
    const d = abs(x + 12.8 + 0.12 * sin(z * 0.8)); if (d < 0.18) return bond(z, x + 12.8 + 0.12 * sin(z * 0.8) + 0.18, 0.58, 0.36, 77, 0.12, 0.12, 0.018 + loose, 0);
    rubble(x, z, 0.4, 78, 0.34, 0.42, 0.011 + loose); if (rnd(key, 1) < 0.025) is(0, 0.2, 0); return;
  }
  if (z < -8) { fans(x, z, 2.5, 0.25, 0.31, 79, 0.38, 0.32, 0.0065 + loose * 0.6); if (rnd(key, 1) < 0.008) is(0, 0.2, 0); return; }
  if (z > 11.3) return fans(x, z, 2.7, 0.27, 0.33, 80, 0.4, 0.32, 0.007 + loose * 0.6);
  bond(x, z, 0.6, 0.42, 81, 0.4, 0.34, 0.015 + loose);
}
// How far every pixel is from the nearest one that `is` true, in pixels (Felzenszwalb and Huttenlocher).
function distance(is, w, h) {
  const far = 1e10, d = new Float32Array(w * h); for (let i = 0; i < d.length; i++) d[i] = is[i] ? 0 : far;
  const n = max(w, h), f = new Float64Array(n), v = new Int32Array(n), e = new Float64Array(n + 1);
  const line = (o, s, m) => { for (let q = 0; q < m; q++) f[q] = d[o + q * s]; let k = 0; v[0] = 0; e[0] = -far; e[1] = far; for (let q = 1; q < m; q++) { let a; do { const p = v[k]; a = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (a <= e[k] && --k > -1); if (k < 0) k = 0; else k++; v[k] = q; e[k] = k ? a : -far; e[k + 1] = far; } k = 0; for (let q = 0; q < m; q++) { while (e[k + 1] < q) k++; d[o + q * s] = (q - v[k]) ** 2 + f[v[k]]; } };
  for (let x = 0; x < w; x++) line(x, w, h); for (let y = 0; y < h; y++) line(y * w, 1, w); for (let i = 0; i < d.length; i++) d[i] = sqrt(d[i]); return d;
}
export function plan() {
  const S = 3, w = PLAN[0] * S, h = PLAN[1] * S, m = BOX.w / w, ids = new Uint32Array(w * h), tones = new Uint8Array(w * h), gaps = new Float32Array(w * h), edge = new Uint8Array(w * h);
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) { pave(BOX.x0 + (k + 0.5) * m, BOX.z0 + (j + 0.5) * m); ids[i] = key; tones[i] = 255 * min(1, max(0, tone)); gaps[i] = gap; }
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) if (!ids[i] || k + 1 < w && ids[i] !== ids[i + 1] || j + 1 < h && ids[i] !== ids[i + w]) edge[i] = 1;
  // From the line between two stones to the rim of each, with every corner worn round: shrink the stones, then let them grow back a little less than they shrank.
  let d = distance(edge, w, h); const R = 0.024, core = new Uint8Array(w * h); for (let i = 0; i < d.length; i++) core[i] = d[i] * m > gaps[i] + R ? 1 : 0;
  const back = distance(core, w, h), out = new Uint8Array(w * h); for (let i = 0; i < d.length; i++) out[i] = back[i] * m < R ? 0 : 1;
  const inside = distance(out, w, h), px = new Uint8Array(PLAN[0] * PLAN[1] * 3);
  for (let y = 0, o = 0; y < PLAN[1]; y++) for (let x = 0; x < PLAN[0]; x++, o += 3) {
    let s = 0; for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) { const i = (y * S + b) * w + x * S + a; s += out[i] ? R - back[i] * m : inside[i] * m; }
    const c = (y * S + 1) * w + x * S + 1, own = rnd(ids[c], 9) * 16 | 0; px[o] = 255 * min(1, max(0, (s / S / S - EDGE[0]) / (EDGE[1] - EDGE[0]))) + 0.5; px[o + 1] = (tones[c] * 15 / 255 + 0.5 | 0) * 16 + own;
  }
  return { w: PLAN[0], h: PLAN[1], data: px };
}

// ---------- the town from above ----------
// How tall whatever stands on each spot is, from the real shapes: the same ones town.js, ground.js and court.js build for the game.
export async function heights() {
  const lib = new URL('../vendor/three.module.js', import.meta.url).href; if (!globalThis.__three) { registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) }); globalThis.__three = true; }
  const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } }); globalThis.document ||= { createElement: () => ({ getContext: () => pen }) };
  const T = await import('three'), { World } = await import('../src/world.js'), scene = new T.Scene(), W = new World(scene), [w, h] = PLAN, high = new Float32Array(w * h), sx = w / BOX.w, sz = h / BOX.d, V = [0, 1, 2].map(() => new T.Vector3()); scene.updateMatrixWorld();
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.geometry.isInstancedBufferGeometry || !o.visible || o.name.endsWith('shadow') || !/^town/.test(o.material.userData?.kind || '')) return; for (let p = o; p; p = p.parent) if (p === W.court || p === W.great) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index, n = (ix || p).count;
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = V.map((v, k) => { v.fromBufferAttribute(p, ix ? ix.getX(t + k) : t + k).applyMatrix4(o.matrixWorld); v.x = (v.x - BOX.x0) * sx - 0.5; v.z = (v.z - BOX.z0) * sz - 0.5; return v; }); if (max(a.y, b.y, c.y) < 0.03) continue;
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (abs(area) < 1e-6) continue;
      for (let y = max(0, Math.ceil(min(a.z, b.z, c.z))); y <= min(h - 1, max(a.z, b.z, c.z)); y++) for (let x = max(0, Math.ceil(min(a.x, b.x, c.x))); x <= min(w - 1, max(a.x, b.x, c.x)); x++) {
        const e = ((b.x - x) * (c.z - y) - (c.x - x) * (b.z - y)) / area, f = ((c.x - x) * (a.z - y) - (a.x - x) * (c.z - y)) / area, g = 1 - e - f; if (e < -1e-4 || f < -1e-4 || g < -1e-4) continue; const q = e * a.y + f * b.y + g * c.y, i = y * w + x; if (q > high[i]) high[i] = q;
      }
    }
  });
  return high;
}
// Where water stands after rain: [x, z, half width, half length, depth]. In gutters, in dips by the walls and in front of lanterns, where they will mirror. Never on the gold path or under a trap.
const POOLS = [[-2.8, 9.5, 0.96, 1.95, 0.95], [2.85, 9.2, 0.96, 1.83, 1], [-2.9, 13.1, 1.44, 0.98, 0.98], [2.75, 13.3, 1.56, 0.98, 1], [5, 15, 1.44, 0.85, 0.92], [-5.3, 14.9, 1.56, 0.92, 0.95], [-2.7, -8.9, 0.84, 1.46, 0.92], [2.7, -9.1, 0.84, 1.34, 0.95], [-2.9, -14.4, 1.2, 0.98, 0.95], [2.9, -14.5, 1.26, 0.98, 1], [-5.6, -11.6, 1.44, 0.98, 0.95],
  [-8.6, -10.8, 1.8, 0.98, 0.95], [5.4, -12.9, 1.56, 0.98, 0.9], [-7.6, -15.2, 1.68, 0.92, 0.95], [-12.6, -9.4, 1.2, 1.1, 0.95], [-11.4, 0.7, 0.78, 1.59, 1], [-14.2, -2.6, 0.72, 1.71, 0.95], [-14.4, 6.3, 0.9, 1.46, 0.95], [-11.6, -6.6, 0.72, 1.1, 0.9], [-10.4, 13.5, 1.56, 0.98, 1], [-9, 18.4, 1.56, 0.98, 0.95], [-3.9, 19.8, 1.2, 0.73, 0.85], [5.1, 19.4, 1.44, 0.85, 0.9], [9, 18.3, 1.44, 1.04, 0.95], [10.9, 14.1, 1.32, 0.98, 1], [-14.2, 16.4, 1.08, 1.59, 0.95], [0.9, -20.5, 1.32, 0.98, 0.9], [-1.4, -23.5, 1.08, 1.1, 0.9]];
const toLine = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return hypot(x - ax - dx * t, z - az - dz * t); };
export function shade(high) {
  const [w, h] = SHADE, W = PLAN[0], H = PLAN[1], px = new Uint8Array(w * h * 3), m = BOX.w / w, up = (x, z) => { const i = floor((x - BOX.x0) / BOX.w * W), j = floor((z - BOX.z0) / BOX.d * H); return i < 0 || j < 0 || i >= W || j >= H ? 0 : high[j * W + i]; };
  const walls = new Uint8Array(W * H); for (let i = 0; i < walls.length; i++) walls[i] = high[i] > 0.12 ? 1 : 0; const near = distance(walls, W, H), DIRS = 28, STEPS = [0.05, 0.1, 0.17, 0.26, 0.38, 0.54, 0.76, 1.05, 1.42, 1.9, 2.5, 3.3, 4.3];
  const paths = EDGES.map(([a, b]) => [NODES[a], NODES[b]]);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 3) {
    const x = BOX.x0 + (i + 0.5) * m, z = BOX.z0 + (j + 0.5) * m, r = hypot(x, z); let hid = 0;
    // Light falls in from the whole sky, most of it from overhead: each direction loses the square of the sine of how high its skyline stands.
    for (let k = 0; k < DIRS; k++) { const a = (k + rnd(i & 3, j & 3, 5)) * 2 * PI / DIRS, dx = cos(a), dz = sin(a); let t = 0; for (const s of STEPS) { const q = up(x + dx * s, z + dz * s) - 0.02; if (q > 0) t = max(t, q / s * (1 - step(2.8, 4.6, s))); } hid += t * t / (1 + t * t); }
    const wall = near[min(H - 1, floor((j + 0.5) * 2 * H / (h * 2))) * W + min(W - 1, i * 2 + 1)] * BOX.w / W, open = (1 - hid / DIRS) * (0.62 + 0.38 * step(0, 0.3, wall)), way = min(...paths.map(([a, b]) => toLine(x, z, a, b))), worn = exp(-((way / 1.5) ** 2));
    const n = noise(x * 0.7, z * 0.7, 31) * 0.6 + noise(x * 2.3, z * 2.3, 32) * 0.4, fine = noise(x * 7, z * 7, 33), axis = abs(x) < 3.7 && (z > 0 ? z < 13.9 : z > -17.4), alley = x < -10.3 && z > -8.3 && z < 11.6;
    // Dirt gathers against walls and the kerb, in gutters and wherever nobody walks.
    let dirt = 0.9 * exp(-wall / 0.42) + 0.85 * exp(-(((r - 7.06) / 0.2) ** 2)) + (axis ? 0.34 * exp(-(((abs(x) - 2.1) / 0.32) ** 2)) + 0.24 * step(2.5, 3.5, abs(x)) : 0.14) + (alley ? 0.28 : 0) + (z < -17.3 ? 0.35 : 0) + 0.75 * (n - 0.42) + 0.2 * (fine - 0.5) - 0.42 * worn;
    let pool = 0; for (const [cx, cz, a, b, deep] of POOLS) { const d = hypot((x - cx) / a, (z - cz) / b) + 0.55 * (noise(x * 1.5, z * 1.5, 34) - 0.5) + 0.22 * (noise(x * 4.1, z * 4.1, 35) - 0.5); pool = max(pool, deep * (1 - step(0.55, 1.12, d))); }
    // The rest of the street is only damp: water in the joints, more of it in gutters and the alley, none where the gold runs.
    const damp = 0.2 * step(0.46, 0.68, noise(x * 0.42 + 3, z * 0.42, 36) * 0.65 + noise(x * 1.1, z * 1.1, 37) * 0.35) + (axis ? 0.34 * exp(-(((abs(x) - 2.09) / 0.17) ** 2)) : 0) + (alley ? 0.3 * exp(-(((x + 12.8) / 0.22) ** 2)) : 0); pool = max(pool, damp);
    for (const s of SPOTS) if (s.kind === 'floor') pool *= 1 - 0.8 * (1 - step(1.2, 2.1, hypot(x - s.x, z - s.z))); if (abs(x) < 1.1 && z > -14 && z < 14) pool *= step(0.35, 1.1, abs(x));
    px[o] = 255 * min(1, max(0, open)) + 0.5; px[o + 1] = 255 * min(1, max(0, dirt)) + 0.5; px[o + 2] = 255 * min(1, max(0, pool)) + 0.5;
  }
  return { w, h, data: px };
}

// ---------- the face of a stone ----------
// Hewn, not poured: broad flat strokes of the chisel, a few pits, a hair crack here and there, and fine grain.
export function face() {
  const N = FACE, high = new Float32Array(N * N), wrap = (v, n) => ((v % n) + n) % n;
  const strokes = (u, v, n, s) => { const x = u * n, y = v * n, i = floor(x), j = floor(y); let a = 9, b = 9, k = 0, ox = 0, oy = 0; for (let p = i - 1; p <= i + 1; p++) for (let q = j - 1; q <= j + 1; q++) { const e = wrap(p, n), f = wrap(q, n), dx = p + 0.5 + 0.8 * (rnd(e, f, s) - 0.5) - x, dy = q + 0.5 + 0.8 * (rnd(e, f, s + 1) - 0.5) - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; k = mix(e, f, s + 2); ox = dx; oy = dy; } else if (d < b) b = d; } return [ox * (rnd(k, 1) - 0.5) + oy * (rnd(k, 2) - 0.5) + 0.35 * (rnd(k, 3) - 0.5), sqrt(b) - sqrt(a)]; };
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const u = x / N, v = y / N, bu = u + 0.012 * (noise(u * 24, v * 24, 41, 24) - 0.5), bv = v + 0.012 * (noise(u * 24, v * 24, 42, 24) - 0.5), [big] = strokes(bu, bv, 13, 43), [small] = strokes(bu, bv, 31, 44), [, crack] = strokes(bu + 0.02 * noise(u * 9, v * 9, 45, 9), bv, 6, 46);
    const pit = step(0.74, 0.86, noise(u * 52, v * 52, 47, 52)) * step(0.4, 0.7, noise(u * 7, v * 7, 48, 7)), hair = (1 - step(0.012, 0.05, crack)) * step(0.5, 0.62, noise(u * 5, v * 5, 49, 5));
    high[i] = 0.5 + 0.62 * big + 0.24 * small + 0.16 * (noise(u * 16, v * 16, 50, 16) - 0.5) + 0.07 * (noise(u * 96, v * 96, 51, 96) - 0.5) - 0.3 * pit - 0.3 * hair;
  }
  const px = new Uint8Array(N * N * 3); for (let y = 0, i = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, i++, o += 3) { const dx = high[y * N + wrap(x + 1, N)] - high[y * N + wrap(x - 1, N)], dy = high[wrap(y + 1, N) * N + x] - high[wrap(y - 1, N) * N + x], k = 2.6, l = hypot(dx * k, dy * k, 1); px[o] = 127.5 - 127.5 * dx * k / l + 0.5; px[o + 1] = 127.5 - 127.5 * dy * k / l + 0.5; px[o + 2] = 255 * min(1, max(0, high[i])) + 0.5; }
  return { w: N, h: N, data: px };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2).find(a => a.startsWith('--only='))?.slice(7), was = fs.existsSync(at(FILES.note)) ? JSON.parse(fs.readFileSync(at(FILES.note))) : {}, high = await heights(), print = footprint(high), off = was.footprint ? moved(was.footprint, print) : 1;
  if (process.argv.includes('--check')) { const ok = was.layout === signature() && off < 0.02; console.log(ok ? 'The bake fits the layout.' : `The bake is stale: ${was.layout === signature() ? `${(off * 100).toFixed(1)}% of the town now stands elsewhere` : 'the layout has changed'}. Run node tools/bake-gate.mjs`); process.exit(ok ? 0 : 1); }
  for (const [name, make] of [['face', face], ['plan', plan], ['shade', () => shade(high)]]) { if (only && only !== name) continue; const t = Date.now(), f = at(FILES[name]); fs.mkdirSync(f.slice(0, f.lastIndexOf('/')), { recursive: true }); writePng(f, make()); console.log(`${FILES[name]}  ${(fs.statSync(f).size / 1024).toFixed(0)} KB  ${((Date.now() - t) / 1000).toFixed(1)} s`); }
  fs.writeFileSync(at(FILES.note), JSON.stringify({ about: 'Written by tools/bake-gate.mjs. tests/ground.test.mjs compares it with the layout.', layout: signature(), footprint: print }, null, 1) + '\n');
}
