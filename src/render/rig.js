// A jointed figure shared by Wren and the cutscene cast: pelvis, spine, chest,
// neck and head, two-part arms and legs with feet. Everything is posed with
// joint angles, so animation is a matter of choosing a target pose each frame
// and easing the joints toward it.
//
// Local frame: the figure faces +x, up is +y, its feet rest on y = 0. Positive
// swing (rotation.z) on a hanging limb moves it forward.
import * as THREE from 'three';
import { getMaterials, HEFT } from './materials.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

export const STYLES = {
  wren: { scale: 1, coat: 0x2d3a48, coatDark: 0x1c2430, legs: 0x1c2430, skin: 0xd9a88a, hair: 0x2d3a48, boots: 0x4a3326, cloak: true },
  tamsin: { scale: 0.95, coat: 0x8a5a32, coatDark: 0x4a3020, legs: 0x3c3a36, skin: 0xc58c68, hair: 0x2b1a12, boots: 0x3a2618, skirt: 0.36, goggles: true },
  kell: { scale: 1.2, coat: 0x1c1a24, coatDark: 0x0e0d12, legs: 0x121116, skin: 0xe2c4ac, hair: 0xb9b2aa, boots: 0x0a0a0c, skirt: 0.62, tophat: true },
  worker: { scale: 1.0, coat: 0x4f5862, coatDark: 0x2a2e34, legs: 0x34302c, skin: 0xd0a080, hair: 0x3a2a20, boots: 0x2e241c, skirt: 0.3, cap: true },
  child: { scale: 0.68, coat: 0x9a4436, coatDark: 0x5a2418, legs: 0x3a3430, skin: 0xd8a888, hair: 0x5a3a20, boots: 0x3a2618, skirt: 0.26, bowl: true },
};

const LEG = 0.3, SHIN = 0.3, FOOT_H = 0.07;
export const HIP_H = LEG + SHIN + FOOT_H; // pelvis height when standing straight

function m(geo, mat, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}
function grp(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Hair that covers the crown and the back of the head, open at the face (+x).
const hairShell = (r, mat, y = 0) => m(new THREE.SphereGeometry(r, 16, 12, Math.PI * 1.28, Math.PI * 1.44, 0, Math.PI * 0.72), mat, -0.004, y, 0);

export const POSE_KEYS = ['pelvisY', 'pelvisX', 'lean', 'twist', 'chest', 'headPitch', 'headTilt', 'headYaw',
  'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR', 'legOutL', 'legOutR',
  'shL', 'outL', 'elbL', 'twL', 'shR', 'outR', 'elbR', 'twR', 'skirt'];
export function restPose() {
  const p = {};
  for (const k of POSE_KEYS) p[k] = 0;
  p.outL = 0.08; p.outR = 0.08; p.elbL = 0.15; p.elbR = 0.15;
  return p;
}

export class Rig {
  constructor(style = 'wren', opts = {}) {
    const S = typeof style === 'string' ? STYLES[style] : style;
    this.S = S;
    this.kind = typeof style === 'string' ? style : 'custom';
    const M = getMaterials();
    const own = [];
    const mat = (c, o = {}) => { const x = new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.88 }, o)); own.push(x); return x; };
    const coat = opts.coatMat || mat(S.coat), coatDark = opts.coatDarkMat || mat(S.coatDark), legs = mat(S.legs);
    const skin = mat(S.skin, { roughness: 0.65 }), hair = mat(S.hair, { roughness: 1 }), boots = mat(S.boots, { roughness: 0.7 });
    this.mats = own;
    this.root = new THREE.Group();
    this.root.scale.setScalar(S.scale);
    const pelvis = this.pelvis = grp(this.root, 0, HIP_H, 0);
    pelvis.add(m(new THREE.SphereGeometry(0.13, 12, 8), legs, 0, 0.02, 0)).scale.set(1, 0.8, 1.15);

    // legs
    const legSide = (side) => {
      const hip = grp(pelvis, 0, -0.02, side * 0.095);
      hip.rotation.order = 'ZXY';
      hip.add(m(new THREE.CapsuleGeometry(0.075, LEG - 0.08, 4, 8), legs, 0, -LEG / 2, 0));
      const knee = grp(hip, 0, -LEG, 0);
      knee.add(m(new THREE.CapsuleGeometry(0.065, SHIN - 0.08, 4, 8), legs, 0, -SHIN / 2, 0));
      knee.add(m(new THREE.CylinderGeometry(0.072, 0.064, 0.14, 8), boots, 0, -SHIN + 0.09, 0));
      const ankle = grp(knee, 0, -SHIN, 0);
      ankle.add(m(new THREE.BoxGeometry(0.19, 0.07, 0.11), boots, 0.04, -0.035, 0));
      return { hip, knee, ankle };
    };
    this.legL = legSide(-1); this.legR = legSide(1);

    // coat skirt hangs from the pelvis and swings with the stride
    if (S.skirt) {
      const L = S.skirt;
      const prof = [new THREE.Vector2(0.17, 0.1), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.25, -L * 0.6), new THREE.Vector2(0.3, -L), new THREE.Vector2(0.27, -L - 0.01)];
      const sk = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), coat);
      sk.material.side = THREE.DoubleSide;
      sk.castShadow = true;
      sk.scale.set(1, 1, 0.82);
      this.skirt = grp(pelvis, 0, 0.04, 0);
      this.skirt.add(sk);
    }

    // spine, torso and chest
    const spine = this.spine = grp(pelvis, 0, 0.05, 0);
    const torsoProf = [new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.15, 0.0), new THREE.Vector2(0.17, 0.12), new THREE.Vector2(0.19, 0.25), new THREE.Vector2(0.16, 0.33), new THREE.Vector2(0.0, 0.36)];
    const torso = m(new THREE.LatheGeometry(torsoProf, 14), coat, 0, 0, 0);
    torso.scale.set(1, 1, 1.12);
    spine.add(torso);
    const chest = this.chest = grp(spine, 0, 0.26, 0);
    if (S.cloak) {
      // Wren's hooded cloak: falls from the shoulders to mid-thigh
      const prof = [new THREE.Vector2(0.0, 0.1), new THREE.Vector2(0.17, 0.08), new THREE.Vector2(0.23, -0.02), new THREE.Vector2(0.25, -0.2), new THREE.Vector2(0.3, -0.42), new THREE.Vector2(0.33, -0.56), new THREE.Vector2(0.0, -0.56)];
      const cl = m(new THREE.LatheGeometry(prof, 16), coat, 0, 0, 0);
      cl.scale.set(1, 1, 0.82);
      this.cloak = grp(chest, 0, 0, 0);
      this.cloak.add(cl);
      const belt = m(new THREE.TorusGeometry(0.2, 0.028, 6, 18), M.leather, 0, -0.27, 0);
      belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.85, 1);
      chest.add(belt);
    }
    // neck & head
    const neck = this.neck = grp(chest, 0, 0.1, 0);
    neck.add(m(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 8), skin, 0, 0.03, 0));
    const head = this.head = grp(neck, 0, 0.13, 0);
    head.add(m(new THREE.SphereGeometry(0.155, 18, 14), skin, 0.015, 0, 0));
    this.eyes = [];
    const eyeMat = opts.eyeMat || mat(0x1a1210, { roughness: 0.3 });
    for (const s of [-1, 1]) {
      const e = m(new THREE.SphereGeometry(0.026, 8, 6), eyeMat, 0.15, 0.02, s * 0.056);
      head.add(e);
      this.eyes.push(e);
    }
    // the nose gives the face a direction
    head.add(m(new THREE.ConeGeometry(0.025, 0.06, 6), skin, 0.175, -0.025, 0)).rotation.z = -Math.PI / 2;
    if (S.cloak) {
      const hood = m(new THREE.SphereGeometry(0.2, 18, 12, Math.PI * 1.36, Math.PI * 1.28), coat, 0, 0.02, 0);
      head.add(hood);
      const tip = m(new THREE.ConeGeometry(0.09, 0.2, 8), coat, -0.16, 0.08, 0);
      tip.rotation.z = Math.PI * 0.62;
      head.add(tip);
      // the red scarf pulled up over the mouth and nose
      const mask = m(new THREE.SphereGeometry(0.166, 18, 8, 0, TAU, Math.PI * 0.55, Math.PI * 0.3), M.scarf, 0.012, 0.0, 0);
      head.add(mask);
    }
    if (S.goggles) {
      head.add(m(new THREE.SphereGeometry(0.163, 16, 12, 0, TAU, 0, Math.PI * 0.36), hair, 0, 0.01, 0));
      head.add(hairShell(0.162, hair, 0.005));
      head.add(m(new THREE.SphereGeometry(0.07, 10, 8), hair, -0.14, 0.09, 0));
      const strap = m(new THREE.TorusGeometry(0.152, 0.016, 6, 20), M.leather, 0, 0.075, 0);
      strap.rotation.x = Math.PI / 2;
      head.add(strap);
      const lensMat = mat(0x6fe8ff, { emissive: 0x2a8a9a, emissiveIntensity: 0.7, roughness: 0.2 });
      for (const s of [-1, 1]) {
        const ring = m(new THREE.TorusGeometry(0.042, 0.016, 8, 14), M.brass, 0.135, 0.1, s * 0.052);
        ring.rotation.y = Math.PI / 2;
        const lens = m(new THREE.CircleGeometry(0.038, 12), lensMat, 0.14, 0.1, s * 0.052);
        lens.rotation.y = Math.PI / 2;
        head.add(ring, lens);
      }
      // satchel strap across the chest, bag at the hip
      const sash = m(new THREE.TorusGeometry(0.2, 0.018, 6, 20), M.leather, 0, -0.12, 0);
      sash.rotation.set(Math.PI / 2, 0.6, 0);
      chest.add(sash);
      pelvis.add(m(new THREE.BoxGeometry(0.18, 0.16, 0.08), M.leather, -0.05, 0.02, 0.22));
    }
    if (S.tophat) {
      head.add(m(new THREE.SphereGeometry(0.162, 16, 12, Math.PI * 1.35, Math.PI * 1.3, Math.PI * 0.25, Math.PI * 0.45), hair, 0, 0, 0));
      head.add(m(new THREE.CylinderGeometry(0.24, 0.24, 0.022, 20), coatDark, 0, 0.12, 0));
      head.add(m(new THREE.CylinderGeometry(0.14, 0.15, 0.28, 18), coatDark, 0, 0.27, 0));
      head.add(m(new THREE.CylinderGeometry(0.152, 0.152, 0.045, 18), mat(0x6a1a14), 0, 0.155, 0));
      this.monocleMat = mat(0x000000, { emissive: HEFT, emissiveIntensity: 3 });
      const ring = m(new THREE.TorusGeometry(0.038, 0.011, 8, 14), M.brass, 0.142, 0.03, 0.052);
      ring.rotation.y = Math.PI / 2;
      head.add(ring, m(new THREE.SphereGeometry(0.028, 10, 8), this.monocleMat, 0.14, 0.03, 0.052));
      head.add(m(new THREE.BoxGeometry(0.03, 0.03, 0.16), hair, 0.15, -0.06, 0)); // moustache
      chest.add(m(new THREE.CylinderGeometry(0.15, 0.18, 0.12, 14, 1, true), coat, 0, 0.06, 0));
      for (let i = 0; i < 3; i++) chest.add(m(new THREE.SphereGeometry(0.02, 8, 6), M.brass, 0.18, -0.02 - i * 0.09, 0));
    }
    if (S.cap) {
      head.add(m(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 14), coatDark, -0.01, 0.11, 0));
      head.add(m(new THREE.BoxGeometry(0.13, 0.02, 0.2), coatDark, 0.14, 0.09, 0));
    }
    if (S.bowl) { head.add(m(new THREE.SphereGeometry(0.166, 16, 12, 0, TAU, 0, Math.PI * 0.4), hair, -0.005, 0.012, 0)); head.add(hairShell(0.164, hair)); }

    // arms
    const armSide = (side) => {
      const sh = grp(chest, 0, 0.04, side * 0.2);
      // swing (z) about the body, abduction (x) out to the side, twist (y)
      // about the upper arm itself, which turns the plane the elbow bends in
      sh.rotation.order = 'ZXY';
      sh.add(m(new THREE.SphereGeometry(0.062, 10, 8), coat, 0, -0.01, 0));
      sh.add(m(new THREE.CapsuleGeometry(0.056, 0.17, 4, 8), coat, 0, -0.12, 0));
      const elb = grp(sh, 0, -0.25, 0);
      elb.add(m(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8), coat, 0, -0.1, 0));
      const hand = grp(elb, 0, -0.23, 0);
      hand.add(m(new THREE.SphereGeometry(0.052, 8, 6), S.cloak ? M.leather : skin, 0, -0.02, 0));
      return { sh, elb, hand };
    };
    this.armL = armSide(-1); this.armR = armSide(1);

    this.pose = restPose();
    this.blink = 0; this.blinkT = 2 + Math.random() * 3;
    this.t = Math.random() * 10;
  }

  // Ease the current pose toward a target. Limbs are quicker than the trunk.
  apply(target, dt, speed = 1) {
    const P = this.pose;
    const fast = 1 - Math.exp(-dt * 16 * speed), slow = 1 - Math.exp(-dt * 9 * speed);
    for (const k of POSE_KEYS) {
      const r = k === 'lean' || k === 'twist' || k === 'chest' || k === 'pelvisY' || k === 'skirt' ? slow : fast;
      P[k] += (target[k] - P[k]) * r;
    }
    this.pelvis.position.set(P.pelvisX, HIP_H + P.pelvisY, 0);
    this.spine.rotation.set(0, P.twist, P.lean);
    this.chest.rotation.z = P.chest;
    this.head.rotation.set(P.headTilt, P.headYaw, -P.headPitch); // positive pitch looks down
    this.legL.hip.rotation.set(P.legOutL, 0, P.hipL);
    this.legL.knee.rotation.z = P.kneeL;
    this.legL.ankle.rotation.z = P.ankleL;
    this.legR.hip.rotation.set(-P.legOutR, 0, P.hipR);
    this.legR.knee.rotation.z = P.kneeR;
    this.legR.ankle.rotation.z = P.ankleR;
    this.armL.sh.rotation.set(P.outL, P.twL, P.shL);
    this.armL.elb.rotation.z = P.elbL;
    this.armR.sh.rotation.set(-P.outR, P.twR, P.shR);
    this.armR.elb.rotation.z = P.elbR;
    if (this.skirt) this.skirt.rotation.z = P.skirt;
    if (this.cloak) this.cloak.rotation.z = P.skirt * 0.6;
    // blinking
    this.t += dt;
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 0.14; this.blinkT = 2.2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt);
    const ey = this.blink > 0 ? 0.15 : 1;
    for (const e of this.eyes) e.scale.y = ey;
    if (this.monocleMat) this.monocleMat.emissiveIntensity = 2.5 + Math.sin(this.t * 3) * 0.8;
  }

  dispose() {
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const x of this.mats) x.dispose();
  }
}

// ---------------------------------------------------------------- poses
// Each function writes into a target pose. `t` is a free-running clock.

export function poseIdle(P, t, o = {}) {
  const heavy = clamp(((o.w || 3) - 4) / 6, 0, 1), light = clamp((3 - (o.w || 3)) / 2, 0, 1);
  const br = Math.sin(t * (2.1 - heavy * 0.6));
  P.pelvisY = -0.012 * br - heavy * 0.09 + light * 0.02;
  P.lean = 0.02 - heavy * 0.14 + br * 0.008;
  P.chest = br * 0.02 - heavy * 0.05;
  P.hipL = 0.06 + heavy * 0.2; P.kneeL = -0.08 - heavy * 0.38; P.ankleL = heavy * 0.18 - light * 0.25;
  P.hipR = -0.04 + heavy * 0.2; P.kneeR = -0.06 - heavy * 0.38; P.ankleR = heavy * 0.18 - light * 0.25;
  P.legOutL = 0.05 + heavy * 0.12; P.legOutR = 0.05 + heavy * 0.12;
  P.shL = 0.04 + br * 0.03; P.elbL = 0.18 + heavy * 0.1; P.outL = 0.1 + heavy * 0.22;
  P.shR = 0.02 + br * 0.03; P.elbR = 0.22; P.outR = 0.1 + heavy * 0.22;
  // glance about every few seconds
  const g = Math.sin(t * 0.37) + Math.sin(t * 0.61 + 1);
  P.headYaw = g > 1.3 ? 0.45 : g < -1.4 ? -0.3 : 0;
  P.headPitch = heavy * 0.1 + Math.sin(t * 0.23) * 0.05;
  P.headTilt = Math.sin(t * 0.31) * 0.04;
  P.skirt = 0; P.pelvisX = 0; P.twist = 0;
}

// A walk or run cycle. ph is the stride phase (radians), s the speed 0..1.3.
export function poseLocomotion(P, ph, s, o = {}) {
  const run = clamp((s - 0.35) / 0.4, 0, 1);
  const heavy = clamp(((o.w || 3) - 4) / 6, 0, 1);
  const amp = (0.45 + run * 0.45) * Math.min(1, s * 2.2) * (1 - heavy * 0.35);
  const sR = Math.sin(ph), cR = Math.cos(ph);
  const sL = Math.sin(ph + Math.PI), cL = Math.cos(ph + Math.PI);
  P.hipR = amp * sR - 0.05; P.hipL = amp * sL - 0.05;
  // the knee folds as the leg swings through, and a little under load
  P.kneeR = -(0.12 + (0.5 + run * 0.9) * Math.min(1, s * 2) * Math.max(0, cR) + 0.15 * Math.max(0, -cR) * run);
  P.kneeL = -(0.12 + (0.5 + run * 0.9) * Math.min(1, s * 2) * Math.max(0, cL) + 0.15 * Math.max(0, -cL) * run);
  P.ankleR = 0.25 * amp * Math.max(0, -sR) - 0.15 * amp * Math.max(0, cR);
  P.ankleL = 0.25 * amp * Math.max(0, -sL) - 0.15 * amp * Math.max(0, cL);
  P.legOutL = 0.04; P.legOutR = 0.04;
  P.pelvisY = -0.03 * s - heavy * 0.07 + (0.025 + run * 0.035) * Math.cos(2 * ph) * Math.min(1, s * 2);
  P.lean = -(0.06 + run * 0.2) * Math.min(1, s * 1.5) - heavy * 0.12 - (o.accel || 0) * 0.08;
  P.twist = 0.12 * sR * amp;
  P.chest = 0.03 * Math.cos(2 * ph) * run;
  const armAmp = (0.35 + run * 0.6) * Math.min(1, s * 2);
  P.shR = -armAmp * sR + run * 0.15; P.elbR = 0.35 + run * 0.95;
  P.shL = -armAmp * sL + run * 0.15; P.elbL = 0.35 + run * 0.95;
  P.outL = 0.12; P.outR = 0.12;
  P.headPitch = 0.08 * run + 0.03 * Math.cos(2 * ph);
  P.headYaw = 0; P.headTilt = 0;
  P.skirt = 0.1 * run + 0.06 * Math.sin(2 * ph) * s;
  P.pelvisX = 0;
}

export function posePush(P, ph, s) {
  const sR = Math.sin(ph), sL = Math.sin(ph + Math.PI);
  P.lean = -0.62; P.chest = -0.08; P.twist = 0.05 * sR;
  P.pelvisY = -0.09 + 0.015 * Math.cos(2 * ph); P.pelvisX = -0.06;
  P.hipR = -0.25 + 0.45 * sR * Math.min(1, s * 3); P.kneeR = -0.55 - 0.45 * Math.max(0, Math.cos(ph));
  P.hipL = -0.25 + 0.45 * sL * Math.min(1, s * 3); P.kneeL = -0.55 - 0.45 * Math.max(0, Math.cos(ph + Math.PI));
  P.ankleR = 0.3; P.ankleL = 0.3;
  P.shR = 1.25; P.elbR = 0.45; P.shL = 1.2; P.elbL = 0.5; P.outL = 0.18; P.outR = 0.18;
  P.headPitch = -0.3; P.headYaw = 0; P.headTilt = 0; P.skirt = 0.15;
}

export function poseAir(P, vy, t, o = {}) {
  const up = clamp(vy / 8, -1, 1);
  const floaty = !!o.floaty;
  if (floaty) {
    const a = Math.sin(t * 2.2), b = Math.sin(t * 1.7 + 1);
    P.hipR = 0.35 + a * 0.25; P.kneeR = -0.6 + b * 0.2; P.hipL = -0.15 - a * 0.25; P.kneeL = -0.45 - b * 0.2;
    P.shR = 1.3 + b * 0.25; P.outR = 0.6; P.elbR = 0.5; P.shL = 1.1 - b * 0.25; P.outL = 0.6; P.elbL = 0.5;
    P.lean = -0.08 + a * 0.05; P.pelvisY = 0; P.headPitch = 0.12; P.skirt = -0.1;
  } else if (up > 0) {
    // rising: tuck the lead knee, reach up with the arms
    P.hipR = 0.9 * up + 0.2; P.kneeR = -1.3 * up - 0.3; P.hipL = -0.25; P.kneeL = -0.55;
    P.shR = 2.0 * up + 0.3; P.elbR = 0.4; P.shL = -0.5 + 1.1 * up; P.elbL = 0.6; P.outL = 0.25; P.outR = 0.25;
    P.lean = -0.12; P.pelvisY = 0; P.headPitch = -0.15 * up; P.skirt = -0.15;
  } else {
    // falling: legs reach for the ground, arms spread for balance
    const f = -up, fl = f > 0.95 ? Math.sin(t * 15) * 0.2 : 0;
    P.hipR = 0.45 + 0.1 * f; P.kneeR = -0.35 - 0.2 * f; P.hipL = -0.1 - 0.2 * f; P.kneeL = -0.6;
    P.shR = 0.6 + 0.8 * f + fl; P.outR = 0.55 + 0.35 * f; P.elbR = 0.35; P.shL = 0.4 + 0.7 * f - fl; P.outL = 0.55 + 0.35 * f; P.elbL = 0.35;
    P.lean = -0.05 + 0.08 * f; P.pelvisY = 0; P.headPitch = 0.22 * f; P.skirt = 0.25 * f;
  }
  P.ankleR = -0.2; P.ankleL = -0.2; P.legOutL = 0.08; P.legOutR = 0.08; P.twist = 0; P.chest = 0;
  P.headYaw = 0; P.headTilt = 0; P.pelvisX = 0;
}

export function poseLand(P, k) {
  // k: 0..1 impact; crouch and recover
  P.pelvisY -= 0.24 * k;
  P.hipR += 0.75 * k; P.hipL += 0.6 * k; P.kneeR -= 1.4 * k; P.kneeL -= 1.3 * k;
  P.ankleR += 0.6 * k; P.ankleL += 0.6 * k;
  P.lean -= 0.4 * k; P.headPitch += 0.2 * k;
  P.shR += 0.5 * k; P.shL += 0.5 * k; P.outR += 0.35 * k; P.outL += 0.35 * k;
}

export function poseSwim(P, t, s) {
  const ph = t * (3 + s * 3);
  const st = (Math.sin(ph) + 1) / 2;
  P.lean = -1.15; P.chest = -0.1; P.pelvisY = 0.05; P.pelvisX = 0;
  P.shR = 2.6 - st * 1.6; P.outR = 0.2 + st * 0.9; P.elbR = 0.2 + (1 - st) * 0.8;
  P.shL = 2.6 - st * 1.6; P.outL = 0.2 + st * 0.9; P.elbL = 0.2 + (1 - st) * 0.8;
  P.hipR = -0.15 + Math.sin(ph * 2) * 0.35; P.kneeR = -0.3 - Math.max(0, Math.sin(ph * 2)) * 0.5;
  P.hipL = -0.15 - Math.sin(ph * 2) * 0.35; P.kneeL = -0.3 - Math.max(0, -Math.sin(ph * 2)) * 0.5;
  P.ankleR = -0.5; P.ankleL = -0.5; P.legOutL = 0.1; P.legOutR = 0.1;
  P.headPitch = -0.7; P.headYaw = 0; P.headTilt = 0; P.twist = 0; P.skirt = -0.2;
}

// Reach the right arm toward an angle (radians from forward, up positive),
// brace with the other arm. mode: 'pull' leans back, 'push' leans in.
export function poseCast(P, aim, mode, t, recoil = 0) {
  const pull = mode === 'pull';
  P.lean = pull ? 0.12 : -0.14;
  P.lean += pull ? recoil * 0.1 : -recoil * 0.1;
  P.twist = -0.25;
  P.pelvisY = -0.06; P.pelvisX = pull ? -0.03 : 0.03;
  P.hipR = 0.3; P.kneeR = -0.32; P.hipL = -0.32; P.kneeL = -0.22; P.ankleR = 0.1; P.ankleL = 0.25;
  P.shR = aim + Math.PI / 2 - P.lean + Math.sin(t * 30) * 0.02;
  P.elbR = 0.05 + (pull ? recoil * 0.5 : 0); P.outR = 0.12;
  P.shL = 0.5 + (pull ? -0.3 : 0.3); P.elbL = 1.5; P.outL = 0.25;
  P.headPitch = clamp(-aim * 0.6, -0.5, 0.5); P.headYaw = 0; P.headTilt = 0; P.chest = 0;
}

// Both hands to the chest: drawing weight into, or out of, yourself.
export function poseSelf(P, heavy, t) {
  P.shR = 0.95; P.elbR = 2.1; P.outR = 0.05; P.shL = 0.95; P.elbL = 2.1; P.outL = 0.05;
  P.headPitch = 0.3; P.lean = heavy ? -0.12 : 0.04;
  P.pelvisY = heavy ? -0.08 : 0.02 + Math.sin(t * 12) * 0.006;
  P.kneeR = heavy ? -0.4 : -0.05; P.kneeL = heavy ? -0.4 : -0.05; P.hipR = heavy ? 0.2 : 0; P.hipL = heavy ? 0.2 : 0;
}

// ---------------------------------------------------------------- emotes
// Acting for cutscenes, layered over the idle pose. e: elapsed seconds in the
// emote. Returns false once a one-shot emote is over.
export const EMOTES = {
  talk(P, e, t) { // conversational hand
    const a = Math.sin(t * 3.1) * 0.5 + 0.5, b = Math.sin(t * 1.7 + 2);
    P.shR = 0.55 + a * 0.45; P.elbR = 1.2 + b * 0.35; P.outR = 0.2;
    P.headPitch += Math.sin(t * 5.3) * 0.06; P.headTilt += b * 0.05;
    P.lean -= 0.03;
    return true;
  },
  point(P, e) { // point forward and up
    const k = smooth(Math.min(1, e * 4));
    P.shR = 1.75 * k; P.elbR = 0.1; P.outR = 0.1; P.lean -= 0.06 * k; P.headPitch -= 0.08 * k;
    return true;
  },
  nod(P, e) { P.headPitch += Math.sin(e * 11) * 0.22 * Math.max(0, 1 - e / 0.9); return e < 0.9; },
  shake(P, e) { P.headYaw += Math.sin(e * 13) * 0.35 * Math.max(0, 1 - e / 1.1); return e < 1.1; },
  shrug(P, e) {
    const k = Math.sin(Math.min(1, e / 1.1) * Math.PI);
    P.shR = 0.5 * k; P.outR = 0.55 * k; P.elbR = 1.5 * k; P.shL = 0.5 * k; P.outL = 0.55 * k; P.elbL = 1.5 * k;
    P.headTilt += 0.18 * k; P.pelvisY += 0.02 * k;
    return e < 1.1;
  },
  crossArms(P) { P.shR = 0.35; P.elbR = 1.9; P.outR = 0.18; P.twR = 1.15; P.shL = 0.45; P.elbL = 1.8; P.outL = 0.22; P.twL = -1.15; P.lean += 0.05; P.headPitch -= 0.05; return true; },
  handsHips(P) { P.shR = -0.15; P.outR = 0.7; P.elbR = 1.75; P.twR = 1.3; P.shL = -0.15; P.outL = 0.7; P.elbL = 1.75; P.twL = -1.3; P.lean += 0.04; return true; },
  lookUp(P, e) { const k = smooth(Math.min(1, e * 2)); P.headPitch -= 0.6 * k; P.lean += 0.1 * k; P.shR += 0.1; return true; },
  lookDown(P, e) { const k = smooth(Math.min(1, e * 2)); P.headPitch += 0.5 * k; P.lean -= 0.08 * k; return true; },
  lookBack(P, e) { const k = smooth(Math.min(1, e * 3)); P.headYaw += 1.2 * k; P.twist += 0.35 * k; return true; },
  wave(P, e, t) { P.shR = 2.7; P.outR = 0.3; P.elbR = 0.4 + Math.sin(t * 9) * 0.35; return e < 1.8; },
  recoil(P, e) { // flinch
    const k = Math.exp(-e * 3);
    P.lean += 0.35 * k; P.shR += 1.1 * k; P.elbR += 1.2 * k; P.shL += 1.0 * k; P.elbL += 1.2 * k; P.headPitch += 0.25 * k; P.pelvisY -= 0.06 * k;
    return e < 1.4;
  },
  brace(P) { P.pelvisY -= 0.14; P.kneeR -= 0.6; P.kneeL -= 0.6; P.hipR += 0.35; P.hipL += 0.2; P.lean -= 0.25; P.shR = 0.6; P.outR = 0.6; P.shL = 0.5; P.outL = 0.6; P.elbR = 0.6; P.elbL = 0.6; return true; },
  kneel(P, e) {
    const k = smooth(Math.min(1, e * 2));
    P.pelvisY -= 0.32 * k; P.hipR += 1.3 * k; P.kneeR -= 1.5 * k; P.hipL -= 0.3 * k; P.kneeL -= 1.9 * k; P.ankleL += 0.9 * k; P.ankleR += 0.3 * k;
    P.lean -= 0.12 * k; P.headPitch += 0.25 * k; P.shR = 0.5 * k; P.elbR = 0.6;
    return true;
  },
  presentTare(P, e, t) { // hold the right hand out, palm up, look at it
    const k = smooth(Math.min(1, e * 2.5));
    P.shR = 0.7 * k + 0.05; P.elbR = 1.0 * k; P.outR = 0.08; P.twR = 0.35 * k; P.headPitch += 0.45 * k; P.lean -= 0.05 * k;
    P.shL = 0.2; P.elbL = 0.4;
    void t;
    return true;
  },
  fist(P, e, t) { P.shR = 0.9; P.elbR = 2.2; P.outR = 0.2; P.headPitch += 0.1; P.lean -= 0.06 + Math.sin(t * 20) * 0.005; return true; },
  bow(P, e) { const k = Math.sin(Math.min(1, e / 1.4) * Math.PI); P.lean -= 0.7 * k; P.headPitch += 0.3 * k; P.shR = 0.6 * k; P.elbR = 1.9 * k; return e < 1.4; },
  arms(P, e, t) { // grand, expansive gesture (Kell)
    const k = smooth(Math.min(1, e * 2));
    P.shR = 0.75 * k + Math.sin(t * 1.3) * 0.1; P.outR = 0.85 * k; P.elbR = 0.55; P.twR = -0.4 * k; P.shL = 0.6 * k; P.outL = 0.8 * k; P.elbL = 0.55; P.twL = 0.4 * k;
    P.lean += 0.08 * k; P.headPitch -= 0.12 * k;
    return true;
  },
};

export function applyEmote(P, emote, t) {
  if (!emote) return true;
  const f = EMOTES[emote.name];
  if (!f) return false;
  return f(P, t - emote.t0, t);
}
