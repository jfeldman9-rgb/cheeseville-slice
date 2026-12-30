import test from 'node:test';
import assert from 'node:assert/strict';
import { SPOT, SPOTS, CATS, NET_RADIUS, trapRadius, GUN_RANGE } from '../src/config.js';
import { coverage } from '../src/coverage.js';
import { Sim } from '../src/sim.js';
import { bamaPraise, inspectDefense, placementHint } from '../src/ui.js';
import * as P from '../src/plan.js';

test('Bama names the best net at dawn and celebrates a safe Wheel even without a catch', () => {
  const catches = new Map([['alleyM', 8], ['cellarB', 21], ['street', 2]]);
  assert.match(bamaPraise(catches), /end of the cellar caught 21 cats, Bella/);
  for (const spot of SPOTS.filter(s => s.kind === 'floor')) {
    const text = bamaPraise(new Map([[spot.id, 1]]));
    assert.match(text, /caught 1 cat, Bella/);
    assert.doesNotMatch(text, /undefined/);
  }
  catches.clear();
  assert.match(bamaPraise(catches), /Great Wheel is safe, Bella/);
  assert.doesNotMatch(bamaPraise(catches), /net|caught/);
});

test('each gun outline stops at obstructions and stays within Bark’s reach', () => {
  for (const court of ['cellar', 'main']) {
    const street = new Sim({ items: {}, waves: [], court });
    for (const spot of SPOTS.filter(s => s.kind === 'cannon')) {
      const points = coverage(spot, 'gouda', court);
      const distance = points.map(([x, z]) => Math.hypot(x - spot.x, z - spot.z));
      assert.ok(Math.min(...distance) < 3, 'a house or the edge of the square blocks the shot');
      assert.ok(Math.max(...distance) > GUN_RANGE - 0.11, 'a clear shot uses the full lane');
      for (const [x, z] of points) assert.ok(street.canAim(spot, { x, z }), spot.id);
    }
    // The rear of the gate house stands just east of this post.
    assert.equal(street.canAim(SPOT.gunYard, { x: 11, z: -11 }), false);
    assert.ok(street.canAim(SPOT.gunYard, { x: 0, z: -11 }));
    assert.equal(street.canAim(SPOT.gunYard, { x: -10, z: -11 }), false);
  }
});

test('planning shows normal net reach, the Swiss trigger and the direction of a wall', () => {
  const span = (points, axis) => Math.max(...points.map(p => p[axis])) - Math.min(...points.map(p => p[axis]));
  for (const spot of SPOTS.filter(s => s.kind === 'floor')) {
    const r = CATS.grunt.r, wall = coverage(spot, 'wall');
    for (const [type, radius] of [['net', NET_RADIUS + r], ['swiss', trapRadius(r)]]) {
      const points = coverage(spot, type);
      for (const [x, z] of points) assert.ok(Math.abs(Math.hypot(x - spot.x, z - spot.z) - radius) < 1e-6);
    }
    const width = spot.side ? 1 : 0;
    assert.ok(Math.abs(span(wall, width) - spot.w) < 1e-6);
    assert.ok(span(wall, width) > span(wall, 1 - width));
  }
});

test('inspection explains the actual age and only the cats attracted by that cheese', () => {
  const g = P.newGame(), before = P.copy(g);
  assert.match(inspectDefense(g, 'alleyN'), /three blocks.*1 extra cat via Alley/);
  assert.deepEqual(g, before);
  g.night = 1;
  g.items.street = { type: 'net', age: 1 };
  g.items.cellarB = { type: 'swiss', age: 1 };
  g.items.gunYard = { type: 'gouda', age: 2 };
  assert.match(inspectDefense(g, 'street'), /6 ordinary cats.*10 s.*1 extra cat via Court/);
  assert.match(inspectDefense(g, 'cellarB'), /dizzy for 4 s/);
  assert.match(inspectDefense(g, 'gunYard'), /every 2 s/);
  // All four Court grunt groups are already drawing their extra cats.
  g.items.throat = { type: 'net', age: 2 };
  g.items.yard = { type: 'wall', age: 1 };
  assert.doesNotMatch(inspectDefense(g, 'street'), /extra cat/);
});

test('placement advice distinguishes a chalk trade, a last-wheel purchase and a free move', () => {
  const g = P.newGame();
  const hint = k => placementHint(g, k, P.affordableChalk(g), P.previewExtra(g, k));
  assert.match(hint('net'), /skips the alley net/);
  P.buildChalk(g);
  assert.match(hint('net'), /1 wheel left/);
  assert.match(hint('wall'), /last wheels.*Great Wheel/);
  g.wheels = 7;
  assert.match(hint('gouda'), /clear shots/);
  g.items.gunYard.age = 1;
  assert.match(hint('gouda'), /move free.*Fresh/);
  assert.equal(g.items.gunYard.age, 1);
  assert.equal(g.wheels, 7);
});

test('Daisy explains the original comparison, including a draw, after the player edits', () => {
  const g = P.newGame();
  assert.match(P.daisyReply(g).reason, /Main Street and the Cellar are weaker/);
  P.erase(g);
  assert.equal(P.place(g, 'net', 'street'), '');
  assert.equal(P.place(g, 'swiss', 'cellarB'), '');
  const reply = P.daisyReply(g);
  assert.equal(reply.route, 'alley');
  assert.match(reply.reason, /breaks a tie/);
  assert.equal(P.place(g, 'net', 'yard'), '');
  assert.match(P.daisyReply(g).reason, /alley is weaker/);
  assert.match(reply.reason, /breaks a tie/);
});
