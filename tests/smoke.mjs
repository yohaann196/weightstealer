import { runBot } from './bot.mjs';
const def = {
  id: 't', capacity: 6,
  map: [
    '########################',
    '#......................#',
    '#......................#',
    '#.................######',
    '#.................A....#',
    '#.P.....C.........A..X.#',
    '###############1########',
  ],
  props: { C: [{ w: 8 }], '1': { need: 6 } },
};
const r = runBot(def, [
  ['walk', 6.5],
  ['siphon', { near: [8, 4] }, 5],
  ['log', (s) => 'crate w ' + s.find('prop')[0].w + ' res ' + s.player.res],
  ['push', 14.6],
  ['log', (s) => 'crate at ' + s.find('prop')[0].x.toFixed(2) + ' plate ' + s.find('plate')[0].load.toFixed(2)],
  ['infuse', { near: [8, 4] }, 3],
  ['wait', 1],
  ['log', (s) => 'plate ' + s.find('plate')[0].load.toFixed(2) + ' door ' + s.find('door')[0].open.toFixed(2)],
  ['jump', 1, 0.5],
  ['exit'],
], { verbose: true });
console.log(r.log.join('\n'), '\nwon in', r.time.toFixed(2));
