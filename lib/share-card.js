import {
 annualV3Palette,
 v3DrawHeader,
 v3DrawStatsRow,
 v3DrawMonthlyPanel,
 v3DrawCategoryPanel,
 drawShareInsights,
 v3DrawShanghaiTopLabels,
 nationalKey,
 drawMapCredit,
 measureAutospaceText,
 drawAutospaceText,
} from './map-shared.js';

const width = 1080;
const height = 1350;
const square = 1080;
const margin = 52;
const inner = width - margin * 2;
const fontFamily =
 '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", "Noto Sans SC", "Source Han Sans SC", "Source Han Sans CN", "Microsoft YaHei", system-ui, sans-serif';

function card(title, dates, category, palette) {
 const canvas = document.createElement('canvas');
 canvas.width = width;
 canvas.height = height;
 const ctx = canvas.getContext('2d');
 const dark = palette.dark || palette.deep;
 function rectangle(x, y, w, h, color, radius = 24) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = color;
  ctx.fill();
 }
 function text(value, x, y, size, limit, { color = dark, weight = 500 } = {}) {
  ctx.font = weight + ' ' + size + 'px ' + fontFamily;
  const string = String(value ?? '');
  let fitted = string;
  if (measureAutospaceText(ctx, string, size) > limit) {
   const chars = Array.from(string);
   while (chars.length && measureAutospaceText(ctx, chars.join('') + '…', size) > limit) chars.pop();
   fitted = chars.join('') + '…';
  }
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  drawAutospaceText(ctx, fitted, x, y, size);
 }
 function picture(image, x, y, w, h) {
  rectangle(x, y, w, h, palette.soft);
  const scale = Math.min(w / image.width, h / image.height);
  ctx.save();
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
   image,
   x + (w - image.width * scale) / 2,
   y + (h - image.height * scale) / 2,
   image.width * scale,
   image.height * scale,
  );
  ctx.restore();
 }
 rectangle(0, 0, width, height, palette.soft, 0);
 rectangle(24, 24, width - 48, height - 48, '#fff', 36);
 rectangle(margin, 57, 8, 37, palette.accent, 4);
 text('日历足迹  ·  ' + category, margin + 24, 60, 27, inner - 24, { weight: 700 });
 text(title, margin, 111, 60, inner, { weight: 750 });
 if (dates) text(dates, margin, 193, 30, inner);
 return { canvas, text, rectangle, picture };
}

export function drawTripCard({ title, dates, partners, groups, showPlaces, palette }, map) {
 const subtitle = [dates, partners.join('、')].filter(Boolean).join('  ·  ');
 const { canvas, text, picture } = card(title, subtitle, '行程', palette);
 if (map) picture(map, margin, 251, inner, inner);
 else if (showPlaces) {
  const names = groups.flatMap(({ locations }) => locations.map(({ name }) => name));
  text(names.length ? '暂无地图坐标' : '暂无地点记录', margin, 275, 32, inner);
 }
 return canvas;
}

// ---- Export privacy: redact copies only; never mutate the report/page data ----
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

// ---- Annual cards ----------------------------------------------------------
// Annual exports are square cards for insights, national visits and Shanghai.
// The drawing surface degrades gracefully when a canvas context lacks advanced
// calls, which also keeps the Node recorder used by the unit test simple.

function annualTheme(palette = {}) {
 void palette;
 return annualV3Palette();
}

function surface(theme, background, canvasWidth = width, canvasHeight = height) {
 const canvas = document.createElement('canvas');
 canvas.width = canvasWidth;
 canvas.height = canvasHeight;
 const ctx = canvas.getContext('2d');
 if (typeof ctx.fillRect === 'function') {
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
 }
 function fill(x, y, w, h, color) {
  if (typeof ctx.fillRect !== 'function') return;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
 }
 function rect(x, y, w, h, color, radius = 24) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radius);
  else if (typeof ctx.rect === 'function') ctx.rect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fill();
 }
 function text(value, x, y, size, limit, { color = theme.dark, weight = 500, align = 'left' } = {}) {
  ctx.font = weight + ' ' + size + 'px ' + fontFamily;
  if ('textBaseline' in ctx) ctx.textBaseline = 'top';
  const previousAlign = ctx.textAlign;
  ctx.textAlign = align;
  const string = String(value ?? '');
  let fitted = string;
  if (typeof ctx.measureText === 'function' && measureAutospaceText(ctx, string, size) > limit) {
   const chars = Array.from(string);
   while (chars.length && measureAutospaceText(ctx, chars.join('') + '…', size) > limit) chars.pop();
   fitted = chars.join('') + '…';
  }
  ctx.fillStyle = color;
  drawAutospaceText(ctx, fitted, x, y, size);
  ctx.textAlign = previousAlign;
  return fitted;
 }
 function line(x1, y1, x2, y2, color, lineWidth = 1, dash = null) {
  if (
   typeof ctx.beginPath !== 'function' ||
   typeof ctx.moveTo !== 'function' ||
   typeof ctx.stroke !== 'function'
  )
   return;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash || []);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
 }
 function tick(cx, cy, angle, r1, r2, color, lineWidth = null) {
  const x1 = cx + Math.cos(angle) * r1;
  const y1 = cy + Math.sin(angle) * r1;
  const x2 = cx + Math.cos(angle) * r2;
  const y2 = cy + Math.sin(angle) * r2;
  if (
   typeof ctx.beginPath === 'function' &&
   typeof ctx.moveTo === 'function' &&
   typeof ctx.lineTo === 'function' &&
   typeof ctx.stroke === 'function'
  ) {
   ctx.beginPath();
   ctx.moveTo(x1, y1);
   ctx.lineTo(x2, y2);
   ctx.strokeStyle = color;
   ctx.lineWidth = lineWidth || Math.max(2, (r2 - r1) * 0.14);
   ctx.lineCap = 'round';
   ctx.stroke();
  } else {
   fill((x1 + x2) / 2 - 2, (y1 + y2) / 2 - 2, 4, 4, color);
  }
 }
 function image(img, x, y, w, h) {
  if (!img || typeof ctx.drawImage !== 'function') return;
  ctx.drawImage(img, x, y, w, h);
 }
 function imageRegion(img, sx, sy, sw, sh, dx, dy, dw, dh) {
  if (!img || typeof ctx.drawImage !== 'function') return;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
 }
 return { canvas, ctx, fill, rect, text, line, tick, image, imageRegion };
}

function drawContain(s, image, x, y, w, h) {
 if (!image || !image.width || !image.height) return null;
 const scale = Math.min(w / image.width, h / image.height);
 const dw = image.width * scale;
 const dh = image.height * scale;
 const dx = x + (w - dw) / 2;
 const dy = y + (h - dh) / 2;
 s.image(image, dx, dy, dw, dh);
 return { x: dx, y: dy, width: dw, height: dh };
}

function normalizeAnnualLayout(layout) {
 if (layout === 'national' || layout === 'shanghai') return layout;
 if (layout === 'rhythm') return 'card';
 return 'card';
}

function ctxText(ctx, value, x, y, size, color, weight = 500, align = 'left') {
 ctx.font = weight + ' ' + size + 'px ' + fontFamily;
 ctx.fillStyle = color;
 ctx.textBaseline = 'top';
 ctx.textAlign = align;
 drawAutospaceText(ctx, String(value ?? ''), x, y, size);
 ctx.textAlign = 'left';
}

const shareMargin = 24;
const shareWidth = width - shareMargin * 2;

function featuredCard(report, theme) {
 const s = surface(theme, theme.deep, square, square);
 const ctx = s.ctx;
 v3DrawHeader(ctx, report, { title: '数据洞察', theme, dark: true });
 v3DrawStatsRow(ctx, Array.isArray(report.stats) ? report.stats : [], {
  x: shareMargin,
  y: 116,
  width: shareWidth,
  height: 140,
  theme,
  dark: true,
 });
 v3DrawMonthlyPanel(ctx, report, {
  x: shareMargin,
  y: 276,
  width: shareWidth,
  height: 364,
  theme,
  dark: true,
 });
 const hasCategories = (report.details?.categories || []).some(
  ([name, count]) => name && name !== '未分类' && count > 0,
 );
 v3DrawCategoryPanel(ctx, report.details?.categories, {
  x: shareMargin,
  y: 660,
  width: 367,
  height: 404,
  theme,
  dark: true,
 });
 drawShareInsights(ctx, report, {
  x: 416,
  y: 660,
  width: 640,
  height: 404,
  theme,
  dark: true,
  compact: !hasCategories,
 });
 return s.canvas;
}

function nationalCard(report, nationalMap, theme) {
 const s = surface(theme, theme.paper, square, square);
 const ctx = s.ctx;
 v3DrawHeader(ctx, report, { title: '全国足迹', theme, dark: false });
 const mapTop = 105;
 const mapBottom = 1065;
 const mapH = mapBottom - mapTop;
 let mapRect = null;
 if (nationalMap && nationalMap.width && nationalMap.height) {
  mapRect = drawContain(s, nationalMap, shareMargin, mapTop, shareWidth, mapH);
 } else {
  s.rect(shareMargin, mapTop, shareWidth, Math.min(360, mapH), theme.surface, 20);
  ctxText(ctx, '暂无全国地图', shareMargin + 24, mapTop + 24, 26, theme.muted, 500);
 }
 if (mapRect && !nationalMap?._overseasDrawn) nationalKey(ctx, report, mapRect, true, true);
 drawMapCredit(
  ctx,
  mapRect || { x: shareMargin, y: mapTop, width: shareWidth, height: Math.min(360, mapH) },
  theme,
 );
 return s.canvas;
}

function sRound(ctx, x, y, w, h, fill, stroke = null, radius = 12) {
 ctx.beginPath();
 if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radius);
 else if (typeof ctx.rect === 'function') ctx.rect(x, y, w, h);
 ctx.fillStyle = fill;
 ctx.fill();
 if (stroke) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
 }
}

function shanghaiCard(report, shanghaiMaps, theme) {
 const s = surface(theme, theme.paper, square, square);
 const ctx = s.ctx;
 v3DrawHeader(ctx, report, { title: '上海足迹', theme, dark: false });
 if (Array.isArray(report.shanghaiPoints) && !report.shanghaiPoints.length) {
  const message =
   report.shanghaiNote || (report.visits?.shanghaiPoints?.length ? '当前范围暂无上海足迹' : '暂无上海足迹');
  ctxText(ctx, message, square / 2, square / 2, 42, theme.muted, 600, 'center');
  return s.canvas;
 }
 const mapTop = 105;
 const mapBottom = 1065;
 const mapH = mapBottom - mapTop;
 const maps = shanghaiMaps || {};
 let mainRect = null;
 if (maps.main && maps.main.width && maps.main.height) {
  mainRect = drawContain(s, maps.main, shareMargin, mapTop, shareWidth, mapH);
 } else {
  sRound(ctx, shareMargin, mapTop, shareWidth, Math.min(420, mapH), theme.surface, theme.line, 20);
  ctxText(ctx, '暂无上海地图', shareMargin + 24, mapTop + 24, 26, theme.muted, 500);
 }
 const avoid = [];
 let locatorRect = null;
 if (maps.locator && maps.locator.width && maps.locator.height && mainRect) {
  const lw = 238;
  const lh = Math.round((lw * maps.locator.height) / maps.locator.width);
  const lx = mainRect.x + mainRect.width - lw - 4;
  const ly = mainRect.y + 4;
  sRound(ctx, lx - 6, ly - 6, lw + 12, lh + 12, '#FFFFFF', theme.line, 14);
  drawContain(s, maps.locator, lx, ly, lw, lh);
  locatorRect = { x: lx - 6, y: ly - 6, width: lw + 12, height: lh + 12 };
  avoid.push(locatorRect);
 } else if (mainRect && maps.main) {
  sRound(ctx, mainRect.x + mainRect.width - 238, mainRect.y + 4, 234, 210, '#FFFFFF', theme.line, 14);
  ctxText(
   ctx,
   '暂无全市定位图',
   mainRect.x + mainRect.width - 122,
   mainRect.y + 96,
   16,
   theme.muted,
   500,
   'center',
  );
 }
 if (mainRect && Array.isArray(maps.markers)) {
  const topLabels = v3DrawShanghaiTopLabels(ctx, maps.markers, {
   mapRect: mainRect,
   logicalWidth: maps.logicalWidth || 552,
   logicalHeight: maps.logicalHeight || 547,
   districtLabels: maps.districtLabels,
   avoidRects: avoid,
   theme,
  });
  s.canvas._topLabels = topLabels.labels;
 }
 drawMapCredit(
  ctx,
  mainRect || { x: shareMargin, y: mapTop, width: shareWidth, height: Math.min(420, mapH) },
  theme,
 );
 return s.canvas;
}

export function drawAnnualCard(
 report = {},
 nationalMap = null,
 palette,
 layout = 'card',
 shanghaiMap = null,
 options = {},
) {
 void palette;
 const theme = annualTheme();
 const normalized = normalizeAnnualLayout(layout);
 const privacy = normalizeSharePrivacy(options);
 const safeReport = redactAnnualShareReport(report, options);
 if (normalized === 'national') return nationalCard(safeReport, nationalMap, annualV3Palette('national'));
 if (normalized === 'shanghai') {
  const safeMap =
   privacy.hidePlaces && shanghaiMap ? { ...shanghaiMap, markers: [], districtLabels: [] } : shanghaiMap;
  return shanghaiCard(safeReport, safeMap, annualV3Palette('shanghai'));
 }
 return featuredCard(safeReport, theme);
}
