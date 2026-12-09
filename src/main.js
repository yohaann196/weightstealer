import './ui/style.css';
import { GameRenderer } from './render/renderer.js';
import { Audio } from './audio/audio.js';
import { Input } from './input.js';
import { UI } from './ui/ui.js';
import { LevelSim, EMPTY_INPUT } from './sim/sim.js';
import { DT } from './sim/constants.js';
import { LEVELS, levelIndex } from './data/levels.js';
import { CHAPTERS, CAST } from './data/story.js';
import { GUIDE, GUIDE_BY_ID, guideDue } from './data/guide.js';
import { GOALS } from './data/goals.js';
import { Cutscene } from './cutscene/cutscene.js';
import { CUTSCENES, CHAPTER_CUTSCENE } from './data/cutscenes.js';

const SAVE_KEY = 'thief-of-weight-save-v1';
const DEFAULT_SETTINGS = { music: 0.6, sfx: 0.8, quality: 'high', shake: true, labels: 'near', showKeys: true, tutorial: true };

function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && typeof s === 'object') return Object.assign({ reached: 0, done: {}, settings: {}, deaths: 0, seenIntro: {}, guide: {} }, s);
  } catch (e) { /* ignore corrupt saves */ }
  return { reached: 0, done: {}, settings: {}, deaths: 0, seenIntro: {}, guide: {} };
}

class Game {
  constructor() {
    this.save = loadSave();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, this.save.settings);
    // automated runs skip the field-guide interruptions
    if (/[?&]noguide\b/.test(location.search)) this.settings.tutorial = false;
    this.renderer = new GameRenderer(document.getElementById('view'));
    this.audio = new Audio();
    this.input = new Input(document.getElementById('app'));
    this.ui = new UI(this);
    this.state = 'title';
    this.sim = null;
    this.levelIdx = 0;
    this.acc = 0;
    this.last = performance.now();
    this.levelDeaths = 0;
    this.applySettings();
    this.input.onKey((kind, code, ev) => this.onKey(kind, code, ev));
    const unlockAudio = () => { this.audio.init(); this.audio.setVolumes(this.settings.music, this.settings.sfx); };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(); });
    this.showTitle();
    document.getElementById('loading').classList.add('hidden');
    requestAnimationFrame((t) => this.loop(t));
  }

  persist() {
    this.save.settings = this.settings;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* storage may be unavailable */ }
  }
  applySettings() {
    this.renderer.setQuality(this.settings.quality);
    this.audio.setVolumes(this.settings.music, this.settings.sfx);
  }
  chapterOf(def) { return CHAPTERS[def.chapter - 1]; }

  // ------------------------------------------------------------------ flow
  backgroundLevel() {
    const idx = Math.min(this.save.reached, LEVELS.length - 1);
    const def = LEVELS[idx];
    this.sim = new LevelSim(def);
    this.renderer.loadLevel(this.sim, def);
    this.bgDef = def;
    this.renderer.focus = { x: this.sim.width / 2, y: this.sim.height / 2 };
  }
  showTitle() {
    this.state = 'title';
    this.ui.showHud(false);
    this.ui.clearDialog();
    this.ui.clearLabels();
    this.backgroundLevel();
    this.audio.playSong('title');
    const hasSave = this.save.reached > 0 || Object.keys(this.save.done).length > 0;
    const el = this.ui.screen(`
      <div class="logo"><div class="the">THE</div><div class="main">THIEF<br>OF <span>WEIGHT</span></div>
      <div class="tag">Gravity is coming undone. Someone has to steal it back.</div></div>
      <div class="menu">
        ${hasSave ? '<button class="btn primary" id="bCont">Continue</button>' : ''}
        <button class="btn ${hasSave ? '' : 'primary'}" id="bNew">${hasSave ? 'New Game' : 'Begin'}</button>
        <button class="btn" id="bChap">Chapters</button>
        <button class="btn" id="bSet">Settings</button>
        <button class="btn" id="bCred">Credits</button>
      </div>
      <div class="foot">Mouse + keyboard or gamepad · progress saves automatically</div>`, 'title', '');
    this.ui.bind(el, {
      '#bCont': () => this.startLevel(Math.min(this.save.reached, LEVELS.length - 1)),
      '#bNew': () => {
        if (hasSave && !confirm('Start a new game? Your chapter progress will be kept, but you will begin again from the first level.')) return;
        this.startLevel(0);
      },
      '#bChap': () => this.showChapters(),
      '#bSet': () => this.showSettings(() => this.showTitle()),
      '#bCred': () => this.showCredits(false),
    });
  }
  showChapters() {
    const rows = CHAPTERS.map((c) => {
      const lv = LEVELS.map((l, i) => ({ l, i })).filter(({ l }) => l.chapter === c.n);
      const btns = lv.map(({ l, i }) => {
        const locked = i > this.save.reached;
        const d = this.save.done[l.id];
        const hasBob = l.map.some((r) => r.includes('*'));
        return `<button class="btn lvbtn ${locked ? 'locked' : ''}" data-i="${i}" ${locked ? 'disabled' : ''}>
          <span class="id">${l.id}${hasBob ? `<span class="bobm ${d && d.bob ? 'got' : ''}">◆</span>` : ''}</span>${locked ? '— locked —' : l.name}</button>`;
      }).join('');
      const first = LEVELS.findIndex((l) => l.chapter === c.n);
      const seen = first <= this.save.reached;
      return `<div class="chapter"><div><div class="cn">Chapter ${c.n}</div><div class="ct">${c.title}</div>
        ${seen ? `<button class="btn small watch" data-cs="${CHAPTER_CUTSCENE[c.n]}">▶ Watch opening</button>` : ''}</div><div class="lv">${btns}</div></div>`;
    }).join('') + (this.save.finished ? `<div class="chapter"><div><div class="cn">Epilogue</div><div class="ct">Something Heavy</div>
        <button class="btn small watch" data-cs="ending">▶ Watch ending</button></div><div class="lv"></div></div>` : '');
    const total = LEVELS.filter((l) => l.map.some((r) => r.includes('*'))).length;
    const got = Object.values(this.save.done).filter((d) => d.bob).length;
    const el = this.ui.screen(`<div class="panel"><h2>Chapters</h2>
      <div style="text-align:center;color:var(--ink-dim);font-size:13px;margin:-8px 0 10px">Plumb bobs found: <b style="color:#ffc84a">${got} / ${total}</b></div>
      ${rows}<div style="text-align:center;margin-top:18px"><button class="btn small" id="bBack">Back</button></div></div>`, 'chapters');
    el.querySelectorAll('.lvbtn').forEach((b) => b.addEventListener('click', () => { this.audio.play('uiSelect'); this.startLevel(+b.dataset.i, { skipIntro: true }); }));
    el.querySelectorAll('.watch').forEach((b) => b.addEventListener('click', () => {
      this.audio.play('uiSelect');
      this.playCutscene(b.dataset.cs, () => { this.backgroundLevel(); this.audio.playSong('title'); this.state = 'title'; this.showChapters(); });
    }));
    this.ui.bind(el, { '#bBack': () => this.showTitle() });
    this.backAction = () => this.showTitle();
  }
  showSettings(back) {
    const s = this.settings;
    const el = this.ui.screen(`<div class="panel" style="min-width:520px"><h2>Settings</h2>
      <div class="setting"><span>Music</span><input type="range" id="sMusic" min="0" max="1" step="0.05" value="${s.music}"><span id="vMusic">${Math.round(s.music * 100)}</span></div>
      <div class="setting"><span>Sound effects</span><input type="range" id="sSfx" min="0" max="1" step="0.05" value="${s.sfx}"><span id="vSfx">${Math.round(s.sfx * 100)}</span></div>
      <div class="setting"><span>Graphics</span><select id="sQ"><option value="high">High</option><option value="medium">Medium</option><option value="low">Low (no shadows / bloom)</option></select><span></span></div>
      <div class="setting"><span>Weight labels</span><select id="sL"><option value="near">Nearby objects</option><option value="all">All objects</option><option value="off">Off</option></select><span></span></div>
      <div class="setting"><span>Screen shake</span><select id="sS"><option value="1">On</option><option value="0">Off</option></select><span></span></div>
      <div class="setting"><span>Control hints</span><select id="sK"><option value="1">Shown</option><option value="0">Hidden</option></select><span></span></div>
      <div class="setting"><span>Field guide cards</span><select id="sT"><option value="1">Show new ideas</option><option value="0">Don't interrupt</option></select><span></span></div>
      <h2 style="font-size:20px;margin-top:26px">Controls</h2>
      <div class="controls-table">
        <span class="h">Action</span><span class="h">Keyboard &amp; mouse</span><span class="h">Gamepad</span>
        <span>Move</span><span><b>A</b> <b>D</b> / <b>←</b> <b>→</b></span><span>Left stick / D-pad</span>
        <span>Jump</span><span><b>Space</b> / <b>W</b></span><span><b>A</b></span>
        <span>Steal weight</span><span><b>Left mouse</b> (or <b>J</b>)</span><span><b>RT</b> + aim right stick</span>
        <span>Give weight</span><span><b>Right mouse</b> (or <b>K</b>)</span><span><b>LT</b> + aim right stick</span>
        <span>Lighten yourself</span><span><b>Q</b></span><span><b>LB</b></span>
        <span>Make yourself heavier</span><span><b>E</b></span><span><b>RB</b></span>
        <span>Hint (nudge, then solution)</span><span><b>H</b></span><span>—</span>
        <span>Restart level</span><span><b>R</b></span><span><b>Select</b></span>
        <span>Pause</span><span><b>Esc</b> / <b>P</b></span><span><b>Start</b></span>
      </div>
      <div style="display:flex;gap:10px;justify-content:center">
        <button class="btn small" id="bReset">Reset progress</button>
        <button class="btn small primary" id="bBack">Done</button>
      </div></div>`, 'settings');
    el.querySelector('#sQ').value = s.quality;
    el.querySelector('#sL').value = s.labels;
    el.querySelector('#sS').value = s.shake ? '1' : '0';
    el.querySelector('#sK').value = s.showKeys === false ? '0' : '1';
    el.querySelector('#sT').value = s.tutorial === false ? '0' : '1';
    el.querySelector('#sT').addEventListener('change', (e) => { s.tutorial = e.target.value === '1'; });
    el.querySelector('#sMusic').addEventListener('input', (e) => { s.music = +e.target.value; el.querySelector('#vMusic').textContent = Math.round(s.music * 100); this.applySettings(); });
    el.querySelector('#sSfx').addEventListener('input', (e) => { s.sfx = +e.target.value; el.querySelector('#vSfx').textContent = Math.round(s.sfx * 100); this.applySettings(); this.audio.play('siphon'); });
    el.querySelector('#sQ').addEventListener('change', (e) => { s.quality = e.target.value; this.applySettings(); });
    el.querySelector('#sL').addEventListener('change', (e) => { s.labels = e.target.value; });
    el.querySelector('#sS').addEventListener('change', (e) => { s.shake = e.target.value === '1'; });
    el.querySelector('#sK').addEventListener('change', (e) => { s.showKeys = e.target.value === '1'; });
    const done = () => { this.persist(); back(); };
    this.ui.bind(el, {
      '#bBack': done,
      '#bReset': () => {
        if (!confirm('Erase all progress and collected plumb bobs?')) return;
        this.save = { reached: 0, done: {}, settings: this.settings, deaths: 0, seenIntro: {}, guide: {} };
        this.persist();
        this.showTitle();
      },
    });
    this.backAction = done;
  }
  showCredits(isEnding) {
    this.state = 'credits';
    this.ui.showHud(false);
    this.audio.playSong(isEnding ? 'ending' : 'title');
    const got = Object.values(this.save.done).filter((d) => d.bob).length;
    const total = LEVELS.filter((l) => l.map.some((r) => r.includes('*'))).length;
    const el = this.ui.screen(`<div class="roll">
      <h1>The Thief of Weight</h1>
      <div>a game about taking what is heavy, and giving it back</div>
      <h3>Design, code &amp; art</h3><div>Every model, texture, shader and level built from scratch</div>
      <h3>Music</h3><div>Kevin MacLeod (incompetech.com)<br>"Teller of the Tales", "Night Cave", "Industrial Cinematic", "Ossuary 7 - Resolve", "Floating Cities", "Static Motion", "Clash Defiant", "Lasting Hope", "Dreams Become Real"<br><span style="opacity:.7">Licensed under Creative Commons: By Attribution 4.0<br>creativecommons.org/licenses/by/4.0</span></div>
      <h3>Sound effects</h3><div>Kenney (kenney.nl) and the "75 CC0 breaking / falling / hit sfx" pack, via OpenGameArt.org — public domain (CC0)</div>
      <h3>Starring</h3><div>Wren — a thief<br>Tamsin Voss — an engineer with a conscience<br>Chairman Ordo Kell — a man who wanted the world to be lighter</div>
      <h3>Physics</h3><div>planck.js (Box2D)</div><h3>Rendering</h3><div>three.js</div>
      ${isEnding ? `<h3>Your journey</h3><div>Plumb bobs recovered: ${got} / ${total}<br>Falls, crushes and other misfortunes: ${this.save.deaths}</div>` : ''}
      <h3>Thank you</h3><div>for playing.</div>
      <div style="height:30vh"></div><div style="font-style:italic;color:var(--amber)">"Something heavy. I'm keeping it."</div>
    </div><div style="position:absolute;bottom:24px;right:30px"><button class="btn small" id="bBack">${isEnding ? 'Return to title' : 'Back'}</button></div>`, 'credits', '');
    this.ui.bind(el, { '#bBack': () => this.showTitle() });
    this.backAction = () => this.showTitle();
  }

  playCutscene(name, cb) {
    const script = CUTSCENES[name];
    if (!script) { cb(); return; }
    this.ui.fade(true);
    this.state = 'transition-cs';
    setTimeout(() => {
      this.ui.hideScreens();
      this.ui.showHud(false);
      this.ui.clearDialog();
      this.ui.clearLabels();
      document.getElementById('app').classList.remove('playing');
      this.audio.setMuffled(false);
      this.input.clearAll();
      this.state = 'cutscene';
      this.cutscene = new Cutscene(script, { renderer: this.renderer, audio: this.audio, input: this.input, root: document.getElementById('app') }, () => {
        const cs = this.cutscene;
        this.cutscene = null;
        this.sim = cs.sim;
        this.state = 'transition';
        cb();
      });
      this.cutscene.start();
      this.ui.fade(false);
    }, 450);
  }

  startLevel(i, opts = {}) {
    const def = LEVELS[i];
    const ch = this.chapterOf(def);
    const firstOfChapter = LEVELS.findIndex((l) => l.chapter === def.chapter) === i;
    if (firstOfChapter && !opts.skipIntro && !opts.fromIntro && CHAPTER_CUTSCENE[ch.n]) {
      this.playCutscene(CHAPTER_CUTSCENE[ch.n], () => this.startLevel(i, { fromIntro: true }));
      return;
    }
    this.levelDeaths = 0;
    this.loadLevel(i, true);
  }
  loadLevel(i, banner) {
    const def = LEVELS[i];
    const ch = this.chapterOf(def);
    this.levelIdx = i;
    this.ui.hideScreens();
    this.ui.clearDialog();
    this.ui.clearLabels();
    this.sim = new LevelSim(def);
    this.renderer.focus = null;
    this.renderer.loadLevel(this.sim, def);
    this.ui.setHudLevel(def, ch, GOALS[def.id]);
    // glass tiles, for the field guide
    const H = def.map.length;
    this.glassTiles = [];
    def.map.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === 'g') this.glassTiles.push([c + 0.5, H - r - 0.5]); });
    this.guideT = 0;
    this.ui.showHud(true);
    this.audio.playSong(def.music || ch.music);
    this.audio.setMuffled(false);
    if (banner) this.ui.banner(def.name, `Chapter ${ch.n} · ${ch.title}`);
    this.input.clearAll();
    this.acc = 0;
    this.state = 'play';
    this.levelTime = 0;
    document.getElementById('app').classList.add('playing');
  }
  restartLevel() {
    this.ui.fade(true);
    this.state = 'transition';
    setTimeout(() => { this.loadLevel(this.levelIdx, false); this.ui.fade(false); }, 380);
  }
  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    document.getElementById('app').classList.remove('playing');
    this.audio.setMuffled(true);
    const def = LEVELS[this.levelIdx];
    const el = this.ui.screen(`<div class="panel"><h2>Paused</h2><div class="menu">
      <button class="btn primary" id="bRes">Resume</button>
      <button class="btn" id="bRestart">Restart level</button>
      <button class="btn" id="bHint">Hint</button>
      <div id="hintText" class="hidden" style="max-width:380px;font:16px/1.5 var(--serif);color:var(--ink);padding:6px 4px 10px;"></div>
      <button class="btn" id="bGuide">Field guide</button>
      <button class="btn" id="bStory">Story so far</button>
      <button class="btn" id="bSet">Settings &amp; controls</button>
      <button class="btn" id="bQuit">Quit to title</button></div></div>`, 'pause');
    this.ui.bind(el, {
      '#bRes': () => this.resume(),
      '#bRestart': () => { this.ui.hideScreens(); this.audio.setMuffled(false); this.restartLevel(); },
      '#bHint': () => {
        const h = el.querySelector('#hintText');
        const g = GOALS[def.id];
        const shown = !h.classList.contains('hidden');
        h.innerHTML = g && !shown ? `<b style="color:var(--amber)">Nudge:</b> ${g.nudge.replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>')}<br><span style="font-size:13px;opacity:.7">Press Hint again for the full solution.</span>` : (def.hint || 'Look at what weighs what.');
        h.classList.remove('hidden');
      },
      '#bGuide': () => this.showGuideList(() => { this.state = 'play'; this.pause(); }),
      '#bStory': () => this.showStory(() => { this.state = 'play'; this.pause(); }),
      '#bSet': () => this.showSettings(() => { this.state = 'play'; this.pause(); }),
      '#bQuit': () => { this.audio.setMuffled(false); document.getElementById('app').classList.remove('playing'); this.showTitle(); },
    });
    this.backAction = () => this.resume();
  }
  // ------------------------------------------------------------------ field guide
  showGuide(g) {
    this.save.guide[g.id] = 1;
    this.persist();
    this.state = 'guide';
    document.getElementById('app').classList.remove('playing');
    this.input.clearAll();
    this.audio.play('uiSelect');
    const el = this.ui.guideCard(g);
    const close = () => this.closeGuide();
    this.ui.bind(el, { '#bGot': close });
    this.backAction = close;
    this.guideOpenedAt = performance.now();
  }
  closeGuide() {
    if (this.state !== 'guide') return;
    if (performance.now() - this.guideOpenedAt < 350) return; // don't skip it by accident
    this.ui.hideScreens();
    this.state = 'play';
    this.input.clearAll();
    document.getElementById('app').classList.add('playing');
  }
  showGuideList(back) {
    const seen = GUIDE.filter((g) => this.save.guide[g.id]);
    const el = this.ui.screen(`<div class="panel" style="min-width:520px"><h2>Field guide</h2>
      ${seen.length ? `<div class="guidelist">${seen.map((g) => `<button class="btn small" data-g="${g.id}">${g.title}</button>`).join('')}</div>` : '<p style="text-align:center">Nothing here yet.</p>'}
      <div class="menu"><button class="btn primary" id="bBack">Back</button></div></div>`, 'guidelist');
    el.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
      this.audio.play('uiSelect');
      const card = this.ui.guideCard(GUIDE_BY_ID[b.dataset.g], { browse: true });
      const ret = () => this.showGuideList(back);
      this.ui.bind(card, { '#bGot': ret });
      this.backAction = ret;
    }));
    this.ui.bind(el, { '#bBack': back });
    this.backAction = back;
  }
  showStory(back) {
    const def = LEVELS[this.levelIdx];
    const ch = this.chapterOf(def);
    const g = GOALS[def.id];
    const el = this.ui.screen(`<div class="panel storypanel"><h2>Story so far</h2>
      <div style="font:700 11px var(--sans);letter-spacing:3px;text-transform:uppercase;color:var(--amber)">Chapter ${ch.n} · ${ch.title}</div>
      <p>${ch.recap}</p>
      <div class="goal"><b>Now:</b> ${ch.goal}${g ? `<br><b>This level:</b> ${g.goal}` : ''}</div>
      <div class="cast">${CAST.filter((c) => c.from <= ch.n).map((c) => `<div><b>${c.name}</b> — ${c.about}</div>`).join('')}</div>
      <div class="menu" style="margin-top:16px"><button class="btn primary" id="bBack">Back</button></div></div>`, 'story');
    this.ui.bind(el, { '#bBack': back });
    this.backAction = back;
  }
  resume() {
    this.ui.hideScreens();
    this.audio.setMuffled(false);
    this.state = 'play';
    this.input.clearAll();
    document.getElementById('app').classList.add('playing');
  }

  levelWon() {
    const def = LEVELS[this.levelIdx];
    const prev = this.save.done[def.id] || {};
    const t = this.sim.time;
    this.save.done[def.id] = { time: prev.time ? Math.min(prev.time, t) : t, bob: prev.bob || this.sim.collected };
    this.save.reached = Math.max(this.save.reached, Math.min(this.levelIdx + 1, LEVELS.length - 1));
    if (this.levelIdx + 1 >= LEVELS.length) this.save.finished = true;
    this.persist();
    document.getElementById('app').classList.remove('playing');
    const next = this.levelIdx + 1;
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const hasBob = def.map.some((r) => r.includes('*'));
    this.state = 'complete';
    const el = this.ui.screen(`<div class="panel"><div style="font-size:11px;letter-spacing:4px;color:var(--amber);text-transform:uppercase">${def.id} complete</div>
      <h2 style="margin-top:6px">${def.name}</h2>
      <div class="stats">
        <div class="stat"><div class="k">Time</div><div class="v">${fmt(t)}</div></div>
        <div class="stat"><div class="k">Retries</div><div class="v">${this.levelDeaths}</div></div>
        <div class="stat"><div class="k">Plumb bob</div><div class="v" style="color:${this.sim.collected ? '#ffc84a' : '#665'}">${hasBob ? (this.sim.collected ? '◆ found' : '◇ missed') : '—'}</div></div>
      </div>
      <div class="menu"><button class="btn primary" id="bNext">${next >= LEVELS.length ? 'Finish' : 'Continue'}</button>
      <button class="btn" id="bAgain">Replay level</button><button class="btn" id="bTitle">Title screen</button></div></div>`, 'complete');
    const goNext = () => {
      if (next >= LEVELS.length) return this.finale();
      this.startLevel(next);
    };
    this.ui.bind(el, {
      '#bNext': goNext,
      '#bAgain': () => this.startLevel(this.levelIdx, { skipIntro: true }),
      '#bTitle': () => this.showTitle(),
    });
    this.backAction = goNext;
  }
  finale() {
    this.playCutscene('ending', () => this.showCredits(true));
  }

  // ------------------------------------------------------------------ input
  onKey(kind, code) {
    if (kind === 'key') {
      if (this.state === 'play') {
        if (code === 'Escape' || code === 'KeyP') this.pause();
        else if (code === 'KeyR') this.restartLevel();
        else if (code === 'Enter') this.ui.skipLine();
        else if (code === 'KeyH') this.ui.cycleHint(LEVELS[this.levelIdx], GOALS[LEVELS[this.levelIdx].id]);
      } else if (this.state === 'guide') {
        if (code === 'Space' || code === 'Enter' || code === 'Escape') this.closeGuide();
      } else if (this.state === 'paused' || this.state === 'complete' || this.state === 'title' || this.state === 'credits') {
        if (code === 'Escape' && this.backAction && this.state !== 'title') this.backAction();
        if (code === 'ArrowDown') this.ui.moveFocus(1);
        if (code === 'ArrowUp') this.ui.moveFocus(-1);
      }
    } else if (kind === 'pad') {
      if (this.state === 'play') {
        if (code === 'start') this.pause();
        else if (code === 'select') this.restartLevel();
      } else if (this.state === 'guide') {
        if (code === 'confirm' || code === 'back' || code === 'start') this.closeGuide();
      } else if (this.state === 'cutscene' || this.state === 'transition-cs') {
        // held buttons skip; handled by the cutscene
      } else {
        if (code === 'down') this.ui.moveFocus(1);
        if (code === 'up') this.ui.moveFocus(-1);
        if (code === 'confirm' && document.activeElement && document.activeElement.click) document.activeElement.click();
        if ((code === 'back' || code === 'start') && this.backAction) this.backAction();
      }
    }
  }

  // ------------------------------------------------------------------ loop
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    this.input.pollGamepad();
    if (this.state === 'cutscene' && this.cutscene) { this.cutscene.update(dt); return; }
    if (this.state === 'transition-cs') return;
    const sim = this.sim;
    if (!sim) return;
    let events = [];
    if (this.state === 'play' || this.state === 'title' || this.state === 'transition' || this.state === 'complete') {
      this.acc += dt;
      let n = 0;
      while (this.acc >= DT && n < 10) {
        const inp = this.state === 'play' ? this.input.sample(this.renderer) : EMPTY_INPUT;
        sim.step(inp);
        if (this.state === 'play') this.input.consume();
        for (const e of sim.drainEvents()) events.push(e);
        this.acc -= DT;
        n++;
      }
      if (n >= 10) this.acc = 0;
    }
    if (this.state === 'title') {
      const t = now / 1000;
      this.renderer.focus = { x: sim.width / 2 + Math.sin(t * 0.06) * sim.width * 0.3, y: sim.height * 0.45 };
    }
    if (!this.settings.shake) this.renderer.shake = 0;
    // reactions
    for (const e of events) {
      if (e.type === 'message' && this.state === 'play') this.ui.say(e.msg.lines);
      if (e.type === 'fail' && this.state === 'play') this.ui.failToast(e.reason);
      if (e.type === 'tooHeavy' && this.state === 'play') this.ui.toast('Too heavy to jump at weight 7 or more — press [Q] to lighten yourself', 2600);
      if (e.type === 'stall' && this.state === 'play' && e.heavy) this.ui.toast(`Too heavy to push: it weighs ${e.w}, and at weight ${e.you} you can shove about ${e.you + 1}.<br>Steal some of its weight, or make yourself heavier.`, 3400);
      if (e.type === 'pickup') this.ui.toast('◆ Plumb bob recovered');
      if (e.type === 'drain' && this.state === 'play') this.ui.toast('A leech drone is draining your heft!');
    }
    if (this.state === 'title') events = events.filter((e) => !['message', 'fail'].includes(e.type));
    const frozen = this.state === 'paused' || this.state === 'guide';
    const alpha = frozen || this.state === 'credits' ? 1 : this.acc / DT;
    const rdt = frozen ? 0 : dt;
    this.renderer.frame(sim, alpha, rdt, events);
    if (!this.settings.shake) this.renderer.shake = 0;
    if (this.state !== 'title' && this.state !== 'credits') this.audio.handleEvents(events);
    // footsteps land when the rig plants a foot
    const pl = sim.player;
    const steps = this.renderer.ctx.steps || 0;
    if (steps !== this.lastSteps) {
      if ((this.state === 'play' || this.state === 'cutscene') && pl && pl.alive && pl.grounded && !pl.swimming) this.audio.footstep(pl.w);
      this.lastSteps = steps;
    }
    // a new idea in view? explain it once
    if (this.state === 'play' && this.settings.tutorial !== false) {
      this.guideT = (this.guideT || 0) + dt;
      if (this.guideT > 0.25 && sim.time > 0.8) {
        this.guideT = 0;
        const g = guideDue(sim, LEVELS[this.levelIdx], this.save.guide, this.glassTiles);
        if (g) this.showGuide(g);
      }
    }
    if (this.state === 'play' || this.state === 'paused' || this.state === 'transition' || this.state === 'guide') {
      this.ui.updateHud(sim);
      this.ui.updateLabels(sim, this.renderer);
      this.ui.updateDialog(this.state === 'play' ? dt : 0, this.audio);
    }
    this.ui.updateCursor(this.input, sim);
    if (this.state === 'play') {
      if (sim.state === 'dead' && sim.endTimer > 1.1) {
        this.levelDeaths++;
        this.save.deaths = (this.save.deaths || 0) + 1;
        this.persist();
        this.restartLevel();
      } else if (sim.state === 'won' && sim.endTimer > 0.9) {
        this.levelWon();
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.game = new Game();
  } catch (err) {
    const l = document.getElementById('loading');
    l.textContent = 'Could not start: ' + err.message + ' — this game needs a browser with WebGL.';
    console.error(err);
  }
});
