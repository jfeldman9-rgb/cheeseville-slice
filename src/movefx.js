// The cheese wheel Bella rides, and where she is drawn, for the ribbons that follow her. What her moves look like in the air is in
// trails.js and sprites.js, and on the ground in fx.js.
import * as T from 'three';
import { Builder, G } from './geom.js';
import { Stage } from './batch.js';
import { town } from './paint.js';

const { sin, cos, PI } = Math;
export const RIDE_R = 0.86;                       // the wheel she rolls on; she stands this far above its middle

// A fat wheel of cheese with rounded shoulders and holes all over, so it reads as cheese from behind as well as from the side.
// It has the stores' orange rind. The red band belongs to the Great Wheel.
function rideWheel() {
  const b = new Builder().of('cheese'), R = RIDE_R, flat = [0, 0, PI / 2], round = [[0, 0.5], [0.62, 0.5], [0.84, 0.43], [0.96, 0.28], [1, 0.1]];
  const shape = new T.LatheGeometry([...round.map(([r, y]) => new T.Vector2(r * R, -y)), ...round.reverse().map(([r, y]) => new T.Vector2(r * R, y))], 18);
  b.add(shape, 0xffcb45, 0, 0, 0, 1, 1, 1, ...flat); b.add(G.cyl, 0xff9a1f, 0, 0, 0, R * 1.035, 0.17, R * 1.035, ...flat);
  b.fine = true;
  for (const s of [-1, 1]) {
    b.add(G.cyl, 0xffe58f, s * 0.495, 0, 0, R * 0.6, 0.03, R * 0.6, ...flat);
    for (let i = 0; i < 7; i++) { const a = i * PI * 2 / 7 + (s > 0 ? 0.45 : 0), r = 0.1 + (i * 5 % 3) * 0.035; b.add(G.cyl, 0xa8500c, s * 0.24, cos(a) * R * 0.98, sin(a) * R * 0.98, r, 0.04, r, a); }
    for (const [y, z, r] of [[0.2, 0.16, 0.13], [-0.24, 0.2, 0.1], [0.05, -0.27, 0.12], [-0.22, -0.16, 0.07], [0.33, -0.16, 0.07]]) b.add(G.cyl, 0xa8500c, s * 0.51, y, z, r, 0.03, r, ...flat);
  }
  return b.build();
}

export class MoveFx {
  constructor(scene) {
    this.all = new T.Group(); this.all.name = 'the wheel she rides'; scene.add(this.all); this.ride = new T.Group(); this.ride.visible = false; this.ride.rotation.order = 'YXZ'; this.all.add(this.ride);
    // The wheel goes out with the traps and the other cheese in town (batch.js), so riding it costs no draw of its own.
    const stage = Stage.of(scene), geo = rideWheel(); this.paint = stage.paint('things', town, { receive: true }); this.shape = this.paint.shape([{ geo }]); this.dark = stage.shadows.moving.shape([{ geo, shell: true }]); this.line = stage.lines.shape([{ geo, shell: true, width: 0.045, color: 0x2a1346 }]); this.joint = stage.room(1); stage.players.push(this);
    this.x = this.z = this.spin = 0;
    // view.js sets how bright these three are. They are sprites and ribbons now, which look after that themselves.
    const stub = () => ({ material: { color: new T.Color() } }); this.flash = stub(); this.wave = stub(); this.slashes = [];
  }
  // For the stage, once for every picture.
  draw(stage) { if (!this.ride.visible) return; stage.move(this.joint, this.ride.matrixWorld); stage.shadows.moving.put(this.dark, this.joint); this.paint.put(this.shape, this.joint); if (stage.ink) stage.lines.put(this.line, this.joint); }
  warm() {}
  swing() {}
  crown() {}
  bark() {}
  // Where Bella is drawn this frame. `up` runs from 0 to 1 as the wheel swells under her feet.
  follow(x, z, yaw, up, dt) {
    this.x = x; this.z = z; this.ride.visible = up > 0; if (!up) return;
    this.spin = (this.spin + dt * 12.5 / RIDE_R) % (PI * 2); this.ride.position.set(x, RIDE_R * up, z); this.ride.rotation.set(this.spin, yaw, 0); this.ride.scale.setScalar(up);
  }
  hide() { this.ride.visible = false; }
  frame() {}
}
