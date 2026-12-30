// Ribbons of light: claws that tear the air, the crown's golden swing, the wall of a bark, streaks behind the cheese wheel,
// and the strings of a mozzarella net. One strip of triangles, bent into shape by the graphics chip, all in one draw.
//
// view.js calls:  react(e) after its own reactions to an event   frame(dt, sim) before anything is drawn, sim is null outside a night
//   quality(step)   newNight()   restore() the chip came back empty   bytes()
import * as T from 'three';
import { LIGHT } from './paint.js';
import { BARK_REACH, BARK_HALF } from './sim.js';
import { Pool, QUAY, BARK_WAVE } from './sprites.js';

const { sin, cos, min, max, PI, hypot, random, atan2 } = Math, between = (a, b) => a + random() * (b - a), C = new T.Color();
export const RIBBONS = 30, NETS = 6, STRANDS = 16, SEGS = 24;                // glowing ribbons, nets, strings to a net, pieces to a ribbon
// What a ribbon does. claw: sweeps round Bella behind her paw. wall: a front that runs outward. path: lies where she has rolled.
// crown: over her head and down in front. string: one strand of a net. hoop: a ring that stands across the way it flies and widens as it goes: a bark as you would see sound,
// or the burst round a headbutt. It is a short length of flared pipe, not a line, so it has a near side and a far side from behind her shoulder and from high up alike.
const CLAW = 0, WALL = 1, PATH = 2, CROWN = 3, STRING = 4, HOOP = 5, SWORD = 6;
const CUTS = SEGS / 2;
const NET_LIFE = 2.62, PRINT_STEP = .26, TRACK_LIFE = .5;

const VERT = `
attribute vec4 a0, a1, a2, a3; uniform float uTime; uniform vec3 uHero; uniform vec4 uPath[${SEGS + 1}]; varying vec4 vC, vS, vR; varying vec3 vN; varying float vSeed, vLand;
uniform vec4 uTip[${CUTS + 1}]; uniform vec3 uGrip[${CUTS + 1}];
const float FAR = 2.;
// The two hands of the weave meet at a cinched neck. Both the cords
// and the tie share the cats' lift curve from the view.
vec3 string_(float v, float t, vec4 cord) {
  float shut = smoothstep(.105, .425, t), go = max(0., t - 2.25);
  float wriggle = shut * (1. - smoothstep(2.17, 2.44, t)) * cord.w;
  float high = 1. - pow(1. - clamp(t / .17, 0., 1.), 3.);
  float angle, r, y, lean;
  if (cord.z == 0.) {
    angle = v * 6.2831853;
    float twist = angle * 2. + cord.x;
    r = .188 + .024 * cos(twist);
    y = 2.15 + .043 * sin(twist);
    lean = .88;
  } else {
    float twist = (v - .455) * 1.79 * cord.z;
    angle = cord.x + shut * twist + .082 * wriggle * sin(t * 9.) * v;
    float lash = 1.63 - .45 * v * v + .18 * sin(v * 5. + cord.x * 3. - t * 18.) * cord.w;
    float bulb = sin(3.141593 * (.15 + .85 * min(v / .878, 1.)));
    float pear = .119 + .91 * pow(max(0., bulb), .73) + .185 * smoothstep(.878, .997, v);
    // Both hands move together at the crossing points.
    pear *= 1. + wriggle * (.058 * sin(t * 12. + angle * 2.) + .036 * sin(t * 9. + angle * 5. + v * 4.));
    r = mix(lash, pear, shut);
    // Gather underneath the paws just before lifting the parcel, with
    // the lowest knot well clear of the foot animation on the way up.
    float gathered = smoothstep(1.94, 2.23, t) * (1. - smoothstep(0., .16, max(v, 0.)));
    r *= 1. - gathered;
    float flute = smoothstep(.89, 1., v) * .085 * cos(3. * cord.x);
    y = mix(v * 2.55 * high, v * 2.4 + .052 + flute, shut);
    y -= .137 * gathered;
    lean = v;
  }
  r *= 1. - .19 * smoothstep(0., .3, go);
  vec2 sway = vec2(sin(t * 8.) * .115, cos(t * 6.) * .088) * wriggle * lean;
  return vec3(sin(angle) * r + sway.x, y + go * go * 58., cos(angle) * r + sway.y);
}
void main() {
  float u = position.x, v = position.y, w = v * .5 + .5, kind = a1.x, L = a1.y, t = uTime - a0.w, f = t / L; if (t < 0. || f >= 1.) { gl_Position = vec4(FAR, FAR, FAR, 1.); return; }
  float s = sin(a1.z), c = cos(a1.z), quick = 1. - pow(1. - min(1., f / .4), 3.); vec3 p; vC = a2; vS = vec4(u, w, kind, f); vR = a3; vN = vec3(0.); vLand = 1.; vSeed = a3.w;
  if (kind < .5) {                                              // a3: inner and outer radius, tilt, seed
    float head = mix(-1.55, 1.5, quick), tail = mix(-1.55, 1.5, pow(smoothstep(.1, 1., f), 1.6)), th = mix(tail, head, u) * a1.w, r = mix(a3.x * .96, a3.y * 1.02, w); vec2 q = vec2(sin(th), cos(th)) * r; vN = vec3(q.x * a1.w, q.y, 0.); vR = vec4(a3.x, a3.y, tail, head);
    q *= 1. + .075 * f;
    // Cup the inner edge down towards her paw. A flat strip disappears
    // whenever the player's view lines up with the plane of the swing.
    float curl = (1. - w) * (a3.y - a3.x) * .46 * sin(3.141593 * u);
    p = vec3(q.x * cos(a3.z), q.x * sin(a3.z) - curl, q.y);
    p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + vec3(uHero.x, a0.y, uHero.z);
  } else if (kind < 1.5) {                                      // a3: half its angle, reach, height, seed
    float go = ${BARK_WAVE.shader}, R = a3.y * go;
    float th = a1.z + mix(-a3.x, a3.x, u), r = max(.02, R - (1. - w) * a1.w * (.4 + .8 * go));
    p = vec3(a0.x + sin(th) * r, a0.y + a3.z * w * sin(3.1416 * (.2 + f * .8)), a0.z + cos(th) * r);
    vLand = ${QUAY} - p.z;
  } else if (kind < 2.5) {                                      // a3: how far to the side, half its width, height, 1 standing up
    float at = (1. - u) * float(${SEGS}); int i = int(at + .5); vec4 here = uPath[i], a = uPath[max(i - 1, 0)], b = uPath[min(i + 1, ${SEGS})]; vec2 d = a.xy - b.xy; d = dot(d, d) > 1e-6 ? normalize(d) : vec2(s, c); vec2 side = vec2(d.y, -d.x);
    float wide = a3.y, age = max(0., uTime - here.z);
    p = vec3(here.x, a3.z, here.y);
    if (a3.w > .5) {
      // The streamers lift from the tread, then twist toward the ground.
      float lift = smoothstep(.0, .14, age) * (1. - smoothstep(.14, .42, age));
      p.xz += side * (a3.x * (1. + 1.06 * lift) + .035 * v);
      p.y = .13 + (a3.z - .13) * (1. - smoothstep(.03, .35, age))
        + .16 * lift + v * wide;
    } else p.xz += side * v * wide;
    vN.xy = vec2(here.z, age); vC.a *= here.w; vSeed = a1.w; vLand = ${QUAY} - p.z;
  } else if (kind < 3.5) {                                      // a3: radius, half its width, how far to the side, seed
    float head = mix(-1.9, 1.75, quick), tail = mix(-1.9, 1.75, pow(smoothstep(.16, 1., f), 1.5));
    float th = mix(tail, head, u), r = a3.x * (1. + .06 * f);
    // Fan the outer strokes as the crown rises, then converge on the blow.
    vec2 fwd = vec2(s, c);
    float x = a3.z * (.46 + .69 * max(0., cos(th))) + v * a3.y;
    vN.x = th;
    p = vec3(uHero.x, a0.y + cos(th) * r, uHero.z)
      + vec3(fwd.x, 0., fwd.y) * sin(th) * r + vec3(fwd.y, 0., -fwd.x) * x;
  } else if (kind > 5.5) {
    // Draw through the last few real blade positions. The moving end
    // stays on the tip. Half steps ease the bends in a fast cut.
    float at = (1. - u) * float(${CUTS});
    int i = int(at + .5), a = max(0, i - 1), b = min(${CUTS}, i + 1);
    float d = at - float(i);
    vec3 pa = mix(uGrip[a], uTip[a].xyz, w), pb = mix(uGrip[b], uTip[b].xyz, w);
    vec3 mid = mix(uGrip[i], uTip[i].xyz, w);
    p = mid + .5 * d * (pb - pa + d * (pa + pb - 2. * mid));
    vN.x = max(0., uTime - uTip[i].w - .5 * d * (uTip[b].w - uTip[a].w));
  } else if (kind > 4.5) {                                      // a3: radius at first, radius at last, how far it flies, seed. a1.w: how deep it is
    float go = 1. - pow(1. - f, 1.7), th = u * 6.28319, back = (1. - w) * a1.w * (.35 + .65 * go), R = mix(a3.x, a3.y, go) * (1. - .52 * (1. - w)); vec3 fwd = vec3(s, 0., c);
    p = a0.xyz + fwd * (a3.z * go - back) + (vec3(c, 0., -s) * sin(th) + vec3(0., 1., 0.) * cos(th)) * R; vLand = ${QUAY} - p.z;
  } else {                                                      // net: angle, thickness, handedness, motion
    vec3 o = string_(u, t, a3), eye = normalize(cameraPosition - a0.xyz - o);
    vec3 d = string_(u + .012, t, a3) - string_(u - .012, t, a3);
    vec3 side = normalize(cross(d, eye) + vec3(1e-6, 0., 0.));
    float front = max(0., dot(o.xz, eye.xz));
    float fat = a3.y;
    if (a3.z != 0.) {
      fat *= (1. - .31 * front) * (1. - .29 * u + .68 * smoothstep(.86, .99, u));
      fat *= 1. + .124 * sin(u * 17. + a3.x * 5.);
    }
    p = a0.xyz + o + side * v * fat;
    vN = side; vS.w = t; vC = vec4(eye, a3.z == 0. ? smoothstep(.36, .45, t) : 1. - front * .24);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    return;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const FRAG = `
uniform float uTime, uLampK, uLaid; uniform sampler2D tGrain; uniform vec3 uFig, uFigMoon, uLamp; varying vec4 vC, vS, vR; varying vec3 vN; varying float vSeed, vLand;
// A blade: a hard outer edge and a soft inner one.
float blade(float x, float at, float wide, float px) { return (1. - smoothstep(at - px * .5, at + px * .5, x)) * pow(smoothstep(at - wide, at, x), 1.7); }
// A filtered line in the strip's local units, including sub-pixel widths.
float band(float x, float halfWidth, float px) {
  return (1. - smoothstep(halfWidth - px, halfWidth + px, abs(x))) * min(1., halfWidth / px);
}
void main() {
  if (vLand < 0.) discard; float u = vS.x, w = vS.y, kind = vS.z, f = vS.w, k = 0., hot = 0., cover = .5;
  if (kind > 3.5 && kind < 4.5) {
    float x = w * 2. - 1., px = clamp(.64 * fwidth(x), .017, .93);
    float round_ = sqrt(max(.0, 1. - x * x));
    vec3 n = normalize(vN * x + vC.xyz * round_);
    float key = smoothstep(-.47, .73, dot(n, normalize(vec3(.4, .8, .3))));
    float gleam = smoothstep(.81, .98, dot(n, normalize(vC.xyz + vec3(-.56, .78, .08))));
    float groove = .5 + .5 * cos(u * 39. + x * 3. * vR.z + vR.x);
    float lip = 1. - smoothstep(.63, 1., abs(x));
    vec3 cream = mix(vec3(.73, .335, .067), vec3(1., .89, .58), key);
    if (vR.z == 0.) cream = mix(vec3(.32, .075, .008), vec3(1.24, .56, .05), key);
    vec3 c = cream * mix(uFig * .79 + uFigMoon * key * .42, vec3(1.), .43);
    c *= (.64 + .36 * lip) * (.89 + .11 * groove);
    c += uLamp * uLampK * .036 + gleam * (.16 + .26 * groove);
    float a = vC.a * (1. - smoothstep(1. - px, 1., abs(x)));
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a); return;
  }
  if (kind < .5) {
    // Keep clear air between three tapered rake marks. The two narrow
    // sweeps are single strokes, one catching light ahead of the paw.
    float r = length(vN.xy), span = vR.y - vR.x;
    u = (atan(vN.x, vN.y) - vR.z) / max(.01, vR.w - vR.z);
    float px = clamp(fwidth(r) * .55, .004, .11);
    if (u <= 0. || u >= 1.) discard;
    float taper = sqrt(u) * (1. - smoothstep(.73, 1., u));
    float width = span * (.04 + .89 * taper);
    float offset = vR.y - r;
    float grain = texture2D(tGrain, vec2(u * .61 - uTime * .72 + vSeed, r * .34 + vSeed)).b;
    float edge = smoothstep(0., .19, u) * (1. - smoothstep(.94, 1., u));
    float fade = 1. - smoothstep(.42, .95, f + .29 * (1. - u) + .18 * (.5 - grain));
    float centre = .14 * width, gap = .346 * width;
    float thickness = min(.09, .15 * span) * taper;
    float stroke = band(offset - centre, thickness, px);
    float wake = blade(-offset, -centre, .24 * width, px);
    if (span > 1.) {
      stroke = max(stroke, .88 * band(offset - centre - gap, thickness * .8, px));
      stroke = max(stroke, .73 * band(offset - centre - gap * 2., thickness * .65, px));
      wake += .82 * blade(-offset, -centre - gap, .22 * width, px)
        + .66 * blade(-offset, -centre - gap * 2., .19 * width, px);
    }
    float ember = smoothstep(.44, .7, grain) * wake;
    k = max(stroke, wake * .39 + ember * .33) * edge * fade;
    hot = stroke * smoothstep(.14, .76, u) * (1. - smoothstep(.31, .76, f));
    cover = .72;
  } else if (kind < 1.5 && vSeed < -3.5) {
    // Chonk's shield drives short broken shock fronts across the floor.
    float sector = abs(fract(u * 12. + .5) - .5);
    float px = clamp(fwidth(w) * .6, .015, .13);
    float face = .51 + .39 * (1. - smoothstep(.0, .33, sector));
    float fang = band(w - face, .067, px);
    float root = band(w - .21, .032, px);
    float spark = (1. - smoothstep(.04, .11, sector)) * smoothstep(.32, .9, w);
    k = max(.73 * root, max(fang, spark)) * (1. - smoothstep(.43, .91, f));
    hot = max(.72 * fang, spark) * (1. - f);
    cover = .71;
  } else if (kind < 1.5 && vSeed < -2.5) {
    // Two bending crests. Only the outer banks lift into sheets of mist.
    float side = abs(2. * u - 1.), px = clamp(.58 * fwidth(w), .012, .145);
    float grain = texture2D(tGrain, vec2(u * 2.9, w * .27 - f * .78)).b;
    float crest = .89 - .16 * (1. - side * side);
    float lip = band(w - crest, .052, px);
    float echo = band(w - crest * .53, .024, px);
    float ends = 1. - smoothstep(.92, 1., side);
    float wake = smoothstep(.5, .91, side) * smoothstep(.33, .63, grain)
      * smoothstep(.1, .4, w) * (1. - smoothstep(.6, .98, w));
    k = (.86 * lip + .53 * echo + .42 * wake) * ends * (.36 + .64 * side)
      * (1. - smoothstep(.4, .94, f));
    hot = lip * (1. - f);
    cover = .34;
  } else if (kind < 1.5 && vSeed < 0.) {
    // The court's brasswork echoes the third strike. The outer gear has
    // twelve cut teeth. A smaller circlet of points rises inside it.
    float tooth = abs(fract(u * 12. + .5) - .5);
    float px = clamp((fwidth(w) + 8. * fwidth(u)) * .5, .012, .19);
    if (vSeed > -1.5) {
      float gear = min(w - .64, max(w - .88, (tooth - .21) * 1.46));
      float line = band(gear, .047, px), track = band(w - .37, .03, px);
      float pin = 1. - smoothstep(.05, .1 + px, abs(w - .62) + tooth);
      k = max(max(line, .62 * track), pin) + .17 * (1. - smoothstep(.0, .18, abs(gear)));
      hot = max(pin, line * .86);
    } else {
      float peak = .41 + .48 * max(0., 1. - tooth * 3.33);
      float hem = band(w - .18, .043, px), point = band(w - peak, .054, px);
      k = max(.64 * hem, point) + .16 * smoothstep(.18, .38, w) * step(w, peak);
      hot = point * smoothstep(.27, .86, w);
    }
    k *= smoothstep(0., .15, f) * (1. - smoothstep(.51, .96, f));
    hot *= 1. - smoothstep(.23, .82, f);
    cover = .7;
  } else if (kind < 1.5) {                                      // a hard front with streaks dragged behind it
    float grain = texture2D(tGrain, vec2(w * .28 - f * .5 + vSeed, u * 2.2 + vSeed)).b, fine = texture2D(tGrain, vec2(u * 3. + vSeed, w * .2 - f)).r, ends = smoothstep(0., .07, u) * (1. - smoothstep(.93, 1., u)); if (vC.a > 90.) ends = 1.;
    float front = pow(smoothstep(.72, .97, w), 2.6) * (1. - smoothstep(.98, 1., w)), drag = w * w * smoothstep(.36, .72, grain) * .55; k = max(front, drag) * ends * smoothstep(f * f * 1.25 - .25, f * f * 1.25 + .1, fine * .7 + front * .4); hot = front * (1. - smoothstep(.1, .6, f)); cover = .5;
  } else if (kind < 2.5) {
    u = 1. - (1. - u) / max(uLaid, .04);
    if (u < 0.) discard;
    float x = abs(w * 2. - 1.), age = vN.y;
    float px = clamp(fwidth(w), .009, .18);
    if (vR.y > .3) {
      // Tracks are laid in the direction of travel. The V repeats in
      // wheel time and stays attached to the ground through a bounce.
      float v_ = vN.x * 13. + .46 * x;
      float stamp = abs(fract(v_ + .5) - .5);
      float edge = band(x - .56, .082, px);
      float rim = band(x - .84, .032, px);
      float tread = band(stamp, .095, clamp(.56 * fwidth(v_), .01, .21)) * (1. - smoothstep(.33, .52, x));
      float grain = texture2D(tGrain, vec2(vN.x * 2.2, w * .7)).b;
      float haze = (1. - smoothstep(.38, 1., x)) * (.11 + grain * .3);
      float flick = smoothstep(.28, .63, grain);
      k = max(.93 * edge + .67 * rim * flick, .89 * tread + haze);
      k *= smoothstep(.0, .13, u) * (1. - smoothstep(.18, .48, age));
      hot = max(edge, tread) * (1. - smoothstep(.015, .29, age));
      cover = .69;
    } else {
      float fade = smoothstep(.032, .079, age) * (1. - smoothstep(.15, .23 + .14 * vSeed, age));
      float strand = band(x, .65 * fade, px);
      k = strand * fade * smoothstep(0., .18, u);
      hot = k * (1. - smoothstep(.085, .22, age)); cover = .73;
    }
  } else if (kind > 5.5) {
    // Aquamarine light trails off the edge and the three cutouts.
    // Fade by time, so a skipped frame never leaves a longer streak.
    float age = vN.x, px = clamp(.55 * fwidth(w), .008, .12);
    float end = 1. - smoothstep(.027, .148, age);
    float edge = band(w - .946, .041, px);
    float holes = max(band(w - .298, .012, px), max(band(w - .483, .014, px), band(w - .668, .02, px)));
    float wash = smoothstep(.24, .89, w) * (1. - smoothstep(.88, .98, w));
    k = (edge + wash * .29 + holes * .73) * end;
    hot = edge * end * .89;
    cover = .45;
  } else if (kind > 4.5 && vSeed < 0.) {
    // Open arcs round the contact. A bright diamond runs down each one.
    float slot = abs(fract(u * 8. + .5) - .5);
    float px = clamp(.56 * fwidth(w), .009, .13);
    float line = band(w - .77, .056, px) * (1. - smoothstep(.24, .41, slot));
    float d = abs(w - .74) + slot * 1.38;
    float jewel = 1. - smoothstep(.115 - px, .165 + px, d);
    k = max(.65 * line, jewel) * smoothstep(0., .12, f) * (1. - smoothstep(.42, .96, f));
    hot = max(.58 * line, jewel) * (1. - f);
    cover = .48;
  } else if (kind > 4.5) {
    // The pressure ring shimmers at its two lips. The sound ripples
    // across it in short crests, and opens into gaps as it travels.
    float px = clamp(.54 * fwidth(w), .01, .17);
    float grain = texture2D(tGrain, vec2(u * 2. + vSeed, w * .41 - f * .7 + vSeed)).b;
    float wave = cos(6.2831853 * (u * 9. + vSeed + f * 1.7));
    float crest = .84 + .038 * wave;
    float lip = band(w - crest, .058, px);
    float inner = band(w - .41 + .048 * wave, .031, px);
    float comb = smoothstep(.51, .94, wave) * smoothstep(.24, .46, w)
      * (1. - smoothstep(.51, .78, w));
    float air = smoothstep(.37, .71, grain) * smoothstep(.18, .59, w)
      * (1. - smoothstep(crest, .99, w));
    float opening = smoothstep(.16 + .45 * f, .55 + .27 * f, grain + .16 * lip);
    k = (lip + .61 * inner + .52 * comb + .17 * air) * (.25 + .75 * opening)
      * smoothstep(0., .075, f) * (1. - smoothstep(.51, .94, f));
    hot = lip * (1. - smoothstep(.18, .73, f));
    cover = .34;
  } else {
    // Gilded filaments drawn over the crown, with light concentrated in
    // the descending tip and a gap between the two edges of the centre.
    float sweep = smoothstep(-1.44, .87, vN.x);
    float taper = sqrt(u) * (1. - smoothstep(.78, 1., u));
    float x = w - .5, px = clamp(fwidth(w) * .5, .009, .145);
    float sep = .39 * taper;
    float rim = band(abs(x) - sep, .055 * taper, px);
    float core = band(x, .108 * taper, px);
    float grain = texture2D(tGrain, vec2(u * .51 - uTime + vSeed, w * .37 + vSeed)).b;
    float veil = (1. - smoothstep(.01, .49 * taper + .012, abs(x))) * grain;
    float gold = abs(vR.z) > .5 ? max(core, .41 * rim) : max(.85 * rim, .37 * core);
    k = (gold + .34 * veil) * (.25 + .75 * sweep) * smoothstep(0., .15, u)
      * (1. - smoothstep(.35, .91, f + .23 * (1. - u)));
    hot = max(gold, core * .45) * smoothstep(.24, .91, u) * (1. - smoothstep(.19, .56, f));
    cover = .67;
  }
  float glow = mod(vC.a, 90.); vec3 c = pow(vC.rgb + .004, vec3(mix(mix(1.45, .9, smoothstep(.1, .8, k)), .16, hot))) * (1. + (min(glow, 9.) - 1.) * max(hot * hot, k * k * .22 * (1. - f)));
  float a = clamp(k, 0., 1.) * min(1., glow) * (1. - smoothstep(.7, 1., f));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`;
const GOLD = 0xffb52a, WARM = 0xff8a2a, TEAL = 0x3fd9ea, FOE = 0xff2f74;

export class Trails {
  constructor(view) {
    this.view = view; const n = this.n = RIBBONS + NETS * STRANDS, g = this.geo = new T.InstancedBufferGeometry(), p = [], ix = [];
    for (let i = 0; i <= SEGS; i++) p.push(i / SEGS, -1, 0, i / SEGS, 1, 0); for (let i = 0; i < SEGS; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    this.pool = new Pool(n, g, 4, view.scene, 5, () => this.time); this.pool.n = RIBBONS;
    this.path = Array.from({ length: SEGS + 1 }, () => new T.Vector4()); this.laid = 0; this.u = { uTime: { value: 0 }, uLaid: { value: 1 }, uHero: { value: new T.Vector3() }, uPath: { value: this.path }, tGrain: LIGHT.tGrain, uFig: LIGHT.uFig, uFigMoon: LIGHT.uFigMoon, uLamp: LIGHT.uLamp, uLampK: LIGHT.uLampK };
    this.tips = Array.from({ length: CUTS + 1 }, () => new T.Vector4());
    this.grips = Array.from({ length: CUTS + 1 }, () => new T.Vector3());
    this.u.uTip = { value: this.tips }; this.u.uGrip = { value: this.grips };
    this.cutUntil = 0;
    const m = this.mesh = new T.Mesh(g, new T.ShaderMaterial({ name: 'ribbons', vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true })); m.name = 'effect ribbons'; m.frustumCulled = false; m.visible = false; m.renderOrder = 5; view.scene.add(m);
    this.time = this.until = this.netUntil = this.net_ = 0; if (view.fx) view.fx.trails = this;
  }
  ribbon(kind, x, y, z, life, face, side, color, glow, a, b, c, d, wait = 0) {
    C.set(color);
    // A whole ring stores its closed seam in the high part of this value.
    const seam = glow >= 90 ? 90 : 0;
    if (this.view.calm < 1) glow = seam + min(glow - seam, 1.75);
    this.pool.put(this.pool.next(), x, y, z, this.time + wait, kind, life, face, side, C.r, C.g, C.b, glow, a, b, c, d);
    this.until = max(this.until, this.time + wait + life);
  }
  // A paw round her side. way: 1 from left to right, -1 back again.
  claw(face, way, color, { r = 2.45, inner = 0.85, y = 1.15, tilt = 0.3, life = 0.4, glow = 3.6, wait = 0 } = {}) { this.ribbon(CLAW, 0, y, 0, life, face, way, color, glow, inner, r, tilt * way, random(), wait); }
  // A front that runs outward, all round or only within `half` of where it faces. thick: metres it drags behind it.
  // Negative seeds select a cut pattern instead of a random grain offset.
  wall(x, z, face, half, reach, color, { h = .6, life = .45, glow = 2.6, thick = 1.2, y = .14, wait = 0, stamp = 0 } = {}) {
    this.ribbon(WALL, x, y, z, life, face, thick, color, half > 3 ? glow + 90 : glow, half, reach, h, stamp || random(), wait);
  }
  // A standing ring. From behind, one sees the air through it.
  hoop(x, y, z, face, r0, r1, far, color, { life = .5, glow = 2.6, deep = .6, wait = 0, stamp = 0 } = {}) {
    this.ribbon(HOOP, x, y, z, life, face, deep, color, glow, r0, r1, far, stamp || random(), wait);
  }
  // The cats have a short magenta slash. Indy paints his with Extra
  // Sharp itself. Keep the old arc for actors without a tracked sword.
  arc(x, z, r, color, life, face, way, y) {
    if (way < 0 && this.view.troupes?.indy?.blade) {
      this.cutUntil = this.time + .44;
      this.freshCut = true;
      for (const v of this.tips) v.w = -1;
      this.ribbon(SWORD, x, y, z, .44, face, way, color, 2.93, 0, 0, 0, 0);
    } else {
      this.ribbon(WALL, x - sin(face) * r * .35, y, z - cos(face) * r * .35,
        life * 1.5, face, .5, color, 2.4, .95, r * 1.15, .25 * way, random());
    }
  }
  traceBlade({ base, tip, cutting }) {
    if (!cutting) return;
    const p = this.tips, g = this.grips;
    if (this.freshCut) {
      for (let i = 0; i <= CUTS; i++) {
        p[i].set(tip.x, tip.y, tip.z, this.time);
        g[i].copy(base);
      }
      this.freshCut = false;
      return;
    }
    // Keep a live point on the weapon, even on a 120 Hz display. Save
    // enough history for the full fade without allocating each frame.
    if (p[0].w - p[1].w >= 1 / 90) {
      for (let i = CUTS; i > 0; i--) {
        p[i].copy(p[i - 1]);
        g[i].copy(g[i - 1]);
      }
    }
    p[0].set(tip.x, tip.y, tip.z, this.time);
    g[0].copy(base);
  }
  // Mozzarella. The far strings go first, so that the near ones lie over them.
  net(x, z) {
    const first = this.netUntil > this.time ? this.net_ : 0;
    this.net_ = (first + 1) % NETS;
    const start = RIBBONS + first * STRANDS, n = STRANDS - 2;
    const motion = this.view.calm < 1 ? .2 : 1;
    const cords = Array.from({ length: n }, (_, i) => ({
      angle: (i + .5) / n * PI * 2, hand: i % 2 ? -1 : 1,
    })).sort((a, b) => cos(a.angle) - cos(b.angle));
    const place = (i, angle, width, hand) => this.pool.put(start + i, x, .12, z, this.time,
      STRING, NET_LIFE, 0, 0, 1, 1, 1, 1, angle, width, hand, motion);
    cords.forEach(({ angle, hand }, i) => place(i, angle, between(.039, .049), hand));
    place(n, 0, .046, 0);
    place(n + 1, PI, .046, 0);
    this.netUntil = this.time + NET_LIFE;
  }

  react(e) {
    if (e.type === 'swing') {
      // From behind her shoulder a flat sweep is a line. There it leans, from below her hip to over her head, and shows its whole crescent.
      const low = this.view.shoulder ? 1 : 0;
      if (e.combo < 3) {
        const way = e.combo === 1 ? -1 : 1;
        this.claw(e.face, way, GOLD, { y: 1.15 + .1 * low, tilt: .3 + .2 * low, life: .39, glow: 3.1 });
        this.claw(e.face, way, WARM, { r: 2.69, inner: 2.16, y: .95 + .35 * low, tilt: .36 + .16 * low, life: .42, glow: 1.9, wait: .034 });
        this.claw(e.face, way, 0xffedb2, { r: 2.52, inner: 2.26, y: 1.2 + .12 * low, tilt: .28 + .2 * low, life: .26, glow: 4.3 });
      } else {
        this.ribbon(CROWN, 0, 1.15, 0, .42, e.face, 0, 0xffcd51, 3.6, 1.75, .49, 0, random());
        for (const side of [-1, 1]) this.ribbon(CROWN, 0, 1.05, 0, .39, e.face, 0, GOLD, 3, 1.65, .19, side * .82, random(), .016);
      }
    } else if (e.type === 'strike' && e.third && e.n) {
      const x = e.x + e.dx * .35, z = e.z + e.dz * .35, face = atan2(e.dx, e.dz);
      this.wall(x, z, face, PI, 3.76, GOLD, { h: .13, life: .49, thick: 1.2, glow: 3, stamp: -1 });
      this.wall(x, z, face + PI / 12, PI, 2.48, 0xffdf88, { h: .69, life: .35, thick: .77, glow: 2.4, wait: .03, stamp: -2 });
      this.hoop(x, 1.05, z, face, .5, 2.35, .5, GOLD, { life: .38, glow: 3.2, deep: .51, stamp: -1 });
      if (this.view.calm === 1) this.hoop(x, 1.05, z, face, .3, 1.62, 1.12, 0xffeeaf, { life: .32, glow: 2.6, deep: .3, wait: .059, stamp: -1 });
    }
    else if (e.type === 'bark') {
      // A leading edge and two diminishing echoes. Share the timing of
      // the foremost edge with the light on the street and all the dust.
      for (let i = 0; i < 3; i++) {
        this.wall(e.x, e.z, e.face, BARK_HALF, BARK_REACH * (1 - .052 * i), i ? TEAL : 0x8ff4ff, {
          h: 1.14 - i * .32, glow: 2.7 - i * .69, life: BARK_WAVE.life, thick: 1.28 - i * .27,
          wait: i * .087, stamp: -3,
        });
      }
      if (e.parried) {
        // A short gold guard near Bella, distinct from the teal sound wave.
        this.hoop(e.x + e.dx * .85, 1.24, e.z + e.dz * .85, e.face, .52, 1.65, .32,
          0xffc946, { life: .35, glow: 3.46, deep: .38, stamp: -1 });
      }
      const n = this.view.calm < 1 ? 2 : 4;
      for (let i = 0; i < n; i++) {
        this.hoop(e.x + e.dx * .7, 1.15, e.z + e.dz * .7, e.face,
          .28, 2.08 - i * .28, BARK_REACH - .7 - i * .81, i % 2 ? TEAL : 0x94edff,
          { life: .54 - i * .028, glow: 3.25 - i * .52, deep: .72 - i * .1, wait: i * .079 });
      }
    } else if (e.type === 'roll') {
      for (const p of this.path) p.set(e.x, e.z, this.time, 0);
      this.at = { x: e.x, z: e.z, time: this.time };
      this.laid = 1;
      this.carry = 0;
      const face = e.face ?? atan2(e.dx, e.dz);
      this.ribbon(PATH, 0, 0, 0, 1.25, face, random(), GOLD, 2.7, 0, .71, .13, 0);
      // Two pairs of streamers peel away from the spinning rind.
      if (this.view.calm === 1) for (const side of [-1, 1]) {
        this.ribbon(PATH, 0, 0, 0, 1.17, face, random(), WARM, 2.46, side * .54, .077, .45, 1);
        this.ribbon(PATH, 0, 0, 0, 1.12, face, random(), 0xffe08a, 3.1, side * .42, .052, .89, 1);
      }
    } else if (e.type === 'laugh') { this.wall(e.x, e.z, 0, PI, 4.4, GOLD, { h: 0.9, life: 0.6, thick: 1.6 }); this.wall(e.x, e.z, 0, PI, 3.2, 0xfff0c0, { h: 0.5, life: 0.5, wait: 0.08 }); }
    else if (e.type === 'smash') this.wall(e.x, e.z, 0, PI, 3.15, FOE, { h: .56, life: .43, thick: 1.21, stamp: -4 });
    else if (e.type === 'net') this.wall(e.x, e.z, 0, PI, 3, TEAL, { h: 0.5, life: 0.4, thick: 1 }); else if (e.type === 'turned') { this.wall(0, 0, 0, PI, 8.6, GOLD, { h: 0.7, life: 0.7, thick: 2.2 }); this.wall(0, 0, 0, PI, 7.9, 0xffe2a8, { h: 1.25, life: 0.5, thick: 0.9, glow: 3.4, wait: 0.04 }); }
    else if (e.type === 'shot') this.wall(e.x - e.dx * 0.4, e.z - e.dz * 0.4, atan2(e.dx, e.dz), 0.7, 2.8, WARM, { h: 0.9, y: 0.6, life: 0.3, thick: 1.1 });
  }
  // The live point follows the hub. Insert dry prints a fixed distance
  // apart, even if the phone skips a frame. The time belongs to the print,
  // so chevrons stay on their stone as the wheel races away.
  layTrack(x, z) {
    const last = this.at, dx = x - last.x, dz = z - last.z, dist = hypot(dx, dz);
    const p = this.path;
    if (dist > 0) {
      // On a discontinuous jump, only the last strip's worth can be seen.
      const count = Math.floor((dist + this.carry) / PRINT_STEP);
      for (let i = max(1, count - SEGS + 1); i <= count; i++) {
        const f = (i * PRINT_STEP - this.carry) / dist;
        const point = p.pop();
        point.set(last.x + f * dx, last.z + f * dz, last.time + f * (this.time - last.time), 1);
        p.splice(1, 0, point);
      }
      this.laid = min(SEGS, this.laid + count);
      this.carry += dist - count * PRINT_STEP;
    }
    p[0].set(x, z, this.time, 1);
    last.x = x; last.z = z; last.time = this.time;
  }
  frame(dt, sim) {
    this.time += dt; this.u.uTime.value = this.time; const m = this.view.moves, b = sim?.bella; if (m) this.u.uHero.value.set(m.x, 0, m.z);
    if (this.cutUntil > this.time && dt > 0) this.traceBlade(this.view.troupes.indy.blade);
    if (this.at && b && m && dt > 0) {
      const on = b.roll > 0 && b.curl <= 0;
      if (on) this.layTrack(m.x, m.z);
      this.u.uLaid.value = this.laid / SEGS;
      for (let i = 0; i <= this.laid; i++) {
        const point = this.path[i];
        point.w = max(0, 1 - (this.time - point.z) / TRACK_LIFE);
      }
      if (!on && this.path[0].w <= 0) this.at = null;
    }
    this.mesh.visible = max(this.netUntil, this.until) > this.time; if (!this.mesh.visible && this.time > 600) this.newNight();
  }
  quality() {}
  newNight() { this.pool.clear(); this.cutUntil = this.time = this.until = this.netUntil = this.net_ = 0; for (const p of this.path) p.set(0, 0, 0, 0); this.at = null; }
  restore() {}
  bytes() { return 0; }
}
