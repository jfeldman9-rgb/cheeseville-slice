// Draws and poses the characters built in characters.js. Each part is instanced,
// so 28 cats cost the same draw calls as one.
import * as T from 'three';
import { toon, outline, shellOf } from './geom.js';
import { FACTORIES, PIVOT, createCharacter } from './characters.js';

const root = new T.Matrix4(), part = new T.Matrix4(), tmp = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3(1, 1, 1), one = new T.Vector3(1, 1, 1), big = new T.Vector3(), tone = new T.Color();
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
    const fill = toon(), line = outline(spec.rim, name === 'bella' || name === 'indy' ? 0.02 : 0.022);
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
  // r: x y z yaw scale, optional pitch/roll/sq (squash)/bare (no helmet). pose: part -> [rx, ry, rz], with an optional fourth number for its size
  push(r, pose, tint = 0xffffff) {
    if (this.n >= this.cap) return;
    const sq = r.sq || 1, k = r.scale || 1;
    root.compose(v.set(r.x, r.y || 0, r.z), q.setFromEuler(e.set(r.pitch || 0, r.yaw, r.roll || 0, 'YXZ')), s.set(k / Math.sqrt(sq), k * sq, k / Math.sqrt(sq)));
    tone.set(tint); this.cast.setMatrixAt(this.n, root);
    for (const p of this.parts) {
      if (r.bare && p === this.hat) continue;
      for (const k of p.keys) {
        const a = pose[p === this.hat ? 'head' : k] || ZERO, o = PIVOT[k];
        part.compose(v.set(o[0], o[1], o[2]), q.setFromEuler(e.set(a[0], a[1], a[2], 'YXZ')), a[3] ? big.setScalar(a[3]) : one);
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

// Standard poses. t is a running clock, offset per character.
export function pose(kind, t, x = 0) {
  const s = Math.sin, a = s(t * 14) * 0.9;
  switch (kind) {
    case 'run': return { legL: [a], legR: [-a], armL: [-a * 0.8, 0, 0.2], armR: [a * 0.8, 0, -0.2], tail: [0, s(t * 9) * 0.4, 0], cape: [0.45 + s(t * 14) * 0.12, 0, 0], head: [s(t * 14) * 0.05, 0, s(t * 7) * 0.05] };
    // Bella's combo: right paw, left paw, then the crown. x runs from 0 to 1 through the hit. The paw swells as it flies, and so does the crown.
    case 'swipeR': case 'swipeL': {
      const m = kind === 'swipeR' ? 1 : -1, go = 1 - (1 - Math.min(1, x / 0.6)) ** 3, [hit, rest] = m > 0 ? ['armR', 'armL'] : ['armL', 'armR'];
      return { [hit]: [-1.5, m * (-1.4 + go * 2.6), 0, 1.25 + 1.25 * s(Math.PI * Math.min(1, x * 1.15))], [rest]: [0.7, 0, m * 0.5], head: [0, m * (go - 0.5) * 0.7, 0], cape: [0.7, m * (0.5 - go) * 1.2, 0], tail: [0, m * (0.5 - go) * 1.6, 0] };
    }
    case 'butt': { const go = Math.min(1, Math.max(0, (x - 0.38) / 0.16)); return { head: [-0.55 + go * 1.05, 0, 0, 1 + go * (1 - x) * 0.75], armL: [0.5 + go * 0.8, 0, 0.6], armR: [0.5 + go * 0.8, 0, -0.6], legL: [go * 0.7], legR: [-go * 0.5], cape: [0.2 + go * 1.1, 0, 0], tail: [-go * 0.5, 0, 0] }; }
    // Trotting on top of the wheel with her arms out for balance.
    case 'ride': return { legL: [s(t * 24) * 1.1], legR: [-s(t * 24) * 1.1], armL: [-0.2, 0, 1.75 + s(t * 15) * 0.3], armR: [-0.2, 0, -1.75 + s(t * 15) * 0.3], head: [-0.1, 0, s(t * 15) * 0.08], cape: [0.95 + s(t * 20) * 0.12, 0, 0], tail: [0, s(t * 20) * 0.6, 0] };
    case 'slash': return { armR: [-2.2 + x * 2.6, 0, -0.3], armL: [0.4, 0, 0.3], cape: [0.7, 0, 0] };
    case 'bark': return { head: [-0.35, 0, 0], armL: [0.6, 0, 0.6], armR: [0.6, 0, -0.6], cape: [0.8, 0, 0] };
    case 'reach': return { armL: [-1.5, 0, 0.1], armR: [-1.5, 0, -0.1], legL: [a * 0.8], legR: [-a * 0.8], tail: [0, s(t * 8) * 0.3, 0], cape: [0.2, 0, 0] };
    case 'up': return { armL: [-2.8, 0, 0.3], armR: [-2.8, 0, -0.3], head: [-0.2, 0, 0], cape: [0.3, 0, 0], tail: [0, s(t * 12) * 0.5, 0] };
    case 'wiggle': return { legL: [s(t * 18) * 0.35], legR: [-s(t * 18) * 0.35], armL: [-0.9, 0, 0.1], armR: [-0.9, 0, -0.1], head: [-0.4, 0, 0], tail: [0.4, s(t * 18) * 0.7, 0], cape: [0.3, 0, s(t * 18) * 0.15] };
    case 'dizzy': return { head: [s(t * 5) * 0.2, 0, Math.cos(t * 5) * 0.3], armL: [0, 0, 0.7], armR: [0, 0, -0.7], tail: [0, 0, s(t * 5) * 0.4] };
    case 'flail': return { armL: [-2 + s(t * 22) * 0.8, 0, 0.5], armR: [-2 - s(t * 22) * 0.8, 0, -0.5], legL: [s(t * 20)], legR: [-s(t * 20)], cape: [1, 0, 0], tail: [0, s(t * 20) * 0.6, 0] };
    default: return { head: [s(t * 2) * 0.04, s(t * 0.9) * 0.18, 0], tail: [0, s(t * 3) * 0.35, 0], cape: [0.05 + s(t * 2) * 0.04, 0, 0], armL: [s(t * 2) * 0.06, 0, 0.1], armR: [-s(t * 2) * 0.06, 0, -0.1] };
  }
}
// Rotations may be given short, so fill in the missing axes once here.
const raw = pose;
export const poseOf = (k, t, x) => { const p = raw(k, t, x); for (const n in p) { const r = p[n]; while (r.length < 3) r.push(0); } return p; };
