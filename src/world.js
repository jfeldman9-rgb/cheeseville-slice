// The Gate district and its traps. All geometry is built in code; paint.js colours it.
import * as T from 'three';
import { Builder, G, glow, outline, plainShadow } from './geom.js';
import { town, street, setHour, skyColor, refreshGlow, hour, LIGHT, SEAM } from './paint.js';
import { createCharacter } from './characters.js';
import { nightMix, KEY } from './sky.js';
import { STORES, HOME, ARC_HALF, ARC_R, HOUSES, LAMPS, LAMP_Y } from './config.js';

const { PI, sin, cos, min, max } = Math, GOLD = 0xf8a220, BRASS = 0xd08a24;
// Every colour here is what the thing looks like in Deep Night. paint.js turns it to the other hours.
const STONE = 0x8d69ad, STONE2 = 0xa07cbd, DARK = 0x3f2b5c, TIMBER = 0x43254a, PLASTER = [0xad78b1, 0xa56fae, 0xb884ac], ROOF = 0xf8a220, ROOF2 = 0xd9780f, GAP = 0x24162f;

function cobbles() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); g.fillStyle = '#35244c'; g.fillRect(0, 0, 512, 512);
  let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let row = 0; row < 10; row++) for (let i = -1; i < 8; i++) {
    const w = 73.14, x = i * w + (row % 2) * w / 2, y = row * 51.2, k = (i + 7) % 7, l = 47 + ((row * 7 + k * 5) % 6) * 2.1, h = 264 + ((row * 3 + k * 4) % 7) * 3;
    g.fillStyle = `hsl(${h},33%,${l - 9}%)`; g.beginPath(); g.roundRect(x + 3, y + 4, w - 6, 45, 15); g.fill();      // the shaded lower edge
    g.fillStyle = `hsl(${h},33%,${l}%)`; g.beginPath(); g.roundRect(x + 3, y + 3, w - 7, 41, 14); g.fill();
    g.fillStyle = 'rgba(255,232,255,.15)'; g.beginPath(); g.roundRect(x + 9, y + 7, w - 26, 8, 4); g.fill();
  }
  for (let i = 0; i < 110; i++) { g.fillStyle = i % 3 ? 'rgba(40,20,70,.16)' : 'rgba(255,235,255,.1)'; g.beginPath(); g.arc(r() * 512, r() * 512, 1.5 + r() * 3.5, 0, 7); g.fill(); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function banner(face) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  const cat = face === 'cat';
  g.fillStyle = cat ? '#5b1f99' : '#127f8d'; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.lineTo(128, 210); g.lineTo(64, 254); g.lineTo(0, 210); g.fill();
  g.strokeStyle = '#ffc53d'; g.lineWidth = 9; g.stroke();
  g.fillStyle = cat ? '#c79bff' : '#ffc53d'; g.beginPath();
  if (cat) { g.moveTo(26, 70); g.lineTo(48, 92); g.lineTo(80, 92); g.lineTo(102, 70); g.lineTo(102, 130); g.quadraticCurveTo(64, 168, 26, 130); g.fill(); g.fillStyle = '#2c0b52'; g.fillRect(42, 110, 12, 8); g.fillRect(74, 110, 12, 8); }
  else { g.moveTo(22, 128); g.lineTo(104, 84); g.lineTo(108, 128); g.lineTo(108, 156); g.lineTo(22, 156); g.fill(); g.fillStyle = '#d97f1c'; for (const [x, y, r] of [[50, 140, 8], [84, 116, 9], [88, 146, 6]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export function cheeseWheel(b, x, y, z, r, h, rot = 0, color = GOLD) {
  b.add(G.cyl, color, x, y, z, r, h, r, rot);
  b.add(G.cyl, 0xe0801a, x, y, z, r * 1.03, h * 0.5, r * 1.03, rot);
}
// A flat brass cog.
function cog(b, r, teeth, y, h, color = BRASS) {
  b.add(G.disc, color, 0, y, 0, r, h, r);
  for (let i = 0; i < teeth; i++) { const a = i * 2 * PI / teeth; b.add(G.box, color, sin(a) * r, y, cos(a) * r, r * PI / teeth * 0.95, h, 0.3, 0, a); }
}

export class World {
  constructor(scene) {
    this.scene = scene; this.fade = []; this.items = {}; this.textures = [];
    this.solid = town();
    this.lights(); this.sky(); this.ground(); this.town(); this.lanterns(); this.buildCourt(); this.stores();
    this.setNight({ dusk: 1 }, 1, 0);
  }
  mesh(b, mat = this.solid, shadow = true, parent = this.scene) {
    const m = new T.Mesh(b.build(), mat); m.castShadow = shadow && mat === this.solid; m.receiveShadow = mat === this.solid; parent.add(m); return m;
  }
  lights() {
    const s = this.scene;
    // One real light. Its brightness is fixed because paint.js only asks it "is this spot in the moon's shadow?"
    this.moon = new T.DirectionalLight(0xffffff, PI); this.moon.position.set(16, 34, 6);
    this.moon.castShadow = true; this.moon.shadow.mapSize.set(1024, 1024); this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.05;
    Object.assign(this.moon.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 });
    s.add(this.moon); s.fog = new T.Fog(0x2a1a55, 60, 150); s.background = new T.Color();
  }
  // Behind the mountains: the sky, and the glow that climbs it before sunrise.
  sky() {
    this.skyMat = new T.ShaderMaterial({ depthWrite: false, fog: false, uniforms: { uSky: { value: new T.Color() }, uRise: { value: new T.Color(KEY.dawn.lamp) }, uLeak: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP; uniform vec3 uSky, uRise; uniform float uLeak;
        void main() { float up = clamp((vP.y - 4.) / 74., 0., 1.), east = 1. - abs(vP.x - 46.) / 190.;
          vec3 c = mix(uSky * 1.55 + vec3(.012, .012, .03), uSky, smoothstep(0., .55, up));
          c = mix(c, mix(vec3(.98, .42, .3), uRise, smoothstep(.45, 0., up)), clamp(uLeak, 0., 1.) * pow(1. - up, 2.4) * clamp(east + .25, 0., 1.));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }` });
    const m = new T.Mesh(new T.PlaneGeometry(620, 170), this.skyMat); m.position.set(0, 60, -138); m.renderOrder = -2; this.scene.add(m);
  }
  // Move toward an hour. to: weights from sky.js. leak: how far the morning has come.
  setNight(to, k, leak = 0) {
    this.leak = leak; setHour(to, k, leak <= 0 ? -99 : leak <= 1 ? -36 + 62 * leak ** 1.1 : 26 + (leak - 1) * 50, 0.42 * min(1, leak) ** 1.4);
    skyColor(this.scene.background, leak); this.scene.fog.color.copy(this.scene.background); this.skyMat.uniforms.uSky.value.copy(this.scene.background);
    this.skyMat.uniforms.uLeak.value = max(min(1, leak * 1.1), hour.dawn, hour.dusk * 0.3);
    const day = max(min(1, leak * 0.8), hour.dawn); this.far.material.color.copy(this.scene.background).lerp(WHITE, 0.16 + 0.34 * hour.dusk + 0.3 * day); this.stars.material.opacity = 1 - day; LIGHT.uWindow.value.copy(LIGHT.uLamp.value).lerp(WHITE, 0.35).multiplyScalar(1 - 0.35 * day);
  }
  // The moon crosses the sky over the night, so the shadows turn like a sundial. f runs from 0 at nightfall to 1 at dawn.
  setMoon(f) { this.moon.position.set(20 - 38 * f, 34, 7 + 3 * sin(f * PI)); }
  // Gold seam light. way: 'main' or 'cellar'. blaze: 0 to 1 while the town turns.
  runSeams(dt, way, glowTo, blaze, map) {
    const k = min(1, dt * 4); SEAM.sFlow.value = (SEAM.sFlow.value + dt * (blaze ? 7 : 4)) % 420;
    SEAM.sWay.value += ((way === 'cellar' ? 1 : 0) - SEAM.sWay.value) * k; SEAM.sGlow.value += (glowTo - SEAM.sGlow.value) * k; SEAM.sBlaze.value += (blaze - SEAM.sBlaze.value) * min(1, dt * 6); SEAM.sMap.value = map;
  }
  ground() {
    const tex = cobbles(); tex.repeat.set(9, 11); this.textures.push(tex);
    const plane = (w, d, x, y, z, mat) => { const m = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-PI / 2), mat); m.position.set(x, y, z); m.receiveShadow = true; this.scene.add(m); return m; };
    plane(36, 41, 0, 0, 1.6, street({ map: tex }));
    plane(700, 420, 0, -0.06, -60, town({ vertexColors: false, color: 0x2f4d66 }));
    const b = new Builder();
    b.add(G.box, 0x7f5a9e, 0, -0.02, -34, 5.4, 0.08, 34);
    b.add(G.box, 0x6b4036, 11.6, 0.02, 0, 12.4, 0.05, 5.8);          // the cellar's plank floor
    for (let i = 0; i < 10; i++) b.add(G.box, GAP, 5.9 + i * 1.25, 0.05, 0, 0.06, 0.02, 5.8);
    this.mesh(b, street({ vertexColors: true }), false).receiveShadow = true;
  }
  house(x0, x1, z0, z1, h, i) {
    const b = new Builder(), w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    b.add(G.box, STONE, x, 0.45, z, w, 0.9, d);
    b.add(G.box, PLASTER[i % 3], x, h / 2 + 0.4, z, w - 0.15, h - 0.8, d - 0.15);
    for (const y of [0.95, h]) b.add(G.box, TIMBER, x, y, z, w + 0.06, 0.18, d + 0.06);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(G.box, TIMBER, x + sx * (w / 2 - 0.06), h / 2 + 0.4, z + sz * (d / 2 - 0.06), 0.22, h - 0.6, 0.22);
    for (const sz of [-1, 1]) for (const f of [-0.27, 0.27]) {
      b.add(G.box, TIMBER, x + f * w, h * 0.62, z + sz * d / 2, 0.95, 1.05, 0.1);
      b.lit = true; b.add(G.box, 0xffe6a8, x + f * w, h * 0.62, z + sz * (d / 2 + 0.02), 0.72, 0.8, 0.12); b.lit = false;
      b.add(G.box, TIMBER, x + f * w, h * 0.62, z + sz * (d / 2 + 0.05), 0.07, 0.8, 0.12);
    }
    b.add(G.box, 0x6a3226, x, 0.8, z + d / 2, 0.95, 1.6, 0.12); b.add(G.small, GOLD, x + 0.3, 0.8, z + d / 2 + 0.1, 0.06);
    const rh = min(1.9, d * 0.36);                                // cheese roof with holes
    b.add(G.wedge, ROOF, x, h + 0.08 + rh / 3, z, w + 0.6, rh / 1.5, (d + 0.7) / 1.732);
    const slope = Math.atan2(rh, (d + 0.7) / 2);
    for (let k = 0; k < Math.floor(w * 1.6); k++) for (const s of [-1, 1]) {
      const f = 0.2 + ((k * 37 + i * 13) % 60) / 100, px = x0 + 0.35 + (w - 0.7) * ((k * 0.618 + i * 0.3) % 1), r = 0.13 + (k % 3) * 0.07;
      b.add(G.cyl, ROOF2, px, h + 0.08 + rh * (1 - f), z + s * f * (d + 0.7) / 2, r, 0.05, r, s * slope);
    }
    b.add(G.box, STONE, x + w * 0.28, h + rh, z - d * 0.12, 0.5, 1.1, 0.5);
    const mat = town(), m = this.mesh(b, mat); m.castShadow = m.receiveShadow = true;
    const edges = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, d)), new T.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.6 }));
    edges.position.set(x, h / 2, z); edges.visible = false; this.scene.add(edges);
    this.fade.push({ box: new T.Box3(new T.Vector3(x0, 0, z0), new T.Vector3(x1, h + rh * 0.8, z1)), mats: [mat], edges, o: 1 });
  }
  town() {
    HOUSES.forEach((h, i) => this.house(...h, i));
    const b = new Builder(), lamplit = (...a) => { b.lit = true; b.add(...a); b.lit = false; };
    const low = (x0, x1, z0, z1, h) => { b.add(G.box, STONE, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0); b.add(G.box, STONE2, (x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0 + 0.16, 0.14, z1 - z0 + 0.16); };
    const bush = (x, z, r, y = 1) => { b.add(G.ball, 0x2f6f6a, x, y, z, r, r * 0.75, r); for (let i = 0; i < 5; i++) b.add(G.small, i % 2 ? 0xffe9f4 : 0xf8b020, x + sin(i * 1.3) * r * 0.75, y + r * 0.45, z + cos(i * 1.3) * r * 0.75, 0.09); };
    low(-10.2, -6.7, -8, -4.6, 0.9); bush(-9, -6.3, 0.95); bush(-7.7, -6.6, 0.75);
    low(-10.2, -3.4, 7.4, 11.3, 0.8); bush(-4.6, 9.2, 0.85); bush(-6, 8.5, 0.7);
    low(3.4, 6.7, 7.3, 11.3, 0.8); bush(4.9, 9, 0.95);
    low(-6.4, -3.2, -8, -6.6, 0.8); low(3.2, 7, -8, -6.6, 0.8); bush(5.2, -7.3, 0.6, 0.95); bush(-5, -7.3, 0.6, 0.95);
    low(7, 17.6, 3, 6.3, 0.8);
    for (let i = 0; i < 6; i++) { b.add(G.cyl, 0x74402c, 8 + i * 1.7, 1.3, 4.7, 0.5, 1, 0.5); b.add(G.cyl, GOLD, 8 + i * 1.7, 1.3, 4.7, 0.52, 0.12, 0.52); }
    // market stall
    b.add(G.box, 0x74402c, -8.4, 1.2, 9.4, 2.6, 0.8, 1.4); for (let i = 0; i < 7; i++) b.add(G.box, i % 2 ? 0xe9d9c8 : 0x15808f, -9.6 + i * 0.4, 2.6, 9.5, 0.4, 0.1, 2.2, 0.25);
    for (const x of [-9.6, -7.2]) b.add(G.rod, TIMBER, x, 1.7, 10.3, 0.07, 1.9, 0.07);
    cheeseWheel(b, -8.9, 1.75, 9.4, 0.36, 0.3); cheeseWheel(b, -8, 1.75, 9.4, 0.36, 0.3);
    // end wall of the cellar, stacked with bait
    low(17.6, 18.4, -3.2, 3.2, 2.2); for (let i = 0; i < 9; i++) cheeseWheel(b, 17, 0.25 + (i % 3) * 0.42, -1.6 + Math.floor(i / 3) * 1.6, 0.55, 0.38);
    // town walls
    const battle = (x0, x1, z, h) => { b.add(G.box, STONE, (x0 + x1) / 2, h / 2, z, x1 - x0, h, 1.3); for (let x = x0 + 0.5; x < x1; x += 1.3) b.add(G.box, STONE2, x, h + 0.3, z, 0.75, 0.7, 1.4); for (let i = 0; i < (x1 - x0) * 1.2; i++) b.add(G.box, i % 2 ? 0x6d4f8e : STONE2, x0 + 0.4 + (i * 1.71) % (x1 - x0 - 0.8), 0.5 + (i * 0.77) % (h - 0.8), z + 0.64, 0.6, 0.28, 0.06); };
    battle(-18, -3.4, -18.2, 3.8); battle(3.4, 18, -18.2, 3.8);
    b.add(G.box, STONE, -16.1, 1.1, 1.8, 1.2, 2.2, 40); for (let z = -17; z < 21; z += 1.5) b.add(G.box, STONE2, -16.1, 2.4, z, 1.3, 0.6, 0.8);
    low(12.5, 13.2, 11.4, 21, 0.9); low(-16, 13, 21.4, 22, 0.6);
    for (const s of [-1, 1]) {
      const x = s * 4.7;
      b.add(G.cyl, STONE, x, 2.9, -18, 1.55, 5.8, 1.55); b.add(G.cyl, STONE2, x, 5.8, -18, 1.75, 0.5, 1.75); b.add(G.cone, ROOF, x, 7.6, -18, 2.05, 3.2, 2.05);
      for (let i = 0; i < 8; i++) b.add(G.small, ROOF2, x + sin(i * 0.8) * (1.6 - (i % 3) * 0.4), 6.6 + (i % 3) * 0.75, -18 + cos(i * 0.8) * (1.6 - (i % 3) * 0.4), 0.22);
      lamplit(G.box, 0xffe6a8, x, 4, -16.45, 0.5, 0.9, 0.1);
      b.add(G.box, 0x5f3428, s * 2.95, 1.6, -16.4, 0.2, 3.2, 2.2); b.add(G.box, GOLD, s * 2.93, 2.2, -16.4, 0.24, 0.12, 2.2); b.add(G.box, GOLD, s * 2.93, 1, -16.4, 0.24, 0.12, 2.2);
    }
    for (let i = 0; i < 11; i++) { const a = PI * (i + 0.5) / 11; b.add(G.box, i % 2 ? STONE2 : 0x6d4f8e, 3.1 * cos(a), 2.6 + 2.1 * sin(a), -18.1, 0.95, 0.8, 1.7, 0, 0, a - PI / 2); }
    // clock tower with Sir Tommy keeping watch
    b.add(G.box, STONE, 16, 4, 15.5, 3.4, 8, 3.4); b.add(G.box, STONE2, 16, 8, 15.5, 4, 0.5, 4); b.add(G.wedge, ROOF, 16, 12, 15.5, 4.2, 1.4, 2.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(G.box, TIMBER, 16 + sx * 1.6, 9.8, 15.5 + sz * 1.6, 0.25, 3.2, 0.25);
    lamplit(G.cyl, 0xfff0b0, 14.25, 6, 15.5, 1, 0.1, 1, 0, 0, PI / 2); b.add(G.box, 0x2c1740, 14.18, 6.3, 15.5, 0.06, 0.7, 0.1); b.add(G.box, 0x2c1740, 14.18, 6, 15.75, 0.06, 0.1, 0.5);
    const t = [15.2, 8.25, 15.6], tommy = new T.Mesh(createCharacter('tommy').body, this.solid);
    tommy.position.set(...t); tommy.castShadow = tommy.receiveShadow = true; this.scene.add(tommy);
    lamplit(G.small, 0xffe48a, t[0] - 0.5, t[1] + 0.9, t[2] + 0.4, 0.16);
    // lantern posts and brackets, crates, pines, mountains
    for (const [x, z, out] of LAMPS) {
      const y = LAMP_Y, at = x + (out || 0) * 0.35;
      if (out) { b.add(G.box, 0x2b1a40, x + out * 0.1, y + 0.42, z, 0.62, 0.07, 0.07); b.add(G.rod, 0x2b1a40, at, y + 0.34, z, 0.03, 0.2, 0.03); }
      else { b.add(G.cyl, 0x2b1a40, x, 0.12, z, 0.17, 0.24, 0.17); b.add(G.rod, 0x33204a, x, 1.2, z, 0.06, 2.3, 0.06); b.add(G.ball, 0x2b1a40, x, 1.5, z, 0.1, 0.07, 0.1); }
      b.add(G.cone, 0x2b1a40, at, y - 0.23, z, 0.2, 0.14, 0.2, PI); b.add(G.cone, 0x2b1a40, at, y + 0.33, z, 0.33, 0.26, 0.33); b.add(G.small, BRASS, at, y + 0.48, z, 0.06);
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.4; b.add(G.rod, 0x2b1a40, at + sin(a) * 0.19, y, z + cos(a) * 0.19, 0.018, 0.44, 0.018); }
    }
    for (const [x, z, s] of [[-14.8, -15.8, 1], [-13.7, -16.2, 0.8], [7, -15.9, 1.1], [6, -16.4, 0.8], [11, 20.2, 0.9], [-15, 19.8, 1]]) { b.add(G.box, 0x7f4a32, x, s / 2, z, s, s, s, 0, 0.2); b.add(G.box, 0x58301f, x, s / 2, z, s * 1.04, s * 0.16, s * 1.04, 0, 0.2); }
    for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, x = s * (6 + (i * 5.3) % 40), z = -24 - (i * 7.7) % 40, h = 3 + (i % 4); b.add(G.cone, 0x24565c, x, h * 0.6, z, 1.5, h, 1.5); b.add(G.cone, 0xb7c4e8, x, h * 0.95, z, 0.75, h * 0.35, 0.75); }
    // the two cheese stores and the stand for the Great Wheel
    for (const [x, z] of STORES) { b.add(G.box, 0x74402c, x, 0.14, z, 3.4, 0.28, 2.4); for (let i = 0; i < 4; i++) b.add(G.box, 0x4d2a1c, x - 1.3 + i * 0.87, 0.3, z, 0.1, 0.06, 2.4); }
    b.add(G.cyl, STONE2, HOME[0], 0.12, HOME[1], 1.9, 0.24, 1.9); b.add(G.cyl, GOLD, HOME[0], 0.2, HOME[1], 1.6, 0.14, 1.6);
    this.mesh(b);
    const far = new Builder();
    for (let i = 0; i < 13; i++) { const x = -90 + i * 15, h = 26 + (i * 17) % 18; far.add(G.cone, 0x8a86b8, x, h / 2 - 2, -92 - (i % 3) * 9, 17, h, 15); far.add(G.cone, 0xf6f6ff, x, h * 0.8 - 2, -92 - (i % 3) * 9, 6.8, h * 0.42, 6); }
    this.far = this.mesh(far, glow({ fog: false }), false);
    // They rise out of mist: the foot of each one is the colour of the sky.
    this.far.material.onBeforeCompile = s => {
      s.uniforms.uSky = this.skyMat.uniforms.uSky; s.vertexShader = 'varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vUp = position.y;');
      s.fragmentShader = 'varying float vUp; uniform vec3 uSky;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(uSky, diffuseColor.rgb, smoothstep(-1., 17., vUp));');
    };
    const moon = new T.Mesh(new T.CircleGeometry(6, 32), new T.MeshBasicMaterial({ color: 0xfff2c4, fog: false })); moon.position.set(26, 50, -120); this.scene.add(moon); this.moonDisc = moon;
    const st = []; for (let i = 0; i < 260; i++) st.push(((i * 73) % 280) - 140, 14 + (i * 41) % 90, -130);
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(st, 3)); this.stars = new T.Points(sg, new T.PointsMaterial({ color: 0xfff6dd, size: 2, sizeAttenuation: false, fog: false, transparent: true })); this.scene.add(this.stars);
    // Cat-face banners face the invaders' road, cheese banners face the town.
    const cat = banner('cat'), cheese = banner('cheese'); this.textures.push(cat, cheese);
    // One mesh per design, however many hang.
    const flags = (t, k, spots) => {
      const pos = [], uv = [], w = 0.6 * k, h = 1.2 * k;
      for (const [x, y, z] of spots) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(x + a * w, y + b * h, z); uv.push((a + 1) / 2, (b + 1) / 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      this.scene.add(new T.Mesh(g, new T.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide, color: 0xb9a9cc })));
    };
    flags(cheese, 1, [-11.5, -8, 8, 11.5].map(x => [x, 2.4, -17.45])); flags(cat, 1.1, [[-3.6, 2.2, -28], [3.6, 2.2, -28], [-3.6, 2.2, -23], [3.6, 2.2, -23]]);
  }
  // The glass of every lantern, in one draw. Each has its own flame: 0 is out, 1 is burning, more is flaring up.
  lanterns() {
    this.flames = LAMPS.map(([x, z, out], i) => ({ x: x + (out || 0) * 0.35, y: LAMP_Y, z, lit: true, level: 1, seed: i * 2.4, flare: 0 }));
    this.glass = new T.InstancedMesh(new T.CylinderGeometry(0.2, 0.145, 0.42, 6), new T.MeshBasicMaterial(), LAMPS.length); this.glass.frustumCulled = false;
    const M = new T.Matrix4(); this.flames.forEach((f, i) => { this.glass.setMatrixAt(i, M.makeTranslation(f.x, f.y, f.z)); this.glass.setColorAt(i, WHITE); }); this.scene.add(this.glass);
    // The glow in the air round each flame: soft discs that face the camera, one draw for all of them.
    const quad = new T.PlaneGeometry(1, 1), hm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uLamp: LIGHT.uLamp }, vertexShader: `
      attribute vec4 lamp; varying vec2 vP; varying float vK; void main() { vP = position.xy * 2.; vK = lamp.w;
        vec4 p = viewMatrix * vec4(lamp.xyz, 1.); p.xy += position.xy * (2.1 + .5 * lamp.w); p.z += .35; gl_Position = projectionMatrix * p; }`, fragmentShader: `
      varying vec2 vP; varying float vK; uniform vec3 uLamp; void main() { float r = 1. - min(length(vP), 1.); gl_FragColor = vec4(uLamp * (r * r * .34 + pow(r, 7.) * 1.1) * vK, 1.);
        #include <colorspace_fragment>
      }` });
    const hg = new T.InstancedBufferGeometry(); hg.index = quad.index; hg.setAttribute('position', quad.attributes.position); this.air = new T.InstancedBufferAttribute(new Float32Array(LAMPS.length * 4), 4); hg.setAttribute('lamp', this.air); hg.instanceCount = LAMPS.length;
    this.flames.forEach((f, i) => this.air.setXYZW(i, f.x, f.y, f.z, 1)); this.halos = new T.Mesh(hg, hm); this.halos.frustumCulled = false; this.halos.renderOrder = 1; this.scene.add(this.halos);
    this.glowAt = 0; this.levels = new Float32Array(LAMPS.length); this.tint = new T.Color();
  }
  // Flicker, and redraw the light map about 30 times a second. beat: 0 to 1 through each beat; the town breathes with it.
  burn(dt, t, beat, lamps, moving) {
    const pulse = 1 + 0.07 * (1 - beat) ** 3, dim = LIGHT.uLampK.value * (1 - 0.7 * min(1, this.leak)); LIGHT.uTime.value = t;
    this.flames.forEach((f, i) => {
      const s = lamps && lamps[i], lit = s ? s.lit : true; if (lit && !f.lit) f.flare = 0.7; f.lit = lit; f.flare = max(0, f.flare - dt * 1.4);
      const wind = 0.92 + 0.06 * sin(t * 7.3 + f.seed) * sin(t * 4.1 + f.seed * 2) + 0.04 * sin(t * 17 + f.seed * 3); f.level += ((lit ? wind * pulse + f.flare : 0) - f.level) * min(1, dt * (lit ? 14 : 9));
      this.levels[i] = f.level; this.tint.copy(LIGHT.uLamp.value).lerp(WHITE, 0.45).multiplyScalar(0.25 + 0.95 * min(1.3, f.level)); if (f.level < 0.25) this.tint.lerp(OUT, 1 - f.level * 4); this.glass.setColorAt(i, this.tint); this.air.setW(i, min(1.6, f.level) * dim);
    });
    this.glass.instanceColor.needsUpdate = this.air.needsUpdate = true;
    if ((this.glowAt -= dt) <= 0) { this.glowAt = 1 / 31; refreshGlow(this.levels, moving); }
  }
  // The court: a flat cobbled turntable let into the street. Only its brass gate stands up, and that is knee high and see-through.
  buildCourt() {
    const g = this.court = new T.Group(); this.scene.add(g);
    const b = new Builder(), stones = [0x8f66b3, 0x7e57a5, 0x9a73bc, 0x865fab];
    b.fine = true;                                                  // everything flat: it takes shadows but casts none
    b.add(G.disc, GAP, 0, 0, 0, 6.42, 0.03, 6.42);
    for (let k = 0, r = 1.32; r < 5.7; r += 0.545, k++) { const n = Math.round(r * 2 * PI / 0.7), w = 2 * PI * r / n; for (let j = 0; j < n; j++) { const a = (j + (k % 2) / 2) * 2 * PI / n; b.add(G.box, stones[(j * 3 + k) % 4], r * sin(a), 0.036, r * cos(a), w - 0.075, 0.05, 0.475, 0, a); } }
    // brass: a toothed ring round the edge, four spokes, and a cog like a cheese in the middle
    for (let j = 0; j < 72; j++) { const a = j * PI / 36; b.add(G.box, j % 2 ? BRASS : 0xb87519, 5.98 * sin(a), 0.045, 5.98 * cos(a), 0.525, 0.06, 0.3, 0, a); if (j % 2) b.add(G.box, BRASS, 6.23 * sin(a), 0.045, 6.23 * cos(a), 0.3, 0.06, 0.24, 0, a); }
    for (let j = 0; j < 4; j++) { const a = j * PI / 2 + PI / 4; b.add(G.box, BRASS, 3.4 * sin(a), 0.045, 3.4 * cos(a), 0.15, 0.05, 4.9, 0, a); }
    cog(b, 0.86, 12, 0.055, 0.07, GOLD); for (const [x, z, r] of [[0.3, 0.2, 0.2], [-0.35, -0.1, 0.24], [0.1, -0.45, 0.15]]) b.add(G.cyl, ROOF2, x, 0.085, z, r, 0.02, r);
    b.fine = false;
    // The gate that swings between the cellar and Main Street. At angle 0 it closes the cellar.
    for (let i = 0; i <= 12; i++) {
      const a = -ARC_HALF + i * ARC_HALF / 6, x = cos(a) * ARC_R, z = sin(a) * ARC_R;
      b.add(G.box, i % 2 ? GOLD : 0x3a2050, x, 0.1, z, 0.44, 0.13, 0.63, 0, -a);
      for (const y of [0.36, 0.72]) b.add(G.box, BRASS, x, y, z, 0.065, 0.065, 0.65, 0, -a);
      if (i % 2) { for (const s of [-1, 1]) b.add(G.box, 0xb87519, x, 0.54, z, 0.04, 0.04, 0.72, s * 0.52, -a); }
      else { b.add(G.rod, BRASS, x, 0.48, z, i % 12 ? 0.05 : 0.085, 0.8, i % 12 ? 0.05 : 0.085); b.add(G.small, 0xffc23e, x, i % 12 ? 0.92 : 1, z, i % 12 ? 0.11 : 0.16); }
    }
    const floor = this.mesh(b, street({ vertexColors: true }, true), true, g); floor.castShadow = floor.receiveShadow = true; plainShadow(floor);
    // A flush ring of kerb stones, broken where four cogs sit in the street and drive the court round.
    const rim = new Builder(), pits = [1, 3, 5, 7].map(k => k * PI / 4);
    for (let i = 0; i < 64; i++) { const a = i / 64 * PI * 2; if (pits.some(p => Math.abs(p - a) < 0.17)) continue; rim.add(G.box, i % 2 ? STONE : STONE2, cos(a) * 6.72, 0.02, sin(a) * 6.72, 0.5, 0.12, 0.62, 0, -a); }
    for (const p of pits) {
      const x = cos(p) * COG_AT, z = sin(p) * COG_AT; rim.add(G.disc, GAP, x, 0.005, z, 1.42, 0.03, 1.42);
      for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2, px = x + cos(a) * 1.56, pz = z + sin(a) * 1.56; if (Math.hypot(px, pz) > 6.8) rim.add(G.box, i % 2 ? STONE : STONE2, px, 0.04, pz, 0.36, 0.16, 0.5, 0, -a); }
    }
    this.mesh(rim, street({ vertexColors: true }), false).receiveShadow = true;
    const c = new Builder(); cog(c, 1.06, 13, 0.07, 0.1); c.add(G.disc, 0x9a5f14, 0, 0.125, 0, 0.8, 0.02, 0.8); for (let i = 0; i < 5; i++) c.add(G.cyl, GAP, sin(i * 1.257) * 0.5, 0.135, cos(i * 1.257) * 0.5, 0.18, 0.02, 0.18); c.add(G.cyl, GOLD, 0, 0.16, 0, 0.2, 0.1, 0.2);
    this.cogs = new T.InstancedMesh(c.build(), this.solid, 4); this.cogs.receiveShadow = true; this.scene.add(this.cogs); this.pits = pits; this.turnCourt(0);
  }
  turnCourt(angle) {
    if (this.courtAngle === angle) return; this.courtAngle = angle; this.court.rotation.y = angle;
    const M = new T.Matrix4(); this.pits.forEach((p, i) => { this.cogs.setMatrixAt(i, M.makeRotationY(-angle * 36 / 13 + p + i * 0.24).setPosition(cos(p) * COG_AT, 0, sin(p) * COG_AT)); }); this.cogs.instanceMatrix.needsUpdate = true;
  }
  stores() {
    const w = new Builder(); cheeseWheel(w, 0, 0, 0, 0.42, 0.34); for (let i = 0; i < 4; i++) w.add(G.cyl, 0xd9780f, sin(i * 1.7) * 0.22, 0.165, cos(i * 1.7) * 0.22, 0.07, 0.03, 0.07);
    this.wheelGeo = w.build();
    this.wheels = new T.InstancedMesh(this.wheelGeo, this.solid, 90); this.wheels.castShadow = true; this.wheels.frustumCulled = false; this.scene.add(this.wheels);
    const g = new Builder(); g.add(G.cyl, GOLD, 0, 0, 0, 1.25, 0.75, 1.25, 0, 0, PI / 2); g.add(G.cyl, 0xe3173d, 0, 0, 0, 1.28, 0.42, 1.28, 0, 0, PI / 2);
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) g.add(G.cyl, ROOF2, s * 0.37, sin(i * 0.9) * 0.8, cos(i * 0.9) * 0.8, 0.14 + (i % 3) * 0.05, 0.05, 0.14 + (i % 3) * 0.05, 0, 0, PI / 2);
    this.great = new T.Group(); const gg = g.build(), mat = town(), m = new T.Mesh(gg, mat), line = new T.Mesh(gg, outline(0x2a1530, 0.05)); m.castShadow = true; this.great.add(m, line); this.scene.add(this.great);
    this.great.position.set(HOME[0], 1.5, HOME[1]);
    // Bella stands behind it for half the night, so it thins out for her like a house does, only less.
    this.fade.push({ box: new T.Box3(), at: this.great.position, mats: [mat], line, least: 0.42, o: 1 });
  }
  // Position a wheel in one of the two store stacks.
  storeSlot(i, out) {
    const [x, z] = STORES[i % 2], n = Math.floor(i / 2), layer = Math.floor(n / 8), k = n % 8;
    return out.set(x - 1.2 + (k % 4) * 0.82, 0.45 + layer * 0.36, z - 0.45 + Math.floor(k / 4) * 0.9);
  }

  // ---------- traps ----------
  setItem(spot, def, state) {          // state: {type, age, chalk, spent}
    const key = state ? `${state.type}${state.age}${state.chalk ? 'c' : ''}${state.spent ? 's' : ''}` : '';
    const old = this.items[spot];
    if (old && old.key === key) return old;
    if (old) { this.scene.remove(old.group); old.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== this.solid) o.material.dispose(); }); delete this.items[spot]; }
    if (!state) return null;
    const it = makeItem(state, def, this.solid); it.key = key; it.group.position.set(def.x, 0, def.z); if (def.side) it.group.rotation.y = PI / 2;
    this.scene.add(it.group); this.items[spot] = it; return it;
  }
  // Whatever stands between the camera and Bella thins out until she shows through.
  fadeFor(cam, x, z, dt, on) {
    const from = cam.position, ray = this.ray ||= new T.Ray(), hit = this.hit ||= new T.Vector3(); ray.origin.copy(from); ray.direction.set(x, 0.9, z).sub(from); const len = ray.direction.length(); ray.direction.normalize();
    for (const f of this.fade) {
      if (f.at) f.box.setFromCenterAndSize(f.at, WHEEL);
      const block = on && ray.intersectBox(f.box, hit) && hit.distanceTo(from) < len;
      const goal = block ? f.least || 0.16 : 1;
      if (f.o === goal) continue;
      f.o += (goal - f.o) * min(1, dt * 9); if (Math.abs(f.o - goal) < 0.02) f.o = goal;
      for (const m of f.mats) { const t = f.o < 1; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } m.opacity = f.o; }
      if (f.line) f.line.visible = f.o === 1; else f.edges.visible = f.o < 0.7;
    }
  }
}
const COG_AT = 7.62, WHEEL = new T.Vector3(2.1, 2.6, 2.1), WHITE = new T.Color(0xffffff), OUT = new T.Color(0x241a48);
export { nightMix };

const AGE_TINT = [0xffc02e, 0xf78f1c, 0xd8600f];
function makeItem({ type, age, chalk, spent }, def, solid) {
  const b = new Builder(), group = new T.Group(), c = spent ? 0x6f6788 : AGE_TINT[age], hole = spent ? 0x4f4766 : 0xa84c0c, it = { group, type };
  const w = def.w || 2;
  if (type === 'net') {                // square lattice on four corner pegs
    const r = 1.6;
    // The web is its own piece: it whips away when the net goes off, then grows back until the net is ready again.
    const web = new Builder(); for (let i = -3; i <= 3; i++) { web.add(G.box, c, i * r / 3, 0.17, 0, 0.09, 0.07, r * 2); web.add(G.box, c, 0, 0.19, i * r / 3, r * 2, 0.07, 0.09); }
    if (age === 2) for (let i = 0; i < 9; i++) web.add(G.small, 0x5a8cff, sin(i * 2.4) * 1.2, 0.23, cos(i * 2.4) * 1.2, 0.07);
    it.web = new T.Mesh(web.build(), solid); it.web.receiveShadow = true; group.add(it.web);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.add(G.rod, 0x6a3824, sx * r, 0.35, sz * r, 0.1, 0.7, 0.1); b.add(G.small, c, sx * r, 0.75, sz * r, 0.16); }
  } else if (type === 'wall') {        // tall blocks right across the street
    const n = Math.round(w / 1.15);
    for (let i = 0; i < n; i++) for (let y = 0; y < 2; y++) { const x = (i - (n - 1) / 2) * w / n; b.add(G.box, y % 2 === i % 2 ? c : spent ? 0x7d7596 : 0xefa52c, x, 0.42 + y * 0.8, 0, w / n - 0.05, 0.76, 0.85); for (const s of [-1, 1]) b.add(G.cyl, hole, x + (y ? 0.18 : -0.2), 0.45 + y * 0.8, s * 0.43, 0.13, 0.04, 0.13, PI / 2); b.add(G.cyl, hole, x + 0.1, 1.61, 0.1, 0.12, 0.03, 0.12); }
  } else if (type === 'swiss') {       // round slab with black holes
    b.add(G.cyl, c, 0, 0.1, 0, 1.75, 0.2, 1.75); for (const [x, z, r] of [[0, 0.1, 0.5], [-1, -0.5, 0.36], [0.95, -0.6, 0.4], [-0.75, 0.95, 0.33], [0.9, 0.85, 0.3], [0, -1.15, 0.27]]) b.add(G.cyl, 0x1d0c28, x, 0.19, z, r, 0.05, r);
  } else if (type === 'gouda') {
    b.add(G.cyl, DARK, 0, 0.2, 0, 1, 0.4, 1); b.add(G.cyl, GOLD, 0, 0.42, 0, 0.85, 0.08, 0.85);
    const t = new Builder(); t.add(G.box, 0x74402c, 0, 0.75, 0, 0.9, 0.5, 1); t.add(G.cyl, c, 0, 1.15, 0.35, 0.36, 1.7, 0.36, PI / 2); t.add(G.cyl, 0x9a5f14, 0, 1.15, 1.15, 0.43, 0.2, 0.43, PI / 2); t.add(G.cyl, 0x1d0c28, 0, 1.15, 1.27, 0.3, 0.06, 0.3, PI / 2);
    for (const s of [-1, 1]) t.add(G.cyl, GOLD, s * 0.6, 0.75, 0, 0.45, 0.16, 0.45, 0, 0, PI / 2);
    const m = new T.Mesh(t.build(), chalk ? null : solid); it.turret = new T.Group(); it.turret.add(m); group.add(it.turret); m.castShadow = !chalk; m.receiveShadow = true;
  }
  if (age === 2 && !spent && type !== 'net') for (let i = 0; i < 9; i++) b.add(G.small, 0x5a8cff, sin(i * 2.4) * (type === 'wall' ? w / 2.4 : 1.2), type === 'wall' ? 0.5 + (i % 4) * 0.35 : 0.2, type === 'wall' ? 0.42 : cos(i * 2.4) * 1.2, 0.07);
  const body = new T.Mesh(b.build(), solid); body.castShadow = type === 'wall' && !chalk; body.receiveShadow = true; group.add(body); it.body = body;
  if (chalk) { const m = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, wireframe: false }); group.traverse(o => { if (o.isMesh) { o.material = m; o.castShadow = false; } }); }
  if (type === 'wall' && spent) { body.scale.set(1, 0.22, 1.3); }
  return it;
}
