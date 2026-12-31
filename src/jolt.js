// Browser-only. No Three.js types, no writes to the rules or their RNG.
// The game supplies fixed-tick targets. Jolt owns the rigid bodies, ground
// contacts, angular momentum and all six axes of motion of loose props.
import { gateRail, streetWalls } from './physics-street.js';
import { riseLimit } from './physics.js';
import { STEP } from './sim.js';
import { SPOT } from './config.js';

const { min, max, sin, cos, abs, hypot, atan2, SQRT1_2 } = Math;
const clamp = (x, limit) => max(-limit, min(x, limit));
const FLOOR = 0, STREET = 1, PROP = 2, GUIDED = 3, KICK = 4;
const BOX = 0, CYLINDER = 1, BALL = 2;
const flat = angle => [0, sin(angle / 2), 0, cos(angle / 2)];
const upright = angle => {
  const s = sin(angle / 2) * SQRT1_2, c = cos(angle / 2) * SQRT1_2;
  return [s, s, c, c];  // yaw then tip the cylinder up onto its rim
};
const MAX_CHIPS = 12, MAX_BODIES = 160; // 256 total, including floor, boundary, rail and posts

export async function loadJolt() {
  const { default: init } = await import('../vendor/jolt/jolt.js');
  // Emscripten writes even its streaming fallback notices to stderr.
  // Startup is optional. Keep diagnostics visible and preserve errors
  // from a running world as errors.
  let starting = true;
  const jolt = await init({ printErr(...parts) {
    if (starting) console.warn(...parts);
    else console.error(...parts);
  } });
  starting = false;
  return new Physics(jolt);
}

export class Physics {
  constructor(jolt) {
    const j = this.j = jolt;
    this.buffer = new Float32Array(j.HEAPF32.buffer, j._start(), 13);
    this.props = new Map();
    this.chips = [];
    this.defenses = new Map();
    this.floor = j._create(BOX, FLOOR, 0, -.3, -4, 0, 0, 0, 1, 24, .3, 30, 0, .74, .08, 0);
    this.walls = streetWalls().map(w => this.wall(w));
    this.rail = gateRail(0).map(w => this.wall(w));
    this.angle = 0;
  }

  wall({ x, z, w, h, d, yaw }) {
    return this.j._create(BOX, STREET, x, h, z, ...flat(yaw), w, h, d, 0, .53, .42, 0);
  }
  // The deck moves under resting props, including sleeping helmets.
  // A piece in flight keeps its world-space momentum above the turn.
  turn(da) {
    const c = cos(da), s = sin(da), a = cos(da * .5), t = sin(da * .5);
    for (const [o, b] of this.props) {
      const p = b.now;
      if (b.layer !== PROP || p[1] > o.k * .63 || p[0] ** 2 + p[2] ** 2 > 6.3 ** 2) continue;
      this.j._place(b.id, c * p[0] - s * p[2], p[1], s * p[0] + c * p[2],
        a * p[3] - t * p[5], a * p[4] - t * p[6], a * p[5] + t * p[3], a * p[6] + t * p[4]);
      if (!o.still) this.j._velocity(b.id, c * p[7] - s * p[9], p[8], s * p[7] + c * p[9],
        c * p[10] - s * p[12], p[11], s * p[10] + c * p[12]);
    }
  }
  scenery(s) {
    let changed = false;
    if (this.angle !== s.court.angle) {
      changed = true;
      this.turn(s.court.angle - this.angle);
      this.angle = s.court.angle;
      gateRail(this.angle).forEach(({ x, h, z, yaw }, i) => this.j._place(this.rail[i], x, h, z, ...flat(yaw)));
    }
    for (const it of s.items) {
      if (it.type !== 'wall' && it.type !== 'gouda') continue;
      let piece = this.defenses.get(it);
      if (!piece) {
        if (it.spent) continue;
        const gun = it.type === 'gouda';
        const id = this.wall({ x: it.x, z: it.z, w: gun ? .75 : it.w / 2,
          d: gun ? .8 : .45, h: gun ? .32 : .86, yaw: it.side ? Math.PI / 2 : 0 });
        piece = { id, hp: it.maxHp };
        this.defenses.set(it, piece);
      }
      if (it.spent) {
        this.j._drop(piece.id); this.defenses.delete(it);
      } else if (it.type === 'wall' && it.hp !== piece.hp) {
        // Lower the top by the same amount as the visible, bitten wall.
        piece.hp = it.hp;
        const y = .86 - 1.72 * .55 * (1 - max(0, it.hp / it.maxHp));
        this.j._place(piece.id, it.x, y, it.z, ...flat(it.side ? Math.PI / 2 : 0));
      } else continue;
      changed = true;
      // Release anything sleeping on the cheese as its support goes away.
      for (const [o, b] of this.props) if (b.layer === PROP && o.still && o.y > .7 &&
        hypot(o.x - it.x, o.z - it.z) < it.w / 2 + 1) this.j._impulse(b.id, 0, -.1, 0, 0, 0, 0);
    }
    return changed;
  }

  // Pose layout shared with bridge.cpp: position, quaternion, velocity,
  // angular velocity. Save both samples for render interpolation.
  body(o, shape, layer, x, y, z, q, size, mass, friction, bounce, damping) {
    if (this.props.size >= MAX_BODIES) return null;
    const id = this.j._create(shape, layer, x, y, z, ...q, ...size, mass, friction, bounce, damping);
    if (id === -1) return null;
    this.j._readBody(id);
    const b = { id, layer, prev: this.buffer.slice(), now: this.buffer.slice(), seen: this.tick };
    this.props.set(o, b);
    return b;
  }
  remove(o) {
    const b = this.props.get(o);
    if (b) { this.j._drop(b.id); this.props.delete(o); }
  }
  clear() {
    for (const b of this.props.values()) this.j._drop(b.id);
    for (const { id } of this.defenses.values()) this.j._drop(id);
    this.props.clear(); this.defenses.clear(); this.chips.length = 0;
  }
  dispose() {
    this.clear();
    for (const id of [this.floor, ...this.walls, ...this.rail]) this.j._drop(id);
    this.j._finish();
  }

  helmet(h) {
    let b = this.props.get(h);
    if (!b && !h.still) {
      b = this.body(h, CYLINDER, PROP, h.x, h.y, h.z, flat(h.ry), [.36 * h.k, .19 * h.k, 0], 1, .63, .48, .65);
      if (b) this.j._velocity(b.id, h.vx, h.vy, h.vz, h.sx, 3, h.sz);
    }
    if (b) b.seen = this.tick;
  }
  shatter(e) {
    // Extra fragments are harmless. The three big Vintage blocks keep
    // their own gameplay hit sets and can bowl cats over.
    const width = SPOT[e.spot].w;
    for (let i = 0; i < 6; i++) {
      if (this.chips.length >= MAX_CHIPS) this.remove(this.chips.shift());
      const along = (i - 2.5) * width / 6, sign = i % 2 ? 1 : -1;
      const o = { x: e.x + (e.side ? 0 : along), z: e.z + (e.side ? along : 0), k: .38 + i % 3 * .11, age: 0 };
      const b = this.body(o, BOX, PROP, o.x, 1.2 + .14 * (i % 3), o.z, flat(i),
        [.48 * o.k, .36 * o.k, .38 * o.k], .65, .58, .5, .75);
      if (!b) return;
      const across = sign * (2 + i % 3);
      this.j._velocity(b.id, e.side ? across : along, 3.6 + i % 3, e.side ? along : across, sign * 9, i - 3, 7 - i);
      this.chips.push(o);
    }
  }

  // XZ contact points belong to the game (including shots that bounce
  // and ricochet). Keep each body's motor close to that line. Impulses
  // on a hit or a bank shot upset the axle, then friction grips again.
  rolling(o, kind) {
    const block = kind === 'block', shot = kind === 'shot';
    const mass = block ? 3 : shot ? 2 : 1, radius = o.radius;
    let b = this.props.get(o);
    if (!b) {
      const yaw = atan2(o.vx, o.vz);
      b = this.body(o, block ? BOX : CYLINDER, GUIDED, o.px, o.y, o.pz,
        block ? flat(yaw) : upright(yaw), block ? [.48, .36, .38] : [radius, shot ? .23 : .17, 0],
        mass, shot ? .38 : .65, shot ? .62 : .45, shot ? .08 : .48);
      if (!b) return;
      this.j._velocity(b.id, o.vx, o.vy, o.vz, o.vz / radius, block ? 3 : 0, -o.vx / radius);
      this.j._readBody(b.id);
      b.now.set(this.buffer);
      b.hits = b.banks = 0;
    }
    b.seen = this.tick;
    const a = b.now, vx = (o.x - a[0]) / STEP, vz = (o.z - a[2]) / STEP;
    const limit = riseLimit(o, a[1]), vy = min(a[8], limit);
    this.j._velocity(b.id, clamp(vx, 16), vy, clamp(vz, 16), a[10], a[11], a[12]);
    const hits = o.hit?.size || 0, banks = o.banks || 0;
    if (hits > b.hits || banks > b.banks) {
      const lift = banks > b.banks ? 3.5 : 2.35, sign = (hits + banks) % 2 ? 1 : -1;
      this.j._impulse(b.id, 0, mass * max(0, min(lift, limit) - vy), 0, .08 * o.vz, .25 * sign, -.08 * o.vx);
      b.hits = hits; b.banks = banks;
    }
  }

  great(g) {
    if (!g.s) return;
    let b = this.props.get(g);
    if (!b) {
      b = this.body(g, CYLINDER, GUIDED, g.px, 1.50, g.pz, upright(g.yaw), [1.28, .375, 0], 80, .89, .28, .08);
      if (!b) return;
    }
    b.seen = this.tick;
    const a = b.now, x = a[3], y = a[4], z = a[5], w = a[6];
    // Steer the physical axle toward the path tangent. Reverse the spin
    // when rolling home. Never flip the seal 180 degrees on a reversal.
    const ax = 2 * (w * z - x * y), ay = 2 * (x * x + z * z) - 1, az = -2 * (y * z + x * w);
    const tx = cos(g.yaw), tz = -sin(g.yaw);
    const spin = .8 * (ax * a[10] + ay * a[11] + az * a[12]) + .2 * g.omega;
    this.j._velocity(b.id, clamp((g.x - a[0]) / STEP, 5), a[8], clamp((g.z - a[2]) / STEP, 5),
      ax * spin + 12 * ay * tz, ay * spin + 12 * (az * tx - ax * tz), az * spin - 12 * ay * tx);
    if (b.pull !== undefined && abs(g.lastPull - b.pull) >= 2 && a[1] < 1.32)
      this.j._impulse(b.id, 0, 84, 0, 0, 0, 0);
    b.pull = g.lastPull;
  }

  kick(c) {
    const k = c.shove;
    if (!k || this.tick - k.tick > 46 || c.air > 0 || c.stop > 0) return;
    let b = this.props.get(c);
    if (b?.shove !== k) {
      this.remove(c);
      if (this.tick - k.tick > 10) return;
      const r = c.r, mass = c.type === 'chonk' ? 3 : 1;
      b = this.body(c, BALL, KICK, c.px, r, c.pz, flat(0), [r, 0, 0], mass, .55, .28, 2);
      if (!b) return;
      b.shove = k;
      const up = k.up ?? min(4.4, 1 + .47 * hypot(k.x, k.z));
      this.j._impulse(b.id, k.x, up, k.z, k.z * .06, 0, -k.x * .06);
    }
    b.seen = this.tick;
  }

  // Called once per unpaused 60 Hz tick. The visual scene can be thrown
  // away or loaded late without a change in catches, hits, or wheel thefts.
  advance(s, helmets) {
    this.tick = s.tick;
    let awake = this.scenery(s);
    for (const h of helmets) this.helmet(h);
    for (const o of this.chips) if ((o.age += STEP) < 1.8) this.props.get(o).seen = s.tick;
    while (this.chips[0]?.age >= 1.8) this.chips.shift();
    for (const o of s.shots) this.rolling(o, 'shot');
    for (const o of s.blocks) this.rolling(o, 'block');
    for (const o of s.dropped) this.rolling(o, 'drop');
    for (const c of s.cats) if (c.shove && s.canTrap(c)) this.kick(c);
    this.great(s.great);
    for (const [o, b] of this.props) {
      if (b.seen !== s.tick) this.remove(o);
      else if (b.layer !== PROP || !o.still) awake = true;
    }
    if (!awake) {
      if (!this.idle) for (const b of this.props.values()) b.prev.set(b.now);
      this.idle = true;
      return;
    }
    this.idle = false;
    if (!this.props.size) return;
    this.j._step(STEP);
    for (const [o, b] of this.props) {
      b.prev.set(b.now);
      const active = this.j._readBody(b.id);
      b.now.set(this.buffer);
      if (b.layer === PROP) {
        o.x = b.now[0]; o.y = b.now[1]; o.z = b.now[2]; o.still = !active;
      }
    }
  }
}
