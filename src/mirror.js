// Water that really mirrors. Desktop only: a phone paints its puddles from the lantern map instead (mat-street.js).
//
// Before the picture itself, the town is drawn once more from under the street, by a camera that stands as far below the ground as the real one stands
// above it. Whatever that camera sees at a spot of the ground is what still water there shows: houses, lanterns, cats, sparks. Seen from down there left
// and right are swapped, so a pixel of the street only has to look itself up at (1 - x, y) and needs no matrix at all.
//
// The street's shader is not changed in its own file. teach() adds to it while it is being built, and keeps every line it had, for when a step switches the
// mirror off. If the line it hangs on to is ever gone, the street stays as it is on a phone and `ready` is false; tests/tiers.test.mjs says so out loud.
import * as T from 'three';

const { min, max, round, sqrt, sign } = Math;
const TOP = 40;                      // from this high up (the planning map) puddles are gone, so nothing needs mirroring
// Flat on the ground, below it, or painted by the water itself: none of it belongs in a mirror that lies in the street. Nor does the street, which reads the mirror,
// nor the halos: they add light but claim to cover what is behind them, and would leave black discs in the water. The blur below makes up for them.
const NOT_IN_IT = new Set(['meadow', 'sky', 'stars', 'moon', 'mountains', 'mist', 'effect marks', 'lantern halos']);

const PARS = `
uniform sampler2D tPuddle; uniform vec4 uPuddle; uniform float uFlood;
// What stands over this spot, seen in water that leans a little (lean) and is not quite clear (blur, in halvings of the picture).
vec4 mirrored(vec2 lean, float blur) { vec2 at = gl_FragCoord.xy * uPuddle.xy; return textureLod(tPuddle, clamp(vec2(1. - at.x - lean.x, at.y - lean.y), .002, .998), blur); }
// The same on rough wet stone, where every light is drawn out toward you into a long soft streak.
vec4 smeared(vec2 lean, float blur, float long_) {
  vec4 c = mirrored(lean, blur) * .3; c += (mirrored(lean + vec2(0., long_), blur) + mirrored(lean - vec2(0., long_), blur)) * .22; return c + (mirrored(lean + vec2(0., long_ * 2.3), blur + .7) + mirrored(lean - vec2(0., long_ * 2.3), blur + .7)) * .13;
}
// It has rained harder here than on a phone. Puddles stand higher, and there are more of them: in the hollows, never along the gold, never where the pictures end.
float flooded(float deep, vec2 p, vec4 slow) {
  float gold = smoothstep(1.15, 2.1, abs(p.x)) + smoothstep(13.4, 14.6, p.y) + smoothstep(-13.6, -14.8, p.y), hollow = smoothstep(.47, .62, texture2D(tGrain, p * .061 + .37).r * .72 + slow.a * .28);
  float edge = smoothstep(17.8, 16.6, abs(p.x)) * smoothstep(21.4, 20.4, p.y) * smoothstep(-26.6, -25., p.y); return max(deep * (1. + .35 * uFlood), hollow * .9 * uFlood * clamp(gold, 0., 1.) * edge);
}
`;
// c is the light so far. water: standing water, 0 to 1. damp: wet stone. The rest are the street shader's own names.
const LOOK = `
  if (uPuddle.z > .5) {
    float nv_ = max(dot(n, v), 0.), grazing = pow(1. - nv_, 3.), near_ = 14. / max(8., length(cameraPosition - p));
    if (water > .01) {
      // Still water: the town as it is, bent by the ripples, over the night sky wherever nothing stands. A little of the sky lies on all of it, or the dark sides of things would be holes.
      vec4 m = mirrored(n.xz * .2 * near_, 0.); vec3 up_ = (puddle(p, v, reflect(-v, n), foot) * 1.7 + uSkyUp * vec3(.1, .17, .34)) * (.35 + .65 * pool) * (.72 + .9 * grazing);
      c += water * (m.rgb * (.74 + .26 * grazing) + min(mirrored(n.xz * .2 * near_, 4.6).rgb, vec3(1.5)) * .5 + up_ * (1. - .72 * min(m.a, 1.))) + (uSkyUp * .3 + uLamp * .1 * uLampK) * (pool * water * (1. - water) * 2.4);
    }
    float film = max(damp, WET_ALL * uFlood) * (1. - water) * (1. - me) * (1. - cheese.a) * uWet;
    if (film > .02) { vec4 m = smeared(n.xz * .13 * near_, 2.2, .011 * near_); c += (m.rgb * (.5 + .5 * grazing) + streak(p, n, v, 0.) * .45) * film * (.4 + .6 * ao); }
    // Polished brass is a mirror too, a golden one.
    if (me > .3) { vec4 m = smeared(n.xz * .16 * near_, 1.6 + 2. * (1. - sm), .006 * near_); c += m.rgb * alb * me * 1.5 * (.4 + .6 * ao); }
  } else {`;
// The one line of the street's shader that draws lanterns and sky in the wet. teach() puts itself round it.
const WET = /^.*\bstreak\(.*\bpuddle\(.*$/m, SLOW = /vec4 slow = texture2D\(tGrain, at \* \.047\), g = texture2D\(tGrain, at \* \.37\);/;

// Adds the mirror to a street shader, as text. Returns null if the shader is not the one this was written for.
export function wetter(frag) {
  if (!WET.test(frag) || !frag.includes('void main() {')) return null;
  // After rain no stone is quite dry: the least film there is, on the open street and elsewhere.
  let out = frag.replace('void main() {', () => `${PARS}const float WET_ALL = ${SLOW.test(frag) ? '.36' : '.22'};
void main() {`).replace(WET, line => `${LOOK}\n${line}\n  }`); return out.replace(SLOW, line => `${line} land.b = mix(land.b, flooded(land.b, at, slow) * smoothstep(${TOP}., 30., cameraPosition.y), step(.001, uFlood));`);
}

export class Mirror {
  // most: pixels in the mirrored picture. A small window gets one as sharp as the scene, a large one never pays for more than this.
  constructor(view, { most = 0.95e6, flood = 1 } = {}) {
    this.view = view; this.most = most; this.on = true; this.ready = this.lit = false; this.hidden = []; this.taught = []; this.leave = [];
    this.picture = new T.WebGLRenderTarget(4, 4, { format: T.RGBAFormat, type: T.HalfFloatType, stencilBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter }); this.picture.texture.name = 'puddles';
    this.u = { tPuddle: { value: this.picture.texture }, uPuddle: { value: new T.Vector4(1, 1, 0, 0) }, uFlood: { value: flood } }; this.flood = flood;
    this.cam = new T.PerspectiveCamera(); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; this.plane = new T.Plane(); this.clip = new T.Vector4(); this.q = new T.Vector4(); this.was = new T.Color();
    view.scene.traverse(o => { const kind = String(o.material?.userData?.kind || ''); if (o.isMesh && kind.startsWith('street')) { this.teach(o.material); this.leave.push(o); } else if (NOT_IN_IT.has(o.name) || o === view.shadows.shade) this.leave.push(o); });
  }
  // Must run before the shader is built for the first time.
  teach(m) {
    if (this.taught.includes(m)) return; this.taught.push(m); const before = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (s, r) => { before.call(m, s, r); const f = wetter(s.fragmentShader); if (!f) return; this.ready = true; Object.assign(s.uniforms, this.u); s.fragmentShader = f; };
    m.customProgramCacheKey = () => `${key.call(m)} mirrored`;
  }
  resize(w, h) { const k = min(1, sqrt(this.most / max(1, w * h))); this.picture.setSize(max(4, round(w * k)), max(4, round(h * k))); this.u.uPuddle.value.x = 1 / w; this.u.uPuddle.value.y = 1 / h; }
  // The real camera, turned upside down through the ground. Its near limit is laid flat onto the water, so that nothing below the street gets in the way.
  aim(from) {
    const c = this.cam, e = from.matrixWorld.elements, m = c.matrixWorld.elements, p = c.projectionMatrix, P = p.elements, { clip, q } = this;
    m[0] = -e[0]; m[1] = e[1]; m[2] = -e[2]; m[4] = e[4]; m[5] = -e[5]; m[6] = e[6]; m[8] = e[8]; m[9] = -e[9]; m[10] = e[10]; m[12] = e[12]; m[13] = -e[13]; m[14] = e[14]; m[3] = m[7] = m[11] = 0; m[15] = 1;
    c.matrixWorldInverse.copy(c.matrixWorld).invert(); p.copy(from.projectionMatrix); c.near = from.near; c.far = from.far; c.fov = from.fov; c.aspect = from.aspect;
    const l = this.plane.set(UP, -0.015).applyMatrix4(c.matrixWorldInverse); clip.set(l.normal.x, l.normal.y, l.normal.z, l.constant);
    q.set((sign(clip.x) + P[8]) / P[0], (sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(q)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w; c.projectionMatrixInverse.copy(p).invert();
  }
  // Before the main picture, never from inside it: batch.js can only make ready for one picture at a time.
  draw(r, scene, camera) {
    const on = this.on && this.ready && camera.position.y < TOP; this.u.uPuddle.value.z = on ? 1 : 0; this.u.uFlood.value = this.on ? this.flood : 0; if (!on) return;
    this.aim(camera); const { hidden } = this, S = this.view.shadows, moon = S.moon.shadow, near = S.near.shadow, a = moon.needsUpdate, b = near.needsUpdate, back = scene.background, alpha = r.getClearAlpha(); r.getClearColor(this.was);
    // Last frame's shadows do for a puddle, and the main picture draws the new ones. Only the very first time there are none yet, so they are drawn here.
    if (this.lit) moon.needsUpdate = near.needsUpdate = false; scene.background = null; r.setClearColor(0, 0); hidden.length = 0; for (const o of this.leave) if (o.visible) { o.visible = false; hidden.push(o); }
    r.setRenderTarget(this.picture); r.render(scene, this.cam);
    for (const o of hidden) o.visible = true; scene.background = back; r.setClearColor(this.was, alpha); if (this.lit) { moon.needsUpdate = a; near.needsUpdate = b; } this.lit = true;
  }
  // The graphics chip came back empty, shadows and all.
  restore() { this.lit = false; }
  bytes() { return this.picture.width * this.picture.height * (8 * 1.33 + 4); }
}
const UP = new T.Vector3(0, 1, 0);
