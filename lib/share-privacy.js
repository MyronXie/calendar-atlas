// Share export privacy: opt-in copy redaction without mutating page data.
export function normalizeSharePrivacy(options = {}) {
 const source =
  options && typeof options.privacy === 'object' && options.privacy
   ? options.privacy
   : options && typeof options === 'object'
     ? options
     : {};
 return {
  hidePartners:
   source.hidePartners === true ||
   source.hidePartnerNames === true ||
   source.hidePeople === true ||
   source.partners === true,
  hidePlaces: source.hidePlaces === true || source.hideExactPlaces === true || source.places === true,
 };
}

const sharePlaceMask = '地点';
const sharePartnerMask = '同伴';
function addShareToken(set, value) {
 if (typeof value === 'string') {
  const token = value.trim();
  if (token) set.add(token);
 }
}
function addPairTokens(set, list) {
 for (const row of Array.isArray(list) ? list : []) {
  if (Array.isArray(row)) addShareToken(set, row[0]);
  else if (row && typeof row === 'object') {
   addShareToken(set, row.name);
   addShareToken(set, row.label);
   addShareToken(set, row.city);
   addShareToken(set, row.location);
  } else addShareToken(set, row);
 }
}
function collectPlaceTokens(report = {}, options = {}) {
 const tokens = new Set();
 addPairTokens(tokens, report.top);
 addPairTokens(tokens, report.details?.places?.top);
 addPairTokens(tokens, report.details?.places?.newSamples);
 for (const name of report.newPlaces || []) addShareToken(tokens, name);
 for (const name of report.insights?.revisits || []) addShareToken(tokens, name);
 addShareToken(tokens, report.farthestPlace?.name);
 addPairTokens(tokens, report.footprints?.cities);
 addPairTokens(tokens, report.footprints?.unlocatedCities);
 addPairTokens(tokens, report.footprints?.overseas);
 for (const point of report.shanghaiPoints || []) {
  addShareToken(tokens, point?.name);
  addShareToken(tokens, point?.location);
 }
 for (const key of ['comparedNew', 'historicalFirst', 'comparedMissing']) {
  for (const name of report.yoyChanges?.places?.[key] || []) addShareToken(tokens, name);
 }
 for (const key of ['current', 'previous', 'added', 'removed']) {
  for (const name of report.yoyChanges?.revisits?.[key] || []) addShareToken(tokens, name);
 }
 for (const [primary, aliases] of Object.entries(report.placeAliases || {})) {
  addShareToken(tokens, primary);
  for (const alias of Array.isArray(aliases) ? aliases : [aliases]) addShareToken(tokens, alias);
 }
 for (const token of options.extraPlaces || []) addShareToken(tokens, token);
 return [...tokens].sort((a, b) => b.length - a.length);
}
function collectPartnerTokens(report = {}, options = {}) {
 const tokens = new Set();
 addPairTokens(tokens, report.details?.partners);
 addPairTokens(tokens, report.insights?.sharedMonths);
 addPairTokens(tokens, report.partners);
 addPairTokens(tokens, report.partnerNames);
 for (const [primary, aliases] of Object.entries(report.partnerAliases || {})) {
  addShareToken(tokens, primary);
  for (const alias of Array.isArray(aliases) ? aliases : [aliases]) addShareToken(tokens, alias);
 }
 for (const token of options.extraPartners || []) addShareToken(tokens, token);
 return [...tokens].sort((a, b) => b.length - a.length);
}
function cloneShareValue(value, seen = new Map()) {
 if (value === null || typeof value !== 'object') return value;
 if (value instanceof Date) return new Date(value.getTime());
 if (seen.has(value)) return seen.get(value);
 if (value instanceof Set) {
  const out = new Set();
  seen.set(value, out);
  for (const item of value) out.add(cloneShareValue(item, seen));
  return out;
 }
 if (value instanceof Map) {
  const out = new Map();
  seen.set(value, out);
  for (const [key, item] of value) out.set(key, cloneShareValue(item, seen));
  return out;
 }
 const out = Array.isArray(value) ? [] : {};
 seen.set(value, out);
 for (const key of Object.keys(value)) {
  try {
   out[key] = cloneShareValue(value[key], seen);
  } catch {
   out[key] = value[key];
  }
 }
 return out;
}
function replaceShareTokens(value, tokens, mask) {
 let out = String(value ?? '');
 for (const token of tokens) {
  if (!token || !out.includes(token)) continue;
  out = out.split(token).join(mask);
 }
 return out;
}
function scrubShareStrings(node, scrub, seen = new Set()) {
 if (typeof node === 'string') return scrub(node);
 if (node === null || typeof node !== 'object' || node instanceof Date) return node;
 if (seen.has(node)) return node;
 seen.add(node);
 if (node instanceof Set) {
  const values = [...node].map((item) => (typeof item === 'string' ? scrub(item) : item));
  return new Set(values);
 }
 if (node instanceof Map) {
  const out = new Map();
  for (const [key, item] of node) out.set(key, typeof item === 'string' ? scrub(item) : item);
  return out;
 }
 for (const key of Object.keys(node)) node[key] = scrubShareStrings(node[key], scrub, seen);
 return node;
}

export function redactAnnualShareReport(report = {}, options = {}) {
 const privacy = normalizeSharePrivacy(options);
 if (!privacy.hidePartners && !privacy.hidePlaces) return report;
 const placeTokens = privacy.hidePlaces ? collectPlaceTokens(report, options) : [];
 const partnerTokens = privacy.hidePartners ? collectPartnerTokens(report, options) : [];
 const safe = cloneShareValue(report);
 if (privacy.hidePartners) {
  if (safe.details && typeof safe.details === 'object') safe.details.partners = [];
  if (safe.insights && typeof safe.insights === 'object') safe.insights.sharedMonths = [];
  if (safe.partners) safe.partners = [];
  if (safe.partnerNames) safe.partnerNames = [];
 }
 if (privacy.hidePlaces) {
  safe.top = [];
  if (safe.details?.places) {
   safe.details.places.top = [];
   safe.details.places.newSamples = [];
  }
  safe.farthestPlace = null;
  safe.newPlaces = [];
  safe.newPlaceFirst = new Map();
  safe.yoyChanges = null;
  if (safe.insights) safe.insights.revisits = [];
  if (safe.footprints) {
   safe.footprints.cities = [];
   safe.footprints.unlocatedCities = [];
   safe.footprints.overseas = (safe.footprints.overseas || []).map((item) => ({
    country: item?.country || '',
    name: item?.country || '境外',
    label: item?.country || '境外',
    months: item?.months || [],
    days: item?.days || 0,
    events: item?.events || 0,
    firstDay: item?.firstDay ?? null,
    lastDay: item?.lastDay ?? null,
   }));
  }
  if (safe.visits && typeof safe.visits === 'object') {
   safe.visits = {
    ...safe.visits,
    cities: new Set(),
    cityPoints: new Map(),
    shanghaiPoints: [],
   };
  }
  if (Array.isArray(safe.shanghaiPoints))
   safe.shanghaiPoints = safe.shanghaiPoints.map((point) => ({
    name: sharePlaceMask,
    count: Number.isFinite(point?.count) ? point.count : 1,
   }));
  if (typeof safe.shanghaiNote === 'string')
   safe.shanghaiNote = /^\d+个地点缺少精确坐标$/.test(safe.shanghaiNote) ? safe.shanghaiNote : '';
 }
 const scrub = (value) => {
  let out = String(value ?? '');
  if (privacy.hidePlaces) out = replaceShareTokens(out, placeTokens, sharePlaceMask);
  if (privacy.hidePartners) out = replaceShareTokens(out, partnerTokens, sharePartnerMask);
  return out;
 };
 const originalCategories = Array.isArray(safe.details?.categories)
  ? safe.details.categories.map((row) => (Array.isArray(row) ? String(row[0] ?? '') : ''))
  : null;
 scrubShareStrings(safe, scrub);
 if (originalCategories && Array.isArray(safe.details?.categories)) {
  safe.details.categories = safe.details.categories.map((row, index) => {
   if (!Array.isArray(row)) return row;
   const original = originalCategories[index] ?? '';
   const scrubbed = scrub(original);
   return [scrubbed === original ? row[0] : '其他活动', row[1]];
  });
 }
 return safe;
}

export function redactShareFilename(filename, report = {}, options = {}) {
 const privacy = normalizeSharePrivacy(options);
 const original = String(filename ?? '');
 if (!privacy.hidePartners && !privacy.hidePlaces) return original;
 let out = original;
 if (privacy.hidePlaces) out = replaceShareTokens(out, collectPlaceTokens(report, options), sharePlaceMask);
 if (privacy.hidePartners)
  out = replaceShareTokens(out, collectPartnerTokens(report, options), sharePartnerMask);
 return out;
}
