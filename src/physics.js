// Fixed-tick motion shared by Node, the browser and the WASM fallback.
// A bank or a hit is decided here exactly once. Jolt uses those same
// contacts to drive the axle and kick the body off the ground.
const { atan2, cos, exp, hypot, max, min, sin, PI } = Math;

export function roller(kind, x, z, vx, vz, source = null) {
  const block = kind === 'block', shot = kind === 'shot';
  const radius = block ? .48 : shot ? .567 : .42;
  const y = block ? 1.05 : shot ? 1.12 : 1.5;
  return {
    x, z, y, px: x, pz: z, py: y, vx, vz, vy: block ? 3.7 : shot ? 1 : 1.6,
    source, radius, yaw: atan2(vx, vz), spin: 0, prevSpin: 0, banks: 0,
    t: block ? 1.3 : shot ? 1.5 : 0, age: 0,
    hit: shot || block ? new Set() : null,
  };
}

export function rollStep(o, dt) {
  o.prevSpin = o.spin;
  o.spin += hypot(o.x - o.px, o.z - o.pz) / o.radius;
  o.py = o.y;
  o.vy -= 18 * dt;
  o.y += o.vy * dt;
  if (o.y < o.radius) {
    o.y = o.radius;
    o.vy = o.vy < -1.4 ? -o.vy * .45 : 0;
  }
}

export function bank(o, hit, restitution) {
  if (hit !== 'z') o.vx *= -restitution;
  if (hit !== 'x') o.vz *= -restitution;
  o.yaw = atan2(o.vx, o.vz);
  o.banks++;
  o.vy = max(o.vy, min(3.5, hypot(o.vx, o.vz) * .45));
}

export function rollDrop(sim, w, dt) {
  if (w.vx || w.vz) {
    const hit = sim.moveBy(w, w.vx * dt, w.vz * dt, .35);
    if (hit) bank(w, hit, .62);
    const friction = exp(-dt * (w.y > w.radius ? 1 : 3.8));
    w.vx *= friction; w.vz *= friction;
    if (w.vx * w.vx + w.vz * w.vz < .003) w.vx = w.vz = 0;
  }
  rollStep(w, dt);
}

// The signed motion along the axle's rolling direction lets the Wheel
// back up on the same path without abruptly showing the opposite face.
export function turnAxle(g, dx, dz, dt) {
  g.prevSpin = g.spin;
  const moving = dx || dz;
  let yaw = moving ? atan2(dx, dz) : g.s ? g.yaw : .6;
  if (moving && cos(yaw - g.yaw) < 0) yaw += PI;
  g.yaw += atan2(sin(yaw - g.yaw), cos(yaw - g.yaw)) * min(1, dt * 10);
  g.omega = (dx * sin(g.yaw) + dz * cos(g.yaw)) / (dt * 1.28);
  g.spin += g.omega * dt;
}
