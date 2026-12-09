import * as THREE from 'three';
import { getTextures } from './textures.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function windowTexture(seed, lit) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 64, 128);
  const r = rng(seed);
  for (let y = 6; y < 124; y += 12) for (let x = 6; x < 60; x += 12) {
    if (r() < 0.45) {
      const k = 0.4 + r() * 0.6;
      ctx.fillStyle = `rgba(${lit[0]},${lit[1]},${lit[2]},${k})`;
      ctx.fillRect(x, y, 6, 7);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SKY_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FRAG = `
uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uSun; uniform vec2 uSunPos; uniform float uTime; uniform float uStars;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 p = vUv;
  float t = smoothstep(0.0, 1.0, p.y);
  vec3 col = mix(uBottom, uTop, pow(t, 0.8));
  vec2 sp = vec2(0.5 + uSunPos.x, 0.5 + uSunPos.y);
  float d = distance(vec2(p.x * 1.8, p.y), vec2(sp.x * 1.8, sp.y));
  col += uSun * (0.9 * exp(-d * 9.0) + 0.35 * exp(-d * 2.5));
  col += uSun * smoothstep(0.035, 0.025, d) * 1.5;
  // stars
  vec2 g = floor(p * vec2(220.0, 120.0));
  float s = step(0.996, hash(g)) * uStars * smoothstep(0.35, 0.9, p.y);
  s *= 0.6 + 0.4 * sin(uTime * 2.0 + hash(g + 3.1) * 40.0);
  col += vec3(s);
  // faint bands of distortion: the sky itself is unsettled
  col += 0.025 * sin(p.y * 40.0 + uTime * 0.3 + sin(p.x * 6.0 + uTime * 0.2) * 2.0) * uSun;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Backdrop {
  constructor(scene, camera, theme, def, sim) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.anim = [];
    this.time = 0;
    const W = sim.width, H = sim.height;
    const r = rng((def.id || 'x').split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    // sky dome attached to camera
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(theme.skyTop) }, uBottom: { value: new THREE.Color(theme.skyBottom) },
        uSun: { value: new THREE.Color(theme.sun) }, uSunPos: { value: new THREE.Vector2(...theme.sunPos) },
        uTime: { value: 0 }, uStars: { value: theme.backdrop === 'spire' || theme.backdrop === 'mills' ? 1 : 0.15 },
      },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.skyMat);
    this.sky.position.set(0, 0, -300);
    this.sky.scale.set(560, 300, 1);
    this.sky.renderOrder = -10;
    camera.add(this.sky);
    this.camera = camera;

    const x0 = -30, x1 = W + 30;
    const tex = getTextures();
    const kind = theme.backdrop;
    const silMat = (col, e = 0) => new THREE.MeshStandardMaterial({ color: col, roughness: 1, emissive: e ? col : 0x000000, emissiveIntensity: e });
    const dark = new THREE.Color(theme.fog).multiplyScalar(0.55);

    // Distant mountains / ridge silhouettes
    {
      const shape = new THREE.Shape();
      shape.moveTo(x0 - 60, -40);
      for (let x = x0 - 60; x <= x1 + 60; x += 6) shape.lineTo(x, H * 0.3 + 10 + Math.sin(x * 0.05 + r() * 2) * 8 + r() * 10);
      shape.lineTo(x1 + 60, -40);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: dark.clone().lerp(new THREE.Color(theme.skyBottom), 0.45), fog: false }));
      m.position.z = -140;
      this.group.add(m);
      const shape2 = new THREE.Shape();
      shape2.moveTo(x0 - 40, -40);
      for (let x = x0 - 40; x <= x1 + 40; x += 4) shape2.lineTo(x, H * 0.2 + 4 + Math.sin(x * 0.09 + 1) * 5 + r() * 6);
      shape2.lineTo(x1 + 40, -40);
      const m2 = new THREE.Mesh(new THREE.ShapeGeometry(shape2), new THREE.MeshBasicMaterial({ color: dark.clone().lerp(new THREE.Color(theme.skyBottom), 0.2), fog: false }));
      m2.position.z = -95;
      if (kind !== 'islands' && kind !== 'spire') this.group.add(m2);
    }

    // The Extractor: a distant tower bleeding light into the sky.
    {
      const tower = new THREE.Group();
      const towerMat = silMat(0x161018);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 6, 70, 8), towerMat);
      body.position.y = 35;
      tower.add(body);
      const ringMat = new THREE.MeshBasicMaterial({ color: theme.accent, fog: false });
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(6 + i * 2.5, 0.35, 6, 40), ringMat);
        ring.position.y = 55 + i * 6;
        ring.rotation.x = Math.PI / 2;
        tower.add(ring);
        this.anim.push((t) => { ring.rotation.z = t * (0.3 + i * 0.2); ring.position.y = 55 + i * 6 + Math.sin(t + i) * 1.5; });
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.8, 260, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      beam.position.y = 70 + 130;
      tower.add(beam);
      this.anim.push((t) => { beam.material.opacity = 0.25 + Math.sin(t * 2.3) * 0.1; });
      tower.position.set(W * 0.7 + 20, -10, kind === 'spire' ? -60 : -120);
      tower.scale.setScalar(kind === 'spire' ? 0.7 : 1);
      this.group.add(tower);
    }

    if (kind === 'city') {
      for (let i = 0; i < 46; i++) {
        const w = 4 + r() * 7, h = 8 + r() * 26, d = 4 + r() * 5;
        const z = -42 - r() * 60;
        const wt = windowTexture(i * 13 + 1, [255, 200, 120]);
        wt.repeat.set(Math.round(w / 2), Math.round(h / 4));
        const mat = new THREE.MeshStandardMaterial({ color: 0x2a1c22, roughness: 0.95, emissive: 0xffffff, emissiveMap: wt, emissiveIntensity: 0.55 });
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        const x = x0 + r() * (x1 - x0);
        const floating = r() < 0.12;
        const baseY = -10 + h / 2 + (floating ? 6 + r() * 10 : 0);
        b.position.set(x, baseY, z);
        b.rotation.z = floating ? (r() - 0.5) * 0.4 : 0;
        this.group.add(b);
        // pitched roof
        const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.75, 2.5, 4), silMat(0x2a1a20));
        roof.position.set(0, h / 2 + 1.2, 0); roof.rotation.y = Math.PI / 4;
        b.add(roof);
        if (floating) {
          const ph = r() * 6;
          this.anim.push((t) => { b.position.y = baseY + Math.sin(t * 0.4 + ph) * 0.8; b.rotation.z = Math.sin(t * 0.2 + ph) * 0.15; });
        }
      }
    } else if (kind === 'quarry') {
      for (let i = 0; i < 24; i++) {
        const w = 8 + r() * 14, h = 4 + r() * 10;
        const z = -20 - r() * 50;
        const terrace = new THREE.Mesh(new THREE.BoxGeometry(w, h, 6), new THREE.MeshStandardMaterial({ map: tex.stone, color: new THREE.Color(theme.rock).lerp(new THREE.Color(theme.fog), 0.4), roughness: 1 }));
        terrace.position.set(x0 + r() * (x1 - x0), -6 + h / 2 + r() * 8, z);
        this.group.add(terrace);
      }
      for (let i = 0; i < 6; i++) {
        const crane = new THREE.Group();
        const mat = silMat(0x8a5a2a);
        const mast = new THREE.Mesh(new THREE.BoxGeometry(0.8, 30, 0.8), mat);
        mast.position.y = 15; crane.add(mast);
        const jib = new THREE.Mesh(new THREE.BoxGeometry(22, 0.7, 0.7), mat);
        jib.position.set(6, 30, 0); crane.add(jib);
        const cable = new THREE.Mesh(new THREE.BoxGeometry(0.08, 12, 0.08), silMat(0x222222));
        cable.position.set(14, 24, 0); crane.add(cable);
        const load = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 2.5), silMat(0x555048));
        load.position.set(14, 17, 0); crane.add(load);
        crane.position.set(x0 + r() * (x1 - x0), -6, -35 - r() * 30);
        const ph = r() * 6;
        this.anim.push((t) => { crane.rotation.y = Math.sin(t * 0.1 + ph) * 0.5; load.position.y = 17 + Math.sin(t * 0.7 + ph) * 2.5; });
        this.group.add(crane);
      }
    } else if (kind === 'mills') {
      for (let i = 0; i < 10; i++) {
        const R = 4 + r() * 8;
        const gear = new THREE.Group();
        const gm = new THREE.MeshStandardMaterial({ color: 0x5a3a2a, metalness: 0.7, roughness: 0.5 });
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1, 24), gm);
        disc.rotation.x = Math.PI / 2;
        gear.add(disc);
        const teeth = Math.round(R * 3);
        for (let k = 0; k < teeth; k++) {
          const tth = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 1), gm);
          const a = k / teeth * Math.PI * 2;
          tth.position.set(Math.cos(a) * (R + 0.5), Math.sin(a) * (R + 0.5), 0);
          tth.rotation.z = a;
          gear.add(tth);
        }
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.25, R * 0.25, 1.4, 16), new THREE.MeshStandardMaterial({ color: 0xff7a30, emissive: 0xff5a10, emissiveIntensity: 0.8 }));
        hub.rotation.x = Math.PI / 2;
        gear.add(hub);
        gear.position.set(x0 + r() * (x1 - x0), r() * H, -25 - r() * 40);
        const sp = (r() - 0.5) * 0.6;
        this.anim.push((t) => { gear.rotation.z = t * sp; });
        this.group.add(gear);
      }
      for (let i = 0; i < 14; i++) {
        const h = 20 + r() * 30;
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.6, h, 10), silMat(0x2a1a18));
        stack.position.set(x0 + r() * (x1 - x0), -6 + h / 2, -40 - r() * 40);
        const glow = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.2, 6, 16), new THREE.MeshBasicMaterial({ color: 0xff6a20, fog: false }));
        glow.position.y = h / 2 - 1; glow.rotation.x = Math.PI / 2;
        stack.add(glow);
        this.group.add(stack);
        this.smokeSources = this.smokeSources || [];
        this.smokeSources.push(new THREE.Vector3(stack.position.x, stack.position.y + h / 2, stack.position.z));
      }
    } else if (kind === 'islands') {
      for (let i = 0; i < 26; i++) {
        const R = 2 + r() * 7;
        const isl = new THREE.Group();
        const rock = new THREE.Mesh(new THREE.ConeGeometry(R, R * 1.8, 7), new THREE.MeshStandardMaterial({ map: tex.stone, color: theme.rock, roughness: 1 }));
        rock.rotation.x = Math.PI; rock.position.y = -R * 0.9;
        isl.add(rock);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.02, R, 0.6, 7), new THREE.MeshStandardMaterial({ color: theme.rockTop, roughness: 1 }));
        isl.add(top);
        if (r() < 0.6) {
          const hut = new THREE.Mesh(new THREE.BoxGeometry(R * 0.5, R * 0.4, R * 0.5), silMat(0x9a8a7a));
          hut.position.y = R * 0.2 + 0.3; isl.add(hut);
          const roof = new THREE.Mesh(new THREE.ConeGeometry(R * 0.45, R * 0.35, 4), silMat(0x7a4a3a));
          roof.position.y = R * 0.55 + 0.3; roof.rotation.y = Math.PI / 4; isl.add(roof);
        }
        const bx = x0 + r() * (x1 - x0), by = -5 + r() * (H + 20), bz = -20 - r() * 70;
        isl.position.set(bx, by, bz);
        const ph = r() * 6, amp = 0.5 + r() * 1.5;
        this.anim.push((t) => { isl.position.y = by + Math.sin(t * 0.3 + ph) * amp; isl.rotation.z = Math.sin(t * 0.2 + ph) * 0.08; });
        this.group.add(isl);
      }
      // clouds
      const cloudMat = new THREE.SpriteMaterial({ map: tex.dot, color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
      for (let i = 0; i < 40; i++) {
        const s = new THREE.Sprite(cloudMat);
        s.scale.set(18 + r() * 20, 6 + r() * 6, 1);
        const cx = x0 + r() * (x1 - x0);
        s.position.set(cx, -10 + r() * (H + 20), -40 - r() * 60);
        const sp = 0.3 + r() * 0.5;
        this.anim.push((t) => { s.position.x = x0 + ((cx - x0 + t * sp) % (x1 - x0)); });
        this.group.add(s);
      }
    } else if (kind === 'spire') {
      for (let i = 0; i < 12; i++) {
        const R = 10 + i * 4;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.25 + r() * 0.4, 6, 64),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.accent).multiplyScalar(0.4 + r() * 0.6), fog: false }));
        ring.position.set(W / 2, H / 2, -60 - i * 6);
        const sp = (r() - 0.5) * 0.3;
        ring.rotation.x = (r() - 0.5) * 0.6;
        this.anim.push((t) => { ring.rotation.z = t * sp; ring.rotation.y = Math.sin(t * 0.1 + i) * 0.3; });
        this.group.add(ring);
      }
      for (let i = 0; i < 16; i++) {
        const h = 80;
        const p = new THREE.Mesh(new THREE.BoxGeometry(2 + r() * 3, h, 2 + r() * 3), new THREE.MeshStandardMaterial({ color: 0x1a1428, roughness: 0.6, metalness: 0.5 }));
        p.position.set(x0 + r() * (x1 - x0), H / 2, -20 - r() * 40);
        this.group.add(p);
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.15, h, 0.15), new THREE.MeshBasicMaterial({ color: theme.accent, fog: false }));
        line.position.set(p.geometry.parameters.width / 2 + 0.05, 0, p.geometry.parameters.depth / 2 + 0.05);
        p.add(line);
        const ph = r() * 6;
        this.anim.push((t) => { line.material.color.setHex(theme.accent).multiplyScalar(0.5 + 0.5 * Math.sin(t * 3 + ph)); });
      }
    }

    // Floating debris: the world is letting go of its weight.
    {
      const n = Math.round(60 * (theme.debris || 0.3));
      const geo = new THREE.DodecahedronGeometry(1, 0);
      const mat = new THREE.MeshStandardMaterial({ map: tex.stone, color: theme.rock, roughness: 1 });
      const inst = new THREE.InstancedMesh(geo, mat, n);
      const items = [];
      for (let i = 0; i < n; i++) {
        items.push({ x: x0 + r() * (x1 - x0), y: -4 + r() * (H + 16), z: -8 - r() * 40, s: 0.2 + r() * 1.3, ph: r() * 6, sp: 0.2 + r() * 0.5, rx: r() * 6, ry: r() * 6 });
      }
      const dummy = new THREE.Object3D();
      this.anim.push((t) => {
        items.forEach((it, i) => {
          dummy.position.set(it.x, it.y + Math.sin(t * it.sp + it.ph) * 0.8, it.z);
          dummy.rotation.set(it.rx + t * it.sp * 0.3, it.ry + t * it.sp * 0.2, 0);
          dummy.scale.setScalar(it.s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
      });
      this.group.add(inst);
    }
    scene.add(this.group);
  }
  update(dt, particles) {
    this.time += dt;
    this.skyMat.uniforms.uTime.value = this.time;
    for (const f of this.anim) f(this.time);
    if (this.smokeSources && particles && Math.random() < dt * 20) {
      const s = this.smokeSources[Math.floor(Math.random() * this.smokeSources.length)];
      particles.spawn({ x: s.x, y: s.y, z: s.z, vx: 0.6 + Math.random(), vy: 2 + Math.random(), life: 6, size: 6, endSize: 22, color: 0x3a2a28, alpha: 0.5, fadeIn: 0.5 });
    }
  }
  dispose() {
    this.scene.remove(this.group);
    this.camera.remove(this.sky);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
  }
}
