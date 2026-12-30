// The clips, the tune, and how the game plays them. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { VOICES, render, RATE, hz } from '../src/voices.js';
import { band, sing, chordAt, inTune, MOTIF, BAR } from '../src/score.js';
import { Audio, SOUNDS, MOST, CHOIR, OPEN, MUFFLED } from '../src/audio.js';
import { REACT } from '../src/react.js';
import { Sim, STEP } from '../src/sim.js';
import * as P from '../src/plan.js';
import { EIGHTH_STEPS } from '../src/config.js';
import { BOTS } from './bots.mjs';
import { StubContext } from './stub-audio.mjs';

const clips = Object.fromEntries(Object.keys(VOICES).map(n => [n, render(n)]));
// The loudest pitch between lo and hi Hz in one stretch of a clip.
function pitch(a, from, secs, lo, hi) {
  const i0 = Math.floor(from * RATE), n = Math.floor(secs * RATE); let best = 0, top = -1;
  for (let f = lo; f <= hi; f += (hi - lo) / 220) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n), p = 2 * Math.PI * f * i / RATE; re += a[i0 + i] * w * Math.cos(p); im += a[i0 + i] * w * Math.sin(p); } const e = re * re + im * im; if (e > top) { top = e; best = f; } }
  return best;
}
const close = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(0)} Hz, wanted ${b.toFixed(0)}`);

test('every clip is short, clean and level, and together they stay under 2 MB', () => {
  let bytes = 0; for (const [n, a] of Object.entries(clips)) { bytes += a.byteLength; assert.ok(a.every(Number.isFinite), n); const top = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(Math.abs(top - VOICES[n].peak) < 0.01, `${n} peaks at ${top}`); assert.ok(a.length / RATE <= 1.7, n); assert.ok(Math.abs(a[a.length - 1]) < 0.01, `${n} ends with a click`); }
  assert.ok(bytes < 2 * 1048576, `${(bytes / 1048576).toFixed(2)} MB`); assert.deepEqual([...render('meow')], [...clips.meow], 'the same every time');
});

test('a meow glides from 330 up to 520 and down to 260 Hz in 0.35 s, and a net falls from about 400 to 90', () => {
  assert.ok(Math.abs(clips.meow.length / RATE - 0.35) < 0.01);
  close(pitch(clips.meow, 0, 0.05, 280, 480), 350, 50, 'start'); close(pitch(clips.meow, 0.1, 0.05, 380, 640), 515, 25, 'top'); close(pitch(clips.meow, 0.29, 0.05, 200, 400), 280, 30, 'end');
  const early = pitch(clips.twang, 0, 0.04, 80, 480), late = pitch(clips.twang, 0.34, 0.08, 60, 300); assert.ok(early > 280 && late < 130, `${early.toFixed(0)} then ${late.toFixed(0)}`);
});

test('the instruments are in tune', () => { for (const n of ['marimba', 'harpsi', 'crown', 'box', 'violin', 'sing', 'nya', 'pizz', 'reed']) { const f = hz(VOICES[n].key); close(pitch(clips[n], 0.09, 0.1, f * 0.9, f * 1.1), f, f * 0.02, n); } });

test("Bella's motif is D A B F sharp G", () => assert.deepEqual(MOTIF.map(n => 'C C#D D#E F F#G G#A A#B '.slice(n % 12 * 2, n % 12 * 2 + 2).trim()), ['D', 'A', 'B', 'F#', 'G']));

test('the night is in a minor key and dawn turns it major, and every note belongs', () => {
  const minor = new Set([2, 4, 5, 7, 9, 10, 11, 0, 1]), major = new Set([2, 4, 6, 7, 9, 11, 1]);       // D minor with its bright G and A chords, then D major
  assert.equal(chordAt(0)[2] % 12, 5, 'F natural by night'); assert.equal(chordAt(0, 'dawn')[2] % 12, 6, 'F sharp at dawn');
  const drums = new Set(['kick', 'snare', 'hat', 'bird']);
  for (let k = 0; k < 128; k++) for (const tense of [0, 0.5, 1]) {
    for (const [v, n] of band(k, { tense, chonk: true, peak: 1 })) { assert.ok(VOICES[v], v); if (!drums.has(v)) assert.ok(minor.has(n % 12) || v === 'reed' && n % 12 === 8, `${v} plays ${n} at ${k}`); }          // the sneaky reed may slide up through G sharp
    for (const [v, n] of band(k, { mood: 'dawn', tense })) if (!drums.has(v)) assert.ok(major.has(n % 12), `${v} plays ${n} at dawn`);
  }
  assert.ok(Array.from({ length: 32 }, (_, k) => band(k, { mood: 'dawn' })).flat().some(n => n[0] === 'bird'), 'birds at dawn'); for (let u = 0; u < 9; u++) assert.ok(chordAt(12).slice(1).some(n => (n - inTune(12, u)) % 12 === 0));
});

test('one cat sings the tune alone, and twelve sing different parts of one chord', () => {
  const solo = [], many = new Set(); for (let k = 0; k < 64; k++) { const n = sing(k, 0); if (n) solo.push(n.note); }
  assert.ok(solo.length > 20); assert.ok(new Set(solo).size >= 7);
  for (let i = 0; i < CHOIR; i++) { const n = sing(0, i); assert.ok(n, `voice ${i} comes in on beat one`); many.add(n.note); if (i) assert.ok(chordAt(0).slice(1).some(c => (c - n.note) % 12 === 0)); } assert.ok(many.size >= 6, `${many.size} notes`);
  assert.equal(sing(0, 0, 'grunt', { mood: 'dawn' }), null, 'nobody sings once the morning comes');
});

// ---------- the game playing them ----------
const quiet = [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }];
function rig(o = {}) {
  const a = new Audio({ Context: StubContext }); for (const n of a.todo.splice(0)) a.clips[n] = clips[n].slice(); a.unlock(); a.setMusic('night');
  const s = new Sim({ items: {}, waves: quiet, ...o }), ctx = a.ctx, log = [], real = a.voice.bind(a); a.voice = (name, q) => { const l = real(name, q); if (l) log.push({ name, at: l.start, note: q?.note, bus: q?.bus || a.dry, gain: l.g.gain.value, l }); return l; };
  let acc = 0;
  // One picture, `dt` seconds long, with as many simulation steps as fit in it. Exactly what main.js does.
  const frame = (dt = 1 / 60, input = {}) => { ctx.currentTime += dt; acc += dt; while (acc >= STEP - 1e-9 && !s.outcome) { s.step(typeof input === 'function' ? input(s) : input); acc -= STEP; } for (const e of s.drain()) { log.push({ event: e.type, at: ctx.currentTime, e }); a.hear(e, s.bella); } a.tick({ p: (s.tick - s.tick0 + acc / STEP) / EIGHTH_STEPS, rate: 1, sim: s, ear: s.bella }); };
  return { a, s, ctx, log, frame, run: (secs, input) => { for (let i = 0; i < secs * 60; i++) frame(1 / 60, input); } };
}
const cat = (s, x, z) => { const c = s.spawn('grunt', 'main'); Object.assign(c, { x, z, px: x, pz: z }); s.route(c); return c; };

test('the band plays on the simulation\'s own beat, even when the pictures come unevenly', () => {
  const { a, s, ctx, log, frame } = rig(); const from = ctx.currentTime; let i = 0; while (ctx.currentTime < 12) frame([1 / 60, 1 / 30, 1 / 60, 1 / 120, 1 / 25][i++ % 5]);
  const beats = log.filter(l => l.name === 'kick' && l.bus === a.band); assert.ok(beats.length >= 11 && beats.length <= 13, `${beats.length} kicks`);
  for (const b of beats) { const off = (b.at - from) / 1 - Math.round(b.at - from); assert.ok(Math.abs(off) < 0.025, `a kick ${(off * 1000).toFixed(0)} ms off the beat`); } assert.equal(a.rate, 1); assert.ok(s.tick > 700);
});

test('the beat runs at half speed on the town map, and stops when the game is paused', () => {
  const { a, ctx, log } = rig(); const at = rate => { log.length = 0; const t0 = ctx.currentTime; for (let p = 0; p < 16; p += rate / 15) { ctx.currentTime += 1 / 60; a.tick({ p, rate }); } return log.filter(l => l.name === 'kick').map(l => l.at - t0); };
  a.k = -1e9; const slow = at(0.5); assert.ok(Math.abs(slow[1] - slow[0] - 2) < 0.03, `${slow[1] - slow[0]}`); log.length = 0; for (let i = 0; i < 120; i++) { ctx.currentTime += 1 / 60; a.tick({ p: 20, rate: 0 }); } assert.equal(log.length, 0);
});

test('one voice for each cat up to twelve, each from where it stands, and every catch takes one away', () => {
  const { a, s, run } = rig({ items: { street: { type: 'net', age: 0, hp: 0 } } }); s.bella.x = 0; s.bella.z = 16; for (let i = 0; i < 15; i++) cat(s, i % 2 ? -5 : 5, -9).stun = 0; s.isVisible = () => false; run(0.3);
  assert.equal(a.seats.size, CHOIR); assert.equal(new Set([...a.seats.values()].map(v => v.slot)).size, CHOIR, 'every one has its own part');
  const left = s.cats.find(c => c.x < -2 && a.seats.has(c.id)), right = s.cats.find(c => c.x > 2 && a.seats.has(c.id)); assert.ok(a.seats.get(left.id).p.pan.goal < -0.2 && a.seats.get(right.id).p.pan.goal > 0.2);
  s.cats.length = 0; const three = [0, 1, 2].map(i => cat(s, i - 1, 9)); three.forEach(c => { c.stun = 0; }); run(0.02); s.cats.length = 0; three.forEach(c => { c.state = 'walk'; c.x = 0; c.z = 9; s.cats.push(c); }); run(0.1); const before = a.seats.size; s.fireNet(s.items[0], 3); run(0.2); assert.ok(before > 0); assert.equal(a.seats.size, 0, 'caught cats stop singing');
});

test('a dizzy cat drops out of the song until it gets up', () => {
  const { a, s, run } = rig(), c = cat(s, 0, -10); s.bella.z = 18; run(0.2); assert.ok(a.seats.get(c.id).on); c.stun = 2; run(0.2); assert.ok(!a.seats.get(c.id).on); assert.equal(a.seats.get(c.id).g.gain.goal, 0); run(2.2); assert.ok(a.seats.get(c.id).on);
});

test('never more than 24 sounds at once, and the important ones win', () => {
  const { a, ctx } = rig(); for (let i = 0; i < 60; i++) a.voice('bird', { pri: 1 }); assert.equal(a.live.length, MOST); assert.equal(a.voice('hat', { pri: 0 }), null, 'a small sound gives way');
  assert.ok(a.voice('crown', { pri: 5 })); assert.equal(a.live.length, MOST); ctx.currentTime += 0.05; assert.ok(ctx.sounding().length <= MOST + 1);
});

test('the Great Move is the only silence: the band and choir stop dead, the court is heard, and they return on the first trap as beat one', () => {
  const { a, s, log, run } = rig({ court: 'main', items: { cellarA: { type: 'net', age: 0, hp: 0 }, cellarB: { type: 'net', age: 0, hp: 0 } } });
  s.bella.x = s.indy.x = -12.8; s.poms.length = 0; run(2.2); for (let i = 0; i < 7; i++) cat(s, Math.sin(i) * 3, Math.cos(i) * 3).stun = 1; run(0.1); assert.equal(a.music.gain.goal, 1); assert.ok(!a.hushed);
  s.nowBella(); run(0.05); assert.ok(a.hushed); assert.equal(a.music.gain.goal, 0); assert.ok(a.door.path().includes(a.music) && a.tune.path().includes(a.music) && !a.dry.path().includes(a.music), 'music and effects are apart');
  log.length = 0; run(3.35); const music = log.filter(l => l.name && l.bus !== a.dry); assert.equal(music.length, 0, 'not a note'); for (const n of ['rumble', 'clunk', 'knock']) assert.ok(log.some(l => l.name === n), n);
  log.length = 0; run(0.4); assert.ok(!a.hushed); assert.equal(a.music.gain.goal, 1); const snap = log.find(l => l.event === 'snap'), one = log.find(l => l.name === 'kick' && l.bus === a.band); assert.ok(snap && one && Math.abs(one.at - snap.at) < 0.03, 'the band is back with the first net'); assert.ok(log.some(l => l.name === 'violin'));
});

test('drums and choir are muffled in the alley and the cellar, and open up again in the square', () => {
  const { a, s, run } = rig(); const at = (x, z) => { s.bella.x = x; s.bella.z = z; run(0.05); return a.door.frequency.goal; };
  assert.equal(at(0, 9.5), OPEN); assert.equal(at(-12.8, 2), MUFFLED); assert.equal(at(-6, 16), OPEN); assert.equal(at(12, 0), MUFFLED); assert.equal(at(0, 0), OPEN);
  for (const b of [a.band, a.choir]) assert.ok(b.path().includes(a.door)); for (const b of [a.tune, a.dry]) assert.ok(!b.path().includes(a.door)); assert.equal(a.door.type, 'lowpass');
});

test("Bella's three hits play the first three notes of her tune, and a catch finishes it", () => {
  const { a, s, log, run } = rig({ items: { street: { type: 'net', age: 0, hp: 0 } } }); s.poms.length = 0; s.indy.x = 12; s.bella.x = -6; s.bella.z = 16; run(0.1); log.length = 0; const crown = () => log.filter(l => l.name === 'crown' && l.bus === a.dry).sort((x, y) => x.at - y.at).map(l => l.note);
  for (let i = 0; i < 60; i++) { if (!s.cats.length) cat(s, -6, 15); s.cats.forEach(c => { c.x = s.bella.x; c.z = s.bella.z - 1.1; c.hp = 50; c.air = c.stop = 0; c.state = 'walk'; }); run(1 / 60, { hold: crown().length < 3 }); if (crown().length >= 3) break; }
  assert.deepEqual(crown(), MOTIF.slice(0, 3)); log.length = 0; s.cats.length = 0; cat(s, 0, 9).stun = 3; s.fireNet(s.items[0], 3); run(0.7); assert.deepEqual(crown(), MOTIF.slice(3)); const at = log.filter(l => l.name === 'crown'); assert.ok(Math.abs(at[1].at - at[0].at - 0.25) < 0.01, 'an eighth note apart');
});

test('each cheese has its own instrument', () => {
  const heard = (name, e = {}) => { const { a, log, run } = rig(); run(0.1); log.length = 0; a.play(name, { near: 1, pan: 0, ...e }); return new Set(log.filter(l => l.name).map(l => l.name)); };
  assert.ok(heard('chew', { left: 0.5, id: 1 }).has('marimba')); assert.ok(heard('wallbreak').has('marimba')); assert.ok(heard('fall').has('bass')); assert.ok(heard('shot').has('brass')); assert.ok(heard('slash').has('harpsi'));
  const net = heard('net', { n: 3 }); for (const n of ['snare', 'violin', 'twang']) assert.ok(net.has(n), n);
  // A cheddar wall sings lower as it wears away, and each net of a chain is higher than the last.
  const note = (name, e, v) => { const { a, log, run } = rig(); run(0.1); log.length = 0; a.play(name, { near: 1, pan: 0, ...e }); return log.find(l => l.name === v).note; };
  assert.ok(note('chew', { left: 0.95, id: 0 }, 'marimba') > note('chew', { left: 0.1, id: 0 }, 'marimba')); assert.ok(note('net', { nth: 0 }, 'violin') < note('net', { nth: 1 }, 'violin') && note('net', { nth: 1 }, 'violin') < note('net', { nth: 2 }, 'violin'));
});

test('muting stops everything at once, and nothing plays until it is switched back on', () => {
  const { a, log, run } = rig(); run(1); a.mute(true); assert.equal(a.live.length, 0); assert.equal(a.out.gain.value, 0); log.length = 0; run(1); assert.equal(log.filter(l => l.name).length, 0); a.mute(false); run(1); assert.ok(log.some(l => l.name === 'kick')); assert.ok(log.filter(l => l.name === 'kick').length <= 3, 'no pile-up of missed notes');
});

test('two whole nights, both ways of playing, without one bad number or a sound that is never cleaned up', () => {
  for (const [bot, night] of [['kid', 0], ['good', 1]]) {
    let g = P.newGame(); g.night = night; P.sketch(g); P.buildChalk(g); const { a, s, ctx, log, frame } = rig({ items: g.items, court: g.court, wheels: g.wheels, waves: P.waves(g, P.daisyReply(g)), dawn: P.dawnOf(g), seed: 1207 }); let most = 0;
    while (!s.outcome) { frame(1 / 30, x => BOTS[bot](x)); most = Math.max(most, a.live.length); } assert.equal(s.outcome, 'won'); assert.ok(most <= MOST); assert.equal(a.mood, 'dawn'); assert.equal([...a.seats.values()].filter(v => v.on).length, 0, 'nobody sings after sunrise'); a.setMusic('evening'); assert.equal(a.seats.size, 0, 'the choir has gone home');
    for (const n of ctx.started) { assert.ok(Number.isFinite(n.at) && Number.isFinite(n.playbackRate.value)); } for (const l of log) if (l.name) assert.ok(Number.isFinite(l.gain) && l.gain >= 0 && l.gain < 1.5, `${l.name} at ${l.gain}`);
    assert.ok(log.some(l => l.name === 'bird' && l.at > ctx.currentTime - 20), 'birds before sunrise');
  }
});
