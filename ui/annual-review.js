// Annual review controller: renderer, open/refresh lifecycle, range/year
// controls, event bindings and cross-dialog coordination. State stays single-owner.
import { escape as E } from '../lib/core.js';
import { shortRegionName } from '../lib/geo.js';
import {
 annualPalette,
 annualV3Palette,
 formatVisitMonths,
 reportIncludeYear,
 shanghaiViewDistricts,
} from '../lib/map-shared.js';
import { occurrenceDays } from '../lib/travel.js';
import { entityIcon } from './control.js';
import { countUpAll } from './count-up.js';
import { store, STORAGE_KEYS, reviewMapOptions } from './state.js';
import { runtime } from './runtime.js';
import { annualMetricAria, annualMetricMeta, annualMetricTitles } from './annual-heatmap.js';

export function createAnnualReview(deps) {
 const {
  $,
  annualMaps,
  annualDrilldown,
  annualDetailPanel,
  setAnnualTitle,
  renderAnnualYearSelect,
  annualYears,
  reviewPeriod,
  annualReport,
  reviewEvents,
  annualMonthMetricValues,
  annualMonthBarEntries,
  annualMonthBarValue,
  setupAnnualMonths,
  setupAnnualDetail,
  reviewStatCards,
  reviewHighlights,
  annualOverviewHtml,
  annualYoyHtml,
  bindAnnualOverviewMonths,
  bindAnnualMemories,
  bindAnnualDayCells,
  bindAnnualYoyDetails,
  openReportPreview,
  prepareReportPreview,
  refreshAnnualPreview,
  annualShareOptions,
  normalizeDateRange,
  calendarDateBounds,
  formatRangeLabel,
  colors,
  showMapHint,
  getStateInputs,
  getShanghaiLandmarks,
  getSource,
  partnerDetailUi,
  placeInsights,
  eventDetail,
  tripHost,
  rememberFootprintPosition,
  restoreFootprintPosition,
 } = deps;
 let annualView = null;
 let annualAvailableYears = [];
 let annualOpenRequest = 0;
 let annualRenderer = null;
 function getView() {
  return annualView;
 }
 function getOpenRequest() {
  return annualOpenRequest;
 }
 function getAvailableYears() {
  return annualAvailableYears;
 }
 function setRenderer(renderer) {
  annualRenderer = renderer;
 }
 function setAnnualStatus(text, announceOnly = false) {
  const status = $('annual-status');
  status.textContent = text;
  status.classList.toggle('sr-only', Boolean(text) && announceOnly);
 }
 function setAnnualMapPending(pending) {
  const overlay = $('annual-review');
  if (pending) overlay.dataset.mapsPending = 'true';
  else delete overlay.dataset.mapsPending;
 }
 let annualModuleCounter = 0;
 const annualCollapsedModules = new Set();
 function annualModuleHeading(head) {
  return head?.querySelector?.('h3, h4') || null;
 }
 function annualModuleKey(mod, heading) {
  const id = mod.id || mod.getAttribute?.('data-annual-map-panel') || heading.id || '';
  return id + '|' + (heading.textContent || '').trim();
 }
 function enhanceAnnualModuleCollapses(root) {
  if (!root || typeof document === 'undefined' || typeof document.createElement !== 'function') return;
  if (!root.querySelectorAll || !root.children) return;
  let modules = [];
  try {
   const selector =
    '.annual-module, .annual-overview-panel, .annual-memory-panel, .annual-summary, .annual-year-distribution, .annual-first-places';
   modules = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
  } catch {
   return;
  }
  for (const mod of modules) {
   if (!mod || mod.dataset?.annualCollapsible === 'true' || mod.matches?.('.annual-map-collapse')) continue;
   const children = [...(mod.children || [])];
   const head = children.find((child) =>
    child.matches?.('.annual-panel-head, .annual-side-head, .annual-month-head, .annual-map-head'),
   );
   const heading = annualModuleHeading(head);
   if (!head || !heading || heading.querySelector?.('.annual-module-toggle')) continue;
   if (!mod.append || !document.createElement) continue;
   const body = document.createElement('div');
   body.className = 'annual-module-body';
   body.id = 'annual-module-body-' + ++annualModuleCounter;
   const after = children.slice(children.indexOf(head) + 1);
   for (const sibling of after) body.append(sibling);
   const toggle = document.createElement('button');
   toggle.type = 'button';
   toggle.className = 'annual-module-toggle section-heading';
   toggle.setAttribute('aria-expanded', 'true');
   toggle.setAttribute('aria-controls', body.id);
   toggle.innerHTML =
    entityIcon('chevron', 'section-chevron') +
    '<span class="annual-module-toggle-label heading-summary">' +
    heading.innerHTML +
    '</span>';
   heading.innerHTML = '';
   heading.append(toggle);
   mod.append(body);
   mod.dataset.annualCollapsible = 'true';
   const key = annualModuleKey(mod, heading);
   const setCollapsed = (collapsed) => {
    body.hidden = collapsed;
    toggle.setAttribute('aria-expanded', String(!collapsed));
    if (collapsed) annualCollapsedModules.add(key);
    else annualCollapsedModules.delete(key);
   };
   const toggleCollapsed = () => setCollapsed(toggle.getAttribute('aria-expanded') === 'true');
   toggle.onclick = toggleCollapsed;
   toggle.onkeydown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggleCollapsed();
   };
   if (annualCollapsedModules.has(key)) setCollapsed(true);
  }
 }
 const annualScrollAnchors = [
  '#annual-month-detail',
  '.annual-performance-panel',
  '.annual-first-places',
  '#annual-metric-side .annual-side-module',
  '#annual-summary',
  '#annual-metric-side',
  '[data-annual-map-panel]',
  '#annual-footprint',
  '#annual-overview-table',
  '.annual-memory-panel',
  '#annual-detail',
  '#annual-overview',
 ];
 function annualAnchorSelector(element) {
  if (!element) return '';
  if (element.id) return '#' + element.id;
  const panel = element.getAttribute?.('data-annual-map-panel');
  if (panel != null) return '[data-annual-map-panel="' + panel.replace(/"/g, '\\"') + '"]';
  for (const cls of [
   'annual-performance-panel',
   'annual-first-places',
   'annual-side-module',
   'annual-memory-panel',
   'annual-overview-panel',
  ]) {
   if (element.classList?.contains(cls)) return '.' + cls;
  }
  return '';
 }
 function captureAnnualScroll(overlay) {
  const scrollTop = overlay.scrollTop;
  const snapshot = { scrollTop, anchor: '', offset: 0 };
  if (scrollTop <= 0) return snapshot;
  const overlayRect = overlay.getBoundingClientRect();
  const header = overlay.querySelector('.report-page-heading');
  let reference = overlayRect.top + 1;
  if (header) reference = Math.max(reference, header.getBoundingClientRect().bottom);
  const stats = overlay.querySelector('.annual-stats');
  if (stats) {
   const rect = stats.getBoundingClientRect();
   if (rect.bottom > reference && rect.top < overlayRect.bottom) reference = Math.max(reference, rect.bottom);
  }
  let nearestBelow = null;
  for (const selector of annualScrollAnchors) {
   let elements;
   try {
    elements = overlay.querySelectorAll(selector);
   } catch {
    continue;
   }
   for (const element of elements) {
    const rect = element.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= reference + 1 || rect.top >= overlayRect.bottom) continue;
    const anchor = annualAnchorSelector(element);
    if (!anchor) continue;
    if (rect.top <= reference + 1) return { scrollTop, anchor, offset: rect.top - overlayRect.top };
    if (!nearestBelow || rect.top < nearestBelow.top)
     nearestBelow = { top: rect.top, scrollTop, anchor, offset: rect.top - overlayRect.top };
   }
  }
  return nearestBelow || snapshot;
 }
 function restoreAnnualScroll(overlay, snapshot) {
  if (!snapshot) return;
  const maxScroll = Math.max(0, overlay.scrollHeight - overlay.clientHeight);
  if (snapshot.scrollTop <= 0) {
   overlay.scrollTop = 0;
   return;
  }
  let next = snapshot.scrollTop;
  if (snapshot.anchor) {
   const anchor = overlay.querySelector(snapshot.anchor);
   if (anchor) {
    const overlayRect = overlay.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    next = overlay.scrollTop + (rect.top - overlayRect.top - snapshot.offset);
   }
  }
  next = Math.max(0, Math.min(maxScroll, Math.round(next)));
  if (Math.abs(overlay.scrollTop - next) > 0.5) overlay.scrollTop = next;
 }
 function renderAnnual(
  year,
  custom = $('annual-year-select').value === 'range',
  selectedMonth = null,
  mapRefresh = false,
 ) {
  annualMaps.disconnect();
  const previous = mapRefresh ? annualView : null;
  const previousShanghaiView = annualView?.shanghaiView === 'center' ? 'center' : 'city';
  const overlay = $('annual-review');
  const keepDrilldown = mapRefresh && annualDrilldown.hasOpen();
  const yoyWasOpen = mapRefresh && Boolean($('annual-yoy')?.open);
  if (!keepDrilldown) annualDrilldown.close({ restoreFocus: false });
  const scrollSnapshot = captureAnnualScroll(overlay);
  annualView = { year, custom, shanghaiView: previousShanghaiView };
  overlay.dataset.year = year;
  const index = annualAvailableYears.indexOf(year);
  $('annual-prev').disabled = index >= annualAvailableYears.length - 1;
  $('annual-next').disabled = index <= 0;
  $('annual-prev').hidden = $('annual-next').hidden = custom;
  $('annual-range-controls').hidden = !custom;
  setAnnualTitle(custom ? '时段回顾' : year + ' 年度回顾');
  renderAnnualYearSelect(year, custom);
  setAnnualStatus('');
  let annualNotice = '';
  let period;
  if (custom) {
   const rawFrom = $('annual-range-from').value;
   const rawTo = $('annual-range-to').value;
   const [fromValue, toValue] = normalizeDateRange([rawFrom, rawTo]);
   if (rawFrom !== fromValue) $('annual-range-from').value = fromValue;
   if (rawTo !== toValue) $('annual-range-to').value = toValue;
   const bounds = calendarDateBounds();
   const validRange =
    bounds.min && bounds.max
     ? formatRangeLabel(bounds.min, bounds.max)
     : bounds.min
       ? bounds.min.replaceAll('-', '/') + '起'
       : bounds.max
         ? bounds.max.replaceAll('-', '/') + '止'
         : '';
   if (validRange) annualNotice = '有效范围：' + validRange;
   period = reviewPeriod(fromValue, toValue, true);
  } else {
   period = reviewPeriod(year + '-01-01', year + '-12-31', false);
  }
  if (annualNotice) setAnnualStatus(annualNotice);
  if (!period) {
   $('annual-body').innerHTML = '<p class="annual-note">开始日期须早于或等于结束日期。</p>';
   $('annual-export').disabled = true;
   $('annual-export').onclick = null;
   restoreAnnualScroll(overlay, scrollSnapshot);
   return;
  }
  if (!$('annual-map-retry').hidden)
   setAnnualStatus('地图加载失败，仍可导出数据洞察；全国足迹与上海足迹暂不可用。联网后重试。');
  const mapsReady = Boolean(
   annualRenderer && runtime.china && runtime.cityBoundaries && getShanghaiLandmarks(),
  );
  annualView.mapsReady = mapsReady;
  const { report, rows: annualRows, previousRows: annualPreviousRows } = annualReport(period, mapsReady);
  annualView.needsWorld = Boolean(report.needsWorld);
  const mountMapsOnly = Boolean(
   mapRefresh &&
   previous &&
   !previous.mapsReady &&
   mapsReady &&
   $('annual-body')?.querySelector('.annual-stats'),
  );
  annualView.statKey = JSON.stringify(report.stats);
  // Keep the original counters, including any frames still pending when maps arrive.
  const counters =
   previous?.statKey === annualView.statKey ? [...$('annual-body').querySelectorAll('.annual-stat b')] : [];
  const topPlaces = new Set(report.top.map(([name]) => name));
  const currentMetric = annualDetailPanel.getReviewMetric();
  const selectedMetric = annualMetricMeta[currentMetric] ? currentMetric : null;
  const initialMetric = selectedMetric || 'events';
  const initialMeta = annualMetricMeta[initialMetric] || annualMetricMeta.events;
  let initialEntries = [];
  let bars = '';
  if (!mountMapsOnly) {
   initialEntries = annualMonthBarEntries(report, period);
   const initialPartnersCache = report.custom
    ? null
    : annualMonthMetricValues(report, period, 'partners', annualRows);
   const initialValues = initialEntries.map((entry) =>
    annualMonthBarValue(report, period, entry, initialMetric, annualRows, initialPartnersCache),
   );
   const peak = Math.max(1, ...initialValues);
   bars = initialEntries
    .map((entry, i) => {
     const v = initialValues[i] || 0;
     const label = String(v);
     return (
      '<button type="button" class="annual-month-bar" data-annual-month="' +
      i +
      '" data-annual-month-key="' +
      E(entry.year + '-' + (entry.month + 1)) +
      '" aria-pressed="' +
      String(selectedMonth === i) +
      '" aria-controls="annual-month-detail" aria-label="' +
      E(
       period.custom
        ? entry.year + '年' + (entry.month + 1) + '月，' + v + annualMetricAria[initialMetric]
        : entry.month + 1 + '月，' + v + annualMetricAria[initialMetric],
      ) +
      '">' +
      '<strong style="--month-count-digits:' +
      label.length +
      '">' +
      label +
      '</strong><i style="--month-ratio:' +
      v / peak +
      '"></i><span>' +
      (period.custom ? String(entry.year).slice(-2) + '/' + (entry.month + 1) : entry.month + 1) +
      '</span></button>'
     );
    })
    .join('');
  }
  let palette = colors();
  annualView.paletteKey = JSON.stringify(palette);
  let nationalPalette = { ...palette, ...annualPalette(palette) };
  const overseasEntries = Array.isArray(report.footprints?.overseas) ? report.footprints.overseas : [];
  const overseasCountries = [...new Set(overseasEntries.map((entry) => entry.country).filter(Boolean))];
  const overseasPlaceList = overseasEntries
   .map((entry) => {
    const label =
     entry.label ||
     [entry.country, entry.name && entry.name !== entry.country ? shortRegionName(entry.name) : '']
      .filter(Boolean)
      .join('·');
    const detail = [
     formatVisitMonths(entry.months, { includeYear: reportIncludeYear(report, entry.months) }),
     Number.isFinite(entry.days) ? entry.days + '天' : '',
    ]
     .filter(Boolean)
     .join(' · ');
    return label + (detail ? ' ' + detail : '');
   })
   .filter(Boolean);
  const overseasAriaLabel =
   '全球足迹，' +
   overseasCountries.length +
   '个国家/地区' +
   (overseasPlaceList.length ? '：' + overseasPlaceList.join('；') : '');
  const toggle = (id, key, label, position = '') =>
   '<label class="annual-map-toggle' +
   (position ? ' ' + position : '') +
   '">' +
   '<input id="' +
   id +
   '" type="checkbox"' +
   (reviewMapOptions[key] ? ' checked' : '') +
   '>' +
   label +
   '</label>';
  const initialShanghaiView = annualView.shanghaiView;
  const shanghaiCollapsed = mapsReady && !report.shanghaiPoints?.length && !report.shanghaiNote;
  const shanghaiInnerRingAvailable = Boolean(
   getShanghaiLandmarks()?.features?.some((feature) => feature.name === '内环高架'),
  );
  const shanghaiOptionDefs = [
   {
    id: 'annual-include-chongming',
    key: 'includeChongming',
    label: '崇明',
    slot: 'left',
    views: ['city'],
    district: '崇明',
   },
   {
    id: 'annual-inner-ring',
    key: 'innerRing',
    label: '内环',
    slot: 'left',
    views: ['center'],
    needsInnerRing: true,
   },
   {
    id: 'annual-aggregate-shanghai',
    key: 'aggregateShanghai',
    label: '聚合',
    slot: 'right',
    views: ['city', 'center'],
   },
  ];
  const shanghaiOptionsFor = (view) => {
   const districtNames = new Set(
    shanghaiViewDistricts(runtime.cityBoundaries, view).map((feature) =>
     shortRegionName(feature.properties.name),
    ),
   );
   return shanghaiOptionDefs.filter((option) => {
    if (!option.views.includes(view)) return false;
    if (option.district && !districtNames.has(option.district)) return false;
    if (option.needsInnerRing && !shanghaiInnerRingAvailable) return false;
    return true;
   });
  };
  const shanghaiOptionHtml = (view) => {
   const available = shanghaiOptionsFor(view);
   return {
    left: available
     .filter((option) => option.slot === 'left')
     .map((option) => toggle(option.id, option.key, option.label))
     .join(''),
    right: available
     .filter((option) => option.slot === 'right')
     .map((option) => toggle(option.id, option.key, option.label))
     .join(''),
   };
  };
  const initialShanghaiOptions = shanghaiOptionHtml(initialShanghaiView);
  if (!getSource().length) {
   $('annual-body').innerHTML =
    '<p class="annual-note annual-empty-state">暂无日历记录</p><div id="annual-overview" class="annual-overview">' +
    reviewHighlights(report, [], period) +
    '</div>';
   enhanceAnnualModuleCollapses($('annual-body'));
   $('annual-export').disabled = true;
   $('annual-export').onclick = null;
   annualView.selectedMonth = () => null;
   restoreAnnualScroll(overlay, scrollSnapshot);
   return;
  }
  const emptyPeriod = !annualRows.length;
  const emptyPeriodYears = annualAvailableYears.filter((value) => value !== year).slice(0, 4);
  const emptyPeriodHtml = emptyPeriod
   ? '<div class="annual-empty-period"><p class="annual-note">所选时段暂无记录，可切换年份或调整日期。</p>' +
     (emptyPeriodYears.length
      ? '<div class="annual-empty-years" role="group" aria-label="可用年份">' +
        emptyPeriodYears
         .map(
          (value) =>
           '<button type="button" class="annual-empty-year" data-annual-empty-year="' +
           value +
           '">' +
           value +
           '年</button>',
         )
         .join('') +
        '</div>'
      : '') +
     '</div>'
   : '';
  const yearDistributionHtml = report.custom
   ? '<div id="annual-year-distribution" class="annual-year-distribution annual-module" data-metric="events"' +
     (selectedMetric ? '' : ' hidden') +
     '><div class="annual-month-head"><div class="annual-month-title-group"><h3 id="annual-year-title">年度分布</h3></div></div><div id="annual-years" class="annual-year-bars" role="group" aria-labelledby="annual-year-title"></div></div>'
   : '';
  const annualBodyHtml =
   (mountMapsOnly
    ? ''
    : reviewStatCards(report) +
      emptyPeriodHtml +
      yearDistributionHtml +
      '<div id="annual-overview" class="annual-overview"' +
      (selectedMetric ? ' hidden' : '') +
      '>' +
      reviewHighlights(report, annualRows, period) +
      annualOverviewHtml(period, annualRows) +
      '</div>' +
      '<div id="annual-detail" class="annual-detail annual-metric-panel" role="region" aria-labelledby="annual-detail-title" data-metric="' +
      E(initialMetric) +
      '"' +
      (selectedMetric ? '' : ' hidden') +
      '><h3 id="annual-detail-title" class="sr-only">' +
      E(initialMeta.label + '详情') +
      '</h3><div class="annual-detail-body' +
      (custom ? ' is-custom' : '') +
      '">' +
      (custom
       ? '<span id="annual-detail-unit" class="annual-detail-unit sr-only">单位：' +
         E(initialMeta.unit) +
         '</span>'
       : '<section id="annual-summary" class="annual-summary annual-module" data-metric="' +
         E(initialMetric) +
         '">' +
         '<div class="annual-month-head"><div class="annual-month-title-group"><h3 id="annual-month-title">' +
         (report.monthTitle || annualMetricTitles[initialMetric]) +
         '</h3></div></div><span id="annual-detail-unit" class="annual-detail-unit sr-only">单位：' +
         E(initialMeta.unit) +
         '</span>' +
         '<div id="annual-months" class="annual-months" style="--month-columns:' +
         initialEntries.length +
         '" role="group" aria-labelledby="annual-month-title" aria-describedby="annual-detail-unit">' +
         bars +
         '</div><div id="annual-month-detail" class="annual-month-detail" role="region" aria-labelledby="annual-month-detail-title" aria-live="polite" hidden></div></section>') +
      '<section id="annual-metric-side" class="annual-metric-side" aria-live="polite"></section></div></div>' +
      annualYoyHtml(report, Boolean(selectedMetric))) +
   (mapsReady
    ? '<div id="annual-footprint" class="annual-footprint"' +
      (selectedMetric === 'places' ? '' : ' hidden') +
      '><div id="annual-maps" class="annual-maps">' +
      (overseasEntries.length
       ? '<section class="annual-map-panel annual-module" data-annual-map-panel="global"><div class="annual-map-head"><h3><span>全球足迹</span> <span aria-hidden="true">·</span> <span class="header-count">' +
         overseasCountries.length +
         '个国家</span></h3></div><div class="annual-map-frame"><canvas id="annual-global-map" role="img" aria-label="' +
         E(overseasAriaLabel) +
         '" title="' +
         E(overseasAriaLabel) +
         '"></canvas></div>' +
         '</section>'
       : '') +
      '<section class="annual-map-panel annual-module" data-annual-map-panel="china"><div class="annual-map-head"><h3><span>全国足迹</span> <span aria-hidden="true">·</span> <span class="header-count">' +
      E(report.domesticCoverage || report.coverage) +
      '</span></h3><div class="annual-map-key" aria-label="全国足迹图例"><span><i style="background:' +
      nationalPalette.accent +
      '"></i>到访</span><span><i style="background:' +
      nationalPalette.mid +
      '"></i>省份</span>' +
      (report.visits?.historyProvinces?.size
       ? '<span><i style="background:' + nationalPalette.history + '"></i>历史到访</span>'
       : '') +
      '</div></div><div class="annual-map-frame"><canvas id="annual-map" role="img" aria-label="' +
      E('全国足迹，' + (report.domesticCoverage || report.coverage)) +
      '"></canvas><div id="annual-map-tooltip" class="map-point-hint" role="tooltip" hidden></div><div class="annual-map-toggles">' +
      toggle('annual-include-south-china-sea', 'includeSouthChinaSea', '南海诸岛') +
      toggle('annual-focus-visited', 'focusVisitedCities', '聚焦到访') +
      '</div></div></section>' +
      (shanghaiCollapsed
       ? '<details class="annual-map-panel annual-module annual-map-collapse" data-annual-map-panel="shanghai" open><summary class="annual-map-summary section-heading">' +
         entityIcon('chevron', 'section-chevron') +
         '<span class="heading-summary"><span>上海足迹</span> <span aria-hidden="true">·</span> <span class="header-count">0个地点</span></span></summary>'
       : '<section class="annual-map-panel annual-module" data-annual-map-panel="shanghai">') +
      '<div class="annual-map-head"><h3><span>上海足迹</span> <span aria-hidden="true">·</span> <span class="header-count">' +
      E(report.shanghaiCoverage) +
      '</span></h3><div class="annual-map-switch" role="group" aria-label="上海地图范围"><button type="button" class="annual-map-switch-btn' +
      (initialShanghaiView === 'city' ? ' is-active' : '') +
      '" data-shanghai-map-view="city" aria-pressed="' +
      String(initialShanghaiView === 'city') +
      '">全市</button><button type="button" class="annual-map-switch-btn' +
      (initialShanghaiView === 'center' ? ' is-active' : '') +
      '" data-shanghai-map-view="center" aria-pressed="' +
      String(initialShanghaiView === 'center') +
      '">核心</button></div></div><div class="annual-map-frame"><canvas id="annual-shanghai-map" role="img" aria-label="' +
      E('上海足迹，' + report.shanghaiCoverage) +
      '"></canvas><div id="annual-shanghai-tooltip" class="map-point-hint" role="tooltip" hidden></div><div id="annual-shanghai-toggles" class="annual-map-toggles annual-shanghai-toggles">' +
      initialShanghaiOptions.left +
      '</div><div id="annual-shanghai-east-toggles" class="annual-map-toggles annual-shanghai-east-toggles">' +
      initialShanghaiOptions.right +
      '</div></div>' +
      (shanghaiCollapsed ? '</details>' : '</section>') +
      '</div>' +
      (report.shanghaiNote ? '<p class="annual-note">' + E(report.shanghaiNote) + '</p>' : '') +
      '</div>'
    : '');
  if (mountMapsOnly) annualMaps.mountFootprint(annualBodyHtml);
  else {
   $('annual-body').innerHTML = annualBodyHtml;
  }
  if (yoyWasOpen && $('annual-yoy')) $('annual-yoy').open = true;
  if (!mountMapsOnly && counters.length && counters.length === report.stats.length) {
   $('annual-body')
    .querySelectorAll('.annual-stat b')
    .forEach((node, i) => node.replaceWith(counters[i]));
  } else if (!mountMapsOnly) countUpAll($('annual-body'), '.annual-stat b');
  enhanceAnnualModuleCollapses($('annual-body'));
  bindAnnualOverviewMonths($('annual-body'), annualRows, period);
  bindAnnualMemories($('annual-body'));
  bindAnnualDayCells($('annual-body'), annualRows, period);
  bindAnnualYoyDetails($('annual-body'), report, period, annualRows, annualPreviousRows);
  for (const button of $('annual-body').querySelectorAll?.('[data-annual-empty-year]') || []) {
   button.onclick = () => {
    const select = $('annual-year-select');
    if (!select) return;
    select.value = button.dataset.annualEmptyYear;
    select.onchange?.({ target: select });
   };
  }
  const selectedMonthValue = setupAnnualMonths(report, selectedMonth, period, annualRows);
  annualView.selectedMonth = selectedMonthValue;
  setupAnnualDetail(report, period, palette, annualRows);
  if (!mapsReady) {
   const layoutLabel = { card: '数据洞察', national: '全国足迹', shanghai: '上海足迹' };
   annualView.renderPreview = () =>
    prepareReportPreview(
     async (current, layout, privacyInput) => {
      const { drawAnnualCard, redactAnnualShareReport, redactShareFilename } =
       await import('../lib/share-card.js');
      if (!current()) return;
      if (layout === 'national' || layout === 'shanghai') {
       throw new Error('地图加载失败，无法生成' + layoutLabel[layout] + '。');
      }
      const stats = report.stats.map(([label, value]) => [label, value]);
      const raw = { ...report, stats };
      const shareOptions = annualShareOptions(report, privacyInput);
      const safeReport = redactAnnualShareReport(raw, shareOptions);
      return {
       canvas: drawAnnualCard(raw, null, null, layout, null, shareOptions),
       filename: redactShareFilename(report.filename + '-' + layoutLabel[layout], raw, shareOptions),
       label: String(safeReport.heading || report.heading || '') + layoutLabel[layout],
      };
     },
     () => '未能生成预览。请关闭预览后重试。',
    );
   $('annual-export').onclick = () =>
    openReportPreview('回顾 PNG 预览', false, () => annualView.renderPreview());
   $('annual-export').disabled = false;
   if (!$('annual-map-retry').hidden)
    setAnnualStatus('地图加载失败，仍可导出数据洞察；全国足迹与上海足迹暂不可用。联网后重试。');
   restoreAnnualScroll(overlay, scrollSnapshot);
   return;
  }
  const { drawNationalFootprintMap, drawOverseasFootprintMap, drawShanghaiMap } = annualRenderer;
  const nationalMap = $('annual-map'),
   globalMap = $('annual-global-map'),
   shanghaiMap = $('annual-shanghai-map'),
   tooltip = $('annual-shanghai-tooltip'),
   nationalTooltip = $('annual-map-tooltip');
  const mapsEl = $('annual-maps');
  const targetPixelRatio = () => Math.max(1, Math.min(3, Number(globalThis.devicePixelRatio) || 1));
  const nationalSize = () => {
   const width = nationalMap?.clientWidth || mapsEl?.clientWidth || $('annual-body')?.clientWidth || 0;
   return Math.max(240, Math.round(width || 320));
  };
  const canvasScale = (canvas) => {
   const logicalWidth = Number(canvas?._logicalWidth) || canvas?.width || 1;
   const logicalHeight = Number(canvas?._logicalHeight) || canvas?.height || 1;
   return {
    x: (canvas?.clientWidth || logicalWidth) / logicalWidth,
    y: (canvas?.clientHeight || logicalHeight) / logicalHeight,
   };
  };
  const pointerPoint = (canvas, event) => {
   const mapBounds = canvas.getBoundingClientRect();
   return {
    x: event.clientX - mapBounds.left - (canvas.clientLeft || 0),
    y: event.clientY - mapBounds.top - (canvas.clientTop || 0),
   };
  };
  let nationalInfo = null;
  let nationalRendered = null;
  const renderGlobal = () => {
   if (!overseasEntries.length || !globalMap) return;
   globalMap._annualInfo = drawOverseasFootprintMap(globalMap, report, runtime.world, nationalPalette);
   globalMap.setAttribute?.('aria-label', overseasAriaLabel);
   globalMap.setAttribute?.('title', overseasAriaLabel);
  };
  if (overseasEntries.length)
   annualMaps.ensureWorld(() => {
    if (overlay.open && annualView?.mapsReady) annualView.refreshMaps?.();
   });
  const renderNational = () => {
   $('annual-include-south-china-sea').disabled = reviewMapOptions.focusVisitedCities;
   const { focusVisitedCities, includeSouthChinaSea } = reviewMapOptions;
   const size = nationalSize();
   const ratio = targetPixelRatio();
   nationalInfo = drawNationalFootprintMap(
    nationalMap,
    runtime.china,
    runtime.cityBoundaries,
    report,
    nationalPalette,
    {
     width: size,
     height: size,
     pixelRatio: ratio,
     includeSouthChinaSea,
     focusVisitedCities,
     interactive: true,
     showOverseas: false,
    },
   );
   nationalRendered = { size, ratio };
   if (nationalTooltip) nationalTooltip.hidden = true;
   nationalMap._annualInfo = nationalInfo;
  };
  let shanghaiView = initialShanghaiView;
  const shanghaiViewButtons = [...($('annual-body')?.querySelectorAll('[data-shanghai-map-view]') || [])];
  let shanghaiRendered = null;
  const shanghaiPixelRatio = (canvas) => {
   const cssWidth = Number(canvas?.clientWidth) || 0;
   return Math.max(1, Math.min(4, ((cssWidth || 552) * targetPixelRatio()) / 552));
  };
  const paintShanghai = (target, colors = palette) => {
   const isCenter = shanghaiView === 'center';
   const ratio = shanghaiPixelRatio(target);
   shanghaiRendered = { ratio };
   return drawShanghaiMap(target, runtime.cityBoundaries, getShanghaiLandmarks(), report.shanghaiPoints, {
    includeChongming: isCenter ? true : reviewMapOptions.includeChongming,
    innerRing: isCenter && reviewMapOptions.innerRing && shanghaiInnerRingAvailable,
    aggregate: reviewMapOptions.aggregateShanghai,
    topPlaces,
    palette: colors,
    view: shanghaiView,
    square: true,
    pixelRatio: ratio,
   });
  };
  const renderShanghai = () => {
   tooltip.hidden = true;
   shanghaiMap.dataset.view = shanghaiView;
   shanghaiMap.setAttribute?.(
    'aria-label',
    '上海足迹（' + (shanghaiView === 'center' ? '核心' : '全市') + '），' + report.shanghaiCoverage,
   );
   const nextMarkers = paintShanghai(shanghaiMap);
   shanghaiMap._annualMarkers = nextMarkers;
   return nextMarkers;
  };
  const bindShanghaiOptions = () => {
   for (const option of shanghaiOptionsFor(shanghaiView)) {
    const control = $(option.id);
    if (!control) continue;
    control.checked = Boolean(reviewMapOptions[option.key]);
    control.onchange = () => {
     if (control.disabled) return;
     reviewMapOptions[option.key] = control.checked;
     try {
      store.set(STORAGE_KEYS.reviewMapOptions, JSON.stringify(reviewMapOptions));
     } catch {}
     if (option.key === 'includeChongming') {
      renderAnnual(year, custom, selectedMonthValue());
      $(option.id)?.focus?.({ preventScroll: true });
     } else if (option.key === 'innerRing' || option.key === 'aggregateShanghai') {
      markers = renderShanghai();
     }
    };
   }
  };
  const renderShanghaiOptions = () => {
   const html = shanghaiOptionHtml(shanghaiView);
   const left = $('annual-shanghai-toggles');
   if (left) left.innerHTML = html.left;
   const right = $('annual-shanghai-east-toggles');
   if (right) right.innerHTML = html.right;
   bindShanghaiOptions();
  };
  renderGlobal();
  renderNational();
  renderShanghaiOptions();
  let markers = renderShanghai();
  const selectShanghaiView = (view) => {
   if (view !== 'city' && view !== 'center') return;
   shanghaiView = view;
   annualView.shanghaiView = view;
   for (const button of shanghaiViewButtons) {
    const active = button.dataset.shanghaiMapView === view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
   }
   renderShanghaiOptions();
   markers = renderShanghai();
  };
  shanghaiViewButtons.forEach((button, index) => {
   button.onclick = () => selectShanghaiView(button.dataset.shanghaiMapView);
   button.onkeydown = (event) => {
    const next = {
     ArrowLeft: index - 1,
     ArrowRight: index + 1,
     Home: 0,
     End: shanghaiViewButtons.length - 1,
    }[event.key];
    if (next == null) return;
    event.preventDefault();
    const target = shanghaiViewButtons[(next + shanghaiViewButtons.length) % shanghaiViewButtons.length];
    target?.focus();
    selectShanghaiView(target?.dataset.shanghaiMapView);
   };
  });
  annualView.refreshMaps = () => {
   palette = colors();
   annualView.paletteKey = JSON.stringify(palette);
   nationalPalette = { ...palette, ...annualPalette(palette) };
   const legend = $('annual-body').querySelectorAll('.annual-map-key i');
   const fills = [nationalPalette.accent, nationalPalette.mid, nationalPalette.history];
   legend.forEach((swatch, i) => {
    swatch.style.background = fills[i];
   });
   renderGlobal();
   renderNational();
   markers = renderShanghai();
  };
  const observeAnnualMaps = () => {
   annualMaps.observe(mapsEl || nationalMap, () => {
    if (!overlay.open) return;
    const nextSize = nationalSize();
    if (
     !nationalRendered ||
     nextSize !== nationalRendered.size ||
     targetPixelRatio() !== nationalRendered.ratio
    ) {
     renderGlobal();
     renderNational();
    }
    const nextRatio = shanghaiPixelRatio(shanghaiMap);
    if (!shanghaiRendered || nextRatio !== shanghaiRendered.ratio) markers = renderShanghai();
   });
  };
  observeAnnualMaps();
  annualView.observeMaps = observeAnnualMaps;
  annualView.stateInputs = annualStateInputs();
  for (const [id, key] of [
   ['annual-focus-visited', 'focusVisitedCities'],
   ['annual-include-south-china-sea', 'includeSouthChinaSea'],
  ]) {
   const control = $(id);
   control.checked = reviewMapOptions[key];
   control.onchange = () => {
    if (control.disabled) return;
    reviewMapOptions[key] = control.checked;
    try {
     store.set(STORAGE_KEYS.reviewMapOptions, JSON.stringify(reviewMapOptions));
    } catch {}
    renderNational();
   };
  }
  const showNationalTooltip = (event) => {
   if (!nationalInfo) {
    nationalTooltip.hidden = true;
    return;
   }
   const local = pointerPoint(nationalMap, event);
   const rect = nationalMap.getBoundingClientRect();
   const scale = {
    x: (rect.width - 2 * nationalMap.clientLeft) / nationalInfo.width,
    y: (rect.height - 2 * nationalMap.clientTop) / nationalInfo.height,
   };
   const lx = local.x / (scale.x || 1),
    ly = local.y / (scale.y || 1);
   const label = (nationalInfo.labels || []).find(
    ({ box }) =>
     box && lx >= box.left - 1 && lx <= box.right + 1 && ly >= box.top - 1 && ly <= box.bottom + 1,
   );
   let hit = label ? { name: label.name, secondLine: label.secondLine } : null;
   if (!hit) {
    let nearest = null;
    for (const marker of nationalInfo.markers || []) {
     const distance = Math.hypot(marker.x * scale.x - local.x, marker.y * scale.y - local.y);
     if (distance <= 14 && (!nearest || distance <= nearest.distance)) nearest = { marker, distance };
    }
    if (nearest) hit = nearest.marker;
   }
   if (!hit) {
    nationalTooltip.hidden = true;
    return;
   }
   showMapHint(
    nationalTooltip,
    nationalMap.parentElement,
    event,
    hit.name + (hit.secondLine ? '\n' + hit.secondLine : ''),
   );
  };
  nationalMap.onpointermove = (event) => {
   if (event.pointerType !== 'touch') showNationalTooltip(event);
  };
  nationalMap.onpointerup = (event) => {
   if (event.pointerType === 'touch') showNationalTooltip(event);
  };
  nationalMap.onpointerleave = (event) => {
   if (event.pointerType !== 'touch' && nationalTooltip) nationalTooltip.hidden = true;
  };
  const showPlaceTooltip = (event) => {
   const local = pointerPoint(shanghaiMap, event);
   const scale = canvasScale(shanghaiMap);
   const hit = markers
    .map((point) => ({
     point,
     distance: Math.hypot(point.x * scale.x - local.x, point.y * scale.y - local.y),
    }))
    .filter((item) => item.distance <= Math.max(10, (item.point.radius || 0) * scale.x + 4))
    .reduce((nearest, item) => (!nearest || item.distance <= nearest.distance ? item : nearest), null)?.point;
   if (!hit) {
    tooltip.hidden = true;
    return;
   }
   const names = hit.names ?? [hit.name];
   showMapHint(tooltip, shanghaiMap.parentElement, event, names.join('\n'));
  };
  shanghaiMap.onpointermove = (event) => {
   if (event.pointerType !== 'touch') showPlaceTooltip(event);
  };
  shanghaiMap.onpointerup = (event) => {
   if (event.pointerType === 'touch') showPlaceTooltip(event);
  };
  shanghaiMap.onpointerleave = (event) => {
   if (event.pointerType !== 'touch') tooltip.hidden = true;
  };
  $('annual-export').disabled = false;
  annualView.renderPreview = () => {
   const layoutLabel = { card: '数据洞察', national: '全国足迹', shanghai: '上海足迹' };
   return prepareReportPreview(
    async (current, layout, privacyInput) => {
     const { drawAnnualCard, redactAnnualShareReport, redactShareFilename } =
      await import('../lib/share-card.js');
     if (!current()) return;
     const stats = report.stats.map(([label, value]) => [label, value]);
     const raw = { ...report, stats };
     const shareOptions = annualShareOptions(report, privacyInput);
     const privacy = {
      hidePartners: Boolean(shareOptions.hidePartners),
      hidePlaces: Boolean(shareOptions.hidePlaces),
     };
     const safeReport = redactAnnualShareReport(raw, shareOptions);
     let national = null;
     let shanghai = null;
     if (layout === 'national') {
      national = document.createElement('canvas');
      const { includeSouthChinaSea } = reviewMapOptions;
      drawNationalFootprintMap(
       national,
       runtime.china,
       runtime.cityBoundaries,
       safeReport,
       annualV3Palette('national'),
       {
        width: 1032,
        height: 957,
        includeSouthChinaSea,
        focusVisitedCities: true,
        fontSize: 18,
        pixelRatio: 2,
        world: runtime.world,
        ...(privacy.hidePlaces ? { showOverseas: false } : {}),
       },
      );
     }
     if (layout === 'shanghai' && report.shanghaiPoints?.length) {
      shanghai = { main: document.createElement('canvas'), locator: document.createElement('canvas') };
      const mapPoints = privacy.hidePlaces ? [] : report.shanghaiPoints;
      const shanghaiOptions = {
       includeChongming: reviewMapOptions.includeChongming,
       innerRing: reviewMapOptions.innerRing,
       aggregate: false,
       palette: annualV3Palette('shanghai'),
       pixelRatio: 2,
       quietBase: false,
       v3: true,
      };
      const mainMarkers = drawShanghaiMap(
       shanghai.main,
       runtime.cityBoundaries,
       getShanghaiLandmarks(),
       mapPoints,
       {
        ...shanghaiOptions,
        view: 'center',
        districtLabels: (shanghai.districtLabels = []),
        detailDotRadius: 5.6,
       },
      );
      drawShanghaiMap(shanghai.locator, runtime.cityBoundaries, getShanghaiLandmarks(), mapPoints, {
       ...shanghaiOptions,
       view: 'city',
       showLabels: false,
       cityDotRadius: 5.0,
      });
      shanghai.markers = mainMarkers;
      shanghai.logicalWidth = shanghai.main.width / shanghaiOptions.pixelRatio;
      shanghai.logicalHeight = 547;
     }
     return {
      canvas: drawAnnualCard(raw, national, null, layout, shanghai, shareOptions),
      filename: redactShareFilename(report.filename + '-' + layoutLabel[layout], raw, shareOptions),
      label: String(safeReport.heading || report.heading || '') + layoutLabel[layout],
     };
    },
    () => '未能生成预览。请关闭预览后重试。',
   );
  };
  $('annual-export').onclick = () =>
   openReportPreview('回顾 PNG 预览', false, () => annualView.renderPreview());
  // The body is replaced when the year changes. Restore the same module/offset
  // after the new content and maps have a size, clamped to the new range.
  restoreAnnualScroll(overlay, scrollSnapshot);
 }
 function refreshAnnualData() {
  if (!$('annual-review').open || !annualView) return;
  const active = document.activeElement;
  const body = $('annual-body');
  const inBody = active && body.contains(active);
  const partnerTrigger =
   partnerDetailUi.trigger && body.contains(partnerDetailUi.trigger) && partnerDetailUi.trigger;
  const placeTrigger =
   placeInsights.trigger && body.contains(placeInsights.trigger) ? placeInsights.trigger : null;
  const eventTrigger = eventDetail.trigger && body.contains(eventDetail.trigger) ? eventDetail.trigger : null;
  const inInlinePanel = Boolean(active?.closest?.('#annual-drilldown'));
  const drilldownState = annualDrilldown.state;
  const inlinePanel = drilldownState ? $('annual-drilldown') : null;
  const inlineTrigger = drilldownState?.trigger || null;
  const { year, custom, selectedMonth } = annualView;
  renderAnnual(year, custom, selectedMonth?.(), true);
  const replacement = (node) => {
   const key = [
    'data-annual-stat',
    'data-annual-category',
    'data-annual-month',
    'data-annual-month-event',
    'data-annual-month-place',
    'data-shanghai-map-view',
    'data-annual-new-place',
    'data-annual-place',
    'data-annual-partner',
    'data-annual-month-partner',
    'data-annual-day',
    'data-annual-overview-month',
    'data-annual-overview-year',
    'data-annual-year',
    'data-annual-year-month',
    'data-annual-empty-year',
    'data-memory-action',
    'data-yoy-detail',
   ].find((name) => node.hasAttribute(name));
   return node.id
    ? $(node.id)
    : key && body.querySelector('[' + key + '="' + CSS.escape(node.getAttribute(key)) + '"]');
  };
  if (partnerTrigger) partnerDetailUi.trigger = replacement(partnerTrigger);
  if (placeTrigger) placeInsights.trigger = replacement(placeTrigger);
  if (eventTrigger) eventDetail.trigger = replacement(eventTrigger);
  if (inlinePanel && drilldownState) {
   const nextTrigger = inlineTrigger ? replacement(inlineTrigger) : null;
   if (nextTrigger) {
    annualDrilldown.setTriggerActive(drilldownState.trigger, false);
    drilldownState.trigger = nextTrigger;
    annualDrilldown.setTriggerActive(nextTrigger, true);
    annualDrilldown.placeInlinePanel(inlinePanel, nextTrigger);
   } else if (body?.append) {
    annualDrilldown.setTriggerActive(drilldownState.trigger, false);
    body.append(inlinePanel);
   }
   inlinePanel.hidden = false;
  }
  if (drilldownState?.trigger && !drilldownState.trigger.isConnected) {
   drilldownState.trigger =
    replacement(drilldownState.trigger) || $('annual-body').querySelector('[data-annual-stat]');
  }
  if (inBody) {
   (
    replacement(active) ||
    $('annual-body').querySelector('[data-annual-stat][aria-pressed="true"]') ||
    $('annual-title-choice')
   )?.focus({ preventScroll: true });
  }
  if (inInlinePanel && drilldownState) active.focus({ preventScroll: true });
  if (annualView.renderPreview) refreshAnnualPreview();
 }
 function annualStateInputs() {
  return getStateInputs();
 }
 function sameAnnualState(a, b) {
  if (!a || !b) return false;
  for (const key of Object.keys(b)) if (a[key] !== b[key]) return false;
  return true;
 }
 function focusAnnualEntry() {
  const target = $('annual-title-choice') || $('annual-review');
  target?.focus?.({ preventScroll: true });
 }
 async function openAnnualReview() {
  const overlay = $('annual-review');
  if (overlay.open) return;
  const request = ++annualOpenRequest;
  const { min, max } = annualYears();
  const previousView = annualView;
  const previousMetric = annualDetailPanel.getReviewMetric();
  const year = new Date().getFullYear();
  if (
   previousView?.mapsReady &&
   previousView.year === year &&
   !previousView.custom &&
   previousMetric == null &&
   !previousView.selectedMonth?.() &&
   !$('annual-yoy')?.open &&
   !annualDrilldown.hasOpen() &&
   sameAnnualState(previousView.stateInputs, annualStateInputs()) &&
   $('annual-body')?.querySelector('.annual-stats') &&
   $('annual-body')?.querySelector('#annual-footprint')
  ) {
   annualDetailPanel.setReviewMetric(null);
   annualView = previousView;
   $('annual-range-controls').hidden = true;
   setAnnualTitle(year + ' 年度回顾');
   renderAnnualYearSelect(year, false);
   $('annual-prev').hidden = $('annual-next').hidden = false;
   $('annual-prev').disabled = annualAvailableYears.indexOf(year) >= annualAvailableYears.length - 1;
   $('annual-next').disabled = annualAvailableYears.indexOf(year) <= 0;
   $('annual-year-select').disabled = false;
   $('annual-export').disabled = false;
   $('annual-body').setAttribute('aria-busy', 'false');
   overlay.showModal();
   tripHost.pushAnnualHistory();
   overlay.scrollTop = 0;
   $('annual').setAttribute('aria-pressed', 'true');
   annualView.observeMaps?.();
   if (annualView.paletteKey !== JSON.stringify(colors())) annualView.refreshMaps?.();
   if (overlay.open && request === annualOpenRequest) focusAnnualEntry();
   return;
  }
  annualDetailPanel.setReviewMetric(null);
  annualView = null;
  annualCollapsedModules.clear();
  annualAvailableYears = [year];
  $('annual-range-controls').hidden = true;
  setAnnualTitle(year + ' 年度回顾');
  renderAnnualYearSelect(year, false);
  const body = $('annual-body');
  body.setAttribute('aria-busy', 'true');
  body.innerHTML =
   '<div class="annual-loading" aria-hidden="true"><div class="loading-placeholder annual-loading-title"></div>' +
   '<div class="loading-placeholder annual-loading-map"></div><div class="loading-placeholder annual-loading-title"></div>' +
   '<div class="loading-placeholder annual-loading-shanghai"></div></div>';
  for (const id of ['annual-prev', 'annual-next', 'annual-export', 'annual-year-select']) {
   $(id).disabled = true;
   $(id).hidden = false;
  }
  setAnnualStatus('正在加载地图边界…', true);
  $('annual-map-retry').hidden = true;
  rememberFootprintPosition();
  overlay.showModal();
  tripHost.pushAnnualHistory();
  overlay.scrollTop = 0;
  $('annual').setAttribute('aria-pressed', 'true');
  const mapLoad = annualMaps.loadMaps(request);
  try {
   if (overlay.open && request === annualOpenRequest) {
    const from = new Date(min, 0, 1),
     to = new Date(max, 11, 31, 23, 59, 59, 999);
    const events = reviewEvents(from, to);
    const years = new Set([year]);
    for (const { day } of occurrenceDays(events, from, to, $('split-trip-days').checked))
     years.add(new Date(day).getUTCFullYear());
    annualAvailableYears = [...years].sort((a, b) => b - a);
    $('annual-year-select').disabled = false;
    renderAnnual(year, false);
    if (!annualView?.mapsReady) setAnnualStatus('正在加载地图边界…', true);
    if (overlay.open && request === annualOpenRequest) focusAnnualEntry();
   }
  } finally {
   if (request === annualOpenRequest) body.setAttribute('aria-busy', 'false');
  }
  await mapLoad;
 }

 function bindAnnualEvents() {
  $('annual').onclick = openAnnualReview;
  for (const type of ['gesturestart', 'gesturechange'])
   $('annual-review').addEventListener(type, (event) => event.preventDefault(), { passive: false });
  $('annual-review').addEventListener('click', (event) => {
   const state = annualDrilldown.state;
   if (!state || state.trigger?.contains(event.target) || event.target.closest('#annual-drilldown')) return;
   annualDrilldown.close({ restoreFocus: false, restoreScroll: false });
  });
  $('annual-review').addEventListener('cancel', (event) => {
   if (!annualDrilldown.hasOpen()) return;
   event.preventDefault();
   annualDrilldown.back();
  });

  $('annual-close').onclick = () => $('annual-review').close();
  $('annual-review').onclose = () => {
   if ($('annual-review').open) return;
   annualDrilldown.close({ restoreFocus: false });
   annualCollapsedModules.clear();
   restoreFootprintPosition();
   $('annual').setAttribute('aria-pressed', 'false');
   annualMaps.disconnect();
   setAnnualMapPending(false);
   tripHost.syncAnnualHistoryOnClose();
  };

  $('annual-year-select').onchange = (event) => {
   const custom = event.target.value === 'range';
   const year = custom ? Number($('annual-review').dataset.year) : Number(event.target.value);
   if (custom && !$('annual-range-from').value) {
    const rawStart = Math.max(annualYears().min, year - 1) + '-01-01';
    const rawEnd = year + '-12-31';
    const [start, end] = normalizeDateRange([rawStart, rawEnd]);
    $('annual-range-from').value = start;
    $('annual-range-to').value = end;
   } else if (custom) {
    const rawFrom = $('annual-range-from').value;
    const rawTo = $('annual-range-to').value;
    const [start, end] = normalizeDateRange([rawFrom, rawTo]);
    $('annual-range-from').value = start;
    $('annual-range-to').value = end;
   }
   renderAnnual(year, custom);
  };
  function syncAnnualRangeMin() {
   const from = $('annual-range-from'),
    to = $('annual-range-to');
   const [start, end] = normalizeDateRange([from.value, to.value]);
   if (from.value === start && to.value === end) return false;
   from.value = start;
   to.value = end;
   return true;
  }
  for (const id of ['annual-range-from', 'annual-range-to']) {
   const field = $(id);
   field.oninput = () => {
    if (syncAnnualRangeMin()) renderAnnual(Number($('annual-review').dataset.year));
   };
   field.onchange = () => {
    syncAnnualRangeMin();
    renderAnnual(Number($('annual-review').dataset.year));
   };
   field.onblur = () => {
    if (syncAnnualRangeMin()) renderAnnual(Number($('annual-review').dataset.year));
   };
  }
  for (const [id, step] of [
   ['annual-prev', 1],
   ['annual-next', -1],
  ]) {
   $(id).onclick = () => {
    const index = annualAvailableYears.indexOf(Number($('annual-review').dataset.year));
    const year = annualAvailableYears[index + step];
    if (year) {
     renderAnnual(year, false);
    }
   };
  }

  annualMaps.bindRetry();
 }
 bindAnnualEvents();
 return {
  getView,
  getOpenRequest,
  getAvailableYears,
  setRenderer,
  setStatus: setAnnualStatus,
  setMapPending: setAnnualMapPending,
  renderAnnual,
  refreshAnnualData,
  openAnnualReview,
  captureScroll: captureAnnualScroll,
  restoreScroll: restoreAnnualScroll,
  enhanceModuleCollapses: enhanceAnnualModuleCollapses,
 };
}
