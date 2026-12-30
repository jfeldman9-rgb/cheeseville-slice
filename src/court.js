// The court: a flat cobbled turntable let into the street, and the four cogs that drive it. Only its brass gate stands up, and that is knee high and see-through.
import * as T from 'three';
import { Builder, G, GOLD, BRASS, STONE, STONE2, ROOF2, GAP } from './geom.js';
import { street } from './paint.js';
import { Fixed } from './batch.js';
import { things } from './props.js';
import { ARC_HALF, ARC_R } from './config.js';

const { PI, sin, cos } = Math, COG_AT = 7.62, PITS = [1, 3, 5, 7].map(k => k * PI / 4), M = new T.Matrix4();

// A flat brass cog.
function cog(b, r, teeth, y, h, color = BRASS) {
  b.add(G.disc, color, 0, y, 0, r, h, r);
  for (let i = 0; i < teeth; i++) { const a = i * 2 * PI / teeth; b.add(G.box, color, sin(a) * r, y, cos(a) * r, r * PI / teeth * 0.95, h, 0.3, 0, a); }
}
// A flush ring of kerb stones, broken where the cogs sit in the street. It does not turn, so ground.js draws it.
export function kerb(b) {
  for (let i = 0; i < 64; i++) { const a = i / 64 * PI * 2; if (PITS.some(p => Math.abs(p - a) < 0.17)) continue; b.add(G.box, i % 2 ? STONE : STONE2, cos(a) * 6.72, 0.02, sin(a) * 6.72, 0.5, 0.12, 0.62, 0, -a); }
  for (const p of PITS) {
    const x = cos(p) * COG_AT, z = sin(p) * COG_AT; b.of('plain').add(G.disc, GAP, x, 0.005, z, 1.42, 0.03, 1.42); b.of('stone');
    for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2, px = x + cos(a) * 1.56, pz = z + sin(a) * 1.56; if (Math.hypot(px, pz) > 6.8) b.add(G.box, i % 2 ? STONE : STONE2, px, 0.04, pz, 0.36, 0.16, 0.5, 0, -a); }
  }
}
// b holds what lies flat, gate what stands up.
function floor() {
  const b = new Builder(), stones = [0x8f66b3, 0x7e57a5, 0x9a73bc, 0x865fab];
  b.add(G.disc, GAP, 0, 0, 0, 6.42, 0.03, 6.42); b.of('stone');
  for (let k = 0, r = 1.32; r < 5.7; r += 0.545, k++) { const n = Math.round(r * 2 * PI / 0.7), w = 2 * PI * r / n; for (let j = 0; j < n; j++) { const a = (j + (k % 2) / 2) * 2 * PI / n; b.add(G.box, stones[(j * 3 + k) % 4], r * sin(a), 0.036, r * cos(a), w - 0.075, 0.05, 0.475, 0, a); } }
  // brass: a toothed ring round the edge, four spokes, and a cog like a cheese in the middle
  b.of('brass'); for (let j = 0; j < 72; j++) { const a = j * PI / 36; b.add(G.box, j % 2 ? BRASS : 0xb87519, 5.98 * sin(a), 0.045, 5.98 * cos(a), 0.525, 0.06, 0.3, 0, a); if (j % 2) b.add(G.box, BRASS, 6.23 * sin(a), 0.045, 6.23 * cos(a), 0.3, 0.06, 0.24, 0, a); }
  for (let j = 0; j < 4; j++) { const a = j * PI / 2 + PI / 4; b.add(G.box, BRASS, 3.4 * sin(a), 0.045, 3.4 * cos(a), 0.15, 0.05, 4.9, 0, a); }
  b.of('polished'); cog(b, 0.86, 12, 0.055, 0.07, GOLD); b.of('worn'); for (const [x, z, r] of [[0.3, 0.2, 0.2], [-0.35, -0.1, 0.24], [0.1, -0.45, 0.15]]) b.add(G.cyl, ROOF2, x, 0.085, z, r, 0.02, r);
  // The gate that swings between the cellar and Main Street. At angle 0 it closes the cellar.
  const gate = new Builder();
  for (let i = 0; i <= 12; i++) {
    const a = -ARC_HALF + i * ARC_HALF / 6, x = cos(a) * ARC_R, z = sin(a) * ARC_R;
    gate.of(i % 2 ? 'polished' : 'iron').add(G.box, i % 2 ? GOLD : 0x3a2050, x, 0.1, z, 0.44, 0.13, 0.63, 0, -a); gate.of('brass');
    for (const y of [0.36, 0.72]) gate.add(G.box, BRASS, x, y, z, 0.065, 0.065, 0.65, 0, -a);
    if (i % 2) { for (const s of [-1, 1]) gate.add(G.box, 0xb87519, x, 0.54, z, 0.04, 0.04, 0.72, s * 0.52, -a); }
    else { gate.add(G.rod, BRASS, x, 0.48, z, i % 12 ? 0.05 : 0.085, 0.8, i % 12 ? 0.05 : 0.085); gate.add(G.small, 0xffc23e, x, i % 12 ? 0.92 : 1, z, i % 12 ? 0.11 : 0.16); }
  }
  return { b, gate };
}

export class Court {
  constructor(scene, stage) {
    const g = this.group = new T.Group(); g.name = 'court'; scene.add(g);
    const { b, gate } = floor(), whole = new Fixed(); whole.add(gate, { casts: false }); whole.add(b, { casts: false }); this.floor = whole.build(g, 'court floor', street({ vertexColors: true }, true));
    // Its shadow goes in with those of the other things that move.
    this.joint = stage.room(1); this.dark = stage.shadows.moving.shape([{ geo: gate.build() }]);
    const c = new Builder().of('brass'); cog(c, 1.06, 13, 0.07, 0.1); c.add(G.disc, 0x9a5f14, 0, 0.125, 0, 0.8, 0.02, 0.8); c.of('plain'); for (let i = 0; i < 5; i++) c.add(G.cyl, GAP, sin(i * 1.257) * 0.5, 0.135, cos(i * 1.257) * 0.5, 0.18, 0.02, 0.18); c.of('gilt').add(G.cyl, GOLD, 0, 0.16, 0, 0.2, 0.1, 0.2);
    this.paint = things(stage); this.cog = this.paint.shape([{ geo: c.build() }]); this.cogs = stage.room(PITS.length); this.stage = stage; stage.players.push(this); this.turn(0);
  }
  turn(angle) {
    if (this.angle === angle) return; this.angle = angle; this.group.rotation.y = angle;
    PITS.forEach((p, i) => this.stage.move(this.cogs + i, M.makeRotationY(-angle * 36 / 13 + p + i * 0.24).setPosition(cos(p) * COG_AT, 0, sin(p) * COG_AT)));
  }
  draw(stage) {
    stage.move(this.joint, this.group.matrixWorld); stage.shadows.moving.put(this.dark, this.joint);
    for (let i = 0; i < PITS.length; i++) if (stage.sees(cos(PITS[i]) * COG_AT, 0, sin(PITS[i]) * COG_AT, 1.4)) this.paint.put(this.cog, this.cogs + i);
  }
}
