import { gcjToWgs, geometryPolygons, containsPoint, shortRegionName } from './geo.js';

export const cityKey = (province, city) => province + '|' + city;
export const mapAttribution = '© OpenStreetMap contributors · ODbL';

export const projectionY = (lat) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
export const polygons = (feature) => geometryPolygons(feature.geometry);

export const project = ([lon, lat]) => [lon, projectionY(lat)];
export const wgsPoint = ([lon, lat]) => gcjToWgs(lat, lon).reverse();
export const projectPolygons = (shapes, convert = project) =>
 shapes.map((poly) => poly.map((ring) => ring.map(convert)));
const directions = [
 [0, -1],
 [1, 0],
 [-1, 0],
 [0, 1],
 [1, -1],
 [-1, -1],
 [1, 1],
 [-1, 1],
];
export function layoutMapLabels(labels, view, { offset = 0, maxShift = 100, obstacles = [] } = {}) {
 const drawn = [],
  inset = 6;
 for (const label of labels) {
  const { x, y, w, h } = label;
  const start = label.offset ?? offset;
  const radii = Array.from({ length: Math.floor((maxShift - start) / 10) + 1 }, (_, i) => start + i * 10);
  const candidates =
   label.candidates ||
   radii.flatMap((r) =>
    r === 0 ? [[x, y]] : (label.directions || directions).map(([dx, dy]) => [x + dx * r, y + dy * r]),
   );
  const place = candidates.find(([cx, cy]) => {
   const left = cx - w / 2,
    right = cx + w / 2,
    top = cy - h / 2,
    bottom = cy + h / 2;
   return (
    left >= view.x + inset &&
    right <= view.x + view.width - inset &&
    top >= view.y + inset &&
    bottom <= view.y + view.height - inset &&
    !obstacles.some((r) => left < r.right && right > r.left && top < r.bottom && bottom > r.top) &&
    !drawn.some((r) => left < r.right && right > r.left && top < r.bottom && bottom > r.top)
   );
  });
  if (!place) continue;
  const [cx, cy] = place;
  drawn.push({
   ...label,
   x: cx,
   y: cy,
   left: cx - w / 2,
   right: cx + w / 2,
   top: cy - h / 2,
   bottom: cy + h / 2,
   anchor: [x, y],
  });
 }
 return drawn;
}
export const shanghaiName = '上海市';
const isChongming = (feature) => feature.properties.adcode === 310151;
export const shanghaiCoreDistricts = new Set([
 '黄浦',
 '静安',
 '徐汇',
 '长宁',
 '普陀',
 '虹口',
 '杨浦',
 '浦东',
 '闵行',
]);
export const shanghaiCoreAnchors = {
 浦东: [121.567, 31.223],
 闵行: [121.351, 31.135],
 黄浦: [121.476, 31.209],
};
export function shanghaiDistricts(boundaries, includeChongming = true) {
 return boundaries.features.filter(
  (feature) => feature.properties.province === shanghaiName && (includeChongming || !isChongming(feature)),
 );
}
export function shanghaiViewDistricts(boundaries, view = 'city') {
 const features =
  boundaries?.features?.filter((feature) => feature.properties?.province === shanghaiName) || [];
 return view === 'center'
  ? features.filter((feature) => shanghaiCoreDistricts.has(shortRegionName(feature.properties.name)))
  : features;
}
const districtPolygons = new WeakMap();
const corePolygons = new WeakMap();
export function shanghaiMapPlaces(boundaries, places, includeChongming = true) {
 if (includeChongming) return places;
 const district = boundaries.features.find(isChongming);
 if (!district) return places;
 if (!districtPolygons.has(district)) {
  districtPolygons.set(district, projectPolygons(polygons(district), wgsPoint));
 }
 const rings = districtPolygons.get(district);
 return places.filter(({ lon, lat }) => !containsPoint(rings, lon, lat));
}
export function shanghaiCorePlaces(boundaries, places) {
 const features = shanghaiViewDistricts(boundaries, 'center');
 if (!features.length) return [];
 let rings = corePolygons.get(boundaries);
 if (!rings) {
  rings = features.flatMap((feature) => projectPolygons(polygons(feature), wgsPoint));
  corePolygons.set(boundaries, rings);
 }
 return (places || []).filter(
  ({ lon, lat }) => Number.isFinite(lon) && Number.isFinite(lat) && containsPoint(rings, lon, lat),
 );
}
export function shanghaiMetroLayers(landmarks) {
 const metro = landmarks.metro || [];
 const layers = metro.flatMap(({ name, color, lines, railway }) =>
  railway
   ? [
      { name, color: '#fff', lines, railway },
      { name, color, lines, railway, dashArray: [6, 6] },
     ]
   : [{ name, color, lines }],
 );
 const sharedPaths = new Map();
 for (const line of metro) {
  if (!line.sharedLines.length) continue;
  const key = JSON.stringify(line.sharedLines);
  if (!sharedPaths.has(key)) sharedPaths.set(key, []);
  sharedPaths.get(key).push(line);
 }
 for (const routes of sharedPaths.values()) {
  const name = routes.map((route) => route.name).join('、') + (routes.length > 1 ? '共线' : '');
  // A solid underlay shows through the second color's dashes on Canvas and SVG.
  routes.forEach(({ color, sharedLines }, i) =>
   layers.push({
    name,
    color,
    lines: sharedLines,
    shared: true,
    dashArray: i === 0 ? undefined : [6, 6],
   }),
  );
 }
 return layers;
}

// Format a city's visit months from occurrence-row dates without inventing
// missing months. Single-year annual reports use compact month numbers such as
// 「1、3–6、12月」; cross-year ranges keep the year (「2025.12–2026.2」) and only
// compress consecutive months that actually exist in the data.
export function formatVisitMonths(months, { includeYear = false } = {}) {
 const unique = new Map();
 for (const entry of Array.isArray(months) ? months : []) {
  const year = Number(entry?.year);
  const month = Number(entry?.month);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) continue;
  unique.set(year * 12 + (month - 1), { year, month });
 }
 const sorted = [...unique.entries()].sort((a, b) => a[0] - b[0]);
 if (!sorted.length) return '';
 const showYear = includeYear || new Set(sorted.map(([, entry]) => entry.year)).size > 1;
 const label = (entry) => (showYear ? entry.year + '.' + entry.month : String(entry.month));
 const groups = [];
 let run = [sorted[0]];
 for (let index = 1; index < sorted.length; index++) {
  if (sorted[index][0] === sorted[index - 1][0] + 1) run.push(sorted[index]);
  else {
   groups.push(run);
   run = [sorted[index]];
  }
 }
 groups.push(run);
 const text = groups
  .map((group) => {
   const first = label(group[0][1]);
   if (group.length === 1) return first;
   return first + '–' + label(group[group.length - 1][1]);
  })
  .join('、');
 return showYear ? text : text + '月';
}

// Whether a report period itself crosses calendar years (custom ranges).
export function reportCrossesYears(report) {
 const start = report?.start;
 const end = report?.end;
 return (
  start instanceof Date &&
  end instanceof Date &&
  !Number.isNaN(+start) &&
  !Number.isNaN(+end) &&
  start.getFullYear() !== end.getFullYear()
 );
}

export function reportMonthText(report, months) {
 return formatVisitMonths(months, { includeYear: reportIncludeYear(report, months) });
}

export function reportIncludeYear(report, months) {
 const years = new Set(
  (Array.isArray(months) ? months : [])
   .map((entry) => Number(entry?.year))
   .filter((year) => Number.isInteger(year)),
 );
 return reportCrossesYears(report) || years.size > 1;
}

export function formatMemoryDistance(km) {
 return km < 1 ? Math.round(km * 1000) + '米' : Math.round(km) + '公里';
}

export function formatMemoryDay(day, includeYear) {
 const date = new Date(day);
 return (includeYear ? date.getUTCFullYear() + '年' : '') + formatVisitDay(date);
}

export function formatVisitDay(day, { includeYear = false } = {}) {
 if (day === null || day === undefined || day === '') return '';
 const value = day instanceof Date ? +day : Number(day);
 if (!Number.isFinite(value)) return '';
 const date = new Date(value);
 if (Number.isNaN(+date)) return '';
 const year = date.getUTCFullYear();
 const month = date.getUTCMonth() + 1;
 const dateOfMonth = date.getUTCDate();
 return includeYear ? year + '.' + month + '.' + dateOfMonth : month + '月' + dateOfMonth + '日';
}

function blendHex(color, target, share) {
 if (!/^#[0-9a-f]{6}$/i.test(String(color)) || !/^#[0-9a-f]{6}$/i.test(String(target))) return color;
 const parse = (value) =>
  String(value)
   .slice(1)
   .match(/../g)
   .map((part) => parseInt(part, 16));
 const from = parse(color);
 const to = parse(target);
 return (
  '#' +
  from
   .map((channel, index) =>
    Math.round(channel * (1 - share) + to[index] * share)
     .toString(16)
     .padStart(2, '0'),
   )
   .join('')
 );
}

export function annualPalette(palette = {}) {
 const base = palette || {};
 const dark = base.dark || base.deep || '#223c28';
 const accent = base.accent || '#4d7147';
 const soft = base.soft || '#e9f1e4';
 const canvas = base.canvas || '#f3f6f0';
 const highlight = base.highlight || '#d16b3f';
 const mid = base.mid || '#a7bea0';
 return {
  dark,
  accent,
  soft,
  canvas,
  highlight,
  mid,
  history: base.history || blendHex(soft, mid, 0.4),
  river: base.river || '#7DB8CE',
  muted: base.muted || '#596d5e',
  line: base.line || '#d3ddd5',
  softBar: blendHex(mid, '#ffffff', 0.2),
  inkOnDark: '#f4f8e8',
  dimOnDark: 'rgba(244,248,232,0.72)',
  trackOnDark: 'rgba(244,248,232,0.22)',
  panelOnDark: 'rgba(244,248,232,0.10)',
  lemon: '#d9f879',
 };
}

export function annualHeading(report = {}) {
 const rawNewCount = report?.details?.places?.newCount ?? report?.newPlaces?.length;
 const custom = Boolean(report?.custom) || !Number.isFinite(rawNewCount);
 const heading = String(report?.heading || '年度回顾');
 let year = null;
 if (!custom && report?.start instanceof Date && !Number.isNaN(+report.start)) {
  year = String(report.start.getFullYear());
 } else if (!custom) {
  const match = /^(\d{4})\s*年/.exec(heading);
  if (match) year = match[1];
 }
 const sub = custom
  ? [report?.dates, report?.coverage].filter(Boolean).join(' · ')
  : report?.coverage || report?.dates || '';
 return { custom, year, title: year || heading, isYear: Boolean(year), sub };
}

// Entries for the national footprint time index: numbered cities whose direct
// map label had to fall back to a badge, then overseas/unlocated places, all
// ordered by their first visited day inside the selected period. Every month
// and day label comes from actual occurrence rows.
export function footprintIndexEntries(report = {}, mapInfo = {}) {
 const entries = [];
 const numbered = Array.isArray(mapInfo?.index) ? mapInfo.index.filter(Boolean) : [];
 for (const item of numbered) {
  const months = Array.isArray(item.months) ? item.months : [];
  entries.push({
   kind: 'city',
   number: item.number,
   label: item.name || item.city || '',
   months,
   monthsText: reportMonthText(report, months),
   days: Number.isFinite(item.days) ? item.days : null,
   events: Number.isFinite(item.events) ? item.events : null,
   firstDay: Number.isFinite(item.firstDay) ? item.firstDay : null,
   firstDayText: formatVisitDay(item.firstDay, { includeYear: reportIncludeYear(report, months) }),
  });
 }
 for (const item of Array.isArray(report?.footprints?.overseas) ? report.footprints.overseas : []) {
  const name = item.name && item.name !== item.country ? shortRegionName(item.name) : '';
  const months = Array.isArray(item.months) ? item.months : [];
  entries.push({
   kind: 'overseas',
   number: null,
   prefix: '境外',
   label: item.label || [item.country, name].filter(Boolean).join('·'),
   months,
   monthsText: reportMonthText(report, months),
   days: Number.isFinite(item.days) ? item.days : null,
   events: Number.isFinite(item.events) ? item.events : null,
   firstDay: Number.isFinite(item.firstDay) ? item.firstDay : null,
   firstDayText: formatVisitDay(item.firstDay, { includeYear: reportIncludeYear(report, months) }),
  });
 }
 const unlocated = [
  ...(Array.isArray(report?.footprints?.unlocatedCities) ? report.footprints.unlocatedCities : []),
  ...(Array.isArray(mapInfo?.offMap) ? mapInfo.offMap : []),
 ];
 const seen = new Set();
 for (const item of unlocated) {
  if (!item) continue;
  const key = (item.key || item.name || item.city || '') + '|' + (item.months || []).length;
  if (seen.has(key)) continue;
  seen.add(key);
  const months = Array.isArray(item.months) ? item.months : [];
  entries.push({
   kind: 'unlocated',
   number: null,
   prefix: '未定位',
   label: item.name || item.city || '',
   months,
   monthsText: reportMonthText(report, months),
   days: Number.isFinite(item.days) ? item.days : null,
   events: Number.isFinite(item.events) ? item.events : null,
   firstDay: Number.isFinite(item.firstDay) ? item.firstDay : null,
   firstDayText: formatVisitDay(item.firstDay, { includeYear: reportIncludeYear(report, months) }),
  });
 }
 const kindRank = { city: 0, overseas: 1, unlocated: 2 };
 entries.sort((a, b) => {
  const aDay = Number.isFinite(a.firstDay) ? a.firstDay : Infinity;
  const bDay = Number.isFinite(b.firstDay) ? b.firstDay : Infinity;
  if (aDay !== bDay) return aDay - bDay;
  const rank = (kindRank[a.kind] ?? 9) - (kindRank[b.kind] ?? 9);
  if (rank) return rank;
  return (
   String(a.label || '').localeCompare(String(b.label || ''), 'zh-CN') ||
   (Number.isFinite(a.number) ? a.number : 0) - (Number.isFinite(b.number) ? b.number : 0)
  );
 });
 return entries;
}

export function footprintEntryText(entry) {
 const parts = [];
 if (entry.prefix) parts.push(entry.prefix);
 parts.push(entry.label || '');
 if (entry.monthsText) parts.push(entry.monthsText);
 if (Number.isFinite(entry.days)) parts.push(entry.days + '天');
 return parts.filter(Boolean).join(' · ');
}

const ANNUAL_FONT =
 '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", "Noto Sans SC", "Source Han Sans SC", "Source Han Sans CN", "Microsoft YaHei", system-ui, sans-serif';

function setCanvasFont(ctx, weight, size, fontFamily) {
 ctx.font = weight + ' ' + size + 'px ' + (fontFamily || ANNUAL_FONT);
}

// Canvas 2D has no text-autospace equivalent. Mirror the page's
// `text-autospace: normal` (0.125em at Han <-> Latin/digit boundaries) when
// drawing and measuring share-card text, without touching the string itself.
const AUTOSPACE_RATIO = 0.125;
const AUTOSPACE_HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
const AUTOSPACE_LATIN = /[A-Za-z0-9%]/;

function autospaceRuns(value) {
 const string = String(value ?? '');
 const runs = [];
 for (const char of string) {
  const cls = AUTOSPACE_HAN.test(char) ? 'han' : AUTOSPACE_LATIN.test(char) ? 'latin' : 'neutral';
  const last = runs[runs.length - 1];
  if (last && last.cls === cls) last.text += char;
  else runs.push({ text: char, cls });
 }
 let boundaries = 0;
 for (let index = 1; index < runs.length; index++) {
  const previous = runs[index - 1].cls;
  const current = runs[index].cls;
  if (
   (previous === 'han' && current === 'latin') ||
   (previous === 'latin' && current === 'han')
  )
   boundaries++;
 }
 if (!boundaries) return { runs: [{ text: string, cls: null }], boundaries: 0 };
 return { runs, boundaries };
}

export function measureAutospaceText(ctx, value, size) {
 const string = String(value ?? '');
 if (!ctx || typeof ctx.measureText !== 'function') return 0;
 const { runs, boundaries } = autospaceRuns(string);
 if (!boundaries) return ctx.measureText(string).width;
 let width = boundaries * AUTOSPACE_RATIO * size;
 for (const run of runs) width += ctx.measureText(run.text).width;
 return width;
}

export function drawAutospaceText(ctx, value, x, y, size, { stroke = false, fill = true } = {}) {
 const string = String(value ?? '');
 const { runs, boundaries } = autospaceRuns(string);
 const align = ctx.textAlign || 'left';
 const paint = (text, px, py) => {
  if (stroke && typeof ctx.strokeText === 'function') ctx.strokeText(text, px, py);
  if (fill) ctx.fillText(text, px, py);
 };
 if (!boundaries) {
  paint(string, x, y);
  return string;
 }
 const gap = AUTOSPACE_RATIO * size;
 const widths = runs.map((run) =>
  typeof ctx.measureText === 'function' ? ctx.measureText(run.text).width : 0,
 );
 const total = widths.reduce((sum, width) => sum + width, 0) + gap * boundaries;
 let cursor = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
 ctx.textAlign = 'left';
 runs.forEach((run, index) => {
  if (index) {
   const previous = runs[index - 1].cls;
   if (
    (previous === 'han' && run.cls === 'latin') ||
    (previous === 'latin' && run.cls === 'han')
   )
    cursor += gap;
  }
  paint(run.text, cursor, y);
  cursor += widths[index];
 });
 ctx.textAlign = align;
 return string;
}

function fitCanvasText(ctx, value, maxWidth, size, weight, fontFamily) {
 setCanvasFont(ctx, weight, size, fontFamily);
 const string = String(value ?? '');
 if (typeof ctx.measureText !== 'function' || !maxWidth) return string;
 if (measureAutospaceText(ctx, string, size) <= maxWidth) return string;
 const chars = Array.from(string);
 while (chars.length && measureAutospaceText(ctx, chars.join('') + '…', size) > maxWidth) chars.pop();
 return chars.join('') + '…';
}

function canvasRoundRect(ctx, x, y, width, height, radius) {
 ctx.beginPath();
 if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, width, height, radius);
 else if (typeof ctx.rect === 'function') ctx.rect(x, y, width, height);
 else {
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x, y + height);
  ctx.closePath();
 }
}

export function footprintIndexLayout(entries, { width = 332, maxHeight = 740 } = {}) {
 const pad = 16;
 const headingH = 34;
 const count = Array.isArray(entries) ? entries.length : 0;
 const cols = count > 24 ? 2 : 1;
 const rowsCount = Math.max(1, Math.ceil(count / cols));
 const gap = cols === 2 ? 12 : 0;
 const colW = (width - pad * 2 - gap * (cols - 1)) / cols;
 const available = maxHeight - pad * 2 - headingH;
 const rowH = Math.min(64, Math.max(18, Math.floor(available / rowsCount)));
 const twoLine = cols === 1 ? rowH >= 32 : rowH >= 34;
 let titleSize, secSize;
 if (twoLine) {
  if (cols === 1) {
   titleSize = rowH >= 60 ? 28 : rowH >= 52 ? 24 : rowH >= 44 ? 22 : rowH >= 38 ? 20 : 17;
   secSize = rowH >= 60 ? 19 : rowH >= 52 ? 17 : rowH >= 44 ? 16 : rowH >= 38 ? 15 : 13;
  } else {
   titleSize = rowH >= 44 ? 19 : rowH >= 38 ? 18 : 17;
   secSize = rowH >= 44 ? 14 : rowH >= 38 ? 13 : 12;
  }
 } else {
  if (cols === 1) {
   titleSize = Math.min(20, Math.max(14, rowH - 12));
   secSize = Math.max(11, titleSize - 4);
  } else {
   titleSize = Math.min(15, Math.max(12, rowH - 9));
   secSize = Math.max(10, titleSize - 3);
  }
 }
 const natural = pad * 2 + headingH + rowsCount * rowH;
 const panelHeight = Math.min(maxHeight, Math.max(220, natural));
 return {
  cols,
  rowsCount,
  gap,
  colW,
  rowH,
  twoLine,
  titleSize,
  secSize,
  pad,
  headingH,
  width,
  panelHeight,
  contentW: width - pad * 2,
 };
}

export function drawFootprintIndexPanel(
 ctx,
 entries,
 layout,
 { x = 0, y = 0, fontFamily = ANNUAL_FONT, colors = {} } = {},
) {
 if (!entries || !entries.length) return { width: 0, height: 0 };
 const { rowsCount, gap, colW, rowH, twoLine, titleSize, secSize, pad, headingH, width, panelHeight } =
  layout;
 canvasRoundRect(ctx, x, y, width, panelHeight, 16);
 ctx.fillStyle = colors.soft || '#e9f1e4';
 ctx.fill();
 ctx.textAlign = 'left';
 ctx.textBaseline = 'top';
 setCanvasFont(ctx, 700, 24, fontFamily);
 ctx.fillStyle = colors.dark || '#223c28';
 ctx.fillText('时间索引', x + pad, y + pad);
 const hasNumbers = entries.some((entry) => Number.isFinite(entry.number));
 if (hasNumbers) {
  setCanvasFont(ctx, 400, 18, fontFamily);
  ctx.fillStyle = colors.muted || '#596d5e';
  ctx.textAlign = 'right';
  ctx.fillText('编号对应地图', x + width - pad, y + pad + 4);
  ctx.textAlign = 'left';
 }
 const badgeCol = hasNumbers ? 26 : 0;
 for (let index = 0; index < entries.length; index++) {
  const entry = entries[index];
  const col = Math.floor(index / rowsCount);
  const row = index % rowsCount;
  const colX = x + pad + col * (colW + gap);
  const rowY = y + pad + headingH + row * rowH;
  const rightEdge = colX + colW;
  const prefix = entry.prefix || '';
  const daysText = Number.isFinite(entry.days) ? entry.days + '天' : '';
  const monthsText = entry.monthsText || '';
  if (twoLine) {
   const titleBoxH = Math.round(titleSize * 1.15);
   const secBoxH = Math.round(secSize * 1.15);
   const lineGap = Math.max(1, rowH - titleBoxH - secBoxH);
   const topOff = Math.floor(lineGap / 2);
   const titleY = rowY + topOff;
   const secondY = titleY + titleBoxH + Math.max(0, lineGap - topOff);
   let textX = colX;
   if (Number.isFinite(entry.number)) {
    const cx = colX + 11;
    const cy = titleY + titleBoxH / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, 2 * Math.PI);
    ctx.fillStyle = colors.accent || '#4d7147';
    ctx.fill();
    setCanvasFont(ctx, 700, 14, fontFamily);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(entry.number), cx, cy + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    textX = colX + badgeCol;
   } else if (prefix) {
    setCanvasFont(ctx, 700, secSize, fontFamily);
    const prefixW = ctx.measureText(prefix).width;
    ctx.fillStyle = colors.accent || '#4d7147';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(prefix, colX, titleY + Math.max(0, Math.round((titleBoxH - secSize * 1.15) / 2)));
    textX = colX + prefixW + 7;
   }
   const daysSize = Math.max(secSize, 15);
   let daysW = 0;
   if (daysText) {
    setCanvasFont(ctx, 700, daysSize, fontFamily);
    daysW = ctx.measureText(daysText).width;
    ctx.fillStyle = colors.dark || '#223c28';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(daysText, rightEdge, titleY + Math.max(0, Math.round((titleBoxH - daysSize * 1.15) / 2)));
    ctx.textAlign = 'left';
   }
   const titleMax = Math.max(24, rightEdge - textX - (daysText ? daysW + 8 : 0));
   const city = fitCanvasText(ctx, entry.label, titleMax, titleSize, 700, fontFamily);
   setCanvasFont(ctx, 700, titleSize, fontFamily);
   ctx.fillStyle = colors.dark || '#223c28';
   ctx.textAlign = 'left';
   ctx.textBaseline = 'top';
   ctx.fillText(city, textX, titleY);
   const secondParts = [];
   if (entry.firstDayText) secondParts.push('首次 ' + entry.firstDayText);
   if (monthsText) secondParts.push(monthsText);
   const secondText = secondParts.join(' · ');
   if (secondText) {
    let secondSize = secSize;
    const secondMax = Math.max(40, rightEdge - textX);
    setCanvasFont(ctx, 500, secondSize, fontFamily);
    while (secondSize > 10 && ctx.measureText(secondText).width > secondMax) {
     secondSize -= 1;
     setCanvasFont(ctx, 500, secondSize, fontFamily);
    }
    const secondFit = fitCanvasText(ctx, secondText, secondMax, secondSize, 500, fontFamily);
    setCanvasFont(ctx, 500, secondSize, fontFamily);
    ctx.fillStyle = colors.muted || '#596d5e';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(secondFit, textX, secondY);
   }
  } else {
   const centerY = rowY + rowH / 2;
   let textX = colX;
   if (Number.isFinite(entry.number)) {
    const cx = colX + 11;
    ctx.beginPath();
    ctx.arc(cx, centerY, 10, 0, 2 * Math.PI);
    ctx.fillStyle = colors.accent || '#4d7147';
    ctx.fill();
    setCanvasFont(ctx, 700, 13, fontFamily);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(entry.number), cx, centerY + 0.5);
    ctx.textAlign = 'left';
    textX = colX + badgeCol;
   } else if (prefix) {
    setCanvasFont(ctx, 700, secSize, fontFamily);
    const prefixW = ctx.measureText(prefix).width;
    ctx.fillStyle = colors.accent || '#4d7147';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(prefix, colX, centerY);
    textX = colX + prefixW + 6;
   }
   let daysW = 0;
   if (daysText) {
    setCanvasFont(ctx, 700, Math.max(11, secSize), fontFamily);
    daysW = ctx.measureText(daysText).width;
    ctx.fillStyle = colors.dark || '#223c28';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(daysText, rightEdge, centerY);
    ctx.textAlign = 'left';
   }
   const inlineAvail = Math.max(24, rightEdge - textX - (daysText ? daysW + 8 : 0));
   const monthsWidth = monthsText
    ? (() => {
       setCanvasFont(ctx, 500, secSize, fontFamily);
       return ctx.measureText(monthsText).width;
      })()
    : 0;
   let cityMax = inlineAvail - (monthsText ? monthsWidth + 6 : 0);
   if (cityMax < 26) cityMax = inlineAvail;
   const city = fitCanvasText(ctx, entry.label, cityMax, titleSize, 700, fontFamily);
   setCanvasFont(ctx, 700, titleSize, fontFamily);
   ctx.fillStyle = colors.dark || '#223c28';
   ctx.textAlign = 'left';
   ctx.textBaseline = 'middle';
   ctx.fillText(city, textX, centerY);
   if (monthsText && cityMax <= inlineAvail - (monthsWidth + 6)) {
    const cityW = ctx.measureText(city).width;
    const monthsFit = fitCanvasText(
     ctx,
     monthsText,
     Math.max(16, rightEdge - textX - cityW - 6 - (daysText ? daysW + 8 : 0)),
     secSize,
     500,
     fontFamily,
    );
    setCanvasFont(ctx, 500, secSize, fontFamily);
    ctx.fillStyle = colors.muted || '#596d5e';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(monthsFit, textX + cityW + 6, centerY);
   }
  }
 }
 ctx.textAlign = 'left';
 ctx.textBaseline = 'top';
 return { width, height: panelHeight };
}

export function drawShanghaiLegend(
 ctx,
 {
  x = 0,
  y = 0,
  colors = {},
  fontFamily = ANNUAL_FONT,
  showFrequency = true,
  showTop = true,
  showMetro = true,
 } = {},
) {
 const startX = x;
 const centerY = y + 12;
 ctx.textBaseline = 'middle';
 ctx.textAlign = 'left';
 const drawLabel = (text, size, weight, color, gap = 12) => {
  setCanvasFont(ctx, weight, size, fontFamily);
  ctx.fillStyle = color;
  ctx.fillText(text, x, centerY);
  x += ctx.measureText(text).width + gap;
 };
 if (showFrequency) {
  drawLabel('到访频次', 18, 700, colors.dark || '#223c28', 14);
  for (const [label, radius] of [
   ['1次', 4.5],
   ['2–3次', 6.5],
   ['4次+', 8.5],
  ]) {
   ctx.beginPath();
   ctx.arc(x + radius, centerY, radius, 0, 2 * Math.PI);
   ctx.fillStyle = colors.accent || '#4d7147';
   ctx.fill();
   x += radius * 2 + 6;
   drawLabel(label, 16, 500, colors.muted || '#596d5e', 14);
  }
  if (showTop) {
   ctx.beginPath();
   ctx.arc(x + 6, centerY, 6, 0, 2 * Math.PI);
   ctx.fillStyle = colors.highlight || '#d16b3f';
   ctx.fill();
   x += 18;
   drawLabel('常去地点', 16, 500, colors.muted || '#596d5e', 14);
  }
 }
 if (showMetro) {
  if (showFrequency) x += 4;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  for (const [offset, color] of [
   [0, '#E4002B'],
   [13, '#FFD100'],
   [26, '#5F259F'],
  ]) {
   ctx.beginPath();
   ctx.moveTo(x + offset, centerY);
   ctx.lineTo(x + offset + 13, centerY);
   ctx.strokeStyle = color;
   ctx.stroke();
  }
  x += 48;
  drawLabel('地铁', 16, 500, colors.muted || '#596d5e', 0);
 }
 ctx.textAlign = 'left';
 ctx.textBaseline = 'top';
 return { width: x - startX, height: 26 };
}

// ---------------------------------------------------------------------------
// Annual square PNG drawing helpers.
export const ANNUAL_V3 = Object.freeze({
 deep: '#0B2239',
 deep2: '#102D47',
 panelDark: '#12314B',
 panelDark2: '#0F2A43',
 navy: '#0D2A44',
 ink: '#F4FAFE',
 dim: 'rgba(232,244,252,0.74)',
 faint: 'rgba(232,244,252,0.48)',
 lineDark: 'rgba(232,244,252,0.14)',
 ice: '#8FD0EE',
 ice2: '#C9E7F5',
 icePale: '#E6F3FA',
 iceInk: '#236F95',
 mint: '#6FDDC0',
 mintPale: '#D9F6EE',
 mintInk: '#167A67',
 coral: '#FF8062',
 coralPale: '#FFE4DC',
 coralInk: '#C24A2C',
 paper: '#F3F9FD',
 surface: '#FFFFFF',
 muted: '#5C768C',
 line: '#D3E4EF',
 mapUnvisited: '#E7F1F7',
 mapProvince: '#C4DFEF',
 mapCity: '#0D3557',
 mapBorder: '#D3E4EF',
 water: '#D5E8F3',
 river: '#7DB8CE',
});

export function annualV3Palette(kind) {
 const p = ANNUAL_V3;
 const palette = {
  ...p,
  dark: p.navy,
  deep: p.deep,
  accent: p.mapCity,
  mid: p.mapProvince,
  soft: p.mapUnvisited,
  canvas: p.paper,
  highlight: p.coral,
  line: p.mapBorder,
  v3: true,
  ...(kind === 'national'
   ? {
      navy: '#064C47',
      dark: '#063E3C',
      paper: '#F0FAF6',
      canvas: '#F0FAF6',
      soft: '#E0F0E9',
      mid: '#9DDCCE',
      accent: '#056A60',
      iceInk: '#05605A',
      line: '#8CBDB0',
     }
   : kind === 'shanghai'
     ? {
        navy: '#783016',
        dark: '#552411',
        paper: '#FFF7ED',
        canvas: '#FFF7ED',
        soft: '#F9EEDD',
        water: '#D2E9ED',
        line: '#EDCFAD',
        highlight: '#E75220',
        coral: '#C64918',
        accent: '#733715',
       }
     : {}),
 };
 return { ...palette, history: blendHex(palette.soft, palette.mid, 0.4) };
}

export function v3PeriodLabel(report = {}) {
 const heading = annualHeading(report);
 if (heading.isYear) return heading.year;
 return String(report?.dates || heading.title || '年度回顾');
}

export function v3HeaderText(report = {}) {
 const heading = annualHeading(report);
 return 'Atlas · ' + v3PeriodLabel(report) + (heading.custom ? '时段回顾' : '年度回顾');
}

export function v3OverseasText(report = {}) {
 const items = Array.isArray(report?.footprints?.overseas) ? report.footprints.overseas : [];
 return items
  .map((item) => {
   const label =
    item.label ||
    [item.country, item.name && item.name !== item.country ? shortRegionName(item.name) : '']
     .filter(Boolean)
     .join('·');
   const months = formatVisitMonths(item.months, { includeYear: reportIncludeYear(report, item.months) });
   const days = Number.isFinite(item.days) ? item.days : null;
   const detail = [months, days !== null ? days + '天' : ''].filter(Boolean).join(' · ');
   return label + (detail ? '（' + detail + '）' : '');
  })
  .filter(Boolean)
  .join('、');
}

function v3RoundPanel(ctx, x, y, width, height, fill, stroke = null, radius = 20) {
 canvasRoundRect(ctx, x, y, width, height, radius);
 ctx.fillStyle = fill;
 ctx.fill();
 if (stroke) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
 }
}

function v3Text(
 ctx,
 value,
 x,
 y,
 size,
 weight,
 color,
 align = 'left',
 baseline = 'top',
 fontFamily,
 autospace = true,
) {
 setCanvasFont(ctx, weight, size, fontFamily);
 ctx.fillStyle = color;
 ctx.textAlign = align;
 ctx.textBaseline = baseline;
 if (autospace) drawAutospaceText(ctx, String(value ?? ''), x, y, size);
 else ctx.fillText(String(value ?? ''), x, y);
 ctx.textAlign = 'left';
 ctx.textBaseline = 'top';
}

export function v3DrawMapIcon(ctx, x, y, size, color) {
 ctx.save();
 ctx.strokeStyle = color;
 ctx.fillStyle = color;
 ctx.lineWidth = Math.max(2.4, size * 0.085);
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 const px = (value) => x + size * value;
 const py = (value) => y + size * value;
 // Calendar outline with two binder rings.
 ctx.beginPath();
 if (typeof ctx.roundRect === 'function')
  ctx.roundRect(px(0.1), py(0.14), size * 0.8, size * 0.78, size * 0.12);
 else if (typeof ctx.rect === 'function') ctx.rect(px(0.1), py(0.14), size * 0.8, size * 0.78);
 else {
  ctx.moveTo(px(0.1), py(0.14));
  ctx.lineTo(px(0.9), py(0.14));
  ctx.lineTo(px(0.9), py(0.92));
  ctx.lineTo(px(0.1), py(0.92));
  ctx.closePath();
 }
 ctx.stroke();
 ctx.beginPath();
 ctx.moveTo(px(0.1), py(0.36));
 ctx.lineTo(px(0.9), py(0.36));
 ctx.moveTo(px(0.32), py(0.05));
 ctx.lineTo(px(0.32), py(0.22));
 ctx.moveTo(px(0.68), py(0.05));
 ctx.lineTo(px(0.68), py(0.22));
 ctx.stroke();
 // Location pin inside the calendar body: rounded head, pointed tail, solid dot.
 const pinX = 0.5,
  pinY = 0.62,
  pinR = 0.15;
 const leftX = pinX - pinR * Math.SQRT1_2,
  leftY = pinY + pinR * Math.SQRT1_2;
 ctx.beginPath();
 ctx.moveTo(px(pinX), py(0.845));
 ctx.lineTo(px(leftX), py(leftY));
 ctx.arc(px(pinX), py(pinY), size * pinR, Math.PI * 0.75, Math.PI * 2.25, false);
 ctx.closePath();
 ctx.stroke();
 ctx.beginPath();
 ctx.arc(px(pinX), py(pinY), size * 0.048, 0, Math.PI * 2);
 ctx.fill();
 ctx.restore();
}

export function v3DrawTitleIcon(ctx, kind, x, y, size, color, background = '#FFFFFF') {
 const px = (value) => x + size * value;
 const py = (value) => y + size * value;
 ctx.save();
 ctx.strokeStyle = color;
 ctx.fillStyle = color;
 ctx.lineWidth = Math.max(2.2, size * 0.08);
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 const path = (points, close = false) => {
  ctx.beginPath();
  points.forEach(([a, b], index) => {
   if (index === 0) ctx.moveTo(px(a), py(b));
   else ctx.lineTo(px(a), py(b));
  });
  if (close) ctx.closePath();
  ctx.stroke();
 };
 const dot = (cx, cy, r) => {
  ctx.beginPath();
  ctx.arc(px(cx), py(cy), size * r, 0, Math.PI * 2);
  ctx.fill();
 };
 if (kind === 'insights') {
  path([
   [0.12, 0.12],
   [0.12, 0.86],
   [0.9, 0.86],
  ]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(px(0.28), py(0.62), size * 0.14, size * 0.24);
  ctx.fill();
  ctx.beginPath();
  ctx.rect(px(0.48), py(0.52), size * 0.14, size * 0.34);
  ctx.fill();
  path([
   [0.24, 0.46],
   [0.44, 0.3],
   [0.64, 0.36],
   [0.88, 0.14],
  ]);
  dot(0.44, 0.3, 0.042);
  dot(0.88, 0.14, 0.05);
 } else if (kind === 'national') {
  path(
   [
    [0.08, 0.22],
    [0.36, 0.14],
    [0.64, 0.22],
    [0.92, 0.14],
    [0.92, 0.78],
    [0.64, 0.86],
    [0.36, 0.78],
    [0.08, 0.86],
   ],
   true,
  );
  path([
   [0.36, 0.14],
   [0.36, 0.78],
  ]);
  path([
   [0.64, 0.22],
   [0.64, 0.86],
  ]);
  const pinX = 0.5,
   pinY = 0.45,
   pinR = 0.145,
   tail = 0.78;
  ctx.beginPath();
  ctx.moveTo(px(pinX), py(tail));
  ctx.lineTo(px(pinX - pinR * Math.SQRT1_2), py(pinY + pinR * Math.SQRT1_2));
  ctx.arc(px(pinX), py(pinY), size * pinR, Math.PI * 0.75, Math.PI * 2.25, false);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px(pinX), py(pinY), size * 0.056, 0, Math.PI * 2);
  ctx.fillStyle = background;
  ctx.fill();
 } else if (kind === 'shanghai') {
  path([
   [0.08, 0.86],
   [0.08, 0.56],
   [0.23, 0.56],
   [0.23, 0.86],
  ]);
  path([
   [0.62, 0.86],
   [0.62, 0.46],
   [0.67, 0.24],
   [0.74, 0.12],
   [0.82, 0.36],
   [0.82, 0.86],
  ]);
  path([
   [0.36, 0.1],
   [0.36, 0.86],
  ]);
  for (const [cy, r] of [
   [0.32, 0.055],
   [0.57, 0.082],
  ]) {
   ctx.beginPath();
   ctx.arc(px(0.36), py(cy), size * r, 0, Math.PI * 2);
   ctx.fillStyle = background;
   ctx.fill();
   ctx.strokeStyle = color;
   ctx.stroke();
  }
 }
 ctx.restore();
}

export function v3DrawLineIcon(ctx, kind, x, y, size, color) {
 const px = (v) => x + size * v;
 const py = (v) => y + size * v;
 ctx.save();
 ctx.strokeStyle = color;
 ctx.fillStyle = color;
 ctx.lineWidth = Math.max(1.8, size * 0.085);
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 const path = (points, close = false) => {
  ctx.beginPath();
  points.forEach(([a, b], index) => {
   if (index === 0) ctx.moveTo(px(a), py(b));
   else ctx.lineTo(px(a), py(b));
  });
  if (close) ctx.closePath();
  ctx.stroke();
 };
 const circle = (cx, cy, r) => {
  ctx.beginPath();
  ctx.arc(px(cx), py(cy), size * r, 0, Math.PI * 2);
  ctx.stroke();
 };
 if (kind === 'events') {
  path(
   [
    [0.16, 0.26],
    [0.84, 0.26],
    [0.84, 0.86],
    [0.16, 0.86],
   ],
   true,
  );
  path([
   [0.16, 0.42],
   [0.84, 0.42],
  ]);
  path([
   [0.34, 0.14],
   [0.34, 0.32],
  ]);
  path([
   [0.66, 0.14],
   [0.66, 0.32],
  ]);
  path([
   [0.32, 0.6],
   [0.46, 0.74],
   [0.68, 0.54],
  ]);
 } else if (kind === 'days' || kind === 'sun') {
  circle(0.5, 0.5, 0.2);
  for (let index = 0; index < 8; index++) {
   const angle = (index / 8) * Math.PI * 2;
   path([
    [0.5 + Math.cos(angle) * 0.32, 0.5 + Math.sin(angle) * 0.32],
    [0.5 + Math.cos(angle) * 0.42, 0.5 + Math.sin(angle) * 0.42],
   ]);
  }
 } else if (kind === 'places') {
  ctx.beginPath();
  ctx.moveTo(px(0.5), py(0.92));
  ctx.lineTo(px(0.25), py(0.52));
  ctx.arc(px(0.5), py(0.4), size * 0.26, Math.PI * 0.82, Math.PI * 0.18, true);
  ctx.lineTo(px(0.5), py(0.92));
  ctx.stroke();
  circle(0.5, 0.4, 0.08);
 } else if (kind === 'partners') {
  circle(0.35, 0.35, 0.14);
  circle(0.67, 0.42, 0.11);
  ctx.beginPath();
  ctx.arc(px(0.35), py(0.86), size * 0.24, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px(0.7), py(0.86), size * 0.19, Math.PI, Math.PI * 2);
  ctx.stroke();
 } else if (kind === 'cities') {
  path([
   [0.12, 0.86],
   [0.12, 0.42],
   [0.36, 0.42],
   [0.36, 0.22],
   [0.62, 0.22],
   [0.62, 0.86],
  ]);
  path([
   [0.62, 0.52],
   [0.88, 0.52],
   [0.88, 0.86],
   [0.12, 0.86],
  ]);
  path([
   [0.48, 0.38],
   [0.5, 0.38],
  ]);
  path([
   [0.48, 0.56],
   [0.5, 0.56],
  ]);
  path([
   [0.72, 0.66],
   [0.74, 0.66],
  ]);
 } else if (kind === 'new') {
  path(
   [
    [0.5, 0.12],
    [0.58, 0.42],
    [0.88, 0.5],
    [0.58, 0.58],
    [0.5, 0.88],
    [0.42, 0.58],
    [0.12, 0.5],
    [0.42, 0.42],
   ],
   true,
  );
 } else if (kind === 'trend') {
  path([
   [0.12, 0.76],
   [0.36, 0.52],
   [0.54, 0.64],
   [0.88, 0.26],
  ]);
  path([
   [0.68, 0.26],
   [0.88, 0.26],
   [0.88, 0.46],
  ]);
  path([
   [0.12, 0.88],
   [0.88, 0.88],
  ]);
 } else {
  circle(0.5, 0.5, 0.26);
 }
 ctx.restore();
}

export function v3DrawHeader(
 ctx,
 report,
 { title, margin = 28, width = 1080, theme = ANNUAL_V3, dark = false, fontFamily = ANNUAL_FONT } = {},
) {
 const ink = dark ? theme.ink : theme.navy;
 const brandInk = dark ? theme.ice2 : theme.navy;
 const iconColor = dark ? theme.ice : theme.accent;
 const titleIcon = { 数据洞察: 'insights', 全国足迹: 'national', 上海足迹: 'shanghai' }[title] || null;
 const iconSize = 44;
 const iconGap = 14;
 if (titleIcon)
  v3DrawTitleIcon(ctx, titleIcon, margin, 30, iconSize, iconColor, dark ? theme.deep : theme.paper);
 const titleX = titleIcon ? margin + iconSize + iconGap : margin;
 v3Text(ctx, title, titleX, 52, 59, 800, ink, 'left', 'middle', fontFamily);
 setCanvasFont(ctx, 800, 59, fontFamily);
 const room =
  width -
  margin * 2 -
  (titleIcon ? iconSize + iconGap : 0) -
  measureAutospaceText(ctx, title, 59) -
  115;
 const brand = v3HeaderText(report);
 setCanvasFont(ctx, 600, 39, fontFamily);
 const size = Math.min(
  39,
  Math.floor((39 * room) / Math.max(1, measureAutospaceText(ctx, brand, 39))),
 );
 const right = width - margin;
 if (size < 31) {
  const word = report.custom ? '时段回顾' : '年度回顾';
  const period = fitCanvasText(ctx, v3PeriodLabel(report), room, 29, 600, fontFamily);
  v3Text(ctx, 'Atlas · ' + word, right, 29, 34, 650, brandInk, 'right', 'middle', fontFamily);
  v3Text(ctx, period, right, 70, 29, 600, brandInk, 'right', 'middle', fontFamily);
 } else {
  setCanvasFont(ctx, 600, size, fontFamily);
  v3DrawMapIcon(
   ctx,
   right - measureAutospaceText(ctx, brand, size) - 60,
   27,
   48,
   iconColor,
  );
  v3Text(ctx, brand, right, 52, size, 600, brandInk, 'right', 'middle', fontFamily);
 }
}

function v3SeriesColors(dark) {
 return dark
  ? { event: '#FF8A6B', day: '#6DF2C5', place: '#4F93D1' }
  : { event: '#C24A2C', day: '#007665', place: '#5E9AD0' };
}

export function v3DrawStatsRow(
 ctx,
 stats,
 { x, y, width, height, theme = ANNUAL_V3, dark = false, fontFamily = ANNUAL_FONT } = {},
) {
 const list = (Array.isArray(stats) ? stats : []).slice(0, 4);
 if (!list.length) return;
 const gap = 12;
 const cellW = (width - gap * (list.length - 1)) / list.length;
 const icons = { 事件: 'events', 天数: 'days', 活跃天数: 'days', 地点: 'places', 同伴: 'partners' };
 const series = v3SeriesColors(dark);
 const colors = {
  events: series.event,
  days: series.day,
  places: series.place,
  partners: dark ? theme.ice2 : theme.iceInk,
 };
 list.forEach((entry, index) => {
  const cx = x + index * (cellW + gap);
  const label = entry[0] === '天数' ? '活跃天数' : entry[0];
  const kind = icons[label] || 'circle';
  const center = cx + cellW / 2;
  setCanvasFont(ctx, 650, 35, fontFamily);
  const left = center - (measureAutospaceText(ctx, label, 35) + 52) / 2;
  v3DrawLineIcon(ctx, kind, left, y + 1, 40, colors[kind] || theme.ice);
  const ink = dark ? theme.ink : theme.navy;
  v3Text(ctx, label, left + 52, y, 35, 650, ink, 'left', 'top', fontFamily);
  const value = String(entry[1]);
  setCanvasFont(ctx, 800, 90, fontFamily);
  const size = Math.min(
   90,
   Math.floor((90 * (cellW - 8)) / Math.max(1, measureAutospaceText(ctx, value, 90))),
  );
  v3Text(ctx, value, center, y + 46, size, 800, ink, 'center', 'top', fontFamily);
  if (index) v3RoundPanel(ctx, cx - 7, y + 5, 2, height - 12, dark ? theme.lineDark : theme.line, null, 1);
 });
}

const v3CategoryPadY = 20;
function v3CategoryRowCenter(y, height, index) {
 const top = y + v3CategoryPadY;
 return top + (index + 0.5) * ((height - v3CategoryPadY * 2) / 5);
}

function v3NiceScale(maxValue) {
 const max = Math.max(0, Number(maxValue) || 0);
 if (max <= 4) return { step: 1, top: 4, ticks: [0, 1, 2, 3, 4] };
 const raw = max / 4;
 const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
 const normalized = raw / magnitude;
 const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 3 ? 3 : normalized <= 5 ? 5 : 10;
 const step = nice * magnitude;
 const top = step * 4;
 return { step, top, ticks: [0, step, step * 2, step * 3, step * 4] };
}

function v3TickLabel(value) {
 return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

export function v3DrawMonthlyPanel(
 ctx,
 report = {},
 { x, y, width, height, theme = ANNUAL_V3, dark = false, fontFamily = ANNUAL_FONT } = {},
) {
 const months = Array.from({ length: 12 }, (_, i) => i);
 const events = months.map((i) => report.months?.[i] || 0);
 const days = months.map((i) => report.monthDetails?.[i]?.days ?? report.details?.days?.months?.[i] ?? 0);
 const places = months.map((i) => report.monthDetails?.[i]?.places || 0);
 const left = v3NiceScale(Math.max(...events, ...days));
 const right = v3NiceScale(Math.max(...places));
 const ink = dark ? theme.ice2 : theme.navy;
 const series = v3SeriesColors(dark);
 const eventColor = series.event;
 const dayColor = series.day;
 const barColor = series.place;
 const put = (t, px, py, size = 26, align = 'center', color = ink) =>
  v3Text(ctx, t, px, py, size, 600, color, align, 'middle', fontFamily);
 const x0 = x + 60,
  x1 = x + width - 60,
  slot = (x1 - x0) / 12;
 const top = y + 77,
  bottom = y + height - 47;
 const px = (i) => x0 + slot * (i + 0.5);
 const py = (v, scale) => bottom - ((bottom - top) * v) / scale.top;
 const point = (cx, cy, color, diamond) => {
  ctx.beginPath();
  if (diamond) {
   ctx.moveTo(cx, cy - 12);
   ctx.lineTo(cx + 12, cy);
   ctx.lineTo(cx, cy + 12);
   ctx.lineTo(cx - 12, cy);
   ctx.closePath();
  } else ctx.arc(cx, cy, 7, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = dark ? theme.deep : theme.paper;
  ctx.stroke();
 };
 const legend = (cx, name, color, diamond) => {
  ctx.beginPath();
  ctx.moveTo(cx - 23, y + 28);
  ctx.lineTo(cx + 23, y + 28);
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.stroke();
  point(cx, y + 28, color, diamond);
  put(name, cx + 32, y + 28, 30, 'left');
 };
 legend(x0 + 23, '事件', eventColor, false);
 legend(x0 + 168, '天数', dayColor, true);
 setCanvasFont(ctx, 600, 30, fontFamily);
 v3RoundPanel(
  ctx,
  x1 - measureAutospaceText(ctx, '地点', 30) - 42,
  y + 15,
  29,
  26,
  barColor,
  null,
  3,
 );
 put('地点', x1, y + 28, 30, 'right');
 left.ticks.forEach((v, i) => {
  const cy = py(v, left);
  ctx.beginPath();
  ctx.moveTo(x0, cy);
  ctx.lineTo(x1, cy);
  ctx.strokeStyle = dark ? theme.lineDark : theme.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  put(v3TickLabel(v), x0 - 10, cy, 28, 'right');
  put(v3TickLabel(right.ticks[i]), x1 + 10, cy, 28, 'left', barColor);
 });
 months.forEach((i) => {
  if (places[i])
   v3RoundPanel(
    ctx,
    px(i) - slot * 0.29,
    py(places[i], right),
    slot * 0.58,
    bottom - py(places[i], right),
    barColor,
    null,
    4,
   );
  put(i + 1 + '月', px(i), bottom + 28, 28);
 });
 if (!Math.max(...events, ...days, ...places)) {
  put('暂无月度记录', x + width / 2, (top + bottom) / 2, 29);
  return;
 }
 // A dashed second line leaves the first visible even when the counts coincide.
 for (const [values, color, diamond] of [
  [events, eventColor, false],
  [days, dayColor, true],
 ]) {
  ctx.beginPath();
  months.forEach((i) =>
   i ? ctx.lineTo(px(i), py(values[i], left)) : ctx.moveTo(px(i), py(values[i], left)),
  );
  ctx.strokeStyle = color;
  ctx.lineWidth = diamond ? 5 : 8;
  if (diamond) ctx.setLineDash([12, 12]);
  ctx.stroke();
  ctx.setLineDash([]);
  months.forEach((i) => point(px(i), py(values[i], left), color, diamond));
 }
 months.forEach((i) => {
  if (events[i] === days[i]) point(px(i), py(events[i], left), eventColor, false);
 });
}

export function v3DrawCategoryPanel(
 ctx,
 categories,
 { x, y, width, height, theme = ANNUAL_V3, dark = false, fontFamily = ANNUAL_FONT } = {},
) {
 const preferred = [
  '音乐剧',
  '现场音乐',
  '脱口秀',
  '桌游',
  '话剧',
  '展览',
  '看展',
  '电影',
  '演出',
  '运动',
  '旅行',
 ];
 const priority = (name) => (preferred.includes(name) ? preferred.indexOf(name) : preferred.length);
 const rows = (categories || [])
  .filter(([name, n]) => name && name !== '未分类' && n > 0)
  .sort((a, b) => priority(a[0]) - priority(b[0]) || b[1] - a[1])
  .slice(0, 5);
 const ink = dark ? theme.ink : theme.navy;
 if (!rows.length)
  v3Text(
   ctx,
   '暂无类别记录',
   x + 8,
   y + Math.round(height / 2) - 14,
   28,
   500,
   ink,
   'left',
   'top',
   fontFamily,
  );
 rows.forEach(([name, n], i) => {
  const cy = v3CategoryRowCenter(y, height, i),
   cx = x + 27;
  const color = dark ? [theme.mint, theme.ice, theme.coral][i % 3] : theme.iceInk;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  if (/音乐|演唱/.test(name)) {
   ctx.beginPath();
   ctx.moveTo(cx - 8, cy + 8);
   ctx.lineTo(cx - 8, cy - 11);
   ctx.lineTo(cx + 12, cy - 15);
   ctx.lineTo(cx + 12, cy + 4);
   ctx.stroke();
   for (const [dx, dy] of [
    [-13, 9],
    [7, 5],
   ]) {
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, 6, 0, Math.PI * 2);
    ctx.fill();
   }
  } else if (/桌游/.test(name)) {
   canvasRoundRect(ctx, cx - 15, cy - 15, 30, 30, 6);
   ctx.stroke();
   for (const d of [-8, 0, 8]) {
    ctx.beginPath();
    ctx.arc(cx + d, cy + d, 2.8, 0, Math.PI * 2);
    ctx.fill();
   }
  } else if (/脱口秀/.test(name)) {
   canvasRoundRect(ctx, cx - 7, cy - 17, 14, 22, 7);
   ctx.stroke();
   ctx.beginPath();
   ctx.arc(cx, cy, 13, 0, Math.PI);
   ctx.moveTo(cx, cy + 12);
   ctx.lineTo(cx, cy + 19);
   ctx.stroke();
  } else if (/看展|展览/.test(name)) {
   canvasRoundRect(ctx, cx - 17, cy - 14, 34, 28, 3);
   ctx.stroke();
   ctx.beginPath();
   ctx.arc(cx + 7, cy - 6, 3, 0, Math.PI * 2);
   ctx.fill();
   ctx.beginPath();
   ctx.moveTo(cx - 16, cy + 9);
   ctx.lineTo(cx - 6, cy - 3);
   ctx.lineTo(cx + 2, cy + 6);
   ctx.lineTo(cx + 8, cy + 1);
   ctx.lineTo(cx + 16, cy + 9);
   ctx.stroke();
  } else if (/电影/.test(name)) {
   canvasRoundRect(ctx, cx - 17, cy - 13, 34, 26, 4);
   ctx.stroke();
   ctx.beginPath();
   ctx.moveTo(cx - 5, cy - 7);
   ctx.lineTo(cx + 7, cy);
   ctx.lineTo(cx - 5, cy + 7);
   ctx.closePath();
   ctx.fill();
  } else if (/运动|健身/.test(name)) {
   ctx.beginPath();
   ctx.moveTo(cx - 16, cy);
   ctx.lineTo(cx + 16, cy);
   for (const side of [-1, 1]) {
    ctx.moveTo(cx + side * 11, cy - 12);
    ctx.lineTo(cx + side * 11, cy + 12);
    ctx.moveTo(cx + side * 16, cy - 7);
    ctx.lineTo(cx + side * 16, cy + 7);
   }
   ctx.lineWidth = 4;
   ctx.stroke();
  } else {
   ctx.beginPath();
   for (let k = 0; k < 10; k++) {
    const a = (k * Math.PI) / 5 - Math.PI / 2,
     r = k % 2 ? 8 : 17;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
   }
   ctx.closePath();
   ctx.stroke();
  }
  v3Text(
   ctx,
   fitCanvasText(ctx, name, width - 156, 34, 500, fontFamily),
   x + 58,
   cy,
   34,
   500,
   ink,
   'left',
   'middle',
   fontFamily,
  );
  v3Text(ctx, n + '次', x + width - 10, cy, 34, 650, ink, 'right', 'middle', fontFamily);
 });
}

export function drawShareInsights(
 ctx,
 report,
 { x, y, width, height, theme, dark, fontFamily = ANNUAL_FONT, compact = false },
) {
 const ink = dark ? theme.ink : theme.navy;
 const labelColor = dark ? theme.ice2 : theme.muted;
 const valueColor = dark ? theme.mint : theme.mintInk;
 const pad = 10;
 const labelSize = 36;
 const valueSize = 40;
 const headingHeight = 46;
 const headingGap = 4;
 const lineGap = 6;
 // The right panel's first label lines up with the first activity row on the
 // left; both panels now start directly below their removed title bands.
 const contentTop = v3CategoryRowCenter(y, height, 0) - 22;
 // Bottom edge of the fifth activity row on the left, keeping the memory
 // panel's last name line aligned with it and clear of the panel edge.
 const contentBottom = v3CategoryRowCenter(y, height, 4) + 34 / 2;
 const placeLines = (name) => {
  const short = String(name ?? '').replace(/^上海市(?:浦东新区|[\u4e00-\u9fff]{2}区)?(?=.{5})/u, '');
  let lines, size;
  for (size of [34, 32, 30, 28, 26]) {
   lines = v3WrapText(ctx, short, width - pad * 2, size, 500, fontFamily, true);
   if (lines.length <= 2) break;
  }
  if (lines.length > 2) {
   const bracket = short.match(/（[^（）]{1,16}）$|\([^()]{1,16}\)$/u)?.[0] || '';
   const base = bracket ? short.slice(0, short.length - bracket.length) : short;
   const branch =
    base.match(/(?:分馆|馆|店|号)?\s*[0-9０-９一二三四五六七八九十]+\s*(?:号)?(?:分馆|馆|店)?$/u)?.[0] || '';
   const tail = branch || bracket ? branch + bracket : Array.from(short).slice(-4).join('');
   const maxWidth = width - pad * 2;
   const remainingSource = short.slice(0, Math.max(0, short.length - tail.length));
   const remaining = remainingSource.startsWith(lines[0])
    ? remainingSource.slice(lines[0].length)
    : remainingSource;
   setCanvasFont(ctx, 500, size, fontFamily);
   const tailWidth = measureAutospaceText(ctx, tail, size);
   const budget = Math.max(12, maxWidth - tailWidth);
   let fitted = fitCanvasText(ctx, remaining, budget, size, 500, fontFamily);
   const overflow = measureAutospaceText(ctx, fitted + tail, size) - maxWidth;
   if (overflow > 0)
    fitted = fitCanvasText(
     ctx,
     remaining,
     Math.max(12, budget - overflow - 0.01),
     size,
     500,
     fontFamily,
    );
   lines = [lines[0], fitted + tail];
  }
  return { lines, size };
 };
 const blocks = [];
 const most = report.mostPlacesDay;
 if (most) {
  blocks.push({
   label: '单日足迹之最',
   value: formatMemoryDay(most.day, report.custom) + ' · ' + most.count + '个地点',
   lines: [],
  });
 }
 const first = report.top?.[0];
 if (first)
  blocks.push({
   label: report.custom ? '时段据点' : '年度据点',
   value: first[1] + '次',
   ...placeLines(first[0]),
  });
 const far = report.farthestPlace;
 if (far) {
  const value = formatMemoryDistance(far.km);
  blocks.push({ label: '最远足迹', value, ...placeLines(far.name) });
 }
 if (!blocks.length) {
  v3Text(
   ctx,
   '暂无地点记录',
   x + pad,
   contentTop + 5,
   34,
   500,
   dark ? theme.ice2 : theme.muted,
   'left',
   'top',
   fontFamily,
  );
  return;
 }
 const blockHeight = (block) =>
  block.lines.length
   ? headingHeight + headingGap + block.lines.length * (block.size + lineGap) - lineGap
   : headingHeight;
 const total = blocks.reduce((sum, block) => sum + blockHeight(block), 0);
 const gap =
  blocks.length > 1 ? (compact ? 22 : (contentBottom - contentTop - total) / (blocks.length - 1)) : 0;
 let cursor = contentTop;
 blocks.forEach((block) => {
  const labelWidth = (() => {
   setCanvasFont(ctx, 650, labelSize, fontFamily);
   return measureAutospaceText(ctx, block.label, labelSize);
  })();
  v3Text(
   ctx,
   block.label,
   x + pad,
   cursor + (headingHeight - labelSize) / 2,
   labelSize,
   650,
   labelColor,
   'left',
   'top',
   fontFamily,
  );
  const maxValueWidth = Math.max(96, width - pad * 2 - labelWidth - 16);
  let size = valueSize;
  setCanvasFont(ctx, 800, size, fontFamily);
  while (size > 28 && measureAutospaceText(ctx, block.value, size) > maxValueWidth) {
   size -= 2;
   setCanvasFont(ctx, 800, size, fontFamily);
  }
  const value =
   measureAutospaceText(ctx, block.value, size) > maxValueWidth
    ? fitCanvasText(ctx, block.value, maxValueWidth, size, 800, fontFamily)
    : block.value;
  v3Text(
   ctx,
   value,
   x + width - pad,
   cursor + (headingHeight - size) / 2,
   size,
   800,
   valueColor,
   'right',
   'top',
   fontFamily,
  );
  block.lines.forEach((line, index) => {
   const lineY = cursor + headingHeight + headingGap + index * (block.size + lineGap);
   v3Text(ctx, line, x + pad, lineY, block.size, 500, ink, 'left', 'top', fontFamily);
  });
  cursor += blockHeight(block) + gap;
 });
}

export function nationalKey(ctx, report, rect, paint = true, autospace = false) {
 const overseas = v3OverseasText(report);
 if (!overseas) return null;
 const lines = v3WrapText(ctx, '境外：' + overseas, 426, 26, 650, ANNUAL_FONT, autospace);
 const left = rect.x + 16,
  top = rect.y + 14;
 const width = Math.max(
  ...lines.map((line) =>
   autospace ? measureAutospaceText(ctx, line, 26) : ctx.measureText(line).width,
  ),
 );
 if (paint) {
  ctx.save();
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.strokeStyle = '#F5FFFB';
  setCanvasFont(ctx, 650, 26, ANNUAL_FONT);
  lines.forEach((line, i) => {
   const y = top + i * 33;
   if (autospace) drawAutospaceText(ctx, line, left, y, 26, { stroke: true, fill: false });
   else ctx.strokeText?.(line, left, y);
   v3Text(
    ctx,
    line,
    left,
    y,
    26,
    650,
    '#064C47',
    'left',
    'top',
    ANNUAL_FONT,
    autospace,
   );
  });
  ctx.restore();
 }
 return { left, top, right: left + width + 8, bottom: top + lines.length * 33 + 8 };
}

export function drawMapCredit(ctx, rect, theme) {
 if (!rect) return;
 ctx.save();
 setCanvasFont(ctx, 600, 21, ANNUAL_FONT);
 ctx.textBaseline = 'top';
 ctx.textAlign = 'right';
 ctx.lineJoin = 'round';
 ctx.lineWidth = 5;
 ctx.strokeStyle = '#fff';
 ctx.fillStyle = theme.navy;
 const x = rect.x + rect.width - 10,
  y = rect.y + rect.height - 32;
 drawAutospaceText(ctx, mapAttribution, x, y, 21, { stroke: true, fill: false });
 drawAutospaceText(ctx, mapAttribution, x, y, 21);
 ctx.restore();
}

function v3WrapText(ctx, value, maxWidth, size, weight, fontFamily, autospace = false) {
 setCanvasFont(ctx, weight, size, fontFamily);
 const widthOf = (text) =>
  autospace ? measureAutospaceText(ctx, text, size) : ctx.measureText(text).width;
 const lines = [];
 let line = '';
 // Keep a branch suffix together, even when the name spans several lines.
 const parts = String(value).match(/（[^（）]+）|\([^()]+\)|./gu) || [];
 for (const part of parts) {
  const tokens = widthOf(part) > maxWidth ? Array.from(part) : [part];
  for (const token of tokens) {
   if (line && widthOf(line + token) > maxWidth) {
    lines.push(line);
    line = '';
   }
   line += token;
  }
 }
 if (line) lines.push(line);
 return lines.length ? lines : [''];
}

// Stroke the current leader path twice so it remains visible over roads and fills.
export function strokeMapLeader(ctx, color, width) {
 ctx.strokeStyle = 'rgba(255,255,255,0.85)';
 ctx.lineWidth = width + Math.max(1.2, width * 0.8);
 ctx.stroke();
 ctx.strokeStyle = color;
 ctx.lineWidth = width;
 ctx.stroke();
}

export function v3DrawShanghaiTopLabels(
 ctx,
 markers,
 {
  mapRect,
  logicalWidth = 552,
  logicalHeight = 547,
  districtLabels = [],
  avoidRects = [],
  theme = ANNUAL_V3,
  fontFamily = ANNUAL_FONT,
  limit = 10,
  onlyRanked = false,
  reserveCredit = true,
  halo = 'rgba(255,255,255,0.95)',
  textColor = null,
  labelScale = 1,
 } = {},
) {
 const all = Array.isArray(markers)
  ? markers.filter((m) => m && Number.isFinite(m.x) && Number.isFinite(m.y))
  : [];
 if (!mapRect) return { labels: [] };
 const s = Math.max(0.25, Math.min(2, Number(labelScale) || 1));
 const sx = mapRect.width / logicalWidth;
 const sy = mapRect.height / logicalHeight;
 const scale = Math.max(sx, sy);
 const markerBoxes = all.map((m) => {
  const mx = mapRect.x + m.x * sx;
  const my = mapRect.y + m.y * sy;
  const radius = Math.max(6, (Number.isFinite(m.radius) ? m.radius : 5) * scale) + 4;
  return { left: mx - radius, right: mx + radius, top: my - radius, bottom: my + radius };
 });
 const mergeRadius = Math.max(4, 6 * s);
 const candidates = all
  .filter((m) => m.name && (!onlyRanked || Number.isFinite(m.rank)))
  .sort((a, b) => (b.count || 1) - (a.count || 1) || (a.rank || 11) - (b.rank || 11));
 const points = [];
 for (const marker of candidates) {
  if (points.length >= Math.max(0, limit)) break;
  const x = mapRect.x + marker.x * sx;
  const y = mapRect.y + marker.y * sy;
  const near = onlyRanked
   ? null
   : points.find((point) => Math.hypot(point.x - x, point.y - y) <= mergeRadius);
  if (near) {
   near.members.push(marker.name);
   near.count += Math.max(1, Number(marker.count) || 1);
   continue;
  }
  points.push({
   rank: points.length + 1,
   name: marker.name,
   x,
   y,
   radius: Math.max(5, (Number.isFinite(marker.radius) ? marker.radius : 6) * scale),
   count: Math.max(1, Number(marker.count) || 1),
   members: [marker.name],
  });
 }

 const layoutLabel = (name, rank) => {
  const short = String(name).replace(/^上海市(?:浦东新区|[\u4e00-\u9fff]{2}区)?(?=.{5})/u, '');
  const sizes = (rank <= 5 ? [32, 30, 28, 26, 24] : [28, 26, 24]).map((value) =>
   Math.max(9, Math.round(value * s)),
  );
  const minSize = sizes[sizes.length - 1];
  const wrapWidth = Math.max(48, Math.round(338 * s));
  const lineGap = Math.max(1, Math.round(4 * s));
  for (const size of sizes) {
   const lines = v3WrapText(ctx, short, wrapWidth, size, 600, fontFamily);
   if (
    lines.length <= 2 ||
    (size <= Math.max(9, Math.round(28 * s)) && lines.length <= 3) ||
    size === minSize
   ) {
    const maxW = Math.max(...lines.map((line) => ctx.measureText(line).width));
    return {
     size,
     lines,
     width: Math.ceil(maxW) + Math.max(9, Math.round((rank <= 5 ? 66 : 20) * s)),
     height: lines.length * (size + lineGap) + Math.max(4, Math.round(14 * s)),
     lineHeight: size + lineGap,
    };
   }
  }
  return {
   size: Math.max(9, Math.round(12 * s)),
   lines: [name],
   width: Math.max(60, Math.round(220 * s)),
   height: Math.max(14, Math.round(28 * s)),
   lineHeight: Math.max(9, Math.round(16 * s)),
  };
 };
 const items = points.map((point) => ({ ...point, layout: layoutLabel(point.name, point.rank) }));
 const inset = Math.max(2, Math.round(4 * s));
 const reservePad = Math.max(2, Math.round(5 * s));
 const bounds = {
  left: mapRect.x + inset,
  top: mapRect.y + inset,
  right: mapRect.x + mapRect.width - inset,
  bottom: mapRect.y + mapRect.height - inset,
 };
 const reserved = (avoidRects || []).map((rect) =>
  rect.width !== undefined
   ? {
      left: rect.x - reservePad,
      right: rect.x + rect.width + reservePad,
      top: rect.y - reservePad,
      bottom: rect.y + rect.height + reservePad,
     }
   : {
      left: rect.left - reservePad,
      right: rect.right + reservePad,
      top: rect.top - reservePad,
      bottom: rect.bottom + reservePad,
     },
 );
 if (reserveCredit)
  reserved.push({
   left: bounds.right - Math.round(445 * s),
   right: bounds.right,
   top: bounds.bottom - Math.round(43 * s),
   bottom: bounds.bottom,
  });
 const placed = [];
 const labels = [];
 const leaders = [];
 const leaderPad = Math.max(1.5, 3 * s);
 const leaderBounds = (item, box) => {
  const x = Math.max(box.left, Math.min(box.right, item.x));
  const y = Math.max(box.top, Math.min(box.bottom, item.y));
  return {
   left: Math.min(item.x, x) - leaderPad,
   right: Math.max(item.x, x) + leaderPad,
   top: Math.min(item.y, y) - leaderPad,
   bottom: Math.max(item.y, y) + leaderPad,
  };
 };
 const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
 const textLineGap = Math.max(1, Math.round(4 * s));
 const leaderTextGap = Math.max(1.5, 2.5 * s);
 const glyphBoxes = (item, box) => {
  const textX = box.left + (item.rank <= 5 ? 54 * s : 10 * s);
  const top = box.top + 7 * s;
  setCanvasFont(ctx, 600, item.layout.size, fontFamily);
  return item.layout.lines.map((line, index) => {
   const width = ctx.measureText(line).width;
   const lineTop = top + index * (item.layout.size + textLineGap);
   return { left: textX, top: lineTop, right: textX + width, bottom: lineTop + item.layout.size };
  });
 };
 const segmentHitsRect = (x1, y1, x2, y2, rect) => {
  const dx = x2 - x1,
   dy = y2 - y1;
  let t0 = 0,
   t1 = 1;
  for (const [p, q] of [
   [-dx, x1 - rect.left],
   [dx, rect.right - x1],
   [-dy, y1 - rect.top],
   [dy, rect.bottom - y1],
  ]) {
   if (p === 0) {
    if (q < 0) return false;
    continue;
   }
   const t = q / p;
   if (p < 0) {
    if (t > t1) return false;
    if (t > t0) t0 = t;
   } else {
    if (t < t0) return false;
    if (t < t1) t1 = t;
   }
  }
  return t0 < t1;
 };
 const leaderTarget = (item, box) => {
  const glyphs = glyphBoxes(item, box);
  const fallback = {
   x: Math.max(box.left, Math.min(box.right, item.x)),
   y: Math.max(box.top, Math.min(box.bottom, item.y)),
  };
  if (onlyRanked) return fallback;
  let best = null;
  for (const glyph of glyphs) {
   const expanded = {
    left: glyph.left - leaderTextGap,
    right: glyph.right + leaderTextGap,
    top: glyph.top - leaderTextGap,
    bottom: glyph.bottom + leaderTextGap,
   };
   const candidates = [
    { x: Math.max(expanded.left, Math.min(expanded.right, item.x)), y: expanded.top },
    { x: Math.max(expanded.left, Math.min(expanded.right, item.x)), y: expanded.bottom },
    { x: expanded.left, y: Math.max(expanded.top, Math.min(expanded.bottom, item.y)) },
    { x: expanded.right, y: Math.max(expanded.top, Math.min(expanded.bottom, item.y)) },
   ];
   for (const point of candidates) {
    if (point.x < box.left || point.x > box.right || point.y < box.top || point.y > box.bottom) continue;
    const distance = Math.hypot(point.x - item.x, point.y - item.y);
    if (best && distance >= best.distance) continue;
    if (
     glyphs.some((line) =>
      segmentHitsRect(item.x, item.y, point.x, point.y, {
       left: line.left + 0.5,
       right: line.right - 0.5,
       top: line.top + 0.5,
       bottom: line.bottom - 0.5,
      }),
     )
    )
     continue;
    best = { ...point, distance };
   }
  }
  return best || fallback;
 };
 for (const item of items) {
  const { width, height, lines, size } = item.layout;
  // Find a nearby free rectangle. Crossing a leader is a last resort, never
  // cover another label, a marker, the inset or the attribution.
  let spot = null,
   best = Infinity;
  const obstacles = [...markerBoxes, ...reserved, ...placed];
  const consider = (left, top) => {
   const box = { left, top, right: left + width, bottom: top + height };
   if (
    box.left < bounds.left ||
    box.right > bounds.right ||
    box.top < bounds.top ||
    box.bottom > bounds.bottom
   )
    return;
   if (obstacles.some((r) => overlap(box, r))) return;
   const line = leaderBounds(item, box);
   const distance = Math.hypot(line.right - line.left, line.bottom - line.top);
   const offset = Math.hypot(left + width / 2 - item.x, top + height / 2 - item.y);
   let cost = distance + 0.14 * offset;
   if (cost >= best) return;
   if (leaders.some((l) => overlap(box, l))) cost += 360 * s;
   if (placed.some((r) => overlap(line, r))) cost += 320 * s;
   if (reserved.some((r) => overlap(line, r))) cost += 500 * s;
   if (leaders.some((l) => overlap(l, line))) cost += 70 * s;
   if (cost < best) {
    best = cost;
    spot = box;
   }
  };
  for (const gap of [23, 36, 54, 82, 120, 166, 225, 290, 360, 445].map((value) => Math.max(8, value * s))) {
   for (const t of [0.5, 0.25, 0.75, 0, 1]) {
    consider(item.x - width * t, item.y - gap - height);
    consider(item.x - width * t, item.y + gap);
    consider(item.x - gap - width, item.y - height * t);
    consider(item.x + gap, item.y - height * t);
   }
  }
  if (best > 100 * s) {
   for (let top = bounds.top; top + height <= bounds.bottom; top += Math.max(4, Math.round(14 * s)))
    for (let left = bounds.left; left + width <= bounds.right; left += Math.max(4, Math.round(16 * s)))
     consider(left, top);
  }
  if (!spot) continue;
  leaders.push(leaderBounds(item, spot));
  const placedPad = Math.max(2, 10 * s);
  placed.push({
   left: spot.left - placedPad,
   top: spot.top - placedPad,
   right: spot.right + placedPad,
   bottom: spot.bottom + placedPad,
  });
  const target = leaderTarget(item, spot);
  ctx.beginPath();
  ctx.moveTo(item.x, item.y);
  ctx.lineTo(target.x, target.y);
  strokeMapLeader(
   ctx,
   item.rank <= 5 ? theme.coral : theme.accent,
   Math.max(1.2, (item.rank <= 5 ? 3 : 2) * s),
  );
  labels.push({
   name: item.name,
   rank: item.rank,
   box: spot,
   lines,
   size,
   leaderEnd: target,
   count: item.count,
   members: item.members,
   merged: item.members.length > 1,
  });
 }
 // District names yield to the actual places, the inset and the attribution.
 const districts = districtLabels.map((d) => ({
  name: d.name,
  x: mapRect.x + d.x * sx,
  y: mapRect.y + d.y * sy,
  w: d.name.length * Math.max(9, Math.round(27 * s)) + Math.max(4, Math.round(10 * s)),
  h: Math.max(12, Math.round(36 * s)),
 }));
 for (const d of layoutMapLabels(districts, mapRect, {
  maxShift: 40,
  obstacles: [...markerBoxes, ...placed, ...leaders, ...reserved],
 })) {
  v3Text(
   ctx,
   d.name,
   d.x,
   d.y,
   Math.max(9, Math.round(27 * s)),
   600,
   '#819CAE',
   'center',
   'middle',
   fontFamily,
  );
 }
 // Paint all labels last so a fallback leader can never strike through text.
 const lineGap = Math.max(1, Math.round(4 * s));
 for (const { box: spot, lines, size, rank } of labels) {
  const cx = spot.left + 27 * s,
   cy = spot.top + 26 * s;
  if (rank <= 5) {
   ctx.beginPath();
   ctx.moveTo(cx - 15 * s, cy - 22 * s);
   ctx.lineTo(cx - 4 * s, cy - 22 * s);
   ctx.lineTo(cx + 3 * s, cy - 8 * s);
   ctx.lineTo(cx + 6 * s, cy - 22 * s);
   ctx.lineTo(cx + 16 * s, cy - 22 * s);
   ctx.lineTo(cx, cy + 6 * s);
   ctx.closePath();
   ctx.fillStyle = rank <= 3 ? '#BB4321' : '#6B7B83';
   ctx.fill();
   ctx.beginPath();
   ctx.arc(cx, cy + 3 * s, 17 * s, 0, 2 * Math.PI);
   ctx.fillStyle = ['#FFD04D', '#CCD8E0', '#DB905A', '#EEECE7', '#EEECE7'][rank - 1];
   ctx.fill();
   ctx.strokeStyle = '#FFFFFF';
   ctx.lineWidth = Math.max(1, 3 * s);
   ctx.stroke();
   v3Text(
    ctx,
    rank,
    cx,
    cy + 3 * s,
    Math.max(9, Math.round(24 * s)),
    800,
    rank <= 3 ? '#4B301C' : '#374752',
    'center',
    'middle',
    fontFamily,
   );
  }
  const textX = spot.left + (rank <= 5 ? 54 * s : 10 * s);
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, 7 * s);
  ctx.strokeStyle = halo;
  setCanvasFont(ctx, 600, size, fontFamily);
  ctx.fillStyle = textColor || theme.navy;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach((line, lineIndex) => {
   ctx.strokeText?.(line, textX, spot.top + 7 * s + lineIndex * (size + lineGap));
   ctx.fillText(line, textX, spot.top + 7 * s + lineIndex * (size + lineGap));
  });
 }
 ctx.textAlign = 'left';
 ctx.textBaseline = 'top';
 return { labels };
}

export function reportPeriodLabel(report) {
 if (report?.custom && report.dates) return report.dates;
 const start = report?.start;
 if (start instanceof Date && !isNaN(start)) {
  const startYear = start.getFullYear();
  const end = report?.end;
  if (end instanceof Date && !isNaN(end) && end.getFullYear() !== startYear)
   return startYear + ' — ' + end.getFullYear();
  return startYear + '年';
 }
 return report?.dates || '';
}

export function reportIsCurrentYear(report, now = new Date()) {
 return Boolean(
  report &&
  !report.custom &&
  report.start instanceof Date &&
  !isNaN(report.start) &&
  report.start.getFullYear() === now.getFullYear(),
 );
}

export function reportPeriodWord(report, now = new Date()) {
 if (!report || report.custom) return '';
 if (report.start instanceof Date && !isNaN(report.start)) {
  const year = report.start.getFullYear();
  return year === now.getFullYear() ? '今年' : year + '年';
 }
 return '';
}

export function annualSummaryModel(report = {}) {
 const stats = Array.isArray(report.stats) ? report.stats : [];
 const numberFor = (label) => {
  for (const entry of stats) {
   if (entry && entry[0] === label) {
    const value = Number(entry[1]);
    if (Number.isFinite(value)) return value;
   }
  }
  return null;
 };
 const totalPlaces = numberFor('地点') ?? numberFor('到访地点') ?? 0;
 const activeDays = numberFor('天数') ?? numberFor('记录天数') ?? 0;
 const insights = report.insights || {};
 const revisits = Array.isArray(insights.revisits) ? insights.revisits.length : 0;
 const newRevisits = Number.isFinite(insights.newRevisits) ? insights.newRevisits : null;
 const rawNewCount = report.details?.places?.newCount ?? report.newPlaces?.length;
 const hasNewCount = Number.isFinite(rawNewCount);
 const custom = Boolean(report.custom) || !hasNewCount;
 const newCount = hasNewCount ? rawNewCount : 0;
 const ratio = totalPlaces > 0 ? Math.min(1, Math.max(0, (custom ? revisits : newCount) / totalPlaces)) : 0;
 const weekendDays = Number.isFinite(insights.weekendDays) ? insights.weekendDays : null;
 let deltaText = '';
 if (!custom && Number.isFinite(report.delta)) {
  const period = report.deltaBasis === 'year' ? '上年整年' : '上年同期';
  if (report.delta > 0) deltaText = '比' + period + '多 ' + report.delta + '件';
  else if (report.delta < 0) deltaText = '比' + period + '少 ' + -report.delta + '件';
  else deltaText = '与' + period + '持平';
 }
 const lines = [];
 lines.push(custom ? '重访 ' + revisits + '个' : '首次记录 ' + newCount + '个');
 if (!custom) {
  lines.push('重访 ' + revisits + '个' + (newRevisits === null ? '' : '（新增' + newRevisits + '个）'));
 } else if (weekendDays !== null) {
  const percent = activeDays > 0 ? Math.round((weekendDays / activeDays) * 100) + '%' : '';
  lines.push('周末活跃 ' + weekendDays + '天' + (percent ? ' · 占活跃日 ' + percent : ''));
 }
 if (!custom) {
  const pieces = [];
  if (deltaText) pieces.push(deltaText);
  if (weekendDays !== null) pieces.push('周末活跃 ' + weekendDays + '天');
  if (pieces.length) lines.push(pieces.join(' · '));
 }
 return {
  totalPlaces,
  activeDays,
  revisits,
  newRevisits,
  newCount,
  custom,
  ratio,
  ratioPercent: (ratio * 100).toFixed(1) + '%',
  ratioLabel: custom ? '重访占比' : '首次记录占比',
  weekendDays,
  deltaText,
  lines,
 };
}
