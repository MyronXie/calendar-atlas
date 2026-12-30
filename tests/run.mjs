import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readMode} from './mode.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
 console.log([
  'Usage: node tests/run.mjs [--core|--full]',
  '  --core  基础单测（默认，npm test / npm run test:unit）：快速免依赖用例，runtime-test.mjs 只跑关键启动控制器冒烟',
  '  --full  扩展全量单测（npm run test:unit:full）：包含 runtime-test.mjs 完整控制器回归',
  '  顺序：显式 --core/--full > 环境变量 ATLAS_TEST_MODE=core|full > 默认 core；同时传 --core 与 --full 会报错退出。',
 ].join('\n'));
 process.exit(0);
}
const mode = readMode({argv: args, env: process.env, envVar: 'ATLAS_TEST_MODE', suite: 'unit'});
const full = mode === 'full';
const allTests = ['test.mjs', 'mode-test.mjs', 'appearance-test.mjs', 'fuzzy-test.mjs', 'trip-format-test.mjs', 'trips-unit-test.mjs', 'event-rows-test.mjs', 'range-view-test.mjs', 'map-resources-test.mjs', 'csv-test.mjs', 'data-boundary-test.mjs', 'date-format-test.mjs', 'store-test.mjs', 'data-config-test.mjs', 'filters-test.mjs', 'activity-test.mjs', 'groups-test.mjs', 'marker-test.mjs', 'note-test.mjs', 'place-category-test.mjs', 'place-classify-test.mjs', 'place-canonical-test.mjs', 'pending-exclusion-test.mjs', 'ranking-region-test.mjs', 'organize-test.mjs', 'timeline-baseline-test.mjs', 'timeline-test.mjs', 'runtime-test.mjs', 'annual-review-test.mjs', 'annual-stats-test.mjs', 'share-card-test.mjs', 'photo-cluster-test.mjs', 'import-travel-test.mjs', 'outlook-sync-test.mjs', 'http-test.mjs', 'assets-manifest-test.mjs', 'vendor-version-test.mjs', 'docs-consistency-test.mjs', 'place-common-test.mjs', 'migrate-place-dates-test.mjs', 'place-alias-sync-test.mjs', 'place-apply-alias-test.mjs'];
const tests = allTests;
console.log('unit mode: ' + mode + ' -> ' + tests.length + ' files' + (full ? '' : ' (runtime-test.mjs: startup smoke only)'));
for (const name of tests) {
 const extraArgs = !full && name === 'runtime-test.mjs' ? ['--core'] : [];
 const result = spawnSync(process.execPath, [fileURLToPath(new URL(name, import.meta.url)), ...extraArgs], {encoding: 'utf8'});
 if (result.status !== 0) {
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  process.exit(result.status || 1);
 }
 console.log(name + ': passed');
}
console.log('All local tests passed');
