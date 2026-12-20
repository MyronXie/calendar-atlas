// Flow: 读取更新后的日历地点 → 按 config 黑名单过滤 → 用与应用一致的 compact 主名 +
// 唯一别名索引（lib/place-categories.placeIndex）精确匹配 place.csv → 未命中先百度（免费），
// 百度无精确同名/低置信再高德（可用 --no-amap、--max-amap 控制额度）。
// 只有规范名（compact）完全一致的地点才自动进入候选；品牌相似、分店不同或其它模糊结果一律进入
// 人工匹配，避免模糊匹配自动合并或仅凭品牌判定为同店。候选 location 用查询确认到的地点名，原日历
// 名若有差异则作为 alias 交给 place-screen/place-merge 写入 aliases。主库中歧义的别名明确报告并跳过。
// 产出：报告 MD、候选决策 CSV（需人工确认）、人工匹配清单 CSV、别名冲突清单 CSV。
// 用法：node tools/place-sync.mjs [--no-amap] [--max-amap 20] [--high 0.90] [--low 0.60]
import fs from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import ICAL from '../vendor/ical.min.js';
import {details} from '../lib/core.js';
import {compact} from '../lib/place-name.js';
import {placeIndex, splitLabels} from '../lib/place-categories.js';
import {coreSim, amapText, baiduText, loadPlaces, todayStr, rootURL} from './place-common.mjs';
import {readConfig} from '../server/config-store.mjs';
import {applyRules} from '../lib/organize.js';
import {stringifyCSV} from '../server/csv-store.mjs';

// 与应用一致的地点索引：compact 主名 + 唯一别名索引。placeIndex 会把歧义别名从索引中移除，
// 这里额外返回这些冲突别名，供同步时明确报告并跳过（不当作新地点，也不臆测归属）。
export function buildLookup(rows) {
  const index = placeIndex(rows, compact);
  const owners = new Map();
  const add = (k, row) => { if (!k) return; if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(row); };
  for (const p of rows) { add(compact(p.location), p); for (const a of splitLabels(p.aliases)) add(compact(a), p); }
  const locationKeys = new Set(rows.map(p => compact(p.location)).filter(Boolean));
  const conflicts = new Set();
  for (const [k, set] of owners) { if (!k || locationKeys.has(k)) continue; if (set.size > 1) conflicts.add(k); }
  return {index, conflicts};
}

const coreName = s => compact(String(s).split(/[（(]/)[0]);
const branchOf = s => { const m = String(s).match(/[（(]([^）)]+)[）)]\s*$/); return m ? compact(m[1]) : ''; };
function sameBrandDifferentBranch(a, b) {
  const ca = coreName(a), cb = coreName(b);
  if (!ca || ca !== cb) return false;
  const ba = branchOf(a), bb = branchOf(b);
  return !!ba && !!bb && ba !== bb;
}

function candidateRow(c, o) {
  return { location_old: o.name, action: 'add', new_name: c.name, lat: (+c.lat).toFixed(6), lon: (+c.lon).toFixed(6), adcode: c.adcode || '', address: c.address || '', sim: '1.00', confidence: 'exact', source: c.src || '', matched_by: 'exact', note: '精确同名，按查询地点名入库' };
}
function manualRow(o, best, sim, reason, alt) {
  return { calendar_name: o.name, best_name: best ? best.name : '', address: best ? (best.address || '') : '', adcode: best ? (best.adcode || '') : '', lat: best ? (best.lat ?? '') : '', lon: best ? (best.lon ?? '') : '', sim: best ? sim.toFixed(2) : '', source: best ? (best.src || '') : '', reason, alternatives: alt };
}

// 纯判定：只把 compact 完全一致视为自动候选；其余（含品牌/分店相似、模糊包含）进人工，
// 绝不自动合并。返回 {bucket:'candidate'|'manual', row}。
export function classifyToken(o, cands, { HIGH = 0.90, LOW = 0.60 } = {}) {
  const n = compact(o.name);
  const list = (cands || []).filter(c => c && c.name && Number.isFinite(+c.lat) && Number.isFinite(+c.lon));
  const exact = list.find(c => compact(c.name) === n);
  if (exact) return { bucket: 'candidate', row: candidateRow(exact, o) };
  const scored = list.map(c => ({ c, sim: coreSim(o.name, c.name) })).sort((a, b) => b.sim - a.sim);
  const best = scored[0] || null;
  const alt = list.map(c => `${c.name}@${c.src || ''}`).slice(0, 3).join(' | ');
  if (best && best.sim >= HIGH) {
    const reason = `疑似同店(${best.sim.toFixed(2)})，需人工确认` + (sameBrandDifferentBranch(o.name, best.c.name) ? '；仅品牌相同、分店不同' : '');
    return { bucket: 'manual', row: manualRow(o, best.c, best.sim, reason, alt) };
  }
  if (best && best.sim >= LOW) return { bucket: 'manual', row: manualRow(o, best.c, best.sim, `低置信(${best.sim.toFixed(2)})`, alt) };
  return { bucket: 'manual', row: manualRow(o, best ? best.c : null, best ? best.sim : 0, '未匹配', alt) };
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const HIGH = Number(arg('--high', '0.90'));
  const LOW = Number(arg('--low', '0.60'));
  const MAX_AMAP = Number(arg('--max-amap', '999999'));
  const NO_AMAP = argv.includes('--no-amap');
  const key = todayStr().replace(/\//g, '');
  const OUT = arg('--out', `temps/日历地点同步报告_${key}.md`);
  const DEC = arg('--decisions', `temps/日历地点同步_候选_${key}.csv`);
  const MANUAL = arg('--manual', `temps/地点待人工匹配_${key}.csv`);
  const CONFLICT = arg('--conflicts', `temps/地点别名冲突_${key}.csv`);
  const icsFile = arg('--ics');
  const {atlasDataDirectory} = await import('../server/atlas-data.mjs');
  const calendar = icsFile ? new URL(icsFile, rootURL) : new URL('calendar.ics', atlasDataDirectory());
  const comp = new ICAL.Component(ICAL.parse(await fs.readFile(calendar, 'utf8')));
  try { for (const z of comp.getAllSubcomponents('vtimezone')) { const tz = new ICAL.Timezone(z); ICAL.TimezoneService.register(tz.tzid, tz); } } catch { }

  const tokens = new Map();
  for (const c of comp.getAllSubcomponents('vevent')) {
    let e; try { e = new ICAL.Event(c); } catch { continue; }
    const s = e.startDate; if (!s) continue; const k = s.year * 10000 + s.month * 100 + s.day;
    let det; try { det = details(e); } catch { continue; }
    for (const t of det.places) { const n = compact(t); if (!n) continue; const o = tokens.get(n) || { name: t, first: k, last: k, count: 0 }; o.first = Math.min(o.first, k); o.last = Math.max(o.last, k); o.count++; tokens.set(n, o); }
  }
  // 按 config 的事件/地点黑名单过滤
  {
    const cfg = await readConfig(fileURLToPath(atlasDataDirectory()));
    const eventsForRules = [];
    for (const c of comp.getAllSubcomponents('vevent')) {
      try { const e = new ICAL.Event(c); const det = details(e); eventsForRules.push({...det, start: e.startDate?.toJSDate() || new Date(0), uid: e.uid}); } catch { }
    }
    const allowed = new Set(applyRules(eventsForRules, cfg, true).events.flatMap(e => e.places.map(compact)));
    for (const n of [...tokens.keys()]) if (!allowed.has(n)) tokens.delete(n);
  }

  const db = await loadPlaces();
  const {index, conflicts} = buildLookup(db.places);

  const direct = [], candidates = [], manual = [], conflictRows = [];
  let amapCalls = 0, amapSkipped = 0;
  for (const [n, o] of tokens) {
    if (index.has(n)) { direct.push(o); continue; }
    if (conflicts.has(n)) { conflictRows.push({calendar_name: o.name, reason: '主库别名冲突：同一别名对应多个地点，已跳过'}); continue; }
    // 1) 百度优先（免费）
    let cands = [...(await baiduText(o.name, 0))];
    if (!cands.length) cands = [...(await baiduText(o.name, 289))];
    const hasExact = cands.some(c => compact(c.name) === n);
    const baiduBestSim = cands.reduce((m, c) => Math.max(m, coreSim(o.name, c.name)), 0);
    // 2) 百度无精确同名且置信不足时，才用高德兜底
    if (!hasExact && baiduBestSim < HIGH) {
      if (NO_AMAP || amapCalls >= MAX_AMAP) { amapSkipped++; }
      else {
        try { const more = await amapText(o.name); amapCalls++; if (more.length) cands.push(...more); }
        catch { amapCalls++; }
      }
    }
    const decision = classifyToken(o, cands, {HIGH, LOW});
    if (decision.bucket === 'candidate') candidates.push(decision.row);
    else manual.push(decision.row);
  }

  const md = [
    `# 日历地点同步报告（${todayStr()}）`, '',
    `已按 config.json 事件/地点黑名单过滤。去重地点 ${tokens.size}；直接命中 ${direct.length}；候选 ${candidates.length}（均为精确同名）；待人工 ${manual.length}；别名冲突 ${conflictRows.length}。`,
    `检索顺序：百度优先；百度无精确同名且相似度 < ${HIGH} 时才用高德。本轮高德调用 ${amapCalls} 次${amapSkipped ? `，跳过 ${amapSkipped} 个` : ''}。`,
    `候选门槛：仅 compact 主名完全一致才自动入候选；品牌相似/分店不同/模糊结果一律进人工匹配，不自动合并。`, '',
    '## 一、候选项（需逐条确认后才可加入 place.csv）', '',
  ];
  for (const c of candidates) md.push(`- **${c.location_old}** → \`${c.new_name}\`（${c.source}/${c.confidence}/${c.sim} ${c.lat},${c.lon} adcode ${c.adcode || '—'}）`);
  md.push('', '## 二、待人工匹配（低置信或未匹配，含品牌相似项）', '');
  for (const m of manual) md.push(`- **${m.calendar_name}**（${m.reason}${m.best_name ? `；最佳：${m.best_name}@${m.source}` : ''}）候选：${m.alternatives || '无'}`);
  md.push('', '## 三、别名冲突（已跳过，未加入候选）', '');
  for (const c of conflictRows) md.push(`- **${c.calendar_name}**：${c.reason}`);
  await fs.writeFile(new URL(OUT, rootURL), md.join('\n'));

  await fs.writeFile(new URL(DEC, rootURL), stringifyCSV({
    headers: ['location_old', 'action', 'new_name', 'lat', 'lon', 'adcode', 'address', 'sim', 'confidence', 'source', 'matched_by', 'note'],
    places: candidates,
  }));
  await fs.writeFile(new URL(MANUAL, rootURL), stringifyCSV({
    headers: ['calendar_name', 'best_name', 'address', 'adcode', 'lat', 'lon', 'sim', 'source', 'reason', 'alternatives'],
    places: manual,
  }));
  await fs.writeFile(new URL(CONFLICT, rootURL), stringifyCSV({
    headers: ['calendar_name', 'reason'],
    places: conflictRows,
  }));
  console.log(JSON.stringify({ tokens: tokens.size, direct: direct.length, candidates: candidates.length, exact: candidates.length, manual: manual.length, conflicts: conflictRows.length, amapCalls, amapSkipped, out: OUT, decisions: DEC, manualOut: MANUAL, conflictsOut: CONFLICT }, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main().catch(e => { console.error(e); process.exit(1); });
