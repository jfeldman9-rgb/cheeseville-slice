// What the game does about everything that happens. Every event the simulation sends has a row here, and every row has
// all three: something to see (fx), something to hear (sound) and something the camera does (cam). A test checks that.
//
// fx gets the Effects from fx.js, sound names a voice for audio.js, cam gets { kick, dip, rumble, glance }.
// No rendering code in here, so tests can run it.
const CHEDDAR = [0xffb52e, 0xf8a220, 0xffd36a], MOZZ = [0xfff3d0, 0xffe9b4, 0xffffff], DUST = 0xc9b4d8, GOLD = 0xffd95a, RED = 0xff3b62, SMOKE = 0x8f86b5, WHITE = 0xffffff;
const some = f => 0.5 + Math.random() * f;
const nod = k => (c, e) => c.dip(k, e);
// Who hit it decides how it splashes.
const HEFT = { bella: 1, roll: 1.2, gun: 1.3, indy: 0.7, pom: 0.3, trap: 0.8 };

export const REACT = {
  // ---------- the cats ----------
  spawn: { fx: (f, e) => f.burst(e, 'puff', 2, DUST, { v: 1, up: 0.6, y: 0.2, size: 0.4 }), sound: 'spawn', cam: nod(0.02) },
  hit: {
    fx: (f, e) => { const k = HEFT[e.by] || 0.7, big = e.dmg >= 1; f.struck(e.id, k * (big ? 1 : 0.35), e.dx, e.dz); f.burst({ ...e, x: e.x - (e.dx || 0) * 0.3, z: e.z - (e.dz || 0) * 0.3 }, 'drop', big ? 6 * k + 2 : 2, CHEDDAR, { v: 5.5, up: 4.4, y: 0.9, size: 0.13, spread: 0.9 }); if (big) f.burst(e, 'spark', 3, 0xfff2b0, { v: 3, up: 2, y: 1, size: 0.26, life: 0.3 }); },
    sound: 'hit', cam: (c, e) => c.kick(e.dx, e.dz, e.by === 'gun' ? 0.12 : e.by === 'bella' ? 0.03 : 0.05, e),
  },
  launch: { fx: (f, e) => { f.burst(e, 'puff', e.soft ? 2 : 4, DUST, { v: 2, up: 1.4, y: 0.2, size: 0.42 }); if (!e.soft) f.burst(e, 'drop', 4, CHEDDAR, { v: 5, up: 5, y: 0.8, spread: 0.4 }); }, sound: 'launch', cam: (c, e) => c.kick(e.dx, e.dz, 0.06, e) },
  land: {
    fx: (f, e) => { if (e.soft) return f.burst({ x: e.x, z: e.z }, 'puff', 3, DUST, { v: 1.4, up: 0.8, y: 0.15, size: 0.36 }); const r = e.cat === 'chonk' ? 1.9 : 1.05 * some(0.9); f.splat(e.x, e.z, r, { dx: e.dx, dz: e.dz, fling: 0.8 }); f.thump(e.id); f.burst(e, 'drop', 9, CHEDDAR, { v: 4.2, up: 4.6, y: 0.2, size: 0.14, spread: 1.7 }); f.mark('ring', e.x, e.z, 1.2, WHITE, 0.25, { a: 0.6 }); },
    sound: 'land', cam: (c, e) => c.dip(e.soft ? 0.03 : 0.09, e),
  },
  helmet: { fx: (f, e) => { f.helmet(e); f.burst(e, 'spark', 7, GOLD, { v: 4, up: 5, y: 1.4, size: 0.24, life: 0.45 }); f.flash(e.x, e.z, 2.6, 0.45, 0.16); }, sound: 'helmet', cam: (c, e) => c.dip(-0.06, e) },
  dazed: { fx: (f, e) => { f.mark('ring', e.x, e.z, 1.5, 0xffe27a, 0.4); f.burst(e, 'star', 6, 0xffe27a, { v: 2.6, up: 3.4, y: 1.2, size: 0.2, life: 0.8 }); }, sound: 'dazed', cam: nod(0.05) },
  getup: { fx: (f, e) => { f.mark('ring', e.x, e.z, 1.2, 0xc79bff, 0.35); f.burst(e, 'puff', 3, DUST, { v: 1.2, up: 0.8, y: 0.2, size: 0.3 }); }, sound: 'getup', cam: nod(0.03) },
  scram: { fx: (f, e) => { f.burst(e, 'puff', 6, DUST, { v: 2.6, up: 1.1, y: 0.25, size: 0.45 }); f.burst(e, 'tuft', 4, 0xb9a7cf, { v: 2.4, up: 3, y: 0.9, size: 0.17, life: 1 }); }, sound: 'scram', cam: nod(0.04) },
  puff: { fx: (f, e) => f.burst(e, 'puff', 7, 0xf6e8ff, { v: 2, up: 1.6, y: 0.8, size: 0.42 }), sound: 'puff', cam: nod(0.03) },
  deadend: { fx: (f, e) => { f.burst(e, 'puff', 3, DUST, { v: 1.2, up: 0.8, y: 0.3, size: 0.32 }); f.burst(e, 'star', 1, 0xc79bff, { v: 0.4, up: 3, y: 1.6, size: 0.24, life: 0.9 }); }, sound: 'deadend', cam: nod(0.02) },
  warn: { fx: (f, e) => f.mark('warn', e.x, e.z, e.r, RED, e.t), sound: 'warn', cam: nod(0.02) },
  swipe: { fx: (f, e) => { f.mark('arc', e.x + e.dx * 0.5, e.z + e.dz * 0.5, 1.5, 0xffc4d2, 0.2, { angle: Math.atan2(e.dx, e.dz), a: 1, y: 0.8 }); f.burst(e, 'tuft', 2, 0xb9a7cf, { v: 2, up: 2, y: 0.8, size: 0.14 }); }, sound: 'swipe', cam: (c, e) => c.kick(e.dx, e.dz, 0.05, e) },
  smash: { fx: (f, e) => { f.mark('ring', e.x, e.z, 3.4, 0xff7aa0, 0.5); f.mark('dust', e.x, e.z, 3, DUST, 0.5); f.ringOf(e.x, e.z, 1.2, 'puff', 14, DUST, { v: 3.4, up: 1.4, size: 0.6 }); f.burst({ x: e.x, z: e.z }, 'crumb', 14, 0xb9a2d0, { v: 5, up: 7, y: 0.2, size: 0.13, life: 1 }); }, sound: 'smash', cam: (c, e) => { c.dip(0.42, e); c.rumble(0.3, 0.5, e); } },
  sit: { fx: (f, e) => { f.thump(e.id); f.ringOf(e.x, e.z, 1, 'puff', 9, DUST, { v: 2.4, up: 1, size: 0.55 }); }, sound: 'sit', cam: nod(0.26) },
  stolen: { fx: (f, e) => { f.mark('ring', e.x, e.z, 2.6, 0xb46bff, 0.6); f.burst(e, 'puff', 5, SMOKE, { v: 2, up: 1.6, y: 0.4, size: 0.45 }); }, sound: 'stolen', cam: (c, e) => c.rumble(0.08, 0.3, e) },

  // ---------- Bella ----------
  swing: { fx: (f, e) => f.mark('arc', e.x, e.z, e.combo === 3 ? 2.5 : 2.1, e.combo === 3 ? 0xffe08a : 0xff5a6e, e.combo === 3 ? 0.3 : 0.24, { angle: Math.atan2(e.dx, e.dz), a: e.combo === 2 ? -1 : 1, y: 0.75 }), sound: 'swing', cam: (c, e) => c.kick(e.dx, e.dz, 0.04) },
  strike: {
    fx: (f, e) => {
      if (!e.n) return f.burst(e, 'puff', 1, DUST, { v: 1, up: 0.5, y: 0.4, size: 0.3 });
      f.burst(e, 'star', e.third ? 7 : 2, [GOLD, 0xfff6d0], { v: e.third ? 6 : 3.5, up: 4, y: 1, size: e.third ? 0.27 : 0.19, spread: 1.1, life: 0.55 }); f.flash(e.x, e.z, e.third ? 4.2 : 2.8, e.third ? 1 : 0.5, 0.18);
      if (e.third) { f.burst(e, 'drop', 14, CHEDDAR, { v: 8, up: 5, y: 0.9, size: 0.17, spread: 0.7 }); f.mark('ring', e.x, e.z, 2.6, GOLD, 0.35); f.splat(e.x + e.dx * 1.4, e.z + e.dz * 1.4, 0.8, { dx: e.dx, dz: e.dz, fling: 1 }); }
      if (e.big || e.third && e.n >= 3) f.lens();
    },
    sound: 'strike', cam: (c, e) => { if (!e.n) return c.kick(e.dx, e.dz, 0.02); c.kick(e.dx, e.dz, e.big ? 0.5 : e.third ? 0.42 : 0.15 + 0.04 * e.combo); },
  },
  bark: { fx: (f, e) => { f.mark('bark', e.x, e.z, 7.2, 0xfff0b8, 0.5, { angle: e.face, a: 1, y: 0.5 }); f.burst({ ...e, x: e.x + e.dx, z: e.z + e.dz }, 'puff', 6, 0xf0e2ff, { v: 6, up: 0.9, y: 0.9, size: 0.45, spread: 0.6, life: 0.5 }); }, sound: 'bark', cam: (c, e) => c.kick(-e.dx, -e.dz, 0.24) },
  roll: { fx: (f, e) => { f.burst({ x: e.x, z: e.z, dx: -e.dx, dz: -e.dz }, 'puff', 7, DUST, { v: 3, up: 1.2, y: 0.2, size: 0.5, spread: 0.7 }); f.burst(e, 'crumb', 5, CHEDDAR, { v: 3, up: 4, y: 0.4, size: 0.12 }); }, sound: 'roll', cam: (c, e) => c.kick(e.dx, e.dz, 0.22) },
  bowl: { fx: (f, e) => { f.burst(e, 'puff', 6, DUST, { v: 3, up: 1.2, y: 0.2, size: 0.5, spread: Math.PI, life: 0.5 }); f.burst(e, 'crumb', 7, CHEDDAR, { v: 4, up: 4, y: 0.5, size: 0.12 }); }, sound: 'bowl', cam: c => c.kick(0, 1, 0.08) },
  bounce: { fx: (f, e) => { f.burst({ x: e.x, z: e.z, dx: e.dx, dz: e.dz }, 'crumb', 7, CHEDDAR, { v: 4, up: 4, y: 0.4, size: 0.13, spread: 1.2 }); if (e.by === 'gun') f.splat(e.x, e.z, 0.7 * some(0.7), { dx: e.dx, dz: e.dz, fling: 0.5 }); }, sound: 'bounce', cam: (c, e) => c.kick(e.dx, e.dz, 0.14, e) },
  ouch: { fx: (f, e) => { f.burst(e, 'tuft', 6, 0x3a2c54, { v: 3, up: 3.4, y: 0.9, size: 0.2, life: 1 }); f.burst(e, 'star', 3, 0xffffff, { v: 3, up: 3, y: 1.1, size: 0.2 }); f.mark('ring', e.x, e.z, 1.5, RED, 0.3); }, sound: 'ouch', cam: (c, e) => c.kick(e.dx, e.dz, 0.32) },
  curl: { fx: (f, e) => { f.ringOf(e.x, e.z, 0.7, 'puff', 9, 0xd8c8f0, { v: 1.8, up: 0.9, size: 0.45 }); }, sound: 'curl', cam: (c, e) => c.glance(0.5) },
  laugh: { fx: (f, e) => { f.mark('ring', e.x, e.z, 4, GOLD, 0.6); f.burst(e, 'star', 14, [GOLD, 0xfff3c0], { v: 5, up: 5.5, y: 0.9, size: 0.22, life: 0.9 }); f.flash(e.x, e.z, 5, 0.9, 0.4); }, sound: 'laugh', cam: (c, e) => { c.glance(-0.4); c.dip(-0.15); } },

  // ---------- friends ----------
  slash: { fx: (f, e) => { f.burst(e, 'spark', 4, [0xffd36a, 0xfff6d0], { v: 4, up: 2.4, y: 0.9, size: 0.24, life: 0.3, spread: 0.8 }); f.mark('arc', e.x - e.dx * 0.8, e.z - e.dz * 0.8, 1.5, 0xffb52e, 0.18, { angle: Math.atan2(e.dx, e.dz), a: -1, y: 0.7 }); }, sound: 'slash', cam: (c, e) => c.kick(e.dx, e.dz, 0.05, e) },
  squad: { fx: (f, e) => { f.mark('ring', e.x, e.z, e.mode === 'hold' ? 1.8 : 3, 0x35c0cc, 0.45); f.burst(e, 'puff', 3, 0xbfe9ee, { v: 1.4, up: 0.8, y: 0.2, size: 0.3 }); }, sound: 'squad', cam: nod(0.04) },
  dizzy: { fx: (f, e) => { f.burst(e, 'star', 4, 0xffe27a, { v: 1.8, up: 3, y: 1, size: 0.17, life: 0.8 }); f.burst(e, 'tuft', 4, 0xf08a35, { v: 2, up: 2.6, y: 0.7, size: 0.16, life: 1 }); }, sound: 'dizzy', cam: nod(0.05) },
  fluff: { fx: (f, e) => { f.burst(e, 'puff', 5, 0xffd9b0, { v: 1.6, up: 1.4, y: 0.6, size: 0.32 }); f.mark('ring', e.x, e.z, 1.1, 0x35c0cc, 0.3); }, sound: 'fluff', cam: nod(0.02) },
  call: { fx: f => f.flash(15.2, 15.6, 5, 0.8, 0.8), sound: 'call', cam: nod(0.02) },               // Sir Tommy swings his lantern

  // ---------- cheese ----------
  drop: { fx: (f, e) => { f.mark('ring', e.x, e.z, 1, 0xffb52e, 0.3); f.burst(e, 'crumb', 4, CHEDDAR, { v: 2, up: 3, y: 0.5, size: 0.11 }); }, sound: 'drop', cam: nod(0.04) },
  saved: { fx: (f, e) => { f.mark('ring', e.x, e.z, 1.4, GOLD, 0.45); f.burst(e, 'spark', 7, GOLD, { v: 2.6, up: 4, y: 0.6, size: 0.24, life: 0.6 }); }, sound: 'saved', cam: nod(-0.04) },
  grab: { fx: (f, e) => f.burst(e, 'crumb', 5, CHEDDAR, { v: 2.4, up: 3.4, y: 0.7, size: 0.11 }), sound: 'grab', cam: nod(0.03) },
  haul: { fx: (f, e) => { f.mark('ring', e.x, e.z, 3.2, RED, 0.7); f.ringOf(e.x, e.z, 1.4, 'puff', 8, DUST, { v: 1.6, up: 0.8, size: 0.45 }); }, sound: 'haul', cam: (c, e) => { c.rumble(0.12, 0.5, e); c.glance(-0.4); } },

  // ---------- traps ----------
  creak: { fx: (f, e) => { f.mark('ring', e.x, e.z, 2.2, WHITE, 0.38, { a: 0.55 }); f.burst(e, 'drop', 3, MOZZ, { v: 1.2, up: 2.4, y: 0.2, size: 0.08 }); }, sound: 'creak', cam: nod(0.03) },
  net: {
    fx: (f, e) => { f.net(e.x, e.z); f.bagged(e.ids); f.splat(e.x, e.z, 2.1, { mozz: 1 }); f.splat(e.x + some(1) - 1, e.z + some(1) - 1, 1.1, { mozz: 1 }); f.mark('ring', e.x, e.z, 3.6, 0xfff0c0, 0.4); f.burst({ x: e.x, z: e.z }, 'drop', 16, MOZZ, { v: 5, up: 6, y: 0.4, size: 0.15, life: 0.8 }); f.flash(e.x, e.z, 5, 0.8, 0.3); if (e.n >= 4) f.lens(1); },
    sound: 'net', cam: (c, e) => { c.dip(0.12 + 0.03 * e.n, e); c.glance(0.35, e); },
  },
  rearm: { fx: (f, e) => { f.mark('ring', e.x, e.z, 2.4, 0xffe17a, 0.6); f.ringOf(e.x, e.z, 1.7, 'spark', 8, GOLD, { v: 0.3, up: 2, size: 0.2, life: 0.6 }); }, sound: 'rearm', cam: nod(0.03) },
  fall: { fx: (f, e) => { f.mark('ring', e.x, e.z, 1.5, 0xffb52e, 0.35); f.burst(e, 'puff', 3, DUST, { v: 1.2, up: 1.6, y: 0.2, size: 0.34 }); f.burst(e, 'crumb', 4, CHEDDAR, { v: 1.8, up: 4, y: 0.2, size: 0.1 }); }, sound: 'fall', cam: nod(0.08) },
  pop: { fx: (f, e) => { f.burst(e, 'crumb', 7, CHEDDAR, { v: 2.4, up: 5, y: 0.2, size: 0.12 }); f.burst(e, 'puff', 3, DUST, { v: 1.4, up: 1, y: 0.2, size: 0.32 }); f.thump(e.id); }, sound: 'pop', cam: nod(-0.05) },
  dodge: { fx: (f, e) => { f.burst(e, 'puff', 3, DUST, { v: 1.4, up: 0.8, y: 0.2, size: 0.3 }); f.burst(e, 'spark', 2, 0x7dff6a, { v: 1.6, up: 3, y: 1.2, size: 0.2 }); }, sound: 'dodge', cam: nod(0.02) },
  stuck: { fx: (f, e) => { f.thump(e.id); f.mark('ring', e.x, e.z, 2.2, 0xffb52e, 0.4); f.ringOf(e.x, e.z, 0.9, 'crumb', 10, 0xffc02e, { v: 2.4, up: 4, size: 0.13 }); }, sound: 'stuck', cam: nod(0.2) },
  shot: { fx: (f, e) => { f.burst(e, 'puff', 7, 0xe6d8f2, { v: 4, up: 1.1, y: 1.1, size: 0.55, spread: 0.45, life: 0.6 }); f.burst(e, 'spark', 4, 0xffe08a, { v: 6, up: 1.5, y: 1.15, size: 0.28, spread: 0.3, life: 0.25 }); f.flash(e.x, e.z, 5, 1.2, 0.2); }, sound: 'shot', cam: (c, e) => c.kick(-e.dx, -e.dz, 0.2, e) },
  chew: { fx: (f, e) => { f.burst(e, 'crumb', 3, CHEDDAR, { v: 1.8, up: 2.6, y: 0.7, size: 0.1 }); }, sound: 'chew', cam: nod(0.012) },
  wallbreak: {
    fx: (f, e) => { f.burst({ x: e.x, z: e.z }, 'crumb', 34, CHEDDAR, { v: 6, up: 7, y: 0.8, size: 0.24, life: 1.2, r: 1 }); f.ringOf(e.x, e.z, 1.6, 'puff', 10, 0xffdba0, { v: 2.2, up: 1.4, size: 0.6 }); for (let i = -1; i <= 1; i++) f.splat(e.x + (e.side ? 0 : i * 1.6), e.z + (e.side ? i * 1.6 : 0), 1.3 * some(0.7)); f.flash(e.x, e.z, 5, 0.7, 0.3); f.lens(); },
    sound: 'wallbreak', cam: (c, e) => { c.rumble(0.22, 0.45, e); c.dip(0.3, e); },
  },

  // ---------- the turning town ----------
  now: { fx: f => { f.ringOf(0, 0, 6.4, 'puff', 18, DUST, { v: 0.8, up: 1.2, size: 0.5 }); f.mark('dust', 0, 0, 6.6, DUST, 0.5, { a: 0.6 }); }, sound: 'now', cam: c => c.glance(0.25) },
  knock: { fx: (f, e) => { f.mark('ring', e.x, e.z, 2 + e.n, GOLD, 0.4); f.burst(e, 'spark', 7, 0xffe08a, { v: 2.6, up: 4, y: 0.4, size: 0.26, life: 0.4 }); f.flash(e.x, e.z, 5 + e.n * 2, 1, 0.3); f.ringOf(0, 0, 6.3, 'puff', 8, DUST, { v: 0.4, up: 1.6, size: 0.35 }); }, sound: 'knock', cam: c => c.dip(0.2) },
  turn: { fx: f => { f.ringOf(0, 0, 6.35, 'puff', 20, DUST, { v: 0.6, up: 2.2, size: 0.55, life: 0.9 }); f.flash(0, 0, 8, 0.6, 1.4); }, sound: 'turn', cam: c => c.rumble(0.1, 1.5) },
  clunk: { fx: (f, e) => { for (const a of [1, 3, 5, 7]) { const x = Math.cos(a * Math.PI / 4) * 6.4, z = Math.sin(a * Math.PI / 4) * 6.4; f.burst({ x, z }, 'spark', 5, 0xffd36a, { v: 3, up: 4, y: 0.2, size: 0.28, life: 0.4 }); } f.ringOf(0, 0, 6.4, 'puff', 14, DUST, { v: 1.6, up: 1.4, size: 0.5 }); f.flash(0, 0, 8, 0.5, 0.25); }, sound: 'clunk', cam: (c, e) => { c.dip(0.16 + 0.07 * e.n); c.rumble(0.16, 0.18); } },
  turned: { fx: f => { f.mark('ring', 0, 0, 8.4, GOLD, 0.6); f.ringOf(0, 0, 6.5, 'puff', 16, DUST, { v: 2.4, up: 1, size: 0.6 }); }, sound: 'turned', cam: c => c.dip(0.34) },
  snap: { fx: f => f.mark('ring', 0, 0, 10, 0xfff0c0, 0.5, { a: 0.5 }), sound: 'snap', cam: c => c.glance(0.2) },
  rewind: { fx: f => f.ringOf(0, 0, 6.35, 'puff', 12, DUST, { v: 0.5, up: 1.4, size: 0.42 }), sound: 'rewind', cam: c => c.rumble(0.05, 1) },

  // ---------- light ----------
  snuff: { fx: (f, e) => f.burst(e, 'puff', 4, SMOKE, { v: 0.4, up: 2, y: 2.7, size: 0.32, life: 1.2 }), sound: 'snuff', cam: nod(0.015) },
  relight: { fx: (f, e) => { f.burst(e, 'spark', 7, 0xffd36a, { v: 1.6, up: 2.6, y: 2.6, size: 0.24, life: 0.55 }); f.flash(e.x, e.z, 5.5, 0.9, 0.5); }, sound: 'relight', cam: nod(-0.02) },
  sunrise: { fx: f => { f.mark('ring', 0, 0, 26, 0xffe9a0, 1.6, { a: 0.7 }); f.lick(); }, sound: 'sunrise', cam: c => c.glance(-1) },
  won: { fx: (f, e) => f.burst(e, 'star', 20, [GOLD, 0xffffff], { v: 5, up: 8, y: 1.5, size: 0.26, life: 1.2 }), sound: 'won', cam: c => c.dip(-0.1) },
  lost: { fx: (f, e) => f.burst(e, 'puff', 14, SMOKE, { v: 3, up: 2, y: 0.8, size: 0.7, life: 1.2 }), sound: 'lost', cam: c => c.rumble(0.2, 0.8) },
};
