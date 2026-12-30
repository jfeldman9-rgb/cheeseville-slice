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
    lampK: { dusk: 0.62, deep: 0.88, midnight: 0.9, dawn: 0.12 }[name], rim: { dusk: 0.35, deep: 0.8, midnight: 1.25, dawn: 0.25 }[name],
  }];
}));
export { times };

// What the light model needs on top of the key's own colours, in linear light.
//   shadeK, moonK   turn the key's fill and moonlight, channel by channel: cool stone, so that warmth is left to lanterns, cheese and Bella.
//                   The fill is strong enough that stone in the shade stays a clear step lighter than black fur: a dark fighter must never sink into the ground
//   shine           the moon's highlight on smooth things         mirror   the town and its sky, as polished things reflect them
//   stage           how much brighter the fight is than the key asks for. The town around it is darker by half as much
export const NIGHT = {
  dusk: { shadeK: [1.5, 1.45, 1.9], moonK: [1.5, 1.3, 1.42], shine: [1.6, 1.1, 1], mirror: [0.5, 0.3, 0.42], stage: 0 },
  deep: { shadeK: [2.05, 2.8, 3.85], moonK: [0.7, 0.94, 1.18], shine: [1.5, 1.95, 2.7], mirror: [0.36, 0.42, 0.66], stage: 0.5 },
  midnight: { shadeK: [5.2, 6.6, 5], moonK: [2.6, 2.75, 1.6], shine: [1.1, 1.9, 2.9], mirror: [0.22, 0.36, 0.62], stage: 0.66 },
  dawn: { shadeK: [0.68, 0.7, 1.25], moonK: [1.56, 1.06, 0.68], shine: [2.9, 1.7, 0.9], mirror: [0.85, 0.6, 0.66], stage: 0.12 },
};

// The air of each hour, in linear light. backdrop.js mixes these for everyone who needs them, and the morning mixes in `dawn` as it comes.
//   haze    what far things fade into          mist    what lies low between the houses, by moonlight       thick    how much of it there is, 0 to 1
//   top, low, glow    the sky overhead, along the horizon, and round the moon                                cloud    the lit side of the clouds
export const AIR = {
  dusk: { haze: [0.19, 0.085, 0.26], mist: [0.5, 0.27, 0.55], thick: 0.55, top: [0.036, 0.024, 0.15], low: [0.5, 0.13, 0.27], glow: [1.05, 0.44, 0.2], cloud: [0.85, 0.3, 0.32] },
  deep: { haze: [0.034, 0.066, 0.165], mist: [0.24, 0.34, 0.58], thick: 0.95, top: [0.004, 0.008, 0.04], low: [0.024, 0.06, 0.18], glow: [0.16, 0.25, 0.5], cloud: [0.1, 0.15, 0.3] },
  midnight: { haze: [0.014, 0.05, 0.11], mist: [0.13, 0.275, 0.44], thick: 1, top: [0.002, 0.006, 0.026], low: [0.012, 0.046, 0.12], glow: [0.1, 0.22, 0.42], cloud: [0.055, 0.12, 0.22] },
  dawn: { haze: [0.46, 0.25, 0.28], mist: [0.86, 0.48, 0.33], thick: 0.62, top: [0.15, 0.2, 0.5], low: [1.05, 0.5, 0.34], glow: [1.5, 0.82, 0.36], cloud: [1.25, 0.62, 0.46] },
};

// How bright each hour is before the tone curve. The colours of the finished picture are in assets/lut/, made by tools/make-lut.mjs.
export const EXPOSURE = { dusk: 1.16, deep: 0.97, midnight: 1.12, dawn: 0.78 };
