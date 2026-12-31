// Local navigation. Daisy's orders still choose a street, and the Court
// can still throw riders. Here we decide how to reach the next order.
import { GateMesh, barrier, inside } from './navmesh.js';
import { CATS, trapRadius } from './config.js';

const { abs, min, max } = Math;
const clamp = (x, a, b) => min(b, max(a, x));

export class Navigation {
  constructor(items) {
    this.items = items;
    this.floors = items.filter(i => i.type === 'swiss' || i.type === 'net');
    this.rebuild();
  }
  rebuild() {
    this.solids = this.items.filter(i => !i.spent && (i.type === 'wall' || i.type === 'gouda'))
      .map(it => ({
        it, cat: barrier(it, .43), pom: barrier(it, .35), chonk: barrier(it, CATS.chonk.r),
        // The Wheel meets the end of the wide yard wall on its way back
        // to the gate. Keep the same 1.90 m standoff head-on in the Alley.
        wheel: it.type === 'wall' && barrier(it, 1.45),
      }));
    this.meshes = new Map();
  }
  mesh(exit, actor = 'cat') {
    // Friends vault the rotating gate. They cannot phase through cheese.
    const friend = actor === 'pom', big = actor === 'chonk';
    const key = friend ? 'friend' : big ? exit + 'Big' : exit;
    if (!this.meshes.has(key)) this.meshes.set(key, new GateMesh(this.items, exit, !friend, big ? CATS.chonk.r + .12 : .56));
    return this.meshes.get(key);
  }
  blocked(x, z, actor = 'cat', ignore) {
    for (const b of this.solids) if (b.it !== ignore && inside(b[actor], x, z)) return true;
    return false;
  }
  wallAtWheel(g) {
    for (const b of this.solids) if (b.wheel && inside(b.wheel, g.x, g.z)) return b.it;
    return null;
  }

  // A moving formation doesn't need a fresh search every tick. Follow a
  // cached corridor, cutting to the next bend as soon as it's in sight.
  aim(e, x, z, mesh, tick) {
    let plan = e.plan;
    if (!plan || plan.mesh !== mesh || (x - plan.x) ** 2 + (z - plan.z) ** 2 > .36 || tick >= plan.until) {
      const path = mesh.path(e, x, z);
      plan = e.plan = { x, z, mesh, path, i: 0, until: tick + (path?.length === 1 ? 20 : 12) };
    }
    const p = plan.path;
    if (!p) return null;
    while (plan.i + 1 < p.length) {
      const t = p[plan.i];
      if ((e.x - t.x) ** 2 + (e.z - t.z) ** 2 > .015 && !mesh.clear(e, p[plan.i + 1])) break;
      plan.i++;
    }
    if (plan.i === p.length - 1 && p[plan.i].x === plan.x && p[plan.i].z === plan.z) {
      this.target ||= {};
      this.target.x = x; this.target.z = z;
      return this.target;
    }
    return p[plan.i];
  }

  // Pass on the open side, choosing a stable side when head-on. Use the
  // previous step's velocity so both parties can anticipate a crossing.
  steer(sim, e, dx, dz, speed, friend) {
    const r = friend ? .35 : e.r;
    let side = 0;
    const avoid = (o, radius, weight) => {
      const x = o.x - e.x, z = o.z - e.z;
      if (abs(x) > 3 || abs(z) > 3) return;
      const ahead = dx * x + dz * z;
      if (ahead < 0 || ahead > 3) return;
      const relative = speed - dx * (o.mx || 0) - dz * (o.mz || 0);
      if (relative < .3) return;
      const time = (ahead - radius * .55) / relative;
      if (time > .38) return;
      const gap = (x + (o.mx || 0) * max(0, time)) * dz - (z + (o.mz || 0) * max(0, time)) * dx;
      if (abs(gap) >= radius) return;
      side += (gap > .02 ? -1 : 1) * (1 - abs(gap) / radius) * weight * min(1, (.38 - time) * 5);
    };
    for (const c of sim.cats) {
      if (c === e || abs(c.x - e.x) > 3 || abs(c.z - e.z) > 3 || !sim.canTrap(c)) continue;
      avoid(c, r + c.r, friend ? .35 : .95);
    }
    for (const p of sim.poms) if (p !== e) avoid(p, r + .35, friend ? .85 : .35);
    if (e.state === 'haul') avoid(sim.great, 1.35, 1.4);
    if (friend && e !== sim.indy) avoid(sim.indy, .76, .75);
    // A warned cat tries the outside edge. Unwarned cats are supposed to
    // spring a trap. Poms guarding a net still pursue their target into it.
    if (friend || e.wary || e.dodge) for (const it of this.floors) {
      if (!sim.primed(it) || !friend && !(e.wary && sim.memory?.trap === it.type || e.dodge === it.spot)) continue;
      const x = it.x - e.x, z = it.z - e.z, ahead = x * dx + z * dz, cross = x * dz - z * dx;
      if (ahead <= 0 || ahead > 4) continue;
      const gap = (friend ? 1.5 : trapRadius(r) + .15) - abs(cross);
      if (gap > 0) side += (cross > .02 ? -1 : 1) * 1.4 * gap / max(.4, ahead - .6);
    }
    side = e.sideStep = .65 * (e.sideStep || 0) + .35 * clamp(side, -.82, .82);
    const k = 1 / Math.sqrt(1 + side * side);
    this.direction ||= {};
    this.direction.x = (dx + dz * side) * k; this.direction.z = (dz - dx * side) * k;
    return this.direction;
  }
}
