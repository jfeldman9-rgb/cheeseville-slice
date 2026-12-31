// The Gate district and its traps, put together. All geometry is built in code; paint.js colours it.
//   ground.js cobbles, road, kerb    town.js  houses, walls, everything that stands still    court.js  the turning court
//   props.js  lanterns, cheese       items.js traps and cannons                              backdrop.js  sky and mountains
// This file has the moon, the hours, and the calls view.js makes.
import * as T from 'three';
import { town, setHour, skyColor, hour, LIGHT, SEAM } from './paint.js';
import { Stage, STILL_SHADE, MOVING_SHADE } from './batch.js';
import { nightMix } from './sky.js';
import { textureBytes } from './ktx.js';
import { Ground } from './ground.js';
import { Town } from './town.js';
import { Court } from './court.js';
import { Lanterns, Wheels, GreatWheel, storeSlot } from './props.js';
import { Items } from './items.js';
import { Backdrop } from './backdrop.js';

const { PI, sin, min, max } = Math, WHITE = new T.Color(0xffffff);
export { nightMix };

export class World {
  constructor(scene) {
    const stage = this.stage = Stage.of(scene); this.scene = scene; this.solid = town(); this.lights();
    this.backdrop = new Backdrop(scene); this.land = new Ground(scene); this.town = new Town(scene, this.solid); this.lanterns = new Lanterns(scene);
    this.turntable = new Court(scene, stage); this.wheels = new Wheels(stage); this.greatWheel = new GreatWheel(scene, stage); this.traps = new Items(scene, stage);
    // What others reach for, under the names it has always had.
    const { flames, glass, halos } = this.lanterns, { skyMat, far, stars, moonDisc } = this.backdrop; Object.assign(this, { flames, glass, halos, skyMat, far, stars, moonDisc, court: this.turntable.group, wheelGeo: this.wheels.geo, great: this.greatWheel.group, items: this.traps.at });
    this.textures = this.town.textures; this.fade = [...this.town.fade, this.greatWheel.fade];
    this.setNight({ dusk: 1 }, 1, 0);
  }
  // View counts RGBA banners directly. Sprites starts the shared downloads
  // once a renderer is available and accounts for their actual mip sizes.
  dress(renderer, bakes) {
    renderer?.domElement?.addEventListener('webglcontextlost', () => this.stage.release());
    return Promise.all([this.land.start(renderer, bakes), this.backdrop.dress(renderer)]);
  }
  assetBytes() { return [...this.land.textures, ...this.land.surfaces, ...this.backdrop.textures].reduce((n, t) => n + textureBytes(t), 0); }
  lights() {
    const s = this.scene;
    // One real light. Its brightness is fixed because paint.js only asks it "is this spot in the moon's shadow?"
    this.moon = new T.DirectionalLight(0xffffff, PI); this.moon.position.set(16, 34, 6);
    this.moon.castShadow = true; this.moon.shadow.mapSize.set(1024, 1024); this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.05;
    const c = this.moon.shadow.camera; Object.assign(c, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 }); c.layers.enable(STILL_SHADE); c.layers.enable(MOVING_SHADE);
    s.add(this.moon); s.fog = new T.Fog(0x2a1a55, 60, 150); s.background = new T.Color();
  }
  // Move toward an hour. to: weights from sky.js. leak: how far the morning has come.
  setNight(to, k, leak = 0) {
    this.leak = leak; setHour(to, k, leak <= 0 ? -99 : leak <= 1 ? -36 + 62 * leak ** 1.1 : 26 + (leak - 1) * 50, 0.42 * min(1, leak) ** 1.4);
    const sky = skyColor(this.scene.background, leak), day = max(min(1, leak * 0.8), hour.dawn); this.scene.fog.color.copy(sky); this.backdrop.set(sky, leak, day);
    LIGHT.uWindow.value.copy(LIGHT.uLamp.value).lerp(WHITE, 0.35).multiplyScalar(1 - 0.35 * day);
  }
  // The moon crosses the sky over the night, so the shadows turn like a sundial. f runs from 0 at nightfall to 1 at dawn.
  setMoon(f) { this.moon.position.set(20 - 38 * f, 34, 7 + 3 * sin(f * PI)); }
  // Gold seam light. way: 'main' or 'cellar'. blaze: 0 to 1 while the town turns.
  runSeams(dt, way, glowTo, blaze, map) {
    const k = min(1, dt * 4); SEAM.sFlow.value = (SEAM.sFlow.value + dt * (blaze ? 7 : 4)) % 420;
    SEAM.sWay.value += ((way === 'cellar' ? 1 : 0) - SEAM.sWay.value) * k; SEAM.sGlow.value += (glowTo - SEAM.sGlow.value) * k; SEAM.sBlaze.value += (blaze - SEAM.sBlaze.value) * min(1, dt * 6); SEAM.sMap.value = map;
  }
  burn(dt, t, beat, lamps, moving) { this.lanterns.burn(dt, t, beat, lamps, moving, this.leak); }
  get courtAngle() { return this.turntable.angle; }
  turnCourt(angle) { this.turntable.turn(angle); }
  storeSlot(i, out) { return storeSlot(i, out); }
  setItem(spot, def, state) { return this.traps.set(spot, def, state); }
  // Whatever stands between the camera and Bella thins out until she shows through.
  fadeFor(cam, x, z, dt, on) {
    const from = cam.position, ray = this.ray ||= new T.Ray(), hit = this.hit ||= new T.Vector3(); ray.origin.copy(from); ray.direction.set(x, 0.9, z).sub(from); const len = ray.direction.length(); ray.direction.normalize();
    for (const f of this.fade) {
      if (f.at) f.box.setFromCenterAndSize(f.at, f.size);
      const block = on && ray.intersectBox(f.box, hit) && hit.distanceTo(from) < len;
      const goal = block ? f.least || 0.16 : 1;
      if (f.o === goal) continue;
      f.o += (goal - f.o) * min(1, dt * 9); if (Math.abs(f.o - goal) < 0.02) f.o = goal;
      // While it is see-through it is drawn on its own, and left out of the draw it shares with others. Its own material is used for nothing else, so it
      // stays see-through from the first time on, and three.js never has to look for another shader.
      for (const m of f.mats) { if (!m.transparent) { m.transparent = true; m.depthWrite = false; m.needsUpdate = true; } m.opacity = f.o; }
      if (f.ghost.visible !== f.o < 1) { f.ghost.visible = f.o < 1; if (f.piece !== undefined) this.town.still.show(f.piece, f.o === 1); }
      if (f.edges) f.edges.visible = f.o < 0.7;
    }
  }
}
