// Sound: recorded CC0 effects (embedded in the bundle) and licensed music
// tracks streamed from audio/music/. See CREDITS.md for sources and licences.
import SFX from './sfx-data.js';

// Each game sound maps to one or more samples; variants are picked at random.
const SOUNDS = {
  step: { s: ['step1', 'step2', 'step3', 'step4'], vol: 0.22, pitch: 0.08 },
  jump: { s: ['jump'], vol: 0.35, pitch: 0.1 },
  land: { s: ['land'], vol: 0.4, pitch: 0.1 },
  landHeavy: { s: ['landHeavy'], vol: 0.6, pitch: 0.08 },
  impact: { s: ['hit1', 'hit2', 'hit3'], vol: 0.5, pitch: 0.12 },
  impactMetal: { s: ['hitMetal'], vol: 0.45, pitch: 0.1 },
  siphon: { s: ['siphon'], vol: 0.28, pitch: 0.04 },
  infuse: { s: ['infuse'], vol: 0.28, pitch: 0.04 },
  lighten: { s: ['lighten'], vol: 0.3 },
  heavy: { s: ['heavy'], vol: 0.35 },
  fail: { s: ['fail'], vol: 0.35 },
  plateOn: { s: ['plateOn'], vol: 0.45 },
  plateOff: { s: ['plateOff'], vol: 0.3 },
  doorOpen: { s: ['doorOpen'], vol: 0.45 },
  doorClose: { s: ['doorClose'], vol: 0.45 },
  break: { s: ['break1', 'break2'], vol: 0.7, pitch: 0.06 },
  breakBig: { s: ['breakBig'], vol: 0.7 },
  glass: { s: ['glass'], vol: 0.5 },
  death: { s: ['death'], vol: 0.55 },
  win: { s: ['win'], vol: 0.5 },
  pickup: { s: ['pickup'], vol: 0.5 },
  shove: { s: ['shove'], vol: 0.5 },
  fire: { s: ['fire'], vol: 0.3, pitch: 0.1 },
  boltHit: { s: ['boltHit'], vol: 0.45 },
  drain: { s: ['drain'], vol: 0.3 },
  enemyDown: { s: ['enemyDown'], vol: 0.55 },
  message: { s: ['message'], vol: 0.35 },
  type: { s: ['type'], vol: 0.08, pitch: 0.15 },
  uiMove: { s: ['uiMove'], vol: 0.3 },
  uiSelect: { s: ['uiSelect'], vol: 0.4 },
  uiBack: { s: ['uiBack'], vol: 0.35 },
  zone: { s: ['zone'], vol: 0.25 },
  respawn: { s: ['respawn'], vol: 0.3 },
  tooHeavy: { s: ['tooHeavy'], vol: 0.4 },
  beamTilt: { s: ['creak1', 'creak2'], vol: 0.55, pitch: 0.1 },
  quake: { s: ['quake'], vol: 0.6 },
  throatBurst: { s: ['burst'], vol: 0.7 },
  bossDown: { s: ['bossDown', 'breakBig'], vol: 0.8, all: true },
  chapter: { s: ['stinger'], vol: 0.4 },
};

const MUSIC = {
  title: 'title', lowfall: 'lowfall', quarry: 'quarry', mills: 'mills', heights: 'heights',
  spire: 'spire', boss: 'boss', ending: 'ending', cutscene: 'cutscene',
};

function b64ToBuffer(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicVol = 0.6;
    this.sfxVol = 0.8;
    this.buffers = {};
    this.lastPlayed = {};
    this.songName = null;
    this.tracks = []; // { el, name, target }
    this.duck = 1;
    this.musicBase = 'audio/music/';
    this.blobUrls = {};
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); this.startPending(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.ratio.value = 3;
      this.master.connect(comp).connect(ctx.destination);
      this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxVol; this.sfxBus.connect(this.master);
      for (const k in SFX) {
        try {
          const p = ctx.decodeAudioData(b64ToBuffer(SFX[k]), (b) => { this.buffers[k] = b; }, () => {});
          if (p && p.catch) p.catch(() => {});
        } catch (e) { /* undecodable sample: stay silent */ }
      }
    }
    this.unlocked = true;
    this.startPending();
    if (!this.fadeTimer) this.fadeTimer = setInterval(() => this.updateFades(0.05), 50);
  }
  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
  }
  // Pause menus and story screens push the music down rather than filtering it.
  setMuffled(on) { this.duck = on ? 0.4 : 1; }

  throttle(key, sec) {
    const now = performance.now() / 1000;
    if (this.lastPlayed[key] && now - this.lastPlayed[key] < sec) return false;
    this.lastPlayed[key] = now;
    return true;
  }
  sample(name, vol = 1, rate = 1, delay = 0) {
    const ctx = this.ctx, b = this.buffers[name];
    if (!ctx || !b) return;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    s.connect(g).connect(this.sfxBus);
    s.start(ctx.currentTime + delay);
  }
  // Play a named game sound. o.mag scales impacts; o.w lowers pitch for heavy things.
  play(name, o = {}) {
    const d = SOUNDS[name];
    if (!d || !this.ctx) return;
    let vol = d.vol * (o.vol != null ? o.vol : 1);
    let rate = 1 + (d.pitch ? (Math.random() * 2 - 1) * d.pitch : 0);
    if (o.w != null) rate *= Math.max(0.6, Math.min(1.35, 1.25 - o.w * 0.05));
    if (d.all) { d.s.forEach((k, i) => this.sample(k, vol, rate, i * 0.15)); return; }
    this.sample(d.s[Math.floor(Math.random() * d.s.length)], vol, rate);
  }
  handleEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'transfer': if (this.throttle('xfer', 0.06)) this.play(e.mode, { w: e.mode === 'siphon' || e.mode === 'infuse' ? null : e.w }); break;
        case 'fail': if (this.throttle('fail', 0.25)) this.play('fail'); break;
        case 'jump': this.play('jump', { w: e.w }); break;
        case 'land': {
          const heavy = (e.w || 0) >= 6 || e.mag > 40;
          this.play(heavy ? 'landHeavy' : 'land', { vol: Math.min(1.2, 0.4 + (e.mag || 10) / 40), w: e.w });
          break;
        }
        case 'impact':
          if (this.throttle('impact' + e.id, 0.1)) this.play(e.kind === 'drone' || e.kind === 'warden' ? 'impactMetal' : 'impact', { vol: Math.min(1.3, 0.25 + e.mag / 50), w: e.w });
          break;
        case 'plateOn': this.play('plateOn'); break;
        case 'plateOff': this.play('plateOff'); break;
        case 'doorOpen': if (this.throttle('door', 0.15)) this.play('doorOpen'); break;
        case 'doorClose': if (this.throttle('door', 0.15)) this.play('doorClose'); break;
        case 'break': this.play('break'); if (e.reinforced) this.play('breakBig', { vol: 0.8 }); break;
        case 'death': this.play('death'); break;
        case 'spawn': if (e.respawn) this.play('respawn'); break;
        case 'win': this.play('win'); break;
        case 'pickup': this.play('pickup'); break;
        case 'shove': this.play('shove'); break;
        case 'fire': if (this.throttle('fire', 0.05)) this.play('fire'); break;
        case 'boltHit': this.play('boltHit'); break;
        case 'drain': this.play('drain'); break;
        case 'enemyDown': this.play('enemyDown'); break;
        case 'zoneOn': if (this.throttle('zone', 0.3)) this.play('zone'); break;
        case 'throatBurst': this.play('throatBurst'); break;
        case 'bossDown': this.play('bossDown'); break;
        case 'tooHeavy': if (this.throttle('tooHeavy', 0.4)) this.play('tooHeavy'); break;
        case 'beamTilt': if (this.throttle('beam', 0.6)) this.play('beamTilt'); break;
        case 'gravityQuake': this.play('quake'); break;
        case 'message': this.play('message'); break;
      }
    }
  }
  // Footsteps are driven by the game loop from the player's stride.
  footstep(w) { this.play('step', { w, vol: Math.min(1.6, 0.6 + w * 0.1) }); }

  // ---- music ---------------------------------------------------------------
  // Tracks play through <audio> elements (works from file:// too) and crossfade.
  playSong(name) {
    if (!MUSIC[name] || this.songName === name) return;
    this.songName = name;
    for (const t of this.tracks) t.target = 0;
    const el = new window.Audio();
    el.loop = name !== 'ending';
    el.preload = 'auto';
    el.volume = 0;
    const url = this.musicBase + MUSIC[name] + '.mp3';
    const track = { el, name, target: 1, vol: 0, started: false };
    this.tracks.push(track);
    this.resolveUrl(url).then((u) => { el.src = u; if (this.unlocked) this.startTrack(track); });
  }
  // Prefer a blob URL from fetch (needed where the page may only play blob media);
  // fall back to the plain path (file://, where fetch is not allowed).
  resolveUrl(url) {
    if (this.blobUrls[url]) return Promise.resolve(this.blobUrls[url]);
    if (typeof fetch !== 'function' || location.protocol === 'file:') return Promise.resolve(url);
    return fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('http ' + r.status))))
      .then((b) => (this.blobUrls[url] = URL.createObjectURL(b)))
      .catch(() => url);
  }
  startTrack(t) {
    if (t.started || !t.el.src) return;
    t.started = true;
    const p = t.el.play();
    if (p && p.catch) p.catch(() => { t.started = false; });
  }
  startPending() { for (const t of this.tracks) if (t.target > 0) this.startTrack(t); }
  updateFades(dt) {
    for (const t of this.tracks) {
      const goal = t.target * this.musicVol * this.duck * 0.8;
      const rate = t.target > 0 ? 0.6 : 0.9; // volume units per second
      if (t.vol < goal) t.vol = Math.min(goal, t.vol + rate * dt);
      else t.vol = Math.max(goal, t.vol - rate * dt);
      try { t.el.volume = Math.max(0, Math.min(1, t.vol)); } catch (e) { /* ignore */ }
      if (t.target === 0 && t.vol <= 0.001) { t.el.pause(); t.dead = true; }
    }
    this.tracks = this.tracks.filter((t) => !t.dead);
  }
}
