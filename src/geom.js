// Small geometry helpers: merge painted primitives into single meshes.
import * as T from 'three';

const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3(), C = new T.Color();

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

// Shapes added while `fine` is set (eyes, gems, inner ears) are drawn, but left out of outlines and shadows.
// Shapes added while `lit` is set are lamplit from inside, like windows: their colour is stored 1 higher, and paint.js knows why.
export class Builder {
  constructor() { this.main = { pos: [], nor: [], col: [] }; this.extra = { pos: [], nor: [], col: [] }; this.fine = this.lit = false; }
  add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(M);
    C.set(color);
    const p = g.attributes.position.array, n = g.attributes.normal.array, to = this.fine ? this.extra : this.main, up = this.lit ? 1 : 0;
    for (let i = 0; i < p.length; i += 3) {
      to.pos.push(p[i], p[i + 1], p[i + 2]); to.nor.push(n[i], n[i + 1], n[i + 2]); to.col.push(C.r + up, C.g + up, C.b + up);
    }
    g.dispose();
    return this;
  }
  get empty() { return !this.main.pos.length && !this.extra.pos.length; }
  build() {
    const g = new T.BufferGeometry(), all = k => this.main[k].concat(this.extra[k]), p = all('pos'), n = all('nor');
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(all('col'), 3));
    g.userData.shell = this.main.pos.length / 3;
    // Averaged normals keep the inverted-hull outline closed on hard edges.
    const sum = new Map(), out = new Float32Array(p.length);
    const key = i => `${Math.round(p[i] * 500)},${Math.round(p[i + 1] * 500)},${Math.round(p[i + 2] * 500)}`;
    for (let i = 0; i < p.length; i += 3) {
      const k = key(i), s = sum.get(k) || [0, 0, 0];
      s[0] += n[i]; s[1] += n[i + 1]; s[2] += n[i + 2]; sum.set(k, s);
    }
    for (let i = 0; i < p.length; i += 3) {
      const s = sum.get(key(i)), l = Math.hypot(...s) || 1;
      out[i] = s[0] / l; out[i + 1] = s[1] / l; out[i + 2] = s[2] / l;
    }
    g.setAttribute('hull', new T.BufferAttribute(out, 3));
    return g;
  }
}

// The same shape without its fine detail. Shares the original's buffers, so it costs no memory.
export function shellOf(geo) {
  const n = geo.userData.shell; if (!n || n === geo.attributes.position.count) return geo;
  const g = new T.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  g.setDrawRange(0, n); return g;
}

// Let a mesh cast its shadow without its fine detail.
export function plainShadow(m) {
  const g = m.geometry, n = g.userData.shell; if (n === g.attributes.position.count) return m;
  m.onBeforeShadow = () => g.setDrawRange(0, n); m.onAfterShadow = () => g.setDrawRange(0, Infinity); return m;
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
