// Shared with tools/opt-textures.mjs. The GPU cannot scan a compressed atlas for its bounds.
const { floor, min, max } = Math;
// Where each flipbook starts on the sheet and how many frames it has. The same list as in tools/bake-flipbooks.mjs.
export const BOOKS = { puff: [0, 16], hit: [16, 16], splash: [32, 16], shock: [48, 8], glow: [56, 1], spark: [57, 1], glint: [58, 1], star: [59, 1], crumb: [60, 1], drop: [61, 1], tuft: [62, 1], crown: [63, 1] };
export const SHEET = 1024;

// How far every picture reaches from the middle of its frame. Sprites are eight-sided and cut to that, so that empty corners are never painted.
export function reach(data, stride = 2) {
  const raw = new Float32Array(64), out = new Float32Array(64), cell = SHEET / 8; for (let y = 0; y < SHEET; y++) for (let x = 0; x < SHEET; x++) if (data[(y * SHEET + x) * stride] > 6) { const a = Math.abs((x % cell + 0.5) / cell * 2 - 1), b = Math.abs((y % cell + 0.5) / cell * 2 - 1), n = floor(y / cell) * 8 + floor(x / cell); raw[n] = max(raw[n], a, b, (a + b) * Math.SQRT1_2); }
  for (const [first, n] of Object.values(BOOKS)) for (let i = first; i < first + n; i++) out[i] = min(1, max(raw[i], raw[min(i + 1, first + n - 1)]) + 0.04);          // each frame melts into the next
  return out;
}
