import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
 console.log('Usage: node tests/dom/run.mjs [--core|--full]\n  --core  基础 DOM 冒烟（默认）\n  --full  全部 DOM 用例（含滑动/手势、晚到渲染与离线失败等扩展场景）\n  也可用环境变量 ATLAS_DOM_MODE=core|full 选择；测试文件均保留。');
 process.exit(0);
}
const envMode = (process.env.ATLAS_DOM_MODE || '').toLowerCase();
const full = args.includes('--full') || envMode === 'full';
const coreFiles = ['command-palette.test.mjs', 'count-up.test.mjs', 'trips-empty.test.mjs'];
const extendedFiles = ['report-preview.test.mjs'];
const files = full ? [...coreFiles, ...extendedFiles] : coreFiles;
const paths = files.map((name) => fileURLToPath(new URL('./' + name, import.meta.url)));
console.log('dom mode: ' + (full ? 'full' : 'core') + ' -> ' + files.join(', '));
const result = spawnSync(process.execPath, ['--test', '--test-force-exit', ...paths], {stdio: 'inherit'});
process.exit(result.status ?? 1);
