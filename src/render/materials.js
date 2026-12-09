import * as THREE from 'three';
import { getTextures } from './textures.js';

export const SIGNAL_COLORS = {
  A: 0xffb347, B: 0x4fd8ff, D: 0xff5fd2, E: 0x7dff6a, F: 0xff5a4a, G: 0xb68cff,
  I: 0xfff06a, J: 0x6affd8, K: 0xff9a6a, L: 0x9ab8ff, N: 0xd8ff6a, Q: 0xff6a9a, U: 0x6a9aff, Y: 0xffd0a0,
};
export function signalColor(name) {
  if (!name) return 0xffffff;
  const k = name.replace(/[!&|]/g, '')[0];
  return SIGNAL_COLORS[k] || 0xffffff;
}

export const HEFT = 0xffb347;      // stolen weight glows amber
export const WEIGHTLESS = 0x6fe8ff; // weightless things glow cyan
export const INFUSE = 0xb98cff;

let mats = null;
export function getMaterials() {
  if (mats) return mats;
  const t = getTextures();
  mats = {
    wood: new THREE.MeshStandardMaterial({ map: t.wood, normalMap: t.woodN, roughness: 0.8, color: 0xffffff }),
    iron: new THREE.MeshStandardMaterial({ map: t.metal, normalMap: t.metalN, color: 0x55596a, roughness: 0.45, metalness: 0.8 }),
    darkIron: new THREE.MeshStandardMaterial({ map: t.metal, normalMap: t.metalN, color: 0x2e3038, roughness: 0.5, metalness: 0.8 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8963a, roughness: 0.35, metalness: 0.9 }),
    rock: new THREE.MeshStandardMaterial({ map: t.stone, normalMap: t.stoneN, color: 0x9a8a7a, roughness: 0.95 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x2d3a48, roughness: 0.95 }),
    clothDark: new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.95 }),
    scarf: new THREE.MeshStandardMaterial({ color: 0xb8402e, roughness: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xd9a88a, roughness: 0.7 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x4a3326, roughness: 0.8 }),
    feather: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.6, side: THREE.DoubleSide }),
    heftGlow: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: HEFT, emissiveIntensity: 2.2 }),
    cyanGlow: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: WEIGHTLESS, emissiveIntensity: 2.0 }),
    redGlow: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2a1a, emissiveIntensity: 2.5 }),
    white: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x6a5238, roughness: 1 }),
  };
  return mats;
}
