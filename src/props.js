// The things about town that move or burn: the lanterns' light, the hands of the town clock, the cheese in the two stores, and the Great Wheel.
import * as T from 'three';
import { Builder, GOLD } from './geom.js';
import { Kit } from './kit.js';
import { Stage } from './batch.js';
import { town, refreshGlow, LIGHT } from './paint.js';
import { STORES, HOME, LAMPS, LAMP_Y } from './config.js';

const { PI, sin, cos, min, max, abs, floor, exp } = Math, WHITE = new T.Color(0xffffff), OUT = new T.Color(0x241a48), near = new T.Sphere();

// Whether shadows fall on the cheese wheels, the great one too.
export const SHADED_WHEELS = true;

// The paint for everything in town that moves, in one draw: cogs, traps, wheels.
export const things = stage => stage.paint('things', town, { receive: true });

// A wheel of cheese lying down, its middle at (x, y, z): rounded shoulders, a waxed band and a few holes with a lip.
export function cheeseWheel(b, x, y, z, r, h, rot = 0, color = GOLD) {
  new Kit(b).at(x, y - h / 2, z, rot, k => {
    const c = min(h * 0.24, r * 0.2); k.of('cheese', color).turn(0, 0, 0, [[r - c, 0], [r, c], [r, h - c], [r - c, h], [0, h + 0.003]], 14, { hard: 0.55, low: 0.78, high: 1.1 }); k.of('cheese', 0xd8501a).turn(0, 0, 0, [[r + 0.004, h * 0.34], [r + 0.014, h * 0.38], [r + 0.014, h * 0.62], [r + 0.004, h * 0.66]], 14, { hard: 0.2 });
    for (let i = 0; i < 4; i++) { const a = i * 1.7, q = r * (0.17 - i * 0.022), X = sin(a) * r * 0.52, Z = cos(a) * r * 0.52; k.of('cheese', color).turn(X, h, Z, [[q * 1.35, 0], [q, 0.016]], 7, { low: 1, high: 1.3 }); k.of('plain', 0x9a4c10).turn(X, h, Z, [[q, 0.016], [0, 0.006]], 7, { low: 1, high: 0.4 }); }
  });
}

export class Lanterns {
  constructor(scene) {
    // The glass of every lantern, in one draw. Each has its own flame: 0 is out, 1 is burning, more is flaring up.
    this.flames = LAMPS.map(([x, z, out], i) => ({ x: x + (out || 0) * 0.35, y: LAMP_Y, z, lit: true, level: 1, seed: i * 2.4, flare: 0 }));
    // It is brightest round the flame, and dims toward the foot and the lid.
    const pane = new T.CylinderGeometry(0.2, 0.145, 0.42, 6, 4), heat = new Float32Array(pane.attributes.position.count * 3); for (let i = 0; i < heat.length; i += 3) { const y = pane.attributes.position.getY(i / 3) / 0.21, k = 0.42 + 0.95 * Math.exp(-((y + 0.12) ** 2) * 3.4); heat[i] = k; heat[i + 1] = k * (0.86 + 0.14 * k); heat[i + 2] = k * (0.66 + 0.3 * k); } pane.setAttribute('color', new T.BufferAttribute(heat, 3));
    this.glass = new T.InstancedMesh(pane, new T.MeshBasicMaterial({ vertexColors: true }), LAMPS.length); this.glass.name = 'lantern glass'; this.glass.frustumCulled = false;
    const M = new T.Matrix4(); this.flames.forEach((f, i) => { this.glass.setMatrixAt(i, M.makeTranslation(f.x, f.y, f.z)); this.glass.setColorAt(i, WHITE); }); scene.add(this.glass);
    // The glow in the air round each flame: soft discs that face the camera, one draw for all of them.
    const quad = new T.PlaneGeometry(1, 1), hm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uLamp: LIGHT.uLamp }, vertexShader: `
      attribute vec4 lamp; varying vec2 vP; varying float vK; void main() { vP = position.xy * 2.; vK = lamp.w;
        vec4 p = viewMatrix * vec4(lamp.xyz, 1.); p.xy += position.xy * (2.1 + .5 * lamp.w); p.z += .35; gl_Position = projectionMatrix * p; }`, fragmentShader: `
      varying vec2 vP; varying float vK; uniform vec3 uLamp; void main() { float r = 1. - min(length(vP), 1.); gl_FragColor = vec4(uLamp * (r * r * .34 + pow(r, 7.) * 1.1) * vK, 1.);
        #include <colorspace_fragment>
      }` });
    const hg = new T.InstancedBufferGeometry(); hg.index = quad.index; hg.setAttribute('position', quad.attributes.position); this.air = new T.InstancedBufferAttribute(new Float32Array(LAMPS.length * 4), 4); hg.setAttribute('lamp', this.air); hg.instanceCount = LAMPS.length;
    this.flames.forEach((f, i) => this.air.setXYZW(i, f.x, f.y, f.z, 1)); this.halos = new T.Mesh(hg, hm); this.halos.name = 'lantern halos'; this.halos.frustumCulled = false; this.halos.renderOrder = 1; scene.add(this.halos);
    this.glowAt = 0; this.levels = new Float32Array(LAMPS.length); this.tint = new T.Color(); this.clock = new Clock(scene, Stage.of(scene));
  }
  // Flicker, and redraw the light map about 30 times a second. beat: 0 to 1 through each beat; the town breathes with it. leak: how far the morning has come.
  burn(dt, t, beat, lamps, moving, leak) {
    this.clock.tick(dt, t, beat);
    const pulse = 1 + 0.07 * (1 - beat) ** 3, dim = LIGHT.uLampK.value * (1 - 0.7 * min(1, leak)); LIGHT.uTime.value = t;
    this.flames.forEach((f, i) => {
      const s = lamps && lamps[i], lit = s ? s.lit : true; if (lit && !f.lit) f.flare = 0.7; f.lit = lit; f.flare = max(0, f.flare - dt * 1.4);
      const wind = 0.92 + 0.06 * sin(t * 7.3 + f.seed) * sin(t * 4.1 + f.seed * 2) + 0.04 * sin(t * 17 + f.seed * 3); f.level += ((lit ? wind * pulse + f.flare : 0) - f.level) * min(1, dt * (lit ? 14 : 9));
      this.levels[i] = f.level; this.tint.copy(LIGHT.uLamp.value).lerp(WHITE, 0.45).multiplyScalar(0.25 + 0.95 * min(1.3, f.level)); if (f.level < 0.25) this.tint.lerp(OUT, 1 - f.level * 4); this.glass.setColorAt(i, this.tint); this.air.setW(i, min(1.6, f.level) * dim);
    });
    this.glass.instanceColor.needsUpdate = this.air.needsUpdate = true;
    if ((this.glowAt -= dt) <= 0) { this.glowAt = 1 / 31; refreshGlow(this.levels, moving); }
  }
}

// ---------- the town clock ----------
// The middle of the glass of every clock face, [x, y, z], which way it looks, and how wide it is. town.js builds the faces round them.
export const DIALS = [[0, 7.72, -17.13, 0, 1.2], [16, 6.74, 17.47, 0, 1.22], [14.03, 6.74, 15.5, -PI / 2, 1.22]];
export const PENDULUM = [16, 4.52, 17.34], BELL = [16, 10.62, 15.5], BRAZIERS = [[HOME[0] - 1.5, 0.98, HOME[1] - 1.36], [HOME[0] + 1.5, 0.98, HOME[1] - 1.36]];
// Five hours of night: at nightfall the hour hand stands at VII, and when both hands meet under the golden sun at XII it is dawn. The town keeps time at two beats a second,
// so on a night of 150 seconds the minute hand ticks one minute further with every beat. The moon says how late it is (setMoon in world.js).
const HOURS = 5, TURN = PI * 2, EVENING = 20 - 38 * 0.12;
class Clock {
  constructor(scene, stage) {
    this.moon = scene.children.find(o => o.isDirectionalLight); this.stage = stage; this.n = 0; this.last = 0; this.free = 0; this.at = this.goal = -HOURS * TURN; this.speed = 0; this.ring = 0; this.beats = 0; this.time = 0;
    // The hands, on a face one metre wide: dark, so that they stand out against the light, on a gilt plate that shows as a rim. The hour hand ends in a wedge of cheese, the minute hand in a spear.
    const hand = (blade, tip, tail, z, hole) => { const b = new Builder(), k = new Kit(b, 3), big = (l, e) => { const x = l.reduce((n, p) => n + p[0], 0) / l.length, y = l.reduce((n, p) => n + p[1], 0) / l.length; return l.map(([u, v]) => [u + Math.sign(u - x) * e, v + Math.sign(v - y) * e]); };
      for (const l of [blade, tip]) { k.of('gilt', 0xd98a1c).cut(big(l, 0.016), z, 0.028, { c: 0.008 }); k.of('plain', 0x1c0d30).cut(l, z + 0.028, 0.03, { c: 0.012 }); } k.at(0, tail, z, 0, () => k.of('plain', 0x1c0d30).turn(0, 0, 0, [[0.075, 0], [0.075, 0.05], [0.045, 0.062], [0, 0.062]], 9), PI / 2); if (hole) for (const [x, y, r] of hole) k.at(x, y, z + 0.0585, 0, () => k.of('gilt', 0xffc04a).turn(0, 0, 0, [[r, 0], [0, 0.004]], 7), PI / 2); return b; };
    const hour = hand([[-0.042, -0.2], [0.042, -0.2], [0.03, 0.34], [-0.03, 0.34]], [[-0.13, 0.33], [0.13, 0.33], [0, 0.66]], -0.2, 0.05, [[-0.025, 0.4, 0.03], [0.04, 0.45, 0.022], [0, 0.53, 0.018]]), minute = hand([[-0.032, -0.28], [0.032, -0.28], [0.018, 0.66], [-0.018, 0.66]], [[0, 0.98], [-0.07, 0.72], [0, 0.62], [0.07, 0.72]], -0.28, 0.115);
    const boss = new Kit(minute, 5); boss.at(0, 0, 0.12, 0, () => boss.of('gold', GOLD).turn(0, 0, 0, [[0.1, 0], [0.1, 0.05], [0.06, 0.085], [0, 0.095]], 10, { hard: 0.4 }), PI / 2);
    // A pendulum with a wheel of cheese for a bob, and the great bell, each hanging from where it turns.
    const pen = new Builder(), p = new Kit(pen, 7); p.of('gilt', 0xc9811f).block(0, -0.72, 0, 0.055, 1.44, 0.04, { c: 0.01 }); p.at(0, -1.55, 0, 0, () => { p.of('cheese', GOLD).turn(0, 0, 0, [[0.29, -0.07], [0.31, -0.03], [0.31, 0.03], [0.29, 0.07], [0, 0.085]], 16, { hard: 0.6 }); p.of('wax', 0xc01530).turn(0, 0, 0, [[0.225, 0.074], [0.2, 0.094], [0.17, 0.08]], 16, { hard: 0.2 }); }, PI / 2);
    const bell = new Builder(), k = new Kit(bell, 9); k.of('brass', 0xd08a24).turn(0, 0, 0, [[0.72, -1.16], [0.7, -1.08], [0.56, -0.92], [0.42, -0.5], [0.36, -0.22], [0.2, -0.08], [0, -0.06]], 14, { hard: 0.45 }).turn(0, 0, 0, [[0.6, -0.96], [0.63, -0.91], [0.55, -0.88]], 14, { hard: 0.2 }); k.of('plain', 0x24123a).turn(0, 0, 0, [[0, -1.1], [0.69, -1.14]], 14); k.of('iron', 0x2b1a40).turn(0, -1.3, 0, [[0, 0], [0.12, 0.09], [0, 0.22]], 7).block(0, 0.02, 0, 0.9, 0.16, 0.16, { c: 0.03 });
    // Flames for the braziers at the Great Wheel: three tongues, one inside the other.
    const fire = new Builder(), f = new Kit(fire, 11); for (const [x, z, r, h, c] of [[0, 0, 0.17, 0.5, [1.9, 0.62, 0.1]], [0.05, 0.1, 0.11, 0.34, [2.3, 1.3, 0.36]], [-0.08, 0.06, 0.08, 0.26, [2.2, 0.9, 0.16]]]) { f.of('glass').c.setRGB(1 + c[0], 1 + c[1], 1 + c[2]); f.turn(x, 0, z, [[r * 0.5, 0], [r, h * 0.24], [r * 0.6, h * 0.58], [0, h]], 6, { low: 1, high: 1, hard: -1 }); }
    this.paint = things(stage); const shape = b => { const geo = b.build(); return this.paint.shape([{ geo }]); }; this.hour = shape(hour); this.minute = shape(minute); this.pendulum = shape(pen); this.bell = shape(bell); this.fire = shape(fire); this.joints = stage.room(DIALS.length * 2 + 2 + BRAZIERS.length); stage.players.push(this);
  }
  // beat: 0 to 1 through each beat of the music.
  tick(dt, t, beat) {
    this.time = t; const on = beat < this.last - 0.02, x = this.moon.position.x, evening = abs(x - EVENING) < 1e-9; this.last = beat; if (on) this.n++; this.beats = this.n + beat;
    // Before the night begins the clock simply runs.
    if (on) { const was = this.goal; if (evening) this.goal += TURN / 60; else this.goal = -HOURS * TURN * max(0, (x + 18) / 38); if (abs(this.goal - this.at) > 1.2) { this.at = this.goal; this.speed = 0; } else if (floor(this.goal / TURN) !== floor(was / TURN) || this.goal === 0 && was < 0) this.ring = 1; if (this.goal > 0) { this.goal -= TURN * HOURS; this.at -= TURN * HOURS; } }
    const h = min(dt, 0.03); this.speed += ((this.goal - this.at) * 900 - this.speed * 32) * h; this.at += this.speed * h; this.ring *= exp(-dt * 0.55);          // it jumps, and trembles a little as it lands
  }
  draw(stage) {
    const { paint, joints } = this, m = this.m ||= new T.Matrix4(), p = this.p ||= new T.Vector3(), q = this.q ||= new T.Quaternion(), s = this.s ||= new T.Vector3(), e = this.e ||= new T.Euler(); let j = joints;
    const put = (shape, x, y, z, ry, rz, sx, sy = sx) => { stage.move(j, m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry, rz, 'YXZ')), s.set(sx, sy, sx)), WHITE); paint.put(shape, j); };
    for (const [x, y, z, ry, R] of DIALS) { if (stage.sees(x, y, z, R * 1.1)) { put(this.hour, x, y, z, ry, -this.at / 12, R); j++; put(this.minute, x, y, z, ry, -this.at, R); j++; } else j += 2; }
    if (stage.sees(PENDULUM[0], PENDULUM[1] - 1, PENDULUM[2], 1.2)) put(this.pendulum, ...PENDULUM, 0, 0.2 * cos(this.beats * PI), 1); j++;
    if (stage.sees(BELL[0], BELL[1] - 0.7, BELL[2], 1)) put(this.bell, ...BELL, 0.5, 0.42 * this.ring * sin(this.time * 5.2), 1); j++;
    BRAZIERS.forEach(([x, y, z], i) => { if (stage.sees(x, y + 0.3, z, 0.5)) { const t = this.time * 9 + i * 4; put(this.fire, x, y, z, this.time * 1.7 + i, 0.09 * sin(t * 0.7), 1 + 0.08 * sin(t * 1.3), 1 + 0.2 * sin(t) * sin(t * 0.61 + 1)); } j++; });
  }
}

// Wheels of cheese in the stores, in cats' paws and in the street. Whoever places them uses it like an InstancedMesh: setMatrixAt(), then count.
export class Wheels {
  constructor(stage, cap = 90) {
    const w = new Builder(); cheeseWheel(w, 0, 0, 0, 0.42, 0.34);
    const geo = this.geo = w.build(); geo.computeBoundingSphere(); this.paint = things(stage); this.shape = this.paint.shape([{ geo }]); this.dark = stage.shadows.moving.shape([{ geo }]);
    this.stage = stage; this.first = stage.room(cap); this.balls = new Float32Array(cap * 4); this.count = 0; this.instanceMatrix = { needsUpdate: false }; stage.players.push(this);
  }
  setMatrixAt(i, m) { this.stage.move(this.first + i, m, WHITE, SHADED_WHEELS); near.copy(this.geo.boundingSphere).applyMatrix4(m); near.center.toArray(this.balls, i * 4); this.balls[i * 4 + 3] = near.radius; }
  draw(stage) {
    const b = this.balls; for (let i = 0, o = 0; i < this.count; i++, o += 4) { stage.shadows.moving.put(this.dark, this.first + i); if (stage.sees(b[o], b[o + 1], b[o + 2], b[o + 3])) this.paint.put(this.shape, this.first + i); }
  }
}
// Position a wheel in one of the two store stacks.
export function storeSlot(i, out) {
  const [x, z] = STORES[i % 2], n = Math.floor(i / 2), layer = Math.floor(n / 8), k = n % 8;
  return out.set(x - 1.2 + (k % 4) * 0.82, 0.45 + layer * 0.36, z - 0.45 + Math.floor(k / 4) * 0.9);
}

const SIZE = new T.Vector3(2.1, 2.6, 2.1);
export class GreatWheel {
  constructor(scene, stage) {
    // The pride of the town: a wheel taller than anyone in it, its rim waxed red between two gold hoops, the town's cat stamped on both faces.
    const g = new Builder(), k = new Kit(g, 5), wide = 0.375;
    k.at(0, 0, 0, 0, () => {
      k.of('cheese', GOLD).turn(0, 0, 0, [[0, -wide], [1.02, -wide], [1.16, -0.35], [1.24, -0.25], [1.25, 0.25], [1.16, 0.35], [1.02, wide], [0, wide]], 26, { hard: 0.6, low: 0.96, high: 1 });
      k.of('wax', 0xd0152f).turn(0, 0, 0, [[1.24, -0.19], [1.272, -0.17], [1.272, 0.17], [1.24, 0.19]], 26, { hard: 0.2, low: 1, high: 1 }); k.of('gold', 0xf8a220); for (const s of [-1, 1]) k.turn(0, s * 0.2, 0, [[1.24, -0.035], [1.28, -0.02], [1.28, 0.02], [1.24, 0.035]], 26, { hard: 0.2, low: 1, high: 1 });
      for (let i = 0; i < 10; i++) { const a = i * PI / 5; k.at(sin(a) * 1.268, 0, cos(a) * 1.268, a, () => k.of('gold', 0xf8a220).cut([[-0.075, 0], [0, -0.1], [0.075, 0], [0, 0.1]], 0, 0.012, { c: 0.01 })); }
    }, 0, PI / 2);
    for (const s of [-1, 1]) k.fine(() => k.at(s * wide, 0, 0, s * PI / 2, () => {
      const ring = (R, w, h, name, color) => k.at(0, 0, 0, 0, () => k.of(name, color).turn(0, 0, 0, [[R + w, 0], [R + w * 0.6, h], [R - w * 0.6, h], [R - w, 0]], 24, { hard: 0.3, low: 0.9, high: 1.1 }), PI / 2); ring(1.03, 0.035, 0.03, 'cheese', 0xe08a1c);
      // The seal: a disc of red wax with a scalloped rim, and on it the town's cat in gold, with eyes, a nose and whiskers.
      k.of('cheese', 0xb01228).cut(Array.from({ length: 24 }, (_, i) => { const q = i * PI / 12, r = i % 2 ? 0.62 : 0.68; return [cos(q) * r, sin(q) * r]; }), 0, 0.03, { c: 0.02, soft: true, low: 0.95, high: 1.05 }); k.at(0, 0, 0.03, 0, () => ring(0.55, 0.022, 0.018, 'cheese', 0xffb52e));
      const gold = () => k.of('cheese', 0xffb52e); gold().cut(Array.from({ length: 14 }, (_, i) => [cos(i * PI / 7) * 0.33, sin(i * PI / 7) * 0.27 - 0.08]), 0.03, 0.04, { c: 0.02, soft: true, low: 0.95, high: 1.1 });
      for (const e of [-1, 1]) { gold().cut([[e * 0.33, -0.02], [e * 0.33, 0.35], [e * 0.05, 0.16]], 0.03, 0.036, { c: 0.02 }); k.of('plain', 0x4a0a18).cut([[e * 0.13 - 0.06, -0.05], [e * 0.13, -0.1], [e * 0.13 + 0.06, -0.05], [e * 0.13, 0.03]], 0.066, 0.01, { c: 0 }); for (const q of [-0.17, -0.11]) k.block(e * 0.25, q, 0.072, 0.17, 0.02, 0.01, { c: 0, faces: 'f', rz: e * (q + 0.13) * -2 }); } k.of('plain', 0x4a0a18).cut([[-0.045, -0.13], [0, -0.18], [0.045, -0.13]], 0.066, 0.01, { c: 0 });
      // Holes round it, each with a lip.
      for (const [a, R, q] of [[0.5, 0.85, 0.12], [1.55, 0.84, 0.08], [2.5, 0.86, 0.11], [3.6, 0.84, 0.13], [4.55, 0.86, 0.08], [5.5, 0.84, 0.12]]) k.at(cos(a) * R, sin(a) * R, 0, 0, () => { k.of('cheese', GOLD).turn(0, 0, 0, [[q * 1.3, 0], [q * 1.05, 0.03], [q, 0.024]], 10, { hard: 0.2, low: 1, high: 1.25 }); k.of('plain', 0xa04a0c).turn(0, 0, 0, [[q, 0.024], [0, 0.006]], 10, { low: 1.1, high: 0.35 }); }, PI / 2);
    }));
    // The group rolls about; what hangs in it turns on its axle. That mesh is only drawn while the wheel is see-through, and otherwise just says where it is.
    const geo = g.build(), mat = town(), ghost = this.ghost = new T.Mesh(geo, mat); ghost.visible = false; ghost.name = 'Great Wheel, see-through'; geo.computeBoundingSphere();
    this.group = new T.Group(); this.group.name = 'Great Wheel'; this.group.add(ghost); this.group.position.set(HOME[0], 1.5, HOME[1]); scene.add(this.group);
    this.paint = things(stage); this.shape = this.paint.shape([{ geo }]); this.dark = stage.shadows.moving.shape([{ geo }]); this.line = stage.lines.shape([{ geo, width: 0.05, color: 0x2a1530 }]); this.joint = stage.room(1); stage.players.push(this);
    // Bella stands behind it for half the night, so it thins out for her like a house does, only less.
    this.fade = { box: new T.Box3(), at: this.group.position, size: SIZE, mats: [mat], ghost, least: 0.42, o: 1 };
  }
  draw(stage) {
    const { joint, ghost } = this; stage.move(joint, ghost.matrixWorld, WHITE, SHADED_WHEELS); stage.shadows.moving.put(this.dark, joint); if (ghost.visible) return;
    near.copy(ghost.geometry.boundingSphere).applyMatrix4(ghost.matrixWorld); if (!stage.sees(near.center.x, near.center.y, near.center.z, near.radius + 0.05)) return;
    this.paint.put(this.shape, joint); if (stage.ink) stage.lines.put(this.line, joint);
  }
}
