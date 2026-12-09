// Robustness check: replay every solution with small random errors in where the
// bot walks and jumps and how long it holds jump, the way a person would play.
// A level that only works at exact spots shows up with a low pass rate.
//   node tests/jitter.mjs [levelPrefix] [runs] [amount]
import { LEVELS } from '../src/data/levels.js';
import { SOLUTIONS } from './solutions.mjs';
import { runBot } from './bot.mjs';
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null;
const RUNS = +(process.argv[3] || 10);
const AMT = +(process.argv[4] || 0.25);
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const j = (v, a) => v + (rnd() * 2 - 1) * a;
function perturb(script) {
  return script.map((c) => {
    const [op, a, b, d] = c;
    if (op === 'walk') return [op, j(a, AMT), b];
    if (op === 'jumpTo') return [op, j(a, AMT), b != null ? j(b, 0.08) : j(0.6, 0.08), d != null ? Math.max(0, j(d, 0.04)) : d];
    if (op === 'jump') return [op, a, b != null ? j(b, 0.08) : b, d];
    if (op === 'wait') return [op, a * (0.85 + rnd() * 0.4)];
    return c;
  });
}
const report = [];
for (const def of LEVELS) {
  if (only && !def.id.startsWith(only)) continue;
  let ok = 0; const fails = {};
  for (let r = 0; r < RUNS; r++) {
    try { runBot(def, perturb(SOLUTIONS[def.id])); ok++; }
    catch (e) { const k = process.env.FULL ? e.message.slice(0, 300) : e.message.replace(/-?\d+\.\d+/g, "#").slice(0, 110); fails[k] = (fails[k] || 0) + 1; }
  }
  report.push(`${def.id} ${ok}/${RUNS}` + Object.entries(fails).map(([k, n]) => `\n     ${n}x ${k}`).join(''));
  console.log(report[report.length - 1]);
}
