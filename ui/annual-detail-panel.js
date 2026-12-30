// Annual metric sidebar and wiring for the monthly panel.
// Dependency-injection factory; app.js wires review state accessors and drilldown callbacks.
import { escape as E } from '../lib/core.js';
import { formatUtcShortStamp } from '../lib/date-format.js';
import { activityIcon } from '../lib/activity.js';
import { normalizePlace } from '../lib/organize.js';
import { emptyState } from './empty.js';
import { annualCategoryLabel, annualPerformanceEvents } from './annual-insights.js';
import { createAnnualDetailSource, annualMonthBarEntries } from './annual-detail-helpers.js';
import { createAnnualMonthPanel } from './annual-month-panel.js';
import { annualCompactHeatmapHtml, annualMetricMeta, syncAnnualHeatmapWeekLabels } from './annual-heatmap.js';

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
 const annualDetailSource = createAnnualDetailSource({ annualRowsForDay, annualRowsForMonth });
 const months = createAnnualMonthPanel({
  $,
  reviewEvents,
  getReviewMetric: () => annualReviewMetric,
  annualDetailSource,
  bindAnnualDayCells,
  showEventDetails,
  showAnnualPlace,
  openPartnerDetails,
  openAnnualMonth,
  openAnnualYearRecords,
  syncAnnualYearExpanded,
 });

 function setAnnualTitle(text) {
  const heading = $('annual-title');
  if (heading) heading.textContent = text;
  const display = $('annual-title-display');
  if (display) display.textContent = text;
 }
 let annualHeatResize = null;
 globalThis.addEventListener?.(
  'resize',
  () => {
   const panel = $('annual-detail')?.querySelector?.('.annual-year-heatmap');
   if (panel) syncAnnualHeatmapWeekLabels(panel);
   months.syncAnnualMonthPlaceList();
  },
  { passive: true },
 );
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
   months.setMetric(key);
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
  annualMonthMetricValues: months.annualMonthMetricValues,
  annualDetailSource,
  annualMonthBarEntries,
  annualMonthBarValue: months.annualMonthBarValue,
  setupAnnualMonths: months.setupAnnualMonths,
  setupAnnualDetail,
  getReviewMetric: () => annualReviewMetric,
  setReviewMetric: (value) => {
   annualReviewMetric = value;
  },
 };
}
