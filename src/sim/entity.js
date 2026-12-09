import { G, CAT, DT, weightMass, weightGravityScale, weightDamping, weightFallCap } from './constants.js';
import { Vec2, setBodyMass } from './physics.js';

export class Entity {
  constructor(sim, type) {
    this.sim = sim;
    this.type = type;
    this.id = sim.nextId++;
    this.alive = true;
    this.x = 0; this.y = 0; this.a = 0;
    this.px = 0; this.py = 0; this.pa = 0;
    this.body = null;
    this.weighable = false;
  }
  savePrev() { this.px = this.x; this.py = this.y; this.pa = this.a; }
  syncFromBody() {
    if (!this.body) return;
    const p = this.body.getPosition();
    this.x = p.x; this.y = p.y; this.a = this.body.getAngle();
  }
  snapPrev() { this.syncFromBody(); this.px = this.x; this.py = this.y; this.pa = this.a; }
  preStep(dt) {}
  postStep(dt) {}
  onImpulse(sum, other) {}
  bounds() { return { x: this.x, y: this.y, hw: this.hw || 0.5, hh: this.hh || 0.5 }; }
  destroy() {
    if (!this.alive) return;
    this.alive = false;
    if (this.body) {
      this.sim.world.destroyBody(this.body);
      this.body = null;
    }
  }
}

// Shared behaviour for dynamic bodies whose weight can be changed.
export const WeightedBody = {
  applyWeight() {
    if (!this.body) return;
    setBodyMass(this.body, weightMass(this.w));
    this.body.setLinearDamping(this.noDamping ? 0 : weightDamping(this.w));
  },
  setWeight(w) {
    this.w = w;
    this.applyWeight();
  },
  // Applies gravity zones; called every pre-step.
  weightPreStep() {
    const f = this.sim.gravityFactorAt(this.x, this.y);
    this.gfactor = f;
    this.gs = weightGravityScale(this.w) * f;
    this.body.setGravityScale(this.gs);
    const v = this.body.getLinearVelocity();
    this.vPrevX = v.x; this.vPrevY = v.y;
  },
  weightPostStep() {
    const b = this.body;
    const v = b.getLinearVelocity();
    const cap = weightFallCap(this.w);
    let vy = v.y, changed = false;
    if (this.gs > 0 && vy < -cap) { vy = -cap; changed = true; }
    else if (this.gs < 0 && vy > cap) { vy = cap; changed = true; }
    if (changed) b.setLinearVelocity(Vec2(v.x, vy));
    // impact detection for feedback (sounds, dust)
    const gdy = -G * (this.gs || 0) * DT;
    const dvx = v.x - this.vPrevX, dvy = v.y - this.vPrevY - gdy;
    const dv = Math.sqrt(dvx * dvx + dvy * dvy);
    const imp = dv * Math.max(this.w, 0.3);
    if (dv > 3.2 && imp > 2.5 && (this.impactCd || 0) <= 0) {
      this.sim.emit({ type: 'impact', x: this.x, y: this.y - (this.hh || 0.4), mag: imp, w: this.w, kind: this.type, id: this.id });
      this.impactCd = 0.12;
    }
    if (this.impactCd > 0) this.impactCd -= DT;
    this.lastDv = dv;
  },
};

export function mixWeighted(cls) {
  Object.assign(cls.prototype, WeightedBody);
}

// Ground contact query used by walkers (player and wardens).
export function groundCheck(body, gdir) {
  let best = null;
  for (let ce = body.getContactList(); ce; ce = ce.next) {
    const c = ce.contact;
    if (!c.isTouching()) continue;
    const fa = c.getFixtureA(), fb = c.getFixtureB();
    if (fa.isSensor() || fb.isSensor()) continue;
    const wm = c.getWorldManifold(null);
    if (!wm) continue;
    let ny = wm.normal.y;
    let nx = wm.normal.x;
    const otherFix = fa.getBody() === body ? fb : fa;
    if (fa.getBody() === body) { ny = -ny; nx = -nx; }
    if (ny * gdir > 0.55) {
      const other = otherFix.getBody();
      const pt = wm.points && wm.points[0] ? wm.points[0] : body.getPosition();
      const gv = other.getLinearVelocityFromWorldPoint(pt);
      if (!best || ny * gdir > best.ny) best = { body: other, vx: gv.x, vy: gv.y, ny: ny * gdir, nx };
    }
  }
  return best;
}

// Returns true if a static/kinematic fixture contains the point (being crushed).
export function insideSolid(world, x, y, ignoreBody) {
  let hit = false;
  const p = Vec2(x, y);
  world.queryAABB({ lowerBound: Vec2(x - 0.01, y - 0.01), upperBound: Vec2(x + 0.01, y + 0.01) }, (f) => {
    const b = f.getBody();
    if (b === ignoreBody || f.isSensor() || b.isDynamic()) return true;
    if (f.testPoint(p)) { hit = true; return false; }
    return true;
  });
  return hit;
}
