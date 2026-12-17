import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const require = createRequire(path.join(rootDir, 'clientapp', 'package.json'));
const esbuild = require('esbuild');

const outFile = path.join(rootDir, 'api', 'sso-hot.mjs');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

await esbuild.build({
  entryPoints: [path.join(__dirname, 'sso-hot.mjs')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  minify: true,
  external: ['pg-native'],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

const stat = fs.statSync(outFile);
console.log(`[BUILT] ${outFile} (${(stat.size / 1024).toFixed(1)} KB)`);
