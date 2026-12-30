// The night's music, written out as numbers. 120 beats a minute, eight eighth notes to a bar, D is home.
// Ask for any eighth note and it says who plays what. No sound in here, so tests can read the tune.
// Notes are MIDI numbers: 62 is the D above middle C, and 12 is an octave.
export const BAR = 8;
// Bella's motif, D A B F# G. Her three hits play the first three notes; a catch finishes it.
export const MOTIF = [74, 81, 83, 78, 79];

// Chords as [bass, then three notes to sing or strum].
const Dm = [38, 50, 53, 57], G = [43, 50, 55, 59], A = [33, 49, 52, 57], Bb = [34, 50, 53, 58], Gm = [43, 50, 55, 58], D = [38, 50, 54, 57], Bm = [35, 50, 54, 59], Em = [40, 52, 55, 59];
const NIGHT = [Dm, Dm, G, A, Dm, Bb, Gm, A], DAWN = [D, Bm, G, A, D, G, Em, A], EVENING = [D, G, D, A, Bm, G, Em, A];

// The marching song of the cats: one bar to a line, a number for a new note, null to breathe.
const SONG = [
  [62, null, 62, null, 65, 64, 62, null], [57, null, 57, null, 62, null, null, null],
  [59, null, 59, null, 62, 60, 59, null], [57, null, 61, null, 64, null, null, null],
  [62, null, 62, null, 65, 64, 62, null], [65, null, 65, null, 70, null, 69, null],
  [67, null, 65, 64, 62, null, 58, null], [61, null, 64, null, 57, null, null, null],
];
// While the streets are quiet, a sneaky tune underneath.
const SNEAK = [
  [50, null, null, 53, null, null, 57, null], [56, null, 57, null, null, null, null, null],
  [55, null, null, 59, null, null, 62, null], [61, null, 57, null, 52, null, null, null],
  [50, null, null, 53, null, null, 57, null], [58, null, 57, null, 53, null, null, null],
  [55, null, 53, null, 52, null, 50, null], [49, null, 52, null, 45, null, null, null],
];
// Bella's motif turned into a lullaby for the evening, and into a hymn at first light.
const LULLABY = [
  [74, null, 81, null, 83, null, null, 78], [79, null, null, null, 74, null, 71, null],
  [74, null, 81, null, 83, null, 86, null], [85, null, null, null, 81, null, null, null],
  [83, null, null, 81, 78, null, 74, null], [79, null, 78, null, 74, null, 71, null],
  [76, null, 78, null, 79, null, 81, null], [81, null, null, null, 73, null, null, null],
];
const HYMN = [
  [74, null, null, null, 81, null, null, null], [83, null, null, null, 78, null, null, null],
  [79, null, null, null, 83, null, 86, null], [85, null, null, null, 81, null, null, null],
  [86, null, null, null, 81, null, 78, null], [83, null, null, null, 79, null, null, null],
  [78, null, 79, null, 76, null, 74, null], [73, null, null, null, 76, null, null, null],
];
const at = (k, n) => ((k % n) + n) % n;
const barOf = k => Math.floor(k / BAR);

export function chordAt(k, mood = 'night') { return (mood === 'dawn' ? DAWN : mood === 'evening' ? EVENING : NIGHT)[at(barOf(k), 8)]; }
// A note of tonight's chord, `up` steps above its lowest singing note. This is how traps stay in tune with the band.
export function inTune(k, up, mood) { const c = chordAt(k, mood).slice(1), n = c.length; return c[at(up, n)] + 12 * Math.floor(up / n); }

// What the band plays on eighth note k. Each entry: [voice, note, gain, bus, how late in the eighth, 0 to 1].
// s: { mood, tense 0..1, chonk, bright, peak 0..1 }. `bright` lifts the harmony for a bar after a catch.
export function band(k, s = {}) {
  const out = [], e = at(k, BAR), bar = barOf(k), mood = s.mood || 'night', c = s.bright && mood === 'night' ? D : chordAt(k, mood), tense = s.tense || 0, peak = s.peak || 0;
  if (k < 0) {                                                        // the gate drum, while the camera falls
    if (e % 2 === 0) out.push(['kick', 36, 0.8, 'band', 0]); if (e % 4 === 2 || k >= -8) out.push(['snare', 60, 0.2 + 0.03 * at(k, 16), 'band', 0]); if (k >= -8) out.push(['snare', 60, 0.2 + 0.03 * at(k, 16), 'band', 0.5]);
    return out;
  }
  if (mood === 'evening') {
    const n = LULLABY[at(bar, 8)][e]; if (n) out.push(['box', n, 0.55, 'tune', 0]);
    if (e === 0 || e === 4) out.push(['box', c[e ? 2 : 1] + 12, 0.24, 'tune', 0]); if (e === 0 && bar % 2 === 0) out.push(['pizz', c[0] + 12, 0.45, 'tune', 0]);
    return out;
  }
  if (mood === 'dawn') {
    const n = HYMN[at(bar, 8)][e]; if (n) out.push(['crown', n, 0.3, 'tune', 0]);
    if (e === 0) { out.push(['violin', c[2] + 12, 0.34, 'tune', 0], ['violin', c[3] + 12, 0.3, 'tune', 0], ['tuba', c[0], 0.5, 'tune', 0]); } if (e === 4) out.push(['violin', c[1] + 24, 0.26, 'tune', 0], ['tuba', c[0] + 7, 0.36, 'tune', 0]);
    out.push(['box', c[1 + at(e, 3)] + 24, 0.2, 'tune', 0]); if (e % 4 === 0) out.push(['kick', 36, 0.45, 'band', 0]); if (e % 4 === 2) out.push(['snare', 60, 0.16, 'band', 0]);
    if (at(k * 5, 7) < 2) out.push(['bird', 96 + at(k * 3, 5) * 2, 0.22, 'tune', 0.3]);
    return out;
  }
  // Oom on the beat, pah after it. The more cats there are, the busier the feet.
  const busy = tense > 0.35, low = c[0];
  if (e % 4 === 0 || busy && e % 2 === 0) out.push(['tuba', e % 4 === 0 ? (e === 0 ? low : low + 7) : low + (e === 2 ? 7 : 0), s.chonk ? 0.8 : 0.62, 'tune', 0]);
  if (busy ? e % 2 === 1 : e % 4 === 2) for (const n of c.slice(1)) out.push(['pizz', n + 12, 0.3, 'tune', 0]);
  if (e % 4 === 0) out.push(['kick', 36, 0.6, 'band', 0]); if (e % 4 === 2) out.push(['snare', 60, 0.42 + 0.2 * tense, 'band', 0]);
  if (busy || peak > 0.5) out.push(['hat', 60, e % 2 ? 0.85 : 0.5, 'band', 0]);
  if (e === 7 && (bar % 4 === 3 || tense > 0.6 && bar % 2)) for (const d of [0, 0.33, 0.66]) out.push(['snare', 60, 0.22 + 0.2 * d, 'band', d]);
  if (tense < 0.3 && bar % 16 < 8) { const n = SNEAK[at(bar, 8)][e]; if (n) out.push(['reed', n + (peak > 0.5 ? 12 : 0), 0.42, 'tune', 0]); }
  if (peak > 0.6 && e === 0 && bar % 2 === 0) out.push(['brass', low + 12, 0.3, 'tune', 0]);
  if (peak > 0.6 && tense > 0.5 && e === 6 && bar % 4 === 3) out.push(['brass', c[3], 0.24, 'tune', 0]);
  return out;
}

// One part for each singing cat, so twelve cats make a choir and one cat makes a lonely tune.
// Parts: the tune, then the chord under and over it. slot 0 to 11. Returns { note, short } or null.
export function sing(k, slot, type = 'grunt', s = {}) {
  if (k < 0 || s.mood === 'dawn' || s.mood === 'evening') return null;
  const e = at(k, BAR), line = SONG[at(barOf(k), 8)], n = line[e], c = s.bright ? D : chordAt(k);
  if (type === 'chonk') return e === 0 || e === 4 ? { note: c[0] + (e ? 19 : 12), short: false } : null;                        // he sings with the tuba
  if (!n) return null;
  if (slot === 0) return { note: n, short: e % 2 === 1 };
  // Everyone else takes the chord note nearest a place of their own.
  const home = [0, 57, 53, 66, 50, 69, 62, 55, 74, 60, 65, 52][slot] + (type === 'zoomie' ? 12 : 0); let best = n, gap = 99;
  for (const x of c.slice(1)) for (const o of [-12, 0, 12, 24]) if (Math.abs(x + o - home) < gap) { gap = Math.abs(x + o - home); best = x + o; }
  if (slot > 5 && e % 4 !== 0 && slot % 2) return null;               // some only come in on the strong beats
  return { note: best, short: e % 2 === 1 };
}
