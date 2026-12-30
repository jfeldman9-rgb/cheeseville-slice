// The characters: blows that land when the simulation says so, eyes and limbs where they belong, and the finished model behind ?bella=glb. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { read, examine } from '../tools/check-glb.mjs';           // also tells Node where "three" is

const T = await import('three'), { poseOf, ASKED, BLOW, Troupe } = await import('../src/actors.js'), { createCharacter, PIVOT, FACTORIES } = await import('../src/characters.js'), { ASSET_MANIFEST, fileFor, wanted, faults, hitAt } = await import('../src/assets.js'), { Hero, clipFor } = await import('../src/hero.js'), { Sim } = await import('../src/sim.js');
const ENTRY = ASSET_MANIFEST.chr_bella, LENGTH = { idle: 4 / 3, idle_look: 2, run: 2 / 3, crown_combo_1: 1 / 3, crown_combo_2: 1 / 3, crown_combo_3: 16 / 30, bark: 0.6, wheel_roll: 0.8, hit_react: 1 / 3, curl_up_recover: 2, laugh: 4 / 3, victory: 4 / 3, window_rest: 8 / 3 }, len = n => LENGTH[n];

// One whole combo out of the real simulation: for every step of each swing, what view.js would ask for, and the step on which the blow landed.
function combo() {
  const s = new Sim({ items: {}, waves: [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }] }), b = s.bella, out = []; s.poms.length = 0; let swing = null;
  for (let i = 0; i < 300 && out.length < 4; i++) {
    const was = b.strike; s.step({ hold: true }); const events = s.drain();
    if (b.strike > was) out.push(swing = { combo: b.combo, len: b.swingLen, x: [], blow: null }); if (!swing) continue; if (b.strike > 0) swing.x.push(1 - b.strike / b.swingLen); if (events.some(e => e.type === 'strike')) swing.blow = swing.x.length - 1;
  }
  return out.slice(0, 3);
}
// How far in front of her a point on a part is, in metres before she is scaled up.
function front(kind, x, part, at) {
  const p = poseOf(kind, 0, x), w = p.whole, a = p[part], m = new T.Matrix4().compose(new T.Vector3(...PIVOT[part]), new T.Quaternion().setFromEuler(new T.Euler(a[0], a[1], a[2], 'YXZ')), new T.Vector3().setScalar(a[3] || 1)), body = new T.Matrix4().makeRotationX(w[3] ? w[0] : 0);
  return new T.Vector3(...at).applyMatrix4(m).applyMatrix4(body).z + (w[3] ? w[2] : 0);
}

test('every blow of the combo is seen to land within a frame of the step it lands on', () => {
  const swings = combo(); assert.deepEqual(swings.map(s => s.combo), [1, 2, 3]);
  for (const s of swings) {
    const kind = ['swipeR', 'swipeL', 'butt'][s.combo - 1], [part, at] = kind === 'butt' ? ['head', [0, 0.72, 0]] : [kind === 'swipeR' ? 'armR' : 'armL', [0, -0.24, 0.05]], z = s.x.map(x => front(kind, x, part, at)), most = Math.max(...z), first = z.findIndex(v => v > most - 0.03);
    assert.ok(s.blow !== null, 'the simulation says when'); assert.ok(Math.abs(first - s.blow) <= 1, `${kind}: furthest forward on step ${first}, the blow lands on step ${s.blow}`); assert.ok(Math.abs(s.x[s.blow] - BLOW[kind]) < 1.01 / s.len, `${kind}: BLOW is ${BLOW[kind]}, the simulation says ${s.x[s.blow]}`);
    // The finished model too: its hit frame, on that very step.
    const [name, time, snap] = clipFor(kind, 0, s.x[s.blow], len); assert.equal(name, `crown_combo_${s.combo}`); assert.ok(snap, 'a swing never waits for a fade'); assert.ok(Math.abs(time - hitAt(ENTRY.clips[name])) <= 1.01 / 30, `${name} is at ${(time * 30).toFixed(2)}`);
  }
});

test('what was asked for is kept for a model with clips of its own', () => { poseOf('march', 3.25, 1); assert.deepEqual({ ...ASKED }, { kind: 'march', t: 3.25, x: 1 }); });

test('every pose has a clip, and no clip is asked for a moment it does not have', () => {
  for (const kind of ['idle', 'march', 'run', 'swipeR', 'swipeL', 'butt', 'bark', 'ride', 'dizzy', 'up']) for (let i = 0; i <= 40; i++) for (const now of [{}, { ouch: 0.1 }, { curl: 2.2 - i * 0.055, bark: i * 0.0075 }, { show: 'window' }, { show: 'dawn' }]) {
    const [name, time] = clipFor(kind, i * 0.37, i / 40, len, now); assert.ok(name in ENTRY.clips, name); assert.ok(time >= 0 && time <= len(name) + 1e-9, `${kind}: ${name} at ${time}`);
  }
  assert.equal(clipFor('idle', 1, 0, len, { ouch: 0.1 })[0], 'hit_react'); assert.equal(clipFor('butt', 1, 0.5, len, { ouch: 0.1 })[0], 'crown_combo_3', 'being hurt never cuts a swing short');
  assert.ok(Math.abs(clipFor('bark', 0, 0, len, { bark: 0.1 })[1] - 0.4) < 1e-9, 'the bark peaks a tenth of a second in');
});

test('everyone has eyes, and they look forward', () => {
  for (const n of ['bella', 'indy', 'pom', 'grunt', 'zoomie', 'chonk']) {
    const g = createCharacter(n).head, p = g.attributes.position, l = g.attributes.look, m = g.attributes.normal; let eyes = 0, ahead = 0; for (let i = 0; i < p.count; i++) if (l.getZ(i) > 0.88 && p.getZ(i) > 0.2 && Math.abs(p.getX(i)) > 0.05 && Math.abs(p.getY(i) - 0.27) < 0.08) { eyes++; if (m.getZ(i) > 0) ahead++; }
    assert.ok(eyes > 60, `${n} has ${eyes} corners of eye`); assert.ok(ahead / eyes > 0.75, `${n}: ${ahead} of ${eyes} face forward`);
  }
});

test('the model that ships is the one with a licence for everywhere, and it passes every check', async () => {
  // Bella v4 was made with Hunyuan3D-2, whose licence leaves out the EU, the UK and South Korea. It must never be in this folder.
  const dir = new URL('../assets/models/', import.meta.url), files = fs.readdirSync(dir); assert.deepEqual(files, ['chr_bella.glb']);
  assert.equal(createHash('sha256').update(fs.readFileSync(new URL('chr_bella.glb', dir))).digest('hex'), '1c5e856585b3cf9b7c5a4c5258a1cdb86a8de51475906425c0fd973393373a32', 'this is not Bella v3. If Game Art sends a newer one, check its licence first, then change this line');
  const r = await examine(new URL('chr_bella.glb', dir), ENTRY); assert.deepEqual(r.wrong, []); assert.equal(r.rows.length, 16); for (const c of r.rows) if (c.hit && c.name !== 'bark') assert.equal(c.reach, c.hit, `${c.name} reaches furthest on its hit frame`);
});

test('one file for everybody, or one for each tier', () => {
  assert.equal(fileFor(ENTRY, 'desktop'), 'assets/models/chr_bella.glb'); const two = { url: { phone: 'a.glb', desktop: 'a_hero.glb' } }; assert.equal(fileFor(two, 'desktop'), 'a_hero.glb'); assert.equal(fileFor(two, 'phone'), 'a.glb'); assert.equal(fileFor(two, 'tablet'), 'a.glb');
  assert.ok(wanted(ENTRY, '?bella=glb')); assert.ok(!wanted(ENTRY, '')); assert.ok(!wanted(ENTRY, '?bella=1'));
});

test('a model with something missing is turned away, in words', async () => {
  const { gltf } = await read(new URL('../assets/models/chr_bella.glb', import.meta.url)); gltf.animations = gltf.animations.filter(a => a.name !== 'run'); assert.deepEqual(faults(gltf, ENTRY), ['no clip run']); assert.match(faults(gltf, { ...ENTRY, limits: { ...ENTRY.limits, tris: 100 } }).join(), /triangles, over 100/);
});

test('without the flag nothing loads; with it, a model that will not load leaves the built-in Bella and says so once', async () => {
  const view = { renderer: {}, tier: { name: 'phone' }, troupes: { bella: { actor: null } }, scene: new T.Scene() }, said = [], warn = console.warn, before = globalThis.location; console.warn = (...a) => said.push(a.join(' '));
  try {
    const quiet = new Hero(view); assert.equal(quiet.state, 'off'); quiet.frame(0.016, null); quiet.newNight(); assert.equal(view.troupes.bella.actor, null);
    globalThis.location = { search: '?bella=glb' }; const h = new Hero(view); for (let i = 0; i < 200 && h.state === 'loading'; i++) await new Promise(f => setTimeout(f, 10)); h.frame(0.016, null); h.newNight();
    assert.equal(h.state, 'failed'); assert.equal(view.troupes.bella.actor, null); assert.equal(said.length, 1); assert.match(said[0], /built-in Bella/); assert.equal(h.bytes(), 0);
  } finally { console.warn = warn; globalThis.location = before; }
});

// ---------- close up, from behind ----------
// The corners of a part, by what they are made of. The fourth look is how open a spot is, the first how much light of its own it keeps.
const corners = g => { const { position: p, look: l, color: c } = g.attributes; return Array.from({ length: p.count }, (_, i) => ({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), own: l.getX(i), metal: l.getY(i), smooth: l.getZ(i), lum: 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i) })); };

test('what is sewn on a cape is not behind the tail', () => {
  for (const [name, wide] of [['bella', 0.13], ['indy', 0.12], ['pom', 0.12]]) {
    const p = createCharacter(name), sign = corners(p.cape).filter(c => c.metal > 0.5 && c.metal < 0.6 && Math.abs(c.smooth - 0.74) < 0.01), tail = corners(p.tail), way = Math.sign(tail.reduce((s, c) => s + c.x, 0)); assert.ok(sign.length > 8, `${name} has a sign`);
    const mid = sign.reduce((s, c) => s + c.x, 0) / sign.length; assert.ok(mid * way < 0.03, `${name}: his tail is on the ${way > 0 ? 'left' : 'right'}, and so is his sign, ${mid.toFixed(2)} m out`); for (const c of sign) assert.ok(Math.abs(c.x - mid) < wide + 0.02 && c.z < 0, name);
  }
});

test('capes have a second line of gold above the hem, and it throws no shadow', () => {
  for (const name of ['bella', 'indy', 'pom']) {
    const g = createCharacter(name).cape, gold = corners(g).filter(c => c.metal > 0.95), low = Math.min(...gold.map(c => c.y)), high = gold.filter(c => c.y > low + 0.07); assert.ok(high.length > 20, `${name}: ${high.length} corners of it`); assert.ok(gold.every(c => c.y < -0.3), 'it runs near the hem, not across his back');
  }
});

test('black fur is layered: dark at the root, pale at the tip, and never brighter than a glint', () => {
  for (const name of ['bella', 'indy']) {
    const fur = corners(createCharacter(name).head).filter(c => c.metal === 0 && c.smooth < 0.2 && c.z < 0.05), lit = fur.filter(c => c.own > 0.5), deep = fur.filter(c => c.lum < 0.025); assert.ok(lit.length > 20, `${name}: ${lit.length} tips catch the light`); assert.ok(deep.length > lit.length * 2, `with more dark between them: ${deep.length} to ${lit.length}`);
    assert.ok(Math.max(...fur.map(c => c.own * c.lum)) < 0.35, 'a highlight, not a lamp'); const mean = l => l.reduce((s, c) => s + c.lum, 0) / l.length; assert.ok(mean(lit) > 4 * mean(deep), name); assert.ok(mean(fur) < 0.09, `${name} is still black: ${mean(fur).toFixed(3)}`);
  }
});

test('a cat says where his eyes are, and nobody with stars round his head does', () => {
  const cats = new Troupe(new T.Scene(), 'grunt'); cats.begin(); cats.push({ x: 2, z: -5, yaw: 0, scale: 1.2 }, poseOf('idle', 0)); cats.push({ x: 0, z: -5, yaw: Math.PI / 2 }, poseOf('run', 0.1)); cats.push({ x: 4, z: -5, yaw: 0 }, poseOf('dizzy', 0)); cats.end(); assert.equal(cats.stood, 3); assert.equal(cats.awake, 2);
  const [x, y, z, sx, , , fx, fz] = cats.eyes; assert.ok(Math.abs(x - 2) < 0.12 && y > 0.8 && y < 1.5 && z > -5 + 0.25 && z < -5 + 0.75, `${[x, y, z]}`); assert.ok(Math.abs(sx - 0.18) < 0.02, 'as far apart as he is big'); assert.ok(fz > 0.95 && Math.abs(fx) < 0.2, 'he looks along his way'); assert.ok(cats.eyes[14] > 0.9, 'and so does the next'); cats.begin(); assert.equal(cats.awake, 0);
  assert.equal(new Troupe(new T.Scene(), 'bella').eyes, null, 'heroes keep theirs to themselves');
});

test('on a small map everybody throws a plainer shadow, and its outline stays', async () => {
  const { Stage, PIECE } = await import('../src/batch.js'), R = 110, DOT = 24 / 1024, all = PIECE * 3;
  const cast = (name, dot) => { const scene = new T.Scene(), stage = Stage.of(scene); stage.dot = dot; const who = new Troupe(scene, name); return { stage, who, map: who.stage.shadows.moving, n: who.shadow.corners }; };
  // What the map holds of him, dot by dot: the far side of everything.
  const held = ({ stage, who, map, n }, yaw) => {
    who.begin(); who.push({ x: 0, z: 0, yaw }, poseOf('idle', 0)); who.end(); const out = new Uint8Array(R * R), d = map.data, m = stage.data, at = Array.from({ length: n }, (_, c) => {
      const o = ((who.shadow.first + Math.floor(c / all)) * map.step + 1) * 4 + c % all * 4, j = (who.first + d[o + 3]) * 16, [x, y, z] = [0, 1, 2].map(r => m[j + r * 4] * d[o] + m[j + r * 4 + 1] * d[o + 1] + m[j + r * 4 + 2] * d[o + 2] + m[j + r * 4 + 3]); return [x / DOT + R / 2, (y * 0.6 - z * 0.8) / DOT + R / 3]; });
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = at.slice(i, i + 3), D = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (D > -1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y < Math.min(R, Math.max(a[1], b[1], c[1]) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x < Math.min(R, Math.max(a[0], b[0], c[0]) + 1); x++) {
        const X = x + 0.5 - a[0], Y = y + 0.5 - a[1], u = (X * (c[1] - a[1]) - Y * (c[0] - a[0])) / D, w = ((b[0] - a[0]) * Y - (b[1] - a[1]) * X) / D; if (u >= 0 && w >= 0 && u + w <= 1) out[y * R + x] = 1; }
    } return out;
  };
  for (const name of Object.keys(FACTORIES)) {
    const full = cast(name), plain = cast(name, DOT); assert.equal(cast(name, DOT / 2).n, full.n, `${name}: a fine map holds all of him`); assert.ok(plain.n < full.n * 0.8, `${name}: ${plain.n / 3} triangles of ${full.n / 3}`);
    let area = 0, off = 0; for (let i = 0; i < 6; i++) { const a = held(full, i * 1.05), b = held(plain, i * 1.05); for (let k = 0; k < a.length; k++) { area += a[k]; off += a[k] !== b[k]; } } assert.ok(area > 6 * 600, `${name}: ${area}`); assert.ok(off < area * 0.06, `${name}: ${(off / area * 100).toFixed(1)}% of his shadow is off`);
  }
});

test('no triangles go into what is too small to see, so a crowd fits on a phone', async () => {
  const { PIECE } = await import('../src/batch.js'), most = { bella: 98, indy: 88, pom: 66, grunt: 40, zoomie: 41, chonk: 75 }, v = [0, 1, 2].map(() => new T.Vector3());          // packs of PIECE triangles, helmets not counted
  for (const [name, packs] of Object.entries(most)) {
    let all = 0; for (const [part, g] of Object.entries(createCharacter(name))) {
      const p = g.attributes.position, ix = g.index, n = (ix || p).count; if (part !== 'hat') all += n / 3;
      for (let i = 0; i < n; i += 3) { v.forEach((c, j) => c.fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j)); assert.ok(Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])) > 0.004, `${name}, ${part}: a triangle of under 4 mm`); }
    }
    assert.ok(Math.ceil(all / PIECE) <= packs, `${name}: ${all} triangles are ${Math.ceil(all / PIECE)} packs, not ${packs}`);
  }
});
