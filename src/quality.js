// Picture quality that can go down and come back up. No rendering in here, so tests can drive it.
//
// A phone in Low Power Mode holds Safari to an even 30 fps by design. That is a rhythm, not a struggle,
// so a steady 33 ms frame counts as smooth. Only uneven or slower frames cost sharpness.
const WINDOW = 1.5;          // seconds of frames judged together
const ROUGH_FOR = 3;         // seconds of rough running before quality drops a step
const SMOOTH_FOR = 10;       // seconds of smooth running before it comes back a step
const HICCUP = 0.25;         // a frame this long is a tab switch or a load, not the picture's fault

// 60 when the frames keep up with the screen, 30 when they are an even 33 ms, 0 when they are rough.
export function rhythm(frames) {
  const mid = [...frames].sort((a, b) => a - b)[frames.length >> 1];
  const share = (lo, hi) => frames.filter(f => f >= lo && f <= hi).length / frames.length;
  if (mid <= 0.022) return share(0, 0.024) >= 0.85 ? 60 : 0;
  if (mid >= 0.028 && mid <= 0.038) return share(0.025, 0.042) >= 0.9 ? 30 : 0;
  return 0;
}

export class Quality {
  // steps: from best to plainest, as tiers.js lists them. Without any, a plain ladder: sharpness goes first, then shadows.
  constructor(best = 2, { hold = false, steps = null, start = 0 } = {}) {
    this.levels = steps || [];
    if (!steps) {
      for (let r = best; r > 1.05; r -= 0.35) this.levels.push({ ratio: +r.toFixed(2), shadows: true });
      const plain = Math.min(1, best);
      this.levels.push({ ratio: plain, shadows: true }, { ratio: plain, shadows: false });
    }
    this.at = hold ? 0 : start; this.hold = hold; this.fps = 60; this.wait = SMOOTH_FOR;
    this.list = []; this.sum = 0; this.rough = 0; this.smooth = 0;
    this.trial = 0;                  // seconds left before a step up counts as a success
    this.saw60 = false; this.probe = null;
  }
  get now() { return this.levels[this.at]; }
  // Feed every frame's real length in seconds. Returns true when the level changed.
  frame(dt) {
    if (this.hold) return false;
    if (!(dt > 0) || dt > HICCUP) { this.list.length = 0; this.sum = 0; return false; }
    this.list.push(dt); this.sum += dt;
    if (this.sum < WINDOW) return false;
    const beat = rhythm(this.list), span = this.sum, before = this.at;
    this.list.length = 0; this.sum = 0;
    if (this.probe) this.finishProbe(beat, span); else if (beat) this.even(beat, span); else this.uneven(span);
    return this.at !== before;
  }
  even(beat, span) {
    // An even 30 right after running at 60 is either Low Power Mode or a heavy scene. One step down, once, tells which.
    if (beat === 30 && this.saw60 && this.at < this.levels.length - 2) { this.saw60 = false; this.probe = { from: this.at, t: 0 }; this.at++; return; }
    if (beat === 60) this.saw60 = true;
    this.fps = beat; this.rough = 0; this.smooth += span;
    if (this.trial > 0 && (this.trial -= span) <= 0) this.wait = SMOOTH_FOR;
    if (this.smooth >= this.wait && this.at > 0) { this.at--; this.smooth = 0; this.trial = 30; }
  }
  uneven(span) {
    this.smooth = 0; this.rough += span;
    if (this.rough < ROUGH_FOR || this.at >= this.levels.length - 1) return;
    this.rough = 0; this.at++; this.failed(20);
  }
  finishProbe(beat, span) {
    if ((this.probe.t += span) < 2.5) return;
    if (beat === 60) this.failed(60); else this.at = this.probe.from;     // no faster, so 30 is the phone's own limit
    this.probe = null; this.fps = beat || 30; this.rough = this.smooth = 0;
  }
  // The last step up did not hold: wait longer each time before trying again, so the picture never flickers.
  failed(least) { if (this.trial > 0 || least === 60) this.wait = Math.min(160, Math.max(least, this.wait * 2)); this.trial = 0; }
}
