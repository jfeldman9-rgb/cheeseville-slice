// Traps and cannons, and the chalk marks that show where the next ones go.
import * as T from 'three';
import { Builder, G, GOLD, DARK } from './geom.js';
import { things } from './props.js';
import { SPOTS } from './config.js';

const { PI, sin, cos } = Math, AGE_TINT = [0xffc02e, 0xf78f1c, 0xd8600f], near = new T.Sphere();
const PARTS = ['web', 'body', 'turret'];       // from the ground up, which is also the order the chalk ones have to be drawn in

// Builds { part: Builder } for one kind of trap.
function build({ type, age, spent }, w) {
  const b = new Builder().of('cheese'), parts = { body: b }, c = spent ? 0x6f6788 : AGE_TINT[age], hole = spent ? 0x4f4766 : 0xa84c0c;
  if (type === 'net') {                // square lattice on four corner pegs
    const r = 1.6;
    // The web is its own piece: it whips away when the net goes off, then grows back until the net is ready again.
    const web = parts.web = new Builder().of('cheese'); for (let i = -3; i <= 3; i++) { web.add(G.box, c, i * r / 3, 0.17, 0, 0.09, 0.07, r * 2); web.add(G.box, c, 0, 0.19, i * r / 3, r * 2, 0.07, 0.09); }
    if (age === 2) for (let i = 0; i < 9; i++) web.add(G.small, 0x5a8cff, sin(i * 2.4) * 1.2, 0.23, cos(i * 2.4) * 1.2, 0.07);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.of('timber').add(G.rod, 0x6a3824, sx * r, 0.35, sz * r, 0.1, 0.7, 0.1); b.of('cheese').add(G.small, c, sx * r, 0.75, sz * r, 0.16); }
  } else if (type === 'wall') {        // tall blocks right across the street
    const n = Math.round(w / 1.15);
    for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) { const x = (i - (n - 1) / 2) * w / n; b.add(G.box, y % 2 === i % 2 ? c : spent ? 0x7d7596 : 0xefa52c, x, 0.42 + y * 0.8, 0, w / n - 0.05, 0.76, 0.85); for (const s of [-1, 1]) b.add(G.cyl, hole, x + (y ? 0.18 : -0.2), 0.45 + y * 0.8, s * 0.43, 0.13, 0.04, 0.13, PI / 2); b.add(G.cyl, hole, x + 0.1, 1.61, 0.1, 0.12, 0.03, 0.12); }
  } else if (type === 'swiss') {       // round slab with black holes
    b.add(G.cyl, c, 0, 0.1, 0, 1.75, 0.2, 1.75); for (const [x, z, r] of [[0, 0.1, 0.5], [-1, -0.5, 0.36], [0.95, -0.6, 0.4], [-0.75, 0.95, 0.33], [0.9, 0.85, 0.3], [0, -1.15, 0.27]]) b.add(G.cyl, 0x1d0c28, x, 0.19, z, r, 0.05, r);
  } else if (type === 'gouda') {
    b.of('stone').add(G.cyl, DARK, 0, 0.2, 0, 1, 0.4, 1); b.of('gold').add(G.cyl, GOLD, 0, 0.42, 0, 0.85, 0.08, 0.85);
    const t = parts.turret = new Builder().of('timber'); t.add(G.box, 0x74402c, 0, 0.75, 0, 0.9, 0.5, 1); t.of('cheese').add(G.cyl, c, 0, 1.15, 0.35, 0.36, 1.7, 0.36, PI / 2); t.of('brass').add(G.cyl, 0x9a5f14, 0, 1.15, 1.15, 0.43, 0.2, 0.43, PI / 2); t.of('plain').add(G.cyl, 0x1d0c28, 0, 1.15, 1.27, 0.3, 0.06, 0.3, PI / 2);
    t.of('gold'); for (const s of [-1, 1]) t.add(G.cyl, GOLD, s * 0.6, 0.75, 0, 0.45, 0.16, 0.45, 0, 0, PI / 2);
  }
  if (age === 2 && !spent && type !== 'net') for (let i = 0; i < 9; i++) b.add(G.small, 0x5a8cff, sin(i * 2.4) * (type === 'wall' ? w / 2.4 : 1.2), type === 'wall' ? 0.5 + (i % 4) * 0.35 : 0.2, type === 'wall' ? 0.42 : cos(i * 2.4) * 1.2, 0.07);
  return parts;
}

export class Items {
  constructor(scene, stage) {
    this.scene = scene; this.paint = things(stage); this.dark = stage.shadows.still; this.at = {}; this.shapes = {}; this.joints = Object.fromEntries(SPOTS.map(s => [s.id, stage.room(PARTS.length)])); stage.players.push(this);
    this.chalk = stage.paint('chalk', () => new T.MeshBasicMaterial({ transparent: true, opacity: 0.4 }), { full: false });
  }
  // Every kind of trap is built once and kept: a corner of it is a few numbers in batch.js's texture.
  shape(state, w) {
    const { type, age, chalk, spent } = state, key = `${type}${age}${chalk ? 'c' : ''}${spent ? 's' : ''}${type === 'wall' ? w : ''}`; if (this.shapes[key]) return this.shapes[key]; const out = this.shapes[key] = {};
    for (const [k, b] of Object.entries(build(state, w))) {
      const geo = b.build(), casts = !chalk && (k === 'turret' || type === 'wall'); geo.computeBoundingSphere();
      out[k] = { ball: geo.boundingSphere, shape: chalk ? this.chalk.shape([{ geo, color: 0xffffff }]) : this.paint.shape([{ geo }]), dark: casts ? this.dark.shape([{ geo }]) : null };
    }
    return out;
  }
  // state: {type, age, chalk, spent}, or null for an empty spot. Returns {group, type, body, web, turret}: move, turn, stretch or hide the last three at will.
  set(spot, def, state) {
    const key = state ? `${state.type}${state.age}${state.chalk ? 'c' : ''}${state.spent ? 's' : ''}` : '', old = this.at[spot];
    if (old && old.key === key) return old;
    if (old) { this.scene.remove(old.group); delete this.at[spot]; }
    if (!state) return null;
    const w = def.w || 2, shape = this.shape(state, w), it = { group: new T.Group(), type: state.type, key, chalk: !!state.chalk, shape, joint: this.joints[spot] }; if (!state.chalk) this.shape({ ...state, spent: !state.spent }, w);      // so that nothing is left to build in the middle of a fight
    for (const k of PARTS) if (shape[k]) it.group.add(it[k] = new T.Object3D()); if (state.type === 'wall' && state.spent) it.body.scale.set(1, 0.22, 1.3);
    it.group.name = `${state.type} at ${spot}`; it.group.position.set(def.x, 0, def.z); if (def.side) it.group.rotation.y = PI / 2; this.scene.add(it.group); return this.at[spot] = it;
  }
  draw(stage) {
    for (const spot in this.at) {
      const it = this.at[spot], paint = it.chalk ? this.chalk : this.paint;
      for (let i = 0; i < PARTS.length; i++) {
        const o = it[PARTS[i]], s = it.shape[PARTS[i]], joint = it.joint + i; if (!o || !o.visible) continue; stage.move(joint, o.matrixWorld); if (s.dark) this.dark.put(s.dark, joint);
        near.copy(s.ball).applyMatrix4(o.matrixWorld); if (stage.sees(near.center.x, near.center.y, near.center.z, near.radius)) paint.put(s.shape, joint);
      }
    }
  }
}
