// The ground: does the bake still fit the town, and is it what mat-street.js expects? Run: node --test tests/*.mjs
// If the first test fails, the town has been rebuilt since its ground was drawn: run `node tools/bake-gate.mjs` (15 seconds) and commit what it writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { signature, heights, footprint, moved, FILES, PLAN, SHADE, FACE, EDGE } from '../tools/bake-gate.mjs';
import { readPng } from '../tools/grade.mjs';
import * as LAYOUT from '../src/config.js';
import { BOX } from '../src/glow.js';

const file = p => new URL('../' + p, import.meta.url).pathname, note = JSON.parse(fs.readFileSync(file(FILES.note))), high = await heights(), T = await import('three'), { World } = await import('../src/world.js'), { street } = await import('../src/mat-street.js');
const plan = readPng(file(FILES.plan)), shade = readPng(file(FILES.shade)), face = readPng(file(FILES.face));
const spot = (pic, x, z) => (Math.floor((z - BOX.z0) / BOX.d * pic.h) * pic.w + Math.floor((x - BOX.x0) / BOX.w * pic.w)) * 3, metres = (x, z) => plan.data[spot(plan, x, z)] / 255 * (EDGE[1] - EDGE[0]) + EDGE[0], water = (x, z) => shade.data[spot(shade, x, z) + 2] / 255;
// Walks over the open ground, on a grid.
function* ground(by = 0.1) { for (let z = -17; z < 21; z += by) for (let x = -15.5; x < 12.5; x += by) if (Math.hypot(x, z) > 7.1 && high[Math.floor((z - BOX.z0) / BOX.d * PLAN[1]) * PLAN[0] + Math.floor((x - BOX.x0) / BOX.w * PLAN[0])] < 0.1) yield [x, z]; }

test('the baked ground fits the layout and the town that stands on it', () => {
  assert.equal(note.layout, signature(), 'config.js has changed since the ground was baked. Run node tools/bake-gate.mjs'); const off = moved(note.footprint, footprint(high));
  assert.ok(off < 0.01, `${(off * 100).toFixed(1)}% of the town stands somewhere else than when the ground was baked. Run node tools/bake-gate.mjs`);
});

test('a stale bake is noticed: a moved house, a new lantern or a wall across the square', () => {
  const now = signature(), { HOUSES, LAMPS, SPOTS } = LAYOUT; assert.equal(signature({ ...LAYOUT }), now);
  assert.notEqual(signature({ ...LAYOUT, HOUSES: HOUSES.map((h, i) => i ? h : [h[0] + 0.1, ...h.slice(1)]) }), now); assert.notEqual(signature({ ...LAYOUT, LAMPS: [...LAMPS, [0, 0]] }), now); assert.notEqual(signature({ ...LAYOUT, SPOTS: SPOTS.slice(1) }), now);
  assert.equal(signature({ ...LAYOUT, SPOTS: SPOTS.map(s => ({ ...s, name: 'x' })), NIGHTS: [], CARDS: {} }), now, 'names, prices and waves do not move a stone');
  const wall = high.slice(); for (let j = 0; j < 30; j++) for (let i = 200; i < 900; i++) wall[(1130 + j) * PLAN[0] + i] = 2; assert.ok(moved(note.footprint, footprint(wall)) > 0.01);
});

test('the pictures are the size and shape the shader reads', () => {
  assert.deepEqual([plan.w, plan.h, shade.w, shade.h, face.w, face.h], [...PLAN, ...SHADE, FACE, FACE]); let stone = 0, n = 0; for (const [x, z] of ground()) { n++; if (metres(x, z) > 0) stone++; }
  assert.ok(stone / n > 0.7 && stone / n < 0.95, `${(100 * stone / n).toFixed(0)}% stone, the rest is joints`); let sum = 0; for (let i = 0; i < face.data.length; i += 3) sum += face.data[i] - 127.5; assert.ok(Math.abs(sum / (face.w * face.h)) < 2, 'a stone leans no way on the whole');
  let kb = 0; for (const f of Object.values(FILES)) kb += fs.statSync(file(f)).size / 1024; assert.ok(kb < 3200, `${kb.toFixed(0)} KB to download`);
});

test('no stretch of paving comes back within a screen of itself', () => {
  // How alike two stretches of Main Street and the square are, joint for joint: 1 is the same, 0 is no more than chance.
  const pts = []; for (let z = 7.2; z < 13.5; z += 0.06) for (let x = -3.2; x < 3.2; x += 0.06) pts.push([x, z]); const at = pts.map(([x, z]) => metres(x, z) > 0.012 ? 1 : 0), mean = at.reduce((a, b) => a + b, 0) / at.length; let most = 0;
  for (let dz = -24; dz <= 8; dz += 0.12) { if (Math.abs(dz) < 1) continue; for (const dx of [-0.9, -0.45, 0, 0.45, 0.9]) { let c = 0, m = 0, v = 0; const b = pts.map(([x, z]) => metres(x + dx, z + dz) > 0.012 ? 1 : 0); m = b.reduce((a, q) => a + q, 0) / b.length; at.forEach((a, i) => { c += (a - mean) * (b[i] - m); v += (b[i] - m) ** 2; }); const s = c / Math.sqrt(v * at.reduce((a, q) => a + (q - mean) ** 2, 0) || 1); if (s > most) most = s; } }
  assert.ok(most < 0.4, `two stretches are ${(most * 100).toFixed(0)}% alike`);
});

test('water stands on a tenth to a fifth of the street, and never on the gold path or under a trap', () => {
  let wet = 0, n = 0; for (const [x, z] of ground(0.15)) { n++; if (water(x, z) > 0.5) wet++; } assert.ok(wet / n > 0.08 && wet / n < 0.2, `${(100 * wet / n).toFixed(0)}% of the street is under water`);
  for (let z = -13.5; z < 13.5; z += 0.2) if (Math.abs(z) > 7.1) for (const x of [-0.6, 0, 0.6]) assert.ok(water(x, z) < 0.3, `a puddle on the gold path at ${x}, ${z.toFixed(1)}`);
  for (const s of LAYOUT.SPOTS) if (s.kind === 'floor' && s.route !== 'cellar') assert.ok(water(s.x, s.z) < 0.3, s.id);
});

test('all three paints come out whole, and none of them can stop the chip from skipping hidden ground', () => {
  for (const kind of ['paved', 'laid', 'court']) {
    const s = { vertexShader: '', fragmentShader: '', uniforms: {} }; street({}, kind).onBeforeCompile(s); const f = s.fragmentShader; assert.ok(!/undefined|NaN|\[object/.test(f), kind); assert.ok(!/\bdiscard\b/.test(f), kind); assert.equal(f.split('{').length, f.split('}').length, kind); assert.equal(f.split('(').length, f.split(')').length, kind);
    for (const [, names] of f.matchAll(/uniform (?:highp )?(?:sampler2D|float|vec[234]) ([\w, ]+);/g)) for (const n of names.split(', ')) if (!['diffuse', 'opacity', 'roughness', 'metalness', 'directionalLightShadows'].includes(n)) assert.ok(s.uniforms[n], `${kind}: nothing fills in ${n}`);
  }
});

test('the ground stays inside its budget, and the paint finds what it looks for', () => {
  const scene = new T.Scene(), W = new World(scene), kinds = ['street paved', 'street laid', 'street court'], mine = []; scene.traverse(o => { if (o.isMesh && String(o.material.userData?.kind).startsWith('street')) mine.push(o); }); assert.deepEqual(mine.map(m => m.material.userData.kind).sort(), [...kinds].sort(), 'one draw for each kind of ground');
  const tris = mine.reduce((n, m) => n + m.geometry.index.count / 3, 0); assert.ok(tris < 14000, `${tris} triangles`);
  // Every triangle faces the way its corners lean, or it would be drawn from below and vanish.
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3(); for (const m of mine) { const { position: p, normal: q } = m.geometry.attributes, ix = m.geometry.index; for (let i = 0; i < ix.count; i += 3) { const k = [0, 1, 2].map(j => ix.getX(i + j)); a.fromBufferAttribute(p, k[0]); b.fromBufferAttribute(p, k[1]).sub(a); c.fromBufferAttribute(p, k[2]).sub(a); b.cross(c); if (b.length() < 1e-9) continue; n.set(0, 0, 0); for (const j of k) n.add(c.fromBufferAttribute(q, j)); assert.ok(b.dot(n) > 0, `${m.name}: triangle ${i / 3} is inside out`); } }
  // Gold shows where the court is lower than 2 cm, so its gaps must lie under that and its stones and brass well over it.
  const floor = W.turntable.floor.mesh.geometry.attributes, tops = [], gaps = []; for (let i = 0; i < floor.position.count; i++) if (floor.normal.getY(i) > 0.9 && floor.look.array[i * 4 + 3] > 250) { const y = floor.position.getY(i), dark = floor.color.getX(i) < 0.03; (dark ? gaps : tops).push(y); } assert.ok(Math.max(...gaps.filter(y => y < 0.05)) < 0.02); assert.ok(Math.min(...tops) > 0.05, `${Math.min(...tops)}`);
});

test('the game never waits for the ground: it starts on plain stone, and Safari before 27 cannot trip over a module that pauses', async () => {
  for (const f of ['ground', 'court', 'mat-street']) assert.ok(!/^(?!.*\basync\b)(?!\/\/)\S.*\bawait\b/m.test(fs.readFileSync(file(`src/${f}.js`), 'utf8')), `${f}.js waits at its top level`);
  const { PAVING } = await import('../src/mat-street.js'); new World(new T.Scene()); for (const k of ['tPlan', 'tShade', 'tFace']) assert.equal(PAVING[k].value.image.width, 1, `${k} before its pictures are there`); assert.equal(PAVING.tLamps.value.image.width, BOX.w);
});

test('the pictures take their places together, or not at all', async () => {
  const { PAVING } = await import('../src/mat-street.js'), wide = g => g.textures.map(t => t.image.width);
  try { for (const [name, lost, want] of [['whole', null, [PLAN[0], SHADE[0], FACE]], ['torn', 'gate_plan', [1, 1, 1]]]) {
    // A browser's Image, near enough. The question mark makes Node read ground.js afresh, now that there is one.
    globalThis.Image = class { set src(v) { this.width = v.includes('gate_plan') ? PLAN[0] : v.includes('gate_shade') ? SHADE[0] : FACE; setTimeout(() => lost && v.includes(lost) ? this.onerror() : this.onload()); } };
    const { Ground } = await import(`../src/ground.js?${name}`), g = new Ground(new T.Scene()), first = g.textures.map(t => t.version); assert.deepEqual(wide(g), [1, 1, 1], name); await g.dressed; assert.deepEqual(wide(g), want, name);
    g.textures.forEach((t, i) => { assert.equal(Object.values(PAVING).some(u => u.value === t), true, 'the paint still reads the same texture'); assert.equal(t.version > first[i], !lost, 'and sends it to the chip again'); });
  } } finally { delete globalThis.Image; }
});
