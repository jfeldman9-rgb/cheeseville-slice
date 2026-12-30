// The town's sound. voices.js makes the clips, score.js writes the tune, and this file plays both on one clock:
// the simulation's own, so the band, the marching, the traps and the turning court can never drift apart.
import { RATE, VOICES, render } from './voices.js';
import { band, sing, inTune, chordAt, MOTIF, BAR } from './score.js';
import { REACT } from './react.js';

export const MOST = 24;              // sounds at once; the least important gives way
export const CHOIR = 12;             // cats that sing, each from where it stands
export const OPEN = 18000, MUFFLED = 430;        // the one filter, in Hz: out in the square, and indoors
const AHEAD = 0.15, EIGHTH = 0.25, LOUD = 0.9;
const { min, max, abs, hypot, ceil, floor, random } = Math, clamp = (v, a, b) => min(b, max(a, v));

// What each thing sounds like. a: the Audio below. e: the event, with pan (-1 left to 1 right) and near (1 close, 0 far).
// Pitched traps take their notes from the chord the band is on, so a chain of them is a tune.
const PITCH = { grunt: 0, zoomie: 9, chonk: -13 };       // how much higher or lower each kind of cat speaks, in semitones
const v = (a, name, e, o = {}) => a.voice(name, { pan: e.pan, ...o, gain: (o.gain ?? 1) * (e.near ?? 1) });
export const SOUNDS = {
  // the evening, and buttons
  ui: a => a.voice('tap', { gain: 0.6, note: 79 }), tap: a => a.voice('knock', { gain: 0.5, note: 64 }),
  place: a => { a.voice('thud', { gain: 0.6 }); a.voice('marimba', { note: 62, gain: 0.4, at: 0.03 }); }, no: a => { a.voice('reed', { note: 47, gain: 0.45 }); a.voice('reed', { note: 46, gain: 0.45, at: 0.12 }); },
  daisy: a => { a.voice('meow', { note: 62, gain: 0.8 }); a.voice('reed', { note: 50, gain: 0.5, at: 0.3 }); a.voice('reed', { note: 53, gain: 0.5, at: 0.5 }); a.voice('reed', { note: 49, gain: 0.6, at: 0.7 }); },
  start: a => MOTIF.forEach((n, i) => a.voice('crown', { note: n, gain: 0.4, at: i * EIGHTH / 2 })),
  firstlight: a => { for (let i = 0; i < 4; i++) a.voice('bird', { note: 94 + (i * 5) % 7, gain: 0.5, pan: i % 2 ? 0.6 : -0.6, at: i * 0.31 }); a.voice('violin', { note: 81, gain: 0.5 }); },
  // cats
  spawn: (a, e) => v(a, 'meow', e, { note: 69 + PITCH[e.cat], gain: 0.3 + 0.3 * random() }),
  hit: (a, e) => { const k = { bella: 0.32, roll: 0.7, gun: 0.75, indy: 0.25, pom: 0.14, trap: 0.4 }[e.by] ?? 0.4; v(a, 'thud', e, { note: 50 - (e.cat === 'chonk' ? 7 : 0) + random() * 3, gain: k }); if (e.dmg >= 1 && random() < 0.4) v(a, 'mew', e, { note: 72 + PITCH[e.cat] - 3, gain: 0.35, at: 0.04 }); if (e.by === 'gun') v(a, 'splat', e, { gain: 0.5 }); },
  launch: (a, e) => { v(a, 'whoosh', e, { note: 64, gain: 0.42 }); if (!e.soft) v(a, 'yowl', e, { note: 78 + PITCH[e.cat] + random() * 4, gain: 0.3 }); },
  land: (a, e) => { if (e.soft) return v(a, 'thud', e, { note: 55, gain: 0.3 }); v(a, 'splat', e, { note: e.cat === 'chonk' ? 52 : 58 + random() * 5, gain: 0.65 }); v(a, 'thud', e, { note: 46, gain: 0.28 }); },
  helmet: (a, e) => v(a, 'helmet', e, { note: 74 - PITCH[e.cat] / 4, gain: 0.8, pri: 4 }),
  dazed: (a, e) => { for (let i = 0; i < 2; i++) v(a, 'bird', e, { note: 100 + i * 3, gain: 0.35, at: i * 0.4 }); },
  getup: (a, e) => v(a, 'mew', e, { note: 67 + PITCH[e.cat], gain: 0.35 }),
  scram: (a, e) => v(a, 'yowl', e, { note: 76 + PITCH[e.cat] + random() * 3, gain: 0.5 }),
  puff: (a, e) => v(a, 'pop', e, { note: 67, gain: 0.35 }),
  deadend: (a, e) => { v(a, 'mew', e, { note: 72, gain: 0.5 }); v(a, 'mew', e, { note: 75, gain: 0.5, at: 0.3 }); },
  warn: (a, e) => v(a, 'hiss', e, { note: e.r > 2 ? 60 : 69, gain: 0.8, pri: 4 }),
  swipe: (a, e) => v(a, 'whoosh', e, { note: 70, gain: 0.6 }),
  smash: (a, e) => { v(a, 'tuba', e, { note: 26, gain: 1, pri: 4 }); v(a, 'thud', e, { note: 38, gain: 1, pri: 4 }); v(a, 'splat', e, { note: 50, gain: 0.6, at: 0.03 }); },
  sit: (a, e) => { v(a, 'tuba', e, { note: 33, gain: 0.8 }); v(a, 'tuba', e, { note: 28, gain: 0.8, at: 0.2 }); },
  stolen: (a, e) => [57, 56, 50].forEach((n, i) => v(a, 'reed', e, { note: n, gain: 0.6, at: i * 0.16 })),
  // Bella. Her three hits are the first three notes of her tune.
  swing: (a, e) => v(a, 'whoosh', e, { note: 56 + e.combo * 3, gain: 0.5 }),
  strike: (a, e) => { if (!e.n) return v(a, 'whoosh', e, { note: 67, gain: 0.2 }); v(a, 'crown', e, { note: MOTIF[e.combo - 1], gain: e.third ? 0.95 : 0.7, pri: 5 }); v(a, 'kick', e, { note: e.third ? 34 : 40, gain: e.third ? 0.9 : 0.45, pri: 5 }); if (e.third) v(a, 'splat', e, { note: 57, gain: 0.7, pri: 4 }); if (e.big) v(a, 'tuba', e, { note: 31, gain: 0.7 }); },
  bark: (a, e) => { v(a, 'bark', e, { note: 72, gain: 0.9, pri: 5 }); v(a, 'bark', e, { note: 74, gain: 0.8, at: 0.13, pri: 5 }); },
  roll: (a, e) => { v(a, 'roll', e, { gain: 0.9, pri: 4 }); v(a, 'whoosh', e, { note: 52, gain: 0.6 }); },
  bounce: (a, e) => v(a, 'thud', e, { note: e.by === 'gun' ? 53 : 48, gain: 0.5 }),
  bowl: (a, e) => { v(a, 'thud', e, { note: 50, gain: 0.6 }); v(a, 'splat', e, { note: 56, gain: 0.4 }); },
  ouch: (a, e) => { v(a, 'bark', e, { note: 80, gain: 0.55, pri: 5 }); v(a, 'thud', e, { gain: 0.6 }); },
  curl: (a, e) => { v(a, 'mew', e, { note: 69, gain: 0.5, pri: 4 }); v(a, 'mew', e, { note: 64, gain: 0.45, at: 0.26, pri: 4 }); },
  laugh: (a, e) => { for (let i = 0; i < 5; i++) v(a, 'bark', e, { note: 81 - i % 2 * 2, gain: 0.4, at: i * EIGHTH / 2, pri: 4 }); v(a, 'crown', e, { note: 86, gain: 0.35 }); },
  // friends: Indy's sword is a harpsichord
  slash: (a, e) => [3, 4, 5].forEach((n, i) => v(a, 'harpsi', e, { note: a.note(n) + 12, gain: 0.55 + 0.1 * i, at: i * 0.055, pri: 3 })),
  squad: (a, e) => { v(a, 'bark', e, { note: 82, gain: 0.35 }); v(a, 'bark', e, { note: 84, gain: 0.35, at: 0.12 }); },
  dizzy: (a, e) => v(a, 'bird', e, { note: 93, gain: 0.4 }), fluff: (a, e) => { v(a, 'pop', e, { note: 76, gain: 0.4 }); v(a, 'bark', e, { note: 84, gain: 0.25, at: 0.08 }); },
  call: (a, e) => { v(a, 'brass', { near: 1, pan: e.pan }, { note: 57, gain: 0.26 }); v(a, 'brass', { near: 1, pan: e.pan }, { note: 62, gain: 0.3, at: EIGHTH / 2 }); },
  // cheese
  drop: (a, e) => { v(a, 'marimba', e, { note: a.note(1), gain: 0.6 }); v(a, 'thud', e, { note: 52, gain: 0.4 }); },
  saved: (a, e) => { v(a, 'bell', e, { note: a.note(4) + 24, gain: 0.7 }); v(a, 'bell', e, { note: a.note(5) + 24, gain: 0.7, at: 0.09 }); },
  grab: (a, e) => { v(a, 'pop', e, { note: 64, gain: 0.5 }); v(a, 'nya', e, { note: 67, gain: 0.4, at: 0.05 }); },
  haul: a => [50, 50, 57].forEach((n, i) => a.voice('brass', { note: n, gain: 0.5, at: i * EIGHTH, pri: 4 })),
  // traps, each with its own instrument
  creak: (a, e) => v(a, 'pizz', e, { note: a.note(2), gain: 0.6 }),
  net: (a, e) => {                    // mozzarella: a tight snare, rubber, then a violin swell. Every trap in a chain is a step higher.
    const up = e.nth || 0; a.bright(); v(a, 'snare', e, { gain: 1, note: 60 + up * 2, pri: 5 }); v(a, 'twang', e, { note: 50 + up * 2, gain: 0.9, pri: 5 }); v(a, 'violin', e, { note: a.note(3 + up) + 12, gain: 0.8, at: 0.02, pri: 4 });
    // A catch finishes Bella's tune: F sharp, G. In a chain, only the last net gets to.
    a.finish(e);
  },
  rearm: (a, e) => [1, 2, 3].forEach((n, i) => v(a, 'pizz', e, { note: a.note(n) + 12, gain: 0.5, at: i * EIGHTH / 2 })),
  fall: (a, e) => { v(a, 'bass', e, { note: a.root(), gain: 0.75, pri: 4 }); v(a, 'yowl', e, { note: 81, gain: 0.2 }); },
  pop: (a, e) => { v(a, 'bass', e, { note: a.root() + 12, gain: 0.5 }); v(a, 'pop', e, { gain: 0.4 }); },
  dodge: (a, e) => { v(a, 'pop', e, { note: 79, gain: 0.4 }); v(a, 'nya', e, { note: 74, gain: 0.4, at: 0.06 }); },
  stuck: (a, e) => { v(a, 'bass', e, { note: 26, gain: 1, pri: 4 }); v(a, 'tuba', e, { note: 26, gain: 0.7, at: 0.05 }); },
  shot: (a, e) => { v(a, 'brass', e, { note: a.root() + 12, gain: 1, pri: 5 }); v(a, 'kick', e, { note: 33, gain: 0.8, pri: 4 }); },
  chew: (a, e) => v(a, 'marimba', e, { note: a.note(ceil((e.left ?? 1) * 4) + (e.id || 0) % 3) + 12, gain: 0.6, pri: 3 }),          // lower as the wall wears away
  wallbreak: (a, e) => { for (let i = 0; i < 6; i++) v(a, 'marimba', e, { note: a.note(6 - i) + 12, gain: 0.7, at: i * 0.05, pri: 4 }); v(a, 'thud', e, { note: 40, gain: 1, pri: 4 }); v(a, 'splat', e, { note: 50, gain: 0.8 }); },
  // the turning court, alone in the silence
  now: a => a.voice('whoosh', { note: 48, gain: 0.7, pri: 6 }), knock: (a, e) => { a.voice('knock', { note: 57 + (e.n || 0) * 2, gain: 1, pri: 6 }); a.voice('thud', { note: 43, gain: 0.6, pri: 6 }); },
  turn: (a, e) => a.voice('rumble', { gain: e.shout === false ? 0.4 : 0.8, pri: 6 }), clunk: (a, e) => { const k = e.shout === false ? 0.45 : 1; a.voice('clunk', { note: 42 - (e.n - 1), gain: k, pri: 6 }); a.voice('kick', { note: 31, gain: 0.8 * k, pri: 6 }); },
  turned: a => { a.voice('clunk', { note: 35, gain: 1, pri: 6 }); a.voice('thud', { note: 36, gain: 1, pri: 6 }); },
  snap: a => { a.voice('kick', { gain: 1, pri: 6 }); a.voice('snare', { gain: 0.8, pri: 6 }); }, rewind: a => a.voice('rumble', { note: 43, gain: 0.4, pri: 3 }),
  // light
  snuff: (a, e) => v(a, 'snuff', e, { gain: 0.8 }), relight: (a, e) => v(a, 'relight', e, { note: a.note(5) + 24, gain: 0.9 }),
  sunrise: a => { [62, 66, 69, 74].forEach((n, i) => a.voice('violin', { note: n + 12, gain: 0.6, at: i * 0.1, pri: 6 })); a.voice('tuba', { note: 38, gain: 0.9, pri: 6 }); a.voice('crown', { note: 86, gain: 0.5, at: 0.1, pri: 6 }); for (let i = 0; i < 4; i++) a.voice('bird', { note: 95 + i * 2, gain: 0.45, at: 0.3 + i * 0.35, pan: i % 2 ? 0.7 : -0.7 }); },
  won: a => { [...MOTIF, 86].forEach((n, i) => a.voice('crown', { note: n, gain: 0.55, at: i * EIGHTH / 2, pri: 6 })); a.voice('violin', { note: 81, gain: 0.5, at: 0.6, pri: 6 }); },
  lost: a => { [57, 53, 52, 50].forEach((n, i) => a.voice('reed', { note: n, gain: 0.7, at: i * EIGHTH, pri: 6 })); a.voice('tuba', { note: 38, gain: 0.8, at: 0.75, pri: 6 }); },
};
// The Great Move is the only silence of the night. While it lasts, only the court, Bella and a real threat make a sound.
const HEARD = new Set(['ui', 'tap', 'no', 'now', 'knock', 'turn', 'clunk', 'turned', 'snap', 'net', 'fall', 'launch', 'land', 'swing', 'strike', 'hit', 'bark', 'roll', 'bounce', 'ouch', 'curl', 'laugh', 'warn', 'swipe', 'smash', 'helmet', 'wallbreak', 'sunrise', 'won', 'lost']);
const SINGING = new Set(['walk', 'flee', 'haul', 'grab', 'chew', 'sniff', 'vault']);

export class Audio {
  constructor({ Context = globalThis.AudioContext || globalThis.webkitAudioContext } = {}) {
    this.Context = Context; this.muted = false; this.clips = {}; this.buf = {}; this.live = []; this.last = {}; this.seats = new Map(); this.todo = Object.keys(VOICES);
    this.mode = null; this.mood = 'night'; this.k = 0; this.p = 0; this.origin = null; this.rate = 1; this.shine = -1; this.hushed = false; this.indoors = false; this.endings = [];
  }
  // Work out the clips a few at a time while nothing else is happening, so loading never stutters.
  prepare() {
    const later = globalThis.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 400 }) : f => setTimeout(f, 24);
    const one = () => { const n = this.todo.shift(); if (!n) return; this.clips[n] = render(n); if (this.ctx) this.load(n); later(one); }; later(one);
  }
  load(n) { const a = this.clips[n]; if (!a || this.buf[n]) return; const b = this.buf[n] = this.ctx.createBuffer(1, a.length, RATE); b.getChannelData(0).set(a); delete this.clips[n]; }
  unlock() {
    if (!this.ctx) {
      if (!this.Context) return; const c = this.ctx = new this.Context(), gain = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
      const squash = c.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 5; squash.attack.value = 0.004; squash.release.value = 0.16;
      // Whatever still pokes through is rounded off instead of crackling.
      const soft = c.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 2, a = abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); } soft.curve = curve; const half = gain(0.5, soft); squash.connect(half); soft.connect(c.destination);
      this.out = gain(this.muted ? 0 : LOUD, squash); this.dry = gain(0.85, this.out); this.music = gain(1, this.out); this.tune = gain(0.55, this.music);
      this.door = c.createBiquadFilter(); this.door.type = 'lowpass'; this.door.frequency.value = OPEN; this.door.Q.value = 0.6; this.door.connect(this.music);      // drums and choir go through here
      this.band = gain(0.95, this.door); this.choir = gain(1.8, this.door);
      for (const n of Object.keys(this.clips)) this.load(n);
    }
    if (this.ctx.state !== 'running') this.ctx.resume()?.catch?.(() => {});
  }
  mute(v) { this.muted = v; if (this.out) this.out.gain.value = v ? 0 : LOUD; if (v) this.drop(); }
  suspend() { this.ctx?.suspend()?.catch?.(() => {}); }
  drop() { for (const l of this.live) this.cut(l); this.live.length = 0; }
  cut(l) { const t = this.ctx.currentTime; try { l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0, t, 0.006); l.src.stop(max(t, l.start) + 0.03); } catch { /* already over */ } }

  // Play one clip. note: MIDI pitch. at: seconds from now. pri: who gives way when 24 are already sounding.
  voice(name, { note, gain = 1, pan = 0, at = 0, when, bus = this.dry, pri = 3 } = {}) {
    if (!this.ctx || this.muted) return null; const buf = this.buf[name]; if (!buf) return null;
    const c = this.ctx, now = c.currentTime, t = max(now, when ?? now + at), rate = note === undefined ? 1 : clamp(2 ** ((note - VOICES[name].key) / 12), 0.2, 5);
    this.live = this.live.filter(l => l.end > now);
    if (this.live.length >= MOST) { let low = this.live[0]; for (const l of this.live) if (l.pri < low.pri || l.pri === low.pri && l.end < low.end) low = l; if (low.pri > pri || low.pri === pri && pri < 3) return null; this.cut(low); this.live.splice(this.live.indexOf(low), 1); }
    // In a big fight the small sounds make room for each other, so it never turns to mush.
    if (bus === this.dry && pri < 5) gain /= 1 + 0.07 * this.live.reduce((n, l) => n + l.fx, 0);
    const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; src.playbackRate.value = rate; g.gain.value = gain; src.connect(g); let end = g;
    if (abs(pan) > 0.02 && c.createStereoPanner) { end = c.createStereoPanner(); end.pan.value = clamp(pan, -1, 1); g.connect(end); }
    end.connect(bus); src.start(t); src.onended = () => { src.disconnect(); g.disconnect(); if (end !== g) end.disconnect(); };
    const l = { src, g, start: t, end: t + buf.length / RATE / rate, pri, fx: +(bus === this.dry) }; this.live.push(l); return l;
  }
  // Notes that fit the chord of the moment.
  get here() { return this.mode === 'night' ? floor(this.p) : 0; }
  note(up) { return inTune(this.here, up, this.mood); }
  root() { return chordAt(this.here, this.mood)[0]; }
  bright() { this.shine = this.here + BAR + 4; }
  finish(e) { for (const l of this.endings) if (l && l.start > this.ctx.currentTime) this.cut(l); this.endings = [v(this, 'crown', { ...e, near: max(0.6, e.near ?? 1) }, { note: MOTIF[3], gain: 0.75, at: EIGHTH, pri: 5 }), v(this, 'crown', { ...e, near: max(0.6, e.near ?? 1) }, { note: MOTIF[4], gain: 0.85, at: EIGHTH * 2, pri: 5 })]; }

  play(name, e = {}) {
    if (!this.ctx || this.muted || !SOUNDS[name] || this.hushed && !HEARD.has(name)) return; const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -1) < 0.045 && name !== 'strike' && name !== 'net') return; this.last[name] = now; SOUNDS[name](this, e);
  }
  // An event from the simulation, heard from where the camera is looking.
  hear(e, ear) {
    const r = REACT[e.type]; if (!r) return; const placed = e.x !== undefined && e.x !== null, d = placed ? hypot(e.x - ear.x, e.z - ear.z) : 0;
    this.play(r.sound, { ...e, pan: placed ? clamp((e.x - ear.x) / 11, -0.9, 0.9) : 0, near: 1 / (1 + (d / 11) ** 2) });
  }

  // ---------- the clock ----------
  setMusic(mode) { if (this.mode === mode) return; this.mode = mode; this.origin = null; this.k = -1e9; this.mood = mode === 'night' ? 'night' : 'evening'; this.hush(false); if (mode !== 'night') { this.emptyChoir(); this.indoors = false; this.door?.frequency.setTargetAtTime(OPEN, this.ctx.currentTime, 0.05); } }
  // Called every frame. p: eighth notes since the downbeat, straight from the simulation. rate: how fast they pass (1 is 120 beats a minute).
  tick({ p = null, rate = 1, sim = null, ear = null, peak = 0 } = {}) {
    if (!this.ctx || !this.mode || this.ctx.state !== 'running') return; const now = this.ctx.currentTime;
    if (this.mode !== 'night') { this.start0 ??= now; p = (now - this.start0) / EIGHTH; rate = 1; }
    if (p === null) return;
    if (sim) this.listen(sim, ear || sim.bella, now);
    if (p < this.p - 0.5 || this.k < p - 4) this.k = ceil(p - 0.05);       // the count began again, or the picture stalled
    this.p = p; if (this.muted || !(rate > 0) || rate > 1.6) { this.k = max(this.k, ceil(p)); this.origin = null; return; }
    // Follow the simulation's clock, smoothing over the unevenness of frames.
    const zero = now - p * EIGHTH / rate; if (this.origin === null || rate !== this.rate || abs(zero - this.origin) > 0.04) this.origin = zero; else this.origin += (zero - this.origin) * 0.07; this.rate = rate;
    for (let t; (t = this.origin + this.k * EIGHTH / rate) < now + AHEAD; this.k++) if (t > now - 0.04) this.eighth(this.k, max(t, now), rate, sim, peak);
  }
  eighth(k, when, rate, sim, peak) {
    const e = ((k % BAR) + BAR) % BAR; if (sim && (e === 0 || k <= 0)) this.mood = sim.light || sim.dawnAt - sim.time < 20 ? 'dawn' : 'night';
    if (this.hushed) return;
    const s = this.s = { mood: this.mood, tense: sim ? min(1, sim.onStreet() / 28) : 0, chonk: !!sim?.cats.some(c => c.type === 'chonk' && c.state !== 'netted'), bright: k < this.shine, peak };
    for (const [name, note, gain, bus, late] of band(k, s)) this.voice(name, { note, gain, when: when + late * EIGHTH / rate, bus: this[bus], pri: name === 'pizz' || name === 'hat' ? 0 : 2 });
    for (const seat of this.seats.values()) {
      if (!seat.on) continue; const n = sing(k, seat.slot, seat.type, s); if (!n) continue;
      if (seat.last && seat.last.end > when) this.fade(seat.last, when);       // one voice each: a new note ends the old one
      seat.last = this.voice(n.short ? 'nya' : 'sing', { note: n.note, gain: seat.type === 'chonk' ? 1.3 : 0.8, when: when + seat.late, bus: seat.g, pri: 1 });
    }
  }
  fade(l, t) { try { l.g.gain.setTargetAtTime(0, t, 0.012); l.src.stop(t + 0.06); l.end = min(l.end, t + 0.06); } catch { /* already over */ } }

  // ---------- the choir, the door and the silence ----------
  listen(sim, ear, now) {
    this.hush(sim.court.shout && sim.court.phase !== 'idle' || sim.court.snap > 0);
    const room = sim.areaOf(sim.bella.x, sim.bella.z).id, inside = room === 'alley' || room === 'cellar';
    if (inside !== this.indoors) { this.indoors = inside; this.door.frequency.setTargetAtTime(inside ? MUFFLED : OPEN, now, inside ? 0.09 : 0.03); }       // closes softly, snaps wide open
    if (now - (this.seatedAt ?? -1) < 0.08) return; this.seatedAt = now;
    const here = new Map(sim.cats.map(c => [c.id, c]));
    for (const [id, s] of this.seats) { const c = here.get(id); if (!c || c.state === 'netted' || c.state === 'scram') this.unseat(id, s, now); }      // every catch takes a voice away
    if (!sim.light) for (const c of sim.cats) { if (this.seats.size >= CHOIR) break; if (!this.seats.has(c.id) && SINGING.has(c.state) && c.z > -26) this.seat(c); }
    let on = 0; for (const [id, s] of this.seats) { const c = here.get(id); s.on = SINGING.has(c.state) && c.stun <= 0 && c.sit <= 0 && c.air <= 0; on += s.on; }
    const each = 0.62 / (1 + on * 0.12);
    for (const [id, s] of this.seats) {
      const c = here.get(id), d = hypot(c.x - ear.x, c.z - ear.z);
      s.g.gain.setTargetAtTime(s.on ? each * (0.14 + 0.86 / (1 + (d / 9) ** 2)) : 0, now, 0.05); s.p?.pan.setTargetAtTime(clamp((c.x - ear.x) / 9, -1, 1), now, 0.06);
    }
  }
  seat(c) { const taken = new Set([...this.seats.values()].map(s => s.slot)); let slot = 0; while (taken.has(slot)) slot++; const g = this.ctx.createGain(), p = this.ctx.createStereoPanner?.(); g.gain.value = 0; if (p) g.connect(p).connect(this.choir); else g.connect(this.choir); this.seats.set(c.id, { slot, type: c.type, g, p, on: false, last: null, late: (c.id * 7 % 5) * 0.006 }); }
  unseat(id, s, now) { this.seats.delete(id); s.g.gain.setTargetAtTime(0, now, 0.03); setTimeout(() => { s.g.disconnect(); s.p?.disconnect(); }, 400); }
  emptyChoir() { for (const [id, s] of this.seats) this.unseat(id, s, this.ctx.currentTime); }
  hush(on) { if (on === this.hushed) return; this.hushed = on; this.music?.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, on ? 0.012 : 0.008); }
}
