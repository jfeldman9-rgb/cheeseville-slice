// Every character is built here, one factory each. These are procedural stand-ins for
// Game Art's GLB models. Nothing in this file fetches anything.
//
// Swapping in a GLB: give it nodes named after the parts in PIVOT (body, head, armL, armR,
// legL, legR, tail, cape), 1 unit = 1 m, facing +Z, feet at the origin. Each part needs
// position, normal and color attributes, plus `hull` (smoothed normals) for the outline.
// Cats also need a separate `hat` node: the helmet pops off the first time a cat is beaten, so the head
// underneath must look right without it.
import { Builder, G } from './geom.js';

// GLB file name -> loaded parts, or null while the model does not exist yet.
export const ASSET_MANIFEST = {
  'chr_bella.glb': null,
  'chr_indy.glb': null,
  'chr_pom_guard.glb': null,
  'chr_tommy.glb': null,
  'chr_daisy.glb': null,
  'cat_grunt.glb': null,
  'cat_zoomie.glb': null,
  'cat_chonk.glb': null,
};

const GOLD = 0xffc53d, BLACK = 0x171021;
// Joint positions shared by every character. GLB parts are authored relative to these.
export const PIVOT = {
  body: [0, 0, 0], head: [0, 0.6, 0.02], armL: [0.27, 0.52, 0.04], armR: [-0.27, 0.52, 0.04],
  legL: [0.13, 0.2, 0], legR: [-0.13, 0.2, 0], tail: [0, 0.3, -0.2], cape: [0, 0.6, -0.12],
  hat: [0, 0.6, 0.02],               // moves with the head until it is knocked off
};

function eyes(b, iris, shape = G.ball, y = 0.24, z = 0.33, gap = 0.155, r = 0.092) {
  b.fine = true;
  for (const s of [-1, 1]) {
    b.add(shape, 0xffffff, s * gap, y, z - 0.03, r * 1.12, r * 1.22, r * 0.6);
    b.add(shape, iris, s * gap, y, z, r * 0.95, r * 1.05, r * 0.55);
    b.add(shape, BLACK, s * gap, y, z + 0.03, r * 0.62, r * 0.72, r * 0.4);
    b.add(G.small, 0xffffff, s * gap + 0.03, y + 0.04, z + 0.06, r * 0.26);
  }
  b.fine = false;
}
function fur(b, color, y, r, n, len) {         // fluffy ruff around the cheeks
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, x = Math.cos(a), h = Math.sin(a);
    b.add(G.spike, color, x * r, y + h * r * 0.88, -0.03, 0.12, len, 0.12, 0, 0, a - Math.PI / 2);
  }
}
function crown(b, y, jewel) {
  b.add(G.cyl, GOLD, 0, y, 0, 0.2, 0.1, 0.2);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add(G.spike, GOLD, Math.sin(a) * 0.17, y + 0.12, Math.cos(a) * 0.17, 0.07, 0.2, 0.07); b.fine = true; b.add(G.small, 0xfff0a8, Math.sin(a) * 0.17, y + 0.22, Math.cos(a) * 0.17, 0.034); b.fine = false; }
  b.fine = true; b.add(G.small, jewel, 0, y + 0.01, 0.2, 0.055); b.fine = false;
}
function helmet(b, shell, band, gem, plume) {
  b.add(G.ball, shell, 0, 0.4, -0.01, 0.36, 0.23, 0.36);
  b.add(G.cyl, band, 0, 0.38, 0, 0.375, 0.07, 0.375);
  b.add(G.box, band, 0, 0.53, 0, 0.07, 0.2, 0.62);
  b.add(G.small, gem, 0, 0.39, 0.37, 0.065);
  if (plume) b.add(G.ball, plume, 0, 0.68, -0.04, 0.07, 0.11, 0.17);
}

function critter(o) {
  const p = Object.fromEntries(Object.keys(PIVOT).map(k => [k, new Builder()]));
  const w = o.wide || 1;
  p.body.add(G.ball, o.fur, 0, 0.38, 0, 0.25 * w, 0.28, 0.22 * w);
  p.body.add(G.ball, o.belly || o.fur, 0, 0.35, 0.05 * w, 0.18 * w, 0.21, 0.19 * w);
  if (o.tunic) { p.body.add(G.drum, o.tunic, 0, 0.42, 0, 0.27 * w, 0.32, 0.245 * w); p.body.add(G.cyl, GOLD, 0, 0.29, 0, 0.272 * w, 0.04, 0.25 * w); }
  p.body.add(G.cyl, o.collar || GOLD, 0, 0.6, 0, 0.2 * w, 0.06, 0.18 * w);
  p.body.fine = true; p.body.add(G.small, o.gem || 0xffdf73, 0, 0.56, 0.2 * w, 0.06); p.body.fine = false;
  const h = p.head;
  h.add(G.ball, o.fur, 0, 0.23, 0, 0.36, 0.33, 0.33);
  if (o.fluff) fur(h, o.fluff, 0.2, 0.36, 15, 0.2);
  h.add(G.ball, o.muzzle || o.fur, 0, 0.12, 0.27, 0.12, 0.085, 0.1);
  h.fine = true; h.add(G.small, o.nose || BLACK, 0, 0.16, 0.37, 0.04, 0.03, 0.03); h.fine = false;
  eyes(h, o.iris, o.crowd ? G.small : G.ball);        // there can be 28 cats, so theirs are simpler
  const [ew, eh, spread, tilt] = o.ears;
  for (const s of [-1, 1]) {
    h.add(G.cone, o.fur, s * spread, 0.5 + eh * 0.25, -0.03, ew, eh, ew * 0.55, 0, 0, -s * tilt);
    h.fine = true; h.add(G.cone, o.inner, s * spread, 0.49 + eh * 0.25, 0.02, ew * 0.62, eh * 0.75, ew * 0.4, 0, 0, -s * tilt); h.fine = false;
  }
  for (const k of ['armL', 'armR']) { p[k].add(G.small, o.sleeve || o.fur, 0, -0.1, 0.03, 0.075, 0.13, 0.08); p[k].add(G.small, o.paw || o.fur, 0, -0.2, 0.05, 0.075); }
  for (const k of ['legL', 'legR']) p[k].add(G.small, o.paw || o.fur, 0, -0.1, 0.03, 0.1, 0.12, 0.13);
  if (o.tail === 'fluff') { const x = o.plume || 0; p.tail.add(G.ball, o.fluff, x, 0.16, x ? 0 : -0.12, 0.17, 0.23, 0.16, -0.5, 0, -x * 1.4); if (!x) fur(p.tail, o.fluff, 0.2, 0.13, 7, 0.16); else for (let i = 0; i < 6; i++) p.tail.add(G.spike, o.fluff, x + 0.06 + Math.sin(i) * 0.1, 0.24 + i * 0.035, Math.cos(i * 2) * 0.06, 0.09, 0.2, 0.09, 0, 0, -0.5 - i * 0.12); }
  else for (let i = 0; i < 5; i++) p.tail.add(G.small, i % 2 && o.stripe ? o.stripe : o.fur, 0, i * 0.095, -0.08 - Math.sin(i * 0.6) * 0.1, 0.062);
  if (o.cape) {
    p.cape.add(G.cone, o.cape, 0, -0.24, -0.1, 0.33 * w, 0.56, 0.13, 0.28);
    p.cape.add(G.box, GOLD, 0, -0.5, -0.19, 0.6 * w, 0.045, 0.12, 0.28);
  }
  if (o.extra) o.extra(p);
  return p;
}

// Bella's cape: a wide red fan in five folds with a gold hem. It is the biggest patch of colour on her, so lanterns find it.
function drape(b) {
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.42, x = Math.sin(a), z = -Math.cos(a), red = i % 2 ? 0xc01532 : 0xe8203f;
    b.add(G.wedge3, red, x * 0.27, -0.24, z * 0.25 + 0.03, 0.155, 0.56, 0.055, 0.42 * Math.cos(a), a, -0.34 * x);
    b.fine = true; b.add(G.box, GOLD, x * 0.4, -0.5, z * 0.385 + 0.03, 0.21, 0.055, 0.075, 0.42, a, 0); b.fine = false;
  }
  b.add(G.ball, 0xe8203f, 0, -0.01, 0.05, 0.27, 0.09, 0.21);
}

// Under the helmet: flattened fur, one tuft that will not lie down, and a sticking plaster.
function bareHead(h, tuft) {
  for (let i = -1; i <= 1; i++) h.add(G.spike, tuft, i * 0.07, 0.6 - Math.abs(i) * 0.03, -0.02, 0.05, 0.2, 0.05, -0.2, 0, -i * 0.5);
  h.fine = true; h.add(G.box, 0xf0c9a0, 0.13, 0.5, 0.19, 0.17, 0.05, 0.03, -0.75, 0.4, 0.5); h.add(G.box, 0xf0c9a0, 0.13, 0.5, 0.19, 0.05, 0.17, 0.03, -0.75, 0.4, 0.5); h.fine = false;
}

const CAT = { crowd: true, fur: 0x9a86b4, stripe: 0x6d5488, belly: 0xc3b3d6, muzzle: 0xd9cbe8, nose: 0xe88aa8, iris: 0xffc23c, inner: 0xe79ab8, ears: [0.13, 0.26, 0.23, 0.3], tunic: 0x6a2c9c, sleeve: 0x6a2c9c, cape: 0x51208a, collar: GOLD, gem: 0xb04cff, paw: 0xb9a7cf };
export const FACTORIES = {
  bella: { glb: 'chr_bella.glb', cap: 1, rim: 0x6f7af4, make: () => critter({
    fur: 0x3a2c54, fluff: 0x33264b, belly: 0x4a3a66, muzzle: 0x54436f, iris: 0xffa51f, inner: 0x8b5a78, ears: [0.12, 0.2, 0.23, 0.35], tail: 'fluff', plume: 0.3, collar: 0xd81f3c, gem: 0xffd95a,
    extra: p => {
      crown(p.head, 0.58, 0xe3173d);
      for (const s of [-1, 1]) p.head.add(G.cone, 0xff2b4e, 0.25 + s * 0.07, 0.56, 0.1, 0.075, 0.13, 0.05, 0, 0, s * Math.PI / 2);
      p.head.add(G.small, 0xc4122f, 0.25, 0.56, 0.12, 0.04);
      p.head.add(G.box, 0xe8b98a, -0.235, 0.09, 0.25, 0.13, 0.07, 0.03, 0, -0.65, 0.5);      // tan cheek bandage
      p.head.add(G.box, 0xfbe0bd, -0.242, 0.09, 0.262, 0.05, 0.05, 0.03, 0, -0.65, 0.5);
      drape(p.cape);
    } }) },
  indy: { glb: 'chr_indy.glb', cap: 1, rim: 0x6f9bff, make: () => critter({
    fur: 0x3d3450, belly: 0x4d4462, muzzle: 0x574d6c, iris: 0xffa51f, inner: 0xe58a8a, ears: [0.18, 0.5, 0.31, 0.62], cape: 0x11949c, collar: 0x11949c, gem: 0xffc53d,
    extra: p => {                                      // Extra Sharp, the cheddar sword
      p.armR.add(G.box, 0xffa51f, 0, -0.2, 0.46, 0.05, 0.13, 0.62); p.armR.add(G.spike, 0xffc84a, 0, -0.2, 0.84, 0.065, 0.16, 0.03, Math.PI / 2);
      p.armR.add(G.box, 0x7a4a22, 0, -0.2, 0.14, 0.22, 0.06, 0.05); p.armR.add(G.small, 0xb85d00, 0.026, -0.18, 0.4, 0.03); p.armR.add(G.small, 0xb85d00, 0.026, -0.22, 0.6, 0.025);
    } }) },
  pom: { glb: 'chr_pom_guard.glb', cap: 4, rim: 0x2a1530, make: () => critter({
    fur: 0xf08a35, fluff: 0xe0763d, belly: 0xffc07a, muzzle: 0xffe0b0, iris: 0x2aa5b5, inner: 0xffc9a0, ears: [0.11, 0.18, 0.26, 0.4], tail: 'fluff', tunic: 0x1f8794, sleeve: 0x1f8794, cape: 0x14707f, gem: 0xfff0a0,
    extra: p => { helmet(p.head, 0x3e94ab, GOLD, 0x5a3cff, 0xf0563c);
      p.armL.add(G.rod, 0x4a2c18, 0, -0.12, 0.16, 0.02, 0.3, 0.02, 1.3); p.armL.add(G.cyl, 0xffe08a, 0, -0.26, 0.3, 0.075, 0.13, 0.075); } }) },
  grunt: { glb: 'cat_grunt.glb', cap: 48, rim: 0x1d0f33, make: () => critter({ ...CAT, extra: p => { bareHead(p.head, 0x6d5488); helmet(p.hat, 0x8d8a9e, GOLD, 0xa63cff); } }) },
  zoomie: { glb: 'cat_zoomie.glb', cap: 12, rim: 0x1d0f33, make: () => critter({ ...CAT, fur: 0xb7a9c9, stripe: 0x8a5fc0, iris: 0x7dff6a, ears: [0.12, 0.42, 0.22, 0.55], wide: 0.8, tunic: 0x9a35c9, sleeve: 0x9a35c9,
    extra: p => { bareHead(p.head, 0x8a5fc0); p.hat.add(G.cyl, 0x4b1d7a, 0, 0.36, 0, 0.36, 0.09, 0.34); for (const s of [-1, 1]) { p.hat.add(G.ring, GOLD, s * 0.13, 0.42, 0.3, 0.1, 0.1, 0.1); p.hat.add(G.spike, 0xd48cff, s * 0.1, 0.36, -0.42, 0.06, 0.34, 0.04, -1.9); } } }) },
  chonk: { glb: 'cat_chonk.glb', cap: 4, rim: 0x1d0f33, make: () => critter({ ...CAT, fur: 0x83719f, wide: 1.75, ears: [0.12, 0.2, 0.24, 0.35], tunic: 0x54207f,
    extra: p => { bareHead(p.head, 0x5c4a78); helmet(p.hat, 0x6f6b82, GOLD, 0xa63cff); for (const s of [-1, 1]) p.hat.add(G.cone, 0xffe7b0, s * 0.34, 0.5, 0, 0.09, 0.3, 0.09, 0, 0, -s * 0.9); p.body.add(G.ball, 0xc3b3d6, 0, 0.3, 0.2, 0.34, 0.24, 0.26); } }) },
  // Queen Daisy is only a portrait in this slice. Her stand-in is ready for when she takes the field.
  daisy: { glb: 'chr_daisy.glb', cap: 1, rim: 0x2a1530, make: () => critter({
    ...CAT, fur: 0xf4eefc, stripe: 0xe2d6f2, belly: 0xffffff, muzzle: 0xffffff, iris: 0x4fd07a, paw: 0xffffff, gem: 0xa63cff,
    extra: p => crown(p.head, 0.58, 0xa63cff) }) },
  // Sir Tommy stands still in the clock tower, so he is one fixed piece.
  tommy: { glb: 'chr_tommy.glb', cap: 1, still: true, make: () => {
    const b = new Builder();
    b.add(G.drum, 0x6fae2f, 0, 0.6, 0, 0.36, 0.9, 0.3); b.add(G.ball, 0xf0b48c, 0, 1.4, 0, 0.34); b.add(G.ball, 0xf1eef4, 0.06, 1.55, 0, 0.36, 0.28, 0.36);
    b.add(G.cone, 0x11808c, 0.2, 0.6, 0, 0.45, 1.1, 0.4); b.add(G.box, GOLD, -0.33, 0.7, 0, 0.06, 0.18, 0.2);
    for (const s of [-1, 1]) b.add(G.small, 0x1b2440, -0.31, 1.42, s * 0.13, 0.05);
    return { body: b };
  } },
};

// Returns { part name: BufferGeometry } for one character.
export function createCharacter(name) {
  const f = FACTORIES[name];
  // TODO(Game Art): when a GLB lands, load it before the View is built and store its parts here, e.g.
  //   ASSET_MANIFEST['chr_bella.glb'] = { body: BufferGeometry, head: BufferGeometry, ... };
  // Until then every entry is null and the procedural stand-in below is used.
  const ready = ASSET_MANIFEST[f.glb];
  if (ready) return ready;
  return Object.fromEntries(Object.entries(f.make()).filter(([, b]) => !b.empty).map(([k, b]) => [k, b.build()]));
}
