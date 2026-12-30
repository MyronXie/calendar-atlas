// Monthly chart, selected month detail and custom-period year distribution.
import { escape as E } from '../lib/core.js';
import { occurrenceDays, rowPartners } from '../lib/travel.js';
import { annualMonthDetail, annualYearMetricValues, annualYearMonthSummary } from './annual-insights.js';
import {
 annualMonthDetailHtml,
 annualMonthDetailRangeKey,
 annualFocusDescriptor,
 annualFocusTarget,
 annualDetailScrollState,
 restoreAnnualDetailScroll,
 annualMonthBarEntries,
} from './annual-detail-helpers.js';
import { annualMetricAria, annualMetricMeta, annualMetricTitles } from './annual-heatmap.js';

export function createAnnualMonthPanel({
 $,
 reviewEvents,
 getReviewMetric,
 annualDetailSource,
 bindAnnualDayCells,
 showEventDetails,
 showAnnualPlace,
 openPartnerDetails,
 openAnnualMonth,
 openAnnualYearRecords,
 syncAnnualYearExpanded,
}) {
 let annualMonthMetric = null;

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
 const annualMonthDetailMemory = new Map();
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
  const reviewMetric = getReviewMetric();
  const initialMetric = annualMetricMeta[reviewMetric] ? reviewMetric : 'events';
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
   applyMetric(initialMetric);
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
  let metric = initialMetric;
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
   const close = yearDetailEl.querySelector?.('[data-annual-year-close]');
   if (close) close.onclick = () => setOpenYear(null);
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
  applyMetric(initialMetric);
  const getSelected = () => selectedIndex;
  getSelected.reset = () => {
   if (selectedIndex == null) return;
   selectedIndex = null;
   sync();
  };
  return getSelected;
 }
 return {
  annualMonthMetricValues,
  annualMonthBarValue,
  setupAnnualMonths,
  syncAnnualMonthPlaceList,
  setMetric: (key) => annualMonthMetric?.(key),
 };
}
