// Build: bundles the game, then inlines everything into one self-contained HTML file.
import * as esbuild from 'esbuild';
import fs from 'fs';
const prod = !process.argv.includes('--dev');
await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', outfile: 'dist/game.js',
  minify: prod, sourcemap: !prod, target: 'es2020', legalComments: 'none',
});
const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('dist/game.js', 'utf8');
const css = fs.readFileSync('dist/game.css', 'utf8');
const single = html
  .replace('<link rel="stylesheet" href="dist/game.css">', () => `<style>${css}</style>`)
  .replace('<script src="dist/game.js"></script>', () => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`);
fs.writeFileSync('dist/thief-of-weight.html', single);
console.log('built', (js.length / 1024).toFixed(0) + 'KB js;', (single.length / 1024).toFixed(0) + 'KB single-file');
