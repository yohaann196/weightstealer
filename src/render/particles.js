import * as THREE from 'three';

const VERT = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D uTex;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 t = texture2D(uTex, gl_PointCoord);
  gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
  if (gl_FragColor.a < 0.01) discard;
}`;

export class Particles {
  constructor(scene, tex, max = 3000, additive = true) {
    this.max = max;
    this.n = 0;
    this.p = []; // particle records
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geom = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 400 } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 10 : 9;
    scene.add(this.points);
    this.tmpColor = new THREE.Color();
  }
  setScale(s) { this.mat.uniforms.uScale.value = s; }
  spawn(o) {
    if (this.p.length >= this.max) this.p.shift();
    const c = this.tmpColor.set(o.color != null ? o.color : 0xffffff);
    this.p.push({
      x: o.x, y: o.y, z: o.z || 0,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: o.life || 1, age: 0,
      size: o.size || 0.3, endSize: o.endSize != null ? o.endSize : (o.size || 0.3),
      alpha: o.alpha != null ? o.alpha : 1,
      r: c.r, g: c.g, b: c.b,
      grav: o.gravity || 0, drag: o.drag || 0,
      fadeIn: o.fadeIn || 0,
      tx: o.tx, ty: o.ty, tz: o.tz, // optional homing target
      home: o.home || 0,
      onDone: o.onDone,
    });
  }
  update(dt) {
    const keep = [];
    for (const q of this.p) {
      q.age += dt;
      if (q.age >= q.life) { if (q.onDone) q.onDone(q); continue; }
      if (q.home && q.tx != null) {
        const t = q.age / q.life;
        const k = Math.min(1, dt * q.home * (0.4 + t * 3));
        q.x += (q.tx - q.x) * k; q.y += (q.ty - q.y) * k; q.z += ((q.tz || 0) - q.z) * k;
      }
      q.vy -= q.grav * dt;
      const dr = Math.max(0, 1 - q.drag * dt);
      q.vx *= dr; q.vy *= dr; q.vz *= dr;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      keep.push(q);
    }
    this.p = keep;
    const n = Math.min(keep.length, this.max);
    for (let i = 0; i < n; i++) {
      const q = keep[i];
      const t = q.age / q.life;
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      this.size[i] = q.size + (q.endSize - q.size) * t;
      let a = q.alpha * (1 - t);
      if (q.fadeIn) a *= Math.min(1, q.age / q.fadeIn);
      this.alpha[i] = a;
      this.color[i * 3] = q.r; this.color[i * 3 + 1] = q.g; this.color[i * 3 + 2] = q.b;
    }
    this.geom.setDrawRange(0, n);
    for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) this.geom.attributes[k].needsUpdate = true;
  }
  clear() { this.p = []; this.geom.setDrawRange(0, 0); }
  dispose(scene) { scene.remove(this.points); this.geom.dispose(); this.mat.dispose(); }
}

// Chunky debris that tumbles and bounces off solid tiles.
export class Debris {
  constructor(scene, max = 400) {
    this.max = max;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.05 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.items = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.c = new THREE.Color();
    this.solid = () => false;
  }
  spawn(o) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({
      x: o.x, y: o.y, z: o.z || 0, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
      wx: (Math.random() - 0.5) * 12, wy: (Math.random() - 0.5) * 12, wz: (Math.random() - 0.5) * 12,
      size: o.size || 0.2, life: o.life || 2.5, age: 0, color: o.color || 0x888888,
    });
  }
  update(dt) {
    const keep = [];
    for (const d of this.items) {
      d.age += dt;
      if (d.age > d.life) continue;
      d.vy -= 30 * dt;
      const nx = d.x + d.vx * dt, ny = d.y + d.vy * dt;
      if (this.solid(nx, ny)) {
        if (!this.solid(d.x, ny)) { d.vx *= -0.4; }
        else { d.vy *= -0.35; d.vx *= 0.7; d.wx *= 0.6; d.wz *= 0.6; }
      } else { d.x = nx; d.y = ny; }
      d.z += d.vz * dt;
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      keep.push(d);
    }
    this.items = keep;
    let i = 0;
    for (const d of keep) {
      const k = Math.min(1, (d.life - d.age) / 0.5);
      this.q.setFromEuler(this.e.set(d.rx, d.ry, d.rz));
      this.s.setScalar(d.size * k);
      this.m.compose(this.v.set(d.x, d.y, d.z), this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.c.set(d.color));
      i++;
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.items = []; this.mesh.count = 0; }
}
