// Traps and cannons, and the chalk marks that show where the next ones go.
import * as T from 'three';
import { Builder, G, GOLD, DARK } from './geom.js';
import { Kit } from './kit.js';
import { things } from './props.js';
import { SPOTS } from './config.js';

const { PI, sin, cos, min, max } = Math, W = 0xffffff, BLACK = 0x1d0c28, PARTS = ['web', 'body', 'turret'], GONE = new T.Matrix4().makeScale(0, 0, 0);
// Cheese darkens as it ages, and a trap that has gone off is grey until it is ready again. Those colours are not in the shapes, which are white there,
// but in the tint of the joint they hang from. So a trap is built once and can change colour in the middle of a fight for nothing.
const of = (...l) => l.map(c => new T.Color(c)), AGES = of(0xffc02e, 0xf78f1c, 0xd8600f), TINTS = { own: of(W, W), cheese: of(W, 0x6f6788), pale: of(0xefa52c, 0x7d7596), hole: of(0xa84c0c, 0x4f4766) };      // ready, gone off

// Builds one kind of trap, w metres wide. to(part, tint) is the Builder to use: tint is one of TINTS, and `own` keeps the colours it is given.
// A shape whose paint is not shaded (low and high at 1) has its tint exactly as it is written above.
const EVEN = { low: 1, high: 1 };
function build(type, w, to) {
  const kits = new Map(), kit = (part, tint) => { const b = to(part, tint); let k = kits.get(b); if (!k) kits.set(b, k = new Kit(b, 97 + kits.size * 31)); return k; };
  // A hole in cheese: a lip that stands up a little, and a dish that goes dark. It lies flat; turn it with at().
  const hole = (skin, dark, r, n = 8) => { skin.of('rind', W).turn(0, 0, 0, [[r * 1.34, 0], [r, 0.045]], n, { low: 0.95, high: 1.22 }); dark.of('plain', W).turn(0, 0, 0, [[r, 0.045], [0, 0.012]], n, { low: 1, high: 0.32 }); };
  if (type === 'net') {                // ropes of melted cheese, knotted where they cross, slung from four carved pegs
    // The web is its own part: it whips away when the net goes off, then grows back until the net is ready again.
    const r = 1.6, web = kit('web', 'cheese').of('rind', W), lift = (x, z) => 0.1 + 0.42 * (Math.abs(x * z) / (r * r)) ** 3;
    for (let i = -3; i <= 3; i++) for (const turned of [0, 1]) {
      const a = i * r / 3, edge = Math.abs(i) === 3, pts = [], R = []; for (let j = 0; j <= 6; j++) { const u = -r + j * r / 3, x = turned ? u : a, z = turned ? a : u; pts.push([x, lift(x, z) + ((i + j + turned) % 2 ? 0.045 : 0), z]); R.push((edge ? 0.075 : 0.056) * (j % 2 ? 0.86 : 1.12)); }
      web.pipe(pts, R, 4);
      if (!turned) for (let j = 0; j <= 6; j++) { const z = -r + j * r / 3; web.turn(a, lift(a, z) - 0.07, z, [[0.07, 0], [0.13, 0.09], [0, 0.2]], 5, { low: 0.8, high: 1.25, hard: 0.2 }); }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (r + 0.1), z = sz * (r + 0.1), own = kit('body', 'own'); own.of('post', 0x6a3824).turn(x, 0, z, [[0.15, 0], [0.095, 0.38], [0.135, 0.46], [0.135, 0.55], [0.09, 0.62], [0.09, 0.7]], 7, { flat: true, ...EVEN });
      own.of('gold', 0xf8a220).turn(x, 0.16, z, [[0.142, 0], [0.142, 0.07], [0.1, 0.085]], 7, { hard: 2 }); own.turn(x, 0.68, z, [[0.1, 0], [0.15, 0.03], [0.1, 0.06]], 7, { hard: 2 });
      kit('body', 'cheese').of('rind', W).turn(x, 0.72, z, [[0.08, 0], [0.18, 0.09], [0.155, 0.22], [0, 0.29]], 8, { hard: 0.3, high: 1.15 }); web.pipe([[x, 0.52, z], [sx * r, 0.52, sz * r]], 0.06, 4);
    }
  } else if (type === 'wall') {        // a rampart of cheddar right across the street: fat blocks with worn edges, melted together at the joints
    const n = Math.round(w / 1.15), s = w / n, dark = kit('body', 'hole');
    for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) {
      const x = (i - (n - 1) / 2) * s, k = kit('body', y % 2 === i % 2 ? 'cheese' : 'pale'), high = y && i % 2; k.of('rind', W).block(x, 0.41 + y * 0.81 + (high ? 0.07 : 0), y ? 0.02 * (i % 3 - 1) : 0, s - 0.03, 0.8 + (high ? 0.14 : 0), 0.88 - y * 0.06, { c: 0.085, low: 0.74, high: 1.12, rz: 0.012 * ((i * 7 + y * 3) % 5 - 2) });
      for (const [u, v, q] of y ? [[0.2, 0.08, 0.14], [-0.24, -0.16, 0.09], [-0.12, 0.2, 0.06]] : [[-0.22, 0.06, 0.15], [0.24, -0.18, 0.08], [0.16, 0.2, 0.07]]) for (const f of [1, -1]) { if (f < 0 && q < 0.1) continue; const X = x + u * s * f, Y = 0.42 + y * 0.81 + v, Z = f * (0.436 - y * 0.03); k.at(X, Y, Z, f > 0 ? 0 : PI, () => dark.at(X, Y, Z, f > 0 ? 0 : PI, () => hole(k, dark, q), PI / 2), PI / 2); }
      if (y) { const Y = high ? 1.758 : 1.614; k.at(x + 0.12, Y, 0.08, 0, () => dark.at(x + 0.12, Y, 0.08, 0, () => hole(k, dark, 0.12))); }
    }
    // What has run down between the blocks and set.
    const drip = kit('body', 'cheese'); drip.of('rind', W); for (let i = 0; i < n * 2 - 1; i++) { const x = (i - n + 1) * s / 2 + 0.05 * sin(i * 5), l = 0.22 + 0.2 * sin(i * 2.3) ** 2, y = 1.52, z = 0.41; if (i % 2 && i % 4 === 1) continue; drip.pipe([[x, y + 0.06, z - 0.05], [x, y - 0.03, z + 0.015], [x, y - l * 0.7, z + 0.02], [x, y - l, z + 0.02], [x, y - l - 0.06, z]], [0.1, 0.075, 0.05, 0.065, 0.01], 6); }
  } else if (type === 'swiss') {       // a great slab of Swiss with holes to fall into
    const slab = kit('body', 'cheese').of('rind', W), own = kit('body', 'own'); slab.turn(0, 0, 0, [[1.72, 0], [1.8, 0.07], [1.77, 0.16], [1.66, 0.215], [0, 0.22]], 26, { hard: 0.6, low: 0.62, high: 1.02 }); slab.turn(0, 0, 0, [[1.5, 0.219], [1.47, 0.236], [1.4, 0.236], [1.37, 0.219]], 26, { hard: 2, low: 0.8, high: 0.9 });
    for (const [x, z, r] of [[0, 0.1, 0.5], [-1, -0.5, 0.36], [0.95, -0.6, 0.4], [-0.75, 0.95, 0.33], [0.9, 0.85, 0.3], [0, -1.15, 0.27], [-1.24, 0.28, 0.13], [0.38, 1.2, 0.12], [0.62, 0.22, 0.11]]) { const n = r > 0.2 ? 14 : 8, b = min(0.09, r * 0.35); slab.of('rind', W).turn(x, 0.218, z, [[r + b, 0], [r + b * 0.45, 0.034], [r, 0.022]], n, { hard: 0.2, low: 1, high: 1.3 }); own.of('plain', 0x7a3a10).turn(x, 0.218, z, [[r, 0.022], [r * 0.86, 0.012]], n, { low: 1.1, high: 0.45 }); own.of('plain', BLACK).turn(x, 0.218, z, [[r * 0.86, 0.012], [0, 0.01]], n, { low: 1, high: 0.5 }); }
  } else if (type === 'gouda') {       // a field gun: an iron turntable, a carriage on spoked wheels, and a barrel of old Gouda bound in brass
    const base = kit('body', 'own'), t = kit('turret', 'own'), gun = kit('turret', 'cheese');
    base.of('iron', DARK).turn(0, 0, 0, [[1.02, 0], [1.05, 0.09], [0.97, 0.15], [0.9, 0.31], [0.93, 0.36], [0.9, 0.41], [0, 0.42]], 18, { hard: 0.8, low: 0.9, high: 1.3 }); base.of('gold', GOLD).turn(0, 0, 0, [[0.86, 0.41], [0.86, 0.455], [0.74, 0.455], [0.72, 0.415]], 18, { hard: 2 }); for (let i = 0; i < 10; i++) { const a = i * PI / 5; base.block(sin(a) * 0.985, 0.24, cos(a) * 0.985, 0.09, 0.09, 0.06, { c: 0, ry: a, faces: 'lruf' }); }
    t.of('post', 0x74402c); for (const s of [-1, 1]) t.cutSide(s * 0.36, [[0.46, -0.62], [0.46, 0.5], [0.72, 0.62], [1.12, 0.3], [1.24, 0.12], [1.24, -0.12], [1, -0.3], [0.72, -0.66]], 0.13); t.of('beam', 0x5c3022).block(0, 0.6, 0.36, 0.6, 0.15, 0.16, { c: 0.025, faces: 'udbf' }).block(0, 0.6, -0.48, 0.6, 0.15, 0.16, { c: 0.025, faces: 'udbf' });
    t.of('gold', GOLD); for (const s of [-1, 1]) { t.cutSide(s * 0.432, [[0.94, -0.12], [0.94, 0.12], [1.06, 0.17], [1.2, 0.1], [1.2, -0.1], [1.06, -0.17]], 0.03); }
    gun.at(0, 1.15, 0, 0, () => { gun.of('rind', W).turn(0, 0, 0, [[0, -0.66], [0.2, -0.64], [0.34, -0.54], [0.4, -0.38], [0.395, -0.1], [0.35, 0.32], [0.315, 0.8], [0.33, 1.02], [0.38, 1.1]], 14, { hard: 0.4, ...EVEN }); }, PI / 2);
    t.at(0, 1.15, 0, 0, () => {
      t.of('brass', 0xb8741c); for (const [y, r, h] of [[-0.42, 0.4, 0.09], [0.24, 0.365, 0.07], [0.74, 0.33, 0.07]]) t.turn(0, y, 0, [[r - 0.03, -0.01], [r + 0.04, 0.02], [r + 0.04, h], [r - 0.03, h + 0.03]], 12, { hard: 2 });
      t.turn(0, 0, 0, [[0.34, 1.0], [0.45, 1.06], [0.48, 1.14], [0.46, 1.23], [0.38, 1.285], [0.29, 1.28]], 14, { hard: 0.6 }); t.turn(0, 0, 0, [[0, -0.88], [0.09, -0.85], [0.115, -0.77], [0.07, -0.68], [0.12, -0.63]], 8, { hard: 0.3 }); t.of('plain', BLACK).turn(0, 0, 0, [[0.29, 1.28], [0, 1.2]], 14, { low: 1.4, high: 0.2 });
    }, PI / 2);
    for (const s of [-1, 1]) t.at(s * 0.6, 0.86, 0, 0, () => {
      t.of('post', 0x7d4a30).turn(0, 0, 0, [[0.33, -0.055], [0.42, -0.065], [0.42, 0.065], [0.33, 0.055], [0.33, -0.055]], 14, { hard: 2, low: 0.9 }); t.of('iron', DARK).turn(0, 0, 0, [[0.42, -0.07], [0.455, -0.06], [0.455, 0.06], [0.42, 0.07]], 14, { hard: 2, high: 1.3 });
      t.of('post', 0x9a6240); for (let i = 0; i < 8; i++) t.block(sin(i * PI / 4) * 0.21, 0, cos(i * PI / 4) * 0.21, 0.06, 0.065, 0.28, { c: 0, faces: 'lrud', ry: i * PI / 4 }); t.of('gold', GOLD).turn(0, 0, 0, [[0.07, -0.11], [0.12, -0.08], [0.12, 0.08], [0.07, 0.11], [0, 0.13]], 9, { hard: 0.5 });
    }, 0, s * -PI / 2);
  }
}
// The mark on the ground where a trap may go: only its plain outline, because chalk is see-through.
function sketch(type, w, to) {
  if (type === 'net') { const r = 1.6, web = to('web', 'cheese').of('cheese'); for (let i = -3; i <= 3; i++) { web.add(G.box, W, i * r / 3, 0.17, 0, 0.09, 0.07, r * 2); web.add(G.box, W, 0, 0.19, i * r / 3, r * 2, 0.07, 0.09); } for (const sx of [-1, 1]) for (const sz of [-1, 1]) { to('body', 'own').add(G.rod, W, sx * r, 0.35, sz * r, 0.1, 0.7, 0.1); to('body', 'cheese').add(G.small, W, sx * r, 0.75, sz * r, 0.16); } }
  else if (type === 'wall') { const n = Math.round(w / 1.15); for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) to('body', 'cheese').add(G.box, W, (i - (n - 1) / 2) * w / n, 0.42 + y * 0.8, 0, w / n - 0.05, 0.76, 0.85); }
  else if (type === 'swiss') { to('body', 'cheese').add(G.cyl, W, 0, 0.1, 0, 1.75, 0.2, 1.75); }
  else if (type === 'gouda') { to('body', 'own').add(G.cyl, W, 0, 0.2, 0, 1, 0.4, 1); to('turret', 'own').add(G.box, W, 0, 0.75, 0, 0.9, 0.5, 1); to('turret', 'own').add(G.cyl, W, 0, 1.15, 0.35, 0.36, 1.7, 0.36, PI / 2); for (const s of [-1, 1]) to('turret', 'own').add(G.cyl, W, s * 0.6, 0.75, 0, 0.45, 0.16, 0.45, 0, 0, PI / 2); }
}
// Blue mould, on the oldest cheese only: tufts of little glowing caps. On a wall it throws a shadow, as the rest of the wall does.
function mould(type, w) {
  const b = new Builder(), k = new Kit(b), wall = type === 'wall', cap = (x, y, z, r, color) => k.at(x, y, z, 0, () => k.of('wax', color).turn(0, 0, 0, [[r * 0.8, -r * 0.4], [r, r * 0.15], [r * 0.6, r * 0.75], [0, r]], 6, { hard: 0.1, low: 1, high: 1 }), wall ? PI / 2 : 0);
  for (let i = 0; i < 9; i++) { const x = sin(i * 2.4) * (wall ? w / 2.4 : 1.2), y = wall ? 0.5 + (i % 4) * 0.35 : 0.24, z = wall ? 0.43 : cos(i * 2.4) * 1.2; cap(x, y, z, 0.1, 0x5a8cff); for (const a of [0.4, 2.9]) cap(x + cos(a + i) * 0.13, y + (wall ? sin(a + i) * 0.13 : -0.02), z + (wall ? 0 : sin(a + i) * 0.13), 0.055, 0x4a78f0); } return b.build();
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
    (chalk ? sketch : build)(type, w, to); if (chalk) list.sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part)); const parts = list.map(({ b }, joint) => ({ geo: b.build(), joint })); let reach = 0;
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
