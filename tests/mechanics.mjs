import { LevelSim, EMPTY_INPUT } from '../src/sim/sim.js';
import { runBot } from './bot.mjs';
const mk = (p) => Object.assign({}, EMPTY_INPUT, p);
const flat = {
  id: 'flat', capacity: 40,
  map: [
    '##############################',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#.P..........................#',
    '##############################',
  ],
};
// jump heights per weight
for (let w = 0; w <= 8; w++) {
  const sim = new LevelSim(flat, { selfWeight: w, capacity: 40 });
  for (let i = 0; i < 60; i++) sim.step(EMPTY_INPUT);
  const y0 = sim.player.y; let maxY = y0;
  sim.step(mk({ jumpPressed: true, jumpHeld: true }));
  let airT = 0;
  for (let i = 0; i < 400; i++) { sim.step(mk({ jumpHeld: true })); maxY = Math.max(maxY, sim.player.y); if (!sim.player.grounded) airT += 1 / 120; }
  console.log(`w=${w} jump height ${(maxY - y0).toFixed(2)} air ${airT.toFixed(2)}s  run speed`, (() => { const s2 = new LevelSim(flat, { selfWeight: w }); for (let i = 0; i < 120; i++) s2.step(mk({ right: true })); return s2.player.body.getLinearVelocity().x.toFixed(2); })());
}
// vent + fragile + push limits
const lab = {
  id: 'lab', capacity: 20,
  map: [
    '##############################',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#........C.....c.............#',
    '#.P......xxx...xx......C.....#',
    '#########...####VV###########',
    '#########...#################',
    '##############################',
  ],
  props: { x: [{ strength: 4 }, { strength: 2 }], C: [{ w: 3 }, { w: 5 }] },
};
{
  const sim = new LevelSim(lab);
  for (let i = 0; i < 240; i++) sim.step(EMPTY_INPUT);
  const fr = sim.find('fragile');
  console.log('fragile loads', fr.map((f) => f.load.toFixed(2) + '/' + f.strength).join(' '), 'alive', fr.map((f) => f.alive));
}
// push test: player w3 vs crate w5 at x=23.5
for (const cw of [3, 4, 5, 6]) {
  const sim = new LevelSim(lab, {});
  const crate = sim.find('prop').find((e) => e.x > 20);
  crate.setWeight(cw);
  sim.player.body.setPosition({ x: 21.5, y: sim.player.y });
  for (let i = 0; i < 240; i++) sim.step(mk({ right: true }));
  console.log(`push crate w${cw}: moved ${(crate.x - 23.5).toFixed(2)}`);
}
// vent: object w1 lifted, w3 not
{
  const sim = new LevelSim(lab);
  const sc = sim.find('prop').find((e) => e.kind === 'smallcrate');
  for (let i = 0; i < 120; i++) sim.step(EMPTY_INPUT);
  console.log('small crate (w1) on fragile? y', sc.y.toFixed(2), 'alive fragile2', sim.find('fragile').length);
}
