// The ground: paving with relief, damp patches that catch lanterns, cheese that lands on it and gold that runs in its seams.
import { material } from './light.js';

const num = v => ({ value: v });
// Gold light that runs along dark seams toward whichever way out of the court is open.
//   sFlow: running clock   sWay: 0 Main Street, 1 the cellar   sGlow: strength   sBlaze: the whole court lights up   sMap: 1 on the planning map
export const SEAM = { sFlow: num(0), sWay: num(0), sGlow: num(0), sBlaze: num(0), sMap: num(0) };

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
  return vec3(1., .5, .085) * (f * sGlow + ring * 1.5) * (lit + .07 * (1. - lit));
}
`;
// The court's stones are flat boxes set in rings (court code: rings from 1.32 m, 0.545 m apart). Round off their edges here.
const COURT = `
vec3 ringStone(vec2 p, out float own, out float rim) {
  float r = length(p), k = floor((r - 1.0475) / .545), at = 1.32 + k * .545, n = floor(at * 8.975979 + .5), a = atan(p.x, p.y) / 6.2831853 * n - mod(k, 2.) * .5, i = floor(a + .5), u = (a - i) * 6.2831853 * at / n, w = 3.14159265 * at / n - .0375;
  own = fract(sin(mod(i, n) * 12.9898 + k * 78.233) * 43758.5453); rim = min(w - abs(u), .2375 - abs(r - at)); if (k < 0. || at > 5.7) return vec3(0., 1., 0.);
  vec2 out_ = p / max(r, .001), side = vec2(out_.y, -out_.x); float eu = 1. - smoothstep(0., .075, w - abs(u)), er = 1. - smoothstep(0., .075, .2375 - abs(r - at));
  vec2 d = side * sign(u) * eu + out_ * sign(r - at) * er + (vec2(own, fract(own * 7.3)) - .5) * .13; return normalize(vec3(d.x * .8, 1., d.y * .8));
}
`;
const body = (court, paved) => `
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), p = vWP; float sm = vLook.z, me = vLook.y, ao = vLook.w, seam, high = 1.;
  vec4 slow = texture2D(tGrain, p.xz * .047), g = texture2D(tGrain, p.xz * .31); float fine = texture2D(tGrain, p.xz * 1.37).g;
  // Damp where the ground dips: darker, smoother, and it holds the light. About a sixth of the street.
  float damp = smoothstep(.52, .78, slow.a * .8 + slow.r * .35);
${paved ? `  vec4 s = texture2D(tStone, p.xz * .125); vec2 d = s.xy * 2. - 1.; high = s.z; float deep = smoothstep(.1, .46, high), pool = damp * (1. - smoothstep(.55, .85, high));
  alb = mix(vec3(.07, .055, .105), mix(vec3(.178, .155, .262), vec3(.215, .165, .235), g.r) * (.74 + .46 * s.w), deep) * (.86 + .28 * slow.r);
  n = normalize(vec3(d.x, 1. / 1.5, d.y) * vec3(1.5, 1.5, 1.5) * vec3(1. - .55 * pool, 1., 1. - .55 * pool)); ao *= .5 + .5 * deep; sm = mix(.24 + .16 * high, .66, damp); alb *= 1. - .42 * damp; seam = 1. - smoothstep(.06, .3, high);` : court ? `  float own, rim; vec3 lp = ringStone(vLP.xz, own, rim); seam = 1. - smoothstep(.022, .05, vLP.y);
  if (me < .5 && seam < .5 && alb.b > alb.r) {                 // a stone of the turntable
    vec3 w = vec3(vWN.x, 0., vWN.z); float c0 = cos(uTurn), s0 = sin(uTurn); if (vWN.y > .6) n = normalize(vec3(lp.x * c0 + lp.z * s0, lp.y, -lp.x * s0 + lp.z * c0));
    vec4 lg = texture2D(tGrain, vLP.xz * .31); alb = mix(alb, vec3(lum(alb)) * vec3(1.02, .93, 1.32), .38) * (.74 + .44 * own) * (.84 + .32 * lg.r); sm = .3 + .3 * damp; alb *= 1. - .3 * damp; ao *= .55 + .45 * smoothstep(0., .07, rim);
  }` : `  seam = 1. - smoothstep(.02, .055, lum(alb)); float stone = smoothstep(.085, .115, alb.b - alb.r) * step(alb.g, alb.r); alb = mix(alb, vec3(lum(alb)) * vec3(1.02, .94, 1.3) * .92, .4 * stone);
  alb *= .8 + .4 * g.r; sm = max(sm, .24) + .34 * damp * stone; alb *= 1. - .3 * damp * stone;`}
  n = normalize(n + vec3(fine - .5, 0., g.g - .5) * .16);
  vec3 cn; vec4 cheese = vWN.y > .4 ? cheeseAt(${court ? 'vLP.xz' : 'p.xz'}, cn) : vec4(0.); alb = mix(alb, cheese.rgb, cheese.a); seam *= 1. - cheese.a;
  if (cheese.a > 0.) { n = normalize(mix(n, cn, cheese.a)); sm = mix(sm, .82, cheese.a); me *= 1. - cheese.a; ao = mix(ao, 1., cheese.a); damp *= 1. - cheese.a; }
  c = lightUp(alb, n, p, sm, me, ao * opening(p, vec3(0., 1., 0.)), moonlight(), damp * uWet * (1. - me)) + seamLight(seam) * (1. - .8 * morning(p));`;

// o.map: the plain cobble picture an older build painted. Its presence only says "this is the paved street".
// court: the floor that turns, whose cheese and stones turn with it.
export const TURN = num(0);
export function street({ map = null, ...o } = {}, court = false) {
  return material(`street ${court ? 'court' : map ? 'paved' : 'laid'}`, { pars: SPLAT + SEAM_GLSL + (court ? COURT + 'uniform float uTurn;\n' : ''), body: body(court, !!map), uniforms: { ...SEAM, uTurn: TURN } }, o);
}
