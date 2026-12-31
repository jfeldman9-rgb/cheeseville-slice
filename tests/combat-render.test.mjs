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

test('a crowd shares a contact glint and each fighter gets open rays in the team colour', () => {
  const { sprites } = scene();
  const hit = { ...at, type: 'hit', dmg: 1, by: 'bella' };
  const rays = s => rows(s.pool).filter(r => r[14] < 0);
  const flashes = s => rows(s.pool).filter(r => r[14] === 0 && r[7] < .09);
  sprites.react({ ...hit, dmg: .5 });
  assert.equal(rays(sprites).length, 0);
  sprites.react(hit);
  sprites.react({ ...hit, x: 2, by: 'indy' });
  const [gold, teal] = rays(sprites);
  assert.ok(gold[8] > gold[9] && gold[9] > gold[10]);
  assert.ok(teal[8] < teal[9] && teal[8] < teal[10]);
  assert.ok(gold[11] > teal[11]);
  assert.ok(gold[7] < .2);
  assert.equal(flashes(sprites).length, 1);
  sprites.newNight();
  sprites.react(hit);
  assert.equal(flashes(sprites).length, 1, 'no stale hit on the first tick of a new night');
  const calm = scene(.5).sprites;
  calm.react(hit);
  assert.equal(flashes(calm).length, 0);
  assert.ok(rays(calm)[0][18] < gold[18]);
  assert.ok(rows(calm.pool).length < rows(sprites.pool).length);
});

test('only a full first Gouda contact breaks the rind, on the same sprite as the star', () => {
  const e = { type: 'hit', by: 'gun', dmg: 1.5, x: .85, z: 7.2, dx: 0, dz: -1 };
  const light = s => rows(s.pool).filter(r => r[14] < 0);
  const { sprites } = scene(), calm = scene(.5).sprites;
  sprites.react(e);
  const [wheel] = light(sprites);
  assert.equal(wheel[14], -2);
  assert.ok(wheel[7] < .2 && wheel[8] > wheel[9] && wheel[9] > wheel[10]);
  assert.ok(Math.abs(wheel[2] - (e.z + .42)) < 1e-5 && wheel[6] < 0);
  sprites.react({ ...e, x: 1.4 });
  assert.deepEqual(light(sprites).map(r => r[14]), [-2, -1]);
  calm.react({ ...e, dmg: .5 });
  assert.equal(light(calm).length, 0);
  calm.react(e);
  assert.equal(light(calm).length, 1);
  assert.ok(light(calm)[0][18] < wheel[18]);
});

test('cats keep their face proportions when a hit and a landing coincide', async () => {
  const { Troupe, poseOf } = await import('../src/actors.js');
  const cats = new Troupe(new T.Scene(), 'zoomie');
  function height(sq) {
    cats.begin();
    cats.push({ x: 0, z: 0, yaw: 0, sq, flash: 1 }, poseOf('idle', 0));
    cats.end();
    const i = (cats.first + cats.keys.length) * 16;
    const root = cats.stage.data.slice(i, i + 12);
    const scale = j => Math.hypot(root[j], root[j + 4], root[j + 8]);
    assert.ok(Math.abs(scale(0) * scale(1) * scale(2) - 1) < 1e-5);
    return scale(1);
  }
  assert.ok(height(.3) > .7);
  assert.ok(height(.3) < height(.58) && height(.58) < .86);
  for (const sq of [.9, 1, 1.12]) assert.ok(Math.abs(height(sq) - sq) < 1e-5);
});

test('the strongest contact lights the street on time, hands off to the next, and clears with the night', async () => {
  const { LIGHT } = await import('../src/light.js');
  const { fx, sprites } = scene();
  fx.flash(3, 4, 2, .7, .25);
  assert.equal(fx.lights[0].k, .7);
  fx.update(1 / 60, 0);
  assert.ok(fx.lights[0].k < .7);
  for (let i = 0; i < 21; i++) fx.flash(i, i, 2, .5, .08);
  assert.equal(fx.lights.length, 8);
  fx.update(.085, 0);
  assert.equal(fx.lights.length, 0);
  sprites.react({ ...at, type: 'strike', n: 0, third: true });
  assert.equal(fx.impact.k, 0);
  sprites.react({ ...at, type: 'strike', n: 2, third: true });
  const k = fx.impact.k;
  fx.pulse(4, 1, 0, 0x36d6e0, 2, 1, .2);
  fx.update(.016, 0);
  const pos = LIGHT.uImpact.value, c = LIGHT.uImpactColor.value;
  assert.ok(pos.x < 0 && pos.w > 0);
  assert.ok(c.r > c.g && c.g > c.b);
  fx.update(.2, 0);
  fx.pulse(4, 1, 0, 0x36d6e0, 2, 1, .2);
  fx.update(.016, 0);
  assert.equal(pos.x, 4);
  assert.equal(pos.w, .25);
  assert.ok(c.g > c.r && c.b > c.r);
  fx.update(.25, 0);
  assert.equal(pos.w, 0);
  const calm = scene(.35);
  calm.fx.flash(3, 4, 2, .7);
  assert.ok(calm.fx.lights[0].k < .4);
  calm.sprites.react({ ...at, type: 'strike', n: 2, third: true });
  assert.ok(calm.fx.impact.k > 0 && calm.fx.impact.k <= .5 * k);
  calm.fx.update(.016, 0);
  calm.fx.clear();
  assert.equal(pos.w, 0);
  assert.equal(calm.fx.lights.length, 0);
});

test('the clockwork crown rises between two brass rings only on a connected third strike', () => {
  for (const calm of [1, .35]) {
    const { trails, sprites } = scene(calm);
    const send = n => {
      const e = { type: 'strike', n, third: true, ...at };
      trails.react(e);
      sprites.react(e);
    };
    send(0);
    assert.equal(rows(trails.pool).length + rows(sprites.pool).length, 0);
    send(3);
    const [gear, coronet, ...arcs] = rows(trails.pool);
    assert.equal(gear[15], -1);
    assert.equal(coronet[15], -2);
    assert.ok(gear[13] > coronet[13] && gear[14] < coronet[14]);
    assert.ok(gear[3] < coronet[3] && gear[5] > coronet[5]);
    assert.ok(gear[11] > 90 && coronet[11] > 90);
    assert.ok(Math.abs(coronet[6] - gear[6] - Math.PI / 12) < 1e-6);
    assert.equal(arcs.length, calm === 1 ? 2 : 1);
    for (const row of arcs) assert.equal(row[15], -1);
    const crowns = rows(sprites.pool).filter(r => r[12] === 63);
    assert.equal(crowns.length, 1);
    assert.ok(crowns[0][1] > 2 && crowns[0][3] > coronet[3]);
  }
});

test('the bark lights fur and paving together and lifts dust only when the wave reaches it', async () => {
  const { BARK_WAVE } = await import('../src/sprites.js');
  const { BARK_REACH, BARK_HALF } = await import('../src/sim.js');
  const { SHOW } = await import('../src/mat-street.js');
  const { figure } = await import('../src/mat-figure.js');
  const { trails, fx, sprites } = scene();
  const e = { type: 'bark', ...at };
  fx.mark('bark', at.x, at.z, 7.2, 0xffffff, .55, { angle: at.face });
  fx.boom(at.x, at.z, at.dx, at.dz);
  trails.react(e);
  sprites.react(e);
  const floor = rows(fx.marks);
  assert.equal(floor.length, 1, 'the floor pass no longer draws a duplicate set of hoops');
  assert.equal(floor[0][4], BARK_REACH);
  assert.equal(floor[0][7], BARK_WAVE.life);
  const first = rows(trails.pool)[0];
  assert.equal(first[13], BARK_REACH);
  assert.ok(Math.abs(first[12] - BARK_HALF) < 1e-5);
  assert.equal(first[5], BARK_WAVE.life);
  const dust = rows(sprites.pool).filter(r => r[23] > 1);
  assert.ok(dust.length >= 12);
  for (const r of dust) {
    const d = Math.hypot(r[0] - at.x, r[2] - at.z);
    assert.ok(d <= BARK_REACH);
    assert.ok(Math.abs(BARK_WAVE.radius(r[3]) - d) < 1e-5);
  }
  const shirt = figure('indy');
  assert.equal(shirt.userData.uniforms.sBoom, SHOW.sBoom);
  assert.equal(shirt.userData.uniforms.sBoomTo, SHOW.sBoomTo);
  assert.deepEqual(SHOW.sBoomTo.value, [at.dx, at.dz]);
  fx.update(.125, 0);
  const pulse = SHOW.sBoom.value;
  assert.equal(pulse[2], BARK_WAVE.radius(.125));
  assert.ok(pulse[3] > 0);
  fx.update(.4, 0);
  assert.equal(pulse[2], BARK_REACH);
  assert.equal(pulse[3], 0);
  shirt.dispose();
});

test('the rolling cheddar has a closed rind, inset holes in the tread and faces, and a cheaper shadow', async () => {
  const { rideWheel, MoveFx, RIDE_R } = await import('../src/movefx.js');
  const geo = rideWheel(), { position, normal } = geo.attributes;
  const edges = new Map(), ix = geo.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const tri = [...ix.slice(i, i + 3)];
    const [a, b, c] = tri.map(j => new T.Vector3().fromBufferAttribute(position, j));
    const average = new T.Vector3();
    tri.forEach((j, t) => {
      average.add(new T.Vector3().fromBufferAttribute(normal, j));
      const k = tri[(t + 1) % 3], key = Math.min(j, k) * position.count + Math.max(j, k);
      edges.set(key, (edges.get(key) || 0) + (j < k ? 1 : -1));
    });
    assert.ok(b.sub(a).cross(c.sub(a)).normalize().dot(average.normalize()) > .35, 'outward face');
  }
  assert.ok([...edges.values()].every(n => n === 0), 'no open edges');
  const mesh = new T.Mesh(geo);
  function height(origin, direction) {
    const ray = new T.Raycaster(new T.Vector3(...origin), new T.Vector3(...direction));
    return 2 - ray.intersectObject(mesh)[0].distance;
  }
  for (const s of [-1, 1]) {
    const face = (y, z) => height([2 * s, y, z], [-s, 0, 0]);
    assert.ok(face(.215, .182) < face(0, 0) - .1);
  }
  const tread = (x, a) => height([x, 2 * Math.cos(a), 2 * Math.sin(a)], [0, -Math.cos(a), -Math.sin(a)]);
  assert.ok(tread(.27, Math.PI / 6) < tread(.27, 0) - .06);
  assert.ok(Math.abs(tread(0, 0) - RIDE_R) < 1e-6);
  const move = new MoveFx(new T.Scene());
  assert.ok(move.shape.corners / 3 < 1836);
  assert.ok(move.dark.corners / 3 <= 240);
  geo.dispose();
});

test('a rolling skid stays on the same stones across frame rates and calms to one trail', () => {
  function roll(frames, calm = 1) {
    const { trails } = scene(calm);
    const move = trails.view.moves = { x: 0, z: 0 };
    const bella = { curl: 0, roll: .75 };
    const slots = new Set(trails.path);
    trails.react({ type: 'roll', x: 0, z: 0, dx: 0, dz: -1 });
    assert.equal(rows(trails.pool).length, calm === 1 ? 5 : 1);
    for (let i = 1; i <= frames; i++) {
      move.z = -5 * i / frames;
      trails.frame(.4 / frames, { bella });
    }
    const path = trails.path.slice(0, trails.laid + 1).map(p => p.toArray());
    assert.equal(path[0][1], move.z);
    assert.ok(path.length > 18);
    for (let i = 1; i < path.length; i++) {
      assert.ok(path[i][1] - path[i - 1][1] < .261);
      assert.ok(path[i][2] < path[i - 1][2]);
      assert.ok(path[i][3] < path[i - 1][3]);
    }
    assert.ok(trails.path.every(p => slots.has(p)), 'no new vertices in a roll');
    move.x += 74;
    trails.frame(.17, { bella });
    assert.ok(trails.path.every(p => slots.has(p) && p.y === -5));
    bella.roll = 0;
    trails.frame(.6, { bella });
    assert.ok(trails.path.every(p => p.w === 0));
    return path.flat();
  }
  const fast = roll(24), slow = roll(5, .35);
  assert.equal(fast.length, slow.length);
  assert.ok(fast.every((v, i) => Math.abs(v - slow[i]) < 1e-6));
});

test('the mozzarella weave has opposing strands, a double tie and a brief shower at lift-off', async () => {
  const { STRANDS } = await import('../src/trails.js');
  const { BOOKS } = await import('../src/sprites.js');
  for (const calm of [1, .35]) {
    const { trails, fx, sprites } = scene(calm);
    fx.net(at.x, at.z);
    const net = rows(trails.pool);
    assert.equal(net.length, STRANDS);
    assert.equal(net.filter(v => v[14] === 0).length, 2);
    const count = (STRANDS - 2) / 2;
    for (const side of [-1, 1]) assert.equal(net.filter(v => v[14] === side).length, count);
    for (const v of net) {
      assert.ok(v[13] < .05);
      assert.equal(v[15] < 1, calm < 1);
    }
    sprites.react({ ...at, type: 'net', n: 3 });
    const stars = rows(sprites.pool).filter(r => r[12] === BOOKS.star[0]);
    assert.equal(stars.length, calm === 1 ? 6 : 3);
    assert.ok(stars.every(r => r[3] > 2.2 && r[3] < 2.5 && r[5] > 0));
    trails.frame(2.43, null);
    trails.pool.gather();
    assert.equal(trails.pool.many, STRANDS);
    trails.frame(.25, null);
    trails.pool.gather();
    assert.equal(trails.pool.many, 0);
  }
});

test('a warning follows the actual wind-up and vanishes when interrupted without disturbing walls or reused slots', () => {
  const { fx, sprites } = scene(), cat = { id: 6, attack: .6, x: 1, z: 2 };
  function warn() {
    const i = fx.mark('warn', cat.x, cat.z, 1.5, 0xffffff, .6);
    sprites.react({ type: 'warn', id: cat.id, r: 1.5, t: .6, x: cat.x, z: cat.z });
    return i;
  }
  const slot = warn(), marks = fx.marks.geo.userData.places.a0;
  function frame(dt) {
    fx.update(dt, 0);
    sprites.frame(dt, { cats: [cat], shots: [], items: [], bella: {} });
    fx.marks.gather();
  }
  frame(.1);
  cat.x += .3; cat.attack = .12;
  frame(.4);
  const light = fx.impact.k;
  assert.ok(Math.abs(marks.getX(slot) - cat.x) < 1e-6);
  assert.ok(Math.abs(marks.getW(slot) - (.5 - .48)) < 1e-6);
  frame(.26);
  assert.equal(fx.marks.many, 1, 'the game paused the attack');
  assert.equal(fx.impact.k, light);
  cat.attack = 0;
  frame(.016);
  assert.equal(fx.marks.many, 0);
  cat.smash = .61;
  warn();
  frame(.2);
  assert.equal(fx.marks.many, 1, 'the wall keeps its own timer');
  frame(.42);
  assert.equal(fx.marks.many, 0);
  cat.smash = 0;
  warn();
  for (let i = 0; i < fx.marks.n; i++) fx.mark('ring', i, 0, 1, 0xffffff, .3);
  frame(.05);
  assert.equal(fx.marks.many, fx.marks.n, 'a new mark is independent of its predecessor');
  fx.clear();
  assert.equal(fx.windups.size, 0);
});

test('a successful parry adds gold around the ordinary bark only when the event says so', () => {
  for (const parried of [undefined, false, true]) {
    const { trails, sprites, fx } = scene();
    const e = Object.freeze({ type: 'bark', ...at, n: 2, target: 11, parried });
    trails.react(e);
    sprites.react(e);
    const hoops = rows(trails.pool).filter(v => v[4] === 5);
    const guard = hoops.filter(r => r[8] > r[9] && r[9] > r[10]);
    assert.equal(guard.length, parried ? 1 : 0);
    assert.equal(hoops.length - guard.length, 4);
    assert.equal(rows(sprites.pool).filter(r => r[14] < 0).length, parried ? 1 : 0);
    if (parried) {
      assert.ok(guard[0][14] < .5);
      assert.ok(fx.impact.k > 1);
    }
  }
});

test('Indy traces Extra Sharp from the actual animated grip and tip, independently of frame rate', async () => {
  const { Troupe, poseOf } = await import('../src/actors.js');
  for (const fps of [30, 60, 120]) {
    const { trails, fx } = scene();
    const indy = new Troupe(trails.view.scene, 'indy');
    trails.view.troupes = { indy };
    const step = (n, kind = 'slash', x = -2) => {
      indy.begin();
      indy.push({ x, z: 1, yaw: .4, scale: 1.2 }, poseOf(kind, n / fps, n / (.3 * fps)));
      indy.end();
      trails.frame(1 / fps, {});
    };
    const cut = () => fx.mark('arc', 0, 1, 1.5, 0xffffff, .18, { a: -1, y: .7 });
    cut();
    for (let i = 0; i <= Math.floor(.25 * fps); i++) {
      step(i);
      assert.ok(indy.blade.cutting);
      assert.deepEqual(trails.grips[0], indy.blade.base);
      const hit = new T.Vector3().copy(trails.tips[0]);
      assert.ok(hit.distanceTo(indy.blade.tip) < 1e-5);
      assert.ok(hit.y > .28 && trails.grips[0].y > .28, 'the weapon clears the paving');
      assert.ok(Math.abs(hit.distanceTo(trails.grips[0]) - 1.2) < 1e-5);
    }
    assert.ok(trails.time - trails.tips.at(-1).w >= .148, 'enough history for the entire fade');
    assert.ok(trails.tips[0].y < trails.tips.at(-1).y, 'the edge comes down');
    const blade = rows(trails.pool);
    assert.equal(blade.length, 1);
    assert.ok(blade[0][8] < blade[0][9] && blade[0][8] < blade[0][10], 'teal');
    const low = trails.tips[0].y;
    step(.3 * fps);
    assert.ok(trails.tips[0].y > low + .3, 'the wrist lifts into the recovery');
    const last = trails.tips[0].clone();
    step(0, 'idle');
    assert.equal(indy.blade.cutting, false);
    assert.deepEqual(trails.tips[0], last, 'the returning blade leaves no second stroke');
    trails.frame(.5, {});
    assert.equal(trails.mesh.visible, false);
    cut();
    step(0, 'slash', 4);
    assert.ok(trails.tips.every(p => p.equals(trails.tips[0]) && p.x > 2), 'no line back to the previous cut');
    trails.newNight();
    assert.equal(trails.cutUntil, 0);
  }
});

test('a loose helmet carries a silver glint without a second impact flash', () => {
  const { sprites } = scene();
  const cap = { cat: 'grunt', ...at, y: .95, k: 1, vx: 2, vy: 7, vz: -1 };
  sprites.view.helmets = [cap];
  sprites.react({ ...at, cat: cap.cat, type: 'helmet' });
  const bits = rows(sprites.pool);
  const glints = bits.filter(v => v[16] === 18);
  assert.equal(glints.length, 1);
  assert.deepEqual(Array.from(glints[0].slice(4, 7)), [cap.vx, cap.vy, cap.vz]);
  assert.ok(glints[0][1] > cap.y && glints[0][10] > glints[0][8]);
  assert.ok(bits.every(v => v[14] >= 0 && v[7] > .08));
  sprites.react({ ...at, x: 8, cat: cap.cat, type: 'helmet' });
  assert.equal(rows(sprites.pool).filter(v => v[16] === 18).length, 1, 'ignore a cap from another contact');
});

test('a group hit leaves small sprays and two banks of stars clear of the crown', () => {
  const { fx, sprites } = scene();
  const hit = { ...at, type: 'hit', dmg: 2, by: 'bella' };
  const spill = () => fx.burst(hit, 'drop', 8, 0xffbd70, { y: .9 });
  spill();
  const first = rows(sprites.pool).length;
  sprites.react(hit);
  const after = rows(sprites.pool).length;
  spill();
  assert.ok(rows(sprites.pool).length - after <= first / 2);
  sprites.newNight();
  fx.burst({ ...at, type: 'strike', third: true }, 'star', 7, 0xffb727);
  const sides = rows(sprites.pool).map(v => {
    const width = (v[4] * at.dz - v[6] * at.dx) / Math.hypot(v[4], v[6]);
    assert.ok(Math.abs(width) > .51, 'outside the centre line');
    return Math.sign(width);
  });
  assert.deepEqual(sides.sort(), [-1, -1, 1, 1]);
});
