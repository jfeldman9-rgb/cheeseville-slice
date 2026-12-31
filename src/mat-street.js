// The ground: hand-laid stone, puddles that mirror lanterns, cheese that lands on it and gold that runs in its joints.
// It is the quiet part of the picture. Whoever fights on it has to stand out from it, so its stones differ by a breath, its joints are soft shade and not black lines, and all that
// is allowed to be clear are the big shapes: still water, the brass of the court, and the gold path.
// tools/bake-gate.mjs draws the three pictures it reads; ground.js loads them. The light itself is in light.js.
//   paved   the open street. Every stone of the district is in one picture seen from above, so nothing in it repeats
//   laid    what lies on top: kerbs, drains, the cellar's boards        court   the floor that turns, whose stones and cheese turn with it
import { PBR, SURFACE } from './pbr.js';
import { material } from './light.js';
import { MOST } from './glow.js';
import { LAMP_Y } from './config.js';

const num = v => ({ value: v });
// Gold light that runs along dark seams toward whichever way out of the court is open.
//   sFlow: running clock   sWay: 0 Main Street, 1 the cellar   sGlow: strength   sBlaze: the whole court lights up   sMap: 1 on the planning map
export const SEAM = { sFlow: num(0), sWay: num(0), sGlow: num(0), sBlaze: num(0), sMap: num(0) };
// tPlan: how far each spot is from the edge of its stone, and which stone it is. tShade: sky, dirt, water. tFace: the hewn face of a stone. tLamps: for every metre of the town, where the nearest lantern hangs.
export const PAVING = { tPlan: num(null), uPackedStreet: num(0), tShade: num(null), tFace: num(null), tLamps: num(null) };
export const TURN = num(0);
// What the great moments do to the ground. fx.js moves these; at rest they are 0 and cost one test each.
//   sForge   how hot the gap round the court is, how hard its cogs grind, how far a wave of gold has run through the joints, and how bright that wave is
//   sBoom    where a bark came from (x, z), how far its front has got, how bright it is          sBoomTo   which way it went
export const SHOW = { sForge: { value: [0, 0, 0, 0] }, sBoom: { value: [0, 0, 0, 0] }, sBoomTo: { value: [0, -1] } };
export const GAP_R = 6.43;           // the gap between the court and its kerb

// Cheese on the cobbles. The map holds a soft height (r) and how much of it is mozzarella (g); where it is high enough, there is a splat.
// Returns its colour and how much of it covers the spot. n: its own surface, fat and round at the rim, uneven on top. edge: the grease and shade round it. thin: 1 at the rim, 0 where it lies thick.
const SPLAT = `
uniform sampler2D tSplat; uniform float uLick;
vec4 cheeseAt(vec2 p, vec3 under, out vec3 n, out float edge, out float thin) {
  vec2 uv = (p - uBox.xy) * uBox.zw, h = texture2D(tSplat, uv).rg; float line = .47 + uLick * .6; n = vec3(0., 1., 0.); thin = 0.; edge = smoothstep(line - .22, line, h.r);
  if (h.r < line - .06) return vec4(0.);
  vec2 e = vec2(.042) * uBox.zw; float up = clamp((h.r - line) / .3, 0., 1.);
  vec2 fall = vec2(texture2D(tSplat, uv - vec2(e.x, 0.)).r - texture2D(tSplat, uv + vec2(e.x, 0.)).r, texture2D(tSplat, uv - vec2(0., e.y)).r - texture2D(tSplat, uv + vec2(0., e.y)).r);
  // The rim curls down like the edge of a drop. Further in it sags into the joints below it, and lumps and slow folds catch the light.
  float a = textureLod(tGrain, p * .43, 0.).r, b = textureLod(tGrain, p.yx * .43 + .31, 0.).r, soft = textureLod(tGrain, p * .16 + .7, 0.).r; vec2 lump = vec2(a, b) - .5;
  vec2 cell = floor(p * 5.2), q = fract(p * 5.2) - .5; float own = fract(sin(dot(cell, vec2(12.99, 78.23))) * 4375.85), R = .1 + .2 * fract(own * 7.7), hole = step(.62, own) * smoothstep(.45, .8, up); q -= (vec2(fract(own * 31.7), fract(own * 57.3)) - .5) * .36; float l = length(q), in_ = hole * (1. - smoothstep(R * .72, R, l));
  thin = 1. - smoothstep(.05, .75, up); n = normalize(vec3(fall * (9.5 * (1. - up) * (1. - up) + 1.4) + lump * 1.5 * (.35 + .65 * up) + under.xz * mix(.6, .16, up) - q / max(R, .05) * in_ * .75, 1.).xzy);
  vec3 c = mix(vec3(.32, .18, .024), vec3(.64, .445, .07), smoothstep(0., .6, up)) * (.84 + .32 * soft), m = mix(vec3(.3, .25, .19), vec3(.54, .49, .41), smoothstep(0., .6, up)) * (.88 + .22 * soft); float mozz = smoothstep(.3, .7, h.g / max(h.r, .01));
  return vec4(mix(c, m, mozz) * (1. - .42 * in_ * (1. - .5 * mozz)), smoothstep(line - .025, line + .025, h.r));
}
`;
// Melted cheese is wet: a clear skin that mirrors the moon, the sky and every lantern near by, over soft fat that lets light in and gives it back where it is thin.
const GLOSS = `
vec3 gloss(vec3 c, vec3 alb, vec3 n, vec3 v, vec3 p, float key, float thin) {
  float nv = max(dot(n, v), 0.), rim = pow(1. - nv, 3.), nh = max(dot(n, normalize(uMoonDir + v)), 0.); key = .25 + .75 * key;
  vec3 wet = uShine * key * (smoothstep(.956, .976, nh) * .3 + pow(nh, 420.) * 1.2 + pow(nh, 30.) * .06) + streak(p, n, v, .82) * .8 + mirror(reflect(-v, n), .06, uLampK) * (.04 + .6 * rim);
  return c * (1. + .3 * thin) + alb * alb * (uShine * .12 * key + uLamp * .1) * thin + wet;
}
`;
const SEAM_GLSL = `
uniform float sFlow, sWay, sGlow, sBlaze, sMap, uTurn; uniform vec4 sForge, sBoom; uniform vec2 sBoomTo;
// Returns how far off the path a point is, how far along it, and how lit that stretch is.
vec3 pathMain(vec2 p) { return vec3(p.x, p.y + 6., smoothstep(-13., -7., p.y) * (1. - smoothstep(11., 14., p.y))); }
vec3 pathCellar(vec2 p) {
  if (p.y < -6.) return vec3(p.x, p.y + 6., smoothstep(-13., -7., p.y));
  if (p.x > 6.) return vec3(p.y, 9.42 + p.x - 6., 1. - smoothstep(14., 16.8, p.x));
  vec2 d = vec2(6. - p.x, p.y + 6.); return vec3(length(d) - 6., atan(d.y, d.x + .0001) * 6., 1.);
}
float stream(vec3 s, float wide) {
  float side = exp(-s.x * s.x / wide), run = fract((s.y + abs(s.x) * .85 - sFlow) / 4.2);
  return side * s.z * (mix(.12, .3, sMap) + mix(1.15, 1.5, sMap) * pow(run, 2.4) * (1. - smoothstep(.93, 1., run)));          // between two pulses the path is only a hint, except on the planning map
}
// core: 1 at the bottom of a joint. spill: how much of the light above it lands here, on the rims of the stones.
vec3 seamLight(float core, float spill) {
  vec2 p = vWP.xz; float r = length(p), wide = mix(3.4, 1.5, sMap);
  float f = mix(stream(pathMain(p), wide), stream(pathCellar(p), wide), sWay);
  float ring = sBlaze * (1. - smoothstep(6.3, 6.9, r)) * (.7 + .5 * sin(r * 3.2 - sFlow * 5.)), k = f * sGlow * mix(1.05, 1., sMap) + ring * 1.1;
  // Each time the court locks, a wave of gold runs outward through the joints.
  if (sForge.w > .003) { float d = r - sForge.z; k += sForge.w * (exp(-d * d * 1.7) * 2.6 + step(d, 0.) * exp(d * .75) * .8); }
  return (mix(vec3(1., .5, .085), vec3(1.25, .74, .2), core * min(1., k * .7)) * max(core, sMap * .85) + vec3(.62, .29, .06) * (spill * mix(.55, .8, sMap) + mix(.015, .05, sMap))) * k;
}
`;
const FORGE = `
// Light on a stone from something hot that lies low on the street. It rakes across: every rim that faces it flares, and the joint behind stays dark. x: soft light, y: the gleam.
vec2 rake(vec3 n, vec3 v, vec2 to, float high, float sm) { vec3 l = normalize(vec3(to.x, high, to.y)); return vec2(max(0., dot(n, l)), pow(max(0., dot(n, normalize(l + v))), 36.) * (.12 + sm)); }
// While the town turns, the gap round the court is a ring of molten gold, and so are the pits of its four cogs. The teeth of the ring gear stand dark against it,
// and what comes out between them sweeps over the street in bars that go round with the court.
vec3 forge(vec3 alb, vec3 n, vec3 v, vec3 p, float seam, float sm, float gap) {
  float r = length(p.xz), off = r - ${GAP_R.toFixed(2)}; vec2 out_ = p.xz / max(r, .01), corner = 5.388 * sign(p.xz), to = corner - p.xz; float turn = (atan(p.x, p.z) - uTurn) * .15915494, pit = length(to), heat = sForge.x;
  float teeth = .5 + .5 * sin(turn * 226.195), big = smoothstep(.4, .64, textureLod(tGrain, vec2(turn * 5., .37), 0.).r), bars = mix(teeth, big, smoothstep(.1, 1.3, off)), near = off > 0. ? exp(-off * .85) : exp(off * 1.05);
  vec2 a = rake(n, v, -out_ * sign(off), .2, sm) * near * (.16 + 1.1 * bars), b = rake(n, v, to / max(pit, .01), .3, sm) * exp(-max(pit - 1.3, 0.) * 1.25) * (.6 + .4 * sForge.y);
  // Fire on blue stone would only turn it grey, so the stone counts by its lightness here. And however hot it gets, gold stays gold: it bends off before the tone curve bleaches it.
  vec3 gold = mix(vec3(1., .24, .016), vec3(1., .47, .07), near), c = (mix(vec3(lum(alb)), alb, .3) + .02) * gold * ((a.x + b.x) * 5.6 * heat) + gold * (a.y + b.y) * .75 * heat; c /= 1. + max(0., c.r - .45);
  // The metal itself: brightest in the middle of the gap, and it runs.
  float flow = textureLod(tGrain, vec2(turn * 9., r * .5 - sFlow * .11), 0.).r, lava = seam * max(gap * smoothstep(6.0, 6.24, r), (1. - smoothstep(1.2, 1.42, pit)) * .75); return c + (vec3(2.9, .8, .045) * lava * (.25 + 1.35 * flow) + vec3(.9, .3, .02) * seam * near * .5 * (1. - lava)) * heat;
}
// The front of a bark lights the stones it passes over, from ahead of it and from behind.
vec3 boom(vec3 alb, vec3 n, vec3 v, vec3 p, float sm) {
  vec2 q = p.xz - sBoom.xy; float r = length(q), d = r - sBoom.z; vec2 to = q / max(r, .01); if (d > 2.2 || dot(to, sBoomTo) < .5) return vec3(0.);
  float k = (exp(-d * d * 2.4) + step(d, 0.) * exp(d * .7) * .3) * smoothstep(.55, .76, dot(to, sBoomTo)) * sBoom.w; vec2 a = rake(n, v, d < 0. ? to : -to, .34, sm); return vec3(.2, .88, 1.) * k * ((mix(vec3(lum(alb)), alb, .5) + .03) * a.x * 21. + a.y * 1.9);
}
`;
const STONE = `
uniform float uPackedStreet; uniform sampler2D tPlan, tShade, tFace; uniform highp sampler2D tLamps; const float LAMP_Y = ${LAMP_Y.toFixed(2)}, MOST = ${MOST.toFixed(2)};
// Each stone cuts its own piece out of the picture of hewn stone and turns it its own way, so no two look alike. xy: which way it leans there, z: height, -.5 to .5.
// It is read a step softer than it could be: the broad dents stay, the scratches go, because those are what crawls behind a fight.
vec3 faceOf(vec2 p, float own, float foot) {
  float q = fract(own * 5.37) * 4., side = step(2., q), way = step(1., mod(q, 2.)) * 2. - 1., k = 1. / 2.4; vec2 a = mix(p, p.yx, side) * way + vec2(own * 3.1, own * 7.7) * 2.4;
  vec3 f = textureLod(tFace, a * k, max(0., log2(foot * k * 512.) + 1.15)).xyz; vec2 l = (f.xy * 2. - 1.) * way; return vec3(mix(l, l.yx, side), f.z - .5);
}
// Three quiet stones: slate, a violet grey and a worn one, all within a step of each other, so that from where the camera stands they make one floor. Warm colours are left to the lanterns.
vec3 quarry(float tone, float own) { return mix(mix(vec3(.13, .118, .19), vec3(.166, .149, .236), min(1., tone * 2.)), vec3(.212, .191, .29), max(0., tone * 2. - 1.)) * mix(vec3(1.05, .985, .97), vec3(.95, 1.01, 1.04), fract(own * 9.13)); }
// Preserve the street's surveyed joints. Only the crown of the cobble
// texture contributes a second grain, so it cannot lay another grid over them.
void mineral(vec2 p, float own, float k, inout vec3 alb, inout vec2 lean, inout float sm, inout float ao) {
  if (uPbr < .5) return;
  // A different cut on each stone. Keep the tiled wall at a much larger
  // scale than the pavement so its courses cannot run through the court.
  Surface s = sampleSurface(p * .071 + own * vec2(1.63, 3.51), COBBLE);
  k *= smoothstep(.86, .995, s.occlusion);
  alb *= mix(vec3(1.), clamp(s.dye / vec3(.44, .45, .54), .68, 1.39), k * .61);
  lean += s.tilt * k * .33;
  sm = mix(sm, s.smoothness, .56 * k);
  ao *= mix(1., s.occlusion, .8 * k);
}
const vec3 JOINT = vec3(.092, .086, .146);          // what lies between them: the same stone, wetter and in shade
// A lantern in wet stone, found the way a mirror does it: follow the line of sight down to the ground and up again to where the flames hang, and see how far it passes from
// the nearest one. Still water shows the flame itself, drawn out a little toward you; every damp stone leans its own way, so there it breaks up into a long trail of glints.
vec3 streak(vec3 p, vec3 n, vec3 v, float water) {
  vec3 r = reflect(-v, n); vec2 q = p.xz + r.xz / max(r.y, .15) * (LAMP_Y - p.y), at = texelFetch(tLamps, ivec2(clamp(q - uBox.xy, vec2(0.), 1. / uBox.zw - 1.)), 0).xy, d = q - at, t = normalize(v.xz + .0001);
  float a = d.x * t.y - d.y * t.x, b = dot(d, t), lit = clamp(texture2D(tGlow, (at - uBox.xy) * uBox.zw).b * MOST - .32, 0., 1.) * (1. - .85 * morning(p)) * uLampK; a *= a; b *= b;
  float still = exp(-a / .014 - b / .24) * 1.35 + exp(-a / .12 - b / 1.1) * .1, broken = exp(-a / .14 - b / 2.4) * .26 + exp(-a / .7 - b / 5.) * .05;
  float k = lit * mix(broken, still, water); return mix(vec3(.66, .57, .5), uLamp * vec3(1., .86, .7), smoothstep(0., .6, k)) * k;       // faint glints are pale: a little orange on blue stone is brown
}
// What standing water shows: a black sky, moonlit clouds and a star here and there between them. The clouds hang 9 m up, so they slide past as you walk.
vec3 puddle(vec3 p, vec3 v, vec3 r, float foot) {
  vec2 q = p.xz + r.xz / max(r.y, .25) * 9.; float c = smoothstep(.3, .68, texture2D(tGrain, q * .041 + uTime * .0014).a * .7 + texture2D(tGrain, q * .13 - uTime * .0019).r * .3);
  vec2 s = (p.xz - v.xz / max(v.y, .25) * 9.) * 1.15, cell = floor(s), h = fract(sin(vec2(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)))) * 4375.85); s = fract(s) - .2 - h * .6;
  float star = step(.45, fract(h.x * 7.3 + h.y)) * exp(-dot(s, s) / (.0007 + foot * foot * 1.5)) * (.4 + .6 * h.x) * (.7 + .3 * sin(uTime * (1. + h.y * 2.) + h.x * 40.)) * (1. - c) * (1. - morning(p));
  vec2 at = vec2(atan(r.x, -r.z) * .15915494 + .5, asin(clamp(r.y, -1., 1.)) * .31830989 + .5); vec3 m = textureLod(tMirror, at, 2.).rgb;
  float light = smoothstep(.75, 1.05, uSkyUp.r / max(uSkyUp.b, .001));                 // at dusk and dawn the sky is rosy and bright, and so is the water
  return uSkyUp * mix(vec3(.6, .82, 1.12), vec3(1.), light) * mix(mix(.06, .24, light), mix(.5, .7, light), c * c) + uShine * (m.b * m.b * .1 * (.3 + c) + star * .5 * (1. - light)) + uLamp * m.g * m.g * .12 * uLampK;
}
// Slow, soft ripples: they bend what the water shows without breaking it up.
vec2 ripple(vec2 p) { return (vec2(texture2D(tGrain, p * .21 + uTime * vec2(.009, .006)).r, texture2D(tGrain, p.yx * .19 - uTime * vec2(.007, .01)).r) - .5) * .07; }
`;
// ---------- the open street ----------
const PAVED = `
  // The pictures end 26 m north of the court. The road runs on into the dark, so out there it goes back and forth over its last stretch, and stays dry. The town dries too as the camera climbs to the planning map, where a puddle would be a blot.
  vec2 px = dFdx(p.xz), py = dFdy(p.xz), here = vec2(p.x, max(p.z, -25.8) + 6.6 - abs(mod(max(0., -25.8 - p.z), 13.2) - 6.6)), uv = (here - uBox.xy) * uBox.zw; float foot = max(length(px), length(py)), calm = 1. / (1. + foot * foot * 900.);
  // KTX puts the wetness in independent alpha blocks. Red spends its
  // full range on the bevel. The PNG fallback uses the original scale.
  #define EDGE(q) (texture2D(tPlan, q).r * mix(.25, .125, uPackedStreet) - .03)
  // The joints are 3 cm deep, so what lies in them shifts against the stones as you move.
  vec4 shade = texture2D(tShade, uv); vec3 land = vec3(shade.rg, mix(shade.b, shade.a, uPackedStreet)); land.b *= smoothstep(-31., -25.8, p.z) * (1. - smoothstep(36., 70., cameraPosition.y)); float d = EDGE(uv), t = clamp(d / .058, 0., 1.); vec2 at = here - v.xz / max(v.y, .35) * .032 * (1. - t) * (1. - t); uv = (at - uBox.xy) * uBox.zw;
  // Four centred taps reconstruct the bevel and both slopes. Averaging
  // across the block boundary softens steps without washing out the grout.
  vec2 e = vec2(.016, .021) * uBox.zw;
  vec4 cuts = vec4(EDGE(uv - e), EDGE(uv + vec2(e.x, -e.y)), EDGE(uv + vec2(-e.x, e.y)), EDGE(uv + e));
  d = dot(cuts, vec4(.25)) - .0035;
  vec2 down = vec2(dot(cuts, vec4(1., -1., 1., -1.)), dot(cuts, vec4(1., 1., -1., -1.))) / vec2(.064, .084);
  ivec2 planSize = textureSize(tPlan, 0);
  // Read the ID just inside its stone, away from the neighbouring seed.
  vec2 insideUV = uv - down * uBox.zw * .04 * uPackedStreet;
  vec4 code = texelFetch(tPlan, clamp(ivec2(insideUV * vec2(planSize)), ivec2(0), planSize - 1), 0);
  float id = mix(floor(code.g * 255. + .5), floor(code.a * (255. / 8.)) * 8. + 4., uPackedStreet);
  float tone = floor(id / 16.) / 15., own = fract(id * .618034);
  vec3 f = faceOf(at, own, foot); vec4 slow = texture2D(tGrain, at * .047), g = texture2D(tGrain, at * .37);
  d += (f.z * .02 + (g.g - .5) * .004) * (1. - smoothstep(.015, .09, d));                                                  // chipped rims
  t = clamp(d / .058, 0., 1.); float rise = 1. - (1. - t) * (1. - t), stone = smoothstep(-.5 * foot - .003, .5 * foot + .003, d), high = stone * (.22 + .78 * rise) * (.6 + .4 * fract(own * 3.71)) + f.z * .05;
  // Each stone throws a small shadow into the joint behind it.
  lee = 1. - .3 * clamp((EDGE(uv + uMoonDir.xz / uMoonDir.y * .075 * uBox.zw) - d) / .045 - .15, 0., 1.) * (1. - .7 * t);
  // Worn round at the rim, a little domed, and no two lie level: each stone catches a lantern its own way.
  vec2 lean = (down * (.6 * (1. - t) + .08) + f.xy * .24 + (vec2(own, fract(own * 5.3)) - .5) * .1) * stone + (g.rg - .5) * .16 * (1. - stone);
  alb = quarry(tone, own) * (.72 + .26 * f.z + .56 * slow.r) * (1. + .1 * smoothstep(0., .022, d) * (1. - smoothstep(.03, .085, d)));      // light and dark drift over many stones, not from one to the next
  alb = mix(JOINT * (.8 + .4 * g.r), alb, stone); ao = land.r * mix(.74, 1., smoothstep(-.03, .05, d)) * (.95 + .1 * min(f.z + .2, .4)); sm = .3 + .06 * f.z + .1 * slow.r;
  mineral(at, own, stone, alb, lean, sm, ao);
  // Dirt settles low first: in the joints, then over the rims, then over the stone. Moss where it stays damp.
  float soil = smoothstep(-.04, .3, land.g * 1.1 - high * .72 + (g.r - .5) * .34); alb = mix(alb, mix(vec3(.088, .07, .098), vec3(.05, .075, .078), smoothstep(.62, .84, slow.a * .7 + g.r * .3)) * (.86 + .28 * g.g), soil * .55); sm *= 1. - .4 * soil; lean = mix(lean, (g.rg - .5) * .24 + lean * .5, soil * .8);
  // Water stands at one height, so it fills the joints, then drowns the low stones and leaves the high ones dry.
  // The stones it lies on are nearly level, so a puddle is one sheet with one clear shore, not a hundred little islands. Round it, and in broad patches everywhere, the street is damp and shines softly.
  float deep = land.b - mix(.47, high, .24); pool = smoothstep(.3, .62, land.b); float water = smoothstep(.0, .035, deep), wet = max(smoothstep(-.3, .0, deep) * step(.02, land.b), .72 * smoothstep(.34, .72, slow.a)); damp = max(wet * mix(.55, 1., stone), water);
  alb *= mix(1., .7, wet * (1. - soil * .4)); sm = mix(sm, .5 + .06 * f.z, wet); vec3 bed = mix(alb * .34, vec3(.009, .017, .042), smoothstep(0., .22, deep)); alb = mix(alb, bed, water);
  n = normalize(vec3(lean.x * calm, 1., lean.y * calm)); if (water > 0.) { vec2 w = ripple(at); n = normalize(mix(n, vec3(w.x, 1., w.y), water)); sm = mix(sm, .12, water); ao = mix(ao, max(ao, land.r), water); }
  seam = (1. - smoothstep(-.006, .03, d)) * (1. - .3 * water); spill = exp(-max(d, 0.) * 20.) * (.4 + max(0., dot(n.xz, down)));`;
// ---------- the court and what lies on the street ----------
// Its stones are real shapes with bevelled rims (court.js), and vLook.x is each stone's own number.
const CUT = court => `
  vec2 lp = ${court ? 'vLP.xz' : 'p.xz'}, px = dFdx(lp), py = dFdy(lp), at = lp; float own = vLook.x, foot = max(length(px), length(py)), calm = 1. / (1. + foot * foot * 900.); vec4 g = texture2D(tGrain, lp * .37), slow = texture2D(tGrain, lp * .047); vec3 land = texture2D(tShade, (p.xz - uBox.xy) * uBox.zw).rgb; vec2 lean = vec2(0.); float low = 1. - vLook.w;
  ${court ? 'seam = 1. - smoothstep(.02, .042, vLP.y); spill = (1. - smoothstep(.02, .075, vLP.y)) * .9;' : 'seam = 1. - smoothstep(.02, .055, lum(alb)); spill = 0.;'}
  if (me > .5) {                              // brass: drawn along its length, dark and green where nobody can polish it
    vec2 q = ${court ? 'vec2(atan(lp.x, lp.y) * max(length(lp), .3) * .5, length(lp) * 9.)' : 'lp * vec2(1.1, 7.)'}; float brush = texture2D(tGrain, q).b - .5, rub = smoothstep(.2, .62, g.r * .62 + slow.r * .5 - low * 1.1); lean = vec2(brush * .1 + (g.r - .5) * .22, (g.g - .5) * .1);
    alb = mix(alb, vec3(lum(alb)) * vec3(1.6, .98, .32), .74) * mix(vec3(.42, .42, .4), vec3(.86), rub) * (1. + .35 * smoothstep(.05, .5, low) * (1. - smoothstep(.55, .8, low))) * (1. + .08 * brush); sm = mix(.4, sm - .06, rub) - .05 * brush; me *= mix(.6, 1., rub); ao *= 1. - .5 * low;
  } else if (seam < .5 && alb.r < alb.b) {     // stone
    vec3 f = faceOf(lp, own, foot); lean = f.xy * .2 + (vec2(own, fract(own * 5.3)) - .5) * .08; alb = mix(vec3(.168, .151, .238), alb, .3) * (.74 + .22 * f.z + .5 * slow.r) * mix(vec3(1.04, .985, .97), vec3(.96, 1.01, 1.03), fract(own * 9.13)) * (1. + .1 * smoothstep(.02, .3, low) * (1. - smoothstep(.35, .75, low)));
    sm = .3 + .06 * f.z; mineral(lp, own, 1. - low, alb, lean, sm, ao);
    ao *= 1. - .26 * low; float soil = smoothstep(.05, .5, low * .8 + ${court ? '0.' : 'land.g * .75'} + (g.r - .5) * .5 - f.z * .5) * ${court ? '.45' : '.8'}; alb = mix(alb, JOINT, soil * .7); damp = smoothstep(.36, .76, slow.a * .8 + slow.r * .3) * (1. - soil); sm = mix(sm, .54, damp); alb *= 1. - .24 * damp;
  }${court ? ' else if (me < .5 && lum(alb) < .06) alb = mix(alb, JOINT * (.8 + .4 * g.r), .8);' : ''}
  // The rims of the stones are modelled round, and lit as steeply as that they would draw a bright and a dark line round each of them. So stone is lit as if it were flatter.
  n = me > .5 || vWN.y < .35 ? vWN : normalize(mix(vWN, vec3(0., 1., 0.), .55)); ${court ? 'if (vWN.y > .35) { float c0 = cos(uTurn), s0 = sin(uTurn); lean = vec2(lean.x * c0 + lean.y * s0, -lean.x * s0 + lean.y * c0); } else lean *= .3;' : ''} n = normalize(n + vec3(lean.x, 0., lean.y) * calm);`;
// The cellar's floor: broad boards that run away from the court, nailed at their ends, and the gaps between them lead the gold.
const BOARDS = `
  if (vLook.x > .99 && me < .5 && alb.r > alb.b) {
    float w = (p.z + 2.9) / .386, row = floor(w), y = fract(w) - .5, long_ = 2.7, x = (p.x + fract(sin(row * 12.99) * 437.5) * long_) / long_, i = floor(x), u = (fract(x) - .5) * long_; own = fract(sin(row * 78.2 + i * 37.7) * 4375.85);
    float e = min(.193 - abs(y) * .386, long_ * .5 - abs(u)), gapAA = foot * .6 + .002, wood = smoothstep(.007 - gapAA, .007 + gapAA, e); vec4 a = texture2D(tGrain, vec2(p.x * .11 + own * 7., w * .62 + own * 3.)), b = texture2D(tGrain, vec2(p.x * .4 + own * 5., w * 2.3)); float grain_ = a.b * .65 + b.b * .35;
    float nail = 1. - smoothstep(.014, .014 + foot + .004, length(vec2(long_ * .5 - .07 - abs(u), abs(y * .386) - .11))), worn = 1. - smoothstep(.6, 2.6, abs(p.z));
    alb = mix(vec3(.105, .05, .03), vec3(.25, .13, .07), grain_) * (.66 + .62 * own) * (.86 + .3 * worn) * (1. + .5 * smoothstep(.008, .02, e) * (1. - smoothstep(.02, .045, e))); alb = mix(vec3(.012, .008, .01), alb, wood); alb = mix(alb, vec3(.05, .045, .055), nail); damp = smoothstep(.45, .75, slow.a) * wood; alb *= 1. - .35 * damp;
    sm = mix(.26 + .12 * grain_, .6, damp); me = nail * .7; ao = mix(.35, 1., smoothstep(0., .03, e)); n = normalize(vec3((b.g - .5) * .16, 1., (grain_ - .5) * .7 + sign(y) * 1.1 * (1. - smoothstep(.0, .03, e)))); seam = 1. - wood; spill = exp(-max(e, 0.) * 26.) * .6;
    if (uPbr > .5) {
      Surface s = sampleSurface(p.xz * vec2(.31, .53) + own, TIMBER);
      float k = wood * (1. - nail);
      alb *= mix(vec3(1.), woodTint(s.dye), k * .82);
      n = normalize(n + vec3(s.tilt.x, 0., s.tilt.y) * k);
      sm = mix(sm, s.smoothness, k * (1. - damp)); ao *= mix(1., s.occlusion, k);
    }
  }`;
const body = kind => `
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), p = vWP, v = normalize(cameraPosition - p); float sm = vLook.z, me = vLook.y, ao = vLook.w, seam = 0., spill = 0., damp = 0., lee = 1., pool = 0.${kind === 'paved' ? '' : ', water = 0.'};
${kind === 'paved' ? PAVED : CUT(kind === 'court') + (kind === 'laid' ? BOARDS : '') + `
  ao *= ${kind === 'court' ? 'land.r' : 'mix(land.r, 1., smoothstep(.1, .5, p.y))'};`}
  vec3 cn; float edge, thin; vec4 cheese = vWN.y > .4 ? cheeseAt(${kind === 'court' ? 'vLP.xz' : 'p.xz'}, n, cn, edge, thin) : vec4(0.);${kind === 'court' ? '\n  { float c0 = cos(uTurn), s0 = sin(uTurn); cn.xz = vec2(cn.x * c0 + cn.z * s0, -cn.x * s0 + cn.z * c0); }' : ''}
  // Grease soaks into the stone round a splat: darker, and it shines.
  if (vWN.y > .4) { float oil = edge * (1. - cheese.a); alb *= 1. - .62 * oil; sm = mix(sm, .7, oil * .8); damp = max(damp, oil * .8); } alb = mix(alb, cheese.rgb, cheese.a); seam *= 1. - cheese.a; spill *= 1. - cheese.a;
  if (cheese.a > 0.) { n = normalize(mix(n, cn, cheese.a)); sm = mix(sm, .55, cheese.a); me *= 1. - cheese.a; ao = mix(ao, 1., cheese.a * .8); damp *= 1. - cheese.a; water *= 1. - cheese.a; }
  if (uPbr > .5 && cheese.a > 0.) {
    Surface s = sampleSurface(${kind === 'court' ? 'vLP.xz' : 'p.xz'} * .65, CHEESE);
    float k = cheese.a * (1. - thin);
    alb *= mix(vec3(1.), clamp(s.dye / vec3(.88, .55, .16), .47, 1.32), .65 * k);
    vec2 tilt = s.tilt;
    ${kind === 'court' ? 'tilt = mat2(cos(uTurn), -sin(uTurn), sin(uTurn), cos(uTurn)) * tilt;' : ''}
    n = normalize(n + vec3(tilt.x, 0., tilt.y) * k * .71);
    sm = mix(sm, s.smoothness, k * .6); ao *= mix(1., s.occlusion, .72 * k);
  }
  float moon_ = moonlight(); c = lightUp(alb, n, p, sm, me, ao, moon_ * lee, damp * uWet * (1. - me) * (1. - water));
  if (cheese.a > 0.) c = mix(c, gloss(c, alb, n, v, p, moon_, thin), cheese.a);
  // Lanterns on wet stone, and the sky in standing water. Whatever keeps the moon off a pool also stands between it and the sky, so shadows show in it as dark reflections.
  if (damp * uWet > .02) c += streak(p, n, v, water) * ((.4 + .6 * ao) * uWet * damp); if (water > .01) c += puddle(p, v, reflect(-v, n), foot) * (pool * water * (.4 + .6 * ao) * (.55 + .45 * moon_) * (.8 + .9 * pow(1. - max(dot(n, v), 0.), 2.))) + uSkyUp * (pool * water * (1. - water) * 1.5);
  // Damp stone holds a little of the sky, in broad soft patches. That is what makes a night street look wet from this high up, where a true reflection would hardly show.
  c += uSkyUp * (damp * (1. - water) * (1. - me) * .17 * (.35 + .65 * ao) * (.45 + .55 * moon_) * smoothstep(.3, .72, slow.r));
  // Brass may glint, but only flames glow.
  if (me > .3) c /= 1. + .9 * max(0., max(c.r, max(c.g, c.b)) - .5);
  c += seamLight(seam, spill) * (1. - .8 * morning(p)); if (sForge.x > .004) { vec3 hot = forge(alb, n, v, p, seam, sm, ${kind === 'court' ? '1.' : '0.'}); c = c * (1. - .72 * min(1., hot.r * 1.5)) * mix(vec3(1.), vec3(1., .9, .72), min(1., hot.r * 3.)) + hot; } if (sBoom.w > .004) c += boom(alb, n, v, p, sm);`;

// kind: paved, laid or court. o: options for the material.
export function street(o = {}, kind = 'laid') {
  return material(`street ${kind}`, { pars: SURFACE + SPLAT + SEAM_GLSL + STONE + GLOSS + FORGE, body: body(kind), uniforms: { ...SEAM, ...SHOW, ...PAVING, ...PBR, uTurn: TURN } }, o);
}
