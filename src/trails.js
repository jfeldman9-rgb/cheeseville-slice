// Ribbons of light: claws that tear the air, the crown's golden swing, the wall of a bark, streaks behind the cheese wheel,
// and the strings of a mozzarella net. One strip of triangles, bent into shape by the graphics chip, all in one draw.
//
// view.js calls:  react(e) after its own reactions to an event   frame(dt, sim) before anything is drawn, sim is null outside a night
//   quality(step)   newNight()   restore() the chip came back empty   bytes()
import * as T from 'three';
import { LIGHT } from './paint.js';
import { BARK_REACH, BARK_HALF } from './sim.js';

const { sin, cos, min, max, PI, hypot, random, atan2 } = Math, between = (a, b) => a + random() * (b - a), C = new T.Color();
export const RIBBONS = 30, NETS = 6, STRANDS = 16, SEGS = 24;                // glowing ribbons, nets, strings to a net, pieces to a ribbon
// What a ribbon does. claw: sweeps round Bella behind her paw. wall: a front that runs outward. path: lies where she has rolled.
// crown: over her head and down in front. string: one strand of a net.
const CLAW = 0, WALL = 1, PATH = 2, CROWN = 3, STRING = 4;
const NET_LIFE = 2.62;

const VERT = `
attribute vec4 a0, a1, a2, a3; uniform float uTime; uniform vec3 uHero; uniform vec4 uPath[${SEGS + 1}]; varying vec4 vC, vS; varying vec3 vN; varying float vSeed;
const float FAR = 2.;
vec3 string_(float v, float t, float ang) {                     // up from the edge of the net, twist shut over the cats, wriggle, then go up with the catch
  float shut = smoothstep(.14, .44, t), up = 1. - pow(1. - clamp(t / .16, 0., 1.), 3.), go = max(0., t - 2.25), wr = shut * (1. - smoothstep(2.2, 2.5, t)), a = ang + shut * 2.3 * v * v + wr * .12 * sin(t * 13.) * v;
  float lash = 1.7 - .5 * v * v + .32 * sin(v * 5. + ang * 3. - t * 26.) * (1. - shut), pear = .93 * pow(max(sin(3.1416 * min(1., v * .86 + .14)), 0.), .62) * (1. - .16 * v) + .04; pear *= 1. + wr * (.1 * sin(t * 17. + ang * 2.) + .07 * sin(t * 11. + ang * 5. + v * 4.));
  float r = mix(lash, pear, shut) * (1. - .35 * smoothstep(0., .3, go)), y = mix(v * 3. * up, v * 2.25 + .05, shut) + go * go * 58.; return vec3(sin(a) * r, y, cos(a) * r) + wr * vec3(sin(t * 9.) * .12, 0., cos(t * 7.) * .1) * v;
}
void main() {
  float u = position.x, v = position.y, w = v * .5 + .5, kind = a1.x, L = a1.y, t = uTime - a0.w, f = t / L; if (t < 0. || f >= 1.) { gl_Position = vec4(FAR, FAR, FAR, 1.); return; }
  float s = sin(a1.z), c = cos(a1.z), quick = 1. - pow(1. - min(1., f / .4), 3.); vec3 p; vC = a2; vS = vec4(u, w, kind, f); vN = vec3(0.); vSeed = a3.w;
  if (kind < .5) {                                              // a3: inner and outer radius, tilt, seed
    float from = -1.55, head = mix(from, 1.5, quick), tail = mix(from, 1.5, pow(smoothstep(.1, 1., f), 1.6)), th = mix(tail, head, u) * a1.w, r = mix(mix(a3.y, a3.x, pow(u, .55) * (1. - .75 * smoothstep(.86, 1., u))), a3.y, w) * (1. + .1 * f);
    vec2 q = vec2(sin(th), cos(th)) * r; p = vec3(q.x * cos(a3.z), q.x * sin(a3.z), q.y); p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + vec3(uHero.x, a0.y, uHero.z);
  } else if (kind < 1.5) {                                      // a3: half its angle, reach, height, seed
    float go = 1. - pow(1. - f, 2.2), R = a3.y * (.12 + .88 * go), th = a1.z + mix(-a3.x, a3.x, u), r = max(.02, R - (1. - w) * a1.w * (.5 + .7 * go)); p = vec3(a0.x + sin(th) * r, a0.y + a3.z * w * w * sin(3.1416 * min(1., .2 + f * .8)), a0.z + cos(th) * r);
  } else if (kind < 2.5) {                                      // a3: how far to the side, half its width, height, 1 standing up
    float at = (1. - u) * float(${SEGS}); int i = int(at + .5); vec4 here = uPath[i], a = uPath[max(i - 1, 0)], b = uPath[min(i + 1, ${SEGS})]; vec2 d = a.xy - b.xy; d = dot(d, d) > 1e-6 ? normalize(d) : vec2(s, c); vec2 side = vec2(d.y, -d.x);
    float wide = a3.y * (.35 + .65 * u); p = vec3(here.x, a3.z, here.y); p.xz += side * (a3.x + (a3.w > .5 ? 0. : v * wide)); if (a3.w > .5) p.y += v * wide; vC.a *= here.w;
  } else if (kind < 3.5) {                                      // a3: radius, half its width, how far to the side, seed
    float head = mix(-1.9, 1.75, quick), tail = mix(-1.9, 1.75, pow(smoothstep(.16, 1., f), 1.5)), th = mix(tail, head, u), r = a3.x * (1. + .06 * f); vec2 fwd = vec2(s, c); float x = a3.z + v * a3.y * pow(u, .5) * (1. - .8 * smoothstep(.88, 1., u));
    p = vec3(uHero.x, a0.y + cos(th) * r, uHero.z) + vec3(fwd.x, 0., fwd.y) * sin(th) * r + vec3(fwd.y, 0., -fwd.x) * x;
  } else {                                                      // a3: where round the net it starts, how thick
    vec3 o = string_(u, t, a3.x), d = normalize(string_(u + .02, t, a3.x) - o + vec3(0., 1e-4, 0.)), eye = normalize(cameraPosition - a0.xyz - o), side = normalize(cross(d, eye)); float fat = (a3.y * (1. - .45 * u) + .05 * smoothstep(.9, 1., u)) * (1. + .18 * sin(u * 17. + a3.x * 5.)) * 1.12;
    p = a0.xyz + o + side * v * fat; vN = side; vS.w = t; vC.a = 1.; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); return;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const FRAG = `
uniform float uTime, uLampK; uniform sampler2D tGrain; uniform vec3 uFig, uFigMoon, uLamp; varying vec4 vC, vS; varying vec3 vN; varying float vSeed;
float line(float x, float at, float wide) { float d = abs(x - at) / wide; return max(0., 1. - d * d); }
void main() {
  float u = vS.x, w = vS.y, kind = vS.z, f = vS.w, k = 0., hot = 0., cover = .5;
  if (kind > 3.5) {                                             // cheese: solid, round, and it shines
    float x = w * 2. - 1.; vec3 up = vec3(0., 1., 0.), n = normalize(vN * x + normalize(vec3(.1, .75, .66)) * sqrt(max(0., 1. - x * x))); float key = smoothstep(-.2, .6, dot(n, normalize(vec3(.4, .8, .3)))), gleam = smoothstep(.93, .985, dot(n, normalize(vec3(.2, .8, .56))));
    vec3 c = mix(vec3(.86, .5, .2), vec3(1., .9, .66), key) * mix(uFig + uFigMoon * key, vec3(1.), .35) * (.72 + .28 * smoothstep(1., .7, abs(x))) + uLamp * uLampK * .05 + gleam * .45; float a = 1. - smoothstep(1. - fwidth(x) * 1.5, 1., abs(x));
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a); return;
  }
  if (kind < .5) {                                              // three claws, a bright outer edge, torn air between them
    float grain = texture2D(tGrain, vec2(u * .5 - uTime * 1.1 + vSeed, w * .34 + vSeed)).b, thin = .035 + .085 * u, claw = max(line(w, .9, thin * 1.15), max(line(w, .58, thin), line(w, .27, thin * .85))), haze = (.18 + .5 * grain) * w * smoothstep(0., .5, u);
    k = max(claw * smoothstep(0., .35, u), haze * .8); k *= smoothstep(f * 1.15 - .3, f * 1.15 + .12, grain * .75 + claw * .3 + u * .22) * smoothstep(0., .06, u) * (1. - smoothstep(.97, 1., u)); hot = claw * smoothstep(.45, 1., u) * (1. - smoothstep(.15, .55, f)); cover = .62;
  } else if (kind < 1.5) {                                      // a hard front with streaks dragged behind it
    float grain = texture2D(tGrain, vec2(w * .28 - f * .5 + vSeed, u * 2.2 + vSeed)).b, fine = texture2D(tGrain, vec2(u * 3. + vSeed, w * .2 - f)).r, ends = smoothstep(0., .07, u) * (1. - smoothstep(.93, 1., u)); if (vC.a > 90.) ends = 1.;
    float front = smoothstep(.84, .93, w) * (1. - smoothstep(.985, 1., w)), drag = w * w * smoothstep(.36, .72, grain) * .62; k = max(front, drag) * ends * smoothstep(f * f * 1.25 - .25, f * f * 1.25 + .1, fine * .7 + front * .4); hot = front * (1. - smoothstep(.1, .6, f)); cover = .5;
  } else if (kind < 2.5) {                                      // speed: long streaks that run backward
    float grain = texture2D(tGrain, vec2(u * .9 - uTime * 2.3 + vSeed, w * .55 + vSeed * 3.)).b, edge = 4. * w * (1. - w); k = edge * smoothstep(.3, .75, grain + u * .22) * smoothstep(0., .4, u) * (1. - smoothstep(.96, 1., u)); hot = k * smoothstep(.7, 1., u) * .7; cover = .45;
  } else {                                                      // the crown: a broad gold sweep, bright along the middle
    float grain = texture2D(tGrain, vec2(u * .45 - uTime * 1.2 + vSeed, w * .7 + vSeed)).b, edge = 4. * w * (1. - w), core = line(w, .5, .06 + .2 * u), rims = max(line(w, .12, .07), line(w, .88, .07)) * .7;
    k = max(max(core, rims) * smoothstep(0., .3, u), edge * grain * .7); k *= smoothstep(f * 1.15 - .3, f * 1.15 + .1, grain * .8 + core * .35 + u * .2) * smoothstep(0., .08, u) * (1. - smoothstep(.97, 1., u)); hot = core * smoothstep(.4, 1., u) * (1. - smoothstep(.2, .6, f)); cover = .55;
  }
  float glow = mod(vC.a, 90.); vec3 c = vC.rgb * mix(vec3(.55, .32, .4), vec3(1.), smoothstep(.1, .7, k)); c = mix(c, vec3(1., .96, .88), hot * .85) * (1. + (glow - 1.) * max(hot, k * k * .45 * (1. - f)));
  float a = clamp(k, 0., 1.) * min(1., glow) * (1. - smoothstep(.7, 1., f));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`;
const GOLD = 0xffb52a, WARM = 0xff8a2a, TEAL = 0x3fd9ea, FOE = 0xff2f74;

export class Trails {
  constructor(view) {
    this.view = view; const n = this.n = RIBBONS + NETS * STRANDS, g = this.geo = new T.InstancedBufferGeometry(), p = [], ix = [];
    for (let i = 0; i <= SEGS; i++) p.push(i / SEGS, -1, 0, i / SEGS, 1, 0); for (let i = 0; i < SEGS; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    this.data = Array.from({ length: 4 }, (_, i) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute('a' + i, a); return a; }); this.data[0].array.fill(-99); g.instanceCount = RIBBONS;
    this.path = Array.from({ length: SEGS + 1 }, () => new T.Vector4()); this.u = { uTime: { value: 0 }, uHero: { value: new T.Vector3() }, uPath: { value: this.path }, tGrain: LIGHT.tGrain, uFig: LIGHT.uFig, uFigMoon: LIGHT.uFigMoon, uLamp: LIGHT.uLamp, uLampK: LIGHT.uLampK };
    const m = this.mesh = new T.Mesh(g, new T.ShaderMaterial({ name: 'ribbons', vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true })); m.name = 'effect ribbons'; m.frustumCulled = false; m.visible = false; m.renderOrder = 5; view.scene.add(m);
    this.time = this.until = this.netUntil = this.i = this.net_ = 0; this.lit = 0; if (view.fx) view.fx.trails = this;
  }
  put(i, ...v) { for (let a = 0; a < 4; a++) { const d = this.data[a]; for (let c = 0; c < 4; c++) d.array[i * 4 + c] = v[a * 4 + c]; d.addUpdateRange(i * 4, 4); d.needsUpdate = true; } }
  ribbon(kind, x, y, z, life, face, side, color, glow, a, b, c, d, wait = 0) { const i = this.i; this.i = (i + 1) % RIBBONS; C.set(color); this.put(i, x, y, z, this.time + wait, kind, life, face, side, C.r, C.g, C.b, glow, a, b, c, d); this.until = max(this.until, this.time + wait + life); }
  // A paw round her side. way: 1 from left to right, -1 back again.
  claw(face, way, color, { r = 2.3, inner = 0.95, y = 1.15, tilt = 0.3, life = 0.36, glow = 3.6, wait = 0 } = {}) { this.ribbon(CLAW, 0, y, 0, life, face, way, color, glow, inner, r, tilt * way, random(), wait); }
  // A front that runs outward, all round or only within `half` of where it faces. thick: metres it drags behind it.
  wall(x, z, face, half, reach, color, { h = 0.6, life = 0.45, glow = 2.6, thick = 1.2, y = 0.14, wait = 0 } = {}) { this.ribbon(WALL, x, y, z, life, face, thick, color, half > 3 ? glow + 90 : glow, half, reach, h, random(), wait); }
  // A small swipe by someone else, at a spot in the street.
  arc(x, z, r, color, life, face, way, y) { const s = this.still ||= []; s.length = 0; this.ribbon(WALL, x - sin(face) * r * 0.35, y, z - cos(face) * r * 0.35, life * 1.5, face, 0.5, color, 2.4, 0.95, r * 1.15, 0.25 * way, random()); }
  // Mozzarella. The far strings go first, so that the near ones lie over them.
  net(x, z) {
    const first = this.netUntil > this.time ? this.net_ : 0; this.net_ = (first + 1) % NETS; const l = Array.from({ length: STRANDS }, (_, k) => k / STRANDS * PI * 2 + between(-0.12, 0.12)).sort((a, b) => cos(a) - cos(b));
    l.forEach((a, k) => this.put(RIBBONS + first * STRANDS + k, x, 0.12, z, this.time, STRING, NET_LIFE, 0, 0, 1, 1, 1, 1, a, between(0.055, 0.1), 0, 0)); this.geo.instanceCount = max(this.netUntil > this.time ? this.geo.instanceCount : 0, RIBBONS + (first + 1) * STRANDS); this.netUntil = this.time + NET_LIFE;
  }

  react(e) {
    if (e.type === 'swing') {
      if (e.combo < 3) { const way = e.combo === 1 ? -1 : 1; this.claw(e.face, way, GOLD, {}); this.claw(e.face, way, WARM, { r: 2.55, inner: 1.7, y: 1.02, tilt: 0.38, life: 0.44, glow: 2, wait: 0.03 }); }
      else { this.ribbon(CROWN, 0, 1.15, 0, 0.5, e.face, 0, GOLD, 4.4, 1.75, 0.62, 0, random()); for (const s of [-1, 1]) this.ribbon(CROWN, 0, 1.05, 0, 0.46, e.face, 0, WARM, 2.4, 1.5, 0.16, s * 0.85, random(), 0.03); }
    } else if (e.type === 'strike' && e.third && e.n) this.wall(e.x + e.dx * 0.35, e.z + e.dz * 0.35, 0, PI, 2.7, GOLD, { h: 0.55, life: 0.36, thick: 0.9, glow: 3 });
    else if (e.type === 'bark') {
      // Three walls of sound, each lower and later than the last, exactly as wide and as far as the bark reaches.
      for (const [i, h, glow] of [[0, 1.35, 3.4], [1, 0.95, 2.4], [2, 0.6, 1.8]]) this.wall(e.x, e.z, e.face, BARK_HALF, BARK_REACH * (1 - i * 0.02), i ? TEAL : 0x8ff4ff, { h, glow, life: 0.5 + i * 0.03, thick: 1.7 - i * 0.3, wait: i * 0.085 });
    } else if (e.type === 'roll') {
      for (const p of this.path) p.set(e.x, e.z, this.time, 0); this.at = null; this.rollEnd = 0;
      for (const [side, wide, y, up, color, glow] of [[0, 0.62, 0.13, 0, WARM, 1.5], [-0.62, 0.13, 0.15, 0, GOLD, 3], [0.62, 0.13, 0.15, 0, GOLD, 3], [-0.5, 0.34, 0.95, 1, 0xffd36a, 1.7], [0.5, 0.34, 0.95, 1, 0xffd36a, 1.7]]) this.ribbon(PATH, 0, 0, 0, 1.25, e.face ?? atan2(e.dx, e.dz), 0, color, glow, side, wide, y, up);
    } else if (e.type === 'laugh') { this.wall(e.x, e.z, 0, PI, 4.4, GOLD, { h: 0.9, life: 0.6, thick: 1.6 }); this.wall(e.x, e.z, 0, PI, 3.2, 0xfff0c0, { h: 0.5, life: 0.5, wait: 0.08 }); }
    else if (e.type === 'smash') this.wall(e.x, e.z, 0, PI, 3.3, FOE, { h: 0.7, life: 0.45, thick: 1.3 });
    else if (e.type === 'net') this.wall(e.x, e.z, 0, PI, 3, TEAL, { h: 0.5, life: 0.4, thick: 1 }); else if (e.type === 'turned') this.wall(0, 0, 0, PI, 8.4, GOLD, { h: 0.7, life: 0.7, thick: 2.2 });
    else if (e.type === 'shot') this.wall(e.x - e.dx * 0.4, e.z - e.dz * 0.4, atan2(e.dx, e.dz), 0.7, 2.8, WARM, { h: 0.9, y: 0.6, life: 0.3, thick: 1.1 });
  }
  frame(dt, sim) {
    this.time += dt; this.u.uTime.value = this.time; const m = this.view.moves, b = sim?.bella; if (m) this.u.uHero.value.set(m.x, 0, m.z);
    // Where she has rolled: a new point every hand's breadth, the oldest dropped. Points fade by their age.
    if (b && m && dt > 0 && this.until > this.time) {
      const p = this.path, on = b.roll > 0 && b.curl <= 0; if (on) { const far = this.at ? hypot(m.x - this.at.x, m.z - this.at.z) : 9; if (far > 0.3) { const last = p.pop(); last.set(m.x, m.z, this.time, 1); p.unshift(last); this.at = { x: m.x, z: m.z }; } else p[0].set(m.x, m.z, this.time, 1); }
      for (const q of p) q.w = q.z > 0 ? max(0, 1 - (this.time - q.z) / 0.5) : 0;
    }
    const netted = this.netUntil > this.time; if (!netted) this.geo.instanceCount = RIBBONS; this.mesh.visible = netted || this.until > this.time; if (!this.mesh.visible && this.time > 600) this.newNight();
  }
  quality() {}
  newNight() { const a = this.data[0]; for (let i = 3; i < a.array.length; i += 4) a.array[i] = -99; a.clearUpdateRanges(); a.needsUpdate = true; this.time = this.until = this.netUntil = this.net_ = 0; for (const p of this.path) p.set(0, 0, 0, 0); this.at = null; }
  restore() {}
  bytes() { return 0; }
}
