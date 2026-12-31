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
const T = await import('three'), { maps, textureBytes } = await import('../src/ktx.js');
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
