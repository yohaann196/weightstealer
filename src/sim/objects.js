import { G, CAT, DT, MAX_OBJECT_WEIGHT, clamp } from './constants.js';
import { makeBody, addFixture, boxShape, circleShape, chamferShape, Vec2, planckLib, setBodyMass } from './physics.js';
import { Entity, mixWeighted } from './entity.js';

// ---------------------------------------------------------------------------
// Props: dynamic objects whose weight can be stolen or given.
export const PROP_KINDS = {
  crate:      { shape: 'box', hw: 0.48, hh: 0.48, w: 3, friction: 0.6, name: 'Crate' },
  smallcrate: { shape: 'box', hw: 0.32, hh: 0.32, w: 1, friction: 0.6, name: 'Box' },
  sealed:     { shape: 'box', hw: 0.48, hh: 0.48, w: 5, friction: 0.6, name: 'Sealed Crate', sealed: true },
  boulder:    { shape: 'circle', r: 0.94, w: 8, friction: 0.9, name: 'Boulder', rotates: true },
  pebble:     { shape: 'circle', r: 0.24, w: 1, friction: 0.7, name: 'Pebble', rotates: true },
  feather:    { shape: 'box', hw: 0.34, hh: 0.1, w: 1, friction: 0.8, name: 'Feather' },
  scrap:      { shape: 'box', hw: 0.36, hh: 0.24, w: 1, friction: 0.7, name: 'Scrap' },
  core:       { shape: 'box', hw: 0.4, hh: 0.4, w: 6, friction: 0.6, name: 'Heft Core' },
};

export class Prop extends Entity {
  constructor(sim, kind, x, y, opts = {}) {
    super(sim, 'prop');
    const k = PROP_KINDS[kind];
    this.kind = kind;
    this.name = opts.name || k.name;
    this.w = opts.w != null ? opts.w : k.w;
    this.maxW = MAX_OBJECT_WEIGHT;
    this.sealed = opts.sealed != null ? opts.sealed : !!k.sealed;
    this.weighable = true;
    this.mobile = true;
    this.x = x; this.y = y;
    this.round = k.shape === 'circle';
    this.hw = k.hw || k.r; this.hh = k.hh || k.r; this.r = k.r;
    this.body = makeBody(sim.world, { x, y, fixedRotation: !k.rotates, userData: this, angularDamping: 0.6 });
    const shape = k.shape === 'circle' ? circleShape(k.r) : chamferShape(k.hw, k.hh, Math.min(0.05, k.hh * 0.3));
    addFixture(this.body, shape, { friction: k.friction, cat: CAT.OBJECT, restitution: 0 });
    if (opts.vx || opts.vy) this.body.setLinearVelocity(Vec2(opts.vx || 0, opts.vy || 0));
    this.applyWeight();
    this.snapPrev();
    // Lost props come back where they started (the Consortium restocks its
    // quarries), so a stray siphon can never strand the player.
    this.home = { x, y, opts: Object.assign({}, opts, { vx: 0, vy: 0 }) };
    this.respawns = opts.respawn != null ? opts.respawn : kind !== 'scrap';
  }
  preStep() { this.weightPreStep(); }
  postStep() {
    this.weightPostStep();
    const s = this.sim;
    if (this.y < -6 || this.y > s.height + 12 || this.x < -8 || this.x > s.width + 8) {
      s.emit({ type: 'lost', x: this.x, y: this.y, id: this.id });
      this.destroy();
      if (this.respawns) {
        const { x, y, opts } = this.home, kind = this.kind;
        const tryRespawn = () => {
          const clear = s.entities.every((e) => !e.alive || !e.mobile || Math.abs(e.x - x) > e.hw + this.hw + 0.1 || Math.abs(e.y - y) > e.hh + this.hh + 0.1);
          if (!clear) { s.later(0.5, tryRespawn); return; }
          const pr = s.add(new Prop(s, kind, x, y, opts));
          s.emit({ type: 'spawn', id: pr.id, respawn: true, x, y });
        };
        s.later(1.6, tryRespawn);
      }
    }
  }
}
mixWeighted(Prop);

// ---------------------------------------------------------------------------
// Heft wells: immovable deposits of raw weight. The mountain's heart is one.
export class Well extends Entity {
  constructor(sim, x, y, opts = {}) {
    super(sim, 'well');
    this.big = !!opts.big;
    this.hw = this.big ? 1.5 : 0.5; this.hh = this.big ? 1.5 : 0.5;
    this.x = x; this.y = y;
    this.w = opts.w != null ? opts.w : (this.big ? 30 : 10);
    this.maxW = Math.max(this.w, opts.maxW || this.w);
    this.name = this.big ? "Mountain's Heart" : 'Heftstone';
    this.weighable = true;
    this.body = makeBody(sim.world, { type: 'static', x, y, userData: this });
    addFixture(this.body, boxShape(this.hw, this.hh), { cat: CAT.TERRAIN, friction: 0.7 });
    this.snapPrev();
  }
  setWeight(w) { this.w = w; }
}

// ---------------------------------------------------------------------------
// Pressure plates: measure the weight pressing on them.
export class Plate extends Entity {
  constructor(sim, x, y, width, opts = {}) {
    super(sim, 'plate');
    this.hw = width / 2; this.hh = 0.09;
    this.x = x; this.y = y;
    this.need = opts.need != null ? opts.need : 3;
    this.exact = !!opts.exact;
    this.ceiling = !!opts.ceiling;
    this.signal = opts.signal || 'A';
    this.load = 0; this.raw = 0; this.acc = 0;
    this.active = false;
    this.body = makeBody(sim.world, { type: 'static', x, y, userData: this });
    addFixture(this.body, boxShape(this.hw, this.hh), { cat: CAT.TERRAIN, friction: 0.7 });
    this.snapPrev();
  }
  onImpulse(sum) { this.acc += sum; }
  postStep(dt) {
    this.raw = this.acc / dt / G;
    this.acc = 0;
    const k = 1 - Math.exp(-dt * 10);
    this.load += (this.raw - this.load) * k;
    const was = this.active;
    let want;
    if (this.exact) {
      const off = Math.abs(this.load - this.need);
      want = was ? off < 0.5 : off < 0.4;
    } else {
      want = was ? this.load > this.need - 0.5 : this.load > this.need - 0.35;
    }
    // debounce: a jolt (someone jumping off) must not flicker the doors
    if (want !== was) { this.pend = (this.pend || 0) + dt; if (this.pend >= 0.12) { this.active = want; this.pend = 0; } }
    else this.pend = 0;
    if (this.active !== was) this.sim.emit({ type: this.active ? 'plateOn' : 'plateOff', x: this.x, y: this.y, id: this.id });
    this.sim.addSignalSource(this.signal, this.active);
  }
  get reading() { return Math.max(0, Math.round(this.load)); }
}

// ---------------------------------------------------------------------------
// Doors: slide open while their signal holds.
export class Door extends Entity {
  constructor(sim, x, y, hw, hh, opts = {}) {
    super(sim, 'door');
    this.hw = hw; this.hh = hh;
    this.cx = x; this.cy = y;
    this.x = x; this.y = y;
    this.signal = opts.signal || 'A';
    this.invert = !!opts.invert;
    this.vertical = hh >= hw;
    this.dir = opts.dir || (this.vertical ? 'up' : 'left');
    this.travel = opts.travel || (this.vertical ? hh * 2 : hw * 2) + 0.05;
    this.open = 0; // 0 closed .. 1 open
    this.isOpen = false;
    this.body = makeBody(sim.world, { type: 'kinematic', x, y, userData: this });
    addFixture(this.body, boxShape(hw - 0.02, hh - 0.02), { cat: CAT.TERRAIN, friction: this.vertical ? 0.6 : 0 });
    this.snapPrev();
  }
  offsetFor(o) {
    const d = this.travel * o;
    switch (this.dir) {
      case 'up': return [0, d];
      case 'down': return [0, -d];
      case 'left': return [-d, 0];
      default: return [d, 0];
    }
  }
  blocked() {
    // safety: never close onto something
    const x0 = this.cx - this.hw + 0.04, x1 = this.cx + this.hw - 0.04;
    const y0 = this.cy - this.hh + 0.04, y1 = this.cy + this.hh - 0.04;
    for (const e of this.sim.entities) {
      if (!e.alive || !e.mobile) continue;
      const b = e.bounds();
      if (b.x + b.hw > x0 && b.x - b.hw < x1 && b.y + b.hh > y0 && b.y - b.hh < y1) return true;
    }
    return false;
  }
  preStep(dt) {
    let want = this.sim.signal(this.signal);
    if (this.invert) want = !want;
    let target = want ? 1 : 0;
    const speed = (want ? 4.5 : 3.2) / this.travel;
    let next = this.open;
    if (target > this.open) next = Math.min(1, this.open + speed * dt);
    else if (target < this.open) {
      if (this.blocked()) next = this.open;
      else next = Math.max(0, this.open - speed * dt);
    }
    const [ox0, oy0] = this.offsetFor(this.open);
    const [ox1, oy1] = this.offsetFor(next);
    this.body.setLinearVelocity(Vec2((ox1 - ox0) / dt, (oy1 - oy0) / dt));
    const wasOpen = this.isOpen;
    this.open = next;
    this.isOpen = next > 0.5;
    if (wasOpen !== this.isOpen) this.sim.emit({ type: this.isOpen ? 'doorOpen' : 'doorClose', x: this.cx, y: this.cy, id: this.id });
  }
  postStep() {
    // correct drift so the door sits exactly where its progress says
    const [ox, oy] = this.offsetFor(this.open);
    const p = this.body.getPosition();
    if (Math.abs(p.x - (this.cx + ox)) > 0.002 || Math.abs(p.y - (this.cy + oy)) > 0.002) {
      this.body.setPosition(Vec2(this.cx + ox, this.cy + oy));
      this.syncFromBody();
    }
  }
}

// ---------------------------------------------------------------------------
// Fragile floors: give way under weight, or a heavy impact.
export class Fragile extends Entity {
  constructor(sim, x, y, hw, hh, opts = {}) {
    super(sim, 'fragile');
    this.hw = hw; this.hh = hh;
    this.x = x; this.y = y;
    this.strength = opts.strength != null ? opts.strength : 4;
    this.reinforced = this.strength >= 12;
    this.load = 0; this.acc = 0; this.peak = 0;
    this.stress = 0; // 0..1 for visuals
    this.body = makeBody(sim.world, { type: 'static', x, y, userData: this });
    addFixture(this.body, boxShape(hw, hh), { cat: CAT.TERRAIN, friction: 0.65 });
    this.snapPrev();
  }
  onImpulse(sum) { this.acc += sum; }
  postStep(dt) {
    const imp = this.acc;
    this.acc = 0;
    const raw = imp / dt / G;
    this.load += (raw - this.load) * (1 - Math.exp(-dt * 8));
    this.stress = clamp(this.load / (this.strength + 1), 0, 1);
    // A sharp blow: momentum delivered in one step. Measured in heft * tiles/s.
    const impactLimit = this.strength * 10 + 6;
    if (this.load > this.strength + 0.45 || imp > impactLimit) this.shatter();
  }
  shatter() {
    this.sim.emit({ type: 'break', x: this.x, y: this.y, hw: this.hw, hh: this.hh, reinforced: this.reinforced, id: this.id });
    this.destroy();
  }
}

// ---------------------------------------------------------------------------
// Balance beams: enormous levers. They report whether they hang level.
export class Beam extends Entity {
  // A balance: a bar on a pivot with two pans hanging from its ends. Loads act
  // on the bar only through the two hinges, so torque is exactly weight x arm.
  constructor(sim, def) {
    super(sim, 'beam');
    const px = def.px, py = def.py;
    const half = (def.len || 8) / 2;
    this.armL = def.arms ? def.arms[0] : half;
    this.armR = def.arms ? def.arms[1] : half;
    this.len = this.armL + this.armR;
    this.drop = def.drop != null ? def.drop : 2.2;
    this.panHW = (def.panWidth || 2.6) / 2;
    this.lip = def.lip != null ? def.lip : 0.45;
    this.limit = (def.limit || 14) * Math.PI / 180;
    this.signals = def.signals || {};
    this.tolerance = (def.tolerance || 2) * Math.PI / 180;
    this.levelTime = 0;
    this.w = def.w != null ? def.w : 3;
    this.name = 'Balance';
    this.state = 'level';
    this.pivot = { x: px, y: py };
    this.x = px; this.y = py;
    this.body = makeBody(sim.world, { x: px, y: py, userData: this, angularDamping: 3 });
    addFixture(this.body, boxShape(0.4, 0.2), { cat: CAT.PLATFORM, mask: 0 });
    // a massive bar keeps the hinge solver stiff under heavy loads
    setBodyMass(this.body, 40);
    this.joint = sim.world.createJoint(planckLib.RevoluteJoint({
      enableLimit: true, lowerAngle: -this.limit, upperAngle: this.limit,
      enableMotor: true, maxMotorTorque: def.friction != null ? def.friction : 2, motorSpeed: 0,
    }, sim.terrainBody, this.body, Vec2(px, py)));
    // pans: equal moments when empty, whatever the arms
    const longArm = Math.max(this.armL, this.armR);
    this.pans = [-1, 1].map((side) => {
      const arm = side < 0 ? this.armL : this.armR;
      const hx = px + side * arm, hy = py;
      const top = py - this.drop;
      const b = makeBody(sim.world, { x: hx, y: top - 0.12, userData: this, fixedRotation: true, linearDamping: 0.3 });
      const fo = { cat: CAT.PLATFORM, friction: 0.9 };
      addFixture(b, boxShape(this.panHW, 0.12), fo);
      addFixture(b, boxShape(0.08, this.lip / 2, { x: -this.panHW + 0.08, y: 0.12 + this.lip / 2 }), fo);
      addFixture(b, boxShape(0.08, this.lip / 2, { x: this.panHW - 0.08, y: 0.12 + this.lip / 2 }), fo);
      setBodyMass(b, 2.5 * longArm / arm);
      sim.world.createJoint(planckLib.RevoluteJoint({}, this.body, b, Vec2(hx, hy)));
      return { body: b, side, arm, x: hx, y: top - 0.12, a: 0, px: hx, py: top - 0.12, pa: 0, hx, hy };
    });
    this.arm = Math.max(0.5, Math.min(this.armL, this.armR));
    this.snapPrev();
  }
  snapPrev() { this.syncFromBody(); this.savePrev(); }
  savePrev() {
    super.savePrev();
    if (this.pans) for (const p of this.pans) { p.px = p.x; p.py = p.y; p.pa = p.a; }
  }
  syncFromBody() {
    super.syncFromBody();
    if (this.pans) {
      const c = Math.cos(this.a), sn = Math.sin(this.a);
      for (const p of this.pans) {
        const pos = p.body.getPosition();
        p.x = pos.x; p.y = pos.y; p.a = p.body.getAngle();
        p.hx = this.x + c * p.side * p.arm; p.hy = this.y + sn * p.side * p.arm;
      }
    }
  }
  preStep() {
    const b = this.body;
    let load = 0;
    for (const pan of this.pans) {
      pan.load = 0;
      for (let ce = pan.body.getContactList(); ce; ce = ce.next) {
        if (!ce.contact.isTouching()) continue;
        const o = ce.other;
        if (o.isDynamic() && o !== b) { const m = o.getMass(); load += m; pan.load += m; }
      }
    }
    // self-righting, scaled so one unit of imbalance always tips it clearly
    const k = G * (this.arm * 0.45 / this.limit + 0.9 * load + 1.5);
    let inertia = b.getInertia();
    for (const pan of this.pans) inertia += (pan.load + pan.body.getMass()) * pan.arm * pan.arm;
    const c = 1.6 * Math.sqrt(k * inertia);
    b.applyTorque(-k * b.getAngle() - c * b.getAngularVelocity(), true);
  }
  bounds() { return { x: this.x, y: this.y - this.drop / 2, hw: this.len / 2 + this.panHW, hh: this.drop / 2 + 0.5 }; }
  destroy() {
    if (this.pans) for (const p of this.pans) this.sim.world.destroyBody(p.body);
    super.destroy();
  }
  postStep(dt) {
    const a = this.body.getAngle();
    const av = this.body.getAngularVelocity();
    let st;
    const tip = Math.max(this.tolerance * 1.5, this.limit * 0.25);
    if (a > tip) st = 'left';
    else if (a < -tip) st = 'right';
    else if (Math.abs(a) < this.tolerance && Math.abs(av) < 0.12) st = 'level';
    else st = 'moving';
    if (st === 'level') this.levelTime += dt; else this.levelTime = 0;
    const isLevel = this.levelTime > 0.6;
    if (st !== this.state && (st === 'left' || st === 'right')) this.sim.emit({ type: 'beamTilt', x: this.x, y: this.y, id: this.id });
    if (isLevel && !this.isLevel) this.sim.emit({ type: 'beamLevel', x: this.x, y: this.y, id: this.id });
    this.state = st;
    this.isLevel = isLevel;
    const s = this.signals;
    if (s.level) this.sim.addSignalSource(s.level, isLevel);
    if (s.left) this.sim.addSignalSource(s.left, st === 'left');
    if (s.right) this.sim.addSignalSource(s.right, st === 'right');
  }
}

// ---------------------------------------------------------------------------
// Pulley lifts: two platforms joined by a rope over wheels.
export class PulleyLift extends Entity {
  constructor(sim, def) {
    super(sim, 'pulley');
    this.hw = def.width / 2; this.hh = 0.16;
    this.wheelY = def.wheelY;
    this.platforms = [];
    const mk = (x, y, pw) => {
      const b = makeBody(sim.world, { x, y, fixedRotation: true, userData: this, linearDamping: 0.6 });
      addFixture(b, boxShape(this.hw, this.hh), { cat: CAT.PLATFORM, friction: 0.9 });
      setBodyMass(b, pw);
      sim.world.createJoint(planckLib.PrismaticJoint({
        enableLimit: true, lowerTranslation: def.minY - y, upperTranslation: def.maxY - y,
      }, sim.terrainBody, b, Vec2(x, y), Vec2(0, 1)));
      return b;
    };
    this.a = 0;
    this.bodyA = mk(def.ax, def.ay, def.weightA || 1);
    this.bodyB = mk(def.bx, def.by, def.weightB || 1);
    this.weightA = def.weightA || 1; this.weightB = def.weightB || 1;
    sim.world.createJoint(planckLib.PulleyJoint({ collideConnected: false },
      this.bodyA, this.bodyB,
      Vec2(def.ax, def.wheelY), Vec2(def.bx, def.wheelY),
      Vec2(def.ax, def.ay), Vec2(def.bx, def.by), 1));
    this.ax = def.ax; this.bx = def.bx;
    this.ya = def.ay; this.yb = def.by; this.pya = this.ya; this.pyb = this.yb;
    this.x = (def.ax + def.bx) / 2; this.y = def.wheelY;
  }
  savePrev() { this.pya = this.ya; this.pyb = this.yb; }
  syncFromBody() { this.ya = this.bodyA.getPosition().y; this.yb = this.bodyB.getPosition().y; }
  snapPrev() { this.syncFromBody(); this.savePrev(); }
}

// ---------------------------------------------------------------------------
// Moving platforms follow a path; optionally only while a signal holds.
export class Platform extends Entity {
  constructor(sim, def) {
    super(sim, 'platform');
    this.path = def.path;
    this.hw = def.width / 2; this.hh = (def.height || 0.4) / 2;
    this.speed = def.speed || 2.5;
    this.signal = def.signal || null;
    this.loop = !!def.loop;
    this.pause = def.pause != null ? def.pause : 0.6;
    this.idx = 1; this.dirStep = 1; this.wait = 0;
    const p0 = this.path[0];
    this.x = p0.x; this.y = p0.y;
    this.body = makeBody(sim.world, { type: 'kinematic', x: p0.x, y: p0.y, userData: this });
    addFixture(this.body, boxShape(this.hw, this.hh), { cat: CAT.PLATFORM, friction: 0.9 });
    this.snapPrev();
  }
  preStep(dt) {
    const running = !this.signal || this.sim.signal(this.signal);
    if (!running || this.wait > 0) {
      if (this.wait > 0) this.wait -= dt;
      this.body.setLinearVelocity(Vec2(0, 0));
      return;
    }
    const t = this.path[this.idx];
    const p = this.body.getPosition();
    const dx = t.x - p.x, dy = t.y - p.y;
    const d = Math.hypot(dx, dy);
    const step = this.speed * dt;
    if (d <= step + 1e-6) {
      this.body.setLinearVelocity(Vec2(dx / dt, dy / dt));
      // advance
      if (this.loop) this.idx = (this.idx + 1) % this.path.length;
      else {
        if (this.idx + this.dirStep >= this.path.length || this.idx + this.dirStep < 0) this.dirStep *= -1;
        this.idx += this.dirStep;
      }
      this.wait = this.pause;
    } else {
      this.body.setLinearVelocity(Vec2(dx / d * this.speed, dy / d * this.speed));
    }
  }
}

// ---------------------------------------------------------------------------
// Vents: updrafts that lift anything lighter than their strength.
export class Vent extends Entity {
  constructor(sim, x0, y0, x1, y1, opts = {}) {
    super(sim, 'vent');
    this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1;
    this.x = (x0 + x1) / 2; this.y = (y0 + y1) / 2;
    this.hw = (x1 - x0) / 2; this.hh = (y1 - y0) / 2;
    this.strength = opts.strength || 2.5;
    this.lift = opts.lift || 9;
    this.signal = opts.signal || null;
    this.invert = !!opts.invert;
    this.on = true;
    this.snapPrev();
  }
  preStep() {
    let on = true;
    if (this.signal) { on = this.sim.signal(this.signal); if (this.invert) on = !on; }
    this.on = on;
    if (!on) return;
    for (const e of this.sim.entities) {
      if (!e.alive || !e.body || !e.weighable && e.type !== 'player') continue;
      if (!e.body.isDynamic()) continue;
      if (e.x < this.x0 || e.x > this.x1 || e.y < this.y0 || e.y > this.y1 + 0.5) continue;
      const w = e.w;
      if (w >= this.strength) continue;
      const b = e.body;
      const m = b.getMass();
      const v = b.getLinearVelocity();
      // fade near the top so things bob at the column's crown
      const top = Math.min(1, Math.max(0, (this.y1 - e.y) / 1.5));
      const target = this.lift * (1 - w / this.strength) * top;
      const gcancel = m * G * b.getGravityScale();
      const fy = gcancel * (0.4 + 0.6 * top) + m * 6 * (target - v.y);
      b.applyForceToCenter(Vec2(0, fy), true);
      e.inVent = 2;
    }
  }
}

// ---------------------------------------------------------------------------
// Gravity anomalies: the world coming apart.
export class Zone extends Entity {
  constructor(sim, x0, y0, x1, y1, opts = {}) {
    super(sim, 'zone');
    this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1;
    this.x = (x0 + x1) / 2; this.y = (y0 + y1) / 2;
    this.hw = (x1 - x0) / 2; this.hh = (y1 - y0) / 2;
    this.mode = opts.mode || 'null';
    this.factor = this.mode === 'null' ? 0 : this.mode === 'invert' ? -1 : this.mode === 'heavy' ? 2 : 1;
    this.period = opts.period || null; // [on, off]
    this.phase = opts.phase || 0;
    this.signal = opts.signal || null;
    this.invertSignal = !!opts.invertSignal;
    this.on = true;
    this.warn = 0; // seconds until switch on (for telegraphing)
    this.snapPrev();
  }
  preStep() {
    let on = true;
    if (this.period) {
      const [a, b] = this.period;
      const t = (this.sim.time + this.phase) % (a + b);
      on = t < a;
      this.warn = on ? 0 : (a + b - t);
      this.offIn = on ? a - t : 0;
    }
    if (this.signal) {
      let s = this.sim.signal(this.signal);
      if (this.invertSignal) s = !s;
      on = on && s;
    }
    if (on !== this.on) this.sim.emit({ type: on ? 'zoneOn' : 'zoneOff', x: this.x, y: this.y, id: this.id, mode: this.mode });
    this.on = on;
  }
  contains(x, y) { return x >= this.x0 && x <= this.x1 && y >= this.y0 && y <= this.y1; }
}

// ---------------------------------------------------------------------------
export class Exit extends Entity {
  constructor(sim, x, y) {
    super(sim, 'exit');
    this.x = x; this.y = y; this.hw = 0.55; this.hh = 1.0;
    this.snapPrev();
  }
}

export class Collectible extends Entity {
  constructor(sim, x, y) {
    super(sim, 'collectible');
    this.x = x; this.y = y; this.hw = 0.35; this.hh = 0.35;
    this.taken = false;
    this.snapPrev();
  }
}

// ---------------------------------------------------------------------------
// Heft cannons: fire bolts of compressed weight; anything hit grows heavier.
export class Turret extends Entity {
  constructor(sim, x, y, opts = {}) {
    super(sim, 'turret');
    this.x = x; this.y = y; this.hw = 0.5; this.hh = 0.5;
    this.dir = opts.dir || 'left';
    const d = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[this.dir];
    this.dx = d[0]; this.dy = d[1];
    this.period = opts.period || 2.2;
    this.timer = opts.delay != null ? opts.delay : this.period * 0.5;
    this.speed = opts.speed || 7;
    this.signal = opts.signal || null;
    this.invert = !!opts.invert;
    this.charge = 0;
    this.body = makeBody(sim.world, { type: 'static', x, y, userData: this });
    addFixture(this.body, boxShape(0.45, 0.45), { cat: CAT.TERRAIN });
    this.snapPrev();
  }
  preStep(dt) {
    let on = true;
    if (this.signal) { on = this.sim.signal(this.signal); if (this.invert) on = !on; }
    this.on = on;
    if (!on) { this.charge = Math.max(0, this.charge - dt * 2); return; }
    this.timer -= dt;
    this.charge = 1 - Math.max(0, this.timer) / this.period;
    if (this.timer <= 0) {
      this.timer += this.period;
      this.sim.fireBolt(this.x + this.dx * 0.62, this.y + this.dy * 0.62, this.dx * this.speed, this.dy * this.speed, this);
    }
  }
}
