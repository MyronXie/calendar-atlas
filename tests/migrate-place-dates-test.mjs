// 独立自测：在临时目录用合成 place.csv 验证迁移工具，绝不读取真实 atlas-data。
// 运行：node tests/migrate-place-dates-test.mjs
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {migrateText, migrateFile} from '../tools/migrate-place-dates.mjs';

const toolPath = fileURLToPath(new URL('../tools/migrate-place-dates.mjs', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-place-dates-test-'));
try {
const file = path.join(dir, 'place.csv');

// 含自定义列 customNote、别名、带逗号与换行的引号字段，以及顺序需保留的多行。
const original =
  '\uFEFFlocation,address,lat,lon,valid,type,aliases,firstShown,lastShown,customNote\r\n' +
  '"Test, place","line1\nline2",22.5,114,,cafe,,20/01/02,24/03/04,甲\r\n' +
  'Second place,Somewhere,23.0,115.0,yes,shop,别名；alias,21/05/06,21/05/06,乙\r\n';
await fs.writeFile(file, original, 'utf8');

// 1) 预览：识别两列但不改文件。
const preview = await migrateFile(file, {write: false});
assert.equal(preview.changed, true);
assert.deepEqual(preview.removedColumns, ['firstShown', 'lastShown']);
assert.equal(preview.wrote, false);
assert.equal(preview.rowCount, 2);
assert.deepEqual(preview.keptHeaders, ['location', 'address', 'lat', 'lon', 'valid', 'type', 'aliases', 'customNote']);
assert.equal(await fs.readFile(file, 'utf8'), original, '预览不得修改文件');

// 2) 重复表头必须拒绝。
await assert.rejects(async () => migrateText('location,lat,lon,lon\r\na,1,2,3\r\n'), /重复列/);

// 3) 行宽异常必须拒绝（少一列）。
await assert.rejects(async () => migrateText('location,lat,lon,firstShown\r\na,1,2\r\n'), /行宽异常/);

// 4) 版本冲突：expected 不符时抛 409 且文件不变。
await assert.rejects(
  migrateFile(file, {write: true, expectedVersion: 'deadbeef'}),
  e => e.status === 409
);
assert.equal(await fs.readFile(file, 'utf8'), original, '版本冲突不得写入');
assert.equal(await fs.readdir(path.join(dir, '.backups')).catch(() => []).then(x => x.length), 0);

// 5) 显式 --write：删两列、保留其余列与行序、生成备份。
const written = await migrateFile(file, {write: true});
assert.equal(written.changed, true);
assert.equal(written.wrote, true);
assert.ok(written.backup, '应生成备份');
const after = await fs.readFile(file, 'utf8');
assert.ok(!after.includes('firstShown') && !after.includes('lastShown'), '两列应被移除');
assert.ok(after.startsWith('\uFEFFlocation,address,lat,lon,valid,type,aliases,customNote\r\n'), '迁移输出保留 BOM 与 CRLF 表头');
assert.ok(after.endsWith('\r\n'), '迁移输出保留末尾 CRLF');
const data = await import('../server/csv-store.mjs').then(m => m.parseCSV(after));
assert.deepEqual(data.headers, ['location', 'address', 'lat', 'lon', 'valid', 'type', 'aliases', 'customNote']);
assert.equal(data.places.length, 2);
assert.equal(data.places[0].location, 'Test, place');
assert.equal(data.places[0].address, 'line1\nline2');
assert.equal(data.places[0].customNote, '甲');
assert.equal(data.places[1].location, 'Second place', '行序需保留');
assert.equal(data.places[1].aliases, '别名；alias');
const backups1 = await fs.readdir(path.join(dir, '.backups'));
assert.equal(backups1.length, 1, '写入应恰好生成一个备份');

// 6) 幂等：再次 --write 不改动、不新增备份。
const again = await migrateFile(file, {write: true});
assert.equal(again.changed, false);
assert.equal(again.wrote, false);
assert.equal(await fs.readFile(file, 'utf8'), after, '重复迁移不得改变字节');
assert.equal((await fs.readdir(path.join(dir, '.backups'))).length, 1, '幂等时不应新增备份');

// 7) CLI 通过 ATLAS_DATA_DIR 定位 place.csv（合成目录，预览不改文件）。
const cliFile = path.join(dir, 'place.csv');
const beforeCli = await fs.readFile(cliFile, 'utf8');
const child = spawnSync(process.execPath, [toolPath], {
  env: {...process.env, ATLAS_DATA_DIR: dir},
  encoding: 'utf8'
});
assert.equal(child.status, 0, 'CLI 预览应成功：' + (child.stderr || ''));
const report = JSON.parse(child.stdout);
assert.equal(report.mode, 'preview');
assert.equal(report.file, cliFile);
assert.equal(await fs.readFile(cliFile, 'utf8'), beforeCli, 'CLI 预览不得改文件');

console.log(JSON.stringify({
  preview: 'passed',
  duplicateHeader: 'passed',
  rowWidth: 'passed',
  versionConflict: 'passed',
  writeRemovesColumns: 'passed',
  rowOrderPreserved: 'passed',
  backup: 'passed',
  idempotent: 'passed',
  cliAtlasDataDir: 'passed',
  testDataOnly: true
}));
} finally {
  await fs.rm(dir, {recursive: true, force: true});
}
