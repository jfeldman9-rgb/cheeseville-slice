// The ground: hand-laid stone with real relief, puddles that mirror lanterns, dirt in the corners, cheese that lands on it and gold that runs in its joints.
// tools/bake-gate.mjs draws the three pictures it reads; ground.js loads them. The light itself is in light.js.
//   paved   the open street. Every stone of the district is in one picture seen from above, so nothing in it repeats
//   laid    what lies on top: kerbs, drains, the cellar's boards        court   the floor that turns, whose stones and cheese turn with it
import { material } from './light.js';
import { MOST } from './glow.js';
import { LAMP_Y } from './config.js';

const num = v => ({ value: v });
// Gold light that runs along dark seams toward whichever way out of the court is open.
//   sFlow: running clock   sWay: 0 Main Street, 1 the cellar   sGlow: strength   sBlaze: the whole court lights up   sMap: 1 on the planning map
export const SEAM = { sFlow: num(0), sWay: num(0), sGlow: num(0), sBlaze: num(0), sMap: num(0) };
// tPlan: how far each spot is from the edge of its stone, and which stone it is. tShade: sky, dirt, water. tFace: the hewn face of a stone. tLamps: for every metre of the town, where the nearest lantern hangs.
export const PAVING = { tPlan: num(null), tShade: num(null), tFace: num(null), tLamps: num(null) };
export const TURN = num(0);

// Cheese on the cobbles. The map holds a soft height (r) and how much of it is mozzarella (g); where it is high enough, there is a splat.
// Returns its colour and how much of it covers the spot. edge: the thin shade a splat throws on the stone round it.
const SPLAT = `
uniform sampler2D tSplat; uniform float uLick;
vec4 cheeseAt(vec2 p, out vec3 n, out float edge) {
  vec2 uv = (p - uBox.xy) * uBox.zw, h = texture2D(tSplat, uv).rg; float line = .47 + uLick * .6; n = vec3(0., 1., 0.); edge = smoothstep(line - .17, line, h.r);
  if (h.r < line - .06) return vec4(0.);
  vec2 e = vec2(.05) * uBox.zw; float dx = texture2D(tSplat, uv + vec2(e.x, 0.)).r - h.r, dz = texture2D(tSplat, uv + vec2(0., e.y)).r - h.r;
  float up = smoothstep(line, line + .4, h.r), slope = 1. - smoothstep(line + .16, line + .5, h.r); n = normalize(vec3(-dx * 7. * slope, 1., -dz * 7. * slope));
  vec3 c = mix(vec3(.62, .17, .008), vec3(.98, .5, .04), smoothstep(0., .22, up)), m = mix(vec3(.55, .36, .22), vec3(1., .9, .68), smoothstep(0., .22, up));
  return vec4(mix(c, m, smoothstep(.3, .7, h.g / max(h.r, .01))), smoothstep(line - .025, line + .025, h.r));
}
`;
const SEAM_GLSL = `
uniform float sFlow, sWay, sGlow, sBlaze, sMap;
// Returns how far off the path a point is, how far along it, and how lit that stretch is.
vec3 pathMain(vec2 p) { return vec3(p.x, p.y + 6., smoothstep(-13., -7., p.y) * (1. - smoothstep(11., 14., p.y))); }
vec3 pathCellar(vec2 p) {
  if (p.y < -6.) return vec3(p.x, p.y + 6., smoothstep(-13., -7., p.y));
  if (p.x > 6.) return vec3(p.y, 9.42 + p.x - 6., 1. - smoothstep(14., 16.8, p.x));
  vec2 d = vec2(6. - p.x, p.y + 6.); return vec3(length(d) - 6., atan(d.y, d.x + .0001) * 6., 1.);
}
float stream(vec3 s, float wide) {
  float side = exp(-s.x * s.x / wide), run = fract((s.y + abs(s.x) * .85 - sFlow) / 4.2);
  return side * s.z * (.3 + 1.5 * pow(run, 2.4) * (1. - smoothstep(.93, 1., run)));
}
// core: 1 at the bottom of a joint. spill: how much of the light above it lands here, on the rims of the stones.
vec3 seamLight(float core, float spill) {
  vec2 p = vWP.xz; float r = length(p), wide = mix(3.4, 1.5, sMap);
  float f = mix(stream(pathMain(p), wide), stream(pathCellar(p), wide), sWay);
  float ring = sBlaze * (1. - smoothstep(6.3, 6.9, r)) * (.7 + .5 * sin(r * 3.2 - sFlow * 5.)), k = f * sGlow * mix(1.45, 1., sMap) + ring * 1.1;
  return (mix(vec3(1., .5, .085), vec3(1.25, .74, .2), core * min(1., k * .7)) * max(core, sMap * .85) + vec3(.62, .25, .03) * (spill * mix(1.05, .8, sMap) + .05)) * k;
}
`;
const STONE = `
uniform sampler2D tPlan, tShade, tFace; uniform highp sampler2D tLamps; const float LAMP_Y = ${LAMP_Y.toFixed(2)}, MOST = ${MOST.toFixed(2)};
// Each stone cuts its own piece out of the picture of hewn stone and turns it its own way, so no two look alike. xy: which way it leans there, z: height, -.5 to .5.
vec3 faceOf(vec2 p, float own, float foot) {
  float q = fract(own * 5.37) * 4., side = step(2., q), way = step(1., mod(q, 2.)) * 2. - 1., k = 1. / 2.4; vec2 a = mix(p, p.yx, side) * way + vec2(own * 3.1, own * 7.7) * 2.4;
  vec3 f = textureLod(tFace, a * k, max(0., log2(foot * k * 512.) - .35)).xyz; vec2 l = (f.xy * 2. - 1.) * way; return vec3(mix(l, l.yx, side), f.z - .5);
}
// Three quiet stones: slate, a violet grey and a worn pale one. Warm colours are left to the lanterns.
vec3 quarry(float tone, float own) { return mix(mix(vec3(.07, .054, .108), vec3(.165, .116, .214), min(1., tone * 2.)), vec3(.325, .243, .335), max(0., tone * 2. - 1.)) * mix(vec3(1.14, .97, .9), vec3(.88, 1., 1.1), fract(own * 9.13)); }
// A lantern in wet stone, found the way a mirror does it: follow the line of sight down to the ground and up again to where the flames hang, and see how far it passes from
// the nearest one. Still water shows the flame itself, drawn out a little toward you; every damp stone leans its own way, so there it breaks up into a long trail of glints.
vec3 streak(vec3 p, vec3 n, vec3 v, float water) {
  vec3 r = reflect(-v, n); vec2 q = p.xz + r.xz / max(r.y, .15) * (LAMP_Y - p.y), at = texelFetch(tLamps, ivec2(clamp(q - uBox.xy, vec2(0.), 1. / uBox.zw - 1.)), 0).xy, d = q - at, t = normalize(v.xz + .0001);
  float a = d.x * t.y - d.y * t.x, b = dot(d, t), lit = clamp(texture2D(tGlow, (at - uBox.xy) * uBox.zw).b * MOST - .32, 0., 1.) * (1. - .85 * morning(p)) * uLampK; a *= a; b *= b;
  float still = exp(-a / .028 - b / .34) * 2.1 + exp(-a / .2 - b / 1.7) * .3, broken = exp(-a / .16 - b / 3.2) * .8 + exp(-a / .9 - b / 6.) * .12;
  return uLamp * vec3(1., .78, .5) * (lit * mix(broken, still, water));
}
// What standing water shows: a black sky, moonlit clouds and a star here and there between them. The clouds hang 9 m up, so they slide past as you walk.
vec3 puddle(vec3 p, vec3 v, vec3 r, float foot) {
  vec2 q = p.xz + r.xz / max(r.y, .25) * 9.; float c = smoothstep(.3, .68, texture2D(tGrain, q * .041 + uTime * .0014).a * .7 + texture2D(tGrain, q * .13 - uTime * .0019).r * .3);
  vec2 s = (p.xz - v.xz / max(v.y, .25) * 9.) * 1.15, cell = floor(s), h = fract(sin(vec2(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)))) * 4375.85); s = fract(s) - .2 - h * .6;
  float star = step(.45, fract(h.x * 7.3 + h.y)) * exp(-dot(s, s) / (.0007 + foot * foot * 1.5)) * (.4 + .6 * h.x) * (.7 + .3 * sin(uTime * (1. + h.y * 2.) + h.x * 40.)) * (1. - c) * (1. - morning(p));
  vec2 at = vec2(atan(r.x, -r.z) * .15915494 + .5, asin(clamp(r.y, -1., 1.)) * .31830989 + .5); vec3 m = textureLod(tMirror, at, 2.).rgb;
  float light = smoothstep(.75, 1.05, uSkyUp.r / max(uSkyUp.b, .001));                 // at dusk and dawn the sky is rosy and bright, and so is the water
  return uSkyUp * mix(vec3(.6, .78, 1.1), vec3(1.), light) * mix(mix(.075, .24, light), mix(.46, .7, light), c * c) + uShine * (m.b * m.b * .1 * (.3 + c) + star * .8 * (1. - light)) + uLamp * m.g * m.g * .4 * uLampK;
}
// Slow, soft ripples: they bend what the water shows without breaking it up.
vec2 ripple(vec2 p) { return (vec2(texture2D(tGrain, p * .21 + uTime * vec2(.009, .006)).r, texture2D(tGrain, p.yx * .19 - uTime * vec2(.007, .01)).r) - .5) * .11; }
`;
// ---------- the open street ----------
const PAVED = `
  // The pictures end 26 m north of the court. The road runs on into the dark, so out there it goes back and forth over its last stretch, and stays dry. The town dries too as the camera climbs to the planning map, where a puddle would be a blot.
  vec2 px = dFdx(p.xz), py = dFdy(p.xz), here = vec2(p.x, max(p.z, -25.8) + 6.6 - abs(mod(max(0., -25.8 - p.z), 13.2) - 6.6)), uv = (here - uBox.xy) * uBox.zw; float foot = max(length(px), length(py)), calm = 1. / (1. + foot * foot * 900.);
  #define EDGE(q) (texture2D(tPlan, q).r * .25 - .03)
  // The joints are 3 cm deep, so what lies in them shifts against the stones as you move.
  vec3 land = texture2D(tShade, uv).rgb; land.b *= smoothstep(-31., -25.8, p.z) * (1. - smoothstep(36., 70., cameraPosition.y)); float d = EDGE(uv), t = clamp(d / .058, 0., 1.); vec2 at = here - v.xz / max(v.y, .35) * .032 * (1. - t) * (1. - t); uv = (at - uBox.xy) * uBox.zw; d = EDGE(uv);
  const float E = .023; vec2 down = vec2(d - EDGE(uv + vec2(E, 0.) * uBox.zw), d - EDGE(uv + vec2(0., E) * uBox.zw)) / E;
  float id = floor(texelFetch(tPlan, ivec2(uv * vec2(textureSize(tPlan, 0))), 0).g * 255. + .5), tone = floor(id / 16.) / 15., own = fract(id * .618034);
  vec3 f = faceOf(at, own, foot); vec4 slow = texture2D(tGrain, at * .047), g = texture2D(tGrain, at * .37);
  d += (f.z * .03 + (g.g - .5) * .008) * (1. - smoothstep(.015, .09, d));                                                  // chipped rims
  t = clamp(d / .058, 0., 1.); float rise = 1. - (1. - t) * (1. - t), stone = smoothstep(-.5 * foot - .003, .5 * foot + .003, d), high = stone * (.22 + .78 * rise) * (.6 + .4 * fract(own * 3.71)) + f.z * .05;
  // Each stone throws a small shadow into the joint behind it.
  lee = 1. - .8 * clamp((EDGE(uv + uMoonDir.xz / uMoonDir.y * .075 * uBox.zw) - d) / .045 - .15, 0., 1.) * (1. - .7 * t);
  // Worn round at the rim, a little domed, and no two lie level: each stone catches a lantern its own way.
  vec2 lean = (down * (1.5 * (1. - t) + .13) + f.xy * .72 + (vec2(own, fract(own * 5.3)) - .5) * .17) * stone + (g.rg - .5) * .5 * (1. - stone);
  alb = quarry(tone, own) * (.78 + .85 * f.z + .44 * slow.r) * (1. + .75 * smoothstep(0., .022, d) * (1. - smoothstep(.03, .085, d)));      // its rim is rubbed pale
  alb = mix(vec3(.052, .04, .05) * (.55 + .9 * g.r), alb, stone); ao = land.r * mix(.42, 1., smoothstep(-.02, .05, d)) * (.86 + .3 * min(f.z + .2, .4)); sm = .26 + .16 * f.z + .1 * slow.r;
  // Dirt settles low first: in the joints, then over the rims, then over the stone. Moss where it stays damp.
  float soil = smoothstep(-.04, .3, land.g * 1.1 - high * .72 + (g.r - .5) * .34); alb = mix(alb, mix(vec3(.082, .054, .05), vec3(.034, .05, .044), smoothstep(.62, .84, slow.a * .7 + g.r * .3)) * (.55 + .9 * g.g), soil * .86); sm *= 1. - .5 * soil; lean = mix(lean, (g.rg - .5) * .9 + lean * .35, soil * .8);
  // Water stands at one height, so it fills the joints, then drowns the low stones and leaves the high ones dry.
  float deep = land.b - high; pool = smoothstep(.3, .62, land.b); float water = smoothstep(.0, .03, deep), wet = max(smoothstep(-.42, .0, deep) * step(.02, land.b), .22 * smoothstep(.35, .7, slow.a)); damp = max(wet * mix(.2, 1., stone), water);
  alb *= mix(1., .5, wet * (1. - soil * .4)); sm = mix(sm, .54 + .16 * f.z, wet); vec3 bed = mix(alb * .42, vec3(.004, .006, .014), smoothstep(0., .38, deep)); alb = mix(alb, bed, water);
  n = normalize(vec3(lean.x * calm, 1., lean.y * calm)); if (water > 0.) { vec2 w = ripple(at); n = normalize(mix(n, vec3(w.x, 1., w.y), water)); sm = mix(sm, .12, water); ao = mix(ao, max(ao, land.r), water); }
  seam = (1. - smoothstep(-.006, .03, d)) * (1. - .3 * water); spill = exp(-max(d, 0.) * 16.) * (.5 + max(0., dot(n.xz, down)));`;
// ---------- the court and what lies on the street ----------
// Its stones are real shapes with bevelled rims (court.js), and vLook.x is each stone's own number.
const CUT = court => `
  vec2 lp = ${court ? 'vLP.xz' : 'p.xz'}, px = dFdx(lp), py = dFdy(lp), at = lp; float own = vLook.x, foot = max(length(px), length(py)), calm = 1. / (1. + foot * foot * 900.); vec4 g = texture2D(tGrain, lp * .37), slow = texture2D(tGrain, lp * .047); vec3 land = texture2D(tShade, (p.xz - uBox.xy) * uBox.zw).rgb; vec2 lean = vec2(0.); float low = 1. - vLook.w;
  ${court ? 'seam = 1. - smoothstep(.02, .042, vLP.y); spill = (1. - smoothstep(.02, .075, vLP.y)) * .9;' : 'seam = 1. - smoothstep(.02, .055, lum(alb)); spill = 0.;'}
  if (me > .5) {                              // brass: drawn along its length, dark and green where nobody can polish it
    vec2 q = ${court ? 'vec2(atan(lp.x, lp.y) * max(length(lp), .3) * .5, length(lp) * 9.)' : 'lp * vec2(1.1, 7.)'}; float brush = texture2D(tGrain, q).b - .5, rub = smoothstep(.2, .62, g.r * .62 + slow.r * .5 - low * 1.1); lean = vec2(brush * .1 + (g.r - .5) * .22, (g.g - .5) * .1);
    alb = mix(alb, vec3(lum(alb)) * vec3(1.66, 1., .34), .45) * mix(vec3(.2, .22, .2), vec3(1.), rub) * (1. + .7 * smoothstep(.05, .5, low) * (1. - smoothstep(.55, .8, low))) * (1. + .16 * brush); sm = mix(.4, sm + .04, rub) - .08 * brush; me *= mix(.6, 1., rub); ao *= 1. - .6 * low;
  } else if (seam < .5 && alb.r < alb.b) {     // stone
    vec3 f = faceOf(lp, own, foot); lean = f.xy * .6 + (vec2(own, fract(own * 5.3)) - .5) * .12; alb *= (.8 + .62 * f.z + .4 * slow.r) * mix(vec3(1.09, .97, .91), vec3(.91, 1.02, 1.08), fract(own * 9.13)) * (1. + .6 * smoothstep(.02, .3, low) * (1. - smoothstep(.35, .75, low)));
    ao *= 1. - .62 * low; float soil = smoothstep(.05, .5, low * .8 + ${court ? '0.' : 'land.g * .75'} + (g.r - .5) * .5 - f.z * .5) * ${court ? '.45' : '.8'}; alb = mix(alb, vec3(.06, .046, .042), soil); damp = smoothstep(.42, .72, slow.a * .8 + slow.r * .3) * (1. - soil); sm = mix(.3 + .16 * f.z, .64, damp); alb *= 1. - .42 * damp;
  }
  n = vWN; ${court ? 'if (vWN.y > .35) { float c0 = cos(uTurn), s0 = sin(uTurn); lean = vec2(lean.x * c0 + lean.y * s0, -lean.x * s0 + lean.y * c0); } else lean *= .3;' : ''} n = normalize(n + vec3(lean.x, 0., lean.y) * calm);`;
// The cellar's floor: broad boards that run away from the court, nailed at their ends, and the gaps between them lead the gold.
const BOARDS = `
  if (vLook.x > .99 && me < .5 && alb.r > alb.b) {
    float w = (p.z + 2.9) / .386, row = floor(w), y = fract(w) - .5, long_ = 2.7, x = (p.x + fract(sin(row * 12.99) * 437.5) * long_) / long_, i = floor(x), u = (fract(x) - .5) * long_; own = fract(sin(row * 78.2 + i * 37.7) * 4375.85);
    float e = min(.193 - abs(y) * .386, long_ * .5 - abs(u)), gapAA = foot * .6 + .002, wood = smoothstep(.007 - gapAA, .007 + gapAA, e); vec4 a = texture2D(tGrain, vec2(p.x * .11 + own * 7., w * .62 + own * 3.)), b = texture2D(tGrain, vec2(p.x * .4 + own * 5., w * 2.3)); float grain_ = a.b * .65 + b.b * .35;
    float nail = 1. - smoothstep(.014, .014 + foot + .004, length(vec2(long_ * .5 - .07 - abs(u), abs(y * .386) - .11))), worn = 1. - smoothstep(.6, 2.6, abs(p.z));
    alb = mix(vec3(.105, .05, .03), vec3(.25, .13, .07), grain_) * (.66 + .62 * own) * (.86 + .3 * worn) * (1. + .5 * smoothstep(.008, .02, e) * (1. - smoothstep(.02, .045, e))); alb = mix(vec3(.012, .008, .01), alb, wood); alb = mix(alb, vec3(.05, .045, .055), nail); damp = smoothstep(.45, .75, slow.a) * wood; alb *= 1. - .35 * damp;
    sm = mix(.26 + .12 * grain_, .6, damp); me = nail * .7; ao = mix(.35, 1., smoothstep(0., .03, e)); n = normalize(vec3((b.g - .5) * .16, 1., (grain_ - .5) * .7 + sign(y) * 1.1 * (1. - smoothstep(.0, .03, e)))); seam = 1. - wood; spill = exp(-max(e, 0.) * 26.) * .6;
  }`;
const body = kind => `
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), p = vWP, v = normalize(cameraPosition - p); float sm = vLook.z, me = vLook.y, ao = vLook.w, seam = 0., spill = 0., damp = 0., lee = 1., pool = 0.${kind === 'paved' ? '' : ', water = 0.'};
${kind === 'paved' ? PAVED : CUT(kind === 'court') + (kind === 'laid' ? BOARDS : '') + `
  ao *= ${kind === 'court' ? 'land.r' : 'mix(land.r, 1., smoothstep(.1, .5, p.y))'};`}
  vec3 cn; float edge; vec4 cheese = vWN.y > .4 ? cheeseAt(${kind === 'court' ? 'vLP.xz' : 'p.xz'}, cn, edge) : vec4(0.); if (vWN.y > .4) alb *= 1. - .5 * edge * (1. - cheese.a); alb = mix(alb, cheese.rgb, cheese.a); seam *= 1. - cheese.a; spill *= 1. - cheese.a;
  if (cheese.a > 0.) { n = normalize(mix(n, cn + vec3(n.x, 0., n.z) * .22, cheese.a)); sm = mix(sm, .84, cheese.a); me *= 1. - cheese.a; ao = mix(ao, 1., cheese.a); damp *= 1. - cheese.a; water *= 1. - cheese.a; }
  float moon_ = moonlight(); c = lightUp(alb, n, p, sm, me, ao, moon_ * lee, damp * uWet * (1. - me) * (1. - water));
  // Lanterns on wet stone, and the sky in standing water. Whatever keeps the moon off a pool also stands between it and the sky, so shadows show in it as dark reflections.
  if (damp * uWet > .02) c += streak(p, n, v, water) * ((.4 + .6 * ao) * uWet * damp); if (water > .01) c += puddle(p, v, reflect(-v, n), foot) * (pool * water * (.1 + .9 * ao) * (.3 + .7 * moon_) * (.62 + .9 * pow(1. - max(dot(n, v), 0.), 2.))) + (uSkyUp * .3 + uLamp * .1 * uLampK) * (pool * water * (1. - water) * 2.4);
  // Brass may glint, but only flames glow.
  if (me > .3) c /= 1. + .55 * max(0., max(c.r, max(c.g, c.b)) - .85);
  c += seamLight(seam, spill) * (1. - .8 * morning(p));`;

// kind: paved, laid or court. o: options for the material.
export function street(o = {}, kind = 'laid') {
  return material(`street ${kind}`, { pars: SPLAT + SEAM_GLSL + STONE + (kind === 'court' ? 'uniform float uTurn;\n' : ''), body: body(kind), uniforms: { ...SEAM, ...PAVING, uTurn: TURN } }, o);
}
