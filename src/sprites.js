// Everything soft or hot that flies about: smoke, hit bursts, melted cheese, sparks, embers, crumbs, stars. All in one draw.
// The pictures are flipbooks on one sheet, drawn by tools/bake-flipbooks.mjs. The graphics chip moves every sprite; this
// file only says where and when each one starts, and what a blow is made of.
//
// view.js calls:  react(e) after its own reactions to an event   frame(dt, sim) before anything is drawn, sim is null outside a night
//   quality(step) a step from tiers.js: counts only   newNight()   restore() the chip came back empty   bytes()
import * as T from 'three';
import { maps, textureBytes } from './ktx.js';
import { BOOKS, SHEET, reach } from './ktx-sheet.js';
import { EXTENT } from '../assets/fx/extent.js';
import { LIGHT } from './paint.js';
import { Stage } from './batch.js';
import { BARK_REACH, BARK_HALF } from './sim.js';
export { BOOKS, SHEET, reach };

const { sin, cos, min, max, sign, PI, atan2, hypot, random, ceil, floor } = Math, between = (a, b) => a + random() * (b - a), C = new T.Color();
export const QUAY = 21.6;            // the street ends under the low wall here (town.js); past it is water, and nothing may lie on that
// One front for the air, ground, reflected light and dust. The first
// twelve percent is the distance from Bella's centre to her muzzle.
const INITIAL = .12, EASE = 2.2;
export const BARK_WAVE = {
  life: .5,
  shader: `1. - ${1 - INITIAL} * pow(1. - f, ${EASE})`,
  radius(age) {
    return BARK_REACH * (1 - (1 - INITIAL) * (1 - min(1, max(0, age / this.life))) ** EASE);
  },
  arrival(r) {
    const rest = (1 - r / BARK_REACH) / (1 - INITIAL);
    return this.life * (1 - min(1, max(0, rest)) ** (1 / EASE));
  },
};
const STARS = 48, EYES = 48;         // places kept for the stars round dizzy heads, and for the shine in cats' eyes, two to a cat
// What the chip has to know about every copy of a shape, four numbers at a time (a0, a1, ...), all in one buffer. The fourth is always the time it starts.
// Only what changed is sent, and it lies side by side, so a whole blow is one small parcel.
// A place where nothing is costs triangles too, even if the chip then throws them away. So a pool that has joined a scene gathers what shows, in the same order, for every picture, and only
// that is sent and drawn. lives: which number of a place says how long it lasts. Whoever wants to look a place up finds them all in geo.userData.places.
export class Pool {
  constructor(n, geo, fours, scene = null, lives = 0, clock = null) {
    const w = fours * 4, d = this.data = new T.InstancedInterleavedBuffer(new Float32Array(n * w).fill(1), w), hang = (d, to) => { d.setUsage(T.DynamicDrawUsage); for (let a = 0; a < fours; a++) to('a' + a, new T.InterleavedBufferAttribute(d, 4, a * 4)); }; this.geo = geo; this.n = n; this.i = 0;
    const all = geo.userData.places = {}; hang(d, (k, a) => { all[k] = a; }); this.live = null;
    if (scene) { this.live = new T.InstancedInterleavedBuffer(new Float32Array(n * w).fill(1), w); this.shown = new Int16Array(n).fill(-1); this.lives = lives; this.clock = clock; Stage.of(scene).players.push({ draw: () => this.gather() }); }
    hang(this.live || d, (k, a) => geo.setAttribute(k, a)); this.clear();
  }
  next() { const i = this.i; this.i = (i + 1) % this.n; return i; }
  put(i, ...v) { this.data.array.set(v, i * this.data.stride); this.send(i); }
  off(i) { this.data.array[i * this.data.stride + 3] = -1e7; this.send(i); }
  send(i) { if (this.live) { this.fresh = true; return; } const d = this.data; d.addUpdateRange(i * d.stride, d.stride); d.needsUpdate = true; }
  clear() { const d = this.data; for (let i = 3; i < d.array.length; i += d.stride) d.array[i] = -1e7; this.fresh = true; d.clearUpdateRanges(); d.needsUpdate = true; }
  // What shows at this moment, by the shaders' own rule: it has begun and is not over. With nothing new and nobody gone since the last picture, nothing is sent.
  gather() {
    const { data: { array: from, stride: w }, live, shown, lives } = this, now = Math.fround(this.clock()); let n = 0, same = !this.fresh;
    for (let i = 0, o = 0; o < from.length; i++, o += w) { const t = now - from[o + 3]; if (t < 0 || t >= from[o + lives]) continue; if (shown[n] !== i) { shown[n] = i; same = false; } n++; }
    if (same && this.many === n) return; const to = live.array; for (let k = 0, o = 0; k < n; k++) for (let a = shown[k] * w, end = a + w; a < end;) to[o++] = from[a++];
    if (!n) to[3] = -1e7;          // one that is over: the chip has to have seen this paint at least once before the first blow
    this.many = n; this.fresh = false; this.geo.instanceCount = max(1, n); live.clearUpdateRanges(); live.addUpdateRange(0, max(1, n) * w); live.needsUpdate = true;
  }
}
// How a sprite lies: facing you, along the way it flies, flat on the ground, or tumbling until it lands. HOPS flies like ALONG, and skips once off the street.
// RAYS and RIND face the camera, with their own coordinates for a hollow star and the Gouda wheel.
const RIND = -2, RAYS = -1, FACE = 0, ALONG = 1, FLAT = 2, FALLS = 3, DRIP = 4, HOPS = 5;

const VERT = `
attribute vec4 a0, a1, a2, a3, a4, a5; uniform float uTime, uLampK, uReach[64]; uniform vec4 uBox; uniform sampler2D tGlow; uniform vec3 uFig, uFigMoon, uLamp;
varying vec4 vUv, vC, vK; varying vec2 vUnder; varying float vMix, vHot, vLand, vBody;
vec2 cell(float n, vec2 q) { return (vec2(mod(n, 8.), floor(n / 8.)) + .5 + vec2(q.x, -q.y) * .5) / 8.; }
void main() {
  float t = uTime - a0.w, L = a1.w, f = t / L; if (t < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float g = a4.x, drag = a4.y, k = drag > 0. ? (1. - exp(-drag * t)) / drag : t, way = a3.z; vec3 v = a1.xyz, p = a0.xyz + v * k; p.y -= .5 * g * t * t; v = v * exp(-drag * t) - vec3(0., g * t, 0.);
  bool down = false; float spin = a3.w;
  if (way > 4.5) {                                              // sparks off a grindstone
    float land = (a1.y + sqrt(a1.y * a1.y + 2. * g * max(a0.y - .06, 0.))) / g; if (t > land) { float s = t - land, up = .42 * (g * land - a1.y); p = vec3(a0.x + a1.x * (land + s * .6), max(.05, .06 + up * s - .5 * g * s * s), a0.z + a1.z * (land + s * .6)); v = vec3(a1.x * .6, up - g * s, a1.z * .6); }
  } else if (way > 2.5) {                                            // heavy bits: up, down, one small hop, and then they lie there
    float low = .09, land = (a1.y + sqrt(a1.y * a1.y + 2. * g * max(a0.y - low, 0.))) / g; if (a0.z + a1.z * land > ${QUAY}) { low = -12.; land = 9.; }          // over the wall: gone
    if (t > land) { float s = t - land, hop = .32 * (g * land - a1.y), air = 2. * hop / g, u = min(s, air); p = vec3(a0.x + a1.x * (land + u * .45), max(low, low + hop * u - .5 * g * u * u), a0.z + a1.z * (land + u * .45)); down = way > 3.5 || s > air; spin += (land + u * .5) * (a3.w - 3.14) * 4.; }
    else spin += t * (a3.w - 3.14) * 4.;
  }
  float n = a3.y, at = f * (n - 1.), i = floor(at), out_ = 1. - pow(1. - f, a5.x < .5 ? 6. : 2.), size = a2.w * mix(a5.x, a5.y, out_) * (n > 1.5 ? 1. : 1. - smoothstep(way > 2.5 ? .78 : .5, 1., f));
  vec2 q = position.xy * (way < 0. ? 1. : uReach[int(a3.x + i + .5)]); vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec2 o;
  bool along = way == 1. || way == 5. || way == 4. && !down;
  if (along) {                                                  // stretched by its own speed
    if (way == 1.) q.x *= .3; else if (way == 5.) q.x *= .46; float fast = length(v); vec2 d = normalize(vec2(dot(v, right), dot(v, up)) + 1e-4); o = (d * q.y * (1. + fast * (way == 1. ? .13 : way == 5. ? .19 : .06)) + vec2(d.y, -d.x) * q.x) * size;
  } else {
    if (way == 2. || down) { right = vec3(1., 0., 0.); up = vec3(0., 0., -1.); if (way > 3.5) size *= 1.25; }
    float c = cos(spin), s = sin(spin); o = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
  }
  vec4 eye = viewMatrix * vec4(p + right * o.x + up * o.y, 1.); vLand = way == 2. ? ${QUAY} - p.z + o.y : 1.;
  // Pulled a little toward the camera along the line of sight, so that a puff does not end in a straight line where it meets the ground.
  if (way < .5) eye.xyz *= 1. - min(.4, size * .55) / length(eye.xyz);
  gl_Position = projectionMatrix * eye; vUv = vec4(cell(a3.x + i, q), cell(a3.x + min(i + 1., n - 1.), q)); vMix = at - i;
  float air = a4.w, lamp = texture2D(tGlow, (p.xz - uBox.xy) * uBox.zw).b * 1.6 * uLampK; float body = step(1.01, a5.w), night = min(a5.w, 1.); vUnder = vec2(o.y / max(size, .001), body * min(lamp, 1.6)); vBody = body;
  // Light: at its brightest for the first moments, then its own colour. Paint: lit by the night, and by every lantern and flash near it.
  vHot = air > .5 ? a4.z * mix(.38 + .62 * exp(-f * 5.), 1., step(1.9, air)) : 0.;
  vC = air > .5 ? vec4(a2.rgb, 1. - smoothstep(.55, 1., f)) : vec4(a2.rgb * mix(vec3(1.), uFig * .74 + uFigMoon * .62 + uLamp * min(lamp, 1.2) * .4 * (1. - body), night), a4.z * (1. - smoothstep(.6, 1., f) * .6));
  vK = vec4(air, a5.z, n > 1.5 ? 0. : smoothstep(.5, 1., f) * .5, air > .5 ? exp(-f * 4.) : night);
  if (a3.x == ${BOOKS.crown[0]}.0) { vUnder = q; vBody = 2.; }
  if (way < 0.) { vUv = vec4(q, f, 0.); vBody = way; }
}`;
const FRAG = `
uniform float uSheetRA; uniform sampler2D tSheet; varying vec4 vUv, vC, vK; varying vec2 vUnder; varying float vMix, vHot, vLand, vBody;
// Four long points and four short points, set free of the centre as
// they fly apart. Fold into an octant to draw them all in one sprite.
float pointOfStar(vec2 p, float start, float end, float width, float px) {
  float u = (p.x - start) / (end - start);
  float d = width * min(u * 4., (1. - u) * 1.333) - p.y;
  return smoothstep(-px, px, min(d, min(end - p.x, p.x - start)));
}
void main() {
  if (vLand < 0.) discard;
  float a, cover = 1.; vec3 c;
  if (vBody < -.5) {
    vec2 p = abs(vUv.xy), q = vec2(max(p.x, p.y), min(p.x, p.y));
    float px = clamp(fwidth(vUv.x) * .55, .004, .08);
    float f = vUv.z, start = .055 + .43 * f;
    float axial = pointOfStar(q, start, .98, .098, px);
    float slant = pointOfStar(vec2(q.x + q.y, q.x - q.y) * .7071, start * .86, .72, .079, px);
    float r = length(p), rim = 1. - smoothstep(.008, .033 + px, abs(r - start - .096));
    a = max(max(axial, slant), .53 * rim * (1. - f)) * vC.a;
    c = mix(vC.rgb, vec3(1.), .83 * (1. - smoothstep(start, start + .27, r))) * vHot;
    if (vBody < -1.5) {
      // The rind splits into eight arcs, with the same brass studs as the
      // turning court. Leave the centre open as the wheel flies apart.
      float edge = .26 + .54 * f * (2. - f), d = r - edge;
      float gap = min(q.y, (q.x - q.y) * .7071);
      float arc = min(.046 - abs(d), gap - .092 - .075 * f);
      float stud = .046 - length(q - vec2(.92388, .38268) * (edge + .05));
      float trim = smoothstep(-px, px, max(arc, stud));
      vec3 gold = mix(vec3(1., .28, .012), vec3(1., .87, .4), smoothstep(-.012, .022, d));
      c = mix(c, gold * vHot, trim);
      a = max(a, trim * vC.a);
    }
    cover = .62;
  } else {
    vec4 tap = mix(texture2D(tSheet, vUv.xy), texture2D(tSheet, vUv.zw), vMix);
    vec2 s = vec2(tap.r, mix(tap.g, tap.a, uSheetRA)); a = smoothstep(vK.z, vK.z + vK.y, s.r) * vC.a;
    // Heat runs through the colour's own family: deep orange, orange, yellow, and white only in the heart of something young.
    if (vBody > 1.5) {
      // The crown repeats Bella's ruby. A travelling glint follows its band.
      float px = clamp(fwidth(vUnder.x) * .6, .015, .13);
      float d = abs(vUnder.x) + .75 * abs(vUnder.y + .245);
      float ruby = 1. - smoothstep(.141 - px, .154 + px, d);
      float line = 1. - smoothstep(.05, .11 + px, abs(vUnder.x - vUnder.y * .34 - 1. + 2. * vK.w));
      vec3 metal = mix(vec3(.8, .24, .008), vec3(1.4, .99, .45), smoothstep(.1, .74, s.g));
      metal += .42 * line + .39 * (1. - smoothstep(.13, .18 + px, abs(d - .13)));
      vec3 stone = mix(vec3(.58, .002, .04), vec3(1., .14, .27), smoothstep(-.4, -.18, vUnder.y));
      c = vHot * mix(metal, stone, ruby);
    } else if (vK.x > .5) { cover = vK.x - 1.; c = pow(vC.rgb + .004, vec3(mix(1.35, mix(.5, .2, vK.w), smoothstep(.12, .95, s.g)))) * vHot * (.34 + .66 * s.g * s.g); if (vK.x > 1.9) c = vC.rgb * vHot * (.5 + .75 * s.g) + smoothstep(.86, 1., s.g) * .5; }
    else { c = vC.rgb * mix(mix(vec3(.74, .46, .27), vec3(.44, .38, .6), smoothstep(.4, .8, vK.w)), vec3(1.14, 1.12, 1.08), mix(smoothstep(.3, .82, s.g), s.g, smoothstep(.4, .8, vK.w))); c += (vC.rgb * .5 + .12) * smoothstep(.88, 1., s.g) * (1. - vK.w * .8);
      // Rolling dust has a body: the moon on its shoulder, a dark heart, and a gold belly wherever a lantern or the glowing gap round the court lies under it.
      if (vBody > .5) { float top = smoothstep(-.7, .8, vUnder.x + (s.g - .5) * .9); c *= mix(.42, 1.22, top) * mix(vec3(1.), vec3(.95, .74, .5), min(1., vUnder.y * 1.3)); c += vec3(1.1, .36, .02) * (vUnder.y * (1. - top) * (.08 + 1.2 * s.g * s.g)); } }
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`;

// How each kind of bit moves and looks. light: 0 is paint, above 1 is light, and what is over 1 is how much of the street behind it it hides.
// [book, lies, gravity, drag, light, glow or cover, grows from, to, soft edge, how much the night tints it, size]
const KIND = {
  silver: ['glint', FACE, 18, 0, 1.23, 2.6, .66, 1.13, .28, 0, 1],
  rays: ['glint', RAYS, 0, 1.2, 1.6, 2.9, 0.45, 1.14, 0, 0, 1],
  rind: ['glint', RIND, 0, 1.2, 1.6, 2.9, 0.45, 1.14, 0, 0, 1],
  puff: ['puff', FACE, -0.5, 3, 0, 0.62, 0.9, 1.5, 0.55, 1, 1.2], crumb: ['crumb', FALLS, 17, 0, 0, 1, 1, 1, 0.3, 0.3, 1], drop: ['drop', DRIP, 17, 0, 0, 1, 1, 0.8, 0.3, 0.2, 0.85], tuft: ['tuft', FALLS, 9, 0, 0, 1, 1, 1, 0.3, 0.9, 1.2],
  star: ['star', FACE, 2.4, 1.6, 1.95, 1.15, 0.7, 1.15, 0.2, 0, 0.95], spark: ['glint', FACE, 1.6, 2.2, 1.3, 2.4, 1.25, 0.7, 0.35, 0, 1.1], note: ['glint', FACE, 1, 1, 1.3, 2, 1, 1, 0.3, 0, 1],
  // Big rolling dust that hangs and folds, lit from where the light really is. Chips of paving. Sparks where metal grinds on metal.
  dust: ['puff', FACE, -0.3, 2.1, 0, 0.78, 0.62, 1.8, 0.7, 1.02, 1.2], chip: ['crumb', FALLS, 17, 0, 0, 1, 1, 1, 0.3, 0.92, 1], grind: ['spark', HOPS, 15, 0, 1.5, 3.2, 1, 0.55, 0.4, 0, 1],
  // Drops of molten brass, heavy and slow to go out. Steam: it stands up off hot metal and opens as it climbs, paler and thinner than any dust, and white against the night.
  molten: ['spark', HOPS, 19, 0, 1.8, 4.6, 1.1, 0.62, 0.34, 0, 1.35], steam: ['puff', FACE, -1.5, 1.1, 0, 0.4, 0.36, 1.75, 0.9, 1, 1.05], gleam: ['glint', FACE, 0, 0, 1.15, 3.4, 0.4, 1, 0.3, 0, 1],
  // These are only used in here.
  streak: ['spark', ALONG, 7, 4.6, 1.5, 2.9, 1, 0.55, 0.4, 0, 1], ember: ['glow', FACE, -0.9, 1.8, 1.2, 2.9, 1, 0.5, 0.6, 0, 1], halo: ['glow', FACE, 0, 0, 1.0001, 0.27, 0.75, 1.15, 1, 0, 1], flare: ['glint', FACE, 0, 0, 1.2, 4.6, 1.15, 0.5, 0.3, 0, 1],
  burst: ['hit', FACE, 0, 0, 1.7, 2.35, 0.92, 1.12, 0.3, 0, 1], shock: ['shock', FLAT, 0, 0, 1.45, 1.6, 0.8, 1.06, 0.3, 0, 1], boom: ['shock', FACE, 0, 0, 1.3, 1.6, 0.7, 1.1, 0.35, 0, 1], splash: ['splash', FACE, 0, 0, 0, 1, 0.3, 1.2, 0.16, 0.2, 1], crown: ['crown', FACE, -1.1, 2.4, 1.95, 1.5, 0.75, 1.15, 0.14, 0, 1],
};
// Whose blow it was. Gold and teal are ours, magenta is theirs.
export const TEAM = { gold: 0xffb52a, teal: 0x36d6e0, foe: 0xff2f74, fire: 0xff7a1c, cheese: 0xffb42c, cream: 0xffebc4, dust: 0xc3b1d6, steel: 0x9fd4ff, stone: 0x9d92b4 };
// What burns in their eyes, as the chip counts light: the same yellow and green as in characters.js.
const SHINE = { grunt: [1, 0.68, 0.07], chonk: [1, 0.62, 0.05], zoomie: [0.32, 1, 0.18] };
const BLOW = { bella: ['gold', 1], roll: ['fire', 1.15], gun: ['fire', 1.35], indy: ['teal', 0.72], pom: ['teal', 0.42], trap: ['cream', 0.8] };

export class Sprites {
  constructor(view) {
    this.view = view; const n = this.n = max(256, view.tier.sprites), g = this.geo = new T.InstancedBufferGeometry(), c = Math.SQRT2 - 1; g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]); g.setAttribute('position', new T.Float32BufferAttribute([[1, c], [c, 1], [-c, 1], [-1, c], [-1, -c], [-c, -1], [c, -1], [1, -c]].flatMap(p => [...p, 0]), 3));
    this.pool = new Pool(n, g, 6, view.scene, 7, () => this.time);
    // Paint first, light over it, and the stars last. Each part goes round in its own ring, so smoke never pushes out sparks.
    const open = n - STARS - EYES, half = floor(open * 0.42); this.rings = [{ from: 0, n: half, i: 0 }, { from: half, n: open - half, i: 0 }]; this.starAt = n - STARS; this.eyeAt = open; this.shining = 0; this.share = 1; this.rich = n > 512 ? 1.6 : 1; this.until = 0; this.time = 0;
    this.u = { uTime: { value: 0 }, tSheet: { value: dots() }, uSheetRA: { value: 0 }, uReach: { value: new Float32Array(64).fill(1) }, uFig: LIGHT.uFig, uFigMoon: LIGHT.uFigMoon, uLamp: LIGHT.uLamp, uLampK: LIGHT.uLampK, uBox: LIGHT.uBox, tGlow: LIGHT.tGlow };
    const m = this.mesh = new T.Mesh(g, new T.ShaderMaterial({ name: 'sprites', vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true })); m.name = 'effect sprites'; m.frustumCulled = false; m.visible = false; m.renderOrder = 6; view.scene.add(m);
    if (view.fx) view.fx.sprites = this;
    // Reserve room for the shared maps and cast before the first resize.
    view.post?.fitPhone?.(view);
    this.dressed = Promise.all([view.world?.dress?.(view.renderer, view.bakes), this.load()]);
  }
  // Plain dots until either the compressed atlas or the two-channel fallback is ready.
  async load() {
    if (typeof Image === 'undefined') return;
    const packed = await maps(this.view.renderer, ['fx/sheet']);
    let texture, bounds;
    if (packed) {
      texture = packed[0]; bounds = new Float32Array(EXTENT); this.u.uSheetRA.value = 1;
    } else {
      const img = new Image();
      img.src = new URL('../assets/fx/sheet.png', import.meta.url).href;
      try { await img.decode(); } catch { return; }
      const c = document.createElement('canvas'); c.width = c.height = SHEET;
      const p = c.getContext('2d', { willReadFrequently: true });
      p.drawImage(img, 0, 0);
      const d = p.getImageData(0, 0, SHEET, SHEET).data, out = new Uint8Array(SHEET * SHEET * 2);
      for (let i = 0, o = 0; i < d.length; i += 4) { out[o++] = d[i]; out[o++] = d[i + 1]; }
      texture = sheet(out, SHEET); bounds = reach(out);
    }
    this.u.tSheet.value.dispose(); this.u.tSheet.value = texture; this.u.uReach.value = bounds;
    this.view.renderer?.initTexture?.(texture);
    this.ready = true;
  }
  // ---------- one sprite ----------
  // wait: seconds until it shows. angle: how it is turned. size is half its width in metres.
  add(kind, x, y, z, vx, vy, vz, life, color, size, { wait = 0, angle = random() * 6.28, k = 1, grow = 1 } = {}) {
    const [book, lies, g, drag, light, glow, from, to, soft, night, big] = KIND[kind], [first, frames] = BOOKS[book], ring = this.rings[light ? 1 : 0], i = ring.from + ring.i; ring.i = (ring.i + 1) % max(8, floor(ring.n * this.share)); C.set(color);
    this.pool.put(i, x, y, z, this.time + wait, vx, vy, vz, life, C.r, C.g, C.b, size * big, first, frames, lies, angle, g, drag, glow * k, light, from, to * grow, soft, night); this.until = max(this.until, this.time + wait + life);
  }
  // How many, on this device and at this step of quality.
  many(n) { return ceil(n * this.rich * (0.5 + 0.5 * this.share) * (this.view.calm < 1 ? 0.5 : 1)); }

  // ---------- what a blow is made of ----------
  // A single bright pin at contact. Eight coloured points separate from it
  // and follow the blow. Only the heavy impacts also kick up a fireball.
  blow(x, y, z, dx, dz, color, k, { sparks = 8, embers = 4, flare = true, burst = true, wheel = false } = {}) {
    const bright = this.view.calm === 1;
    if (flare && bright) this.add('flare', x, y, z, 0, 0, 0, .076, 0xfff2d0, .45 * k, { angle: between(-.3, .3) });
    if (burst) {
      this.add(wheel ? 'rind' : 'rays', x, y, z, dx * 1.2, .25, dz * 1.2, .195, color, .91 * k, { angle: between(-.56, .56), k: bright ? 1 : .45 });
      if (k > 1.3) this.add('burst', x, y, z, dx * 1.6, .15, dz * 1.6, .22, color, .49 * k, { k: .64 });
    }
    this.add('halo', x + dx * .3 * k, y, z + dz * .3 * k, 0, 0, 0, .145, color, .8 * k, { k: bright ? .85 : .42 });
    this.sparks(x, y, z, dx, dz, color, sparks, k);
    this.embers(x, y, z, color, embers, k, dx, dz);
  }
  sparks(x, y, z, dx, dz, color, n, k = 1, { spread = 0.75, v = 11, up = 3.4 } = {}) {
    const a = dx || dz ? atan2(dx, dz) : null; n = this.many(n);
    for (let i = 0; i < n; i++) { const w = a === null ? random() * 6.28 : a + (random() + random() - 1) * spread, s = v * between(0.45, 1.15) * (0.7 + 0.3 * k); this.add('streak', x + sin(w) * 0.15, y + between(-0.12, 0.12), z + cos(w) * 0.15, sin(w) * s, up * between(-0.35, 1.3), cos(w) * s, between(0.16, 0.38), i % 3 ? color : 0xfff0c8, between(0.13, 0.24) * (0.6 + 0.4 * k)); }
  }
  embers(x, y, z, color, n, k = 1, dx = 0, dz = 0) { n = this.many(n); for (let i = 0; i < n; i++) { const w = random() * 6.28, s = between(0.5, 2.6) * k; this.add('ember', x, y, z, sin(w) * s + dx * 2.4, between(0.8, 3.2), cos(w) * s + dz * 2.4, between(0.45, 1.05), color, between(0.035, 0.075), { k: between(0.6, 1.2) }); } }
  smoke(x, y, z, n, color, size, { v = 1.2, up = 0.7, life = 0.75, k = 1, wait = 0, r = 0.2, dx = 0, dz = 0 } = {}) { n = this.many(n); for (let i = 0; i < n; i++) { const w = (i + random()) / n * 6.28; this.add('puff', x + sin(w) * r, y, z + cos(w) * r, sin(w) * v + dx, up * between(0.6, 1.3), cos(w) * v + dz, life * between(0.8, 1.25), color, size * between(0.75, 1.25), { k, wait }); } }
  // Dust that rolls away from a circle, or from the part of it that faces `face`. Its light side is always up, so it has a body. wait: seconds before each puff, from how far out it starts.
  // open: round the court, and never where a cog is, so that everybody can see it work.
  roll(x, z, r, n, { open = false, v = 3, up = 0.7, size = 0.8, life = 1.2, color = TEAM.dust, k = 1, wide = 0.5, half = PI, face = 0, wait = 0, spin = 0 } = {}) {
    n = this.many(n); for (let i = 0; i < n; i++) { const a = open ? (floor(random() * 4) + between(0.18, 0.82) - 0.5) * PI / 2 : face + ((i + random()) / n * 2 - 1) * half, q = r + between(-0.5, 0.5) * wide, w = v * between(0.65, 1.2), S = sin(a), C_ = cos(a); this.add('dust', x + S * q, between(0.1, 0.4), z + C_ * q, S * w + C_ * spin, up * between(0.5, 1.5), C_ * w - S * spin, life * between(0.75, 1.25), color, size * between(0.7, 1.3), { angle: between(-0.7, 0.7), k, wait: typeof wait === 'function' ? wait(q) : wait * random() }); }
  }
  // Sparks that skip off the stones: the way the blow went, or all round.
  skip(x, z, dx, dz, n, color, k = 1) { n = this.many(n); const a = dx || dz ? atan2(dx, dz) : null; for (let i = 0; i < n; i++) { const w = a === null ? (i + random()) / n * 6.28 : a + (random() + random() - 1) * 0.9, v = between(3.5, 8.5) * k; this.add('grind', x + sin(w) * 0.3, 0.3, z + cos(w) * 0.3, sin(w) * v, between(1.6, 4.6) * k, cos(w) * v, between(0.38, 0.72), i % 3 ? color : 0xfff0c8, between(0.13, 0.23)); } }
  // Pebbles and chips that hop off the street.
  chips(x, z, r, n, { v = 1.6, up = 5, half = PI, face = 0 } = {}) { n = this.many(n); for (let i = 0; i < n; i++) { const a = face + between(-half, half), w = v * between(0.3, 1.2); this.add('chip', x + sin(a) * r, 0.12, z + cos(a) * r, sin(a) * w, up * between(0.5, 1.15), cos(a) * w, between(0.8, 1.3), TEAM.stone, between(0.06, 0.13)); } }
  // One of the four places where a cog bites into the court. way: which way the ring gear runs there, 1 or -1. n sparks, thrown along it.
  bite(i, way, n, k = 1) {
    const a = (i * 2 + 1) * PI / 4, x = cos(a), z = sin(a); n = this.many(n);
    for (let j = 0; j < n; j++) { const w = between(4.5, 11.5) * k, side = between(-1.6, 3.4); this.add('grind', x * 6.4 + between(-0.1, 0.1), 0.16, z * 6.4 + between(-0.1, 0.1), z * way * w + x * side, between(1.4, 6.2) * k, -x * way * w + z * side, between(0.4, 0.85), j % 3 ? 0xff8a1c : 0xffd48a, between(0.17, 0.32)); }
  }
  // Drops of molten brass thrown up out of the gap: high, slow, and they skip once where they land. way: which way the court turns.
  spill(a, way, n, k = 1) { n = this.many(n); const S = sin(a), C_ = cos(a); for (let i = 0; i < n; i++) { const side = between(-1.4, 2.6), w = between(0.6, 4.2) * way; this.add('molten', S * 6.45, 0.2, C_ * 6.45, S * side + C_ * w, between(4, 8.4) * k, C_ * side - S * w, between(0.75, 1.2), i % 4 ? 0xff7a14 : 0xffc05a, between(0.17, 0.3)); } }
  // Columns of steam over the four cogs, where the brass is hottest, and wisps of it from the rest of the gap. They climb past everybody's head and are thin by then, and the
  // middle of the court stays clear, so nobody is lost in them. over: seconds it goes on for.
  steam(n, { over = 0, up = 3.6, size = 0.56, life = 1.7, k = 1, cogs = 0.8 } = {}) {
    n = this.many(n); for (let i = 0; i < n; i++) { const at = random() < cogs, a = at ? (i % 4 * 2 + 1) * PI / 4 + between(-0.05, 0.05) : random() * 6.28, r = at ? 6.75 : 6.95, S = sin(a), C_ = cos(a), out = between(0, 0.5); this.add('steam', S * r + between(-0.2, 0.2), between(0.1, 0.35), C_ * r + between(-0.2, 0.2), S * out, up * between(0.7, 1.25) * (at ? 1 : 0.62), C_ * out, life * between(0.75, 1.3), 0xf6f2ff, size * between(0.7, 1.25), { angle: between(-0.7, 0.7), k: k * between(0.7, 1.1), wait: over * random() }); }
  }
  crack(x, z, r, color, life = 1.1) { this.view.fx?.mark('crack', x, z, r, color, life, { y: 0.14 }); }
  // Along the ground.
  shock(x, z, r, color, life = 0.34, k = 1, wait = 0) { this.add('shock', x, 0.2, z, 0, 0, 0, life, color, r, { k, wait }); }
  splash(x, y, z, size, color = TEAM.cheese, life = 0.42, wait = 0) { this.add('splash', x, y, z, 0, 0.3, 0, life, color, size, { angle: between(-0.5, 0.5), wait }); }

  react(e) { const f = PLAY[e.type]; if (f) f(this, e); }
  frame(dt, sim) {
    const { view, u } = this; this.time += dt; u.uTime.value = this.time; if (sim && dt > 0) { this.rolling(dt, sim); this.wheels(dt, sim); this.glints(dt, sim); this.grinding(dt); } this.clear_(); view.fx?.warnings(sim?.cats); view.fx?.traps(sim); this.dizzy(); this.shine(); this.mesh.visible = this.until > this.time || this.stars > 0 || this.shining > 0;
    if (this.until < this.time && this.time > 600) this.newNight();          // the clock starts again, or the chip would run out of digits
  }
  // While the court goes round: sparks at its cogs, dust from all round its gap, embers that rise out of it. fx.js knows how fast it turns.
  grinding(dt) {
    const h = this.view.fx?.hot; if (!h || h.grind < 0.1) return; const way = sign(h.spin); this.bitten = (this.bitten || 0) + dt * h.grind * 84; this.raised = (this.raised || 0) + dt * (0.4 + h.grind) * 34;
    while (this.bitten >= 1) { this.bitten -= 1; for (let i = 0; i < 4; i++) this.bite(i, way, 1); }
    while (this.raised >= 1) { this.raised -= 1; this.roll(0, 0, 6.95, 1, { open: true, v: 2.3, up: 1.3, size: 0.95, life: 1.45, spin: way * 0.5 }); const a = random() * 6.28; this.add('ember', sin(a) * 6.45, 0.1, cos(a) * 6.45, sin(a) * 0.4 + cos(a) * way, between(1.4, 3.6), cos(a) * 0.4 - sin(a) * way, between(0.6, 1.2), TEAM.gold, between(0.04, 0.085)); }
    this.boiled = (this.boiled || 0) + dt * h.grind * 13 * (this.rich > 1 ? 1 : 0.7); while (this.boiled >= 1) { this.boiled -= 1; this.steam(1); if (random() < 0.8) this.spill((floor(random() * 4) * 2 + 1) * PI / 4, way, 1, 0.85); }
    if ((this.lit = (this.lit || 0) - dt) <= 0) { this.lit = 0.1; for (let i = 0; i < 4; i++) { const a = (i * 2 + 1) * PI / 4; this.add('halo', cos(a) * 6.4, 0.3, sin(a) * 6.4, 0, 0, 0, 0.34, 0xffa540, 1.25, { k: 1.5 }); this.add('flare', cos(a) * 6.4, 0.24, sin(a) * 6.4, 0, 0, 0, 0.2, 0xffe6b0, 0.42, { k: 0.8 }); } }
  }
  // The turning court blows the mist off the square. That also leaves room for its own dust: the two never lie over each other.
  clear_() { const { fog, fx } = this.view, heat = fx?.heat || 0; if (fog?.uShow && heat > 0.02) fog.uShow.value *= 1 - 0.8 * min(1, heat); }
  // A net that is ready is wet: every now and then a knot of it catches the light.
  glints(dt, sim) {
    if ((this.glintAt = (this.glintAt || 0) - dt) > 0) return; this.glintAt = 0.13; const nets = sim.items.filter(i => i.type === 'net' && !i.spent && !(i.cool > 0)); if (!nets.length) return; const it = nets[floor(random() * nets.length)];
    this.add('gleam', it.x + floor(between(-3, 4)) * 0.533, 0.26, it.z + floor(between(-3, 4)) * 0.533, 0, 0, 0, between(0.35, 0.6), 0xfff0cf, between(0.13, 0.24), { angle: between(-0.2, 0.2) });
  }
  // Bella on her wheel throws up crumbs, dust and hot sparks behind her.
  rolling(dt, sim) {
    const b = sim.bella;
    if (!(b.roll > 0) || b.curl > 0) { this.rollFor = 0; return; }
    const l = hypot(b.rollX, b.rollZ) || 1, dx = b.rollX / l, dz = b.rollZ / l;
    const interval = this.view.calm < 1 ? .084 : .036;
    this.view.fx?.pulse(b.vx - dx * .46, .42, b.vz - dz * .46, TEAM.fire, 2.31, .98, .18);
    this.rollFor = min((this.rollFor || 0) + dt, .15);
    while (this.rollFor > interval) {
      this.rollFor -= interval;
      // Emit at the contact that left each mark, including skipped frames.
      const side = random() < .5 ? -1 : 1, rear = .49 + this.rollFor * l;
      const x = b.vx - dx * rear + dz * side * .38, z = b.vz - dz * rear - dx * side * .38;
      const speed = between(2.2, 5.8), out = side * between(1.8, 3.2);
      this.add('grind', x, .17, z, -dx * speed + dz * out, between(1.4, 3.9), -dz * speed - dx * out,
        between(.22, .48), TEAM.gold, between(.103, .16));
      this.add('puff', x, .22, z, -dx * 1.4 + dz * out, between(.34, .8), -dz * 1.4 - dx * out,
        between(.39, .65), 0xe2c9a8, between(.21, .35), { k: .63 });
      if (random() < .41) this.add('crumb', x, .3, z, -dx * 2.1 + dz * out, between(2.4, 4.1),
        -dz * 2.1 - dx * out, between(.5, .86), TEAM.cheese, between(.058, .099));
    }
  }
  // Wheels from the Gouda Gun leave a tail of fire.
  wheels(dt, sim) { this.shotFor = (this.shotFor || 0) + dt; if (this.shotFor < 0.03) return; this.shotFor = 0; for (const s of sim.shots) { const x = s.x - s.vx * 0.03, z = s.z - s.vz * 0.03; this.add('ember', x + between(-0.2, 0.2), 0.7 + between(-0.2, 0.3), z + between(-0.2, 0.2), s.vx * 0.12, between(0.3, 1.4), s.vz * 0.12, between(0.3, 0.6), TEAM.fire, between(0.05, 0.1)); this.add('puff', x, 0.6, z, s.vx * 0.06, 0.5, s.vz * 0.06, 0.5, 0xd9c3b0, 0.26, { k: 0.6 }); } }
  // The stars round a dizzy head. view.js works out where they are for a mesh of its own; they are drawn here instead, for no draw at all.
  dizzy() {
    const from = this.view.stars; if (!from) return; const n = this.stars = from.visible ? min(STARS, from.count) : 0, m = from.instanceMatrix.array; from.visible = false; if (!n && !this.starred) return;
    for (let i = 0; i < max(n, this.starred || 0); i++) {
      if (i >= n) { this.pool.off(this.starAt + i); continue; }
      const o = i * 16, sc = hypot(m[o], m[o + 1], m[o + 2]);
      this.pool.put(this.starAt + i, m[o + 12], m[o + 13] + .09 * sc, m[o + 14], this.time - 1,
        0, 0, 0, 1e6, 1, .66, .1, .186 * sc, ...BOOKS.star, FACE, sin(this.time * 2.4 + i * 2) * .35,
        0, 0, 1.12, 1.95, 1, 1, .2, 0);
    }
    this.starred = n;
  }
  // Cats' eyes shine in the dark. Close by you see the eyes themselves; the further off he is the more there is of the shine, so that out of the mist in the Gate a cat comes as two
  // lights first, then as a helmet, and then as a cat. Only for whoever looks this way. actors.js says where they are.
  shine() {
    // near: how much closer than he is the lens brings him. What counts is how big his eyes are in the picture: where you can see the pupils, nothing may lie over them.
    const eye = this.view.camera?.position, cast = eye ? this.view.troupes : null, near = max(0.5, (this.view.camera?.projectionMatrix?.elements[5] || 2.2) / 2.2); let n = 0;
    for (const key in cast) { const t = cast[key], E = t.eyes; if (!E) continue; const [r, g, b] = SHINE[t.name] || SHINE.grunt; for (let i = 0; i < t.awake && n < EYES - 1; i++) { const o = i * 8, x = E[o], y = E[o + 1], z = E[o + 2], dx = eye.x - x, dz = eye.z - z, flat = hypot(dx, dz) || 1, far = hypot(flat, eye.y - y), k = min(1, max(0, (far / near - 10.5) / 8)) * min(1, max(0, ((E[o + 6] * dx + E[o + 7] * dz) / flat - 0.2) / 0.4)); if (k < 0.03) continue; const big = hypot(E[o + 3], E[o + 5]) / 0.15 * (0.06 + min(30, far / near) * 0.0042);
      for (const s of [-1, 1]) this.pool.put(this.eyeAt + n++, x + E[o + 3] * s, y + E[o + 4] * s, z + E[o + 5] * s, this.time - 1, 0, 0, 0, 1e6, r, g, b, big, ...BOOKS.glow, FACE, 0, 0, 0, 2.6 * k, 1 + 0.25 * k, 1, 1, 0.9, 0); } }
    for (let i = n; i < this.shining; i++) this.pool.off(this.eyeAt + i); this.shining = n;
  }
  quality(step) { this.share = step.sprites; for (const r of this.rings) r.i = 0; }
  newNight() { this.pool.clear(); this.hitAt = undefined; this.time = this.until = 0; this.starred = this.shining = 0; }
  // A quiet title has no live sprites. Re-upload here so the first hit
  // after a context loss doesn't have to send the whole flipbook.
  restore() { if (this.ready) this.view.renderer?.initTexture?.(this.u.tSheet.value); }
  bytes() { return textureBytes(this.u.tSheet.value) + (this.view.world?.assetBytes?.() || 0); }
}
function sheet(data, size) { const t = new T.DataTexture(data, size, size, T.RGFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
function dots() { const d = new Uint8Array(64 * 64 * 2); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const k = max(0, 1 - hypot(x % 8 - 3.5, y % 8 - 3.5) / 3.6) * 255; d[(y * 64 + x) * 2] = d[(y * 64 + x) * 2 + 1] = k; } return sheet(d, 64); }

// ---------- the night's events ----------
// What each adds to the crumbs, drops and dust that react.js already throws. s is the Sprites, e the event.
const PLAY = {
  warn(s, e) { s.view.fx?.watchWarning(e); },
  hit(s, e) {
    // One pin flash for the whole group. Glancing hits just shed sparks.
    const [color, k] = BLOW[e.by] || BLOW.trap, dx = e.dx || 0, dz = e.dz || 0;
    const x = e.x - dx * .42, z = e.z - dz * .42;
    if (e.dmg < 1) { s.sparks(x, .85, z, dx, dz, TEAM[color], 2, .5); return; }
    const first = s.hitAt !== s.time, crown = e.by === 'bella' && e.dmg >= 2;
    s.hitAt = s.time;
    if (first && !crown) s.view.fx?.pulse(x, .86, z, TEAM[color], 2.9, 1.28 * k, .21);
    s.blow(x, .86, z, dx, dz, TEAM[color], k * (first ? 1 : .7), {
      sparks: e.by === 'pom' || !first ? 3 : 7, embers: first ? 3 : 1,
      flare: e.by !== 'pom' && first && !crown, burst: !crown, wheel: e.by === 'gun' && first,
    });
    // Cheese drops are already flying from the impact. Keep their splash
    // around the feet and leave space for the expression on the cat.
    if (k > .9 && !crown) {
      s.splash(e.x + dx * .38, .34, e.z + dz * .38, .45 * k, TEAM.cheese, .32);
      if (first) s.smoke(e.x + dx * .5, .22, e.z + dz * .5, 2, TEAM.dust, .31, { dx: dx * 1.6, dz: dz * 1.6, k: .63 });
    }
  },
  strike(s, e) {
    if (!e.n) return; const x = e.x + e.dx * 0.35, z = e.z + e.dz * 0.35; if (!e.third) { s.shock(x, z, 1.35, TEAM.gold, 0.28, 0.9); s.skip(x, z, e.dx, e.dz, 5, TEAM.gold, 0.8); return; }
    // The crown: the biggest blow she has.
    s.view.fx?.pulse(x, 1.16, z, TEAM.gold, 4.15, 2.14, .32);
    // The cut brass ring in trails.js needs open ground. Throw sparks
    // through its teeth, then let the crown float above the heads.
    s.blow(x, .91, z, e.dx, e.dz, TEAM.gold, 1.38, { sparks: 12, embers: 8 });
    s.sparks(x, .83, z, 0, 0, 0xffe08a, 7, 1, { v: 7, up: 5 });
    s.add('crown', x, 2.33, z, 0, 1.85, 0, .59, 0xffb020, .49, { angle: 0, wait: .063 });
    s.crack(x + e.dx * .3, z + e.dz * .3, 2.18, TEAM.fire);
    s.splash(x + e.dx * .68, .34, z + e.dz * .68, .73, TEAM.cheese, .39);
    s.smoke(x, .18, z, 4, 0xe0cec0, .34, { v: 3.4, r: .76, life: .55 });
    s.skip(x, z, 0, 0, 12, TEAM.gold, 1.17);
    s.chips(x, z, 1.18, 6, { v: 3.4, up: 4.4 });
    s.roll(x, z, 2, 7, { v: 4.1, up: .4, size: .42, life: .72, k: .6, color: 0xe0c8ae, wide: .4, wait: .11 });
  },
  bark(s, e) {
    const a = e.face, x = e.x + e.dx * .74, z = e.z + e.dz * .74;
    const late = r => BARK_WAVE.arrival(r);
    // A successful parry is signalled by the event. Never guess success
    // from the warning timer or change what the bark actually does.
    if (e.parried) {
      const px = x + e.dx * .41, pz = z + e.dz * .41;
      s.view.fx?.pulse(px, 1.18, pz, TEAM.gold, 3.1, 2.07, .26);
      s.add('rays', px, 1.16, pz, e.dx, .55, e.dz, .26, 0xffc228, 1.32,
        { angle: 0, k: s.view.calm < 1 ? .48 : 1 });
      for (const side of [-1, 1]) {
        const dx = side * e.dz, dz = -side * e.dx;
        s.add('star', px + dx * .51, 1.59, pz + dz * .51, dx * 2.7, 2.17, dz * 2.7,
          .49, 0xffd74f, .26, { wait: .061, angle: .28 * side });
      }
    }
    s.add('halo', x, 1.15, z, e.dx * 5, 0, e.dz * 5, .21, 0x9cf4ff, 1.27, { k: .93 });
    s.sparks(x, 1, z, e.dx, e.dz, 0x9cf4ff, 14, .85, { spread: BARK_HALF, v: 21, up: 1.4 });
    // The wave lifts two curling banks of frost-blue dust. Keep the sight
    // line down the centre clear, including at shoulder height.
    for (const side of [-1, 1]) {
      const face = a + side * BARK_HALF * .745;
      s.roll(e.x, e.z, BARK_REACH * .62, 9, {
        face, half: BARK_HALF * .25, wide: BARK_REACH * .66, spin: side * .85,
        v: 5, up: .61, size: .67, life: .77, color: 0xc9e5fc, k: .68, wait: late,
      });
    }
    s.roll(e.x, e.z, BARK_REACH - .35, 8, {
      face: a, half: BARK_HALF, wide: .56, v: 3.6, up: .76, size: .87,
      life: .88, color: 0xc1def2, k: .6, wait: late,
    });
    s.chips(e.x, e.z, 2.6, 6, { face: a, half: BARK_HALF, v: 6.2, up: 3.5 });
  },
  roll(s, e) { s.add('burst', e.x - e.dx * 0.4, 0.5, e.z - e.dz * 0.4, 0, 0, 0, 0.24, TEAM.fire, 1); s.shock(e.x, e.z, 1.9, TEAM.gold, 0.34); s.sparks(e.x, 0.3, e.z, -e.dx, -e.dz, TEAM.gold, 10, 1, { spread: 0.9, v: 9 }); },
  bowl(s, e) { s.blow(e.x, 0.8, e.z, 0, 0, TEAM.fire, 1.2, { sparks: 8, embers: 5 }); s.shock(e.x, e.z, 1.7, TEAM.gold, 0.32); },
  bounce(s, e) { s.blow(e.x, 0.6, e.z, e.dx || 0, e.dz || 0, TEAM.fire, 0.85, { sparks: 7, embers: 3 }); },
  slash(s, e) { s.sparks(e.x, 0.9, e.z, e.dx, e.dz, TEAM.teal, 4, 0.7); },
  launch(s, e) { if (!e.soft) s.sparks(e.x, 0.6, e.z, e.dx, e.dz, TEAM.gold, 5, 0.9, { up: 6 }); },
  land(s, e) { if (e.soft) return; const k = e.cat === 'chonk' ? 1.7 : 1; s.splash(e.x, 0.5, e.z, 1.15 * k, TEAM.cheese, 0.46); s.shock(e.x, e.z, 1.5 * k, 0xffd98a, 0.32, 0.7); s.smoke(e.x, 0.2, e.z, 3, TEAM.dust, 0.34 * k, { v: 2, r: 0.4 }); if (k > 1) s.crack(e.x, e.z, 2.2, TEAM.fire); },
  helmet(s, e) {
    // The contact already lit the cat. Let a single cold glint follow
    // the rising metal at its launch velocity instead of flashing twice.
    const cap = s.view.helmets?.at(-1);
    if (cap && cap.cat === e.cat && cap.x === e.x && cap.z === e.z) {
      s.add('silver', cap.x, cap.y + .22 * cap.k, cap.z, cap.vx, cap.vy, cap.vz, .29,
        TEAM.steel, .26 * cap.k, { k: s.view.calm < 1 ? .47 : 1, angle: -.23 });
    }
    s.sparks(e.x, 1.31, e.z, 0, 0, TEAM.steel, 5, .81, { v: 6, up: 5.7 });
  },
  ouch(s, e) { s.blow(e.x, 0.95, e.z, e.dx, e.dz, TEAM.foe, 1.05, { sparks: 9, embers: 4 }); s.shock(e.x, e.z, 1.5, TEAM.foe, 0.3); },
  smash(s, e) {
    s.view.fx?.pulse(e.x, .58, e.z, TEAM.foe, 3.8, 1.82, .32);
    s.crack(e.x, e.z, 3.1, TEAM.foe, 1.3);
    s.add('burst', e.x, .37, e.z, 0, 0, 0, .29, 0xc4004a, 1.43, { k: .95 });
    s.add('rays', e.x, .61, e.z, 0, 0, 0, .24, TEAM.foe, 1.55, { k: s.view.calm < 1 ? .49 : 1.05 });
    s.shock(e.x, e.z, 2.21, 0xff92b5, .36, .75, .044);
    s.sparks(e.x, .28, e.z, 0, 0, TEAM.foe, 13, 1.2, { v: 9, up: 5.4 });
    s.smoke(e.x, .23, e.z, 5, TEAM.dust, .52, { v: 1.6, up: 1.5, r: .76, life: .95 });
    s.embers(e.x, .4, e.z, TEAM.foe, 8, 1.4);
  },
  swipe(s, e) { s.sparks(e.x + e.dx * 0.8, 0.85, e.z + e.dz * 0.8, e.dx, e.dz, TEAM.foe, 5, 0.7, { v: 8 }); },
  shot(s, e) { s.blow(e.x, 1.15, e.z, e.dx, e.dz, TEAM.fire, 1.5, { sparks: 12, embers: 8 }); s.smoke(e.x + e.dx * 0.4, 1.1, e.z + e.dz * 0.4, 5, 0xe4d2c8, 0.42, { dx: e.dx * 3.4, dz: e.dz * 3.4, life: 0.9 }); s.shock(e.x - e.dx, e.z - e.dz, 1.7, TEAM.fire, 0.34, 0.8); },
  net(s, e) {
    s.view.fx?.pulse(e.x, .74, e.z, TEAM.teal, 3.3, 1.3, .38);
    s.splash(e.x, .29, e.z, .94, TEAM.cream, .31);
    for (let i = 0, n = s.many(9); i < n; i++) {
      const a = random() * 6.28, y = between(.35, 2.2), r = 1.03 * sin(min(3, .56 + y));
      s.add('gleam', e.x + sin(a) * r, y, e.z + cos(a) * r, 0, .3, 0,
        between(.26, .5), 0xfff6e0, between(.14, .28), { wait: between(.29, 1.73), angle: between(-.2, .2) });
    }
    s.shock(e.x, e.z, 2.65, TEAM.teal, .37);
    s.add('halo', e.x, .54, e.z, 0, 0, 0, .22, TEAM.cream, 1.56);
    s.embers(e.x, .56, e.z, TEAM.gold, 8, 1.27);
    s.sparks(e.x, .42, e.z, 0, 0, TEAM.cream, 8, 1, { v: 8, up: 4.7 });
    // The twinkle at the tie is followed by a little shower of stars
    // underneath the bundle as it leaves the court.
    s.add('gleam', e.x, 2.27, e.z + .24, 0, .17, 0, .34, TEAM.cream, .34,
      { wait: .39, angle: .14, k: s.view.calm === 1 ? .96 : .39 });
    for (let i = 0, n = s.many(6); i < n; i++) {
      const a = i * PI * 2 / n, x = sin(a), z = cos(a);
      s.add('star', e.x + x * .6, .31, e.z + z * .6, x * 1.1, between(2.66, 4.82), z * 1.1,
        .53, i % 2 ? 0xffdd52 : 0x72fff5, .155, { wait: 2.23 + .02 * i, angle: between(-.43, .43) });
    }
  },
  rearm(s, e) { s.shock(e.x, e.z, 2.2, TEAM.teal, 0.45, 0.8); s.embers(e.x, 0.3, e.z, TEAM.teal, 6, 1.2); },
  fall(s, e) { s.splash(e.x, 0.5, e.z, 0.95); }, pop(s, e) { s.splash(e.x, 0.6, e.z, 1.05); s.shock(e.x, e.z, 1.3, TEAM.gold, 0.3, 0.7); }, stuck(s, e) { s.splash(e.x, 0.5, e.z, 1.7); s.shock(e.x, e.z, 2.4, TEAM.gold, 0.4); },
  wallbreak(s, e) { for (let i = -1; i <= 1; i++) s.splash(e.x + (e.side ? 0 : i * 1.5), 0.9, e.z + (e.side ? i * 1.5 : 0), 1.7, TEAM.cheese, 0.55, abs(i) * 0.05); s.shock(e.x, e.z, 3, TEAM.fire, 0.45); s.embers(e.x, 0.9, e.z, TEAM.fire, 14, 2); s.sparks(e.x, 0.8, e.z, 0, 0, TEAM.gold, 14, 1.2, { up: 6 }); },
  dazed(s, e) { s.add('burst', e.x, 1.1, e.z, 0, 0, 0, 0.24, 0xffd23f, 0.8, { k: 0.7 }); }, dodge(s, e) { s.sparks(e.x, 0.4, e.z, 0, 0, 0x7dff6a, 4, 0.7); },
  laugh(s, e) { s.blow(e.x, 1.1, e.z, 0, 0, TEAM.gold, 1.6, { sparks: 12, embers: 16 }); s.shock(e.x, e.z, 3.8, TEAM.gold, 0.55); },
  // ---------- the turning court ----------
  // Two knocks shake dust and pebbles out of the gap. Then it grinds round in three heaves, and locks.
  now(s) { s.roll(0, 0, 6.6, 12, { open: true, v: 0.9, up: 0.8, size: 0.5, life: 1.1, k: 0.8 }); s.chips(0, 0, 6.6, 12, { v: 0.7, up: 3 }); },
  knock(s, e) { s.shock(e.x, e.z, 2 + e.n, TEAM.gold, 0.4); s.embers(e.x, 0.5, e.z, TEAM.gold, 6, 1.4); s.roll(0, 0, 6.6, 8 + e.n * 6, { open: true, v: 1.2, up: 1.3, size: 0.6, life: 1.2, k: 0.85 }); s.chips(0, 0, 6.55, 10 + e.n * 8, { v: 0.9, up: 4.4 }); },
  turn(s) { s.roll(0, 0, 6.7, 16, { open: true, v: 2.4, up: 1.1, size: 0.85, life: 1.3 }); s.chips(0, 0, 6.6, 14, { v: 1.4, up: 5 }); for (let i = 0; i < 4; i++) { s.bite(i, -1, 6, 0.8); s.spill((i * 2 + 1) * PI / 4, -1, 3); } s.steam(10, { over: 0.3 }); },
  clunk(s, e) { const way = sign(s.view.fx?.hot.spin || -1); for (let i = 0; i < 4; i++) { const a = (i * 2 + 1) * PI / 4; s.bite(i, way, 13, 1.12); s.bite(i, -way, 5, 0.7); s.spill(a, way, 5); s.add('flare', cos(a) * 6.4, 0.4, sin(a) * 6.4, 0, 0, 0, 0.16, 0xfff0c8, 1.15); } if (e.n < 3) { s.roll(0, 0, 6.8, 12, { open: true, v: 2.8, up: 0.9, size: 0.85, life: 1.2 }); s.chips(0, 0, 6.6, 12, { v: 1.8, up: 5.6 }); } },
  // It drops into its lock: the whole ring of dust is thrown outward at once, low and fast, and a tall one goes up behind it.
  turned(s) { s.shock(0, 0, 10.4, 0xff8f1f, 0.5, 0.42); s.roll(0, 0, 6.9, 30, { v: 7, up: 0.5, size: 1.05, life: 1.35 }); s.roll(0, 0, 6.6, 8, { v: 2, up: 2.6, size: 0.85, life: 1.4, k: 0.75 }); s.chips(0, 0, 6.7, 26, { v: 4.2, up: 7 }); for (let i = 0, n = s.many(40); i < n; i++) { const a = random() * 6.28; s.add('ember', sin(a) * 6.45, 0.1, cos(a) * 6.45, sin(a) * between(-0.5, 2), between(2, 5.6), cos(a) * between(-0.5, 2), between(0.7, 1.5), TEAM.gold, between(0.05, 0.1)); }
    // What was molten is thrown up all round, and then the hot ring stands there and steams.
    for (let i = 0; i < 12; i++) s.spill(i / 12 * 6.28 + random() * 0.5, sign(s.view.fx?.hot.spin || -1), 2, 1.1); s.steam(14, { up: 4.6, size: 0.66, life: 1.8 }); s.steam(18, { over: 1.7, up: 3.2, size: 0.5, life: 2, k: 0.9, cogs: 0.75 }); },
  relight(s, e) { s.add('flare', e.x, 2.65, e.z, 0, 0, 0, 0.18, 0xffe2a0, 0.8); s.embers(e.x, 2.6, e.z, TEAM.gold, 9, 0.8); }, saved(s, e) { s.add('flare', e.x, 0.8, e.z, 0, 0, 0, 0.2, 0xffe2a0, 0.8); s.embers(e.x, 0.6, e.z, TEAM.gold, 7, 0.9); },
  haul(s, e) { s.shock(e.x, e.z, 3.4, TEAM.foe, 0.6); }, stolen(s, e) { s.shock(e.x, e.z, 2.8, TEAM.foe, 0.6); }, won(s, e) { s.embers(e.x, 1.4, e.z, TEAM.gold, 26, 2.6); s.shock(e.x, e.z, 5, TEAM.gold, 0.8); },
};
const abs = Math.abs;
