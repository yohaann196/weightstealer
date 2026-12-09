// Drives the final level's victory sequence in the real game page and the finale
// that follows, capturing errors and screenshots: node tests/bossflow.cjs <outdir>
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || '.';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path.resolve(__dirname, '../index.html') + '?noguide');
  await page.waitForTimeout(1500);
  const last = +(process.argv[3] || 19);
  const until = async (fn, ms = 60000) => { const t0 = Date.now(); while (!(await page.evaluate(fn))) { if (Date.now() - t0 > ms) throw new Error('timeout: ' + fn); await page.waitForTimeout(250); } };
  await page.evaluate((i) => window.game.startLevel(i, { skipIntro: true }), last);
  await page.waitForTimeout(1500);
  const choke = (core) => page.evaluate((core) => {
    const s = window.game.sim;
    for (const t of s.entities) if (t.alive && t.type === 'throat' && !!t.core === core) t.setWeight(t.need);
  }, core);
  await choke(false);
  await until(() => window.game.sim.signal('E'));
  await page.evaluate(() => { const g = window.game; const p = g.sim.player; p.body.setPosition({ x: 30.5, y: 22.5 }); p.snapPrev(); g.renderer.snapCamera = true; });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out + '/boss-open.png' });
  await choke(true);
  await until(() => window.game.sim.time > 0 && window.game.sim.entities.some((e) => e.type === 'extractor' && e.phase === 3));
  await page.waitForTimeout(3000);
  await page.screenshot({ path: out + '/boss-down.png' });
  await until(() => window.game.sim.state === 'won', 90000);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: out + '/boss-win.png' });
  const btn = await page.$('#bNext');
  if (btn) { await btn.click(); await page.waitForTimeout(4000); }
  await page.screenshot({ path: out + '/finale.png' });
  console.log('state', await page.evaluate(() => window.game.state));
  // hold a key to skip the epilogue; the credits roll after it
  await page.keyboard.down('Enter');
  await page.waitForTimeout(2500);
  await page.keyboard.up('Enter');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out + '/credits.png' });
  console.log('after skip', await page.evaluate(() => window.game.state));
  console.log(errors.join('\n') || 'no errors');
  await browser.close();
})();
