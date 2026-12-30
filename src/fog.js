// Low mist that lanterns light up: a few dozen soft cards in one draw. The haze that far things fade into is not here, it is in light.js.
//
// Most cards lie flat at knee height and take their pattern from the street below, so where two overlap they read as one bank. Each looks
// into itself twice, once further along the line of sight, and that gives it depth as the camera moves. A few stand upright beyond
// the gate, where the camera looks along the ground. Nothing here reads the depth of the scene, which a phone would pay dearly for:
// a card fades out toward its rim, close to the camera, seen edge on, and within six metres of Bella.
//
// The cards are listed from the ones the picture needs most to the ones it can lose. When frames run slow, the end of the list goes first.
import * as T from 'three';
import { LIGHT } from './light.js';
import { BOX, MOST } from './glow.js';

const { min, max, round } = Math;
export const CELLS = 7;              // squares along each side of a card. The lanterns are looked up at every corner of them
// x, z: the middle. w, d: half its size across and along the street. y: height. k: how thick. up: 1 stands upright, and d is then half its height.
export const BEDS = [
  { x: -12.8, z: -3, w: 3.6, d: 6.4, y: 0.55, k: 1 }, { x: -12.8, z: 7.2, w: 3.6, d: 6, y: 0.5, k: 1 }, { x: 0, z: -14.2, w: 7.6, d: 4, y: 0.6, k: 0.9 }, { x: 0, z: -24, w: 4.6, d: 6, y: 0.7, k: 1 },
  { x: -10.4, z: 16.6, w: 5.6, d: 4.4, y: 0.5, k: 0.95 }, { x: 9.2, z: 16.4, w: 5, d: 4.4, y: 0.5, k: 0.95 }, { x: 12.6, z: 0.2, w: 5.4, d: 3.1, y: 0.5, k: 0.9 }, { x: 0, z: 8.6, w: 4.2, d: 4.4, y: 0.42, k: 0.7 },
  { x: 0, z: -30, w: 30, d: 3.4, y: 2.2, k: 1, up: 1 }, { x: -9.4, z: -13.2, w: 5.6, d: 3.6, y: 0.7, k: 0.9 }, { x: 0, z: 0, w: 6.4, d: 6, y: 0.5, k: 0.62 }, { x: 0, z: 19, w: 6, d: 3.4, y: 0.5, k: 0.8 },
  { x: -5.6, z: -1.6, w: 2.8, d: 5, y: 0.75, k: 0.7 }, { x: 6, z: -12.6, w: 4, d: 3.8, y: 0.65, k: 0.8 }, { x: 6.4, z: 13.4, w: 4.4, d: 2.8, y: 0.7, k: 0.8 }, { x: -6.4, z: 13.2, w: 4.6, d: 2.8, y: 0.7, k: 0.8 },
  { x: 0, z: -44, w: 46, d: 5, y: 3.4, k: 0.95, up: 1 }, { x: -13.4, z: -13, w: 3.6, d: 4, y: 0.9, k: 0.85 }, { x: -12.6, z: 2.2, w: 3.2, d: 5.4, y: 1.05, k: 0.6 }, { x: 14.6, z: -0.4, w: 3.8, d: 2.9, y: 0.95, k: 0.65 },
  { x: 0, z: -7.6, w: 4.6, d: 2.6, y: 0.8, k: 0.6 }, { x: -13.8, z: 18.4, w: 3.4, d: 3.4, y: 0.95, k: 0.7 }, { x: 11.2, z: 18.8, w: 3.4, d: 3, y: 0.95, k: 0.7 }, { x: 0, z: -19.6, w: 5.2, d: 3, y: 1.15, k: 0.7 },
  // Desktop only from here on: a second layer, a little higher, over the banks that matter.
  { x: -12.4, z: -7.6, w: 3.4, d: 4, y: 1.2, k: 0.55 }, { x: -13, z: 11.4, w: 3.4, d: 3.4, y: 1.1, k: 0.55 }, { x: 3.4, z: -14.6, w: 5, d: 3, y: 1.15, k: 0.55 }, { x: -4.2, z: -11.8, w: 4.6, d: 2.8, y: 1.05, k: 0.55 },
  { x: 0, z: -62, w: 64, d: 7, y: 5, k: 0.9, up: 1 }, { x: 0, z: 23.4, w: 20, d: 3.4, y: 0.7, k: 0.9 }, { x: -19.6, z: 2, w: 3.4, d: 20, y: 0.8, k: 0.9 }, { x: 19.6, z: 2, w: 3.4, d: 20, y: 0.8, k: 0.9 },
  { x: -3.4, z: 5.2, w: 3, d: 2.6, y: 0.9, k: 0.5 }, { x: 3.6, z: 5.4, w: 3, d: 2.6, y: 0.9, k: 0.5 }, { x: 4, z: -4.4, w: 3.6, d: 3, y: 0.9, k: 0.5 }, { x: -3.6, z: 3.6, w: 3.6, d: 3, y: 0.95, k: 0.45 },
  { x: 9.6, z: 1.6, w: 3.4, d: 2, y: 1, k: 0.5 }, { x: -8.8, z: 19.6, w: 4, d: 2.4, y: 1.05, k: 0.55 }, { x: 5.4, z: 19.4, w: 4, d: 2.4, y: 1.05, k: 0.55 }, { x: 1.4, z: 15.4, w: 4.2, d: 2.6, y: 1, k: 0.45 },
  { x: -15, z: -26, w: 9, d: 4.6, y: 0.9, k: 0.9 }, { x: 15, z: -26, w: 9, d: 4.6, y: 0.9, k: 0.9 }, { x: -18, z: -36, w: 14, d: 3, y: 2, k: 0.7, up: 1 }, { x: 18, z: -37, w: 14, d: 3, y: 2, k: 0.7, up: 1 },
  { x: -14, z: 4.6, w: 2.4, d: 4, y: 1.5, k: 0.4 }, { x: -11.8, z: -9.8, w: 3, d: 2.4, y: 1.5, k: 0.4 }, { x: 0.6, z: -16.4, w: 6, d: 2.2, y: 1.6, k: 0.45 }, { x: 13, z: 14.2, w: 3, d: 2.4, y: 1.3, k: 0.45 },
];

const VERTEX = `attribute vec4 bed; attribute vec4 way; varying vec3 vP, vLamp; varying vec4 vK;
uniform sampler2D tGlow; uniform vec4 uBox; uniform vec3 uStage, uLamp; uniform float uTime, uLampK, uThick, uShow;
void main() {
  vec2 q = position.xy; float up = way.w, seed = way.z;
  vec3 p = mix(vec3(bed.x + q.x * bed.z, way.x, bed.y - q.y * bed.w), vec3(bed.x + q.x * bed.z, way.x + q.y * bed.w, bed.y), up);
  p.xz += .7 * vec2(sin(uTime * .13 + seed * 6.3), cos(uTime * .1 + seed * 9.1)); p.y += (1. - up) * .16 * sin(p.x * .8 + uTime * .37 + seed * 5.) * cos(p.z * .7 - uTime * .29);
  vec3 v = cameraPosition - p; float off = length(v), seen = smoothstep(.07, .38, abs(mix(v.y, v.z, up)) / off) * smoothstep(3., 9., off);
  float clear = mix(1., smoothstep(4.6, 9.5, distance(p.xz, uStage.xy)), step(.001, uStage.z));
  float lamp = texture2D(tGlow, (p.xz - uBox.xy) * uBox.zw).b * ${MOST.toFixed(2)} * uLampK; vec2 in_ = step(uBox.xy, p.xz) * step(p.xz, uBox.xy + 1. / uBox.zw);
  vP = p; vLamp = uLamp * vec3(1., .66, .36) * pow(lamp, 1.35) * .62 * in_.x * in_.y; vK = vec4(q, up, way.y * seen * clear * uThick * uShow);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const FRAGMENT = `varying vec3 vP, vLamp; varying vec4 vK; uniform sampler2D tGrain; uniform vec3 uMist, uHaze; uniform float uTime;
void main() {
  vec2 e = abs(vK.xy); e *= e; float rim = (1. - e.x * e.x) * (1. - e.y * e.y); rim *= rim; if (vK.w * rim < .004) discard;
  vec3 v = normalize(vP - cameraPosition); vec2 at = mix(vP.xz, vec2(vP.x * .45, vP.y * 1.1 + vP.z), vK.z), on = mix(v.xz / max(.35, -v.y), v.xy, vK.z);
  // Two layers of the same bank, drifting apart; the second one is seen further along the line of sight.
  float a = texture2D(tGrain, at * .052 + uTime * vec2(.0088, .0034)).r, b = texture2D(tGrain, (at + on * .8) * .097 - uTime * vec2(.0046, .0092) + .37).r, slow = texture2D(tGrain, at * .019 + uTime * .0021).a;
  float n = a * .56 + b * .34 + slow * .2, k = smoothstep(.36, .74, n) * rim * vK.w;
  // Thick places catch the moon, thin ones are in the shade of what lies above them.
  vec3 c = mix(uHaze, uMist, clamp((n - .3) * 2.3, .2, 1.15)) + vLamp * (.5 + 1. * b); gl_FragColor = vec4(c, min(k * .92, .72));
  #include <colorspace_fragment>
}`;

export class Fog {
  constructor(view) {
    this.view = view; this.most = min(view.tier.fog, BEDS.length); this.show = 0;
    // One square, cut into small ones so that light from a lantern can fall on part of a card.
    const g = new T.InstancedBufferGeometry(), sheet = new T.PlaneGeometry(2, 2, CELLS, CELLS); g.index = sheet.index; g.setAttribute('position', sheet.attributes.position);
    const bed = new Float32Array(this.most * 4), way = new Float32Array(this.most * 4); BEDS.slice(0, this.most).forEach((b, i) => { bed.set([b.x, b.z, b.w, b.d], i * 4); way.set([b.y, b.k, (i * 0.618 + 0.1) % 1, b.up || 0], i * 4); });
    g.setAttribute('bed', new T.InstancedBufferAttribute(bed, 4)); g.setAttribute('way', new T.InstancedBufferAttribute(way, 4)); g.instanceCount = this.most;
    const { tGlow, uBox, uStage, uLamp, uTime, uLampK, uThick, tGrain, uMist, uHaze } = LIGHT; this.uShow = { value: 0 };
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, forceSinglePass: true, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { tGlow, uBox, uStage, uLamp, uTime, uLampK, uThick, tGrain, uMist, uHaze, uShow: this.uShow } }));
    this.mesh.name = 'mist'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -0.5; view.scene.add(this.mesh);          // over the shade at everyone's feet, under every effect
    this.quality(view.step);
  }
  react(e) {}
  // From straight above, over the planning map, the mist would only be in the way.
  frame(dt, sim) {
    const { mode } = this.view, want = mode === 'plan' || mode === 'map' ? 0 : 1; this.show += (want - this.show) * min(1, max(0, dt) * (want ? 1.6 : 6)); if (Math.abs(want - this.show) < 0.01) this.show = want;
    this.uShow.value = this.show; this.mesh.visible = this.show > 0 && this.mesh.geometry.instanceCount > 0;
  }
  // The mist is the first thing to thin out: it goes with the sprites a step before the tier asks for fewer cards.
  quality(step) { this.mesh.geometry.instanceCount = round(this.most * min(step.fog, step.sprites)); }
  newNight() {}
  restore() {}
  bytes() { return 0; }              // its few corners are counted with everything else in the scene, and its noise is light.js's own
}
