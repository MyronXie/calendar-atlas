// 一次性迁移：从地点主库 place.csv 按列名移除 firstShown、lastShown。
// 默认只预览；只有显式 --write 才会备份并原子写回。
// 迁移只按列名删列，保留全部行序、其他字段与自定义列；重复表头或行宽异常直接拒绝，避免丢数据。
// 使用方式：
//   node tools/migrate-place-dates.mjs            预览（不改文件）
//   node tools/migrate-place-dates.mjs --write    备份后原子写回
// 数据目录沿用 server/atlas-data.mjs 的 ATLAS_DATA_DIR；读写复用 csv-store 与 atomic-file。
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {atlasDataDirectory} from '../server/atlas-data.mjs';
import {stringifyCSV} from '../server/csv-store.mjs';
import {backupText, atomicWrite} from '../server/atomic-file.mjs';

const DROP_COLUMNS = ['firstShown', 'lastShown'];
const REQUIRED_COLUMNS = ['location', 'lat', 'lon'];
const version = s => createHash('sha256').update(s).digest('hex');

// 与 lib/data-formats.js 的扫描规则一致，但保留每一行的原始列数，便于做行宽校验。
function tokenizeCSV(text) {
  let rows = [], row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted;
    } else if (c === ',' && !quoted) { row.push(value); value = ''; }
    else if (c === '\n' && !quoted) { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (quoted) throw Error('CSV 引号不完整');
  if (value !== '' || row.length) { row.push(value.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

// 纯函数：校验并生成迁移后的 CSV 文本，不触碰磁盘。
export function migrateText(raw) {
  if (typeof raw !== 'string' || raw === '') throw Error('place.csv 为空');
  const text = raw.replace(/^\uFEFF/, '');
  const rows = tokenizeCSV(text);
  if (!rows.length) throw Error('place.csv 为空');

  const headers = rows[0].map(h => h.trim());
  if (headers.some(h => !h)) throw Error('CSV 表头存在空白列名');
  const seen = new Set(), dup = new Set();
  for (const h of headers) { if (seen.has(h)) dup.add(h); else seen.add(h); }
  if (dup.size) throw Error('CSV 表头存在重复列：' + [...dup].join('、'));
  const missing = REQUIRED_COLUMNS.filter(k => !headers.includes(k));
  if (missing.length) throw Error('CSV 缺少必要列：' + missing.join('、'));

  const dataRows = rows.slice(1);
  dataRows.forEach((r, i) => {
    if (r.length !== headers.length) {
      throw Error(`第 ${i + 2} 行有 ${r.length} 列，表头有 ${headers.length} 列（行宽异常，拒绝迁移以免丢失数据）`);
    }
  });

  const remove = new Set(DROP_COLUMNS);
  const removedColumns = headers.filter(h => remove.has(h));
  const keepIndex = [];
  for (let i = 0; i < headers.length; i++) if (!remove.has(headers[i])) keepIndex.push(i);
  const keptHeaders = keepIndex.map(i => headers[i]);
  const places = dataRows.map(r => Object.fromEntries(keptHeaders.map((h, j) => [h, r[keepIndex[j]] ?? ''])));

  const changed = removedColumns.length > 0;
  const output = changed ? stringifyCSV({headers: keptHeaders, places}) : null;
  return {changed, version: version(raw), headers, keptHeaders, removedColumns, rowCount: dataRows.length, output};
}

// 读文件执行迁移；write=true 时校验版本、备份并原子写回。output 不对外返回。
export async function migrateFile(file, {write = false, expectedVersion} = {}) {
  const raw = await fs.readFile(file, 'utf8');
  const result = migrateText(raw);
  if (expectedVersion && expectedVersion !== result.version) {
    const e = Error('place.csv 版本与预期不一致，请重新读取后再迁移'); e.status = 409; throw e;
  }
  if (!write || !result.changed) {
    return {...result, output: undefined, wrote: false, file};
  }
  const backup = await backupText(file, raw);
  if (version(await fs.readFile(file, 'utf8')) !== result.version) {
    const e = Error('place.csv 在迁移期间被修改，请重新读取后再迁移'); e.status = 409; throw e;
  }
  await atomicWrite(file, result.output);
  return {...result, output: undefined, wrote: true, file, backup};
}

function placeFilePath() {
  return fileURLToPath(new URL('place.csv', atlasDataDirectory()));
}

async function main() {
  const argv = process.argv.slice(2);
  const write = argv.includes('--write');
  const idx = argv.indexOf('--expected');
  const expectedVersion = idx >= 0 ? argv[idx + 1] : undefined;
  if (idx >= 0 && !/^[a-f0-9]{64}$/.test(expectedVersion || '')) throw Error('--expected 缺少有效的 SHA-256 版本号');
  const file = placeFilePath();
  const r = await migrateFile(file, {write, expectedVersion});
  console.log(JSON.stringify({
    file,
    mode: write ? 'write' : 'preview',
    version: r.version,
    changed: r.changed,
    wrote: r.wrote,
    removedColumns: r.removedColumns,
    headers: r.headers,
    keptHeaders: r.keptHeaders,
    rows: r.rowCount,
    backup: r.backup || null
  }, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(e => { console.error(e.message || String(e)); process.exit(1); });
}
