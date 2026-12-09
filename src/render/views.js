import * as THREE from 'three';
import { getMaterials, signalColor, HEFT, WEIGHTLESS, INFUSE } from './materials.js';
import { getTextures } from './textures.js';
import { Rig, restPose, poseIdle, poseLocomotion, posePush, poseAir, poseLand, poseSwim, poseCast, poseSelf, EMOTES, applyEmote } from './rig.js';

const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function interp(e, alpha) {
  return { x: lerp(e.px, e.x, alpha), y: lerp(e.py, e.y, alpha), a: lerpAngle(e.pa, e.a, alpha) };
}

// A floating halo used for weightless things.
function makeHalo(size) {
  const tex = getTextures();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: WEIGHTLESS, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

// Shared heft indicator: glowing seams whose brightness tracks weight.
const smooth01 = (k) => k * k * (3 - 2 * k);
function heftLevel(w) { return Math.min(1, w / 10); }

// ---------------------------------------------------------------------------
class PlayerView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.flipG = new THREE.Group();
    this.face = new THREE.Group();
    this.root.add(this.flipG);
    this.flipG.add(this.face);
    this.coreMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 2.5 });
    this.tareMat = new THREE.MeshStandardMaterial({ color: 0x302010, emissive: HEFT, emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.3 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd28a, emissiveIntensity: 3 });
    // the body: a jointed rig whose feet sit at the bottom of the collider
    this.squash = new THREE.Group();
    this.squash.position.y = -0.72;
    this.face.add(this.squash);
    this.rig = new Rig('wren', { coatMat: M.cloth, coatDarkMat: M.clothDark, eyeMat: this.eyeMat });
    this.rig.root.scale.setScalar(1.06);
    this.squash.add(this.rig.root);
    // heft core glows in the chest
    this.core = mesh(new THREE.SphereGeometry(0.065, 12, 10), this.coreMat, 0.2, -0.06, 0);
    this.rig.chest.add(this.core);
    // the Tare: a weighing ring on the right wrist with a gem in the palm
    const tare = mesh(new THREE.TorusGeometry(0.07, 0.026, 8, 16), this.tareMat, 0, -0.17, 0);
    tare.rotation.x = Math.PI / 2;
    this.rig.armR.elb.add(tare);
    this.gem = mesh(new THREE.SphereGeometry(0.045, 10, 8), this.coreMat, 0.02, -0.03, 0);
    this.rig.armR.hand.add(this.gem);
    // scarf wrap at the neck, tails simulated in world space
    const neck = mesh(new THREE.TorusGeometry(0.11, 0.05, 6, 14), M.scarf, 0, 0.0, 0);
    neck.rotation.x = Math.PI / 2;
    this.rig.neck.add(neck);
    this.scarfPts = [];
    this.scarfSegs = [];
    const segGeo = new THREE.BoxGeometry(1, 0.11, 0.16);
    for (let i = 0; i < 7; i++) {
      this.scarfPts.push({ x: e.x, y: e.y, px: e.x, py: e.y });
      if (i > 0) {
        const s = mesh(segGeo, M.scarf);
        ctx.scene.add(s);
        this.scarfSegs.push(s);
      }
    }
    this.halo = makeHalo(2.4);
    this.root.add(this.halo);
    this.light = new THREE.PointLight(HEFT, 0, 5, 2);
    this.light.position.set(0.3, 0, 0.6);
    this.root.add(this.light);
    this.faceAngle = -0.65;
    this.t = 0;
    this.ph = 0;
    this.landK = 0;
    this.wasGrounded = true;
    this.prevVy = 0;
    this.target = restPose();
    this.tmp = new THREE.Vector3();
    this.emoteRef = null; this.emoteT0 = 0;
    ctx.scene.add(this.root);
    this.ctx = ctx;
  }
  update(e, alpha, dt, ctx) {
    const p = interp(e, alpha);
    this.t += dt;
    const t = this.t;
    const sim = ctx.sim;
    this.root.position.set(p.x, p.y, 0);
    this.flipG.rotation.x = e.flip * Math.PI;
    const target = e.facing > 0 ? -0.65 : Math.PI + 0.65;
    this.faceAngle = lerpAngle(this.faceAngle, target, Math.min(1, dt * 11));
    this.face.rotation.y = this.faceAngle;
    const v = e.body ? e.body.getLinearVelocity() : { x: 0, y: 0 };
    const up = e.flip > 0.5 ? -1 : 1;
    const vy = v.y * up;
    const gv = e.ground ? e.ground.vx : 0;
    const speed = Math.abs(v.x - gv);
    // landing crouch, scaled by how hard we came down
    if (e.grounded && !this.wasGrounded && dt > 0) this.landK = Math.max(this.landK, Math.min(1, 0.18 + Math.max(0, -this.prevVy) / 18));
    this.wasGrounded = e.grounded;
    if (!e.grounded) this.prevVy = vy;
    this.landK = Math.max(0, this.landK - dt * 3.2);

    // choose a pose
    const P = this.target;
    const moving = e.grounded && speed > 0.25 && dt > 0;
    const pushing = e.grounded && e.moveX && e.pushDir === e.moveX;
    if (moving || pushing) {
      const steps = pushing ? 1.4 + speed * 0.4 : 1.7 + speed * 0.33;
      const before = Math.floor(this.ph / Math.PI);
      this.ph += dt * steps * Math.PI;
      if (Math.floor(this.ph / Math.PI) !== before) ctx.steps = (ctx.steps || 0) + 1;
    }
    let full = true; // whole body is posed by the action (vs. arms only)
    if (e.swimming) poseSwim(P, t, Math.min(1, Math.hypot(v.x, v.y) / 5));
    else if (!e.grounded) poseAir(P, vy, t, { floaty: e.w <= 1 });
    else if (pushing) posePush(P, this.ph, Math.max(speed / 3, 0.15));
    else if (moving) { poseLocomotion(P, this.ph, speed / 6, { w: e.w }); full = false; }
    else poseIdle(P, t, { w: e.w });
    if (e.grounded && this.landK > 0) poseLand(P, smooth01(this.landK));

    // working the Tare
    const beam = sim.beam;
    const selfXfer = ctx.selfXfer > 0;
    const still = e.grounded && !moving && !pushing;
    if (beam && beam.target && beam.target.alive) {
      const dx = beam.target.x - p.x, dy = (beam.target.y - p.y) * up;
      const aim = Math.atan2(dy, Math.abs(dx) < 0.01 ? 0.01 : dx * e.facing);
      const pull = beam.mode === 'siphon';
      if (still) poseCast(P, aim, pull ? 'pull' : 'push', t, ctx.recoil || 0);
      else {
        P.shR = aim + Math.PI / 2 - P.lean - P.chest; P.elbR = 0.06; P.outR = 0.12;
        P.headPitch = Math.max(-0.5, Math.min(0.5, -aim * 0.6));
      }
    } else if (selfXfer) {
      const heavy = ctx.selfMode === 'heavy';
      if (still) poseSelf(P, heavy, t);
      else { P.shR = 0.95; P.elbR = 2.1; P.outR = 0.05; P.shL = 0.95; P.elbL = 2.1; P.outL = 0.05; P.headPitch = 0.3; }
    }
    if (e.stun > 0) EMOTES.recoil(P, 0.35 - e.stun, t);
    if (e.talking && still && !e.emote && !beam) EMOTES.talk(P, 0, t);
    // cutscene acting
    if (e.emote) {
      if (e.emote !== this.emoteRef) { this.emoteRef = e.emote; this.emoteT0 = t; this.emoteDone = false; }
      if (!this.emoteDone && !applyEmote(P, { name: e.emote.name, t0: this.emoteT0 }, t)) this.emoteDone = true;
    }
    void full;
    this.rig.apply(P, dt);

    // weight shapes the silhouette: bulk when heavy, slight stretch in flight
    const wk = (e.w - 3) * 0.035;
    const airStretch = !e.grounded && e.w > 0 ? Math.min(0.08, Math.abs(vy) * 0.006) : 0;
    const sq = this.landK * this.landK * 0.12;
    this.squash.scale.set(1 + wk + sq * 0.5, 1 - wk * 0.15 - sq + airStretch, 1 + wk + sq * 0.5);

    // glow
    const transferring = !!beam || selfXfer;
    const col = beam && beam.mode === 'infuse' ? INFUSE : HEFT;
    this.tareMat.emissive.setHex(col);
    this.tareMat.emissiveIntensity = lerp(this.tareMat.emissiveIntensity, transferring ? 4 : 0.8 + e.res / Math.max(1, e.cap) * 1.5, Math.min(1, dt * 8));
    this.coreMat.emissive.setHex(e.w === 0 ? WEIGHTLESS : HEFT);
    this.coreMat.emissiveIntensity = 0.9 + e.w * 0.16 + Math.sin(t * (2 + e.w * 0.4)) * 0.2;
    this.core.scale.setScalar(0.45 + e.w * 0.07);
    this.light.color.setHex(col);
    this.light.intensity = lerp(this.light.intensity, transferring ? 6 : 1.2, Math.min(1, dt * 6));
    this.halo.material.opacity = lerp(this.halo.material.opacity, e.w === 0 ? 0.55 : e.w === 1 ? 0.18 : 0, Math.min(1, dt * 5));
    // scarf hangs from the neck
    this.root.updateMatrixWorld(true);
    this.rig.neck.getWorldPosition(this.tmp);
    this.updateScarf(this.tmp.x - e.facing * 0.06, this.tmp.y, e, dt);
    this.root.visible = true;
  }
  updateScarf(ax, ay, e, dt) {
    const pts = this.scarfPts;
    const up = e.flip > 0.5 ? -1 : 1;
    pts[0].x = ax; pts[0].y = ay;
    const g = e.w === 0 ? 3 : -26 * up;
    const sub = 2;
    const h = Math.min(dt, 1 / 30) / sub;
    for (let s = 0; s < sub; s++) {
      for (let i = 1; i < pts.length; i++) {
        const q = pts[i];
        const vx = (q.x - q.px) * 0.9, vy = (q.y - q.py) * 0.9;
        q.px = q.x; q.py = q.y;
        q.x += vx + Math.sin(this.t * 5 + i) * 0.002;
        q.y += vy + g * h * h;
      }
      for (let k = 0; k < 3; k++) {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.0001;
          const L = 0.13;
          const diff = (d - L) / d;
          if (i === 1) { b.x -= dx * diff; b.y -= dy * diff; }
          else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
        }
        pts[0].x = ax; pts[0].y = ay;
      }
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], s = this.scarfSegs[i - 1];
      s.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, -0.05 - i * 0.01);
      s.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
      s.scale.set(Math.hypot(b.x - a.x, b.y - a.y) + 0.02, 1 - i * 0.07, 1);
    }
  }
  remove(ctx) {
    ctx.scene.remove(this.root);
    for (const s of this.scarfSegs) ctx.scene.remove(s);
    this.rig.dispose();
  }
}

// ---------------------------------------------------------------------------
class PropView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.inner = new THREE.Group();
    this.root.add(this.inner);
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 0 });
    const g = this.inner;
    switch (e.kind) {
      case 'crate': case 'smallcrate': {
        const s = e.hw * 2;
        g.add(mesh(new THREE.BoxGeometry(s, s, s * 1.15), M.wood));
        const band = new THREE.BoxGeometry(s * 1.02, s * 0.08, s * 1.17);
        g.add(mesh(band, M.iron, 0, s * 0.42, 0), mesh(band, M.iron, 0, -s * 0.42, 0));
        const rune = mesh(new THREE.BoxGeometry(s * 0.3, s * 0.3, 0.02), this.glowMat, 0, 0, s * 0.58);
        rune.rotation.z = Math.PI / 4;
        g.add(rune);
        break;
      }
      case 'sealed': {
        const s = e.hw * 2;
        g.add(mesh(new THREE.BoxGeometry(s, s, s * 1.15), M.darkIron));
        const band = new THREE.BoxGeometry(s * 1.03, s * 0.12, s * 1.18);
        g.add(mesh(band, M.brass, 0, s * 0.3, 0), mesh(band, M.brass, 0, -s * 0.3, 0));
        const lock = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 6), M.brass, 0, 0, s * 0.6);
        lock.rotation.x = Math.PI / 2;
        g.add(lock);
        this.glowMat.emissive.setHex(0xff3a2a);
        g.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), this.glowMat, 0, 0, s * 0.64));
        break;
      }
      case 'boulder': case 'pebble': {
        const geo = new THREE.IcosahedronGeometry(e.r, e.kind === 'boulder' ? 2 : 1);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(pos, i);
          const n = 1 + (Math.sin(v.x * 7.1) * Math.sin(v.y * 6.3) * Math.sin(v.z * 5.7)) * 0.12;
          v.multiplyScalar(n);
          pos.setXYZ(i, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        g.add(mesh(geo, M.rock));
        const vein = mesh(new THREE.TorusGeometry(e.r * 0.92, e.r * 0.05, 4, 20), this.glowMat);
        vein.rotation.y = 0.6;
        g.add(vein);
        break;
      }
      case 'feather': {
        const shape = new THREE.Shape();
        shape.moveTo(-0.38, 0);
        shape.quadraticCurveTo(-0.1, 0.16, 0.36, 0.02);
        shape.quadraticCurveTo(-0.1, -0.12, -0.38, 0);
        const fm = mesh(new THREE.ShapeGeometry(shape, 8), M.feather);
        fm.rotation.x = -Math.PI / 2 + 0.5;
        g.add(fm);
        const quill = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 4), this.glowMat);
        quill.rotation.z = Math.PI / 2;
        g.add(quill);
        this.featherMesh = fm;
        break;
      }
      case 'scrap': {
        g.add(mesh(new THREE.BoxGeometry(0.7, 0.3, 0.6), M.iron));
        const bit = mesh(new THREE.BoxGeometry(0.4, 0.12, 0.5), M.darkIron, 0.1, 0.2, 0);
        bit.rotation.z = 0.3;
        g.add(bit);
        g.add(mesh(new THREE.SphereGeometry(0.08, 8, 6), this.glowMat, -0.2, 0.15, 0.25));
        break;
      }
      case 'core': {
        g.add(mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), this.glowMat));
        const cage = new THREE.BoxGeometry(0.85, 0.06, 0.06);
        for (const [x, y, rz] of [[0, 0.4, 0], [0, -0.4, 0], [0.4, 0, Math.PI / 2], [-0.4, 0, Math.PI / 2]]) {
          const b = mesh(cage, M.brass, x, y, 0.35); b.rotation.z = rz; g.add(b);
          const b2 = mesh(cage, M.brass, x, y, -0.35); b2.rotation.z = rz; g.add(b2);
        }
        break;
      }
    }
    this.halo = makeHalo(e.hw * 4 + 0.8);
    this.root.add(this.halo);
    this.t = Math.random() * 10;
    this.spring = 0; this.springV = 0;
    ctx.scene.add(this.root);
  }
  update(e, alpha, dt) {
    this.t += dt;
    const p = interp(e, alpha);
    this.root.position.set(p.x, p.y, 0);
    this.root.rotation.z = p.a;
    const weightless = e.w === 0;
    const hl = heftLevel(e.w);
    if (e.kind !== 'sealed') {
      this.glowMat.emissive.setHex(weightless ? WEIGHTLESS : HEFT);
      this.glowMat.emissiveIntensity = weightless ? 2.5 : (e.kind === 'core' ? 1.5 + hl * 3 : hl * 3.2);
    } else this.glowMat.emissiveIntensity = 1.5 + Math.sin(this.t * 3) * 0.5;
    this.halo.material.opacity = lerp(this.halo.material.opacity, weightless ? 0.45 : 0, Math.min(1, dt * 4));
    // weightless things turn slowly in the air, easing in and out of it
    this.float = lerp(this.float || 0, weightless ? 1 : 0, Math.min(1, dt * 3));
    this.inner.rotation.x = Math.sin(this.t * 1.7) * 0.1 * this.float;
    this.inner.rotation.y = Math.sin(this.t * 1.3) * 0.16 * this.float;
    this.inner.rotation.z = Math.sin(this.t * 0.9 + 1) * 0.06 * this.float;
    // a springy punch when weight is added or taken, a squash when it lands
    if (this.lastW != null && e.w !== this.lastW) this.springV += (e.w > this.lastW ? -1 : 1) * 3.2;
    this.lastW = e.w;
    const vy = e.body ? e.body.getLinearVelocity().y : 0;
    if (this.prevVy != null && this.prevVy < -3 && vy > this.prevVy + 2.5) this.springV -= Math.min(4, -this.prevVy * 0.35);
    this.prevVy = vy;
    this.springV = (this.springV || 0) + (-this.spring * 260 - this.springV * 14) * Math.min(dt, 1 / 30);
    this.spring = (this.spring || 0) + this.springV * Math.min(dt, 1 / 30);
    const sp = Math.max(-0.3, Math.min(0.3, this.spring));
    // heavier = visibly denser
    const k = 1 + Math.min(0.12, e.w * 0.004);
    const base = e.kind === 'feather' ? 1 + Math.min(0.6, e.w * 0.03) : k;
    this.inner.scale.set(base * (1 - sp * 0.6), base * (1 + sp), base * (1 - sp * 0.6));
    if (this.featherMesh) this.featherMesh.material.color.setHex(e.w > 4 ? 0xb0a898 : 0xf4efe6);
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class WellView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    const big = e.big;
    const base = mesh(new THREE.BoxGeometry(e.hw * 2, e.hh * 2, 1.6), M.rock);
    base.material = M.rock;
    this.root.add(base);
    this.crystalMat = new THREE.MeshStandardMaterial({ color: 0x5a3a10, emissive: HEFT, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.95 });
    this.crystals = new THREE.Group();
    this.crystals.position.y = 0;
    const n = big ? 9 : 4;
    for (let i = 0; i < n; i++) {
      const h = (big ? 1.6 : 0.7) * (0.6 + ((i * 37) % 10) / 14);
      const c = mesh(new THREE.OctahedronGeometry(1, 0), this.crystalMat);
      c.scale.set(h * 0.28, h, h * 0.28);
      const a = (i / n) * Math.PI * 2;
      const rr = big ? 0.9 : 0.25;
      c.position.set(Math.cos(a) * rr * 0.9, e.hh * 0.6 + h * 0.4, Math.sin(a) * rr * 0.6 + 0.3);
      c.rotation.set(Math.sin(a) * 0.4, a, Math.cos(a) * 0.35);
      this.crystals.add(c);
    }
    this.root.add(this.crystals);
    this.light = new THREE.PointLight(HEFT, 2, big ? 9 : 4, 2);
    this.light.position.set(0, e.hh + 0.5, 1);
    this.root.add(this.light);
    ctx.scene.add(this.root);
    this.t = Math.random() * 5;
  }
  update(e, alpha, dt) {
    this.t += dt;
    const f = e.maxW > 0 ? e.w / e.maxW : 0;
    const s = 0.25 + 0.75 * Math.sqrt(f);
    this.crystals.scale.setScalar(lerp(this.crystals.scale.x, s, Math.min(1, dt * 6)));
    this.crystalMat.emissiveIntensity = e.w > 0 ? 0.8 + f * 2 + Math.sin(this.t * 2) * 0.2 : 0.05;
    this.light.intensity = e.w > 0 ? 1 + f * 3 : 0;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class PlateView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    const w = e.hw * 2;
    this.root.add(mesh(new THREE.BoxGeometry(w + 0.1, 0.12, 2.0), M.darkIron, 0, -0.04, -0.1));
    this.col = signalColor(e.signal);
    this.ringMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: this.col, emissiveIntensity: 0.6 });
    this.pad = new THREE.Group();
    this.pad.add(mesh(new THREE.BoxGeometry(w - 0.08, 0.1, 1.7), M.iron, 0, 0.06, -0.1));
    this.pad.add(mesh(new THREE.BoxGeometry(w - 0.3, 0.02, 0.08), this.ringMat, 0, 0.12, 0.6));
    this.pad.add(mesh(new THREE.BoxGeometry(w - 0.3, 0.02, 0.08), this.ringMat, 0, 0.12, -0.8));
    this.root.add(this.pad);
    this.light = new THREE.PointLight(this.col, 0, 3, 2);
    this.light.position.set(0, 0.4, 0.8);
    this.root.add(this.light);
    if (e.ceiling) this.root.rotation.z = Math.PI;
    ctx.scene.add(this.root);
  }
  update(e, alpha, dt) {
    const frac = Math.min(1, e.load / Math.max(1, e.need));
    this.pad.position.y = lerp(this.pad.position.y, -0.07 * frac, Math.min(1, dt * 10));
    this.ringMat.emissiveIntensity = lerp(this.ringMat.emissiveIntensity, e.active ? 3.5 : 0.4 + frac * 0.8, Math.min(1, dt * 8));
    this.light.intensity = e.active ? 2.5 : 0;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class DoorView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    const w = e.hw * 2, h = e.hh * 2;
    const body = mesh(new THREE.BoxGeometry(w, h, 1.9), M.iron);
    this.root.add(body);
    this.col = signalColor(e.signal);
    this.stripMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: this.col, emissiveIntensity: 1.5 });
    if (e.vertical) {
      for (let y = -e.hh + 0.5; y < e.hh; y += 1) this.root.add(mesh(new THREE.BoxGeometry(w * 0.5, 0.08, 0.04), this.stripMat, 0, y, 0.97));
    } else {
      for (let x = -e.hw + 0.5; x < e.hw; x += 1) this.root.add(mesh(new THREE.BoxGeometry(0.08, h * 0.5, 0.04), this.stripMat, x, 0, 0.97));
    }
    const frame = new THREE.BoxGeometry(w + 0.08, 0.1, 1.95);
    this.root.add(mesh(frame, M.darkIron, 0, e.hh - 0.05, 0), mesh(frame, M.darkIron, 0, -e.hh + 0.05, 0));
    ctx.scene.add(this.root);
  }
  update(e, alpha) {
    const p = interp(e, alpha);
    this.root.position.set(p.x, p.y, 0);
    this.stripMat.emissiveIntensity = e.isOpen ? 0.3 : 1.6;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class FragileView {
  constructor(e, ctx) {
    const M = getMaterials();
    const tex = getTextures();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    this.mat = new THREE.MeshStandardMaterial({
      map: tex.stone, normalMap: tex.stoneN, color: e.reinforced ? 0x8a8a96 : 0xc8a890, roughness: 0.95,
      emissive: 0xff3a10, emissiveIntensity: 0,
    });
    const cols = Math.max(1, Math.round(e.hw * 2)), rows = Math.max(1, Math.round(e.hh * 2));
    this.blocks = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const b = mesh(new THREE.BoxGeometry(0.96, 0.94, 2.4), this.mat, -e.hw + 0.5 + i, -e.hh + 0.5 + j, -0.3);
      b.rotation.z = (i * 7 + j * 3) % 5 * 0.004;
      this.root.add(b);
      this.blocks.push(b);
    }
    // cracks overlay
    const crackMat = new THREE.MeshBasicMaterial({ color: 0x1a0d08 });
    this.crackMat = crackMat;
    for (let i = 0; i < cols; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, e.hh * 1.6, 0.02), crackMat);
      c.position.set(-e.hw + 0.5 + i + 0.18, 0, 0.92);
      c.rotation.z = 0.5 + (i % 3) * 0.3;
      this.root.add(c);
    }
    if (e.reinforced) {
      for (const y of [-e.hh + 0.15, e.hh - 0.15]) this.root.add(mesh(new THREE.BoxGeometry(e.hw * 2 + 0.04, 0.12, 2.45), M.darkIron, 0, y, -0.3));
    }
    ctx.scene.add(this.root);
    this.t = 0;
  }
  update(e, alpha, dt) {
    this.t += dt;
    this.mat.emissiveIntensity = e.stress > 0.55 ? (e.stress - 0.55) * 2 * (0.7 + Math.sin(this.t * 20) * 0.3) : 0;
    const sh = e.stress > 0.75 ? (e.stress - 0.75) * 0.08 : 0;
    this.root.position.x = e.x + (Math.random() - 0.5) * sh;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class BeamView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    const tex = getTextures();
    // the bar: an iron truss rotating about the pivot
    this.bar = new THREE.Group();
    const L = e.len, cx = (e.armR - e.armL) / 2;
    this.bar.add(mesh(new THREE.BoxGeometry(L + 0.3, 0.14, 0.5), M.iron, cx, 0.22, 0));
    this.bar.add(mesh(new THREE.BoxGeometry(L + 0.3, 0.14, 0.5), M.iron, cx, -0.22, 0));
    const strut = new THREE.BoxGeometry(0.08, 0.5, 0.4);
    for (let x = -e.armL; x <= e.armR + 1e-6; x += 0.5) {
      const m = mesh(strut, M.brass, x, 0, 0);
      m.rotation.z = (Math.round(x * 2) % 2 ? 0.7 : -0.7);
      this.bar.add(m);
    }
    for (const sx of [-e.armL, e.armR]) {
      const hub = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 10), M.brass, sx, 0, 0);
      hub.rotation.x = Math.PI / 2;
      this.bar.add(hub);
    }
    this.root.add(this.bar);
    // pans: wooden trays with brass rims, hung on chains
    const wood = M.wood.clone();
    wood.map = tex.wood.clone(); wood.map.needsUpdate = true; wood.map.repeat.set(e.panHW, 0.25);
    this.pans = e.pans.map(() => {
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(e.panHW * 2, 0.24, 1.6), wood));
      const lipG = new THREE.BoxGeometry(0.16, e.lip, 1.6);
      for (const sx of [-1, 1]) g.add(mesh(lipG, M.brass, sx * (e.panHW - 0.08), 0.12 + e.lip / 2, 0));
      g.add(mesh(new THREE.BoxGeometry(e.panHW * 2 + 0.1, 0.06, 0.06), M.brass, 0, -0.1, 0.8));
      this.root.add(g);
      return g;
    });
    // chains drawn as thin boxes, re-aimed every frame
    this.chainGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5);
    this.chains = [];
    for (let i = 0; i < 4; i++) { const c = mesh(this.chainGeo, M.iron); this.root.add(c); this.chains.push(c); }
    // support post down to the ground
    const sim = ctx.sim;
    let gy = 0;
    for (let y = e.pivot.y - 0.5; y > 0; y -= 0.5) {
      const r = sim.height - 1 - Math.floor(y), c = Math.floor(e.pivot.x);
      if (r >= 0 && r < sim.height && sim.tiles[r] && sim.tiles[r][c]) { gy = Math.floor(y) + 1; break; }
    }
    const hgt = Math.max(0.3, e.pivot.y - gy);
    this.support = new THREE.Group();
    const leg = new THREE.BoxGeometry(0.3, hgt + 0.3, 0.3);
    const spread = Math.min(0.22, 2.2 / Math.max(hgt, 1));
    for (const s of [-1, 1]) {
      const l = mesh(leg, M.brass, s * hgt * spread * 0.5, -hgt / 2, -1.25);
      l.rotation.z = s * spread;
      this.support.add(l);
    }
    const axle = mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 14), M.brass, 0, 0, -0.3);
    axle.rotation.x = Math.PI / 2;
    this.support.add(axle);
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff4030, emissiveIntensity: 2 });
    const sig = e.signals.level || e.signals.left || e.signals.right;
    this.hasLamp = !!sig;
    if (this.hasLamp) {
      this.lamp = mesh(new THREE.SphereGeometry(0.16, 10, 8), this.lampMat, 0, 0, 0.55);
      this.support.add(this.lamp);
      const ring = mesh(new THREE.TorusGeometry(0.26, 0.05, 6, 16), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: signalColor(sig), emissiveIntensity: 1.5 }), 0, 0, 0.55);
      this.support.add(ring);
    }
    this.support.position.set(e.pivot.x, e.pivot.y, 0);
    this.root.add(this.support);
    ctx.scene.add(this.root);
  }
  update(e, alpha) {
    const a = e.pa + (e.a - e.pa) * alpha;
    this.bar.position.set(e.pivot.x, e.pivot.y, 0);
    this.bar.rotation.z = a;
    const c = Math.cos(a), sn = Math.sin(a);
    e.pans.forEach((p, i) => {
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha, pa = p.pa + (p.a - p.pa) * alpha;
      const g = this.pans[i];
      g.position.set(x, y, 0); g.rotation.z = pa;
      const hx = e.pivot.x + c * p.side * p.arm, hy = e.pivot.y + sn * p.side * p.arm;
      const pc = Math.cos(pa), ps = Math.sin(pa);
      for (let k = 0; k < 2; k++) {
        const ox = (k ? 1 : -1) * (e.panHW - 0.1);
        const ex = x + pc * ox - ps * (e.lip + 0.12), ey = y + ps * ox + pc * (e.lip + 0.12);
        const ch = this.chains[i * 2 + k];
        const dx = ex - hx, dy = ey - hy, len = Math.hypot(dx, dy);
        ch.position.set((hx + ex) / 2, (hy + ey) / 2, 0.25);
        ch.scale.set(1, len, 1);
        ch.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      }
    });
    if (this.hasLamp) {
      const on = (e.signals.level && e.isLevel) || (e.signals.left && e.state === 'left') || (e.signals.right && e.state === 'right');
      this.lampMat.emissive.setHex(on ? 0x60ff70 : 0xff4030);
    }
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class PulleyView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    const mkPlat = () => {
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(e.hw * 2, e.hh * 2, 1.6), M.iron));
      g.add(mesh(new THREE.BoxGeometry(e.hw * 2 + 0.1, 0.06, 1.65), M.brass, 0, -e.hh, 0));
      this.root.add(g);
      return g;
    };
    this.pa = mkPlat(); this.pb = mkPlat();
    this.wheels = [];
    for (const x of [e.ax, e.bx]) {
      const wgrp = new THREE.Group();
      const wh = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.25, 16), M.brass);
      wh.rotation.x = Math.PI / 2;
      wgrp.add(wh);
      const spoke = mesh(new THREE.BoxGeometry(0.8, 0.08, 0.3), M.darkIron);
      wgrp.add(spoke);
      wgrp.position.set(x, e.wheelY, -0.6);
      this.root.add(wgrp);
      this.wheels.push(wgrp);
    }
    const ropeGeo = new THREE.BoxGeometry(0.05, 1, 0.05);
    this.ropes = [];
    for (let i = 0; i < 4; i++) { const r = mesh(ropeGeo, M.rope); this.root.add(r); this.ropes.push(r); }
    this.top = mesh(new THREE.BoxGeometry(1, 0.05, 0.05), M.rope);
    this.root.add(this.top);
    ctx.scene.add(this.root);
    this.e = e;
  }
  setRope(r, x, y0, y1, z) {
    r.position.set(x, (y0 + y1) / 2, z);
    r.scale.set(1, Math.max(0.01, y1 - y0), 1);
  }
  update(e, alpha) {
    const ya = lerp(e.pya, e.ya, alpha), yb = lerp(e.pyb, e.yb, alpha);
    this.pa.position.set(e.ax, ya, 0);
    this.pb.position.set(e.bx, yb, 0);
    const wy = e.wheelY;
    this.setRope(this.ropes[0], e.ax - 0.45, ya, wy, -0.6);
    this.setRope(this.ropes[1], e.bx + 0.45, yb, wy, -0.6);
    this.setRope(this.ropes[2], e.ax - e.hw + 0.1, ya, ya + 0.02, -0.6);
    this.setRope(this.ropes[3], e.bx + e.hw - 0.1, yb, yb + 0.02, -0.6);
    this.top.position.set((e.ax + e.bx) / 2, wy + 0.45, -0.6);
    this.top.scale.set(Math.abs(e.bx - e.ax), 1, 1);
    this.wheels[0].rotation.z = ya * 2.2;
    this.wheels[1].rotation.z = -yb * 2.2;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class PlatformView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.add(mesh(new THREE.BoxGeometry(e.hw * 2, e.hh * 2, 1.6), M.iron));
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: e.signal ? signalColor(e.signal) : 0x7adfff, emissiveIntensity: 2 });
    this.root.add(mesh(new THREE.BoxGeometry(e.hw * 2 - 0.3, 0.06, 0.05), this.lampMat, 0, -e.hh + 0.06, 0.81));
    ctx.scene.add(this.root);
  }
  update(e, alpha) {
    const p = interp(e, alpha);
    this.root.position.set(p.x, p.y, 0);
    const on = !e.signal || e.sim.signal(e.signal);
    this.lampMat.emissiveIntensity = on ? 2 : 0.2;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
const COLUMN_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const COLUMN_FRAG = `
uniform vec3 uColor; uniform float uTime; uniform float uOn; uniform float uDir;
varying vec2 vUv;
void main(){
  float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
  float fade = smoothstep(1.0, 0.6, vUv.y) * smoothstep(0.0, 0.05, vUv.y);
  float streaks = 0.5 + 0.5 * sin(vUv.x * 30.0 + sin(vUv.y * 4.0 + uTime) * 2.0);
  float flow = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 6.0 * uDir + vUv.x * 5.0);
  float a = edge * fade * (0.12 + 0.18 * streaks * flow) * uOn;
  gl_FragColor = vec4(uColor, a);
}`;

class VentView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    const w = e.x1 - e.x0, h = e.y1 - e.y0;
    const grate = new THREE.Group();
    for (let i = 0; i < w * 4; i++) grate.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 2.2), M.darkIron, e.x0 + 0.12 + i * 0.25, e.y0 + 0.13, -0.3));
    this.root.add(grate);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xcfefff) }, uTime: { value: 0 }, uOn: { value: 1 }, uDir: { value: 1 } },
      vertexShader: COLUMN_VERT, fragmentShader: COLUMN_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const col = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat);
    col.position.set(e.x, e.y0 + h / 2, -0.2);
    col.renderOrder = 6;
    this.root.add(col);
    ctx.scene.add(this.root);
    this.acc = 0;
  }
  update(e, alpha, dt, ctx) {
    this.mat.uniforms.uTime.value += dt;
    this.mat.uniforms.uOn.value = lerp(this.mat.uniforms.uOn.value, e.on ? 1 : 0, Math.min(1, dt * 4));
    if (!e.on) return;
    this.acc += dt * (e.x1 - e.x0) * 14;
    while (this.acc > 1) {
      this.acc -= 1;
      ctx.glow.spawn({ x: e.x0 + Math.random() * (e.x1 - e.x0), y: e.y0 + 0.2, z: (Math.random() - 0.5) * 1.5, vy: 6 + Math.random() * 4, vx: (Math.random() - 0.5) * 0.6, life: Math.min(1.6, (e.y1 - e.y0) / 8), size: 0.12, endSize: 0.04, color: 0xd8f4ff, alpha: 0.6 });
    }
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
const ZONE_FRAG = `
uniform vec3 uColor; uniform float uTime; uniform float uOn; uniform float uWarn;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
uniform vec2 uSize; uniform float uDir;
void main(){
  vec2 p = vUv * uSize;
  float n = noise(p * 0.8 + vec2(0.0, uTime * 0.6 * uDir)) * 0.6 + noise(p * 2.1 - vec2(uTime * 0.3, uTime * uDir)) * 0.4;
  float border = max(smoothstep(0.15, 0.0, p.x), smoothstep(uSize.x - 0.15, uSize.x, p.x));
  border = max(border, max(smoothstep(0.15, 0.0, p.y), smoothstep(uSize.y - 0.15, uSize.y, p.y)));
  float a = (0.10 + 0.22 * n) * uOn + border * (0.35 + 0.4 * uOn) + uWarn * 0.25 * (0.5 + 0.5 * sin(uTime * 20.0));
  gl_FragColor = vec4(uColor * (0.8 + n), a);
}`;
class ZoneView {
  constructor(e, ctx) {
    const color = e.mode === 'invert' ? 0xff5fd2 : e.mode === 'heavy' ? 0xff8a2a : 0x8ff4ff;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) }, uTime: { value: Math.random() * 10 }, uOn: { value: 1 }, uWarn: { value: 0 },
        uSize: { value: new THREE.Vector2(e.hw * 2, e.hh * 2) }, uDir: { value: e.mode === 'invert' ? -1 : e.mode === 'heavy' ? 2 : 0.2 },
      },
      vertexShader: COLUMN_VERT, fragmentShader: ZONE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(e.hw * 2, e.hh * 2), this.mat);
    this.m.position.set(e.x, e.y, -0.9);
    this.m.renderOrder = 4;
    ctx.scene.add(this.m);
    this.color = color;
    this.acc = 0;
  }
  update(e, alpha, dt, ctx) {
    this.mat.uniforms.uTime.value += dt;
    this.mat.uniforms.uOn.value = lerp(this.mat.uniforms.uOn.value, e.on ? 1 : 0.0, Math.min(1, dt * 8));
    this.mat.uniforms.uWarn.value = !e.on && e.period && e.warn < 1.0 ? 1 : 0;
    if (!e.on) return;
    this.acc += dt * e.hw * e.hh * 1.5;
    while (this.acc > 1) {
      this.acc -= 1;
      const dir = e.mode === 'invert' ? 1 : e.mode === 'heavy' ? -2 : 0;
      ctx.glow.spawn({ x: e.x0 + Math.random() * e.hw * 2, y: e.y0 + Math.random() * e.hh * 2, z: (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 0.4, vy: dir * 1.5 + (Math.random() - 0.5) * 0.4, life: 1.6, size: 0.1, color: this.color, alpha: 0.7, fadeIn: 0.3 });
    }
  }
  remove(ctx) { ctx.scene.remove(this.m); }
}

// ---------------------------------------------------------------------------
// Intake throats and the Extractor core: maws that swallow weight until they choke.
class ThroatView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.core = e.core;
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    this.fillMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 0.3 });
    if (!e.core) {
      this.root.add(mesh(new THREE.BoxGeometry(1.0, 1.0, 1.8), M.darkIron));
      const maw = new THREE.Group();
      maw.position.z = 0.92;
      maw.add(mesh(new THREE.TorusGeometry(0.36, 0.07, 8, 24), M.brass));
      maw.add(mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial({ color: 0x050403 }), 0, 0, -0.01));
      this.teeth = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const t = mesh(new THREE.ConeGeometry(0.05, 0.16, 4), M.iron, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.02);
        t.rotation.z = a + Math.PI / 2;
        this.teeth.add(t);
      }
      maw.add(this.teeth);
      this.glow = mesh(new THREE.CircleGeometry(0.2, 20), this.fillMat, 0, 0, 0.005);
      maw.add(this.glow);
      this.root.add(maw);
      // gauge strip along the top
      this.gauge = mesh(new THREE.BoxGeometry(0.8, 0.07, 0.05), this.fillMat, 0, 0.42, 0.92);
      this.gauge.scale.x = 0.001;
      this.root.add(this.gauge);
    } else {
      this.coreMat = new THREE.MeshStandardMaterial({ color: 0x0a2030, emissive: 0x8af0ff, emissiveIntensity: 1.6, roughness: 0.2, transparent: true, opacity: 0.92 });
      this.orb = mesh(new THREE.IcosahedronGeometry(0.78, 2), this.coreMat);
      this.root.add(this.orb);
      this.rings = [];
      for (let i = 0; i < 3; i++) {
        const r = mesh(new THREE.TorusGeometry(0.98 + i * 0.12, 0.05, 6, 40), M.brass);
        r.rotation.set(i * 1.1, i * 0.7, 0);
        this.rings.push(r);
        this.root.add(r);
      }
      for (const sx of [-1, 1]) this.root.add(mesh(new THREE.BoxGeometry(0.14, 2.1, 0.14), M.darkIron, sx * 1.02, 0, 0.6));
    }
    this.light = new THREE.PointLight(e.core ? 0x8af0ff : HEFT, e.core ? 6 : 1, e.core ? 12 : 4, 2);
    this.light.position.set(0, 0, 1.2);
    this.root.add(this.light);
    ctx.scene.add(this.root);
    this.t = Math.random() * 6;
    this.acc = 0;
  }
  update(e, alpha, dt, ctx) {
    this.t += dt;
    const f = Math.min(1, e.w / e.need);
    const flash = Math.max(0, e.flash || 0) * 4;
    if (!this.core) {
      this.teeth.rotation.z += dt * (0.6 + f * 6);
      this.fillMat.emissiveIntensity = 0.3 + f * 3 + flash;
      this.glow.scale.setScalar(0.4 + f * 0.8);
      this.gauge.scale.x = Math.max(0.001, f);
      this.gauge.position.x = -0.4 + f * 0.4;
      this.light.intensity = 0.6 + f * 3 + flash;
      this.root.position.x = e.x + (f > 0.6 ? (Math.random() - 0.5) * 0.04 * f : 0);
    } else {
      const hot = new THREE.Color(0x8af0ff).lerp(new THREE.Color(0xff7a2a), f);
      this.coreMat.emissive.copy(hot);
      this.coreMat.emissiveIntensity = 1.4 + f * 2.5 + flash + Math.sin(this.t * (3 + f * 12)) * 0.3;
      this.light.color.copy(hot);
      this.light.intensity = 5 + f * 8 + flash * 2;
      this.orb.scale.setScalar(1 + Math.sin(this.t * 4) * 0.03 + f * 0.12);
      this.rings.forEach((r, i) => { r.rotation.x += dt * (0.5 + i * 0.3) * (1 + f * 3); r.rotation.y += dt * (0.3 + i * 0.2); });
    }
    // the throat inhales: motes drift into it
    this.acc += dt * (this.core ? 10 : 4);
    while (this.acc > 1) {
      this.acc -= 1;
      const a = Math.random() * Math.PI * 2, r = this.core ? 2.6 : 1.6;
      ctx.glow.spawn({ x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, z: 0.6, tx: e.x, ty: e.y, home: 3, life: 0.7, size: 0.09, endSize: 0.02, color: this.core ? 0x8af0ff : HEFT, alpha: 0.7 });
    }
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// The Great Extractor: rings turning in the dark, cannons on its flanks and a
// beam of stolen weight pouring up into the sky.
const BEAM_FRAG = `
uniform float uTime; uniform float uPower; uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float flow = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 9.0);
  float a = pow(edge, 2.5) * flow * uPower * smoothstep(0.0, 0.08, vUv.y);
  gl_FragColor = vec4(uColor * (0.8 + flow), a * 0.8);
}`;
class ExtractorView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    this.rings = [];
    const ringMats = [M.brass, M.darkIron, M.brass];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const r = 3.6 + i * 1.5;
      g.add(mesh(new THREE.TorusGeometry(r, 0.22 - i * 0.03, 8, 72), ringMats[i]));
      // bolted segments and lights around each ring
      const n = 10 + i * 4;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const b = mesh(new THREE.BoxGeometry(0.34, 0.5, 0.5), M.darkIron, Math.cos(a) * r, Math.sin(a) * r, 0);
        b.rotation.z = a;
        g.add(b);
        if (k % 2 === 0) g.add(mesh(new THREE.SphereGeometry(0.09, 6, 6), M.heftGlow, Math.cos(a) * r, Math.sin(a) * r, 0.3));
      }
      g.position.z = -1.1 - i * 0.12;
      this.rings.push(g);
      this.root.add(g);
    }
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uColor: { value: new THREE.Color(0xffb347) } },
      vertexShader: COLUMN_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 40), this.beamMat);
    beam.position.set(0, 21, -1.3);
    this.root.add(beam);
    this.light = new THREE.PointLight(0xffb347, 30, 30, 1.6);
    this.light.position.set(0, -3, 3);
    this.root.add(this.light);
    // flank cannons, piped back to the housing
    this.cannons = e.emitters.map((em) => {
      const g = new THREE.Group();
      g.position.set(em.x - e.x, em.y - e.y, 0);
      g.add(mesh(new THREE.SphereGeometry(0.55, 16, 12), M.darkIron));
      const barrel = new THREE.Group();
      barrel.add(mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.0, 12), M.iron, 0, 0.55, 0));
      const chargeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 0 });
      barrel.add(mesh(new THREE.SphereGeometry(0.2, 10, 8), chargeMat, 0, 1.05, 0));
      g.add(barrel);
      const eye = mesh(new THREE.SphereGeometry(0.14, 8, 6), M.redGlow, 0, 0, 0.5);
      g.add(eye);
      // pipe from cannon up to the housing
      const dx = 0 - (em.x - e.x), dy = -2.5 - (em.y - e.y);
      const len = Math.hypot(dx, dy);
      const pipe = mesh(new THREE.CylinderGeometry(0.16, 0.16, len, 8), M.darkIron, dx / 2, dy / 2, -0.6);
      pipe.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      g.add(pipe);
      this.root.add(g);
      return { g, barrel, chargeMat, em, ang: 0 };
    });
    ctx.scene.add(this.root);
    this.t = 0; this.flicker = 0;
  }
  update(e, alpha, dt, ctx) {
    this.t += dt;
    const spin = e.spin;
    this.rings.forEach((r, i) => { r.rotation.z += dt * spin * (i % 2 ? -0.25 : 0.18) * (1 + i * 0.3); });
    let power = spin;
    if (e.phase === 3) {
      this.flicker += dt;
      power = spin * (Math.random() < 0.3 ? 0.2 : 1);
      if (Math.random() < dt * 20) ctx.glow.spawn({ x: e.x + (Math.random() - 0.5) * 12, y: e.y - 3 + (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * 6, vy: Math.random() * 6, life: 0.8, size: 0.2, color: HEFT, drag: 2 });
    }
    this.beamMat.uniforms.uTime.value = this.t;
    this.beamMat.uniforms.uPower.value = power * (e.phase === 2 ? 1.4 : 1);
    this.light.intensity = 10 + power * 25;
    const p = ctx.sim && ctx.sim.player;
    for (const c of this.cannons) {
      const charging = e.aim === c.em;
      c.chargeMat.emissiveIntensity = charging ? e.charge * e.charge * 6 : 0.2;
      if (p) {
        const target = Math.atan2(p.y - c.em.y, p.x - c.em.x) - Math.PI / 2;
        c.ang = lerpAngle(c.ang, target, Math.min(1, dt * 5));
        c.barrel.rotation.z = c.ang;
      }
    }
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
const PORTAL_FRAG = `
uniform float uTime; uniform vec3 uColor; uniform float uOpen;
varying vec2 vUv;
void main(){
  vec2 p = vUv - 0.5; p.x *= 1.8;
  float r = length(p);
  float a = atan(p.y, p.x);
  float swirl = 0.5 + 0.5 * sin(a * 5.0 + r * 18.0 - uTime * 4.0);
  float m = smoothstep(0.5, 0.0, r);
  vec3 col = mix(uColor, vec3(1.0), swirl * m * 0.6);
  gl_FragColor = vec4(col * (0.6 + swirl), m * (0.55 + 0.45 * swirl) * uOpen);
}`;
class ExitView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, -0.4);
    const arch = mesh(new THREE.TorusGeometry(0.75, 0.12, 8, 24, Math.PI), M.brass, 0, 0.25, 0);
    this.root.add(arch);
    for (const s of [-1, 1]) this.root.add(mesh(new THREE.BoxGeometry(0.24, 1.25, 0.3), M.brass, s * 0.75, -0.38, 0));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x8af0ff) }, uOpen: { value: 1 } },
      vertexShader: COLUMN_VERT, fragmentShader: PORTAL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.0), this.mat);
    disc.position.set(0, -0.05, 0);
    this.root.add(disc);
    this.light = new THREE.PointLight(0x8af0ff, 4, 6, 2);
    this.light.position.set(0, 0, 1);
    this.root.add(this.light);
    ctx.scene.add(this.root);
  }
  update(e, alpha, dt, ctx) {
    this.mat.uniforms.uTime.value += dt;
    this.mat.uniforms.uOpen.value = e.locked ? 0.15 : 1;
    if (Math.random() < dt * 8 && !e.locked) ctx.glow.spawn({ x: e.x + (Math.random() - 0.5) * 1.2, y: e.y - 0.9, z: -0.2, vy: 1 + Math.random(), life: 1.4, size: 0.12, color: 0x8af0ff, alpha: 0.8 });
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

class CollectibleView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    this.bob = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc84a, metalness: 1, roughness: 0.25, emissive: 0x6a4000, emissiveIntensity: 0.6 });
    const cone = mesh(new THREE.ConeGeometry(0.16, 0.36, 12), gold, 0, -0.1, 0);
    cone.rotation.x = Math.PI;
    const cap = mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 0.08, 0);
    const str = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), M.rope, 0, 0.35, 0);
    this.bob.add(cone, cap, str);
    this.root.add(this.bob);
    this.light = new THREE.PointLight(0xffc84a, 2, 3, 2);
    this.root.add(this.light);
    ctx.scene.add(this.root);
    this.t = 0;
  }
  update(e, alpha, dt) {
    this.t += dt;
    this.root.visible = !e.taken;
    this.bob.rotation.y = this.t * 1.5;
    this.bob.position.y = Math.sin(this.t * 2) * 0.1;
    this.bob.rotation.z = Math.sin(this.t * 1.3) * 0.15;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class TurretView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.root.position.set(e.x, e.y, 0);
    this.root.add(mesh(new THREE.BoxGeometry(0.95, 0.95, 1.8), M.darkIron));
    this.barrel = new THREE.Group();
    const b = mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.7, 12), M.iron, 0, 0.45, 0);
    this.barrel.add(b);
    this.chargeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 0 });
    this.barrel.add(mesh(new THREE.SphereGeometry(0.16, 10, 8), this.chargeMat, 0, 0.8, 0));
    this.barrel.rotation.z = Math.atan2(e.dy, e.dx) - Math.PI / 2;
    this.root.add(this.barrel);
    this.eye = mesh(new THREE.BoxGeometry(0.5, 0.08, 0.04), getMaterials().redGlow, 0, 0.2, 0.92);
    this.root.add(this.eye);
    ctx.scene.add(this.root);
  }
  update(e) {
    this.chargeMat.emissiveIntensity = e.on ? e.charge * e.charge * 5 : 0;
    this.eye.visible = e.on;
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

// ---------------------------------------------------------------------------
class WardenView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    this.flipG = new THREE.Group();
    this.root.add(this.flipG);
    this.face = new THREE.Group();
    this.flipG.add(this.face);
    const f = this.face;
    const armor = new THREE.MeshStandardMaterial({ map: getTextures().metal, normalMap: getTextures().metalN, color: 0x6a5a4a, metalness: 0.7, roughness: 0.45 });
    this.armor = armor;
    f.add(mesh(new THREE.BoxGeometry(0.78, 0.7, 0.62), armor, 0, 0.12, 0));
    f.add(mesh(new THREE.BoxGeometry(0.5, 0.3, 0.5), M.darkIron, 0, 0.58, 0));
    this.visorMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff3a20, emissiveIntensity: 2.5 });
    f.add(mesh(new THREE.BoxGeometry(0.06, 0.07, 0.4), this.visorMat, 0.26, 0.6, 0));
    for (const s of [-1, 1]) f.add(mesh(new THREE.SphereGeometry(0.2, 10, 8), armor, 0, 0.42, s * 0.4));
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(0, -0.2, s * 0.18);
      hip.add(mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.42, 8), M.iron, 0, -0.22, 0));
      hip.add(mesh(new THREE.BoxGeometry(0.3, 0.1, 0.2), M.darkIron, 0.05, -0.47, 0));
      f.add(hip);
      this.legs.push(hip);
    }
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(0, 0.4, s * 0.45);
      sh.add(mesh(new THREE.CapsuleGeometry(0.1, 0.4, 4, 8), M.iron, 0, -0.3, 0));
      sh.add(mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), armor, 0, -0.58, 0));
      f.add(sh);
      this.arms.push(sh);
    }
    this.footGlow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff6a20, emissiveIntensity: 0 });
    f.add(mesh(new THREE.BoxGeometry(0.7, 0.04, 0.6), this.footGlow, 0, -0.72, 0));
    this.halo = makeHalo(2.6);
    this.root.add(this.halo);
    ctx.scene.add(this.root);
    this.t = Math.random() * 4;
    this.faceAngle = 0;
  }
  update(e, alpha, dt) {
    this.t += dt;
    const p = interp(e, alpha);
    this.root.position.set(p.x, p.y, 0);
    this.flipG.rotation.x = e.gdir < 0 ? Math.PI : 0;
    this.faceAngle = lerpAngle(this.faceAngle, e.dir > 0 ? -0.55 : Math.PI + 0.55, Math.min(1, dt * 6));
    this.face.rotation.y = this.faceAngle;
    const ph = e.walkPhase * 1.6;
    const moving = e.moving && e.grounded;
    const amp = moving ? 0.6 : 0;
    this.legs[0].rotation.z = Math.sin(ph) * amp;
    this.legs[1].rotation.z = -Math.sin(ph) * amp;
    const flail = e.w === 0 || !e.grounded;
    this.arms[0].rotation.z = flail ? Math.sin(this.t * 9) * 1.2 + 1.5 : -Math.sin(ph) * amp * 0.6 + (e.alert > 0 ? 0.8 : 0);
    this.arms[1].rotation.z = flail ? -Math.sin(this.t * 9) * 1.2 + 1.5 : Math.sin(ph) * amp * 0.6 + (e.alert > 0 ? 0.8 : 0);
    this.visorMat.emissiveIntensity = e.alert > 0 ? 4 + Math.sin(this.t * 20) : 2;
    this.footGlow.emissiveIntensity = e.anchored ? 2 + Math.sin(this.t * 6) : 0;
    const k = 1 + Math.min(0.15, Math.max(0, e.w - 4) * 0.02);
    this.face.scale.set(k, 1, k);
    this.armor.color.setHex(e.w >= 9 ? 0x5a4a3a : 0x6a5a4a);
    this.halo.material.opacity = lerp(this.halo.material.opacity, e.w === 0 ? 0.45 : 0, Math.min(1, dt * 4));
  }
  remove(ctx) { ctx.scene.remove(this.root); }
}

class DroneView {
  constructor(e, ctx) {
    const M = getMaterials();
    this.root = new THREE.Group();
    const body = mesh(new THREE.SphereGeometry(0.34, 16, 12), M.darkIron);
    this.root.add(body);
    this.ringMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff3aa0, emissiveIntensity: 2 });
    const ring = mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 24), this.ringMat);
    ring.rotation.x = Math.PI / 2;
    this.root.add(ring);
    this.root.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), M.redGlow, 0.22, 0.05, 0.22));
    this.rotors = [];
    for (const s of [-1, 1]) {
      const arm = mesh(new THREE.BoxGeometry(0.5, 0.05, 0.08), M.iron, s * 0.4, 0.25, 0);
      this.root.add(arm);
      const rotor = new THREE.Group();
      rotor.position.set(s * 0.62, 0.32, 0);
      rotor.add(mesh(new THREE.BoxGeometry(0.6, 0.02, 0.08), M.iron));
      rotor.add(mesh(new THREE.BoxGeometry(0.08, 0.02, 0.6), M.iron));
      this.root.add(rotor);
      this.rotors.push(rotor);
    }
    const nozzle = mesh(new THREE.ConeGeometry(0.1, 0.35, 8), M.iron, 0, -0.45, 0);
    nozzle.rotation.x = Math.PI;
    this.root.add(nozzle);
    this.tendril = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), new THREE.MeshBasicMaterial({ color: 0xff3aa0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }));
    ctx.scene.add(this.tendril);
    this.tendril.visible = false;
    this.halo = makeHalo(1.8);
    this.root.add(this.halo);
    ctx.scene.add(this.root);
    this.t = 0;
  }
  update(e, alpha, dt, ctx) {
    this.t += dt;
    const p = interp(e, alpha);
    this.root.position.set(p.x, p.y, 0);
    for (const r of this.rotors) r.rotation.y = e.spin;
    this.root.rotation.z = e.stalled ? Math.sin(this.t * 7) * 0.4 : (e.body ? -e.body.getLinearVelocity().x * 0.05 : 0);
    this.ringMat.emissiveIntensity = e.draining ? 4 + Math.sin(this.t * 30) * 1.5 : e.stalled ? 0.3 : 2;
    const pl = ctx.sim.player;
    if (e.draining && pl && pl.alive) {
      const dx = pl.x - p.x, dy = pl.y - (p.y - 0.45);
      const L = Math.hypot(dx, dy);
      this.tendril.visible = true;
      this.tendril.position.set(p.x + dx / 2, p.y - 0.45 + dy / 2, 0);
      this.tendril.scale.set(1, L, 1);
      this.tendril.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      this.tendril.material.opacity = 0.5 + Math.sin(this.t * 25) * 0.3;
      if (Math.random() < dt * 30) ctx.glow.spawn({ x: pl.x, y: pl.y, vx: 0, vy: 0, tx: p.x, ty: p.y - 0.4, home: 6, life: 0.5, size: 0.18, color: 0xff3aa0 });
    } else this.tendril.visible = false;
    this.halo.material.opacity = lerp(this.halo.material.opacity, e.w === 0 ? 0.45 : 0, Math.min(1, dt * 4));
  }
  remove(ctx) { ctx.scene.remove(this.root); ctx.scene.remove(this.tendril); }
}

export const VIEW_TYPES = {
  player: PlayerView, prop: PropView, well: WellView, plate: PlateView, door: DoorView,
  fragile: FragileView, beam: BeamView, pulley: PulleyView, platform: PlatformView,
  vent: VentView, zone: ZoneView, exit: ExitView, collectible: CollectibleView,
  turret: TurretView, warden: WardenView, drone: DroneView, throat: ThroatView, extractor: ExtractorView,
};
