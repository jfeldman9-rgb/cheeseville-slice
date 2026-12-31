// One light model for the whole game. The moon with its shadows, light from the sky and the ground, nineteen lanterns read
// from one small map (glow.js), highlights and reflections. mat-town.js, mat-street.js and mat-figure.js only say what a
// surface is made of; everything about how light meets it is in here.
//
// The night is cool and lanterns are accents in it: small pools, the colour of honey, that end well before the next one begins. A fight has to read in either light.
//
// Brightness, in linear light: moonlit stone 0.12 to 0.22, lantern-lit stone 0.25 to 0.45, windows 2 to 3, flames 4 to 6,
// effect cores 6 to 10. post.js makes everything above 1.3 glow. Materials never apply a tone curve themselves.
//
// Every shape can carry `look`, four bytes a corner: glow, metal, smoothness, openness. (0, 0, 0, 1) is plain, rough and unshaded.
import * as T from 'three';
import { LIGHTS } from './sky.js';
import { GlowMap, BOX, W, H, MOST, REACH } from './glow.js';
import { LAMP_Y } from './config.js';

const col = hex => ({ value: new T.Color(hex) }), num = v => ({ value: v });
export const glowMap = new GlowMap();
const glowTex = new T.DataTexture(glowMap.data, W, H, T.RGBAFormat); glowTex.magFilter = glowTex.minFilter = T.LinearFilter; glowTex.needsUpdate = true;
export const LIGHT = {
  tGlow: { value: glowTex }, uBox: { value: new T.Vector4(BOX.x0, BOX.z0, 1 / BOX.w, 1 / BOX.d) },
  uShade: col(0), uMoon: col(0), uCheese: col(0), uFig: col(0), uFigMoon: col(0),              // tonight
  uShade2: col(0), uMoon2: col(0), uCheese2: col(0), uFig2: col(0), uFigMoon2: col(0),         // the morning, which arrives from the north
  uLamp: col(0), uWindow: col(0), uLampK: num(0), uRimK: num(0), uFront: num(-99), uDay: num(0), uTime: num(0),
  uImpact: { value: new T.Vector4(0, 0, 0, 0) }, uImpactColor: col(0),                         // strongest recent contact, in world space
  tSplat: { value: null }, uLick: num(0),
  uStage: { value: new T.Vector3() },                                                         // the bright spot round Bella: x, z, how much brighter than the rest of the town
  uMoonDir: { value: new T.Vector3(0.4, 0.85, 0.2) }, uShine: col(0), uSkyUp: col(0),           // where the moon stands, the colour of its highlights, and of the sky in a mirror
  tGrain: { value: null }, tStone: { value: null }, tOpen: { value: null }, tMirror: { value: null },
  uWet: num(1),                                                                                // long lantern streaks: the quality steps turn them down
  uHaze: col(0), uMist: col(0), uThick: num(0),                                                 // the air: what far things fade into, what lies low by moonlight, and how much of it. backdrop.js sets them
};
for (const [a, k] of [['uShade2', 'shade'], ['uMoon2', 'moon'], ['uCheese2', 'cheese'], ['uFig2', 'fig'], ['uFigMoon2', 'figMoon']]) LIGHT[a].value.setRGB(...LIGHTS.dawn[k]);
// The guard troupe supplies its lamp positions as it poses the paws, before
// props.js asks for the next light map. The little pools use the same cells
// as the street lanterns and leave the caller's combat light list alone.
const wicks = [], sources = [];
let burning = 0;
export function beginLanterns() { burning = 0; }
export function carryLantern(p, size) {
  if (size < 0.1 || p.y > 2.4) return;
  const light = wicks[burning++] ||= {};
  const high = Math.min(1, Math.max(0, p.y / 2.4));
  light.x = p.x; light.z = p.z;
  light.r = size * (1.23 + 0.44 * high);
  light.k = Math.min(1, size) * 0.54 * (1 - high * high);
}
export function refreshGlow(levels, moving) {
  sources.length = 0;
  for (const flash of moving) sources.push(flash);
  if (LIGHT.uStage.value.z > 0) for (let i = 0; i < burning; i++) sources.push(wicks[i]);
  glowMap.fill(levels, sources);
  glowTex.needsUpdate = true;
}

// ---------- shader core ----------
const VERTEX = (pars, tint) => `
attribute vec4 look; varying vec3 vWP, vWN, vLP; varying vec4 vLook;
${pars}
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
  #include <uv_vertex>
  #include <color_vertex>
  ${tint}
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  vec4 at4 = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    at4 = instanceMatrix * at4;
  #endif
  vWP = (modelMatrix * at4).xyz; vWN = (vec4(transformedNormal, 0.) * viewMatrix).xyz; vLP = position; vLook = look;
  #include <shadowmap_vertex>
  #include <fog_vertex>
}`;
const COMMON = `
uniform vec3 diffuse; uniform float opacity, roughness, metalness;
varying vec3 vWP, vWN, vLP; varying vec4 vLook;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <color_pars_fragment>
#include <fog_pars_fragment>
uniform sampler2D tGlow, tGrain, tStone, tOpen, tMirror; uniform vec4 uBox; uniform float uLampK, uRimK, uFront, uDay, uTime, uWet; uniform vec3 uStage;
uniform vec4 uImpact; uniform vec3 uImpactColor;
uniform vec3 uShade, uMoon, uCheese, uFig, uFigMoon, uShade2, uMoon2, uCheese2, uFig2, uFigMoon2, uLamp, uWindow, uMoonDir, uShine, uSkyUp, uHaze, uMist; uniform float uThick;
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
// Morning comes over the mountains: rooftops first, then down the street from the gate, while the whole town slowly pales.
float morning(vec3 p) { return max(uDay, 1. - smoothstep(uFront - 11., uFront + 2., p.z - p.y * 1.7 + sin(p.x * .5 + 1.) * 1.4)); }
// The fight stands in a pool of moonlight that goes where Bella goes. It is full close to her, still strong at six metres and gone by twelve, and the town
// beyond it is darker than the hour alone would make it, so the picture has a bright middle and quiet edges.
float airPool(vec2 p) { return 1. - smoothstep(4., 11.8, distance(p, uStage.xy)); }
float stage(vec2 p) { return mix(1. - .5 * uStage.z, 1. + uStage.z, airPool(p)); }
float cloud(vec2 p) { vec2 q = p * .13 + vec2(uTime * .031, uTime * .017); return smoothstep(-1., .7, sin(q.x + 1.7 * sin(q.y * 1.3)) + sin(q.y * 1.7 + 1.3 * sin(q.x * .9 + 2.))); }

// Two shadow maps: [0] the still town, [1] everyone who moves, sharper and only around the fight. See shadows.js.
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1
  uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS]; varying vec4 vDirectionalShadowCoord[NUM_DIR_LIGHT_SHADOWS];
  struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; }; uniform DirectionalLightShadow directionalLightShadows[NUM_DIR_LIGHT_SHADOWS];
  // Four reads, each already blended by the chip, set out like the corners of a turned square.
  float tent(sampler2DShadow map, vec4 at, DirectionalLightShadow s) {
    vec3 p = at.xyz / at.w; p.z += s.shadowBias; vec2 q = abs(p.xy - .5); if (max(q.x, q.y) > .495 || p.z > 1.) return 1.;
    vec2 e = s.shadowRadius / s.shadowMapSize;
    return .25 * (texture(map, p + vec3(vec2(-.8, -.35) * e, 0.)) + texture(map, p + vec3(vec2(.35, -.8) * e, 0.)) + texture(map, p + vec3(vec2(.8, .35) * e, 0.)) + texture(map, p + vec3(vec2(-.35, .8) * e, 0.)));
  }
  float townShadow() { return tent(directionalShadowMap[0], vDirectionalShadowCoord[0], directionalLightShadows[0]); }
  float castShadow() { return tent(directionalShadowMap[1], vDirectionalShadowCoord[1], directionalLightShadows[1]); }
#else
  float townShadow() { return 1.; }
  float castShadow() { return 1.; }
#endif
float moonlight() { return min(townShadow(), castShadow()); }

// Lantern light at a spot. xyz: the way to the flame. w: how strong. It falls off fast, so that each lantern is an island of gold with moonlight between them. The map knows the direction on the ground and the strength,
// and the strength says how far off the flame is, so the height of the flame does the rest.
float airLamp = 0., airCloud = .5;            // how strongly lanterns light the spot last asked about, and how clear the moon is there. airOver() uses both, so the mist costs no read of its own
vec4 lantern(vec3 p, vec3 n, out float sky) {
  vec4 g = texture2D(tGlow, (p.xz + n.xz * .5 - uBox.xy) * uBox.zw); vec2 d = g.rg * 2. - 1.0039; float k = g.b * ${MOST.toFixed(2)}, l = length(d); sky = g.a;
  float off = ${REACH.toFixed(2)} * sqrt(max(0., 1. - sqrt(min(k * .8, 1.)))) * min(1., 1.25 * l / max(k, .04));
  vec3 ray = vec3(d / max(l, .02) * off, max(-1.2, ${LAMP_Y.toFixed(2)} - p.y)).xzy;
  airLamp = pow(k, 2.3) * .82 * uLampK * (1. - smoothstep(3.2, 6.5, p.y));
  return vec4(ray * inversesqrt(max(.0001, dot(ray, ray))), airLamp);
}
// How open a spot is to the sky, baked from above at load. r: at street level, g: on top of whatever stands there.
float opening(vec3 p, vec3 n) {
  vec2 o = texture2D(tOpen, (p.xz + n.xz * .22 - uBox.xy) * uBox.zw).rg; float up = smoothstep(.5, .9, n.y);
  return mix(mix(o.r, 1., smoothstep(.1, 2.4, p.y) * .85), p.y > .3 ? o.g : o.r, up);
}
float shine(float nh, float lh, float rough) { float r = rough * rough, r2 = r * r, d = nh * nh * (r2 - 1.) + 1.0001; return min(r2 / (d * d * max(.1, lh * lh) * (r * 4. + 2.)), 60.); }
vec3 bend(vec3 f0, float nv, float smooth_) { return f0 + (max(vec3(smooth_), f0) - f0) * pow(1. - nv, 5.); }
// What a shiny thing sees: r the town and its sky, g lanterns and windows, b the glow round the moon. Rougher means blurrier.
vec3 mirror(vec3 r, float rough, float lampK) {
  vec2 uv = vec2(atan(r.x, -r.z) * .15915494 + .5, asin(clamp(r.y, -1., 1.)) * .31830989 + .5); vec3 m = textureLod(tMirror, uv, rough * 5.).rgb;
  return uSkyUp * m.r + uLamp * m.g * m.g * 2.6 * lampK + uShine * m.b * .6;
}
// The phone's HDR format has few steps in dark blue. A little noise in proportion to brightness hides them.
vec3 grainy(vec3 c) { float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; return c * (1. + n * vec3(.02, .02, .036)); }

// The air between you and a thing: colour in, colour out. Far things fade into the haze of the hour, the street sooner than the rooftops, and mist
// lies along the ground away from the fight, gold where a lantern stands in it. view.js moves the near and far limits, and switches it off over the planning map.
vec3 airOver(vec3 c, vec3 p) {
  #ifdef USE_FOG
    float far_ = clamp((vFogDepth - fogNear) / (fogFar - fogNear), 0., 1.), low = exp(-max(p.y, 0.) * .5), near_ = max(airPool(p.xz) * step(.001, uStage.z), step(500., fogNear));
    float bank = 1. - .6 * airCloud, veil = uThick * low * (1. - near_) * (.1 + .32 * bank), k = 1. - (1. - far_ * far_ * (3. - 2. * far_) * mix(.5, .92, low)) * (1. - veil);
    float glow_ = min(airLamp, 1.) * low; vec3 air = mix(uHaze, uMist, .35 + .4 * low * bank) * (1. - .4 * glow_) + uLamp * vec3(1., .78, .58) * .22 * glow_;
    return mix(c, air, k);
  #else
    return c;
  #endif
}

// Plain light stays under the 1.3 where post.js starts to glow. Only flames, windows, glints and effects glow: a street or a cat that does lays a haze over everyone near it.
vec3 below(vec3 c) { return c / (1. + .8 * max(0., max(c.r, max(c.g, c.b)) - .75)); }
// The glow map spreads warm light over the street. The closest few metres
// also catch a coloured, directional reflection from the point of contact.
// One shared light even on a crowded beat. w is inverse radius squared.
vec3 impactLight(vec3 p, vec3 n, vec3 v, vec3 alb, float sm) {
  if (uImpact.w == 0.) return vec3(0.);
  vec3 d = uImpact.xyz - p;
  float dist2 = dot(d, d), fall = 1. - dist2 * uImpact.w;
  if (fall <= 0.) return vec3(0.);
  d *= inversesqrt(.032 + dist2);
  float lit = max(0., dot(d, n) * .86 + .14);
  float shine_ = max(0., dot(d, reflect(-v, n)));
  shine_ *= shine_; shine_ *= shine_; shine_ *= shine_;
  vec3 diffuse_ = alb * (.83 / (1. + lum(alb))) + .215;
  return uImpactColor * (fall * fall / (1. + .48 * dist2)) * lit
    * (diffuse_ + (.17 + 1.2 * sm * sm) * shine_);
}
const float LAMP = 4.2;
// Light on anything that stands still. alb: its paint, as seen in full moonlight in Deep Night. sm: smoothness. me: metal. ao: how open it is.
// key: how much moon gets there. wet: 1 lets lanterns draw long streaks.
vec3 lightUp(vec3 alb, vec3 n, vec3 p, float sm, float me, float ao, float key, float wet) {
  vec3 v = normalize(cameraPosition - p), l = uMoonDir; float sky, k = morning(p); vec4 lamp = lantern(p, n, sky);
  float nv = max(dot(n, v), .02), rough = max(.12, 1. - sm), warm = smoothstep(.12, .5, alb.r - alb.b);         // cheese stays warm when the stones go blue
  sky = mix(sky, 1., k * .6); airCloud = cloud(p.xz); key *= mix(.42 + .58 * airCloud, 1., max(k, .7 * airPool(p.xz) * step(.001, uStage.z))) * sky; ao *= sky;      // clouds cross the moon, but hardly over the fight
  vec3 cheese = mix(uCheese, uCheese2, k), dim = mix(uShade, uShade2, k), moon = mix(uMoon, uMoon2, k), cool = vec3(lum(moon)) * vec3(.9, 1., 1.15);
  // Whole roofs are made of cheese. At night they keep their colour but step back a little, or they would be the brightest thing in the picture. In the morning they may shine.
  float roof = smoothstep(1.6, 3., p.y) * (1. - k); dim = mix(dim, mix(cheese * mix(.2, .26, k), dim, .2 * (1. - k)), warm); moon = mix(moon, mix(cheese * mix(mix(.6, .8, k), .48, roof), cool, .1 * (1. - k) + .14 * roof), warm);
  // Brown wood under a blue moon would go black. The eye knows it is wood, so it stays a little browner and lighter than it really would.
  float wood = smoothstep(.02, .1, alb.r - alb.b) * (1. - warm) * (1. - me) * (1. - k) * .75; dim = mix(dim, lum(dim) * vec3(2.4, 1.5, 1.), wood); moon = mix(moon, lum(moon) * vec3(2.05, 1.35, .92), wood);
  float nl = clamp((dot(n, l) + .25) / 1.1, 0., 1.), lit = lamp.w / (1. + .3 * lamp.w) * (1. - .8 * k), nk = max(dot(n, lamp.xyz) * .9 + .1, 0.);
  // A flame's light loses its colour as it fades. A little orange on blue stone is brown, and that made the whole street look muddy; so only the pool itself is honey, and its rim is a pale rose that the moonlight takes over from.
  // Close to the flame the eye is used to its colour, so the moon counts for less there.
  // That keeps gold gold: added to full moonlight it would only turn the street beige.
  float core = smoothstep(.02, .62, lit); vec3 lampc = mix(vec3(lum(uLamp)) * vec3(1.3, .93, .8), mix(uLamp, vec3(1., .74, .5), .3) * vec3(1., 1., .86), core), body = alb * (1. - me * .9);
  // Walls get light thrown up from the moonlit paving, most of it low down: a house front in the shade is deep blue, never black.
  float up_ = (1. - abs(n.y)) * (.55 + .45 * exp(-max(p.y, 0.) * .45)) * sky;
  vec3 c = body * (dim * ((.74 + .38 * n.y) * ao + 1.25 * up_) + moon * (nl * key + .1 * up_)) * (1. - .45 * core) * stage(p.xz);
  // Light things under a lantern would burn out, so the brighter the paint, the less it takes. The strength has a soft ceiling too, for a flash on top of a lantern.
  c += body * lampc * lit * nk * LAMP / (1. + 2.4 * lum(alb)) * (.35 + .65 * ao);
  // Light that has bounced off the lit street comes back on everything near it.
  c = below(c + body * lampc * lit * .1 * ao + impactLight(p, n, v, alb, sm) * ao);
  vec3 f0 = mix(vec3(.045), alb, me), h = normalize(l + v), hl = normalize(lamp.xyz + v);
  c += f0 * uShine * (shine(max(dot(n, h), 0.), max(dot(l, h), 0.), rough) * nl * key * ao);
  // A wet street stretches a lantern toward you: the highlight is read off a normal pressed flat along the line of sight.
  vec3 flat_ = normalize(mix(n, normalize(vec3(n.x, n.y * 1.6, n.z)), wet));
  c += f0 * lampc * (shine(max(dot(flat_, hl), 0.), max(dot(lamp.xyz, hl), 0.), mix(rough, rough * .8, wet)) * nk * lit * (1.5 + 2.6 * wet) * ao);
  if (sm > .4) c += mirror(reflect(-v, n), rough, uLampK) * bend(f0, nv, sm) * ao * mix(1., .55 + .45 * key, .6);
  return c;
}
`;
// A standard material that carries our own shader. three.js still looks after its uniforms, shadows, fog, instancing and skinning.
//   vertex: extra declarations, tint: runs right after the corner colours are read, pars and body: the fragment shader
export function material(name, { vertex = '', tint = '', pars = '', body, uniforms = {} }, o = {}) {
  const m = new T.MeshStandardMaterial({ roughness: 1, metalness: 0, ...o }); m.defaultAttributeValues = { look: [0, 0, 0, 1] }; Object.assign(m.userData, { kind: name, dress: g => dress(g) });       // batch.js passes every shape through `dress` before it packs it
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, LIGHT, uniforms); s.vertexShader = VERTEX(vertex, tint);
    s.fragmentShader = `${COMMON}${pars}\nvoid main() {\n  vec4 diffuseColor = vec4(diffuse, opacity); vec3 c;\n${body}\n  gl_FragColor = vec4(grainy(airOver(max(c, 0.), vWP)), diffuseColor.a);\n  #include <colorspace_fragment>\n}`;
  };
  m.customProgramCacheKey = () => name; return m;
}

// ---------- what things are made of ----------
// Paint colour -> [glow, metal, smoothness]. Shapes that arrive without a `look` get theirs from here, so everything in town
// answers light in its own way before anyone remodels it.
const MADE = [
  [[0, 1, 0.72], 0xd08a24, 0xb87519, 0xffc23e, 0x9a5f14],                                       // brass: the court's ring, the gates, the cogs
  [[0, 1, 0.76], 0xffc53d, 0xffd95a, 0xffdf73, 0xfff0a8, 0xffe08a],                             // gold: crowns, collars, buckles, hems
  [[0, 0.95, 0.62], 0x8d8a9e, 0x6f6b82, 0x3e94ab],                                              // helmets
  [[0, 0.7, 0.55], 0x2b1a40, 0x33204a, 0x3a2050, 0x3f2b5c],                                     // wrought iron
  [[0.15, 0, 0.9], 0xe3173d, 0xb04cff, 0xa63cff, 0x5a3cff, 0x5a8cff],                           // jewels
  [[0, 0, 0.92], 0x171021, 0xffa51f, 0x2aa5b5, 0xffc23c, 0x7dff6a, 0x4fd07a],                   // eyes and wet noses
  [[0, 0, 0.42], 0xf8a220, 0xd9780f, 0xe0801a, 0xffcb45, 0xff9a1f, 0xffe58f, 0xffc84a, 0xffc02e, 0xf78f1c, 0xd8600f, 0xefa52c],      // cheese rind, waxy
  [[0, 0, 0.44], 0xe8203f, 0xc01532, 0xd81f3c, 0x11949c, 0x14707f, 0x51208a, 0xff2b4e, 0xc4122f],                                   // capes and ribbons: satin
  [[0, 0, 0.3], 0x8d69ad, 0xa07cbd, 0x6d4f8e, 0x8f66b3, 0x7e57a5, 0x9a73bc, 0x865fab, 0x7f5a9e],                                    // dressed stone
  [[0, 0, 0.22], 0x74402c, 0x5f3428, 0x6a3226, 0x7f4a32, 0x58301f, 0x4d2a1c, 0x6a3824, 0x43254a, 0x6b4036],                         // timber
];
const KIND = new Map(), key = (r, g, b) => (Math.round(r * 2047) * 2048 + Math.round(g * 2047)) * 2048 + Math.round(b * 2047), C = new T.Color();
for (const [look, ...hexes] of MADE) for (const h of hexes) { C.set(h); KIND.set(key(C.r, C.g, C.b), look.map(v => Math.round(v * 255))); }
// Give a shape its `look`. Corners that already have one keep it. extra: Map of colour -> look for this shape only.
export function dress(geo, extra = null) {
  if (geo.userData.dressed || !geo.attributes.color || !geo.attributes.position) return geo; geo.userData.dressed = true;
  const c = geo.attributes.color, n = c.count, has = geo.attributes.look, a = has ? has.array : new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const j = i * 4; if (has && (a[j] || a[j + 1] || a[j + 2] || a[j + 3] !== 255)) continue;
    const k = key(c.getX(i), c.getY(i), c.getZ(i)), m = extra?.get(k) || KIND.get(k); a[j + 3] = 255; if (m) { a[j] = m[0]; a[j + 1] = m[1]; a[j + 2] = m[2]; }
  }
  if (has) has.needsUpdate = true; else geo.setAttribute('look', new T.BufferAttribute(a, 4, true)); return geo;
}
export const lookOf = entries => new Map(entries.map(([hex, look]) => { C.set(hex); return [key(C.r, C.g, C.b), look.map(v => Math.round(v * 255))]; }));

// ---------- pictures made at load ----------
// A 128 px sheet of noise that repeats. r: soft blotches, g: fine grain, b: streaks along x, a: big slow patches.
function grain() {
  const N = 128, d = new Uint8Array(N * N * 4), rnd = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 974711) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
  const noise = (x, y, px, py, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (m, n) => rnd(((m % px) + px) % px, ((n % py) + py) % py, s); return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, f = (p, q, s) => noise(u * p, v * q, p, q, s), i = (y * N + x) * 4;
    d[i] = 255 * (f(5, 5, 1) * 0.5 + f(11, 11, 2) * 0.3 + f(23, 23, 3) * 0.2); d[i + 1] = 255 * (f(32, 32, 4) * 0.55 + f(64, 64, 5) * 0.45);
    d[i + 2] = 255 * (f(3, 40, 6) * 0.6 + f(9, 64, 7) * 0.4); d[i + 3] = 255 * Math.min(1, Math.max(0, (f(3, 3, 8) * 0.65 + f(7, 7, 9) * 0.35 - 0.28) * 2.1));
  }
  const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// What polished things reflect: a horizon of dark roofs under a paler sky, lanterns and windows all round, and the moon's glow.
function mirrorMap() {
  const w = 128, h = 64, d = new Uint8Array(w * h * 4), { sin, cos, PI, exp, max, min } = Math, spots = [];
  for (let i = 0; i < 15; i++) spots.push([(i * 0.618 + 0.05) % 1 * PI * 2, 0.02 + (i * 0.37 % 1) * 0.3, 0.05 + (i * 0.23 % 1) * 0.07, 0.65 + (i * 0.41 % 1) * 0.35]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const el = ((y + 0.5) / h - 0.5) * PI, az = (x + 0.5) / w * PI * 2, roof = 0.2 + 0.09 * sin(az * 3 + 1) + 0.06 * sin(az * 7) + (sin(az * 13) > 0.3 ? 0.05 : 0), i = (y * w + x) * 4;
    const sky = el > roof ? 0.34 + 0.6 * exp(-(el - roof) * 1.9) : el > -0.02 ? 0.13 : 0.3 + 0.2 * exp(el * 5); let lamp = 0;
    for (const [a, e, r, k] of spots) { const da = Math.abs(((az - a + 3 * PI) % (2 * PI)) - PI) * cos(el), q = (da * da + (el - e) ** 2) / (r * r); lamp = max(lamp, k * exp(-q)); }
    if (el < -0.03) lamp = max(lamp, 0.34 * exp((el + 0.03) * 4));                                 // the lit street, from below
    const ma = Math.abs(((az - 3.7 + 3 * PI) % (2 * PI)) - PI) * cos(el), back = Math.min(az, 2 * PI - az) * cos(el), moon = exp(-(ma * ma + (el - 0.85) ** 2) / 0.05) + 0.3 * exp(-(ma * ma + (el - 0.85) ** 2) / 0.5) + 0.55 * exp(-(back * back * 0.7 + (el - 0.62) ** 2 * 3) / 0.32);     // the last is a bright bank of cloud behind the camera
    d[i] = 255 * min(1, sky); d[i + 1] = 255 * min(1, lamp); d[i + 2] = 255 * min(1, moon); d[i + 3] = 255;
  }
  const t = new T.DataTexture(d, w, h, T.RGBAFormat); t.wrapS = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const QUAD_V = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
// Hand-laid paving, eight metres square, and it repeats. rg: which way the surface leans, b: height (0 is the bottom of a joint), a: tone.
const STONES = size => `
varying vec2 vUv; const float ROWS = 13., COLS = 9., SIDE = 8.;
float h1(vec2 c, float s) { c = mod(c, vec2(COLS, ROWS)); return fract(sin(dot(c, vec2(127.1, 311.7)) + s * 17.31) * 43758.5453); }
float n1(vec2 p, float per, float s) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec4 k = vec4(i, i + 1.); k = mod(k, per);
  vec4 r = fract(sin(vec4(dot(k.xy, vec2(127.1, 311.7)), dot(k.zy, vec2(127.1, 311.7)), dot(k.xw, vec2(127.1, 311.7)), dot(k.zw, vec2(127.1, 311.7))) + s * 9.7) * 43758.5453); return mix(mix(r.x, r.y, f.x), mix(r.z, r.w, f.x), f.y); }
float course(float j) { return j + .3 * (h1(vec2(3., j), 1.) - .5); }
float joint(float i, float j) { return i + .46 * (h1(vec2(i, j), 2.) - .5); }
vec2 stones(vec2 uv) {
  vec2 w = uv + .0045 * (vec2(n1(uv * 26., 26., 1.), n1(uv * 26., 26., 2.)) * 2. - 1.); float y = w.y * ROWS, j = floor(y); if (y < course(j)) j -= 1.; else if (y >= course(j + 1.)) j += 1.;
  float x = w.x * COLS + floor(h1(vec2(5., j), 3.) * 8.) * .125, i = floor(x); if (x < joint(i, j)) i -= 1.; else if (x >= joint(i + 1., j)) i += 1.;
  vec2 lo = vec2(joint(i, j), course(j)), hi = vec2(joint(i + 1., j), course(j + 1.)); vec2 id = vec2(i, j);
  if (h1(id, 4.) > .72 && hi.x - lo.x > .9) { float m = mix(lo.x, hi.x, .5 + .2 * (h1(id, 5.) - .5)); if (x < m) hi.x = m; else { lo.x = m; id.x += 31.; } }      // here and there two small ones instead of one
  vec2 cell = vec2(SIDE / COLS, SIDE / ROWS), q = (vec2(x, y) - .5 * (lo + hi)) * cell, s = .5 * (hi - lo) * cell - .012; float r = .05 + .05 * h1(id, 6.);
  vec2 e = abs(q) - s + r; float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - r + (n1(uv * 90., 90., 3.) - .5) * .018;
  float up = clamp(-d / .055, 0., 1.); up = 1. - (1. - up) * (1. - up);
  float lump = (n1(uv * 34., 34., 4.) - .5) * .3 + (n1(uv * 110., 110., 5.) - .5) * .13, tilt = dot(q, vec2(h1(id, 7.), h1(id, 8.)) - .5) * .55;
  return vec2(clamp(up * (.74 + .16 * h1(id, 9.) + lump + tilt), 0., 1.), clamp(.5 + (h1(id, 10.) - .5) * .8 + (n1(uv * 20., 20., 6.) - .5) * .4, 0., 1.));
}
void main() {
  float e = 1. / ${size}.; vec2 s = stones(vUv); float dx = stones(vUv + vec2(e, 0.)).x - s.x, dy = stones(vUv + vec2(0., e)).x - s.x, k = .03 / (SIDE * e);
  vec3 n = normalize(vec3(-dx * k, 1., -dy * k)); gl_FragColor = vec4(n.xz * .5 + .5, s);
}`;
// How open each spot is. First the town seen from straight above, as heights; then, round every spot, how much of the sky its neighbours hide.
const OPEN = `
varying vec2 vUv; uniform sampler2D tFrom; uniform vec2 uSide;
float hidden(float y) {
  float a = 0.; for (int i = 0; i < 12; i++) { float t = float(i) * .5236 + .2, most = 0.; vec2 d = vec2(cos(t), sin(t));
    for (int j = 0; j < 6; j++) { float r = .12 * pow(1.75, float(j)); float up = texture2D(tFrom, vUv + d * r / uSide).r * 8. - y; most = max(most, up / length(vec2(up, r)) * (1. - smoothstep(1.4, 2.4, r))); } a += most; }
  return a / 12.;
}
void main() { float y = texture2D(tFrom, vUv).r * 8.; gl_FragColor = vec4(1. - .92 * hidden(.02), 1. - .85 * hidden(y + .03), 0., 1.); }`;

export class Bakes {
  constructor(renderer, size = 1024) {
    this.renderer = renderer; this.size = size; LIGHT.tGrain.value = grain(); LIGHT.tMirror.value = mirrorMap();
    this.stone = new T.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: size > 1024 ? 8 : 4 });
    this.open = new T.WebGLRenderTarget(BOX.w * 15, BOX.d * 15, { depthBuffer: false, format: T.RGFormat, generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); LIGHT.tStone.value = this.stone.texture; LIGHT.tOpen.value = this.open.texture;
  }
  pass(frag, uniforms, to) { const r = this.renderer, m = new T.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false }), q = new T.Mesh(new T.PlaneGeometry(2, 2), m), s = new T.Scene(); q.frustumCulled = false; s.add(q); r.setRenderTarget(to); r.render(s, new T.Camera()); m.dispose(); q.geometry.dispose(); }
  retireStone() {
    this.stone.dispose(); this.stone = null; LIGHT.tStone.value = null;
  }
  // Needs the graphics chip, so it runs again if the browser ever takes that away. still(object) says what is part of the town for good.
  run(scene, still) {
    const r = this.renderer, was = r.getRenderTarget(); if (this.stone) this.pass(STONES(this.size), {}, this.stone);
    const high = new T.WebGLRenderTarget(this.open.width, this.open.height, { generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }), cam = new T.OrthographicCamera(-BOX.x0, -BOX.x0 - BOX.w, BOX.z0 + BOX.d, BOX.z0, 0, 60), hidden = [];
    // Seen from above and mirrored, so that the picture lies the way the maps do: x to the right, z upward.
    cam.position.set(0, 50, 0); cam.up.set(0, 0, 1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const height = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'varying float vY; void main() { vec4 p = modelMatrix * vec4(position, 1.); vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vec3(clamp(vY / 8., 0., 1.)), 1.); }' });
    scene.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine) && o.visible && !still(o)) { o.visible = false; hidden.push(o); } });
    const back = scene.background, fog = scene.fog, shadows = r.shadowMap.enabled; scene.background = null; scene.overrideMaterial = height; r.shadowMap.autoUpdate = false; r.setRenderTarget(high); r.setClearColor(0, 1); r.clear(); r.render(scene, cam); scene.overrideMaterial = null; scene.background = back; scene.fog = fog; r.shadowMap.autoUpdate = shadows; for (const o of hidden) o.visible = true;
    this.pass(OPEN, { tFrom: { value: high.texture }, uSide: { value: new T.Vector2(BOX.w, BOX.d) } }, this.open); high.dispose(); height.dispose(); r.setRenderTarget(was);
  }
  bytes() { return (this.stone ? this.size ** 2 * 4 * 1.33 : 0) + this.open.width * this.open.height * 2 + 128 * 128 * 4 * 1.33 + 128 * 64 * 4 * 1.33; }
}
