// Cutscene actors: hand-built figures in the same low-poly style as Wren.
// A puppet stands with its feet at (x, y) and is driven by the cutscene script.
import * as THREE from 'three';
import { getMaterials, HEFT } from '../render/materials.js';

const lerp = (a, b, t) => a + (b - a) * t;
const std = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85 }, o));

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const CAST = {
  tamsin: { name: 'Tamsin', coat: 0x7a5230, coatDark: 0x3a2818, skin: 0xc58c68, hair: 0x2b1a12, scale: 0.94, coatLen: 0.42, color: '#7fe0c8' },
  kell: { name: 'Chairman Kell', coat: 0x18161e, coatDark: 0x0c0b10, skin: 0xe2c4ac, hair: 0xb9b2aa, scale: 1.3, coatLen: 0.66, color: '#ff8a6a' },
  worker: { name: 'Worker', coat: 0x4a5058, coatDark: 0x2a2e34, skin: 0xd0a080, hair: 0x3a2a20, scale: 0.98, coatLen: 0.4, color: '#c8c0b0' },
  child: { name: 'Child', coat: 0x8a3a30, coatDark: 0x4a2018, skin: 0xd8a888, hair: 0x5a3a20, scale: 0.68, coatLen: 0.36, color: '#c8c0b0' },
};

export class Puppet {
  constructor(scene, kind, x, y, facing = 1) {
    const S = CAST[kind] || CAST.worker;
    const M = getMaterials();
    this.kind = kind;
    this.style = S;
    this.scene = scene;
    this.x = x; this.y = y; this.facing = facing;
    this.target = null; this.speed = 2.2;
    this.t = Math.random() * 10;
    this.phase = 0;
    this.gestureT = 0;
    this.talking = false;
    this.floatAmp = 0;
    this.root = new THREE.Group();
    this.face = new THREE.Group();
    this.root.add(this.face);
    this.root.scale.setScalar(S.scale);
    const coat = std(S.coat), coatDark = std(S.coatDark), skin = std(S.skin, { roughness: 0.7 }), hair = std(S.hair, { roughness: 1 });
    this.mats = [coat, coatDark, skin, hair];
    const f = this.face;
    // legs
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(0, 0.45, s * 0.1);
      hip.add(mesh(new THREE.CapsuleGeometry(0.08, 0.3, 4, 8), coatDark, 0, -0.2, 0));
      hip.add(mesh(new THREE.BoxGeometry(0.2, 0.09, 0.12), M.leather, 0.04, -0.39, 0));
      f.add(hip);
      this.legs.push(hip);
    }
    // coat (longer for Kell)
    const L = S.coatLen;
    const prof = [
      new THREE.Vector2(0.0, 0.3), new THREE.Vector2(0.17, 0.28), new THREE.Vector2(0.23, 0.17),
      new THREE.Vector2(0.24, 0.0), new THREE.Vector2(0.28, -L * 0.6), new THREE.Vector2(0.32, -L), new THREE.Vector2(0.0, -L),
    ];
    this.body = new THREE.Group();
    this.body.position.y = 0.76;
    f.add(this.body);
    const cloak = mesh(new THREE.LatheGeometry(prof, 14), coat);
    cloak.scale.set(1, 1, 0.8);
    this.body.add(cloak);
    const belt = mesh(new THREE.TorusGeometry(0.24, 0.028, 6, 18), kind === 'kell' ? M.brass : M.leather, 0, -0.03, 0);
    belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.8, 1);
    this.body.add(belt);
    // head
    this.head = new THREE.Group();
    this.head.position.set(0, 0.46, 0);
    this.body.add(this.head);
    this.head.add(mesh(new THREE.SphereGeometry(0.155, 14, 12), skin, 0.02, 0, 0));
    const eyeMat = std(0x1a1210, { roughness: 0.4 });
    const eg = new THREE.SphereGeometry(0.022, 8, 6);
    this.head.add(mesh(eg, eyeMat, 0.155, 0.025, 0.055), mesh(eg, eyeMat, 0.155, 0.025, -0.055));
    if (kind === 'tamsin') {
      // short hair, a bun, brass goggles pushed up on the forehead
      this.head.add(mesh(new THREE.SphereGeometry(0.168, 14, 12, Math.PI * 0.55, Math.PI * 1.9, 0, Math.PI * 0.55), hair, 0, 0.01, 0));
      this.head.add(mesh(new THREE.SphereGeometry(0.075, 10, 8), hair, -0.15, 0.08, 0));
      const strap = mesh(new THREE.TorusGeometry(0.165, 0.016, 6, 20), M.leather, 0, 0.07, 0);
      strap.rotation.x = Math.PI / 2;
      this.head.add(strap);
      for (const s of [-1, 1]) {
        const lens = mesh(new THREE.TorusGeometry(0.045, 0.016, 8, 14), M.brass, 0.15, 0.1, s * 0.055);
        lens.rotation.y = Math.PI / 2;
        this.head.add(lens);
        this.head.add(mesh(new THREE.CircleGeometry(0.04, 12), std(0x6fe8ff, { emissive: 0x2a8a9a, emissiveIntensity: 0.6, roughness: 0.2 }), 0.152, 0.1, s * 0.055));
        this.head.children[this.head.children.length - 1].rotation.y = Math.PI / 2;
      }
      // satchel
      const bag = mesh(new THREE.BoxGeometry(0.2, 0.18, 0.1), M.leather, -0.12, -0.18, 0.26);
      this.body.add(bag);
    } else if (kind === 'kell') {
      // swept grey hair, top hat, a monocle that glows with stolen heft
      this.head.add(mesh(new THREE.SphereGeometry(0.162, 14, 12, Math.PI * 0.6, Math.PI * 1.8, Math.PI * 0.2, Math.PI * 0.5), hair, 0, 0, 0));
      const brim = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.025, 20), coatDark, 0, 0.13, 0);
      const crown = mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.3, 18), coatDark, 0, 0.29, 0);
      const band = mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.05, 18), std(0x6a1a14), 0, 0.17, 0);
      this.head.add(brim, crown, band);
      this.monocleMat = std(0x000000, { emissive: HEFT, emissiveIntensity: 3 });
      const mono = mesh(new THREE.TorusGeometry(0.04, 0.012, 8, 14), M.brass, 0.155, 0.03, 0.055);
      mono.rotation.y = Math.PI / 2;
      this.head.add(mono, mesh(new THREE.SphereGeometry(0.03, 10, 8), this.monocleMat, 0.152, 0.03, 0.055));
      // high collar
      const collar = mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.14, 14, 1, true), coat, 0, 0.32, 0);
      this.body.add(collar);
      // brass buttons
      for (let i = 0; i < 3; i++) this.body.add(mesh(new THREE.SphereGeometry(0.022, 8, 6), M.brass, 0.22, 0.14 - i * 0.12, 0));
    } else if (kind === 'child') {
      this.head.add(mesh(new THREE.SphereGeometry(0.168, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, 0.01, 0));
    } else {
      // flat cap
      this.head.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 14), coatDark, -0.01, 0.12, 0));
      this.head.add(mesh(new THREE.BoxGeometry(0.14, 0.02, 0.22), coatDark, 0.15, 0.1, 0));
    }
    // arms
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(0, 0.2, s * 0.25);
      sh.add(mesh(new THREE.CapsuleGeometry(0.058, 0.27, 4, 8), coat, 0, -0.17, 0));
      sh.add(mesh(new THREE.SphereGeometry(0.055, 8, 6), skin, 0, -0.34, 0));
      this.body.add(sh);
      this.arms.push(sh);
    }
    const hand = this.arms[1];
    if (kind === 'tamsin') {
      // a wrench
      const wr = new THREE.Group();
      wr.add(mesh(new THREE.BoxGeometry(0.035, 0.32, 0.035), M.iron, 0, -0.1, 0));
      const jaw = mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 10, Math.PI * 1.4), M.iron, 0, 0.08, 0);
      wr.add(jaw);
      wr.position.set(0.04, -0.38, 0);
      wr.rotation.z = 0.3;
      hand.add(wr);
    } else if (kind === 'kell') {
      // a cane topped with a heft orb
      const cane = new THREE.Group();
      cane.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), coatDark, 0, -0.3, 0));
      this.orbMat = std(0x000000, { emissive: HEFT, emissiveIntensity: 2.5 });
      cane.add(mesh(new THREE.SphereGeometry(0.05, 12, 10), this.orbMat, 0, 0.06, 0));
      cane.position.set(0.04, -0.36, 0);
      hand.add(cane);
      this.light = new THREE.PointLight(HEFT, 7, 7, 1.6);
      this.light.position.set(0.2, 0.9, 0.5);
      this.root.add(this.light);
    }
    this.faceAngle = facing > 0 ? -0.55 : Math.PI + 0.55;
    this.face.rotation.y = this.faceAngle;
    this.root.position.set(x, y, 0);
    scene.add(this.root);
  }
  walkTo(x, speed = 2.2) { this.target = x; this.speed = speed; }
  gesture(dur = 1.2) { this.gestureT = dur; }
  headPos() { return { x: this.x, y: this.y + 1.5 * this.style.scale }; }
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
        this.phase += Math.abs(step) * 4.2 / this.style.scale;
        moving = true;
      }
    }
    const goal = this.facing > 0 ? -0.55 : Math.PI + 0.55;
    let da = goal - this.faceAngle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    this.faceAngle += da * Math.min(1, dt * 8);
    this.face.rotation.y = this.faceAngle;
    const ph = this.phase;
    const amp = moving ? 0.75 : 0;
    const k = Math.min(1, dt * 12);
    this.legs[0].rotation.z = lerp(this.legs[0].rotation.z, Math.sin(ph) * amp, k);
    this.legs[1].rotation.z = lerp(this.legs[1].rotation.z, -Math.sin(ph) * amp, k);
    this.arms[0].rotation.z = lerp(this.arms[0].rotation.z, moving ? -Math.sin(ph) * 0.6 : Math.sin(this.t * 1.5) * 0.04, k);
    this.gestureT = Math.max(0, this.gestureT - dt);
    let armR = moving ? Math.sin(ph) * 0.6 : (this.kind === 'kell' ? 0.25 : Math.sin(this.t * 1.5 + 1) * 0.04);
    if (this.gestureT > 0) armR = 1.9 + Math.sin(this.t * 7) * 0.12;
    else if (this.talking) armR += 0.35 + Math.sin(this.t * 4.5) * 0.3;
    this.arms[1].rotation.z = lerp(this.arms[1].rotation.z, armR, Math.min(1, dt * 8));
    const bob = moving ? Math.abs(Math.sin(ph)) * 0.035 : Math.sin(this.t * 1.6) * 0.008;
    this.body.position.y = 0.76 + bob;
    this.head.rotation.z = this.talking ? Math.sin(this.t * 9) * 0.06 : lerp(this.head.rotation.z, 0, k);
    const fy = this.floatAmp ? Math.sin(this.t * 1.3) * this.floatAmp : 0;
    this.root.position.set(this.x, this.y + fy, 0);
    if (this.monocleMat) this.monocleMat.emissiveIntensity = 2.5 + Math.sin(this.t * 3) * 0.8;
    if (this.orbMat) this.orbMat.emissiveIntensity = 2.2 + Math.sin(this.t * 2.2) * 0.6;
  }
  remove() {
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}
