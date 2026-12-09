// In-engine cutscenes. A cutscene is a list of shots; each shot is a small
// set (built from a level-style map and run by the real simulation), a camera
// path, a cast of puppets and a timeline of beats: lines of dialogue, scripted
// input for Wren, objects coming loose, shakes, flashes and title cards.
import { LevelSim, EMPTY_INPUT } from '../sim/sim.js';
import { DT } from '../sim/constants.js';
import { Puppet, CAST } from './puppet.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (t) => t * t * (3 - 2 * t);

export const SPEAKERS = {
  wren: { name: 'Wren', color: '#ffb347', pitch: 1.0 },
  tamsin: { name: 'Tamsin', color: CAST.tamsin.color, pitch: 1.22 },
  kell: { name: 'Chairman Kell', color: CAST.kell.color, pitch: 0.72 },
  pa: { name: 'Consortium PA', color: '#ff6a5a', pitch: 0.85 },
  worker: { name: 'Worker', color: '#c8c0b0', pitch: 0.95 },
  child: { name: 'Child', color: '#c8c0b0', pitch: 1.45 },
};

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

export function lineDuration(text) {
  return 1.6 + text.replace(/<[^>]+>/g, '').length * 0.052;
}

export class Cutscene {
  // env: { renderer, audio, input, root (DOM element), headless }
  constructor(script, env, onDone) {
    this.script = script;
    this.env = env;
    this.onDone = onDone;
    this.headless = !!env.headless;
    this.shotIdx = -1;
    this.done = false;
    this.skipHold = 0;
    this.needRelease = true;
    this.hintT = 0;
    this.puppets = {};
    this.log = [];
    if (!this.headless) this.buildDom();
  }

  // ---------------------------------------------------------------- DOM
  buildDom() {
    const el = document.createElement('div');
    el.id = 'cutscene';
    el.innerHTML = `
      <div class="cs-bar top"></div><div class="cs-bar bot"></div>
      <div class="cs-narr"></div>
      <div class="cs-bubble hidden"><div class="who"></div><div class="txt"></div></div>
      <div class="cs-radio hidden"><div class="who"></div><div class="txt"></div></div>
      <div class="cs-title hidden"><div class="k"></div><div class="t"></div><div class="s"></div></div>
      <div class="cs-fade"></div>
      <div class="cs-skip"><span>Hold any key to skip</span><div class="bar"><div></div></div></div>`;
    (this.env.root || document.body).appendChild(el);
    this.el = el;
    this.narrEl = el.querySelector('.cs-narr');
    this.bubbleEl = el.querySelector('.cs-bubble');
    this.radioEl = el.querySelector('.cs-radio');
    this.titleEl = el.querySelector('.cs-title');
    this.fadeEl = el.querySelector('.cs-fade');
    this.skipEl = el.querySelector('.cs-skip');
    this.skipBar = el.querySelector('.cs-skip .bar div');
    requestAnimationFrame(() => el.classList.add('on'));
  }

  // ---------------------------------------------------------------- shots
  start() {
    if (this.script.music && this.env.audio) this.env.audio.playSong(this.script.music);
    this.nextShot();
  }
  nextShot() {
    this.shotIdx++;
    if (this.shotIdx >= this.script.shots.length) { this.finish(); return; }
    const shot = this.script.shots[this.shotIdx];
    this.shot = shot;
    this.st = 0;
    this.acc = 0;
    this.beatIdx = 0;
    this.beats = (shot.beats || []).slice().sort((a, b) => a.t - b.t);
    this.holds = [];
    this.pressed = {};
    this.floaters = [];
    this.rand = rng(1234 + this.shotIdx * 77);
    this.sim = new LevelSim(Object.assign({ id: 'cutscene', capacity: 40 }, shot.set));
    const p = this.sim.player;
    if (shot.wren) {
      if (shot.wren.w != null) p.setWeight(shot.wren.w);
      if (shot.wren.res != null) p.res = shot.wren.res;
      if (shot.wren.facing) p.facing = shot.wren.facing;
    }
    this.clearPuppets();
    this.line = null; this.narr = null;
    if (!this.headless) {
      const r = this.env.renderer;
      r.loadLevel(this.sim, shot.set);
      r.cinematic = true;
      r.focus = null;
      for (const c of shot.cast || []) this.puppets[c.id || c.kind] = new Puppet(r.scene, c.kind, c.x, c.y, c.facing || 1);
      for (const c of shot.cast || []) { const pu = this.puppets[c.id || c.kind]; if (c.float) pu.floatAmp = c.float; if (c.emote) pu.emote(c.emote); }
      this.bubbleEl.classList.add('hidden');
      this.radioEl.classList.add('hidden');
      this.narrEl.classList.remove('show');
    } else {
      for (const c of shot.cast || []) this.puppets[c.id || c.kind] = { x: c.x, y: c.y, target: null, speed: 2.2, update(dt) { if (this.target != null) { const d = this.target - this.x; const s = Math.sign(d) * Math.min(Math.abs(d), this.speed * dt); this.x += s; if (Math.abs(this.target - this.x) < 0.03) this.target = null; } }, walkTo(x, s = 2.2) { this.target = x; this.speed = s; }, gesture() {}, emote() {}, face() {}, remove() {} };
    }
    this.updateCamera();
  }
  clearPuppets() {
    for (const k in this.puppets) this.puppets[k].remove();
    this.puppets = {};
  }
  finish() {
    if (this.done) return;
    this.done = true;
    this.clearPuppets();
    if (!this.headless) {
      const r = this.env.renderer;
      r.cinematic = false;
      r.camOverride = null;
      r.focus = null;
      this.el.classList.remove('on');
      const el = this.el;
      setTimeout(() => el.remove(), 700);
    }
    if (this.onDone) this.onDone();
  }
  skip() {
    if (this.done) return;
    if (!this.headless) { this.fadeEl.style.opacity = 1; }
    this.finish();
  }

  // ---------------------------------------------------------------- beats
  fire(b) {
    const sim = this.sim, p = sim.player;
    this.log.push({ shot: this.shotIdx, t: b.t, beat: Object.keys(b).filter((k) => k !== 't')[0], px: +p.x.toFixed(2), py: +p.y.toFixed(2), w: p.w });
    if (b.say) this.say(b.say[0], b.say[1], b.say[2] || (b.gesture ? null : b.dur));
    if (b.narr) this.narrate(b.narr, b.dur);
    if (b.hold) this.holds.push({ keys: b.hold, until: this.st + (b.dur || 0.5), aim: b.aim });
    if (b.press) for (const k of [].concat(b.press)) this.pressed[k] = true;
    if (b.beam) this.holds.push({ keys: { [b.beam + 'Held']: true }, until: this.st + (b.dur || 1), aim: b.at, press: b.beam + 'Pressed' });
    if (b.walk) { const pu = this.puppets[b.walk]; if (pu) pu.walkTo(b.to, b.speed); }
    if (b.face) { const pu = this.puppets[b.face]; if (pu) pu.facing = b.dir; }
    if (b.wrenFace) p.facing = b.wrenFace;
    if (b.emote) {
      const [who, name] = b.emote;
      if (who === 'wren') p.emote = name ? { name } : null;
      else { const pu = this.puppets[who]; if (pu) pu.emote(name); }
    }
    if (b.gesture) { const pu = this.puppets[b.gesture]; if (pu) pu.gesture(b.dur); }
    if (b.float) this.floatProps(b.float, b);
    if (b.drop) this.dropFloaters(b.drop);
    if (b.fn) b.fn(this);
    if (this.headless) return;
    const r = this.env.renderer, a = this.env.audio;
    if (b.shake) r.addShake(b.shake);
    if (b.flash != null) { r.pulse = b.pulseAmt || 1; r.pulseColor = b.flash; }
    if (b.warp) r.warp = b.warp;
    if (b.sfx && a) for (const s of [].concat(b.sfx)) a.play(s, { vol: b.vol });
    if (b.music && a) a.playSong(b.music);
    if (b.title) this.showTitle(b.title, b.dur || 4.2);
    if (b.hide) { const pu = this.puppets[b.hide]; if (pu) pu.root.visible = false; }
  }
  floatProps(sel, b) {
    const sim = this.sim;
    const [x0, y0, x1, y1] = sel.rect || [-1e9, -1e9, 1e9, 1e9];
    for (const e of sim.entities) {
      if (!e.alive || e.type !== 'prop') continue;
      if (sel.kinds && !sel.kinds.includes(e.kind)) continue;
      if (e.x < x0 || e.x > x1 || e.y < y0 || e.y > y1) continue;
      if (this.floaters.some((f) => f.e === e)) continue;
      e.setWeight(0);
      e.respawns = false;
      this.floaters.push({ e, vy: (b.vy || 0.6) * (0.65 + this.rand() * 0.7), vx: (this.rand() - 0.5) * (b.vx || 0.2), spin: (this.rand() - 0.5) * 0.8, delay: this.st + this.rand() * (b.spread || 0) });
    }
  }
  dropFloaters(w) {
    for (const f of this.floaters) if (f.e.alive) f.e.setWeight(typeof w === 'number' ? w : 5);
    this.floaters = [];
  }

  say(who, text, dur) {
    const sp = SPEAKERS[who] || { name: who, color: '#ddd', pitch: 1 };
    this.line = { who, sp, text, plain: text.replace(/<[^>]+>/g, ''), n: 0, t: 0, dur: dur || lineDuration(text) };
    if (this.headless) return;
    const anchored = this.anchorOf(who);
    const el = anchored ? this.bubbleEl : this.radioEl;
    (anchored ? this.radioEl : this.bubbleEl).classList.add('hidden');
    el.classList.remove('hidden');
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    el.classList.toggle('pa', who === 'pa');
    el.querySelector('.who').textContent = sp.name;
    el.querySelector('.who').style.color = sp.color;
    el.querySelector('.txt').textContent = '';
    this.lineEl = el;
  }
  narrate(text, dur) {
    this.narr = { text, plain: text.replace(/<[^>]+>/g, ''), n: 0, t: 0, dur: dur || lineDuration(text) + 0.6 };
    if (this.headless) return;
    this.narrEl.textContent = '';
    this.narrEl.classList.add('show');
  }
  anchorOf(who) {
    if (who === 'wren') { const p = this.sim.player; return { x: p.x, y: p.y + 1.05 }; }
    const pu = this.puppets[who];
    if (pu && pu.root && pu.root.visible) return pu.headPos();
    return null;
  }
  showTitle([kicker, title, sub], dur) {
    const el = this.titleEl;
    el.querySelector('.k').textContent = kicker || '';
    el.querySelector('.t').textContent = title || '';
    el.querySelector('.s').textContent = sub || '';
    el.classList.remove('hidden', 'show');
    void el.offsetWidth;
    el.classList.add('show');
    el.style.setProperty('--dur', dur + 's');
    if (this.env.audio) this.env.audio.play('chapter');
    clearTimeout(this.titleTimer);
    this.titleTimer = setTimeout(() => el.classList.add('hidden'), dur * 1000);
  }

  // ---------------------------------------------------------------- input
  buildInput() {
    const inp = Object.assign({}, EMPTY_INPUT);
    this.holds = this.holds.filter((h) => h.until > this.st);
    for (const h of this.holds) {
      Object.assign(inp, h.keys);
      if (h.aim) { inp.aimMode = 'point'; inp.aimX = h.aim[0]; inp.aimY = h.aim[1]; }
      if (h.press) { inp[h.press] = true; h.press = null; }
    }
    for (const k in this.pressed) {
      if (k === 'jump') { inp.jumpPressed = true; inp.jumpHeld = true; this.holds.push({ keys: { jumpHeld: true }, until: this.st + 0.6 }); }
      if (k === 'lighten') inp.lightenPressed = true;
      if (k === 'heavy') inp.heavyPressed = true;
    }
    this.pressed = {};
    return inp;
  }
  userHolding() {
    const i = this.env.input;
    if (!i) return false;
    return i.keys.size > 0 || i.mouse.left || i.mouse.right || !!(i.gp && (i.gp.cur.confirm || i.gp.cur.start || i.gp.cur.back));
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (this.done) return;
    // hold to skip
    if (!this.headless) {
      const held = this.userHolding();
      if (!held) this.needRelease = false;
      if (held && !this.needRelease) { this.skipHold += dt; this.hintT = 2.5; } else this.skipHold = Math.max(0, this.skipHold - dt * 3);
      this.hintT = Math.max(0, this.hintT - dt);
      this.skipEl.classList.toggle('show', this.hintT > 0);
      this.skipBar.style.width = Math.min(100, this.skipHold / 0.9 * 100) + '%';
      if (this.skipHold >= 0.9) { this.skip(); return; }
    }
    this.st += dt;
    while (this.beatIdx < this.beats.length && this.beats[this.beatIdx].t <= this.st) this.fire(this.beats[this.beatIdx++]);
    if (this.done) return;
    const sim = this.sim;
    const events = [];
    this.acc += dt;
    let n = 0;
    while (this.acc >= DT && n < 10) {
      for (const f of this.floaters) {
        if (!f.e.alive || this.st < f.delay) continue;
        const v = f.e.body.getLinearVelocity();
        f.e.body.setLinearVelocity({ x: v.x + (f.vx - v.x) * 0.05, y: v.y + (f.vy - v.y) * 0.05 });
        if (!f.e.body.isFixedRotation()) f.e.body.setAngularVelocity(f.spin);
      }
      sim.step(this.buildInput());
      for (const e of sim.drainEvents()) events.push(e);
      this.acc -= DT;
      n++;
    }
    if (n >= 10) this.acc = 0;
    for (const k in this.puppets) this.puppets[k].update(dt);
    if (!this.headless) {
      this.updateCamera();
      const r = this.env.renderer;
      r.frame(sim, this.acc / DT, dt, events);
      if (this.env.audio) this.env.audio.handleEvents(events.filter((e) => e.type !== 'message' && e.type !== 'fail'));
      this.footsteps(dt);
      this.updateText(dt);
      const fin = this.shot.fadeIn === false ? 0 : 1 - clamp01(this.st / 0.8);
      const fout = this.shot.fadeOut === false ? 0 : clamp01((this.st - (this.shot.dur - 0.7)) / 0.7);
      this.fadeEl.style.opacity = Math.max(fin, fout);
    } else {
      if (this.line) { this.line.t += dt; if (this.line.t > this.line.dur) this.line = null; }
    }
    if (this.st >= this.shot.dur) this.nextShot();
  }

  footsteps(dt) {
    const p = this.sim.player, a = this.env.audio;
    if (!a) return;
    const steps = this.env.renderer.ctx.steps || 0;
    if (steps !== this.lastSteps) {
      if (this.lastSteps != null && p.alive && p.grounded && p.y > 0) a.footstep(p.w);
      this.lastSteps = steps;
    }
    for (const k in this.puppets) {
      const pu = this.puppets[k];
      if (pu.steps !== pu.heard) {
        if (pu.heard != null) a.play('step', { vol: 0.45, w: pu.kind === 'kell' ? 7 : 2 });
        pu.heard = pu.steps;
      }
    }
  }

  updateCamera() {
    const keys = this.shot.cam;
    const p = this.sim.player;
    const resolve = (v, axis) => (v === 'wren' ? (axis === 'x' ? p.x : p.y + 0.6) : v);
    let x, y, dist;
    if (!keys || !keys.length) { x = p.x; y = p.y + 1; dist = 14; }
    else {
      let i = 0;
      while (i < keys.length - 1 && keys[i + 1][0] <= this.st) i++;
      const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
      const span = b[0] - a[0];
      const t = span > 0 ? ease(clamp01((this.st - a[0]) / span)) : 1;
      x = resolve(a[1], 'x') + (resolve(b[1], 'x') - resolve(a[1], 'x')) * t;
      y = resolve(a[2], 'y') + (resolve(b[2], 'y') - resolve(a[2], 'y')) * t;
      dist = a[3] + (b[3] - a[3]) * t;
    }
    // a slow handheld drift keeps still shots alive
    const tt = this.st + this.shotIdx * 13;
    x += Math.sin(tt * 0.37) * 0.06; y += Math.sin(tt * 0.29 + 1) * 0.05;
    this.cam = { x, y, dist };
    if (!this.headless) this.env.renderer.camOverride = this.cam;
  }

  typeStep(o, dt, pitch, onChar) {
    o.t += dt;
    const target = Math.min(o.plain.length, Math.floor(o.t * 48));
    if (target > o.n) {
      if (onChar && Math.floor(target / 3) > Math.floor(o.n / 3)) onChar();
      o.n = target;
      return true;
    }
    return false;
  }
  updateText(dt) {
    const a = this.env.audio, r = this.env.renderer;
    for (const k in this.puppets) this.puppets[k].talking = false;
    this.sim.player.talking = false;
    if (this.line) {
      const L = this.line;
      const changed = this.typeStep(L, dt, L.sp.pitch, () => a && a.sample('type', 0.22, L.sp.pitch * (0.92 + Math.random() * 0.16)));
      const typing = L.n < L.plain.length;
      if (changed) this.lineEl.querySelector('.txt').innerHTML = typing ? L.plain.slice(0, L.n) : L.text;
      const pu = this.puppets[L.who];
      if (pu) pu.talking = typing;
      if (L.who === 'wren') this.sim.player.talking = typing;
      const anc = this.anchorOf(L.who);
      if (anc && this.lineEl === this.bubbleEl) {
        const s = r.worldToScreen(anc.x, anc.y);
        const w = this.bubbleEl.offsetWidth, h = this.bubbleEl.offsetHeight;
        const x = Math.max(16 + w / 2, Math.min(window.innerWidth - 16 - w / 2, s.x));
        const y = Math.max(16 + window.innerHeight * 0.12 + h, Math.min(window.innerHeight * 0.86, s.y - 14));
        this.bubbleEl.style.transform = `translate(${x - w / 2}px, ${y - h}px)`;
        this.bubbleEl.style.setProperty('--tail', Math.max(14, Math.min(w - 14, s.x - (x - w / 2))) + 'px');
      }
      if (L.t > L.dur) { this.lineEl.classList.add('hidden'); this.line = null; }
    }
    if (this.narr) {
      const N = this.narr;
      if (this.typeStep(N, dt, 1)) this.narrEl.innerHTML = N.n < N.plain.length ? N.plain.slice(0, N.n) : N.text;
      if (N.t > N.dur) { this.narrEl.classList.remove('show'); this.narr = null; }
    }
  }
}
