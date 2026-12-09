// Title -> Begin -> prologue -> hold a key to skip -> level 1-1 is playable.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(process.env.URL || 'file://' + path.resolve(__dirname, '../index.html') + '?noguide');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1500);
  await page.click('#bNew');
  await page.waitForTimeout(3000);
  const s1 = await page.evaluate(() => ({ state: window.game.state, shot: window.game.cutscene && window.game.cutscene.shotIdx }));
  await page.keyboard.down('Space');
  await page.waitForTimeout(2500);
  await page.keyboard.up('Space');
  await page.waitForTimeout(1500);
  const s2 = await page.evaluate(() => ({ state: window.game.state, level: window.game.levelIdx, hud: !document.getElementById('hud').classList.contains('hidden'), cs: !!document.getElementById('cutscene') }));
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyD');
  const x = await page.evaluate(() => window.game.sim.player.x);
  // chapter 2 cutscene via level select path: finishing 1-5 leads into ch2
  await page.evaluate(() => { const g = window.game; g.levelIdx = 4; g.sim.state = 'won'; g.sim.endTimer = 2; });
  await page.waitForTimeout(1500);
  await page.click('#bNext');
  await page.waitForTimeout(2500);
  const s3 = await page.evaluate(() => ({ state: window.game.state, cs: window.game.cutscene && window.game.cutscene.script === undefined ? null : !!window.game.cutscene }));
  await page.screenshot({ path: process.argv[2] || '/tmp/flow.png' });
  console.log(JSON.stringify({ s1, s2, x, s3 }));
  console.log(errors.join('\n') || 'no errors');
  await browser.close();
})();
