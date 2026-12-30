// Painted light. The only real light is the moon, for its shadows. Every surface takes its colours from sky.js and its
// lantern light from glow.js, inside its own shader, so nothing here adds a draw call or a see-through layer.
import * as T from 'three';
import { LIGHTS, RIM, LAMP_ON } from './sky.js';
import { GlowMap, BOX, W, H } from './glow.js';

const col = hex => ({ value: new T.Color(hex) }), num = v => ({ value: v });
export const glowMap = new GlowMap();
const glowTex = new T.DataTexture(glowMap.data, W, H, T.RGBAFormat); glowTex.magFilter = glowTex.minFilter = T.LinearFilter; glowTex.needsUpdate = true;
export const LIGHT = {
  tGlow: { value: glowTex }, uBox: { value: new T.Vector4(BOX.x0, BOX.z0, 1 / BOX.w, 1 / BOX.d) },
  uShade: col(0), uMoon: col(0), uCheese: col(0), uFig: col(0), uFigMoon: col(0),              // tonight
  uShade2: col(0), uMoon2: col(0), uCheese2: col(0), uFig2: col(0), uFigMoon2: col(0),         // the morning, which arrives from the north
  uLamp: col(0), uWindow: col(0), uLampK: num(0), uRimK: num(0), uFront: num(-99), uDay: num(0), uTime: num(0),
  tSplat: { value: null }, uLick: num(0),
};
for (const [a, k] of [['uShade2', 'shade'], ['uMoon2', 'moon'], ['uCheese2', 'cheese'], ['uFig2', 'fig'], ['uFigMoon2', 'figMoon']]) LIGHT[a].value.setRGB(...LIGHTS.dawn[k]);
export function refreshGlow(levels, moving) { glowMap.fill(levels, moving); glowTex.needsUpdate = true; }

// Gold light that runs along dark seams toward whichever way out of the court is open.
//   sFlow: running clock   sWay: 0 Main Street, 1 the cellar   sGlow: strength   sBlaze: the whole court lights up   sMap: 1 on the planning map
export const SEAM = { sFlow: num(0), sWay: num(0), sGlow: num(0), sBlaze: num(0), sMap: num(0) };

const COMMON = `
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D tGlow; uniform vec4 uBox; uniform float uLampK, uRimK, uFront, uDay, uTime;
uniform vec3 uShade, uMoon, uCheese, uFig, uFigMoon, uShade2, uMoon2, uCheese2, uFig2, uFigMoon2, uLamp, uWindow;
// Morning comes over the mountains: rooftops first, then down the street from the gate, while the whole town slowly pales.
float morning(vec3 p) { return max(uDay, 1. - smoothstep(uFront - 11., uFront + 2., p.z - p.y * 1.7 + sin(p.x * .5 + 1.) * 1.4)); }
// Lantern light at a spot. xy: where it comes from, z: how strong, w: how much sky the spot sees.
vec4 lantern(vec3 p, vec3 n) {
  vec2 q = p.xz + n.xz * .62; q += .17 * vec2(sin(q.y * 2.3 + q.x), sin(q.x * 2.1 - q.y * .7));      // a wobble, as if by brush
  vec4 g = texture2D(tGlow, (q - uBox.xy) * uBox.zw); return vec4(g.rg * 2. - 1.0039, g.b * 1.6, g.a);
}
`;
const VERT_PARS = 'varying vec3 vWP; varying vec3 vWN;\n';
const VERT = `#include <begin_vertex>
  vec4 wp4 = vec4(transformed, 1.); vec3 wn3 = objectNormal;
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3;
  #endif
  vWP = (modelMatrix * wp4).xyz; vWN = mat3(modelMatrix) * wn3;`;

// Lantern pools come in three soft steps, like the rest of the drawing. Between them, cloud shadows drift over the town.
const TOWN = `
float cloud(vec2 p) {
  vec2 q = p * .13 + vec2(uTime * .031, uTime * .017);
  return smoothstep(-1., .7, sin(q.x + 1.7 * sin(q.y * 1.3)) + sin(q.y * 1.7 + 1.3 * sin(q.x * .9 + 2.)));
}
vec3 paintTown(vec3 alb, float key, vec3 n, vec3 p) {
  if (alb.r > 1.5) return uWindow * (alb - 1.);                           // a window with a lamp behind it. Plain gold is exactly 1, so stay well clear of that
  vec4 g = lantern(p, n); float k = morning(p), sky = mix(g.w, 1., k * .6); key *= mix(.34 + .66 * cloud(p.xz), 1., k);
  float warm = smoothstep(.12, .5, alb.r - alb.b);                       // cheese stays warm when the stones go blue
  vec3 c = alb * mix(uShade + uMoon * key, uShade2 + uMoon2 * key, k);
  c = mix(c, alb * mix(uCheese, uCheese2, k) * (.5 + .5 * key), warm) * sky;
  float l = g.z * max(n.y, 0.) * (1. - smoothstep(2.1, 2.7, p.y)) + max(dot(n.xz, g.xy) * 1.35, 0.) * (1. - smoothstep(2.9, 5.2, p.y));   // nothing above the flame is lit from below
  float steps = smoothstep(.07, .13, l) * .22 + smoothstep(.27, .35, l) * .3 + smoothstep(.62, .72, l) * .48;
  l = mix(min(l, 1.), steps, .74) * uLampK * (1. - .75 * k);
  float lum = dot(alb, vec3(.2126, .7152, .0722));
  vec3 lit = uLamp * vec3(1.04, .93, 1.15) * (.09 + 2.75 * lum) + alb * .22;
  return mix(c, mix(lit, alb * (uLamp * 1.5 + .25), warm), l * mix(.9, .7, warm));
}
`;
// Cheese on the cobbles. The map holds a soft height (r) and how much of it is mozzarella (g); where it is high enough, there is a splat.
const SPLAT = `
uniform sampler2D tSplat; uniform float uLick;
vec4 cheeseAt(vec2 p, out vec3 n) {
  vec2 uv = (p - uBox.xy) * uBox.zw, h = texture2D(tSplat, uv).rg; float line = .47 + uLick * .6; n = vec3(0., 1., 0.);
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
vec3 seamLight(float mask) {
  vec2 p = vWP.xz; float r = length(p), wide = mix(3.4, 1.5, sMap);
  float f = mix(stream(pathMain(p), wide), stream(pathCellar(p), wide), sWay);
  float ring = sBlaze * (1. - smoothstep(6.3, 6.9, r)) * (.7 + .5 * sin(r * 3.2 - sFlow * 5.));
  float lit = max(mask, sMap * .85);
  return vec3(1., .56, .1) * (f * sGlow + ring * 1.5) * (lit + .1 * (1. - lit));
}
`;
// Everything three.js worked out is thrown away except one number: how much moonlight reaches this spot.
const swap = (s, body) => {
  s.fragmentShader = s.fragmentShader.replace('#include <lights_toon_fragment>', '#include <lights_toon_fragment>\nmaterial.diffuseColor = vec3(1.);')
    .replace(/vec3 outgoingLight = [^;]+;/, `float moonKey = reflectedLight.directDiffuse.r; vec3 wn = normalize(vWN) * faceDirection;\n${body}`);
};
const base = o => new T.MeshToonMaterial({ gradientMap: steps, ...o });
const steps = new T.DataTexture(new Uint8Array([96, 178, 255]), 3, 1, T.RedFormat); steps.needsUpdate = true;

// Houses, walls, trees, traps: anything that stands still.
export function town(o = {}) {
  const m = base({ vertexColors: true, ...o });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, LIGHT); s.vertexShader = VERT_PARS + s.vertexShader.replace('#include <begin_vertex>', VERT);
    s.fragmentShader = COMMON + TOWN + s.fragmentShader; swap(s, 'vec3 outgoingLight = paintTown(diffuseColor.rgb, moonKey, wn, vWP) + totalEmissiveRadiance;');
  };
  m.customProgramCacheKey = () => 'town'; return m;
}
// The ground: the same, with cheese on it and gold in the seams. `court` is the floor that turns, whose cheese turns with it.
export function street(o = {}, court = false) {
  const m = base(o);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, LIGHT, SEAM);
    s.vertexShader = VERT_PARS + 'varying vec3 vLP;\n' + s.vertexShader.replace('#include <begin_vertex>', VERT + '\n vLP = position;');
    s.fragmentShader = COMMON + TOWN + SPLAT + SEAM_GLSL + 'varying vec3 vLP;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float seam = ${court ? '1. - smoothstep(.022, .05, vLP.y)' : '1. - smoothstep(.02, .055, dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)))'};
      diffuseColor.rgb *= .93 + .1 * sin(vWP.x * .37 + 1.) * sin(vWP.z * .29) + .05 * sin(vWP.x * 1.1 + vWP.z * .8);
      vec3 cn; vec4 cheese = vWN.y > .4 ? cheeseAt(${court ? 'vLP.xz' : 'vWP.xz'}, cn) : vec4(0.); diffuseColor.rgb = mix(diffuseColor.rgb, cheese.rgb, cheese.a); seam *= 1. - cheese.a;`);
    swap(s, `if (cheese.a > 0.) wn = normalize(mix(wn, cn, cheese.a));
      vec3 outgoingLight = paintTown(diffuseColor.rgb, moonKey, wn, vWP) + totalEmissiveRadiance;
      outgoingLight += seamLight(seam) * (1. - .8 * morning(vWP));
      // Wet cheese catches the moon.
      if (cheese.a > 0.) outgoingLight += cheese.a * smoothstep(.955, .985, dot(cn, normalize(vec3(.34, .8, .5)))) * (uFigMoon + uLamp * .25) * .8;`);
  };
  m.customProgramCacheKey = () => 'street' + court; return m;
}
// People and cats. rim: the moon's edge. on: what a lantern turns them. An instance colour above 1 means "just hit": it flashes white.
export function figure(name, o = {}) {
  const who = name === 'bella' || name === 'indy' ? name : name === 'pom' ? 'pom' : 'cat', hero = who === 'bella';
  const rim = col(RIM[who]), on = col(LAMP_ON[who]), m = base({ vertexColors: true, ...o });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, LIGHT, { uRim: rim, uOn: on });
    s.vertexShader = VERT_PARS + 'varying float vHit;\n' + s.vertexShader.replace('#include <begin_vertex>', VERT).replace('#include <color_vertex>', `#include <color_vertex>
      vHit = 0.;
      #ifdef USE_INSTANCING_COLOR
        vHit = clamp(instanceColor.r - 1., 0., 1.); vColor.rgb = color * min(instanceColor.rgb, vec3(1.));
      #endif`);
    s.fragmentShader = COMMON + 'varying float vHit; uniform vec3 uRim, uOn;\n' + s.fragmentShader;
    swap(s, `vec3 alb = diffuseColor.rgb; vec4 g = lantern(vWP, vec3(0.)); float k = morning(vWP), l = min(g.z, 1.2) * uLampK * (1. - .75 * k);
      vec3 outgoingLight = alb * mix(uFig + uFigMoon * moonKey, uFig2 + uFigMoon2 * moonKey, k);
      float side = smoothstep(-.15, .55, dot(wn, normalize(vec3(g.x, .42 * g.z + .02, g.y))));
      outgoingLight += alb * uOn * l * side * mix(${hero ? '1.5' : '1.15'}, .45, smoothstep(.35, .75, alb.g)) + uOn * l * side * side * ${hero ? '.05' : '.025'};      // gold and white are bright enough already
      // Red cloth and gold keep their colour in the dark.
      outgoingLight += alb * smoothstep(.25, .6, alb.r - alb.b) * (${hero ? '.22 + .5 * l' : '.12 + .15 * l'}) * (1. - .8 * smoothstep(.2, .6, alb.g)) * uRimK;
      float edge = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), ${hero ? '2.' : '2.8'}) * smoothstep(-.55, .35, dot(wn, normalize(vec3(.55, .6, -.25))));
      outgoingLight += uRim * edge * uRimK * ${hero ? '.95' : '.3'} * (1. - .6 * k);
      outgoingLight = mix(outgoingLight, vec3(1.), vHit) + totalEmissiveRadiance;`);
  };
  m.customProgramCacheKey = () => 'figure' + who; return m;
}

// Move the whole town toward an hour. mix: weights for dusk, deep, midnight and dawn. leak: how far the morning has come, 0 to 2.
const NAMES = ['dusk', 'deep', 'midnight', 'dawn'], now = { dusk: 1, deep: 0, midnight: 0, dawn: 0 };
export const hour = now;
const blend = (u, key) => { let r = 0, g = 0, b = 0; for (const n of NAMES) { const w = now[n], c = LIGHTS[n][key]; if (w) { r += c[0] * w; g += c[1] * w; b += c[2] * w; } } return u.setRGB(r, g, b); };
export function setHour(to, k, front, day) {
  let all = 0; for (const n of NAMES) { now[n] += ((to[n] || 0) - now[n]) * k; if (now[n] < 0.002) now[n] = 0; all += now[n]; } for (const n of NAMES) now[n] /= all || 1;
  blend(LIGHT.uShade.value, 'shade'); blend(LIGHT.uMoon.value, 'moon'); blend(LIGHT.uCheese.value, 'cheese'); blend(LIGHT.uFig.value, 'fig'); blend(LIGHT.uFigMoon.value, 'figMoon'); blend(LIGHT.uLamp.value, 'lamp');
  LIGHT.uLampK.value = NAMES.reduce((a, n) => a + LIGHTS[n].lampK * now[n], 0); LIGHT.uRimK.value = NAMES.reduce((a, n) => a + LIGHTS[n].rim * now[n], 0); LIGHT.uFront.value = front; LIGHT.uDay.value = day;
}
export const skyColor = (out, leak) => { blend(out, 'sky'); return leak > 0 ? out.lerp(tmp.setRGB(...LIGHTS.dawn.sky), Math.min(1, leak * 0.62)) : out; };
const tmp = new T.Color();
