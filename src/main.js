// Game flow: title, evening plan, Daisy's reply, one fix, the night, dawn.
import { Sim, STEP } from './sim.js';
import * as P from './plan.js';
import { postAt, NIGHTS, CARDS, SPOTS, LAST_LIGHT, EIGHTH_STEPS } from './config.js';
import { View } from './view.js';
import { Radar } from './radar.js';
import { UI, $ } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Samples } from './samples.js';
import { KEY_HINT, Lesson, usedBy, landedBy } from './moves.js';
import { Perf } from './perf.js';
import { Quality } from './quality.js';
import { tierFor } from './tiers.js';

const KEY = 'cheeseville-slice-v1', params = new URLSearchParams(location.search), debug = params.has('debug'), showStats = debug || params.get('stats') === '1';
const SEED = 1207;                       // the same waves every time, so a night can be learned and tested
const load = () => { try { const g = JSON.parse(localStorage.getItem(KEY)); return g && g.version === 1 ? P.repair(g) : null; } catch { return null; } };
const store = g => { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* private mode: play on without saving */ } };

const TOUCH = matchMedia('(pointer: coarse)').matches, tier = tierFor(params, TOUCH);
let view;
try { view = new View($('#world'), { tier, path: params.get('path') || 'hdr', ink: params.get('ink') === '1', low: params.get('cam') === 'low' }); } catch (e) {
  $('#title').innerHTML = '<h1><span>Cheeseville</span></h1><p>This browser could not start 3D graphics (WebGL 2).</p>'; throw e;
}
const audio = new Audio(), input = new Input($('#world'), $('#stick'));
audio.prepare();
const samples = new Samples(audio);   // recorded voices and effects; loads after the first tap
const unlockAll = () => { audio.unlock(); samples.load(); };
const radar = new Radar($('#radar'));
let state = 'title', game = load() || P.newGame(), evening = null, undo = [], reply = null, sim = null, paused = false, acc = 0, last = 0, mapOpen = false, perf = new Perf(), perfText = '', now = 0, edited = false, hold = 0, timeScale = 1, lastResult = null;
const stats = new Perf(1800), quality = new Quality(2, { hold: params.has('keep'), steps: tier.steps, start: tier.start });
view.setQuality(quality.now);
const isPlan = () => state === 'plan' || state === 'fix';
const hudOn = () => state === 'night' || state === 'drop';

function setState(s) {
  state = s; $('#game').dataset.phase = s;
  const planning = isPlan() || s === 'reply';
  const vis = { '#title': s === 'title', '#evening': planning, '#plan': isPlan(), '#townPlan': planning, '#reply': s === 'reply', '#hud': hudOn(), '#sound': !hudOn() };
  for (const k in vis) $(k).hidden = !vis[k];
  $('#townPlan').inert = !isPlan();
  if (planning) {
    $('#townPlan').style.visibility = view.blend < 1 ? 'hidden' : '';
    ui.orders(false);
  }
  if (!isPlan()) ui.closePop();
  if (!isPlan() && s !== 'reply') view.stopScout();
  $('#panel').hidden = true; $('#shout').hidden = true;
  $('#edges').hidden = s !== 'night'; input.enabled = s === 'night' && !paused; if (!input.enabled) input.clear();
  audio.setMusic(s === 'night' || s === 'drop' ? 'night' : s === 'title' ? null : 'evening');
  layout();
}

// ---------- evening ----------
function refresh() {
  // New chalk is always Fresh. Only the aged defenses already in town attract extra cats.
  const forecast = P.forecast(game, reply), court = P.courtFor(game);
  view.drawArrows(forecast.counts, court, true);
  if (reply?.route === 'main' && view.scout && view.scout.court !== court) view.startScout(reply.route, court, true);
  ui.showPlan({ plan: game, chalk: P.affordableChalk(game), forecast, reply, fix: state === 'fix', edited, before: undo.at(-1) });
  if (state === 'plan') store(game);
}
function edit(fn, sound = 'place') {
  if (!isPlan() || (state === 'fix' && edited)) { audio.play('no'); return false; }
  const before = P.copy(game), why = fn(); if (why) { audio.play('no'); ui.tip(why); return false; }
  undo.push(before);
  if (state === 'fix') { edited = true; ui.orders(false); }
  ui.clearSelection(); audio.play(sound); refresh(); return true;
}
function startEvening() {
  view.physics?.clear();
  sim = null; lastResult = null; undo = []; edited = false; reply = null; evening = P.copy(game); ui.clearSelection(); view.mood = 'dusk'; view.setMode('plan', 1.4); setState('plan'); refresh();
}
function ready() {
  if (state === 'fix') return startNight();
  unlockAll(); P.buildChalk(game); reply = P.daisyReply(game); samples.daisyReply(game.night);
  undo = []; ui.clearSelection(); audio.play('daisy'); setState('reply'); refresh(); view.startScout(reply.route, game.court);
}
function changeOne() { audio.play('ui'); if (view.scout) view.scout.t = view.scout.d; setState('fix'); refresh(); }
const ui = new UI(view, {
  sound: n => audio.play(n),
  place: (type, spot) => edit(() => P.place(game, type, spot)),
  move: (a, b) => edit(() => P.move(game, a, b)),
  sell: s => edit(() => P.sell(game, s)),
  court: v => { if (v !== P.courtFor(game) || (!game.courtSet && game.chalkCourt)) edit(() => { P.setCourt(game, v); }, 'turned'); },
  post: v => { if (v !== game.post) edit(() => { game.post = v; }, 'squad'); },
  undo: () => { if (!undo.length) return; game = undo.pop(); edited = false; ui.clearSelection(); audio.play('ui'); refresh(); },
  erase: () => edit(() => { P.erase(game); }, 'ui'),
  ready, fix: changeOne,
  go: () => startNight(),
});

// If iOS takes the graphics chip away, the night waits. view.js puts the picture back together; the player taps Resume.
view.onLost = () => pause(true);
view.onLens = mozz => { if (hudOn()) ui.lens(mozz); };

// ---------- night ----------
let hinted = {};
const netCatches = new Map();
const lesson = new Lesson(), named = new Set();      // the moves already named since the page loaded
function startNight() {
  netCatches.clear();
  unlockAll(); samples.nightStart(game.night); view.drawArrows({}, '', false); hinted = {}; perf = new Perf(); acc = 0; mapOpen = false; hold = 0; ui.callUntil = ui.shoutUntil = ui.hintUntil = ui.tapUntil = 0;
  sim = new Sim({ items: game.items, court: game.court, post: game.post, wheels: game.wheels, waves: P.waves(game, reply), memory: game.memory, seed: SEED + game.night, dawn: P.dawnOf(game) });
  lesson.begin(game.night); ui.newSky(sim); for (const s of SPOTS) if (!game.items[s.id]) view.world.setItem(s.id, s, null);      // no chalk left behind
  lastResult = null; paused = false;
  sim.isVisible = (x, z) => view.mode === 'night' && view.visible(x, z);
  if (params.has('stress')) for (let i = 0; i < 20; i++) { const c = sim.spawn('grunt', 'main'); c.x = (i % 5) - 2; c.z = -14 + Math.floor(i / 5) * 2; c.px = c.x; c.pz = c.z; sim.route(c); }
  view.newNight(); view.focus.set(sim.bella.x, 0, sim.bella.z); view.yaw = 0; view.mood = 'night'; view.setMode('night', 3.2); setState('drop');
  // Warm the first visibility graph during the dive, before a crowded
  // street can spend a gameplay frame building it for the first time.
  sim.nav.mesh(sim.court.pos).build();
}
// Indy's tips. Short, one at a time, and each only once a night.
const HINTS = [
  [1, 'move', () => TOUCH ? 'Drag on the left to run.' : KEY_HINT, 3.5],
  [25, 'goal', () => 'Keep the Great Wheel safe until dawn!', 4.5],
];
const onCourt = () => sim.court.charges > 0 && sim.cats.filter(c => sim.hittable(c) && Math.hypot(c.x, c.z) < 5.5).length;
const courtHint = () => `Cats on the court! ${TOUCH ? 'Tap me' : 'Press E'} twice to turn it.`;
const hasNet = () => sim.items.some(i => i.type === 'net');
function tip(key, text, secs = 4.5, wait = true) {
  if (hinted[key] || wait && (ui.hintUntil > now || hold > 0 || sim.moving() || lesson.on)) return;
  hinted[key] = true; ui.hint(text, now, secs, !wait);
}
function handle(e) {
  view.react(e); audio.hear(e, view.look); samples.event(e, game.night);
  if (e.type === 'call') ui.call(e, now);
  lesson.used(usedBy(e), sim.time);
  const hit = landedBy(e);
  if (hit && (hit === 'parry' || !named.has(hit))) { named.add(hit); ui.name(hit, sim, now); }
  if (e.type === 'warn') tip('parry', TOUCH ? 'Tap Bark when it turns gold to parry!' : 'Press K when Bark turns gold to parry!');
  if (e.type === 'now') { ui.shout('Now, Bella!', now); ui.hintUntil = ui.callUntil = 0; view.setMode('now', 0.3); hold = 1; }          // two knocks, two beats
  if (e.type === 'sunrise') { ui.shout(e.swept ? 'Every cat caught!' : 'Dawn! You held!', now, 2.4); ui.hintUntil = ui.callUntil = 0; if (mapOpen) toggleMap(); }
  if (e.type === 'net') {
    netCatches.set(e.spot, (netCatches.get(e.spot) || 0) + e.n);
    ui.pop(`+${e.n} caught`, e.x, e.z, now);
  }
  if (game.night === 0) {
    if (e.type === 'helmet') tip('helmet', 'Helmet off! He will be back without it.');
    if (e.type === 'dazed') tip('dazed', hasNet() ? 'Seeing stars! Knock him into a net.' : 'He gets back up. Only a net would keep him.');
    if (e.type === 'net') tip('net', 'Got them! Cats in a net stay caught.');
  }
  if (e.type === 'haul' && !(hinted.haulNext > sim.time)) { hinted.haulNext = sim.time + 30; ui.hint('They have the Great Wheel! Swipe the pullers!', now, 4); }
  if (e.type === 'turned' && sim.squad.mode === 'follow') tip('rewind', 'Leave the Poms on the court to wind it back.', 5, false);
  if (e.type === 'curl') ui.hint('Bella needs a breather. The Poms have her.', now, 2.6);
}
// With ?stats=1, each night ends with numbers that can be copied and sent. The button sits beside Continue, always in reach.
function phoneNumbers(night, outcome) {
  if (!showStats) return { html: '', button: [] };
  const text = perf.card(view, quality, `Night ${night + 1}, ${outcome}`);
  return { html: `<div class="phone"><pre>${text}</pre></div>`, button: [{ t: 'Copy these numbers', f: b => copyText(b, text) }] };
}
function copyText(b, text) { const done = ok => { b.textContent = ok ? 'Copied' : 'Select and copy it'; if (!ok) getSelection()?.selectAllChildren($('.phone pre')); }; navigator.clipboard ? navigator.clipboard.writeText(text).then(() => done(true), () => done(false)) : done(false); }
function endNight() {
  const r = sim.result(), night = game.night; perfText = perf.report(view); const numbers = phoneNumbers(night, r.outcome); mapOpen = false; paused = false; lastResult = r.outcome;
  if (r.outcome === 'won') {
    const d = P.dawn(game, r); game = d.next; store(game); view.mood = 'dawn'; view.setMode('window', 3); setState('dawn');
    ui.dawn(night, r, d, netCatches, [...numbers.button, { t: 'Continue', go: true, f: continueDawn }], numbers.html);
  } else {
    view.mood = 'dusk'; view.setMode('window', 2); setState('lost');
    ui.panel(`<div class="head"><img src="assets/portraits/por_daisy.png" alt="Queen Daisy"><div><h2>The Great Wheel was taken!</h2><p>Daisy's cats got it out of the gate with ${ui.clock(sim.dawnAt - sim.time)} left until dawn. ${r.netted ? `You caught ${r.netted} cats.` : 'Not one cat was caught.'}</p><p>${game.night === 0 && !hasNet() ? 'Only nets keep cats. Try the plan Indy draws in chalk.' : 'Bella is already planning how to win it back.'}</p></div></div>${numbers.html}`, [...numbers.button, { t: 'Retry night', go: true, f: continueDawn }]);
  }
}
// On from a dawn or lose panel.
function continueDawn() {
  if (state === 'lost') { game = P.copy(evening); startEvening(); } else if (state === 'dawn') { if (game.finished) finish(); else startEvening(); } else return false;
  return true;
}
function finish() {                     // a quiet look over the town and both nights' numbers
  setState('end');
  ui.summary(game.history, [{ t: 'Play again', go: true, f: () => { game = P.newGame(); startEvening(); } }]);
}

// ---------- pause ----------
function pause(v) {
  if (!hudOn() || paused === v) return;
  paused = v; input.clear(); input.enabled = state === 'night' && !v; acc = 0;
  if (!v) { $('#panel').hidden = true; unlockAll(); return; }
  const menu = () => ui.panel(`<h2>Paused</h2><p>Your evening plan is saved. If you close the game, tonight starts over from that plan.</p>${debug ? `<pre style="font-size:11px;white-space:pre-wrap">${perf.report(view)}</pre>` : ''}`, [
    { t: audio.muted ? 'Sound is off' : 'Sound is on', f: () => { toggleMute(); menu(); } },
    { t: 'Back to the evening', f: () => { paused = false; game = P.copy(evening); startEvening(); } }, { t: 'Resume', go: true, f: () => pause(false) }]);
  menu();
}
const MUTE = 'cheeseville-muted';
function setMute(v) {
  audio.mute(v); samples.mute(v); try { localStorage.setItem(MUTE, v ? '1' : ''); } catch { /* fine without */ }
  for (const b of document.querySelectorAll('.mute')) { b.setAttribute('aria-pressed', v); b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9z"/><path d="${v ? 'M16 9l6 6M22 9l-6 6' : 'M15 8.5q3 3.5 0 7M18 6q5 6 0 12'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`; }
}
function toggleMute() { setMute(!audio.muted); if (!audio.muted) { unlockAll(); audio.play('ui'); } }
function toggleMap() { if (state !== 'night' || paused || hold > 0) return; mapOpen = !mapOpen; view.setMode(mapOpen ? 'map' : 'night', 0.45); layout(); }
input.on = { pause: () => pause(!paused), map: toggleMap, squad: () => sim?.toggleSquad(), tap: () => { audio.play('tap'); ui.tapUntil = now + 0.5; }, now: () => { audio.play('tap'); if (mapOpen) toggleMap(); if (sim && !sim.nowBella()) { audio.play('no'); if (sim.court.charges < 1) ui.hint(sim.court.rewound ? 'The court has done all it can tonight.' : 'Used up! Poms standing on the court wind it back.', now, 3); } } };
input.button($('#bAttack'), 'attack'); input.button($('#bRoll'), 'roll'); input.button($('#bBark'), 'bark'); input.button($('#bSquad'), () => input.on.squad()); input.button($('#bNow'), () => input.tapIndy()); input.button($('#lesson button'), () => lesson.skip());
for (const b of document.querySelectorAll('.mute')) b.onclick = toggleMute;
let quiet = ''; try { quiet = localStorage.getItem(MUTE); } catch { /* fine without */ }
setMute(!!quiet);
// A tap or key press skips the camera drop.
const skipDrop = e => { if (state !== 'drop' || paused || e.repeat || e.target.closest?.('.corner') || e.code === 'Escape' || e.code === 'KeyP') return; view.blend = 1; };
addEventListener('pointerdown', skipDrop); addEventListener('keydown', skipDrop);
$('#mini').onclick = toggleMap; $('#pause').onclick = () => pause(true);
function start() { game = P.newGame(); lastResult = null; paused = false; startEvening(); }
$('#start').onclick = () => { unlockAll(); audio.play('start'); start(); };
$('#continue').onclick = () => { unlockAll(); audio.play('ui'); startEvening(); };
$('#continue').hidden = !load() || game.finished;
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); audio.suspend(); } else if (audio.ctx) unlockAll(); });
addEventListener('pagehide', () => pause(true));

// ---------- layout ----------
function layout() {
  const vv = window.visualViewport, w = Math.round(vv?.width || innerWidth), h = Math.round(vv?.height || innerHeight), el = $('#game');
  el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.transform = vv ? `translate(${vv.offsetLeft}px,${vv.offsetTop}px)` : '';
  const pad = getComputedStyle($('#safe')), px = k => parseFloat(pad['padding' + k]) || 0, safe = view.safe = { l: px('Left'), r: px('Right'), t: px('Top'), b: px('Bottom') };
  const i = view.inset = { l: 6 + safe.l, r: 6 + safe.r, t: 6 + safe.t, b: 6 + safe.b };
  if (hudOn()) { const o = el.getBoundingClientRect(); view.hudBoxes = ['#sky', '#pad', '#mini', '.corner > div', '.status', '#radar'].map(q => { const r = $(q).getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; }); }
  // The same map window stays open through planning, Daisy's reply and the final change.
  if (!$('#evening').hidden) {
    const drawer = $('#evening');
    if (w > h) i.r = w - drawer.offsetLeft + 4;
    else i.b = h - drawer.offsetTop + 4;
    i.t += 12; i.b += 8;     // leave room for the Gate and Great Wheel signs
  }
  view.resize(w, h); ui.boxes = null;
}
for (const t of [window, window.visualViewport]) t?.addEventListener('resize', layout);
addEventListener('orientationchange', () => setTimeout(layout, 250));

// ---------- loop ----------
let lastDebug = 0, lastStats = 0, skip = false, frozen = false;
function frame(t) {
  requestAnimationFrame(frame); if (frozen) return;
  if (quality.now.half && (skip = !skip)) return;           // the last step: every second frame, for an even 30
  const raw = Math.max(0, (t - last) / 1000); last = t; const dt = Math.min(timeScale > 1 ? 0.25 : 0.05, raw); now = t / 1000;
  // The picture steps down when the phone struggles and comes back when it runs smoothly. See quality.js and tiers.js.
  if (!document.hidden && quality.frame(raw)) view.setQuality(quality.now);
  if (state === 'drop' && !paused && view.blend >= 1) setState('night');
  if (state === 'night' && !paused && sim) {
    if (hold > 0 && (hold -= dt) <= 0) view.setMode('night', 0.5);
    acc += dt * timeScale * (mapOpen ? 0.5 : 1);
    const m = input.move(), dir = view.stick(m.x, m.z); let once = input.take();
    if (acc < STEP) { Object.assign(input.once, once); once = {}; }
    while (acc >= STEP && !sim.outcome) {
      sim.step({ ...dir, ...once, hold: input.hold });
      view.stepPhysics(sim);
      once = {}; acc -= STEP;
    }
    for (const e of sim.drain()) handle(e);
    lesson.tick(sim.time);
    if (lesson.on && !ui.urgentHint) ui.hintUntil = 0;
    if (game.night === 0) for (const [at, k, f, duration] of HINTS) {
      if (sim.time > at && sim.time < at + duration) tip(k, f(), duration);
    }
    if (!hinted.now && game.night === 0 && onCourt() >= 3) tip('now', courtHint(), 6, false);
    if (game.night === 1 && sim.time > 1) tip('n2', 'Big Chonk comes tonight. Roll hits him hardest.', 5.5);
    if (sim.dawnAt - sim.time < LAST_LIGHT && !hinted.light) { hinted.light = true; audio.play('firstlight'); }
    perf.add(raw * 1000, sim.cats.length, sim.court.phase === 'turn');
    if (sim.outcome) { hold = 0; endNight(); }
  }
  const post = postAt(game.post, game.items, state === 'plan' ? ui.chalk : undefined), drop = state === 'drop' ? Math.max(1, timeScale) : 1;
  view.frame(paused ? 0 : dt, state === 'night' || state === 'drop' ? sim : null, Math.min(1, acc / STEP), { ...game, court: state === 'title' ? 'main' : P.courtFor(game), postAt: post }, paused ? 0 : Math.min(0.5, raw) * drop);
  if (state === 'night' && !paused) perf.scene(view.renderer.info.render);
  if (showStats && !document.hidden) { stats.add(raw * 1000, 0, false); if (t - lastStats > 400) { lastStats = t; $('#stats').textContent = stats.brief(view, quality); } }
  if (isPlan() || state === 'reply') ui.placeSpots();
  if (hudOn() && sim) { ui.hud(sim, now); ui.lesson(lesson, TOUCH, mapOpen || hold > 0, sim); ui.markers(sim); if (((t / 100) | 0) !== lastDebug) { lastDebug = (t / 100) | 0; ui.minimap(sim); } }
  // The band counts the simulation's own steps, so the music, the marching, the traps and the turning court share one clock.
  samples.tick();
  audio.tick(state === 'night' ? { p: (sim.tick - sim.tick0 + acc / STEP) / EIGHTH_STEPS, rate: paused ? 0 : timeScale * (mapOpen ? 0.5 : 1), sim, ear: view.look, peak: view.midnight } : state === 'drop' ? { p: (view.blend - 1) * view.blendTime * 4, rate: paused ? 0 : 1, sim, ear: view.look } : {});
  if (hudOn() && sim) radar.draw(sim, view, audio);
}

// ---------- test hooks ----------
// Always on. They call the same functions the buttons do.
const COURT = { A: 'main', B: 'cellar', main: 'main', cellar: 'cellar' };
function force(outcome) {
  if (isPlan() || state === 'reply') window.__slice.go();
  if (!hudOn()) return false;
  sim.outcome = outcome; sim.emit(outcome); for (const e of sim.drain()) if (e.type === outcome) { audio.play(outcome); samples.event(e, game.night); }
  hold = 0; endNight(); return true;
}
Object.assign(window.__slice, { samples: () => samples.state(),
  state() {
    const items = sim ? sim.items.map(i => ({ spot: i.spot, type: i.type, age: i.age, spent: i.spent })) : Object.entries(game.items).map(([spot, i]) => ({ spot, type: i.type, age: i.age, spent: false })), b = sim?.bella;
    return {
      phase: state, paused, night: Math.min(game.night + (state === 'dawn' ? 0 : 1), NIGHTS.length), wheels: hudOn() ? sim.wheels : game.wheels, greatWheelSafe: lastResult !== 'lost',
      catsAlive: hudOn() ? sim.cats.filter(c => sim.active(c)).length : 0, catsCaptured: sim ? sim.stats.netted : 0,
      bellaWinded: b ? +(1 - b.pluck / b.maxPluck).toFixed(3) : 0, courtPosition: (sim ? sim.court.pos : P.courtFor(game)) === 'main' ? 'A' : 'B', placed: items, result: lastResult,
      dawnIn: hudOn() ? Math.max(0, Math.ceil(sim.dawnAt - sim.time)) : null, helmetsOff: sim ? sim.stats.chased : 0,
    };
  },
  start() { start(); return true; },
  ready() { if (state !== 'plan') return false; ready(); return true; },
  skipDaisy() { if (state !== 'reply') return false; changeOne(); return true; },
  go() { if (state === 'plan') ready(); if (state !== 'reply' && state !== 'fix') return false; startNight(); return true; },
  continueDawn,
  place: (type, spotId) => edit(() => P.place(game, type, spotId)),
  setCourt(pos) { const v = COURT[pos]; if (!v || !isPlan()) return false; return v === P.courtFor(game) && (game.courtSet || !game.chalkCourt) || edit(() => { P.setCourt(game, v); }, 'turned'); },
  winNight: () => force('won'), loseNight: () => force('lost'),
  triggerTwoTaps() { if (state !== 'night' || paused || !sim.nowBella()) return false; if (mapOpen) toggleMap(); return true; },
  toggleSquad() { if (!hudOn()) return null; sim.toggleSquad(); return sim.squad.mode; },
  setTimeScale(x) { timeScale = Math.min(50, Math.max(0, Number(x) || 0)); return timeScale; },
  radar: () => hudOn() ? radar.read(sim, view) : null,
  types: Object.keys(CARDS), spots: SPOTS.map(s => s.id),
});
setState('title'); $('#stats').hidden = !showStats; if (params.get('skipintro') === '1') start();
if (debug) window.__cv = { view, ui, input, P, quality, audio, get sim() { return sim; }, get state() { return state; }, get game() { return game; }, get perfText() { return perfText; }, set game(g) { game = g; }, startEvening, NIGHTS };
requestAnimationFrame(t => { last = t; frame(t); });
// ?bench=1 measures the graphics chip on one busy, frozen scene. See bench.js.
if (params.get('bench') === '1') import('./bench.js').then(({ bench }) => bench({ view, params, copy: copyText, panel: (html, buttons) => ui.panel(html, buttons), stage() {
  start(); ready(); startNight(); view.blend = 1; setState('night');
  for (let i = 0; i < 24; i++) { const c = sim.spawn(i % 6 === 5 ? 'zoomie' : i % 11 === 10 ? 'chonk' : 'grunt', 'main'); if (!c) continue; const a = i * 2.4, r = 2 + (i % 5); c.x = c.px = Math.sin(a) * r; c.z = c.pz = 5 + Math.cos(a) * r * 0.8; sim.route(c); }
  for (let i = 0; i < 40; i++) { sim.step({ hold: true, z: -1 }); view.stepPhysics(sim); for (const e of sim.drain()) view.react(e); view.frame(STEP, sim, 1, game, STEP); }
  frozen = true; return sim;
} }));
