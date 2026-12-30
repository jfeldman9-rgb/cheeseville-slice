// Bella's moves by name, and the Night One lesson that teaches them. The buttons, key hints, pop-ups and lesson all
// use these names, so they always agree. No DOM and no rendering in here, so tests can drive it.
export const MOVES = {
  swipe: { name: 'Paw Swipe', shout: 'PAW SWIPE!', key: 'J', does: 'Swats cats in front. Every third hit is a crown headbutt!' },
  butt: { name: 'Crown Headbutt', shout: 'CROWN HEADBUTT!' },          // the third hit of the combo, so it has no button
  bark: { name: 'Bark', shout: 'BARK!', key: 'K', does: 'A sound blast that shoves back every cat in front.' },
  roll: { name: 'Roll', shout: 'CHEESE ROLL!', key: 'Space', does: 'Bowl cats over on a cheese wheel. Nothing can hurt you!' },
};
export const LESSONS = ['swipe', 'bark', 'roll'];
export const KEY_HINT = `WASD to run. ${LESSONS.map(k => `${MOVES[k].key}: ${MOVES[k].name}`).join('. ')}.`;

// Which button's move this event shows Bella using, and which move has just landed on a cat.
export const usedBy = e => ({ swing: 'swipe', bark: 'bark', roll: 'roll' })[e.type] || null;
export function landedBy(e) {
  if (e.type === 'strike') return e.n > 0 ? e.third ? 'butt' : 'swipe' : null;
  if (e.type === 'bark') return e.n > 0 ? 'bark' : null;
  return e.type === 'bowl' ? 'roll' : null;
}

// Three prompts, one per button. Each moves on when the player uses the move, or by itself after a few seconds.
// Times are in seconds of night, so pausing the game pauses the lesson.
export const LESSON_FROM = 4.5, LESSON_WAIT = 6, LESSON_CHEER = 0.9;
export class Lesson {
  constructor() { this.over = false; this.here = false; this.step = -1; this.learned = false; this.until = 0; }
  // Only Night One has a lesson, and once it is finished or skipped a retry does not repeat it.
  begin(night) { this.here = night === 0 && !this.over; this.step = -1; this.learned = false; }
  get on() { return this.here && this.step >= 0; }
  get move() { return this.on ? LESSONS[this.step] : null; }
  used(move, time) { if (move && move === this.move && !this.learned) { this.learned = true; this.until = time + LESSON_CHEER; } }
  tick(time) {
    if (!this.here || time < (this.on ? this.until : LESSON_FROM)) return;
    this.step++; this.learned = false; this.until = time + LESSON_WAIT;
    if (this.step >= LESSONS.length) this.skip();
  }
  skip() { this.over = true; this.here = false; this.step = -1; }
}
