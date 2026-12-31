// npm install --prefix /tmp/cv-bake meshoptimizer@1.3.0
// MESHOPTIMIZER=/tmp/cv-bake/node_modules/meshoptimizer/index.js node tools/opt-meshes.mjs [--check]
// Only topology is baked. Heights, detailed buildings, visibility and shadows
// still come from the game's own builders. No extra code runs per frame.
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const three = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: three, shortCircuit: true } : next(name, from) });
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}) });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };
const { MeshoptEncoder } = await import(process.env.MESHOPTIMIZER || 'meshoptimizer');
await MeshoptEncoder.ready;
const T = await import('three'), { Kit } = await import('../src/kit.js');
const { Town } = await import('../src/town.js'), { Backdrop } = await import('../src/backdrop.js');
const { triangleRuns, cacheOrder } = await import('../src/batch.js');

// FIFO misses are a repeatable proxy for vertex work, not a GPU timer.
function misses(indices, size) {
  let count = 0;
  const cache = [];
  for (const i of indices) if (!cache.includes(i)) {
    if (cache.length === size) cache.shift();
    cache.push(i);
    count++;
  }
  return count;
}

// Restore the original vertex IDs after cache + fetch optimization. Store
// triangle numbers so even an unrecognised future shape keeps its winding.
function optimize(run) {
  const low = Math.min(...run), src = Uint32Array.from(run, i => i - low);
  const base16 = misses(src, 16), base32 = misses(src, 32);
  let best = { saving: 0, copies: 0 };
  // Try strip and cache objectives. Large patches of mountains benefit
  // from more starting edges than the small blocks of the town.
  const triangles = src.length / 3, seeds = Math.min(triangles, 48);
  for (const strips of [false, true]) for (let start = 0; start < seeds; start++) {
    const offset = 3 * Math.floor(start * triangles / seeds);
    const dst = src.map((v, i) => src[(i + offset) % src.length]);
    const [remap] = MeshoptEncoder.reorderMesh(dst, true, strips);
    const a = base16 - misses(dst, 16), b = base32 - misses(dst, 32);
    if (a < 0 || b < 0 || a + b <= best.saving) continue;
    best = { saving: a + b, copies: 0, dst, remap };
  }
  if (!best.saving) return best;
  const { dst, remap } = best, inverse = [];
  remap.forEach((to, from) => { if (to !== 0xffffffff) inverse[to] = from; });
  const back = dst.map(i => inverse[i]), keys = [], order = [];
  for (let i = 0; i < src.length; i += 3) keys.push(src.subarray(i, i + 3).join());
  for (let i = 0; i < back.length; i += 3) {
    const at = keys.indexOf(back.subarray(i, i + 3).join());
    assert.ok(at >= 0);
    order.push(at);
    keys[at] = null;
  }
  return { order, saving: best.saving, copies: 0 };
}
const patterns = new Map();
const inspect = (ix, planVertices) => !planVertices && triangleRuns(ix, (key, run) => {
  if (!patterns.has(key)) patterns.set(key, optimize(run));
  patterns.get(key).copies++;
});

function build(order) {
  const out = {};
  for (const tier of ['phone', 'desktop']) {
    Kit.rich = tier === 'desktop';
    const { still } = new Town(new T.Scene(), new T.MeshBasicMaterial(), order);
    out[tier] = still.full;
    out[tier + ' shadow'] = still.cast.geometry.index.array;
    if (still.above) out.map = still.above.geometry.index.array;
  }
  out.mountains = new Backdrop(new T.Scene(), order).far.geometry.index.array;
  return out;
}
const before = build(inspect), orders = {};
// Drop rare orders that would cost more download than they save in work.
for (const [key, { order, saving, copies }] of patterns) {
  if (saving && saving * copies >= Math.max(100, order.length)) orders[key] = order;
}
const after = build((ix, planVertices) => cacheOrder(ix, planVertices, orders));
for (const [name, ix] of Object.entries(before)) {
  const count = a => [16, 32].map(n => misses(a, n));
  const a = count(ix), b = count(after[name]);
  console.log(name, ix.length / 3, 'triangles, FIFO 16/32', a, '->', b);
  assert.equal(ix.length, after[name].length);
  assert.ok(b[0] < a[0] && b[1] <= a[1]);
}
const lines = Object.entries(orders).map(([key, order]) => '  ' + key + ': ' + JSON.stringify(order) + ',');
const file = new URL('../assets/bake/mesh-orders.js', import.meta.url);
const source = '// Triangle permutations from meshoptimizer 1.3.0. Regenerate with tools/opt-meshes.mjs.\nexport const ORDERS = {\n' + lines.join('\n') + '\n};\n';
if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), source);
else writeFileSync(file, source);
console.log(lines.length, 'patterns,', source.length, 'bytes');
