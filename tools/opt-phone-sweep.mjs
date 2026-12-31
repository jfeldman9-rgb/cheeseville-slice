// /workspace/cheeseville_horde/gfx_tools/one.sh 480 node tools/opt-phone-sweep.mjs [landscape-low portrait-low landscape portrait wide-low-bella]
// Count the actual three.js submissions for a whole good-bot night. This
// checks the scene budgets. Use a device for performance measurements.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch, open, serve, SIZES } from './shots.mjs';

async function night(extra) {
  const v = __cv.view, r = v.renderer, gl = r.getContext();
  await v.sprites.dressed;
  __slice.start(); __run(130); __slice.go(); await __bot(); __until(139); __step();

  // Preserve three's culling, batches, shadow refreshes, counters and
  // buffer uploads. Skip rasterization between the sampled pictures so
  // software GL can get through all 8,221 frames. Units are ticks to dawn.
  const pictures = new Set([8280, 5582, 5419, 2557, 1680, 1546, 555, 133, 60, ...extra]);
  let draw = false;
  for (const key of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced',
    'clear', 'clearBufferfv', 'clearBufferfi', 'blitFramebuffer']) {
    const submit = gl[key].bind(gl);
    gl[key] = (...args) => { if (draw) submit(...args); };
  }
  const row = new Uint8Array(gl.drawingBufferWidth * 4);
  const peak = { frames: 0, calls: 0, triangles: 0, memory: 0, cats: 0, pictures: [] };
  __until(138);
  for (let tick = 138 * 60; tick >= 60 && __cv.state === 'night'; tick--) {
    draw = pictures.has(tick);
    __step();
    const { calls, triangles } = r.info.render;
    peak.frames++;
    peak.calls = Math.max(peak.calls, calls);
    peak.cats = Math.max(peak.cats, __cv.sim?.cats.length || 0);
    peak.memory = Math.max(peak.memory, v.memory());
    if (triangles > peak.triangles) { peak.triangles = triangles; peak.tick = tick; }
    if (draw) {
      gl.readPixels(0, gl.drawingBufferHeight >> 1, row.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      if (new Set(new Uint32Array(row.buffer)).size < 32) throw Error('Empty picture at tick ' + tick);
      peak.pictures.push(tick);
    }
  }
  return { ...peak, hero: !!v.hero.puppet, gl: gl.getError(), errors: __slice.errors };
}

async function sweep(browser, url, name, extra = []) {
  const [size, low, bella] = name.split('-');
  const { page, close, log } = await open(browser, url, size === 'wide' ? [932, 430] : SIZES[size], {
    query: 'debug&keep&stats=1&tier=phone' + (low ? '&cam=low' : '') + (bella ? '&bella=glb' : ''), dpr: 3,
    before: () => {
      Object.defineProperty(navigator, 'platform', { value: 'iPhone' });
      if (!new URLSearchParams(location.search).has('bella')) return;
      // Give the body and the outline distinct material IDs under shots.mjs.
      const roll = Math.random;
      let id = 1;
      Math.random = () => /generateUUID/.test(new Error().stack)
        ? (id = id * 48271 % 2147483647) / 2147483647 : roll();
    },
  });
  let p;
  try {
    if (bella) await page.waitForFunction(() => ['ready', 'on'].includes(__cv.view.hero.state), null, { polling: 100, timeout: 18000 });
    p = await page.evaluate(night, extra);
  } finally { await close(); }
  console.log(name, p.frames, 'frames, peaks', p.calls, 'draws,', p.triangles, 'triangles at tick', p.tick,
    p.memory.toFixed(4), 'MiB,', p.cats, 'cats,', p.pictures.length, 'rasterized');
  assert.deepEqual([p.gl, ...p.errors, ...log], [0]);
  assert.equal(p.hero, !!bella);
  assert.equal(p.frames, 8221, 'bot did not finish the measured interval');
  // If a scene change shifts the peak, render it on the next pass too.
  if (!extra.length && !p.pictures.includes(p.tick)) return sweep(browser, url, name, [p.tick]);
  assert.ok(p.pictures.includes(p.tick), 'peak did not reproduce');
  assert.ok(p.calls <= 60 && p.triangles <= 180000 && p.memory <= 72, name);
}

const views = ['landscape-low', 'portrait-low', 'landscape', 'portrait'], args = process.argv.slice(2);
const site = await serve(fileURLToPath(new URL('../', import.meta.url)));
try {
  const browser = await launch();
  try {
    for (const name of args.length ? args : views) {
      assert.ok(views.includes(name) || name === 'wide-low-bella', name);
      await sweep(browser, site.url, name);
    }
  } finally { await browser.close(); }
} finally { site.close(); }
