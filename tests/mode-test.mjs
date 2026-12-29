import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolveMode} from './mode.mjs';

assert.equal(resolveMode(), 'core', 'default mode is core');
assert.equal(resolveMode({argv: ['--core'], env: {ATLAS_TEST_MODE: 'full'}, envVar: 'ATLAS_TEST_MODE'}), 'core', 'explicit --core overrides env full');
assert.equal(resolveMode({argv: ['--full'], env: {ATLAS_TEST_MODE: 'core'}, envVar: 'ATLAS_TEST_MODE'}), 'full', 'explicit --full overrides env core');
assert.equal(resolveMode({argv: [], env: {ATLAS_TEST_MODE: 'full'}, envVar: 'ATLAS_TEST_MODE'}), 'full', 'env full selects full');
assert.equal(resolveMode({argv: [], env: {ATLAS_DOM_MODE: 'CORE'}, envVar: 'ATLAS_DOM_MODE'}), 'core', 'env is case insensitive');
assert.equal(resolveMode({argv: ['--full', '--shared-controls'], env: {}, envVar: 'ATLAS_E2E_MODE'}), 'full', 'special flags do not disturb mode parsing');
assert.equal(resolveMode({argv: [], env: {}, envVar: 'ATLAS_E2E_MODE', defaultMode: 'full'}), 'full', 'special entries may request their historical full default');
assert.throws(() => resolveMode({argv: ['--core', '--full'], env: {}}), /--core.*--full/, 'conflicting flags fail');
assert.throws(() => resolveMode({argv: [], env: {ATLAS_DOM_MODE: 'bogus'}, envVar: 'ATLAS_DOM_MODE'}), /ATLAS_DOM_MODE/, 'invalid env value fails');

const runners = [
 ['unit', 'run.mjs', 'ATLAS_TEST_MODE'],
 ['dom', 'dom/run.mjs', 'ATLAS_DOM_MODE'],
 ['e2e', 'e2e-map.mjs', 'ATLAS_E2E_MODE'],
 ['pwa', 'e2e-pwa.mjs', 'ATLAS_E2E_MODE'],
];
for (const [label, file, envVar] of runners) {
 const script = fileURLToPath(new URL(file, import.meta.url));
 const conflict = spawnSync(process.execPath, [script, '--core', '--full'], {encoding: 'utf8'});
 assert.notEqual(conflict.status, 0, label + ' rejects --core with --full');
 assert.match(conflict.stderr, /--core.*--full/, label + ' reports the conflicting flags');
 const invalid = spawnSync(process.execPath, [script], {encoding: 'utf8', env: {...process.env, [envVar]: 'bogus'}});
 assert.notEqual(invalid.status, 0, label + ' rejects invalid ' + envVar);
 assert.match(invalid.stderr, new RegExp(envVar), label + ' names the invalid environment variable');
 const help = spawnSync(process.execPath, [script, '--help'], {encoding: 'utf8'});
 assert.equal(help.status, 0, label + ' help exits cleanly');
 assert.match(help.stdout, /默认/, label + ' help documents the default mode');
 assert.match(help.stdout, new RegExp(envVar), label + ' help documents ' + envVar);
}

// --annual-only is a special entry that keeps its historical full coverage unless a tier is explicit.
const annual = spawnSync(process.execPath, [fileURLToPath(new URL('e2e-map.mjs', import.meta.url)), '--annual-only', '--help'], {encoding: 'utf8'});
assert.equal(annual.status, 0);
assert.match(annual.stdout, /--annual-only/, 'help lists the annual-only special entry');
assert.match(annual.stdout, /原全量覆盖/, 'help documents the preserved full coverage for annual-only');
console.log('test mode resolution ok: default core, flag precedence, env validation and conflicts');
