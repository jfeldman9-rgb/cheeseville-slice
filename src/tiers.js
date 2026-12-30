// Two sets of picture settings: one for phones and tablets, one for everything else. No rendering in here.
//
// quality.js walks down `steps` when frames run rough and back up when they run smoothly. A step may only change sizes,
// counts and uniforms: nothing in it makes the graphics chip build a new shader, so a step never costs a stutter.
//   ratio     scene pixels per CSS pixel, before the caps below
//   sprites   share of the effect sprites       fog    share of the fog cards
//   figures   redraw the fighters' shadows every n frames
//   bloom     how many sizes the glow is built from           wet    long lantern streaks on the ground, 0 to 1
//   half      draw every second frame, for an even 30 fps
//   mirror    puddles show the town, drawn a second time from below (mirror.js)      gtao   shade where things meet (gtao.js). Both desktop only
const full = { ratio: 2, sprites: 1, fog: 1, figures: 1, bloom: 4, wet: 1, half: false, mirror: false, gtao: false };
const walk = list => list.reduce((all, s) => [...all, { ...(all.at(-1) || full), ...s }], []);

const phone = walk([{ ratio: 2 }, { ratio: 1.75 }, { ratio: 1.5, sprites: 0.75 }, { fog: 0.5, sprites: 0.5, figures: 2 }, { ratio: 1.3, bloom: 3, wet: 0 }, { ratio: 1.15 }]);
phone.push({ ...phone[2], half: true });
const desk = walk([{ ratio: 2, mirror: true, gtao: true }, { ratio: 1.7 }, { mirror: false }, { gtao: false }, { ratio: 1.4 }]);
desk.push({ ...phone[2], ratio: 1.15 }, { ...desk[2], half: true });

export const TIERS = {
  // hdr: the scene's number format. r11 is 4 bytes a pixel and coarse in dark blue, half is 8 and smooth.
  // depth: bits a sample. 16 is enough because view.js keeps the near limit as far out as the town allows.   stone: size of the paving picture.
  // maps: shadow map sizes for the fighters and the town.   most: scene pixels never go above this.
  // sprites, fog: how many the later sessions may have at full quality.
  // extras: what only a desktop has, see desktop.js. A phone has none, so nothing below can cost it anything.
  //   most: pixels in the mirrored picture   flood: how much more water stands in the street   glow: 2 builds the glow from half size, not a quarter
  //   leaves: greenery along the walls, 1 is all of it   sparks: how many bits a blow throws, against a phone's 1   air: fireflies, sparks over the lanterns, petals
  phone: { name: 'phone', hdr: 'r11', samples: 4, depth: 16, stone: 896, maps: { figures: 1024, town: 1024 }, most: 3.7e6, start: 1, steps: phone, sprites: 512, fog: 24 },
  desktop: { name: 'desktop', hdr: 'half', samples: 4, depth: 24, stone: 2048, maps: { figures: 2048, town: 2048 }, most: 3.7e6, start: 0, steps: desk, sprites: 2048, fog: 48,
    extras: { most: 0.95e6, flood: 1, glow: 2, gtao: true, leaves: 1, sparks: 2.2, air: { flies: 60, sparks: 114, petals: 70 } } },
};
// ?tier=phone or ?tier=desktop decides. Otherwise a touch screen means phone.
export function tierFor(params, touch) { return TIERS[params.get('tier')] || (touch ? TIERS.phone : TIERS.desktop); }

// How many scene pixels per CSS pixel for a w x h page: what the step asks for, never sharper than the screen, never over the cap.
export function ratioFor(tier, step, w, h, screen = 1) { return Math.min(step.ratio, screen, Math.sqrt(tier.most / Math.max(1, w * h))); }
