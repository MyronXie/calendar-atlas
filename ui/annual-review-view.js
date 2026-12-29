// Annual view drilldown views and event bindings: list/month/day/year
// entry points, month overview, year-over-year details and memory cards.
import { escape as E } from '../lib/core.js';
import { formatUtcFullDate, formatUtcShortStamp } from '../lib/date-format.js';
import { formatMemoryDay } from '../lib/map-shared.js';
import { annualCategoryLabel, annualDayText, annualYearSummaries } from './annual-insights.js';
import { detailEventRow } from './event-rows.js';

export function annualRowsForDay(day, rows) {
 const unique = new Map();
 for (const row of rows || []) {
  if (!row || row.day !== day || unique.has(row.event)) continue;
  unique.set(row.event, row);
 }
 return [...unique.values()];
}

export function annualRowsForMonth(year, month, rows) {
 const unique = new Map();
 for (const row of rows || []) {
  if (!row || !Number.isFinite(row.day) || unique.has(row.event)) continue;
  const date = new Date(row.day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month) continue;
  unique.set(row.event, row);
 }
 return [...unique.values()];
}

function annualEventDay(event) {
 const date = event?.start == null ? null : new Date(event.start);
 if (!date || Number.isNaN(date.getTime())) return null;
 return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function annualInlineEventEntries(entries) {
 const unique = new Map();
 for (const row of entries || []) {
  const event = row?.event;
  if (!event) continue;
  const day = Number.isFinite(row.day) ? row.day : annualEventDay(event);
  if (!Number.isFinite(day)) continue;
  const previous = unique.get(event);
  if (previous === undefined || day < previous.day) unique.set(event, { event, day });
 }
 return [...unique.values()].sort(
  (a, b) => a.day - b.day || (a.event?.title || '事件').localeCompare(b.event?.title || '事件', 'zh-CN'),
 );
}

export function createAnnualReviewView({
 $,
 drilldown,
 getAnnualDetailSource,
 eventActivity,
 getShowEventDetails,
 getMemoryActions,
}) {
 const detailSource = (...args) => getAnnualDetailSource()(...args);

 function annualInlineEventsView(title, entries, rows, period, source) {
  const list = annualInlineEventEntries(entries);
  const includeYear = !period || period.custom || period.start.getFullYear() !== period.end.getFullYear();
  return {
   title,
   html: list.length
    ? '<ol class="annual-month-list annual-month-events annual-inline-events' +
      (includeYear ? ' is-cross-year' : '') +
      '">' +
      list
       .map((item, index) => {
        const dateText = includeYear ? formatUtcShortStamp(item.day) : annualDayText(item.day);
        const titleText = item.event?.title || '事件';
        return detailEventRow({
         tag: 'li',
         rowClass: 'annual-month-row',
         timeText: dateText,
         datetime: formatUtcFullDate(item.day),
         title: titleText,
         titleClass: 'annual-month-event-title detail-text-action',
         attribute: 'data-annual-inline-event',
         value: index,
         ariaLabel: dateText + '，' + titleText + '，打开事件详情',
         escape: E,
        });
       })
       .join('') +
      '</ol>'
    : '<p class="annual-note">暂无记录。</p>',
   bind(root) {
    for (const button of root.querySelectorAll('[data-annual-inline-event]')) {
     button.onclick = () => {
      const item = list[Number(button.dataset.annualInlineEvent)];
      if (!item?.event) return;
      getShowEventDetails()(item.event, button, { day: item.day, ...(source ? { source } : {}) });
     };
    }
   },
  };
 }

 function openAnnualEventList(title, entries, trigger, rows, period, source) {
  drilldown.open(annualInlineEventsView(title, entries, rows, period, source), { trigger });
 }

 function openAnnualRowList(title, entries, trigger, rows, period, source) {
  openAnnualEventList(title, entries, trigger, rows, period, source);
 }

 function openAnnualYearRecords(year, trigger, rows, period) {
  if (drilldown.state?.trigger === trigger) {
   drilldown.close();
   return;
  }
  const summary = annualYearSummaries(rows, period, Boolean($('merge-same-day')?.checked)).years.find(
   (item) => item.year === year,
  );
  const records = summary?.records || [];
  openAnnualEventList(
   year + '年 · ' + records.length + '件',
   records,
   trigger,
   rows,
   period,
   detailSource(period, rows, null, null, year),
  );
 }

 function openAnnualDay(day, trigger, rows, period) {
  const entries = annualRowsForDay(day, rows);
  const includeYear = period.start.getFullYear() !== period.end.getFullYear();
  openAnnualRowList(
   formatMemoryDay(day, includeYear) + ' · ' + entries.length + '件',
   entries,
   trigger,
   rows,
   period,
   detailSource(period, rows, null, day),
  );
 }

 function openAnnualMonth(year, month, trigger, rows, period, source) {
  const entries = annualRowsForMonth(year, month, rows);
  const includeYear = period.start.getFullYear() !== period.end.getFullYear();
  openAnnualRowList(
   (includeYear ? year + '年' : '') + (month + 1) + '月 · ' + entries.length + '件',
   entries,
   trigger,
   rows,
   period,
   source || detailSource(period, rows, month, null, year),
  );
 }

 function bindAnnualDayCells(root, rows, period) {
  for (const cell of root?.querySelectorAll?.('[data-annual-year-month]') || []) {
   const [year, month] = cell.dataset.annualYearMonth.split('-').map(Number);
   if (!Number.isFinite(year) || !Number.isFinite(month)) continue;
   const openCell = () =>
    openAnnualMonth(year, month - 1, cell, rows, period, detailSource(period, rows, month - 1, null, year));
   cell.onclick = openCell;
   cell.onkeydown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openCell();
   };
  }
  for (const cell of root?.querySelectorAll?.('.annual-heatmap-cell[data-annual-day]') || []) {
   const [year, month, day] = cell.dataset.annualDay.split('-').map(Number);
   if (![year, month, day].every(Number.isFinite)) continue;
   const dayValue = Date.UTC(year, month - 1, day);
   const openCell = () => openAnnualDay(dayValue, cell, rows, period);
   cell.onclick = openCell;
   cell.onkeydown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openCell();
   };
  }
 }

 function bindAnnualOverviewMonths(root, rows, period) {
  for (const button of root?.querySelectorAll?.('[data-annual-overview-year]') || []) {
   button.onclick = () =>
    openAnnualYearRecords(Number(button.dataset.annualOverviewYear), button, rows, period);
  }
  for (const button of root?.querySelectorAll?.('[data-annual-overview-month]') || []) {
   button.onclick = () => {
    const [year, month] = button.dataset.annualOverviewMonth.split('-').map(Number);
    openAnnualMonth(year, month - 1, button, rows, period, detailSource(period, rows, month - 1, null, year));
   };
  }
 }

 function bindAnnualYoyDetails(root, report, period, rows, previousRows = []) {
  const changes = report.yoyChanges;
  if (!changes) return;
  for (const button of root?.querySelectorAll?.('[data-yoy-detail]') || []) {
   button.onclick = () => {
    const kind = button.dataset.yoyDetail;
    const source = detailSource(period, rows);
    if (kind === 'places') {
     const names = new Set(changes.places?.comparedNew || []);
     const entries = (rows || []).filter((row) => (row.places || []).some((name) => names.has(name)));
     const title =
      '新增地点 · 较上一期 ' +
      names.size +
      ' 个（历史首次 ' +
      (changes.places?.historicalFirst?.length || 0) +
      ' 个）';
     openAnnualRowList(title, entries, button, rows, period, source);
    } else if (kind === 'revisits') {
     const names = new Set(changes.revisits?.current || []);
     const entries = (rows || []).filter((row) => (row.places || []).some((name) => names.has(name)));
     const title =
      '重访地点 · 本期 ' + names.size + ' 个（上期 ' + (changes.revisits?.previous?.length || 0) + ' 个）';
     openAnnualRowList(title, entries, button, rows, period, source);
    } else if (kind === 'activities') {
     const changed = (changes.activities || []).filter((item) => item.delta !== 0);
     const labels = new Set(changed.map((item) => item.label));
     const decreased = new Set(changed.filter((item) => item.delta < 0).map((item) => item.label));
     const unique = new Map();
     const collect = (sourceRows, onlyDecreased) => {
      for (const row of sourceRows || []) {
       const event = row?.event;
       if (!event || unique.has(event)) continue;
       if (!Array.isArray(event.partners) || !event.partners.length) continue;
       const activity = eventActivity(event);
       const label = activity ? annualCategoryLabel(activity) : '';
       if (!labels.has(label) || (onlyDecreased && !decreased.has(label))) continue;
       unique.set(event, row);
      }
     };
     collect(rows, false);
     collect(previousRows, true);
     const hasPrevious = [...unique.values()].some(
      (row) => row?.day != null && (row.day < period.start.getTime() || row.day > period.end.getTime()),
     );
     const viewerPeriod = hasPrevious ? { ...period, custom: true } : period;
     const title =
      '共同活动变化 · ' +
      changed.length +
      '项' +
      (changed.length
       ? '（' +
         changed
          .slice(0, 4)
          .map((item) => item.label + ' ' + (item.delta > 0 ? '+' : '') + item.delta)
          .join('、') +
         '）'
       : '') +
      (hasPrevious ? '（含上期明细）' : '');
     openAnnualRowList(title, [...unique.values()], button, rows, viewerPeriod, source);
    }
   };
  }
 }

 function bindAnnualMemories(root) {
  for (const card of root?.querySelectorAll?.('.annual-memory-item[data-memory-action]') || []) {
   const action = getMemoryActions()?.[Number(card.dataset.memoryAction)];
   if (typeof action !== 'function') continue;
   const run = () => action(card);
   card.onclick = run;
   card.onkeydown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    run();
   };
  }
 }

 return {
  openAnnualEventList,
  openAnnualRowList,
  openAnnualYearRecords,
  openAnnualDay,
  openAnnualMonth,
  bindAnnualDayCells,
  bindAnnualOverviewMonths,
  bindAnnualYoyDetails,
  bindAnnualMemories,
 };
}
