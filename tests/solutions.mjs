// Bot solutions: one per level. Each proves the level can be finished with
// exactly the controls and rules the player has.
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
};
