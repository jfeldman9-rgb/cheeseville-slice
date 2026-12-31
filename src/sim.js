// The night, as a fixed-step simulation with no rendering in it.
// The view reads the state and drains `events` each frame.
import {
  AREAS, NODES, EDGES, COURT_R, ARC_R, ARC_HALF, RUMBLE_TIME, TURN_TIME, HOME, STORES, HAUL_PATH,
  SPOT, postAt, CATS, NET_HOLD, NET_REARM, NET_RADIUS, GUN_RANGE, trapRadius, GUN_REARM, SWISS_STUN, RETURN_AFTER, DAZE_TIME, WHEEL_EVERY, STREET_CAP, LAST_LIGHT, SUNRISE, HAUL_EACH, HAUL_MOST,
  BEAT_STEPS, EIGHTH_STEPS, SNAP_TIME, LAMPS, SNUFF_R, RELIGHT_R, LAMP_HOLD,
} from './config.js';
import { Navigation } from './nav.js';
import { roller, rollStep, rollDrop, bank, turnAxle } from './physics.js';

export const STEP = 1 / 60;
const { hypot, atan2, sin, cos, min, max, abs, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const angDiff = (a, b) => atan2(sin(a - b), cos(a - b));
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const isNet = it => it.type === 'net';
const openNet = it => isNet(it) && !it.fuse;
const profile = (e, friend) => friend ? 'pom' : e.type === 'chonk' ? 'chonk' : 'cat';
const floorTrap = it => isNet(it) || it.type === 'swiss';
const swipeReach = c => c.type === 'chonk' ? 2.3 : 1.7;
const steps = t => Math.round(t / STEP);
// Bella's Crown Combo, in steps. The blow lands WINDUP steps after she starts, so a held button can land it on the beat.
const WINDUP = 5, SWING = [EIGHTH_STEPS, EIGHTH_STEPS, 25];
// Hit-stop, in seconds: a light hit, the third hit, and anything that lands on Big Chonk. Only she and the cats she hit freeze.
export const STOP = { light: 0.035, third: 0.09, chonk: 0.14 };
export const BARK_REACH = 6.5, BARK_HALF = 0.8;      // metres, and half the cone in radians; the shockwave is drawn to match
const PARRY_TIME = 0.35;         // the last 21 steps of a visible windup
const GUARD_R = 5.5;            // Bella this close to the Great Wheel keeps the cats from starting to haul it
const ACTIVE = new Set(['walk', 'chew', 'sniff', 'vault', 'grab', 'flee', 'haul', 'hole']);
const streets = Object.keys(NODES);
const links = Object.fromEntries(streets.map(k => [k, []]));
for (const [a, b, need] of EDGES) {
  const length = hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]);
  links[a].push({ next: b, need, length }); links[b].push({ next: a, need, length });
}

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
    this.tick = 0; this.tick0 = 0;   // steps so far, and the step the music counts its beats from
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
    this.stats = { netted: 0, chased: 0, stolen: 0, recovered: 0, curls: 0, haul: 0, relit: 0 };
    this.wave = 1; this.waveCount = waves.reduce((n, w) => max(n, w.wave || 1), 1);
    this.used = { net: 0, wall: 0, swiss: 0, gouda: 0 };
    this.outcome = null;
    this.endTimer = 0;
    // The view replaces this. A cat off-screen is never allowed to hit Bella.
    this.isVisible = () => true;

    this.items = Object.entries(items).map(([spot, it]) => ({
      ...it, spot, x: SPOT[spot].x, z: SPOT[spot].z, w: SPOT[spot].w, side: !!SPOT[spot].side,
      spent: false, cool: 0, maxHp: it.hp, aim: 0, crewed: false, fuse: 0,
    }));
    this.nav = new Navigation(this.items);
    this.lamps = LAMPS.map(([x, z]) => ({ x, z, lit: true, hold: 0, near: 0 }));
    this.court = { pos: court, phase: 'idle', t: 0, angle: court === 'main' ? 0 : PI / 2, charges: 1, rewound: false, rewind: 0, n: 0, snap: 0, volley: null, shout: false, moved: false };
    this.great = { x: HOME[0], z: HOME[1], s: 0, pull: 0, yaw: .6, spin: 0, omega: 0 };
    this.haulLen = [0];
    for (let i = 1; i < HAUL_PATH.length; i++)
      this.haulLen.push(this.haulLen[i - 1] + hypot(HAUL_PATH[i][0] - HAUL_PATH[i - 1][0], HAUL_PATH[i][1] - HAUL_PATH[i - 1][1]));

    this.bella = {
      x: 0, z: 9.5, face: PI, r: 0.45, pluck: 6, maxPluck: 6, hurt: 0, curl: 0, safe: 0,
      combo: 0, comboT: 0, strike: 0, struck: true, queued: false, lunge: null, stop: 0,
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
    for (const p of [this.indy, ...this.poms]) this.settle(p, .35, true);
    this.shots = [];
    this.blocks = [];                // rolling chunks from a broken Vintage wall
    this.calls = {};
  }

  // ---------- the beat ----------
  // Everything musical counts from tick0. The Great Move starts the count again, so its first knock is always a downbeat.
  onEighth() { return (this.tick - this.tick0) % EIGHTH_STEPS === 0; }
  onBeat() { return (this.tick - this.tick0) % BEAT_STEPS === 0; }
  eighth() { return Math.floor((this.tick - this.tick0) / EIGHTH_STEPS); }
  // The eighth note nearest to `wait` seconds from now, as a step number. Never in the past.
  nearEighth(wait) { const n = this.tick - this.tick0, at = Math.round((n + wait / STEP) / EIGHTH_STEPS) * EIGHTH_STEPS; return this.tick0 + (at > n ? at : at + EIGHTH_STEPS); }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  active(c) { return ACTIVE.has(c.state); }

  // ---------- ground ----------
  walkable(x, z, r, friend) {
    let ok = x * x + z * z <= (COURT_R - r * .5) ** 2;
    if (!ok) for (const a of AREAS)
      if (x >= a.x0 + r && x <= a.x1 - r && z >= a.z0 + r && z <= a.z1 - r) { ok = true; break; }
    if (!ok) return false;
    if (friend) return z > -18;      // friends hop the court wall but stay inside the gate
    return !this.onArc(x, z);
  }
  onArc(x, z, margin = 0) {
    const d = x * x + z * z;
    return d > 5.2 ** 2 && d < 6.7 ** 2 && abs(angDiff(atan2(z, x), this.court.angle)) < ARC_HALF + margin;
  }
  room(e, x, z, r, friend) {
    return this.walkable(x, z, r, friend) && (e === this.bella || !this.nav.blocked(x, z, profile(e, friend)));
  }
  moveBy(e, dx, dz, r, friend) {
    const n = Math.ceil(hypot(dx, dz) / 0.3) || 1;
    let hit = false;
    for (let i = 0; i < n; i++) {
      const nx = e.x + dx / n, nz = e.z + dz / n;
      if (this.room(e, nx, nz, r, friend)) { e.x = nx; e.z = nz; }
      else if (this.room(e, nx, e.z, r, friend)) { e.x = nx; hit = 'z'; }
      else if (this.room(e, e.x, nz, r, friend)) { e.z = nz; hit = 'x'; }
      else { hit = 'both'; break; }
    }
    return hit;
  }
  settle(e, r, friend) {             // put something back on walkable ground
    if (this.room(e, e.x, e.z, r, friend)) return;
    let best = null, bd = Infinity;
    const test = (x, z) => {
      const d = hypot(x - e.x, z - e.z);
      if (d < bd && this.room(e, x, z, r, friend)) { bd = d; best = [x, z]; }
    };
    for (const a of AREAS) test(clamp(e.x, a.x0 + r + 0.01, a.x1 - r - 0.01), clamp(e.z, a.z0 + r + 0.01, a.z1 - r - 0.01));
    for (const solid of this.nav.solids) {
      const b = solid[profile(e, friend)];
      test(b.x0, e.z); test(b.x1, e.z); test(e.x, b.z0); test(e.x, b.z1);
    }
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
    // Several destinations may be compared from one point. Share that
    // search until the origin or the Court changes.
    const { x, z } = from, { angle, pos } = this.court, vault = this.vaulting();
    let tree = this.routes;
    if (!tree || tree.x !== x || tree.z !== z || tree.angle !== angle || tree.pos !== pos || tree.vault !== vault) {
      const cost = {}, prev = {};
      let near, best = Infinity, seen = false;
      for (const k of streets) {
        const [u, v] = NODES[k], d = hypot(u - x, v - z);
        if (d < best) { near = k; best = d; }
        if (d < 14 && this.clearLine(x, z, u, v)) { cost[k] = d; seen = true; }
        else cost[k] = Infinity;
      }
      if (!seen) cost[near] = 0;
      for (;;) {
        let k, minCost = Infinity;
        for (const n of streets) if (cost[n] >= 0 && cost[n] < minCost) { k = n; minCost = cost[n]; }
        if (!k) break;
        cost[k] = -1;
        for (const { next, need, length } of links[k]) {
          if (need && need !== pos && !vault) continue;
          const d = minCost + length;
          if (d < cost[next]) { cost[next] = d; prev[next] = k; }
        }
      }
      tree = this.routes = { x, z, angle, pos, vault, cost, prev };
    }
    const out = [];
    if (tree.cost[goal] < Infinity) for (let k = goal; k; k = tree.prev[k]) out.unshift(NODES[k]);
    return out;
  }
  // Word is out that the cellar is empty, so they climb the court wall. Nobody climbs a wall that has moved tonight.
  vaulting() { return this.fooled >= 3 && this.court.pos === 'cellar' && !this.court.moved; }
  route(c) {
    c.pi = 0; c.plan = null;
    const north = c.z < -4 || hypot(c.x, c.z) < 6;
    if (c.state === 'flee' || c.state === 'scram') c.path = this.path(c, 'out');
    else if (c.state !== 'walk') return;
    else if (c.route === 'alley' && c.z < -8) c.path = this.path(c, 'sq', 'alleyN');
    else if (this.court.pos === 'cellar' && north && c.x > -9 && !c.knows && this.fooled < 3) c.path = this.path(c, 'cellar');
    else c.path = this.path(c, 'sq');
    // Caught behind a closing gate, investigate the cellar until it opens.
    if (!c.path.length && c.state === 'walk' && c.x > 6 && abs(c.z) < 3) { c.state = 'sniff'; c.t = 0; }
    if (this.nav.solids.some(b => b.it.spot === 'yard')) c.path = c.path.filter(p => p !== NODES.yard);
  }

  // ---------- main step ----------
  step(input) {
    if (this.outcome) return;
    const dt = STEP;
    for (const e of [this.bella, this.indy, this.great]) { e.px = e.x; e.pz = e.z; }
    for (const group of [this.poms, this.cats, this.shots, this.blocks, this.dropped])
      for (const e of group) { e.px = e.x; e.pz = e.z; }
    this.time += dt; this.tick++;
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
    this.stepLamps(dt);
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
      sit: 0, wary: false, launched: 0, bonk: 0, bare: !!back, daze: 0, home: false, stop: 0, bag: null, out: null,
      px: 0, pz: 0, mx: 0, mz: 0, plan: null, pi: 0, path: null, block: 0, sideStep: 0,
    };
    // Every third cat has been warned about the trap you used most last night.
    c.wary = back ? back.wary : !!(this.memory && this.memory.trap && this.spawned % 3 === 2);
    c.px = c.x; c.pz = c.z;
    if (!back) this.spawned++;
    this.cats.push(c);
    this.route(c);
    this.emit('spawn', { id: c.id, cat: type, x: c.x, z: c.z, bare: c.bare });
    return c;
  }

  // ---------- the Great Move ----------
  nowBella() {
    const k = this.court;
    if (this.outcome || k.phase !== 'idle' || k.charges < 1 || this.bella.curl > 0) return false;
    k.charges--; k.phase = 'rumble'; k.n = 0; k.shout = true; this.nextCall = this.time + 3.4;
    this.tick0 = this.tick;          // Indy's first knock is beat one, so nothing waits for the music
    this.emit('now', { x: 0, z: 0 }); this.emit('knock', { n: 0, x: this.indy.x, z: this.indy.z });
    // A net that was just about to close does so on that knock. After this, only the court makes a sound.
    for (const it of this.items) if (it.fuse) this.fireNet(it, NET_RADIUS);
    return true;
  }
  // Two knocks, three clunks of 30 degrees, two beats of falling, then the traps: one on every eighth note.
  stepCourt(dt) {
    const k = this.court;
    if (k.volley && this.onEighth()) this.volley();
    if (k.snap > 0 && --k.snap === 0) this.springAll();
    if (k.phase === 'idle') return;
    k.n++;
    if (k.phase === 'rumble') {
      if (k.n === BEAT_STEPS) this.emit('knock', { n: 1, x: this.indy.x, z: this.indy.z });
      if (k.n >= steps(RUMBLE_TIME)) { k.phase = 'turn'; k.n = 0; this.emit('turn', { x: 0, z: 0, shout: k.shout }); }
      return;
    }
    const from = k.pos === 'main' ? 0 : PI / 2, to = PI / 2 - from;
    // Each clunk swings hard, overshoots a hair and locks before the next beat.
    const all = steps(TURN_TIME), part = min(2, Math.floor(k.n / BEAT_STEPS)), g = min(1, (k.n - part * BEAT_STEPS) / (BEAT_STEPS * 0.8)), before = k.angle, f = min(1, k.n / all);
    k.angle = f < 1 ? from + (to - from) * (part + g * g * (3 - 2 * g) + sin(g * PI) * g * 0.05) / 3 : to;
    if (k.n % BEAT_STEPS === 0) this.emit('clunk', { n: k.n / BEAT_STEPS, x: 0, z: 0, shout: k.shout });
    const da = k.angle - before, c = cos(da), s = sin(da);
    const ride = o => {
      const d = hypot(o.x, o.z);
      if (d > 6.3) return;
      const x = o.x * c - o.z * s; o.z = o.x * s + o.z * c; o.x = x;
      if ('face' in o) o.face -= da;
      if (o.radius) {
        const vx = o.vx * c - o.vz * s; o.vz = o.vx * s + o.vz * c; o.vx = vx; o.yaw -= da;
      }
    };
    ride(this.bella); ride(this.indy); this.poms.forEach(ride); this.dropped.forEach(ride);
    for (const o of this.cats) if (o.state !== 'scram' && o.air <= 0) {
      ride(o);
      if (hypot(o.x, o.z) < 6.3) o.stun = max(o.stun, 0.4);
      // Keep a foot's width clear of the tips of the sweeping rail.
      if (this.onArc(o.x, o.z, min(.5, o.r) / ARC_R)) { const d = hypot(o.x, o.z); o.x *= 4.9 / d; o.z *= 4.9 / d; o.stun = max(o.stun, 1); }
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
        // From the outside of the disk a straight diagonal can clip
        // the corner house. Bend just those flights into the open lane.
        const via = this.nav.mesh(k.pos).clear(o, { x: tx, z: tz }) ? null : down ? [3, 0] : [0, 3];
        this.launch(o, tx, tz, .85, false, via);
        o.stun = 3.4;
      } else { this.settle(o, min(o.r, 0.5)); this.route(o); }
    }
    this.settle(this.bella, 0.45, true); this.settle(this.indy, 0.4, true);
    if (k.shout) k.snap = steps(SNAP_TIME);
    k.shout = false;
  }
  // Traps ready to take the cats the court tips down a street, and the far end of where they will land.
  catchers(down) { return this.items.filter(i => !i.spent && i.type !== 'gouda' && !(i.type === 'net' && i.cool > 0) && (down ? i.side : i.spot === 'street')); }
  landing(down) { return this.catchers(down).reduce((a, i) => a && a.x >= i.x ? a : { x: i.x, z: i.z }, null) || (down ? { x: 11.5, z: 0 } : { x: 0, z: 9 }); }
  primed(it) { return !it.spent && it.cool <= 0; }
  // Every primed trap with a cat near it goes off, one on each eighth note, nearest the court first.
  springAll() {
    this.tick0 = this.tick;          // the music comes back in on the first trap, as beat one
    const near = it => this.cats.some(c => this.canTrap(c) && dist(c, it) < (it.type === 'net' ? 3.3 + c.r : 2.6));
    this.court.volley = { n: 0, list: this.items.filter(it => (it.type === 'net' && this.primed(it) || it.type === 'swiss') && near(it)).sort((a, b) => hypot(a.x, a.z) - hypot(b.x, b.z)) };
    for (const it of this.items) if (it.type === 'gouda') it.cool = 0;
    this.emit('snap', { x: 0, z: 0, n: this.court.volley.list.length });
    this.volley();
  }
  volley() {
    const v = this.court.volley, it = v.list.shift();
    if (it) {
      if (it.type === 'net') this.fireNet(it, 3.3, v.n);
      else for (const c of this.cats) if (this.canTrap(c) && dist(c, it) < 2.6) this.fall(c, it);
      v.n++;
    }
    if (!v.list.length) this.court.volley = null;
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
    if (mx || mz || input.attack || input.hold || input.bark || input.roll) this.bellaAct = this.time;
    b.stop = max(0, b.stop - dt);
    const m = hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }

    if (input.roll && b.rollCool <= 0 && b.roll <= 0) {
      const a = m > 0.2 ? atan2(mx, mz) : b.face;
      b.roll = 0.75; b.rollCool = 3; b.rollX = sin(a) * 12.5; b.rollZ = cos(a) * 12.5; b.face = a; b.rollHit.clear(); b.strike = b.stop = 0;
      this.emit('roll', { x: b.x, z: b.z, dx: sin(a), dz: cos(a) });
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
        this.emit('bounce', { x: b.x, z: b.z, dx: b.rollX / 12.5, dz: b.rollZ / 12.5, by: 'roll' });
      }
      for (const c of this.cats) if (this.hittable(c) && !b.rollHit.has(c.id) && dist(c, b) < 1.05 + c.r) {
        b.rollHit.add(c.id);
        const side = (c.x - b.x) * b.rollZ - (c.z - b.z) * b.rollX > 0 ? 1 : -1, v = hypot(b.rollX, b.rollZ);
        this.hit(c, c.type === 'chonk' ? 3 : 1.5, (b.rollX + side * b.rollZ) / v, (b.rollZ - side * b.rollX) / v, 7, 'roll');
        c.stun = max(c.stun, 0.8); this.toss(c);
        c.stop = c.type === 'chonk' ? STOP.chonk : STOP.light;      // they stop; a rolling wheel does not
        this.emit('bowl', { x: c.x, z: c.z });
      }
      return;
    }
    if (b.strike > 0) {
      b.strike--;                    // the freeze comes out of her follow-through, so hit-stop never puts her off the beat
      if (b.lunge && !b.stop) this.moveBy(b, b.lunge[0] * dt, b.lunge[1] * dt, 0.45, true);
      if (!b.struck && b.swingLen - b.strike >= WINDUP) { b.struck = true; b.lunge = null; this.crown(); }
      if (b.strike > 0) return;
    }
    // A tap swings at once. Held down, the combo keeps going by itself and every blow lands on an eighth note: one, two, three, rest.
    if (b.queued || input.hold && (this.tick + WINDUP - this.tick0) % EIGHTH_STEPS === 0) {
      b.queued = false;
      b.combo = b.comboT > 0 ? b.combo % 3 + 1 : 1;
      b.comboT = 0.75; b.strike = b.swingLen = SWING[b.combo - 1]; b.struck = false;
      const want = m > 0.2 ? atan2(mx, mz) : null;
      const t = this.nearest(b, 3.4, want === null ? null : c => abs(angDiff(atan2(c.x - b.x, c.z - b.z), want)) < 1.3) || this.nearest(b, 2);
      if (t) {
        b.face = atan2(t.x - b.x, t.z - b.z);
        const gap = max(0, dist(t, b) - t.r - 0.8), v = gap / (WINDUP * dt);
        b.lunge = [sin(b.face) * v, cos(b.face) * v];
      } else { if (want !== null) b.face = want; b.lunge = [sin(b.face) * 6, cos(b.face) * 6]; }
      this.emit('swing', { combo: b.combo, face: b.face, x: b.x, z: b.z, dx: sin(b.face), dz: cos(b.face) });
      return;
    }
    if (m > 0.12) {
      this.moveBy(b, mx * 6 * dt, mz * 6 * dt, 0.45, true);
      b.face = atan2(mx, mz); b.moving = true;
    }
  }
  hittable(c) { return this.active(c) && c.state !== 'hole'; }
  // The nearest primed trap this cat could be sent into. With `face`, only ones roughly that way.
  trapNear(c, range, face = null, accepts = floorTrap) {
    let best = null, bd = range;
    for (const it of this.items) {
      if (!accepts(it) || !this.primed(it)) continue;
      const d = dist(it, c);
      if (d < bd && (face === null || abs(angDiff(atan2(it.x - c.x, it.z - c.z), face)) < 1.6) && this.clearLine(c.x, c.z, it.x, it.z)) { bd = d; best = it; }
    }
    return best;
  }
  // Dizzy cats weigh nothing: one knock sends them into a net, if there is one that way.
  toss(c, face = null, range = 8) {
    if (c.daze <= 0 || c.type === 'chonk' || c.air > 0) return false;
    const net = this.trapNear(c, range, face, isNet);
    if (net) { this.launch(c, net.x + (this.rand() - 0.5), net.z + (this.rand() - 0.5), 0.55); c.stun = max(c.stun, 1.6); }
    return !!net;
  }
  crown() {
    const b = this.bella, third = b.combo === 3, reach = third ? 2.3 : 1.9;
    let n = 0, big = false;
    for (const c of this.cats) {
      if (!this.hittable(c) || dist(c, b) - c.r > reach) continue;
      const a = atan2(c.x - b.x, c.z - b.z);
      if (abs(angDiff(a, b.face)) > 1.35 && dist(c, b) > 0.7) continue;
      n++; if (c.type === 'chonk') big = true;
      this.hit(c, third ? 2 : 1, sin(a), cos(a), third ? 0 : 2.5, 'bella');
      if (this.active(c) && c.type !== 'chonk' && !this.toss(c, b.face) && third) {
        // Launches lean toward a primed trap when there is one ahead.
        const it = this.trapNear(c, 8, b.face);
        this.launch(c, it?.x ?? c.x + sin(b.face) * 4, it?.z ?? c.z + cos(b.face) * 4, .55);
        c.freeFlight = !it;
        c.stun = max(c.stun, 1.6);
      }
      c.stop = c.type === 'chonk' ? STOP.chonk : third ? STOP.third : STOP.light;
    }
    if (n) b.stop = big ? STOP.chonk : third ? STOP.third : STOP.light;
    this.emit('strike', { x: b.x + sin(b.face), z: b.z + cos(b.face), face: b.face, dx: sin(b.face), dz: cos(b.face), n, third, combo: b.combo, big });
  }
  // The gold button promises an attack that really could land. Use the
  // same reach and camera check when the cat takes its swing.
  threatensBella(c) {
    const b = this.bella;
    return dist(c, b) - c.r < swipeReach(c) - 0.3 && this.isVisible(c.x, c.z) && this.isVisible(b.x, b.z);
  }
  parryTarget() {
    const b = this.bella;
    if (b.barkCool > 0 || b.roll > 0 || b.curl > 0 || this.moving()) return null;
    let first = null;
    for (const c of this.cats) {
      if (c.attack <= 0 || c.attack > PARRY_TIME || c.stun > 0 || !this.hittable(c)) continue;
      if ((!first || c.attack < first.attack) && this.threatensBella(c)) first = c;
    }
    return first;
  }
  parry(c) {
    c.attack = 0;
    if (c.type === 'chonk') {
      // The parry cancels his swing immediately. The heavy landing
      // sounds with the next eighth, even when the bark was off-beat.
      c.sit = 2; c.landing = true;
      return;
    }
    // A return lob can go over Bella's head. Leave a closing net alone.
    // Even a perfect parry must still land and spring a net to count.
    const net = this.trapNear(c, 8, null, openNet);
    if (net) {
      this.launch(c, net.x, net.z, 0.55); c.stun = 1.6;
    } else {
      c.daze = c.stun = 2;
      this.emit('dazed', { id: c.id, x: c.x, z: c.z, cat: c.type });
    }
  }
  bark() {
    const b = this.bella, incoming = this.parryTarget();
    const t = incoming || this.nearest(b, 9);
    if (t) b.face = atan2(t.x - b.x, t.z - b.z);
    b.barkCool = incoming ? 0.7 : 1.4;
    if (t) this.barkTarget = t;
    let n = 0;
    for (const c of this.cats) {
      if (!this.hittable(c)) continue;
      const d = dist(c, b), a = atan2(c.x - b.x, c.z - b.z);
      if (d > BARK_REACH + c.r || abs(angDiff(a, b.face)) > BARK_HALF) continue;
      n++;
      this.dropWheel(c);
      if (c.state === 'haul' || c.state === 'grab' || c.state === 'chew') { c.state = 'walk'; this.route(c); }
      if (c === incoming) { this.parry(c); continue; }
      if (this.toss(c, a)) continue;
      this.push(c, sin(a), cos(a), c.type === 'chonk' ? 2 : 9);
      if (c.type !== 'chonk') c.stun = max(c.stun, 0.6);
      c.attack = 0;
    }
    this.emit('bark', { x: b.x, z: b.z, dx: sin(b.face), dz: cos(b.face), face: b.face, target: t && t.id, n, parried: !!incoming });
  }
  burst(at, r, dmg) {
    for (const c of this.cats) if (this.hittable(c) && dist(c, at) < r) {
      const d = dist(c, at) || 1;
      if (dmg) this.hit(c, dmg, 0, 0, 0, 'bella');
      this.push(c, (c.x - at.x) / d, (c.z - at.z) / d, 8); c.stun = max(c.stun, 1);
    }
  }
  hurtBella(from) {
    const b = this.bella;
    if (b.hurt > 0 || b.roll > 0 || b.curl > 0) return;
    b.pluck -= 1; b.hurt = 1.1; b.safe = 0; b.strike = b.stop = 0;
    const d = dist(b, from) || 1;
    this.moveBy(b, (b.x - from.x) / d * 0.7, (b.z - from.z) / d * 0.7, 0.45, true);
    this.emit('ouch', { x: b.x, z: b.z, dx: (b.x - from.x) / d, dz: (b.z - from.z) / d });
    if (b.pluck < 0.5) { b.pluck = 0; b.curl = 2.2; this.stats.curls++; this.emit('curl', { x: b.x, z: b.z }); }
  }

  // ---------- friends ----------
  toward(e, x, z, speed, dt, stop = 0.15) {
    const goal = this.nav.aim(e, x, min(21, max(-17.6, z)), this.nav.mesh(null, 'pom'), this.tick);
    if (!goal) { e.moving = false; return false; }
    const dx = goal.x - e.x, dz = goal.z - e.z, d = hypot(dx, dz);
    if (d < .001 || d < stop && e.plan.i === e.plan.path.length - 1) { e.moving = false; return true; }
    const v = min(speed * dt, d);
    const dir = this.nav.steer(this, e, dx / d, dz / d, speed, true);
    const hit = this.moveBy(e, dir.x * v, dir.z * v, 0.35, true);
    e.face = atan2(dir.x, dir.z); e.moving = hit !== 'both';
    if (hit) e.plan = null;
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
          if (!this.toss(t)) this.hit(t, t.stun > 0 ? 1.5 : 0.75, (t.x - i.x) / d, (t.z - i.z) / d, 2, 'indy');
          this.emit('slash', { x: t.x, z: t.z, dx: (t.x - i.x) / d, dz: (t.z - i.z) / d });
        }
      }
    } else if (dist(i, b) > 2) this.toward(i, b.x - 1.1, b.z - 1.1, 6.6, dt);      // a step ahead, clear of the camera
    else i.moving = false;
  }
  toggleSquad() {
    const s = this.squad;
    if (s.mode === 'follow') { s.mode = 'hold'; s.x = this.bella.x; s.z = this.bella.z; } else s.mode = 'follow';
    this.emit('squad', { mode: s.mode, x: this.bella.x, z: this.bella.z });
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
        if (k.rewind >= 6 && this.onBeat()) { k.rewound = true; k.charges = 1; k.phase = 'rumble'; k.n = 0; k.shout = false; this.emit('rewind', { x: 0, z: 0 }); }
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
        const net = t.daze > 0 && this.trapNear(t, 9, null, isNet);
        if (net) {
          const d = dist(net, t) || 1, vx = (net.x - t.x) / d * dt * 1.3, vz = (net.z - t.z) / d * dt * 1.3;
          this.moveBy(t, vx, vz, min(t.r, 0.5)); this.moveBy(p, vx, vz, 0.35, true); p.drag = true; p.moving = true;
          this.trapUnder(t);
        } else if (p.cool <= 0) { p.cool = 1.5; this.hit(t, 0.4, 0, 0, 0, 'pom'); }
      } else this.toward(p, ax, az, dist(p, { x: ax, z: az }) > 6 ? 8 : 5.4, dt, 0.3);
    }
  }

  // ---------- cats ----------
  push(c, dx, dz, strength) {
    if (!strength) return;
    const x = dx * strength, z = dz * strength;
    c.kx += x; c.kz += z; c.shove = { x, z, tick: this.tick };
  }
  hit(c, dmg, dx, dz, push, by = 'trap') {
    if (c.sit > 0) dmg *= 2;
    c.hp -= dmg; c.bonk = 0.25; c.bonkX = dx; c.bonkZ = dz;
    if (c.type !== 'chonk') { this.push(c, dx, dz, push); if (dmg >= 1) { c.stun = max(c.stun, 0.35); c.attack = 0; } }
    if (dmg >= 1) this.dropWheel(c);
    if ((c.state === 'haul' || c.state === 'vault') && dmg >= 1 && c.type !== 'chonk') { c.state = 'walk'; c.t = 0; this.route(c); }
    this.emit('hit', { id: c.id, x: c.x, z: c.z, dx, dz, dmg, by, cat: c.type });
    // With Bella idle, Indy's and the Poms' chip hits alone cannot chase off a cat hauling the Great Wheel.
    if (c.hp <= 0 && c.state === 'haul' && this.time - (this.bellaAct || 0) >= 4) { c.hp = 1; return; }
    if (c.hp <= 0) this.beat(c);
  }
  // Beaten once, his helmet pops off and he runs. Beaten again, he sits dizzy until he gets up.
  // No cat is ever harmed, and only a net keeps one.
  beat(c) {
    if (!c.bare) {
      c.bare = true; this.stats.chased++;
      this.emit('helmet', { id: c.id, x: c.x, z: c.z, vx: c.kx, vz: c.kz, cat: c.type });
      this.scram(c); return;
    }
    this.dropWheel(c);
    c.hp = CATS[c.type].hp; c.daze = DAZE_TIME; c.stun = max(c.stun, DAZE_TIME); c.attack = c.sit = 0;
    if (c.state !== 'walk') { c.state = 'walk'; c.t = 0; }
    this.emit('dazed', { id: c.id, x: c.x, z: c.z, cat: c.type });
  }
  scram(c) {
    this.dropWheel(c);
    c.state = 'scram'; c.t = 0; c.air = c.stun = c.daze = 0;
    this.route(c);
    this.emit('scram', { id: c.id, x: c.x, z: c.z, cat: c.type });
  }
  dropWheel(c) {
    if (!c.carry) return;
    c.carry = false;
    const speed = hypot(c.kx, c.kz), a = speed > .5 ? atan2(c.kx, c.kz) : c.face;
    const v = min(3, 1.45 + .23 * speed);
    this.dropped.push(roller('drop', c.x, c.z, sin(a) * v, cos(a) * v));
    if (c.state === 'flee') { c.state = 'walk'; this.route(c); }
    this.emit('drop', { id: c.id, x: c.x, z: c.z });
  }
  launch(c, x, z, time, soft = false, via = null) {
    c.freeFlight = false;
    c.soft = soft; c.air = time; c.airT = time; c.vx = (x - c.x) / time; c.vz = (z - c.z) / time; c.kx = c.kz = 0; c.launched = time + 1; c.attack = 0;
    // A quadratic arc keeps the chosen trap and landing beat unchanged.
    c.ax = via ? 2 * (c.x - 2 * via[0] + x) / (time * time) : 0;
    c.az = via ? 2 * (c.z - 2 * via[1] + z) / (time * time) : 0;
    c.vx -= c.ax * time / 2; c.vz -= c.az * time / 2;
    if (c.state !== 'walk') { c.state = 'walk'; c.t = 0; }
    this.emit('launch', { id: c.id, x: c.x, z: c.z, dx: c.vx / (hypot(c.vx, c.vz) || 1), dz: c.vz / (hypot(c.vx, c.vz) || 1), soft, cat: c.type });
  }
  stepCat(c, dt) {
    if (c.landing && this.onEighth()) {
      c.landing = false;
      if (c.sit > 0 && this.canTrap(c)) this.emit('sit', { id: c.id, x: c.x, z: c.z, cat: c.type });
    }
    if (c.stop > 0) { c.stop = max(0, c.stop - dt); return; }      // hit-stop: everything about this cat waits
    c.t += dt; c.bonk = max(0, c.bonk - dt); c.launched = max(0, c.launched - dt); c.sit = max(0, c.sit - dt);
    if (c.state === 'netted') { if (c.t > 2.6) { c.state = 'gone'; this.emit('puff', { id: c.id, x: c.x, z: c.z }); } return; }
    if (c.state === 'hole') {
      if (c.t >= -1e-6 && c.t - dt < -1e-6) this.emit('fall', { id: c.id, x: c.x, z: c.z, cat: c.type });
      if (c.t > 1.4 && this.onEighth()) {
        c.state = 'walk'; c.t = 0; c.stun = SWISS_STUN[c.trapAge || 0]; if (c.out) { [c.x, c.z] = c.out; c.px = c.x; c.pz = c.z; c.out = null; }
        // Spring above the queue while separation opens a gap. Keep the
        // chosen exit, the stun and the moment he can be netted intact.
        c.shove = { tick: this.tick, x: 0, z: 0, up: 5.5 };
        this.settle(c, min(c.r, 0.5)); this.route(c); this.emit('pop', { id: c.id, x: c.x, z: c.z, cat: c.type });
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
      const elapsed = min(dt, c.air);
      c.air -= dt;
      // A free throw slides along a facade instead of travelling inside
      // the house until landing. His feet clear the kerb in the air.
      // Deliberate lobs and the Great Move still go over the rail.
      if (c.freeFlight) this.moveBy(c, c.vx * dt, c.vz * dt, 0);
      else if (c.ax || c.az) {
        c.x += (c.vx + c.ax * elapsed / 2) * elapsed; c.vx += c.ax * elapsed;
        c.z += (c.vz + c.az * elapsed / 2) * elapsed; c.vz += c.az * elapsed;
      } else { c.x += c.vx * dt; c.z += c.vz * dt; }
      if (c.air <= 0) { c.air = 0; this.settle(c, min(c.r, 0.5)); this.route(c); this.emit('land', { id: c.id, x: c.x, z: c.z, dx: c.vx / (hypot(c.vx, c.vz) || 1), dz: c.vz / (hypot(c.vx, c.vz) || 1), soft: c.soft, cat: c.type }); this.trapUnder(c); }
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
      if (c.daze > 0 && (c.daze = max(0, c.daze - dt)) === 0) this.emit('getup', { id: c.id, x: c.x, z: c.z, cat: c.type });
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
      if (c.t > 5 && this.court.pos === 'cellar') {
        c.knows = true; c.state = 'walk'; this.route(c); this.emit('deadend', { id: c.id, x: c.x, z: c.z, cat: c.type });
        // An empty cellar only fools the first few. After that, word gets round and they climb over the court wall instead.
        if (!this.items.some(i => i.side && !i.spent) && ++this.fooled === 3) this.emit('call', this.vaulting() ? { text: 'They know the cellar is empty! They are climbing the gate!', x: 0, z: 5 } : { text: 'They know the cellar is empty, Bella!', x: c.x, z: c.z });
      }
    } else if (c.state === 'vault') {  // a wiggle, then up and over
      c.face = 0;
      if (this.court.pos === 'main') { c.state = 'walk'; this.route(c); } else if (c.t > 1.5) { this.launch(c, c.x * 0.6, 8.2, 0.8, true); c.stun = max(c.stun, 0.5); }
    } else if (c.state === 'chew') this.chew(c, dt);
    else if (c.state === 'grab') this.grab(c, dt, def.speed * slow);
    else if (c.state === 'flee') {
      const w = this.wallAhead(c);
      if (w) { c.wall = w; this.chewWall(c, w, dt); return; }
      this.follow(c, def.speed * 0.8 * slow, dt);
      if (c.z < -21) { this.stats.stolen++; c.carry = false; c.state = 'gone'; this.emit('stolen', { id: c.id, x: c.x, z: c.z, cat: c.type }); }
    } else if (c.state === 'haul') {
      const g = this.great, a = c.id * 2.4;
      const x = g.x + sin(a) * 1.7, z = g.z + cos(a) * 1.7, d = hypot(x - c.x, z - c.z);
      if (d > 0.4) this.go(c, x, z, def.speed * 1.2 * slow, dt);
      if (dist(c, g) < 2.4 && slow === 1) g.pull += def.pull;
      c.face = atan2(g.x - c.x, g.z - c.z);
    }
  }
  go(c, x, z, speed, dt) {
    const mesh = this.nav.mesh(this.vaulting() ? 'vault' : this.court.pos, profile(c));
    const goal = this.nav.aim(c, x, z, mesh, this.tick);
    if (!goal) return 'both';
    const dx = goal.x - c.x, dz = goal.z - c.z, d = hypot(dx, dz) || 1, v = min(d, speed * dt);
    const dir = this.nav.steer(this, c, dx / d, dz / d, speed, false);
    c.face = atan2(dir.x, dir.z);
    if (c.type === 'zoomie' && c.state === 'walk') c.face += sin(c.t * 5 + c.zig) * 1.05;
    const hit = this.moveBy(c, sin(c.face) * v, cos(c.face) * v, min(c.r, 0.5));
    if (hit) c.plan = null;
    return hit;
  }
  follow(c, speed, dt) {
    const p = c.path;
    if (!p?.length) return false;
    if (c.pi >= p.length) return true;
    let [x, z] = p[c.pi];
    // Spread cats across the street instead of a single file.
    if (c.pi < p.length - 1 || c.state === 'walk') { const n = p[min(c.pi + 1, p.length - 1)], o = c.lane * (c.type === 'chonk' ? 0.3 : 1); if (abs(n[1] - z) >= abs(n[0] - x)) x += o; else z += o * 0.8; }
    if (hypot(x - c.x, z - c.z) < 0.9) { c.pi++; c.block = 0; return c.pi >= p.length; }
    const ox = c.x, oz = c.z;
    this.go(c, x, z, speed, dt);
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
      if (this.threatensBella(c)) this.hurtBella(c);
      if (chonk) for (const p of this.poms) if (dist(p, c) < swipeReach(c) + 0.6 && p.dizzy <= 0) { p.dizzy = 6; this.emit('dizzy', { x: p.x, z: p.z }); }
      this.emit(chonk ? 'smash' : 'swipe', { id: c.id, x: c.x, z: c.z, dx: sin(c.face), dz: cos(c.face), cat: c.type });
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
  withinBite(c, w, slack = 0) {
    const x = abs(c.x - w.x), z = abs(c.z - w.z);
    return (w.side ? x : z) <= c.r + .65 + slack && (w.side ? z : x) <= w.w / 2 + .2;
  }
  wallAhead(c) {
    for (const it of this.items) {
      if (it.type !== 'wall' || it.spent || it.spot === 'yard' || !this.withinBite(c, it)) continue;
      const along = it.side ? it.x - c.x : it.z - c.z;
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
      c.smash = max(0.001, c.smash - dt);
      if (c.smash <= 0.001 && this.onEighth()) { c.smash = 0; w.hp = 0; this.breakWall(w, c); c.sit = 4; this.emit('sit', { id: c.id, x: c.x, z: c.z, cat: c.type }); return true; }
    } else {
      w.hp -= dt * 3; this.used.wall += dt * 0.1;
      // Every bite knocks a note out of the cheddar, on alternate eighths, so a crowd at a wall plays a tune.
      if (this.onEighth() && (this.eighth() + c.id) % 2 === 0) this.emit('chew', { id: c.id, x: c.x, z: c.z, spot: w.spot, left: max(0, w.hp / w.maxHp), cat: c.type });
      if (w.hp <= 0) { this.breakWall(w, c); return true; }
    }
    return false;
  }
  chew(c, dt) {
    // Let neighbours jostle at the wall. A real shove breaks contact,
    // so the next bite (or smash) has to be earned by walking back.
    if (!this.withinBite(c, c.wall, .4)) {
      c.state = 'walk'; c.smash = c.t = 0; this.route(c); return;
    }
    if (this.chewWall(c, c.wall, dt)) { c.state = 'walk'; c.t = 0; if (!c.path) this.route(c); }
  }
  breakWall(w, by) {
    w.spent = true;
    this.nav.rebuild();
    this.emit('wallbreak', { x: w.x, z: w.z, spot: w.spot, age: w.age, side: w.side });
    if (w.age < 2) return;
    // A Vintage wall goes down fighting: its blocks roll back at whoever broke it.
    for (let i = -1; i <= 1; i++) {
      const s = by ? Math.sign(w.side ? by.x - w.x : by.z - w.z) || -1 : -1;
      this.blocks.push(roller('block', w.x + (w.side ? s : i * 1.3), w.z + (w.side ? i * 1.3 : s),
        w.side ? s * 8 : i * .8, w.side ? i * .8 : s * 8));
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
    if (c.hold > 1.3) { this.wheels--; c.carry = true; c.state = 'flee'; c.t = 0; this.route(c); this.emit('grab', { id: c.id, x: c.x, z: c.z }); }
  }
  separate() {
    // Resolve the last bit of overlap after steering. Big Chonk gives
    // less ground, but even two Chonks can't stand in the same place.
    const l = this.cats.filter(c => this.canTrap(c));
    const friends = l.length;
    l.push(...this.poms, this.indy);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j], ar = a.r ?? .41, br = b.r ?? .41;
      const dx = b.x - a.x, dz = b.z - a.z, dd = dx * dx + dz * dz, m = (ar + br) * .96;
      if (dd >= m * m) continue;
      const d = Math.sqrt(dd), nx = d > .001 ? dx / d : 1, nz = d > .001 ? dz / d : 0;
      const u = a.stop > 0 || a.dizzy > 0 ? 0 : a.type === 'chonk' ? .23 : 1;
      const v = b.stop > 0 || b.dizzy > 0 ? 0 : b.type === 'chonk' ? .23 : 1;
      const k = min(.16, (m - d) * .78) / (u + v || 1);
      if (u) this.moveBy(a, -nx * k * u, -nz * k * u, min(ar, .5), i >= friends);
      if (v) this.moveBy(b, nx * k * v, nz * k * v, min(br, .5), j >= friends);
    }
    for (const e of l) {
      e.mx = clamp((e.x - e.px) / STEP, -8, 8); e.mz = clamp((e.z - e.pz) / STEP, -8, 8);
    }
  }

  // ---------- traps and cannons ----------
  canTrap(c) { return this.active(c) && c.state !== 'hole' && c.air <= 0; }
  trapUnder(c) {
    if (c.air > 0) return false;
    for (const it of this.items) {
      if (it.spent || it.cool > 0 || !floorTrap(it)) continue;
      const d = dist(it, c), reach = trapRadius(c.r);
      // Spending Daisy's warning also counts when there was just enough
      // room to run along the outside edge without stepping on a trigger.
      if (c.wary && d <= reach + .25 && c.launched <= 0 && c.stun <= 0 && this.memory.trap === it.type) {
        c.wary = false; c.dodge = it.spot; this.emit('dodge', { id: c.id, x: c.x, z: c.z, cat: c.type });
      }
      if (d > reach) continue;
      if (c.dodge === it.spot && c.launched <= 0 && c.stun <= 0) continue;
      if (it.type === 'net') {       // a short fuse lets the rest of the group step in; it always goes off on an eighth note
        if (!it.fuse && !this.moving()) { it.fuse = this.nearEighth(c.launched > 0 ? 0.12 : 0.4); this.emit('creak', { x: it.x, z: it.z }); }
        continue;
      }
      this.fall(c, it); return true;
    }
    return false;
  }
  moving() { return this.court.phase !== 'idle' || this.court.snap > 0 || !!this.court.volley; }
  // `nth` counts the traps of one Great Move, so each can sound a note higher.
  fireNet(it, radius, nth = 0) {
    it.fuse = 0;
    let room = NET_HOLD[it.age], n = 0; const bag = [];
    const near = this.cats.filter(c => this.canTrap(c) && dist(c, it) < radius + c.r).sort((a, b) => dist(a, it) - dist(b, it));
    for (const c of near) {
      const w = CATS[c.type].weight;
      if (w > room) continue;
      room -= w; n++;
      this.dropWheel(c);
      c.state = 'netted'; c.t = 0; c.stun = 0; c.attack = 0; c.kx = c.kz = 0;
      c.bag = { x: it.x, z: it.z, i: n - 1, n: 0, fx: c.x, fz: c.z }; bag.push(c.bag); c.stop = c.air = 0;
      c.x += (it.x - c.x) * 0.5; c.z += (it.z - c.z) * 0.5;
      this.stats.netted++;
    }
    for (const b of bag) b.n = n;
    if (!n) return 0;
    this.used.net++;
    it.cool = NET_REARM[it.age];
    this.emit('net', { x: it.x, z: it.z, n, spot: it.spot, nth, ids: near.filter(c => c.state === 'netted').map(c => c.id) });
    return n;
  }
  fall(c, it) {
    it.cool = 0.35; this.used.swiss++;
    this.dropWheel(c);
    if (c.type === 'chonk') {         // too big for the holes: he gets stuck
      if (c.dodge === it.spot) return;
      c.dodge = it.spot; c.stun = 5; c.sit = 5; this.emit('stuck', { id: c.id, x: c.x, z: c.z, cat: c.type }); return;
    }
    // For a moment he treads air over the hole. He drops on the nearest eighth note, and later pops out on the side he came from.
    const wait = this.onEighth() ? 0 : (this.nearEighth(0) - this.tick) * STEP;
    c.state = 'hole'; c.t = -wait; c.trapAge = it.age; c.attack = 0; c.kx = c.kz = 0;
    c.out = it.side ? [it.x - 3, it.z + (this.rand() - 0.5) * 2] : [it.x + (this.rand() - 0.5) * 2, it.z - 2.6];
    c.x += (it.x - c.x) * 0.35; c.z += (it.z - c.z) * 0.35;
    if (!wait) this.emit('fall', { id: c.id, x: c.x, z: c.z, cat: c.type });
  }
  // The barrel clears the first metre and a half. After that the whole
  // shot must stay on the street, including the open side of the court.
  canAim(gun, at) {
    return at.z > -21 && dist(gun, at) < GUN_RANGE && this.clearLine(gun.x, gun.z, at.x, at.z, 1.5);
  }
  stepItems(dt) {
    for (const it of this.items) {
      const waiting = it.cool > 0;
      it.cool = max(0, it.cool - dt * (it.crewed ? 2 : 1));
      if (waiting && it.cool <= 0 && it.type === 'net') {
        this.emit('rearm', { x: it.x, z: it.z });
        for (const c of this.cats) if (this.canTrap(c)) this.trapUnder(c);     // whoever is sitting on it goes straight in
      }
      if (it.fuse && this.tick >= it.fuse) this.fireNet(it, NET_RADIUS);
      if (it.type !== 'gouda') continue;
      let t = this.barkTarget;
      const can = c => c && this.hittable(c) && this.canAim(it, c);
      if (!can(t)) t = this.nearest(it, 11, can);
      if (!t || this.moving()) continue;
      const a = atan2(t.x - it.x, t.z - it.z);
      it.aim += angDiff(a, it.aim) * min(1, dt * 8);
      if (it.cool > 1e-6 || abs(angDiff(a, it.aim)) > 0.15 || !this.onEighth()) continue;      // she only ever speaks on the beat
      it.cool = GUN_REARM[it.age]; this.used.gouda++;
      this.shots.push(roller('shot', it.x + sin(a), it.z + cos(a), sin(a) * 13, cos(a) * 13, it));
      this.emit('shot', { x: it.x + sin(a) * 1.3, z: it.z + cos(a) * 1.3, dx: sin(a), dz: cos(a), spot: it.spot });
    }
  }
  stepShots(dt) {
    const roll = (s, dmg, r) => {
      s.t -= dt; s.age += dt;
      // Only skip the pedestal while leaving the barrel. A block starts
      // beside the broken wall and can hit a kerb on the very first step.
      const muzzle = s.age <= .15 ? s.source : null;
      const clear = (x, z) => this.walkable(x, z, .3, false) && !this.nav.blocked(x, z, 'cat', muzzle);
      const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt;
      if (!clear(nx, nz)) {
        if (clear(s.x, nz)) bank(s, 'x', 1);
        else if (clear(nx, s.z)) bank(s, 'z', 1);
        else if (clear(s.x, s.z)) bank(s, 'both', 1);
        else s.t = 0;
        this.emit('bounce', { x: s.x, z: s.z, dx: s.vx / 13, dz: s.vz / 13, by: 'gun' });
      } else { s.x = nx; s.z = nz; }
      rollStep(s, dt);
      for (const c of this.cats) if (this.hittable(c) && c.air <= 0 && !s.hit.has(c.id) && dist(c, s) < r + c.r) {
        s.hit.add(c.id); s.vy = max(s.vy, 2.35);
        const v = hypot(s.vx, s.vz);
        this.hit(c, dmg, s.vx / v, s.vz / v, 5, 'gun');
      }
      return s.t > 0;
    };
    // A Gouda wheel travels on its rim. Use a forgiving contact patch
    // between the half-width (.23 m) and the full rolling radius (.567 m).
    // Glancing passes can now miss. The tumbling wall blocks stay broad.
    this.shots = this.shots.filter(s => roll(s, 1.5, .45));
    this.blocks = this.blocks.filter(s => roll(s, 3, 0.8));
  }

  // ---------- lanterns ----------
  // A cat that lingers by a lantern pats it out. Bella lights it again by running or rolling past. It changes nothing but the light.
  stepLamps(dt) {
    const b = this.bella, going = b.moving || b.roll > 0;
    this.lamps.forEach((l, i) => {
      l.hold = max(0, l.hold - dt); const d = dist(l, b);
      if (!l.lit) { if (going && d < RELIGHT_R) { l.lit = true; l.hold = LAMP_HOLD; l.near = 0; this.stats.relit++; this.emit('relight', { x: l.x, z: l.z, i }); } return; }
      if (l.hold > 0 || d < 4 || this.light || !this.cats.some(c => (c.state === 'walk' || c.state === 'grab' || c.state === 'flee') && c.stun <= 0 && c.air <= 0 && dist(c, l) < SNUFF_R)) { l.near = 0; return; }
      if ((l.near += dt) > 0.3 && this.onEighth()) { l.lit = false; l.near = 0; this.emit('snuff', { x: l.x, z: l.z, i }); }
    });
  }
  lampsLit() { return this.lamps.filter(l => l.lit).length; }

  // ---------- cheese ----------
  stepDropped(dt = STEP) {
    const friends = [this.bella, this.indy, ...this.poms];
    this.dropped = this.dropped.filter(w => {
      w.t += dt; rollDrop(this, w, dt);
      if (w.t > 0.4 && friends.some(f => !(f.dizzy > 0) && dist(f, w) < 1.3)) { this.wheels++; this.stats.recovered++; this.emit('saved', { x: w.x, z: w.z }); return false; }
      if (w.t > 1.5) for (const c of this.cats) if (c.state === 'walk' && !c.carry && c.stun <= 0 && c.air <= 0 && c.type !== 'chonk' && dist(c, w) < 1) {
        c.carry = true; c.state = 'flee'; c.t = 0; this.route(c); this.emit('grab', { id: c.id, x: c.x, z: c.z }); return false;
      }
      return true;
    });
  }
  stepGreat(dt) {
    const g = this.great, end = this.haulLen[this.haulLen.length - 1], x = g.x, z = g.z;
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
    turnAxle(g, g.x - x, g.z - z, dt);
    g.frac = g.s / end; this.stats.haul = max(this.stats.haul, g.frac);
    if (g.s >= end) { this.outcome = 'lost'; this.emit('lost', { x: g.x, z: g.z }); }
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
      this.emit('sunrise', { x: 0, z: 0, swept });
      for (const c of this.cats) if (this.active(c) || c.state === 'scram') { c.home = true; this.scram(c); }
      return;
    }
    this.light += dt;
    if (this.light < SUNRISE) return;
    this.wheels += this.dropped.length; this.dropped = [];   // Bama tidies up at dawn
    this.outcome = 'won'; this.emit('won', { x: HOME[0], z: HOME[1] });
  }
  result() {
    const items = {};
    for (const it of this.items) items[it.spot] = { type: it.type, age: it.age, spent: it.spent };
    return { outcome: this.outcome, wheels: this.wheels, start: this.startWheels, lamps: this.lampsLit(), lampCount: this.lamps.length, ...this.stats, used: { ...this.used }, items, time: this.time };
  }
}
