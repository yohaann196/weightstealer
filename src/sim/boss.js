// The Great Extractor: Chairman Kell's machine at the top of the Spire.
// Three intake throats feed it weight. Force-feed each one until it chokes,
// then ride up to the exposed core and give it more than it can hold.
import { Well } from './objects.js';
import { Entity } from './entity.js';
import { Drone } from './enemies.js';
import { makeBody, addFixture, boxShape } from './physics.js';
import { CAT } from './constants.js';

const K = 'Chairman Kell', T = 'Tamsin', W = 'Wren';

export class Throat extends Well {
  constructor(sim, x, y, opts = {}) {
    super(sim, x, y, { w: 0, maxW: opts.need || 6 });
    this.type = 'throat';
    this.core = !!opts.core;
    this.need = opts.need || 6;
    this.maxW = this.need;
    this.w = 0;
    this.name = this.core ? 'Extractor Core' : 'Intake Throat';
    if (this.core) {
      // the core is larger than a heftstone; rebuild its fixture
      this.hw = this.hh = 1;
      sim.world.destroyBody(this.body);
      this.body = makeBody(sim.world, { type: 'static', x, y, userData: this });
      addFixture(this.body, boxShape(this.hw, this.hh), { cat: CAT.TERRAIN, friction: 0.7 });
    }
    this.flash = 0;
  }
  postStep(dt) {
    if (this.flash > 0) this.flash -= dt;
    if (this.w >= this.need) this.burst();
  }
  setWeight(w) {
    if (w > this.w) this.flash = 0.25;
    this.w = w;
  }
  burst() {
    if (!this.alive) return;
    const s = this.sim;
    s.emit({ type: 'throatBurst', x: this.x, y: this.y, core: this.core, id: this.id });
    s.emit({ type: 'break', x: this.x, y: this.y, hw: this.hw, hh: this.hh, reinforced: true, id: this.id });
    this.destroy();
  }
}

export class Extractor extends Entity {
  constructor(sim, def) {
    super(sim, 'extractor');
    this.x = def.x; this.y = def.y;
    this.hw = 7; this.hh = 4;
    this.emitters = def.emitters;
    this.period = def.period || 2.6;
    this.period2 = def.period2 || 1.9;
    this.speed = def.speed || 8.5;
    this.fireT = def.delay != null ? def.delay : 4;
    this.signal = def.signal || 'E';
    this.maxDrones = def.maxDrones || 4;
    this.phase = 1; // 1: throats, 2: core exposed, 3: dying
    this.choked = 0;
    this.total = 0;
    this.charge = 0;
    this.emitIdx = 0;
    this.aim = null; // emitter currently charging
    this.dyingT = 0;
    this.spin = 1; // ring speed factor for the renderer
    this.weighable = false;
    this.snapPrev();
  }
  throats() { return this.sim.entities.filter((e) => e.type === 'throat'); }
  say(lines) { this.sim.emit({ type: 'message', msg: { lines } }); }
  preStep(dt) {
    const s = this.sim;
    const p = s.player;
    // keep our own list: the sim prunes dead entities from its list
    if (!this.list) this.list = this.throats();
    const all = this.list;
    if (!this.total) this.total = all.filter((t) => !t.core).length;
    const choked = all.filter((t) => !t.core && !t.alive).length;
    if (choked > this.choked) {
      this.choked = choked;
      s.emit({ type: 'gravityQuake', x: this.x, y: this.y });
      this.spawnDrone();
      if (choked < this.total) {
        const left = this.total - choked;
        this.say(choked === 1
          ? [[K, 'You are feeding my machine, thief. Do you think it has a limit?'], [T, 'Everything has a limit. One throat down.']]
          : [[K, 'Stop this. You will bring the whole Spire down on your head.'], [W, `${left === 1 ? 'One' : left} more.`]]);
      } else {
        this.phase = 2;
        this.period = this.period2;
        this.say([[K, 'No — the core is open — stay away from it!'], [T, 'The shield\'s down, Wren. Ride the intake up and give it everything you have left.']]);
      }
    }
    const core = all.find((t) => t.core);
    if (this.phase === 2 && core && !core.alive) {
      this.phase = 3;
      this.dyingT = 0;
      s.emit({ type: 'bossDown', x: this.x, y: this.y });
      for (const e of s.entities) if (e.alive && e.type === 'drone') e.die('overload');
      s.bolts.length = 0;
      this.say([[K, 'What have you — the weight — it\'s all coming back —'], [T, 'Wren! Hold on to something!']]);
      s.later(4.5, () => s.win());
    }
    s.addSignalSource(this.signal, this.phase >= 2);
    if (this.phase === 3) {
      this.dyingT += dt;
      this.spin = Math.max(0, 1 - this.dyingT / 3);
      this.charge = 0;
      return;
    }
    this.spin = this.phase === 2 ? 1.6 : 1;
    if (!p || !p.alive || s.state !== 'play') { this.charge = 0; return; }
    this.fireT -= dt;
    this.charge = Math.max(0, 1 - this.fireT / Math.min(this.period, 1.2));
    if (!this.aim || this.fireT > 1.2) this.aim = this.pickEmitter(p);
    if (this.fireT <= 0) {
      const em = this.aim || this.pickEmitter(p);
      if (em) {
        const dx = p.x - em.x, dy = p.y - em.y;
        const d = Math.hypot(dx, dy) || 1;
        s.fireBolt(em.x + (dx / d) * 0.7, em.y + (dy / d) * 0.7, (dx / d) * this.speed, (dy / d) * this.speed, this);
        this.fireT = this.period;
      } else this.fireT = 0.4; // nobody in sight: look again soon
      this.aim = null;
    }
  }
  pickEmitter(p) {
    const s = this.sim;
    let best = null, bd = Infinity;
    for (const em of this.emitters) {
      if (!s.losClear(em.x, em.y, p.x, p.y, [p.body], false, false)) continue;
      const d = Math.hypot(p.x - em.x, p.y - em.y);
      if (d < bd) { bd = d; best = em; }
    }
    return best;
  }
  spawnDrone() {
    const s = this.sim;
    const n = s.entities.filter((e) => e.alive && e.type === 'drone').length;
    if (n >= this.maxDrones) return;
    const em = this.emitters[this.emitIdx++ % this.emitters.length];
    const d = new Drone(s, em.x, em.y - 1.5, { leash: 14 });
    s.add(d);
    s.emit({ type: 'spawn', id: d.id, x: d.x, y: d.y, respawn: true });
  }
}
