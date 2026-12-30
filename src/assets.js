// Finished models: what there is, how to load one, and what it has to pass before it may take a character's part.
// Nothing here is fetched unless the page asks for it (?bella=glb), so everyone else downloads neither a model nor the decoders.
//
// Two kinds of file work, and which one it is can be seen from the file itself:
//   swatches   a small picture of flat colours on the first UV set, openness, roughness and metal packed in a second picture on the second one,
//              and often an ink hull, which is left out unless the page asks for ink
//   painted    one UV set with colour, the same packed picture and a normal map, up to 2048 pixels, and no hull
// Joints may sit anywhere and the model may be any height: hero.js measures it and scales it to `tall`.

const FPS = 30;
export const ASSET_MANIFEST = {
  chr_bella: {
    url: 'assets/models/chr_bella.glb',            // or { phone: '...', desktop: '..._hero.glb' }, one for each tier in tiers.js
    kind: 'skinned', flag: 'bella', standIn: 'bella',      // on with ?bella=glb; the stand-in from characters.js plays on if anything goes wrong
    tall: 2.24,                                    // metres in the game, from her feet to the tips of her crown
    fur: [1.7, 1.5, 2.3],                          // v3's fur is neutral grey, and this gives it the violet of the approved sheet. Leave it out for a painted model, whose fur has its colour
    drop: /_outline$/,                             // the ink hull
    attach: ['attach_crown'],
// Her clips already move cape, tail and bow, so these springs are stiff and may only add a little. See SPRINGS in actors.js. long: metres in the file, for a joint on its own
    spring: [
      { bones: ['cape_C1', 'cape_C2'], pull: 170, rest: 7, air: 2.4, flap: 0.5, most: 0.2, fore: 0.04 }, { bones: ['cape_L'], long: 0.3, pull: 190, rest: 8, air: 1.8, flap: 0.4, most: 0.13, fore: 0.04 }, { bones: ['cape_R'], long: 0.3, pull: 190, rest: 8, air: 1.8, flap: 0.4, most: 0.13, fore: 0.04 },
      { bones: ['tail_1', 'tail_2', 'tail_3'], pull: 140, rest: 6, air: 1.6, flap: 0.3, most: 0.17, fore: 9 }, { bones: ['bow'], long: 0.12, pull: 260, rest: 9, air: 1, flap: 0, most: 0.12, fore: 9 },
    ],
    // hit: the frame, 30 a second, on which the blow lands or the bark peaks. once: does not come round to where it began.
    clips: {
      idle: {}, idle_look: {}, run: {}, crown_combo_1: { hit: 5 }, crown_combo_2: { hit: 5 }, crown_combo_3: { hit: 8 }, bark: { hit: 12 }, wheel_roll: {}, slumber_lie: {}, slumber_spring: { once: true },
      pom_storm_call: {}, hit_react: {}, curl_up_recover: {}, laugh: {}, window_rest: {}, victory: {},
    },
    limits: { tris: 15000, joints: 40, influences: 4, texture: 2048 },
  },
};

// The file for one tier. A model with only one file gives everybody that.
export const fileFor = (entry, tier) => typeof entry.url === 'string' ? entry.url : entry.url[tier] || entry.url.phone || Object.values(entry.url)[0];
// Did the page ask for this model?
export const wanted = (entry, search = globalThis.location?.search || '') => new URLSearchParams(search).get(entry.flag) === 'glb';
export const hitAt = clip => (clip.hit ?? 0) / FPS;

// Everything about a loaded file that can be seen without posing it. Returns { meshes, joints, tris, look, bones, clips }.
export function survey(gltf, entry) {
  const meshes = [], bones = {}, joints = new Set(); let tris = 0, look = null;
  gltf.scene.traverse(o => { if (o.isBone || !o.isMesh) bones[o.name] = o; if (!o.isMesh || entry.drop?.test(o.name) || entry.drop?.test(o.parent?.name || '')) return; meshes.push(o); tris += (o.geometry.index || o.geometry.attributes.position).count / 3; for (const b of o.skeleton?.bones || []) joints.add(b); look ||= o.material; });
  return { meshes, joints: joints.size, tris, look, bones, clips: new Map(gltf.animations.map(c => [c.name, c])) };
}
// The quick checks, run on every load. Returns what is wrong, in words. tools/check-glb.mjs runs these too, and then poses every frame.
export function faults(gltf, entry) {
  const s = survey(gltf, entry), out = [], L = entry.limits; if (!s.meshes.length) return ['no mesh in it'];
  for (const n of Object.keys(entry.clips)) if (!s.clips.has(n)) out.push(`no clip ${n}`); for (const n of entry.attach) if (!s.bones[n]) out.push(`no attach point ${n}`);
  if (entry.kind === 'skinned' && !s.meshes.some(m => m.isSkinnedMesh)) out.push('no skeleton'); if (s.tris > L.tris) out.push(`${s.tris} triangles, over ${L.tris}`); if (s.joints > L.joints) out.push(`${s.joints} joints, over ${L.joints}`);
  for (const k of ['map', 'roughnessMap', 'normalMap']) { const i = s.look[k]?.image; if (i && max(i.width, i.height) > L.texture) out.push(`${k} is ${i.width} x ${i.height}`); } if (!s.look.map) out.push('no colour picture'); return out;
}
const { max } = Math;

// Fetches, decodes and checks a model. Rejects if any of that fails or it takes longer than `patience` milliseconds.
export async function loadModel(entry, { renderer, tier = 'phone', patience = 8000 }) {
  let ktx2 = null, clock = 0; const late = new Promise((_, no) => { clock = setTimeout(() => no(Error(`not there after ${patience / 1000} s`)), patience); });
  const work = async () => {
    // First the file itself: a whole GLB says how long it is. The loader would fill the console with a line for every picture it cannot find in half a file.
    const url = fileFor(entry, tier), got = await fetch(url); if (!got.ok) throw Error(`${url} is not there (${got.status})`); const data = await got.arrayBuffer(), head = new DataView(data); if (data.byteLength < 20 || head.getUint32(0, true) !== 0x46546c67 || head.getUint32(8, true) !== data.byteLength) throw Error(`${url} is not a whole model`);
    const [{ GLTFLoader }, { KTX2Loader }, { MeshoptDecoder }] = await Promise.all([import('../vendor/addons/loaders/GLTFLoader.js'), import('../vendor/addons/loaders/KTX2Loader.js'), import('../vendor/addons/libs/meshopt_decoder.module.js')]);
    ktx2 = new KTX2Loader().setWorkerLimit(2).detectSupport(renderer); const gltf = await new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder).parseAsync(data, ''), wrong = faults(gltf, entry); if (wrong.length) throw Error(wrong.join(', ')); return gltf;
  };
  try { return await Promise.race([work(), late]); } finally { clearTimeout(clock); ktx2?.dispose(); }          // its workers are only needed once
}
