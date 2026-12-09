// Wide screenshot of every level: node tests/level-overview.cjs <outdir>
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || '.';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path.resolve(__dirname, '../index.html') + '?noguide');
  await page.waitForTimeout(1500);
  const n = await page.evaluate(() => window.__levels || 20);
  for (let i = 0; i < n; i++) {
    await page.evaluate((i) => {
      const g = window.game; g.startLevel(i, { skipIntro: true }); g.ui.clearDialog();
      const s = g.sim; const r = g.renderer;
      const d = Math.max(s.width / 1.78 / 0.65, s.height / 0.65) / 2 + 2;
      r.camOverride = { x: s.width / 2, y: s.height / 2 - 0.4, dist: d };
      g.settings.labels = 'all';
    }, i);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/lv-${String(i).padStart(2, '0')}.png` });
  }
  console.log(errors.join('\n') || 'ok');
  await browser.close();
})();
