// The Gate district: what it costs, how high it stands, and that nothing is in anybody's way. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };

const T = await import('three'), { World } = await import('../src/world.js'), { Foliage } = await import('../src/foliage.js'), { Kit, SKIN, seen, casts } = await import('../src/kit.js'), { Builder } = await import('../src/geom.js');
const { NODES, EDGES, HAUL_PATH, HOUSES, HOME, SPOT, AREAS, COURT_R, LAMPS } = await import('../src/config.js'), { nightView } = await import('../src/frame.js'), { SWISS } = await import('../src/items.js'), { View } = await import('../src/view.js');

function district() { const scene = new T.Scene(), world = new World(scene), foliage = new Foliage({ scene, world, tier: { name: 'phone' }, step: {} }); scene.updateMatrixWorld(true); return { scene, world, foliage }; }
const D = district(), OURS = /^(town|foliage|banner|lantern)/, meshes = []; D.scene.traverse(o => { if ((o.isMesh || o.isPoints) && OURS.test(o.name)) meshes.push(o); });
const tris = o => (o.geometry.index || o.geometry.attributes.position).count / 3 * (o.geometry.instanceCount ?? o.count ?? 1);
// The town is several meshes on one set of corners: `parts`, of which every picture takes what it needs, and `above`, the lighter town for the map.
const STILL = D.world.town.still, STANDING = [...STILL.parts, D.foliage.mesh];
// Every corner that is really drawn, of everything that stands still.
function* corners() { for (const o of STANDING) { const { position: p, look: l } = o.geometry.attributes, seen = new Uint8Array(p.count); for (const i of o.geometry.index.array) if (!seen[i]) { seen[i] = 1; yield { x: p.getX(i), y: p.getY(i), z: p.getZ(i), skin: l.array[i * 4] }; } } }

// Everywhere the game looks from: Bella anywhere, near and wide, with the view turned; the title; the map; and close by.
const eye = (w, h, fov, pos, look, name) => { const c = new T.PerspectiveCamera(fov, w / h, 1, 420); c.position.set(...pos); c.lookAt(...look); c.updateMatrixWorld(); c.name = name; return c; }, VIEWS = [];
for (const [w, h] of [[390, 844], [844, 390], [1280, 720]]) {
  for (const [x, z] of [[0, 9], [0, 0], [0, -6], [0, -13], [-12.8, 1.5], [-12.8, -12], [13, 0], [6.4, 15], [-8, 15], [0, 17]]) for (const [wide, yaw] of [[0, 0], [1, 0], [0, -0.5]]) { const n = nightView({ w, h, x, z, yaw, wide }); VIEWS.push(eye(w, h, 40, n.pos, n.look, `night ${w}x${h} at ${x},${z}${wide ? ' wide' : ''}${yaw ? ' turned' : ''}`)); }
  VIEWS.push(eye(w, h, 40, [0, 7.5, w < h ? 28 : 19], [0, 3.8, -14], `title ${w}x${h}`), eye(w, h, 14, [1, 160, 2.8], [1, 0, 1.2], `map ${w}x${h}`), eye(w, h, 40, [0, 5.2, -5], [0, 1.1, -25], `through the gate ${w}x${h}`), eye(w, h, 34, [2, 2.1, 4], [0, 1.15, 9], `front ${w}x${h}`));
}
// What one picture draws of all this: [mesh, triangles].
function picture(cam, d = D, list = meshes) { d.scene.onBeforeRender(null, d.scene, cam, null); return list.filter(o => !/shadow/.test(o.name) && o.visible && o.layers.test(cam.layers)).map(o => { o.onBeforeRender(null, d.scene, cam); const { start, count } = o.geometry.drawRange, all = tris(o) * 3; return [o, Math.max(0, Math.min(all, start + count) - start) / 3]; }); }
const sum = l => l.reduce((n, [, t]) => n + t, 0);

test('no picture on a phone draws more than 90,000 triangles or 9 draw calls of the district, and most draw far less', () => {
  const dark = meshes.filter(o => /shadow/.test(o.name)), costs = VIEWS.map(c => { const l = picture(c), n = sum(l); assert.ok((/1280/.test(c.name) || n <= 90000) && l.length + dark.length <= 9, `${c.name}: ${n} triangles, ${l.length} draws and ${dark.length} for shadows`); return [c.name, n]; }), mean = k => { const l = costs.filter(([n]) => k.test(n)); return l.reduce((n, c) => n + c[1], 0) / l.length; };
  assert.ok(mean(/^night 390x844/) < 45000, `${mean(/^night 390x844/)} on an upright phone, on average`); assert.ok(mean(/^map/) < 50000, `${mean(/^map/)} on the map`);
  const whole = STANDING.reduce((n, o) => n + tris(o), 0); assert.ok(whole > 60000 && whole <= 105000, `${whole} triangles in all`); assert.ok(dark.reduce((n, o) => n + tris(o), 0) <= 25000, 'small things throw no shadow, nor does a side that faces the moon');
});
test('the map draws a lighter town, unless a house is see-through', () => {
  const map = VIEWS.find(c => c.name === 'map 390x844'), names = () => picture(map).map(([o]) => o.name).filter(n => /^town/.test(n)); assert.deepEqual(names(), ['town, from above']); assert.ok(tris(STILL.above) < STILL.parts.reduce((n, o) => n + tris(o), 0) * 0.5);
  STILL.show(0, false); assert.ok(names().includes('town') && !names().includes('town, from above'), 'the house that is drawn on its own would be there twice'); STILL.show(0, true); assert.deepEqual(names(), ['town, from above']);
  // Nothing big is missing: from straight above, the lighter town covers nearly all the ground the whole one does.
  const size = 128, cover = list => { const seen = new Uint8Array(size * size); for (const o of list) { const p = o.geometry.attributes.position, ix = o.geometry.index.array; for (let q = 0; q < ix.length; q += 3) { const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap(k => [(p.getX(ix[q + k]) + 20) * size / 40, (p.getZ(ix[q + k]) + 21) * size / 40]), y = Math.max(p.getY(ix[q]), p.getY(ix[q + 1]), p.getY(ix[q + 2])), area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (y < 0.3 || Math.abs(area) < 1e-9) continue;
    for (let v = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5)); v < size && v + 0.5 <= Math.max(az, bz, cz); v++) for (let u = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); u < size && u + 0.5 <= Math.max(ax, bx, cx); u++) { const X = u + 0.5, Z = v + 0.5, a = ((bx - ax) * (Z - az) - (X - ax) * (bz - az)) / area, b = ((X - ax) * (cz - az) - (cx - ax) * (Z - az)) / area; if (a >= 0 && b >= 0 && a + b <= 1) seen[v * size + u] = 1; } } } return seen; };
  const all = cover(STILL.parts), light = cover([STILL.above]); let have = 0, lost = 0; all.forEach((v, i) => { if (v) { have++; if (!light[i]) lost++; } }); assert.ok(have > 3000 && lost < have * 0.01, `${lost} of ${have} spots are bare on the map`);
});
test('what trim() leaves out nobody could see from inside the town, and no shadow would miss', () => {
  const moon = Array.from({ length: 21 }, (_, i) => { const f = i / 20; return new T.Vector3(20 - 38 * f, 34, 7 + 3 * Math.sin(f * Math.PI)).normalize(); }); let lit = 0;
  for (let i = 0; i < 4000; i++) { const y = 1 - (i + 0.5) / 2000, r = Math.sqrt(1 - y * y), a = i * 2.39996, n = [Math.cos(a) * r, y, Math.sin(a) * r]; if (y > -0.9) assert.ok(seen(...n, 1, 5), 'inside the walls every side is there, whichever way a camera looks'); if (!casts(...n)) { lit++; assert.ok(moon.every(m => m.x * n[0] + m.y * n[1] + m.z * n[2] > 0), `${n} throws a shadow`); } }
  assert.ok(lit > 800 && !seen(0, -1, 0, 0.5, 5) && !seen(0, 0, -1, 2, -20) && seen(0, 0, -1, 2, 21));
});
test('what is left out of a picture for being out of sight really is out of sight', () => {
  const F = new T.Frustum();
  for (const cam of VIEWS) {
    if (/^map/.test(cam.name)) continue; const drawn = new Map(picture(cam, D, STANDING)); F.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const m = F.planes.map(f => [f.normal.x, f.normal.y, f.normal.z, f.constant]);
    for (const o of STANDING) {
      const g = o.geometry, ix = g.index.array, P = g.attributes.position.array, { start, count } = drawn.has(o) ? g.drawRange : { start: 0, count: 0 };
      // A triangle is out of sight if all of it lies on the wrong side of one of the six planes.
      let lost = 0; for (let q = 0; q < ix.length; q += 3) { if (q >= start && q < start + count) continue; const i = ix[q] * 3, j = ix[q + 1] * 3, k = ix[q + 2] * 3; if (i === j) continue; let out = false; for (const [X, Y, Z, W] of m) if (P[i] * X + P[i + 1] * Y + P[i + 2] * Z + W < 0 && P[j] * X + P[j + 1] * Y + P[j + 2] * Z + W < 0 && P[k] * X + P[k + 1] * Y + P[k + 2] * Z + W < 0) { out = true; break; } if (!out) lost++; }
      assert.equal(lost, 0, `${cam.name}: ${o.name} loses ${lost} triangles`);
    }
  }
});
test('the phone keeps every front face and swaying leaf, in order, as the eye moves and houses fade', () => {
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), toward = new T.Vector3();
  let tested = 0, skipped = 0;
  function check(camera, mesh) {
    const g = mesh.geometry, ix = g.index, all = ix.array, { position, look } = g.attributes;
    mesh.onBeforeRender(null, D.scene, camera, g, mesh.material);
    const front = ix.array, at = g.drawRange.start, end = at + g.drawRange.count;
    mesh.onAfterRender();
    assert.equal(ix.array, all);
    const { start, count } = g.drawRange;
    let q = at;
    for (let i = start; i < start + count; i += 3) {
      const x = all[i], y = all[i + 1], z = all[i + 2];
      if (x === 0 && y === 0 && z === 0) continue; // hidden house
      tested++;
      if (q < end && front[q] === x && front[q + 1] === y && front[q + 2] === z) { q += 3; continue; }
      a.fromBufferAttribute(position, x);
      const normal = b.fromBufferAttribute(position, y).sub(a).cross(c.fromBufferAttribute(position, z).sub(a));
      assert.ok(normal.dot(toward.subVectors(camera.position, a)) < 0, camera.name);
      assert.ok(look.array[4 * x] !== SKIN.leaf && look.array[4 * y] !== SKIN.leaf && look.array[4 * z] !== SKIN.leaf);
      skipped++;
    }
    assert.equal(q, end);
  }
  for (const camera of VIEWS.filter(v => !/map|1280/.test(v.name))) {
    STILL.look(camera);
    for (const m of STILL.parts) if (m.layers.test(camera.layers)) check(camera, m);
  }
  assert.ok(skipped > tested * .25, `${skipped} of ${tested}`);
  const camera = VIEWS.find(v => v.name.includes('844x390')).clone();
  const m = STILL.mesh;
  check(camera, m);
  const version = m.geometry.index.version;
  camera.position.x += 1.2; camera.updateMatrixWorld(); check(camera, m);
  assert.equal(m.geometry.index.version, version, 'reuse the list inside the camera margin');
  try {
    STILL.show(0, false);
    for (const mesh of STILL.parts) check(camera, mesh);
  } finally { STILL.show(0, true); }
  for (const mesh of STILL.parts) {
    check(camera, mesh);
    const { index } = mesh.geometry, source = index.array;
    mesh.onBeforeRender(null, D.scene, new T.OrthographicCamera(), mesh.geometry, mesh.material);
    assert.equal(index.array, source, 'full winding for the overhead bake');
    mesh.onAfterRender();
  }
});

test('as the moon moves the town keeps every back face that can write to the shadow map', () => {
  const mesh = STILL.cast, g = mesh.geometry, all = g.index.array, p = g.attributes.position;
  const light = new T.OrthographicCamera(), depth = new T.MeshDepthMaterial({ side: T.BackSide });
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let f = 0; f <= 20; f++) {
    const t = f / 20;
    light.position.set(20 - 38 * t, 34, 7 + 3 * Math.sin(t * Math.PI));
    light.lookAt(0, 0, 0);
    mesh.onBeforeShadow(null, mesh, null, light, g, depth);
    const ix = g.index.array, n = g.drawRange.count;
    mesh.onAfterShadow();
    assert.equal(g.index.array, all);
    assert.ok(n < all.length * .75);
    let q = 0;
    for (let i = 0; i < all.length; i += 3) {
      if (q < n && ix[q] === all[i] && ix[q + 1] === all[i + 1] && ix[q + 2] === all[i + 2]) { q += 3; continue; }
      a.fromBufferAttribute(p, all[i]);
      const normal = b.fromBufferAttribute(p, all[i + 1]).sub(a).cross(c.fromBufferAttribute(p, all[i + 2]).sub(a));
      assert.ok(normal.dot(light.position) > 0, `triangle ${i / 3}, hour ${t}`);
    }
    assert.equal(q, n);
  }
  depth.side = T.DoubleSide;
  mesh.onBeforeShadow(null, mesh, null, light, g, depth);
  assert.equal(g.index.array, all);
});

test('nothing stands higher than the camera expects', () => {
  // view.js keeps the camera clear of these: the clock tower, the Gate, and each house with its eaves. Anything else stays under 4.6 m. It does not know the
  // clock house on top of the Gate, the third one here; the next test shows that no camera comes near it.
  const tall = [[12.5, 19.5, 13.6, 12.5, 19.5], [-7.5, 7.5, 9.4, -21, -14.8], [-2.3, 2.3, 12.7, -19.8, -16.8], ...HOUSES.map(([x0, x1, z0, z1]) => [x0 - 0.9, x1 + 0.9, 6.1, z0 - 0.9, z1 + 0.9])], high = [];
  for (const c of corners()) { if (c.y <= 4.6 || Math.abs(c.x) > 19 || c.z < -22) continue; if (!tall.some(([x0, x1, top, z0, z1]) => c.x >= x0 && c.x <= x1 && c.z >= z0 && c.z <= z1 && c.y <= top)) high.push([c.x, c.y, c.z].map(v => +v.toFixed(2)).join(' ')); }
  assert.equal(high.length, 0, `${high.length} corners too high, such as ${high.slice(0, 5).join(' | ')}`);
});
test('nothing is cut off for being too near the camera', () => {
  const all = [...corners()], at = new T.Vector3(); let close = 0;
  for (const cam of VIEWS) { const near = View.prototype.nearLimit.call({ camera: cam }), ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect; for (const c of all) { at.set(c.x, c.y, c.z).applyMatrix4(cam.matrixWorldInverse); const d = -at.z; if (d <= 0 || Math.abs(at.x) > d * tx || Math.abs(at.y) > d * ty) continue; close++; assert.ok(d >= near, `${cam.name}: ${[c.x, c.y, c.z].map(v => v.toFixed(2))} is ${d.toFixed(2)} m away, and the picture starts at ${near.toFixed(2)}`); } } assert.ok(close > 100000);
});
test('nothing stands at knee to head height on any way the cats take', () => {
  const ways = [...EDGES.map(([a, b]) => [NODES[a], NODES[b]]), ...HAUL_PATH.slice(2).map((p, i) => [HAUL_PATH[i + 1], p])], far = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * k, z - az - dz * k); }, bad = [];
  for (const c of corners()) if (c.y > 0.45 && c.y < 1.7 && c.z > -21 && Math.hypot(c.x - HOME[0], c.z - HOME[1]) > 2.2 && ways.some(([a, b]) => far(c.x, c.z, a, b) < 1)) bad.push([c.x, c.y, c.z].map(v => +v.toFixed(2)).join(' '));
  assert.equal(bad.length, 0, `${bad.length} corners in the way, such as ${bad.slice(0, 8).join(' | ')}`);
});
test('garlands hang over the lanes, out of reach and out of the way of the view up to the Gate, and cost no draw of their own', () => {
  const m = D.world.town.banners, { position: p, look: l } = m.geometry.attributes, kinds = { 40: 0, 90: 0, 255: 0 }; assert.equal(l.count, p.count);
  for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], k = l.array[i * 4]; kinds[k]++; if (k === 40) continue; assert.ok(y > 2.2 && y < 4.6, `${y.toFixed(2)} m up`); assert.ok(!(Math.abs(x) < 3.3 && z < 17), `one hangs across Main Street at ${x.toFixed(1)}, ${z.toFixed(1)}`); }
  assert.deepEqual(Object.keys(kinds), ['40', '90', '255']); assert.ok(kinds[90] > 200 && kinds[255] > 200, 'pennants and bulbs'); assert.ok(tris(m) < 1800, `${tris(m)} triangles`);
});
test('no shop sign hangs so low over ground she can walk on that it touches the crown of Bella, who is 2.23 m tall with it', () => {
  const walk = (x, z) => Math.hypot(x, z) < COURT_R - 0.1 || AREAS.some(a => x > a.x0 + 0.1 && x < a.x1 - 0.1 && z > a.z0 + 0.1 && z < a.z1 - 0.1), beside = (x, z) => HOUSES.some(([x0, x1, z0, z1]) => z > z0 && z < z1 && (x > x0 - 1.3 && x < x0 || x > x1 && x < x1 + 1.3)), low = []; let over = 0;
  for (const c of corners()) { if (c.y < 1.75 || c.y > 3.4 || !walk(c.x, c.z) || !beside(c.x, c.z) || LAMPS.some(([x, z]) => Math.hypot(c.x - x, c.z - z) < 0.75)) continue; over++; if (c.y < 2.3) low.push([c.x, c.y, c.z].map(v => +v.toFixed(2)).join(' ')); }
  assert.ok(over > 100, `${over} corners`); assert.equal(low.length, 0, `${low.length} corners, such as ${low.slice(0, 6).join(' | ')}`);
});
test('every house that shows a side to the street has a shop window in it, and each knows how big it is', () => {
  const found = new Map(); for (const [i, f] of D.world.town.fade.entries()) {
    const m = f.ghost.geometry, { position: p, color: c, look: l } = m.attributes, panes = new Map(); for (const a of m.index.array) if (l.array[a * 4] === 255 && c.getX(a) > 5.5) { const k = c.getZ(a); if (!panes.has(k)) panes.set(k, new T.Box3()); panes.get(k).expandByPoint(new T.Vector3().fromBufferAttribute(p, a)); }
    found.set(i, panes.size); for (const [k, box] of panes) { const size = box.getSize(new T.Vector3()), pack = Math.floor(k), w = pack % 64 * 0.05, h = Math.floor(pack / 64) * 0.05; assert.ok(Math.abs(Math.max(size.x, size.z) - w) < 0.04 && Math.abs(size.y - h) < 0.04, `house ${i}: ${w} by ${h}, really ${size.toArray().map(v => v.toFixed(2))}`); }
  }
  for (const i of [0, 1, 2, 3, 4, 5, 6]) assert.ok(found.get(i) >= 1, `house ${i} has none`);
});
test('the road past the Gate is framed, dark and free: only the eyes of whoever comes up it shine', () => {
  let near = 0, lit = 0, light = 0; for (const o of STILL.parts) { if (/shadow/.test(o.name)) continue; const { position: p, look: l, color: c } = o.geometry.attributes; for (const i of new Set(o.geometry.index.array)) { const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i); if (z > -21 || z < -64 || x > 11) continue; near++; if (l.array[i * 4] === 255) lit++; if (Math.max(c.getX(i), c.getY(i), c.getZ(i)) > 0.2 && l.array[i * 4] !== SKIN.wild) light++; assert.ok(!(x < 2.6 && y > 0.45 && z > -31), `something stands in the road at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`); } }
  assert.ok(near > 1500, `${near} corners`); assert.equal(lit, 0, 'no lamp out there'); assert.ok(light < near * 0.05, `${light} of ${near} are light`);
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
test('paint on anything turned stays as bright as it was asked to be, even where the shape is flat', () => {
  // The gold ring on the old wheel stand was flat, its two ends at one height. Its brightness was a height divided by nothing, and it shone like a lamp.
  for (const prof of [[[1.42, 0.235], [1.2, 0.235]], [[0.86, 0.41], [0.86, 0.455], [0.74, 0.455], [0.72, 0.415]], [[0.5, 0.3], [0, 0.1]]]) for (const flat of [false, true]) { const b = new Builder(); new Kit(b).of('gold', 0xffffff).turn(0, 0, 0, prof, 8, { low: 0.8, high: 1.1, flat }); const l = b.main.col; assert.ok(l.length > 40 && Math.min(...l) >= 0.8 - 1e-6 && Math.max(...l) <= 1.1 + 1e-6, `from ${Math.min(...l)} to ${Math.max(...l)}`); }
  for (const o of STANDING) { const { color: c, look: l } = o.geometry.attributes; let hot = 0; for (const i of o.geometry.index.array) if (l.array[i * 4] !== 255 && l.array[i * 4] !== SKIN.roof && Math.max(c.getX(i), c.getY(i), c.getZ(i)) > 2) hot++; assert.equal(hot, 0, `${o.name}: only lamps and windows shine by themselves`); }
});
test('the town clock says VII at nightfall and XII at dawn, and its minute hand ticks on the beat', () => {
  const { world } = district(), clock = world.lanterns.clock, TURN = Math.PI * 2, hour = () => (clock.at / TURN % 12 + 12) % 12, near = (a, b, by) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`); let n = 0;
  const play = (beats, f) => { for (let i = 0; i < beats; i++) { world.setMoon(f(i)); for (let k = 0; k < 30; k++) clock.tick(1 / 60, n / 60, k / 30); n++; } };
  play(4, () => 0); near(hour(), 7, 0.01); let was = clock.at; play(1, () => 1 / 300); play(1, () => 1 / 300); near((clock.at - was) / TURN * 60, 1, 0.05); play(299, i => (i + 1) / 300); play(2, () => 1); near((hour() + 6) % 12, 6, 0.01);
  was = clock.ring; play(8, () => 1); assert.ok(was > 0.3 && clock.ring < was * 0.5, 'the bell rings at XII, and dies away');
});
test('a trap costs at most 3,200 triangles, the carving on a cannon throws no shadow, and no two holes in the Swiss meet', () => {
  const kinds = [['net', 'street'], ['wall', 'street'], ['wall', 'yard'], ['swiss', 'yard'], ['gouda', 'gunEast']].map(([type, spot]) => { const it = D.world.setItem(spot, SPOT[spot], { type, age: 0, chalk: false, spent: false }), { shape, dark } = it.kind; D.world.setItem(spot, SPOT[spot], null); assert.ok(shape.corners / 3 <= 3200, `${type}: ${shape.corners / 3}`); return dark && dark.corners / shape.corners; });
  assert.ok(kinds[4] < 0.75 && kinds[1] === 1); const lip = r => r + Math.min(0.06, r * 0.3), rim = 1.6 * Math.cos(Math.PI / 26); SWISS.forEach(([x, z, r], i) => { assert.ok(Math.hypot(x, z) + lip(r) < rim, `hole ${i} breaks the rim`); for (const [X, Z, q] of SWISS.slice(i + 1)) assert.ok(Math.hypot(x - X, z - Z) > lip(r) + lip(q), `hole ${i} meets another`); });
});
test('a desktop gets a richer town with the same draws, and never the lighter one', () => {
  Kit.rich = true; try { const d = district(), list = []; d.scene.traverse(o => { if ((o.isMesh || o.isPoints) && OURS.test(o.name)) list.push(o); }); const whole = d.world.town.still.parts.reduce((n, o) => n + tris(o), 0), phone = STILL.parts.reduce((n, o) => n + tris(o), 0); assert.ok(whole > phone * 1.12 && whole < 150000, `${whole} against ${phone}`); assert.equal(d.world.town.still.above, undefined); for (const c of VIEWS.filter(c => /1280/.test(c.name))) assert.ok(picture(c, d, list).length <= 7, c.name); } finally { Kit.rich = false; }
});
test('a sign can only say what there are letters for', () => { assert.throws(() => new Kit(new Builder()).text('ZOO', 0, 0, 0, 1), /no such letter/); });
