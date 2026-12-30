// The enemy radar: a round motion tracker on its own small 2D canvas, so it never costs a 3D draw call.
// Up is the way the camera looks, and Bella is the white arrow in the middle.
import { HAUL_PATH } from './config.js';

const { sin, cos, min, max, abs, atan2, hypot, PI } = Math;
export const RANGE = 25;             // how far it reaches, in metres
export const BEAT = 0.5;             // seconds a pulse takes to cross. Also the beat itself, 120 BPM, when there is no music to follow.
const [GATE_X, GATE_Z] = HAUL_PATH[HAUL_PATH.length - 1];       // just outside the north gate, where Daisy waits until the sim has her

// ---------- the math ----------
// The way the camera looks, as the angle the view calls yaw: 0 is north. Read off the camera itself, so it also holds
// on the town map, in the drop and in the close-up of the Great Move.
export const heading = ({ pos, look }) => atan2(pos.x - look.x, pos.z - look.z);

// Where something dx east and dz south of Bella belongs: x to the right, y down, the rim at 1.
// Out of range it sits on the rim (`far`), and `a` is the way its arrow points.
export function plot(dx, dz, yaw, range = RANGE) {
  const s = sin(yaw), c = cos(yaw), x = dx * c - dz * s, y = dx * s + dz * c, d = hypot(x, y), far = d > range, k = 1 / (far ? d : range);
  return { x: x * k, y: y * k, far, a: atan2(y, x) };
}

// Metres above the street. The town is flat, so today that means cats in the air (the arc the view draws) and cats
// down a Swiss floor. Anything the sim gives a `y` uses that instead.
export const heightOf = e => e.y !== undefined ? e.y : e.air > 0 ? sin((1 - e.air / e.airT) * PI) * 2 : e.state === 'hole' ? -min(3, e.t * 5) : 0;
// Full brightness within half a metre of Bella's own height, then dimmer the further above or below, but never gone.
export const fade = dy => 1 - 0.7 * min(1, max(0, abs(dy) - 0.5) / 2.5);

// Everything to show. Daisy always comes first and the Great Wheel second, then the squad, the cats and the loose wheels.
export function blips(sim, yaw) {
  const b = sim.bella, high = heightOf(b), out = [], add = (kind, e, big = false) => out.push({ kind, big, ...plot(e.x - b.x, e.z - b.z, yaw), alpha: fade(heightOf(e) - high) });
  add('daisy', sim.daisy || { x: GATE_X, z: GATE_Z }); add('great', sim.great);
  for (const f of [sim.indy, ...sim.poms]) add('squad', f);
  const cats = sim.cats.filter(c => sim.active(c));             // not the ones in a net or running home
  for (const c of cats) add('cat', c, c.type === 'chonk');
  for (const w of [...cats.filter(c => c.carry), ...sim.dropped]) add('wheel', w);
  return out;
}

// Seconds since the last beat. The night band plays kick and snare on every beat, every second eighth (see score.js), so follow that while it can be heard.
// With the sound off, no drum lately or no audio passed in, it is 120 BPM on the game's own clock.
export class Beat {
  constructor() { this.due = Infinity; this.hit = -Infinity; this.k = null; this.moved = -Infinity; }
  since(audio, time) {
    if (!audio?.mode || audio.muted || audio.ctx?.state !== 'running') return time % BEAT;
    const t = audio.ctx.currentTime;
    // The band's clock (audio.js): eighth note k sounds at origin + k * 0.25 / rate. Kick and snare land on every second eighth, one beat.
    if (audio.origin !== null && audio.origin !== undefined && audio.k > -1e8) {
      const per = 0.25 / (audio.rate > 0 ? audio.rate : 1);
      let k = Math.floor((t - audio.origin) / per + 1e-6); k -= ((k % 2) + 2) % 2;
      this.hit = audio.origin + k * per;
      if (audio.k !== this.k) { this.k = audio.k; this.moved = t; } else if (t - this.moved > 2) this.hit = -Infinity;   // the band stopped scheduling
    }
    return t - this.hit < 2 ? t - this.hit : time % BEAT;
  }
}

// ---------- the drawing ----------
// Measured on the 280 px canvas in index.html. A phone shows it at less than half that.
// Dots reach out to REACH. The band between there and the rim is kept for Daisy and the Great Wheel when they are out of range.
const RIM = 122, BAND = 109, REACH = 97, INK = '#120726';
// Color, radius and outline. Loose wheels have hardly any outline, so a thief shows as a gold dot in a red ring.
const LOOK = { daisy: ['#b46bff', 0, 4], great: ['#ffc53d', 10, 2], squad: ['#35c0cc', 6.5, 4], cat: ['#ff4257', 8, 4], wheel: ['#ffc53d', 5, 1] };

export class Radar {
  constructor(canvas) {
    this.g = canvas.getContext('2d'); this.mid = canvas.width / 2; this.beat = new Beat(); this.pulse = null; this.calm = matchMedia('(prefers-reduced-motion:reduce)');
    this.crown = new Path2D('M-13-6L-6 0L0-10L6 0L13-6L10 10H-10z'); this.arrow = new Path2D('M11 0L-7 9V-9z'); this.nose = new Path2D('M13 0L-10 9.5L-5 0L-10-9.5z');
  }
  read(sim, view) { const yaw = heading(view); return { range: RANGE, heading: yaw, pulse: this.pulse, blips: blips(sim, yaw) }; }
  draw(sim, view, audio) {
    const g = this.g, m = this.mid, k = this.beat.since(audio, sim.time) / BEAT; this.pulse = k < 1 && !this.calm.matches ? k : null;
    const state = this.read(sim, view), [daisy, great, ...others] = state.blips;
    const at = (x, y, turn = 0, size = 1) => { g.setTransform(1, 0, 0, 1, m + x, m + y); g.rotate(turn); g.scale(size, size); };
    const ring = (r, wide, color, fill = '#0000') => { g.beginPath(); g.arc(0, 0, max(0, r), 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = wide; g.strokeStyle = color; g.stroke(); };
    at(0, 0); g.globalAlpha = 1; g.lineJoin = 'round'; g.clearRect(-m, -m, m * 2, m * 2);
    ring(RIM, 4, '#7d5bb5', '#160a32dd'); ring(REACH / 2, 2, '#ffffff2b');
    if (this.pulse !== null) { g.globalAlpha = 1 - k; ring(RIM * k, 6, '#cdb8ff'); }
    // Arrows on the rim. Every outline goes first, so a crowd coming the same way reads as one shape.
    g.strokeStyle = INK; g.lineWidth = 4;
    for (const pass of ['stroke', 'fill']) for (const b of state.blips) if (b.far) { at(b.x * RIM, b.y * RIM, b.a, b.big ? 1.3 : 1); g.globalAlpha = b.alpha; g.fillStyle = LOOK[b.kind][0]; g[pass](this.arrow); }
    // Dots: Daisy's crown under her cats, and the Great Wheel over the ones pulling it.
    for (const b of [daisy, ...others, great]) {
      if (b.far && b !== daisy && b !== great) continue;
      const [color, r, line] = LOOK[b.kind], reach = b.far ? BAND : REACH;
      at(b.x * reach, b.y * reach, 0, b.big ? 1.5 : 1); g.globalAlpha = b.alpha; g.fillStyle = color; g.lineWidth = line;
      if (b === daisy) { g.stroke(this.crown); g.fill(this.crown); } else { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.fill(); }
    }
    // Bella, turned the way she faces.
    at(0, 0, PI / 2 - (sim.bella.face - state.heading)); g.globalAlpha = 1; g.fillStyle = '#fff'; g.lineWidth = 4; g.stroke(this.nose); g.fill(this.nose);
  }
}
