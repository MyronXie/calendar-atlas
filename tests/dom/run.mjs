import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readMode} from '../mode.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
 console.log([
  'Usage: node tests/dom/run.mjs [--core|--full]',
  '  --core  基础 DOM 冒烟（默认，npm run test:dom）',
  '  --full  全部 DOM 用例（npm run test:dom:full，含滑动/手势、晚到渲染与离线失败等扩展场景）',
  '  顺序：显式 --core/--full > 环境变量 ATLAS_DOM_MODE=core|full > 默认 core；同时传 --core 与 --full 会报错退出。测试文件均保留。',
 ].join('\n'));
 process.exit(0);
}
const mode = readMode({argv: args, env: process.env, envVar: 'ATLAS_DOM_MODE', suite: 'dom'});
const full = mode === 'full';
const coreFiles = ['annual-detail-helpers.test.mjs', 'annual-drilldown.test.mjs', 'annual-map.test.mjs', 'annual-review-view.test.mjs', 'calendar-import.test.mjs', 'command-palette.test.mjs', 'count-up.test.mjs', 'data-sources.test.mjs', 'event-filters.test.mjs', 'map-panel.test.mjs', 'partner-place.test.mjs', 'share-privacy.test.mjs', 'shared-ui.test.mjs', 'timeline-view.test.mjs', 'trip-host.test.mjs', 'trips-empty.test.mjs'];
const extendedFiles = ['report-preview.test.mjs'];
const files = full ? [...coreFiles, ...extendedFiles] : coreFiles;
const paths = files.map((name) => fileURLToPath(new URL('./' + name, import.meta.url)));
console.log('dom mode: ' + mode + ' -> ' + files.join(', '));
const result = spawnSync(process.execPath, ['--test', '--test-force-exit', ...paths], {stdio: 'inherit'});
process.exit(result.status ?? 1);
