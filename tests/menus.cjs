// Screenshots of the menus: node tests/menus.cjs <outdir>
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || '.';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../index.html') + '?noguide');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: out + '/m-title.png' });
  await page.evaluate(() => { const g = window.game; g.save.reached = 19; g.showChapters(); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: out + '/m-chapters.png' });
  console.log(errors.join('\n') || 'no errors');
  await browser.close();
})();
