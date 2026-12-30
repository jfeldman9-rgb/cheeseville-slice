// Houses, walls, trees, traps: anything that stands still. Says what each surface is made of; light.js does the lighting.
import { material } from './light.js';

const PARS = `
// Bare walls are single flat boxes, so their stones, roof tiles, plaster and leaves are worked out here, from where the spot is and its paint.
void surface(inout vec3 alb, inout vec3 n, inout float sm, inout float ao, vec3 p) {
  vec3 a = abs(n); bool top = a.y > .72; vec2 uv = top ? p.xz : a.x > a.z ? p.zy : p.xy; vec3 t = !top && a.x > a.z ? vec3(0., 0., 1.) : vec3(1., 0., 0.), b = top ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
  vec4 g = texture2D(tGrain, uv * .19); float fine = texture2D(tGrain, uv * .83).g;
  float stone = smoothstep(.085, .115, alb.b - alb.r) * step(alb.g, alb.r), rind = smoothstep(.3, .5, alb.r - alb.b) * step(vLook.y, .5), leaf = smoothstep(.04, .07, alb.g - alb.r) * step(alb.b * .82, alb.g) * step(vLook.y, .5) * step(sm, .2), wood = step(alb.r, .3) * step(alb.b, alb.r * 1.4) * step(.12, sm) * step(vLook.y, .5);
  if (stone > 0.) {
    vec4 s = texture2D(tStone, uv * (top ? vec2(.125) : vec2(.15, .19)) + .31); vec2 d = s.xy * 2. - 1.; n = normalize(n + (t * d.x + b * d.y) * stone * 1.05);
    float deep = smoothstep(.12, .5, s.z); alb = mix(alb, alb * mix(vec3(.34, .3, .4), vec3(.8 + .42 * s.w), deep), stone); alb = mix(alb, vec3(lum(alb)) * vec3(.72, .66, .94), .62 * stone);
    ao *= mix(1., .55 + .45 * deep, stone); sm = mix(sm, .2 + .26 * s.z * g.a, stone);
  }
  if (rind > 0. && n.y > .3 && n.y < .97 && p.y > 2.4) {                  // a roof: rounded slabs of rind, row over row
    float v = p.y * 3.3, r = floor(v), f = v - r, u = (a.z > a.x ? p.x : p.z) * 2.1 + mod(r, 2.) * .5, i = floor(u), w = u - i - .5, lip = f - .3 * w * w * 4.; float own = fract(sin(i * 12.9 + r * 78.2) * 43758.5);
    if (lip < 0.) { own = fract(sin((i + (w > 0. ? .5 : -.5)) * 12.9 + (r - 1.) * 78.2) * 43758.5); lip += 1.; }
    float seen = clamp(1.4 - fwidth(v) * 2.4, 0., 1.) * rind, edge = smoothstep(0., .16, lip), over = 1. - smoothstep(.72, 1., lip); vec3 down = normalize(cross(cross(vec3(0., 1., 0.), n), n));
    // Baked darker than the cheese you defend.
    alb *= mix(vec3(.82, .68, .6), vec3(.8, .66, .58) * (.42 + .58 * edge) * (.74 + .5 * own) * (.68 + .32 * over), seen);
    n = normalize(n + down * (1. - edge) * .9 * seen + (own - .5) * .16 * t); sm = mix(.24, .16 + .2 * own, seen); ao *= mix(1., .6 + .4 * over, seen);
  }
  if (leaf > 0.) { vec3 k = vec3(fine, texture2D(tGrain, p.zy * .9).g, texture2D(tGrain, p.xy * .8 + .4).g); float tuft = k.x * .5 + k.y * .3 + k.z * .2; n = normalize(n + (k - .5) * 2.1 * leaf); alb = mix(alb, alb * vec3(1.15, 1.2, .86) * (.35 + 1.45 * smoothstep(.25, .75, tuft)), leaf); ao *= mix(1., .45 + .75 * tuft, leaf); }
  if (wood > 0.) { vec2 w = top || a.y > .4 ? uv.yx : uv; float s = texture2D(tGrain, (abs(p.y) > 0. && !top ? w.yx : w) * vec2(.5, 1.1)).b; alb *= mix(1., .62 + .8 * s, wood); }
  alb *= .82 + .36 * g.r; n = normalize(n + (fine - .5) * .13 * (t + b));
  // Rain and boots darken the foot of every wall.
  alb *= mix(1., .62 + .38 * smoothstep(0., .8, p.y + g.r * .5), step(a.y, .6) * step(vLook.y, .5));
}
`;
const BODY = `
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), p = vWP;
  if (alb.r > 1.5) {                          // a window with a lamp behind it: its paint is stored 1 higher. Brighter low down, where the lamp stands
    vec3 v = normalize(cameraPosition - p); float own = fract(sin(dot(floor(p * .55), vec3(12.7, 78.2, 37.7))) * 43758.5);
    c = uWindow * (alb - 1.) * (1.5 + 1.1 * own) * (.72 + .5 * texture2D(tGrain, p.xy * .2 + p.zz * .17).r) + mirror(reflect(-v, n), .1, 0.) * bend(vec3(.04), max(dot(n, v), 0.), 1.);
  } else {
    float sm = vLook.z, me = vLook.y, ao = vLook.w; surface(alb, n, sm, ao, p);
    c = lightUp(alb, n, p, sm, me, ao * opening(p, normalize(vWN)), moonlight(), 0.) + alb * vLook.x * 2.;
  }`;
export const town = (o = {}) => material('town', { pars: PARS, body: BODY }, { vertexColors: true, ...o });
