// Screenshot the transfer beam: node tests/beam-check.cjs <outdir>
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || '.';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path.resolve(__dirname, '../index.html') + '?noguide');
  await page.waitForTimeout(1500);
  for (const lv of [1, 6]) {
    const info = await page.evaluate((i) => {
      const g = window.game; g.startLevel(i, { skipIntro: true }); g.ui.clearDialog();
      const s = g.sim, p = s.player;
      const props = s.entities.filter((e) => e.alive && e.type === 'prop' && e.w > 0 && e.kind !== 'sealed');
      props.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x));
      const t = props[0];
      p.body.setPosition({ x: t.x - 3, y: t.y + 0.3 }); p.body.setLinearVelocity({ x: 0, y: 0 }); p.snapPrev(); p.facing = 1;
      g.renderer.camOverride = { x: t.x - 1.5, y: t.y + 0.8, dist: 7 };
      return { kind: t.kind, w: t.w };
    }, lv);
    await page.waitForTimeout(700);
    await page.keyboard.down('KeyJ');
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/beam-${lv}-a.png` });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/beam-${lv}-b.png` });
    await page.keyboard.up('KeyJ');
    await page.keyboard.down('KeyK');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/beam-${lv}-c.png` });
    await page.keyboard.up('KeyK');
    console.log(lv, JSON.stringify(info));
  }
  console.log(errors.join('\n') || 'ok');
  await browser.close();
})();
