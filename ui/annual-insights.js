// Page-only helpers for the interactive annual review dialog.
// They derive month details, the weekday breakdown and extra memories from the
// same occurrence rows as the shared report, keeping the interactive additions
// out of the report object and the PNG renderers.
import { occurrenceCounts, rowPartners } from '../lib/travel.js';
import { classifyActivity } from '../lib/activity.js';

export const annualWeekdayLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const DAY_MS = 86400000;

export function annualWeekdayCounts(rows) {
 const days = new Set();
 for (const row of rows || []) if (Number.isFinite(row.day)) days.add(row.day);
 const counts = Array(7).fill(0);
 for (const day of days) counts[(new Date(day).getUTCDay() + 6) % 7]++;
 return {
  counts,
  labels: annualWeekdayLabels,
  weekend: counts[5] + counts[6],
  total: days.size,
 };
}

export function annualCategoryLabel(activity) {
 return activity?.label === '打麻将' ? '桌游' : activity?.label;
}

export function annualDayText(day, includeYear = false) {
 const date = new Date(day);
 if (!Number.isFinite(date.getTime())) return '';
 return (
  (includeYear ? date.getUTCFullYear() + '年' : '') +
  (date.getUTCMonth() + 1) +
  '月' +
  date.getUTCDate() +
  '日'
 );
}

export function annualDayRangeText(start, end, includeYear = false) {
 const first = new Date(start),
  last = new Date(end);
 if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime())) return '';
 if (includeYear) return annualDayText(start, true) + '–' + annualDayText(end, true);
 if (first.getUTCMonth() === last.getUTCMonth()) return annualDayText(start) + '–' + last.getUTCDate() + '日';
 return annualDayText(start) + '–' + annualDayText(end);
}

// Multi-year heatmap half-year starts carry the four-digit year and month,
// later months in the same half-year stay compact, and hover text always
// keeps the full year and month.
export function annualMonthLabel(year, month, includeYear = false) {
 return {
  text: (includeYear ? year + '年' : '') + (month + 1) + '月',
  title: year + '年' + (month + 1) + '月',
 };
}

// Monthly breakdown behind the clickable month bars: events are anchored to
// their first valid in-period day, days are distinct dates, places reuse the
// occurrence count keys, and partners are distinct names per month. Months
// merge across years, so day details keep both years when the period crosses
// a year boundary.
export function annualMonthDetails(rows, mergeSameDay = false) {
 const events = Array.from({ length: 12 }, () => []);
 const days = Array.from({ length: 12 }, () => new Set());
 const monthRows = Array.from({ length: 12 }, () => []);
 const anchors = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row.day)) continue;
  const month = new Date(row.day).getUTCMonth();
  if (!Number.isInteger(month) || month < 0 || month > 11) continue;
  monthRows[month].push(row);
  days[month].add(row.day);
  const previous = anchors.get(row.event);
  if (previous === undefined || row.day < previous) anchors.set(row.event, row.day);
 }
 for (const [event, day] of anchors) {
  const month = new Date(day).getUTCMonth();
  events[month].push({ day, title: event?.title || '事件', event });
 }
 const order = (map) =>
  [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN')).map(([name]) => name);
 const places = [],
  partners = [];
 for (let month = 0; month < 12; month++) {
  events[month].sort((a, b) => a.day - b.day || a.title.localeCompare(b.title, 'zh-CN'));
  places.push(order(occurrenceCounts(monthRows[month], (row) => row.places || [], mergeSameDay)));
  partners.push(order(occurrenceCounts(monthRows[month], (row) => rowPartners(row), mergeSameDay)));
 }
 return {
  events,
  days: days.map((set) => [...set].sort((a, b) => a - b)),
  places,
  partners,
 };
}
// Lazy single-month variant: the overview does not build or sort month details
// until a month is actually opened.
export function annualMonthDetail(rows, month, mergeSameDay = false, year = null) {
 const monthEvents = [],
  days = new Set(),
  monthRows = [],
  anchors = new Map();
 // Anchor every occurrence once across the whole period before selecting the
 // month, so a multi-day event spanning months is never counted in two months.
 for (const row of rows || []) {
  if (!Number.isFinite(row.day)) continue;
  const previous = anchors.get(row.event);
  if (previous === undefined || row.day < previous) anchors.set(row.event, row.day);
 }
 for (const row of rows || []) {
  if (!Number.isFinite(row.day)) continue;
  const date = new Date(row.day);
  if (date.getUTCMonth() !== month) continue;
  if (year != null && date.getUTCFullYear() !== year) continue;
  monthRows.push(row);
  days.add(row.day);
 }
 for (const [event, day] of anchors) {
  const date = new Date(day);
  if (date.getUTCMonth() !== month || (year != null && date.getUTCFullYear() !== year)) continue;
  monthEvents.push({ day, title: event?.title || '事件', event });
 }
 const order = (map) =>
  [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN')).map(([name]) => name);
 monthEvents.sort((a, b) => a.day - b.day || a.title.localeCompare(b.title, 'zh-CN'));
 return {
  events: monthEvents,
  days: [...days].sort((a, b) => a - b),
  places: order(occurrenceCounts(monthRows, (row) => row.places || [], mergeSameDay)),
  partners: order(occurrenceCounts(monthRows, (row) => rowPartners(row), mergeSameDay)),
 };
}

// Monthly overview rows reuse the review口径: events count once at their
// earliest valid day, days are distinct dates, places/partners use occurrence
// counts. Standard years always list twelve months; custom ranges list each
// calendar month they touch and keep different years apart.
export function annualOverviewRows(rows, period, mergeSameDay = false) {
 const { start, end, custom } = period;
 const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
 const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
 const list = [];
 const index = new Map();
 const add = (year, month) => {
  const key = year + '-' + month;
  if (index.has(key)) return;
  index.set(key, list.length);
  list.push({ year, month, events: 0, days: 0, places: 0, partners: 0, rows: [] });
 };
 if (!custom) {
  for (let month = 0; month < 12; month++) add(start.getFullYear(), month);
 } else {
  const last = end.getFullYear() * 12 + end.getMonth();
  for (let total = start.getFullYear() * 12 + start.getMonth(); total <= last; total++)
   add(Math.floor(total / 12), total % 12);
 }
 const anchors = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row.day) || row.day < startDay || row.day > endDay) continue;
  const date = new Date(row.day);
  const bucket = list[index.get(date.getUTCFullYear() + '-' + date.getUTCMonth())];
  if (!bucket) continue;
  bucket.rows.push(row);
  const previous = anchors.get(row.event);
  if (previous === undefined || row.day < previous) anchors.set(row.event, row.day);
 }
 for (const day of anchors.values()) {
  const date = new Date(day);
  const bucket = list[index.get(date.getUTCFullYear() + '-' + date.getUTCMonth())];
  if (bucket) bucket.events++;
 }
 for (const bucket of list) {
  const { rows: monthRows } = bucket;
  bucket.days = new Set(monthRows.map((row) => row.day)).size;
  bucket.places = occurrenceCounts(monthRows, (row) => row.places || [], mergeSameDay).size;
  bucket.partners = occurrenceCounts(monthRows, (row) => rowPartners(row), mergeSameDay).size;
  delete bucket.rows;
 }
 return list;
}

// Yearly breakdown for custom review periods: events anchor to their earliest
// in-period valid day, days are distinct dates per year, places reuse the
// occurrence-count keys, and partners are distinct names per year. Every
// natural year touched by the period is listed in ascending order.
export function annualYearMetricValues(rows, period, mergeSameDay = false) {
 const startDay = Date.UTC(period.start.getFullYear(), period.start.getMonth(), period.start.getDate());
 const endDay = Date.UTC(period.end.getFullYear(), period.end.getMonth(), period.end.getDate());
 const years = [];
 for (let year = period.start.getFullYear(); year <= period.end.getFullYear(); year++) years.push(year);
 const buckets = new Map(years.map((year) => [year, { rows: [], days: new Set(), partners: new Set() }]));
 const anchors = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row.day) || row.day < startDay || row.day > endDay) continue;
  const bucket = buckets.get(new Date(row.day).getUTCFullYear());
  if (!bucket) continue;
  bucket.rows.push(row);
  bucket.days.add(row.day);
  const previous = anchors.get(row.event);
  if (previous === undefined || row.day < previous) anchors.set(row.event, row.day);
  for (const name of new Set(rowPartners(row))) bucket.partners.add(name);
 }
 const eventCounts = new Map(years.map((year) => [year, 0]));
 for (const day of anchors.values()) {
  const year = new Date(day).getUTCFullYear();
  if (eventCounts.has(year)) eventCounts.set(year, eventCounts.get(year) + 1);
 }
 const values = { years, events: [], days: [], places: [], partners: [] };
 for (const year of years) {
  const bucket = buckets.get(year);
  values.events.push(eventCounts.get(year));
  values.days.push(bucket.days.size);
  values.places.push(occurrenceCounts(bucket.rows, (row) => row.places || [], mergeSameDay).size);
  values.partners.push(bucket.partners.size);
 }
 return values;
}

// Natural-year summary for custom review periods: one item per touched year
// with totals and the in-range event records anchored to their earliest valid
// day. This is the single yearly aggregation used by the review homepage and
// metric details; monthly detail stays only in the active days heatmap.
export function annualYearSummaries(rows, period, mergeSameDay = false) {
 const summary = annualYearMonthSummary(rows, period, mergeSameDay);
 const startDay = Date.UTC(period.start.getFullYear(), period.start.getMonth(), period.start.getDate());
 const endDay = Date.UTC(period.end.getFullYear(), period.end.getMonth(), period.end.getDate());
 const anchors = new Map();
 const placesByEventDay = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row?.day) || row.day < startDay || row.day > endDay) continue;
  const previous = anchors.get(row.event);
  if (previous === undefined || row.day < previous) anchors.set(row.event, row.day);
  const placeNames = new Set(row.places || []);
  const key = row.event;
  let byDay = placesByEventDay.get(key);
  if (!byDay) placesByEventDay.set(key, (byDay = new Map()));
  for (const place of placeNames) {
   let set = byDay.get(row.day);
   if (!set) byDay.set(row.day, (set = new Set()));
   set.add(place);
  }
 }
 const recordsByYear = new Map(summary.years.map((year) => [year.year, []]));
 for (const [event, day] of anchors) {
  const year = new Date(day).getUTCFullYear();
  const records = recordsByYear.get(year);
  if (!records) continue;
  const places = [...(placesByEventDay.get(event)?.get(day) || [])];
  records.push({ day, event, places, title: event?.title || '事件' });
 }
 return {
  years: summary.years.map((year) => {
   const records = (recordsByYear.get(year.year) || []).sort(
    (a, b) => a.day - b.day || a.title.localeCompare(b.title, 'zh-CN'),
   );
   return {
    year: year.year,
    events: records.length,
    days: year.totals.days,
    places: year.totals.places,
    partners: year.totals.partners,
    records,
   };
  }),
 };
}

// Year-by-year monthly summary for custom review periods. Every natural year
// touched by the range keeps twelve calendar months; months outside the
// selected dates are marked separately from in-range zero months, and the
// first/last partial months only count days clipped to the selected period.
export function annualYearMonthSummary(rows, period, mergeSameDay = false) {
 const startDay = Date.UTC(period.start.getFullYear(), period.start.getMonth(), period.start.getDate());
 const endDay = Date.UTC(period.end.getFullYear(), period.end.getMonth(), period.end.getDate());
 const years = [];
 for (let year = period.start.getFullYear(); year <= period.end.getFullYear(); year++) years.push(year);
 const buckets = new Map(
  years.map((year) => [
   year,
   {
    rows: Array.from({ length: 12 }, () => []),
    days: Array.from({ length: 12 }, () => new Set()),
   },
  ]),
 );
 const anchors = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row?.day) || row.day < startDay || row.day > endDay) continue;
  const date = new Date(row.day);
  const bucket = buckets.get(date.getUTCFullYear());
  if (!bucket) continue;
  bucket.rows[date.getUTCMonth()].push(row);
  bucket.days[date.getUTCMonth()].add(row.day);
  const previous = anchors.get(row.event);
  if (previous === undefined || row.day < previous) anchors.set(row.event, row.day);
 }
 const eventCounts = new Map();
 for (const anchor of anchors.values()) {
  const date = new Date(anchor);
  const key = date.getUTCFullYear() + '-' + date.getUTCMonth();
  eventCounts.set(key, (eventCounts.get(key) || 0) + 1);
 }
 const summaryYears = years.map((year) => {
  const bucket = buckets.get(year);
  const months = Array.from({ length: 12 }, (_, month) => {
   const monthStart = Date.UTC(year, month, 1);
   const monthEnd = Date.UTC(year, month + 1, 0);
   const inRange = monthEnd >= startDay && monthStart <= endDay;
   const monthRows = inRange ? bucket.rows[month] : [];
   const events = inRange ? eventCounts.get(year + '-' + month) || 0 : 0;
   const days = inRange ? bucket.days[month].size : 0;
   const places = inRange ? occurrenceCounts(monthRows, (row) => row.places || [], mergeSameDay).size : 0;
   const partners = inRange ? occurrenceCounts(monthRows, (row) => rowPartners(row), mergeSameDay).size : 0;
   const clipped = inRange && (monthStart < startDay || monthEnd > endDay);
   return {
    year,
    month,
    key: year + '-' + String(month + 1).padStart(2, '0'),
    inRange,
    outside: !inRange,
    zero: inRange && !events && !days && !places && !partners,
    clipped,
    events,
    days,
    places,
    partners,
   };
  });
  return {
   year,
   months,
   totals: {
    events: months.reduce((sum, month) => sum + month.events, 0),
    days: months.reduce((sum, month) => sum + month.days, 0),
    places: new Set(bucket.rows.flatMap((monthRows) => monthRows.flatMap((row) => row.places || []))).size,
    partners: new Set(bucket.rows.flatMap((monthRows) => monthRows.flatMap((row) => rowPartners(row)))).size,
   },
  };
 });
 return { years: summaryYears };
}

// Month-by-year activity matrix for custom review periods: twelve month
// columns, one row per touched year, every cell is that year-month. Outside
// months remain visually distinct from in-range zero months, and the first and
// last partial months are clipped to the selected date range.
export function annualMonthYearHeatmap(rows, period) {
 const summary = annualYearMonthSummary(rows, period, false);
 const cells = summary.years.flatMap((year) => year.months);
 const active = cells.filter((cell) => cell.inRange && cell.days > 0).map((cell) => cell.days);
 const minCount = active.length ? Math.min(...active) : 0;
 const maxCount = active.length ? Math.max(...active) : 0;
 return {
  years: summary.years.map((year) => ({
   year: year.year,
   cells: year.months.map((cell) => ({
    ...cell,
    count: cell.days,
    state: cell.outside ? 'outside' : cell.days > 0 ? 'active' : 'zero',
   })),
  })),
  minCount,
  maxCount,
  hasOutside: cells.some((cell) => cell.outside),
  hasZero: cells.some((cell) => cell.inRange && cell.days === 0),
 };
}

export function annualHeatLevel(count, maxCount = count) {
 if (!Number.isFinite(count) || !Number.isFinite(maxCount) || count <= 0 || maxCount <= 0) return 0;
 return Math.min(1, count / maxCount);
}

export function annualHeatStrength(level) {
 if (!Number.isFinite(level) || level <= 0) return 0;
 return Math.round(30 + 70 * Math.min(1, level));
}

export function annualHeatRange(rows, period) {
 const { start, end } = period;
 const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
 const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
 const counts = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row?.day) || row.day < startDay || row.day > endDay) continue;
  const day = Math.floor(row.day / DAY_MS) * DAY_MS;
  if (!counts.has(day)) counts.set(day, new Set());
  counts.get(day).add(row.event ?? row);
 }
 let min = Infinity,
  max = 0;
 for (let day = startDay; day <= endDay; day += DAY_MS) {
  const count = counts.get(day)?.size || 0;
  if (count <= 0) continue;
  if (count < min) min = count;
  if (count > max) max = count;
 }
 return max > 0 ? { min, max } : { min: 0, max: 0 };
}

export function annualHeatScaleLevel(count, range = {}) {
 const min = Number(range.min) || 0,
  max = Number(range.max) || 0;
 if (!Number.isFinite(count) || count <= 0 || max <= 0) return 0;
 if (max <= min) return 1;
 return Math.min(1, Math.max(0, (count - min) / (max - min)));
}

export function annualHeatScaleStrength(count, range = {}) {
 if (!Number.isFinite(count) || count <= 0) return 0;
 return Math.round(30 + 70 * annualHeatScaleLevel(count, range));
}

function positiveHeatRange(cells) {
 const counts = cells.filter((cell) => cell.count > 0).map((cell) => cell.count);
 return counts.length ? { min: Math.min(...counts), max: Math.max(...counts) } : { min: 0, max: 0 };
}

function normalizeHeatCharts(charts, { future = false, range = null } = {}) {
 const visible = charts.flatMap((chart) =>
  chart.cells.filter((cell) => cell.inRange && !(future && cell.future)),
 );
 const heatRange = range || positiveHeatRange(visible);
 const { min: minCount, max: maxCount } = heatRange;
 for (const chart of charts) {
  chart.minCount = minCount;
  chart.maxCount = maxCount;
  chart.cells = chart.cells.map((cell) => {
   const active = cell.inRange && !(future && cell.future) && cell.count > 0;
   const level = active ? annualHeatScaleLevel(cell.count, heatRange) : 0;
   const strength = active ? annualHeatScaleStrength(cell.count, heatRange) : 0;
   return { ...cell, level, intensity: level, strength, strong: strength >= 72 };
  });
 }
 return maxCount;
}

// One Monday-first calendar for a year/month. Days outside the selected period
// stay on the grid as out-of-range cells; in-range days carry their distinct
// event count so the page can show both shading and a readable number.
export function annualDayHeatmap(rows, year, month, startDay, endDay) {
 const first = Date.UTC(year, month, 1);
 const total = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
 const counts = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row.day) || row.day < startDay || row.day > endDay) continue;
  const date = new Date(row.day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month) continue;
  const day = date.getUTCDate();
  if (!counts.has(day)) counts.set(day, new Set());
  counts.get(day).add(row.event ?? row);
 }
 const raw = [];
 for (let day = 1; day <= total; day++) {
  const time = Date.UTC(year, month, day);
  const inRange = time >= startDay && time <= endDay;
  const count = inRange ? (counts.get(day)?.size ?? 0) : 0;
  raw.push({
   day,
   time,
   count,
   inRange,
   weekday: (new Date(time).getUTCDay() + 6) % 7,
  });
 }
 const maxCount = Math.max(0, ...raw.filter((cell) => cell.inRange).map((cell) => cell.count));
 const cells = raw.map((cell) => {
  const level = cell.inRange ? annualHeatLevel(cell.count, maxCount) : 0;
  const strength = annualHeatStrength(level);
  return { ...cell, level, intensity: level, strength, strong: strength >= 72 };
 });
 return {
  year,
  month,
  offset: (new Date(first).getUTCDay() + 6) % 7,
  total,
  cells,
  maxCount,
 };
}

export function annualMonthHeatmaps(rows, month, period, year = null) {
 const { start, end, custom } = period;
 const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
 const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
 const years = year != null ? [year] : custom ? [] : [start.getFullYear()];
 if (year == null && custom) for (let y = start.getFullYear(); y <= end.getFullYear(); y++) years.push(y);
 const charts = years
  .filter((year) => Date.UTC(year, month + 1, 0) >= startDay && Date.UTC(year, month, 1) <= endDay)
  .map((year) => annualDayHeatmap(rows, year, month, startDay, endDay));
 normalizeHeatCharts(charts, { range: annualHeatRange(rows, period) });
 return charts;
}

// Continuous calendar months across the selected period for the full-year
// active-day heatmap. Past days carry distinct event counts, future days stay
// marked even when they are technically inside the current year, and days
// outside a custom range remain distinguishable from zero-record days.
export function annualPeriodHeatmaps(rows, period, now = new Date()) {
 const { start, end } = period;
 const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
 const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
 const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
 const charts = [];
 const last = end.getFullYear() * 12 + end.getMonth();
 for (let total = start.getFullYear() * 12 + start.getMonth(); total <= last; total++) {
  const year = Math.floor(total / 12),
   month = total % 12;
  const chart = annualDayHeatmap(rows, year, month, startDay, endDay);
  chart.cells = chart.cells.map((cell) => {
   if (!cell.inRange || cell.time <= todayDay) return { ...cell, future: false };
   return { ...cell, future: true, count: 0, level: 0, intensity: 0, strength: 0, strong: false };
  });
  charts.push(chart);
 }
 normalizeHeatCharts(charts, { future: true });
 return charts;
}

// Compact continuous calendar data for the full-year heatmap: weeks are
// columns and Monday-first weekdays are rows. Only in-range days are emitted;
// padding positions stay null so the week grid stays aligned.
export function annualCompactHeatmap(rows, period, now = new Date()) {
 const charts = annualPeriodHeatmaps(rows, period, now);
 const days = [];
 for (const chart of charts) {
  // Week one contains January 1. A column spanning New Year can carry two year-relative numbers.
  const jan1 = Date.UTC(chart.year, 0, 1);
  const firstMonday = jan1 - ((new Date(jan1).getUTCDay() + 6) % 7) * DAY_MS;
  for (const cell of chart.cells) {
   if (!cell.inRange) continue;
   days.push({
    time: cell.time,
    weekNumber: 1 + Math.floor((cell.time - firstMonday) / (7 * DAY_MS)),
    year: chart.year,
    month: chart.month,
    dayNum: cell.day,
    date:
     chart.year + '-' + String(chart.month + 1).padStart(2, '0') + '-' + String(cell.day).padStart(2, '0'),
    count: cell.count,
    level: cell.level,
    intensity: cell.intensity ?? cell.level,
    strength: cell.strength ?? annualHeatStrength(cell.level),
    strong: Boolean(cell.strong),
    future: Boolean(cell.future),
   });
  }
 }
 const activeCounts = days.filter((day) => !day.future && day.count > 0).map((day) => day.count);
 const maxCount = activeCounts.length ? Math.max(...activeCounts) : 0;
 const minCount = activeCounts.length ? Math.min(...activeCounts) : 0;
 if (!days.length) return { days, weeks: [], maxCount: 0, minCount: 0 };
 const offset = (new Date(days[0].time).getUTCDay() + 6) % 7;
 const weekCount = Math.ceil((offset + days.length) / 7);
 const byTime = new Map(days.map((day) => [day.time, day]));
 const first = days[0].time - offset * DAY_MS;
 const weeks = Array.from({ length: weekCount }, (_, week) =>
  Array.from({ length: 7 }, (_, weekday) => byTime.get(first + (week * 7 + weekday) * DAY_MS) || null),
 );
 return { days, weeks, maxCount, minCount };
}

// Same compact week grid, but keeps every calendar day of the touched months so
// custom ranges can draw out-of-range days separately from zero-record days.
export function annualCompactCalendarHeatmap(rows, period, now = new Date()) {
 const charts = annualPeriodHeatmaps(rows, period, now);
 const days = [];
 for (const chart of charts) {
  const jan1 = Date.UTC(chart.year, 0, 1);
  const firstMonday = jan1 - ((new Date(jan1).getUTCDay() + 6) % 7) * DAY_MS;
  for (const cell of chart.cells) {
   const active = cell.inRange && !cell.future && cell.count > 0;
   days.push({
    time: cell.time,
    weekNumber: 1 + Math.floor((cell.time - firstMonday) / (7 * DAY_MS)),
    year: chart.year,
    month: chart.month,
    dayNum: cell.day,
    date:
     chart.year + '-' + String(chart.month + 1).padStart(2, '0') + '-' + String(cell.day).padStart(2, '0'),
    count: active ? cell.count : 0,
    inRange: Boolean(cell.inRange),
    level: active ? cell.level : 0,
    intensity: active ? (cell.intensity ?? cell.level) : 0,
    strength: active ? (cell.strength ?? annualHeatStrength(cell.level)) : 0,
    strong: active && Boolean(cell.strong),
    future: Boolean(cell.future),
   });
  }
 }
 const activeCounts = days
  .filter((day) => !day.future && day.inRange && day.count > 0)
  .map((day) => day.count);
 const maxCount = activeCounts.length ? Math.max(...activeCounts) : 0;
 const minCount = activeCounts.length ? Math.min(...activeCounts) : 0;
 if (!days.length) return { days, weeks: [], maxCount: 0, minCount: 0 };
 const offset = (new Date(days[0].time).getUTCDay() + 6) % 7;
 const weekCount = Math.ceil((offset + days.length) / 7);
 const byTime = new Map(days.map((day) => [day.time, day]));
 const first = days[0].time - offset * DAY_MS;
 const weeks = Array.from({ length: weekCount }, (_, week) =>
  Array.from({ length: 7 }, (_, weekday) => byTime.get(first + (week * 7 + weekday) * DAY_MS) || null),
 );
 return { days, weeks, maxCount, minCount };
}

// Explicit stage-performance categories from the existing activity classifier;
// ambiguous or broad labels are intentionally omitted from this list.
export const annualPerformanceLabels = ['音乐剧', '话剧', '脱口秀', '现场音乐', '现场演出', '晚会'];

// Unique events from the selected period whose existing activity classification
// is an explicit performance category, ordered by their earliest valid day.
export function annualPerformanceEvents(rows, lookupPlace = () => null, includeYear = false) {
 const unique = new Map();
 for (const row of rows || []) {
  if (!row?.event || !Number.isFinite(row.day)) continue;
  const previous = unique.get(row.event);
  if (previous === undefined || row.day < previous) unique.set(row.event, row.day);
 }
 const items = [];
 for (const [event, day] of unique) {
  const activity = classifyActivity(event, lookupPlace);
  if (!activity || !annualPerformanceLabels.includes(activity.label)) continue;
  items.push({
   event,
   day,
   label: activity.label,
   source: activity.source || '',
   dateText: annualDayText(day, includeYear),
  });
 }
 return items.sort(
  (a, b) =>
   a.day - b.day || String(a.event?.title || '').localeCompare(String(b.event?.title || ''), 'zh-CN'),
 );
}

// Additional annual memories for the interactive page only: longest active
// streak, busiest single day by distinct events, and the event with the most
// companions. Each needs at least two days/events/companions to be meaningful;
// the two extra findings (busiest month, most frequent companion) reuse the
// same rows and only appear when the data is strong enough.
export function annualExtraMemories(rows, includeYear = false) {
 const activeDays = new Set();
 const dayEvents = new Map();
 let companions = null;
 for (const row of rows || []) {
  if (!Number.isFinite(row.day)) continue;
  activeDays.add(row.day);
  if (!dayEvents.has(row.day)) dayEvents.set(row.day, new Set());
  dayEvents.get(row.day).add(row.event);
  const partnerList = rowPartners(row);
  if (!partnerList.length) continue;
  const partnerCount = partnerList.length === 1 ? 1 : new Set(partnerList).size;
  const title = row.event?.title || '事件';
  if (
   !companions ||
   partnerCount > companions.count ||
   (partnerCount === companions.count &&
    (row.day < companions.day ||
     (row.day === companions.day && title.localeCompare(companions.title, 'zh-CN') < 0)))
  )
   companions = { count: partnerCount, day: row.day, title };
 }
 const items = [];
 const days = [...activeDays].sort((a, b) => a - b);
 let streak = null,
  runStart,
  runLength = 0;
 for (let index = 0; index < days.length; index++) {
  if (!runLength || days[index] - days[index - 1] !== DAY_MS) {
   runStart = days[index];
   runLength = 1;
  } else {
   runLength++;
  }
  if (!streak || runLength > streak.length) streak = { length: runLength, start: runStart, end: days[index] };
 }
 if (streak && streak.length >= 2)
  items.push({
   theme: 'time',
   label: '最长连续活跃',
   value: streak.length + '天',
   name: annualDayRangeText(streak.start, streak.end, includeYear),
   start: streak.start,
   end: streak.end,
  });
 const monthEvents = new Map();
 for (const [event, day] of anchors(rows)) {
  const date = new Date(day);
  const key = date.getUTCFullYear() * 12 + date.getUTCMonth();
  if (!monthEvents.has(key)) monthEvents.set(key, new Set());
  monthEvents.get(key).add(event);
 }
 let activeMonths = [],
  activeMonthCount = 0;
 for (const [key, events] of monthEvents) {
  const count = events.size;
  if (count < 2) continue;
  if (count > activeMonthCount) {
   activeMonthCount = count;
   activeMonths = [key];
  } else if (count === activeMonthCount) activeMonths.push(key);
 }
 if (activeMonthCount) {
  const labels = activeMonths
   .sort((a, b) => a - b)
   .map((key) => {
    const year = Math.floor(key / 12),
     month = key % 12;
    return (includeYear ? year + '年' : '') + (month + 1) + '月';
   });
  items.push({
   theme: 'time',
   label: '最活跃月份',
   value: activeMonthCount + '件',
   name: labels.join('、'),
   months: activeMonths.slice().sort((a, b) => a - b),
  });
 }
 let busyDay = null;
 for (const [day, events] of dayEvents) {
  const count = events.size;
  if (count >= 2 && (!busyDay || count > busyDay.count || (count === busyDay.count && day < busyDay.day)))
   busyDay = { day, count };
 }
 if (busyDay)
  items.push({
   theme: 'activity',
   label: '单日事件之最',
   value: busyDay.count + '件',
   name: annualDayText(busyDay.day, includeYear),
   day: busyDay.day,
  });
 if (companions && companions.count >= 2)
  items.push({
   theme: 'companions',
   label: '同行人数之最',
   value: companions.count + '位',
   name: companions.title,
  });
 const companionDays = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row.day)) continue;
  for (const name of new Set(rowPartners(row))) {
   if (!companionDays.has(name)) companionDays.set(name, new Set());
   companionDays.get(name).add(row.day);
  }
 }
 let frequent = null;
 for (const [name, days] of companionDays) {
  const count = days.size;
  if (
   count >= 2 &&
   (!frequent ||
    count > frequent.count ||
    (count === frequent.count && name.localeCompare(frequent.name, 'zh-CN') < 0))
  )
   frequent = { name, count };
 }
 if (frequent)
  items.push({
   theme: 'companions',
   label: '最常同行',
   value: frequent.count + '天',
   name: frequent.name,
  });
 return items;
}

function anchors(rows) {
 const map = new Map();
 for (const row of rows || []) {
  if (!Number.isFinite(row.day)) continue;
  const previous = map.get(row.event);
  if (previous === undefined || row.day < previous) map.set(row.event, row.day);
 }
 return map;
}
