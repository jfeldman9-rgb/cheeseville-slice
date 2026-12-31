// Bella's named moves: what each one reports, the names on the buttons, and the Night One lesson.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim, STEP } from '../src/sim.js';
import { lessonAt } from '../src/ui.js';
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

// A cat winds up on Main Street, just beyond the reach of a net.
// The swing, warning, landing and catch all run on the normal simulation clock.
function incoming(type = 'grunt', net = true) {
  const items = net ? { street: { type: 'net', age: 0 } } : {};
  const s = new Sim({ items, waves: [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }] });
  s.stepIndy = s.stepSquad = () => {};
  s.bella.z = 13.25;
  const c = s.spawn(type, 'main');
  Object.assign(c, { x: 0, z: 11.9, seen: 1, cool: 0 });
  s.route(c); s.step({});
  assert.equal(of(s.drain(), 'warn').length, 1);
  return { s, c };
}

test('Bark at the last moment sends the attacker to a ready net, which still has to spring', () => {
  const { s, c } = incoming();
  assert.equal(s.parryTarget(), null);
  watch(s, 0.3);
  assert.equal(s.parryTarget(), c);
  const other = s.spawn('grunt', 'main');
  Object.assign(other, { x: 0, z: s.bella.z + 1, stun: 3 });
  const [bark] = of(watch(s, STEP, once('bark')), 'bark');
  assert.equal(bark.target, c.id, 'the attack takes priority over a closer bystander');
  assert.equal(usedBy(bark), 'bark'); assert.equal(landedBy(bark), 'parry');
  assert.equal(c.attack, 0); assert.ok(c.air > 0 && c.vz < 0);
  assert.equal(s.stats.netted, 0, 'a parry alone never catches a cat');
  const events = watch(s, 1.2);
  assert.equal(of(events, 'ouch').length, 0);
  assert.equal(of(events, 'net')[0].spot, 'street');
  assert.equal(c.state, 'netted'); assert.equal(s.stats.netted, 1);
});

test('a return lob can travel over Bella and still respects a closing net', () => {
  for (const closing of [false, true]) {
    const { s, c } = incoming();
    watch(s, 0.3);
    c.z = s.bella.z + 1.25;
    if (closing) s.items[0].fuse = s.tick + 3;
    watch(s, STEP, once('bark'));
    assert.ok(s.bella.barkCool > 0 && s.bella.barkCool <= 0.7);
    if (closing) assert.ok(c.daze > 0 && c.air === 0);
    else {
      assert.ok(c.vz < 0 && c.air > 0);
      watch(s, 1.2);
      assert.equal(c.state, 'netted');
    }
  }
});

test('a parry passes a closing alley net to reach the next ready one', () => {
  const items = { alleyM: { type: 'net', age: 0 }, alleyS: { type: 'net', age: 1 } };
  const s = new Sim({ items, waves: [] });
  s.stepIndy = s.stepSquad = () => {};
  Object.assign(s.bella, { x: -12.8, z: 5.7 });
  const c = s.spawn('grunt', 'alley');
  Object.assign(c, { x: -12.8, z: 4.3, seen: 1, cool: 0 });
  s.route(c); watch(s, 0.3);
  assert.equal(s.parryTarget(), c);
  s.items.find(it => it.spot === 'alleyM').fuse = s.tick + 3;
  watch(s, STEP, once('bark'));
  assert.ok(c.air > 0 && c.vz > 0, 'the lower net is still available');
  watch(s, 1.2);
  assert.equal(c.state, 'netted');
  assert.equal(s.stats.netted, 1);
});

test('an early Bark is a normal shove, and a late one cannot undo a hit', () => {
  const { s, c } = incoming(), [early] = of(watch(s, STEP, once('bark')), 'bark');
  assert.equal(landedBy(early), 'bark'); assert.equal(c.air, 0);
  assert.ok(c.kz < 0); assert.equal(c.attack, 0);
  const { s: late } = incoming();
  assert.equal(of(watch(late, 0.65), 'ouch').length, 1);
  assert.equal(late.parryTarget(), null);
  const [bark] = of(watch(late, STEP, once('bark')), 'bark');
  assert.equal(landedBy(bark), 'bark');
  assert.equal(late.bella.pluck, late.bella.maxPluck - 1);
});

test('a parry needs a visible attack in reach and a usable Bark button', () => {
  const { s, c } = incoming();
  watch(s, 0.3);
  for (const key of ['barkCool', 'roll', 'curl']) {
    s.bella[key] = 0.2; assert.equal(s.parryTarget(), null); s.bella[key] = 0;
  }
  for (const who of [s.bella, c]) {
    s.isVisible = (x, z) => z !== who.z;
    assert.equal(s.parryTarget(), null);
  }
  s.isVisible = () => true;
  assert.equal(s.parryTarget(), c);
  c.x = 5; assert.equal(s.parryTarget(), null);
});

test('a parry with no available net leaves the cat dizzy and free to get back up', () => {
  for (const net of [false, true]) {
    const { s, c } = incoming('grunt', net);
    if (net) s.items[0].cool = 5;
    watch(s, 0.3);
    const [bark] = of(watch(s, STEP, once('bark')), 'bark');
    assert.equal(landedBy(bark), 'parry');
    assert.ok(c.daze > 0 && c.air === 0 && s.active(c));
    watch(s, 3); assert.equal(c.daze, 0); assert.equal(s.stats.netted, 0);
  }
});

test('Big Chonk sits after a parry instead of smashing the Poms or flying into a net', () => {
  const { s, c } = incoming('chonk');
  watch(s, 0.66);
  assert.equal(s.parryTarget(), c);
  const events = watch(s, 0.8, once('bark'));
  assert.equal(of(events, 'smash').length, 0); assert.equal(of(events, 'sit').length, 1);
  assert.ok(c.sit > 0 && s.active(c)); assert.equal(c.attack, 0); assert.equal(c.air, 0);
  assert.equal(s.bella.pluck, s.bella.maxPluck);
});

test('an off-beat parry stops Big Chonk at once and plays his landing on the eighth', () => {
  const { s, c } = incoming('chonk');
  watch(s, .66);
  assert.equal(s.parryTarget(), c);
  const first = watch(s, STEP, once('bark'));
  assert.ok(c.sit > 0 && !c.attack && !s.onEighth());
  assert.equal(of(first, 'sit').length, 0);
  while (!s.onEighth()) s.step({});
  assert.equal(of(s.drain(), 'sit').length, 1);
  assert.equal(of(watch(s, .5), 'sit').length, 0);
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

test('a live lesson clears the radar, controls and Bella as she moves or the phone resizes', () => {
  for (const [w, h, t] of [[390, 844, 47], [375, 667, 44]]) {
    const safe = { l: 0, r: 0, t, b: 34 };
    const room = { left: 122, top: t + 115, width: w - 130, height: 72, boxes: [
      { l: 8, t: t + 8, r: w - 8, b: t + 36 },
      { l: 8, t: t + 41, r: w - 8, b: t + 108 },
      { l: 8, t: t + 98, r: 116, b: t + 206 },
      { l: w - 256, t: h - 234, r: w - 12, b: h - 46 },
    ] };
    const check = bella => {
      const p = lessonAt({ w, h }, safe, room, bella);
      assert.ok(p && p.l >= 8 && p.t >= t && p.l + room.width <= w - 8 && p.t + room.height <= h - safe.b);
      for (const box of [bella, ...room.boxes]) assert.ok(p.l + room.width <= box.l || p.l >= box.r || p.t + room.height <= box.t || p.t >= box.b);
      return p;
    };
    const low = { l: w / 2 - 60, r: w / 2 + 60, t: h * 0.55, b: h * 0.77 };
    const normal = check(low);
    assert.deepEqual(normal, { l: room.left, t: room.top });
    assert.notDeepEqual(check({ ...low, t: t + 130, b: t + 212 }), normal, 'the same step moves when Bella comes under it');
    room.boxes.push({ l: 122, t: room.top, r: w - 8, b: room.top + 48 });
    assert.notDeepEqual(check(low), normal, 'leave room for an urgent call');
    if (h === 667) {
      room.height = 65;
      const shorter = check({ l: 139, r: 237, t: 286, b: 394 });
      assert.ok(shorter.t >= 212 && shorter.t + room.height <= 281, 'compact lesson fits between the call and the crown');
    }
    assert.equal(lessonAt({ w, h }, safe, room, { l: 0, r: w, t: 0, b: h }), null, 'yield when there is no safe position');
  }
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
