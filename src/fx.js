// Everything that splashes, flashes, snaps or shakes. Fixed pools only: 256 bits, 32 floor marks, 6 nets, one cheese map.
// The graphics chip moves them; this file only says where and when each one starts.
import * as T from 'three';
import { LIGHT } from './paint.js';
import { BOX } from './glow.js';
import { COURT_R } from './config.js';

const { sin, cos, min, max, PI, hypot, atan2, random } = Math;
export const BITS = 256, MARKS = 32, NETS = 6, STRANDS = 16, MAP_W = 1024, MAP_H = 1365;
const KEPT = ['bella', 'target'];
const quad = new T.PlaneGeometry(2, 2), C = new T.Color();
const between = (a, b) => a + random() * (b - a);

// Buffers that only send the part that changed.
class Pool {
  constructor(n, base, sizes) {
    this.n = n; this.i = 0; this.geo = new T.InstancedBufferGeometry(); this.geo.index = base.index; for (const k in base.attributes) this.geo.setAttribute(k, base.attributes[k]); this.geo.instanceCount = n; this.at = {};
    for (const [k, s] of Object.entries(sizes)) { const a = this.at[k] = new T.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(T.DynamicDrawUsage); this.geo.setAttribute(k, a); }
  }
  next() { const i = this.i; this.i = (i + 1) % this.n; return i; }
  touch(i) { for (const a of Object.values(this.at)) { a.addUpdateRange(i * a.itemSize, a.itemSize); a.needsUpdate = true; } }
}
const put = (a, i, ...v) => { for (let k = 0; k < v.length; k++) a.array[i * a.itemSize + k] = v[k]; };

// Shapes a bit can be. They are cut out, not see-through, so a cloud of them costs no overlapping layers.
export const SHAPE = { crumb: 0, drop: 1, star: 2, puff: 3, spark: 4, note: 5, tuft: 6 };
const BIT_V = `
attribute vec4 a0, a1, a2; attribute vec2 a3; uniform float uTime; varying vec2 vP; varying vec3 vC; varying float vS, vL;
void main() {
  float t = uTime - a0.w, L = a1.w, f = t / L; vP = position.xy; vC = a2.rgb; vS = a3.x; vL = f;
  if (t < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  bool puff = vS > 2.5 && vS < 3.5, heavy = vS < 1.5 || vS > 5.5; float g = heavy ? 17. : puff ? -.6 : vS > 3.5 && vS < 4.5 ? 4. : 2.4, drag = puff ? 3.2 : heavy ? .25 : 1.6;
  // Where it is now. Heavy bits stop where they hit the ground, and lie there flat until they fade.
  float k = heavy ? t : (1. - exp(-drag * t)) / drag, floorY = .1, land = (a1.y + sqrt(a1.y * a1.y + 2. * g * max(a0.y - floorY, 0.))) / g;
  bool down = heavy && t > land; if (down) k = land;
  vec3 p = a0.xyz + vec3(a1.x, 0., a1.z) * k; p.y = heavy ? max(floorY, a0.y + a1.y * k - .5 * g * k * k) : a0.y + a1.y * k - .5 * g * t * t * .12;
  float size = a2.w * (puff ? .55 + 1.1 * sqrt(f) : 1.) * (1. - smoothstep(puff ? .55 : .72, 1., f)), spin = a3.y * (down ? land : t) * 6.;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (down) { right = vec3(1., 0., 0.); up = vec3(0., 0., -1.); size *= 1.15; }
  vec2 q = vec2(cos(spin) * position.x - sin(spin) * position.y, sin(spin) * position.x + cos(spin) * position.y) * size;
  if (vS > .5 && vS < 1.5 && !down) { vec3 v = vec3(a1.x, a1.y - g * k, a1.z); vec2 d = normalize(vec2(dot(v, right), dot(v, up)) + .001); q = (d * position.y * (1. + .09 * length(v)) + vec2(d.y, -d.x) * position.x) * size; }
  gl_Position = projectionMatrix * viewMatrix * vec4(p + right * q.x + up * q.y, 1.);
}`;
const BIT_F = `
varying vec2 vP; varying vec3 vC; varying float vS, vL; uniform vec3 uFig, uFigMoon;
void main() {
  float r = length(vP), a = atan(vP.y, vP.x), d = 1., light = 1.; vec3 c = vC;
  if (vS < .5) { d = .74 - max(abs(vP.x) * .95 + vP.y * .2, abs(vP.y)); light = vP.y - vP.x > .1 ? 1.12 : .8; if (length(vP - vec2(.2, -.1)) < .2) light *= .7; }
  else if (vS < 1.5) { d = .8 - length(vec2(vP.x * (1.25 + .6 * vP.y), vP.y * .9)); light = 1.; if (length(vP - vec2(-.2, .15)) < .2) c += .35; }
  else if (vS < 2.5) { d = mix(.36, .92, pow(.5 + .5 * cos(a * 5. - 1.57), 1.6)) - r; light = 1.15; }
  else if (vS < 3.5) { d = .78 + .1 * sin(a * 5. + vC.r * 40.) - r - vL * .25; light = vP.y > -.1 ? 1. : .82; float eat = sin(vP.x * 7. + vC.g * 30.) * sin(vP.y * 7. + 2.); if (eat > 1.25 - vL * 1.1) discard; }
  else if (vS < 4.5) { d = .1 + .75 * pow(max(0., 1. - abs(vP.x) * 1.3), 6.) * step(abs(vP.x), .8) - abs(vP.y); d = max(d, .1 + .75 * pow(max(0., 1. - abs(vP.y) * 1.3), 6.) * step(abs(vP.y), .8) - abs(vP.x)); light = 1.3; }
  else if (vS < 5.5) { d = max(.3 - length((vP - vec2(-.25, -.5)) * vec2(.8, 1.1)), min(.08 - abs(vP.x - .02), .62 - abs(vP.y - .1))); d = max(d, min(.1 - abs(vP.y - .6 + vP.x * .5), .24 - abs(vP.x - .22))); light = 1.2; }
  else { d = .2 * (1. - abs(vP.y)) + .05 - abs(vP.x - vP.y * vP.y * .3); }
  if (d < 0.) discard;
  // Cheese, stars and sparks keep their own colour; dust and fur take the night's.
  if (vS > 2.5 && vS < 3.5 || vS > 5.5) c *= uFig + uFigMoon;
  gl_FragColor = vec4(c * light, 1.);
  #include <colorspace_fragment>
}`;

// Marks on the ground, all in one draw. Kinds: ring that spreads, warning that fills, wedge of a bark, arc of a swing, steady ring, sparks round a clunk.
export const MARK = { ring: 0, warn: 1, bark: 2, arc: 3, hold: 4, dust: 5 };
const MARK_V = `
attribute vec4 a0, a1, a2; attribute vec4 a3; uniform float uTime; varying vec2 vP; varying vec4 vC; varying float vK, vF;
void main() {
  float f = (uTime - a0.w) / a1.w; vK = a3.x; vF = f; vP = position.xy; vC = a2;
  if (f < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float s = sin(a3.y), c = cos(a3.y); vec2 q = position.xy * a1.x; q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(a0.x + q.x, a0.y, a0.z + q.y, 1.);
}`;
const MARK_F = `
varying vec2 vP; varying vec4 vC; varying float vK, vF;
void main() {
  float r = length(vP), a = 0., th = atan(vP.x, vP.y), e = 1. - pow(1. - vF, 3.); vec3 c = vC.rgb;
  if (vK < .5) { float R = .15 + .82 * e, w = .16 * (1. - vF) + .015; a = (1. - smoothstep(w * .7, w, abs(r - R))) * (1. - vF * vF); }
  else if (vK < 1.5) { float rim = 1. - smoothstep(.03, .05, abs(r - .94)); a = max(rim, step(r, .94 * vF) * .42 + step(r, .92) * .1); if (vF > .82) c = mix(c, vec3(1.), .6 * step(.5, fract(vF * 22.))); }
  else if (vK < 2.5) { float wide_ = .84 - .1 * r; a = 0.;                                    // three thick arcs of noise, each a little behind the last
    for (int i = 0; i < 3; i++) { float R = .06 + .98 * e - float(i) * .17, w = (.055 - .012 * float(i)) * (1. - .5 * vF); if (R > .08) a = max(a, (1. - smoothstep(w - .012, w, abs(r - R))) * (1. - .22 * float(i))); }
    a *= (1. - smoothstep(wide_ - .05, wide_, abs(th))) * (1. - vF * vF * vF); }
  else if (vK < 3.5) { float sweep = mix(-1.35, 1.35, e) * vC.a; float tail = (sweep - th) * vC.a; a = step(0., tail) * (1. - smoothstep(0., 1.9, tail)) * step(r, .98) * smoothstep(.42, .72, r) * (1. - vF * vF); a *= step(.18, a + .1 * sin(th * 9. + r * 20.)); }
  else if (vK < 4.5) { a = 1. - smoothstep(.05, .07, abs(r - .92)); }
  else { float n = sin(th * 23.) * sin(th * 9. + 2.); float R = .7 + .27 * e, w = .03 + .05 * max(n, 0.); a = (1. - smoothstep(w * .6, w, abs(r - R))) * (1. - vF); }
  if (a < .02) discard; gl_FragColor = vec4(c, a * (vK > 2.5 && vK < 3.5 ? 1. : vC.a));
  #include <colorspace_fragment>
}`;

// Mozzarella strings. They whip up from the edge of the net, twist shut over the cats, wriggle, then go up with the catch.
const STRAND_V = `
attribute vec4 a0; attribute vec2 a1; uniform float uTime; varying vec3 vN; varying float vV; varying vec3 vW;
vec3 at(float v, float t) {
  float ang = a1.x, shut = smoothstep(.14, .44, t), up = 1. - pow(1. - clamp(t / .16, 0., 1.), 3.), go = max(0., t - 2.25), wr = shut * (1. - smoothstep(2.2, 2.5, t));
  float twist = shut * 2.3 * v * v + wr * .12 * sin(t * 13.) * v, a = ang + twist;
  // Open: a tall lash leaning in over the net. Shut: a pear drawn to a knot.
  float lash = 1.7 - .5 * v * v + .32 * sin(v * 5. + ang * 3. - t * 26.) * (1. - shut), pear = .93 * pow(max(sin(3.1416 * min(1., v * .86 + .14)), 0.), .62) * (1. - .16 * v) + .04;
  pear *= 1. + wr * (.1 * sin(t * 17. + ang * 2.) + .07 * sin(t * 11. + ang * 5. + v * 4.));
  float r = mix(lash, pear, shut), y = mix(v * 3. * up, v * 2.25 + .05, shut) + go * go * 58.;
  r *= 1. - .35 * smoothstep(0., .3, go);
  vec3 sway = wr * vec3(sin(t * 9.) * .12, 0., cos(t * 7.) * .1) * v;
  return vec3(sin(a) * r, y, cos(a) * r) + sway;
}
void main() {
  float t = uTime - a0.w, v = position.y; if (t < 0. || t > 2.62) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = at(v, t), q = at(v + .02, t), d = normalize(q - p + vec3(0., .0001, 0.)), s = normalize(cross(d, vec3(sin(a1.x), .1, cos(a1.x)))), n = cross(s, d);
  float fat = (a1.y * (1. - .45 * v) + .05 * smoothstep(.9, 1., v)) * (1. + .35 * sin(v * 17. + a1.x * 5.) * .5); vN = s * position.x + n * position.z; vV = v;
  vec3 w = a0.xyz + p + vN * fat; vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
const STRAND_F = `
varying vec3 vN; varying float vV; varying vec3 vW; uniform vec3 uFig, uFigMoon, uLamp; uniform float uLampK;
void main() {
  vec3 n = normalize(vN); float key = smoothstep(-.2, .5, dot(n, normalize(vec3(.4, .8, .3)))), gleam = smoothstep(.9, .97, dot(n, normalize(vec3(.3, .75, .6))));
  vec3 c = mix(vec3(1., .74, .36), vec3(1., .93, .74), key); c *= mix(uFig + uFigMoon * key, vec3(1.), .35); c += uLamp * uLampK * .06 + gleam * .35;
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;

// One splat, stamped into the cheese map: a soft lumpy blob with drips thrown forward. Height adds up, so neighbours run together.
const STAMP_V = `
attribute vec4 a0, a1; varying vec2 vP; varying vec4 vA; varying vec2 vW; uniform vec4 uBox;
void main() {
  vP = position.xy * 1.7; vA = a1; float s = sin(a0.w), c = cos(a0.w); vec2 q = position.xy * 1.7 * a0.z * vec2(1., 1.); q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y); vW = a0.xy + q;
  vec2 uv = (vW - uBox.xy) * uBox.zw; gl_Position = a1.w < 0. ? vec4(2., 2., 2., 1.) : vec4(uv * 2. - 1., 0., 1.);
}`;
const STAMP_F = `
varying vec2 vP; varying vec4 vA; varying vec2 vW;
void main() {
  float rr = length(vW); if (vA.w > .5 ? rr > ${COURT_R.toFixed(2)} : vA.w < .4 && rr < ${COURT_R.toFixed(2)}) discard;
  float s = vA.x, throw_ = vA.z; vec2 p = vP; p.y -= throw_ * .12; float a = atan(p.x, p.y), r = length(p * vec2(1. + throw_ * .22, 1. - throw_ * .18));
  float R = .56 + .11 * sin(a * 3. + s) + .08 * sin(a * 5. + s * 2.3) + .05 * sin(a * 9. + s * 3.7), h = 1. - smoothstep(R * .42, R * 1.3, r);
  for (int i = 0; i < 5; i++) { float f = float(i), an = (fract(sin(s * 7.1 + f * 3.3) * 43.7) - .5) * mix(6.2, 1.5, throw_), d = .82 + .55 * fract(sin(s * 3.7 + f * 5.1) * 91.3), q = .07 + .1 * fract(sin(s + f * 9.7) * 17.9);
    vec2 c = vec2(sin(an), cos(an)) * d; h = max(h, .95 * (1. - smoothstep(q * .5, q * 1.5, length((p - c) * vec2(1., 1. - .3 * throw_))))); }
  h *= .8; gl_FragColor = vec4(h, h * vA.y, 0., 1.);
}`;

export class Effects {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.time = 0; this.u = { value: 0 }; this.lights = []; this.calm = 1;
    const uniforms = { uTime: this.u, uFig: LIGHT.uFig, uFigMoon: LIGHT.uFigMoon, uLamp: LIGHT.uLamp, uLampK: LIGHT.uLampK, uBox: LIGHT.uBox };
    const mesh = (pool, vertexShader, fragmentShader, o = {}, order = 0) => { const m = new T.Mesh(pool.geo, new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...o })); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
    // a0: x y z born   a1: velocity, life   a2: colour, size   a3: shape, spin
    this.bits = new Pool(BITS, quad, { a0: 4, a1: 4, a2: 4, a3: 2 }); this.bits.at.a0.array.fill(-99); this.bitMesh = mesh(this.bits, BIT_V, BIT_F, { side: T.DoubleSide });
    // a0: x y z born   a1: radius, -, -, life   a2: colour, strength   a3: kind, angle
    this.marks = new Pool(MARKS, quad, { a0: 4, a1: 4, a2: 4, a3: 4 }); this.marks.at.a0.array.fill(-99); this.markMesh = mesh(this.marks, MARK_V, MARK_F, { transparent: true, depthWrite: false, side: T.DoubleSide }, 2); this.marks.n = MARKS - KEPT.length; this.kept = {};
    const tube = new T.CylinderGeometry(1, 1, 1, 5, 16, true).translate(0, 0.5, 0);
    this.strands = new Pool(NETS * STRANDS, tube, { a0: 4, a1: 2 }); this.strands.at.a0.array.fill(-99); this.strandMesh = mesh(this.strands, STRAND_V, STRAND_F, { side: T.DoubleSide });
    // The cheese map: how high the cheese lies on every spot in town, and how much of it is mozzarella.
    this.map = new T.WebGLRenderTarget(MAP_W, MAP_H, { format: T.RGFormat, type: T.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); LIGHT.tSplat.value = this.map.texture;
    this.stamps = new Pool(24, quad, { a0: 4, a1: 4 }); this.stampScene = new T.Scene(); this.stampCam = new T.Camera(); this.queue = [];
    const sm = new T.Mesh(this.stamps.geo, new T.ShaderMaterial({ vertexShader: STAMP_V, fragmentShader: STAMP_F, uniforms, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor })); sm.frustumCulled = false; this.stampScene.add(sm);
    this.courtAngle = 0; this.splats = 0; this.wipe();
  }
  // ---------- bits ----------
  bit(x, y, z, vx, vy, vz, life, color, size, shape = 0, spin = between(-1, 1)) {
    const i = this.bits.next(), a = this.bits.at; C.set(color);
    put(a.a0, i, x, y, z, this.time); put(a.a1, i, vx, vy, vz, life); put(a.a2, i, C.r, C.g, C.b, size); put(a.a3, i, shape, spin); this.bits.touch(i); this.busy = max(this.busy || 0, this.time + life);
  }
  // A handful thrown out in all directions, or mostly along (dx, dz).
  burst(e, shape, n, color, { v = 4, up = 4, y = 0.7, size = 0.12, life = 0.7, spread = PI, r = 0.1 } = {}) {
    const along = e.dx || e.dz ? atan2(e.dx, e.dz) : null; n = Math.ceil(n * this.calm);
    for (let i = 0; i < n; i++) { const a = along === null ? random() * PI * 2 : along + between(-spread, spread), s = v * between(0.45, 1.1), c = Array.isArray(color) ? color[i % color.length] : color; this.bit(e.x + sin(a) * r, y + between(-0.1, 0.1), e.z + cos(a) * r, sin(a) * s, up * between(0.5, 1.1), cos(a) * s, life * between(0.75, 1.25), c, size * between(0.7, 1.35), SHAPE[shape]); }
  }
  // Dust squeezed out all round a circle.
  ringOf(x, z, r, shape, n, color, { v = 2, up = 1, size = 0.3, life = 0.7, y = 0.15 } = {}) { n = Math.ceil(n * this.calm); for (let i = 0; i < n; i++) { const a = (i + random() * 0.6) / n * PI * 2; this.bit(x + sin(a) * r, y, z + cos(a) * r, sin(a) * v, up * between(0.6, 1.2), cos(a) * v, life * between(0.8, 1.2), color, size * between(0.7, 1.3), SHAPE[shape]); } }

  // ---------- marks ----------
  mark(kind, x, z, r, color, life = 0.45, { angle = 0, a = 0.9, y = 0.17, slot = null } = {}) {
    const i = slot ?? this.marks.next(), m = this.marks.at; C.set(color);
    put(m.a0, i, x, y, z, this.time); put(m.a1, i, r, 0, 0, life); put(m.a2, i, C.r, C.g, C.b, a); put(m.a3, i, MARK[kind], angle, 0, 0); this.marks.touch(i); return i;
  }
  // Marks that stay as long as something is true. The last few slots are theirs, so a busy fight never overwrites them.
  keep(name, on, x, z, r, color, a = 0.7) {
    const i = MARKS - 1 - KEPT.indexOf(name), m = this.marks.at;
    if (!on) { if (this.kept[name]) { put(m.a0, i, 0, 0, 0, -99); this.marks.touch(i); this.kept[name] = false; } return; }
    C.set(color); put(m.a0, i, x, 0.15, z, this.time - 1); put(m.a1, i, r, 0, 0, 1e4); put(m.a2, i, C.r, C.g, C.b, a); put(m.a3, i, MARK.hold, 0, 0, 0); this.marks.touch(i); this.kept[name] = true;
  }

  // ---------- nets ----------
  net(x, z) {
    // With no net in the air, start again from the first string, so only strings in use are ever sent to be drawn.
    const live = (this.netUntil || 0) > this.time, g = this.strands.geo; if (!live) this.strands.i = 0; const from = this.strands.i;
    for (let k = 0; k < STRANDS; k++) { const i = this.strands.next(), a = this.strands.at; put(a.a0, i, x, 0.12, z, this.time); put(a.a1, i, k / STRANDS * PI * 2 + between(-0.12, 0.12), between(0.055, 0.1)); this.strands.touch(i); }
    g.instanceCount = max(live ? g.instanceCount : 0, from + STRANDS); this.netUntil = this.time + 2.7;
  }

  // ---------- splats ----------
  // Cheese thrown on the ground, to stay until dawn. dir: which way it was going. throw_: 0 dropped straight down, 1 flung.
  splat(x, z, r, { mozz = 0, dx = 0, dz = 0, fling = 0 } = {}) {
    const d = hypot(x, z), seed = random() * 40, ang = dx || dz ? atan2(dx, dz) : random() * PI * 2; this.splats++;
    if (d > COURT_R - r * 1.7) this.queue.push([x, z, r, ang, seed, mozz, fling, 0]);
    if (d < COURT_R + r * 1.7) { const a = -this.courtAngle, c = cos(a), s = sin(a); this.queue.push([x * c + z * s, -x * s + z * c, r, ang + a, seed, mozz, fling, 1]); }
  }
  wipe() { const r = this.renderer, old = r.getRenderTarget(), c = r.getClearColor(new T.Color()), a = r.getClearAlpha(); r.setRenderTarget(this.map); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(old); r.setClearColor(c, a); this.queue.length = 0; this.splats = 0; }
  stampAll() {
    if (!this.queue.length) return; const q = this.queue.splice(0, 24), a = this.stamps.at, r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear;
    q.forEach((s, i) => { put(a.a0, i, s[0], s[1], s[2], s[3]); put(a.a1, i, s[4], s[5], s[6], s[7]); }); a.a0.needsUpdate = a.a1.needsUpdate = true; this.stamps.geo.instanceCount = q.length;
    r.autoClear = false; r.setRenderTarget(this.map); r.render(this.stampScene, this.stampCam); r.setRenderTarget(old); r.autoClear = auto;
  }

  // ---------- light ----------
  // A flash that really lights the street, the walls and everyone near it.
  flash(x, z, r = 4, k = 1, life = 0.25) { if (this.lights.length > 7) this.lights.shift(); this.lights.push({ x, z, r, k0: k * (this.calm < 1 ? 0.5 : 1), k: k, t: 0, life }); }

  update(dt, courtAngle) {
    this.time += dt; this.u.value = this.time; this.courtAngle = courtAngle;
    for (const l of this.lights) { l.t += dt; l.k = l.k0 * max(0, 1 - l.t / l.life) ** 1.5; } this.lights = this.lights.filter(l => l.t < l.life);
    this.bitMesh.visible = (this.busy || 0) > this.time; this.strandMesh.visible = (this.netUntil || 0) > this.time; this.stampAll();
  }
  clear() { for (const p of [this.bits, this.marks, this.strands]) { const a = p.at.a0; for (let i = 3; i < a.array.length; i += 4) a.array[i] = -99; a.clearUpdateRanges(); a.needsUpdate = true; } this.busy = this.netUntil = 0; this.lights.length = 0; this.kept = {}; }
}
