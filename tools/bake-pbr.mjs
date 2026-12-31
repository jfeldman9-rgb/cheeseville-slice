// FASTNOISE_LITE=/path/to/FastNoiseLite.js BASISU=/path/to/basisu node tools/bake-pbr.mjs [--check]
// Four tileable, linear materials. The layer order matches src/pbr.js.
// Colour.rgb = albedo, colour.a = AO. Finish.rg = normal XY, finish.b = roughness.
// Height is measured in texel widths. Derivatives and occlusion wrap across seams.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePng } from './grade.mjs';
import { byte, clamp, mix, noise, smooth, tile, wrap } from './bake-noise.mjs';
import { encode, save } from './opt-textures.mjs';

const N = 1024, { abs, exp, floor, hypot, max, min, sin, sqrt, PI } = Math;
const billow = tile(noise(8913, 'OpenSimplex2S', 'FBm', 3));
const fleck = tile(noise(1171)), grain = tile(noise(517, 'Perlin'));
const random = (x, y, seed) => wrap(sin(x * 77.31 + y * 147.72 + seed * 218.78) * 43171.3);
const hash = (x, y, k) => random(wrap(x, 9), wrap(y, 13), k);

// A coursed wall of glacial cobbles. Some long stones were split, the
// mortar retreated, and a pale vein runs through the chipped faces.
function cobble(u, v) {
  const body = billow(u, v, 16), grit = fleck(u, v, 123), dust = grain(u, v, 253);
  const y = 13 * v + .071 * body;
  const bed = row => row + .24 * (hash(2, row, 6) - .5);
  let j = floor(y);
  if (y < bed(j)) j--; else if (y >= bed(j + 1)) j++;
  const x = 9 * u + hash(0, j, 3) + .038 * fleck(u, v, 23);
  const joint = i => i + .34 * (hash(i, j, 7) - .5);
  let i = floor(x);
  if (x < joint(i)) i--; else if (x >= joint(i + 1)) i++;
  let a = joint(i), b = joint(i + 1), split = 0;
  if (b - a > 1 && hash(i, j, 1) > .56) {
    const m = mix(a, b, .4 + .2 * hash(i, j, 2));
    if (x < m) b = m; else { a = m; split = 13; }
  }
  const own = hash(i, j, 10 + split), warm = hash(i, j, 11 + split) - .5;
  const radius = .054 + .075 * hash(i, j, 5), dx = x - (a + b) * .5, dy = (y - .5 * (bed(j) + bed(j + 1))) * 9 / 13;
  const ex = abs(dx) - (b - a) * .5 + radius + .013, ey = abs(dy) - (bed(j + 1) - bed(j)) * 4.5 / 13 + radius + .009;
  const d = radius - min(0, max(ex, ey)) - hypot(max(ex, 0), max(ey, 0)) + grit * .009 + dust * .005;
  const rise = smooth(-.008, .066, d), crown = smooth(.035, .24, d), chip = smooth(.45, .94, grit + body * .28);
  const wear = smooth(.01, .048, d) * (1 - smooth(.054, .134, d));
  const vein = smooth(.04, .002, abs(fleck(u, v, 11, 21) + grit * .055 + body * .24));
  const value = mix(.28, .766 + .46 * own + .19 * body + .21 * wear + .053 * grit + .143 * vein - .18 * chip, rise);
  const height = rise * (4.4 + own * .74 + crown * .84 + dx * warm * 2 + body * .68 - chip * .54)
    + .14 * grit + dust * .1;
  return [height, (.44 + warm * .17) * value, (.448 + warm * .044) * value, (.54 - warm * .11) * value,
    .94 - .24 * rise - .12 * crown + .09 * grit + .13 * chip, .42 + .58 * rise];
}

// The fibres bend around the knot before splitting. The dark latewood is
// harder and stands a little proud of the softer, weathered earlywood.
function timber(u, v) {
  const x = u * 3, y = v * 4, i = floor(x), j = floor(y);
  const dx = x - i - .33 - .34 * random(i, j, 1), dy = y - j - .34 - .32 * random(i, j, 2);
  const knot = random(i, j, 3) > .21 ? 1 : 0, r = hypot(dx * .67, dy);
  const curl = knot * exp(-r * r * 47) * smooth(.33, .24, abs(dx)) * smooth(.32, .23, abs(dy));
  const ridge = billow(u, v, 3, 8), flow = v + .022 * ridge + .19 * dy * curl;
  const wide = grain(u, flow, 6, 43), strands = fleck(u, flow, 8, 176);
  const fibre = grain(u, flow, 23, 346), ray = grain(u, flow, 4, 122);
  const ring = .5 + .5 * sin(2 * PI * (flow * 37 + wide * .6 + ridge));
  const core = knot * smooth(.104, .059, r + strands * .005);
  const late = mix(smooth(.48, .974, ring), .55 + .4 * sin(151 * r), curl);
  const split = smooth(.46, .73, ray * .8 + strands * .34 + fibre * .16);
  const stain = .17 * wide + .14 * strands + .12 * fibre + .19 * ridge;
  const value = 1.1 + stain - .22 * late - .46 * core - .36 * split;
  return [.36 * late + .49 * wide + .22 * strands + .17 * fibre - .94 * split - core + .33 * curl,
    .53 * value, .28 * value * (1 - .21 * core), .138 * value * (1 - .27 * late),
    .66 + .084 * fibre + .1 * wide - .16 * late + .14 * split, 1 - .34 * core - .42 * split];
}

// Eight staggered rows. The lip curve is shared with the existing roof UVs.
// Warm glaze gathers along the rounded noses and crazes just behind them.
function tileRoof(u, v) {
  const x = u * 8, y = v * 8, mottling = billow(u, v, 21), grit = fleck(u, v, 131);
  let j = floor(y), s = x + wrap(j, 2) * .5, w = wrap(s) - .5;
  if (y - j < 1.3 * w * w) { j--; s = x + wrap(j, 2) * .5; w = wrap(s) - .5; }
  const side = .5 - abs(w), lip = y - j - 1.3 * w * w;
  const own = random(wrap(floor(s), 8), wrap(j, 8), 13);
  const d = min(side * 1.5, lip) + .013 * grit + .02 * mottling;
  const bevel = smooth(-.007, .066, d), over = smooth(.77, 1.2, lip);
  const rim = smooth(.006, .075, d) * (1 - smooth(.076, .21, d));
  const crack = smooth(.029, .002, abs(fleck(u + mottling * .008, v, 32, 18))) * smooth(.02, .44, mottling);
  const value = (.82 + .32 * own + .14 * mottling + .033 * grit + .29 * rim - .32 * crack) * (.53 + .47 * bevel);
  return [3.9 * bevel - 2.2 * lip - 5.9 * w * w + .45 * mottling + .094 * grit - .51 * crack + .7 * rim,
    .71 * value, (.293 + .075 * own) * value, (.082 + .02 * own) * value,
    .63 + .13 * mottling - .19 * rim + .19 * crack + .15 * over, (.64 + .36 * bevel) * (1 - .33 * over)];
}

// Cut cheese, with occasional deep eyes, small gas bubbles and a thin,
// lighter meniscus. The wax, rind and clay in town have their own finishes.
function cheese(u, v) {
  const broad = billow(u, v, 9), crumb = fleck(u, v, 86), speck = grain(u, v, 239);
  function eye(n) {
    const x = u * n, y = v * n, i = floor(x), j = floor(y), seed = random(i, j, n);
    if (seed < (n > 21 ? .84 : n > 8 ? .63 : .31)) return 3;
    const dx = x - i - .3 - .4 * random(i, j, n + 1), dy = y - j - .32 - .36 * random(i, j, n + 2);
    return hypot(dx * (1 + .24 * broad), dy * 1.2) / (.036 + .202 * seed) + .058 * crumb;
  }
  const d = min(eye(6), eye(14) * 1.13, eye(29) * 1.34);
  const wall = smooth(1.03, .72, d), bowl = sqrt(max(0, 1 - min(1, d) ** 2));
  const lip = smooth(.92, 1.075, d) * (1 - smooth(1.075, 1.36, d));
  const curd = max(0, crumb + broad * .22 - .45), shade = .061 * broad + .032 * crumb + .057 * curd;
  return [-3.45 * bowl - .47 * wall + .47 * lip + .42 * broad + .073 * crumb + .073 * speck,
    .89 + shade - .25 * wall + .12 * lip, .565 + shade - .32 * wall + .15 * lip, .16 + .4 * shade - .1 * wall + .06 * lip,
    .49 + .1 * broad - .14 * lip + .18 * wall + .061 * crumb, 1 - .48 * bowl];
}

function material(fn, name, dir) {
  const height = new Float32Array(N * N), finish = new Uint8Array(N * N * 3);
  // Basis accepts a top-origin 32-bit TGA. Keep AO out of the RGB codebook.
  const color = Buffer.alloc(18 + N * N * 4);
  color[2] = 2; color.writeUInt16LE(N, 12); color.writeUInt16LE(N, 14); color[16] = 32; color[17] = 40;
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const [h, r, g, b, rough, ao] = fn((x + .5) / N, (y + .5) / N);
    if (!Number.isFinite(h + r + g + b + rough + ao)) throw Error(name + ' has non-finite samples');
    height[i] = h;
    color.set([byte(b), byte(g), byte(r), byte(ao)], 18 + i * 4);
    finish[3 * i + 2] = byte(rough);
  }
  const at = (x, y) => height[(y & (N - 1)) * N + (x & (N - 1))];
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * .5, dy = (at(x, y - 1) - at(x, y + 1)) * .5;
    const length = sqrt(1 + dx * dx + dy * dy);
    finish[i * 3] = byte(.5 + .5 * dx / length); finish[i * 3 + 1] = byte(.5 + .5 * dy / length);
    // Short-range ambient occlusion. Four tangent directions at three radii.
    let shade = 0;
    for (const d of [2, 6, 15]) {
      const low = at(x - d, y) + at(x + d, y) + at(x, y - d) + at(x, y + d) - 4 * height[i];
      shade += clamp(low / (d * 2));
    }
    color[21 + i * 4] = Math.round(color[21 + i * 4] * (1 - .18 * max(0, shade - .138)));
  }
  const albedo = join(dir, name + '.tga'), normal = join(dir, name + '.png');
  writeFileSync(albedo, color); writePng(normal, { w: N, h: N, data: finish });
  return [albedo, normal];
}

const dir = mkdtempSync(join(tmpdir(), 'cv-materials-'));
try {
  const layers = [cobble, timber, tileRoof, cheese].map(fn => material(fn, fn.name, dir));
  const options = ['-tex_type', '2darray', '-tex_array'];
  for (const [i, name, q] of [[0, 'albedo', 91], [1, 'finish', 115]]) {
    const data = encode(layers.map(l => l[i]), join(dir, name + '.ktx2'), q, options);
    if (data.readUInt32LE(32) !== layers.length) throw Error('Missing surface layers');
    save(fileURLToPath(new URL('../assets/env/' + name + '.ktx2', import.meta.url)), data);
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
