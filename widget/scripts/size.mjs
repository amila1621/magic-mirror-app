// Prints raw and gzip sizes of the built loader and app and checks the budgets
// (plan P2-08: loader <= 5 KB gz, app <= 110 KB gz).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const gz = (buf) => gzipSync(buf, { level: 9 }).length;
const kb = (n) => (n / 1024).toFixed(2) + ' KB';

const loaderPath = join(dist, 'v1/loader.js');
if (!existsSync(loaderPath)) {
  console.error('dist/v1/loader.js missing; run npm run build');
  process.exit(1);
}
const loader = readFileSync(loaderPath);

// The app's initial payload: index.html plus every JS and CSS asset except the
// lazily loaded locale chunks and the mock-only chunk.
const assets = readdirSync(join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f));
const files = [join(dist, 'frame/index.html'), ...assets.map((f) => join(dist, 'assets', f))];
const lazy = (f) => /widget-|server-/.test(f);
let appRaw = 0;
let appGz = 0;
for (const file of files) {
  const buf = readFileSync(file);
  const tag = lazy(file) ? ' (lazy)' : '';
  console.log(`  ${file.replace(dist, 'dist/')}  ${kb(buf.length)}  gz ${kb(gz(buf))}${tag}`);
  if (!lazy(file)) {
    appRaw += buf.length;
    appGz += gz(buf);
  }
}

const loaderGz = gz(loader);
console.log(`\nloader: ${kb(loader.length)}  gz ${kb(loaderGz)}  (budget 5 KB gz)`);
console.log(`app:    ${kb(appRaw)}  gz ${kb(appGz)}  (budget 110 KB gz)`);
const ok = loaderGz <= 5 * 1024 && appGz <= 110 * 1024;
if (!ok) {
  console.error('Bundle budget exceeded.');
  process.exit(1);
}
