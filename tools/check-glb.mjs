// Looks a finished model over before it goes into the game. Node only, no browser and no picture.
//   node tools/check-glb.mjs [model.glb] [--entry=chr_bella]      Ends with 1 if anything is wrong. Without a file it checks the one that ships.
// First the quick checks the game itself makes at load (src/assets.js): clips, attach points, triangles, joints, pictures. Then it stands the model up
// just as the game does and poses every frame of every clip, to see how far anything sinks under the street, how far the root slides, whether a
// clip comes round to where it began, and on which frame a blow reaches furthest, which has to be the `hit` frame the manifest gives it.
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
// The page finds "three" through the import map in index.html. Node needs telling.
const lib = new URL('../vendor/three.module.js', import.meta.url).href; registerHooks({ resolve: (name, from, next) => name === 'three' ? { url: lib, shortCircuit: true } : next(name, from) });
const T = await import('three');
const SINK = 0.15, SLIDE = 0.01, GAP = 0.02, FPS = 30;           // metres, metres, metres

globalThis.self ??= globalThis;
export async function read(file) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('../vendor/addons/loaders/GLTFLoader.js'), import('../vendor/addons/libs/meshopt_decoder.module.js')]), b = fs.readFileSync(file), size = [];
  // The pictures stay packed: only how large they are is needed, and a KTX2 file says so near its beginning.
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), bin = 28 + b.readUInt32LE(12); for (const i of json.images || []) { const at = bin + (json.bufferViews[i.bufferView].byteOffset || 0); size.push(i.mimeType === 'image/ktx2' ? [b.readUInt32LE(at + 20), b.readUInt32LE(at + 24)] : [b.readUInt32BE(at + 16), b.readUInt32BE(at + 20)]); }
  let n = 0; const order = (json.textures || []).map(t => t.extensions?.KHR_texture_basisu?.source ?? t.source), stub = { load(url, done) { const t = new T.CompressedTexture([], 4, 4); t.stub = n++; done(t); } };
  await MeshoptDecoder.ready; const gltf = await new GLTFLoader().setKTX2Loader(stub).setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
  for (const [t, a] of gltf.parser.associations) if (t.isTexture && a.textures !== undefined) { const [width, height] = size[order[a.textures]]; t.image = { width, height }; } return { gltf, size: b.length, json };
}
// Every frame of every clip. All lengths are in metres as she stands in the game.
export async function examine(file, entry) {
  const { faults, survey } = await import('../src/assets.js'), { Puppet } = await import('../src/hero.js'), { gltf, size, json } = await read(file), wrong = faults(gltf, entry), s = survey(gltf, entry); if (wrong.length) return { wrong, size, rows: [] };
  const most = Math.max(...s.meshes.filter(m => m.isSkinnedMesh).map(m => { const w = m.geometry.attributes.skinWeight; let k = 0; for (let i = 0; i < w.count; i++) k = Math.max(k, [0, 1, 2, 3].filter(j => w.getComponent(i, j) > 0).length); return k; })); if (most > entry.limits.influences) wrong.push(`${most} joints pull on one corner, over ${entry.limits.influences}`);
  const p = new Puppet(gltf, entry), root = p.bones.root, v = new T.Vector3(), q = new T.Quaternion(), rows = [], loose = Object.values(p.bones).filter(o => /^(bow|cape_|tail_|ear_)/.test(o.name)), tips = ['arm_L', 'arm_R', 'attach_crown'].map(n => p.bones[n]).filter(Boolean), k = p.scale;
  for (const [name, action] of p.clips) {
    const length = action.getClip().duration, n = Math.round(length * FPS), rest = loose.map(() => new T.Quaternion()); let low = Infinity, slide = 0, from = null, first = null, last = null, far = -Infinity, reach = 0, bend = 0;
    for (let f = 0; f <= n; f++) {
      p.pose(name, Math.min(length, f / FPS), true); const b = p.bounds(); low = Math.min(low, b.min * k); root.getWorldPosition(v); from ||= v.clone(); slide = Math.max(slide, Math.hypot(v.x - from.x, v.z - from.z) * k);
      const all = Object.values(p.bones).filter(o => o.isBone).flatMap(o => o.getWorldPosition(v).toArray()); if (!f) first = all; last = all; loose.forEach((o, i) => { if (!f) rest[i].copy(o.quaternion); else bend = Math.max(bend, q.copy(o.quaternion).angleTo(rest[i]) * 180 / Math.PI); });
      // How far forward the blow has got: the foremost paw or crown.
      const z = Math.max(...tips.map(o => { o.getWorldPosition(v); if (/^arm/.test(o.name)) v.add(new T.Vector3(0, 0.2, 0).applyQuaternion(o.getWorldQuaternion(q))); return v.z * k; })); if (z > far + 1e-4) { far = z; reach = f; }
    }
    const gap = Math.max(...first.map((x, i) => Math.abs(x - last[i]))) * k, c = entry.clips[name] || {}; rows.push({ name, frames: n, low, slide, gap, bend, reach, hit: c.hit });
    if (low < -SINK) wrong.push(`${name} sinks ${(-low * 100).toFixed(0)} cm into the street`); if (slide > SLIDE) wrong.push(`${name}: the root slides ${(slide * 100).toFixed(1)} cm`); if (gap > GAP && !c.once) wrong.push(`${name} does not come round: ${(gap * 100).toFixed(1)} cm apart`);
  }
  return { wrong, size, rows, tris: s.tris, joints: s.joints, influences: most, corners: p.mesh.geometry.attributes.position.count, made: p.made, feet: -p.lift, scale: p.scale, maps: ['map', 'roughnessMap', 'normalMap'].map(n => s.look[n] ? `${n} ${s.look[n].image.width}` : null).filter(Boolean), uv: s.meshes[0].geometry.attributes.uv1 ? 2 : 1, hull: p.hulls.length, generator: json.asset.generator };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), { ASSET_MANIFEST, fileFor } = await import('../src/assets.js'), entry = ASSET_MANIFEST[args.find(a => a.startsWith('--entry='))?.slice(8) || 'chr_bella'], file = args.find(a => !a.startsWith('--')) || fileURLToPath(new URL('../' + fileFor(entry, 'phone'), import.meta.url)), r = await examine(file, entry), cm = v => (v * 100).toFixed(1).padStart(6);
  console.log(`${file}\n${(r.size / 1024).toFixed(0)} KB, ${r.tris} triangles, ${r.corners} corners, ${r.joints} joints, at most ${r.influences} on one corner, ${r.maps?.join(', ')}, ${r.uv} UV set(s), ${r.hull ? 'ink hull left out' : 'no ink hull'}`);
  if (r.rows.length) { console.log(`made ${r.made.toFixed(3)} m tall with its lowest corner at ${cm(r.feet)} cm; stands ${entry.tall} m tall in the game (x${r.scale.toFixed(3)})\n\nclip              frames  lowest cm  root slide cm  ends off cm  loose joints turn  reaches furthest on`); for (const c of r.rows) console.log(`${c.name.padEnd(18)}${String(c.frames).padStart(5)}     ${cm(c.low)}         ${cm(c.slide)}       ${cm(c.gap)}         ${c.bend.toFixed(0).padStart(4)} deg          ${c.hit !== undefined ? `${c.reach}, hit ${c.hit}` : ''}`); }
  console.log(r.wrong.length ? '\nWRONG: ' + r.wrong.join('\n       ') : '\nall good'); process.exitCode = r.wrong.length ? 1 : 0;
}
