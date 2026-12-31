import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, STEP } from '../src/sim.js';
import { ARC_R, CATS, HOME } from '../src/config.js';
import { roller } from '../src/physics.js';
import { streetWalls, gateRail } from '../src/physics-street.js';

const district = (items = {}) => new Sim({ items, waves: [] });
const wall = age => ({ type: 'wall', hp: 60, age });
const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
function next(s) {
  for (const group of [s.shots, s.blocks, s.dropped])
    for (const w of group) { w.px = w.x; w.pz = w.z; }
  s.tick++;
  s.stepShots(STEP); s.stepDropped();
}

test('a Gouda shot bowls through two cats, banks off cheddar and cannot score twice on the way back', () => {
  const s = district({ street: wall(0) });
  for (const z of [5, 6.5]) Object.assign(s.spawn('grunt', 'main'), { x: 0, z });
  const o = roller('shot', 0, 3.7, 0, 13);
  s.shots.push(o);
  for (let i = 0; i < 45; i++) {
    next(s);
    assert.ok(o.z < 8.2);
    assert.ok(o.y >= o.radius && o.spin >= o.prevSpin);
  }
  assert.equal(o.banks, 1);
  assert.equal(o.vz, -13);
  assert.equal(s.drain().filter(e => e.type === 'bounce').length, 1);
  assert.deepEqual([...o.hit], s.cats.map(c => c.id));
  for (const c of s.cats) {
    assert.equal(c.hp, CATS.grunt.hp - 1.5);
    assert.equal(c.shove.z, 5);
    assert.equal(c.kz, 5);
  }
  s.breakWall(s.items[0]);
  const second = roller('shot', 0, 7.9, 0, 13);
  s.shots.push(second);
  for (let i = 0; i < 12; i++) next(s);
  assert.ok(second.z > 10 && !second.banks);
});

test('a wheel on its narrow rim can just miss the cat beside its line', () => {
  const s = district();
  const front = Object.assign(s.spawn('grunt', 'main'), { x: .8, z: -12 });
  const side = Object.assign(s.spawn('grunt', 'main'), { x: -.98, z: -12 });
  const shot = roller('shot', 0, -14, 0, 13);
  s.shots.push(shot);
  for (let i = 0; i < 16; i++) next(s);
  assert.ok(shot.hit.has(front.id) && !shot.hit.has(side.id));
});

function bowlThroughCrowd(physics) {
  const s = district(), shot = roller('shot', 0, -28, 0, 13);
  s.shots.push(shot);
  for (let i = 0; i < 24; i++)
    Object.assign(s.spawn('grunt', 'main'), { x: i % 2 ? .4 : -.4, z: -26 + i * .7 });
  let high = 0;
  for (let i = 0; i < 89; i++) {
    next(s);
    physics?.advance(s, []);
    high = Math.max(high, physics ? physics.props.get(shot).now[1] : shot.y);
  }
  assert.equal(shot.hit.size, 24);
  assert.ok(high > 1.15 && high <= 1.4);
}

test('a succession of hits pops the wheel up but keeps it at bowling height', () => bowlThroughCrowd());

function springIntoQueue(physics) {
  const s = district({ throat: { type: 'swiss', age: 0 } });
  const c = s.spawn('grunt', 'main');
  s.fall(c, s.items[0]);
  const [x, z] = c.out;
  const other = Object.assign(s.spawn('grunt', 'main'), { x, z, stun: 5 });
  let beat, high = 0;
  for (let i = 0; i < 155; i++) {
    s.step({});
    physics?.advance(s, []);
    if (!beat && c.shove?.up) {
      beat = s.tick;
      assert.ok(s.onEighth() && s.canTrap(c));
      assert.equal(c.stun, 3);
      near(c.px, x); near(c.pz, z);
    }
    if (physics?.props.has(c)) high = Math.max(high, physics.props.get(c).now[1] - c.r);
    if (s.tick === beat + 8) assert.ok(Math.hypot(c.x - other.x, c.z - other.z) > .85);
  }
  assert.ok(beat);
  if (physics) {
    assert.ok(high > .6 && high < .75);
    assert.ok(!physics.props.has(c));
  }
}

test('the spring out of a crowded Swiss exit keeps the catch window and makes room', () => springIntoQueue());

test('the brass gate banks shots from the very first step and opens with the Court', () => {
  const fire = angle => {
    const s = district();
    s.court.angle = angle;
    const shot = roller('shot', 5.1, 0, 13, 0);
    s.shots.push(shot); next(s);
    return shot;
  };
  assert.equal(fire(0).vx, -13);
  assert.equal(fire(Math.PI / 2).vx, 13);
});

test('a dropped wheel keeps the hit direction, rebounds, settles and can be recovered exactly once', () => {
  const s = district(), wheels = s.wheels;
  const c = Object.assign(s.spawn('grunt', 'main'), { x: 2.65, z: 7, carry: true });
  s.hit(c, 1, 1, 0, 6);
  s.cats.length = s.poms.length = 0;
  const [w] = s.dropped;
  assert.ok(w.vx > 2 && Math.abs(w.vz) < .01);
  let bounced = false;
  for (let i = 0; i < 180; i++) {
    next(s);
    assert.ok(s.walkable(w.x, w.z, .35));
    if (w.y === w.radius && w.vy > 0) bounced = true;
  }
  assert.ok(w.x < 2 && w.spin > 2 && w.banks === 1 && bounced);
  near(w.y, w.radius); near(w.vx, 0); near(w.vz, 0);
  s.bella.x = w.x; s.bella.z = w.z;
  next(s); next(s);
  assert.equal(s.dropped.length, 0);
  assert.equal(s.wheels, wheels + 1);
  assert.equal(s.stats.recovered, 1);
});

test('a free Crown Combo throw skims the wall without entering a house and snapping back', () => {
  const s = district();
  const c = Object.assign(s.spawn('grunt', 'main'), { x: 2.5, z: 8, hp: 9 });
  Object.assign(s.bella, { x: 1.5, z: 7.5, face: Math.atan2(1, .5), combo: 3 });
  s.crown();
  assert.ok(c.air > 0);
  for (let i = 0; i < 60 && c.air > 0; i++) {
    const x = c.x, z = c.z;
    s.stepCat(c, STEP);
    assert.ok(s.walkable(c.x, c.z, 0));
    assert.ok(Math.hypot(c.x - x, c.z - z) < .5);
  }
  assert.ok(c.air === 0 && c.z > 9 && s.walkable(c.x, c.z, c.r));
});

test('the turntable carries loose wheels around and turns their momentum too', () => {
  const s = district(), o = roller('drop', 2, 0, 3, 0);
  s.dropped.push(o);
  s.court.phase = 'turn';
  for (let i = 0; i < 100 && s.court.phase === 'turn'; i++) s.stepCourt(STEP);
  near(o.x, 0); near(o.z, 2); near(o.vx, 0); near(o.vz, 3); near(o.yaw, 0);
});

test('the Great Wheel spins back to its cradle without flipping the seal', () => {
  const s = district(), g = s.great;
  for (let i = 0; i < 100; i++) { g.pull = 3; s.stepGreat(STEP); }
  const outward = g.spin, yaw = g.yaw;
  assert.ok(g.s > .8 && outward < -.6 && g.omega < 0);
  s.stepGreat(STEP);
  near(g.yaw, yaw); assert.ok(g.omega > 0 && g.spin > outward);
  for (let i = 0; i < 100; i++) s.stepGreat(STEP);
  near(g.s, 0); near(g.x, HOME[0]); near(g.z, HOME[1]); near(g.omega, 0);
});

function rollPastYard(physics) {
  const s = district({ yard: wall(0) }), g = s.great, w = s.items[0];
  let stop;
  for (let i = 0; i < 3600 && !s.outcome; i++) {
    g.px = g.x; g.pz = g.z; g.pull = 7;
    s.tick++; s.stepGreat(STEP);
    physics?.advance(s, []);
    if (physics) {
      const a = physics.props.get(g).now;
      assert.ok(Math.hypot(g.x - a[0], g.z - a[2]) < .03);
    }
    if (w.hp < w.maxHp && !w.spent) {
      stop ??= g.s;
      near(g.s, stop);
      assert.ok(g.x + 1.28 < w.x - w.w / 2);
    }
  }
  assert.ok(stop && w.spent && g.s > stop + 5);
}

test('the end of a yard wall stops the Great Wheel before its rim sinks into cheese', () => rollPastYard());

test('only Vintage blocks can bowl through cats and each block owns its hits', () => {
  for (const age of [0, 1, 2]) {
    const s = district({ cellarA: wall(age) }), w = s.items[0];
    s.breakWall(w, { x: w.x - 1, z: 0 });
    if (age !== 2) { assert.equal(s.blocks.length, 0); continue; }
    assert.equal(s.blocks.length, 3);
    assert.equal(new Set(s.blocks.map(o => o.hit)).size, 3);
    for (const o of s.blocks) assert.ok(o.vx < 0 && o.vy > 0);
    for (let i = 0; i < 80; i++) next(s);
    assert.equal(s.blocks.length, 0);
  }
});

test('the Jolt shell has real street edges, no seams at intersections and a moving rail', () => {
  const shell = streetWalls();
  const contains = (boxes, x, z) => boxes.some(b => {
    const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    return Math.abs(dx * c - dz * s) <= b.w && Math.abs(dx * s + dz * c) <= b.d;
  });
  for (const [x, z] of [[0, -17.2], [0, -8.2], [-12.8, -10], [-12.8, 13], [0, 5.9], [0, 11.5], [6, 0]])
    assert.ok(!contains(shell, x, z), `gap at ${x},${z}`);
  for (const [x, z] of [[3.3, 9], [-15.3, 2], [17.6, 0], [-15, 21.1]]) assert.ok(contains(shell, x, z));
  assert.ok(contains(gateRail(0), ARC_R, 0));
  assert.ok(!contains(gateRail(Math.PI / 2), ARC_R, 0));
  assert.ok(contains(gateRail(Math.PI / 2), 0, ARC_R));
});

// Optional native regression test. The normal Node suite neither downloads
// nor instantiates WASM. Run JOLT_SMOKE=1 node --test tests/physics.test.mjs
// after rebuilding the vendored module.
if (process.env.JOLT_SMOKE === '1') test('Jolt rebounds, applies impulses and releases all per-night bodies without changing the game', async t => {
  const { readFile } = await import('node:fs/promises');
  const { default: init } = await import('../vendor/jolt/jolt.js');
  const { Physics } = await import('../src/jolt.js');
  const wasm = await readFile(new URL('../vendor/jolt/jolt.wasm', import.meta.url));
  const physics = new Physics(await init({ locateFile: () => 'data:application/wasm;base64,' + wasm.toString('base64') }));
  t.after(() => physics.dispose());

  bowlThroughCrowd(physics);
  physics.clear();
  springIntoQueue(physics);
  physics.clear();
  rollPastYard(physics);
  physics.clear();

  const s = district({ street: wall(2) }), g = s.great;
  const c = Object.assign(s.spawn('grunt', 'main'), { x: 0, px: 0, z: 0, pz: 0 });
  const h = { x: 2.2, y: 1, z: 7, k: 1, ry: 0, vx: 5, vy: 6.5, vz: 0, sx: 8, sz: 4 };
  const shot = roller('shot', 0, 5, 0, 13);
  s.shots.push(shot); s.push(c, 1, 0, 6);
  const state = () => JSON.stringify([s.tick, s.stats, s.cats, s.items, s.shots, s.blocks, s.great]);
  let rebound = false, lift = 0, top = 0, banked = false, tumbling = false;
  for (let i = 0; i < 240; i++) {
    g.px = g.x; g.pz = g.z; g.pull = 2; s.stepGreat(STEP);
    if (i === 40) {
      assert.equal(physics.defenses.size, 1);
      s.breakWall(s.items[0]); physics.shatter(s.drain().find(e => e.type === 'wallbreak'));
      assert.equal(physics.chips.length, 6);
    }
    next(s);
    const before = state();
    physics.advance(s, [h]);
    assert.equal(state(), before);
    const pose = o => physics.props.get(o)?.now;
    near(pose(g)[0], g.x, .04); near(pose(g)[2], g.z, .04);
    assert.ok(pose(g).every(Number.isFinite));
    rebound ||= pose(h)[7] < -.1;
    top = Math.max(top, h.y);
    if (pose(c)) lift = Math.max(lift, pose(c)[1] - c.r);
    if (pose(shot)) banked ||= shot.banks > 0 && pose(shot)[9] < 0 && pose(shot)[8] > 0;
    if (physics.chips.length) {
      const chip = pose(physics.chips[0]);
      tumbling ||= chip[1] > 1.4 && Math.abs(chip[3]) > .1;
    }
  }
  assert.ok(rebound && top > 1.8 && lift > .15 && banked && tumbling);
  assert.equal(physics.defenses.size, 0);
  assert.equal(physics.chips.length, 0);
  physics.clear();
  assert.equal(physics.props.size, 0);

  // Reuse the same native world. Both helmets fall asleep before the
  // surface under them moves. Only the one on the deck rides the turn.
  const other = district({ street: wall(0) });
  const deck = { x: 2, y: .19, z: 0, vx: 0, vy: 0, vz: 0, sx: 0, sz: 0, ry: 0, k: 1 };
  const onWall = { ...deck, x: 1, y: 1.92, z: 9 };
  const run = n => {
    for (let i = 0; i < n; i++) {
      other.tick++; other.stepCourt(STEP);
      physics.advance(other, [deck, onWall]);
    }
  };
  run(480);
  assert.ok(deck.still && onWall.still && physics.idle);
  other.court.phase = 'turn'; run(100);
  near(deck.x, 0); near(deck.z, 2);
  near(onWall.z, 9); near(onWall.y, 1.91, .01);
  other.items[0].hp *= .25; run(210);
  near(onWall.y, 1.72 * (.45 + .55 * .25) + .19, .01);
  other.breakWall(other.items[0]); run(210);
  near(onWall.y, .19, .01);
  assert.equal(physics.defenses.size, 0);
});
