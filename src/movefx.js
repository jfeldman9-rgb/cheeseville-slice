// What Bella's moves look like: the slash of a paw swipe, the gold flash of a crown headbutt, the shockwave of a bark and
// the cheese wheel she rides. A few meshes, built once and drawn only while a move is on. No lights and no textures.
import * as T from 'three';
import { Builder, G, outline } from './geom.js';
import { figure } from './paint.js';
import { BARK_REACH, BARK_HALF } from './sim.js';

const { sin, cos, min, max, PI } = Math;
const lerp = (a, b, k) => a + (b - a) * k, swift = t => 1 - (1 - min(1, t)) ** 3;      // quick off the mark, then easing
const INK = 0x2a1346, CREAM = 0xfff6e2, PINK = 0xff8fa8, GOLD = 0xffc53d;
const TRAIL = 1.9, STEPS = 20;                    // radians of slash behind the paw, and how many pieces it is cut into
const SLASH_TIME = 0.34, FLASH_TIME = 0.32, WAVE_TIME = 0.62;
export const RIDE_R = 0.86;                       // the wheel she rolls on; she stands this far above its middle

// Flat shapes with the fade painted into their corners, so none of them needs a texture or a shader of its own.
class Paint {
  constructor() { this.pos = []; this.col = []; this.c = new T.Color(); }
  tri(color, ...points) { const c = this.c.set(color); for (const [x, y, z, a = 1] of points) { this.pos.push(x, y, z); this.col.push(c.r, c.g, c.b, a); } return this; }
  quad(color, a, b, c, d) { return this.tri(color, a, b, c, a, c, d); }
  // A disc or oval lying flat (y is up), or standing up to face the camera.
  oval(color, x, y, rx, ry, { flat = false, mid = 1, rim = 1, n = 14 } = {}) {
    const at = (i, a = rim) => { const k = i / n * PI * 2, u = x + cos(k) * rx, v = y + sin(k) * ry; return flat ? [u, 0, v, a] : [u, v, 0, a]; };
    for (let i = 0; i < n; i++) this.tri(color, flat ? [x, 0, y, mid] : [x, y, 0, mid], at(i), at(i + 1));
    return this;
  }
  get count() { return this.pos.length / 3; }
  build() { return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(this.pos, 3)).setAttribute('color', new T.Float32BufferAttribute(this.col, 4)); }
}

// Three claw marks and a soft blur, curving round to a big paw. Built from the tail forward, so the tail can be held back
// until the paw has travelled that far. +z is ahead of Bella and the paw flies toward +x.
function slash() {
  const p = new Paint(), at = (u, r, a) => { const k = (u - 1) * TRAIL; return [sin(k) * r, 0, cos(k) * r, a]; };
  for (let i = 0; i < STEPS; i++) {
    const u = i / STEPS, v = (i + 1) / STEPS;
    p.quad(PINK, at(u, 0.95, 0), at(v, 0.95, 0), at(v, 2.25, 0.8 * v), at(u, 2.25, 0.8 * u));
    for (const [color, more, strong] of [[INK, 0.05, 0.75], [0xffffff, 0, 1]]) for (const r of [1.25, 1.64, 2.03]) {
      const w = k => (0.125 * k ** 0.6 + more) * (1 - k ** 12), a = k => strong * min(1, k * 1.5);
      p.quad(color, at(u, r - w(u), a(u)), at(v, r - w(v), a(v)), at(v, r + w(v), a(v)), at(u, r + w(u), a(u)));
    }
  }
  const tail = p.count, flat = { flat: true }, toes = [[-0.37, 1.93, 0.17], [-0.135, 2.12, 0.18], [0.135, 2.12, 0.18], [0.37, 1.93, 0.17]];
  for (const [color, more] of [[INK, 0.07], [CREAM, 0]]) { p.oval(color, 0, 1.6, 0.4 + more, 0.36 + more, flat); for (const [x, z, r] of toes) p.oval(color, x, z, r + more, r * 1.15 + more, flat); }
  p.oval(PINK, 0, 1.55, 0.25, 0.2, flat); for (const [x, z, r] of toes) p.oval(PINK, x, z, r * 0.56, r * 0.66, flat);
  return { geo: p.build(), piece: tail / STEPS, tail };
}
// A burst of gold with a crown in the middle of it, turned to face the camera.
function flash() {
  const p = new Paint(), n = 28;
  p.oval(GOLD, 0, 0, 1.7, 1.7, { mid: 0.9, rim: 0, n: 24 });
  // Two spiky stars, gold and then nearly white. Long points and short ones take turns.
  for (const [color, k, gap] of [[0xff9d1c, 1.08, 0], [0xffd23f, 1, 0], [0xfff6cf, 0.62, 1]]) for (let i = 0; i < n; i++) {
    const tip = j => { const a = (j + gap) * 2 * PI / n, l = k * (j % 2 ? 0.6 : j % 4 ? 1.05 : 1.4); return [sin(a) * l, cos(a) * l, 0]; };
    p.tri(color, [0, 0, 0], tip(i), tip(i + 1));
  }
  const crown = (color, dx = 0, dy = 0) => { const at = (x, y) => [(x - 12) * 0.047 + dx, (12.4 - y) * 0.047 + dy, 0]; p.quad(color, at(5, 19), at(7.5, 12), at(16.5, 12), at(19, 19)).tri(color, at(3, 7), at(7.5, 12), at(5, 19)).tri(color, at(7.5, 12), at(12, 4.5), at(16.5, 12)).tri(color, at(16.5, 12), at(21, 7), at(19, 19)); };
  for (let i = 0; i < 8; i++) crown(INK, cos(i * PI / 4) * 0.07, sin(i * PI / 4) * 0.07);
  crown(GOLD); for (const [x, y] of [[-0.42, 0.25], [0, 0.37], [0.42, 0.25]]) p.oval(0xffffff, x, y, 0.06, 0.06, { n: 8 });
  return p.build();
}
// The bark: three curling wavefronts inside a cone, one unit long. It is drawn as wide and as far as the bark really reaches.
function wave() {
  const p = new Paint(), n = 18, at = (i, r, y, a) => { const k = (i / n * 2 - 1) * BARK_HALF; return [sin(k) * r, y, cos(k) * r, a]; };
  for (let i = 0; i < n; i++) {
    p.quad(0x8fdcff, at(i, 0.05, 0, 0.1), at(i + 1, 0.05, 0, 0.1), at(i + 1, 1, 0, 0.3), at(i, 1, 0, 0.3));
    for (const [r, a] of [[0.46, 0.6], [0.73, 0.8], [1, 1]]) {
      p.quad(0x8fdcff, at(i, r - 0.15, 0, 0), at(i + 1, r - 0.15, 0, 0), at(i + 1, r, 0, a * 0.75), at(i, r, 0, a * 0.75));
      p.quad(0x2b4fb8, at(i, r - 0.062, 0, a * 0.8), at(i + 1, r - 0.062, 0, a * 0.8), at(i + 1, r + 0.012, 0, a * 0.8), at(i, r + 0.012, 0, a * 0.8));
      p.quad(0xf4fdff, at(i, r - 0.05, 0, a), at(i + 1, r - 0.05, 0, a), at(i + 1, r, 0, a), at(i, r, 0, a));
      p.quad(0xd9f5ff, at(i, r, 0, a * 0.85), at(i + 1, r, 0, a * 0.85), at(i + 1, r - 0.03, 0.12, 0), at(i, r - 0.03, 0.12, 0));
    }
  }
  for (const s of [0, n]) p.quad(0xf4fdff, at(s, 0.06, 0, 0.9), at(s + (s ? -0.35 : 0.35), 0.06, 0, 0.9), at(s + (s ? -0.35 : 0.35), 1, 0, 0.9), at(s, 1, 0, 0.9));
  return p.build();
}
// A fat wheel of cheese with rounded shoulders and holes all over, so it reads as cheese from behind as well as from the side.
// It has the stores' orange rind. The red band belongs to the Great Wheel.
function rideWheel() {
  const b = new Builder(), R = RIDE_R, flat = [0, 0, PI / 2], round = [[0, 0.5], [0.62, 0.5], [0.84, 0.43], [0.96, 0.28], [1, 0.1]];
  const shape = new T.LatheGeometry([...round.map(([r, y]) => new T.Vector2(r * R, -y)), ...round.reverse().map(([r, y]) => new T.Vector2(r * R, y))], 18);
  b.add(shape, 0xffcb45, 0, 0, 0, 1, 1, 1, ...flat); b.add(G.cyl, 0xff9a1f, 0, 0, 0, R * 1.035, 0.17, R * 1.035, ...flat);
  b.fine = true;
  for (const s of [-1, 1]) {
    b.add(G.cyl, 0xffe58f, s * 0.495, 0, 0, R * 0.6, 0.03, R * 0.6, ...flat);
    for (let i = 0; i < 7; i++) { const a = i * PI * 2 / 7 + (s > 0 ? 0.45 : 0), r = 0.1 + (i * 5 % 3) * 0.035; b.add(G.cyl, 0xa8500c, s * 0.24, cos(a) * R * 0.98, sin(a) * R * 0.98, r, 0.04, r, a); }
    for (const [y, z, r] of [[0.2, 0.16, 0.13], [-0.24, 0.2, 0.1], [0.05, -0.27, 0.12], [-0.22, -0.16, 0.07], [0.33, -0.16, 0.07]]) b.add(G.cyl, 0xa8500c, s * 0.51, y, z, r, 0.03, r, ...flat);
  }
  return b.build();
}

export class MoveFx {
  constructor(scene) {
    this.all = new T.Group(); scene.add(this.all);
    const paint = geo => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true, fog: false })); m.visible = false; m.frustumCulled = false; m.renderOrder = 4; this.all.add(m); return m; };
    const s = slash(); this.cut = s;
    // One slash for each paw, so the second swipe can start while the first is still fading. They share their corners.
    this.slashes = [1, -1].map(side => { const g = new T.BufferGeometry(); for (const k in s.geo.attributes) g.setAttribute(k, s.geo.attributes[k]); return { m: paint(g), side, t: 0, face: 0 }; });
    this.flash = paint(flash()); this.flash.material.depthTest = false; this.flash.renderOrder = 6; this.flashT = 0; this.flashK = 1;
    this.wave = paint(wave()); this.waveT = 0;
    this.ride = new T.Group(); this.ride.visible = false; this.ride.rotation.order = 'YXZ'; this.all.add(this.ride);
    const wheel = rideWheel(), body = new T.Mesh(wheel, figure('wheel')); body.castShadow = true; this.ride.add(body, new T.Mesh(wheel, outline(INK, 0.045)));
    this.x = this.z = this.spin = 0; this.q = new T.Quaternion(); this.e = new T.Euler();
  }
  // Build the shaders ahead of time, so that the first swipe of the night does not stutter.
  warm(renderer, camera, scene) { if (!this.warmed) { this.warmed = true; renderer.compile(this.all, camera, scene); } }
  // First and second hits are the right paw and then the left. The third is the crown, which flashes when it strikes.
  swing(e) { if (e.combo < 3) { const s = this.slashes[e.combo - 1]; s.t = SLASH_TIME; s.face = e.face; } }
  crown(e) { this.flashT = FLASH_TIME; this.flashK = e.n ? 1 : 0.72; this.flash.position.set(e.x + sin(e.face) * 0.7, 1.2, e.z + cos(e.face) * 0.7); }
  bark(e) { this.waveT = WAVE_TIME; this.wave.position.set(e.x, 0.24, e.z); this.wave.rotation.y = e.face; }
  // Where Bella is drawn this frame. `up` runs from 0 to 1 as the wheel swells under her feet.
  follow(x, z, yaw, up, dt) {
    this.x = x; this.z = z; this.ride.visible = up > 0; if (!up) return;
    this.spin = (this.spin + dt * 12.5 / RIDE_R) % (PI * 2); this.ride.position.set(x, RIDE_R * up, z); this.ride.rotation.set(this.spin, yaw, 0); this.ride.scale.setScalar(up);
  }
  hide() { this.ride.visible = false; this.flashT = this.waveT = 0; for (const s of this.slashes) s.t = 0; }
  frame(dt, camera) {
    for (const s of this.slashes) {
      s.t -= dt; const m = s.m; if (!(m.visible = s.t > 0)) continue;
      const f = 1 - s.t / SLASH_TIME, go = swift(f / 0.5), swept = go * 1.95 + f * 0.12;
      m.position.set(this.x, 1.5, this.z); m.scale.set(s.side * (1 + f * 0.06), 1, 1 + f * 0.06);
      m.quaternion.setFromEuler(this.e.set(0, s.face, -0.08 * s.side, 'YZX')).multiply(this.q.setFromEuler(this.e.set(0, s.side * (swept - 1.05), 0)));
      const held = Math.floor((1 - min(1, (swept + 0.35) / TRAIL)) * STEPS) * this.cut.piece; m.geometry.setDrawRange(held, Infinity);
      m.material.opacity = min(1, (1 - f) * 2.4);
    }
    this.flashT -= dt; this.flash.visible = this.flashT > 0;
    if (this.flash.visible) { const f = 1 - this.flashT / FLASH_TIME; this.flash.quaternion.copy(camera.quaternion); this.flash.scale.setScalar(this.flashK * lerp(0.5, 1.05, swift(f * 1.6))); this.flash.material.opacity = min(1, (1 - f) * 2); }
    this.waveT -= dt; this.wave.visible = this.waveT > 0;
    if (this.wave.visible) { const f = 1 - this.waveT / WAVE_TIME; this.wave.scale.setScalar(BARK_REACH * lerp(0.14, 1, 1 - (1 - min(1, f * 1.3)) ** 2)); this.wave.material.opacity = min(1, max(0, 1 - f) * 2.2); }
  }
}
