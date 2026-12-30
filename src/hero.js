// Bella as a finished model with a skeleton, behind ?bella=glb. Without that, nothing here does or fetches anything.
//
// The game always starts with the Bella from characters.js. The model loads behind the title screen, is checked, has its shaders built, and takes
// over outside a fight. If anything is wrong with it, or it is not there in 8 seconds, one line in the console says so and she plays on.
//
// view.js makes one of these and calls it. It never learns which Bella it is showing: it pushes the same poses to Troupe, which hands them on
// to whoever is its `actor`. The simulation stays in charge of time. Every frame sets each clip to the moment the game is at, so hit-stop, pause
// and replays stay exact, and the blow lands on the step the simulation says it does.
import * as T from 'three';
import { figure } from './mat-figure.js';
import { withLook } from './geom.js';
import { ASKED, BLOW, NODE, sway } from './actors.js';
import { ASSET_MANIFEST, wanted, loadModel, survey, hitAt } from './assets.js';

const { min, max, floor, sin } = Math, ENTRY = ASSET_MANIFEST.chr_bella;
const LIFE = 1.57;               // the scale view.js draws the built Bella at. The model is `tall` metres then, and follows when the view asks for more or less
const FADE = 0.08;               // seconds to pass from one clip to the next. Swings do not wait for it
const SPIN = { swipeR: 'crown_combo_1', swipeL: 'crown_combo_2', butt: 'crown_combo_3' };
const M = new T.Matrix4(), M2 = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), V = new T.Vector3(), FROM = new T.Vector3(), TO = new T.Vector3(), AHEAD = new T.Vector3();

// Which clip, and which moment of it. kind, t and x are what poseOf() was asked for; now is everything else that matters.
// Pure numbers, so tests can check the timing without a picture.
export function clipFor(kind, t, x, length, now = {}) {
  const frac = v => v - floor(v), at = (name, s) => [name, s, false];
  if (SPIN[kind]) {
    // From the first frame to the hit in exactly as long as the simulation takes, and the rest over what is left of the swing.
    const name = SPIN[kind], hit = hitAt(ENTRY.clips[name]), blow = BLOW[kind], end = length(name); return [name, x < blow ? x / blow * hit : hit + (x - blow) / (1 - blow) * (end - hit), true];
  }
  if (now.ouch < length('hit_react') && kind !== 'ride' && kind !== 'dizzy') return at('hit_react', now.ouch);
  if (kind === 'bark') { const hit = hitAt(ENTRY.clips.bark), age = now.bark ?? 0.1; return [ 'bark', age < 0.1 ? hit * (0.35 + 0.65 * age / 0.1) : min(length('bark'), hit + (age - 0.1) / 0.2 * (length('bark') - hit)), age < 0.05]; }
  if (kind === 'ride') return at('wheel_roll', t * 2 % length('wheel_roll'));
  if (kind === 'dizzy') return at('curl_up_recover', min(1, max(0, 1 - (now.curl ?? 1.1) / 2.2)) * length('curl_up_recover') * 0.999);
  if (kind === 'march' || kind === 'run') return at('run', frac(kind === 'march' ? t : t * 2) * length('run'));        // t counts beats: two steps to each
  if (now.show === 'dawn') { const v = length('victory') * 2, l = length('laugh') * 2, s = t % (v + l); return s < v ? at('victory', s % length('victory')) : at('laugh', (s - v) % length('laugh')); }
  if (now.show === 'window') return at('window_rest', t % length('window_rest'));
  const calm = length('idle') * 6, s = t % (calm + length('idle_look')); return s < calm ? at('idle', s % length('idle')) : at('idle_look', s - calm);
}

// One skinned shape out of all of a model's parts, so that she costs one draw and one shadow. A rigid part, like her crown, is hung from its joint.
export function weld(meshes) {
  const lead = meshes.find(m => m.isSkinnedMesh), { bones, boneInverses } = lead.skeleton, uv2 = meshes.every(m => m.geometry.attributes.uv1), out = { position: [], normal: [], uv: [], uv1: [], skinIndex: [], skinWeight: [] }, idx = [];
  for (const m of meshes) {
    const g = m.geometry, a = g.attributes, first = out.position.length / 3, own = m.isSkinnedMesh ? m.skeleton : null; let joint = -1;
    // From this part's own numbers into the lead's, which differ when a file is packed: each part is stretched to fill the same range.
    if (own) { const k = bones.indexOf(own.bones[0]); M.copy(boneInverses[k]).invert().multiply(own.boneInverses[0]); } else { let b = m; while (b && (joint = bones.indexOf(b)) < 0) b = b.parent; if (!b) throw Error(`${m.name} hangs from no joint`); M.copy(b.matrixWorld).invert().multiply(m.matrixWorld).premultiply(M2.copy(boneInverses[joint]).invert()); }
    const N = new T.Matrix3().getNormalMatrix(M);
    for (let i = 0; i < a.position.count; i++) {
      V.fromBufferAttribute(a.position, i).applyMatrix4(M); out.position.push(V.x, V.y, V.z); V.fromBufferAttribute(a.normal, i).applyMatrix3(N).normalize(); out.normal.push(V.x, V.y, V.z); out.uv.push(a.uv.getX(i), a.uv.getY(i)); if (uv2) out.uv1.push(a.uv1.getX(i), a.uv1.getY(i));
      for (let k = 0; k < 4; k++) { out.skinIndex.push(own ? bones.indexOf(own.bones[a.skinIndex.getComponent(i, k)]) : k ? 0 : joint); out.skinWeight.push(own ? a.skinWeight.getComponent(i, k) : k ? 0 : 1); }
    }
    for (let i = 0, n = (g.index || a.position).count; i < n; i++) idx.push(first + (g.index ? g.index.getX(i) : i));
  }
  const geo = new T.BufferGeometry(), set = (k, A, size) => geo.setAttribute(k, new T.BufferAttribute(new A(out[k]), size)); set('position', Float32Array, 3); set('normal', Float32Array, 3); set('uv', Float32Array, 2); if (uv2) set('uv1', Float32Array, 2); set('skinIndex', Uint8Array, 4); set('skinWeight', Float32Array, 4);
  geo.setIndex(idx); withLook(geo, 'plain', 1); geo.userData.dressed = true;
  const mesh = new T.SkinnedMesh(geo, lead.material); mesh.name = lead.name; mesh.bind(lead.skeleton, new T.Matrix4()); return mesh;
}

// The model as a player of clips: no scene, no camera, no game. tools/check-glb.mjs poses her with it too.
export class Puppet {
  constructor(gltf, entry = ENTRY) {
    const s = survey(gltf, entry), rig = gltf.scene; rig.updateMatrixWorld(true); this.entry = entry; this.rig = rig; this.group = new T.Group(); this.group.add(rig); this.bones = s.bones;
    const lead = s.meshes.find(m => m.isSkinnedMesh); this.mesh = weld(s.meshes); this.paint = s.look; this.hulls = []; lead.parent.add(this.mesh);
    rig.traverse(o => { if (o.isMesh && o !== this.mesh) this.hulls.push(o); }); for (const o of this.hulls) o.removeFromParent(); this.hulls = this.hulls.filter(o => entry.drop?.test(o.name) || entry.drop?.test(o.parent?.name || ''));
    // The mixer tells clips apart by id only, and tools/shots.mjs, where every roll of the dice is the same, gives them all one. So they get their names.
    this.mixer = new T.AnimationMixer(rig); this.clips = new Map(); for (const [name, clip] of s.clips) { clip.uuid = name; const a = this.mixer.clipAction(clip); a.play(); a.paused = true; a.weight = 0; this.clips.set(name, a); }
    this.length = n => this.clips.get(n).getClip().duration; this.now = null; this.unit = new T.Vector3().setFromMatrixScale(M.copy(this.mesh.skeleton.boneInverses[0])).x;
    // Her loose joints, in chains from the root of each to its tip. Every joint points along its own y, to where the next one sits; the last is as long as the one before it.
    let n = 0; this.chains = (entry.spring || []).map(({ bones, long = 0.2, ...spring }) => ({ spring, links: bones.map(b => this.bones[b]).filter(Boolean).map((o, i, l) => ({ o, long: l[i + 1]?.position.y || (i ? o.position.y : long), at: n++ * NODE, was: new T.Quaternion() })) })); this.nodes = new Float32Array(n * NODE); this.loose = false;
    // However tall it was made and wherever its feet are, it stands `tall` metres high on the ground.
    this.pose('idle', 0, true); const b = this.bounds(); this.scale = entry.tall / (b.max - b.min); this.lift = -b.min; rig.position.y += this.lift; rig.updateMatrixWorld(true); this.made = b.max - b.min;
  }
  // fade: how much of the way to go this time, from 0 to 1.
  pose(name, time, snap = false, fade = 1) {
    const to = this.clips.get(name), k = snap || !this.now ? 1 : fade, was = to.weight, is = min(1, was + k), left = was < 1 ? (1 - is) / (1 - was) : 0; for (const a of this.clips.values()) if (a !== to) a.weight = a.weight * left < 0.001 ? 0 : a.weight * left;
    to.weight = is; to.time = time; this.now = name; this.mixer.update(0);
  }
  // Cape, tail and bow follow the clip on springs. The clips already move all of them, so this only adds what a clip cannot know: that she has just turned, stopped or been
  // thrown. The mixer leaves a joint alone while its clip stands still, so what was added has to be taken off again before the next pose, or it would pile up.
  settle() { if (!this.loose) return; for (const { links } of this.chains) for (const { o, was } of links) o.quaternion.copy(was); this.loose = false; }
  swing(dt, t, snap) {
    AHEAD.setFromMatrixColumn(this.group.matrixWorld, 2).normalize(); this.loose = true;
    for (const { spring, links } of this.chains) for (const { o, long, at, was } of links) {
      was.copy(o.quaternion); FROM.setFromMatrixPosition(o.matrixWorld); TO.set(0, long, 0).applyMatrix4(o.matrixWorld); sway(this.nodes, at, FROM, TO, AHEAD, spring, dt, t, snap, Q2);
      o.parent.getWorldQuaternion(Q); o.quaternion.premultiply(Q).premultiply(Q2).premultiply(Q.invert()); o.updateMatrixWorld(true);
    }
  }
  // The lowest and the highest corner, in the model's own metres.
  bounds() {
    const m = this.mesh, p = m.geometry.attributes.position; let low = Infinity, high = -Infinity; this.group.updateMatrixWorld(true); m.skeleton.update();
    for (let i = 0; i < p.count; i++) { m.applyBoneTransform(i, V.fromBufferAttribute(p, i)); const y = V.applyMatrix4(m.matrixWorld).y; if (y < low) low = y; if (y > high) high = y; } return { min: low, max: high };
  }
}

export class Hero {
  constructor(view) { this.view = view; this.state = 'off'; this.mesh = null; this.ouch = 9; this.on = false; this.r = {}; this.clock = 0; if (wanted(ENTRY)) this.load(); }
  async load() {
    const { view } = this; this.state = 'loading';
    try {
      const p = this.puppet = new Puppet(await loadModel(ENTRY, { renderer: view.renderer, tier: view.tier.name })), { mesh, paint, group } = p, r = view.renderer;
      const { map, roughnessMap, normalMap, normalScale, side } = paint, m = this.paint = figure('bella', { vertexColors: false, map, roughnessMap, normalMap, normalScale, side, grain: p.unit * p.scale, fur: ENTRY.fur }); for (const t of this.maps = [map, roughnessMap, normalMap].filter(Boolean)) t.anisotropy = 4;
      mesh.material = m; mesh.castShadow = mesh.receiveShadow = mesh.userData.moves = true; mesh.frustumCulled = false; group.visible = false; view.scene.add(group); view.shadows.adopt(group);
      // The ink hull, if the page asks for ink and the file has one.
      if (!view.noHull) for (const h of p.hulls) { h.material = new T.MeshBasicMaterial({ color: 0x120a1c }); h.frustumCulled = false; mesh.parent.add(h); }
      // A shader is built for the picture it draws into.
      group.visible = true; r.setRenderTarget(view.post.target); const built = r[r.extensions.has('KHR_parallel_shader_compile') ? 'compileAsync' : 'compile'](group, view.camera, view.scene); r.setRenderTarget(null); group.visible = false; await built; this.mesh = group; this.state = 'ready';
    } catch (e) { this.state = 'failed'; this.puppet?.group.removeFromParent(); this.puppet = this.mesh = null; console.warn(`Bella's model is not used, the built-in Bella plays on: ${e.message || e}`); }
  }
  // Takes over from the built Bella. For one frame she is drawn far under the street as well, because a shadow's shader is only built once something throws that shadow.
  enter() { this.state = 'on'; this.fresh = 2; this.view.troupes[ENTRY.standIn].actor = this; }
  react(e) { if (e.type === 'ouch') this.ouch = 0; }
  // What Troupe passes on.
  begin() { this.on = false; }
  push(r, pose, tint) { this.on = true; Object.assign(this.r, { y: 0, sq: 1, flash: 0, pitch: 0, roll: 0 }, r); this.tint = tint; this.kind = ASKED.kind; this.t = ASKED.t; this.x = ASKED.x; }
  end() {}
  // After everyone has been pushed, before anything is drawn.
  frame(dt, sim) {
    if (this.state === 'ready' && !sim) this.enter(); if (this.state !== 'on') return; const { mesh: group, puppet: p, r, view } = this, b = sim?.bella; this.ouch += dt; if (b?.strike > 0) this.ouch = 9;
    if (this.fresh && !this.on) { this.fresh--; group.visible = true; group.position.set(view.look.x, -60, view.look.z); group.updateMatrixWorld(true); view.shadows.near.shadow.needsUpdate = true; return; }
    group.visible = this.on; if (!this.on) { this.away = true; return; } this.fresh = 0; this.clock += dt; p.settle();
    const [name, time, snap] = clipFor(this.kind, this.t, this.x, p.length, { ouch: this.ouch, curl: b?.curl, bark: b ? 1.4 - b.barkCool : undefined, show: view.mode === 'window' ? view.mood === 'dawn' ? 'dawn' : 'window' : null }); p.pose(name, time, snap, dt / FADE);
    // She turns with the step she is on; the clip does the rest of the turning, leaning and hopping. Only the wheel she rides lifts her.
    const yaw = b?.vy_ ?? r.yaw, k = p.scale * r.scale / LIFE, ride = this.kind === 'ride', sq = this.kind === 'dizzy' ? 1 : 1 + (r.sq - 1) * 0.6; group.position.set(r.x, ride ? r.y : 0, r.z); group.rotation.set(0, yaw, 0); group.scale.set(k / Math.sqrt(sq), k * sq, k / Math.sqrt(sq)); group.updateMatrixWorld(true);
    p.swing(dt, this.clock, this.away); this.away = false;
    this.paint.color.set(this.tint); this.paint.userData.uniforms.uHit.value = r.flash;
  }
  quality(step) {}
  newNight() { this.ouch = 9; if (this.state === 'ready') this.enter(); }
  restore() { if (this.state === 'on') this.fresh = 2; }           // three.js sends the shapes and pictures again by itself
  bytes() { let n = 0; for (const t of this.maps || []) if (this.puppet) for (const m of t.mipmaps?.length ? t.mipmaps : []) n += m.data.byteLength; return n; }
}
