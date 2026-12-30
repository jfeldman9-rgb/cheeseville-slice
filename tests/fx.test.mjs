// Everything that flashes, flies or lies on the ground for a moment: src/fx.js, sprites.js and trails.js. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { registerHooks } from 'node:module';

const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };

const T = await import('three'), { Effects, MARKS, MARK } = await import('../src/fx.js'), { MoveFx } = await import('../src/movefx.js'), { Sprites, BOOKS, SHEET, TEAM, QUAY, reach } = await import('../src/sprites.js'), { Trails, RIBBONS, NETS, STRANDS } = await import('../src/trails.js');
const { REACT } = await import('../src/react.js'), { AREAS } = await import('../src/config.js'), { BOX } = await import('../src/glow.js'), { Stage } = await import('../src/batch.js'), bakery = await import('../tools/bake-flipbooks.mjs');

// As much of view.js as the effects ever see, with a graphics chip that only counts.
function stage({ sprites = 420 } = {}) {
  const scene = new T.Scene(), chip = { stamps: 0, autoClear: true, getRenderTarget: () => null, setRenderTarget() {}, getClearColor: c => c, getClearAlpha: () => 0, setClearColor() {}, clear() {}, render() { this.stamps++; } };
  const view = { scene, tier: { sprites }, calm: 1 }, fx = view.fx = new Effects(scene, chip); view.moves = new MoveFx(scene); view.sprites = new Sprites(view); view.trails = new Trails(view);
  const own = () => { const out = []; scene.traverse(o => { if (o.isMesh && o.name.startsWith('effect')) out.push(o); }); return out; };
  const frame = (dt = 1 / 60, sim = null) => { chip.stamps = 0; fx.update(dt, 0); view.sprites.frame(dt, sim); view.trails.frame(dt, sim); return own().filter(o => o.visible).length + chip.stamps; };
  return { view, fx, scene, chip, own, frame };
}
// react.js also asks for things that are view.js's own, such as a shaken house. Those do nothing here.
const loose = fx => new Proxy(fx, { get: (t, k) => k in t ? typeof t[k] === 'function' ? t[k].bind(t) : t[k] : () => {} });
const event = (type, more = {}) => ({ type, id: 1, x: 1, z: 8, dx: 0, dz: -1, r: 2, t: 0.8, n: 3, combo: 1, dmg: 1, by: 'bella', cat: 'grunt', face: Math.PI, ids: [], ...more });
const alive = (mesh, time) => { const { a0, a1 } = mesh.geometry.attributes; let n = 0; for (let i = 0; i < a0.count; i++) if (time >= a0.getW(i) - 1e-6 && time < a0.getW(i) + a1.getW(i)) n++; return n; };
const color = (mesh, i) => new T.Color(...[0, 1, 2].map(a => mesh.geometry.attributes.a2.getComponent(i, a))).getHex();
const sim = (more = {}) => ({ tick: 100, items: [], shots: [], bella: { roll: 0, curl: 0, vx: 0, vz: 9, rollX: 0, rollZ: -1 }, ...more });

test('the game and the bakery agree on where every picture is', () => {
  assert.deepEqual(BOOKS, bakery.BOOKS); const taken = new Set(); for (const [first, n] of Object.values(BOOKS)) for (let i = first; i < first + n; i++) { assert.ok(!taken.has(i) && i < 64); taken.add(i); } assert.equal(taken.size, 64, 'no picture is wasted');
});

test('the baked sheet is sound: every picture has something on it, and none touches the edge of its frame', () => {
  const file = fs.readFileSync(new URL('../assets/fx/sheet.png', import.meta.url)), w = file.readUInt32BE(16), h = file.readUInt32BE(20), parts = []; assert.deepEqual([w, h, file[24], file[25]], [SHEET, SHEET, 8, 2]); assert.ok(file.length < 600e3);
  for (let i = 8; i < file.length;) { const n = file.readUInt32BE(i); if (file.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(file.subarray(i + 8, i + 8 + n)); i += n + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * 3, px = new Uint8Array(row * h); for (let y = 0; y < h; y++) for (let x = 0, kind = raw[y * (row + 1)]; x < row; x++) px[y * row + x] = raw[y * (row + 1) + 1 + x] + (kind === 1 ? x >= 3 ? px[y * row + x - 3] : 0 : y ? px[(y - 1) * row + x] : 0);
  const cell = w / 8, far = reach(new Uint8Array(w * h * 2).map((_, i) => px[(i >> 1) * 3 + i % 2])); assert.ok(far.every(r => r > 0 && r <= 1)); assert.ok(far[BOOKS.puff[0]] < 0.6 && far[BOOKS.hit[0] + 8] > 0.85, 'sprites are cut to what is on them');
  for (const [name, [first, n]] of Object.entries(BOOKS)) for (let i = first; i < first + n; i++) {
    let most = 0, edge = 0; for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) { const v = px[((Math.floor(i / 8) * cell + y) * w + i % 8 * cell + x) * 3]; most = Math.max(most, v); if (Math.min(x, y, cell - 1 - x, cell - 1 - y) < 2) edge = Math.max(edge, v); }
    assert.ok(most > 40 || i === first + n - 1, `${name} ${i - first} is empty`); assert.equal(edge, 0, `${name} ${i - first} is cut off`);
  }
});

test('whatever happens, all effects together take four draws at most', () => {
  const { fx, view, own, frame, scene } = stage(), meshes = scene.children.length; assert.equal(own().length, 3); let most = 0;
  for (let round = 0; round < 40; round++) {
    for (const [type, act] of Object.entries(REACT)) { const e = event(type, { combo: 1 + round % 3, third: round % 3 === 2, dmg: 1 + round % 2, big: round % 5 === 0 }); act.fx?.(loose(fx), e); view.sprites.react(e); view.trails.react(e); }
    most = Math.max(most, frame(1 / 60, sim({ items: [{ type: 'net', spot: 'a', x: 0, z: 9, cool: 0, fuse: 0, age: 0 }], bella: { roll: 0.5, curl: 0, vx: 0, vz: 9, rollX: 0, rollZ: -1 }, shots: [{ x: 0, z: 5, vx: 0, vz: -9 }] })));
  }
  assert.equal(most, 4); assert.equal(own().length, 3); assert.equal(scene.children.length, meshes, 'nothing is added during the night, so no shader is built late');
});

test('a quiet street draws nothing for them', () => {
  const { fx, view, frame } = stage(); assert.equal(frame(), 0); view.sprites.react(event('strike', { third: true })); view.trails.react(event('swing', { combo: 3 })); fx.mark('ring', 0, 0, 2, 0xffffff, 0.4); assert.equal(frame(), 3); for (let i = 0; i < 240; i++) frame(); assert.equal(frame(), 0);
});

test('warnings are always magenta, ours never are', () => {
  const { fx, own } = stage(), marks = own().find(o => o.name === 'effect marks'); for (const c of [0xffffff, 0xff0000, 0xffc53d]) assert.equal(color(marks, fx.mark('warn', 0, 0, 2, c, 1)), TEAM.foe);
  assert.equal(color(marks, fx.mark('bark', 0, 0, 7.2, 0xffffff, 0.5)), TEAM.teal); assert.equal(fx.mark('arc', 0, 0, 1.5, 0xffffff, 0.2), -1, 'a swipe is a ribbon'); assert.equal(own().find(o => o.name === 'effect ribbons').geometry.attributes.a1.getX(0), 1);
});

test('nothing flickers: no mark on the ground has a beat faster than three a second', () => {
  const { own } = stage(), { fragmentShader } = own().find(o => o.name === 'effect marks').material; assert.ok(!/sin\(\s*f\s*\*/.test(fragmentShader)); for (const [, speed] of fragmentShader.matchAll(/(?:sin|cos)\([^)]*uTime\s*\*\s*([\d.]+)/g)) assert.ok(speed / 6.283 < 3, `${speed} is too fast`);
});

test('the wheel she rides goes out with the cats, in their bright paint, not in a draw of its own', () => {
  const { view, scene } = stage(), batch = Stage.of(scene), meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); }); assert.equal(view.moves.paint, batch.paint('cats', () => assert.fail('made twice'))); assert.equal(view.moves.paint.mesh.material.uniforms?.uLift?.value ?? 1.5, 1.5);
  view.moves.follow(0, 9, 0, 1, 1 / 60); assert.ok(view.moves.ride.visible); let after = 0; scene.traverse(o => { if (o.isMesh) after++; }); assert.equal(after, meshes.length); view.moves.hide(); assert.ok(!view.moves.ride.visible);
});

test('nothing lies on the water beyond the street', () => {
  const square = AREAS.find(a => a.id === 'square'); assert.ok(QUAY > square.z1 && QUAY < BOX.z0 + BOX.d, 'cut under the low wall, past the last spot anyone can stand on'); const { own } = stage(); for (const o of own()) assert.ok(/if \(v(Land|P\.z) < 0\.\) discard/.test(o.material.fragmentShader) && o.material.vertexShader.includes(QUAY), o.name);
});

test('a busy fight never wipes out the marks that must stay, nor smoke the sparks', () => {
  const { fx, view, own } = stage(), marks = own().find(o => o.name === 'effect marks').geometry.attributes; fx.keep('bella', true, 3, 4, 1.08, 0xffd95a); for (let i = 0; i < MARKS * 3; i++) fx.mark('ring', 0, 0, 1, 0xffffff, 1);
  const at = fx.places.get('bella'); assert.deepEqual([marks.a0.getX(at), marks.a0.getZ(at), marks.a3.getX(at)], [3, 4, MARK.hold]); fx.keep('bella', false); assert.ok(marks.a0.getW(at) < -1e6);
  view.sprites.add('burst', 7, 1, 7, 0, 0, 0, 5, 0xffffff, 1); for (let i = 0; i < 2000; i++) view.sprites.add('puff', 0, 0, 0, 0, 0, 0, 1, 0xffffff, 1); const a = view.sprites.mesh.geometry.attributes.a0; let found = 0; for (let i = 0; i < a.count; i++) if (a.getX(i) === 7) found++; assert.equal(found, 1);
});

test('every trap shows its reach, grows it back while it rests, and closes it when it goes off', () => {
  const { fx, frame, own } = stage(), marks = own().find(o => o.name === 'effect marks').geometry.attributes, net = { type: 'net', spot: 'gate', x: 2, z: 3, cool: 0, fuse: 0, age: 0 }, s = sim({ items: [net, { type: 'swiss', spot: 'lane', x: 5, z: 5 }, { type: 'wall', spot: 'w', x: 0, z: 0 }] }), of = n => fx.places.get('trap ' + n), at = (n, k) => marks.a3.getComponent(of(n), k);
  frame(1 / 60, s); assert.deepEqual([marks.a0.getX(of('gate')), at('gate', 0), at('gate', 2), at('gate', 3)], [2, MARK.trap, 1, 0]); assert.equal(of('w'), undefined, 'a wall has no reach');
  net.cool = 1; frame(1 / 60, s); assert.ok(at('gate', 2) < 1); net.cool = 0; let last = 0; for (let left = 24; left > 0; left -= 4) { net.fuse = s.tick + left; frame(1 / 60, s); assert.ok(at('gate', 3) > last || left === 24); last = at('gate', 3); } assert.ok(last > 0.8);
  net.fuse = 0; net.spent = true; frame(1 / 60, s); assert.ok(marks.a0.getW(of('gate')) < -1e6, 'gone once it is spent');
});

test('slower steps of quality thin the bits out but keep every flash and every mark', () => {
  const { view, fx, own } = stage(), marks = own().find(o => o.name === 'effect marks'), count = share => { view.sprites.newNight(); view.sprites.quality({ sprites: share }); view.sprites.react(event('strike', { third: true })); return alive(view.sprites.mesh, 0.07); }, full = count(1), least = count(0.35); assert.ok(least < full * 0.85 && least > 8, `${least} of ${full}`);
  const book = view.sprites.mesh.geometry.attributes.a3; let bursts = 0; for (let i = 0; i < book.count; i++) if (book.getX(i) === BOOKS.hit[0]) bursts++; assert.ok(bursts >= 1); fx.clear(); fx.mark('warn', 0, 0, 2, 0, 1); assert.equal(alive(marks, 0.5), 1);
});

test('a new night starts with a clean street', () => {
  const { view, fx, frame, own } = stage(); view.trails.net(0, 0); view.trails.react(event('bark')); view.sprites.react(event('shot')); fx.mark('ring', 0, 0, 2, 0xffffff, 9); fx.keep('bella', true, 0, 0, 1, 0xffffff); assert.equal(frame(), 3); for (const p of [view.sprites, view.trails]) p.newNight(); fx.wipe(); fx.clear(); assert.equal(frame(), 0);
  for (const o of own()) assert.equal(alive(o, 0.02), 0, o.name); assert.equal(view.trails.geo.instanceCount, RIBBONS); view.trails.net(0, 0); assert.equal(view.trails.geo.instanceCount, RIBBONS + STRANDS); for (let i = 0; i < NETS * 2; i++) view.trails.net(i, 0); assert.ok(view.trails.geo.instanceCount <= view.trails.n);
});
