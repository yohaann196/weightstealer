import { G, CAT, DT, MAX_SELF_WEIGHT, weightMass, weightGravityScale, weightFallCap, clamp } from './constants.js';
import { makeBody, addFixture, chamferShape, Vec2, setBodyMass } from './physics.js';
import { Entity, groundCheck, insideSolid } from './entity.js';

const TRACTION = 1.05;

export function playerSpeed(w) {
  const t = [4.6, 7.2, 7.0, 6.6, 5.9, 5.2, 4.5, 3.9, 3.4, 3.0, 2.7, 2.5, 2.3];
  return t[clamp(w, 0, t.length - 1)];
}
export function playerJump(w) {
  const t = [0, 14.2, 14.55, 14.2, 12.25, 10.1, 8.5, 0, 0, 0, 0, 0, 0];
  return t[clamp(w, 0, t.length - 1)];
}
// Lighter thieves hang in the air longer.
function airGravity(w) {
  if (w === 1) return 0.6;
  if (w === 2) return 0.8;
  return 1;
}

export class Player extends Entity {
  constructor(sim, x, y, opts) {
    super(sim, 'player');
    this.hw = 0.34; this.hh = 0.72;
    this.x = x; this.y = y;
    this.w = opts.selfWeight;
    this.res = opts.reservoir;
    this.cap = opts.capacity;
    this.mobile = true;
    this.facing = 1;
    this.grounded = false;
    this.ground = null;
    this.coyote = 0; this.jumpBuf = 0; this.jumping = false;
    this.gdir = 1; this.gfactor = 1;
    this.flip = 0; // visual: 0 upright, 1 inverted
    this.airTime = 0;
    this.landImpact = 0;
    this.runPhase = 0;
    this.moveX = 0;
    this.shoveCd = 0;
    this.stun = 0;
    this.body = makeBody(sim.world, { x, y, fixedRotation: true, bullet: true, userData: this });
    addFixture(this.body, chamferShape(this.hw, this.hh, 0.14), { friction: 0, cat: CAT.PLAYER });
    this.applyWeight();
    this.snapPrev();
  }
  applyWeight() {
    if (this.body) setBodyMass(this.body, weightMass(this.w));
  }
  setWeight(w) {
    this.w = w;
    this.applyWeight();
  }
  preStep(input, dt) {
    const s = this.sim;
    const b = this.body;
    const controllable = s.state === 'play' && this.stun <= 0;
    const ax = controllable ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
    this.moveX = ax;
    if (this.stun > 0) this.stun -= dt;
    if (this.shoveCd > 0) this.shoveCd -= dt;

    const f = s.gravityFactorAt(this.x, this.y);
    this.gfactor = f;
    if (f !== 0) this.gdir = f > 0 ? 1 : -1;
    let gs = weightGravityScale(this.w) * f;
    if (!this.grounded && this.w > 0) gs *= airGravity(this.w);
    b.setGravityScale(gs);
    this.gs = gs;

    const v = b.getLinearVelocity();
    const m = b.getMass();
    if (f === 0 && this.w > 0) {
      // Weightless water-like drifting: steer in any direction, slower when heavy.
      const ay = controllable ? ((input.up || input.jumpHeld) ? 1 : 0) - (input.down ? 1 : 0) : 0;
      const sp = 5.6 / (1 + this.w * 0.17);
      const acc = 16 / (1 + this.w * 0.08);
      const fx = m * clamp((ax * sp - v.x) / dt, -acc, acc) * (ax ? 1 : 0.35);
      const fy = m * clamp((ay * sp - v.y) / dt, -acc, acc) * (ay ? 1 : 0.35);
      b.applyForceToCenter(Vec2(fx, fy), true);
      if (ax) this.facing = ax;
      this.swimming = true;
      this.vPrevY = v.y;
      return;
    }
    this.swimming = false;
    const gvx = this.grounded && this.ground ? this.ground.vx : 0;
    let maxSpeed = playerSpeed(this.w);
    // pushing things is slow, careful work
    if (this.grounded && ax !== 0 && this.pushDir === ax) maxSpeed = Math.min(maxSpeed, 3.2);
    const target = ax * maxSpeed + gvx;
    const dv = target - v.x;
    let accel;
    if (this.grounded) accel = ax ? 62 : 80;
    else accel = ax ? 34 : (this.w === 0 || f === 0 ? 2 : 6);
    let F = m * clamp(dv / dt, -accel, accel);
    if (this.grounded) {
      const cap = TRACTION * Math.max(this.w, 0.4) * G;
      F = clamp(F, -cap, cap);
    }
    b.applyForceToCenter(Vec2(F, 0), true);
    if (ax) this.facing = ax;

    // Jumping
    if (controllable && input.jumpPressed) this.jumpBuf = 0.13;
    if (this.jumpBuf > 0) this.jumpBuf -= dt;
    if (this.grounded) this.coyote = 0.1; else if (this.coyote > 0) this.coyote -= dt;
    const jv = playerJump(this.w);
    if (this.jumpBuf > 0 && this.coyote > 0 && f !== 0) {
      if (jv > 0) {
        const gvy = this.ground ? this.ground.vy * this.gdir : 0;
        const vy = (jv + Math.max(0, gvy)) * this.gdir;
        b.setLinearVelocity(Vec2(v.x, vy));
        this.jumpBuf = 0; this.coyote = 0; this.jumping = true; this.grounded = false;
        if (this.ground && this.ground.body.isDynamic()) {
          this.ground.body.applyLinearImpulse(Vec2(0, -m * jv * 0.35 * this.gdir), b.getPosition(), true);
        }
        s.emit({ type: 'jump', x: this.x, y: this.y - this.hh * this.gdir, w: this.w });
      } else if (this.jumpBuf > 0.12) {
        s.emit({ type: 'tooHeavy', x: this.x, y: this.y });
      }
    }
    if (this.jumping && controllable && !input.jumpHeld && v.y * this.gdir > 0) {
      const v2 = b.getLinearVelocity();
      b.setLinearVelocity(Vec2(v2.x, v2.y * 0.45));
      this.jumping = false;
    }
    this.vPrevY = v.y;
  }
  postStep(dt) {
    const s = this.sim;
    const b = this.body;
    this.syncFromBody();
    const v = b.getLinearVelocity();
    // Terminal velocity
    const cap = this.w === 0 ? 4 : weightFallCap(this.w) * (this.w >= 3 ? 0.72 : 0.9);
    if (this.gs > 0 && v.y < -cap) b.setLinearVelocity(Vec2(v.x, -cap));
    else if (this.gs < 0 && v.y > cap) b.setLinearVelocity(Vec2(v.x, cap));

    const g = groundCheck(b, this.gdir);
    this.pushDir = 0;
    let pushed = null;
    for (let ce = b.getContactList(); ce; ce = ce.next) {
      const c = ce.contact;
      if (!c.isTouching() || c.getFixtureA().isSensor() || c.getFixtureB().isSensor()) continue;
      const other = c.getFixtureA().getBody() === b ? c.getFixtureB().getBody() : c.getFixtureA().getBody();
      if (!other.isDynamic()) continue;
      const wm = c.getWorldManifold(null);
      if (!wm) continue;
      let nx = wm.normal.x;
      if (c.getFixtureA().getBody() === b) nx = -nx;
      if (nx < -0.7) { this.pushDir = 1; pushed = other.getUserData(); } else if (nx > 0.7) { this.pushDir = -1; pushed = other.getUserData(); }
    }
    // Leaning on something that will not budge: tell the player why.
    const gvx0 = g ? g.vx || 0 : 0;
    if (this.grounded && this.moveX && this.pushDir === this.moveX && pushed && pushed.weighable && Math.abs(v.x - gvx0) < 0.35) {
      this.stallT = (this.stallT || 0) + dt;
      if (this.stallT > 0.6 && !(this.stallCd > 0)) {
        s.emit({ type: 'stall', id: pushed.id, x: pushed.x, y: pushed.y, w: pushed.w, you: this.w, heavy: pushed.w > this.w + 1, kind: pushed.type });
        this.stallCd = 3;
      }
    } else this.stallT = 0;
    if (this.stallCd > 0) this.stallCd -= dt;
    const wasGrounded = this.grounded;
    this.grounded = !!g && this.gfactor !== 0 && this.w > 0;
    this.ground = g;
    if (this.grounded) {
      if (!wasGrounded && this.airTime > 0.08) {
        const fall = Math.abs(this.vPrevY);
        this.landImpact = Math.min(1, fall / 22);
        s.emit({ type: 'land', x: this.x, y: this.y - this.hh * this.gdir, mag: fall, w: this.w });
      }
      this.airTime = 0;
      if (v.y * this.gdir <= 0.01) this.jumping = false;
    } else this.airTime += dt;
    this.landImpact = Math.max(0, this.landImpact - dt * 4);
    if (this.grounded && this.moveX) this.runPhase += dt * Math.abs(v.x - (g ? g.vx : 0)) * 1.9;
    // visual flip toward gravity direction
    const tf = this.gdir < 0 ? 1 : 0;
    this.flip += (tf - this.flip) * Math.min(1, dt * 10);

    // Crushed?
    if (insideSolid(s.world, this.x, this.y, b) || insideSolid(s.world, this.x, this.y + 0.35, b) && insideSolid(s.world, this.x, this.y - 0.35, b)) {
      s.killPlayer('crushed');
      return;
    }
    if (this.y < -4) s.killPlayer('fell');
    else if (this.y > s.height + 1.5) s.killPlayer('drifted');
    else if (this.x < -3 || this.x > s.width + 3) s.killPlayer('fell');
  }
  bounds() { return { x: this.x, y: this.y, hw: this.hw, hh: this.hh }; }
  get hand() {
    return { x: this.x + this.facing * 0.32, y: this.y + 0.15 * this.gdir };
  }
}
