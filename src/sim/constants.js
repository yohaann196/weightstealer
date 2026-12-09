// Core simulation constants. Units: 1 world unit = 1 tile. Weight is measured in
// integer "heft" units; a body's physical mass equals its heft.

export const G = 30;               // gravity magnitude (tiles / s^2)
export const DT = 1 / 120;         // fixed simulation step
export const VEL_ITERS = 10;
export const POS_ITERS = 8;

export const MAX_OBJECT_WEIGHT = 40;
export const MAX_SELF_WEIGHT = 12;
export const PLAYER_BASE_WEIGHT = 3;

export const TRANSFER_RANGE = 8.5;     // how far the Tare reaches
export const TRANSFER_INTERVAL = 0.16; // seconds between units while holding

// Collision categories
export const CAT = {
  TERRAIN: 0x0001,
  PLAYER: 0x0002,
  OBJECT: 0x0004,
  ENEMY: 0x0008,
  PLATFORM: 0x0010,
};
export const MASK_ALL = 0xffff;

// Physical response to weight. Everything that has weight goes through here so
// the rules are the same for crates, enemies and the thief alike.
export function weightMass(w) {
  return w > 0 ? w : 0.08;
}
export function weightGravityScale(w) {
  return w > 0 ? 1 : -0.14; // weightless things drift gently upward
}
export function weightDamping(w) {
  if (w <= 0) return 2.2;
  if (w === 1) return 0.9;
  if (w === 2) return 0.35;
  return 0.04;
}
// Terminal fall speed. Light things flutter; heavy things plummet.
export function weightFallCap(w) {
  if (w <= 0) return 4;
  if (w === 1) return 5;
  if (w === 2) return 10;
  return 26;
}
export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
export function lerp(a, b, t) {
  return a + (b - a) * t;
}
export function approach(v, target, step) {
  if (v < target) return Math.min(v + step, target);
  return Math.max(v - step, target);
}
