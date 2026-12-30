// Lanterns, the colours of the night, and the cats that put the lights out. Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, RIM, LIGHTS, nightMix, contrast, linear, luminance, PEAK_FULL } from '../src/sky.js';
import { GlowMap, REACH, blocked } from '../src/glow.js';
import { LAMPS, HOUSES, LAMP_HOLD, NIGHTS, LAST_LIGHT } from '../src/config.js';
import { Sim, STEP } from '../src/sim.js';
import * as P from '../src/plan.js';
import { play } from './bots.mjs';

const quiet = [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }];
const between = (a, b) => contrast(linear(a), linear(b));

test('the night uses the exact colours of the lighting key', () => {
  assert.deepEqual([KEY.deep.sky, KEY.deep.shade, KEY.deep.ground, KEY.deep.wall, KEY.deep.cheese, KEY.deep.lamp], [0x0a157d, 0x301f3a, 0x875dad, 0xad78b1, 0xf8a220, 0xfdd358]);
  assert.deepEqual([KEY.midnight.sky, KEY.midnight.shade, KEY.midnight.ground, KEY.midnight.lamp], [0x01134e, 0x181532, 0x222b73, 0xfca634]);
  assert.deepEqual([KEY.dawn.sky, KEY.dawn.lamp, RIM.bella], [0xa698e0, 0xfff8bf, 0x6f7af4]);
});

test('in full moonlight every hour lands on its key colour for the ground, and shadows are far darker than that', () => {
  for (const name of ['deep', 'midnight', 'dawn']) {
    const l = LIGHTS[name], lit = linear(KEY.deep.ground).map((v, i) => v * (l.shade[i] + l.moon[i])), goal = linear(KEY[name].ground);
    lit.forEach((v, i) => assert.ok(Math.abs(v - goal[i]) < 0.02, `${name} channel ${i}: ${v.toFixed(3)} for ${goal[i].toFixed(3)}`));
  }
  // The fill used to reach about half of full brightness; a third or less of that is left at night.
  for (const name of ['deep', 'midnight']) { const l = LIGHTS[name], g = linear(KEY.deep.ground), at = v => luminance(v.map((x, i) => x * g[i])); assert.ok(at(l.shade) / at(l.shade.map((v, i) => v + l.moon[i])) < 0.28, name); }
});

test('at Midnight the lanterns, the cats and Bella all stand out from the street', () => {
  assert.ok(between(KEY.midnight.lamp, KEY.midnight.ground) > 6); assert.ok(between(0x9a86b4, KEY.midnight.ground) > 3.5, 'cat fur');
  assert.ok(between(RIM.bella, KEY.midnight.ground) > 3, "Bella's moonlit edge"); assert.ok(between(0xe8203f, KEY.midnight.ground) > 2.4, 'her cape');
});

test('Deep Night first, Midnight for the biggest waves, first light in the last 20 seconds', () => {
  for (const n of NIGHTS) {
    assert.deepEqual(nightMix(0, n.dawn), { deep: 1, midnight: 0, leak: 0 });
    const big = [...n.waves].sort((a, b) => b.n - a.n)[0]; if (big.t / n.dawn > 0.32) assert.ok(nightMix(big.t, n.dawn).midnight > 0.3, `${n.title}: ${big.n} cats at ${big.t} s`);
    assert.equal(nightMix(n.dawn * PEAK_FULL, n.dawn).midnight, 1); assert.equal(nightMix(n.dawn - LAST_LIGHT - 1, n.dawn).leak, 0);
    assert.ok(Math.abs(nightMix(n.dawn - LAST_LIGHT / 2, n.dawn).leak - 0.5) < 0.01); assert.equal(nightMix(n.dawn, n.dawn, 2.6).leak, 2);
  }
});

test('a lantern is an island: bright underneath, gone within its reach, and stopped by houses', () => {
  const map = new GlowMap([[0, 9.5]]), dark = map.at(0, 9.5); map.fill([1], []);
  assert.ok(map.at(0, 9.5) > 0.9); assert.ok(map.at(0, 9.5 + REACH + 0.6) < 0.05); assert.ok(map.at(2, 9.5) > map.at(3.2, 9.5));
  map.fill([0], []); assert.equal(map.at(0, 9.5), dark, 'snuffed is dark again');
  assert.ok(blocked(-6.55, 3, -11, 3), 'a house stands between Main Street and the alley'); assert.ok(!blocked(0, 7, 0, 12));
  map.fill([0], [{ x: 0, z: 0, r: 4, k: 1 }]); assert.ok(map.at(0, 0) > 0.8, 'a flash lights the street too');
});

test('every lantern stands in the open and has some dark next to it', () => {
  const map = new GlowMap(); map.fill(LAMPS.map(() => 1), []);
  for (const [x, z] of LAMPS) assert.ok(!HOUSES.some(([a, b, c, d]) => x > a + 0.2 && x < b - 0.2 && z > c + 0.2 && z < d - 0.2), `${x}, ${z}`);
  let lit = 0, all = 0; for (let x = -15; x < 12; x += 0.5) for (let z = -16; z < 20; z += 0.5) { all++; if (map.at(x, z) > 0.3) lit++; } assert.ok(lit / all > 0.12 && lit / all < 0.5, `${(100 * lit / all).toFixed(0)}% of the town is lit`);
});

const lampSim = () => { const s = new Sim({ items: {}, waves: quiet }); s.indy.x = -12; s.indy.z = 5; s.poms.forEach(p => { p.x = -12; p.z = 6; }); return s; };
const lamp = LAMPS.findIndex(([x, z]) => x === -3.6 && z === 11.9);

test('a cat that lingers by a lantern snuffs it, on the beat, and Bella running past lights it again', () => {
  const s = lampSim(), c = s.spawn('grunt', 'main'); s.bella.x = 9; s.bella.z = 16; Object.assign(c, { x: -2.6, z: 11, stun: 0 }); let out = null;
  for (let i = 0; i < 90 && out === null; i++) { c.x = -2.6; c.z = 11; s.step({}); for (const e of s.drain()) if (e.type === 'snuff' && e.i === lamp) out = s.tick - s.tick0; }
  assert.ok(out !== null && out % 15 === 0, `snuffed at step ${out}`); assert.ok(!s.lamps[lamp].lit); s.cats = [];
  s.bella.x = -2; s.bella.z = 12; for (let i = 0; i < 20; i++) s.step({}); assert.ok(!s.lamps[lamp].lit, 'standing next to it is not enough');
  for (let i = 0; i < 3; i++) s.step({ x: 1 }); assert.ok(s.lamps[lamp].lit); assert.ok(s.drain().some(e => e.type === 'relight' && e.i === lamp)); assert.equal(s.stats.relit, 1);
  const d = s.spawn('grunt', 'main'); s.bella.x = 9; s.bella.z = 16; for (let i = 0; i < (LAMP_HOLD - 0.5) / STEP; i++) { d.x = -2.6; d.z = 11; s.step({}); } assert.ok(s.lamps[lamp].lit, 'a fresh flame holds for a while');
});

test('lanterns change what you see and nothing else, and both sides use them every night', () => {
  let g = P.newGame(); for (const night of [0, 1]) { const r = play(g, 'good', { seed: 1207 + night }); assert.ok(r.result.relit > 3, `relit ${r.result.relit}`); assert.ok(r.result.lamps < r.result.lampCount); assert.equal(r.result.lampCount, LAMPS.length); g = P.dawn(r.plan, r.result).next; }
  const lit = play(P.newGame(), 'good', { seed: 1207 }).result, dark = play(P.newGame(), 'good', { seed: 1207, watch: s => { s.events.length = 0; s.lamps.forEach(l => { l.lit = true; l.hold = 9; }); } }).result;
  assert.equal(lit.netted, dark.netted); assert.equal(lit.wheels, dark.wheels); assert.equal(lit.time, dark.time);
});
