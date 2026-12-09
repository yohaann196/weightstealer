import { G, DT, VEL_ITERS, POS_ITERS, TRANSFER_RANGE, TRANSFER_INTERVAL, MAX_SELF_WEIGHT, clamp } from './constants.js';
import { createWorld, Vec2 } from './physics.js';
import { buildLevel } from './build.js';
import { Prop } from './objects.js';

export const EMPTY_INPUT = Object.freeze({
  left: false, right: false, up: false, down: false,
  jumpHeld: false, jumpPressed: false,
  siphonHeld: false, siphonPressed: false, infuseHeld: false, infusePressed: false,
  lightenHeld: false, lightenPressed: false, heavyHeld: false, heavyPressed: false,
  aimMode: 'auto', aimX: 0, aimY: 0, aimDX: 0, aimDY: 0,
});

export class LevelSim {
  constructor(def, opts = {}) {
    this.def = def;
    this.world = createWorld(G);
    this.entities = [];
    this.spawnQueue = [];
    this.timers = [];
    this.events = [];
    this.nextId = 1;
    this.time = 0;
    this.frame = 0;
    this.state = 'play';
    this.endTimer = 0;
    this.signals = {};
    this._sources = {};
    this.zones = [];
    this.killRects = [];
    this.bolts = [];
    this.messages = [];
    this.triggers = [];
    this.collected = false;
    this.target = null; this.targetStatus = null;
    this.beam = null;
    this.transferCd = 0; this.selfCd = 0;
    this.stats = { transfers: 0, moved: 0 };
    this.capacity = opts.capacity != null ? opts.capacity : (def.capacity || 6);
    this.minSelf = def.minSelf != null ? def.minSelf : 1;
    this.world.on('post-solve', (contact, impulse) => {
      const fa = contact.getFixtureA(), fb = contact.getFixtureB();
      const a = fa.getBody().getUserData(), b = fb.getBody().getUserData();
      if (!(a && a.onImpulse) && !(b && b.onImpulse)) return;
      const n = contact.getManifold().pointCount;
      let sum = 0;
      const ni = impulse.normalImpulses;
      for (let i = 0; i < n; i++) sum += ni[i];
      if (a && a.onImpulse) a.onImpulse(sum, b);
      if (b && b.onImpulse) b.onImpulse(sum, a);
    });
    buildLevel(this, def, opts);
    this.flushSpawns();
    this.endSignals();
    if (def.script && def.script.init) def.script.init(this);
  }

  // ---- events --------------------------------------------------------------
  emit(e) { this.events.push(e); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  add(e) { this.spawnQueue.push(e); return e; }
  later(delay, fn) { this.timers.push({ t: this.time + delay, fn }); }
  runTimers() {
    if (!this.timers.length) return;
    const due = this.timers.filter((t) => t.t <= this.time);
    if (!due.length) return;
    this.timers = this.timers.filter((t) => t.t > this.time);
    for (const t of due) t.fn();
  }
  flushSpawns() {
    if (this.spawnQueue.length) {
      for (const e of this.spawnQueue) this.entities.push(e);
      this.spawnQueue.length = 0;
    }
  }
  spawnScrap(x, y, w) {
    const pr = new Prop(this, 'scrap', x, y, { w });
    this.add(pr);
    this.emit({ type: 'spawn', id: pr.id });
    return pr;
  }

  // ---- signals -------------------------------------------------------------
  addSignalSource(name, v) { (this._sources[name] || (this._sources[name] = [])).push(!!v); }
  endSignals() {
    const out = {};
    for (const k in this._sources) out[k] = this._sources[k].every(Boolean);
    if (this.forcedSignals) Object.assign(out, this.forcedSignals);
    this.signals = out;
    this._sources = {};
  }
  signal(name) {
    if (!name) return false;
    if (name.includes('|')) return name.split('|').some((n) => this.signal(n));
    if (name.includes('&')) return name.split('&').every((n) => this.signal(n));
    if (name[0] === '!') return !this.signal(name.slice(1));
    return !!this.signals[name];
  }

  // ---- world queries -------------------------------------------------------
  gravityFactorAt(x, y) {
    for (const z of this.zones) if (z.on && z.contains(x, y)) return z.factor;
    return this.globalGravity != null ? this.globalGravity : 1;
  }

  // Is the straight line clear? Terrain blocks; glass blocks only physical
  // checks; dynamic objects block only if includeDynamic.
  losClear(x1, y1, x2, y2, ignore, seeThroughGlass, includeDynamic) {
    if (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6) return true;
    let clear = true;
    this.world.rayCast(Vec2(x1, y1), Vec2(x2, y2), (f, pt, n, frac) => {
      if (f.isSensor()) return -1;
      const b = f.getBody();
      if (ignore && ignore.includes(b)) return -1;
      if (b.isDynamic()) {
        if (!includeDynamic) return -1;
        clear = false; return 0;
      }
      const ud = f.getUserData();
      if (seeThroughGlass && ud && ud.glass) return -1;
      clear = false;
      return 0;
    });
    return clear;
  }

  // ---- weight transfer -----------------------------------------------------
  nearestPoint(e, x, y) {
    const b = e.bounds();
    return { x: clamp(x, b.x - b.hw * 0.85, b.x + b.hw * 0.85), y: clamp(y, b.y - b.hh * 0.85, b.y + b.hh * 0.85) };
  }
  targetCheck(e) {
    const p = this.player;
    const h = { x: p.x, y: p.y + 0.2 * p.gdir };
    const np = this.nearestPoint(e, h.x, h.y);
    const d = Math.hypot(np.x - h.x, np.y - h.y);
    if (d > TRANSFER_RANGE) return 'range';
    const ignore = [p.body];
    if (e.body) ignore.push(e.body);
    if (!this.losClear(h.x, h.y, np.x, np.y, ignore, true, false)) return 'blocked';
    return 'ok';
  }
  weighables() {
    return this.entities.filter((e) => e.alive && e.weighable && e !== this.player);
  }
  pickTarget(input) {
    const p = this.player;
    const list = this.weighables();
    if (input.aimMode === 'point') {
      let best = null, bestScore = 1.1, bestArea = Infinity;
      for (const e of list) {
        const b = e.bounds();
        const dx = Math.max(0, Math.abs(input.aimX - b.x) - b.hw);
        const dy = Math.max(0, Math.abs(input.aimY - b.y) - b.hh);
        const d = Math.hypot(dx, dy);
        const area = b.hw * b.hh;
        if (d < bestScore - 1e-6 || (d <= 1e-6 && bestScore <= 1e-6 && area < bestArea)) {
          best = e; bestScore = d; bestArea = area;
        }
      }
      return best;
    }
    // directional / automatic aim
    let dirX = input.aimDX, dirY = input.aimDY;
    const hasDir = input.aimMode === 'dir' && Math.hypot(dirX, dirY) > 0.3;
    if (!hasDir) { dirX = p.facing; dirY = 0; }
    const dl = Math.hypot(dirX, dirY) || 1;
    dirX /= dl; dirY /= dl;
    let best = null, bestScore = Infinity;
    for (const e of list) {
      if (this.targetCheck(e) !== 'ok') continue;
      const np = this.nearestPoint(e, p.x, p.y);
      const vx = np.x - p.x, vy = np.y - p.y;
      const d = Math.hypot(vx, vy) || 0.001;
      const cos = (vx * dirX + vy * dirY) / d;
      let score;
      if (hasDir) {
        if (cos < 0.7) continue;
        score = (1 - cos) * 12 + d * 0.15;
      } else {
        score = d + (cos < 0 ? 3 : 0);
      }
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  doTransfer(mode, t, silent) {
    const p = this.player;
    let fail = null;
    if (mode === 'siphon') {
      if (t.sealed) fail = 'sealed';
      else if (t.w <= 0) fail = 'empty';
      else if (p.res >= this.capacity) fail = 'full';
      if (!fail) {
        t.setWeight(t.w - 1); p.res++;
        this.emit({ type: 'transfer', mode, x: t.x, y: t.y, tx: p.x, ty: p.y, id: t.id, w: t.w });
      }
    } else if (mode === 'infuse') {
      if (t.sealed) fail = 'sealed';
      else if (p.res <= 0) fail = 'noheft';
      else if (t.w >= t.maxW) fail = 'max';
      if (!fail) {
        t.setWeight(t.w + 1); p.res--;
        this.emit({ type: 'transfer', mode, x: p.x, y: p.y, tx: t.x, ty: t.y, id: t.id, w: t.w });
      }
    } else if (mode === 'lighten') {
      if (p.w <= this.minSelf) fail = 'selfEmpty';
      else if (p.res >= this.capacity) fail = 'full';
      if (!fail) { p.setWeight(p.w - 1); p.res++; this.emit({ type: 'transfer', mode, x: p.x, y: p.y, tx: p.x, ty: p.y, id: p.id, w: p.w }); }
    } else if (mode === 'heavy') {
      if (p.res <= 0) fail = 'noheft';
      else if (p.w >= MAX_SELF_WEIGHT) fail = 'selfMax';
      if (!fail) { p.setWeight(p.w + 1); p.res--; this.emit({ type: 'transfer', mode, x: p.x, y: p.y, tx: p.x, ty: p.y, id: p.id, w: p.w }); }
    }
    if (fail) {
      if (!silent) this.emit({ type: 'fail', reason: fail, x: t ? t.x : p.x, y: t ? t.y : p.y });
      return false;
    }
    this.stats.transfers++;
    return true;
  }

  handleTransfers(input, dt) {
    const p = this.player;
    this.beam = null;
    if (!p || !p.alive || this.state !== 'play') { this.target = null; return; }
    const t = this.pickTarget(input);
    this.target = t;
    this.targetStatus = t ? this.targetCheck(t) : null;

    // self
    if (input.lightenPressed) { this.doTransfer('lighten', null, false); this.selfCd = 0.32; }
    else if (input.heavyPressed) { this.doTransfer('heavy', null, false); this.selfCd = 0.32; }
    else if (input.lightenHeld || input.heavyHeld) {
      this.selfCd -= dt;
      if (this.selfCd <= 0) {
        this.doTransfer(input.lightenHeld ? 'lighten' : 'heavy', null, true);
        this.selfCd = 0.2;
      }
    }

    const mode = input.siphonHeld ? 'siphon' : input.infuseHeld ? 'infuse' : null;
    if (!mode) { this.transferCd = 0; return; }
    const pressed = mode === 'siphon' ? input.siphonPressed : input.infusePressed;
    if (!t) {
      if (pressed) this.emit({ type: 'fail', reason: 'notarget', x: p.x, y: p.y });
      return;
    }
    if (this.targetStatus !== 'ok') {
      if (pressed) this.emit({ type: 'fail', reason: this.targetStatus, x: t.x, y: t.y });
      return;
    }
    this.beam = { mode, target: t };
    if (pressed) {
      this.doTransfer(mode, t, false);
      this.transferCd = 0.3;
    } else {
      this.transferCd -= dt;
      if (this.transferCd <= 0) {
        this.doTransfer(mode, t, true);
        this.transferCd = TRANSFER_INTERVAL;
      }
    }
  }

  // ---- bolts ---------------------------------------------------------------
  fireBolt(x, y, vx, vy, src) {
    this.bolts.push({ x, y, px: x, py: y, vx, vy, src, life: 8, id: this.nextId++ });
    this.emit({ type: 'fire', x, y });
  }
  updateBolts(dt) {
    for (const bo of this.bolts) {
      bo.px = bo.x; bo.py = bo.y;
      const nx = bo.x + bo.vx * dt, ny = bo.y + bo.vy * dt;
      bo.life -= dt;
      // entities
      let hit = null;
      for (const e of this.entities) {
        if (!e.alive || !e.mobile) continue;
        const b = e.bounds();
        const pad = e === this.player ? 0.24 : 0.12;
        if (Math.abs(nx - b.x) < b.hw + pad && Math.abs(ny - b.y) < b.hh + pad) { hit = e; break; }
      }
      if (hit) {
        if (hit === this.player) { if (hit.w < MAX_SELF_WEIGHT) hit.setWeight(hit.w + 1); }
        else if (hit.weighable && !hit.sealed && hit.w < hit.maxW) hit.setWeight(hit.w + 1);
        if (hit.body) hit.body.applyLinearImpulse(Vec2(bo.vx * 0.15, bo.vy * 0.15), hit.body.getPosition(), true);
        this.emit({ type: 'boltHit', x: nx, y: ny, id: hit.id, player: hit === this.player });
        bo.life = 0;
        continue;
      }
      const ignore = bo.src && bo.src.body ? [bo.src.body] : [];
      if (!this.losClear(bo.x, bo.y, nx, ny, ignore, false, false)) {
        this.emit({ type: 'boltSplash', x: nx, y: ny });
        bo.life = 0;
        continue;
      }
      bo.x = nx; bo.y = ny;
    }
    this.bolts = this.bolts.filter((b) => b.life > 0);
  }

  // ---- player fate -----------------------------------------------------------
  killPlayer(cause) {
    const p = this.player;
    if (!p.alive || this.state !== 'play') return;
    this.state = 'dead';
    this.endTimer = 0;
    this.emit({ type: 'death', x: p.x, y: p.y, cause, w: p.w });
    p.destroy();
  }
  win() {
    if (this.state !== 'play') return;
    this.state = 'won';
    this.endTimer = 0;
    this.emit({ type: 'win', x: this.player.x, y: this.player.y });
  }

  overlaps(b, r) {
    return b.x + b.hw > r.x0 && b.x - b.hw < r.x1 && b.y + b.hh > r.y0 && b.y - b.hh < r.y1;
  }

  checkTriggers() {
    const p = this.player;
    // spikes
    for (const r of this.killRects) {
      for (const e of this.entities) {
        if (!e.alive || !(e === p || e.type === 'warden' || e.type === 'drone')) continue;
        const b = e.bounds();
        const sb = { x: b.x, y: b.y, hw: b.hw - 0.08, hh: b.hh - 0.04 };
        if (this.overlaps(sb, r)) {
          if (e === p) this.killPlayer('spikes');
          else e.die('spiked');
        }
      }
    }
    if (!p.alive || this.state !== 'play') return;
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (e.type === 'exit') {
        if (Math.abs(p.x - e.x) < 0.6 && Math.abs(p.y - e.y) < 1.0 && (p.grounded || p.w === 0) && !e.locked) this.win();
      } else if (e.type === 'collectible' && !e.taken) {
        if (Math.hypot(p.x - e.x, p.y - e.y) < 0.9) {
          e.taken = true; this.collected = true;
          this.emit({ type: 'pickup', x: e.x, y: e.y });
        }
      }
    }
    for (const m of this.messages) {
      if (m.shown) continue;
      if (p.x > m.x0 && p.x < m.x1 && p.y > m.y0 && p.y < m.y1) {
        if (m.requires && !this.signal(m.requires)) continue;
        m.shown = true;
        this.emit({ type: 'message', msg: m });
      }
    }
  }

  // ---- main step -----------------------------------------------------------
  step(input) {
    const dt = DT;
    input = input || EMPTY_INPUT;
    this.time += dt;
    this.frame++;
    this.flushSpawns();
    for (const e of this.entities) if (e.alive) e.savePrev();
    for (const bo of this.bolts) { bo.px = bo.x; bo.py = bo.y; }
    const p = this.player;
    if (p.alive) {
      this.handleTransfers(input, dt);
      p.preStep(input, dt);
    } else this.beam = null;
    for (const e of this.entities) if (e.alive && e !== p) e.preStep(dt);
    if (this.def.script && this.def.script.update) this.def.script.update(this, dt);
    this.world.step(dt, VEL_ITERS, POS_ITERS);
    for (const e of this.entities) {
      if (!e.alive) continue;
      e.syncFromBody();
      e.postStep(dt);
    }
    for (const e of this.entities) if (e.alive && e.lateUpdate) e.lateUpdate();
    this.endSignals();
    this.updateBolts(dt);
    this.checkTriggers();
    this.runTimers();
    if (this.state !== 'play') this.endTimer += dt;
    if (this.frame % 240 === 0) this.entities = this.entities.filter((e) => e.alive || e.keep);
    this.flushSpawns();
  }

  // Convenience for tests
  find(type, filter) {
    return this.entities.filter((e) => e.alive && e.type === type && (!filter || filter(e)));
  }
}
