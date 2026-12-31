// A collision shell along the outside of the same seven rectangles and
// round court as the walkable floor. The overlapping ends of streets are
// doorways, not walls. Split at intersections and keep only exposed spans.
import { AREAS, COURT_R, ARC_R, ARC_HALF } from './config.js';

const { sin, cos, atan2, hypot, PI } = Math;
export function streetWalls() {
  const shapes = AREAS.map(({ x0, x1, z0, z1 }) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  shapes.push(Array.from({ length: 40 }, (_, i) => [cos(i * PI / 20) * COURT_R, sin(i * PI / 20) * COURT_R]));
  const rings = shapes.map(shape => shape.map(([x, z], i) => {
    const [u, v] = shape[(i + 1) % shape.length];
    return { x, z, dx: u - x, dz: v - z };
  }));
  const boxes = [];
  for (const ring of rings) for (const { x, z, dx, dz } of ring) {
    const length = hypot(dx, dz), cuts = [0, 1];
    for (const other of rings) if (other !== ring) for (const e of other) {
      const det = dx * e.dz - dz * e.dx;
      if (Math.abs(det) < 1e-7) continue;
      const t = ((e.x - x) * e.dz - (e.z - z) * e.dx) / det;
      const u = ((e.x - x) * dz - (e.z - z) * dx) / det;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const half = (cuts[i] - cuts[i - 1]) * length / 2;
      if (half < .001) continue;
      const t = (cuts[i - 1] + cuts[i]) / 2, cx = x + dx * t, cz = z + dz * t;
      if (rings.some(o => o !== ring && o.every(e => e.dx * (cz - e.z) >= e.dz * (cx - e.x)))) continue;
      boxes.push({ x: cx + dz / length * .12, z: cz - dx / length * .12,
        yaw: -atan2(dz, dx), w: half + .05, d: .12, h: 1.75 });
    }
  }
  return boxes;
}

export function gateRail(angle) {
  const count = 7, half = ARC_HALF / count;
  return Array.from({ length: count }, (_, i) => {
    const a = angle + (2 * i + 1 - count) * half;
    return { x: cos(a) * ARC_R, z: sin(a) * ARC_R, yaw: -a, w: .09, d: ARC_R * sin(half) + .02, h: .47 };
  });
}
