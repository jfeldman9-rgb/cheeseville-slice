// Traps and cannons, and the chalk marks that show where the next ones go.
import * as T from 'three';
import { Builder, G, GOLD, DARK } from './geom.js';
import { things } from './props.js';
import { SPOTS } from './config.js';

const { PI, sin, cos, max } = Math, W = 0xffffff, BLACK = 0x1d0c28, PARTS = ['web', 'body', 'turret'], GONE = new T.Matrix4().makeScale(0, 0, 0);
// Cheese darkens as it ages, and a trap that has gone off is grey until it is ready again. Those colours are not in the shapes, which are white there,
// but in the tint of the joint they hang from. So a trap is built once and can change colour in the middle of a fight for nothing.
const of = (...l) => l.map(c => new T.Color(c)), AGES = of(0xffc02e, 0xf78f1c, 0xd8600f), TINTS = { own: of(W, W), cheese: of(W, 0x6f6788), pale: of(0xefa52c, 0x7d7596), hole: of(0xa84c0c, 0x4f4766) };      // ready, gone off

// Builds one kind of trap, w metres wide. to(part, tint) is the Builder to use: tint is one of TINTS, and `own` keeps the colours it is given.
function build(type, w, to) {
  if (type === 'net') {                // square lattice on four corner pegs
    // The web is its own part: it whips away when the net goes off, then grows back until the net is ready again.
    const r = 1.6, web = to('web', 'cheese').of('cheese'); for (let i = -3; i <= 3; i++) { web.add(G.box, W, i * r / 3, 0.17, 0, 0.09, 0.07, r * 2); web.add(G.box, W, 0, 0.19, i * r / 3, r * 2, 0.07, 0.09); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { to('body', 'own').of('timber').add(G.rod, 0x6a3824, sx * r, 0.35, sz * r, 0.1, 0.7, 0.1); to('body', 'cheese').of('cheese').add(G.small, W, sx * r, 0.75, sz * r, 0.16); }
  } else if (type === 'wall') {        // tall blocks right across the street
    const n = Math.round(w / 1.15), block = k => to('body', k).of(k === 'hole' ? 'plain' : 'cheese');
    for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) { const x = (i - (n - 1) / 2) * w / n; block(y % 2 === i % 2 ? 'cheese' : 'pale').add(G.box, W, x, 0.42 + y * 0.8, 0, w / n - 0.05, 0.76, 0.85); for (const s of [-1, 1]) block('hole').add(G.cyl, W, x + (y ? 0.18 : -0.2), 0.45 + y * 0.8, s * 0.43, 0.13, 0.04, 0.13, PI / 2); block('hole').add(G.cyl, W, x + 0.1, 1.61, 0.1, 0.12, 0.03, 0.12); }
  } else if (type === 'swiss') {       // round slab with black holes
    to('body', 'cheese').of('cheese').add(G.cyl, W, 0, 0.1, 0, 1.75, 0.2, 1.75); for (const [x, z, r] of [[0, 0.1, 0.5], [-1, -0.5, 0.36], [0.95, -0.6, 0.4], [-0.75, 0.95, 0.33], [0.9, 0.85, 0.3], [0, -1.15, 0.27]]) to('body', 'own').of('plain').add(G.cyl, BLACK, x, 0.19, z, r, 0.05, r);
  } else if (type === 'gouda') {
    to('body', 'own').of('iron').add(G.cyl, DARK, 0, 0.2, 0, 1, 0.4, 1); to('body', 'own').of('gilt').add(G.cyl, GOLD, 0, 0.42, 0, 0.85, 0.08, 0.85);
    const t = to('turret', 'own'); t.of('timber').add(G.box, 0x74402c, 0, 0.75, 0, 0.9, 0.5, 1); to('turret', 'cheese').of('cheese').add(G.cyl, W, 0, 1.15, 0.35, 0.36, 1.7, 0.36, PI / 2); t.of('brass').add(G.cyl, 0x9a5f14, 0, 1.15, 1.15, 0.43, 0.2, 0.43, PI / 2); t.of('plain').add(G.cyl, BLACK, 0, 1.15, 1.27, 0.3, 0.06, 0.3, PI / 2);
    t.of('gilt'); for (const s of [-1, 1]) t.add(G.cyl, GOLD, s * 0.6, 0.75, 0, 0.45, 0.16, 0.45, 0, 0, PI / 2);
  }
}
// Blue mould, on the oldest cheese only. On a wall it throws a shadow, as the rest of the wall does.
function mould(type, w) {
  const b = new Builder().of('gem'), wall = type === 'wall'; for (let i = 0; i < 9; i++) b.add(G.small, 0x5a8cff, sin(i * 2.4) * (wall ? w / 2.4 : 1.2), wall ? 0.5 + (i % 4) * 0.35 : type === 'net' ? 0.23 : 0.2, wall ? 0.42 : cos(i * 2.4) * 1.2, 0.07); return b.build();
}

export class Items {
  constructor(scene, stage) {
    this.scene = scene; this.paint = things(stage); this.dark = stage.shadows.still; this.at = {}; this.kinds = {}; this.first = {}; for (const s of SPOTS) this.first[s.id] = stage.room(4); stage.players.push(this);
    this.chalk = stage.paint('chalk', () => new T.MeshBasicMaterial({ transparent: true, opacity: 0.4 }), { full: false });
  }
  // Each kind of trap is built the first time it is wanted, and kept. joints: the [part, tint] of every joint it hangs from.
  kind(type, w, chalk) {
    const key = `${type}${chalk ? ' in chalk' : ''}${type === 'wall' ? ' ' + w : ''}`; if (this.kinds[key]) return this.kinds[key];
    // Chalk is one see-through colour, so there the order counts: every part stays in one piece, and they go from the ground up.
    const list = [], to = (part, tint) => { if (chalk) tint = 'own'; let g = list.find(g => g.part === part && g.tint === tint); if (!g) list.push(g = { part, tint, b: new Builder() }); return g.b; };
    build(type, w, to); if (chalk) list.sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part)); const parts = list.map(({ b }, joint) => ({ geo: b.build(), joint })); let reach = 0;
    for (const { geo } of parts) { geo.computeBoundingSphere(); const s = geo.boundingSphere; reach = max(reach, s.center.length() + s.radius); }
    const k = this.kinds[key] = { joints: list.map(g => [g.part, g.tint]), reach: reach * 1.3, shape: null, dark: null, mould: null, bumps: null };      // some room for a cannon that rears back or a wall that has slumped
    if (chalk) { k.shape = this.chalk.shape(parts.map(p => ({ ...p, color: W }))); return k; }
    const casts = parts.filter(p => type === 'wall' || list[p.joint].part === 'turret'); k.shape = this.paint.shape(parts); if (casts.length) k.dark = this.dark.shape(casts); return k;
  }
  // state: {type, age, chalk, spent}, or null for an empty spot. Returns {group, type, key, body, web, turret}: move, turn, stretch or hide the last three at will.
  set(spot, def, state) {
    const key = state ? `${state.type}${state.age}${state.chalk ? 'c' : ''}${state.spent ? 's' : ''}` : '', old = this.at[spot];
    if (old && old.key === key) return old;
    if (old) { this.scene.remove(old.group); delete this.at[spot]; }
    if (!state) return null;
    const { type, age, chalk, spent } = state, w = def.w || 2, kind = this.kind(type, w, chalk), it = { group: new T.Group(), type, key, kind, joint: this.first[spot], age, chalk: !!chalk, spent: !!spent, mouldy: age === 2 && !chalk && (!spent || type === 'net') };
    for (const [part] of kind.joints) if (!it[part]) it.group.add(it[part] = new T.Object3D()); if (type === 'wall' && spent) it.body.scale.set(1, 0.22, 1.3);
    if (it.mouldy && !kind.mould) { const on = type === 'net' ? 'web' : 'body', free = kind.joints.findIndex(([p, t]) => p === on && t === 'own'), blobs = [{ geo: mould(type, w), joint: free < 0 ? kind.joints.push([on, 'own']) - 1 : free }]; kind.mould = this.paint.shape(blobs); if (type === 'wall') kind.bumps = this.dark.shape(blobs); }
    it.group.name = `${type} at ${spot}`; it.group.position.set(def.x, 0, def.z); if (def.side) it.group.rotation.y = PI / 2; this.scene.add(it.group); return this.at[spot] = it;
  }
  draw(stage) {
    for (const spot in this.at) {
      const it = this.at[spot], { kind, joint, spent } = it, p = it.group.matrixWorld.elements;
      for (let i = 0; i < kind.joints.length; i++) { const [part, tint] = kind.joints[i], o = it[part]; stage.move(joint + i, o.visible ? o.matrixWorld : GONE, tint === 'cheese' && !spent ? AGES[it.age] : TINTS[tint][spent ? 1 : 0]); }
      if (kind.dark) this.dark.put(kind.dark, joint); if (it.mouldy && kind.bumps) this.dark.put(kind.bumps, joint); if (!stage.sees(p[12], p[13], p[14], kind.reach)) continue;
      if (it.chalk) this.chalk.put(kind.shape, joint); else this.paint.put(kind.shape, joint); if (it.mouldy) this.paint.put(kind.mould, joint);
    }
  }
}
