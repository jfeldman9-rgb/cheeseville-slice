// Shared by street and town. Two samplers for four surfaces, each with
// independent mip chains and repeat wrapping. tools/bake-pbr.mjs owns the layers.
import { RepeatWrapping } from 'three';
import { maps } from './ktx.js';

export const PBR = { uPbr: { value: 0 }, tAlbedo: { value: null }, tFinish: { value: null } };
export async function surfaces(renderer) {
  const packed = await maps(renderer, ['env/albedo', 'env/finish']);
  if (!packed) return [];
  if (!packed.every(t => t.isCompressedArrayTexture && t.image.depth === 4)) {
    for (const t of packed) t.dispose();
    return [];
  }
  for (const t of packed) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 2;
    renderer.initTexture(t);
  }
  [PBR.tAlbedo.value, PBR.tFinish.value] = packed;
  PBR.uPbr.value = 1;
  return packed;
}

// All maps are linear. Albedo tints the existing palette. XY are the tangent
// components of a unit normal. The light model takes smoothness, 1 - roughness.
export const SURFACE = `
uniform highp sampler2DArray tAlbedo, tFinish;
uniform float uPbr;
const float COBBLE = 0., TIMBER = 1., ROOF_TILE = 2., CHEESE = 3.;
struct Surface { vec3 dye; vec2 tilt; float smoothness; float occlusion; };
Surface sampleSurface(vec2 uv, float layer) {
  vec3 at = vec3(uv, layer);
  vec4 a = texture(tAlbedo, at);
  vec3 f = texture(tFinish, at).rgb;
  return Surface(a.rgb, f.rg * 2. - 1., 1. - f.b, a.a);
}
vec3 woodTint(vec3 dye) {
  return clamp(dye / vec3(.53, .28, .134), vec3(.36), vec3(1.6));
}
`;
