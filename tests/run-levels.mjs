import { LEVELS } from '../src/data/levels.js';
import { SOLUTIONS } from './solutions.mjs';
import { runBot } from './bot.mjs';
const only = process.argv[2];
let fail = 0, pass = 0;
for (const def of LEVELS) {
  if (only && !def.id.startsWith(only)) continue;
  const sol = SOLUTIONS[def.id];
  if (!sol) { console.log(`${def.id} ${def.name}: NO SOLUTION`); fail++; continue; }
  try {
    const r = runBot(def, sol, { verbose: !!process.env.V });
    console.log(`PASS ${def.id} ${def.name} — ${r.time.toFixed(1)}s${r.collected ? ' (+bob)' : ''}`);
    if (process.env.V) console.log('   ' + r.log.join('\n   '));
    pass++;
  } catch (e) {
    console.log(`FAIL ${def.id} ${def.name}\n   ${e.message}`);
    fail++;
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
