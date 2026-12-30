// The Gate district: what it costs, how high it stands, and that nothing is in anybody's way. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };

const T = await import('three'), { World } = await import('../src/world.js'), { Foliage } = await import('../src/foliage.js'), { Kit, SKIN, seen, casts } = await import('../src/kit.js'), { Builder } = await import('../src/geom.js');
const { NODES, EDGES, HAUL_PATH, HOUSES, HOME } = await import('../src/config.js');

function district() { const scene = new T.Scene(), world = new World(scene), foliage = new Foliage({ scene, world, tier: { name: 'phone' }, step: {} }); scene.updateMatrixWorld(true); return { scene, world, foliage }; }
const D = district(), OURS = /^(town|foliage|banner|lantern)/, meshes = []; D.scene.traverse(o => { if ((o.isMesh || o.isPoints) && OURS.test(o.name)) meshes.push(o); });
const tris = o => (o.geometry.index || o.geometry.attributes.position).count / 3 * (o.geometry.instanceCount ?? o.count ?? 1);
// Every corner that is really drawn, of everything that stands still.
function* corners() { for (const o of [D.world.town.still.mesh, D.foliage.mesh]) { const { position: p, look: l } = o.geometry.attributes, seen = new Uint8Array(p.count); for (const i of o.geometry.index.array) if (!seen[i]) { seen[i] = 1; yield { x: p.getX(i), y: p.getY(i), z: p.getZ(i), skin: l.array[i * 4] }; } } }

test('the whole district costs at most 90,000 triangles and 9 draw calls, shadows and all', () => {
  const drawn = meshes.filter(o => !/shadow/.test(o.name) && o.visible), dark = meshes.filter(o => /shadow/.test(o.name)), sum = drawn.reduce((n, o) => n + tris(o), 0); assert.ok(sum <= 90000 && sum > 40000, `${sum} triangles`);
  assert.ok(drawn.length + dark.length <= 9, `${drawn.length} in the picture and ${dark.length} for shadows`); assert.ok(dark.reduce((n, o) => n + tris(o), 0) <= 25000, 'small things throw no shadow, nor does a side that faces the moon');
});
test('what trim() leaves out no camera could see, and no shadow would miss', () => {
  // Where every camera of the game looks from: ahead, turned with the cellar street or swaying on the title screen, 40 degrees to either side of that, from low over the road to straight down.
  const from = []; for (let turn = -65; turn <= 50; turn += 5) for (let up = 8; up <= 66; up += 6) { const a = turn * Math.PI / 180, b = up * Math.PI / 180; from.push([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]); }
  const moon = Array.from({ length: 21 }, (_, i) => { const f = i / 20; return new T.Vector3(20 - 38 * f, 34, 7 + 3 * Math.sin(f * Math.PI)).normalize(); }); let hidden = 0, bright = 0;
  for (let i = 0; i < 4000; i++) { const y = 1 - (i + 0.5) / 2000, r = Math.sqrt(1 - y * y), a = i * 2.39996, n = [Math.cos(a) * r, y, Math.sin(a) * r]; if (!seen(...n, 3)) { hidden++; assert.ok(from.every(d => d[0] * n[0] + d[1] * n[1] + d[2] * n[2] < 0), `${n} can be seen`); } if (!casts(...n)) { bright++; assert.ok(moon.every(m => m.x * n[0] + m.y * n[1] + m.z * n[2] > 0), `${n} throws a shadow`); } }
  assert.ok(hidden > 100 && bright > 800);
});
test('nothing stands higher than the camera expects', () => {
  // view.js keeps the camera clear of these: the clock tower, the Gate, and each house with its eaves. Anything else stays under 4.6 m.
  const tall = [[12.5, 19.5, 13.6, 12.5, 19.5], [-7.5, 7.5, 9.4, -21, -14.8], ...HOUSES.map(([x0, x1, z0, z1]) => [x0 - 0.9, x1 + 0.9, 6.1, z0 - 0.9, z1 + 0.9])], high = [];
  for (const c of corners()) { if (c.y <= 4.6 || Math.abs(c.x) > 19 || c.z < -22) continue; if (!tall.some(([x0, x1, top, z0, z1]) => c.x >= x0 && c.x <= x1 && c.z >= z0 && c.z <= z1 && c.y <= top)) high.push([c.x, c.y, c.z].map(v => +v.toFixed(2)).join(' ')); }
  assert.equal(high.length, 0, `${high.length} corners too high, such as ${high.slice(0, 5).join(' | ')}`);
});
test('nothing stands at knee to head height on any way the cats take', () => {
  const ways = [...EDGES.map(([a, b]) => [NODES[a], NODES[b]]), ...HAUL_PATH.slice(2).map((p, i) => [HAUL_PATH[i + 1], p])], far = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * k, z - az - dz * k); }, bad = [];
  for (const c of corners()) if (c.y > 0.45 && c.y < 1.7 && c.z > -21 && Math.hypot(c.x - HOME[0], c.z - HOME[1]) > 2.2 && ways.some(([a, b]) => far(c.x, c.z, a, b) < 1)) bad.push([c.x, c.y, c.z].map(v => +v.toFixed(2)).join(' '));
  assert.equal(bad.length, 0, `${bad.length} corners in the way, such as ${bad.slice(0, 8).join(' | ')}`);
});
test('every surface has a name the paint knows, and every corner is a real place', () => {
  const known = new Set([...Object.values(SKIN), 38, 255]), odd = new Set(); let n = 0; for (const c of corners()) { n++; if (!known.has(c.skin)) odd.add(c.skin); if (!(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z))) assert.fail('a corner that is nowhere'); } assert.ok(n > 30000); assert.deepEqual([...odd], []);
  assert.throws(() => new Kit(new Builder()).of('marshmallow'), /no such surface/);
});
test('it is the same town every time', () => {
  const again = district(), a = D.world.town.still.mesh.geometry.attributes, b = again.world.town.still.mesh.geometry.attributes; assert.deepEqual(a.position.array, b.position.array); assert.deepEqual(a.color.array, b.color.array); assert.deepEqual(D.foliage.mesh.geometry.attributes.position.array, again.foliage.mesh.geometry.attributes.position.array);
});
test('a block has its edges taken off, faces outward and is closed', () => {
  const b = new Builder(); new Kit(b).of('block', 0xffffff).block(0, 0, 0, 2, 1, 1, { c: 0.1 }); const { pos, nor, idx } = b.main; assert.equal(idx.length / 3, 44); let volume = 0; const edges = new Map(), at = i => [Math.round(pos[i * 3] * 1e4), Math.round(pos[i * 3 + 1] * 1e4), Math.round(pos[i * 3 + 2] * 1e4)].join();
  for (let i = 0; i < idx.length; i += 3) { const [p, q, r] = [0, 1, 2].map(k => new T.Vector3().fromArray(pos, idx[i + k] * 3)); volume += p.dot(q.clone().cross(r)) / 6; const out = new T.Vector3().crossVectors(q.clone().sub(p), r.clone().sub(p)); assert.ok(out.dot(new T.Vector3().fromArray(nor, idx[i] * 3)) > 0); for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) { const e = `${at(idx[i + x])}>${at(idx[i + y])}`; edges.set(e, (edges.get(e) || 0) + 1); } }
  assert.ok(volume > 1.8 && volume < 2); for (const [e, k] of edges) assert.equal(edges.get(e.split('>').reverse().join('>')), k, 'a gap');
});
test('leaves move, trunks and pots do not; and only the hearts of the bushes throw shadows', () => {
  const { mesh, still } = D.foliage, l = mesh.geometry.attributes.look.array; let still_ = 0, moving = 0; for (let i = 0; i < l.length; i += 4) l[i] === SKIN.leaf && l[i + 2] > 20 ? moving++ : still_++; assert.ok(moving > 5000 && still_ > 20); assert.ok(tris(still.cast) < tris(mesh) * 0.2);
});
