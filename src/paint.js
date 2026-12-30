// The colours of the hour, and the one door to everything that lights the town. The light itself is in light.js; what
// things are made of is in mat-town.js, mat-street.js and mat-figure.js.
import * as T from 'three';
import { LIGHTS, NIGHT } from './sky.js';
import { LIGHT } from './light.js';

export { LIGHT, glowMap, refreshGlow } from './light.js';
export { town } from './mat-town.js';
export { street, SEAM } from './mat-street.js';
export { figure } from './mat-figure.js';

// Move the whole town toward an hour. mix: weights for dusk, deep, midnight and dawn. leak: how far the morning has come, 0 to 2.
const NAMES = ['dusk', 'deep', 'midnight', 'dawn'], now = { dusk: 1, deep: 0, midnight: 0, dawn: 0 };
export const hour = now;
const blend = (u, key, from = LIGHTS) => { let r = 0, g = 0, b = 0; for (const n of NAMES) { const w = now[n], c = from[n][key]; if (w) { r += c[0] * w; g += c[1] * w; b += c[2] * w; } } return u.setRGB(r, g, b); };
const lifted = (u, key) => { blend(u, key); blend(tmp, key + 'K', NIGHT); return u.multiply(tmp); };
export function setHour(to, k, front, day) {
  let all = 0; for (const n of NAMES) { now[n] += ((to[n] || 0) - now[n]) * k; if (now[n] < 0.002) now[n] = 0; all += now[n]; } for (const n of NAMES) now[n] /= all || 1;
  lifted(LIGHT.uShade.value, 'shade'); lifted(LIGHT.uMoon.value, 'moon'); blend(LIGHT.uCheese.value, 'cheese'); blend(LIGHT.uFig.value, 'fig'); blend(LIGHT.uFigMoon.value, 'figMoon'); blend(LIGHT.uLamp.value, 'lamp');
  blend(LIGHT.uShine.value, 'shine', NIGHT); blend(LIGHT.uSkyUp.value, 'mirror', NIGHT);
  LIGHT.uStage.value.z = NAMES.reduce((a, n) => a + NIGHT[n].stage * now[n], 0);
  LIGHT.uLampK.value = NAMES.reduce((a, n) => a + LIGHTS[n].lampK * now[n], 0); LIGHT.uRimK.value = NAMES.reduce((a, n) => a + LIGHTS[n].rim * now[n], 0); LIGHT.uFront.value = front; LIGHT.uDay.value = day;
}
const tmp = new T.Color();
export const skyColor = (out, leak) => { blend(out, 'sky'); return leak > 0 ? out.lerp(tmp.setRGB(...LIGHTS.dawn.sky), Math.min(1, leak * 0.62)) : out; };
