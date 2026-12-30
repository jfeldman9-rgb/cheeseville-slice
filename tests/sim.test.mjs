// Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, STEP } from '../src/sim.js';
import * as P from '../src/plan.js';
import { SPOTS, NODES, CARDS, NIGHTS, WHEEL_MEDAL, DAWN_INCOME, postAt, RETURN_AFTER, DAZE_TIME, STREET_CAP, NET_HOLD, NET_REARM, SUNRISE } from '../src/config.js';
import { play } from './bots.mjs';

const quiet = [{ t: 9999, type: 'grunt', n: 1, gap: 1, route: 'main' }];
const sim = (o = {}) => new Sim({ items: {}, waves: quiet, ...o });
const run = (s, secs, input = {}) => { for (let i = 0; i < secs / STEP; i++) s.step(input); };

test('every spot and node is on walkable ground', () => {
  const s = sim();
  for (const p of SPOTS) assert.ok(s.walkable(p.x, p.z, 0.3, false), p.id);
  for (const [k, [x, z]] of Object.entries(NODES)) assert.ok(s.walkable(x, z, 0.3, false) || k === 'courtE', k);
});

test('the court decides whether the street or the cellar is open', () => {
  const a = sim({ court: 'main' }), b = sim({ court: 'cellar' });
  assert.ok(a.path({ x: 0, z: -12 }, 'sq').some(p => p === NODES.courtS));
  assert.ok(!b.path({ x: 0, z: -12 }, 'sq').some(p => p === NODES.courtS));
  assert.ok(b.path({ x: 0, z: -12 }, 'cellar').length > 0);
  assert.equal(a.path({ x: 0, z: -12 }, 'cellar').length, 0);
});

test('two taps turn the court, tip the cats into the cellar and spring its net', () => {
  const s = sim({ items: { cellarB: { type: 'net', age: 0, hp: 0 } } });
  s.bella.x = -12.8; s.bella.z = 4; s.indy.x = -12.8; s.indy.z = 5;
  for (const p of s.poms) { p.x = -12.8; p.z = 6; }
  for (let i = 0; i < 3; i++) { const c = s.spawn('grunt', 'main'); c.x = i - 1; c.z = -3; s.route(c); }
  assert.ok(s.nowBella());
  assert.ok(!s.nowBella(), 'one Great Move per night');
  run(s, 4);
  assert.equal(s.court.pos, 'cellar');
  assert.equal(s.stats.netted, 3);
});

test('a squad on the court rewinds the Great Move once', () => {
  const s = sim({ post: 'court' });
  s.nowBella(); run(s, 4);
  run(s, 14);
  assert.equal(s.court.pos, 'main');
  assert.equal(s.court.charges, 1);
  assert.ok(s.nowBella()); run(s, 25);
  assert.equal(s.court.pos, 'cellar', 'no second rewind');
});

test('an off-screen cat never hurts Bella; a visible one can', () => {
  const setup = vis => {
    const s = sim(); s.isVisible = () => vis;
    s.indy.x = 11; s.indy.z = 20; s.poms.forEach(p => { p.dizzy = 1e6; });
    s.bella.x = 0; s.bella.z = -12; s.stepIndy = () => {};
    const c = s.spawn('grunt', 'main'); c.x = 1; c.z = -12; s.route(c);
    c.path = [[1, -12]]; c.pi = 0; s.follow = () => false;
    run(s, 6); return s.bella.pluck;
  };
  assert.equal(setup(false), 6);
  assert.ok(setup(true) < 6);
});

test('Bella curls up and gets back up; it never ends the night', () => {
  const s = sim(); s.bella.pluck = 1; s.hurtBella({ x: 1, z: 9 });
  assert.ok(s.bella.curl > 0); run(s, 3);
  assert.equal(s.bella.pluck, 6); assert.equal(s.outcome, null);
});

test('Swiss floor dazes and resets, chonks smash walls and vintage walls roll', () => {
  let s = sim({ items: { street: { type: 'swiss', age: 0, hp: 0 } } });
  const c = s.spawn('grunt', 'main'); c.x = 0; c.z = 9; s.bella.z = 20; s.trapUnder(c);
  assert.equal(c.state, 'hole'); run(s, 1.6); assert.ok(c.stun > 0);
  s = sim({ items: { alleyN: { type: 'wall', age: 2, hp: 130 } } });
  const k = s.spawn('chonk', 'alley'); k.x = -12.8; k.z = -7; s.route(k); run(s, 3);
  assert.ok(s.items[0].spent); assert.ok(k.sit > 0 || k.hp < 20);
});

test('plan: refunds are full, moving resets age, chalk never overspends', () => {
  const g = P.newGame();
  assert.equal(P.place(g, 'net', 'yard'), ''); assert.equal(g.wheels, 17);
  P.sell(g, 'yard'); assert.equal(g.wheels, 20);
  assert.ok(P.place(g, 'gouda', 'yard')); assert.ok(P.place(g, 'net', 'gunYard'));
  P.move(g, 'alleyN', 'alleyS'); assert.equal(g.items.alleyS.age, 0);
  P.buildChalk(g); assert.ok(g.wheels >= 4);
  assert.equal(20 - g.wheels, Object.entries(g.items).filter(([k]) => k !== 'alleyS').reduce((n, [, i]) => n + CARDS[i.type].cost, 0));
});

test('a gate net displaces the bottom alley net and Undo restores the original quote', () => {
  const first = P.newGame(), g = P.copy(first);
  assert.deepEqual(P.budget(g), { now: 20, spend: 16, left: 4 });
  assert.deepEqual(P.routeCounts(P.waves(g)), { main: 33, alley: 8 });
  assert.deepEqual(P.previewExtra(g, 'net'), ['alleyS']);
  assert.deepEqual(g, first, 'previewing a card spends nothing');
  assert.equal(P.place(g, 'net', 'yard'), '');
  assert.deepEqual(P.budget(g), { now: 17, spend: 13, left: 4 });
  assert.deepEqual(P.displacedChalk(first, g), ['alleyS']);
  assert.deepEqual(P.affordableChalk(g), { cellarB: 'net', gunYard: 'gouda', street: 'net' });
  const restored = P.copy(first);
  assert.deepEqual(P.budget(restored), { now: 20, spend: 16, left: 4 });
  assert.equal(P.affordableChalk(restored).alleyS, 'net');
  for (const plan of [restored, g]) {
    P.buildChalk(plan);
    assert.deepEqual(P.budget(plan), { now: 4, spend: 0, left: 4 });
    assert.equal(plan.court, 'cellar'); assert.deepEqual(plan.chalk, {});
    const reply = P.daisyReply(plan);
    assert.equal(reply.route, 'alley');
    assert.deepEqual(P.routeCounts(P.waves(plan, reply)), { main: 33, alley: 11 });
  }
  assert.equal(P.place(g, 'net', 'alleyS'), '', 'a player can spend the reserve');
  assert.equal(g.wheels, 1);
});

test('chalk paid for directly, replaced or moved is not reported as skipped for the reserve', () => {
  const before = P.newGame(), g = P.copy(before);
  assert.equal(P.place(g, 'net', 'alleyS'), '');
  assert.deepEqual(P.displacedChalk(before, g), []);
  assert.equal(P.affordableChalk(g).alleyS, undefined);
  assert.equal(P.sell(g, 'alleyS'), ''); assert.equal(g.wheels, 20);
  const other = P.copy(before);
  assert.equal(P.place(other, 'wall', 'street'), '');
  assert.deepEqual(P.displacedChalk(before, other), ['alleyS'], 'street was replaced on purpose');
  const gun = P.copy(before);
  assert.equal(P.place(gun, 'gouda', 'gunWest'), '');
  assert.deepEqual(P.displacedChalk(before, gun), [], 'only one gun, wherever it stands');
  const move = P.copy(before);
  assert.equal(P.move(move, 'alleyN', 'street'), '');
  assert.equal(move.items.street.age, 0);
  assert.deepEqual(P.displacedChalk(before, move), []);
  assert.equal(move.wheels, before.wheels);
});

test('erasing chalk keeps paid defenses and explicit orders, including a confirmed Cellar', () => {
  for (const confirm of [true, false]) {
    const g = P.newGame();
    assert.equal(P.place(g, 'net', 'cellarB'), '');
    if (confirm) P.setCourt(g, 'cellar');
    g.post = 'court';
    const before = P.copy(g);
    P.erase(g);
    assert.equal(P.courtFor(g), confirm ? 'cellar' : 'main');
    assert.deepEqual(P.displacedChalk(before, g), []);
    assert.deepEqual(P.budget(g), { now: 17, spend: 0, left: 17 });
    P.buildChalk(g);
    assert.equal(g.court, confirm ? 'cellar' : 'main'); assert.equal(g.post, 'court');
    assert.deepEqual(g.items, before.items);
  }
});

test('the final change can affect tonight’s scent but never rerolls Daisy’s group', () => {
  const g = P.newGame(); P.buildChalk(g);
  const reply = P.daisyReply(g), saved = P.copy(reply);
  assert.deepEqual(P.forecast(g, reply), { counts: { main: 33, alley: 11 }, from: 8, to: 11 });
  assert.equal(P.move(g, 'alleyN', 'alleyM'), '');
  assert.deepEqual(P.forecast(g, reply), { counts: { main: 33, alley: 10 }, from: 7, to: 10 });
  assert.deepEqual(reply, saved);
  const bare = P.newGame(); P.erase(bare); P.buildChalk(bare);
  const court = P.daisyReply(bare);
  assert.equal(court.route, 'main');
  const before = P.forecast(bare, court);
  assert.deepEqual(before, { counts: { main: 36, alley: 8 }, from: 33, to: 36 });
  P.setCourt(bare, 'cellar');
  assert.deepEqual(P.forecast(bare, court), before);
  assert.deepEqual(P.waves(bare, court).find(w => w.t === 56), court.wave);
});

test('Daisy’s shortcuts only suggest affordable open spots and a different Pom post', () => {
  const covered = P.newGame(); P.buildChalk(covered);
  assert.deepEqual(P.responses(covered, P.daisyReply(covered)), { spot: 'alleyS', cards: [], post: 'alley' });
  const g = P.newGame(); assert.equal(P.place(g, 'net', 'yard'), ''); P.buildChalk(g);
  const reply = P.daisyReply(g);
  assert.deepEqual(P.responses(g, reply), { spot: 'alleyS', cards: ['net'], post: 'alley' });
  g.wheels = CARDS.net.cost - 1; g.post = 'alley';
  assert.deepEqual(P.responses(g, reply), { spot: 'alleyS', cards: [], post: null });
  g.night = 1; g.wheels = CARDS.wall.cost;
  const second = P.daisyReply(g);
  assert.deepEqual(P.responses(g, second), { spot: 'alleyM', cards: ['net', 'wall'], post: null });
  assert.equal(P.place(g, 'wall', 'alleyM'), '');
  assert.deepEqual(P.responses(g, second).cards, []);
});

test('Continue retires the old Night Two cellar proposal and keeps a paid cellar net', () => {
  const g = P.newGame(); g.night = 1; P.sketch(g);
  const current = P.copy(g);
  g.chalk.cellarA = 'net';
  assert.deepEqual(P.repair(g), current);
  assert.equal(P.place(g, 'net', 'cellarA'), '');
  const bought = P.copy(g);
  assert.deepEqual(P.repair(g), bought);
});

test('Daisy remembers the defended route and shifts groups away from it', () => {
  const g = P.newGame(); P.buildChalk(g);
  const base = { outcome: 'won', wheels: 6, netted: 2, items: {}, used: { net: 2, wall: 0, swiss: 0, gouda: 1 } };
  const { next } = P.dawn(g, base);
  assert.equal(next.memory.route, 'main'); assert.equal(next.memory.trap, 'net');
  const alley = P.routeCounts(P.waves(next)).alley;
  next.memory.route = 'alley';
  assert.ok(P.routeCounts(P.waves(next)).alley < alley);
});

test('cheese that survives ripens one step; spent cheese is gone', () => {
  const g = P.newGame(); P.buildChalk(g);
  const { next, ripened } = P.dawn(g, { outcome: 'won', wheels: 5, netted: 0, used: { net: 0 }, items: {
    street: { type: 'net', age: 0, spent: false }, cellarB: { type: 'net', age: 0, spent: true } } });
  assert.equal(next.items.street.age, 1); assert.equal(next.items.cellarB, undefined); assert.equal(ripened.length, 1);
});

// The game always plays the same two seeds, so those must work. The others show it is not luck.
const REAL = 1207, SEEDS = [REAL, 1, 32, 94, 1208];
test('every night finishes for every bot, and building plus mashing wins Night One', () => {
  for (const seed of SEEDS) for (const bot of ['idle', 'kid', 'good']) {
    const a = play(P.newGame(), bot, { seed });
    assert.ok(a.result.outcome, `${bot} night 1 seed ${seed}`);
    if (bot !== 'idle') assert.equal(a.result.outcome, 'won', `${bot} night 1 seed ${seed}`);
    const b = play(P.dawn(a.plan, a.result).next, bot, { seed });
    assert.ok(b.result.outcome, `${bot} night 2 seed ${seed}`);
  }
});

test('Building alone wins Night One, even if nobody touches the controls', () => {
  assert.equal(play(P.newGame(), 'idle', { seed: REAL }).result.outcome, 'won');
});

test('without any chalk, a masher loses both nights and catches nobody', () => {
  let g = P.newGame();
  for (const night of [0, 1]) {
    const { plan, result } = play(g, 'kid', { seed: REAL + night, chalk: false });
    assert.equal(result.outcome, 'lost', `night ${night + 1}`);
    assert.equal(result.netted, 0);
    g = P.dawn(plan, result).next;
  }
});

test('Indy saves Night One for a masher, then responding to Daisy saves Night Two', () => {
  const a = play(P.newGame(), 'kid', { seed: REAL });
  assert.equal(a.result.outcome, 'won');
  assert.ok(a.result.netted >= 15);
  const { next } = P.dawn(a.plan, a.result);
  assert.equal(next.wheels, a.result.wheels + DAWN_INCOME + a.result.netted + Math.floor(a.result.wheels / 5));
  assert.deepEqual(next.chalk, { throat: 'swiss' });
  assert.equal(P.budget(next).spend, CARDS.swiss.cost);
  const runSecond = type => play(next, 'kid', { seed: REAL + 1, afterReply(g, reply) {
    assert.equal(reply.route, 'alley');
    assert.equal(reply.wave.wave, 3); assert.equal(reply.wave.n, 4);
    const { cards, spot } = P.responses(g, reply);
    assert.deepEqual(cards, ['net', 'wall']); assert.equal(spot, 'alleyM');
    if (type) assert.equal(P.place(g, type, spot), '');
  } }).result;
  assert.equal(runSecond().outcome, 'lost');
  const net = runSecond('net'), wall = runSecond('wall');
  assert.equal(net.outcome, 'won'); assert.ok(net.netted >= NIGHTS[1].goal, `caught ${net.netted}`);
  assert.equal(wall.outcome, 'won'); assert.ok(wall.haul < WHEEL_MEDAL, `haul ${wall.haul}`);
  assert.equal(next.items.alleyM, undefined, 'each response starts from the same evening');
});

test('active play can win both nights with the shipped seeds', () => {
  const a = play(P.newGame(), 'good', { seed: REAL });
  assert.equal(a.result.outcome, 'won');
  const b = play(P.dawn(a.plan, a.result).next, 'good', { seed: REAL + 1 });
  assert.equal(b.result.outcome, 'won');
});

test('there is only ever one Gouda Gun', () => {
  const guns = g => Object.entries(g.items).filter(([, i]) => i.type === 'gouda').map(([s]) => s);
  const g = P.newGame(); P.buildChalk(g);
  assert.deepEqual(guns(g), ['gunYard']);
  const wheels = g.wheels; g.items.gunYard.age = 1;
  assert.equal(P.place(g, 'gouda', 'gunEast'), '');         // placing it again moves it, free, and it starts Fresh
  assert.deepEqual(guns(g), ['gunEast']); assert.equal(g.wheels, wheels); assert.equal(g.items.gunEast.age, 0);
  assert.ok(P.place(g, 'gouda', 'gunEast'), 'the same spot is refused');
  // Indy's Night Two chalk wants the west post, but the gun that survived stays the only one.
  const items = Object.fromEntries(Object.entries(g.items).map(([s, i]) => [s, { ...i, spent: false }]));
  const { next } = P.dawn(g, { outcome: 'won', wheels: 30, netted: 0, used: { net: 0 }, items });
  assert.ok(!Object.values(next.chalk).includes('gouda'));
  next.chalk.gunWest = 'gouda';
  assert.ok(!Object.values(P.affordableChalk(next)).includes('gouda'));
  P.buildChalk(next); assert.deepEqual(guns(next), ['gunEast']);
  // Without a gun, Indy may still draw one.
  P.sell(next, 'gunEast'); P.sketch(next); P.buildChalk(next); assert.deepEqual(guns(next), ['gunWest']);
  // An old save with two is put right, with a refund.
  next.items.gunYard = { type: 'gouda', age: 0, hp: 0 }; const before = next.wheels;
  P.repair(next); assert.equal(guns(next).length, 1); assert.equal(next.wheels, before + CARDS.gouda.cost);
});

test('the cannon crew post follows the gun', () => {
  for (const spot of ['gunYard', 'gunWest', 'gunEast']) {
    const items = { [spot]: { type: 'gouda', age: 0, hp: 0 } };
    assert.deepEqual(postAt('gun', {}, { [spot]: 'gouda' }), postAt('gun', items), 'the crew shown in the plan will be on the same post tonight');
    const s = sim({ items, post: 'gun' });
    run(s, 1); assert.ok(s.items[0].crewed, spot);
  }
});

const put = (s, o = {}) => { const c = s.spawn(o.type || 'grunt', o.route || 'main', o.back || null); Object.assign(c, { x: 0, z: 9 }, o.at); c.px = c.x; c.pz = c.z; s.route(c); return c; };
const alone = s => { s.bella.x = -12.8; s.bella.z = 4; s.indy.x = -12.8; s.indy.z = 5; s.poms.forEach(p => { p.x = -12.8; p.z = 6; }); return s; };

test('the first beating knocks a helmet off; the cat runs and comes back bareheaded', () => {
  const s = alone(sim()), c = put(s, { at: { x: 0, z: -12 } });
  s.hit(c, 99, 0, 1, 1);
  assert.equal(s.stats.chased, 1); assert.equal(s.stats.netted, 0); assert.ok(c.bare); assert.equal(c.state, 'scram');
  assert.ok(s.drain().some(e => e.type === 'helmet'));
  const back = []; for (let i = 0; i < (RETURN_AFTER + 4) / STEP; i++) { s.step({}); for (const e of s.drain()) if (e.type === 'spawn') back.push([s.time, e.bare]); }
  assert.equal(back.length, 1); assert.ok(back[0][1], 'no helmet this time'); assert.ok(back[0][0] >= RETURN_AFTER);
  assert.equal(s.cats.filter(k => k.bare).length, 1);
});

test('a bareheaded cat goes dizzy for a while, then gets up; it is never harmed', () => {
  const s = alone(sim()), c = put(s, { back: { wary: false }, at: { x: 0, z: -12 } });
  s.hit(c, 99, 0, 0, 0); assert.ok(c.daze > 0); assert.ok(s.active(c));
  run(s, DAZE_TIME - 0.2); assert.ok(c.stun > 0, 'still seeing stars');
  run(s, 0.6); assert.ok(c.stun <= 0); assert.ok(s.cats.includes(c)); assert.ok(c.hp > 0); assert.equal(s.stats.netted, 0);
  assert.ok(s.drain().some(e => e.type === 'getup'));
});

test('one knock sends a dizzy cat into a net', () => {
  const s = alone(sim({ items: { street: { type: 'net', age: 0, hp: 0 } } }));
  const c = put(s, { back: { wary: false }, at: { x: 1, z: 4.5 } }); s.hit(c, 99, 0, 0, 0);
  s.bella.x = 1; s.bella.z = 3.2; s.bella.face = 0; s.bella.combo = 1; s.crown(); assert.ok(c.air > 0, 'it flies');
  run(s, 2); assert.equal(s.stats.netted, 1);
});

test('only nets take a cat out for good', () => {
  for (const bot of ['kid', 'good']) { const r = play(P.newGame(), bot, { seed: REAL, chalk: false }).result; assert.equal(r.netted, 0); assert.ok(r.chased > 5); }
});

test('every second cat to reach the square goes for the Great Wheel, even with Bella beside it', () => {
  const s = sim(); s.bella.x = 0; s.bella.z = 16; s.bellaAct = 1e9;
  s.wheelUnguarded = () => false;
  const went = []; for (let i = 0; i < 6; i++) { const c = put(s, { at: { x: 0, z: 14 } }); s.chooseCheese(c); went.push(c.state); c.state = 'gone'; }
  assert.deepEqual(went, ['grab', 'haul', 'grab', 'haul', 'grab', 'haul']);
});

test('the more cats pull, the faster the Great Wheel goes', () => {
  const dragged = n => { const s = alone(sim()); for (let i = 0; i < n; i++) { const c = put(s, { at: { x: Math.sin(i) * 1.7, z: 17.5 + Math.cos(i) * 1.7 } }); c.state = 'haul'; } run(s, 8); return s.great.s; };
  const [two, five, ten] = [2, 5, 10].map(dragged); assert.ok(two > 0 && five > two * 1.6 && ten > five * 1.5, `${two.toFixed(1)} ${five.toFixed(1)} ${ten.toFixed(1)}`);
});

test('dawn comes on time: 150 s, then 165 s, and it saves a wheel that is still being hauled', () => {
  assert.deepEqual(NIGHTS.map(n => n.dawn), [150, 165]);
  const r = play(P.newGame(), 'kid', { seed: REAL }).result; assert.ok(Math.abs(r.time - 150 - SUNRISE) < 0.1, `ended at ${r.time}`);
  const s = alone(sim({ dawn: 5 })); s.great.s = 12; for (let i = 0; i < 4; i++) { const c = put(s, { at: { x: s.great.x + i, z: s.great.z } }); c.state = 'haul'; }
  run(s, 5 + SUNRISE + 0.1); assert.equal(s.outcome, 'won'); assert.ok(s.stats.haul > 0); assert.equal(s.cats.filter(c => s.active(c)).length, 0);
});

test('the streets hold 28 cats; the rest wait at the gate and follow as room opens up', () => {
  const s = alone(new Sim({ items: {}, waves: [{ t: 0, type: 'grunt', n: 40, gap: 0.05, route: 'alley' }] }));
  run(s, 4); assert.equal(s.onStreet(), STREET_CAP); assert.equal(s.queue.length, 40 - STREET_CAP);
  for (const c of s.cats.slice(0, 5)) c.state = 'gone';
  run(s, 0.1); assert.equal(s.onStreet(), STREET_CAP); assert.equal(s.queue.length, 40 - STREET_CAP - 5);
  for (const bot of ['idle', 'kid', 'good']) play(P.newGame(), bot, { seed: REAL, watch: x => assert.ok(x.onStreet() <= STREET_CAP) });
});

test('nets hold 5, 6 and 6 and re-arm in 12, 10 and 8 seconds; a cat sitting on one goes straight in', () => {
  assert.deepEqual(NET_HOLD, [5, 6, 6]); assert.deepEqual(NET_REARM, [12, 10, 8]);
  for (const age of [0, 1, 2]) {
    const s = alone(sim({ items: { street: { type: 'net', age, hp: 0 } } })), net = s.items[0];
    for (let i = 0; i < 8; i++) put(s).stun = 1; s.fireNet(net, 3); assert.equal(s.stats.netted, NET_HOLD[age]);
    s.cats = []; run(s, NET_REARM[age] - 0.5); assert.ok(!s.primed(net));
    const c = put(s); c.stun = 9; run(s, 1.5); assert.equal(c.state, 'netted');
  }
});

test('Indy\'s chalk opens the court to the cellar unless the player chose for themselves', () => {
  const g = P.newGame(); assert.equal(P.courtFor(g), 'cellar'); P.buildChalk(g); assert.equal(g.court, 'cellar');
  const h = P.newGame(); P.setCourt(h, 'main'); assert.equal(P.courtFor(h), 'main'); P.buildChalk(h); assert.equal(h.court, 'main');
  const k = P.newGame(); P.erase(k); assert.equal(P.courtFor(k), 'main', 'rubbing out the chalk forgets the court too');
});

test('an empty cellar fools a few cats, then they climb over the court wall', () => {
  const s = alone(sim({ court: 'cellar' })); s.fooled = 3;
  const c = put(s, { at: { x: 0, z: 0 } }); let top = 0; for (let i = 0; i < 8 / STEP; i++) { s.step({}); top = Math.max(top, c.z); }
  assert.ok(top > 7.5, `got to z ${top.toFixed(1)}`); assert.equal(s.court.pos, 'cellar');
  const t = alone(sim({ court: 'cellar', items: { cellarB: { type: 'net', age: 0, hp: 0 } } })); const d = put(t, { at: { x: 0, z: 0 } }); run(t, 7); assert.ok(d.x > 6, 'a net down there still draws them in');
});

test('the Poms spread out beside Bella and never stand between her and the camera', () => {
  const s = sim(); run(s, 3);
  for (const p of s.poms) assert.ok(p.z <= s.bella.z + 0.6, `pom ${p.i} at ${p.z.toFixed(1)}`);
  assert.ok(Math.max(...s.poms.map(p => p.x)) - Math.min(...s.poms.map(p => p.x)) > 4.5);
  assert.ok(s.indy.z < s.bella.z + 0.6);
});

test('a sprung net carries its cats off, then re-arms', () => {
  const s = sim({ items: { street: { type: 'net', age: 0, hp: 0 } } }); s.bella.z = 20;
  const drop = () => { const c = s.spawn('grunt', 'main'); c.x = 0; c.z = 9; c.stun = 1; return c; };
  drop(); s.fireNet(s.items[0], 2.3); assert.equal(s.stats.netted, 1);
  const c = drop(); s.trapUnder(c); assert.ok(!s.items[0].fuse, 'not ready yet');
  c.state = 'gone'; run(s, 13); assert.ok(s.primed(s.items[0])); assert.ok(!s.items[0].spent);
});

test('the same seed plays the same night', () => {
  const a = play(P.newGame(), 'good', { seed: 1207 }), b = play(P.newGame(), 'good', { seed: 1207 });
  assert.deepEqual(a.result, b.result);
});

test('every character has a factory and an empty GLB slot', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/characters.js', import.meta.url), 'utf8');
  for (const n of ['chr_bella', 'chr_indy', 'chr_pom_guard', 'chr_tommy', 'chr_daisy', 'cat_grunt', 'cat_zoomie', 'cat_chonk']) {
    assert.ok(src.includes(`'${n}.glb': null`), n); assert.ok(src.includes(`glb: '${n}.glb'`), n);
  }
});

test('an undefended night is lost: the cats haul the Great Wheel out', async () => {
  const { play } = await import('./bots.mjs');
  for (const seed of [1, 7, 1207, 1208]) {
    const g = P.newGame();
    const a = play(g, 'idle', { seed, chalk: false });
    assert.equal(a.result.outcome, 'lost', `idle, no defenses, night 1, seed ${seed}`);
  }
});

test('nothing can hurt Bella while the camera is looking somewhere else', () => {
  const swipe = seen => {
    const s = sim(), b = s.bella, c = s.spawn('grunt', 'main'); s.poms.length = 0;
    c.x = c.px = b.x; c.z = c.pz = b.z - 1.1; c.seen = 1; c.attack = 0.05;
    s.isVisible = (x, z) => seen || x !== b.x || z !== b.z;      // the cat is in the picture, Bella may not be
    const before = b.pluck; run(s, 0.2); return before - b.pluck;
  };
  assert.ok(swipe(true) > 0.9, 'a swipe the player can see lands');
  assert.ok(swipe(false) <= 0, 'a swipe on a Bella out of the picture does not');
});
