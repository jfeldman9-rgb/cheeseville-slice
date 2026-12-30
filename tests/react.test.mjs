// Everything that happens must be seen, heard and felt by the camera. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REACT } from '../src/react.js';
import { SOUNDS } from '../src/audio.js';
import { VOICES } from '../src/voices.js';
import { Sim } from '../src/sim.js';
import * as P from '../src/plan.js';
import { BOTS } from './bots.mjs';

// Every event name the simulation can send, read straight from its source.
const source = readFileSync(new URL('../src/sim.js', import.meta.url), 'utf8');
const EVENTS = [...new Set([...source.matchAll(/\.emit\(([^,{)]+)/g)].flatMap(m => [...m[1].matchAll(/'(\w+)'/g)].map(q => q[1])))];

// Recorders that stand in for the picture, the speakers and the camera.
const bad = (where, args) => { for (const a of args.flat()) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${where} got ${a}`); else if (a && typeof a === 'object') bad(where, Object.values(a)); };
const spy = () => { const calls = []; return { calls, it: new Proxy({}, { get: (_, k) => (...a) => { bad(k, a); calls.push([k, a]); return 1; } }) }; };
function respond(e) {
  const r = REACT[e.type], fx = spy(), cam = spy(), heard = []; r.fx(fx.it, e); r.cam(cam.it, e);
  SOUNDS[r.sound]({ voice: (n, o) => { assert.ok(VOICES[n], `no voice called ${n}`); bad(n, [o || {}]); heard.push(n); }, note: () => 60, root: () => 38, bright() {}, finish: () => heard.push('crown') }, { pan: 0, near: 1, ...e });
  return { seen: fx.calls, felt: cam.calls, heard };
}
const plain = { x: 1, z: 2, dx: 0, dz: 1, n: 2, id: 3, cat: 'grunt', by: 'bella', dmg: 1, r: 1.5, t: 0.6, combo: 3, third: true, big: false, face: 0, left: 0.5, side: false, ids: [3], vx: 1, vz: 1, shout: true, nth: 0, mode: 'hold', i: 0, soft: false };

test('every event the simulation can send has something to see, something to hear and a move for the camera', () => {
  assert.ok(EVENTS.length >= 54, `${EVENTS.length} events`);
  for (const type of EVENTS) { assert.ok(REACT[type], `nothing answers "${type}"`); assert.ok(SOUNDS[REACT[type].sound], `"${type}" is silent`); const r = respond({ type, ...plain }); assert.ok(r.seen.length, `${type}: nothing to see`); assert.ok(r.heard.length, `${type}: nothing to hear`); assert.ok(r.felt.length, `${type}: the camera does not move`); }
  assert.deepEqual(Object.keys(REACT).filter(k => !EVENTS.includes(k)), [], 'no answers to things that never happen');
});

test('two real nights: every event is answered with sound numbers, and nearly every kind turns up', () => {
  const seen = new Set();
  let g = P.newGame();
  for (const [night, bot] of [[0, 'good'], [1, 'good'], [0, 'kid'], [1, 'idle']]) {
    const plan = P.copy(g); plan.night = night; plan.chalk = {}; P.sketch(plan); if (bot !== 'idle') P.buildChalk(plan);
    const s = new Sim({ items: plan.items, court: plan.court, wheels: plan.wheels, waves: P.waves(plan, P.daisyReply(plan)), memory: { trap: 'net' }, seed: 1207, dawn: P.dawnOf(plan) });
    while (!s.outcome) { s.step(BOTS[bot](s)); for (const e of s.drain()) { seen.add(e.type); respond(e); } } g = P.newGame();
  }
  const never = EVENTS.filter(e => !seen.has(e)); assert.ok(never.length <= 10, `never happened: ${never.join(', ')}`);
});

test('a blow shoves the camera the way it went: a little for a light hit, up to half a metre for Big Chonk', () => {
  const kick = e => { let best = 0; respond({ type: 'strike', ...plain, ...e }).felt.forEach(([k, a]) => { if (k === 'kick') { assert.ok(a[1] > 0 && Math.abs(a[0]) < 1e-9, 'along the blow'); best = a[2]; } }); return best; };
  const light = kick({ third: false, combo: 1 }), third = kick({}), chonk = kick({ big: true }); assert.ok(light >= 0.15 && light < third && third < chonk && chonk <= 0.5, `${light} ${third} ${chonk}`);
});

test('cats land in a splat, a net leaves mozzarella, and the lens only catches cheese on the big moments', () => {
  const did = (e, k) => respond({ ...plain, ...e }).seen.filter(c => c[0] === k); assert.equal(did({ type: 'land' }, 'splat').length, 1); assert.equal(did({ type: 'land', soft: true }, 'splat').length, 0);
  assert.ok(did({ type: 'net' }, 'splat').every(c => c[1][3].mozz)); assert.equal(did({ type: 'net' }, 'net').length, 1);
  assert.equal(did({ type: 'net', n: 2 }, 'lens').length, 0); assert.equal(did({ type: 'net', n: 5 }, 'lens').length, 1); assert.equal(did({ type: 'strike', third: false, n: 1 }, 'lens').length, 0); assert.equal(did({ type: 'hit' }, 'lens').length, 0);
});
