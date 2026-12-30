// Bella's named moves: what each one reports, the names on the buttons, and the Night One lesson.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim, STEP } from '../src/sim.js';
import { MOVES, LESSONS, KEY_HINT, LESSON_FROM, LESSON_WAIT, LESSON_CHEER, Lesson, usedBy, landedBy } from '../src/moves.js';

const file = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
// Bella alone on the open court, facing the gate, with cats standing still wherever the test puts them.
function court(...cats) {
  const s = new Sim({ items: {}, waves: [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }] });
  s.isVisible = () => false; s.stepIndy = s.stepSquad = () => {}; Object.assign(s.bella, { x: 0, z: 1.5, face: Math.PI });
  for (const [x, z] of cats) Object.assign(s.spawn('grunt', 'main'), { x, z, hp: 99, stun: 99 });
  s.drain(); return s;
}
// Step for a while and return everything that happened. `press(i)` gives the buttons held on step i.
function watch(s, secs, press = () => ({})) {
  const out = []; for (let i = 0; i < secs / STEP; i++) { s.step(press(i)); out.push(...s.drain()); } return out;
}
const of = (events, type) => events.filter(e => e.type === type);
const once = act => i => i === 0 ? { [act]: true } : {};

test('the combo is paw swipe, paw swipe, crown headbutt, and then it starts again', () => {
  const seen = watch(court([-0.6, 0], [0.6, 0]), 1.3, () => ({ attack: true }));
  assert.deepEqual(of(seen, 'swing').slice(0, 4).map(e => e.combo), [1, 2, 3, 1]);
  assert.deepEqual(of(seen, 'strike').slice(0, 3).map(landedBy), ['swipe', 'swipe', 'butt']);
  for (const e of [...of(seen, 'swing'), ...of(seen, 'strike')]) assert.ok(Number.isFinite(e.face), 'the slash and the flash need a direction');
});

test('a pause between hits starts the combo again with a paw swipe', () => {
  const s = court(), seen = [...watch(s, 1.2, once('attack')), ...watch(s, 0.3, once('attack'))];
  assert.deepEqual(of(seen, 'swing').map(e => e.combo), [1, 1]);
});

test('a move that meets no cat is used but has not landed', () => {
  for (const [act, move] of [['attack', 'swipe'], ['bark', 'bark'], ['roll', 'roll']]) {
    const seen = watch(court(), 0.8, once(act));
    assert.deepEqual(seen.map(usedBy).filter(Boolean), [move], act);
    assert.deepEqual(seen.map(landedBy).filter(Boolean), [], act);
  }
});

test('bark lands on the cats inside its cone and leaves the ones behind her alone', () => {
  const s = court([0, -1], [1, -2], [0, 6]), [bark] = of(watch(s, 0.1, once('bark')), 'bark');
  assert.equal(bark.n, 2); assert.equal(landedBy(bark), 'bark'); assert.equal(s.cats[2].kz, 0);
});

test('a roll bowls each cat over once', () => {
  const seen = watch(court([0, -0.5], [0.3, -2.5], [6, 1.5]), 0.7, i => ({ z: -1, roll: i === 0 })), hits = of(seen, 'bowl');
  assert.equal(hits.length, 2); assert.ok(hits.every(e => landedBy(e) === 'roll'));
});

test('the lesson shows Paw Swipe, Bark and Roll in turn, moving on when each is used', () => {
  const l = new Lesson(); l.begin(0); l.tick(LESSON_FROM - 0.1); assert.equal(l.on, false, 'it lets the player find her feet first');
  let t = LESSON_FROM; l.tick(t);
  for (const move of ['swipe', 'bark', 'roll']) {
    assert.equal(l.move, move); assert.equal(l.learned, false);
    for (const other of LESSONS) if (other !== move) l.used(other, t);
    assert.equal(l.learned, false, 'only the move being taught counts');
    l.used(move, t += 0.5); assert.ok(l.learned); l.tick(t += LESSON_CHEER);
  }
  assert.equal(l.on, false); assert.ok(l.over);
});

test('the lesson moves on by itself when nothing is pressed', () => {
  const l = new Lesson(), seen = []; l.begin(0);
  for (let t = 0; t < 60; t += STEP) { l.tick(t); if (l.move && seen.at(-1) !== l.move) seen.push(l.move); if (t > LESSON_FROM + LESSON_WAIT * 3 + 1) assert.equal(l.on, false); }
  assert.deepEqual(seen, LESSONS); assert.ok(l.over);
});

test('the lesson can be skipped, does not come back on a retry, and belongs to Night One', () => {
  const l = new Lesson(); l.begin(0); l.tick(LESSON_FROM); assert.ok(l.on);
  l.skip(); assert.equal(l.on, false); l.tick(LESSON_FROM + 1); assert.equal(l.on, false);
  l.begin(0); l.tick(LESSON_FROM); assert.equal(l.on, false);
  const two = new Lesson(); two.begin(1); two.tick(99); assert.equal(two.on, false); assert.equal(two.over, false);
  const cut = new Lesson(); cut.begin(0); cut.tick(LESSON_FROM); cut.begin(0); assert.equal(cut.on, false, 'a night cut short starts it again from the top'); cut.tick(LESSON_FROM); assert.equal(cut.move, 'swipe');
});

test('the buttons, the key hint and the controls table all use the same names and keys', () => {
  const html = file('index.html'), readme = file('README.md');
  for (const [move, id] of [['swipe', 'bAttack'], ['bark', 'bBark'], ['roll', 'bRoll']]) {
    const button = html.match(new RegExp(`<button id="${id}".*?</button>`, 's'))[0], { name, key } = MOVES[move];
    assert.equal(button.match(/<span>(.*?)<\/span>/)[1], name); assert.equal(button.match(/<kbd[^>]*>(.*?)<\/kbd>/)[1], key);
    assert.ok(KEY_HINT.includes(`${key}: ${name}`)); assert.match(readme, new RegExp(`\\| ${name}[^|]*\\| ${key}\\b`));
  }
});

test('no two buttons on the pad touch, and there is room for one more', () => {
  const css = file('style.css'), box = (w, h, r, b) => ({ l: r + w, r, b, t: b + h }), pad = {};
  for (const [, id, w, h, r, b] of css.matchAll(/#(b[A-Z]\w+) \{ width:(\d+)px; height:(\d+)px; right:(\d+)(?:px)?; bottom:(\d+)(?:px)?;/g)) pad[id] = box(+w, +h, +r, +b);
  assert.deepEqual(Object.keys(pad).sort(), ['bAttack', 'bBark', 'bNow', 'bRoll', 'bSquad']);
  const [, size, r, b] = css.match(/the Crown Throw: (\d+)px at right:(\d+)px; bottom:(\d+)px/); pad.spare = box(+size, +size, +r, +b);
  for (const [k, p] of Object.entries(pad)) for (const [j, q] of Object.entries(pad)) if (k < j) assert.ok(p.r - q.l >= 6 || q.r - p.l >= 6 || p.b - q.t >= 6 || q.b - p.t >= 6, `${k} and ${j}`);
  assert.ok(pad.spare.l <= 244 && pad.spare.t <= 188, 'the spare place is inside the pad');
});
