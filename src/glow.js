// Lantern light as a small picture of the town from above. Every surface looks itself up in it, so nineteen lanterns
// cost one texture read, no real lights and no see-through layers. No rendering code in here.
//
// Each cell holds: which way the light comes from (x, z), how strong it is, and how much sky the spot can see.
import { HOUSES, LAMPS } from './config.js';

export const BOX = { x0: -18, z0: -26, w: 36, d: 48 };       // metres
export const CELL = 0.4, W = Math.round(BOX.w / CELL), H = Math.round(BOX.d / CELL), REACH = 4.5, MOST = 1.6;
const { min, max, hypot, floor, ceil } = Math;

// Does a wall stand between two points? Houses only: the low walls are shorter than the lanterns.
export function blocked(x0, z0, x1, z1) {
  for (const [a, b, c, d] of HOUSES) {
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, q, lo, hi] of [[x0, x1 - x0, a + 0.12, b - 0.12], [z0, z1 - z0, c + 0.12, d - 0.12]]) {
      if (Math.abs(q) < 1e-9) { if (p < lo || p > hi) { ok = false; break; } continue; }
      const u = (lo - p) / q, v = (hi - p) / q; t0 = max(t0, min(u, v)); t1 = min(t1, max(u, v)); if (t0 > t1) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}
// Bright under the flame, gone by the edge, so each lantern is its own island.
const fall = s => s >= 1 ? 0 : (1 - s * s) ** 2 * (1 + 0.35 * (1 - s) ** 3);
const cellX = i => BOX.x0 + (i + 0.5) * CELL, cellZ = j => BOX.z0 + (j + 0.5) * CELL;

// The cells one light reaches, and how it lands on each: strength, and direction times strength.
function stamp(x, z, reach, walls = true) {
  const i0 = max(1, floor((x - reach - BOX.x0) / CELL)), i1 = min(W - 2, ceil((x + reach - BOX.x0) / CELL)), j0 = max(1, floor((z - reach - BOX.z0) / CELL)), j1 = min(H - 2, ceil((z + reach - BOX.z0) / CELL));
  const at = [], k = [], kx = [], kz = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const cx = cellX(i), cz = cellZ(j), d = hypot(cx - x, cz - z), f = fall(d / reach); if (f < 0.004) continue;
    let open = 4; if (walls) for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (blocked(x, z, cx + ox * CELL * 0.3, cz + oz * CELL * 0.3)) open--;
    if (!open) continue;
    const s = f * open / 4, l = max(d, 0.6); at.push(j * W + i); k.push(s); kx.push((x - cx) / l * s); kz.push((z - cz) / l * s);
  }
  return { at: Int32Array.from(at), k: Float32Array.from(k), kx: Float32Array.from(kx), kz: Float32Array.from(kz) };
}

export class GlowMap {
  constructor(lamps = LAMPS) {
    this.lamps = lamps.map(([x, z, out]) => stamp(x + (out || 0) * 0.35, z, REACH));
    this.base = new Float32Array(W * H * 3); this.sum = new Float32Array(W * H * 3); this.data = new Uint8Array(W * H * 4);
    // Lit windows spill a little onto the street, always.
    for (const [x0, x1, z0, z1] of HOUSES) for (const f of [-0.27, 0.27]) for (const [z, s] of [[z0, -1], [z1, 1]]) this.add(this.base, stamp((x0 + x1) / 2 + f * (x1 - x0), z + s * 0.35, 2.1), 0.26);
    // Shade that never moves: along the foot of the houses, and out on the road beyond the gate, where only eyes show.
    this.shade = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = cellX(i), z = cellZ(j); let near = 9;
      for (const [a, b, c, d] of HOUSES) near = min(near, hypot(max(a - x, 0, x - b), max(c - z, 0, z - d)));
      const foot = 0.62 + 0.38 * min(1, near / 1.5), road = Math.abs(x) < 4.4 ? min(1, max(0.1, (z + 22.5) / 4.5)) : 1;
      this.shade[j * W + i] = 255 * foot * road;
    }
    this.fill([], []);
  }
  add(to, s, k) { for (let n = 0; n < s.at.length; n++) { const p = s.at[n] * 3; to[p] += s.kx[n] * k; to[p + 1] += s.kz[n] * k; to[p + 2] += s.k[n] * k; } }
  // levels: how brightly each lantern burns. moving: short-lived lights, each {x, z, r, k}.
  fill(levels, moving) {
    const { sum, data, shade } = this; sum.set(this.base);
    this.lamps.forEach((s, i) => { if (levels[i] > 0.004) this.add(sum, s, levels[i]); });
    for (const m of moving) {
      if (!(m.k > 0.01)) continue;
      const i0 = max(1, floor((m.x - m.r - BOX.x0) / CELL)), i1 = min(W - 2, ceil((m.x + m.r - BOX.x0) / CELL)), j0 = max(1, floor((m.z - m.r - BOX.z0) / CELL)), j1 = min(H - 2, ceil((m.z + m.r - BOX.z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = m.x - cellX(i), dz = m.z - cellZ(j), d = hypot(dx, dz), f = fall(d / m.r) * m.k; if (f <= 0) continue;
        const p = (j * W + i) * 3, l = max(d, 0.6); sum[p] += dx / l * f; sum[p + 1] += dz / l * f; sum[p + 2] += f;
      }
    }
    for (let n = 0, p = 0, q = 0; n < W * H; n++, p += 3, q += 4) {
      data[q] = 128 + 127 * max(-1, min(1, sum[p])); data[q + 1] = 128 + 127 * max(-1, min(1, sum[p + 1]));
      data[q + 2] = 255 * min(1, sum[p + 2] / MOST); data[q + 3] = shade[n];
    }
    return data;
  }
  // How strongly a spot is lit, for tests and for deciding what shows.
  at(x, z) { const i = floor((x - BOX.x0) / CELL), j = floor((z - BOX.z0) / CELL); return i < 0 || j < 0 || i >= W || j >= H ? 0 : this.data[(j * W + i) * 4 + 2] / 255 * MOST; }
}
