// 独立自测：在临时目录用合成 place.csv 与决策 CSV 验证 tools/place-apply.mjs 的
// add/rename/alias/keep/closed 与冲突处理，绝不读取或写入真实 atlas-data。
// 运行：node tests/place-apply-alias-test.mjs
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseCSV, stringifyCSV} from '../server/csv-store.mjs';
import {loadPlacesSnapshot, savePlaces} from '../tools/place-common.mjs';

const toolPath = fileURLToPath(new URL('../tools/place-apply.mjs', import.meta.url));
const DECISION_HEADERS = ['location_old', 'action', 'new_name', 'lat', 'lon', 'adcode'];
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-place-apply-alias-test-'));
let seq = 0;

async function apply(placeFile, decisionRows) {
  const decFile = path.join(dir, `decisions-${++seq}.csv`);
  await fs.writeFile(decFile, stringifyCSV({headers: DECISION_HEADERS, places: decisionRows}), 'utf8');
  const child = spawnSync(process.execPath, [toolPath, '--decisions', decFile, '--mode', 'sync', '--file', placeFile], {encoding: 'utf8'});
  assert.equal(child.status, 0, 'apply 失败: ' + (child.stderr || ''));
  const report = JSON.parse(child.stdout);
  const raw = await fs.readFile(placeFile, 'utf8');
  const data = parseCSV(raw);
  data.byLoc = loc => data.places.find(p => p.location === loc);
  return {report, data, raw, byLoc: data.byLoc};
}

async function run(placeHeaders, placeRows, decisionRows) {
  const placeFile = path.join(dir, `place-${++seq}.csv`);
  await fs.writeFile(placeFile, stringifyCSV({headers: placeHeaders, places: placeRows}), 'utf8');
  return apply(placeFile, decisionRows);
}

const aliasesOf = p => String(p.aliases || '').split(/[;；]/).map(s => s.trim()).filter(Boolean);

try {
  // 1) add：缺 aliases 表头时应自动扩展，并把原日历名写为别名，既有行不动。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid'],
      [{location: '老店', lat: '30.0', lon: '120.0', valid: '24/01/01'}],
      [{location_old: '星巴克(人民广场店)', action: 'add', new_name: '星巴克臻选上海人民广场店', lat: '31.230000', lon: '121.470000', adcode: '310101'}]
    );
    assert.equal(report.added, 1, 'add 应成功');
    assert.deepEqual(data.headers, ['location', 'lat', 'lon', 'valid', 'aliases'], '缺 aliases 表头时应追加到末尾');
    const added = data.byLoc('星巴克臻选上海人民广场店');
    assert.ok(added, '应新增地点');
    assert.equal(added.aliases, '星巴克(人民广场店)', 'add 必须把原日历名写为别名');
    assert.match(added.valid, /^\d{2}\/\d{2}\/\d{2}$/);
    const old = data.byLoc('老店');
    assert.equal(old.lat, '30.0', '既有行不得被改动');
  }

  // 2a) rename（主名匹配）：保留旧主名与既有别名。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: '旧主名', aliases: '日历别名', lat: '31.0', lon: '121.0', valid: '24/01/01'}],
      [{location_old: '旧主名', action: 'rename', new_name: '新店名'}]
    );
    assert.equal(report.renamed, 1);
    const p = data.byLoc('新店名');
    assert.ok(p, '应重命名为主名');
    const al = aliasesOf(p);
    assert.ok(al.includes('旧主名'), 'rename 应保留旧主名');
    assert.ok(al.includes('日历别名'), 'rename 应保留已有别名');
  }

  // 2b) rename（别名匹配）：仍必须保留「旧主名」，不得丢失。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: '旧主名', aliases: '日历别名', lat: '31.0', lon: '121.0', valid: '24/01/01'}],
      [{location_old: '日历别名', action: 'rename', new_name: '新店名2'}]
    );
    assert.equal(report.renamed, 1);
    const p = data.byLoc('新店名2');
    assert.ok(p, '用别名匹配也应完成重命名');
    const al = aliasesOf(p);
    assert.ok(al.includes('旧主名'), '通过别名匹配时也必须保留旧主名');
    assert.ok(al.includes('日历别名'));
    assert.ok(!al.includes('新店名2'), '别名不应与主名重复');
  }

  // 3) 显式 action=alias：仅把 location_old 作为 new_name 的别名，valid 与其他字段不动。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases', 'adcode', 'customNote'],
      [{location: '正式名', aliases: '', lat: '31.1', lon: '121.2', valid: '24/01/01', adcode: '310000', customNote: '备注'}],
      [{location_old: '新写法(分店)', action: 'alias', new_name: '正式名', lat: '88', lon: '88', adcode: '999999'}]
    );
    assert.equal(report.aliased, 1);
    const p = data.byLoc('正式名');
    assert.ok(aliasesOf(p).includes('新写法(分店)'), 'alias 应附加别名');
    assert.equal(p.valid, '24/01/01', 'alias 不得改 valid');
    assert.equal(p.lat, '31.1', 'alias 不得改 lat');
    assert.equal(p.lon, '121.2', 'alias 不得改 lon');
    assert.equal(p.adcode, '310000', 'alias 不得改 adcode');
    assert.equal(p.customNote, '备注', 'alias 不得改其他字段');
  }

  // 4a) add 抢占他人主名 → 冲突跳过，不新增。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: '占位店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'}],
      [{location_old: '别的写法', action: 'add', new_name: '占位店'}]
    );
    assert.equal(report.added, 0, '不得抢占已有主名');
    assert.equal(report.conflicts.length, 1, '应报告冲突');
    assert.equal(data.places.length, 1, '冲突时不得新增');
  }

  // 4b) add 抢占他人别名 → 冲突跳过。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: 'A店', aliases: 'B别名', lat: '30', lon: '120', valid: '24/01/01'}],
      [{location_old: 'x写法', action: 'add', new_name: 'B别名'}]
    );
    assert.equal(report.added, 0, '不得抢占已有别名');
    assert.equal(report.conflicts.length, 1);
    assert.equal(data.places.length, 1);
  }

  // 4c) rename 抢占他人主名 → 冲突跳过，源地点不变。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: 'A店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'},
       {location: 'B店', aliases: '', lat: '31', lon: '121', valid: '24/01/01'}],
      [{location_old: 'A店', action: 'rename', new_name: 'B店'}]
    );
    assert.equal(report.renamed, 0, '不得抢占其他主名');
    assert.equal(report.conflicts.length, 1);
    const a = data.byLoc('A店');
    assert.ok(a, '源地点不得被改名');
    assert.equal(a.aliases, '', '源地点别名不应变化');
    assert.ok(data.byLoc('B店'));
  }

  // 4d) rename 抢占他人别名 → 冲突跳过。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: 'A店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'},
       {location: 'B店', aliases: '别名B', lat: '31', lon: '121', valid: '24/01/01'}],
      [{location_old: 'A店', action: 'rename', new_name: '别名B'}]
    );
    assert.equal(report.renamed, 0, '不得抢占其他别名');
    assert.equal(report.conflicts.length, 1);
    assert.ok(data.byLoc('A店'));
    assert.ok(data.byLoc('B店'));
  }

  // 4e) alias 把他人主名当别名 → 冲突跳过，不得冒名。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: '甲店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'},
       {location: '乙店', aliases: '', lat: '31', lon: '121', valid: '24/01/01'}],
      [{location_old: '甲店', action: 'alias', new_name: '乙店'}]
    );
    assert.equal(report.aliased, 0, '不得把他人主名抢占为别名');
    assert.equal(report.conflicts.length, 1);
    assert.equal(data.byLoc('乙店').aliases, '', '目标地点别名不应变化');
  }

  // 4f) 歧义别名不可解析（两个地点共享同一别名）→ 不解析、不改动。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: '甲店', aliases: '共同简称', lat: '30', lon: '120', valid: '24/01/01'},
       {location: '乙店', aliases: '共同简称', lat: '31', lon: '121', valid: '24/01/01'}],
      [{location_old: '共同简称', action: 'rename', new_name: '新名'}]
    );
    assert.equal(report.renamed, 0, '歧义别名不得被解析');
    assert.equal(data.places.length, 2);
    assert.ok(!data.byLoc('新名'));
  }

  // 5) 兼容既有 keep / closed。
  {
    const {report, data} = await run(
      ['location', 'lat', 'lon', 'valid', 'aliases'],
      [{location: '保留店', aliases: '', lat: '', lon: '', valid: '23/01/01'},
       {location: '关闭店', aliases: '', lat: '30', lon: '120', valid: '23/01/01'}],
      [{location_old: '保留店', action: 'keep', lat: '31.5', lon: '121.5'},
       {location_old: '关闭店', action: 'closed'}]
    );
    assert.equal(report.kept, 1);
    assert.equal(report.closedn, 1);
    const k = data.byLoc('保留店');
    assert.equal(k.lat, '31.5');
    assert.equal(k.lon, '121.5');
    assert.match(k.valid, /^\d{2}\/\d{2}\/\d{2}$/);
    assert.equal(data.byLoc('关闭店').valid, 'no');
  }

  // 6) action=alias 幂等：重复写入同一别名不再叠加。
  {
    const placeFile = path.join(dir, `place-${++seq}.csv`);
    await fs.writeFile(placeFile, stringifyCSV({
      headers: ['location', 'lat', 'lon', 'valid', 'aliases'],
      places: [{location: '老店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'}]
    }), 'utf8');
    const first = await apply(placeFile, [{location_old: '老店别名', action: 'alias', new_name: '老店'}]);
    assert.equal(first.report.aliased, 1);
    const second = await apply(placeFile, [{location_old: '老店别名', action: 'alias', new_name: '老店'}]);
    assert.equal(second.report.aliased, 0, '重复别名不应再次写入');
    assert.equal(second.report.skipped, 1);
    assert.equal(second.data.byLoc('老店').aliases, '老店别名', '别名不得重复');
  }

  // 7) 无变更：空决策不写盘，原文保持不变。
  {
    const placeFile = path.join(dir, `place-${++seq}.csv`);
    const original = stringifyCSV({
      headers: ['location', 'lat', 'lon', 'valid', 'aliases'],
      places: [{location: '不变店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'}]
    });
    await fs.writeFile(placeFile, original, 'utf8');
    const {report, raw} = await apply(placeFile, []);
    assert.equal(report.wrote, false, '无变更时不应写盘');
    assert.equal(raw, original, '无变更时原文保持不变');
  }

  // 8) 并发冲突：加载后磁盘被外部修改，保存必须报冲突、非零退出并保留外部编辑。
  {
    const placeFile = path.join(dir, `place-${++seq}.csv`);
    const original = stringifyCSV({
      headers: ['location', 'lat', 'lon', 'valid', 'aliases'],
      places: [{location: '并发店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'}]
    });
    await fs.writeFile(placeFile, original, 'utf8');
    const snapshot = await loadPlacesSnapshot(placeFile);
    const external = stringifyCSV({
      headers: ['location', 'lat', 'lon', 'valid', 'aliases'],
      places: [
        {location: '并发店', aliases: '', lat: '30', lon: '120', valid: '25/02/02'},
        {location: '外部新增', aliases: '', lat: '31', lon: '121', valid: '25/02/02'}
      ]
    });
    await fs.writeFile(placeFile, external, 'utf8');
    snapshot.db.places[0].lat = '99';
    await assert.rejects(
      () => savePlaces(snapshot.db, placeFile, snapshot.version),
      error => error.code === 'PLACE_CONFLICT' && error.status === 409
    );
    const after = await fs.readFile(placeFile, 'utf8');
    assert.equal(after, external, '冲突时不得覆盖外部修改');
  }

  // 9) 重命名重试期间的外部修改：首轮 rename 失败后外部程序改写主库，下一次
  //    尝试紧前的原文校验必须报冲突，不再重试覆盖，清理自身临时文件并保留备份。
  {
    const renameDir = path.join(dir, `rename-${++seq}`);
    await fs.mkdir(renameDir, {recursive: true});
    const placeFile = path.join(renameDir, 'place.csv');
    const original = stringifyCSV({
      headers: ['location', 'lat', 'lon', 'valid', 'aliases'],
      places: [{location: '重试店', aliases: '', lat: '30', lon: '120', valid: '24/01/01'}]
    });
    await fs.writeFile(placeFile, original, 'utf8');
    const snapshot = await loadPlacesSnapshot(placeFile);
    const external = stringifyCSV({
      headers: ['location', 'lat', 'lon', 'valid', 'aliases'],
      places: [{location: '重试店', aliases: '', lat: '31', lon: '121', valid: '25/03/03'}]
    });
    const realRename = fs.rename;
    let attempts = 0;
    fs.rename = async (from, to) => {
      attempts++;
      if (attempts === 1) {
        // 模拟首轮替换失败，且失败窗口内外部程序改写了主库。
        await fs.writeFile(to, external, 'utf8');
        const error = new Error('simulated rename lock');
        error.code = 'EBUSY';
        throw error;
      }
      return realRename(from, to);
    };
    try {
      snapshot.db.places[0].lat = '99';
      await assert.rejects(
        () => savePlaces(snapshot.db, placeFile, snapshot.version),
        error => error.code === 'PLACE_CONFLICT'
      );
    } finally {
      fs.rename = realRename;
    }
    assert.equal(attempts, 1, '冲突后不得继续重试 rename');
    assert.equal(await fs.readFile(placeFile, 'utf8'), external, '外部修改被保留');
    assert.ok(!(await fs.readdir(renameDir)).some(name => name.endsWith('.tmp')), '冲突时清理自己的临时文件');
    const backups = await fs.readdir(path.join(renameDir, '.backups'));
    assert.ok(backups.some(name => name.startsWith('place.csv.') && name.endsWith('.bak')), '冲突时保留备份');
  }

  console.log(JSON.stringify({
    addWritesCalendarAlias: 'passed',
    addExtendsAliasesHeader: 'passed',
    renameKeepsOldPrimary: 'passed',
    renameByAliasKeepsOldPrimary: 'passed',
    aliasKeepsOtherFields: 'passed',
    conflictAddPrimary: 'passed',
    conflictAddAlias: 'passed',
    conflictRenamePrimary: 'passed',
    conflictRenameAlias: 'passed',
    conflictAliasImpersonation: 'passed',
    ambiguousAliasUnresolvable: 'passed',
    keepAndClosed: 'passed',
    aliasIdempotent: 'passed',
    noChangeSkipsWrite: 'passed',
    concurrentConflictPreserved: 'passed',
    retryValidationConflict: 'passed',
    testDataOnly: true
  }));
} finally {
  await fs.rm(dir, {recursive: true, force: true});
}
