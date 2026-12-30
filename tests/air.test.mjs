// The air and the grade: mist, sky, mountains, and the colour tables. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const T = await import('three'), { AIR, NIGHT, EXPOSURE } = await import('../src/sky.js'), { LIGHT, material } = await import('../src/light.js'), { Backdrop } = await import('../src/backdrop.js'), { setHour } = await import('../src/paint.js');
const { Fog, BEDS, CONES, SHAFTS, CELLS } = await import('../src/fog.js'), { TIERS } = await import('../src/tiers.js'), { HOUSES, LAMPS } = await import('../src/config.js'), { nightView, LENS } = await import('../src/frame.js'), { table } = await import('../src/post.js'), { HOURS, SIZE } = await import('../assets/lut/grades.js');
const lut = await import('../tools/make-lut.mjs'), { lightness } = await import('../tools/grade.mjs');

const NAMES = ['dusk', 'deep', 'midnight', 'dawn'], { hypot, atan2, abs, PI, round } = Math;
const fog = tier => new Fog({ scene: new T.Scene(), tier, step: tier.steps[tier.start], mode: 'night' }), cards = f => f.mesh.geometry.instanceCount - CONES.length - SHAFTS.length;
const seen = (o, pos, look, fov = 40, aspect = 1.8) => { const c = new T.PerspectiveCamera(fov, aspect, 1, 420); c.position.set(...pos); c.lookAt(...look); c.updateMatrixWorld(); return o.intersectsFrustum(new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse))); };

test('the colour tables in the game are the ones the recipes make', () => {
  assert.equal(fs.readFileSync(lut.FILE, 'utf8'), lut.file(), 'assets/lut/grades.js is out of date: run node tools/make-lut.mjs'); assert.deepEqual(Object.keys(HOURS), NAMES); assert.equal(SIZE, lut.SIZE);
  for (const n of NAMES) { const made = lut.table(lut.RECIPES[n]), got = table(HOURS[n]); assert.equal(got.length, SIZE ** 3 * 3); assert.deepEqual(got, made, `${n} comes back out of its packing unchanged`); }
});

test('a grade never turns the order of light and dark round, and keeps black dark and white light', () => {
  for (const n of NAMES) {
    const t = table(HOURS[n]), at = i => { const j = i * (SIZE * SIZE + SIZE + 1) * 3; return lightness(t[j], t[j + 1], t[j + 2]); }; let was = -1;
    for (let i = 0; i < SIZE; i++) { const l = at(i); assert.ok(l >= was, `${n} at ${i}`); was = l; } assert.ok(at(0) < 6, `${n}: black is ${at(0).toFixed(1)}`); assert.ok(at(SIZE - 1) > 95, `${n}: white is ${at(SIZE - 1).toFixed(1)}`);
  }
});

test('at night stone turns from purple to slate, while gold, the red cape and the teal banners keep their colour', () => {
  const ch = rgb => { const [, a, b] = lut.toLab(rgb); return [hypot(a, b), (atan2(b, a) * 180 / PI + 360) % 360]; }, hex = h => [16, 8, 0].map(s => (h >> s & 255) / 255);
  for (const n of ['deep', 'midnight']) {
    const go = h => [ch(hex(h)), ch(lut.grade(lut.RECIPES[n], hex(h)))], [stone, slate] = go(0x7d6496); assert.ok(slate[1] < stone[1] - 10 && slate[1] > 255, `${n}: stone went from ${stone[1].toFixed(0)} to ${slate[1].toFixed(0)} degrees`);
    for (const [say, h] of [['gold', 0xf0a83a], ['cape', 0xc8203c], ['teal', 0x2a97a4]]) { const [was, is] = go(h); assert.ok(is[0] > was[0] * 0.92, `${n}: ${say} lost colour`); assert.ok(abs((is[1] - was[1] + 540) % 360 - 180) < 16, `${n}: ${say} changed its hue`); }
  }
});

test('every hour has its air, and none of it is bright enough to glow', () => {
  for (const n of NAMES) { for (const k of ['haze', 'mist', 'top', 'low', 'glow', 'cloud']) assert.equal(AIR[n][k].length, 3, `${n} ${k}`); assert.ok(Math.max(...AIR[n].mist) < 1.2 && Math.max(...AIR[n].haze) < 1.2, n); assert.ok(AIR[n].thick > 0 && AIR[n].thick <= 1); assert.ok(EXPOSURE[n] > 0.5 && EXPOSURE[n] < 1.5); assert.ok(NIGHT[n].stage >= 0 && NIGHT[n].stage < 1); }
  assert.ok(NIGHT.midnight.stage > NIGHT.deep.stage, 'the darker the hour, the more the fight needs its pool of light');
});

test('every surface fades into our own air, not into the plain fog of three.js', () => {
  const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; material('test', { body: 'c = diffuse;' }).onBeforeCompile(s); assert.ok(s.fragmentShader.includes('airOver(max(c, 0.), vWP)')); assert.ok(!s.fragmentShader.includes('#include <fog_fragment>')); for (const k of ['uHaze', 'uMist', 'uThick']) assert.equal(s.uniforms[k], LIGHT[k]);
});

test('when frames run slow the mist gives way sooner than the effects do, and the lanterns keep their light', () => {
  const p = TIERS.phone, f = fog(p); assert.equal(f.most, 24); assert.equal(cards(f), 24); assert.equal(cards(fog(TIERS.desktop)), 48);
  const left = p.steps.map(s => { f.quality(s); return cards(f); }); assert.equal(left[p.start], 24, 'a phone starts with all of it'); for (const [i, s] of p.steps.entries()) assert.ok(left[i] / 24 <= s.sprites && (s.sprites === 1 || left[i] / 24 < s.sprites), `step ${i}`); assert.ok(left[p.start + 1] <= 12, 'the first step down takes half'); for (let i = 1; i < left.length - 1; i++) assert.ok(left[i] <= left[i - 1]); assert.ok(f.mesh.geometry.instanceCount > CONES.length);
  assert.equal(CONES.length, LAMPS.length); assert.ok(f.mesh.geometry.attributes.bed.count === CONES.length + SHAFTS.length + 24); assert.ok(CELLS * CELLS * 2 * (48 + CONES.length + SHAFTS.length) < 8000, 'and all of it is cheap to shape');
  // The wide shafts of light fade out at the first step that takes anything away, and come back when there is time for them again.
  const step = s => { f.quality(s); for (let i = 0; i < 120; i++) f.frame(1 / 60, null); return f.uBeams.value; }; assert.equal(step(p.steps[p.start]), 1); assert.equal(step(p.steps[p.start + 1]), 0); assert.equal(step(p.steps[0]), 1);
});

test('mist lies low, in the streets and not in the houses, and leaves the planning map alone', () => {
  for (const b of BEDS) { assert.ok(b.w > 0 && b.d > 0 && b.k > 0 && b.k <= 1); if (!b.up) { assert.ok(b.y > 0.3 && b.y < 1.7, `${b.x}, ${b.z} lies at ${b.y} m`); assert.ok(!HOUSES.some(([x0, x1, z0, z1]) => b.x > x0 && b.x < x1 && b.z > z0 && b.z < z1), `${b.x}, ${b.z} is inside a house`); } }
  const f = fog(TIERS.phone); for (let i = 0; i < 300; i++) f.frame(1 / 60, null); assert.equal(f.show, 1); assert.ok(f.mesh.visible); f.view.mode = 'plan'; for (let i = 0; i < 200; i++) f.frame(1 / 60, null); assert.equal(f.show, 0); assert.ok(!f.mesh.visible); f.view.mode = 'night'; f.frame(1 / 60, null); assert.ok(f.mesh.visible && f.show < 0.1, 'and drifts back in as the camera comes down');
});

test('on a phone a pixel looks through three layers of mist at most, and through fewer than two on average', () => {
  const ray = new T.Raycaster(), at = new T.Vector2();
  for (const [w, h] of [[390, 844], [844, 390]]) for (const wide of [0, 1]) for (const [x, z] of [[0, 6], [0, -12], [-12.8, 2], [-3, 17]]) {
    const n = nightView({ w, h, x, z, wide }), c = new T.PerspectiveCamera(LENS, w / h, 1, 420); c.position.set(...n.pos); c.lookAt(...n.look); c.updateMatrixWorld(); let all = 0, most = 0;
    for (let i = 0; i < 400; i++) { ray.setFromCamera(at.set((i % 20 + 0.5) / 10 - 1, (Math.floor(i / 20) + 0.5) / 10 - 1), c); const { origin: o, direction: d } = ray.ray, k = BEDS.slice(0, TIERS.phone.fog).filter(b => { const t = (b.y - o.y) / d.y; return !b.up && t > 0 && abs(o.x + d.x * t - b.x) < b.w && abs(o.z + d.z * t - b.z) < b.d; }).length; all += k; most = Math.max(most, k); }
    assert.ok(most <= 3 && all / 400 < 2, `${w} x ${h}, Bella at ${x}, ${z}: ${(all / 400).toFixed(2)} on average, ${most} at most`);
  }
});

test('the mountains are cheap, never touched by the old snow fix in view.js, and leave a pass for the moon', () => {
  const B = new Backdrop(Object.assign(new T.Scene(), { fog: new T.Fog(0, 1, 2) })), g = B.far.geometry, c = g.attributes.color, p = g.attributes.position; assert.ok(g.index.count / 3 < 12000, `${g.index.count / 3} triangles`);
  for (let i = 0; i < c.count; i++) { assert.ok(c.getX(i) <= 0.6, 'view.js takes anything redder than 0.6 for a snow cap and would squash it'); for (const v of [p.getX(i), p.getY(i), p.getZ(i)]) assert.ok(Number.isFinite(v)); }
  // From where the title stands, nothing may rise in front of the moon's middle.
  const eye = new T.Vector3(0, 7.5, 19), moon = B.moonDisc.position, up = (v, e = eye) => atan2(v.y - e.y, hypot(v.x - e.x, v.z - e.z)), side = v => atan2(v.x - eye.x, eye.z - v.z), v = new T.Vector3(); let top = -1;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.z < 0 && abs(side(v) - side(moon)) < 0.02) top = Math.max(top, up(v)); } assert.ok(top < up(moon), `the pass reaches ${round(top * 180 / PI * 10) / 10} degrees, the moon stands at ${round(up(moon) * 180 / PI * 10) / 10}`);
});

// What stands where in the one mesh the mountains are: color.b is half of how far off, 0 to 1 for rock and 3 to 4 for a fir.
const rocks = () => { const B = new Backdrop(Object.assign(new T.Scene(), { fog: new T.Fog(0, 1, 2) })), { position: p, color: c } = B.far.geometry.attributes, l = []; for (let i = 0; i < p.count; i++) l.push({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), up: c.getX(i) * 2, far: c.getZ(i) * 2 }); return { B, l }; };
test('from the street the mountains are a ragged skyline of two ranges and a chain behind them, and no two sides of it are alike', () => {
  const { l } = rocks(), e = [0, 4, 17], line = far => { const h = new Array(61).fill(0); for (const v of l) { if (!far(v.far)) continue; const a = atan2(v.x - e[0], e[2] - v.z) * 180 / PI, i = round(a + 30); if (v.z < 0 && i >= 0 && i <= 60) h[i] = Math.max(h[i], atan2(v.y - e[1], hypot(v.x - e[0], v.z - e[2])) * 180 / PI); } return h; };
  const front = line(f => f < 0.5), back = line(f => f > 0.5 && f < 0.9), chain = line(f => f > 1 && f < 2), sky = front.map((v, i) => Math.max(v, back[i], chain[i])), tops = sky.filter((v, i) => i && i < 60 && v > sky[i - 1] && v >= sky[i + 1]), mean = tops.reduce((n, v) => n + v, 0) / tops.length;
  assert.ok(tops.length >= 9, `${tops.length} peaks`); assert.ok(Math.sqrt(tops.reduce((n, v) => n + (v - mean) ** 2, 0) / tops.length) > 1.5, 'high ones and low ones'); for (const [n, h] of [['front', front], ['back', back], ['chain', chain]]) assert.ok(h.filter(v => v > 2).length > 20, `the ${n} range is there`);
  assert.ok(sky.reduce((n, v, i) => n + abs(v - sky[60 - i]), 0) / 61 > 1.5, 'the left is no mirror of the right'); assert.ok(Math.min(...sky.slice(28, 33)) < mean - 3, 'and the pass is low');
});
test('a belt of firs stands outside the walls, and none of them on the road', () => {
  const firs = rocks().l.filter(v => v.far > 2.5); assert.ok(firs.length > 1500); let north = 0;
  for (const v of firs) { const r = hypot(v.x, v.z); assert.ok(r > 36 && r < 75 && v.y < 14, `a fir at ${round(v.x)}, ${round(v.z)}`); if (v.z < -20 && abs(v.x) > 9) north++; assert.ok(!(v.z < 0 && v.z > -58 && abs(v.x) < 4.5), `one stands on the road at ${round(v.x)}, ${round(v.z)}`); } assert.ok(north > 500);
});
test('the moon and the stars are the last things in the picture, so whatever stands in front hides them, wherever the moon is hung', () => {
  const { B } = rocks(); for (const o of [B.moonDisc, B.stars]) assert.ok(o.material.depthTest && !o.material.depthWrite, o.name); assert.match(B.moonDisc.material.vertexShader, /gl_Position\.z = gl_Position\.w \* \.9999/); assert.ok(!/moon/.test(fs.readFileSync('src/town.js', 'utf8').split('class Town ')[1]), 'and the town need not know about it');
  // Not in a row: of the patches of sky ten degrees wide and high, most hold a star.
  const p = B.stars.geometry.attributes.position, held = new Set(); for (let i = 0; i < p.count; i++) held.add(`${Math.floor((atan2(p.getX(i), -p.getZ(i)) / PI + 1) * 18)},${Math.floor(Math.asin(p.getY(i) / 300) * 18 / PI)}`); assert.ok(held.size > 220, `${held.size} of 324 patches`);
});

test('no camera in the game looks into nothing: the sky is all round, and the meadow is there wherever the walls end', () => {
  const s = Object.assign(new T.Scene(), { fog: new T.Fog(0, 1, 2) }), B = new Backdrop(s), sky = s.children.find(o => o.name === 'sky');
  for (const [x, z] of [[0, -30], [0, 30], [30, 0], [-30, 0]]) for (const o of [sky, B.stars, B.far]) assert.ok(seen(o, [0, 5, 0], [x, 8, z]), `${o.name} toward ${x}, ${z}`);
  assert.ok(!seen(sky, [0, 12.4, 20], [0, 0.5, 8])); assert.ok(!seen(B.field, [0, 12, 11], [0, 0, 0], 40, 0.46), 'in the middle of town there is none to draw'); for (const [x, z] of [[0, 19], [-14, 8], [14, -12]]) assert.ok(seen(B.field, [x, 17, z + 14], [x, 0, z]), `at ${x}, ${z}`); assert.ok(seen(B.field, [0, 150, 3], [0, 0, 1], 14), 'and round the planning map');
});

test('the air follows the hour, and the morning takes over from whatever hour it was', () => {
  const s = Object.assign(new T.Scene(), { fog: new T.Fog(0, 1, 2) }), B = new Backdrop(s), is = (u, c) => [u.r, u.g, u.b].forEach((v, i) => assert.ok(abs(v - c[i]) < 1e-6, `${v} is not ${c[i]}`));
  setHour({ deep: 1 }, 1, -99, 0); B.set(null, 0, 0); is(LIGHT.uHaze.value, AIR.deep.haze); is(LIGHT.uMist.value, AIR.deep.mist); is(s.fog.color, AIR.deep.haze); assert.equal(LIGHT.uThick.value, AIR.deep.thick);
  setHour({ midnight: 1 }, 1, -99, 0); B.set(null, 2, 1); is(LIGHT.uMist.value, AIR.dawn.mist); assert.equal(B.moonFade.value < 0.2, true);
});
