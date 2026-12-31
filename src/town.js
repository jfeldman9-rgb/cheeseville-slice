// The buildings and everything else that stands still: houses, walls, gate, clock tower, stall, lantern posts, trees and banners, put together from kit.js.
// All of it is one mesh (see Fixed in batch.js). A house that turns see-through steps out of it and is drawn on its own until it is back.
//
// What the camera can never see is built plainly or left out: it always looks north, so backs of houses are bare. Nothing here may be taller than TALL in view.js allows.
import * as T from 'three';
import { Builder, G } from './geom.js';
import { town } from './paint.js';
import { banner } from './mat-town.js';
import { Fixed, cacheOrder } from './batch.js';
import { Kit, SKIN, INK, trim, inSight } from './kit.js';
import { ivy, planting, fir, gnarl } from './foliage.js';
import { createCharacter } from './characters.js';
import { DIALS, BRAZIERS } from './props.js';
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
// Strings of pennants and warm little bulbs, from [x, y, z] to [x, y, z], sagging by so much between them. They hang along Main Street and over its side lanes, never across the view up to the Gate,
// above everybody's head and lower than the high camera's near limit, 4.6 m.
const GARLANDS = [
  [[-6.42, 3.2, 6.66], [-3.65, 3.2, 7.02], 0.3], [[-3.65, 3.2, 7.02], [-3.6, 3.2, 11.88], 0.42], [[-6.3, 3.2, 1.75], [-6.3, 3.2, 6.6], 0.34], [[-6.3, 2.95, -4.05], [-6.3, 3.15, -0.14], 0.3],
  [[6.72, 2.75, 7.2], [3.65, 3.2, 7.02], 0.3], [[3.65, 3.2, 7.02], [3.5, 3.2, 11.88], 0.42], [[6.9, 3.2, 2.93], [6.9, 3.2, -2.93], 0.45], [[6.92, 3, -7.85], [6.92, 3, -3.3], 0.34], [[-10, 3.2, 11.72], [-9.5, 3.2, 16.38], 0.42], [[9.5, 3.2, 16.38], [11.6, 3.2, 12.22], 0.42],
];
function garland([a, b, sag], put, idx) {
  const l = hypot(b[0] - a[0], b[2] - a[2]), n = round(l / 0.46), tx = (b[0] - a[0]) / l, tz = (b[2] - a[2]) / l, side = [-tz, 0.25, tx], at = f => [lerp(a[0], b[0], f), lerp(a[1], b[1], f) - sag * 4 * f * (1 - f), lerp(a[2], b[2], f)]; let last = null;
  for (let i = 0; i <= n; i++) {
    const [x, y, z] = at(i / n), now = [put(x, y + 0.011, z, side, 0, 90, 4), put(x, y - 0.011, z, side, 0, 90, 4)]; if (last) idx.push(last[0], last[1], now[0], now[0], last[1], now[1]); last = now; if (i === n) break;
    // Between two knots of the cord hangs a pennant; under every other knot a bulb.
    const [x0, y0, z0] = at((i + 0.16) / n), [x1, y1, z1] = at((i + 0.84) / n), hue = i % 4; idx.push(put(x0, y0, z0, side, 0, 90, hue), put((x0 + x1) / 2, (y0 + y1) / 2 - 0.3, (z0 + z1) / 2, side, 0.75, 90, hue), put(x1, y1, z1, side, 0, 90, hue));
    if (i && !Kit.rich) for (const [u, w] of [[0.05, 0], [0, 0.05]]) { const hot = i % 3 ? 1 : 2, q = [[0, 0.02, 0], [u, -0.05, w], [0, -0.13, 0], [-u, -0.05, -w]].map(([a, c, d]) => put(x + a, y + c, z + d, [0, 0, 1], 0, 255, hot)); idx.push(q[0], q[3], q[2], q[0], q[2], q[1]); }          // two crossed squares will do on a phone
    else if (i) { const r = 0.045, p = [[0, 0.02, 0], [r, -0.05, 0], [0, -0.05, r], [-r, -0.05, 0], [0, -0.05, -r], [0, -0.13, 0]].map(([u, v, w]) => put(x + u, y + v, z + w, [0, 0, 1], 0, 255, i % 3 ? 1 : 2)); for (let j = 1; j < 5; j++) { const k = j % 4 + 1; idx.push(p[0], p[j], p[k], p[5], p[k], p[j]); } }
  }
}
function banners() {
  const c = document.createElement('canvas'); c.width = c.height = 384; const g = c.getContext('2d'); g.scale(1.5, 1.5);
  // The cat side is painted back to front, so that the same gold edge is on both sides of the join and neither shows a line of the other.
  for (const cat of [false, true]) { g.save(); g.beginPath(); g.rect(cat ? 128 : 0, 0, 128, 256); g.clip(); if (cat) { g.translate(256, 0); g.scale(-1, 1); } crest(g, cat); g.restore(); }
  // Cut to shape, so nothing has to be see-through, and woven fine enough to swing.
  const pos = [], uv = [], nor = [], hang = [], idx = [], NX = 4, NY = 7;
  for (const [x, y, z, k, cat] of FLAGS) { const at = pos.length / 3; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const u = i / NX, v = j / NY * (0.82 + 0.172 * (1 - abs(u * 2 - 1))); pos.push(x + (u - 0.5) * 1.2 * k, y - v * 2.4 * k, z); nor.push(0.25 * sin(u * 9), 0, 1); uv.push(cat ? 1 - u / 2 : u / 2, 1 - v); hang.push(v); if (i < NX && j < NY) { const a = at + j * (NX + 1) + i; idx.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); } } }
  const look = Array.from({ length: pos.length / 3 }, () => [40, 40, 40, 255]).flat(); for (const g of GARLANDS) garland(g, (x, y, z, n, swing, kind, hue) => { pos.push(x, y, z); nor.push(...n); uv.push(0.02, 0.98); hang.push(swing); look.push(kind, hue * 51, 40, 255); return pos.length / 3 - 1; }, idx);
  const map = new T.CanvasTexture(c), geo = new T.BufferGeometry(); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; for (const [n, l, w] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['hang', hang, 1]]) geo.setAttribute(n, new T.Float32BufferAttribute(l, w)); geo.setIndex(idx);
  geo.setAttribute('look', new T.BufferAttribute(Uint8Array.from(look), 4, true)); const m = new T.Mesh(geo, banner(map, { side: T.DoubleSide })); m.name = 'banners'; m.receiveShadow = true; return m;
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

// The signs of the shops on Main Street and the yard: what is on the board, the board's colour, and the word a desktop has room for.
const SIGNS = { 0: ['wheel', 0x1d5f6c, 'CHEDDAR'], 1: ['bottle', 0x7c1f30, 'CIDER'], 2: ['leaf', 0x2f5a3a, 'HERBS'], 4: ['loaf', 0x23486e, 'BREAD'], 6: ['egg', 0x6a2b52, 'EGGS'] };
const EMBLEM = {
  wheel: [[-0.2, 0], [-0.14, -0.14], [0, -0.2], [0.14, -0.14], [0.2, 0], [0.02, 0.02], [0.1, 0.17], [-0.08, 0.19], [-0.17, 0.1]], bottle: [[-0.08, -0.2], [0.08, -0.2], [0.085, 0.02], [0.03, 0.09], [0.035, 0.21], [-0.035, 0.21], [-0.03, 0.09], [-0.085, 0.02]],
  leaf: [[0, -0.2], [0.12, -0.08], [0.13, 0.05], [0, 0.22], [-0.13, 0.05], [-0.12, -0.08]], loaf: [[-0.22, -0.11], [0.22, -0.11], [0.24, 0], [0.15, 0.12], [0, 0.15], [-0.15, 0.12], [-0.24, 0]], egg: [[-0.1, -0.13], [0.1, -0.13], [0.15, -0.02], [0.1, 0.13], [0, 0.2], [-0.1, 0.13], [-0.15, -0.02]],
};
// A hanging sign on a wall: a wrought-iron arm at (u, y) with a scroll under it, and a painted board on two short chains. out: 1 if the wall looks east, -1 if west, so that the painted side always faces south.
function hang(k, u, y, out, what, color, word) {
  k.at(u, y, 0, out * -PI / 2, () => k.fine(() => {
    const o = out, X = o * 0.62; k.of('iron', INK.iron).block(o * 0.09, -0.14, 0, 0.04, 0.5, 0.13, { c: 0, faces: 'lrbf' }).pipe([[o * 0.08, 0.02, 0], [o * 0.6, 0.06, 0], [o * 1.04, 0.02, 0], [o * 1.12, 0.09, 0], [o * 1.05, 0.13, 0]], [0.026, 0.024, 0.02, 0.016, 0.01], 4); k.pipe([[o * 0.08, -0.34, 0], [o * 0.2, -0.16, 0], [o * 0.36, -0.03, 0], [o * 0.44, -0.1, 0], [o * 0.37, -0.14, 0]], [0.02, 0.018, 0.016, 0.013, 0.008], 3);
    for (const e of [-0.24, 0.24]) k.pipe([[X + e, 0.04, 0], [X + e, -0.13, 0]], 0.011, 3); k.of('gold', INK.gold).turn(o * 1.09, 0.1, 0, [[0, -0.04], [0.045, 0], [0, 0.05]], 5);
    const board = e => [[-0.34 - e, 0.27 + e], [0.34 + e, 0.27 + e], [0.36 + e, -0.12], [0.2, -0.29 - e], [-0.2, -0.29 - e], [-0.36 - e, -0.12]]; k.at(X, -0.42, 0, 0, () => { k.of('gilt', 0xc98320).cut(board(0.035), -0.03, 0.05, { c: 0.012, back: true }); k.of('beam', color).cut(board(-0.015), 0.02, 0.016, { c: 0 }); const lift = Kit.rich ? 0.075 : 0; k.of('gilt', 0xffc04a); k.at(0, lift, 0, 0, () => k.cut(EMBLEM[what], 0.03, 0.04, { c: 0.012 })); if (Kit.rich) k.text(word, 0, -0.235, 0.03, 0.095, { d: 0.018 }); });
  }));
}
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
    if (gable) {
      // A shop front in the middle bays, as wide as the timbers allow, a striped awning over it, and at the south end a sign on an iron arm that reads up and down the street.
      const m = max(3, round(L / 1.35)), step = (L - 0.2) / m, y0 = foot + 0.27, y1 = foot + (h - foot) * 0.56 - 0.065, bays = m % 2 ? [m >> 1] : [m / 2 - 1, m / 2], u = j => -a + 0.09 + j * step; for (const j of bays) k.shop(u(j + 0.5), (y0 + y1) / 2, step - 0.17, y1 - y0, { frame: S.wood });
      k.fine(() => { const n = bays.length * 4, A = u(bays[0]) - 0.04, w1 = (u(bays.at(-1) + 1) + 0.04 - A) / n, top = y1 + 0.2, lip = [top - 0.2, s === 'w' && x1 < 0 ? 0.2 : 0.42];          // people walk close under the walls of the side alley, so there it hangs steep
        for (let j = 0; j < n; j++) { const l = A + j * w1, r = l + w1; k.of('cloth', j % 2 ? INK.cream : S.paint).flat([l, lip[0], lip[1]], [r, lip[0], lip[1]], [r, top, 0.08], [l, top, 0.08], [0, 0.86, 0.5], [1, 1, 0.8, 0.8]).flat([l, lip[0] - 0.1, lip[1]], [r, lip[0] - 0.1, lip[1]], [r, lip[0], lip[1]], [l, lip[0], lip[1]], [0, 0, 1]); k.t(k.v(l, lip[0] - 0.1, lip[1], 0, 0, 1), k.v((l + r) / 2, lip[0] - 0.17, lip[1], 0, 0, 1), k.v(r, lip[0] - 0.1, lip[1], 0, 0, 1)); }
        k.of('cloth', S.paint).paint(S.paint, 0.35).flat([A, lip[0] - 0.01, lip[1]], [A + n * w1, lip[0] - 0.01, lip[1]], [A + n * w1, top - 0.01, 0.08], [A, top - 0.01, 0.08], [0, -0.86, -0.5], 0.5); });
      // Where somebody may walk under it, it hangs further up the gable: Bella is 2.23 m tall, crown and all.
      const over = i === 0 || i === 6 || s === 'w' && x1 < 0; if (SIGNS[i]) hang(k, (s === 'w' ? 1 : -1) * (a - (over ? 1.3 : 0.42)), over ? 3.12 : min(h - 0.12, 2.92), s === 'w' ? -1 : 1, ...SIGNS[i]);
    }
    else {
      const wins = narrow ? [-0.25 * w] : [-0.27 * w, 0.27 * w], y = h * 0.62; for (const x of wins) { const ww = narrow ? 0.9 : 0.76; k.window(x, y, ww, 0.82, { frame: S.wood, shutters: S.paint, stone: S.stone, box: true, shop: true, shut: narrow ? [1, 1] : [x < 0 ? 1 : 0, x > 0 ? 1 : 0], wide: narrow ? 0.3 : 0.4 }); planting(k, x, y - 0.55, 0.2, ww + 0.14, { colors: S.bloom, ramp: i % 2 ? 'box' : 'moss' }); if (Kit.rich) ivy(k, x - ww * 0.42, y - 0.84, ww * 0.84, 0.3, 20, { down: true, z: 0.35, ramp: i % 2 ? 'ivy' : 'moss', blossoms: 5, color: S.bloom[0] }); }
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
      k.faint(() => k.of('gold', INK.gold).turn(0, t + g + 0.02, 0.25, [[0.045, 0], [0.075, 0.07], [0.05, 0.14], [0, 0.22]], 6));
    });
  }
  function chimney(x, z) {
    // Laid stone, a moulding, and a cap that stands on four corner stones. Between those the hearth glows.
    const y = base + slope(1 - abs(z) / D) - 0.3, t = min(h + rh + 0.56, 5.64); k.of('wall', INK.warm).body(x - 0.27, x + 0.27, z - 0.25, z + 0.25, y, t - 0.2, { foot: 0.8, head: 1, color: INK.warm }); k.of('block'); k.vary(INK.stone, 0.05).block(x, t - 0.24, z, 0.64, 0.1, 0.6, { c: 0.025 }); k.vary(INK.pale, 0.05).block(x, t + 0.03, z, 0.72, 0.13, 0.68, { c: 0.035 });
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) k.vary(INK.warm, 0.1).block(x + ex * 0.2, t - 0.11, z + ez * 0.18, 0.15, 0.17, 0.15, { c: 0, faces: 'lrbf' }); k.of('glass').c.setRGB(1.42, 1.13, 1.022); k.fine(() => k.block(x, t - 0.11, z, 0.36, 0.17, 0.32, { c: 0, faces: 'lrbf', low: 1, high: 1 }));
    k.faint(() => { for (const e of [-1, 1]) k.of('rind').vary(INK.clay, 0.1).turn(x + e * 0.14, t + 0.09, z, [[0.09, 0], [0.105, 0.03], [0.08, 0.18], [0.1, 0.22], [0.1, 0.25], [0.065, 0.25], [0.06, 0.16]], 7, { hard: 0.5 }); });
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

const glowing = (k, fn) => { const b = k.b; b.lit = true; b.of('glass'); fn(b); b.lit = false; b.of('plain'); };
// ---------- the town clock ----------
// A roof of rind tiles in four steep slopes over a box, a and b half its width and depth, that kicks out at the brim. Rolled tiles cover the hips.
function spire(k, a, b, y, rise, { tone = 0.35, id = 0, kick = 1.24, rows = 5 } = {}) {
  const f = v => (1 - v) ** kick; for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * PI / 2, () => { const [u0, v0] = s % 2 ? [b, a] : [a, b]; k.of('roof').sheet(3, rows, (u, v) => [(u * 2 - 1) * u0 * f(v), y + rise * v, v0 * f(v)], (u, v) => [(u * 2 - 1) * u0 * f(v) / 0.42 + s * 13 + id, v * hypot(rise, v0) / 0.36, tone, 0.72 + 0.28 * v]); });
  k.of('beam', 0x35202c).flat([-a, y - 0.02, b], [a, y - 0.02, b], [a, y - 0.02, -b], [-a, y - 0.02, -b], [0, -1, 0], 0.5);
  k.fine(() => { rind(k, tone, 1.15); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.pipe([0, 0.2, 0.45, 0.72, 0.97].map(v => [sx * a * f(v), y + 0.03 + rise * v, sz * b * f(v)]), [0.1, 0.085, 0.075, 0.065, 0.05], 4); });
}
// One face of the clock, on a wall at z = 0. R: radius of the glass. It says how much of the night is left: the outer ring is blue from VII to XII, with stars in it, and turns
// gold as it nears the sun on top. That is where both hands stand at dawn. The hands themselves move, so they are in props.js.
const GLASS = 0.16, NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];       // clocks write IIII, not IV
function dial(k, R) {
  const flat = fn => k.at(0, 0, 0, 0, fn, PI / 2), DARK = 0x2a1038, at = (h, r) => [sin(h * PI / 6) * r * R, cos(h * PI / 6) * r * R], n = Kit.rich ? 72 : 36;
  // One ring of the glass, painted by a rule: a is the hour, out is 0 at its inner rim and 1 at its outer one.
  const ring = (r0, r1, paint) => { k.of('glass'); let p = null; for (let i = 0; i <= n; i++) { const h = i / n * 12, q = [r0, r1].map((r, out) => { const c = paint(h, out); k.c.setRGB(1 + c[0], 1 + c[1], 1 + c[2]); return k.v(...at(h, r), GLASS, 0, 0, 1); }); if (p) k.q(p[0], p[1], q[1], q[0]); p = q; } };
  k.fine(() => {
    // A cog with twelve teeth, like those that drive the court, then dressed stone, then a gilt rim.
    for (let i = 0; i < 12; i++) k.of('gilt', i % 2 ? 0xb9751a : 0xd58c1f).at(0, 0, 0, 0, () => k.cut([[-0.16 * R, 1.2 * R], [0.16 * R, 1.2 * R], [0.1 * R, 1.46 * R], [-0.1 * R, 1.46 * R]], 0, 0.15, { c: 0.035 }), 0, -(i + 0.5) * PI / 6);
    flat(() => { k.of('block', INK.pale).turn(0, 0, 0, [[1.35 * R, 0], [1.35 * R, 0.12], [1.28 * R, 0.2], [1.14 * R, 0.2]], 28, { hard: 0.6, low: 0.9 }); k.of('gilt', 0xf0a028).turn(0, 0, 0, [[1.17 * R, 0.18], [1.15 * R, 0.27], [1.07 * R, 0.31], [1.0 * R, 0.25], [0.985 * R, GLASS]], 32, { hard: 0.35, low: 0.8, high: 1.1 }); });
    ring(0, 0.34, (h, out) => out ? [0.7, 0.42, 0.13] : [0.95, 0.74, 0.36]); ring(0.34, 0.62, (h, out) => out ? [0.8, 0.56, 0.24] : [0.55, 0.32, 0.09]); ring(0.62, 0.86, () => [0.82, 0.68, 0.42]);
    ring(0.86, 1, h => { const t = (h - 7) / 5, dawn = max(0, (t - 0.62) / 0.38) ** 1.4; return t < -0.02 ? [0.36, 0.13, 0.03] : [lerp(0.03, 1, dawn), lerp(0.055, 0.52, dawn), lerp(0.34, 0.08, dawn)]; });
    flat(() => { k.of('plain', DARK); for (const r of [0.62, 0.86]) k.turn(0, GLASS + 0.004, 0, [[(r + 0.014) * R, 0], [(r - 0.014) * R, 0.0004]], 36, { low: 1, high: 1 }); });
    const z = GLASS + 0.007, bar = (x0, y0, x1, y1, t) => { const l = hypot(x1 - x0, y1 - y0), a = -(y1 - y0) / l * t / 2, b = (x1 - x0) / l * t / 2; k.flat([x0 + a, y0 + b, z], [x1 + a, y1 + b, z], [x1 - a, y1 - b, z], [x0 - a, y0 - b, z], [0, 0, 1]); }, wide = { I: 0.056, V: 0.13, X: 0.125 };
    k.of('plain', DARK); NUMERALS.forEach((word, i) => k.at(0, 0, 0, 0, () => { let x = -[...word].reduce((n, c) => n + wide[c], 0) / 2; const y0 = 0.655 * R, y1 = 0.825 * R; for (const c of word) { const w = wide[c] * R, m = x * R + w / 2, t = 0.03 * R; if (c === 'I') bar(m, y0, m, y1, t); else { bar(m - w * 0.34, y1, c === 'V' ? m : m + w * 0.34, y0, t); bar(m + w * 0.34, y1, c === 'V' ? m : m - w * 0.34, y0, t * 0.7); } x += wide[c]; } }, 0, -i * PI / 6));
    // Stars in the blue, a moon where the night starts and the sun where it ends.
    k.of('glass').c.setRGB(1.8, 1.9, 2.1); for (const [h, r] of [[7.5, 0.93], [8.15, 0.915], [8.75, 0.945], [9.4, 0.92], [10, 0.94]]) k.star(...at(h, r), GLASS + 0.005, 4, 0.014 * R, 0.042 * R, 0.004);
    { const [x, y] = at(7, 1.255), r = 0.135 * R; k.of('glass').c.setRGB(1.62, 1.72, 1.95); let p = null; for (let i = 0; i <= 8; i++) { const t = i / 4 - 1, q = t * 2.1 - 1.9, f = 0.6 * cos(t * PI / 2), o = [1, 1 - f].map(m => k.v(x + sin(q) * r * m, y + cos(q) * r * m, 0.24, 0, 0, 1)); if (p) k.q(p[0], o[0], o[1], p[1]); p = o; } }
    { const [x, y] = at(12, 1.25); k.of('gilt', 0xffb52e).star(x, y, 0.24, 12, 0.2 * R, 0.37 * R, 0.12); k.of('glass').c.setRGB(2, 1.62, 1.16); k.at(x, y, 0, 0, () => k.turn(0, 0, 0, [[0.165 * R, 0.29], [0.15 * R, 0.35], [0, 0.39]], 12, { hard: -1, low: 1, high: 1 }), PI / 2); }
    k.of('gilt', 0xc47a1c).star(0, 0, GLASS + 0.004, 12, 0.13 * R, 0.31 * R, 0.035);
    if (Kit.rich) { k.of('plain', 0xffe7b0); for (let i = 0; i < 60; i++) if (i % 5) k.at(0, 0, 0, 0, () => bar(0, 0.9 * R, 0, 0.965 * R, 0.014 * R), 0, -i * PI / 30); k.of('gold', INK.gold); for (let i = 0; i < 36; i++) k.star(...at(i / 3 + 1 / 6, 1.21), 0.2, 4, 0.03 * R, 0.042 * R, 0.035); }
  });
}
// The brackets and the two slabs of a cornice round a box, a and b half its width and depth, its top at y + 0.42. sides: which way each row of brackets looks.
function cornice(k, a, b, y, n, sides = [0, -PI / 2]) {
  k.fine(() => { for (const ry of sides) k.at(0, 0, 0, ry, () => { const w = ry ? b : a, d = ry ? a : b; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * w * 2 / n; k.of('block').vary(INK.stone, 0.08).block(x, y, d + 0.12, 0.2, 0.3, 0.26, { c: 0.045, faces: 'lrdf' }); } }); });
  k.of('block').vary(INK.pale, 0.03).block(0, y + 0.18, 0, a * 2 + 0.52, 0.2, b * 2 + 0.52, { c: 0.05, faces: 'lrdbf' }); k.vary(INK.pale, 0.03).block(0, y + 0.35, 0, a * 2 + 0.84, 0.16, b * 2 + 0.84, { c: 0.05 });
}
const pinnacle = (k, x, y, z, s = 1) => { k.of('block', INK.pale).turn(x, y, z, [[0.2 * s, 0], [0.2 * s, 0.3 * s], [0.26 * s, 0.34 * s], [0.26 * s, 0.42 * s]], 4, { flat: true, from: PI / 4 }); rind(k, 0.3); k.turn(x, y + 0.42 * s, z, [[0.24 * s, 0], [0, 0.78 * s]], 6, { flat: true }); k.fine(() => k.of('gilt', INK.gold).turn(x, y + 1.14 * s, z, [[0, 0], [0.085 * s, 0.08 * s], [0, 0.17 * s]], 6)); };
// A crown on a gilt stem, on the very top.
const finial = (k, y, s = 1) => { k.of('gilt', 0xd98f22).turn(0, y, 0, [[0.13 * s, 0], [0.07 * s, 0.1 * s], [0.15 * s, 0.2 * s], [0.05 * s, 0.32 * s]], 7, { hard: 0.3 }); k.crown(0, y + 0.3 * s, 0, 0.2 * s, 0.4 * s, { n: 6 }); };

// Over the arch of the Gate: the clock everybody sees first.
function clockhouse(k) {
  const [x, y, z, , R] = DIALS[0], w = 1.78, d = 0.98, y0 = 5.92, y1 = 9.56, front = z - GLASS; k.at(x, 0, front - d, 0, () => {
    k.body(-w, w, -d, d, y0, y1, { foot: 0.6, head: 0.75 }); for (const s of [-1, 1]) k.of('block').vary(INK.pale, 0.04).turn(s * w, y0, d, [[0.27, 0], [0.27, 0.16], [0.18, 0.26], [0.16, 2.86], [0.24, 3.04], [0.27, 3.2]], 8, { hard: 0.7 });
    cornice(k, w, d, y1 - 0.16, 7, [0]); for (const sx of [-1, 1]) for (const sz of [-1, 1]) pinnacle(k, sx * (w + 0.12), y1 + 0.27, sz * (d + 0.12), 0.86); spire(k, w + 0.12, d + 0.14, y1 + 0.27, 1.95, { tone: 0.16, id: 71 }); finial(k, y1 + 2.12, 0.92);
  }); k.at(x, y, front, 0, () => dial(k, R));
}

// ---------- the clock tower, with Sir Tommy keeping watch ----------
function clock(k) {
  const a = 1.55, w = 1.81, y = DIALS[1][1], R = DIALS[1][4]; k.at(16, 0, 15.5, 0, () => {
    // Two steps, a shaft with dressed corners, a door, and over it a tall niche where the pendulum swings in the light of the works.
    k.of('block').vary(INK.stone, 0.03).block(0, 0.15, 0, 4.4, 0.3, 4.4, { c: 0.08, faces: 'lruf', foot: 0.5 }).vary(INK.pale, 0.03).block(0, 0.4, 0, 3.9, 0.24, 3.9, { c: 0.07, faces: 'lruf', foot: 0.7 }); k.body(-a, a, -a, a, 0.48, 5.1, { lean: 0.13, foot: 0.6, head: 0.7, sides: 'lrf' }); for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1]]) k.quoins(sx * a, sz * a, sx, sz, 0.52, 4.86, { h: 0.48, long: 0.8, short: 0.48, c: 0.045, proud: 0.09 });
    k.at(0, 0.5, a + 0.1, 0, () => k.door(0, 0.86, 1.16, { hood: false, color: 0x2f6470 }));
    k.at(0, 0, a, 0, () => {
      const W = 0.62, y0 = 2.62, y1 = 4.28; k.of('glass'); for (const [b, t, p, q] of [[y0, 3.4, [0.62, 0.24, 0.05], [0.24, 0.08, 0.03]], [3.4, y1 + W, [0.24, 0.08, 0.03], [0.04, 0.02, 0.05]]]) { const v = (u, h, c) => { k.c.setRGB(1 + c[0], 1 + c[1], 1 + c[2]); return k.v(u, h, 0.015, 0, 0, 1); }; k.q(v(-W, b, p), v(W, b, p), v(W, t, q), v(-W, t, q)); }
      k.fine(() => { k.of('gilt', 0x7a4a16); for (const [u, h, r] of [[-0.26, 3.86, 0.36], [0.3, 4.22, 0.26], [0.3, 3.3, 0.3]]) { k.star(u, h, 0.03, 11, r * 0.78, r, 0.05); k.at(u, h, 0.05, 0, () => k.turn(0, 0, 0, [[r * 0.3, 0], [r * 0.3, 0.05], [0, 0.06]], 8), PI / 2); } });
      k.of('block'); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const l = i % 2 ? 0.2 : 0.3, h = (y1 - y0) / 4; k.vary(i % 2 ? INK.stone : INK.pale, 0.06).block(s * (W + l / 2 - 0.02), y0 + (i + 0.5) * h, 0.1, l, h - 0.016, 0.26, { c: 0.035, faces: 'lrudf' }); }
      for (let i = 0; i < 7; i++) { const p = PI * (1 - i / 7) - 0.012, q = PI * (1 - (i + 1) / 7) + 0.012, r1 = W - 0.02, r2 = W + (i === 3 ? 0.4 : 0.27), e = i === 3 ? 0.08 : 0; k.vary(i % 2 ? INK.pale : INK.stone, 0.06).cut([[cos(p) * r1, y1 + sin(p) * r1], [cos(q) * r1, y1 + sin(q) * r1], [cos(q) * r2, y1 + sin(q) * r2], [cos(p) * r2, y1 + sin(p) * r2]], 0, 0.23 + e, { c: 0.035 }); } k.vary(INK.pale, 0.03).block(0, y0 - 0.07, 0.16, W * 2 + 0.62, 0.16, 0.4, { c: 0.045, faces: 'lrudf' });
    });
    k.at(-a, 0, 0, -PI / 2, () => { k.window(0, 3.5, 0.62, 0.92, { stone: true, shut: [0, 0], frame: 0x55313a }); ivy(k, 0.5, 0.4, 1.1, 2.8, 70); });
    // The clock stage stands out on brackets, a round column at each corner.
    cornice(k, a, a, 4.86, 6); k.body(-w, w, -w, w, 5.26, 8.62, { foot: 0.7, head: 0.75, sides: 'lrf' }); for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1]]) k.of('block').vary(INK.pale, 0.04).turn(sx * w, 5.28, sz * w, [[0.27, 0], [0.27, 0.16], [0.17, 0.26], [0.155, 2.75], [0.24, 2.94], [0.27, 3.1]], 8, { hard: 0.7 });
    for (const ry of [0, -PI / 2]) k.at(sin(ry) * w, y, cos(ry) * w, ry, () => dial(k, R)); cornice(k, w, w, 8.46, 7);
    // The belfry: four piers with braces, a rail, and the great bell. That swings, so it is in props.js.
    const f = 8.88, p = 1.52; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.of('block').vary(INK.stone, 0.05).block(sx * p, f + 0.9, sz * p, 0.44, 1.8, 0.44, { c: 0.05, faces: 'lrbf' }); k.vary(INK.pale, 0.05).block(sx * p, f + 0.1, sz * p, 0.58, 0.2, 0.58, { c: 0.045, faces: 'lrubf' }).block(sx * p, f + 1.72, sz * p, 0.6, 0.18, 0.6, { c: 0.045, faces: 'lrdbf' }); }
    for (const ry of [0, -PI / 2]) k.at(0, 0, 0, ry, () => { k.of('beam', INK.oak).block(0, f + 0.72, p, 2.64, 0.1, 0.14, { c: 0.02, faces: 'udbf' }); k.fine(() => { k.of('post', INK.oak); for (let i = 0; i < 7; i++) k.block((i - 3) * 0.38, f + 0.36, p, 0.08, 0.66, 0.08, { c: 0, faces: 'lrf' }); }); for (const s of [-1, 1]) k.of('beam', INK.oak).cut([[s * 1.3, f + 1.1], [s * 1.3, f + 1.32], [s * 0.62, f + 1.84], [s * 0.4, f + 1.84]], p - 0.07, 0.14, { c: 0.02 }); });
    k.of('beam', INK.oak).block(0, f + 1.9, 0, 3.7, 0.2, 3.7, { c: 0.04, faces: 'lrdbf' }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (sx < 0 || sz > 0) pinnacle(k, sx * 1.98, f, sz * 1.98, 0.8); spire(k, 2.16, 2.16, f + 1.99, 2.05, { id: 40, rows: 6 }); finial(k, 12.86, 0.86);
  });
  const t = [15.05, 8.9, 16.1]; k.b.join(createCharacter('tommy').body, ...t); glowing(k, b => b.add(G.small, 0xffe48a, t[0] - 0.5, t[1] + 0.9, t[2] + 0.4, 0.16));
}

// ---------- the stand of the Great Wheel ----------
// A Pom of pale stone, sitting guard: a ruff like a sunflower, a plume of a tail, and a bronze collar with a ruby.
function keeper(k) {
  k.of('block', 0xc4b3d2).turn(0, 0, -0.03, [[0.19, 0], [0.24, 0.09], [0.21, 0.26], [0.13, 0.42]], 8, { hard: 0.2, foot: 0.7 }); for (const e of [-1, 1]) k.pipe([[e * 0.1, 0, 0.21], [e * 0.09, 0.16, 0.18], [e * 0.07, 0.34, 0.1]], [0.07, 0.055, 0.05], 5);
  k.at(0, 0.43, 0.07, 0, () => k.star(0, 0, -0.02, 13, 0.24, 0.31, 0.12).star(0, 0, 0.05, 11, 0.18, 0.24, 0.1, { turn: 0.2 }), 0.12); k.turn(0, 0.36, 0.06, [[0, 0], [0.13, 0.04], [0.175, 0.13], [0.15, 0.24], [0.07, 0.3], [0, 0.31]], 9, { hard: 0.2 }); k.at(0, 0.47, 0.2, 0, () => k.turn(0, 0, 0, [[0.085, 0], [0.06, 0.08], [0, 0.11]], 7, { hard: 0.2 }), PI / 2);
  for (const e of [-1, 1]) k.cut([[e * 0.17, 0.56], [e * 0.15, 0.78], [e * 0.03, 0.65]], 0.02, 0.06, { c: 0.014, back: true }); k.pipe([[0, 0.08, -0.22], [0, 0.26, -0.34], [0, 0.46, -0.3], [0, 0.58, -0.18]], [0.07, 0.115, 0.1, 0.02], 6);
  k.fine(() => { k.of('plain', 0x24123a).star(0, 0.5, 0.3, 4, 0.02, 0.028, 0.012); for (const e of [-1, 1]) k.star(e * 0.07, 0.545, 0.218, 4, 0.018, 0.024, 0.01); k.of('gilt', 0x9a6420).turn(0, 0.3, 0.07, [[0.155, 0], [0.185, 0.03], [0.155, 0.06]], 9, { hard: 2 }); k.of('wax', 0xe3173d).star(0, 0.3, 0.25, 6, 0.03, 0.04, 0.03); });
}
// Two rings of cut stone, a star of pale and teal stone in the floor, wedges of cheese let into the step, and a carved oak cradle that holds the wheel. Two stone Poms
// keep watch in front and two braziers burn behind. The metal is old bronze: polished gold down here outshone the wheel itself.
function stand(k) {
  const BRONZE = 0x6b431a, bronze = c => { k.of('gilt', c ?? BRONZE); k.smooth = 92; return k; }, stones = [INK.pale, INK.stone, 0xa594b8, 0x9c86ae];
  k.at(HOME[0], 0, HOME[1], 0, () => {
    k.of('plain', 0x140b22).turn(0, 0.045, 0, [[2.14, 0], [0, 0.001]], 24, { low: 1, high: 1 }); k.course(1.68, 2.2, 22, 0, 0.115, i => k.of('block').vary(stones[i % 4], 0.07), { c: 0.04 }); k.course(1.27, 1.7, 16, 0.03, 0.19, i => k.of('block').vary(i % 2 ? 0x7d8fb0 : INK.pale, 0.06), { c: 0.035, turn: PI / 16 });
    k.of('block', 0x2c5a70).turn(0, 0, 0, [[1.3, 0.17], [1.28, 0.21], [0, 0.214]], 24, { low: 1, high: 1 }); k.at(0, 0.214, 0, 0, () => { k.of('block', 0xcabfd6).star(0, 0, 0, 8, 0.56, 1.17, 0.016, { two: 0x8b7fb0 }); k.fine(() => k.of('block', 0xb98a4a).star(0, 0, 0.006, 8, 0.3, 0.72, 0.02, { two: 0x7c5630, turn: PI / 8 })); }, -PI / 2);
    bronze().turn(0, 0, 0, [[1.33, 0.18], [1.315, 0.214], [1.25, 0.226], [1.2, 0.21]], 28, { hard: 0.4 }); k.fine(() => { bronze().turn(0, 0, 0, [[1.97, 0.11], [1.95, 0.127], [1.91, 0.127], [1.89, 0.11]], 28, { hard: 0.4 }); });
    // Wedges of cheese all round the step, and a stud between each two.
    k.fine(() => { for (let i = 0; i < 16; i++) { const a = (i + 0.5) * PI / 8 + PI / 16, s = sin(a), c = cos(a); if (i % 2) k.of('gilt', 0xb0761f).at(s * 1.49, 0.186, c * 1.49, a, () => k.cut([[-0.115, 0.1], [0.115, 0.1], [0, -0.13]], 0, 0.026, { c: 0.01 }), -PI / 2); else bronze(0x8a5a22).at(s * 1.49, 0.186, c * 1.49, a, () => k.star(0, 0, 0, 4, 0.04, 0.085, 0.025), -PI / 2); } });
    // The cradle: four carved cheeks that follow the curve of the wheel and end in a scroll, tied together with beams.
    k.at(0, 0, 0, 0.6, () => { for (const s of [-1, 1]) {
      for (const x of [-0.36, 0.36]) { k.of('post').vary(0x70452f, 0.07).at(x, 0, 0, PI / 2, () => k.cut([[-s * 1.52, 0.21], [-s * 0.42, 0.21], [-s * 0.5, 0.36], [-s * 0.78, 0.5], [-s * 0.98, 0.68], [-s * 1.13, 0.92], [-s * 1.2, 1.1], [-s * 1.38, 1.1], [-s * 1.46, 0.86], [-s * 1.45, 0.5]], -0.1, 0.2, { c: 0.03, back: true })); k.at(x, 1.1, s * 1.3, 0, () => k.of('beam', 0x8a5636).turn(0, 0, 0, [[0, -0.135], [0.12, -0.13], [0.165, -0.1], [0.165, 0.1], [0.12, 0.13], [0, 0.135]], 10, { hard: 0.5 }), 0, PI / 2); k.fine(() => { for (const e of [-1, 1]) k.at(x + e * 0.135, 1.1, s * 1.3, e * PI / 2, () => bronze(0xa8701f).star(0, 0, 0, 7, 0.06, 0.11, 0.035)); }); }
      k.of('beam', 0x5c3626).block(0, 0.42, s * 1.36, 0.62, 0.17, 0.17, { c: 0.03, faces: 'udbf' }); k.fine(() => bronze(0xa8701f).at(0, 0.42, s * 1.447, s < 0 ? PI : 0, () => k.star(0, 0, 0, 6, 0.05, 0.09, 0.03)));
    } });
    // Four plinths with panels, and who and what stands on them.
    BRAZIERS.forEach(([x, y, z], i) => { for (const front of [0, 1]) { const px = x - HOME[0], pz = front ? 1.46 : z - HOME[1], h = front ? 0.42 : 0.6; k.at(px, 0, pz, atan2(px, pz) * (front ? 0.45 : 0), () => {
      k.of('block').vary(INK.stone, 0.05).block(0, 0.09, 0, 0.66, 0.18, 0.66, { c: 0.045, faces: 'lrubf', foot: 0.6 }); k.vary(INK.pale, 0.05).block(0, 0.18 + (h - 0.18) / 2, 0, 0.5, h - 0.18, 0.5, { c: 0.035, faces: 'lrbf' }).block(0, h + 0.05, 0, 0.64, 0.12, 0.64, { c: 0.045 }); k.fine(() => bronze(0x9a6420).star(0, 0.18 + (h - 0.18) / 2, 0.25, 8, 0.045, 0.1, 0.03));
      if (front) k.at(0, h + 0.11, 0, 0, () => keeper(k)); else { bronze(0x7a4c1c).turn(0, h + 0.1, 0, [[0.14, 0], [0.07, 0.06], [0.09, 0.12], [0.24, 0.24], [0.27, 0.32], [0.22, 0.32]], 10, { hard: 0.4, high: 1.2 }); glowing(k, () => { k.of('glass').c.setRGB(2.1, 1.5, 1.08); k.turn(0, h + 0.38, 0, [[0.23, 0], [0, 0.05]], 10, { low: 1, high: 1 }); }); }
    }); } });
  });
}

// ---------- the gate ----------
// A cat of pale stone, sitting up straight with its tail round its feet. Its eyes are lit.
function watchcat(k) {
  k.of('block', 0xc4b3d2).turn(0, 0, 0, [[0.25, 0], [0.28, 0.1], [0.22, 0.32], [0.14, 0.5], [0.12, 0.56]], 9, { hard: 0.2, foot: 0.7 }).turn(0, 0.5, 0.03, [[0, 0], [0.13, 0.03], [0.19, 0.13], [0.17, 0.24], [0.09, 0.31], [0, 0.33]], 9, { hard: 0.2 }); for (const e of [-1, 1]) k.pipe([[e * 0.1, 0, 0.24], [e * 0.08, 0.2, 0.19], [e * 0.06, 0.42, 0.08]], [0.07, 0.055, 0.05], 5).cut([[e * 0.18, 0.7], [e * 0.17, 1.0], [e * 0.03, 0.8]], -0.02, 0.07, { c: 0.015, back: true });
  k.pipe([[0.2, 0.05, -0.12], [0.32, 0.05, 0.06], [0.24, 0.05, 0.25], [0.04, 0.05, 0.31]], [0.06, 0.055, 0.05, 0.03], 5); k.fine(() => { k.of('gold', INK.gold).turn(0, 0.49, 0.01, [[0.13, 0], [0.155, 0.03], [0.13, 0.06]], 9, { hard: 2 }); k.of('glass').c.setRGB(1.95, 1.8, 1.2); for (const e of [-1, 1]) k.block(e * 0.075, 0.66, 0.195, 0.05, 0.045, 0.02, { c: 0, faces: 'f', low: 1, high: 1 }); });
}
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
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 1.08; if (i && i < 5) continue; k.vary(INK.stone, 0.08).block(x, T1 + 0.36, zf - 0.12, 0.68, 0.58, 0.4, { c: 0.045, faces: 'lrbf' }); k.vary(INK.pale, 0.06).block(x, T1 + 0.7, zf - 0.12, 0.82, 0.14, 0.54, { c: 0.05 }); }
  // Over the arch stands the town clock, between two stone cats who have seen every hour of it.
  clockhouse(k); for (const s of [-1, 1]) k.at(s * 2.7, T1 + 0.77, zf - 0.1, s * -0.28, () => watchcat(k));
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

// ---------- the market, the stores and the rest of the street furniture ----------
// Keep rind shading but give fresh cut faces the cheese finish (smoothness
// .50). The glazed clay pots and the outside of the wheel stay at .44.
function cutFace(k, color) { k.of('cheese', color); k.skin = SKIN.rind; return k; }
// A hole in a cut face of cheese, r wide, looking along z.
const hole = (k, x, y, z, r) => k.at(x, y, z, 0, () => k.of('plain', 0x8a4310).turn(0, 0, 0, [[r, 0], [0, 0.002]], 7, { low: 1.25, high: 0.45 }), PI / 2);
// A wedge of cheese lying on its side, cut face up, with holes in it.
function wedge(k, x, y, z, r, h, ry, color = 0xffc64a) {
  k.at(x, y, z, ry, () => k.at(0, 0, 0, 0, () => cutFace(k, color).cut([[0, 0], [r, -r * 0.36], [r * 1.07, 0], [r, r * 0.36]], 0, h, { c: 0.02 }), -PI / 2)); k.fine(() => { k.of('plain', 0xa8620f); for (const [u, v, q] of [[0.42, 0.02, 0.1], [0.74, 0.15, 0.13], [0.8, -0.14, 0.09]]) k.at(x, y + h + 0.004, z, ry, () => k.turn(u * r, 0, v * r, [[q * r, 0], [0, -0.012]], 7, { low: 1, high: 0.6 })); });
}
// A wheel of cheese with a piece cut out of it, toward the south, so that its pale inside shows. inside: the colour of that. blue: veined with mould.
function cutWheel(k, x, y, z, r, h, { color = INK.gold, band = 0xd9601a, inside = 0xffe39a, open = 1.15, from = -0.5, blue = false } = {}) {
  const b = h * 0.18, to = from + open; k.of('rind').vary(color, 0.05).turn(x, y, z, [[r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h + 0.003]], 11, { hard: 0.6, from: to, arc: PI * 2 - open, low: 0.8 }); k.of('wax', band); k.turn(x, y, z, [[r + 0.007, h * 0.34], [r + 0.01, h * 0.66]], 11, { from: to, arc: PI * 2 - open });
  for (const [a, s] of [[from, 1], [to, -1]]) k.at(x, y, z, a + s * PI / 2, () => { const e = -s; cutFace(k, inside).flat([0, 0, 0], [e * r, 0, 0], [e * r, h, 0], [0, h, 0], [0, 0, 1]); for (const [u, v, q] of blue ? [[0.3, 0.3, 0.05], [0.6, 0.62, 0.06], [0.8, 0.3, 0.045], [0.45, 0.75, 0.04]] : [[0.34, 0.4, 0.09], [0.7, 0.62, 0.12], [0.78, 0.24, 0.07]]) { if (blue) k.of('plain', 0x3f6f9c).star(e * u * r, v * h, 0.004, 4, q * r * 0.6, q * r * 1.5, 0.001); else hole(k, e * u * r, v * h, 0.004, q * r); } });
}
// Small round cheeses in wax, piled up: three and one on top.
const pile = (k, x, y, z, r, colors) => { for (const [i, [u, v, w]] of [[-0.95, 0, 0.5], [0.95, 0, 0.5], [0, 0, -0.9], [0, 1.45, 0.05]].entries()) k.of('wax', colors[i % colors.length]).turn(x + u * r, y + v * r, z + w * r, [[r * 0.45, 0], [r, r * 0.75], [r * 0.8, r * 1.5], [r * 0.12, r * 1.85], [0, r * 2.05]], 7, { hard: -1 }); };
// A carved sign, looking along z, a good metre wide: a gilt rim, a painted board, a wedge of cheese in the round under Bella's crown, and a ribbon with a word on it.
function sign(k, word, { cloth = INK.teal, round: disc = false } = {}) {
  const shape = e => disc ? Array.from({ length: 16 }, (_, i) => [sin(i * PI / 8 + 0.2) * (0.5 + e), cos(i * PI / 8 + 0.2) * (0.5 + e)]) : [[-0.5 - e, 0.42 + e], [0.5 + e, 0.42 + e], [0.5 + e, -0.1], [0.32 + e, -0.4 - e * 0.5], [0, -0.54 - e], [-0.32 - e, -0.4 - e * 0.5], [-0.5 - e, -0.1]];
  k.of('gilt', 0xc98320).cut(shape(0.055), -0.05, 0.075, { c: 0.022, back: true }); k.fine(() => {
    k.of('beam', cloth).cut(shape(0), 0.025, 0.025, { c: 0.01 }); k.of('rind', 0xffbe3e).cut([[-0.33, -0.02], [0.33, -0.02], [0.33, 0.12], [0.07, 0.33]], 0.05, 0.11, { c: 0.03 }); k.of('rind', 0xc9541a).cut([[-0.34, -0.1], [0.34, -0.1], [0.34, -0.01], [-0.34, -0.01]], 0.05, 0.12, { c: 0.02 }); for (const [x, y, r] of [[0.02, 0.09, 0.055], [0.17, 0.17, 0.05], [0.24, 0.05, 0.032], [-0.15, 0.035, 0.03]]) hole(k, x, y, 0.163, r);
    k.of('cloth', INK.cream).cut([[-0.55, -0.42], [0.55, -0.42], [0.57, -0.15], [-0.57, -0.15]], 0.055, 0.05, { c: 0.014 }); for (const s of [-1, 1]) k.paint(INK.cream, 0.7).cut([[s * 0.52, -0.47], [s * 0.74, -0.5], [s * 0.67, -0.36], [s * 0.74, -0.23], [s * 0.52, -0.21]], 0.03, 0.04, { c: 0.01 }); k.of('plain', 0x4a1030).text(word, 0, -0.375, 0.104, 0.18, { d: 0.018 });
  }); k.crown(0, disc ? 0.5 : 0.44, 0, 0.19, 0.3, { n: 5 });
}
function stall(k) {
  k.at(-8.45, 0.86, 9.25, 0, () => {
    // The counter: boards, a moulded top and a lower shelf in front, where the camera can see what is for sale.
    k.of('post'); for (let i = 0; i < 9; i++) k.vary(INK.plank, 0.13).block((i - 4) * 0.295, 0.36, 0.98, 0.28, 0.72, 0.06, { c: 0.014, faces: 'lrf' }); for (const s of [-1, 1]) k.vary(INK.plank, 0.08).block(s * 1.32, 0.36, 0.45, 0.07, 0.72, 1.1, { c: 0.014, faces: 'lrf' });
    k.of('beam', 0x7a4a30).block(0, 0.75, 0.46, 2.82, 0.09, 1.2, { c: 0.028 }).block(0, 0.06, 1.0, 2.76, 0.12, 0.1, { c: 0.02, faces: 'lruf' }); k.of('cloth', INK.teal).flat([-0.62, 0.8, 0.1], [0.62, 0.8, 0.1], [0.62, 0.8, 1.07], [-0.62, 0.8, 1.07], [0, 1, 0]); for (let i = 0; i < 4; i++) k.paint(i % 2 ? INK.cream : INK.teal).cut([[-0.62 + i * 0.31, 0.8], [-0.31 + i * 0.31, 0.8], [-0.31 + i * 0.31, 0.58], [-0.465 + i * 0.31, 0.46], [-0.62 + i * 0.31, 0.58]], 1.07, 0.02, { c: 0 });
    // What is for sale, in two rows: the back one stands on a step, so that it shows over the front one.
    k.of('beam', INK.oak).block(0, 0.87, 0.24, 2.7, 0.14, 0.44, { c: 0.02, faces: 'lruf' }); k.wheel(-1.05, 0.94, 0.24, 0.24, 0.17, { color: 0xffc24a, band: 0xb3202f }); k.wheel(-1.07, 1.11, 0.24, 0.2, 0.15); cutWheel(k, -0.5, 0.94, 0.2, 0.25, 0.22, { color: 0x9c2036, band: 0x7d1424, inside: 0xffe9b0 }); k.fine(() => pile(k, 0.06, 0.94, 0.24, 0.085, [0xb3202f, 0xe9b23a, 0x7d1424])); cutWheel(k, 0.55, 0.94, 0.22, 0.24, 0.2, { color: 0xe6dcc4, band: 0xb9b0a0, inside: 0xf4edd8, blue: true }); k.wheel(1.07, 0.94, 0.24, 0.25, 0.2, { color: 0xffd470, band: 0xe0801a });
    k.wheel(-1.02, 0.8, 0.78, 0.29, 0.19); wedge(k, -0.6, 0.81, 0.9, 0.42, 0.17, 0.35); cutWheel(k, 0.14, 0.81, 0.74, 0.27, 0.19); wedge(k, 0.42, 0.81, 1.02, 0.38, 0.15, 0.9, 0xffe08a); k.wheel(1.02, 0.8, 0.76, 0.27, 0.19, { color: 0xb3202f, band: 0xffc24a }); k.fine(() => { k.of('iron', 0x9a93ad).block(-0.12, 0.825, 1.0, 0.3, 0.012, 0.05, { c: 0, faces: 'uf', ry: 0.5 }); });
    // Four posts, and a striped awning that sags between them, with a scalloped edge.
    for (const s of [-1, 1]) for (const [z, h] of [[-0.85, 2.08], [0.42, 1.78]]) { k.of('post', INK.dark).turn(s * 1.36, 0, z, [[0.075, 0], [0.075, 0.18], [0.05, 0.24], [0.05, h - 0.12], [0.075, h - 0.06], [0.06, h]], 6, { hard: 0.5 }); k.of('gilt', INK.gold).turn(s * 1.36, h, z, [[0.05, 0], [0.09, 0.07], [0.06, 0.15], [0, 0.2]], 6); }
    const n = 9, W = 3.1, at = (i, drop = 0) => (u, v) => [-W / 2 + (i + u) * W / n, 1.66 + 0.46 * v - 0.09 * sin(v * PI) - 0.05 * sin((i + u) / n * PI) - drop, 0.66 - 1.72 * v]; for (let i = 0; i < n; i++) { k.of('cloth', i % 2 ? INK.cream : INK.teal).sheet(1, 4, at(i)); k.fine(() => k.sheet(1, 1, at(i, 0.03), null, true)); const x = -W / 2 + i * W / n, w = W / n; k.at(0, 1.66 - 0.05 * sin((i + 0.5) / n * PI), 0.655, 0, () => k.cut([[x, 0.02], [x + w, 0.02], [x + w, -0.13], [x + w * 0.76, -0.21], [x + w / 2, -0.235], [x + w * 0.24, -0.21], [x, -0.13]], 0, 0.02, { c: 0 }), 0.08); }
    k.of('gilt', INK.gold).pipe([[-W / 2, 1.665, 0.67], [0, 1.615, 0.68], [W / 2, 1.665, 0.67]], 0.022, 4);
    // Over it the sign of the market, tilted back to be read from the street, on two iron stays.
    k.at(0, 2.42, -0.98, 0, () => { const b = e => [[-1.12 - e, -0.27 - e], [1.12 + e, -0.27 - e], [1.24 + e, 0.02], [1.08 + e, 0.26 + e], [0.4, 0.38 + e], [-0.4, 0.38 + e], [-1.08 - e, 0.26 + e], [-1.24 - e, 0.02]]; k.of('gilt', 0xc98320).cut(b(0.05), -0.05, 0.075, { c: 0.02, back: true }); k.fine(() => { k.of('beam', 0x7c1f30).cut(b(0), 0.025, 0.025, { c: 0.01 }); k.of('gilt', 0xffc04a).text('CHEESE', 0, -0.16, 0.05, 0.36, { d: 0.05, t: 0.075 }); }); k.crown(0, 0.4, 0, 0.2, 0.3, { n: 5 }); }, -0.42); k.fine(() => { k.of('iron', INK.iron); for (const s of [-1, 1]) k.pipe([[s * 0.95, 2.0, -0.8], [s * 0.95, 2.3, -1.06]], 0.025, 4); });
    // Lanterns on the front posts, and between them small round cheeses in red and gold wax.
    k.fine(() => { k.of('iron', INK.iron); for (const s of [-1, 1]) k.pipe([[s * 1.38, 1.5, 0.44], [s * 1.56, 1.62, 0.6], [s * 1.72, 1.56, 0.74]], 0.02, 4); }); for (const s of [-1, 1]) k.lamp(s * 1.71, 1.56, 0.73, 0.5); k.lamp(0, 1.56, 0.52, 0.42);
    for (const x of [-1.0, -0.66, -0.32, 0.32, 0.66, 1.0]) k.fine(() => { const i = Math.round(x * 3) & 1; k.of('iron', INK.iron).pipe([[x, 1.5, 0.4], [x, 1.34, 0.4]], 0.01, 3); k.of(i ? 'wax' : 'rind', i ? 0xb3202f : INK.gold).turn(x, 1.1, 0.4, [[0, 0], [0.1, 0.05], [0.12, 0.13], [0.07, 0.22], [0.02, 0.25]], 7, { hard: 0.2 }); });
    // Two trays on the ground lean toward whoever walks by.
    for (const [x, ry, c] of [[-0.78, 0.12, [0xffbe45, 0xe88a18, 0xffd98a]], [0.5, -0.1, [0xb3202f, 0xffc24a, 0x7d1424]]]) k.at(x, 0.02, 1.42, ry, () => { k.of('beam').vary(INK.plank, 0.08).block(0, 0.12, 0, 0.92, 0.2, 0.56, { c: 0.02, faces: 'lrufb' }); k.fine(() => { for (let i = 0; i < 6; i++) k.of(i % 3 ? 'rind' : 'wax', c[i % 3]).turn((i % 3 - 1) * 0.28, 0.2 + (i < 3 ? 0 : 0.05), i < 3 ? 0.13 : -0.13, [[0.09, 0], [0.125, 0.04], [0.11, 0.1], [0, 0.12]], 8, { hard: 0.3 }); }); }, 0.3);
  });
  k.crate(-9.75, 0.86, 10.75, 0.5, 0.3); k.barrel(-6.85, 0.86, 10.45, 0.3, 0.62); k.wheel(-9.72, 1.36, 10.76, 0.23, 0.16);
}
function goods(k) {
  // On the terrace over the cellar: casks, crates and cheese put up to age.
  k.at(8.95, 0.86, 4.75, 0, () => { k.barrel(0, 0, 0, 0.44, 0.95); k.barrel(0.98, 0, 0.12, 0.44, 0.95, { hoop: 'iron' }); k.barrel(0.46, 0, -0.72, 0.4, 0.86); k.wheel(0.98, 0.95, 0.12, 0.34, 0.22); }); k.crate(11.6, 0.86, 4.7, 0.82, 0.12); k.crate(12.5, 0.86, 4.85, 0.66, -0.25, { color: 0x8a5636 }); k.crate(11.75, 1.68, 4.68, 0.56, 0.5, { color: 0x6d3f2c }); k.wheel(12.5, 1.52, 4.85, 0.3, 0.2);
  k.at(14.7, 0.86, 4.75, 0, () => { for (let i = 0; i < 3; i++) k.wheel(0, i * 0.3, 0, 0.5 - i * 0.03, 0.29, { color: [0xf8a220, 0xffbe45, 0xe88a18][i], turn: i }); k.barrel(1.15, 0, 0, 0.44, 0.95); k.barrel(1.95, 0, 0.25, 0.4, 0.86, { hoop: 'iron' }); });
  // Along Main Street, close under the walls where nobody can walk: casks and a crate outside the cider house, and at the dairy's far corner the press, a wheel in its mould under an iron screw.
  k.barrel(-6.35, 0, 2.62, 0.29, 0.68); k.barrel(-6.37, 0, 3.24, 0.26, 0.6, { hoop: 'iron' }); k.crate(-6.36, 0, 1.96, 0.54, 0.06, { color: 0x8a5636 }); k.wheel(-6.36, 0.54, 1.96, 0.2, 0.14, { color: 0xffc24a, band: 0xb3202f, n: 9 }); k.crate(7.0, 0, -4.05, 0.5, 0.05); k.barrel(6.98, 0, -4.66, 0.27, 0.64);
  k.at(-6.4, 0, -3.42, PI / 2, () => {
    k.of('beam').vary(INK.oak, 0.06).block(0, 0.12, 0, 1.0, 0.14, 0.5, { c: 0.025, faces: 'lrubf' }); k.vary(INK.oak, 0.06).block(0, 1.36, 0, 1.0, 0.18, 0.2, { c: 0.03 }); k.of('post'); for (const e of [-1, 1]) { k.vary(INK.oak, 0.08).block(e * 0.4, 0.73, 0, 0.13, 1.1, 0.15, { c: 0.02, faces: 'lrbf' }); k.block(e * 0.4, 0.03, 0, 0.15, 0.08, 0.52, { c: 0, faces: 'lrf' }); }
    k.wheel(0, 0.19, 0, 0.25, 0.26, { color: 0xffc24a, band: 0x7a4a30, n: 9 }); k.of('beam').vary(INK.plank, 0.06).block(0, 0.5, 0, 0.44, 0.08, 0.4, { c: 0.015 }); k.of('iron', INK.iron).turn(0, 0.54, 0, [[0.09, 0], [0.04, 0.06], [0.04, 1.05]], 6, { hard: 0.5 }); k.fine(() => { k.pipe([[-0.34, 1.6, 0.1], [0.34, 1.6, -0.1]], 0.022, 4); k.of('gold', INK.gold); for (const e of [-1, 1]) k.turn(e * 0.35, 1.55, e * -0.1, [[0, 0], [0.045, 0.05], [0, 0.1]], 5); });
  });
  // Bait at the dead end of the cellar: a rack of great wheels against the wall.
  k.of('post'); for (const z of [-2.5, 0, 2.5]) for (const x of [16.45, 17.5]) k.vary(INK.oak, 0.1).block(x, 0.85, z, 0.14, 1.7, 0.14, { c: 0.02, faces: 'lrubf' }); k.of('beam'); for (const y of [0.14, 0.98]) for (const x of [16.6, 16.97, 17.34]) k.vary(INK.plank, 0.12).at(x, y, 0, PI / 2, () => k.block(0, 0, 0, 5.2, 0.07, 0.34, { c: 0.014, faces: 'lrubf' }));
  for (let i = 0; i < 4; i++) for (const [y, n] of [[0.18, 2], [1.02, 1 + i % 2]]) for (let j = 0; j < n; j++) k.wheel(16.95, y + j * 0.34, -1.9 + i * 1.26, 0.52 - j * 0.03, 0.32, { color: [0xf8a220, 0xffbe45, 0xe88a18, 0xffcf6a][(i + j) % 4], band: (i + j) % 3 ? 0xd9601a : 0xa3202f, turn: i + j });
  // Crates in the corners of the yard and the square.
  for (const [x, z, s, t] of [[-14.8, -15.8, 1, 0.2], [-13.7, -16.2, 0.8, -0.15], [7, -15.9, 1.1, 0.2], [6, -16.4, 0.8, 0.35], [11, 20.2, 0.9, 0.2], [-15, 19.8, 1, 0.1]]) k.crate(x, 0, z, s, t); k.crate(-14.75, 1, -15.85, 0.66, 0.7, { color: 0x8a5636 }); k.wheel(7, 1.1, -15.9, 0.42, 0.26); k.wheel(-15, 1, 19.8, 0.4, 0.25); k.barrel(-15.05, 0, -14.6, 0.4, 0.86);
  // The two cheese stores: market stands. A deck of planks on a stone kerb with low sides, cheese in two rows along the back, a great carved sign on an iron arm, and lanterns.
  for (const [x, z] of STORES) k.at(x, 0, z, 0, () => {
    const o = Math.sign(x);
    k.of('block'); for (const e of [-1, 1]) { for (let i = 0; i < 5; i++) k.vary(i % 2 ? INK.stone : INK.pale, 0.07).block(-1.4 + i * 0.7, 0.1, e * 1.13, 0.68, 0.2, 0.3, { c: 0.03, faces: e > 0 ? 'lrubf' : 'lrub', foot: 0.6 }); for (let i = 0; i < 3; i++) k.vary(i % 2 ? INK.pale : INK.stone, 0.07).block(e * 1.63, 0.1, (i - 1) * 0.66, 0.28, 0.2, 0.64, { c: 0.03, faces: 'lru', foot: 0.6 }); }
    k.of('beam'); for (let i = 0; i < 8; i++) k.vary(INK.plank, 0.14).block(-1.42 + i * 0.406, 0.235, 0, 0.386, 0.09, 2.3, { c: 0.018, faces: 'lrubf' });
    for (const sx of [-1, 1]) { k.of('beam').vary(INK.oak, 0.08).block(sx * 1.66, 0.45, 0, 0.09, 0.26, 2.1, { c: 0.025, faces: 'lru' }); for (const sz of [-1, 1]) { k.of('post').vary(INK.oak, 0.08).block(sx * 1.66, 0.42, sz * 1.13, 0.2, 0.62, 0.2, { c: 0.028, faces: 'lrubf' }); k.fine(() => k.of('gilt', INK.gold).turn(sx * 1.66, 0.73, sz * 1.13, [[0.07, 0], [0.105, 0.05], [0.06, 0.12], [0, 0.17]], 7)); } }
    // The shelf, a step behind it, a scalloped cloth hung over the edge, and what is on them.
    k.of('beam').vary(INK.plank, 0.05).block(0, 0.62, -1.02, 3.16, 0.07, 0.42, { c: 0.016, faces: 'udbf' }); k.vary(INK.oak, 0.05).block(0, 0.79, -1.2, 3.0, 0.28, 0.2, { c: 0.02, faces: 'lrubf' }); k.fine(() => { for (let i = 0; i < 9; i++) { const u = -1.4 + i * 0.35; k.of('cloth', i % 2 ? INK.cream : o < 0 ? INK.teal : INK.red).cut([[u - 0.172, 0.65], [u + 0.172, 0.65], [u + 0.172, 0.46], [u + 0.09, 0.39], [u, 0.365], [u - 0.09, 0.39], [u - 0.172, 0.46]], -0.812, 0.02, { c: 0.006 }); } });
    k.fine(() => {
      cutWheel(k, -1.22, 0.655, -0.98, 0.19, 0.17); k.wheel(-0.74, 0.655, -1.0, 0.15, 0.15, { color: 0xffd77a, band: 0xa3202f, n: 9 }); wedge(k, -0.48, 0.655, -0.86, 0.36, 0.13, 0.2, 0xffd05a); cutWheel(k, 0.22, 0.655, -0.98, 0.2, 0.16, { color: 0xa82038, band: 0x7d1424, inside: 0xffe9b0 }); k.wheel(0.68, 0.655, -1.0, 0.15, 0.13, { color: 0xe88a18, band: 0x7a3a10, n: 9 }); cutWheel(k, 1.18, 0.655, -0.98, 0.18, 0.17, { color: 0xe6dcc4, band: 0xb9b0a0, inside: 0xf4edd8, blue: true });
      k.wheel(-1.12, 0.93, -1.2, 0.13, 0.13, { color: 0xb3202f, band: 0xffc24a, n: 8 }); pile(k, -0.56, 0.93, -1.2, 0.07, [0xe9b23a, 0xb3202f, 0xffcf6a]); k.wheel(-0.02, 0.93, -1.2, 0.14, 0.12, { n: 8 }); k.wheel(-0.02, 1.05, -1.2, 0.1, 0.1, { n: 8, color: 0xffcf6a, band: 0xd9601a }); pile(k, 0.54, 0.93, -1.2, 0.07, [0xb3202f, 0xe9b23a, 0x7d1424]);
    });
    // The arm: a post with a gilt top, a long scroll, and the sign tilted back to be read from the street. On the other side a crook with a second lantern.
    const X = o * 1.66, Z = -1.13, S = X - o * 0.8; k.of('iron', INK.iron).turn(X, 0.72, Z, [[0.075, 0], [0.05, 0.14], [0.042, 1.7], [0.065, 1.76]], 6); k.pipe([[X, 2.34, Z], [X - o * 0.4, 2.46, Z], [X - o * 1.2, 2.44, Z], [X - o * 1.52, 2.34, Z], [X - o * 1.54, 2.2, Z], [X - o * 1.44, 2.17, Z]], [0.036, 0.034, 0.03, 0.026, 0.02, 0.012], 5);
    k.fine(() => { k.pipe([[X, 1.86, Z], [X - o * 0.12, 2.12, Z], [X - o * 0.4, 2.42, Z]], 0.022, 4); k.pipe([[X, 1.55, Z], [X + o * 0.1, 1.7, Z], [X + o * 0.06, 1.84, Z]], 0.018, 4); k.of('gilt', INK.gold).turn(X, 2.44, Z, [[0.05, 0], [0.1, 0.07], [0.04, 0.16], [0, 0.26]], 7); k.of('iron', INK.iron); for (const e of [-0.36, 0.36]) k.pipe([[S + e, 2.43, Z], [S + e, 2.2, Z - 0.1]], 0.012, 3); });
    k.at(S, 1.74, Z + 0.06, 0, () => sign(k, o < 0 ? 'BRIE' : 'GOUDA', { cloth: o < 0 ? 0x15606c : 0x7c1f30, round: o < 0 }), -0.4); k.lamp(X - o * 1.44, 2.18, Z, 0.52);
    k.of('iron', INK.iron).turn(-X, 0.72, Z, [[0.065, 0], [0.042, 0.12], [0.034, 0.9]], 6); k.pipe([[-X, 1.6, Z], [-X + o * 0.03, 1.86, Z], [-X + o * 0.2, 1.98, Z], [-X + o * 0.36, 1.88, Z]], [0.034, 0.03, 0.024, 0.016], 5); k.lamp(-X + o * 0.35, 1.88, Z, 0.48);
  });
  stand(k);
}

// ---------- the road out of town ----------
// What the Gate frames: a dark cart road, two old gateposts, what is left of a wall, pines bent over the road, and in the mist behind them the ruin of an older gate.
// The cats come up this road, and their eyes have to stay the brightest thing on it. So nothing here is lit, all of it stands dark against the mist, and out of their way.
const RUIN = -43, POST = -28.6, soft = (a, b, v) => { const f = min(1, max(0, (v - a) / (b - a))); return f * f * (3 - 2 * f); };
// The land out there: level as far as the cats start, then the road climbs a brow between two banks and is gone behind it. What lies beyond is only shapes in the mist.
const rise = (x, z) => { const a = abs(x); return (1.8 - 0.17 * cos(a * 2.6) + 0.1 * sin(x * 1.7 + 1)) * soft(-30, -35.5, z) * (1 - 0.6 * soft(-37.5, -50, z)) * (1 - soft(11, 17, a)) + (0.5 + 0.25 * sin(z * 0.6 + (x > 0 ? 2 : 0))) * soft(3.1, 6, a) * (1 - soft(8, 16.5, a)) * soft(-20.5, -27, z); };
function pass(k) {
  const NIGHT = 0x2b2447, stone = (...a) => k.vary(NIGHT, 0.16).block(...a); k.open = 0.72;
  // The paving ends at a worn sill under the arch, and trodden earth over old flags goes on. It lies just over the paved road, whose puddles would shine all the way to the hills.
  for (let i = 0; i < 6; i++) k.of('block').vary(INK.deep, 0.14).block((i - 2.5) * 1.02 + k.r(-0.02, 0.02), 0, -19.12 + k.r(-0.02, 0.02), 1.0, 0.07, 0.4, { c: 0.022, faces: 'udf', ry: k.r(-0.015, 0.015) });
  const Z = [-19.16, -22, -25, -28.5, -30.5, -32, -33.6, -35.5, -38, -43, -50, -58], N = Z.length - 1, at0 = X => (u, v) => { const x = X[round(u * (X.length - 1))], z = Z[round(v * N)]; return [x, rise(x, z) + (abs(x) < 3 ? 0.016 : abs(x) > 16 ? -0.1 : -0.012), z]; };
  k.of('flag').sheet(5, N, at0([-2.98, -1.9, -0.7, 0.7, 1.9, 2.98]), (u, v) => { const i = round(u * 5), q = (i === 1 || i === 4 ? 0.72 : 1) * (0.86 + 0.26 * sin(v * 40 + i * 2)); return [0.046 * q, 0.04 * q, 0.072 * q, 0.75]; });
  for (const s of [-1, 1]) k.of('wild').sheet(5, N, at0([2.96, 4.1, 5.8, 8.4, 12, 17].map(x => s * x).sort((a, b) => a - b)), (u, v) => { const q = 0.62 + 0.2 * sin(v * 31 + u * 9 + s); return [0.013 * q, 0.034 * q, 0.034 * q, 0.6]; });
  // The gateposts, with the cats' banners hung on them. One leans and has kept its ball; the other has lost its head.
  for (const s of [-1, 1]) k.at(s * 4.3, 0, POST, s * 0.12, () => {
    k.of('block'); const n = s < 0 ? 7 : 6; for (let i = 0; i < n; i++) stone(k.r(-0.05, 0.05), 0.27 + i * 0.56, k.r(-0.04, 0.04), 0.96 - i * 0.02, 0.55, 0.92, { c: 0.05, ry: k.r(-0.08, 0.08), faces: i === n - 1 ? 'lruf' : 'lrf', foot: i ? 1 : 0.5 });
    if (s < 0) { stone(0, 4.02, 0, 1.24, 0.2, 1.2, { c: 0.05, faces: 'lrduf' }); k.turn(0, 4.11, 0, [[0.2, 0], [0.13, 0.09], [0.29, 0.24], [0.32, 0.42], [0.2, 0.62], [0, 0.7]], 7); } else { stone(0.12, 3.52, 0, 0.6, 0.36, 0.7, { c: 0.06, rz: 0.3, faces: 'lruf' }); stone(1.05, 0.2, 0.7, 0.7, 0.42, 0.62, { c: 0.07, ry: 0.7, rz: 0.12, faces: 'lruf' }); }
  }, 0, s * 0.05);
  // A low wall on both sides, broken here and there.
  k.of('block'); for (const s of [-1, 1]) [0.95, 0.88, 0.46, 0, 0.7, 1.02, 0.34, 0.8, 0.52].forEach((h, i, l) => { h = l[(i + (s > 0 ? 4 : 0)) % l.length]; if (h) stone(s * (3.5 + k.r(-0.1, 0.12)), h / 2 - 0.06 + rise(3.5, -34.5 - i * 1.95), -34.5 - i * 1.95, 0.6, h, 1.78, { c: 0.07, ry: k.r(-0.06, 0.06), rx: k.r(-0.05, 0.05), faces: 'lruf' }); });
  // The older gate. Half of its arch still stands.
  const A = 2.35, G = rise(0, RUIN) - 0.1, Y = G + 1.95, n = 12, at = (i, r) => { const a = PI * (1 - i / n); return [cos(a) * r, Y + sin(a) * r]; };
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) stone(s * (A + 0.52 + k.r(-0.03, 0.03)), G + 0.32 + i * 0.65, RUIN, 1.1 - (i % 2) * 0.12, 0.63, 1.1, { c: 0.06, ry: k.r(-0.05, 0.05), faces: 'lruf', foot: i ? 1 : 0.5 });
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]) { const t = A + (i % 2 ? 0.78 : 0.92) - (i === 7 ? 0.24 : 0), g = 0.05; k.vary(NIGHT, 0.16).cut([at(i + g, A), at(i + 1 - g, A), at(i + 1 - g, t), at(i + g, t)], RUIN - 0.5, 0.98 + (i % 2) * 0.06, { c: 0.05 }); }
  for (const [x, z, s, ry] of [[1.5, -41.6, 0.62, 0.5], [2.3, -42.1, 0.5, 1.1], [-4.6, -42, 0.7, 0.3]]) stone(x, rise(x, z) + s * 0.36, z, s * 1.3, s * 0.8, s, { c: 0.07, ry, rz: 0.14, faces: 'lruf' });
  k.open = 1; for (const [x, z, h, lean] of [[-6.4, -30.5, 7.4, 1.9], [6.9, -34.2, 8.2, -2.5], [-5.2, -38.6, 7.2, 2.1], [5.1, -46.8, 7.8, -1.9], [-4.9, -50, 8.4, 1.6], [9, -28.4, 6.8, -1.3], [-9.6, -35.6, 8.6, 1.4], [10.2, -41.5, 9.2, -1.2]]) k.at(0, rise(x, z), 0, 0, () => gnarl(k, x, z, h, lean));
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
  for (const [x, y, z, s, cat] of FLAGS) { if (!cat) { if (abs(x) > 5) { k.of('beam', INK.oak).pipe([[x - 0.72 * s, y + 0.02, z + 0.02], [x + 0.72 * s, y + 0.02, z + 0.02]], 0.035, 5); k.of('gold', INK.gold); for (const e of [-1, 1]) k.turn(x + e * 0.74 * s, y - 0.04, z + 0.02, [[0, 0], [0.065, 0.06], [0, 0.12]], 6); } continue; } const e = x < 0 ? -1 : 1; if (z < -25) { k.of('post', INK.dark).pipe([[x + e * 0.95, y + 0.04, z - 0.03], [x - e * 0.75, y + 0.05, z - 0.03]], 0.04, 4); continue; } k.of('post', INK.dark).pipe([[x + e * 0.8, 0, z - 0.06], [x + e * 0.88, 1.6, z - 0.06], [x + e * 0.76, 3.9, z - 0.06]], [0.09, 0.07, 0.05], 5); k.pipe([[x + e * 0.95, y + 0.04, z - 0.03], [x - e * 0.75, y + 0.05, z - 0.03]], 0.04, 4); k.of('iron', INK.iron).turn(x + e * 0.76, 3.85, z - 0.06, [[0.07, 0], [0.1, 0.08], [0, 0.42]], 5); }
  for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, x = 6 + (i * 5.3) % 40; if (x > 11) fir(k, s * x, -24 - (i * 7.7) % 40, 3.4 + (i % 4) * 1.05, 1.55); }
  // Some stand close under the walls, for whoever looks out over them from the alley or the cellar.
  for (const [x, z, h] of [[-19.4, -13, 3.9], [-21.6, -8.6, 3.3], [-19.7, -3.4, 3.5], [-22.4, 0.6, 4], [-20, 5.4, 3.2], [-21.8, 10.2, 3.8], [-19.6, 15.6, 3.4], [20.8, -6.4, 3.8], [22.6, -1.6, 3.3], [20.6, 2.6, 3.6], [22.4, 7.6, 3.9], [20.9, 13, 3.3]]) fir(k, x, z, h, 1.35);
  { const out = new Kit(b, 77); out.fine(() => pass(out)); } return b;
}

// The phone's wide view can see all three columns at once. Compact each
// column's index in its original order, omitting faces turned away from every
// eye within a small radius. The slice ranges and house offsets stay valid
// in the original list. A swaying leaf can change its winding, so keep both sides.
// The shadow camera is orthographic. It draws back faces, tested against the
// direction of the moonlight instead of the position of the eye.
function frontFaces(mesh, shadow = false) {
  const g = mesh.geometry, ix = g.index, source = ix.array, front = source.slice();
  const { position, look } = g.attributes;
  const room = shadow ? .005 : 1.25;
  const planes = new Float32Array(source.length / 3 * 4), prefix = new Uint32Array(source.length / 3 + 1);
  const a = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3();
  for (let i = 0, k = 0; i < source.length; i += 3, k += 4) {
    const x = source[i], y = source[i + 1], z = source[i + 2];
    if (look && (look.array[4 * x] === SKIN.leaf || look.array[4 * y] === SKIN.leaf || look.array[4 * z] === SKIN.leaf)) continue;
    a.fromBufferAttribute(position, x);
    u.fromBufferAttribute(position, y).sub(a).cross(v.fromBufferAttribute(position, z).sub(a)).normalize();
    u.toArray(planes, k);
    planes[k + 3] = room + .001 - (shadow ? 0 : a.dot(u));
  }
  const range = mesh.onBeforeRender, eye = new T.Vector3(), last = new T.Vector3();
  let sent = -1, first = 0, size = 0;
  ix.setUsage(T.DynamicDrawUsage);
  function compact() {
    // show() also marks the source dirty whenever a house starts or stops fading.
    if (sent !== ix.version || last.distanceToSquared(eye) > room * room) {
      last.copy(eye);
      let n = 0;
      for (let i = 0, k = 0; i < source.length; i += 3, k += 4) {
        // A hidden house has a run of zero indices in the source.
        if (source[i] !== source[i + 1] && planes[k] * eye.x + planes[k + 1] * eye.y + planes[k + 2] * eye.z + planes[k + 3] >= 0) {
          front[n++] = source[i]; front[n++] = source[i + 1]; front[n++] = source[i + 2];
        }
        prefix[i / 3 + 1] = n;
      }
      ix.clearUpdateRanges(); ix.addUpdateRange(0, n); ix.needsUpdate = true; sent = ix.version;
    }
    // Bind one buffer of constant size. Only its live prefix needs uploading.
    const { start, count } = g.drawRange, from = prefix[start / 3];
    first = start; size = count;
    ix.array = front;
    g.setDrawRange(from, prefix[min(source.length, start + count) / 3] - from);
  }
  function restore() {
    if (ix.array === front) { ix.array = source; g.setDrawRange(first, size); }
  }
  function full() {
    if (sent >= 0) { ix.clearUpdateRanges(); ix.needsUpdate = true; sent = -1; }
  }
  if (shadow) {
    mesh.onBeforeShadow = (r, m, c, light, geometry, depth) => {
      if (depth.side !== T.BackSide || !light.isOrthographicCamera) return full();
      light.getWorldDirection(eye);
      compact();
    };
    mesh.onAfterShadow = restore;
  } else {
    mesh.onBeforeRender = (renderer, scene, camera, geometry, material) => {
      range(renderer, scene, camera);
      if (!camera.isPerspectiveCamera || material?.side !== T.FrontSide) return full();
      eye.setFromMatrixPosition(camera.matrixWorld);
      compact();
    };
    mesh.onAfterRender = restore;
  }
}

export class Town {
  // paint: the material for everything here.
  constructor(scene, paint, order = cacheOrder) {
    const still = this.still = new Fixed();
    // What fadeFor() in world.js thins out: the box to test, the outline that shows instead, and the house on its own.
    this.fade = HOUSES.map((spec, i) => { const b = new Builder(), f = house(b, ...spec, i); f.piece = still.add(b); scene.add(f.edges); return f; });
    const others = still.add(rest(new Builder())), land = new Builder(); { const k = new Kit(land).of('wild', 0x26493c); for (const [x0, x1, z0, z1] of [[-350, 350, -270, -150], [-350, -150, -150, 150], [150, 350, -150, 150]]) k.flat([x0, -0.06, z1], [x1, -0.06, z1], [x1, -0.06, z0], [x0, -0.06, z0], [0, 1, 0]); } still.add(land, { casts: false });      // the land further out than the meadow of backdrop.js
    // The two sides of town, with the houses, are columns of their own: whoever walks up Main Street does not pay for the gardens behind them. The land shows in every picture.
    trim(still.build(scene, 'town', paint, order)); inSight(still, [...this.fade.map(f => [f.piece, 0]), [others + 1, -1], [others, 1]], { edges: [-8, 8], above: !Kit.rich });
    if (!Kit.rich) {
      const plan = still.above.geometry;
      order?.(plan.index.array, plan.attributes.position.count);
      for (const part of still.parts) frontFaces(part);
      frontFaces(still.cast, true);
    }
    this.fade.forEach((f, i) => { const mat = town(), m = f.ghost = new T.Mesh(still.piece(f.piece), mat); f.mats = [mat]; m.name = `house ${i}, see-through`; m.receiveShadow = true; m.visible = false; scene.add(m); });
    this.banners = banners(); this.textures = [this.banners.material.map]; scene.add(this.banners);
  }
}
