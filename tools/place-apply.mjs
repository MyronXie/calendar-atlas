// Apply a decisions CSV to place.csv. Modes:
//   sync   : add/rename/keep from calendar sync; applies decisions only and never
//            recomputes firstShown/lastShown (the app derives them from the imported calendar).
//   verify : keep/rename/closed from validity check.
// Usage: node tools/place-apply.mjs --decisions <csv> --mode sync|verify [--file atlas-data/place.csv]
//
// Decisions come from the calendar-sync candidate CSV after a human confirms them:
//   add    : create the place named new_name (location_old when new_name is blank) and keep the
//            original location_old calendar spelling as an alias, so later syncs resolve it.
//   rename : rename the resolved place to new_name, preserving BOTH the previous primary name
//            and the alias that was used to match it.
//   alias  : attach location_old (a new spelling) as an extra alias of the existing new_name
//            place only; valid/lat/lon/adcode and every other field stay untouched.
//   keep / closed : unchanged.
//
// Name resolution mirrors the app's placeIndex + compact rules: primary names win, a unique
// alias resolves, and an alias shared by several places is unresolvable. add/rename/alias never
// silently seize another place's primary name or alias; such rows are skipped and reported as
// conflicts instead of impersonating.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseCSV} from '../server/csv-store.mjs';
import {loadPlacesSnapshot, savePlaces, todayStr, rootURL} from './place-common.mjs';
import {placeIndex, splitLabels} from '../lib/place-categories.js';
import {compact} from '../lib/place-name.js';
const argv = process.argv.slice(2); const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const DEC = arg('--decisions'); const MODE = arg('--mode', 'verify'); const FILE = arg('--file');
if (!DEC) { console.error('need --decisions'); process.exit(1); }
const rootDir = fileURLToPath(rootURL);
const FILE_REL = FILE ? (path.isAbsolute(FILE) ? path.relative(rootDir, FILE) : FILE) : undefined;
const today = todayStr();
// Keep the text/version we loaded so the write can refuse to clobber an edit made
// by another window or process between load and save.
const loaded = await loadPlacesSnapshot(FILE_REL);
const db = loaded.db;
const dec = parseCSV(await fs.readFile(path.resolve(rootDir, DEC), 'utf8'), ['location_old']).places;
const key = s => compact(s);
const aliasList = p => splitLabels(p.aliases);
const ensureHeader = h => { if (!db.headers.includes(h)) db.headers.push(h); };
const setAliases = (p, list) => {
  const cleaned = list.filter(Boolean);
  if (!cleaned.length && !db.headers.includes('aliases')) return; // 无别名可写时不新增空列
  ensureHeader('aliases'); p.aliases = cleaned.join('；');
};
// Every place that claims a compact name, whether as its primary name or one of its aliases.
const claimsMap = () => {
  const claims = new Map();
  const claim = (name, p) => { const k = key(name); if (!k) return; let set = claims.get(k); if (!set) { set = new Set(); claims.set(k, set); } set.add(p); };
  for (const p of db.places) { claim(p.location, p); for (const a of aliasList(p)) claim(a, p); }
  return claims;
};
const claimedByOther = (claims, name, self) => [...(claims.get(key(name)) || [])].some(q => q !== self);
let added = 0, renamed = 0, closedn = 0, kept = 0, aliased = 0, skipped = 0;
const conflicts = [];
for (const d of dec) {
  const old = (d.location_old || '').trim(); const action = (d.action || '').trim().toLowerCase(); const nn = (d.new_name || '').trim();
  const lat = d.lat, lon = d.lon, ad = d.adcode;
  const index = placeIndex(db.places, key);
  const claims = claimsMap();
  if (action === 'add') {
    const target = nn || old;
    if (!target) { skipped++; continue; }
    // Refuse to add over a name that is already a primary name or claims an alias anywhere.
    if (index.has(key(old)) || index.has(key(target)) || claimedByOther(claims, target) || (old && claimedByOther(claims, old))) {
      conflicts.push({action, location_old: old, new_name: target, reason: '名称或别名已被占用'}); skipped++; continue;
    }
    const needAlias = old && key(old) !== key(target);
    if (needAlias) ensureHeader('aliases');
    const row = Object.fromEntries(db.headers.map(h => [h, '']));
    row.location = target; if (needAlias) row.aliases = old;
    if (lat && lon) { row.lat = String(lat); row.lon = String(lon); } if (ad) row.adcode = ad;
    row.valid = today; db.places.push(row); added++; continue;
  }
  if (action === 'alias') {
    if (!nn || !old) { skipped++; continue; }
    const target = index.get(key(nn));
    if (!target || key(old) === key(target.location)) { skipped++; continue; }
    if (claimedByOther(claims, old, target)) { conflicts.push({action, location_old: old, new_name: nn, reason: '别名已被其他地点占用'}); skipped++; continue; }
    const al = aliasList(target);
    if (al.some(a => key(a) === key(old))) { skipped++; continue; }
    setAliases(target, [...al, old]); aliased++; continue;
  }
  const p = index.get(key(old)); if (!p) { skipped++; continue; }
  if (action === 'rename') {
    if (!nn) { skipped++; continue; }
    if (claimedByOther(claims, nn, p)) { conflicts.push({action, location_old: old, new_name: nn, reason: '目标名已被其他地点占用'}); skipped++; continue; }
    const al = aliasList(p);
    // Keep the previous primary name and the matched alias, dropping anything equal to the new name.
    for (const prev of [p.location, old]) if (prev && key(prev) !== key(nn) && !al.some(a => key(a) === key(prev))) al.push(prev);
    setAliases(p, al.filter(a => key(a) !== key(nn)));
    p.location = nn;
    if (lat && lon) { p.lat = String(lat); p.lon = String(lon); } if (ad) p.adcode = ad; p.valid = today; renamed++;
  } else if (action === 'closed') { p.valid = 'no'; closedn++; }
  else if (action === 'keep') { if (lat && lon) { p.lat = String(lat); p.lon = String(lon); } if (ad) p.adcode = ad; p.valid = today; kept++; }
  else skipped++;
}
let wrote;
try {
  wrote = await savePlaces(db, FILE_REL, loaded.version);
} catch (error) {
  if (error?.code === 'PLACE_CONFLICT' || error?.status === 409) {
    console.error('冲突：place.csv 在读取后被其他窗口或程序修改，已放弃本次写入并保留外部修改。请重新载入后再决定。');
    process.exit(2);
  }
  throw error;
}
console.log(JSON.stringify({ mode: MODE, decisions: dec.length, added, renamed, closedn, kept, aliased, skipped, conflicts, wrote }, null, 2));
