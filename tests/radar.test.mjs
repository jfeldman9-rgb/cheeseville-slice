// Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { RANGE, BEAT, plot, heading, heightOf, fade, blips, Beat, Radar } from '../src/radar.js';
import { nightView } from '../src/frame.js';
import { Sim } from '../src/sim.js';
import { Audio } from '../src/audio.js';

const { PI, hypot, sin, cos } = Math;
const near = (a, b, what = 'value', d = 1e-9) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} is not ${b}`);
const spot = (p, x, y, what) => { near(p.x, x, `${what}, across`); near(p.y, y, `${what}, down`); };
const sim = () => new Sim({ items: {}, waves: [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }] });
const put = (s, type, x, z, o = {}) => Object.assign(s.spawn(type, 'main'), { x, z }, o);
const only = (s, kind) => blips(s, 0).filter(b => b.kind === kind);

test('up on the radar is the way the camera looks', () => {
  spot(plot(0, -10, 0), 0, -0.4, 'looking north, a cat to the north'); spot(plot(10, 0, 0), 0.4, 0, 'looking north, a cat to the east');
  spot(plot(-10, 0, PI / 2), 0, -0.4, 'looking west, a cat to the west'); spot(plot(0, -10, PI / 2), 0.4, 0, 'looking west, a cat to the north');
  // The real night camera, in the street and turned for the cellar: dead ahead is straight up, and the right of the picture is on the right.
  for (const yaw of [0, -0.5, 1.2]) {
    const { pos, look } = nightView({ w: 390, h: 844, x: 9, z: 0, yaw }), view = { pos: { x: pos[0], z: pos[2] }, look: { x: look[0], z: look[2] } };
    near(heading(view), yaw, 'heading'); const fx = -sin(yaw), fz = -cos(yaw);
    spot(plot(fx * 5, fz * 5, heading(view)), 0, -0.2, `ahead at yaw ${yaw}`); spot(plot(-fz * 5, fx * 5, heading(view)), 0.2, 0, `right at yaw ${yaw}`);
  }
});

test('the rim is 25 m away: nearer is to scale, further is an arrow on the edge that points the right way', () => {
  assert.equal(RANGE, 25);
  const inside = plot(15, -20, 0); assert.ok(!inside.far, 'exactly 25 m still shows as a dot'); near(hypot(inside.x, inside.y), 1); spot(plot(6, 8, 0), 0.24, 0.32, '10 m away');
  for (const yaw of [0, -0.5, 2]) for (const [dx, dz] of [[0, -30], [40, 0], [-20, 20], [19, 18]]) {
    const p = plot(dx, dz, yaw), q = plot(dx * 3, dz * 3, yaw); assert.ok(p.far); near(hypot(p.x, p.y), 1, 'on the rim');
    spot({ x: cos(p.a), y: sin(p.a) }, p.x, p.y, 'the arrow points outward'); spot(q, p.x, p.y, 'three times as far, same place');
  }
  near(plot(0, -30, 0).a, -PI / 2, 'north is up'); near(plot(30, 0, 0).a, 0, 'east is right'); near(plot(-30, 0, PI / 2).a, -PI / 2, 'west is up when looking west');
});

test('dots dim with the difference in height, up or down, and never vanish', () => {
  assert.equal(fade(0), 1); assert.equal(fade(0.4), 1); assert.ok(fade(1) < 1 && fade(2) < fade(1)); assert.equal(fade(-2), fade(2)); near(fade(50), 0.3);
  const s = sim(), cat = o => fade(heightOf(put(s, 'grunt', 0, 0, o)));
  assert.equal(cat({}), 1); assert.ok(cat({ air: 0.4, airT: 0.8 }) < 0.7, 'top of a launch'); assert.ok(cat({ state: 'hole', t: 1 }) < 0.4, 'down a Swiss floor');
  s.cats = []; put(s, 'grunt', 1, 9, { y: 5 }); near(only(s, 'cat')[0].alpha, 0.3, 'on a roof'); s.bella.y = 5; assert.equal(only(s, 'cat')[0].alpha, 1, 'level with Bella on the same roof');
});

test('cats, wheels, the squad and Daisy all show, and beaten or netted cats do not', () => {
  const s = sim(), count = kind => only(s, kind).length;
  assert.deepEqual(blips(s, 0).slice(0, 2).map(b => b.kind), ['daisy', 'great']); assert.deepEqual(['squad', 'cat', 'wheel'].map(count), [5, 0, 0]);
  put(s, 'grunt', 3, 9.5); put(s, 'chonk', 0, 0); put(s, 'grunt', 0, 5, { state: 'netted' }); put(s, 'grunt', 0, 6, { state: 'scram' });
  assert.deepEqual(only(s, 'cat').map(b => b.big), [false, true]);
  put(s, 'zoomie', -5, 9.5, { state: 'flee', carry: true }); s.dropped.push({ x: 0, z: 4.5, t: 0 });
  const [carried, dropped] = only(s, 'wheel'); spot(carried, -0.2, 0, 'the wheel is with the thief'); spot(only(s, 'cat')[2], -0.2, 0, 'the thief'); spot(dropped, 0, -0.2, 'the dropped wheel');
});

test('Daisy waits outside the north gate until the sim has her', () => {
  const s = sim(); let [d] = only(s, 'daisy'); assert.ok(d.far); near(d.a, -PI / 2, 'due north');
  s.bella.z = 0; [d] = only(s, 'daisy'); assert.ok(!d.far, 'in range from the court'); spot(d, 0, -21 / RANGE, 'just outside the gate');
  s.daisy = { x: 5, z: 0 }; [d] = only(s, 'daisy'); spot(d, 0.2, 0, 'where the sim says');
});

test('the pulse starts on the drum while the music can be heard, and keeps 120 BPM on the game clock when it cannot', () => {
  const a = new Audio(), beat = new Beat(), drums = [], pulses = []; let last = 0;
  a.ctx = { state: 'running', currentTime: 0 }; a.voice = (name, o) => { if ((name === 'kick' || name === 'snare')) drums.push(o.when); }; a.setMusic('night');
  for (let i = 0; i < 1800; i++) { a.ctx.currentTime += 1 / 60; a.tick({ p: i / 15 }); const t = beat.since(a, 0.4); if (t < last) pulses.push(a.ctx.currentTime - t); last = t; }       // the music speeds up as the streets fill
  assert.ok(pulses.length > 35, `${pulses.length} pulses in 30 s`); pulses.forEach((t, i) => assert.ok(drums.some(d => Math.abs(d - t) < 1e-6), `pulse ${i} at ${t} is on a drum beat`));
  assert.equal(BEAT, 0.5); a.ctx.currentTime += 9; near(beat.since(a, 10.1), 0.1, 'the drum has stopped', 1e-6);
  a.muted = true; for (const time of [10.1, 10.6, 11.1]) near(beat.since(a, time), 0.1, 'sound off', 1e-6);
  near(beat.since(new Audio(), 3.25), 0.25, 'before the first tap'); near(beat.since(null, 3.25), 0.25, 'no audio given');
});

test('the radar draws on every browser: its glass and brass are painted once, and older Safari gets by without a conic gradient', () => {
  const pages = []; let calm = false;
  // Just enough of a page to draw on. Every canvas counts what is done to it, and a context that lacks conic gradients is what Safari had before 16.1.
  const paper = conic => { const did = {}, g = new Proxy({}, { get: (o, k) => k === 'createConicGradient' && !conic ? undefined : /Gradient$/.test(String(k)) ? (...a) => { did[k] = (did[k] || 0) + 1; assert.ok(a.every(Number.isFinite), k); return { addColorStop: at => assert.ok(at >= 0 && at <= 1) }; } : k in o ? o[k] : (...a) => { did[k] = (did[k] || 0) + 1; assert.ok(a.every(v => typeof v !== 'number' || Number.isFinite(v)), `${String(k)} was given ${a}`); }, set: (o, k, v) => { o[k] = v; return true; } }); const c = { width: 280, height: 280, did, getContext: () => g }; pages.push(c); return c; };
  const had = [globalThis.document, globalThis.matchMedia, globalThis.Path2D];
  try {
    for (const conic of [true, false]) {
      pages.length = 0; globalThis.document = { createElement: () => paper(conic) }; globalThis.matchMedia = () => ({ get matches() { return calm; } }); globalThis.Path2D = class {}; calm = false;
      const screen = paper(conic), radar = new Radar(screen), s = sim(), view = { pos: { x: 0, z: 20 }, look: { x: 0, z: 0 } }, [, glass, beam] = pages; put(s, 'chonk', 3, 9.5); put(s, 'grunt', -5, 0, { carry: true });
      assert.equal(glass.did.createConicGradient || 0, conic ? 1 : 0); const once = JSON.stringify([glass.did, beam.did]);
      for (let i = 0; i < 90; i++) { s.time = i / 60; radar.draw(s, view, null); }
      assert.equal(screen.did.clearRect, 90); assert.equal(screen.did.drawImage, 180, 'the glass and the beam, every frame'); assert.equal(JSON.stringify([glass.did, beam.did]), once, 'neither is painted again'); assert.equal(radar.beats, 2, 'a second and a half is two beats and a bit');
      calm = true; radar.draw(s, view, null); assert.equal(radar.pulse, null); assert.equal(screen.did.drawImage, 181, 'no beam for anyone who asked for less movement');
    }
  } finally { [globalThis.document, globalThis.matchMedia, globalThis.Path2D] = had; }
});
