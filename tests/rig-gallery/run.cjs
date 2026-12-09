// node tests/rig-gallery/run.cjs <out.png> <cells.json>
const esbuild = require('esbuild');
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const [out, cellsFile] = process.argv.slice(2);
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rig-'));
  await esbuild.build({ entryPoints: [path.join(__dirname, 'gallery.js')], bundle: true, outfile: path.join(dir, 'g.js'), format: 'iife' });
  fs.writeFileSync(path.join(dir, 'index.html'), '<body style="margin:0"><script src="g.js"></script></body>');
  const cells = fs.readFileSync(cellsFile, 'utf8');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto('file://' + path.join(dir, 'index.html') + '?cols=' + (process.env.COLS || 6) + '&dist=' + (process.env.DIST || 3.2) + '&cells=' + encodeURIComponent(JSON.stringify(JSON.parse(cells))));
  await page.evaluate(() => window.settle(1.5));
  if (process.env.EVAL) console.log(await page.evaluate(process.env.EVAL));
  await page.screenshot({ path: out });
  await browser.close();
})();
