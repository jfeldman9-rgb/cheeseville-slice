// Draws and poses the characters built in characters.js. A whole character is one shape hung from joints (see batch.js),
// so 28 cats cost the same draw calls as one. A finished model can take a character's part: see `actor` below and hero.js.
import * as T from 'three';
import { Stage, PIECE } from './batch.js';
import { figure, LIGHT } from './paint.js';
import { beginLanterns, carryLantern } from './light.js';
import { FACTORIES, PIVOT, createCharacter } from './characters.js';

const root = new T.Matrix4(), outer = new T.Matrix4(), part = new T.Matrix4(), tmp = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3(1, 1, 1), one = new T.Vector3(1, 1, 1), tone = new T.Color();
const ZERO = [0, 0, 0], MIDDLE = 0.6;                         // every part swings within reach of a point this high up
const SWELLS = { bella: 1.5 };                                  // her paws and crown grow as they strike
const LINE = { bella: 0.034, indy: 0.026 };                    // how far outlines stand off, in metres; everyone else has 0.022
export const LOOSE = { grunt: 24, zoomie: 8, chonk: 3 };       // helmets that can lie about in the street
const FADE = 0.09;                                              // seconds from one pose to the next. A swing never waits for it

const { max, min, abs, sqrt, hypot, ceil, floor, sin } = Math, reach = g => { if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere.center.length() + g.boundingSphere.radius; };

// ---------- springs ----------
// Capes, tails and big ears have a joint for every link, so they curl like cloth and fur instead of swinging like boards, and their shadows curl with them.
// The end of each link is a weight on a spring that pulls it to where the pose would put it. So it lags when he turns, swings past when he stops, and trails
// the faster he goes, because the air holds it back. Bella's finished model uses the same springs, much weaker: see hero.js.
//   pull: how stiff     rest: how soon it settles     air: how far it trails     flap: how much it flutters in the wind of a run
//   most: how far one link may bend, in radians       fore: how far it may swing the way he faces, so that a cape stays out of his back
export const SPRINGS = {
  cape: { pull: 150, rest: 4.2, air: 3.4, flap: 1, most: 0.62, fore: 0.05 },
  tail: { pull: 105, rest: 5, air: 2.4, flap: 0.5, most: 0.7, fore: 9 },
  scarf: { pull: 62, rest: 2.6, air: 3.6, flap: 1.9, most: 0.85, fore: 0.1 },
  ear: { pull: 260, rest: 5, air: 4.6, flap: 0.5, most: 0.42, fore: 9 },
};
export const NODE = 9;               // numbers a link keeps: where its end is, how fast that goes, and where the pose wanted it last time
const D0 = new T.Vector3(), D1 = new T.Vector3(), OFF = new T.Vector3();
// n, o: a link's numbers and where they start. from: its joint, to: where the pose wants its end, ahead: the way he faces, all in the world. snap: he was not here before.
// Leaves in `turn` how far the link has to turn about its joint.
export function sway(n, o, from, to, ahead, spring, dt, t, snap, turn) {
  if (snap || abs(to.x - n[o + 6]) + abs(to.y - n[o + 7]) + abs(to.z - n[o + 8]) > 2.5) for (let a = 0; a < 3; a++) { n[o + a] = n[o + 6 + a] = to.getComponent(a); n[o + 3 + a] = 0; }
  const { pull, rest, air, flap, most, fore } = spring, long = from.distanceTo(to), steps = dt > 0 ? min(9, ceil(dt * 90)) : 0, h = steps ? dt / steps : 0;
  // Small steps keep it steady when a frame is slow, and the goal moves along with them.
  if (steps) {
    const gx = (to.x - n[o + 6]) / dt, gz = (to.z - n[o + 8]) / dt, gust = flap * (0.35 + min(7, hypot(gx, gz))) * 2.3 * sin(t * 15 + o * 0.61);
    for (let i = 1; i <= steps; i++) for (let a = 0; a < 3; a++) {
      const was = n[o + 6 + a], go = to.getComponent(a) - was, side = a === 0 ? ahead.z : a === 2 ? -ahead.x : 0;
      n[o + 3 + a] += ((was + go * i / steps - n[o + a]) * pull - (n[o + 3 + a] - go / dt) * rest - n[o + 3 + a] * air + side * gust) * h; n[o + a] += n[o + 3 + a] * h;
    }
    for (let a = 0; a < 3; a++) n[o + 6 + a] = to.getComponent(a);
  }
  OFF.set(n[o] - to.x, n[o + 1] - to.y, n[o + 2] - to.z); const into = OFF.dot(ahead) - fore * long, far = most * long; let hit = false;
  if (into > 0) { OFF.addScaledVector(ahead, -into); hit = true; } const l = OFF.length(); if (l > far) { OFF.multiplyScalar(far / l); hit = true; } if (to.y + OFF.y < 0.03) OFF.y = 0.03 - to.y;
  n[o] = to.x + OFF.x; n[o + 1] = to.y + OFF.y; n[o + 2] = to.z + OFF.z; if (hit) for (let a = 3; a < 6; a++) n[o + a] *= 0.8;
  return turn.setFromUnitVectors(D0.subVectors(to, from).normalize(), D1.subVectors(to, from).add(OFF).normalize());
}
// batch.js hangs a whole part from one joint. This moves the corners of its loose links over to joints of their own.
function untie(medley, shape, parts, first) {
  const { step, full } = medley, d = medley.data, w = full ? 12 : 4, all = PIECE * 3; let c = 0;
  for (const { k, geo, joint, shell } of parts) {
    const n = shell && geo.userData.shell || (geo.index || geo.attributes.position).count, of = geo.userData.loose?.of;
    for (let i = 0; i < n; i++, c++) if (of) d[((shape.first + floor(c / all)) * step + 1) * 4 + c % all * w + 3] = of[i] ? first[k] + of[i] - 1 : joint;
  }
  return shape;
}

// A shadow is no finer than the dots of its map. So where the map is small, as on a phone, everybody throws a plainer one: of all the corners in a cell a few dots wide only the one
// furthest out is kept, and triangles left without a size go. The same sides face the moon as before, because a map holds only the far side of everything.
const CELL = 4.5, CAT_CELL = 5, WIDEST = 0.12, COARSE = 0.02;       // dots to a cell, and how wide one may get. Maps finer than COARSE, in metres to a dot, get the full shape
function plainer(geo, cell) {
  const p = geo.attributes.position, ix = geo.index, n = geo.userData.shell || (ix || p).count, of = geo.userData.loose?.of, at = Array.from({ length: n }, (_, i) => { const c = ix ? ix.getX(i) : i; return [p.getX(c), p.getY(c), p.getZ(c)]; });
  const mid = [0, 1, 2].map(a => { let lo = Infinity, hi = -Infinity; for (const c of at) { lo = min(lo, c[a]); hi = max(hi, c[a]); } return (lo + hi) / 2; }), best = new Map(), seen = new Set(), points = [], links = [];
  const cells = at.map((c, i) => { const k = c.reduce((sum, x) => sum * 256 + Math.round(x / cell) + 128, of ? of[i] : 0), l = hypot(c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]), b = best.get(k); if (!b || l > b.l) best.set(k, { l, c }); return k; });
  for (let i = 0; i < n; i += 3) {
    const k = cells.slice(i, i + 3), low = k.indexOf(min(...k)), id = `${k[low]} ${k[(low + 1) % 3]} ${k[(low + 2) % 3]}`; if (new Set(k).size < 3 || seen.has(id)) continue;
    seen.add(id); for (let j = 0; j < 3; j++) { points.push(...best.get(k[j]).c); links.push(of ? of[i + j] : 0); }
  }
  const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3)); if (of) g.userData.loose = { of: links }; return g;
}

// Where a cat's eyes are on his head, just in front of them, and when there is nobody home behind them: stars go round his head, or he is in a net, or on his back in the air.
const EYE = { y: 0.262, z: 0.42, gap: 0.15 }, DAZED = new Set(['dizzy', 'bagged', 'flail', 'treading']);
// The shader clamps tints to white. Red above white carries the hit flash. Use
// the space above white on green and blue for a blink and an open mouth. Leave
// the tint alone if the actor is hurt or a scene already put a tint on it.
function expression(tint, name, kind, now, phase) {
  if (tint.r !== 1 || tint.g !== 1 || tint.b !== 1) return;
  const shift = name === 'bella' ? 0 : name === 'indy' ? 1.12 : name === 'pom' ? 2.13 : 0.52;
  const beat = (now + shift + phase) % 4.73;
  const blink = ease(clamp01((0.098 - abs(beat - 3.76)) / 0.076));
  const shut = kind === 'dizzy' || kind === 'lick' || kind === 'flail';
  tint.g += shut ? 1 : kind === 'bark' ? 0.28 : blink;
  tint.b += kind === 'bark' ? 1 : kind === 'lick' || kind === 'up' ? 0.74 :
    kind === 'flail' || kind === 'bagged' ? 0.48 : kind === 'march' && !LOOSE[name] ? 0.38 + 0.12 * sin(now * 12 + phase) : 0;
}

export class Troupe {
  constructor(scene, name) {
    const spec = FACTORIES[name], parts = createCharacter(name), stage = this.stage = Stage.of(scene), keys = this.keys = Object.keys(parts).filter(k => k !== 'hat'), cat = !!LOOSE[name], width = LINE[name] || 0.022, color = spec.rim;
    // Every cat wears the same kind of paint, so all of them go out in one draw.
    this.name = name; this.n = this.hats = 0; this.cap = spec.cap; this.fill = stage.paint(cat ? 'cats' : name, () => figure(name));
    // Each copy has a joint for every part, one for the character as a whole, then one for every loose link. Helmets come off, so they have joints of their own.
    this.step = keys.length + 1; const first = {}; this.loose = {}; let ends = 0;
    for (const k of keys) { const l = parts[k].userData.loose; if (!l) continue; first[k] = this.step; this.step += l.joints; this.loose[k] = { first: first[k], chains: l.chains.map(c => ({ ...c, at: c.at.map(p => new T.Vector3(...p)), node: (ends += c.at.length - 1) - c.at.length + 1 })) }; }
    this.first = stage.room(this.cap * this.step); this.balls = new Float32Array(this.cap * 4); this.cut = this.hatCut = Infinity;
    // What everyone's springs and fades were doing a moment ago. See find().
    this.dt = this.was = this.frame = 0; this.memory = Array.from({ length: this.cap }, (_, id) => ({ id, phase: id * 1.7, x: 0, z: 0, frame: -9, node: new Float32Array(ends * NODE), kind: '', shown: new Float32Array(FADED.length * 4), from: new Float32Array(FADED.length * 4), k: 1 })); this.last = [];
    // Where everyone stands, for the shade on the ground: x, height, z, size. Then both feet: x, height, z. shadows.js reads these.
    this.prints = new Float32Array(this.cap * 4); this.feet = new Float32Array(this.cap * 6); this.stood = this.walked = 0;
    // And where every cat's eyes are and which way they look, for the shine sprites.js lays over them: the middle between them, the way to his left one, then x and z of where he faces.
    this.eyes = cat ? new Float32Array(this.cap * 8) : null; this.awake = 0;
    // Trails reads the two endpoints of Extra Sharp after the pose and
    // the grip have both been applied. Only one fighter carries it.
    if (name === 'indy') this.blade = { base: new T.Vector3(), tip: new T.Vector3(), cutting: false };
    const body = keys.map((k, joint) => ({ k, geo: parts[k], joint })), dark = body.map(p => ({ ...p, shell: true })); this.body = untie(this.fill, this.fill.shape(body), body, first);
    // Every part throws its shadow from where it is: swinging paws, ears and tail too. Only the fine detail is left out.
    this.cast = () => { const { moving } = stage.shadows, list = stage.dot > COARSE ? dark.map(p => ({ ...p, geo: plainer(p.geo, min(WIDEST, stage.dot * (cat ? CAT_CELL : CELL))) })) : dark; return untie(moving, moving.shape(list), list, first); };
    // The phone's back rows use fewer rings and folds, with exactly the same
    // joints. Pack both distances in the same batch during warm-up.
    if (name === 'grunt' || name === 'zoomie' || name === 'pom') this.prepareDistance = () => {
      const small = createCharacter(name, true);
      if (small === parts) return; // rigid model with its own geometry
      const list = keys.map((k, joint) => ({ k, geo: small[k], joint }));
      const shade = list.map(p => ({ ...p, geo: plainer(p.geo, WIDEST) }));
      const { moving } = stage.shadows;
      this.distant = {
        body: untie(this.fill, this.fill.shape(list), list, first),
        hat: small.hat && this.fill.shape([{ geo: small.hat }]),
        shadow: untie(moving, moving.shape(shade), shade, first),
      };
    };
    // Outlines use the plain shape, without eyes and trim, and only near cats get one. Legs and cats' tails go without. They are only made if somebody asks for ink.
    this.ink = () => {
      const l = stage.lines, list = dark.map(p => ({ ...p, width, color })).filter(p => !p.k.startsWith('leg') && !(p.k === 'tail' && cat)); this.line = untie(l, l.shape(list), list, first);
      if (parts.hat) this.hatLine = l.shape([{ geo: parts.hat, shell: true, width, color }]);
    };
    // A link can reach a little further than the part does at rest: as far as its joint, and from there as far as its furthest corner.
    const arm = g => max(reach(g), ...(g.userData.loose?.chains || []).map(c => { let l = 0; for (let i = 1; i < c.at.length; i++) l += hypot(...c.at[i].map((x, a) => x - c.at[i - 1][a])); return hypot(...c.at[0]) + l * 1.25 + 0.1; }));
    this.reach = max(...keys.map(k => v.fromArray(PIVOT[k]).setY(PIVOT[k][1] - MIDDLE).length() + arm(parts[k]) * (SWELLS[name] || 1))) + width;
    this.actor = null;             // whoever plays this part instead. It gets the same begin(), push() and end() calls, and nothing is drawn here
    if (parts.hat) { this.hatCap = this.cap + (LOOSE[name] || 0); this.hatFirst = stage.room(this.hatCap); this.hatBalls = new Float32Array(this.hatCap * 4); this.wearers = []; this.hatReach = reach(parts.hat) + width; this.hat = this.fill.shape([{ geo: parts.hat }]); }
    stage.players.push(this);
  }
  // Made when it is first asked for: by then shadows.js has said how fine its map is.
  get shadow() { return this.thrown ||= this.cast(); }
  // view.js sets the clock in the middle of a frame, so the springs run one frame behind it. When the game stands still, so do they.
  begin() {
    const now = LIGHT.uTime.value;
    this.dt = max(0, min(0.1, now - this.was)); this.was = now; this.frame++;
    this.n = this.hats = this.stood = this.walked = this.awake = 0;
    this.cut = this.hatCut = Infinity;
    if (this.name === 'pom') beginLanterns();
    if (this.blade) this.blade.cutting = false;
    this.actor?.begin();
  }
  // Everyone pushed after this is far away and goes without an outline.
  split() { this.cut = this.n; this.hatCut = this.hats; }
  // Springs have to know who was who a moment ago, and nobody says. So he is whoever stood nearest, and most often whoever came at this place in the row.
  find(x, z) {
    const was = this.frame - 1, d = m => m.frame === was ? hypot(m.x - x, m.z - z) : Infinity, M = this.memory; let best = this.last[this.n]; if (!best || d(best) > 0.3) { let near = 1.6; best = null; for (const m of M) { const l = d(m); if (l < near) { near = l; best = m; } } }
    const known = !!best; if (!best) for (const m of M) if (m.frame !== this.frame && (!best || m.frame < best.frame)) best = m;
    best.fresh = !known; best.x = x; best.z = z; best.frame = this.frame; return this.last[this.n] = best;
  }
  // r: x y z yaw scale, optional pitch/roll/sq (squash)/bare (no helmet). pose: part -> [rx, ry, rz]
  // way, lean, long: which way a blow or a flight goes, how far he tips along it, and how much he stretches along it.
  // flash: 0 to 1, lights the edge of a fighter on contact. A pose that moves the whole body itself (pose.whole) takes the place of r's pitch and height.
  push(r, pose, tint = 0xffffff) {
    if (this.stood < this.cap) { const p = this.prints, i = this.stood++ * 4; p[i] = r.x; p[i + 1] = r.y || 0; p[i + 2] = r.z; p[i + 3] = r.scale || 1; }
    if (this.actor) return this.actor.push(r, pose, tint); if (this.n >= this.cap) return; const me = this.find(r.x, r.z); ACTS[this.name]?.(pose, ASKED, me.id); this.fade(me, pose);
    // Squash and landing can coincide on a cat. Ease the deepest part
    // of the compression so its features survive hit-stop and rebound.
    const press = this.eyes ? max(0, .88 - (r.sq || 1)) : 0;
    const sq = press ? .88 - press / (1 + 6 * press) : r.sq || 1;
    const own = pose.whole?.[3] ? pose.whole : null, tip = own || !pose.tilt ? ZERO : pose.tilt, dash = own ? own[2] : 0, k = r.scale || 1, long = r.long || 1, thin = 1 / sqrt(long), w = r.way || 0, { keys, stage } = this, first = this.first + this.n * this.step;
    q.setFromEuler(e.set(own ? own[0] : (r.pitch || 0) + tip[0], r.yaw - w + tip[1], (r.roll || 0) + tip[2], 'YXZ')); root.compose(v.set(0, 0, 0), q, s.set(k / sqrt(sq), k * sq, k / sqrt(sq)));
    q.setFromEuler(e.set(r.lean || 0, w, 0, 'YXZ')); root.premultiply(outer.compose(v.set(r.x + Math.sin(r.yaw) * dash, own ? own[1] : r.y || 0, r.z + Math.cos(r.yaw) * dash), q, s.set(thin, thin, long))); s.set(1, 1, 1);
    tone.set(tint); if (r.flash) tone.setRGB(1 + r.flash, 1 + r.flash, 1 + r.flash);
    expression(tone, this.name, ASKED.kind, this.was, me.phase);
    AHEAD.setFromMatrixColumn(root, 2).normalize();
    for (let i = 0; i < keys.length; i++) {
      const m = this.hang(keys[i], pose[keys[i]]), l = this.loose[keys[i]];
      if (this.eyes && keys[i] === 'head' && !DAZED.has(ASKED.kind)) { const E = this.eyes, o = this.awake++ * 8; v.set(0, EYE.y, EYE.z).applyMatrix4(m).toArray(E, o); v.setFromMatrixColumn(m, 0).multiplyScalar(EYE.gap).toArray(E, o + 3); v.setFromMatrixColumn(m, 2).normalize(); E[o + 6] = v.x; E[o + 7] = v.z; }
      if (l) this.dangle(l, m, me, pose, first, i); else stage.move(first + i, m, tone);
      if (keys[i] === 'legL' || keys[i] === 'legR') v.set(0, -0.17, 0.05).applyMatrix4(m).toArray(this.feet, this.walked++ * 3);
    }
    stage.move(first + keys.length, root); const big = k * max(sq, 1 / sqrt(sq)) * max(long, thin);
    me.scale = k; // Changing the squash or stretch during an impact must not swap the mesh.
    v.set(0, MIDDLE, 0).applyMatrix4(root).toArray(this.balls, this.n * 4); this.balls[this.n++ * 4 + 3] = this.reach * big;
    if (this.hat && !r.bare) this.wear(this.hang('hat', pose.head), tone, this.hatReach * big, me);
  }
  // From the pose he was in to the one he is asked for. Everything between here and the next picture is worked out in `pose` itself.
  fade(me, pose) {
    if (me.kind !== ASKED.kind) { me.k = me.fresh || BLOW[ASKED.kind] ? 1 : 0; me.kind = ASKED.kind; me.from.set(me.shown); } else if (me.fresh) me.k = 1; me.k = min(1, me.k + this.dt / FADE); const k = me.k * me.k * (3 - 2 * me.k); let i = 0;
    for (const n of FADED) { const a = pose[n]; for (let j = 0; j < 4; j++, i++) { const to = j < 3 || n === 'tilt' || n === 'ears' ? a?.[j] || 0 : a?.[3] || 1; me.shown[i] = k < 1 ? me.from[i] + (to - me.from[i]) * k : to; if (a && k < 1) a[j] = me.shown[i]; } }
  }
  // A part with loose links. m: where the pose alone puts it. Each link starts from where the one before it ended up.
  dangle({ first: at, chains }, m, me, pose, first, own) {
    const { stage, dt, was } = this; if (!chains[0].own) stage.move(first + own, m, tone); let joint = first + at;
    for (const c of chains) {
      M.copy(m);
      // What is held goes where the paw goes, but keeps its own bearing: a spear stays upright however the arm swings. It may also be put away.
      if (c.kind === 'held') {
        const a = pose.gear || ZERO, p = c.at[0], size = a[3] || 1;
        FROM.copy(p).applyMatrix4(m);
        M.copy(root).setPosition(FROM);
        part.compose(v.set(0, 0, 0), q.setFromEuler(e.set(a[0], a[1] * c.side, -a[2] * c.side, 'YXZ')), one.setScalar(size));
        M.multiply(part).multiply(part.makeTranslation(-p.x, -p.y, -p.z));
        if (c.wick) carryLantern(v.fromArray(c.wick).applyMatrix4(M), size);
        if (this.blade && ASKED.kind === 'slash' && size > .1) {
          this.blade.base.copy(p).applyMatrix4(M);
          this.blade.tip.copy(c.at[1]).applyMatrix4(M);
          this.blade.cutting = true;
        }
        stage.move(joint++, M, tone);
        continue;
      }
      // Ears are laid back or pricked before the wind gets them.
      if (c.kind === 'ear') { const a = pose.ears || ZERO, p = c.at[0]; part.compose(p, q.setFromEuler(e.set(a[0], a[1] * c.side, -a[2] * c.side, 'YXZ')), one.setScalar(1)); M.multiply(part).multiply(part.makeTranslation(-p.x, -p.y, -p.z)); }
      for (let i = 0; i < c.at.length - 1; i++) {
        FROM.copy(c.at[i]).applyMatrix4(M); TO.copy(c.at[i + 1]).applyMatrix4(M); sway(me.node, (c.node + i) * NODE, FROM, TO, AHEAD, SPRINGS[c.kind], dt, was + me.phase, me.fresh, TURN);
        part.makeRotationFromQuaternion(TURN); v.copy(FROM).applyQuaternion(TURN); part.setPosition(FROM.x - v.x, FROM.y - v.y, FROM.z - v.z); M.premultiply(part); stage.move(c.own && !i ? first + own : joint++, M, tone);
      }
    }
  }
  // Where a part ends up when it turns about its joint. A fourth number is how much larger it is than life.
  hang(k, a = ZERO) { const o = PIVOT[k]; part.compose(v.set(o[0], o[1], o[2]), q.setFromEuler(e.set(a[0], a[1], a[2], 'YXZ')), one.setScalar(a[3] || 1)); return tmp.multiplyMatrices(root, part); }
  wear(m, tint, r, wearer = null) { const i = this.hats++, b = this.hatBalls; this.wearers[i] = wearer; this.stage.move(this.hatFirst + i, m, tint); v.setFromMatrixPosition(m).toArray(b, i * 4); b[i * 4 + 3] = r; }
  // A helmet that has come off, turning about its own middle.
  helmet(x, y, z, rx, ry, rz, k) {
    if (!this.hat || this.hats >= this.hatCap) return;
    root.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(k, k, k)); s.set(1, 1, 1);
    this.wear(tmp.multiplyMatrices(root, part.makeTranslation(0, -0.42, 0)), tone.set(0xffffff), this.hatReach * k);
  }
  end() { this.actor?.end(); }
  // For the stage, once for every picture. Whoever is out of the picture is not drawn, but his shadow can still reach into it: shadows.js knows whether it does.
  draw({ lines, shadows, ink }) {
    const { stage, fill, balls: b, hatBalls: h } = this; if (ink && !this.line) this.ink();
    const phone = stage.dot > COARSE && !ink;
    if (phone) {
      // During warm-up the stage is still empty. Pack the near shadow as
      // well, so the first rush from the gate never rebuilds the batch.
      this.thrown ||= this.cast();
      if (this.prepareDistance) { this.prepareDistance(); this.prepareDistance = null; }
    }
    const far = phone && this.distant, l = stage.lens.elements;
    // Project one local metre. In a wide frame a face of the same apparent
    // height covers fewer pixels on the phone. Allow up to a twofold change
    // on rotation. Keep the nearest five metres detailed even with a wide
    // lens. The two thresholds below leave room for camera bob.
    const vertical = far && hypot(l[1], l[5], l[9]);
    const horizontal = far && hypot(l[0], l[4], l[8]);
    const unit = far && max(.58, .5 * sqrt(vertical * max(vertical, horizontal)) * min(1, max(.5, horizontal / vertical)));
    for (let i = 0; i < this.n; i++) {
      const joint = this.first + i * this.step, o = i * 4, x = b[o], y = b[o + 1], z = b[o + 2], r = b[o + 3];
      const seen = stage.sees(x, y, z, r), me = this.last[i];
      if (far) {
        const depth = x * l[3] + y * l[7] + z * l[11] + l[15];
        const threshold = me.fresh ? 0.107 : me.distant ? 0.115 : 0.1;
        me.distant = me.scale * unit < depth * threshold;
      }
      const shape = far && me.distant ? far : this;
      if (seen || !stage.falls || stage.falls(x, y, z, r)) shadows.moving.put(shape.shadow, joint);
      if (!seen) continue;
      fill.put(shape.body, joint); if (ink && i < this.cut) lines.put(this.line, joint);
    }
    for (let i = 0; i < this.hats; i++) {
      const joint = this.hatFirst + i, o = i * 4;
      if (!stage.sees(h[o], h[o + 1], h[o + 2], h[o + 3])) continue;
      fill.put(far && this.wearers[i]?.distant ? far.hat : this.hat, joint);
      if (ink && i < this.hatCut) lines.put(this.hatLine, joint);
    }
  }
}

// ---------- poses ----------
// Standard poses. t is a running clock, offset per character. Every call writes into the same few numbers, so drawing
// a whole street of cats makes no garbage; use the result before asking for another.
//
// `whole` is the body as a whole: [pitch, height, how far forward, 1 to use it]. `tilt` leans it from the feet, on top of whatever view.js does: [pitch, yaw, roll].
// `gear` is how he holds what is in his paw: [tipped forward, turned outward, leaned outward, size], from his body, not his arm. PUT_AWAY as its size hides it. `ears`: [forward, turned, outward]. ASKED is what was last asked for, for a model that has clips of its own.
const P = Object.fromEntries([...Object.keys(PIVOT), 'whole', 'tilt', 'gear', 'ears'].map(k => [k, [0, 0, 0, 0]])), S = Math.sin, clamp01 = v => Math.min(1, Math.max(0, v)), ease = v => v * v * (3 - 2 * v), PUT_AWAY = 0.001;
const FADED = [...Object.keys(PIVOT).filter(k => k !== 'hat'), 'tilt', 'gear', 'ears'], AHEAD = new T.Vector3(), FROM = new T.Vector3(), TO = new T.Vector3(), TURN = new T.Quaternion(), M = new T.Matrix4();
export const ASKED = { kind: 'idle', t: 0, x: 0 };
// The simulation lands every blow 5 steps after the swing starts: a third of the way through a swipe and a fifth of the way through the headbutt.
// The poses below, and hero.js, put the hit on exactly those moments.
export const BLOW = { swipeR: 1 / 3, swipeL: 1 / 3, butt: 0.2 };
const set = (k, x = 0, y = 0, z = 0, k4 = 0) => { const a = P[k]; a[0] = x; a[1] = y; a[2] = z; a[3] = k4; };
export function poseOf(kind, t, x = 0) {
  for (const k in P) { const a = P[k]; a[0] = a[1] = a[2] = 0; a[3] = 0; } ASKED.kind = kind; ASKED.t = t; ASKED.x = x;
  const a = S(t * 14) * 0.9;
  switch (kind) {
    case 'run': set('legL', a); set('legR', -a); set('armL', -a * 0.8, 0, 0.2); set('armR', a * 0.8, 0, -0.2); set('tail', 0, S(t * 9) * 0.4); set('cape', 0.5 + S(t * 14) * 0.12, 0, S(t * 7) * 0.08); set('head', S(t * 14) * 0.05, 0, S(t * 7) * 0.05); break;
    // On the beat: t counts beats. Two steps to each, and a nod on every one. x is 1 for whoever is too heavy to hurry.
    case 'march': { const f = t - Math.floor(t), l = S(t * Math.PI * (x ? 1 : 2)) * (x ? 0.6 : 0.8), hit = Math.exp(-f * 6); set('legL', l); set('legR', -l); set('armL', -l * 0.7, 0, 0.18); set('armR', l * 0.7, 0, -0.18); set('head', 0.3 * hit, 0, S(t * Math.PI) * 0.07); set('tail', 0, S(t * Math.PI) * 0.6); set('cape', 0.2 + 0.18 * hit, 0, S(t * Math.PI) * 0.1); break; }
    case 'swing': { const w = Math.min(1, x * 1.6); set('armL', -1.9 + w * 2.3, 0, 0.5); set('armR', -1.9 + w * 2.3, 0, -0.5); set('cape', 0.5 + 0.7 * S(w * 3), 0, S(w * 3.1) * 0.5); set('head', -0.25 + 0.4 * w); set('tail', 0, 0.5); set('legL', -0.5); set('legR', 0.6); break; }
    // Bella's combo: right paw, left paw, then the crown. x runs from 0 to 1 through the hit. The paw is straight ahead of her, at its fastest
    // and its largest, at the very step the blow lands.
    case 'swipeR': case 'swipeL': {
      const m = kind === 'swipeR' ? 1 : -1, go = ease(clamp01((x - 0.09) / 0.48)), wind = Math.min(1, x / 0.09), [hit, rest] = m > 0 ? ['armR', 'armL'] : ['armL', 'armR'];
      set(hit, -1.5 * wind, m * (-1.45 * wind + go * 2.75), 0, 1 + 0.5 * Math.exp(-(((x - BLOW.swipeR) / 0.13) ** 2))); set(rest, 0.7, 0, m * 0.5); set('head', 0.12 * go * (1 - x), m * (go - 0.5) * 0.7); set('cape', 0.7, m * (0.5 - go) * 1.2); set('tail', 0, m * (0.5 - go) * 1.6); set('legL', m * 0.4 * (1 - x)); set('legR', -m * 0.4 * (1 - x)); break;
    }
    // She rears for three steps, throws herself forward in two, stays down while everything stands still for the hit, and gets up.
    case 'butt': {
      const up = ease(clamp01(x / 0.11)), go = clamp01((x - 0.11) / (BLOW.butt - 0.11)) ** 1.6, back = ease(clamp01((x - 0.44) / 0.5)), k = go * (1 - back);
      set('whole', (-0.5 * up * (1 - go) + 0.86 * go) * (1 - back), (0.3 * up * (1 - go) + 0.1 * go) * (1 - back), 0.34 * k - 0.12 * up * (1 - go), 1);
      set('head', (-0.6 * up * (1 - go) + 0.5 * go) * (1 - back), 0, 0, 1 + 0.16 * k * Math.exp(-Math.max(0, x - BLOW.butt) * 6)); set('armL', 0.5 * up + 0.8 * k, 0, 0.6 * up * (1 - back)); set('armR', 0.5 * up + 0.8 * k, 0, -0.6 * up * (1 - back)); set('legL', 0.75 * k); set('legR', -0.55 * k); set('cape', 0.15 * up + 1.15 * k); set('tail', -0.55 * k, S(t * 9) * 0.3 * back); break;
    }
    // Trotting on top of the wheel with her arms out for balance.
    case 'ride': set('legL', S(t * 24) * 1.1); set('legR', -S(t * 24) * 1.1); set('armL', -0.2, 0, 1.75 + S(t * 15) * 0.3); set('armR', -0.2, 0, -1.75 + S(t * 15) * 0.3); set('head', -0.1, 0, S(t * 15) * 0.08); set('cape', 0.95 + S(t * 20) * 0.12); set('tail', 0, S(t * 20) * 0.6); break;
    case 'slash': set('armR', -2.2 + x * 2.6, 0, -0.3); set('armL', 0.4, 0, 0.3); set('cape', 0.7); break;
    case 'bark': set('head', -0.35); set('armL', 0.6, 0, 0.6); set('armR', 0.6, 0, -0.6); set('cape', 0.9); break;
    case 'reach': set('armL', -1.5, 0, 0.1); set('armR', -1.5, 0, -0.1); set('legL', a * 0.8); set('legR', -a * 0.8); set('tail', 0, S(t * 8) * 0.3); set('cape', 0.2); break;
    case 'up': set('armL', -2.8, 0, 0.3); set('armR', -2.8, 0, -0.3); set('head', -0.2); set('cape', 0.3); set('tail', 0, S(t * 12) * 0.5); break;
    case 'wiggle': set('legL', S(t * 18) * 0.35); set('legR', -S(t * 18) * 0.35); set('armL', -0.9, 0, 0.1); set('armR', -0.9, 0, -0.1); set('head', -0.4); set('tail', 0.4, S(t * 18) * 0.7); set('cape', 0.3, 0, S(t * 18) * 0.15); break;
    case 'dizzy': set('head', S(t * 5) * 0.2, 0, Math.cos(t * 5) * 0.3); set('armL', 0, 0, 0.7); set('armR', 0, 0, -0.7); set('tail', 0, 0, S(t * 5) * 0.4); break;
    case 'flail': set('armL', -2 + S(t * 22) * 0.8, 0, 0.5); set('armR', -2 - S(t * 22) * 0.8, 0, -0.5); set('legL', S(t * 20)); set('legR', -S(t * 20)); set('cape', 1); set('tail', 0, S(t * 20) * 0.6); set('head', S(t * 16) * 0.2, 0, S(t * 13) * 0.25); break;
    // Tied up: arms and legs stuck out between the strings, still kicking.
    case 'bagged': set('armL', -1.1 + S(t * 15) * 0.5, 0, 1.1); set('armR', -1.1 - S(t * 17) * 0.5, 0, -1.1); set('legL', -0.9 + S(t * 14) * 0.6); set('legR', -0.9 - S(t * 16) * 0.6); set('tail', 0.9, S(t * 12) * 0.9); set('head', S(t * 9) * 0.2, S(t * 6) * 0.5, S(t * 11) * 0.3); break;
    case 'treading': set('armL', -1.4 + S(t * 26) * 0.9, 0, 0.8); set('armR', -1.4 - S(t * 26) * 0.9, 0, -0.8); set('legL', S(t * 30) * 1.1); set('legR', -S(t * 30) * 1.1); set('head', 0.55); set('tail', 0, S(t * 24) * 0.8); break;
    case 'lick': set('head', 0.75 + S(t * 11) * 0.22, S(t * 3) * 0.3); set('armL', -0.7, 0, 0.2); set('armR', -0.7, 0, -0.2); set('tail', 0, S(t * 14) * 0.7); set('cape', 0.3); break;
    default: set('body', 0, 0, 0, 1 + S(t * 2.2) * 0.012); set('head', S(t * 2) * 0.04, S(t * 0.9) * 0.18); set('tail', 0, S(t * 3) * 0.35); set('cape', 0.05 + S(t * 2) * 0.04); set('armL', S(t * 2) * 0.06, 0, 0.1); set('armR', -S(t * 2) * 0.06, 0, -0.1);
  }
  return P;
}

// How each of them does it. The poses above are the same for everybody; these make a soldier out of one and a sprinter out of the next.
// p: the pose, to be changed in place. kind, t, x: what was asked for. id: always the same number for the same one, so that no two move quite alike.
const put = (a, x, y, z, k) => { a[0] = x; a[1] = y; a[2] = z; if (k !== undefined) a[3] = k; }, step = t => { const f = t - Math.floor(t); return Math.exp(-f * 6); };
const busy = { reach: 1, bagged: 1, treading: 1, wiggle: 1, lick: 1 }, carrying = (p, kind) => kind !== 'up' && p.armL[0] < -2.7 && p.armR[0] < -2.7;
const ACTS = {
  // A queen's walk: her shoulders turn against her steps, and she stands with her chest out and her arms off her sides.
  bella(p, { kind, t }) {
    if (kind === 'march') { const l = S(t * Math.PI * 2), hit = step(t); put(p.armL, -l * 0.85 - 0.1, 0, 0.42); put(p.armR, l * 0.85 - 0.1, 0, -0.42); put(p.tilt, 0.05 + 0.05 * hit, l * 0.13, l * 0.045); p.head[1] = -l * 0.1; p.head[2] = -l * 0.05; put(p.ears, -0.12 - 0.1 * hit, 0, 0.1); }
    else if (kind === 'idle') { put(p.armL, 0.22 + S(t * 2) * 0.05, 0, 0.5 + S(t * 2.2) * 0.03); put(p.armR, 0.22 + S(t * 2) * 0.05, 0, -0.5 - S(t * 2.2) * 0.03); put(p.tilt, -0.045, S(t * 0.9) * 0.05, S(t * 1.1) * 0.02); put(p.legL, 0, 0.25, 0.1); put(p.legR, 0, -0.25, -0.1); }
    else if (kind === 'bark') { put(p.armL, 0.95, 0, 0.95); put(p.armR, 0.95, 0, -0.95); put(p.legL, -0.2, 0.3, 0.16); put(p.legR, -0.2, -0.3, -0.16); put(p.ears, -0.5, 0, 0.35); }
  },
  // Sword up, ears back when he runs and pricked when he listens.
  indy(p, { kind, t, x }) {
    if (kind === 'march') { const l = S(t * Math.PI * 2), hit = step(t); put(p.armR, -0.5 + l * 0.22, 0.25, -0.62); put(p.gear, -0.95 - l * 0.12, 0.5, 0); put(p.armL, -l * 1.05, 0, 0.36); put(p.legL, l, 0, 0); put(p.legR, -l, 0, 0); put(p.tilt, 0.22, l * 0.12, l * 0.05); p.head[0] = -0.16 + 0.12 * hit; put(p.ears, -0.55 - 0.12 * hit, 0, 0.14); }
    else if (kind === 'idle') { put(p.armR, -0.72 + S(t * 2) * 0.05, 0.1, -0.42); put(p.gear, -1.0 + S(t * 2) * 0.04, 0.55, 0); put(p.armL, 0.2, 0, 0.48); put(p.tilt, -0.03, -0.12 + S(t * 0.9) * 0.05, 0); put(p.legL, -0.14, 0.3, 0.08); put(p.legR, 0.1, -0.2, -0.06); put(p.ears, 0.04 + S(t * 1.7) * 0.05, S(t * 0.8) * 0.2, max(0, S(t * 0.63)) ** 12 * 0.3); }
    else if (kind === 'slash') {
      // Arrest the downward stroke as the edge nears the street.
      // Turn the wrist across the body and lift into the recovery.
      const lift = max(0, x - .5) ** 2, across = ease(clamp01((x - .35) / .62));
      put(p.armR, -2.5 + x * 3.1 - 3.8 * lift, .6 - x * 1.1, -.35);
      put(p.gear, -1.5 + x * 2.2 - 5.25 * lift, .7 - x * 1.3 - .97 * across, 0);
      put(p.armL, .7, 0, .7); put(p.tilt, .12 + .2 * x - .5 * lift, .5 - x, 0);
      put(p.legL, -.55, 0, 0); put(p.legR, .6, 0, 0); put(p.ears, -.6, 0, .1);
    }
    else if (kind === 'up') put(p.gear, -1.45 + S(t * 9) * 0.12, 0.2, 0); else put(p.gear, -0.6, 0.4, 0);
  },
  // Small, proud, and always holding the light up.
  pom(p, { kind, t }, id) {
    if (kind === 'march') { const l = S(t * Math.PI * 2), hit = step(t); put(p.armL, -1.12 + 0.1 * hit, -0.1, 0.22); put(p.gear, 0.12 * hit - 0.12, 0.12, S(t * Math.PI * 2 - 0.9) * 0.2); put(p.armR, l * 0.95, 0, -0.42); put(p.legL, l * 1.05, 0, 0); put(p.legR, -l * 1.05, 0, 0); put(p.tilt, 0.07, l * 0.1, l * 0.085); p.head[0] = -0.1 + 0.2 * hit; }
    else if (kind === 'idle') { put(p.armL, -0.95 + S(t * 1.9 + id) * 0.05, 0, 0.26); put(p.gear, S(t * 1.9 + id - 0.6) * 0.06 - 0.1, 0.15, S(t * 1.3 + id) * 0.09); put(p.armR, 0.16, 0, -0.5); put(p.tilt, -0.06, 0, S(t * 1.6 + id) * 0.035); put(p.legL, 0, 0.3, 0.05); put(p.legR, 0, -0.3, -0.05); p.head[1] = S(t * 0.7 + id * 1.9) * 0.4; put(p.tail, 0, S(t * 7 + id) * 0.45, 0); }
    else if (busy[kind] || kind === 'up') p.gear[3] = kind === 'up' ? 1 : PUT_AWAY; if (kind === 'up') put(p.gear, -0.5, 0, 0);
  },
  // A soldier with a spear, who would much rather be asleep.
  grunt(p, { kind, t }, id) {
    if (busy[kind] || carrying(p, kind)) { p.gear[3] = PUT_AWAY; put(p.ears, -0.2, 0, 0.1); return; }
    if (kind === 'march') { const l = S(t * Math.PI * 2), hit = step(t), low = 0.1 * S(id * 2.3); put(p.armR, -0.78 - 0.12 * hit, 0.12, -0.4); put(p.gear, 0.3 + low + 0.1 * hit, 0, 0.2); put(p.armL, -l * 0.9 - 0.15, 0, 0.45); put(p.legL, l * 0.95, 0, 0); put(p.legR, -l * 0.95, 0, 0); put(p.tilt, 0.17 + 0.05 * hit, l * 0.13, l * 0.07); p.head[0] = -0.06 + 0.24 * hit; p.head[1] = S(t * 0.8 + id * 1.7) * 0.22 - l * 0.08; }
    else if (kind === 'idle') { put(p.armR, -0.5, 0, -0.42); put(p.gear, -0.08, 0, 0.13 + S(t * 1.4 + id) * 0.04); put(p.tilt, 0.08, 0, 0); p.head[1] = S(t * 1.6 + id) * 0.55; p.head[0] = 0.12 + S(t * 5 + id) * 0.05; }
    else if (kind === 'up') { put(p.armR, -2.5 + S(t * 22) * 0.12, 0, -0.35); put(p.gear, 0.25 + S(t * 22) * 0.16, 0, 0.45); put(p.armL, -2.3, 0, 0.75); put(p.tilt, -0.12, 0.3, 0); put(p.legL, -0.4, 0, 0.1); put(p.legR, 0.45, 0, -0.1); }
    else if (kind === 'flail') put(p.gear, S(t * 11) * 1.4, 0, 0.9); else if (kind === 'dizzy') put(p.gear, 0.1, 0, 0.5 + S(t * 5) * 0.12);
  },
  // Flat out: leaning into it, arms and ears swept back.
  zoomie(p, { kind, t }, id) {
    if (kind === 'march' && !carrying(p, kind)) { const l = S(t * Math.PI * 2), hit = step(t); put(p.armL, 1.25 + l * 0.14, 0, 0.55); put(p.armR, 1.25 - l * 0.14, 0, -0.55); put(p.legL, l * 1.3, 0, 0); put(p.legR, -l * 1.3, 0, 0); put(p.tilt, 0.5 + 0.05 * hit, l * 0.12, l * 0.08); put(p.head, -0.42 + 0.1 * hit, -l * 0.08, 0); put(p.ears, -0.7, 0, 0.12); put(p.tail, -0.5, S(t * Math.PI) * 0.5, 0); put(p.cape, 0.12, 0, S(t * Math.PI) * 0.1); }
    else if (kind === 'idle') { put(p.tilt, 0.16, 0, S(t * 9 + id) * 0.02); put(p.armL, 0.5, 0, 0.6); put(p.armR, 0.5, 0, -0.6); p.head[1] = S(t * 3.4 + id) * 0.6; put(p.ears, S(t * 4 + id) * 0.12, 0, 0.1); }
    else if (kind === 'up') { put(p.armL, -2.2 + S(t * 25) * 0.2, 0, 0.8); put(p.armR, -2.2 - S(t * 25) * 0.2, 0, -0.8); put(p.tilt, -0.1, 0, 0); put(p.ears, -0.5, 0, 0.2); }
  },
  // All that weight goes from one foot to the other, behind the shield.
  chonk(p, { kind, t }) {
    if (carrying(p, kind) || busy[kind]) return;
    if (kind === 'march') { const w = S(t * Math.PI), hit = step(t); put(p.tilt, 0.05 + 0.05 * hit, w * 0.12, w * 0.13); put(p.armL, -0.55 - 0.08 * hit, 0.25, 0.22); put(p.armR, w * 0.6 - 0.1, 0, -0.42); put(p.legL, w * 0.75, 0, 0); put(p.legR, -w * 0.75, 0, 0); put(p.head, -0.05 + 0.2 * hit, -w * 0.12, -w * 0.09); }
    else if (kind === 'idle') { put(p.armL, -0.5, 0.2, 0.2); put(p.armR, 0.1, 0, -0.42); }
  },
};
