import { signalColor } from '../render/materials.js';
import { TRANSFER_RANGE } from '../sim/constants.js';

const $ = (sel, root = document) => root.querySelector(sel);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

const FAIL_TEXT = {
  sealed: 'Sealed — the Consortium locked its weight in',
  empty: 'Nothing left to take',
  full: 'Your Tare is full',
  noheft: 'Your Tare is empty',
  max: 'It cannot hold any more',
  selfEmpty: 'The Tare won\'t take your last ounce — you\'d drift away',
  selfMax: 'You cannot carry any more weight',
  notarget: 'Nothing to aim at',
  range: 'Out of reach',
  blocked: 'Something is in the way',
};

const KEY_HTML = (s) => s.replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>');

export class UI {
  constructor(game) {
    this.game = game;
    this.root = $('#app');
    this.labelsEl = $('#labels');
    this.labelMap = new Map();
    this.screens = $('#screens');
    this.hud = $('#hud');
    this.dialogEl = $('#dialog');
    this.cursorEl = $('#cursor');
    this.toastEl = $('#toast');
    this.bannerEl = $('#banner');
    this.fadeEl = $('#fade');
    this.dialogQueue = [];
    this.dialogCur = null;
    this.buildHud();
    this.lastRes = -1;
    this.focusables = [];
  }

  // ---------------------------------------------------------------- HUD
  buildHud() {
    this.hud.innerHTML = `
      <div class="gauge">
        <div class="row">
          <div class="self"><div class="num" id="hSelf">3</div></div>
          <div><div class="cap">Your weight</div><div class="state" id="hState">Steady</div></div>
        </div>
        <div class="res">
          <div class="cap">Tare — stolen heft <span class="resnum" id="hResNum"></span></div>
          <div class="pips" id="hPips"></div>
          <div class="bar hidden" id="hBar"><div></div></div>
        </div>
      </div>
      <div class="topright"><div class="lvname" id="hName"></div><div class="lvsub" id="hSub"></div></div>
      <div class="keys" id="hKeys"></div>`;
    this.hSelf = $('#hSelf'); this.hState = $('#hState'); this.hPips = $('#hPips'); this.hBar = $('#hBar');
    this.hResNum = $('#hResNum'); this.hName = $('#hName'); this.hSub = $('#hSub'); this.hKeys = $('#hKeys');
  }
  setHudLevel(def, chapter) {
    this.hName.innerHTML = def.name + `<span class="bob" id="hBob" title="Plumb bob">◆</span>`;
    this.hSub.textContent = `${def.id} · ${chapter.title}`;
    this.hBob = $('#hBob');
    this.hBob.classList.toggle('hidden', !def.map.some((r) => r.includes('*')));
    this.lastRes = -1; this.lastCap = -1;
    this.hKeys.innerHTML = this.game.settings.showKeys === false ? '' :
      `<b>A</b><b>D</b> move · <b>Space</b> jump · <b>LMB</b> steal · <b>RMB</b> give · <b>Q</b> lighten self · <b>E</b> heavier · <b>R</b> restart · <b>Esc</b> menu`;
  }
  updateHud(sim) {
    const p = sim.player;
    const w = p.w;
    this.hSelf.textContent = w;
    this.hSelf.parentElement.classList.toggle('w0', w === 0);
    let st;
    if (!p.alive) st = '—';
    else if (w === 0) st = 'Weightless — drifting up';
    else if (w <= 2) st = 'Light — jumps high, floats in updrafts';
    else if (w <= 4) st = 'Steady';
    else if (w <= 6) st = 'Heavy — short jumps';
    else st = 'Too heavy to jump';
    if (p.alive && p.gfactor === 0) st = 'No gravity here';
    else if (p.alive && p.gfactor < 0) st += ' · gravity inverted';
    this.hState.textContent = st;
    const cap = sim.capacity;
    if (cap !== this.lastCap) {
      this.lastCap = cap;
      const usePips = cap <= 20;
      this.hPips.classList.toggle('hidden', !usePips);
      this.hBar.classList.toggle('hidden', usePips);
      this.hPips.innerHTML = usePips ? Array.from({ length: cap }, () => '<div class="pip"></div>').join('') : '';
      this.lastRes = -1;
    }
    if (p.res !== this.lastRes) {
      const prev = this.lastRes;
      this.lastRes = p.res;
      this.hResNum.textContent = `${p.res} / ${cap}`;
      if (cap <= 20) {
        [...this.hPips.children].forEach((el, i) => {
          const on = i < p.res;
          if (on !== el.classList.contains('on')) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 150); }
          el.classList.toggle('on', on);
        });
      } else this.hBar.firstElementChild.style.width = `${(p.res / cap) * 100}%`;
      void prev;
    }
    if (this.hBob) this.hBob.classList.toggle('got', sim.collected);
  }
  showHud(on) { this.hud.classList.toggle('hidden', !on); this.labelsEl.classList.toggle('hidden', !on); }

  // ---------------------------------------------------------------- labels
  updateLabels(sim, renderer) {
    const seen = new Set();
    const p = sim.player;
    const mode = this.game.settings.labels || 'near';
    const show = (key, x, y, cls, html, extra) => {
      seen.add(key);
      let el = this.labelMap.get(key);
      if (!el) { el = document.createElement('div'); this.labelsEl.appendChild(el); this.labelMap.set(key, el); el._html = ''; el._cls = ''; }
      const s = renderer.worldToScreen(x, y, 0.9);
      if (s.behind || s.x < -50 || s.y < -50 || s.x > renderer.width + 50 || s.y > renderer.height + 50) { el.style.display = 'none'; return; }
      el.style.display = '';
      el.style.left = s.x.toFixed(1) + 'px';
      el.style.top = s.y.toFixed(1) + 'px';
      const c = 'lbl ' + cls;
      if (el._cls !== c) { el.className = c; el._cls = c; }
      if (el._html !== html) { el.innerHTML = html; el._html = html; }
      if (extra) extra(el);
    };
    const near = (e, r) => mode === 'all' || !p || Math.hypot(e.x - p.x, e.y - p.y) < r;
    if (mode !== 'off') {
      for (const e of sim.entities) {
        if (!e.alive) continue;
        if (e.weighable) {
          const isT = sim.target === e;
          if (!near(e, 18) && !isT) continue;
          const b = e.bounds();
          let cls = e.w === 0 ? 'w0' : '';
          if (e.sealed) cls += ' sealed';
          if (e.type === 'warden' || e.type === 'drone') cls += ' enemy';
          if (isT) cls += ' target' + (sim.targetStatus !== 'ok' ? ' bad' : '');
          const icon = e.sealed ? '🔒' : e.w === 0 ? '◌' : '⬤';
          let txt = `<span style="font-size:8px;opacity:.8">${icon}</span>${e.w}`;
          if (e.type === 'well' || e.type === 'throat') txt += `<span style="opacity:.6;font-weight:500">/${e.maxW}</span>`;
          if (e.type === 'drone') txt += `<span style="opacity:.7;font-weight:500;font-size:10px">&nbsp;lifts ${e.lift}</span>`;
          show(e, e.x, e.y + b.hh + 0.25, cls, txt);
        } else if (e.type === 'plate') {
          if (!near(e, 16)) continue;
          const col = hex(signalColor(e.signal));
          const rd = e.reading;
          const txt = `<span style="color:${col}">${e.exact ? '=' : '≥'}${e.need}</span>${rd > 0 && !e.active ? `<span style="opacity:.6;font-weight:500">&nbsp;(${rd})</span>` : ''}${e.active ? ' ✓' : ''}`;
          show(e, e.x, e.y + (e.ceiling ? -0.45 : 0.45), 'plate' + (e.active ? ' on' : ''), txt, (el) => { el.style.borderColor = col; });
        } else if (e.type === 'fragile') {
          if (!near(e, 14)) continue;
          show(e, e.x, e.y + e.hh + 0.2, 'fragile', `${e.reinforced ? '⛨' : '⚠'} holds ${e.strength}`);
        } else if (e.type === 'zone') {
          if (!near(e, 20)) continue;
          const t = e.mode === 'null' ? 'NO GRAVITY' : e.mode === 'invert' ? 'INVERTED' : 'HEAVY GRAVITY';
          show(e, e.x, e.y1 - 0.2, 'zone', e.on ? t : `${t} · off`);
        } else if (e.type === 'vent') {
          if (!near(e, 12)) continue;
          show(e, e.x, e.y0 + 0.6, 'fragile', `↑ lifts under ${Math.ceil(e.strength)}`);
        } else if (e.type === 'beam') {
          if (!near(e, 16)) continue;
          const sig = e.signals.level || e.signals.left || e.signals.right;
          const [L, R] = e.pans.map((p) => Math.round(p.load || 0));
          const ratio = e.armL === e.armR ? '' : ` <span class="dim">(arms ${+e.armL.toFixed(1)}:${+e.armR.toFixed(1)})</span>`;
          const txt = `${L} ⚖ ${R}${ratio}${e.signals.level ? (e.isLevel ? ' · level ✓' : '') : ''}`;
          show(e, e.pivot.x, e.pivot.y + 0.75, 'plate' + (e.isLevel && e.signals.level ? ' on' : ''), txt, (el) => { if (sig) el.style.borderColor = hex(signalColor(sig)); });
        }
      }
    }
    for (const [k, el] of this.labelMap) if (!seen.has(k)) { el.remove(); this.labelMap.delete(k); }
  }
  clearLabels() { for (const [, el] of this.labelMap) el.remove(); this.labelMap.clear(); }

  // ---------------------------------------------------------------- cursor
  updateCursor(input, sim) {
    const show = input.mouse.inside && this.game.state === 'play' && input.mouse.moved > input.lastKeyAim;
    this.cursorEl.classList.toggle('hidden', !show);
    if (!show) return;
    this.cursorEl.style.left = input.mouse.x + 'px';
    this.cursorEl.style.top = input.mouse.y + 'px';
    const m = sim && sim.beam ? sim.beam.mode : null;
    this.cursorEl.className = m || '';
  }

  // ---------------------------------------------------------------- toast & banner
  toast(text) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => this.toastEl.classList.remove('show'), 1400);
  }
  failToast(reason) { if (FAIL_TEXT[reason]) this.toast(FAIL_TEXT[reason]); }
  banner(t, s) {
    this.bannerEl.innerHTML = `<div class="t">${t}</div><div class="s">${s}</div>`;
    this.bannerEl.classList.add('show');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => this.bannerEl.classList.remove('show'), 2600);
  }
  fade(on) { this.fadeEl.classList.toggle('on', on); }

  // ---------------------------------------------------------------- dialogue
  say(lines) {
    for (const l of lines) this.dialogQueue.push(l);
    if (!this.dialogCur) this.nextLine();
  }
  clearDialog() { this.dialogQueue = []; this.dialogCur = null; this.dialogEl.classList.add('hide'); }
  nextLine() {
    const l = this.dialogQueue.shift();
    if (!l) { this.dialogCur = null; this.dialogEl.classList.add('hide'); return; }
    const [who, text] = l;
    const whoCls = { Wren: 'wren', 'Consortium PA': 'pa', 'Chairman Kell': 'kell', Tip: 'tip' }[who] || '';
    this.dialogEl.innerHTML = `<div class="box"><div class="who ${whoCls}">${who}</div><div class="txt"></div></div>`;
    this.dialogEl.classList.remove('hide');
    const plain = text.replace(/\[([^\]]+)\]/g, '\u0001$1\u0002');
    this.dialogCur = { text, plain, shown: 0, t: 0, done: false, hold: 0 };
  }
  updateDialog(dt, audio) {
    const d = this.dialogCur;
    if (!d) return;
    const txt = this.dialogEl.querySelector('.txt');
    if (!d.done) {
      d.t += dt * 55;
      const n = Math.min(d.plain.length, Math.floor(d.t));
      if (n !== d.shown) {
        d.shown = n;
        const part = d.plain.slice(0, n).replace(/\u0001([^\u0002]*)\u0002?/g, (m, k) => `<kbd>${k}</kbd>`);
        txt.innerHTML = part;
        if (audio && n % 2 === 0) audio.play('type');
      }
      if (n >= d.plain.length) { d.done = true; txt.innerHTML = KEY_HTML(d.text); }
    } else {
      d.hold += dt;
      const need = 2.2 + d.plain.length * 0.035;
      if (d.hold > need) this.nextLine();
    }
  }
  skipLine() {
    const d = this.dialogCur;
    if (!d) return;
    if (!d.done) d.t = 1e9; else this.nextLine();
  }

  // ---------------------------------------------------------------- screens
  screen(html, id, cls = 'dim') {
    this.screens.innerHTML = `<div class="screen ${cls}" id="${id}">${html}</div>`;
    this.screens.classList.remove('hidden');
    const el = this.screens.firstElementChild;
    this.focusables = [...el.querySelectorAll('.btn:not(:disabled), select, input')];
    const first = el.querySelector('.btn.primary:not(:disabled)') || el.querySelector('.btn:not(:disabled)');
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
    el.querySelectorAll('.btn').forEach((b) => b.addEventListener('mouseenter', () => { if (this.game.audio) this.game.audio.play('uiMove'); }));
    return el;
  }
  hideScreens() { this.screens.innerHTML = ''; this.screens.classList.add('hidden'); this.focusables = []; }
  moveFocus(dir) {
    const els = [...this.screens.querySelectorAll('.btn:not(:disabled)')];
    if (!els.length) return;
    const i = els.indexOf(document.activeElement);
    const n = els[(i + dir + els.length) % els.length];
    n.focus();
    if (this.game.audio) this.game.audio.play('uiMove');
  }
  bind(el, map) {
    for (const [sel, fn] of Object.entries(map)) {
      const b = el.querySelector(sel);
      if (b) b.addEventListener('click', () => { if (this.game.audio) this.game.audio.play('uiSelect'); fn(); });
    }
  }
}
