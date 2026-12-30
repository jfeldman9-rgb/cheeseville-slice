// Bakes the colour grade of each hour into assets/lut/grades.js. post.js runs every finished pixel through one of these tables, or a mix of two.
//   node tools/make-lut.mjs             writes assets/lut/grades.js
//   node tools/make-lut.mjs --check     only says whether that file still matches the recipes below
//   node tools/make-lut.mjs --strips=folder    also writes each table as a 1024 x 32 picture, the way paint programs show them
//
// A table says what each colour the screen could show turns into: SIZE steps of red, by SIZE of green, by SIZE of blue. The work is done in Oklab,
// where a step is as big as it looks, so stone can turn from purple to slate without its brightness moving, and gold can deepen without going brown.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SIZE = 32, FILE = fileURLToPath(new URL('../assets/lut/grades.js', import.meta.url));
const { min, max, cbrt, atan2, cos, sin, hypot, PI, abs, round } = Math, clamp = v => min(1, max(0, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// The recipes. Brightness runs from 0 to 1 and is Oklab's: 0.25 is a deep shadow, 0.5 is stone by moonlight, 0.85 is a lantern.
//   curve    [toe, shoulder, middle]: how hard darks under the middle go down, and lights over it go up       lift    how far black itself is raised
//   gain     brighter or darker all over
//   dark, light    what shadows and highlights lean toward: [green to red, blue to yellow]
//   color    how much colour is left in shadows, in the middle and in highlights
//   hues     [degrees, half-width, turn by, times this much colour, brighter by]. 29 red, 60 orange, 90 gold, 142 green, 195 teal, 264 blue, 305 violet, 345 rose
export const RECIPES = {
  // The title and the planning map: a violet evening with the last of the sun in it.
  dusk: { curve: [0.58, 0.3, 0.64], lift: 0.01, gain: 1, dark: [0.012, -0.036], light: [0.01, 0.03], color: [0.98, 1.04, 1.1], hues: [[308, 34, -14, 0.86, 0], [345, 30, 10, 1, 0], [62, 30, 4, 1.1, 0]] },
  // Deep Night: moonlit blue stone, indigo shadows, honey lanterns.
  deep: { curve: [0.7, 0.26, 0.65], lift: 0.006, gain: 1, dark: [-0.006, -0.046], light: [0.008, 0.034], color: [1.02, 1.08, 1.2], hues: [[306, 40, -28, 0.92, 0], [270, 26, -8, 1.04, 0], [350, 34, 24, 1, 0], [62, 32, 5, 1.16, 0], [25, 18, 0, 1.1, 0], [195, 24, 0, 1.08, 0.01]] },
  // Midnight: colder and harder. Blue leans to teal, and whatever is warm burns against it.
  midnight: { curve: [1.02, 0.16, 0.55], lift: 0.003, gain: 1, dark: [-0.019, -0.046], light: [0.012, 0.042], color: [1.05, 1.1, 1.22], hues: [[300, 40, -25, 0.96, 0], [264, 30, -12, 1.03, 0], [350, 34, 22, 1, 0], [62, 32, 5, 1.15, 0], [25, 18, 0, 1.1, 0], [195, 24, 2, 1.04, 0]] },
  // Dawn: gold in the light, violet in the shadows, and roofs that glow like honey.
  dawn: { curve: [0.72, 0.4, 0.65], lift: 0.009, gain: 1, dark: [0.02, -0.05], light: [0.02, 0.055], color: [1.12, 1.14, 1.2], hues: [[300, 40, 10, 1, 0], [264, 30, 16, 1.05, 0], [345, 34, 12, 1.06, 0], [60, 24, 0, 1.14, 0], [90, 28, -16, 1.06, 0.01], [125, 20, -6, 1, 0], [195, 24, 0, 1.06, 0]] },
};

const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, screen = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
export function toLab([r, g, b]) {
  r = linear(r); g = linear(g); b = linear(b); const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const light = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
// Back to the screen. A colour it cannot show loses colour, not brightness or hue, until it can.
export function toScreen([L, a, b]) {
  const fits = k => light([L, a * k, b * k]).every(v => v >= -0.0005 && v <= 1.0005); let k = 1;
  if (!fits(1)) { let lo = 0, hi = 1; for (let i = 0; i < 14; i++) { k = (lo + hi) / 2; if (fits(k)) lo = k; else hi = k; } k = lo; }
  return light([L, a * k, b * k]).map(v => screen(clamp(v)));
}
// One colour through one recipe. Both are what the screen shows, 0 to 1.
export function grade(r, rgb) {
  let [L, a, b] = toLab(rgb); const [toe, shoulder, mid] = r.curve, was = L;
  const bend = L < mid ? mid * (L / mid) ** (1 + toe) : 1 - (1 - mid) * ((1 - L) / (1 - mid)) ** (1 + shoulder); L = min(1, r.lift + (1 - r.lift) * bend * r.gain);
  let C = hypot(a, b), h = atan2(b, a) * 180 / PI; const cast = min(1, C / 0.05), base = h;         // greys have no hue of their own, so nothing turns them
  for (const [at, wide, turn, sat, up] of r.hues) { const d = abs((base - at + 540) % 360 - 180), w = d < wide ? (0.5 + 0.5 * cos(d / wide * PI)) * cast : 0; h += turn * w; C *= 1 + (sat - 1) * w; L += up * w * was; }
  C *= was < 0.5 ? r.color[0] + (r.color[1] - r.color[0]) * smooth(0.1, 0.5, was) : r.color[1] + (r.color[2] - r.color[1]) * smooth(0.5, 0.85, was);
  const dark = (1 - smooth(0.12, 0.62, was)) * smooth(0, 0.14, was), bright = smooth(0.52, 0.92, was) * (1 - 0.55 * smooth(0.92, 1, was)); a = C * cos(h * PI / 180) + r.dark[0] * dark + r.light[0] * bright; b = C * sin(h * PI / 180) + r.dark[1] * dark + r.light[1] * bright;
  return toScreen([L, a, b]);
}
export function table(r, size = SIZE) {
  const t = new Uint8Array(size ** 3 * 3); let i = 0; for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let x = 0; x < size; x++) for (const v of grade(r, [x / (size - 1), g / (size - 1), b / (size - 1)])) t[i++] = round(v * 255); return t;
}
// Each number is stored as its distance from its left neighbour, and at the start of a row from the row above. Those are small and alike, so the file zips to almost nothing.
export const pack = (t, size = SIZE) => { const row = size * 3; return Buffer.from(t.map((v, i) => v - (i % row >= 3 ? t[i - 3] : i >= row ? t[i - row] : 0) & 255)).toString('base64'); };
export const file = () => `// Made by tools/make-lut.mjs. Change the recipes there and run it again; do not edit this by hand.
// One ${SIZE} x ${SIZE} x ${SIZE} table of colours for each hour, packed as differences. post.js unpacks them.
export const SIZE = ${SIZE};
export const HOURS = {
${Object.entries(RECIPES).map(([n, r]) => `  ${n}: '${pack(table(r))}',`).join('\n')}
};
`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), made = file(), strips = args.find(a => a.startsWith('--strips='))?.slice(9);
  if (args.includes('--check')) { const same = fs.existsSync(FILE) && fs.readFileSync(FILE, 'utf8') === made; console.log(same ? 'assets/lut/grades.js matches the recipes' : 'assets/lut/grades.js is out of date: run node tools/make-lut.mjs'); process.exitCode = same ? 0 : 1; }
  else { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, made); console.log(`${FILE}: ${Object.keys(RECIPES).join(', ')}, ${(made.length / 1024).toFixed(0)} KB`); }
  if (strips) { const { writePng } = await import('./grade.mjs'); fs.mkdirSync(strips, { recursive: true }); for (const [n, r] of Object.entries(RECIPES)) { const t = table(r), data = new Uint8Array(SIZE ** 3 * 3); for (let b = 0; b < SIZE; b++) for (let g = 0; g < SIZE; g++) data.set(t.subarray((b * SIZE + g) * SIZE * 3, (b * SIZE + g + 1) * SIZE * 3), (g * SIZE * SIZE + b * SIZE) * 3); writePng(`${strips}/${n}.png`, { w: SIZE * SIZE, h: SIZE, data }); } }
}
