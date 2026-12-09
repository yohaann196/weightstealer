import * as THREE from 'three';

// Procedural textures: everything is generated, nothing is downloaded.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}
function valueNoise(size, scale, seed, octaves = 4) {
  const r = rng(seed);
  const grid = [];
  const n = 64;
  for (let i = 0; i < n * n; i++) grid.push(r());
  const at = (x, y) => grid[((y % n + n) % n) * n + ((x % n + n) % n)];
  const smooth = (t) => t * t * (3 - 2 * t);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = 1, tot = 0, f = scale;
    for (let o = 0; o < octaves; o++) {
      const fx = x / size * f, fy = y / size * f;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = smooth(fx - ix), ty = smooth(fy - iy);
      // wrap at f for tiling
      const w = (a) => ((a % f) + f) % f;
      const a = at(w(ix), w(iy)), b = at(w(ix + 1), w(iy)), c = at(w(ix), w(iy + 1)), d = at(w(ix + 1), w(iy + 1));
      v += amp * ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
      tot += amp; amp *= 0.5; f *= 2;
    }
    out[y * size + x] = v / tot;
  }
  return out;
}

function heightToNormal(h, size, strength) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255;
    img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function toTexture(h, size, colorFn, srgb = true) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = colorFn(h[i], i % size, Math.floor(i / size));
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const cache = {};
export function getTextures() {
  if (cache.done) return cache;
  const S = 256;
  // Stone block: one tile, chiselled edges and noise.
  {
    const n = valueNoise(S, 8, 11, 5);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const e = Math.min(x, y, S - 1 - x, S - 1 - y) / S;
      const edge = Math.min(1, e / 0.035);
      h[y * S + x] = n[y * S + x] * 0.75 + edge * 0.25 - (e < 0.008 ? 0.12 : 0);
    }
    cache.stone = toTexture(h, S, (v) => { const k = 135 + v * 120; return [k, k * 0.98, k * 0.95]; });
    cache.stoneN = heightToNormal(h, S, 6);
  }
  // Metal plate with rivets
  {
    const n = valueNoise(S, 16, 23, 3);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = 0.5 + n[y * S + x] * 0.15;
      const e = Math.min(x, y, S - 1 - x, S - 1 - y);
      if (e < 6) v -= 0.25;
      for (const [rx, ry] of [[22, 22], [S - 22, 22], [22, S - 22], [S - 22, S - 22]]) {
        const d = Math.hypot(x - rx, y - ry);
        if (d < 9) v += (9 - d) / 9 * 0.5;
      }
      h[y * S + x] = v;
    }
    cache.metal = toTexture(h, S, (v) => { const k = 120 + v * 120; return [k, k, k * 1.02]; });
    cache.metalN = heightToNormal(h, S, 5);
  }
  // Wooden crate
  {
    const n = valueNoise(S, 4, 37, 4);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const grain = Math.sin((y / S) * 60 + n[y * S + x] * 9) * 0.5 + 0.5;
      const e = Math.min(x, y, S - 1 - x, S - 1 - y) / S;
      let v = grain * 0.35 + 0.4;
      if (e < 0.12) v = 0.75 + grain * 0.1; // frame
      if (Math.abs(x - y) < 14 || Math.abs(x + y - S) < 14) v = 0.72 + grain * 0.1; // brace
      if (Math.floor(y / (S / 4)) !== Math.floor((y + 3) / (S / 4))) v -= 0.25;
      h[y * S + x] = v;
    }
    cache.wood = toTexture(h, S, (v) => [100 + v * 120, 64 + v * 80, 36 + v * 44]);
    cache.woodN = heightToNormal(h, S, 4);
  }
  // Brick back wall
  {
    const n = valueNoise(S, 16, 51, 4);
    const h = new Float32Array(S * S);
    const rows = 8, cols = 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const ry = Math.floor(y / (S / rows));
      const off = (ry % 2) * (S / cols / 2);
      const bx = (x + off) % (S / cols), by = y % (S / rows);
      const mortar = bx < 4 || by < 4;
      h[y * S + x] = mortar ? 0.1 : 0.6 + n[y * S + x] * 0.4;
    }
    cache.brick = toTexture(h, S, (v) => { const k = 70 + v * 150; return [k, k, k]; });
    cache.brickN = heightToNormal(h, S, 4);
  }
  // Soft round particle sprite
  {
    const c = canvas(64);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    cache.dot = new THREE.CanvasTexture(c);
  }
  cache.done = true;
  return cache;
}
