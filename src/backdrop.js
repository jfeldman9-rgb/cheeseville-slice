// Everything beyond the town: the sky with its clouds, stars and moon, the Gate mountains, and the misty meadow the town stands in.
// Sky, stars and mountains are only drawn while the camera looks up far enough to see them, which it never does in a fight,
// so they may be richer than anything in the street.
import * as T from 'three';
import { hour } from './paint.js';
import { LIGHT } from './light.js';
import { AIR } from './sky.js';

const { min, max, sin, cos, PI } = Math, ray = new T.Vector3();
const HOURS = Object.keys(AIR);
// A colour of the hour from AIR. morning: 0 to 1, how far the day has taken over.
function airOf(out, key, morning) {
  let r = 0, g = 0, b = 0; for (const n of HOURS) { const w = hour[n], c = AIR[n][key]; if (w) { r += c[0] * w; g += c[1] * w; b += c[2] * w; } }
  const d = AIR.dawn[key]; return out.setRGB(r + (d[0] - r) * morning, g + (d[1] - g) * morning, b + (d[2] - b) * morning);
}

// Does any line of sight come up to the horizon? The highest ones run through the corners of the picture. three.js would ask about a ball round the
// whole sky, and that is always in view.
function skyward(f) {
  const p = f.planes; for (const a of [0, 1]) for (const b of [2, 3]) { ray.crossVectors(p[a].normal, p[b].normal).normalize(); if (p[1 - a].normal.dot(ray) < 0) ray.negate(); if (ray.y > -0.06) return true; } return false;
}
const boxed = (m, boxes) => { m.intersectsFrustum = f => boxes.some(b => f.intersectsBox(b)); return m; };
const block = (x0, x1, y0, y1, z0, z1) => new T.Box3(new T.Vector3(x0, y0, z0), new T.Vector3(x1, y1, z1));

const NOISE = `uniform sampler2D tGrain; uniform float uTime;
float puffs(vec2 q) { return texture2D(tGrain, q * .11 + uTime * vec2(.0011, .0004)).r * .52 + texture2D(tGrain, q * .23 - uTime * vec2(.0006, .0012)).r * .3 + texture2D(tGrain, q * .61 + uTime * .0012).r * .18; }
`;
const DONE = '#include <colorspace_fragment>';
const DOME_R = 330;

// The moon hangs low over the pass, between the two towers of the gate as the title shows them.
const MOON = new T.Vector3(1.5, 17.6, -128), MOON_R = 6.4;

const SKY = `varying vec3 vP; uniform vec3 uTop, uLow, uGlow, uCloud, uMoonAt; uniform float uDawn;
${NOISE}
void main() {
  vec3 d = normalize(vP); float up = max(d.y, 0.), m = max(dot(d, uMoonAt), 0.), north = .5 - .5 * d.z / max(length(d.xz), .001);
  vec3 c = mix(uLow, uTop, 1. - exp(-up * 4.6)); c = mix(c, uTop * .55, smoothstep(.45, 1., up));
  // The air round the moon is lit: a tight glow, a wide one, and a faint ring of ice far out.
  float ring = m - .9816; c += uGlow * (exp((m - 1.) * 420.) * .8 + exp((m - 1.) * 40.) * .34 + exp((m - 1.) * 7.) * .13 + exp(-ring * ring * 90000.) * .035) * (1. - .7 * uDawn);
  // First light climbs from behind the northern mountains.
  c += uGlow * (.18 + uDawn) * exp(-up * 11.) * north * north * .55;
  // The river of stars, from east to west overhead.
  float milk = dot(d, normalize(vec3(.35, -.5, .62))), dust = texture2D(tGrain, d.xz * .7 + d.y).r; c += vec3(.5, .55, 1.) * .032 * exp(-milk * milk * 26.) * (.25 + 1.5 * dust * dust) * (1. - uDawn) * smoothstep(.05, .4, up);
  // Clouds in long banks. Their edges toward the moon are silver, their bellies take the colour of the horizon.
  vec2 q = d.xz / (up + .19) * vec2(1., 1.7); float n = puffs(q), body = smoothstep(.47, .68, n) * smoothstep(.015, .13, d.y) * (1. - .45 * smoothstep(.4, .9, up));
  vec2 way = normalize(uMoonAt.xz / (uMoonAt.y + .19) * vec2(1., 1.7) - q + .0001); float rim = clamp((n - puffs(q + way * .42)) * 5.5 + .2, 0., 1.), by = exp((m - 1.) * 14.);
  vec3 cl = mix(uLow * .42 + uTop * .5, uCloud, rim * (.45 + .55 * by) + .16 * uDawn) + uGlow * by * rim * .75; c = mix(c, cl, body * .86);
  gl_FragColor = vec4(c, 1.);
  ${DONE}
}`;
const MOONLIT = `varying vec2 vQ; uniform vec3 uColor; uniform float uFade;
${NOISE}
void main() {
  float r = length(vQ), disc = 1. - smoothstep(.97, 1., r); if (r > 1.) discard;
  // Holes, because of course it is made of cheese; and a little darker toward the rim.
  vec2 h = vQ * 1.05; float sea = smoothstep(.42, .62, texture2D(tGrain, h * .19 + .13).r); float pit = 0.; vec3 holes[7]; holes[0] = vec3(-.38, .3, .2); holes[1] = vec3(.32, .42, .13); holes[2] = vec3(.12, -.12, .24); holes[3] = vec3(-.5, -.3, .13); holes[4] = vec3(.56, -.2, .11); holes[5] = vec3(-.1, .68, .1); holes[6] = vec3(.16, -.62, .13);
  for (int i = 0; i < 7; i++) { vec2 e = vQ - holes[i].xy; float a = length(e) / holes[i].z; pit += (1. - smoothstep(.82, 1., a)) * (.55 + .45 * clamp(dot(e / holes[i].z, vec2(-.6, .75)) + .35, 0., 1.)); }
  vec3 c = uColor * (1. - .3 * sea) * (1. - .42 * min(pit, 1.)) * (.72 + .28 * sqrt(max(0., 1. - r * r)));
  gl_FragColor = vec4(c, disc * uFade);
  ${DONE}
}`;
// Rock and snow. Facets are lit from the side, as a painter would do it; the foot of every range stands in mist.
const ROCKS = `varying vec3 vP, vK, vN; uniform vec3 uTop, uLow, uGlow, uCloud, uHaze, uMist, uMoonAt; uniform float uDawn;
${NOISE}
float rocks(vec2 s, float w) { return mix(texture2D(tGrain, vP.xy * s + vK.y).r, texture2D(tGrain, vP.zy * s + vK.y * 3.).r, w); }
// Big smooth lumps, worked out rather than read: a stretched picture shows its squares as soon as light falls across it.
float bit(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float lumps(vec3 p) {
  vec3 i = floor(p), f = p - i, e = vec3(1., 0., 0.); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec4 a = mix(vec4(bit(i), bit(i + e), bit(i + e.yxy), bit(i + e.xxy)), vec4(bit(i + e.yyx), bit(i + e.xyx), bit(i + e.yxx), bit(i + 1.)), f.z); vec2 b = mix(a.xy, a.zw, f.y); return mix(b.x, b.y, f.x);
}
void main() {
  vec3 sx = dFdx(vP), sy = dFdy(vP), side = normalize(vec3(-vP.z, 0., vP.x)), n = cross(sx, sy); n = normalize(n); n = normalize(n + normalize(vN) * 1.1);
  // Gullies run down the slope and ledges break them up. They tilt the light too, or the big facets would look like folded paper.
  float w = smoothstep(.3, .7, abs(n.x) / (abs(n.x) + abs(n.z) + .001)), streak = lumps(vP * vec3(.17, .06, .17) + 200. + vK.y * 40.), fine = rocks(vec2(.12, .045), w), slope = n.y;
  float h = (1. - abs(streak * 2. - 1.)) * 4.2 + (1. - abs(fine * 2. - 1.)) * 1.5; vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  n = normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * .8);
  float lit = clamp(dot(n, normalize(side * -.75 + vec3(0., .55, 0.) - normalize(vec3(vP.x, 0., vP.z)) * .3)) * 1.25 + .12, 0., 1.);
  float snow = smoothstep(-.035, .05, vK.x - .56 + (streak - .5) * .4 + (fine - .5) * .42 + (slope - .4) * .2), far_ = vK.z;
  vec3 pale = uMist * 2.1 + uCloud * .3, rock = mix(uLow * .24 + uTop * .55, uHaze + uMist * .32, lit) * (.72 + .5 * fine), ice = mix(uLow * .3 + uMist * .62 + uTop * .6, pale, lit);
  vec3 c = mix(rock, ice, snow), air = mix(uLow, uHaze, .35);
  c = mix(c, air, clamp(.18 + .34 * far_ + .8 * exp(-max(vP.y, 0.) * .13), 0., 1.));
  // Low banks drift in front of them.
  float bank = puffs(vec2(atan(vP.x, -vP.z) * 9., vP.y * .16 + far_ * 3.)); c = mix(c, air + uMist * .3, smoothstep(.45, .7, bank) * exp(-max(vP.y - 1., 0.) * .17) * .75);
  gl_FragColor = vec4(c, 1.);
  ${DONE}
}`;
// The meadow round the walls: dark grass under a slow sea of mist, which the moon lights from above and which gets deeper away from the town.
const FIELD = `varying vec3 vP; uniform vec3 uLow, uTop, uHaze, uMist, uGlow; uniform float uThick;
${NOISE}
void main() {
  vec2 p = vP.xz, e = max(abs(p - vec2(0., 1.6)) - vec2(18., 20.5), 0.); float out_ = length(e);
  vec3 v = normalize(vP - cameraPosition); float flat_ = 1. - smoothstep(.06, .34, -v.y); vec2 deep = v.xz / max(.3, -v.y);
  // Two layers of mist, the upper one nearer to you, so that it slides over the lower one as you move. Where the upper one thins out, the lower one lies in its shade.
  float a = texture2D(tGrain, (p - deep * 1.6) * .0236 + uTime * vec2(.0036, .0013)).r, b = texture2D(tGrain, p * .043 - uTime * vec2(.0018, .0041) + .3).r, slow = texture2D(tGrain, p * .0085 + uTime * .0009).a, fine = texture2D(tGrain, (p - deep * 1.2) * .11 + uTime * vec2(.007, -.002)).r;
  float upper = smoothstep(.34, .7, a * .6 + slow * .2 + fine * .22), lower = smoothstep(.22, .62, b * .7 + fine * .3), deepen = smoothstep(-9., 12., out_);
  vec3 grass = (uHaze * .34 + uTop * .5) * vec3(.62, 1.05, .8) * (.7 + .6 * texture2D(tGrain, p * .19).r);
  vec3 c = mix(grass, mix(uHaze, uMist, .2 + .3 * b), clamp(lower * (.5 + .45 * deepen) * (.6 + .4 * uThick) + .5 * flat_, 0., 1.));
  c = mix(c, mix(uHaze, uMist, .3 + 1.1 * a * upper), clamp(upper * (.35 + .6 * deepen) * (.6 + .4 * uThick) + .35 * flat_, 0., .94)); c = mix(c, mix(uLow, uHaze, .35), smoothstep(52., 120., length(p)));
  gl_FragColor = vec4(c, 1.);
  ${DONE}
}`;
const VERT = 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';

// Mountains: spires with ridges. [degrees from north, metres away, height, half-width, how many ridges]. The gap in the middle is the pass, and the moon stands in it.
const PEAKS = [
  [-10.5, 96, 27, 17, 7], [11.5, 98, 29, 18, 6], [-19, 108, 36, 24, 8], [21, 110, 34, 23, 7], [-30, 92, 24, 18, 6], [32, 95, 27, 20, 7], [-41, 112, 40, 27, 8], [44, 108, 37, 25, 7], [-55, 98, 29, 22, 6], [58, 100, 31, 23, 7], [-70, 110, 35, 27, 7], [74, 108, 33, 26, 8],
  [-3.5, 124, 13, 17, 6], [5, 128, 12, 18, 7], [-14.5, 134, 40, 27, 7], [16, 138, 42, 28, 8], [-25, 138, 44, 30, 7], [27.5, 134, 41, 28, 6], [-36, 140, 46, 31, 8], [38.5, 138, 45, 30, 7], [-49, 136, 42, 31, 7], [51, 140, 46, 31, 6], [-63, 138, 44, 32, 7], [66, 136, 42, 31, 8],
  ...Array.from({ length: 15 }, (_, i) => [88 + i * 13.2, 106 + (i * 37) % 26, 25 + (i * 17) % 17, 25 + (i * 7) % 8, 6 + i % 3]),
];
function range() {
  const pos = [], kind = [], idx = [], rnd = (a, b) => { const v = sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }, RINGS = 6, SIDES = 22;
  PEAKS.forEach(([deg, r, h, w, ridges], i) => {
    const a = deg * PI / 180, x = sin(a) * r, z = -cos(a) * r, first = pos.length / 3, turn = rnd(i, 1) * 6.28, far = (r - 90) / 50;
    for (let j = 0; j < RINGS; j++) for (let k = 0; k < SIDES; k++) {
      // Down from the summit the slope eases, and the ridges stand further out than the gullies between them.
      const f = (j + 0.72 * (j > 0 ? rnd(i * 31 + k, j) - 0.5 : 0) * 0.5) / (RINGS - 1), an = k / SIDES * PI * 2 + turn, ridge = 1 - Math.abs(sin(an * ridges / 2 + rnd(i, 2) * 3)), out = w * f ** 1.22 * (0.72 + 0.5 * ridge * (0.35 + f)) * (1 + 0.22 * (rnd(i * 17 + k, j + 5) - 0.5));
      const drop = 1 - f + (j ? 0.1 * (rnd(i * 13 + k, j + 9) - 0.5) + 0.07 * ridge * (1 - f) : 0), y = h * drop - 1.2;
      pos.push(x + sin(an) * out, y, z + cos(an) * out); kind.push(max(0, min(1, drop)) * 0.5, rnd(i, 7), far * 0.5);
      if (j) { const n = (k + 1) % SIDES, p = first + (j - 1) * SIDES, q = first + j * SIDES; idx.push(p + k, q + k, q + n, p + k, q + n, p + n); }
    }
  });
  // `color` holds how far up the mountain a corner is, a number of its own, and how far off it stands. None of it goes over a half: view.js takes anything redder for the snow caps of an older range.
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(kind, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export class Backdrop {
  constructor(scene) {
    this.scene = scene; const add = (name, m, order = 0) => { m.name = name; m.renderOrder = order; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m; }, u = this.u = { uDawn: { value: 0 }, uFade: { value: 1 }, uMoonAt: { value: MOON.clone().sub(new T.Vector3(0, 7.5, 17)).normalize() } };
    for (const k of ['uTop', 'uLow', 'uGlow', 'uCloud']) u[k] = { value: new T.Color() };
    const { tGrain, uTime, uHaze, uMist, uThick } = LIGHT, uniforms = { ...u, tGrain, uTime, uHaze, uMist, uThick }, paint = (fragmentShader, o = {}) => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, fog: false, ...o });
    // The sky goes first and covers everything, all the way round.
    this.skyMat = paint(SKY, { side: T.BackSide, depthWrite: false, depthTest: false }); add('sky', new T.Mesh(new T.SphereGeometry(DOME_R, 40, 14, 0, PI * 2, 0, PI * 0.54), this.skyMat), -4).intersectsFrustum = skyward;
    // Stars: most are faint, a few are bright, and they twinkle, more so near the horizon.
    const st = [], sk = []; for (let i = 0; i < 620; i++) { const a = i * 2.39996, y = 0.05 + 0.93 * ((i * 0.61803 + 0.13) % 1) ** 1.5, r = Math.sqrt(1 - y * y), s = (i * 0.7549 + 0.3) % 1; st.push(sin(a) * r * 300, y * 300, -cos(a) * r * 300); sk.push(0.8 + 2.3 * s ** 7, 0.22 + 0.78 * s ** 3, i % 7 / 7); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(st, 3)); sg.setAttribute('star', new T.Float32BufferAttribute(sk, 3));
    this.stars = add('stars', new T.Points(sg, new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, blending: T.AdditiveBlending, uniforms: { uTime, uFade: u.uFade, uSharp: this.sharp = { value: 1 } },
      vertexShader: `attribute vec3 star; varying vec4 vC; uniform float uTime, uFade, uSharp; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = max(1.6, star.x * 1.7) * uSharp;
        float low = 1. - smoothstep(20., 150., position.y), tw = 1. - (.25 + .45 * low) * (.5 + .5 * sin(uTime * (1.7 + star.z * 3.) + star.z * 40.)); vC = vec4(mix(vec3(1., .86, .66), vec3(.7, .82, 1.), star.z), star.y * tw * uFade * smoothstep(12., 55., position.y)); }`,
      fragmentShader: `varying vec4 vC; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC.rgb * 1.5, vC.a * (1. - smoothstep(.2, 1., r)));
        ${DONE}
      }` })), -3); this.stars.intersectsFrustum = skyward;
    // The moon turns its face to the gate. `color` is a real colour on the material, because view.js brightens it like any other lamp.
    const mm = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: MOONLIT, uniforms: { tGrain, uTime, uFade: this.moonFade = { value: 1 }, uColor: { value: null } } });
    mm.color = mm.uniforms.uColor.value = new T.Color(0.5, 0.43, 0.3); const moon = new T.Mesh(new T.PlaneGeometry(2, 2), mm); moon.position.copy(MOON); moon.scale.setScalar(MOON_R); this.moonDisc = add('moon', moon, -3); moon.updateMatrixWorld();
    boxed(moon, [new T.Box3().setFromObject(moon)]);
    this.far = add('mountains', new T.Mesh(range(), paint(ROCKS, { side: T.DoubleSide, vertexShader: 'attribute vec3 color; varying vec3 vP, vK, vN; void main() { vP = position; vN = normal; vK = color * vec3(2., 1., 2.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }' })), -1); this.far.intersectsFrustum = skyward;
    // One big flat picture under the town, a hand above the bare land in town.js. It is drawn wherever the walls end, so no view ever looks into nothing.
    boxed(this.field = add('meadow', new T.Mesh(new T.PlaneGeometry(300, 300).rotateX(-PI / 2).translate(0, -0.03, 0), paint(FIELD)), 1), [block(-150, 150, -1, 0, -150, -18.8), block(-150, 150, -1, 0, 22, 150), block(-150, -17.9, -1, 0, -19, 22.2), block(17.9, 150, -1, 0, -19, 22.2)]);
  }
  // sky: the key's own colour of the hour. leak: how far the morning has come, 0 to 2. day: 0 to 1, how light it is.
  set(sky, leak, day) {
    const u = this.u, morning = max(0, min(1, leak * 0.85)); u.uDawn.value = max(morning, hour.dawn);
    for (const [k, key] of [['uTop', 'top'], ['uLow', 'low'], ['uGlow', 'glow'], ['uCloud', 'cloud']]) airOf(u[k].value, key, morning);
    airOf(LIGHT.uHaze.value, 'haze', morning); airOf(LIGHT.uMist.value, 'mist', morning); let thick = 0; for (const n of HOURS) thick += AIR[n].thick * hour[n]; LIGHT.uThick.value = thick;
    this.scene.fog.color.copy(LIGHT.uHaze.value);                    // flashes, halos and banners use three.js's own fog, so they fade into the same air
    u.uFade.value = (1 - day) * (1 - 0.35 * hour.dusk); this.moonFade.value = 1 - 0.85 * day;
  }
}
