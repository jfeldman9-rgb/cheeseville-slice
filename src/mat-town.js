// Houses, walls, trees, traps: anything that stands still. Says what each surface is made of; light.js does the lighting.
//
// The first byte of `look` names the skin (SKIN in kit.js), so stone, plaster, wood, roofs and leaves are each painted their own way from where a spot is in the
// world. The roofs carry tile coordinates and the other materials are projected onto the faces. Skin 0 is plain paint, 38 a jewel, 255 something lamplit from inside.
import { PBR, SURFACE } from './pbr.js';
import { material } from './light.js';

const PARS = SURFACE + `
// The first layer replaces the startup wall bake. A common relief also
// shows through worn plaster and fills the shaded interiors of hedges.
Surface masonry(vec2 uv) {
  if (uPbr > .5) {
    Surface s = sampleSurface(uv, COBBLE);
    s.dye /= vec3(.425, .43, .52);
    return s;
  }
  vec4 s = texture2D(tStone, uv);
  float deep = smoothstep(.1, .46, s.z);
  vec3 own = mix(vec3(.76, .84, 1.12), vec3(1.2, .98, .84), smoothstep(.3, .95, s.w)) * (.6 + .66 * s.w);
  own *= 1. + .4 * smoothstep(.62, .92, s.z);
  return Surface(mix(vec3(.2, .17, .27), own, deep), s.xy * 2. - 1., .16 + .13 * s.z, .5 + .5 * deep);
}

float dice(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
// A row of goods on a shelf at y = 0, each in a place of its own, s wide: a wheel of cheese on its edge, two lying on each other, a pair of bottles, or a jar.
// x: how much of this spot they cover. y: 1 for cheese. aa: the width of a soft edge.
vec2 goods(vec2 p, float s, float own, float aa) {
  float i = floor(p.x / s), h = dice(vec2(i + 3.1, own * 91.7)); vec2 q = vec2(p.x / s - i - .5 + (h - .5) * .08, p.y / s); aa /= s;
  #define IN(d) (1. - smoothstep(-aa, aa, d))
  #define BOX(x0, y0, w, t) IN(max(abs(q.x - (x0)) - (w), abs(q.y - (y0)) - (t)))
  if (h < .34) return vec2(IN(length(q - vec2(0., .42)) - .42), 1.); if (h < .56) return vec2(max(BOX(0., .16, .44, .16), BOX(.04, .46, .34, .13)), 1.);
  if (h < .82) { q.x = abs(q.x) - .23; return vec2(max(BOX(0., .34, .14, .34), BOX(0., .82, .05, .16)), 0.); } return vec2(max(BOX(0., .27, .27, .27), BOX(0., .6, .2, .05)), 0.);
}
// Which way the surface leans if this grain stood up from it.
vec3 bump(vec2 uv, float here, vec3 t, vec3 b) { return t * (here - texture2D(tGrain, uv + vec2(.012, 0.)).g) + b * (here - texture2D(tGrain, uv + vec2(0., .012)).g); }

// Rind tiles, row over row up from the eaves, on a roof of any shape. Here the paint is not a colour: x tiles along, y rows up, z which cheese the roof is.
void roof(inout vec3 alb, inout vec3 n, inout float sm, inout float ao, vec3 p, float fine, vec4 g) {
  float u = alb.x, v = alb.y, tone = alb.z, id = floor(tone * 50. + .5), r = floor(v), f = v - r, along = u + mod(r, 2.) * .5, i = floor(along), w = along - i - .5, lip = f - 1.3 * w * w; float own = dice(vec2(i, r + id));
  if (lip < 0.) { own = dice(vec2(i + (w > 0. ? .5 : -.5), r - 1. + id)); lip += 1.; w -= sign(w) * .5; }
  float seen = clamp(1.5 - fwidth(v) * 2.2, 0., 1.), edge = smoothstep(0., .17, lip), over = 1. - smoothstep(.66, 1., lip);
  vec3 rind = mix(mix(vec3(.8, .3, .02), vec3(.66, .175, .016), min(tone * 2., 1.)), vec3(.4, .062, .022), max(tone * 2. - 1., 0.)); rind = mix(rind, rind * vec3(1.16, 1.3, 1.5), .6 * smoothstep(.62, 1., own));
  vec3 down = normalize(cross(cross(vec3(0., 1., 0.), n), n)), side = normalize(cross(n, down));
  alb = rind * mix(vec3(.8), vec3((.34 + .66 * edge) * (.62 + .62 * own) * (.5 + .5 * over) * (1. + .55 * (1. - smoothstep(.1, .3, abs(lip - .17))))), seen) * (.78 + .44 * g.r);
  n = normalize(n + (down * (1. - edge) * 1.15 + side * w * 1.1 * edge + side * (own - .5) * .22) * seen);
  if (uPbr > .5) {
    // Same half-tile stagger and curved lip as the painted rows. The UVs
    // run uphill, so the normal's second axis points against down.
    Surface tile = sampleSurface(vec2(u, v) * .125, ROOF_TILE);
    alb *= mix(vec3(1.), clamp(tile.dye / vec3(.706, .33, .096), .44, 1.64), .68);
    n = normalize(n + (side * tile.tilt.x - down * tile.tilt.y) * .84);
    ao *= mix(1., tile.occlusion, .76);
    sm = tile.smoothness;
  }
  // It is cheese, so here and there it has holes.
  vec2 q = vec2(u * .31 + id * .146, v * .3 + id * .062), c = floor(q); float h = dice(c + .5);
  if (h > .52) { vec2 d = (q - c - .5 - (vec2(dice(c + 1.7), dice(c + 3.1)) - .5) * .5) * vec2(1.45, 1.2); float R = .1 + .13 * fract(h * 7.7), l = length(d), in_ = 1. - smoothstep(R - .035, R, l), ring = (1. - smoothstep(R, R + .05, l)) * (1. - in_);
    n = normalize(mix(n, normalize(n - (side * -d.x * sign(1.) + down * d.y) / R * .95), in_)); alb = mix(alb, rind * vec3(.62, .5, .4) * (.35 + .65 * smoothstep(-R, R, -d.y)), in_); alb *= 1. + .5 * ring; ao *= 1. - .4 * in_; }
  // Moss creeps up from the eaves in the damp.
  float moss = smoothstep(.64, .84, g.a * .55 + fine * .3 + .3 * smoothstep(2.2, 0., v)); alb = mix(alb, vec3(.07, .12, .045) * (.6 + fine), moss * .6); sm = mix(mix(.15 + .3 * own, sm, uPbr * .72), .08, moss) * mix(1., edge, seen); ao *= mix(1., .55 + .45 * over, seen);
}
void surface(inout vec3 alb, inout vec3 n, inout float sm, inout float ao, vec3 p) {
  int skin = int(vLook.x * 255. + .5); vec3 a = abs(n); bool top = a.y > .72, side = a.x > a.z; vec2 uv = top ? p.xz : side ? p.zy : p.xy; vec3 t = !top && side ? vec3(0., 0., 1.) : vec3(1., 0., 0.), b = top ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
  if (skin == 36) { uv = vec2(atan(n.x, n.z) * 1.62, p.y); t = normalize(cross(vec3(0., 1., 0.), n)); }             // a round tower: the stones go round it, with no seam where front turns to side
  vec4 g = texture2D(tGrain, uv * .19); float fine = texture2D(tGrain, uv * .83).g, edge = 1. - smoothstep(.86, .99, max(a.x, max(a.y, a.z)));           // edge: a corner that has been taken off
  if (skin == 20) { roof(alb, n, sm, ao, p, fine, g); return; }
  if (skin == 10 || skin == 30 || skin == 36) {                                     // laid stones, and flagstones
    Surface s = masonry(uv * (skin == 30 ? vec2(.13) : vec2(.15, .19)) + .31);
    float deep = smoothstep(.48, .94, s.occlusion);
    n = normalize(n + (t * s.tilt.x + b * s.tilt.y) * (skin == 30 ? .8 : 1.2));
    alb *= s.dye; ao *= s.occlusion; sm = s.smoothness * (.78 + .42 * g.a);
    float moss = smoothstep(.5, .78, g.a * .62 + (1. - deep) * .3 + fine * .2 - .16 * max(p.y, 0.)); alb = mix(alb, vec3(.05, .115, .06) * (.5 + fine), moss * .7);
  } else if (skin == 12) {                                            // one dressed stone: pitted, and pale where its edges are worn
    vec2 q = uv * .47 + .13; float soft = texture2D(tGrain, q).r, chip = smoothstep(.4, .2, texture2D(tGrain, uv * .71 + .37).r); vec2 lean = soft - vec2(texture2D(tGrain, q + vec2(.014, 0.)).r, texture2D(tGrain, q + vec2(0., .014)).r);
    n = normalize(n + (t * lean.x + b * lean.y) * 2.4); alb *= (.8 + .38 * soft) * (1. - .17 * chip) * (1. + .65 * edge * (.6 + .6 * soft)); alb = mix(alb, alb * vec3(.86, .93, 1.1), g.a * .6);
    alb = mix(alb, vec3(.055, .12, .06), .5 * smoothstep(.62, .84, g.r * .62 + fine * .2 + (top ? .1 : 0.) - .1 * p.y)); sm *= .7 + .5 * g.a;
  } else if (skin == 14) {                                            // lime plaster. Where it has come off, the stones behind it show
    float gone = g.a * .72 + texture2D(tGrain, uv * .47).r * .34 + .26 * smoothstep(1.75, .9, p.y), k = smoothstep(.93, .955, gone), rim = smoothstep(.86, .93, gone) * (1. - k); float run = texture2D(tGrain, vec2(uv.y * .13, uv.x * .7)).b;
    alb *= (.8 + .34 * g.r) * (.86 + .24 * run); alb *= mix(vec3(1.), vec3(.74, .7, .8), smoothstep(1.7, .85, p.y) * (.4 + .6 * run)); n = normalize(n + bump(uv * .83, fine, t, b) * .7); alb *= 1. + .3 * rim;
    if (k > 0.) {
      Surface s = masonry(uv * vec2(.19, .24) + .31);
      alb = mix(alb, vec3(.24, .18, .29) * s.dye, k);
      n = normalize(n + (t * s.tilt.x + b * s.tilt.y) * 1.1 * k);
      ao *= mix(1., s.occlusion * smoothstep(.93, 1.02, gone + .02), k * .6);
    }
  } else if (skin == 16 || skin == 18) {                              // wood. 16: the grain runs upward, 18: along
    bool vertical = (skin == 16) != top;
    vec2 w = vertical ? uv.yx : uv;
    if (uPbr > .5) {
      Surface s = sampleSurface(w * vec2(.32, .53), TIMBER);
      vec2 tilt = vertical ? s.tilt.yx : s.tilt.xy;
      alb *= woodTint(s.dye) * (.87 + .28 * g.r) * (1. + vec3(.31, .17, .07) * edge);
      n = normalize(n + (t * tilt.x + b * tilt.y) * 1.3);
      sm = s.smoothness; ao *= s.occlusion;
    } else {
      w += .02 * (g.rg - .5); float s = texture2D(tGrain, w * vec2(.2, 1.25)).b, s2 = texture2D(tGrain, w * vec2(.2, 1.25) + vec2(0., .02)).b, crack = smoothstep(.36, .24, texture2D(tGrain, w * vec2(.11, .72) + .4).b);
      alb *= (.52 + .92 * s) * (.82 + .36 * g.r) * (1. - .55 * crack); alb = mix(alb, alb * vec3(1.35, 1.2, 1.05) + vec3(.012, .008, .006), edge * (.35 + .65 * s)); n = normalize(n + (skin == 16 ? t : b) * (s - s2) * 1.1); sm = .14 + .26 * s;
    }
  } else if (skin == 22) {                                            // garden soil
    alb *= .45 + 1.1 * fine * (.5 + g.r); n = normalize(n + bump(uv * .83, fine, t, b) * 3.); sm = .1;
  } else if (skin == 24) {                                            // leaves: the third byte is how far the wind moves them
    alb *= .82 + .36 * fine; sm = .2;
  } else if (skin == 34) {                                            // the inside of a bush: leaves too deep to be worth building
    Surface s = masonry(uv * vec2(.92, 1.2) + .17);
    alb *= .26 + .72 * s.dye.g;
    n = normalize(n + (t * s.tilt.x + b * s.tilt.y) * 1.3 - b * .15);
    ao *= s.occlusion; sm = .2;
  } else if (skin == 26) {                                            // cheese rind and clay: waxy, a little uneven
    alb *= (.8 + .36 * g.r) * (1. + .3 * edge); n = normalize(n + bump(uv * .83, fine, t, b) * .5);
    if (uPbr > .5 && sm > .48) {
      Surface s = sampleSurface(uv * 1.18, CHEESE);
      alb *= clamp(s.dye / vec3(.88, .55, .16), .22, 1.34);
      n = normalize(n + t * s.tilt.x + b * s.tilt.y);
      sm = s.smoothness; ao *= s.occlusion;
    }
  } else if (skin == 28) alb *= (.8 + .34 * g.r) * (.88 + .22 * fine);     // cloth
  else if (skin == 32) {                                              // the dark country outside: a meadow, and a cart track that winds past the south wall
    // Blades run up the picture in two sizes and lean this way and that with the ground.
    float far = texture2D(tGrain, p.xz * .021).r, near = texture2D(tGrain, p.xz * .093).r; vec2 w = p.xz + (near - .5) * vec2(.8, .5);
    float blade = texture2D(tGrain, vec2(w.y * .71, w.x * .25)).b, tip = texture2D(tGrain, vec2(w.y * 1.23 + .3, w.x * .43 + .6)).b, calm = clamp(1.25 - fwidth(p.x) * 16., .12, 1.), tuft = mix(.42, smoothstep(.3, .7, blade * .6 + tip * .4), calm);      // from high above it is one quiet green
    alb *= (.55 + .9 * far) * (.5 + .9 * near) * (.36 + 1.15 * tuft); alb = mix(alb, alb * vec3(1.35, 1.25, .72), smoothstep(.3, .7, far * .6 + tuft * .4) * .7); n = normalize(n + vec3(blade - tip, 0., tuft - .5) * .8 * calm);
    // Two ruts, and grass between them.
    float off = p.z - 27.4 - 1.7 * sin(p.x * .17 + .6), lane = smoothstep(1.3, .8, abs(off) + .6 * (near - .5) + .5 * (fine - .5)), rut = smoothstep(.26, .1, abs(abs(off) - .48)), mid = lane * (1. - smoothstep(.1, .3, abs(off) + .3 * (fine - .5)));
    alb = mix(alb, vec3(.17, .11, .105) * (.55 + .8 * fine) * (.7 + .5 * near) * (1. - .45 * rut), lane - mid * .75);
    // Flowers with five petals, one here and one there. They fade before they get too small to draw.
    vec2 q = mat2(.8, .6, -.6, .8) * p.xz * .95, c = floor(q), d = fract(q) - .5 - (vec2(dice(c + 1.7), dice(c + 3.1)) - .5) * .6; float h = dice(c), l = length(d), small = clamp(1.3 - fwidth(q.x) * 14., 0., 1.), petal = 1. - smoothstep(-.012, .012, l - .046 - .02 * cos(atan(d.y, d.x + 1e-5) * 5. + h * 40.));
    alb = mix(alb, l < .017 ? vec3(.9, .6, .12) : (h > .86 ? vec3(.86, .5, .62) : vec3(.7, .66, .88)), step(.66, h) * petal * (1. - lane) * small); sm = .08;
  }
  else {                                                              // plain paint, and the traps and wheels of batch.js
    if (alb.r < .3 && alb.b < alb.r * 1.4 && sm > .12 && vLook.y < .5) { vec2 w = top || a.y > .4 ? uv.yx : uv; alb *= .6 + .84 * texture2D(tGrain, (top ? w : w.yx) * vec2(.5, 1.1)).b; }
    alb *= .82 + .36 * g.r; n = normalize(n + (fine - .5) * .13 * (t + b));
  }
  // Rain and boots darken the foot of every wall.
  alb *= mix(1., .6 + .4 * smoothstep(0., .8, p.y + g.r * .5), step(a.y, .6) * step(vLook.y, .5));
}
`;
const BODY = `
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), p = vWP;
  if (vLook.x > .9 && alb.r > 5.5) {          // a shop window. Nothing behind it is built: boards and shelves, goods, a lamp and what lies right behind the glass are each drawn at a depth of their own
    float pack = floor(alb.b), own = floor(fract(alb.b) * 64. + .5) / 64., wide = mod(pack, 64.) * .05, tall = floor(pack / 64.) * .05; bool side = abs(n.x) > abs(n.z); vec3 v = normalize(cameraPosition - p), t = side ? vec3(0., 0., -sign(n.x)) : vec3(sign(n.z), 0., 0.);
    vec2 q = vec2(alb.r - 6., alb.g) * vec2(wide, tall), d = -vec2(dot(v, t), v.y) / max(dot(v, n), .3); float aa = max(fwidth(q.x), fwidth(q.y)) * .7 + .0015;
    vec2 back = q + d * .55, hang = vec2(wide * (.34 + .32 * own), tall * .84), e = back - hang; float lamp = exp(-dot(e, e) * 5.), plank = abs(fract(back.x * 5.5) - .5);
    vec3 room = mix(vec3(.95, .36, .075), vec3(1.3, .74, .27), lamp) * (.62 + 1.25 * lamp) * (.76 + .24 * smoothstep(0., .06 + aa * 6., plank)); room *= 1. - .4 * smoothstep(.02, .4, max(abs(back.x - wide * .5) - wide * .5, abs(back.y - tall * .5) - tall * .5));
    for (int i = 0; i < 2; i++) { vec2 g = q + d * .42 - vec2(.03, tall * (.3 + .36 * float(i))), w = goods(g, .19, own + float(i) * .37, aa); room = mix(room, room * vec3(.16, .1, .1) + vec3(.1, .036, .004) * w.y, w.x); room *= 1. - .86 * IN(abs(g.y + .014) - .014); }
    vec2 g = q + d * .1 - vec2(.09, .01), w = goods(g, .29, own * 3., aa); room = mix(room, vec3(.035, .011, .006) + vec3(.34, .13, .016) * w.y * smoothstep(-.02, .24, g.y) * (.5 + lamp), w.x * step(-.012, g.y));
    e = q + d * .3 - hang; room += vec3(1.9, 1.15, .48) * exp(-dot(e, e) * 300.) + vec3(.5, .24, .07) * exp(-dot(e, e) * 34.);
    c = uWindow * room * 1.6 * (.82 + .36 * own) + mirror(reflect(-v, n), .1, 0.) * bend(vec3(.05), max(dot(n, v), 0.), 1.);
  } else if (vLook.x > .9 && alb.r > 3.5) {   // a leaded window: its paint says where on the pane this is, and which window
    vec2 q = vec2(alb.r - 4., alb.g); float own = floor(alb.b * 256. + .5) / 256.; bool side = abs(n.x) > abs(n.z); vec3 v = normalize(cameraPosition - p), t = side ? vec3(0., 0., -sign(n.x)) : vec3(sign(n.z), 0., 0.);
    // The room lies behind the glass, so what is in it slides as you pass: a lamp on a table, a warm wall, curtains drawn back.
    vec2 back = q - vec2(dot(v, t), v.y) / max(dot(v, n), .3) * .3, to = back - vec2(.5 + (own - .5) * .4, -.02 - .1 * own); float lamp = exp(-dot(to * vec2(1.5, 1.2), to * vec2(1.5, 1.2)) * 6.), hem = min(q.x, 1. - q.x) + .035 * sin(q.y * 7. + own * 9.), drape = 1. - smoothstep(.11, .17, hem - .09 * q.y);
    vec2 m = vec2(side ? p.z : p.x, p.y) * 4.6, k = abs(fract(vec2(m.x + m.y, m.x - m.y)) - .5), w = fwidth(m) + .001; float wide = .055 + w.x + w.y, lead = smoothstep(.5 - wide, .5 - wide * .35, max(k.x, k.y)) * clamp(1.4 - (w.x + w.y) * 1.9, 0., 1.);
    float tint = dice(floor(vec2(m.x + m.y, m.x - m.y)) + own); vec3 room = mix(vec3(1., .5, .15), vec3(1.06, .86, .5), lamp) * (.62 + 2.1 * lamp + .25 * q.y) * (.84 + .32 * tint); room = mix(room, room * vec3(.95, .34, .2) * (.7 + .3 * sin(q.x * 70.)), drape * .8);
    c = uWindow * room * (1. - .86 * lead) * (.85 + .3 * own) * smoothstep(0., .05, min(q.y, 1. - q.y) + .015) + mirror(reflect(-v, n), .1, 0.) * bend(vec3(.05), max(dot(n, v), 0.), 1.);
  } else if (vLook.x > .9) {                  // anything else with a lamp in it: its paint is stored 1 higher
    vec3 v = normalize(cameraPosition - p); c = uWindow * max(alb - 1., 0.) * 1.9 * (.72 + .5 * texture2D(tGrain, p.xy * .2 + p.zz * .17).r) + mirror(reflect(-v, n), .1, 0.) * bend(vec3(.04), max(dot(n, v), 0.), 1.);
  } else {
    float sm = vLook.z, me = vLook.y, ao = vLook.w, glow = vLook.x > .13 ? vLook.x : 0.; surface(alb, n, sm, ao, p); bool leafy = abs(vLook.x * 255. - 24.) < .5 || abs(vLook.x * 255. - 34.) < .5;
    // Past the edge of the baked pictures and the shadow map there is only open sky and moonlight.
    float past = abs(vLook.x * 255. - 32.) < .5 ? smoothstep(-1.5, 0., max(abs(p.x - uBox.x - .5 / uBox.z) - .5 / uBox.z, abs(p.z - uBox.y - .5 / uBox.w) - .5 / uBox.w)) : 0., open = ao * mix(opening(p, normalize(vWN)), 1., past);
    float key = mix(moonlight() * (leafy ? 1. : smoothstep(-.02, .22, dot(normalize(vWN), uMoonDir))), 1., past); c = lightUp(alb, n, p, sm, me, open, key, 0.) + alb * glow * 2.;
    float hot = max(c.r, max(c.g, c.b)); if (hot > 1.3) c *= (1.3 + (hot - 1.3) / (1. + (hot - 1.3) * .7)) / hot;         // gold glints, it does not glare
    if (leafy) {                              // light comes through a leaf, green and soft: moon from behind, and any lantern near by
      float sky; vec3 v = normalize(cameraPosition - p); vec4 lamp = lantern(p, n, sky); c += alb * vec3(1.05, 1.2, .5) * (uMoon * key * .34 * pow(max(dot(-v, uMoonDir) * .5 + .5, 0.), 1.5) + uLamp * min(lamp.w, 1.2) * .5 * (1. - .7 * morning(p))) * (.35 + .65 * ao); c = below(c);
    }
    // The wind-bent pines behind the gate share the haze of the first
    // ridge. Leave the dark road below them clear for approaching eyes.
    float passAir = smoothstep(23., 42., -p.z) * smoothstep(3.4, 7.1, p.y);
    c = mix(c, uHaze * (.61 + .18 * n.y) + uMist * .23, .42 * passAir);
  }`;
// A light night breeze: leaves lean with slow gusts that cross the town, and flutter at their tips. Leaves carry how far they move in the third byte of `look`.
const SWAY = `#include <begin_vertex>
  if (abs(look.x * 255. - 24.) < .5) {
    float gust = sin(uTime * .8 + position.x * .32 + position.z * .45) * .6 + sin(uTime * 1.9 + position.x * .9 - position.z * .6) * .4, flick = sin(uTime * 4.6 + dot(position, vec3(7., 9., 5.)));
    transformed += vec3(gust * .075 + flick * .014, -abs(gust) * .018 + flick * .009, gust * .03 + flick * .012) * look.z;
  }`;
export function town(o = {}) {
  const m = material('town', { vertex: 'uniform float uTime;', pars: PARS, body: BODY, uniforms: PBR }, { vertexColors: true, ...o }), before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', SWAY); }; return m;
}
// Banners: cloth with a picture on it, lit like everything else, that swings from its top edge. color.r is how far each corner may swing.
export function banner(map, o = {}) {
  const m = material('banner', { vertex: 'uniform float uTime; attribute float hang;', body: `
  #include <map_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), p = vWP; n *= dot(n, cameraPosition - p) < 0. ? -1. : 1.; float weave = texture2D(tGrain, p.xy * 1.9).g; float gold = smoothstep(.25, .45, alb.r - alb.b);
  // The same draw has the garlands over the street. The first byte of look is 40 for a banner, 90 for pennants and their cord, 255 for a bulb, and the second says which colour.
  float hue = vLook.y * 5.; if (vLook.x > .3) { gold = 0.; alb = hue < .5 ? vec3(.55, .05, .07) : hue < 1.5 ? vec3(.02, .27, .31) : hue < 2.5 ? vec3(.8, .42, .04) : hue < 3.5 ? vec3(.62, .54, .45) : vec3(.03, .02, .035); } alb *= .8 + .3 * weave;
  if (vLook.x > .9) c = uWindow * (hue < 1.5 ? vec3(1.9, .98, .32) : vec3(1.7, .62, .2)) * (.85 + .15 * sin(uTime * 1.6 + p.x * 9. + p.z * 7.));
  else c = lightUp(alb, n, p, mix(.2, .6, gold), 0., opening(p, n), moonlight(), 0.) + alb * uMoon * .1;` }, { map, ...o }), before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float swing = sin(uTime * 1.3 + position.x * .7 + hang * 2.2) * .5 + sin(uTime * 2.9 + position.x * 1.3 - hang * 3.) * .22; transformed.z += (swing * .16 + .05) * hang * hang; transformed.x += swing * .03 * hang;`); }; return m;
}
