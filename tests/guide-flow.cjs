// New-player legibility: field-guide cards appear and dismiss, the stalled
// push explains itself, [H] gives a nudge then the solution, doors say what
// they need. node tests/guide-flow.cjs [outdir]
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1500);
  const snap = async (n) => { if (out) await page.screenshot({ path: `${out}/${n}.png` }); };
  const state = () => page.evaluate(() => ({ state: window.game.state, guide: Object.keys(window.game.save.guide), toast: document.getElementById('toast').classList.contains('show') ? document.getElementById('toast').textContent : '' }));
  const waitGuide = async (ms) => { let s; for (let t = 0; t < ms; t += 100) { s = await state(); if (s.state === 'guide') return s; await page.waitForTimeout(100); } return s; };
  const fail = (m) => { console.log('FAIL', m, errors.join('\n')); process.exitCode = 1; };
  await page.evaluate(() => window.game.startLevel(0, { skipIntro: true }));
  let s = await waitGuide(6000);
  if (s.state !== 'guide' || !s.guide.includes('tare')) fail('tare card did not open: ' + JSON.stringify(s));
  await snap('1-card-tare');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  s = await state();
  if (s.state !== 'play') fail('card did not close: ' + JSON.stringify(s));
  // walk to the crate: the push card, then a stalled push
  await page.evaluate(() => { const p = window.game.sim.player; p.body.setPosition({ x: 14.5, y: p.y }); p.snapPrev(); });
  await page.keyboard.down('KeyD');
  s = await waitGuide(6000);
  await page.keyboard.up('KeyD');
  if (!s.guide.includes('push')) fail('push card did not open: ' + JSON.stringify(s));
  await snap('2-card-push');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  await page.keyboard.down('KeyD');
  let stalled = '';
  for (let i = 0; i < 40 && !stalled; i++) { await page.waitForTimeout(100); s = await state(); if (/Too heavy to push/.test(s.toast)) stalled = s.toast; }
  await snap('3-stall');
  await page.keyboard.up('KeyD');
  if (!stalled) fail('no stall explanation');
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(150);
  const h1 = await page.evaluate(() => document.getElementById('hHint').textContent);
  await snap('4-hint-nudge');
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(150);
  const h2 = await page.evaluate(() => document.getElementById('hHint').textContent);
  if (!/Nudge/.test(h1) || !/Solution/.test(h2)) fail('hint cycle: ' + h1 + ' / ' + h2);
  await page.keyboard.press('KeyH');
  // 1-2: plate card, door label and wires
  await page.evaluate(() => window.game.startLevel(1, { skipIntro: true }));
  for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); s = await state(); if (s.state === 'guide') break; }
  if (!s.guide.includes('plate') && !s.guide.includes('well')) fail('1-2 card: ' + JSON.stringify(s));
  await snap('5-card-12');
  for (let k = 0; k < 4; k++) { await page.waitForTimeout(400); s = await state(); if (s.state === 'guide') await page.keyboard.press('Space'); }
  await page.evaluate(() => { const g = window.game, p = g.sim.player; p.body.setPosition({ x: 15, y: 4.8 }); p.snapPrev(); });
  await page.waitForTimeout(1200);
  s = await state(); if (s.state === 'guide') { await page.keyboard.press('Space'); await page.waitForTimeout(600); }
  const labels = await page.evaluate(() => [...document.querySelectorAll('#labels .lbl')].map((e) => e.textContent));
  await snap('6-door-label');
  if (!labels.some((t) => /opens:/.test(t))) fail('no door label: ' + labels.join(' | '));
  // pause menu: story and guide
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.click('#bStory');
  await page.waitForTimeout(200);
  await snap('7-story');
  const story = await page.evaluate(() => document.querySelector('.storypanel').textContent);
  if (!/Ballast Consortium/.test(story)) fail('story panel');
  await page.click('#bBack');
  await page.waitForTimeout(200);
  await page.click('#bGuide');
  await page.waitForTimeout(200);
  const n = await page.evaluate(() => document.querySelectorAll('.guidelist [data-g]').length);
  await snap('8-guide-list');
  if (n < 3) fail('guide list has ' + n);
  console.log(JSON.stringify({ seen: s.guide, stalled, h1, labels: labels.filter((t) => /opens/.test(t)) }));
  console.log(errors.join('\n') || 'no errors');
  await browser.close();
})();
