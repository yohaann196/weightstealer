// Screenshots of a cutscene: node tests/cutscene-shots.cjs <name> <outDir> shot:t [shot:t ...]
const { chromium } = require('playwright');
const path = require('path');
const [name, outDir, ...marks] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(process.env.URL || 'file://' + path.resolve(__dirname, '../index.html'));
  await page.waitForTimeout(1500);
  await page.evaluate((n) => { window.__csDone = false; window.game.playCutscene(n, () => { window.__csDone = true; window.game.showTitle(); }); }, name);
  for (const m of marks) {
    const [shot, t] = m.split(':').map(Number);
    for (let i = 0; i < 2400; i++) {
      const st = await page.evaluate(() => { const c = window.game.cutscene; return c ? [c.shotIdx, c.st] : window.__csDone ? [99, 0] : [-1, 0]; });
      if (st[0] > shot || (st[0] === shot && st[1] >= t)) break;
      await page.waitForTimeout(50);
    }
    await page.screenshot({ path: path.join(outDir, `${name}-${shot}-${t}.png`) });
  }
  console.log(errors.join('\n') || 'ok');
  await browser.close();
})();
