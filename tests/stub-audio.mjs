// A pretend sound card, so tests can see what would be played, when and through what. It makes no sound.
class Param { constructor(v = 0) { this.value = v; } get value() { return this.now; } set value(v) { this.now = this.goal = v; } setValueAtTime(v) { this.value = v; } setTargetAtTime(v, t) { this.goal = v; this.at = t; } cancelScheduledValues() {} }
class Node { constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.to = []; } connect(n) { this.to.push(n); return n; } disconnect() { this.to.length = 0; this.gone = true; }
  // Everything between here and the speakers.
  path() { const out = []; let n = this; while (n) { out.push(n); n = n.to[0]; } return out; } }
export class StubContext {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = new Node(this, 'out'); this.started = []; StubContext.last = this; }
  node(kind, params = {}) { const n = new Node(this, kind); for (const k in params) n[k] = new Param(params[k]); return n; }
  createGain() { return this.node('gain', { gain: 1 }); }
  createStereoPanner() { return this.node('pan', { pan: 0 }); }
  createBiquadFilter() { return this.node('filter', { frequency: 350, Q: 1 }); }
  createWaveShaper() { return this.node('shaper'); }
  createDynamicsCompressor() { return this.node('squash', { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }); }
  createBuffer(channels, length, rate) { const data = new Float32Array(length); return { length, sampleRate: rate, getChannelData: () => data }; }
  createBufferSource() { const n = this.node('source', { playbackRate: 1 }), ctx = this; n.start = t => { n.at = t; ctx.started.push(n); }; n.stop = t => { n.stopped = t; }; return n; }
  // Sources still sounding right now.
  sounding(t = this.currentTime) { return this.started.filter(n => n.at <= t && t < Math.min(n.stopped ?? Infinity, n.at + n.buffer.length / n.buffer.sampleRate / n.playbackRate.value)); }
  resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); }
}
