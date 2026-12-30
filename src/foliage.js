// Leaves: bushes, flowers, ivy, little trees. Every leaf is two real triangles, folded along its rib, so nothing here is see-through and nothing needs sorting.
// A bush is lit as the round thing it is, and each leaf only leans away from that a little. The breeze is in mat-town.js.
//
// The shapes work on any Kit: town.js grows ivy and window boxes on its houses with them, so those fade with their house. What stands free is one mesh of its own.
//   react(e)       every event of the night, right after view.js has reacted    frame(dt, sim)  once a frame, before anything is drawn. sim is null outside a night
//   quality(step)  a step from tiers.js: change counts and uniforms only        newNight()      a clean street
//   restore()      the graphics chip is back: redraw what only it held          bytes()         what this takes on the graphics chip
import * as T from 'three';
import { Builder } from './geom.js';
import { Fixed } from './batch.js';
import { town } from './mat-town.js';
import { Kit, trim, inSight } from './kit.js';

const { PI, sin, cos, min, max, hypot, sqrt } = Math, GOLDEN = PI * (3 - sqrt(5)), mix = (a, b, k) => a + (b - a) * k;
const unit = (x, y, z) => { const l = hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], tone = hex => { const c = new T.Color(hex); return [c.r, c.g, c.b]; };

// Leaf colours from the shade inside a bush to the tips on top.
const GREENS = {
  box: [0x0f3a34, 0x23694a, 0x6fae4c], teal: [0x0c3442, 0x1f6f6e, 0x5fb79a], moss: [0x1d3a24, 0x4a7436, 0xa6b84a], plum: [0x2a1540, 0x65347a, 0xb56fb0], sage: [0x22403c, 0x5b8472, 0xa9c4a0], ivy: [0x0f3630, 0x276048, 0x5f9c50],
};
const RAMP = Object.fromEntries(Object.entries(GREENS).map(([k, l]) => [k, l.map(tone)]));
const shade = (ramp, f, k = 1) => { const l = RAMP[ramp], a = f < 0.5 ? l[0] : l[1], b = f < 0.5 ? l[1] : l[2], t = min(1, max(0, f < 0.5 ? f * 2 : f * 2 - 1)); return [0, 1, 2].map(i => mix(a[i], b[i], t) * k); };

// One leaf. p: where it grows from, d: which way it points, n: which way the light should think it faces, l and w: length and width.
// c: its colour. sway: how far the wind moves its foot; the tip goes further.
function leaf(k, p, d, n, l, w, c, sway, open = 1) {
  const s = cross(d, n), sl = hypot(...s) || 1, half = w / 2 / sl, at = (f, e, up, nn, q, m) => { k.c.setRGB(c[0] * q, c[1] * q, c[2] * q); k.smooth = min(255, Math.round(m * 255)); return k.v(p[0] + d[0] * l * f + s[0] * e * half + n[0] * up, p[1] + d[1] * l * f + s[1] * e * half + n[1] * up, p[2] + d[2] * l * f + s[2] * e * half + n[2] * up, ...nn, 1, open); };
  const lean = e => unit(n[0] + s[0] / sl * e, n[1] + s[1] / sl * e, n[2] + s[2] / sl * e), foot = at(0, 0, 0, n, 0.55, sway), tip = at(1, 0, -0.02, unit(n[0] + d[0] * 0.45, n[1] + d[1] * 0.45, n[2] + d[2] * 0.45), 1.3, min(1, sway + 0.35)), a = at(0.42, -1, 0.03, lean(-0.55), 0.92, sway + 0.15), b = at(0.42, 1, 0.03, lean(0.55), 1.12, sway + 0.15);
  k.t(foot, a, tip); k.t(foot, tip, b);
}
// One blossom: petals round a bright middle.
function bloom(k, p, n, r, c, heart, sway, petals = 5) {
  const u = unit(...cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(n, u), l = []; k.smooth = Math.round(min(1, sway) * 255); k.c.setRGB(...heart); const mid = k.v(p[0] - n[0] * r * 0.1, p[1] - n[1] * r * 0.1, p[2] - n[2] * r * 0.1, ...n);
  const at = (a, f, up, q) => { const s = sin(a) * r * f, e = cos(a) * r * f; k.c.setRGB(c[0] * q, c[1] * q, c[2] * q); return k.v(p[0] + u[0] * e + v[0] * s + n[0] * r * up, p[1] + u[1] * e + v[1] * s + n[1] * r * up, p[2] + u[2] * e + v[2] * s + n[2] * r * up, ...n); };
  if (petals < 5) { for (let i = 0; i < petals; i++) l.push(at(i / petals * PI * 2 + p[0] * 9, 1, 0.3, i % 2 ? 0.86 : 1.08)); for (let i = 0; i < petals; i++) k.t(mid, l[i], l[(i + 1) % petals]); return; }
  // Each petal is a kite: narrow at the heart, widest two thirds of the way out.
  for (let i = 0; i < petals; i++) { const a = i / petals * PI * 2 + p[0] * 9, w = PI / petals * 0.86, x = at(a - w, 0.72, 0.16, 0.94), y = at(a, 1.12, 0.3, 1.1), z = at(a + w, 0.72, 0.16, 0.86); k.t(mid, x, y); k.t(mid, y, z); }
}
const HEART = tone(0xffd257), core = (k, c) => { k.of('hedge'); k.c.setRGB(...c); };

// A round bush at (x, y, z), r wide and h times as high. ramp: its greens. flowers: how many, in which colours. head: big round flower heads instead of single blossoms.
export function bush(k, x, y, z, r, { h = 0.86, ramp = 'box', flowers = 9, colors = [0xfff1f6, 0xffc53d], head = 0, size = 1, full = 1 } = {}) {
  k.of('leaf'); const n = Math.round((126 + 206 * r * r) * full / size ** 1.6), C = colors.map(tone);
  // The dark heart of it. This is what throws the shadow; the leaves are too thin to.
  core(k, shade(ramp, 0.42)); k.turn(x, y, z, [[r * 0.62, -r * 0.1], [r * 0.86, r * h * 0.3], [r * 0.7, r * h * 0.68], [r * 0.36, r * h * 0.87], [0, r * h * 0.92]], 9, { open: 0.8, foot: 0.3, hard: 0.1, low: 0.5, high: 1.1 });
  k.of('leaf').fine(() => {
    for (let i = 0; i < n; i++) {
      // Leaves hang over each other like shingles: each points out and down its side of the bush, and those on the crown stand up a little.
      const f = (i + 0.5) / n, up = 1 - f * 1.14, ring = sqrt(max(0, 1 - up * up)), a = i * GOLDEN + k.r(-0.2, 0.2), lump = 1 + 0.08 * sin(a * 3 + x * 2) + 0.06 * sin(up * 7 + a * 2), N = unit(cos(a) * ring, up / h, sin(a) * ring), rr = r * lump * k.r(0.86, 0.97), fall = [N[0] * N[1], N[1] * N[1] - 1, N[2] * N[1]], turn = k.r(-0.75, 0.75), S = cross(N, fall); if (N[2] < -0.3 && up < 0.8) continue;      // the camera always looks north, so nobody ever sees the back of a bush
      const out = 0.42 + 0.3 * k.r() + 0.25 * max(0, up), D = unit(fall[0] * 0.8 + S[0] * turn + N[0] * out, fall[1] * 0.8 + S[1] * turn + N[1] * out, fall[2] * 0.8 + S[2] * turn + N[2] * out), l = r * 0.07 + k.r(0.16, 0.24) * size, lit = 0.24 + 0.6 * max(0, up) + k.r(-0.12, 0.2);
      leaf(k, [x + cos(a) * ring * rr, y + max(-0.02, up * rr * h), z + sin(a) * ring * rr], D, N, l, l * k.r(0.58, 0.72), shade(ramp, lit, k.r(0.9, 1.12)), 0.16 + 0.36 * max(0, up), 0.5 + 0.5 * max(0, min(1, up * 1.3 + 0.35)));
    }
    for (let i = 0; i < flowers; i++) {
      const up = 0.94 - (i + 0.4) / flowers * 0.72, ring = sqrt(1 - up * up), a = i * GOLDEN * 1.7 + 0.6 + x, N = unit(cos(a) * ring, up / h, sin(a) * ring), p = [x + N[0] * r * 1.03, y + up * r * h * 1.05, z + N[2] * r * 1.03], c = C[i % C.length];
      if (head) for (let j = 0; j < 8; j++) { const e = j / 7 * 1.25, b = j * GOLDEN, U = unit(N[0] + cos(b) * e, N[1] + 0.25 + sin(b) * e * 0.7, N[2] + sin(b) * e); bloom(k, [p[0] + U[0] * head, p[1] + U[1] * head * 0.85, p[2] + U[2] * head], U, head * 0.62, c.map(v => v * k.r(0.72, 1.1)), c.map(v => min(1, v * 1.5)), 0.5, 4); } else bloom(k, p, N, k.r(0.075, 0.11) * size, c, HEART, 0.5);
    }
  });
}
// Lavender, or long grass without its flowers: stalks that fan out from one root.
export function spray(k, x, y, z, r, h, { n = 26, ramp = 'sage', tip = 0x9a6bff, blades = 0 } = {}) {
  k.of('leaf'); k.fine(() => { const c = tip === null ? null : tone(tip); for (let i = 0; i < n + blades; i++) {
    const a = i * GOLDEN, f = sqrt((i % n + 0.5) / n), D = unit(cos(a) * f * 0.62, 1, sin(a) * f * 0.62), l = h * k.r(0.75, 1.1) * (1.05 - f * 0.25), N = unit(cos(a) * 0.8, 0.75, sin(a) * 0.8), p = [x + cos(a) * f * r * 0.4, y, z + sin(a) * f * r * 0.4]; leaf(k, p, D, N, l, 0.075, shade(ramp, k.r(0.35, 0.95)), 0.25, 0.8);
    if (c && i < n) for (const q of [0.7, 0.94]) leaf(k, [p[0] + D[0] * l * q, p[1] + D[1] * l * q, p[2] + D[2] * l * q], D, N, 0.2, 0.1, c.map(v => v * k.r(0.7, 1.15)), 0.7);
  } });
}
// Ivy on a wall, in the wall's own frame: x along it, y up, z out. It covers w by h from the corner (x, y), thick at the foot and ragged at the top.
export function ivy(k, x, y, w, h, n, { ramp = 'ivy', z = 0.05, down = false, blossoms = 0, color = 0xd9a7ff } = {}) {
  k.of('leaf'); k.fine(() => {
    const reach = u => h * (0.42 + 0.34 * sin(u * 9 + x * 3) ** 2 + 0.24 * sin(u * 23 + x) ** 2);
    for (let i = 0; i < n; i++) { const u = (i * 0.618034) % 1, f = k.r() ** 1.25 * reach(u), yy = down ? y + h - f : y + f, N = unit(k.r(-0.35, 0.35), 0.35, 1), D = unit(k.r(-0.8, 0.8), -k.r(0.35, 1), 0.28), l = k.r(0.17, 0.27); leaf(k, [x + u * w + k.r(-0.05, 0.05), yy + l * 0.4, z + k.r(0, 0.05)], D, N, l, l * 0.78, shade(ramp, 0.3 + k.r(0, 0.6), k.r(0.85, 1.1)), 0.12, 0.75); }
    const c = tone(color); for (let i = 0; i < blossoms; i++) { const u = (i * 0.618 + 0.21) % 1, f = k.r(0.1, 0.85) * reach(u); bloom(k, [x + u * w, down ? y + h - f : y + f, z + 0.11], unit(k.r(-0.3, 0.3), 0.3, 1), k.r(0.07, 0.1), c, HEART, 0.3); }
  });
}
// What grows in a flower box w wide, whose soil is at (x, y, z): leaves that spill over the front, and flowers.
export function planting(k, x, y, z, w, { ramp = 'box', colors = [0xff8fb4, 0xfff1f6] } = {}) {
  k.of('leaf'); const C = colors.map(tone), n = Math.round(w * 24); k.fine(() => {
    for (let i = 0; i < n; i++) { const u = (i * 0.618034) % 1 - 0.5, spill = i % 3 === 0, N = unit(k.r(-0.3, 0.3), 0.8, 0.7), D = spill ? unit(k.r(-0.4, 0.4), -0.7, 0.75) : unit(k.r(-0.7, 0.7), 0.8, k.r(-0.1, 0.8)), l = k.r(0.16, 0.25); leaf(k, [x + u * w, y + 0.03, z + (spill ? 0.1 : k.r(-0.06, 0.08))], D, N, l, l * 0.6, shade(ramp, 0.35 + k.r(0, 0.6)), 0.2); }
    for (let i = 0; i < w * 9; i++) { const u = (i * 0.618 + 0.3) % 1 - 0.5; bloom(k, [x + u * w, y + k.r(0.12, 0.24), z + k.r(0, 0.14)], unit(k.r(-0.3, 0.3), 0.7, 0.8), k.r(0.055, 0.08), C[i % C.length], HEART, 0.6); }
  });
}
// A small round-headed tree in a pot or a bed: a twisted trunk, and three clouds of leaves.
export function tree(k, x, y, z, h, r, o = {}) {
  k.of('post', 0x4b2f33).pipe([[x, y - 0.05, z], [x + 0.05, y + h * 0.22, z + 0.03], [x - 0.05, y + h * 0.42, z], [x + 0.02, y + h * 0.62, z - 0.03]], [0.13, 0.085, 0.075, 0.05], 6, { open: 0.7 }); k.pipe([[x - 0.03, y + h * 0.4, z], [x - r * 0.4, y + h * 0.6, z + 0.1]], [0.05, 0.03], 4); k.pipe([[x, y + h * 0.42, z], [x + r * 0.45, y + h * 0.62, z]], [0.05, 0.03], 4);
  bush(k, x, y + h * 0.66, z, r, { h: 0.8, flowers: 0, full: 0.85, ...o }); bush(k, x - r * 0.62, y + h * 0.52, z + r * 0.25, r * 0.66, { h: 0.8, flowers: 0, full: 0.8, ...o }); bush(k, x + r * 0.66, y + h * 0.55, z + r * 0.1, r * 0.62, { h: 0.8, flowers: 0, full: 0.8, ...o });
}
// A fir under snow, out beyond the walls.
export function fir(k, x, z, h, w) {
  k.of('leaf'); k.smooth = 0; const a0 = x; for (let i = 0; i < 4; i++) { const f = i / 4, y = h * (0.12 + f * 0.72), r = w * (1 - f * 0.78), n = 7, top = h * (0.12 + f * 0.72) + h * 0.34, snow = 0.04 + f * 0.26, c = shade('teal', 0.3 + 0.16 * f), s = tone(0xb9c6ea);
    const tip = (() => { k.c.setRGB(...c.map((v, j) => mix(v, s[j], snow))); return k.v(x, top, z, 0, 1, 0); })(); let last = null, first = null;
    for (let j = 0; j <= n; j++) { const a = a0 + j / n * PI * 2 + i, out = j === n ? first : [1, 0.8].map((q, e) => { const b = a + e * PI / n, N = unit(sin(b), 0.6, cos(b)); k.c.setRGB(...c.map((v, m) => mix(v * (e ? 0.6 : 1), s[m], e ? 0 : snow * 0.8))); return k.v(x + sin(b) * r * q, y - (e ? -0.06 : 0.12) * r, z + cos(b) * r * q, ...N, 1, 0.7); }); if (last) { k.t(tip, last[0], last[1]); k.t(tip, last[1], out[0]); } first ||= out; last = out; } }
}

// A pine the wind has bent: a crooked trunk, a few arms, and its needles in ragged clouds. lean: how many metres its head hangs over. It is nearly black, to stand against mist.
export function gnarl(k, x, z, h, lean) {
  const bend = k.r(0, 6), at = f => [x + lean * f ** 1.7 + sin(f * 6.5 + bend) * h * 0.03, h * f - 0.15, z + cos(f * 5 + bend) * h * 0.025], bark = () => k.of('post', 0x171226), clouds = [[at(1), h * 0.16], [at(0.9), h * 0.19]]; bark().pipe([0, 0.12, 0.3, 0.48, 0.66, 0.84, 1].map(at), [0.056, 0.036, 0.03, 0.026, 0.02, 0.013, 0.004].map(r => r * h), 5, { open: 0.6 });
  for (let i = 0; i < 5; i++) { const f = 0.42 + i * 0.12, p = at(f), l = h * (0.36 - f * 0.22) * k.r(0.75, 1.3) * (i % 2 ? 1 : -1), e = [p[0] + l, p[1] + h * k.r(-0.01, 0.07), p[2] + k.r(-0.4, 0.4) * l], mid = [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2 - h * 0.025, (p[2] + e[2]) / 2]; bark().pipe([p, mid, e], [0.015 * h, 0.011 * h, 0.003 * h], 3); if (i) clouds.push([e, Math.abs(l) * k.r(0.6, 0.78)]); if (Kit.rich) clouds.push([mid, Math.abs(l) * k.r(0.5, 0.62)]); }
  k.of('leaf'); k.smooth = 0; const paint = (a, q) => { k.c.setRGB(...shade('teal', a, q)); };
  for (const [[cx, cy, cz], r] of clouds) {
    // Two skirts of needles, the upper one smaller, each with a ragged hem.
    for (const [lift, wide] of [[0, 1], [0.3, 0.62]]) {
      const n = lift ? 5 : 7, y = cy + r * lift; paint(0.3, 0.3); const tip = k.v(cx, y + r * 0.5, cz, 0, 1, 0); let last = null, first = null, turn = k.r(0, 6);
      for (let j = 0; j <= n * 2; j++) { const a = turn + j * PI / n, q = r * wide * (j % 2 ? 0.72 : k.r(0.92, 1.12)); let now = first; if (j < n * 2) { paint(j % 2 ? 0.04 : 0.16, 0.28); now = k.v(cx + sin(a) * q, y - r * (j % 2 ? 0.04 : 0.26), cz + cos(a) * q, ...unit(sin(a), 0.5, cos(a)), 1, 0.7); } if (last !== null) k.t(tip, last, now); first ??= now; last = now; }
    }
  }
}

// The free-standing plants: [what, x, height of the soil, z, size, options]. They all stand where nobody walks.
const WHITE = [0xfff1f6, 0xffc53d], ROSE = [0xff8fb4, 0xffd0dc], BLUE = [0x8fa4ff, 0xc3b0ff];
const WILD = { size: 1.55, full: 0.62, flowers: 5 };
const GARDEN = [
  // west of Main Street, beside the stall
  ['bush', -4.55, 0.74, 9.35, 0.86, { colors: WHITE, flowers: 11 }], ['bush', -5.85, 0.74, 8.3, 0.7, { ramp: 'teal', head: 0.17, flowers: 6, colors: BLUE }], ['bush', -4.3, 0.74, 8.05, 0.52, { ramp: 'moss', flowers: 5, colors: ROSE }], ['bush', -5.9, 0.74, 10.35, 0.5, { ramp: 'moss', flowers: 6, colors: WHITE }], ['spray', -4.35, 0.74, 10.65, 0.62, 0.62], ['spray', -6.4, 0.74, 9.35, 0.5, 0.55], ['spray', -5.1, 0.74, 10.75, 0.5, 0.5], ['bush', -8.9, 0.74, 7.85, 0.42, { ramp: 'teal', flowers: 4, colors: ROSE }],
  // east of it
  ['bush', 4.75, 0.74, 9.15, 0.92, { colors: WHITE, flowers: 12 }], ['bush', 5.75, 0.74, 8.1, 0.66, { ramp: 'teal', head: 0.17, flowers: 6, colors: [0xff9cc4, 0xffc7dd] }], ['bush', 4.15, 0.74, 7.95, 0.48, { ramp: 'moss', flowers: 5, colors: BLUE }], ['bush', 5.75, 0.74, 10.25, 0.56, { ramp: 'moss', flowers: 6, colors: ROSE }], ['spray', 4.2, 0.74, 10.65, 0.62, 0.62], ['spray', 5.05, 0.74, 10.75, 0.5, 0.5],
  // either side of the way into the court
  ['bush', -5.55, 0.74, -7.3, 0.56, { flowers: 7, colors: ROSE }], ['bush', -4.35, 0.74, -7.35, 0.5, { ramp: 'teal', head: 0.15, flowers: 5, colors: BLUE }], ['spray', -3.72, 0.74, -7.2, 0.45, 0.5], ['bush', 4.4, 0.74, -7.35, 0.54, { ramp: 'moss', flowers: 7, colors: WHITE }], ['bush', 5.75, 0.74, -7.3, 0.56, { ramp: 'teal', head: 0.15, flowers: 5, colors: [0xff9cc4, 0xffc7dd] }], ['spray', 3.72, 0.74, -7.2, 0.45, 0.5], ['spray', 6.5, 0.74, -7.2, 0.45, 0.45],
  // the bed at the head of the alley, round a little tree
  ['tree', -8.55, 0.84, -6.5, 2.7, 0.92, { ramp: 'plum', flowers: 7, colors: [0xffd0ee, 0xffa9d8] }], ['bush', -9.4, 0.84, -5.35, 0.5, { flowers: 5, colors: WHITE }], ['bush', -7.4, 0.84, -5.5, 0.52, { ramp: 'moss', flowers: 6, colors: ROSE }], ['bush', -9.4, 0.84, -7.35, 0.42, { ramp: 'teal', flowers: 4, colors: BLUE }], ['spray', -7.35, 0.84, -7.35, 0.5, 0.5], ['spray', -8.4, 0.84, -7.5, 0.4, 0.42],
  // the long terrace over the cellar
  ['bush', 7.75, 0.74, 5.55, 0.48, { ramp: 'moss', flowers: 6, colors: WHITE }], ['bush', 10.6, 0.74, 5.65, 0.44, { flowers: 5, colors: ROSE }], ['bush', 13.6, 0.74, 5.6, 0.5, { ramp: 'teal', flowers: 5, colors: BLUE }], ['bush', 16.6, 0.74, 5.5, 0.5, { flowers: 5, colors: WHITE }],
  // outside the south wall, where a phone held upright sees a good way past it
  ['bush', -13.4, -0.05, 23.5, 0.95, { ...WILD, colors: WHITE }], ['bush', -11.7, -0.05, 24.3, 0.7, { ...WILD, ramp: 'moss' }], ['bush', -4.6, -0.05, 23.6, 0.9, { ...WILD, ramp: 'teal', colors: BLUE }], ['bush', 3.1, -0.05, 24, 0.75, { ...WILD, ramp: 'moss', colors: ROSE }], ['bush', 4.6, -0.05, 23.4, 1, { ...WILD, colors: WHITE }], ['bush', 11.4, -0.05, 23.8, 0.95, { ...WILD, ramp: 'teal', colors: ROSE }], ['bush', -8.2, -0.05, 30.6, 1, { ...WILD, ramp: 'plum' }], ['bush', 7.4, -0.05, 30.2, 0.9, { ...WILD }],
  ...[[-9.3, 23.2], [-7.4, 23.9], [-2.3, 23.3], [-0.8, 24.4], [1.2, 23.2], [6.9, 23.6], [8.7, 24.3], [-12.6, 25.4], [-5.8, 25], [2, 25.1], [9.8, 26.4], [-1.6, 30.2], [3.4, 31], [-4.7, 31.2]].map(([x, z], i) => ['spray', x, -0.05, z, 0.6, 0.62 + (i % 3) * 0.1, { n: 9, ramp: i % 2 ? 'moss' : 'sage', tip: i % 3 ? null : 0xb48cff }]),
  ...[[-15.6, 25.6, 3.2], [-11.4, 31.4, 3.9], [-6.2, 33, 3.3], [0.6, 32.6, 3.6], [5.2, 33.4, 4], [10.6, 31.6, 3.5], [14.6, 24.8, 3.6], [15.6, 29.4, 4.1]].map(([x, z, h]) => ['fir', x, z, h, 1.4]),
];
const GROW = { bush: (k, x, y, z, r, o) => bush(k, x, y, z, r, o), spray: (k, x, y, z, r, h) => spray(k, x, y, z, r, h), tree: (k, x, y, z, h, r, o) => tree(k, x, y, z, h, r, o), fir };

export class Foliage {
  constructor(view) {
    this.view = view; const plants = new Builder(); GARDEN.forEach(([what, ...a], i) => GROW[what](new Kit(plants, 31 + i * 613), ...a));
    // Leaves are seen from both sides. The shader is the town's own, so it is built with the rest while the game loads.
    const paint = town({ side: T.DoubleSide }); paint.userData.kind = 'leaves'; this.still = new Fixed(); this.still.add(plants); inSight(trim(this.still.build(view.scene, 'foliage', paint), { picture: false }), [[0, 1]]); this.mesh = this.still.mesh;
  }
  react(e) {}
  frame(dt, sim) {}
  quality(step) {}
  newNight() {}
  restore() {}
  // view.js counts every shape in the scene itself.
  bytes() { return 0; }
}
