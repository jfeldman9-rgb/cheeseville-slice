// Exercise the real shaders, workers, texture formats and fallbacks. Run from the repository with
// /workspace/cheeseville_horde/gfx_tools/one.sh 360 node tools/opt-assets-check.mjs [etc low png missing stalled bella direct hdr]
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch, open, serve, SIZES } from './shots.mjs';

// Only hide extensions. The driver must support every format that actually uploads.
function constrain(mode) {
  performance.setResourceTimingBufferSize(1024);
  if (mode === 'bella') {
    // shots.mjs returns 0.5 for every UUID roll. GLTFLoader keys cloned
    // materials by UUID, so whichever of the outline and body finishes
    // first can replace both. Keep an independent sequence for IDs only.
    const gameRoll = Math.random;
    let id = 1;
    Math.random = () => /generateUUID/.test(new Error().stack)
      ? (id = id * 48271 % 2147483647) / 2147483647 : gameRoll();
  }
  const proto = WebGL2RenderingContext.prototype, ext = proto.getExtension;
  if (!['bella', 'direct', 'hdr'].includes(mode)) proto.getExtension = function (name) {
    if (/texture_compression|compressed_texture/i.test(name) &&
        (mode === 'png' || name !== 'WEBGL_compressed_texture_etc')) return null;
    return ext.call(this, name);
  };
  if (mode === 'missing') {
    const get = window.fetch;
    window.fetch = function (input, options) {
      if (/\/finish\.ktx2$/.test(input.url || input)) return Promise.resolve(new Response('truncated'));
      if (/\/(gate_plan|sheet|clouds)\.ktx2$/.test(input.url || input)) {
        return Promise.resolve(new Response('missing', { status: 404 }));
      }
      return get.call(this, input, options);
    };
  }
  const post = Worker.prototype.postMessage, stop = Worker.prototype.terminate;
  window.__basis = { started: 0, stopped: 0 };
  Worker.prototype.postMessage = function (message, ...args) {
    if (message?.transcoderBinary) { this.basis = true; __basis.started++; }
    if (this.basis && mode === 'stalled' && message?.type === 'transcode') return;
    return post.call(this, message, ...args);
  };
  Worker.prototype.terminate = function () {
    if (this.basis) __basis.stopped++;
    return stop.call(this);
  };
}

function snapshot() {
  const v = __cv.view, { renderer: r, world: w, sprites: s } = v, gl = r.getContext();
  __step();
  const row = new Uint8Array(gl.drawingBufferWidth * 4);
  gl.readPixels(0, gl.drawingBufferHeight >> 1, row.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
  const maps = [...w.land.textures, ...w.land.surfaces, s.u.tSheet.value, ...w.backdrop.textures];
  const samplers = [gl.SAMPLER_2D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE];
  const count = ({ program }) => {
    let n = 0;
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const u = gl.getActiveUniform(program, i);
      if (samplers.includes(u.type)) n += u.size;
    }
    return n;
  };
  const paths = performance.getEntriesByType('resource').map(e => new URL(e.name).pathname);
  return {
    calls: r.info.render.calls, triangles: r.info.render.triangles, memory: v.memory(), path: v.post.path,
    ratio: v.ratio, pixels: gl.drawingBufferWidth * gl.drawingBufferHeight,
    webgl2: gl instanceof WebGL2RenderingContext, colors: new Set(new Uint32Array(row.buffer)).size,
    ready: s.ready, hero: !!v.hero.puppet, legacy: !!v.bakes.stone,
    modelMaps: (v.hero.maps || []).map(t => [t.name, t.image.width, t.mipmaps.length, r.properties.has(t)]),
    layers: w.land.surfaces.map(t => t.image.depth), sky: w.backdrop.textures.length,
    missing: maps.flatMap((t, i) => r.properties.has(t) ? [] : [i]), bytes: s.bytes(),
    formats: maps.filter(t => t.isCompressedTexture).map(t => t.format),
    png: paths.filter(p => /\/(gate_plan|gate_shade|stone|sheet)\.png$/.test(p)).length,
    wasm: paths.filter(p => p.endsWith('/basis_transcoder.wasm')).length,
    workers: __basis,
    models: paths.filter(p => p.endsWith('/chr_bella.glb')).length,
    samplers: Math.max(...r.info.programs.map(count)), gl: gl.getError(), errors: __slice.errors,
  };
}

function restore() {
  const v = __cv.view, ext = v.renderer.getContext().getExtension('WEBGL_lose_context');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Context restoration timed out')), 30000);
    v.canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      setTimeout(() => ext.restoreContext(), 100);
    }, { once: true });
    v.canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
    ext.loseContext();
  });
}

async function trial(browser, url, mode) {
  const bella = mode === 'bella', low = mode === 'low', path = mode === 'direct' || mode === 'hdr';
  const packed = mode === 'etc' || low || bella || path;
  const { page, close, log } = await open(browser, url, SIZES.landscape, {
    query: 'debug&keep&stats=1&tier=phone' + (bella ? '&bella=glb' : low ? '&cam=low' : path ? '&path=' + mode : ''), dpr: 3,
    before: '(' + constrain.toString() + ')(' + JSON.stringify(mode) + ')',
  });
  try {
    await page.evaluate(async () => { await __cv.view.sprites.dressed; __run(60); });
    if (bella) await page.waitForFunction(() => ['ready', 'on'].includes(__cv.view.hero.state), null, { polling: 100, timeout: 15000 });
    async function check(name) {
      const p = await page.evaluate(snapshot);
      console.log(name, p.calls, 'draws', p.triangles, 'triangles', p.memory.toFixed(3), 'MiB', p.bytes, 'asset bytes', p.samplers, 'samplers', p.path, p.pixels, 'pixels');
      assert.deepEqual([p.gl, ...p.errors, ...log], [0]);
      assert.ok(p.ready && p.webgl2 && p.colors > 32);
      assert.ok(p.calls <= 60 && p.triangles <= 180000 && p.memory <= 72 && p.samplers <= 16);
      if (mode === 'direct') {
        assert.equal(p.path, 'direct');
        assert.ok(p.pixels * 36 <= 27 * 1024 ** 2);
      }
      if (mode === 'etc') assert.equal(p.ratio, 2);
      assert.equal(p.hero, bella);
      assert.equal(p.models, +bella);
      assert.equal(p.wasm, +(mode !== 'png'));
      assert.equal(p.workers.stopped, p.workers.started);
      assert.ok(p.workers.started <= 2);
      if (packed || mode === 'stalled') assert.ok(p.workers.started > 0);
      assert.equal(p.png, packed ? 0 : 4);
      assert.deepEqual(p.layers, packed ? [4, 4] : []);
      assert.equal(p.sky, packed ? 2 : 0);
      assert.equal(p.legacy, !packed);
      assert.equal(p.formats.length, packed ? 8 : 0);
      if (mode === 'etc' || low) {
        assert.equal(p.bytes, 12233680);
        assert.ok(p.formats.every(f => f === 37492 || f === 37496));
      }
      if (!packed) assert.equal(p.bytes, 9784660);
      return p;
    }
    if (low) {
      // Skip straight from shader warm-up into a crowd, with both maps due.
      await page.evaluate(async () => { __slice.start(); __run(130); __slice.go(); await __bot(); __until(28); });
      for (let i = 0; i < 3; i++) await check('low crowd ' + i);
      return;
    }
    const title = await check(mode + ' title');
    assert.deepEqual(title.missing, []);
    if (mode === 'etc') {
      await page.evaluate(restore);
      const back = await check('restored title');
      assert.deepEqual(back.missing, []);
      assert.deepEqual(back.formats, title.formats);
    }
    await page.evaluate(async full => {
      __slice.start(); __run(130); __slice.go();
      if (full) { await __bot(); __until(93); }
      else __until(128);
    }, mode === 'etc');
    const night = await check(mode + ' night');
    if (bella) assert.deepEqual(night.modelMaps, [
      ['tex_bella_basecolor', 512, 10, true], ['tex_bella_orm', 512, 10, true],
    ]);
  } finally { await close(); }
}

const args = process.argv.slice(2), modes = ['etc', 'low', 'png', 'missing', 'stalled', 'bella', 'direct', 'hdr'];
const site = await serve(fileURLToPath(new URL('../', import.meta.url)));
try {
  const browser = await launch();
  try {
    for (const mode of args.length ? args : modes) {
      assert.ok(modes.includes(mode), mode);
      await trial(browser, site.url, mode);
    }
  } finally { await browser.close(); }
} finally { site.close(); }
