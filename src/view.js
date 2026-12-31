// Draws the simulation: camera, characters, and how both of them react.
import * as T from 'three';
import { World } from './world.js';
import { Troupe, poseOf, LOOSE } from './actors.js';
import { Builder, G, glow } from './geom.js';
import { LIGHT } from './paint.js';
import { Effects, MAP_W, MAP_H } from './fx.js';
import { REACT } from './react.js';
import { nightMix } from './sky.js';
import { STEP } from './sim.js';
import { SPOT, SPOTS, NODES, HOME, HOUSES, DAZE_TIME, BEAT_STEPS, NET_REARM, ARC_R, ARC_HALF } from './config.js';
import { nightShot, nightView, lowShot, lowView, column, Skyline, LOW_TURN, LENS, CROWD, THIN, beside } from './frame.js';
import { heading } from './radar.js';
import { MoveFx, RIDE_R } from './movefx.js';
import { hour } from './paint.js';
import { Bakes, dress, lookOf } from './light.js';
import { TURN } from './mat-street.js';
import { Shadows, REACH_NEAR, REACH_TOWN } from './shadows.js';
import { Post, choosePath, finishInMaterials } from './post.js';
import { TIERS, ratioFor } from './tiers.js';
import { Fog } from './fog.js';
import { Sprites } from './sprites.js';
import { Trails } from './trails.js';
import { Foliage } from './foliage.js';
import { Hero } from './hero.js';
import { Desktop } from './desktop.js';
import { Stage, PIECE } from './batch.js';
import { createCharacter } from './characters.js';
import { highUp, Kit } from './kit.js';

const { sin, cos, min, max, abs, PI, hypot, atan2, floor, round, exp } = Math;
const PLAN_FOV = 14;               // a long lens keeps rooftops from leaning over the map
const lerp = (a, b, k) => a + (b - a) * k, ease = t => t * t * (3 - 2 * t), clamp01 = v => min(1, max(0, v));
// Only friends can cross a closed brass gate on foot. Lift them over
// the actual rail, including during a turn, at their interpolated XZ.
function gateHop(p, court) {
  const r = hypot(p.x, p.z), d = abs(r - ARC_R);
  if (d > 1.15) return 0;
  const along = (p.x * cos(court.angle) + p.z * sin(court.angle)) / r;
  return (1 - (d / 1.15) ** 2) * ease(clamp01((along - cos(ARC_HALF + .12)) * 14));
}
// Broken cheddar uses the wall's wax cap and shares the wheels' colour
// and shadow passes. Reserve the joints before uploading the batch.
function cheddar(stage, paint) {
  const b = new Builder(), k = new Kit(b), cap = 36;
  k.of('rind', 0xffa21e).block(0, -.04, 0, .96, .64, .76, { c: .08 });
  k.of('wax', 0xd0152f).block(0, .285, 0, .95, .15, .75, { c: .045 });
  const shape = paint.shape([{ geo: b.build() }]);
  // A single box is enough for the silhouette in the moving shadow map.
  const dark = stage.shadows.moving.shape([{ geo: new T.BoxGeometry(.96, .72, .76) }]);
  const first = stage.room(cap);
  const chunks = {
    count: 0,
    put(m) { if (this.count < cap) stage.move(first + this.count++, m); },
    draw(stage) {
      for (let j = first; j < first + this.count; j++) {
        const d = stage.data, o = j * 16;
        if (stage.sees(d[o + 3], d[o + 7], d[o + 11], .8)) paint.put(shape, j);
        stage.shadows.moving.put(dark, j);
      }
    },
  };
  stage.players.push(chunks);
  return chunks;
}
// Everyone is drawn a little larger than life, and Bella most of all, so faces still read with the camera back.
const SIZE = { bella: 1.57, indy: 1.2, pom: 1, grunt: 1.06, zoomie: 1, chonk: 1.85 };
const OUTLINE_R = 15;              // cats further than this from the middle of the view go without an outline
const COURT_LOOK = lookOf([[0xf8a220, [0, 1, 0.74]], [0xd9780f, [0, 1, 0.5]]]);      // on the turntable gold paint is brass, not cheese
// Nothing in town stands taller than LOW metres but the tower, the gate and the houses: x from, x to, top, z from, z to.
const LOW = 4.6, TALL = [[12.5, 19.5, 13.6, 12.5, 19.5], [-7.5, 7.5, 9.4, -21, -14.8], ...HOUSES.map(([x0, x1, z0, z1]) => [x0 - 0.9, x1 + 0.9, 6.1, z0 - 0.9, z1 + 0.9])];
// The low camera sees the sky, so there the moon hangs beside the clock on the Gate, and it is bigger. eye: from where its glow in the sky has to be right behind it.
const LOW_MOON = { at: [23, 34.5, -128], r: 9.5, eye: [0, 4.4, 14] }, LOW_REACH = 13;
const DROP_VIA = { pos: [0, 5.2, -5], look: [0, 1.1, -25] };       // on the way down from the map, look out through the gate
// Paint on the overhead map. Each strip and each arrow is two upward-facing
// triangles, including the dashes revealed one by one behind Daisy's scout.
const STRIP = new T.PlaneGeometry(1, 1).rotateX(-PI / 2);
const ARROW = new T.BufferGeometry();
ARROW.setAttribute('position', new T.Float32BufferAttribute([
  -1, 0, -0.5,  0, 0, 0.5,  0, 0, -0.24,
   0, 0, -0.24, 0, 0, 0.5,  1, 0, -0.5,
], 3));
ARROW.computeVertexNormals();
const ENTRY = [[0, -20], NODES.yard];
const PATHS = {
  main: court => [...ENTRY, NODES.court, court === 'main' ? NODES.sq : NODES.cellar],
  alley: () => [...ENTRY, NODES.yardW, NODES.alleyS, NODES.sqW, [-7, 16]],
};
// A roof is a cylinder with three sides, smoothed as if it were round, so its slopes would catch light as if they were curled. Make them flat.
{ const flat = G.wedge.toNonIndexed(); flat.computeVertexNormals(); G.wedge = flat; }
const NAMES = ['bella', 'indy', 'pom', 'grunt', 'zoomie', 'chonk'], NOBODY = { queue: [], waves: [], away: [], time: 0, light: 0 };

// The camera's body language. A blow shoves it the way the blow went, and a spring brings it back.
class Recoil {
  constructor(calm) { this.calm = calm; this.p = [0, 0, 0, 0]; this.v = [0, 0, 0, 0]; this.shakes = []; this.x = this.z = 0; }
  near(e) { return e && e.x !== undefined ? clamp01(1 - (hypot(e.x - this.x, e.z - this.z) - 5) / 13) : 1; }
  push(i, k) { this.v[i] += k * 36 * this.calm; }                       // 36: the shove that peaks at k metres on this spring
  kick(dx, dz, k, e) { const n = this.near(e); this.push(0, (dx || 0) * k * n); this.push(2, (dz || 0) * k * n); }
  dip(k, e) { this.push(1, -k * this.near(e)); }                         // the ground jumps, or drops away
  glance(k, e) { this.push(3, k * this.near(e)); }                       // lean in, or rock back
  rumble(k, secs, e) { const n = this.near(e); if (n > 0.05 && this.calm === 1) this.shakes.push({ k: k * n, t: 0, secs }); }
  step(dt) {
    // Small steps keep the spring steady when a frame is slow.
    for (let left = min(dt, 0.1); left > 0; left -= 0.008) { const h = min(left, 0.008); for (let i = 0; i < 4; i++) { this.v[i] -= (this.p[i] * 480 + this.v[i] * 17.5) * h; this.p[i] = max(-0.5, min(0.5, this.p[i] + this.v[i] * h)); } }
    this.jx = this.jy = 0; for (const s of this.shakes) { s.t += dt; const a = s.k * max(0, 1 - s.t / s.secs) ** 1.4; this.jx += sin(s.t * 71) * a; this.jy += sin(s.t * 57 + 1) * a; } this.shakes = this.shakes.filter(s => s.t < s.secs);
  }
}

// The town again for the low camera, cut into small squares. It looks far up the street, where a stretch from the first thing in sight to the last would be most
// of the town, though a good part of that is off to the sides or behind a house. So only the squares in sight are drawn, the nearest first, from one list of
// corners. The list is written anew when another square comes into sight, with a little to spare, or when a good part of it has left. While she runs that is ten to twenty times a second.
const SQUARE = 2, SPARE = 0.3, WET_AT = 10, EYE = new T.Frustum(), LENS_OF = new T.Matrix4(), WIDER = new T.Box3();
// Within a square the triangles are kept by which way they face, because those that turn their backs would only be thrown out by the chip once it had worked out
// where they are: the far sides of all the houses. Do all of these turn away from the eye, and from every spot up to STEP_OFF metres from it? deep: from its mirror
// image under the street as well.
const STEP_OFF = 1, turned = ({ box: { min: a, max: b }, lo, hi }, e, deep) => {
  const x = e.x - b.x - STEP_OFF, X = e.x - a.x + STEP_OFF, y = (deep ? -e.y : e.y) - b.y - STEP_OFF, Y = e.y - a.y + STEP_OFF, z = e.z - b.z - STEP_OFF, Z = e.z - a.z + STEP_OFF;
  return max(lo.x * x, lo.x * X, hi.x * x, hi.x * X) + max(lo.y * y, lo.y * Y, hi.y * y, hi.y * Y) + max(lo.z * z, lo.z * Z, hi.z * z, hi.z * Z) < -0.001;
};
class Squares {
  // fixed: from batch.js. houses: those of its pieces that can turn see-through. They are drawn on their own while they are. size: metres to a side.
  constructor(scene, fixed, houses = [], size = SQUARE) {
    const { full, mesh, ranges } = fixed, p = mesh.geometry.attributes.position.array, Index = full.constructor, g = new T.BufferGeometry(), all = new Map(), at = new T.Vector3(), house = new Array(full.length / 3), one = this.one = mesh.material.side === T.FrontSide, U = new T.Vector3(), V = new T.Vector3(); this.old = fixed.parts; this.from = mesh; this.n = 0; this.at = new T.Vector3(1e9, 0, 0);
    for (const f of houses) { const { start, count } = ranges[f.piece]; house.fill(f, start / 3, (start + count) / 3); }
    for (let q = 0; q < full.length; q += 3) {
      const x = floor((p[full[q] * 3] + p[full[q + 1] * 3] + p[full[q + 2] * 3]) / 3 / size), z = floor((p[full[q] * 3 + 2] + p[full[q + 1] * 3 + 2] + p[full[q + 2] * 3 + 2]) / 3 / size), of = house[q / 3], X = [0, 1, 2].map(i => p[full[q + i] * 3]), Z = [0, 1, 2].map(i => p[full[q + i] * 3 + 2]), long = max(...X) - min(...X) > size || max(...Z) - min(...Z) > size, key = `${x},${z},${of ? of.piece : ''},${long}`;          // one long wall would put its whole square in sight
      let c = all.get(key); if (!c) all.set(key, c = { box: new T.Box3(), of, z, n: 0, on: false, sides: new Map() });
      at.fromArray(p, full[q] * 3); U.fromArray(p, full[q + 1] * 3).sub(at); V.fromArray(p, full[q + 2] * 3).sub(at); U.cross(V).normalize(); const way = one ? `${round(U.x * 2)},${round(U.y * 2)},${round(U.z * 2)}` : '';
      let f = c.sides.get(way); if (!f) c.sides.set(way, f = { l: [], box: new T.Box3(), lo: new T.Vector3().setScalar(one ? 1 : -1), hi: new T.Vector3().setScalar(one ? -1 : 1) }); f.lo.min(U); f.hi.max(U); for (let i = 0; i < 3; i++) { const n = full[q + i]; f.l.push(n); f.box.expandByPoint(at.fromArray(p, n * 3)); }
    }
    this.list = [...all.values()].sort((a, b) => b.z - a.z); for (const c of this.list) { c.sides = [...c.sides.values()]; for (const f of c.sides) { f.l = Index.from(f.l); c.box.union(f.box); } c.box.expandByScalar(0.1); c.box.getSize(at); c.big = max(at.x, at.z) > SQUARE * 2; }
    for (const k in mesh.geometry.attributes) g.setAttribute(k, mesh.geometry.attributes[k]); g.setIndex(this.index = new T.BufferAttribute(new Index(full.length), 1).setUsage(T.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = this.mesh = new T.Mesh(g, mesh.material); m.name = `${mesh.name}, square by square`; m.matrixAutoUpdate = m.frustumCulled = false; m.receiveShadow = mesh.receiveShadow; m.renderOrder = mesh.renderOrder; m.layers.mask = 0; scene.add(m);
  }
  // EYE is ready. hidden: whether a box is behind a house. e, deep: see turned.
  draw(on, hidden, e, deep) {
    on &&= this.from.visible; this.mesh.layers.mask = on ? 1 : 0; if (!on) return; for (const m of this.old) m.layers.mask = 0;
    let fresh = this.one && !(max(abs(e.x - this.at.x), abs(e.y - this.at.y), abs(e.z - this.at.z)) < STEP_OFF), seen = 0;
    if (!fresh) for (const c of this.list) { const away = c.of?.ghost.visible, see = !away && EYE.intersectsBox(c.box) && (c.big || !hidden(c.box)); if (see) seen += c.n; if (see && !c.on || c.on && away) { fresh = true; break; } } if (!fresh && seen >= this.n * 0.8) return;
    let n = 0; const to = this.index; this.at.copy(e);
    for (const c of this.list) { const was = n; c.on = !c.of?.ghost.visible && EYE.intersectsBox(WIDER.copy(c.box).expandByScalar(SPARE)) && (c.big || !hidden(WIDER)); if (c.on) for (const f of c.sides) if (!turned(f, e, deep)) { to.array.set(f.l, n); n += f.l.length; } c.n = n - was; }
    to.clearUpdateRanges(); to.addUpdateRange(0, n); to.needsUpdate = true; this.mesh.geometry.setDrawRange(0, this.n = n);
  }
}

export class View {
  // tier: from tiers.js. path: hdr, noaa or direct, see post.js. low: the camera behind Bella's shoulder, from ?cam=low.
  constructor(canvas, { tier = TIERS.phone, path = 'hdr', ink = false, low = false } = {}) {
    this.canvas = canvas; this.tier = tier; this.low = low; this.rig = null; this.step = tier.steps[tier.start]; const how = choosePath(path, tier), direct = how.path === 'direct'; if (direct) finishInMaterials();
    // Only the direct path needs smoothing and depth on the canvas itself. Elsewhere the last pass covers it whole.
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: direct, depth: direct, stencil: false, alpha: false, powerPreference: 'high-performance' }); r.info.autoReset = false;
    this.post = new Post(r, how, tier.extras);
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(40, 1, 1, 420);
    this.world = new World(this.scene); this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.2 : 1;
    this.liftSnow(this.world.far.geometry);
    this.troupes = Object.fromEntries(NAMES.map(n => [n, new Troupe(this.scene, n)]));
    this.ratio = 1; this.inset = { l: 0, t: 0, r: 0, b: 0 };
    this.mode = 'title'; this.blend = 1; this.blendTime = 1; this.clock = 0; this.yaw = 0; this.focus = new T.Vector3(0, 0, 9); this.recoil = new Recoil(this.calm);
    this.pos = new T.Vector3(0, 6, 4); this.look = new T.Vector3(0, 3, -18); this.fromPos = this.pos.clone(); this.fromLook = this.look.clone(); this.via = null;
    this.wide = this.wideFor = this.lean = this.leanFor = this.show = this.showFor = 0; this.helmets = [];
    this.mood = 'dusk'; this.tmp = new T.Vector3(); this.size = { w: 1, h: 1 }; this.beat = 0; this.beatN = 0; this.anim = new Map(); this.licking = 0; this.lensAt = -99; this.lensLeft = 2;
    this.effects(); if (!ink) this.dropInk(); this.brighten(); this.dressUp(this.scene);
    const W = this.world, still = o => !o.isInstancedMesh && !o.geometry.isInstancedBufferGeometry && /^(town|street)/.test(o.material.userData.kind || '') && !this.moving(o);
    this.shadows = new Shadows(r, this.scene, W.moon, tier.maps); this.shadows.movers.push(W.court, W.great, this.moves.all, W.wheels); this.shadows.adopt();
    this.bakes = new Bakes(r, tier.stone); this.bake = () => this.bakes.run(this.scene, still); this.bake();
    // Whatever later sessions add. Each looks after itself; the loops below keep them in step.
    this.parts = [this.fog = new Fog(this), this.sprites = new Sprites(this), this.trails = new Trails(this), this.foliage = new Foliage(this), this.hero = new Hero(this)];
    if (tier.extras) this.parts.push(this.desktop = new Desktop(this));          // mirrors, more leaves and sparks. A phone never gets here
    if (low) { this.goLow(); this.thinOut(); }
    this.warmUp(); this.watchChip();
  }
  // What the town has to have ready for the low camera. frame.js says where that stands.
  goLow() {
    const W = this.world, line = this.skyline = new Skyline(), { moonDisc: moon, backdrop } = W, { at, r, eye } = LOW_MOON;
    this.scene.traverse(o => { const g = o.geometry; if (o.isMesh && o.visible && !o.isInstancedMesh && !g.isInstancedBufferGeometry && g.index && /^(town|leaves)/.test(o.material.userData.kind || '') && !/from above/.test(o.name) && !this.moving(o)) line.add(g.attributes.position.array, g.index.array); }); line.finish();
    // A house turns see-through when its walls are in the way. From down here a line that only grazes the roof is no reason.
    for (const f of W.fade) if (!f.at) { f.box = f.box.clone().expandByVector(new T.Vector3(-0.3, 0, -0.3)); f.box.max.y = 3; }
    moon.position.set(...at); moon.scale.setScalar(r); moon.updateMatrix(); moon.updateMatrixWorld(); const box = new T.Box3().setFromObject(moon); moon.intersectsFrustum = f => f.intersectsBox(box);
    // The sky is a dome round the middle of town, and its glow is told by where on the dome the moon stands.
    const e = new T.Vector3(...eye), way = moon.position.clone().sub(e).normalize(), b = e.dot(way); backdrop.u.uMoonAt.value.copy(e).addScaledVector(way, -b + Math.sqrt(b * b - e.lengthSq() + 330 * 330)).normalize();
  }
  // It also sees much more than the high one, so what does not show is left out: squares of town, and cats, that are off to the side or behind a house, and
  // shadows of whoever stands outside the fighters' shadow map or well out of the picture.
  thinOut() {
    const { scene, camera, skyline: line } = this, W = this.world, stage = Stage.of(scene), dark = stage.shadows.moving, { sees } = stage, { put } = dark, before = scene.onBeforeRender, eye = camera.position;
    const lots = [new Squares(scene, W.town.still, W.fade.filter(f => f.piece !== undefined)), new Squares(scene, this.foliage.still)]; if (this.desktop?.plants) lots.push(new Squares(scene, this.desktop.plants));
    const hills = W.backdrop.far; lots.push(new Squares(scene, { full: hills.geometry.index.array, mesh: hills, ranges: [], parts: [hills] }, [], 40)); this.lots = lots;          // they stand all round the town
    const behind = (x, y, z, r) => { const dx = x - eye.x, dz = z - eye.z, l = hypot(dx, dz); if (l < 4) return false; for (const k of [0, 1, -1]) if (!line.hides(eye, x - dz / l * r * k, y, z + dx / l * r * k, 3)) return false; return true; };
    const hidden = ({ min: a, max: b }) => behind((a.x + b.x) / 2, b.y + 0.9, (a.z + b.z) / 2, hypot(b.x - a.x, b.z - a.z) / 2 + 0.2);
    stage.sees = (x, y, z, r) => sees.call(stage, x, y, z, r) && !(this.shoulder && behind(x, y + r, z, r));
    dark.put = (shape, joint) => { const c = this.shadows.near.target.position, d = stage.data, o = joint * 16; if (!this.shoulder || hypot(d[o + 3] - c.x, d[o + 11] - c.z) < LOW_REACH + 2.5 && sees.call(stage, d[o + 3], d[o + 7], d[o + 11], 3.4)) put.call(dark, shape, joint); };
    // Puddles are ruffled and dim, and mirroring everything would be too much for a night with a crowd. So the desktop's extra plants are left out of them, and what is
    // finest on a cat WET_AT metres off, his face too. In the street itself everybody keeps his.
    let wet = false; const mirror = this.desktop?.mirror?.cam, garden = this.desktop?.plants && lots[2];
    if (mirror) {
      const { fill } = this.troupes.grunt, draw = fill.put, plain = new Map(), corners = PIECE * 3, at = (shape, c) => ((shape.first + floor(c / corners)) * fill.step + 1) * 4 + c % corners * 12 + 3;
      for (const n of ['grunt', 'zoomie', 'chonk']) {
        const { body, keys } = this.troupes[n], parts = createCharacter(n), few = fill.shape(keys.map((k, joint) => ({ geo: parts[k], joint, shell: true }))), d = fill.data; let from = 0, to = 0; plain.set(body, few);
        for (const k of keys) { const g = parts[k], all = (g.index || g.attributes.position).count, some = g.userData.shell || all; for (let i = 0; i < some; i++) d[at(few, to + i)] = d[at(body, from + i)]; from += all; to += some; }          // his ears and tail hang from the same joints
      }
      fill.put = (shape, joint) => { const less = wet && plain.get(shape), d = stage.data, o = joint * 16; draw.call(fill, less && hypot(d[o + 3] - eye.x, d[o + 11] - eye.z) > WET_AT ? less : shape, joint); };
    }
    scene.onBeforeRender = (r, s, c, to) => {
      wet = this.shoulder && c === mirror; before.call(scene, r, s, c, to); const on = this.shoulder && (c === camera || c === mirror) && !highUp(camera); for (const l of lots.slice(1)) for (const m of l.old) m.layers.mask = 1;
      // The puddles see the same squares upside down, so there what is above and below the picture counts too.
      if (on) { EYE.setFromProjectionMatrix(LENS_OF.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); if (mirror) EYE.planes[2].copy(EYE.planes[3].copy(EYE.planes[4])); } for (const l of lots) l.draw(on, hidden, eye, !!mirror); if (on && wet && garden) garden.mesh.layers.mask = 0;
    };
  }
  // Is the low camera the one behind her now? The title, the maps and the dawn have views of their own.
  get shoulder() { return this.low && (this.mode === 'night' || this.mode === 'now'); }
  // iOS may take the graphics chip away and give it back empty. three.js restarts itself; what was only ever on the chip is made again here:
  // the paving and openness pictures, both shadow maps, the grade, every shader, and tonight's cheese, from a list of the splats so far.
  watchChip() {
    const fx = this.fx, splat = fx.splat.bind(fx); this.splats = []; fx.splat = (...a) => { const n = fx.queue.length; splat(...a); for (let i = n; i < fx.queue.length && this.splats.length < 4000; i++) this.splats.push(fx.queue[i]); };
    this.canvas.addEventListener('webglcontextlost', () => { this.lost = true; this.onLost?.(); });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false; this.renderer.info.autoReset = false; this.bake(); this.shadows.restore(); this.post.restore(); const n = fx.splats; fx.wipe(); fx.queue.push(...this.splats); fx.splats = n; while (fx.queue.length) fx.stampAll();
      for (const p of this.parts) p.restore(); this.warmUp(); this.onBack?.();
    });
  }
  moving(o) { for (let p = o; p; p = p.parent) if (p === this.world.court || p === this.world.great || p === this.moves.all) return true; return false; }
  // The lower half of the snow on the far mountains lies just inside the rock, and 16 bits of depth turn the line where it goes in into a saw.
  // So each cap ends at that line, a fifth of the way down, and lies a little proud of the rock.
  liftSnow(g) {
    const p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) if (c.getX(i) > 0.6) { const n = Math.round((p.getX(i) + 90) / 15), x = n * 15 - 90, z = -92 - n % 3 * 9, top = (26 + n * 17 % 18) * 1.01 - 2; p.setXYZ(i, x + (p.getX(i) - x) * 0.53, top + (p.getY(i) - top) * 0.5, z + (p.getZ(i) - z) * 0.53); }
    p.needsUpdate = true;
  }
  // Shapes that arrive without a `look` get one from their paint. See light.js.
  dressUp(root) { root.traverse(o => { if (o.isMesh && o.material.userData?.kind) dress(o.geometry, o.parent === this.world.court ? COURT_LOOK : null); }); }
  // Comic-book outlines are off unless the page is opened with ?ink=1.
  dropInk() {
    const inked = o => o.isMesh && String(o.material?.customProgramCacheKey?.()).startsWith('hull'), out = []; this.scene.traverse(o => { if (inked(o)) out.push(o); }); for (const o of out) o.removeFromParent();
    this.scene.traverse(o => o.geometry?.deleteAttribute('hull')); this.noHull = true;           // the smoothed normals only outlines use
    for (const n of NAMES) for (const p of this.troupes[n].parts || []) p.hull = null; if (this.world.stage) this.world.stage.ink = false;
  }
  // Lamps, the moon and the flashes of a fight are really bright, so that they glow. Everything else stays under 1.
  brighten() {
    const W = this.world, M = this.moves; W.glass.material.color.setRGB(5.6, 3.7, 1.9); W.moonDisc.material.color.multiplyScalar(2.4); W.halos.material.uniforms.uLamp = this.halo = { value: new T.Color() };
    this.eyes.material.color.setScalar(2); this.stars.material.color.multiplyScalar(1.7); M.flash.material.color.setScalar(1.9); M.wave.material.color.setScalar(1.3); for (const s of M.slashes) s.m.material.color.setScalar(1.08);
  }
  resize(w, h) {
    this.size = { w, h }; const screen = min(devicePixelRatio || 1, 2); this.ratio = ratioFor(this.tier, this.step, w, h, screen);
    this.renderer.setPixelRatio(this.post.path === 'direct' ? this.ratio : screen); this.renderer.setSize(w, h, false); this.post.resize(Math.round(w * this.ratio), Math.round(h * this.ratio)); this.desktop?.resize(this.post.w, this.post.h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  // One step from tiers.js. Only sizes, counts and uniforms change here, so no shader is ever built during a night.
  setQuality(step) { this.step = step; this.post.levels = step.bloom; LIGHT.uWet.value = step.wet; for (const p of this.parts) p.quality(step); this.resize(this.size.w, this.size.h); }
  // Build every shader now, including the see-through houses, so the first time one is needed in a fight costs nothing.
  warmUp() {
    this.renderer.setRenderTarget(this.post.target);           // a shader is built for the picture it draws into
    const spare = [this.routePaint, this.scoutPaint].map(m => new T.Mesh(G.box, m)); this.scene.add(...spare);           // the evening's painted routes do not exist yet
    const thin = on => { for (const f of this.world.fade) for (const m of f.mats) { m.transparent = on; m.needsUpdate = true; } this.renderer.compile(this.scene, this.camera); };
    thin(true); thin(false); for (const m of spare) m.removeFromParent(); this.moves.warmed = true;
    this.renderer.setRenderTarget(this.fx.map); this.renderer.compile(this.fx.stampScene, this.fx.stampCam); this.renderer.setRenderTarget(null);           // cheese landing on the street
    // A shadow's shader is only built once something throws that shadow, so for two unseen frames everything does, out or not, near or far. Two, because
    // three.js keeps the last shader if the next thing seems to fit it, and only redraws the town's shadows in the first. Which one a thing gets depends on what came before.
    const was = [], set = (o, k, v) => { if (o[k] !== v) { was.push([o, k, o[k]]); o[k] = v; } }; this.scene.traverse(o => { if (o.isMesh && o.castShadow) { set(o, 'frustumCulled', false); for (let p = o; p; p = p.parent) set(p, 'visible', true); } });
    this.shadows.restore(); for (let i = 0; i < 2; i++) { this.shadows.frame(0, this.look, this.pos, REACH_NEAR, 'warm', 0, 1); this.draw(); } for (const [o, k, v] of was) o[k] = v; this.shadows.restore();
  }
  // Draw what is there now: shadows, the scene, then everything post.js does to it.
  draw() { if (this.lost) return; const r = this.renderer; this.desktop?.before(r); r.setRenderTarget(this.post.target); r.render(this.scene, this.camera); this.post.finish(this.clock, this.camera); }

  effects() {
    const s = this.scene, fx = this.fx = new Effects(s, this.renderer); this.moves = new MoveFx(s); fx.calm = this.calm < 1 ? 0.5 : 1;
    // The reactions that belong to a character or the whole picture rather than to a spot on the ground.
    Object.assign(fx, {
      struck: (id, k, dx, dz) => { const a = this.animOf(id); a.age = 0; a.k = min(1.2, k); a.way = dx || dz ? atan2(dx, dz) : a.way; },
      thump: id => { this.animOf(id).thump = 0; },
      bagged: ids => { for (const id of ids || []) { const a = this.animOf(id); a.age = 0; a.k = 0.8; } },
      helmet: e => this.popHelmet(e), lick: () => { this.licking = 1e-4; },
      lens: mozz => { if (this.calm < 1 || !this.lensLeft || this.clock - this.lensAt < 25) return; this.lensLeft--; this.lensAt = this.clock; this.onLens?.(!!mozz); },
    });
    // Gold stars going round a dizzy cat's head. Three, then two, then one: that is how long is left before he gets up.
    const st = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i * PI / 5, r = i % 2 ? 0.075 : 0.18; st[i ? 'lineTo' : 'moveTo'](sin(a) * r, cos(a) * r); }
    this.stars = new T.InstancedMesh(new T.ShapeGeometry(st), new T.MeshBasicMaterial({ color: 0xffe27a, side: T.DoubleSide }), 90); this.stars.frustumCulled = false; this.stars.count = 0; s.add(this.stars);
    // Someone is always out there. Whoever is waiting beyond the gate shows as a pair of eyes in the dark.
    const eyes = new Builder(), round = new T.CircleGeometry(1, 12);
    for (const x of [-0.19, 0.19]) { eyes.add(round, 0xffd84a, x, 0, 0, 0.14, 0.1, 1); eyes.add(round, 0x1a0b30, x, 0, 0.01, 0.028, 0.085, 1); }
    this.eyes = new T.InstancedMesh(eyes.build(), glow({ fog: false }), 24); this.eyes.frustumCulled = false; this.eyes.count = 0; s.add(this.eyes);
    this.chunks = cheddar(this.world.stage, this.world.wheels.paint);
    // Daisy's routes, drawn in purple on the planning map
    this.arrows = new T.Group(); s.add(this.arrows); this.routePaint = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }); this.scoutPaint = new T.MeshBasicMaterial({ color: 0xff7ac8, transparent: true, depthWrite: false });
  }
  animOf(id) { let a = this.anim.get(id); if (!a) { if (this.anim.size > 90) this.anim.clear(); this.anim.set(id, a = { age: 9, k: 0, way: 0, thump: 9 }); } return a; }
  // A clean street, two fresh blobs for the lens, and nobody mid-tumble.
  newNight() {
    this.physics?.clear();
    // Overlap the first download with the dive from the map. Nothing in
    // the title, planning or fixed-tick game logic waits on WebAssembly.
    if (typeof WebAssembly === 'object') this.loadingPhysics ||= import('./jolt.js')
      .then(m => m.loadJolt()).then(world => { this.physics = world; })
      .catch(e => this.withoutPhysics(e));
    for (const p of this.parts) p.newNight(); this.fx.wipe(); this.splats.length = 0; this.fx.clear(); this.anim.clear(); this.helmets.length = 0; this.licking = 0; LIGHT.uLick.value = 0; this.lensLeft = 2; this.lensAt = this.clock - 20; this.recoil = new Recoil(this.calm); this.rig = null; for (const f of this.world.flames) f.lit = true;
  }
  withoutPhysics(error) {
    this.physics = null;
    this.loadingPhysics = null;   // try again on the next dive after a dropped connection
    console.warn('Using fixed-tick motion without Jolt', error);
  }
  stepPhysics(sim) {
    if (!this.physics) return;
    try { this.physics.advance(sim, this.helmets); }
    catch (error) { this.withoutPhysics(error); }
  }
  react(e) {
    if (e.type === 'wallbreak' && this.physics) {
      try { this.physics.shatter(e); }
      catch (error) { this.withoutPhysics(error); }
    }
    if (e.type === 'swing') this.moves.swing(e); else if (e.type === 'strike' && e.third) this.moves.crown(e); else if (e.type === 'bark') this.moves.bark(e);
    const r = REACT[e.type]; if (r) { r.fx(this.fx, e); r.cam(this.recoil, e); }
    for (const p of this.parts) p.react(e);
  }

  drawArrows(counts, court, show) {
    for (const c of [...this.arrows.children]) { this.arrows.remove(c); c.geometry.dispose(); }        // the paint stays, or its shader would be built anew every evening
    if (!show) return;
    // Both groups enter together and split in the yard. Paint the shared stretch only once.
    // The light direction marks are batched with the road, below the guards' feet.
    const b = new Builder();
    const line = (pts, n) => {
      const w = 0.33 + min(0.21, n * 0.007);
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = hypot(bx - ax, bz - az), a = atan2(bx - ax, bz - az);
        b.add(STRIP, 0x9840e8, (ax + bx) / 2, 0.36, (az + bz) / 2, w, 1, l + w, 0, a);
        const marks = max(1, round(l / 4.8));
        for (let j = 0; j < marks; j++) {
          const d = l * (j + 0.5) / marks;
          b.add(ARROW, 0xf3d7ff, ax + sin(a) * d, 0.43, az + cos(a) * d, 0.8, 1, 1.4, 0, a);
        }
      }
    };
    if (counts.main) line(PATHS.main(court), counts.main);
    if (counts.alley) line(PATHS.alley().slice(counts.main ? 1 : 0), counts.alley);
    if (!b.empty) { const m = new T.Mesh(b.build(), this.routePaint); m.renderOrder = 3; this.arrows.add(m); }
  }
  // Daisy's answer: a scout runs the new route and leaves a dashed trail behind him.
  startScout(route, court, finished = false) {
    this.stopScout();
    const pts = PATHS[route](court), b = new Builder(), dash = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = hypot(bx - ax, bz - az), a = atan2(bx - ax, bz - az);
      for (let d = 0.5; d < l; d += 1.7) { const x = ax + sin(a) * d, z = az + cos(a) * d; b.add(ARROW, 0xffffff, x, 0.35, z, 0.78, 1, 1.4, 0, a); dash.push([x, z, a]); }
    }
    const m = new T.Mesh(b.build(), this.scoutPaint); m.renderOrder = 4; this.scene.add(m);
    const d = 2.6, count = m.geometry.attributes.position.count;
    this.scout = { m, dash, court, t: finished ? d : 0, d, each: count / dash.length };
    m.geometry.setDrawRange(0, finished ? count : 0);
  }
  stopScout() { const s = this.scout; if (!s) return; this.scene.remove(s.m); s.m.geometry.dispose(); this.scout = null; }
  drawScout(dt) {
    const s = this.scout; if (!s) return;
    s.t = min(s.d, s.t + dt); const f = s.t / s.d * (s.dash.length - 1), i = floor(f), p = s.dash[i], q = s.dash[min(i + 1, s.dash.length - 1)];
    s.m.geometry.setDrawRange(0, (i + 1) * s.each);
    const run = s.t < s.d; this.troupes.grunt.push({ x: lerp(p[0], q[0], f - i), z: lerp(p[1], q[1], f - i), yaw: run ? p[2] : 0, scale: 2, y: run ? abs(sin(this.clock * 14)) * 0.2 : 0 }, poseOf(run ? 'run' : 'up', this.clock));
  }

  // ---------- camera ----------
  setMode(mode, time = 1.6) {
    if (mode === this.mode) return;
    this.via = this.mode === 'plan' && mode === 'night' ? DROP_VIA : null;
    this.fromPos.copy(this.pos); this.fromLook.copy(this.look); this.fromFov = this.camera.fov; this.mode = mode; this.blend = 0; this.blendTime = time;
  }
  aim(mode, pos, look, dt) {
    const f = this.focus;
    if (mode === 'plan' || mode === 'map') {
      const i = this.inset, w = max(120, this.size.w - i.l - i.r), h = max(120, this.size.h - i.t - i.b), ppm = min(w / 37, h / 43);
      const d = this.size.h / ppm / (2 * Math.tan(PLAN_FOV * PI / 360));
      const cx = 1 - ((i.l - i.r) / 2) / ppm, cz = 1.2 - ((i.t - i.b) / 2) / ppm;
      look.set(cx, 0, cz); pos.set(cx, d, cz + d * 0.01);
    } else if (this.low && mode === 'window') { const a = sin(this.clock * 0.1); pos.set(3 + a, 10.5, this.camera.aspect < 0.9 ? 36 : 31); look.set(0.5, 3.4, -8); } else if (this.shoulder) {
      const n = lowView({ w: this.size.w, h: this.size.h, x: f.x, z: f.z, yaw: this.yaw, wide: ease(this.wide), show: this.show, lean: this.lean, land: this.land, ...this.rig, close: mode === 'now' ? 1 : 0 }); look.set(...n.look); pos.set(...n.pos);
    } else if (mode === 'title') { const a = sin(this.clock * 0.12) * 0.16; pos.set(sin(a) * 26, 7.5, cos(a) * 21 - 2); look.set(0, 3.8, -14); if (this.camera.aspect < 0.8) pos.z += 9; } else if (mode === 'window') { pos.set(4 + sin(this.clock * 0.1), 17, 33); look.set(0, 1, 0); } else {
      const s = sin(this.yaw), c = cos(this.yaw);
      if (mode === 'now') {
        const k = this.camera.aspect < 0.9 ? 1.4 : 1;
        pos.set(f.x + s * 8.4 * k, 5 * k, f.z + c * 8.4 * k); look.set(f.x * 0.4, 0.8, f.z * 0.4 - 1);
      } else {
        // With a crowd on the court, step back and slide toward its middle so nearly all of it is in view.
        const n = nightView({ w: this.size.w, h: this.size.h, x: f.x, z: f.z, yaw: this.yaw, wide: ease(this.wide), show: this.show, lean: this.lean, land: this.land });
        look.set(...n.look); pos.set(...n.pos);
      }
    }
  }
  // Ease out when cats crowd the court or the town is turning, and come back in once it thins out.
  watchCourt(dt, sim) {
    const k = sim.court, falling = k.snap > 0 || !!k.volley, turning = k.shout || falling, near = beside(sim.bella.x, sim.bella.z), n = near ? sim.cats.filter(c => sim.hittable(c) && hypot(c.x, c.z) < 6.6).length : 0;
    // Also at sunrise, to watch them all run.
    if (near && (n >= CROWD || sim.moving()) || turning || sim.light) this.wideFor = 1.5; else if (n <= THIN) this.wideFor -= dt;
    // The Great Move is for everyone to see, so if Bella called it from somewhere else the view goes to the court.
    if (turning && !near) this.showFor = 0.9; else this.showFor -= dt;
    this.show += ((this.showFor > 0 ? 1 : 0) - this.show) * (1 - exp(-dt * 5)); if (this.show < 0.001) this.show = 0;
    // As the court tips its riders, lean toward where they land, just until the nets have closed. On a tall phone
    // that can put Bella out of the picture for a moment, so keep it short; nothing can hurt her while it lasts.
    if (k.phase === 'turn' && k.shout && k.n > BEAT_STEPS * 2.1) { this.leanFor = 0.55; this.land = sim.landing(k.pos === 'main'); } else if (falling) this.leanFor = 0.55; else this.leanFor -= dt;
    this.lean += ((this.leanFor > 0 ? 1 : 0) - this.lean) * (1 - exp(-dt * 3.4)); if (this.lean < 0.001) this.lean = 0;
    this.wide += ((this.wideFor > 0 ? 1 : 0) - this.wide) * (1 - exp(-dt * 2.4)); if (this.wide < 0.001) this.wide = 0;
  }
  fogTo(near, far, k) { const f = this.scene.fog; f.near = lerp(f.near, near, k); f.far = lerp(f.far, far, k); }
  moveCamera(dt, bella, sim) {
    if (sim) this.watchCourt(dt, sim); else this.wide = this.wideFor = this.lean = this.leanFor = this.show = this.showFor = 0;
    if (bella) {
      const k = 1 - exp(-dt * (this.low ? 11 : 7)); this.focus.x = lerp(this.focus.x, bella.vx, k); this.focus.z = lerp(this.focus.z, bella.vz, k);
      const goal = bella.vx > 6.5 && abs(bella.vz) < 3 ? -0.5 : 0;     // the cellar street has its own angle
      // The low camera turns further, to look right along it, and only turns back once she is well out on the court again.
      if (this.low) this.turned = abs(bella.vz) < 3.2 && bella.vx > (this.turned ? 5.2 : 6.6);
      this.yaw = lerp(this.yaw, this.low ? this.turned ? LOW_TURN : 0 : goal, 1 - exp(-dt * 2.2));
      if (this.low) { const to = this.skyline.rig(this.focus.x, this.focus.z, this.yaw), r = this.rig ||= to; r.lift = lerp(r.lift, to.lift, 1 - exp(-dt * (to.lift > r.lift ? 6 : 3))); r.shift = lerp(r.shift, to.shift, 1 - exp(-dt * 4)); }
    }
    this.sim = sim;
    const p = this.tmp, l = this.tmp2 ||= new T.Vector3();
    this.aim(this.mode, p, l, dt);
    const top = this.mode === 'plan' || this.mode === 'map', want = top ? PLAN_FOV : this.shoulder ? lowShot(this.size.w, this.size.h, ease(this.wide)).fov : LENS, b = this.blend < 1 ? min(1, this.blend + dt / this.blendTime) : 1;
    let fov = want;
    if (this.blend < 1) {
      this.blend = b;
      if (this.via) {
        // The dive: down from the map to the gate, where the eyes are, then back behind Bella. Height shrinks by halves, so it falls evenly.
        const e1 = ease(min(1, b / 0.6)), e2 = ease(clamp01((b - 0.52) / 0.48)), v = this.via; fov = lerp(this.fromFov, want, ease(min(1, b / 0.5)));
        const at = (a, m, z, k) => lerp(lerp(a, m, e1), z, e2); this.pos.set(at(this.fromPos.x, v.pos[0], p.x), lerp(exp(lerp(Math.log(max(1, this.fromPos.y)), Math.log(v.pos[1]), e1)), p.y, e2), at(this.fromPos.z, v.pos[2], p.z));
        this.look.set(at(this.fromLook.x, v.look[0], l.x), at(this.fromLook.y, v.look[1], l.y), at(this.fromLook.z, v.look[2], l.z));
      } else { const e = ease(b); fov = lerp(this.fromFov, want, e); this.pos.lerpVectors(this.fromPos, p, e); this.look.lerpVectors(this.fromLook, l, e); }
    } else { this.pos.copy(p); this.look.copy(l); }
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.position.copy(this.pos);
    // At night the mist closes in just past what the player needs to see. Everywhere else it stays far off.
    if (top || this.fromFov < 39 && this.blend < 1 && this.mode !== 'night') this.fogTo(900, 990, 1);
    else if (this.shoulder) { const s = lowShot(this.size.w, this.size.h, this.wide); this.fogTo(s.fogNear, s.fogFar, this.blend < 1 ? 1 : min(1, dt * 5)); }
    else if (this.mode === 'night') { const d = this.pos.distanceTo(this.look), n = nightShot(this.size.w, this.size.h, 0); this.fogTo(d + 3, max(n.fogFar, d + 26), this.blend < 1 ? 1 : min(1, dt * 5)); } else this.fogTo(60, 150, min(1, dt * 6));
    const r = this.recoil; r.x = this.look.x; r.z = this.look.z; r.step(dt); const give = this.shoulder ? 0.5 : 1;          // from close by, a shove looks twice as big
    const eye = this.camera.position, t = this.tmp3 ||= new T.Vector3(); if (!top) { t.copy(this.look).sub(eye).normalize().multiplyScalar(r.p[3] * give); eye.add(t); eye.x += (r.p[0] + r.jx) * give; eye.y += (r.p[1] + r.jy) * give; eye.z += r.p[2] * give; t.set(this.look.x + r.p[0] * give, this.look.y + r.p[1] * give, this.look.z + r.p[2] * give); } else t.copy(this.look);
    this.camera.lookAt(t); this.camera.updateMatrixWorld();
    // With a drawer and safe insets the long map lens can lift the eye over 420 m
    // above the street. Keep the ground and its backdrop in range throughout the flight.
    const near = this.nearLimit(), far = max(420, eye.y + 80);
    if (abs(near - this.camera.near) > near * 0.02 || far !== this.camera.far) {
      this.camera.near = near; this.camera.far = far; this.camera.updateProjectionMatrix();
    }
  }
  // As far out as nothing in the picture can be nearer than. Depth is finest just behind this limit, so 16 bits of it then go as far as 24 did.
  nearLimit() {
    if (this.shoulder) return this.nearLow(); const p = this.camera.position, e = this.camera.matrixWorld.elements, ty = Math.tan(this.camera.fov * PI / 360), tx = ty * this.camera.aspect, fall = e[9] + ty * e[5]; let n = fall > 0.01 ? (p.y - LOW) / fall : 1;          // where the lowest line of sight comes down to LOW
    for (const [x0, x1, top, z0, z1] of TALL) {
      let d = 1e9, l = 1e9, r = -1e9, b = 1e9, t = -1e9; for (let i = 0; i < 8; i++) { const x = (i & 1 ? x1 : x0) - p.x, y = (i & 2 ? top : 0) - p.y, z = (i & 4 ? z1 : z0) - p.z, u = x * e[0] + y * e[1] + z * e[2], v = x * e[4] + y * e[5] + z * e[6]; d = min(d, -(x * e[8] + y * e[9] + z * e[10])); l = min(l, u); r = max(r, u); b = min(b, v); t = max(t, v); }
      n = min(n, max(d, l / tx, -r / tx, b / ty, -t / ty));                         // a thing off to one side only comes into the picture further away
    }
    return max(1, n * 0.9);
  }
  // Down among the houses that would leave next to nothing, so there everything is asked how near it is: the town square by square, and whoever is about.
  nearLow() {
    const p = this.camera.position, e = this.camera.matrixWorld.elements, ty = Math.tan(this.camera.fov * PI / 360), tx = ty * this.camera.aspect, lens = { e, tx, ty, fall: e[9] + ty * e[5] }, s = this.sim; let n = this.skyline.nearest(p, lens); if (lens.fall > 0.01) n = min(n, (p.y - 0.3) / lens.fall);
    const post = (o, top, r) => { n = min(n, column(p, lens, o.x, top, o.z, r)); };
    if (s) {
      post(s.bella, 4.3, 1); post(s.indy, 2.4, 0.8); post(s.great, 3, 0.7); post(s.great, 2.1, 1.4); for (const m of s.poms) post(m, 1.8, 0.6); for (const i of s.items) post(i, 2.7, 1.9); for (const w of s.dropped) post(w, 1.4, 0.7); for (const w of s.shots) post(w, 1.6, 0.9); for (const h of this.helmets) post(h, 3, 0.5);
      for (const c of s.cats) post(c, c.state === 'netted' ? 9 : (c.type === 'chonk' ? 3.5 : 2.5) + (c.air > 0 ? 2 : 0), c.type === 'chonk' ? 1.3 : 0.8);
    }
    return max(0.5, n * 0.92);
  }
  project(x, y, z) {
    const v = this.pv ||= new T.Vector3(); v.set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.size.w, y: (-v.y * 0.5 + 0.5) * this.size.h, nx: v.x, ny: v.y, front: v.z < 1 };
  }
  // From down there a house can hide a cat, and then he counts as out of the picture: he gets a marker, and nobody is hurt by what they could not see.
  visible(x, z) { const p = this.project(x, 0.6, z); return p.front && abs(p.nx) < 0.96 && abs(p.ny) < 0.94 && !(this.shoulder && hypot(x - this.focus.x, z - this.focus.z) > 3 && this.skyline.hides(this.camera.position, x, 1, z)); }
  // Up on the stick is always up the picture. The low camera asks where it really looks, so that holds in every turn it makes.
  stick(x, z) { const a = this.low ? heading(this) : this.yaw, s = sin(a), c = cos(a); return { x: x * c + z * s, z: -x * s + z * c }; }

  // Project a pair of Jolt samples onto the very same frame as the
  // characters. Free props use all three coordinates. For a pickup or a
  // hit, trim any slip against the line used by the rules and the radar.
  poseBody(body, at) {
    const a = this.alpha, l = body.prev, r = body.now;
    this.v.set(lerp(l[0], r[0], a), lerp(l[1], r[1], a), lerp(l[2], r[2], a));
    if (at) {
      this.v.x = max(at.x - .16, min(at.x + .16, this.v.x));
      this.v.z = max(at.z - .16, min(at.z + .16, this.v.z));
    }
    this.q.fromArray(l, 3).slerp(this.toQ.fromArray(r, 3), a);
  }
  poseRoller(o, at, block = false) {
    const body = this.physics?.props.get(o);
    if (body) return this.poseBody(body, at);
    const a = this.alpha, spin = lerp(o.prevSpin, o.spin, a);
    this.v.set(at.x, lerp(o.py, o.y, a), at.z);
    this.q.setFromEuler(this.e.set(spin, o.yaw, block ? spin * .28 : PI / 2, 'YXZ'));
  }
  drawCheese(sim, at) {
    const { mat, v, q, one, world: W } = this, g = sim.great, p = at(g), body = this.physics?.props.get(g);
    if (body) {
      this.poseBody(body, p);
      // The seal is already modelled on its edge, unlike a store wheel.
      q.multiply(this.untilt ||= new T.Quaternion(0, 0, -Math.SQRT1_2, Math.SQRT1_2));
    } else {
      v.set(p.x, g.s ? 1.28 : 1.5, p.z);
      q.setFromEuler(this.e.set(lerp(g.prevSpin ?? g.spin, g.spin, this.alpha), g.yaw, 0, 'YXZ'));
    }
    // Ease back up onto the plinth over the last half metre.
    if (g.s && !g.moving && g.s < .5) {
      const f = ease(1 - g.s * 2);
      v.y = lerp(v.y, 1.5, f);
      q.slerp(this.toQ.setFromEuler(this.e.set(g.spin, g.yaw, 0, 'YXZ')), f);
    }
    W.great.position.copy(v); W.great.quaternion.copy(q);
    this.shadows.blob(v.x, v.z, 1.15, max(0, v.y - 1.28));

    const chips = this.physics?.chips;
    if (sim.blocks.length || chips?.length) {
      const chunks = this.chunks;
      for (const o of sim.blocks) {
        this.poseRoller(o, at(o), true);
        chunks.put(mat.compose(v, q, one.setScalar(min(1, o.t * 8))));
        this.shadows.blob(v.x, v.z, .5, v.y);
      }
      if (chips) for (const o of chips) {
        this.poseBody(this.physics.props.get(o));
        chunks.put(mat.compose(v, q, one.setScalar(o.k * min(1, (1.8 - o.age) * 4))));
      }
    }
    let n = 0;
    for (const group of [sim.shots, sim.dropped]) for (const o of group) {
      if (n >= 90) break;
      this.poseRoller(o, at(o));
      W.wheels.setMatrixAt(n++, mat.compose(v, q, one.setScalar(o.radius / .42)));
      this.shadows.blob(v.x, v.z, o.radius, max(0, v.y - o.radius));
    }
    return n;
  }

  // ---------- helmets ----------
  // A beaten cat's helmet flies off, bounces, and stays in the street until dawn.
  popHelmet(e) {
    const l = hypot(e.vx || 0, e.vz || 0), a = l > 0.5 ? atan2(e.vx, e.vz) + (Math.random() - 0.5) * 0.8 : Math.random() * 6.28, v = 2.2 + Math.random() * 2, k = SIZE[e.cat] || 1, mine = this.helmets.filter(h => h.cat === e.cat);
    if (mine.length >= LOOSE[e.cat]) this.helmets.splice(this.helmets.indexOf(mine[0]), 1);
    this.helmets.push({ cat: e.cat, k, x: e.x, y: 0.95 * k, z: e.z, vx: sin(a) * v, vy: 6 + Math.random() * 2, vz: cos(a) * v, rx: 0, ry: a, rz: 0, sx: 7 + Math.random() * 6, sz: (Math.random() - 0.5) * 8, rest: (Math.random() - 0.5) * 0.9, still: false });
  }
  drawHelmets(dt, sim, far) {
    for (const h of this.helmets) {
      const body = this.physics?.props.get(h);
      if (body) {
        if ((hypot(h.x - this.look.x, h.z - this.look.z) < OUTLINE_R) === !far) {
          this.poseBody(body);
          const { x, y, z } = this.e.setFromQuaternion(this.q, 'YXZ');
          this.troupes[h.cat].helmet(this.v.x, this.v.y, this.v.z, x, y, z, h.k);
        }
        continue;
      }
      if (sim && !far && !h.still && !this.physics) {
        const low = 0.17 * h.k; h.vy -= 18 * dt; h.y += h.vy * dt;
        const nx = h.x + h.vx * dt, nz = h.z + h.vz * dt; if (sim.walkable(nx, nz, 0.35, false)) { h.x = nx; h.z = nz; } else { h.vx *= -0.6; h.vz *= -0.6; }
        h.rx += h.sx * dt; h.rz += h.sz * dt;
        if (h.y < low) {
          h.y = low; h.vx *= 0.6; h.vz *= 0.6; h.sx *= 0.5; h.sz *= 0.5;
          if (h.vy < -2.2) h.vy *= -0.45; else { h.still = true; h.rx = 0.35; h.rz = h.rest; }
        }
      }
      if (hypot(h.x - this.look.x, h.z - this.look.z) < OUTLINE_R === !far) this.troupes[h.cat].helmet(h.x, h.y, h.z, h.rx, h.ry, h.rz, h.k);
    }
  }

  // ---------- frame ----------
  // camDt is real time: camera moves keep their length even when frames are slow.
  frame(dt, sim, alpha, plan, camDt = dt) {
    this.alpha = sim ? alpha : 1;
    this.chunks.count = 0;
    this.clock += dt; this.renderer.info.reset();           // counts cover every pass of the frame
    const t = this.clock, W = this.world, R = this.troupes;
    // One clock for everything: beats since the music's downbeat. Before the night starts it simply runs at the same 120 a minute.
    const was = this.beatN; this.beat = sim ? (sim.tick - sim.tick0 + alpha) / BEAT_STEPS : t * 2; this.beatN = floor(this.beat); this.onBeat = this.beatN !== was;
    // The sky keeps time: Deep Night, Midnight for the biggest waves, then first light over the mountains.
    const playing = sim && this.mood === 'night', mix = playing ? nightMix(sim.time, sim.dawnAt, sim.light) : this.mood === 'night' ? { deep: 1, leak: 0 } : { [this.mood]: 1, leak: this.mood === 'dawn' ? 2 : 0 };
    W.setNight(mix, min(1, dt * 1.6), mix.leak); this.midnight = mix.midnight || 0;
    const st = LIGHT.uStage.value; st.x = this.focus.x; st.y = this.focus.z; if (!sim) st.z = 0; else if (this.low) st.z *= 0.6;          // whoever looks down the street wants to see the end of it
    W.setMoon(sim && isFinite(sim.dawnAt) ? min(1, sim.time / sim.dawnAt) : 0.12);
    for (const n of NAMES) R[n].begin();
    this.shadows.begin();
    const at = e => { const o = this.o ||= {}; o.x = lerp(e.px ?? e.x, e.x, alpha); o.z = lerp(e.pz ?? e.z, e.z, alpha); return o; };
    if (sim) this.drawSim(dt, sim, at, t); else this.drawPlan(plan, t);
    this.drawScout(camDt);
    // Short-lived lights: a glow Bella carries, a warm one on the Great Wheel, and every flash from fx.js.
    const lights = this.lit ||= []; lights.length = 0; if (sim) lights.push({ x: sim.bella.vx, z: sim.bella.vz, r: 2.7, k: 0.3 }, { x: W.great.position.x, z: W.great.position.z, r: 3.2, k: 0.42 }); for (const l of this.fx.lights) lights.push({ x: l.x, z: l.z, r: l.r, k: l.k * 0.45 });          // enough to feel the blow, not so much that it bleaches whoever throws it
    W.burn(dt, t, this.beat - this.beatN, sim ? sim.lamps : null, lights); this.fx.update(dt, W.courtAngle); this.moves.frame(dt, this.camera);
    if (this.licking) { this.licking += dt; LIGHT.uLick.value = min(1, this.licking / 2.2); }
    const map = this.mode === 'plan' || this.mode === 'map', turning = !!sim && sim.court.phase !== 'idle';
    W.runSeams(camDt, sim ? sim.court.pos : plan ? plan.court : 'main', this.mode === 'title' || this.mode === 'window' ? 0.35 : turning ? 0.5 : 1, turning ? 1 : 0, map ? 1 : 0);
    for (const n of NAMES) R[n].end();
    this.shadows.end(); TURN.value = W.court.rotation.y; this.halo.value.copy(LIGHT.uLamp.value).multiplyScalar(0.8); this.halo.value.g *= 0.86; this.halo.value.b *= 0.6; for (const p of this.parts) p.frame(dt, sim);
    this.moveCamera(camDt, sim ? sim.bella : null, sim);
    W.fadeFor(this.camera, sim ? sim.bella.vx : 0, sim ? sim.bella.vz : 0, dt, !!sim && this.mode === 'night');
    // From above, the fighters' map stretches over the whole town. The town's own map follows the moon and the traps.
    const top = this.mode === 'plan' || this.mode === 'map' || this.mode === 'window', traps = Object.values(W.items).map(i => i.key).join() + this.mode;
    const low = !top && this.shoulder && (this.ahead ||= new T.Vector3()).set(this.focus.x - sin(this.yaw) * 4, 0, this.focus.z - cos(this.yaw) * 4);          // the low camera sees far up the street and nothing behind her
    this.shadows.frame(camDt, low || this.look, this.camera.position, top ? REACH_TOWN : low ? LOW_REACH : REACH_NEAR, traps, this.count = (this.count || 0) + 1, this.step.figures);
    this.post.setHour(hour); this.draw();
  }
  // Bella, Indy and the Poms. Bella's clock stops with her during hit-stop; nobody else's does.
  // Two swipes turn her from side to side. For the headbutt she rears back, then throws herself forward behind the crown.
  strikePose(b, r, t, hurt) {
    const x = 1 - b.strike / b.swingLen;
    if (b.stop > 0) r.sq = 0.88;
    if (b.combo < 3) { r.yaw += (b.combo === 1 ? 1 : -1) * (sin(min(1, x / 0.6) * PI / 2) * 1.1 - 0.6) * (1 - x * x); r.pitch = 0.16 * sin(x * PI); this.troupes.bella.push(r, poseOf(b.combo === 1 ? 'swipeR' : 'swipeL', t, x), hurt); return; }
    r.y += sin(x * PI) * 0.4; r.pitch = x < 0.38 ? -0.42 * sin(x / 0.38 * PI / 2) : x < 0.54 ? lerp(-0.42, 0.85, (x - 0.38) / 0.16) : 0.85 * (1 - ease((x - 0.54) / 0.46));
    this.troupes.bella.push(r, poseOf('butt', t, x), hurt);
  }
  drawFriends(dt, sim, at, t) {
    const R = this.troupes, b = sim.bella, bt = this.beat, turnY = this.turnY; let p = at(b); b.vx = p.x; b.vz = p.z;
    const r = { x: p.x, z: p.z, y: gateHop(p, sim.court), yaw: turnY(b, dt, 20), scale: SIZE.bella, flash: 0 }, hurt = b.hurt > 0 && sin(t * 40) > 0 ? 0xff9aa8 : 0xffffff;     this.fx.keep('bella', true, p.x, p.z, 1.08, 0xffd95a, 0.62);
    // Rolling, she hops onto a wheel of cheese. It goes to crumbs when the roll ends, and she drops back down.
    const rolling = b.roll > 0 && b.curl <= 0; this.up = (this.up || 0) + ((rolling ? 1 : 0) - (this.up || 0)) * (1 - Math.exp(-dt * 26)); if (this.up < 0.01) this.up = 0;
    this.moves.warm(this.renderer, this.camera, this.scene); this.moves.follow(p.x, p.z, r.yaw, rolling ? this.up : 0, dt);
    if (rolling) {
      this.moves.ride.position.y += r.y;   // carry the wheel over the moving rail with her
      r.y += this.up * (RIDE_R * 2 - 0.05);
    }
    if (this.rode && !rolling) this.fx.burst({ x: p.x, z: p.z }, 'crumb', 12, 0xffc53d, { v: 4, up: 3, y: 0.7, size: 0.14 }); this.rode = rolling;
    if (b.curl > 0) { r.sq = 0.6 + sin(t * 3) * 0.03; R.bella.push(r, poseOf('dizzy', t * 0.4)); } else if (rolling) { r.y += Math.abs(sin(t * 24)) * 0.06; r.roll = sin(t * 15) * 0.1; r.pitch = 0.12; R.bella.push(r, poseOf('ride', t)); } else if (b.strike > 0) {
      this.strikePose(b, r, t, hurt);
    } else if (b.barkCool > 1.1) { const f = (1.4 - b.barkCool) / 0.3; r.sq = 1 + 0.2 * sin(f * PI); r.way = b.face; r.lean = -0.25 * sin(f * PI); R.bella.push(r, poseOf('bark', t), hurt); } else if (b.moving) { r.y += abs(sin(bt * PI * 2)) * 0.1; r.way = b.face; r.lean = 0.12; R.bella.push(r, poseOf('march', bt), hurt); } else R.bella.push(r, poseOf('idle', t), hurt);
    const i = sim.indy; p = at(i); const hop = gateHop(p, sim.court);
    this.shadows.blob(r.x, r.z, 0.62, r.y); this.shadows.blob(p.x, p.z, 0.46, hop);
    R.indy.push({ x: p.x, z: p.z, yaw: turnY(i, dt), scale: SIZE.indy, y: hop + (i.moving ? abs(sin(bt * PI * 2)) * 0.09 : 0) }, i.slash > 0 ? poseOf('slash', t, 1 - i.slash / 0.3) : sim.court.phase === 'rumble' && sim.court.shout ? poseOf('up', t) : i.moving ? poseOf('march', bt) : poseOf('idle', t + 1));
    for (const m of sim.poms) {
      p = at(m); const lift = gateHop(p, sim.court), lick = this.licking > 0 && m.dizzy <= 0 && !m.moving, k = m.dizzy > 0 ? 'dizzy' : lick ? 'lick' : m.tug ? 'reach' : m.moving ? 'march' : 'idle';
      this.shadows.blob(p.x, p.z, 0.42, lift); R.pom.push({ x: p.x, z: p.z, yaw: turnY(m, dt), scale: SIZE.pom, sq: m.dizzy > 0 ? 0.7 : lick ? 0.85 : 1, y: lift + (m.moving ? abs(sin(bt * PI * 2)) * 0.1 : 0) }, poseOf(k, k === 'march' ? bt : t + m.i * 0.7));
    }
  }
  turnY(e, dt, k = 14) { e.vy_ = e.vy_ === undefined ? e.face : e.vy_ + atan2(sin(e.face - e.vy_), cos(e.face - e.vy_)) * min(1, dt * k); return e.vy_; }
  // One cat: what he is doing, plus whatever has just been done to him. Returns his height, or null if he is out of sight.
  drawCat(c, dt, t, at, tick) {
    const p = at(c), sc = SIZE[c.type], big = c.type === 'chonk', a = this.anim.get(c.id), stop = c.stop > 0; c.vt = (c.vt ?? c.id * 1.7) + (stop ? 0 : dt); const v = c.vt;
    const o = this.co ||= {}; Object.assign(o, { x: p.x, z: p.z, yaw: this.turnY(c, stop ? 0 : dt, 12), scale: sc, y: 0, sq: 1, pitch: 0, roll: 0, way: 0, lean: 0, long: 1, flash: 0, bare: c.bare });
    const body = this.physics?.props.get(c), spring = c.shove?.up;
    let lift = 0;
    if (body) {
      this.poseBody(body);
      lift = max(0, this.v.y - c.r);
    } else if (spring && c.state === 'walk' && !c.air && c.stun > 0) {
      const age = (tick - c.shove.tick + this.alpha) * STEP;
      lift = max(0, age * (spring - 9 * age));
    }
    let k = 'march', tt = this.beat * (c.type === 'zoomie' ? 2 : 1), heavy = big ? 1 : 0;
    if (c.air > 0) {
      // In the air he stretches along the way he is going, and tumbles.
      const f = 1 - c.air / c.airT, s = hypot(c.vx, c.vz); o.y = sin(f * PI) * 2; o.way = atan2(c.vx, c.vz); o.lean = -atan2(cos(f * PI) * 2 * PI / c.airT, s + 0.1) * 0.8; o.long = 1 + min(0.55, s * 0.045) * (1 - f * 0.4); o.yaw = o.way; o.pitch = c.soft ? 0 : f * 6.28; k = 'flail'; tt = v;
    } else if (c.state === 'netted') {
      // Bundled up with the rest of the catch, limbs out, until the whole parcel is whisked away.
      const g = c.bag || { x: c.x, z: c.z, i: 0, n: 1, fx: c.x, fz: c.z }, in_ = ease(clamp01((c.t - 0.08) / 0.3)), ring = g.n > 1 ? 0.62 : 0.05, an = g.i / g.n * 6.28 + 0.4, go = max(0, c.t - 2.25), wr = sin(v * 13 + c.id) * 0.06;
      o.x = lerp(g.fx, g.x + sin(an) * ring + wr, in_); o.z = lerp(g.fz, g.z + cos(an) * ring, in_); o.y = in_ * (0.12 + (g.i % 2) * 0.62 + abs(sin(v * 9 + c.id)) * 0.07) + go * go * 58; o.yaw = an + sin(v * 5) * 0.4; o.roll = in_ * sin(v * 8 + c.id * 2) * 0.35; o.pitch = in_ * -0.25; o.scale = sc * lerp(1, big ? 0.72 : 0.84, in_); if (o.y > 9) return null; k = 'bagged'; tt = v;
    } else if (c.state === 'hole') {
      if (c.t < 0) { o.y = 0.28 + sin(v * 30) * 0.03; o.sq = 1.08; k = 'treading'; } else { if (c.t > 0.34) return null; o.y = 0.28 - c.t * c.t * 26; o.sq = 1.35; k = 'up'; } tt = v;
    } else if (c.daze > 0) {        // sat down, seeing stars; he shakes his head just before he gets up
      const last = c.daze < 1.1; o.sq = 0.78; k = 'dizzy'; tt = v * (last ? 2.6 : 1); if (last) o.yaw += sin(t * 34) * 0.22;
      for (let i = 0, m = Math.ceil(c.daze / DAZE_TIME * 3); i < m && this.starN < 90; i++) { const an = t * 3.4 + i * 6.283 / m + c.id; this.stars.setMatrixAt(this.starN++, this.mat.compose(this.v.set(p.x + sin(an) * 0.5 * sc, lift + (1.12 + sin(an * 2) * 0.05) * sc, p.z + cos(an) * 0.5 * sc), this.camera.quaternion, this.one.setScalar(1.15 * sc))); }
    } else if (c.sit > 0) { o.sq = 0.75; k = c.stun > 0 ? 'dizzy' : 'idle'; tt = v; } else if (c.state === 'vault') { k = 'wiggle'; o.sq = 0.9; o.yaw += sin(v * 18) * 0.16; tt = v; } else if (c.stun > 0) { k = a && a.age < 0.28 ? 'flail' : 'dizzy'; tt = v; } else if (c.attack > 0) { k = 'up'; o.sq = 1 + 0.12 * sin(v * 22); tt = v; } else if (c.state === 'scram') { k = 'flail'; o.y = abs(sin(v * 16)) * 0.3; o.way = o.yaw; o.lean = 0.3; o.long = 1.12; tt = v; } else if (c.state === 'chew' || c.state === 'haul' || c.state === 'grab' && c.hold > 0) { k = 'reach'; tt = v; if (c.state === 'chew') o.lean = 0.12 * exp(-(this.beat * 2 % 1) * 5), o.way = o.yaw; } else if (c.state === 'sniff') { k = 'idle'; tt = v; }
    if (k === 'march') { const f = tt - floor(tt); o.y = heavy ? abs(sin(tt * PI)) * 0.1 : abs(sin(tt * PI * 2)) * 0.1; o.sq = 1 - (heavy ? 0.1 : 0.06) * exp(-f * 7); }
    // What the last blow did: squashed and white while everything is stopped, then he springs back past his own shape.
    if (a) {
      if (!stop) { a.age += dt; a.thump += dt; }
      if (a.age < 0.7) { const w = a.k * exp(-a.age * 8); o.sq *= 1 - 0.4 * w * cos(a.age * 26); if (stop || a.age < 0.09) o.flash = stop ? 1 : 1 - a.age / 0.09; if (!(c.air > 0) && c.state !== 'netted') { o.way = a.way; o.lean = 0.55 * w; o.long = max(o.long, 1 + 0.3 * w * (a.age < 0.04 ? 0 : 1)); } }
      if (a.thump < 0.6) o.sq *= 1 - 0.5 * exp(-a.thump * 9) * cos(a.thump * 22);
    }
    if (lift > .005) {
      o.y += lift;
      if (spring) { k = 'flail'; tt = v; }
      else {
        // Keep the face readable. Only lean into the impulse while airborne.
        o.way = atan2(c.shove.x, c.shove.z);
        o.lean += min(.48, lift * 1.4) * hypot(this.q.x, this.q.z);
      }
    }
    const ps = poseOf(k, tt, heavy); if (c.carry) { ps.armL[0] = ps.armR[0] = -2.8; ps.armL[2] = 0.2; ps.armR[2] = -0.2; }
    if (c.state !== 'hole') this.shadows.blob(o.x, o.z, big ? 1.05 : 0.44, o.y); this.troupes[c.type].push(o, ps); return o.y;
  }
  drawSim(dt, sim, at, t) {
    const W = this.world, R = this.troupes, b = sim.bella;
    W.turnCourt(-sim.court.angle); W.court.position.y = sim.court.phase === 'rumble' ? sin(t * 60) * 0.02 * this.calm : 0;
    const M = this.mat ||= new T.Matrix4(), one = this.one ||= new T.Vector3(1, 1, 1);
    this.q ||= new T.Quaternion(); this.toQ ||= new T.Quaternion(); this.e ||= new T.Euler(); this.v ||= new T.Vector3();
    this.drawFriends(dt, sim, at, t);
    let nw = this.drawCheese(sim, at); const slot = this.slot ||= new T.Vector3();
    const wheel = (x, y, z) => { if (nw < 90) W.wheels.setMatrixAt(nw++, M.makeTranslation(x, y, z)); };
    // Near cats first, with outlines. Then the far ones without.
    const near = c => hypot(c.x - this.look.x, c.z - this.look.z) < OUTLINE_R; this.starN = 0;
    this.drawHelmets(dt, sim, false);
    for (const far of [false, true]) {
      if (far) { for (const n of ['grunt', 'zoomie', 'chonk']) R[n].split(); this.drawHelmets(0, sim, true); }
      for (const c of sim.cats) {
        if (near(c) === far) continue;
        const y = this.drawCat(c, dt, t, at, sim.tick); if (c.carry && y !== null) { const p = at(c); wheel(p.x, 1.55 * SIZE[c.type] + y, p.z); }
        // The ground jumps a little every time Big Chonk puts a foot down.
        if (this.onBeat && c.type === 'chonk' && c.state === 'walk' && c.stun <= 0 && c.sit <= 0 && c.stop <= 0 && dt > 0) { this.fx.ringOf(c.x, c.z, 0.8, 'puff', 6, 0xc9b4d8, { v: 1.8, up: 0.7, size: 0.4 }); this.recoil.dip(0.07, c); }
      }
    }
    one.setScalar(1); this.drawEyes(sim, t);
    this.stars.count = this.starN; this.stars.visible = this.starN > 0; this.stars.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < min(60, sim.wheels) && nw < 90; k++) { W.storeSlot(k, slot); wheel(slot.x, slot.y, slot.z); }
    W.wheels.count = nw; W.wheels.instanceMatrix.needsUpdate = true;
    const mark = sim.barkTarget && sim.hittable(sim.barkTarget) && sim.items.some(z => z.type === 'gouda') ? sim.barkTarget : null;
    this.fx.keep('target', !!mark, mark?.x, mark?.z, mark && 0.85 + mark.r + sin(this.beat * PI) ** 2 * 0.14, 0xffffff, 0.85);

    for (const it of sim.items) {
      const m = this.trap(it.spot, SPOT[it.spot], { type: it.type, age: it.age, spent: it.spent }); if (!m) continue;
      if (it.type === 'gouda') this.shadows.blob(SPOT[it.spot].x, SPOT[it.spot].z, 1.35, 0, 0.7);
      // The gun rears back when it fires, and settles again before the next shot.
      if (m.turret) { const full = [3, 2.5, 2][it.age], f = (full - it.cool) / 0.45, back = it.cool > 0 && f < 1 ? (1 - f) ** 2 : 0; m.turret.rotation.y = it.aim; m.turret.scale.set(1 + 0.18 * back, 1 + 0.12 * back, 1 - 0.3 * back); m.turret.position.set(-sin(it.aim) * 0.45 * back, 0, -cos(it.aim) * 0.45 * back); }
      // Cheddar shivers at every bite and sinks as it goes.
      if (it.type === 'wall' && !it.spent) { const left = max(0, it.hp / it.maxHp), bite = left < (m.left ?? 1) - 1e-4 ? exp(-(this.beat * 2 % 1) * 5) : 0; m.left = left; m.body.scale.y = (0.45 + 0.55 * left) * (1 - 0.05 * bite); m.body.position.x = bite * 0.04 * sin(t * 60); }
      // A sprung net has no strings; they creep back out from the middle, and span the pegs just as it is ready.
      if (m.web) { const grown = it.cool > 0 ? 1 - it.cool / NET_REARM[it.age] : 1; m.web.visible = grown > 0.04; m.web.scale.set(grown, 1, grown); m.web.position.y = it.fuse ? abs(sin(t * 40)) * 0.06 : 0; }
    }
  }
  // Traps are built as they are placed, so each new one is dressed here.
  trap(id, spot, state) { const m = this.world.setItem(id, spot, state); if (m?.group?.isObject3D && !m.dressed) { m.dressed = true; if (this.noHull) m.group.traverse(o => o.geometry?.deleteAttribute('hull')); this.dressUp(m.group); } return m; }
  drawEyes(sim, t) {
    let soon = sim.queue.length; for (const w of sim.waves) if (w.left > 0 && w.next - sim.time < 8.5) soon += w.left; for (const a of sim.away) if (a.t - sim.time < 5) soon++;
    // Even when nobody is due, three pairs watch from the dark. They bob on the beat, all together.
    const n = sim.light ? 0 : min(24, max(3, soon)), M = this.mat, v = this.v; this.eyes.count = n; this.eyes.visible = n > 0; if (!n) return;
    const bob = exp(-(this.beat - this.beatN) * 5) * 0.07;
    for (let i = 0; i < n; i++) {
      // Rows of five, each centred on the road, no two pairs quite the same height or size.
      const row = floor(i / 5), wide = min(5, n - row * 5), blink = sin(t * 1.3 + i * 2.7) > 0.96 ? 0.1 : 1, k = 1.2 + 0.18 * sin(i * 3.7);
      this.eyes.setMatrixAt(i, M.compose(v.set((i % 5 - (wide - 1) / 2) * 1.15 + sin(i * 5.1) * 0.25, 0.92 + 0.13 * sin(i * 2.3) - bob, -21 - row * 1.5 - (i % 2) * 0.5), this.camera.quaternion, (this.es ||= new T.Vector3()).set(k, k * blink, 1)));
    }
    this.eyes.instanceMatrix.needsUpdate = true;
  }
  drawPlan(plan, t) {
    const W = this.world, R = this.troupes;
    this.moves.hide(); this.rode = false; this.up = 0; this.stars.visible = this.eyes.visible = false; this.fx.keep('bella', false); this.fx.keep('target', false); if (this.mode !== 'window') this.helmets.length = 0; else for (const far of [false, true]) this.drawHelmets(0, null, far);
    if (!plan) return;
    const goal = plan.court === 'main' ? 0 : -PI / 2, turn = W.courtAngle + (goal - W.courtAngle) * 0.12; W.turnCourt(abs(goal - turn) < 0.002 ? goal : turn); W.court.position.y = 0;
    const slot = this.slot ||= new T.Vector3(), M = this.mat ||= new T.Matrix4(); let n = 0;
    for (; n < min(60, plan.wheels); n++) { W.storeSlot(n, slot); W.wheels.setMatrixAt(n, M.makeTranslation(slot.x, slot.y, slot.z)); }
    W.wheels.count = n; W.wheels.instanceMatrix.needsUpdate = true;
    W.great.position.set(HOME[0], 1.5, HOME[1]); W.great.rotation.set(0, .6, 0);
    // The map buttons carry Indy's outlines. Only built cheese stands in the street.
    for (const s of SPOTS) { const it = plan.items[s.id]; this.trap(s.id, s, it ? { type: it.type, age: it.age } : null); }
    if (this.mode === 'title') { this.v ||= new T.Vector3(); this.drawEyes(NOBODY, t); return; }        // the painted portraits stand where Bella would, and the eyes are already out there
    const p = plan.postAt; this.shadows.blob(0, 9.5 + (this.mode === 'plan' ? 2.6 : 0), this.mode === 'plan' ? 0.75 : 0.5); const big = this.mode === 'plan' ? 1.5 : 1, lick = this.mode === 'window' && this.mood === 'dawn';
    R.bella.push({ x: 0, z: 9.5 + (this.mode === 'plan' ? 2.6 : 0), yaw: 0, scale: SIZE.bella * (this.mode === 'plan' ? 1.25 : 0.8) }, poseOf('idle', t));
    R.indy.push({ x: 1.8, z: 10.6 + (this.mode === 'plan' ? 1.6 : 0), yaw: -0.3, scale: SIZE.indy * big }, poseOf('idle', t + 1));
    for (let i = 0; i < 4; i++) R.pom.push({ x: p.x + (i % 2 ? 1 : -1) * 0.9, z: p.z + (i > 1 ? 0.8 : -0.8) + (p.id === 'bella' ? 3.4 : 0), yaw: p.id === 'bella' ? 0 : PI * (this.mode === 'plan' ? 0 : 1), scale: SIZE.pom * big }, poseOf(lick ? 'lick' : 'idle', t + i));
  }
  // Rough GPU texture memory in MB, counted the way the build plan asks.
  memory() {
    const r = this.renderer, d = r.getDrawingBufferSize(new T.Vector2()); let m = d.x * d.y * 4 + this.post.bytes() + this.shadows.bytes() + this.bakes.bytes() + MAP_W * MAP_H * 2;
    for (const t of this.world.textures || []) if (r.properties.has(t)) m += t.image.width * t.image.height * 4 * 1.33;      // only what was really sent
    const seen = new Set(); this.scene.traverse(o => { const g = o.geometry; if (!g) return; for (const a of [...Object.values(g.attributes), g.index, o.instanceMatrix, o.instanceColor]) if (a?.array && !seen.has(a.array)) { seen.add(a.array); m += a.array.byteLength; } });
    for (const c of document.querySelectorAll('canvas')) if (c !== this.canvas) m += c.width * c.height * 4;           // the radar and the small map
    m += this.world.stage?.bytes?.() || 0;                     // batch.js keeps its shapes in textures
    for (const p of this.parts) m += p.bytes(); return m / 1048576;
  }
}
