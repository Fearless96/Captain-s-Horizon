// Builds app/game.bundle.js and app/version.json.  Usage: node scripts/build.mjs [version]
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const version = process.argv[2] || process.env.GAME_VERSION || pkg.version;
await build({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', target: 'chrome120',
  loader: { '.json': 'json' }, outfile: 'app/game.bundle.js', minify: !!process.env.MINIFY,
  define: { __GAME_VERSION__: JSON.stringify(version) }, logLevel: 'warning',
});
writeFileSync('app/version.json', JSON.stringify({ version, built: new Date().toISOString() }, null, 2));
console.log('built version', version);
