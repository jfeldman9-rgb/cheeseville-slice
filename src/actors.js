// Draws and poses the characters built in characters.js. A whole character is one shape hung from joints (see batch.js),
// so 28 cats cost the same draw calls as one. A finished model can take a character's part: see `actor` below and hero.js.
import * as T from 'three';
import { Stage } from './batch.js';
import { figure } from './paint.js';
import { FACTORIES, PIVOT, createCharacter } from './characters.js';

const root = new T.Matrix4(), outer = new T.Matrix4(), part = new T.Matrix4(), tmp = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3(1, 1, 1), one = new T.Vector3(1, 1, 1), tone = new T.Color();
const ZERO = [0, 0, 0], MIDDLE = 0.6;                         // every part swings within reach of a point this high up
const SWELLS = { bella: 1.5 };                                  // her paws and crown grow as they strike
const LINE = { bella: 0.034, indy: 0.026 };                    // how far outlines stand off, in metres; everyone else has 0.022
export const LOOSE = { grunt: 24, zoomie: 8, chonk: 3 };       // helmets that can lie about in the street

const { max, sqrt } = Math, reach = g => { if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere.center.length() + g.boundingSphere.radius; };

export class Troupe {
  constructor(scene, name) {
    const spec = FACTORIES[name], parts = createCharacter(name), stage = this.stage = Stage.of(scene), keys = this.keys = Object.keys(parts).filter(k => k !== 'hat'), cat = !!LOOSE[name], width = LINE[name] || 0.022, color = spec.rim;
    // Every cat wears the same kind of paint, so all of them go out in one draw.
    this.n = this.hats = 0; this.cap = spec.cap; this.fill = stage.paint(cat ? 'cats' : name, () => figure(name));
    // Each copy has a joint for every part, then one for the character as a whole. Helmets come off, so they have joints of their own.
    this.step = keys.length + 1; this.first = stage.room(this.cap * this.step); this.balls = new Float32Array(this.cap * 4); this.cut = this.hatCut = Infinity;
    this.body = this.fill.shape(keys.map((k, joint) => ({ geo: parts[k], joint })));
    // Outlines use the plain shape, without eyes and trim, and only near cats get one. Legs and cats' tails go without.
    this.line = stage.lines.shape(keys.map((k, joint) => ({ k, geo: parts[k], joint, shell: true, width, color })).filter(p => !p.k.startsWith('leg') && !(p.k === 'tail' && cat)));
    // Every part throws its shadow from where it is: swinging paws, ears and tail too. Only the fine detail is left out.
    this.shadow = stage.shadows.moving.shape(keys.map((k, joint) => ({ geo: parts[k], joint, shell: true })));
    this.reach = max(...keys.map(k => v.fromArray(PIVOT[k]).setY(PIVOT[k][1] - MIDDLE).length() + reach(parts[k]) * (SWELLS[name] || 1))) + width;
    this.actor = null;             // whoever plays this part instead. It gets the same begin(), push() and end() calls, and nothing is drawn here
    if (parts.hat) {
      this.hatCap = this.cap + (LOOSE[name] || 0); this.hatFirst = stage.room(this.hatCap); this.hatBalls = new Float32Array(this.hatCap * 4); this.hatReach = reach(parts.hat) + width;
      this.hat = this.fill.shape([{ geo: parts.hat }]); this.hatLine = stage.lines.shape([{ geo: parts.hat, shell: true, width, color }]);
    }
    stage.players.push(this);
  }
  begin() { this.n = this.hats = 0; this.cut = this.hatCut = Infinity; this.actor?.begin(); }
  // Everyone pushed after this is far away and goes without an outline.
  split() { this.cut = this.n; this.hatCut = this.hats; }
  // r: x y z yaw scale, optional pitch/roll/sq (squash)/bare (no helmet). pose: part -> [rx, ry, rz]
  // way, lean, long: which way a blow or a flight goes, how far he tips along it, and how much he stretches along it.
  // flash: 0 to 1, turns him white. A pose that moves the whole body itself (pose.whole) takes the place of r's pitch and height.
  push(r, pose, tint = 0xffffff) {
    if (this.actor) return this.actor.push(r, pose, tint); if (this.n >= this.cap) return;
    const own = pose.whole?.[3] ? pose.whole : null, dash = own ? own[2] : 0, sq = r.sq || 1, k = r.scale || 1, long = r.long || 1, thin = 1 / sqrt(long), w = r.way || 0, { keys, stage } = this, first = this.first + this.n * this.step;
    q.setFromEuler(e.set(own ? own[0] : r.pitch || 0, r.yaw - w, r.roll || 0, 'YXZ')); root.compose(v.set(0, 0, 0), q, s.set(k / sqrt(sq), k * sq, k / sqrt(sq)));
    q.setFromEuler(e.set(r.lean || 0, w, 0, 'YXZ')); root.premultiply(outer.compose(v.set(r.x + Math.sin(r.yaw) * dash, own ? own[1] : r.y || 0, r.z + Math.cos(r.yaw) * dash), q, s.set(thin, thin, long))); s.set(1, 1, 1);
    tone.set(tint); if (r.flash) tone.setRGB(1 + r.flash, 1 + r.flash, 1 + r.flash);
    for (let i = 0; i < keys.length; i++) stage.move(first + i, this.hang(keys[i], pose[keys[i]]), tone);
    stage.move(first + keys.length, root); const big = k * max(sq, 1 / sqrt(sq)) * max(long, thin);
    v.set(0, MIDDLE, 0).applyMatrix4(root).toArray(this.balls, this.n * 4); this.balls[this.n++ * 4 + 3] = this.reach * big;
    if (this.hat && !r.bare) this.wear(this.hang('hat', pose.head), tone, this.hatReach * big);
  }
  // Where a part ends up when it turns about its joint. A fourth number is how much larger it is than life.
  hang(k, a = ZERO) { const o = PIVOT[k]; part.compose(v.set(o[0], o[1], o[2]), q.setFromEuler(e.set(a[0], a[1], a[2], 'YXZ')), one.setScalar(a[3] || 1)); return tmp.multiplyMatrices(root, part); }
  wear(m, tint, r) { const i = this.hats++, b = this.hatBalls; this.stage.move(this.hatFirst + i, m, tint); v.setFromMatrixPosition(m).toArray(b, i * 4); b[i * 4 + 3] = r; }
  // A helmet that has come off, turning about its own middle.
  helmet(x, y, z, rx, ry, rz, k) {
    if (!this.hat || this.hats >= this.hatCap) return;
    root.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(k, k, k)); s.set(1, 1, 1);
    this.wear(tmp.multiplyMatrices(root, part.makeTranslation(0, -0.42, 0)), tone.set(0xffffff), this.hatReach * k);
  }
  end() { this.actor?.end(); }
  // For the stage, once for every picture. Whoever is out of the picture is not drawn, but his shadow can still reach into it.
  draw({ lines, shadows, ink }) {
    const { stage, fill, balls: b, hatBalls: h } = this;
    for (let i = 0; i < this.n; i++) {
      const joint = this.first + i * this.step, o = i * 4; shadows.moving.put(this.shadow, joint); if (!stage.sees(b[o], b[o + 1], b[o + 2], b[o + 3])) continue;
      fill.put(this.body, joint); if (ink && i < this.cut) lines.put(this.line, joint);
    }
    for (let i = 0; i < this.hats; i++) { const joint = this.hatFirst + i, o = i * 4; if (!stage.sees(h[o], h[o + 1], h[o + 2], h[o + 3])) continue; fill.put(this.hat, joint); if (ink && i < this.hatCut) lines.put(this.hatLine, joint); }
  }
}

// Standard poses. t is a running clock, offset per character. Every call writes into the same few numbers, so drawing
// a whole street of cats makes no garbage; use the result before asking for another.
//
// `whole` is the body as a whole: [pitch, height, how far forward, 1 to use it]. ASKED is what was last asked for, for a model that has clips of its own.
const P = Object.fromEntries([...Object.keys(PIVOT), 'whole'].map(k => [k, [0, 0, 0, 0]])), S = Math.sin, clamp01 = v => Math.min(1, Math.max(0, v)), ease = v => v * v * (3 - 2 * v);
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
