// The phone's scene is sharpest at step zero. Budget for that step on load,
// including the depth attachment and a chip which only supports 4x MSAA.
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const { choosePath, fitsPicture, Post } = await import('../src/post.js');
const { ratioFor } = await import('../src/tiers.js');
const phone = { name: 'phone', hdr: 'r11', samples: 4, depth: 16, most: 3.7e6 };

test('the phone accounts for both colour and depth up to the maximum scene density', () => {
  for (const [w, h] of [[390, 844], [844, 390]]) {
    assert.ok(fitsPicture(phone, 'r11', 4, w, h, 1));
    assert.ok(!fitsPicture(phone, 'r11', 4, w, h, 3));
    assert.ok(fitsPicture(phone, 'r11', 2, w, h, 3));
    assert.ok(!fitsPicture(phone, 'half', 2, w, h, 3));
    assert.ok(fitsPicture(phone, 'half', 0, w, h, 3));
  }
  assert.ok(!fitsPicture(phone, 'r11', 2, 430, 932, 3));
  assert.ok(fitsPicture(phone, 'r11', 0, 430, 932, 3));
});

test('direct and forced MSAA fit on rotation without changing shared tiers or ordinary phone resolution', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio');
  try {
    globalThis.devicePixelRatio = 3;
    for (const [path, hdr, samples] of [['direct'], ['hdr', 'r11', 4], ['hdr', 'half', 4], ['hdr', 'r11', 2]]) {
      const view = { tier: phone }, post = Object.assign(Object.create(Post.prototype), { path, hdr, samples, depth: 16 });
      post.fitPhone(view);
      for (const [w, h] of [[390, 844], [932, 430], [430, 932], [320, 568]]) {
        view.size = { w, h };
        const ratio = ratioFor(view.tier, { ratio: 2 }, w, h, 2);
        const pixels = Math.round(w * ratio) * Math.round(h * ratio);
        const b = hdr === 'half' ? 8 : 4;
        const cost = path === 'direct' ? 36 * pixels : 16 * w * h + pixels * (b * 13 / 12 + samples * (b + 2));
        assert.ok(cost <= 27 * 1024 ** 2);
        if (samples === 2 && w <= 390 || path === 'direct' && w === 320) assert.equal(ratio, 2);
      }
    }
    assert.equal(phone.most, 3.7e6);
    for (const [tier, path] of [[phone, 'noaa'], [{ ...phone, name: 'desktop' }, 'direct']]) {
      const view = { tier };
      Post.prototype.fitPhone.call({ path }, view);
      assert.equal(view.tier, tier);
    }
  } finally {
    if (was) Object.defineProperty(globalThis, 'devicePixelRatio', was);
    else delete globalThis.devicePixelRatio;
  }
});

test('use exact sample counts, preserve explicit comparisons and keep the direct fallback', () => {
  let depth = [4], color = [4], available = true;
  const gl = {
    DEPTH_COMPONENT16: 16, DEPTH_COMPONENT24: 24, RGBA16F: 8, R11F_G11F_B10F: 4,
    getInternalformatParameter: (_, f) => Int32Array.from(f >= 16 ? depth : color),
    getExtension: k => k === 'WEBGL_lose_context' ? { loseContext() {} } : available,
    createFramebuffer() {}, createRenderbuffer() {}, bindFramebuffer() {}, bindRenderbuffer() {},
    renderbufferStorageMultisample() {}, renderbufferStorage() {}, framebufferRenderbuffer() {},
    FRAMEBUFFER_COMPLETE: 1, checkFramebufferStatus: () => 1, deleteFramebuffer() {}, deleteRenderbuffer() {},
  };
  const env = { document: { createElement: () => ({ getContext: () => gl }) },
    location: { search: '' }, devicePixelRatio: 3, innerWidth: 390, innerHeight: 844 };
  const was = Object.getOwnPropertyDescriptors(globalThis);
  try {
    Object.assign(globalThis, env);
    assert.deepEqual(choosePath('hdr', phone), { path: 'noaa', hdr: 'r11', samples: 0, depth: 16 });
    color = [4, 2];
    assert.equal(choosePath('hdr', phone).samples, 0, 'depth would round up to four');
    depth = [4, 2];
    assert.equal(choosePath('hdr', phone).samples, 2);
    assert.equal(choosePath('noaa', phone).samples, 0);
    assert.equal(choosePath('hdr', { ...phone, name: 'desktop', depth: 24, hdr: 'half' }).samples, 4);
    for (const search of ['?path=hdr', '?bench=1']) {
      location.search = search;
      assert.equal(choosePath('hdr', phone).samples, 4);
    }
    available = false;
    assert.deepEqual(choosePath('hdr', phone), { path: 'direct' });
  } finally {
    for (const k of Object.keys(env)) {
      if (was[k]) Object.defineProperty(globalThis, k, was[k]);
      else delete globalThis[k];
    }
  }
});
