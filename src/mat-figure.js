// People and cats: fur, cloth, gold, eyes and helmets, shaped by the moon on one side and lanterns on the other.
// They are lit apart from the town, a little kinder, so they always read against the street. Three things do that, for dark and for light fighters alike:
//   value   the street keeps to the middle of the scale. Bella and Indy stay well below it, Poms and cats well above, and lanterns tint them but never burn them out
//   edge    whatever the ground under him is not. On moonlit stone a dark line closes the outline, in the shade a cold bright one does. A pale rim on pale stone would be neither
//   ground  everybody gets darker toward the feet, where the shade of shadows.js takes over
//
// One shader for the sculpted characters and for finished models. A sculpted one says what each corner is made of in `look`; a model brings maps
// instead: colour, and one packed picture with openness in red, roughness in green and metal in blue, on whichever UV set the file says, and
// a normal map if it has one. Smoothness is also how this shader knows a surface: up to 0.2 is fur, about 0.44 is cloth, above 0.6 is polished,
// and exactly 0.51 is a cape that hangs loose.
import * as T from 'three';
import { material } from './light.js';
import { SHOW } from './mat-street.js';
import { RIM, LAMP_ON } from './sky.js';

// Actors use values above white for hit strength, a blink and an open mouth.
// A skinned model supplies its own expressions, and receives the flash via uHit.
const VERTEX = 'varying float vHit; varying vec2 vFace; uniform float uTime, uHit;';
const TINT = `vHit = uHit; vFace = vec2(0.);
  #ifdef USE_INSTANCING_COLOR
    vHit = clamp(instanceColor.r - 1., 0., 1.);
    vFace = clamp(instanceColor.gb - (1. + vHit), 0., 1.);
    vColor.rgb = color * min(instanceColor.rgb, vec3(1.));
  #endif
  #ifdef position
    if (look.z > .995) {
      float x = (look.x - .5) * 2.4;
      bPosition.y = mix(position.y, .253 + .032 * (1. - x * x), .88 * vFace.x);
      bPosition.z -= .01 * vFace.x;
    } else if (look.z > .965) {
      bPosition.y -= .037 * vFace.y * (1. - smoothstep(.12, .55, look.w));
    }
    // Only batch.js lets a corner be moved. Loose cloth stirs more the further it is from the neck, in and out from the body.
    // Metal byte 147 is the embroidered velvet panel (characters.js).
    float loose = max(step(.495, look.z) * step(look.z, .525), 1. - step(.5, abs(255. * look.y - 147.)));
    float hang = clamp(-position.y * 1.9, 0., 1.), gust = uTime * 3.3 + instanceMatrix[3].x * 1.9 + instanceMatrix[3].z * 1.3;
    bPosition += normalize(vec3(position.x, 0., position.z - .121)) * (loose * hang * hang * (.028 * sin(gust + position.x * 8.) + .014 * sin(gust * 2.1 - position.y * 13. + position.x * 5.)));
  #endif`;
const PARS = `uniform vec4 sBoom; uniform vec2 sBoomTo;
varying float vHit; varying vec2 vFace; uniform vec3 uRim, uOn, uFur; uniform float uHero, uLift, uGrain;
#ifdef USE_ROUGHNESSMAP
  uniform sampler2D roughnessMap;
#endif
#ifdef USE_NORMALMAP
  uniform sampler2D normalMap; uniform vec2 normalScale;
  // Lean a normal the way the map says. The map's own axes come from how the picture runs across the screen, so a model needs no tangents.
  vec3 leaned(vec3 n, vec3 p, vec2 uv, vec3 m) {
    vec3 a = cross(dFdy(p), n), b = cross(n, dFdx(p)); vec2 s = dFdx(uv), t = dFdy(uv); vec3 x = a * s.x + b * t.x, y = a * s.y + b * t.y; float k = max(dot(x, x), dot(y, y));
    return k > 0. ? normalize((x * m.x + y * m.y) * inversesqrt(k) + n * m.z) : n;
  }
#endif

// The iris is shaded by the upper lid. Light comes through its lower crescent,
// and two small reflections sit on the curved surface in front of the pupil.
// These distances are in eye radii. Filter each edge down to a fraction of a pixel.
float disc(vec2 p, float radius, float px) {
  return 1. - smoothstep(radius - px, radius + px, length(p));
}
vec3 eyeColor(vec2 p, vec3 iris, vec3 n, vec3 viewDir) {
  float px = clamp(length(fwidth(p)) * .4, .012, .35);
  vec3 ink = vec3(.016, .009, .024);
  vec2 q = p - vec2(-sign(vLP.x) * .06, .025);
  float lower = 1. - smoothstep(-.82, .36, q.y);
  vec3 pigment = iris * (.13 + .98 * lower) + vec3(.028, .012, .024);
  pigment += iris * (.22 + .36 * lower) * disc(q + vec2(0., .1), .65, .12);
  vec3 white = mix(vec3(.96, .9, .78), vec3(.24, .16, .21), smoothstep(-.3, .76, p.y));
  vec3 c = mix(white, ink, disc(q * vec2(1.04, .96), .88, px));
  c = mix(c, pigment, disc(q * vec2(1.04, .96), .82, px));
  vec3 pupil = vec3(.013, .008, .021) + vec3(.065, .064, .108) * smoothstep(.05, .63, q.y);
  vec2 centre = q - vec2(0., .105);
  // The cats keep a tall oval pupil, even under the green racing goggles.
  if (abs(uHero - .2) < .01) centre *= vec2(1.29, .96);
  c = mix(c, pupil, disc(centre, .62, px));
  c += vec3(.055, .074, .12) * smoothstep(.24, .53, p.y) * disc(q, .76, px);
  vec2 spot = q - vec2(-.27, .34);
  c = mix(c, vec3(1.42), disc(spot, .205, px));
  c += vec3(1., .99, .88) * disc(spot - vec2(.32, .065), .082, px);
  c += vec3(1., .83, .6) * disc(q - vec2(.39, -.38), .087, px);
  c += .2 * uShine * pow(max(dot(n, normalize(viewDir + uMoonDir)), 0.), 96.);
  return mix(ink, c, disc(p + vec2(0., .022), .93, px) * (1. - smoothstep(.35, .86, vFace.x)));
}

// Two short curls share the crease below the nose. Painting them on the fur
// keeps the smile attached even when the head pitches well back for a bark.
vec3 smile(vec2 p, vec3 fur) {
  float px = clamp(length(fwidth(p)) * .37, .014, .39);
  p.x = abs(p.x);
  float t = clamp(p.x / .46, 0., 1.);
  vec2 lip = vec2(t * .46, mix(-.065, -.015, t) - .145 * (4. * t * (1. - t)));
  float line = max(disc(p - lip, .049, px), disc(vec2(p.x, min(0., p.y + .065)), .035, px) * step(p.y, .42));
  float dots = disc(p - vec2(.4, .17), .044, px) + disc(p - vec2(.58, .085), .038, px) + disc(p - vec2(.56, .29), .034, px);
  vec3 ink = vec3(.012, .005, .015);
  if (vFace.y > .01) {
    float gape = .31 * vFace.y;
    vec2 under = vec2(p.x * .92, p.y + .11 + gape);
    float open = disc(under, gape, px);
    vec3 tongue = mix(vec3(.32, .018, .065), vec3(.95, .16, .24), smoothstep(-.32, -.08, under.y));
    vec3 mouth = mix(ink, tongue, disc(under + vec2(0., gape), gape * .73, px));
    fur = mix(fur, mouth, open);
  }
  return mix(fur, ink, max(line, .82 * min(1., dots)));
}
// The cloth under a crest uses the very same mesh, including its bends and
// wind. The drawing is in the two coordinates of that panel. Its alpha is
// the fraction of each pixel covered by gold thread.
vec4 embroidery(vec2 p) {
  float px = clamp(length(fwidth(p)) * .4, .008, .3), x = abs(p.x);
  float d, cut = 0., stone = 0., shine_ = 0.;
  vec3 gold = mix(vec3(.93, .36, .024), vec3(1., .79, .25), smoothstep(-.68, .47, p.y));
  if (uHero > .9) {
    // Bella's three pearls, ruby, and the curved binding below the crown.
    float y = p.y + .09 * (1. - x * x);
    float peak = max(.76 - 2.08 * x, x * 1.26 - .39);
    d = max(max(x - .63 - .2 * y, -.58 - y), y - peak);
    d = min(d, min(length(p - vec2(0., .72)), length(vec2(x, p.y) - vec2(.748, .505))) - .111);
    cut = 1. - smoothstep(.013, .032 + px, abs(y + .398));
    stone = 1. - smoothstep(.17 - px, .17 + px, x + abs(y + .071) * .67);
    shine_ = disc(p - vec2(-.036, -.09), .041, px);
  } else if (uHero > .5) {
    // The three holes in Indy's cheddar and the cut across its rind.
    p.x = -p.x;
    d = max(max(x - .78, -.57 - p.y), max(p.y - .22 - .578 * p.x, p.y - 1.24 + 1.18 * p.x));
    float holes = min(length(p - vec2(.375, -.284)) - .132, length(p + vec2(.325, .365)) - .097);
    d = max(d, -min(holes, length(p - vec2(.078, -.067)) - .081));
    cut = 1. - smoothstep(.016, .037 + px, abs(p.y + .19 - .213 * p.x));
  } else {
    // A compass star with a blue centre on each guard's cloak.
    vec2 a = abs(p);
    d = max(a.x, a.y) + 2.1 * min(a.x, a.y) - .845;
    d = min(d, abs(a.x - a.y) + .38 * (a.x + a.y) - .35);
    stone = disc(p, .18, px);
    shine_ = disc(p - vec2(-.06, .06), .045, px);
    gold = mix(gold, vec3(1., .95, .78), .38);
  }
  gold = mix(gold, vec3(1., .93, .52), smoothstep(-.072 - px, -.02, d) * .82);
  gold = mix(gold, vec3(.4, .082, .013), cut);
  gold = mix(gold, uHero > .9 ? vec3(.84, .008, .046) : vec3(.056, .25, .87), stone);
  return vec4(mix(gold, vec3(1.), shine_), 1. - smoothstep(-px, px, d));
}

`;
const BODY = `
  #include <map_fragment>
  #include <color_fragment>
  vec3 alb = diffuseColor.rgb, n = normalize(vWN), v = normalize(cameraPosition - vWP), l = uMoonDir; float me = vLook.y, sm = vLook.z, ao = vLook.w, k = morning(vWP), open_;
  #ifdef DOUBLE_SIDED
    n *= gl_FrontFacing ? 1. : -1.;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vec4 orm = texture2D(roughnessMap, vRoughnessMapUv); ao *= orm.r; sm = 1. - orm.g; me = orm.b;
  #endif
  #ifdef USE_NORMALMAP
    vec3 dent = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.; n = leaned(n, vWP, vNormalMapUv, vec3(dent.xy * normalScale, dent.z));
  #endif
  if (vLook.z > .995) {
    c = eyeColor((vLook.xw - .5) * 2.4, alb, n, v);
  } else {
  bool muzzle = vLook.z > .965;
  float emit = vLook.x;
  if (muzzle) { sm = .12; ao = 1.; emit = .093; }
  if (vLook.z > .73 && abs(255. * vLook.y - 147.) < .5) {
    vec4 mark = embroidery(vLook.xw * 2. - 1.);
    alb = mix(alb, mark.rgb, mark.a);
    me = mark.a * .55; sm = mix(.51, .74, mark.a); ao = 1.; emit = mark.a * .23;
  }
  // Fur is drawn in fine strands that run down from the crown of the head, a little wavy and in clumps. The sheet is read at a sharpness worked out here, because the angle jumps where a full turn ends.
  vec3 at = vLP * uGrain; float soft_ = (1. - me) * (1. - smoothstep(.55, .7, sm)), fur = (1. - me) * (1. - smoothstep(.18, .32, sm)), cloth = soft_ - fur; vec4 spots = texture2D(tGrain, vec2(at.x + at.z * .7, at.y * .5) * 2.4);
  float fuzz = spots.g - .5, clump = spots.r - .5;
  vec2 fibers = vec2(at.y * 2.2, atan(at.x, at.z + .0001) * .95493);
  float span = length(fwidth(at)) * max(122. / (length(at.xz) + .02), 282.);
  // On a swept lock the roughness byte records distance across the lock.
  // Follow the curve right to the tip, then let the mip chain take over.
  if (vLook.z > .006 && vLook.z < .105) {
    float across = (vLook.z * 255. - 3.) / 22.;
    fibers = vec2((at.y - abs(at.x)) * .67, across * .46 + .23 * at.z);
    span = length(fwidth(fibers)) * 106.;
  }
  fibers += vec2(clump * .16, clump * .056);
  float strand = textureLod(tGrain, fibers, log2(max(span, .01))).b - .5;
  n = normalize(n + vec3(strand * .7 + fuzz * .2, fuzz * .2, -strand * .5) * .3 * fur);
  alb *= 1. + (clump * .21 + fuzz * .18) * cloth;
  alb *= (1. + (strand * .51 + clump * .31 + fuzz * .13) * fur) * mix(vec3(1.), uFur, fur);
  // One shadow for everything: the town's, everyone else's, and what her own head throws on her cape.
  float still = townShadow(), both = min(still, castShadow());
  float sh = mix(.36, 1., both), nv = max(dot(n, v), .02), nl = dot(n, l), up = n.y * .5 + .5, shut = ao * mix(.42, 1., smoothstep(-.02, .5, vWP.y)), rough = max(.14, 1. - sm);
  vec4 lamp = lantern(vWP, vec3(0.), open_); float lit = min(lamp.w, 1.1) * (1. - .75 * k), nk = dot(n, lamp.xyz);
  // Cats and Poms get more of the night's light than Bella, so that they come out lighter than the street they run on, and she darker. The town may dim round the fight; nobody in it does.
  float lift = mix(uLift, 1., k) * sqrt(max(1., stage(vWP.xz))); vec3 sky = mix(uFig, uFig2, k) * lift, moon = mix(uFigMoon, uFigMoon2, k) * lift, lampc = mix(uOn, vec3(1., .86, .7), .25);
  // Light creeps round soft things and stops short on hard ones, and turns to shade along a clear line.
  float wrap = mix(.08, .3, soft_), day = clamp((nl + wrap) / (1. + wrap), 0., 1.); day = mix(day, day * day * (3. - 2. * day), .7);
  vec3 body = alb * (1. - me * .84), key = moon * 2.35 * sh * day * mix(.6, 1., ao), fill = sky * mix(.15, .5, up) * shut, warm = lampc * lit * smoothstep(-.35, 1., nk) * 1.7 / (1. + 1.9 * lum(alb)) * mix(.5, 1., ao);
  // The lit street throws lantern light back up under chins, arms and capes.
  vec3 bounce = lampc * (.04 + .24 * lit) * (1. - up) * mix(.35, 1., ao); warm *= mix(1., .4, uHero * fur); bounce *= mix(1., .55, uHero * fur);
  c = body * (key + fill + warm + bounce);
  // Gold is gold from every side, also from behind, where all it could mirror is the night.
  c += alb * me * (sky * (.25 + .6 * up) + moon * (.25 + .5 * sh) + lampc * .3 * lit) * mix(vec3(1.), vec3(1.25, 1.02, .72), step(alb.b * 1.6, alb.r)) * mix(.5, 1., ao);
  // A wide bank of skylight beside the camera. Give dark fur a soft reflected lobe even
  // when the moon is behind it. Leave the roots dark and the pupils completely alone.
  float velvet = fur * smoothstep(.35, .75, uHero);
  vec3 bank = normalize(v + vec3(-.65, .48, .06));
  float softKey = smoothstep(-.25, .95, dot(n, bank));
  vec3 plum = mix(vec3(.76, .56, .87), vec3(.92, .75, .96), softKey);
  c += velvet * plum * (.053 + .065 * softKey + .028 * up) * mix(.22, 1., shut * shut)
    * (1. + strand * .44 + clump * .16) * mix(1., .76, k);
  // On black coats most of a lantern's colour comes from the tips of the
  // hairs. Sweep the warm band across the cheek as the lamp goes by.
  float tips = smoothstep(.04, .93, nk + strand * .23) * (.42 + .58 * (1. - nv));
  c += vec3(1., .425, .16) * velvet * lit * shut * (.021 + .39 * tips);
  // Broad nap on the satin folds, with narrow threads visible up close.
  float silk = smoothstep(.15, .84, 1. - nv) * smoothstep(-.45, .84, n.y);
  c += alb * cloth * (.07 + .1 * uHero + silk * .23) * uRimK * ao;
  vec3 f0 = mix(vec3(.045), alb, me), h = normalize(l + v), hl = normalize(lamp.xyz + v), t = normalize(vec3(.001, 1., 0.) - n * n.y);
  // A band of moonlight lies across the strands, as on combed hair. Satin takes a broader one along its folds.
  float lie = dot(normalize(t + n * (strand * .55 - .1)), h), comb = pow(max(0., 1. - lie * lie), 22.) * smoothstep(-.1, .55, nl) * sh * ao, gloss = pow(max(dot(n, h), 0.), 16.) * sh * ao;
  c += (fur * comb * (alb * .87 + .055 * uHero) + cloth * gloss * (alb * .63 + .026)) * moon * 1.25;
  float away = 1. - nv; c += soft_ * away * away * away * (alb * 1.5 + .02) * (sky * up + moon * sh) * shut;
  vec3 glint = f0 * uShine * shine(max(dot(n, h), 0.), max(dot(l, h), 0.), rough) * max(nl, 0.) * sh * 1.5 + f0 * lampc * shine(max(dot(n, hl), 0.), max(dot(lamp.xyz, hl), 0.), rough) * max(nk, 0.) * lit * 2.8;
  if (sm > .5) glint += mirror(reflect(-v, n), rough, .35 + .65 * min(1., lit)) * bend(f0, nv, sm) * mix(.3, 1., shut) * 1.35 * (1. - soft_);
  // Cast metal picks up a broken band of warm windows below a cool sky.
  // Soften both banks of the reflection as a buckle shrinks on screen.
  if (me > .45 && vLook.y > .45) {
    vec3 r = reflect(-v, n);
    float y = r.y + .085 * r.x, px = min(.33, fwidth(y));
    float skyline = smoothstep(-.13 - px, .08 + px, y);
    float windows = (1. - smoothstep(.02, .17 + px, abs(y + .2))) * (.5 + .5 * r.x);
    float gold = smoothstep(.11, .46, alb.r - alb.b);
    float softbox = pow(max(0., dot(r, vec3(-.49, .65, .58))), 14.);
    c *= mix(.63, .97, skyline);
    vec3 metal = mix(vec3(.68, .82, 1.), vec3(1., .84, .48), gold);
    glint += (.54 * windows * vec3(1., .75, .45) + .52 * softbox * metal)
      * (alb * .64 + .36) * (.28 + .72 * ao);
    // Brushed steel. A dark line of roofs separates the silver sky from
    // reflected windows. Keep some blue in the brightest part of the dome.
    if (abs(255. * vLook.z - 168.) < .5) {
      float seam = y + .085 * r.z + .06 * r.x;
      float roof = smoothstep(.025, .16 + px, abs(seam + .095));
      float strip = 1. - smoothstep(.015, .08 + px, abs(seam - .17));
      c *= mix(vec3(.54, .51, .61), vec3(.61, .76, .94), skyline) * (.61 + .39 * roof);
      glint *= mix(vec3(.52, .59, .68), vec3(.79, .86, .99), gold);
      glint += vec3(.58, .83, 1.) * strip * (.15 + .21 * r.x * r.x) * ao;
    }
  }
  // The edge decides whether somebody reads, and what he stands on decides which edge that is. on_: 1 on bright stone, 0 in the shade. On bright stone everybody is closed by a dark line, and the moon
  // only touches what faces it. In the shade the line turns bright, for dark heroes all the way round, and their black fur holds a little more of the sky, so that they are lighter than the ground there.
  float on_ = smoothstep(.55, 1.1, lum(uShade + uMoon * still) * open_ * stage(vWP.xz) + 1.6 * lit) * (1. - k);
  float edge = smoothstep(mix(.6, .52, uHero), mix(.74, .67, uHero), away) * mix(.4 + .6 * open_, 1., (1. - on_) * uHero) * mix(.3, 1., ao), side = smoothstep(-.15, .5, dot(n, normalize(vec3(l.x * .9, .55, -.6)))) * smoothstep(-.6, .1, n.y), flame = smoothstep(.05, .7, nk) * lit, pale = 1. - smoothstep(.12, .6, uHero), rim_ = mix(edge * mix(side, 1., .85 * uHero), side * mix(.5 * smoothstep(.3, .46, away) * (1. - smoothstep(.5, .64, away)), edge, pale), on_);
  c += sky * vec3(.98, .84, 1.08) * (.11 * uHero * fur * (1. - on_) * (1. - pale) * mix(.6, 1., up) * mix(.6, 1., ao));
  c *= 1. - mix(mix(.4, .86, on_), mix(.3, .84, on_), pale) * smoothstep(mix(.42, .5, pale), mix(.8, .86, pale), away) * (1. - side * (1. - .75 * on_)) * (1. - .5 * min(1., flame)) * mix(soft_, 1., pale);
  // Black fur in full moonlight comes out the very colour of moonlit stone, feather by feather. So on bright ground it keeps less of the moon.
  c *= 1. - vec3(.24, .22, .2) * (velvet * on_);
  c += (alb * .8 + .05) * pale * soft_ * smoothstep(.4, .78, away) * (sky * .75 + moon * .55) * mix(.45, 1., ao) * side;
  c += mix(uRim, vec3(.7, .86, 1.), .62) * rim_ * uRimK * mix(.72, 1.28, uHero) * mix(.7, 1., both) * (1. - .6 * k);
  c += lampc * edge * flame * mix(.45, .75, uHero);
  c += impactLight(vWP, n, v, alb, sm) * shut;
  // The sonic front on the stone also lights each coat as it crosses.
  if (sBoom.w > 0.) {
    vec2 to = vWP.xz - sBoom.xy;
    float r = length(to), gap = r - sBoom.z;
    to /= max(.05, r);
    float reach = smoothstep(.68, .84, dot(to, sBoomTo)) * (1. - smoothstep(.15, 1.36, abs(gap)));
    float side_ = dot(to, n.xz) * (1. - 2. * smoothstep(-.34, .34, gap));
    float facing = .38 + .62 * smoothstep(-.55, .86, side_);
    c += vec3(.077, .74, 1.) * reach * sBoom.w * facing * shut * (.16 + .35 * away + .27 * alb);
  }
  // Down into the shade at everybody's feet.
  c *= mix(vec3(.55, .56, .62), vec3(1.), smoothstep(.02, .53, vWP.y));
  // Fur, cloth and bright edges stay under the glow, or they lay a haze over whoever wears them. Gold and steel may still glint.
  c = below(c + alb * emit * 1.4) + glint / (1. + .35 * max(0., max(glint.r, max(glint.g, glint.b)) - .8));
  // Only the glass itself crosses the bloom threshold. The cage stays dark.
  if (abs(vLook.z * 255. - 214.) < .5 && vLook.x > .3) {
    float flicker = 1. + .066 * sin(uTime * 6. + vWP.x * 1.7);
    c += alb * (2.8 * vLook.x * flicker) * (1. - .48 * k);
  }
  if (muzzle) c = smile((vLook.xw - .5) / .49, c);
  }
  // A hit picks out the silhouette in warm light. Retain the expression,
  // the colour of the coat and the badge even in the middle of a combo.
  if (vHit > 0.) {
    float outline = 1. - smoothstep(.08, .67, abs(dot(n, v)));
    float flash = min(vHit, 1.) * (vLook.z > .965 ? .12 : 1.);
    c += flash * (c * .19 + vec3(.22, .113, .045) + vec3(1.32, .81, .34) * outline);
  }`;

const LIFT = { bella: 1.02, indy: 0.96, pom: 1.2, cat: 1.26 }, HERO = { bella: 1, indy: 0.75, pom: 0.12, cat: 0.2 };
// Daisy's side is edged in violet, and brighter, because they come out of the dark. Friends keep the moon's own blue.
const EDGE = { cat: 0xb06bff }, GLEAM = { cat: 1.6 };
// name: bella, indy, pom, or any cat. grain: metres in one unit of a model's own corners. fur: what a model's fur is multiplied by, for one that comes in neutral grey.
export function figure(name, { grain = 1, fur = [1, 1, 1], ...o } = {}) {
  const who = name === 'bella' || name === 'indy' || name === 'pom' ? name : 'cat';
  const uniforms = { sBoom: SHOW.sBoom, sBoomTo: SHOW.sBoomTo, uRim: { value: new T.Color(EDGE[who] ?? RIM[who]).multiplyScalar(GLEAM[who] ?? 1) }, uOn: { value: new T.Color(LAMP_ON[who]) }, uHero: { value: HERO[who] }, uLift: { value: LIFT[who] }, uHit: { value: 0 }, uGrain: { value: grain }, uFur: { value: new T.Vector3(...fur) } };
  const m = material('figure', { vertex: VERTEX, tint: TINT, pars: PARS, body: BODY, uniforms }, { vertexColors: true, ...o }); m.userData.uniforms = uniforms; return m;
}
