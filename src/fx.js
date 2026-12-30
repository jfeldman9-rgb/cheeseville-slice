// Marks on the ground, cheese that stays in the street until dawn, and flashes that light the town. Fixed pools only.
// Whatever flies through the air is in sprites.js and every ribbon is in trails.js; react.js and view.js reach both through here.
//
// Colours on the ground follow one rule: gold and teal are ours, magenta is theirs, and every edge is solid with a dark line round it,
// so it reads on pale stone and on dark. All marks go out in one draw.
import * as T from 'three';
import { LIGHT } from './paint.js';
import { SHOW, GAP_R } from './mat-street.js';
import { COURT_R, NET_REARM } from './config.js';
import { BARK_HALF } from './sim.js';
import { TEAM, Pool, QUAY } from './sprites.js';

const { sin, cos, min, max, abs, exp, sign, PI, hypot, atan2, random, ceil } = Math;
export const MARKS = 54, MAP_W = 1024, MAP_H = 1365;
const KEPT = 22;                     // the last places are for marks that stay: Bella's ring, the bark's target, the glow round the court, and two for every trap
const quad = new T.PlaneGeometry(2, 2), C = new T.Color();
const between = (a, b) => a + random() * (b - a);

// Copies of one shape, drawn together. See Pool in sprites.js.
function pool(n, base, fours, ...live) { const g = new T.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.instanceCount = n; return new Pool(n, g, fours, ...live); }

// ring: spreads. warn: a blow is coming, it lands when the fill reaches the edge. bark: the cone it covers. hold: round Bella. dust: torn ring of dust.
// target: brackets round whoever the bark picked. trap: how near a cat must come; it grows back while the trap does, and closes in when it goes off.
// crack: the street splits under a heavy blow, glows, and cools. (arc is a swipe through the air, which trails.js draws.)
// Three stand up from the street. rise: a curtain of light out of the gap round the court, in shafts that turn with it. hoop: a fat ring of pressed air that flies ahead of a bark.
// wall: the front of that bark, a curved wall of air as wide as the cone, which sweeps the street.
// wet: light that slides along the ropes of a net that is ready, as over anything wet.
export const MARK = { ring: 0, warn: 1, bark: 2, arc: 3, hold: 4, dust: 5, target: 6, trap: 7, crack: 8, rise: 9, hoop: 10, wall: 11, wet: 12 };
const BANDS = 32;                    // the shader draws the shapes pixel by pixel, so few slices are still perfectly round
// A flat band, not a square: nothing is drawn in the empty middle of a ring. position.x goes round, position.y is 0 inside and 1 outside.
function band() { const p = [], ix = []; for (let i = 0; i <= BANDS; i++) p.push(i / BANDS, 0, 0, i / BANDS, 1, 0); for (let i = 0; i < BANDS; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p, 3)).setIndex(ix); }
const MARK_V = `
attribute vec4 a0, a1, a2, a3; uniform float uTime; varying vec3 vP; varying vec4 vC; varying vec4 vK;
void main() {
  float f = (uTime - a0.w) / a1.w, kind = a3.x; vK = vec4(kind, f, a3.z, a3.w); vC = a2; if (f < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float e = 1. - pow(1. - f, 3.), lo = 0., hi = 1.09, th = position.x * 6.2831853; if (kind < .5) { lo = max(0., .15 + .82 * e - .4); hi = .2 + .84 * e; } else if (kind > 1.5 && kind < 2.5) { th = (position.x * 2. - 1.) * ${(BARK_HALF + 0.03).toFixed(3)}; hi = min(1.04, .1 + .98 * e); } else if (kind > 3.5 && kind < 4.5) lo = .74; else if (kind > 4.5 && kind < 5.5) lo = .4; else if (kind > 5.5 && kind < 6.5) lo = .62; else if (kind > 6.5 && kind < 7.5) lo = a3.w > 0. ? 0. : .82;
  if (kind > 8.5) {
    vec3 at; if (kind < 9.5) {                                    // a1: radius, height, how far it leans out. A sheet of light looks thicker where you see along it
      vec3 out_ = vec3(sin(th), 0., cos(th)); at = a0.xyz + out_ * a1.x * (1. + a1.z * position.y) + vec3(0., a1.y * position.y, 0.); vP = vec3(th, position.y, min(2.3, .62 / max(.16, abs(dot(out_, normalize(cameraPosition - at))))));
    } else if (kind > 11.5) {                                     // a flat sheet just over the net. vC.xy: how far the line of sight moves sideways for every metre up
      vec2 q = vec2(position.x, position.y) * 3.4 - 1.7; at = a0.xyz + vec3(q.x, 0., q.y); vec3 d = at - cameraPosition; vC.xy = d.xz / min(d.y, -.5); vP = vec3(q, 1.); at -= normalize(d) * .16;      // a little nearer, so that the ropes do not hide it
    } else if (kind > 10.5) {                                     // a1: how far it runs, how high it stands, how far its top leans out
      float go = 1. - pow(1. - f, 3.), R = a1.x * (.06 + .98 * go), high = a1.y * (.35 + .65 * go) * (1. - .55 * f * f), an = a3.y + (position.x * 2. - 1.) * ${(BARK_HALF * 1.02).toFixed(3)}; at = a0.xyz + vec3(sin(an), 0., cos(an)) * (R + a1.z * high * position.y * position.y) + vec3(0., high * position.y, 0.); vP = vec3(position.x * 2. - 1., position.y, 1.);
    } else {                                                      // a1: how far it flies, how wide it gets, how thick. A round tube of air, always turned to face you
      float go = 1. - pow(1. - f, 2.1), R = a1.y * (.14 + .86 * go); vec3 fwd = vec3(sin(a3.y), 0., cos(a3.y)), right = vec3(fwd.z, 0., -fwd.x), up = vec3(0., 1., 0.); at = a0.xyz + fwd * (a1.x * (.1 + .9 * go) - R * .3 * (cos(th) * .5 + .5)) + (right * sin(th) + up * cos(th)) * R;
      at += normalize(cross(right * cos(th) - up * sin(th), cameraPosition - at)) * (position.y * 2. - 1.) * a1.z * (.45 + .75 * go); vP = vec3(th, position.y * 2. - 1., 1.);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.); return;
  }
  vec2 q = vec2(sin(th), cos(th)) * mix(lo, hi, position.y); vP.xy = q; q *= a1.x; float s = sin(a3.y), c = cos(a3.y); vP.z = ${QUAY} - (a0.z - s * q.x + c * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(a0.x + c * q.x + s * q.y, a0.y, a0.z - s * q.x + c * q.y, 1.);
}`;
const MARK_F = `
uniform float uTime; uniform sampler2D tGrain; varying vec3 vP; varying vec4 vC; varying vec4 vK; vec4 o;
void lay(vec3 c, float a) { a = clamp(a, 0., 1.); o = vec4(c * a, a) + o * (1. - a); }
float bar(float x, float at, float half_, float px) { return 1. - smoothstep(half_ - px * .5, half_ + px * .5, abs(x - at)); }
void main() {
  if (vP.z < 0.) discard; float r = length(vP.xy), th = atan(vP.x, vP.y), turn = th * .15915494, px = fwidth(r) + .002, kind = vK.x, f = vK.y, e = 1. - pow(1. - f, 3.); vec3 c = vC.rgb, ink = vec3(.025, .008, .05); o = vec4(0.);
  if (kind < .5) {
    float R = .15 + .82 * e, wide = .02 * (1. - f) + .005, grain = texture2D(tGrain, vec2(turn * 5., r * .45 - f * .5)).b, back = r < R ? pow(max(0., 1. - (R - r) / .38), 2.) : 0.;
    lay(c * .75, back * smoothstep(.32, .7, grain) * .6 * (1. - f)); lay(mix(c, vec3(1., .97, .9), .5 * (1. - f)) * (1. + 1.1 * exp(-f * 7.)), bar(r, R, wide, px + .012) * (1. - f) * (1. + f)); o *= vC.a * min(1., 1.6 - 1.6 * f);
  } else if (kind < 1.5) {                                      // solid edge, dark rims, a fill that arrives exactly when the blow does. It brightens once and never flickers
    float late = smoothstep(.78, .86, f), beat = smoothstep(.76, .95, f), way = r * .93, stripes = smoothstep(.42, .5, abs(fract((vP.x + vP.y) * 3.2 - uTime * .9) - .5) * 1.4); vec3 hot = mix(c, vec3(1., .82, .9), beat * .75) * (1.25 + 1.1 * beat);
    float in_ = 1. - smoothstep(.93 - px, .93, r); lay(ink, in_ * .3); lay(c * .8, in_ * (.1 + .1 * stripes)); float full = (1. - smoothstep(f * .93 - px, f * .93, r)); lay(c * (1.05 + .35 * beat), full * (.26 + .34 * pow(min(1., r / max(f * .93, .05)), 3.) + .22 * late)); lay(hot, bar(r, f * .93, .013, px) * .9 * step(r, .93));
    lay(ink, bar(r, .96, .085, px) * .8); lay(hot, bar(r, .965, .038, px)); lay(vec3(1., .86, .92) * (1.05 + beat), bar(r, .965, .011, px) * .9);
    float notch = abs(fract(turn * 8. + .5) - .5) / 8. * 6.283 * r; lay(hot, (1. - smoothstep(.014, .014 + px, notch)) * step(.84, r) * step(r, .93));
  } else if (kind < 2.5) {
    float R = .06 + .98 * e, side = (${BARK_HALF.toFixed(3)} - abs(th)) * r, on = smoothstep(0., px, side) * step(r, R), grain = texture2D(tGrain, vec2(r * .35 - f * .9, th * 1.4)).b, near = r / max(R, .05), gone = 1. - f * f;
    lay(c * .5, on * (.1 + .26 * near * near) * gone); lay(c, on * smoothstep(.42, .75, grain) * near * .5 * gone); for (int i = 0; i < 3; i++) { float q = R - .02 - float(i) * .19; if (q > .06) lay(mix(c, vec3(.94, 1., 1.), .55 - .2 * float(i)) * (1. + .5 * (1. - f)), on * bar(r, q, .017 - .004 * float(i), px) * gone * (.95 - .25 * float(i))); }
    lay(mix(c, vec3(1.), .35) * 1.1, step(r, R) * bar(side, .01, .007, px) * gone * gone * smoothstep(.1, .3, r) * near);
  } else if (kind < 4.5) {
    float seg = smoothstep(.02, .06, abs(fract(turn * 3. + uTime * .09) - .5) - .16); lay(c * .8, smoothstep(.74, .93, r) * step(r, .93) * .26); lay(ink, bar(r, .945, .055, px) * .5); lay(c * 1.05, bar(r, .945, .02 + .016 * (1. - seg), px)); lay(vec3(1., .95, .8) * 1.1, bar(r, .945, .012, px) * (1. - seg)); o *= vC.a;
  } else if (kind < 5.5) {
    float R = .5 + .47 * e, rag = texture2D(tGrain, vec2(turn * 4., r * .6 - f * .4)).r, soft = max(0., 1. - abs(r - R) / (.3 - .1 * f)); lay(c * .85, soft * smoothstep(.3 + f * .4, .6 + f * .3, rag + soft * .3) * (1. - f) * .75 * vC.a);
  } else if (kind < 6.5) {
    float q = abs(fract(turn * 4. + uTime * .16) - .5), on = smoothstep(.2, .2 + px * 2., q), tip = max(0., 1. - abs(r - .76) / .12) * .055 / max(r, .1); lay(ink, bar(r, .93, .085, px) * on * .75); lay(c * 1.3, bar(r, .93, .05, px) * on); lay(c * 1.3, (1. - smoothstep(tip - px, tip, q * 1.57)) * step(.64, r) * step(r, .88)); o *= vC.a;
  } else if (kind > 11.5) {                                     // the ropes hang where items.js put them: seven each way, rising toward the pegs
    vec2 p = vP.xy; float high = .42 * pow(min(1., abs(p.x * p.y) / 2.56), 3.); p += vC.xy * (high - .04); vec2 n = p / .53333, id = floor(n + .5), c0 = (n - id) * .53333 - vec2(.014, -.018), d = abs(c0), px2 = fwidth(p) * .7 + .004; float in_ = step(max(abs(p.x), abs(p.y)), 1.64);
    vec2 slide = vec2(texture2D(tGrain, vec2(id.x * .37 + .13, p.y * .21 - uTime * .05)).r, texture2D(tGrain, vec2(p.x * .21 + uTime * .042, id.y * .29 + .57)).r), line = (1. - smoothstep(vec2(.012), vec2(.012) + px2 * 1.6, d)) * smoothstep(.44, .6, slide);
    float knot = (1. - smoothstep(.016, .05, length(c0 - vec2(.012, -.03)))) * smoothstep(.42, .62, texture2D(tGrain, id * .173 + uTime * .02).r), k = in_ * vC.a * vK.z * min(1.6, max(line.x, line.y) * .85 + knot * 1.3); o = vec4(vec3(1.15, 1., .7) * k, min(.6, k * .5));
  } else if (kind > 10.5) {                                     // streaks that tear upward, a bright crest, and light at its foot
    float x = vP.x, y = vP.y, tear = texture2D(tGrain, vec2(x * 1.3 + vK.z * 3., y * .16 - f * .5)).r, fine = texture2D(tGrain, vec2(x * 3.7 - vK.z, y * .22 - f * 1.1)).b, crest = pow(max(0., 1. - abs(y - .86) / .14), 2.), foot = exp(-y * 7.), side = smoothstep(1., .7, abs(x)), gone = smoothstep(1., .3, f) * smoothstep(0., .05, f);
    float k = side * gone * vC.a * (smoothstep(1., .8, y) * (.14 + .75 * smoothstep(.4, .72, tear) * (.35 + .65 * y)) + crest * (.35 + 1.1 * smoothstep(.3, .75, fine)) + foot * .55); o = vec4(mix(c, vec3(.82, 1., 1.), .3 + .6 * crest) * (1. + 2. * exp(-f * 6.)) * k, min(.8, k * .62));
  } else if (kind > 9.5) {                                      // air pressed so hard that it shows: a fat pale tube, wisps that roll round it, light on both its edges
    float x = vP.y, wisp = texture2D(tGrain, vec2(vP.x * .4775, x * .16 + f * .5 + vK.z)).r, fine = texture2D(tGrain, vec2(vP.x * .955, x * .25 - f * .8 + vK.z)).b, skin = 1. - x * x, edge_ = pow(max(0., 1. - abs(abs(x) - .66) / .34), 2.), gone = smoothstep(1., .3, f) * smoothstep(0., .07, f);
    float k = skin * (.16 + .85 * smoothstep(.36, .7, wisp) + edge_ * (.22 + .55 * smoothstep(.35, .7, fine))) * gone * vC.a; o = vec4(mix(c, vec3(.84, 1., 1.), .35 + .4 * edge_) * (1. + 1.5 * exp(-f * 7.)) * k, min(.75, k * .6));
  } else if (kind > 8.5) {                                      // p: how hot, q: how far the court has turned
    float up = vP.y, at = vP.x * .15915494 - vK.w, shaft = smoothstep(.38, .64, texture2D(tGrain, vec2(at * 5., .37)).r), motes = texture2D(tGrain, vec2(at * 11., up * .42 - uTime * .21)).r, teeth = .5 + .5 * sin(at * 226.195), foot = exp(-up * 11.);
    float k = vK.z * vC.a * vP.z * .4 * (pow(1. - up, 1.7) * (.05 + 1.5 * shaft * shaft) * (.4 + 1.2 * motes) + foot * (.5 + .7 * teeth)); o = vec4(mix(vec3(1., .26, .008), vec3(1., .5, .05), min(1., foot + shaft * .35 * (1. - up))) * k, min(.62, k * .62));
  } else if (kind > 7.5) {                                      // nine cracks that shoot out: a molten heart, a deep red edge and a dark rim, then only the dark is left
    float open_ = smoothstep(0., .08, f), warp = (texture2D(tGrain, vP.xy * .55 + vK.z * 7.).r - .5) * .7 + (texture2D(tGrain, vP.xy * 1.9 - vK.z * 3.).r - .5) * .5 * min(1., .3 / max(r, .05)), a = turn * 9. + warp * smoothstep(.05, .4, r) + 9., id = mod(floor(a), 9.), h = fract(sin(id * 12.9 + vK.z * 61.) * 437.58), len = (.5 + .47 * h) * open_;
    float d = abs(fract(a) - .5 - (h - .5) * .4) * .698 * r, wide = .085 * pow(max(0., 1. - r / max(len, .01)), .8) * (.55 + .45 * h) + .004, in_ = step(r, len), heat = exp(-f * 2.6) * (1. - .45 * min(1., r / max(len, .01))), old = 1. - smoothstep(.6, 1., f), q = d / wide, soft = px / wide;
    vec3 deep = pow(c + .004, vec3(1.5)) * (.2 + 1.5 * heat), core = mix(c, vec3(1., .88, .58), .55) * (.6 + 4.6 * heat);
    lay(c * .8, pow(max(0., 1. - r / .9), 1.5) * (1. - smoothstep(0., .6, f)) * .6); lay(ink, in_ * (1. - smoothstep(1.6, 1.6 + soft, q)) * .94 * old); lay(mix(deep, core, (1. - smoothstep(.1, .72, q)) * smoothstep(.08, .4, heat)), in_ * (1. - smoothstep(.95, .95 + soft, q)) * smoothstep(.06, .28, heat));
  } else {                                                      // .0005: between two corners a 1 can come out a hair under 1, and then the ring turns to speckles
    float ready = vK.z + .0005, alarm = vK.w; if (alarm > 0.) {          // it is going off: the ring slams shut
      float beat = alarm, R = 1. - .34 * alarm * alarm; lay(c * .9, step(r, R) * (.1 + .3 * pow(r / R, 4.) + .1 * beat)); lay(ink, bar(r, R - .02, .055, px) * .7); lay(mix(c, vec3(1., .97, .88), .6) * (1.3 + .9 * beat), bar(r, R - .02, .03, px));
    } else {
      float dash = smoothstep(.3, .3 + px * 8., abs(fract(turn * 20. + uTime * .05) - .5)), full = step(fract(turn + .5), ready), on = ready >= 1. ? 1. - dash : full, peg = 1. - smoothstep(.012, .02, abs(fract(turn * 4. + .5) - .5) / 4.);
      lay(c * .8, smoothstep(.84, .96, r) * step(r, .96) * .2 * on); lay(ink, bar(r, .965, .032, px) * .5 * on); lay(c * (ready >= 1. ? 1.08 : .7), bar(r, .965, .013, px) * on); if (ready >= 1.) lay(c * 1.15, bar(r, .955, .034, px) * peg); o *= vC.a;
    }
  }
  if (o.a < .004) discard; gl_FragColor = vec4(o.rgb / max(o.a, .001), 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * o.a, o.a);
}`;

// One splat, stamped into the cheese map: a soft lumpy blob with drips thrown forward. Height adds up, so neighbours run together.
const STAMP_V = `
attribute vec4 a0, a1; varying vec2 vP; varying vec4 vA; varying vec2 vW; uniform vec4 uBox;
void main() {
  vP = position.xy * 1.7; vA = a1; float s = sin(a0.w), c = cos(a0.w); vec2 q = position.xy * 1.7 * a0.z * vec2(1., 1.); q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y); vW = a0.xy + q;
  vec2 uv = (vW - uBox.xy) * uBox.zw; gl_Position = a1.w < 0. ? vec4(2., 2., 2., 1.) : vec4(uv * 2. - 1., 0., 1.);
}`;
const STAMP_F = `
varying vec2 vP; varying vec4 vA; varying vec2 vW;
void main() {
  float rr = length(vW); if (vA.w > .5 ? rr > ${COURT_R.toFixed(2)} : vA.w < .4 && rr < ${COURT_R.toFixed(2)}) discard;
  float s = vA.x, throw_ = min(vA.z, 1.), h; vec2 p = vP;
  if (vA.z > 1.5) {                                             // a net, as it fell: a puddle, nine slack strings with a drop at the end of each, and two torn rings between them
    float r = length(p), a = atan(p.x, p.y) + .2 * sin(r * 4.4 + s) * r, q = (a * .15915494 + 1.) * 9., id = mod(floor(q), 9.), n = fract(sin(id * 12.9 + s) * 437.58), d = abs(fract(q) - .5 - (n - .5) * .44) * .698 * r, len = .82 + .62 * n, wide = (.06 + .03 * n) * (1. - .4 * r / len);
    h = 1. - smoothstep(.12, .46, r + .05 * sin(a * 5. + s)); h = max(h, (1. - smoothstep(wide * .3, wide * 1.75, d)) * (1. - smoothstep(len - .04, len + .04, r))); h = max(h, 1. - smoothstep(.05, .19, length(vec2(d, r - len))));
    for (int i = 0; i < 2; i++) { float f = float(i), R = .56 + .44 * f + .07 * sin(a * 3. + s * (1.3 + f)) + .04 * sin(a * 7. + s); h = max(h, (1. - smoothstep(.022, .1, abs(r - R))) * smoothstep(.12, .2, abs(fract(a * .4775 + s + f * .37) - .5))); }
  } else {                                                      // a fat puddle. Strings of it shoot out, pull thin and end in drops, mostly the way it was thrown
    p.y -= throw_ * .1; float a = atan(p.x, p.y), r = length(p * vec2(1. + throw_ * .2, 1. - throw_ * .16)), R = .46 + .07 * sin(a * 3. + s) + .045 * sin(a * 5. + s * 2.3) + .03 * sin(a * 8. + s * 3.7); h = 1. - smoothstep(R * .42, R * 1.3, r);
    for (int i = 0; i < 9; i++) { float f = float(i), u = fract(sin(s * 7.1 + f * 3.3) * 43.7), w = fract(sin(s * 3.7 + f * 5.1) * 91.3), an = mix((f + u * .85) * .698, (u - .5) * 2.3, throw_ * step(3., f)), len = mix(.6, 1.36, w * w) * (1. + .12 * throw_), fat = .055 + .075 * fract(sin(s + f * 9.7) * 17.9); vec2 d = vec2(sin(an), cos(an)); float t = clamp(dot(p, d) / len, 0., 1.), neck = mix(.17, .028, smoothstep(.1, .72, t));
      float arm = (1. - smoothstep(neck * .5, neck * 1.7, length(p - d * len * t))) * step(w, .82), drop = 1. - smoothstep(fat * .5, fat * 1.65, length(p - d * len)); arm = max(arm * .9, drop); h = h + arm - h * arm; }
  }
  h *= .8; gl_FragColor = vec4(h, h * vA.y, 0., 1.);
}`;

export class Effects {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.time = 0; this.u = { value: 0 }; this.lights = []; this.flashes = []; this.calm = 1; this.sprites = this.trails = null;       // those two sign in themselves
    const uniforms = { uTime: this.u, uBox: LIGHT.uBox, tGrain: LIGHT.tGrain };
    // a0: x y z born   a1: radius, -, -, life   a2: colour, strength   a3: kind, angle, and for a trap how far it has grown back and how far it has closed
    this.marks = pool(MARKS, band(), 4, scene, 7, () => this.time); this.marks.n = MARKS - KEPT; this.kept = {}; this.places = new Map(); this.markUntil = 0;
    const mm = this.markMesh = new T.Mesh(this.marks.geo, new T.ShaderMaterial({ name: 'ground marks', vertexShader: MARK_V, fragmentShader: MARK_F, uniforms, transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true })); mm.name = 'effect marks'; mm.frustumCulled = false; mm.renderOrder = 2; scene.add(mm);
    // The cheese map: how high the cheese lies on every spot in town, and how much of it is mozzarella.
    this.map = new T.WebGLRenderTarget(MAP_W, MAP_H, { format: T.RGFormat, type: T.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); LIGHT.tSplat.value = this.map.texture;
    this.stamps = pool(24, quad, 2); this.stampScene = new T.Scene(); this.stampCam = new T.Camera(); this.queue = [];
    const sm = new T.Mesh(this.stamps.geo, new T.ShaderMaterial({ vertexShader: STAMP_V, fragmentShader: STAMP_F, uniforms, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor })); sm.frustumCulled = false; this.stampScene.add(sm);
    this.courtAngle = 0; this.splats = 0; this.fused = {}; this.dripped = new Set(); this.wipe();
    // The turning court: how hot its gap is and should be, a flare on top of that, how fast it goes round. rim: eight lights that stand in the gap, so that everyone near it is lit from there.
    this.impact = { k: 0, age: 0, life: 0 };
    this.hot = { heat: 0, want: 0, until: 0, kick: 0, spin: 0, grind: 0 }; this.gold = { r: 0, k: 0, v: 0 }; this.front = { r: 0, k: 0, t: 9, x: 0, z: 0 };
    this.rim = Array.from({ length: 8 }, (_, i) => ({ x: sin((i + 0.5) * PI / 4) * 6.7, z: cos((i + 0.5) * PI / 4) * 6.7, r: 3.3, k: 0 }));
  }
  // ---------- bits ----------
  // A handful thrown out in all directions, or mostly along (dx, dz). shape: crumb, drop, star, puff, spark or tuft, see KIND in sprites.js.
  burst(e, shape, n, color, { v = 4, up = 4, y = 0.7, size = 0.12, life = 0.7, spread = PI, r = 0.1 } = {}) {
    const s = this.sprites; if (!s || e.type === 'bark') return;                 // the bark's dust jumps where its front passes, see PLAY.bark in sprites.js
    // A third hit already throws cheese from each cat. Keep this second
    // spray below the crown so its three points still read through it.
    if (e.type === 'strike' && shape === 'drop') { n *= .5; y *= .7; up *= .79; size *= .8; }
    if (e.type === 'hit' && shape === 'spark') size *= .76;
    const along = e.dx || e.dz ? atan2(e.dx, e.dz) : null; n = ceil(n * this.calm);
    for (let i = 0; i < n; i++) { const a = along === null ? random() * PI * 2 : along + between(-spread, spread), w = v * between(0.45, 1.1), c = Array.isArray(color) ? color[i % color.length] : color; s.add(shape, e.x + sin(a) * r, y + between(-0.1, 0.1), e.z + cos(a) * r, sin(a) * w, up * between(0.5, 1.1), cos(a) * w, life * between(0.75, 1.25), c, size * between(0.7, 1.35)); }
  }
  // Dust squeezed out all round a circle.
  ringOf(x, z, r, shape, n, color, { v = 2, up = 1, size = 0.3, life = 0.7, y = 0.15 } = {}) { const s = this.sprites; if (!s) return; n = ceil(n * this.calm); for (let i = 0; i < n; i++) { const a = (i + random() * 0.6) / n * PI * 2; s.add(shape, x + sin(a) * r, y, z + cos(a) * r, sin(a) * v, up * between(0.6, 1.2), cos(a) * v, life * between(0.8, 1.2), color, size * between(0.7, 1.3)); } }

  // ---------- marks ----------
  mark(kind, x, z, r, color, life = 0.45, { angle = 0, a = 0.9, y = 0.17 } = {}) {
    // A swipe through the air is a ribbon. Bella's own come from trails.js by themselves; theirs are always magenta.
    if (kind === 'arc') { if (r < 2) this.trails?.arc(x, z, r, y > 0.75 ? TEAM.foe : TEAM.teal, life, angle, a < 0 ? -1 : 1, y); return -1; }
    if (kind === 'warn') color = TEAM.foe; if (kind === 'bark') { color = TEAM.teal; r = 6.7; y = 0.16; }
    const i = this.marks.next(); this.lay(i, x, y, z, this.time, r, life, color, a, MARK[kind], angle, kind === 'crack' ? random() : 0, 0); this.markUntil = max(this.markUntil, this.time + life); return i;
  }
  // h and w: two more sizes, for the marks that stand up.
  lay(i, x, y, z, born, r, life, color, a, kind, angle, p, q, h = 0, w = 0) { C.set(color); this.marks.put(i, x, y, z, born, r, h, w, life, C.r, C.g, C.b, a, kind, angle, p, q); }
  // Marks that stay as long as something is true. The last few places are theirs, so a busy fight never overwrites them.
  keep(name, on, x, z, r, color, a = 0.7, kind = name === 'target' ? 'target' : 'hold', p = 0, q = 0, h = 0, w = 0) {
    if (!on) { if (this.kept[name]) { this.marks.off(this.places.get(name)); this.kept[name] = false; } return; }
    let i = this.places.get(name); if (i === undefined) { if (this.places.size >= KEPT) return; this.places.set(name, i = MARKS - 1 - this.places.size); }
    this.lay(i, x, kind === 'rise' ? 0.03 : h || 0.15, z, this.time - 1, r, 1e6, name === 'target' ? 0xff4d8a : color, a, MARK[kind], 0, p, q, h, w); this.kept[name] = true;
  }
  // Every net and Swiss floor shows how near a cat must come. It dims once it has gone off and draws itself again as it grows back.
  traps(sim) {
    const now = this.armed ||= new Set(); now.clear();
    if (sim) for (const it of sim.items) {
      if (it.spent || it.type !== 'net' && it.type !== 'swiss') continue; const net = it.type === 'net', name = 'trap ' + it.spot, fuse = net && it.fuse ? it.fuse - sim.tick : 0; now.add(name);
      if (fuse > 0) this.fused[name] = max(this.fused[name] || 0, fuse); else delete this.fused[name];
      if (net) { const sheen = 'wet ' + it.spot; now.add(sheen); this.keep(sheen, !(it.cool > 0) && !fuse, it.x, it.z, 1.7, 0xffffff, 1, 'wet', 1, 0, 0.18); if (!this.dripped.has(it.spot)) this.drip(it); }
      this.keep(name, true, it.x, it.z, net ? 2.3 : 2, fuse > 0 ? 0xffe9b0 : TEAM.teal, 0.8, 'trap', net && it.cool > 0 ? min(0.999, 1 - it.cool / NET_REARM[it.age]) : 1, fuse > 0 ? max(0.02, 1 - fuse / this.fused[name]) : 0);
    }
    for (const name in this.kept) if (/^(trap|wet) /.test(name) && this.kept[name] && !now.has(name)) this.keep(name, false);
  }
  // Fresh cheese drips off a net all evening, so when the night starts, the stones under it are wet with it.
  drip(it) { this.dripped.add(it.spot); for (const [x, z, r] of [[-0.9, 0.55, 0.42], [0.5, 1.15, 0.5], [1.1, -0.5, 0.38], [-0.3, -1.05, 0.46]]) this.splat(it.x + x + between(-0.2, 0.2), it.z + z + between(-0.2, 0.2), r * between(0.85, 1.2), { mozz: 0.15 }); }
  net(x, z) { this.trails?.net(x, z); }

  // ---------- the great moments ----------
  // The town turns. want: how hot the gap round the court gets, for how many seconds. kick: a flare on top, which dies away. A knock warms it, every clunk makes it flare.
  forge(want, secs = 1, kick = 0) { const h = this.hot; h.want = want; h.until = this.time + secs; h.kick = max(h.kick, kick); }
  // A wave of gold that runs out from the court through the joints of the street.
  wave(k = 1, speed = 13) { this.gold.r = GAP_R; this.gold.k = k; this.gold.v = speed; }
  // Bella barks: rings of pressed air fly out ahead of her, one inside the other, and their front lights the stones as it passes.
  boom(x, z, dx, dz) {
    const face = atan2(dx, dz), put = (kind, wait, life, r, h, w, y, a) => this.lay(this.marks.next(), x + dx * 0.4, y, z + dz * 0.4, this.time + wait, r, life, TEAM.teal, a, kind, face, random(), 0, h, w);
    for (const [wait, far, high, a] of [[0, 6.7, 1.75, 1], [0.06, 5.5, 1.45, 0.75], [0.12, 4.2, 1.15, 0.6]]) put(MARK.wall, wait, 0.56, far, high, 0.42, 0.06, a);
    for (const [wait, far, wide, thick, a] of [[0, 6.2, 2.3, 0.8, 0.9], [0.07, 5.2, 1.7, 0.66, 0.75], [0.14, 4, 1.15, 0.5, 0.6]]) put(MARK.hoop, wait, 0.52 + wait * 0.6, far, wide, thick, 1.1, a);
    this.markUntil = max(this.markUntil, this.time + 0.8); Object.assign(this.front, { x, z, t: 0 }); const to = SHOW.sBoomTo.value; to[0] = dx; to[1] = dz;
  }
  // Everything above from one frame to the next, and what mat-street.js needs to know of it.
  glowing(dt) {
    const h = this.hot, g = this.gold, b = this.front, calm = this.calm < 1 ? 0.6 : 1, by = this.courtAngle - (this.angleWas ?? this.courtAngle); this.angleWas = this.courtAngle;
    if (dt > 0) { h.spin += ((abs(by) < 0.4 ? by / dt : 0) - h.spin) * min(1, dt * 16); h.grind = min(1, abs(h.spin) / 1.5); const to = max(h.until > this.time ? h.want : 0, h.grind * 0.75); h.heat += (to - h.heat) * min(1, dt * (to > h.heat ? 6 : 1.7)); h.kick *= exp(-dt * 3.4); if (h.heat < 0.004 && !to) h.heat = 0; if (h.kick < 0.004) h.kick = 0; }
    const heat = this.heat = (h.heat + h.kick) * calm, on = heat > 0.02, [f, m] = [SHOW.sForge.value, SHOW.sBoom.value];
    g.r += g.v * dt; g.k *= exp(-dt * 1.9); if (g.k < 0.01 || g.r > 34) g.k = 0; b.t += dt; const run = min(1, b.t / 0.5); b.r = 6.9 * (0.1 + 0.9 * (1 - (1 - run) ** 2.1)); b.k = run < 1 ? 1.25 * (1 - run) ** 0.8 : 0;
    f[0] = on ? heat : 0; f[1] = h.grind; f[2] = g.r; f[3] = g.k * calm; m[0] = b.x; m[1] = b.z; m[2] = b.r; m[3] = b.k * calm;
    this.keep('seam', on, 0, 0, GAP_R, TEAM.gold, 1, 'rise', heat, this.courtAngle / PI / 2, 2.1 + 1.7 * min(1.6, heat), 0.05); for (const l of this.rim) l.k = heat * 0.62;
  }

  // ---------- splats ----------
  // Cheese thrown on the ground, to stay until dawn. dir: which way it was going. fling: 0 dropped straight down, 1 flung. web: the strings of a net, as they fell.
  splat(x, z, r, { mozz = 0, dx = 0, dz = 0, fling = 0, web = false } = {}) {
    if (web) fling = 2;
    const d = hypot(x, z), seed = random() * 40, ang = dx || dz ? atan2(dx, dz) : random() * PI * 2; this.splats++;
    if (d > COURT_R - r * 1.7) this.queue.push([x, z, r, ang, seed, mozz, fling, 0]);
    if (d < COURT_R + r * 1.7) { const a = -this.courtAngle, c = cos(a), s = sin(a); this.queue.push([x * c + z * s, -x * s + z * c, r, ang + a, seed, mozz, fling, 1]); }
  }
  wipe() { const r = this.renderer, old = r.getRenderTarget(), c = r.getClearColor(new T.Color()), a = r.getClearAlpha(); r.setRenderTarget(this.map); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(old); r.setClearColor(c, a); this.queue.length = 0; this.splats = 0; }
  stampAll() {
    if (!this.queue.length) return; const q = this.queue.splice(0, 24), r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear;
    q.forEach((s, i) => this.stamps.put(i, ...s)); this.stamps.geo.instanceCount = q.length;
    r.autoClear = false; r.setRenderTarget(this.map); r.render(this.stampScene, this.stampCam); r.setRenderTarget(old); r.autoClear = auto;
  }

  // ---------- light ----------
  // A flash that really lights the street, the walls and everyone near it.
  flash(x, z, r = 4, k = 1, life = .25) {
    if (this.flashes.length >= 8) this.flashes.shift();
    if (this.calm < 1) k *= .5;
    this.flashes.push({ x, z, r, k0: k, k, t: 0, life });
    // The town reads these before update(). Include the frame of contact.
    this.collectLights();
  }
  collectLights() {
    this.lights.length = 0;
    this.lights.push(...this.flashes);
    if (this.heat > .02) this.lights.push(...this.rim);
  }
  // The dominant coloured reflection is sharper than the pool on the street.
  // A later, smaller hit can take over as soon as the first fades below it.
  pulse(x, y, z, color, radius, k, life) {
    if (this.calm < 1) k *= .4;
    const p = this.impact;
    if (p.k > k) return;
    Object.assign(p, { x, y, z, color, radius, k, k0: k, age: 0, life });
  }
  reflectImpact(dt) {
    const p = this.impact, pos = LIGHT.uImpact.value;
    if (p.k > 0) {
      p.age += dt;
      p.k = p.k0 * max(0, 1 - p.age / p.life) ** 1.5;
    }
    if (p.k > 0) {
      pos.set(p.x, p.y, p.z, 1 / (p.radius * p.radius));
      LIGHT.uImpactColor.value.setHex(p.color).multiplyScalar(p.k);
    } else pos.w = 0;
  }

  update(dt, courtAngle) {
    this.time += dt; this.u.value = this.time; this.courtAngle = courtAngle;
    let n = 0;
    for (const l of this.flashes) {
      l.t += dt;
      if (l.t >= l.life) continue;
      l.k = l.k0 * (1 - l.t / l.life) ** 1.5;
      this.flashes[n++] = l;
    }
    this.flashes.length = n;
    this.glowing(dt);
    this.collectLights();
    this.reflectImpact(dt);
    let on = this.markUntil > this.time; for (const k in this.kept) on ||= this.kept[k]; this.markMesh.visible = on; this.stampAll();
  }
  clear() { this.dripped.clear(); this.marks.clear(); this.markUntil = 0; this.lights.length = this.flashes.length = 0; this.impact.k = 0; this.reflectImpact(0); this.kept = {}; this.places.clear(); this.fused = {}; Object.assign(this.hot, { heat: 0, want: 0, until: 0, kick: 0, spin: 0, grind: 0 }); this.gold.k = 0; this.front.t = 9; this.angleWas = undefined; this.glowing(0); }
}
