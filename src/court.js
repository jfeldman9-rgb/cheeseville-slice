// The court: a flat cobbled turntable let into the street, and the four cogs that drive it. Only its brass gate stands up, and that is knee high and see-through.
import * as T from 'three';
import { Builder, G, GOLD, BRASS, ROOF2, GAP } from './geom.js';
import { street } from './paint.js';
import { SHOW } from './mat-street.js';
import { Fixed } from './batch.js';
import { things } from './props.js';
import { ARC_HALF, ARC_R } from './config.js';

const { PI, sin, cos, hypot, min, max } = Math, COG_AT = 7.62, PITS = [1, 3, 5, 7].map(k => k * PI / 4), M = new T.Matrix4(), RIM = 0.045, HOT = new T.Color(), BIG = new T.Vector3();
const dice = (a, b = 0) => { const v = sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); }, rgb = hex => new T.Color(hex).toArray(), polar = (r, a) => [r * sin(a), r * cos(a)];
// The same three stones as in mat-street.js: slate, violet grey and worn pale. t runs from 0 to 1.
const quarry = t => [[0.07, 0.165, 0.325], [0.054, 0.116, 0.243], [0.108, 0.214, 0.335]].map(([a, b, c]) => { const m = a + (b - a) * min(1, t * 2); return m + (c - m) * max(0, t * 2 - 1); });

// ---------- cut shapes ----------
// One block with a flat top and a bevelled rim. corners: [x, z] going round at its foot; rim: how far in the top starts. Its normals lean outward along the rim, so light
// rolls over the edge as if it were round. own: the block's number, 0 to 1, which gives it its own face in mat-street.js. low: how open its foot is to the sky.
export function block(b, color, corners, rim, y0, y1, { own = 0, low = 0.15, top = null } = {}) {
  const h = b.main, first = h.pos.length / 3, n = corners.length, [, metal, smooth] = b.stuff; let area = 0; corners.forEach(([x, z], i) => { const [u, w] = corners[(i + 1) % n]; area += x * w - u * z; }); const c = area > 0 ? [...corners].reverse() : corners, s = [];
  const dome = metal ? 0.42 : 0.22;            // metal is polished round, so its top catches light like a bar and not like a sheet
  // Every side moves in by `rim`; the corners of the top are where they meet.
  for (let i = 0; i < n; i++) { const [ax, az] = c[(i + n - 1) % n], [x, z] = c[i], [bx, bz] = c[(i + 1) % n], l = hypot(x - ax, z - az), m = hypot(bx - x, bz - z), p = [(z - az) / l, -(x - ax) / l], q = [(bz - z) / m, -(bx - x) / m], k = 1 + p[0] * q[0] + p[1] * q[1], ox = (p[0] + q[0]) / k, oz = (p[1] + q[1]) / k; s.push([x, z, ox, oz]); }
  const put = (x, y, z, nx, nz, open) => { const l = hypot(nx, 1, nz); h.pos.push(Math.fround(x), Math.fround(y), Math.fround(z)); h.nor.push(nx / l, 1 / l, nz / l); h.col.push(...color); h.look.push(own * 250 | 0, metal * 255 | 0, smooth * 255 | 0, open * 255 | 0); };
  s.forEach(([x, z, ox, oz], i) => { const [tx, tz] = top ? (area > 0 ? [...top].reverse() : top)[i] : [x + ox * rim, z + oz * rim]; put(tx, y1, tz, -ox * dome, -oz * dome, 1); }); s.forEach(([x, z, ox, oz]) => put(x, y0, z, -ox * 1.25, -oz * 1.25, low));
  for (let i = 1; i < n - 1; i++) h.idx.push(first, first + i, first + i + 1); for (let i = 0; i < n; i++) { const j = (i + 1) % n; h.idx.push(first + i, first + n + i, first + n + j, first + i, first + n + j, first + j); }
}
const wedge = (r0, r1, a0, a1, gap) => [polar(r0, a0 + gap / r0), polar(r0, a1 - gap / r0), polar(r1, a1 - gap / r1), polar(r1, a0 + gap / r1)], round = (x, z, r, n, turn = 0) => Array.from({ length: n }, (_, i) => [x + r * sin(i * 2 * PI / n + turn), z + r * cos(i * 2 * PI / n + turn)]);
// A flat ring with both rims bevelled.
function hoop(b, color, r0, r1, y0, y1, rim = 0.03, n = 96) {
  const h = b.main, first = h.pos.length / 3, [, metal, smooth] = b.stuff; for (let i = 0; i < n; i++) { const a = i * 2 * PI / n, s = sin(a), c = cos(a); for (const [r, y, out, open] of [[r0, y0, -1.2, 0.15], [r0 + rim, y1, -0.7, 1], [r1 - rim, y1, 0.7, 1], [r1, y0, 1.2, 0.15]]) { const l = hypot(out, 1); h.pos.push(Math.fround(r * s), y, Math.fround(r * c)); h.nor.push(out * s / l, 1 / l, out * c / l); h.col.push(...color); h.look.push(0, metal * 255 | 0, smooth * 255 | 0, open * 255 | 0); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const p = first + i * 4 + k, q = first + (i + 1) % n * 4 + k; h.idx.push(p, p + 1, q + 1, p, q + 1, q); }
}
const teeth = (b, color, n, r0, r1, wide, y0, y1, turn = 0) => { for (let i = 0; i < n; i++) { const a = i * 2 * PI / n + turn, w = PI / n * wide; block(b, color, [polar(r0, a - w), polar(r0, a + w), polar(r1, a + w * 0.62), polar(r1, a - w * 0.62)], 0.028, y0, y1); } };

// A ring of kerb stones, broken where the cogs sit in the street, and a collar of small ones round each cog. They do not turn, so ground.js draws them.
export function kerb(b) {
  b.of('stone'); for (let i = 0; i < 64; i++) { const a = (i + 0.5) / 64 * PI * 2; if (PITS.some(p => Math.abs(Math.atan2(sin(PI / 2 - p - a), cos(PI / 2 - p - a))) < 0.18)) continue; block(b, quarry(i % 2 ? 0.62 : 0.8), wedge(6.46, 7, a - PI / 64, a + PI / 64, 0.012), 0.05, 0.004, 0.085 + 0.018 * dice(i), { own: dice(i, 3) }); }
  PITS.forEach((p, k) => {
    const x = cos(p) * COG_AT, z = sin(p) * COG_AT; b.of('plain').add(G.disc, GAP, x, 0.005, z, 1.42, 0.03, 1.42); b.of('stone');
    for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2, at = polar(1.58, a); if (hypot(x + at[0], z + at[1]) > 6.86) block(b, quarry(i % 2 ? 0.5 : 0.74), wedge(1.38, 1.78, a - PI / 20, a + PI / 20, 0.012).map(([u, v]) => [x + u, z + v]), 0.045, 0.004, 0.09 + 0.02 * dice(i, k), { own: dice(i, k + 9) }); }
  });
}
// The turning floor. Stones are cut to fit between four brass spokes: [from, to, stones in a quarter, tone].
const COURSES = [[1.2, 1.73, 3, 0.66], [1.77, 2.31, 4, 0.36], [2.57, 3.09, 5, 0.52], [3.13, 3.65, 7, 0.3], [3.69, 4.22, 8, 0.56], [4.61, 5.11, 9, 0.34], [5.15, 5.66, 10, 0.54]], SPOKE = 0.105;
// b holds what lies flat, gate what stands up.
function floor() {
  const b = new Builder(), brass = rgb(BRASS), dark = rgb(0x9a5f14), gold = rgb(GOLD); b.add(G.disc, GAP, 0, 0, 0, 6.42, 0.03, 6.42); b.of('stone');
  COURSES.forEach(([r0, r1, n, tone], k) => { for (let q = 0; q < 4; q++) {
    // Every other course starts with half a stone, so that no joint runs on into the next.
    const off = (SPOKE + 0.012) / ((r0 + r1) / 2), from = PI / 4 + q * PI / 2 + off, wide = PI / 2 - 2 * off, cuts = k % 2 ? [0, ...Array.from({ length: n }, (_, i) => i + 0.5), n] : Array.from({ length: n + 1 }, (_, i) => i), at = cuts.map((c, i) => from + wide * (c + (i && i < cuts.length - 1 ? 0.16 * (dice(i + q * 40, k) - 0.5) : 0)) / n);
    for (let i = 0; i < at.length - 1; i++) { const own = dice(i + q * 31, k + 5); block(b, quarry(min(1, max(0, tone + 0.34 * (own - 0.5) + (k === 4 && i % 2 ? 0.2 : 0)))), wedge(r0, r1, at[i], at[i + 1], 0.02), RIM, 0.012, 0.055 + 0.02 * dice(i, q + k * 7), { own }); }
  } });
  // Brass: two inlaid rings, four riveted spokes, twelve studs that show how far it has turned (it goes 30 degrees at a time), and the ring gear that the four cogs drive.
  b.of('brass'); hoop(b, brass, 2.35, 2.53, 0.012, 0.074); hoop(b, brass, 4.26, 4.57, 0.012, 0.074); hoop(b, brass, 5.7, 6.16, 0.012, 0.062, 0.03, 120); teeth(b, brass, 36, 6.08, 6.4, 0.6, 0.012, 0.066, PI / 36);
  for (let j = 0; j < 36; j++) { const a = j * PI / 18; b.of(j % 2 ? 'polished' : 'worn'); block(b, j % 2 ? gold : dark, wedge(5.79, 6.07, a - PI / 36, a + PI / 36, 0.022), 0.022, 0.058, 0.082); }
  b.of('brass'); for (let j = 0; j < 4; j++) { const a = j * PI / 2 + PI / 4, s = sin(a), c = cos(a), to = (u, v) => [u * s + v * c, u * c - v * s]; block(b, brass, [to(1.02, -SPOKE), to(5.74, -SPOKE), to(5.74, SPOKE), to(1.02, SPOKE)], 0.026, 0.012, 0.08); b.of('polished'); for (let i = 0; i < 9; i++) { const [x, z] = to(1.3 + i * 0.52, 0); block(b, gold, round(x, z, 0.048, 7), 0.02, 0.078, 0.1, { low: 0.4 }); } b.of('brass'); }
  b.of('polished'); for (let j = 0; j < 12; j++) { const [x, z] = polar(4.415, j * PI / 6 + PI / 12); block(b, gold, round(x, z, 0.105, 10), 0.035, 0.072, 0.108, { low: 0.4 }); }
  // In the middle, a cog like a cheese.
  teeth(b, brass, 12, 0.84, 1.1, 0.56, 0.012, 0.084); block(b, gold, round(0, 0, 0.92, 28), 0.05, 0.012, 0.1); hoop(b, brass, 0.66, 0.8, 0.098, 0.122, 0.025, 40); block(b, gold, round(0, 0, 0.6, 24), 0.05, 0.098, 0.13);
  b.of('worn'); for (const [x, z, r] of [[0.24, 0.16, 0.17], [-0.27, -0.1, 0.19], [0.08, -0.36, 0.12], [-0.12, 0.33, 0.09]]) b.add(G.cyl, ROOF2, x, 0.124, z, r, 0.02, r);
  // The gate that swings between the cellar and Main Street. At angle 0 it closes the cellar.
  const gate = new Builder();
  for (let i = 0; i <= 12; i++) {
    const a = -ARC_HALF + i * ARC_HALF / 6, x = cos(a) * ARC_R, z = sin(a) * ARC_R;
    gate.of(i % 2 ? 'polished' : 'iron').add(G.box, i % 2 ? GOLD : 0x3a2050, x, 0.1, z, 0.44, 0.13, 0.63, 0, -a); gate.of('brass');
    for (const y of [0.36, 0.72]) gate.add(G.box, BRASS, x, y, z, 0.065, 0.065, 0.65, 0, -a);
    if (i % 2) { for (const s of [-1, 1]) gate.add(G.box, 0xb87519, x, 0.54, z, 0.04, 0.04, 0.72, s * 0.52, -a); }
    else { gate.add(G.rod, BRASS, x, 0.48, z, i % 12 ? 0.05 : 0.085, 0.8, i % 12 ? 0.05 : 0.085); gate.add(G.small, 0xffc23e, x, i % 12 ? 0.92 : 1, z, i % 12 ? 0.11 : 0.16); }
  }
  return { b, gate };
}

export class Court {
  constructor(scene, stage) {
    const g = this.group = new T.Group(); g.name = 'court'; scene.add(g);
    const { b, gate } = floor(), whole = new Fixed(); whole.add(gate, { casts: false }); whole.add(b, { casts: false }); this.floor = whole.build(g, 'court floor', street({ vertexColors: true }, 'court'));
    // Its shadow goes in with those of the other things that move.
    this.joint = stage.room(1); this.dark = stage.shadows.moving.shape([{ geo: gate.build() }]);
    // A cog: a toothed ring on five spokes, open between them down to the dark of the pit, bolted to a gilt hub.
    // Its brass is rougher than the floor's: the town's paint would let a lantern beside it burn out on polished metal.
    const c = new Builder().of('brass'), brass = rgb(BRASS); c.stuff = [0, 1, 0.56]; teeth(c, brass, 13, 0.92, 1.22, 0.52, 0.03, 0.12); hoop(c, brass, 0.66, 1, 0.03, 0.135, 0.035, 39); for (let i = 0; i < 5; i++) { const a = i * 2 * PI / 5, s = sin(a), k = cos(a), to = (u, v) => [u * s + v * k, u * k - v * s]; block(c, brass, [to(0.18, -0.1), to(0.72, -0.066), to(0.72, 0.066), to(0.18, 0.1)], 0.026, 0.03, 0.12); }
    c.of('worn'); block(c, rgb(0x9a5f14), round(0, 0, 0.33, 15), 0.04, 0.05, 0.155); c.of('gilt'); block(c, rgb(GOLD), round(0, 0, 0.19, 10), 0.04, 0.15, 0.21); c.of('polished'); for (let i = 0; i < 5; i++) { const [x, z] = polar(0.83, (i + 0.5) * 2 * PI / 5); block(c, rgb(GOLD), round(x, z, 0.05, 6), 0.018, 0.13, 0.156, { low: 0.4 }); }
    this.paint = things(stage); this.cog = this.paint.shape([{ geo: c.build() }]); this.cogs = stage.room(PITS.length); this.stage = stage; stage.players.push(this); this.turn(0);
  }
  turn(angle) { if (this.angle === angle) return; this.angle = angle; this.group.rotation.y = angle; this.place(); }
  // While the town turns, the court lifts a hand's breadth off its bed and trembles, and its four cogs climb out of their pits, dark against the glow under them. Then everything drops back into its lock.
  place() {
    const [heat, grind] = SHOW.sForge.value, up = heat * heat * (3 - 2 * min(1, heat)), quake = grind * 0.006; this.hot = heat; this.group.position.y = 0.035 * min(1, up) + quake * sin(this.angle * 190);
    const dim = min(1, up); HOT.setRGB(1 - 0.48 * dim, 1 - 0.6 * dim, 1 - 0.72 * dim); PITS.forEach((p, i) => this.stage.move(this.cogs + i, M.makeRotationY(-this.angle * 36 / 13 + p + i * 0.24).scale(BIG.setScalar(1 + 0.1 * min(1.2, up))).setPosition(cos(p) * COG_AT, 0.17 * min(1.2, up) + 2 * quake * sin(this.angle * 170 + i * 2), sin(p) * COG_AT), HOT));
  }
  draw(stage) {
    if (SHOW.sForge.value[0] !== this.hot) { this.place(); this.group.updateMatrixWorld(); }
    stage.move(this.joint, this.group.matrixWorld); stage.shadows.moving.put(this.dark, this.joint);
    for (let i = 0; i < PITS.length; i++) if (stage.sees(cos(PITS[i]) * COG_AT, 0, sin(PITS[i]) * COG_AT, 1.4)) this.paint.put(this.cog, this.cogs + i);
  }
}
