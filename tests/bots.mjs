// Simple scripted players used by the logic tests.
import { Sim } from '../src/sim.js';
import * as P from '../src/plan.js';
const { hypot, sin, cos } = Math;

const nearestCat = (s, ok = () => true) => s.cats.filter(c => s.hittable(c) && c.z > -17 && ok(c))
  .sort((a, b) => hypot(a.x - s.bella.x, a.z - s.bella.z) - hypot(b.x - s.bella.x, b.z - s.bella.z))[0];
function walk(s, x, z) {              // steer Bella along the street graph
  const b = s.bella;
  if (s.clearLine(b.x, b.z, x, z)) return { x: x - b.x, z: z - b.z };
  let best = null, bd = 1e9;
  for (const n of ['yard', 'yardW', 'alleyN', 'alleyS', 'sqW', 'sq', 'streetS', 'court']) {
    const p = s.path({ x, z }, n);
    if (!p.length) continue;
    const e = p[p.length - 1], d = p.reduce((t, q, i) => i ? t + hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : t, 0) + hypot(e[0] - b.x, e[1] - b.z);
    if (d < bd && s.clearLine(b.x, b.z, e[0], e[1])) { bd = d; best = p; }
  }
  if (!best) return { x: -b.x, z: -b.z };
  const e = best[best.length - 1], n = best[Math.max(0, best.length - 2)];
  const t = hypot(e[0] - b.x, e[1] - b.z) < 1 ? n : e;
  return { x: t[0] - b.x, z: t[1] - b.z };
}
export const BOTS = {
  idle: () => ({}),
  // A young player: stays round the square and mashes the big button.
  kid: s => {
    const c = nearestCat(s, c => c.z > 3) || null, b = s.bella;
    const m = c ? walk(s, c.x, c.z) : walk(s, 0, 11);
    return { x: m.x, z: m.z, attack: Math.floor(s.time * 60) % 20 === 0 };
  },
  // Uses everything, including the Great Move on a crowd.
  good: s => {
    const b = s.bella, k = s.court, frame = Math.floor(s.time * 60);
    const riders = s.cats.filter(c => s.hittable(c) && hypot(c.x, c.z) < 6 && c.type !== 'zoomie').length;
    if (riders >= (s.time > 95 ? 3 : 5)) s.nowBella();
    const wait = k.charges > 0 && k.phase === 'idle' && s.cats.filter(c => s.hittable(c) && c.route === 'main' && c.z < 3 && c.type === 'grunt').length >= 3;
    const c = nearestCat(s, c => c.state === 'haul' || c.carry) || nearestCat(s, c => c.z > (wait ? 5 : -9));
    const m = c ? walk(s, c.x, c.z) : walk(s, 0, 7);
    const d = c ? hypot(c.x - b.x, c.z - b.z) : 99;
    if (s.moving()) return { x: 0, z: 0 };
    const crowd = s.cats.filter(c => s.hittable(c) && hypot(c.x - b.x, c.z - b.z) < 5).length;
    return { x: m.x, z: m.z, attack: d < 3.5 && frame % 14 === 0, bark: d < 6 && crowd >= 2, roll: (d > 2 && d < 7 && crowd >= 2) || (d < 3 && s.cats.some(c => c.attack > 0 && c.attack < 0.3)) };
  },
};
export function play(g, bot, { seed = 7, chalk = true, afterReply, watch } = {}) {
  g = P.copy(g);
  if (chalk) P.buildChalk(g);
  const reply = P.daisyReply(g);
  if (afterReply) afterReply(g, reply);
  const s = new Sim({ items: g.items, court: g.court, post: g.post, wheels: g.wheels, waves: P.waves(g, reply), memory: g.memory, seed, dawn: P.dawnOf(g) });
  let peak = 0;
  while (!s.outcome && s.time < 600) { s.step(BOTS[bot](s)); s.events.length = watch ? s.events.length : 0; if (watch) watch(s); peak = Math.max(peak, s.cats.length); }
  return { sim: s, plan: g, result: s.result(), peak };
}
