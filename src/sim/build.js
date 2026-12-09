import { CAT } from './constants.js';
import { makeBody, addFixture, boxShape } from './physics.js';
import { Player } from './player.js';
import { Prop, Well, Plate, Door, Fragile, Beam, PulleyLift, Platform, Vent, Zone, Exit, Collectible, Turret } from './objects.js';
import { Warden, Drone } from './enemies.js';
import { Throat, Extractor } from './boss.js';

export const TILE_MATERIAL = { '#': 1, '=': 2, 'g': 3 };
const DOOR_LETTERS = 'ABDEFGIJKLNQUY';

export function mergeRects(mask, W, H) {
  const used = mask.map((row) => row.map(() => false));
  const out = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (!mask[r][c] || used[r][c]) continue;
      let w = 1;
      while (c + w < W && mask[r][c + w] && !used[r][c + w]) w++;
      let h = 1;
      outer: while (r + h < H) {
        for (let k = 0; k < w; k++) if (!mask[r + h][c + k] || used[r + h][c + k]) break outer;
        h++;
      }
      for (let i = 0; i < h; i++) for (let k = 0; k < w; k++) used[r + i][c + k] = true;
      out.push({ c, r, w, h });
    }
  }
  return out;
}

export function parseGrid(def) {
  const H = def.map.length;
  const W = Math.max(...def.map.map((r) => r.length));
  const grid = def.map.map((r) => r.padEnd(W, ' '));
  return { W, H, grid };
}

export function buildLevel(sim, def, opts) {
  const { W, H, grid } = parseGrid(def);
  sim.width = W; sim.height = H; sim.grid = grid;
  const ch = (c, r) => (r < 0 || r >= H || c < 0 || c >= W ? ' ' : grid[r][c]);
  const bottom = (r) => H - r - 1;
  const props = def.props || {};
  const counters = {};
  const take = (key) => {
    const v = props[key];
    const i = counters[key] || 0;
    counters[key] = i + 1;
    if (Array.isArray(v)) return v[i] || {};
    return v || {};
  };
  const world = sim.world;

  // --- terrain --------------------------------------------------------------
  sim.tiles = [];
  for (let r = 0; r < H; r++) {
    const row = [];
    for (let c = 0; c < W; c++) row.push(TILE_MATERIAL[grid[r][c]] || 0);
    sim.tiles.push(row);
  }
  sim.terrainBody = makeBody(world, { type: 'static', x: 0, y: 0, userData: { type: 'terrain' } });
  // Plates (digits) and vents (V) sit in the floor row, flush with the floor.
  const isInset = (k) => (k >= '1' && k <= '9') || k === 'V';
  // a plate with rock above and open air below faces downwards (for inverted gravity)
  const solidCh = (r, c) => r < 0 || r >= H || c < 0 || c >= W || !!TILE_MATERIAL[grid[r][c]];
  const isCeilingInset = (r, c) => solidCh(r - 1, c) && !solidCh(r + 1, c) && grid[r][c] !== 'V';
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (!isInset(grid[r][c])) continue;
      if (c > 0 && grid[r][c - 1] === grid[r][c]) continue;
      let len = 1;
      while (c + len < W && grid[r][c + len] === grid[r][c]) len++;
      const top = H - r;
      const fill = grid[r][c] === 'V' ? 0.2 : 0.18;
      const ceil = isCeilingInset(r, c);
      addFixture(sim.terrainBody,
        boxShape(len / 2, (1 - fill) / 2, { x: c + len / 2, y: ceil ? top - (1 - fill) / 2 : top - 1 + (1 - fill) / 2 }), { cat: CAT.TERRAIN, friction: 0.7, userData: { mat: 1 } });
    }
  }
  sim.insetTiles = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (isInset(grid[r][c])) sim.insetTiles.push({ c, r, k: grid[r][c] });
  for (const mat of [1, 2, 3]) {
    const mask = sim.tiles.map((row) => row.map((m) => m === mat));
    for (const rc of mergeRects(mask, W, H)) {
      addFixture(sim.terrainBody, boxShape(rc.w / 2, rc.h / 2, { x: rc.c + rc.w / 2, y: H - rc.r - rc.h / 2 }), {
        cat: CAT.TERRAIN, friction: 0.7, userData: mat === 3 ? { glass: true } : { mat },
      });
    }
  }
  // spikes
  sim.spikes = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const k = grid[r][c];
      if (k !== '^' && k !== 'v') continue;
      if (c > 0 && grid[r][c - 1] === k) continue;
      let len = 1;
      while (c + len < W && grid[r][c + len] === k) len++;
      const up = k === '^';
      const y0 = bottom(r);
      const baseY = up ? y0 + 0.12 : y0 + 0.88;
      addFixture(sim.terrainBody, boxShape(len / 2, 0.12, { x: c + len / 2, y: baseY }), { cat: CAT.TERRAIN, friction: 0.7, userData: { spikes: true } });
      const kr = up ? { x0: c + 0.06, x1: c + len - 0.06, y0: y0, y1: y0 + 0.5 } : { x0: c + 0.06, x1: c + len - 0.06, y0: y0 + 0.5, y1: y0 + 1 };
      sim.killRects.push(kr);
      sim.spikes.push({ c, r, len, up });
    }
  }

  // --- rectangular runs (doors, fragile) -----------------------------------
  const visited = grid.map((row) => [...row].map(() => false));
  const rectRun = (c, r, k) => {
    let w = 1;
    while (ch(c + w, r) === k && !visited[r][c + w]) w++;
    let h = 1;
    outer: while (r + h < H) {
      for (let i = 0; i < w; i++) if (ch(c + i, r + h) !== k || visited[r + h][c + i]) break outer;
      h++;
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) visited[r + j][c + i] = true;
    return { w, h };
  };

  let playerAt = null;
  const add = (e) => { sim.entities.push(e); return e; };

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const k = grid[r][c];
      if (visited[r][c]) continue;
      const y0 = bottom(r);
      const cx = c + 0.5;
      switch (k) {
        case 'P': playerAt = { x: cx, y: y0 + 0.73 }; break;
        case 'X': add(new Exit(sim, cx, y0 + 1.0)); break;
        case 'C': add(new Prop(sim, 'crate', cx, y0 + 0.49, take('C'))); break;
        case 'c': add(new Prop(sim, 'smallcrate', cx, y0 + 0.33, take('c'))); break;
        case 'S': add(new Prop(sim, 'sealed', cx, y0 + 0.49, take('S'))); break;
        case 'f': add(new Prop(sim, 'feather', cx, y0 + 0.11, take('f'))); break;
        case 'o': add(new Prop(sim, 'pebble', cx, y0 + 0.25, take('o'))); break;
        case 'O': add(new Prop(sim, 'boulder', c + 1, y0 + 0.95, take('O'))); break;
        case 'K': add(new Prop(sim, 'core', cx, y0 + 0.41, take('K'))); break;
        case 'H': add(new Well(sim, cx, y0 + 0.5, take('H'))); break;
        case 'M': add(new Well(sim, c + 1.5, y0 + 1.5, Object.assign({ big: true }, take('M')))); break;
        case 'w': add(new Warden(sim, cx, y0 + 0.75, take('w'))); break;
        case 'd': add(new Drone(sim, cx, y0 + 0.5, take('d'))); break;
        case 'T': add(new Turret(sim, cx, y0 + 0.5, take('T'))); break;
        case '*': add(new Collectible(sim, cx, y0 + 0.5)); break;
        case 'x': {
          const { w, h } = rectRun(c, r, k);
          add(new Fragile(sim, c + w / 2, H - r - h / 2, w / 2, h / 2, take('x')));
          break;
        }
        case 'V': {
          let w = 1;
          while (ch(c + w, r) === 'V') w++;
          for (let i = 0; i < w; i++) visited[r][c + i] = true;
          const o = take('V');
          let top = r;
          while (top - 1 >= 0 && !TILE_MATERIAL[ch(c, top - 1)] && (o.height == null || r - top + 1 <= o.height)) top--;
          add(new Vent(sim, c, H - r - 0.2, c + w, H - top, o));
          addFixture(sim.terrainBody, boxShape(w / 2, 0.1, { x: c + w / 2, y: H - r - 0.1 }), { cat: CAT.TERRAIN, friction: 0.7, userData: { grate: true } });
          break;
        }
        default:
          if (k >= '1' && k <= '9') {
            let w = 1;
            while (ch(c + w, r) === k) w++;
            for (let i = 0; i < w; i++) visited[r][c + i] = true;
            const o = take(k);
            const defSig = 'ABDEFGIJK'[k.charCodeAt(0) - 49];
            const ceil = o.ceiling != null ? o.ceiling : isCeilingInset(r, c);
            add(new Plate(sim, c + w / 2, ceil ? H - r - 1 + 0.09 : H - r - 0.09, w, Object.assign({ signal: defSig, ceiling: ceil }, o)));
          } else if (DOOR_LETTERS.includes(k)) {
            const { w, h } = rectRun(c, r, k);
            const o = Object.assign({ signal: k }, take(k));
            add(new Door(sim, c + w / 2, H - r - h / 2, w / 2, h / 2, o));
          }
      }
    }
  }

  // --- explicit structures (grid-line coordinates: x = col, y = H - row) -------
  const gx = (c) => c;
  const gy = (r) => H - r;
  for (const b of def.beams || []) {
    add(new Beam(sim, Object.assign({}, b, { px: gx(b.at[0]), py: gy(b.at[1]) })));
  }
  for (const p of def.pulleys || []) {
    add(new PulleyLift(sim, {
      width: p.width || 3,
      ax: gx(p.a[0]), ay: gy(p.a[1]) - 0.16,
      bx: gx(p.b[0]), by: gy(p.b[1]) - 0.16,
      wheelY: gy(p.wheel),
      minY: gy(p.range[1]) - 0.16, maxY: gy(p.range[0]) - 0.16,
      weightA: p.weightA, weightB: p.weightB,
    }));
  }
  for (const p of def.platforms || []) {
    add(new Platform(sim, Object.assign({}, p, { path: p.path.map(([c, r]) => ({ x: gx(c), y: gy(r) - (p.height || 0.4) / 2 })) })));
  }
  if (def.boss) {
    const B = def.boss;
    for (const t of B.throats) add(new Throat(sim, gx(t.at[0]), gy(t.at[1]), { need: t.need }));
    if (B.core) add(new Throat(sim, gx(B.core.at[0]), gy(B.core.at[1]), { need: B.core.need, core: true }));
    add(new Extractor(sim, Object.assign({}, B, {
      x: gx(B.at[0]), y: gy(B.at[1]),
      emitters: B.emitters.map(([c, r]) => ({ x: gx(c), y: gy(r) })),
    })));
  }
  for (const z of def.zones || []) {
    const [c, r, w, h] = z.rect;
    const zone = add(new Zone(sim, gx(c), gy(r) - h, gx(c) + w, gy(r), z));
    sim.zones.push(zone);
  }
  for (const m of def.messages || []) {
    const [c, r, w, h] = m.rect;
    sim.messages.push(Object.assign({ x0: gx(c), x1: gx(c) + w, y0: gy(r) - h, y1: gy(r), shown: false }, m));
  }

  if (!playerAt) throw new Error(`Level ${def.id} has no player start`);
  sim.player = add(new Player(sim, playerAt.x, playerAt.y, {
    selfWeight: opts.selfWeight != null ? opts.selfWeight : (def.selfWeight != null ? def.selfWeight : 3),
    reservoir: opts.reservoir != null ? opts.reservoir : (def.reservoir || 0),
    capacity: sim.capacity,
  }));
  sim.gx = gx; sim.gy = gy;
}
