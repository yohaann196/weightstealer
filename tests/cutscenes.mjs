// Runs every cutscene headless and reports where Wren is at each beat.
import { Cutscene } from '../src/cutscene/cutscene.js';
import { CUTSCENES } from '../src/data/cutscenes.js';
import { DT } from '../src/sim/constants.js';
let bad = 0;
for (const [name, script] of Object.entries(CUTSCENES)) {
  let done = false;
  const cs = new Cutscene(script, { headless: true }, () => { done = true; });
  cs.start();
  const snaps = [];
  let lastShot = -1, t = 0;
  while (!done && t < 400) {
    lastShot = cs.shotIdx;
    cs.update(1 / 60); t += 1 / 60;
    if (cs.shotIdx !== lastShot) snaps.push(`  end shot ${lastShot}: wren ${cs.prevP}`);
    if (cs.sim && cs.sim.player) { const p = cs.sim.player; cs.prevP = `(${p.x.toFixed(1)},${p.y.toFixed(1)}) w${p.w} res${p.res} alive=${p.alive} state=${cs.sim.state}`; if (!p.alive) bad++; }
  }
  console.log(`${name}: ${t.toFixed(1)}s, done=${done}`);
  for (const l of cs.log) if (process.argv.includes('-v')) console.log(`   [${l.shot}] t=${l.t} ${l.beat} wren(${l.px},${l.py}) w${l.w}`);
  console.log(snaps.join('\n'));
  if (!done) bad++;
}
if (bad) { console.log('PROBLEMS', bad); process.exit(1); }
