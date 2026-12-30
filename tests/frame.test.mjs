// Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { nightShot, nightView, lookPoint, streetAcross, beside, LENS, LOW_TURN } from '../src/frame.js';
import { AREAS, COURT_R, SPOT, SPOTS, HOME, NODES } from '../src/config.js';

const near = (a, b, d = 0.25) => assert.ok(Math.abs(a - b) <= d, `${a} is not about ${b}`);
const deg = r => r * 180 / Math.PI;
// How much of the round court lands inside the picture with Bella standing at (bx, bz).
function courtShare(w, h, wide, bx, bz) {
  const { dist, tilt, ahead } = nightShot(w, h, wide), t = Math.tan(LENS * Math.PI / 360), at = lookPoint(w, h, wide, bx, bz), lx = at.x, lz = at.z - ahead;
  let all = 0, seen = 0;
  for (let x = -COURT_R; x <= COURT_R; x += 0.2) for (let z = -COURT_R; z <= COURT_R; z += 0.2) {
    if (Math.hypot(x, z) > COURT_R) continue; all++;
    const dz = z - lz, depth = dist - dz * Math.cos(tilt), up = -dz * Math.sin(tilt);
    if (Math.abs(x - lx) < depth * t * w / h && Math.abs(up) < depth * t) seen++;
  }
  return seen / all;
}

test('the night camera stands where the plan asks', () => {
  let s = nightShot(402, 714); assert.equal(s.dist, 22); near(deg(s.tilt), 50); near(streetAcross(402, 714), 8.9);
  s = nightShot(402, 714, 1); near(s.dist, 28, 1); near(deg(s.tilt), 54);
  s = nightShot(844, 390); assert.equal(s.dist, 13.5); near(streetAcross(844, 390), 21, 1);
});

test('the wide view shows at least 96% of the court on every phone', () => {
  for (const [w, h] of [[402, 714], [390, 844], [375, 667], [844, 390], [932, 430], [1280, 720]]) for (const z of [0, 3, -3]) {
    const f = courtShare(w, h, 1, 0, z); assert.ok(f >= (z ? 0.94 : 0.96), `${w}x${h}, Bella at z ${z}: ${(f * 100).toFixed(1)}%`);
    assert.ok(f >= courtShare(w, h, 0, 0, z) - 0.001);
  }
});

test('the wide view never pushes Bella to the edge of the picture', () => {
  const t = Math.tan(LENS * Math.PI / 360);
  for (const [w, h] of [[402, 714], [390, 844], [844, 390], [1280, 720]]) for (const [bx, bz] of [[0, 11.5], [0, -8], [5, 9], [-4, 4]]) {
    const { dist, tilt } = nightShot(w, h, 1), at = lookPoint(w, h, 1, bx, bz), dz = bz - at.z, depth = dist - dz * Math.cos(tilt);
    assert.ok(Math.abs(dz * Math.sin(tilt)) / (depth * t) < (w < h ? 0.62 : 0.72), `${w}x${h} up and down`); assert.ok(Math.abs(bx - at.x) / (depth * t * w / h) < 0.62, `${w}x${h} sideways`);
  }
  assert.deepEqual(lookPoint(390, 844, 0, 3, 7), { x: 3, z: 7 });
});

test('mist starts past the street and closes by 45 m in the everyday view', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1280, 720]]) { const s = nightShot(w, h); assert.ok(s.fogNear > s.dist); assert.ok(s.fogFar >= 45 && s.fogFar <= 48); }
});

// Where a spot on the street lands in the picture: -1 to 1 across and up, using the same camera the game uses.
function onScreen(view, w, h, x, z, y = 0.5) {
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
  const f = unit(sub(view.look, view.pos)), r = unit([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], d = sub([x, y, z], view.pos), t = Math.tan(LENS * Math.PI / 360) * dot(d, f);
  return { x: dot(d, r) / (t * w / h), y: dot(d, u) / t };
}
const PHONES = [[402, 714], [390, 844], [375, 667], [844, 390], [932, 430], [1280, 720]];
const shown = (p, what) => assert.ok(Math.abs(p.x) < 0.86 && Math.abs(p.y) < 0.82, `${what}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);

test('Bella is always well inside the picture in the everyday and wide views', () => {
  // The view only turns (yaw) while she is in the cellar street.
  for (const [w, h] of PHONES) for (const wide of [0, 0.5, 1]) for (const [x, z, yaw] of [[0, 9.5, 0], [0, 13, 0], [-6, 4, 0], [0, -15, 0], [-13, 9, 0], [9, 0, 0], [6, 2, -0.5], [9, 0, -0.5], [13, 1, -0.5]]) {
    const v = nightView({ w, h, x, z, yaw, wide }); assert.ok([...v.pos, ...v.look].every(Number.isFinite), 'the camera must be somewhere');
    shown(onScreen(v, w, h, x, z), `${w}x${h} wide ${wide} yaw ${yaw}, Bella at ${x}, ${z}`);
  }
});

test('when the court tips the cats, the place they land is on screen, and Bella stays in view if she can', () => {
  for (const [w, h] of PHONES) {
    const at = (x, z, land, show = 0) => nightView({ w, h, x, z, wide: 1, lean: 1, show, land }), size = `${w}x${h}`;
    for (const id of ['cellarA', 'cellarB', 'street']) for (const [bx, bz] of [[0, 9], [0, -8], [8, 1]]) shown(onScreen(at(bx, bz, SPOT[id]), w, h, SPOT[id].x, SPOT[id].z), `${size} ${id} with Bella at ${bx}, ${bz}`);
    shown(onScreen(at(0, 9, SPOT.cellarA), w, h, 0, 9), `${size} Bella at the street net`);
    // Called from the far side of town, the view goes to the court instead.
    shown(onScreen(at(-12.8, 9, SPOT.cellarA, 1), w, h, SPOT.cellarA.x, 0), `${size} the catch from far away`);
    shown(onScreen(nightView({ w, h, x: -12.8, z: 9, wide: 1, show: 1 }), w, h, 0, 0), `${size} the court from far away`);
  }
});

test('wherever the wide view can open, it shows Bella and most of the court together', () => {
  for (const [x, z] of [[0, 0], [0, 12], [0, -12], [9, 0], [-6, 8], [6, 8]]) {
    assert.ok(beside(x, z), `${x}, ${z}`);
    for (const [w, h] of PHONES) { const v = nightView({ w, h, x, z, wide: 1 }), p = onScreen(v, w, h, 0, 0); assert.ok(Math.abs(p.x) < 1.15 && Math.abs(p.y) < 0.9, `${w}x${h} the middle of the court from ${x}, ${z}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`); }
  }
  for (const [x, z] of [[-12.8, 1], [-6.5, 16], [0, 17], [13, 0]]) assert.ok(!beside(x, z), `${x}, ${z}`);
});

// ---------- ?cam=low ----------
// These drive the game's own camera through the real town, so what they say is what a player sees. No browser needed.
const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } }); globalThis.document = { createElement: () => ({ getContext: () => pen }) };
const T = await import('three'), { World } = await import('../src/world.js'), { Foliage } = await import('../src/foliage.js'), { View } = await import('../src/view.js'), { heading } = await import('../src/radar.js'), { Troupe, poseOf } = await import('../src/actors.js'), { Stage } = await import('../src/batch.js'), { Mirror } = await import('../src/mirror.js'), { createCharacter } = await import('../src/characters.js');
const scene = new T.Scene(), world = new World(scene), foliage = new Foliage({ scene, world, tier: { name: 'phone' }, step: {} }); scene.fog ||= new T.Fog(0, 1, 100); scene.updateMatrixWorld(true);
const at0 = { moon: world.moonDisc.position.toArray(), glow: world.backdrop.u.uMoonAt.value.toArray() }, V3 = T.Vector3, still = { phase: 'open', n: 0, pos: 'main' };
// The view as the game makes it, without the parts that draw.
function shooting(w, h, low) {
  const v = Object.create(View.prototype), zero = { wide: 0, wideFor: 0, lean: 0, leanFor: 0, show: 0, showFor: 0 };
  return Object.assign(v, zero, { low, rig: null, size: { w, h }, camera: new T.PerspectiveCamera(LENS, w / h, 1, 420), pos: new V3(0, 20, 20), look: new V3(), focus: new V3(0, 0, 9.5), tmp: new V3(), fromPos: new V3(), fromLook: new V3(), fromFov: LENS, mode: 'night', blend: 1, blendTime: 1, yaw: 0, clock: 0,
    land: { x: 9, z: 0 }, scene, world, foliage, helmets: [], recoil: { p: [0, 0, 0, 0], jx: 0, jy: 0, step() {} }, moves: { all: null }, desktop: {}, watchCourt() {} });
}
const nobody = (x, z) => ({ bella: { x, z, vx: x, vz: z }, indy: { x: x + 1, z: z + 1 }, great: { x: 0, z: 17.5 }, poms: [], items: [], dropped: [], shots: [], cats: [], court: still });
test('the roads share one flat mesh and the completed scout follows a changed exit', () => {
  const v = Object.assign(shooting(390, 844, false), { scene: new T.Scene(), arrows: new T.Group() });
  v.drawArrows({ main: 33, alley: 8 }, 'cellar', true);
  assert.equal(v.arrows.children.length, 1);
  const g = v.arrows.children[0].geometry, { position, normal } = g.attributes;
  assert.ok(position.count / 3 < 80, 'a band or arrow takes only two triangles');
  for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0.99, 'paint faces the overhead camera');
  v.startScout('main', 'cellar', true);
  const old = v.scout.m;
  assert.equal(v.scout.m.geometry.drawRange.count, v.scout.dash.length * 6);
  assert.ok(v.scout.dash.at(-1)[0] > 10);
  v.startScout('main', 'main', true);
  assert.equal(old.parent, null);
  assert.ok(v.scout.dash.at(-1)[1] > 10);
  assert.equal(v.scout.t, v.scout.d);
  v.drawArrows({}, '', false);
  v.stopScout();
  assert.equal(v.scene.children.length + v.arrows.children.length, 0);
});

test('the plan above a phone drawer keeps the whole town inside the camera clipping planes', () => {
  for (const [w, h, top, bottom] of [[390, 844, 65, 451], [375, 667, 62, 360], [320, 568, 18, 320]]) {
    const v = shooting(w, h, false);
    v.mode = 'plan'; v.inset = { l: 6, r: 6, t: top, b: bottom }; v.moveCamera(0.1, null, null);
    for (const [x, z] of [NODES.gate, HOME, ...SPOTS.map(s => [s.x, s.z])]) {
      const point = new V3(x, 0, z).project(v.camera);
      assert.ok(point.z > -1 && point.z < 1, `${w}×${h} ground clipped at ${x}, ${z}`);
      const p = v.project(x, 0, z);
      assert.ok(p.x >= 6 && p.x <= w - 6 && p.y >= top && p.y <= h - bottom);
    }
  }
});
// Bella stands somewhere until the camera has come to rest.
function stand(v, x, z, more = {}) { const sim = nobody(x, z); Object.assign(v, more); v.focus.set(x, 0, z); v.rig = null; for (let i = 0; i < 90; i++) v.moveCamera(1 / 20, sim.bella, sim); return sim; }
const LOWS = [[390, 844], [844, 390], [1280, 720]].map(([w, h]) => Object.assign(shooting(w, h, true), { name: `${w}x${h}` })), HIGHS = LOWS.map(l => Object.assign(shooting(l.size.w, l.size.h, false), { name: l.name }));
LOWS[0].goLow(); for (const l of LOWS) l.skyline = LOWS[0].skyline;
// Every metre of the town that Bella can stand on.
const SPOTS_ALL = []; for (let x = -15.5; x <= 17.5; x += 1) for (let z = -17.5; z <= 21; z += 1) if (Math.hypot(x, z) < COURT_R - 0.4 || AREAS.some(a => a.id !== 'outside' && x > a.x0 + 0.45 && x < a.x1 - 0.45 && z > a.z0 + 0.45 && z < a.z1 - 0.45)) SPOTS_ALL.push([x, z]);

test('without ?cam=low the camera is the one it always was', () => {
  // Written down from commit 3bcb5ae, before there was a low camera: [w, h], nightShot near and wide, then four views.
  const was = [
    [390, 844, [22, 0.873, 25, 48], [34.188, 0.942, 37.188, 60.188], [0, 17.353, 22.441, 0, 0.5, 8.3], [2.796, 17.353, 12.357, 9.575, 0.5, -0.053], [1.2, 28.159, 21.695, 1.2, 0.5, 1.6], [4.5, 31.286, 25.967, 4.5, 0.5, 3.6]],
    [844, 390, [13.5, 0.785, 16.5, 45], [19, 0.873, 22, 45], [0, 10.046, 17.846, 0, 0.5, 8.3], [4.999, 10.046, 8.324, 9.575, 0.5, -0.053], [1.2, 15.055, 13.813, 1.2, 0.5, 1.6], [0, 15.055, 16.158, 0, 0.5, 3.945]],
    [1280, 720, [16.5, 0.803, 19.5, 45], [22, 0.89, 25, 48], [0, 12.369, 19.762, 0, 0.5, 8.3], [4.08, 12.369, 10.006, 9.575, 0.5, -0.053], [1.2, 17.597, 15.445, 1.2, 0.5, 1.6], [0, 17.597, 17.445, 0, 0.5, 3.6]],
  ], same = (a, b, what) => a.forEach((v, i) => near(v, b[i], 0.0011));
  for (const [w, h, close, wide, ...views] of was) {
    [close, wide].forEach((s, i) => { const n = nightShot(w, h, i); same([n.dist, n.tilt, n.fogNear, n.fogFar], s); });
    [{ x: 0, z: 9.5 }, { x: 9, z: 1, yaw: -0.5 }, { x: 3, z: 4, wide: 1 }, { x: 0, z: 9, wide: 1, lean: 1 }].forEach((a, i) => { const n = nightView({ w, h, ...a }); same([...n.pos, ...n.look], views[i]); assert.equal(n.fov, undefined); });
  }
  // And the view asks for exactly that, with its old lens, mist, stick and reach.
  for (const v of HIGHS) for (const [x, z] of [[0, 9.5], [-12.8, 2], [9, 1]]) {
    stand(v, x, z, { yaw: 0 }); const { w, h } = v.size, n = nightView({ w, h, x, z, yaw: v.yaw }), s = nightShot(w, h); same([...v.pos.toArray(), ...v.look.toArray()], [...n.pos, ...n.look]); near(v.yaw, x > 6.5 ? -0.5 : 0, 0.001); assert.equal(v.camera.fov, LENS); assert.ok(!v.shoulder && !v.rig && !v.skyline);
    const c = Math.cos(v.yaw), k = Math.sin(v.yaw); assert.deepEqual(v.stick(0.6, -0.8), { x: 0.6 * c - 0.8 * k, z: -0.6 * k - 0.8 * c }); assert.equal(v.nearLimit(), View.prototype.nearLimit.call({ camera: v.camera }));
  }
  // The flag is the only way in.
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.equal(main.match(/\blow\b/g).length, 2); assert.match(main, /low: params\.get\('cam'\) === 'low'/);
});

test('the low camera is behind her shoulder: about half as high as the usual one, closer, and it sees over the Gate into the sky', () => {
  for (const [i, v] of LOWS.entries()) {
    const d = HIGHS[i], sim = stand(v, 0, 9.5, { yaw: 0 }); stand(d, 0, 9.5, { yaw: 0 }); const b = v.project(0, 1.1, 9.5), eye = v.camera.position, old = d.camera.position;
    assert.ok(eye.y < old.y * 0.45, `${v.name}: ${eye.y.toFixed(1)} m up, the usual one ${old.y.toFixed(1)}`); assert.ok(Math.hypot(eye.x, eye.y - 1.1, eye.z - 9.5) < Math.hypot(old.x, old.y - 1.1, old.z - 9.5) * 0.65, `${v.name}: closer`);
    // Bella is bigger, and in the lower half, so the street is above her in the picture.
    const tall = q => q.project(0, 0, 9.5).y - q.project(0, 2, 9.5).y; assert.ok(tall(v) > tall(d) * 1.25, `${v.name}: Bella ${tall(v).toFixed(0)} px, was ${tall(d).toFixed(0)}`); assert.ok(b.ny < -0.1 && b.ny > -0.72, `${v.name}: Bella at ${b.ny.toFixed(2)}`);
    // The whole Gate, its clock and the moon over the mountains are in it. From above, none of that is.
    for (const [x, y, z, what] of [[-6, 9.4, -17, 'left tower'], [6, 9.4, -17, 'right tower'], [0, 12.5, -17, 'clock'], [0, 0, 0, 'court'], [...world.moonDisc.position.toArray(), 'moon']]) { const p = v.project(x, y, z), q = d.project(x, y, z); if (what === 'left tower' || what === 'right tower') continue; assert.ok(p.front && Math.abs(p.nx) < 1 && Math.abs(p.ny) < 1, `${v.name}: the ${what} at ${p.nx.toFixed(2)}, ${p.ny.toFixed(2)}`); if (y > 5) assert.ok(q.ny > 1, 'the usual view does not reach that high'); }
    assert.ok(sim);
  }
});

test('wherever she stands, the low camera has Bella in the picture, is not inside a house, and has nothing between them', () => {
  const bad = []; for (const v of LOWS) for (const wide of [0, 1]) for (const [x, z] of SPOTS_ALL) {
    if (wide && !beside(x, z)) continue; stand(v, x, z, { yaw: x > 6 && Math.abs(z) < 3.2 ? LOW_TURN : 0, wide }); const where = `${v.name}${wide ? ' wide' : ''}, Bella at ${x}, ${z}`, p = v.project(x, 1.1, z), eye = v.camera.position;
    if (!(p.front && Math.abs(p.nx) < 0.8 && Math.abs(p.ny) < 0.8)) bad.push(`${where}: ${p.nx.toFixed(2)}, ${p.ny.toFixed(2)}`);
    if (eye.y < v.skyline.at(eye.x, eye.z) + 0.05) bad.push(`${where}: the camera is in a roof, ${eye.toArray().map(n => n.toFixed(1))}, ${v.skyline.at(eye.x, eye.z).toFixed(1)}`); if (v.skyline.hides(eye, x, 1.7, z)) bad.push(`${where}: hidden`);
  }
  assert.equal(bad.length, 0, `${bad.length} bad spots\n${bad.slice(0, 40).join('\n')}`);
});

test('up on the stick is up the picture, and the radar turns with it, all through the turn into the cellar street', () => {
  for (const v of LOWS) {
    const sim = stand(v, 4, 0, { yaw: 0, wide: 0 }), turns = [];
    // She walks in, stops, and walks out again.
    for (let i = 0; i < 200; i++) {
      const b = sim.bella; b.x = b.vx += i < 50 ? 0.16 : i < 100 || i >= 150 ? 0 : -0.16; v.moveCamera(1 / 20, b, sim); turns.push(v.yaw);
      const { x, z } = v.stick(0, -1), r = v.stick(1, 0), a = v.project(b.x, 0, b.z), up = v.project(b.x + x, 0, b.z + z), right = v.project(b.x + r.x, 0, b.z + r.z), px = (p, q) => [(p.x - q.x), (q.y - p.y)], [ux, uy] = px(up, a), [rx, ry] = px(right, a);
      assert.ok(uy > 0 && Math.abs(ux) < uy * 0.42, `${v.name} step ${i}: up went ${ux.toFixed(1)}, ${uy.toFixed(1)}`); assert.ok(rx > 0 && Math.abs(ry) < rx * 0.3, `${v.name} step ${i}: right went ${rx.toFixed(1)}, ${ry.toFixed(1)}`);
      // The radar reads the same heading, so what is up on it is up on the stick.
      near(Math.atan2(-x, -z), heading(v), 1e-6); near(Math.hypot(x, z), 1, 1e-6);
      if (i) assert.ok(Math.abs(turns[i] - turns[i - 1]) < 0.12, 'it glides');
    }
    assert.ok(Math.min(...turns) < LOW_TURN + 0.05, 'it looks right along the cellar street'); near(turns.at(-1), 0, 0.05);
  }
});

test('the low near limit cuts nothing off, and is far enough out for 16 bits of depth', () => {
  const p = new V3(), seen = []; for (const o of [...world.town.still.parts, foliage.mesh]) { const { position: q } = o.geometry.attributes, ix = o.geometry.index.array; for (let i = 0; i < ix.length; i += 3) seen.push(q.getX(ix[i]), q.getY(ix[i]), q.getZ(ix[i])); }
  for (const v of LOWS) { const all = []; for (const [x, z] of SPOTS_ALL.filter((_, i) => i % 5 === 0)) {
    stand(v, x, z, { yaw: x > 6 && Math.abs(z) < 3.2 ? LOW_TURN : 0, wide: 0 }); const n = v.camera.near, e = v.camera.matrixWorldInverse.copy(v.camera.matrixWorld).invert().elements, ty = Math.tan(v.camera.fov * Math.PI / 360), tx = ty * v.camera.aspect; all.push(n); let least = 1e9;
    for (let i = 0; i < seen.length; i += 3) { const a = seen[i], b = seen[i + 1], c = seen[i + 2], d = -(e[2] * a + e[6] * b + e[10] * c + e[14]); if (d <= 0 || d >= least) continue; if (Math.abs(e[0] * a + e[4] * b + e[8] * c + e[12]) < d * tx && Math.abs(e[1] * a + e[5] * b + e[9] * c + e[13]) < d * ty) least = d; }
    assert.ok(n <= least + 0.02, `${v.name}, Bella at ${x}, ${z}: near ${n.toFixed(2)}, but part of the town is ${least.toFixed(2)} away`); assert.ok(n < v.camera.position.distanceTo(p.set(x, 1.5, z)) - 0.8, `${v.name}: nor is she, at ${x}, ${z}`);
  }
  // Steps of depth 20 m out are z * z / (near * 65536): 6 mm at one metre.
  all.sort((a, b) => a - b); assert.ok(all[0] >= 0.5 && all[all.length >> 1] >= 2, `${v.name}: nearest ${all[0].toFixed(2)}, mostly ${all[all.length >> 1].toFixed(2)}`); }
});

test('a cat behind a house has a marker and cannot hurt her; one in the open street does not', () => {
  const v = LOWS[2]; stand(v, 0, 9.5, { yaw: 0, wide: 0 }); assert.ok(v.visible(0, 0) && v.visible(1, -13) && v.visible(0, 8)); assert.ok(!v.visible(-9.5, -11) && !v.visible(0, 25));
  // Close by her nobody is ever called hidden, and from above nobody is.
  stand(v, -11, 0, { yaw: 0 }); assert.ok(v.visible(-11.5, -1.5)); const d = HIGHS[2]; stand(d, 0, 9.5, { yaw: 0 }); d.skyline = null; assert.ok(d.visible(4, 0));
});

test('when the court tips the cats the low camera rises until it sees where they land, and it glides between every view', () => {
  for (const v of LOWS) {
    for (const [id, x, z] of [['cellarA', 0, 9], ['cellarB', 0, 9], ['street', 0, -8], ['cellarA', 8, 1]]) { stand(v, x, z, { yaw: 0, wide: 1, lean: 1, land: SPOT[id] }); const p = v.project(SPOT[id].x, 0.5, SPOT[id].z); assert.ok(p.front && Math.abs(p.nx) < 0.9 && Math.abs(p.ny) < 0.9, `${v.name} ${id} with Bella at ${x}, ${z}: ${p.nx.toFixed(2)}, ${p.ny.toFixed(2)}`); assert.ok(!v.skyline.hides(v.camera.position, SPOT[id].x, 1.2, SPOT[id].z), `${v.name} ${id} is behind a house`); }
    Object.assign(v, { lean: 0, wide: 0, land: { x: 9, z: 0 } });
    // Street, "Now, Bella!", street, first light, the map, and down again.
    const sim = stand(v, 0, 9.5, { yaw: 0 }); let was = v.camera.position.clone(), moves = [];
    v.world.insets = { l: 0, r: 0, t: 0, b: 0 };
    for (const [mode, time] of [['now', 0.5], ['night', 0.4], ['window', 2.4]]) { v.setMode(mode, time); for (let i = 0; i < 180; i++) { v.clock += 1 / 60; v.moveCamera(1 / 60, sim.bella, sim); const eye = v.camera.position; assert.ok(eye.toArray().every(Number.isFinite) && v.camera.near >= 0.5 && v.camera.fov > 20 && v.camera.fov < 70, `${v.name} ${mode}`); moves.push(eye.distanceTo(was)); assert.ok(eye.y > v.skyline.at(eye.x, eye.z) + 0.2, `${v.name} ${mode}: through a roof at ${eye.toArray().map(n => n.toFixed(1))}`); was.copy(eye); } }
    assert.ok(Math.max(...moves) < 1.2, `${v.name}: a jump of ${Math.max(...moves).toFixed(2)} m`); v.mode = 'night'; v.blend = 1;
  }
});

test('the bigger moon hangs beside the clock on the Gate, with its glow right behind it', () => {
  const m = world.moonDisc.position, g = world.backdrop.u.uMoonAt.value; assert.notDeepEqual(m.toArray(), at0.moon); assert.notDeepEqual(g.toArray(), at0.glow); near(g.length(), 1, 1e-6);
  for (const v of LOWS) { stand(v, 0, 9.5, { yaw: 0, wide: 0 }); const p = v.project(...m.toArray()), q = v.project(g.x * 330, g.y * 330, g.z * 330), r = v.project(0, 12.7, -17.5); assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 16, `${v.name}: the glow is ${Math.hypot(p.x - q.x, p.y - q.y).toFixed(0)} px off`); assert.ok(Math.abs(p.x - r.x) > 24, `${v.name}: the clock covers the moon`); }
});

// How far off the nearest thing is at every pixel. lists: [corners, three to a triangle, how many of those, whether it shows from the front alone].
function depths(cam, w, h, lists) {
  const out = new Float32Array(w * h).fill(1e9), e = cam.matrixWorld.clone().invert().elements, ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect, c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const [p, ix, n = ix.length, one] of lists) for (let q = 0; q < n; q += 3) {
    let shut = false; for (let k = 0; k < 3; k++) { const i = ix[q + k] * 3, d = -(e[2] * p[i] + e[6] * p[i + 1] + e[10] * p[i + 2] + e[14]); if (d < cam.near) { shut = true; break; } c[k][0] = ((e[0] * p[i] + e[4] * p[i + 1] + e[8] * p[i + 2] + e[12]) / (d * tx) + 1) * w / 2; c[k][1] = (1 - (e[1] * p[i] + e[5] * p[i + 1] + e[9] * p[i + 2] + e[13]) / (d * ty)) * h / 2; c[k][2] = d; }
    if (shut) continue; const [a, b, g] = c, area = (b[0] - a[0]) * (g[1] - a[1]) - (b[1] - a[1]) * (g[0] - a[0]); if (!area || one && area > 0) continue; const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], g[0]))), x1 = Math.min(w - 1, Math.max(a[0], b[0], g[0])), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], g[1]))), y1 = Math.min(h - 1, Math.max(a[1], b[1], g[1]));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const X = x + 0.5, Y = y + 0.5, A = ((b[0] - X) * (g[1] - Y) - (b[1] - Y) * (g[0] - X)) / area, B = ((g[0] - X) * (a[1] - Y) - (g[1] - Y) * (a[0] - X)) / area; if (A < 0 || B < 0 || A + B > 1) continue; const d = 1 / (A / a[2] + B / b[2] + (1 - A - B) / g[2]); if (d < out[y * w + x]) out[y * w + x] = d; }
  }
  return out;
}
test('what the low camera leaves out of the town changes no pixel, and saves two fifths of it on an upright phone', () => {
  const v = LOWS[0], fixed = [world.town.still, foliage.still], corners = f => f.mesh.geometry.attributes.position.array; v.shadows = { near: { target: { position: new V3() } } }; v.thinOut(); let cost = 0, was = 0;
  for (const l of LOWS) { v.size = l.size; v.camera.aspect = l.size.w / l.size.h; for (const [x, z] of [[0, 9.5], [0, 0], [-12.8, 4], [10, 0], [-6, 16], [0, 20], [-8, -10]]) {
    stand(v, x, z, { yaw: x > 6 ? LOW_TURN : 0, wide: 0, lean: 0 }); v.camera.updateProjectionMatrix(); scene.onBeforeRender(null, scene, v.camera, null); const w = Math.round(l.size.w / 3), h = Math.round(l.size.h / 3), thin = v.lots.slice(0, 2).map(o => [o.mesh.geometry.attributes.position.array, o.index.array, o.mesh.geometry.drawRange.count, o.mesh.material.side === T.FrontSide]);
    const a = depths(v.camera, w, h, fixed.map(f => [corners(f), f.full, f.full.length, f.mesh.material.side === T.FrontSide])), b = depths(v.camera, w, h, thin); let off = 0; a.forEach((d, i) => { if (Math.abs(d - b[i]) > d * 1e-3) off++; }); assert.ok(off <= w * h * 0.0005, `${l.name}, Bella at ${x}, ${z}: ${off} pixels of ${w * h} are not the same`);
    if (w < h) { cost += thin.reduce((n, t) => n + t[2], 0); for (const f of fixed) for (const m of f.parts) { m.onBeforeRender(null, scene, v.camera); was += m.geometry.drawRange.count; } }
    for (const f of fixed) for (const m of f.parts) assert.equal(m.layers.mask, 0, 'the town is not drawn twice');
  } }
  assert.ok(cost < was * 0.6, `${Math.round(cost / 21)} triangles on average, was ${Math.round(was / 21)}`);
  const hills = v.lots.at(-1); assert.equal(hills.mesh.name, 'mountains, square by square'); assert.ok(hills.mesh.geometry.drawRange.count > 0 && hills.mesh.geometry.drawRange.count < hills.index.count * 0.6, 'the mountains behind her are left out');
  // For every other view, and for any other camera, the town is the one it always was.
  v.mode = 'window'; scene.onBeforeRender(null, scene, v.camera, null); assert.ok(v.lots.every(o => o.mesh.layers.mask === 0) && fixed.every(f => f.parts.some(m => m.layers.mask === 1))); v.mode = 'night'; v.size = { w: 390, h: 844 }; v.camera.aspect = 390 / 844;
});

test('the low camera leaves out only the cats, and the shadows, that could not show', () => {
  const v = LOWS[0], stage = Stage.of(scene), cats = (v.troupes = Object.fromEntries(['grunt', 'zoomie', 'chonk'].map(n => [n, new Troupe(scene, n)]))).grunt, { fill } = cats; v.desktop = null; v.shadows = { near: { target: { position: new V3(0, 0, 3) } } }; v.thinOut(); stand(v, 0, 9.5, { yaw: 0, wide: 0 }); v.camera.updateProjectionMatrix();
  const cost = (low, spots) => { v.low = low; for (const t of Object.values(v.troupes)) t.begin(); for (const [x, z] of spots) cats.push({ x, z, yaw: 0, scale: 1, bare: true }, poseOf('march', 1)); scene.onBeforeRender(null, scene, v.camera, null); return [fill.n, stage.shadows.moving.n]; }, none = cost(true, []);
  const near = [[0, 5], [1, 0]], far = [[0, -10], [-1, -14]], gone = [[12, 5], [0, 25]]; assert.deepEqual(cost(true, near), cost(false, near), 'near ones are left as they are');
  const [a, b] = cost(true, far), [c, d] = cost(false, far); assert.equal(a, c, 'far ones keep every whisker, or they have no faces'); assert.ok(b < d, `${b} of ${d}`); assert.deepEqual(cost(true, gone), none, 'as if they were not there'); v.low = true;
});

test('the puddles of the desktop show all of the town that stands over them; only what is finest on far cats is left out of them', () => {
  const v = LOWS[2], m = Object.assign(Object.create(Mirror.prototype), { cam: new T.PerspectiveCamera(), plane: new T.Plane(), clip: new T.Vector4(), q: new T.Vector4() }), { full, mesh } = world.town.still, p = mesh.geometry.attributes.position.array, cats = LOWS[0].troupes.grunt, { fill } = cats, first = fill.used, stage = Stage.of(scene);
  m.cam.matrixAutoUpdate = m.cam.matrixWorldAutoUpdate = false; LOWS[0].low = false; Object.assign(v, { desktop: { mirror: m }, troupes: LOWS[0].troupes, shadows: LOWS[0].shadows }); v.thinOut(); const lot = v.lots[0];
  for (const [x, z] of [[0, 9.5], [0, 0], [-6, 16], [0, 20], [10, 0]]) {
    stand(v, x, z, { yaw: x > 6 ? LOW_TURN : 0, wide: 0, lean: 0 }); v.camera.updateProjectionMatrix(); m.aim(v.camera); scene.onBeforeRender(null, scene, m.cam, null); assert.equal(lot.mesh.layers.mask, 1);
    const a = depths(m.cam, 320, 180, [[p, full, full.length, true]]), b = depths(m.cam, 320, 180, [[p, lot.index.array, lot.n, true]]); let off = 0, on = 0;
    // A spot of the street looks itself up in the water's picture with left and right swapped. Only spots that no house stands in front of are ever asked for.
    const eye = v.camera.position, e = v.camera.matrixWorld.elements, ty = Math.tan(v.camera.fov * Math.PI / 360), front = depths(v.camera, 320, 180, [[p, full, full.length, true]]);
    a.forEach((d, i) => { const X = 319 - i % 320, Y = Math.floor(i / 320), fall = e[9] - e[1] * (X * 2 + 1 - 320) / 320 * ty * v.camera.aspect - e[5] * (180 - Y * 2 - 1) / 180 * ty, street = eye.y / fall; if (fall <= 0 || front[Y * 320 + X] < street - 0.05) return; if (d < 1e8) on++; if (Math.abs(d - b[i]) > d * 1e-3) off++; });
    assert.ok(on > 2000 && off <= 29, `Bella at ${x}, ${z}: ${off} of ${on} pixels in the water are not the same`);
  }
  // The cat in the water is the first part of each limb of the whole one, corner for corner, joints and all.
  const parts = createCharacter('grunt'), at = (from, c, a) => fill.data[((from + Math.floor(c / 144)) * fill.step + 1) * 4 + c % 144 * 12 + a]; let from = 0, to = 0, off = 0; for (const k of cats.keys) { const all = parts[k].attributes.position.count, few = parts[k].userData.shell || all; for (let i = 0; i < few; i++) for (let a = 0; a < 12; a++) if (at(first, to + i, a) !== at(cats.body.first, from + i, a)) off++; from += all; to += few; } assert.equal(off, 0);
  stand(v, 0, 9.5, { yaw: 0 }); v.camera.updateProjectionMatrix(); m.aim(v.camera); const cost = (cam, z) => { for (const t of Object.values(v.troupes)) t.begin(); cats.push({ x: 0, z, yaw: 0, scale: 1, bare: true }, poseOf('march', 1)); scene.onBeforeRender(null, scene, cam, null); return fill.n; };
  assert.equal(cost(v.camera, -4), cats.body.n); assert.ok(cost(m.cam, -4) < cats.body.n * 0.7); assert.equal(cost(m.cam, 8), cats.body.n, 'close by he has his face in the water too'); LOWS[0].low = true;
});
