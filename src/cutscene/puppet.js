// Cutscene actors. Each is the same jointed rig as Wren, dressed differently,
// and driven by the cutscene script: walk to a mark, face someone, talk,
// and play emotes (see EMOTES in render/rig.js).
import * as THREE from 'three';
import { getMaterials, HEFT } from '../render/materials.js';
import { Rig, HIP_H, restPose, poseIdle, poseLocomotion, poseAir, applyEmote } from '../render/rig.js';

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const CAST = {
  tamsin: { name: 'Tamsin', color: '#7fe0c8' },
  kell: { name: 'Chairman Kell', color: '#ff8a6a' },
  worker: { name: 'Worker', color: '#c8c0b0' },
  child: { name: 'Child', color: '#c8c0b0' },
};
const TURN = 0.7; // how far a figure turns toward the camera

export class Puppet {
  constructor(scene, kind, x, y, facing = 1) {
    const M = getMaterials();
    this.kind = CAST[kind] ? kind : 'worker';
    this.style = CAST[this.kind];
    this.scene = scene;
    this.x = x; this.y = y; this.facing = facing;
    this.target = null; this.speed = 2.2;
    this.t = Math.random() * 10;
    this.phase = 0;
    this.steps = 0;
    this.gestureT = 0;
    this.talking = false;
    this.floatAmp = 0;
    this.emoteState = null;
    this.rig = new Rig(this.kind);
    this.scale = this.rig.S.scale;
    this.root = new THREE.Group();
    this.turn = new THREE.Group();
    this.root.add(this.turn);
    this.turn.add(this.rig.root);
    this.pose = restPose();
    this.mats = [];
    const hand = this.rig.armR.hand;
    if (this.kind === 'tamsin') {
      // a wrench, held loosely
      const wr = new THREE.Group();
      wr.add(mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), M.iron, 0, -0.08, 0));
      wr.add(mesh(new THREE.TorusGeometry(0.045, 0.016, 6, 10, Math.PI * 1.4), M.iron, 0, 0.08, 0));
      wr.position.set(0.02, -0.06, 0);
      wr.rotation.z = 1.3;
      hand.add(wr);
    } else if (this.kind === 'kell') {
      // a cane topped with a heft orb, and the stolen glow around him
      const cane = new THREE.Group();
      cane.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.62, 6), M.iron, 0, -0.27, 0));
      this.orbMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 2.5 });
      this.mats.push(this.orbMat);
      cane.add(mesh(new THREE.SphereGeometry(0.045, 12, 10), this.orbMat, 0, 0.04, 0));
      cane.position.set(0.02, -0.02, 0);
      hand.add(cane);
      this.cane = cane;
      this.light = new THREE.PointLight(HEFT, 7, 7, 1.6);
      this.light.position.set(0.2, 0.9, 0.5);
      this.root.add(this.light);
    }
    this.faceAngle = facing > 0 ? -TURN : Math.PI + TURN;
    this.turn.rotation.y = this.faceAngle;
    this.root.position.set(x, y, 0);
    // settle into the idle pose before the first frame is seen
    poseIdle(this.pose, this.t, {});
    for (let i = 0; i < 30; i++) this.rig.apply(this.pose, 1 / 30);
    scene.add(this.root);
  }
  walkTo(x, speed = 2.2) { this.target = x; this.speed = speed; }
  gesture(dur = 1.2) { this.gestureT = dur; }
  // Play a named emote; it holds until replaced or cleared, one-shots end by themselves.
  emote(name) { this.emoteState = name ? { name, t0: this.t } : null; }
  face(dir) { if (dir) this.facing = Math.sign(dir); }
  headPos() { return { x: this.x, y: this.y + (HIP_H + 0.72) * this.scale + this.floatOffset() }; }
  floatOffset() { return this.floatAmp ? Math.sin(this.t * 1.3) * this.floatAmp : 0; }
  update(dt) {
    this.t += dt;
    let moving = false;
    if (this.target != null) {
      const d = this.target - this.x;
      if (Math.abs(d) < 0.03) { this.x = this.target; this.target = null; }
      else {
        const step = Math.sign(d) * Math.min(Math.abs(d), this.speed * dt);
        this.x += step;
        this.facing = Math.sign(d);
        // cadence: steps per second grows with speed; one step = half a cycle
        const before = Math.floor(this.phase / Math.PI);
        this.phase += dt * (1.5 + this.speed * 0.35 / this.scale) * Math.PI;
        if (Math.floor(this.phase / Math.PI) !== before) this.steps++;
        moving = true;
      }
    }
    const goal = this.facing > 0 ? -TURN : Math.PI + TURN;
    let da = goal - this.faceAngle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    this.faceAngle += da * Math.min(1, dt * 7);
    this.turn.rotation.y = this.faceAngle;

    const P = this.pose;
    if (this.floatAmp > 0) poseAir(P, 0, this.t, { floaty: true });
    else if (moving) poseLocomotion(P, this.phase, Math.min(1.2, this.speed / (5 * this.scale)), { w: this.kind === 'kell' ? 6 : 3 });
    else poseIdle(P, this.t, { w: this.kind === 'kell' ? 5 : 3 });
    // Kell leans on his cane
    if (this.kind === 'kell' && !moving) { P.shR = 0.35; P.elbR = 0.5; P.outR = 0.18; }
    this.gestureT = Math.max(0, this.gestureT - dt);
    if (this.emoteState) {
      if (!applyEmote(P, this.emoteState, this.t)) this.emoteState = null;
    } else if (this.gestureT > 0) applyEmote(P, { name: 'point', t0: this.t - (1.2 - this.gestureT) }, this.t);
    else if (this.talking && !moving) applyEmote(P, { name: 'talk', t0: 0 }, this.t);
    if (this.talking) P.headPitch += Math.sin(this.t * 9) * 0.03;
    this.rig.apply(P, dt);
    this.root.position.set(this.x, this.y + this.floatOffset(), 0);
    if (this.orbMat) this.orbMat.emissiveIntensity = 2.2 + Math.sin(this.t * 2.2) * 0.6;
  }
  remove() {
    this.scene.remove(this.root);
    this.rig.dispose();
    for (const m of this.mats) m.dispose();
  }
}
