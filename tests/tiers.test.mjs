// Checks for tiers.js and the stepped Quality. Not in tests/, because that folder is not Foundation A's to edit. Run: node --test tiers.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { TIERS, tierFor, ratioFor } from '/workspace/cv-gfx-found-a/src/tiers.js';
import { Quality } from '/workspace/cv-gfx-found-a/src/quality.js';
const NEEDS_NO_SHADER = new Set(['ratio', 'sprites', 'fog', 'figures', 'bloom', 'wet', 'half', 'mirror', 'gtao']);
const run = (q, ms, secs) => { let n = 0; for (let t = 0; t < secs * 1000; t += ms) if (q.frame(ms / 1000)) n++; return n; };
test('no step does anything that could need a new shader', () => { for (const t of Object.values(TIERS)) for (const s of t.steps) for (const k of Object.keys(s)) assert.ok(NEEDS_NO_SHADER.has(k), k); });
test('every step down asks for the same or less', () => { for (const t of Object.values(TIERS)) for (let i = 1; i < t.steps.length - 1; i++) for (const k of ['ratio', 'sprites', 'fog', 'bloom', 'wet']) assert.ok(t.steps[i][k] <= t.steps[i - 1][k], `${t.name} ${i} ${k}`); });
test('phone starts at 1.75x and never goes under 1.15x; the last step halves the frame rate', () => { const p = TIERS.phone; assert.equal(p.steps[p.start].ratio, 1.75); assert.ok(Math.min(...p.steps.map(s => s.ratio)) >= 1.15); assert.ok(p.steps.at(-1).half); assert.ok(!p.steps.slice(0, -1).some(s => s.half)); });
test('scene pixels: never sharper than the screen, never over the cap', () => { const d = TIERS.desktop; assert.equal(ratioFor(d, d.steps[0], 1280, 720, 1), 1); assert.ok(2560 * 1440 * ratioFor(d, d.steps[0], 2560, 1440, 2) ** 2 <= 3.7e6 + 1); assert.equal(ratioFor(TIERS.phone, TIERS.phone.steps[1], 402, 874, 3), 1.75); });
test('?tier= wins over the touch screen', () => { assert.equal(tierFor(new URLSearchParams('tier=desktop'), true).name, 'desktop'); assert.equal(tierFor(new URLSearchParams(''), true).name, 'phone'); assert.equal(tierFor(new URLSearchParams('tier=nonsense'), false).name, 'desktop'); });
test('a phone that keeps up earns 2x; one that struggles walks all the way down, then an even 30 brings it back', () => {
  const t = TIERS.phone, make = () => new Quality(2, { steps: t.steps, start: t.start }); let q = make(); assert.equal(q.now.ratio, 1.75); run(q, 16.7, 12); assert.equal(q.now.ratio, 2);
  q = make(); run(q, 24, 60); assert.equal(q.at, t.steps.length - 1); assert.ok(q.now.half); run(q, 33.3, 60); assert.ok(q.at < t.steps.length - 1);
});
test('?keep holds the best step, whatever happens', () => { const t = TIERS.phone, q = new Quality(2, { hold: true, steps: t.steps, start: t.start }); assert.equal(run(q, 60, 60), 0); assert.equal(q.now.ratio, 2); });
