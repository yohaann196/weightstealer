// Bot solutions: one per level. Each proves the level can be finished with
// exactly the controls and rules the player has.
// target helper: the nearest live entity of a type (optionally filtered)
function nearest(type, filter) {
  return (s) => {
    let best = null, bd = Infinity;
    for (const e of s.entities) {
      if (!e.alive || (e.type !== type && e.kind !== type) || (filter && !filter(e))) continue;
      const d = Math.hypot(e.x - s.player.x, e.y - s.player.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  };
}

// Boss helper: wait for leeches to close in, make each too heavy to fly, then
// siphon back the scrap they leave.
function swatLeeches(n) {
  const out = [];
  const close = (s) => s.find('drone').some((d) => Math.hypot(d.x - s.player.x, d.y - s.player.y) < 7.5 && s.losClear(s.player.x, s.player.y, d.x, d.y, [s.player.body, d.body], true, false));
  for (let i = 0; i < n; i++) {
    out.push(['until', (s) => !s.find('drone').length || close(s), 3]);
    out.push(['until', (s) => { if (!s.find('drone').length) return true; const d = nearest('drone')(s); return d.w > d.lift; }, 6,
      (s) => { const d = nearest('drone')(s); return d ? { aimMode: 'point', aimX: d.x, aimY: d.y, infuseHeld: true, infusePressed: s.frame % 25 === 0 } : {}; }]);
    out.push(['wait', 1.0]);
  }
  out.push(['until', (s) => !s.find('prop', (e) => e.kind === 'scrap' && e.w > 0 && Math.hypot(e.x - s.player.x, e.y - s.player.y) < 8).length, 10,
    (s) => { const sc = nearest('prop', (e) => e.kind === 'scrap' && e.w > 0)(s); return sc ? { aimMode: 'point', aimX: sc.x, aimY: sc.y, siphonHeld: true, siphonPressed: s.frame % 25 === 0 } : {}; }]);
  return out;
}

export const SOLUTIONS = {
  '1-1': [
    ['walk', 8.8], ['jumpTo', 11.3], ['walk', 15.5],
    ['siphon', { near: [18, 9] }, 5],
    ['push', 22.66],
    ['jumpTo', 23.5], ['jumpTo', 26.5],
    ['walk', 30.6], ['jump', 1, 0.6, 0.35],
    ['exit'],
  ],
  '1-2': [
    ['siphon', { near: [4, 11] }, 5],
    ['jumpTo', 6.5], ['walk', 8.4], ['push', 12.18],
    ['infuse', { near: [9, 11] }, 4], ['wait', 1.2],
    ['jumpTo', 15], ['walk', 23.5], ['siphon', { near: [25, 11] }, 3],
    ['jumpTo', 25.5], ['jump', 0, 0.6], ['jumpTo', 27.5], ['walk', 29.5],
    ['infuse', { near: [29, 13] }, 3], ['wait', 1.2],
    ['exit'],
  ],
  '1-3': [
    ['lighten', 1], ['walk', 8.5], ['jumpTo', 11.5], ['walk', 19.6],
    ['hold', { right: true }, 0.5],
    ['until', (s) => s.player.y > 17, 6],
    ['until', (s) => s.player.x > 24.6 && s.player.grounded, 4, { right: true }],
    ['jumpTo', 27.6], ['siphon', { near: [26, 3] }, 4], ['walk', 31.5],
    ['heavy', 3], ['until', (s) => s.player.grounded && s.player.y < 5, 5],
    ['exit'],
  ],
  '1-4': [
    ['lighten', 1], ['walk', 26],
    ['siphon', { near: [28, 8] }, 5], ['heavy', 6],
    ['walk', 32.5], ['until', (s) => s.player.grounded && s.player.y < 7, 5],
    ['lighten', 6], ['infuse', { near: [33, 18] }, 1], ['lighten', 1],
    ['walk', 44.5], ['jump', 0, 1], ['walk', 50],
    ['exit'],
  ],
  '1-5': [
    ['walk', 9], ['siphon', { near: [17, 13] }, 4], ['wait', 1.5],
    ['walk', 21.5], ['infuse', { near: [29, 13] }, 2], ['wait', 1.5],
    ['walk', 26.8], ['jumpTo', 33], ['siphon', { near: [36, 13] }, 4],
    ['jumpTo', 38], ['walk', 40.2], ['push', 44.3],
    ['infuse', { near: [41, 13] }, 6], ['wait', 1.5],
    ['jumpTo', 47.5], ['exit'],
  ],
  '2-1': [
    ['siphon', { near: [4, 7] }, 1], ['jumpTo', 5.8],
    ['infuse', { near: [7, 7] }, 1], ['push', 8.75],
    ['until', (s) => s.find('fragile').length === 1, 4],
    ['hold', { right: true }, 0.18], ['until', (s) => s.player.grounded && s.player.y < 9, 5],
    ['walk', 29], ['siphon', { near: [30, 21] }, 9], ['jumpTo', 32],
    ['walk', 40], ['jumpTo', 42.5], ['jumpTo', 38.5], ['jumpTo', 42], ['jumpTo', 39.5],
    ['infuse', { near: [35, 9] }, 9],
    ['walk', 36.5], ['jumpTo', 31.5], ['lighten', 2], ['jump', 0, 0.6], ['heavy', 2],
    ['jumpTo', 38], ['walk', 44.5], ['until', (s) => s.player.grounded && s.player.y < 10, 5],
    ['walk', 46], ['until', (s) => s.find('fragile').length === 0, 4],
    ['jumpTo', 42.5], ['walk', 35], ['until', (s) => s.player.grounded && s.player.y < 2, 5],
    ['jumpTo', 38],
    ['exit'],
  ],
  '2-2': [
    ['siphon', { near: [7, 21] }, 6], ['jumpTo', 9], ['walk', 12.5],
    ['infuse', { near: [16, 13] }, 6],
    ['until', (s) => s.player.y > 12.4 && s.player.grounded, 6],
    ['jumpTo', 19.5], ['walk', 34.6],
    ['siphon', { near: [35, 13] }, 5],
    ['until', (s) => s.player.y > 20.4 && s.player.grounded, 6],
    ['walk', 37.4], ['lighten', 2], ['jumpTo', 42.5, 0.8], ['heavy', 2],
    ['exit'],
  ],
  '2-3': [
    ['walk', 3.3], ['jumpTo', 4.8], ['jumpTo', 7], ['siphon', { near: [8, 12] }, 4],
    ['push', 11.4], ['wait', 1.5],
    ['lighten', 2], ['jumpTo', 14.5, 0.8], ['heavy', 2],
    ['infuse', { near: [14, 19] }, 4], ['wait', 1.5],
    ['jumpTo', 19], ['walk', 26], ['siphon', { near: [27, 19] }, 6],
    ['jumpTo', 29], ['infuse', { near: [36, 18] }, 5],
    ['lighten', 2], ['walk', 35], ['jumpTo', 36.4, 0.3], ['jumpTo', 39.5, 0.8],
    ['heavy', 2], ['walk', 42], ['jumpTo', 47.3],
    ['until', (s) => s.find('warden').some((w) => w.x < 54 && w.x > 48), 20],
    ['siphon', (s) => s.find('warden').find((w) => w.x > 46), 4], ['wait', 2],
    ['walk', 49], ['until', (s) => s.player.grounded && s.player.y < 5, 4],
    ['exit'],
  ],
  '2-4': [
    ['siphon', { near: [6, 25] }, 8], ['jumpTo', 8.5], ['walk', 11.5],
    ['infuse', { near: [15, 18] }, 6],
    ['until', (s) => s.player.y > 11.4 && s.player.grounded, 6],
    ['jumpTo', 18.5], ['siphon', { near: [20, 17] }, 4], ['walk', 19.3],
    ['push', 31.4], ['wait', 1], ['siphon', { near: [37, 18] }, 4],
    ['infuse', { near: [33, 17], type: 'boulder' }, 10], ['wait', 1],
    ['jumpTo', 36, 0.8], ['jumpTo', 38.5], ['walk', 40.5], ['jumpTo', 41.6],
    ['siphon', { near: [33, 17], type: 'boulder' }, 8], ['lighten', 2],
    ['jumpTo', 45.5], ['jump', 0, 0.8], ['heavy', 10],
    ['jumpTo', 48.8], ['walk', 52.5],
    ['until', (s) => s.player.y < 5 && s.player.grounded, 8],
    ['exit'],
  ],
  '3-1': [
    ['siphon', { near: [4, 8] }, 3], ['until', (s) => s.signal('A'), 4],
    ['walk', 27], ['infuse', { near: [31, 8] }, 2], ['until', (s) => s.signal('B'), 4],
    ['walk', 36.5], ['lighten', 2], ['jump', 0, 0.8], ['heavy', 2],
    ['walk', 50], ['siphon', { near: [52, 8] }, 3], ['infuse', { near: [49, 8] }, 3],
    ['until', (s) => s.signal('D'), 4],
    ['exit'],
  ],
  '3-2': [
    ['siphon', { near: [4, 14] }, 6], ['jumpTo', 6],
    ['until', (s) => s.find('drone').some((d) => d.chasing), 6],
    ['infuse', nearest('drone'), 3], ['wait', 1.2],
    ['siphon', nearest('prop', (e) => e.kind === 'scrap'), 4],
    ['walk', 8.6], ['jumpTo', 10.5, 0.6, 0.15], ['lighten', 2], ['jump', 0, 0.8], ['heavy', 2],
    ['jumpTo', 12.5], ['push', 7.9], ['infuse', { near: [7, 14] }, 4], ['until', (s) => s.signal('A'), 4],
    ['walk', 21],
    ['until', (s) => s.find('drone').some((d) => d.chasing && Math.abs(d.x - s.player.x) < 4), 6],
    ['infuse', nearest('drone'), 3], ['wait', 1.2], ['siphon', nearest('prop', (e) => e.kind === 'scrap'), 4],
    ['walk', 28],
    ['until', (s) => s.find('drone').some((d) => d.chasing && Math.abs(d.x - s.player.x) < 4), 6],
    ['infuse', nearest('drone'), 3], ['wait', 1.2], ['siphon', nearest('prop', (e) => e.kind === 'scrap'), 4],
    ['walk', 35],
    ['until', (s) => s.find('drone').some((d) => d.chasing && Math.abs(d.x - s.player.x) < 4), 6],
    ['infuse', nearest('drone'), 3], ['wait', 1.2], ['siphon', nearest('prop', (e) => e.kind === 'scrap'), 4],
    ['walk', 43.5], ['heavy', 6], ['until', (s) => s.player.grounded && s.player.y < 3, 5],
    ['exit'],
  ],
  '3-3': [
    ['walk', 5.0], ['push', 9.4], ['until', (s) => s.signal('A'), 20],
    ['jumpTo', 9.8, 0.6, 0.15], ['lighten', 2], ['jump', 0, 0.8], ['heavy', 2],
    ['jumpTo', 17], ['walk', 19], ['jumpTo', 23],
    ['walk', 30.5], ['until', (s) => s.find('fragile').length === 0, 20],
    ['until', (s) => s.player.grounded && s.player.y < 3, 5],
    ['lighten', 12],
    ['walk', 38.5], ['lighten', 4], ['jumpTo', 44.5, 0.6],
    ['exit'],
  ],
  '3-4': [
    ['siphon', { near: [48, 21] }, 8], ['jumpTo', 46.5], ['walk', 44],
    ['until', (s) => s.find('drone').some((d) => d.chasing && Math.abs(d.x - s.player.x) < 4), 8],
    ['infuse', nearest('drone'), 3], ['wait', 1.2], ['siphon', nearest('prop', (e) => e.kind === 'scrap'), 4],
    ['walk', 33],
    ['until', (s) => s.find('drone').some((d) => d.chasing && Math.abs(d.x - s.player.x) < 4), 8],
    ['infuse', nearest('drone'), 3], ['wait', 1.2], ['siphon', nearest('prop', (e) => e.kind === 'scrap'), 4],
    ['walk', 44.6], ['jumpTo', 42.5, 0.6, 0.12], ['jumpTo', 39.5, 0.6, 0.1], ['jumpTo', 36.5, 0.6, 0.1],
    ['lighten', 2], ['jump', 0, 0.8], ['heavy', 2], ['siphon', { near: [34, 13] }, 2],
    ['push', 32.95], ['wait', 1],
    ['infuse', { near: [31, 13], type: 'crate' }, 12],
    ['walk', 44.8], ['until', (s) => s.player.grounded && s.player.y < 5, 4], ['walk', 44.8],
    ['until', (s) => s.signal('E'), 12],
    ['walk', 11], ['exit'],
  ],
  '4-1': [
    ['walk', 10.5], ['until', (s) => s.player.grounded && s.player.y > 16, 5],
    ['walk', 11.5], ['lighten', 2], ['jump', 0, 0.8], ['heavy', 2],
    ['walk', 15.5, 0.4], ['until', (s) => s.player.grounded && s.player.y < 14, 5],
    ['walk', 23], ['siphon', { near: [24, 11] }, 6], ['jumpTo', 26],
    ['walk', 27.4], ['hold', { right: true }, 0.12], ['until', (s) => s.player.grounded && s.player.y > 18, 5],
    ['push', 33.2], ['infuse', { near: [33, 3], type: 'crate' }, 5],
    ['until', (s) => s.signal('A'), 4],
    ['jumpTo', 36.2, 0.6, 0.1], ['walk', 37.5, 0.4], ['until', (s) => s.player.grounded && s.player.y < 14, 5],
    ['walk', 44.3], ['jumpTo', 46.6], ['siphon', { near: [45, 11] }, 6], ['heavy', 5],
    ['walk', 49.5], ['until', (s) => s.player.grounded && s.player.y > 20, 6],
    ['lighten', 5], ['walk', 53.5, 0.4], ['until', (s) => s.player.grounded && s.player.y < 20, 5],
    ['exit'],
  ],
  '4-2': [
    ['walk', 7.2], ['push', 12.4], ['hold', { right: true }, 0.3],
    ['swim', 28.5, 23.4, 0.5], ['swim', 42, 15, 0.6],
    ['until', (s) => { const c = s.find('prop')[0]; return c.x > 45.2 && Math.abs(c.body.getLinearVelocity().x) < 0.05; }, 20],
    ['swim', 45, 11.2, 0.4], ['hold', { right: true }, 0.4], ['until', (s) => s.player.grounded, 4],
    ['walk', 50], ['siphon', { near: [51, 18] }, 5], ['infuse', { near: [45, 18], type: 'crate' }, 5],
    ['until', (s) => s.signal('A'), 4], ['jumpTo', 53], ['exit'],
  ],
  '4-3': [
    ['siphon', { near: [1, 29] }, 2], ['heavy', 2],
    ['until', (s) => !s.zones[0].on, 5], ['walk', 14.6], ['until', (s) => s.zones[0].on, 5],
    ['until', (s) => s.collected, 3], ['until', (s) => !s.zones[0].on && s.player.grounded && s.player.gdir > 0, 5],
    ['walk', 19.3], ['until', (s) => s.zones[0].on, 5],
    ['until', (s) => s.player.x > 20.8 && s.player.grounded, 3, { right: true }],
    ['walk', 27.4], ['siphon', { near: [29, 8] }, 3], ['infuse', { near: [33, 8], type: 'crate' }, 3],
    ['lighten', 1], ['infuse', { near: [33, 8], type: 'crate' }, 1],
    ['until', (s) => s.zones[1].on === false, 6], ['jumpTo', 33], ['walk', 39.3],
    ['until', (s) => s.find('door')[0].open > 0.95, 8], ['exit'],
  ],
  '4-4': [
    ['lighten', 2], ['walk', 12.5], ['jumpTo', 17.5, 0.6, 0.15], ['expect', (s) => s.collected, 'bob'],
    ['walk', 6.2], ['siphon', { near: [3, 6] }, 18], ['heavy', 10], ['siphon', { near: [3, 6] }, 10],
    ['walk', 25.5], ['until', (s) => s.player.grounded && s.player.y < 15, 5], ['walk', 14.2],
    ['infuse', { near: [9, 17], type: 'pebble' }, 20], ['lighten', 10], ['infuse', { near: [9, 17], type: 'pebble' }, 8],
    ['until', (s) => !s.find('fragile').some((f) => f.alive), 3],
    ['jumpTo', 10.5], ['until', (s) => s.player.grounded && s.player.y < 4, 5],
    ['siphon', { near: [10, 29], type: 'pebble' }, 11],
    ['walk', 26.3], ['jumpTo', 31.5], ['walk', 33.5], ['infuse', { near: [36, 29], type: 'crate' }, 11],
    ['until', (s) => s.signal('B'), 3], ['until', (s) => s.find('door')[0].open > 0.95, 4], ['exit'],
  ],
  '5-1': [
    ['walk', 2.6], ['siphon', { near: [1, 27] }, 16], ['lighten', 2],
    ['walk', 10.5], ['until', (s) => s.player.y > 23.5, 6],
    ['until', (s) => s.player.grounded && s.player.x > 12.5, 4, { right: true }],
    ['walk', 17.2], ['until', (s) => s.player.x > 32.6 && s.player.grounded, 8, { right: true }],
    ['walk', 42.2], ['push', 46.0], ['until', (s) => s.find('prop')[0].y < 20.6, 3],
    ['infuse', { near: [46, 9], type: 'crate' }, 15],
    ['until', (s) => s.find('door')[0].open > 0.95, 4], ['jumpTo', 49.5], ['exit'],
  ],
  '5-2': [
    ['walk', 2.6], ['siphon', { near: [1, 22] }, 8],
    ['walk', 28.4], ['jumpTo', 32.6, 0.4],
    ['siphon', { near: [32, 21], type: 'crate' }, 6],
    ['until', (s) => s.player.y > 12 && s.find('beam')[0].state === 'left', 6],
    ['lighten', 2], ['jump', 0, 0.6], ['expect', (s) => s.collected, 'bob'], ['heavy', 2],
    ['jumpTo', 37, 0.5], ['infuse', { near: [31, 14], type: 'crate' }, 5],
    ['until', (s) => s.signal('B'), 6], ['until', (s) => s.find('door')[0].open > 0.95, 4], ['exit'],
  ],
  '5-3': [
    // floor throat: stand on the cracked lid heavy enough to break it
    ['walk', 41.5], ['heavy', 8], ['until', (s) => !s.find('fragile').length, 4],
    ['until', (s) => s.player.grounded, 3], ['infuse', { near: [41, 32], type: 'throat' }, 6],
    ['until', (s) => s.player.grounded && s.player.y < 2.5, 3], ['until', (s) => s.player.w <= 3, 4, (s) => ({ lightenPressed: s.frame % 30 === 0 })],
    ['jumpTo', 37.5],
    // left throat: ride the left vent, drift onto the ledge
    ['walk', 10.5], ['until', (s) => s.player.w <= 1, 3, (s) => ({ lightenPressed: s.frame % 30 === 0 })],
    ['until', (s) => s.player.grounded && s.player.y > 20 && s.player.x < 9, 14, (s) => ({ left: s.player.y > 27 || s.player.x > 10.8, right: s.player.y <= 27 && s.player.x < 10.2, lightenPressed: s.player.w > 1 && s.frame % 20 === 0 })],
    ['walk', 5.5], ['infuse', { near: [2, 12], type: 'throat' }, 6],
    ['until', (s) => s.player.w <= 1, 3, (s) => ({ lightenPressed: s.frame % 30 === 0 })], ['walk', 5.5], ['jump', 0, 0.7], ['expect', (s) => s.collected, 'bob'],
    // right throat: fall up the violet column, out onto the right ledge
    ['until', (s) => s.player.x > 37.6 && s.player.grounded, 14, { right: true }], ['until', (s) => s.player.w <= 2, 3, (s) => ({ lightenPressed: s.frame % 30 === 0 })],
    ['jumpTo', 44.0, 0.6, 0], ['until', (s) => s.player.y > 31.5, 6, (s) => ({ right: s.player.x < 44.3, left: s.player.x > 44.7 })],
    ['until', (s) => s.player.grounded && s.player.x > 51 && s.player.y > 20, 6, { right: true }],
    ['infuse', { near: [57, 12], type: 'throat' }, 6],
    ['until', (s) => s.signal('E'), 2],
    // refill from the right heftstone, then ride the central intake to the core
    ['until', (s) => s.player.grounded && s.player.y < 4, 6, (s) => ({ left: s.player.y > 20 && s.player.grounded })], ['walk', 56.5], ['siphon', { near: [58, 30] }, 8],
    ['walk', 30.5], ['until', (s) => s.player.w <= 1, 4, (s) => ({ lightenPressed: s.frame % 30 === 0 })],
    ['expect', (s) => s.player.res >= 14, 'enough heft for the core'],
    ['until', (s) => s.player.y > 21.5, 12, (s) => ({ right: s.player.x < 30.2, left: s.player.x > 30.8, lightenPressed: s.player.w > 1 && s.frame % 20 === 0 })],
    ['infuse', { near: [30, 8], type: 'throat' }, 14],
    ['until', (s) => s.state === 'won', 8],
  ],
};
