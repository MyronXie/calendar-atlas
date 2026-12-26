import assert from 'node:assert/strict';
import fs from 'node:fs';
import { vendorAssets } from '../tools/assets-manifest.mjs';

const read = (f) => fs.readFileSync(f, 'utf8');

// Version markers that the bundled dist actually exposes.
assert.match(read('vendor/leaflet.js'), /Leaflet 1\.9\.4/, 'Leaflet should be 1.9.4');
assert.match(read('vendor/leaflet-heat.js'), /Leaflet\.heat 1\.0\.1/, 'Leaflet.heat should be 1.0.1');
assert.match(read('vendor/gcoord.global.prod.js'), /gcoord 1\.0\.7/, 'gcoord should be 1.0.7');
assert.match(read('vendor/fuse.mjs'), /7\.5\.0/, 'Fuse.js should be 7.5.0');
const qr = JSON.parse(read('vendor/qrcode-terminal/package.json'));
assert.equal(qr.version, '0.12.0', 'qrcode-terminal should be 0.12.0');

assert.ok(fs.existsSync('vendor/qrcode-terminal/LICENSE'));
assert.match(read('tools/build-mobile.mjs'),/require\('\.\/vendor\/qrcode-terminal\/lib\/main.js'\)/);
assert.match(read('.github/workflows/deploy-pages.yml'),/rm -r mobile\/vendor\/qrcode-terminal/);
assert.ok(!vendorAssets.some(path=>path.includes('qrcode-terminal')));
// Every manifest vendor asset must exist and be documented in vendor/README.md.
const readme = read('vendor/README.md');
for (const asset of vendorAssets) {
 assert.ok(fs.existsSync(asset), 'vendor asset missing on disk: ' + asset);
 const base = asset.replace('vendor/', '');
 assert.ok(readme.includes(base), 'vendor/README.md should mention ' + base);
}
assert.match(readme, /Leaflet\s*\|\s*`leaflet\.js`[\s\S]*?1\.9\.4/, 'README should document Leaflet 1.9.4');

console.log('vendor versions ok: ' + vendorAssets.length + ' assets documented');
