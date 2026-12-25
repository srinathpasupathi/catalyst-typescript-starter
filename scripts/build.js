// Checks the types, then writes one plain JavaScript file and its source map into the function folder.
// "catalyst deploy" runs this first: see "predeploy" in catalyst.json.
import { spawnSync } from 'node:child_process';
import { rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = fileURLToPath(new URL('../functions/products_ts/build/', import.meta.url));

// Delete the old build first. If a later step fails, there is nothing old left to deploy.
rmSync(outdir, { recursive: true, force: true });

// esbuild removes the types without checking them, so tsc has to run too.
const tsc = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
const check = spawnSync(process.execPath, [tsc, '--project', root], { stdio: 'inherit' });
if (check.status !== 0) {
  console.error('The types are wrong. Nothing was built.');
  process.exit(1);
}

await build({
  absWorkingDir: root,
  entryPoints: { handler: 'src/index.ts' },
  outdir,
  bundle: true, // The SDK goes into the file too, so the function needs no node_modules.
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  sourcemap: true,
  sourcesContent: false, // Traces need only names and lines, not a second copy of the code.
  logLevel: 'warning',
});
console.log(`Built functions/products_ts/build/handler.js (${Math.round(statSync(`${outdir}handler.js`).size / 1024)} KB)`);
