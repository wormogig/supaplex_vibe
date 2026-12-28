// Builds the game into one file, dist/supaplex.html, with the code and the original data inside.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const game = root + '../supaplex/';
const files = ['LEVELS.DAT', 'MOVING.DAT', 'FIXED.DAT', 'PANEL.DAT', 'CHARS8.DAT', 'PALETTES.DAT', 'BLASTER.SND', 'ADLIB.SND',
  ...Array.from({ length: 10 }, (_, i) => `DEMO${i}.BIN`)];
const assets = Object.fromEntries(files.map(f => [f, readFileSync(game + f).toString('base64')]));
const js = await build({ entryPoints: [root + 'src/ui/main.ts'], bundle: true, minify: true, write: false, format: 'esm', target: 'es2022' });
const html = readFileSync(root + 'src/ui/index.html', 'utf8')
  .replace('/*ASSETS*/', () => JSON.stringify(assets))
  .replace('/*CODE*/', () => js.outputFiles[0]!.text.replaceAll('</script', '<\\/script'));
mkdirSync(root + 'dist', { recursive: true });
writeFileSync(root + 'dist/supaplex.html', html);
console.log(`dist/supaplex.html, ${Math.round(html.length / 1024)} KB`);
