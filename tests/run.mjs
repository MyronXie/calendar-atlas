import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
 console.log('Usage: node tests/run.mjs [--core|--full]\n  --core  基础单测（默认）：快速免依赖用例，不含 runtime-test.mjs\n  --full  扩展全量单测（npm run test:unit:full）：包含 runtime-test.mjs 在内的全部用例\n  也可用环境变量 ATLAS_TEST_MODE=core|full 选择');
 process.exit(0);
}
const full = args.includes('--full') || (process.env.ATLAS_TEST_MODE || '').toLowerCase() === 'full';
const allTests = ['test.mjs', 'appearance-test.mjs', 'fuzzy-test.mjs', 'trip-format-test.mjs', 'trips-unit-test.mjs', 'event-rows-test.mjs', 'csv-test.mjs', 'data-boundary-test.mjs', 'store-test.mjs', 'data-config-test.mjs', 'filters-test.mjs', 'activity-test.mjs', 'groups-test.mjs', 'marker-test.mjs', 'note-test.mjs', 'place-category-test.mjs', 'place-classify-test.mjs', 'place-canonical-test.mjs', 'pending-exclusion-test.mjs', 'ranking-region-test.mjs', 'organize-test.mjs', 'timeline-baseline-test.mjs', 'timeline-test.mjs', 'runtime-test.mjs', 'annual-review-test.mjs', 'share-card-test.mjs', 'photo-cluster-test.mjs', 'import-travel-test.mjs', 'outlook-sync-test.mjs', 'http-test.mjs', 'assets-manifest-test.mjs', 'vendor-version-test.mjs', 'docs-consistency-test.mjs', 'place-common-test.mjs', 'migrate-place-dates-test.mjs', 'place-alias-sync-test.mjs', 'place-apply-alias-test.mjs'];
const extendedTests = ['runtime-test.mjs'];
const tests = full ? allTests : allTests.filter((name) => !extendedTests.includes(name));
console.log('unit mode: ' + (full ? 'full' : 'core') + ' -> ' + tests.length + ' files' + (full ? '' : ' (extended: ' + extendedTests.join(', ') + ')'));
for (const name of tests) {
 const result = spawnSync(process.execPath, [fileURLToPath(new URL(name, import.meta.url))], {encoding: 'utf8'});
 if (result.status !== 0) {
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  process.exit(result.status || 1);
 }
 console.log(name + ': passed');
}
console.log('All local tests passed');
