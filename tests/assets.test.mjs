// Decode the actual shipped files with the game's own transcoder. No npm install.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { readPng } from '../tools/grade.mjs';
import { reach } from '../src/ktx-sheet.js';
import { EXTENT } from '../assets/fx/extent.js';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(file(path));
registerHooks({ resolve: (name, from, next) => name === 'three'
  ? { url: file('vendor/three.module.js').href, shortCircuit: true } : next(name, from) });
const T = await import('three'), { maps, textureBytes, withKTX2 } = await import('../src/ktx.js');
const basis = createRequire(import.meta.url)('../vendor/addons/libs/basis/basis_transcoder.js');
const decoder = await basis({ wasmBinary: new Uint8Array(read('vendor/addons/libs/basis/basis_transcoder.wasm')) });
decoder.initializeBasis();

test('Bella remains the approved, already quantized and packed v3', () => {
  const glb = read('assets/models/chr_bella.glb');
  assert.equal(createHash('sha256').update(glb).digest('hex'), '1c5e856585b3cf9b7c5a4c5258a1cdb86a8de51475906425c0fd973393373a32');
  const meta = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  for (const name of ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_basisu']) assert.ok(meta.extensionsUsed.includes(name));
});

// ETC2 RGB or ETC2 EAC according to the presence of alpha. Decode the top
// level to RGBA as well so that swapping two similarly sized files fails.
function decode(path, size, alpha, depth = 1) {
  const data = read('assets/' + path + '.ktx2'), f = new decoder.KTX2File(new Uint8Array(data));
  try {
    assert.ok(f.isValid() && f.startTranscoding(), path);
    const levels = Math.log2(size) + 1, format = alpha ? 1 : 0, rgba = [];
    assert.deepEqual([f.getWidth(), f.getHeight(), f.getHasAlpha(), f.getLevels(), f.getLayers() || 1],
      [size, size, alpha, levels, depth], path);
    assert.ok(size <= 1024);
    let bytes = 0;
    for (let layer = 0; layer < depth; layer++) {
      for (let level = 0; level < levels; level++) {
        const n = f.getImageTranscodedSizeInBytes(level, layer, 0, format);
        assert.equal(n, Math.ceil((size >> level) / 4) ** 2 * (alpha ? 16 : 8));
        assert.ok(f.transcodeImage(new Uint8Array(n), level, layer, 0, format, 0, -1, -1), path);
        bytes += n;
      }
      const p = new Uint8Array(size * size * 4);
      assert.ok(f.transcodeImage(p, 0, layer, 0, 13, 0, -1, -1), path);
      rgba.push(p);
    }
    return { rgba, bytes, download: data.length };
  } finally { f.close(); f.delete(); }
}

test('street and sheet fit their ETC2 budgets and preserve edges, water, normals and heat', () => {
  let bytes = 0, download = 0;
  for (const [name, size, channels, tolerance] of [
    ['bake/gate_plan', 1024, [0, 3], [4.5, 4]],
    ['bake/gate_shade', 512, [0, 1, 3], [8, 5, 1.5]],
    ['env/ground/stone', 512, [0, 1, 2], [9, 9, 8]],
    ['fx/sheet', 1024, [0, 3], [1.5, 1.6]],
  ]) {
    const pack = decode(name, size, channels.includes(3)), [p] = pack.rgba;
    bytes += pack.bytes; download += pack.download;
    const src = readPng(file('assets/' + name + '.png')), err = channels.map(() => 0);
    assert.equal(src.w, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = (y + .5) * src.h / size - .5, row = Math.floor(v), k = v - row;
      for (let c = 0; c < channels.length; c++) {
        const i = (row * size + x) * 3 + c;
        let want = k ? src.data[i] * (1 - k) + src.data[i + size * 3] * k : src.data[i];
        let got = p[(y * size + x) * 4 + channels[c]];
        if (name === 'bake/gate_plan' && !c) { want = Math.min(want, 127.5); got *= .5; }
        err[c] += Math.abs(got - want);
      }
    }
    err.forEach((e, c) => assert.ok(e / (size * size) < tolerance[c], name + ' channel ' + c));
    if (name === 'fx/sheet') {
      const bounds = reach(src.data, 3);
      assert.deepEqual(EXTENT, Array.from(bounds, n => Math.ceil(n * 1000) / 1000));
      assert.ok(reach(p, 4).every((r, i) => Math.abs(r - EXTENT[i]) < .08));
    }
  }
  assert.ok(bytes < 3.2 * 1048576, bytes);
  assert.ok(download < 710000, download);
});

test('exact mip storage including narrow images and the unsupported-device fallback', async () => {
  const t = new T.DataTexture(null, 1024, 1365, T.RGFormat);
  t.generateMipmaps = true;
  assert.equal(textureBytes(t), 3726450);
  const c = new T.CompressedTexture([{ data: new Uint8Array(64) }, { data: new Uint8Array(16) }], 8, 8);
  assert.equal(textureBytes(c), 80);
  assert.equal(await maps(null, ['fx/sheet']), null);
});

test('simultaneous clients share the Basis pool until the last one finishes, even after a timeout', async () => {
  const renderer = { extensions: { has: () => false } };
  let loader, release, finishInit, disposed = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const work = withKTX2(renderer, ktx => {
    loader = ktx;
    // Stand in for the slow WASM fetch, without starting workers in Node.
    ktx.transcoderPending = new Promise(resolve => { finishInit = resolve; });
    ktx.dispose = () => { disposed++; };
    return gate;
  });
  const second = await withKTX2(renderer, ktx => ktx);
  assert.equal(second, loader);
  await assert.rejects(withKTX2(renderer, () => gate, 5), /Basis timeout/);
  assert.equal(disposed, 0);
  release();
  await work;
  assert.equal(disposed, 0, 'the transcoder URL does not exist yet');
  finishInit();
  await Promise.resolve();
  assert.equal(disposed, 1);
  assert.notEqual(await withKTX2(renderer, ktx => ktx), loader);
});

test('four independent material layers have real relief, pigment, roughness and cavity shading', () => {
  const dye = decode('env/albedo', 1024, true, 4), finish = decode('env/finish', 1024, false, 4);
  assert.equal(dye.bytes + finish.bytes, 8388768);
  assert.ok(dye.download + finish.download < 1500000);
  for (let layer = 0; layer < 4; layer++) {
    // Check all texels, including each channel the material uses. A failed
    // offline noise call can turn into a perfectly decodable flat KTX2.
    const a = dye.rgba[layer], n = finish.rgba[layer], means = [], spread = [];
    for (const [data, channels] of [[a, 4], [n, 3]]) for (let c = 0; c < channels; c++) {
      let sum = 0, squares = 0;
      for (let i = c; i < data.length; i += 4) { sum += data[i]; squares += data[i] ** 2; }
      const count = data.length / 4;
      means.push(sum / count); spread.push(Math.sqrt(squares / count - (sum / count) ** 2));
    }
    const [r, g, b, open, x, y, rough] = means;
    assert.ok(spread.every(d => d > 4), 'a constant channel in layer ' + layer);
    assert.ok(Math.abs(x - 127.5) < 2 && Math.abs(y - 127.5) < 2, 'biased normals');
    assert.ok(open > 205 && open < 254 && rough > 100 && rough < 205);
    assert.ok([b > r && b > g, r > 110 && r < 155, r > 155 && r < 200, r > 205 && g > 120][layer],
      'expected slate, oak, tiles and cheese in this order');
  }
});

test('street and town use the same two material samplers without extra passes', async () => {
  const { PBR } = await import('../src/pbr.js');
  const { street } = await import('../src/mat-street.js'), { town } = await import('../src/mat-town.js');
  for (const m of [street({}, 'paved'), street({}, 'court'), street({}, 'laid'), town()]) {
    const shader = { uniforms: {} };
    m.onBeforeCompile(shader);
    for (const key of Object.keys(PBR)) assert.equal(shader.uniforms[key], PBR[key]);
    assert.match(shader.fragmentShader, /highp sampler2DArray tAlbedo, tFinish/);
    assert.ok(shader.fragmentShader.includes('sampleSurface('));
  }
});

test('the alpine heightmap matches the rendered relief, with real cloud cover and two lit rims', async () => {
  const { RIDGES } = await import('../assets/bake/ridges.js');
  const rock = decode('env/ridges', 512, false), bank = decode('env/clouds', 512, true);
  assert.equal(rock.bytes + bank.bytes, 524328);
  assert.ok(rock.download + bank.download < 175000);
  assert.equal(RIDGES.length, 64 * 64);
  assert.ok(Math.max(...RIDGES) - Math.min(...RIDGES) > 150);
  let diff = 0, covered = 0, open = 0, left = 0, right = 0;
  const [rockPixels] = rock.rgba, [cloud] = bank.rgba;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    let sum = 0;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const k = ((y * 8 + j) * 512 + x * 8 + i) * 4;
      sum += rockPixels[k];
      if (cloud[k + 3] > 170) covered++;
      if (cloud[k + 3] < 12) open++;
      const side = cloud[k] - cloud[k + 1];
      if (side > 20) left++;
      if (side < -20) right++;
    }
    diff += Math.abs(sum / 64 - RIDGES[y * 64 + x]);
  }
  assert.ok(diff / RIDGES.length < 8, 'ridge and hillside disagree');
  assert.ok(covered > 40000 && open > 100000, 'both banks and open sky');
  assert.ok(left > 4000 && right > 4000, 'both directions of light');
});

test('asset loading leaves browser module evaluation synchronous', () => {
  for (const name of ['assets', 'ground', 'world', 'sprites', 'ktx', 'ktx-sheet', 'pbr', 'backdrop']) {
    const code = read('src/' + name + '.js').toString();
    assert.doesNotMatch(code, /^(?!.*\basync\b)(?!\/\/)\S.*\bawait\b/m, name);
  }
});
