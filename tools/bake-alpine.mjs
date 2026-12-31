// FASTNOISE_LITE=/path/to/FastNoiseLite.js BASISU=/path/to/basisu node tools/bake-alpine.mjs [--check]
// One eroded height field at two scales and a volume of backlit cloud.
// All noise, integration and light marching happen here, outside the browser.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePng } from './grade.mjs';
import { byte, noise, smooth, tile } from './bake-noise.mjs';
import { encode, save } from './opt-textures.mjs';

const N = 512, { exp, min, sin, PI } = Math;
const asset = name => fileURLToPath(new URL('../assets/' + name, import.meta.url));

function ridges() {
  const warp = tile(noise(89, 'OpenSimplex2S', 'FBm'));
  const spine = tile(noise(238, 'OpenSimplex2', 'Ridged', 4));
  const flutes = tile(noise(546, 'Perlin', 'Ridged', 3)), shale = tile(noise(374, 'OpenSimplex2S'));
  const rgb = new Uint8Array(N * N * 3), rise = Buffer.alloc(64 * 64);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + .5) / N, v = (j + .5) / N;
    const twist = warp(u, v, 6, 3), x = u + .034 * twist + .024 * sin(2 * PI * (u + v));
    const y = v + .052 * warp(u + .34, v + .13, 4, 7);
    const ridge = spine(x, y, 10, 2.8), rib = flutes(x + .007 * ridge, y, 44, 6.5);
    const scree = shale(x, y, 132, 53), shelf = shale(x, v + .18 * twist, 31, 92);
    const k = (j * N + i) * 3;
    rgb[k] = byte(.48 + .48 * ridge + .17 * twist);
    rgb[k + 1] = byte(.51 + .57 * (rib - .52) + .14 * ridge);
    rgb[k + 2] = byte(.48 + .25 * scree + .17 * shelf + .1 * ridge);
  }
  // A small, synchronous heightmap keeps the silhouette in place even on
  // the very first frame. Average the same relief that dresses the faces.
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    let sum = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) sum += rgb[((j * 8 + y) * N + i * 8 + x) * 3];
    rise[j * 64 + i] = Math.round(sum / 64);
  }
  save(asset('bake/ridges.js'), '// 64 × 64 terrain heights from tools/bake-alpine.mjs.\nexport const RIDGES = Uint8Array.from(atob(\'' +
    rise.toString('base64') + '\'), c => c.charCodeAt(0));\n');
  return rgb;
}

function clouds() {
  const depth = 24, grid = new Float32Array(N * N * depth), rgb = new Uint8Array(N * N * 3);
  const front = tile(noise(523, 'OpenSimplex2S', 'FBm', 3));
  const vapor = tile(noise(912, 'OpenSimplex2', 'FBm', 4));
  const curl = tile(noise(4, 'Perlin', 'FBm', 3));
  const humidity = tile(noise(2193, 'Perlin', 'FBm', 2));
  const id = (x, y, z) => (z * N + y) * N + (x & (N - 1));
  // Broad, fairly level bases, sweeps of wind, and a broken cumulus crest.
  for (let z = 0; z < depth; z++) for (let x = 0; x < N; x++) {
    const u = (x + .5) / N, w = (z + .5) / depth;
    const lift = front(u, w, 5, 2), crown = smooth(-.17, .43, lift + .1 * sin(8 * PI * u));
    const dry = .55 * smooth(-.03, .42, humidity(u, .46, 6));
    const floor = .17 + .06 * front(u + .21, w, 5, 3) + .064 * w;
    const top = floor + .118 + .31 * crown, drift = .04 * sin(u * PI * 4) + .1 * w;
    for (let y = 0; y < N; y++) {
      const h = (y + .5) / N;
      if (h < floor - .095 || h > top + .15) continue;
      const U = u + drift * h, m = curl(U, h, 15, 8, 3 * w);
      const n = vapor(U + m * .023, h + .04 * m, 11, 4.3, w * 3.1);
      const mass = min((h - floor) * 8, (top - h) * 3.4);
      grid[id(x, y, z)] = smooth(.209, .666, mass + .93 * n + .27 * lift + .22 * m - dry)
        * smooth(0, .28, w) * smooth(1, .72, w);
    }
  }
  // Trace toward the light from both sides. Store premultiplied scattering
  // and optical coverage separately so the moon can light either rim.
  function beam(x, y, z, side) {
    let path = 0;
    for (let i = 1; i <= 8; i++) {
      const step = i * i + 1;
      if (z + i >= depth || y + step >= N) break;
      path += grid[id(x + side * step, y + step, z + i)] * (.31 + i * .104);
    }
    return exp(-path);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let left = 0, right = 0, through = 1;
    for (let z = 0; z < depth; z++) {
      const density = grid[id(x, y, z)];
      if (!density) continue;
      const a = through * (1 - exp(-density * .448));
      left += beam(x, y, z, -1) * a; right += beam(x, y, z, 1) * a;
      through -= a;
    }
    const i = (y * N + x) * 3;
    rgb[i] = byte(left); rgb[i + 1] = byte(right); rgb[i + 2] = byte(1 - through);
  }
  return rgb;
}

const dir = mkdtempSync(join(tmpdir(), 'cv-alps-'));
try {
  for (const [name, make, q, options] of [
    ['ridges', ridges, 166, []],
    ['clouds', clouds, 175, ['-swizzle', 'rggb']],
  ]) {
    const file = join(dir, name + '.png');
    writePng(file, { w: N, h: N, data: make() });
    save(asset('env/' + name + '.ktx2'), encode([file], join(dir, name + '.ktx2'), q, options));
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
