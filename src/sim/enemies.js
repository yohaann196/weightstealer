import { G, CAT, DT, clamp } from './constants.js';
import { makeBody, addFixture, chamferShape, circleShape, Vec2 } from './physics.js';
import { Entity, mixWeighted, groundCheck, insideSolid } from './entity.js';

// Wardens: the Consortium's enforcers. They patrol, and shove intruders.
// Weigh them down and they can't take a step; weigh them nothing and they float off.
export class Warden extends Entity {
  constructor(sim, x, y, opts = {}) {
    super(sim, 'warden');
    this.name = 'Warden';
    this.weighable = true; this.mobile = true;
    this.w = opts.w != null ? opts.w : 4;
    this.maxW = 40;
    this.hw = 0.44; this.hh = 0.74;
    this.x = x; this.y = y;
    this.dir = opts.dir || -1;
    this.alert = 0;
    this.shoveCd = 0;
    this.turnCd = 0;
    this.walkPhase = 0;
    this.gdir = 1;
    this.sight = opts.sight || 9;
    this.patrol = opts.patrol !== false;
    this.body = makeBody(sim.world, { x, y, fixedRotation: true, userData: this });
    addFixture(this.body, chamferShape(this.hw, this.hh, 0.12), { friction: 0, cat: CAT.ENEMY });
    this.noDamping = true;
    this.applyWeight();
    this.snapPrev();
  }
  speedFactor() {
    if (this.w <= 4) return 1;
    return clamp((9 - this.w) / 5, 0, 1);
  }
  canSee(p) {
    if (!p || !p.alive) return false;
    const dx = p.x - this.x, dy = p.y - this.y;
    if (Math.abs(dx) > this.sight || Math.abs(dy) > 2.2) return false;
    // they only see what's in front of them (or right behind them)
    if (dx * this.dir < 0 && Math.abs(dx) > 1.6 && this.alert <= 0) return false;
    return this.sim.losClear(this.x, this.y + 0.3, p.x, p.y + 0.2, [this.body, p.body], true);
  }
  preStep(dt) {
    this.weightPreStep();
    if (this.gfactor !== 0) this.gdir = this.gfactor > 0 ? 1 : -1;
    const b = this.body;
    const v = b.getLinearVelocity();
    const m = b.getMass();
    if (this.shoveCd > 0) this.shoveCd -= dt;
    if (this.turnCd > 0) this.turnCd -= dt;
    const p = this.sim.player;
    const sf = this.speedFactor();
    this.anchored = sf <= 0.01 && this.w > 0;
    let ax = 0;
    if (this.grounded && this.w > 0) {
      if (this.canSee(p)) {
        this.alert = 1.5;
        const d = Math.sign(p.x - this.x);
        if (d !== 0 && Math.abs(p.x - this.x) > 0.3) this.dir = d;
      } else if (this.alert > 0) this.alert -= dt;
      const charging = this.alert > 0;
      if (this.patrol || charging) {
        // obstacle / ledge sensing
        const ahead = this.x + this.dir * (this.hw + 0.25);
        const wall = !this.sim.losClear(this.x, this.y - 0.2 * this.gdir, ahead + this.dir * 0.2, this.y - 0.2 * this.gdir, [b, p && p.body], false, true);
        const footY = this.y - (this.hh - 0.15) * this.gdir;
        const ledge = this.sim.losClear(ahead, footY, ahead, footY - 1.5 * this.gdir, [b], false, true);
        if (wall || ledge) {
          if (!charging && this.turnCd <= 0) { this.dir *= -1; this.turnCd = 0.4; }
          ax = 0;
        } else ax = this.dir;
      }
      const speed = (this.alert > 0 ? 4.4 : 2.0) * sf;
      const target = ax * speed + (this.ground ? this.ground.vx : 0);
      let F = m * clamp((target - v.x) / dt, -40, 40);
      const cap = 1.05 * this.w * G;
      F = clamp(F, -cap, cap);
      b.applyForceToCenter(Vec2(F, 0), true);
      if (ax) this.walkPhase += dt * Math.abs(v.x) * 2.2;
    } else {
      this.alert = Math.max(0, this.alert - dt);
    }
    this.moving = ax !== 0;
  }
  postStep(dt) {
    this.weightPostStep();
    const s = this.sim;
    const g = groundCheck(this.body, this.gdir);
    this.grounded = !!g && this.gfactor !== 0;
    this.ground = g;
    // Shove the thief on contact
    const p = s.player;
    if (p && p.alive && this.shoveCd <= 0 && s.state === 'play' && this.w > 0 && !this.anchored) {
      const b = p.bounds();
      if (Math.abs(b.x - this.x) < b.hw + this.hw + 0.08 && Math.abs(b.y - this.y) < b.hh + this.hh + 0.02) {
        const d = Math.sign(p.x - this.x) || this.dir;
        const J = 9 * Math.min(this.w, 6);
        p.body.applyLinearImpulse(Vec2(d * J, J * 0.55 * p.gdir), p.body.getPosition(), true);
        p.stun = 0.35;
        this.shoveCd = 0.8;
        s.emit({ type: 'shove', x: (p.x + this.x) / 2, y: p.y, dir: d });
      }
    }
    if (insideSolid(s.world, this.x, this.y, this.body)) return this.die('crushed');
    if (this.y < -5 || this.y > s.height + 10 || this.x < -6 || this.x > s.width + 6) {
      s.emit({ type: 'lost', x: this.x, y: this.y, id: this.id });
      this.destroy();
    }
  }
  onImpulse(sum, other) {
    // crushed by a heavy blow
    if (sum > 70 && other && other.mobile) this.pendingCrush = true;
  }
  die(cause) {
    if (!this.alive) return;
    const s = this.sim;
    s.emit({ type: 'enemyDown', kind: 'warden', x: this.x, y: this.y, cause });
    const w = this.w, x = this.x, y = this.y;
    this.destroy();
    if (w > 0) s.spawnScrap(x, y, w);
  }
  lateUpdate() {
    if (this.pendingCrush && this.alive) this.die('crushed');
  }
}
mixWeighted(Warden);

// Leech drones: hover close and drain heft out of the world. Rotors can only
// lift so much — give one enough weight and it drops like a stone.
export class Drone extends Entity {
  constructor(sim, x, y, opts = {}) {
    super(sim, 'drone');
    this.name = 'Leech Drone';
    this.weighable = true; this.mobile = true;
    this.w = opts.w != null ? opts.w : 1;
    this.maxW = 40;
    this.lift = opts.lift || 3;
    this.r = 0.42; this.hw = 0.42; this.hh = 0.42;
    this.x = x; this.y = y;
    this.homeX = x; this.homeY = y;
    this.leash = opts.leash || 9;
    this.drainTimer = 0;
    this.draining = false;
    this.spin = 0;
    this.t = ((x * 7.13 + y * 3.71) % 10 + 10) % 10; // deterministic phase from position
    this.body = makeBody(sim.world, { x, y, fixedRotation: true, userData: this });
    addFixture(this.body, circleShape(this.r), { friction: 0.3, cat: CAT.ENEMY, restitution: 0.1 });
    this.noDamping = true;
    this.applyWeight();
    this.snapPrev();
  }
  preStep(dt) {
    this.weightPreStep();
    this.t += dt;
    const b = this.body;
    this.stalled = this.w > this.lift;
    const p = this.sim.player;
    this.spin += dt * (this.stalled ? 6 : 40);
    if (this.stalled || this.gfactor === 0 && this.w > this.lift) return;
    const m = b.getMass();
    let tx = this.homeX + Math.sin(this.t * 0.7) * 1.2, ty = this.homeY + Math.sin(this.t * 1.3) * 0.3;
    this.chasing = false;
    if (p && p.alive && Math.hypot(p.x - this.homeX, p.y - this.homeY) < this.leash &&
      this.sim.losClear(this.x, this.y, p.x, p.y, [b, p.body], true)) {
      tx = p.x - p.facing * 0.4; ty = p.y + 1.6 * p.gdir;
      this.chasing = true;
    }
    const v = b.getLinearVelocity();
    let axx = clamp(6 * (tx - this.x) - 3 * v.x, -16, 16);
    let ayy = clamp(6 * (ty - this.y) - 3 * v.y, -16, 16);
    const cancel = m * G * b.getGravityScale();
    b.applyForceToCenter(Vec2(m * axx, cancel + m * ayy), true);
  }
  postStep(dt) {
    this.weightPostStep();
    const s = this.sim;
    const p = s.player;
    this.draining = false;
    if (!this.stalled && p && p.alive && s.state === 'play') {
      const d = Math.hypot(p.x - this.x, p.y - this.y);
      if (d < 3.2 && s.losClear(this.x, this.y, p.x, p.y, [this.body, p.body], true)) {
        this.draining = true;
        this.drainTimer += dt;
        if (this.drainTimer >= 0.9) {
          this.drainTimer = 0;
          if (p.res > 0) { p.res--; s.emit({ type: 'drain', x: this.x, y: this.y, px: p.x, py: p.y, from: 'res' }); }
          else if (p.w > 1) { p.setWeight(p.w - 1); s.emit({ type: 'drain', x: this.x, y: this.y, px: p.x, py: p.y, from: 'self' }); }
        }
      } else this.drainTimer = Math.max(0, this.drainTimer - dt);
    } else this.drainTimer = 0;
    if (this.stalled && this.lastDv > 6 && this.w > this.lift) return this.die('smashed');
    if (this.y < -5 || this.y > s.height + 10) { s.emit({ type: 'lost', x: this.x, y: this.y, id: this.id }); this.destroy(); }
  }
  die(cause) {
    if (!this.alive) return;
    const s = this.sim;
    s.emit({ type: 'enemyDown', kind: 'drone', x: this.x, y: this.y, cause });
    const w = this.w, x = this.x, y = this.y;
    this.destroy();
    if (w > 0) s.spawnScrap(x, y, w);
  }
}
mixWeighted(Drone);
