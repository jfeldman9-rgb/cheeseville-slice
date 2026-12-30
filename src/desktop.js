// What a desktop gets on top of the picture a phone draws. view.js makes one of these only where tiers.js lists `extras`, so none of it can ever cost a phone anything.
//   mirror.js   puddles that show the town          gtao.js   shade where things meet, inside post.js
// It answers the same calls as every other part of the view: react, frame, quality, newNight, restore, bytes. before() runs just ahead of the main picture.
import { Mirror } from './mirror.js';

export class Desktop {
  constructor(view) {
    const { extras } = view.tier; this.view = view; this.extras = extras;
    this.mirror = view.post.hdr === 'half' ? new Mirror(view, extras) : null;           // it needs to know where nothing was drawn, and only this format can say
    this.quality(view.step);
  }
  before(r) { this.mirror?.draw(r, this.view.scene, this.view.camera); }
  resize(w, h) { this.mirror?.resize(w, h); }
  react(e) {}
  frame(dt, sim) {}
  // Only switches and counts, so no step ever needs a new shader.
  quality(step) { if (this.mirror) this.mirror.on = step.mirror; const { ao } = this.view.post; if (ao) ao.on = step.gtao; }
  newNight() {}
  restore() { this.mirror?.restore(); }
  bytes() { return this.mirror ? this.mirror.bytes() : 0; }
}
