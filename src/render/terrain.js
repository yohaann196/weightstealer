import * as THREE from 'three';
import { getTextures } from './textures.js';

export const DEPTH_FRONT = 1.0;
export const DEPTH_BACK = -1.6;
const DEPTH = DEPTH_FRONT - DEPTH_BACK;
const ZC = (DEPTH_FRONT + DEPTH_BACK) / 2;

function hash(a, b, s = 0) {
  let h = (a * 374761393 + b * 668265263 + s * 2147483647) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Builds the static level geometry: rock, girders, glass, spikes, back wall, decor.
export function buildTerrain(sim, theme, def) {
  const tex = getTextures();
  const group = new THREE.Group();
  const W = sim.width, H = sim.height;
  const PAD = 14;
  const tileAt = (c, r) => {
    if (r >= H) return 1;
    const cc = Math.max(0, Math.min(W - 1, c));
    if (r < 0) {
      const t = sim.tiles[0][cc];
      return t ? 1 : 0;
    }
    const t = sim.tiles[r][cc];
    if (c < 0 || c >= W) return t ? 1 : 0;
    return t;
  };
  const isSolidVis = (c, r) => {
    const t = tileAt(c, r);
    return t === 1 || t === 2;
  };
  const insets = new Set((sim.insetTiles || []).map((t) => t.c + ',' + t.r));
  const cells = { 1: [], 2: [], 3: [] };
  const caps = [];
  for (let r = -PAD; r < H + PAD; r++) {
    for (let c = -PAD; c < W + PAD; c++) {
      let t = tileAt(c, r);
      if (insets.has(c + ',' + r)) t = 1;
      if (!t) continue;
      const out = c < 0 || c >= W || r < 0 || r >= H;
      cells[t].push({ c, r, out });
      if ((t === 1 || t === 2) && !isSolidVis(c, r - 1) && tileAt(c, r - 1) !== 3 && !insets.has(c + ',' + r)) caps.push({ c, r, t });
    }
  }
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Rock
  const rockMat = new THREE.MeshStandardMaterial({
    map: tex.stone, normalMap: tex.stoneN, normalScale: new THREE.Vector2(0.9, 0.9),
    color: theme.rock, roughness: 0.92, metalness: 0.02,
  });
  const boxGeo = new THREE.BoxGeometry(1, 1, DEPTH);
  // stretch UVs on the long sides so the texture isn't smeared
  const mkInst = (geo, mat, list, place, castShadow = true) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { place(it, dummy, color); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, color); });
    m.castShadow = castShadow; m.receiveShadow = true;
    m.instanceMatrix.needsUpdate = true;
    group.add(m);
    return m;
  };
  mkInst(boxGeo, rockMat, cells[1], (it, d, col) => {
    d.position.set(it.c + 0.5, H - it.r - 0.5, ZC);
    d.scale.set(1, 1, 1);
    d.rotation.set(0, 0, Math.floor(hash(it.c, it.r) * 4) * Math.PI / 2);
    const v = 0.82 + hash(it.c, it.r, 3) * 0.3 - (it.out ? 0.12 : 0);
    col.setScalar(v);
  });
  // Girders
  const metalMat = new THREE.MeshStandardMaterial({
    map: tex.metal, normalMap: tex.metalN, color: theme.metal, roughness: 0.5, metalness: 0.7,
  });
  mkInst(boxGeo, metalMat, cells[2], (it, d, col) => {
    d.position.set(it.c + 0.5, H - it.r - 0.5, ZC);
    d.scale.set(1, 1, 1);
    d.rotation.set(0, 0, 0);
    col.setScalar(0.85 + hash(it.c, it.r, 5) * 0.2);
  });
  // Glass
  if (cells[3].length) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x9fe8ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1,
      emissive: 0x2a6a80, emissiveIntensity: 0.4, depthWrite: false,
    });
    const gm = mkInst(new THREE.BoxGeometry(0.98, 0.98, DEPTH * 0.6), glassMat, cells[3], (it, d, col) => {
      d.position.set(it.c + 0.5, H - it.r - 0.5, ZC * 0.6);
      d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0);
      col.setScalar(1);
    }, false);
    gm.renderOrder = 5;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xbfefff, emissive: 0x6fdfff, emissiveIntensity: 0.9 });
    const edges = [];
    for (const it of cells[3]) edges.push(it);
    mkInst(new THREE.BoxGeometry(1.0, 0.06, 0.08), frameMat, edges.flatMap((it) => [{ ...it, k: 0 }, { ...it, k: 1 }]), (it, d, col) => {
      d.position.set(it.c + 0.5, H - it.r - (it.k ? 0.97 : 0.03), DEPTH_FRONT * 0.6);
      d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0); col.setScalar(1);
    }, false);
  }
  // Caps on exposed tops
  const capMat = new THREE.MeshStandardMaterial({ color: theme.rockTop, roughness: 0.85, map: tex.stone });
  mkInst(new THREE.BoxGeometry(1.0, 0.16, DEPTH + 0.06), capMat, caps, (it, d, col) => {
    d.position.set(it.c + 0.5, H - it.r - 0.07, ZC);
    d.scale.set(1.0 + (hash(it.c, it.r, 9) * 0.02), 1, 1);
    d.rotation.set(0, 0, 0);
    const v = it.t === 2 ? 0.7 : 0.85 + hash(it.c, it.r, 7) * 0.25;
    col.setScalar(v);
  });

  // Spikes
  const spikeList = [];
  for (const s of sim.spikes || []) for (let i = 0; i < s.len * 3; i++) for (let z = 0; z < 3; z++) spikeList.push({ x: s.c + (i + 0.5) / 3, r: s.r, up: s.up, z });
  if (spikeList.length) {
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xd0d4dc, metalness: 0.9, roughness: 0.25, emissive: 0x401010, emissiveIntensity: 0.3 });
    mkInst(new THREE.ConeGeometry(0.15, 0.5, 6), spikeMat, spikeList, (it, d, col) => {
      const yb = H - it.r - 1;
      d.position.set(it.x, it.up ? yb + 0.25 + 0.12 : yb + 1 - 0.25 - 0.12, -0.7 + it.z * 0.7);
      d.rotation.set(it.up ? 0 : Math.PI, 0, 0);
      d.scale.set(1, 0.8 + hash(it.x * 10, it.z) * 0.4, 1);
      col.setScalar(1);
    });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x3a3a44, metalness: 0.6, roughness: 0.5 });
    mkInst(new THREE.BoxGeometry(1, 0.24, 2.2), baseMat, sim.spikes.flatMap((s) => Array.from({ length: s.len }, (_, i) => ({ c: s.c + i, r: s.r, up: s.up }))), (it, d, col) => {
      const yb = H - it.r - 1;
      d.position.set(it.c + 0.5, it.up ? yb + 0.12 : yb + 0.88, -0.1);
      d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); col.setScalar(1);
    });
  }

  // Back wall
  if (def.interior) {
    const bt = tex.brick.clone();
    bt.needsUpdate = true;
    bt.repeat.set((W + PAD * 2) / 2, (H + PAD * 2) / 2);
    const bn = tex.brickN.clone();
    bn.needsUpdate = true;
    bn.repeat.copy(bt.repeat);
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(W + PAD * 2, H + PAD * 2),
      new THREE.MeshStandardMaterial({ map: bt, normalMap: bn, color: theme.back, roughness: 0.95 })
    );
    wall.position.set(W / 2, H / 2, DEPTH_BACK - 0.02);
    wall.receiveShadow = true;
    group.add(wall);
    // pillars for depth
    const pillarMat = new THREE.MeshStandardMaterial({ map: tex.stone, color: theme.back, roughness: 0.9 });
    const pillars = [];
    for (let c = 3; c < W; c += 9 + Math.floor(hash(c, 1) * 4)) pillars.push(c);
    mkInst(new THREE.BoxGeometry(1.2, 1, 0.6), pillarMat, pillars, (c, d, col) => {
      d.position.set(c, H / 2, DEPTH_BACK + 0.28);
      d.scale.set(1, H + PAD * 2, 1); d.rotation.set(0, 0, 0); col.setScalar(0.8);
    });
  }

  // Decorations behind the play plane on exposed tops
  const decor = [];
  for (const cp of caps) {
    if (cp.r < 0 || cp.r >= H || cp.c < 0 || cp.c >= W) continue;
    const h = hash(cp.c, cp.r, 21);
    if (h < 0.45) decor.push({ c: cp.c, r: cp.r, k: Math.floor(hash(cp.c, cp.r, 22) * 3), h });
  }
  const decoMats = {
    lowfall: [0x6d8a4a, 0x7a6050, 0x8aa050],
    quarry: [0xa09080, 0x8a8478, 0xb0a490],
    mills: [0x7a4a30, 0x5a5058, 0x9a5a30],
    heights: [0x7ac090, 0x9090b0, 0x90d0a0],
    spire: [0x8a60c0, 0x504860, 0xb080ff],
  }[def.theme] || [0x777777, 0x777777, 0x777777];
  const deco = [
    new THREE.ConeGeometry(0.12, 0.45, 5),
    new THREE.DodecahedronGeometry(0.18),
    new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5),
  ];
  for (let k = 0; k < 3; k++) {
    const list = decor.filter((d) => d.k === k);
    const mat = new THREE.MeshStandardMaterial({ color: decoMats[k], roughness: 0.9, emissive: def.theme === 'spire' && k === 2 ? 0x6030a0 : 0x000000 });
    mkInst(deco[k], mat, list, (it, d, col) => {
      d.position.set(it.c + 0.2 + it.h, H - it.r + 0.15, DEPTH_BACK + 0.35 + hash(it.c, it.r, 30) * 0.9);
      d.rotation.set(0, it.h * 10, (hash(it.c, it.r, 31) - 0.5) * 0.4);
      d.scale.setScalar(0.7 + hash(it.c, it.r, 33) * 0.8);
      col.setScalar(1);
    }, false);
  }
  return group;
}

// Quick visual solidity test (for debris bounces).
export function makeSolidTest(sim) {
  return (x, y) => {
    const c = Math.floor(x), r = sim.height - 1 - Math.floor(y);
    if (r >= sim.height) return true;
    if (r < 0 || c < 0 || c >= sim.width) return false;
    return !!sim.tiles[r][c];
  };
}
