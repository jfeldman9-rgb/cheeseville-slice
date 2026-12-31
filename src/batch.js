// Few draw calls for many things. Nothing in here makes new objects from one frame to the next.
//   Stage   one per scene. It knows where everything that moves is, and keeps that in one small texture for every shader below.
//   Medley  any mix of moving shapes, any number of each, in one draw call: one per material, one for every outline, one for each layer of shadows.
//   Fixed   everything that never moves and shares a material, as one mesh.
//
// To the material, a shape in a Medley looks just like a copy in a three.js InstancedMesh: `instanceMatrix` puts it in place and `instanceColor` tints it.
// So any material that can draw an InstancedMesh works here as it is, a MeshStandardMaterial too. `position`, `normal`, `color` and `look` are there as usual.
// A material that was not made by a Medley (scene.overrideMaterial, say) finds only triangles with no size, and draws nothing.
import * as T from 'three';
import { ORDERS } from '../assets/bake/mesh-orders.js';

// Meshes on these layers are drawn into shadow maps and nowhere else: a light's shadow camera must see the layer, the player's camera does not.
//   STILL_SHADE   the town and its traps, which a light could draw once and keep for a while
//   MOVING_SHADE  everyone and everything that moves
export const STILL_SHADE = 1, MOVING_SHADE = 2;

export const PIECE = 48;             // triangles in one piece of a shape
const CORNERS = PIECE * 3, WIDE = 1024, JOINT = 4;      // a joint is four texels: three rows of its matrix, then its tint and whether shadows fall on it
const WHITE = new T.Color(1, 1, 1), ball = new T.Sphere(), at = new T.Vector3(), tone = new T.Color();

// Both textures are WIDE texels across.
const texture = data => { const t = new T.DataTexture(data, WIDE, data.length / 4 / WIDE, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; };
const rows = texels => Math.ceil(texels / WIDE) * WIDE * 4, trimmed = (data, texels) => data.length === rows(texels) ? data : data.slice(0, rows(texels));
const grown = (data, texels) => { if (rows(texels) <= data.length) return data; const d = new Float32Array(Math.max(rows(texels), rows(data.length * 1.5 / 4))); d.set(data); return d; };

// Full pieces arrive expanded so the ears, capes and tails can be assigned to
// their final joints. At upload, store each distinct corner once in first-use
// order. The front of the same texture holds four indices per texel.
const FULL = 1 + CORNERS * 3;
function indexedSkin(data, pieces) {
  const count = pieces * CORNERS, bits = new Uint32Array(data.buffer);
  const slots = new Uint32Array(2 ** Math.ceil(Math.log2(count * 2))), mask = slots.length - 1;
  const offsets = new Uint32Array(count), indices = new Float32Array(count);
  let unique = 0, at = 0;
  for (let p = 0; p < pieces; p++) for (let c = 0; c < CORNERS; c++) {
    const src = (p * FULL + 1) * 4 + c * 12;
    let hash = 0;
    for (let k = 0; k < 12; k++) hash = Math.imul(hash ^ bits[src + k], 16777619);
    let slot = (hash ^ hash >>> 16) & mask;
    // Check all twelve words, including the joint and both pairs of look bytes.
    while (slots[slot]) {
      const old = offsets[slots[slot] - 1];
      let k = 0;
      while (k < 12 && bits[old + k] === bits[src + k]) k++;
      if (k === 12) break;
      slot = (slot + 1) & mask;
    }
    if (!slots[slot]) { offsets[unique++] = src; slots[slot] = unique; }
    indices[at++] = count / 4 + (slots[slot] - 1) * 3;
  }
  const out = new Float32Array(rows(count / 4 + unique * 3));
  out.set(indices);
  for (let i = 0; i < unique; i++) {
    for (let k = 0; k < 12; k++) out[count + i * 12 + k] = data[offsets[i] + k];
  }
  return out;
}

// ---------- shader ----------
// `piece` holds the offset in the builder's expanded layout and the first joint of the copy.
const TAKE = full => `
attribute vec2 piece; uniform highp sampler2D rig, skin;
mat4 instanceMatrix; vec3 instanceColor, bPosition, bNormal, bColor; vec4 bLook; float bShade;
vec4 skinAt(int i) { return texelFetch(skin, ivec2(i & ${WIDE - 1}, i / ${WIDE}), 0); }
void takePiece() {
  int i = int(piece.x), v = int(position.x);
  int c = ${full ? `int(skinAt(i / ${FULL} * ${CORNERS / 4} + (v >> 2))[v & 3])` : 'i + 1 + v'};
  vec4 p = skinAt(c); bPosition = p.xyz;
  int j = (int(piece.y) + int(p.w)) * ${JOINT}; ivec2 to = ivec2(j & ${WIDE - 1}, j / ${WIDE});
  vec4 x = texelFetch(rig, to, 0), y = texelFetch(rig, to + ivec2(1, 0), 0), z = texelFetch(rig, to + ivec2(2, 0), 0);
  instanceMatrix = mat4(x.x, y.x, z.x, 0., x.y, y.y, z.y, 0., x.z, y.z, z.z, 0., x.w, y.w, z.w, 1.);
  ${full ? `vec4 t = texelFetch(rig, to + ivec2(3, 0), 0), n = skinAt(c + 1), k = skinAt(c + 2); instanceColor = t.rgb; bShade = t.a;
  bNormal = n.xyz; bColor = k.rgb; bLook = vec4(mod(n.w, 256.), floor(n.w / 256.), mod(k.w, 256.), floor(k.w / 256.)) / 255.;` : 'instanceColor = skinAt(i).rgb;'}
}
#define USE_INSTANCING
#define USE_INSTANCING_COLOR
#define position bPosition
${full ? '#define normal bNormal\n#define color bColor\n#define look bLook' : ''}
`;
// Something that takes no shadow looks itself up outside the shadow map, where three.js finds full light.
const UNSHADED = `#include <shadowmap_vertex>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    if (bShade < .5) for (int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i++) vDirectionalShadowCoord[i] = vec4(-1., -1., -1., 1.);
  #endif`;
// Teaches a material to draw a Medley. What the material already does to its shader stays, and so does the name it gives that shader: it is asked for
// each time, so a paint can change its shader later (for another quality, say) in the usual way, with a new name and `needsUpdate`.
function taught(mat, uniforms, full) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey, was = Object.create(mat, { onBeforeCompile: { value: before } });
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r); Object.assign(s.uniforms, uniforms);
    let v = s.vertexShader.replace(/(attribute|in)\s+vec4\s+look\s*;/, '').replace(/void\s+main\s*\(\s*\)\s*\{/, 'void main() {\n  takePiece();'); if (full) v = v.replace('#include <shadowmap_vertex>', UNSHADED);
    s.vertexShader = TAKE(full) + v; if (!full) s.fragmentShader = '#define USE_COLOR\n' + s.fragmentShader;
  };
  mat.customProgramCacheKey = () => `medley ${full} ${key.call(was)}`; return mat;
}

// ---------- moving things ----------
const still = (scene, name, m) => { m.name = name; m.matrixAutoUpdate = false; scene.add(m); return m; };
export class Medley {
  // full: false for outlines and shadows, which need only the place of each corner.
  constructor(stage, name, mat, { full = true, receive = false, shade = 0 } = {}) {
    this.full = full; this.step = full ? FULL : 1 + CORNERS; this.data = new Float32Array(0); this.skin = { value: null }; this.used = this.sent = this.n = 0; this.name = name;
    taught(mat, { rig: stage.rig, skin: this.skin }, full);
    const m = this.mesh = still(stage.scene, name, new T.Mesh(new T.InstancedBufferGeometry(), mat)); m.frustumCulled = m.visible = false; m.receiveShadow = receive;
    if (shade) { m.castShadow = true; m.customDepthMaterial = mat; m.layers.set(shade); }
    this.room(256); stage.medleys.push(this);
  }
  // Space for n pieces in one frame. three.js remembers how many a geometry can hold, so more space means a new one.
  room(n) {
    const old = this.at, g = new T.InstancedBufferGeometry(), a = new T.InstancedBufferAttribute(this.at = new Float32Array(n * 2), 2).setUsage(T.DynamicDrawUsage); if (old) this.at.set(old);
    g.setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: CORNERS * 3 }, (_, i) => i % 3 ? 0 : i / 3), 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(CORNERS * 3), 3, true)); g.setAttribute('piece', a);
    // three.js would empty the list of what changed after each upload and need a new one every frame, so it is told to keep it.
    a.updateRanges.push(this.part = { start: 0, count: 0 }); a.clearUpdateRanges = () => {}; g.boundingSphere = new T.Sphere(); g.instanceCount = 0; this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  // Cuts a shape into pieces and returns a handle for put(). A shape is a list of parts, each a geometry with:
  //   joint  the joint it hangs from, counting from the first one of the copy (0)
  //   at     [x, y, z] to move it by
  //   shell  true to leave out its fine detail
  //   width  how far to push it out along its hull, for an outline
  //   color  one colour for all of it, for an outline
  // If the material has userData.dress, every geometry goes through that first: a way for a paint to fill in `look` from the colours.
  shape(parts) {
    const { dress } = this.mesh.material.userData; if (dress && this.full) for (const p of parts) dress(p.geo);
    const size = parts.map(({ geo, shell }) => shell && geo.userData.shell || (geo.index || geo.attributes.position).count), all = size.reduce((a, b) => a + b, 0), n = Math.ceil(all / CORNERS), first = this.used;
    this.data = grown(this.data, (first + n) * this.step); this.used += n; const d = this.data, w = this.full ? 12 : 4; let c = 0, o = 0;
    const next = () => { o = ((first + Math.floor(c / CORNERS)) * this.step + 1) * 4 + c % CORNERS * w; c++; };
    parts.forEach(({ geo, joint = 0, at: by = [0, 0, 0], width = 0, color }, k) => {
      const { position, normal, color: col, hull = normal, look } = geo.attributes, ix = geo.index; if (color !== undefined) tone.set(color);
      for (let i = 0; i < size[k]; i++) {
        const v = ix ? ix.getX(i) : i; if (color !== undefined && c % CORNERS === 0) tone.toArray(d, (first + c / CORNERS) * this.step * 4); next();
        for (let a = 0; a < 3; a++) d[o + a] = Math.fround(position.getComponent(v, a)) + (width ? hull.getComponent(v, a) * width : 0) + by[a];
        d[o + 3] = joint; if (!this.full) continue;
        for (let a = 0; a < 3; a++) { d[o + 4 + a] = normal.getComponent(v, a); d[o + 8 + a] = col ? col.getComponent(v, a) : 1; }
        const l = look ? look.array : PLAIN, m = look ? v * 4 : 0; d[o + 7] = l[m] + 256 * l[m + 1]; d[o + 11] = l[m + 2] + 256 * l[m + 3];
      }
    });
    // Fill up the last piece with the last corner over and over: triangles with no size.
    if (c) { const last = o; while (c < n * CORNERS) { next(); d.copyWithin(o, last, last + w); } }
    return { first, n, corners: all };
  }
  // Draw one copy of a shape this frame, starting from this joint.
  put(shape, joint) {
    const need = this.n + shape.n; if (need * 2 > this.at.length) this.room(need * 2); const to = this.at; let i = this.n * 2, s = shape.first * this.step;
    for (let k = 0; k < shape.n; k++, s += this.step) { to[i++] = s; to[i++] = joint; } this.n = need;
  }
  end() {
    // New shapes come while a night is being planned, not while it is played, so then the whole texture is simply sent again.
    if (this.sent < this.used) {
      this.sent = this.used; this.data = trimmed(this.data, this.used * this.step);
      this.skin.value?.dispose();
      this.skin.value = texture(this.full ? indexedSkin(this.data, this.used) : this.data);
    }
    const g = this.mesh.geometry; g.instanceCount = this.n; this.mesh.visible = this.n > 0; this.part.count = this.n * 2; g.attributes.piece.needsUpdate = true;
  }
}
const PLAIN = [0, 0, 0, 255];        // the `look` of a shape that has none: plain, rough and open to the sky

// Everyone who has something to draw joins the stage and gets a draw(stage) call for every picture. There they put() their shapes into a Medley.
// It makes ready for one picture at a time. A picture drawn from inside another (a mirror in some mesh's onBeforeRender, say) would change what the
// outer one shows, so draw such a picture first and then the main one.
const stages = new WeakMap();
export class Stage {
  static of(scene) { let s = stages.get(scene); if (!s) stages.set(scene, s = new Stage(scene)); return s; }
  constructor(scene) {
    this.scene = scene; this.data = new Float32Array(0); this.rig = { value: null }; this.joints = 0; this.moved = false; this.medleys = []; this.players = []; this.paints = {};
    this.eye = new T.Frustum(); this.lens = new T.Matrix4(); this.ink = true;                       // ink: draw outlines
    const dark = (name, shade) => new Medley(this, name, new T.MeshDepthMaterial({ shadowSide: T.BackSide }), { full: false, shade });
    this.lines = new Medley(this, 'outlines', new T.MeshBasicMaterial({ side: T.BackSide }), { full: false }); this.lines.mesh.renderOrder = 1; this.shadows = { still: dark('shadows of still things', STILL_SHADE), moving: dark('shadows of moving things', MOVING_SHADE) };
    // three.js calls this for every picture, once the camera is in its final place and before it works out what to draw.
    const before = scene.onBeforeRender; scene.onBeforeRender = (r, s, camera, to) => { before.call(scene, r, s, camera, to); this.ready(camera); };
  }
  // The Medley for one kind of paint. make() is asked for the material the first time.
  paint(name, make, o) { return this.paints[name] ||= new Medley(this, name, make(), o); }
  // Room for n joints in a row. Returns the first.
  room(n) { const first = this.joints; this.joints += n; this.data = grown(this.data, this.joints * JOINT); return first; }
  // Where a joint is, its tint, and whether shadows fall on it.
  move(joint, m, tint = WHITE, shaded = true) {
    const d = this.data, e = m.elements; let o = joint * JOINT * 4; this.moved = true;
    for (let r = 0; r < 3; r++) { d[o++] = e[r]; d[o++] = e[r + 4]; d[o++] = e[r + 8]; d[o++] = e[r + 12]; }
    d[o++] = tint.r; d[o++] = tint.g; d[o++] = tint.b; d[o] = shaded ? 1 : 0;
  }
  // Graphics memory all of this takes, in bytes.
  bytes() { return this.medleys.reduce((n, m) => n + (m.skin.value?.image.data.byteLength ?? m.data.byteLength), this.data.byteLength); }
  // Detach the old renderer's disposal handlers while its context is lost.
  // The CPU arrays survive. Otherwise a later room() or end() also tries to
  // delete the old context's buffers and textures from the restored context.
  release() {
    for (const m of this.medleys) { m.mesh.geometry.dispose(); m.skin.value?.dispose(); }
    this.rig.value?.dispose();
  }
  // Can the camera see any of this ball? For use in draw().
  sees(x, y, z, r) { ball.center.set(x, y, z); ball.radius = r; return this.eye.intersectsSphere(ball); }
  ready(camera) {
    this.eye.setFromProjectionMatrix(this.lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const m of this.medleys) m.n = 0; for (const p of this.players) p.draw(this); for (const m of this.medleys) m.end();
    if (this.rig.value?.image.data !== this.data) { this.data = trimmed(this.data, this.joints * JOINT); this.rig.value?.dispose(); this.rig.value = texture(this.data); } else if (this.moved) this.rig.value.needsUpdate = true; this.moved = false;
  }
}

// ---------- still things ----------
// A fresh group of vertices starts a new run (a bevelled block, a lathe,
// a patch of hillside). Key by relative indices, independent of its place
// in the town. tools/opt-meshes.mjs uses this same walk at bake time.
export function triangleRuns(ix, visit) {
  let first = 0, high = -1;
  for (let i = 0; i <= ix.length; i += 3) {
    if (i === ix.length || Math.min(ix[i], ix[i + 1], ix[i + 2]) > high) {
      const count = (i - first) / 3;
      if (count > 8 && count <= 512) {
        let key = 0;
        for (let j = first; j < i; j++) key = Math.imul(key, 16777619) ^ (ix[j] - ix[first]);
        visit(key >>> 0, ix.subarray(first, i));
      }
      first = i;
    }
    if (i < ix.length) high = Math.max(high, ix[i], ix[i + 1], ix[i + 2]);
  }
}

// The plan draws one unbroken list. Its inherited visibility slices split
// neighbouring triangles across many metres of house fronts. Regroup them
// by eight consecutive builder vertices, keeping meshopt order within a bin.
function groupPlan(ix, vertices) {
  const at = new Uint32Array(Math.ceil(vertices / 8)), from = ix.slice();
  const bin = i => Math.min(from[i], from[i + 1], from[i + 2]) >> 3;
  for (let i = 0; i < from.length; i += 3) at[bin(i)] += 3;
  let start = 0;
  for (let i = 0; i < at.length; i++) {
    const size = at[i];
    at[i] = start;
    start += size;
  }
  for (let i = 0; i < from.length; i += 3) {
    const b = bin(i), j = at[b];
    ix[j] = from[i]; ix[j + 1] = from[i + 1]; ix[j + 2] = from[i + 2];
    at[b] += 3;
  }
}

// Only replay meshoptimizer's permutations of whole triangles. A new shape
// needs no rebake to draw correctly, even in the event of a hash collision.
export function cacheOrder(ix, planVertices = 0, orders = ORDERS) {
  if (planVertices) return groupPlan(ix, planVertices);
  const temp = new Uint32Array(512 * 3);
  triangleRuns(ix, (key, run) => {
    const order = orders[key];
    if (!order || order.length * 3 !== run.length) return;
    temp.set(run);
    for (let i = 0; i < order.length; i++) {
      const j = order[i] * 3;
      run[3 * i] = temp[j]; run[3 * i + 1] = temp[j + 1]; run[3 * i + 2] = temp[j + 2];
    }
  });
}

// Pieces can step out while something else draws them, like a house that turns see-through, and come back. They keep their shadows all the while.
export class Fixed {
  constructor() { this.pieces = []; }
  // Takes a Builder. Returns the piece's number, for show() and piece().
  add(b, { casts = true } = {}) { return this.pieces.push({ b, casts }) - 1; }
  build(scene, name, mat, order) {
    const heaps = this.pieces.map(p => [p.b.main, p.b.extra]), all = heaps.flat(), nv = all.reduce((n, h) => n + h.pos.length / 3, 0), Index = nv > 65535 ? Uint32Array : Uint16Array, g = new T.BufferGeometry(), full = this.full = new Index(all.reduce((n, h) => n + h.idx.length, 0)), dark = [];
    const put = (k, a, w, unit) => { let i = 0; for (const h of all) { a.set(h[k], i); i += h[k].length; } return new T.BufferAttribute(a, w, unit); };
    // Positions are also read by the skyline and colour can hold shop UVs.
    // Only unit normals can be halved without disturbing either.
    const normals = new Int16Array(nv * 3); let at = 0;
    for (const h of all) for (const n of h.nor) normals[at++] = Math.round(Math.max(-1, Math.min(1, n)) * 32767);
    g.setAttribute('position', put('pos', new Float32Array(nv * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(normals, 3, true)); g.setAttribute('color', put('col', new Float32Array(nv * 3), 3)); g.setAttribute('look', put('look', new Uint8Array(nv * 4), 4, true));
    let v = 0, i = 0;
    this.ranges = heaps.map((l, k) => {
      const start = i;
      for (const h of l) {
        const from = i;
        for (const c of h.idx) full[i++] = v + c;
        if (order && i > from) order(full.subarray(from, i));
        if (this.pieces[k].casts && h === l[0]) for (let j = from; j < i; j++) dark.push(full[j]);
        v += h.pos.length / 3;
      }
      return { start, count: i - start };
    });
    g.setIndex(new T.BufferAttribute(full.slice(), 1)); const m = this.mesh = still(scene, name, new T.Mesh(g, mat)); m.receiveShadow = true;
    this.pieces.length = 0; if (!dark.length) return this;
    const s = new T.BufferGeometry().setAttribute('position', g.attributes.position); s.setIndex(new T.BufferAttribute(Index.from(dark), 1));
    const c = this.cast = still(scene, name + ': shadow', new T.Mesh(s, new T.MeshDepthMaterial({ shadowSide: T.BackSide }))); c.castShadow = true; c.layers.set(STILL_SHADE);
    return this;
  }
  show(i, on) {
    const { start, count } = this.ranges[i], ix = this.mesh.geometry.index;
    if (on) ix.array.set(this.full.subarray(start, start + count), start); else ix.array.fill(0, start, start + count);
    ix.addUpdateRange(start, count); ix.needsUpdate = true;
  }
  // The same piece as a shape of its own. It borrows the big mesh's corners, so it costs no more than its index.
  piece(i) {
    const { start, count } = this.ranges[i], a = this.mesh.geometry.attributes, g = new T.BufferGeometry(), box = new T.Box3(), ix = this.full.slice(start, start + count); for (const k in a) g.setAttribute(k, a[k]);
    for (const c of ix) box.expandByPoint(at.fromBufferAttribute(a.position, c)); const s = g.boundingSphere = box.getBoundingSphere(new T.Sphere()); s.radius = 0; for (const c of ix) s.radius = Math.max(s.radius, s.center.distanceTo(at.fromBufferAttribute(a.position, c)));
    return g.setIndex(new T.BufferAttribute(ix, 1));
  }
}
