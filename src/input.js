// Keyboard, mouse and gamepad input folded into one per-step input record.
const KEYMAP = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  jump: ['Space', 'KeyW', 'ArrowUp'],
  siphon: ['KeyJ', 'KeyZ'],
  infuse: ['KeyK', 'KeyX'],
  lighten: ['KeyQ'],
  heavy: ['KeyE'],
};

export class Input {
  constructor(target) {
    this.keys = new Set();
    this.latched = new Set();
    this.mouse = { x: 0, y: 0, left: false, right: false, moved: -1e9, inside: false };
    this.lastKeyAim = 0;
    this.gp = null;
    this.gpPrev = {};
    this.gpLatched = new Set();
    this.listeners = [];
    this.enabled = true;
    const kd = (e) => {
      if (e.repeat) { if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); return; }
      this.keys.add(e.code);
      this.latched.add(e.code);
      if (KEYMAP.siphon.includes(e.code) || KEYMAP.infuse.includes(e.code)) this.lastKeyAim = performance.now();
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      for (const l of this.listeners) l('key', e.code, e);
    };
    const ku = (e) => { this.keys.delete(e.code); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    target.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = performance.now(); this.mouse.inside = true; });
    target.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    target.addEventListener('mousedown', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = performance.now();
      if (e.button === 0) { this.mouse.left = true; this.latched.add('Mouse0'); }
      if (e.button === 2) { this.mouse.right = true; this.latched.add('Mouse2'); }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  onKey(fn) { this.listeners.push(fn); }
  any(list) { return list.some((k) => this.keys.has(k)); }
  anyLatched(list) { return list.some((k) => this.latched.has(k)); }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { this.gp = null; return; }
    const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const ax = (i) => gp.axes[i] || 0;
    const cur = {
      jump: b(0), siphon: b(7), infuse: b(6),
      lighten: b(4), heavy: b(5), start: b(9), select: b(8),
      left: b(14) || ax(0) < -0.35, right: b(15) || ax(0) > 0.35, up: b(12) || ax(1) < -0.5, down: b(13) || ax(1) > 0.5,
      confirm: b(0), back: b(1),
    };
    for (const k in cur) if (cur[k] && !this.gpPrev[k]) { this.gpLatched.add(k); for (const l of this.listeners) l('pad', k); }
    this.gpPrev = cur;
    this.gp = { cur, rx: ax(2), ry: ax(3) };
  }

  // Build the input for one simulation step.
  sample(renderer) {
    const k = (n) => this.any(KEYMAP[n]);
    const kl = (n) => this.anyLatched(KEYMAP[n]);
    const g = this.gp ? this.gp.cur : {};
    const gl = (n) => this.gpLatched.has(n);
    const inp = {
      left: k('left') || !!g.left, right: k('right') || !!g.right, up: k('up') || !!g.up, down: k('down') || !!g.down,
      jumpHeld: k('jump') || !!g.jump, jumpPressed: kl('jump') || gl('jump'),
      siphonHeld: k('siphon') || this.mouse.left || !!g.siphon, siphonPressed: kl('siphon') || this.latched.has('Mouse0') || gl('siphon'),
      infuseHeld: k('infuse') || this.mouse.right || !!g.infuse, infusePressed: kl('infuse') || this.latched.has('Mouse2') || gl('infuse'),
      lightenHeld: k('lighten') || !!g.lighten, lightenPressed: kl('lighten') || gl('lighten'),
      heavyHeld: k('heavy') || !!g.heavy, heavyPressed: kl('heavy') || gl('heavy'),
      aimMode: 'auto', aimX: 0, aimY: 0, aimDX: 0, aimDY: 0,
    };
    if (!this.enabled) {
      for (const key of Object.keys(inp)) if (typeof inp[key] === 'boolean') inp[key] = false;
    }
    if (this.gp && Math.hypot(this.gp.rx, this.gp.ry) > 0.35) {
      inp.aimMode = 'dir'; inp.aimDX = this.gp.rx; inp.aimDY = -this.gp.ry;
    } else if (this.mouse.inside && this.mouse.moved > this.lastKeyAim && renderer) {
      const w = renderer.screenToWorld(this.mouse.x, this.mouse.y);
      inp.aimMode = 'point'; inp.aimX = w.x; inp.aimY = w.y;
    }
    return inp;
  }
  // Called after a simulation step consumed the latched presses.
  consume() { this.latched.clear(); this.gpLatched.clear(); }
  clearAll() { this.keys.clear(); this.latched.clear(); this.gpLatched.clear(); this.mouse.left = this.mouse.right = false; }
}
