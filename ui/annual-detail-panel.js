// Annual-review detail panel: monthly chart/month-detail rendering and metric side-panel setup.
// Dependency-injection factory; app.js wires review state accessors and drilldown callbacks.
import { escape as E } from '../lib/core.js';
import { formatUtcShortStamp } from '../lib/date-format.js';
import { activityIcon } from '../lib/activity.js';
import { normalizePlace } from '../lib/organize.js';
import { occurrenceDays, rowPartners } from '../lib/travel.js';
import { emptyState } from './empty.js';
import { detailChipButton, detailEventRow } from './event-rows.js';
import {
 annualCategoryLabel,
 annualDayText,
 annualMonthDetail,
 annualPerformanceEvents,
 annualYearMetricValues,
 annualYearMonthSummary,
} from './annual-insights.js';
import {
 annualCompactHeatmapHtml,
 annualHeatmapHtml,
 annualMetricAria,
 annualMetricMeta,
 annualMetricTitles,
 syncAnnualHeatmapWeekLabels,
} from './annual-heatmap.js';

export function createAnnualDetailPanel({
 $,
 reviewEvents,
 annualRowsForDay,
 annualRowsForMonth,
 getBaseCoords,
 getAnnualView,
 entityIcon,
 eventActivity,
 placeInsights,
 placeSummaries,
 showEventDetails,
 showAnnualPlace,
 openPartnerDetails,
 openAnnualEventList,
 openAnnualMonth,
 openAnnualYearRecords,
 syncAnnualYearExpanded,
 bindAnnualDayCells,
 enhanceAnnualModuleCollapses,
 captureAnnualScroll,
 restoreAnnualScroll,
 closeAnnualDrilldown,
}) {
 let annualReviewMetric = null;
 let annualMonthMetric = null;

 function setAnnualTitle(text) {
  const heading = $('annual-title');
  if (heading) heading.textContent = text;
  const display = $('annual-title-display');
  if (display) display.textContent = text;
 }
 // The four primary numbers share one monthly chart. Days/places reuse the
 // per-month aggregate cached in monthDetails; partners derive distinct active
 // companions per month from the same occurrence rows so a trip still counts once.
 function annualMonthMetricValues(report, period, key, rows = null) {
  if (key === 'days') return report.monthDetails.map((detail) => detail.days);
  if (key === 'places') return report.monthDetails.map((detail) => detail.places);
  if (key === 'partners') {
   const splitTrips = $('split-trip-days').checked;
   const occurrenceRows =
    rows ||
    occurrenceDays(reviewEvents(period.start, period.end, splitTrips), period.start, period.end, splitTrips);
   const months = Array.from({ length: 12 }, () => new Set());
   for (const row of occurrenceRows) {
    const month = new Date(row.day).getUTCMonth();
    for (const name of new Set(rowPartners(row))) months[month].add(name);
   }
   return months.map((set) => set.size);
  }
  return report.months;
 }
 let annualHeatResize = null;
 globalThis.addEventListener?.(
  'resize',
  () => {
   const panel = $('annual-detail')?.querySelector?.('.annual-year-heatmap');
   if (panel) syncAnnualHeatmapWeekLabels(panel);
   syncAnnualMonthPlaceList();
  },
  { passive: true },
 );
 function syncAnnualMonthPlaceList(root = $('annual-month-detail')) {
  const list = root?.querySelector?.('.annual-month-chips[aria-label="地点"]');
  if (!list) return;
  list.style.removeProperty('max-height');
  const items = [...(list.children || [])].filter((item) => item.getBoundingClientRect?.().height > 0);
  if (!items.length) return;
  const listTop = list.getBoundingClientRect().top;
  const rowTops = [];
  for (const item of items) {
   const top = item.getBoundingClientRect().top;
   if (!rowTops.length || Math.abs(top - rowTops[rowTops.length - 1]) > 0.5) rowTops.push(top);
  }
  const visibleRows = 5;
  if (rowTops.length <= visibleRows) return;
  const fifthTop = rowTops[visibleRows - 1];
  const fifthBottom = Math.max(
   ...items
    .filter((item) => Math.abs(item.getBoundingClientRect().top - fifthTop) <= 0.5)
    .map((item) => item.getBoundingClientRect().bottom),
  );
  const height = fifthBottom - listTop;
  if (height > 0) list.style.maxHeight = Math.ceil(height) + 'px';
 }
 function annualMonthRows(rows, month) {
  return (rows || []).filter((row) => Number.isFinite(row?.day) && new Date(row.day).getUTCMonth() === month);
 }
 function annualDetailSource(period, rows, month = null, day = null, year = null) {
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
 }
 function annualMonthDetailHtml(month, metric, details, includeYear, context = {}) {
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
 const annualMonthDetailMemory = new Map();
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
 function annualMonthDetailRangeKey(period) {
  const dayKey = (date) =>
   date.getFullYear() +
   '-' +
   String(date.getMonth() + 1).padStart(2, '0') +
   '-' +
   String(date.getDate()).padStart(2, '0');
  return (period.custom ? 'range:' : 'year:') + dayKey(period.start) + ':' + dayKey(period.end);
 }
 function annualFocusDescriptor(root) {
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
 function annualFocusTarget(root, descriptor) {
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
 function annualDetailScrollState(root) {
  if (!root) return null;
  const nodes = [...(root.querySelectorAll?.('*') || [])];
  const scrolls = [];
  nodes.forEach((element, index) => {
   const top = Number(element.scrollTop) || 0;
   if (top > 0 || element.scrollHeight > element.clientHeight + 1) scrolls.push({ index, top });
  });
  return { rootTop: Number(root.scrollTop) || 0, scrolls, focus: annualFocusDescriptor(root) };
 }
 function restoreAnnualDetailScroll(root, state) {
  if (!root || !state) return;
  if (state.rootTop) root.scrollTop = state.rootTop;
  const nodes = [...(root.querySelectorAll?.('*') || [])];
  for (const item of state.scrolls || []) {
   const element = nodes[item.index];
   if (element && item.top != null) element.scrollTop = item.top;
  }
 }
 function annualMonthBarEntries(report, period) {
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
 function annualMonthBarValue(report, period, entry, key, rows = null, partnersCache = null) {
  if (period.custom && report.monthYears) {
   const year = report.monthYears.find((item) => item.year === entry.year);
   if (!year) return 0;
   if (key === 'events') return year.months?.[entry.month] || 0;
   const detail = year.monthDetails?.[entry.month];
   if (!detail) return 0;
   if (key === 'partners') return detail.partners || 0;
   return detail[key] || 0;
  }
  if (key === 'events') return report.months?.[entry.month] || 0;
  const detail = report.monthDetails?.[entry.month];
  if (key === 'days') return detail?.days || 0;
  if (key === 'places') return detail?.places || 0;
  if (key === 'partners') {
   const values = partnersCache || annualMonthMetricValues(report, period, 'partners', rows);
   return values[entry.month] || 0;
  }
  return 0;
 }
 function setupAnnualMonths(report, selected, period, rows) {
  const grid = $('annual-months'),
   detailEl = $('annual-month-detail'),
   summarySection = $('annual-summary'),
   titleEl = $('annual-month-title');
  const yearContainer = $('annual-years');
  const yearDetailEl = $('annual-year-detail');
  if (period.custom) {
   const mergeSameDay = Boolean($('merge-same-day')?.checked);
   const yearValues = annualYearMetricValues(rows, period, mergeSameDay);
   const renderYearBars = (key) => {
    if (!yearContainer) return;
    $('annual-year-distribution').dataset.metric = key;
    const values = yearValues[key] || [];
    const peak = Math.max(1, ...values);
    const unit = annualMetricAria[key];
    yearContainer.innerHTML = yearValues.years
     .map((year, index) => {
      const value = values[index] || 0;
      const label = String(value);
      const fullLabel = year + '年，' + value + unit;
      const shortYear = "'" + String(year).slice(-2);
      return (
       '<button type="button" class="annual-year-bar" data-annual-year="' +
       year +
       '" aria-expanded="false" aria-controls="annual-drilldown" aria-label="' +
       E(fullLabel) +
       '" title="' +
       E(fullLabel) +
       '"><strong style="--month-count-digits:' +
       label.length +
       '">' +
       label +
       '</strong><i style="--month-ratio:' +
       value / peak +
       '"></i><span class="annual-year-label" aria-hidden="true">' +
       shortYear +
       '</span></button>'
      );
     })
     .join('');
    for (const button of yearContainer.querySelectorAll?.('[data-annual-year]') || []) {
     button.onclick = () => openAnnualYearRecords(Number(button.dataset.annualYear), button, rows, period);
    }
    syncAnnualYearExpanded();
   };
   const applyMetric = (key) => {
    if (!annualMetricTitles[key]) return;
    renderYearBars(key);
   };
   annualMonthMetric = applyMetric;
   applyMetric(annualMetricMeta[annualReviewMetric] ? annualReviewMetric : 'events');
   const getSelected = () => null;
   getSelected.reset = () => {};
   return getSelected;
  }
  const buttons = [...(grid?.querySelectorAll?.('[data-annual-month]') || [])];
  const entries = annualMonthBarEntries(report, period);
  const mergeSameDay = Boolean($('merge-same-day')?.checked);
  const includeYear = period.custom || period.start.getFullYear() !== period.end.getFullYear();
  let selectedIndex =
   Number.isInteger(selected) && selected >= 0 && selected < entries.length ? selected : null;
  const standardPartnersCache = period.custom
   ? null
   : annualMonthMetricValues(report, period, 'partners', rows);
  const metricValuesFor = (key) =>
   entries.map((entry) => annualMonthBarValue(report, period, entry, key, rows, standardPartnersCache));
  const yearValues = report.custom ? annualYearMetricValues(rows, period, mergeSameDay) : null;
  const yearMonths = report.custom ? annualYearMonthSummary(rows, period, mergeSameDay) : null;
  let openYear = null;
  const details = new Map();
  const ensureMonthDetails = (entry) => {
   if (details.has(entry.key)) return details.get(entry.key);
   const single = annualMonthDetail(rows, entry.month, mergeSameDay, entry.year);
   details.set(entry.key, single);
   return single;
  };
  let metric = annualMetricMeta[annualReviewMetric] ? annualReviewMetric : 'events';
  let shownKey;
  const rangeKey = annualMonthDetailRangeKey(period);
  let activeDetailKey = null;
  function renderDetail() {
   if (!detailEl) return;
   const entry = selectedIndex == null ? null : entries[selectedIndex];
   if (!entry && detailEl.hidden && !detailEl.innerHTML && activeDetailKey == null) return;
   const overlayRoot = $('annual-review');
   const outerTop = overlayRoot?.scrollTop ?? null;
   const nextKey = entry ? rangeKey + '|' + metric + '|' + entry.key : null;
   if (nextKey && nextKey === activeDetailKey && detailEl.innerHTML) {
    detailEl.hidden = false;
    return;
   }
   const focusWasInside = Boolean(annualFocusDescriptor(detailEl));
   if (activeDetailKey && !detailEl.hidden) {
    const previous = annualDetailScrollState(detailEl);
    if (previous) {
     previous.outerTop = outerTop;
     annualMonthDetailMemory.set(activeDetailKey, previous);
    }
   }
   if (!entry) {
    detailEl.hidden = true;
    detailEl.innerHTML = '';
    activeDetailKey = null;
    if (overlayRoot && outerTop != null) overlayRoot.scrollTop = outerTop;
    return;
   }
   detailEl.hidden = false;
   const single = ensureMonthDetails(entry);
   const scopedDetails = {
    events: { [entry.month]: single.events },
    days: { [entry.month]: single.days },
    places: { [entry.month]: single.places },
    partners: { [entry.month]: single.partners },
   };
   detailEl.innerHTML = annualMonthDetailHtml(entry.month, metric, scopedDetails, includeYear, {
    rows: rows || [],
    period,
    year: entry.year,
   });
   bindAnnualDayCells(detailEl, rows, period);
   syncAnnualMonthPlaceList(detailEl);
   const source = annualDetailSource(period, rows, entry.month, null, entry.year);
   for (const button of detailEl.querySelectorAll?.('[data-annual-month-event]') || []) {
    button.onclick = () => {
     const item = single.events?.[Number(button.dataset.annualMonthEvent)];
     if (item?.event)
      showEventDetails(item.event, button, {
       day: item.day,
       source,
      });
    };
   }
   for (const button of detailEl.querySelectorAll?.('[data-annual-month-place]') || []) {
    button.onclick = () => {
     const name = single.places?.[Number(button.dataset.annualMonthPlace)];
     if (name) showAnnualPlace(name, { trigger: button, source });
    };
   }
   for (const button of detailEl.querySelectorAll?.('[data-annual-month-partner]') || []) {
    button.onclick = () => {
     const name = single.partners?.[Number(button.dataset.annualMonthPartner)];
     if (!name) return;
     openPartnerDetails(name, { trigger: button, source });
    };
   }
   activeDetailKey = nextKey;
   const saved = annualMonthDetailMemory.get(nextKey);
   if (saved) {
    restoreAnnualDetailScroll(detailEl, saved);
    if (focusWasInside && saved.focus) {
     const target = annualFocusTarget(detailEl, saved.focus);
     target?.focus?.({ preventScroll: true });
    }
   }
   const restoredOuterTop = saved?.outerTop ?? outerTop;
   if (overlayRoot && restoredOuterTop != null) overlayRoot.scrollTop = restoredOuterTop;
  }
  function show(index) {
   const key = index == null ? '' : index + '|' + metric;
   if (shownKey === key) return;
   shownKey = key;
   for (const [i, button] of buttons.entries()) button.classList.toggle('active', i === index);
  }
  const renderYearDetail = () => {
   if (!yearDetailEl) return;
   if (openYear == null || !yearMonths) {
    yearDetailEl.hidden = true;
    yearDetailEl.innerHTML = '';
    return;
   }
   const data = yearMonths.years.find((item) => item.year === openYear);
   if (!data) {
    yearDetailEl.hidden = true;
    yearDetailEl.innerHTML = '';
    return;
   }
   const columns = [
    ['events', '事件'],
    ['days', '天数'],
    ['places', '地点'],
    ['partners', '同伴'],
   ];
   const rowsHtml = data.months
    .map((month) => {
     const stateClass = month.outside ? 'is-outside' : month.zero ? 'is-zero' : 'is-active';
     const label =
      month.month + 1 + '月' + (month.outside ? '（范围外）' : month.clipped ? '（截取范围内）' : '');
     const monthCell = month.inRange
      ? '<button type="button" class="annual-year-month-link" data-annual-year-month-link="' +
        month.key +
        '" aria-label="' +
        E(month.year + '年' + (month.month + 1) + '月，查看当月记录') +
        '">' +
        E(label) +
        '</button>'
      : '<span>' + E(label) + '</span>';
     const cells = columns
      .map(
       ([key]) =>
        '<td data-year-month-stat="' +
        key +
        '" class="' +
        (month.outside ? 'is-outside' : month.zero ? 'is-zero' : '') +
        '">' +
        (month.outside ? '—' : month[key]) +
        '</td>',
      )
      .join('');
     return (
      '<tr class="' +
      stateClass +
      '" data-year-month-row="' +
      month.key +
      '" data-month-state="' +
      (month.outside ? 'outside' : month.zero ? 'zero' : 'active') +
      '"><th scope="row">' +
      monthCell +
      '</th>' +
      cells +
      '</tr>'
     );
    })
    .join('');
   yearDetailEl.innerHTML =
    '<div class="annual-year-detail-head"><h4>' +
    openYear +
    '年逐月统计</h4><button type="button" class="annual-year-detail-close" data-annual-year-close aria-label="收起 ' +
    openYear +
    '年逐月统计">收起</button></div><table class="annual-year-month-table"><caption class="sr-only">' +
    openYear +
    '年各月事件、天数、地点和同伴统计，范围外月份与零值月份分别标记</caption><thead><tr><th scope="col">月份</th>' +
    columns.map(([, label]) => '<th scope="col">' + label + '</th>').join('') +
    '</tr></thead><tbody>' +
    rowsHtml +
    '</tbody></table>';
   yearDetailEl.hidden = false;
   yearDetailEl
    .querySelector?.('[data-annual-year-close]')
    ?.addEventListener('click', () => setOpenYear(null));
   for (const button of yearDetailEl.querySelectorAll?.('[data-annual-year-month-link]') || []) {
    button.onclick = () => {
     const [year, month] = button.dataset.annualYearMonthLink.split('-').map(Number);
     openAnnualMonth(
      year,
      month - 1,
      button,
      rows,
      period,
      annualDetailSource(period, rows, month - 1, null, year),
     );
    };
   }
  };
  function setOpenYear(year) {
   openYear = year;
   for (const button of yearContainer?.querySelectorAll?.('[data-annual-year]') || []) {
    const active = Number(button.dataset.annualYear) === openYear;
    button.setAttribute('aria-expanded', String(active));
    button.classList.toggle('active', active);
   }
   renderYearDetail();
  }
  const renderYearBars = (key) => {
   if (!yearContainer || !yearValues) return;
   const values = yearValues[key] || [];
   const peak = Math.max(1, ...values);
   const unit = annualMetricAria[key];
   yearContainer.innerHTML = yearValues.years
    .map((year, index) => {
     const value = values[index] || 0;
     const label = String(value);
     const fullLabel = year + '年，' + value + unit;
     const shortYear = "'" + String(year).slice(-2);
     return (
      '<button type="button" class="annual-year-bar" data-annual-year="' +
      year +
      '" aria-expanded="' +
      String(openYear === year) +
      '" aria-controls="annual-year-detail" aria-label="' +
      E(fullLabel) +
      '" title="' +
      E(fullLabel) +
      '"><strong style="--month-count-digits:' +
      label.length +
      '">' +
      label +
      '</strong><i style="--month-ratio:' +
      value / peak +
      '"></i><span class="annual-year-label" aria-hidden="true">' +
      shortYear +
      '</span></button>'
     );
    })
    .join('');
   for (const button of yearContainer.querySelectorAll?.('[data-annual-year]') || []) {
    button.onclick = () => {
     const year = Number(button.dataset.annualYear);
     setOpenYear(openYear === year ? null : year);
     if (openYear != null)
      yearContainer
       .querySelector?.('[data-annual-year="' + openYear + '"]')
       ?.focus?.({ preventScroll: true });
    };
   }
   if (openYear != null) renderYearDetail();
  };
  const applyMetric = (key) => {
   if (!annualMetricTitles[key]) return;
   metric = key;
   summarySection?.setAttribute?.('data-metric', key);
   const values = metricValuesFor(key);
   const peak = Math.max(1, ...values);
   const unit = annualMetricAria[key];
   for (const [index, button] of buttons.entries()) {
    const entry = entries[index];
    const value = values[index] || 0;
    const count = button.querySelector?.('strong');
    const stem = button.querySelector?.('i');
    if (count) {
     count.textContent = String(value);
     count.style?.setProperty('--month-count-digits', String(String(value).length));
    }
    if (stem) stem.style?.setProperty('--month-ratio', value / peak);
    const monthLabel = entry
     ? (period.custom ? entry.year + '年' + (entry.month + 1) + '月' : entry.month + 1 + '月') +
       '，' +
       value +
       ' ' +
       unit
     : '';
    button.setAttribute('aria-label', monthLabel);
   }
   if (titleEl) {
    const label = titleEl.querySelector?.('.annual-module-toggle-label');
    const text = report.monthTitle || annualMetricTitles[key];
    if (label) label.textContent = text;
    else titleEl.textContent = text;
   }
   renderYearBars(key);
   renderDetail();
   show(selectedIndex);
  };
  annualMonthMetric = applyMetric;
  const sync = () => {
   for (const [index, button] of buttons.entries())
    button.setAttribute('aria-pressed', String(index === selectedIndex));
   renderDetail();
   show(selectedIndex);
  };
  sync();
  grid.onpointerleave = () => show(selectedIndex);
  grid.onfocusout = (event) => {
   if (!grid.contains(event.relatedTarget)) show(selectedIndex);
  };
  for (const [index, button] of buttons.entries()) {
   button.onpointerenter = (event) => {
    if (event.pointerType !== 'touch') show(index);
   };
   button.onfocus = () => {
    if (button.matches(':focus-visible')) show(index);
   };
   button.onclick = () => {
    selectedIndex = selectedIndex === index ? null : index;
    sync();
   };
   button.onkeydown = (event) => {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
   };
  }
  applyMetric(annualMetricMeta[annualReviewMetric] ? annualReviewMetric : 'events');
  const getSelected = () => selectedIndex;
  getSelected.reset = () => {
   if (selectedIndex == null) return;
   selectedIndex = null;
   sync();
  };
  return getSelected;
 }
 // The four primary numbers are one always-selected metric switcher over a
 // single inline detail region. The monthly chart, unit, ranking and notes all
 // follow the selected metric; the global peak summary stays once above it.
 function setupAnnualDetail(report, period, palette, rows = []) {
  const wrap = $('annual-detail');
  if (!wrap) return;
  const title = $('annual-detail-title'),
   body = $('annual-metric-side'),
   unitEl = $('annual-detail-unit');
  if (!title || !body) return;
  const buttons = [...document.querySelectorAll('#annual-body [data-annual-stat]')];
  let overviewAnchor = null;
  let overviewFocus = null;
  const details = report.details || {};
  const categoryRankingHtml = (rows) => {
   const top = rows.slice(0, 3);
   const narrowCategoryLayout = typeof window !== 'undefined' && window.innerWidth <= 650;
   const second = rows.slice(3, narrowCategoryLayout ? 6 : 7);
   const rest = rows.slice(narrowCategoryLayout ? 6 : 7);
   const categoryButton = ([name, count], rank, isTop) => {
    const icon = activityIcon(name);
    return (
     '<button type="button" class="annual-category-item annual-month-chip' +
     (isTop ? ' is-top' : '') +
     '" aria-controls="annual-drilldown" aria-expanded="false" data-annual-category="' +
     E(name) +
     '" data-category-rank="' +
     rank +
     '"><span class="sr-only">' +
     E(name + ' ' + count) +
     '</span><span class="annual-category-icon" aria-hidden="true">' +
     (icon ? entityIcon(icon, 'annual-featured-icon') : '') +
     '</span><span class="annual-category-name" aria-hidden="true" title="' +
     E(name) +
     '">' +
     E(name) +
     '</span><b class="annual-category-value" aria-hidden="true">' +
     count +
     '</b></button>'
    );
   };
   return (
    '<ol class="annual-category-rank" aria-label="类别排行">' +
    '<li class="annual-category-row annual-category-row-top">' +
    top.map((row, index) => categoryButton(row, index + 1, true)).join('') +
    '</li>' +
    (second.length
     ? '<li class="annual-category-row annual-category-row-second">' +
       second.map((row, index) => categoryButton(row, index + 4, false)).join('') +
       '</li>'
     : '') +
    '</ol>' +
    (rest.length
     ? '<div class="annual-bar-more" role="group" aria-label="其余类别">' +
       rest
        .map(([name, count]) => {
         const icon = activityIcon(name);
         const label = name + ' ' + count;
         return (
          '<button type="button" class="annual-bar-more-item annual-month-chip" aria-controls="annual-drilldown" aria-expanded="false" data-annual-category="' +
          E(name) +
          '" title="' +
          E(label) +
          '" aria-label="' +
          E(label) +
          '">' +
          (icon ? entityIcon(icon, 'annual-bar-more-icon') : '') +
          '<b aria-hidden="true">' +
          count +
          '</b></button>'
         );
        })
        .join('') +
       '</div>'
     : '')
   );
  };
  const includeYear = period.start.getFullYear() !== period.end.getFullYear();
  let performanceItems = [];
  let performanceSummaryHtml = '';
  let performancePrepared = false;
  const preparePerformance = () => {
   if (performancePrepared) return;
   performancePrepared = true;
   performanceItems = annualPerformanceEvents(
    rows,
    (name) => getBaseCoords().get(normalizePlace(name)),
    includeYear,
   );
   const performanceCounts = [
    ...performanceItems.reduce((counts, item) => {
     counts.set(item.label, (counts.get(item.label) || 0) + 1);
     return counts;
    }, new Map()),
   ].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
   performanceSummaryHtml = performanceCounts.length
    ? '<span class="annual-performance-summary" role="list" aria-label="演出活动类型次数">' +
      performanceCounts
       .map(([label, count]) => {
        const icon = activityIcon(label);
        const labelText = label + ' ' + count + '次';
        return (
         '<span class="annual-performance-stat" role="listitem" title="' +
         E(labelText) +
         '" aria-label="' +
         E(labelText) +
         '">' +
         (icon ? entityIcon(icon, 'annual-performance-stat-icon') : '') +
         '<b aria-hidden="true">' +
         count +
         '</b></span>'
        );
       })
       .join('') +
      '</span>'
    : '';
  };
  const performanceHtml = () => {
   preparePerformance();
   return (
    '<section class="annual-module annual-performance-panel" aria-labelledby="annual-performance-title"><div class="annual-side-head"><h4 id="annual-performance-title">演出活动</h4>' +
    performanceSummaryHtml +
    '</div>' +
    (performanceItems.length
     ? '<ol class="annual-performance-list' +
       (includeYear ? ' is-cross-year' : '') +
       '">' +
       performanceItems
        .map((item, index) => {
         const eventTitle = item.event?.title || '事件';
         const date = new Date(item.day).toISOString().slice(0, 10);
         const icon = activityIcon(item.label);
         const dateText = period.custom ? formatUtcShortStamp(item.day) : item.dateText;
         return (
          '<li class="annual-performance-item"><time datetime="' +
          date +
          '">' +
          E(dateText) +
          '</time><button type="button" class="annual-performance-title detail-text-action" data-annual-performance="' +
          index +
          '" data-performance-category="' +
          E(item.label) +
          '" aria-haspopup="dialog" aria-controls="event-detail-dialog" aria-label="' +
          E(
           (period.custom ? formatUtcShortStamp(item.day) : item.dateText) +
            '，' +
            item.label +
            '，' +
            eventTitle +
            '，查看事件详情',
          ) +
          '">' +
          (icon ? entityIcon(icon, 'annual-performance-icon') : '') +
          '<span class="annual-performance-name">' +
          E(eventTitle) +
          '</span></button></li>'
         );
        })
        .join('') +
       '</ol>'
     : emptyState({ icon: 'activity-stage', text: '此范围内没有演出活动。' })) +
    '</section>'
   );
  };
  const sideHtml = {
   events: () => ({
    html:
     '<section class="annual-module annual-side-module"><div class="annual-side-head"><h4>' +
     annualMetricMeta.events.sideTitle +
     '</h4></div>' +
     (details.categories?.length
      ? categoryRankingHtml(details.categories)
      : emptyState({ icon: 'activity-compass', text: '此范围内没有识别到活动类型。' })) +
     '</section>' +
     performanceHtml(),
   }),
   days: () => {
    const total = details.days?.total || 0;
    const heatmap = annualCompactHeatmapHtml(rows, period);
    return {
     html:
      '<div class="annual-side-head"><h4>' +
      annualMetricMeta.days.sideTitle +
      '</h4></div><span class="sr-only">活跃热力图，共 ' +
      total +
      '个活跃日</span>' +
      (heatmap || '<p class="annual-detail-note">此范围内没有活跃日。</p>'),
    };
   },
   places: () => {
    const info = details.places || { top: [], newCount: 0 };
    const newCount = info.newCount || 0;
    let firstRecords = '';
    if (!report.custom && report.newPlaces?.length) {
     const summaries = placeSummaries(rows);
     const items = [...report.newPlaces]
      .sort((a, b) => report.newPlaceFirst.get(b) - report.newPlaceFirst.get(a))
      .map((name) =>
       placeInsights.placeRowHtml(placeInsights.placeRow(name, summaries.get(name)), {
        nameOnly: true,
        attributes:
         'data-annual-new-place="' + E(name) + '" aria-haspopup="dialog" aria-controls="place-detail-dialog"',
       }),
      )
      .join('');
     firstRecords =
      '<section class="annual-first-places" aria-labelledby="annual-new"><div class="annual-side-head"><h4 id="annual-new"><span>首次记录</span> <span aria-hidden="true">·</span> <span class="header-count">' +
      newCount +
      '个</span></h4></div><div class="places-list">' +
      items +
      '</div></section>';
    }
    return {
     html:
      '<section class="annual-module annual-side-module"><div class="annual-side-head"><h4 id="annual-top-heading">常去地点</h4></div><div id="annual-top-places" class="annual-top-list"></div></section>' +
      firstRecords,
    };
   },
   partners: () => {
    const shared = report.insights?.sharedMonths || [];
    if (!details.partners?.length && !shared.length)
     return {
      html:
       '<div class="annual-side-head"><h4>' +
       annualMetricMeta.partners.sideTitle +
       '</h4></div><div id="annual-partner-body">' +
       emptyState({ icon: 'person', text: '此范围内没有同伴记录。' }) +
       '</div>',
     };
    const countMap = new Map(details.partners || []);
    const monthMap = new Map(shared);
    const names = [...new Set([...countMap.keys(), ...monthMap.keys()])];
    const entries = names
     .map((name) => ({
      name,
      count: countMap.get(name) || 0,
      months: monthMap.get(name) || 0,
     }))
     .sort((a, b) => b.count - a.count || b.months - a.months || a.name.localeCompare(b.name, 'zh-CN'));
    const topEntries = entries.slice(0, 3);
    const restEntries = entries.slice(3);
    const partnerChips = (list, offset) =>
     list
      .map((entry, index) => {
       const rank = offset + index;
       return (
        '<button type="button" class="annual-month-chip annual-partner-chip" data-rank-tier="' +
        (rank < 3 ? 'top' : rank < 8 ? 'middle' : 'rest') +
        '" data-annual-partner="' +
        E(entry.name) +
        '" aria-haspopup="dialog" aria-controls="partner-detail-dialog" aria-label="' +
        E(entry.name + '，同行 ' + entry.count + '次，查看同伴详情') +
        '" title="' +
        E(entry.name + ' ' + entry.count) +
        '"><strong class="annual-partner-name">' +
        E(entry.name) +
        '</strong> <span class="annual-partner-count">' +
        entry.count +
        '</span></button>'
       );
      })
      .join('');
    return {
     html:
      '<div class="annual-side-head"><h4>' +
      annualMetricMeta.partners.sideTitle +
      '</h4></div><div id="annual-partner-body"><div class="annual-partner-top" role="group" aria-label="同伴排行前三">' +
      partnerChips(topEntries, 0) +
      '</div>' +
      (restEntries.length
       ? '<div class="annual-partner-rows" role="group" aria-label="同伴排行">' +
         partnerChips(restEntries, 3) +
         '</div>'
       : '') +
      '</div>',
    };
   },
  };
  const renderPlaces = () => {
   const list = $('annual-top-places');
   if (!list) return;
   list.innerHTML =
    report.top
     .map(([name, total], index) => {
      const chars = Array.from(name);
      const displayName =
       chars.length > 12
        ? '<span class="annual-name-prefix">' +
          E(chars.slice(0, -5).join('')) +
          '</span><span>' +
          E(chars.slice(-5).join('')) +
          '</span>'
        : E(name);
      const rank = index + 1;
      const mark =
       rank <= 3
        ? '<span class="annual-rank-medal" data-annual-medal="' +
          rank +
          '" aria-hidden="true">' +
          rank +
          '</span>'
        : rank <= 5
          ? '<span class="annual-rank-number" data-annual-rank="' +
            rank +
            '" aria-hidden="true">' +
            rank +
            '</span>'
          : '<span class="annual-rank-empty" aria-hidden="true"></span>';
      return (
       '<button type="button" class="annual-row" data-annual-place="' +
       index +
       '" aria-controls="annual-drilldown"><span class="sr-only">第 ' +
       rank +
       '名</span>' +
       mark +
       '<span class="annual-name" title="' +
       E(name) +
       '">' +
       displayName +
       '</span><b>' +
       total +
       '</b></button>'
      );
     })
     .join('') || emptyState({ icon: 'place', text: '暂无地点记录' });
   for (const button of list.querySelectorAll('[data-annual-place]')) {
    button.onclick = () => {
     const name = report.top[Number(button.dataset.annualPlace)][0];
     showAnnualPlace(name, { trigger: button, source: annualDetailSource(period, rows) });
    };
   }
  };
  const bindPartnerRows = () => {
   for (const button of body.querySelectorAll('[data-annual-partner]')) {
    button.onclick = () =>
     openPartnerDetails(button.dataset.annualPartner, {
      trigger: button,
      source: annualDetailSource(period, rows),
     });
   }
  };
  const open = (key) => {
   const meta = key ? annualMetricMeta[key] : null;
   if (key && !meta) return;
   const overlay = $('annual-review');
   const previousScrollTop = overlay?.scrollTop ?? 0;
   const wasActive = Boolean(annualReviewMetric);
   annualReviewMetric = meta ? key : null;
   const active = Boolean(meta);
   if (active && !wasActive) {
    overviewAnchor = captureAnnualScroll(overlay);
    overviewFocus = document.activeElement;
   }
   const overview = $('annual-overview');
   const yoy = $('annual-yoy');
   const footprint = $('annual-footprint');
   const yearDistribution = $('annual-year-distribution');
   if (overview) overview.hidden = active;
   if (yoy) yoy.hidden = active;
   if (yearDistribution) yearDistribution.hidden = !active;
   wrap.hidden = !active;
   for (const button of buttons)
    button.setAttribute('aria-pressed', String(button.dataset.annualStat === key));
   if (!active) {
    if (footprint) footprint.hidden = true;
    body.innerHTML = '';
    wrap.dataset.metric = '';
    if (overlay) restoreAnnualScroll(overlay, overviewAnchor);
    if (overviewFocus?.isConnected) overviewFocus.focus({ preventScroll: true });
    return;
   }
   annualMonthMetric?.(key);
   wrap.dataset.metric = key;
   title.textContent = meta.label + '详情';
   if (unitEl) unitEl.textContent = '单位：' + meta.unit;
   body.classList.toggle('annual-module', key === 'days' || key === 'partners');
   delete body.dataset.annualCollapsible;
   body.innerHTML = sideHtml[key]().html;
   enhanceAnnualModuleCollapses(body);
   if (key === 'events') {
    for (const button of body.querySelectorAll('[data-annual-category]')) {
     button.onclick = () => {
      const matches = rows.filter(
       ({ event }) => annualCategoryLabel(eventActivity(event)) === button.dataset.annualCategory,
      );
      openAnnualEventList('', matches, button, rows, period, annualDetailSource(period, rows));
     };
    }
    for (const button of body.querySelectorAll('[data-annual-performance]')) {
     button.onclick = () => {
      const item = performanceItems[Number(button.dataset.annualPerformance)];
      if (item?.event)
       showEventDetails(item.event, button, {
        day: item.day,
        source: annualDetailSource(period, rows),
       });
     };
    }
   }
   if (key === 'places') renderPlaces();
   if (key === 'partners') bindPartnerRows();
   if (key === 'days') {
    const heatmap = body.querySelector?.('.annual-year-heatmap');
    syncAnnualHeatmapWeekLabels(heatmap);
    annualHeatResize?.disconnect();
    annualHeatResize = null;
    if (heatmap && typeof ResizeObserver === 'function') {
     annualHeatResize = new ResizeObserver(() => syncAnnualHeatmapWeekLabels(heatmap));
     annualHeatResize.observe(heatmap);
    }
   } else {
    annualHeatResize?.disconnect();
    annualHeatResize = null;
   }
   if (key === 'places') {
    for (const button of body.querySelectorAll('[data-annual-new-place]')) {
     button.onclick = () =>
      showAnnualPlace(button.dataset.annualNewPlace, {
       trigger: button,
       source: annualDetailSource(period, rows),
      });
    }
   }
   if (footprint) footprint.hidden = key !== 'places';
   if (key === 'places') getAnnualView()?.refreshMaps?.();
   bindAnnualDayCells(body, rows, period);
   if (overlay && wasActive) {
    overlay.scrollTop = previousScrollTop;
   } else if (overlay) {
    const overlayRect = overlay.getBoundingClientRect();
    const rect = wrap.getBoundingClientRect();
    if (overlayRect.height > 0 && rect.height > 0) {
     const header = overlay.querySelector('.report-page-heading');
     const stats = overlay.querySelector('.annual-stats');
     let reference = overlayRect.top + 1;
     if (header) reference = Math.max(reference, header.getBoundingClientRect().bottom);
     if (stats) {
      const statsRect = stats.getBoundingClientRect();
      if (statsRect.bottom > reference && statsRect.top < overlayRect.bottom)
       reference = Math.max(reference, statsRect.bottom);
     }
     const delta = rect.top - reference;
     if (Math.abs(delta) > 1) overlay.scrollTop += delta;
    }
   }
  };
  for (const [index, button] of buttons.entries()) {
   button.onclick = () => {
    const key = button.dataset.annualStat;
    if (!annualMetricMeta[key]) return;
    closeAnnualDrilldown({ restoreFocus: false, restoreScroll: false });
    if (annualReviewMetric === key) {
     open(null);
    } else open(key);
   };
   button.onkeydown = (event) => {
    const next = {
     ArrowLeft: index - 1,
     ArrowRight: index + 1,
     Home: 0,
     End: buttons.length - 1,
    }[event.key];
    if (next == null) return;
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length].focus();
   };
  }
  open(annualMetricMeta[annualReviewMetric] ? annualReviewMetric : null);
 }

 return {
  setAnnualTitle,
  annualMonthMetricValues,
  annualDetailSource,
  annualMonthBarEntries,
  annualMonthBarValue,
  setupAnnualMonths,
  setupAnnualDetail,
  getReviewMetric: () => annualReviewMetric,
  setReviewMetric: (value) => {
   annualReviewMetric = value;
  },
 };
}
