// 把「新增地点行」稳定追加进 place.csv：用与应用一致的 compact 主名 + 唯一别名索引去重，
// 已收录的地点名或别名都算已存在（不会把别名当成新地点）；候选别名与既有地点冲突时明确报告并跳过。
// 补 type/labels，备份后复查磁盘原文、无冲突再原子写入。默认按传入顺序追加，不排序；firstShown/lastShown 不写入主库：
// 即使目标是仍带这两列的旧表，新行也留空，旧行已有值保持不变。候选行的 aliases 原样保留（原日历名差异写进别名）。
// 写入门槛：默认只合并 confirmed=yes 的行，--all 才忽略确认列。
// 用法：node tools/place-merge.mjs --rows temps/新增地点_最终_高德补全_261121.csv [--file atlas-data/place.csv] [--write] [--no-classify] [--all]
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseCSV, stringifyCSV} from '../lib/data-formats.js';
import {compact as norm} from '../lib/place-name.js';
import {splitLabels, inferPlaceType, inferPlaceLabels, placeTypes} from '../lib/place-categories.js';
import {backupText, atomicWrite} from '../server/atomic-file.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const DATE_FIELDS = new Set(['firstShown', 'lastShown', 'first_shown', 'last_shown']);
const CONFIRMED = new Set(['yes', 'y', '1', 'true']);

// 纯合并：就地追加到 db.places，返回统计与冲突清单。便于离线测试。
export function mergeInto(db, incoming, {all = false, classify = true} = {}) {
  const usable = all ? incoming : incoming.filter(r => CONFIRMED.has(String(r.confirmed ?? '').toLowerCase()));
  const unconfirmed = incoming.length - usable.length;
  const owners = new Map();
  const locationKeys = new Set();
  const addOwner = (k, row) => { if (!k) return; if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(row); };
  for (const p of db.places) {
    const lk = norm(p.location); if (lk) locationKeys.add(lk); addOwner(lk, p);
    for (const a of splitLabels(p.aliases)) addOwner(norm(a), p);
  }
  let added = 0, typed = 0, labeled = 0, skippedDuplicate = 0, skippedAlias = 0, skippedEmpty = 0;
  const conflicts = [];
  const ensureAliasesColumn = () => { if (!db.headers.includes('aliases')) db.headers.push('aliases'); };
  for (const row of usable) {
    const name = String(row.location || '').trim();
    const key = norm(name);
    if (!key) { skippedEmpty++; continue; }
    if (owners.has(key)) {
      // 主名已存在：命中既有 location 记为重复；命中既有 alias 说明该别名已被收录，不能当新地点。
      if (locationKeys.has(key)) skippedDuplicate++; else skippedAlias++;
      continue;
    }
    const clash = splitLabels(row.aliases).find(a => { const ak = norm(a); return ak && ak !== key && owners.has(ak); });
    if (clash) { conflicts.push({location: name, alias: clash, reason: '别名已被其他地点占用，已跳过'}); continue; }
    if (String(row.aliases || '').trim()) ensureAliasesColumn();
    const out = Object.fromEntries(db.headers.map(h => [h, DATE_FIELDS.has(h) ? '' : (row[h] ?? '')]));
    out.location = name;
    if (classify) {
      if (!out.type) { const t = inferPlaceType(out.location, out.address); if (t) { out.type = t; typed++; } }
      if (!out.labels) { const l = inferPlaceLabels(out.location, out.address).join('；') || placeTypes[out.type] || '其他'; out.labels = l; labeled++; }
    }
    db.places.push(out);
    addOwner(key, out); locationKeys.add(key);
    for (const a of splitLabels(out.aliases)) addOwner(norm(a), out);
    added++;
  }
  return {incoming: incoming.length, confirmed: usable.length, unconfirmed, added, skipped: skippedDuplicate + skippedAlias + skippedEmpty + conflicts.length, skippedDuplicate, skippedAlias, skippedEmpty, conflicts, typed, labeled, rowsAfter: db.places.length};
}

// 备份后复查磁盘原文再原子写入：若读取后文件已被改动则取消写入，避免覆盖他人修改。
export async function writeMergedPlace(file, raw, db) {
  await backupText(file, raw);
  const current = await fs.readFile(file, 'utf8');
  if (current !== raw) throw new Error('目标文件在读取后被修改，已取消写入以避免覆盖冲突（备份已保存）');
  await atomicWrite(file, stringifyCSV(db));
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const rowsArg = arg('--rows');
  if (!rowsArg) { console.error('need --rows <csv>'); process.exit(1); }
  const file = path.resolve(root, arg('--file', 'atlas-data/place.csv'));
  const rowsFile = path.resolve(root, rowsArg);
  const write = argv.includes('--write');
  const classify = !argv.includes('--no-classify');
  const all = argv.includes('--all');

  const raw = await fs.readFile(file, 'utf8');
  const db = parseCSV(raw);
  const incoming = parseCSV(await fs.readFile(rowsFile, 'utf8')).places;
  const stats = mergeInto(db, incoming, {all, classify});
  if (write && stats.added > 0) { await writeMergedPlace(file, raw, db); }
  console.log(JSON.stringify({file, write, ...stats}, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main().catch(e => { console.error(e); process.exit(1); });
