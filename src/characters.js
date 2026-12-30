// Every character is sculpted here, one factory each, after Game Art's approved turnarounds. Nothing in this file fetches anything.
// A character is a handful of stiff parts hung from the joints in PIVOT: 1 unit = 1 m, facing +Z, feet at the origin.
// Bella can also arrive as a finished model with a skeleton: see assets.js and hero.js.
//
// Every corner carries its own colour and its own `look` (glow, metal, smoothness, openness). Creases, chins and the roots of the fur are
// painted a little closed, so they stay dark whatever the light does, and tips are painted lighter: that is most of what makes fur look like fur.
import * as T from 'three';
import { Builder, G, STUFF } from './geom.js';

// Finished rigid parts by file name, or null while there are none: { body: BufferGeometry, head: ..., ... }, named after the joints in PIVOT.
// Each needs position, normal and color. Cats also need a `hat` of their own, because it comes off. Models with a skeleton are in assets.js.
const PARTS = {
  'chr_bella.glb': null, 'chr_indy.glb': null, 'chr_pom_guard.glb': null, 'chr_tommy.glb': null, 'chr_daisy.glb': null,
  'cat_grunt.glb': null, 'cat_zoomie.glb': null, 'cat_chonk.glb': null,
};
export { PARTS as ASSET_MANIFEST };

const { sin, cos, PI, min, max, floor, hypot, abs, round } = Math, TAU = PI * 2, DEG = PI / 180;
const GOLD = 0xffc53d, BLACK = 0x171021;
// Joint positions shared by every character. Parts are made relative to these.
export const PIVOT = {
  body: [0, 0, 0], head: [0, 0.6, 0.02], armL: [0.27, 0.52, 0.04], armR: [-0.27, 0.52, 0.04],
  legL: [0.13, 0.2, 0], legR: [-0.13, 0.2, 0], tail: [0, 0.3, -0.2], cape: [0, 0.6, -0.12],
  hat: [0, 0.6, 0.02],               // moves with the head until it is knocked off
};

// ---------- sculpting ----------
// What surfaces are made of. Smoothness doubles as a name for mat-figure.js: up to 0.2 is fur, about 0.44 is cloth, and exactly 0.51 is cloth
// that hangs loose and stirs in the wind. Gold and steel are only partly metal here: a pure mirror goes brown when all it can see is night.
const MADE = { ...STUFF, gold: [0, 0.55, 0.74], steel: [0, 0.72, 0.66], fur: [0, 0, 0.12], cloth: [0, 0, 0.44], loose: [0, 0, 0.51], hem: [0, 1, 0.51], hide: [0, 0, 0.36], glint: [0.3, 0, 0.92], lamp: [0, 0, 0.84], cornea: [0, 0, 1], muzzle: [0, 0, 0.975] };
const C = new T.Color(), lin = hex => Array.isArray(hex) ? hex : (C.set(hex), [C.r, C.g, C.b]);
const mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)], clamp = v => min(1, max(0, v)), soft = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dice = n => { const s = sin(n * 127.1 + 311.7) * 43758.5453; return s - floor(s); };

function shape(pos, nor, col, look, idx) {
  const g = new T.BufferGeometry(), f = (a, n) => new T.BufferAttribute(Float32Array.from(a.flat()), n);
  g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('color', f(col, 3)); g.setAttribute('look', new T.BufferAttribute(Uint8Array.from(look.flat()), 4, true)); g.setIndex(idx); return g;
}
const lookOf = (made, open) => [...MADE[made], open].map(v => round(clamp(v) * 255));
// A surface stretched over a grid. `round` steps go round it and join up; rows run along it, either a number of even ones or a list from 0 to 1.
//   at(u, v) -> [x, y, z]      paint(p, n, u, v) -> [colour, openness, material, glow, position across a lock of fur]
// On combed fur, smoothness codes 3..25 carry distance across the lock instead. See mat-figure.js.
const SPECK = 0.0025;                // metres
function skin(steps, rows, at, paint, { made = 'fur', closed = true, flip = null, groom = false } = {}) {
  const vs = Array.isArray(rows) ? rows : Array.from({ length: rows + 1 }, (_, j) => j / rows), cols = closed ? steps : steps + 1, P = [], UV = [], mid = [0, 0, 0], faces = [], sum = new Map(); let out = 0;
  // A ring too small to see is a point: otherwise every step round it costs a triangle that never shows.
  for (const v of vs) {
    const row = Array.from({ length: cols }, (_, i) => at(i / steps, v)), hub = [0, 1, 2].map(a => row.reduce((sum, p) => sum + p[a], 0) / cols), speck = row.every(p => hypot(...add(p, hub, -1)) < SPECK);
    row.forEach((p, i) => { p = speck ? [...hub] : p; P.push(p); UV.push([i / steps, v]); for (const a of [0, 1, 2]) mid[a] += p[a]; });
  }
  for (const a of [0, 1, 2]) mid[a] /= P.length;
  // Corners in the same place share a normal, so seams and poles are smooth.
  const N = P.map(p => { const k = p.map(v => round(v * 4000)).join(); let s = sum.get(k); if (!s) sum.set(k, s = [0, 0, 0]); return s; });
  const tri = (a, b, c) => { const n = cross(add(P[b], P[a], -1), add(P[c], P[a], -1)); if (hypot(...n) < 1e-8) return; faces.push([a, b, c, n]); out += dot(n, add(P[a], mid, -1)); };
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < steps; i++) { const a = j * cols + i, b = j * cols + (closed ? (i + 1) % cols : i + 1); tri(a, a + cols, b); tri(b, a + cols, b + cols); }
  const over = flip ?? out < 0, idx = [];
  for (const [a, b, c, n] of faces) { for (const s of new Set([N[a], N[b], N[c]])) for (const k of [0, 1, 2]) s[k] += over ? -n[k] : n[k]; idx.push(a, ...(over ? [c, b] : [b, c])); }
  const col = [], look = [], nor = N.map(unit);
  P.forEach((p, i) => {
    // At the roots let the head turn in the light as a single volume.
    if (groom) {
      const head = unit(add(p, HEAD.at, -1)), k = 0.96 * (1 - soft(0.3, 0.88, UV[i][1]));
      nor[i] = unit(mix3(nor[i], head, k));
    }
    const [c, open = 1, m = made, own = 0, fiber] = paint(p, nor[i], ...UV[i]), l = lookOf(m, open);
    if (own) l[0] = round(255 * own);
    if (fiber !== undefined) l[2] = 3 + round(clamp(fiber) * 22);
    col.push(c); look.push(l);
  });
  return shape(P, nor, col, look, idx);
}
// An egg. squash(p, d) may push its corners about; d is the direction from the middle.
const egg = (steps, rows, [x, y, z], [rx, ry, rz], paint, { squash = null, ...o } = {}) => skin(steps, rows, (u, v) => { const el = PI / 2 - v * PI, d = [cos(el) * sin(u * TAU), sin(el), cos(el) * cos(u * TAU)], p = [x + rx * d[0], y + ry * d[1], z + rz * d[2]]; return squash ? squash(p, d) : p; }, paint, o);
// A tube along a path. path(t) -> [x, y, z], wide(t) -> how thick, or [across, deep].
const tube = (steps, rows, path, wide, paint, o) => skin(steps, rows, (u, v) => {
  const c = path(v), t = unit(add(path(min(1, v + 0.02)), path(max(0, v - 0.02)), -1)), s = unit(cross(abs(t[2]) > 0.94 ? [0, 1, 0] : [0, 0, 1], t)), n = cross(t, s), w = [].concat(wide(v)), a = u * TAU; return add(add(c, s, cos(a) * w[0]), n, sin(a) * (w[1] ?? w[0]));
}, paint, o);
// Something turned on a lathe: rows of [radius, height], deep: how much of that radius it has from front to back.
const turned = (steps, rows, paint, { deep = 1, x = 0, z = 0, ...o } = {}) => skin(steps, rows.length - 1, (u, v) => { const [r, y] = rows[round(v * (rows.length - 1))]; return [x + sin(u * TAU) * r, y, z + cos(u * TAU) * r * deep]; }, paint, o);
// Along a list of points, smoothly.
const along = pts => t => { const n = pts.length - 1, i = min(n - 1, floor(t * n)), k = t * n - i, p = j => pts[max(0, min(n, j))], [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]; return [0, 1, 2].map(m => 0.5 * (2 * b[m] + (c[m] - a[m]) * k + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * k * k + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * k ** 3)); };
const plain = (hex, open = 1) => { const c = lin(hex); return () => [c, open]; };

// One lock of fur: a curved ridge that ends in a point. way: where it grows, out: away from the skin.
// It shades mostly like the skin it grows on, so a head full of them still turns in the light as one round head. late: how near its tip it turns pale.
// crest: how much paler its ridge is than its two edges, from 0 to 1. With the moon in front of them, that is all that tells one dark lock on a back from the next.
// shine: how much light the tip keeps of its own, for black fur in the shade. Its flanks keep none, so every lock stays a ridge.
function lock(from, way, out, long, wide, { deep = 0.3, curl = 0.25, steps = 3, root, tip, shut = 0.62, made = 'fur', late = 1.5, like = 1.1, crest = 0, shine = 0 }) {
  const t0 = unit(way), n0 = unit(add(out, t0, -dot(out, t0))), b0 = cross(t0, n0), P = [], N = [], col = [], look = [], idx = [], a = root.length ? root : lin(root), b = tip.length ? tip : lin(tip), skinN = unit(out);
  for (let k = 0; k < steps; k++) {
    const t = k / steps, w = wide * 0.5 * (1 - t ** 2.2) * (0.74 + 1.4 * t * (1 - t)), c = add(add(from, t0, long * t), n0, curl * long * t * t), up = unit(add(n0, t0, -2 * curl * t)), ink = mix3(a, b, t ** late), l = lookOf(made, mix(shut, 1, soft(0, 0.55, t))), edge = mix3(ink, a, crest), ridge = mix3(ink, b, crest * (0.25 + 0.75 * t));
    P.push(add(c, b0, -w), add(c, up, w * 2 * deep), add(c, b0, w)); for (const s of [-1, 0, 1]) { N.push(unit(add(unit(add(up, b0, s * 1.15)), skinN, like))); col.push(crest ? s ? edge : ridge : ink); look.push(shine && !s ? [round(255 * shine * t ** 1.3), l[1], l[2], l[3]] : l); }
    if (k) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const p = (k - 1) * 3; idx.push(p + i, p + 3 + i, p + j, p + j, p + 3 + i, p + 3 + j); }
  }
  const end = P.length, p = end - 3; P.push(add(add(from, t0, long), n0, curl * long)); N.push(unit(add(unit(add(n0, t0, 0.6 - 2 * curl)), skinN, like * 0.7))); col.push(b); look.push(shine ? [round(255 * shine), ...lookOf(made, 1).slice(1)] : lookOf(made, 1)); for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) idx.push(p + i, end, p + j);
  return shape(P, N, col, look, idx);
}

// A plump tuft, for where fur makes the outline: a curved horn, thick at the root, swept to a point. bend: which way its tip turns.
function tuft(from, way, bend, long, wide, { root, tip, flat = 0.62, steps = 6, rows = 5, made = 'fur', late = 1.3, shine = 0 }) {
  const w = unit(way), c = unit(add(bend, w, -dot(bend, w))), a = lin(root), b = lin(tip), path = t => add(add(from, w, long * t), c, long * 0.42 * t * t);
  return skin(steps, rows, (u, v) => { const t = v ** 0.9, d = unit(add(w, c, 0.84 * t)), n = unit(cross(d, c)), k = unit(cross(n, d)), r = wide * 0.5 * (1 - t ** 1.7) * (0.8 + 0.9 * t * (1 - t)) + 0.001, x = u * TAU; return add(add(path(t), n, cos(x) * r * flat), k, sin(x) * r); }, (p, n, u, v) => [mix3(a, b, clamp(v ** late * 0.9 + 0.1 * max(0, n[1]))), mix(0.5, 1, soft(0.05, 0.5, v)), made, shine * v * v * (0.35 + 0.65 * max(0, n[1]))], { made });
}

// ---------- what nobody sees ----------
// Notes something solid on a part. Whatever is buried in it is left out when the part is finished: the back of a nose, the root of a tuft, the half of a
// stud that is in the leather. inside: (x, y, z) -> true well under its surface, which has to bulge everywhere, so that a triangle with its corners in it is all in it.
const solid = (b, inside) => { (b.solids ||= []).push(inside); };
const inEgg = ([x, y, z], [rx, ry, rz], k = 0.93, front = rz) => (X, Y, Z) => ((X - x) / rx) ** 2 + ((Y - y) / ry) ** 2 + ((Z - z) / (Z > z ? front : rz)) ** 2 < k * k;
const inLathe = (rows, { deep = 1, z = 0, k = 0.92 } = {}) => (X, Y, Z) => { for (let i = 1; i < rows.length; i++) { const [a, p] = rows[i - 1], [c, q] = rows[i], t = (Y - p) / (q - p); if (t >= 0 && t <= 1) return hypot(X, (Z - z) / deep) < mix(a, c, t) * k; } return false; };
function unbury(b) {
  if (b.solids) for (const h of [b.main, b.extra]) h.idx = h.idx.filter((_, i, all) => { const t = i - i % 3; return !b.solids.some(f => [0, 1, 2].every(k => { const c = all[t + k]; return !h.link?.[c] && f(h.pos[c * 3], h.pos[c * 3 + 1], h.pos[c * 3 + 2]); })); });
}

// ---------- what hangs loose ----------
// Notes which corners bend away from their part. Call it before they are added, and then what it returns, with:
//   kind   'cape', 'tail' or 'ear', which are on springs, or 'held', which turns in a paw (see actors.js)      side: 1 on his left, -1 on his right
//   at     its joints, from the first link to the last, and then where the last one ends, all measured from the joint of the part
//   own    true if the first link is the part itself
//   pick   (x, y, z) -> the link a corner belongs to, from 0
function loosen(b) {
  const from = [b.main, b.extra].map(h => h.pos.length / 3);
  return ({ own = false, side = 1, ...chain }, pick) => {
    const l = b.loose ||= { joints: 0, chains: [] }, base = l.joints + (own ? 0 : 1), most = chain.at.length - 2; l.joints += chain.at.length - (own ? 2 : 1); l.chains.push({ own, side, ...chain });
    [b.main, b.extra].forEach((h, i) => { h.link ||= []; for (let c = from[i]; c < h.pos.length / 3; c++) h.link[c] = base + max(0, min(most, pick(h.pos[c * 3], h.pos[c * 3 + 1], h.pos[c * 3 + 2]))); });
  };
}

// ---------- heads ----------
const HEAD = { at: [0, 0.25, 0], r: [0.365, 0.33, 0.335] };
// Cheeks are the widest part of a head, a little below its middle, and the face is flatter than the back.
const cheeks = (p, d) => [p[0] * (1 + 0.09 * soft(0.35, -0.35, d[1]) * soft(-1, -0.4, d[1])), p[1], d[2] > 0 ? p[2] - 0.035 * d[2] * d[2] : p[2]];
// A spot on the head. az: degrees round from the nose, el: degrees up. Returns the place, the way out, and the way the fur lies there.
function spot(az, el, h = HEAD) {
  const a = az * DEG, e = el * DEG, d = [cos(e) * sin(a), sin(e), cos(e) * cos(a)], at = cheeks([0, 1, 2].map(k => h.at[k] + h.r[k] * d[k]), d), out = unit([0, 1, 2].map(k => d[k] / h.r[k])), down = unit([sin(e) * sin(a) * h.r[0], -cos(e) * h.r[1], sin(e) * cos(a) * h.r[2]]); return { at, out, down };
}
// Long locks on the back of a head. Each row starts just under the skull,
// swells out over the row below and turns up at the tips. A slight parting
// sends the two sides in opposite directions. The ridges have their own grain.
function nape(b, rows, { root, tips, shine = 0, softCoat = false }) {
  let seed = 13;
  for (const { count, arc, from, to, reach, roll, sweep = 12, fine = false, cuts = 4 } of rows) {
    b.fine = fine;
    const step = 2 * arc / (count - 1);
    for (let i = 0; i < count; i++) {
      const j = dice(seed++), k = dice(seed++), offset = i * step - arc + (j - 0.5) * step * 0.3;
      const start = from - j * 0.036, end = to + (k - 0.5) * 0.078 + 0.028 * (offset / arc) ** 2;
      const base = HEAD.r[0] * Math.sqrt(1 - ((start - HEAD.at[1]) / HEAD.r[1]) ** 2) - 0.024;
      const A = lin(root), B = lin(tips[floor(j * tips.length)]);
      b.join(skin(cuts, [0, 0.34, 0.64, 0.84, 1], (u, v) => {
        const side = 2 * u - 1, fan = (1 - v ** 2.6) * (0.76 + 0.38 * sin(PI * v));
        const bend = (offset < -4 ? -1 : 1) * (sweep + 7 * j) * v * (1.6 * v - 0.6);
        const a = (180 + offset + bend + side * step * fan * 0.81) * DEG;
        const r = mix(base, reach + (j - 0.5) * 0.04, v * (2 - v)) + roll * sin(v * PI)
          - 0.068 * side * side * fan;
        return [r * sin(a), mix(start, end, v) + 0.038 * v * side * side * fan, r * cos(a) * 0.91];
      }, (p, n, u, v) => {
        const ridge = 1 - abs(2 * u - 1), feather = v ** (softCoat ? 0.83 : 1.77);
        const part = soft(0.34, 0.65, v);
        const c = mix3(A, B, mix(softCoat ? 0.35 : 0.025, feather * (0.12 + 0.64 * ridge + 0.24 * v), part));
        const open = mix(1, 0.51 + 0.49 * (0.73 * ridge + 0.27 * v), part);
        return [c, open, 'fur', shine * v * v * (0.5 + 0.5 * ridge), mix(u, 0.5, v ** 2)];
      }, { closed: false, flip: false, groom: true }));
    }
  }
  b.fine = false;
}

// Broad cheek tufts. Each root is buried in its neighbour and its tip
// curls back up, giving a soft stepped outline when seen from either side.
function fluff(b, layers, { root, tip, shine = 0, steps = 6, short = false }) {
  const A = lin(root), B = lin(tip);
  for (const s of [-1, 1]) for (const [at, end, lift, wide, depth] of layers) {
    b.join(skin(steps, short ? [0, 0.44, 0.76, 1] : [0, 0.33, 0.63, 0.86, 1], (u, v) => {
      const a = TAU * u, t = sin(a), w = wide * (1 - v ** 2) * (0.85 + 0.21 * sin(v * PI));
      const h = mix(at, lift, v) - (short ? 0.028 : 0.064) * sin(v * PI);
      return [s * mix(0.233, end, v), h + t * w, 0.018 + v * (0.062 - depth) + cos(a) * w * 1.18];
    }, (p, n, u, v) => {
      const crest = 0.5 + 0.5 * sin(u * TAU);
      return [mix3(A, B, v ** 1.36 * (0.4 + crest * 0.6)), 0.71 + 0.29 * crest,
        'fur', shine * v ** 2 * crest, crest];
    }, { groom: true }));
  }
}

// The cats' cheeks sweep out sideways, with three tapered whiskers in
// front of each cheek. Keep them below the eyes, clear of a loose helmet.
function tabby(b, c, distant) {
  const spread = c.cheeks;
  fluff(b, [[0.31, 0.31 + spread, 0.346, 0.124, 0.107],
    [0.217, 0.35 + spread, 0.212, 0.132, 0.09],
    [0.127, 0.284 + spread, 0.064, 0.107, 0.072]],
    { root: c.fur, tip: c.tip, steps: distant ? 3 : 5, short: true });
  if (distant) return;
  b.fine = true;
  const base = lin(c.kind ? 0x96558c : 0x553a70), ends = lin(0xfff4df);
  for (const s of [-1, 1]) for (const i of [-1, 0, 1]) {
    b.join(skin(1, [0, 0.4, 0.76, 1], (u, v) => {
      const x = 0.086 + (0.306 - abs(i) * 0.03) * v;
      const y = 0.129 + (0.018 + v * 0.069) * i - 0.021 * sin(PI * v);
      return [s * x, y + (u - 0.5) * 0.01 * (1 - v * v), 0.358 - (0.068 + 0.091 * v) * v];
    }, (p, n, u, v) => [mix3(base, ends, soft(0.14, 0.93, v)), 1, 'hide', v * 0.36],
    { closed: false, flip: s < 0 }));
  }
  // Taper the stripes down the forehead and back of the skull.
  for (const back of [false, true]) for (const i of [-1, 0, 1]) {
    b.join(skin(1, [0, 0.29, 0.66, 1], (u, v) => {
      const width = (back ? 19 : 12) * (1 - v ** 2);
      const az = (back ? 180 : 0) + i * (back ? 33 : 15) + (u - 0.5) * width;
      const el = back ? mix(32, -15 + abs(i) * 9, v) : mix(64, 23 + abs(i) * 4, v);
      const { at, out } = spot(az, el);
      return add(at, out, 0.003);
    }, (p, n, u, v) => [mix3(lin(c.dark), lin(c.fur), 0.14 + 0.48 * (1 - v) ** 3), 1],
    { closed: false, flip: false }));
  }
  nape(b, [{ count: 4, arc: 58, from: 0.287, to: -0.032, reach: 0.268, roll: 0.097, cuts: 2, fine: true }],
    { root: c.fur, tips: [c.tip], softCoat: true });
}

// A shallow dome, rolled under at the edge to meet the face. Only the cornea has
// smoothness 1. Its spare glow and openness bytes hold the two coordinates of a
// point on the lens, so mat-figure can paint round pupils even on the smallest cat.
function eye(b, s, { iris, r = 0.1, gap = 0.155, y = 0.255, z = 0.313, crowd = false, turn = 22, squint = 0, distant = false }) {
  const a = s * turn * DEG, out = [sin(a), 0, cos(a)], side = [cos(a), 0, -sin(a)], mid = [s * gap, y, z], color = lin(iris);
  const disc = (u, v) => [sin(u * TAU) * v, cos(u * TAU) * v];
  b.fine = true;
  const rings = distant ? [0, 1.07, 1.15] : crowd ? [0, 0.72, 1.07, 1.15] : [0, 0.6, 0.94, 1.08, 1.15];
  b.join(skin(distant ? 8 : crowd ? 12 : 16, rings, (u, v) => {
    const [x, y] = disc(u, v), d = 0.29 * v * v + (v > 1.1 ? 0.39 : 0);
    const p = add(add(mid, side, x * r * 0.945), out, -r * d);
    p[1] += r * (y * (1 - squint * max(0, y) * 0.37) + squint * s * x * 0.18);
    return p;
  }, (p, n, u, v) => {
    const [x, y] = disc(u, v);
    return [color, 0.5 + y / 2.4, 'cornea', 0.5 + x / 2.4];
  }, { flip: true }));
  b.fine = false;
}
// One closed ear with a cupped front and a rolled rim. Both colours and the
// rim share the same corners as the shell, even where the top joint folds.
function ear(b, s, { x, y = 0.45, wide, tall, tilt, inner, fur, tip, edge = null, rows = 4, z = -0.03, cup = 0.5, flops = 0 }) {
  const done = flops && loosen(b), a = -s * tilt, base = [s * x, y, z];
  const turn = ([X, Y, Z]) => add(base, [X * cos(a) - Y * sin(a), X * sin(a) + Y * cos(a), Z]);
  const lean = v => -0.036 * sin(v * PI) - 0.052 * v * v;
  // Half a section, from the hollow, over the lip and round to the back.
  const profile = [[0, -cup * 0.35], [0.51, -cup * 0.07]];
  if (rows > 4) profile.push([0.66, 0.052]);
  profile.push([0.788, 0.173]);
  if (edge) profile.push([0.89, 0.158]);
  profile.push([1, 0.025], [0.784, -0.404]);
  if (rows > 4) profile.push([0.43, -0.573]);
  profile.push([0, -0.636]);
  const count = 2 * (profile.length - 1), section = u => profile[round(min(u, 1 - u) * count)];
  const F = lin(fur), E = lin(tip), I = lin(inner), D = mix3(I, lin(0x420d2e), 0.77);
  const rim = edge ? lin(edge) : mix3(F, E, 0.46);
  b.join(skin(count, rows, (u, v) => {
    const [k, deep] = section(u), side = u <= 0.5 ? 1 : -1;
    const width = wide * (v ? 0.78 + 0.77 * v * (1 - v) : 0) * (1 - v ** 2.55);
    return turn([side * k * width + s * wide * 0.073 * sin(v * PI), tall * v, deep * width + lean(v)]);
  }, (p, n, u, v) => {
    const [k, deep] = section(u);
    if (v === 1 || !v) return [v ? E : F, v ? 1 : 0.64];
    if (u < 0.25 || u > 0.75) {
      if (k < 0.73) return [mix3(D, I, 0.27 + 0.68 * soft(0.85, 0.17, v) - 0.17 * k), 1 - 0.38 * k, 'hide'];
      if (deep > 0.1) return [rim, 1, edge ? 'hide' : 'fur', edge ? 0.16 : 0];
    }
    const sheen = soft(0.2, 0.96, v + 0.1 * abs(k));
    return [mix3(F, E, sheen), 0.74 + 0.26 * sheen, 'fur', 0.38 * sheen, 0.5 + (u > 0.5 ? -0.5 : 0.5) * k];
  }, { flip: true }));
  // Big ears bend: once where they grow out of the head, and again half way up.
  if (flops) done({ kind: 'ear', side: -s, at: [0, ...(flops > 1 ? [0.45] : []), 1].map(v => turn([0, tall * v, lean(v)])) }, (px, py) => (px - base[0]) * -sin(a) + (py - base[1]) * cos(a) > tall * 0.5 ? 1 : 0);
}
// Two whisker pads flow into a single chin, with a cleft below the nose.
// The lips and whisker dots are inked on the pads in the figure shader.
function muzzle(b, { fur, nose = BLACK, crowd, wide = 0.143, distant = false }) {
  const F = lin(fur), D = mix3(F, lin(BLACK), 0.44), H = lin(nose);
  b.fine = true;
  const pad = (u, v) => [sin(TAU * u) * v, cos(TAU * u) * v];
  const steps = distant ? 8 : crowd ? (wide > 0.15 ? 12 : 10) : 16;
  b.join(skin(steps, distant ? [0, 0.72, 1] : crowd ? [0, 0.68, 0.94, 1] : [0, 0.34, 0.65, 0.87, 1], (u, v) => {
    const [x, y] = pad(u, v), split = 1 - soft(0, 0.46, abs(x));
    return [x * wide, 0.134 + y * 0.097, 0.387 - 0.016 * split - 0.145 * v ** 3.15];
  }, (p, n, u, v) => {
    const [x, y] = pad(u, v), boundary = wide > 0.15 ? 0.48 : 1;
    return [mix3(D, F, 1 - boundary * soft(0.36, 1.03, v)), 0.5 + y * 0.49, 'muzzle', 0.5 + x * 0.49];
  }, { flip: true }));

  // A rounded wedge with a wet upper lip. The broad end catches the skylight.
  b.join(skin(distant ? 5 : crowd ? 8 : 12, crowd ? [0, 0.81, 1] : [0, 0.55, 0.92, 1], (u, v) => {
    const [x, y] = pad(u, v);
    return [x * (0.045 + 0.016 * y), 0.178 + y * 0.034, 0.407 - 0.058 * v ** 3];
  }, (p, n, u, v) => [mix3(H, lin(0xffe9ed), soft(0.22, 0.86, n[1]) * 0.1), 1, 'eye'], { flip: true }));
  b.fine = false;
}
// Arched brows follow the cheek surface from the inner corner outwards.
function brow(b, s, color, { y = 0.385, x = 0.1, long = 0.12, wide = 0.05, rise = 0.12 }) {
  const C = lin(color), D = mix3(C, lin(BLACK), 0.65);
  b.fine = true;
  b.join(skin(2, 5, (u, v) => {
    const X = s * (x + long * v), arch = 4 * v * (1 - v);
    const Y = y + rise * long * (v - 0.5) + arch * 0.026 + (u - 0.5) * wide * (0.16 + arch * 0.66);
    const d = Math.sqrt(max(0, 1 - (X / HEAD.r[0]) ** 2 - ((Y - HEAD.at[1]) / HEAD.r[1]) ** 2));
    return [X, Y, HEAD.r[2] * d - 0.035 * d * d + 0.009 + (u === 0.5 ? 0.013 : 0)];
  }, (p, n, u) => [mix3(D, C, u === 0.5 ? 1 : 0.42), 1, 'fur', 0.23], { closed: false, flip: s < 0 }));
  b.fine = false;
}

// Bella's plaster wraps round her cheek. A raised pad, a rolled edge and
// a little stamped wheel keep it legible even in the shadow under her bow.
function plaster(b) {
  const at = (x, y, h) => {
    const { at, out } = spot(-43 + (0.8 * x - 0.6 * y) * 185, -26 + (0.6 * x + 0.8 * y) * 172);
    return add(at, out, h);
  };
  b.fine = true;
  b.join(skin(12, [0, 0.74, 0.79, 1], (u, v) => {
    const a = (u + 1 / 24) * TAU, x = sin(a) * 0.043 + Math.sign(sin(a)) * 0.044;
    return at(x * v, cos(a) * 0.043 * v, mix(0.016, 0.007, v ** 3));
  }, (p, n, u, v) => [lin(v < 0.77 ? 0xffdaaf : v < 0.9 ? 0xb05736 : 0xe7a264), 1, 'hide', 0.29], { flip: true }));
  b.join(skin(9, [0, 0.64, 1], (u, v) => at(sin(u * TAU) * v * 0.025, cos(u * TAU) * v * 0.025, 0.021),
    (p, n, u, v) => [lin(v > 0.7 ? 0x8a4626 : 0xffa243), 1, 'hide', 0.22], { flip: true }));
  b.fine = false;
}

// ---------- bodies ----------
const TORSO = [[0.001, 0.09], [0.15, 0.105], [0.235, 0.19], [0.262, 0.31], [0.235, 0.43], [0.18, 0.53], [0.13, 0.61]];
function torso(b, { fur, belly, wide = 1, crowd }) {
  const F = lin(fur), B = lin(belly), D = mix3(F, lin(BLACK), 0.35); solid(b, inLathe(TORSO.slice(1).map(([r, y]) => [r * wide, y]), { deep: 0.9 }));
  b.join(turned(crowd ? 10 : 14, TORSO.map(([r, y]) => [r * wide, y]), (p, n) => {
    const chest = soft(0.42, 0.95, n[2]) * soft(0.11, 0.39, p[1]);
    const c = mix3(mix3(D, F, soft(0.08, 0.31, p[1])), B, chest);
    return [c, mix(0.38, 1, soft(0.06, 0.34, p[1])) * mix(1, 0.56, soft(0.43, 0.6, p[1])), 'fur', chest * 0.16];
  }, { deep: 0.9 }));
}
// A short tunic with a flared skirt, a belt and whatever is sewn on its front.
function tunic(b, { color, trim = GOLD, belt = 0x2a1f3d, stripe = null, wide = 1, crowd, sign = null }) {
  const K = lin(color), D = mix3(K, lin(0x0d0820), 0.5), L = mix3(K, [1, 1, 1], 0.12), n = crowd ? 9 : 15, w = v => v * wide, S = stripe && lin(stripe); solid(b, inLathe([[0.272, 0.235], [0.25, 0.3], [0.243, 0.4], [0.2, 0.52], [0.135, 0.61]].map(([r, y]) => [w(r), y]), { deep: 0.92 }));
  b.join(turned(n, [[0.001, 0.175], [0.29, 0.168], [0.272, 0.235], [0.25, 0.3], [0.246, 0.4], [0.2, 0.52], [0.135, 0.61]].map(([r, y]) => [w(r), y]), (p, m, u) => [S && p[1] < 0.25 && p[1] > 0.22 ? S : mix3(D, mix3(K, L, soft(0, 0.8, m[1])), mix(0.55, 1, 0.5 + 0.5 * cos(u * TAU * 7)) * soft(0.08, 0.32, p[1])), mix(0.42, 1, soft(0.1, 0.3, p[1])) * mix(1, 0.5, soft(0.46, 0.6, p[1]))], { made: 'cloth', deep: 0.92 }));
  b.fine = true;
  b.join(turned(n, [[0.293, 0.19], [0.304, 0.168], [0.284, 0.155]].map(([r, y]) => [w(r), y]), plain(trim), { made: 'gold', deep: 0.92 }));
  b.join(turned(n, [[0.25, 0.325], [0.27, 0.312], [0.273, 0.27], [0.262, 0.258]].map(([r, y]) => [w(r), y]), plain(belt), { made: 'hide', deep: 0.92 }));
  b.join(egg(8, 3, [0, 0.291, w(0.273) * 0.92], [0.05, 0.044, 0.018], plain(trim), { made: 'gold' })); sign?.(b, w(0.25)); b.fine = false;
}
// A cat's face in gold thread.
const catSign = (b, r) => b.join(skin(8, 1, (u, v) => { const a = u * TAU, k = [0.62, 1.12, 1.02, 1, 0.92, 1, 1.02, 1.12][round(u * 8) % 8], up = round(u * 8) % 8 === 1 || round(u * 8) % 8 === 7 ? 1.75 : 1; return [sin(a) * 0.058 * k * v, 0.415 + cos(a) * 0.05 * k * up * v, r * 0.92 + 0.012 - 0.01 * abs(sin(a)) * v - 0.03 * max(0, cos(a)) * v]; }, plain(GOLD), { made: 'gold', flip: true }));
// Rounded fingers overlap the end of the paw. The soft pads face down at
// rest and come towards the camera on a swing.
function fingers(b, x, size, paw, pads) {
  const rose = lin(0xd5788c), dark = mix3(paw, lin(BLACK), 0.58);
  for (const i of [-1, 0, 1]) {
    const dx = i * 0.06 * size, z = (0.127 - abs(i) * 0.021) * size;
    const y = -0.253 + abs(i) * 0.005;
    b.join(egg(pads ? 8 : 6, 3, [x + dx, y, z], [0.045 * size, 0.053 * size, 0.047 * size],
      (p, n) => [mix3(dark, paw, soft(-0.48, 0.26, n[2])), 0.85 + 0.15 * n[2]]));
    if (pads) b.join(skin(7, 1, (u, v) => [
      x + dx + 0.024 * sin(u * TAU) * v, y - 0.056 + 0.014 * v,
      z + 0.004 + 0.023 * cos(u * TAU) * v,
    ], (p, n, u, v) => [mix3(rose, lin(0x712f54), v * 0.54), 1, 'hide', 0.26], { flip: true }));
  }
  if (!pads) return;
  // A heart-shaped palm pad, proud of the fur at its centre.
  b.join(skin(12, [0, 0.75, 1], (u, v) => {
    const a = u * TAU, k = 0.94 + 0.12 * cos(3 * a);
    return [x + 0.059 * sin(a) * v * k, -0.314 + 0.042 * v ** 4, 0.043 + 0.045 * cos(a) * v * k];
  }, (p, n, u, v) => [mix3(rose, lin(0x642141), v ** 3 * 0.66), 1, 'hide', 0.23], { flip: true }));
}

// An arm, from shoulder to palm. The cats wear a dark stripe below the sleeve.
function limb(b, { fur, paw, sleeve, trim, crowd, s, out = 0, big = 1, bands }) {
  const F = lin(fur), W = lin(paw), K = sleeve && lin(sleeve), B = bands && lin(bands);
  const A = K || F;
  // Each section is y, x, z, radius and colour. The hand widens below the wrist.
  const rings = [[0.052, -0.074, -0.012, 0, A], [-0.017, 0, -0.004, 0.078, A]];
  if (K) {
    const y = bands ? -0.103 : -0.146;
    rings.push([y, 0.022, 0.022, 0.096, K], [y - 0.006, 0.022, 0.022, 0.074, F]);
    if (B) rings.push([-0.133, 0.022, 0.028, 0.074, F], [-0.14, 0.022, 0.031, 0.077, B],
      [-0.164, 0.019, 0.041, 0.081, B], [-0.17, 0.019, 0.043, 0.081, F]);
  } else rings.push([-0.088, 0.024, 0.011, 0.083, F], [-0.152, 0.022, 0.028, 0.076, F]);
  rings.push([-0.214, 0.015, 0.056, 0.103, W], [-0.267, 0.012, 0.059, 0.083, W], [-0.298, 0.012, 0.052, 0, W]);
  const n = crowd ? 6 : 9;
  b.join(skin(n, rings.length - 1, (u, v) => {
    const [y, x, z, r] = rings[round(v * (rings.length - 1))];
    return [s * (x + out * soft(0.07, -0.045, y)) + big * r * sin(u * TAU), y, z + big * r * cos(u * TAU)];
  }, (p, m, u, v) => {
    const c = rings[round(v * (rings.length - 1))][4], lit = soft(-0.43, 0.53, m[1] + m[0] * s * 0.5);
    return [mix3(c, lin(BLACK), (1 - lit) * 0.34), mix(0.57, 1, soft(0.035, -0.17, p[1])), c === K ? 'cloth' : 'fur'];
  }));
  b.fine = true;
  if (!crowd) fingers(b, s * (0.012 + out), big, W, !K);
  else if (!bands) for (const i of [-1, 0, 1]) b.join(egg(5, 2,
    [s * 0.012 + i * 0.054, -0.256, 0.131 - abs(i) * 0.017], [0.045, 0.052, 0.052], plain(W)));
  if (trim) b.join(tube(n, 2, t => [s * 0.023, -0.118 - t * 0.034, 0.02 + t * 0.008],
    t => 0.088 + 0.007 * sin(t * PI), (p, m, u, v) => [lin(v === 0.5 ? 0xffe583 : trim), 1], { made: 'gold' }));
  b.fine = false;
}

function leg(b, { fur, paw, crowd }) {
  const F = lin(fur), W = lin(paw), D = mix3(F, lin(BLACK), 0.4);
  const center = [0, -0.131, 0.039], radius = [0.111, 0.079, 0.133];
  solid(b, inEgg(center, radius, crowd ? 0.79 : 0.85));
  b.join(tube(crowd ? 6 : 8, 2, t => [0, 0.05 - t * 0.17, -0.005 + t * 0.012],
    t => 0.092 - 0.01 * t, (p, m, u, t) => [mix3(F, W, soft(0.4, 1, t)), mix(0.45, 0.9, t)]));
  const flat = p => [p[0], max(p[1], -0.193), p[2]];
  b.join(egg(crowd ? 7 : 9, 4, center, radius,
    (p, m) => [mix3(D, W, soft(-0.73, 0.27, m[1])), mix(0.4, 1, soft(-0.7, 0.2, m[1]))], { squash: flat }));
  if (!crowd) {
    b.fine = true;
    for (const i of [-1, 0, 1]) b.join(egg(5, 3, [i * 0.064, -0.148, 0.166 - abs(i) * 0.023], [0.045, 0.05, 0.048],
      (p, m) => [mix3(W, lin(0x9483a7), 0.24 * max(0, m[1])), mix(0.58, 1, soft(-0.4, 0.44, m[1]))], { squash: flat }));
    b.fine = false;
  }
}
// Use the middle panel of the actual cloth for the embroidery. Its two free
// bytes become coordinates from 0 to 1. Split the corners at the boundary
// so the surrounding velvet keeps its own material and the shared normals.
const PANEL = 147, BORDER = 0.25;
function embroider(g, steps, levels) {
  const cloth = g.toNonIndexed(), look = cloth.attributes.look.array, cols = steps + 1;
  const top = levels[1], foot = levels.at(-2);
  const inside = i => {
    const j = g.index.getX(i), v = levels[floor(j / cols)];
    return abs((j % cols) / steps * 2 - 1) <= BORDER && v >= top && v <= foot;
  };
  for (let i = 0; i < g.index.count; i += 3) {
    if (!inside(i) || !inside(i + 1) || !inside(i + 2)) continue;
    for (let c = i; c < i + 3; c++) {
      const j = g.index.getX(c), u = (j % cols) / steps, v = levels[floor(j / cols)];
      look.set([round(255 * (0.5 + (u - 0.5) / BORDER)), PANEL, 189, round(255 * (foot - v) / (foot - top))], c * 4);
    }
  }
  return cloth;
}

// A velvet cape, flared from the shoulders and lined inside. Broad folds
// open up into a smooth panel on the side opposite the wagging tail.
function cape(b, { color, lining, hem = GOLD, long = 0.55, neck = 0.17, wide = 0.43, folds = 5,
  steps = 24, open = 100, front = 0.12, deep = 0.035, band = 0.078, tight = 0.9, split = 0,
  sign = null, stitch = null, velvet = 0 }) {
  const done = loosen(b), K = lin(color), I = lin(lining), trim = lin(hem);
  const L = mix3(K, lin(0xffc599), 0.07 + 0.055 * velvet), D = mix3(K, lin(0x160621), 0.7 + 0.1 * velvet);
  const levels = sign ? (steps > 16 ? [0, 0.285, 0.433, 0.612, 0.772, 1] : [0, 0.31, 0.55, 0.772, 1]) : [0, 0.34, 0.68, 1];
  const wave = (u, v) => {
    const p = 2 * u - 1, bend = sign ? 0.4 * sin(PI * v) * sin(PI * p) : 0;
    const ripple = cos(p * PI * folds + bend);
    return sign ? mix(0.98 - 0.51 * (p / BORDER) ** 2, ripple, soft(0.12, 0.32, abs(p))) : ripple;
  };
  function at(u, v, off = 0) {
    const p = u * 2 - 1, base = mix(neck, wide, v ** 0.86), spread = open * DEG * mix(1, 0.945, v);
    let a = p * spread;
    if (sign) {
      const mid = sign.side * DEG * soft(0, 0.4, v), arc = min(0.55, sign.k / (base + 0.012));
      const side = Math.sign(p), t = (abs(p) - BORDER) / (1 - BORDER);
      a = t < 0 ? mid + arc * p / BORDER : mix(mid + side * arc, side * spread, t);
    }
    const fold = wave(u, v), r = base + off + deep * fold * soft(0.02, 0.88, v);
    const y = 0.003 - long * v * (1 - 0.08 * p * p - split * cos(p * PI / 2) ** 6 * v)
      - (0.012 * fold + 0.004 * sin(2 * PI * p)) * v * v;
    return [sin(a) * r, y, front - cos(a) * r * tight - 0.054 * v * v];
  }
  const cloth = skin(steps, levels, (u, v) => at(u, v), (p, n, u, v) => {
    const f = 0.5 + 0.5 * wave(u, v), s = soft(0.05, 0.57, v), outside = soft(0.25, 0.48, abs(u * 2 - 1));
    const c = mix3(mix3(D, K, 0.13 + 0.87 * f), L, f ** 3 * (0.35 + 0.65 * s) * outside);
    const hidden = mix(0.45, 1, soft(0, 0.28, v));
    return [c, hidden * mix(1, 0.58 + 0.42 * f, outside * s)];
  }, { made: 'loose', closed: false, flip: true });
  b.join(sign ? embroider(cloth, steps, levels) : cloth);
  b.join(skin(steps, levels.filter(v => v > 0.46), (u, v) => at(u, v, -0.013),
    (p, n, u, v) => [I, mix(0.43, 0.77, v)], { made: 'loose', closed: false, flip: false }));
  b.fine = true;
  const H = [[1 - band, 0.009], [1 - band * 0.42, 0.016], [1.006, 0.001]];
  const shades = [mix3(trim, lin(0x733208), 0.73), mix3(trim, lin(0xfff5c2), 0.46), trim];
  b.join(skin(steps, 2, (u, v) => at(u, ...H[round(v * 2)]), (p, n, u, v) => [shades[round(v * 2)], 1],
    { made: 'hem', closed: false, flip: true }));
  if (stitch) {
    const { v: V, rise = 0, gems = true } = stitch;
    const cord = u => V - rise / long * max(0, wave(u, V)) ** 2;
    b.join(skin(steps, 1, (u, v) => at(u, cord(u) + v * 0.024, 0.013), plain(trim), { made: 'hem', closed: false, flip: true }));
    if (gems) for (let j = -4; j <= 4; j++) {
      const u0 = 0.5 + j * 0.108, mid = (cord(u0) + 0.024 + 1 - band) / 2;
      b.join(skin(4, 1, (u, v) => at(u0 + sin(u * TAU) * v * 0.013, mid - cos(u * TAU) * v * 0.036, 0.023),
        plain(0xffea98), { made: 'hem', flip: false }));
    }
  }
  b.fine = false;
  // Three links down the back. All trim and embroidery use these same joints.
  const joints = [0, 1 / 3, 2 / 3, 1].map(v => [0, -long * v, front - (mix(neck, wide, v ** 0.86) * tight + 0.054 * v * v)]);
  joints[0] = [0, 0, 0];
  done({ kind: 'cape', own: true, at: joints }, (x, y) => -y / long > 0.76 ? 2 : -y / long > 0.42 ? 1 : 0);
}
// Turn the ends of the cloak over the shoulders. The clasp sits below the
// chin, on the high point of the roll. Shadow gathers in the fold above it.
function collar(b, { color, stone, crowd = false }) {
  const K = lin(color), shade = mix3(K, lin(0x190920), 0.67);
  b.fine = true;
  b.join(skin(crowd ? 8 : 10, [0, 0.46, 0.84, 1], (u, v) => {
    const a = (u * 2 - 1) * 1.96, front = max(0, cos(a)), wave = sin(v * PI);
    const x = (0.19 + 0.054 * v + 0.013 * wave) * sin(a);
    const z = (0.206 + 0.032 * v + 0.025 * wave) * cos(a);
    return [x, 0.595 - 0.065 * front ** 2 - (0.038 + 0.04 * front) * v, z];
  }, (p, n, u, v) => [v === 1 ? lin(GOLD) : v === 0 ? shade : K,
    0.69 + 0.31 * v, 'cloth', v === 1 ? 0.23 : 0.07], { closed: false, flip: false }));
  jewel(b, [0, 0.497, 0.249], 0, crowd ? 0.056 : 0.068, stone, { sides: crowd ? 6 : 8, tall: 1 });
  b.fine = false;
}

// Three overlapping locks make a lighter bib just below the brooch.
function bib(b, fur, tip) {
  const F = lin(fur), T = lin(tip);
  b.fine = true;
  for (const i of [-1, 0, 1]) b.join(skin(3, [0, 0.56, 1], (u, v) => {
    const x = i * (0.048 + v * 0.044) + (u - 0.5) * 0.124 * (1 - v ** 2);
    const y = 0.51 - (0.169 - abs(i) * 0.055) * v;
    const z = 0.179 + 0.094 * v + (0.04 + 0.019 * sin(u * PI)) * sin(v * PI) - 1.9 * x * x;
    return [x, y, z];
  }, (p, n, u, v) => [mix3(F, T, v * (0.63 + 0.37 * sin(u * PI))), 0.68 + 0.32 * v, 'fur', 0.21 * v, u],
  { closed: false, flip: false }));
  b.fine = false;
}

// The brush, including its tip, is one continuous skin on three links.
// Broad curls follow the spine on both sides. Each turns out at the end.
function tail(b, { path, wide, fur, tip, steps = 7, rows = 8, bands = null, curls = 0, shine = 0, brush = false }) {
  const done = loosen(b), p = along(path), F = lin(fur), K = lin(tip), B = bands && lin(bands);
  function fat(v) {
    const r = brush ? 0.61 + 0.51 * soft(0.46, 0.81, v) : curls ? 0.37 + 0.72 * sin(PI * v ** 0.98) : 1 - 0.17 * v;
    return wide * r * Math.sqrt(clamp(1 - v ** (curls ? 5 : 10)));
  }
  b.join(tube(steps, rows, p, fat, (q, n, u, t) => {
    const crest = 0.5 + 0.5 * sin(TAU * u), pale = soft(B ? 0.73 : 0.43, 1, t);
    const c = B && round(t * rows) % 2 ? B : mix3(F, K, pale * (0.64 + 0.36 * crest));
    return [c, mix(0.48, 1, soft(0, 0.34, t)), 'fur', shine * pale * 0.46, crest];
  }));
  for (let i = 0; i < curls; i++) {
    const t = 0.16 + 0.5 * i / (curls - 1), a = 2.4 * i + 0.3;
    b.join(skin(5, [0, 0.44, 0.74, 1], (u, v) => {
      const k = t + 0.286 * v, d = unit(add(p(k + 0.01), p(k - 0.01), -1));
      const s = unit(cross([0, 0, 1], d)), m = cross(d, s), angle = a + 0.5 * v;
      const out = add(s.map(r => r * cos(angle)), m, sin(angle));
      const w = wide * (1 - v ** 2) * (0.37 + 0.22 * sin(v * PI));
      const height = fat(k) * 0.7 + wide * (0.74 * v ** 2 + 0.21 * sin(v * PI));
      return add(add(p(k), out, height + w * cos(u * TAU)), cross(d, out), w * sin(u * TAU) * 1.36);
    }, (q, n, u, v) => {
      const ridge = 0.5 + 0.5 * cos(u * TAU);
      return [mix3(F, K, (0.16 * t + 0.83 * v * v) * (0.5 + 0.5 * ridge)), 0.61 + 0.39 * v,
        'fur', shine * v * v * ridge, ridge];
    }));
  }
  // Pick the closest sample of the axis, including around the bend.
  const line = Array.from({ length: 25 }, (_, i) => p(i / 24));
  done({ kind: 'tail', own: true, at: [[0, 0, 0], p(0.34), p(0.68), p(1)] }, (x, y, z) => {
    let best = 0, closest = Infinity;
    for (let i = 0; i < line.length; i++) {
      const q = line[i], d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2;
      if (d < closest) { closest = d; best = i; }
    }
    return best > 17 ? 2 : best > 9 ? 1 : 0;
  });
}

// ---------- what they wear ----------
// A faceted stone and its bevel, viewed along [sin(a), 0, cos(a)]. The table
// catches the sky. The lower facets let light back out through the colour.
function jewel(b, [x, y, z], a, r, color, { sides = 8, rim = GOLD, tall = 1.1 } = {}) {
  const gem = lin(color), edge = lin(rim);
  const facet = (px, py, pz) => [x + r * (cos(a) * px + sin(a) * pz), y + r * tall * py, z + r * (cos(a) * pz - sin(a) * px)];
  const mount = (u, v, depth) => facet(v * sin(u * TAU), v * cos(u * TAU), depth);
  b.join(skin(sides, [0.685, 0.88, 1], (u, v) => mount(u, v, v === 1 ? -0.18 : v > 0.8 ? 0.13 : 0.23),
    (p, n, u, v) => [v === 1 ? mix3(edge, lin(0x91340c), 0.62) : mix3(edge, lin(0xfff6af), v > 0.8 ? 0.14 : 0.8), 1],
    { made: 'gold', flip: true }));
  b.join(skin(sides, [0, 0.41, 0.735], (u, v) => mount(u, v, v > 0.5 ? 0.191 : 0.5 - v * 0.18), (p, n, u, v) => {
    const table = v < 0.5, bottom = -cos(u * TAU);
    const k = table ? 0.78 : 0.16 + 0.74 * soft(-0.32, 0.9, bottom);
    const c = mix3(lin(0x320823), gem, k);
    const glimmer = table && v && u > 0.8 ? 0.38 : 0.14 * v * max(0, bottom);
    return [mix3(c, lin(0xffe6d4), glimmer), 1, 'gem', 0.28 + glimmer * 0.56];
  }, { flip: true }));
  if (r > 0.045) b.join(skin(8, 1, (u, v) => {
    const k = (round(u * 8) % 2 ? 0.052 : 0.18) * v;
    return facet(-0.251 + k * sin(u * TAU), 0.224 + k * cos(u * TAU), 0.493);
  }, plain(0xfff3dd), { made: 'glint', flip: true }));
}

// The inside, outside and cut edges meet in one strip. Alternating the heights
// leaves daylight between the points, including from the rear chase camera.
function crown(b, y, stone, { r = 0.2, points = 8, tall = 0.17 } = {}) {
  const gold = lin(0xffbe26), light = lin(0xffeb92), deep = lin(0xa64006);
  const top = u => {
    const i = round(u * points), ridge = 1 - 2 * abs(u * points - i);
    return 0.076 + tall * mix(0.06, i % 2 ? 0.61 : 0.92, ridge ** 1.8);
  };
  const radius = h => r + 0.26 * h;
  b.join(skin(points * 4, 3, (u, v) => {
    const h = v === 0 ? 0.05 : v === 1 ? 0.008 : top(u);
    const R = radius(h) + (v < 0.5 ? 0.009 : -0.014);
    return [sin(u * TAU) * R, y + h, cos(u * TAU) * R];
  }, (p, n, u, v) => {
    const ridge = 0.5 + 0.5 * cos(u * points * TAU), inner = v > 0.5;
    const c = mix3(deep, gold, inner ? 0.46 : 0.27 + 0.73 * ridge);
    return [mix3(c, light, v === 0 || v === 1 ? 0.02 : 0.16 + 0.55 * ridge), inner ? 0.66 : 1];
  }, { made: 'gold', flip: true }));
  const rows = [[-0.003, -0.027], [0, 0], [0.022, 0.009], [0.028, 0.02], [0.023, 0.034], [0.027, 0.069], [0.014, 0.079]];
  const band = [lin(0x4a180c), deep, gold, light, deep, gold, light];
  b.join(turned(2 * points, rows.map(([R, h]) => [r + R, y + h]),
    (p, n, u, v) => [band[round(v * (band.length - 1))], 1], { made: 'gold', flip: true }));
  b.fine = true;
  for (let i = 0; i < points; i++) {
    const u = i / points, a = u * TAU, h = top(u), R = radius(h), k = i % 2 ? 0.021 : 0.031;
    b.join(egg(5, 3, [sin(a) * R, y + h + 0.005, cos(a) * R], [k, k * 1.1, k], (p, n) =>
      [mix3(deep, light, soft(-0.94, 0.57, n[1])), 1], { made: 'gold' }));
    const axis = i === 0 || i === points / 2, seat = r + 0.032;
    const center = [sin(a) * seat, y + (axis ? 0.067 : 0.046), cos(a) * seat];
    if (axis) jewel(b, center, a, 0.064, stone, { tall: 1.06 });
    else b.join(skin(6, 1, (u, v) => {
      const w = sin(u * TAU) * 0.02 * v, R = seat + 0.011 - v * 0.014;
      return [sin(a) * R + cos(a) * w, center[1] + cos(u * TAU) * 0.019 * v, cos(a) * R - sin(a) * w];
    }, (p, n, u, v) => [mix3(lin(stone), lin(0xffad74), v ? 0 : 0.41), 1], { made: 'gem', flip: true }));
  }
  b.fine = false;
}
// The satin loops pinch into a knot, with two short notched ribbon ends.
function bow(b, [x, y, z], color, k = 1) {
  const R = lin(color), D = mix3(R, lin(0x410720), 0.73), L = lin(0xff90a5);
  const at = (a, h, d) => [x + k * (0.97 * a + h * 0.24), y + k * (0.97 * h - 0.24 * a), z + k * (d + 0.23 * a)];
  for (const s of [-1, 1]) {
    b.join(skin(8, [0, 0.21, 0.61, 0.87, 1], (u, v) => {
      const a = u * TAU, w = (v === 1 ? 0 : 0.023 + 0.052 * sin(PI * v * 0.66));
      const tuck = 1 - 0.5 * cos(a * 3) * (1 - v);
      return at(s * (0.006 + 0.129 * v), w * sin(a) + 0.024 * v, w * 0.5 * cos(a) * tuck);
    }, (p, n, u, v) => {
      const fold = sin(3 * u * TAU) ** 2;
      const c = mix3(D, R, soft(0, 0.66, v + 0.25 * fold));
      return [mix3(c, L, 0.46 * soft(0.23, 0.84, n[1]) * v), mix(0.58, 1, soft(0, 0.5, v))];
    }, { made: 'cloth' }));
    for (const side of [-1, 1]) b.join(skin(2, 2, (u, v) => {
      const notch = v === 1 && u === 0.5 ? 0.028 : 0;
      return at(s * (0.061 * v + 0.007) + (u - 0.5) * (0.039 + v * 0.04),
        -v * 0.12 + notch, 0.025 * sin(v * PI) - 0.01 + 0.008 * sin(u * PI));
    }, (p, n, u, v) => [mix3(D, R, v * 0.78 + 0.18 * sin(u * PI)), 1],
    { made: 'cloth', closed: false, flip: side < 0 }));
  }
  b.join(egg(8, 4, at(0, 0, 0.012), [0.034 * k, 0.039 * k, 0.031 * k],
    (p, n) => [mix3(R, L, soft(0, 0.9, n[1]) * 0.46), 1], { made: 'cloth' }));
  b.join(egg(5, 3, at(0, 0, 0.039), [0.017, 0.019, 0.012], plain(GOLD), { made: 'gold' }));
}
// A soft horsehair crest swept to one side over the dome. Keep the
// cross sections upright even as it bends over the top and points back.
function crest(b, color, distant) {
  const A = lin(color), D = lin(0x79042e), L = lin(0xffb256);
  const path = along([[0, 0.608, 0.17], [0.031, 0.784, 0.084], [-0.048, 0.871, -0.132],
    [-0.104, 0.797, -0.365], [-0.058, 0.634, -0.465]]);
  b.join(skin(distant ? 5 : 9, distant ? 6 : 10, (u, v) => {
    const up = unit(add(path(min(1, v + 0.015)), path(max(0, v - 0.015)), -1));
    const side = unit(cross([1, 0, 0], up)), across = cross(up, side);
    const w = (0.041 + 0.066 * sin(v * PI) ** 0.75) * (1 - v ** 7);
    return add(add(path(v), across, w * sin(u * TAU)), side, w * cos(u * TAU));
  }, (p, m, u, v) => {
    const ridge = max(0, cos(u * TAU)), base = mix3(D, A, 0.28 + 0.7 * ridge);
    return [mix3(base, L, 0.5 * ridge ** 4), mix(0.59, 1, soft(0.04, 0.26, v)), 'cloth', 0.14 * ridge];
  }));
}

// A polished dome, a studded leather band, a gold strip over the top and a badge in front.
function helmet(b, { shell, band, gem, badge = 'gem', plume = null, cups = null, crowd, wide = 0.385, distant = false }) {
  const n = distant ? 10 : crowd ? 12 : 18, S = lin(shell), D = mix3(S, lin(0x191333), 0.61);
  const low = 0.375, deep = 0.98, z = -0.01;
  const cap = [[0.99, 0], [0.985, 0.07], [0.9, 0.15], [0.67, 0.225], [0.36, 0.268], [0, 0.283]];
  const rings = cap.map(([r, h]) => [wide * r, low + h]);
  solid(b, inLathe(rings.slice(1), { deep, z, k: 0.95 }));
  solid(b, inLathe([[wide * 1.055, low + 0.003], [wide * 1.05, low + 0.068]], { deep, z, k: 0.95 }));
  b.join(turned(n, distant ? [rings[0], rings[2], rings[3], rings[5]] : rings, (p, m, u, v) => {
    const sky = soft(0.15, 0.93, m[1]), pale = 0.68 + 0.32 * cos(u * 4 * PI) ** 2;
    return [mix3(D, S, (0.23 + 0.77 * sky) * pale), 0.6 + 0.4 * soft(0.1, 0.46, v)];
  }, { made: 'steel', deep, z }));
  const leather = lin(band), edge = mix3(leather, lin(0x916baa), 0.37);
  const brim = distant ? [[1.052, 0.071], [1.06, 0.002]] :
    [[0.98, 0.078], [1.052, 0.068], [1.06, 0.055], [1.06, 0.009], [0.965, -0.006]];
  b.join(turned(n, brim.map(([r, h]) => [wide * r, low + h]),
    (p, m, u, v) => [v === 0.25 || v === 1 ? edge : leather, 1], { made: 'hide', deep, z }));
  // The seam follows every ring of the dome. Roll the raised centre into
  // a saddle for the plume, then taper both ends into the leather.
  b.join(skin(2, 10, (u, v) => {
    const i = round(abs(2 * v - 1) * 5), [r, h] = cap[5 - i], side = v < 0.5 ? 1 : -1;
    const rise = u === 0.5 ? 0.021 : -0.006;
    return [(u * 2 - 1) * (0.042 + 0.012 * r), low + max(0.045, h) + rise * (1 - r ** 3),
      z + side * (wide * r * deep + rise * r)];
  }, (p, m, u) => [lin(u === 0.5 ? 0xffde69 : 0xec911e), 1], { made: 'gold', closed: false, flip: true }));
  b.fine = true;
  const studs = distant ? 0 : crowd ? 6 : 10;
  for (let i = 0; i < studs; i++) {
    const a = (i + 0.5) * TAU / studs;
    b.join(egg(4, 2, [sin(a) * wide * 1.06, low + 0.034, z + cos(a) * wide * 1.04],
      [0.018, 0.018, 0.018], plain(GOLD), { made: 'gold' }));
  }
  const front = wide * 1.04 - 0.003;
  if (badge === 'cat' && !distant) for (const s of [-1, 1]) b.join(lock([s * 0.032, low + 0.095, front], [s * 0.35, 1, 0],
    [0, 0, 1], 0.052, 0.056, { root: GOLD, tip: GOLD, steps: 2, made: 'gold', shut: 1 }));
  jewel(b, [0, low + 0.052, front], 0, 0.075, gem, { sides: distant ? 4 : 8, tall: 1 });
  if (plume) b.join(skin(8, 1, (u, v) => {
    const d = v * (round(u * 8) % 2 ? 0.012 : 0.038);
    return [sin(u * TAU) * d, low + 0.052 + cos(u * TAU) * d, front + 0.04 - 0.006 * v];
  }, plain(0xfff1b1), { made: 'glint', flip: true }));
  b.fine = false;
  if (plume) crest(b, plume, distant);
  // Steel cups for the ears of Daisy's soldiers.
  if (cups) for (const s of [-1, 1]) { const a = -s * cups.tilt, w = cups.wide * 1.16, at = (X, Y, Z) => [s * cups.x + X * cos(a) - Y * sin(a), cups.y + X * sin(a) + Y * cos(a), -0.03 + Z]; b.join(skin(4, 2, (u, v) => { const k = u * TAU + PI / 4, r = w * (1.02 - v * 0.98) * 1.15; return at(sin(k) * r, cups.tall * 1.1 * v, cos(k) * r * 0.62 - 0.05 * v); }, (p, n, u, v) => [n[2] > 0.5 ? mix3(D, S, 0.25) : mix3(D, S, 0.4 + 0.6 * v), 1], { made: 'steel' })); }
}
// Under the helmet, and short enough to stay there: three hairs that will not lie down, and a sticking plaster.
function bareHead(h, dark, light) {
  h.fine = true; for (let i = -1; i <= 1; i++) h.join(lock([i * 0.06, 0.56 - abs(i) * 0.012, -0.02], [i * 0.55, 1, -0.25], [0, 0.2, 1], 0.105 - abs(i) * 0.015, 0.075, { root: dark, tip: light, curl: 0.35, steps: 2 }));
  // Adhesive strips follow the slope of the forehead, right down to the tips.
  for (const s of [-1, 1]) h.join(skin(2, [0, 0.15, 0.5, 0.85, 1], (u, v) => {
    const h = (v - 0.5) * 20, t = (u - 0.5) * (v === 0 || v === 1 ? 4 : 7);
    const { at, out } = spot(45 + (s * h + t) * 1.61, 53 - h + s * t);
    return add(at, out, s > 0 ? 0.01 : 0.005);
  }, (p, n, u, v) => [lin(v === 0 || v === 1 ? 0xe39064 : 0xffd3a1), 1, 'hide'],
  { closed: false, flip: false }));
  h.fine = false;
}

// Turned and moved after it is made.
const turnedTo = (g, rx, ry, rz, x = 0, y = 0, z = 0) => g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1)));
// A plate over the shoulder, tipped outward, with a rolled gold edge: it gives a round little body shoulders. It sits on the arm and moves with it.
function pauldron(b, s, { shell, trim = GOLD, k = 1, out = 0, spike = null, crowd = true, made = 'steel', x = 0.0, y = 0.03 }) {
  // It is open toward his neck, where nobody can look.
  const n = crowd ? 6 : 9, S = lin(shell), D = mix3(S, lin(0x140a26), 0.6), put = g => turnedTo(g, 0, 0, -s * 0.5, s * (out + x), y, 0), round_ = (rows, paint, o) => put(skin(n, rows.length - 1, (u, v) => { const [r, h] = rows[round(v * (rows.length - 1))], a = (s * 90 + mix(-122, 122, u)) * DEG; return [sin(a) * r * k, h * k, cos(a) * r * k]; }, paint, { ...o, closed: false, flip: false }));
  b.fine = true; b.join(round_([[0.128, -0.05], [0.13, -0.02], [0.116, 0.034], [0.074, 0.078], [0.001, 0.094]], (p, m) => [mix3(D, S, soft(-0.15, 0.6, m[1])), 1], { made }));
  b.join(round_([[0.127, -0.066], [0.147, -0.052], [0.133, -0.026]], plain(trim), { made: 'gold' }));
  b.join(put(egg(crowd ? 5 : 8, 3, [0, 0.092 * k, 0], [0.03 * k, 0.022 * k, 0.03 * k], plain(trim), { made: 'gold' }))); b.fine = false;
  if (spike) b.join(put(tube(5, 2, t => [0, (0.07 + 0.16 * t) * k, 0], t => (0.042 * (1 - t) + 0.002) * k, (q, m, u, t) => [mix3(lin(0xb98a55), lin(spike), soft(0, 0.7, t)), mix(0.6, 1, t)], { made: 'hide' })));
}
// The soldiers' spear, held at the middle: a shaft, a gold collar, a blade with a bright ridge and dark edges, and a pennant that says whose side he is on.
function spear(b, s, { out = 0, pennant = 0xe23cff } = {}) {
  const done = loosen(b), x = s * (out + 0.012), z = 0.078, W = lin(0x8a5a30), D = lin(0x4a2a18), E = lin(0x8f8cb4), R = lin(0xf4f2ff), P = lin(pennant), Q = mix3(P, lin(0x2a0636), 0.55), y = -0.25;
  b.join(tube(5, 1, t => [x, y - 0.3 + t * 1.12, z], () => 0.019, (p, n) => [mix3(D, W, 0.4 + 0.6 * soft(-0.4, 0.7, n[0] + n[2])), 1], { made: 'hide' }));
  b.join(turned(6, [[0.019, y + 0.77], [0.042, y + 0.79], [0.038, y + 0.85], [0.022, y + 0.87]], plain(GOLD), { made: 'gold', x, z }));
  b.join(skin(4, [0, 0.3, 1], (u, v) => { const a = u * TAU, w = v < 0.1 ? 0.03 : v < 0.5 ? 0.088 : 0.002; return [x + sin(a) * w, y + 0.85 + v * 0.31, z + cos(a) * w * 0.42]; }, (p, n) => [mix3(E, R, abs(n[2]) > 0.3 ? 0.95 : 0.25), 1], { made: 'steel' }));
  b.join(skin(3, 2, (u, v) => { const t = u, w = 0.085 * (1 - t * 0.95); return [x - s * (0.012 + t * 0.27), y + 0.72 - t * 0.05 + (v - 0.5) * 2 * w, z + 0.03 * sin(t * 5)]; }, (p, n, u, v) => [mix3(P, Q, abs(v - 0.5) * 1.2 * u), 1], { made: 'cloth', closed: false, flip: s > 0 }));
  b.join(skin(3, 2, (u, v) => { const t = u, w = 0.085 * (1 - t * 0.95); return [x - s * (0.012 + t * 0.27), y + 0.72 - t * 0.05 + (v - 0.5) * 2 * w, z - 0.006 + 0.03 * sin(t * 5)]; }, (p, n, u, v) => [mix3(P, Q, 0.3 + abs(v - 0.5) * u), 1], { made: 'cloth', closed: false, flip: s < 0 }));
  done({ kind: 'held', side: s, at: [[x, y, z], [x, y + 1.2, z]] }, () => 0);
}
// Chonk's mantle. A rolled base fills the spaces between swept curls.
// Keep the fur in front of the breastplate and let it fall behind the cape.
function mantle(b) {
  const root = lin(0x7d679f), white = lin(0xfdf3ff);
  b.fine = true;
  const ring = (a, r, y) => [sin(a) * r, y, cos(a) * r * 0.93];
  b.join(skin(16, [0, 0.39, 0.72, 1], (u, v) => {
    const r = 0.268 + 0.17 * v + 0.043 * sin(v * PI);
    return ring(u * TAU, r, 0.61 - v * 0.127);
  }, (p, n, u, v) => [mix3(root, white, 0.18 + 0.57 * v), 0.68 + 0.31 * v], { flip: false }));
  for (let i = 0; i < 15; i++) {
    const a = i * TAU / 15, j = dice(541 + i), end = 0.394 + 0.07 * j + 0.025 * sin(a) ** 2;
    const arc = a + 0.072 * sin(a) + 0.03 * (j - 0.5);
    b.join(skin(5, [0, 0.36, 0.72, 1], (u, v) => {
      const t = u * TAU, w = (0.072 + 0.052 * sin(PI * v)) * (1 - v ** 3);
      const r = 0.29 + 0.23 * v + 0.065 * sin(PI * v) + cos(t) * w * 0.48;
      const y = mix(0.586, end, v) + cos(t) * w * 0.59 + 0.042 * sin(PI * v);
      return ring(mix(a, arc, v) + w * sin(t) / r, r, y);
    }, (p, n, u, v) => {
      const k = 0.5 + 0.5 * cos(u * TAU);
      return [mix3(root, white, (0.29 + 0.71 * v) * (0.31 + 0.69 * k)), 0.72 + 0.28 * v, 'fur', 0, k];
    }));
  }
  b.fine = false;
}

// A raised boss, brass studs, and paw-print heraldry on a round shield.
// Angle the face across Chonk's chest so it reads in his walking pose.
function buckler(b) {
  const f = unit([0.13, -0.42, 0.9]), side = unit(cross([0, 1, 0], f)), up = cross(f, side);
  const mid = [0.25, -0.206, 0.284], wood = lin(0x91421e), rich = lin(0xe8a051), silver = lin(0xc3caef);
  const surface = (x, y, d) => add(add(add(mid, side, x), up, y), f, d);
  const on = (r, a, d) => surface(r * sin(a), r * cos(a), d);
  const ring = [[0, 0.088, 'steel'], [0.073, 0.074, 'steel'], [0.103, 0.059, 'gold'], [0.113, 0.044, 'gold'],
    [0.123, 0.029, 'hide'], [0.249, 0.02, 'hide'], [0.263, 0.05, 'gold'], [0.303, 0.044, 'steel'],
    [0.323, 0.025, 'steel'], [0.314, -0.018, 'steel'], [0.104, -0.038, 'hide']];
  b.join(skin(16, ring.length - 1, (u, v) => {
    const [r, d] = ring[round(v * (ring.length - 1))];
    return on(r, u * TAU, d);
  }, (q, n, u, v) => {
    const row = round(v * (ring.length - 1)), m = ring[row][2];
    if (m === 'steel') return [mix3(lin(0x514572), silver, row < 9 ? 0.9 : 0.18), 1, m];
    if (m === 'gold') return [lin(GOLD), 1, m];
    return [mix3(wood, rich, 0.68 * (round(u * 16) % 2) + 0.21), 0.85, m];
  }, { flip: true }));
  b.fine = true;
  for (let i = 0; i < 8; i++) {
    b.join(egg(5, 2, on(0.281, i / 8 * TAU, 0.051), [0.022, 0.022, 0.022], plain(GOLD), { made: 'gold' }));
  }
  const badge = (x, y, d, w, h, material, color) => {
    b.join(skin(9, [0, 0.82, 1], (u, v) => surface(x + w * v * sin(u * TAU), y + h * v * cos(u * TAU), d + 0.022 * (1 - v * v)),
      (p, m, u, v) => [mix3(lin(color), lin(0xfedfb4), 0.17 * (1 - v)), 1], { made: material, flip: true }));
  };
  badge(0, -0.008, 0.082, 0.076, 0.064, 'gem', 0x8e23ad);
  for (const s of [-1, 1]) {
    badge(s * 0.055, 0.141, 0.038, 0.033, 0.046, 'gold', GOLD);
    badge(s * 0.139, 0.064, 0.038, 0.032, 0.043, 'gold', GOLD);
  }
  b.fine = false;
}

// Two long tails of a scarf that stream out behind a runner, on springs of their own.
function scarf(b, { color, tip, neck = 0.17, long = 0.62, front = 0.12, distant = false }) {
  const K = lin(color), L = lin(tip), D = mix3(K, lin(0x1a0424), 0.55); b.join(turned(9, [[neck * 0.92, 0.035], [neck * 1.22, 0.03], [neck * 1.3, -0.012], [neck * 1.05, -0.04]], (p, n) => [mix3(D, K, soft(-0.6, 0.3, n[1])), 1], { made: 'cloth', z: front }));
  for (const s of [-1, 1]) {
    const done = loosen(b), way = t => [s * (0.05 + 0.1 * t), 0.005 - long * t * (s > 0 ? 1 : 0.8), front - neck * 1.24 - 0.12 * t], wide = t => 0.05 + 0.034 * t;
    b.join(skin(distant ? 4 : 6, distant ? 3 : 5, (u, v) => { const [x, y, z] = way(v), a = u * TAU, w = wide(v) * (v > 0.99 ? 0.55 : 1); return [x + cos(a) * w, y + (v > 0.99 ? 0.05 * abs(cos(a)) : 0), z + sin(a) * 0.016 - 0.012 * sin(v * 7)]; }, (p, n, u, v) => [v > 0.62 && v < 0.85 ? L : mix3(D, K, 0.35 + 0.65 * soft(-0.4, 0.6, -n[2])), 1], { made: 'cloth' }));
    done({ kind: 'scarf', at: [0, 0.36, 0.7, 1].map(way) }, (x, y) => { const t = -y / (long * (s > 0 ? 1 : 0.8)); return t > 0.76 ? 2 : t > 0.42 ? 1 : 0; });
  }
}

const parts = () => Object.fromEntries(Object.keys(PIVOT).map(k => [k, new Builder()]));
// The head without its face: an egg, painted from its dark underside to its moonlit top.
function skull(b, { fur, top, under, crowd, mask = null, chops = null, distant = false }) {
  const F = lin(fur), U = lin(top), D = lin(under), M = mask && lin(mask), W = chops && lin(chops); solid(b, inEgg(HEAD.at, HEAD.r, crowd ? 0.92 : 0.94, 0.3));
  const steps = distant ? 10 : crowd ? (chops ? 16 : 12) : 18;
  b.join(egg(steps, distant ? 6 : crowd ? 8 : 10, HEAD.at, HEAD.r, (p, n) => {
    const c = mix3(mix3(D, F, soft(-0.9, -0.05, n[1])), U, soft(0.25, 1, n[1]) * 0.75);
    const k = M ? soft(0.55, 0.85, n[2]) * soft(-0.25, 0.05, n[1]) * soft(0.6, 0.35, n[1]) : 0;
    const j = W ? soft(0.22, 0.65, n[2]) * soft(-0.05, -0.32, n[1]) * soft(-1, -0.64, n[1]) : 0;
    return [mix3(mix3(c, M || c, k), W || c, j), mix(0.36, 1, soft(-0.95, -0.2, n[1])), 'fur', j * 0.2];
  }, { squash: cheeks }));
}

// ---------- the cast ----------
function bella() {
  const p = parts(), FUR = 0x2f293d, TOP = 0x463d5d, UNDER = 0x16121f, TIP = 0x685c8b, GREY = 0x4b435f, RED = 0xe0173f, h = p.head, f = { root: 0x251f33, tip: TIP, crest: 0.6 };
  torso(p.body, { fur: FUR, belly: 0x726486 });
  collar(p.body, { color: RED, stone: 0xf61742 });
  bib(p.body, GREY, 0x9986b2);
  skull(h, { fur: FUR, top: TOP, under: UNDER });
  nape(h, [
    { count: 9, arc: 82, from: 0.385, to: -0.067, reach: 0.413, roll: 0.026 },
    { count: 7, arc: 68, from: 0.546, to: 0.122, reach: 0.433, roll: 0.051, sweep: 8, fine: true },
  ], { root: 0x291f35, tips: [0x8676ad, 0x6d6194, 0x9582ba], shine: 0.82 });
  fluff(h, [[0.39, 0.462, 0.425, 0.125, 0.19], [0.294, 0.544, 0.315, 0.141, 0.202],
    [0.188, 0.566, 0.181, 0.144, 0.154], [0.09, 0.443, 0.05, 0.118, 0.128]],
    { root: FUR, tip: 0x796899, shine: 0.58 });
  for (const s of [-1, 1]) { ear(h, s, { x: 0.232, y: 0.43, wide: 0.118, tall: 0.27, tilt: 0.34, inner: 0xd9708f, fur: FUR, tip: 0x5b507a, rows: 5 }); eye(h, s, { iris: 0xffa51f, r: 0.112, gap: 0.158 }); brow(h, s, 0x6f6292, { y: 0.394, x: 0.093, long: 0.14, rise: -0.07 }); h.join(lock([s * 0.17, 0.47, 0.06], [s * 0.5, 1, 0.1], [0, 0, 1], 0.09, 0.07, { ...f, steps: 2 })); }
  muzzle(h, { fur: 0x807090 }); crown(h, 0.535, 0xe3173d, { r: 0.205, tall: 0.18 });
  bow(h, [-0.286, 0.544, 0.126], 0xf01f49, 1.05);
  plaster(h);
  for (const [k, s] of [['armL', 1], ['armR', -1]]) limb(p[k], { fur: FUR, paw: GREY, s }); for (const k of ['legL', 'legR']) leg(p[k], { fur: FUR, paw: GREY });
  tail(p.tail, { path: [[-0.02, -0.03, -0.02], [-0.204, -0.04, -0.185], [-0.387, 0.055, -0.209],
    [-0.439, 0.265, -0.153], [-0.287, 0.422, -0.097]], wide: 0.116, fur: FUR, tip: 0x8c80ba, curls: 7, steps: 8, rows: 10, shine: 0.64 });
  cape(p.cape, { color: RED, lining: 0x5a0a1e, wide: 0.49, long: 0.53, deep: 0.039, velvet: 1, stitch: { v: 0.8, rise: 0.024 }, sign: { k: 0.124, side: 10 } }); return p;
}
// Extra Sharp. The cutting edge and the two flats share a tapered outline.
// Cut right through the cheddar so the street shows through on either face.
function sword(b) {
  const done = loosen(b), X = -0.012, H = -0.238;
  const flats = [[-0.048, 0.188], [0.048, 0.188], [0.072, 0.281], [0.096, 0.815], [0.048, 0.977], [-0.05, 0.813], [-0.07, 0.281]];
  const edge = [[-0.085, 0.173], [0.085, 0.173], [0.099, 0.272], [0.133, 0.824], [0.048, 1.047], [-0.087, 0.826], [-0.099, 0.272]];
  const holes = [[0.018, 0.348, 0.036], [-0.018, 0.533, 0.027], [0.047, 0.718, 0.032]];
  const n = 8, sides = flats.length, depth = 0.023;
  const three = (x, y, z) => [X + x, H + y, z];
  const curves = holes.map(([y, z, r]) => Array.from({ length: n }, (_, i) =>
    new T.Vector2(y + r * cos(TAU * i / n), z + r * sin(TAU * i / n))));
  const outline = flats.map(p => new T.Vector2(...p));
  const tris = T.ShapeUtils.triangulateShape(outline, curves), points = outline.concat(...curves);
  for (const side of [-1, 1]) {
    const a = lin(0xec730c), h = lin(0xffdf5f);
    const pos = points.map(p => three(side * depth, p.x, p.y));
    const col = points.map((p, i) => mix3(a, h, soft(-0.086, 0.075, p.x) * (i < sides ? 1 : 0.55)));
    const ix = tris.flatMap(([i, j, k]) => side > 0 ? [i, j, k] : [i, k, j]);
    b.join(shape(pos, points.map(() => [side, 0, 0]), col, points.map(() => lookOf('cheese', 1)), ix));
    b.join(skin(sides, 1, (u, v) => three(v ? 0 : side * depth, ...(v ? edge : flats)[round(u * sides)]),
      (p, m, u, v) => [lin(v ? 0xfff3c2 : 0xffc02b), 1, 'gold', v ? 0.32 : 0.1], { flip: side < 0 }));
  }
  for (const circle of curves) b.join(skin(n, 1, (u, v) => {
    const p = circle[round(u * n)];
    return three((2 * v - 1) * depth, p.x, p.y);
  }, (p, m) => [mix3(lin(0x953e09), lin(0xffcb36), soft(-0.52, 0.77, m[1])), 0.68, 'hide'], { flip: false }));
  // Crescent guard, grip and ruby counterweight.
  b.join(tube(7, [0, 0.07, 0.29, 0.5, 0.71, 0.93, 1],
    t => three(0, (t - 0.5) * 0.375, 0.16 + 0.057 * (2 * t - 1) ** 2),
    t => t === 0 || t === 1 ? 0 : 0.024 + 0.03 * sin(PI * t) ** 4,
    (p, m) => [mix3(lin(0xbc5e09), lin(0xffdf63), soft(-0.6, 0.38, m[2])), 1, 'gold']));
  b.fine = true;
  b.join(tube(6, 1, t => three(0, 0, -0.07 + t * 0.23), () => 0.029, plain(0x924821), { made: 'hide' }));
  b.join(egg(6, 3, three(0, 0, -0.079), [0.044, 0.044, 0.041], plain(0xf0123a), { made: 'gem' }));
  b.fine = false;
  done({ kind: 'held', side: -1, at: [three(0, 0, 0.05), three(0, 0, 1.05)] }, () => 0);
}

function indy() {
  const p = parts(), FUR = 0x2a2537, TOP = 0x413a58, TIP = 0x7a7099, GREY = 0x453e57, TEAL = 0x0fa3a6, h = p.head;
  torso(p.body, { fur: FUR, belly: 0x73678a, wide: 0.94 });
  collar(p.body, { color: TEAL, stone: 0x13e5c4 });
  bib(p.body, GREY, 0x9a8fb5);
  skull(h, { fur: FUR, top: TOP, under: 0x16121f });
  // A thin gold belt with her badge on it, and a tuft on her chest.
  p.body.fine = true; p.body.join(turned(16, [[0.252, 0.262], [0.262, 0.25], [0.263, 0.226], [0.25, 0.214]], plain(0x5b2f1c), { made: 'hide', deep: 0.9 })); p.body.join(egg(10, 3, [0, 0.238, 0.238], [0.042, 0.042, 0.016], plain(GOLD), { made: 'gold' })); p.body.fine = false;
  fluff(h, [[0.309, 0.448, 0.267, 0.11, 0.1], [0.221, 0.499, 0.157, 0.122, 0.085],
    [0.121, 0.43, 0.056, 0.106, 0.052]], { root: FUR, tip: TIP, shine: 0.46, steps: 5 });
  nape(h, [
    { count: 7, arc: 77, from: 0.37, to: 0.012, reach: 0.343, roll: 0.042, sweep: 8, fine: true, cuts: 4 },
    { count: 6, arc: 61, from: 0.516, to: 0.154, reach: 0.396, roll: 0.044, fine: true },
  ], { root: 0x241e33, tips: [0x766693, 0x9180b1, 0x8574a8], shine: 0.83 });
  for (const i of [-1, 0, 1]) h.join(tuft([i * 0.055, 0.545, 0.05], [i * 0.45, 1, -0.1], [i * 0.3, 0.2, -1], 0.17 - abs(i) * 0.05, 0.085, { root: FUR, tip: TIP, steps: 5, rows: 3 }));
  // Her ears are most of her outline: as tall as the rest of her head, rimmed in pale gold, and they bend in the wind.
  for (const s of [-1, 1]) { ear(h, s, { x: 0.25, y: 0.37, wide: 0.2, tall: 0.68, tilt: 0.66, inner: 0xe2685c, edge: 0xffd98c, fur: FUR, tip: 0x71628f, rows: 7, cup: 0.8, flops: 2 }); eye(h, s, { iris: 0xffa51f, r: 0.112, gap: 0.158 }); brow(h, s, 0x8b81a8, { y: 0.396, x: 0.093, long: 0.14, rise: 0.12 }); }
  muzzle(h, { fur: 0x76698a });
  for (const [k, s] of [['armL', 1], ['armR', -1]]) limb(p[k], { fur: FUR, paw: GREY, s, trim: GOLD }); for (const k of ['legL', 'legR']) leg(p[k], { fur: FUR, paw: GREY });
  pauldron(p.armL, 1, { shell: 0x19b9b4, k: 1.06, crowd: false }); pauldron(p.armR, -1, { shell: 0x19b9b4, k: 0.86, crowd: false });
  tail(p.tail, { path: [[0, -0.04, 0], [0.192, -0.074, -0.154], [0.38, 0.025, -0.185],
    [0.446, 0.213, -0.165], [0.399, 0.387, -0.133], [0.259, 0.544, -0.108]],
    wide: 0.079, fur: FUR, tip: 0x9681b8, brush: true, shine: 0.72, rows: 12, steps: 6 });
  cape(p.cape, { color: TEAL, lining: 0x06343d, wide: 0.46, long: 0.53, deep: 0.036, velvet: 0.8, stitch: { v: 0.81, rise: 0.022 }, sign: { k: 0.119, side: -6 } });
  sword(p.armR);
  return p;
}
// A warm glass lamp between two dark brass caps, with four narrow uprights.
function handLamp(b) {
  const done = loosen(b), x = 0.012, y = -0.25, z = 0.395, rim = lin(0x96450d);
  b.join(tube(5, 1, t => [x, y - 0.02 + t * 0.02, -0.036 + t * (z + 0.036)], () => 0.019, plain(0x87431f), { made: 'hide' }));
  const brass = (p, m) => [mix3(rim, lin(GOLD), soft(-0.18, 0.6, m[1])), 1];
  b.fine = true;
  b.join(turned(8, [[0, y + 0.03], [0.028, y + 0.014], [0.081, y - 0.023], [0.084, y - 0.04], [0.06, y - 0.051]],
    brass, { made: 'gold', x, z }));
  b.join(turned(8, [[0.063, y - 0.039], [0.069, y - 0.101], [0.061, y - 0.178]], (p, m, u, v) =>
    [lin(v === 0.5 ? 0xffd273 : 0xff861a), 1, 'lamp', v === 0.5 ? 1 : 0.36], { x, z }));
  for (let i = 0; i < 4; i++) {
    const angle = (i + 0.5) * PI / 2;
    b.join(tube(4, 1, t => [x + sin(angle) * 0.07, y - 0.04 - 0.135 * t, z + cos(angle) * 0.07],
      () => 0.009, plain(0x864617), { made: 'gold' }));
  }
  b.join(turned(8, [[0.059, y - 0.162], [0.08, y - 0.171], [0.071, y - 0.194], [0, y - 0.221]],
    brass, { made: 'gold', x, z }));
  b.fine = false;
  done({ kind: 'held', side: 1, wick: [x, y - 0.101, z], at: [[x, y, 0.08], [x, y - 0.2, z]] }, () => 0);
}

function pom(distant = false) {
  const p = parts(), FUR = 0xf08a28, TOP = 0xffb14a, CREAM = 0xffeec4, TEAL = 0x1787ad, h = p.head;
  if (distant) distantUniform(p, { wide: 1, under: 0x2b2356, tunic: TEAL, fur: FUR, tip: 0xffcf8a, trim: GOLD, plate: { shell: 0x7fd6ee } });
  else {
    tunic(p.body, { color: TEAL, stripe: 0x7fe6ea, belt: 0x2b2356, crowd: true });
    for (const [k, s] of [['armL', 1], ['armR', -1]]) {
      limb(p[k], { fur: FUR, paw: 0xffcf8a, sleeve: TEAL, s, crowd: true, big: 1.08 });
      pauldron(p[k], s, { shell: 0x7fd6ee, k: 1.05 });
    }
    for (const k of ['legL', 'legR']) leg(p[k], { fur: FUR, paw: 0xffcf8a, crowd: true });
  }
  collar(p.body, { color: 0x156480, stone: 0x50e5ff, crowd: true });
  skull(h, { fur: FUR, top: TOP, under: 0xa04a16, mask: 0xbd661d, chops: CREAM, crowd: true, distant });
  const rows = [
    { count: distant ? 7 : 9, arc: 90, from: 0.285, to: -0.123, reach: 0.418, roll: 0.064, cuts: distant ? 2 : 3 },
    { count: 7, arc: 73, from: 0.459, to: 0.046, reach: 0.496, roll: 0.062, fine: true, cuts: 3 },
  ];
  nape(h, distant ? rows.slice(0, 1) : rows, { root: 0xc15714, tips: [0xffcf7a, 0xffebb8, 0xffb648, CREAM], softCoat: true });
  fluff(h, [[0.371, 0.489, 0.378, 0.138, 0.13], [0.276, 0.585, 0.262, 0.15, 0.158],
    [0.176, 0.571, 0.121, 0.149, 0.115], [0.08, 0.473, 0.018, 0.145, 0.104]],
    { root: 0xd5661d, tip: CREAM, steps: distant ? 3 : 5 });
  for (const s of [-1, 1]) { ear(h, s, { x: 0.325, y: 0.42, wide: 0.12, tall: 0.31, tilt: 0.52, inner: 0xffc79a, fur: FUR, tip: 0xffcf85, rows: distant ? 2 : 3, z: 0.02 }); eye(h, s, { iris: 0x35d3dd, r: 0.104, gap: 0.152, y: 0.245, crowd: true, distant }); brow(h, s, 0x7a3a16, { y: 0.341, x: 0.08, long: 0.14, rise: 0.04 }); }
  muzzle(h, { fur: CREAM, crowd: true, wide: 0.159, distant });
  helmet(h, { shell: 0x64c9e8, band: 0x362253, gem: 0x7a3cff, plume: 0xff2836, crowd: true, distant });
  // A great plume of a tail that curls up over his back.
  tail(p.tail, { path: [[0, -0.02, 0], [0.231, -0.032, -0.195], [0.42, 0.122, -0.247],
    [0.401, 0.358, -0.182], [0.213, 0.491, -0.147]], wide: 0.147, fur: 0xf7a548, tip: CREAM, curls: distant ? 3 : 6, steps: distant ? 4 : 6, rows: distant ? 6 : 9 });
  cape(p.cape, { color: 0x44bce6, lining: 0x0f4a60, wide: 0.46, long: 0.49, steps: distant ? 8 : 16, folds: distant ? 3 : 5, velvet: 0.5, stitch: !distant && { v: 0.82, gems: false }, sign: { k: 0.118, side: -11 } });
  handLamp(p.armL);
  return p;
}
const EARS = { x: 0.225, y: 0.42, wide: 0.125, tall: 0.3, tilt: 0.36 };
// In the back rows the belt, shoulder plates and socks are a few pixels
// wide. Paint the folds directly onto a smaller set of rings. Keep the
// silhouette, the eyes, and every joint which carries a prop or loose cloth.
function distantUniform(p, c) {
  const under = lin(c.under), coat = lin(c.tunic), fur = lin(c.fur), tip = lin(c.tip);
  const rows = [[0, 0.175], [0.293, 0.166], [0.26, 0.298], [0.23, 0.439], [0.14, 0.61]];
  p.body.join(turned(7, rows.map(([r, y]) => [r * c.wide, y]), (q, n) =>
    [mix3(under, coat, soft(0.14, 0.39, q[1])), 0.53 + 0.43 * soft(0.17, 0.33, q[1])],
    { made: 'cloth', deep: 0.92 }));
  p.body.fine = true;
  p.body.join(turned(7, [[0.27 * c.wide, 0.322], [0.284 * c.wide, 0.262]], plain(0x2b1440), { made: 'hide', deep: 0.92 }));
  p.body.join(turned(7, [[0.299 * c.wide, 0.19], [0.305 * c.wide, 0.163]], plain(c.trim), { made: 'gold', deep: 0.92 }));
  p.body.fine = false;
  for (const s of [-1, 1]) {
    const arm = s < 0 ? p.armR : p.armL, foot = s < 0 ? p.legR : p.legL;
    arm.join(turned(5, [[0, 0.054], [0.1, -0.044], [0.085, -0.144], [0.112, -0.239], [0, -0.298]],
      q => [q[1] > -0.1 ? coat : q[1] < -0.22 ? tip : fur, 0.84], { x: s * 0.016, z: 0.036 }));
    if (c.plate) {
      const metal = lin(c.plate.shell);
      arm.fine = true;
      arm.join(turned(6, [[0, 0.123], [0.112, 0.069], [0.144, -0.029]],
        (q, n) => [mix3(under, metal, soft(-0.36, 0.52, n[1])), 1], { made: 'steel' }));
      arm.fine = false;
    }
    foot.join(turned(5, [[0.092, 0.058], [0.085, -0.072], [0.124, -0.143], [0.081, -0.195], [0, -0.19]],
      q => [q[1] > -0.1 ? fur : tip, 0.73], { z: 0.026, deep: 1.15 }));
  }
}

// Daisy's soldiers: pale grey cats in purple, so they stand out against dark stone, with eyes that burn a little.
// Their purple leans to red, because the night's grade turns violet into blue.
function cat(o = {}, distant = false) {
  const c = { fur: 0xb4a8d0, top: 0xcbc0e4, under: 0x43345f, dark: 0x4c3872, tip: 0xdcd2ef, iris: 0xffc23c, wide: 1, tunic: 0x9c1fb2, cape: 0x8f1aa6, lining: 0x300a3c, ears: EARS, cheeks: 0.2, trim: GOLD, ...o }, p = parts(), h = p.head, w = c.wide, big = w > 1.2, crowd = true;        // big: seen twice as large as the others, and never more than four, so he is made as round as a hero
  skull(h, { fur: c.fur, top: c.top, under: c.under, crowd, distant });
  tabby(h, c, distant);
  if (distant) distantUniform(p, c);
  else {
    tunic(p.body, { color: c.tunic, belt: 0x2b1440, wide: w, crowd: !big, sign: big ? null : catSign, trim: c.trim });
    const out = w > 1 ? (w - 1) * 0.33 : 0;
    for (const [k, s] of [['armL', 1], ['armR', -1]]) {
      limb(p[k], { fur: c.fur, paw: c.tip, sleeve: c.tunic, s, crowd: !big, out, big: w > 1 ? 1.3 : 1.05, bands: c.dark });
      if (c.plate) pauldron(p[k], s, { ...c.plate, out: out * 0.75, trim: c.trim, crowd: !big });
    }
    for (const k of ['legL', 'legR']) leg(p[k], { fur: c.fur, paw: c.tip, crowd });
  }
  for (const s of [-1, 1]) {
    ear(h, s, { ...c.ears, inner: 0xf09abb, fur: c.fur, tip: c.tip, rows: (c.ears.flops ? 4 : 3) - Number(distant) });
    eye(h, s, { iris: c.iris, r: 0.108, gap: 0.15, crowd: !big, squint: c.kind ? 0 : 0.5, distant });
    if (!c.kind) brow(h, s, 0x3a2452, { y: 0.331, x: 0.06, long: 0.17, wide: 0.058, rise: 0.46 });
  }
  muzzle(h, { fur: 0xfbf4ff, nose: 0xf0789f, wide: 0.157, crowd, distant });
  tail(p.tail, { path: [[0, -0.02, 0], [0.19 * w, -0.05, -0.15], [0.37 * w, 0.08, -0.17], [0.36 * w, 0.31, -0.11], [0.45 * w, 0.52, -0.08]], wide: big ? 0.09 : 0.066, fur: c.fur, tip: c.dark, bands: c.dark, steps: distant ? 4 : big ? 7 : 5, rows: distant ? 6 : 9 });
  cape(p.cape, { color: c.cape, lining: c.lining, wide: 0.43 * w, neck: 0.165 * w, long: 0.48, steps: distant ? 6 : 14, folds: distant ? 3 : 4, open: 92, hem: c.trim, ...c.cut }); c.extra?.(p); return p;
}
const grunt = (distant = false) => cat({ plate: { shell: 0xb7b3d4, k: 1.04 }, extra: p => {
  if (!distant) bareHead(p.head, 0x6a5490, 0xb9a9d6);
  helmet(p.hat, { shell: 0xc4c0de, band: 0x351652, gem: 0xb04cff, badge: 'cat', cups: EARS, crowd: true, distant });
  spear(p.armR, -1);
} }, distant);
// Zoomies are lean and long-eared, in goggles and a racing scarf, with a cape cut away to a swallow's tail.
const zoomie = (distant = false) => cat({ fur: 0xbfaddb, top: 0xd8caef, dark: 0x7a38c4, tip: 0xe6daf6, iris: 0x8dff70, wide: 0.82, tunic: 0xcf2fc8, cape: 0x7a1ab0, cheeks: 0.24, ears: { x: 0.205, y: 0.42, wide: 0.12, tall: 0.56, tilt: 0.4, flops: 2 }, cut: { long: 0.42, split: 0.55, wide: 0.33 }, extra: p => {
  if (!distant) bareHead(p.head, 0x9a63d6, 0xd9b8ff);
  const b = p.hat;
  b.join(turned(12, [[0.36, 0.365], [0.383, 0.38], [0.37, 0.446], [0.335, 0.468]],
    (p, m, u, v) => [lin(v > 0.85 ? 0x9761c6 : 0x492159), 1], { made: 'hide', deep: 0.94 }));
  b.join(tube(6, 1, t => [(t - 0.5) * 0.105, 0.434, 0.378], () => 0.021, plain(GOLD), { made: 'gold' }));
  for (const s of [-1, 1]) jewel(b, [s * 0.138, 0.441, 0.335], s * 0.39, 0.123, 0x1dc483, { sides: distant ? 6 : 12, tall: 0.98 });
  if (!distant) for (const s of [-1, 1]) p.head.join(tuft([s * 0.05, 0.53, -0.1], [s * 0.35, 0.75, -1], [0, 1, 0], 0.24, 0.12, { root: 0x7a3cc0, tip: 0xe9c8ff, steps: 5, rows: 3 }));
  scarf(p.cape, { color: 0xff4fb0, tip: 0xffe9f6, neck: 0.15, long: 0.74, distant });
} }, distant);
// Big Chonk: twice the cat, in a mantle of white fur, with great horns on his helmet, spiked shoulders, small ears that fit under it all, and a round wooden shield on his arm.
const chonk = () => cat({ fur: 0x9d8ebd, top: 0xb9abd3, under: 0x3a2b54, dark: 0x40295f, tip: 0xd6caea, wide: 1.72, tunic: 0x9420a0, cape: 0x801892, cheeks: 0.23, plate: { shell: 0xa9a5c6, k: 1.22, spike: 0xfff3d2, x: -0.005, y: 0.002 }, ears: { x: 0.205, y: 0.42, wide: 0.085, tall: 0.165, tilt: 0.2 }, extra: p => {
  bareHead(p.head, 0x574377, 0x9a86bd); helmet(p.hat, { shell: 0xa9a5c6, band: 0x2a1040, gem: 0xb04cff, badge: 'cat', crowd: true });
  for (const s of [-1, 1]) {
    p.hat.join(tube(8, 7, along([[s * 0.32, 0.47, 0], [s * 0.5, 0.49, 0.03], [s * 0.67, 0.62, 0.08], [s * 0.69, 0.84, 0.14], [s * 0.6, 0.98, 0.19]]), t => 0.09 * (1 - t) ** 0.85 + 0.004, (q, n, u, t) => [mix3(lin(round(t * 7) % 2 && t < 0.6 ? 0x8a5f36 : 0xb98a55), lin(0xfff3d2), soft(0.1, 0.75, t)), mix(0.6, 1, t)], { made: 'hide' }));
    p.hat.fine = true; p.hat.join(tube(8, 1, t => [s * (0.345 + t * 0.045), 0.473 + t * 0.004, 0.002], () => 0.1, plain(GOLD), { made: 'gold' })); p.hat.fine = false;
    p.head.join(tuft([s * 0.062, 0.105, 0.33], [s * 0.1, 1, 0.25], [0, 0, -1], 0.075, 0.036, { root: 0xfff8e6, tip: 0xffffff, steps: 4, rows: 2, made: 'hide' }));          // two teeth that do not fit in his mouth
  }
  mantle(p.body);
  p.body.fine = true;
  jewel(p.body, [0, 0.287, 0.441], 0, 0.098, 0xba42da, { tall: 0.89 });
  p.body.fine = false;
  buckler(p.armL);
} });
const daisy = () => cat({ kind: true, fur: 0xf4eefc, top: 0xffffff, under: 0xa79ac0, dark: 0xe2d6f2, tip: 0xffffff, iris: 0x4fd07a, extra: p => { bareHead(p.head, 0xe2d6f2, 0xffffff); crown(p.head, 0.545, 0xa63cff, { points: 6 }); } });

// rim: the colour of the ink line with ?ink=1.
export const FACTORIES = {
  bella: { glb: 'chr_bella.glb', cap: 1, rim: 0x6f7af4, make: bella }, indy: { glb: 'chr_indy.glb', cap: 1, rim: 0x6f9bff, make: indy }, pom: { glb: 'chr_pom_guard.glb', cap: 4, rim: 0x2a1530, make: pom },
  grunt: { glb: 'cat_grunt.glb', cap: 48, rim: 0x1d0f33, make: grunt }, zoomie: { glb: 'cat_zoomie.glb', cap: 12, rim: 0x1d0f33, make: zoomie }, chonk: { glb: 'cat_chonk.glb', cap: 4, rim: 0x1d0f33, make: chonk },
  // Queen Daisy is only a portrait in this slice. Her stand-in is ready for when she takes the field.
  daisy: { glb: 'chr_daisy.glb', cap: 1, rim: 0x2a1530, make: daisy },
  // Sir Tommy stands still in the clock tower, so he is one fixed piece.
  tommy: { glb: 'chr_tommy.glb', cap: 1, still: true, make: () => {
    const b = new Builder();
    b.add(G.drum, 0x6fae2f, 0, 0.6, 0, 0.36, 0.9, 0.3); b.add(G.ball, 0xf0b48c, 0, 1.4, 0, 0.34); b.add(G.ball, 0xf1eef4, 0.06, 1.55, 0, 0.36, 0.28, 0.36);
    b.add(G.cone, 0x11808c, 0.2, 0.6, 0, 0.45, 1.1, 0.4); b.add(G.box, GOLD, -0.33, 0.7, 0, 0.06, 0.18, 0.2);
    for (const s of [-1, 1]) b.add(G.small, 0x1b2440, -0.31, 1.42, s * 0.13, 0.05);
    return { body: b };
  } },
};

// A part as plain triangles. If anything on it hangs loose, userData.loose says how: { of: the link of every corner, 0 for the part itself, joints: how many it needs, chains }.
function finish(b) {
  unbury(b); const g = b.build(); if (!b.loose) return g; const of = new Uint8Array(g.attributes.position.count); let i = 0;
  for (const h of [b.main, b.extra]) for (const c of h.idx) of[i++] = h.link?.[c] || 0; g.userData.loose = { of, ...b.loose }; return g;
}
// Returns { part name: BufferGeometry } for one character. A finished model's parts take the place of the stand-in's.
export function createCharacter(name, distant = false) {
  const f = FACTORIES[name], ready = PARTS[f.glb]; if (ready) return ready;
  return Object.fromEntries(Object.entries(f.make(distant)).filter(([, b]) => !b.empty).map(([k, b]) => [k, finish(b)]));
}
