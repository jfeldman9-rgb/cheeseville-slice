// Moon shadows in two maps, and a soft dark patch under everyone's feet.
//   town      everything that stands still. Redrawn at most twice a second, and only when the moon or a trap has moved.
//   fighters  everyone and everything that moves, sharp, only around the action. Redrawn every frame (every second one on a low step).
// Both are slim: one byte of colour nobody reads and 16-bit depth, 3 MB each at 1024 instead of three.js's 8. They are never
// switched off, because that would rebuild every shader in the middle of a fight.
import * as T from 'three';
import { LIGHT } from './light.js';

const { min, max, hypot, floor } = Math, UP = new T.Vector3(0, 1, 0);
const TOWN = 1, MOVERS = 2;         // layers that only the shadow cameras look at. batch.js calls them STILL_SHADE and MOVING_SHADE
const BLOBS = 72;
export const REACH_NEAR = 12, REACH_TOWN = 24;                                                    // metres from the middle to the edge of each map

function slim(n) {
  const t = new T.WebGLRenderTarget(n, n, { format: T.RedFormat, type: T.UnsignedByteType, generateMipmaps: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const d = t.depthTexture = new T.DepthTexture(n, n, T.UnsignedShortType); d.format = T.DepthFormat; d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; return t;
}
export class Shadows {
  constructor(renderer, scene, moon, sizes) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; this.scene = scene; this.moon = moon;
    // three.js sorts lights by when they joined the scene, and light.js counts on the town's being first.
    const near = this.near = new T.DirectionalLight(0xffffff, 0); near.castShadow = true; scene.add(near, near.target);
    for (const [light, size, reach, layer, bias, normal] of [[moon, sizes.town, REACH_TOWN, TOWN, -0.0008, 0.06], [near, sizes.figures, REACH_NEAR, MOVERS, -0.0012, 0.03]]) {
      const s = light.shadow; s.mapSize.set(size, size); s.map = slim(size); s.autoUpdate = false; s.needsUpdate = true; s.bias = bias; s.normalBias = normal; s.radius = 1.15; s.camera.layers.set(layer);
      Object.assign(s.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 }); s.camera.updateProjectionMatrix();
    }
    this.sizes = sizes; this.reach = REACH_NEAR; this.was = new T.Vector3(1e3, 0, 0); this.sign = ''; this.age = 9; this.n = 0; this.movers = []; this.at = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()];
    this.blobs(scene);
  }
  // Sort everything that casts a shadow into its map. movers: groups that move. Batches with instances always count as moving.
  adopt(root = this.scene) {
    root.traverse(o => {
      if (!o.castShadow || !o.isMesh || o.userData.caster || o.layers.mask & (1 << TOWN | 1 << MOVERS)) return; let moves = o.isInstancedMesh || o.geometry.isInstancedBufferGeometry || o.userData.moves;
      for (let p = o; p && !moves; p = p.parent) moves = this.movers.includes(p); o.userData.caster = true; o.layers.enable(moves ? MOVERS : TOWN);
    });
  }
  // look: what the camera looks at. eye: where it is. reach: metres the fighters' map covers. sign: changes whenever something still has moved.
  frame(dt, look, eye, reach, sign, count, every) {
    const m = this.moon, near = this.near, [dir, x, y, c] = this.at; dir.copy(m.position).normalize(); LIGHT.uMoonDir.value.copy(dir); this.age += dt;
    const far = this.was.distanceTo(m.position);
    if (far > 3 || this.age > 0.5 && (far > 0.2 || sign !== this.sign)) { this.adopt(); this.was.copy(m.position); this.sign = sign; this.age = 0; m.shadow.needsUpdate = true; }
    if (reach !== this.reach) { this.reach = reach; Object.assign(near.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach }); near.shadow.camera.updateProjectionMatrix(); }
    if (count % every) return;
    // Look a little past the middle of the picture, where the crowd is, and move in whole texels so that edges don't crawl.
    const fx = look.x - eye.x, fz = look.z - eye.z, l = hypot(fx, fz), k = l > 1 && reach < 20 ? 3 / l : 0, step = 2 * reach / this.sizes.figures; c.set(look.x + fx * k, 0, look.z + fz * k);
    x.crossVectors(UP, dir).normalize(); y.crossVectors(dir, x); const a = floor(c.dot(x) / step) * step, b = floor(c.dot(y) / step) * step, d = c.dot(dir); c.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(dir, d);
    near.target.position.copy(c); near.position.copy(c).addScaledVector(dir, 40); near.shadow.needsUpdate = true;
  }
  // ---------- contact shade ----------
  blobs(scene) {
    const q = new T.PlaneGeometry(2, 2), g = new T.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); this.spots = new T.InstancedBufferAttribute(new Float32Array(BLOBS * 4), 4); this.spots.setUsage(T.DynamicDrawUsage); g.setAttribute('spot', this.spots); g.instanceCount = 0;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 spot; varying vec3 vP; void main() { vP = vec3(position.xy, spot.w); gl_Position = projectionMatrix * viewMatrix * vec4(spot.x + position.x * spot.z, .1, spot.y - position.y * spot.z, 1.); }', fragmentShader: `varying vec3 vP;
      void main() { float r = 1. - min(1., dot(vP.xy, vP.xy)); gl_FragColor = vec4(.012, .008, .03, r * r * (.45 + .55 * r) * vP.z);
        #include <colorspace_fragment>
      }` });
    this.shade = new T.Mesh(g, m); this.shade.frustumCulled = false; this.shade.renderOrder = -1; scene.add(this.shade);
  }
  begin() { this.n = 0; }
  // r: how wide. y: how far off the ground; the higher, the wider and fainter. k: how dark.
  blob(x, z, r, y = 0, k = 0.78) { if (this.n >= BLOBS) return; const up = max(0, y), f = k * max(0, 1 - up / 2.4); if (f > 0.02) this.spots.setXYZW(this.n++, x, z, r * (1 + min(1, up) * 0.5), f); }
  end() { const g = this.shade.geometry; g.instanceCount = this.n; this.shade.visible = this.n > 0; this.spots.clearUpdateRanges(); this.spots.addUpdateRange(0, this.n * 4); this.spots.needsUpdate = true; }
  // After the graphics chip has been away.
  restore() { this.moon.shadow.needsUpdate = this.near.shadow.needsUpdate = true; this.age = 9; }
  bytes() { return (this.sizes.town ** 2 + this.sizes.figures ** 2) * 3; }
}
