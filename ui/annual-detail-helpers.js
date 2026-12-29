// Annual detail panel helpers: month rows/sources, month-detail HTML,
// focus/scroll restoration and month-bar entry calculation.
import { escape as E } from '../lib/core.js';
import { detailChipButton, detailEventRow } from './event-rows.js';
import { annualDayText } from './annual-insights.js';
import { annualHeatmapHtml } from './annual-heatmap.js';

export function annualMonthRows(rows, month) {
 return (rows || []).filter((row) => Number.isFinite(row?.day) && new Date(row.day).getUTCMonth() === month);
}

export function createAnnualDetailSource({ annualRowsForDay, annualRowsForMonth }) {
 return function annualDetailSource(period, rows, month = null, day = null, year = null) {
  let currentRows = rows || [];
  if (Number.isFinite(day)) currentRows = annualRowsForDay(day, rows);
  else if (month != null)
   currentRows = year != null ? annualRowsForMonth(year, month, rows) : annualMonthRows(rows, month);
  else if (year != null) {
   currentRows = (rows || []).filter(
    (row) => Number.isFinite(row?.day) && new Date(row.day).getUTCFullYear() === year,
   );
  }
  return { rows: currentRows };
 };
}
export function annualMonthDetailHtml(month, metric, details, includeYear, context = {}) {
 const labels = { events: '事件明细', days: '活跃日', places: '地点', partners: '同伴' };
 const id = labels[metric] || labels.events;
 const data = details[metric]?.[month] || [];
 let body;
 if (metric === 'days') {
  body = annualHeatmapHtml(month, context.rows || [], context.period, includeYear, context.year ?? null);
 } else if (!data.length) {
  const emptyLabel =
   {
    events: '事件记录',
    places: '地点记录',
    partners: '同伴记录',
   }[metric] || '记录';
  body = '<p class="annual-detail-note">该月没有' + emptyLabel + '。</p>';
 } else if (metric === 'events') {
  body =
   '<ol class="annual-month-list annual-month-events' +
   (includeYear ? ' is-cross-year' : '') +
   '">' +
   data
    .map((row, index) => {
     const date = new Date(row.day).toISOString().slice(0, 10);
     const label = annualDayText(row.day, includeYear) + '，' + row.title;
     return detailEventRow({
      tag: 'li',
      rowClass: 'annual-month-row',
      timeText: annualDayText(row.day, includeYear),
      datetime: date,
      title: row.title,
      titleClass: 'annual-month-event-title detail-text-action',
      attribute: 'data-annual-month-event',
      value: index,
      ariaLabel: label + '，打开事件详情',
      escape: E,
     });
    })
    .join('') +
   '</ol>';
 } else if (metric === 'places') {
  body =
   '<ul class="annual-month-chips" aria-label="地点">' +
   data
    .map(
     (name, index) =>
      '<li>' +
      detailChipButton({
       attribute: 'data-annual-month-place',
       value: index,
       controls: 'place-detail-dialog',
       text: name,
       ariaLabel: name + '，查看地点详情',
       escape: E,
      }) +
      '</li>',
    )
    .join('') +
   '</ul>';
 } else {
  body =
   '<ul class="annual-month-chips" aria-label="同伴">' +
   data
    .map(
     (name, index) =>
      '<li>' +
      detailChipButton({
       attribute: 'data-annual-month-partner',
       value: index,
       controls: 'partner-detail-dialog',
       text: name,
       ariaLabel: name + '，查看同伴详情',
       escape: E,
      }) +
      '</li>',
    )
    .join('') +
   '</ul>';
 }
 return '<h4 id="annual-month-detail-title" class="sr-only">' + E(month + 1 + '月' + id) + '</h4>' + body;
}

const annualFocusAttributes = {
 annualMonthEvent: 'data-annual-month-event',
 annualMonthPlace: 'data-annual-month-place',
 annualMonthPartner: 'data-annual-month-partner',
 annualDay: 'data-annual-day',
 heatDate: 'data-heat-date',
 annualOverviewMonth: 'data-annual-overview-month',
 annualMonth: 'data-annual-month',
 annualEmptyYear: 'data-annual-empty-year',
 annualNewPlace: 'data-annual-new-place',
 annualPlace: 'data-annual-place',
 annualPartner: 'data-annual-partner',
 memoryAction: 'data-memory-action',
 annualStat: 'data-annual-stat',
};
export function annualMonthDetailRangeKey(period) {
 const dayKey = (date) =>
  date.getFullYear() +
  '-' +
  String(date.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(date.getDate()).padStart(2, '0');
 return (period.custom ? 'range:' : 'year:') + dayKey(period.start) + ':' + dayKey(period.end);
}
export function annualFocusDescriptor(root) {
 if (typeof document === 'undefined') return null;
 const active = document.activeElement;
 if (!active || !root?.contains?.(active)) return null;
 for (const [key, attribute] of Object.entries(annualFocusAttributes)) {
  const value = active.dataset?.[key];
  if (value != null) return { attribute, value };
 }
 if (active.id) return { id: active.id };
 return null;
}
export function annualFocusTarget(root, descriptor) {
 if (!root || !descriptor) return null;
 if (descriptor.id) {
  const target = root.querySelector?.('#' + descriptor.id);
  if (target) return target;
 }
 if (descriptor.attribute) {
  const value =
   typeof CSS !== 'undefined' && CSS.escape
    ? CSS.escape(descriptor.value)
    : String(descriptor.value).replaceAll('"', '\\"');
  return root.querySelector?.('[' + descriptor.attribute + '="' + value + '"]') || null;
 }
 return null;
}
export function annualDetailScrollState(root) {
 if (!root) return null;
 const nodes = [...(root.querySelectorAll?.('*') || [])];
 const scrolls = [];
 nodes.forEach((element, index) => {
  const top = Number(element.scrollTop) || 0;
  if (top > 0 || element.scrollHeight > element.clientHeight + 1) scrolls.push({ index, top });
 });
 return { rootTop: Number(root.scrollTop) || 0, scrolls, focus: annualFocusDescriptor(root) };
}
export function restoreAnnualDetailScroll(root, state) {
 if (!root || !state) return;
 if (state.rootTop) root.scrollTop = state.rootTop;
 const nodes = [...(root.querySelectorAll?.('*') || [])];
 for (const item of state.scrolls || []) {
  const element = nodes[item.index];
  if (element && item.top != null) element.scrollTop = item.top;
 }
}
export function annualMonthBarEntries(report, period) {
 const startYear = period.start.getFullYear(),
  endYear = period.end.getFullYear(),
  startMonth = period.start.getMonth(),
  endMonth = period.end.getMonth();
 if (!period.custom)
  return Array.from({ length: 12 }, (_, month) => ({
   year: startYear,
   month,
   key: startYear + '-' + month,
  }));
 const entries = [];
 for (const year of report.monthYears || []) {
  const min = year.year === startYear ? startMonth : 0;
  const max = year.year === endYear ? endMonth : 11;
  for (let month = min; month <= max; month++)
   entries.push({ year: year.year, month, key: year.year + '-' + month });
 }
 return entries.length
  ? entries
  : Array.from({ length: 12 }, (_, month) => ({ year: startYear, month, key: startYear + '-' + month }));
}
