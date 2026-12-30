// ?bench=1: how long this device's graphics chip needs for one busy scene. Safari has no timer for that, so the scene is frozen,
// drawn 40 times back to back, and the clock stops once the chip has really finished. Then again with one thing left out at a
// time, and again for each way to draw (post.js), which needs a reload. It ends with a card of plain text to copy and send.
import { ratioFor } from './tiers.js';
const PATHS = ['hdr', 'noaa', 'direct'], STORE = 'cheeseville-bench', DRAWS = 40;
const rest = ms => new Promise(f => setTimeout(f, ms));
const old = () => { try { return JSON.parse(sessionStorage.getItem(STORE)) || []; } catch { return []; } }, keep = v => { try { v ? sessionStorage.setItem(STORE, JSON.stringify(v)) : sessionStorage.removeItem(STORE); } catch { /* private mode: one path only */ } };

// stage(): start a night and return its sim, with nothing moving any more. panel: ui.panel. copy: puts the card on the clipboard.
export async function bench({ view, params, stage, panel, copy, draws = +params.get('draws') || DRAWS }) {
  const r = view.renderer, gl = r.getContext(), px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), sh = view.shadows, step = view.step;
  stage(); await rest(300); const say = t => panel(`<h2>Measuring</h2><p>${t}</p>`, []); say('Please leave the phone alone for half a minute.'); await rest(300);
  // ms per frame, chip and all, and how much of it was only handing over the work.
  const time = async (before = () => {}) => {
    const one = () => { sh.near.shadow.needsUpdate = true; before(); view.draw(); }; one(); one(); wait(); await rest(60);
    const t0 = performance.now(); for (let i = 0; i < draws; i++) one(); const t1 = performance.now(); wait(); const t2 = performance.now(); await rest(160); return [(t2 - t0) / draws, (t1 - t0) / draws];
  };
  const rows = [], add = async (name, set, undo, before) => { set?.(); const [ms, cpu] = await time(before); undo?.(); rows.push([name, ms, cpu]); say(`${name}: ${ms.toFixed(1)} ms`); };
  const hide = f => { const out = []; view.scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible && f(o)) { o.visible = false; out.push(o); } }); return () => { for (const o of out) o.visible = true; }; }, kind = k => o => String(o.material.userData?.kind || '').startsWith(k); let back = null;
  r.info.reset(); view.draw(); const count = { draws: r.info.render.calls, tris: r.info.render.triangles };
  await add('Everything', null, null);
  if (view.post.path !== 'direct') await add('without glow', () => { view.post.on.glow = false; }, () => { view.post.on.glow = true; });
  if (view.post.on.discard) await add('spent buffers kept', () => { view.post.on.discard = false; }, () => { view.post.on.discard = true; });
  await add('fighters\' shadows not redrawn', null, null, () => { sh.near.shadow.needsUpdate = false; });
  await add('town shadows redrawn too', null, null, () => { sh.moon.shadow.needsUpdate = true; });
  await add('without the ground', () => { back = hide(kind('street')); }, () => back());
  await add('without the town', () => { back = hide(kind('town')); }, () => back());
  await add('without anyone', () => { back = hide(kind('figure')); }, () => back());
  const screen = Math.min(2, devicePixelRatio || 1), tried = [view.ratio]; for (const want of [2, 1.75, 1.5, 1.15]) { const ratio = ratioFor(view.tier, { ratio: want }, view.size.w, view.size.h, screen); if (tried.some(v => Math.abs(v - ratio) < 0.02)) continue; tried.push(ratio); await add(`sharpness ${+ratio.toFixed(2)}x`, () => view.setQuality({ ...step, ratio }), () => view.setQuality(step)); }
  // On to the next way to draw, by reloading the page, unless one was asked for by name. What is known so far waits in the tab's storage; where that is blocked, one way is all we get.
  const asked = params.get('path') || PATHS[0], going = params.has('all'), all = [...(going ? old() : []), { asked, path: view.post.path, hdr: view.post.hdr || '', ratio: view.ratio, mib: view.memory(), rows, ...count }]; keep(all);
  const next = (going || !params.has('path')) && old().length === all.length ? PATHS[PATHS.indexOf(asked) + 1] : null; if (next) { params.set('path', next); params.set('all', '1'); location.search = params; return; }
  keep(null); const chip = gl.getExtension('WEBGL_debug_renderer_info'), text = [`Cheeseville graphics test`, `${chip ? gl.getParameter(chip.UNMASKED_RENDERER_WEBGL) : 'graphics chip not named'}`, navigator.userAgent, `Screen ${view.size.w} x ${view.size.h} at ${devicePixelRatio}x, ${view.tier.name} settings`,
    ...all.flatMap(b => ['', `${b.path}${b.path === b.asked ? '' : ` (${b.asked} is not possible here)`} ${b.hdr} at ${b.ratio.toFixed(2)}x: ${b.draws} draws, ${Math.round(b.tris / 1000)}k triangles, about ${b.mib.toFixed(0)} MB`, ...b.rows.map(([n, ms, cpu], i) => `  ${ms.toFixed(1).padStart(5)} ms  ${n}${i ? ` (${(ms - b.rows[0][1] >= 0 ? '+' : '') + (ms - b.rows[0][1]).toFixed(1)})` : ` (${cpu.toFixed(1)} of it handing over the work)`}`)])].join('\n');
  window.__slice.bench = text; panel(`<h2>Graphics test</h2><div class="phone"><pre>${text}</pre></div>`, [{ t: 'Copy these numbers', f: b => copy(b, text) }, { t: 'Play', go: true, f: () => { location.search = ''; } }]);
}
