// Moon shadows in two maps, and a soft dark patch under everyone's feet.
//   town      everything that stands still. Redrawn at most twice a second, and only when the moon or a trap has moved.
//   fighters  everyone and everything that moves, sharp, only around the action. Redrawn every frame (every second one on a low step) but those that redraw the town.
// Both are slim: one byte of colour nobody reads and 16-bit depth, 3 MB each at 1024 instead of three.js's 8. They are never
// switched off, because that would rebuild every shader in the middle of a fight.
import * as T from 'three';
import { LIGHT } from './light.js';
import { PIECE, Stage } from './batch.js';

const { min, max, hypot, floor, abs } = Math, UP = new T.Vector3(0, 1, 0);
const TOWN = 1, MOVERS = 2;         // layers that only the shadow cameras look at. batch.js calls them STILL_SHADE and MOVING_SHADE
const BLOBS = 240;                   // pools and feet together
// Everyone's pool, in metres before he is scaled: how wide, how dark, how far it is drawn out behind him, and a tight dark core under those who need no wide one.
const POOL = {
  bella: { wide: 0.62, dark: 0.42, back: 0, core: 0.38 }, indy: { wide: 0.56, dark: 0.42, back: 0, core: 0.34 }, pom: { wide: 1.22, dark: 0.68, back: 0.43 },
  grunt: { wide: 1.31, dark: 0.74, back: 0.51 }, zoomie: { wide: 1.24, dark: 0.72, back: 0.51 }, chonk: { wide: 1.24, dark: 0.73, back: 0.43 },
};
// How dark a paw's own spot is, and how much of his pool everyone gives up to those he stands among: enough that a horde in the Gate stands on stone, not in ink.
const FOOT = 0.8, SHARE = 0.72;
const SUNK = 0.4, NEXT = 0.5;                                                                     // the lowest anything lies under the street that a shadow can fall on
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
    this.sizes = sizes; this.pools = []; this.spare = []; this.reach = REACH_NEAR; this.was = new T.Vector3(1e3, 0, 0); this.sign = ''; this.age = 9; this.late = false; this.n = 0; this.movers = []; this.at = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()];
    this.blobs(scene); this.stage = Stage.of(scene); this.stage.falls = this.falls.bind(this); this.stage.dot = 2 * REACH_NEAR / sizes.figures;          // actors.js asks for both. dot: metres to a dot of the fighters' map
    // A resume can go straight from warm-up to a crowd with both maps due.
    // By now the cast has submitted its pieces. Reserve 120k triangles for
    // the rest of the scene including the town map. Above that budget,
    // reuse the town for one picture, only if it exists in this context.
    this.stage.players.push({ draw: stage => {
      if (!moon.shadow.needsUpdate || !near.shadow.needsUpdate || !renderer.properties?.has(moon.shadow.map)) return;
      let pieces = 0;
      for (const m of stage.medleys) pieces += m.n;
      if (pieces * PIECE > 60000) {
        moon.shadow.needsUpdate = false;
        this.was.setScalar(1e3);
      }
    } });
  }
  // Whether the shadow of whoever is in this ball can be in the picture. It lies somewhere between him and where the moon throws it on the street, and only the fighters' map holds it, so
  // a cat round the corner need not be drawn into that. NEXT, in metres: on a low step the map is used for one more picture, and the camera has moved on by then.
  falls(x, y, z, r) {
    const d = LIGHT.uMoonDir.value, c = this.near.target.position, k = max(0, y + SUNK) / max(0.3, d.y) / 2, ax = x - c.x, ay = y - c.y, az = z - c.z, t = ax * d.x + ay * d.y + az * d.z;
    return hypot(ax - d.x * t, ay - d.y * t, az - d.z * t) < this.reach * Math.SQRT2 + r + NEXT && this.stage.sees(x - d.x * k, y - d.y * k, z - d.z * k, r + k + NEXT);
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
    // A simulation step can pass without a render. Let a pending fighters'
    // map finish before accepting a new town update. Keep the old position
    // and sign until then so a missed update stays due.
    const far = this.was.distanceTo(m.position);
    if ((!near.shadow.needsUpdate || m.shadow.needsUpdate) && (far > 3 || this.age > 0.5 && (far > 0.2 || sign !== this.sign))) {
      this.adopt(); this.was.copy(m.position); this.sign = sign; this.age = 0; m.shadow.needsUpdate = true;
    }
    if (reach !== this.reach) { this.reach = reach; Object.assign(near.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach }); near.shadow.camera.updateProjectionMatrix(); }
    if (count % every && !this.late) return;
    // Never both maps for one picture: with a horde about, either is as much work as all the cats. So when the town's is redrawn, the fighters' waits for the next one. Only if there is none
    // yet does it not wait.
    this.late = m.shadow.needsUpdate && !near.shadow.needsUpdate; if (this.late) return;
    // Look a little past the middle of the picture, where the crowd is, and move in whole texels so that edges don't crawl.
    const fx = look.x - eye.x, fz = look.z - eye.z, l = hypot(fx, fz), k = l > 1 && reach < 20 ? 3 / l : 0, step = 2 * reach / this.sizes.figures; c.set(look.x + fx * k, 0, look.z + fz * k);
    x.crossVectors(UP, dir).normalize(); y.crossVectors(dir, x); const a = floor(c.dot(x) / step) * step, b = floor(c.dot(y) / step) * step, d = c.dot(dir); c.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(dir, d);
    near.target.position.copy(c); near.position.copy(c).addScaledVector(dir, 40); near.shadow.needsUpdate = true;
  }
  // ---------- contact shade ----------
  // What the moon's map cannot do: hold everyone to the ground, and set them off from it. All of it is one draw.
  //   a foot       small, hard and nearly black, under each paw, and gone when the paw is up
  //   a pool       wide and soft. It lies under and behind him as the camera sees him, so the street darkens right round his outline. Light fighters get a deep
  //                one, which is what makes them stand out without glowing. Bella and Indy are darker than the street, so theirs stays close to their feet
  // view.js says where the pools go, through blob(). Whose they are and where the feet are, it does not say: actors.js notes that down as it poses them.
  blobs(scene) {
    const q = new T.PlaneGeometry(2, 2), g = new T.InstancedBufferGeometry(), attr = w => { const a = new T.InstancedBufferAttribute(new Float32Array(BLOBS * w), w); a.setUsage(T.DynamicDrawUsage); return a; }; g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('spot', this.spots = attr(4)); g.setAttribute('kind', this.kinds = attr(2)); g.instanceCount = 0;
    // spot: x, z, how wide, how dark. kind: how far it is drawn out behind him, and how hard its edge is.
    const { tGlow, uBox, uLampK } = LIGHT;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tGlow, uBox, uLampK },
      vertexShader: `attribute vec4 spot; attribute vec2 kind; varying vec4 vP;
      uniform sampler2D tGlow; uniform vec4 uBox; uniform float uLampK;
      void main() {
        vec2 back = spot.xy - cameraPosition.xz;
        back = dot(back, back) > .0001 ? normalize(back) : vec2(0., -1.);
        vec2 at = position.xy;
        at.y = at.y * (1. + kind.x * .5) + kind.x * .62;
        vec2 across = vec2(-back.y, back.x);
        vec2 offset = across * at.x + back * at.y;
        // A flame pushes only the broad penumbra away from itself. The
        // hard contact at each toe stays fixed. One map read per corner.
        vec3 lamp = texture2D(tGlow, (spot.xy - uBox.xy) * uBox.zw).rgb;
        float warm = smoothstep(.11, .74, lamp.b) * uLampK * step(.01, kind.x);
        offset -= (lamp.rg * 2. - 1.0039) * warm * .33;
        vP = vec4(position.xy, spot.w * (1. - .39 * warm), kind.y);
        vec2 p = spot.xy + offset * spot.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x, kind.y > .5 ? .075 : .06, p.y, 1.);
      }`, fragmentShader: `varying vec4 vP;
      void main() { float d = min(1., length(vP.xy)), soft = 1. - d * d, hard = 1. - smoothstep(.45, 1., d); gl_FragColor = vec4(.009, .008, .034, mix(soft * soft * (3. - 2. * soft), hard, vP.w) * vP.z);
        #include <colorspace_fragment>
      }` });
    this.shade = new T.Mesh(g, m); this.shade.frustumCulled = false; this.shade.renderOrder = -1; scene.add(this.shade);
  }
  begin() { this.n = 0; this.pools.length = 0; }
  // r: how wide. y: how far off the ground; the higher, the wider and fainter. k: how dark.
  blob(x, z, r, y = 0, k = 0.78) { const l = this.pools, p = this.spare[l.length] ||= {}; if (l.length >= BLOBS) return; p.x = x; p.z = z; p.r = r; p.y = max(0, y); p.k = k; p.who = null; p.big = 1; l.push(p); }
  spot(x, z, r, k, back = 0, hard = 0) { if (this.n >= BLOBS || k < 0.02) return; this.spots.setXYZW(this.n, x, z, r, k); this.kinds.setXY(this.n++, back, hard); }
  end() {
    const l = this.pools, cast = Stage.of(this.scene).players;
    for (const t of cast) for (let i = 0, a = t.prints; i < (t.stood || 0); i++) { const x = a[i * 4], z = a[i * 4 + 2]; for (const p of l) if (!p.who && abs(p.x - x) < 0.02 && abs(p.z - z) < 0.02) { p.who = POOL[t.name] || POOL.grunt; p.big = a[i * 4 + 3]; break; } }
    // Where many stand together their pools would add up to a black hole, so each takes its share.
    for (const p of l) {
      const w = p.who, up = 1 + min(1, p.y) * 0.5, low = max(0, 1 - p.y / 2.4); if (!w) { this.spot(p.x, p.z, p.r * up, p.k * low); continue; }
      let crowd = 0; for (const o of l) if (o !== p && o.who) { const d = hypot(o.x - p.x, o.z - p.z) / (p.big * w.wide + o.big * o.who.wide); if (d < 1) crowd += (1 - d) * o.who.dark; }
      this.spot(p.x, p.z, p.big * w.wide * up, w.dark * low / (1 + SHARE * crowd), w.back); if (w.core) this.spot(p.x, p.z, p.big * w.core * up, 0.62 * low);
    }
    for (const t of cast) for (let i = 0, f = t.feet; i < (t.walked || 0); i++) { const y = f[i * 3 + 1]; if (y < 0.5) this.spot(f[i * 3], f[i * 3 + 2], (t.name === 'chonk' ? 0.34 : t.name === 'bella' ? 0.27 : 0.19) * (1 + y), FOOT * max(0, 1 - y / 0.36), 0, 1); }
    const g = this.shade.geometry; g.instanceCount = this.n; this.shade.visible = this.n > 0; for (const [a, w] of [[this.spots, 4], [this.kinds, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * w); a.needsUpdate = true; }
  }
  // After the graphics chip has been away.
  restore() { this.moon.shadow.needsUpdate = this.near.shadow.needsUpdate = true; this.age = 9; }
  bytes() { return (this.sizes.town ** 2 + this.sizes.figures ** 2) * 3; }
}
