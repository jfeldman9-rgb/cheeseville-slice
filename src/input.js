// Keyboard, mouse and touch, merged into one input state.
export class Input {
  constructor(canvas, stick) {
    this.keys = new Set(); this.jx = this.jz = 0; this.once = {}; this.held = new Set(); this.enabled = false; this.pointer = null; this.lastIndy = -9; this.stickEl = stick;
    this.on = {};                      // callbacks: squad, map, pause, now, tap
    const nub = stick.firstElementChild;
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { this.on.pause?.(); return; }
      if (!this.enabled) return;
      if (/^(Arrow|Key[WASDJKLE]$|Space$|Tab$)/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const act = { KeyJ: 'attack', Space: 'roll', KeyK: 'bark' }[e.code];
      if (act) this.once[act] = true;
      if (act === 'attack') this.held.add(e.code);
      if (e.code === 'KeyL') this.on.squad?.();
      if (e.code === 'Tab') this.on.map?.();
      if (e.code === 'KeyE') this.tapIndy();
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.held.delete(e.code); });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => this.held.delete(e.pointerId));
    addEventListener('blur', () => this.clear());
    canvas.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') { if (e.button === 0) { this.once.attack = true; this.held.add(e.pointerId); } return; }
      if (this.pointer !== null || e.clientX > innerWidth * 0.55) return;
      e.preventDefault(); this.pointer = e.pointerId; canvas.setPointerCapture(e.pointerId);
      this.sx = e.clientX; this.sy = e.clientY; stick.hidden = false; stick.style.left = this.sx + 'px'; stick.style.top = this.sy + 'px';
    });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== this.pointer) return;
      const x = e.clientX - this.sx, y = e.clientY - this.sy, d = Math.max(44, Math.hypot(x, y));
      this.jx = x / d; this.jz = y / d; nub.style.transform = `translate(${this.jx * 44}px,${this.jz * 44}px)`;
    });
    const up = e => { if (e.pointerId === this.pointer) this.release(); };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, up);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault());
  }
  button(el, act) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); if (!this.enabled) return; if (typeof act === 'string') this.once[act] = true; else act(); if (act === 'attack') this.held.add(e.pointerId); });
    el.addEventListener('click', e => { if (e.detail === 0 && this.enabled) { if (typeof act === 'string') this.once[act] = true; else act(); } });
  }
  tapIndy() {                          // two taps within 0.4 s, as in Part 8
    const now = performance.now() / 1000, two = now - this.lastIndy < 0.4;
    this.lastIndy = two ? -9 : now;
    if (two) this.on.now?.(); else this.on.tap?.();
  }
  release() { this.pointer = null; this.jx = this.jz = 0; this.stickEl.hidden = true; this.stickEl.firstElementChild.style.transform = ''; }
  // Crown held down: the combo carries on by itself, on the beat.
  get hold() { return this.held.size > 0; }
  clear() { this.keys.clear(); this.held.clear(); this.once = {}; this.release(); }
  move() {
    const k = c => this.keys.has(c) ? 1 : 0;
    const x = this.jx + k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), z = this.jz + k('KeyS') + k('ArrowDown') - k('KeyW') - k('ArrowUp'), m = Math.max(1, Math.hypot(x, z));
    return { x: x / m, z: z / m };
  }
  take() { const o = this.once; this.once = {}; return o; }
}
