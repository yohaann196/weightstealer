import * as planck from 'planck';
import { CAT, MASK_ALL } from './constants.js';

export const Vec2 = planck.Vec2;

export function createWorld(gravity) {
  return new planck.World({ gravity: { x: 0, y: -gravity }, allowSleep: false });
}

export function boxShape(hw, hh, center, angle) {
  return new planck.Box(hw, hh, center ? planck.Vec2(center.x, center.y) : undefined, angle || 0);
}

// Rectangle with chamfered corners; avoids snagging on tile seams.
export function chamferShape(hw, hh, c) {
  return new planck.Polygon([
    planck.Vec2(-hw + c, -hh),
    planck.Vec2(hw - c, -hh),
    planck.Vec2(hw, -hh + c),
    planck.Vec2(hw, hh - c),
    planck.Vec2(hw - c, hh),
    planck.Vec2(-hw + c, hh),
    planck.Vec2(-hw, hh - c),
    planck.Vec2(-hw, -hh + c),
  ]);
}

export function circleShape(r) {
  return new planck.Circle(r);
}

export function makeBody(world, opts) {
  const body = world.createBody({
    type: opts.type || 'dynamic',
    position: planck.Vec2(opts.x, opts.y),
    angle: opts.angle || 0,
    fixedRotation: !!opts.fixedRotation,
    bullet: !!opts.bullet,
    linearDamping: opts.linearDamping || 0,
    angularDamping: opts.angularDamping != null ? opts.angularDamping : 0.1,
    gravityScale: opts.gravityScale != null ? opts.gravityScale : 1,
    allowSleep: false,
  });
  if (opts.userData) body.setUserData(opts.userData);
  return body;
}

export function addFixture(body, shape, opts = {}) {
  return body.createFixture({
    shape,
    density: opts.density != null ? opts.density : 1,
    friction: opts.friction != null ? opts.friction : 0.6,
    restitution: opts.restitution || 0,
    isSensor: !!opts.isSensor,
    filterCategoryBits: opts.cat || CAT.OBJECT,
    filterMaskBits: opts.mask != null ? opts.mask : MASK_ALL,
    userData: opts.userData || null,
  });
}

// Sets a body's total mass while keeping its shape's mass distribution.
export function setBodyMass(body, mass) {
  let area = 0;
  for (let f = body.getFixtureList(); f; f = f.getNext()) {
    if (f.isSensor()) continue;
    area += shapeArea(f.getShape());
  }
  if (area <= 0) return;
  const density = mass / area;
  for (let f = body.getFixtureList(); f; f = f.getNext()) {
    if (!f.isSensor()) f.setDensity(density);
  }
  body.resetMassData();
}

export function shapeArea(shape) {
  const t = shape.getType();
  if (t === 'circle') return Math.PI * shape.getRadius() * shape.getRadius();
  if (t === 'polygon') {
    const v = shape.m_vertices;
    let a = 0;
    for (let i = 0; i < v.length; i++) {
      const p = v[i];
      const q = v[(i + 1) % v.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) / 2;
  }
  return 0;
}

export const planckLib = planck;
