// Where the highlighted defense can work, in street coordinates. Only the
// outline is cached. Changes to the map window just reproject these points.
import { CATS, NET_RADIUS, GUN_RANGE, trapRadius } from './config.js';
import { Sim } from './sim.js';

const shots = new Map();
function ring(spot, steps, radius) {
  return Array.from({ length: steps }, (_, i) => {
    const a = i / steps * 2 * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
    const r = radius(dx, dz);
    return [spot.x + dx * r, spot.z + dz * r];
  });
}

function firingArea(spot, court) {
  const key = spot.id + court;
  if (!shots.has(key)) {
    // Use the actual sight check on an empty street, once per post and exit.
    const street = new Sim({ items: {}, waves: [], court });
    shots.set(key, ring(spot, 96, (dx, dz) => {
      let near = 0, far = GUN_RANGE;
      while (far - near > 0.1) {
        const d = (near + far) / 2;
        if (street.canAim(spot, { x: spot.x + dx * d, z: spot.z + dz * d })) near = d;
        else far = d;
      }
      return near;
    }));
  }
  return shots.get(key);
}

export function coverage(spot, type, court) {
  if (type === 'gouda') return firingArea(spot, court);
  if (type === 'wall') {
    // A wall runs across the street. The cellar runs east.
    const w = spot.w / 2, x = spot.side ? 0.65 : w, z = spot.side ? w : 0.65;
    return [[-x, -z], [x, -z], [x, z], [-x, z]].map(([dx, dz]) => [spot.x + dx, spot.z + dz]);
  }
  const r = CATS.grunt.r, reach = type === 'net' ? NET_RADIUS + r : trapRadius(r);
  return ring(spot, 32, () => reach);
}
