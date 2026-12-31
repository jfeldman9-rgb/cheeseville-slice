// The street, flipbooks and optional GLB can all arrive on the same frame.
// Share a single Basis worker pool and release its WASM heap after the last job.
import { NoColorSpace, RGBAFormat, RGFormat } from 'three';

const pools = new WeakMap();
export async function withKTX2(renderer, work, patience = 12000) {
  let pool = pools.get(renderer);
  if (!pool) {
    const loader = import('../vendor/addons/loaders/KTX2Loader.js')
      .then(({ KTX2Loader }) => new KTX2Loader().setWorkerLimit(2).detectSupport(renderer));
    pools.set(renderer, pool = { loader, users: 0 });
  }
  pool.users++;
  let clock;
  try {
    const ktx = await pool.loader;
    // A blocked worker may never post its first message.
    const late = new Promise((_, reject) => { clock = setTimeout(() => reject(Error('Basis timeout')), patience); });
    return await Promise.race([work(ktx), late]);
  } finally {
    clearTimeout(clock);
    if (--pool.users === 0) {
      pools.delete(renderer);
      pool.loader.then(ktx => { if (ktx.transcoderPending) ktx.dispose(); }, () => {});
    }
  }
}

// These are linear data maps. Skip the uncompressed RGBA32 path on machines
// without a suitable GPU format. An incomplete group leaves its fallback intact.
export async function maps(renderer, files) {
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' ||
      !['WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_s3tc', 'EXT_texture_compression_bptc']
        .some(ext => renderer?.extensions?.has(ext))) return null;
  try {
    return await withKTX2(renderer, async ktx => {
      const results = await Promise.allSettled(files.map(path =>
        ktx.loadAsync(new URL('../assets/' + path + '.ktx2', import.meta.url).href)));
      const textures = results.map(r => r.value);
      if (!textures.every(t => t?.isCompressedTexture && t.mipmaps.length && t.format !== RGBAFormat)) {
        for (const t of textures) t?.dispose();
        return null;
      }
      for (const t of textures) t.colorSpace = NoColorSpace;
      return textures;
    });
  } catch { return null; }
}

export function textureBytes(t) {
  if (t.isCompressedTexture) return t.mipmaps.reduce((sum, level) => sum + level.data.byteLength, 0);
  let { width: w, height: h } = t.image, pixels = w * h;
  while (t.generateMipmaps && (w > 1 || h > 1)) {
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); pixels += w * h;
  }
  return pixels * (t.format === RGFormat ? 2 : 4);
}
