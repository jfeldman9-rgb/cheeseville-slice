// Close views of the code-built cast. Check what a ray from the camera reaches,
// including the helmet and equipment, rather than just counting painted vertices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const T = await import('three');
const { createCharacter, PIVOT } = await import('../src/characters.js');
const cast = ['bella', 'indy', 'pom', 'grunt', 'zoomie', 'chonk'];

function faceOf(name) {
  const { head, hat } = createCharacter(name);
  // Both parts share a pivot. Only the camera side of each triangle counts.
  const meshes = [head, hat].filter(Boolean).map(g => new T.Mesh(g));
  return (x, y, z, yaw = 0, lift = 0) => {
    const offset = new T.Vector3(yaw, lift, 1);
    const ray = new T.Raycaster(new T.Vector3(x, y, z).add(offset), offset.normalize().negate());
    const hit = ray.intersectObjects(meshes)[0];
    assert.ok(hit, `${name} at (${x}, ${y})`);
    return { ...hit, look: hit.object.geometry.attributes.look, part: hit.object.geometry === head ? 'head' : 'hat' };
  };
}

test('both pupils stay in view from the front and across the street, even under goggles', () => {
  for (const name of cast) {
    const face = faceOf(name);
    for (const side of [-1, 1]) for (const angle of [-0.45, 0, 0.45]) {
      const hit = face(side * 0.154, 0.25, 0.324, angle, 0.2);
      assert.equal(hit.part, 'head', name);
      for (const i of [hit.face.a, hit.face.b, hit.face.c]) assert.equal(hit.look.getZ(i), 1, name);
      // Interpolate lens coordinates just as the rasterizer does.
      for (const channel of [0, 3]) {
        const uv = [hit.face.a, hit.face.b, hit.face.c].reduce((sum, i, k) => sum + hit.barycoord.getComponent(k) * hit.look.getComponent(i, channel), 0);
        assert.ok(Math.abs(uv - 0.5) < 0.1, `${name} pupil at ${uv}`);
      }
    }
  }
});

test('the nose stands clear of the smile and the whisker pads meet under it', () => {
  for (const name of cast) {
    const face = faceOf(name), nose = face(0, 0.18, 0.38);
    assert.equal(nose.part, 'head');
    for (const x of [-0.058, 0, 0.058]) {
      const lip = face(x, 0.119, 0.36);
      assert.equal(lip.part, 'head', name);
      assert.equal(lip.look.getZ(lip.face.a), Math.round(0.975 * 255) / 255, name);
      assert.ok(nose.point.z > lip.point.z + 0.018, name);
    }
  }
});

test('the tip of every wagging tail follows its last joint', () => {
  for (const name of cast) {
    const { tail } = createCharacter(name), p = tail.attributes.position;
    const { of, joints } = tail.userData.loose;
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    assert.equal(of.length, p.count, name);
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > top - 0.09) assert.equal(of[i], joints, name);
    }
  }
});

test('Bella shows a ruby in both camera directions and still fits below the shop signs', () => {
  const { head } = createCharacter('bella'), p = head.attributes.position;
  let top = 0;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  assert.ok((top + PIVOT.head[1]) * 1.57 < 2.23);
  for (const side of [-1, 1]) {
    const ray = new T.Raycaster(new T.Vector3(0, 0.602, side), new T.Vector3(0, 0, -side));
    const hit = ray.intersectObject(new T.Mesh(head))[0];
    assert.ok(hit && side * hit.point.z > 0.24);
    for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
      const c = head.attributes.color;
      assert.ok(c.getX(i) > 2 * c.getY(i) && c.getX(i) > c.getZ(i));
    }
  }
});

test('the entire perimeter of the embroidered panel bends with the surrounding velvet', () => {
  for (const name of ['bella', 'indy', 'pom']) {
    const { cape } = createCharacter(name), { position: p, normal: n, look: l } = cape.attributes;
    const stitch = new Set(), velvet = new Set();
    for (let i = 0; i < p.count; i++) {
      const point = [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), cape.userData.loose.of[i]].join();
      if (l.getY(i) === 0) velvet.add(point);
      if (l.getY(i) === 147 / 255 && [l.getX(i), l.getW(i)].some(t => t === 0 || t === 1)) stitch.add(point);
    }
    assert.ok(stitch.size >= 12, name);
    for (const point of stitch) assert.ok(velvet.has(point), name);
  }
});

test('the three holes in the cheddar sword go through both flats', () => {
  const { armR } = createCharacter('indy'), mesh = new T.Mesh(armR);
  for (const side of [1, -1]) {
    const across = (y, z) => new T.Raycaster(new T.Vector3(side, y - 0.238, z), new T.Vector3(-side, 0, 0)).intersectObject(mesh);
    for (const [y, z] of [[0.018, 0.348], [-0.018, 0.533], [0.047, 0.718]]) {
      assert.equal(across(y, z).length, 0);
      for (const dz of [-0.05, 0.05]) {
        const hit = across(y, z + dz)[0];
        assert.ok(hit && hit.face.normal.x * side > 0.9);
      }
    }
  }
});

test('a carried lantern lights the paving under its joint and goes out when put away', async () => {
  const { Troupe, poseOf } = await import('../src/actors.js');
  const { LIGHT, glowMap, refreshGlow } = await import('../src/light.js');
  const prior = LIGHT.uStage.value.z, flashes = Object.freeze([{ x: 6, z: 0, k: 0.45, r: 1 }]);
  const guards = new Troupe(new T.Scene(), 'pom');
  const burn = kind => {
    guards.begin();
    guards.push({ x: 0, z: 0, yaw: 0 }, poseOf(kind, 0));
    guards.end();
    refreshGlow([], flashes);
  };
  try {
    LIGHT.uStage.value.z = 0.5;
    burn('idle');
    const arm = guards.loose.armL;
    const lamp = new T.Vector3(...arm.chains[0].wick);
    const matrix = new T.Matrix4().fromArray(guards.stage.data, (guards.first + arm.first) * 16);
    // batch.js packs three rows and the tint in each four-column block.
    matrix.transpose();
    matrix.elements[3] = matrix.elements[7] = matrix.elements[11] = 0;
    matrix.elements[15] = 1;
    lamp.applyMatrix4(matrix);
    assert.ok(glowMap.at(lamp.x, lamp.z) > 0.34);
    assert.equal(glowMap.at(2.2, 0), 0);
    assert.ok(glowMap.at(6, 0) > 0.3);
    LIGHT.uStage.value.z = 0;
    burn('idle');
    assert.equal(glowMap.at(lamp.x, lamp.z), 0, 'quiet planning map');
    LIGHT.uStage.value.z = 0.5;
    const hidden = new Troupe(new T.Scene(), 'pom');
    hidden.begin();
    hidden.push({ x: 0, z: 0, yaw: 0 }, poseOf('bagged', 0));
    hidden.end();
    refreshGlow([], flashes);
    assert.equal(glowMap.at(lamp.x, lamp.z), 0);
  } finally {
    guards.begin();
    LIGHT.uStage.value.z = prior;
    refreshGlow([], []);
  }
});

test('expressions follow the pose and the game clock, preserving tint and hit flashes', async () => {
  const { Troupe, poseOf } = await import('../src/actors.js'), { LIGHT } = await import('../src/light.js');
  const bella = new Troupe(new T.Scene(), 'bella'), was = LIGHT.uTime.value;
  const paint = (kind, t, tint = 0xffffff, flash = 0) => {
    LIGHT.uTime.value = t;
    bella.begin();
    bella.push({ x: 0, z: 0, yaw: 0, flash }, poseOf(kind, t), tint);
    bella.end();
    const i = (bella.first + bella.keys.indexOf('head')) * 16 + 12;
    return Array.from(bella.stage.data.slice(i, i + 3));
  };
  try {
    const values = Array.from({ length: 301 }, (_, i) => paint('idle', i / 60)[1]);
    const closed = values.filter(v => v > 1.8).length;
    assert.ok(closed >= 2 && closed < 12, 'a brief blink in five seconds');
    const mid = values.findIndex(x => x > 1.8) / 60;
    assert.deepEqual(paint('idle', mid), paint('idle', mid), 'paused');
    assert.deepEqual(paint('dizzy', 6), [1, 2, 1]);
    assert.equal(paint('bark', 7)[2], 2);
    assert.deepEqual(paint('bark', 7, 0xffffff, 1), [2, 2, 2]);
    assert.deepEqual(paint('bark', 7, 0xff0000), [1, 0, 0]);
  } finally { LIGHT.uTime.value = was; }
});
