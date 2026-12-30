// The evening: placing, moving, selling, Indy's chalk plan, Daisy's memory and reply.
import { CARDS, SPOT, SPOTS, NIGHTS, START_WHEELS, DAWN_INCOME, WALL_HP } from './config.js';

const copy = v => JSON.parse(JSON.stringify(v));

// Indy's chalk sketch for each night, in the order he would build it. He turns the court toward his cellar nets.
// Night Two protects the cellar end but leaves the extra layer of defense to the player.
const CHALK = [
  { court: 'cellar', build: [['net', 'cellarB'], ['gouda', 'gunYard'], ['net', 'street'], ['net', 'alleyS']] },
  { court: 'cellar', build: [['net', 'cellarB'], ['net', 'alleyS'], ['net', 'street'], ['swiss', 'throat'], ['gouda', 'gunWest']] },
];

// Indy always leaves some cheese in the stores, so thieves have something else to chase.
export const CHALK_RESERVE = 4;

export function newGame() {
  const g = {
    version: 1, night: 0, wheels: START_WHEELS, court: 'main', post: 'bella',
    // The one Vintage wall that survived the Great Cheese War.
    items: { alleyN: { type: 'wall', age: 2, hp: WALL_HP[2] } },
    chalk: {}, chalkCourt: null, memory: null, history: [], finished: false,
  };
  sketch(g);
  return g;
}

// There is one Gouda Gun in Cheeseville. Returns the spot it stands on, if any.
export const gunSpot = g => Object.keys(g.items).find(s => CARDS[g.items[s].type].only) || null;

export function sketch(g) {
  const plan = CHALK[g.night];
  g.chalk = {}; g.chalkCourt = plan ? plan.court : null; g.courtSet = false;
  for (const [type, spot] of plan ? plan.build : []) if (!g.items[spot] && !(CARDS[type].only && gunSpot(g))) g.chalk[spot] = type;
}
// Rubbing out the chalk also forgets which way Indy wanted the court.
export function erase(g) { g.chalk = {}; g.chalkCourt = null; }
// Where the court will open tonight: the player's own choice first, then Indy's chalk.
export const courtFor = g => g.courtSet ? g.court : g.chalkCourt || g.court;
export function setCourt(g, v) { g.court = v; g.courtSet = true; }
// Evenings saved before the one-gun rule may hold two: keep the first, refund the rest.
export function repair(g) {
  g.history ||= [];
  // Old Night Two evenings may still contain the retired automatic proposal.
  // A net the player already bought lives in items and stays there.
  if (g.night === 1 && g.chalk?.cellarA === 'net') delete g.chalk.cellarA;
  if (g.chalkCourt === undefined) g.chalkCourt = Object.keys(g.chalk || {}).length ? CHALK[g.night]?.court || null : null;
  const keep = gunSpot(g);
  for (const s of Object.keys(g.items)) if (CARDS[g.items[s].type].only && s !== keep) sell(g, s);
  return g;
}

// Chalk items that the remaining wheels can actually pay for.
export function affordableChalk(g) {
  let left = g.wheels - CHALK_RESERVE;
  const out = {};
  for (const [spot, type] of Object.entries(g.chalk)) {
    if (g.items[spot] || CARDS[type].cost > left || (CARDS[type].only && gunSpot(g))) continue;
    left -= CARDS[type].cost;
    out[spot] = type;
  }
  return out;
}

export function budget(g, chalk = affordableChalk(g)) {
  const spend = Object.values(chalk).reduce((sum, type) => sum + CARDS[type].cost, 0);
  return { now: g.wheels, spend, left: g.wheels - spend };
}

// Only count proposals that remain on Indy's list but fell outside his budget.
// Buying a suggestion, writing over it or putting the one gun elsewhere is deliberate.
export function displacedChalk(before, after) {
  const next = affordableChalk(after);
  return Object.entries(affordableChalk(before)).filter(([spot, type]) =>
    !next[spot] && after.chalk[spot] && !after.items[spot] && !(CARDS[type].only && gunSpot(after))
  ).map(([spot]) => spot);
}

// For a net on an empty, unmarked spot, the price and priority are independent
// of the spot. Run the actual purchase on a copy to preview the trade.
export function previewExtra(g, type) {
  const chalk = affordableChalk(g), extra = SPOTS.find(s => !chalk[s.id] && !canPlace(g, type, s.id));
  if (!extra) return [];
  const preview = copy(g);
  place(preview, type, extra.id);
  return displacedChalk(g, preview);
}

export function canPlace(g, type, spot) {
  if (!CARDS[type] || !SPOT[spot]) return 'Pick a card first.';
  if (CARDS[type].kind !== SPOT[spot].kind) return SPOT[spot].kind === 'cannon' ? 'Only a Gouda Gun fits that post.' : 'The Gouda Gun needs a square cannon post.';
  if (g.items[spot]) return 'That spot is taken.';
  if (CARDS[type].only && gunSpot(g)) return '';      // placing it again just moves it
  if (CARDS[type].cost > g.wheels) return 'Not enough wheels.';
  return '';
}
export function place(g, type, spot) {
  const why = canPlace(g, type, spot);
  if (why) return why;
  if (CARDS[type].only && gunSpot(g)) return move(g, gunSpot(g), spot);
  g.wheels -= CARDS[type].cost;
  g.items[spot] = { type, age: 0, hp: type === 'wall' ? WALL_HP[0] : 0 };
  delete g.chalk[spot];
  return '';
}
export function sell(g, spot) {
  const it = g.items[spot];
  if (!it) return 'Nothing there.';
  g.wheels += CARDS[it.type].cost;
  delete g.items[spot];
  return '';
}
export function canMove(g, from, to) {
  const it = g.items[from];
  if (!it) return 'Nothing to move.';
  if (g.items[to]) return 'That spot is taken.';
  if (SPOT[to]?.kind !== CARDS[it.type].kind) return 'It does not fit there.';
  return '';
}
// Moving is free, but the cheese starts again as Fresh.
export function move(g, from, to) {
  const why = canMove(g, from, to);
  if (why) return why;
  const it = g.items[from];
  delete g.items[from];
  delete g.chalk[to];
  g.items[to] = { type: it.type, age: 0, hp: it.type === 'wall' ? WALL_HP[0] : 0 };
  return '';
}
export function buildChalk(g) {
  for (const [spot, type] of Object.entries(affordableChalk(g))) place(g, type, spot);
  g.court = courtFor(g);
  erase(g);
}

export function defence(items) {
  const d = { main: 0, cellar: 0, alley: 0 };
  for (const [spot, it] of Object.entries(items)) d[SPOT[spot].route] += CARDS[it.type].cost + it.age * 2;
  return d;
}

// What Daisy believes after a night. `used` counts how often each trap type went off.
export function remember(items, used) {
  const d = defence(items);
  const route = d.main + d.cellar >= d.alley ? 'main' : 'alley';
  // Only floor traps can be hopped, so those are the ones her cats get warned about.
  const trap = Object.entries(used).filter(([k]) => k === 'net' || k === 'swiss').sort((a, b) => b[1] - a[1])[0];
  return { route, trap: trap && trap[1] > 0 ? trap[0] : null, defence: d };
}

// Tonight's groups, bent toward whatever Daisy thinks you leave open.
export function waves(g, reply) {
  const list = copy(NIGHTS[g.night].waves);
  if (g.memory) for (const w of list) if (w.flex) w.route = g.memory.route === 'main' ? 'alley' : 'main';
  // Ripe and Vintage cheese smells good: one extra cat per smelly item on that route.
  for (const [spot, it] of Object.entries(g.items)) {
    if (!it.age) continue;
    const route = SPOT[spot].route === 'alley' ? 'alley' : 'main';
    const w = list.find(x => x.route === route && x.type === 'grunt' && !x.bait);
    if (w) { w.n++; w.bait = true; }
  }
  if (reply) list.push(reply.wave);
  return list.sort((a, b) => a.t - b.t);
}
export const dawnOf = g => NIGHTS[g.night].dawn;
export function routeCounts(list) {
  const c = { main: 0, alley: 0 };
  for (const w of list) c[w.route] += w.n;
  return c;
}

// Daisy answers the plan with one visible move.
export function daisyReply(g) {
  const d = defence(g.items);
  const court = d.main + d.cellar, weak = d.alley <= court ? 'alley' : 'main';
  // Keep the explanation with the decision. A later edit can flip the scores.
  const reason = d.alley === court ? 'Main Street and the Cellar together match the alley. Daisy always breaks a tie by choosing the alley.' :
    'Daisy weighs the cost and age of each defense. ' + (weak === 'alley' ?
      'The alley is weaker than Main Street and the Cellar together.' :
      'Even together, Main Street and the Cellar are weaker than the alley.');
  const place = weak === 'alley' ? 'the side alley' : 'the court';
  if (g.night === 0) return {
    reason, route: weak, wave: { wave: 2, t: 56, type: 'grunt', n: 3, gap: 0.8, route: weak },
    text: `My scout has been round your little town. Three more of my cats will try ${place}.`,
  };
  return {
    reason, route: weak, wave: { wave: 3, t: 78, type: 'grunt', n: 4, gap: 0.6, route: weak },
    text: `You left ${place} soft tonight, Bella. Four more of my cats are going that way.`,
  };
}

// Recount the base waves after an edit. Ripe cheese can move or be picked up,
// but the extra group Daisy already sent stays on its original route.
export function forecast(g, reply) {
  const base = routeCounts(waves(g));
  if (!reply) return { counts: base };
  const counts = routeCounts(waves(g, reply)), { route } = reply;
  return { counts, from: base[route], to: counts[route] };
}

// Suggestions are shortcuts to the ordinary shop and squad orders.
export function responses(g, reply) {
  const alley = reply.route === 'alley', middle = alley && g.night === 1;
  const spot = alley ? (middle ? 'alleyM' : 'alleyS') : 'throat';
  const cards = (middle ? ['net', 'wall'] : ['net']).filter(type => !canPlace(g, type, spot));
  const post = alley ? 'alley' : 'court';
  return { spot, cards, post: g.post !== post && cards.length < 2 ? post : null };
}

// Dawn: pay income and age what survived. `result` comes from Sim.result().
export function dawn(g, result) {
  const income = { base: DAWN_INCOME, netted: result.netted, cellar: Math.floor(result.wheels / 5) }, haul = result.haul || 0;
  const ripened = [];
  const items = {};
  for (const [spot, it] of Object.entries(result.items)) {
    if (it.spent) continue;
    const age = Math.min(2, it.age + 1);
    if (age > it.age) ripened.push({ spot, type: it.type, age });
    items[spot] = { type: it.type, age, hp: it.type === 'wall' ? WALL_HP[age] : 0 };
  }
  const memory = remember(g.items, result.used);
  const next = copy(g);
  next.items = items;
  next.memory = memory;
  next.wheels = result.wheels + income.base + income.netted + income.cellar;
  next.history = [...(g.history || []), { night: g.night, netted: result.netted, chased: result.chased || 0, stolen: result.stolen || 0, recovered: result.recovered || 0, haul, saved: result.wheels, earned: income.base + income.netted + income.cellar }];
  next.night = g.night + 1;
  next.post = 'bella';
  next.court = 'main';
  if (next.night >= NIGHTS.length) next.finished = true;
  else sketch(next);
  return { next, income, ripened, memory };
}

export { copy, SPOTS };
