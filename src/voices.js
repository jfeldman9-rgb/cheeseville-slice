// Every sound in Cheeseville, worked out from arithmetic. Nothing is recorded, licensed or downloaded.
// Each voice is a short mono clip, rendered once and then played at any pitch. No browser audio in here, so tests can
// measure the clips. `key` is the clip's own pitch as a MIDI note (62 is the D above middle C).
export const RATE = 32000;
const TAU = Math.PI * 2, { sin, exp, tan, min, max, pow, abs, floor, tanh } = Math;
export const hz = m => 440 * pow(2, (m - 69) / 12);

// The same "random" every time, so two builds sound the same.
let seed = 1; const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const clip = (secs, f) => { seed = 7919 + floor(secs * 1e4); const n = floor(secs * RATE), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i / RATE, i); return a; };
// A filter whose pitch can move while it runs.
function filter() {
  let a = 0, b = 0;
  return (x, f, q = 0.7) => { const g = tan(Math.PI * min(f, RATE * 0.45) / RATE), k = 1 / q, a1 = 1 / (1 + g * (g + k)), v3 = x - b, v1 = a1 * a + g * a1 * v3, v2 = b + g * a1 * a + g * g * a1 * v3; a = 2 * v1 - a; b = 2 * v2 - b; return { low: v2, band: v1 * k, high: x - k * v1 - v2 }; };
}
// A buzzy tone without the fizz a plain sawtooth has.
function saw() { let p = 0; return f => { const d = f / RATE; p += d; if (p >= 1) p -= 1; let v = 2 * p - 1; if (p < d) { const t = p / d; v -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; v -= t * t + t + t + 1; } return v; }; }
function tone() { let p = 0; return f => { p += f / RATE; if (p >= 1) p -= 1; return sin(p * TAU); }; }
// Glide through points: [[time, value], ...], easing between them.
const glide = (pts, t) => { for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, u] = pts[i - 1], [b, v] = pts[i], k = (t - a) / (b - a); return u + (v - u) * k * k * (3 - 2 * k); } return pts[pts.length - 1][1]; };
const swell = (t, up, end, down) => min(1, t / up) * min(1, max(0, end - t) / down);
const partials = (t, f, list) => { let v = 0; for (const [r, g, d] of list) v += sin(TAU * f * r * t) * g * exp(-t * d); return v; };

// A cat: a buzzy tone through two moving filters, which are its mouth opening and closing, and a fixed one for its nose.
function cat(secs, pitch, one, two, { up = 0.03, down = 0.09, growl = 0, air = 0.05, wob = 0.008 } = {}) {
  const s = saw(), f1 = filter(), f2 = filter(), nose = filter(), top = filter();
  return clip(secs, t => {
    const f = glide(pitch, t) * (1 + wob * sin(TAU * 6.5 * t)), x = s(f) * (1 - growl * (0.5 + 0.5 * sin(TAU * 37 * t))) + noise() * air;
    const v = f1(x, glide(one, t), 5).band * 0.9 + f2(x, glide(two, t), 6).band * 0.75 + nose(x, 3250, 3).band * 0.5 + top(x, 500).low * 0.2; return tanh(v * 1.5) * swell(t, up, secs, down);
  });
}
const plucked = (secs, f, bright, damp) => { const n = Math.round(RATE / f), line = new Float32Array(n), lp = filter(); return clip(secs, (t, i) => { if (i < n) line[i] = lp(noise(), bright).low * 1.6; const k = i % n, j = (k + 1) % n, v = line[k]; line[k] = (line[k] * 0.5 + line[j] * 0.5) * damp; return v; }); };
const hiss = (secs, sweep, q, env, kind = 'band') => { const f = filter(); return clip(secs, t => f(noise(), glide(sweep, t), q)[kind] * env(t)); };
const mix = (...parts) => { const n = max(...parts.map(p => p[0].length + floor((p[2] || 0) * RATE))), a = new Float32Array(n); for (const [b, g, at = 0] of parts) { const o = floor(at * RATE); for (let i = 0; i < b.length; i++) a[i + o] += b[i] * g; } return a; };

// name: { key, gain it should peak at, make }
export const VOICES = {
  // ---- cats ----
  meow: { key: 69, peak: 0.7, make: () => cat(0.35, [[0, 330], [0.12, 520], [0.35, 260]], [[0, 330], [0.12, 980], [0.35, 420]], [[0, 1100], [0.1, 2050], [0.35, 820]]) },
  sing: { key: 62, peak: 0.62, make: () => cat(0.42, [[0, 262], [0.05, 293.7], [0.34, 293.7], [0.42, 272]], [[0, 330], [0.08, 880], [0.42, 430]], [[0, 1000], [0.08, 1650], [0.42, 780]], { down: 0.12, air: 0.03 }) },
  nya: { key: 62, peak: 0.62, make: () => cat(0.2, [[0, 280], [0.03, 293.7], [0.2, 290]], [[0, 420], [0.04, 1000], [0.2, 700]], [[0, 1500], [0.04, 2000], [0.2, 1500]], { up: 0.012, down: 0.07 }) },
  mew: { key: 72, peak: 0.55, make: () => cat(0.26, [[0, 430], [0.26, 690]], [[0, 420], [0.12, 760], [0.26, 620]], [[0, 1600], [0.26, 2300]], { down: 0.06 }) },
  yowl: { key: 76, peak: 0.6, make: () => cat(0.46, [[0, 470], [0.12, 880], [0.28, 720], [0.46, 480]], [[0, 700], [0.12, 1250], [0.46, 640]], [[0, 1700], [0.14, 2400], [0.46, 1100]], { growl: 0.45, air: 0.12 }) },
  hiss: { key: 69, peak: 0.4, make: () => hiss(0.3, [[0, 3200], [0.08, 5200], [0.3, 3800]], 1.1, t => swell(t, 0.02, 0.3, 0.2) * (0.8 + 0.2 * sin(TAU * 45 * t))) },
  bark: { key: 72, peak: 0.85, make: () => cat(0.19, [[0, 420], [0.035, 800], [0.19, 330]], [[0, 620], [0.03, 1200], [0.19, 560]], [[0, 1500], [0.03, 2300], [0.19, 1100]], { up: 0.006, down: 0.09, growl: 0.35, air: 0.4 }) },

  // ---- one instrument for each cheese, and one for the sword ----
  marimba: { key: 62, peak: 0.8, make: () => { const f = hz(62), lp = filter(); return clip(0.5, t => partials(t, f, [[1, 1, 7], [3.93, 0.32, 19], [9.4, 0.1, 45]]) + lp(noise(), 900).low * exp(-t * 160) * 0.9); } },                        // Cheddar wall
  bass: { key: 38, peak: 0.95, make: () => { const f = hz(38), s = plucked(0.55, f, 900, 0.995), slap = hiss(0.03, [[0, 2600]], 0.8, t => exp(-t * 130)), o = tone(); const body = clip(0.55, t => o(f * (1 + 0.5 * exp(-t * 60))) * exp(-t * 6.5)); return mix([s, 0.9], [body, 0.8], [slap, 0.7]); } },     // Swiss and Brie: an upright bass, slapped
  brass: { key: 50, peak: 0.85, make: () => { const f = hz(50), a = saw(), b = saw(), c = saw(), lp = filter(); return clip(0.48, t => { const up = 1 - 0.09 * exp(-t * 55), x = a(f * up) + b(f * up * 1.4983) * 0.8 + c(f * up * 2.004) * 0.7; return tanh(lp(x, 500 + 3300 * exp(-t * 9) * min(1, t / 0.018), 1.3).low * 1.1) * swell(t, 0.008, 0.48, 0.2) * (0.5 + 0.5 * exp(-t * 7)); }); } },      // Gouda Gun
  snare: { key: 60, peak: 0.75, make: () => { const h = filter(), wires = filter(), o = tone(); return clip(0.2, t => { const n = noise(); return h(n, 2300, 0.6).band * exp(-t * 26) * 1.4 + wires(n, 5200).high * exp(-t * 19) * 0.55 + o(190 + 60 * exp(-t * 90)) * exp(-t * 30) * 0.6; }); } },                         // mozzarella net, first half
  violin: { key: 74, peak: 0.6, make: () => { const f = hz(74), a = saw(), b = saw(), lp = filter(), r1 = filter(), r2 = filter(); return clip(0.85, t => { const v = 1 + 0.0065 * sin(TAU * 5.6 * t) * min(1, t * 5), x = a(f * v) + b(f * v * 1.004) * 0.6, y = lp(x, 3600).low; return (y * 0.5 + r1(y, 1050, 3).band * 0.8 + r2(y, 2700, 4).band * 0.45) * pow(min(1, t / 0.42), 1.7) * min(1, (0.85 - t) / 0.24); }); } },            // mozzarella net, the swell after it
  harpsi: { key: 74, peak: 0.6, make: () => { const f = hz(74); return clip(0.55, t => { let v = 0; for (let h = 1; h <= 14; h++) if (f * h < 14500) v += sin(TAU * f * h * t + h) * pow(h, -0.55) * exp(-t * (4.5 + h * 1.3)); return v * 0.4 + noise() * exp(-t * 420) * 0.5; }); } },                               // Indy's sword

  // ---- the band ----
  tuba: { key: 38, peak: 0.85, make: () => { const f = hz(38), a = saw(), o = tone(), lp = filter(); return clip(0.36, t => { const up = 1 - 0.12 * exp(-t * 45); return tanh((lp(a(f * up), 700 + 1300 * exp(-t * 13), 1.3).low * 1.25 + o(f * up) * 0.3) * 1.3) * swell(t, 0.012, 0.36, 0.15); }); } },             // phone speakers play little below 300 Hz, so its tune is in the overtones
  pizz: { key: 62, peak: 0.6, make: () => plucked(0.3, hz(62), 4800, 0.99).map((v, i) => v * exp(-i / RATE * 7)) },
  reed: { key: 50, peak: 0.5, make: () => { const f = hz(50), lp = filter(), o = saw(), o2 = saw(); return clip(0.42, t => lp((o(f) - o2(f * 2.0005) * 0.5) * 0.8, 1500 + 900 * min(1, t * 12), 1.6).low * swell(t, 0.025, 0.42, 0.12)); } },          // a sneaky bass clarinet
  box: { key: 74, peak: 0.6, make: () => { const f = hz(74); return clip(0.8, t => partials(t, f, [[1, 1, 4.5], [2.01, 0.28, 8], [3.02, 0.2, 12], [5.8, 0.18, 24]]) + noise() * exp(-t * 700) * 0.2); } },              // a music box, for the evening
  kick: { key: 36, peak: 0.95, make: () => { const o = tone(), skin = tone(), lp = filter(); return clip(0.2, t => o(48 + 100 * exp(-t * 42)) * exp(-t * 17) * 0.8 + skin(170 + 260 * exp(-t * 60)) * exp(-t * 34) * 0.55 + lp(noise(), 3200).low * exp(-t * 260) * 0.7); } },
  hat: { key: 60, peak: 0.3, make: () => hiss(0.055, [[0, 8200]], 0.8, t => exp(-t * 75), 'high') },
  crown: { key: 74, peak: 0.75, make: () => { const f = hz(74), o = tone(); return clip(0.75, t => partials(t, f, [[1, 1, 4.2], [2.756, 0.42, 8], [5.404, 0.2, 15], [8.93, 0.08, 26]]) + o(150 + 120 * exp(-t * 50)) * exp(-t * 28) * 0.9); } },    // Bella's crown, ringing on somebody's helmet
  bell: { key: 86, peak: 0.45, make: () => { const f = hz(86); return clip(0.7, t => partials(t, f, [[1, 1, 5], [2.4, 0.3, 11], [0.5, 0.25, 6]])); } },

  // ---- the town ----
  twang: { key: 50, peak: 0.8, make: () => { const a = saw(), o = tone(), lp = filter(), wet = hiss(0.16, [[0, 1500], [0.16, 280]], 1.6, t => exp(-t * 24)); return mix([clip(0.42, t => { const f = 90 + 310 * exp(-t * 8.5), x = o(f) * 0.8 + a(f) * 0.45; return lp(x, 700 + 1800 * exp(-t * 10), 2.2).low * (1 + 0.45 * sin(TAU * 26 * t) * exp(-t * 5)) * exp(-t * 5.2); }), 0.9], [wet, 1.1, 0.015]); } },      // a net: rubber falling from 400 to 90 Hz, then something wet
  rumble: { key: 36, peak: 0.85, make: () => { const lo = filter(), mid = filter(), o = tone(); return clip(1.6, t => { const n = noise(), grind = 0.6 + 0.4 * sin(TAU * 15 * t + 2 * sin(TAU * 3.1 * t)); return tanh((lo(n, 105, 1.4).low * 5.5 + o(41 + 5 * sin(TAU * 2 * t)) * 0.4 + mid(n, 430 + 150 * sin(TAU * 1.3 * t), 1.6).band * 0.42 * grind) * grind) * swell(t, 0.12, 1.6, 0.25); }); } },
  clunk: { key: 42, peak: 0.95, make: () => { const o = tone(), lp = filter(); return clip(0.55, t => partials(t, 118, [[1, 0.7, 7], [1.51, 0.5, 9], [2.34, 0.42, 11], [3.62, 0.3, 14], [5.87, 0.2, 20], [9.1, 0.12, 34]]) * 0.6 + o(48 + 60 * exp(-t * 40)) * exp(-t * 11) + lp(noise(), 2400).low * exp(-t * 90) * 0.8); } },
  knock: { key: 57, peak: 0.95, make: () => { const o = tone(), lp = filter(); return clip(0.2, t => partials(t, 235, [[1, 0.9, 32], [2.32, 0.5, 48], [4.1, 0.22, 80]]) + o(82 + 70 * exp(-t * 70)) * exp(-t * 24) * 0.8 + lp(noise(), 1800).low * exp(-t * 240)); } },
  helmet: { key: 74, peak: 0.55, make: () => { const hit = (g, f) => clip(0.26, t => partials(t, f, [[1, 1, 15], [1.47, 0.7, 18], [2.09, 0.55, 22], [2.92, 0.4, 30], [4.4, 0.22, 44]]) * g); return mix([hit(0.6, 610), 1], [hit(0.3, 700), 1, 0.2], [hit(0.16, 760), 1, 0.33]); } },
  splat: { key: 60, peak: 0.75, make: () => { const o = tone(), drip = tone(); return mix([hiss(0.2, [[0, 1900], [0.2, 260]], 1, t => exp(-t * 18), 'low'), 1.4], [clip(0.14, t => o(170 * exp(-t * 7) + 45) * exp(-t * 20)), 0.9], [clip(0.07, t => drip(520 + 900 * t / 0.07) * exp(-t * 55)), 0.3, 0.13], [clip(0.05, t => drip(700 + 900 * t / 0.05) * exp(-t * 60)), 0.2, 0.21]); } },
  whoosh: { key: 60, peak: 0.4, make: () => hiss(0.2, [[0, 480], [0.08, 1900], [0.2, 520]], 1.4, t => sin(min(1, t / 0.2) * Math.PI)) },
  snuff: { key: 60, peak: 0.35, make: () => hiss(0.24, [[0, 1500], [0.24, 260]], 1.2, t => swell(t, 0.01, 0.24, 0.18)) },
  relight: { key: 81, peak: 0.45, make: () => mix([hiss(0.22, [[0, 300], [0.22, 2600]], 1.5, t => swell(t, 0.05, 0.22, 0.1)), 0.8], [clip(0.32, t => partials(t, hz(81), [[1, 0.5, 9], [2.7, 0.2, 16]])), 0.7, 0.07]) },
  thud: { key: 48, peak: 0.85, make: () => { const o = tone(), lp = filter(); return clip(0.18, t => o(62 + 120 * exp(-t * 38)) * exp(-t * 19) + lp(noise(), 1100).low * exp(-t * 60) * 0.8); } },
  pop: { key: 72, peak: 0.55, make: () => { const o = tone(); return clip(0.1, t => o(280 + 7000 * t) * exp(-t * 32)); } },
  tap: { key: 72, peak: 0.4, make: () => clip(0.05, t => sin(TAU * 1150 * t) * exp(-t * 90) + noise() * exp(-t * 600) * 0.3) },
  roll: { key: 40, peak: 0.6, make: () => { const lp = filter(), o = tone(); return clip(0.7, t => (lp(noise(), 240, 1.2).low * 3 + o(74 + 14 * sin(TAU * 9 * t)) * 0.4) * (0.55 + 0.45 * sin(TAU * 9 * t)) * swell(t, 0.04, 0.7, 0.3)); } },
  bird: { key: 96, peak: 0.4, make: () => { const o = tone(); return clip(0.48, t => { const n = floor(t / 0.12), u = t % 0.12 / 0.12, f = [2500 + 1300 * u, 3500 - 900 * u, 2700 + 500 * sin(u * 25), 3100 + 900 * u][n] || 3000; return o(f) * sin(min(1, u * 1.35) * Math.PI) * (u < 0.74 ? 1 : 0); }); } },
};

// Render one voice and level it, so every clip peaks where the table says.
export function render(name) {
  const v = VOICES[name], a = Float32Array.from(v.make()); let top = 0; for (const x of a) top = max(top, abs(x));
  const k = v.peak / (top || 1), edge = min(a.length, 96); for (let i = 0; i < a.length; i++) a[i] *= k; for (let i = 0; i < edge; i++) a[a.length - 1 - i] *= i / edge;      // no clicks at the end
  return a;
}
