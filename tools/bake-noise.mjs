// Offline only. npm install --prefix /tmp/cv-bake fastnoise-lite@1.1.1
// FASTNOISE_LITE=/tmp/cv-bake/node_modules/fastnoise-lite/FastNoiseLite.js
const { default: FNL } = await import(process.env.FASTNOISE_LITE || 'fastnoise-lite');

export const clamp = t => Math.max(0, Math.min(t, 1));
export const mix = (a, b, k) => a + (b - a) * k;
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export const wrap = (x, n = 1) => x - n * Math.floor(x / n);
export const byte = x => Math.round(255 * clamp(x));

// World coordinates are in cycles here. Choose the frequency at each sample.
export function noise(seed, type = 'OpenSimplex2', fractal = 'None', octaves = 3) {
  const n = new FNL(seed);
  n.SetFrequency(1);
  n.SetNoiseType(FNL.NoiseType[type]);
  n.SetFractalType(FNL.FractalType[fractal]);
  n.SetFractalOctaves(octaves);
  // The JS port selects 2D vs 3D by argument count, including undefined.
  return (x, y, z) => z === undefined ? n.GetNoise(x, y) : n.GetNoise(x, y, z);
}

// Cross the seam in the last fifth of a period. Restore variance during
// the blend so it leaves no bands of smooth or washed-out stone.
export function tile(sample) {
  const fade = (a, b, f) => mix(a, b, f) / Math.sqrt(1 - 2 * f * (1 - f));
  return (u, v, fx, fy = fx, z) => {
    u = wrap(u); v = wrap(v);
    const x = u * fx, y = v * fy, t = smooth(.8, 1, u);
    const row = q => t ? fade(sample(x, q, z), sample(x - fx, q, z), t) : sample(x, q, z);
    return v > .8 ? fade(row(y), row(y - fy), smooth(.8, 1, v)) : row(y);
  };
}
