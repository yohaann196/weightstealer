// Screenshot helper: node tests/shot.cjs <out.png> <levelIndex> [x y] [waitMs]
const { chromium } = require('playwright');
const path = require('path');
const [out, level, x, y, wait] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../index.html') + '?noguide');
  await page.waitForTimeout(1500);
  await page.evaluate((i) => window.game.startLevel(+i, { skipIntro: true }), level);
  await page.waitForTimeout(800);
  if (x != null) {
    await page.evaluate(([x, y]) => {
      const g = window.game; const p = g.sim.player;
      p.body.setPosition({ x: +x, y: +y }); p.body.setLinearVelocity({ x: 0, y: 0 });
      p.snapPrev(); g.renderer.snapCamera = true;
      if (g.ui && g.ui.dialogue) try { g.ui.dialogue.hide && g.ui.dialogue.hide(); } catch (e) {}
    }, [x, y]);
  }
  await page.waitForTimeout(+(wait || 2500));
  await page.screenshot({ path: out });
  console.log(errors.join('\n') || 'ok');
  await browser.close();
})();
