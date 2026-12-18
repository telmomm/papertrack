// Bundle a Node app of the monorepo into dist/ with esbuild.
//
// Workspace packages are TypeScript source, so they (and their own
// dependencies) are bundled in. The app's direct npm dependencies stay
// external and are installed in the image with `pnpm deploy`.
//
// Usage: node scripts/bundle-node-app.mjs <appDir> <entry...>
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { build } from 'esbuild';

const [appDir, ...entries] = process.argv.slice(2);
if (!appDir || entries.length === 0) {
  console.error('usage: bundle-node-app.mjs <appDir> <entry...>');
  process.exit(1);
}
const root = resolve(appDir);
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const external = Object.entries(pkg.dependencies ?? {})
  .filter(([, version]) => !String(version).startsWith('workspace:'))
  .map(([name]) => name);

await build({
  absWorkingDir: root,
  entryPoints: Object.fromEntries(entries.map((e) => [basename(e).replace(/\.ts$/, ''), e])),
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  external: [...external, ...external.map((name) => `${name}/*`)],
  // Some bundled CommonJS code calls require(); give ESM output a require.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'info',
});
