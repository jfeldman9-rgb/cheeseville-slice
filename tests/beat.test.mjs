// One clock: the traps, the cannon, the held combo, hit-stop and the turning court. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, STEP, STOP } from '../src/sim.js';
import * as P from '../src/plan.js';
import { BEAT_STEPS, EIGHTH_STEPS } from '../src/config.js';
import { play } from './bots.mjs';

const quiet = [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }];
const alone = s => { s.bella.x = -12.8; s.bella.z = 4; s.indy.x = -12.8; s.indy.z = 5; s.poms.forEach(p => { p.x = -12.8; p.z = 6; }); return s; };
const sim = (o = {}) => new Sim({ items: {}, waves: quiet, ...o });
const put = (s, x, z, type = 'grunt') => { const c = s.spawn(type, 'main'); Object.assign(c, { x, z, px: x, pz: z }); s.route(c); return c; };
const beatOf = s => (s.tick - s.tick0) / BEAT_STEPS;

test('120 beats a minute: a beat is 30 steps, an eighth note is 15', () => { assert.equal(BEAT_STEPS * STEP, 0.5); assert.equal(EIGHTH_STEPS * 2, BEAT_STEPS); });

test('every trap, cannon shot, bite, lantern and piece of clockwork goes off on an eighth note, all night long', () => {
  const BEAT = new Set(['net', 'shot', 'fall', 'pop', 'chew', 'snuff', 'knock', 'turn', 'clunk', 'turned', 'snap', 'sit']), heard = {};
  let g = P.newGame();
  for (const night of [0, 1]) {
    const r = play(g, 'good', { seed: 1207 + night, watch: s => { for (const e of s.events) if (BEAT.has(e.type) && !(e.type === 'knock' && e.n === 0)) {      // the first knock is what starts the count
        heard[e.type] = (heard[e.type] || 0) + 1; assert.equal((s.tick - s.tick0) % EIGHTH_STEPS, 0, `${e.type} at ${s.time.toFixed(2)} s`); } s.events.length = 0; } });
    g = P.dawn(r.plan, r.result).next;
  }
  for (const t of ['net', 'shot', 'fall', 'pop', 'chew', 'snuff', 'clunk']) assert.ok(heard[t] > 2, `${t}: ${heard[t]}`);
});

test('the Great Move: two knocks, three clunks, a breath, then one trap on each eighth note from the downbeat', () => {
  const net = { type: 'net', age: 0, hp: 0 }, s = alone(sim({ court: 'main', items: { cellarA: { ...net }, cellarB: { ...net }, throat: { ...net } } }));
  for (let i = 0; i < 11; i++) s.step({});             // called in the middle of a beat, the count starts again from the call
  for (let i = 0; i < 9; i++) put(s, Math.sin(i * 2.2) * 3, Math.cos(i * 2.2) * 3).stun = 1; put(s, 0.3, -8.6).stun = 9;
  s.drain(); assert.ok(s.nowBella()); const log = [], from = s.tick; const take = () => { for (const e of s.drain()) if (['now', 'knock', 'turn', 'clunk', 'turned', 'snap', 'net'].includes(e.type)) log.push([e.type, (s.tick - from) / BEAT_STEPS, e.nth]); }; take();
  for (let i = 0; i < 6 / STEP; i++) { s.step({}); take(); }
  const at = k => log.filter(l => l[0] === k).map(l => l[1]);
  assert.deepEqual(at('knock'), [0, 1]); assert.deepEqual(at('turn'), [2]); assert.deepEqual(at('clunk'), [3, 4, 5]); assert.deepEqual(at('turned'), [5]); assert.deepEqual(at('snap'), [7]);
  const nets = log.filter(l => l[0] === 'net').slice(0, 3); assert.deepEqual(nets.map(l => l[1]), [7, 7.5, 8]); assert.deepEqual(nets.map(l => l[2]), [0, 1, 2], 'each one can sound a note higher');
  assert.equal(s.court.pos, 'cellar'); assert.ok(Math.abs(s.court.angle - Math.PI / 2) < 1e-9);
});

test('each clunk turns the court by a third and locks', () => {
  const s = alone(sim()); s.nowBella(); const at = []; for (let i = 0; i < 5.2 * BEAT_STEPS; i++) { s.step({}); if (s.drain().some(e => e.type === 'clunk')) at.push(s.court.angle * 180 / Math.PI); }
  assert.deepEqual(at.map(Math.round), [30, 60, 90]);
});

test('held down, the Crown Combo lands on the beat: one, two, three, rest', () => {
  const s = sim(); s.poms.length = 0; const hits = []; for (let i = 0; i < 4 / STEP; i++) { s.step({ hold: true }); for (const e of s.drain()) if (e.type === 'strike') hits.push([(s.tick - s.tick0) / EIGHTH_STEPS, e.combo]); }
  assert.ok(hits.length >= 9); for (const [e] of hits) assert.ok(Number.isInteger(e), `a blow at eighth ${e}`);
  assert.deepEqual(hits.slice(0, 7).map(h => h[1]), [1, 2, 3, 1, 2, 3, 1]); const gaps = hits.slice(1, 7).map((h, i) => h[0] - hits[i][0]); assert.deepEqual(gaps, [1, 1, 2, 1, 1, 2], 'a rest after the third');
});

test('hitting things does not knock a held combo off the beat', () => {
  const s = sim(); s.poms.length = 0; s.indy.x = 12; const hits = [];
  for (let i = 0; i < 3 / STEP; i++) { if (i % 30 === 0) { s.cats.length = 0; for (let k = 0; k < 3; k++) put(s, s.bella.x - 0.7 + k * 0.7, s.bella.z - 1.2).stun = 9; } s.step({ hold: true }); for (const e of s.drain()) if (e.type === 'strike') hits.push([(s.tick - s.tick0) / EIGHTH_STEPS, e.n]); }
  assert.ok(hits.filter(h => h[1]).length > 5); for (const [e] of hits) assert.ok(Number.isInteger(e));
});

test('a tap still swings at once, wherever the beat is', () => {
  for (const wait of [1, 4, 9, 13]) { const s = sim(); for (let i = 0; i < wait; i++) s.step({}); s.drain(); s.step({ attack: true }); assert.ok(s.drain().some(e => e.type === 'swing')); }
});

test('hit-stop freezes Bella and the cats she hit, and nobody else', () => {
  assert.deepEqual(STOP, { light: 0.035, third: 0.09, chonk: 0.14 });
  const s = sim(); s.poms.length = 0; const b = s.bella, hit = put(s, b.x, b.z - 1.1), far = put(s, 0, -10), far2 = put(s, -12.8, 0);
  b.face = Math.PI; b.combo = 2; b.comboT = 0.7; s.step({ attack: true }); while (!s.events.some(e => e.type === 'strike')) s.step({});
  assert.equal(b.combo, 3); assert.ok(Math.abs(b.stop - STOP.third) < 1e-6); assert.ok(hit.stop > 0); assert.equal(far.stop, 0);
  const was = { hx: hit.x, hz: hit.z, air: hit.air, bx: b.x, bz: b.z, fz: far.z, fz2: far2.z, ix: s.indy.x }; for (let i = 0; i < 4; i++) s.step({});
  assert.deepEqual([hit.x, hit.z, hit.air, b.x, b.z], [was.hx, was.hz, was.air, was.bx, was.bz]); assert.ok(far.z > was.fz && far2.z > was.fz2, 'the rest of the street carries on');
  for (let i = 0; i < 30; i++) s.step({}); assert.ok(hit.z < was.hz - 0.5, 'then he flies');
});

test('Big Chonk stops the longest, and a roll stops him but never Bella', () => {
  const s = sim(), c = put(s, 0, 8.2, 'chonk'), b = s.bella; b.face = Math.PI; b.combo = 1; s.crown(); assert.equal(c.stop, STOP.chonk); assert.equal(b.stop, STOP.chonk);
  const r = sim(), d = put(r, 0, 7, 'chonk'); r.step({ roll: true, z: -1 }); for (let i = 0; i < 20 && !d.stop; i++) r.step({}); assert.ok(Math.abs(d.stop - STOP.chonk) < STEP + 1e-9); assert.equal(r.bella.stop, 0);
});

test('a net closes on the eighth note nearest its fuse', () => {
  for (const late of [0, 3, 8, 12]) {
    const s = alone(sim({ items: { street: { type: 'net', age: 0, hp: 0 } } })); for (let i = 0; i < late; i++) s.step({});
    const c = put(s, 0, 9); c.stun = 3; s.trapUnder(c); const armed = s.tick; let shut = null; for (let i = 0; i < 60 && shut === null; i++) { s.step({}); if (s.drain().some(e => e.type === 'net')) shut = s.tick; }
    assert.equal((shut - s.tick0) % EIGHTH_STEPS, 0); assert.ok(Math.abs((shut - armed) * STEP - 0.4) <= 0.126, `${((shut - armed) * STEP).toFixed(2)} s`);
  }
});

test('beats stay whole numbers however long the night runs', () => { const s = alone(sim()); for (let i = 0; i < 200 / STEP; i++) s.step({}); s.drain(); assert.ok(Math.abs(beatOf(s) - 400) < 1e-9); });
