// The night, as a fixed-step simulation with no rendering in it.
// The view reads the state and drains `events` each frame.
import {
  AREAS, NODES, EDGES, COURT_R, ARC_HALF, RUMBLE_TIME, TURN_TIME, HOME, STORES, HAUL_PATH,
  SPOT, postAt, CATS, NET_HOLD, NET_REARM, RETURN_AFTER, DAZE_TIME, WHEEL_EVERY, STREET_CAP, LAST_LIGHT, SUNRISE, HAUL_EACH, HAUL_MOST,
} from './config.js';

export const STEP = 1 / 60;
const { hypot, atan2, sin, cos, min, max, abs, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const angDiff = (a, b) => atan2(sin(a - b), cos(a - b));
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z);
export const BARK_REACH = 6.5, BARK_HALF = 0.8;      // metres, and half the cone in radians; the shockwave is drawn to match
const GUARD_R = 5.5;            // Bella this close to the Great Wheel keeps the cats from starting to haul it
const ACTIVE = new Set(['walk', 'chew', 'sniff', 'vault', 'grab', 'flee', 'haul', 'hole']);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  constructor({ items, court = 'main', post = 'bella', wheels = 10, waves, memory = null, seed = 7, dawn = Infinity }) {
    this.rand = rng(seed);
    this.time = 0;
    this.events = [];
    this.waves = waves.map(w => ({ ...w, left: w.n, next: w.t }));
    this.totalCats = waves.reduce((n, w) => n + w.n, 0);
    this.cats = [];
    this.nextId = 1;
    this.spawned = 0;
    this.memory = memory;
    this.wheels = wheels;            // unspent wheels sitting in the stores
    this.startWheels = wheels;
    this.dropped = [];
    this.dawnAt = dawn; this.light = 0;      // light: seconds since the sun came up
    this.queue = [];                 // waiting outside the gate for room on the streets
    this.away = [];                  // lost a helmet, getting their breath back
    this.arrivals = 0;               // how many times a cat has reached the square
    this.fooled = 0;                 // cats that walked into an empty cellar and out again
    // netted: caught for good. chased: helmets knocked off. haul: how far out the Great Wheel ever got, 0 to 1.
    this.stats = { netted: 0, chased: 0, stolen: 0, recovered: 0, curls: 0, haul: 0 };
    this.wave = 1; this.waveCount = waves.reduce((n, w) => max(n, w.wave || 1), 1);
    this.used = { net: 0, wall: 0, swiss: 0, gouda: 0 };
    this.outcome = null;
    this.endTimer = 0;
    // The view replaces this. A cat off-screen is never allowed to hit Bella.
    this.isVisible = () => true;

    this.items = Object.entries(items).map(([spot, it]) => ({
      ...it, spot, x: SPOT[spot].x, z: SPOT[spot].z, w: SPOT[spot].w, side: !!SPOT[spot].side,
      spent: false, cool: 0, maxHp: it.hp, aim: 0, crewed: false,
    }));
    this.court = { pos: court, phase: 'idle', t: 0, angle: court === 'main' ? 0 : PI / 2, charges: 1, rewound: false, rewind: 0, snap: 0, shout: false, moved: false };
    this.great = { x: HOME[0], z: HOME[1], s: 0, pull: 0 };
    this.haulLen = [0];
    for (let i = 1; i < HAUL_PATH.length; i++)
      this.haulLen.push(this.haulLen[i - 1] + hypot(HAUL_PATH[i][0] - HAUL_PATH[i - 1][0], HAUL_PATH[i][1] - HAUL_PATH[i - 1][1]));

    this.bella = {
      x: 0, z: 9.5, face: PI, r: 0.45, pluck: 6, maxPluck: 6, hurt: 0, curl: 0, safe: 0,
      combo: 0, comboT: 0, strike: 0, strikeT: 1, struck: true, queued: false, lunge: null,
      barkCool: 0, roll: 0, rollCool: 0, rollX: 0, rollZ: 0, rollHit: new Set(), moving: false,
    };
    this.indy = { x: -1.4, z: 8.2, face: PI, cool: 0, slash: 0, moving: false };
    this.barkTarget = null;
    const p = postAt(post, items);
    this.squad = { mode: p.id === 'bella' ? 'follow' : 'hold', x: p.x, z: p.z, job: 'guard' };
    const beside = p.id === 'bella';           // two on each side of Bella, or a square at a post
    this.poms = [0, 1, 2, 3].map(i => ({
      i, x: p.x + (i % 2 ? 1 : -1) * (beside ? i > 1 ? 2.9 : 1.75 : 0.9), z: p.z + (beside ? i > 1 ? -0.8 : 0.15 : i > 1 ? 0.8 : -0.8), face: PI, dizzy: 0, press: 0, cool: 0, moving: false, tug: false,
    }));
    this.shots = [];
    this.blocks = [];                // rolling chunks from a broken Vintage wall
    this.calls = {};
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  active(c) { return ACTIVE.has(c.state); }

  // ---------- ground ----------
  walkable(x, z, r, friend) {
    let ok = hypot(x, z) <= COURT_R - r * 0.5;
    if (!ok) for (const a of AREAS)
      if (x >= a.x0 + r && x <= a.x1 - r && z >= a.z0 + r && z <= a.z1 - r) { ok = true; break; }
    if (!ok) return false;
    if (friend) return z > -18;      // friends hop the court wall but stay inside the gate
    return !this.onArc(x, z);
  }
  onArc(x, z) {
    const d = hypot(x, z);
    return d > 5.2 && d < 6.7 && abs(angDiff(atan2(z, x), this.court.angle)) < ARC_HALF;
  }
  moveBy(e, dx, dz, r, friend) {
    const n = Math.ceil(hypot(dx, dz) / 0.3) || 1;
    let hit = false;
    for (let i = 0; i < n; i++) {
      const nx = e.x + dx / n, nz = e.z + dz / n;
      if (this.walkable(nx, nz, r, friend)) { e.x = nx; e.z = nz; }
      else if (this.walkable(nx, e.z, r, friend)) { e.x = nx; hit = 'z'; }
      else if (this.walkable(e.x, nz, r, friend)) { e.z = nz; hit = 'x'; }
      else { hit = 'both'; break; }
    }
    return hit;
  }
  settle(e, r, friend) {             // put something back on walkable ground
    if (this.walkable(e.x, e.z, r, friend)) return;
    let best = null, bd = Infinity;
    const test = (x, z) => {
      const d = hypot(x - e.x, z - e.z);
      if (d < bd && this.walkable(x, z, r, friend)) { bd = d; best = [x, z]; }
    };
    for (const a of AREAS) test(clamp(e.x, a.x0 + r + 0.01, a.x1 - r - 0.01), clamp(e.z, a.z0 + r + 0.01, a.z1 - r - 0.01));
    const d = hypot(e.x, e.z) || 1;
    test(e.x / d * min(d, 5), e.z / d * min(d, 5));
    if (best) [e.x, e.z] = best; else { e.x = 0; e.z = 0; }
  }
  clearLine(x0, z0, x1, z1, skip = 0) {
    const d = hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.5);
    for (let i = 1; i <= n; i++) {
      if (d * i / n < skip) continue;
      if (!this.walkable(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, 0.1, false)) return false;
    }
    return true;
  }
  areaOf(x, z) {
    if (hypot(x, z) < COURT_R) return { id: 'court', name: 'the court' };
    return AREAS.find(a => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) || AREAS[0];
  }

  // Shortest path over the graph from a point to a node. Returns a list of [x, z].
  path(from, goal, via) {
    if (via) {
      const first = this.path(from, via);
      return first.concat(this.path({ x: NODES[via][0], z: NODES[via][1] }, goal).slice(1));
    }
    const cost = {}, prev = {}, open = new Set(Object.keys(NODES));
    for (const k of open) {
      const [x, z] = NODES[k], d = hypot(x - from.x, z - from.z);
      cost[k] = d < 14 && this.clearLine(from.x, from.z, x, z) ? d : Infinity;
    }
    if (!Object.values(cost).some(isFinite)) {
      const near = [...open].sort((a, b) => hypot(NODES[a][0] - from.x, NODES[a][1] - from.z) - hypot(NODES[b][0] - from.x, NODES[b][1] - from.z))[0];
      cost[near] = 0;
    }
    while (open.size) {
      let k = null;
      for (const n of open) if (k === null || cost[n] < cost[k]) k = n;
      open.delete(k);
      if (k === goal || cost[k] === Infinity) break;
      for (const [a, b, need] of EDGES) {
        const n = a === k ? b : b === k ? a : null;
        if (!n || !open.has(n) || (need && need !== this.court.pos && !(need === 'main' && this.vaulting()))) continue;
        const c = cost[k] + hypot(NODES[n][0] - NODES[k][0], NODES[n][1] - NODES[k][1]);
        if (c < cost[n]) { cost[n] = c; prev[n] = k; }
      }
    }
    const out = [];
    if (cost[goal] < Infinity) for (let k = goal; k; k = prev[k]) out.unshift(NODES[k]);
    return out;
  }
  // Word is out that the cellar is empty, so they climb the court wall. Nobody climbs a wall that has moved tonight.
  vaulting() { return this.fooled >= 3 && this.court.pos === 'cellar' && !this.court.moved; }
  route(c) {
    c.pi = 0;
    if (c.state === 'flee' || c.state === 'scram') { c.path = this.path(c, 'out'); return; }
    if (c.state !== 'walk') return;
    const north = c.z < -4 || hypot(c.x, c.z) < 6;
    if (c.route === 'alley' && c.z < -8) c.path = this.path(c, 'sq', 'alleyN');
    else if (this.court.pos === 'cellar' && north && c.x > -9 && !c.knows && this.fooled < 3) c.path = this.path(c, 'cellar');
    else c.path = this.path(c, 'sq');
  }

  // ---------- main step ----------
  step(input) {
    if (this.outcome) return;
    const dt = STEP;
    for (const e of [this.bella, this.indy, ...this.poms, ...this.cats, this.great, ...this.shots, ...this.blocks]) { e.px = e.x; e.pz = e.z; }
    this.time += dt;
    this.spawnWaves();
    this.stepCourt(dt);
    this.stepBella(dt, input);
    this.stepIndy(dt);
    this.stepSquad(dt);
    for (const c of this.cats) this.stepCat(c, dt);
    this.separate();
    this.stepGreat(dt);
    this.stepItems(dt);
    this.stepShots(dt);
    this.stepDropped(dt);
    this.stepCalls();
    this.cats = this.cats.filter(c => c.state !== 'gone');
    this.checkEnd(dt);
  }

  spawnWaves() {
    if (this.light) return;
    for (const w of this.waves) while (w.left > 0 && this.time >= w.next) {
      w.left--; w.next += w.gap; this.wave = max(this.wave, w.wave || 1);
      this.queue.push({ type: w.type, route: w.route, back: null });
    }
    while (this.away.length && this.time >= this.away[0].t) this.queue.push(this.away.shift());
    // The streets only hold so many. The rest wait their turn outside the gate.
    if (!this.queue.length) return;
    let room = STREET_CAP - this.onStreet();
    while (this.queue.length && room-- > 0) { const q = this.queue.shift(); this.spawn(q.type, q.route, q.back); }
  }
  onStreet() { let n = 0; for (const c of this.cats) if (c.state !== 'netted') n++; return n; }
  // `back` is set for a cat returning without its helmet.
  spawn(type, route, back = null) {
    const def = CATS[type];
    const c = {
      id: this.nextId++, type, route, x: (this.rand() - 0.5) * 3, z: -27 - this.rand() * 1.5, face: 0,
      hp: def.hp, r: def.r, state: 'walk', t: 0, stun: 0, tug: 0, air: 0, airT: 1, vx: 0, vz: 0, kx: 0, kz: 0,
      carry: false, knows: false, seen: 0, attack: 0, cool: 1 + this.rand(), zig: this.rand() * 6, lane: (this.rand() - 0.5) * 2.4,
      sit: 0, wary: false, launched: 0, bonk: 0, bare: !!back, daze: 0, home: false,
    };
    // Every third cat has been warned about the trap you used most last night.
    c.wary = back ? back.wary : !!(this.memory && this.memory.trap && this.spawned % 3 === 2);
    c.px = c.x; c.pz = c.z;
    if (!back) this.spawned++;
    this.cats.push(c);
    this.route(c);
    this.emit('spawn', { cat: type, x: c.x, z: c.z, bare: c.bare });
    return c;
  }

  // ---------- the Great Move ----------
  nowBella() {
    const k = this.court;
    if (this.outcome || k.phase !== 'idle' || k.charges < 1 || this.bella.curl > 0) return false;
    k.charges--; k.phase = 'rumble'; k.t = 0; k.shout = true; this.nextCall = this.time + 3.4;
    this.emit('now');
    return true;
  }
  stepCourt(dt) {
    const k = this.court;
    if (k.snap > 0 && (k.snap -= dt) <= 0) this.springAll();
    if (k.phase === 'idle') return;
    k.t += dt;
    if (k.phase === 'rumble') {
      if (k.t >= RUMBLE_TIME) { k.phase = 'turn'; k.t = 0; this.emit('turn'); }
      return;
    }
    const from = k.pos === 'main' ? 0 : PI / 2, to = PI / 2 - from;
    const f = min(1, k.t / TURN_TIME), e = f * f * (3 - 2 * f), before = k.angle;
    k.angle = from + (to - from) * e;
    const da = k.angle - before, c = cos(da), s = sin(da);
    const ride = o => {
      const d = hypot(o.x, o.z);
      if (d > 6.3) return;
      const x = o.x * c - o.z * s; o.z = o.x * s + o.z * c; o.x = x;
      if ('face' in o) o.face -= da;
    };
    ride(this.bella); ride(this.indy); this.poms.forEach(ride); this.dropped.forEach(ride);
    for (const o of this.cats) if (o.state !== 'scram' && o.air <= 0) {
      ride(o);
      if (hypot(o.x, o.z) < 6.3) o.stun = max(o.stun, 0.4);
      if (this.onArc(o.x, o.z)) { const d = hypot(o.x, o.z); o.x *= 4.9 / d; o.z *= 4.9 / d; o.stun = max(o.stun, 1); }
    }
    if (f < 1) return;
    k.pos = k.pos === 'main' ? 'cellar' : 'main';
    k.phase = 'idle'; k.moved = true;
    this.emit('turned', { pos: k.pos });
    for (const o of this.cats) {
      if (!this.active(o) || o.state === 'hole') continue;
      if (hypot(o.x, o.z) < 6.4 && k.shout && o.air <= 0) {
        // The court tips everyone who rode it down the open street.
        // They tumble toward whatever is waiting there.
        const down = k.pos === 'cellar', traps = this.catchers(down);
        const it = traps[Math.floor(this.rand() * traps.length)] || this.landing(down);
        const tx = it.x + (this.rand() - 0.5) * (down ? 3.4 : 4), tz = it.z + (this.rand() - 0.5) * 3.2;
        this.dropWheel(o);
        this.launch(o, tx, tz, 0.85);
        o.stun = 3.2;
      } else { this.settle(o, min(o.r, 0.5)); this.route(o); }
    }
    this.settle(this.bella, 0.45, true); this.settle(this.indy, 0.4, true);
    if (k.shout) k.snap = 0.95;
    k.shout = false;
  }
  // Traps ready to take the cats the court tips down a street, and the far end of where they will land.
  catchers(down) { return this.items.filter(i => !i.spent && i.type !== 'gouda' && !(i.type === 'net' && i.cool > 0) && (down ? i.side : i.spot === 'street')); }
  landing(down) { return this.catchers(down).reduce((a, i) => a && a.x >= i.x ? a : { x: i.x, z: i.z }, null) || (down ? { x: 11.5, z: 0 } : { x: 0, z: 9 }); }
  primed(it) { return !it.spent && it.cool <= 0; }
  // Every primed trap with a cat near it fires at once.
  springAll() {
    let n = 0;
    for (const it of this.items) if (it.type === 'net' && this.primed(it)) n += this.fireNet(it, 3.3);
    for (const it of this.items) if (it.type === 'swiss') for (const c of this.cats)
      if (this.canTrap(c) && dist(c, it) < 2.6) this.fall(c, it);
    for (const it of this.items) if (it.type === 'gouda') it.cool = 0;
    this.emit('snap', { n });
  }

  // ---------- Bella ----------
  nearest(from, range, filter) {
    let best = null, bd = range;
    for (const c of this.cats) {
      if (!this.active(c) || c.state === 'hole' || c.air > 0 || (filter && !filter(c))) continue;
      const d = dist(c, from) - c.r;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  stepBella(dt, input) {
    const b = this.bella;
    b.hurt = max(0, b.hurt - dt); b.barkCool = max(0, b.barkCool - dt); b.rollCool = max(0, b.rollCool - dt);
    b.comboT = max(0, b.comboT - dt); b.moving = false;
    if (b.curl > 0) {                // she curls up, the Poms circle, she gets back up laughing
      b.curl -= dt;
      if (b.curl <= 0) { b.pluck = b.maxPluck; b.hurt = 2; this.emit('laugh', { x: b.x, z: b.z }); this.burst(b, 4, 0); }
      return;
    }
    b.safe += dt;
    if (b.safe > 5 && b.pluck < b.maxPluck) { b.pluck = min(b.maxPluck, b.pluck + dt * 0.35); }
    let mx = input.x || 0, mz = input.z || 0;
    if (mx || mz || input.attack || input.bark || input.roll) this.bellaAct = this.time;
    const m = hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }

    if (input.roll && b.rollCool <= 0 && b.roll <= 0) {
      const a = m > 0.2 ? atan2(mx, mz) : b.face;
      b.roll = 0.75; b.rollCool = 3; b.rollX = sin(a) * 12.5; b.rollZ = cos(a) * 12.5; b.face = a; b.rollHit.clear(); b.strike = 0;
      this.emit('roll', { x: b.x, z: b.z });
    }
    if (input.bark && b.barkCool <= 0 && b.roll <= 0) this.bark();
    if (input.attack) b.queued = true;

    if (b.roll > 0) {
      b.roll -= dt;
      const hit = this.moveBy(b, b.rollX * dt, b.rollZ * dt, 0.45, true);
      if (hit) {
        if (hit !== 'z') b.rollX *= -1;
        if (hit !== 'x') b.rollZ *= -1;
        b.face = atan2(b.rollX, b.rollZ);
        this.emit('bounce', { x: b.x, z: b.z });
      }
      for (const c of this.cats) if (this.hittable(c) && !b.rollHit.has(c.id) && dist(c, b) < 1.05 + c.r) {
        b.rollHit.add(c.id);
        const side = (c.x - b.x) * b.rollZ - (c.z - b.z) * b.rollX > 0 ? 1 : -1, v = hypot(b.rollX, b.rollZ);
        this.hit(c, c.type === 'chonk' ? 3 : 1.5, (b.rollX + side * b.rollZ) / v, (b.rollZ - side * b.rollX) / v, 7);
        c.stun = max(c.stun, 0.8); this.toss(c);
        this.emit('bowl', { x: c.x, z: c.z });
      }
      return;
    }
    if (b.strike > 0) {
      b.strike -= dt;
      if (b.lunge) this.moveBy(b, b.lunge[0] * dt, b.lunge[1] * dt, 0.45, true);
      if (!b.struck && b.strike < 0.2) { b.struck = true; b.lunge = null; this.crown(); }
      if (b.strike > 0) return;
    }
    if (b.queued) {
      b.queued = false;
      b.combo = b.comboT > 0 ? b.combo % 3 + 1 : 1;
      b.comboT = 0.75; b.strike = b.strikeT = b.combo === 3 ? 0.4 : 0.28; b.struck = false;
      const want = m > 0.2 ? atan2(mx, mz) : null;
      const t = this.nearest(b, 3.4, want === null ? null : c => abs(angDiff(atan2(c.x - b.x, c.z - b.z), want)) < 1.3) || this.nearest(b, 2);
      if (t) {
        b.face = atan2(t.x - b.x, t.z - b.z);
        const gap = max(0, dist(t, b) - t.r - 0.8), v = gap / 0.12;
        b.lunge = [sin(b.face) * v, cos(b.face) * v];
      } else { if (want !== null) b.face = want; b.lunge = [sin(b.face) * 4, cos(b.face) * 4]; }
      this.emit('swing', { combo: b.combo, face: b.face });
      return;
    }
    if (m > 0.12) {
      this.moveBy(b, mx * 6 * dt, mz * 6 * dt, 0.45, true);
      b.face = atan2(mx, mz); b.moving = true;
    }
  }
  hittable(c) { return this.active(c) && c.state !== 'hole'; }
  // The nearest primed trap this cat could be sent into. With `face`, only ones roughly that way.
  trapNear(c, range, face = null, only = null) {
    let best = null, bd = range;
    for (const it of this.items) {
      if (it.type !== 'net' && (it.type !== 'swiss' || only === 'net') || !this.primed(it)) continue;
      const d = dist(it, c);
      if (d < bd && (face === null || abs(angDiff(atan2(it.x - c.x, it.z - c.z), face)) < 1.6) && this.clearLine(c.x, c.z, it.x, it.z)) { bd = d; best = it; }
    }
    return best;
  }
  // Dizzy cats weigh nothing: one knock sends them into a net, if there is one that way.
  toss(c, face = null, range = 8) {
    if (c.daze <= 0 || c.type === 'chonk' || c.air > 0) return false;
    const net = this.trapNear(c, range, face, 'net');
    if (net) { this.launch(c, net.x + (this.rand() - 0.5), net.z + (this.rand() - 0.5), 0.55); c.stun = max(c.stun, 1.6); }
    return !!net;
  }
  crown() {
    const b = this.bella, third = b.combo === 3, reach = third ? 2.3 : 1.9;
    let n = 0;
    for (const c of this.cats) {
      if (!this.hittable(c) || dist(c, b) - c.r > reach) continue;
      const a = atan2(c.x - b.x, c.z - b.z);
      if (abs(angDiff(a, b.face)) > 1.35 && dist(c, b) > 0.7) continue;
      n++;
      this.hit(c, third ? 2 : 1, sin(a), cos(a), third ? 0 : 2.5);
      if (this.active(c) && c.type !== 'chonk' && !this.toss(c, b.face) && third) {
        // Launches lean toward a primed trap when there is one ahead.
        const it = this.trapNear(c, 8, b.face) || { x: c.x + sin(b.face) * 4, z: c.z + cos(b.face) * 4 };
        this.launch(c, it.x, it.z, 0.55);
        c.stun = max(c.stun, 1.6);
      }
    }
    this.emit('strike', { x: b.x + sin(b.face), z: b.z + cos(b.face), face: b.face, n, third });
  }
  bark() {
    const b = this.bella;
    const t = this.nearest(b, 9);
    if (t) b.face = atan2(t.x - b.x, t.z - b.z);
    b.barkCool = 1.4;
    if (t) this.barkTarget = t;
    let n = 0;
    for (const c of this.cats) {
      if (!this.hittable(c)) continue;
      const d = dist(c, b), a = atan2(c.x - b.x, c.z - b.z);
      if (d > BARK_REACH + c.r || abs(angDiff(a, b.face)) > BARK_HALF) continue;
      n++;
      this.dropWheel(c);
      if (c.state === 'haul' || c.state === 'grab' || c.state === 'chew') { c.state = 'walk'; this.route(c); }
      if (this.toss(c, a)) continue;
      if (c.type === 'chonk') { c.kx += sin(a) * 2; c.kz += cos(a) * 2; } else { c.kx += sin(a) * 9; c.kz += cos(a) * 9; c.stun = max(c.stun, 0.6); }
      c.attack = 0;
    }
    this.emit('bark', { x: b.x, z: b.z, face: b.face, target: t && t.id, n });
  }
  burst(at, r, dmg) {
    for (const c of this.cats) if (this.hittable(c) && dist(c, at) < r) {
      const d = dist(c, at) || 1;
      if (dmg) this.hit(c, dmg, 0, 0, 0);
      c.kx += (c.x - at.x) / d * 8; c.kz += (c.z - at.z) / d * 8; c.stun = max(c.stun, 1);
    }
  }
  hurtBella(from) {
    const b = this.bella;
    if (b.hurt > 0 || b.roll > 0 || b.curl > 0) return;
    b.pluck -= 1; b.hurt = 1.1; b.safe = 0; b.strike = 0;
    const d = dist(b, from) || 1;
    this.moveBy(b, (b.x - from.x) / d * 0.7, (b.z - from.z) / d * 0.7, 0.45, true);
    this.emit('ouch', { x: b.x, z: b.z });
    if (b.pluck < 0.5) { b.pluck = 0; b.curl = 2.2; this.stats.curls++; this.emit('curl', { x: b.x, z: b.z }); }
  }

  // ---------- friends ----------
  toward(e, x, z, speed, dt, stop = 0.15) {
    if (!this.walkable(x, z, 0.35, true)) { const t = { x, z }; this.settle(t, 0.35, true); x = t.x; z = t.z; }
    const dx = x - e.x, dz = z - e.z, d = hypot(dx, dz);
    if (d < stop) { e.moving = false; return true; }
    const v = min(speed * dt, d);
    const ox = e.x, oz = e.z;
    this.moveBy(e, dx / d * v, dz / d * v, 0.35, true);
    e.face = atan2(dx, dz); e.moving = true;
    // A friend boxed in by a corner hops over it rather than getting lost.
    e.stuck = hypot(e.x - ox, e.z - oz) < v * 0.3 ? (e.stuck || 0) + dt : 0;
    if (e.stuck > 0.6) { e.x = x; e.z = z; e.px = x; e.pz = z; this.settle(e, 0.35, true); e.stuck = 0; this.emit('puff', { x: e.x, z: e.z }); }
    return false;
  }
  stepIndy(dt) {
    const i = this.indy, b = this.bella;
    i.cool = max(0, i.cool - dt); i.slash = max(0, i.slash - dt);
    const near = c => dist(c, b) < 6 && this.clearLine(i.x, i.z, c.x, c.z);
    // Friends hold on during the Great Move so the traps get their moment.
    const t = this.moving() ? null : b.curl > 0 ? this.nearest(i, 6) : this.nearest(i, 7, c => near(c) && (c.stun > 0 || c.launched > 0)) || this.nearest(i, 5, near);
    if (t) {
      const gap = dist(t, i) - t.r;
      if (gap > 0.9) this.toward(i, t.x, t.z, 6.2, dt);
      else {
        i.moving = false; i.face = atan2(t.x - i.x, t.z - i.z);
        if (i.cool <= 0) {
          i.cool = 1.15; i.slash = 0.3;
          const d = dist(t, i) || 1;
          // A dizzy cat gets flicked into the nearest net with the flat of Extra Sharp.
          if (!this.toss(t)) this.hit(t, t.stun > 0 ? 1.5 : 0.75, (t.x - i.x) / d, (t.z - i.z) / d, 2);
          this.emit('slash', { x: t.x, z: t.z });
        }
      }
    } else if (dist(i, b) > 2) this.toward(i, b.x - 1.1, b.z - 1.1, 6.6, dt);      // a step ahead, clear of the camera
    else i.moving = false;
  }
  toggleSquad() {
    const s = this.squad;
    if (s.mode === 'follow') { s.mode = 'hold'; s.x = this.bella.x; s.z = this.bella.z; } else s.mode = 'follow';
    this.emit('squad', { mode: s.mode });
  }
  stepSquad(dt) {
    const s = this.squad, b = this.bella, k = this.court;
    const up = this.poms.filter(p => p.dizzy <= 0).length;
    for (const it of this.items) it.crewed = false;
    s.job = s.mode === 'follow' ? 'with Bella' : 'guarding'; s.at = null;
    if (s.mode === 'hold' && up) {
      const settled = this.poms.filter(p => p.dizzy <= 0 && dist(p, s) < 3).length >= up / 2;
      const gun = this.items.find(i => i.type === 'gouda' && dist(i, s) < 3.2);
      const wall = this.items.find(i => i.type === 'wall' && !i.spent && i.hp < i.maxHp && dist(i, s) < 3.6);
      const canRewind = k.charges < 1 && !k.rewound && k.phase === 'idle' && k.snap <= 0 && hypot(s.x, s.z) < 4;
      if (canRewind) {
        s.job = 'rewinding';
        if (settled) k.rewind += dt * up / 4;
        if (k.rewind >= 6) { k.rewound = true; k.charges = 1; k.phase = 'rumble'; k.t = 0; k.shout = false; this.emit('rewind'); }
      } else if (gun) { s.job = 'crewing'; gun.crewed = settled; s.at = gun; } else if (wall) {
        s.job = 'repairing';
        if (settled) wall.hp = min(wall.maxHp, wall.hp + dt * 1.6 * up);
      }
    }
    for (const p of this.poms) {
      p.cool = max(0, p.cool - dt); p.tug = p.drag = false;
      if (p.dizzy > 0) {
        p.dizzy -= dt * (dist(p, b) < 2 ? 4 : 1); p.moving = false;
        if (p.dizzy <= 0) this.emit('fluff', { x: p.x, z: p.z });
        continue;
      }
      // Four or more cats on one Pom is too many: down he goes for a moment.
      p.press = this.cats.filter(c => this.active(c) && c.state !== 'hole' && c.air <= 0 && c.stun <= 0 && dist(c, p) < 1.5).length >= 4 ? p.press + dt : 0;
      if (p.press > 1.2) { p.press = 0; p.dizzy = 4; p.moving = false; this.emit('dizzy', { x: p.x, z: p.z }); continue; }
      let ax, az;
      if (b.curl > 0 && dist(p, b) < 14) { const a = p.i * PI / 2 + this.time * 2; ax = b.x + sin(a) * 1.4; az = b.z + cos(a) * 1.4; } else if (s.mode === 'follow') {
        // Two on each side of her. The camera looks from the south, so nobody ever stands there.
        const side = p.i % 2 ? 1 : -1, wing = p.i > 1;
        ax = b.x + side * (wing ? 2.9 : 1.75); az = b.z + (wing ? -0.8 : 0.15);
      } else { ax = s.x + (p.i % 2 ? 1 : -1) * 0.9; az = s.z + (p.i > 1 ? 0.8 : -0.8); }
      const busy = s.job === 'crewing' || s.job === 'rewinding' || b.curl > 0 || this.moving();
      const t = busy ? null : this.nearest(p, 3.5, c => hypot(c.x - ax, c.z - az) < 4 && this.clearLine(p.x, p.z, c.x, c.z));
      if (t && dist(t, p) - t.r > 0.6) this.toward(p, t.x, t.z, 5, dt);
      else if (t) {
        p.moving = false; p.tug = true; p.face = atan2(t.x - p.x, t.z - p.z); t.tug = 0.25;
        // Poms drag a dizzy cat to a net by the cape.
        const net = t.daze > 0 && this.trapNear(t, 9, null, 'net');
        if (net) {
          const d = dist(net, t) || 1, vx = (net.x - t.x) / d * dt * 1.3, vz = (net.z - t.z) / d * dt * 1.3;
          this.moveBy(t, vx, vz, min(t.r, 0.5)); this.moveBy(p, vx, vz, 0.35, true); p.drag = true; p.moving = true;
          this.trapUnder(t);
        } else if (p.cool <= 0) { p.cool = 1.5; this.hit(t, 0.4, 0, 0, 0); }
      } else this.toward(p, ax, az, dist(p, { x: ax, z: az }) > 6 ? 8 : 5.4, dt, 0.3);
    }
  }

  // ---------- cats ----------
  hit(c, dmg, dx, dz, push) {
    if (c.sit > 0) dmg *= 2;
    c.hp -= dmg; c.bonk = 0.25;
    if (c.type !== 'chonk') { c.kx += dx * push; c.kz += dz * push; if (dmg >= 1) { c.stun = max(c.stun, 0.35); c.attack = 0; } }
    if (dmg >= 1) this.dropWheel(c);
    if ((c.state === 'haul' || c.state === 'vault') && dmg >= 1 && c.type !== 'chonk') { c.state = 'walk'; c.t = 0; this.route(c); }
    this.emit('hit', { x: c.x, z: c.z, dmg, cat: c.type });
    // With Bella idle, Indy's and the Poms' chip hits alone cannot chase off a cat hauling the Great Wheel.
    if (c.hp <= 0 && c.state === 'haul' && this.time - (this.bellaAct || 0) >= 4) { c.hp = 1; return; }
    if (c.hp <= 0) this.beat(c);
  }
  // Beaten once, his helmet pops off and he runs. Beaten again, he sits dizzy until he gets up.
  // No cat is ever harmed, and only a net keeps one.
  beat(c) {
    if (!c.bare) {
      c.bare = true; this.stats.chased++;
      this.emit('helmet', { x: c.x, z: c.z, vx: c.kx, vz: c.kz, cat: c.type });
      this.scram(c); return;
    }
    this.dropWheel(c);
    c.hp = CATS[c.type].hp; c.daze = DAZE_TIME; c.stun = max(c.stun, DAZE_TIME); c.attack = c.sit = 0;
    if (c.state !== 'walk') { c.state = 'walk'; c.t = 0; }
    this.emit('dazed', { x: c.x, z: c.z, cat: c.type });
  }
  scram(c) {
    this.dropWheel(c);
    c.state = 'scram'; c.t = 0; c.air = c.stun = c.daze = 0;
    this.route(c);
    this.emit('scram', { x: c.x, z: c.z, cat: c.type });
  }
  dropWheel(c) {
    if (!c.carry) return;
    c.carry = false;
    this.dropped.push({ x: c.x, z: c.z, t: 0 });
    if (c.state === 'flee') { c.state = 'walk'; this.route(c); }
    this.emit('drop', { x: c.x, z: c.z });
  }
  launch(c, x, z, time) {
    c.air = time; c.airT = time; c.vx = (x - c.x) / time; c.vz = (z - c.z) / time; c.kx = c.kz = 0; c.launched = time + 1; c.attack = 0;
    if (c.state !== 'walk') { c.state = 'walk'; c.t = 0; }
    this.emit('launch', { x: c.x, z: c.z });
  }
  stepCat(c, dt) {
    c.t += dt; c.bonk = max(0, c.bonk - dt); c.launched = max(0, c.launched - dt); c.sit = max(0, c.sit - dt);
    if (c.state === 'netted') { if (c.t > 2.6) { c.state = 'gone'; this.emit('puff', { x: c.x, z: c.z }); } return; }
    if (c.state === 'hole') {
      if (c.t > 1.4) {
        c.state = 'walk'; c.t = 0; c.stun = c.trapAge ? 4 : 3;
        c.z -= 0; this.settle(c, min(c.r, 0.5)); this.route(c); this.emit('pop', { x: c.x, z: c.z });
      }
      return;
    }
    if (c.state === 'scram') {       // a panicked sprint that only gets faster
      this.follow(c, 6.5 + c.t * 4, dt);
      if (c.t < 3.2 && c.z > -20) return;
      c.state = 'gone';
      if (!c.home) this.away.push({ t: this.time + RETURN_AFTER, type: c.type, route: c.route, back: { wary: c.wary } });
      return;
    }
    if (c.air > 0) {
      c.air -= dt; c.x += c.vx * dt; c.z += c.vz * dt;
      if (c.air <= 0) { c.air = 0; this.settle(c, min(c.r, 0.5)); this.route(c); this.emit('land', { x: c.x, z: c.z }); this.trapUnder(c); }
      return;
    }
    if (abs(c.kx) + abs(c.kz) > 0.05) {
      this.moveBy(c, c.kx * dt, c.kz * dt, min(c.r, 0.5));
      const f = Math.exp(-dt * 6); c.kx *= f; c.kz *= f;
      this.trapUnder(c);
      if (c.state === 'hole' || c.state === 'netted') return;
    }
    c.seen = this.isVisible(c.x, c.z) ? c.seen + dt : 0;
    c.tug = max(0, c.tug - dt);
    if (c.stun > 0) {
      c.stun -= dt; c.attack = 0;
      if (c.daze > 0 && (c.daze = max(0, c.daze - dt)) === 0) this.emit('getup', { x: c.x, z: c.z, cat: c.type });
      if (c.stun <= 0) { c.daze = 0; this.route(c); }
      return;
    }
    if (c.sit > 0) return;
    c.cool = max(0, c.cool - dt);
    if (this.fight(c, dt)) return;

    const def = CATS[c.type], rumbling = this.court.phase === 'rumble' && this.court.shout && hypot(c.x, c.z) < COURT_R,
      slow = rumbling ? 0.2 : c.tug > 0 ? 0.5 : 1;
    if (c.state === 'walk') {
      if (this.trapUnder(c)) return;
      const wall = this.wallAhead(c);
      if (wall) { c.state = 'chew'; c.t = 0; c.wall = wall; return; }
      if (this.vaulting() && c.z > 3.9 && c.z < 5.6 && abs(c.x) < 3.4 && this.court.phase === 'idle') { c.state = 'vault'; c.t = 0; return; }
      const done = this.follow(c, def.speed * slow, dt);
      if (this.court.pos === 'cellar' && c.x > 12 && abs(c.z) < 3 && !c.knows) { c.state = 'sniff'; c.t = 0; return; }
      if (done || c.z > 13.2) this.chooseCheese(c);
    } else if (c.state === 'sniff') {
      if (c.t > 5) {
        c.knows = true; c.state = 'walk'; this.route(c); this.emit('deadend', { x: c.x, z: c.z });
        // An empty cellar only fools the first few. After that, word gets round and they climb over the court wall instead.
        if (!this.items.some(i => i.side && !i.spent) && ++this.fooled === 3) this.emit('call', this.vaulting() ? { text: 'They know the cellar is empty! They are climbing the wall!', x: 0, z: 5 } : { text: 'They know the cellar is empty, Bella!', x: c.x, z: c.z });
      }
    } else if (c.state === 'vault') {  // a wiggle, then up and over
      c.face = 0;
      if (this.court.pos === 'main') { c.state = 'walk'; this.route(c); } else if (c.t > 1.5) { this.launch(c, c.x * 0.6, 8.2, 0.8); c.stun = max(c.stun, 0.5); }
    } else if (c.state === 'chew') this.chew(c, dt);
    else if (c.state === 'grab') this.grab(c, dt, def.speed * slow);
    else if (c.state === 'flee') {
      const w = this.wallAhead(c);
      if (w) { c.wall = w; this.chewWall(c, w, dt); return; }
      this.follow(c, def.speed * 0.8 * slow, dt);
      if (c.z < -21) { this.stats.stolen++; c.carry = false; c.state = 'gone'; this.emit('stolen', { x: c.x, z: c.z }); }
    } else if (c.state === 'haul') {
      const g = this.great, a = c.id * 2.4;
      const x = g.x + sin(a) * 1.7, z = g.z + cos(a) * 1.7, d = hypot(x - c.x, z - c.z);
      if (d > 0.4) this.go(c, x, z, def.speed * 1.2 * slow, dt);
      if (dist(c, g) < 2.4 && slow === 1) g.pull += def.pull;
      c.face = atan2(g.x - c.x, g.z - c.z);
    }
  }
  go(c, x, z, speed, dt) {
    const dx = x - c.x, dz = z - c.z, d = hypot(dx, dz) || 1, v = min(d, speed * dt);
    c.face = atan2(dx, dz);
    return this.moveBy(c, dx / d * v, dz / d * v, min(c.r, 0.5));
  }
  follow(c, speed, dt) {
    const p = c.path;
    if (!p || c.pi >= p.length) return true;
    let [x, z] = p[c.pi];
    // Spread cats across the street instead of a single file.
    if (c.pi < p.length - 1 || c.state === 'walk') { const n = p[min(c.pi + 1, p.length - 1)], o = c.lane * (c.type === 'chonk' ? 0.3 : 1); if (abs(n[1] - z) >= abs(n[0] - x)) x += o; else z += o * 0.8; }
    if (hypot(x - c.x, z - c.z) < 0.9) { c.pi++; c.block = 0; return c.pi >= p.length; }
    let tx = x, tz = z;
    if (c.type === 'zoomie' && c.state === 'walk') {
      const a = atan2(x - c.x, z - c.z) + sin(c.t * 5 + c.zig) * 1.05; tx = c.x + sin(a) * 2; tz = c.z + cos(a) * 2;
    }
    const ox = c.x, oz = c.z;
    this.go(c, tx, tz, speed, dt);
    if (hypot(c.x - ox, c.z - oz) < speed * dt * 0.25) {
      c.block = (c.block || 0) + dt;
      if (c.block > 0.7) { c.block = 0; c.lane *= 0.4; this.settle(c, min(c.r, 0.5)); this.route(c); }
    }
    return false;
  }
  fight(c, dt) {
    const b = this.bella, chonk = c.type === 'chonk';
    if (c.attack > 0) {              // warning shown on the ground, then the swipe lands
      c.attack -= dt;
      if (c.attack > 0) return true;
      const reach = chonk ? 2.3 : 1.7;
      // A swipe only counts if the player could see it coming, so both of them have to be in the picture.
      if (dist(c, b) - c.r < reach - 0.3 && this.isVisible(c.x, c.z) && this.isVisible(b.x, b.z)) this.hurtBella(c);
      if (chonk) for (const p of this.poms) if (dist(p, c) < reach + 0.6 && p.dizzy <= 0) { p.dizzy = 6; this.emit('dizzy', { x: p.x, z: p.z }); }
      this.emit(chonk ? 'smash' : 'swipe', { x: c.x, z: c.z });
      c.cool = chonk ? 3.4 : 2.2;
      return true;
    }
    if (c.carry || c.cool > 0 || b.curl > 0 || c.seen < 0.5 || c.state === 'haul') return false;
    const friend = chonk && this.poms.some(p => p.dizzy <= 0 && dist(p, c) < 1.9);
    if (dist(c, b) - c.r > (chonk ? 1.5 : 1.15) && !friend) return false;
    if (this.cats.filter(o => o.attack > 0).length >= 2) return false;
    c.attack = chonk ? 0.95 : 0.6; c.face = atan2(b.x - c.x, b.z - c.z);
    this.emit('warn', { x: c.x, z: c.z, r: chonk ? 2.6 : 1.5, t: c.attack, id: c.id });
    return true;
  }
  wallAhead(c) {
    for (const it of this.items) {
      if (it.type !== 'wall' || it.spent) continue;
      const along = it.side ? it.x - c.x : it.z - c.z, across = it.side ? it.z - c.z : it.x - c.x;
      if (abs(across) > it.w / 2 + 0.2 || abs(along) > c.r + 0.65) continue;
      const t = c.path && c.path[c.pi];
      if (!t) continue;
      const want = it.side ? t[0] - c.x : t[1] - c.z;
      if (Math.sign(want) === Math.sign(along)) return it;
    }
    return null;
  }
  chewWall(c, w, dt) {
    if (w.spent) return true;
    if (c.type === 'chonk') {
      if (!c.smash) { c.smash = 1.2; this.emit('warn', { x: w.x, z: w.z, r: 1.6, t: 1.2, id: c.id }); }
      c.smash -= dt;
      if (c.smash <= 0) { c.smash = 0; w.hp = 0; this.breakWall(w, c); c.sit = 4; this.emit('sit', { x: c.x, z: c.z }); return true; }
    } else {
      w.hp -= dt * 3; this.used.wall += dt * 0.1;
      if (w.hp <= 0) { this.breakWall(w, c); return true; }
    }
    return false;
  }
  chew(c, dt) {
    if (this.chewWall(c, c.wall, dt)) { c.state = 'walk'; c.t = 0; if (!c.path) this.route(c); } else if (c.t % 0.6 < dt) this.emit('chew', { x: c.x, z: c.z });
  }
  breakWall(w, by) {
    w.spent = true;
    this.emit('wallbreak', { x: w.x, z: w.z, spot: w.spot, age: w.age });
    if (w.age < 2) return;
    // A Vintage wall goes down fighting: its blocks roll back at whoever broke it.
    for (let i = -1; i <= 1; i++) {
      const s = by ? Math.sign(w.side ? by.x - w.x : by.z - w.z) || -1 : -1;
      this.blocks.push({ x: w.x + (w.side ? s : i * 1.3), z: w.z + (w.side ? i * 1.3 : s), px: w.x, pz: w.z, vx: w.side ? s * 8 : i * 0.8, vz: w.side ? i * 0.8 : s * 8, t: 1.3, hit: new Set() });
    }
  }
  // Bella not guarding the Great Wheel and a few cats already round it:
  // the cats stop nibbling the stores and haul the Great Wheel off. An undefended night loses.
  wheelUnguarded() {
    const g = this.great;
    // Bella guards it by being close and by actually fighting or moving lately; standing still is not guarding.
    return !(dist(this.bella, g) < GUARD_R && this.bella.curl <= 0 && this.time - (this.bellaAct || 0) < 4);
  }
  chooseCheese(c) {
    // Every second arrival has his orders: straight for the Great Wheel, whoever is standing next to it.
    const orders = ++this.arrivals % WHEEL_EVERY === 0;
    const crowd = this.cats.filter(o => o.state === 'haul').length;
    if (!crowd && this.wheelUnguarded() && this.cats.filter(o => this.active(o) && (o.state === 'grab' || o.state === 'walk') && dist(o, this.great) < 6).length >= 2) {
      c.state = 'haul'; c.t = 0; this.emit('haul', { x: this.great.x, z: this.great.z }); return;
    }
    if (orders || c.type === 'chonk' || this.wheels <= 0 || crowd === 1 || this.great.s > 2 && crowd < 4) { c.state = 'haul'; c.t = 0; if (!crowd) this.emit('haul', { x: this.great.x, z: this.great.z }); return; }
    const s = STORES[dist(c, { x: STORES[0][0], z: STORES[0][1] }) < dist(c, { x: STORES[1][0], z: STORES[1][1] }) ? 0 : 1];
    c.state = 'grab'; c.t = 0; c.store = s; c.hold = 0;
  }
  grab(c, dt, speed) {
    const [x, z] = c.store;
    if (this.wheels <= 0) { c.state = 'haul'; return; }
    if (hypot(x - c.x, z - c.z) > 1.6) { this.go(c, x, z, speed, dt); return; }
    c.hold += dt;
    if (c.hold > 1.3) { this.wheels--; c.carry = true; c.state = 'flee'; c.t = 0; this.route(c); this.emit('grab', { x: c.x, z: c.z }); }
  }
  separate() {
    const l = this.cats;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j];
      if (!this.active(a) || !this.active(b) || a.air > 0 || b.air > 0 || a.state === 'hole' || b.state === 'hole') continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = hypot(dx, dz), m = (a.r + b.r) * 0.95;
      if (d >= m) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0, k = (m - d) * 0.3;
      if (a.type !== 'chonk') this.moveBy(a, -nx * k, -nz * k, min(a.r, 0.5));
      if (b.type !== 'chonk') this.moveBy(b, nx * k, nz * k, min(b.r, 0.5));
    }
  }

  // ---------- traps and cannons ----------
  canTrap(c) { return this.active(c) && c.state !== 'hole' && c.air <= 0; }
  trapUnder(c) {
    if (c.air > 0) return false;
    for (const it of this.items) {
      if (it.spent || it.cool > 0 || (it.type !== 'net' && it.type !== 'swiss') || dist(it, c) > 1.55 + c.r * 0.3) continue;
      if (c.wary && c.launched <= 0 && c.stun <= 0 && this.memory.trap === it.type) {
        c.wary = false; c.dodge = it.spot; this.emit('dodge', { x: c.x, z: c.z });
      }
      if (c.dodge === it.spot && c.launched <= 0 && c.stun <= 0) continue;
      if (it.type === 'net') {       // a short fuse lets the rest of the group step in
        if (!it.fuse && !this.moving()) { it.fuse = c.launched > 0 ? 0.12 : 0.4; this.emit('creak', { x: it.x, z: it.z }); }
        continue;
      }
      this.fall(c, it); return true;
    }
    return false;
  }
  moving() { return this.court.phase !== 'idle' || this.court.snap > 0; }
  fireNet(it, radius) {
    it.fuse = 0;
    let room = NET_HOLD[it.age], n = 0;
    const near = this.cats.filter(c => this.canTrap(c) && dist(c, it) < radius + c.r).sort((a, b) => dist(a, it) - dist(b, it));
    for (const c of near) {
      const w = CATS[c.type].weight;
      if (w > room) continue;
      room -= w; n++;
      this.dropWheel(c);
      c.state = 'netted'; c.t = 0; c.stun = 0; c.attack = 0; c.kx = c.kz = 0;
      c.x += (it.x - c.x) * 0.5; c.z += (it.z - c.z) * 0.5;
      this.stats.netted++;
    }
    if (!n) return 0;
    this.used.net++;
    it.cool = NET_REARM[it.age];
    this.emit('net', { x: it.x, z: it.z, n, spot: it.spot });
    return n;
  }
  fall(c, it) {
    it.cool = 0.35; this.used.swiss++;
    this.dropWheel(c);
    if (c.type === 'chonk') {         // too big for the holes: he gets stuck
      if (c.dodge === it.spot) return;
      c.dodge = it.spot; c.stun = 5; c.sit = 5; this.emit('stuck', { x: c.x, z: c.z }); return;
    }
    c.state = 'hole'; c.t = 0; c.trapAge = it.age; c.attack = 0;
    // They pop out on the side they came from.
    if (it.side) c.x = it.x - 3; else c.z = it.z - 2.6;
    c.x = it.side ? c.x : it.x + (this.rand() - 0.5) * 2;
    if (it.side) c.z = it.z + (this.rand() - 0.5) * 2;
    this.emit('fall', { x: it.x, z: it.z });
  }
  stepItems(dt) {
    for (const it of this.items) {
      const waiting = it.cool > 0;
      it.cool = max(0, it.cool - dt * (it.crewed ? 2 : 1));
      if (waiting && it.cool <= 0 && it.type === 'net') {
        this.emit('rearm', { x: it.x, z: it.z });
        for (const c of this.cats) if (this.canTrap(c)) this.trapUnder(c);     // whoever is sitting on it goes straight in
      }
      if (it.fuse > 0 && (it.fuse -= dt) <= 0) { it.fuse = 0; this.fireNet(it, 2.3); }
      if (it.type !== 'gouda') continue;
      let t = this.barkTarget;
      const can = c => c && this.hittable(c) && c.z > -21 && dist(c, it) < 13 && this.clearLine(it.x, it.z, c.x, c.z, 1.5);
      if (!can(t)) t = this.nearest(it, 11, can);
      if (!t || this.moving()) continue;
      const a = atan2(t.x - it.x, t.z - it.z);
      it.aim += angDiff(a, it.aim) * min(1, dt * 8);
      if (it.cool > 0 || abs(angDiff(a, it.aim)) > 0.15) continue;
      it.cool = [3.2, 2.7, 2.2][it.age]; this.used.gouda++;
      this.shots.push({ x: it.x + sin(a), z: it.z + cos(a), px: it.x, pz: it.z, vx: sin(a) * 13, vz: cos(a) * 13, t: 1.5, age: 0, hit: new Set() });
      this.emit('shot', { x: it.x, z: it.z });
    }
  }
  stepShots(dt) {
    const roll = (s, dmg, r) => {
      s.t -= dt; s.age = (s.age || 0) + dt;
      const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt;
      if (s.age > 0.15 && !this.walkable(nx, nz, 0.3, false)) {
        if (this.walkable(s.x, nz, 0.3, false)) s.vx *= -1; else if (this.walkable(nx, s.z, 0.3, false)) s.vz *= -1; else s.t = 0;
        this.emit('bounce', { x: s.x, z: s.z });
      } else { s.x = nx; s.z = nz; }
      for (const c of this.cats) if (this.hittable(c) && c.air <= 0 && !s.hit.has(c.id) && dist(c, s) < r + c.r) {
        s.hit.add(c.id);
        const v = hypot(s.vx, s.vz);
        this.hit(c, dmg, s.vx / v, s.vz / v, 5);
      }
      return s.t > 0;
    };
    this.shots = this.shots.filter(s => roll(s, 1.5, 0.6));
    this.blocks = this.blocks.filter(s => roll(s, 3, 0.8));
  }

  // ---------- cheese ----------
  stepDropped() {
    const friends = [this.bella, this.indy, ...this.poms];
    this.dropped = this.dropped.filter(w => {
      w.t += STEP;
      if (w.t > 0.4 && friends.some(f => !(f.dizzy > 0) && dist(f, w) < 1.3)) { this.wheels++; this.stats.recovered++; this.emit('saved', { x: w.x, z: w.z }); return false; }
      if (w.t > 1.5) for (const c of this.cats) if (c.state === 'walk' && !c.carry && c.stun <= 0 && c.air <= 0 && c.type !== 'chonk' && dist(c, w) < 1) {
        c.carry = true; c.state = 'flee'; c.t = 0; this.route(c); this.emit('grab', { x: c.x, z: c.z }); return false;
      }
      return true;
    });
  }
  stepGreat(dt) {
    const g = this.great, end = this.haulLen[this.haulLen.length - 1];
    const wall = this.items.find(i => i.type === 'wall' && !i.spent && dist(i, g) < 1.9);
    if (g.pull >= 1) {
      if (wall) wall.hp -= dt * 5 * g.pull;
      if (wall && wall.hp <= 0) this.breakWall(wall, null);
      if (!wall) g.s = min(end, g.s + dt * clamp(HAUL_EACH * g.pull, 0.2, HAUL_MOST));
    } else if (g.pull === 0 && g.s > 0) g.s = max(0, g.s - dt * (dist(this.bella, g) < 3 ? 4 : 0.8));
    g.moving = g.pull >= 1; g.lastPull = g.pull; g.pull = 0;
    let i = 1;
    while (i < HAUL_PATH.length - 1 && g.s > this.haulLen[i]) i++;
    const f = (g.s - this.haulLen[i - 1]) / (this.haulLen[i] - this.haulLen[i - 1]);
    g.x = HAUL_PATH[i - 1][0] + (HAUL_PATH[i][0] - HAUL_PATH[i - 1][0]) * f;
    g.z = HAUL_PATH[i - 1][1] + (HAUL_PATH[i][1] - HAUL_PATH[i - 1][1]) * f;
    g.frac = g.s / end; this.stats.haul = max(this.stats.haul, g.frac);
    if (g.s >= end) { this.outcome = 'lost'; this.emit('lost'); }
  }

  // ---------- Sir Tommy ----------
  stepCalls() {
    if (this.light || this.time < (this.nextCall || 0)) return;
    const say = (key, text, x, z, every) => {
      if ((this.calls[key] || 0) > this.time) return false;
      this.calls[key] = this.time + every; this.nextCall = this.time + 2.6;
      this.emit('call', { text, x, z }); return true;
    };
    const left = this.dawnAt - this.time, waiting = this.queue.length;
    if (left < LAST_LIGHT && say('light', 'First light, Bella! Hold on!', null, null, 999)) return;
    if (left < this.dawnAt / 2 && left > this.dawnAt / 2 - 6 && say('half', 'Half the night gone, Bella!', null, null, 999)) return;
    if (waiting >= 4 && say('queue', `${waiting} more waiting outside the gate!`, 0, -20, 40)) return;
    const g = this.great;
    if (g.moving && say('great', 'They have the Great Wheel, Bella!', g.x, g.z, 9)) return;
    const hidden = c => this.active(c) && c.state !== 'hole' && !this.isVisible(c.x, c.z);
    const thief = this.cats.find(c => c.state === 'flee' && c.carry && hidden(c));
    if (thief && say('thief', `Cheese thief at ${this.areaOf(thief.x, thief.z).name}!`, thief.x, thief.z, 8)) return;
    const chonk = this.cats.find(c => c.type === 'chonk' && this.active(c) && c.z > -19);
    if (chonk && !chonk.called) { chonk.called = true; say('chonk' + chonk.id, 'Big Chonk at the gate! He goes through walls!', chonk.x, chonk.z, 99); return; }
    const groups = {};
    for (const c of this.cats) if (hidden(c) && c.z > -20 && c.state !== 'flee') (groups[this.areaOf(c.x, c.z).name] ||= []).push(c);
    const best = Object.entries(groups).sort((a, b) => b[1].length - a[1].length)[0];
    if (!best) return;
    const n = best[1].length, word = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][n] || 'A crowd';
    say(best[0], `${word} at ${best[0]}, Bella!`, best[1][0].x, best[1][0].z, 12);
  }

  // The sun comes up on time. Every cat drops what it is holding and bolts, and the night is won.
  checkEnd(dt) {
    if (this.outcome) return;
    if (!this.light) {
      // If every last cat is in the net there is nothing left to wait for.
      const swept = !this.queue.length && !this.away.length && !this.cats.length && !this.waves.some(w => w.left > 0);
      this.endTimer = swept ? this.endTimer + dt : 0;
      if (this.time < this.dawnAt && this.endTimer < 2) return;
      this.light = dt; this.queue = []; this.away = [];
      this.emit('sunrise', { swept });
      for (const c of this.cats) if (this.active(c) || c.state === 'scram') { c.home = true; this.scram(c); }
      return;
    }
    this.light += dt;
    if (this.light < SUNRISE) return;
    this.wheels += this.dropped.length; this.dropped = [];   // Bama tidies up at dawn
    this.outcome = 'won'; this.emit('won');
  }
  result() {
    const items = {};
    for (const it of this.items) items[it.spot] = { type: it.type, age: it.age, spent: it.spent };
    return { outcome: this.outcome, wheels: this.wheels, start: this.startWheels, ...this.stats, used: { ...this.used }, items, time: this.time };
  }
}
