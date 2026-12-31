import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, STEP } from '../src/sim.js';
import { HOME, NODES, SPOT, SPOTS, STORES, TURN_TIME } from '../src/config.js';
import { GateMesh, inside, onMesh } from '../src/navmesh.js';

const wall = spot => ({ ...SPOT[spot], spot, type: 'wall', hp: 55, age: 0 });
const point = ([x, z]) => ({ x, z });
function sample(from, route, check) {
  assert.ok(route?.length, 'expected a path');
  for (const to of route) {
    const dx = to.x - from.x, dz = to.z - from.z, n = Math.ceil(Math.hypot(dx, dz) * 12) || 1;
    for (let i = 0; i <= n; i++) check(from.x + dx * i / n, from.z + dz * i / n);
    from = to;
  }
}

test('the baked Recast floor reaches every play area, defense and store, leaving the houses out', () => {
  for (const [x, z] of [...Object.values(NODES), ...STORES, HOME]) assert.ok(onMesh(x, z));
  for (const { id, x, z } of SPOTS) assert.ok(onMesh(x, z), id);
  for (const [x, z] of [[-8, 1], [10, -6], [7, 10], [5, -22], [-18, 16]]) assert.ok(!onMesh(x, z));
});

test('Court gates cut the baked floor, including the long return via the Alley', () => {
  for (const court of ['main', 'cellar']) {
    const s = new Sim({ waves: [], items: {}, court }), mesh = new GateMesh([], court);
    const sites = [NODES.out, NODES.yardW, NODES.court, NODES.streetS, NODES.cellar, HOME, ...STORES];
    for (const a of sites) for (const b of sites) {
      const route = mesh.path(point(a), ...b);
      if (court === 'main' && (a === NODES.cellar) !== (b === NODES.cellar)) assert.equal(route, null);
      else sample(point(a), route, (x, z) => {
        assert.ok(onMesh(x, z) && s.walkable(x, z, .5), `${court} at ${x},${z}`);
      });
    }
    const home = mesh.path(point(NODES.out), ...HOME);
    assert.equal(home.some(p => p.x < -10), court === 'cellar');
  }
});

test('a yard wall has two detours, a full Cheddar barrier can cut off a street, and a spent one opens it', () => {
  const start = point(NODES.out);
  for (const x of [-1, 1]) {
    const path = new GateMesh([wall('yard')], 'main').path({ ...start, x }, 0, 17);
    sample({ ...start, x }, path, (u, v) => {
      if (Math.abs(v - SPOT.yard.z) < 1) assert.ok(u * x > 3);
    });
  }
  const it = wall('alleyM');
  assert.equal(new GateMesh([it], 'cellar').path(start, ...HOME), null);
  assert.ok(new GateMesh([it], 'cellar', true).path(start, ...HOME), 'cats can plan to chew through');
  it.spent = true;
  assert.ok(new GateMesh([it], 'cellar').path(start, ...HOME));
});

test('all wall layouts and cannon posts agree with the open streets and Court exit', () => {
  const floors = SPOTS.filter(s => s.kind === 'floor');
  const guns = SPOTS.filter(s => s.kind === 'cannon').map(s => ({ ...s, spot: s.id, type: 'gouda' }));
  for (const court of ['main', 'cellar']) {
    const s = new Sim({ items: {}, waves: [], court });
    for (let mask = 0; mask < 2 ** floors.length; mask++) {
      const walls = floors.filter((_, i) => mask & (1 << i)).map(s => wall(s.id));
      const open = (...spots) => !walls.some(w => spots.includes(w.spot));
      const alley = open('alleyN', 'alleyM', 'alleyS');
      const street = court === 'main' && open('throat', 'street');
      const cellar = court === 'cellar' && open('cellarA', 'cellarB');
      for (const gun of [null, ...guns]) {
        const mesh = new GateMesh(gun ? [...walls, gun] : walls, court);
        const check = (from, to, reachable) => {
          const route = mesh.path(point(from), ...to);
          assert.equal(!!route, reachable, `${court}, walls ${mask}, ${gun?.spot}, to ${to}`);
          if (route) sample(point(from), route, (x, z) => {
            assert.ok(onMesh(x, z) && s.walkable(x, z, .5));
            assert.ok(!mesh.boxes.some(b => inside(b, x, z)));
          });
        };
        check(NODES.out, HOME, street || alley);
        check(NODES.court, [16, 0], cellar);
      }
    }
  }
});

const quiet = [{ t: 999, type: 'grunt', n: 1, gap: 1, route: 'main' }];
const district = (items, court = 'main') => new Sim({ items, court, waves: quiet });

test('Great Move throws from the rim clear the corner houses and land in the open lane on time', () => {
  for (const pos of ['main', 'cellar']) {
    const s = district({ street: { type: 'net' }, cellarA: { type: 'net' } }, pos);
    const target = pos === 'main' ? SPOT.cellarA : SPOT.street;
    let curved = 0;
    for (let i = 0; i < 64; i++) {
      const a = i * Math.PI / 32;
      const c = Object.assign(s.spawn('grunt', 'main'), { x: 6.25 * Math.cos(a), z: 6.25 * Math.sin(a) });
      Object.assign(s.court, { pos, phase: 'turn', n: Math.round(TURN_TIME / STEP) - 1,
        angle: pos === 'main' ? Math.PI / 2 : 0, shout: true });
      s.stepCourt(STEP);
      if (c.ax || c.az) curved++;
      assert.equal(c.air, .85);
      for (let tick = 0; tick < 51; tick++) {
        s.stepCat(c, STEP);
        assert.ok(s.walkable(c.x, c.z, 0), `${pos} from ${i} at ${tick}`);
      }
      assert.equal(c.air, 0);
      assert.ok(Math.abs(c.x - target.x) <= 2 && Math.abs(c.z - target.z) <= 1.6);
      s.cats.length = 0;
    }
    assert.ok(curved > 0);
  }
});

test('a cat goes around the yard barricade, but stops and chews a full barrier', () => {
  const s = district({ yard: wall('yard'), throat: wall('throat') });
  const c = s.spawn('grunt', 'main');
  let outside = false;
  for (let i = 0; i < 720 && c.state === 'walk'; i++) {
    s.step({});
    if (Math.abs(c.z - SPOT.yard.z) < .5) outside ||= Math.abs(c.x) > 2.9;
    assert.ok(!s.nav.blocked(c.x, c.z));
  }
  assert.ok(outside);
  assert.equal(c.state, 'chew');
  assert.equal(c.wall.spot, 'throat');
  assert.equal(s.items[0].hp, 55);
  const before = s.nav.mesh('main');
  s.breakWall(c.wall, c);
  assert.notEqual(before, s.nav.mesh('main'));
  for (let i = 0; i < 90; i++) s.step({});
  assert.ok(c.z > SPOT.throat.z);
});

test('friends round the block to reach Bella without warping through it or a placed wall', () => {
  const s = district({ street: wall('street') }, 'cellar');
  Object.assign(s.bella, { x: -12.8, z: -12.5 });
  let alley = false;
  for (let i = 0; i < 720; i++) {
    s.step({});
    for (const p of s.poms) {
      assert.ok(Math.hypot(p.x - p.px, p.z - p.pz) < .35);
      assert.ok(s.walkable(p.x, p.z, .35, true) && !s.nav.blocked(p.x, p.z, 'pom'));
      if (p.x < -10 && Math.abs(p.z) < 2) alley = true;
    }
  }
  assert.ok(alley);
  assert.ok(s.poms.every(p => Math.hypot(p.x - s.bella.x, p.z - s.bella.z) < 3.5));
  assert.ok(!s.drain().some(e => e.type === 'puff'));
});

test('Daisy’s warning buys one detour, while an ordinary cat still springs the same net', () => {
  for (const warned of [false, true]) {
    const s = district({ street: { type: 'net', age: 0 } });
    s.memory = { trap: 'net' };
    s.poms.length = 0;
    Object.assign(s.bella, { x: -13, z: 0 }); Object.assign(s.indy, { x: -13, z: -1 });
    const c = s.spawn('grunt', 'main');
    Object.assign(c, { x: 0, z: 4, lane: 0, wary: warned }); s.route(c);
    let closest = 10;
    for (let i = 0; i < 180; i++) {
      s.step({});
      closest = Math.min(closest, Math.hypot(c.x, c.z - 9));
    }
    assert.equal(s.stats.netted, warned ? 0 : 1);
    assert.equal(s.drain().filter(e => e.type === 'dodge').length, warned ? 1 : 0);
    if (warned) { assert.ok(closest > 1.68); assert.ok(c.z > 11); assert.equal(c.wary, false); }
  }
});

test('a packed queue at a live wall cannot push the front row through; two Chonks make room too', () => {
  const s = district({ alleyM: wall('alleyM') });
  for (let i = 0; i < 10; i++) {
    const c = s.spawn(i < 2 ? 'chonk' : 'grunt', 'alley');
    Object.assign(c, { x: -12.8, z: -.2 - Math.floor(i / 2) }); s.route(c);
  }
  for (let tick = 0; tick < 50; tick++) {
    s.step({});
    for (const c of s.cats) assert.ok(c.z <= SPOT.alleyM.z - .88);
  }
  const [a, b] = s.cats;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.65);
  assert.ok(!s.items[0].spent);
});

test('Big Chonk leaves shoulder room at live defenses, including the cannon pedestal', () => {
  const s = district({ yard: wall('yard'), gunYard: { type: 'gouda', age: 0 } });
  const start = point(NODES.out);
  for (const actor of ['cat', 'chonk']) {
    const route = s.nav.mesh('main', actor).path(start, 0, -9);
    sample(start, route, (x, z) => assert.ok(!s.nav.blocked(x, z, actor)));
  }
  for (const [x, z] of [[3.2, -13.4], [5, -11]]) {
    assert.ok(s.nav.blocked(x, z, 'chonk'));
    assert.ok(!s.nav.blocked(x, z, 'cat'));
  }
});

test('after knockback the front row has to return to the wall before it can bite again', () => {
  const s = district({ alleyM: wall('alleyM') }), w = s.items[0];
  const c = Object.assign(s.spawn('grunt', 'alley'), { x: w.x, z: w.z - 1, lane: 0 });
  s.route(c); s.stepCat(c, STEP);
  assert.equal(c.state, 'chew');
  s.hit(c, 1, 0, -1, 7, 'gun');
  for (let i = 0; i < 30; i++) s.stepCat(c, STEP);
  assert.equal(w.hp, w.maxHp);
  assert.equal(c.state, 'walk');
  for (let i = 0; i < 60; i++) s.stepCat(c, STEP);
  assert.ok(w.hp < w.maxHp && c.state === 'chew');
});
