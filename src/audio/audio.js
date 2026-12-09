// All sound is synthesised at runtime with WebAudio.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

const SONGS = {
  title:   { root: 50, scale: [0, 3, 5, 7, 10], prog: [0, 5, 3, 4], bpm: 66, pad: 'triangle', lead: 'sine', drums: false, bright: 0.6 },
  lowfall: { root: 53, scale: [0, 2, 3, 5, 7, 9, 10], prog: [0, 3, 4, 2], bpm: 84, pad: 'triangle', lead: 'triangle', drums: false, bright: 0.8 },
  quarry:  { root: 48, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 6, 4], bpm: 76, pad: 'sawtooth', lead: 'triangle', drums: true, bright: 0.45 },
  mills:   { root: 45, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 1, 5, 4], bpm: 96, pad: 'sawtooth', lead: 'square', drums: true, bright: 0.4 },
  heights: { root: 55, scale: [0, 2, 4, 7, 9], prog: [0, 3, 1, 4], bpm: 72, pad: 'sine', lead: 'sine', drums: false, bright: 1.0 },
  spire:   { root: 46, scale: [0, 1, 4, 5, 7, 8, 11], prog: [0, 1, 4, 5], bpm: 92, pad: 'sawtooth', lead: 'square', drums: true, bright: 0.5 },
  boss:    { root: 41, scale: [0, 1, 3, 5, 6, 8, 10], prog: [0, 1, 0, 6], bpm: 128, pad: 'sawtooth', lead: 'square', drums: true, bright: 0.6, intense: true },
  ending:  { root: 52, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 5, 3, 4], bpm: 70, pad: 'triangle', lead: 'sine', drums: false, bright: 1.0 },
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicVol = 0.6;
    this.sfxVol = 0.8;
    this.song = null;
    this.nextNoteTime = 0;
    this.step = 0;
    this.lastPlayed = {};
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxVol; this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol * 0.5; this.musicBus.connect(this.master);
    // reverb
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(2.8, 2.5);
    const vg = ctx.createGain(); vg.gain.value = 0.35;
    this.verb.connect(vg).connect(this.master);
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 2400;
    this.musicFilter.connect(this.musicBus);
    this.noiseBuf = this.makeNoise();
    this.timer = setInterval(() => this.schedule(), 50);
  }
  impulse(sec, decay) {
    const ctx = this.ctx, len = ctx.sampleRate * sec;
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  makeNoise() {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.1);
    this.sfxBus.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
  }
  setMuffled(on) {
    if (!this.ctx) return;
    this.musicFilter.frequency.setTargetAtTime(on ? 600 : 2400, this.ctx.currentTime, 0.2);
  }

  // ---- primitive voices ----------------------------------------------------
  tone({ f = 440, f2 = null, type = 'sine', t = 0, dur = 0.2, vol = 0.3, attack = 0.005, bus = null, verb = 0, filter = null, q = 1, detune = 0 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime + t;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, now);
    o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    let node = o;
    if (filter) {
      const bq = ctx.createBiquadFilter();
      bq.type = 'lowpass'; bq.frequency.value = filter; bq.Q.value = q;
      o.connect(bq); node = bq;
    }
    node.connect(g);
    g.connect(bus || this.sfxBus);
    if (verb) { const vg = ctx.createGain(); vg.gain.value = verb; g.connect(vg).connect(this.verb); }
    o.start(now); o.stop(now + dur + 0.05);
  }
  noise({ t = 0, dur = 0.3, vol = 0.3, f = 1200, f2 = null, type = 'lowpass', q = 1, verb = 0, bus = null }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime + t;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const bq = ctx.createBiquadFilter();
    bq.type = type; bq.frequency.setValueAtTime(f, now); bq.Q.value = q;
    if (f2) bq.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(bq).connect(g).connect(bus || this.sfxBus);
    if (verb) { const vg = ctx.createGain(); vg.gain.value = verb; g.connect(vg).connect(this.verb); }
    s.start(now, Math.random() * 0.5); s.stop(now + dur + 0.05);
  }
  throttle(key, sec) {
    const now = this.ctx ? this.ctx.currentTime : 0;
    if (this.lastPlayed[key] && now - this.lastPlayed[key] < sec) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  // ---- sound effects -------------------------------------------------------
  play(name, o = {}) {
    if (!this.ctx) return;
    switch (name) {
      case 'jump': this.tone({ f: 260 + (6 - Math.min(6, o.w || 3)) * 40, f2: 520, type: 'triangle', dur: 0.14, vol: 0.12 }); break;
      case 'land': {
        const m = Math.min(1, (o.mag || 5) / 20) * Math.min(2, (o.w || 3) / 3);
        if (m < 0.15) break;
        this.tone({ f: 120 - Math.min(60, (o.w || 3) * 5), f2: 45, type: 'sine', dur: 0.18 + m * 0.2, vol: 0.12 + m * 0.25 });
        this.noise({ dur: 0.12, vol: 0.05 + m * 0.1, f: 900 });
        break;
      }
      case 'impact': {
        if (!this.throttle('impact', 0.05)) break;
        const m = Math.min(1.5, (o.mag || 5) / 40);
        const w = o.w || 3;
        const base = o.kind === 'prop' ? 90 : 70;
        this.tone({ f: Math.max(35, base - w * 2), f2: 30, type: 'sine', dur: 0.2 + m * 0.3, vol: 0.1 + m * 0.3, verb: 0.2 });
        this.noise({ dur: 0.1 + m * 0.15, vol: 0.05 + m * 0.15, f: 700 - Math.min(500, w * 15) });
        break;
      }
      case 'siphon': {
        const k = o.w != null ? o.w : 3;
        this.tone({ f: 330 + Math.min(20, k) * 18, f2: 660 + k * 20, type: 'sine', dur: 0.16, vol: 0.13, verb: 0.3 });
        this.tone({ f: 990, type: 'triangle', dur: 0.08, vol: 0.05, t: 0.05 });
        break;
      }
      case 'infuse': {
        const k = o.w != null ? o.w : 3;
        this.tone({ f: 700 - Math.min(20, k) * 12, f2: 220, type: 'sine', dur: 0.2, vol: 0.14, verb: 0.3 });
        this.tone({ f: 110, type: 'triangle', dur: 0.15, vol: 0.08 });
        break;
      }
      case 'lighten': this.tone({ f: 500, f2: 1100, type: 'sine', dur: 0.25, vol: 0.12, verb: 0.4 }); this.tone({ f: 1500, type: 'sine', dur: 0.2, vol: 0.04, t: 0.08, verb: 0.5 }); break;
      case 'heavy': this.tone({ f: 300, f2: 90, type: 'triangle', dur: 0.25, vol: 0.16, verb: 0.2 }); this.tone({ f: 60, type: 'sine', dur: 0.3, vol: 0.12 }); break;
      case 'fail': if (this.throttle('fail', 0.15)) { this.tone({ f: 140, type: 'square', dur: 0.12, vol: 0.06, filter: 800 }); this.tone({ f: 120, type: 'square', dur: 0.12, vol: 0.06, t: 0.1, filter: 800 }); } break;
      case 'plateOn': this.tone({ f: 660, type: 'triangle', dur: 0.1, vol: 0.1 }); this.tone({ f: 990, type: 'triangle', dur: 0.18, vol: 0.08, t: 0.07, verb: 0.3 }); break;
      case 'plateOff': this.tone({ f: 500, f2: 330, type: 'triangle', dur: 0.15, vol: 0.07 }); break;
      case 'door': if (this.throttle('door', 0.2)) { this.noise({ dur: 0.7, vol: 0.12, f: 300, f2: 150, q: 3 }); this.tone({ f: 55, type: 'sawtooth', dur: 0.6, vol: 0.05, filter: 200 }); } break;
      case 'break': {
        const r = o.reinforced;
        this.noise({ dur: r ? 1.4 : 0.9, vol: r ? 0.5 : 0.35, f: 2500, f2: 200, verb: 0.5 });
        this.tone({ f: r ? 70 : 90, f2: 30, type: 'sine', dur: r ? 0.9 : 0.6, vol: 0.4 });
        for (let i = 0; i < 6; i++) this.tone({ f: 300 + Math.random() * 600, type: 'square', dur: 0.04, vol: 0.03, t: 0.05 + Math.random() * 0.4, filter: 1500 });
        break;
      }
      case 'death':
        this.tone({ f: 440, f2: 60, type: 'sawtooth', dur: 0.8, vol: 0.15, filter: 1200, verb: 0.4 });
        this.noise({ dur: 0.5, vol: 0.2, f: 1500, f2: 100 });
        break;
      case 'win':
        [0, 4, 7, 12, 16].forEach((n, i) => this.tone({ f: NOTE(72 + n), type: 'sine', dur: 0.8, vol: 0.08, t: i * 0.07, verb: 0.6 }));
        break;
      case 'pickup':
        [0, 7, 12, 19, 24].forEach((n, i) => this.tone({ f: NOTE(79 + n), type: 'triangle', dur: 0.3, vol: 0.06, t: i * 0.05, verb: 0.6 }));
        break;
      case 'shove': this.noise({ dur: 0.15, vol: 0.25, f: 1200 }); this.tone({ f: 150, f2: 60, type: 'square', dur: 0.15, vol: 0.1, filter: 600 }); break;
      case 'fire': if (this.throttle('fire', 0.05)) { this.tone({ f: 200, f2: 80, type: 'square', dur: 0.15, vol: 0.06, filter: 900 }); this.noise({ dur: 0.1, vol: 0.08, f: 2000 }); } break;
      case 'boltHit': this.tone({ f: 180, f2: 70, type: 'sine', dur: 0.25, vol: 0.18 }); this.tone({ f: 880, f2: 440, type: 'triangle', dur: 0.12, vol: 0.05 }); break;
      case 'drain': this.tone({ f: 800, f2: 200, type: 'sawtooth', dur: 0.4, vol: 0.06, filter: 1600, q: 6 }); break;
      case 'enemyDown': this.noise({ dur: 0.8, vol: 0.35, f: 1800, f2: 100, verb: 0.4 }); this.tone({ f: 120, f2: 30, type: 'sine', dur: 0.6, vol: 0.3 }); break;
      case 'message': this.tone({ f: 880, type: 'sine', dur: 0.08, vol: 0.06 }); this.tone({ f: 1320, type: 'sine', dur: 0.1, vol: 0.05, t: 0.06 }); break;
      case 'type': if (this.throttle('type', 0.035)) this.tone({ f: 600 + Math.random() * 200, type: 'square', dur: 0.02, vol: 0.015, filter: 2000 }); break;
      case 'uiMove': this.tone({ f: 700, type: 'triangle', dur: 0.05, vol: 0.05 }); break;
      case 'uiSelect': this.tone({ f: 523, type: 'triangle', dur: 0.08, vol: 0.08 }); this.tone({ f: 784, type: 'triangle', dur: 0.12, vol: 0.07, t: 0.06 }); break;
      case 'zone': if (this.throttle('zone', 0.3)) this.tone({ f: 90, f2: 180, type: 'sawtooth', dur: 0.5, vol: 0.06, filter: 500, q: 8 }); break;
      case 'respawn': this.tone({ f: 330, f2: 990, type: 'sine', dur: 0.35, vol: 0.07, verb: 0.6 }); this.tone({ f: 1320, type: 'sine', dur: 0.2, vol: 0.03, t: 0.15, verb: 0.7 }); break;
      case 'tooHeavy': if (this.throttle('tooHeavy', 0.4)) this.tone({ f: 90, type: 'sine', dur: 0.2, vol: 0.12 }); break;
      case 'beamTilt': if (this.throttle('beam', 0.4)) { this.tone({ f: 70, type: 'triangle', dur: 0.4, vol: 0.15 }); this.noise({ dur: 0.3, vol: 0.08, f: 400 }); } break;
      case 'throatBurst':
        this.noise({ dur: 1.4, vol: 0.4, f: 1400, f2: 80, verb: 0.6 });
        this.tone({ f: 110, f2: 30, type: 'sawtooth', dur: 1.2, vol: 0.18, filter: 700 });
        [0, 4, 7].forEach((n, i) => this.tone({ f: NOTE(57 + n + (o.core ? 12 : 0)), type: 'triangle', dur: 1.2, vol: 0.06, t: 0.15 + i * 0.09, verb: 0.8 }));
        break;
      case 'bossDown':
        this.noise({ dur: 3.5, vol: 0.45, f: 900, f2: 40, verb: 0.8 });
        this.tone({ f: 80, f2: 20, type: 'sine', dur: 3.5, vol: 0.4 });
        [0, 7, 12, 16, 19].forEach((n, i) => this.tone({ f: NOTE(48 + n), type: 'triangle', dur: 3.5, vol: 0.06, t: 0.8 + i * 0.25, verb: 0.9 }));
        break;
      case 'quake': this.noise({ dur: 1.6, vol: 0.3, f: 200, f2: 60, verb: 0.5 }); this.tone({ f: 40, type: 'sine', dur: 1.5, vol: 0.35 }); break;
      case 'chapter': [0, 7, 12].forEach((n, i) => this.tone({ f: NOTE(55 + n), type: 'triangle', dur: 2.5, vol: 0.08, t: i * 0.2, verb: 0.8 })); break;
    }
  }
  handleEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'transfer': this.play(e.mode, e); break;
        case 'fail': this.play('fail'); break;
        case 'jump': this.play('jump', e); break;
        case 'land': this.play('land', e); break;
        case 'impact': this.play('impact', e); break;
        case 'plateOn': this.play('plateOn'); break;
        case 'plateOff': this.play('plateOff'); break;
        case 'doorOpen': case 'doorClose': this.play('door'); break;
        case 'break': this.play('break', e); break;
        case 'death': this.play('death'); break;
        case 'spawn': if (e.respawn) this.play('respawn'); break;
        case 'win': this.play('win'); break;
        case 'pickup': this.play('pickup'); break;
        case 'shove': this.play('shove'); break;
        case 'fire': this.play('fire'); break;
        case 'boltHit': this.play('boltHit'); break;
        case 'drain': this.play('drain'); break;
        case 'enemyDown': this.play('enemyDown'); break;
        case 'zoneOn': this.play('zone'); break;
        case 'throatBurst': this.play('throatBurst', e); break;
        case 'bossDown': this.play('bossDown', e); break;
        case 'respawn': this.tone({ f: 330, f2: 990, type: 'sine', dur: 0.35, vol: 0.07, verb: 0.6 }); this.tone({ f: 1320, type: 'sine', dur: 0.2, vol: 0.03, t: 0.15, verb: 0.7 }); break;
      case 'tooHeavy': this.play('tooHeavy'); break;
        case 'beamTilt': this.play('beamTilt'); break;
        case 'gravityQuake': this.play('quake'); break;
      }
    }
  }

  // ---- generative music ----------------------------------------------------
  playSong(name) {
    if (this.songName === name) return;
    this.songName = name;
    this.song = SONGS[name] || null;
    this.step = 0;
    if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.1;
  }
  schedule() {
    if (!this.ctx || !this.song || this.musicVol <= 0.001) { if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.1; return; }
    const s = this.song;
    const spb = 60 / s.bpm / 2; // eighth notes
    while (this.nextNoteTime < this.ctx.currentTime + 0.3) {
      this.playStep(s, this.step, this.nextNoteTime - this.ctx.currentTime, spb);
      this.nextNoteTime += spb;
      this.step++;
    }
  }
  scaleNote(s, deg, oct = 0) {
    const n = s.scale.length;
    const o = Math.floor(deg / n);
    const d = ((deg % n) + n) % n;
    return s.root + s.scale[d] + 12 * (o + oct);
  }
  playStep(s, step, t, spb) {
    const bus = this.musicFilter;
    const bar = Math.floor(step / 16);
    const chord = s.prog[bar % s.prog.length];
    const inBar = step % 16;
    if (inBar === 0) {
      for (const d of [0, 2, 4]) {
        const n = this.scaleNote(s, chord + d, 0);
        this.tone({ f: NOTE(n), type: s.pad, dur: spb * 16, vol: 0.035, attack: 0.8, t, bus, filter: 900 + s.bright * 900, detune: (d - 2) * 4 });
        this.tone({ f: NOTE(n), type: 'sine', dur: spb * 16, vol: 0.03, attack: 1.2, t, bus, detune: 7 });
      }
      this.tone({ f: NOTE(this.scaleNote(s, chord, -1)), type: 'sine', dur: spb * 8, vol: 0.09, attack: 0.05, t, bus });
    }
    if (inBar === 8) this.tone({ f: NOTE(this.scaleNote(s, chord, -1)), type: 'sine', dur: spb * 8, vol: 0.07, attack: 0.05, t, bus });
    // arpeggio / melody: sparse and seeded by step so it repeats with variation
    const h = Math.sin(step * 12.9898 + bar * 7.13) * 43758.5453;
    const r = h - Math.floor(h);
    const density = s.intense ? 0.8 : 0.42;
    if (r < density && (inBar % 2 === 0 || s.intense)) {
      const deg = chord + [0, 2, 4, 7, 4, 2][(step + bar) % 6] + (r < 0.1 ? 1 : 0);
      this.tone({ f: NOTE(this.scaleNote(s, deg, 1)), type: s.lead, dur: spb * 1.8, vol: 0.035, attack: 0.01, t, bus, filter: 1500 + s.bright * 2000, verb: 0.5 });
    }
    if (s.drums) {
      if (inBar % 8 === 0) this.tone({ f: 120, f2: 40, type: 'sine', dur: 0.3, vol: 0.18, t, bus });
      if (s.intense && inBar % 4 === 2) this.tone({ f: 100, f2: 40, type: 'sine', dur: 0.2, vol: 0.12, t, bus });
      if (inBar % 8 === 4) this.noise({ t, dur: 0.18, vol: 0.06, f: 1800, type: 'bandpass', q: 0.8, bus });
      if (inBar % 2 === 1) this.noise({ t, dur: 0.04, vol: s.intense ? 0.03 : 0.015, f: 7000, type: 'highpass', bus });
    }
  }
}
