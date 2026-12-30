// The same moments from any build of the game, so a change can be judged side by side. Node, Playwright and Chrome only.
//   node tools/shots.mjs <folder of the game> <folder for the pictures> [sets] [--q=extra&query] [--dpr=1] [--only=name] [--sizes=portrait,desktop]
// Sets: night (the three night shots), plan, new (Bella from the front, bark, court mid-turn, midnight crowd), dawn, title. Default: night,plan,new.
//
// The page's clock and dice are driven from here, so a moment is the same moment every time and slow frames change nothing.
// Every shot is saved twice: `name.png` with the HUD as a player sees it, and `name_clean.png`, the 3D picture alone, which the numbers come from.
// The numbers go to shots.json. Run it through one.sh, so only one Chrome is ever open.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stats, readPng } from './grade.mjs';

const PLAYWRIGHT = process.env.PLAYWRIGHT || '/home/box/.local/lib/node_modules/playwright/index.mjs', CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
export const SIZES = { portrait: [390, 844], landscape: [844, 390], desktop: [1280, 720] };

export function serve(root) {
  return new Promise(done => {
    const s = http.createServer((q, r) => {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
      const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
    }).listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }));
  });
}
export const launch = async () => (await import(pathToFileURL(PLAYWRIGHT))).chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--renderer-process-limit=1', '--disable-extensions', '--disable-background-networking', '--mute-audio'] });

// Runs before the page's own scripts: frames come only when asked for.
function clock() {
  let seed = 1, id = 0, t = 1000, frame = 0; const q = [];
  // three.js rolls dice to name its objects and the sounds roll some too. Those rolls must not change the game's.
  Math.random = () => { if (/generateUUID|audio\.js/.test(new Error().stack)) return 0.5; seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; };
  window.requestAnimationFrame = f => { q.push(f); return ++id; };
  performance.now = () => t;
  window.__step = (n = 1, dt = 1000 / 60) => { for (let i = 0; i < n; i++) { t += dt; seed = ++frame * 7919 % 2147483646 + 1; for (const f of q.splice(0)) try { f(t); } catch (e) { console.error(String(e)); } } };      // a browser reports a broken frame and carries on, so this does too
}
export async function open(browser, url, [width, height], { query = 'debug&keep&stats=1', dpr = 1, touch = width < 1000, before = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch }), page = await ctx.newPage(), log = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') log.push(`${m.type()}: ${m.text()}`); }); page.on('pageerror', e => log.push('pageerror: ' + e.message));
  await page.addInitScript(clock); if (before) await page.addInitScript(before); await page.goto(url + '?' + query, { waitUntil: 'load' }); await page.waitForFunction(() => !!window.__cv, null, { polling: 100, timeout: 90000 });
  await page.evaluate(() => {
    // Draw only when a picture is wanted, so a night runs in seconds. Older builds draw straight through the renderer; cheese that
    // lands on the street is still stamped into its map every time.
    const v = __cv.view, r = v.renderer; window.__draw = true;
    if (v.draw) { const d = v.draw.bind(v); v.draw = () => { if (window.__draw) d(); }; window.__again = d; } else { const d = r.render.bind(r); r.render = (s, c) => { if (window.__draw || s !== v.scene) d(s, c); }; window.__again = () => d(v.scene, v.camera); }
    window.__run = n => { __draw = false; __step(n); __draw = true; };
    // Run until the dawn clock shows m:ss.
    window.__until = left => { for (let i = 0; i < 20000 && __cv.state === 'drop'; i++) __run(1); for (let i = 0; i < 20000 && __cv.sim && Math.ceil(__cv.sim.dawnAt - __cv.sim.time) > left; i++) __run(1); };
    window.__bot = async () => { const { BOTS } = await import(new URL('tests/bots.mjs', location.href)); const s = __cv.sim, step = s.step.bind(s); s.step = () => step(BOTS.good(s)); };
    // Look at Bella from any side, whatever the game's camera is doing. a: degrees round from her face, d: metres away, h: metres up.
    window.__face = (a, d, h, fov = 34, up = 1.15) => { const v = __cv.view, b = __cv.sim.bella, old = v.moveCamera; v.moveCamera = function (...x) { old.apply(this, x); const k = b.face + a * Math.PI / 180; this.camera.fov = fov; this.camera.near = 1; this.camera.updateProjectionMatrix(); this.camera.position.set(b.vx + Math.sin(k) * d, h, b.vz + Math.cos(k) * d); this.camera.lookAt(b.vx, up, b.vz); this.camera.updateMatrixWorld(); }; };
    // The 3D picture alone, read back in the same breath as it is drawn.
    window.__clean = () => { const c = __cv.view.canvas, k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); return k.toDataURL('image/png'); };
  });
  return { page, log, close: () => ctx.close() };
}
const evening = `__slice.start();__run(130);`, night = `${evening}__slice.go();`;
// [set, name, sizes or null for all, what to run first]. The moments come from GRAPHICS_PLAN.md, "Before and after shots".
export const SHOTS = [
  ['night', 'portrait_night', ['portrait'], `${night}__until(119);`], ['night', 'landscape_night', ['landscape'], `${night}__until(128);`], ['night', 'desktop_night', ['desktop'], `${night}__until(136);`],
  ['plan', 'plan', ['portrait', 'desktop'], evening],
  ['new', 'front', ['portrait', 'desktop'], `${night}__until(128);__face(24,6.2,2.1);__run(2);`],
  ['new', 'bark', ['portrait', 'desktop'], `${night}__until(130);__cv.input.once.bark=true;__run(9);`],
  ['new', 'turn', ['portrait', 'desktop'], `${night}__until(118);__slice.triggerTwoTaps();for(let i=0;i<400&&!(__cv.sim.court.phase==='turn'&&__cv.sim.court.n>44);i++)__run(1);`],
  ['new', 'crowd', ['portrait', 'desktop'], `${night}await __bot();__until(41);`],
  ['dawn', 'dawn', ['portrait', 'desktop'], `${night}await __bot();__until(4);`], ['title', 'title', ['portrait', 'landscape', 'desktop'], `__run(60);`],
];
export async function shoot(browser, url, out, { sets = ['night', 'plan', 'new'], only = null, sizes = null, query, dpr = 1, tag = '' } = {}) {
  fs.mkdirSync(out, { recursive: true }); const rows = [];
  for (const [set, name, on, code] of SHOTS) for (const size of on) {
    const label = (set === 'night' ? name : `${size}_${name}`) + tag; if (!sets.includes(set) || only && !label.includes(only) || sizes && !sizes.includes(size)) continue;
    const { page, log, close } = await open(browser, url, SIZES[size], { query, dpr }), t0 = Date.now();
    try {
      await page.evaluate(c => eval(`(async()=>{${c}})()`), code);
      const r = await page.evaluate(() => { __draw = true; __step(1); const url = __clean(), v = __cv.view, i = v.renderer.info, s = __cv.sim, o = document.querySelector('#stats');
        // The overlay is only written now and then, so give it the numbers of the very frame in the picture.
        if (o) o.textContent = o.textContent.replace(/draws \d+/, 'draws ' + i.render.calls).replace(/tris \d+k/, 'tris ' + Math.round(i.render.triangles / 1000) + 'k'); return { url, draws: i.render.calls, tris: Math.round(i.render.triangles), programs: i.programs.length, geometries: i.memory.geometries, textures: i.memory.textures, mib: +v.memory().toFixed(1), ratio: v.ratio, cats: s ? s.cats.length : 0, time: s ? +s.time.toFixed(2) : null, state: __cv.state }; });
      fs.writeFileSync(`${out}/${label}_clean.png`, Buffer.from(r.url.split(',')[1], 'base64')); delete r.url;
      await page.screenshot({ path: `${out}/${label}.png` });
      const errors = [...log, ...await page.evaluate(() => __slice.errors)], row = { name: label, ...r, ...stats(readPng(`${out}/${label}_clean.png`)), errors }; rows.push(row);
      console.log(`${label.padEnd(20)} ${String(r.draws).padStart(3)} draws ${String(Math.round(r.tris / 1000)).padStart(4)}k tris  ${String(r.mib).padStart(5)} MiB  L* ${row.median} dark ${row.dark}% bright ${row.bright}% warm ${row.warm}% sat ${row.saturation}%  t=${r.time} cats ${r.cats}  ${((Date.now() - t0) / 1000).toFixed(0)}s${errors.length ? '  ' + errors.length + ' ERRORS ' + errors[0].slice(0, 600) : ''}`);
    } finally { await close(); }
  }
  const file = `${out}/shots.json`, old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : []; fs.writeFileSync(file, JSON.stringify([...old.filter(o => !rows.some(r => r.name === o.name)), ...rows], null, 1));
  return rows;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), flag = k => args.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3), [root, out, sets] = args.filter(a => !a.startsWith('--'));
  if (!root || !out) { console.error('node tools/shots.mjs <game folder> <output folder> [night,plan,new,dawn,title] [--q=ink=1] [--dpr=2] [--only=portrait] [--sizes=portrait] [--tag=_ink]'); process.exit(1); }
  const site = await serve(path.resolve(root)), browser = await launch();
  try { await shoot(browser, site.url, out, { sets: sets?.split(','), only: flag('only'), sizes: flag('sizes')?.split(','), query: 'debug&keep&stats=1' + (flag('q') ? '&' + flag('q') : ''), dpr: +(flag('dpr') || 1), tag: flag('tag') || '' }); } finally { await browser.close(); site.close(); }
}
