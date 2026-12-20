// 合成离线测试：地点同步/筛选/合并的别名一致性。
// 全部使用虚构数据，不联网、不读取真实 atlas-data，不提交任何写入。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compact} from '../lib/place-name.js';
import {placeDateRanges} from '../lib/place-dates.js';
import {buildLookup, classifyToken} from '../tools/place-sync.mjs';
import {screenDecisions} from '../tools/place-screen.mjs';
import {mergeInto, writeMergedPlace} from '../tools/place-merge.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

// 1) 唯一别名索引：别名可命中已收录地点；歧义别名被移除并报告为冲突；与地点同名的别名归地点。
{
  const rows = [
    {location: '上海大悦城', aliases: '上海静安大悦城；静安大悦城'},
    {location: '测试公园甲', aliases: '公园旧称'},
    {location: '店A', aliases: '共用别名'},
    {location: '店B', aliases: '共用别名'},
    {location: '同名地点', aliases: ''},
    {location: '别处', aliases: '同名地点'},
  ];
  const {index, conflicts} = buildLookup(rows);
  assert.equal(index.get(compact('上海静安大悦城')).location, '上海大悦城', '已收录别名应命中同一地点');
  assert.ok(!conflicts.has(compact('上海静安大悦城')), '唯一别名不应算冲突');
  assert.ok(!index.has(compact('共用别名')), '歧义别名应从唯一索引移除');
  assert.ok(conflicts.has(compact('共用别名')), '歧义别名应报告冲突');
  assert.equal(index.get(compact('同名地点')).location, '同名地点', '与地点同名的别名应归地点而非冲突');
  assert.ok(!conflicts.has(compact('同名地点')), '地点名优先，不算冲突');
}

// 2) 候选判定：只有 compact 完全一致才自动候选；品牌/分店相似或模糊包含一律进人工。
{
  const raw = '上海 静安大悦城（北区）';
  const exact = classifyToken({name: raw}, [{src: 'baidu', name: '上海静安大悦城(北区)', lat: 31.1, lon: 121.2, address: '南京西路', adcode: '310106'}], {HIGH: 0.9, LOW: 0.6});
  assert.equal(exact.bucket, 'candidate', '规范名一致应为候选');
  assert.equal(exact.row.new_name, '上海静安大悦城(北区)', '候选 location 用查询确认的地点名');
  assert.equal(exact.row.location_old, raw, '原日历名保留给别名');
  assert.equal(exact.row.matched_by, 'exact');

  const brand = classifyToken({name: '星巴克(人民广场店)'}, [{src: 'baidu', name: '星巴克(陆家嘴店)', lat: 31.2, lon: 121.5}], {HIGH: 0.9, LOW: 0.6});
  assert.equal(brand.bucket, 'manual', '同品牌不同分店不得自动候选');
  assert.match(brand.row.reason, /分店/, '应标明分店不同');

  const fuzzy = classifyToken({name: '大悦城'}, [{src: 'amap', name: '上海静安大悦城', lat: 31.1, lon: 121.2}], {HIGH: 0.9, LOW: 0.6});
  assert.equal(fuzzy.bucket, 'manual', '模糊包含（品牌子串）不得自动候选');

  const weak = classifyToken({name: '某地'}, [{src: 'baidu', name: '完全不同的地方', lat: 1, lon: 1}], {HIGH: 0.9, LOW: 0.6});
  assert.equal(weak.bucket, 'manual', '不相似应为人工');
  assert.match(weak.row.reason, /未匹配|低置信/);
}

// 3) 筛选：候选 location 用查询名，原日历名差异进 aliases；keepOriginal/accept 覆盖保留差异。
{
  const dec = [
    {location_old: '上海 静安大悦城（北区）', new_name: '上海静安大悦城(北区)', lat: 31.1, lon: 121.2, address: '南京西路', adcode: '310106', sim: '1.00', confidence: 'exact', source: 'baidu', action: 'add'},
    {location_old: '老名字', new_name: '新官方名', lat: 31.3, lon: 121.4, sim: '0.80', confidence: 'high', source: 'baidu', action: 'rename'},
    {location_old: '本地旧称', new_name: '官方名', lat: 31.5, lon: 121.6, sim: '0.80', confidence: 'high', source: 'baidu', action: 'rename'},
  ];
  const {candidates, rejected} = screenDecisions(dec, {overrides: {accept: [], reject: [], keepOriginal: ['本地旧称']}, ranges: new Map(), HIGH: 0.9, today: '26/01/01'});
  const exactRow = candidates.find(c => c.location === '上海静安大悦城(北区)');
  assert.ok(exactRow, '精确候选应保留查询地点名作 location');
  assert.equal(exactRow.aliases, '上海 静安大悦城（北区）', '原日历名差异应写入 aliases');
  assert.equal(exactRow.confirmed, 'no', '候选默认未确认');
  const officialRow = candidates.find(c => c.location === '新官方名');
  assert.ok(officialRow); assert.equal(officialRow.aliases, '老名字');
  const keepRow = candidates.find(c => c.location === '本地旧称');
  assert.ok(keepRow); assert.equal(keepRow.aliases, '官方名', 'keepOriginal 时官方名作别名');
  assert.equal(rejected.length, 0);
}

// 4) 合并：别名不当新地点、别名冲突跳过、保留 aliases、旧字段兼容、确认门槛。
{
  const db = {
    headers: ['location', 'aliases', 'address', 'adcode', 'lat', 'lon', 'valid', 'type', 'labels'],
    places: [{location: '上海大悦城', aliases: '上海静安大悦城', address: '', adcode: '', lat: '31.1', lon: '121.2', valid: '', type: 'shop', labels: '商场'}],
  };
  const incoming = [
    {confirmed: 'yes', location: '上海大悦城', aliases: ''},                        // 主名重复
    {confirmed: 'yes', location: '上海静安大悦城', aliases: ''},                    // 命中已收录别名 → 跳过
    {confirmed: 'yes', location: '新店甲', aliases: '上海大悦城'},                   // 别名冲突 → 报告跳过
    {confirmed: 'no', location: '未确认店', aliases: ''},                           // 未确认 → 不合并
    {confirmed: 'yes', location: '上海静安大悦城(北区)', aliases: '上海 静安大悦城（北区）', lat: '31.11', lon: '121.21', address: '南京西路', type: '', labels: ''}, // 正常新增
  ];
  const stats = mergeInto(db, incoming, {classify: false});
  assert.equal(stats.unconfirmed, 1, '未确认行不计入可合并');
  assert.equal(stats.added, 1, '只新增一条');
  assert.equal(stats.skippedDuplicate, 1, '主名重复跳过');
  assert.equal(stats.skippedAlias, 1, '已收录别名不得当作新地点');
  assert.equal(stats.conflicts.length, 1, '别名冲突应报告');
  assert.equal(stats.conflicts[0].location, '新店甲');
  const added = db.places.find(p => p.location === '上海静安大悦城(北区)');
  assert.ok(added, '新地点应写入');
  assert.equal(added.aliases, '上海 静安大悦城（北区）', '合并时保留 aliases');
  assert.ok(!db.places.some(p => p.location === '未确认店'), '未确认行不得写入');
}

// 5) 旧表兼容：带 firstShown/lastShown 的旧主库，新行日期留空、旧行原值不变。
{
  const dbOld = {
    headers: ['location', 'aliases', 'firstShown', 'lastShown', 'type', 'labels'],
    places: [{location: '旧地点', aliases: '', firstShown: '20/01/01', lastShown: '20/02/02', type: 'out', labels: '户外'}],
  };
  mergeInto(dbOld, [{confirmed: 'yes', location: '新地点', aliases: '别名新', firstShown: '24/01/01', lastShown: '24/02/02'}], {classify: false});
  const newRow = dbOld.places.find(p => p.location === '新地点');
  assert.equal(newRow.firstShown, '', '新行 firstShown 不写入旧表');
  assert.equal(newRow.lastShown, '', '新行 lastShown 不写入旧表');
  assert.equal(newRow.aliases, '别名新');
  assert.equal(dbOld.places.find(p => p.location === '旧地点').firstShown, '20/01/01', '旧行日期保持不变');
}

// 5b) 旧表缺 aliases 表头时自动扩展，保证原日历名别名不丢失。
{
  const dbNoAlias = {headers: ['location', 'lat', 'lon', 'valid'], places: [{location: '老店', lat: '30', lon: '120', valid: '24/01/01'}]};
  mergeInto(dbNoAlias, [{confirmed: 'yes', location: '新店', aliases: '别名旧'}], {classify: false});
  assert.ok(dbNoAlias.headers.includes('aliases'), '缺 aliases 表头时应扩展');
  assert.equal(dbNoAlias.places.find(p => p.location === '新店').aliases, '别名旧', '原日历名别名应保留');
}

// 5c) 旧表缺 aliases 表头且无别名可写时，不得凭空补列。
{
  const dbNoAlias2 = {headers: ['location', 'lat', 'lon', 'valid'], places: [{location: '老店', lat: '30', lon: '120', valid: '24/01/01'}]};
  mergeInto(dbNoAlias2, [{confirmed: 'yes', location: '无别名新店'}], {classify: false});
  assert.ok(!dbNoAlias2.headers.includes('aliases'), '没有别名可写时不应新增 aliases 列');
  assert.ok(dbNoAlias2.places.some(p => p.location === '无别名新店'));
}

// 6) 端到端离线：place-screen CLI 只读 ICS 不改动，候选默认未确认，merge 预览遵守确认门槛。
{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-alias-sync-'));
  try {
    const ics = path.join(dir, 'calendar.ics');
    const dec = path.join(dir, 'decisions.csv');
    const ov = path.join(dir, 'overrides.json');
    const out = path.join(dir, 'candidates.csv');
    const rej = path.join(dir, 'rejected.csv');
    const place = path.join(dir, 'place.csv');
    const icsText = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calendar Atlas//Synthetic alias sync//EN',
      'BEGIN:VEVENT', 'UID:synthetic-alias-1@example.invalid', 'DTSTAMP:20260101T000000Z',
      'DTSTART:20260101T100000Z', 'SUMMARY:合成记录', 'LOCATION:合成地点',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
    await fs.writeFile(ics, icsText);
    await fs.writeFile(ov, JSON.stringify({accept: [], reject: [], keepOriginal: []}));
    await fs.writeFile(dec, 'location_old,action,new_name,lat,lon,adcode,address,sim,confidence,source,matched_by,note\r\n' +
      '合成地点,add,合成地点,31.0,121.0,310000,合成地址,1.00,exact,baidu,exact,精确同名\r\n');
    await fs.copyFile(path.join(repoRoot, 'tests', 'fixtures', 'place.csv'), place);

    const before = await fs.readFile(ics, 'utf8');
    const screen = spawnSync(process.execPath, [path.join(repoRoot, 'tools', 'place-screen.mjs'),
      '--decisions', dec, '--ics', ics, '--overrides', ov, '--out', out, '--rejected', rej], {encoding: 'utf8'});
    assert.equal(screen.status, 0, 'place-screen 应成功：' + (screen.stderr || screen.stdout));
    assert.equal(await fs.readFile(ics, 'utf8'), before, 'ICS 不得被修改');
    const cand = await fs.readFile(out, 'utf8');
    assert.ok(cand.includes('合成地点') && cand.includes('confirmed'), '候选表应生成且带 confirmed 列');
    assert.ok(/\r?\nno,/.test(cand), '候选默认 confirmed=no');

    const preview = spawnSync(process.execPath, [path.join(repoRoot, 'tools', 'place-merge.mjs'),
      '--rows', out, '--file', place], {encoding: 'utf8'});
    assert.equal(preview.status, 0, 'place-merge 预览应成功：' + (preview.stderr || preview.stdout));
    const stats = JSON.parse(preview.stdout);
    assert.equal(stats.added, 0, '未确认候选不得合并');
    assert.equal(stats.unconfirmed, 1, '候选默认未确认应被门槛挡住');
    assert.equal(await fs.readFile(ics, 'utf8'), before, 'ICS 始终不被修改');
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
}

// 7) 写盘防冲突：备份后复查磁盘原文；读取后被改动则取消写入并保留备份。
{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-alias-write-'));
  try {
    const file = path.join(dir, 'place.csv');
    const original = 'location,aliases,lat,lon\r\n老店,,30,120\r\n';
    await fs.writeFile(file, original);
    const db = {headers: ['location', 'aliases', 'lat', 'lon'], places: [{location: '老店', aliases: '', lat: '30', lon: '120'}, {location: '新店', aliases: '', lat: '31', lon: '121'}]};
    // 文件未被改动：正常写入并生成备份。
    await writeMergedPlace(file, original, db);
    assert.ok((await fs.readFile(file, 'utf8')).includes('新店'), '无冲突时应写入');
    const baks = await fs.readdir(path.join(dir, '.backups'));
    assert.equal(baks.length, 1, '写入前应生成备份');
    // 磁盘原文与读取时不一致：取消写入，文件保持当前内容。
    const stale = await fs.readFile(file, 'utf8');
    await fs.writeFile(file, 'location,aliases,lat,lon\r\n被人改过,,30,120\r\n');
    const changed = await fs.readFile(file, 'utf8');
    await assert.rejects(() => writeMergedPlace(file, stale, db), /读取后被修改|冲突/, '原文被改动时应拒绝覆盖');
    assert.equal(await fs.readFile(file, 'utf8'), changed, '拒绝写入时不得改动文件');
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
}

console.log('Place alias sync/merge offline test: passed');
