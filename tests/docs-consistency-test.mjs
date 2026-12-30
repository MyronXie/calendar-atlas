import assert from 'node:assert/strict';
import fs from 'node:fs';
import {styleFiles} from '../tools/assets-manifest.mjs';

const css = styleFiles.map(file=>fs.readFileSync(file, 'utf8')).join('\n');
const doc = fs.readFileSync('docs/控件参数清单.md', 'utf8');

const props = new Map();
for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) props.set(m[1], m[2].trim());

// Token values documented in docs/控件参数清单.md must match the ordered styles/ files.
const expected = {
 '--control-height': '36px',
 '--control-compact': '32px',
 '--touch-target': '44px',
 '--radius-xs': '4px',
 '--radius-sm': '6px',
 '--radius-md': '8px',
 '--radius-lg': '12px',
 '--radius-pill': '999px',
 '--dialog-width-base': '520px',
 '--dialog-width-sm': '380px',
 '--dialog-width-md': '480px',
 '--dialog-width-lg': '620px',
 '--dialog-width-xl': '760px',
 '--motion-feedback': '120ms',
 '--motion-indicator': '160ms',
 '--motion-panel': '175ms',
 '--motion-drawer': '180ms',
 '--motion-arrival': '240ms',
 '--motion-count': '480ms',
 '--ease-out': 'ease-out',
};
for (const [name, value] of Object.entries(expected)) {
 assert.equal(props.get(name), value, 'styles token mismatch: ' + name);
}

// The doc must mention the same numbers / token names (guards doc drift).
for (const needle of [
 '36px', '32px', '44px', '4/6/8/12', '999px',
 '520/380/480/620/760px',
 '120ms', '160ms', '175ms', '180ms', '240ms', '480ms',
 '--motion-count', '--ease-out', '下拉框使用正文尺寸',
]) {
 assert.ok(doc.includes(needle), 'docs/控件参数清单.md missing: ' + needle);
}

console.log('docs consistency ok: ' + Object.keys(expected).length + ' tokens checked');

// Test entry points, tiers and tool names documented in package.json and docs must stay in sync.
const read = (file) => fs.readFileSync(file, 'utf8');
const pkg = JSON.parse(read('package.json'));
const scripts = pkg.scripts;
const requiredScripts = [
 'test', 'test:unit', 'test:unit:full', 'test:dom', 'test:dom:full',
 'test:e2e', 'test:e2e:full', 'test:pwa', 'test:pwa:full', 'test:e2e:pwa', 'test:e2e:pwa:full',
 'test:controls', 'check', 'check:full', 'verify', 'verify:all', 'verify:full',
 'place', 'place:migrate', 'calendar:audit', 'calendar:clean', 'audit', 'clean:calendar',
 'build:mobile', 'build:mobile:data-less', 'build:mobile:minify',
];
for (const name of requiredScripts) assert.ok(scripts[name], 'package.json missing script: ' + name);
const includes = (name, ...needles) => {
 for (const needle of needles) assert.ok(scripts[name].includes(needle), 'package.json script ' + name + ' missing: ' + needle);
};
includes('test:unit', 'tests/run.mjs --core');
includes('test:unit:full', 'tests/run.mjs --full');
includes('test:dom', 'tests/dom/run.mjs --core');
includes('test:dom:full', 'tests/dom/run.mjs --full');
includes('test:e2e', 'tests/e2e-map.mjs --core');
includes('test:e2e:full', 'tests/e2e-map.mjs --full');
includes('test:pwa', 'tests/e2e-pwa.mjs --core');
includes('test:pwa:full', 'tests/e2e-pwa.mjs --full');
includes('test:e2e:pwa', 'tests/e2e-pwa.mjs --core');
includes('test:e2e:pwa:full', 'tests/e2e-pwa.mjs --full');
includes('test:controls', 'tests/e2e-map.mjs --shared-controls');
includes('verify', 'check', 'test:e2e', 'test:pwa');
includes('verify:full', 'check:full', 'test:e2e:full', 'test:controls', 'test:pwa:full');
assert.equal(scripts.audit, scripts['calendar:audit'], 'legacy audit entry shares the calendar audit script');
assert.equal(scripts['clean:calendar'], scripts['calendar:clean'], 'legacy clean entry shares the calendar clean script');
for (const sub of ['sync', 'verify', 'apply', 'pending', 'classify', 'screen', 'enrich', 'merge', 'report', 'migrate']) {
 assert.ok(scripts['place:' + sub], 'package.json missing place:' + sub);
 includes('place:' + sub, 'tools/place.mjs ' + sub);
}
includes('build:mobile', 'tools/build-mobile.mjs');
includes('build:mobile:data-less', '--data-less');
includes('build:mobile:minify', '--data-less', '--minify');

const readme = read('README.md');
const agents = read('AGENTS.md');
const maintenance = read('docs/维护与备份.md');
const handoff = read('docs/项目交接.md');
const controlsDoc = read('docs/控件参数清单.md');
const placeDoc = read('docs/地点维护流程.md');
const browserCi = read('.github/workflows/browser-tests.yml');
const pagesCi = read('.github/workflows/deploy-pages.yml');
const requireTexts = (name, text, needles) => {
 for (const needle of needles) assert.ok(text.includes(needle), name + ' missing: ' + needle);
};
requireTexts('README.md', readme, ['npm test', 'npm run verify', 'verify:all', 'npm run verify:full', 'test:unit', 'test:pwa', 'test:controls', '--core', '--full']);
requireTexts('AGENTS.md', agents, ['npm test', 'npm run verify', 'npm run verify:full', 'test:e2e', 'test:pwa', '--core', '--full']);
requireTexts('docs/维护与备份.md', maintenance, [
 '默认 core', '历史区别', 'test:unit', 'test:unit:full', 'test:pwa', 'test:pwa:full',
 'test:controls', 'verify:all', 'verify:full', 'runtime-test.mjs --core',
 'ATLAS_TEST_MODE', 'ATLAS_DOM_MODE', 'ATLAS_E2E_MODE', '--annual-only',
 'npm run place --', 'place:migrate', 'calendar:audit', 'calendar:clean',
 'build:mobile:data-less', 'build:mobile:minify', 'npm run test:pwa', 'npm run build:mobile:minify',
]);
requireTexts('docs/项目交接.md', handoff, ['npm run verify', 'verify:all', 'verify:full', 'test:pwa', 'test:controls', 'runtime-test.mjs --core', '--annual-only']);
requireTexts('docs/控件参数清单.md', controlsDoc, ['npm run test:pwa', 'test:e2e:pwa']);
requireTexts('docs/地点维护流程.md', placeDoc, ['npm run place -- sync', 'place:migrate', 'calendar:audit', 'calendar:clean', 'npm run place -- migrate']);
requireTexts('.github/workflows/browser-tests.yml', browserCi, ['npm run test:e2e', 'npm run test:pwa']);
for (const forbidden of ['verify:full', 'test:controls', 'test:e2e:full', 'test:pwa:full']) {
 assert.ok(!browserCi.includes(forbidden), 'browser CI must stay on the everyday core tier: ' + forbidden);
}
requireTexts('.github/workflows/deploy-pages.yml', pagesCi, ['npm run check', 'npm run build:mobile:minify']);
assert.ok(!pagesCi.includes('verify:full'), 'Pages CI stays on check/build only');
console.log('docs entry consistency ok: ' + requiredScripts.length + ' scripts checked');

// Qualified file paths mentioned in docs must exist in the repository.
const docFiles = [...new Set([...fs.readdirSync('docs').filter((name) => name.endsWith('.md')).map((name) => 'docs/' + name), 'README.md', 'AGENTS.md'])];
const skipDocPrefixes = [
 'atlas-data/',
 'temps/',
 'mobile/',
 'node_modules/',
 'user-data/',
 'dist/',
 'review-output',
 'data/local-reference',
 'data/cities/',
 'data/city-index.json',
 '.git',
 'http',
 'www.',
 'mailto:',
];
const docPathExtension = /\.(?:js|mjs|css|json|md|html|cmd|ps1|png|svg|webmanifest|ico|csv|ics)$/;
let checkedDocPaths = 0;
for (const docFile of docFiles) {
 const text = fs.readFileSync(docFile, 'utf8');
 for (const match of text.matchAll(/`([^`\n]+)`/g)) {
  let token = match[1].trim().replace(/^\.\//, '');
  if (!token.includes('/') || /\s/.test(token) || /[*?<>[\]{}]/.test(token)) continue;
  if (token.includes('://') || token.startsWith('../') || token.startsWith('/')) continue;
  token = token.replace(/[.,;:]+$/, '').replace(/#.*$/, '');
  if (!token || token.endsWith('/') || token.includes('...') || token.includes('~') || token.includes('$')) continue;
  if (!docPathExtension.test(token) && !fs.existsSync(token)) continue;
  if (skipDocPrefixes.some((prefix) => token.startsWith(prefix))) continue;
  assert.ok(fs.existsSync(token), docFile + ' references missing path: ' + token);
  checkedDocPaths++;
 }
}

// Maintenance docs must list the current stylesheet cascade and unit-test count,
// and every ui module must appear in the module index.
const documentedStyles = new Set();
for (const match of maintenance.matchAll(/`((?:styles\/)?[a-z0-9-]+\.css)`/g)) {
 documentedStyles.add(match[1].replace(/^styles\//, ''));
}
assert.deepEqual(
 [...documentedStyles].sort(),
 styleFiles.map((file) => file.replace(/^styles\//, '')).sort(),
 'docs/维护与备份.md stylesheet list matches styleFiles',
);
assert.ok(!/map-timeline\.css|styles\/annual\.css|styles\/views\.css|styles\/annual-review\.css/.test(maintenance), 'stale stylesheet names removed from maintenance docs');
const runSource = read('tests/run.mjs');
const allTestsMatch = /const allTests = \[([\s\S]*?)\];/.exec(runSource);
assert.ok(allTestsMatch, 'tests/run.mjs declares allTests');
const unitTestCount = [...allTestsMatch[1].matchAll(/'[^']+'/g)].length;
assert.ok(maintenance.includes(unitTestCount + ' 个文件'), 'maintenance docs unit count matches tests/run.mjs');
assert.ok(maintenance.includes('全部 ' + unitTestCount + ' 个单测'), 'maintenance docs full unit count matches tests/run.mjs');
assert.ok(handoff.includes(unitTestCount + ' 个基础单测'), 'handoff docs unit count matches tests/run.mjs');
for (const file of fs.readdirSync('ui').filter((name) => name.endsWith('.js'))) {
 assert.ok(maintenance.includes(file), 'maintenance module index missing ui/' + file);
}
console.log('docs path and list guards ok: ' + checkedDocPaths + ' paths, ' + unitTestCount + ' unit tests');
