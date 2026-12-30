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
import { MOST } from './glow.js';
import { LAMPS } from './config.js';

const { min, max, round } = Math;
export const CELLS = 7;              // squares along each side of a card. The lanterns are looked up at every corner of them
// x, z: the middle. w, d: half its size across and along the street. y: height. k: how thick. up: 1 stands upright, and d is then half its height.
export const BEDS = [
  { x: -12.8, z: -3, w: 3.6, d: 6.4, y: 0.55, k: 1 }, { x: -12.8, z: 7.2, w: 3.6, d: 6, y: 0.5, k: 1 }, { x: 0, z: -14.2, w: 7.6, d: 4, y: 0.6, k: 0.9 }, { x: 0, z: -24, w: 4.6, d: 6, y: 0.7, k: 1 },
  { x: -10.4, z: 16.6, w: 5.6, d: 4.4, y: 0.5, k: 0.95 }, { x: 9.2, z: 16.4, w: 5, d: 4.4, y: 0.5, k: 0.95 }, { x: 12.6, z: 0.2, w: 5.4, d: 3.1, y: 0.5, k: 0.9 }, { x: 0, z: 9.6, w: 4.6, d: 5.2, y: 0.42, k: 0.85 },
  { x: 0, z: -30, w: 30, d: 3.4, y: 2.2, k: 1, up: 1 }, { x: -9.4, z: -13.2, w: 5.6, d: 3.6, y: 0.7, k: 0.9 }, { x: 0, z: -0.6, w: 7, d: 6.6, y: 0.5, k: 0.9 }, { x: 0, z: 19, w: 6, d: 3.4, y: 0.5, k: 0.8 },
  { x: -5.6, z: -1.6, w: 3.2, d: 5.4, y: 0.75, k: 0.85 }, { x: 6, z: -12.6, w: 4, d: 3.8, y: 0.65, k: 0.8 }, { x: 6.4, z: 13.4, w: 4.4, d: 2.8, y: 0.7, k: 0.8 }, { x: -6.4, z: 13.2, w: 4.6, d: 2.8, y: 0.7, k: 0.8 },
  { x: 0, z: -44, w: 46, d: 5, y: 3.4, k: 0.95, up: 1 }, { x: -13.4, z: -13, w: 3.6, d: 4, y: 0.9, k: 0.85 }, { x: -12.6, z: 2.2, w: 3.2, d: 5.4, y: 1.05, k: 0.6 }, { x: 14.6, z: -0.4, w: 3.8, d: 2.9, y: 0.95, k: 0.65 },
  { x: 0, z: -7.6, w: 5.4, d: 3.2, y: 0.8, k: 0.8 }, { x: -13.8, z: 18.4, w: 3.4, d: 3.4, y: 0.95, k: 0.7 }, { x: 11.2, z: 18.8, w: 3.4, d: 3, y: 0.95, k: 0.7 }, { x: 0, z: -19.6, w: 5.2, d: 3, y: 1.15, k: 0.7 },
  // Desktop only from here on: a second layer, a little higher, over the banks that matter.
  { x: -12.4, z: -7.6, w: 3.4, d: 4, y: 1.2, k: 0.55 }, { x: -13, z: 11.4, w: 3.4, d: 3.4, y: 1.1, k: 0.55 }, { x: 3.4, z: -14.6, w: 5, d: 3, y: 1.15, k: 0.55 }, { x: -4.2, z: -11.8, w: 4.6, d: 2.8, y: 1.05, k: 0.55 },
  { x: 0, z: -62, w: 64, d: 7, y: 5, k: 0.9, up: 1 }, { x: 0, z: 23.4, w: 20, d: 3.4, y: 0.7, k: 0.9 }, { x: -19.6, z: 2, w: 3.4, d: 20, y: 0.8, k: 0.9 }, { x: 19.6, z: 2, w: 3.4, d: 20, y: 0.8, k: 0.9 },
  { x: -3.4, z: 5.2, w: 3, d: 2.6, y: 0.9, k: 0.5 }, { x: 3.6, z: 5.4, w: 3, d: 2.6, y: 0.9, k: 0.5 }, { x: 4, z: -4.4, w: 3.6, d: 3, y: 0.9, k: 0.5 }, { x: -3.6, z: 3.6, w: 3.6, d: 3, y: 0.95, k: 0.45 },
  { x: 9.6, z: 1.6, w: 3.4, d: 2, y: 1, k: 0.5 }, { x: -8.8, z: 19.6, w: 4, d: 2.4, y: 1.05, k: 0.55 }, { x: 5.4, z: 19.4, w: 4, d: 2.4, y: 1.05, k: 0.55 }, { x: 1.4, z: 15.4, w: 4.2, d: 2.6, y: 1, k: 0.45 },
  { x: -15, z: -26, w: 9, d: 4.6, y: 0.9, k: 0.9 }, { x: 15, z: -26, w: 9, d: 4.6, y: 0.9, k: 0.9 }, { x: -18, z: -36, w: 14, d: 3, y: 2, k: 0.7, up: 1 }, { x: 18, z: -37, w: 14, d: 3, y: 2, k: 0.7, up: 1 },
  { x: -14, z: 4.6, w: 2.4, d: 4, y: 1.5, k: 0.4 }, { x: -11.8, z: -9.8, w: 3, d: 2.4, y: 1.5, k: 0.4 }, { x: 0.6, z: -16.4, w: 6, d: 2.2, y: 1.6, k: 0.45 }, { x: 13, z: 14.2, w: 3, d: 2.4, y: 1.3, k: 0.45 },
];

// Under every lantern hangs a cone of lit air. It goes out with its flame, because it reads how bright the street is right there.
export const CONES = LAMPS.map(([x, z, out]) => ({ x: x + (out || 0) * 0.35, z }));
const CONE_W = 1.75, CONE_H = 2.75;
// Shafts of moonlight that come down through the haze, and of sunlight once the morning is here. They lean the way the shadows fall.
export const SHAFTS = [[-3, -3.6, 1.3, 1], [2, -1.4, 0.9, 0.85], [4.8, -5, 1.4, 0.9], [-12, -2.6, 1.2, 0.9], [-13, 5.6, 0.9, 0.8], [1, -14.2, 1.7, 1], [1.6, 10.8, 1.2, 0.8], [10.4, 17, 1.3, 0.85], [-7.4, 17.2, 1.2, 0.85], [2.6, -26, 2.4, 1]].map(([x, z, w, k]) => ({ x, z, w, d: 0, y: 6.5, k, up: 3 }));

// way.w says what a card is: 0 lies flat, 1 stands upright, 2 is a cone of light, 3 a shaft.
const VERTEX = `attribute vec4 bed; attribute vec4 way; varying vec3 vP, vLamp; varying vec4 vK; varying float vCone;
uniform sampler2D tGlow; uniform vec4 uBox; uniform vec3 uStage, uLamp, uMoonDir, uShine; uniform float uTime, uLampK, uThick, uShow, uBeams, uDay;
float lampAt(vec2 p) { vec2 in_ = step(uBox.xy, p) * step(p, uBox.xy + 1. / uBox.zw); return texture2D(tGlow, (p - uBox.xy) * uBox.zw).b * ${MOST.toFixed(2)} * uLampK * in_.x * in_.y; }
void main() {
  vec2 q = position.xy; float seed = way.z, up = min(way.w, 1.); vec3 p, eye = cameraPosition; vCone = max(0., way.w - 1.); vec3 warm = uLamp * vec3(1., .66, .36);
  if (vCone > 1.5) {
    float h = q.y * .5 + .5; vec3 foot = vec3(bed.x + .5 * sin(uTime * .07 + seed * 6.3), 0., bed.y); p = foot + uMoonDir * (h * way.x / max(.4, uMoonDir.y)) + normalize(cross(uMoonDir, eye - foot)) * q.x * bed.z * mix(1., .72, h) * step(.01, uBeams);
    float clear = mix(1., smoothstep(2.6, 7.4, distance(p.xz, uStage.xy)), step(.001, uStage.z)); vLamp = uShine * way.y * mix(.14, .28, min(uDay * 3., 1.)); vK = vec4(q.x, h, seed, uShow * uBeams * clear * smoothstep(4., 11., distance(eye, p)));
  } else if (vCone > .5) {
    // It turns to face you round its own post, narrow at the flame and wide at the ground.
    vec2 to = normalize(eye.xz - bed.xy + .0001); float h = q.y * .5 + .5; p = vec3(bed.x, way.x * h, bed.y) + vec3(to.y, 0., -to.x) * q.x * bed.z * mix(1., .16, h); p.xz += to * .12;
    float lamp = lampAt(bed.xy), off = distance(eye, p); vLamp = warm * lamp; vK = vec4(q.x, h, seed, uShow * smoothstep(3., 9., off) * (.5 + .5 * uThick));
  } else {
    p = mix(vec3(bed.x + q.x * bed.z, way.x, bed.y - q.y * bed.w), vec3(bed.x + q.x * bed.z, way.x + q.y * bed.w, bed.y), up);
    p.xz += .7 * vec2(sin(uTime * .13 + seed * 6.3), cos(uTime * .1 + seed * 9.1)); p.y += (1. - up) * .16 * sin(p.x * .8 + uTime * .37 + seed * 5.) * cos(p.z * .7 - uTime * .29);
    vec3 v = eye - p; float off = length(v), seen = smoothstep(.07, .38, abs(mix(v.y, v.z, up)) / off) * smoothstep(3., 9., off);
    float clear = mix(1., smoothstep(3.6, 8.4, distance(p.xz, uStage.xy)), step(.001, uStage.z));
    vLamp = warm * vec3(1., 1.16, 1.5) * min(pow(lampAt(p.xz), 1.7), .9) * .3; vK = vec4(q, up, way.y * seen * clear * uThick * uShow);
  }
  vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
// Mist covers what is behind it, light only adds to it. Colours leave here already multiplied by how much there is of them, so one draw can do both.
const FRAGMENT = `varying vec3 vP, vLamp; varying vec4 vK; varying float vCone; uniform sampler2D tGrain; uniform vec3 uMist, uHaze; uniform float uTime;
void main() {
  vec3 c; float k, cover = 1.;
  if (vCone > 1.5) {
    float side = 1. - vK.x * vK.x, ray = texture2D(tGrain, vec2(vK.x * .17 + vK.z, uTime * .005 + vK.z * 3.)).r, dust = texture2D(tGrain, vP.xz * .06 + vec2(vP.y * .07, uTime * .012)).r;
    c = vLamp; k = side * side * smoothstep(.28, .72, ray) * (.55 + .9 * dust) * (1. - smoothstep(.5, 1., vK.y)) * smoothstep(0., .14, vK.y) * vK.w; cover = 0.;
  } else if (vCone > .5) {
    float side = 1. - vK.x * vK.x, dust = texture2D(tGrain, vec2(vK.x * .16 + vK.z, vP.y * .12 - uTime * .021)).r; side *= side;
    c = vLamp; k = side * (.1 + .9 * vK.y * vK.y) * (1. - smoothstep(.86, 1., vK.y)) * smoothstep(0., .3, vK.y) * (.35 + 1.1 * dust) * .3 * vK.w; cover = 0.;
  } else {
    vec2 e = vK.xy * vK.xy; float rim = (1. - e.x * e.x) * (1. - e.y * e.y); rim *= rim; if (vK.w * rim < .004) discard;
    vec3 v = normalize(vP - cameraPosition); vec2 at = mix(vP.xz, vec2(vP.x * .45, vP.y * 1.1 + vP.z), vK.z), on = mix(v.xz / max(.35, -v.y), v.xy, vK.z);
    // Two layers of the same bank, drifting apart; the second one is seen further along the line of sight. The first one bends the second, which curls it into wisps.
    float a = texture2D(tGrain, at * .047 + uTime * vec2(.0078, .003)).r, slow = texture2D(tGrain, at * .017 + uTime * .0021).a, b = texture2D(tGrain, (at + on * .8 + (a - .5) * 3.4) * .088 - uTime * vec2(.0042, .0086) + .37).r;
    float n = a * .5 + b * .4 + slow * .2; k = min(smoothstep(.28, .66, n) * rim * vK.w * 1.1, .6);          // never so thick that a cat could hide in it
    // Thick places catch the moon, thin ones are in the shade of what lies above them.
    // Near a flame its gold drowns the moon's blue; the two added together would come out pink.
    c = mix(uHaze, uMist, clamp((n - .3) * 2.4, .25, 1.25)) * (1. - .8 * min(vLamp.r * 1.3, 1.)) + vLamp * (.45 + 1.1 * b);
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * k, k * cover);
}`;

export class Fog {
  constructor(view) {
    this.view = view; this.most = min(view.tier.fog, BEDS.length); this.show = 0; this.beams = 1;
    // One square, cut into small ones so that light from a lantern can fall on part of a card. The cones come first, so thinning the mist never takes them.
    const g = new T.InstancedBufferGeometry(), sheet = new T.PlaneGeometry(2, 2, CELLS, CELLS), all = [...CONES.map(c => ({ x: c.x, z: c.z, w: CONE_W, d: 0, y: CONE_H, k: 1, up: 2 })), ...SHAFTS, ...BEDS.slice(0, this.most)]; g.index = sheet.index; g.setAttribute('position', sheet.attributes.position);
    const bed = new Float32Array(all.length * 4), way = new Float32Array(all.length * 4); all.forEach((b, i) => { bed.set([b.x, b.z, b.w, b.d], i * 4); way.set([b.y, b.k, (i * 0.618 + 0.1) % 1, b.up || 0], i * 4); });
    g.setAttribute('bed', new T.InstancedBufferAttribute(bed, 4)); g.setAttribute('way', new T.InstancedBufferAttribute(way, 4));
    const { tGlow, uBox, uStage, uLamp, uTime, uLampK, uThick, tGrain, uMist, uHaze, uMoonDir, uShine, uDay } = LIGHT; this.uShow = { value: 0 }; this.uBeams = { value: 1 };
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, forceSinglePass: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { tGlow, uBox, uStage, uLamp, uTime, uLampK, uThick, tGrain, uMist, uHaze, uMoonDir, uShine, uDay, uShow: this.uShow, uBeams: this.uBeams } }));
    this.mesh.name = 'mist'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -0.5; view.scene.add(this.mesh);          // over the shade at everyone's feet, under every effect
    this.quality(view.step);
  }
  react(e) {}
  // From straight above, over the planning map, the mist would only be in the way.
  frame(dt, sim) {
    const { mode } = this.view, want = mode === 'plan' || mode === 'map' ? 0 : 1; this.show += (want - this.show) * min(1, max(0, dt) * (want ? 1.6 : 6)); if (Math.abs(want - this.show) < 0.01) this.show = want;
    this.uShow.value = this.show; this.mesh.visible = this.show > 0; const b = this.uBeams; b.value += Math.sign(this.beams - b.value) * min(Math.abs(this.beams - b.value), max(0, dt) * 0.8);
  }
  // The mist gives way first. Where a step takes a quarter of the effects, half of the mist goes, and a quarter of it is all that stays when they are halved.
  // The shafts are wide, so they are the first to go.
  quality(step) { this.beams = step.sprites < 1 || step.fog < 1 ? 0 : 1; this.mesh.geometry.instanceCount = CONES.length + SHAFTS.length + round(this.most * min(step.fog, max(0.25, 2 * step.sprites - 1))); }
  newNight() {}
  restore() {}
  bytes() { return 0; }              // its few corners are counted with everything else in the scene, and its noise is light.js's own
}
