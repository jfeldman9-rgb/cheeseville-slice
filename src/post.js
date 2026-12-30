// From the scene to the screen. Everything is drawn in linear light with real brightness: 0.2 is moonlit stone, 5 is a flame.
// Then the hot parts glow, a tone curve folds it all into what a screen can show, and a grade gives each hour its colours.
//
// Three ways to get there, picked once when the page loads (?path=):
//   hdr     the scene goes into a slim HDR picture with 4x smoothing, and a last pass finishes it. The default.
//   noaa    the same without the 4x smoothing; the last pass smooths edges itself. For chips that find 4x slow.
//   direct  straight to the canvas, with the tone curve inside every material. No glow. The fallback when HDR is missing.
import * as T from 'three';
import { GRADES } from './sky.js';

const { min, max, ceil, round } = Math;
export const GLOW_FROM = 1.2, LEVELS = 4, LUT = 32;

// Khronos PBR Neutral: colours up to about 0.76 come through as painted, brighter ones roll off and pale toward white.
const CURVE = `
vec3 toneCurve(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), off = x < .08 ? x - 6.25 * x * x : .04; c -= off;
  float p = max(c.r, max(c.g, c.b)); if (p < .76) return c;
  float q = 1. - .0576 / (p - .52); c *= q / p;
  return mix(vec3(q), c, 1. / (.15 * (p - q) + 1.));
}
`;
const VERT = 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const HEAD = 'precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tFrom; uniform vec2 uTexel;\n';
// The first step down keeps only what is hotter than GLOW_FROM. Very bright specks count for less, so they don't twinkle.
const HOT = `${HEAD}
vec3 hot(vec2 d) { vec3 c = min(texture(tFrom, vUv + d * uTexel).rgb, vec3(24.)); float l = max(c.r, max(c.g, c.b)); return c * max(0., l - ${GLOW_FROM.toFixed(2)}) / max(l, .001); }
void main() {
  vec3 a = hot(vec2(-1., -1.)), b = hot(vec2(1., -1.)), c = hot(vec2(-1., 1.)), d = hot(vec2(1., 1.));
  vec4 w = 1. / (1. + vec4(max(a.r, a.g), max(b.r, b.g), max(c.r, c.g), max(d.r, d.g)));
  o = vec4((a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w), 1.);
}`;
const DOWN = `${HEAD}
void main() { vec2 e = uTexel; o = vec4((texture(tFrom, vUv).rgb * 4. + texture(tFrom, vUv - e).rgb + texture(tFrom, vUv + e).rgb + texture(tFrom, vUv + vec2(e.x, -e.y)).rgb + texture(tFrom, vUv + vec2(-e.x, e.y)).rgb) / 8., 1.); }`;
const UP = `${HEAD} uniform float uK;
void main() {
  vec2 e = uTexel; vec3 c = texture(tFrom, vUv + vec2(-e.x * 2., 0.)).rgb + texture(tFrom, vUv + vec2(e.x * 2., 0.)).rgb + texture(tFrom, vUv + vec2(0., e.y * 2.)).rgb + texture(tFrom, vUv - vec2(0., e.y * 2.)).rgb;
  c += 2. * (texture(tFrom, vUv - e).rgb + texture(tFrom, vUv + e).rgb + texture(tFrom, vUv + vec2(e.x, -e.y)).rgb + texture(tFrom, vUv + vec2(-e.x, e.y)).rgb); o = vec4(c / 12. * uK, 1.);
}`;
const LAST = smooth => `${HEAD} precision highp sampler3D;
uniform sampler2D tGlow; uniform sampler3D tGrade; uniform float uExposure, uGlow, uEdge, uTime; uniform vec2 uAspect;
${CURVE}
float luma(vec3 c) { float l = dot(c, vec3(.3, .59, .11)); return l / (1. + l); }
vec3 scene() {
  vec3 m = texture(tFrom, vUv).rgb;
${smooth ? `  // Smooth edges along their own direction. Compared after folding, or a flame's edge would drown everything else.
  float lm = luma(m), a = luma(texture(tFrom, vUv - uTexel).rgb), b = luma(texture(tFrom, vUv + vec2(uTexel.x, -uTexel.y)).rgb), c = luma(texture(tFrom, vUv + vec2(-uTexel.x, uTexel.y)).rgb), d = luma(texture(tFrom, vUv + uTexel).rgb);
  float lo = min(lm, min(min(a, b), min(c, d))), hi = max(lm, max(max(a, b), max(c, d))); if (hi - lo < max(.02, hi * .1)) return m;
  vec2 way = vec2((c + d) - (a + b), (a + c) - (b + d)); way = clamp(way / (min(abs(way.x), abs(way.y)) + max((a + b + c + d) * .03, .008)), -8., 8.) * uTexel;
  vec3 near = .5 * (texture(tFrom, vUv - way / 6.).rgb + texture(tFrom, vUv + way / 6.).rgb), far = near * .5 + .25 * (texture(tFrom, vUv - way * .5).rgb + texture(tFrom, vUv + way * .5).rgb);
  float l = luma(far); return l < lo || l > hi ? near : far;` : '  return m;'}
}
void main() {
  vec3 c = scene() + texture(tGlow, vUv).rgb * uGlow; vec2 d = (vUv - .5) * uAspect;
  c = toneCurve(c * uExposure * (1. - uEdge * smoothstep(.12, .62, dot(d, d))));
  c = mix(pow(max(c, 0.), vec3(.41666)) * 1.055 - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308))));
  c = texture(tGrade, c * ${((LUT - 1) / LUT).toFixed(5)} + ${(0.5 / LUT).toFixed(5)}).rgb;
  // A grain of noise, half a step of the screen's own scale, so night skies don't band.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)) + uTime)); o = vec4(c + (n - .5) / 255., 1.);
}`;

// One hour's grade: shadows lean one way, highlights another. In and out are what the screen shows, 0 to 1.
const mixed = (a, b, k) => a + (b - a) * k;
export function grade(g, r, gr, b, out = []) {
  const l = r * 0.2126 + gr * 0.7152 + b * 0.0722, dark = (1 - min(1, l / 0.45)) ** 1.5, light = max(0, (l - 0.4) / 0.6) ** 1.2, s = mixed(g.color[0], g.color[1], min(1, l * 1.4)), c = [r, gr, b];
  for (let i = 0; i < 3; i++) { let v = l + (c[i] - l) * s; v = v + g.shadows[i] * dark * (0.25 + l) + g.lights[i] * light; v = mixed(v, v * v * (3 - 2 * v), g.contrast); out[i] = min(1, max(0, v)); }
  return out;
}
function table(g) { const t = new Float32Array(LUT ** 3 * 3), o = []; let i = 0; for (let b = 0; b < LUT; b++) for (let r2 = 0; r2 < LUT; r2++) for (let r = 0; r < LUT; r++) { grade(g, r / (LUT - 1), r2 / (LUT - 1), b / (LUT - 1), o); t[i++] = o[0] * 255; t[i++] = o[1] * 255; t[i++] = o[2] * 255; } return t; }

// Can this browser draw into the slim HDR format, and with 4x smoothing? Asked once, with a real framebuffer.
function canDraw(gl, format, samples) {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false;
  const most = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES); if (samples && !(most && most.length && most[0] >= samples)) return false;
  const f = gl.createFramebuffer(), b = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.bindRenderbuffer(gl.RENDERBUFFER, b); if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, 4, 4); else gl.renderbufferStorage(gl.RENDERBUFFER, format, 4, 4);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.deleteFramebuffer(f); gl.deleteRenderbuffer(b); return ok;
}
// Which way to draw, decided before the renderer exists because the canvas itself differs. Returns { path, hdr, samples, depth }.
export function choosePath(want, tier) {
  if (want === 'direct') return { path: 'direct' };
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return { path: 'direct' };
  const formats = tier.hdr === 'half' ? ['half', 'r11'] : ['r11', 'half'], code = { half: gl.RGBA16F, r11: gl.R11F_G11F_B10F }; let out = { path: 'direct' };
  for (const samples of want === 'noaa' ? [0] : [tier.samples, 0]) { const hdr = formats.find(f => canDraw(gl, code[f], samples)); if (hdr) { out = { path: samples ? 'hdr' : 'noaa', hdr, samples, depth: tier.depth }; break; } }
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return out;
}
// The direct path has no last pass, so every material finishes its own colours. Must run before the first shader is built.
export function finishInMaterials() {
  T.ShaderChunk.colorspace_pars_fragment += CURVE;
  T.ShaderChunk.colorspace_fragment = 'gl_FragColor = linearToOutputTexel(vec4(toneCurve(gl_FragColor.rgb), gl_FragColor.a));';
}

const FORMAT = { r11: { format: T.RGBFormat, type: T.UnsignedInt101111Type }, half: { format: T.RGBAFormat, type: T.HalfFloatType } }, BYTES = { r11: 4, half: 8 };
export class Post {
  constructor(renderer, how) {
    this.renderer = renderer; Object.assign(this, how); this.levels = LEVELS; this.w = this.h = 0; this.glowK = 0.85; this.on = { glow: true, grade: true };
    if (this.path === 'direct') return; if (this.depth === 16) this.slimDepth(renderer.getContext()); if (this.samples) this.discard(renderer.getContext());
    const slim = { ...FORMAT[this.hdr], depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    this.picture = new T.WebGLRenderTarget(4, 4, { ...slim, depthBuffer: true, resolveDepthBuffer: false, samples: this.samples });
    this.glow = Array.from({ length: LEVELS }, () => new T.WebGLRenderTarget(4, 4, slim));
    const pass = (frag, uniforms, o = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms: { tFrom: { value: null }, uTexel: { value: new T.Vector2() }, ...uniforms }, depthTest: false, depthWrite: false, ...o });
    this.hot = pass(HOT, {}); this.down = pass(DOWN, {}); this.up = pass(UP, { uK: { value: 0.8 } }, { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor });
    // The grade is a 32-step cube of colours. The hours are baked once and mixed on the processor, and only when the hour moves.
    this.tables = Object.fromEntries(Object.entries(GRADES).map(([k, g]) => [k, table(g)])); this.cube = new T.Data3DTexture(new Uint8Array(LUT ** 3 * 4).fill(255), LUT, LUT, LUT); this.cube.minFilter = this.cube.magFilter = T.LinearFilter; this.cube.unpackAlignment = 1; this.hourWas = '';
    this.last = pass(LAST(!this.samples), { tGlow: { value: this.glow[0].texture }, tGrade: { value: this.cube }, uExposure: { value: 1 }, uGlow: { value: 1 }, uEdge: { value: 0.3 }, uTime: { value: 0 }, uAspect: { value: new T.Vector2(1, 1) } });
    const tri = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.scene = new T.Scene(); this.mesh = new T.Mesh(tri, this.last); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false; this.cam = new T.Camera(); this.setHour({ deep: 1 });
  }
  // three.js always asks for 24 bits of depth, which the chip stores as 32. At 4x that is 8 MB more than a phone needs to spend.
  slimDepth(gl) { for (const [k, at] of [['renderbufferStorage', 1], ['renderbufferStorageMultisample', 2]]) { const make = gl[k].bind(gl); gl[k] = (...a) => { if (a[at] === gl.DEPTH_COMPONENT24) a[at] = gl.DEPTH_COMPONENT16; make(...a); }; } }
  // Once the samples are combined nobody needs them again, nor the depth. Phones draw in tiles and would copy all of that out to
  // memory every frame unless told not to. three.js only says so on one headset, so say it here, right round its combining step.
  discard(gl) {
    const blit = gl.blitFramebuffer.bind(gl), depth = [gl.DEPTH_ATTACHMENT], color = [gl.COLOR_ATTACHMENT0]; this.on.discard = true;
    gl.blitFramebuffer = (...a) => { const ours = this.on.discard && this.renderer.getRenderTarget() === this.picture; if (ours) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, depth); blit(...a); if (ours) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, color); };
  }
  // Scene pixels. The canvas keeps its own size, so a step in sharpness never makes the page flash.
  resize(w, h) {
    this.w = w; this.h = h; if (this.path === 'direct') return;
    this.picture.setSize(w, h); this.glow.forEach((t, i) => t.setSize(max(1, ceil(w / (4 << i))), max(1, ceil(h / (4 << i))))); this.last.uniforms.uAspect.value.set(min(1, w / h) * 1.05, min(1, h / w) * 1.05);
  }
  // hour: weights for dusk, deep, midnight and dawn. Only rebuilt once an hour has moved by a hundredth.
  setHour(hour) {
    if (this.path === 'direct') return; const names = Object.keys(this.tables).filter(n => hour[n] > 0.001), key = names.map(n => n + round(hour[n] * 100)).join(); if (key === this.hourWas) return; this.hourWas = key;
    const d = this.cube.image.data, w = names.map(n => hour[n]), t = names.map(n => this.tables[n]); let e = 0; names.forEach((n, i) => { e += w[i] * GRADES[n].exposure; });
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) for (let c = 0; c < 3; c++) { let v = 0; for (let k = 0; k < t.length; k++) v += t[k][j + c] * w[k]; d[i + c] = v + 0.5; }
    this.cube.needsUpdate = true; this.last.uniforms.uExposure.value = e;
  }
  // Where the scene goes. Shaders are built for the picture they draw into, so this must also be set before they are warmed up.
  get target() { return this.path === 'direct' ? null : this.picture; }
  pass(mat, from, to, keep = false) {
    const r = this.renderer; mat.uniforms.tFrom.value = from.texture; mat.uniforms.uTexel.value.set(1 / from.width, 1 / from.height); this.mesh.material = mat; r.autoClear = !keep; r.setRenderTarget(to); r.render(this.scene, this.cam);
  }
  finish(time = 0) {
    if (this.path === 'direct') return; const r = this.renderer, auto = r.autoClear, g = this.glow, n = min(this.levels, LEVELS), u = this.last.uniforms;
    if (this.on.glow) { this.pass(this.hot, this.picture, g[0]); for (let i = 1; i < n; i++) this.pass(this.down, g[i - 1], g[i]); for (let i = n - 1; i > 0; i--) this.pass(this.up, g[i], g[i - 1], true); }
    u.uGlow.value = this.on.glow ? this.glowK : 0; u.uTime.value = time % 1; this.pass(this.last, this.picture, null); r.autoClear = auto;
  }
  // After the graphics chip has been away: send the grade again.
  restore() { if (this.path === 'direct') return; this.cube.needsUpdate = true; }
  // Bytes on the graphics chip: colour and depth for every sample, the combined picture and the glow. The canvas is counted by the view.
  bytes() {
    if (this.path === 'direct') return this.w * this.h * 32;       // the canvas's own 4x colour and depth
    const b = BYTES[this.hdr], s = max(1, this.samples); return this.w * this.h * (s * (this.depth === 16 ? 2 : 4) + (this.samples ? s * b : 0) + b) + this.glow.reduce((a, t) => a + t.width * t.height * b, 0) + LUT ** 3 * 4;
  }
}
