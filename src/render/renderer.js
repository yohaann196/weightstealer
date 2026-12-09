import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { THEMES } from './themes.js';
import { buildTerrain, makeSolidTest } from './terrain.js';
import { Backdrop } from './backdrop.js';
import { Particles, Debris } from './particles.js';
import { VIEW_TYPES } from './views.js';
import { getTextures } from './textures.js';
import { HEFT, WEIGHTLESS, INFUSE, signalColor } from './materials.js';

const FINISH_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.9 }, uPulse: { value: 0 }, uPulseColor: { value: new THREE.Color(1, 1, 1) }, uWarp: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uPulse; uniform vec3 uPulseColor; uniform float uWarp;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      // gravity warp ripple
      float r = length(c);
      uv += c * uWarp * 0.04 * sin(r * 30.0 - uTime * 12.0);
      float ca = 0.0015 + uWarp * 0.004;
      vec4 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      col.a = 1.0;
      float v = smoothstep(0.85, 0.25, r * uVignette);
      col.rgb *= mix(0.68, 1.0, v);
      col.rgb += (hash(uv * 900.0 + uTime) - 0.5) * 0.008 * (0.4 + dot(col.rgb, vec3(0.33)));
      col.rgb = mix(col.rgb, uPulseColor, uPulse * smoothstep(0.2, 0.75, r));
      gl_FragColor = col;
    }`,
};

export class GameRenderer {
  constructor(container) {
    this.container = container;
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 800);
    this.scene.add(this.camera);
    this.camDist = 18.5;
    this.cam = { x: 0, y: 0, vx: 0, look: 0 };
    this.shake = 0;
    this.time = 0;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight(0x8090ff, 0.35);
    this.fill.position.set(-10, 4, 20);
    this.scene.add(this.fill);

    this.composer = new EffectComposer(r);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.55, 0.82);
    this.finish = new ShaderPass(FINISH_SHADER);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.finish);
    this.composer.addPass(new OutputPass());

    const tex = getTextures();
    this.glow = new Particles(this.scene, tex.dot, 3500, true);
    this.smoke = new Particles(this.scene, tex.dot, 1500, false);
    this.debris = new Debris(this.scene, 400);
    this.views = new Map();
    this.boltMeshes = new Map();
    this.boltGeo = new THREE.SphereGeometry(0.16, 10, 8);
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xffd080 });
    this.reticle = this.makeReticle();
    this.scene.add(this.reticle);
    this.quality = 'high';
    this.pulse = 0; this.warp = 0;
    this.levelGroup = null;
    this.backdrop = null;
    this.ctx = { scene: this.scene, glow: this.glow, smoke: this.smoke, sim: null, selfXfer: 0 };
    this.vec = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  makeReticle() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: HEFT, transparent: true, opacity: 0.9, depthTest: false });
    this.reticleMat = mat;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const corner = new THREE.Group();
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.02), mat);
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.02), mat);
      h.position.set(-sx * 0.12, 0, 0);
      v.position.set(0, -sy * 0.12, 0);
      h.renderOrder = v.renderOrder = 20;
      corner.add(h, v);
      corner.userData.sx = sx; corner.userData.sy = sy;
      g.add(corner);
    }
    g.renderOrder = 20;
    g.visible = false;
    return g;
  }

  setQuality(q) {
    this.quality = q;
    const r = this.renderer;
    r.setPixelRatio(q === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : 1.5));
    r.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    this.bloom.enabled = q !== 'low';
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const ps = h * this.renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.glow.setScale(ps);
    this.smoke.setScale(ps);
    this.width = w; this.height = h;
  }

  clearLevel() {
    for (const [, v] of this.views) v.remove(this.ctx);
    this.views.clear();
    for (const [, m] of this.boltMeshes) this.scene.remove(m);
    this.boltMeshes.clear();
    if (this.levelGroup) {
      this.scene.remove(this.levelGroup);
      this.levelGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
      this.levelGroup = null;
    }
    if (this.backdrop) { this.backdrop.dispose(); this.backdrop = null; }
    this.glow.clear(); this.smoke.clear(); this.debris.clear();
  }

  addLamps(sim, theme) {
    // warm hanging lamps along the ceiling of interior levels
    const H = sim.height, W = sim.width;
    const solid = (c, r) => r < 0 || r >= H || c < 0 || c >= W || !!(sim.tiles[r] && sim.tiles[r][c]);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: theme.accent, emissiveIntensity: 3 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, metalness: 0.7, roughness: 0.4 });
    const bulbGeo = new THREE.SphereGeometry(0.16, 10, 8);
    const capGeo = new THREE.ConeGeometry(0.34, 0.3, 10, 1, true);
    let placed = 0;
    for (let c = 4; c < W - 2 && placed < 8; c += 11) {
      // find a ceiling: first empty tile below a solid one, scanning from the top
      let r = 0;
      while (r < H && solid(c, r)) r++;
      if (r >= H - 3 || r === 0) continue;
      let depth = 0;
      while (r + depth < H && !solid(c, r + depth)) depth++;
      if (depth < 4) continue;
      const y = H - r - 0.9;
      const lamp = new THREE.Group();
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 4), capMat);
      cord.position.y = 0.5;
      const cap = new THREE.Mesh(capGeo, capMat); cap.position.y = 0.12;
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      const light = new THREE.PointLight(theme.accent, 140, 24, 1.5);
      lamp.add(cord, cap, bulb, light);
      lamp.position.set(c + 0.5, y, 0.4);
      this.levelGroup.add(lamp);
      placed++;
    }
  }

  loadLevel(sim, def) {
    this.clearLevel();
    const theme = THEMES[def.theme] || THEMES.lowfall;
    this.theme = theme;
    this.sim = sim;
    this.ctx.sim = sim;
    this.scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
    this.scene.background = new THREE.Color(theme.skyBottom);
    this.hemi.color.setHex(theme.hemiSky);
    this.hemi.groundColor.setHex(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;
    this.sun.color.setHex(theme.sunColor);
    this.sun.intensity = theme.sunIntensity;
    this.sunDir = new THREE.Vector3(...theme.sunDir).normalize();
    if (def.interior) {
      // indoors the ceiling would shade everything: light from the front instead
      this.sunDir = new THREE.Vector3(theme.sunDir[0] * 0.5, 0.42, 1.0).normalize();
      this.hemi.intensity = theme.hemiIntensity * 1.45;
      this.sun.intensity = theme.sunIntensity * 0.8;
    }
    this.levelGroup = buildTerrain(sim, theme, def);
    this.scene.add(this.levelGroup);
    if (def.interior) this.addLamps(sim, theme);
    this.camDist = def.cameraDist || 18.5;
    this.backdrop = new Backdrop(this.scene, this.camera, theme, def, sim);
    this.debris.solid = makeSolidTest(sim);
    this.syncViews(sim);
    const p = sim.player;
    this.cam.x = p.x; this.cam.y = p.y; this.cam.look = 0;
    this.snapCamera = true;
  }

  syncViews(sim) {
    const seen = new Set();
    for (const e of sim.entities) {
      if (!e.alive && e.type !== 'player') continue;
      seen.add(e);
      if (!this.views.has(e)) {
        const V = VIEW_TYPES[e.type];
        if (!V) continue;
        this.views.set(e, new V(e, this.ctx));
      }
    }
    for (const [e, v] of this.views) {
      if (!seen.has(e) || (!e.alive && e.type !== 'player')) { v.remove(this.ctx); this.views.delete(e); }
    }
  }

  // Unproject a screen point onto the z = 0 play plane.
  screenToWorld(px, py) {
    const ndc = new THREE.Vector2((px / this.width) * 2 - 1, -(py / this.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.z) < 1e-6) return { x: o.x, y: o.y };
    const t = -o.z / d.z;
    return { x: o.x + d.x * t, y: o.y + d.y * t };
  }
  worldToScreen(x, y, z = 0) {
    this.vec.set(x, y, z).project(this.camera);
    return { x: (this.vec.x * 0.5 + 0.5) * this.width, y: (-this.vec.y * 0.5 + 0.5) * this.height, behind: this.vec.z > 1 };
  }

  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }

  handleEvents(events) {
    const g = this.glow, sm = this.smoke, theme = this.theme;
    for (const e of events) {
      switch (e.type) {
        case 'transfer': {
          const col = e.mode === 'siphon' || e.mode === 'lighten' ? HEFT : INFUSE;
          if (e.mode === 'lighten' || e.mode === 'heavy') {
            this.ctx.selfXfer = 0.35;
            for (let i = 0; i < 14; i++) {
              const a = Math.random() * Math.PI * 2;
              g.spawn({ x: e.x + Math.cos(a) * 0.9, y: e.y + Math.sin(a) * 0.9, tx: e.x, ty: e.y, home: 5, life: 0.45, size: 0.22, endSize: 0.05, color: e.mode === 'lighten' ? WEIGHTLESS : col });
            }
            if (e.mode === 'lighten') for (let i = 0; i < 6; i++) g.spawn({ x: e.x, y: e.y - 0.6, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2, life: 0.7, size: 0.15, color: WEIGHTLESS });
            this.pulse = Math.max(this.pulse, 0.12);
            this.pulseColor = e.mode === 'lighten' ? WEIGHTLESS : INFUSE;
          } else {
            g.spawn({ x: e.x, y: e.y, tx: e.tx, ty: e.ty, home: 7, life: 0.35, size: 0.6, endSize: 0.25, color: col });
            for (let i = 0; i < 10; i++) g.spawn({ x: e.tx, y: e.ty, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5, life: 0.4, size: 0.14, color: col, drag: 4 });
            const v = [...this.views.entries()].find(([en]) => en.id === e.id);
            if (v && v[0].w === 0) for (let i = 0; i < 16; i++) g.spawn({ x: e.x + (Math.random() - 0.5), y: e.y + (Math.random() - 0.5), vx: 0, vy: 1 + Math.random(), life: 1, size: 0.12, color: WEIGHTLESS });
          }
          break;
        }
        case 'impact': case 'land': {
          const mag = e.mag * (e.type === 'land' ? Math.max(e.w, 0.5) / 3 : 1);
          const n = Math.min(24, Math.round(mag / 4));
          for (let i = 0; i < n; i++) sm.spawn({ x: e.x + (Math.random() - 0.5) * 0.8, y: e.y + 0.05, z: (Math.random() - 0.5), vx: (Math.random() - 0.5) * 4, vy: Math.random() * 1.5, life: 0.8 + Math.random() * 0.5, size: 0.5, endSize: 1.4, color: 0xb0a090, alpha: 0.4, drag: 3 });
          if (mag > 40) this.addShake(Math.min(0.6, mag / 300));
          break;
        }
        case 'jump':
          for (let i = 0; i < 5; i++) sm.spawn({ x: e.x + (Math.random() - 0.5) * 0.4, y: e.y, vx: (Math.random() - 0.5) * 2, vy: 0.3, life: 0.5, size: 0.3, endSize: 0.8, color: 0xc0b0a0, alpha: 0.3, drag: 3 });
          break;
        case 'break': {
          const area = e.hw * e.hh * 4;
          for (let i = 0; i < Math.min(60, area * 14); i++) {
            this.debris.spawn({ x: e.x + (Math.random() - 0.5) * e.hw * 2, y: e.y + (Math.random() - 0.5) * e.hh * 2, z: (Math.random() - 0.5) * 1.5, vx: (Math.random() - 0.5) * 6, vy: Math.random() * 4 - 1, vz: (Math.random() - 0.5) * 3, size: 0.12 + Math.random() * 0.25, color: e.reinforced ? 0x8a8a96 : 0xb09078, life: 2 + Math.random() });
          }
          for (let i = 0; i < 30; i++) sm.spawn({ x: e.x + (Math.random() - 0.5) * e.hw * 2, y: e.y, z: (Math.random() - 0.5), vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 2, life: 1.4, size: 0.8, endSize: 2.2, color: 0xa09080, alpha: 0.45, drag: 2 });
          this.addShake(e.reinforced ? 0.9 : 0.45);
          break;
        }
        case 'death': {
          for (let i = 0; i < 50; i++) {
            const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6;
            g.spawn({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.9 + Math.random() * 0.6, size: 0.25, endSize: 0.05, color: i % 3 ? HEFT : 0xff6a4a, drag: 2.5 });
          }
          for (let i = 0; i < 6; i++) this.debris.spawn({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 4, size: 0.12, color: 0xb8402e, life: 2 });
          this.addShake(0.7);
          this.pulse = 0.5; this.pulseColor = 0xff3020;
          break;
        }
        case 'win':
          for (let i = 0; i < 60; i++) {
            const a = (i / 60) * Math.PI * 2;
            g.spawn({ x: e.x + Math.cos(a) * 0.3, y: e.y + Math.sin(a) * 0.3, vx: Math.cos(a) * 4, vy: Math.sin(a) * 4 + 1, life: 1.2, size: 0.22, color: 0x8af0ff, drag: 2 });
          }
          this.pulse = 0.35; this.pulseColor = 0x8af0ff;
          break;
        case 'pickup':
          for (let i = 0; i < 40; i++) {
            const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 4;
            g.spawn({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, size: 0.2, color: 0xffd060, drag: 2 });
          }
          this.pulse = 0.25; this.pulseColor = 0xffc84a;
          break;
        case 'doorOpen': case 'doorClose':
          for (let i = 0; i < 8; i++) sm.spawn({ x: e.x + (Math.random() - 0.5), y: e.y + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5), vy: Math.random(), life: 0.8, size: 0.4, endSize: 1, color: 0x908070, alpha: 0.3 });
          break;
        case 'plateOn':
          for (let i = 0; i < 16; i++) g.spawn({ x: e.x + (Math.random() - 0.5) * 1.2, y: e.y + 0.1, vx: 0, vy: 1 + Math.random() * 2, life: 0.6, size: 0.12, color: 0xfff0c0, alpha: 0.8 });
          break;
        case 'fire':
          for (let i = 0; i < 8; i++) g.spawn({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, life: 0.3, size: 0.25, color: HEFT });
          break;
        case 'boltHit':
          for (let i = 0; i < 18; i++) g.spawn({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, life: 0.5, size: 0.2, color: HEFT, drag: 3 });
          if (e.player) { this.pulse = 0.3; this.pulseColor = HEFT; this.addShake(0.2); }
          break;
        case 'boltSplash':
          for (let i = 0; i < 10; i++) g.spawn({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4, life: 0.35, size: 0.15, color: 0xffa040, drag: 3 });
          break;
        case 'shove':
          for (let i = 0; i < 12; i++) g.spawn({ x: e.x, y: e.y, vx: e.dir * (2 + Math.random() * 4), vy: (Math.random() - 0.3) * 4, life: 0.4, size: 0.18, color: 0xffffff, drag: 3 });
          this.addShake(0.25);
          break;
        case 'enemyDown':
          for (let i = 0; i < 40; i++) {
            const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 5;
            g.spawn({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.7, size: 0.25, color: e.kind === 'drone' ? 0xff3aa0 : 0xff6a20, drag: 2 });
          }
          for (let i = 0; i < 14; i++) this.debris.spawn({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 5, size: 0.12 + Math.random() * 0.15, color: 0x4a4a52, life: 2.2 });
          this.addShake(0.4);
          break;
        case 'spawn':
          if (e.respawn) {
            for (let i = 0; i < 30; i++) {
              const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 0.6;
              g.spawn({ x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, tx: e.x, ty: e.y, home: 6, life: 0.5, size: 0.2, endSize: 0.05, color: 0xbfe8ff });
            }
            for (let i = 0; i < 10; i++) sm.spawn({ x: e.x + (Math.random() - 0.5), y: e.y + (Math.random() - 0.5), vx: (Math.random() - 0.5), vy: Math.random(), life: 0.9, size: 0.5, endSize: 1.4, color: 0xa0b0c0, alpha: 0.35 });
          }
          break;
        case 'drain':
          this.pulse = Math.max(this.pulse, 0.2); this.pulseColor = 0xff3aa0;
          break;
        case 'zoneOn':
          this.warp = Math.max(this.warp, 0.5);
          break;
        case 'gravityQuake':
          this.warp = 1; this.addShake(0.6);
          break;
        case 'throatBurst': {
          const col = e.core ? 0x8af0ff : HEFT;
          for (let i = 0; i < (e.core ? 160 : 70); i++) {
            const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * (e.core ? 12 : 7);
            g.spawn({ x: e.x, y: e.y, z: (Math.random() - 0.5) * 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.8 + Math.random() * 0.8, size: 0.28, endSize: 0.05, color: i % 4 ? col : 0xffffff, drag: 1.6 });
          }
          for (let i = 0; i < 30; i++) sm.spawn({ x: e.x + (Math.random() - 0.5) * 2, y: e.y + (Math.random() - 0.5) * 2, z: (Math.random() - 0.5), vx: (Math.random() - 0.5) * 4, vy: Math.random() * 3, life: 1.8, size: 1, endSize: 3, color: 0x706050, alpha: 0.4, drag: 1.5 });
          this.pulse = e.core ? 1 : 0.5; this.pulseColor = col;
          this.addShake(e.core ? 1.2 : 0.7);
          break;
        }
        case 'bossDown':
          this.warp = 1;
          this.addShake(1.2);
          for (let i = 0; i < 120; i++) {
            const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 10;
            g.spawn({ x: e.x + (Math.random() - 0.5) * 8, y: e.y - 3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1.2 + Math.random(), size: 0.25, color: HEFT, drag: 1.2 });
          }
          break;
      }
    }
  }

  updateBolts(sim, alpha) {
    const live = new Set();
    for (const b of sim.bolts) {
      live.add(b.id);
      let m = this.boltMeshes.get(b.id);
      if (!m) { m = new THREE.Mesh(this.boltGeo, this.boltMat); this.scene.add(m); this.boltMeshes.set(b.id, m); }
      m.position.set(b.px + (b.x - b.px) * alpha, b.py + (b.y - b.py) * alpha, 0);
      if (Math.random() < 0.7) this.glow.spawn({ x: m.position.x, y: m.position.y, life: 0.35, size: 0.35, endSize: 0.05, color: HEFT, alpha: 0.7 });
    }
    for (const [id, m] of this.boltMeshes) if (!live.has(id)) { this.scene.remove(m); this.boltMeshes.delete(id); }
  }

  updateReticle(sim, dt) {
    const t = sim.target;
    const r = this.reticle;
    if (!t || !t.alive || sim.state !== 'play' || this.cinematic) { r.visible = false; return; }
    r.visible = true;
    const b = t.bounds();
    const st = sim.targetStatus;
    const mode = sim.beam ? sim.beam.mode : null;
    this.reticleMat.color.setHex(st !== 'ok' ? 0xff4a3a : mode === 'infuse' ? INFUSE : HEFT);
    this.reticleMat.opacity = st === 'ok' ? 0.95 : 0.6;
    const pad = 0.2 + Math.sin(this.time * 6) * 0.06 + (mode ? 0.08 : 0);
    r.position.set(b.x, b.y, 1.1);
    for (const c of r.children) c.position.set(c.userData.sx * (b.hw + pad), c.userData.sy * (b.hh + pad), 0);
  }

  updateBeamStream(sim, dt) {
    const bm = sim.beam;
    if (!bm || !bm.target.alive) return;
    const p = sim.player;
    const t = bm.target;
    const hx = p.x + p.facing * 0.3, hy = p.y + 0.05 * p.gdir;
    const from = bm.mode === 'siphon' ? { x: t.x, y: t.y } : { x: hx, y: hy };
    const to = bm.mode === 'siphon' ? { x: hx, y: hy } : { x: t.x, y: t.y };
    const col = bm.mode === 'siphon' ? HEFT : INFUSE;
    const n = Math.round(dt * 90);
    for (let i = 0; i < n; i++) {
      const sx = from.x + (Math.random() - 0.5) * (bm.mode === 'siphon' ? t.bounds().hw * 1.6 : 0.2);
      const sy = from.y + (Math.random() - 0.5) * (bm.mode === 'siphon' ? t.bounds().hh * 1.6 : 0.2);
      this.glow.spawn({ x: sx, y: sy, z: (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2 + 1, tx: to.x, ty: to.y, home: 5, life: 0.45, size: 0.16, endSize: 0.06, color: col, alpha: 0.9 });
    }
  }

  updateCamera(sim, dt) {
    const p = sim.player;
    const v = p.body ? p.body.getLinearVelocity() : { x: 0, y: 0 };
    const lookTarget = p.alive ? p.facing * 1.4 + Math.max(-2, Math.min(2, v.x * 0.25)) : 0;
    this.cam.look += (lookTarget - this.cam.look) * Math.min(1, dt * 1.6);
    let tx = p.x + this.cam.look;
    let ty = p.y + 1.2 * (p.gdir || 1);
    if (this.focus) { tx = this.focus.x; ty = this.focus.y; }
    const k = this.snapCamera ? 1 : 1 - Math.exp(-dt * 4.5);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * (this.snapCamera ? 1 : 1 - Math.exp(-dt * 3.5));
    this.snapCamera = false;
    const halfH = this.camDist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const halfW = halfH * this.camera.aspect;
    const W = sim.width, H = sim.height;
    let cx = this.cam.x, cy = this.cam.y;
    if (W > halfW * 2 - 1) cx = Math.max(halfW - 0.5, Math.min(W - halfW + 0.5, cx)); else cx = W / 2;
    if (H > halfH * 2 - 2) cy = Math.max(halfH - 1.5, Math.min(H - halfH + 2.5, cy)); else cy = H / 2;
    if (this.camOverride) { cx = this.camOverride.x; cy = this.camOverride.y; this.camDist = this.camOverride.dist; this.cam.x = cx; this.cam.y = cy; }
    const s = this.shake;
    const sx = (Math.random() - 0.5) * s * 0.5, sy = (Math.random() - 0.5) * s * 0.5;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.camera.position.set(cx + sx, cy + 2.4 + sy, this.camDist);
    this.camera.lookAt(cx + sx * 0.5, cy + 0.2 + sy * 0.5, 0);
    // shadows follow the view
    const tgt = new THREE.Vector3(cx, cy, 0);
    this.sun.target.position.copy(tgt);
    this.sun.position.copy(tgt).addScaledVector(this.sunDir, 40);
  }

  frame(sim, alpha, dt, events) {
    this.time += dt;
    this.syncViews(sim);
    this.handleEvents(events);
    this.ctx.selfXfer = Math.max(0, this.ctx.selfXfer - dt);
    for (const [e, v] of this.views) {
      if (e.type === 'player' && !e.alive) { v.root.visible = false; for (const s of v.scarfSegs) s.visible = false; continue; }
      v.update(e, alpha, dt, this.ctx);
    }
    this.updateBolts(sim, alpha);
    this.updateReticle(sim, dt);
    this.updateBeamStream(sim, dt);
    this.updateCamera(sim, dt);
    if (this.backdrop) this.backdrop.update(dt, this.smoke);
    // ambient motes drifting through the scene
    if (this.theme && Math.random() < dt * 25) {
      this.glow.spawn({ x: this.cam.x + (Math.random() - 0.5) * 34, y: this.cam.y + (Math.random() - 0.5) * 18, z: -4 + Math.random() * 6, vx: (Math.random() - 0.5) * 0.3, vy: 0.2 + Math.random() * 0.4, life: 4, size: 0.08, color: this.theme.motes, alpha: 0.6, fadeIn: 1 });
    }
    this.glow.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
    this.pulse = Math.max(0, this.pulse - dt * 1.2);
    this.warp = Math.max(0, this.warp - dt * 1.0);
    this.finish.uniforms.uTime.value = this.time;
    this.finish.uniforms.uPulse.value = this.pulse;
    this.finish.uniforms.uPulseColor.value.setHex(this.pulseColor || 0xffffff);
    this.finish.uniforms.uWarp.value = this.warp;
    this.composer.render(dt);
  }
}
