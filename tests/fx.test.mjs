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
const { Mirror, GATE, wetter } = await import('../src/mirror.js'), { BARK_REACH } = await import('../src/sim.js');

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
const alive = (mesh, time) => { const { a0, a1 } = mesh.geometry.userData.places; let n = 0; for (let i = 0; i < a0.count; i++) if (time >= a0.getW(i) - 1e-6 && time < a0.getW(i) + a1.getW(i)) n++; return n; };
const color = (mesh, i) => new T.Color(...[0, 1, 2].map(a => mesh.geometry.userData.places.a2.getComponent(i, a))).getHex();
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
  assert.equal(color(marks, fx.mark('bark', 0, 0, 7.2, 0xffffff, 0.5)), TEAM.teal); assert.equal(fx.mark('arc', 0, 0, 1.5, 0xffffff, 0.2), -1, 'a swipe is a ribbon'); assert.equal(own().find(o => o.name === 'effect ribbons').geometry.userData.places.a1.getX(0), 1);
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
  const { fx, view, own } = stage(), marks = own().find(o => o.name === 'effect marks').geometry.userData.places; fx.keep('bella', true, 3, 4, 1.08, 0xffd95a); for (let i = 0; i < MARKS * 3; i++) fx.mark('ring', 0, 0, 1, 0xffffff, 1);
  const at = fx.places.get('bella'); assert.deepEqual([marks.a0.getX(at), marks.a0.getZ(at), marks.a3.getX(at)], [3, 4, MARK.hold]); fx.keep('bella', false); assert.ok(marks.a0.getW(at) < -1e6);
  view.sprites.add('burst', 7, 1, 7, 0, 0, 0, 5, 0xffffff, 1); for (let i = 0; i < 2000; i++) view.sprites.add('puff', 0, 0, 0, 0, 0, 0, 1, 0xffffff, 1); const a = view.sprites.mesh.geometry.userData.places.a0; let found = 0; for (let i = 0; i < a.count; i++) if (a.getX(i) === 7) found++; assert.equal(found, 1);
});

test('every trap shows its reach, grows it back while it rests, and closes it when it goes off', () => {
  const { fx, frame, own } = stage(), marks = own().find(o => o.name === 'effect marks').geometry.userData.places, net = { type: 'net', spot: 'gate', x: 2, z: 3, cool: 0, fuse: 0, age: 0 }, s = sim({ items: [net, { type: 'swiss', spot: 'lane', x: 5, z: 5 }, { type: 'wall', spot: 'w', x: 0, z: 0 }] }), of = n => fx.places.get('trap ' + n), at = (n, k) => marks.a3.getComponent(of(n), k);
  frame(1 / 60, s); assert.deepEqual([marks.a0.getX(of('gate')), at('gate', 0), at('gate', 2), at('gate', 3)], [2, MARK.trap, 1, 0]); assert.equal(of('w'), undefined, 'a wall has no reach');
  net.cool = 1; frame(1 / 60, s); assert.ok(at('gate', 2) < 1); net.cool = 0; let last = 0; for (let left = 24; left > 0; left -= 4) { net.fuse = s.tick + left; frame(1 / 60, s); assert.ok(at('gate', 3) > last || left === 24); last = at('gate', 3); } assert.ok(last > 0.8);
  net.fuse = 0; net.spent = true; frame(1 / 60, s); assert.ok(marks.a0.getW(of('gate')) < -1e6, 'gone once it is spent');
});

test('slower steps of quality thin the bits out but keep every flash and every mark', () => {
  const { view, fx, own } = stage(), marks = own().find(o => o.name === 'effect marks'), count = share => { view.sprites.newNight(); view.sprites.quality({ sprites: share }); view.sprites.react(event('strike', { third: true })); return alive(view.sprites.mesh, 0.07); }, full = count(1), least = count(0.35); assert.ok(least < full * 0.85 && least > 8, `${least} of ${full}`);
  const book = view.sprites.mesh.geometry.userData.places.a3; let bursts = 0; for (let i = 0; i < book.count; i++) if (book.getX(i) === BOOKS.hit[0]) bursts++; assert.ok(bursts >= 1); fx.clear(); fx.mark('warn', 0, 0, 2, 0, 1); assert.equal(alive(marks, 0.5), 1);
});

test('a new night starts with a clean street', () => {
  const { view, fx, frame, own } = stage(); view.trails.net(0, 0); view.trails.react(event('bark')); view.sprites.react(event('shot')); fx.mark('ring', 0, 0, 2, 0xffffff, 9); fx.keep('bella', true, 0, 0, 1, 0xffffff); assert.equal(frame(), 3); for (const p of [view.sprites, view.trails]) p.newNight(); fx.wipe(); fx.clear(); assert.equal(frame(), 0);
  for (const o of own()) assert.equal(alive(o, 0.02), 0, o.name); const { pool } = view.trails; pool.gather(); assert.equal(pool.many, 0); view.trails.net(0, 0); pool.gather(); assert.equal(pool.many, STRANDS); for (let i = 0; i < NETS * 2; i++) view.trails.net(i, 0); pool.gather(); assert.equal(pool.many, NETS * STRANDS);
});

// ---------- the third blow, the bark and the court ----------
// Every ribbon that is under way: what it is, when it starts, which way it faces and its four measures.
const ribbons = own => { const { a0, a1, a2, a3 } = own().find(o => o.name === 'effect ribbons').geometry.userData.places, out = []; for (let i = 0; i < RIBBONS; i++) if (a0.getW(i) > -1e6) out.push({ kind: a1.getX(i), from: a0.getW(i), y: a0.getY(i), life: a1.getY(i), face: a1.getZ(i), glow: a2.getW(i) % 90, a: [0, 1, 2, 3].map(k => a3.getComponent(i, k)), color: color({ geometry: { userData: { places: { a2 } } } }, i) }); return out; };

test('a bark is seen as hoops of air, one behind the other, that stand across the street and stop where it stops', () => {
  const { view, own, frame } = stage(); view.trails.react(event('bark')); const l = ribbons(own), hoops = l.filter(r => r.kind === 5).sort((a, b) => a.from - b.from); assert.equal(hoops.length, 4); assert.equal(l.filter(r => r.kind === 1).length, 3, 'and the front that sweeps the street is still there');
  hoops.forEach((h, i) => { assert.ok(Math.abs(h.face - Math.PI) < 1e-5, 'it goes where she faces'); assert.ok(h.a[1] > h.a[0] * 3, 'it opens as it flies'); assert.ok(h.a[2] + 0.7 <= BARK_REACH + 0.2, 'nobody past the end of it thinks he was hit'); if (i) assert.ok(h.from > hoops[i - 1].from && h.a[2] < hoops[i - 1].a[2] && h.a[1] < hoops[i - 1].a[1]); });
  frame(); for (let i = 0; i < 90; i++) frame(); assert.equal(frame(), 0); const calm = stage(); calm.view.calm = 0.5; calm.view.trails.react(event('bark')); assert.equal(ribbons(calm.own).filter(r => r.kind === 5).length, 2, 'fewer for whoever asked for less motion');
});

test('the third blow of the combo bursts in gold, and only the third', () => {
  const plain = stage(); plain.view.trails.react(event('strike', { third: false })); assert.equal(ribbons(plain.own).length, 0); const { view, own } = stage(); view.trails.react(event('strike', { third: true })); const l = ribbons(own); assert.equal(l.filter(r => r.kind === 1).length, 2); assert.equal(l.filter(r => r.kind === 5).length, 2);
  assert.ok(Math.max(...l.filter(r => r.kind === 1).map(r => r.a[1])) > 3.5); assert.ok(l.every(r => r.life <= 0.5), 'and it is gone before the next swing'); for (const r of l) { const c = new T.Color(r.color); assert.ok(c.r >= c.g && c.g > c.b, 'gold is ours'); }
});

test('from behind her shoulder a swipe leans, so that its crescent shows', () => {
  const lean = shoulder => { const { view, own } = stage(); view.shoulder = shoulder; view.trails.react(event('swing')); return ribbons(own).filter(r => r.kind === 0); }, high = lean(false), low = lean(true); assert.equal(high.length, 3); assert.equal(low.length, 3);
  for (let i = 0; i < 3; i++) { assert.ok(Math.abs(low[i].a[2]) > Math.abs(high[i].a[2]) + 0.15); assert.ok(low[i].y - low[i].a[1] * Math.sin(Math.abs(low[i].a[2])) > -0.15, 'and does not dig into the street'); }
});

test('steam climbs out of the gap round the court and leaves the middle to the fighters', () => {
  const { view, own } = stage({ sprites: 2048 }), a = own().find(o => o.name === 'effect sprites').geometry.userData.places; view.sprites.react(event('turned')); let n = 0, late = 0;
  for (let i = 0; i < a.a0.count; i++) if (a.a0.getW(i) >= 0 && Math.abs(a.a4.getX(i) + 1.5) < 1e-6) { n++; const r = Math.hypot(a.a0.getX(i), a.a0.getZ(i)), out = (a.a0.getX(i) * a.a1.getX(i) + a.a0.getZ(i) * a.a1.getZ(i)) / r; assert.ok(r > 6.3 && r < 7.5, `it starts ${r} m from the middle`); assert.ok(a.a1.getY(i) > 1 && out > -1e-6, 'up and outward'); assert.ok(a.a4.getW(i) === 0, 'it is paint, and lit by the night'); if (a.a0.getW(i) > 0.8) late++; }
  assert.ok(n >= 30 && n < 90, `${n} wisps`); assert.ok(late > 5, 'the brass goes on steaming after it has locked');
});

// ---------- eyes in the dark ----------
test("cats' eyes shine from far off, only when they look this way, and cost no draw of their own", () => {
  const { view, own, frame } = stage(), a = own().find(o => o.name === 'effect sprites').geometry.userData.places, at = view.sprites.eyeAt, lights = () => { let n = 0; for (let i = at; i < view.sprites.starAt; i++) if (a.a0.getW(i) > -1e6) n++; return n; };
  // x, height, z between the eyes; the way to his left one; where he faces.
  const cat = (x, z, fz) => [x, 0.9, z, 0.15, 0, 0, 0, fz], herd = l => ({ grunt: { name: 'grunt', awake: l.length, eyes: Float32Array.from(l.flat()) }, bella: { name: 'bella', eyes: null, awake: 0 } }); view.camera = { position: new T.Vector3(0, 5, 16) };
  view.troupes = herd([]); assert.equal(frame(), 0, 'no cats, no light'); view.troupes = herd([cat(0, -14, 1), cat(2, -12, 1)]); assert.equal(frame(), 1); assert.equal(lights(), 4); assert.deepEqual([a.a0.getX(at), a.a0.getX(at + 1)].map(v => +v.toFixed(2)), [-0.15, 0.15]);
  view.troupes = herd([cat(0, -14, -1)]); assert.equal(frame(), 0); assert.equal(lights(), 0, 'not from behind'); view.troupes = herd([cat(0, 10, 1)]); frame(); assert.equal(lights(), 0, 'and close by there are the eyes themselves'); view.troupes = herd(Array.from({ length: 60 }, (_, i) => cat(i * 0.1, -14, 1))); frame(); assert.ok(lights() <= view.sprites.starAt - at, 'a horde runs out of places, not into those of the stars');
});

// ---------- water ----------
test('no water stands past the Gate, and what little is wet out there holds no sky', () => {
  const taught = wetter('uniform float a;\nvoid main() {\n  c += streak(p, n, v, 0.) * puddle(p, v, r, foot);\n}'); assert.ok(taught, 'the street is taught'); const north = AREAS.find(a => a.id === 'gate') || { z0: -17.2 }; assert.ok(GATE[0] < GATE[1] && GATE[0] > -21, 'the first eyes wait at -21'); assert.ok(GATE[1] < -17, `inside the wall ${JSON.stringify(north)} nothing changes`);
  assert.match(taught, new RegExp(`smoothstep\\(${GATE[0].toFixed(1)}, ${GATE[1].toFixed(1)}, p\\.y\\); \\}`.replace('; \\}', ''))); assert.ok(taught.split('* sky_').length >= 3, 'still water and the damp film both ask how much sky there is'); assert.match(taught, /texture2D\(tGlow, \(p - uBox\.xy\) \* uBox\.zw\)\.a/);
});

test('the mirror is drawn as high up as water can be seen, and no higher', () => {
  const look = (h, down, fov) => { const c = new T.PerspectiveCamera(fov, 16 / 9, 0.1, 400); c.position.set(0, h, 17); c.rotation.x = -down; c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); return c; }, reach = c => Mirror.prototype.reach.call(null, c), P = new T.Vector3();
  for (const [h, down, fov] of [[5.2, 0.12, 46], [6.5, 0.22, 46], [8.8, 0.35, 40], [15, 0.8, 36], [30, 1.3, 30]]) { const c = look(h, down, fov), high = reach(c); let top = 0; for (let x = -16; x <= 16; x += 4) for (let z = 14; z >= -20; z -= 2) { P.set(x, 0, z).applyMatrix4(c.matrixWorldInverse); if (P.z > -0.5) continue; P.applyMatrix4(c.projectionMatrix); if (Math.abs(P.x) < 1 && P.y < 1) top = Math.max(top, P.y * 0.5 + 0.5); } assert.ok(top <= high, `from ${h} m: water up to ${top.toFixed(2)}, drawn to ${high.toFixed(2)}`); }
  assert.ok(reach(look(6.5, 0.22, 46)) < 0.82, 'behind her shoulder a good part of it is spared'); assert.equal(reach(look(15, 0.8, 36)), 1); assert.equal(reach(look(30, Math.PI / 2, 30)), 1);
});

// ---------- shadows of whoever is out of the picture ----------
test('a shadow that cannot reach the picture is not drawn, and every one that can is', async () => {
  const { Shadows, REACH_NEAR } = await import('../src/shadows.js'), { Troupe, poseOf } = await import('../src/actors.js'), { LIGHT } = await import('../src/light.js');
  const scene = new T.Scene(), stage = Stage.of(scene), cats = new Troupe(scene, 'grunt'), moon = new T.DirectionalLight(); moon.position.set(14, 34, 9); scene.add(moon, moon.target); const s = new Shadows({ shadowMap: {} }, scene, moon, { town: 64, figures: 64 }), at = new T.Vector3(0, 0, 0), dark = stage.shadows.moving;
  // An upright phone: a strip of street 9 m wide.
  const c = new T.PerspectiveCamera(36, 390 / 844, 0.1, 200); c.position.set(0, 17, 13); c.lookAt(at); c.updateMatrixWorld(); s.frame(0, at, c.position, REACH_NEAR, '', 0, 1);
  const drawn = (x, z, y = 0) => { cats.begin(); cats.push({ x, z, y, yaw: 0 }, poseOf('idle', 0)); cats.end(); scene.onBeforeRender(null, scene, c, null); return [cats.fill, dark].map((m, i) => m.n > 0 && [...Array(m.n).keys()].some(k => m.at[k * 2] === (i ? cats.shadow : cats.body).first * m.step)); };
  assert.deepEqual(drawn(0, 0), [true, true]); assert.deepEqual(drawn(-11, 0), [false, false], 'round the corner'); assert.deepEqual(drawn(0, 24), [false, false], 'behind the camera');
  // Point by point: wherever the moon throws any part of him into the picture, he is in the map.
  const d = LIGHT.uMoonDir.value, P = new T.Vector3(); let saved = 0, kept = 0; for (let x = -14; x <= 14; x += 0.7) for (let z = -14; z <= 14; z += 1.4) for (const y of [0, 3, 7]) {          // thrown cats fly high, and their shadows land metres from under them
    const [body, shade] = drawn(x, z, y); let falls = false; for (const h of [0.1, 0.6, 1.2, 1.7]) for (const side of [-0.35, 0.35]) { P.set(x + side - d.x / d.y * (y + h), 0, z - d.z / d.y * (y + h)).project(c); if (Math.abs(P.x) < 1 && Math.abs(P.y) < 1) falls = true; }
    if (body || falls) { assert.ok(shade, `his shadow is missing from ${x}, ${y}, ${z}`); if (!body) kept++; } else if (!shade) saved++; }
  assert.ok(kept > 20, `${kept} times only his shadow shows`); assert.ok(saved > 300, `${saved} times nothing of him does`);
});

test('the two shadow maps are never redrawn for the same picture, once both are there', async () => {
  const { Shadows, REACH_NEAR } = await import('../src/shadows.js'), scene = new T.Scene(), moon = new T.DirectionalLight(); moon.position.set(20, 34, 7); scene.add(moon, moon.target); const s = new Shadows({ shadowMap: {} }, scene, moon, { town: 64, figures: 64 }), look = new T.Vector3(), eye = new T.Vector3(0, 9, 9);
  for (const every of [1, 2]) {
    s.restore(); let towns = 0, both = 0, wait = 0, longest = 0; for (let i = 0; i < 600; i++) {
      moon.position.x -= 0.006; s.frame(1 / 60, look, eye, REACH_NEAR, i > 300 ? 'a trap went off' : '', i, every); const town = s.moon.shadow.needsUpdate, near = s.near.shadow.needsUpdate; if (i) { towns += town; both += town && near; } else assert.ok(town && near, 'the first picture has both');
      wait = near ? 0 : wait + 1; longest = Math.max(longest, wait); s.moon.shadow.needsUpdate = s.near.shadow.needsUpdate = false; }          // as three.js does when it has drawn them
    assert.ok(towns > 8, `the town's is still redrawn, ${towns} times`); assert.equal(both, 0); assert.ok(longest <= every, `the fighters' is at most ${longest} pictures old`);
  }
});

test('skipped pictures cannot stack two warm shadow updates or lose a pending town change', async () => {
  const { Shadows, REACH_NEAR } = await import('../src/shadows.js');
  const scene = new T.Scene(), moon = new T.DirectionalLight(), at = new T.Vector3();
  moon.position.set(20, 34, 7); scene.add(moon, moon.target);
  const s = new Shadows({ shadowMap: {} }, scene, moon, { town: 1024, figures: 1024 });
  const near = s.near.shadow, town = moon.shadow;
  const tick = sign => s.frame(1 / 60, at, at, REACH_NEAR, sign, 0, 1);
  tick('first');
  assert.ok(town.needsUpdate && near.needsUpdate);
  town.needsUpdate = near.needsUpdate = false;
  tick('first');
  for (let i = 0; i < 40; i++) tick('turned');
  assert.ok(near.needsUpdate && !town.needsUpdate);
  near.needsUpdate = false;
  for (let i = 0; i < 10; i++) tick('turned');
  assert.ok(town.needsUpdate && !near.needsUpdate);
  town.needsUpdate = false;
  tick('turned');
  assert.ok(near.needsUpdate && !town.needsUpdate);
});

test('resuming into a crowd only reuses a town map from the same WebGL context', async () => {
  const { Shadows, REACH_NEAR } = await import('../src/shadows.js');
  const { Stage } = await import('../src/batch.js');
  const scene = new T.Scene(), moon = new T.DirectionalLight(), at = new T.Vector3();
  moon.position.set(20, 34, 7); scene.add(moon, moon.target);
  const cast = Stage.of(scene), camera = new T.PerspectiveCamera(), actors = cast.paint('crowd', () => new T.MeshBasicMaterial());
  let count = 1000;
  cast.players.push({ draw: stage => { stage.shadows.moving.n = 300; actors.n = count; } });
  const properties = new WeakMap();
  const s = new Shadows({ shadowMap: {}, properties }, scene, moon, { town: 1024, figures: 1024 });
  const tick = () => {
    s.frame(1 / 60, at, at, REACH_NEAR, 'crowd', 0, 1);
    cast.ready(camera);
    return [moon.shadow.needsUpdate, s.near.shadow.needsUpdate];
  };
  assert.deepEqual(tick(), [true, true], 'first draw after losing the context');
  properties.set(moon.shadow.map, {});
  s.restore();
  assert.deepEqual(tick(), [false, true], 'reuse the warm-up map');
  s.near.shadow.needsUpdate = false;
  assert.deepEqual(tick(), [true, false], 'refresh it on the next picture');
  s.restore();
  count = 100;
  assert.deepEqual(tick(), [true, true], 'a quiet street can refresh both immediately');
});

test('only what shows is sent and drawn, in the order of its places, and nothing is sent twice', () => {
  const { view, fx, own, frame } = stage(), scene = view.scene, c = new T.PerspectiveCamera(), take = () => scene.onBeforeRender(null, scene, c, null), meshes = own().filter(o => o.geometry.userData.places); assert.equal(meshes.length, 3);
  take(); for (const { name, geometry: g } of meshes) { assert.equal(g.instanceCount, 1, `${name}: one that is over, so that the paint is ready`); assert.ok(g.attributes.a0.getW(0) < -1e6, name); }
  fx.keep('bella', true, 1, 2, 1, 0xffffff); for (const [i, e] of ['strike', 'bark', 'net', 'turn'].entries()) { const what = event(e, { third: true }); view.sprites.react(what); view.trails.react(what); fx.mark('ring', i, 0, 2, 0xffffff, 0.3 + i * 0.2, { wait: 0 }); }
  let least = 1; for (let k = 0; k < 90; k++) {
    fx.keep('bella', true, k / 50, 2, 1, 0xffffff); frame(1 / 60, sim()); take();          // her ring goes with her, also when nothing else comes or goes
    for (const { name, geometry: { userData: { places: p }, attributes: a, instanceCount } } of meshes) {
      const now = Math.fround(name.includes('marks') ? fx.time : name.includes('ribbons') ? view.trails.time : view.sprites.time), all = p.a0.count, from = []; for (let i = 0; i < all; i++) { const t = now - p.a0.getW(i), life = name.includes('ribbons') ? p.a1.getY(i) : p.a1.getW(i); if (t >= 0 && t < life) from.push(i); }
      assert.equal(instanceCount, Math.max(1, from.length), `${name}, picture ${k}`); least = Math.min(least, instanceCount / all); for (const q in p) from.forEach((i, at) => { for (let n = 0; n < 4; n++) if (a[q].getComponent(at, n) !== p[q].getComponent(i, n)) assert.fail(`${name}, picture ${k}: ${q} of place ${i}`); });
    }
  }
  assert.ok(least < 0.1, 'empty places cost nothing'); const sent = meshes.map(m => m.geometry.attributes.a0.data.version); take(); assert.deepEqual(meshes.map(m => m.geometry.attributes.a0.data.version), sent, 'a picture of the same moment sends nothing');
});
