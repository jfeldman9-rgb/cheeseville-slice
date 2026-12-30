// Close views of the code-built cast. Check what a ray from the camera reaches,
// including the helmet and equipment, rather than just counting painted vertices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const lib = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const T = await import('three');
const { createCharacter } = await import('../src/characters.js');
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
