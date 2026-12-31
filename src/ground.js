// Everything flat that you walk on, except the court: the paved streets, the road out of town, the cellar's boards, drains and the kerb round the court.
import * as T from 'three';
import { Builder, G, GAP } from './geom.js';
import { surfaces } from './pbr.js';
import { maps } from './ktx.js';
import { street } from './paint.js';
import { PAVING } from './mat-street.js';
import { Fixed } from './batch.js';
import { kerb, block } from './court.js';
import { BOX } from './glow.js';
import { LAMPS } from './config.js';

// The pictures that tools/bake-gate.mjs draws. The game does not wait for them: it starts on plain stone, and they take their places together once all three are
// there. If one fails, the street stays plain: water without stones would look worse. Only uniforms change, so no shader is built for it. In Node there are no pictures.
// Never `await` them out here: Safari before 27 can run a module that imports a waiting one too soon, and then there is no game at all.
const picture = file => typeof Image === 'undefined' ? null : new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = new URL('../assets/' + file, import.meta.url).href; });
const PICTURES = { tPlan: 'bake/gate_plan', tShade: 'bake/gate_shade', tFace: 'env/ground/stone' };
const PLAIN = { tPlan: [[200, 119, 0, 255], { two: true }], tShade: [[255, 40, 0, 255], {}], tFace: [[128, 128, 128, 255], { repeat: true }] };
// For every metre of the town, where the nearest lantern hangs: that is the one a puddle there mirrors.
function lamps() {
  const d = new Float32Array(BOX.w * BOX.d * 4), hung = LAMPS.map(([x, z, out]) => [x + (out || 0) * 0.35, z]);
  for (let j = 0, i = 0; j < BOX.d; j++) for (let k = 0; k < BOX.w; k++, i += 4) { const x = BOX.x0 + k + 0.5, z = BOX.z0 + j + 0.5; let best = hung[0]; for (const l of hung) if (Math.hypot(l[0] - x, l[1] - z) < Math.hypot(best[0] - x, best[1] - z)) best = l; d.set(best, i); }
  const t = new T.DataTexture(d, BOX.w, BOX.d, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t;
}
// plain: what every pixel is until there is a picture. Two of the plan's channels are all that is read, so only those are sent to the graphics chip.
function texture(plain, { repeat = false, two = false } = {}) {
  const t = new T.DataTexture(new Uint8Array(two ? plain.slice(0, 2) : plain), 1, 1); if (two) t.format = T.RGFormat;
  t.flipY = false; t.unpackAlignment = 1; t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// PNG fallback. Keep the original sampler and replace the plain pixel.
function dress(t, image) { t.dispose(); t.isDataTexture = false; t.image = image; t.needsUpdate = true; }
const DRAINS = [[-2.09, 11.3], [2.09, 10.5], [-2.09, -12.3], [2.09, -9.7], [-12.86, 3.2], [-12.74, -4.4]];

export class Ground {
  constructor(scene) {
    this.surfaces = [];
    this.textures = Object.keys(PICTURES).map(k => PAVING[k].value = texture(...PLAIN[k])); PAVING.uPackedStreet.value = 0; PAVING.tLamps.value = lamps();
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

  get dressed() { return this.start(); }
  start(renderer, bakes) {
    return this.loading ||= Promise.all([this.load(renderer), surfaces(renderer).then(maps => {
      this.surfaces = maps;
      // The first layer takes the place of the temporary wall relief.
      if (maps.length) bakes?.retireStone();
    })]);
  }
  async load(renderer) {
    const files = Object.values(PICTURES), packed = await maps(renderer, files);
    if (packed) {
      packed[2].wrapS = packed[2].wrapT = T.RepeatWrapping;
      Object.keys(PICTURES).forEach((key, i) => {
        packed[i].anisotropy = 4;
        this.textures[i].dispose();
        PAVING[key].value = packed[i];
      });
      PAVING.uPackedStreet.value = 1;
      this.textures = packed;
    } else {
      const images = await Promise.all(files.map(file => picture(file + '.png')));
      if (images.every(Boolean)) images.forEach((image, i) => dress(this.textures[i], image));
    }
  }
}
