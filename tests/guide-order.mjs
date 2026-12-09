// Plays every level with the solution bot and reports when each field-guide
// card would first open, in the order a new player meets them.
import { LEVELS } from '../src/data/levels.js';
import { SOLUTIONS } from './solutions.mjs';
import { runBot } from './bot.mjs';
import { GUIDE, guideDue } from '../src/data/guide.js';
const seen = {};
for (const def of LEVELS) {
  const H = def.map.length;
  const glass = [];
  def.map.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === 'g') glass.push([c + 0.5, H - r - 0.5]); });
  const got = [];
  let n = 0;
  runBot(def, SOLUTIONS[def.id], {
    onTick(sim) {
      if (++n % 30 || sim.time < 0.8) return;
      let g;
      while ((g = guideDue(sim, def, seen, glass))) { seen[g.id] = 1; got.push(`${g.id}@${sim.time.toFixed(1)}s`); }
    },
  });
  console.log(def.id.padEnd(4), got.join(', '));
}
const never = GUIDE.filter((g) => !seen[g.id]).map((g) => g.id);
console.log('never shown:', never.join(', ') || 'none');
