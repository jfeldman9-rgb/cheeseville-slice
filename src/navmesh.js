// The district is flat. Keep Recast's convex polygons, project onto them
// and string straight runs between the inside corners of their boundary.
// A small visibility graph also admits new corners (e.g. the yard wall)
// without re-voxelizing a street in the middle of a fight.
import { vertices, polygons } from '../assets/nav/gate.js';

const { min, max, abs, hypot } = Math;
const points = vertices.map(([x, z]) => ({ x, z }));
const faces = polygons.map(poly => {
  const ring = poly.map(i => points[i]);
  const x = ring.map(p => p.x), z = ring.map(p => p.z);
  return { ring, x0: min(...x), x1: max(...x), z0: min(...z), z1: max(...z) };
});
const boundary = new Map();
for (const face of polygons) {
  let a = face.at(-1);
  for (const b of face) {
    if (!boundary.delete(b * vertices.length + a)) boundary.set(a * vertices.length + b, [points[a], points[b]]);
    a = b;
  }
}
const edges = Array.from(boundary.values(), ([a, b]) => ({
  a, b, dx: b.x - a.x, dz: b.z - a.z,
  x0: min(a.x, b.x), x1: max(a.x, b.x), z0: min(a.z, b.z), z1: max(a.z, b.z),
}));

// Detour orders the vertices clockwise in XZ.
export function onMesh(x, z) {
  outer: for (const f of faces) {
    if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
    let a = f.ring.at(-1);
    for (const b of f.ring) {
      if ((b.x - a.x) * (z - a.z) > (b.z - a.z) * (x - a.x) + 1e-7) continue outer;
      a = b;
    }
    return true;
  }
  return false;
}

function project(x, z) {
  if (onMesh(x, z)) return { x, z };
  let nearest, best = Infinity;
  for (const { a, dx, dz } of edges) {
    const t = max(0, min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    const px = a.x + t * dx, pz = a.z + t * dz, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < best) { best = d; nearest = { x: px, z: pz }; }
  }
  return nearest;
}

// A small inset lets actors turn the corner before their feet hit the kerb.
const bends = [];
for (const { a, b, dx, dz } of edges) {
  const next = edges.find(e => e.a === b);
  if (dx * next.dz - dz * next.dx <= 1e-6) continue;
  const k = .08 / hypot(dx, dz), l = .08 / hypot(next.dx, next.dz);
  bends.push({ x: b.x + dz * k + next.dz * l, z: b.z - dx * k - next.dx * l });
}

// The open segment must stay on the walkable side of every boundary.
function acrossStreet(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const x0 = min(a.x, b.x), x1 = max(a.x, b.x), z0 = min(a.z, b.z), z1 = max(a.z, b.z);
  for (const e of edges) {
    if (x1 < e.x0 || x0 > e.x1 || z1 < e.z0 || z0 > e.z1) continue;
    const det = dx * e.dz - dz * e.dx;
    if (abs(det) < 1e-8) continue;
    const x = e.a.x - a.x, z = e.a.z - a.z;
    const t = (x * e.dz - z * e.dx) / det;
    if (t <= 1e-7 || t >= 1 - 1e-7) continue;
    const u = (x * dz - z * dx) / det;
    if (u >= 0 && u <= 1) return false;
  }
  // A segment can leave and enter at its two endpoints on the boundary.
  return onMesh((a.x + b.x) * .5, (a.z + b.z) * .5);
}

export function barrier(it, radius) {
  const wall = it.type === 'wall', half = wall ? it.w * .5 : .75, depth = wall ? .45 : .8;
  const x = (it.side ? depth : half) + radius, z = (it.side ? half : depth) + radius;
  return { x0: it.x - x, x1: it.x + x, z0: it.z - z, z1: it.z + z };
}

export const inside = (b, x, z) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;

function crosses(box, a, b) {
  if (max(a.x, b.x) <= box.x0 || min(a.x, b.x) >= box.x1 ||
      max(a.z, b.z) <= box.z0 || min(a.z, b.z) >= box.z1) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  if (!dx || !dz) return true;
  const t0 = (box.x0 - a.x) / dx, t1 = (box.x1 - a.x) / dx;
  const u0 = (box.z0 - a.z) / dz, u1 = (box.z1 - a.z) / dz;
  return max(min(t0, t1), min(u0, u1)) < min(max(t0, t1), max(u0, u1));
}

export class GateMesh {
  constructor(items, exit, chew = false, clearance = .56) {
    // A Cheddar wall across the entire lane is a chew target for cats.
    // Even then physical contact stops motion. In the yard go around it.
    this.boxes = [];
    for (const it of items) {
      if (it.spent || it.type !== 'gouda' && (it.type !== 'wall' || chew && it.spot !== 'yard')) continue;
      this.boxes.push(barrier(it, clearance));
    }
    if (exit === 'main') this.boxes.push({ x0: 4.6, x1: 6.8, z0: -3.3, z1: 3.3 });
    if (exit === 'cellar') this.boxes.push({ z0: 4.6, z1: 6.8, x0: -3.3, x1: 3.3 });
  }

  clear(a, b) {
    for (const box of this.boxes) if (crosses(box, a, b)) return false;
    return acrossStreet(a, b);
  }

  // The initial cat graph is primed during the dive. Other profiles and
  // new wall layouts build on the first obstructed trip.
  build() {
    const corners = [...bends];
    for (const b of this.boxes) for (const x of [b.x0 - .08, b.x1 + .08]) for (const z of [b.z0 - .08, b.z1 + .08])
      if (onMesh(x, z)) corners.push({ x, z });
    const nodes = this.nodes = corners.filter(p => !this.boxes.some(b => inside(b, p.x, p.z)));
    const links = this.links = nodes.map(() => []);
    for (let i = 0; i < nodes.length; i++) for (let j = 0; j < i; j++) {
      const a = nodes[i], b = nodes[j];
      if (!this.clear(a, b)) continue;
      const d = hypot(b.x - a.x, b.z - a.z);
      links[i].push([j, d]); links[j].push([i, d]);
    }
  }

  nearest(x, z) {
    const p = project(x, z);
    for (const b of this.boxes) if (inside(b, p.x, p.z)) {
      const choices = [[b.x0, p.z], [b.x1, p.z], [p.x, b.z0], [p.x, b.z1]];
      let best = Infinity, point = p;
      for (const [u, v] of choices) {
        const d = (u - x) ** 2 + (v - z) ** 2;
        if (d < best && onMesh(u, v)) { best = d; point = { x: u, z: v }; }
      }
      return point;
    }
    return p;
  }

  // Returns the turns and the projected destination. No path is different
  // from arrival: a Pom may have to wait on this side until a wall breaks.
  path(from, x, z) {
    const start = this.nearest(from.x, from.z), end = this.nearest(x, z);
    if (this.clear(start, end)) return [end];
    if (!this.nodes) this.build();
    const { nodes, links } = this;
    const cost = nodes.map(p => this.clear(start, p) ? hypot(p.x - start.x, p.z - start.z) : Infinity);
    const parent = new Int16Array(nodes.length).fill(-1);
    let last = -1, best = Infinity;
    for (;;) {
      let i = -1, d = best;
      for (let j = 0; j < nodes.length; j++) if (cost[j] >= 0 && cost[j] < d) { d = cost[j]; i = j; }
      if (i < 0) break;
      cost[i] = -1;
      const p = nodes[i], total = d + hypot(p.x - end.x, p.z - end.z);
      if (total < best && this.clear(p, end)) { best = total; last = i; }
      for (const [j, length] of links[i]) if (d + length < cost[j]) { cost[j] = d + length; parent[j] = i; }
    }
    if (last < 0) return null;
    const path = [end];
    for (let i = last; i >= 0; i = parent[i]) path.unshift(nodes[i]);
    return path;
  }
}
