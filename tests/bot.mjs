// Headless bot: drives the real simulation with high-level commands, proving
// levels are completable with the same physics and rules the player uses.
import { LevelSim, EMPTY_INPUT } from '../src/sim/sim.js';
import { DT } from '../src/sim/constants.js';

export function resolve(sim, sel) {
  if (typeof sel === 'function') return sel(sim);
  const H = sim.height;
  const [c, r] = sel.near;
  const x = c + 0.5, y = H - r - 0.5;
  let best = null, bd = Infinity;
  for (const e of sim.entities) {
    if (!e.alive) continue;
    if (sel.type && e.type !== sel.type && e.kind !== sel.type) continue;
    if (!sel.type && !e.weighable) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function runBot(def, script, opts = {}) {
  const sim = new LevelSim(def, opts.simOpts || {});
  const log = [];
  let steps = 0;
  const maxSteps = (opts.maxTime || 240) / DT;
  const p = () => sim.player;
  const tick = (inp) => {
    sim.step(inp);
    steps++;
    if (opts.onTick) opts.onTick(sim);
    for (const e of sim.drainEvents()) {
      if (e.type === 'death') log.push(`DEATH (${e.cause}) at ${e.x.toFixed(1)},${e.y.toFixed(1)} t=${sim.time.toFixed(2)}`);
      if (e.type === 'fail' && opts.verbose) log.push(`fail ${e.reason}`);
      if (opts.verbose && ['break', 'doorOpen', 'doorClose', 'plateOn', 'plateOff', 'pickup', 'enemyDown', 'win'].includes(e.type)) log.push(`${e.type} t=${sim.time.toFixed(2)}`);
    }
    if (sim.state === 'dead') throw new Error('player died: ' + log.join('; '));
    if (steps > maxSteps) throw new Error('timeout');
  };
  const mk = (patch) => Object.assign({}, EMPTY_INPUT, patch);
  let prevJump = false;
  const run = (cmd) => {
    const [op, a, b, c] = cmd;
    switch (op) {
      case 'wait': { const n = Math.round(a / DT); for (let i = 0; i < n; i++) tick(EMPTY_INPUT); break; }
      case 'walk': {
        const tol = b || 0.12; let t = 0;
        while (Math.abs(p().x - a) > tol) {
          const d = a - p().x;
          const slow = Math.abs(d) < 0.6;
          tick(mk({ right: d > 0 && (!slow || t % 2 === 0), left: d < 0 && (!slow || t % 2 === 0) }));
          if (++t > 20 / DT) throw new Error(`walk to ${a} stuck at ${p().x.toFixed(2)},${p().y.toFixed(2)}`);
        }
        for (let i = 0; i < 20; i++) tick(EMPTY_INPUT);
        break;
      }
      case 'push': { // walk holding toward a until player.x reaches a (no tolerance stop)
        let t = 0; const dir = Math.sign(a - p().x);
        while ((a - p().x) * dir > 0) { tick(mk({ right: dir > 0, left: dir < 0 })); if (++t > 20 / DT) throw new Error(`push to ${a} stuck at ${p().x.toFixed(2)}`); }
        for (let i = 0; i < 20; i++) tick(EMPTY_INPUT);
        break;
      }
      case 'jump': { // ['jump', dir, holdSeconds, moveSeconds]
        const dir = a || 0; const hold = b != null ? b : 0.5; const move = c != null ? c : 10;
        let t = 0; let left = false;
        tick(mk({ jumpPressed: true, jumpHeld: true, right: dir > 0, left: dir < 0 }));
        while (true) {
          const tt = t * DT;
          tick(mk({ jumpHeld: tt < hold, right: dir > 0 && tt < move, left: dir < 0 && tt < move }));
          t++;
          if (!p().grounded) left = true;
          if (left && p().grounded && t > 10) break;
          if (t > 8 / DT) throw new Error('jump never landed');
        }
        for (let i = 0; i < 10; i++) tick(EMPTY_INPUT);
        break;
      }
      case 'jumpTo': { // ['jumpTo', x, holdSeconds, delayBeforeMoving]
        const hold = b != null ? b : 0.6; const delay = c || 0; let t = 0; let left = false;
        tick(mk({ jumpPressed: true, jumpHeld: true, right: !delay && a > p().x, left: !delay && a < p().x }));
        while (true) {
          const d = a - p().x; const mv = t * DT >= delay;
          tick(mk({ jumpHeld: t * DT < hold, right: mv && d > 0.1, left: mv && d < -0.1 }));
          t++;
          if (!p().grounded) left = true;
          if (left && p().grounded && t > 10) break;
          if (t > 8 / DT) throw new Error('jumpTo never landed');
        }
        run(['walk', a]);
        break;
      }
      case 'siphon': case 'infuse': {
        const target = resolve(sim, a);
        if (!target) throw new Error(`${op}: no target for ${JSON.stringify(a)}`);
        const n = b; let done = 0; let t = 0; let first = true;
        while (done < n) {
          const inp = mk({ aimMode: 'point', aimX: target.x, aimY: target.y, [op + 'Held']: true, [op + 'Pressed']: first });
          first = false;
          sim.step(inp); steps++;
          for (const e of sim.drainEvents()) {
            if (e.type === 'transfer' && e.mode === op) done++;
            if (e.type === 'fail') throw new Error(`${op} failed: ${e.reason} (target ${target.name} w=${target.w}, res=${p().res})`);
            if (e.type === 'death') throw new Error('died during transfer');
          }
          if (++t > 10 / DT) throw new Error(`${op} timed out (status ${sim.targetStatus})`);
        }
        tick(EMPTY_INPUT);
        break;
      }
      case 'lighten': case 'heavy': {
        for (let i = 0; i < a; i++) {
          tick(mk({ [op + 'Pressed']: true, [op + 'Held']: true }));
          for (let k = 0; k < 3; k++) tick(EMPTY_INPUT);
        }
        break;
      }
      case 'swim': { // ['swim', x, y, tol] steer through weightless space
        const tol = c || 0.4; let t = 0;
        while (Math.hypot(p().x - a, p().y - b) > tol) {
          const dx = a - p().x, dy = b - p().y;
          tick(mk({ right: dx > 0.15, left: dx < -0.15, up: dy > 0.15, down: dy < -0.15 }));
          if (++t > 25 / DT) throw new Error(`swim to ${a},${b} stuck at ${p().x.toFixed(2)},${p().y.toFixed(2)}`);
        }
        break;
      }
      case 'hold': { const n = Math.round(b / DT); for (let i = 0; i < n; i++) tick(mk(a)); break; }
      case 'until': {
        let t = 0; const lim = (b || 10) / DT; const patch = c || {};
        while (!a(sim)) { tick(mk(typeof patch === 'function' ? patch(sim) : patch)); if (++t > lim) throw new Error('until timed out: ' + a.toString()); }
        break;
      }
      case 'expect': if (!a(sim)) throw new Error('expectation failed: ' + (b || a.toString())); break;
      case 'exit': {
        let t = 0;
        while (sim.state !== 'won') {
          const ex = sim.find('exit')[0];
          const d = ex.x - p().x;
          tick(mk({ right: d > 0.2, left: d < -0.2 }));
          if (++t > 15 / DT) throw new Error(`could not reach exit; at ${p().x.toFixed(2)},${p().y.toFixed(2)}`);
        }
        break;
      }
      case 'log': log.push(typeof a === 'function' ? a(sim) : a); break;
      default: throw new Error('unknown op ' + op);
    }
  };
  let i = 0;
  try {
    for (; i < script.length; i++) run(script[i]);
    if (sim.state !== "won" && !opts.partial) throw new Error("script ended without winning");
  } catch (err) {
    const pl = sim.player;
    err.message = `[${def.id}] step ${i} ${JSON.stringify(script[i] && script[i].map((v) => typeof v === 'function' ? 'fn' : v))}: ${err.message} | player ${pl.x.toFixed(2)},${pl.y.toFixed(2)} w=${pl.w} res=${pl.res} | ${log.slice(-6).join('; ')}`;
    throw err;
  }
  return { sim, time: sim.time, log, collected: sim.collected };
}
