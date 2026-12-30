// Draws the simulation: camera, characters, effects.
import * as T from 'three';
import { World } from './world.js';
import { Troupe, poseOf, LOOSE } from './actors.js';
import { Builder, G, toon, glow } from './geom.js';
import { SPOT, SPOTS, CATS, HOME, DAZE_TIME, LAST_LIGHT } from './config.js';
import { nightShot, nightView, LENS, CROWD, THIN, beside } from './frame.js';
import { MoveFx, RIDE_R } from './movefx.js';

const { sin, cos, min, max, PI, hypot, atan2 } = Math;
const PLAN_FOV = 14;               // a long lens keeps rooftops from leaning over the map
const lerp = (a, b, k) => a + (b - a) * k, ease = t => t * t * (3 - 2 * t);
// Everyone is drawn a little larger than life, and Bella most of all, so faces still read with the camera back.
const SIZE = { bella: 1.57, indy: 1.2, pom: 1, grunt: 1.06, zoomie: 1, chonk: 1.85 };
const OUTLINE_R = 15;              // cats further than this from the middle of the view go without an outline
const PATHS = {
  main: court => court === 'main' ? [[0, -20], [0, 13.5]] : [[0, -20], [0, 0], [14, 0]],
  alley: () => [[-0.8, -15], [-12.8, -15], [-12.8, 14], [-8.5, 15.5]],
};
const NAMES = ['bella', 'indy', 'pom', 'grunt', 'zoomie', 'chonk'];

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(40, 1, 1, 420);
    this.world = new World(this.scene);
    this.troupes = Object.fromEntries(NAMES.map(n => [n, new Troupe(this.scene, n)]));
    this.ratio = min(devicePixelRatio || 1, 2); this.inset = { l: 0, t: 0, r: 0, b: 0 };
    this.mode = 'title'; this.blend = 1; this.blendTime = 1; this.clock = 0; this.yaw = 0; this.focus = new T.Vector3(0, 0, 9); this.shake = 0;
    this.pos = new T.Vector3(0, 6, 4); this.look = new T.Vector3(0, 3, -18); this.fromPos = this.pos.clone(); this.fromLook = this.look.clone();
    this.wide = this.wideFor = this.lean = this.leanFor = this.show = this.showFor = 0; this.helmets = [];
    this.mood = 'dusk'; this.dome = []; this.tmp = new T.Vector3(); this.size = { w: 1, h: 1 };
    this.effects();
  }
  resize(w, h) {
    this.size = { w, h };
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  setRatio(r) { if (r === this.ratio) return; this.ratio = r; this.resize(this.size.w, this.size.h); }
  setShadows(on) {
    if (this.renderer.shadowMap.enabled === on) return;
    this.renderer.shadowMap.enabled = on; this.world.moon.castShadow = on;
    this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }

  effects() {
    const s = this.scene;
    const crumb = new Builder().add(G.box, 0xffffff, 0, 0, 0, 0.16).build();
    this.bits = new T.InstancedMesh(crumb, new T.MeshBasicMaterial({ color: 0xffffff }), 160); this.bits.frustumCulled = false; this.bits.count = 0; this.bits.setColorAt(0, new T.Color()); s.add(this.bits); this.particles = [];
    const ringGeo = new T.RingGeometry(0.86, 1, 36).rotateX(-PI / 2), disc = new T.CircleGeometry(1, 36).rotateX(-PI / 2);
    const mk = (geo, color, opacity) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); m.visible = false; m.renderOrder = 2; s.add(m); return m; };
    this.warns = Array.from({ length: 6 }, () => ({ ring: mk(ringGeo, 0xff4a7a, 0.95), disc: mk(disc, 0xff2f6a, 0.35), t: 0, d: 1, r: 1 }));
    this.pulses = Array.from({ length: 8 }, () => ({ m: mk(ringGeo, 0xffe17a, 0.8), t: 0, d: 1, r: 1 }));
    this.halo = mk(ringGeo, 0xffd95a, 0.75); this.mark = mk(ringGeo, 0xffffff, 0.9);
    this.moves = new MoveFx(s);
    // cheese-string domes over netted cats
    const d = new Builder(); for (let i = 0; i < 6; i++) d.add(G.ring, 0xffdf70, 0, 0, 0, 1, 1, 0.35, 0, i * PI / 6); for (const y of [0.3, 0.7]) d.add(G.ring, 0xffdf70, 0, y, 0, Math.sqrt(1 - y * y), Math.sqrt(1 - y * y), 0.35, PI / 2);
    const dg = d.build(); this.domes = Array.from({ length: 6 }, () => { const m = new T.Mesh(dg, toon({ transparent: true, opacity: 0.5 })); m.visible = false; s.add(m); return { m, t: 0 }; });
    // Gold stars going round a dizzy cat's head. Three, then two, then one: that is how long is left before he gets up.
    const st = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i * PI / 5, r = i % 2 ? 0.075 : 0.18; st[i ? 'lineTo' : 'moveTo'](sin(a) * r, cos(a) * r); }
    this.stars = new T.InstancedMesh(new T.ShapeGeometry(st), new T.MeshBasicMaterial({ color: 0xffe27a, side: T.DoubleSide }), 90); this.stars.frustumCulled = false; this.stars.count = 0; s.add(this.stars);
    // Whoever is waiting outside the gate shows as a pair of eyes in the dark.
    const eyes = new Builder(), round = new T.CircleGeometry(1, 12);
    for (const x of [-0.19, 0.19]) { eyes.add(round, 0xffd84a, x, 0, 0, 0.14, 0.1, 1); eyes.add(round, 0x1a0b30, x, 0, 0.01, 0.028, 0.085, 1); }
    this.eyes = new T.InstancedMesh(eyes.build(), glow({ fog: false }), 24); this.eyes.frustumCulled = false; this.eyes.count = 0; s.add(this.eyes);
    this.shotMesh = new T.InstancedMesh(this.world.wheelGeo, this.world.solid, 24); this.shotMesh.castShadow = true; this.shotMesh.frustumCulled = false; this.shotMesh.count = 0; s.add(this.shotMesh);
    // Daisy's routes, drawn in purple on the planning map
    this.arrows = new T.Group(); s.add(this.arrows);
  }
  drawArrows(counts, court, show) {
    for (const c of [...this.arrows.children]) { this.arrows.remove(c); c.geometry.dispose(); c.material.dispose(); }
    if (!show) return;
    const line = (pts, n, color) => {
      const b = new Builder(), w = 0.35 + min(1.1, n * 0.035);
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = hypot(bx - ax, bz - az), a = atan2(bx - ax, bz - az);
        b.add(G.box, 0xffffff, (ax + bx) / 2, 0.3, (az + bz) / 2, w, 0.06, l + w, 0, a);
        if (i === pts.length - 1) b.add(G.cone, 0xffffff, bx + sin(a) * 0.9, 0.3, bz + cos(a) * 0.9, w * 1.5, 2, 0.06, PI / 2, a, 0);
      }
      const m = new T.Mesh(b.build(), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.62, depthTest: false })); m.renderOrder = 3; this.arrows.add(m);
    };
    const purple = 0xc06bff;
    if (counts.main) line(PATHS.main(court), counts.main, purple);
    if (counts.alley) line(PATHS.alley(), counts.alley, purple);
  }
  // Daisy's answer: a scout runs the new route and leaves a dashed trail behind him.
  startScout(route, court) {
    this.stopScout();
    const pts = PATHS[route](court), b = new Builder(), dash = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = hypot(bx - ax, bz - az), a = atan2(bx - ax, bz - az);
      for (let d = 0.5; d < l; d += 1.7) { const x = ax + sin(a) * d, z = az + cos(a) * d; b.add(G.cone, 0xffffff, x, 0.35, z, 0.75, 1.15, 0.06, PI / 2, a, 0); dash.push([x, z, a]); }
    }
    const m = new T.Mesh(b.build(), new T.MeshBasicMaterial({ color: 0xff7ac8, depthTest: false, transparent: true })); m.renderOrder = 4; this.scene.add(m);
    this.scout = { m, dash, t: 0, d: 2.6, each: m.geometry.attributes.position.count / dash.length }; m.geometry.setDrawRange(0, 0);
  }
  stopScout() { const s = this.scout; if (!s) return; this.scene.remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); this.scout = null; }
  drawScout(dt) {
    const s = this.scout; if (!s) return;
    s.t = min(s.d, s.t + dt); const f = s.t / s.d * (s.dash.length - 1), i = Math.floor(f), p = s.dash[i], q = s.dash[min(i + 1, s.dash.length - 1)];
    s.m.geometry.setDrawRange(0, (i + 1) * s.each);
    const run = s.t < s.d; this.troupes.grunt.push({ x: lerp(p[0], q[0], f - i), z: lerp(p[1], q[1], f - i), yaw: run ? p[2] : 0, scale: 2, y: run ? Math.abs(sin(this.clock * 14)) * 0.2 : 0 }, poseOf(run ? 'run' : 'up', this.clock));
  }

  // ---------- camera ----------
  setMode(mode, time = 1.6) {
    if (mode === this.mode) return;
    this.fromPos.copy(this.pos); this.fromLook.copy(this.look); this.fromFov = this.camera.fov; this.mode = mode; this.blend = 0; this.blendTime = time;
  }
  aim(mode, pos, look, dt) {
    const f = this.focus;
    if (mode === 'plan' || mode === 'map') {
      const i = this.inset, w = max(120, this.size.w - i.l - i.r), h = max(120, this.size.h - i.t - i.b), ppm = min(w / 37, h / 43);
      const d = this.size.h / ppm / (2 * Math.tan(PLAN_FOV * PI / 360));
      const cx = 1 - ((i.l - i.r) / 2) / ppm, cz = 1.2 - ((i.t - i.b) / 2) / ppm;
      look.set(cx, 0, cz); pos.set(cx, d, cz + d * 0.01);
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
    const k = sim.court, turning = k.shout || k.snap > 0, near = beside(sim.bella.x, sim.bella.z), n = near ? sim.cats.filter(c => sim.hittable(c) && hypot(c.x, c.z) < 6.6).length : 0;
    // Also at sunrise, to watch them all run.
    if (near && (n >= CROWD || sim.moving()) || turning || sim.light) this.wideFor = 1.5; else if (n <= THIN) this.wideFor -= dt;
    // The Great Move is for everyone to see, so if Bella called it from somewhere else the view goes to the court.
    if (turning && !near) this.showFor = 0.9; else this.showFor -= dt;
    this.show += ((this.showFor > 0 ? 1 : 0) - this.show) * (1 - Math.exp(-dt * 5)); if (this.show < 0.001) this.show = 0;
    // As the court tips its riders, lean toward where they land, just until the nets have closed. On a tall phone
    // that can put Bella out of the picture for a moment, so keep it short; nothing can hurt her while it lasts.
    if (k.phase === 'turn' && k.shout && k.t > 1.05) { this.leanFor = 0.55; this.land = sim.landing(k.pos === 'main'); } else if (k.snap > 0) this.leanFor = 0.55; else this.leanFor -= dt;
    this.lean += ((this.leanFor > 0 ? 1 : 0) - this.lean) * (1 - Math.exp(-dt * 3.4)); if (this.lean < 0.001) this.lean = 0;
    this.wide += ((this.wideFor > 0 ? 1 : 0) - this.wide) * (1 - Math.exp(-dt * 2.4)); if (this.wide < 0.001) this.wide = 0;
  }
  fogTo(near, far, k) { const f = this.scene.fog; f.near = lerp(f.near, near, k); f.far = lerp(f.far, far, k); }
  moveCamera(dt, bella, sim) {
    if (sim) this.watchCourt(dt, sim); else this.wide = this.wideFor = this.lean = this.leanFor = this.show = this.showFor = 0;
    if (bella) {
      const k = 1 - Math.exp(-dt * 7); this.focus.x = lerp(this.focus.x, bella.vx, k); this.focus.z = lerp(this.focus.z, bella.vz, k);
      const goal = bella.vx > 6.5 && Math.abs(bella.vz) < 3 ? -0.5 : 0;     // the cellar street has its own angle
      this.yaw = lerp(this.yaw, goal, 1 - Math.exp(-dt * 2.2));
    }
    const p = this.tmp, l = this.tmp2 ||= new T.Vector3();
    this.aim(this.mode, p, l, dt);
    const top = this.mode === 'plan' || this.mode === 'map', want = top ? PLAN_FOV : LENS;
    const fov = this.blend < 1 ? lerp(this.fromFov, want, ease(min(1, this.blend + dt / this.blendTime))) : want;
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    if (this.blend < 1) { this.blend = min(1, this.blend + dt / this.blendTime); const e = ease(this.blend); this.pos.lerpVectors(this.fromPos, p, e); this.look.lerpVectors(this.fromLook, l, e); } else { this.pos.copy(p); this.look.copy(l); }
    this.camera.position.copy(this.pos);
    // At night the mist closes in just past what the player needs to see. Everywhere else it stays far off.
    if (top || this.fromFov < 39 && this.blend < 1 && this.mode !== 'night') this.fogTo(900, 990, 1);
    else if (this.mode === 'night') { const d = this.pos.distanceTo(this.look), n = nightShot(this.size.w, this.size.h, 0); this.fogTo(d + 3, max(n.fogFar, d + 26), this.blend < 1 ? 1 : min(1, dt * 5)); } else this.fogTo(60, 150, min(1, dt * 6));
    if (this.shake > 0) { this.shake = max(0, this.shake - dt); const a = this.shake * 0.22; this.camera.position.x += sin(this.clock * 71) * a; this.camera.position.y += sin(this.clock * 57) * a; }
    this.camera.lookAt(this.look); this.camera.updateMatrixWorld();
  }
  project(x, y, z) {
    const v = this.pv ||= new T.Vector3(); v.set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.size.w, y: (-v.y * 0.5 + 0.5) * this.size.h, nx: v.x, ny: v.y, front: v.z < 1 };
  }
  visible(x, z) { const p = this.project(x, 0.6, z); return p.front && Math.abs(p.nx) < 0.96 && Math.abs(p.ny) < 0.94; }
  stick(x, z) { const s = sin(this.yaw), c = cos(this.yaw); return { x: x * c + z * s, z: -x * s + z * c }; }

  // ---------- events ----------
  bitsAt(x, z, n, color, v = 4, y = 0.6) { for (let i = 0; i < n && this.particles.length < 160; i++) { const a = Math.random() * 6.28, s = v * (0.4 + Math.random() * 0.6); this.particles.push({ x, y, z, vx: sin(a) * s, vy: 2 + Math.random() * 4, vz: cos(a) * s, t: 0.5 + Math.random() * 0.4, c: color, k: 0.6 + Math.random() }); } }
  pulse(x, z, r, color, d = 0.45) { const p = this.pulses.find(q => q.t <= 0) || this.pulses[0]; p.t = p.d = d; p.r = r; p.m.material.color.set(color); p.m.position.set(x, 0.22, z); }
  react(e) {
    switch (e.type) {
      case 'hit': this.bitsAt(e.x, e.z, e.dmg >= 1 ? 6 : 2, 0xffe9a8, 4, 0.9); break;
      case 'swing': this.moves.swing(e); break;
      case 'strike': if (!e.third) break; this.moves.crown(e); this.pulse(e.x, e.z, 2.3, 0xffc53d, 0.4); this.bitsAt(e.x, e.z, e.n ? 12 : 5, 0xffd95a, 5, 1.1); if (e.n) this.shake = 0.15; break;
      case 'bark': this.moves.bark(e); break;
      case 'roll': case 'bounce': this.bitsAt(e.x, e.z, 5, 0xffc53d, 3, 0.3); break;
      case 'bowl': this.bitsAt(e.x, e.z, 7, 0xffc53d, 5, 0.6); break;
      case 'warn': { const w = this.warns.find(q => q.t <= 0) || this.warns[0]; w.t = w.d = e.t; w.r = e.r; w.id = e.id; w.ring.position.set(e.x, 0.2, e.z); w.disc.position.set(e.x, 0.19, e.z); break; }
      case 'smash': this.shake = 0.35; this.bitsAt(e.x, e.z, 16, 0xcdb0dc, 6, 0.2); this.pulse(e.x, e.z, 3, 0xff7aa0); break;
      case 'wallbreak': this.shake = 0.3; this.bitsAt(e.x, e.z, 30, 0xffb03a, 6, 0.8); break;
      case 'net': { const d = this.domes.find(q => q.t <= 0) || this.domes[0]; d.t = 2.7; d.m.position.set(e.x, 0, e.z); this.bitsAt(e.x, e.z, 18, 0xffe27a, 5); this.pulse(e.x, e.z, 3.4, 0xffe17a); break; }
      case 'fall': this.pulse(e.x, e.z, 2, 0xffb03a); break;
      case 'pop': case 'puff': case 'fluff': this.bitsAt(e.x, e.z, 8, 0xf6e8ff, 3); break;
      case 'scram': this.bitsAt(e.x, e.z, 10, 0xfff27a, 5, 1.2); break;
      case 'helmet': this.popHelmet(e); this.bitsAt(e.x, e.z, 6, 0xffd95a, 5, 1.4); break;
      case 'dazed': this.pulse(e.x, e.z, 1.5, 0xffe27a, 0.4); this.bitsAt(e.x, e.z, 7, 0xffe27a, 3.5, 1.3); break;
      case 'getup': this.pulse(e.x, e.z, 1.2, 0xc79bff, 0.35); this.bitsAt(e.x, e.z, 4, 0xe9d8ff, 2, 0.3); break;
      case 'sunrise': this.pulse(0, 0, 26, 0xffe9a0, 1.6); this.shake = 0.12; break;
      case 'laugh': this.pulse(e.x, e.z, 4, 0xffd95a, 0.6); this.bitsAt(e.x, e.z, 14, 0xffd95a, 5); break;
      case 'rearm': this.pulse(e.x, e.z, 2.4, 0xffe17a, 0.6); break;
      case 'saved': this.pulse(e.x, e.z, 1.3, 0xffd95a); break;
      case 'turn': case 'rewind': this.shake = 0.9; break;
      case 'now': this.shake = 0.9; for (let i = 0; i < 20; i++) { const a = i * PI / 10; this.bitsAt(cos(a) * 6.4, sin(a) * 6.4, 1, 0xd9c2e6, 2, 0.2); } break;
      case 'land': this.pulse(e.x, e.z, 1, 0xffffff, 0.25); break;
    }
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
      if (!far && !h.still) {
        const floor = 0.17 * h.k; h.vy -= 18 * dt; h.y += h.vy * dt;
        const nx = h.x + h.vx * dt, nz = h.z + h.vz * dt; if (sim.walkable(nx, nz, 0.35, false)) { h.x = nx; h.z = nz; } else { h.vx *= -0.6; h.vz *= -0.6; }
        h.rx += h.sx * dt; h.rz += h.sz * dt;
        if (h.y < floor) {
          h.y = floor; h.vx *= 0.6; h.vz *= 0.6; h.sx *= 0.5; h.sz *= 0.5;
          if (h.vy < -2.2) h.vy *= -0.45; else { h.still = true; h.rx = 0.35; h.rz = h.rest; }
        }
      }
      if (hypot(h.x - this.look.x, h.z - this.look.z) < OUTLINE_R === !far) this.troupes[h.cat].helmet(h.x, h.y, h.z, h.rx, h.ry, h.rz, h.k);
    }
  }

  // ---------- frame ----------
  // camDt is real time: camera moves keep their length even when frames are slow.
  frame(dt, sim, alpha, plan, camDt = dt) {
    this.clock += dt;
    const t = this.clock, W = this.world, R = this.troupes;
    // The sky keeps time: deep night, midnight, then first light before the sun.
    const mood = sim && this.mood === 'night' ? sim.light ? 'dawn' : sim.dawnAt - sim.time < LAST_LIGHT ? 'first' : sim.time > sim.dawnAt * 0.4 ? 'midnight' : 'night' : this.mood;
    W.setMood(mood, min(1, dt * (mood === 'midnight' ? 0.25 : mood === 'first' ? 0.3 : 1.6)));
    W.setMoon(sim && isFinite(sim.dawnAt) ? min(1, sim.time / sim.dawnAt) : 0.12);
    for (const n of NAMES) R[n].begin();
    const at = e => { const o = this.o ||= {}; o.x = lerp(e.px ?? e.x, e.x, alpha); o.z = lerp(e.pz ?? e.z, e.z, alpha); return o; };
    if (sim) this.drawSim(dt, sim, at, t); else this.drawPlan(plan, t);
    this.drawScout(camDt);
    const map = this.mode === 'plan' || this.mode === 'map', turning = !!sim && sim.court.phase !== 'idle';
    W.runSeams(camDt, sim ? sim.court.pos : plan ? plan.court : 'main', this.mode === 'title' || this.mode === 'window' ? 0.35 : turning ? 0.5 : 1, turning ? 1 : 0, map ? 1 : 0);
    for (const n of NAMES) R[n].end();
    this.moveCamera(camDt, sim ? sim.bella : null, sim);
    W.fadeFor(this.camera, sim ? sim.bella.vx : 0, sim ? sim.bella.vz : 0, dt, !!sim && this.mode === 'night');
    this.drawBits(dt);
    this.renderer.render(this.scene, this.camera);
  }
  drawSim(dt, sim, at, t) {
    this.moves.warm(this.renderer, this.camera, this.scene);
    const W = this.world, R = this.troupes, b = sim.bella, turnY = (e, k = 14) => { e.vy_ = e.vy_ === undefined ? e.face : e.vy_ + atan2(sin(e.face - e.vy_), cos(e.face - e.vy_)) * min(1, dt * k); return e.vy_; };
    W.court.rotation.y = -sim.court.angle;
    if (sim.court.phase === 'rumble') W.court.position.y = sin(t * 60) * 0.03; else W.court.position.y = 0;
    let p = at(b); b.vx = p.x; b.vz = p.z;
    const r = { x: p.x, z: p.z, yaw: turnY(b, 20), scale: SIZE.bella };
    this.halo.visible = true; this.halo.position.set(p.x, 0.17, p.z); this.halo.scale.setScalar(1.02);
    // Rolling, she hops onto a wheel of cheese. It goes to crumbs when the roll ends, and she drops back down.
    const rolling = b.roll > 0 && b.curl <= 0; this.up = (this.up || 0) + ((rolling ? 1 : 0) - (this.up || 0)) * (1 - Math.exp(-dt * 26)); if (this.up < 0.01) this.up = 0;
    this.moves.follow(p.x, p.z, r.yaw, rolling ? this.up : 0, dt); r.y = this.up * (RIDE_R * 2 - 0.05);
    if (this.rode && !rolling) this.bitsAt(p.x, p.z, 16, 0xffc53d, 4, 0.7); this.rode = rolling;
    if (rolling && Math.random() < dt * 40) this.bitsAt(p.x - sin(r.yaw) * 0.8, p.z - cos(r.yaw) * 0.8, 1, 0xffd95a, 2, 0.2);
    if (b.curl > 0) { r.sq = 0.6 + sin(t * 3) * 0.03; R.bella.push(r, poseOf('dizzy', t * 0.4)); } else if (rolling) { r.y += Math.abs(sin(t * 24)) * 0.06; r.roll = sin(t * 15) * 0.1; r.pitch = 0.12; R.bella.push(r, poseOf('ride', t)); } else if (b.strike > 0) this.strikePose(b, r, t); else if (b.barkCool > 1.1) { r.sq = 1.08; R.bella.push(r, poseOf('bark', t)); } else { r.y += b.moving ? Math.abs(sin(t * 14)) * 0.09 : 0; R.bella.push(r, poseOf(b.moving ? 'run' : 'idle', t), b.hurt > 0 && sin(t * 40) > 0 ? 0xff9aa8 : 0xffffff); }
    const i = sim.indy; p = at(i);
    R.indy.push({ x: p.x, z: p.z, yaw: turnY(i), scale: SIZE.indy, y: i.moving ? Math.abs(sin(t * 15)) * 0.08 : 0 }, i.slash > 0 ? poseOf('slash', t, 1 - i.slash / 0.3) : sim.court.phase === 'rumble' && sim.court.shout ? poseOf('up', t) : poseOf(i.moving ? 'run' : 'idle', t + 1));
    for (const m of sim.poms) { p = at(m); const k = m.dizzy > 0 ? 'dizzy' : m.tug ? 'reach' : m.moving ? 'run' : 'idle'; R.pom.push({ x: p.x, z: p.z, yaw: turnY(m), scale: SIZE.pom, sq: m.dizzy > 0 ? 0.7 : 1, y: m.moving ? Math.abs(sin(t * 15 + m.i)) * 0.08 : 0 }, poseOf(k, t + m.i * 0.7)); }

    const M = this.mat ||= new T.Matrix4(), q = this.q ||= new T.Quaternion(), e = this.e ||= new T.Euler(), v = this.v ||= new T.Vector3(), one = this.one ||= new T.Vector3(1, 1, 1);
    let nw = 0; const slot = this.slot ||= new T.Vector3();
    const wheel = (x, y, z, rx = 0, ry = 0, rz = 0, k = 1) => { if (nw < 90) W.wheels.setMatrixAt(nw++, M.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one.setScalar(k))); };
    for (let k = 0; k < min(60, sim.wheels); k++) { W.storeSlot(k, slot); wheel(slot.x, slot.y, slot.z); }
    for (const w of sim.dropped) wheel(w.x, 0.5 + Math.abs(sin(t * 4)) * 0.2, w.z, PI / 2, t * 2);
    // Near cats first, with outlines. Then the far ones without.
    const near = c => hypot(c.x - this.look.x, c.z - this.look.z) < OUTLINE_R, cats = [...sim.cats.filter(near), null, ...sim.cats.filter(c => !near(c))]; let stars = 0;
    this.drawHelmets(dt, sim, false);
    for (const c of cats) {
      if (!c) { for (const n of ['grunt', 'zoomie', 'chonk']) R[n].split(); continue; }
      p = at(c); const sc = SIZE[c.type];
      const o = { x: p.x, z: p.z, yaw: turnY(c, 12), scale: sc, y: 0, bare: c.bare }; let k = 'run', tt = t * (c.type === 'chonk' ? 0.45 : 0.85) + c.id, tint = c.bonk > 0 ? 0xffc0d0 : 0xffffff;
      if (c.air > 0) { const f = 1 - c.air / c.airT; o.y = sin(f * PI) * 2; o.pitch = f * 6.28; k = 'flail'; } else if (c.state === 'netted') { k = 'flail'; o.sq = 0.75; o.scale *= c.t > 2.3 ? max(0.01, (2.6 - c.t) / 0.3) : 1; } else if (c.state === 'hole') { if (c.t > 0.25) continue; o.y = -c.t * 5; k = 'flail'; } else if (c.daze > 0) {        // sat down, seeing stars; he shakes his head just before he gets up
        const last = c.daze < 1.1; o.sq = 0.78; k = 'dizzy'; tt = t * (last ? 2.6 : 1) + c.id; if (last) o.yaw += sin(t * 34) * 0.22;
        for (let i = 0, m = Math.ceil(c.daze / DAZE_TIME * 3); i < m && stars < 90; i++) { const a = t * 3.4 + i * 6.283 / m + c.id; this.stars.setMatrixAt(stars++, M.compose(v.set(p.x + sin(a) * 0.5 * sc, (1.12 + sin(a * 2) * 0.05) * sc, p.z + cos(a) * 0.5 * sc), this.camera.quaternion, one.setScalar(1.15 * sc))); }
      } else if (c.sit > 0) { o.sq = 0.75; k = c.stun > 0 ? 'dizzy' : 'idle'; } else if (c.state === 'vault') { k = 'wiggle'; o.sq = 0.9; o.yaw += sin(t * 18) * 0.16; } else if (c.stun > 0) k = 'dizzy'; else if (c.attack > 0) k = 'up'; else if (c.state === 'scram') { k = 'flail'; o.y = Math.abs(sin(t * 16 + c.id)) * 0.3; } else if (c.state === 'chew' || c.state === 'haul') k = 'reach'; else if (c.state === 'grab' && c.hold > 0) k = 'reach'; else if (c.state === 'sniff') k = 'idle';
      if (k === 'run') o.y = Math.abs(sin(tt * 14)) * 0.07;
      const ps = poseOf(k, tt); if (c.carry) { ps.armL = [-2.8, 0, 0.2]; ps.armR = [-2.8, 0, -0.2]; wheel(p.x, 1.55 * sc + o.y, p.z); }
      R[c.type].push(o, ps, tint);
    }
    this.drawHelmets(0, sim, true); one.setScalar(1);
    this.drawEyes(sim, t);
    this.stars.count = stars; this.stars.visible = stars > 0; this.stars.instanceMatrix.needsUpdate = true;
    W.wheels.count = nw; W.wheels.instanceMatrix.needsUpdate = true;
    this.mark.visible = !!(sim.barkTarget && sim.hittable(sim.barkTarget) && sim.items.some(z => z.type === 'gouda'));
    if (this.mark.visible) { this.mark.position.set(sim.barkTarget.x, 0.2, sim.barkTarget.z); this.mark.scale.setScalar(0.8 + sim.barkTarget.r + sin(t * 8) * 0.08); }

    p = at(sim.great); const g = W.great; g.position.x = p.x; g.position.z = p.z; g.position.y = sim.great.s > 0 ? 1.3 : 1.5;
    const d = hypot(p.x - (this.gx ?? p.x), p.z - (this.gz ?? p.z)); if (d > 0.0005) { g.rotation.y = atan2(p.x - this.gx, p.z - this.gz); g.children.forEach(c => { c.rotation.x += d / 1.25; }); } else if (!sim.great.s) g.rotation.y = 0.6; this.gx = p.x; this.gz = p.z;

    let ns = 0; for (const s of [...sim.shots, ...sim.blocks]) { if (ns >= 24) break; p = at(s); this.shotMesh.setMatrixAt(ns++, M.compose(v.set(p.x, 0.55 + Math.abs(sin(s.t * 9)) * 0.35, p.z), q.setFromEuler(e.set(t * 14, atan2(s.vx, s.vz), PI / 2, 'YXZ')), this.big ||= new T.Vector3(1.35, 1.35, 1.35))); }
    this.shotMesh.count = ns; this.shotMesh.instanceMatrix.needsUpdate = true;

    for (const it of sim.items) {
      const m = W.setItem(it.spot, SPOT[it.spot], { type: it.type, age: it.age, spent: it.spent || (it.type === 'net' && it.cool > 0) }); if (!m) continue;
      if (m.turret) { m.turret.rotation.y = it.aim; m.turret.scale.setScalar(1 + max(0, it.cool - 2.4) * 0.15); }
      if (it.type === 'wall' && !it.spent) m.body.scale.y = 0.45 + 0.55 * max(0, it.hp / it.maxHp);
      if (m.ring && !it.spent && !(it.type === 'net' && it.cool > 0)) { m.ring.material.opacity = (it.type === 'wall' ? 0.22 : 0.6) + sin(t * 4) * 0.12; m.ring.material.color.set(it.fuse > 0 ? 0xffffff : 0xffd84a); }
    }
  }
  // Two swipes turn her from side to side. For the headbutt she rears back, then throws herself forward behind the crown.
  strikePose(b, r, t) {
    const x = 1 - b.strike / b.strikeT;
    if (b.combo < 3) { r.yaw += (b.combo === 1 ? 1 : -1) * (sin(min(1, x / 0.6) * PI / 2) * 1.1 - 0.6) * (1 - x * x); r.pitch = 0.16 * sin(x * PI); this.troupes.bella.push(r, poseOf(b.combo === 1 ? 'swipeR' : 'swipeL', t, x)); return; }
    r.y += sin(x * PI) * 0.4; r.pitch = x < 0.38 ? -0.42 * sin(x / 0.38 * PI / 2) : x < 0.54 ? lerp(-0.42, 0.85, (x - 0.38) / 0.16) : 0.85 * (1 - ease((x - 0.54) / 0.46));
    this.troupes.bella.push(r, poseOf('butt', t, x));
  }
  drawEyes(sim, t) {
    let soon = sim.queue.length; for (const w of sim.waves) if (w.left > 0 && w.next - sim.time < 5) soon += w.left; for (const a of sim.away) if (a.t - sim.time < 4) soon++;
    const n = sim.light ? 0 : min(24, soon), M = this.mat, v = this.v; this.eyes.count = n; this.eyes.visible = n > 0; if (!n) return;
    for (let i = 0; i < n; i++) { const blink = sin(t * 1.3 + i * 2.7) > 0.96 ? 0.1 : 1; this.eyes.setMatrixAt(i, M.compose(v.set((i % 5 - 2) * 1.05 + sin(i * 5.1) * 0.3, 0.85 + sin(t * 2 + i) * 0.05, -21 - Math.floor(i / 5) * 1.5 - (i % 2) * 0.5), this.camera.quaternion, (this.es ||= new T.Vector3()).set(1, blink, 1))); }
    this.eyes.instanceMatrix.needsUpdate = true;
  }
  drawPlan(plan, t) {
    const W = this.world, R = this.troupes;
    this.halo.visible = this.mark.visible = this.stars.visible = this.eyes.visible = this.rode = false; this.up = 0; this.shotMesh.count = 0; this.helmets.length = 0; this.moves.hide();
    if (!plan) return;
    const goal = plan.court === 'main' ? 0 : -PI / 2; W.court.rotation.y += (goal - W.court.rotation.y) * 0.12; W.court.position.y = 0;
    const slot = this.slot ||= new T.Vector3(), M = this.mat ||= new T.Matrix4(); let n = 0;
    for (; n < min(60, plan.wheels); n++) { W.storeSlot(n, slot); W.wheels.setMatrixAt(n, M.makeTranslation(slot.x, slot.y, slot.z)); }
    W.wheels.count = n; W.wheels.instanceMatrix.needsUpdate = true;
    W.great.position.set(HOME[0], 1.5, HOME[1]); W.great.rotation.y = 0.6; this.gx = undefined; this.gz = undefined;
    for (const s of SPOTS) { const it = plan.items[s.id], ch = !it && plan.showChalk && plan.showChalk[s.id]; W.setItem(s.id, s, it ? { type: it.type, age: it.age } : ch ? { type: ch, age: 0, chalk: true } : null); }
    const p = plan.postAt; const big = this.mode === 'plan' ? 1.5 : 1;
    R.bella.push({ x: 0, z: 9.5 + (this.mode === 'plan' ? 2.6 : 0), yaw: this.mode === 'title' ? 0 : PI * 0, scale: SIZE.bella * (this.mode === 'plan' ? 1.25 : 0.8) }, poseOf('idle', t));
    R.indy.push({ x: 1.8, z: 10.6 + (this.mode === 'plan' ? 1.6 : 0), yaw: -0.3, scale: SIZE.indy * big }, poseOf('idle', t + 1));
    for (let i = 0; i < 4; i++) R.pom.push({ x: p.x + (i % 2 ? 1 : -1) * 0.9, z: p.z + (i > 1 ? 0.8 : -0.8) + (p.id === 'bella' ? 3.4 : 0), yaw: p.id === 'bella' ? 0 : PI * (this.mode === 'plan' ? 0 : 1), scale: SIZE.pom * big }, poseOf('idle', t + i));
  }
  drawBits(dt) {
    const M = this.mat ||= new T.Matrix4(), v = this.v ||= new T.Vector3(), q = this.q ||= new T.Quaternion(), e = this.e ||= new T.Euler(), s = this.bs ||= new T.Vector3(), c = this.bc ||= new T.Color();
    let n = 0; this.particles = this.particles.filter(p => (p.t -= dt) > 0);
    for (const p of this.particles) { p.vy -= 14 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y = max(0.1, p.y + p.vy * dt); this.bits.setMatrixAt(n, M.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(p.t * 9, p.t * 7, 0)), s.setScalar(p.k * min(1, p.t * 4)))); this.bits.setColorAt(n++, c.set(p.c)); }
    this.bits.count = n; this.bits.visible = n > 0; this.bits.instanceMatrix.needsUpdate = true; this.bits.instanceColor.needsUpdate = true;
    for (const w of this.warns) { w.t -= dt; const on = w.t > 0; w.ring.visible = w.disc.visible = on; if (on) { w.ring.scale.setScalar(w.r); w.disc.scale.setScalar(w.r * (1 - w.t / w.d)); } }
    for (const p of this.pulses) { p.t -= dt; p.m.visible = p.t > 0; if (p.t > 0) { const f = 1 - p.t / p.d; p.m.scale.setScalar(p.r * (0.3 + f * 0.7)); p.m.material.opacity = 0.85 * (1 - f); } }
    for (const d of this.domes) { d.t -= dt; d.m.visible = d.t > 0; if (d.t > 0) d.m.scale.setScalar(1.9 * min(1, (2.7 - d.t) * 7) * min(1, d.t * 4)); }
    this.moves.frame(dt, this.camera);
  }
  // Rough GPU texture memory in MB, counted the way the build plan asks.
  memory() {
    let m = 0; for (const t of this.world.textures) m += t.image.width * t.image.height * 4 * 1.33;
    m += 1024 * 1024 * 4; const d = this.renderer.getDrawingBufferSize(new T.Vector2()); m += d.x * d.y * 4 * 2 * 4;   // shadow map, 4x MSAA color + depth
    return m / 1048576;
  }
}
