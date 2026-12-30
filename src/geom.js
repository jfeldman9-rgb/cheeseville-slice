// Small geometry helpers: merge painted primitives into single shapes.
import * as T from 'three';

// Colours the whole town shares. Each is what a thing looks like in Deep Night; paint.js turns it to the other hours.
export const GOLD = 0xf8a220, BRASS = 0xd08a24, STONE = 0x8d69ad, STONE2 = 0xa07cbd, DARK = 0x3f2b5c, TIMBER = 0x43254a, ROOF = 0xf8a220, ROOF2 = 0xd9780f, GAP = 0x24162f;

const M = new T.Matrix4(), N = new T.Matrix3(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3(), C = new T.Color();

export const G = {
  box: new T.BoxGeometry(1, 1, 1),
  ball: new T.SphereGeometry(1, 11, 7),
  small: new T.SphereGeometry(1, 6, 5),
  cyl: new T.CylinderGeometry(1, 1, 1, 14),
  rod: new T.CylinderGeometry(1, 1, 1, 7),
  cone: new T.ConeGeometry(1, 1, 8),
  spike: new T.ConeGeometry(1, 1, 5),
  drum: new T.CylinderGeometry(0.8, 1, 1, 10),
  ring: new T.TorusGeometry(1, 0.16, 4, 14),
  disc: new T.CylinderGeometry(1, 1, 1, 72),
  wedge3: new T.CylinderGeometry(0.55, 1, 1, 6),
  wedge: new T.CylinderGeometry(1, 1, 1, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2),
};

// What things are made of: [glow, metal, smoothness], each from 0 to 1. Every corner of every shape carries these three and how open it is to the sky,
// as four bytes called `look`. A material that wants them declares `attribute vec4 look;`.
// gilt is gold paint. Real metal shows what is round it, which is a night sky, and that turned the plate under the Great Wheel brown.
export const STUFF = {
  plain: [0, 0, 0], plaster: [0, 0, 0], leaf: [0, 0, 0], fur: [0, 0, 0], stone: [0, 0, 0.3], timber: [0, 0, 0.22], cheese: [0, 0, 0.42], satin: [0, 0, 0.44], glass: [0, 0, 0.9], eye: [0, 0, 0.92],
  brass: [0, 1, 0.72], polished: [0, 1, 0.74], worn: [0, 1, 0.5], gold: [0, 1, 0.76], gilt: [0, 0, 0.42], steel: [0, 0.95, 0.62], iron: [0, 0.7, 0.55], gem: [0.15, 0, 0.9], wax: [0.15, 0, 0.9],
};
const byte = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
// Gives a shape made elsewhere its `look`, all of one stuff. Do this for anything drawn with a material that reads it: a missing attribute is not reliably zero.
export function withLook(geo, stuff = 'plain', open = 1) {
  const n = geo.attributes.position.count, l = [...STUFF[stuff], open].map(byte), a = new Uint8Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = l[i % 4];
  geo.setAttribute('look', new T.BufferAttribute(a, 4, true)); return geo;
}

// Builds one shape out of many. Corners are kept once and shared through an index, which is how batch.js takes them.
//   of(name)  what the shapes added next are made of, from STUFF. It stays until it is changed.
//   fine      shapes added while it is set (eyes, gems, inner ears) are drawn, but left out of outlines and shadows.
//   lit       shapes added while it is set are lamplit from inside, like windows: their colour is stored 1 higher, and the town's paint knows why.
//   open      how much sky the shapes added next can see, from 0 to 1.
const heap = () => ({ pos: [], nor: [], col: [], look: [], idx: [] });
export class Builder {
  constructor() { this.main = heap(); this.extra = heap(); this.fine = this.lit = false; this.open = 1; this.of('plain'); }
  of(name) { this.stuff = STUFF[name]; if (!this.stuff) throw Error(`no such stuff: ${name}`); return this; }
  add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz)); N.getNormalMatrix(M); C.set(color);
    const p = geo.attributes.position, n = geo.attributes.normal, ix = geo.index, to = this.fine ? this.extra : this.main, first = to.pos.length / 3, up = this.lit ? 1 : 0, f = Math.fround;
    const [glow, metal, smooth] = this.stuff, look = [byte(this.lit ? 1 : glow), byte(metal), byte(smooth), byte(this.open)];
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(M); to.pos.push(f(V.x), f(V.y), f(V.z)); V.fromBufferAttribute(n, i).applyNormalMatrix(N); to.nor.push(f(V.x), f(V.y), f(V.z));
      to.col.push(C.r + up, C.g + up, C.b + up); to.look.push(...look);
    }
    for (let i = 0, l = (ix || p).count; i < l; i++) to.idx.push(first + (ix ? ix.getX(i) : i));
    return this;
  }
  // Adds a shape that is painted already, such as a part of a character.
  join(geo, x = 0, y = 0, z = 0) {
    const { position: p, normal: n, color: c, look: l } = geo.attributes, ix = geo.index, to = this.fine ? this.extra : this.main, first = to.pos.length / 3, by = [x, y, z];
    for (let i = 0; i < p.count; i++) {
      for (let a = 0; a < 3; a++) { to.pos.push(Math.fround(p.getComponent(i, a) + by[a])); to.nor.push(n.getComponent(i, a)); to.col.push(c ? c.getComponent(i, a) : 1); }
      for (let a = 0; a < 4; a++) to.look.push(l ? l.array[i * 4 + a] : a < 3 ? 0 : 255);
    }
    for (let i = 0, k = (ix || p).count; i < k; i++) to.idx.push(first + (ix ? ix.getX(i) : i));
    return this;
  }
  get empty() { return !this.main.pos.length && !this.extra.pos.length; }
  // The whole shape as plain triangles, the fine detail last. Every corner is written out, so the first n triangles can be drawn on their own.
  build() {
    const { main, extra } = this, all = main.idx.length + extra.idx.length, g = new T.BufferGeometry(), look = new Uint8Array(all * 4);
    const out = (k, w, to) => { let i = 0; for (const from of [main, extra]) for (const c of from.idx) for (let a = 0; a < w; a++) to[i++] = from[k][c * w + a]; return to; };
    const p = out('pos', 3, new Float32Array(all * 3)), n = out('nor', 3, new Float32Array(all * 3));
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(n, 3));
    g.setAttribute('color', new T.BufferAttribute(out('col', 3, new Float32Array(all * 3)), 3)); g.setAttribute('look', new T.BufferAttribute(out('look', 4, look), 4, true));
    g.userData.shell = main.idx.length;
    // Averaged normals keep the inverted-hull outline closed on hard edges.
    const sum = new Map(), hull = new Float32Array(p.length), at = [];
    for (let i = 0; i < p.length; i += 3) {
      const k = `${Math.round(p[i] * 500)},${Math.round(p[i + 1] * 500)},${Math.round(p[i + 2] * 500)}`; let s = sum.get(k); if (!s) sum.set(k, s = [0, 0, 0]);
      s[0] += n[i]; s[1] += n[i + 1]; s[2] += n[i + 2]; at.push(s);
    }
    at.forEach((s, i) => { const l = Math.hypot(...s) || 1; for (let a = 0; a < 3; a++) hull[i * 3 + a] = s[a] / l; });
    g.setAttribute('hull', new T.BufferAttribute(hull, 3));
    return g;
  }
}

export const glow = (o = {}) => new T.MeshBasicMaterial({ vertexColors: true, ...o });
export function outline(color = 0x1b1028, width = 0.03) {
  const m = new T.MeshBasicMaterial({ color, side: T.BackSide });
  m.onBeforeCompile = s => {
    s.vertexShader = 'attribute vec3 hull;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + hull * ${width.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => 'hull' + width;
  return m;
}
