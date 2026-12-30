// Tunables and district layout. No rendering code in here.
// Axes: +x east, +z south (toward the camera). 1 unit = 1 m.

export const COURT_R = 6.3;
export const ARC_R = 5.95;          // radius of the court's curved gate
export const ARC_HALF = 0.62;       // half-angle of that gate, in radians
// The town keeps time at 120 beats a minute, and the simulation steps 60 times a second, so beats land on whole steps.
export const BEAT_STEPS = 30, EIGHTH_STEPS = 15;
export const RUMBLE_TIME = 1;       // two beats: Indy's two knocks
export const TURN_TIME = 1.5;       // three beats: three clunks of 30 degrees
export const SNAP_TIME = 1;         // two more beats, then the traps go off

// Walkable ground is the union of these rectangles and the round court.
export const AREAS = [
  { id: 'outside', name: 'the gate', x0: -2.6, x1: 2.6, z0: -30, z1: -15 },
  { id: 'yard', name: 'the gate', x0: -16, x1: 8, z0: -17.2, z1: -8.2 },
  { id: 'throat', name: 'the court', x0: -3, x1: 3, z0: -10, z1: -4 },
  { id: 'street', name: 'Main Street', x0: -3.2, x1: 3.2, z0: 4, z1: 13 },
  { id: 'square', name: 'the cheese stores', x0: -16, x1: 12, z0: 11.5, z1: 21 },
  { id: 'alley', name: 'the side alley', x0: -15.2, x1: -10.4, z0: -10, z1: 13 },
  { id: 'cellar', name: 'the cellar', x0: 4.5, x1: 17.5, z0: -2.8, z1: 2.8 },
];

// Navigation graph used by the cats. `gate` edges depend on the court position.
export const NODES = {
  out: [0, -27], gate: [0, -16.5], yard: [0, -12.5], yardW: [-12.8, -12.5],
  alleyN: [-12.8, -7], alleyS: [-12.8, 11], sqW: [-11, 15],
  courtN: [0, -6], court: [0, 0], courtS: [0, 6], streetS: [0, 12], sq: [0, 14.5],
  courtE: [6, 0], cellar: [14.5, 0],
};
export const EDGES = [
  ['out', 'gate'], ['gate', 'yard'], ['yard', 'yardW'], ['yardW', 'alleyN'], ['alleyN', 'alleyS'],
  ['alleyS', 'sqW'], ['sqW', 'sq'], ['yard', 'courtN'], ['courtN', 'court'],
  ['court', 'courtS', 'main'], ['courtS', 'streetS'], ['streetS', 'sq'],
  ['court', 'courtE', 'cellar'], ['courtE', 'cellar'],
];

// Houses: x0, x1, z0, z1, height. They stop lantern light as well as cats.
export const HOUSES = [
  [-10.2, -6.7, -4.2, 1.2, 2.8], [-10.2, -6.7, 1.6, 6.8, 3.1], [7.3, 12, -8, -3.2, 2.9], [12.4, 17.6, -8, -3.2, 3.2],
  [7, 12, 7, 11.2, 2.6], [12.4, 17.6, 6.6, 11.2, 2.9], [8.7, 13, -16.6, -8.8, 3.2], [13.3, 18, -16.6, -8.8, 3.6],
];
// Lanterns: x, z, and which way a wall lantern hangs out (none for a post). Cats snuff them; Bella lights them again.
export const LAMPS = [
  [-3, -16.6], [3, -16.6], [-3.8, -10], [3.7, -10.6], [-10, -9.2],
  [-10.5, -1.4, -1], [-15.3, 4.4], [-10, 11.7], [-3.6, 11.9], [3.5, 11.9], [11.6, 12.2], [-3.65, 7], [3.65, 7],
  [6.9, 2.95], [6.9, -2.95], [14.4, -2.95], [-6.55, 1.4, 1], [-9.5, 16.4], [9.5, 16.4],
];
export const LAMP_Y = 2.62;          // height of the flame
export const SNUFF_R = 3.1;          // a cat this close puts a lantern out, unless Bella is near it
export const RELIGHT_R = 3;          // Bella lights one from this far as she runs past
export const LAMP_HOLD = 4;          // seconds a fresh flame cannot be snuffed

export const HOME = [0, 17.5];      // where the Great Wheel sits
export const STORES = [[-6.5, 17.2], [6.5, 17.2]];
// The Great Wheel only fits down the wide side alley.
export const HAUL_PATH = [HOME, [-7, 14.6], [-12.8, 13], [-12.8, -9], [-11, -12.5], [0, -13], [0, -21]];

export const SPOTS = [
  { id: 'yard', name: 'Gate yard', kind: 'floor', route: 'main', x: 0, z: -13.4, w: 5 },
  { id: 'throat', name: 'Court entrance', kind: 'floor', route: 'main', x: 0, z: -8.6, w: 5.8 },
  { id: 'street', name: 'Main Street', kind: 'floor', route: 'main', x: 0, z: 9, w: 6.2 },
  { id: 'cellarA', name: 'Cellar mouth', kind: 'floor', route: 'cellar', x: 9, z: 0, w: 5.4, side: true },
  { id: 'cellarB', name: 'Cellar end', kind: 'floor', route: 'cellar', x: 13.6, z: 0, w: 5.4, side: true },
  { id: 'alleyN', name: 'Alley top', kind: 'floor', route: 'alley', x: -12.8, z: -5, w: 4.7 },
  { id: 'alleyM', name: 'Alley middle', kind: 'floor', route: 'alley', x: -12.8, z: 1.5, w: 4.7 },
  { id: 'alleyS', name: 'Alley bottom', kind: 'floor', route: 'alley', x: -12.8, z: 8, w: 4.7 },
  { id: 'gunYard', name: 'Gate cannon post', kind: 'cannon', route: 'main', x: 6.3, z: -11, crew: [4.6, -11] },
  { id: 'gunWest', name: 'West cannon post', kind: 'cannon', route: 'alley', x: -8.2, z: 13, crew: [-8.2, 15] },
  { id: 'gunEast', name: 'East cannon post', kind: 'cannon', route: 'main', x: 6.4, z: 13, crew: [6.4, 15] },
];
export const SPOT = Object.fromEntries(SPOTS.map(s => [s.id, s]));

export const CARDS = {
  net: { name: 'Cheese-string net', short: 'Net', cost: 3, kind: 'floor', effect: 'Only nets keep cats caught',
    blurb: 'Chased cats return. A fresh net holds 5 ordinary cats, resets in 12 seconds and earns 1 wheel per catch at dawn.' },
  wall: { name: 'Cheddar wall', short: 'Wall', cost: 4, kind: 'floor', effect: 'Delays cats',
    blurb: 'Cats stop to chew through the wall. That buys time for a net to reset.' },
  swiss: { name: 'Swiss floor', short: 'Swiss floor', cost: 5, kind: 'floor', effect: 'Dazes cats',
    blurb: 'Cats fall in and pop out dizzy. They get back up, so put a net nearby.' },
  gouda: { name: 'Gouda Gun', short: 'Gouda Gun', cost: 7, kind: 'cannon', only: true, effect: 'Bowls through groups',
    blurb: 'One automatic gun. Bark to aim it. Move it free between square cannon posts.' },
};
export const AGES = ['Fresh', 'Ripe', 'Vintage'];
// A floor trigger, a normal net closing around a group, and the longest
// shot Bella can aim with Bark. The evening map uses the same distances.
export const trapRadius = r => 1.55 + r * 0.3;
export const NET_RADIUS = 2.3, GUN_RANGE = 13;
export const NET_HOLD = [5, 6, 6];
export const NET_REARM = [12, 10, 8];    // seconds until a sprung net is ready again
export const WALL_HP = [55, 85, 130];
export const GUN_REARM = [3, 2.5, 2], SWISS_STUN = [3, 4, 4];  // seconds by age

export const POSTS = [
  { id: 'bella', name: 'With Bella', x: 0, z: 9.5 },
  { id: 'court', name: 'Court', x: 0, z: -3 },
  { id: 'alley', name: 'Alley', x: -12.8, z: 4.8 },
  { id: 'gun', name: 'Cannon', x: 4.6, z: -11 },
];
// Where a post really is tonight: the cannon crew stands wherever the Gouda Gun is.
export function postAt(id, items, chalk = {}) {
  const p = POSTS.find(q => q.id === id) || POSTS[0];
  const gun = p.id === 'gun' && (Object.keys(items).find(s => items[s].type === 'gouda') || Object.keys(chalk).find(s => chalk[s] === 'gouda'));
  return gun ? { ...p, x: SPOT[gun].crew[0], z: SPOT[gun].crew[1] } : p;
}

export const CATS = {
  grunt: { name: 'Alley Grunt', hp: 4, speed: 2.9, r: 0.45, weight: 1, pull: 1 },
  zoomie: { name: 'Zoomie', hp: 3, speed: 5.2, r: 0.4, weight: 1, pull: 1 },
  chonk: { name: 'Big Chonk', hp: 20, speed: 1.4, r: 0.95, weight: 3, pull: 3 },
};

// Catching, not shooing. Beaten once, a cat loses its helmet, runs, and comes back bareheaded.
// Beaten again, it sits dizzy and then gets up. Only a net takes it out for good.
export const RETURN_AFTER = 9;       // seconds a cat without its helmet stays away
export const DAZE_TIME = 5;          // seconds a dizzy cat sits before it gets up
export const WHEEL_EVERY = 2;        // every second cat to reach the square goes straight for the Great Wheel
export const STREET_CAP = 28;        // cats on the streets at once; the rest queue outside the gate
export const HAUL_EACH = 0.17;       // metres a second each cat adds to a stolen Great Wheel, so every cat left on the streets counts
export const HAUL_MOST = 1.7;
export const LAST_LIGHT = 20;        // the sky starts to glow this many seconds before dawn
export const SUNRISE = 2.6;          // how long the cats take to bolt once the sun is up

export const WHEEL_MEDAL = 0.15;
export const START_WHEELS = 20;
export const DAWN_INCOME = 8;

// `dawn` is when the sun comes up, in seconds. Hold the Great Wheel until then and the night is won.
// `goal` is how many cats to catch for the second medal. `WHEEL_MEDAL` is how little the Great Wheel may move for the third.
// Groups: wave = number shown to the player, t = seconds, gap = seconds between cats. `flex` groups follow Daisy's beliefs.
export const NIGHTS = [
  {
    title: 'Night One', dawn: 150, goal: 24, waves: [
      { wave: 1, t: 3, type: 'grunt', n: 2, gap: 1.2, route: 'main' },
      { wave: 1, t: 15, type: 'grunt', n: 4, gap: 0.9, route: 'main' },
      { wave: 2, t: 28, type: 'grunt', n: 3, gap: 0.9, route: 'alley' },
      { wave: 2, t: 33, type: 'zoomie', n: 2, gap: 1, route: 'main' },
      { wave: 2, t: 46, type: 'grunt', n: 9, gap: 0.4, route: 'main' },
      { wave: 3, t: 66, type: 'grunt', n: 4, gap: 0.8, route: 'alley' },
      { wave: 3, t: 74, type: 'zoomie', n: 3, gap: 1.1, route: 'main' },
      { wave: 3, t: 88, type: 'grunt', n: 6, gap: 0.6, route: 'main' },
      { wave: 3, t: 104, type: 'grunt', n: 7, gap: 0.5, route: 'main' },
    ],
  },
  {
    title: 'Night Two', dawn: 165, goal: 40, waves: [
      { wave: 1, t: 3, type: 'grunt', n: 4, gap: 1, route: 'main' },
      { wave: 1, t: 15, type: 'grunt', n: 5, gap: 0.7, route: 'alley', flex: true },
      { wave: 1, t: 26, type: 'zoomie', n: 3, gap: 1, route: 'main' },
      { wave: 2, t: 38, type: 'chonk', n: 1, gap: 1, route: 'main' },
      { wave: 2, t: 41, type: 'grunt', n: 7, gap: 0.5, route: 'main' },
      // A single net can be resetting as the second heavy arrives. Give the player
      // a reason to delay the pair, catch them earlier or meet them in person.
      { wave: 2, t: 48, type: 'chonk', n: 2, gap: 1.5, route: 'alley', flex: true },
      { wave: 3, t: 60, type: 'grunt', n: 8, gap: 0.5, route: 'alley', flex: true },
      { wave: 3, t: 70, type: 'zoomie', n: 3, gap: 0.9, route: 'alley', flex: true },
      { wave: 4, t: 86, type: 'grunt', n: 8, gap: 0.45, route: 'main' },
      { wave: 4, t: 100, type: 'chonk', n: 1, gap: 1, route: 'alley', flex: true },
      { wave: 4, t: 104, type: 'grunt', n: 6, gap: 0.5, route: 'alley', flex: true },
      { wave: 4, t: 120, type: 'grunt', n: 9, gap: 0.35, route: 'main' },
      { wave: 4, t: 124, type: 'zoomie', n: 3, gap: 0.8, route: 'main' },
    ],
  },
];
