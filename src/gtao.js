// Shade where things meet: under walls and stalls, between paws and cobbles, inside a crowd. Desktop only; a phone has it baked into the ground.
//
// Ground-truth ambient occlusion, after Jimenez and others (Activision, 2016). From every second pixel it looks along a few lines across the depth picture, finds
// how high the surroundings rise on either side, and works out exactly how much of the sky is left between them. Then two small passes smooth the grain away
// without crossing an edge. post.js multiplies the finished scene by it, least where a lantern or the moon already shines right in (see SHADE).
import * as T from 'three';

const { max, ceil, tan, PI } = Math;
export const REACH = 1.5;            // metres. Further off, nothing shades anything
const SLICES = 3, STEPS = 6;

const HEAD = `precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tDepth, tFrom; uniform vec4 uLens; uniform vec2 uTexel;
// Metres from the camera, straight ahead.
float away(vec2 uv) { return uLens.z * uLens.w / (uLens.w - texture(tDepth, uv).r * (uLens.w - uLens.z)); }
`;
// uLens: how wide and how tall one metre away is, near limit, far limit. uTexel: one pixel of the full picture.
const LOOK = `${HEAD}
const float PI = 3.14159265, REACH = ${REACH.toFixed(2)};
vec3 at(vec2 uv) { float z = away(uv); return vec3((uv * 2. - 1.) * uLens.xy * z, -z); }
void main() {
  vec3 p = at(vUv); float z = -p.z; if (z > uLens.w * .5) { o = vec4(1., z, 0., 1.); return; }
  // Which way the surface faces, from whichever neighbour lies on the same surface.
  vec3 l = at(vUv - vec2(uTexel.x, 0.)), r = at(vUv + vec2(uTexel.x, 0.)), b = at(vUv - vec2(0., uTexel.y)), t = at(vUv + vec2(0., uTexel.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p, n = normalize(cross(dx, dy)), v = normalize(-p); if (dot(n, v) < 0.) n = -n; p += n * z * .0012;
  ivec2 c = ivec2(gl_FragCoord.xy); float turn = float((((c.x + c.y) & 3) << 2) + (c.x & 3)) / 16., slide = float((c.y - c.x) & 3) * .25, open = 0.; vec2 reach = min(REACH / (2. * z * uLens.xy), vec2(.25)); 
  for (int i = 0; i < ${SLICES}; i++) {
    float a = (float(i) + turn) * PI / ${SLICES}.; vec2 w = vec2(cos(a), sin(a)); vec3 d = vec3(w, 0.), flat_ = d - dot(d, v) * v, axis = normalize(cross(flat_, v)), pn = n - axis * dot(n, axis);
    float ln = max(length(pn), 1e-4), g = sign(dot(flat_, pn)) * acos(clamp(dot(pn, v) / ln, -1., 1.)), low0 = cos(g + PI * .5), low1 = cos(g - PI * .5), h0 = low0, h1 = low1;
    for (int j = 0; j < ${STEPS}; j++) {
      // Close steps first: most of a crease is right beside it.
      float s = (float(j) + fract(slide + float(i + j * ${STEPS}) * .618034)) / ${STEPS}.; vec2 off = w * reach * (s * s + .012);
      vec3 q = at(vUv + off) - p, e = at(vUv - off) - p; float lq = length(q), le = length(e);
      // What stands far in front is not touching. It fades out instead of throwing a halo on the street behind it.
      h0 = max(h0, mix(low0, dot(q, v) / lq, clamp(2.4 - 2.4 * lq / REACH, 0., 1.))); h1 = max(h1, mix(low1, dot(e, v) / le, clamp(2.4 - 2.4 * le / REACH, 0., 1.)));
    }
    float a1 = acos(clamp(h0, -1., 1.)), a0 = -acos(clamp(h1, -1., 1.)), cg = cos(g), sg = sin(g); open += ln * .25 * (2. * cg + 2. * (a0 + a1) * sg - cos(2. * a0 - g) - cos(2. * a1 - g));
  }
  o = vec4(clamp(open / ${SLICES}., 0., 1.), z, 0., 1.);
}`;
// Four by four neighbours, which is one full turn of the pattern above, so the grain cancels out. Those at another depth do not count.
const SMOOTH = from => `${HEAD}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), most = textureSize(tFrom, 0) - 1; vec2 m = texelFetch(tFrom, c, 0).rg; float sum = 0., all = 0.;
  for (int y = ${from}; y < ${from + 4}; y++) for (int x = ${from}; x < ${from + 4}; x++) { vec2 s = texelFetch(tFrom, clamp(c + ivec2(x, y), ivec2(0), most), 0).rg; float k = exp2(-abs(s.g - m.g) * 7.); sum += s.r * k; all += k; }
  o = vec4(sum / all, m.g, 0., 1.);
}`;
// For the last pass in post.js. Reads the four nearest of the small picture and keeps those that lie on the same surface as this pixel, so shade never leaks round an edge.
export const SHADE = `
uniform sampler2D tShade, tDepth; uniform vec4 uLens; uniform float uShade;
float openAt(vec2 uv) {
  float z = uLens.z * uLens.w / (uLens.w - texture(tDepth, uv).r * (uLens.w - uLens.z)); vec2 size = vec2(textureSize(tShade, 0)), q = uv * size - .5, f = fract(q); ivec2 c = ivec2(floor(q)), most = ivec2(size) - 1; float sum = 0., all = 0.;
  for (int i = 0; i < 4; i++) { ivec2 e = ivec2(i & 1, i >> 1); vec2 s = texelFetch(tShade, clamp(c + e, ivec2(0), most), 0).rg, w = mix(1. - f, f, vec2(e)); float k = (w.x * w.y + .02) / (.03 + abs(s.g - z)); sum += s.r * k; all += k; }
  return sum / all;
}
// Shade takes the sky's light, not the lantern's: what is bright was lit straight on and keeps its light. What is nearly black already, such as Bella's fur, the joints of the
// paving and the timber of the houses, is in shade as it is, and most of it is spared: one more layer would only turn it to mud. Open ground is left alone, so the street gets no
// darker, only its corners do. LEFT is what stays in the deepest of them, a dark violet you can still see stone in, never grey and never black.
const vec3 LEFT = vec3(.27, .25, .35);
vec3 shaded(vec3 c, vec2 uv) { float a = clamp((openAt(uv) - .1) / .76, 0., 1.), top = max(c.r, max(c.g, c.b)), hot = smoothstep(.3, 1.2, top), cold = 1. - smoothstep(.012, .11, top); return c * mix(vec3(1.), mix(LEFT, vec3(1.), pow(vec3(a), vec3(1.2, 1.28, 1.05))), uShade * (1. - .7 * hot) * (1. - .74 * cold)); }
`;

export class Gtao {
  // The depth of the scene has to outlive its own drawing, so the picture gets a texture for it.
  constructor(post, pass) {
    this.post = post; this.on = true; this.k = 1; const picture = post.picture; picture.resolveDepthBuffer = true; const d = this.depth = picture.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType); d.format = T.DepthFormat; d.minFilter = d.magFilter = T.NearestFilter;
    const small = { format: T.RGFormat, type: T.HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }; this.a = new T.WebGLRenderTarget(4, 4, small); this.b = new T.WebGLRenderTarget(4, 4, small);
    this.lens = { value: new T.Vector4(1, 1, 1, 100) }; const u = { tDepth: { value: d }, uLens: this.lens }; this.look = pass(LOOK, { ...u }); this.smooth = [-2, -1].map(n => pass(SMOOTH(n), { ...u }));
    this.uniforms = { tShade: { value: this.a.texture }, tDepth: { value: d }, uLens: this.lens, uShade: { value: 1 } };          // for the last pass
  }
  resize(w, h) { for (const t of [this.a, this.b]) t.setSize(max(1, ceil(w / 2)), max(1, ceil(h / 2))); }
  draw(camera) {
    this.uniforms.uShade.value = this.on ? this.k : 0; if (!this.on || !camera) return; const { post, a, b, lens } = this, t = tan(camera.fov * PI / 360); lens.value.set(t * camera.aspect, t, camera.near, camera.far);
    post.pass(this.look, post.picture, a); post.pass(this.smooth[0], a, b); post.pass(this.smooth[1], b, a);
  }
  bytes() { return this.post.w * this.post.h * 4 + this.a.width * this.a.height * 4 * 2; }
}
