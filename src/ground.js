// Everything flat that you walk on, except the court: the paved streets, the road out of town, the cellar's boards, drains and the kerb round the court.
import * as T from 'three';
import { Builder, G, GAP } from './geom.js';
import { street } from './paint.js';
import { PAVING } from './mat-street.js';
import { Fixed } from './batch.js';
import { kerb, block } from './court.js';
import { BOX } from './glow.js';
import { LAMPS } from './config.js';

// The pictures that tools/bake-gate.mjs draws. The game waits up to three seconds for them, so that nobody sees the street half dressed. On a slower line it starts on
// plain stone, and each picture takes its place the moment it is there; only a uniform changes, so no shader is built for it. In Node there are no pictures.
const picture = file => { const p = { image: null, use: null }; p.done = typeof Image === 'undefined' ? null : new Promise(ok => { const i = new Image(); i.onload = () => { p.image = i; p.use?.(i); ok(); }; i.onerror = () => ok(); i.src = new URL('../assets/' + file, import.meta.url).href; }); return p; };
const PICTURES = { tPlan: picture('bake/gate_plan.png'), tShade: picture('bake/gate_shade.png'), tFace: picture('env/ground/stone.png') };
if (typeof Image !== 'undefined') await Promise.race([Promise.all(Object.values(PICTURES).map(p => p.done)), new Promise(f => setTimeout(f, 3000))]);
const PLAIN = { tPlan: [[200, 119, 0, 255], { two: true }], tShade: [[255, 40, 0, 255], {}], tFace: [[128, 128, 128, 255], { repeat: true }] };
// For every metre of the town, where the nearest lantern hangs: that is the one a puddle there mirrors.
function lamps() {
  const d = new Float32Array(BOX.w * BOX.d * 4), hung = LAMPS.map(([x, z, out]) => [x + (out || 0) * 0.35, z]);
  for (let j = 0, i = 0; j < BOX.d; j++) for (let k = 0; k < BOX.w; k++, i += 4) { const x = BOX.x0 + k + 0.5, z = BOX.z0 + j + 0.5; let best = hung[0]; for (const l of hung) if (Math.hypot(l[0] - x, l[1] - z) < Math.hypot(best[0] - x, best[1] - z)) best = l; d.set(best, i); }
  const t = new T.DataTexture(d, BOX.w, BOX.d, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t;
}
// plain: what every pixel is if there is no picture. Two of the plan's channels are all that is read, so only those are sent to the graphics chip.
function texture(image, plain, { repeat = false, two = false } = {}) {
  const t = image ? new T.Texture(image) : new T.DataTexture(new Uint8Array(two ? plain.slice(0, 2) : plain), 1, 1); if (two) t.format = T.RGFormat;
  t.flipY = false; t.unpackAlignment = 1; t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const DRAINS = [[-2.09, 11.3], [2.09, 10.5], [-2.09, -12.3], [2.09, -9.7], [-12.86, 3.2], [-12.74, -4.4]];

export class Ground {
  constructor(scene) {
    this.textures = Object.entries(PICTURES).map(([k, p]) => { const [plain, how] = PLAIN[k], t = PAVING[k].value = texture(p.image, plain, how); if (!p.image) p.use = i => { PAVING[k].value = texture(i, plain, how); t.dispose(); }; return t; }); PAVING.tLamps.value = lamps();
    // The town, and the road that leads away from its gate.
    const g = new T.BufferGeometry(), pos = [], idx = []; for (const [x0, x1, z0, z1] of [[-18, 18, -18.9, 22.1], [-2.9, 2.9, -51, -18.9]]) { const n = pos.length / 3; pos.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((v, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx);
    const m = this.cobbles = new T.Mesh(g, street({}, 'paved')); m.name = 'cobbles'; m.receiveShadow = true; scene.add(m);
    // The cellar's floor is one flat board; the paint cuts it into many. 255 in the first byte of `look` is how it knows.
    const b = new Builder().of('timber'); b.add(G.box, 0x6b4036, 11.6, 0.02, 0, 12.4, 0.05, 5.8); for (let i = 0; i < b.main.look.length; i += 4) b.main.look[i] = 255;
    for (const [x, z] of DRAINS) {
      b.of('plain').add(G.box, GAP, x, 0.004, z, 0.36, 0.012, 0.66); b.of('iron');
      for (const s of [-1, 1]) { block(b, [0.05, 0.04, 0.075], [[x + s * 0.2, z - 0.36], [x + s * 0.2, z + 0.36], [x + s * 0.14, z + 0.36], [x + s * 0.14, z - 0.36]], 0.012, 0, 0.035); block(b, [0.05, 0.04, 0.075], [[x - 0.2, z + s * 0.36], [x + 0.2, z + s * 0.36], [x + 0.2, z + s * 0.3], [x - 0.2, z + s * 0.3]], 0.012, 0, 0.035); }
      for (let i = 0; i < 6; i++) { const at = z - 0.25 + i * 0.1; block(b, [0.07, 0.058, 0.1], [[x - 0.15, at - 0.024], [x + 0.15, at - 0.024], [x + 0.15, at + 0.024], [x - 0.15, at + 0.024]], 0.01, 0, 0.028); }
    }
    kerb(b); const flat = new Fixed(); flat.add(b, { casts: false }); this.flat = flat.build(scene, 'boards, drains and kerb', street({ vertexColors: true }, 'laid'));
  }
}
