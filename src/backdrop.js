// Everything beyond the town: the sky with its clouds, stars and moon, the Gate mountains, and the misty meadow the town stands in.
// Sky, stars and mountains share the view above the rooftops with the
// low camera. The overhead camera skips all three during a fight.
import * as T from 'three';
import { hour } from './paint.js';
import { LIGHT } from './light.js';
import { AIR } from './sky.js';
import { cacheOrder } from './batch.js';
import { maps } from './ktx.js';
import { RIDGES } from '../assets/bake/ridges.js';

const { min, max, sin, cos, floor, PI } = Math, ray = new T.Vector3();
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

// The moon hangs low over the pass. As the title shows it, it looks out from behind the clock house on the Gate, over the hat of the right-hand tower.
const MOON = new T.Vector3(13, 20, -128), MOON_R = 6.4;

// The baked cloud stores two light directions integrated through the volume.
// Each is already weighted by coverage. Turn the brighter rim toward the moon.
const ALPINE = `
uniform float uAlpine;
uniform sampler2D tCloudBank, tRidges;
`;
const SKY = ALPINE + `varying vec3 vP; uniform vec3 uTop, uLow, uGlow, uCloud, uMoonAt; uniform float uDawn;
${NOISE}
vec3 cloudLayer(vec3 c, vec2 uv, float side, float by, float amount) {
  vec4 cloud = texture2D(tCloudBank, uv);
  vec3 base = uTop * .92 + uLow * .17;
  vec3 scatter = uCloud * vec3(1.08, 1., 1.12) + uGlow * by * .59;
  float light = mix(cloud.r, cloud.g, side) * (1.29 - .47 * cloud.a);
  return c + amount * (cloud.a * (base - c) + scatter * light);
}
void main() {
  vec3 d = normalize(vP); float up = max(d.y, 0.), m = max(dot(d, uMoonAt), 0.), north = .5 - .5 * d.z / max(length(d.xz), .001);
  vec3 c = mix(uLow, uTop, 1. - exp(-up * 4.6)); c = mix(c, uTop * .55, smoothstep(.45, 1., up));
  // The air round the moon is lit: a tight glow, a wide one, then a halo in the thin ice up there: a pale disc with a rusty rim, and a blue ring further out.
  float a = acos(min(m, 1.)) * 57.3, r1 = (a - 7.6) / 1.15, r2 = (a - 12.4) / .8; c += uGlow * (exp((m - 1.) * 420.) * .8 + exp((m - 1.) * 40.) * .3 + exp((m - 1.) * 7.) * .13) * (1. - .7 * uDawn);
  c += uGlow / (1. + uGlow.r * 5.) * ((1. - smoothstep(5.4, 8.4, a)) * .15 + vec3(2., .9, .4) * exp(-r1 * r1) * .16 + vec3(.62, .95, 1.2) * (exp(-r2 * r2) * .1 + (1. - smoothstep(11.2, 13.8, a)) * .05)) * (1. - uDawn);
  // First light climbs from behind the northern mountains.
  c += uGlow * (.18 + uDawn) * exp(-up * 11.) * north * north * .55;
  // The river of stars, from east to west overhead.
  float milk = dot(d, normalize(vec3(.35, -.5, .62))), dust = texture2D(tGrain, d.xz * .7 + d.y).r; c += vec3(.5, .55, 1.) * .032 * exp(-milk * milk * 26.) * (.25 + 1.5 * dust * dust) * (1. - uDawn) * smoothstep(.05, .4, up);
  if (uAlpine > .5) {
    float angle = atan(d.x, -d.z) * .15915494;
    float side = smoothstep(-.1, .1, d.x * uMoonAt.z - d.z * uMoonAt.x);
    float by = exp((m - 1.) * 12.);
    float amount = smoothstep(.025, .136, up) * smoothstep(3.5, 7.6, a) * (1. - .28 * uDawn);
    float wisp = texture2D(tGrain, vec2(angle * 6., up * 1.32) + uTime * .0006).r;
    float height = up + .014 * sin(angle * 37.699) + .011 * (wisp - .5);
    c = cloudLayer(c, vec2(angle * 4. + .76 + .00043 * uTime, height * 3.9 - .24), side, by, .42 * amount);
    c = cloudLayer(c, vec2(angle * 5. + .46 + .00083 * uTime, height * 3.18), side, by, .74 * amount);
  } else {
    // Slender banks over the pass. Stretch the cloud field across the valley,
    // and sample towards the moon for a bright, broken edge on each crest.
    vec2 span = vec2(2.9, 6.7);
    vec2 q = d.xz / (up + .235) * span;
    q.y += .36 * sin(q.x * 1.21) + .18 * sin(q.x * 2.3 + .7);
    vec2 way = normalize(uMoonAt.xz / (uMoonAt.y + .235) * span - q + .0001);
    float n = puffs(q), rim = smoothstep(-.04, .13, n - puffs(q + way * .24));
    float body = smoothstep(.45, .6, n) * smoothstep(.035, .144, d.y)
      * (1. - .84 * smoothstep(.31, .62, up)) * smoothstep(3.7, 8., a);
    float by = exp((m - 1.) * 12.);
    vec3 silver = uCloud * vec3(.9, .88, 1.08) + uGlow * by * .78;
    vec3 cl = mix(c * .68 + uLow * .26, silver, (.21 + rim * .65) * (.45 + .55 * by));
    c = mix(c, cl, body * (.82 - .26 * uDawn));
  }
  // A trace of violet afterglow above the snow line.
  c += vec3(.042, .018, .072) * (1. - uDawn) * north * (1. - smoothstep(.12, .36, up));
  gl_FragColor = vec4(c, 1.);
  ${DONE}
}`;
const MOONLIT = `varying vec2 vQ; uniform vec3 uColor; uniform float uFade;
${NOISE}
void main() {
  float r = length(vQ), px = clamp(fwidth(r), .008, .09);
  float disc = 1. - smoothstep(1. - px, 1., r); if (r > 1.) discard;
  // Holes, because of course it is made of cheese; and a little darker toward the rim.
  vec2 h = vQ * 1.05; float sea = smoothstep(.42, .62, texture2D(tGrain, h * .19 + .13).r); float pit = 0.; vec3 holes[7]; holes[0] = vec3(-.38, .3, .2); holes[1] = vec3(.32, .42, .13); holes[2] = vec3(.12, -.12, .24); holes[3] = vec3(-.5, -.3, .13); holes[4] = vec3(.56, -.2, .11); holes[5] = vec3(-.1, .68, .1); holes[6] = vec3(.16, -.62, .13);
  float lip = 0.;
  vec2 light = vec2(-.6, .8);
  for (int i = 0; i < 7; i++) {
    vec2 e = (vQ - holes[i].xy) / holes[i].z;
    float a = length(e), aa = .64 * px / holes[i].z, side = dot(e, light);
    pit += (1. - smoothstep(.91 - aa, .99 + aa, a)) * (.51 + .48 * smoothstep(-.44, .46, side));
    lip += (1. - smoothstep(.025, .14 + aa, abs(a - 1.08))) * max(0., -side);
  }
  float facing = sqrt(max(0., 1. - r * r)), sun = .63 * facing + .56 * dot(vQ, light);
  vec3 c = uColor * mix(vec3(.86, .53, .3), vec3(1.13, 1.12, 1.15), smoothstep(-.57, .8, sun));
  c *= (1. - .24 * sea) * (1. - vec3(.46, .59, .68) * min(pit, 1.));
  c += uColor * (.33 * lip + .27 * smoothstep(.9, 1., r));
  gl_FragColor = vec4(c, disc * uFade);
  ${DONE}
}`;
// Rock, snow, and the firs at the foot of them. The moon lights the ranges as a painter would have it: from a spot in front of them, so that every flank that looks
// toward the moon shines and every other one is blue. Each range further off is paler and flatter, and all of them stand in mist.
const ROCKS = ALPINE + `varying vec3 vP, vK, vN; varying float vF; uniform vec3 uTop, uLow, uGlow, uCloud, uHaze, uMist, uMoonAt; uniform float uDawn;
${NOISE}
// Big smooth lumps, worked out rather than read: a stretched picture shows its squares as soon as light falls across it.
float bit(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lumps(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(bit(i), bit(i + vec2(1., 0.)), f.x), mix(bit(i + vec2(0., 1.)), bit(i + 1.), f.x), f.y); }
void main() {
  float up = vK.x, far_ = vK.z, y = max(vP.y, 0.), round_ = atan(vP.x, -vP.z); vec3 way = normalize(vP - cameraPosition), air = mix(uLow, uHaze, .35), c; float by = exp((dot(way, uMoonAt) - 1.) * 26.) * (1. - .6 * uDawn), slow = puffs(vec2(round_ * 7., y * .05 + far_ * 3.));
  vec3 veil = air * 1.12 + uMist * .15 + uGlow * by * .3;
  if (far_ > 2.5) {
    // A fir is one flat shape. Its rim toward the moon catches a little light, its foot is lost in the mist.
    float deep = far_ - 3., side = vF * sign(uMoonAt.x / max(-uMoonAt.z, .1) - vP.x / max(-vP.z, .1) + .001);
    // Wind-whipped boughs and a broken snow line within the same silhouette.
    float frost = 0.;
    if (uAlpine > .5) {
      float fringe = texture2D(tRidges, vec2(abs(vF) * .21 + vK.y, up * .68)).b;
      float tier = fract(up * (10. + vK.y * 4.) + abs(vF) * 1.2 + fringe * .51);
      float width = 1. - up * .84;
      if (abs(vF) > width * (.52 + .28 * (1. - tier) + .34 * fringe)) discard;
      frost = smoothstep(.42, .99, tier) * smoothstep(.27, .73, fringe) * (.38 + .62 * up);
    }
    c = uTop * .5 + uLow * vec3(.1, .13, .15) + uMist * vec3(.05, .075, .07) * smoothstep(.1, 1., side) * (.4 + up); c += uMist * frost * (.14 + .12 * side); c = mix(c, veil, clamp(.06 + .5 * deep + (.55 + .45 * slow) * exp(-y * .34), 0., 1.));
  } else {
    vec3 n = cross(dFdx(vP), dFdy(vP)); n = normalize(n); n *= dot(n, way) > 0. ? -1. : 1.; n = normalize(n + normalize(vN) * 1.2);
    // Ribs and gullies run down from the summit and spread as they go. They tilt the light, or the big facets would look like folded paper.
    float big, small, fine, slope, open_ = smoothstep(.02, .4, 1. - up), sharp = 1. - far_ * .55;
    if (uAlpine > .5) {
      vec2 q = vec2(vF * .26 + vK.y * 2.17, y * .021 + vK.y * .38);
      vec3 face = texture2D(tRidges, q).rgb;
      vec3 east = texture2D(tRidges, q + vec2(.006, 0.)).rgb;
      big = face.r; small = face.g; fine = face.b;
      slope = dot(east.rg - face.rg, vec2(1.44, .75 * open_));
    } else {
      vec2 q = vec2(vF * 5.6, y * .075 + vK.y * 60.); big = lumps(q);
      vec2 s = vec2(vF * 13. + big * 2.4, y * .19 + vK.y * 90.);
      small = lumps(s); fine = lumps(vec2(vF * 31. + small * 2., y * .5 + vK.y * 30.));
      slope = (lumps(q + vec2(.3, 0.)) - big) * 1.7 * (.4 + .6 * open_) + (lumps(s + vec2(.3, 0.)) - small) * 1.25 * open_;
    }
    vec3 along = normalize(vec3(-n.z, 0., n.x)); n = normalize(n - along * slope * sharp);
    vec2 to = normalize(uMoonAt.xz); vec3 light = normalize(vec3(to.x * 58., 74., to.y * 58.) - vP); float d = dot(n, light), lit = smoothstep(.12, .98, d);
    // Snow holds on in the gullies and wherever it is not too steep. What the wind has cleared is dark rock with a pale edge.
    float hold = up - .53 + (big - .5) * .5 + ((small - .5) * .42 + (fine - .5) * .22) * open_ + (n.y - .5) * .75, snow = smoothstep(-.025, .04, hold), dust_ = smoothstep(-.3, .1, hold) * .26;
    vec3 rock = mix(uLow * .13 + uTop * .6, uHaze * .8 + uMist * .15, lit) * (.62 + .5 * small + .26 * fine), ice = mix(uLow * .42 + uHaze * .55 + uTop * .6, uMist * 1.22 + uCloud * .3, lit * (.8 + .34 * big)); ice *= .8 + .32 * smoothstep(.3, 1., up);
    c = mix(rock, ice, max(snow, dust_ * lit)); c = mix(c, veil * (.8 + .5 * lit * up), clamp(far_ * 1.05, 0., .86));
    // The valleys are full of mist, deeper before every range that stands further off; and thin banks of cloud lie across the slopes.
    float foot = exp(-max(y - 1.5 - 9. * slow * (.5 + far_), 0.) * mix(.2, .11, min(far_, 1.))), at = (y - 11. - 9. * far_ - 5. * sin(round_ * 5. + vK.y * 6.)) / 4.5, bank;
    if (uAlpine > .5) {
      vec4 fog = texture2D(tCloudBank, vec2(round_ * .95493 + .57 + uTime * .00066, .41 + .13 * at));
      bank = (.31 * fog.a + .13 * fog.r) * exp(-at * at * .46);
    } else bank = smoothstep(.46, .66, puffs(vec2(round_ * 5. + vK.y * 3., y * .13))) * exp(-at * at) * .55;
    c = mix(c, veil, clamp(foot * .96 + bank, 0., 1.)); c += uGlow * by * (.05 + .1 * far_);
  }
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
  // North of the Gate the woods close in on the road. The mist lies thin and dark there, so that whoever comes up it comes out of the night.
  float wood = (1. - smoothstep(-28., -18., p.y)) * smoothstep(-74., -58., p.y) * (1. - smoothstep(5., 24., abs(p.x))); c = mix(c, uTop * .7 + uLow * .22, wood * (.74 - .3 * a * upper));
  gl_FragColor = vec4(c, 1.);
  ${DONE}
}`;
const VERT = 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';

// The Gate mountains. Nobody ever gets behind them, so a massif is only the face it turns to the town: ribs that run down from the summit, gullies between them, and
// two crests that go off to the left and the right, one long and one steep, with horns and shoulders on them. Those make the skyline.
// [degrees from north, metres away, height, half-width, ribs, rows]. The low one in the middle is the pass, and the title shows the moon in it.
const relief = (x, y) => RIDGES[(x & 63) + (y & 63) * 64] / 255 - .52;
const HILLS = [
  [-10, 108, 18, 18, 4, 9], [12.6, 104, 27, 19, 4, 11], [-21, 98, 25, 23, 4, 10], [22.5, 100, 23, 21, 4, 9], [-34, 106, 37, 31, 5, 11], [35, 108, 35, 30, 5, 11], [-48, 98, 27, 25, 4, 9], [49, 100, 28, 26, 4, 9], [-63, 108, 37, 31, 4, 9], [64, 106, 34, 30, 4, 9],
  [-3.6, 128, 10, 19, 3, 6], [5, 132, 10.5, 18, 3, 6], [-15.5, 146, 35, 30, 4, 10], [16.5, 148, 33, 29, 4, 10], [-26.5, 152, 45, 33, 5, 10], [27.5, 150, 44, 33, 5, 10], [-42, 148, 41, 33, 4, 10], [42, 150, 45, 35, 4, 10], [-55, 150, 46, 36, 4, 9], [56, 146, 41, 34, 4, 9], [-71, 146, 43, 36, 4, 7], [72, 148, 44, 36, 4, 7],
  ...Array.from({ length: 14 }, (_, i) => [88 + i * 14.1, 106 + (i * 37) % 38, 29 + 22 * relief(i * 5, 19), 29 + (i * 7) % 8, 4, 10]),
];
// How a crest comes down from the summit: [how far along it, how high]. Second summits, cliffs and shoulders, so that no mountain is a cone and no two sides of one are alike.
const CRESTS = [
  [[0, 1], [0.1, 0.83], [0.19, 0.89], [0.31, 0.6], [0.48, 0.57], [0.62, 0.3], [0.8, 0.23], [1, 0]], [[0, 1], [0.13, 0.7], [0.3, 0.68], [0.4, 0.43], [0.52, 0.49], [0.7, 0.22], [1, 0]],
  [[0, 1], [0.22, 0.9], [0.34, 0.56], [0.43, 0.61], [0.6, 0.29], [0.78, 0.27], [1, 0]], [[0, 1], [0.08, 0.8], [0.26, 0.64], [0.37, 0.7], [0.5, 0.36], [0.68, 0.3], [1, 0]],
];
const downhill = (c, f) => { let i = 1; while (i < c.length - 1 && c[i][0] < f) i++; const [a, y] = c[i - 1], [b, z] = c[i]; return y + (z - y) * max(0, min(1, (f - a) / (b - a))); };
const toss = (a, b) => { const v = sin(a * 127.1 + b * 311.7) * 43758.5453; return v - floor(v); };
function range() {
  // `color` holds how far up a corner is, a number of its mountain, and how far off that stands: 0 to 1, and 3 to 4 for a fir. None of the first goes over a half: view.js takes anything redder for the snow caps
  // of an older range. `fall` counts round the summit, so that ribs and gullies can follow the slope; on a fir it goes from -1 on the left to 1 on the right.
  const pos = [], kind = [], fall = [], idx = [], put = (x, y, z, up, own, far, f) => { pos.push(x, y, z); kind.push(max(0, min(1, up)) * 0.5, own, far * 0.5); fall.push(f); return pos.length / 3 - 1; };
  HILLS.forEach(([deg, r, h, w, ribs, rows], i) => {
    const a = deg * PI / 180, rx = cos(a), rz = sin(a), cx = rz * r, cz = -rx * r, K = rows < 8 ? 2 : r > 120 || Math.abs(deg) > 60 ? 3 : 4, cols = (ribs - 1) * K, first = pos.length / 3, far = r < 120 ? (r - 96) / 200 : 0.52 + (r - 126) / 200, steep = toss(i, 3) < 0.5 ? -1 : 1, lean = (toss(i, 4) - 0.5) * 0.3 * w;
    // Every rib has a length, a sag and two horns of its own.
    const rib = Array.from({ length: ribs }, (_, k) => { const end = k === 0 || k === ribs - 1, t = n => toss(i * 7 + k, n); return { long: end ? ((k === 0) === (steep < 0) ? 0.86 + 0.16 * t(1) : 1.26 + 0.3 * t(1)) : 0.72 + 0.4 * t(1), sag: 0.95 + 0.5 * t(2), line: end ? CRESTS[(i * 3 + (k ? 2 + i % 2 : 0)) % 4] : null, horns: [[0.2 + 0.14 * t(3), 0.05 + 0.1 * t(4), 0.1], [0.46 + 0.2 * t(5), 0.05 + 0.11 * t(6), 0.13]], bend: (t(7) - 0.5) * 0.5 }; });
    // The summit is a short broken edge with its highest tooth somewhere along it, not a point. Every other massif has a broad one.
    const top = w * (i % 2 ? 0.03 + 0.04 * toss(i, 8) : 0.08 + 0.07 * toss(i, 8)), apex = 0.15 + 0.7 * toss(i, 9), high = (n, v) => { const o = rib[n]; if (o.line) return downhill(o.line, v); let y = (1 - v) ** o.sag; for (const [at, tall, wide] of o.horns) y += tall * max(0, 1 - Math.abs(v - at) / wide); return y; };
    for (let j = 0; j <= rows; j++) for (let c = 0; c <= cols; c++) {
      const q = c / K, k = min(ribs - 2, floor(q)), t = q - k, A = rib[k], B = rib[k + 1], mix = n => A[n] + (B[n] - A[n]) * t, crest = 1 - Math.abs(sin(t * PI)) ** 0.8, f = j / rows, edge = c === 0 || c === cols;
      let y = (high(k, f) * (1 - t) + high(k + 1, f) * t) * (1 - 0.26 * (1 - crest) * sin(min(1, f * 1.4) * PI)) - (Math.abs(q / (ribs - 1) - apex) * (i % 2 ? 0.16 : 0.3) + 0.09 * toss(i * 17 + c, 60) * (1 - crest * 0.6)) * (1 - f) ** 4;
      // Wind cuts furrows down each face and breaks the two outer crests.
      // Leave the foot of the mountain and the moon pass fixed.
      if (j < rows && rows >= 8) {
        const cut = relief(i * 11 + c * 2, i * 7 + j * 3);
        y += cut * (j ? (edge ? .25 : .19) : .082) + (toss(i * 91 + c, j) - .5) * .022;
      }
      const an = (q / (ribs - 1) - 0.5) * 3.5 + mix('bend') * f + (j && !edge ? (toss(i * 53 + c, j + 40) - 0.5) * 0.12 : 0), out = w * f ** (0.9 + 0.25 * crest) * mix('long') * (0.86 + 0.24 * crest), side = sin(an) * out + lean * (1 - f) + top * (q / (ribs - 1) - 0.5) * 2 * (1 - f), fore = max(-0.2, cos(an)) * out * 0.8;
      put(cx + rx * side - rz * fore, h * y - 1.2, cz + rz * side + rx * fore, y, toss(i, 7), far, an);
      if (j && c) { const p = first + (j - 1) * (cols + 1) + c, q2 = p + cols + 1; idx.push(p - 1, q2, p, p - 1, q2 - 1, q2); }
    }
  });
  // Behind all of them the main chain: one long ragged line, too far off to show more than its shape.
  let last = -1; for (let k = 0, deg = -180; deg < 180.01; k++, deg += Math.abs(deg + 0.5) < 62 ? 1.4 : 2.6) {
    const a = deg * PI / 180, wave = 0.5 + 0.5 * sin(deg * 0.19 + 1.3), tooth = 1 - Math.abs((deg / 7.3 + 40.35) % 1 * 2 - 1), small = 1 - Math.abs((deg / 2.9 + 40.7) % 1 * 2 - 1), pass = 1 - Math.exp(-(((deg - 0.8) / 7) ** 2)), y = 9 + pass * (17 + 15 * wave + 15 * tooth ** 1.3 + 5 * small + 5 * (toss(k, 1) - 0.5)), R = 226 + 8 * toss(k, 2);
    const p = put(sin(a) * R, y, -cos(a) * R, 0.86, 0.3, 1.02, deg * 0.4); put(sin(a) * (R - 9), y * 0.55, -cos(a) * (R - 9), 0.5, 0.3, 1.02, deg * 0.4 + 0.3 * toss(k, 3)); put(sin(a) * (R - 22), -1.2, -cos(a) * (R - 22), 0, 0.3, 1.02, deg * 0.4); if (last >= 0) for (const e of [0, 1]) idx.push(last + e, last + e + 1, p + e + 1, last + e, p + e + 1, p + e); last = p;
  }
  // Firs, black against the mist, in a ragged belt outside the walls. Where the road goes out they stand back, and close in again behind it.
  for (let i = 0; i < 360; i++) {
    const t = n => toss(i + 700, n), deg = i < 240 ? -82 + (i * 0.61803 % 1) * 164 : 82 + (i * 0.61803 % 1) * 196, a = deg * PI / 180, thick = 0.5 + 0.5 * sin(deg * 0.31 + 0.6) * sin(deg * 0.13 + 2), r = 41 + 27 * t(1), x = sin(a) * r, z = -cos(a) * r; if (t(2) > 0.22 + 0.95 * thick || z < 0 && Math.abs(x) < 7.5 && r < 61) continue;
    const h = (Math.abs(x) < 7.5 && z < 0 ? 5 : 5.8 + 2.6 * thick) + 3.6 * t(3) ** 2, w = h * (0.17 + 0.05 * t(4)), far = 3 + (r - 41) / 27 * 0.8, tiers = r > 54 ? 4 : 5, rx = cos(a), rz = sin(a), at = (u, y) => put(x + rx * u, y, z + rz * u, y / h, t(7), far, u / w), tilt = (t(5) - 0.5) * 0.5;
    for (let k = 0; k < tiers; k++) {
      // One tier of branches: a point, and two arms that droop below the notch between them.
      const f = k / tiers, y0 = h * (0.1 + 0.9 * f ** 0.92), y1 = h * min(1, 0.1 + 0.9 * ((k + 1.75) / tiers) ** 0.92), wide = w * (1 - f) ** 0.82 + 0.1, L = wide * (0.8 + 0.4 * toss(i, k + 20)), R = wide * (0.8 + 0.4 * toss(i, k + 30)), lean = tilt * f, top = at(lean + tilt * 0.2, y1), mid = at(lean, y0 + 0.05 * h), l = at(lean - L, y0 - 0.035 * h * toss(i, k + 40)), q = at(lean + R, y0 - 0.035 * h * toss(i, k + 50)); idx.push(top, l, mid, top, mid, q);
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(kind, 3)); g.setAttribute('fall', new T.Float32BufferAttribute(fall, 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export class Backdrop {
  constructor(scene, order = cacheOrder) {
    this.scene = scene; const add = (name, m, order = 0) => { m.name = name; m.renderOrder = order; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m; }, u = this.u = { uDawn: { value: 0 }, uFade: { value: 1 }, uMoonAt: { value: MOON.clone().sub(new T.Vector3(0, 7.5, 17)).normalize() } };
    this.textures = [];
    u.uAlpine = { value: 0 }; u.tRidges = { value: null }; u.tCloudBank = { value: null };
    for (const k of ['uTop', 'uLow', 'uGlow', 'uCloud']) u[k] = { value: new T.Color() };
    const { tGrain, uTime, uHaze, uMist, uThick } = LIGHT, uniforms = { ...u, tGrain, uTime, uHaze, uMist, uThick }, paint = (fragmentShader, o = {}) => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, fog: false, ...o });
    // The sky goes first and covers everything, all the way round.
    // Directions are normalized per pixel so a coarse dome is enough.
    this.skyMat = paint(SKY, { side: T.BackSide, depthWrite: false, depthTest: false }); add('sky', new T.Mesh(new T.SphereGeometry(DOME_R, 18, 6, 0, PI * 2, 0, PI * 0.54), this.skyMat), -4).intersectsFrustum = skyward;
    // Stars: most are faint, a few are bright, and they twinkle, more so near the horizon.
    const st = [], sk = []; for (let i = 0; i < 1070; i++) { const a = i * 0.754878 % 1 * PI * 2, y = 0.05 + 0.93 * ((i * 0.56984 + 0.13) % 1) ** 1.5, r = Math.sqrt(1 - y * y), s = (i * 0.61803 + 0.3) % 1; st.push(sin(a) * r * 300, y * 300, -cos(a) * r * 300); sk.push(0.87 + 3.2 * s ** 8, 0.28 + 0.72 * s ** 3, i % 7 / 7); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(st, 3)); sg.setAttribute('star', new T.Float32BufferAttribute(sk, 3));
    this.stars = add('stars', new T.Points(sg, new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, uniforms: { uTime, uFade: u.uFade, uSharp: this.sharp = { value: 1 } },
      vertexShader: `attribute vec3 star; varying vec4 vC; varying float vFlare; uniform float uTime, uFade, uSharp; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); vFlare = smoothstep(2.7, 3.95, star.x); gl_PointSize = max(1.65, star.x * (1.53 + vFlare * 1.32)) * uSharp;
        float low = 1. - smoothstep(20., 150., position.y), tw = 1. - (.25 + .45 * low) * (.5 + .5 * sin(uTime * (1.7 + star.z * 3.) + star.z * 40.)); vC = vec4(mix(vec3(1., .86, .66), vec3(.7, .82, 1.), star.z), star.y * tw * uFade * smoothstep(12., 55., position.y)); }`,
      fragmentShader: `varying vec4 vC; varying float vFlare;
      void main() {
        vec2 p = abs(gl_PointCoord * 2. - 1.);
        float r = length(p), core = 1. - smoothstep(.09, 1. - .66 * vFlare, r);
        float rays = max(0., 1. - max(p.x, p.y) - min(p.x, p.y) * 4.7);
        gl_FragColor = vec4(vC.rgb * 1.68, vC.a * max(core, vFlare * rays));
        ${DONE}
      }` })), -3); this.stars.intersectsFrustum = skyward;
    // The moon turns its face to the gate. Wherever view.js hangs it, it is as deep as a picture goes, so that every ridge, roof and tower stands in front of it. `color` is a real colour on the material, because view.js brightens it like any other lamp.
    const mm = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }', fragmentShader: MOONLIT, uniforms: { tGrain, uTime, uFade: this.moonFade = { value: 1 }, uColor: { value: null } } });
    mm.color = mm.uniforms.uColor.value = new T.Color(0.5, 0.43, 0.3); const moon = new T.Mesh(new T.PlaneGeometry(2, 2), mm); moon.position.copy(MOON); moon.scale.setScalar(MOON_R); this.moonDisc = add('moon', moon, -3); moon.updateMatrixWorld();
    boxed(moon, [new T.Box3().setFromObject(moon)]);
    this.far = add('mountains', new T.Mesh(range(), paint(ROCKS, { side: T.DoubleSide, vertexShader: 'attribute vec3 color; attribute float fall; varying vec3 vP, vK, vN; varying float vF; void main() { vP = position; vN = normal; vF = fall; vK = color * vec3(2., 1., 2.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }' })), -1); this.far.intersectsFrustum = skyward;
    order(this.far.geometry.index.array);
    // One big flat picture under the town. It is drawn wherever the walls end, so no view ever looks into nothing. It goes last and leaves no depth behind: nothing lies under it, and seen edge on from
    // far away, flat ground would come out striped in the shade gtao.js works out from the depth on a desktop.
    boxed(this.field = add('meadow', new T.Mesh(new T.PlaneGeometry(300, 300).rotateX(-PI / 2).translate(0, -0.03, 0), paint(FIELD, { depthWrite: false })), 1), [block(-150, 150, -1, 0, -150, -18.8), block(-150, 150, -1, 0, 22, 150), block(-150, -17.9, -1, 0, -19, 22.2), block(17.9, 150, -1, 0, -19, 22.2)]);
  }
  async dress(renderer) {
    const pair = await maps(renderer, ['env/ridges', 'env/clouds']);
    if (!pair) return;
    const [rock, cloud] = pair;
    rock.wrapS = rock.wrapT = cloud.wrapS = T.RepeatWrapping;
    this.u.tRidges.value = rock; this.u.tCloudBank.value = cloud;
    this.u.uAlpine.value = 1; this.textures = pair;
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
