// The cheese wheel Bella rides, and where she is drawn, for the ribbons that follow her. What her moves look like in the air is in
// trails.js and sprites.js, and on the ground in fx.js.
import * as T from 'three';
import { Stage } from './batch.js';
import { figure } from './paint.js';

const { sin, cos, PI } = Math;
export const RIDE_R = 0.86;                       // the wheel she rolls on; she stands this far above its middle

// A round of cheddar with an orange wax belt. Cut the holes into the
// tread as well as the two faces. Raised spots used to float off the wheel
// whenever it turned sideways. The Great Wheel keeps its red band.
export function rideWheel() {
  const n = 24, turn = 2 * PI / n, tread = RIDE_R - .021;
  const pos = [], nor = [], col = [], look = [], ix = [], paint = new T.Color();
  const loop = (count, fn) => Array.from({ length: count }, (_, i) => fn(i));
  function vertex(x, y, z, a, b, c, color, sky = 1, wax = false) {
    const scale = 1 / Math.hypot(a, b, c), i = pos.length / 3;
    pos.push(x, y, z);
    nor.push(a * scale, b * scale, c * scale);
    paint.setHex(color).toArray(col, i * 3);
    look.push(wax ? 18 : 8, 0, wax ? 166 : 107, Math.round(255 * sky));
    return i;
  }
  // Follow a section from the belt out to each flat, then down each bowl.
  function triangle(side, i, j, k) {
    if (side > 0) ix.push(i, j, k);
    else ix.push(i, k, j);
  }
  function bridge(side, a, b) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      triangle(side, a[i], a[j], b[i]);
      triangle(side, a[j], b[j], b[i]);
    }
  }
  function bowl(side, lip, middle, pit) {
    bridge(side, lip, middle);
    for (let i = 0; i < middle.length; i++) triangle(side, middle[i], middle[(i + 1) % middle.length], pit);
  }
  const rim = (side, x, r, tilt, color, wax = false) => loop(n, i => {
    const c = cos(turn * i), s = sin(turn * i);
    return vertex(side * x, r * c, r * s, side * sin(tilt), cos(tilt) * c, cos(tilt) * s, color, 1, wax);
  });
  const centre = rim(1, 0, RIDE_R, 0, 0xec6408, true);
  // Alternating honey highlights make the belt's spin readable head-on.
  for (let i = 0; i < n; i += 2) paint.setHex(0xffae18).toArray(col, centre[i] * 3);
  for (const side of [-1, 1]) {
    const wax = rim(side, .072, RIDE_R, 0, 0xff790b, true);
    const piping = rim(side, .093, RIDE_R - .003, .31, 0xffed8c, true);
    const inner = rim(side, .117, tread, .07, 0xffb627);
    const outer = rim(side, .386, tread, .19, 0xffc834);
    bridge(side, centre, wax);
    bridge(side, wax, piping);
    bridge(side, piping, inner);

    // Six patches round each half, staggered across the belt. The rim
    // of each hole turns with the cylindrical surface, even in profile.
    for (let i = 0; i < n; i += 4) {
      const start = i + (side < 0 ? 2 : 0), middle = (start + 2) * turn;
      const edge = loop(5, j => inner[(start + j) % n]).concat(loop(5, j => outer[(start + 4 - j) % n]));
      const r = [.105, .075, .098, .061, .11, .078][i / 4];
      const x = .25 + .024 * sin(middle * 3.1);
      function circle(deep) {
        return loop(edge.length, j => {
          const a = (j - 2) * 2 * PI / edge.length, u = cos(a), v = sin(a);
          const size = r * (deep ? .65 : 1), theta = middle + 1.42 * v * size / tread;
          const radius = tread - (deep ? r * .51 : 0), c = cos(theta), s = sin(theta);
          const lip = deep ? 1.02 : .15;
          return vertex(side * (x - size * u), radius * c, radius * s,
            side * lip * u, c + lip * s * v, s - lip * c * v,
            deep ? 0xda680d : 0xffdf5e, deep ? .69 : 1);
        });
      }
      const mouth = circle(false), depth = tread - r * .86;
      bridge(side, edge, mouth);
      bowl(side, mouth, circle(true),
        vertex(side * x, depth * cos(middle), depth * sin(middle), 0, cos(middle), sin(middle), 0x9f420b, .42));
    }

    const shoulder = rim(side, .473, .781, .88, 0xfa9411);
    const gold = rim(side, .51, .665, 1.48, 0xffb926, true);
    const face = rim(side, .499, .603, PI / 2, 0xffdf65);
    bridge(side, outer, shoulder);
    bridge(side, shoulder, gold);
    bridge(side, gold, face);

    // Bevel five uneven pockets into the cut face. The same boundary is
    // shared by the flat and the walls, so no dark seams open at a grazing angle.
    const holes = [[.215, .182, .156], [-.265, .218, .116], [.064, -.277, .133],
      [-.27, -.142, .079], [.367, -.127, .071]];
    const outline = face.map(i => new T.Vector2(pos[i * 3 + 1], pos[i * 3 + 2]));
    const rings = holes.map(([y, z, r]) => loop(9, i => {
      const a = i * PI * 2 / 9;
      return new T.Vector2(y + cos(a) * r, z + sin(a) * r);
    }));
    const ids = [...face];
    rings.forEach((ring, i) => {
      const [y, z, r] = holes[i];
      const lip = ring.map(p => vertex(side * .499, p.x, p.y, side,
        .063 * (y - p.x) / r, .063 * (z - p.y) / r, 0xffe375));
      ids.push(...lip);
      const inner = ring.map(p => vertex(side * (.499 - r * .48), y + .73 * (p.x - y), z + .73 * (p.y - z),
        side * .72, (y - p.x) / r, (z - p.y) / r, 0xe17a10, .72));
      bowl(side, lip, inner, vertex(side * (.499 - r * .84), y, z, side, 0, 0, 0x91340b, .45));
    });
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(outline, rings)) triangle(side, ids[a], ids[b], ids[c]);
  }
  const g = new T.BufferGeometry();
  g.setIndex(ix);
  for (const [key, data] of [['position', pos], ['normal', nor], ['color', col]])
    g.setAttribute(key, new T.Float32BufferAttribute(data, 3));
  g.setAttribute('look', new T.Uint8BufferAttribute(look, 4, true));
  return g;
}

// Only the rounded outer profile matters to the cast shadow and dark line.
function wheelProfile() {
  const half = [[0, .5], [.66, .5], [.78, .464], [RIDE_R, .35]];
  const points = half.map(([r, x]) => new T.Vector2(r, -x));
  for (const [r, x] of half.reverse()) points.push(new T.Vector2(r, x));
  return new T.LatheGeometry(points, 16).rotateZ(PI / 2);
}

export class MoveFx {
  constructor(scene) {
    this.all = new T.Group(); this.all.name = 'the wheel she rides'; scene.add(this.all); this.ride = new T.Group(); this.ride.visible = false; this.ride.rotation.order = 'YXZ'; this.all.add(this.ride);
    // The wheel goes out with the cats (batch.js), whose paint keeps it bright at night, so riding it costs no draw of its own.
    const stage = Stage.of(scene), geo = rideWheel(), outline = wheelProfile();
    this.paint = stage.paint('cats', () => figure('wheel'));
    this.shape = this.paint.shape([{ geo }]);
    this.dark = stage.shadows.moving.shape([{ geo: outline }]);
    this.line = stage.lines.shape([{ geo: outline, width: .036, color: 0x2a1346 }]);
    this.joint = stage.room(1);
    stage.players.push(this);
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
