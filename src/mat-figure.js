// People and cats: fur, cloth, gold, eyes and helmets, shaped by the moon on one side and lanterns on the other.
// They are lit apart from the town, a little kinder, so they always read against the street.
import * as T from 'three';
import { material } from './light.js';
import { RIM, LAMP_ON } from './sky.js';

// An instance colour above 1 means "just hit": it flashes white.
const VERTEX = 'varying float vHit;';
const TINT = `vHit = 0.;
  #ifdef USE_INSTANCING_COLOR
    vHit = clamp(instanceColor.r - 1., 0., 1.); vColor.rgb = color * min(instanceColor.rgb, vec3(1.));
  #endif`;
const PARS = 'varying float vHit; uniform vec3 uRim, uOn; uniform float uHero, uLift;\n';
const BODY = `
  #include <map_fragment>
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), v = normalize(cameraPosition - vWP), l = uMoonDir; float me = vLook.y, sm = vLook.z, k = morning(vWP), open_;
  #ifdef DOUBLE_SIDED
    n *= gl_FrontFacing ? 1. : -1.;
  #endif
  // Fur and cloth are never quite smooth.
  float soft_ = (1. - me) * (1. - smoothstep(.45, .6, sm)), fur = soft_ * (1. - smoothstep(.2, .4, sm)), fuzz = texture2D(tGrain, vec2(vLP.x + vLP.z * .7, vLP.y * .5) * 2.6).g - .5, strand = texture2D(tGrain, vec2(vLP.y * .9 + .2, (vLP.x + vLP.z) * 3.1)).b - .5;
  n = normalize(n + (vec3(fuzz, strand * .6, -fuzz) * .5 * fur)); alb *= 1. + (fuzz * .45 + strand * .4) * fur;
  float nv = max(dot(n, v), .02), nl = dot(n, l), sh = mix(.42, 1., townShadow()), up = n.y * .5 + .5, feet = .5 + .5 * smoothstep(-.05, .6, vWP.y), rough = max(.14, 1. - sm);
  vec4 lamp = lantern(vWP, vec3(0.), open_); float lit = min(lamp.w, 1.1) * (1. - .75 * k), nk = dot(n, lamp.xyz);
  // Cats and Poms get more of the night's light than Bella, so that they come out lighter than the street they run on, and she darker.
  float lift = mix(uLift, 1., k) * sqrt(stage(vWP.xz)); vec3 sky = mix(uFig, uFig2, k) * lift, moon = mix(uFigMoon, uFigMoon2, k) * lift, lampc = mix(uOn, vec3(1., .86, .7), .25);
  vec3 key = moon * 1.75 * sh * clamp((nl + .3) / 1.3, 0., 1.), warmth = lampc * lit * clamp((nk + .25) / 1.25, 0., 1.) * 2.1 / (1. + 2.2 * lum(alb));
  c = alb * (1. - me * .82) * (sky * mix(.26, .74, up) * feet + key + warmth + lampc * lit * .2);
  // Red cloth and gold keep their colour in the dark.
  c += alb * smoothstep(.25, .6, alb.r - alb.b) * (.1 + .12 * uHero) * (1. - .8 * smoothstep(.2, .6, alb.g)) * uRimK * soft_;
  vec3 f0 = mix(vec3(.045), alb, me), h = normalize(l + v), hl = normalize(lamp.xyz + v);
  vec3 glint = f0 * uShine * shine(max(dot(n, h), 0.), max(dot(l, h), 0.), rough) * max(nl, 0.) * sh * 1.4 + f0 * lampc * shine(max(dot(n, hl), 0.), max(dot(lamp.xyz, hl), 0.), rough) * max(nk, 0.) * lit * 2.6;
  if (sm > .5) glint += mirror(reflect(-v, n), rough, .35 + .65 * min(1., lit)) * bend(f0, nv, sm) * feet * 1.25;
  // Satin and fur light up where they turn away from you.
  float away = 1. - nv; c += soft_ * away * away * away * (alb * 1.6 + .03) * (sky * up + moon * sh) * .75;
  // The moon's edge, only on the moon's side and never underneath, and a warm one toward the nearest flame.
  float edge = mix(pow(away, 2.8), smoothstep(.46, .8, away), .4 + .6 * uHero) * (.45 + .55 * open_), side = smoothstep(-.25, .5, dot(n, normalize(vec3(l.x * .9, .5, -.55)))) * smoothstep(-.7, .1, n.y);
  c += mix(uRim, vec3(.72, .84, 1.), .5) * edge * side * uRimK * mix(1.3, 3.2, uHero) * (.5 + .5 * sh) * (1. - .6 * k);
  c += lampc * edge * smoothstep(0., .7, nk) * lit * mix(.7, 1.3, uHero);
  // Fur, cloth and bright edges stay under the glow, or they lay a haze over whoever wears them. Gold and steel may still glint.
  c = below(c) + glint / (1. + .35 * max(0., max(glint.r, max(glint.g, glint.b)) - .8));
  c += alb * vLook.x * 1.4; c = mix(c, vec3(1.7), vHit * .92);`;

// name: bella, indy, pom, or any cat. rim: the moon's edge. on: what a lantern turns them.
export function figure(name, o = {}) {
  const who = name === 'bella' || name === 'indy' || name === 'pom' ? name : 'cat';
  return material('figure', { vertex: VERTEX, tint: TINT, pars: PARS, body: BODY, uniforms: { uRim: { value: new T.Color(RIM[who]) }, uOn: { value: new T.Color(LAMP_ON[who]) }, uHero: { value: who === 'bella' ? 1 : who === 'indy' ? 0.6 : 0 }, uLift: { value: who === 'cat' ? 1.5 : who === 'pom' ? 1.25 : 1 } } }, { vertexColors: true, ...o });
}
