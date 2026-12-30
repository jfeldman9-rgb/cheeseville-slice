// Where the night camera stands for each screen shape. Only numbers in here, so tests can check them.
//
// `near` is the everyday view. `wide` is where it eases to when cats crowd the court or the town turns.
// dist = metres back from the look point, tilt = degrees down.
import { AREAS, COURT_R } from './config.js';
export const LENS = 40;              // vertical field of view, degrees
export const AHEAD = 1.2;            // the view leads Bella by this much, up the street
const TAN = Math.tan(LENS * Math.PI / 360), DEG = Math.PI / 180;
const mix = (a, b, k) => a + (b - a) * k;

export function nightShot(w, h, wide = 0) {
  const aspect = w / h;
  let near, far;
  if (aspect < 1) {
    // Tall phones see less to the sides, so the wide view steps back until the whole court fits across.
    near = [22, 50]; far = [Math.min(35, Math.max(28, 11.5 / (2 * TAN * aspect))), 54];
  } else if (h <= 480) { near = [13.5, 45]; far = [19, 50]; } else { near = [16.5, 46]; far = [22, 51]; }
  const dist = mix(near[0], far[0], wide), tilt = mix(near[1], far[1], wide) * DEG;
  return { dist, tilt, ahead: AHEAD * (1 - wide), fogNear: dist + 3, fogFar: Math.max(45, dist + 26) };
}
// Metres of street across the screen at the look point.
export const streetAcross = (w, h, wide = 0) => 2 * TAN * nightShot(w, h, wide).dist * w / h;
// The wide view slides from Bella toward the middle of the court, but never so far that she nears the edge of the picture.
// It can slide further on a sideways screen, where no buttons sit under her, and furthest when she is up the street,
// where the picture reaches much further.
export const COURT_PULL = 0.6;
export function lookPoint(w, h, wide, bx, bz) {
  const { dist, tilt } = nightShot(w, h, wide), half = TAN * dist, k = COURT_PULL * wide, slide = (v, room) => v - Math.sign(v) * Math.min(Math.abs(v) * k, room);
  return { x: slide(bx, 0.5 * half * w / h), z: slide(bz, (bz < 0 ? 0.85 : w < h ? 0.45 : 0.56) * half / Math.sin(tilt)) };
}
// When the court tips its riders down a street, the view leans just far enough to show where they land.
// Portrait steps back a little too, so Bella usually still fits. Landscape keeps clear of the buttons on its right.
export function catchShot(w, h, x, z, land) {
  const tall = w < h, dist = Math.max(nightShot(w, h, 1).dist, tall ? 12.8 / (2 * TAN * w / h) : 0), side = Math.max(0, TAN * dist * w / h - (tall ? 1.9 : 4.5));
  const hold = (v, to, room) => Math.min(to + room, Math.max(to - room, v));
  return { x: hold(x, land.x, side), z: hold(z, land.z, 5), dist };
}

// The whole night camera: where it stands and what it looks at, with Bella at (x, z).
// wide, show and lean each run from 0 to 1: step back, go to the court, lean toward the catch.
export function nightView({ w, h, x, z, yaw = 0, wide = 0, show = 0, lean = 0, land = { x: 9, z: 0 } }) {
  const shot = nightShot(w, h, wide), at = lookPoint(w, h, wide, x, z), cx = mix(at.x, 0, show), cz = mix(at.z, 1, show), to = catchShot(w, h, cx, cz, land);
  const fx = mix(cx, to.x, lean), fz = mix(cz, to.z, lean), dist = mix(shot.dist, Math.max(shot.dist, to.dist), lean), back = dist * Math.cos(shot.tilt) - shot.ahead;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return { look: [fx - s * shot.ahead, 0.5, fz - c * shot.ahead], pos: [fx + s * back, 0.5 + dist * Math.sin(shot.tilt), fz + c * back] };
}

// Cats on the court that open the wide view, and few enough to let it go again. Bella has to be on the court, in
// the street above or the square below, or at the mouth of the cellar. From the stores or the west alley a phone
// could not show her and the court together, so there the everyday view stays.
export const CROWD = 5, THIN = 3;
export const beside = (x, z) => Math.hypot(x, z) < 13 && Math.abs(x) < 10;

// ---------- the low camera, ?cam=low ----------
// It stands behind Bella's shoulder and looks over her head up the street, so the picture holds the town, the Gate and the sky as well as the fight.
// Nothing above this line knows about it.
//   fov        up and down, degrees                       back, up    metres behind her, and above the street
//   pitch      degrees down. The boom that carries the camera is steeper than that, so she stands low in the picture and the street runs away above her
//   side       metres to her right, so that she does not cover what lies straight ahead
//   stand      in the wide view the camera never comes nearer to the middle of the court than this, or the crowd would be under it
export const HEAD = 1.1;             // the boom is fixed to her at this height
export const LOW_TURN = -0.8;        // the cellar street runs east, and there the low camera turns to look along it
const LOW = {
  tall: { near: { fov: 69, back: 8.9, up: 4.3, pitch: 9, side: 0.35 }, wide: { fov: 69, back: 12, up: 7.6, pitch: 21, side: 0 }, stand: 12.5 },
  flat: { near: { fov: 50, back: 7.3, up: 3.8, pitch: 9, side: 0.75 }, wide: { fov: 50, back: 9.6, up: 6.4, pitch: 21, side: 0.2 }, stand: 11 },
  desk: { near: { fov: 52, back: 7.7, up: 3.9, pitch: 9, side: 0.85 }, wide: { fov: 52, back: 10.2, up: 6.8, pitch: 21, side: 0.2 }, stand: 11 },
};
const lowKind = (w, h) => w < h ? LOW.tall : h <= 480 ? LOW.flat : LOW.desk;
// close: 0 to 1, leaning in for "Now, Bella!".
export function lowShot(w, h, wide = 0, close = 0) {
  const { near, wide: far, stand } = lowKind(w, h), s = { stand }; for (const k in near) s[k] = mix(near[k], far[k], wide);
  s.back *= 1 - 0.3 * close; s.up = HEAD + (s.up - HEAD) * (1 - 0.42 * close); s.pitch = (s.pitch - 3 * close) * DEG; s.tan = Math.tan(s.fov * DEG / 2);
  s.boom = Math.atan2(s.up - HEAD, s.back); s.dist = Math.hypot(s.up - HEAD, s.back); return { ...s, fogNear: s.dist + 7, fogFar: 96 };
}
// Takes what nightView takes, and also
//   lift, shift   how steep the boom has to be here (radians) and how far the camera has to step to her right (metres) so that nothing stands between them. See Skyline.
// It looks along yaw, turned a little toward her when it has stepped aside.
export function lowView({ w, h, x, z, yaw = 0, wide = 0, show = 0, lean = 0, land = { x: 9, z: 0 }, lift = 0, shift = 0, close = 0 }) {
  wide *= Math.min(1, Math.max(0, 2.2 - lift / 0.2));          // right behind a house there is no wide view: it could not show her
  const s = lowShot(w, h, wide, close), half = s.tan * s.dist * w / h, k = COURT_PULL * wide, slide = (v, room) => v - Math.sign(v) * Math.min(Math.abs(v) * k, room);
  let px = mix(slide(x, 0.4 * half), 0, show), pz = mix(slide(z, z < 0 ? 5 : 1.5), 1, show), { dist, boom, side } = s, dip = s.boom - s.pitch;
  // When the court tips its riders down a street, the camera goes up on a crane until it sees where they land.
  const to = catchShot(w, h, px, pz, land), c = lean * lean * (3 - 2 * lean); px = mix(px, to.x, c); pz = mix(pz, to.z, c); dist = mix(dist, to.dist * TAN / s.tan, c); boom = mix(boom, 40 * DEG, c); dip = mix(dip, 3 * DEG, c); side *= 1 - c; shift *= (1 - c) * (1 - show);
  const e = Math.max(boom, lift * (1 - show)), S = Math.sin(yaw), C = Math.cos(yaw), pitch = e - dip, up = HEAD + dist * Math.sin(e);
  let back = dist * Math.cos(e); back += wide * Math.max(0, s.stand - (pz * C + px * S) - back) * (1 - c);
  const a = yaw + 0.55 * Math.atan2(shift, Math.max(4, back)), pos = [px + S * back + C * (side + shift), up, pz + C * back - S * (side + shift)], far = back + 4;
  return { pos, look: [pos[0] - Math.sin(a) * far, up - far * Math.tan(pitch), pos[2] - Math.cos(a) * far], fov: s.fov };
}

// How high the town stands, square by square, from the triangles it is built of. The low camera flies by it: it steps aside or rises where a roof would hide
// Bella, it knows which cats are behind a house, and its near limit goes as far out as nothing in the picture can be nearer than.
const CELL = 0.5, X0 = -21, Z0 = -24, NX = 84, NZ = 104, NECK = 1.5, CLEAR = 0.25, REACH = 9.6;
const each = f => { for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) f(j * NX + i, X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL, i, j); };
export class Skyline {
  constructor() { this.top = new Float32Array(NX * NZ); }
  at(x, z, map = this.top) { const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); return i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : map[j * NX + i]; }
  // p: corners, three numbers each. ix: three corners to a triangle.
  add(p, ix) {
    const { top } = this;
    for (let q = 0; q < ix.length; q += 3) {
      const a = ix[q] * 3, b = ix[q + 1] * 3, c = ix[q + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c], cy = p[c + 1], cz = p[c + 2]; if (ay < 0.3 && by < 0.3 && cy < 0.3) continue;
      const long = Math.max(Math.hypot(ax - bx, az - bz), Math.hypot(ax - cx, az - cz), Math.hypot(bx - cx, bz - cz)), n = Math.min(90, Math.max(1, Math.ceil(long / 0.3)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v, X = Math.floor((ax * u + bx * v + cx * w - X0) / CELL), Z = Math.floor((az * u + bz * v + cz * w - Z0) / CELL), y = ay * u + by * v + cy * w; if (X >= 0 && Z >= 0 && X < NX && Z < NZ && y > top[Z * NX + X]) top[Z * NX + X] = y; }
    }
    return this;
  }
  // Once everything is in. First what is left when posts, signs and lanterns are taken away: those pass in front of her in a blink. Then, for every spot she can
  // stand on and both ways the camera looks, how far it had better step aside, and how steep the boom has to be from there.
  finish() {
    const map = () => new Float32Array(NX * NZ), near = (from, pick) => { const out = map(); each((n, x, z, i, j) => { let v = from[n]; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = i + a, Z = j + b; v = pick(v, X < 0 || Z < 0 || X >= NX || Z >= NZ ? 0 : from[Z * NX + X]); } out[n] = v; }); return out; };
    this.solid = near(near(this.top, Math.min), Math.max); const walk = (x, z, by) => Math.hypot(x, z) < COURT_R + by || AREAS.some(a => x > a.x0 - by && x < a.x1 + by && z > a.z0 - by && z < a.z1 + by);
    const on = map(); each((n, x, z) => { if (walk(x, z, 0)) this.solid[n] = 0; if (walk(x, z, 0.3)) on[n] = 1; });          // what hangs over a street, an eave or the Gate itself, is open underneath
    // Neighbours are blended, so that the camera glides. Only spots she can stand on have a say.
    const soft = (from, r) => { const out = map(); each((n, x, z, i, j) => { let v = 0, all = 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const X = i + a, Z = j + b; if (X < 0 || Z < 0 || X >= NX || Z >= NZ || !on[Z * NX + X]) continue; const k = (r + 1 - Math.abs(a)) * (r + 1 - Math.abs(b)); v += from[Z * NX + X] * k; all += k; } out[n] = all ? v / all : 0; }); return out; };
    this.ways = [0, LOW_TURN].map(yaw => {
      let shift = map(), lift = map();
      each((n, x, z) => { if (!on[n]) return; let best = 1e9; for (const o of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5]) { const c = Math.max(0, this.steep(x, z, yaw, o) - 0.3) + Math.abs(o) * 0.09; if (c < best - 1e-6) { best = c; shift[n] = o; } } });
      shift = soft(shift, 2); each((n, x, z) => { if (on[n]) lift[n] = this.steep(x, z, yaw, shift[n]); }); return { shift, lift: soft(lift, 2).map((v, n) => Math.max(v, lift[n])) };
    });
    return this;
  }
  // The least slope at which a line from Bella's neck, going back along `yaw` to a camera `aside` metres further to her right than usual, clears everything on its way.
  // Where the camera itself may be, that goes for eaves and lanterns too.
  steep(x, z, yaw, aside = 0) {
    const S = Math.sin(yaw), C = Math.cos(yaw), { solid } = this; let e = 0;
    for (const o of [-0.4, 0, 0.4]) for (let d = 0.9; d < REACH * Math.cos(e) + 0.5; d += 0.3) { const k = d / REACH, r = o * (1 - 0.15 * k) + (aside + 0.57) * Math.min(1, k * 1.15), top = this.at(x + S * d + C * r, z + C * d - S * r, d > 6 ? this.top : solid); if (top > NECK) e = Math.max(e, Math.atan2(top + (d > 6 ? 0.8 : CLEAR) - NECK, d)); }
    return Math.min(e, 1.2);
  }
  // What lowView wants to know for wherever she is, blended between squares and between the two ways of looking.
  rig(x, z, yaw) {
    const u = Math.min(NX - 1.001, Math.max(0, (x - X0) / CELL - 0.5)), v = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / CELL - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * NX + i, t = Math.min(1, Math.max(0, yaw / LOW_TURN));
    const get = key => { const [p, q] = this.ways.map(w => { const m = w[key]; return mix(mix(m[n], m[n + 1], a), mix(m[n + NX], m[n + NX + 1], a), b); }); return mix(p, q, t); }; return { lift: get('lift'), shift: get('shift') };
  }
  // Is there a building between the eye and a spot this high over the street? deep: how many steps of 0.6 m of it there have to be in a row. An eave is one, a house more.
  hides(eye, x, y, z, deep = 1) {
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, n = Math.ceil(Math.hypot(dx, dz) / 0.6); let in_ = 0;
    for (let i = 1; i < n; i++) { const k = i / n; in_ = eye.y + dy * k < this.at(eye.x + dx * k, eye.z + dz * k, this.solid) - 0.15 ? in_ + 1 : 0; if (in_ >= deep) return true; } return false;
  }
  // How far in front of the eye the nearest part of town in the picture is. lens: see column.
  nearest(p, lens, most = 9) {
    let n = most; const i0 = Math.max(0, Math.floor((p.x - most - X0) / CELL)), i1 = Math.min(NX - 1, Math.floor((p.x + most - X0) / CELL)), j0 = Math.max(0, Math.floor((p.z - most - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.floor((p.z + most - Z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) n = Math.min(n, column(p, lens, X0 + (i + 0.5) * CELL, this.top[j * NX + i], Z0 + (j + 0.5) * CELL, 0.36)); return n;
  }
}
// How far off the nearest part of an upright post is that shows in the picture: it stands on the street, `top` high and r thick. Far away if none of it shows.
// lens: e, the camera's matrix (right, up and back in its first three columns), tx and ty, half the picture's width and height at one metre, and fall, how fast the lowest line of sight comes down.
export function column(p, { e, tx, ty, fall }, x, top, z, r) {
  const X = x - p.x, Y = top - p.y, Z = z - p.z, mid = -(X * e[8] + Y * e[9] + Z * e[10]), far = mid + r; if (far <= 0) return 1e9;
  const u = Math.abs(X * e[0] + Y * e[1] + Z * e[2]) - r, v = X * e[4] + Y * e[5] + Z * e[6] + r * Math.abs(e[9]); return u > far * tx || v < -far * ty ? 1e9 : Math.max(mid - r, fall > 0.01 ? -Y / fall : 0);
}
