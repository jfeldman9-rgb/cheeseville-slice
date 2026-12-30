// Longer companion to the shipped-seed tests. Run with node tools/check-balance.mjs.
// Each player carries their own first night forward. The three second nights
// start from the very same evening, with Daisy's group chosen before any edit.
import assert from 'node:assert/strict';
import { NIGHTS, WHEEL_MEDAL } from '../src/config.js';
import * as P from '../src/plan.js';
import { play } from '../tests/bots.mjs';

const PAIRS = 24, SHIPPED = 1207;
const [player, response] = process.argv.slice(2);
const players = ['kid', 'idle', 'good'], variants = ['untouched', 'net', 'wall'];
if (player) assert.ok(players.includes(player), 'Choose kid, idle or good');
if (response) assert.ok(variants.includes(response), 'Choose untouched, net or wall');
const avg = (runs, value) => (runs.reduce((sum, r) => sum + value(r), 0) / runs.length).toFixed(1);
const won = r => r.outcome === 'won';
const lines = [];
function report(bot, variant, night, [shipped, ...runs]) {
  const caught = r => r.netted >= NIGHTS[night].goal;
  const held = r => r.haul < WHEEL_MEDAL;
  const wins = runs.filter(won);
  lines.push({
    bot, night: night + 1, variant, wins: wins.length,
    'mean caught': avg(runs, r => r.netted), 'mean peak haul %': avg(runs, r => r.haul * 100),
    'catch medals': wins.filter(caught).length, 'haul medals': wins.filter(held).length,
    'all three': wins.filter(r => caught(r) && held(r)).length,
    shipped: `${shipped.outcome}, ${shipped.netted} caught, ${(shipped.haul * 100).toFixed(1)}% peak haul`,
  });
}

for (const bot of player ? [player] : players) {
  const first = [], second = Object.fromEntries((response ? [response] : variants).map(v => [v, []]));
  for (const seed of [SHIPPED, ...Array.from({ length: PAIRS }, (_, i) => i + 1)]) {
    const a = play(P.newGame(), bot, { seed });
    first.push(a.result);
    const { next } = P.dawn(a.plan, a.result);
    if (seed === SHIPPED) console.log(bot, 'shipped evening', P.budget(next));
    for (const [variant, runs] of Object.entries(second)) {
      const { result } = play(next, bot, { seed: seed + 1, afterReply(g, reply) {
        assert.equal(reply.route, 'alley');
        if (variant !== 'untouched') assert.equal(P.place(g, variant, 'alleyM'), '');
      } });
      runs.push(result);
    }
    if (seed % 6 === 0) console.log(bot, seed, 'pairs complete');
  }
  report(bot, 'untouched', 0, first);
  for (const [variant, runs] of Object.entries(second)) report(bot, variant, 1, runs);
}
console.log(`Seeds 1–${PAIRS} → 2–${PAIRS + 1}. The shipped pair is separate. Means include losses, medals require a win.`);
console.table(lines);
for (const { bot, night, variant, wins } of lines) {
  if (night !== 2) continue;
  if (variant === 'untouched' && bot !== 'good') assert.ok(wins <= PAIRS / 3, `${bot} won ${wins} without a change`);
  if (variant !== 'untouched' && bot !== 'idle') assert.ok(wins > PAIRS / 2, `${bot} won ${wins} with a ${variant}`);
}
