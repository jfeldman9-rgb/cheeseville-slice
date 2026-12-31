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
  let clock, active = true;
  try {
    // Cover the module download too. A blocked worker may never post its
    // first message, and a late import must not start a new job.
    const late = new Promise((_, reject) => { clock = setTimeout(() => reject(Error('Basis timeout')), patience); });
    return await Promise.race([pool.loader.then(ktx => active ? work(ktx) : null), late]);
  } finally {
    active = false;
    clearTimeout(clock);
    if (--pool.users === 0) {
      pools.delete(renderer);
      pool.loader.then(ktx => {
        // init() creates the worker URL asynchronously. Revoke it even if
        // the WASM download outlasted the last client.
        const release = () => ktx.dispose();
        ktx.transcoderPending?.then(release, release);
      }, () => {});
    }
  }
}

// These are linear data maps. Skip the uncompressed RGBA32 path on machines
// without a suitable GPU format. An incomplete group leaves its fallback intact.
export async function maps(renderer, files) {
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' ||
      !['WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_s3tc', 'EXT_texture_compression_bptc']
        .some(ext => renderer?.extensions?.has(ext))) return null;
  // Start the transfers before shader warm-up blocks the main thread.
  // Collect fetch errors now, even if the loader import hasn't resolved.
  const controller = new AbortController(), { signal } = controller;
  const bytes = Promise.all(files.map(async path => {
    const response = await fetch(new URL('../assets/' + path + '.ktx2', import.meta.url), { signal });
    if (!response.ok) throw Error(path);
    return response.arrayBuffer();
  })).catch(() => null);
  try {
    return await withKTX2(renderer, async ktx => {
      const [data] = await Promise.all([bytes, ktx.init()]);
      if (!data || signal.aborted) return null;
      const results = await Promise.allSettled(data.map(buffer =>
        new Promise((ok, fail) => ktx.parse(buffer, ok, fail))));
      const textures = results.map(r => r.value);
      if (!textures.every(t => t?.isCompressedTexture && t.format !== RGBAFormat &&
          t.image.width === t.image.height && t.image.width <= 1024 &&
          t.mipmaps.length === 1 + Math.log2(t.image.width))) {
        for (const t of textures) t?.dispose();
        return null;
      }
      for (const t of textures) t.colorSpace = NoColorSpace;
      return textures;
    });
  } catch { return null; }
  finally { controller.abort(); }
}

export function textureBytes(t) {
  if (t.isCompressedTexture) return t.mipmaps.reduce((sum, level) => sum + level.data.byteLength, 0);
  let { width: w, height: h } = t.image, pixels = w * h;
  while (t.generateMipmaps && (w > 1 || h > 1)) {
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); pixels += w * h;
  }
  return pixels * (t.format === RGFormat ? 2 : 4);
}
