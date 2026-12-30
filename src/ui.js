// DOM screens and HUD.
import { CARDS, CATS, SPOTS, SPOT, POSTS, AGES, NIGHTS, NODES, HOME, HAUL_PATH, LAST_LIGHT, WHEEL_MEDAL, NET_HOLD, NET_REARM, SWISS_STUN, GUN_REARM } from './config.js';
import * as P from './plan.js';
import { coverage } from './coverage.js';
import { MOVES, LESSONS } from './moves.js';

export const $ = s => document.querySelector(s);
const ICON = {
  net: '<path d="M4 4h24v24H4zM12 4v24M20 4v24M4 12h24M4 20h24" fill="none" stroke="#ffd24d" stroke-width="2.6"/><g fill="#8a4d2c"><circle cx="4" cy="4" r="3"/><circle cx="28" cy="4" r="3"/><circle cx="4" cy="28" r="3"/><circle cx="28" cy="28" r="3"/></g>',
  wall: '<g fill="#ffb03a" stroke="#6b3210" stroke-width="1.5"><path d="M2 17h13v11H2zM17 17h13v11H17zM2 4h13v11H2zM17 4h13v11H17z"/></g><g fill="#b85a10"><circle cx="8" cy="9" r="2.4"/><circle cx="24" cy="22" r="2.4"/><circle cx="22" cy="9" r="1.6"/><circle cx="10" cy="23" r="1.6"/></g>',
  swiss: '<circle cx="16" cy="16" r="14" fill="#ffd24d" stroke="#6b3210" stroke-width="1.5"/><g fill="#2a1236"><circle cx="16" cy="17" r="4.5"/><circle cx="8" cy="11" r="3"/><circle cx="23" cy="10" r="3.4"/><circle cx="9" cy="22" r="2.6"/><circle cx="23" cy="23" r="2.6"/></g>',
  gouda: '<path d="M6 18L22 6l6 8-16 12z" fill="#ffb03a" stroke="#6b3210" stroke-width="1.5"/><circle cx="11" cy="24" r="6" fill="#e3173d" stroke="#6b3210" stroke-width="1.5"/><circle cx="11" cy="24" r="2" fill="#ffd24d"/>',
};
const svg = k => `<svg viewBox="0 0 32 32" aria-hidden="true">${ICON[k]}</svg>`;
const MARK = {
  paw: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="16" rx="5.5" ry="4.5"/><circle cx="5" cy="10" r="2.4"/><circle cx="9.5" cy="6" r="2.4"/><circle cx="14.5" cy="6" r="2.4"/><circle cx="19" cy="10" r="2.4"/></svg>',
  wheel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#ffc53d"/><circle cx="9" cy="9" r="2.2" fill="#8a4a00"/><circle cx="15" cy="13" r="2.6" fill="#8a4a00"/><circle cx="9" cy="16" r="1.6" fill="#8a4a00"/></svg>',
};
const BUTTON = { swipe: '#bAttack', bark: '#bBark', roll: '#bRoll' };
const ALERTS = ['#call', '#hint', '#haul'];
// A comic burst round a box w by h: walk round its edge and pull every other point outward, by a little and a lot in turn.
const SPIKE = 15;
function burst(w, h) {
  const n = Math.round((w + h) / 26) * 4, at = [];
  for (let i = 0; i < n; i++) {
    let d = (i + 0.5) * 2 * (w + h) / n, x = 0, y; if (d < w) { x = d; y = 0; } else if ((d -= w) < h) { x = w; y = d; } else if ((d -= h) < w) { x = w - d; y = h; } else y = h - (d - w);
    const k = i % 2 ? 0 : i % 4 ? SPIKE * 0.6 : SPIKE; at.push(`${(x + (x / w * 2 - 1) * k).toFixed(1)} ${(y + (y / h * 2 - 1) * k).toFixed(1)}`);
  }
  return `M${at.join('L')}z`;
}
// A medal that was won says what for. One that was not says what it takes, and how close tonight came.
const medal = (on, won, goal = '', got = '') => `<li class="${on ? 'on' : ''}"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14"/><path d="M9 16.5l5 5L23.5 11"/></svg><span>${on ? won : `${goal}<i>${got}</i>`}</span></li>`;
// The blob of cheese that now and then hits the lens. One flat shape and its smear.
const BLOB = (body, edge, shine) => `<svg viewBox="0 0 120 150" aria-hidden="true"><path class="smear" d="M38 20Q60 -34 82 20L78 70H42z" fill="${body}" opacity=".32"/><path d="M60 8C84 4 108 20 110 46C114 72 104 84 101 104C99 118 88 118 87 104C86 96 80 96 78 106C75 132 60 134 58 110C56 98 50 98 47 108C44 122 32 120 32 104C31 88 12 82 10 54C8 26 34 12 60 8z" fill="${body}" stroke="${edge}" stroke-width="4" stroke-linejoin="round"/><path d="M28 48Q32 26 56 24" fill="none" stroke="${shine}" stroke-width="8" stroke-linecap="round"/><circle cx="80" cy="60" r="9" fill="${edge}" opacity=".55"/><circle cx="52" cy="76" r="6" fill="${edge}" opacity=".5"/><circle cx="33" cy="66" r="3.5" fill="${shine}"/></svg>`;
const pct = f => Math.round((f || 0) * 100) + '%';
const wheels = n => `${n} wheel${n === 1 ? '' : 's'}`;
const show = (el, on) => { if (el.hidden === on) el.hidden = !on; };

const EXIT = { main: 'Main Street', cellar: 'Cellar' };
const ITEM = { net: 'net', wall: 'wall', swiss: 'Swiss floor', gouda: 'gun' };
const POST_JOB = {
  bella: 'Follow Bella and help her fight.',
  court: 'Rewind the court once for a second turn.',
  alley: 'Guard the alley and drag dizzy cats to nets.',
  gun: 'Double the gun’s fire rate while they crew it.',
};
const postName = id => POSTS.find(p => p.id === id).name;
const NET_LOCATION = {
  yard: 'in the gate yard', throat: 'at the court entrance', street: 'on Main Street',
  cellarA: 'at the cellar mouth', cellarB: 'at the end of the cellar',
  alleyN: 'at the top of the alley', alleyM: 'in the middle of the alley', alleyS: 'at the foot of the alley',
};
export function bamaPraise(catches) {
  let best, count = 0;
  for (const [spot, n] of catches) if (n > count) { best = spot; count = n; }
  const praise = count ? `Your net ${NET_LOCATION[best]} caught ${count} cat${count === 1 ? '' : 's'}, Bella!` : 'The Great Wheel is safe, Bella!';
  return `${praise} We held the town together!`;
}

// Show what this cheese does at its present age. Only promise a change
// in traffic if making it Fresh would really remove a cat from the forecast.
export function inspectDefense(plan, id) {
  const { type, age } = plan.items[id];
  if (!age) return CARDS[type].blurb;
  const detail = {
    net: `Holds ${NET_HOLD[age]} ordinary cats. Resets in ${NET_REARM[age]} s.`,
    wall: age === 2 ? 'When this wall breaks, three blocks roll back at the cats.' : 'Takes more chewing to break than a Fresh wall.',
    swiss: `Cats pop out dizzy for ${SWISS_STUN[age]} s. Put a net nearby.`,
    gouda: `Ready every ${GUN_REARM[age]} s. Poms on the gun double its rate.`,
  }[type];
  const fresh = P.copy(plan), alley = SPOT[id].route === 'alley', route = alley ? 'alley' : 'main';
  fresh.items[id].age = 0;
  const count = g => P.routeCounts(P.waves(g))[route];
  return count(plan) > count(fresh) ? `${detail} Its smell draws 1 extra cat via ${alley ? 'Alley' : 'Court'}.` : detail;
}

const emptyCellar = (g, chalk) => !['cellarA', 'cellarB'].some(id => g.items[id] || chalk[id]);
function defense(spot, type) {
  const where = { yard: 'Gate', alleyS: 'Alley', gunYard: 'Gate', gunWest: 'West', gunEast: 'East' };
  return `${where[spot] || SPOT[spot].name} ${ITEM[type]}`;
}
function buildList(chalk) {
  const types = Object.values(chalk);
  return Object.keys(CARDS).filter(t => types.includes(t)).map(t => {
    const n = types.filter(k => k === t).length;
    return `${n} ${ITEM[t]}${n === 1 ? '' : 's'}`;
  }).join(' + ') || 'Keep defenses';
}

// After Build, a purchase comes out of the bait Indy left in the stores.
// The one gun is a free move even if the purse happens to match its cost.
export function placementHint(g, type, chalk, extra) {
  const gun = type === 'gouda', post = gun && P.gunSpot(g);
  if (post && g.items[post].age) return 'Tap a square to move free. The gun becomes Fresh again.';
  if (extra.length) {
    const lost = extra.length === 1 ? 'the ' + defense(extra[0], chalk[extra[0]]).toLowerCase() : `${extra.length} proposals`;
    return `Tap a gold spot. An extra ${ITEM[type]} skips ${lost}.`;
  }
  if (!post && g.wheels === CARDS[type].cost) return 'Uses your last wheels. Cats will go straight for the Great Wheel.';
  if (gun) return 'Tap a square. Gold shows clear shots with Bark.';
  if (Object.keys(chalk).length) return Object.values(chalk).some(k => CARDS[k].kind === 'floor') ?
    'Tap a gold spot, even over chalk.' : 'Tap a gold spot to buy.';
  return `Tap a gold spot to buy. ${wheels(g.wheels - CARDS[type].cost)} left.`;
}

// Undo already holds the exact previous plan. Use it to keep the receipt and
// both map highlights in step, even after opening Orders and coming back.
function lastChange(before, g, fix) {
  if (!before) return { text: '', skipped: [] };
  const added = Object.keys(g.items).find(s => !before.items[s]);
  const removed = Object.keys(before.items).find(s => !g.items[s]);
  const skipped = P.displacedChalk(before, g), exit = EXIT[P.courtFor(g)];
  let text;
  if (added) {
    const item = defense(added, g.items[added].type);
    text = removed ? `${item} moved. It’s Fresh again.` : `${item} placed.`;
    if (fix && !removed) {
      const effects = { net: 'Only nets keep cats caught.', wall: 'A wall buys time for a net to reset.', swiss: 'Cats pop back out dizzy.', gouda: 'Bark to aim the gun at a group.' };
      text += ' ' + effects[g.items[added].type];
    }
    if (!removed && !g.wheels) text += ' No bait left. Cats go straight for the Great Wheel.';
    if (skipped.length) {
      const lost = skipped.length === 1 ? defense(skipped[0], before.chalk[skipped[0]]) : `${skipped.length} chalk marks`;
      const reserve = P.budget(g).left > P.CHALK_RESERVE ? `at least ${P.CHALK_RESERVE}` : P.CHALK_RESERVE;
      const reason = g.wheels >= P.CHALK_RESERVE ? ` to keep ${reserve} in stores` : '. The stores are low';
      text += ` ${lost} skipped${reason}.`;
    }
  } else if (removed) {
    text = `${defense(removed, before.items[removed].type)} picked up. ${wheels(g.wheels - before.wheels)} refunded.`;
  } else if (before.post !== g.post) {
    text = `Poms · ${postName(g.post)}. ${squadJob(g)}`;
  } else if (before.courtSet !== g.courtSet || before.court !== g.court) {
    const path = g.court === 'main' ? 'Cats head toward the Great Wheel.' :
      emptyCellar(g, g.chalk) ? 'The empty Cellar only fools three cats. Turn the court before others climb over!' : 'Cats turn into the dead end.';
    text = fix ? `Court opened to ${exit}. ${path}` : `${exit} confirmed. Erasing chalk will keep this exit.`;
  } else {
    text = `Chalk erased. Paid defenses stay. ${exit} ${P.courtFor(before) === P.courtFor(g) ? 'stays open' : 'reopens'}.`;
  }
  return { text, added, removed, skipped };
}
function squadJob(g) {
  if (g.post === 'gun' && !P.gunSpot(g) && !Object.values(P.affordableChalk(g)).includes('gouda')) return 'No gun planned. The Poms hold the gate yard.';
  return POST_JOB[g.post];
}

// Both the move labels and the lesson protect the same crown-to-feet span.
function projectBella(view, b) {
  const feet = view.project(b.x, 0, b.z), head = view.project(b.x, 3.2, b.z);
  const r = Math.max(38, Math.abs(feet.y - head.y) * 0.52);
  const box = { l: Math.min(feet.x, head.x) - r, r: Math.max(feet.x, head.x) + r,
    t: Math.min(head.y, feet.y) - 8, b: Math.max(head.y, feet.y) + 8 };
  return { feet, head, box };
}

// Prefer Indy's hint slot. If someone is already there, try the edges of
// the occupied rectangles instead of scanning every pixel of the screen.
export function lessonAt({ w, h }, safe, { left, top, width, height, boxes }, bella) {
  const x0 = safe.l + 8, x1 = w - safe.r - width - 8, y0 = safe.t + 6, y1 = h - safe.b - height - 6;
  const clear = (l, t, r) => l >= r.r + 5 || l + width <= r.l - 5 || t >= r.b + 5 || t + height <= r.t - 5;
  const fits = (l, t) => l >= x0 && l <= x1 && t >= y0 && t <= y1 && clear(l, t, bella) && boxes.every(r => clear(l, t, r));
  if (fits(left, top)) return { l: left, t: top };
  const xs = [left, x0, x1], ys = [top, y0, y1];
  for (const r of [...boxes, bella]) {
    xs.push(Math.ceil(r.r + 6), Math.floor(r.l - width - 6));
    ys.push(Math.ceil(r.b + 6), Math.floor(r.t - height - 6));
  }
  let best = null, distance = Infinity;
  for (const l of xs) for (const t of ys) {
    const d = Math.abs(l - left) + Math.abs(t - top);
    if (d < distance && fits(l, t)) { best = { l, t }; distance = d; }
  }
  return best;
}

export class UI {
  constructor(view, on) {
    this.view = view; this.on = on; this.card = null; this.moving = null; this.sel = null;
    $('#legend').innerHTML = `<span class="chalk">${svg('net')}Indy’s chalk · proposed</span><span>${svg('wall')}Built · Fresh → Ripe → Vintage</span>`;
    $('#cards').innerHTML = Object.entries(CARDS).map(([k, c]) =>
      `<button data-card="${k}">${svg(k)}<span>${c.short}</span><b></b><small>${c.effect}</small><span class="detail">${c.blurb}</span></button>`
    ).join('');
    $('#posts').innerHTML = POSTS.map(p => `<button data-v="${p.id}">${p.name}</button>`).join('');
    $('#cards').onclick = e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      this.closePop(); this.moving = null; this.card = this.card === b.dataset.card ? null : b.dataset.card;
      on.sound('ui'); this.tip(); this.refresh();
    };
    $('#responses').onclick = e => {
      const b = e.target.closest('button');
      if (!b || !this.fix || this.edited) return;
      if (b.dataset.buy) on.place(b.dataset.buy, this.options.spot);
      else on.post(this.options.post);
    };
    $('#court').onclick = e => { const b = e.target.closest('button'); if (b) on.court(b.dataset.v); };
    $('#posts').onclick = e => { const b = e.target.closest('button'); if (b) on.post(b.dataset.v); };
    $('#orders').onclick = () => {
      this.closePop(); this.card = this.moving = null;
      this.orders($('#commands').hidden); this.tip(); this.refresh(); on.sound('ui');
    };
    $('#wheelGuide').onclick = () => {
      const trace = $('#wheelGuide').getAttribute('aria-pressed') !== 'true';
      this.closePop(); this.card = this.moving = null; this.refresh();
      $('#wheelGuide').setAttribute('aria-pressed', trace); on.sound('ui');
      this.tip(trace ? 'Only the alley is wide enough to haul the Great Wheel out. Stop the pullers before they reach the gate!' : '');
    };
    $('#undo').onclick = on.undo; $('#erase').onclick = on.erase; $('#ready').onclick = on.ready; $('#go').onclick = on.go; $('#fix').onclick = on.fix;
    $('#popMove').onclick = () => { this.moving = this.sel; this.card = null; this.closePop(); this.orders(false); this.tip(); this.refresh(); };
    $('#popSell').onclick = () => { const s = this.sel; this.closePop(); on.sell(s); };
    $('#popClose').onclick = () => { this.closePop(); this.refresh(); this.tip(); on.sound('ui'); };
    this.spots = SPOTS.map(s => { const b = document.createElement('button'); b.dataset.spot = s.id; b.dataset.kind = s.kind; b.onclick = () => this.tapSpot(s.id); $('#spots').append(b); return { s, b }; });
    this.names = [0, 1].map(() => { const el = document.createElement('b'); el.hidden = true; el.innerHTML = '<svg><path/></svg><span></span>'; $('#names').append(el); return { el, until: 0, box: null }; });
    this.edges = [0, 1, 2].map(() => { const d = document.createElement('div'); d.hidden = true; d.innerHTML = '<i></i><span></span>'; $('#edges').append(d); return d; });
    $('#winded').innerHTML = '<i></i>'.repeat(6);
    this.pops = [0, 1, 2, 3].map(() => { const d = document.createElement('b'); d.hidden = true; $('#pops').append(d); return { d, until: 0 }; });
    // The letters travel inside style.css, and a browser unpacks them only when they are first used. Ask now, then have the HUD measured again (main.js does that on a resize), so nothing is ever placed by the size of a stand-in.
    if (document.fonts?.load) Promise.all(['Display', 'Text'].map(f => document.fonts.load(`700 16px "Cheeseville ${f}"`))).then(() => dispatchEvent(new Event('resize')), () => { /* the stand-ins will do */ });
    this.press();
  }
  // A button on the pad gives under a thumb, and under its key too. A class does it because these buttons stop the tap from scrolling, and then a phone does not always count them as :active.
  press() {
    const KEYS = { KeyJ: '#bAttack', KeyK: '#bBark', Space: '#bRoll', KeyL: '#bSquad', KeyE: '#bNow' }, held = new Map(), up = by => { held.get(by)?.classList.remove('down'); held.delete(by); };
    const down = (by, el) => { up(by); held.set(by, el); el.classList.add('down'); };
    for (const b of $('#pad').querySelectorAll('button')) b.addEventListener('pointerdown', e => down(e.pointerId, b));
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => up(e.pointerId));
    addEventListener('keydown', e => { if (KEYS[e.code] && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) down(e.code, $(KEYS[e.code])); }); addEventListener('keyup', e => up(e.code)); addEventListener('blur', () => { for (const by of [...held.keys()]) up(by); });
  }
  tip(t) {
    if (!t && this.sel) t = inspectDefense(this.plan, this.sel);
    if (!t && this.card) t = CARDS[this.card].blurb;
    if (!t && this.moving) t = 'Tap a gold spot to move for free. The cheese becomes Fresh again. Tap its old spot to cancel.';
    if (!t && !$('#commands').hidden) {
      const action = matchMedia('(pointer: coarse)').matches ? 'tap Indy twice' : 'press E twice';
      t = `In combat, ${action} to turn the court and spring ready traps near cats.`;
    }
    const memory = !t && this.plan?.memory && !this.before && !this.reply;
    show($('#belief'), !!memory); show($('#tip'), !memory);
    $('#tip').textContent = t || this.defaultTip || '';
  }
  orders(open) {
    show($('#commands'), open); show($('#equipment'), !open);
    $('#orders').setAttribute('aria-expanded', open);
    $('#plan .scroll').scrollTop = 0;
  }
  closePop() {
    this.sel = null; show($('#pop'), false);
    show($('#equipment'), $('#commands').hidden);
  }
  clearSelection() { this.card = this.moving = null; this.closePop(); }
  tapSpot(id) {
    const g = this.plan, it = g.items[id];
    if (this.moving) {
      if (this.moving !== id) return this.on.move(this.moving, id);
      this.clearSelection(); this.refresh(); this.tip(); return;
    }
    if (it) {
      if (this.sel === id) { this.closePop(); this.refresh(); this.tip(); return; }
      this.card = null; this.sel = id; this.orders(false);
      const c = CARDS[it.type];
      $('#popName').textContent = `${SPOT[id].name} · ${AGES[it.age]} ${c.name}`;
      $('#popInfo').textContent = this.fix ? 'Moving resets age to Fresh. Pick up gives a full refund but uses your only change. You can’t replace it tonight.' :
        'Cheese ages from Fresh to Ripe to Vintage. Moving resets it to Fresh. Pick up for a full refund.';
      $('#popSell').textContent = `Pick up (+${c.cost})`;
      show($('#equipment'), false); show($('#pop'), true); this.refresh(); this.tip(); return;
    }
    this.closePop();
    if (this.card) return this.on.place(this.card, id);
    if (this.chalk[id]) return this.on.place(this.chalk[id], id);
    if (this.fix && id === this.options.spot && this.options.cards.length) {
      this.orders(false); this.refresh();
      return this.tip(`${SPOT[id].name}. Use the pink offer to build here, or choose another card.`);
    }
    this.refresh();
    this.tip(SPOT[id].kind === 'cannon' ? 'A square cannon post. Pick the Gouda Gun first.' : `${SPOT[id].name}. Pick a card first, then tap a gold spot.`);
  }
  // A plan refresh follows an edit or a phase change. Inspecting a card only
  // refreshes the controls, leaving the last change and the Undo stack intact.
  showPlan(state) {
    Object.assign(this, state);
    const g = this.plan, { now, spend, left } = P.budget(g, this.chalk);
    this.change = lastChange(this.before, g, this.fix);
    $('#planTitle').textContent = NIGHTS[g.night].title;
    $('#purse').innerHTML = `<b>${now}</b> now · <b>${spend}</b> to build · <b>${left}</b> left`;
    $('#purse').setAttribute('aria-label', `${wheels(now)} now, ${spend} to build, ${left} left`);
    const { counts } = this.forecast;
    $('#viaCourt').textContent = `${counts.main} via Court`;
    $('#viaAlley').textContent = `${counts.alley} via Alley`;
    $('#plan').classList.toggle('locked', this.edited);
    show($('#objective'), !this.fix && !g.memory);
    show($('#goals'), !!g.memory && !this.fix);
    if (g.memory) {
      const { route, trap } = g.memory;
      const strong = route === 'main' ? 'court' : 'alley';
      const jump = trap === 'net' ? 'Nets were used most. Every third new cat tries to hop one anywhere in town.' :
        trap === 'swiss' ? 'Swiss floors were used most. Every third new cat tries to hop one anywhere in town.' : '';
      $('#belief').innerHTML = `Flexible groups avoid the better-guarded ${strong}.<br>${jump}`;
      $('#goals').innerHTML = `Win by keeping the <strong>Great Wheel</strong> until dawn.<br><strong>Bonus medals</strong> · Catch ${NIGHTS[g.night].goal} cats · Wheel travel under ${pct(WHEEL_MEDAL)}`;
    }
    show($('#warning'), !!this.reply);
    this.options = this.reply ? P.responses(g, this.reply) : null;
    $('#viaCourt').classList.toggle('threat', this.reply?.route === 'main');
    $('#viaAlley').classList.toggle('threat', this.reply?.route === 'alley');
    if (this.reply) this.daisy();
    const exit = EXIT[P.courtFor(g)], undoCourt = !g.courtSet && g.chalkCourt && g.chalkCourt !== g.court;
    show($('#erase'), !this.fix && (!!undoCourt || Object.keys(g.chalk).length > 0));
    $('#erase small').textContent = undoCourt ? `Reopens ${EXIT[g.court]}` : `Keeps ${exit}`;
    $('#undo').disabled = !this.before;
    $('#ready').textContent = this.fix ? 'Start night' : 'Build plan';
    $('#summary').innerHTML = `${buildList(this.chalk)} · Open ${exit}<small>Daisy answers next</small>`;
    this.defaultTip = this.change.text || this.planTip(spend);
    this.tip(); this.refresh();
  }
  daisy() {
    const { wave, route, text } = this.reply, { from, to } = this.forecast;
    const { cards, spot, post } = this.options, g = this.plan;
    const side = route === 'alley' ? 'Alley' : 'Court';
    $('#replyText').textContent = text;
    $('#reason').textContent = this.reply.reason;
    $('#waveChange').textContent = `Wave ${wave.wave} · ${side} ${from} → ${to} · +${wave.n} cats`;
    $('#allowance').textContent = this.fix ? (this.edited ? 'Change used' : '1 change left') : '';
    const location = SPOT[spot].name;
    const buy = cards.map(k => {
      const c = CARDS[k], title = `${c.short} · ${c.cost}, leaves ${g.wheels - c.cost}`;
      return `<button data-buy="${k}">${title}<small>${location} · ${k === 'wall' ? 'delay' : 'catch'}</small></button>`;
    });
    if (post) {
      const trade = { court: 'No rewind while away', gun: 'Leave cannon duty', bella: 'Leave Bella’s side', alley: 'Leave alley duty' };
      buy.push(`<button data-send="${post}">Poms to ${postName(post)} · Free<small>${trade[g.post]}</small></button>`);
    }
    $('#responses').innerHTML = buy.join('');
    const built = g.items[spot], cover = built ? `${defense(spot, built.type)} already built.` : `${location} is open.`;
    const offer = cards.length === 2 ? 'Add a net for catches or a wall for delay.' :
      cards.length ? `A net costs ${wheels(CARDS.net.cost)} and leaves ${g.wheels - CARDS.net.cost}.` :
      post ? `Send the Poms to the ${post} for free.` : 'Keep your plan or make one change.';
    const heavy = cards.length === 2 && P.waves(g).find(w => w.route === route && w.type === 'chonk' && w.wave < wave.wave && w.n > 1);
    $('#advice').textContent = heavy ?
      `Wave ${heavy.wave} brings ${heavy.n} Big Chonks first. In the middle of the alley, add a net for catches or a wall for delay.` :
      `${cover} ${offer}`;
  }
  planTip(spend) {
    if (this.fix && this.options.cards.length === 2) return `A Big Chonk takes ${CATS.chonk.weight} spaces in a net. If he smashes a wall, he has to sit and rest.`;
    if (this.fix) return this.options.post && this.plan.post === 'court' ?
      'Send the Poms away from the court and you lose the rewind while they’re gone.' :
      'Pick a card or tap a built defense. You can also start without a change.';
    if (spend) return `Tap chalk to buy. Pick a card first to replace it.\nIndy saves ${P.CHALK_RESERVE} wheels as bait. You can spend them.`;
    if (!Object.values(this.plan.items).some(i => i.type === 'net')) return 'No nets yet. Chased cats return. Pick Net, then tap a gold spot.';
    return 'Pick a card, then tap a gold spot. Tap built cheese to move it or get a full refund.';
  }
  refresh() {
    const g = this.plan; if (!g) return;
    const lock = this.fix && this.edited, gun = P.gunSpot(g);
    $('#wheelGuide').setAttribute('aria-pressed', false);
    $('#wheelGuide').disabled = $('#orders').disabled = lock;
    for (const b of $('#cards').children) {
      const k = b.dataset.card, c = CARDS[k], moves = c.only && gun;
      b.classList.toggle('on', k === this.card); b.setAttribute('aria-pressed', k === this.card);
      b.disabled = lock || (!moves && c.cost > g.wheels);
      b.querySelector('b').textContent = moves ? 'Move free' : c.cost;
      b.classList.toggle('free', !!moves);
      b.setAttribute('aria-label', `${c.name}, ${moves ? 'move free' : wheels(c.cost)}. ${c.effect}.`);
    }
    this.refreshOrders(lock);
    const extra = this.card ? P.previewExtra(g, this.card) : [];
    const picking = !!(this.card || this.moving), offers = this.fix && !lock && !picking && !!$('#responses').childElementCount;
    show($('#legend'), !picking && !offers); show($('#placement'), picking);
    show($('#legend .chalk'), Object.keys(this.chalk).length > 0);
    show($('#responses'), offers);
    if (this.card) $('#placement').textContent = placementHint(g, this.card, this.chalk, extra);
    else if (this.moving) $('#placement').textContent = g.items[this.moving].type === 'gouda' ?
      'Tap a square. Gold shows clear shots with Bark.' : 'Choose a gold spot for the move.';
    const move = this.moving || (this.card === 'gouda' && gun);
    for (const { s, b } of this.spots) {
      const id = s.id, it = g.items[id], ch = this.chalk[id];
      const fits = this.moving ? !P.canMove(g, this.moving, id) : this.card && !P.canPlace(g, this.card, id);
      const risk = extra.includes(id), showChange = !this.card && !this.moving;
      const skipped = showChange && this.change.skipped.includes(id), added = showChange && this.change.added === id;
      const target = !lock && showChange && this.options?.spot === id && this.options.cards.length;
      b.className = [it ? 'has' : ch ? 'chalk' : '', fits && 'fit', (this.sel === id || this.moving === id) && 'sel',
        risk && 'risk', added && 'added', skipped && 'skipped', target && 'target'].filter(Boolean).join(' ');
      b.disabled = lock;
      const mark = it ? `<small class="age${it.age}">${AGES[it.age]}</small>` : skipped ? '<small>Skipped</small>' : risk ? '<small>At risk</small>' : '';
      b.innerHTML = `<span class="token">${it || ch ? svg(it?.type || ch) : ''}</span>${mark}`;
      const label = it ? `${AGES[it.age]} ${CARDS[it.type].name}` :
        fits && move ? `move ${CARDS[g.items[move].type].name} here for free` :
        fits ? `buy ${CARDS[this.card].name} for ${wheels(CARDS[this.card].cost)}` :
        ch ? `Indy’s chalk ${CARDS[ch].name}, buy for ${wheels(CARDS[ch].cost)}` : 'empty';
      b.setAttribute('aria-label', `${s.name}, ${label}${skipped ? ', proposal skipped' : ''}${target ? ', suggested spot' : ''}`);
    }
    this.showCoverage();
  }
  showCoverage() {
    const v = this.view, el = $('#coverage'), focus = this.sel || this.moving;
    const type = this.card || this.plan?.items[focus]?.type;
    if (!type || v.blend < 1) { if (el.childElementCount) el.replaceChildren(); return; }
    el.dataset.type = type;
    const court = P.courtFor(this.plan);
    const targets = this.spots.filter(({ s, b }) => this.sel ? s.id === this.sel : b.classList.contains('fit'));
    el.innerHTML = targets.map(({ s }) => {
      const points = coverage(s, type, court).map(([x, z]) => {
        const p = v.project(x, 0.3, z);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      });
      return `<polygon data-for="${s.id}" points="${points.join(' ')}"/>`;
    }).join('');
  }
  refreshOrders(lock) {
    const g = this.plan, open = P.courtFor(g), drawn = !g.courtSet && g.chalkCourt;
    $('#orders').innerHTML = $('#commands').hidden ? `Orders · ${EXIT[open]} · <span>${postName(g.post)}</span>` : 'Back to defenses';
    for (const b of $('#court').children) {
      const v = b.dataset.v;
      b.classList.toggle('on', v === open); b.setAttribute('aria-pressed', v === open); b.disabled = lock;
      b.lastElementChild.textContent = v === drawn ? 'Indy’s pick' : '';
    }
    for (const b of $('#posts').children) {
      const selected = b.dataset.v === g.post;
      b.classList.toggle('on', selected); b.setAttribute('aria-pressed', selected); b.disabled = lock;
    }
    const empty = emptyCellar(g, this.chalk);
    $('#courtNote').classList.toggle('warning', empty);
    $('#courtNote').textContent = empty ? 'Empty Cellar! After 3 cats, others can climb over.' :
      'Main Street leads to the Wheel. Cellar is a dead end.';
    $('#postNote').textContent = squadJob(g);
  }
  placeSpots() {
    const v = this.view, { min, max, abs, sign } = Math;
    // Once overhead the camera is stationary until the map window changes.
    if (v.blend < 1 || this.mapSize === v.size) return;
    this.mapSize = v.size; $('#townPlan').style.visibility = '';
    const { l, t, b } = v.inset, bottom = v.size.h - b;
    const at = this.spots.map(({ s }) => v.project(s.x, 0.3, s.z));
    const point = Object.fromEntries(this.spots.map(({ s }, i) => [s.id, at[i]]));
    const put = (el, x, y) => { el.style.left = x + 'px'; el.style.top = y + 'px'; };
    // On a short map even three neighboring 44 px targets must remain distinct.
    for (let pass = 0; pass < 8; pass++) {
      point.yard.y = max(t + 40, point.yard.y);
      for (const [i, p] of at.entries()) for (const q of at.slice(i + 1)) {
        const axis = abs(p.x - q.x) > abs(p.y - q.y) ? 'x' : 'y', gap = p[axis] - q[axis];
        if (abs(gap) < 46) {
          const shift = sign(gap) * (46 - abs(gap)) / 2;
          p[axis] += shift; q[axis] -= shift;
        }
      }
    }
    for (const [i, spot] of this.spots.entries()) put(spot.b, at[i].x, at[i].y);
    const project = ([x, z]) => v.project(x, 0, z), gate = project(NODES.gate), wheel = project(HOME);
    const alley = point.alleyM, spread = max(83, (gate.x - alley.x) * 0.74);
    put($('#gate'), gate.x, max(t, gate.y - 24));
    const y = min(gate.y, point.gunYard.y - 39);
    put($('#viaAlley'), max(l + 51 + $('#viaAlley').offsetWidth / 2, gate.x - spread), y);
    put($('#viaCourt'), gate.x + spread, y);
    const marker = $('#escape'), signWidth = marker.offsetWidth, side = alley.x - l >= 26 + signWidth ? -1 : 1;
    marker.classList.toggle('west', side < 0);
    put(marker, alley.x + side * (26 + signWidth / 2), alley.y);
    put($('#wheelGuide'), wheel.x, wheel.y);
    $('#greatWheel').style.top = min(bottom - 5 - wheel.y, 34) + 'px';
    const trail = HAUL_PATH.map(p => { const q = project(p); return `${q.x},${q.y}`; }).join(' ');
    for (const line of $('#escapeTrail').children) line.setAttribute('points', trail);
    this.showCoverage();
  }

  // A move's name in a comic burst. It stays put once shown: beside Bella on the side she is not hitting, or else in the nearest
  // place that is clear of the buttons and everything else on screen and hides as little of her as possible.
  name(k, sim, now) {
    const v = this.view, b = sim.bella, n = this.names.find(q => q.until <= now) || this.names[0], el = n.el, { sin, cos, min, max, abs } = Math; n.until = 0;
    el.className = k; el.lastElementChild.textContent = MOVES[k].shout; show(el, true);
    const bw = el.offsetWidth, bh = el.offsetHeight, w = bw / 2 + SPIKE + 2, h = bh / 2 + bw * 0.044 + SPIKE + 2; el.querySelector('path').setAttribute('d', burst(bw, bh));
    const { feet, head } = projectBella(v, b), hit = v.project(b.x + sin(b.face) * 2, 0, b.z + cos(b.face) * 2), s = v.safe || { l: 0, r: 0, t: 0, b: 0 }, left = s.l + w, right = v.size.w - s.r - w, foot = v.size.h - s.b - h;
    const boxes = [...(v.hudBoxes || []), ...['#call', '#hint', '#haul', '#lesson', '#shout'].map(q => this.boxOf(q)), ...this.names.map(q => q.until > now && q.box)].filter(Boolean);
    const wantX = max(left, min(right, feet.x)), wantY = hit.y < feet.y - 12 ? feet.y + h + 4 : head.y - h; let best = { x: wantX, y: max(s.t + h, min(foot, wantY)), cost: Infinity };
    for (const x of [wantX, ...boxes.flatMap(r => [r.l - w, r.r + w])]) if (x >= left && x <= right) for (let y = s.t + h; y <= foot; y += 4) {
      const hides = abs(x - feet.x) < w + 30 ? max(0, min(y + h, feet.y) - max(y - h, head.y)) : 0, covers = boxes.reduce((n, r) => n + max(0, min(x + w, r.r) - max(x - w, r.l)) * max(0, min(y + h, r.b) - max(y - h, r.t)), 0), cost = abs(x - wantX) + abs(y - wantY) + hides * 4 + covers * 1e4;       // a short screen may have no clear place at all, and then the clearest will do
      if (cost < best.cost) best = { x, y, cost };
    }
    n.box = { l: best.x - w, r: best.x + w, t: best.y - h, b: best.y + h }; n.until = now + 1.4; el.style.left = best.x + 'px'; el.style.top = best.y + 'px'; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  }
  // Only the copy and glow wait for a new step. Bella can move under an
  // existing prompt, and a resize or a call can change the free space.
  lesson(l, touch, hide, sim) {
    const k = hide ? null : l.move, shown = k && `${k}${l.learned}`;
    if (!k && this.taught === shown) return;
    const el = $('#lesson');
    if (this.taught !== shown) {
      this.taught = shown; this.boxes = this.lessonRoom = null;
      for (const m of LESSONS) $(BUTTON[m]).classList.toggle('teach', m === k && !l.learned);
      show(el, !!k);
      if (k) {
        const m = MOVES[k];
        el.classList.toggle('done', l.learned);
        el.querySelector('b').innerHTML = l.learned ? 'Nice!' : touch ? `Tap ${m.name}` : `Press <kbd>${m.key}</kbd> for ${m.name}`;
        if (!l.learned || el.dataset.move !== k) {
          el.dataset.move = k; el.querySelector('i').innerHTML = $(`${BUTTON[k]} svg`).outerHTML;
          el.querySelector('p').textContent = m.does;
          el.querySelector('small').textContent = `${l.step + 1} of ${LESSONS.length}`;
          for (const a of [el, el.querySelector('i')]) { a.style.animation = 'none'; void a.offsetWidth; a.style.animation = ''; }
        }
      }
    }
    if (!k) return;
    const v = this.view, up = ALERTS.map(q => $(q).hidden).join();
    if (this.lessonRoom?.size !== v.size || this.lessonRoom.up !== up) {
      const slot = this.boxOf('#talk'), boxes = [...v.hudBoxes, ...ALERTS.map(q => this.boxOf(q)).filter(Boolean)];
      this.lessonRoom = { size: v.size, up, boxes, left: slot.l, top: slot.t, width: el.offsetWidth, height: el.offsetHeight };
    }
    const place = lessonAt(v.size, v.safe, this.lessonRoom, projectBella(v, sim.bella).box);
    if (!place) {
      if (!el.style.visibility) { el.style.visibility = 'hidden'; this.boxes = null; }
    } else if (el.style.visibility || this.lessonX !== place.l || this.lessonY !== place.t) {
      this.lessonX = place.l; this.lessonY = place.t; this.boxes = null;
      el.style.visibility = ''; el.style.left = place.l + 'px'; el.style.top = place.t + 'px';
    }
  }
  // ---------- night ----------
  hud(sim, now) {
    const b = sim.bella;
    const tired = b.maxPluck - b.pluck, meter = $('#winded');
    [...meter.children].forEach((el, i) => el.style.setProperty('--f', Math.max(0, Math.min(1, tired - i)) * 100 + '%')); meter.setAttribute('aria-label', `Winded ${Math.round(tired)} of ${b.maxPluck}`);
    this.sky(sim);
    this.count('#wheels', sim.wheels, sim.wheels === 1 ? 'wheel' : 'wheels'); this.count('#nightInfo', sim.stats.netted, 'caught'); $('#waveInfo').textContent = `Wave ${sim.wave} of ${sim.waveCount}`;
    if (this.callUntil > now) { const y = this.view.yaw, dx = this.callAt.x - b.x, dz = this.callAt.z - b.z; $('#callDir').style.transform = `rotate(${Math.atan2(dx * Math.sin(y) + dz * Math.cos(y), dx * Math.cos(y) - dz * Math.sin(y))}rad)`; }
    const g = sim.great; show($('#haul'), g.s > 0.5 && !(this.shoutUntil > now)); $('#haul b').style.width = Math.round((g.frac || 0) * 400) / 4 + '%'; $('#haul p').textContent = g.moving ? this.pullers(sim) : 'The Great Wheel is rolling home';
    const k = sim.court, n = $('#bNow'), riders = sim.cats.filter(c => sim.hittable(c) && Math.hypot(c.x, c.z) < 6).length;
    n.classList.toggle('used', k.charges < 1); n.classList.toggle('lit', k.charges > 0 && riders >= 3); n.classList.toggle('tapped', this.tapUntil > now); n.lastElementChild.textContent = k.charges < 1 ? 'Used' : this.tapUntil > now ? 'Again!' : 'Tap twice';
    $('#bSquad span').textContent = sim.squad.mode === 'follow' ? 'With me' : { guarding: 'Holding', crewing: 'Crewing', repairing: 'Repairing', rewinding: 'Rewinding' }[sim.squad.job] || 'Holding';
    this.rest('#bBark', b.barkCool); this.rest('#bRoll', b.rollCool);
    const parry = !!sim.parryTarget();
    if (parry !== this.parryReady) {
      this.parryReady = parry;
      $('#bBark').classList.toggle('parry', parry);
      $('#bBark span').textContent = parry ? 'Parry!' : MOVES.bark.name;
    }
    const put = [];
    for (const p of this.pops) {
      const on = p.until > now; show(p.d, on); if (!on) continue;
      const q = this.view.project(p.x, 1.6, p.z), x = Math.min(this.view.size.w - 66, Math.max(66, q.x)); let y = Math.max(120, q.y);
      while (put.some(o => Math.abs(o.x - x) < 130 && Math.abs(o.y - y) < 28)) y += 30;       // two nets at once stack up instead of overlapping
      put.push({ x, y }); p.d.style.left = x + 'px'; p.d.style.top = y + 'px';
    }
    for (const n of this.names) show(n.el, n.until > now);
    show($('#call'), this.callUntil > now); show($('#shout'), this.shoutUntil > now); show($('#hint'), this.hintUntil > now);
  }
  // A number and its word, with the number set larger. Only written when it changes.
  count(id, n, word) { const el = $(id), said = `${n} ${word}`; if (el.textContent !== said) el.innerHTML = `<em>${n}</em> ${word}`; }
  // A move that needs a rest: the dark sweeps off its button like the hand of a clock. It moves in 40 steps, so the button is only painted again when it looks different.
  rest(id, left) {
    const r = (this.rests ||= {})[id] ||= { full: 0, k: 0 }; if (left > r.full || left <= 0) r.full = left; const k = left > 0 ? Math.ceil(left / r.full * 40) / 40 : 0; if (k === r.k) return;
    r.k = k; const el = $(id); el.style.setProperty('--k', k); el.classList.toggle('cool', k > 0);
  }
  // The strip of sky: the moon crosses it, a cat's face shows when each wave comes, and the right end is dawn.
  newSky(sim) {
    const first = {}; for (const w of sim.waves) { const k = w.wave || 1; first[k] = Math.min(first[k] ?? 1e9, w.t); }
    $('#track').innerHTML = Object.values(first).map(t => `<i class="eyes" style="left:${t / sim.dawnAt * 100}%"></i>`).join('') + '<i class="moon"></i>'; this.moon = $('#track .moon'); this.skyAt = this.moonAt = -1; this.eyes = Object.values(first).map((t, i) => ({ t, el: $('#track').children[i] }));
  }
  sky(sim) {
    const f = Math.min(1, sim.time / sim.dawnAt), left = Math.max(0, Math.ceil(sim.dawnAt - sim.time)), step = Math.round(f * 2000);
    if (step !== this.moonAt) { this.moonAt = step; this.moon.style.left = step / 20 + '%'; this.moon.style.transform = `translate(-50%,${-50 - Math.sin(f * Math.PI) * 20}%)`; }      // an eighth of a pixel at a time on a phone
    if (left === this.skyAt) return; this.skyAt = left; $('#track').style.setProperty('--f', (f * 100).toFixed(1) + '%'); for (const { t, el } of this.eyes) el.classList.toggle('past', sim.time > t + 1);      // the light behind the moon, and waves already here
    const m = Math.floor(left / 60), s = String(left % 60).padStart(2, '0'), el = $('#sky'); $('#dawnIn').textContent = left ? `Dawn ${m}:${s}` : 'Dawn!';
    el.classList.toggle('light', left <= LAST_LIGHT); if (left % 10 === 0 || !left) el.setAttribute('aria-label', left ? `Dawn in ${m} minutes ${s} seconds` : 'Dawn');
  }
  pop(text, x, z, now) { const p = this.pops.find(q => q.until <= now) || this.pops[0]; Object.assign(p, { x, z, until: now + 1.3 }); p.d.textContent = text; p.d.style.animation = 'none'; void p.d.offsetWidth; p.d.style.animation = ''; }
  pullers(sim) { const n = sim.cats.filter(c => c.state === 'haul').length; return n < 2 ? 'A cat has the Great Wheel!' : `${n} cats have the Great Wheel!`; }
  shout(text, now, s = 1.2) { $('#shout p').textContent = text; this.shoutUntil = now + s; }
  call(e, now) { $('#call p').textContent = e.text; $('#callDir').hidden = e.x === null; this.callAt = e; this.boxes = this.lessonRoom = null; this.callUntil = now + 2.8; }
  hint(text, now, s = 5, urgent = true) { this.urgentHint = urgent; $('#hint p').textContent = text; this.boxes = this.lessonRoom = null; this.hintUntil = now + s; }
  // Cheese on the lens: it lands off to one side, clear of Bella and the buttons, and slides away.
  lens(mozz) {
    const el = $('#lens'); el.innerHTML = mozz ? BLOB('#fff0c8', '#dcae6c', '#ffffff') : BLOB('#ffb52e', '#c9680c', '#ffe9a8');
    // To one side of Bella, and clear of the words and the map: below them on a tall screen, between them on a wide one.
    const { w, h } = this.view.size, left = Math.random() < 0.5, some = Math.random() * 7; el.style.left = some + (h > w ? left ? 17 : 75 : left ? 32 : 61) + '%'; el.style.top = Math.random() * 6 + (h > w ? 34 : 37) + '%'; show(el, true); clearTimeout(this.lensOff); this.lensOff = setTimeout(() => show(el, false), 2900);
  }
  // Where a pop-up sits on screen, measured once each time it changes.
  boxOf(id) { const el = $(id); if (el.hidden || el.style.visibility === 'hidden') return null; const r = el.getBoundingClientRect(), o = $('#game').getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; }
  // Up to three markers: a paw for attackers, a wheel for thieves.
  markers(sim) {
    const v = this.view, list = []; const g = sim.great;
    if (v.mode === 'now') { for (const el of this.edges) show(el, false); return; }         // nothing but the shout on screen
    if (g.moving && !v.visible(g.x, g.z)) list.push({ x: g.x, z: g.z, k: 'wheel', p: -100 });
    for (const c of sim.cats) { if (!sim.active(c) || c.state === 'hole' || c.z < -19 || v.visible(c.x, c.z)) continue; const d = Math.hypot(c.x - sim.bella.x, c.z - sim.bella.z); list.push({ x: c.x, z: c.z, k: c.carry || c.state === 'haul' ? 'wheel' : 'paw', p: d - (c.carry ? 50 : 0) }); }
    list.sort((a, b) => a.p - b.p); const up = `${$('#call').hidden}${$('#hint').hidden}${$('#haul').hidden}`; if (!this.boxes || this.up !== up) { this.up = up; this.boxes = ['#call', '#hint', '#haul', '#lesson'].map(q => this.boxOf(q)).filter(Boolean); }
    const boxes = [...(v.hudBoxes || []), ...this.boxes], { w, h } = v.size, out = [], s = v.safe || { l: 0, r: 0, t: 0, b: 0 }, cx = (w + s.l - s.r) / 2, cy = (h + s.t - s.b) / 2, hx = (w - s.l - s.r) / 2 - 38, hy = (h - s.t - s.b) / 2 - 38;
    for (const m of list) {
      if (out.length === 3) break;
      const q = v.project(m.x, 0.6, m.z); let dx = q.x - cx, dy = q.y - cy; if (!q.front) { dx = -dx; dy = Math.abs(dy) + h; }
      const k = Math.min(hx / Math.max(1, Math.abs(dx)), hy / Math.max(1, Math.abs(dy))), x = cx + dx * k; let y = cy + dy * k;
      // Slide up or down to wherever touches the HUD least, and no further than that takes. With room to spare the arrow is clear of the cards too, and on a short screen at least the disc is.
      const by = boxes.filter(r => x > r.l - 30 && x < r.r + 30), cost = c => Math.abs(c - y) + by.reduce((n, r) => { const gap = Math.max(r.t - c, c - r.b); return n + 999 * Math.max(0, 25 - gap) + 9 * Math.max(0, 37 - gap); }, 0);
      y = [y, ...by.flatMap(r => [r.t - 39, r.b + 39, r.t - 26, r.b + 26])].filter(c => c > s.t + 30 && c < h - s.b - 30).sort((a, b) => cost(a) - cost(b))[0];
      if (out.some(o => Math.hypot(o.x - x, o.y - y) < 60)) continue; out.push({ x, y, k: m.k, a: Math.atan2(dy, dx) });
    }
    this.edges.forEach((el, i) => { const m = out[i]; show(el, !!m); if (!m) return; el.style.left = m.x + 'px'; el.style.top = m.y + 'px'; el.firstElementChild.style.transform = `rotate(${m.a}rad)`; if (el.dataset.k !== m.k) { el.dataset.k = m.k; el.lastElementChild.innerHTML = MARK[m.k]; } });
  }
  // The town map, in the radar's colors: a white arrow for Bella, teal for her squad, red for cats, gold for cheese, and a gold heart in a thief.
  minimap(sim) {
    const c = $('#mini canvas'), g = c.getContext('2d'), s = 3.6, X = x => 63 + x * s, Z = z => 70 + z * s, INK = '#070a22'; g.clearRect(0, 0, 132, 150); g.lineJoin = 'round';
    const streets = [[-16, 8, -17, -8], [-3, 3, -10, 13], [-15.2, -10.4, -10, 13], [4.5, 17.5, -2.8, 2.8], [-16, 12, 11.5, 21]].map(([x0, x1, z0, z1]) => [X(x0), Z(z0), (x1 - x0) * s, (z1 - z0) * s]), ring = (r, a = 0, b = 7) => { g.beginPath(); g.arc(X(0), Z(0), r * s, a, b); };
    g.strokeStyle = INK; g.lineWidth = 6; for (const q of streets) g.strokeRect(...q); ring(6.3); g.stroke();          // one dark edge round the whole town
    const stone = g.createLinearGradient(0, 0, 0, 150); stone.addColorStop(0, '#6f80c6'); stone.addColorStop(1, '#93a2de'); g.fillStyle = stone; for (const q of streets) g.fillRect(...q);
    ring(6.3); g.fillStyle = '#bcc8f5'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#6d5325'; g.stroke(); ring(6, sim.court.angle - 0.6, sim.court.angle + 0.6); g.strokeStyle = INK; g.lineWidth = 8; g.stroke(); g.strokeStyle = '#ffcb52'; g.lineWidth = 5; g.stroke();
    const dot = (x, z, r, f, line = 1.6) => { g.beginPath(); g.arc(X(x), Z(z), r, 0, 7); if (line) { g.lineWidth = line * 2; g.strokeStyle = INK; g.stroke(); } g.fillStyle = f; g.fill(); };
    for (const it of sim.items) if (!it.spent) dot(it.x, it.z, 4.2, '#ffcb52', 1.2); dot(sim.great.x, sim.great.z, 8, '#ffcb52', 2); for (const f of [...sim.poms, sim.indy]) dot(f.x, f.z, 3.8, '#4bd6d8', 1.2);
    for (const k of sim.cats) if (sim.active(k) && k.z > -20) { dot(k.x, k.z, k.type === 'chonk' ? 8 : 5.2, '#ff4257'); if (k.carry) dot(k.x, k.z, 2.4, '#ffcb52', 0); }
    const b = sim.bella; g.save(); g.translate(X(b.x), Z(b.z)); g.rotate(Math.PI / 2 - b.face); g.beginPath(); g.moveTo(10, 0); g.lineTo(-7, 7.5); g.lineTo(-3.5, 0); g.lineTo(-7, -7.5); g.closePath(); g.lineWidth = 4.5; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#fff'; g.fill(); g.restore();
  }

  // ---------- cards between phases ----------
  panel(html, buttons) {
    const p = $('#panel'); p.innerHTML = html + `<div class="row">${buttons.map((b, i) => `<button data-i="${i}" class="${b.go ? 'go' : ''}">${b.t}</button>`).join('')}</div>`;
    p.querySelectorAll('button[data-i]').forEach(b => { b.onclick = () => buttons[b.dataset.i].f(b); }); show(p, true); p.querySelector('.go')?.focus({ preventScroll: true });
  }
  clock(s) { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  dawn(night, r, d, netCatches, buttons, extra = '') {
    const names = { main: 'the court route', alley: 'the alley' }, ripe = d.ripened.map(x => `${SPOT[x.spot].name}: ${CARDS[x.type].name} is now ${AGES[x.age]}`);
    this.panel(`<div class="head"><img src="assets/portraits/por_bama.png" alt="Bama"><div><h2>Dawn after ${NIGHTS[night].title}</h2><p>${bamaPraise(netCatches)}</p></div></div>
      <ul class="medals">${medal(true, 'Great Wheel safe')}${medal(r.netted >= NIGHTS[night].goal, `Caught ${NIGHTS[night].goal}+ cats`, `Goal: catch ${NIGHTS[night].goal} cats`, `Tonight: ${r.netted}`)}${medal(r.haul < WHEEL_MEDAL, 'Great Wheel hardly moved', `Goal: Great Wheel dragged under ${pct(WHEEL_MEDAL)}`, `Tonight: ${pct(r.haul)}`)}</ul>
      <dl><dt>Cats caught</dt><dd>${r.netted}</dd><dt>Helmets knocked off</dt><dd>${r.chased}</dd><dt>Great Wheel dragged</dt><dd>${pct(r.haul)}</dd><dt>Wheels stolen</dt><dd>${r.stolen}</dd><dt>Wheels won back</dt><dd>${r.recovered}</dd><dt>Wheels saved</dt><dd>${r.wheels}</dd><dt>Lanterns still lit</dt><dd>${r.lamps} of ${r.lampCount}</dd><dt>Income: town ${d.income.base}, caught cats ${d.income.netted}, cellar ${d.income.cellar}</dt><dd>+${d.income.base + d.income.netted + d.income.cellar}</dd></dl>
      ${ripe.length ? `<div><h3>Ripened overnight</h3><p>${ripe.join('<br>')}</p></div>` : ''}<div><h3>What Daisy learned</h3><p>You guard ${names[d.memory.route]} most${d.memory.trap ? `, and the ${CARDS[d.memory.trap].name} did the most work` : ''}.</p></div>${extra}`, buttons);
  }
  // Both nights side by side.
  summary(history, buttons) {
    const rows = [['Cats caught', 'netted'], ['Helmets knocked off', 'chased'], ['Great Wheel dragged', 'haul', pct], ['Wheels stolen', 'stolen'], ['Wheels won back', 'recovered'], ['Wheels saved', 'saved'], ['Wheels earned', 'earned']];
    this.panel(`<div class="head"><img src="assets/portraits/por_bella.png" alt="Bella"><div><h2>The Gate held</h2><p>The Great Wheel is safe. Daisy is still out there, but tonight Cheeseville sleeps.</p></div></div>
      <table><tr><th></th>${history.map(n => `<th>${NIGHTS[n.night].title}</th>`).join('')}</tr>${rows.map(([t, k, as]) => `<tr><td>${t}</td>${history.map(n => `<td>${as ? as(n[k]) : n[k]}</td>`).join('')}</tr>`).join('')}</table>`, buttons);
  }
}
