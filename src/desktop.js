// What a desktop gets on top of the picture a phone draws. view.js makes one of these only where tiers.js lists `extras`, so none of it can ever cost a phone anything.
//   mirror.js   puddles that show the town, and rings where somebody steps in them          gtao.js   shade where things meet, inside post.js
//   in here     greenery along every wall, and what is in the night air: fireflies, sparks over the lanterns, falling petals
// It answers the same calls as every other part of the view: react, frame, quality, newNight, restore, bytes. before() runs just ahead of the main picture.
import * as T from 'three';
import { Mirror } from './mirror.js';
import { Builder } from './geom.js';
import { Fixed } from './batch.js';
import { LIGHT } from './light.js';
import { MOST } from './glow.js';
import { Kit, trim, inSight } from './kit.js';
import { bush, spray, ivy } from './foliage.js';
import { HOUSES, LAMPS, LAMP_Y } from './config.js';

const { PI, sin, cos, min, max, hypot, floor, round, abs } = Math;

// ---------- greenery ----------
// Where stone walls meet the street: [from x, from z, to x, to z, which way the street lies (x, z), doorways to leave free (metres along)].
const east = HOUSES.filter(h => h[0] > 0), doors = ([x0, x1]) => { const w = x1 - x0; return [[w / 2 - 0.75, w / 2 + 0.75]]; };
export const FEET = [
  [-10.1, 11.42, -3.5, 11.42, 0, 1], [3.5, 11.42, 6.6, 11.42, 0, 1], [-3.28, 7.5, -3.28, 11.2, 1, 0], [3.28, 7.4, 3.28, 11.2, -1, 0],
  [-10.1, -4.5, -6.8, -4.5, 0, 1], [-6.3, -6.5, -3.3, -6.5, 0, 1], [3.3, -6.5, 6.9, -6.5, 0, 1], [7.2, 2.88, 17.4, 2.88, 0, -1], [6.88, 3.2, 6.88, 6.2, -1, 0], [-10.32, -7.9, -10.32, -4.7, -1, 0],
  [-17.4, -17.4, -6.8, -17.4, 0, 1], [6.8, -17.4, 13, -17.4, 0, 1], [-15.32, -16.6, -15.32, 21, 1, 0], [12.38, 11.6, 12.38, 20.8, -1, 0], [-10.32, -4.1, -10.32, 6.6, -1, 0],
  ...east.map(h => [h[0] + 0.1, h[3] + 0.12, h[1] - 0.1, h[3] + 0.12, 0, 1, doors(h)]), [8.58, -16.4, 8.58, -9, -1, 0],
];
// Beds with bare soil in them: [x0, x1, z0, z1, height of the soil].
const BEDS = [[-6.5, -3.85, 7.85, 10.85, 0.8], [3.85, 6.3, 7.75, 10.85, 0.8], [-6, -3.6, -7.65, -6.95, 0.8], [3.6, 6.6, -7.65, -6.95, 0.8], [-9.8, -7.1, -7.6, -5, 0.9]];
const PINK = [0xff8fb4, 0xffd0dc], WHITE = [0xfff1f6, 0xffc53d], BLUE = [0x8fa4ff, 0xc3b0ff], MIX = [PINK, WHITE, BLUE], RAMPS = ['moss', 'box', 'teal', 'sage'];
// thick: how much of it, 1 is all. Returns a Builder.
export function garden(thick = 1) {
  const b = new Builder(), k = new Kit(b, 90210), n = q => round(q * thick);
  FEET.forEach(([ax, az, bx, bz, nx, nz, free = []], w) => {
    const l = hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
    for (let d = 0.15; d < l; d += k.r(0.2, 0.42) / max(0.2, thick)) {
      // It grows in drifts, thick here and bare there, highest right at the wall.
      const lush = 0.5 + 0.5 * sin(d * 1.3 + w * 2.1) * cos(d * 0.47 + w), luck = k.r(), out = k.r(0, 0.22), x = ax + dx * d + nx * out, z = az + dz * d + nz * out, h = (0.17 + 0.2 * lush) * k.r(0.75, 1.2) * (1 - out * 1.6);
      if (luck > 0.35 + 0.6 * lush || free.some(([a, e]) => d > a && d < e)) continue;
      if (luck < 0.05 * lush) bush(k, x, -0.03, z, k.r(0.17, 0.27), { ramp: RAMPS[floor(k.r(0, 3.99))], flowers: 5, colors: MIX[floor(k.r(0, 2.99))], size: 0.72, full: 0.62 }); else spray(k, x, -0.02, z, 0.26 + 0.2 * lush, h * 1.35, { n: 5 + n(4 * lush), ramp: luck < 0.4 ? 'moss' : 'box', tip: luck > 0.2 && luck < 0.29 ? 0xb48cff : luck > 0.4 && luck < 0.46 ? 0xffc6dc : null });
    }
  });
  // The soil of every bed disappears under low leaves, flowers and long grass.
  for (const [x0, x1, z0, z1, y] of BEDS) for (let x = x0 + 0.1; x < x1; x += 0.46) for (let z = z0 + 0.1; z < z1; z += 0.46) {
    const X = x + k.r(-0.16, 0.16), Z = z + k.r(-0.16, 0.16), luck = k.r(); if (luck < 0.45) bush(k, X, y - 0.07, Z, k.r(0.2, 0.34), { ramp: RAMPS[floor(k.r(0, 3.99))], flowers: 4, colors: MIX[floor(k.r(0, 2.99))], size: 0.85, full: 0.6 * max(0.4, thick) }); else spray(k, X, y - 0.05, Z, 0.42, k.r(0.28, 0.46), { n: 9, ramp: luck < 0.7 ? 'moss' : 'sage', tip: luck > 0.85 ? 0x9a6bff : null });
  }
  // Ivy over the edges that face the streets, and a little green round the foot of every lamp post.
  for (const [x, z, ry, u, w2, m, c] of [[-3.37, 8.4, PI / 2, -1.2, 1.3, 40, 5], [3.37, 10.6, -PI / 2, -0.5, 1.1, 34, 4], [-5, 11.33, 0, -0.2, 1.3, 40, 4], [-9.2, 11.33, 0, -0.8, 1.4, 44, 5], [4.1, 11.33, 0, -0.5, 1, 32, 3], [-3.9, -6.57, 0, -0.3, 0.9, 28, 3], [6.2, -6.57, 0, -0.5, 1.1, 32, 4], [-7.4, -4.57, 0, -0.2, 0.8, 26, 3], [9, 2.97, PI, -1.2, 2, 60, 6], [14.2, 2.97, PI, -1.4, 2.4, 70, 6]]) k.at(x, 0, z, ry, () => ivy(k, u, 0.14, w2, 0.82, n(m), { down: true, z: 0.08, blossoms: c, color: 0xff9fc0 }));
  for (const [x, z, out] of LAMPS) if (!out) for (let i = 0; i < 5; i++) { const a = i * 2.51 + x; spray(k, x + cos(a) * 0.23, -0.02, z + sin(a) * 0.23, 0.2, k.r(0.16, 0.26), { n: 4, ramp: 'moss', tip: i === 1 ? 0xffc6dc : null }); }
  return b;
}

// ---------- the night air ----------
const VERT = `attribute vec4 home, luck; varying vec2 vQ; varying vec4 vC; varying float vCover; uniform float uTime, uLampK, uShow; uniform vec4 uBox; uniform vec3 uFig, uFigMoon, uLamp; uniform sampler2D tGlow;
void main() {
  float t = uTime; vec3 p = home.xyz; vec2 q = position.xy; vQ = q; vCover = 0.; vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float size = 0.;
  float lamp = texture2D(tGlow, (p.xz - uBox.xy) * uBox.zw).b * ${MOST.toFixed(2)};
  if (home.w < .5) {                       // a firefly: wanders round its bush, and glows for a moment every few seconds
    p += vec3(sin(t * (.21 + .2 * luck.x) + luck.y * 6.28) * 1.2 + sin(t * .9 + luck.z * 9.) * .22, sin(t * .53 + luck.w * 6.28) * .32 + .1 * sin(t * 2.1 + luck.x * 9.), cos(t * (.25 + .16 * luck.z) + luck.x * 6.28) * .9);
    float glow = pow(max(0., sin(t * (.7 + .8 * luck.w) + luck.x * 6.28)), 3.); size = .1 + .05 * glow; vC = vec4(vec3(.75, 1., .16) * (.25 + 5. * glow), 1.);
  } else if (home.w < 1.5) {               // a spark that climbs out of a lantern and goes out on the way up. No flame, no spark
    float f = fract(t / (2.2 + 2.4 * luck.x) + luck.y), w = luck.z * 6.28 + f * (3. + 5. * luck.w); p += vec3(sin(w) * (.06 + .34 * f), .16 + f * (1.1 + 1.3 * luck.x), cos(w) * (.06 + .34 * f)) + vec3(.35 * f * f, 0., 0.);
    size = .055 * (1. - .5 * f); vC = vec4(mix(vec3(1., .5, .12), vec3(1., .2, .04), f) * (6.5 * (1. - f) * smoothstep(0., .08, f) * smoothstep(.5, 1.1, lamp) * uLampK), 1.);
  } else {                                 // a petal: down from somewhere above, turning over, a little to the side
    float L = 9. + 7. * luck.x, f = fract(t / L + luck.y); p += vec3(f * 2.6 + .5 * sin(t * .8 + luck.z * 6.28), -f * p.y, .4 * cos(t * .6 + luck.w * 6.28)); float a = t * (1.2 + luck.z) + luck.w * 6.28, b = t * (.8 + luck.x) + luck.y * 9.;
    right = vec3(cos(a), sin(b) * .5, sin(a)); up = normalize(cross(right, vec3(sin(b), 1., cos(b)))); size = .062; vCover = 1.;
    vC = vec4(mix(vec3(.95, .5, .68), vec3(.95, .85, .9), luck.w) * (uFig * .5 + uFigMoon * .7 + uLamp * min(lamp, 1.2) * uLampK * .6), smoothstep(0., .06, f) * smoothstep(1., .96, f));
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (right * q.x + up * q.y) * size, 1.); vC.a *= uShow;
}`;
const FRAG = `varying vec2 vQ; varying vec4 vC; varying float vCover;
void main() {
  float r = dot(vQ, vQ), a; if (vCover > .5) { vec2 q = vQ * vec2(1., 1.55); a = 1. - smoothstep(.72, 1., dot(q, q)); } else a = r < 1. ? exp(-r * 5.) * (1. - r) : 0.; gl_FragColor = vec4(vC.rgb, 1.);
  #include <colorspace_fragment>
  a *= vC.a; gl_FragColor = vec4(gl_FragColor.rgb * a, a * vCover);
}`;
// Bushes that fireflies like, and where petals come from.
const HAUNTS = [[-5.1, 9.2], [5, 9.2], [-4.7, -7.2], [5, -7.2], [-8.5, -6.3], [12, 4.8], [-12.8, 3], [-13.6, 14], [-7, 21], [6, 21.4], [0, 23], [10.6, 18], [-13.8, -13.6], [9.8, -17], [-1.4, 14.6]], BLOSSOM = [[-8.6, -6.5], [-5, 9], [4.4, 9], [0, 0], [-1, -11], [-12, 8], [0, 15.5], [9, 0], [-9, 16], [8, 16]];
// flies, sparks, petals: how many of each. Everything about them is worked out on the graphics chip from the clock, in one draw.
function air({ flies, sparks, petals }) {
  let seed = 4711; const r = (a = 0, b = 1) => { seed = seed * 16807 % 2147483647; return a + (b - a) * (seed - 1) / 2147483646; }, home = [], luck = [], put = (x, y, z, kind) => { home.push(x, y, z, kind); luck.push(r(), r(), r(), r()); };
  for (let i = 0; i < flies; i++) { const [x, z] = HAUNTS[i % HAUNTS.length]; put(x + r(-1.6, 1.6), r(0.7, 1.9), z + r(-1.3, 1.3), 0); } for (let i = 0; i < sparks; i++) { const [x, z, out] = LAMPS[i % LAMPS.length]; put(x + (out || 0) * 0.35, LAMP_Y, z, 1); } for (let i = 0; i < petals; i++) { const [x, z] = BLOSSOM[i % BLOSSOM.length]; put(x + r(-4, 2.4), r(3.4, 5.4), z + r(-3.6, 3.6), 2); }
  const q = new T.PlaneGeometry(2, 2), g = new T.InstancedBufferGeometry(), { uTime, uLampK, uBox, uFig, uFigMoon, uLamp, tGlow } = LIGHT; g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('home', new T.InstancedBufferAttribute(new Float32Array(home), 4)); g.setAttribute('luck', new T.InstancedBufferAttribute(new Float32Array(luck), 4)); g.instanceCount = home.length / 4;
  const m = new T.Mesh(g, new T.ShaderMaterial({ name: 'night air', vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime, uLampK, uBox, uFig, uFigMoon, uLamp, tGlow, uShow: { value: 0 } }, transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true })); m.name = 'night air'; m.frustumCulled = false; m.renderOrder = 4; return m;
}

// Which events throw up water, and how much of it.
const SPLASH = { land: 2.6, launch: 1.6, strike: 1.8, smash: 4, roll: 2, bark: 2.4, bounce: 1.4, net: 2.6, fall: 1.4 }, STRIDE = 0.62;

export class Desktop {
  constructor(view) {
    const { extras } = view.tier; this.view = view; this.extras = extras; this.walked = new WeakMap();
    // More leaves, in the paint the other plants already have, so no shader more.
    const plants = this.plants = new Fixed(), one = plants.add(garden(extras.leaves)); inSight(trim(plants.build(view.scene, 'garden', view.foliage.mesh.material), { picture: false }), [[one, 1]]); view.shadows.adopt();
    this.air = air(extras.air); view.scene.add(this.air); if (view.sprites && 'rich' in view.sprites) view.sprites.rich = extras.sparks;          // how many sparks, embers and puffs a blow throws, against a phone's 1
    this.mirror = view.post.hdr === 'half' ? new Mirror(view, extras) : null;           // it needs to know where nothing was drawn, and only this format can say
    this.quality(view.step);
  }
  before(r) { this.mirror?.draw(r, this.view.scene, this.view.camera); }
  resize(w, h) { this.mirror?.resize(w, h); }
  react(e) { const k = SPLASH[e.type]; if (k && e.x !== undefined) this.mirror?.ring(e.x, e.z, k, this.view.clock); }
  frame(dt, sim) {
    const { view, air } = this, up = view.mode === 'plan' || view.mode === 'map' ? 0 : 1, show = air.material.uniforms.uShow; show.value += (up - show.value) * min(1, max(0, dt) * 3); if (abs(up - show.value) < 0.01) show.value = up; air.visible = show.value > 0;
    if (!sim || !this.mirror?.on || !(dt > 0)) return; this.step(sim.bella, 1.5); this.step(sim.indy, 1.1); for (const p of sim.poms) this.step(p, 0.9); for (const c of sim.cats) if (!(c.air > 0) && c.state !== 'netted' && c.state !== 'hole') this.step(c, c.type === 'chonk' ? 2.6 : 1);
  }
  // One ring for every stride, where it lands. Nothing is written on whoever walks: the simulation must not know.
  step(e, k) {
    let w = this.walked.get(e); if (!w) { this.walked.set(e, { x: e.x, z: e.z, d: 0 }); return; } const l = hypot(e.x - w.x, e.z - w.z); w.x = e.x; w.z = e.z; if (l > 3) return; w.d += l;
    if (w.d > STRIDE) { w.d %= STRIDE; const at = this.view.look; if (hypot(e.x - at.x, e.z - at.z) < 14) this.mirror.ring(e.x, e.z, k, this.view.clock); }
  }
  // Only switches and counts, so no step ever needs a new shader.
  quality(step) { if (this.mirror) this.mirror.on = step.mirror; const { ao } = this.view.post; if (ao) ao.on = step.gtao; this.air.geometry.instanceCount = floor(this.air.geometry.attributes.home.count * step.sprites); }
  newNight() { this.mirror?.dry(); }
  restore() { this.mirror?.restore(); }
  bytes() { return this.mirror ? this.mirror.bytes() : 0; }          // view.js counts every shape in the scene itself
}
