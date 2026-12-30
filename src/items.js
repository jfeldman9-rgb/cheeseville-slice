// Traps and cannons, and the chalk marks that show where the next ones go.
import * as T from 'three';
import { Builder, G, GOLD, DARK } from './geom.js';
import { Kit } from './kit.js';
import { things } from './props.js';
import { SPOTS } from './config.js';
import { SEAM } from './mat-street.js';

const { PI, sin, cos, min, max, round } = Math, W = 0xffffff, BLACK = 0x1d0c28, PARTS = ['web', 'body', 'turret'], GONE = new T.Matrix4().makeScale(0, 0, 0);
// Cheese darkens as it ages, and a trap that has gone off is grey until it is ready again. Those colours are not in the shapes, which are white there,
// but in the tint of the joint they hang from. So a trap is built once and can change colour in the middle of a fight for nothing.
const of = (...l) => l.map(c => new T.Color(c)), AGES = of(0xffc02e, 0xf78f1c, 0xd8600f), TINTS = { own: of(W, W), cheese: of(W, 0x6f6788), pale: of(0xefa52c, 0x7d7596), hole: of(0xa84c0c, 0x4f4766), cord: of(W, 0x77748a) };      // ready, gone off
// A net is paler and quieter than any other trap: fresh mozzarella, then straw, then smoked. It is only bright for the moment between a cat stepping on it and the net going off.
const CORDS = of(0xb3a994, 0xb39c74, 0xa07f58), LIVE = new T.Color(1.5, 1.3, 0.95), SLACK = CORDS.map(c => c.clone().multiplyScalar(0.62)), NET = 1.6, MESH = NET / 4;

// Builds one kind of trap, w metres wide. to(part, tint) is the Builder to use: tint is one of TINTS, and `own` keeps the colours it is given.
// A shape whose paint is not shaded (low and high at 1) has its tint exactly as it is written above.
const EVEN = { low: 1, high: 1 }, WAX = 0xb8182e, GILT = 0xe08a18, TEAL = 0x15808f;
// The holes in a Swiss floor, [x, z, radius]. With its lip, a third wider or 6 cm, none may touch another or the rim: the face is cut round them.
export const SWISS = [[0, 0.1, 0.5], [-0.98, -0.5, 0.37], [0.93, -0.58, 0.4], [-0.73, 0.9, 0.34], [0.92, 0.72, 0.34], [0, -1.15, 0.28], [-1.24, 0.28, 0.14], [0.2, 1.16, 0.2], [0.78, 0.1, 0.11], [-0.45, -0.98, 0.09]];
// The town's cat in low relief, s wide, looking along z: two ears, two eyes and a nose. What Bella's people put on whatever they are proud of.
function cat(k, x, y, z, s, color = 0xffb52e, dark = 0x3a0a1c) {
  return k.at(x, y, z, 0, () => { k.of('gilt', color).cut(Array.from({ length: 10 }, (_, i) => [cos(i * PI / 5) * s * 0.5, sin(i * PI / 5) * s * 0.4 - s * 0.06]), 0, 0.03, { c: 0.012, soft: true }); for (const e of [-1, 1]) { k.of('gilt', color).cut([[e * s * 0.5, -s * 0.02], [e * s * 0.5, s * 0.52], [e * s * 0.08, s * 0.24]], 0, 0.026, { c: 0.01 }); k.of('plain', dark).cut([[e * s * 0.29, -s * 0.03], [e * s * 0.2, -s * 0.11], [e * s * 0.11, -s * 0.03], [e * s * 0.2, s * 0.08]], 0.028, 0.006, { c: 0 }); } k.of('plain', dark).cut([[-s * 0.07, -s * 0.18], [0, -s * 0.26], [s * 0.07, -s * 0.18]], 0.028, 0.006, { c: 0 }); });
}
function build(type, w, to) {
  const kits = new Map(), kit = (part, tint) => { const b = to(part, tint); let k = kits.get(b); if (!k) kits.set(b, k = new Kit(b, 97 + kits.size * 31)); return k; };
  // A hole in cheese: a lip that stands up a little, and a dish that goes dark. It lies flat; turn it with at().
  const hole = (skin, dark, r, n = 8) => { skin.of('rind', W).turn(0, 0, 0, [[r * 1.34, 0], [r, 0.045]], n, { low: 1, high: 1.22 }); dark.of('plain', W).turn(0, 0, 0, [[r, 0.045], [0, 0.012]], n, { low: 0.32, high: 1 }); };
  if (type === 'net') {                // a net of mozzarella cord, staked out flat on the cobbles
    // Whoever fights here stands right on it, so it lies low and thin and lets the street show through. It is its own part: it whips away when the net goes off, then grows
    // back until the net is ready again. Held only at its corners, its edges draw in between them.
    const web = kit('web', 'cord').of('plain', W), step = Kit.rich ? 0.15 : 0.27, lie = (x, z, wave = 0) => { const u = (x / NET) ** 2, v = (z / NET) ** 2; return [x * (1 - 0.1 * u * u * (1 - v)) + wave, 0.032 + 0.15 * (u * v) ** 3, z * (1 - 0.1 * v * v * (1 - u)) - wave]; };
    for (const way of [1, -1]) for (let i = -3; i <= 3; i++) { const half = NET - Math.abs(i) * MESH, n = Math.ceil(half * 2.83 / step); cord(web, Array.from({ length: n + 1 }, (_, j) => { const u = -half + 2 * half * j / n; return lie(i * MESH + u, way * (i * MESH - u), 0.013 * sin(u * 6 + i * 2.3 + way) * (1 - (u / half) ** 2)); }), 0.021, i + way * 3); }
    for (const e of [-1, 1]) for (const turned of [0, 1]) { const n = Math.ceil(2 * NET / step); cord(web, Array.from({ length: n + 1 }, (_, j) => { const u = -NET + 2 * NET * j / n; return turned ? lie(u, e * NET) : lie(e * NET, u); }), 0.03, e + turned * 2); }
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (!((i + j) % 2) && Math.abs(i * j) < 16) { const [x, y, z] = lie(i * MESH, j * MESH); web.turn(x, y - 0.012, z, [[0.052, 0], [0, 0.046]], 5, { low: 0.92, high: 1.2, hard: -1, from: i }); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      // Slim poles, no thicker than a broom, lean away from the pull, so the corners can still be found in a crowd. On each sits the head of a cat no bigger than a fist.
      // Where the cord is tied on there is a bead of the cheese it was pulled from: that is what shows how old the net is.
      const [x, y, z] = lie(sx * NET, sz * NET), own = kit('body', 'own'), at = NET + 0.06; cord(web, [[x, y, z], [sx * (at + 0.055), 0.27, sz * (at + 0.055)]], 0.028, 0); kit('web', 'cheese').of('plain', W).turn(x, y - 0.03, z, [[0.045, 0], [0.07, 0.035], [0, 0.085]], 6, EVEN);
      own.at(at * sx, 0, at * sz, 0, () => {
        own.of('post', 0x6a3824).turn(0, -0.02, 0, [[0.042, 0], [0.028, 0.66]], 5, { flat: true, ...EVEN }); own.of('gilt', 0xb9812c).turn(0, 0.25, 0, [[0.036, 0], [0.052, 0.02], [0.036, 0.045]], 6, { hard: 2 });
        own.of('plain', 0xb3a994).turn(0, 0.62, 0, [[0.03, 0], [0.082, 0.05], [0.07, 0.115], [0, 0.15]], 7, { hard: 0.3, low: 0.9, high: 1.2 }); for (const e of [-1, 1]) own.turn(e * 0.048, 0.71, 0, [[0.036, 0], [0, 0.12]], 4, { low: 1, high: 1.25 });
      }, sz * 0.17, sx * -0.17);
    }
  } else if (type === 'wall') {        // a rampart of cheddar right across the street: fat blocks bound with iron, their tops dipped in red wax, and the town's arms in the middle
    const n = Math.round(w / 1.15), s = w / n, dark = kit('body', 'hole'), own = kit('body', 'own'), mid = (n - 1) / 2;
    for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) {
      const x = (i - mid) * s, k = kit('body', y % 2 === i % 2 ? 'cheese' : 'pale'), high = y && i % 2, crest = Math.abs(i - mid) < 0.6; k.of('rind', W).block(x, 0.41 + y * 0.81 + (high ? 0.07 : 0), y ? 0.02 * (i % 3 - 1) : 0, s - 0.03, 0.8 + (high ? 0.14 : 0), 0.88 - y * 0.06, { c: 0.085, low: 0.74, high: 1.12, rz: 0.012 * ((i * 7 + y * 3) % 5 - 2) });
      k.fine(() => dark.fine(() => { for (const [u, v, q] of y ? [[0.24, -0.1, 0.14], [-0.26, -0.18, 0.1], [-0.05, 0.08, 0.07]] : [[-0.24, 0.04, 0.16], [0.24, -0.16, 0.1], [0.18, 0.16, 0.07]]) for (const f of [1, -1]) { if (f < 0 && q < 0.12 || f > 0 && crest && Math.abs(x + u * s) < 0.42) continue; const X = x + u * s * f, Y = 0.42 + y * 0.81 + v, Z = f * (0.436 - y * 0.03) + (y ? 0.02 * (i % 3 - 1) : 0); k.at(X, Y, Z, f > 0 ? 0 : PI, () => dark.at(X, Y, Z, f > 0 ? 0 : PI, () => hole(k, dark, q), PI / 2), PI / 2); } }));
      if (!y) continue;
      // A cap of wax that has run down the front before it set.
      const Y = high ? 1.755 : 1.612, Z = 0.41 + 0.02 * (i % 3 - 1); own.of('wax', WAX).block(x, Y, 0.02 * (i % 3 - 1), s + 0.01, 0.12, 0.9, { c: 0.05, faces: 'lrubf', low: 0.9, high: 1.1 });
      own.fine(() => { for (const [u, l, q] of [[-0.36, 0.2, 0.075], [-0.13, 0.36, 0.085], [0.12, 0.17, 0.07], [0.35, 0.29, 0.085]]) { const c = x + u * s, L = l + 0.05 * sin(i * 5 + u * 9); own.of('wax', WAX).cut([[c - q * 1.25, Y], [c - q, Y - 0.1], [c - q, Y - L + q], [c - q * 0.6, Y - L + q * 0.25], [c, Y - L], [c + q * 0.6, Y - L + q * 0.25], [c + q, Y - L + q], [c + q, Y - 0.1], [c + q * 1.25, Y]], Z - 0.02, 0.06, { c: 0.02, soft: true, low: 0.95, high: 1.05, rim: (e, [, ny]) => ny < 0.5 }); } });
      // On the raised blocks a pennant.
      if (high) own.fine(() => { const e = i % 4 === 1 ? 1 : -1, c = x + e * 0.1; own.of('post', 0x74402c).pipe([[c, Y, 0], [c, Y + 0.98, 0]], 0.028, 4); own.of('gilt', GILT).turn(c, Y + 0.96, 0, [[0, 0], [0.06, 0.05], [0, 0.17]], 5); own.of('cloth', e > 0 ? TEAL : WAX); for (const flip of [false, true]) own.sheet(4, 1, (u, v) => [c + e * (0.02 + u * 0.78), Y + 0.9 - 0.19 * u - (1 - v) * 0.4 * (1 - u * 0.96), 0.07 * sin(u * 5)], null, flip !== e < 0); });
    }
    // Iron along the seam, with a gilt stud at every joint. Over it a shield, and Bella's crown on that.
    own.fine(() => { own.of('iron', DARK).block(0, 0.82, 0.452, w - 0.08, 0.1, 0.035, { c: 0.014, faces: 'udf', high: 1.5 }); for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (w - 0.24); own.block(x, 0.82, 0.462, 0.13, 0.3, 0.05, { c: 0.016, faces: 'lrudf', high: 1.5 }); for (const e of [-0.09, 0.09]) own.of('gilt', GILT).at(x, 0.82 + e, 0.487, 0, () => own.star(0, 0, 0, 4, 0.03, 0.045, 0.03)).of('iron', DARK); } });
    const arms = e => [[-0.42 - e, 0.36 + e], [0, 0.44 + e], [0.42 + e, 0.36 + e], [0.4 + e, -0.12], [0.24 + e * 0.8, -0.4 - e * 0.6], [0, -0.58 - e], [-0.24 - e * 0.8, -0.4 - e * 0.6], [-0.4 - e, -0.12]]; own.at(0, 0.98, 0.45, 0, () => { own.of('gilt', GILT).cut(arms(0.06), 0, 0.1, { c: 0.025 }); own.fine(() => { own.of('beam', TEAL).cut(arms(-0.01), 0.1, 0.02, { c: 0.01 }); cat(own, 0, -0.03, 0.115, 0.56); }); }, -0.06); own.at(0, 1.5, 0.52, 0, () => own.crown(0, 0, 0, 0.24, 0.34, { n: 6, color: 0xf8a220 }));
  } else if (type === 'swiss') {       // a great wheel of Swiss in red wax, with holes to fall into. They go right through to the dark
    const slab = kit('body', 'cheese'), own = kit('body', 'own'), dark = kit('body', 'hole'), M = Kit.rich ? 42 : 26, H = 0.205; own.of('wax', WAX).turn(0, 0, 0, [[1.7, 0], [1.82, 0.05], [1.83, 0.15], [1.78, 0.2]], 26, { hard: 0.4, low: 0.7, high: 1.15 }); slab.of('rind', W).turn(0, 0, 0, [[1.79, 0.196], [1.76, 0.228], [1.66, 0.228], [1.6, H]], 26, { hard: 0.7, low: 0.95, high: 1.16 });
    const ring = (x, z, r, n, y, from = 0) => Array.from({ length: n }, (_, i) => { const a = from + i / n * PI * 2; return [x + sin(a) * r, y, z + cos(a) * r]; }), holes = SWISS.map(([x, z, r]) => { const n = round((r > 0.25 ? 13 : 8) * (Kit.rich ? 1.6 : 1)); return { x, z, r, n, b: min(0.06, r * 0.3) }; });
    // The face, with every hole cut out of it, each with a soft lip and walls that go down into the dark.
    const face = [ring(0, 0, 1.6, M, H), ...holes.map(h => ring(h.x, h.z, h.r + h.b, h.n, H))], ids = face.flat().map(p => slab.v(...p, 0, 1, 0)); for (const [a, b, c] of T.ShapeUtils.triangulateShape(face[0].map(p => new T.Vector2(p[0], p[2])), face.slice(1).map(l => l.map(p => new T.Vector2(p[0], p[2]))))) slab.t(ids[a], ids[b], ids[c]);
    for (const { x, z, r, n, b } of holes) { slab.of('rind', W).at(x, 0, z, 0, () => { const l = [[r + b, H, 0, 1, 1.02], [r + b * 0.35, H + 0.024, 0, 1, 1.3], [r, H - 0.012, -0.8, 0.6, 1.02]], rows = l.map(([q, y, nr, ny, k]) => ring(0, 0, q, n, y).map((p, i) => { const a = i / n * PI * 2; return slab.v(...p, sin(a) * nr, ny, cos(a) * nr, k); })); for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) slab.q(rows[j][i], rows[j][(i + 1) % n], rows[j + 1][(i + 1) % n], rows[j + 1][i]); });
      dark.of('plain', W).at(x, 0, z, 0, () => { const rows = [[r, H - 0.012, 1.5], [r * 0.97, 0.11, 0.5], [r * 0.94, 0.02, 0.06]].map(([q, y, k]) => ring(0, 0, q, n, y).map((p, i) => { const a = i / n * PI * 2; return dark.v(...p, -sin(a), 0.1, -cos(a), k); })); for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) dark.q(rows[j][i], rows[j][(i + 1) % n], rows[j + 1][(i + 1) % n], rows[j + 1][i]); const floor = ring(0, 0, r * 0.94, n, 0.021).map(p => dark.v(...p, 0, 1, 0, 0.03)); for (let i = 1; i < n - 1; i++) dark.t(floor[0], floor[i], floor[i + 1]); }); }
    // Gilt studs round the wax. And somebody lives here.
    own.fine(() => { for (let i = 0; i < 12; i++) { const a = (i + 0.5) * PI / 6; own.of('gilt', GILT).at(sin(a) * 1.826, 0.1, cos(a) * 1.826, a, () => own.star(0, 0, 0, 4, 0.032, 0.062, 0.035)); }
      own.at(0.2, 0.2, 1.14, 0.25, () => { own.of('plain', 0xb9aecb).turn(0, 0, 0, [[0.13, -0.1], [0.15, 0.06], [0.11, 0.18], [0, 0.23]], 8, { low: 0.6, high: 1.1 }); own.at(0, 0.07, 0.1, 0, () => { own.of('plain', 0xcfc6dc).turn(0, 0, 0, [[0.09, 0], [0.045, 0.08], [0, 0.1]], 6, { hard: -1 }); own.of('wax', 0xff7f9c).turn(0, 0.09, 0, [[0.026, 0], [0, 0.03]], 5); }, PI / 2 - 0.15); for (const e of [-1, 1]) { own.at(e * 0.125, 0.22, 0, e * 0.25, () => { own.of('plain', 0xb9aecb).turn(0, 0, 0, [[0.02, -0.02], [0.105, -0.012], [0.105, 0.012], [0.08, 0.02]], 8, { hard: 2 }); own.of('plain', 0xf093a8).turn(0, 0, 0, [[0.08, 0.02], [0, 0.014]], 8, EVEN); }, PI / 2 - 0.2); own.of('plain', BLACK).at(e * 0.062, 0.115, 0.118, e * 0.45, () => own.cut([[-0.022, 0], [0, -0.03], [0.022, 0], [0, 0.03]], 0, 0.014, { c: 0 })); own.of('plain', 0xd9d1e4).turn(e * 0.13, 0.0, 0.1, [[0.034, 0], [0.034, 0.025], [0, 0.045]], 5); } }); });
  } else if (type === 'gouda') {       // a field gun: an iron turntable, a carriage on spoked wheels, and a barrel of old Gouda in red wax and brass, with a crown for a muzzle
    const base = kit('body', 'own'), t = kit('turret', 'own'), gun = kit('turret', 'cheese');
    base.of('iron', DARK).turn(0, 0, 0, [[1.02, 0], [1.05, 0.09], [0.97, 0.15], [0.9, 0.31], [0.93, 0.36], [0.9, 0.41], [0, 0.42]], 18, { hard: 0.8, low: 0.9, high: 1.3 }); base.of('gilt', GILT).turn(0, 0, 0, [[0.86, 0.41], [0.85, 0.45], [0.75, 0.45], [0.73, 0.415]], 18, { hard: 2, low: 0.75, high: 0.9 }); base.fine(() => { for (let i = 0; i < 10; i++) { const a = i * PI / 5; base.of('gilt', GILT).at(sin(a) * 0.93, 0.235, cos(a) * 0.93, a, () => base.star(0, 0, 0, 4, 0.045, 0.085, 0.045), -0.4); } });
    t.of('post', 0x74402c); for (const s of [-1, 1]) t.cutSide(s * 0.36, [[0.46, -0.62], [0.46, 0.5], [0.72, 0.62], [1.12, 0.3], [1.24, 0.12], [1.24, -0.12], [1, -0.3], [0.72, -0.66]], 0.13); t.of('beam', 0x5c3022).block(0, 0.6, 0.36, 0.6, 0.15, 0.16, { c: 0.025, faces: 'udbf' }).block(0, 0.6, -0.48, 0.6, 0.15, 0.16, { c: 0.025, faces: 'udbf' });
    // A shelf behind it holds the next three shots: small Goudas in wax.
    t.of('beam', 0x74402c).block(0, 0.55, -0.92, 0.74, 0.07, 0.42, { c: 0.02, faces: 'lrubf' }); t.fine(() => { t.block(0, 0.62, -1.11, 0.74, 0.1, 0.05, { c: 0.014, faces: 'lrubf' }); for (const [x, y, z, c, d] of [[-0.17, 0.585, -0.9, WAX, 0xffc24a], [0.17, 0.585, -0.9, 0xffb52e, WAX], [0, 0.83, -0.92, WAX, 0xffc24a]]) { t.of('wax', c).turn(x, y, z, [[0.07, 0], [0.155, 0.08], [0.155, 0.19], [0.07, 0.27], [0, 0.28]], 8, { hard: -1, low: 0.75 }); t.of('gilt', d).turn(x, y, z, [[0.16, 0.105], [0.163, 0.165]], 8, EVEN); } });
    t.of('gilt', GILT); for (const s of [-1, 1]) t.cutSide(s * 0.432, [[0.94, -0.12], [0.94, 0.12], [1.06, 0.17], [1.2, 0.1], [1.2, -0.1], [1.06, -0.17]], 0.03);
    gun.at(0, 1.15, 0, 0, () => { gun.of('rind', W).turn(0, 0, 0, [[0, -0.66], [0.2, -0.64], [0.34, -0.54], [0.4, -0.38], [0.395, -0.1], [0.35, 0.32], [0.315, 0.8], [0.33, 1.02], [0.38, 1.1]], 14, { hard: 0.4, ...EVEN }); }, PI / 2);
    t.at(0, 1.15, 0, 0, () => {
      // Red wax between two brass hoops, set with gilt diamonds, as on the Great Wheel.
      t.of('wax', WAX).turn(0, 0, 0, [[0.4, -0.36], [0.425, -0.34], [0.385, 0.2], [0.36, 0.22]], 14, { hard: 0.2, low: 0.95, high: 1.05 }); t.fine(() => { for (let i = 0; i < 7; i++) { const a = PI + i * PI * 2 / 7; t.of('gilt', 0xffb52e).at(sin(a) * 0.408, -0.07, cos(a) * 0.408, a, () => t.cut([[-0.08, 0], [0, -0.13], [0.08, 0], [0, 0.13]], 0, 0.016, { c: 0.012 }), 0.075); } });
      t.of('brass', 0xb8741c); for (const [y, r, h] of [[-0.42, 0.4, 0.09], [0.24, 0.365, 0.07], [0.74, 0.33, 0.07]]) t.turn(0, y, 0, [[r - 0.03, -0.01], [r + 0.045, 0.02], [r + 0.045, h], [r - 0.03, h + 0.03]], 12, { hard: 2 });
      t.turn(0, 0, 0, [[0, -0.88], [0.09, -0.85], [0.115, -0.77], [0.07, -0.68], [0.12, -0.63]], 8, { hard: 0.3 });
      // The muzzle: a moulding, and a crown whose points flare out round the bore.
      t.of('gold', 0xf8a220).turn(0, 0, 0, [[0.34, 1.0], [0.44, 1.05], [0.46, 1.12], [0.42, 1.2], [0.3, 1.21]], 14, { hard: 0.5, low: 0.95, high: 1.1 }); for (let i = 0; i < 8; i++) { const a = i * PI / 4; t.of('gilt', 0xf59a1e).at(sin(a) * 0.4, 1.17, cos(a) * 0.4, a, () => t.cut([[-0.155, 0], [0.155, 0], [0.03, 0.27], [-0.03, 0.27]], -0.03, 0.055, { c: 0.012, back: true, low: 0.8, high: 1.2 }), 0.3); t.fine(() => t.of(i % 2 ? 'wax' : 'gold', i % 2 ? WAX : GOLD).turn(sin(a) * 0.485, 1.43, cos(a) * 0.485, [[0, 0], [0.05, 0.045], [0, 0.1]], 5)); }
      t.of('plain', BLACK).turn(0, 0, 0, [[0.31, 1.212], [0, 1.08]], 14, { low: 0.2, high: 1.4 });
      // A twist of fuse at the breech, already burning.
      t.fine(() => { t.of('gilt', GILT).at(0, -0.49, -0.36, 0, () => t.turn(0, 0, 0, [[0.07, 0], [0.05, 0.07]], 6), -PI / 2); t.of('cloth', 0xe9d9c8).pipe([[0, -0.49, -0.4], [0.02, -0.5, -0.54], [0.08, -0.56, -0.62], [0.15, -0.6, -0.6]], 0.022, 4); t.of('glass').c.setRGB(3.1, 1.9, 1.2); t.at(0.17, -0.61, -0.6, 0, () => { t.star(0, 0, 0, 5, 0.04, 0.1, 0.03); t.at(0, 0, 0, PI / 2, () => t.star(0, 0, 0, 5, 0.04, 0.1, 0.03)); t.at(0, 0, 0, 0, () => t.star(0, 0, 0, 5, 0.04, 0.1, 0.03), -PI / 2); }); });
    }, PI / 2);
    for (const s of [-1, 1]) t.at(s * 0.6, 0.86, 0, 0, () => {
      t.of('post', 0x7d4a30).turn(0, 0, 0, [[0.33, -0.055], [0.42, -0.065], [0.42, 0.065], [0.33, 0.055], [0.33, -0.055]], 14, { hard: 2, low: 0.9 }); t.of('iron', DARK).turn(0, 0, 0, [[0.42, -0.07], [0.455, -0.06], [0.455, 0.06], [0.42, 0.07]], 14, { hard: 2, high: 1.3 });
      t.of('post', 0x9a6240); for (let i = 0; i < 8; i++) t.block(sin(i * PI / 4) * 0.21, 0, cos(i * PI / 4) * 0.21, 0.06, 0.065, 0.28, { c: 0, faces: 'lrud', ry: i * PI / 4 }); t.of('gilt', GILT).turn(0, 0, 0, [[0.07, -0.11], [0.12, -0.08], [0.12, 0.08], [0.07, 0.11]], 9, { hard: 0.5 }); t.fine(() => t.of('wax', WAX).turn(0, 0.108, 0, [[0.07, 0], [0, 0.05]], 7));
    }, 0, s * -PI / 2);
  }
}
// A cord of cheese string that lies on the ground: soft on top, open below, and hand-pulled, so a little thicker here than there. r: half its width.
function cord(k, pts, r, seed) {
  let last = null; pts.forEach((p, i) => {
    const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, x = -(b[2] - a[2]) / l, z = (b[0] - a[0]) / l, q = r * (1 + 0.2 * sin(i * 2.1 + seed * 1.7));
    const row = [-1, 0, 1].map(e => k.v(p[0] + x * q * e, p[1] + (e ? 0 : q * 0.9), p[2] + z * q * e, x * e * 0.8, e ? 0.6 : 1, z * e * 0.8, e ? 0.8 : 1.08)); if (last) for (const e of [0, 1]) k.q(last[e], last[e + 1], row[e + 1], row[e]); last = row;
  });
}
// The same net from high above, on the planning map, where a cord would be thinner than a pixel: a few broad bands and four corners.
function plainNet(to) {
  const k = new Kit(to('web', 'cord')).of('plain', W), band = (x0, z0, x1, z1, w) => { const l = Math.hypot(x1 - x0, z1 - z0), x = -(z1 - z0) / l * w, z = (x1 - x0) / l * w; k.flat([x0 + x, 0.09, z0 + z], [x1 + x, 0.09, z1 + z], [x1 - x, 0.09, z1 - z], [x0 - x, 0.09, z0 - z], [0, 1, 0], 1, 1.3); };
  for (const way of [1, -1]) for (const i of [-1, 0, 1]) { const h = NET - Math.abs(i) * NET / 2, c = i * NET / 2; band(c - h, way * (c + h), c + h, way * (c - h), 0.065); } for (const e of [-1, 1]) { band(-NET, e * NET, NET, e * NET, 0.085); band(e * NET, -NET, e * NET, NET, 0.085); }
  const own = new Kit(to('body', 'own')); for (const x of [-1, 1]) for (const z of [-1, 1]) own.of('post', 0x8a5636).turn(x * NET, 0, z * NET, [[0.2, 0], [0.2, 0.12], [0, 0.13]], 6);
}
// The mark on the ground where a trap may go: only its plain outline, because chalk is see-through.
function sketch(type, w, to) {
  if (type === 'net') { const r = NET, web = to('web', 'cord'); for (const way of [1, -1]) for (const i of [-1, 0, 1]) web.add(G.box, W, i * r / 2, 0.1, way * i * r / 2, 0.09, 0.05, (r - Math.abs(i) * r / 2) * 2.83, 0, way * -PI / 4); for (const e of [-1, 1]) { web.add(G.box, W, e * r, 0.1, 0, 0.1, 0.05, r * 2); web.add(G.box, W, 0, 0.1, e * r, r * 2, 0.05, 0.1); } for (const sx of [-1, 1]) for (const sz of [-1, 1]) to('body', 'own').add(G.rod, W, sx * r, 0.2, sz * r, 0.12, 0.4, 0.12); }
  else if (type === 'wall') { const n = Math.round(w / 1.15); for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) to('body', 'cheese').add(G.box, W, (i - (n - 1) / 2) * w / n, 0.42 + y * 0.8, 0, w / n - 0.05, 0.76, 0.85); }
  else if (type === 'swiss') { to('body', 'cheese').add(G.cyl, W, 0, 0.1, 0, 1.75, 0.2, 1.75); }
  else if (type === 'gouda') { to('body', 'own').add(G.cyl, W, 0, 0.2, 0, 1, 0.4, 1); to('turret', 'own').add(G.box, W, 0, 0.75, 0, 0.9, 0.5, 1); to('turret', 'own').add(G.cyl, W, 0, 1.15, 0.35, 0.36, 1.7, 0.36, PI / 2); for (const s of [-1, 1]) to('turret', 'own').add(G.cyl, W, s * 0.6, 0.75, 0, 0.45, 0.16, 0.45, 0, 0, PI / 2); }
}
// Blue mould, on the oldest cheese only: tufts of little glowing caps. On a wall it throws a shadow, as the rest of the wall does.
function mould(type, w) {
  const b = new Builder(), k = new Kit(b), wall = type === 'wall', cap = (x, y, z, r, color) => k.at(x, y, z, 0, () => k.of('wax', color).turn(0, 0, 0, [[r * 0.8, -r * 0.4], [r, r * 0.15], [r * 0.6, r * 0.75], [0, r]], 6, { hard: 0.1, low: 1, high: 1 }), wall ? PI / 2 : 0);
  for (let i = 0; i < 9; i++) { const x = sin(i * 2.4) * (wall ? w / 2.4 : 1.2), y = wall ? 0.5 + (i % 4) * 0.35 : type === 'net' ? 0.06 : 0.24, z = wall ? 0.43 : cos(i * 2.4) * 1.2; cap(x, y, z, 0.1, 0x5a8cff); for (const a of [0.4, 2.9]) cap(x + cos(a + i) * 0.13, y + (wall ? sin(a + i) * 0.13 : -0.02), z + (wall ? 0 : sin(a + i) * 0.13), 0.055, 0x4a78f0); } return b.build();
}

const BLOCK = 1.15, blocks = w => round(w / BLOCK);
export class Items {
  constructor(scene, stage) {
    this.scene = scene; this.paint = things(stage); this.dark = stage.shadows.still; this.at = {}; this.kinds = {}; this.first = {}; for (const s of SPOTS) this.first[s.id] = stage.room(4); stage.players.push(this);
    this.chalk = stage.paint('chalk', () => new T.MeshBasicMaterial({ transparent: true, opacity: 0.4 }), { full: false });
  }
  // Each kind of trap is built the first time it is wanted, and kept. joints: the [part, tint] of every joint it hangs from.
  // A wall is built of whole blocks of 1.15 m and then stretched a little to fit its street, so that streets of nearly one width share one wall.
  kind(type, w, chalk) {
    if (type === 'wall') w = blocks(w) * BLOCK; const key = `${type}${chalk ? ' in chalk' : ''}${type === 'wall' ? ' ' + blocks(w) : ''}`; if (this.kinds[key]) return this.kinds[key];
    // Chalk is one see-through colour, so there the order counts: every part stays in one piece, and they go from the ground up.
    const list = [], to = (part, tint) => { if (chalk) tint = 'own'; let g = list.find(g => g.part === part && g.tint === tint); if (!g) list.push(g = { part, tint, b: new Builder() }); return g.b; };
    (chalk ? sketch : build)(type, w, to); if (chalk) list.sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part)); const parts = list.map(({ b }, joint) => ({ geo: b.build(), joint })); let reach = 0;
    for (const { geo } of parts) { geo.computeBoundingSphere(); const s = geo.boundingSphere; reach = max(reach, s.center.length() + s.radius); }
    const k = this.kinds[key] = { joints: list.map(g => [g.part, g.tint]), reach: reach * 1.3, shape: null, plain: null, dark: null, mould: null, bumps: null };      // some room for a cannon that rears back or a wall that has slumped
    if (chalk) { k.shape = this.chalk.shape(parts.map(p => ({ ...p, color: W }))); return k; }
    const casts = parts.filter(p => type === 'wall' || list[p.joint].part === 'turret'); k.shape = this.paint.shape(parts); if (type === 'net') { const far = []; plainNet((part, tint) => { const joint = list.findIndex(g => g.part === part && g.tint === tint), p = { joint, b: new Builder() }; far.push(p); return p.b; }); k.plain = this.paint.shape(far.map(({ joint, b }) => ({ geo: b.build(), joint }))); } if (casts.length) k.dark = this.dark.shape(casts.map(p => ({ ...p, shell: type !== 'wall' }))); return k;
  }
  // state: {type, age, chalk, spent}, or null for an empty spot. Returns {group, type, key, body, web, turret}: move, turn, stretch or hide the last three at will.
  set(spot, def, state) {
    const key = state ? `${state.type}${state.age}${state.chalk ? 'c' : ''}${state.spent ? 's' : ''}` : '', old = this.at[spot];
    if (old && old.key === key) return old;
    if (old) { this.scene.remove(old.group); delete this.at[spot]; }
    if (!state) return null;
    const { type, age, chalk, spent } = state, w = def.w || 2, kind = this.kind(type, w, chalk), it = { group: new T.Group(), type, key, kind, joint: this.first[spot], age, chalk: !!chalk, spent: !!spent, mouldy: age === 2 && !chalk && (!spent || type === 'net') };
    for (const [part] of kind.joints) if (!it[part]) it.group.add(it[part] = new T.Object3D()); if (type === 'wall') { it.body.scale.x = w / (blocks(w) * BLOCK); if (spent) { it.body.scale.y = 0.22; it.body.scale.z = 1.3; } }
    if (it.mouldy && !kind.mould) { const on = type === 'net' ? 'web' : 'body', free = kind.joints.findIndex(([p, t]) => p === on && t === 'own'), blobs = [{ geo: mould(type, type === 'wall' ? blocks(w) * BLOCK : w), joint: free < 0 ? kind.joints.push([on, 'own']) - 1 : free }]; kind.mould = this.paint.shape(blobs); if (type === 'wall') kind.bumps = this.dark.shape(blobs); }
    it.group.name = `${type} at ${spot}`; it.group.position.set(def.x, 0, def.z); if (def.side) it.group.rotation.y = PI / 2; this.scene.add(it.group); return this.at[spot] = it;
  }
  draw(stage) {
    for (const spot in this.at) {
      const it = this.at[spot], { kind, joint, spent } = it, p = it.group.matrixWorld.elements;
      // view.js shakes a web while its fuse burns and lets it grow while it is not ready, and that is all this has to go by.
      const web = kind.plain && it.web, cords = web && (web.position.y > 0 ? LIVE : web.scale.x < 1 ? SLACK[it.age] : CORDS[it.age]);
      for (let i = 0; i < kind.joints.length; i++) { const [part, tint] = kind.joints[i], o = it[part]; stage.move(joint + i, o.visible ? o.matrixWorld : GONE, spent ? TINTS[tint][1] : tint === 'cheese' ? AGES[it.age] : tint === 'cord' && web ? cords : TINTS[tint][0]); }
      if (kind.dark) this.dark.put(kind.dark, joint); if (it.mouldy && kind.bumps) this.dark.put(kind.bumps, joint); if (!stage.sees(p[12], p[13], p[14], kind.reach)) continue;
      if (it.chalk) this.chalk.put(kind.shape, joint); else this.paint.put(kind.plain && SEAM.sMap.value > 0.5 ? kind.plain : kind.shape, joint); if (it.mouldy) this.paint.put(kind.mould, joint);
    }
  }
}
