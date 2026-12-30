// The colours of the night, from the lighting key, and when each one is used.
// Only numbers in here, so tests can check them.
import { LAST_LIGHT, SUNRISE } from './config.js';

export const KEY = {
  dusk: { sky: 0x6e3d9d, shade: 0x452445, lamp: 0xfec653, ground: 0x99558b, wall: 0xce7485, cheese: 0xf38a29 },
  deep: { sky: 0x0a157d, shade: 0x301f3a, lamp: 0xfdd358, ground: 0x875dad, wall: 0xad78b1, cheese: 0xf8a220 },
  midnight: { sky: 0x01134e, shade: 0x181532, lamp: 0xfca634, ground: 0x222b73, wall: 0x3e397b, cheese: 0xc06514 },
  dawn: { sky: 0xa698e0, shade: 0x5b385e, lamp: 0xfff8bf, ground: 0xc181a9, wall: 0xd58e9f, cheese: 0xfec428 },
};
// The moon's edge on each kind of character, and the colour a lantern turns them.
export const RIM = { bella: 0x6f7af4, indy: 0x6f7af4, cat: 0x7b6ffd, pom: 0x90aafe };
export const LAMP_ON = { bella: 0xf98b1f, indy: 0xf98b1f, cat: 0xfeaf47, pom: 0xfeb228 };

// Deep Night slides into Midnight over this stretch of the night, before the biggest waves.
export const PEAK_FROM = 0.27, PEAK_FULL = 0.41;

const clamp = v => Math.min(1, Math.max(0, v)), ease = v => v * v * (3 - 2 * v);
// How much of each colour set to use. `leak` is how far first light has got: 0 at 20 s to go, 1 at sunrise, 2 when the sun is up.
export function nightMix(time, dawnAt, light = 0) {
  const midnight = isFinite(dawnAt) ? ease(clamp((time / dawnAt - PEAK_FROM) / (PEAK_FULL - PEAK_FROM))) : 0;
  const left = dawnAt - time, leak = light ? 1 + ease(clamp(light / (SUNRISE * 0.55))) : isFinite(dawnAt) ? clamp(1 - left / LAST_LIGHT) : 0;
  return { deep: 1 - midnight, midnight, leak };
}

export const linear = hex => [16, 8, 0].map(s => { const v = (hex >> s & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
export const luminance = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
export const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = (a, b) => a.map((v, i) => v / b[i]), times = (a, k) => a.map(v => v * k);

// Everything in town is painted in its Deep Night colour. Any other hour is that paint under a different light,
// so each set comes down to a few multipliers. Moon and shade add up to the key's own ground colour.
const FILL = { dusk: 0.42, deep: 0.17, midnight: 0.2, dawn: 0.34 };      // the share of light that reaches the shadows; it used to be about half
const FIGURE = {                                                       // people and cats are lit apart from the town, so they always read
  dusk: [[0.72, 0.6, 0.62], [0.42, 0.32, 0.3]], deep: [[0.62, 0.6, 0.74], [0.4, 0.4, 0.42]],
  midnight: [[0.56, 0.6, 0.86], [0.42, 0.45, 0.5]], dawn: [[0.78, 0.7, 0.72], [0.5, 0.44, 0.34]],
};
export const LIGHTS = Object.fromEntries(Object.entries(KEY).map(([name, k]) => {
  const all = over(linear(k.ground), linear(KEY.deep.ground)), tint = over(linear(k.shade), linear(KEY.deep.ground)), f = FILL[name];
  // Shadows lean toward the key's shadow colour, but never go so dark that a cat could hide in one.
  const mean = v => (v[0] + v[1] + v[2]) / 3, shade = all.map((v, i) => f * (0.5 * v + 0.5 * tint[i] * mean(all) / mean(tint)));
  return [name, {
    sky: linear(k.sky), lamp: linear(k.lamp), shade, moon: all.map((v, i) => Math.max(0, v - shade[i])),
    cheese: over(linear(k.cheese), linear(KEY.deep.cheese)), fig: FIGURE[name][0], figMoon: FIGURE[name][1],
    lampK: { dusk: 0.7, deep: 0.95, midnight: 1, dawn: 0.12 }[name], rim: { dusk: 0.35, deep: 0.8, midnight: 1.25, dawn: 0.25 }[name],
  }];
}));
export { times };

// What the light model needs on top of the key's own colours, in linear light.
//   shadeK, moonK   lift the key's fill and moonlight, channel by channel, so that every hour stays bright enough to play in
//   shine           the moon's highlight on smooth things         mirror   the town and its sky, as polished things reflect them
//   stage           how much brighter the fight is than the town around it
export const NIGHT = {
  dusk: { shadeK: [1.7, 1.65, 1.75], moonK: [1.55, 1.5, 1.5], shine: [1.5, 1.1, 0.95], mirror: [0.5, 0.3, 0.42], stage: 0 },
  deep: { shadeK: [1.25, 1.5, 1.6], moonK: [0.98, 1.08, 1.12], shine: [1.5, 1.75, 2.3], mirror: [0.42, 0.4, 0.62], stage: 0.1 },
  midnight: { shadeK: [2.3, 1.9, 1.35], moonK: [3.6, 2.5, 1.35], shine: [1.2, 1.7, 2.6], mirror: [0.28, 0.34, 0.62], stage: 0.6 },
  dawn: { shadeK: [1, 1, 1], moonK: [1, 1, 1], shine: [1.9, 1.5, 1.2], mirror: [0.75, 0.6, 0.68], stage: 0 },
};

// The last touch for each hour, on what the screen shows (0 to 1). post.js bakes these into one small colour table.
//   exposure   before the tone curve               shadows, lights   what is added to the dark and the bright end
//   color      saturation in the dark, in the light          contrast   0 leaves it alone, 1 is a full S-curve
export const GRADES = {
  dusk: { exposure: 1.3, shadows: [0.02, -0.02, 0.06], lights: [0.03, 0.005, -0.03], color: [0.95, 1.04], contrast: 0.16 },
  deep: { exposure: 1, shadows: [-0.01, -0.015, 0.07], lights: [0.04, 0.01, -0.04], color: [0.9, 1.05], contrast: 0.18 },
  midnight: { exposure: 1.06, shadows: [-0.02, 0, 0.08], lights: [0.05, 0.01, -0.05], color: [0.88, 1.06], contrast: 0.16 },
  dawn: { exposure: 1.05, shadows: [0.03, -0.01, 0.05], lights: [0.04, 0.015, -0.02], color: [0.95, 1.03], contrast: 0.12 },
};
