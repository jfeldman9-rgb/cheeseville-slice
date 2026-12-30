// Everything flat that you walk on, except the court: cobbles, the road out of town, the cellar's planks and the kerb round the court.
import * as T from 'three';
import { Builder, G, GAP } from './geom.js';
import { street } from './paint.js';
import { Fixed } from './batch.js';
import { kerb } from './court.js';

function cobbles() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); g.fillStyle = '#35244c'; g.fillRect(0, 0, 512, 512);
  let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let row = 0; row < 10; row++) for (let i = -1; i < 8; i++) {
    const w = 73.14, x = i * w + (row % 2) * w / 2, y = row * 51.2, k = (i + 7) % 7, l = 47 + ((row * 7 + k * 5) % 6) * 2.1, h = 264 + ((row * 3 + k * 4) % 7) * 3;
    g.fillStyle = `hsl(${h},33%,${l - 9}%)`; g.beginPath(); g.roundRect(x + 3, y + 4, w - 6, 45, 15); g.fill();      // the shaded lower edge
    g.fillStyle = `hsl(${h},33%,${l}%)`; g.beginPath(); g.roundRect(x + 3, y + 3, w - 7, 41, 14); g.fill();
    g.fillStyle = 'rgba(255,232,255,.15)'; g.beginPath(); g.roundRect(x + 9, y + 7, w - 26, 8, 4); g.fill();
  }
  for (let i = 0; i < 110; i++) { g.fillStyle = i % 3 ? 'rgba(40,20,70,.16)' : 'rgba(255,235,255,.1)'; g.beginPath(); g.arc(r() * 512, r() * 512, 1.5 + r() * 3.5, 0, 7); g.fill(); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Ground {
  constructor(scene) {
    const tex = cobbles(); tex.repeat.set(9, 11); this.textures = [tex];
    const m = this.cobbles = new T.Mesh(new T.PlaneGeometry(36, 41).rotateX(-Math.PI / 2), street({ map: tex })); m.name = 'cobbles'; m.position.set(0, 0, 1.6); m.receiveShadow = true; scene.add(m);
    const b = new Builder().of('stone'); b.add(G.box, 0x7f5a9e, 0, -0.02, -34, 5.4, 0.08, 34);
    b.of('timber'); b.add(G.box, 0x6b4036, 11.6, 0.02, 0, 12.4, 0.05, 5.8);          // the cellar's plank floor
    b.of('plain'); for (let i = 0; i < 10; i++) b.add(G.box, GAP, 5.9 + i * 1.25, 0.05, 0, 0.06, 0.02, 5.8);
    kerb(b.of('stone')); const flat = new Fixed(); flat.add(b, { casts: false }); this.flat = flat.build(scene, 'road, planks and kerb', street({ vertexColors: true }));
  }
}
