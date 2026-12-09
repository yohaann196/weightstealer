// Checks that sound effects decode and music streams after a click:
// node tests/audio-check.cjs <url>
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/index.html';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForTimeout(1500);
  await page.mouse.click(400, 300);
  await page.waitForTimeout(4000);
  const r = await page.evaluate(() => {
    const a = window.game.audio;
    return {
      sfx: Object.keys(a.buffers).length, song: a.songName,
      tracks: a.tracks.map((t) => ({ name: t.name, src: t.el.src.slice(0, 40), paused: t.el.paused, time: +t.el.currentTime.toFixed(2), vol: +t.el.volume.toFixed(2), err: t.el.error && t.el.error.code })),
    };
  });
  console.log(JSON.stringify(r));
  console.log(errors.join('\n') || 'no errors');
  await browser.close();
})();
