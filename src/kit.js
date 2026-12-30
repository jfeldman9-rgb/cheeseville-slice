// The building kit of the Gate district: blocks with their edges taken off, turned posts, cut boards, pipes, roofs, and what is made of them:
// windows, doors, quoins, coping, barrels, crates, lanterns. A Kit writes straight into a Builder from geom.js, so everything ends up in the same few draws.
//
// Every corner carries `look`: skin, metal, smoothness, openness. The first byte is the glow of jewels and lamps elsewhere; here it also says what a surface is,
// and mat-town.js paints stone, plaster, wood grain or roof tiles to match. Shapes built with Builder.of() keep skin 0 and work as before.
//
// There are two levels of detail. A phone gets the kit as written. On the desktop tier Kit.rich is set: everything round is rounder, and town.js adds carving that a phone
// would never show. And from high above, on the planning map, either one draws a lighter town of nothing but what faces up. See inSight().
import * as T from 'three';
import { tierFor } from './tiers.js';

const { PI, sin, cos, min, max, abs, hypot, round, ceil } = Math, TAU = PI * 2, lerp = (a, b, k) => a + (b - a) * k;

export const SKIN = { plain: 0, wall: 10, block: 12, plaster: 14, post: 16, beam: 18, roof: 20, soil: 22, leaf: 24, rind: 26, cloth: 28, flag: 30, wild: 32, hedge: 34, drum: 36 };
// name: [skin, metal, smoothness]
const MADE = {
  plain: [0, 0, 0], wall: [SKIN.wall, 0, 0.3], block: [SKIN.block, 0, 0.34], plaster: [SKIN.plaster, 0, 0.06], post: [SKIN.post, 0, 0.26], beam: [SKIN.beam, 0, 0.26], roof: [SKIN.roof, 0, 0.4], soil: [SKIN.soil, 0, 0.1],
  leaf: [SKIN.leaf, 0, 0.14], rind: [SKIN.rind, 0, 0.44], cheese: [0, 0, 0.5], cloth: [SKIN.cloth, 0, 0.16], flag: [SKIN.flag, 0, 0.32], wild: [SKIN.wild, 0, 0.05], hedge: [SKIN.hedge, 0, 0.1], drum: [SKIN.drum, 0, 0.3],
  iron: [0, 0.7, 0.55], gilt: [0, 0, 0.5], gold: [0, 1, 0.66], brass: [0, 1, 0.72], wax: [38, 0, 0.9], glass: [255, 0, 0.9],
};
// The colours of the kit, as they look in Deep Night.
export const INK = { stone: 0x8f79ab, pale: 0xb3a0c4, deep: 0x66548a, warm: 0xa58a9c, oak: 0x6b3f2e, dark: 0x4a2a2c, plank: 0x8a5636, iron: 0x2b1a40, gold: 0xf8a220, brass: 0xd08a24, teal: 0x15808f, cream: 0xe9d9c8, red: 0xa8283c, soil: 0x2e1f2c, clay: 0xb8602c };

const C = new T.Color(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), ONE = new T.Vector3(1, 1, 1), M = new T.Matrix4(), byte = v => round(min(1, max(0, v)) * 255);

export class Kit {
  static rich = !!globalThis.location && tierFor(new URLSearchParams(location.search), !!globalThis.matchMedia?.('(pointer: coarse)').matches).name === 'desktop';
  constructor(b, seed = 7) { this.b = b; this.m = new T.Matrix4(); this.saved = []; this.c = new T.Color(1, 1, 1); this.n = seed; this.open = 1; this.of('plain'); }
  // The next throw of the dice. It is the same town every time.
  r(lo = 0, hi = 1) { this.n = this.n * 16807 % 2147483647; return lo + (hi - lo) * (this.n - 1) / 2147483646; }
  // What comes next is made of, and painted. vary: how much lighter or darker each piece may turn out.
  of(name, color) { const s = MADE[name]; if (!s) throw Error(`no such surface: ${name}`); this.skin = s[0]; this.metal = byte(s[1]); this.smooth = byte(s[2]); if (color !== undefined) this.c.set(color); return this; }
  paint(color, k = 1) { this.c.set(color).multiplyScalar(k); return this; }
  vary(color, by = 0.1) { this.c.set(color).multiplyScalar(this.r(1 - by, 1 + by)); return this; }
  // Everything fn builds is placed at (x, y, z) and turned: ry round the upright, then rx, then rz.
  at(x, y, z, ry, fn, rx = 0, rz = 0) { this.saved.push(this.m.clone()); this.m.multiply(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), ONE)); fn(this); this.m.copy(this.saved.pop()); return this; }
  // Small things that throw no shadow.
  fine(fn) { const was = this.b.fine; this.b.fine = true; fn(this); this.b.fine = was; return this; }
  // Things whose shadow only the finer shadow map of a desktop has room for.
  faint(fn) { if (!Kit.rich) return this.fine(fn); fn(this); return this; }

  // ---------- corners and triangles ----------
  // One corner: where, which way it faces, how bright its paint is and how open it is. Returns its number.
  v(x, y, z, nx, ny, nz, k = 1, open = 1) {
    const h = this.b.fine ? this.b.extra : this.b.main, e = this.m.elements, c = this.c;
    h.pos.push(Math.fround(e[0] * x + e[4] * y + e[8] * z + e[12]), Math.fround(e[1] * x + e[5] * y + e[9] * z + e[13]), Math.fround(e[2] * x + e[6] * y + e[10] * z + e[14]));
    h.nor.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz);
    h.col.push(c.r * k, c.g * k, c.b * k); h.look.push(this.skin, this.metal, this.smooth, byte(open * this.open)); return h.pos.length / 3 - 1;
  }
  // One triangle, turned so that it faces the way its corners do. Slivers are left out.
  t(a, b, c) {
    const h = this.b.fine ? this.b.extra : this.b.main, p = h.pos, n = h.nor, i = a * 3, j = b * 3, k = c * 3;
    const ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < 1e-12) return; if (x * (n[i] + n[j] + n[k]) + y * (n[i + 1] + n[j + 1] + n[k + 1]) + z * (n[i + 2] + n[j + 2] + n[k + 2]) < 0) h.idx.push(a, c, b); else h.idx.push(a, b, c);
  }
  q(a, b, c, d) { this.t(a, b, c); this.t(a, c, d); }
  // A flat patch with four corners, going round. open: one number, or one for each corner.
  flat(a, b, c, d, n, open = 1, k = 1) { const f = (p, i) => this.v(...p, ...n, k, Array.isArray(open) ? open[i] : open); this.q(f(a, 0), f(b, 1), f(c, 2), f(d, 3)); return this; }

  // ---------- shapes ----------
  // A box with its edges taken off by c. The corners that are left are shared, so light runs softly round every edge for the price of a plain box.
  // faces: the sides to make: l r (x), d u (y), b f (z). An edge is only taken off between two sides that are there. low, high: brightness at the foot and the top.
  block(x, y, z, w, h, d, { c = min(0.035, w * 0.3, h * 0.3, d * 0.3), faces = 'lrdubf', low = 0.84, high = 1.08, open = 1, foot = open, rx = 0, ry = 0, rz = 0 } = {}) {
    if (rx || ry || rz) return this.at(x, y, z, ry, () => this.block(0, 0, 0, w, h, d, { c, faces, low, high, open, foot }), rx, rz);
    const H = [w / 2, h / 2, d / 2], has = [[faces.includes('l'), faces.includes('r')], [faces.includes('d'), faces.includes('u')], [faces.includes('b'), faces.includes('f')]], F = [[], [], []], o = [x, y, z], p = [0, 0, 0], n = [0, 0, 0];
    for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
      if (!has[a][s]) continue; const b = (a + 1) % 3, e = (a + 2) % 3, l = []; n[0] = n[1] = n[2] = 0; n[a] = s * 2 - 1; p[a] = n[a] * H[a];
      for (const sb of [0, 1]) for (const se of [0, 1]) { p[b] = (sb * 2 - 1) * (H[b] - (has[b][sb] ? c : 0)); p[e] = (se * 2 - 1) * (H[e] - (has[e][se] ? c : 0)); const up = p[1] / H[1] * 0.5 + 0.5; l.push(this.v(o[0] + p[0], o[1] + p[1], o[2] + p[2], n[0], n[1], n[2], lerp(low, high, up), lerp(foot, open, up))); }
      this.q(l[0], l[1], l[3], l[2]); F[a][s] = l;
    }
    if (!(c > 0)) return this;
    const on = (a, s, b, t, u) => F[a][s][b === (a + 1) % 3 ? t * 2 + u : u * 2 + t];           // the corner of side (a, s) toward side (b, t), at end u of the third way
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) for (const s of [0, 1]) for (const t of [0, 1]) if (F[a][s] && F[b][t]) this.q(on(a, s, b, t, 0), on(a, s, b, t, 1), on(b, t, a, s, 1), on(b, t, a, s, 0));
    for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) if (F[0][i] && F[1][j] && F[2][k]) this.t(on(0, i, 1, j, k), on(1, j, 2, k, i), on(2, k, 0, i, j));
    return this;
  }
  // A flat convex shape cut from a board: corners in x and y, from z to z + d, its front edge taken off by c. soft: the rim is a curve, not corners.
  cut(pts, z, d, { c = 0.02, soft = false, low = 0.84, high = 1.08, open = 1, back = false, rim = null } = {}) {
    let area = 0; const n = pts.length; for (let i = 0; i < n; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n]; area += ax * by - bx * ay; } if (area < 0) pts = [...pts].reverse();
    const ys = pts.map(p => p[1]), y0 = min(...ys), y1 = max(...ys), k = y => lerp(low, high, (y - y0) / max(1e-6, y1 - y0)), out = pts.map(([ax, ay], i) => { const [bx, by] = pts[(i + 1) % n], l = hypot(bx - ax, by - ay) || 1; return [(by - ay) / l, (ax - bx) / l]; });
    const front = pts.map(([x, y], i) => { const [ax, ay] = out[(i + n - 1) % n], [bx, by] = out[i], f = c / max(0.3, 1 + ax * bx + ay * by); return this.v(x - (ax + bx) * f, y - (ay + by) * f, z + d, 0, 0, 1, k(y), open); });
    for (let i = 1; i < n - 1; i++) this.t(front[0], front[i], front[i + 1]);
    if (back) { const l = pts.map(([x, y]) => this.v(x, y, z, 0, 0, -1, k(y), open)); for (let i = 1; i < n - 1; i++) this.t(l[0], l[i], l[i + 1]); }
    for (let i = 0; i < n; i++) {
      if (rim && !rim(i, out[i])) continue; const j = (i + 1) % n, [ax, ay] = pts[i], [bx, by] = pts[j]; let [m0, m1] = [out[i], out[i]];
      if (soft) { const mid = (p, q) => { const x = p[0] + q[0], y = p[1] + q[1], l = hypot(x, y) || 1; return [x / l, y / l]; }; m0 = mid(out[(i + n - 1) % n], out[i]); m1 = mid(out[i], out[j]); }
      const a = this.v(ax, ay, z + d - c, m0[0], m0[1], 0, k(ay), open), b = this.v(bx, by, z + d - c, m1[0], m1[1], 0, k(by), open); if (c > 0) this.q(front[i], front[j], b, a);
      this.q(a, b, this.v(bx, by, z, m1[0], m1[1], 0, k(by) * 0.8, open), this.v(ax, ay, z, m0[0], m0[1], 0, k(ay) * 0.8, open));
    }
    return this;
  }
  // Turned on a lathe. prof: [radius, height] from the bottom up. Bends sharper than `hard` keep their edge.
  turn(x, y, z, prof, n = 10, { hard = 0.75, from = 0, arc = TAU, low = 0.84, high = 1.08, open = 1, foot = open, flat = false } = {}) {
    if (Kit.rich && !flat && n > 6) n = round(n * 1.6);
    const whole = arc >= TAU - 1e-6, m = whole ? n : n + 1, ys = prof.map(p => p[1]), y0 = min(...ys), y1 = max(...ys), N = [], seg = prof.length - 1; for (let i = 0; i < seg; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = hypot(dr, dy) || 1; N.push([dy / l, -dr / l]); }
    const ring = (i, [nr, ny]) => { const [r, h] = prof[i], up = (h - y0) / max(1e-6, abs(y1 - y0)), l = []; for (let j = 0; j < m; j++) { const a = from + arc * j / n, s = sin(a), c = cos(a); l.push(this.v(x + r * s, y + h, z + r * c, nr * s, ny, nr * c, lerp(low, high, up), lerp(foot, open, up))); } return l; };
    if (flat) {                         // every side a flat face, like a cut post
      for (let i = 0; i < seg; i++) for (let j = 0; j < n; j++) { const a = from + arc * j / n, b = from + arc * (j + 1) / n, mid = (a + b) / 2, [nr, ny] = N[i], at = (k, w) => { const [r, h] = prof[k], up = (h - y0) / max(1e-6, abs(y1 - y0)); return this.v(x + r * sin(w), y + h, z + r * cos(w), nr * sin(mid), ny, nr * cos(mid), lerp(low, high, up), lerp(foot, open, up)); }; this.q(at(i, a), at(i, b), at(i + 1, b), at(i + 1, a)); }
      return this;
    }
    let last = null;
    for (let i = 0; i < seg; i++) {
      const joined = (p, q) => p && q && p[0] * q[0] + p[1] * q[1] > hard, avg = (p, q) => { const a = p[0] + q[0], b = p[1] + q[1], l = hypot(a, b) || 1; return [a / l, b / l]; };
      const lo = last && joined(N[i - 1], N[i]) ? last : ring(i, N[i]), hi = ring(i + 1, joined(N[i], N[i + 1]) ? avg(N[i], N[i + 1]) : N[i]);
      for (let j = 0; j < n; j++) { const k = (j + 1) % m; this.q(lo[j], lo[k], hi[k], hi[j]); } last = hi;
    }
    return this;
  }
  // A round bar through a row of places. r: its radius, or one for each place.
  pipe(pts, r, n = 5, { open = 1 } = {}) {
    const R = i => Array.isArray(r) ? r[i] : r, t = new T.Vector3(), u = new T.Vector3(), w = new T.Vector3(); let last = null;
    pts.forEach((p, i) => {
      const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)]; t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); u.set(abs(t.y) > 0.9 ? 1 : 0, abs(t.y) > 0.9 ? 0 : 1, 0).cross(t).normalize(); w.crossVectors(t, u); const l = [];
      for (let j = 0; j < n; j++) { const q = j / n * TAU, s = sin(q), c = cos(q), nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s, k = R(i); l.push(this.v(p[0] + nx * k, p[1] + ny * k, p[2] + nz * k, nx, ny, nz, 1, open)); }
      if (last) for (let j = 0; j < n; j++) { const k = (j + 1) % n; this.q(last[j], last[k], l[k], l[j]); } last = l;
    });
    return this;
  }
  // A board that follows a line in the y-z plane: th thick, from x to x + w.
  strip(pts, x, w, th) {
    const n = pts.length, side = pts.map((p, i) => { const a = pts[max(0, i - 1)], b = pts[min(n - 1, i + 1)], dz = b[1] - a[1], dy = b[0] - a[0], l = hypot(dy, dz) || 1; return [dz / l, -dy / l]; });     // pts are [y, z]; side points up from the board
    for (let i = 0; i < n - 1; i++) {
      const [y0, z0] = pts[i], [y1, z1] = pts[i + 1], [a, b] = [side[i], side[i + 1]].map(s => s[0] < 0 ? [-s[0], -s[1]] : s), k = th / 2, C = (X, up, nx, ny0, nz0, ny1, nz1, br) => [this.v(X, y0 + a[0] * k * up, z0 + a[1] * k * up, nx, ny0, nz0, br), this.v(X, y1 + b[0] * k * up, z1 + b[1] * k * up, nx, ny1, nz1, br)];
      for (const [up, sg] of [[1, 1], [-1, -1]]) { const l = C(x, up, 0, a[0] * sg, a[1] * sg, b[0] * sg, b[1] * sg, up > 0 ? 1.15 : 0.7), r = C(x + w, up, 0, a[0] * sg, a[1] * sg, b[0] * sg, b[1] * sg, up > 0 ? 1.15 : 0.7); this.q(l[0], l[1], r[1], r[0]); }
      for (const [X, sg] of [[x, -1], [x + w, 1]]) { const u = C(X, 1, sg, 0, 0, 0, 0, 1.08), d = C(X, -1, sg, 0, 0, 0, 0, 0.82); this.q(u[0], u[1], d[1], d[0]); }
    }
    return this;
  }
  // A curved sheet. at(u, v) gives the place, for u and v from 0 to 1. paint(u, v) may give [r, g, b, open] for each corner.
  // Roofs use it with skin `roof`, where the paint is not a colour: tiles along, rows up from the eaves, and which cheese.
  sheet(nu, nv, at, paint = null, flip = false) {
    const id = [], e = 1e-3, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], c = this.c.clone();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = at(u, v), a = sub(at(min(1, u + e), v), at(max(0, u - e), v)), b = sub(at(u, min(1, v + e)), at(u, max(0, v - e))); let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = (hypot(...n) || 1) * (flip ? -1 : 1); n = n.map(x => x / l);
      const k = paint?.(u, v); if (k) this.c.setRGB(k[0], k[1], k[2]); id.push(this.v(...p, ...n, 1, k?.[3] ?? 1));
    }
    this.c.copy(c); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; this.q(id[a], id[a + 1], id[a + nu + 2], id[a + nu + 1]); }
    return this;
  }

  // A star in relief, seen along z: n points at r1, the hollows between them at r0, its middle h high. Every point has two flat sides, so it catches light like something carved.
  star(x, y, z, n, r0, r1, h, { turn = 0, two = null } = {}) {
    const own = this.c.clone(); for (let i = 0; i < n * 2; i++) {
      const [p, q] = i % 2 ? [r0, r1] : [r1, r0], a = turn + i * PI / n, b = a + PI / n, ax = sin(a) * p, ay = cos(a) * p, bx = sin(b) * q, by = cos(b) * q; let nx = -(ay - by) * h, ny = -(bx - ax) * h, nz = ay * bx - ax * by; const l = hypot(nx, ny, nz) || 1; nx /= -l; ny /= -l; nz /= l;
      if (two !== null) { if (i % 2) this.c.set(two); else this.c.copy(own); } this.t(this.v(x, y, z + h, nx, ny, nz), this.v(x + ax, y + ay, z, nx, ny, nz, 0.92), this.v(x + bx, y + by, z, nx, ny, nz, 0.92));
    } this.c.copy(own); return this;
  }
  // Paving cut to fit a ring: n stones between the radii r0 and r1, from the height y0 to y1. paint(i) names the paint of each.
  course(r0, r1, n, y0, y1, paint, { turn = 0, c = 0.03, gap = 0.014, open = 1 } = {}) {
    for (let i = 0; i < n; i++) {
      const a0 = turn + i * TAU / n, a1 = a0 + TAU / n, at = (r, a) => [r * sin(a), -r * cos(a)], g = r => gap / r, m = (a0 + a1) / 2; paint(i);
      this.at(0, y0, 0, 0, () => this.cut([at(r0, a0 + g(r0)), at(r1, a0 + g(r1)), at(r1 * 1.004, m), at(r1, a1 - g(r1)), at(r0, a1 - g(r0))], 0, y1 - y0, { c, low: 1, high: 1, open, soft: false }), -PI / 2);
    } return this;
  }
  // Raised lettering, centred on x, its foot at y and h tall: cut from straight strokes, the way a carver would.
  text(words, x, y, z, h, { d = 0.03, t = h * 0.17, gap = h * 0.2 } = {}) {
    const u = h / 4, wide = c => (WIDTH[c] ?? 2) * u, all = [...words].reduce((n, c) => n + wide(c) + gap, -gap); let at = x - all / 2; this.fine(() => { for (const c of words) {
      if (!LETTERS[c]) throw Error(`no such letter: ${c}`); for (const [ax, ay, bx, by] of LETTERS[c]) { const l = hypot(bx - ax, by - ay) * u + t * 0.9; this.block(at + (ax + bx) / 2 * u, y + (ay + by) / 2 * u, z + d / 2, l, t, d, { c: 0, faces: 'udf', rz: Math.atan2(by - ay, bx - ax), low: 0.9 }); } at += wide(c) + gap;
    } }); return this;
  }
  // Bella's crown, r wide: a band, points with a ball on each, and a ruby in front.
  crown(x, y, z, r, h, { n = 7, name = 'gilt', color = INK.gold } = {}) {
    this.of(name, color).turn(x, y, z, [[r, 0], [r * 1.08, h * 0.06], [r * 1.02, h * 0.26], [r * 0.9, h * 0.26]], n * 2, { hard: 0.5 });
    for (let i = 0; i < n; i++) { const a = i * TAU / n, w = r * sin(PI / n) * 0.98; this.at(x + sin(a) * r * 0.95, y + h * 0.22, z + cos(a) * r * 0.95, a, () => this.cut([[-w, 0], [w, 0], [w * 0.16, h * 0.62], [-w * 0.16, h * 0.62]], -0.02, 0.045 * min(1, r * 3), { c: 0.008, back: true }), 0.12); this.fine(() => this.turn(x + sin(a) * r * 1.03, y + h * 0.8, z + cos(a) * r * 1.03, [[0, 0], [h * 0.1, h * 0.09], [0, h * 0.19]], 5)); }
    return this.fine(() => this.of('wax', 0xe3173d).at(x, y + h * 0.15, z + r * 1.05, 0, () => this.star(0, 0, 0, 4, h * 0.1, h * 0.14, h * 0.08)));
  }

  // ---------- pieces. On a wall, x runs along it, y up, and z toward you ----------
  // A little lantern hanging from (x, y, z): a cap, a dish, and warm glass between them. s: how long it is, its hook included.
  lamp(x, y, z, s = 0.34, warm = [1, 0.66, 0.26]) {
    return this.fine(() => {
      const c = this.c.clone(), r = s * 0.3; this.of('iron', INK.iron).pipe([[x, y, z], [x, y - s * 0.24, z]], 0.011, 3).turn(x, y - s * 0.5, z, [[r * 1.25, 0], [r * 0.9, s * 0.1], [0, s * 0.27]], 6, { flat: true, high: 1.4 }); this.turn(x, y - s, z, [[r * 0.45, 0], [r * 0.95, s * 0.06], [r * 0.6, s * 0.08]], 6, { flat: true });
      this.of('glass'); this.c.setRGB(1 + warm[0], 1 + warm[1], 1 + warm[2]); this.turn(x, y - s * 0.94, z, [[r * 0.62, 0], [r * 0.98, s * 0.2], [r * 0.8, s * 0.44]], 6, { low: 1, high: 1, hard: -1 }); this.of('gold', INK.gold).turn(x, y - s * 1.09, z, [[0, 0], [r * 0.24, s * 0.05], [0, s * 0.11]], 4); this.c.copy(c);
    });
  }
  // A lit pane. Its paint says where on the pane a spot is and which window it is, and mat-town.js puts the room behind it: a parlour behind leaded glass, or a shop with
  // its shelves, which also needs to know how big the window is, in steps of 5 cm.
  pane(x, y, w, h, z = 0.02, seed = this.r(), shop = false) {
    const own = shop ? round(w * 20) + 64 * round(h * 20) + seed * 0.9 : seed, s = [this.skin, this.metal, this.smooth]; this.of('glass'); const c = this.c.clone(), at = (sx, sy) => { this.c.setRGB((shop ? 6 : 4) + sx, sy, own); return this.v(x + (sx - 0.5) * w, y + (sy - 0.5) * h, z, 0, 0, 1); };
    this.q(at(0, 0), at(1, 0), at(1, 1), at(0, 1)); [this.skin, this.metal, this.smooth] = s; this.c.copy(c); return this;
  }
  // A shop window, set back between the timbers: a dark frame, slim bars, and a deep sill to lean on. cols: how many panes across.
  shop(x, y, w, h, { frame = INK.dark, cols = 3 } = {}) {
    return this.fine(() => {
      this.pane(x, y, w, h, 0.015, this.r(), true); this.of('post').paint(frame, 0.62); for (const e of [-1, 1]) this.block(x + e * (w / 2 - 0.02), y, 0.05, 0.07, h, 0.09, { c: 0, faces: e < 0 ? 'rf' : 'lf' });
      for (let i = 1; i < cols; i++) this.block(x + (i / cols - 0.5) * w, y, 0.04, 0.042, h, 0.05, { c: 0, faces: 'lrf' }); this.of('beam').paint(frame, 0.62); this.block(x, y + h * 0.24, 0.04, w, 0.04, 0.045, { c: 0, faces: 'udf' }).block(x, y + h / 2 - 0.03, 0.05, w, 0.07, 0.09, { c: 0, faces: 'df' });
      this.vary(INK.plank, 0.06).block(x, y - h / 2 - 0.01, 0.13, w + 0.1, 0.07, 0.24, { c: 0.018, faces: 'lrduf' });
    });
  }
  // One shutter, folded back against the wall. s: -1 hangs left of the window, 1 right.
  shutter(x, y, w, h, s, color) {
    return this.at(x, y, 0.05, s * -0.22, () => {
      this.of('post'); for (let i = 0; i < 3; i++) { this.vary(color, 0.09); this.block(s * w * (i + 0.5) / 3, 0, 0.02, w / 3 - 0.012, h * (i === 1 ? 1 : 0.985), 0.05, { c: 0.012, faces: 'lruf' }); }
      this.of('beam').paint(color, 0.72); for (const f of [-0.33, 0.33]) this.block(s * w / 2, h * f, 0.06, w * 0.9, 0.075, 0.035, { c: 0.01, faces: 'udf' });
      this.of('iron', INK.iron); for (const f of [-0.33, 0.33]) this.block(s * w * 0.12, h * f, 0.085, w * 0.24, 0.035, 0.02, { c: 0, faces: 'uf' });
    });
  }
  // A window with frame, crossbars, sill and lintel. shut: which shutters it has, [left, right]. box: a flower box under it.
  window(x, y, w, h, { frame = INK.oak, shutters = INK.teal, shut = [1, 1], box = false, stone = false, wide = w * 0.5, plain = false, shop = false, z = 0 } = {}) {
    if (z) return this.at(0, 0, z, 0, () => this.window(x, y, w, h, { frame, shutters, shut, box, stone, wide, plain, shop }));
    this.fine(() => {
      this.pane(x, y, w, h, 0.02, this.r(), shop); this.of('post', frame); const t = plain ? 0.08 : 0.1;
      for (const s of [-1, 1]) this.block(x + s * (w / 2 + t / 2 - 0.01), y, 0.055, t, h + t, 0.11, { c: 0.018, faces: 'lrf' }); this.of('beam', frame); this.block(x, y + h / 2 + t / 2 - 0.01, 0.055, w + t * 1.4, t, 0.11, { c: 0.018, faces: 'udf' });
      this.block(x, y, 0.045, 0.05, h, 0.05, { c: 0, faces: 'lrf' }); this.block(x, y + h * 0.12, 0.045, w, 0.045, 0.045, { c: 0, faces: 'udf' });
      if (plain) { this.block(x, y - h / 2 - 0.05, 0.07, w + 0.24, 0.09, 0.14, { c: 0.015, faces: 'udf' }); return; }
      shut.forEach((on, i) => { const s = i * 2 - 1; if (on) this.shutter(x + s * (w / 2 + 0.1), y, wide, h + 0.1, s, shutters); });
    });
    if (plain) return this;
    // A stone sill on two small brackets, and a beam or an arched stone over the window.
    this.of('block'); this.vary(INK.pale, 0.05).block(x, y - h / 2 - 0.07, 0.12, w + 0.36, 0.11, 0.25, { c: 0.028, faces: 'lrduf' }); this.fine(() => { this.paint(INK.stone); for (const s of [-1, 1]) this.block(x + s * w * 0.36, y - h / 2 - 0.18, 0.07, 0.1, 0.13, 0.12, { c: 0.02, faces: 'lrdf' }); });
    const top = y + h / 2 + 0.08, a = w / 2 + 0.2;
    if (stone) { this.fine(() => { for (let i = 0; i < 5; i++) { const f = (i - 2) / 2.5, g = (i - 1) / 2.5, u0 = f * a - a * 0.2, u1 = g * a - a * 0.2, lift = u => 0.13 * (1 - (u / a) ** 2), key = i === 2 ? 0.05 : 0; this.vary(i % 2 ? INK.stone : INK.pale, 0.05).cut([[u0 + 0.008 + x, top + lift(u0)], [u1 - 0.008 + x, top + lift(u1)], [u1 * 1.1 - 0.008 + x, top + lift(u1) + 0.2 + key], [u0 * 1.1 + 0.008 + x, top + lift(u0) + 0.2 + key]], 0, 0.12 + key, { c: 0.02 }); } }); } else { this.of('beam'); this.paint(frame, 0.85).cut([[x - a, top], [x + a, top], [x + a * 0.94, top + 0.13], [x, top + 0.2], [x - a * 0.94, top + 0.13]], 0, 0.17, { c: 0.022 }); }
    if (box) { this.of('beam').vary(INK.plank, 0.08).block(x, y - h / 2 - 0.27, 0.2, w + 0.22, 0.24, 0.26, { c: 0.02, faces: 'lrduf' }); this.fine(() => { this.of('gilt', INK.gold).block(x, y - h / 2 - 0.2, 0.335, w + 0.2, 0.03, 0.02, { c: 0, faces: 'udf' }); this.of('soil', INK.soil).flat([x - w / 2, y - h / 2 - 0.16, 0.09], [x + w / 2, y - h / 2 - 0.16, 0.09], [x + w / 2, y - h / 2 - 0.16, 0.3], [x - w / 2, y - h / 2 - 0.16, 0.3], [0, 1, 0], 0.6); }); }
    return this;
  }
  // An arched plank door in a stone frame, with iron straps, a step and a small tiled hood. y is the ground.
  door(x, w, h, { color = 0x7c3b2a, hood = true, tone = 0.4 } = {}) {
    if (!this.b.fine) return this.fine(() => this.door(x, w, h, { color, hood, tone })); const a = w / 2, rise = 0.17, lift = u => rise * (1 - (u / a) ** 2);
    this.fine(() => { this.of('post'); for (let i = 0; i < 5; i++) { const u0 = -a + w * i / 5 + 0.006, u1 = -a + w * (i + 1) / 5 - 0.006; this.vary(color, 0.12).cut([[x + u0, 0.12], [x + u1, 0.12], [x + u1, h + lift(u1)], [x + u0, h + lift(u0)]], 0, 0.07, { c: 0.012, rim: (_, [nx]) => abs(nx) > 0.5 }); }
      this.of('iron', INK.iron); for (const f of [0.26, 0.76]) this.block(x - w * 0.06, h * f + 0.06, 0.08, w * 0.8, 0.06, 0.03, { c: 0.01, faces: 'rudf' }); this.of('gold', INK.gold).turn(x + w * 0.3, h * 0.5, 0.1, [[0, -0.05], [0.045, -0.03], [0.055, 0], [0.045, 0.03], [0, 0.05]], 6); });
    this.of('block'); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const l = i % 2 ? 0.17 : 0.25; this.vary(i % 2 ? INK.stone : INK.pale, 0.06).block(x + s * (a + l / 2 - 0.02), 0.12 + (i + 0.5) * h / 4, 0.06, l, h / 4 - 0.014, 0.16, { c: 0.024, faces: 'lruf' }); }
    for (let i = 0; i < 5; i++) { const u0 = -a - 0.04 + (w + 0.08) * i / 5, u1 = -a - 0.04 + (w + 0.08) * (i + 1) / 5, k = i === 2 ? 0.07 : 0; this.vary(i % 2 ? INK.stone : INK.pale, 0.06).cut([[x + u0 + 0.007, h + 0.1 + lift(u0)], [x + u1 - 0.007, h + 0.1 + lift(u1)], [x + u1 * 1.24 - 0.007, h + 0.34 + lift(u1) + k], [x + u0 * 1.24 + 0.007, h + 0.34 + lift(u0) + k]], 0, 0.15 + k, { c: 0.024 }); }
    this.vary(INK.pale, 0.04).block(x, 0.06, 0.27, w + 0.5, 0.13, 0.56, { c: 0.035, faces: 'lruf' });
    if (hood) {
      const y = h + 0.52, l = a + 0.3; this.of('roof').sheet(2, 2, (u, v) => [x + (u * 2 - 1) * l, y + 0.05 + 0.42 * v ** 1.2, 0.72 - 0.68 * v], (u, v) => [(u * 2 - 1) * l / 0.42, v * 2, tone, 1]);
      this.of('beam', INK.oak).block(x, y + 0.02, 0.7, l * 2 + 0.04, 0.09, 0.07, { c: 0.018, faces: 'lrudf' }); for (const s of [-1, 1]) { this.cutSide(x + s * (l - 0.1), [[y, 0], [y, 0.66], [y - 0.08, 0.66], [y - 0.5, 0.12], [y - 0.5, 0]], 0.09); }
    }
    return this;
  }
  // A board standing out from the wall, seen from the side: corners are [y, z], centred on x and w thick.
  cutSide(x, pts, w) { return this.at(x, 0, 0, PI / 2, () => this.cut(pts.map(([y, z]) => [-z, y]), -w / 2, w, { c: min(0.02, w * 0.3), back: true })); }
  // Dressed stones up a corner, long and short by turns. (x, z): the corner, sx, sz: which way is out.
  quoins(x, z, sx, sz, y0, y1, { long = 0.52, short = 0.32, h = 0.3, c = 0.03, proud = 0.045 } = {}) {
    const n = max(1, round((y1 - y0) / h)), hh = (y1 - y0) / n; this.of('block'); if (!this.b.fine) return this.fine(() => this.quoins(x, z, sx, sz, y0, y1, { long, short, h, c, proud }));
    for (let i = 0; i < n; i++) { const w = i % 2 ? short : long, d = i % 2 ? long : short, e = proud + this.r(-0.008, 0.008); this.vary(i % 2 ? INK.stone : INK.pale, 0.09).block(x + sx * (e - w / 2), y0 + (i + 0.5) * hh, z + sz * (e - d / 2), w, hh - 0.018, d, { c, faces: 'ud' + (sx > 0 ? 'r' : 'l') + (sz > 0 ? 'f' : 'b') }); }
    return this;
  }
  // A row of coping stones from (x0, z0) to (x1, z1), w wide and th thick, their undersides at y. No two are quite alike.
  coping(x0, z0, x1, z1, y, { w = 0.46, th = 0.17, len = 0.78, c = 0.05, colors = [INK.pale, 0xa594b8, 0xab98a8] } = {}) {
    const l = hypot(x1 - x0, z1 - z0), n = max(1, round(l / len)), a = Math.atan2(-(z1 - z0), x1 - x0); this.of('block'); if (!this.b.fine) return this.fine(() => this.coping(x0, z0, x1, z1, y, { w, th, len, c, colors }));
    const cuts = [0]; for (let i = 1; i < n; i++) cuts.push((i + this.r(-0.2, 0.2)) * l / n); cuts.push(l);
    this.at(x0, y, z0, a, () => { for (let i = 0; i < n; i++) { const s = cuts[i + 1] - cuts[i]; this.vary(colors[(this.r() * colors.length) | 0], 0.1).block((cuts[i] + cuts[i + 1]) / 2, th / 2 + this.r(-0.014, 0.014), this.r(-0.018, 0.018), s - 0.022, th, w + this.r(-0.03, 0.02), { c, faces: 'lrubf', ry: this.r(-0.012, 0.012), rz: this.r(-0.012, 0.012), low: 0.72 }); } }); return this;
  }
  // The four faces of a stone wall, darker at the foot. pat: `wall` for laid stones.
  body(x0, x1, z0, z1, y0, y1, { skin = 'wall', color = INK.stone, foot = 0.55, head = 0.8, lean = 0, sides = 'lrbf' } = {}) {
    this.of(skin, color); const mid = y0 + (y1 - y0) * 0.45, L = lean;
    const face = (ax, az, bx, bz, nx, nz) => { const o = (p, k) => [p[0] + nx * L * k, p[1], p[2] + nz * L * k]; this.flat(o([ax, y0, az], 1), o([bx, y0, bz], 1), [bx, mid, bz], [ax, mid, az], [nx, 0, nz], [foot, foot, 1, 1]).flat([ax, mid, az], [bx, mid, bz], [bx, y1, bz], [ax, y1, az], [nx, 0, nz], [1, 1, head, head]); };
    if (sides.includes('f')) face(x0, z1, x1, z1, 0, 1); if (sides.includes('b')) face(x1, z0, x0, z0, 0, -1); if (sides.includes('r')) face(x1, z1, x1, z0, 1, 0); if (sides.includes('l')) face(x0, z0, x0, z1, -1, 0); return this;
  }
  // A square pier with a foot, a moulded cap and something on top: 'ball' or 'cheese'.
  pier(x, z, w, h, top = 'ball') {
    this.of('block'); this.vary(INK.stone, 0.06).block(x, 0.11, z, w + 0.16, 0.22, w + 0.16, { c: 0.045, faces: 'lrubf', foot: 0.6 }); this.vary(INK.pale, 0.05).block(x, 0.22 + (h - 0.22) / 2, z, w, h - 0.22, w, { c: 0.04, faces: 'lrbf' });
    this.vary(INK.pale, 0.05).block(x, h + 0.05, z, w + 0.12, 0.1, w + 0.12, { c: 0.03, faces: 'lrdbf' }); this.vary(INK.pale, 0.05).block(x, h + 0.16, z, w + 0.22, 0.13, w + 0.22, { c: 0.05, faces: 'lrubf' });
    if (top === 'ball') { this.of('block', INK.pale).turn(x, h + 0.21, z, [[0.15, 0], [0.09, 0.05], [0.09, 0.08]], 8); this.of('brass', 0xe09a2c).turn(x, h + 0.27, z, [[0.07, 0], [0.145, 0.07], [0.165, 0.15], [0.13, 0.24], [0.04, 0.29], [0, 0.35]], 8, { hard: 0.4 }); }
    if (top === 'cheese') { this.of('rind', INK.gold).turn(x, h + 0.22, z, [[0.2, 0], [0.24, 0.05], [0.24, 0.2], [0.2, 0.25], [0, 0.26]], 10); this.of('wax', 0xb3202f).turn(x, h + 0.22, z, [[0.246, 0.08], [0.246, 0.17]], 10); }
    return this;
  }
  // A cask: staves that bulge, three hoops, a lid sunk in the rim.
  barrel(x, y, z, r, h, { color = INK.plank, hoop = 'gilt', lid = null, lying = false } = {}) {
    const go = () => { this.of('post', color).turn(0, 0, 0, [[r * 0.8, 0], [r * 0.95, h * 0.22], [r, h * 0.5], [r * 0.95, h * 0.78], [r * 0.8, h]], 12, { foot: 0.7 }); this.fine(() => this.paint(color, 0.7).turn(0, 0, 0, [[r * 0.8, h], [r * 0.72, h], [r * 0.7, h - 0.05]], 12, { hard: 2 })); this.paint(lid ?? color, 0.9).turn(0, 0, 0, [[r * 0.71, h - 0.05], [0, h - 0.045]], 12);
      this.of(hoop === 'iron' ? 'iron' : hoop, hoop === 'iron' ? INK.iron : INK.gold); this.fine(() => { for (const [f, k] of [[0.1, 0.875], [0.5, 1], [0.9, 0.875]]) this.turn(0, 0, 0, [[r * k + 0.026, h * f - 0.04], [r * k + 0.026, h * f + 0.04], [r * k - 0.01, h * f + 0.045]].slice(0, Kit.rich ? 3 : 2), 12, { hard: 2 }); }); };
    return lying ? this.at(x, y + r, z, lying === true ? 0 : lying, () => this.at(0, 0, -h / 2, 0, go, PI / 2)) : this.at(x, y, z, this.r(0, 6), go);
  }
  // A crate: boards inside a heavier frame, with a cross-brace on the sides you see.
  crate(x, y, z, s, turn = 0, { h = s, color = 0x7f4a32 } = {}) {
    return this.at(x, y, z, turn, () => {
      const t = s * 0.13, a = s / 2; this.of('beam').vary(color, 0.08).block(0, h / 2, 0, s - 0.05, h - 0.04, s - 0.05, { c: 0, faces: 'lrubf', foot: 0.6 });
      this.of('post'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.vary(color, 0.1).paint(color, 0.66).block(sx * (a - t / 2), h / 2, sz * (a - t / 2), t, h, t, { c: 0.018, faces: sz > 0 ? 'lruf' : 'lrub' });
      this.of('beam'); this.fine(() => { for (const [yy, k] of [[t / 2, 0.6], [h - t / 2, 0.75]]) { this.paint(color, k).block(0, yy, a - t / 2 + 0.004, s - t * 2, t, t, { c: 0.016, faces: 'udf' }); for (const sx of [-1, 1]) this.block(sx * (a - t / 2 + 0.004), yy, 0, t, t, s - t * 2, { c: 0.016, faces: sx > 0 ? 'udr' : 'udl' }); this.block(0, yy, -a + t / 2, s - t * 2, t, t, { c: 0, faces: 'ub' }); }
        this.paint(color, 0.7).block(0, h / 2, a - t * 0.35, hypot(s - t * 2, h - t * 2), t * 0.8, 0.03, { c: 0, faces: 'udf', rz: Math.atan2(h - t * 2, s - t * 2) }); });
    });
  }
  // A wheel of cheese lying down, with a waxed band. wedge: cut open, showing its holes.
  wheel(x, y, z, r, h, { color = INK.gold, band = 0xd9601a, n = 12, turn = 0 } = {}) {
    if (r < 0.3 && !Kit.rich && !this.b.fine) return this.fine(() => this.wheel(x, y, z, r, h, { color, band, n, turn }));
    const b = h * 0.2; this.of('rind').vary(color, 0.05).turn(x, y, z, [[r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h + 0.004]], n, { hard: 0.6, from: turn, low: 0.8 }); this.of('wax', band); this.skin = SKIN.rind; this.turn(x, y, z, [[r + 0.008, h * 0.36], [r + 0.012, h * 0.64]], n, { from: turn }); return this;
  }
  // Fairy lights on a wire: from x0 to x1, hung from hooks at the height y, z in front of the wall. Bulbs are lamplit from inside, like the windows.
  lights(x0, x1, y, z, { step = 0.4, sag = 0.09, colors = [0xffe2a4, 0xffb255, 0xffd27a, 0xff8a5c] } = {}) {
    const n = max(3, round((x1 - x0) / step / 3)) * 3, at = i => [lerp(x0, x1, i / n), y - sag * sin((i % 3) / 3 * PI), z]; return this.fine(() => {
      this.of('iron', INK.iron).pipe(Array.from({ length: n + 1 }, (_, i) => at(i)), 0.012, 3); for (let i = 0; i < n; i++) { const p = at(i), q = at(i + 1), c = C.set(colors[(i * 7 + (n >> 1)) % colors.length]); this.of('glass'); this.c.setRGB(1 + c.r * 1.25, 1 + c.g * 1.25, 1 + c.b * 1.25); this.turn((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.115, z, [[0, 0], [0.052, 0.055], [0, 0.115]], 4, { low: 1, high: 1, hard: 2 }); }
    });
  }
  // A lantern on a post, or hung from a wall. The flame itself is in props.js, at the height y above the ground.
  lantern(x, y, z, out = 0) {
    const at = x + out * 0.35, iron = () => this.of('iron', INK.iron);
    if (out) {                          // a scrolled arm on a wall plate
      this.at(x, 0, z, out > 0 ? 0 : PI, () => {
        iron().block(0.03, y + 0.36, 0, 0.05, 0.62, 0.15, { c: 0.015, faces: 'rudbf' }); this.fine(() => this.of('gold', INK.gold).block(0.06, y + 0.6, 0, 0.03, 0.09, 0.09, { c: 0.015, faces: 'rudbf', rx: PI / 4 })); iron();
        this.pipe([[0.04, y + 0.62, 0], [0.2, y + 0.68, 0], [0.38, y + 0.62, 0], [0.43, y + 0.53, 0], [0.36, y + 0.49, 0]], [0.028, 0.028, 0.024, 0.02, 0.014], 5); this.pipe([[0.04, y + 0.2, 0], [0.12, y + 0.32, 0], [0.24, y + 0.5, 0], [0.26, y + 0.64, 0]], 0.018, 4);
      });
    } else {
      this.faint(() => iron().turn(x, 0, z, [[0.24, 0], [0.24, 0.07], [0.18, 0.13], [0.16, 0.27], [0.1, 0.36], [0.065, 0.48]], 6, { flat: true, low: 0.9, foot: 0.6 })); iron().turn(x, 0, z, [[0.06, Kit.rich ? 0.48 : 0.1], [0.05, y - 0.62]], 6); this.fine(() => this.of('gold', INK.gold).turn(x, 0, z, [[0.055, 0.86], [0.1, 0.9], [0.1, 0.94], [0.055, 0.98]], 6, { hard: 2 }));
      // A collar under the lamp and, where they are big enough to see, four leaves that hold it.
      this.fine(() => { this.turn(x, y - 0.62, z, [[0.05, 0], [0.095, 0.035], [0.05, 0.12]], 6); iron(); if (Kit.rich) for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4, s = sin(a), c = cos(a); this.pipe([[x + s * 0.04, y - 0.52, z + c * 0.04], [x + s * 0.2, y - 0.4, z + c * 0.2], [x + s * 0.13, y - 0.27, z + c * 0.13]], [0.026, 0.022, 0.01], 3); } });
    }
    // The cage: a dish, six bars, a hipped lid in two steps and a gold finial.
    this.faint(() => iron().turn(at, y, z, [[0.03, -0.36], [0.1, -0.3], [0.2, -0.24], [0.2, -0.2], [0.15, -0.2]], 6, { flat: true, low: 1, high: 1.2 })); this.fine(() => { for (let i = 0; i < 6; i++) { const a = i * PI / 3, s = sin(a), c = cos(a); this.pipe([[at + s * 0.165, y - 0.21, z + c * 0.165], [at + s * 0.222, y + 0.22, z + c * 0.222]], 0.017, 3); } });
    this.turn(at, y, z, [[0.24, 0.2], [0.33, 0.215], [0.33, 0.25], [0.15, 0.41], [0.13, 0.46], [0.05, 0.54]], 6, { flat: true, low: 0.9, high: 1.25 }); 
    this.fine(() => { this.of('gold', INK.gold).turn(at, y + 0.53, z, [[0.045, 0], [0.068, 0.05], [0.02, 0.11], [0, 0.2]], 6); if (Kit.rich) for (let i = 0; i < 6; i++) { const a = i * PI / 3; this.of('gold', INK.gold).turn(at + sin(a) * 0.325, y + 0.19, z + cos(a) * 0.325, [[0, 0], [0.04, 0.045], [0, 0.11]], 3, { hard: 2 }); } });
    return this;
  }
}
// Leaves out the triangles of a Fixed that never reach the picture. No pixel changes.
//   seen   not: what faces the ground lower than any camera, and the outside of the north wall, which only somebody out on the road could see.
//   casts  The shadow map only takes what faces away from the moon, and the moon crosses from east to west, always high and a little to the south (setMoon in world.js).
const MOONS = [0, 0.25, 0.5, 0.75, 1].map(f => new T.Vector3(20 - 38 * f, 34, 7 + 3 * sin(f * PI)).normalize());
export const seen = (x, y, z, h, at) => !(y < -0.9 && h < 1.5) && !(z < -0.5 && y < 0.3 && at < -17.2), casts = (x, y, z) => MOONS.some(m => x * m.x + y * m.y + z * m.z < 0.02);
export function trim(fixed, { picture = true } = {}) {
  const p = fixed.mesh.geometry.attributes.position.array, Index = fixed.full.constructor, keep = (from, start, count, test, out) => {
    for (let q = start; q < start + count; q += 3) { const i = from[q] * 3, j = from[q + 1] * 3, k = from[q + 2] * 3, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hypot(x, y, z) || 1; if (test(x / l, y / l, z / l, p[i + 1], p[i + 2])) out.push(from[q], from[q + 1], from[q + 2]); } return out;
  };
  if (picture) { const all = []; fixed.ranges = fixed.ranges.map(({ start, count }) => { const from = all.length; keep(fixed.full, start, count, seen, all); return { start: from, count: all.length - from }; }); fixed.full = Index.from(all); fixed.mesh.geometry.setIndex(new T.BufferAttribute(fixed.full.slice(), 1)); }
  if (fixed.cast) { const g = fixed.cast.geometry, ix = g.index.array; g.setIndex(new T.BufferAttribute(Index.from(keep(ix, 0, ix.length, casts, [])), 1)); }
  return fixed;
}
// Draws only the stretches of a Fixed that can be in the picture. That sends nothing to the graphics chip: the triangles are sorted once, and before each picture
// a range is picked, from the first thing in sight to the last.
//   order: [piece, how] for every piece. 1: cut into slices, sorted from north to south. 0: kept whole, so that show() can take it out; it goes in among the slices, by where its middle is.
//          -1: always in sight, so it comes before everything else in the first column. So do the few triangles more than 2 m long, such as those of the town walls, or their slices would hardly ever be out of sight.
//   edges: where everything is cut into columns first, from west to east. An upright phone sees a strip of town barely 12 m wide, and need not pay for the gardens on either side of it.
//          Every column is a mesh on the same corners, and costs a draw only while something in it is in sight.
//   above: also make the lighter town for the planning map: from that far up nothing shows but what faces the sky, and the biggest walls.
const F = new T.Frustum(), PV = new T.Matrix4(), SLICE = 1, LONG = 2, aim = c => F.setFromProjectionMatrix(PV.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
export const highUp = c => !!c.isPerspectiveCamera && c.projectionMatrix.elements[5] < c.position.y * 0.07;         // a metre of ground takes up less than 7% of half the picture
// A piece in boxes of its own, one for every two metres of it. The box round a whole house with a sign on an arm is mostly air, and would call the house seen long before any of it is.
const NOOK = 2;
function boxesOf(p, l) {
  const all = new Map(); for (let q = 0; q < l.length; q += 3) { const [i, j, k] = [l[q] * 3, l[q + 1] * 3, l[q + 2] * 3], key = [0, 1, 2].map(a => Math.floor((p[i + a] + p[j + a] + p[k + a]) / 3 / NOOK)).join(); let b = all.get(key); if (!b) all.set(key, b = new T.Box3()); for (const n of [i, j, k]) b.expandByPoint(P.set(p[n], p[n + 1], p[n + 2])); }
  return [...all.values()].map(b => b.expandByScalar(0.15));
}
export function inSight(fixed, order, { edges = [], above = false } = {}) {
  const mesh = fixed.mesh, g = mesh.geometry, p = g.attributes.position.array, { full, ranges } = fixed, Index = full.constructor, cols = [...edges, 0].map(() => []), side = x => edges.filter(e => x >= e).length, away = new Set();
  const add = (c, z, l, piece) => { const box = new T.Box3(); for (const i of l) box.expandByPoint(P.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); box.getCenter(P); cols[c ?? side(P.x)].push({ z: z ?? P.z, l, piece, box: box.expandByScalar(0.15), parts: boxesOf(p, l) }); };      // leaves sway a little
  const always = order.some(([, how]) => how < 0) && []; for (const [i, how] of order) {
    const { start, count } = ranges[i], l = full.subarray(start, start + count); if (how < 1) { add(how ? 0 : null, how ? -1e9 : null, l, i); continue; }
    const cut = cols.map(() => new Map()); for (let q = 0; q < count; q += 3) { const [i, j, k] = [l[q] * 3, l[q + 1] * 3, l[q + 2] * 3], c = cut[side((p[i] + p[j] + p[k]) / 3)], south = max(p[i + 2], p[j + 2], p[k + 2]), z = Math.floor(south / SLICE); if (always && south - min(p[i + 2], p[j + 2], p[k + 2]) > LONG) { always.push(l[q], l[q + 1], l[q + 2]); continue; } if (!c.has(z)) c.set(z, []); c.get(z).push(l[q], l[q + 1], l[q + 2]); } cut.forEach((m, c) => m.forEach((l, z) => add(c, (z + 0.5) * SLICE, l)));
  }
  if (always?.length) add(0, -1e8, always);
  // One list for each column, end to end. The mesh there was keeps the column with most of the whole pieces; the others get one of their own.
  const all = [], from = [], whole = cols.map(c => c.filter(b => b.piece !== undefined).length), home = whole.indexOf(max(...whole)); fixed.ranges = [];
  for (const c of cols) { from.push(all.length); for (const b of c.sort((a, b) => a.z - b.z)) { b.start = all.length - from.at(-1); if (b.piece !== undefined) fixed.ranges[b.piece] = { start: all.length, count: b.l.length }; for (const i of b.l) all.push(i); b.end = all.length - from.at(-1); b.l = null; } } from.push(all.length);
  if (all.length !== full.length) throw Error('inSight: a piece is missing'); fixed.full = Index.from(all);
  const twin = (name, l, bins) => { const q = new T.BufferGeometry(), m = new T.Mesh(q, mesh.material); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(new T.BufferAttribute(l, 1)); q.boundingSphere = bins.reduce((b, { box }) => b.union(box), new T.Box3()).getBoundingSphere(new T.Sphere()); m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = true; mesh.parent.add(m); return m; };
  const parts = fixed.parts = cols.map((bins, c) => { const l = fixed.full.slice(from[c], from[c + 1]); if (c !== home) return twin(`${mesh.name}, column ${c}`, l, bins); g.setIndex(new T.BufferAttribute(l, 1)); return mesh; });
  const shows = b => F.intersectsBox(b.box) && b.parts.some(q => F.intersectsBox(q)), range = l => { let a = 0, b = l.length; while (a < b && !shows(l[a])) a++; while (b > a && !shows(l[b - 1])) b--; return a < b ? [l[a].start, l[b - 1].end - l[a].start] : [0, 0]; };
  parts.forEach((m, c) => { m.onBeforeRender = (r, s, camera) => { aim(camera); m.geometry.setDrawRange(...range(cols[c])); }; });
  fixed.show = (i, on) => { const { start, count } = fixed.ranges[i], c = from.findLastIndex(f => f <= start), ix = parts[c].geometry.index, at = start - from[c]; if (on) { ix.array.set(fixed.full.subarray(start, start + count), at); away.delete(i); } else { ix.array.fill(0, at, at + count); away.add(i); } ix.addUpdateRange(at, count); ix.needsUpdate = true; };
  if (above) { fixed.above = twin(`${mesh.name}, from above`, Index.from(flat(p, all)), cols.flat()); fixed.above.layers.mask = 0; } if (parts.length < 2 && !above) return fixed;
  // Which of them this picture needs is settled before three.js makes its list. They step out by layer, since others switch `visible`. The lighter town has every house in it, so while one is see-through it has to wait.
  const scene = mesh.parent, before = scene.onBeforeRender; fixed.look = camera => { const high = above && !away.size && highUp(camera); aim(camera); parts.forEach((m, c) => { m.layers.mask = !high && range(cols[c])[1] ? 1 : 0; }); if (above) fixed.above.layers.mask = high ? 1 : 0; };
  scene.onBeforeRender = (r, s, camera, to) => { before.call(scene, r, s, camera, to); fixed.look(camera); }; return fixed;
}
// What is left of a list of triangles when it is only seen from high above: whatever faces up and is wider than 5 cm, and the broad walls, which lean into view toward the edges of the map.
function flat(p, l) {
  const out = []; for (let q = 0; q < l.length; q += 3) { const i = l[q] * 3, j = l[q + 1] * 3, k = l[q + 2] * 3, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2], y = uz * vx - ux * vz, area = hypot(uy * vz - uz * vy, y, ux * vy - uy * vx), up = y / area; if (up > 0.1 && area > 0.005 || up > -0.05 && area > 0.4) out.push(l[q], l[q + 1], l[q + 2]); } return out;
}
// Letters on a grid two wide and four high: [x, y, x, y] for each stroke.
const LETTERS = {
  A: [[0, 0, 1, 4], [1, 4, 2, 0], [0.5, 1.4, 1.5, 1.4]], B: [[0, 0, 0, 4], [0, 4, 1.4, 4], [0, 2.1, 1.5, 2.1], [0, 0, 1.5, 0], [1.75, 2.5, 1.55, 3.7], [1.8, 0.35, 1.8, 1.75]], C: [[0, 0.5, 0, 3.5], [0.3, 4, 1.9, 4], [0.3, 0, 1.9, 0]], D: [[0, 0, 0, 4], [0, 4, 1.4, 4], [0, 0, 1.4, 0], [1.85, 0.6, 1.85, 3.4]],
  E: [[0, 0, 0, 4], [0, 4, 1.8, 4], [0, 2, 1.4, 2], [0, 0, 1.8, 0]], G: [[0, 0.5, 0, 3.5], [0.3, 4, 1.9, 4], [0.3, 0, 1.9, 0], [1.9, 0, 1.9, 1.7], [1.1, 1.7, 1.9, 1.7]], H: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]], I: [[0, 0, 0, 4]], O: [[0, 0.5, 0, 3.5], [0.4, 4, 1.6, 4], [2, 0.5, 2, 3.5], [0.4, 0, 1.6, 0]],
  R: [[0, 0, 0, 4], [0, 4, 1.4, 4], [0, 2, 1.4, 2], [1.8, 2.4, 1.8, 3.6], [0.8, 2, 1.95, 0]], S: [[0.2, 4, 1.9, 4], [0, 2.5, 0, 3.6], [0.3, 2.1, 1.7, 1.9], [2, 0.4, 2, 1.5], [0.1, 0, 1.8, 0]], U: [[0, 0.5, 0, 4], [2, 0.5, 2, 4], [0.4, 0, 1.6, 0]],
}, WIDTH = { I: 0.2 };
export const tau = TAU, mix = lerp, rows = (len, step) => max(1, ceil(len / step));
