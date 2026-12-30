// Recorded voices and sound effects (ElevenLabs), played beside the synthesized band in audio.js.
// Voices: at most VOICES_AT_ONCE speaking at the same time; a new line waits in a short queue, and stale lines are dropped.
// Effects: at most SFX_AT_ONCE recorded effects at once, and the same effect never restarts within its cooldown.

export const VOICES_AT_ONCE = 2;
export const SFX_AT_ONCE = 4;
const DIR = 'assets/audio/';

export const CLIPS = [
  'voice_bella_attack1', 'voice_bella_attack2', 'voice_bella_attack3', 'voice_bella_attack4', 'voice_bella_bark', 'voice_bella_roll', 'voice_bella_victory1', 'voice_bella_victory2',
  'voice_indy_now', 'voice_indy_line2', 'voice_indy_line3', 'voice_indy_line4', 'voice_indy_line5',
  'voice_tommy_gate', 'voice_tommy_main', 'voice_tommy_alley', 'voice_tommy_court', 'voice_tommy_cellar', 'voice_tommy_wheel', 'voice_tommy_chonk',
  'voice_bama_rescue1', 'voice_bama_rescue2', 'voice_bama_rescue3',
  'voice_daisy_taunt1', 'voice_daisy_taunt2', 'voice_daisy_reply1', 'voice_daisy_reply2',
  'voice_narrator_intro1', 'voice_narrator_intro2', 'voice_narrator_dawn1', 'voice_narrator_dawn2',
  'sfx_paw_whoosh', 'sfx_crown_clang', 'sfx_bark_boom', 'sfx_net_snap', 'sfx_cheese_splat', 'sfx_gouda_boom', 'sfx_court_gears',
  'sfx_cat_hiss', 'sfx_cat_yowl', 'sfx_cat_caught', 'sfx_radar_ping', 'sfx_pom_yips', 'sfx_dawn_bell',
];

// Sir Tommy's lookout calls name a place; pick the matching recorded line.
export function tommyLine(text = '') {
  const t = text.toLowerCase();
  if (t.includes('great wheel')) return 'voice_tommy_wheel';
  if (t.includes('chonk')) return 'voice_tommy_chonk';
  if (t.includes('cellar')) return 'voice_tommy_cellar';
  if (t.includes('alley')) return 'voice_tommy_alley';
  if (t.includes('court')) return 'voice_tommy_court';
  if (t.includes('main street')) return 'voice_tommy_main';
  if (t.includes('gate')) return 'voice_tommy_gate';
  return null;
}

const pick = a => a[Math.floor(Math.random() * a.length)];

export class Samples {
  constructor(audio) {
    this.audio = audio; this.buf = {}; this.loading = null; this.voices = []; this.sfx = []; this.queue = []; this.lastSfx = {}; this.cool = {}; this.played = [];
  }
  get ctx() { return this.audio.ctx; }
  load() {
    if (this.loading || !this.ctx) return this.loading;
    this.loading = Promise.all(CLIPS.map(async n => {
      try {
        const r = await fetch(DIR + n + '.mp3'); if (!r.ok) return;
        this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer());
      } catch { /* a missing clip just stays silent */ }
    }));
    return this.loading;
  }
  now() { return this.ctx ? this.ctx.currentTime : 0; }
  prune() { const t = this.now(); this.voices = this.voices.filter(v => v.end > t); this.sfx = this.sfx.filter(v => v.end > t); }

  start(n, { gain = 1, pan = 0, voice = false } = {}) {
    const b = this.buf[n], c = this.ctx; if (!b || !c || this.audio.muted) return false;
    const src = c.createBufferSource(); src.buffer = b;
    const g = c.createGain(); g.gain.value = gain;
    let tail = g;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); tail = p; }
    src.connect(g); tail.connect(this.audio.out || c.destination);
    const t = c.currentTime; src.start(t);
    const rec = { n, src, g, end: t + b.duration };
    (voice ? this.voices : this.sfx).push(rec);
    this.played.push(n); if (this.played.length > 60) this.played.shift();
    src.onended = () => { try { g.disconnect(); tail.disconnect(); } catch { /* gone */ } };
    return true;
  }

  // A spoken line. pri 2 lines (narrator, dawn) may wait longer in the queue.
  say(n, { pri = 1, gain = 1, maxWait = 4 } = {}) {
    if (!n || !this.ctx) return false;
    this.load(); this.prune();
    if (this.voices.length < VOICES_AT_ONCE && !this.queue.length) return this.start(n, { gain, voice: true });
    if (this.queue.length >= 2) { if (pri < 2) return false; this.queue.shift(); }
    this.queue.push({ n, pri, gain, until: this.now() + maxWait + (pri >= 2 ? 4 : 0) });
    return true;
  }
  effect(n, { gain = 0.8, pan = 0, cooldown = 0.12 } = {}) {
    if (!n || !this.ctx) return false;
    this.load(); this.prune();
    const t = this.now();
    if (this.lastSfx[n] !== undefined && t - this.lastSfx[n] < cooldown) return false;
    if (this.sfx.length >= SFX_AT_ONCE) return false;
    this.lastSfx[n] = t;
    return this.start(n, { gain, pan });
  }
  // Call often (once a frame is fine): start queued lines when a slot frees up.
  tick() {
    if (!this.ctx) return;
    this.prune();
    while (this.queue.length && this.voices.length < VOICES_AT_ONCE) {
      const q = this.queue.shift();
      if (q.until < this.now()) continue;
      this.start(q.n, { gain: q.gain, voice: true });
    }
  }
  hushVoices() { for (const v of this.voices) { try { v.src.stop(); } catch { /* over */ } } this.voices.length = 0; this.queue.length = 0; }
  mute(m) { if (m) { this.hushVoices(); for (const s of this.sfx) { try { s.src.stop(); } catch { /* over */ } } this.sfx.length = 0; } }

  // Simulation events, from main.js handle().
  event(e, night = 0) {
    const t = this.now();
    const once = (k, gap) => { if (this.cool[k] !== undefined && t - this.cool[k] < gap) return false; this.cool[k] = t; return true; };
    switch (e.type) {
      case 'swing': this.effect('sfx_paw_whoosh', { gain: 0.7 }); break;
      case 'strike':
        if (e.third) { this.effect('sfx_crown_clang', { gain: 0.8 }); if (once('bella', 7)) this.say(pick(['voice_bella_attack3', 'voice_bella_attack4'])); }
        else if (e.n) { if (once('bella', 7) && Math.random() < 0.6) this.say(pick(['voice_bella_attack1', 'voice_bella_attack2'])); }
        break;
      case 'bark': this.effect('sfx_bark_boom', { gain: 0.9 }); if (once('barkline', 12)) this.say('voice_bella_bark'); break;
      case 'roll': if (once('rollline', 12)) this.say('voice_bella_roll'); break;
      case 'net': this.effect('sfx_net_snap', { gain: 0.8 }); this.effect('sfx_cat_caught', { gain: 0.6, cooldown: 0.6 }); break;
      case 'land': if (!e.soft) this.effect('sfx_cheese_splat', { gain: 0.6, cooldown: 0.25 }); break;
      case 'shot': this.effect('sfx_gouda_boom', { gain: 0.9, cooldown: 0.3 }); break;
      case 'launch': if (!e.soft) this.effect('sfx_cat_yowl', { gain: 0.5, cooldown: 0.5 }); break;
      case 'warn': this.effect('sfx_cat_hiss', { gain: 0.6, cooldown: 1.5 }); break;
      case 'turn': this.effect('sfx_court_gears', { gain: 0.9, cooldown: 2 }); break;
      case 'now': this.say('voice_indy_now', { pri: 2 }); break;
      case 'squad': this.effect('sfx_pom_yips', { gain: 0.6 }); break;
      case 'call': { const n = tommyLine(e.text); if (n && once('tommy', 6)) this.say(n); break; }
      case 'won':
        this.effect('sfx_dawn_bell', { gain: 0.8 });
        this.say(pick(['voice_bella_victory1', 'voice_bella_victory2']), { pri: 2 });
        setTimeout(() => this.say('voice_narrator_dawn1', { pri: 2 }), 2200);
        if (Math.random() < 0.5) setTimeout(() => this.say(pick(['voice_bama_rescue1', 'voice_bama_rescue2', 'voice_bama_rescue3']), { pri: 1 }), 7000);
        break;
      case 'lost': this.say('voice_narrator_dawn2', { pri: 2 }); break;
      case 'sunrise': break;
    }
  }
  nightStart(night) { this.hushVoices(); this.say(night === 0 ? 'voice_narrator_intro1' : 'voice_narrator_intro2', { pri: 2, maxWait: 6 }); }
  daisyReply(night) { this.say(night === 0 ? 'voice_daisy_reply1' : pick(['voice_daisy_reply2', 'voice_daisy_taunt1', 'voice_daisy_taunt2']), { pri: 2 }); }
  state() { this.prune(); return { loaded: Object.keys(this.buf).length, voices: this.voices.length, queued: this.queue.length, sfx: this.sfx.length, played: this.played.slice(-20) }; }
}
