import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim.js';
import { HOME, NODES, SPOT, SPOTS, STORES } from '../src/config.js';
import { GateMesh, onMesh } from '../src/navmesh.js';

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
