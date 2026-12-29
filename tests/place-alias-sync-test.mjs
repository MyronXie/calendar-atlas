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
import {normalizePartnerAliases, partnerResolveMap, mergePartnerAliases, removePartnerAlias, normalizePlaceUpdate} from '../lib/aliases.js';
import {readConfig, saveConfig} from '../server/config-store.mjs';
import {readPlaces, updatePlaces} from '../server/csv-store.mjs';
import {parseCalendarData, expand, setPartnerResolver} from '../lib/core.js';
import {criterion, matchesCriterionText, matchesFilters, searchCriterion} from '../lib/filters.js';
import {occurrenceCounts} from '../lib/travel.js';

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

// 8) 同伴别名校验：拒绝歧义、一名多主、循环、静默覆盖；未确认时 Alice/alice 独立。
{
 assert.deepEqual(normalizePartnerAliases({}), {});
 assert.throws(() => normalizePartnerAliases({A: ['A']}), /自身别名/, 'self alias is rejected');
 assert.throws(() => normalizePartnerAliases({A: ['shared'], B: ['shared']}), /同时指向/, 'one alias to many primaries is rejected');
 assert.throws(() => normalizePartnerAliases({A: ['B'], B: ['C']}), /同时是独立主名|循环/, 'alias colliding with a primary is rejected');
 assert.throws(() => normalizePartnerAliases({A: ['B'], B: ['A']}), /同时是独立主名|循环/, 'alias cycle is rejected');
 const merged = mergePartnerAliases({}, 'Alice', 'alice');
 assert.deepEqual(merged, {Alice: ['alice']});
 const resolved = partnerResolveMap(merged);
 assert.equal(resolved.get('Alice'), 'Alice');
 assert.equal(resolved.get('alice'), 'Alice');
 assert.throws(() => mergePartnerAliases(merged, 'alice', 'Alice'), /循环|冲突/, 'reverse merge cycle is rejected');
 assert.throws(() => mergePartnerAliases({Alice: ['x']}, 'Bob', 'x'), /已指向/, 'alias owned by another primary is rejected');
 assert.deepEqual(removePartnerAlias(merged, 'Alice', 'alice'), {}, 'removing alias restores independent names');
 assert.throws(() => removePartnerAlias(merged, 'Alice', 'missing'), /不存在/);
}

// 9) 配置持久化往返：保留黑名单、照片排除和其他配置；版本冲突不静默覆盖。
{
 const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-partner-config-'));
 try {
  const file = path.join(dir, 'config.json');
  const original = {
   version: 2,
   filters: {blacklist: [{type: 'event', enabled: '1', match_type: 'contains', value: '合成规则', reason: '测试'}]},
   photos: {exclusions: [{latMin: 31, latMax: 32, lonMin: 121, lonMax: 122, name: '合成区域'}]},
  };
  await fs.writeFile(file, JSON.stringify(original, null, 2) + '\n');
  const loaded = await readConfig(dir);
  assert.deepEqual(loaded.partnerAliases, {}, 'old config without partners aliases remains compatible');
  const saved = await saveConfig(dir, {
   version: loaded.version,
   blacklist: loaded.blacklist,
   partnerAliases: {Alice: ['alice', 'Alicia']},
  });
  assert.deepEqual(saved.partnerAliases, {Alice: ['alice', 'Alicia']});
  assert.deepEqual(saved.photoExclusions, original.photos.exclusions, 'photo exclusions are preserved');
  assert.equal(saved.blacklist.length, 1, 'blacklist is preserved');
  const raw = await fs.readFile(file, 'utf8');
  assert.match(raw, /"partners":\s*\{\s*"aliases"/, 'partner aliases persisted in config');
  const reloaded = await readConfig(dir);
  assert.deepEqual(reloaded.partnerAliases, {Alice: ['alice', 'Alicia']});
  await assert.rejects(() => saveConfig(dir, {version: loaded.version, blacklist: loaded.blacklist, partnerAliases: {}}), error => error.status === 409, 'stale config version is rejected');
  assert.deepEqual((await readConfig(dir)).partnerAliases, {Alice: ['alice', 'Alicia']}, 'conflict leaves persisted aliases untouched');
  await assert.rejects(() => saveConfig(dir, {version: reloaded.version, blacklist: loaded.blacklist, partnerAliases: {A: ['x'], B: ['x']}}), /同时指向/, 'conflicting aliases are rejected before writing');
  assert.deepEqual((await readConfig(dir)).partnerAliases, {Alice: ['alice', 'Alicia']}, 'rejected save leaves file unchanged');
  const removed = await saveConfig(dir, {version: reloaded.version, blacklist: loaded.blacklist, partnerAliases: {}});
  assert.deepEqual(removed.partnerAliases, {}, 'removing all aliases persists and restores independence');
  assert.deepEqual(removed.photoExclusions, original.photos.exclusions);
 } finally {
  await fs.rm(dir, {recursive: true, force: true});
 }
}

// 10) 地点主名更正与别名增删：保留坐标和旧主名，冲突可见，版本失效不改写。
{
 const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-place-rename-'));
 try {
  const file = path.join(dir, 'place.csv');
  await fs.writeFile(file, 'location,address,lat,lon,valid,aliases\r\n旧店名,合成路,31.2,121.4,,旧别名\r\n别处,另一路,31.3,121.5,,共同别名\r\n');
  const initial = await readPlaces(file);
  const beforeBytes = await fs.readFile(file, 'utf8');
  await assert.rejects(() => updatePlaces(file, initial.version, [{location: '新店名', original_location: '旧店名', aliases: '共同别名'}]), /同时指向/, 'alias already owned by another place is rejected');
  await assert.rejects(() => updatePlaces(file, initial.version, [{location: '新店名', original_location: '旧店名', aliases: '别处'}]), /主名相同/, 'alias equal to another primary is rejected');
  await assert.rejects(() => updatePlaces(file, initial.version, [{location: '旧店名', original_location: '旧店名', aliases: '旧店名'}]), /别名不能与地点主名相同/, 'self alias is rejected');
  await assert.rejects(() => updatePlaces(file, initial.version, [{location: '别处', original_location: '旧店名'}]), /主名冲突/, 'rename onto another primary is rejected');
  assert.equal(await fs.readFile(file, 'utf8'), beforeBytes, 'rejected place changes do not touch the CSV');
  const renamed = await updatePlaces(file, initial.version, [{location: '新店名', original_location: '旧店名', aliases: '旧别名', lat: '31.2', lon: '121.4', address: '合成路'}]);
  const row = renamed.places.find(place => place.location === '新店名');
  assert.ok(row, 'place primary name changed');
  assert.equal(row.lat, '31.2');
  assert.equal(row.lon, '121.4');
  assert.equal(row.address, '合成路');
  assert.ok(row.aliases.split(/[;；]/).includes('旧店名'), 'old primary name is preserved as alias');
  assert.ok(row.aliases.split(/[;；]/).includes('旧别名'), 'existing alias remains');
  assert.ok(!renamed.places.some(place => place.location === '旧店名'), 'old primary row is gone');
  const edited = await updatePlaces(file, renamed.version, [{location: '新店名', original_location: '新店名', aliases: ''}]);
  const noAlias = edited.places.find(place => place.location === '新店名');
  assert.equal(noAlias.aliases, '', 'aliases can be removed');
  assert.equal(noAlias.lat, '31.2', 'coordinates remain after alias edits');
  assert.equal(noAlias.lon, '121.4');
  await assert.rejects(() => updatePlaces(file, renamed.version, [{location: '新店名', original_location: '新店名', aliases: '旧店名'}]), error => error.status === 409, 'stale CSV version is rejected');
  const finalRow = (await readPlaces(file)).places.find(place => place.location === '新店名');
  assert.equal(finalRow.lat, '31.2');
  assert.equal(finalRow.lon, '121.4');
 } finally {
  await fs.rm(dir, {recursive: true, force: true});
 }
}

// 11) 同伴合并后计数、筛选和搜索同口径；撤销后恢复独立，未确认不合并。
{
 const calendar = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:p-alice', 'DTSTART:20260101T100000Z', 'DTEND:20260101T110000Z', 'SUMMARY:记录一', 'DESCRIPTION:Partner: Alice', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:p-lower', 'DTSTART:20260102T100000Z', 'DTEND:20260102T110000Z', 'SUMMARY:记录二', 'DESCRIPTION:Partner: alice', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:p-other', 'DTSTART:20260103T100000Z', 'DTEND:20260103T110000Z', 'SUMMARY:记录三', 'DESCRIPTION:Partner: 小明', 'END:VEVENT',
  'END:VCALENDAR',
 ].join('\r\n');
 const parsed = parseCalendarData(calendar);
 const range = [new Date(2026, 0, 1), new Date(2026, 0, 5)];
 let events = expand(parsed.events, ...range).events;
 const countPartners = list => Object.fromEntries(occurrenceCounts(list, event => event.partners, false));
 assert.deepEqual(countPartners(events), {Alice: 1, alice: 1, 小明: 1}, 'unconfirmed Alice/alice stay independent');
 const unconfirmedSearch = searchCriterion('person', 'Alice', events);
 assert.equal(unconfirmedSearch.folded, true, 'free search still folds unconfirmed case variants');
 assert.ok(events.filter(event => matchesFilters(event, [unconfirmedSearch])).length === 2);
 try {
  const aliases = {Alice: ['alice'], Alicia: ['小明']};
  const resolve = partnerResolveMap(aliases);
  setPartnerResolver(name => resolve.get(name) || name);
  events = expand(parsed.events, ...range).events;
  assert.deepEqual(countPartners(events), {Alice: 2, Alicia: 1}, 'confirmed alias combines counts in one instance');
  const lower = events.find(event => event.uid === 'p-lower');
  assert.deepEqual(lower.partners, ['Alice']);
  assert.deepEqual(lower.partnerOrigins, ['alice'], 'original names are retained for search');
  const filtered = events.filter(event => matchesFilters(event, [criterion('person', 'Alice')]));
  assert.equal(filtered.length, 2, 'partner ranking/detail/filter use the same merged identity');
  const nicknameSearch = searchCriterion('person', 'alice', events);
  assert.equal(nicknameSearch.value, 'Alice');
  assert.equal(events.filter(event => matchesFilters(event, [nicknameSearch])).length, 2, 'search by original alias finds the merged partner');
  assert.ok(matchesCriterionText(searchCriterion('person', 'alice', events), 'person', 'Alice'));
 } finally {
  setPartnerResolver(null);
 }
 events = expand(parsed.events, ...range).events;
 assert.deepEqual(countPartners(events), {Alice: 1, alice: 1, 小明: 1}, 'unmerging restores independent counts on next expansion');
}

console.log('Place alias sync/merge offline test: passed');
