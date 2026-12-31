// The batching in src/batch.js: many things, few draw calls, and nothing lost on the way. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The page finds "three" through the import map in index.html. Node needs telling.
const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
// The cobbles and banners are painted on a canvas, which Node does not have. What is on it does not matter here.
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };

const T = await import('three'), { Builder, G, STUFF, withLook } = await import('../src/geom.js'), { Stage, Fixed, PIECE, STILL_SHADE, MOVING_SHADE } = await import('../src/batch.js');
const { World } = await import('../src/world.js'), { SHADED_WHEELS } = await import('../src/props.js'), { Troupe, poseOf, LOOSE } = await import('../src/actors.js'), { createCharacter, ASSET_MANIFEST, FACTORIES, PIVOT } = await import('../src/characters.js'), { SPOTS, SPOT } = await import('../src/config.js'), { LIGHT } = await import('../src/light.js');

const near = (a, b, d = 1e-4, say = '') => assert.ok(Math.abs(a - b) <= d, `${say} ${a} is not ${b}`), plain = () => new T.MeshToonMaterial({ vertexColors: true });
const at = (x, y, z, turn = 0, k = 1) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(turn, turn / 2, 0)), new T.Vector3(k, k, k));
const CAST = Object.keys(FACTORIES).filter(n => !FACTORIES[n].still);
// A camera like the night's, standing over (x, z).
function eye(x = 0, z = 0) { const c = new T.PerspectiveCamera(40, 0.5, 1, 420); c.position.set(x, 17, z + 14); c.lookAt(x, 0, z); c.updateMatrixWorld(); return c; }
// What three.js does for every picture, up to the point where the graphics chip takes over. Returns what that is asked for: once for the shadow map, once for the picture.
function look(scene, cam) {
  scene.updateMatrixWorld(); scene.onBeforeRender(null, scene, cam, null); const seen = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), out = { calls: 0, tris: 0 };
  scene.traverseVisible(o => {
    if (!(o.isMesh || o.isPoints || o.isLine) || o.count === 0) return; const g = o.geometry, n = (g.index || g.attributes.position).count / 3 * (g.instanceCount ?? o.count ?? 1), add = () => { out.calls++; if (o.isMesh) out.tris += n; };
    if (o.castShadow) add(); if (o.layers.test(cam.layers) && (!o.frustumCulled || o.intersectsFrustum(seen))) add();
  }); return out;
}
// Read back the indexed corners as the vertex shader does. Only the short
// layout uses a piece header for colour.
function uploaded(m) {
  const skin = m.skin.value.image.data;
  if (!m.full) return skin;
  const result = new Float32Array(m.used * m.step * 4);
  for (let p = 0; p < m.used; p++) for (let c = 0; c < PIECE * 3; c++) {
    const o = skin[p * PIECE * 3 + c] * 4;
    assert.ok(o >= m.used * PIECE * 3 && o + 12 <= skin.length);
    const at = (p * m.step + 1) * 4 + 12 * c;
    for (let k = 0; k < 12; k++) result[at + k] = skin[o + k];
  }
  return result;
}

// Where the shader puts every corner of a Medley, worked out from the buffers it reads. Corners of triangles with no size are left out.
function corners(m, stage) {
  const { piece } = m.mesh.geometry.attributes, skin = uploaded(m), rig = stage.rig.value.image.data, out = [], n = m.mesh.geometry.instanceCount, w = m.full ? 12 : 4;
  for (let i = 0; i < n; i++) for (let c = 0; c < PIECE * 3; c++) {
    const from = piece.getX(i) * 4, o = from + 4 + c * w, tri = o - c % 3 * w, j = (piece.getY(i) + skin[o + 3]) * 16; if ([0, 1, 2].every(a => skin[tri + a] === skin[tri + w + a] && skin[tri + a] === skin[tri + 2 * w + a])) continue;
    const v = { p: [0, 1, 2].map(r => rig[j + r * 4] * skin[o] + rig[j + r * 4 + 1] * skin[o + 1] + rig[j + r * 4 + 2] * skin[o + 2] + rig[j + r * 4 + 3]), joint: j / 16, copy: piece.getY(i) };
    if (m.full) Object.assign(v, { tint: [...rig.slice(j + 12, j + 15)], shaded: rig[j + 15], normal: [...skin.slice(o + 4, o + 7)], color: [...skin.slice(o + 8, o + 11)], look: [skin[o + 7] % 256, Math.floor(skin[o + 7] / 256), skin[o + 11] % 256, Math.floor(skin[o + 11] / 256)] }); else v.color = [...skin.slice(from, from + 3)];
    out.push(v);
  } return out;
}
const copies = (m, stage) => new Set(corners(m, stage).map(c => c.copy)).size;
// The barest model the notes in characters.js allow: no index, no colours, no hull.
const bare = () => new T.BoxGeometry(0.4, 0.4, 0.4).toNonIndexed();

test('a shape built from parts keeps every triangle, with its fine detail last', () => {
  const b = new Builder().add(G.box, 0xff0000, 1, 2, 3, 2); b.fine = true; b.add(G.ball, 0x00ff00, 0, 5, 0); b.fine = false; b.add(G.cone, 0x0000ff, -4, 0, 0);
  const g = b.build(), all = [G.box, G.ball, G.cone].reduce((n, s) => n + s.index.count, 0), p = g.attributes.position; assert.equal(p.count, all); assert.equal(g.userData.shell, all - G.ball.index.count); assert.ok(!g.index);
  for (let i = 0; i < all; i++) assert.equal(p.getY(i) >= 3.99, i >= g.userData.shell, 'the plain shape comes first'); for (let i = 0; i < p.count; i++) near(Math.hypot(...[0, 1, 2].map(a => g.attributes.hull.getComponent(i, a))), 1, 1e-5);
  assert.ok(b.main.pos.length / 3 < b.main.idx.length, 'corners are shared until then'); assert.equal(new Builder().join(g, 0, 7, 0).main.pos[1], Math.fround(p.getY(0) + 7));
});

test('every corner knows what it is made of', () => {
  const b = new Builder().add(G.box, 0xff0000), at = i => [...b.build().attributes.look.array.slice(i * 4, i * 4 + 4)]; assert.deepEqual(at(0), [0, 0, 0, 255], 'plain, and open to the sky');
  b.of('brass').add(G.box, 0xffffff); b.lit = true; b.open = 0.5; b.of('glass').add(G.box, 0xffffff); const [, metal, smooth] = STUFF.brass; assert.deepEqual(at(36), [0, metal * 255, Math.round(smooth * 255), 255]); assert.deepEqual([at(72)[0], at(72)[3]], [255, 128]);
  assert.throws(() => b.of('cheddar')); const g = withLook(new T.BoxGeometry(), 'gem', 0); assert.equal(g.attributes.look.count, 24); assert.deepEqual([...g.attributes.look.array.slice(-4)], [38, 0, 230, 0]); assert.ok(g.attributes.look.normalized);
});

test('any mix of shapes goes out in one draw with every corner in its place', () => {
  const scene = new T.Scene(), stage = Stage.of(scene), m = stage.paint('test', plain), ball = new Builder().add(G.ball, 0xff0000).build(), box = new Builder().of('gold').add(G.box, 0x00ff00).build(), n = ball.attributes.position.count, first = stage.room(4);
  assert.equal(Stage.of(scene), stage); assert.equal(stage.paint('test', () => assert.fail('made twice')), m);
  const two = m.shape([{ geo: ball }, { geo: box, joint: 1, at: [0, 3, 0] }]), one = m.shape([{ geo: bare() }]); assert.equal(two.corners, n + 36); assert.equal(two.n, Math.ceil((n + 36) / PIECE / 3));
  for (const [i, x] of [1, 2, 3, 4].entries()) stage.move(first + i, at(x * 10, 0, 0, i, 1 + i / 10), new T.Color(x, 0, 0), i > 0); stage.players.push({ draw: () => { m.put(one, first + 3); m.put(two, first); } }); assert.equal(look(scene, eye()).calls, 1);
  const got = corners(m, stage), want = (geo, i, k, by = 0) => new T.Vector3().fromBufferAttribute(geo.attributes.position, i).add({ x: 0, y: by, z: 0 }).applyMatrix4(at(k * 10, 0, 0, k - 1, 1 + (k - 1) / 10)); assert.equal(got.length, 36 + n + 36);
  for (let i = 0; i < 36; i++) { const v = want(box, i, 2, 3), w = want(bare(), i, 4); for (const a of [0, 1, 2]) { near(got[36 + n + i].p[a], v.getComponent(a)); near(got[i].p[a], w.getComponent(a)); } }
  for (let i = 0; i < n; i++) { const v = want(ball, i, 1); for (const a of [0, 1, 2]) { near(got[36 + i].p[a], v.getComponent(a)); near(got[36 + i].normal[a], ball.attributes.normal.getComponent(i, a), 1e-6); } }
  assert.deepEqual([got[0].color, got[0].look, got[0].tint, got[0].shaded], [[1, 1, 1], [0, 0, 0, 255], [4, 0, 0], 1], 'what a bare model lacks is filled in'); assert.deepEqual([got[36].color, got[36].tint, got[36].shaded], [[1, 0, 0], [1, 0, 0], 0]); assert.deepEqual(got.at(-1).look, [...box.attributes.look.array.slice(0, 4)]);
});

test('outlines stand off along the hull in one colour, and shadows follow the plain shape', () => {
  const scene = new T.Scene(), stage = Stage.of(scene), b = new Builder().add(G.box, 0xff0000, 0, 0, 0, 2); b.fine = true; b.add(G.ball, 0xffffff, 9); const geo = b.build(), joint = stage.room(1), line = stage.lines.shape([{ geo, shell: true, width: 0.5, color: 0x00ff00 }]), dark = stage.shadows.still.shape([{ geo, shell: true }]);
  stage.move(joint, new T.Matrix4()); stage.players.push({ draw: s => { if (s.ink) s.lines.put(line, joint); s.shadows.still.put(dark, joint); } }); assert.equal(look(scene, eye()).calls, 2); const got = corners(stage.lines, stage); assert.equal(got.length, 36); assert.deepEqual(got[0].color, [0, 1, 0]);
  for (const c of got) near(Math.hypot(...c.p), Math.sqrt(3) + 0.5, 0.03); assert.equal(corners(stage.shadows.still, stage).length, 36); for (const c of corners(stage.shadows.still, stage)) near(Math.hypot(...c.p), Math.sqrt(3));
  const { mesh } = stage.shadows.still; assert.ok(mesh.castShadow && mesh.layers.mask === 1 << STILL_SHADE && stage.shadows.moving.mesh.layers.mask === 1 << MOVING_SHADE && stage.lines.mesh.layers.mask === 1); stage.ink = false; assert.equal(look(scene, eye()).calls, 1, 'outlines can be switched off');
});

test('more than there was room for is still all drawn, and a steady picture makes nothing new', () => {
  const scene = new T.Scene(), stage = Stage.of(scene), m = stage.paint('test', plain), box = new Builder().add(G.box, 0xffffff).build(), s = m.shape([{ geo: box }]), joint = stage.room(1), before = m.mesh.geometry; let n = 9; stage.move(joint, new T.Matrix4()); stage.players.push({ draw: () => { for (let i = 0; i < n; i++) m.put(s, joint); } });
  look(scene, eye()); assert.equal(m.mesh.geometry, before); n = 700; look(scene, eye()); assert.equal(corners(m, stage).length, 700 * 36); assert.notEqual(m.mesh.geometry, before, 'three.js remembers how many copies fit, so more room is a new geometry');
  // three.js clears the list of what changed after every upload. Ours must survive that, or each frame would have to make a new one.
  const g = m.mesh.geometry, a = g.attributes.piece, part = a.updateRanges[0], skin = m.skin.value, v = skin.version; n = 3; look(scene, eye()); a.clearUpdateRanges(); assert.deepEqual([m.mesh.geometry === g, a.updateRanges.length, a.updateRanges[0] === part, part.count, g.instanceCount], [true, 1, true, 6, 3]); assert.deepEqual([m.skin.value === skin, skin.version], [true, v]);
  n = 0; look(scene, eye()); assert.ok(!m.mesh.visible); assert.ok(m.mesh.geometry.attributes.normal && m.mesh.geometry.boundingSphere);
  // A shape that comes later joins the others without disturbing them.
  const old = uploaded(m), late = m.shape([{ geo: new Builder().add(G.ball, 0xff0000).build() }]); assert.ok(late.first >= s.first + s.n); look(scene, eye()); const now = uploaded(m); assert.deepEqual(now.slice(0, old.length), old);
});

test('on rotation the wide phone uses the distant body and shadow together, outside the close five metres', () => {
  const cats = new Troupe(new T.Scene(), 'grunt'), { stage, fill } = cats;
  const camera = new T.PerspectiveCamera(54, 1, .1, 90);
  stage.dot = 24 / 1024;
  stage.ink = false;
  function draw(aspect, depth) {
    camera.position.set(0, .6, depth);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    cats.begin(); cats.push({ x: 0, z: 0, yaw: 0 }, poseOf('idle', 0)); cats.end();
    stage.ready(camera);
    return [fill.n, stage.shadows.moving.n];
  }
  const near = draw(390 / 844, 7), far = draw(844 / 390, 7);
  assert.ok(near[0] > far[0] && near[1] > far[1]);
  assert.deepEqual(draw(844 / 390, 5), near);
  assert.deepEqual(draw(1, 7), near);
  stage.ink = true;
  assert.deepEqual(draw(844 / 390, 7), near);
});

test('indexed cast textures keep every joint, normal, colour and material byte at both distances', () => {
  const scene = new T.Scene(), stage = Stage.of(scene);
  stage.ink = false; stage.dot = 24 / 1024;
  for (const name of CAST) new Troupe(scene, name).prepareDistance?.();
  look(scene, eye());
  let raw = 0, packed = 0;
  for (const m of Object.values(stage.paints)) {
    const out = uploaded(m);
    assert.deepEqual(out, m.data.subarray(0, out.length), m.name);
    raw += m.data.byteLength;
    packed += m.skin.value.image.data.byteLength;
  }
  assert.ok(packed < raw / 3, `${packed} bytes of ${raw}`);
  assert.equal(stage.bytes(), stage.rig.value.image.data.byteLength + stage.medleys.reduce((n, m) => n + (m.skin.value?.image.data.byteLength || 0), 0));
});

test('any material that can draw an InstancedMesh can draw a Medley', () => {
  const read = 'attribute vec4 look;\nvarying vec4 vLook;\n', paint = m => { m.onBeforeCompile = s => { s.mine = true; s.vertexShader = read + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLook = look;'); }; m.customProgramCacheKey = () => 'mine'; return m; };
  for (const [Kind, lib] of [[T.MeshToonMaterial, 'toon'], [T.MeshStandardMaterial, 'standard']]) {
    const stage = Stage.of(new T.Scene()), m = stage.paint('test', () => paint(new Kind({ vertexColors: true })), { receive: true }), s = { vertexShader: T.ShaderLib[lib].vertexShader, fragmentShader: T.ShaderLib[lib].fragmentShader, uniforms: {} }; m.mesh.material.onBeforeCompile(s, null); const v = s.vertexShader;
    assert.ok(s.mine && v.includes('vLook = look;') && s.uniforms.rig === stage.rig && s.uniforms.skin === m.skin); assert.ok(/void main\(\) \{\s*takePiece\(\);/.test(v)); assert.equal((v.match(/takePiece\(\);/g) || []).length, 1); assert.ok(!/attribute vec4 look/.test(v), 'it comes from the texture instead'); assert.ok(v.includes('bShade < .5')); assert.notEqual(m.mesh.material.customProgramCacheKey(), 'mine');
  }
  // A paint may bring a whole shader of its own, and may fill in what a shape is made of from its colours.
  const own = new T.MeshStandardMaterial({ vertexColors: true }), told = []; own.onBeforeCompile = s => { s.vertexShader = 'attribute vec4 look; varying vec3 vLP; varying vec4 vLook;\n#include <common>\n#include <shadowmap_pars_vertex>\nvoid main() {\n  vLP = position; vLook = look;\n  #include <shadowmap_vertex>\n}'; }; own.userData.dress = geo => { told.push(geo); withLook(geo, 'brass'); };
  const stage = Stage.of(new T.Scene()), m = stage.paint('own', () => own), box = new Builder().add(G.box, 0xffffff).build(), joint = stage.room(1), shape = m.shape([{ geo: box }]); stage.move(joint, new T.Matrix4()); stage.players.push({ draw: () => m.put(shape, joint) }); look(stage.scene, eye()); assert.deepEqual(told, [box]); assert.deepEqual(corners(m, stage)[0].look, [0, 255, 184, 255]);
  const o = { vertexShader: '', fragmentShader: '', uniforms: {} }; own.onBeforeCompile(o, null); assert.ok(!o.vertexShader.includes('attribute vec4 look') && /varying vec4 vLook;[^]*void main\(\) \{\s*takePiece\(\);\s*vLP = position; vLook = look;/.test(o.vertexShader) && o.vertexShader.includes('bShade < .5'));
  const s = { vertexShader: T.ShaderLib.basic.vertexShader, fragmentShader: T.ShaderLib.basic.fragmentShader, uniforms: {} }; Stage.of(new T.Scene()).lines.mesh.material.onBeforeCompile(s, null); assert.ok(s.fragmentShader.startsWith('#define USE_COLOR'));
  // three.js shares a shader between materials that give it the same name. A paint without one of its own must not get another's, and one that changes its shader must be heard.
  const named = (f, key) => { const m = new T.MeshToonMaterial(); m.onBeforeCompile = f; if (key) m.customProgramCacheKey = key; return Stage.of(new T.Scene()).paint('named', () => m).mesh.material.customProgramCacheKey(); }, red = () => 'red', blue = () => 'blue'; assert.equal(named(red), named(red)); assert.notEqual(named(red), named(blue));
  let fur = 'long'; const cat = new T.MeshToonMaterial(); cat.customProgramCacheKey = () => fur; const { material } = Stage.of(new T.Scene()).paint('cat', () => cat).mesh, long = material.customProgramCacheKey(); fur = 'short'; assert.notEqual(material.customProgramCacheKey(), long);
});

test('every part of every character lands where its pose puts it', () => {
  for (const name of CAST) {
    const scene = new T.Scene(), who = new Troupe(scene, name), parts = createCharacter(name), pose = poseOf('run', 0.37), root = at(3, 0.2, -5, 0, 1.3); who.begin(); if (who.cap > 1) who.push({ x: 0, z: 0, yaw: 1 }, poseOf('idle', 0)); who.push({ x: 3, y: 0.2, z: -5, yaw: 0, scale: 1.3 }, poseOf('run', 0.37), 0xff8040); who.end(); look(scene, eye(3, -5));
    const all = corners(who.fill, who.stage), { step } = who, last = who.first + (who.n - 1) * step; let mine = all.filter(c => c.copy === last), i = 0; assert.equal(who.keys.length + (parts.hat ? 1 : 0), Object.keys(parts).length);
    for (const k of who.keys) {
      const m = root.clone().multiply(new T.Matrix4().compose(new T.Vector3(...PIVOT[k]), new T.Quaternion().setFromEuler(new T.Euler(...(pose[k] || [0, 0, 0]).slice(0, 3), 'YXZ')), new T.Vector3(1, 1, 1))), from = parts[k].attributes.position, real = [], held = [], loose = parts[k].userData.loose, chain = loose?.chains.find(c => c.kind === 'held');
      for (let j = 0; j < from.count; j += 3) { const t = [0, 1, 2].map(c => new T.Vector3().fromBufferAttribute(from, j + c)); if (!t[0].equals(t[1]) || !t[0].equals(t[2])) { real.push(...t); held.push(...[0, 1, 2].map(c => !!chain && loose.of[j + c] > 0)); } }
      // Capes, tails and ears start out where the pose puts them, because their springs are at rest. What is held is where the paw is, and turns by `gear` from there.
      const grip = chain && new T.Vector3(...chain.at[0]), in_ = grip?.clone().applyMatrix4(m), g = pose.gear, bearing = grip && root.clone().setPosition(in_).multiply(new T.Matrix4().compose(new T.Vector3(), new T.Quaternion().setFromEuler(new T.Euler(g[0], g[1] * chain.side, -g[2] * chain.side, 'YXZ')), new T.Vector3().setScalar(g[3] || 1)));
      for (let j = 0; j < real.length; j += 17) { const want = held[j] ? real[j].sub(grip).applyMatrix4(bearing) : real[j].applyMatrix4(m), got = mine[i + j]; for (const a of [0, 1, 2]) near(got.p[a], want.getComponent(a), 1e-3, `${name} ${k}`); near(got.tint[1], new T.Color(0xff8040).g); assert.equal(got.shaded, 1); } i += real.length;
    }
    assert.equal(i, mine.length, `${name}: nothing extra`); assert.equal(who.hats, parts.hat ? who.n : 0); assert.equal(who.stage.shadows.moving.n, who.n * who.shadow.n);
  }
});

// Somebody alone on a street, moved by at(seconds), with the game's clock. Returns where the end of his cape or tail was in every frame.
function run(name, frames, at, dt = 1 / 60, watch = 'cape') {
  const scene = new T.Scene(), who = new Troupe(scene, name), { first, chains } = who.loose[watch], tail = chains[0].at, tip = tail.at(-1), out = [];
  for (let i = 0; i < frames; i++) { const r = at(i * dt); LIGHT.uTime.value = i * dt; who.begin(); const p = poseOf(r.kind || 'idle', i * dt); who.push({ x: 0, z: 0, yaw: 0, ...r }, p); who.end(); const m = new T.Matrix4(), j = (who.first + first + tail.length - 3) * 16, d = who.stage.data; m.set(...d.slice(j, j + 12), 0, 0, 0, 1); out.push(tip.clone().applyMatrix4(m)); }
  return { out, who };
}

test('capes and tails trail behind a run, swing past when he stops, and settle', () => {
  for (const [name, part] of [['bella', 'cape'], ['bella', 'tail'], ['grunt', 'tail'], ['pom', 'cape'], ['indy', 'tail'], ['zoomie', 'cape']]) {
    const stop = 0.8, go = t => ({ x: 0, z: Math.min(t, stop) * 6, kind: 'idle' }), still = run(name, 150, () => ({}), 1 / 60, part).out, { out } = run(name, 150, go, 1 / 60, part), off = out.map((p, i) => p.z - go(i / 60).z - still[i].z);          // against the same one standing still, because his pose moves too
    const running = off[47], after = Math.max(...off.slice(49, 90)), end = off.at(-1); assert.ok(running < -0.06, `${name} ${part}: trails ${running.toFixed(3)} m`); assert.ok(after > running + 0.1, `${name} ${part}: comes forward again to ${after.toFixed(3)}`); assert.ok(Math.abs(end) < 0.06, `${name} ${part}: settles, ${end.toFixed(3)} m off`); assert.ok(off.every(v => Math.abs(v) < 1.6), 'never further than its own length');
  }
});

test('springs do the same at 30 frames a second as at 120, stand still when the game does, and never blow up', () => {
  const go = t => ({ x: Math.sin(t * 3) * 2, z: t * 5, yaw: t * 4, kind: 'march' }), end = [30, 60, 120].map(f => run('bella', Math.round(f * 1.5) + 1, go, 1 / f).out.at(-1)); assert.ok(end[0].distanceTo(end[2]) < 0.12, `30 and 120 are ${end[0].distanceTo(end[2]).toFixed(3)} m apart`); assert.ok(end[1].distanceTo(end[2]) < 0.06);
  const { who } = run('bella', 40, go), at = () => [...who.stage.data], was = at(); who.begin(); who.push({ ...go(39 / 60) }, poseOf('march', 39 / 60)); who.end(); const now = at(); assert.ok(was.every((v, i) => Math.abs(v - now[i]) < 1e-6), 'nothing moves while the clock stands still');
  for (const [name, part] of [['chonk', 'tail'], ['zoomie', 'cape'], ['bella', 'cape']]) { const { out } = run(name, 400, t => ({ x: Math.sin(t * 40) * 1.2, z: Math.cos(t * 31) * 1.2, y: Math.abs(Math.sin(t * 9)) * 2, yaw: t * 30, pitch: t * 11, kind: 'flail' }), 1 / 20, part); assert.ok(out.every(p => p.toArray().every(v => Number.isFinite(v) && Math.abs(v) < 8)), `${name} ${part} under the worst shaking`); }
  // Someone who appears far away starts at rest: his cape does not come flying after him.
  const { out } = run('grunt', 40, t => t < 0.3 ? { x: 0, z: 0 } : { x: 9, z: -14 }); const rest = run('grunt', 1, () => ({ x: 9, z: -14 })).out[0]; assert.ok(out[18].distanceTo(rest) < 0.35, `${out[18].distanceTo(rest).toFixed(2)} m off`);
});

test('every paw and every body is noted down for the shade on the ground', () => {
  const scene = new T.Scene(), who = new Troupe(scene, 'pom'); who.begin(); who.push({ x: 2, z: 3, yaw: 0, scale: 1.5 }, poseOf('idle', 0)); who.push({ x: 4, z: 3, y: 0.5, yaw: 0 }, poseOf('march', 0.2)); who.end(); assert.deepEqual([who.stood, who.walked], [2, 4]); assert.deepEqual([...who.prints.slice(0, 8)], [2, 0, 3, 1.5, 4, 0.5, 3, 1]);
  for (let i = 0; i < 2; i++) { near(who.feet[i * 3], 2, 0.35); assert.ok(who.feet[i * 3 + 1] < 0.12, 'a standing paw is on the ground'); } assert.ok(who.feet[7] > 0.4 && who.feet[10] > 0.4, 'a jumping one is not');
});

test('a loaded model takes the place of its stand-in', () => {
  for (const [name, { glb, still }] of Object.entries(FACTORIES)) {
    const cat = glb.startsWith('cat'), parts = ASSET_MANIFEST[glb] = { body: bare(), head: bare(), ...(cat ? { hat: bare() } : null) };
    try {
      assert.equal(createCharacter(name), parts); if (still) { new World(new T.Scene()); continue; }
      const scene = new T.Scene(), who = new Troupe(scene, name), { stage } = who; who.begin(); who.push({ x: 0, z: 0, yaw: 0 }, poseOf('run', 0.2)); who.end(); assert.equal(look(scene, eye()).calls, 3, name);
      assert.equal(corners(who.fill, stage).length, 36 * (cat ? 3 : 2)); assert.equal(corners(stage.lines, stage).length, 36 * (cat ? 3 : 2), `${name}: helmet`); assert.equal(corners(stage.shadows.moving, stage).length, 72);
    } finally { ASSET_MANIFEST[glb] = null; }
  }
});

test('whoever is out of the picture is not drawn, but still throws a shadow', () => {
  const scene = new T.Scene(), cats = new Troupe(scene, 'grunt'), { stage } = cats, count = (m, s) => m.n && [...Array(m.n).keys()].filter(i => m.at[i * 2] === s.first * m.step).length;
  const go = (l, z = 0) => { cats.begin(); for (const c of l) c ? cats.push(c, poseOf('run', 1)) : cats.split(); cats.end(); look(scene, eye(0, z)); return [count(cats.fill, cats.body), count(stage.lines, cats.line), count(stage.shadows.moving, cats.shadow), count(cats.fill, cats.hat), count(stage.lines, cats.hatLine)]; };
  const here = { x: 0, z: 0, yaw: 0 }, away = { x: 0, z: 60, yaw: 0 }, bald = { x: 1, z: 0, yaw: 0, bare: true };
  assert.deepEqual(go([away, here, bald, null, here]), [3, 2, 4, 2, 1]); assert.deepEqual(go([away]), [0, 0, 1, 0, 0]); assert.deepEqual(go([away], 60), [1, 1, 1, 1, 1], 'each picture is judged by its own camera'); assert.deepEqual(go([]), [0, 0, 0, 0, 0]);
  cats.begin(); for (let i = 0; i < cats.cap + 5; i++) cats.push(here, poseOf('run', 1)); for (let i = 0; i < 99; i++) cats.helmet(0, 0, 0, 0, 0, 0, 1); assert.deepEqual([cats.n, cats.hats], [cats.cap, cats.cap + LOOSE.grunt], 'a full troupe turns newcomers away');
  // Someone half in the picture must be drawn, so nobody may reach outside the ball they are judged by.
  for (const name of CAST) { const scene = new T.Scene(), one = new Troupe(scene, name); for (const kind of ['run', 'flail', 'up', 'reach', 'dizzy', 'wiggle']) for (let t = 0; t < 1; t += 0.21) {
    one.begin(); one.push({ x: 2, y: 1, z: 3, yaw: t * 6, pitch: t * 6, scale: 1.4, sq: 0.7, way: t * 5, lean: t, long: 1.3 }, poseOf(kind, t)); one.end(); look(scene, eye(2, 3)); const [x, y, z, r] = one.balls, [hx, hy, hz, hr] = one.hatBalls || [], step = one.keys.length;
    for (const m of [one.fill, one.stage.lines]) corners(m, one.stage).forEach((c, i) => { if (i % 5) return; const hat = c.copy >= one.first + step + 1; assert.ok(hat ? Math.hypot(c.p[0] - hx, c.p[1] - hy, c.p[2] - hz) <= hr : Math.hypot(c.p[0] - x, c.p[1] - y, c.p[2] - z) <= r, `${name} ${kind}`); });
  } }
});

test('a house can step out of the town and back, and its shadow stays', () => {
  const f = new Fixed(), a = f.add(new Builder().add(G.box, 0xff0000)), b = f.add(new Builder().add(G.ball, 0x00ff00, 5)), c = f.add(new Builder().add(G.box, 0x0000ff, 9), { casts: false }), scene = new T.Scene(); f.build(scene, 'town', plain());
  const ix = f.mesh.geometry.index, whole = [...ix.array], shadow = [...f.cast.geometry.index.array], { start, count } = f.ranges[b]; assert.equal(shadow.length, whole.length - f.ranges[c].count, 'what lies flat throws none');
  f.show(b, false); assert.deepEqual([...ix.array.slice(0, start)], whole.slice(0, start)); assert.ok(ix.array.slice(start, start + count).every(i => i === 0)); assert.deepEqual([...f.cast.geometry.index.array], shadow);
  const alone = f.piece(b); assert.deepEqual([...alone.index.array], whole.slice(start, start + count)); near(alone.boundingSphere.center.x, 5, 0.05); near(alone.boundingSphere.radius, 1, 0.05); assert.equal(alone.attributes.position, f.mesh.geometry.attributes.position, 'no second copy of its corners');
  f.show(b, true); assert.deepEqual([...ix.array], whole); assert.equal(f.ranges[a].start, 0); assert.ok(f.cast.layers.mask === 1 << STILL_SHADE && f.cast.castShadow && f.mesh.receiveShadow && !f.mesh.castShadow);
});

// The whole street as the night draws it, without a graphics chip.
function street() {
  const scene = new T.Scene(), W = new World(scene), heroes = ['bella', 'indy', 'pom'], R = Object.fromEntries([...heroes, 'grunt', 'zoomie', 'chonk'].map(n => [n, new Troupe(scene, n)]));
  const frame = (cats, cam) => {
    for (const n in R) R[n].begin(); for (const n of heroes) for (let i = 0; i < FACTORIES[n].cap; i++) R[n].push({ x: i, z: 9, yaw: 0 }, poseOf('run', i)); for (const [n, l] of Object.entries(cats)) for (const c of l) { R[n].push({ ...c, yaw: 0 }, poseOf('run', c.x)); R[n].helmet(c.x, 0.2, c.z + 1, 0, 0, 0, 1); }
    for (let i = 0; i < 60; i++) W.wheels.setMatrixAt(i, at(...W.storeSlot(i, new T.Vector3()).toArray())); W.wheels.count = 60; W.wheels.instanceMatrix.needsUpdate = true; for (const n in R) R[n].end(); return look(scene, cam);
  };
  return { scene, W, R, frame };
}
const pack = (n, x, z) => Array.from({ length: n }, (_, i) => ({ x: x + i % 6 - 2.5, z: z + Math.floor(i / 6) }));

test('a full street takes few draw calls, and more cats cost none', () => {
  const { W, frame } = street(), view = eye(0, 6); for (const [i, t] of ['net', 'wall', 'net', 'swiss', 'net', 'wall', 'net', 'net', 'gouda'].entries()) W.setItem(SPOTS[i].id, SPOTS[i], { type: t, age: i % 3 });
  const few = frame({ grunt: pack(1, 0, 5), zoomie: pack(1, 0, 4), chonk: pack(1, 0, 3) }, view), many = frame({ grunt: pack(LOOSE.grunt, 0, 5), zoomie: pack(LOOSE.zoomie, 0, 4), chonk: pack(3, 0, 3) }, view);
  assert.equal(many.calls, few.calls); assert.ok(many.calls <= 18, `${many.calls} draw calls`); assert.ok(many.tris > few.tris * 1.4);
});

test('traps are built once, change colour without building anything, and answer to whoever moves them', () => {
  const { scene, W, frame } = street(), view = eye(0, 9), def = SPOT.street, { paint, chalk } = W.traps, colour = hex => new T.Color(hex).toArray(), all = () => corners(paint, W.stage), of = (it, part) => { const l = all(), on = it.kind.joints.map(([p], i) => p === part ? it.joint + i : -1); return l.filter(c => on.includes(c.joint)); };
  const net = W.setItem('street', def, { type: 'net', age: 1 }), wall = W.setItem('cellarA', SPOT.cellarA, { type: 'wall', age: 2 }), gun = W.setItem('gunEast', SPOT.gunEast, { type: 'gouda', age: 0 }); frame({}, view); assert.ok(net.web && net.body && !net.turret && gun.turret && !wall.web); assert.equal(W.setItem('street', def, { type: 'net', age: 1 }), net, 'nothing changed');
  // What a corner looks like is its own colour times its tint: white cheese takes the colour of its age.
  const seen = (it, part, hex) => { const c = colour(hex); return of(it, part).some(v => v.color.every((x, a) => Math.abs(x * v.tint[a] - c[a]) < 1e-5)); }; assert.ok(seen(net, 'web', 0xf78f1c) && seen(net, 'body', 0x6a3824) && !seen(net, 'web', 0x5a8cff)); frame({}, eye(9, 0)); assert.ok(seen(wall, 'body', 0xd8600f) && seen(wall, 'body', 0xa84c0c) && seen(wall, 'body', 0x5a8cff), 'the oldest has blue mould'); assert.equal(corners(W.stage.shadows.still, W.stage).filter(c => c.copy === wall.joint).length, of(wall, 'body').length, 'and all of a wall throws a shadow, mould too');
  const top = it => Math.max(...of(it, 'body').map(c => c.p[1])), high = top(wall), used = paint.used, spent = W.setItem('cellarA', SPOT.cellarA, { type: 'wall', age: 2, spent: true }); frame({}, eye(9, 0)); assert.ok(spent !== wall && !wall.group.parent); near(top(spent), high * 0.22, 1e-3); assert.ok(seen(spent, 'body', 0x6f6788) && !seen(spent, 'body', 0xd8600f) && !seen(spent, 'body', 0x5a8cff));
  W.setItem('street', def, { type: 'net', age: 1, spent: true }); W.setItem('street', def, { type: 'net', age: 0 }); const now = W.setItem('street', def, { type: 'net', age: 1 }); assert.equal(paint.used, used, 'nothing to build in the middle of a night');
  gun.turret.rotation.y = Math.PI / 2; now.web.visible = false; frame({}, eye(6, 13)); assert.ok(Math.max(...of(gun, 'turret').map(c => c.p[0])) > SPOT.gunEast.x + 1.25, 'the barrel points east'); frame({}, view); assert.ok(of(now, 'web').every(c => c.p.every(v => v === 0)), 'a hidden part has no size'); assert.ok(of(now, 'body').some(c => c.p[1] > 0.8));
  assert.equal(W.setItem('street', def, null), null); assert.equal(W.setItem('nowhere', def, null), null); const sketch = W.setItem('street', def, { type: 'gouda', age: 0, chalk: true }); frame({}, view); assert.ok(sketch.group.parent === scene && sketch.turret && chalk.mesh.visible); assert.equal(paint.used, used); W.setItem('street', def, null); frame({}, view); assert.ok(!chalk.mesh.visible && !sketch.group.parent);
});

test('every shape there can be fits in 8 MiB as the game ships, and the old ink lines cost extra only when asked for', () => {
  const { W, frame } = street(), view = eye(0, 9), { stage } = W, { paint } = W.traps, MiB = 1048576, held = m => m.used * m.step * 16;
  stage.ink = false;                    // as view.js leaves it, unless the address says ?ink=1
  // Every kind in every place and colour: it is all kept in memory for good.
  for (const s of SPOTS) for (const type of ['net', 'wall', 'swiss', 'gouda']) for (const age of [0, 1, 2]) for (const spent of [false, true]) W.setItem(s.id, s, { type, age, spent }); frame({}, view); const plain = stage.bytes();
  assert.ok(plain < 8 * MiB, `${plain} bytes`); assert.ok(plain > held(paint)); assert.ok(['bella', 'indy', 'pom', 'cats'].reduce((n, k) => n + held(stage.paints[k]), held(stage.shadows.moving)) < 5 * MiB, 'the plan gives characters 5');
  stage.ink = true; frame({}, view); assert.ok(stage.bytes() > plain && stage.bytes() < 8.5 * MiB, `${stage.bytes()} bytes with ink`); const all = stage.bytes(); frame({}, view); assert.equal(stage.bytes(), all, 'and they are made once');
});

test('what other files reach for in the world is where it always was', () => {
  const { W, scene } = street(); for (const k of ['moon', 'glass', 'halos', 'far', 'stars', 'moonDisc', 'skyMat', 'court', 'great', 'wheels', 'wheelGeo', 'solid', 'flames', 'fade', 'textures', 'items', 'courtAngle']) assert.ok(W[k] !== undefined, k);
  for (const k of ['setNight', 'setMoon', 'runSeams', 'burn', 'turnCourt', 'storeSlot', 'setItem', 'fadeFor']) assert.equal(typeof W[k], 'function', k); assert.ok(W.fade.every(f => f.mats.length && f.mats.every(m => m.isMaterial))); assert.ok(W.wheelGeo.attributes.position && W.solid.isMaterial);
  const net = W.setItem('yard', SPOT.yard, { type: 'net', age: 1, spent: true }); assert.equal(W.items.yard, net); assert.equal(net.key, 'net1s'); W.burn(1 / 60, 1, 0.5, null, []); W.setNight({ dawn: 1 }, 1, 0.5); W.setMoon(0.5); W.runSeams(1 / 60, 'main', 1, 0, null); scene.updateMatrixWorld();
});

test('the court turns with its cogs, the Great Wheel rolls, and both keep their shadows', () => {
  const { W, frame } = street(), view = eye(0, 6), shadow = s => { const m = W.stage.shadows.moving; return corners(m, W.stage).filter(c => c.copy === s); }; W.turnCourt(-1); assert.equal(W.courtAngle, -1); W.court.position.y = 0.5; W.great.position.set(3, 1.5, 4); W.great.children.forEach(c => { c.rotation.x += 1; }); frame({}, view);
  const gate = shadow(W.turntable.joint); assert.ok(gate.length > 100); near(Math.max(...gate.map(c => Math.atan2(-c.p[2], c.p[0]))), -1 + 0.62, 0.08); assert.ok(gate.every(c => c.p[1] > 0.5)); near(Math.max(...shadow(W.greatWheel.joint).map(c => c.p[2])), 4 + 1.28, 0.05);
  const wheel = corners(W.traps.paint, W.stage).filter(c => c.copy === W.greatWheel.joint); assert.ok(wheel.length && wheel.every(c => c.shaded === +SHADED_WHEELS), 'shadows fall on it only if asked'); assert.equal(corners(W.traps.paint, W.stage).filter(c => c.copy >= W.turntable.cogs && c.copy < W.turntable.cogs + 4).every(c => c.shaded === 1), true);
});

test('a house in front of Bella turns see-through on its own and comes back', () => {
  const { W } = street(), cam = new T.PerspectiveCamera(), house = W.fade[4], ix = W.town.still.mesh.geometry.index, whole = [...ix.array]; cam.position.set(12, 12, 16); assert.equal(W.fade.length, 9);
  for (let i = 0; i < 60; i++) W.fadeFor(cam, 9, 5, 1 / 60, true);
  assert.equal(W.fade.filter(f => f.ghost.visible).length, W.fade.filter(f => f.o < 1).length); assert.equal(house.o, 0.16); assert.ok(house.ghost.visible && house.mats[0] === house.ghost.material && house.mats[0].transparent && !house.mats[0].depthWrite && house.mats[0].opacity === 0.16); assert.ok(house.edges.visible); assert.notDeepEqual([...ix.array], whole);
  for (let i = 0; i < 90; i++) W.fadeFor(cam, 9, 5, 1 / 60, false);
  assert.ok(W.fade.every(f => f.o === 1 && !f.ghost.visible && !f.edges?.visible)); assert.deepEqual([...ix.array], whole);
  const was = house.mats[0].version; for (let i = 0; i < 60; i++) W.fadeFor(cam, 9, 5, 1 / 60, true); assert.ok(house.ghost.visible); assert.equal(house.mats[0].version, was, 'no other shader is needed the second time');
});

test('sky and mountains are only drawn when the camera looks up at them', () => {
  const { W, scene } = street(), B = W.backdrop, all = [B.far, B.moonDisc, B.stars, ...scene.children.filter(o => o.name === 'sky')], seen = c => { c.updateMatrixWorld(); const f = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); return all.map(o => o.intersectsFrustum(f)); };
  assert.equal(all.length, 4); assert.deepEqual(seen(eye(0, 6)), [false, false, false, false]); const up = new T.PerspectiveCamera(60, 1.8, 1, 420); up.position.set(0, 6, 4); up.lookAt(0, 20, -60); assert.deepEqual(seen(up), [true, true, true, true]);
});

test('meshoptimizer orders preserve every triangle, including winding and duplicates within a piece', async () => {
  const { cacheOrder } = await import('../src/batch.js');
  const { ORDERS } = await import('../assets/bake/mesh-orders.js');
  const { Town } = await import('../src/town.js');
  const { Backdrop } = await import('../src/backdrop.js');
  for (const order of Object.values(ORDERS)) {
    assert.deepEqual(order.toSorted((a, b) => a - b), Array.from(order.keys()));
  }
  const misses = (ix, size) => {
    const cache = [];
    let count = 0;
    for (const n of ix) if (!cache.includes(n)) {
      if (cache.length === size) cache.shift();
      cache.push(n);
      count++;
    }
    return count;
  };
  const triangles = ix => {
    const counts = new Map();
    for (let i = 0; i < ix.length; i += 3) {
      const key = ix.subarray(i, i + 3).join();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  };
  function shapes(order) {
    const scene = new T.Scene(), { still } = new Town(scene, plain(), order);
    return [still.full, still.cast.geometry.index.array, still.above.geometry.index.array,
      new Backdrop(scene, order).far.geometry.index.array];
  }
  const before = shapes(() => {}), after = shapes(cacheOrder);
  for (const [i, ix] of before.entries()) {
    assert.deepEqual(triangles(after[i]), triangles(ix));
    assert.ok(misses(after[i], 16) < misses(ix, 16));
    assert.ok(misses(after[i], 32) <= misses(ix, 32));
  }
});

test('fixed normals use six bytes per vertex and still face the same way', () => {
  const b = new Builder().add(G.ball, 0x777777, 0, 1, 0, 1.3, 1.1, 1.8, .1, .2, .3);
  const f = new Fixed(); f.add(b); f.build(new T.Scene(), 'round', plain());
  const n = f.mesh.geometry.attributes.normal;
  assert.ok(n.normalized && n.array instanceof Int16Array);
  for (let i = 0; i < n.count; i++) for (let a = 0; a < 3; a++) near(n.getComponent(i, a), b.main.nor[i * 3 + a], 1 / 32767);
});
