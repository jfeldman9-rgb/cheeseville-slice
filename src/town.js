// The buildings and everything else that stands still: houses, walls, gate, clock tower, stall, lantern posts, trees and banners, put together from kit.js.
// All of it is one mesh (see Fixed in batch.js). A house that turns see-through steps out of it and is drawn on its own until it is back.
//
// What the camera can never see is built plainly or left out: it always looks north, so backs of houses are bare. Nothing here may be taller than TALL in view.js allows.
import * as T from 'three';
import { Builder, G } from './geom.js';
import { town } from './paint.js';
import { banner } from './mat-town.js';
import { Fixed } from './batch.js';
import { Kit, INK, trim, inSight } from './kit.js';
import { ivy, planting, fir } from './foliage.js';
import { createCharacter } from './characters.js';
import { STORES, HOME, HOUSES, LAMPS, LAMP_Y } from './config.js';

const { PI, sin, cos, min, max, abs, hypot, atan2, round } = Math, lerp = (a, b, k) => a + (b - a) * k;

// ---------- banners ----------
// Cat-face banners face the invaders' road, cheese banners face the town. Both designs are on one canvas, so all the banners are one draw.
function crest(g, cat) {
  const cloth = g.createLinearGradient?.(0, 0, 0, 256); if (cloth) { cloth.addColorStop(0, cat ? '#6b2bb0' : '#17919d'); cloth.addColorStop(1, cat ? '#3b0f6e' : '#0a5a70'); } g.fillStyle = cloth || (cat ? '#5b1f99' : '#127f8d'); g.fillRect(0, 0, 128, 256);
  g.fillStyle = 'rgba(0,0,0,.16)'; for (const x of [18, 58, 98]) g.fillRect(x, 0, 14, 256); g.fillStyle = 'rgba(255,255,255,.07)'; for (const x of [36, 78]) g.fillRect(x, 0, 12, 256);
  const edge = (w, c, k) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(k, k); g.lineTo(128 - k, k); g.lineTo(128 - k, 210 - k * 0.4); g.lineTo(64, 254 - k * 1.2); g.lineTo(k, 210 - k * 0.4); g.closePath(); g.stroke(); }; edge(13, '#e8962a', 4); edge(3, '#ffd977', 13);
  g.fillStyle = cat ? '#caa0ff' : '#ffc53d'; g.beginPath();
  if (cat) { g.moveTo(26, 66); g.lineTo(48, 90); g.lineTo(80, 90); g.lineTo(102, 66); g.lineTo(102, 130); g.quadraticCurveTo(64, 170, 26, 130); g.fill(); g.fillStyle = '#ffe14a'; for (const x of [48, 80]) { g.beginPath(); g.ellipse?.(x, 114, 9, 7, 0, 0, 7); g.fill(); } g.fillStyle = '#2c0b52'; g.fillRect(46, 107, 4, 14); g.fillRect(78, 107, 4, 14); }
  else {
    g.moveTo(22, 132); g.lineTo(100, 84); g.quadraticCurveTo(110, 100, 108, 132); g.fill(); g.fillStyle = '#e08a1e'; g.beginPath(); g.moveTo(22, 132); g.lineTo(108, 132); g.lineTo(108, 162); g.lineTo(22, 162); g.fill();
    g.fillStyle = '#b8610f'; for (const [x, y, r] of [[48, 147, 8], [84, 114, 9], [90, 148, 6], [66, 124, 4]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.fillStyle = '#ffd95a'; g.beginPath(); g.moveTo(40, 66); g.lineTo(36, 40); g.lineTo(50, 54); g.lineTo(64, 32); g.lineTo(78, 54); g.lineTo(92, 40); g.lineTo(88, 66); g.fill();          // and Bella's crown over it
  }
}
const FLAGS = [...[-11.5, -8, 8, 11.5].map(x => [x, 3.42, -17.34, 1, false]), [-4.7, 3.3, -16.32, 0.86, false], [4.7, 3.3, -16.32, 0.86, false], ...[[-3.6, -28], [3.6, -28], [-3.6, -23], [3.6, -23]].map(([x, z]) => [x, 3.5, z, 1.1, true])];       // x, top, z, size, cat
function banners() {
  const c = document.createElement('canvas'); c.width = c.height = 384; const g = c.getContext('2d'); g.scale(1.5, 1.5);
  // The cat side is painted back to front, so that the same gold edge is on both sides of the join and neither shows a line of the other.
  for (const cat of [false, true]) { g.save(); g.beginPath(); g.rect(cat ? 128 : 0, 0, 128, 256); g.clip(); if (cat) { g.translate(256, 0); g.scale(-1, 1); } crest(g, cat); g.restore(); }
  // Cut to shape, so nothing has to be see-through, and woven fine enough to swing.
  const pos = [], uv = [], nor = [], hang = [], idx = [], NX = 4, NY = 7;
  for (const [x, y, z, k, cat] of FLAGS) { const at = pos.length / 3; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const u = i / NX, v = j / NY * (0.82 + 0.172 * (1 - abs(u * 2 - 1))); pos.push(x + (u - 0.5) * 1.2 * k, y - v * 2.4 * k, z); nor.push(0.25 * sin(u * 9), 0, 1); uv.push(cat ? 1 - u / 2 : u / 2, 1 - v); hang.push(v); if (i < NX && j < NY) { const a = at + j * (NX + 1) + i; idx.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); } } }
  const map = new T.CanvasTexture(c), geo = new T.BufferGeometry(); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; for (const [n, l, w] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['hang', hang, 1]]) geo.setAttribute(n, new T.Float32BufferAttribute(l, w)); geo.setIndex(idx);
  geo.setAttribute('look', new T.BufferAttribute(Uint8Array.from({ length: pos.length / 3 * 4 }, (_, i) => i % 4 === 3 ? 255 : 40), 4, true)); const m = new T.Mesh(geo, banner(map, { side: T.DoubleSide })); m.name = 'banners'; m.receiveShadow = true; return m;
}

// ---------- houses ----------
// How each house is dressed. see: the sides anyone ever sees. tone: which cheese its roof is, 0 mild, 1 aged. stone: dressed corners instead of timber.
const DRESS = [
  { lime: 0xb99aac, wood: 0x5a342c, paint: 0x1d8088, tone: 0.55, stone: false, see: 'we', bloom: [0xff8fb4, 0xfff1f6] }, { lime: 0xc6ab98, wood: 0x5e382b, paint: 0x8f3048, tone: 0.06, stone: false, see: 'swe', bloom: [0xff7f9e, 0xffd9e2] },
  { lime: 0xa79bc4, wood: 0x55313a, paint: 0x2a6f9a, tone: 0.3, stone: true, see: 'sw', bloom: [0xffc53d, 0xfff1f6] }, { lime: 0xc09aa0, wood: 0x5a342c, paint: 0x1d8088, tone: 0.72, stone: false, see: 's', bloom: [0xb99cff, 0xfff1f6] },
  { lime: 0xc9b09e, wood: 0x5e382b, paint: 0x1d8088, tone: 0.12, stone: true, see: 'sw', bloom: [0xff7f9e, 0xffd9e2] }, { lime: 0xab9cc0, wood: 0x523038, paint: 0x9a4326, tone: 0.62, stone: false, see: 's', bloom: [0xffc53d, 0xfff1f6] },
  { lime: 0xb9a0b4, wood: 0x5a342c, paint: 0x2a6f9a, tone: 0.2, stone: false, see: 'w', bloom: [0xff8fb4, 0xfff1f6] }, { lime: 0xc2aaa2, wood: 0x55313a, paint: 0x8f3048, tone: 0.8, stone: true, see: '', bloom: [0xb99cff, 0xfff1f6] },
];
const RIND = [[0.62, 0.23, 0.016], [0.5, 0.133, 0.013], [0.3, 0.047, 0.017]], rind = (k, t, q = 1) => { const a = t < 0.5 ? RIND[0] : RIND[1], b = t < 0.5 ? RIND[1] : RIND[2], f = t < 0.5 ? t * 2 : t * 2 - 1; k.of('rind').c.setRGB(...a.map((v, i) => lerp(v, b[i], f) * q)); return k; };

function house(b, x0, x1, z0, z1, h, i) {
  const w = x1 - x0, d = z1 - z0, hw = w / 2, hd = d / 2, rh = min(1.9, d * 0.36), S = DRESS[i], k = new Kit(b, 101 + i * 977), foot = 0.82, narrow = w < 4, seen = s => S.see.includes(s);
  const D = hd + 0.42, out = [seen('w') ? 0.34 : 0.13, seen('e') ? 0.34 : 0.13], X0 = -hw - out[0], X1 = hw + out[1], base = h + 0.04, slope = v => rh * v ** 1.26, bar = (ax, ay, bx, by, t = 0.15, z = 0.03) => {
    const l = hypot(bx - ax, by - ay), up = abs(bx - ax) < 1e-6; k.of(up ? 'post' : 'beam').vary(S.wood, 0.12); if (up) k.block(ax, (ay + by) / 2, z, t, l, 0.12, { c: 0.022, faces: 'lrf' }); else k.block((ax + bx) / 2, (ay + by) / 2, z, l, t, 0.12, { c: 0.022, faces: 'udf', rz: atan2(by - ay, bx - ax) });
  };
  const wall = (s, L) => {
    const gable = s === 'e' || s === 'w', a = L / 2 - 0.02, ys = [foot, foot + 0.4, h * 0.62, h - 0.5, h], open = [0.55, 0.95, 1, 0.9, 0.38]; k.of('plaster', S.lime); for (let j = 0; j < 4; j++) k.flat([-a, ys[j], 0], [a, ys[j], 0], [a, ys[j + 1], 0], [-a, ys[j + 1], 0], [0, 0, 1], [open[j], open[j], open[j + 1], open[j + 1]]);
    if (gable) { const l = []; for (let j = 0; j <= 8; j++) { const v = 1 - abs(j / 4 - 1), x = (j / 4 - 1) * hd; l.push(k.v(x, h + slope(max(0, 1 - abs(x) / D)) - 0.02, 0, 0, 0, 1, 1, 0.5)); } const m = k.v(0, h, 0, 0, 0, 1, 1, 0.9); for (let j = 0; j < 8; j++) k.t(m, l[j], l[j + 1]); }
    if (!seen(s)) { k.fine(() => { bar(-a, h - 0.1, a, h - 0.1, 0.18); if (s === 'n') for (const f of [-0.27, 0.27]) k.pane(f * w, h * 0.62, 0.72, 0.8, 0.03); }); return; }      // nobody sees this side, only the light its windows throw
    k.fine(() => {
      bar(-a, foot + 0.17, a, foot + 0.17, 0.17); bar(-a, h - 0.1, a, h - 0.1, 0.2, 0.045); if (!S.stone) for (const e of [-1, 1]) bar(e * (a - 0.09), foot, e * (a - 0.09), h, 0.21, 0.05);
      if (gable) {
        // Bays of timber with a brace in each end one, and a gable of its own above the tie beam.
        const n = max(3, round(L / 1.35)), y = foot + (h - foot) * 0.56, step = (L - 0.2) / n; for (let j = 1; j < n; j++) bar(-a + 0.09 + j * step, foot + 0.2, -a + 0.09 + j * step, h - 0.15, 0.15); bar(-a, y, a, y, 0.13, 0.025);
        for (const e of [-1, 1]) bar(e * (a - 0.16), y - 0.06, e * (a - step + 0.02), foot + 0.24, 0.13, 0.02); const top = h + slope(1); bar(0, h, 0, top - 0.25, 0.16); for (const e of [-1, 1]) bar(e * hd * 0.62, h + 0.04, e * 0.12, h + rh * 0.62, 0.13); bar(-hd * 0.5, h + rh * 0.36, hd * 0.5, h + rh * 0.36, 0.12, 0.04); bar(-a, h + 0.02, a, h + 0.02, 0.2, 0.06);
        k.window(0, h + rh * 0.3, 0.4, 0.44, { frame: S.wood, plain: true });
      } else if (h > 2.85) { const n = round(L / 0.62), y = h - 0.56; bar(-a, y, a, y, 0.11, 0.025); for (let j = 1; j < n; j++) bar(-a + j * L / n, y, -a + j * L / n, h - 0.15, 0.11, 0.025); }
    });
    if (gable) { const m = max(3, round(L / 1.35)), step = (L - 0.2) / m, wx = -a + 0.09 + step * (m >> 1) + step / 2; if (m % 2) k.window(0, h * 0.6, 0.62, 0.74, { frame: S.wood, shutters: S.paint, stone: S.stone, wide: 0.3 }); else k.window(wx, h * 0.6, 0.62, 0.74, { frame: S.wood, shutters: S.paint, stone: S.stone, wide: 0.3 }); }
    else {
      const wins = narrow ? [-0.25 * w] : [-0.27 * w, 0.27 * w], y = h * 0.62; for (const x of wins) { const ww = narrow ? 0.9 : 0.76; k.window(x, y, ww, 0.82, { frame: S.wood, shutters: S.paint, stone: S.stone, box: true, shut: narrow ? [1, 1] : [x < 0 ? 1 : 0, x > 0 ? 1 : 0], wide: narrow ? 0.3 : 0.4 }); planting(k, x, y - 0.55, 0.2, ww + 0.14, { colors: S.bloom, ramp: i % 2 ? 'box' : 'moss' }); }
      k.at(0, 0, 0.09, 0, () => k.door(narrow ? 0.25 * w : 0, narrow ? 0.74 : 0.84, 1.42, { color: i % 2 ? 0x7c3b2a : 0x2f6470, tone: S.tone }));
    }
  };
  k.at((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => {
    // A stone foot, a course of dressed stone on it, and four walls.
    k.body(-hw - 0.05, hw + 0.05, -hd - 0.05, hd + 0.05, 0, foot, { lean: 0.07 }); k.of('block'); { const q = narrow ? 0.25 * w : 0, g = (narrow ? 0.74 : 0.84) / 2 + 0.2; for (const [a, b2] of [[-hw - 0.12, q - g], [q + g, hw + 0.12]]) k.vary(INK.pale, 0.05).block((a + b2) / 2, foot + 0.02, hd + 0.04, b2 - a, 0.13, 0.16, { c: 0.035, faces: 'lrudf' }); }      // it stops at the door for (const e of [-1, 1]) if (seen(e < 0 ? 'w' : 'e')) k.vary(INK.pale, 0.05).block(e * (hw + 0.04), foot + 0.02, 0, 0.16, 0.13, d, { c: 0.035, faces: 'ud' + (e < 0 ? 'l' : 'r') });
    for (const [s, ry, L, r] of [['s', 0, w, hd], ['n', PI, w, hd], ['e', PI / 2, d, hw], ['w', -PI / 2, d, hw]]) k.at(sin(ry) * r, 0, cos(ry) * r, ry, () => wall(s, L));
    if (S.stone) for (const e of [-1, 1]) if (seen(e < 0 ? 'w' : 'e') || seen('s')) k.quoins(e * hw, hd, e, 1, foot + 0.09, h - 0.02);

    // The roof: steep at the ridge, flatter at the eaves, and sagging a little in the middle, like a saddle.
    const rows = round(hypot(D, rh) / 0.37), tiles = round((X1 - X0) / 0.46), at = (s, drop = 0) => (u, v) => [lerp(X0, X1, u), base + slope(v) + (0.1 * (u * 2 - 1) ** 2 - 0.05) * v - drop, s * D * (1 - v)];
    for (const s of [1, -1]) { k.of('roof').sheet(6, 5, at(s), (u, v) => [u * tiles + i * 31, v * rows, S.tone, 0.72 + 0.28 * v], s < 0); }
    k.of('beam', 0x35202c).flat([X0 + 0.04, base - 0.17, D - 0.08], [X1 - 0.04, base - 0.17, D - 0.08], [X1 - 0.04, base - 0.17, 0.08 - D], [X0 + 0.04, base - 0.17, 0.08 - D], [0, -1, 0], 0.5);
    // The roof has no underside of its own. A darker one hangs well below it, in the attic, and throws its shadow: any closer, and that would stripe the tiles.
    for (const s of [1, -1]) k.sheet(1, 4, (u, q) => { const v = lerp(0.02, 1, q); return [lerp(X0, X1, u), base + slope(v) - 0.34, s * D * (1 - v)]; }, null, s > 0);
    // Real tiles along the eaves, a row of half-round ones on the ridge, and boards up the gable ends.
    k.fine(() => { const tilt = atan2(at(1)(0, 0.16)[1] - base, D * 0.16), tw = (X1 - X0) / tiles; for (let j = 0; j < tiles; j++) { rind(k, S.tone, k.r(0.72, 1.12)); k.at(X0 + (j + 0.5) * tw, base + 0.035, D - 0.03, 0, () => k.cut([[-0.215, 0.2], [0.215, 0.2], [0.215, -0.02], [0.13, -0.12], [0, -0.165], [-0.13, -0.12], [-0.215, -0.02]], -0.03, 0.065, { c: 0.016, rim: (_, [, ny]) => ny < -0.1 }), -(PI / 2 - tilt)); } });
    // The trim is drawn but throws no shadow. It would fall a little apart from the roof's own, with a line of light between them.
    k.fine(() => {
    k.of('beam', S.wood).block((X0 + X1) / 2, base - 0.09, D - 0.06, X1 - X0, 0.17, 0.06, { c: 0, faces: 'lrdf' });
    const caps = round((X1 - X0) / 0.4), cw = (X1 - X0) / caps; for (let j = 0; j < caps; j++) { const [x, y] = at(1)((j + 0.5) / caps, 1); rind(k, S.tone, k.r(0.75, 1.1)); k.at(x - cw / 2 - 0.02, y - 0.05, 0, 0, () => k.turn(0, 0, 0, [[0.125, 0], [0.165, cw + 0.05], [0.13, cw + 0.055]], 6, { from: PI, arc: PI, hard: 0.4 }), k.r(-0.03, 0.03), -PI / 2 + k.r(-0.02, 0.02)); }
    for (const [e, x] of [[0, X0], [1, X1]]) { if (!seen(e ? 'e' : 'w')) continue; const l = []; for (let j = -4; j <= 4; j++) { const [, y, z] = at(j < 0 ? 1 : -1)(e, 1 - abs(j) / 4); l.push([y - 0.02, z]); } k.of('beam', S.wood).strip(l, x - 0.05, 0.1, 0.23); k.of('gold', INK.gold).turn(x, base + slope(1) + 0.1, 0, [[0.06, 0], [0.05, 0.06], [0.1, 0.13], [0.07, 0.22], [0, 0.32]], 6); }
    });
    if (seen('s') && i !== 0) k.lights(X0 + 0.1, X1 - 0.1, base - 0.2, D + 0.03);
    dormer(narrow ? 0.05 : -0.16 * w); chimney(narrow ? 0.3 * w : 0.3 * w, -d * 0.1);
  });
  // A little gabled window in the south slope.
  function dormer(x) {
    const z = D * 0.62, y = base + slope(0.38) - 0.14, a = 0.5, t = y + 0.82, g = 0.46; k.at(x, 0, z, 0, () => {
      k.of('plaster', S.lime).cut([[-a, y], [a, y], [a, t], [0, t + g], [-a, t]], -0.02, 0.05, { c: 0 }); for (const e of [-1, 1]) k.flat([e * a, y - 0.2, 0], [e * a, y - 0.2, -1.25], [e * a, t, -1.25], [e * a, t, 0], [e, 0, 0], 0.7);
      k.fine(() => { for (const e of [-1, 1]) bar(e * (a - 0.05), y, e * (a - 0.05), t, 0.12, 0.06); bar(-a, t, a, t, 0.12, 0.07); k.of('block').vary(INK.pale, 0.05).block(0, y + 0.05, 0.08, a * 2 + 0.16, 0.1, 0.16, { c: 0.025, faces: 'lruf' }); k.window(0, y + 0.45, 0.52, 0.52, { frame: S.wood, plain: true, z: 0.03 }); }); k.of('beam', 0x35202c).flat([-a - 0.12, t - 0.24, 0.16], [a + 0.12, t - 0.24, 0.16], [a + 0.12, t - 0.24, -1.4], [-a - 0.12, t - 0.24, -1.4], [0, -1, 0], 0.5);
      for (const s of [-1, 1]) { k.of('roof').sheet(2, 2, (u, v) => [s * (a + 0.2) * (1 - v), t - 0.1 + (g + 0.16) * v ** 1.15, 0.24 - 1.9 * u], (u, v) => [u * 4.2 + i * 7 + s * 9, v * 2 + 3, S.tone, 1], s < 0); k.of('beam').vary(S.wood, 0.1); const l = hypot(a + 0.2, g + 0.16); k.block(s * (a + 0.2) / 2, t - 0.09 + (g + 0.16) / 2, 0.25, l + 0.06, 0.15, 0.08, { c: 0.02, faces: 'udf', rz: -s * atan2(g + 0.16, a + 0.2) }); }
      k.of('gold', INK.gold).turn(0, t + g + 0.02, 0.25, [[0.045, 0], [0.075, 0.07], [0.05, 0.14], [0, 0.22]], 6);
    });
  }
  function chimney(x, z) {
    const y = base + slope(1 - abs(z) / D) - 0.3, t = min(h + rh + 0.36, 5.64); k.of('wall', INK.warm).body(x - 0.27, x + 0.27, z - 0.25, z + 0.25, y, t, { foot: 0.8, head: 1, color: INK.warm }); k.of('block'); k.vary(INK.stone, 0.05).block(x, t - 0.3, z, 0.62, 0.1, 0.58, { c: 0.025 }); k.vary(INK.pale, 0.05).block(x, t + 0.03, z, 0.72, 0.13, 0.68, { c: 0.035 });
    for (const e of [-1, 1]) k.of('rind').vary(INK.clay, 0.1).turn(x + e * 0.14, t + 0.09, z, [[0.09, 0], [0.105, 0.03], [0.08, 0.18], [0.1, 0.22], [0.1, 0.25], [0.065, 0.25], [0.06, 0.16]], 7, { hard: 0.5 });
  }
  // Ivy up the corner of a few, in the wall's own frame.
  if (i === 1) k.at((x0 + x1) / 2, 0, z1, 0, () => ivy(k, -hw - 0.02, 0.1, 0.75, h - 0.1, 62)); if (i === 1 || i === 4 || i === 6) k.at(i === 1 ? x1 : x0, 0, (z0 + z1) / 2, i === 1 ? PI / 2 : -PI / 2, () => ivy(k, i === 1 ? hd - 1.5 : -hd, 0.1, 1.5, h - 0.2, 110, { blossoms: i === 4 ? 9 : 0 }));
  const edges = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, d)), new T.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.6 })); edges.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); edges.visible = false;
  return { box: new T.Box3(new T.Vector3(x0, 0, z0), new T.Vector3(x1, h + rh * 0.8, z1)), edges, o: 1 };
}

// ---------- walls and beds ----------
// A raised bed or terrace: laid stone, a foot, and coping round the top. In it is soil, or flagstones between paved[0] and paved[1].
function terrace(k, x0, x1, z0, z1, h, { paved = null, piers = [], top = 'ball', bed = true } = {}) {
  k.body(x0, x1, z0, z1, 0, h, { lean: 0.03, foot: 0.5, head: 0.7 }); const e = 0.07, y = h - 0.03, Z0 = z0 + 0.16, Z1 = z1 - 0.16; k.of('block');
  k.vary(INK.stone, 0.05).block((x0 + x1) / 2, 0.08, z1 + 0.03, x1 - x0 + 0.2, 0.16, 0.14, { c: 0.045, faces: 'lruf', foot: 0.5 }); for (const s of [-1, 1]) k.vary(INK.stone, 0.05).block(s < 0 ? x0 - 0.03 : x1 + 0.03, 0.08, (z0 + z1) / 2, 0.14, 0.16, z1 - z0 + 0.06, { c: 0.045, faces: s < 0 ? 'lu' : 'ru', foot: 0.5 });
  k.coping(x0 - e, Z1, x1 + e, Z1, y); k.coping(x0 - e, Z0, x1 + e, Z0, y, { len: 0.8 }); k.coping(x0 + 0.16, Z1 - 0.23, x0 + 0.16, Z0 + 0.23, y); k.coping(x1 - 0.16, Z1 - 0.23, x1 - 0.16, Z0 + 0.23, y);
  if (bed) { const a = paved ? paved[1] : x0 + 0.34; k.of('soil', INK.soil).sheet(5, 4, (u, v) => [lerp(a, x1 - 0.34, u), y + 0.02 + 0.1 * sin(PI * u) * sin(PI * v) + 0.02 * sin(u * 17 + v * 11), lerp(z1 - 0.34, z0 + 0.34, v)]); }
  if (paved) { const [a, b] = paved; k.of('flag', INK.warm).flat([a, y + 0.1, z1 - 0.3], [b, y + 0.1, z1 - 0.3], [b, y + 0.1, z0 + 0.3], [a, y + 0.1, z0 + 0.3], [0, 1, 0]); if (b < x1 - 0.5) k.of('block').vary(INK.stone, 0.05).block(b, y + 0.06, (z0 + z1) / 2, 0.16, 0.13, z1 - z0 - 0.8, { c: 0.03, faces: 'lru' }); }
  for (const [x, z] of piers) k.pier(x, z, 0.46, h + 0.16, top);
}
// A plain low wall with coping.
function low(k, x0, x1, z0, z1, h, len = 0.8) {
  k.body(x0, x1, z0, z1, 0, h, { lean: 0.04, foot: 0.5, head: 0.7 }); const long = x1 - x0 > z1 - z0, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, w = min(x1 - x0, z1 - z0) + 0.18; if (long) k.coping(x0 - 0.08, zm, x1 + 0.08, zm, h - 0.02, { w, len }); else k.coping(xm, z1 + 0.08, xm, z0 - 0.08, h - 0.02, { w, len });
}
// The town wall, seen from inside, its middle on the x axis: battered foot, a moulding on brackets, a walk along the top and battlements with sloping caps.
function rampart(k, x0, x1, h, { step = 1.3, brackets = 0.66, piers = [], slits = [] } = {}) {
  const f = 0.65, L = x1 - x0, xm = (x0 + x1) / 2, n = round(L / step); k.body(x0, x1, -f, f, 0, h, { lean: 0.16, foot: 0.45, head: 0.75, sides: 'lrf' }); k.of('flag', INK.stone).flat([x0, h, f], [x1, h, f], [x1, h, -f], [x0, h, -f], [0, 1, 0], 0.85); k.of('block');
  k.vary(INK.pale, 0.04).block(xm, h - 0.2, f + 0.07, L, 0.15, 0.26, { c: 0.04, faces: 'lrudf' }); k.vary(INK.stone, 0.04).block(xm, h - 0.03, f + 0.02, L, 0.2, 0.16, { c: 0.03, faces: 'lruf' }); k.fine(() => { for (let x = x0 + brackets / 2; x < x1; x += brackets) k.vary(INK.stone, 0.1).block(x, h - 0.38, f + 0.06, 0.2, 0.22, 0.2, { c: 0.04, faces: 'lrdf' }); });
  for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * L / n, t = k.r(-0.03, 0.03); k.vary(INK.stone, 0.1).block(x, h + 0.25, f - 0.12, L / n * 0.58, 0.5, 0.4, { c: 0.04, faces: 'lrbf' }); k.vary(INK.pale, 0.08).block(x, h + 0.54, f - 0.12, L / n * 0.7, 0.13, 0.54, { c: 0.05, faces: 'lrudbf', rz: t }); }
  for (const x of piers) { k.of('block'); k.of('wall', INK.stone).at(x, 0, f, PI / 2, () => k.cut([[-0.62, 0], [0.05, 0], [0.05, h - 0.5], [-0.12, h - 0.5], [-0.3, h - 1.1], [-0.62, 0.5]], -0.36, 0.72, { c: 0.05, back: true })); }
  k.fine(() => { for (const x of slits) { k.of('plain', 0x0b0614).block(x, h * 0.52, f + 0.02, 0.13, 0.9, 0.05, { c: 0, faces: 'f' }); k.of('block'); for (const s of [-1, 1]) for (const [y, l] of [[-0.3, 0.2], [0, 0.14], [0.3, 0.2]]) k.vary(INK.pale, 0.07).block(x + s * (0.065 + l / 2), h * 0.52 + y, f + 0.03, l, 0.29, 0.1, { c: 0.02, faces: 'lruf' }); k.vary(INK.pale, 0.05).block(x, h * 0.52 + 0.54, f + 0.04, 0.5, 0.17, 0.12, { c: 0.03, faces: 'lrudf' }); } });
}

// ---------- the gate ----------
// A cat of pale stone, sitting up straight with its tail round its feet. Its eyes are lit.
function watchcat(k) {
  k.of('block', 0xc4b3d2).turn(0, 0, 0, [[0.25, 0], [0.28, 0.1], [0.22, 0.32], [0.14, 0.5], [0.12, 0.56]], 9, { hard: 0.2, foot: 0.7 }).turn(0, 0.5, 0.03, [[0, 0], [0.13, 0.03], [0.19, 0.13], [0.17, 0.24], [0.09, 0.31], [0, 0.33]], 9, { hard: 0.2 }); for (const e of [-1, 1]) k.pipe([[e * 0.1, 0, 0.24], [e * 0.08, 0.2, 0.19], [e * 0.06, 0.42, 0.08]], [0.07, 0.055, 0.05], 5).cut([[e * 0.18, 0.7], [e * 0.17, 1.0], [e * 0.03, 0.8]], -0.02, 0.07, { c: 0.015, back: true });
  k.pipe([[0.2, 0.05, -0.12], [0.32, 0.05, 0.06], [0.24, 0.05, 0.25], [0.04, 0.05, 0.31]], [0.06, 0.055, 0.05, 0.03], 5); k.fine(() => { k.of('gold', INK.gold).turn(0, 0.49, 0.01, [[0.13, 0], [0.155, 0.03], [0.13, 0.06]], 9, { hard: 2 }); k.of('glass').c.setRGB(1.95, 1.8, 1.2); for (const e of [-1, 1]) k.block(e * 0.075, 0.66, 0.195, 0.05, 0.045, 0.02, { c: 0, faces: 'f', low: 1, high: 1 }); });
}
const glowing = (k, fn) => { const b = k.b; b.lit = true; b.of('glass'); fn(b); b.lit = false; b.of('plain'); };
function gate(k) {
  for (const s of [-1, 1]) k.at(s * 4.7, 0, -18, 0, () => {
    // A round tower: battered foot, laid stone, two mouldings, a ring of brackets, and a tall hat of cheese that kicks out at the brim.
    k.of('block', INK.stone).turn(0, 0, 0, [[1.98, 0], [1.94, 0.26], [1.7, 0.42]], 18, { foot: 0.45 }); k.of('drum', INK.stone).turn(0, 0, 0, [[1.72, 0.4], [1.52, 2.6], [1.5, 5.5]], 18, { low: 0.94, high: 1.04, foot: 0.7 });
    k.of('block', INK.pale).turn(0, 0, 0, [[1.5, 3.52], [1.63, 3.57], [1.63, 3.68], [1.5, 3.74]], 18, { hard: 0.9 }).turn(0, 0, 0, [[1.5, 5.18], [1.78, 5.3], [1.78, 5.5], [1.4, 5.56]], 18, { hard: 0.9 });
    for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; if (cos(a) < -0.4) continue; k.of('block').vary(INK.stone, 0.1).block(sin(a) * 1.62, 5.02, cos(a) * 1.62, 0.24, 0.32, 0.28, { c: 0.045, faces: 'lrdf', ry: a }); }
    const R = 2.12, hat = v => [R * (1 - v) ** 1.22, 5.5 + 3.2 * v]; k.of('roof').sheet(18, 6, (u, v) => { const [r, y] = hat(v), a = u * PI * 2; return [r * sin(a), y, r * cos(a)]; }, (u, v) => [u * 26, v * 9, 0.18, 0.75 + 0.25 * v]); k.of('beam', 0x35202c).turn(0, 0, 0, [[R - 0.02, 5.48], [1.4, 5.5]], 14, { low: 0.8, high: 0.8 });
    for (let i = 0; i < 26; i++) { const a = (i + 0.5) / 26 * PI * 2; if (cos(a) < -0.5) continue; rind(k, 0.18, k.r(0.7, 1.1)); k.at(sin(a) * (R - 0.03), 5.53, cos(a) * (R - 0.03), a, () => k.cut([[-0.24, 0.18], [0.24, 0.18], [0.23, -0.02], [0, -0.16], [-0.23, -0.02]], -0.03, 0.07, { c: 0.016, rim: (_, [, ny]) => ny < -0.1 }), -1.05); }
    k.of('gold', INK.gold).turn(0, 8.55, 0, [[0.13, 0], [0.09, 0.1], [0.17, 0.2], [0.19, 0.3], [0.1, 0.42], [0.04, 0.5], [0.025, 0.78], [0, 0.82]], 8); k.of('cloth', INK.teal).sheet(4, 1, (u, v) => [s * (0.03 + u * 0.72), 9.0 + (v * 0.34 - 0.02) * (1 - u * 0.75) - 0.1 * u, 0.12 * sin(u * 6)], null, s < 0); k.sheet(4, 1, (u, v) => [s * (0.03 + u * 0.72), 9.0 + (v * 0.34 - 0.02) * (1 - u * 0.75) - 0.1 * u, 0.12 * sin(u * 6) - 0.01], null, s > 0);
    k.at(0, 0, 1.5, 0, () => k.window(0, 4.42, 0.56, 0.86, { stone: true, frame: 0x55313a, shut: [0, 0] })); k.of('beam', INK.oak).pipe([[-0.66, 3.32, 1.72], [0.66, 3.32, 1.72]], 0.035, 5); k.of('gold', INK.gold); for (const e of [-1, 1]) k.turn(e * 0.68, 3.27, 1.72, [[0, 0], [0.06, 0.05], [0, 0.1]], 6);
    k.at(0, 0, 0, s < 0 ? 0.55 : -0.55, () => k.at(0, 0, 1.68, 0, () => ivy(k, -0.75, 0.15, 1.5, 2.6, 90, { z: 0.02 })));
  });
  // The arch: wedge stones over the road, a second ring round them, and a keystone with the town's cheese on it.
  const A = 3.12, B = 2.14, Y = 2.62, n = 15, at = (i, r, q = 1) => { const a = PI * (1 - i / n); return [cos(a) * (A + r), Y + sin(a) * (B + r * q)]; }, zf = -17.12, dp = 1.9;
  k.of('block'); for (let i = 0; i < n; i++) { const key = i === 7, g = 0.045, t = key ? 1.02 : i % 2 ? 0.74 : 0.84; k.vary(key ? INK.pale : i % 2 ? INK.stone : INK.pale, 0.08); const a = at(i + g, 0), b2 = at(i + 1 - g, 0), c = at(i + 1 - g, t), d = at(i + g, t); k.cut([a, b2, c, d], zf - dp - (key ? 0.05 : 0), dp + (key ? 0.2 : i % 2 ? 0 : 0.05), { c: 0.05 }); }
  // Jambs under it, course by course.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const l = i % 2 ? 0.62 : 0.84, h = Y / 6; k.of('block').vary(i % 2 ? INK.stone : INK.pale, 0.08).block(s * (A + l / 2 - 0.02), (i + 0.5) * h, zf - dp / 2 + 0.03, l, h - 0.02, dp, { c: 0.045, faces: 'ud' + (s > 0 ? 'l' : 'r') + 'fb', foot: i ? 1 : 0.6 }); }
  // The wall over the arch, up to a walk between the towers.
  const T1 = 6.0; k.of('wall', INK.stone); for (let i = 0; i < n; i++) { const [ax, ay] = at(i, 0.7), [bx, by] = at(i + 1, 0.7); if (abs(ax + bx) / 2 > 3.6) continue; k.flat([ax, ay, zf - 0.1], [bx, by, zf - 0.1], [bx, T1, zf - 0.1], [ax, T1, zf - 0.1], [0, 0, 1], [0.8, 0.8, 1, 1]); }
  k.of('flag', INK.stone).flat([-3.6, T1, zf], [3.6, T1, zf], [3.6, T1, zf - 1.6], [-3.6, T1, zf - 1.6], [0, 1, 0]); k.of('block'); k.vary(INK.pale, 0.03).block(0, T1 - 0.02, zf - 0.02, 6.9, 0.18, 0.34, { c: 0.045, faces: 'udf' }); for (let i = 0; i < 11; i++) k.vary(INK.stone, 0.1).block((i - 5) * 0.6, T1 - 0.22, zf, 0.2, 0.24, 0.24, { c: 0.04, faces: 'lrdf' });
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 1.08; if (i === 2 || i === 3) continue; k.vary(INK.stone, 0.08).block(x, T1 + 0.36, zf - 0.12, 0.68, 0.58, 0.4, { c: 0.045, faces: 'lrbf' }); k.vary(INK.pale, 0.06).block(x, T1 + 0.7, zf - 0.12, 0.82, 0.14, 0.54, { c: 0.05 }); }
  // Over the keystone: a great gilded wheel of cheese with a bite taken out, crowned, between two carved scrolls.
  k.at(0, T1 + 0.72, zf + 0.08, 0, () => {
    k.of('block', INK.pale).block(0, -0.5, -0.12, 2.1, 0.32, 0.5, { c: 0.06 }); k.at(0, 0.32, 0, 0, () => { k.of('gold', INK.gold).turn(0, -0.1, 0, [[0.86, 0], [0.94, 0.06], [0.94, 0.16], [0.86, 0.22], [0.78, 0.22]], 22, { hard: 0.5, low: 1 }); k.of('rind', 0xffb52e).turn(0, -0.1, 0, [[0.8, 0.2], [0, 0.25]], 22, { low: 1.1, high: 1.1 }); for (const [x, y, r] of [[-0.3, 0.2, 0.17], [0.32, 0.28, 0.13], [0.12, -0.28, 0.2], [-0.42, -0.24, 0.1], [0.5, -0.12, 0.1]]) { k.of('plain', 0x8a4310).turn(x, 0.15, -y, [[r, 0], [0, 0.002]], 11, { low: 1.25, high: 0.55 }); k.of('rind', 0xffc65c).turn(x, 0.14, -y, [[r * 1.22, 0], [r * 1.08, 0.028], [r * 0.96, 0.012]], 11, { hard: 0.2, low: 1, high: 1.1 }); } }, PI / 2);
    k.of('gold', INK.gold); for (const [x, h] of [[-0.42, 0.34], [-0.21, 0.46], [0, 0.6], [0.21, 0.46], [0.42, 0.34]]) { k.cut([[x - 0.12, 1.22], [x + 0.12, 1.22], [x, 1.22 + h]], 0, 0.1, { c: 0.02, back: true }); k.turn(x, 1.2 + h, 0.05, [[0, 0], [0.055, 0.05], [0, 0.11]], 6); } k.block(0, 1.2, 0.05, 1.1, 0.14, 0.16, { c: 0.03 }); k.of('wax', 0xe3173d).block(0, 1.2, 0.14, 0.12, 0.12, 0.06, { c: 0.02, rz: PI / 4 });
  });
  for (const s of [-1, 1]) k.at(s * 1.62, T1 + 0.77, zf - 0.1, s * -0.28, () => watchcat(k));
  // A portcullis, drawn up: only its teeth hang in the arch. Then the two doors, thrown open, and a lamp on a chain.
  k.of('iron', INK.iron); for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.66, top = Y + B * Math.sqrt(max(0, 1 - (x / A) ** 2)); k.pipe([[x, top + 0.2, zf - 1.2], [x, top - 0.78, zf - 1.2], [x, top - 1.0, zf - 1.2]], [0.05, 0.05, 0.005], 4); if (i < 8) for (const d of [0.25, 0.6]) { const x1 = x + 0.66, t1 = Y + B * Math.sqrt(max(0, 1 - (x1 / A) ** 2)); k.pipe([[x, top - d, zf - 1.2], [x1, t1 - d, zf - 1.2]], 0.035, 4); } }
  for (const s of [-1, 1]) k.at(s * 2.98, 0, -17.05, s * -PI / 2 + s * 0.12, () => {
    const W = 2.3, H = u => 3.0 - 0.95 * (u / W) ** 2, X = u => -s * u; for (let i = 0; i < 7; i++) { const a = W * i / 7 + 0.01, c = W * (i + 1) / 7 - 0.01; k.of('post').vary(0x7a4030, 0.14).cut([[X(a), 0.08], [X(c), 0.08], [X(c), H(c)], [X(a), H(a)]], -0.09, 0.18, { c: 0.018, back: true }); }
    k.of('iron', INK.iron); for (const y of [0.5, 1.35, 2.2]) { k.block(X(W / 2 - 0.05), y, 0.1, W * 0.94, 0.14, 0.05, { c: 0.015, faces: 'lrudf' }); k.of('gold', INK.gold); for (let j = 0; j < 4; j++) k.turn(X(0.3 + j * 0.55), y - 0.04, 0.13, [[0, 0], [0.045, 0.04], [0, 0.08]], 5); k.of('iron', INK.iron); }
    k.of('gold', INK.gold).turn(X(W * 0.84), 1.62, 0.16, [[0.0, 0], [0.1, 0.05], [0.1, 0.09], [0, 0.14]], 8);
  });
  k.of('iron', INK.iron).pipe([[0, Y + B, zf - 0.55], [0, 4.1, zf - 0.55]], 0.02, 4).turn(0, 3.32, zf - 0.55, [[0.04, 0], [0.2, 0.06], [0.2, 0.1]], 6, { flat: true }).turn(0, 3.32, zf - 0.55, [[0.25, 0.56], [0.3, 0.6], [0.14, 0.76], [0.03, 0.82]], 6, { flat: true }); 
  k.fine(() => { for (let i = 0; i < 6; i++) { const q = i * PI / 3, s = sin(q), c = cos(q); k.pipe([[s * 0.17, 3.4, zf - 0.55 + c * 0.17], [s * 0.24, 3.9, zf - 0.55 + c * 0.24]], 0.018, 3); } k.of('gold', INK.gold).turn(0, 3.2, zf - 0.55, [[0, 0], [0.05, 0.06], [0.04, 0.12]], 6); k.of('glass').c.setRGB(1.95, 1.68, 1.26); k.turn(0, 3.4, zf - 0.55, [[0.13, 0], [0.2, 0.5]], 6, { low: 1, high: 1 }); });
}

// ---------- the clock tower, with Sir Tommy keeping watch ----------
function clock(k) {
  const a = 1.7; k.at(16, 0, 15.5, 0, () => {
    k.of('block').vary(INK.stone, 0.03).block(0, 0.22, 0, 3.9, 0.44, 3.9, { c: 0.08, faces: 'lruf', foot: 0.5 }); k.body(-a, a, -a, a, 0.4, 7.7, { lean: 0.12, foot: 0.6, head: 0.7, sides: 'lrf' }); k.of('block'); for (const s of [-1, 1]) k.quoins(s * a, a, s, 1, 0.44, 7.6, { h: 0.45, long: 0.8, short: 0.48, c: 0.04, proud: 0.07 }); k.quoins(-a, -a, -1, -1, 0.44, 7.6, { h: 0.6, long: 0.8, short: 0.48, c: 0.04, proud: 0.07 });
    k.of('block', INK.pale); k.block(0, 4.1, 0, 3.72, 0.17, 3.72, { c: 0.045, faces: 'lrudf' }).block(0, 7.72, 0, 3.9, 0.2, 3.9, { c: 0.05, faces: 'lrudf' }).block(0, 8.02, 0, 4.3, 0.42, 4.3, { c: 0.08, faces: 'lrudbf' }); for (const [ry] of [[0], [-PI / 2]]) k.at(0, 0, 0, ry, () => { for (let i = 0; i < 7; i++) k.vary(INK.stone, 0.08).block((i - 3) * 0.56, 7.5, a + 0.1, 0.22, 0.32, 0.26, { c: 0.045, faces: 'lrdf' }); });
    // Its two faces, over the square and over the street.
    for (const ry of [0, -PI / 2]) k.at(sin(ry) * a, 5.95, cos(ry) * a, ry, () => {
      k.at(0, 0, 0, 0, () => { k.of('block', INK.pale).turn(0, 0, 0, [[1.3, 0], [1.3, 0.12], [1.16, 0.17]], 24, { hard: 0.9 }); k.of('gold', INK.gold).turn(0, 0, 0, [[1.16, 0.16], [1.08, 0.2], [1.02, 0.14]], 24, { hard: 0.6 }); }, PI / 2);
      glowing(k, () => { const c = k.c.clone(); k.of('glass'); k.c.setRGB(1.95, 1.72, 1.34); k.at(0, 0, 0, 0, () => k.turn(0, 0, 0, [[1.04, 0.13], [0, 0.135]], 24, { low: 1, high: 1 }), PI / 2); k.c.copy(c); });
      k.fine(() => { k.of('iron', 0x24123a); for (let i = 0; i < 12; i++) { const q = i * PI / 6; k.block(sin(q) * 0.84, cos(q) * 0.84, 0.16, i % 3 ? 0.05 : 0.1, i % 3 ? 0.14 : 0.24, 0.03, { c: 0, faces: 'lrudf', rz: -q }); } for (const [q, l, t] of [[0.35, 0.72, 0.07], [-2.05, 0.5, 0.1]]) k.block(sin(q) * l * 0.42, cos(q) * l * 0.42, 0.2, t, l, 0.03, { c: 0, faces: 'lrudf', rz: -q }); k.of('gold', INK.gold).block(0, 0, 0.22, 0.16, 0.16, 0.05, { c: 0.02, rz: PI / 4 }); });
    });
    k.at(0, 0, a, 0, () => { k.window(0, 2.9, 0.6, 0.86, { stone: true, shut: [0, 0], frame: 0x55313a }); k.door(-0.0, 0.92, 1.5, { hood: false, color: 0x2f6470 }); }); k.at(-a, 0, 0, -PI / 2, () => { k.window(0, 2.5, 0.6, 0.86, { stone: true, shut: [0, 0], frame: 0x55313a }); ivy(k, 0.5, 0.2, 1.2, 2.6, 70); });
    // The open top: four piers, a rail, a bell, and a roof in four slopes.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.of('block'); k.vary(INK.stone, 0.05).block(sx * 1.62, 9.6, sz * 1.62, 0.5, 2.8, 0.5, { c: 0.06, faces: 'lrbf' }); k.vary(INK.pale, 0.05).block(sx * 1.62, 10.92, sz * 1.62, 0.66, 0.2, 0.66, { c: 0.05 }); k.block(sx * 1.62, 8.32, sz * 1.62, 0.64, 0.2, 0.64, { c: 0.05 }); }
    for (const [x, z, w, d] of [[0, 1.66, 2.8, 0.1], [-1.66, 0, 0.1, 2.8]]) { k.of('beam', INK.oak).block(x, 8.92, z, w, 0.1, d + 0.04, { c: 0.02 }); k.of('post', INK.oak); for (let i = 0; i < 6; i++) { const f = (i - 2.5) * 0.44; k.block(w > d ? f : x, 8.56, w > d ? z : f, 0.08, 0.66, 0.08, { c: 0, faces: 'lrbf' }); } }
    k.of('beam', INK.oak).block(0, 11.0, 0, 3.9, 0.22, 3.9, { c: 0.04, faces: 'lrdbf' }); k.of('brass', INK.brass).turn(0.45, 9.75, -0.3, [[0.5, 0], [0.42, 0.12], [0.3, 0.4], [0.26, 0.62], [0.12, 0.74], [0, 0.76]], 12); k.of('iron', INK.iron).pipe([[0.45, 10.4, -0.3], [0.45, 11, -0.3]], 0.03, 4);
    const E = 2.36; for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * PI / 2, () => { const f = v => E * (1 - v) ** 1.2; k.of('roof').sheet(3, 5, (u, v) => [(u * 2 - 1) * f(v), 11.05 + 1.95 * v, f(v)], (u, v) => [(u * 2 - 1) * f(v) / 0.44 + s * 13 + 40, v * 7, 0.35, 0.75 + 0.25 * v]); k.of('beam', 0x35202c).flat([-E, 11.02, E], [E, 11.02, E], [1.5, 11.04, 1.5], [-1.5, 11.04, 1.5], [0, -1, 0], 0.5); });
    k.of('gold', INK.gold).turn(0, 12.94, 0, [[0.12, 0], [0.08, 0.08], [0.15, 0.18], [0.09, 0.3], [0.03, 0.38], [0, 0.6]], 8);
  });
  const t = [15.2, 8.25, 15.6]; k.b.join(createCharacter('tommy').body, ...t); glowing(k, b => b.add(G.small, 0xffe48a, t[0] - 0.5, t[1] + 0.9, t[2] + 0.4, 0.16));
}

// ---------- the market, the stores and the rest of the street furniture ----------
// A wedge of cheese lying on its side, cut face up, with holes in it.
function wedge(k, x, y, z, r, h, ry, color = 0xffc64a) {
  k.at(x, y, z, ry, () => k.at(0, 0, 0, 0, () => { k.of('rind', color).cut([[0, 0], [r, -r * 0.36], [r * 1.07, 0], [r, r * 0.36]], 0, h, { c: 0.02 }); k.fine(() => { k.of('plain', 0xb06a12); for (const [u, v, q] of [[0.45, 0.02, 0.055], [0.72, 0.14, 0.07], [0.76, -0.14, 0.045]]) k.turn(u * r, 0, 0, [[0, 0]], 3); }); }, -PI / 2)); k.fine(() => { k.of('plain', 0xa8620f); for (const [u, v, q] of [[0.42, 0.02, 0.1], [0.74, 0.15, 0.13], [0.8, -0.14, 0.09]]) k.at(x, y + h + 0.004, z, ry, () => k.turn(u * r, 0, v * r, [[q * r, 0], [0, -0.012]], 7, { low: 1, high: 0.6 })); });
}
function stall(k) {
  k.at(-8.45, 0.86, 9.25, 0, () => {
    // The counter: boards, a moulded top and a lower shelf in front, where the camera can see what is for sale.
    k.of('post'); for (let i = 0; i < 9; i++) k.vary(INK.plank, 0.13).block((i - 4) * 0.295, 0.36, 0.98, 0.28, 0.72, 0.06, { c: 0.014, faces: 'lrf' }); for (const s of [-1, 1]) k.vary(INK.plank, 0.08).block(s * 1.32, 0.36, 0.45, 0.07, 0.72, 1.1, { c: 0.014, faces: 'lrf' });
    k.of('beam', 0x7a4a30).block(0, 0.75, 0.46, 2.82, 0.09, 1.2, { c: 0.028 }).block(0, 0.06, 1.0, 2.76, 0.12, 0.1, { c: 0.02, faces: 'lruf' }); k.of('cloth', INK.teal).flat([-0.62, 0.8, 0.1], [0.62, 0.8, 0.1], [0.62, 0.8, 1.07], [-0.62, 0.8, 1.07], [0, 1, 0]); for (let i = 0; i < 4; i++) k.paint(i % 2 ? INK.cream : INK.teal).cut([[-0.62 + i * 0.31, 0.8], [-0.31 + i * 0.31, 0.8], [-0.31 + i * 0.31, 0.58], [-0.465 + i * 0.31, 0.46], [-0.62 + i * 0.31, 0.58]], 1.07, 0.02, { c: 0 });
    k.wheel(-1.0, 0.8, 0.72, 0.29, 0.19); k.wheel(-1.02, 0.99, 0.7, 0.25, 0.17, { color: 0xffc24a, band: 0xb3202f }); wedge(k, -0.42, 0.81, 0.86, 0.42, 0.17, 0.35); k.wheel(0.2, 0.81, 0.62, 0.27, 0.2, { color: 0xb3202f, band: 0x7d1424 }); wedge(k, 0.44, 0.81, 0.98, 0.38, 0.15, 0.9, 0xffe08a); k.wheel(1.0, 0.8, 0.7, 0.3, 0.2, { color: 0xffd470, band: 0xe0801a }); k.wheel(0.98, 1.0, 0.7, 0.2, 0.16);
    // Four posts, and a striped awning that sags between them, with a scalloped edge.
    for (const s of [-1, 1]) for (const [z, h] of [[-0.85, 2.08], [0.42, 1.78]]) { k.of('post', INK.dark).turn(s * 1.36, 0, z, [[0.075, 0], [0.075, 0.18], [0.05, 0.24], [0.05, h - 0.12], [0.075, h - 0.06], [0.06, h]], 6, { hard: 0.5 }); k.of('gold', INK.gold).turn(s * 1.36, h, z, [[0.05, 0], [0.09, 0.07], [0.06, 0.15], [0, 0.2]], 6); }
    const n = 9, W = 3.1, at = (i, drop = 0) => (u, v) => [-W / 2 + (i + u) * W / n, 1.66 + 0.46 * v - 0.09 * sin(v * PI) - 0.05 * sin((i + u) / n * PI) - drop, 0.66 - 1.72 * v]; for (let i = 0; i < n; i++) { k.of('cloth', i % 2 ? INK.cream : INK.teal).sheet(1, 4, at(i)); k.sheet(1, 1, at(i, 0.03), null, true); const x = -W / 2 + i * W / n, w = W / n; k.at(0, 1.66 - 0.05 * sin((i + 0.5) / n * PI), 0.655, 0, () => k.cut([[x, 0.02], [x + w, 0.02], [x + w, -0.13], [x + w * 0.76, -0.21], [x + w / 2, -0.235], [x + w * 0.24, -0.21], [x, -0.13]], 0, 0.02, { c: 0 }), 0.08); }
    k.of('gilt', INK.gold).pipe([[-W / 2, 1.665, 0.67], [0, 1.615, 0.68], [W / 2, 1.665, 0.67]], 0.022, 4);
    // Hung from the front pole: small round cheeses in red and gold wax.
    for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.52; k.of('iron', INK.iron).pipe([[x, 1.5, 0.4], [x, 1.34, 0.4]], 0.01, 3); k.of(i % 2 ? 'wax' : 'rind', i % 2 ? 0xb3202f : INK.gold).turn(x, 1.1, 0.4, [[0, 0], [0.1, 0.05], [0.12, 0.13], [0.07, 0.22], [0.02, 0.25]], 7, { hard: 0.2 }); }
  });
  k.crate(-9.75, 0.86, 10.75, 0.5, 0.3); k.barrel(-6.85, 0.86, 10.45, 0.3, 0.62); k.wheel(-9.72, 1.36, 10.76, 0.23, 0.16); k.crate(-7.3, 0.86, 10.75, 0.42, -0.2, { color: 0x8a5636 });
}
function goods(k) {
  // On the terrace over the cellar: casks, crates and cheese put up to age.
  k.at(8.95, 0.86, 4.75, 0, () => { k.barrel(0, 0, 0, 0.44, 0.95); k.barrel(0.98, 0, 0.12, 0.44, 0.95, { hoop: 'iron' }); k.barrel(0.46, 0, -0.72, 0.4, 0.86); k.wheel(0.98, 0.95, 0.12, 0.34, 0.22); }); k.crate(11.6, 0.86, 4.7, 0.82, 0.12); k.crate(12.5, 0.86, 4.85, 0.66, -0.25, { color: 0x8a5636 }); k.crate(11.75, 1.68, 4.68, 0.56, 0.5, { color: 0x6d3f2c }); k.wheel(12.5, 1.52, 4.85, 0.3, 0.2);
  k.at(14.7, 0.86, 4.75, 0, () => { for (let i = 0; i < 3; i++) k.wheel(0, i * 0.3, 0, 0.5 - i * 0.03, 0.29, { color: [0xf8a220, 0xffbe45, 0xe88a18][i], turn: i }); k.barrel(1.15, 0, 0, 0.44, 0.95); k.barrel(1.95, 0, 0.25, 0.4, 0.86, { hoop: 'iron' }); });
  // Bait at the dead end of the cellar: a rack of great wheels against the wall.
  k.of('post'); for (const z of [-2.5, 0, 2.5]) for (const x of [16.45, 17.5]) k.vary(INK.oak, 0.1).block(x, 0.85, z, 0.14, 1.7, 0.14, { c: 0.02, faces: 'lrubf' }); k.of('beam'); for (const y of [0.14, 0.98]) for (const x of [16.6, 16.97, 17.34]) k.vary(INK.plank, 0.12).at(x, y, 0, PI / 2, () => k.block(0, 0, 0, 5.2, 0.07, 0.34, { c: 0.014, faces: 'lrubf' }));
  for (let i = 0; i < 4; i++) for (const [y, n] of [[0.18, 2], [1.02, 1 + i % 2]]) for (let j = 0; j < n; j++) k.wheel(16.95, y + j * 0.34, -1.9 + i * 1.26, 0.52 - j * 0.03, 0.32, { color: [0xf8a220, 0xffbe45, 0xe88a18, 0xffcf6a][(i + j) % 4], band: (i + j) % 3 ? 0xd9601a : 0xa3202f, turn: i + j });
  // Crates in the corners of the yard and the square.
  for (const [x, z, s, t] of [[-14.8, -15.8, 1, 0.2], [-13.7, -16.2, 0.8, -0.15], [7, -15.9, 1.1, 0.2], [6, -16.4, 0.8, 0.35], [11, 20.2, 0.9, 0.2], [-15, 19.8, 1, 0.1]]) k.crate(x, 0, z, s, t); k.crate(-14.75, 1, -15.85, 0.66, 0.7, { color: 0x8a5636 }); k.wheel(7, 1.1, -15.9, 0.42, 0.26); k.wheel(-15, 1, 19.8, 0.4, 0.25); k.barrel(-15.05, 0, -14.6, 0.4, 0.86);
  // The two cheese stores: market stands. A deck of planks on a stone kerb with low sides, a shelf of small cheeses along the back, and a sign on an iron arm.
  for (const [x, z] of STORES) k.at(x, 0, z, 0, () => {
    const o = Math.sign(x), hole = (u, v, w, q) => k.of('plain', 0x8a4310).at(u, v, w, 0, () => k.turn(0, 0, 0, [[q, 0], [0, 0.002]], 8, { low: 1.2, high: 0.5 }), PI / 2);
    k.of('block'); for (const e of [-1, 1]) { for (let i = 0; i < 5; i++) k.vary(i % 2 ? INK.stone : INK.pale, 0.07).block(-1.4 + i * 0.7, 0.1, e * 1.13, 0.68, 0.2, 0.3, { c: 0.03, faces: e > 0 ? 'lrubf' : 'lrub', foot: 0.6 }); for (let i = 0; i < 3; i++) k.vary(i % 2 ? INK.pale : INK.stone, 0.07).block(e * 1.63, 0.1, (i - 1) * 0.66, 0.28, 0.2, 0.64, { c: 0.03, faces: 'lru', foot: 0.6 }); }
    k.of('beam'); for (let i = 0; i < 8; i++) k.vary(INK.plank, 0.14).block(-1.42 + i * 0.406, 0.235, 0, 0.386, 0.09, 2.3, { c: 0.018, faces: 'lrubf' });
    for (const sx of [-1, 1]) { k.of('beam').vary(INK.oak, 0.08).block(sx * 1.66, 0.45, 0, 0.09, 0.26, 2.1, { c: 0.025, faces: 'lru' }); for (const sz of [-1, 1]) { k.of('post').vary(INK.oak, 0.08).block(sx * 1.66, 0.42, sz * 1.13, 0.18, 0.6, 0.18, { c: 0.028, faces: 'lrubf' }); k.fine(() => k.of('gilt', INK.gold).turn(sx * 1.66, 0.72, sz * 1.13, [[0.07, 0], [0.1, 0.05], [0.06, 0.12], [0, 0.16]], 7)); } }
    // The shelf, a scalloped cloth hung over its edge, and what is on it.
    k.of('beam').vary(INK.plank, 0.05).block(0, 0.62, -1.06, 3.16, 0.07, 0.4, { c: 0.016, faces: 'udbf' }); k.fine(() => { for (let i = 0; i < 9; i++) { const u = -1.4 + i * 0.35; k.of('cloth', i % 2 ? INK.cream : o < 0 ? INK.teal : INK.red).cut([[u - 0.172, 0.65], [u + 0.172, 0.65], [u + 0.172, 0.46], [u + 0.09, 0.39], [u, 0.365], [u - 0.09, 0.39], [u - 0.172, 0.46]], -0.862, 0.02, { c: 0.006 }); } });
    k.fine(() => { for (const [u, r, h, c, band] of [[-1.3, 0.17, 0.15, 0xf8a220, 0xd9601a], [-0.86, 0.13, 0.2, 0xffd77a, 0xa3202f], [0.02, 0.18, 0.13, 0xe88a18, 0x7a3a10], [0.46, 0.13, 0.12, 0xa82038, 0x8a1428], [1.32, 0.17, 0.17, 0xffbe45, 0xd9601a]]) k.wheel(u, 0.655, -1.06, r, h, { color: c, band, n: 10, turn: u }); k.wheel(0.02, 0.785, -1.06, 0.13, 0.12, { n: 10, color: 0xffcf6a, band: 0xd9601a });
      for (const [u, c] of [[-0.42, 0xffc53d], [0.9, 0xffd98a]]) { k.of('rind', c).at(u, 0.655, -1.0, 0.5, () => k.cut([[-0.2, 0], [0.18, 0], [0.18, 0.2]], -0.09, 0.18, { c: 0.018 })); } });
    // The sign: a wedge of gold cheese on a painted shield.
    const X = o * 1.66; k.of('iron', INK.iron).turn(X, 0.8, -1.13, [[0.055, 0], [0.04, 0.12], [0.034, 1.28], [0.05, 1.32]], 6); k.pipe([[X, 1.98, -1.13], [X - o * 0.3, 2.05, -1.13], [X - o * 0.95, 2.02, -1.13], [X - o * 1.03, 1.95, -1.13], [X - o * 0.97, 1.9, -1.13]], [0.03, 0.028, 0.024, 0.02, 0.012], 5); k.pipe([[X, 1.62, -1.13], [X - o * 0.14, 1.76, -1.13], [X - o * 0.36, 2.03, -1.13]], 0.018, 4); k.fine(() => k.of('gold', INK.gold).turn(X, 2.1, -1.13, [[0.05, 0], [0.08, 0.06], [0.03, 0.13], [0, 0.2]], 7));
    k.at(X - o * 0.58, 1.6, -1.13, 0, () => { k.of('beam', o < 0 ? 0x15606c : 0x7c1f30).cut([[-0.36, 0.3], [0.36, 0.3], [0.36, -0.08], [0.22, -0.28], [0, -0.38], [-0.22, -0.28], [-0.36, -0.08]], -0.03, 0.06, { c: 0.018, back: true }); k.fine(() => { k.of('iron', INK.iron); for (const e of [-1, 1]) k.block(e * 0.28, 0.36, 0, 0.02, 0.14, 0.02, { c: 0, faces: 'lrf' }); k.of('gilt', INK.gold).cut([[-0.26, -0.12], [0.26, -0.12], [0.26, -0.03], [0.1, 0.2]], 0.03, 0.045, { c: 0.014 }); hole(0.02, -0.02, 0.078, 0.05); hole(0.14, 0.07, 0.078, 0.034); hole(0.18, -0.06, 0.078, 0.026); }); });
  });
  // The stand for the Great Wheel: two round steps, an inlaid ring, and carved chocks that hold it, turned the way the wheel stands.
  k.at(HOME[0], 0, HOME[1], 0, () => {
    k.of('block', INK.stone).turn(0, 0, 0, [[1.94, 0], [1.94, 0.09], [1.9, 0.12], [1.72, 0.12]], 24, { hard: 0.6, foot: 0.55 }); k.of('block', INK.pale).turn(0, 0, 0, [[1.72, 0.11], [1.72, 0.2], [1.68, 0.235], [1.5, 0.24]], 24, { hard: 0.6, foot: 0.6 }); k.of('gilt', 0x8a5210).turn(0, 0, 0, [[1.5, 0.235], [1.48, 0.262], [1.32, 0.262], [1.3, 0.235]], 24, { hard: 0.5, low: 1 }); k.of('flag', INK.warm).turn(0, 0, 0, [[1.31, 0.238], [0, 0.24]], 24, { low: 1, high: 1 });
    k.of('gilt', INK.gold); for (let i = 0; i < 8; i++) { const a = i * PI / 4 + 0.6; k.at(0, 0.243, 0, a, () => k.flat([-0.12, 0, 0.72], [0, 0, 0.5], [0.12, 0, 0.72], [0, 0, 1.22], [0, 1, 0])); }
    k.at(0, 0, 0, 0.6, () => { for (const s of [-1, 1]) for (const x of [-0.27, 0.27]) k.of('beam').vary(INK.oak, 0.08).at(x, 0, 0, PI / 2, () => k.cut([[-s * 0.42, 0.24], [-s * 1.12, 0.24], [-s * 1.12, 0.42], [-s * 0.98, 0.66], [-s * 0.86, 0.6], [-s * 0.62, 0.36]], -0.09, 0.18, { c: 0.028, back: true })); });
    for (let i = 0; i < 8; i++) { const a = i * PI / 4 + 0.98; k.of('block').vary(INK.pale, 0.05).turn(sin(a) * 1.82, 0.1, cos(a) * 1.82, [[0.1, 0], [0.085, 0.05], [0.07, 0.24], [0.1, 0.29], [0.1, 0.34]], 6, { hard: 0.6 }); k.of('gold', INK.gold).turn(sin(a) * 1.82, 0.43, cos(a) * 1.82, [[0.05, 0], [0.09, 0.06], [0.06, 0.14], [0, 0.17]], 6); }
  });
}

function rest(b) {
  const k = new Kit(b, 4242);
  // Beds and terraces between the streets.
  terrace(k, -10.2, -6.7, -8, -4.6, 0.9, { piers: [[-6.88, -7.82]] }); terrace(k, -10.2, -3.4, 7.4, 11.3, 0.8, { paved: [-10, -6.75], piers: [[-3.6, 11.1], [-3.6, 7.6], [-10, 11.1]] }); terrace(k, 3.4, 6.7, 7.3, 11.3, 0.8, { piers: [[3.6, 11.1], [3.6, 7.5]] });
  terrace(k, -6.4, -3.2, -8, -6.6, 0.8, { piers: [[-3.4, -6.8]], top: 'cheese' }); terrace(k, 3.2, 7, -8, -6.6, 0.8, { piers: [[3.4, -6.8]], top: 'cheese' }); terrace(k, 7, 17.6, 3, 6.3, 0.8, { paved: [7.3, 17.3], bed: false, piers: [[7.2, 6.1]] });
  stall(k); goods(k); low(k, 17.6, 18.4, -3.2, 3.2, 2.2);
  for (const [x, z, ry, u, w, n, c] of [[-6.8, 11.33, 0, -1.6, 1.5, 34, 0], [-6.8, 11.33, 0, 1.2, 1.7, 40, 5], [-3.37, 9.35, PI / 2, -0.9, 1.5, 34, 0], [5.05, 11.33, 0, -0.95, 1.7, 40, 5], [3.37, 9.3, -PI / 2, -0.7, 1.5, 34, 0], [-4.8, -6.57, 0, -0.9, 1.4, 28, 4], [5.1, -6.57, 0, -0.5, 1.4, 28, 4], [-8.4, -4.57, 0, -0.8, 1.6, 30, 0]]) k.at(x, 0, z, ry, () => ivy(k, u, 0.24, w, 0.72, n, { down: true, z: 0.07, blossoms: c, color: 0xff9fc0 }));
  // Town walls.
  const cast = (x, z, ry, ...a) => k.at(x, 0, z, ry, () => rampart(k, ...a)); cast(0, -18.2, 0, -18, -3.4, 3.8, { piers: [-15.4, -9.75], slits: [-13.4, -6.9] }); cast(0, -18.2, 0, 3.4, 18, 3.8, { piers: [9.75, 15.4], slits: [6.9, 13.4] }); cast(-16.15, 1.8, PI / 2, -20, 20, 2.2, { step: 1.55, brackets: 1.1, piers: [-14, -7, 0, 7, 14] });
  low(k, 12.5, 13.2, 11.4, 21, 0.9); low(k, -16, 13, 21.4, 22, 0.6, 1.0); k.at(0, 0, 22.02, 0, () => { for (const [x, w2, n, c] of [[-14.2, 2.2, 44, 5], [-7, 1.7, 34, 0], [-2.2, 1.5, 30, 4], [3, 2.3, 46, 0], [10.2, 1.8, 36, 5]]) ivy(k, x, 0.3, w2, 0.8, n, { down: true, z: 0.08, blossoms: c, color: 0xffd9e6 }); }); for (const x of [-9.5, 0, 9.5]) k.pier(x, 21.7, 0.5, 0.9, 'ball'); k.at(-15.5, 0, 0, PI / 2, () => { ivy(k, -11.4, 0.1, 2.6, 2.1, 100); ivy(k, 1.6, 0.1, 2.2, 2.0, 80, { blossoms: 8 }); ivy(k, 9.8, 0.1, 2.4, 2.0, 80); }); k.at(0, 0, -17.55, 0, () => { ivy(k, -14.9, 0.1, 2.4, 3.2, 120); ivy(k, -7.4, 0.1, 1.3, 2.6, 60); ivy(k, 6.2, 0.1, 1.6, 2.8, 80); });
  gate(k); clock(k); for (const [x, z, out] of LAMPS) k.lantern(x, LAMP_Y, z, out || 0);
  // Rods for the banners, crooked poles for the invaders' own.
  for (const [x, y, z, s, cat] of FLAGS) { if (!cat) { if (abs(x) > 5) { k.of('beam', INK.oak).pipe([[x - 0.72 * s, y + 0.02, z + 0.02], [x + 0.72 * s, y + 0.02, z + 0.02]], 0.035, 5); k.of('gold', INK.gold); for (const e of [-1, 1]) k.turn(x + e * 0.74 * s, y - 0.04, z + 0.02, [[0, 0], [0.065, 0.06], [0, 0.12]], 6); } continue; } const e = x < 0 ? -1 : 1; k.of('post', INK.dark).pipe([[x + e * 0.8, 0, z - 0.06], [x + e * 0.88, 1.6, z - 0.06], [x + e * 0.76, 3.9, z - 0.06]], [0.09, 0.07, 0.05], 5); k.pipe([[x + e * 0.95, y + 0.04, z - 0.03], [x - e * 0.75, y + 0.05, z - 0.03]], 0.04, 4); k.of('iron', INK.iron).turn(x + e * 0.76, 3.85, z - 0.06, [[0.07, 0], [0.1, 0.08], [0, 0.42]], 5); }
  for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1; fir(k, s * (6 + (i * 5.3) % 40), -24 - (i * 7.7) % 40, 3.4 + (i % 4) * 1.05, 1.55); }
  // Some stand close under the walls, for whoever looks out over them from the alley or the cellar.
  for (const [x, z, h] of [[-19.4, -13, 3.9], [-21.6, -8.6, 3.3], [-19.7, -3.4, 3.5], [-22.4, 0.6, 4], [-20, 5.4, 3.2], [-21.8, 10.2, 3.8], [-19.6, 15.6, 3.4], [20.8, -6.4, 3.8], [22.6, -1.6, 3.3], [20.6, 2.6, 3.6], [22.4, 7.6, 3.9], [20.9, 13, 3.3]]) fir(k, x, z, h, 1.35);
  return b;
}

export class Town {
  // paint: the material for everything here.
  constructor(scene, paint) {
    const still = this.still = new Fixed();
    // What fadeFor() in world.js thins out: the box to test, the outline that shows instead, and the house on its own.
    this.fade = HOUSES.map((spec, i) => { const b = new Builder(), f = house(b, ...spec, i); f.piece = still.add(b); scene.add(f.edges); return f; });
    const others = still.add(rest(new Builder())), land = new Builder(); new Kit(land).of('wild', 0x26493c).flat([-350, -0.06, 150], [350, -0.06, 150], [350, -0.06, -270], [-350, -0.06, -270], [0, 1, 0]); still.add(land, { casts: false });      // the land all round
    // Houses from north to south, the land, then all the rest from south to north: what is too far up the picture to be seen is then at both ends.
    trim(still.build(scene, 'town', paint)); inSight(still, [...HOUSES.map((h, i) => [this.fade[i].piece, h[2] + h[3]]).sort((a, b) => a[1] - b[1]).map(([i]) => [i, 0]), [others + 1, 0], [others, -1]]);
    this.fade.forEach((f, i) => { const mat = town(), m = f.ghost = new T.Mesh(still.piece(f.piece), mat); f.mats = [mat]; m.name = `house ${i}, see-through`; m.receiveShadow = true; m.visible = false; scene.add(m); });
    this.banners = banners(); this.textures = [this.banners.material.map]; scene.add(this.banners);
  }
}
