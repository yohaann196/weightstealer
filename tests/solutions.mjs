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
};
