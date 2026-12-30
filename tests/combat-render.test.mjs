// Inspect actual batched trail and sprite data before it goes to WebGL.
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });

const T = await import('three');
const { Trails } = await import('../src/trails.js');
const { Sprites } = await import('../src/sprites.js');
const { Effects } = await import('../src/fx.js');

const at = { x: -1.1, z: 2, dx: 0.8, dz: -0.6, face: Math.atan2(0.8, -0.6) };
function scene(calm = 1) {
  const stage = new T.Scene();
  const renderer = { getRenderTarget: () => null, setRenderTarget() {}, getClearColor: c => c,
    getClearAlpha: () => 0, setClearColor() {}, clear() {}, render() {} };
  const view = { scene: stage, calm, shoulder: true, tier: { sprites: 512 }, fx: new Effects(stage, renderer) };
  view.fx.calm = calm;
  return { trails: new Trails(view), sprites: new Sprites(view), fx: view.fx };
}

function rows(pool) {
  const { array, stride } = pool.data, list = [];
  for (let i = 0; i < array.length; i += stride) if (array[i + 3] > -1e6) list.push(array.slice(i, i + stride));
  return list;
}

test('swipes reverse at the paw, keep a brief hot edge and leave the same space in reduced motion', () => {
  function swipe(combo, calm) {
    const { trails } = scene(calm);
    trails.react({ type: 'swing', combo, ...at });
    const all = rows(trails.pool);
    assert.equal(all.length, 3);
    for (const v of all) {
      assert.equal(v[7], combo === 1 ? -1 : 1);
      assert.equal(Math.sign(v[14]), v[7]);
      assert.ok(v[12] < v[13]);
      assert.ok([...v].every(Number.isFinite));
    }
    assert.ok(all[1][3] > all[0][3]);
    assert.ok(all[2][5] < all[0][5]);
    return all;
  }
  for (const combo of [1, 2]) {
    const full = swipe(combo, 1), reduced = swipe(combo, 0.2);
    full.forEach((v, i) => {
      assert.deepEqual(v.slice(12, 15), reduced[i].slice(12, 15));
      assert.ok(reduced[i][11] < v[11]);
    });
  }
});
