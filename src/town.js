// The buildings and everything else that stands still: houses, walls, gate, clock tower, stall, lantern posts, trees and banners.
// All of it is one mesh (see Fixed in batch.js). A house that turns see-through steps out of it and is drawn on its own until it is back.
import * as T from 'three';
import { Builder, G, GOLD, BRASS, STONE, STONE2, TIMBER, ROOF, ROOF2 } from './geom.js';
import { town } from './paint.js';
import { Fixed } from './batch.js';
import { cheeseWheel } from './props.js';
import { createCharacter } from './characters.js';
import { STORES, HOME, HOUSES, LAMPS, LAMP_Y } from './config.js';

const { PI, sin, cos, min } = Math, PLASTER = [0xad78b1, 0xa56fae, 0xb884ac];

// Cat-face banners face the invaders' road, cheese banners face the town. Both designs are on one canvas, so all the banners are one draw.
function banner(g, cat) {
  g.fillStyle = cat ? '#5b1f99' : '#127f8d'; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.lineTo(128, 210); g.lineTo(64, 254); g.lineTo(0, 210); g.fill();
  g.strokeStyle = '#ffc53d'; g.lineWidth = 9; g.stroke();
  g.fillStyle = cat ? '#c79bff' : '#ffc53d'; g.beginPath();
  if (cat) { g.moveTo(26, 70); g.lineTo(48, 92); g.lineTo(80, 92); g.lineTo(102, 70); g.lineTo(102, 130); g.quadraticCurveTo(64, 168, 26, 130); g.fill(); g.fillStyle = '#2c0b52'; g.fillRect(42, 110, 12, 8); g.fillRect(74, 110, 12, 8); }
  else { g.moveTo(22, 128); g.lineTo(104, 84); g.lineTo(108, 128); g.lineTo(108, 156); g.lineTo(22, 156); g.fill(); g.fillStyle = '#d97f1c'; for (const [x, y, r] of [[50, 140, 8], [84, 116, 9], [88, 146, 6]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
}
function banners() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), pos = [], uv = [];
  // The cat side is painted back to front, so that the same gold edge is on both sides of the join and neither shows a line of the other.
  for (const cat of [false, true]) { g.save(); g.beginPath(); g.rect(cat ? 128 : 0, 0, 128, 256); g.clip(); if (cat) { g.translate(256, 0); g.scale(-1, 1); } banner(g, cat); g.restore(); }
  const hang = (cat, k, spots) => { for (const [x, y, z] of spots) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(x + a * 0.6 * k, y + b * 1.2 * k, z); uv.push(cat ? 1 - (a + 1) / 4 : (a + 1) / 4, (b + 1) / 2); } };
  hang(false, 1, [-11.5, -8, 8, 11.5].map(x => [x, 2.4, -17.45])); hang(true, 1.1, [[-3.6, 2.2, -28], [3.6, 2.2, -28], [-3.6, 2.2, -23], [3.6, 2.2, -23]]);
  const map = new T.CanvasTexture(c), geo = new T.BufferGeometry(); map.colorSpace = T.SRGBColorSpace; geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map, alphaTest: 0.5, side: T.DoubleSide, color: 0xb9a9cc })); m.name = 'banners'; return m;
}

function house(b, x0, x1, z0, z1, h, i) {
  const w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  b.of('stone').add(G.box, STONE, x, 0.45, z, w, 0.9, d);
  b.of('plaster').add(G.box, PLASTER[i % 3], x, h / 2 + 0.4, z, w - 0.15, h - 0.8, d - 0.15);
  b.of('timber'); for (const y of [0.95, h]) b.add(G.box, TIMBER, x, y, z, w + 0.06, 0.18, d + 0.06);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(G.box, TIMBER, x + sx * (w / 2 - 0.06), h / 2 + 0.4, z + sz * (d / 2 - 0.06), 0.22, h - 0.6, 0.22);
  for (const sz of [-1, 1]) for (const f of [-0.27, 0.27]) {
    b.add(G.box, TIMBER, x + f * w, h * 0.62, z + sz * d / 2, 0.95, 1.05, 0.1);
    b.lit = true; b.of('glass').add(G.box, 0xffe6a8, x + f * w, h * 0.62, z + sz * (d / 2 + 0.02), 0.72, 0.8, 0.12); b.lit = false;
    b.of('timber').add(G.box, TIMBER, x + f * w, h * 0.62, z + sz * (d / 2 + 0.05), 0.07, 0.8, 0.12);
  }
  b.add(G.box, 0x6a3226, x, 0.8, z + d / 2, 0.95, 1.6, 0.12); b.of('brass').add(G.small, GOLD, x + 0.3, 0.8, z + d / 2 + 0.1, 0.06);
  const rh = min(1.9, d * 0.36);                                // cheese roof with holes
  b.of('cheese').add(G.wedge, ROOF, x, h + 0.08 + rh / 3, z, w + 0.6, rh / 1.5, (d + 0.7) / 1.732);
  const slope = Math.atan2(rh, (d + 0.7) / 2);
  for (let k = 0; k < Math.floor(w * 1.6); k++) for (const s of [-1, 1]) {
    const f = 0.2 + ((k * 37 + i * 13) % 60) / 100, px = x0 + 0.35 + (w - 0.7) * ((k * 0.618 + i * 0.3) % 1), r = 0.13 + (k % 3) * 0.07;
    b.add(G.cyl, ROOF2, px, h + 0.08 + rh * (1 - f), z + s * f * (d + 0.7) / 2, r, 0.05, r, s * slope);
  }
  b.of('stone').add(G.box, STONE, x + w * 0.28, h + rh, z - d * 0.12, 0.5, 1.1, 0.5);
  const edges = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, d)), new T.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.6 })); edges.position.set(x, h / 2, z); edges.visible = false;
  return { box: new T.Box3(new T.Vector3(x0, 0, z0), new T.Vector3(x1, h + rh * 0.8, z1)), edges, o: 1 };
}

function rest(b) {
  const lamplit = (...a) => { b.lit = true; b.of('glass').add(...a); b.lit = false; };
  const low = (x0, x1, z0, z1, h) => { b.of('stone').add(G.box, STONE, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0); b.add(G.box, STONE2, (x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0 + 0.16, 0.14, z1 - z0 + 0.16); };
  const bush = (x, z, r, y = 1) => { b.of('leaf').add(G.ball, 0x2f6f6a, x, y, z, r, r * 0.75, r); for (let i = 0; i < 5; i++) b.add(G.small, i % 2 ? 0xffe9f4 : 0xf8b020, x + sin(i * 1.3) * r * 0.75, y + r * 0.45, z + cos(i * 1.3) * r * 0.75, 0.09); };
  low(-10.2, -6.7, -8, -4.6, 0.9); bush(-9, -6.3, 0.95); bush(-7.7, -6.6, 0.75);
  low(-10.2, -3.4, 7.4, 11.3, 0.8); bush(-4.6, 9.2, 0.85); bush(-6, 8.5, 0.7);
  low(3.4, 6.7, 7.3, 11.3, 0.8); bush(4.9, 9, 0.95);
  low(-6.4, -3.2, -8, -6.6, 0.8); low(3.2, 7, -8, -6.6, 0.8); bush(5.2, -7.3, 0.6, 0.95); bush(-5, -7.3, 0.6, 0.95);
  low(7, 17.6, 3, 6.3, 0.8);
  for (let i = 0; i < 6; i++) { b.of('timber').add(G.cyl, 0x74402c, 8 + i * 1.7, 1.3, 4.7, 0.5, 1, 0.5); b.of('brass').add(G.cyl, GOLD, 8 + i * 1.7, 1.3, 4.7, 0.52, 0.12, 0.52); }
  // market stall
  b.of('timber').add(G.box, 0x74402c, -8.4, 1.2, 9.4, 2.6, 0.8, 1.4); b.of('plain'); for (let i = 0; i < 7; i++) b.add(G.box, i % 2 ? 0xe9d9c8 : 0x15808f, -9.6 + i * 0.4, 2.6, 9.5, 0.4, 0.1, 2.2, 0.25);
  b.of('timber'); for (const x of [-9.6, -7.2]) b.add(G.rod, TIMBER, x, 1.7, 10.3, 0.07, 1.9, 0.07);
  b.of('cheese'); cheeseWheel(b, -8.9, 1.75, 9.4, 0.36, 0.3); cheeseWheel(b, -8, 1.75, 9.4, 0.36, 0.3);
  // end wall of the cellar, stacked with bait
  low(17.6, 18.4, -3.2, 3.2, 2.2); b.of('cheese'); for (let i = 0; i < 9; i++) cheeseWheel(b, 17, 0.25 + (i % 3) * 0.42, -1.6 + Math.floor(i / 3) * 1.6, 0.55, 0.38);
  // town walls
  b.of('stone'); const battle = (x0, x1, z, h) => { b.add(G.box, STONE, (x0 + x1) / 2, h / 2, z, x1 - x0, h, 1.3); for (let x = x0 + 0.5; x < x1; x += 1.3) b.add(G.box, STONE2, x, h + 0.3, z, 0.75, 0.7, 1.4); for (let i = 0; i < (x1 - x0) * 1.2; i++) b.add(G.box, i % 2 ? 0x6d4f8e : STONE2, x0 + 0.4 + (i * 1.71) % (x1 - x0 - 0.8), 0.5 + (i * 0.77) % (h - 0.8), z + 0.64, 0.6, 0.28, 0.06); };
  battle(-18, -3.4, -18.2, 3.8); battle(3.4, 18, -18.2, 3.8);
  b.add(G.box, STONE, -16.1, 1.1, 1.8, 1.2, 2.2, 40); for (let z = -17; z < 21; z += 1.5) b.add(G.box, STONE2, -16.1, 2.4, z, 1.3, 0.6, 0.8);
  low(12.5, 13.2, 11.4, 21, 0.9); low(-16, 13, 21.4, 22, 0.6);
  for (const s of [-1, 1]) {
    const x = s * 4.7;
    b.of('stone').add(G.cyl, STONE, x, 2.9, -18, 1.55, 5.8, 1.55); b.add(G.cyl, STONE2, x, 5.8, -18, 1.75, 0.5, 1.75); b.of('cheese').add(G.cone, ROOF, x, 7.6, -18, 2.05, 3.2, 2.05);
    for (let i = 0; i < 8; i++) b.add(G.small, ROOF2, x + sin(i * 0.8) * (1.6 - (i % 3) * 0.4), 6.6 + (i % 3) * 0.75, -18 + cos(i * 0.8) * (1.6 - (i % 3) * 0.4), 0.22);
    lamplit(G.box, 0xffe6a8, x, 4, -16.45, 0.5, 0.9, 0.1);
    b.of('timber').add(G.box, 0x5f3428, s * 2.95, 1.6, -16.4, 0.2, 3.2, 2.2); b.of('brass').add(G.box, GOLD, s * 2.93, 2.2, -16.4, 0.24, 0.12, 2.2); b.add(G.box, GOLD, s * 2.93, 1, -16.4, 0.24, 0.12, 2.2);
  }
  b.of('stone'); for (let i = 0; i < 11; i++) { const a = PI * (i + 0.5) / 11; b.add(G.box, i % 2 ? STONE2 : 0x6d4f8e, 3.1 * cos(a), 2.6 + 2.1 * sin(a), -18.1, 0.95, 0.8, 1.7, 0, 0, a - PI / 2); }
  // clock tower with Sir Tommy keeping watch
  b.add(G.box, STONE, 16, 4, 15.5, 3.4, 8, 3.4); b.add(G.box, STONE2, 16, 8, 15.5, 4, 0.5, 4); b.of('cheese').add(G.wedge, ROOF, 16, 12, 15.5, 4.2, 1.4, 2.4);
  b.of('timber'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(G.box, TIMBER, 16 + sx * 1.6, 9.8, 15.5 + sz * 1.6, 0.25, 3.2, 0.25);
  lamplit(G.cyl, 0xfff0b0, 14.25, 6, 15.5, 1, 0.1, 1, 0, 0, PI / 2); b.of('iron').add(G.box, 0x2c1740, 14.18, 6.3, 15.5, 0.06, 0.7, 0.1); b.add(G.box, 0x2c1740, 14.18, 6, 15.75, 0.06, 0.1, 0.5);
  const t = [15.2, 8.25, 15.6]; b.join(createCharacter('tommy').body, ...t); lamplit(G.small, 0xffe48a, t[0] - 0.5, t[1] + 0.9, t[2] + 0.4, 0.16);
  // lantern posts and brackets, crates, pines
  for (const [x, z, out] of LAMPS) {
    const y = LAMP_Y, at = x + (out || 0) * 0.35; b.of('iron');
    if (out) { b.add(G.box, 0x2b1a40, x + out * 0.1, y + 0.42, z, 0.62, 0.07, 0.07); b.add(G.rod, 0x2b1a40, at, y + 0.34, z, 0.03, 0.2, 0.03); }
    else { b.add(G.cyl, 0x2b1a40, x, 0.12, z, 0.17, 0.24, 0.17); b.add(G.rod, 0x33204a, x, 1.2, z, 0.06, 2.3, 0.06); b.add(G.ball, 0x2b1a40, x, 1.5, z, 0.1, 0.07, 0.1); }
    b.add(G.cone, 0x2b1a40, at, y - 0.23, z, 0.2, 0.14, 0.2, PI); b.add(G.cone, 0x2b1a40, at, y + 0.33, z, 0.33, 0.26, 0.33); b.of('brass').add(G.small, BRASS, at, y + 0.48, z, 0.06);
    b.of('iron'); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.4; b.add(G.rod, 0x2b1a40, at + sin(a) * 0.19, y, z + cos(a) * 0.19, 0.018, 0.44, 0.018); }
  }
  b.of('timber'); for (const [x, z, s] of [[-14.8, -15.8, 1], [-13.7, -16.2, 0.8], [7, -15.9, 1.1], [6, -16.4, 0.8], [11, 20.2, 0.9], [-15, 19.8, 1]]) { b.add(G.box, 0x7f4a32, x, s / 2, z, s, s, s, 0, 0.2); b.add(G.box, 0x58301f, x, s / 2, z, s * 1.04, s * 0.16, s * 1.04, 0, 0.2); }
  b.of('leaf'); for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, x = s * (6 + (i * 5.3) % 40), z = -24 - (i * 7.7) % 40, h = 3 + (i % 4); b.add(G.cone, 0x24565c, x, h * 0.6, z, 1.5, h, 1.5); b.add(G.cone, 0xb7c4e8, x, h * 0.95, z, 0.75, h * 0.35, 0.75); }
  // the two cheese stores and the stand for the Great Wheel
  b.of('timber'); for (const [x, z] of STORES) { b.add(G.box, 0x74402c, x, 0.14, z, 3.4, 0.28, 2.4); for (let i = 0; i < 4; i++) b.add(G.box, 0x4d2a1c, x - 1.3 + i * 0.87, 0.3, z, 0.1, 0.06, 2.4); }
  b.of('stone').add(G.cyl, STONE2, HOME[0], 0.12, HOME[1], 1.9, 0.24, 1.9); b.of('brass').add(G.cyl, GOLD, HOME[0], 0.2, HOME[1], 1.6, 0.14, 1.6);
  return b;
}

export class Town {
  // paint: the material for everything here.
  constructor(scene, paint) {
    const still = this.still = new Fixed();
    // What fadeFor() in world.js thins out: the box to test, the outline that shows instead, and the house on its own.
    this.fade = HOUSES.map((spec, i) => { const b = new Builder(), f = house(b, ...spec, i); f.piece = still.add(b); scene.add(f.edges); return f; });
    still.add(rest(new Builder())); still.add(new Builder().add(new T.PlaneGeometry(700, 420).rotateX(-PI / 2), 0x2f4d66, 0, -0.06, -60), { casts: false });      // the land all round
    still.build(scene, 'town', paint);
    this.fade.forEach((f, i) => { const mat = town(), m = f.ghost = new T.Mesh(still.piece(f.piece), mat); f.mats = [mat]; m.name = `house ${i}, see-through`; m.receiveShadow = true; m.visible = false; scene.add(m); });
    this.banners = banners(); this.textures = [this.banners.material.map]; scene.add(this.banners);
  }
}
