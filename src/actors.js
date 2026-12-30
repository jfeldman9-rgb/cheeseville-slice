// Draws and poses the characters built in characters.js. Each part is instanced,
// so 28 cats cost the same draw calls as one.
import * as T from 'three';
import { outline, shellOf } from './geom.js';
import { figure } from './paint.js';
import { FACTORIES, PIVOT, createCharacter } from './characters.js';

const root = new T.Matrix4(), outer = new T.Matrix4(), part = new T.Matrix4(), tmp = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3(1, 1, 1), one = new T.Vector3(1, 1, 1), big = new T.Vector3(), tone = new T.Color();
const ZERO = [0, 0, 0];
export const LOOSE = { grunt: 24, zoomie: 8, chonk: 3 };       // helmets that can lie about in the street

// One plain shape per character casts its shadow, so a troupe costs one shadow draw call instead of one per part.
function casterOf(parts) {
  const pos = [];
  for (const k of ['body', 'head', 'cape']) {
    if (!parts[k]) continue;
    const g = parts[k].index ? parts[k].toNonIndexed() : parts[k], a = g.attributes.position.array, n = (g.userData.shell || g.attributes.position.count) * 3, o = PIVOT[k];
    for (let i = 0; i < n; i += 3) pos.push(a[i] + o[0], a[i + 1] + o[1], a[i + 2] + o[2]);
  }
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3));
}

// Left and right limbs with the same shape go in one batch, two per character.
function same(a, b) {
  if (!a || !b) return false; const p = a.attributes.position.array, q = b.attributes.position.array;
  return p.length === q.length && p.every((v, i) => Math.abs(v - q[i]) < 1e-5);
}

export class Troupe {
  constructor(scene, name) {
    const spec = FACTORIES[name];
    this.n = 0; this.cut = false; this.parts = []; this.cap = spec.cap;
    const fill = figure(name), line = outline(spec.rim, { bella: 0.034, indy: 0.026 }[name] || 0.022);
    const parts = createCharacter(name), cast = this.cast = new T.InstancedMesh(casterOf(parts), new T.MeshBasicMaterial({ shadowSide: T.BackSide }), spec.cap);
    cast.castShadow = true; cast.frustumCulled = false; cast.count = 0; scene.add(cast);          // only ever drawn into the shadow map
    cast.onBeforeShadow = () => { cast.count = this.n; }; cast.onAfterShadow = () => { cast.count = 0; };
    for (const [k, geo] of Object.entries(parts)) {
      const other = k.endsWith('L') ? k.slice(0, -1) + 'R' : null, pair = other && same(geo, parts[other]);
      if (k.endsWith('R') && same(geo, parts[k.slice(0, -1) + 'L'])) continue;         // drawn with its twin
      const cap = pair ? spec.cap * 2 : spec.cap + (k === 'hat' ? LOOSE[name] || 0 : 0), mesh = new T.InstancedMesh(geo, fill, cap);
      mesh.frustumCulled = false; mesh.setColorAt(0, tone.set(0xffffff)); scene.add(mesh);
      const p = { k, keys: pair ? [k, other] : [k], cap, mesh, hull: null, n: 0, near: 0 }; this.parts.push(p); if (k === 'hat') this.hat = p;
      if (k.startsWith('leg') || k === 'tail' && LOOSE[name]) continue;
      // Outlines use the plain shape, without eyes and trim, and only near cats get one.
      const hull = p.hull = new T.InstancedMesh(shellOf(geo), line, cap);
      hull.frustumCulled = false; hull.instanceMatrix = mesh.instanceMatrix; scene.add(hull);
    }
  }
  begin() { this.n = 0; this.cut = false; for (const p of this.parts) p.n = p.near = 0; }
  // Everyone pushed after this is far away and goes without an outline.
  split() { this.cut = true; for (const p of this.parts) p.near = p.n; }
  // r: x y z yaw scale, optional pitch/roll/sq (squash)/bare (no helmet). pose: part -> [rx, ry, rz]
  // way, lean, long: which way a blow or a flight goes, how far he tips along it, and how much he stretches along it.
  // flash: 0 to 1, turns him white.
  push(r, pose, tint = 0xffffff) {
    if (this.n >= this.cap) return;
    const sq = r.sq || 1, k = r.scale || 1, long = r.long || 1, thin = 1 / Math.sqrt(long), w = r.way || 0;
    q.setFromEuler(e.set(r.pitch || 0, r.yaw - w, r.roll || 0, 'YXZ')); root.compose(v.set(0, 0, 0), q, s.set(k / Math.sqrt(sq), k * sq, k / Math.sqrt(sq)));
    q.setFromEuler(e.set(r.lean || 0, w, 0, 'YXZ')); root.premultiply(outer.compose(v.set(r.x, r.y || 0, r.z), q, s.set(thin, thin, long))); s.set(1, 1, 1);
    tone.set(tint); if (r.flash) tone.setRGB(1 + r.flash, 1 + r.flash, 1 + r.flash); this.cast.setMatrixAt(this.n, root);
    for (const p of this.parts) {
      if (r.bare && p === this.hat) continue;
      for (const k of p.keys) {
        const a = pose[p === this.hat ? 'head' : k] || ZERO, o = PIVOT[k];
        part.compose(v.set(o[0], o[1], o[2]), q.setFromEuler(e.set(a[0], a[1], a[2], 'YXZ')), one);
        p.mesh.setMatrixAt(p.n, tmp.multiplyMatrices(root, part));
        p.mesh.setColorAt(p.n++, tone);
      }
    }
    this.n++;
  }
  // A helmet that has come off, turning about its own middle.
  helmet(x, y, z, rx, ry, rz, k) {
    const p = this.hat; if (!p || p.n >= p.cap) return;
    root.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(k, k, k));
    p.mesh.setMatrixAt(p.n, tmp.multiplyMatrices(root, part.makeTranslation(0, -0.42, 0))); p.mesh.setColorAt(p.n++, tone.set(0xffffff));
  }
  end() {
    this.cast.visible = this.n > 0; this.cast.instanceMatrix.needsUpdate = true;
    for (const p of this.parts) {
      const { mesh, hull, n } = p; if (!this.cut) p.near = n;
      mesh.count = n; mesh.visible = n > 0; if (!n) { if (hull) hull.visible = false; continue; }
      mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
      if (hull) { hull.count = p.near; hull.visible = true; }
    }
  }
}

// Standard poses. t is a running clock, offset per character. Every call writes into the same few numbers, so drawing
// a whole street of cats makes no garbage; use the result before asking for another.
const P = Object.fromEntries(Object.keys(PIVOT).map(k => [k, [0, 0, 0]])), S = Math.sin;
const set = (k, x = 0, y = 0, z = 0, k4 = 0) => { const a = P[k]; a[0] = x; a[1] = y; a[2] = z; a[3] = k4; };
export function poseOf(kind, t, x = 0) {
  for (const k in P) { const a = P[k]; a[0] = a[1] = a[2] = 0; a[3] = 0; }
  const a = S(t * 14) * 0.9;
  switch (kind) {
    case 'run': set('legL', a); set('legR', -a); set('armL', -a * 0.8, 0, 0.2); set('armR', a * 0.8, 0, -0.2); set('tail', 0, S(t * 9) * 0.4); set('cape', 0.5 + S(t * 14) * 0.12, 0, S(t * 7) * 0.08); set('head', S(t * 14) * 0.05, 0, S(t * 7) * 0.05); break;
    // On the beat: t counts beats. Two steps to each, and a nod on every one. x is 1 for whoever is too heavy to hurry.
    case 'march': { const f = t - Math.floor(t), l = S(t * Math.PI * (x ? 1 : 2)) * (x ? 0.6 : 0.8), hit = Math.exp(-f * 6); set('legL', l); set('legR', -l); set('armL', -l * 0.7, 0, 0.18); set('armR', l * 0.7, 0, -0.18); set('head', 0.3 * hit, 0, S(t * Math.PI) * 0.07); set('tail', 0, S(t * Math.PI) * 0.6); set('cape', 0.2 + 0.18 * hit, 0, S(t * Math.PI) * 0.1); break; }
    case 'swing': { const w = Math.min(1, x * 1.6); set('armL', -1.9 + w * 2.3, 0, 0.5); set('armR', -1.9 + w * 2.3, 0, -0.5); set('cape', 0.5 + 0.7 * S(w * 3), 0, S(w * 3.1) * 0.5); set('head', -0.25 + 0.4 * w); set('tail', 0, 0.5); set('legL', -0.5); set('legR', 0.6); break; }
    // Bella's combo: right paw, left paw, then the crown. x runs from 0 to 1 through the hit. The paw swells as it flies, and so does the crown.
    case 'swipeR': case 'swipeL': {
      const m = kind === 'swipeR' ? 1 : -1, go = 1 - (1 - Math.min(1, x / 0.6)) ** 3, [hit, rest] = m > 0 ? ['armR', 'armL'] : ['armL', 'armR'];
      set(hit, -1.5, m * (-1.4 + go * 2.6), 0, 1.25 + 1.25 * S(Math.PI * Math.min(1, x * 1.15))); set(rest, 0.7, 0, m * 0.5); set('head', 0, m * (go - 0.5) * 0.7); set('cape', 0.7, m * (0.5 - go) * 1.2); set('tail', 0, m * (0.5 - go) * 1.6); break;
    }
    case 'butt': { const go = Math.min(1, Math.max(0, (x - 0.38) / 0.16)); set('head', -0.55 + go * 1.05, 0, 0, 1 + go * (1 - x) * 0.75); set('armL', 0.5 + go * 0.8, 0, 0.6); set('armR', 0.5 + go * 0.8, 0, -0.6); set('legL', go * 0.7); set('legR', -go * 0.5); set('cape', 0.2 + go * 1.1); set('tail', -go * 0.5); break; }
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
    default: set('head', S(t * 2) * 0.04, S(t * 0.9) * 0.18); set('tail', 0, S(t * 3) * 0.35); set('cape', 0.05 + S(t * 2) * 0.04); set('armL', S(t * 2) * 0.06, 0, 0.1); set('armR', -S(t * 2) * 0.06, 0, -0.1);
  }
  return P;
}
