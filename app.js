import {
 annualPalette,
 annualV3Palette,
 formatMemoryDay,
 formatMemoryDistance,
 formatVisitMonths,
 mapAttribution,
 reportIncludeYear,
 shanghaiViewDistricts,
} from './lib/map-shared.js';
import { basemaps, darkBasemap } from './lib/basemaps.js';
import { barHeights, timelineCountLayout, frequencyBuckets, dateConditionGroups } from './lib/timeline.js';
import { formatUtcFullDate, formatUtcShortStamp } from './lib/date-format.js';
import {
 palettes,
 nightPalettes,
 resolveTheme,
 coordinateLabel,
 highlightLabelColor,
} from './lib/appearance.js';
import {
 criterion,
 toggleCriterion,
 createEventMatcher,
 matchesCriterionText,
 matchesCriterionDate,
 searchableEventNote,
 searchCriterion,
 criterionDisplay,
 criterionGroup,
 eventParts,
 eventCriteria,
 rankSections,
 toggleRankHidden,
 setFuzzyMatcher,
} from './lib/filters.js';
import { placeTypes, placeIndex, regionFromAddress, splitLabels } from './lib/place-categories.js';
import {
 parseCalendarData,
 calendarEventYears,
 calendarCancelled,
 exceptionsByInstant,
 escape as E,
 validCoord,
 setPlaceResolver,
 setPartnerResolver,
} from './lib/core.js';
import { normalizePartnerAliases, normalizePlaceUpdate, partnerResolveMap } from './lib/aliases.js';
import { expandVisible as expand, visibleDayKey } from './lib/visibility.js';
import { applyRules, normalizePlace, isPlaceExcluded } from './lib/organize.js';
import { gcjToWgs, shortRegionName, geometryPolygons, containsPoint } from './lib/geo.js';
import {
 cityProvince,
 createAdminIndex,
 matchesRegion,
 municipality,
 regionKey,
 regionLabel,
 regionPathKey,
} from './lib/admin-regions.js';
import {
 eventListDays,
 isTrip,
 occurrenceCounts,
 occurrenceDays,
 rowPartners,
 tripDetails,
 tripDayPlaces,
 tripItinerary,
} from './lib/travel.js';
import { compact as normalize, search as searchName } from './lib/place-name.js';
import { activityIcon, classifyActivity } from './lib/activity.js';
import { compareCalendars } from './lib/calendar-import.js';
import { calendarImportSummary, showCalendarImportDialog } from './ui/calendar-import.js';
import { createRangePicker } from './ui/range-picker.js';
import { createToast } from './ui/toast.js';
import { emptyState } from './ui/empty.js';
import { countUpAll } from './ui/count-up.js';
import { createReportPreview } from './ui/report-preview.js';
import {
 store,
 STORAGE_KEYS,
 runMigrations,
 reviewMapOptions,
 placeLayerOptions,
 shanghaiLayerOptions,
 collapsedSections,
 rankHidden,
} from './ui/state.js';
import { createCommandPalette } from './ui/command-palette.js';
import { createEventDetail } from './ui/event-detail.js';
import { createThemeOptions } from './ui/theme-options.js';
import { setupShortcuts, shiftRangeMonth } from './ui/shortcuts.js';
import { createSavedViews } from './ui/saved-views.js';
import { createRankDrawer } from './ui/rank.js';
import { feature as topoFeature } from './vendor/topojson-client.mjs';
import { ensureFuzzy, isReady, matchText } from './ui/fuzzy.js';
import { createAnnualData } from './ui/annual-data.js';
import { annualCategoryLabel, annualDayText, annualYearSummaries } from './ui/annual-insights.js';
import { ensureLeaflet } from './ui/leaflet-loader.js';
import { createEventRows, detailEventRow } from './ui/event-rows.js';
import { createEventsView } from './ui/events.js';
import { createFocusChart } from './ui/focus-chart.js';
import { countryNames, countryNamesByEnglish, canonCountry, aliases } from './lib/country-names.js';
import { createOverviewChart } from './ui/overview-chart.js';
import { createDayHeatmap } from './ui/day-heatmap.js';
import { createMapIcons } from './ui/map-icons.js';
import { createLayerMenuFactory } from './ui/map-layer-menu.js';
import { createMapPlace, mapScaleDistance } from './ui/map-place.js';
import { createMapGeometry } from './ui/map-geometry.js';
import { canPlaceMapLabel, createMapLabels, measureMapLabel } from './ui/map-labels.js';
import { createMapShanghai } from './ui/map-shanghai.js';
import { createMapOverview } from './ui/map-overview.js';
import { createSources } from './ui/sources.js';
import { createPlaceEditor } from './ui/place-editor.js';
import { createBlacklist } from './ui/blacklist.js';
import { createTimelineCore } from './ui/timeline-core.js';
import { createPlaceInsights } from './ui/place-insights.js';
import { createRegionLabels } from './ui/map-region-labels.js';
import { createSections } from './ui/sections.js';
import { runtime } from './ui/runtime.js';
import { createDateRange } from './ui/date-range.js';
import { createPartnerDetail } from './ui/partner-detail.js';
import { annualMetricAria, annualMetricMeta, annualMetricTitles } from './ui/annual-heatmap.js';
import { createAnnualCards } from './ui/annual-cards.js';
import { createAnnualDetailPanel } from './ui/annual-detail-panel.js';
const sourceTimeIds = { calendar: 'cal-version', places: 'place-version', blacklist: 'blacklist-version' };
const mobileSource = document.documentElement?.dataset?.mobileSource;
const mobileImport = mobileSource === 'import';
if (/iPhone|iPod/.test(globalThis.navigator?.userAgent || ''))
 document.documentElement?.classList.add('iphone-system-font');
const importTypes = {
 calendar: { accept: '.ics,text/calendar', route: 'calendar' },
 places: { accept: '.csv,text/csv', route: 'places' },
 blacklist: { accept: '.json,application/json', route: 'config' },
};
try {
 const saved = JSON.parse(store.get(STORAGE_KEYS.reviewMapOptions));
 for (const key of Object.keys(reviewMapOptions)) {
  if (typeof saved?.[key] === 'boolean') reviewMapOptions[key] = saved[key];
 }
} catch {}
try {
 placeLayerOptions.aggregate = store.getJSON(STORAGE_KEYS.placeAggregate, true) !== false;
 const saved = JSON.parse(store.get(STORAGE_KEYS.shanghaiLayers));
 for (const key of Object.keys(shanghaiLayerOptions)) {
  if (typeof saved?.[key] === 'boolean') shanghaiLayerOptions[key] = saved[key];
 }
} catch {}
const managementPageSize = 20;
const $ = (id) => document.getElementById(id);
runMigrations();
runtime.currentTheme = resolveTheme(store.get(STORAGE_KEYS.theme));
const nightQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
runtime.nightPref = (() => {
 const saved = store.get(STORAGE_KEYS.nightPref);
 if (saved === 'auto' || saved === 'day' || saved === 'night') return saved;
 const legacy = store.get(STORAGE_KEYS.night);
 return legacy === '1' ? 'night' : legacy === '0' ? 'day' : 'auto';
})();
runtime.nightMode =
 runtime.nightPref === 'auto' ? (nightQuery ? nightQuery.matches : false) : runtime.nightPref === 'night';
const colors = () => (runtime.nightMode ? nightPalettes : palettes)[runtime.currentTheme];
let searchOpen = false;
try {
 const saved = JSON.parse(store.get(STORAGE_KEYS.rankHidden));
 for (const k of Object.keys(rankHidden))
  if (Array.isArray(saved?.[k])) rankHidden[k] = saved[k].filter((n) => typeof n === 'string');
} catch {}
let source = [],
 filtered = [],
 tab = 'activities',
 limit = 50;
const toast = createToast({ $ });
const countOptionIds = ['merge-same-day', 'split-trip-days', 'recurring'];
try {
 const saved = JSON.parse(store.get(STORAGE_KEYS.countOptions));
 for (const id of countOptionIds) if (typeof saved?.[id] === 'boolean') $(id).checked = saved[id];
} catch {}
let panelRefreshTimer;
let cityBoundaryRequest,
 boundaryLayer = null,
 overviewLayers = [],
 regionLabels = [],
 timelineEvents = [];
let map, mapPlace, regionLabelsUi, mapOverview, mapShanghai;
let tiles = null;
let csvVersion = '',
 editingVersion = '',
 calendarSourceText = '',
 calendarSourceVersion = '',
 activePanel = 'data',
 settingsOpen = false;
let placeToggles = null,
 reference = { places: [] },
 rules = {},
 configVersion = '',
 baseCoords = new Map(),
 yearMin = 2000,
 yearMax = 2026,
 pickMode = false;
const observesMapSize = typeof ResizeObserver === 'function';
const regionLabelPane = 'atlas-labels';
const shanghaiClusterPane = 'atlas-shanghai-clusters';
const basemapOptions = Object.entries(basemaps)
 .map(([key, { label }]) => '<option value="' + key + '">' + E(label) + '</option>')
 .join('');
const placeBasemaps = { ...basemaps, mella: darkBasemap };
$('provider').innerHTML = basemapOptions + '<option value="mella">' + E(darkBasemap.label) + '</option>';
const savedProvider = store.get(STORAGE_KEYS.provider);
let dayPlaceProvider = Object.hasOwn(placeBasemaps, savedProvider) ? savedProvider : 'qh360';
let nightPlaceProvider = 'mella';
$('provider').value = runtime.nightMode ? nightPlaceProvider : dayPlaceProvider;
// Deterministic country canonicalisation. Intl.DisplayNames differs by browser/OS
// (e.g. CN => "中国" on Chrome but "中国大陆" on iOS), which broke country polygon
// matching between desktop and mobile. Keep a stable mapping instead.
let gaz = [];
let adminIndex = createAdminIndex([], []);
let regionCenters = new Map();
let cityIndex = [];
function setupDomesticGaz() {
 adminIndex = createAdminIndex(runtime.china?.features.map((f) => f.properties) || [], cityIndex);
 runtime.cities = cityIndex.filter((p) => p.center);
 setupGaz();
 cache.clear();
}
function setupGaz() {
 gaz = [];
 for (const f of runtime.world?.features || []) {
  const p = f.properties;
  const name = p.name || p.ADMIN || p.NAME;
  const coords = geometryPolygons(f.geometry).flat(2);
  let xs = coords.map((p) => p[0]),
   ys = coords.map((p) => p[1]);
  gaz.push({
   terms: [name, aliases[name]].filter(Boolean),
   country: zhCountry(p),
   lat: (Math.min(...ys) + Math.max(...ys)) / 2,
   lon: (Math.min(...xs) + Math.max(...xs)) / 2,
   precision: 'country',
  });
 }
 for (const f of runtime.china?.features || []) {
  const p = f.properties;
  const region = adminIndex.fromCode(p.adcode);
  if (!region) continue;
  gaz.push({
   terms: [p.name, p.name.replace(/省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区/g, '')],
   ...region,
  });
 }
 for (const p of runtime.cities) {
  const region = adminIndex.fromCode(p.adcode);
  if (!region) continue;
  gaz.push({
   terms: [p.name, p.name.replace(/市$/, '')],
   ...region,
   lat: p.center[1],
   lon: p.center[0],
  });
 }
 gaz = gaz.filter((p) => validCoord(p));
 regionCenters = new Map();
 for (const p of gaz) {
  const key = p.precision + ':' + regionKey(p.precision, p);
  if (!regionCenters.has(key)) regionCenters.set(key, p);
  if (p.precision === 'province' && p.cityCode) regionCenters.set('city:' + regionKey('city', p), p);
 }
}
const savedDatum = store.get(STORAGE_KEYS.datum);
const defaultPlaceDatum = ['wgs84', 'gcj02', 'bd09'].includes(savedDatum) ? savedDatum : 'gcj02';
function locate(name) {
 const m = name.match(/(?:geo:)?(-?\d{1,2}\.\d{3,})\s*[,，;]\s*(-?\d{1,3}\.\d{3,})/i);
 if (m && validCoord({ lat: m[1], lon: m[2] }))
  return { ...inferRegion(+m[1], +m[2]), lat: +m[1], lon: +m[2], precision: 'exact' };
 const key = normalizePlace(name);
 const base = baseCoords.get(key);
 if (base) {
  const manual = Object.fromEntries(
   ['country', 'province', 'city'].filter((k) => base[k]).map((k) => [k, base[k]]),
  );
  const admin = adminIndex.resolve(base);
  if (!validCoord(base)) {
   const approx =
    admin || lookup([base.city, base.province, base.country].filter(Boolean).join(' ')) || lookup(name);
   return mergePlaceRegion(manual, approx, admin);
  }
  const p = { lat: Number(base.lat), lon: Number(base.lon), precision: 'exact' };
  [p.lat, p.lon] = toWgs(p.lat, p.lon, base.datum || defaultPlaceDatum);
  const inferred =
   (admin?.city && (!municipality(admin.province) || admin.district)) ||
   (!admin && base.country && base.province && base.city)
    ? {}
    : inferRegion(p.lat, p.lon, admin?.provinceCode);
  return { ...mergePlaceRegion(manual, inferred, admin), ...p };
 }
 return lookup(name);
}
function mergePlaceRegion(manual, inferred, admin) {
 if (!admin && !inferred && !Object.keys(manual).length) return null;
 const sameRegion =
  inferred &&
  Object.keys(manual).every(
   (key) =>
    !inferred[key] ||
    (key === 'country'
     ? canonCountry(manual[key]) === canonCountry(inferred[key])
     : shortRegionName(manual[key]) === shortRegionName(inferred[key])),
  );
 if (admin || sameRegion) return { ...manual, ...inferred, ...admin };
 return manual;
}
function lookup(name) {
 const s = normalize(name);
 let hits = gaz.filter((p) =>
  p.terms.some((t) => {
   if (!t || t.length < 2) return false;
   const term = normalize(t);
   if (s === term) return true;
   const official = /省$|市$|区$|县$|自治区$|特别行政区$/.test(t);
   return official && s.startsWith(term);
  }),
 );
 hits.sort(
  (a, b) =>
   ({ city: 3, province: 2, country: 1 })[b.precision] - { city: 3, province: 2, country: 1 }[a.precision],
 );
 if (!hits.length) return null;
 const best = hits[0],
  peers = hits.filter((x) => x.precision === best.precision);
 if (peers.length > 1) {
  const qualified = peers.filter(
   (x) => x.province && s.includes(normalize(x.province.replace(/省|市/g, ''))),
  );
  if (qualified.length !== 1) return null;
  return qualified[0];
 }
 return best;
}
let cache = new Map();
function pos(name) {
 if (!cache.has(name)) cache.set(name, locate(name));
 return cache.get(name);
}

const {
 isFocusView,
 dateInputValue,
 calendarDateBounds,
 calendarMinDate,
 normalizeDateRange,
 syncCalendarMinDate,
 recentTimeRange,
 formatRangeLabel,
} = createDateRange({
 $,
 calendarCancelled,
 exceptionsByInstant,
 getSource: () => source,
});
function load(text, keepRange = false, startup = false) {
 let parsed;
 try {
  parsed = parseCalendarData(text);
 } catch (error) {
  if (!source.length) syncCalendarMinDate();
  throw error;
 }
 const { events: next, recordCount } = parsed;
 if (!next.length) {
  if (!source.length) syncCalendarMinDate();
  throw Error('没有有效事件');
 }
 // parseCalendarData validates every VEVENT before publishing the candidate.
 calendarDateBounds(next);
 source = next;
 syncCalendarMinDate();
 $('calendar-source-count').textContent = recordCount + '条原始日历记录';
 $('timeline-range').disabled = false;
 if (!keepRange || !runtime.selectedRange.length) {
  runtime.selectedRange = normalizeDateRange(recentTimeRange());
  runtime.activeCriteria = [];
 } else {
  runtime.selectedRange = normalizeDateRange(runtime.selectedRange);
 }
 runtime.timelineKey = '';
 runtime.timelineYearsDirty = true;
 refresh({ deferPanels: startup });
 if (!keepRange && !startup) fitPoints();
}
let rangeCache;
function rangeEvents(from, to) {
 const recurring = $('recurring').checked,
  exclude = $('exclude').checked;
 const key = [+from, +to, recurring, exclude, visibleDayKey()].join('|');
 if (rangeCache?.key !== key || rangeCache.source !== source || rangeCache.rules !== rules) {
  const result = expand(source, from, to, recurring);
  rangeCache = {
   key,
   source,
   rules,
   errors: result.errors,
   capped: result.capped,
   unfilteredEvents: result.events,
   events: applyRules(result.events, rules, exclude).events,
  };
 }
 return rangeCache;
}
function searchEventCriterion(value, events) {
 const scope = $('searchscope').value || 'all';
 const canonical =
  scope === 'all' || scope === 'place' ? baseCoords.get(normalizePlace(value))?.location || value : value;
 return searchCriterion(scope, canonical, events);
}
const eventListDaysCache = new WeakMap();
function cachedEventListDays(event, from, to) {
 const fromTime = +from,
  toTime = +to;
 const hit = eventListDaysCache.get(event);
 if (hit && hit.from === fromTime && hit.to === toTime) return hit.rows;
 const baseRows = eventListDays(event, from, to);
 const rows = isTrip(event) ? baseRows : baseRows.map((row) => ({ ...row, places: event.places }));
 eventListDaysCache.set(event, { from: fromTime, to: toTime, rows });
 return rows;
}
function occurrenceCacheFor(result, split) {
 if (!result) return null;
 const key = split ? 'split' : 'unsplit';
 result.occurrenceCache ??= {};
 return (result.occurrenceCache[key] ??= { events: new Map(), totals: null });
}
function cachedOccurrenceRows(result, records, from, to, split, matchedDays) {
 if (matchedDays && matchedDays.size) {
  return [...occurrenceDays(records, from, to, split, true, matchedDays)];
 }
 const cache = occurrenceCacheFor(result, split);
 if (!cache) return [...occurrenceDays(records, from, to, split, true)];
 const rows = [];
 for (const event of records) {
  let eventRows = cache.events.get(event);
  if (!eventRows) {
   eventRows = [...occurrenceDays([event], from, to, split, true)];
   cache.events.set(event, eventRows);
  }
  for (const row of eventRows) rows.push(row);
 }
 return rows;
}
let previousFilterIds = new Set();
function refresh({ timeline = true, deferPanels = false } = {}) {
 if (!runtime.selectedRange.length) return;
 applySearchVisibility();
 clearTimeout(panelRefreshTimer);
 // Overview spans the full calendar. Use its month only while both date chips
 // remain intact, so editing either chip restores normal range filtering.
 const periodDates = runtime.activeCriteria.filter(
  (c) => c.kind === 'time' && (c.scope === 'year' || c.scope === 'month'),
 );
 const monthPreview =
  periodDates.length === 2 && periodDates.every((c) => c.overviewMonth) ? periodDates[0].overviewMonth : null;
 const [start, end] = monthPreview ? overviewPeriodRange('month', monthPreview) : runtime.selectedRange;
 const from = new Date(start + 'T00:00:00'),
  to = new Date(end + 'T23:59:59.999');
 const rangeLabel = formatRangeLabel(...runtime.selectedRange);
 setSectionTitle('timeline-range-label', rangeLabel);
 const result = rangeEvents(from, to);
 const chosenDates = runtime.activeCriteria.filter((c) => c.kind === 'time');
 for (const unit of new Set(chosenDates.map((c) => c.scope))) {
  if (monthPreview && (unit === 'year' || unit === 'month')) continue;
  const values = new Set(chosenDates.filter((c) => c.scope === unit).map((c) => Number(c.value)));
  const available = frequencyBuckets(result.events, null, null, unit, from, to);
  if (available.length && available.every(({ value }) => values.has(value))) {
   runtime.activeCriteria = runtime.activeCriteria.filter((c) => c.kind !== 'time' || c.scope !== unit);
  }
 }
 const draftRaw = $('search').value.trim();
 runtime.draftCriterion = draftRaw ? searchEventCriterion(draftRaw, result.events) : null;
 runtime.appliedCriteria =
  runtime.draftCriterion && !runtime.activeCriteria.some((c) => c.id === runtime.draftCriterion.id)
   ? [...runtime.activeCriteria, runtime.draftCriterion]
   : runtime.activeCriteria;
 const dates = runtime.appliedCriteria.filter((c) => c.kind === 'time');
 const others = runtime.appliedCriteria.filter((c) => c.kind !== 'time' && c.kind !== 'eventDay');
 const selectedDays = new Set(
  runtime.appliedCriteria.filter((c) => c.kind === 'eventDay').map((c) => c.value),
 );
 const dayFilter = selectedDays.size > 0;
 $('timeline-range').setAttribute('aria-label', '修改时间范围 ' + rangeLabel);
 const matchesDate = dates.length ? createEventMatcher(dates, placeType) : null;
 const scoped = matchesDate ? result.events.filter((event) => matchesDate(event)) : result.events;
 const matches = others.length ? createEventMatcher(others, placeType, rankValues) : null;
 const matchedDays = new Map();
 const matchesDay = (row) => !dayFilter || selectedDays.has(dateInputValue(row.day));
 runtime.eventRows = scoped.flatMap((event) => {
  if (!isTrip(event)) {
   if (matches && !matches(event)) return [];
   const baseRows = cachedEventListDays(event, from, to);
   const rows = dayFilter ? baseRows.filter(matchesDay) : baseRows;
   if (dayFilter && rows.length) matchedDays.set(event, rows);
   return rows;
  }
  const itinerary = tripItinerary(event);
  const rows = cachedEventListDays(event, from, to).map((row) => ({
   ...row,
   places: tripDayPlaces(itinerary, dateInputValue(row.day)),
  }));
  if (!matches && !dayFilter) return rows;
  const matching = rows.filter((row) => matchesDay(row) && (!matches || matches(event, row.places)));
  if (matching.length && (dayFilter || matching.length < rows.length || (matches && !matches(event, []))))
   matchedDays.set(event, matching);
  return matching;
 });
 filtered = matches || dayFilter ? [...new Set(runtime.eventRows.map((row) => row.event))] : scoped;
 runtime.countedRows = null;
 runtime.filteredView = {
  events: result.events,
  scoped: dates.length ? scoped : null,
  matched: others.length || dates.length || dayFilter ? filtered : null,
  from,
  to,
  matchedDays,
  rangeResult: result,
 };
 runtime.eventRows.sort((a, b) => b.day - a.day || Number(b.allDay) - Number(a.allDay) || b.start - a.start);
 limit = 50;
 const statusMessage = result.errors || result.capped ? '部分重复事件无法完整展开，请缩小时间范围。' : '';
 if (statusMessage) toast.show(statusMessage, { tone: 'error' });
 const currentIds = new Set(runtime.activeCriteria.map((c) => c.id));
 const addedIds = new Set([...currentIds].filter((id) => !previousFilterIds.has(id)));
 previousFilterIds = currentIds;
 const newDateChips = renderDateConditions(dates, addedIds);
 renderEvents(selectedDays);
 const newEventChips = renderFilterChips(addedIds);
 revealFilterChips([...newDateChips, ...newEventChips]);
 const { totals, matches: hitStats } = rangeStatSummaries();
 setTitleCount('event-count', '', hitStats?.[0][1], totals[0][1], '件');
 setTitleCount('timeline-day-count', '', hitStats?.[1][1], totals[1][1], '天');
 scheduleSectionTools();
 if ($('places')) {
  placeInsights.invalidate();
  const pane = $('places').closest?.('.places-pane');
  const visible = !pane || getComputedStyle(pane).display !== 'none';
  if (placesInsightsOpened && visible && !$('places').classList.contains('is-collapsed')) {
   placeInsights.render({ preserveScroll: true });
  }
 }
 updatePlaceFilterDock();
 if (deferPanels) panelRefreshTimer = setTimeout(() => refreshVisiblePanels(timeline), 110);
 else refreshVisiblePanels(timeline);
}
function renderTimePanel(timeline = true) {
 if (collapsedSections.timeline || !runtime.filteredView) return;
 if (isFocusView()) renderFocusChart();
 else if (timeline) renderOverviewChart();
}
function refreshVisiblePanels(timeline) {
 renderTimePanel(timeline);
 if (rankDrawerOpen) renderRank();
 renderMapResults();
}
function currentCountedRows() {
 if (!runtime.countedRows)
  runtime.countedRows = runtime.filteredView
   ? cachedOccurrenceRows(
      runtime.filteredView.rangeResult,
      filtered,
      runtime.filteredView.from,
      runtime.filteredView.to,
      $('split-trip-days').checked,
      runtime.filteredView.matchedDays,
     )
   : [];
 return runtime.countedRows;
}
let allCountedRowsCache;
function allCountedRows() {
 ensureTimeline();
 const split = $('split-trip-days').checked;
 if (allCountedRowsCache?.events !== timelineEvents || allCountedRowsCache.split !== split) {
  allCountedRowsCache = {
   events: timelineEvents,
   split,
   rows: [
    ...occurrenceDays(
     timelineEvents,
     new Date(yearMin, 0, 1),
     new Date(yearMax, 11, 31, 23, 59, 59, 999),
     split,
     true,
    ),
   ],
  };
 }
 return allCountedRowsCache.rows;
}
function setTitleCount(id, prefix, hit, total, suffix = '') {
 const el = $(id);
 if (hit === undefined) {
  el.textContent = prefix + total + suffix;
  return;
 }
 el.innerHTML =
  prefix +
  '<span class="count-hit">' +
  hit +
  '</span> / <span class="count-total">' +
  total +
  '</span>' +
  suffix;
}
function totalRangePlaceCount() {
 return runtime.filteredView ? rangeStatSummaries().totals[2][1] : 0;
}
function rangeStatSummaries() {
 const view = runtime.filteredView;
 if (!view.stats) {
  const { events, matched, from, to, matchedDays, rangeResult } = view;
  const split = $('split-trip-days').checked;
  const summarize = (records, days) =>
   activityStats(records, cachedOccurrenceRows(rangeResult, records, from, to, split, days));
  const cache = occurrenceCacheFor(rangeResult, split);
  let totals = cache?.totals;
  if (!totals) {
   totals = summarize(events);
   if (cache) cache.totals = totals;
  }
  view.stats = { totals, matches: matched ? summarize(matched, matchedDays) : null };
 }
 return view.stats;
}
const rangePicker = createRangePicker({
 $,
 getSource: () => source,
 getSelectedRange: () => runtime.selectedRange,
 getDateBounds: calendarDateBounds,
 getMinDate: calendarMinDate,
 normalizeRange: normalizeDateRange,
 calendarEventYears,
 applyRange: setTimeRange,
 slideView,
});
const { fillRangeFields } = rangePicker;

function activityStats(events, rows, places = new Set(rows.flatMap((row) => row.places))) {
 return [
  ['事件', new Set(rows.map((row) => row.event)).size],
  ['天数', new Set(rows.map((row) => row.day)).size],
  ['地点', places.size],
  ['同伴', new Set(rows.flatMap((row) => rowPartners(row))).size],
 ];
}
let renderedDateCriteria;
function renderDateConditions(criteria, addedIds) {
 const signature = JSON.stringify(criteria.map((c) => c.id));
 if (signature === renderedDateCriteria) return [];
 renderedDateCriteria = signature;
 const chips = $('timeline-date-conditions');
 const groups = dateConditionGroups(criteria);
 chips.hidden = !groups.length;
 const indicator = $('timeline-range-indicator'),
  wasHidden = indicator.hidden;
 updateFilterHint(
  'timeline-range-indicator',
  groups.map((group) => group.label),
 );
 if (indicator.hidden !== wasHidden) scheduleSectionTools();
 chips.innerHTML = groups
  .map(({ label }, index) =>
   filterChip('data-remove-date="' + index + '"', '移除日期筛选：' + label, label, 'calendar-day'),
  )
  .join('');
 const added = [];
 for (const button of chips.querySelectorAll('[data-remove-date]')) {
  const index = Number(button.dataset.removeDate),
   { scope, values } = groups[index];
  if (values.some((value) => addedIds.has(dateCriterion(scope, value).id))) added.push(button);
  button.onclick = () => {
   runtime.activeCriteria = runtime.activeCriteria.filter(
    (c) => c.kind !== 'time' || c.scope !== scope || !values.includes(Number(c.value)),
   );
   refresh();
   fitPoints();
   (
    chips.querySelector('[data-remove-date="' + index + '"]') ||
    chips.querySelector('[data-remove-date="' + (index - 1) + '"]') ||
    (!$('timeline-range-indicator').hidden ? $('timeline-range-indicator') : $('timeline-range'))
   ).focus?.({ preventScroll: true });
  };
 }
 return added;
}
const frequencyBars = $('day-frequency-bars');
const focusChart = createFocusChart({
 $,
 getFilteredView: () => runtime.filteredView,
 getActiveCriteria: () => runtime.activeCriteria,
 setActiveCriteria: (value) => {
  runtime.activeCriteria = value;
 },
 applyCriterion,
 refresh,
 timelineBar,
 timelineHintAttributes,
 hideFloatingHint,
 getHintOwner: () => hintOwner,
 setupSlidingTabs,
 getSelectedRange: () => runtime.selectedRange,
});
const renderFocusChart = () => focusChart.renderFocusChart();
const fitFrequencyChart = () => focusChart.fitFrequencyChart();
const dateCriterion = focusChart.dateCriterion;
const getFocusUnit = () => focusChart.getFocusUnit();
function toggleTimelineButton(button, active) {
 button.classList.toggle('active', active);
 button.setAttribute('aria-pressed', String(active));
}
if (typeof ResizeObserver === 'function') {
 let previousHeight;
 new ResizeObserver(([entry]) => {
  const height = entry.contentRect.height;
  if (height && height !== previousHeight && isFocusView()) renderFocusChart();
  else fitFrequencyChart();
  previousHeight = height;
 }).observe(frequencyBars);
}
function placeType(name) {
 return baseCoords.get(normalizePlace(name))?.type?.trim() || 'other';
}
const rankKinds = {
 places: 'place',
 partners: 'person',
 groups: 'group',
 activities: 'activity',
 areas: 'businessArea',
};
let activityCache = new WeakMap();
function eventActivity(event) {
 if (!activityCache.has(event))
  activityCache.set(
   event,
   classifyActivity(event, (name) => baseCoords.get(normalizePlace(name))),
  );
 return activityCache.get(event);
}
function businessArea(name) {
 return (baseCoords.get(normalizePlace(name))?.business_area ?? '').normalize('NFKC').trim();
}
function rankValues(event, kind, places = event.places) {
 if (kind === 'businessArea') return places.map(businessArea).filter(Boolean);
 const activity = eventActivity(event);
 return activity ? [activity.label] : [];
}
function counts(field) {
 const countsByName =
  field === 'activities'
   ? occurrenceCounts(filtered, (event) => rankValues(event, 'activity'), false)
   : field === 'areas'
     ? occurrenceCounts(
        runtime.filteredView
         ? occurrenceDays(
            filtered,
            runtime.filteredView.from,
            runtime.filteredView.to,
            true,
            false,
            runtime.filteredView.matchedDays,
           )
         : [],
        ({ places }) => places.map(businessArea).filter(Boolean),
        true,
       )
     : field === 'groups'
       ? occurrenceCounts(filtered, (event) => [eventParts(event.title).group].filter(Boolean), false)
       : occurrenceCounts(
          currentCountedRows(),
          (row) => (field === 'places' ? row.places : rowPartners(row)),
          $('merge-same-day').checked,
         );
 return [...countsByName].sort((a, b) => b[1] - a[1]);
}
function changeFilters(message, apply) {
 const prev = {
  range: runtime.selectedRange.slice(),
  criteria: runtime.activeCriteria.slice(),
  query: $('search').value,
  scope: $('searchscope').value,
  top: $('eventlist-body').scrollTop,
  y: window.scrollY,
 };
 apply();
 refresh();
 fitPoints();
 const signature = () =>
  JSON.stringify([
   runtime.selectedRange,
   runtime.activeCriteria.map((c) => c.id),
   $('search').value,
   $('searchscope').value,
  ]);
 const view = signature();
 toast.show(message, {
  undo: () => {
   if (view !== signature()) {
    toast.show('筛选已更改');
    return;
   }
   runtime.activeCriteria = prev.criteria;
   runtime.selectedRange = prev.range;
   $('search').value = prev.query;
   $('searchscope').value = prev.scope;
   refresh();
   fitPoints();
   $('eventlist-body').scrollTop = prev.top;
   window.scrollTo?.({ top: prev.y, behavior: 'instant' });
  },
 });
}
function resetFilters() {
 changeFilters('已清除全部筛选', () => {
  runtime.activeCriteria = [];
  $('search').value = '';
 });
}
function suggestFilters() {
 const list = runtime.appliedCriteria;
 const place = list.find((c) => c.kind === 'place' && !c.partial);
 const rawPlace = place ? baseCoords.get(normalizePlace(place.value)) || {} : null;
 const placeExcluded = Boolean(
  place && $('exclude').checked && isPlaceExcluded({ ...rawPlace, location: place.value }, rules),
 );
 const rangeFrom = runtime.filteredView?.from || new Date(runtime.selectedRange[0] + 'T00:00:00');
 const rangeTo = runtime.filteredView?.to || new Date(runtime.selectedRange[1] + 'T23:59:59.999');
 const matchesDayAware = (event, matcher, from = rangeFrom, to = rangeTo) => {
  if (!isTrip(event)) return matcher(event);
  const itinerary = tripItinerary(event);
  return eventListDays(event, from, to).some((row) =>
   matcher(event, tripDayPlaces(itinerary, dateInputValue(row.day))),
  );
 };
 if (place && !placeExcluded) {
  const dateCriteria = list.filter((c) => c.kind === 'time' || c.kind === 'eventDay');
  const others = list.filter((c) => c.kind !== 'time' && c.kind !== 'eventDay');
  if (dateCriteria.length && others.length) {
   const trialMatcher = createEventMatcher(others, placeType, rankValues);
   const trialEvents = (runtime.filteredView?.events || rangeEvents(rangeFrom, rangeTo).events).filter(
    (event) => matchesDayAware(event, trialMatcher),
   );
   if (trialEvents.length)
    return {
     message: '当前日期无匹配；保留 ' + place.value + ' 可命中 ' + trialEvents.length + '件',
     label: '保留 ' + place.value + '，移除日期',
     apply: () =>
      changeFilters('已保留 ' + place.value + '，移除日期', () => {
       runtime.activeCriteria = runtime.activeCriteria.filter(
        (c) => c.kind !== 'time' && c.kind !== 'eventDay',
       );
      }),
    };
  }
  const historyMatcher = createEventMatcher(others, placeType, rankValues);
  const records = allPlaceHistory().get(place.value)?.records || [];
  const matchedRecords = records.filter(({ event, day }) => {
   const date = new Date(day).toISOString().slice(0, 10);
   const places = isTrip(event)
    ? tripDetails(event).days.find((d) => d.label === date)?.places || []
    : event.places;
   return historyMatcher(event, places);
  });
  const latest = matchedRecords.reduce((last, record) => Math.max(last, record.day), -Infinity);
  if (Number.isFinite(latest)) {
   const date = new Date(latest).toISOString().slice(0, 10);
   if (date < runtime.selectedRange[0] || date > runtime.selectedRange[1]) {
    const dayFrom = new Date(date + 'T00:00:00');
    const dayTo = new Date(date + 'T23:59:59.999');
    const dayEvents = rangeEvents(dayFrom, dayTo).events;
    const hit = new Set(
     dayEvents
      .filter((event) => matchesDayAware(event, historyMatcher, dayFrom, dayTo))
      .map((event) => event),
    ).size;
    const total = Math.max(dayEvents.length, hit);
    return {
     message: '当前范围无记录，最近一次匹配在 ' + date + ' · 命中 ' + hit + '件',
     label: '查看 ' + hit + '/' + total,
     apply: () =>
      changeFilters('已切换至 ' + date, () => {
       runtime.selectedRange = [date, date];
       runtime.activeCriteria = runtime.activeCriteria.filter(
        (c) => c.kind !== 'time' && c.kind !== 'eventDay',
       );
      }),
    };
   }
  }
 }
 if (list.length < 2) return null;
 const last = runtime.draftCriterion || list.at(-1);
 return {
  label: '移除' + criterionDisplay(last).value,
  apply: () =>
   changeFilters('已移除一项条件', () => {
    if (last === runtime.draftCriterion) $('search').value = '';
    runtime.activeCriteria = runtime.activeCriteria.filter((c) => c.id !== last.id);
   }),
 };
}
function applyCriterion(c) {
 runtime.activeCriteria = toggleCriterion(runtime.activeCriteria, c);
 refresh();
 fitPoints();
}
function setEntityFilter(field, name) {
 applyCriterion(criterion(rankKinds[field], name));
}
function setEntityFilters(filters) {
 const next = filters.map(([kind, name]) => criterion(kind, name));
 const ids = new Set(next.map((item) => item.id));
 const allActive = next.every((item) => runtime.activeCriteria.some((active) => active.id === item.id));
 runtime.activeCriteria = allActive
  ? runtime.activeCriteria.filter((item) => !ids.has(item.id))
  : [...runtime.activeCriteria.filter((item) => !ids.has(item.id)), ...next];
 refresh();
 fitPoints();
}
function setMapFilter(p) {
 const level = mapLevel();
 if (['country', 'province', 'city'].includes(level)) {
  filterPlaceRegion(level, p.regionKey, regionLabel(level, p));
  return;
 }
 const names = [...p.names];
 applyCriterion(
  names.length === 1 ? criterion('place', names[0]) : criterion('placeGroup', p.name, { values: names }),
 );
}
const rankDrawer = createRankDrawer({
 toast,
 $,
 E,
 entityIcon: (...args) => entityIcon(...args),
 activityIcon,
 emptyState,
 countUpAll,
 store,
 criterion,
 counts,
 rankKinds,
 rankSections,
 toggleRankHidden,
 getTab: () => tab,
 getRankHidden: () => rankHidden,
 getActiveCriteria: () => runtime.activeCriteria,
 isNarrow: () => Boolean(narrowDrawers?.matches),
 setEntityFilter: (field, name) => setEntityFilter(field, name),
 closeDrawer: () => drawer(false),
});
const renderRank = () => rankDrawer.render();
$('rank-by-area').onchange = $('rank-by-group').onchange = renderRank;
const expandedEventPlaces = new Set();
const eventKey = (event) => (event.uid || event.title) + '|' + event.start.toISOString();
const eventColumns = { places: true, people: true };
const filterHighlights = (kind, value) =>
 runtime.appliedCriteria.some((c) => matchesCriterionText(c, kind, value));
const entityIcon = (kind, extraClass = '') =>
 '<svg class="entity-icon ' +
 extraClass +
 '" width="16" height="16" aria-hidden="true"><use href="#icon-' +
 kind +
 '"/></svg>';
const eventRowsUi = createEventRows({
 E,
 entityIcon,
 eventParts,
 criterion,
 matchesCriterionDate,
 filterHighlights,
 getAppliedCriteria: () => runtime.appliedCriteria,
});
const eventTitleText = eventRowsUi.eventTitleText;
const filterChip = eventRowsUi.filterChip;
const highlightNote = eventRowsUi.highlightNote;
const eventEntities = eventRowsUi.eventEntities;
let eventLayoutFrame = 0;
function scheduleEventLayout() {
 if (eventLayoutFrame || typeof requestAnimationFrame !== 'function') return;
 eventLayoutFrame = requestAnimationFrame(() => {
  eventLayoutFrame = 0;
  for (const group of $('events').querySelectorAll('.event-places:not([hidden])')) {
   const list = group.querySelector('.event-entity-list'),
    button = group.querySelector('.event-places-more');
   if (!list || !button) continue;
   let expanded = group.classList.contains('is-expanded');
   const links = [...list.querySelectorAll('[data-filter-place]')];
   const lineHeight = parseFloat(getComputedStyle(list).lineHeight);
   const twoLines = (Number.isFinite(lineHeight) ? lineHeight : 24) * 2;
   const bottom = list.getBoundingClientRect().top + twoLines;
   let hiddenCount = expanded
    ? Number(button.dataset.placeExtra || 0)
    : links.filter((link) => link.getBoundingClientRect().bottom > bottom + 1).length;
   if (!expanded) {
    button.dataset.placeExtra = String(hiddenCount);
    // 命中的地点若被两行折叠遮住，自动展开
    if (
     hiddenCount &&
     links.some(
      (link) => link.hasAttribute('data-place-match') && link.getBoundingClientRect().bottom > bottom + 1,
     )
    ) {
     group.classList.add('is-expanded');
     expanded = true;
    }
   }
   for (const link of links) link.inert = !expanded && link.getBoundingClientRect().bottom > bottom + 1;
   if (expanded) {
    button.hidden = false;
    button.innerHTML = entityIcon('chevron');
   } else if (hiddenCount === 0) {
    button.hidden = true;
   } else {
    button.hidden = false;
    button.textContent = '+' + hiddenCount;
   }
   button.setAttribute('aria-expanded', String(expanded));
   button.setAttribute('aria-label', expanded ? '收起地点' : '展开其余 ' + hiddenCount + '个地点');
   button.title = expanded ? '收起地点' : '展开其余 ' + hiddenCount + '个地点';
  }
 });
}
if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleEventLayout).observe($('events'));
function updateToolbarHeight() {
 const toolbar = document.querySelector('.app-toolbar');
 if (!toolbar) return;
 document.body.style.setProperty('--toolbar-height', toolbar.getBoundingClientRect().height + 'px');
 const reports = toolbar.querySelector('.toolbar-reports');
 const label = $('timeline-range-label');
 const range = $('timeline-range');
 const drawerButton = $('toggle-drawer');
 if (!reports || !range || !label || !drawerButton) return;
 const style = getComputedStyle(toolbar);
 const gap = parseFloat(style.columnGap) || 0;
 const width = toolbar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
 const reportsWidth = reports.getBoundingClientRect().width;
 const icon = range.querySelector('svg');
 const needed =
  drawerButton.getBoundingClientRect().width +
  gap +
  label.scrollWidth +
  (icon?.getBoundingClientRect().width || 0) +
  (parseFloat(getComputedStyle(range).columnGap) || 0) +
  (parseFloat(getComputedStyle(range).marginInlineStart) || 0);
 toolbar.classList.toggle(
  'reports-at-end',
  reportsWidth > 0 && width > 0 && needed > (width - reportsWidth - 2 * gap) / 2 + 1,
 );
}
const toolbar = document.querySelector('.app-toolbar');
if (toolbar && typeof ResizeObserver === 'function') new ResizeObserver(updateToolbarHeight).observe(toolbar);
updateToolbarHeight();
let eventJumpFrame = 0;
function scheduleEventJump() {
 if (eventJumpFrame || typeof requestAnimationFrame !== 'function') return;
 eventJumpFrame = requestAnimationFrame(() => {
  eventJumpFrame = 0;
  const button = $('events-back-top');
  if (button) button.hidden = Math.max(window.scrollY, $('eventlist-body').scrollTop) < 160;
 });
}
globalThis.addEventListener?.('scroll', scheduleEventJump, { passive: true });
globalThis.addEventListener?.('resize', scheduleEventJump);
$('eventlist-body').addEventListener('scroll', scheduleEventJump, { passive: true });
function scrollBehavior() {
 return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
}
$('events-back-top').onclick = () => {
 if ($('eventlist-body').scrollTop) $('eventlist-body').scrollTo({ top: 0, behavior: scrollBehavior() });
 else window.scrollTo({ top: 0, behavior: scrollBehavior() });
 scheduleEventJump();
};
function eventClock(date) {
 return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}
function displayEventNote(note) {
 return searchableEventNote(note)
  .replace(
   /【\s*(?:\d{4}(?:年|[/.\-]))?\d{1,2}(?:月|[/.\-])\d{1,2}日?(?:\s*[（(]?(?:周|星期)[一二三四五六日天][）)]?)?\s*】/g,
   '',
  )
  .replace(/^[ \t]+$/gm, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();
}
let tripReturnSource = null;
const eventDetail = createEventDetail({
 $,
 E,
 entityIcon,
 eventActivity,
 displayEventNote,
 dateInputValue,
 eventClock,
 isTrip,
 openTrips: (...args) => {
  tripReturnSource = {
   type: $('place-detail-dialog')?.open ? 'place' : $('event-detail-dialog')?.open ? 'event' : 'page',
   pane: document.body.dataset.mobilePane || 'home',
  };
  for (const id of ['place-detail-dialog', 'partner-detail-dialog', 'annual-review'])
   if ($(id)?.open) $(id).close();
  return openTrips(...args);
 },
 openPartner: (name, trigger, source) => openPartnerDetails(name, { trigger, ...(source ? { source } : {}) }),
 rankValues,
 onViewDay: viewInsightDay,
 openPlace: (name, trigger, source) =>
  source ? placeInsights.showPlace(name, { trigger, source }) : placeInsights.showPlace(name, { trigger }),
 filterValue: (field, name) => filterFromEventDetail(() => setEntityFilter(field, name)),
 filterEventTitle: (title) =>
  filterFromEventDetail(() => {
   runtime.activeCriteria = eventCriteria(runtime.activeCriteria, title);
   refresh();
   fitPoints();
  }),
});
function filterFromEventDetail(apply) {
 if ($('place-detail-dialog').open || $('partner-detail-dialog')?.open || $('annual-review').open)
  leavePlaceDetailForFootprints();
 apply();
 $('collapse-eventlist').focus?.({ preventScroll: true });
}
const showEventDetails = (event, trigger, options) => eventDetail.show(event, trigger, options);

const eventRowKey = (row) => eventKey(row.event) + '|' + row.day.toISOString();
const dateField = eventRowsUi.dateField;
const eventDayHeading = eventRowsUi.eventDayHeading;
const eventsView = createEventsView({
 $,
 E,
 entityIcon,
 emptyState,
 eventTitleText,
 filterChip,
 highlightNote,
 eventEntities,
 dateField,
 eventDayHeading,
 eventRowKey,
 eventClock,
 dateInputValue,
 eventActivity,
 activityIcon,
 criterion,
 matchesCriterionText,
 placeType,
 businessArea,
 searchName,
 displayEventNote,
 filterHighlights,
 updateFilterHint,
 criterionDisplay,
 criterionGroup,
 scheduleEventLayout,
 scheduleEventJump,
 applyCriterion,
 setEntityFilter,
 showPlacePopup: (name, trigger) => placeInsights.showPlace(name, { trigger }),
 showPartnerPopup: (name, trigger) => openPartnerDetails(name, { trigger }),
 refresh,
 fitPoints,
 showEventDetails,
 getEventRows: () => runtime.eventRows,
 getFiltered: () => filtered,
 getAppliedCriteria: () => runtime.appliedCriteria,
 resetFilters,
 suggestFilters,
 getActiveCriteria: () => runtime.activeCriteria,
 getEventColumns: () => eventColumns,
 getLimit: () => limit,
 clearSearchDraft,
 getDraftCriterion: () => runtime.draftCriterion,
 getExpandedEventPlaces: () => expandedEventPlaces,
});
const renderEvents = (selectedDays, options) => eventsView.renderEvents(selectedDays, options);
const renderFilterChips = (addedIds) => eventsView.renderFilterChips(addedIds);

let regionAuto = {};
const isClosed = (v) => String(v || '').toLowerCase() === 'no';
const placeEditor = createPlaceEditor({
 $,
 normalizePlace,
 getBaseCoords: () => baseCoords,
 validCoord,
 isMainland,
 defaultPlaceDatum,
 getRegionAuto: () => regionAuto,
 setRegionAuto: (value) => {
  regionAuto = value;
 },
 getCsvVersion: () => csvVersion,
 setEditingVersion: (value) => {
  editingVersion = value;
 },
 inferRegion,
 regionFromAddress,
 toWgs,
});
const fillAddressRegions = placeEditor.fillAddressRegions;
const edit = (...args) => placeEditor.edit(...args);
function leavePlaceDetailForFootprints() {
 for (const id of [
  'place-detail-dialog',
  'partner-detail-dialog',
  'event-detail-dialog',
  'annual-review',
  'trip-dialog',
 ]) {
  const dialog = $(id);
  if (dialog.open) dialog.close();
 }
 setMobilePane('home');
 restoreFootprintPosition();
}
let placeSourcePending = true;
const placeInsights = createPlaceInsights({
 syncSearchClear,
 $,
 E,
 entityIcon,
 emptyState,
 getPlaces: rangePlaceCounts,
 getLibraryPlaces,
 getTotalPlaces: () => totalRangePlaceCount(),
 hasActiveFilters: () => Boolean(runtime.filteredView?.matched),
 getHistory: placeHistory,
 historyFromRows: (name, rows) => placeSummaries(rows, true).get(name),
 isLoading: () => placeSourcePending,
 hasExcludedMatch: (matches) => {
  if (!$('exclude').checked) return false;
  const names = new Set(rangeCache?.unfilteredEvents.flatMap(({ places }) => places));
  for (const name of names) {
   const raw = baseCoords.get(normalizePlace(name)) || {};
   if (
    [name, raw.address, raw.aliases].filter(Boolean).some(matches) &&
    isPlaceExcluded({ ...raw, location: name }, rules)
   )
    return true;
  }
  return false;
 },
 animateResults: slideView,
 getBaseCoords: () => baseCoords,
 normalizePlace,
 pos,
 isClosed,
 placeTypes,
 isExcluded: (name, raw) => $('exclude').checked && isPlaceExcluded({ ...raw, location: name }, rules),
 placeGlyph: (name) => placeMarkerGlyph(name),
 countryFlag,
 coordinateLabel,
 fuzzyMatch: (text, query) => {
  ensureInsightFuzzy();
  return matchText(text, query);
 },
 openEvent: ({ event, day }, trigger, source) =>
  showEventDetails(event, trigger, { day, fromPlace: true, ...(source ? { source } : {}) }),
 locatePlace: (name) => {
  leavePlaceDetailForFootprints();
  locatePlace(name);
 },
 locateRegion: locateMapRegion,
 filterPlace: (name, event) => {
  const keyboard = event?.detail === 0 || event?.type === 'keydown';
  leavePlaceDetailForFootprints();
  setEntityFilter('places', name);
  if (keyboard) focusPaneResult('home');
 },
 filterPartnerPlace: (place, partner, event) => {
  const keyboard = event?.detail === 0 || event?.type === 'keydown';
  leavePlaceDetailForFootprints();
  setEntityFilters([
   ['person', partner],
   ['place', place],
  ]);
  if (keyboard) focusPaneResult('home');
 },
 onFiltersChanged: () => updatePlaceFilterDock(),
 editPlace: (name) => {
  $('place-detail-dialog')?.close();
  edit(name);
 },
 filterRegion: filterPlaceRegion,
 filterType: filterPlaceType,
 filterBusinessArea: (name) => applyCriterion(criterion('businessArea', name)),
 canEdit: () => !mobileSource,
 clearFilters: resetFilters,
 openSourceSettings: openDataSettings,
});
let placesInsightsOpened = false;
let placeBoundariesRequest;
let fuzzyLoading = false;
// Load the pinyin dictionary only when the place-search query is actually
// used, then re-render once they are ready. Keeps opening the 地点 tab cheap.
function ensureInsightFuzzy() {
 if (isReady() || fuzzyLoading) return;
 fuzzyLoading = true;
 ensureFuzzy()
  .then(() => {
   const body = $('places-body');
   if (body && !body.hidden) placeInsights.render({ resultsOnly: true, preserveScroll: true });
  })
  .catch(() => {})
  .finally(() => {
   fuzzyLoading = false;
  });
}
function openPlacesInsights() {
 if (placesInsightsOpened && document.body.dataset.mobilePane === 'places' && mobileNavigation?.matches)
  return;
 rememberFootprintPosition();
 setMobilePane('places');
 placesInsightsOpened = true;
 if (!$('places-body').hidden && placeInsights.needsRender()) placeInsights.render({ preserveScroll: true });
 if (mobileNavigation?.matches) window.scrollTo({ top: placePageScroll, behavior: 'instant' });
 if (placeBoundariesRequest || (runtime.china && runtime.cityBoundaries && runtime.world)) return;
 const updatePlaces = () => {
  placeInsights.invalidate();
  if (mobileNavigation?.matches && document.body.dataset.mobilePane !== 'places') return;
  if (!$('places-body').hidden) placeInsights.render({ resultsOnly: true, preserveScroll: true });
 };
 placeBoundariesRequest = Promise.allSettled([loadChina(), loadCityIndex()])
  .then(async () => {
   updatePlaces();
   const points = [...rangePlaceCounts().keys()].map(pos);
   const citiesNeeded = points.some(
    (point) =>
     point?.province &&
     (!point.city || (municipality(point.province) && !point.district && point.precision === 'exact')),
   );
   const worldNeeded = points.some((point) => !point || !point.country);
   const loaders = [
    !runtime.cityBoundaries && (citiesNeeded || !cityIndex.length) && (() => loadCityBoundaries(false)),
    !runtime.world && worldNeeded && (() => loadWorld(false)),
   ].filter(Boolean);
   await Promise.allSettled(
    loaders.map(async (load) => {
     await load();
     updatePlaces();
    }),
   );
  })
  .finally(() => {
   placeBoundariesRequest = null;
  });
}
// 地点日期只由导入日历的逐日出现记录（occurrenceDays）推导：first 是该地点在当前范围
// 内最早出现的一天，last 是最晚出现的一天。地点主库 place.csv 不再维护 firstShown/lastShown，
// 此处也从不读取这两列或任何主库日期字段，替换或移除日历事件后日期必然随之重算。
function placeSummaries(rows, includeRecords = false) {
 const map = new Map();
 for (const row of rows) {
  for (const name of new Set(row.places)) {
   if (!map.has(name))
    map.set(name, { first: row.day, last: row.day, ...(includeRecords ? { records: [] } : {}) });
   const entry = map.get(name);
   entry.first = Math.min(entry.first, row.day);
   entry.last = Math.max(entry.last, row.day);
   entry.records?.push(row);
  }
 }
 const counts = occurrenceCounts(rows, ({ places }) => places, $('merge-same-day').checked);
 for (const [name, entry] of map) entry.count = counts.get(name);
 return map;
}
let rangePlaceCache;
function rangePlaceCounts() {
 const rows = currentCountedRows();
 if (rangePlaceCache?.rows !== rows) rangePlaceCache = { rows, places: placeSummaries(rows, true) };
 return rangePlaceCache.places;
}
function filterPlaceRegion(level, id, label = id) {
 const matchPlace = (name) => matchesRegion(level, id, pos(name));
 applyCriterion(criterion('placeGroup', id, { scope: level, label, matchPlace }));
}
function filterPlaceType(type) {
 if (!type || type === 'all') return;
 applyCriterion(criterion('placeType', type, { label: placeTypes[type] || type }));
}
let historyCache;
function placeHistory(name, period) {
 if (!period) return allPlaceHistory().get(name);
 const { start, end } = period;
 const split = $('split-trip-days').checked;
 return placeSummaries([...occurrenceDays(reviewEvents(start, end, split), start, end, split)], true).get(
  name,
 );
}
function allPlaceHistory() {
 ensureTimeline();
 const split = $('split-trip-days').checked,
  merge = $('merge-same-day').checked;
 // 历史缓存以 timelineEvents 的数组引用、拆分行程与合并同日开关为键；日历重载会生成新的
 // timelineEvents 数组，从而丢弃旧的首次/最近日期缓存，避免沿用已移除事件的旧日期。
 if (
  historyCache?.events !== timelineEvents ||
  historyCache.split !== split ||
  historyCache.merge !== merge
 ) {
  historyCache = {
   events: timelineEvents,
   split,
   merge,
   places: placeSummaries(
    [
     ...occurrenceDays(
      timelineEvents,
      new Date(yearMin, 0, 1),
      new Date(yearMax, 11, 31, 23, 59, 59, 999),
      split,
      true,
     ),
    ],
    true,
   ),
  };
 }
 return historyCache.places;
}
// 地点范围「全部范围」的数据：整份地点库（place.csv）＋日历中库外有效记录，逐地点给出
// 记录状态（recorded/history/filtered/none），供 ui/place-insights.js 在「全部范围」展示。
// 状态以当前日期范围为准（忽略主搜索框的临时关键词），并同时看排除规则生效前后的整份日历：
//   recorded —— 当前日期范围内按规则有逐日记录；
//   history  —— 整份日历按规则有记录，但全部落在当前范围之外；
//   filtered —— 整份日历（规则生效前）出现过，却被排除规则去掉；
//   none     —— 地点库中存在，但整份日历都没有对应记录。
// 次数与首次/最近日期一律取完整日历（与 getPlaces 的日期格式一致）；没有记录时为 null，
// 避免在「全部范围」里给空白地点编造日期。日历为空时仍返回地点库，状态全部为 none。
let libraryPlacesCache = null;
let wholeCalendarPlacesCache = null;
// 整份日历未套用规则的地点集合，只随日历/别名版本与展开规则变化，不随日期范围变化；
// 单独缓存后，拖动范围时不会重复展开整份日历。
function wholeCalendarPlaces(recurring) {
 const cached = wholeCalendarPlacesCache;
 if (
  cached &&
  cached.day === visibleDayKey() &&
  cached.source === source &&
  cached.csvVersion === csvVersion &&
  cached.yearMin === yearMin &&
  cached.yearMax === yearMax &&
  cached.recurring === recurring
 )
  return cached.places;
 const places = new Set();
 const wide = expand(source, new Date(yearMin, 0, 1), new Date(yearMax, 11, 31, 23, 59, 59, 999), recurring);
 for (const event of wide.events) for (const name of event.places) places.add(normalizePlace(name));
 wholeCalendarPlacesCache = { day: visibleDayKey(), source, csvVersion, yearMin, yearMax, recurring, places };
 return places;
}
function getLibraryPlaces() {
 const [start, end] = runtime.selectedRange || [];
 const recurring = $('recurring').checked,
  exclude = $('exclude').checked,
  split = $('split-trip-days').checked,
  merge = $('merge-same-day').checked;
 const cached = libraryPlacesCache;
 if (
  cached &&
  cached.day === visibleDayKey() &&
  cached.source === source &&
  cached.csvVersion === csvVersion &&
  cached.rules === rules &&
  cached.start === start &&
  cached.end === end &&
  cached.recurring === recurring &&
  cached.exclude === exclude &&
  cached.split === split &&
  cached.merge === merge &&
  cached.timelineEvents === timelineEvents
 )
  return cached.places;
 // 当前范围内按规则保留的逐日记录（不套用临时关键词），仅用于判定 recorded 状态。
 const recorded = new Map();
 if (source.length && start && end) {
  const from = new Date(start + 'T00:00:00'),
   to = new Date(end + 'T23:59:59.999');
  const summary = placeSummaries(
   [...occurrenceDays(rangeEvents(from, to).events, from, to, split, true)],
   false,
  );
  for (const [name, info] of summary) recorded.set(normalizePlace(name), info);
 }
 // 整份日历按规则保留的逐日记录：次数、首次、最近都取完整日历。
 const historical = new Map();
 for (const [name, info] of allPlaceHistory()) historical.set(normalizePlace(name), { name, ...info });
 // 整份日历未套用规则的地点，仅用于识别被排除规则隐藏的地点。
 const unfiltered = exclude ? wholeCalendarPlaces(recurring) : null;
 const places = new Map();
 const seen = new Set();
 const add = (name) => {
  const key = normalizePlace(name);
  if (!key || seen.has(key)) return;
  seen.add(key);
  const info = historical.get(key) || recorded.get(key);
  const recordState = recorded.has(key)
   ? 'recorded'
   : historical.has(key)
     ? 'history'
     : unfiltered?.has(key)
       ? 'filtered'
       : 'none';
  places.set(name, {
   count: info?.count || 0,
   first: info?.first ?? null,
   last: info?.last ?? null,
   recordState,
  });
 };
 for (const raw of reference.places || []) add(raw.location);
 for (const entry of historical.values()) add(entry.name);
 libraryPlacesCache = {
  day: visibleDayKey(),
  source,
  csvVersion,
  rules,
  start,
  end,
  recurring,
  exclude,
  split,
  merge,
  timelineEvents,
  places,
 };
 return places;
}
function viewInsightDay(day) {
 leavePlaceDetailForFootprints();
 const utc = new Date(day);
 if (Number.isFinite(+utc)) {
  const value = utc.toISOString().slice(0, 10);
  const [start, end] = runtime.selectedRange || [];
  if (!start || value < start) runtime.selectedRange = [value, end || value];
  else if (value > end) runtime.selectedRange = [start, value];
  runtime.activeCriteria = runtime.activeCriteria.filter((item) => item.kind !== 'eventDay');
  runtime.activeCriteria.push(criterion('eventDay', value));
 }
 setSectionCollapsed('eventlist', false);
 refresh();
 $('eventlist-body').scrollTop = 0;
 $('collapse-eventlist').focus?.({ preventScroll: true });
 setTimeout(() => $('events')?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() }), 80);
}
function countryFlag(name) {
 const code = Object.keys(countryNames).find((key) => countryNames[key] === name);
 if (!code) return '🌐';
 return String.fromCodePoint(...[...code.toUpperCase()].map((char) => 127397 + char.charCodeAt(0)));
}
async function loadWorld(showProgress = true) {
 if (runtime.world) return;
 worldRequest ??= fetchJsonWithProgress('data/world.topo.json', '国家边界', showProgress)
  .then(async (data) => {
   runtime.world = await decodeTopo(data, 'world');
   setupGaz();
   cache.clear();
  })
  .finally(() => {
   worldRequest = null;
  });
 return worldRequest;
}
let annualPlaceScroll = null;
$('place-detail-close').onclick = () => $('place-detail-dialog').close();
$('place-detail-dialog').onclose = () => {
 if ($('place-detail-dialog').open) return;
 placeInsights.clearDetail();
 const overlay = $('annual-review');
 if (overlay?.open && annualPlaceScroll != null) overlay.scrollTop = annualPlaceScroll;
 annualPlaceScroll = null;
};
$('collapse-places').onclick = () => {
 const body = $('places-body');
 const button = $('collapse-places');
 const card = $('places');
 const closed = !body.hidden;
 body.hidden = closed;
 card.classList.toggle('is-collapsed', closed);
 $('places-header-controls').hidden = closed;
 button.setAttribute('aria-expanded', String(!closed));
 if (!closed && placesInsightsOpened && placeInsights.needsRender())
  placeInsights.render({ preserveScroll: true });
};
$('places-back-top').onclick = () => {
 $('places-body').querySelector('.places-scroll')?.scrollTo({ top: 0, behavior: scrollBehavior() });
};
const sources = createSources({
 getCsvVersion: () => csvVersion,
 setCsvVersion: (value) => {
  csvVersion = value;
 },
 reference,
 setupReference,
 requireSourceResponse,
 refresh,
 reportSource,
 updateDataTimes,
 toast,
});
const readCSV = () => sources.readCSV();
const writeCSV = (updates, version) => sources.writeCSV(updates, version);
for (const key of ['address', 'lat', 'lon', 'datum'])
 $('editform').elements[key].addEventListener('change', fillAddressRegions);
$('editform').elements.address.addEventListener('input', fillAddressRegions);
for (const key of ['country', 'province', 'city'])
 $('editform').elements[key].addEventListener('input', () => {
  regionAuto[key] = null;
 });
$('editform').onsubmit = async (e) => {
 e.preventDefault();
 const raw = Object.fromEntries(new FormData(e.target));
 if (raw.valid !== 'no') {
  const ov = e.target.dataset.origValid || '';
  raw.valid = ov && ov !== 'no' ? ov : '';
 }
 const originalLocation = e.target.dataset.originalLocation || '';
 if (originalLocation && originalLocation !== raw.location) raw.original_location = originalLocation;
 $('saveplace').disabled = true;
 $('editerror').textContent = '';
 try {
  const p = normalizePlaceUpdate(reference.places, raw);
  await writeCSV([p], editingVersion);
  $('editor').close();
 } catch (err) {
  $('editerror').textContent = err.message;
 } finally {
  $('saveplace').disabled = false;
 }
};
$('cancel').onclick = () => $('editor').close();
$('editor-close').onclick = () => $('editor').close();
function buildPoints() {
 const level = mapLevel(),
  byKey = new Map();
 const totals = occurrenceCounts(
  currentCountedRows(),
  ({ places }) => {
   const keys = [];
   for (const name of places) {
    const p = pos(name);
    if (!p || (level === 'place' && !validCoord(p))) continue;
    const label = level === 'place' ? name : p[level];
    if (!label) continue;
    const key = level === 'place' ? name : regionKey(level, p);
    if (!byKey.has(key)) {
     const center = regionCenters.get(level + ':' + key) || p;
     byKey.set(key, {
      ...p,
      lat: center.lat,
      lon: center.lon,
      name: label,
      regionKey: key,
      names: new Set(),
     });
    }
    byKey.get(key).names.add(name);
    keys.push(key);
   }
   return keys;
  },
  $('merge-same-day').checked,
 );
 runtime.points = [...byKey.values()].map((p) => ({ ...p, count: totals.get(p.regionKey) }));
}
function renderMapResults(fit = false) {
 if (!map || $('map-body').hidden) return;
 buildPoints();
 draw();
 if (fit) fitPoints();
}
function fitPoints() {
 if (!map || $('map-body').hidden) return;
 if (mapLevel() === 'shanghai') return;
 if (mapLevel() !== 'place') {
  fitOverview();
  return;
 }
 const good = runtime.points.filter((p) => validCoord(p));
 if (!good.length) return;
 const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
 map.fitBounds(
  good.map((p) => displayPoint(p.lat, p.lon)),
  { padding: [35, 35], maxZoom: 15, ...(coarse ? { animate: false } : {}) },
 );
}
const locateHighlights = [];
function flashLocate(point, name) {
 for (const old of locateHighlights) if (map.hasLayer(old)) map.removeLayer(old);
 locateHighlights.length = 0;
 for (const old of locateRegionHighlights) {
  if (map.hasLayer(old.highlight)) map.removeLayer(old.highlight);
  if (map.hasLayer(old.label)) map.removeLayer(old.label);
 }
 locateRegionHighlights.length = 0;
 const theme = colors();
 const color = theme.highlight || '#ff6b3d';
 const [lat, lng] = displayPoint(point.lat, point.lon);
 const marker = L.circleMarker([lat, lng], {
  radius: 16,
  color,
  weight: 3,
  fillColor: color,
  fillOpacity: 0.24,
 })
  .addTo(map)
  .bindTooltip(name, { className: 'atlas-tooltip', direction: 'top' });
 marker.openTooltip();
 locateHighlights.push(marker);
 setTimeout(() => {
  if (map.hasLayer(marker)) map.removeLayer(marker);
  const index = locateHighlights.indexOf(marker);
  if (index >= 0) locateHighlights.splice(index, 1);
 }, 10000);
}
const locateRegionHighlights = [];
let locateRegionRequest = 0;
async function locateMapRegion(level, id, name) {
 const request = ++locateRegionRequest;
 setMobilePane('places');
 const mapView = level === 'district' ? 'city' : level;
 if (level === 'country') $('level').value = 'country';
 else {
  $('level').value = 'domestic';
  runtime.domesticLevel = mapView;
 }
 const mainMap = setSectionCollapsed('map', false);
 const waiting =
  mapView === 'city' ? !runtime.cityBoundaries : level === 'country' ? !runtime.world : !runtime.china;
 const notice = $('mapnotice');
 const message = '正在加载地图边界，准备定位…';
 try {
  const loading = Promise.all([mainMap, mapView === 'city' ? loadCityBoundaries() : null]);
  if (waiting) notice.textContent = message;
  await loading;
 } catch {
  if (request === locateRegionRequest && mapLevel() === mapView)
   notice.textContent = '地图边界读取失败，请检查网络后重试定位。';
  return;
 }
 if (!map || request !== locateRegionRequest || mapLevel() !== mapView || $('map-body').hidden) return;
 const features = mapRegionFeatures(level);
 const feature =
  features.get(id) ||
  (!id.startsWith('cn:') && level !== 'country'
   ? [...features].find(([key, { properties }]) => {
      const region = adminIndex.fromCode(properties.adcode);
      return key.startsWith('cn:') && region && regionPathKey(level, region) === id;
     })?.[1]
   : null);
 if (!feature) {
  notice.textContent = '这一区域暂无可用的地图边界。';
  return;
 }
 if (notice.textContent === message) notice.textContent = '';
 for (const old of locateHighlights) if (map.hasLayer(old)) map.removeLayer(old);
 locateHighlights.length = 0;
 for (const old of locateRegionHighlights) {
  if (map.hasLayer(old.highlight)) map.removeLayer(old.highlight);
  if (map.hasLayer(old.label)) map.removeLayer(old.label);
 }
 locateRegionHighlights.length = 0;
 const color = colors().highlight || '#ff6b3d';
 const highlight = L.geoJSON(feature, {
  style: { color, weight: 3, fillColor: color, fillOpacity: 0.12 },
 }).addTo(map);
 const center = highlight.getBounds().getCenter();
 const label = L.tooltip({
  permanent: true,
  direction: 'center',
  pane: regionLabelPane,
  className: 'region-highlight-label',
  opacity: 1,
 })
  .setLatLng(center)
  .setContent(E(name))
  .addTo(map);
 const entry = { highlight, label };
 locateRegionHighlights.push(entry);
 map.fitBounds(highlight.getBounds(), {
  padding: [36, 36],
  maxZoom: level === 'district' ? 12 : level === 'city' ? 10 : level === 'province' ? 7 : 5,
 });
 setTimeout(() => {
  if (map.hasLayer(highlight)) map.removeLayer(highlight);
  if (map.hasLayer(label)) map.removeLayer(label);
  const index = locateRegionHighlights.indexOf(entry);
  if (index >= 0) locateRegionHighlights.splice(index, 1);
 }, 10000);
}
function locatePlace(name) {
 const request = ++locateRegionRequest;
 const point = pos(name);
 if (!point || !validCoord(point)) {
  toast.show('该地点暂无坐标');
  return;
 }
 setMobilePane('places');
 $('level').value = 'place';
 Promise.resolve(setSectionCollapsed('map', false))
  .then(() => {
   if (!map || request !== locateRegionRequest || $('map-body').hidden || mapLevel() !== 'place') return;
   map.setView(displayPoint(point.lat, point.lon), 14, { animate: false });
   flashLocate(point, name);
  })
  .catch(() => {});
}
const isDomesticLevel = (level) => level === 'city' || level === 'province';
function mapLevel() {
 const level = $('level').value;
 return level === 'domestic' ? runtime.domesticLevel : level;
}
let touchedAt = -Infinity,
 touchPreview = null,
 ignoreTouchClickUntil = 0;
function recordMapTouch(event) {
 touchedAt = event.type === 'touchstart' || event.pointerType === 'touch' ? Date.now() : -Infinity;
 ignoreTouchClickUntil = 0;
}
$('map').addEventListener('pointerdown', recordMapTouch, true);
$('map').addEventListener('touchstart', recordMapTouch, { capture: true, passive: true });
function isMapTouch(event) {
 if (!event) return false;
 if (event.pointerType) return event.pointerType === 'touch';
 if (typeof event.sourceCapabilities?.firesTouchEvents === 'boolean')
  return event.sourceCapabilities.firesTouchEvents;
 return (event.detail !== 0 || event.type === 'contextmenu') && Date.now() - touchedAt < 2000;
}
function stopVisitEvent(original) {
 if (!original) return;
 original._stopped = true;
 original.stopPropagation?.();
}
function positionHint(
 hint,
 anchor,
 { sides = ['top', 'bottom', 'right', 'left'], gap = 8, container, sideTop = anchor.top, glide = false } = {},
) {
 const frame = container?.getBoundingClientRect();
 const viewport = window.visualViewport;
 const left = Math.max(frame?.left ?? 0, viewport?.offsetLeft ?? 0) + 6;
 const top = Math.max(frame?.top ?? 0, viewport?.offsetTop ?? 0) + 6;
 const right =
  Math.min(frame?.right ?? Infinity, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)) -
  6;
 const bottom =
  Math.min(frame?.bottom ?? Infinity, (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)) -
  6;
 hint.style.maxHeight = Math.max(0, bottom - top) + 'px';
 const { width, height } = hint.getBoundingClientRect();
 const center = (anchor.left + anchor.right - width) / 2;
 const positions = {
  top: [center, anchor.top - gap - height],
  bottom: [center, anchor.bottom + gap],
  right: [anchor.right + gap, sideTop],
  left: [anchor.left - gap - width, sideTop],
 };
 const side = sides.find((side) => {
  const [x, y] = positions[side];
  return side === 'top' || side === 'bottom'
   ? y >= top && y + height <= bottom
   : x >= left && x + width <= right;
 });
 const [x, y] = positions[side ?? sides[0]];
 const dx = Math.max(left, Math.min(right - width, x)) - (frame?.left ?? 0);
 const dy = Math.max(top, Math.min(bottom - height, y)) - (frame?.top ?? 0);
 hint.style.left = (glide ? 0 : dx) + 'px';
 hint.style.top = (glide ? 0 : dy) + 'px';
 if (glide) hint.style.setProperty('--timeline-hint-position', 'translate(' + dx + 'px,' + dy + 'px)');
}
const pointerAnchor = (x, y) => ({ left: x, right: x, top: y, bottom: y });
function showMapHint(hint, container, event, label) {
 hint.textContent = label;
 hint.hidden = false;
 positionHint(hint, pointerAnchor(event.clientX, event.clientY), {
  container,
  gap: isMapTouch(event) ? 22 : 8,
 });
}
const mapPointHint = $('map-point-hint');
const mapTouchActions = $('map-touch-actions');
let selectedMapPlace;
const markerNames = new WeakMap();
function clearTouchPreview() {
 touchPreview = null;
 mapPointHint.hidden = true;
 mapTouchActions.hidden = true;
}
function showTouchMapAction(layer, text, label, action) {
 mapPointHint.hidden = true;
 touchPreview = { layer, action };
 $('map-touch-summary').textContent = text;
 $('map-touch-confirm').textContent = label;
 mapTouchActions.hidden = false;
}
$('map-touch-cancel').onclick = () => {
 clearTouchPreview();
 $('map').focus({ preventScroll: true });
};
$('map-touch-confirm').onclick = () => {
 const action = touchPreview?.action;
 clearTouchPreview();
 $('map').focus({ preventScroll: true });
 action?.();
};
function selectMapPlace(name) {
 selectedMapPlace = name;
 finishRegionZoom();
}
function openMapPlace(name) {
 selectMapPlace(name);
 placeInsights.showPlace(name);
}
function bindMapVisit(layer, text, action, visit) {
 const label = () =>
  layer.getElement?.()?.setAttribute('aria-label', text + (visit ? '，查看详情' : '，筛选此区域'));
 layer.on('add', label);
 const container = $('map');
 const show = (event, message = text) => {
  const original = event.originalEvent;
  if (original) showMapHint(mapPointHint, container, original, message);
 };
 layer.on('mouseover mousemove', (event) => {
  if (!touchPreview && !isMapTouch(event.originalEvent)) show(event);
 });
 layer.on('mouseout', () => {
  if (!touchPreview) clearTouchPreview();
 });
 layer.on('click', (event) => {
  if (pickMode) return;
  const original = event?.originalEvent;
  if (isMapTouch(original)) {
   stopVisitEvent(original);
   if (Date.now() < ignoreTouchClickUntil) return;
   const held = Number.isFinite(touchedAt) && Date.now() - touchedAt >= 500;
   if (touchPreview?.layer !== layer && !held) {
    clearTouchPreview();
    if (visit) selectMapPlace(visit().name);
    showTouchMapAction(
     layer,
     text,
     visit ? '查看详情' : '筛选此区域',
     visit ? () => openMapPlace(visit().name) : action,
    );
    return;
   }
   if (visit) {
    openMapPlace(visit().name);
    clearTouchPreview();
    return;
   }
  }
  clearTouchPreview();
  if (visit) openMapPlace(visit().name);
  else action();
 });
 layer.on('contextmenu', (event) => {
  const original = event.originalEvent;
  if (pickMode || !isMapTouch(original)) return;
  stopVisitEvent(original);
  original.preventDefault?.();
  ignoreTouchClickUntil = Date.now() + 750;
  clearTouchPreview();
  if (visit) openMapPlace(visit().name);
  else action();
 });
 layer.on('dblclick', (event) => {
  if (isMapTouch(event.originalEvent)) stopVisitEvent(event.originalEvent);
 });
 return (nextText) => {
  text = nextText;
  label();
 };
}

let hoverTip, hoverTarget, hoverText, hoverTimer, hoverPosition;
function hideHoverTip() {
 clearTimeout(hoverTimer);
 hoverTarget = null;
 hoverText = '';
 if (hoverTip) hoverTip.hidden = true;
}
function positionHoverTip() {
 const { x, y } = hoverPosition;
 positionHint(hoverTip, pointerAnchor(x, y), { sides: ['bottom', 'top', 'right', 'left'], gap: 14 });
}
document.addEventListener?.('pointermove', (event) => {
 if (event.pointerType === 'touch' || event.buttons) {
  hideHoverTip();
  return;
 }
 if (event.target.closest?.('[data-timeline-hint]')) {
  hideHoverTip();
  return;
 }
 const target = event.target.closest?.('[title],[data-hover-tip]');
 if (target?.hasAttribute('title')) {
  target.dataset.hoverTip = target.getAttribute('title');
  target.removeAttribute('title');
 }
 const message = target?.dataset.hoverTip;
 if (!message) {
  hideHoverTip();
  return;
 }
 hoverPosition = { x: event.clientX, y: event.clientY };
 if (target === hoverTarget && message === hoverText) {
  if (hoverTip && !hoverTip.hidden) positionHoverTip();
  return;
 }
 hideHoverTip();
 hoverTarget = target;
 hoverText = message;
 hoverTimer = setTimeout(() => {
  if (!target.isConnected) return;
  if (!hoverTip) {
   hoverTip = document.createElement('div');
   hoverTip.className = 'hover-tip';
   hoverTip.setAttribute('role', 'tooltip');
   document.body.append(hoverTip);
  }
  hoverTip.textContent = message;
  hoverTip.hidden = false;
  positionHoverTip();
 }, 250);
});
document.addEventListener?.('pointerout', (event) => {
 if (hoverTarget && !(event.relatedTarget instanceof Node && hoverTarget.contains(event.relatedTarget)))
  hideHoverTip();
});
document.addEventListener?.('pointerdown', hideHoverTip);
document.addEventListener?.('scroll', hideHoverTip, true);
document.addEventListener?.('keydown', (event) => {
 if (event.key === 'Escape') hideHoverTip();
});
// Quick search: press "/" outside inputs to jump to the event search box.
document.addEventListener?.('keydown', (event) => {
 if (
  event.defaultPrevented ||
  event.metaKey ||
  event.ctrlKey ||
  event.altKey ||
  document.querySelector('dialog[open]')
 )
  return;
 const target = event.target;
 const typing =
  target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
 if (event.key === '/' && !typing) {
  event.preventDefault();
  focusSearch();
 }
});
// Arrow keys shift the selected time range by one month (outside inputs, dialogs and maps).
document.addEventListener?.('keydown', (event) => {
 if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
 if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
 if (document.querySelector('dialog[open]')) return;
 const target = event.target;
 if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
 if (target?.closest?.('#map,#ranking,#drawer,#settings-drawer')) return;
 if (!runtime.selectedRange.length) return;
 event.preventDefault();
 const offset = event.key === 'ArrowLeft' ? -1 : 1;
 setTimeRange(...shiftRangeMonth(runtime.selectedRange, offset));
});
const mapIcons = createMapIcons({
 $,
 getMap: () => map,
 entityIcon,
 getBaseCoords: () => baseCoords,
 normalizePlace,
 splitLabels,
});
const placeMarkerGlyph = mapIcons.placeMarkerGlyph;
const placeClusterIcon = mapIcons.placeClusterIcon;
const placeVisitIcon = mapIcons.placeVisitIcon;
const updatePlaceMarkerSize = mapIcons.updatePlaceMarkerSize;
const drawPlaceMarkers = (heat) => mapPlace.drawPlaceMarkers(heat);
function draw() {
 if (!map || $('map-body').hidden) return;
 clearTouchPreview();
 shanghaiLayerControl.hidden = mapLevel() !== 'shanghai';
 const action = mapLevel() === 'place' ? '显示全部标记' : '重置视野';
 $('reset').setAttribute('aria-label', action);
 $('reset').title = action + '，保留当前筛选';
 $('map-reset-label').textContent = action;
 const domestic = $('domestic-map-level');
 domestic.hidden = !isDomesticLevel(mapLevel());
 domestic.value = runtime.domesticLevel;
 domesticLayerControl.querySelector('summary').textContent = '边界';
 domesticLayerControl.hidden = mapLevel() !== 'city';
 for (const control of [shanghaiLayerControl, domesticLayerControl, placeToggles]) {
  if (control.hidden) control.open = false;
 }
 placeToggles.hidden = mapLevel() !== 'place';
 if (placeToggles.hidden) placeToggles.open = false;
 if (mapLevel() !== 'place') {
  $('map-empty').hidden = true;
  $('map-tiles-feedback').hidden = true;
  drawOverview();
  return;
 }
 map.options.zoomSnap = 1;
 map.setMinZoom(0);
 map.setMaxZoom(18);
 runtime.overviewLevel = '';
 clearOverview();
 if (
  !tiles ||
  !map.hasLayer(tiles) ||
  activePlaceBasemap !== preferredPlaceBasemap() ||
  activePlaceNightMode !== runtime.nightMode
 )
  setProvider(false);
 $('provider').disabled = false;
 $('provider').style.display = '';
 drawPlaceMarkers(placeLayerOptions.heatmap);
 syncPlaceMapFeedback();
}
let restoreSettingsAfterPick = false;
function finishPlacePick(latlng) {
 if (!pickMode) return;
 pickMode = false;
 $('map-pick').hidden = true;
 if (latlng) {
  const { lat, lng } = latlng,
   form = $('editform');
  const [latitude, longitude] =
   activePlaceBasemap?.gcj02 && isMainland(lat, lng) ? gcjToWgs(lat, lng) : [lat, lng];
  form.elements.lat.value = latitude.toFixed(6);
  form.elements.lon.value = longitude.toFixed(6);
  form.elements.datum.value = 'wgs84';
  fillAddressRegions();
 }
 if (restoreSettingsAfterPick) settingsDrawer(true, false);
 $('editor').showModal();
 (latlng ? $('saveplace') : $('pickpoint')).focus?.({ preventScroll: true });
}
$('cancel-map-pick').onclick = () => finishPlacePick();
$('pickpoint').onclick = async () => {
 const editor = $('editor'),
  button = $('pickpoint');
 button.disabled = true;
 try {
  $('level').value = 'place';
  if ($('map-body').hidden) await setSectionCollapsed('map', false);
  else await loadMainMap();
 } finally {
  button.disabled = false;
 }
 if (!map || !editor.open || $('map-body').hidden || mapLevel() !== 'place') return;
 restoreSettingsAfterPick = settingsOpen;
 if (settingsOpen) settingsDrawer(false, false);
 if (rankDrawerOpen && overlayDrawers?.matches) drawer(false, false);
 pickMode = true;
 editor.close();
 $('map-pick').hidden = false;
 $('map').focus?.({ preventScroll: true });
 $('map').scrollIntoView?.({ block: 'center' });
};
$('domestic-map-level').onchange = () => {
 runtime.domesticLevel = $('domestic-map-level').value;
 void loadMainMap();
};
$('reset').onclick = () => {
 if (!map) return;
 if (mapLevel() === 'shanghai') fitOverview();
 else renderMapResults(true);
};
$('level').onchange = (event) => {
 if (event) $('level').blur();
 if (pickMode) finishPlacePick();
 return $('map-body').hidden ? setSectionCollapsed('map', false) : loadMainMap();
};
const mapTitlePicker = document.querySelector('.map-title-picker');
const levelSelect = $('level');
mapTitlePicker?.addEventListener?.('pointerdown', (event) => event.stopPropagation?.());
mapTitlePicker?.addEventListener?.('click', (event) => {
 if (event.target === levelSelect) return;
 event.preventDefault?.();
 levelSelect?.focus?.({ preventScroll: true });
 if (typeof levelSelect?.showPicker === 'function') {
  try {
   levelSelect.showPicker();
  } catch {}
 }
});
levelSelect?.addEventListener?.('click', (event) => event.stopPropagation?.());
$('exclude').onchange = refresh;
function previewSearch(event) {
 syncSearchClear();
 if (!event?.isComposing) refresh({ deferPanels: true });
}
$('search').oninput = $('search').oncompositionend = $('searchscope').onchange = previewSearch;
let fuzzyRequested = false;
setFuzzyMatcher((kind, value, c) => matchText(value, c.value));
let fuzzyHanCache = null;
function searchableEventsHaveHan() {
 const events = rangeCache?.events || source;
 if (fuzzyHanCache?.events === events) return fuzzyHanCache.value;
 const han = /[\u4e00-\u9fff]/;
 let found = false;
 for (const event of events || []) {
  if (
   han.test(event?.title || '') ||
   han.test(event?.note || '') ||
   (event?.places || []).some((value) => han.test(value)) ||
   (event?.partners || []).some((value) => han.test(value)) ||
   (event?.partnerOrigins || []).some((value) => han.test(value))
  ) {
   found = true;
   break;
  }
 }
 if (!found) {
  for (const [key, row] of baseCoords) {
   if (han.test(row?.location || key)) {
    found = true;
    break;
   }
  }
 }
 fuzzyHanCache = { events, value: found };
 return found;
}
function activateFuzzySearch() {
 if (fuzzyRequested || isReady() || !searchableEventsHaveHan()) return;
 fuzzyRequested = true;
 ensureFuzzy()
  .then(() => {
   refresh();
  })
  .catch(() => {
   fuzzyRequested = false;
  });
}
$('search').addEventListener?.('input', activateFuzzySearch);
$('search').addEventListener?.('focus', activateFuzzySearch);
$('searchform').onsubmit = (event) => {
 event.preventDefault();
 if (event.isComposing) return;
 const value = $('search').value.trim();
 if (!value) return;
 const criterion = searchEventCriterion(value, rangeCache?.events || []);
 if (!runtime.activeCriteria.some((item) => item.id === criterion.id)) runtime.activeCriteria.push(criterion);
 $('search').value = '';
 refresh();
 fitPoints();
};

function syncSearchClear(input = $('search'), button = $('event-search-clear')) {
 if (button) button.hidden = !input.value;
}
function clearSearchDraft(focusTarget) {
 $('search').value = '';
 refresh();
 focusTarget.focus?.({ preventScroll: true });
}
const eventSearchClear = $('event-search-clear');
if (eventSearchClear) eventSearchClear.onclick = () => clearSearchDraft($('search'));
function flashFilterTarget(target) {
 if (!target) return;
 target.classList.add('filter-recent');
 setTimeout(() => target.classList.remove('filter-recent'), 950);
}
function revealFilterChips(chips) {
 if (!chips.length) return;
 const row = $('filter-dock-items') || $('filter-summary'),
  chip = chips.at(-1);
 const bounds = row.getBoundingClientRect(),
  target = chip.getBoundingClientRect();
 const left = Math.min(0, target.left - bounds.left - 4),
  right = Math.max(0, target.right - bounds.right + 4);
 if (left || right) row.scrollBy?.({ left: left || right, behavior: scrollBehavior() });
 for (const target of chips) flashFilterTarget(target);
}
// Locate the ancestor that actually scrolls (the event pane, not always #eventlist-body).
function scrollableAncestor(el) {
 for (let node = el; node && node !== document.body; node = node.parentElement) {
  const style = getComputedStyle(node);
  if (node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(style.overflowY)) return node;
 }
 return null;
}
// Keep the visible rows fixed after appending a page. Because only new rows are
// appended, the prefix is unchanged, so restoring the real scroller to its previous
// offset is exact. Scroll anchoring is muted only for the duration of the update and
// then restored, so no container keeps a permanent style change.
function restoreEventPage(scroller, scrollStart) {
 const host = scroller && scroller.isConnected ? scroller : null;
 if (host) host.scrollTop = scrollStart;
 else window.scrollTo(0, scrollStart);
}
function focusWasLost() {
 const active = document.activeElement;
 return !active || active === document.body || active === document.documentElement || !active.isConnected;
}
$('more').onclick = () => {
 const rows = $('events').querySelectorAll('article.event');
 const anchorIndex = rows.length - 1;
 const scroller = rows[anchorIndex] ? scrollableAncestor(rows[anchorIndex]) : null;
 const scrollStart = scroller ? scroller.scrollTop : window.scrollY;
 const anchorHost = scroller || document.documentElement;
 const previousAnchor = anchorHost.style.overflowAnchor;
 anchorHost.style.overflowAnchor = 'none';
 const previousLimit = limit;
 const previousRow = runtime.eventRows[previousLimit - 1];
 const previousDay = previousRow ? dateInputValue(previousRow.start) : undefined;
 limit += 50;
 // Append only the new page: existing rows keep their DOM nodes and layout, so the
 // visible rows stay exactly where they are and keyboard focus is never destroyed.
 renderEvents(undefined, { appendFrom: previousLimit, previousDay });
 const more = $('more');
 const fresh = more && more.hidden ? $('events').querySelectorAll('article.event')[anchorIndex + 1] : null;
 // Recover focus only when it was really lost; delayed frames never touch focus.
 if (focusWasLost()) {
  if (more && !more.hidden) more.focus?.({ preventScroll: true });
  else (fresh?.querySelector('[data-event-detail]') || fresh)?.focus?.({ preventScroll: true });
 }
 const release = () => {
  restoreEventPage(scroller, scrollStart);
  anchorHost.style.overflowAnchor = previousAnchor;
 };
 restoreEventPage(scroller, scrollStart);
 if (typeof requestAnimationFrame === 'function') {
  requestAnimationFrame(() => {
   restoreEventPage(scroller, scrollStart);
   requestAnimationFrame(release);
  });
 } else {
  release();
 }
};
$('unselect').onclick = () => {
 const search = $('search');
 if ([search, $('unselect')].includes(document.activeElement))
  $('showsearch').focus?.({ preventScroll: true });
 changeFilters('已清除事件和地点筛选', () => {
  runtime.activeCriteria = runtime.activeCriteria.filter((c) => c.kind === 'time');
  search.value = '';
 });
};
function motionTiming(element, token) {
 if (
  !element?.animate ||
  element.hidden ||
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
 )
  return null;
 const styles = getComputedStyle(element);
 const duration = parseFloat(styles.getPropertyValue(token));
 return duration > 0 ? { duration, easing: styles.getPropertyValue('--ease-out').trim() } : null;
}
function slideView(panel, offset, previous) {
 previous?.cancel();
 const timing = motionTiming(panel, '--motion-panel');
 if (!timing) return;
 return panel.animate(
  [
   { transform: 'translateX(' + offset + 'px)', opacity: 0.78 },
   { transform: 'translateX(0)', opacity: 1 },
  ],
  timing,
 );
}
function setupSlidingTabs(controls, onSelect) {
 const buttons = [...controls];
 const nav = buttons[0]?.parentElement;
 nav?.style.setProperty('--tab-count', String(buttons.length));
 const indicate = (index) => nav?.style.setProperty('--active-tab', String(index));
 let activeIndex = Math.max(
  0,
  buttons.findIndex((button) => button.classList.contains?.('active')),
 );
 let animation;
 buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === activeIndex)));
 indicate(activeIndex);
 buttons.forEach(
  (button, index) =>
   (button.onclick = () => {
    for (const item of buttons) toggleTimelineButton(item, item === button);
    indicate(index);
    const panel = onSelect(button, index);
    if (index !== activeIndex) animation = slideView(panel, Math.sign(index - activeIndex) * 10, animation);
    activeIndex = index;
   }),
 );
}
setupSlidingTabs(document.querySelectorAll('[data-panel]'), (button) => {
 tab = button.dataset.tab;
 renderRank();
 return $('drawer').querySelector('[data-content="rank"]');
});
setupSlidingTabs(document.querySelectorAll('[data-settings-panel]'), (button) => {
 activePanel = button.dataset.settingsPanel;
 const panels = [...$('settings-drawer').querySelectorAll('[data-content]')];
 for (const panel of panels) panel.hidden = panel.dataset.content !== activePanel;
 return panels.find((panel) => !panel.hidden);
});
try {
 const pref = JSON.parse(store.get(STORAGE_KEYS.eventColumns) || '{}');
 for (const key of Object.keys(eventColumns)) eventColumns[key] = pref[key] !== false;
} catch {}
for (const [id, key] of [
 ['showplaces', 'places'],
 ['showpeople', 'people'],
]) {
 const button = $(id);
 button.setAttribute('aria-pressed', String(eventColumns[key]));
 button.onclick = () => {
  eventColumns[key] = !eventColumns[key];
  button.setAttribute('aria-pressed', String(eventColumns[key]));
  try {
   store.set(STORAGE_KEYS.eventColumns, JSON.stringify(eventColumns));
  } catch {}
  renderEvents();
 };
}
const showSearchButton = $('showsearch');
function applySearchVisibility() {
 const collapsed = Boolean(collapsedSections.eventlist);
 const visible = !collapsed && searchOpen;
 $('event-filters').hidden = !visible;
 $('unselect').hidden = !runtime.activeCriteria.some((c) => c.kind !== 'time') && !$('search').value.trim();
 $('timeline-clear-dates').hidden = !runtime.activeCriteria.some((c) => c.kind === 'time');
 const button = $('showsearch');
 if (button) button.setAttribute('aria-pressed', String(searchOpen));
 syncSearchClear();
}
function focusSearch() {
 if (settingsOpen) settingsDrawer(false, false);
 if (rankDrawerOpen) drawer(false, false);
 setMobilePane('home');
 setSectionCollapsed('eventlist', false);
 searchOpen = true;
 applySearchVisibility();
 $('search').focus?.();
}
showSearchButton.onclick = () => {
 if (!searchOpen) return focusSearch();
 searchOpen = false;
 applySearchVisibility();
 showSearchButton.focus?.({ preventScroll: true });
};
applySearchVisibility();
const filterSummary = $('filter-summary');
if (filterSummary) {
 filterSummary.classList.add('filter-dock');
 if (typeof document.body.append === 'function') document.body.append(filterSummary);
}
function updatePlaceFilterDock() {
 const container = $('place-filter-chips');
 if (!container) return;
 const labels = new Map();
 for (const c of runtime.activeCriteria) {
  if (criterionGroup(c.kind) !== 'place') continue;
  const label = criterionDisplay(c).value;
  if (!label) continue;
  if (!labels.has(label)) labels.set(label, {});
  const entry = labels.get(label);
  (entry.criteria ??= new Set()).add(c.id);
 }
 const filterButton = $('places-filter');
 if (filterButton) {
  // 「全部范围」展示整份地点库，不受当前范围的地点筛选影响：标题旁的筛选提示与它的浮动说明
  // 一并隐藏；切回「当前范围」时按已启用的地点筛选恢复（updateFilterHint 会同步收起浮动层）。
  const allScope = $('places-scope')?.getAttribute('aria-pressed') === 'true';
  const names = allScope ? [] : [...labels.keys()];
  updateFilterHint('places-filter', names);
  filterButton.setAttribute('aria-label', names.length ? '地点筛选：' + names.join('、') : '查看地点筛选');
 }
 container.innerHTML = [...labels.keys()]
  .map((label) =>
   filterChip('data-place-filter-remove="' + E(label) + '"', '移除地点筛选：' + label, label, 'place'),
  )
  .join('');
 container.querySelectorAll('[data-place-filter-remove]').forEach((button) => {
  button.onclick = () => {
   const label = button.dataset.placeFilterRemove;
   const index = [...labels.keys()].indexOf(label);
   const { criteria } = labels.get(label);
   if (criteria) runtime.activeCriteria = runtime.activeCriteria.filter((c) => !criteria.has(c.id));
   refresh();
   fitPoints();
   const remaining = container.querySelectorAll('[data-place-filter-remove]');
   (remaining[index] || remaining[index - 1] || $('places-view') || $('collapse-places')).focus({
    preventScroll: true,
   });
  };
 });
 const hasEvent = Boolean($('activefilters')?.innerHTML);
 const hasDate = $('timeline-date-conditions') && !$('timeline-date-conditions').hidden;
 $('filter-summary').hidden = !labels.size && !hasEvent && !hasDate;
 if ($('filter-summary').hidden) setFilterDockExpanded(false);
 else updateFilterDockOverflow();
}
function updateFilterDockOverflow() {
 const summary = $('filter-summary');
 const expand = $('filter-dock-expand');
 const items = $('filter-dock-items');
 if (!summary || !expand || !items || typeof requestAnimationFrame !== 'function') return;
 requestAnimationFrame(() => {
  const expanded = summary.classList.contains('is-expanded');
  expand.hidden = summary.hidden || (!expanded && items.scrollWidth <= items.clientWidth + 2);
 });
}
let highlightedFilterGroup;
function setFilterDockExpanded(expanded) {
 $('filter-summary').classList.toggle('is-expanded', expanded);
 if (!expanded) highlightedFilterGroup = null;
 const button = $('filter-dock-expand');
 button.setAttribute('aria-expanded', String(expanded));
 button.setAttribute('aria-label', expanded ? '收起筛选' : '展开筛选');
 button.title = expanded ? '收起筛选' : '展开筛选';
 updateFilterDockOverflow();
}
$('filter-dock-expand').onclick = () => {
 setFilterDockExpanded(!$('filter-summary').classList.contains('is-expanded'));
};
globalThis.addEventListener?.('resize', updateFilterDockOverflow, { passive: true });
$('filter-dock-clear').onclick = () => {
 const restoreFocus = document.activeElement === $('filter-dock-clear');
 resetFilters();
 if (restoreFocus) {
  const id = document.body.dataset.mobilePane === 'places' ? 'collapse-places' : 'collapse-eventlist';
  $(id).focus?.({ preventScroll: true });
 }
};
function setupReference() {
 baseCoords = placeIndex(reference.places, normalizePlace);
 setPlaceResolver((name) => baseCoords.get(normalizePlace(name))?.location || name);
 cache.clear();
 rangeCache = null;
 historyCache = undefined;
 rangePlaceCache = undefined;
 libraryPlacesCache = null;
 wholeCalendarPlacesCache = null;
 runtime.timelineKey = '';
 activityCache = new WeakMap();
 $('referenceinfo').textContent = reference.places.length + '条';
 refreshAnnualData();
}
async function readConfigFiles() {
 const response = await fetch('api/config', { cache: 'no-store' });
 await requireSourceResponse(response);
 const data = await response.json();
 rules = data;
 configVersion = data.version;
 applyPartnerResolver();
}
function applyPartnerResolver() {
 const resolved = partnerResolveMap(rules.partnerAliases || {});
 setPartnerResolver((name) => resolved.get(name) || name);
 cache.clear();
 rangeCache = null;
 historyCache = undefined;
 rangePlaceCache = undefined;
 libraryPlacesCache = null;
 wholeCalendarPlacesCache = null;
 allCountedRowsCache = null;
 activityCache = new WeakMap();
 runtime.timelineKey = '';
 runtime.timelineYearsDirty = true;
 placeInsights?.invalidate();
 partnerDetailUi?.refresh?.();
 if (source.length && runtime.selectedRange?.length) {
  refresh();
  if (!$('places-body')?.hidden) placeInsights.render({ resultsOnly: true, preserveScroll: true });
 }
 refreshAnnualData();
}
async function persistPartnerAliases(next, { message = '同伴别名已保存', undo = null } = {}) {
 const normalized = normalizePartnerAliases(next);
 const previous = undo ? normalizePartnerAliases(undo) : null;
 const response = await fetch('api/config', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Atlas-Write': '1' },
  body: JSON.stringify({
   version: configVersion,
   blacklist: rules.blacklist || [],
   partnerAliases: normalized,
  }),
 });
 const data = await response.json();
 if (!response.ok) throw Error(data.error || '同伴别名保存失败');
 rules = data;
 configVersion = data.version;
 applyPartnerResolver();
 reportSource('blacklist');
 updateDataTimes(['blacklist']);
 if (message)
  toast.show(
   message,
   previous
    ? {
       undo: () => {
        void persistPartnerAliases(previous, { message: '已撤销同伴别名更改' }).catch((error) =>
         toast.show('撤销失败：' + error.message, { tone: 'error' }),
        );
       },
      }
    : undefined,
  );
 return data;
}
const blacklistUi = createBlacklist({
 $,
 E,
 entityIcon,
 emptyState,
 getRules: () => rules,
 setRules: (value) => {
  rules = value;
 },
 getConfigVersion: () => configVersion,
 setConfigVersion: (value) => {
  configVersion = value;
 },
 getMobileSource: () => mobileSource,
 pageSize: managementPageSize,
 refresh,
 reportSource,
 updateDataTimes,
 toast,
 invalidateTimelineKey: () => {
  runtime.timelineKey = '';
 },
});
const renderBlacklist = blacklistUi.renderBlacklist;
const timelineCore = createTimelineCore({
 $,
 getSource: () => source,
 getRules: () => rules,
 getCsvVersion: () => csvVersion,
 isTrip,
 applyRules,
 expand,
 getYearMin: () => yearMin,
 setYearMin: (value) => {
  yearMin = value;
 },
 getYearMax: () => yearMax,
 setYearMax: (value) => {
  yearMax = value;
 },
 getTimelineEvents: () => timelineEvents,
 setTimelineEvents: (value) => {
  timelineEvents = value;
 },
});
const ensureTimelineYears = () => timelineCore.ensureTimelineYears();
const timelineMonthBounds = () => timelineCore.timelineMonthBounds();
const ensureTimeline = () => timelineCore.ensureTimeline();
for (const id of countOptionIds)
 $(id).onchange = () => {
  try {
   store.set(
    STORAGE_KEYS.countOptions,
    JSON.stringify(Object.fromEntries(countOptionIds.map((id) => [id, $(id).checked]))),
   );
  } catch {}
  if (!source.length) return;
  if (id === 'split-trip-days') runtime.timelineYearsDirty = true;
  refresh({ timeline: id !== 'merge-same-day' });
 };
function heightPreference(id, { min, max, fallback, apply, limit }) {
 const input = $(id),
  label = $(id + '-label'),
  handle = $(id + '-handle'),
  key = STORAGE_KEYS.heightPrefix + id;
 let currentMin = min;
 let currentMax = max;
 const syncBounds = () => {
  currentMax = limit ? Math.min(max, limit()) : max;
  currentMin = Math.min(min, currentMax);
  input.min = String(currentMin);
  input.max = String(currentMax);
  handle.setAttribute('aria-valuemin', input.min);
  handle.setAttribute('aria-valuemax', input.max);
 };
 syncBounds();
 let stored = Number(store.get(key));
 if (!Number.isFinite(stored) || stored < min || stored > max) stored = 0;
 const update = (value, customized) => {
  value = Math.max(currentMin, Math.min(currentMax, value));
  input.value = String(value);
  label.textContent = value + ' px';
  handle.setAttribute('aria-valuenow', String(value));
  apply(value, customized);
 };
 update(stored || fallback(), Boolean(stored));
 input.oninput = () => update(Number(input.value), true);
 input.onchange = () => {
  stored = Number(input.value);
  store.set(key, String(stored));
 };
 setupPanelHeightHandle(handle, input);
 return () => {
  syncBounds();
  update(stored || fallback(), Boolean(stored));
 };
}
function setupPanelHeightHandle(handle, input) {
 let drag;
 const setValue = (value) => {
  const previous = input.value;
  input.value = String(value);
  if (input.value === previous) return false;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
 };
 const save = () => input.dispatchEvent(new Event('change', { bubbles: true }));
 handle.addEventListener('pointerdown', (event) => {
  if (drag || !event.isPrimary || event.button !== 0) return;
  drag = { id: event.pointerId, y: event.clientY, height: Number(input.value), changed: false };
  handle.focus({ preventScroll: true });
  handle.setPointerCapture(event.pointerId);
  document.body.classList.add('height-dragging');
  event.preventDefault();
 });
 globalThis.addEventListener?.('pointermove', (event) => {
  if (event.pointerId !== drag?.id) return;
  if (setValue(drag.height + event.clientY - drag.y)) drag.changed = true;
 });
 const stop = (event) => {
  if (event.pointerId !== drag?.id) return;
  if (drag.changed) save();
  drag = null;
  document.body.classList.remove('height-dragging');
 };
 globalThis.addEventListener?.('pointerup', stop);
 globalThis.addEventListener?.('pointercancel', stop);
 handle.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  const step = Number(input.step);
  if (setValue(Number(input.value) + (event.key === 'ArrowDown' ? step : -step))) save();
 });
}
let chartHeight;
heightPreference('timeline-height', {
 min: 110,
 max: 230,
 fallback: () => 150,
 apply(value) {
  chartHeight = value;
  document.body.style.setProperty('--preferred-timeline-chart-height', value + 'px');
 },
});
const chartHeightInput = $('timeline-height'),
 changeChartHeight = chartHeightInput.oninput;
chartHeightInput.oninput = () => {
 changeChartHeight();
 if (isFocusView()) renderFocusChart();
 else renderOverviewChart();
};
function mapHeightLimit() {
 if (typeof globalThis.innerHeight !== 'number') return 350;
 const top = document.querySelector('.app-toolbar')?.getBoundingClientRect().height || 50;
 const nav =
  document.querySelector('.mobile-nav[data-mobile-view="home"]')?.getBoundingClientRect().height || 0;
 return Math.max(70, Math.floor(((globalThis.innerHeight - top - nav) * 0.43) / 10) * 10);
}
function defaultMapHeight() {
 if (typeof matchMedia !== 'function') return 360;
 const viewport = window.innerHeight;
 const responsive = matchMedia('(max-width:650px)').matches
  ? Math.max(170, viewport * 0.32)
  : matchMedia('(max-width:1100px),(max-height:760px)').matches
    ? Math.max(200, viewport * 0.4)
    : Math.max(300, viewport * 0.58);
 return Math.max(170, Math.min(800, Math.round(responsive / 10) * 10));
}
const syncMapHeight = heightPreference('map-height', {
 min: 170,
 max: 800,
 limit: mapHeightLimit,
 fallback: defaultMapHeight,
 apply(value, customized) {
  document.body.style.setProperty('--map-height', customized ? value + 'px' : '');
  if (!observesMapSize && !$('map-body').hidden) map?.invalidateSize({ animate: false });
 },
});
globalThis.addEventListener?.('resize', syncMapHeight, { passive: true });
function timelineHintRows(total, matched, scoped) {
 return [
  ['hit', '筛选命中', matched],
  ['dates', '日期范围', scoped],
  ['total', '全部', total],
 ].filter(([, , count]) => count !== null && count !== undefined);
}
function hintLabel(label, total, matched, scoped) {
 return (
  label +
  '，' +
  timelineHintRows(total, matched, scoped)
   .map(([, name, count]) => name + ' ' + count + '条')
   .join('，')
 );
}
function timelineHintAttributes(label, total, matched, scoped) {
 return (
  'data-timeline-hint="' +
  E(label) +
  '" data-hint-hit="' +
  (matched ?? '') +
  '" data-hint-dates="' +
  (scoped ?? '') +
  '" aria-label="' +
  E(hintLabel(label, total, matched, scoped)) +
  '"'
 );
}
function timelineBar({ total, inRange, scoped, matched, peak, label, shortLabel }) {
 // The filter chart reserves room for labels that can move above the tallest bar.
 const plot = Math.max(
  1,
  frequencyBars.clientHeight ? frequencyBars.clientHeight - 28 : chartHeight - (label ? 46 : 54),
 );
 const range = barHeights(total, inRange, peak, plot),
  dates = barHeights(total, scoped ?? 0, peak, plot),
  hit = barHeights(total, matched ?? 0, peak, plot);
 const distinctDate = scoped !== total && scoped !== matched;
 const layout = timelineCountLayout(range.total, distinctDate ? dates.matched : 0, hit.matched);
 const count = (value, className, position) =>
  position
   ? '<span class="bar-number ' +
     className +
     (position.inside ? ' inside' : '') +
     '" style="--count-digits:' +
     String(value).length +
     ';bottom:' +
     position.bottom +
     'px" aria-hidden="true">' +
     value +
     '</span>'
   : '';
 return (
  '<span class="bar-stack" style="height:' +
  range.total +
  'px;--range-height:' +
  range.matched +
  'px;--scoped-height:' +
  dates.matched +
  'px;--matched-height:' +
  hit.matched +
  'px">' +
  '<i class="bar-original"></i><i class="bar-range"></i>' +
  (scoped === null ? '' : '<i class="bar-scoped"></i>') +
  (matched === null ? '' : '<i class="bar-matched"></i>') +
  (total
   ? count(total, 'barcount', layout.total) +
     count(scoped, 'bar-date-count', layout.dated) +
     count(matched, 'bar-match-count', layout.hit)
   : '') +
  '</span>' +
  (label
   ? '<span class="bar-label"><span class="year-full">' +
     label +
     '</span><span class="year-short" aria-hidden="true">' +
     shortLabel +
     '</span></span>'
   : '')
 );
}
const overviewBars = $('yearbars');
const dayGrid = $('timeline-day-grid');
const overviewPeriod = $('overview-period');
const monthAxis = $('timeline-month-axis');
let focusedOverviewDay = '';
let pickedPeriod = null;
const dayHeatmap = createDayHeatmap({
 $,
 getTimelineEvents: () => timelineEvents,
 getYearBounds: () => ({ yearMin, yearMax }),
 getFilteredView: () => runtime.filteredView,
 getEventRows: () => runtime.eventRows,
 getSelectedRange: () => runtime.selectedRange,
 getFocusedDay: () => focusedOverviewDay,
 setFocusedDay: (value) => {
  focusedOverviewDay = value;
 },
 dayGrid,
 timelineHintAttributes,
 hintLabel,
 hideFloatingHint,
 getHintOwner: () => hintOwner,
 dateInputValue,
});
const renderDailyOverview = () => {
 dayHeatmap.renderDailyOverview();
 if (!$('heat-day').hidden) inspectDay(dayGrid.querySelector('[data-picked-day]'));
};
const overviewChartUi = createOverviewChart({
 $,
 getFilteredView: () => runtime.filteredView,
 isFocus: () => isFocusView(),
 ensureTimeline,
 timelineMonthBounds,
 getSelectedRange: () => runtime.selectedRange,
 getTimelineEvents: () => timelineEvents,
 overviewBars,
 timelineHintAttributes,
 timelineBar,
 hideFloatingHint,
 getHintOwner: () => hintOwner,
 renderDailyOverview,
 getOverviewUnit: () => runtime.overviewUnit,
});
const renderOverviewChart = () => {
 if (!overviewPeriod.hidden) inspectPeriod(null);
 overviewChartUi.renderOverviewChart();
};
const fitOverviewChart = () => {
 overviewChartUi.fitOverviewChart();
 if (!pickedPeriod) return;
 const container = pickedPeriod.kind === 'month' ? overviewBars : monthAxis;
 const selector =
  pickedPeriod.kind === 'month'
   ? '[data-period="' + pickedPeriod.value + '"]'
   : '[data-axis-year="' + pickedPeriod.value + '"]';
 const next = container.querySelector(selector);
 if (!next) inspectPeriod(null);
 else if (next !== pickedPeriod.element) inspectPeriod(next);
};
if (typeof ResizeObserver === 'function') new ResizeObserver(fitOverviewChart).observe(overviewBars);
function setTimeRange(start, end) {
 runtime.selectedRange = normalizeDateRange([start, end]);
 refresh();
}
const timeModes = ['overview', 'heatmap', 'focus'];
function setTimeMode(mode) {
 if (runtime.timeMode === mode) return;
 inspectPeriod(null);
 if (hintOwner?.dataset.timelineHint) hideFloatingHint();
 runtime.timeMode = mode;
 runtime.overviewUnit = mode === 'heatmap' ? 'day' : 'month';
 const focus = isFocusView();
 $('timeline-chart').hidden = focus;
 $('timeline-focus').hidden = !focus;
 $('focus-tools').hidden = !focus;
 for (const value of timeModes) toggleTimelineButton($('timeline-mode-' + value), mode === value);
 $('timeline-mode').style.setProperty('--active-tab', String(timeModes.indexOf(mode)));
 refresh();
 scheduleSectionTools();
}
for (const mode of timeModes) $('timeline-mode-' + mode).onclick = () => setTimeMode(mode);
$('timeline-recent').onclick = () => {
 if (!source.length) return;
 fillRangeFields(recentTimeRange());
};
$('timeline-all').onclick = () => {
 if (!source.length) return;
 ensureTimeline();
 if (!timelineEvents.length) return;
 let first = Infinity,
  last = -Infinity;
 for (const event of timelineEvents) {
  first = Math.min(first, +event.start);
  last = Math.max(last, event.end > event.start ? +event.end - 1 : +event.start);
 }
 fillRangeFields([dateInputValue(new Date(first)), dateInputValue(new Date(Math.max(last, Date.now())))]);
};
let sectionLayoutPending = false;
function setSectionTitle(id, text) {
 const element = $(id);
 if (element.textContent === text) return;
 element.textContent = text;
 scheduleSectionTools();
}
function scheduleSectionTools() {
 if (typeof requestAnimationFrame !== 'function') {
  fitSectionTools();
  return;
 }
 if (sectionLayoutPending) return;
 sectionLayoutPending = true;
 requestAnimationFrame(() => {
  sectionLayoutPending = false;
  fitSectionTools();
 });
}
const eventPanel = document.querySelector('.home-overview > .events');
function fitSectionTools() {
 updateToolbarHeight();
 if (eventPanel) {
  eventPanel.parentElement.classList.toggle(
   'compact-paired-actions',
   eventPanel.clientWidth <= 590 || globalThis.innerWidth <= 650,
  );
 }
 for (const id of ['timeline-header', 'map-header']) {
  const header = $(id),
   title = header.querySelector('.header-title'),
   tools = header.querySelector('.header-tools');
  if (!title || !tools || tools.hidden) continue;
  const style = getComputedStyle(header);
  const available =
   header.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const remaining = available - title.getBoundingClientRect().width - parseFloat(style.columnGap);
  if (id === 'timeline-header') {
   if (globalThis.innerWidth <= 650) {
    header.classList.remove('tools-on-next-line');
    delete header.dataset.toolSize;
    continue;
   }
   header.classList.remove('tools-on-next-line');
   header.classList.add('measuring-tools');
   delete header.dataset.toolSize;
   const modeWidth = $('timeline-mode').getBoundingClientRect().width;
   const fitsBesideTitle =
    tools.getBoundingClientRect().width <= remaining - modeWidth - parseFloat(style.columnGap);
   if (!fitsBesideTitle && tools.getBoundingClientRect().width > available) {
    header.dataset.toolSize = 'icons';
    if (tools.getBoundingClientRect().width > available) header.dataset.toolSize = 'compact';
   }
   header.classList.remove('measuring-tools');
   header.classList.toggle('tools-on-next-line', !fitsBesideTitle);
  } else {
   header.classList.remove('compact-tools');
   header.classList.toggle('compact-tools', tools.getBoundingClientRect().width > remaining + 0.5);
  }
 }
}
if (typeof ResizeObserver === 'function') {
 const widths = new Map();
 const observer = new ResizeObserver((entries) => {
  if (entries.every((entry) => widths.get(entry.target) === entry.contentRect.width)) return;
  for (const { target, contentRect } of entries) widths.set(target, contentRect.width);
  scheduleSectionTools();
 });
 for (const id of ['timeline-header', 'map-header']) observer.observe($(id));
 if (eventPanel) observer.observe(eventPanel);
}

const floatingHint = $('floating-hint');
let hintOwner,
 hintLocked = false,
 hintTimer;
function hideFloatingHint() {
 clearTimeout(hintTimer);
 hintOwner?.removeAttribute?.('aria-describedby');
 hintOwner?.removeAttribute?.('data-timeline-peek');
 hintOwner = null;
 hintLocked = false;
 floatingHint.removeAttribute?.('data-timeline');
 floatingHint.removeAttribute?.('data-glide');
 floatingHint.hidden = true;
}
function showFloatingHint(owner, label, locked = false) {
 hideFloatingHint();
 hintOwner = owner;
 hintLocked = locked;
 floatingHint.textContent = label;
 floatingHint.hidden = false;
 positionHint(floatingHint, owner.getBoundingClientRect(), { gap: locked ? 18 : 8 });
 owner.setAttribute('aria-describedby', 'floating-hint');
}
function showTimelineHint(owner, locked = false, glide = false, touch) {
 const previous = hintOwner;
 const { timelineHint, total, hintHit, hintDates } = owner.dataset;
 const followsColumn =
  glide &&
  !floatingHint.hidden &&
  previous?.dataset.timelineHint &&
  previous.parentElement === owner.parentElement;
 if (followsColumn) previous.removeAttribute('data-timeline-peek');
 else hideFloatingHint();
 hintOwner = owner;
 hintLocked = locked;
 owner.setAttribute('data-timeline-peek', '');
 floatingHint.setAttribute('data-timeline', '');
 if (followsColumn) floatingHint.setAttribute('data-glide', '');
 const rows = timelineHintRows(total, hintHit || null, hintDates || null);
 floatingHint.innerHTML =
  '<strong class="timeline-hint-title">' +
  E(timelineHint) +
  '</strong>' +
  rows
   .map(
    ([key, name, count]) =>
     '<span class="timeline-hint-row" data-count="' +
     key +
     '"><span>' +
     name +
     '</span><b>' +
     E(count) +
     '</b></span>',
   )
   .join('');
 floatingHint.hidden = false;
 const followsFinger = locked && touch && overviewBars.contains(owner);
 const anchor = followsFinger ? pointerAnchor(touch.clientX, touch.clientY) : owner.getBoundingClientRect();
 const stackTop = owner.querySelector('.bar-stack')?.getBoundingClientRect().top ?? anchor.top;
 positionHint(floatingHint, anchor, {
  sides: followsFinger
   ? ['right', 'left', 'top', 'bottom']
   : locked
     ? ['top', 'right', 'left', 'bottom']
     : ['right', 'left', 'top', 'bottom'],
  gap: locked ? 18 : 8,
  sideTop: followsFinger ? touch.clientY - 44 : stackTop - 8,
  glide: true,
 });
}
function updateFilterHint(id, values) {
 const indicator = $(id),
  description = values.join(' | ');
 if (hintOwner === indicator && indicator.dataset.hint !== description) hideFloatingHint();
 indicator.dataset.hint = description;
 indicator.hidden = !description;
}
const filterDockGroups = {
 'timeline-range-indicator': 'timeline-date-conditions',
 'event-filter-indicator': 'activefilters',
 'places-filter': 'place-filter-chips',
};
for (const indicator of [
 ...Object.keys(filterDockGroups).map($),
 ...document.querySelectorAll('[data-help-id]'),
]) {
 let touchGesture,
  longPressed = false;
 const clearTouch = () => {
  clearTimeout(touchGesture?.timer);
  touchGesture = null;
 };
 const show = (locked) => {
  const label = indicator.dataset.helpId ? $(indicator.dataset.helpId).textContent : indicator.dataset.hint;
  if (label) showFloatingHint(indicator, label, locked);
 };
 indicator.addEventListener('focusin', () => {
  if (indicator.matches(':focus-visible')) show(false);
 });
 indicator.onpointerenter = (event) => {
  if (event.pointerType === 'mouse') show(false);
 };
 indicator.onpointerleave = () => {
  if (hintOwner === indicator && !hintLocked) hideFloatingHint();
 };
 indicator.onblur = () => {
  if (hintOwner === indicator) hideFloatingHint();
 };
 indicator.onpointerdown = (event) => {
  clearTouch();
  longPressed = false;
  if (event.pointerType !== 'touch') return;
  touchGesture = {
   x: event.clientX,
   y: event.clientY,
   timer: setTimeout(() => {
    longPressed = true;
    show(true);
   }, 430),
  };
 };
 indicator.onpointermove = (event) => {
  if (touchGesture && Math.hypot(event.clientX - touchGesture.x, event.clientY - touchGesture.y) > 6)
   clearTouch();
 };
 indicator.onpointerup = clearTouch;
 indicator.onpointercancel = () => {
  clearTouch();
  if (hintOwner === indicator) hideFloatingHint();
 };
 indicator.oncontextmenu = (event) => {
  if (touchGesture || longPressed) event.preventDefault();
 };
 indicator.onclick = () => {
  if (longPressed) {
   longPressed = false;
   return;
  }
  const group = filterDockGroups[indicator.id];
  if (group && !$('filter-summary').hidden) {
   hideFloatingHint();
   const dock = $('filter-summary');
   const items = $('filter-dock-items');
   const wasExpanded = dock.classList.contains('is-expanded');
   const overflow = items.scrollWidth > items.clientWidth + 2;
   const expand = (wasExpanded || overflow) && (!wasExpanded || highlightedFilterGroup !== group);
   if (highlightedFilterGroup)
    for (const chip of $(highlightedFilterGroup).querySelectorAll('button'))
     chip.classList.remove('filter-recent');
   const sameGroup = highlightedFilterGroup === group;
   setFilterDockExpanded(expand);
   if (!wasExpanded || !sameGroup) {
    highlightedFilterGroup = group;
    revealFilterChips([...$(group).querySelectorAll('button')]);
   }
   return;
  }
  if (hintOwner === indicator && hintLocked) hideFloatingHint();
  else show(true);
 };
}
document.addEventListener?.(
 'pointerdown',
 (event) => {
  if (hintOwner && !hintOwner.contains(event.target)) hideFloatingHint();
 },
 true,
);
document.addEventListener?.(
 'scroll',
 (event) => {
  if (event.target === dayGrid && hintOwner === document.activeElement && hintOwner?.dataset.day) {
   const { left, right } = hintOwner.getBoundingClientRect(),
    bounds = dayGrid.getBoundingClientRect();
   if (left >= bounds.left && right <= bounds.right) showTimelineHint(hintOwner);
   else hideFloatingHint();
  } else hideFloatingHint();
 },
 { capture: true, passive: true },
);
globalThis.addEventListener?.('resize', hideFloatingHint, { passive: true });
document.addEventListener?.(
 'keydown',
 (event) => {
  if (
   event.key === 'Escape' &&
   hintOwner &&
   !(!$('heat-day').hidden && $('timeline-day-chart').contains(event.target)) &&
   overviewPeriod.hidden
  ) {
   hideFloatingHint();
   event.stopImmediatePropagation();
  }
 },
 true,
);

function enableTimelineHold(chart) {
 let gesture, handled;
 const stop = () => {
  clearTimeout(gesture?.timer);
  gesture = null;
 };
 chart.addEventListener(
  'pointerdown',
  (event) => {
   stop();
   handled = null;
   if (event.pointerType !== 'touch' || !event.isPrimary || !matchMedia('(orientation: portrait)').matches)
    return;
   const bar = event.target.closest('.year-bar');
   if (!bar) return;
   gesture = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    timer: setTimeout(() => {
     if (!bar.isConnected) return;
     handled = event.pointerId;
     showTimelineHint(bar);
     hintTimer = setTimeout(hideFloatingHint, 2000);
    }, 460),
   };
  },
  true,
 );
 chart.addEventListener(
  'pointermove',
  (event) => {
   if (gesture?.id !== event.pointerId) return;
   if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 5) return;
   stop();
   handled = null;
   hideFloatingHint();
  },
  true,
 );
 chart.addEventListener('pointerup', stop, true);
 chart.addEventListener(
  'pointercancel',
  () => {
   stop();
   handled = null;
   hideFloatingHint();
  },
  true,
 );
 chart.addEventListener(
  'click',
  (event) => {
   if (handled == null || event.detail === 0) return;
   event.preventDefault();
   event.stopPropagation();
  },
  true,
 );
 chart.addEventListener('contextmenu', (event) => {
  if (gesture || handled != null) event.preventDefault();
 });
}
function enableOverviewCountTap(chart, selector, scrub = false) {
 let tap;
 const moved = (event) => Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8;
 chart.addEventListener('pointerdown', (event) => {
  const item = event.target.closest(selector);
  tap =
   event.pointerType === 'touch' && event.isPrimary && item
    ? { item, id: event.pointerId, x: event.clientX, y: event.clientY }
    : null;
 });
 chart.addEventListener('pointermove', (event) => {
  if (tap?.id !== event.pointerId) return;
  if (!tap.scrubbing) {
   if (!moved(event)) return;
   const horizontal = Math.abs(event.clientX - tap.x) > Math.abs(event.clientY - tap.y);
   if (!scrub || horizontal !== (scrub === 'horizontal')) {
    tap = null;
    return;
   }
   tap.scrubbing = true;
  }
  const item = document.elementFromPoint(event.clientX, event.clientY)?.closest(selector);
  if (item && chart.contains(item) && (item !== hintOwner || chart === overviewBars))
   showTimelineHint(item, true, true, event);
 });
 chart.addEventListener('pointercancel', () => {
  if (tap?.scrubbing && hintOwner && chart.contains(hintOwner)) hideFloatingHint();
  tap = null;
 });
 chart.addEventListener('pointerup', (event) => {
  if (!tap || tap.id !== event.pointerId) return;
  const { item, scrubbing } = tap,
   stationary = !moved(event);
  tap = null;
  if (chart === dayGrid && (scrubbing || stationary))
   inspectDay(scrubbing ? document.elementFromPoint(event.clientX, event.clientY)?.closest(selector) : item);
  if (!stationary || scrubbing) return;
  if (hintOwner === item) hideFloatingHint();
  else showTimelineHint(item, true, false, event);
 });
}
enableOverviewCountTap(dayGrid, '.timeline-day-cell', 'vertical');
for (const chart of [overviewBars, frequencyBars, dayGrid]) {
 chart.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || event.buttons) return;
  const item = event.target.closest('[data-timeline-hint]');
  if (item && item !== hintOwner) showTimelineHint(item, false, chart !== dayGrid);
  else if (!item && hintOwner && chart.contains(hintOwner) && !hintLocked) hideFloatingHint();
 });
 chart.addEventListener('pointerleave', () => {
  if (hintOwner && chart.contains(hintOwner) && !hintLocked) hideFloatingHint();
 });
 chart.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && hintOwner && chart.contains(hintOwner)) hideFloatingHint();
 });
 chart.addEventListener('focusin', (event) => {
  if (event.target.dataset.timelineHint && event.target.matches(':focus-visible'))
   showTimelineHint(event.target);
 });
 chart.addEventListener('focusout', (event) => {
  if (hintOwner === event.target) hideFloatingHint();
 });
}
dayGrid.addEventListener('focusin', (event) => {
 const cell = event.target.closest('.timeline-day-cell');
 if (!cell) return;
 const previous = dayGrid.querySelector('[tabindex="0"]');
 if (previous && previous !== cell) previous.tabIndex = -1;
 cell.tabIndex = 0;
 focusedOverviewDay = cell.dataset.day;
});
function inspectDay(cell) {
 const strip = $('heat-day');
 const previous = dayGrid.querySelector('[data-picked-day]');
 if (previous && previous !== cell) previous.removeAttribute('data-picked-day');
 strip.hidden = !cell;
 if (!cell) return;
 cell.setAttribute('data-picked-day', '');
 const value = cell.dataset.day;
 const sibling = (offset) => {
  const date = new Date(value + 'T00:00:00');
  date.setDate(date.getDate() + offset);
  return dayGrid.querySelector('[data-day="' + dateInputValue(date) + '"]');
 };
 $('heat-current').textContent = value.replaceAll('-', '/') + ' · ' + cell.dataset.total + '件';
 for (const [id, offset] of [
  ['heat-back', -1],
  ['heat-next', 1],
 ]) {
  const target = sibling(offset);
  $(id).disabled = !target;
  $(id).onclick = () => {
   target.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'instant' });
   inspectDay(target);
   if ($(id).disabled) $('heat-view').focus({ preventScroll: true });
  };
 }
 $('heat-view').onclick = () => {
  inspectDay(null);
  hideFloatingHint();
  viewInsightDay(value);
 };
 $('heat-close').onclick = () => {
  inspectDay(null);
  cell.focus({ preventScroll: true });
  hideFloatingHint();
 };
}
function overviewPeriodLabel(kind, value) {
 if (kind === 'year') return value + '年';
 const month = (value % 12) + 1;
 return Math.floor(value / 12) + '/' + String(month).padStart(2, '0');
}
function overviewPeriodRange(kind, value) {
 if (kind === 'year') return [value + '-01-01', value + '-12-31'];
 const year = Math.floor(value / 12),
  month = (value % 12) + 1,
  last = new Date(year, month, 0).getDate(),
  prefix = year + '-' + String(month).padStart(2, '0');
 return [prefix + '-01', prefix + '-' + String(last).padStart(2, '0')];
}
function inspectPeriod(element) {
 const previous = document.querySelector('[data-picked-period]');
 if (previous && previous !== element) previous.removeAttribute('data-picked-period');
 overviewPeriod.hidden = !element;
 if (!element) {
  pickedPeriod = null;
  return;
 }
 const kind = element.hasAttribute('data-period') ? 'month' : 'year',
  value = Number(kind === 'month' ? element.dataset.period : element.dataset.axisYear),
  total = Number(kind === 'month' ? element.dataset.total : element.dataset.yearTotal) || 0;
 element.setAttribute('data-picked-period', String(value));
 pickedPeriod = { kind, value, element };
 $('overview-current').textContent = overviewPeriodLabel(kind, value) + ' · ' + total + '件';
 $('overview-view').textContent = kind === 'year' ? '查看当年' : '查看当月';
 $('overview-view').setAttribute('aria-label', '查看' + overviewPeriodLabel(kind, value));
 const items =
  kind === 'month'
   ? [...overviewBars.querySelectorAll('[data-period]')]
   : [...monthAxis.querySelectorAll('[data-axis-year]')];
 const index = items.indexOf(element),
  prev = index > 0 ? items[index - 1] : null,
  next = index >= 0 && index < items.length - 1 ? items[index + 1] : null;
 $('overview-back').disabled = !prev;
 $('overview-next').disabled = !next;
 $('overview-back').setAttribute('aria-label', kind === 'year' ? '上一年' : '上一个月');
 $('overview-next').setAttribute('aria-label', kind === 'year' ? '下一年' : '下一个月');
 $('overview-back').onclick = () => {
  if (!prev) return;
  prev.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  inspectPeriod(prev);
  if ($('overview-back').disabled) $('overview-view').focus({ preventScroll: true });
 };
 $('overview-next').onclick = () => {
  if (!next) return;
  next.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  inspectPeriod(next);
  if ($('overview-next').disabled) $('overview-view').focus({ preventScroll: true });
 };
 $('overview-view').onclick = () => {
  const [start, end] = overviewPeriodRange(kind, value);
  inspectPeriod(null);
  hideFloatingHint();
  setSectionCollapsed('eventlist', false);
  if (kind === 'month') {
   runtime.activeCriteria = runtime.activeCriteria.filter(
    (c) => c.kind !== 'time' || !['year', 'month'].includes(c.scope),
   );
   runtime.activeCriteria.push(
    { ...dateCriterion('year', Math.floor(value / 12)), overviewMonth: value },
    { ...dateCriterion('month', (value % 12) + 1), overviewMonth: value },
   );
   refresh();
  } else {
   runtime.activeCriteria = runtime.activeCriteria.filter((c) => !c.overviewMonth);
   setTimeRange(start, end);
  }
  $('eventlist-body').scrollTop = 0;
  $('collapse-eventlist').focus?.({ preventScroll: true });
  setTimeout(() => $('events')?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() }), 80);
 };
 $('overview-close').onclick = () => {
  const target = pickedPeriod?.element;
  inspectPeriod(null);
  hideFloatingHint();
  target?.focus?.({ preventScroll: true });
 };
}
function bindOverviewPeriod(container, kind) {
 const selector = kind === 'month' ? '[data-period]' : '[data-axis-year]';
 let gesture = null,
  suppressClick = false;
 const itemOf = (target) => target?.closest?.(selector) || null;
 const scrollableOverview = () => Boolean($('timeline-track').classList?.contains?.('is-scrollable'));
 container.addEventListener('pointerdown', (event) => {
  suppressClick = false;
  if (!event.isPrimary || event.button !== 0) return;
  const item = itemOf(event.target);
  gesture = item
   ? { id: event.pointerId, item, x: event.clientX, y: event.clientY, type: event.pointerType }
   : null;
 });
 container.addEventListener('pointermove', (event) => {
  if (!gesture || gesture.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x,
   dy = event.clientY - gesture.y;
  if (Math.hypot(dx, dy) <= 8) return;
  gesture.moved = true;
  if (gesture.type !== 'touch' || kind !== 'month') return;
  if (scrollableOverview()) {
   if (gesture.scrubbed) hideFloatingHint();
   return;
  }
  if (Math.abs(dx) <= Math.abs(dy)) return;
  gesture.scrubbed = true;
  const hit = itemOf(document.elementFromPoint(event.clientX, event.clientY));
  if (hit && container.contains(hit)) showTimelineHint(hit, true, true, event);
 });
 const finish = (event, cancelled) => {
  if (!gesture || gesture.id !== event.pointerId) return;
  const current = gesture;
  gesture = null;
  suppressClick = true;
  if (current.scrubbed) hideFloatingHint();
  if (cancelled || current.moved || current.scrubbed) return;
  hideFloatingHint();
  inspectPeriod(current.item);
 };
 container.addEventListener('pointerup', (event) => finish(event, false));
 container.addEventListener('pointercancel', (event) => finish(event, true));
 container.addEventListener('click', (event) => {
  if (suppressClick) {
   suppressClick = false;
   event.preventDefault();
   event.stopPropagation();
   return;
  }
  const item = itemOf(event.target);
  if (item) inspectPeriod(item);
 });
 container.addEventListener('keydown', (event) => {
  const item = itemOf(event.target);
  if (!item || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  inspectPeriod(item);
  hideFloatingHint();
  $('overview-view').focus({ preventScroll: true });
 });
}
bindOverviewPeriod(overviewBars, 'month');
bindOverviewPeriod(monthAxis, 'year');
$('timeline-chart').addEventListener?.('keydown', (event) => {
 if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
 if (event.key === 'Escape' && !overviewPeriod.hidden) {
  event.preventDefault();
  $('overview-close').click();
 }
});
$('timeline-day-chart').addEventListener('keydown', (event) => {
 if (event.key === 'Escape' && !$('heat-day').hidden) {
  event.preventDefault();
  $('heat-close').click();
 }
});
dayGrid.addEventListener('click', (event) => {
 const cell = event.target.closest('.timeline-day-cell');
 if (cell) inspectDay(cell);
});
dayGrid.addEventListener('keydown', (event) => {
 const cell = event.target.closest('.timeline-day-cell');
 if (!cell || event.altKey || event.ctrlKey || event.metaKey) return;
 if (event.key === 'Enter' || event.key === ' ') {
  event.preventDefault();
  inspectDay(cell);
  hideFloatingHint();
  $('heat-view').focus();
  return;
 }
 const [year, month, day] = cell.dataset.day.split('-').map(Number);
 const offsets = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
 const offset = offsets[event.key];
 if (!offset) return;
 event.preventDefault();
 const [months, days] = offset;
 const monthEnd = new Date(year, month + months, 0).getDate();
 const nextDay = dateInputValue(new Date(year, month - 1 + months, Math.min(day, monthEnd) + days));
 const next = dayGrid.querySelector('[data-day="' + nextDay + '"]');
 if (!next) return;
 next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
 next.focus({ preventScroll: true });
 if (!$('heat-day').hidden) inspectDay(next);
});
enableTimelineHold(frequencyBars);

let frequencyGesture,
 blockFrequencyClick = false;
function frequencyIndexAt(x, bars) {
 const rect = frequencyBars.getBoundingClientRect();
 const hit = document.elementFromPoint(x, rect.top + rect.height / 2)?.closest('[data-frequency-bucket]');
 const index = bars.indexOf(hit);
 if (index >= 0) return index;
 return Math.max(0, Math.min(bars.length - 1, Math.floor(((x - rect.left) / rect.width) * bars.length)));
}
function resetFrequencyGesture() {
 if (!frequencyGesture) return;
 for (const bar of frequencyGesture.bars) bar.classList.remove('frequency-preview');
 frequencyGesture = null;
}
frequencyBars.onpointerdown = (event) => {
 if (!event.isPrimary || event.button !== 0) return;
 blockFrequencyClick = false;
 const button = event.target.closest('[data-frequency-bucket]');
 if (!button) return;
 const bars = [...frequencyBars.querySelectorAll('[data-frequency-bucket]')];
 const start = bars.indexOf(button);
 if (start < 0) return;
 frequencyGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, bars, start, dragged: false };
};
frequencyBars.onpointermove = (event) => {
 const gesture = frequencyGesture;
 if (!gesture || event.pointerId !== gesture.id) return;
 if (!gesture.dragged) {
  const dx = Math.abs(event.clientX - gesture.x),
   dy = Math.abs(event.clientY - gesture.y);
  if (dx < 5 || dx < dy) return;
  gesture.dragged = true;
  frequencyBars.setPointerCapture(event.pointerId);
 }
 const end = frequencyIndexAt(event.clientX, gesture.bars);
 for (const [index, bar] of gesture.bars.entries())
  bar.classList.toggle(
   'frequency-preview',
   index >= Math.min(gesture.start, end) && index <= Math.max(gesture.start, end),
  );
};
frequencyBars.onpointerup = (event) => {
 const gesture = frequencyGesture;
 if (!gesture || event.pointerId !== gesture.id) return;
 resetFrequencyGesture();
 if (!gesture.dragged) return;
 blockFrequencyClick = true;
 const end = frequencyIndexAt(event.clientX, gesture.bars);
 const ids = new Set(runtime.activeCriteria.map((item) => item.id));
 const additions = gesture.bars
  .slice(Math.min(gesture.start, end), Math.max(gesture.start, end) + 1)
  .map((bar) => dateCriterion(getFocusUnit(), Number(bar.dataset.frequencyBucket)))
  .filter((item) => !ids.has(item.id));
 if (additions.length) {
  runtime.activeCriteria.push(...additions);
  refresh();
  fitPoints();
 }
};
frequencyBars.onpointercancel = resetFrequencyGesture;
frequencyBars.onlostpointercapture = (event) => {
 if (event.target === frequencyBars) resetFrequencyGesture();
};
frequencyBars.addEventListener(
 'click',
 (event) => {
  if (!blockFrequencyClick || event.detail === 0) return;
  blockFrequencyClick = false;
  event.preventDefault();
  event.stopPropagation();
 },
 true,
);

function inferRegion(lat, lon, provinceCode) {
 const contains = (f) => containsPoint(geometryPolygons(f.geometry), lon, lat);
 const province = provinceCode
  ? mapRegionFeatures('province').get('cn:' + provinceCode)
  : runtime.china?.features.find(contains);
 if (province) {
  const p = province.properties;
  if (cityProvince(p.name) && !municipality(p.name)) return adminIndex.fromCode(p.adcode);
  const city = runtime.cityBoundaries?.features.find((f) => f.properties.province === p.name && contains(f));
  const region = adminIndex.fromCode(city?.properties.adcode || p.adcode);
  return region || { country: '中国', province: p.name, city: city?.properties.name || '' };
 }
 if (!runtime.world) return {};
 const f = runtime.world.features.find(contains);
 if (f) {
  return { country: zhCountry(f.properties) };
 }
 return {};
}

function toWgs(lat, lon, datum) {
 if (datum === 'bd09') {
  const x = lon - 0.0065,
   y = lat - 0.006,
   z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin((y * Math.PI * 3000) / 180),
   theta = Math.atan2(y, x) - 0.000003 * Math.cos((x * Math.PI * 3000) / 180);
  lat = z * Math.sin(theta);
  lon = z * Math.cos(theta);
  datum = 'gcj02';
 }
 return datum === 'gcj02' && isMainland(lat, lon) ? gcjToWgs(lat, lon) : [lat, lon];
}
function wgsToGcj(lat, lon) {
 const [wgsLat, wgsLon] = gcjToWgs(lat, lon);
 return [lat * 2 - wgsLat, lon * 2 - wgsLon];
}
let activePlaceBasemap,
 activePlaceNightMode,
 darkTilesFailed = false;
function placeProviderKey() {
 const key = runtime.nightMode ? nightPlaceProvider : dayPlaceProvider;
 return key === 'mella' && darkTilesFailed
  ? dayPlaceProvider === 'mella'
    ? 'qh360'
    : dayPlaceProvider
  : key;
}
const preferredPlaceBasemap = () => placeBasemaps[placeProviderKey()];
function renderMapCredit(provider = preferredPlaceBasemap()) {
 const target = $('map-credit-basemap');
 if (!target) return;
 const credit = provider?.options?.attribution || E(provider?.exportCredit || provider?.label || '');
 target.innerHTML =
  '底图：' +
  credit +
  ' · <a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>';
}
renderMapCredit();
function displayPoint(lat, lon) {
 return mapLevel() === 'place' && activePlaceBasemap?.gcj02 && isMainland(lat, lon)
  ? wgsToGcj(lat, lon)
  : [lat, lon];
}
let placeTileFailed = false;
function syncPlaceMapFeedback() {
 const hasPoints = runtime.points.some(validCoord);
 $('map-empty').hidden = hasPoints;
 $('map-tiles-feedback').hidden = mapLevel() !== 'place' || !placeTileFailed || $('map-body').hidden;
 const status = $('map-tiles-feedback').querySelector?.('[role="status"]');
 if (status && status.textContent !== '底图未载入') status.textContent = '底图未载入';
}
globalThis.addEventListener?.('online', () => {
 if (placeTileFailed && map && mapLevel() === 'place') setProvider();
});
$('map-tiles-retry').onclick = () => setProvider();
$('map-tiles-change').onclick = () => {
 placeToggles.open = true;
 $('provider').focus();
};
function setProvider(redraw = true) {
 if (!map) return;
 placeTileFailed = false;
 $('map-tiles-feedback').hidden = true;
 const provider = preferredPlaceBasemap(),
  previous = tiles && map.hasLayer(tiles) ? activePlaceBasemap : null;
 if (tiles) map.removeLayer(tiles);
 activePlaceBasemap = provider;
 activePlaceNightMode = runtime.nightMode;
 renderMapCredit(provider);
 const layer = (tiles = L.tileLayer(provider.url, {
  maxZoom: 18,
  ...provider.options,
  className: runtime.nightMode && provider !== darkBasemap ? 'muted-night-tiles' : '',
 }));
 $('provider').value = placeProviderKey();
 let loaded = false;
 layer.on('tileerror', () => {
  if (tiles !== layer) return;
  if (provider === darkBasemap && !loaded) {
   darkTilesFailed = true;
   setProvider();
  } else if (mapLevel() === 'place') {
   if (!placeTileFailed) {
    placeTileFailed = true;
    syncPlaceMapFeedback();
   }
  }
 });
 layer.on('tileload', () => {
  loaded = true;
  if (tiles === layer && !placeTileFailed) {
   $('map-tiles-feedback').hidden = true;
  }
 });
 if (previous && Boolean(previous.gcj02) !== Boolean(provider.gcj02)) {
  const { lat, lng } = map.getCenter();
  if (isMainland(lat, lng))
   map.setView(provider.gcj02 ? wgsToGcj(lat, lng) : gcjToWgs(lat, lng), map.getZoom(), { animate: false });
 }
 if (mapLevel() === 'place' && !$('map-body').hidden) tiles.addTo(map);
 if (redraw) draw();
}
function clearRegionLabels() {
 for (const layer of regionLabels) map.removeLayer(layer);
 regionLabels.length = 0;
}
function clearOverview(keepLayer) {
 shanghaiBase?.stations.remove();
 clearRegionLabels();
 for (const layer of overviewLayers) if (layer !== keepLayer) map.removeLayer(layer);
 overviewLayers = [];
 boundaryLayer = null;
 $('map').classList.remove('administrative', 'shanghai-overview');
}
function fitOverview() {
 const level = mapLevel(),
  bounds = boundaryLayer?.getBounds();
 if (level === 'shanghai') {
  map.invalidateSize({ pan: false });
  const size = map.getSize();
  if (bounds?.isValid() && size.x > 70 && size.y > 70)
   map.fitBounds(bounds, { padding: [24, 24], maxZoom: 12, animate: false, reset: true });
  else showShanghaiCenter();
 } else if (level === 'province' || level === 'city') {
  map.fitBounds(
   [
    [17.9, 72.5],
    [54, 135.2],
   ],
   { padding: [16, 14], animate: false },
  );
 } else if (bounds?.isValid()) map.fitBounds(bounds, { padding: [35, 35], maxZoom: 5 });
 else map.setView([30, 105], 3);
}
function showShanghaiCenter() {
 map.options.zoomSnap = 1;
 map.setMaxZoom(18);
 map.setMinZoom(8);
 // With Leaflet's standard 100 px scale at Shanghai's latitude, zoom 9 shows 20 km.
 map.setView([31.23, 121.47], 9, { animate: false, reset: true });
}
const mapGeometry = createMapGeometry({
 getChina: () => runtime.china,
 getCityBoundaries: () => runtime.cityBoundaries,
});
const labelPoint = mapGeometry.labelPoint;
const capitalCoord = mapGeometry.capitalCoord;
function zhCountry(pr) {
 if (!pr) return '';
 const code = String(pr['ISO3166-1-Alpha-2'] || pr.ISO_A2 || '').toUpperCase();
 if (countryNames[code]) return countryNames[code];
 const raw = pr.name || pr.ADMIN || pr.NAME;
 return canonCountry(aliases[raw] || countryNamesByEnglish[raw] || raw || '');
}
let regionFeatures = {};
function mapRegionFeatures(level) {
 const source =
  level === 'country' ? runtime.world : level === 'province' ? runtime.china : runtime.cityBoundaries;
 const provinces = level === 'city' ? runtime.china : null;
 const cached = regionFeatures[level];
 if (cached?.source === source && cached?.provinces === provinces) return cached.features;
 const features = new Map();
 for (const f of provinces?.features || []) {
  if (cityProvince(f.properties.name)) features.set('cn:' + f.properties.adcode, f);
 }
 for (const f of source?.features || []) {
  const p = f.properties;
  if (level === 'city' && p.level !== 'city') continue;
  if (level === 'district' && p.level !== 'district') continue;
  const id = level === 'country' ? regionKey(level, { country: zhCountry(p) }) : 'cn:' + p.adcode;
  features.set(id, f);
 }
 regionFeatures[level] = { source, provinces, features };
 return features;
}
const renderRegionLabels = () => {
 if (mapLevel() === 'shanghai') mapPlace.renderPlaceLabels('selected');
 regionLabelsUi.renderRegionLabels();
 if (mapLevel() === 'shanghai') {
  mapPlace.renderPlaceLabels('ordinary');
  renderShanghaiFeatureLabels([], map.getSize(), true);
 }
};
const drawOverview = () => mapOverview.drawOverview();
$('provider').onchange = () => {
 const key = $('provider').value;
 if (!Object.hasOwn(placeBasemaps, key)) return;
 if (runtime.nightMode) nightPlaceProvider = key;
 else {
  dayPlaceProvider = key;
  store.set(STORAGE_KEYS.provider, key);
 }
 darkTilesFailed = false;
 setProvider();
};
function finishRegionZoom() {
 if (mapLevel() !== 'place') renderRegionLabels();
 else mapPlace.renderPlaceLabels();
 $('map').classList.remove('vector-pinching');
}
const narrowDrawers = typeof matchMedia === 'function' ? matchMedia('(max-width:1280px)') : null;
const overlayDrawers = typeof matchMedia === 'function' ? matchMedia('(max-width:650px)') : null;
let rankDrawerOpen = false,
 lastOpenedDrawer = 'rank',
 drawerResizeTimer,
 drawerScrollPosition = null;
function updateDrawerLayout() {
 syncDrawerOverlay();
 if (!observesMapSize) {
  clearTimeout(drawerResizeTimer);
  drawerResizeTimer = setTimeout(() => map?.invalidateSize(), 180);
 }
}
// 双栏分割条：可拖动调整时间/事件宽度；不持久化，单屏↔双屏切换后恢复平分
function setupSplitter() {
 const panel = document.querySelector('.home-panels'),
  handle = $('home-splitter'),
  mainEl = document.querySelector('main');
 if (!panel || !handle) return;
 const overview = panel.querySelector('.home-overview');
 let splitActive = false,
  pointerId = null,
  grabOffset = 0;
 const stop = () => {
  pointerId = null;
  document.body.classList.remove('split-dragging');
 };
 const update = () => {
  const active = getComputedStyle(panel).display === 'grid';
  if (active === splitActive) return;
  splitActive = active;
  if (!active) {
   stop();
   panel.style.removeProperty('--split-left');
  }
 };
 const syncGutter = () =>
  panel.style.setProperty('--overview-scrollbar', overview.offsetWidth - overview.clientWidth + 'px');
 if (typeof ResizeObserver === 'function') {
  new ResizeObserver(update).observe(mainEl);
  new ResizeObserver(syncGutter).observe(overview);
 }
 syncGutter();
 window.addEventListener('resize', update);
 update();
 const setLeft = (clientX) => {
  const rect = panel.getBoundingClientRect();
  const minimum = parseFloat(getComputedStyle(panel).getPropertyValue('--split-min'));
  const left = Math.max(minimum, Math.min(rect.width - minimum - handle.offsetWidth, clientX - rect.left));
  panel.style.setProperty(
   '--split-left',
   'min(' + left + 'px, calc(100% - var(--split-min) - var(--split-handle)))',
  );
  handle.setAttribute('aria-valuenow', String(Math.round((left / rect.width) * 100)));
 };
 handle.addEventListener('pointerdown', (event) => {
  if (!splitActive || pointerId !== null || event.button !== 0) return;
  pointerId = event.pointerId;
  grabOffset = event.clientX - handle.getBoundingClientRect().left;
  handle.focus({ preventScroll: true });
  handle.setPointerCapture(pointerId);
  document.body.classList.add('split-dragging');
  event.preventDefault();
 });
 window.addEventListener('pointermove', (event) => {
  if (event.pointerId !== pointerId) return;
  if (event.buttons) setLeft(event.clientX - grabOffset);
  else stop();
 });
 const stopPointer = (event) => {
  if (event.pointerId === pointerId) stop();
 };
 window.addEventListener('pointerup', stopPointer);
 window.addEventListener('pointercancel', stopPointer);
 window.addEventListener('blur', stop);
 handle.addEventListener('lostpointercapture', stopPointer);
 handle.addEventListener('keydown', (event) => {
  if (!splitActive || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const current = handle.getBoundingClientRect().left;
  setLeft(current + (event.key === 'ArrowRight' ? 24 : -24));
 });
}
function drawer(open, restoreFocus = true) {
 if (open && narrowDrawers?.matches && settingsOpen) settingsDrawer(false, false);
 rankDrawerOpen = open;
 if (!open) rankDrawer.endManagement();
 document.body.classList.toggle('drawer-closed', !open);
 $('drawer').inert = !open;
 $('drawer').setAttribute('aria-hidden', String(!open));
 $('toggle-drawer').setAttribute('aria-expanded', String(open));
 if (open) {
  lastOpenedDrawer = 'rank';
  renderRank();
 }
 updateDrawerLayout();
 if (restoreFocus) {
  const button = (open && $('drawer').querySelector('.drawer-tabs .active')) || $('toggle-drawer');
  button.focus?.({ preventScroll: true });
 }
}
$('toggle-drawer').onclick = () => drawer(!rankDrawerOpen);
narrowDrawers?.addEventListener?.('change', (event) => {
 if (event.matches && rankDrawerOpen && settingsOpen) drawer(false, false);
});

function isMainland(lat, lon) {
 if (!runtime.china || lon < 72 || lon > 136 || lat < 17 || lat > 55) return false;
 return runtime.china.features.some(
  (f) =>
   !['香港特别行政区', '澳门特别行政区', '台湾省'].includes(f.properties.name) &&
   containsPoint(geometryPolygons(f.geometry), lon, lat),
 );
}

let annualView;
function applyTheme(key) {
 runtime.currentTheme = resolveTheme(key);
 const theme = colors();
 $('theme-current').textContent = theme.name;
 document.body.setAttribute('data-color-mode', runtime.nightMode ? 'night' : 'day');
 document.body.style.setProperty('--surface', theme.surface || '#ffffff');
 const hitInk = highlightLabelColor(theme);
 document.body.style.setProperty('--bar-match-ink', hitInk);
 const selectedInk = highlightLabelColor({ highlight: theme.accent, dark: theme.dark });
 document.body.style.setProperty('--selected-ink', selectedInk);
 document.body.style.setProperty('--bar-hit-edge', hitInk === '#fff' ? theme.dark : theme.soft);
 document.body.style.setProperty('--bar-date-edge', selectedInk === '#fff' ? theme.dark : theme.soft);
 for (const [tone, value] of Object.entries(theme)) {
  if (tone !== 'name') document.body.style.setProperty('--' + (tone === 'dark' ? 'deep' : tone), value);
 }
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.canvas);
 document.body.setAttribute('data-theme', runtime.currentTheme);
 store.set(STORAGE_KEYS.theme, runtime.currentTheme);
 if ($('annual-review').open) annualView?.refreshMaps?.();
 if (!collapsedSections.map) draw();
}
const themeOptions = createThemeOptions({
 $,
 E,
 entityIcon,
 palettes,
 nightPalettes,
 getTheme: () => runtime.currentTheme,
 onPickTheme: (key) => applyTheme(key),
 getNightMode: () => runtime.nightMode,
 getNightPref: () => runtime.nightPref,
 onPickNight: (pref) => setNightPreference(pref),
});
const renderThemeOptions = () => themeOptions.renderThemeOptions();
const renderThemePreview = (key) => themeOptions.renderThemePreview(key);
const syncModeUi = () => themeOptions.syncModeUi();

function preferredNight() {
 return runtime.nightPref === 'auto'
  ? nightQuery
    ? nightQuery.matches
    : false
  : runtime.nightPref === 'night';
}
function applyNightMode() {
 runtime.nightMode = preferredNight();
 darkTilesFailed = false;
 if (runtime.nightMode) nightPlaceProvider = 'mella';
 store.set(STORAGE_KEYS.night, runtime.nightMode ? '1' : '0');
 applyTheme(runtime.currentTheme);
 syncModeUi();
 renderThemePreview(runtime.currentTheme);
}
function setNightPreference(pref) {
 runtime.nightPref = ['auto', 'day', 'night'].includes(pref) ? pref : 'auto';
 store.set(STORAGE_KEYS.nightPref, runtime.nightPref);
 applyNightMode();
}
if (nightQuery) {
 const onSystemThemeChange = () => {
  if (runtime.nightPref === 'auto') applyNightMode();
 };
 if (nightQuery.addEventListener) nightQuery.addEventListener('change', onSystemThemeChange);
 else if (nightQuery.addListener) nightQuery.addListener(onSystemThemeChange);
}
for (const [id, render] of [
 ['rule-list-details', renderBlacklist],
 ['theme-list-details', renderThemeOptions],
]) {
 $(id).ontoggle = () => {
  if ($(id).open) render();
 };
}
const sectionsUi = createSections({
 $,
 getMap: () => map,
 getPickMode: () => pickMode,
 finishPlacePick,
 getHintOwner: () => hintOwner,
 hideFloatingHint,
 scheduleSectionTools,
 loadMainMap,
 renderTimePanel,
 applySearchVisibility,
});
const setSectionCollapsed = sectionsUi.setSectionCollapsed;
applyTheme(runtime.currentTheme);

let overlaySettingsState = null;
let settingsReturnFocus = null;
function leaveOverlaySettings() {
 const state = overlaySettingsState;
 if (!state) return null;
 overlaySettingsState = null;
 for (const [node, wasInert] of state.inert) {
  if (node?.isConnected) node.inert = wasInert;
 }
 if (state.drawerParent) {
  if (state.drawerNext?.parentNode === state.drawerParent)
   state.drawerParent.insertBefore(state.drawer, state.drawerNext);
  else state.drawerParent.appendChild(state.drawer);
 }
 if (state.closeParent) {
  if (state.closeNext?.parentNode === state.closeParent)
   state.closeParent.insertBefore(state.closeButton, state.closeNext);
  else state.closeParent.appendChild(state.closeButton);
 }
 state.dialog.removeEventListener?.('close', state.onClose);
 state.dialog.removeEventListener?.('cancel', state.onCancel, true);
 return state;
}
function enterOverlaySettings(dialog, trigger) {
 const drawer = $('settings-drawer'),
  closeButton = $('close-settings-drawer');
 if (!dialog || !drawer || !closeButton) return;
 if (overlaySettingsState) leaveOverlaySettings();
 const inert = [];
 for (const child of [...dialog.children]) {
  if (child === drawer || child === closeButton) continue;
  inert.push([child, Boolean(child.inert)]);
  child.inert = true;
 }
 const state = {
  dialog,
  trigger,
  drawer,
  closeButton,
  drawerParent: drawer.parentNode,
  drawerNext: drawer.nextSibling,
  closeParent: closeButton.parentNode,
  closeNext: closeButton.nextSibling,
  inert,
  onClose: () => {
   if (settingsOpen) settingsDrawer(false, false);
  },
  onCancel: (event) => {
   if (!settingsOpen) return;
   event.preventDefault();
   event.stopPropagation();
   settingsDrawer(false);
  },
 };
 dialog.appendChild(drawer);
 dialog.appendChild(closeButton);
 dialog.addEventListener('close', state.onClose);
 dialog.addEventListener('cancel', state.onCancel, true);
 overlaySettingsState = state;
}
function toggleOverlaySettings(trigger) {
 const dialog = $('trip-dialog')?.open
  ? $('trip-dialog')
  : $('annual-review')?.open
    ? $('annual-review')
    : null;
 if (!dialog) {
  settingsDrawer(!settingsOpen);
  return;
 }
 if (settingsOpen) {
  settingsDrawer(false);
  return;
 }
 enterOverlaySettings(dialog, trigger);
 settingsDrawer(true);
}
function settingsDrawer(open, restoreFocus = true) {
 if (!open) {
  const leaving = leaveOverlaySettings();
  if (leaving?.trigger) settingsReturnFocus = leaving.trigger;
 }
 if (open && narrowDrawers?.matches && rankDrawerOpen) drawer(false, false);
 settingsOpen = open;
 if (open) lastOpenedDrawer = 'settings';
 document.body.classList.toggle('settings-open', open);
 $('settings-drawer').inert = !open;
 $('settings-drawer').setAttribute('aria-hidden', String(!open));
 for (const id of ['toggle-settings', 'trip-settings', 'annual-settings']) {
  const button = $(id);
  if (button) button.setAttribute('aria-expanded', String(open));
 }
 updateDrawerLayout();
 if (restoreFocus) {
  const button =
   (open && $('settings-drawer').querySelector('.settings-tabs .active')) ||
   settingsReturnFocus ||
   $('toggle-settings');
  settingsReturnFocus = null;
  button.focus?.({ preventScroll: true });
 }
}
$('toggle-settings').onclick = () => settingsDrawer(!settingsOpen);
for (const id of ['trip-settings', 'annual-settings']) {
 const button = $(id);
 if (button) button.onclick = (event) => toggleOverlaySettings(event.currentTarget);
}
document.addEventListener?.(
 'keydown',
 (event) => {
  if (event.key !== 'Escape' || !settingsOpen || !overlaySettingsState) return;
  event.preventDefault();
  event.stopPropagation();
  settingsDrawer(false);
 },
 true,
);
let overlayAnimation;
function syncDrawerOverlay() {
 const active = Boolean(overlayDrawers?.matches && (rankDrawerOpen || settingsOpen));
 const overlay = $('drawer-scrim'),
  main = document.querySelector('main');
 const wasHidden = overlay.hidden;
 overlay.hidden = !active;
 if (!active || wasHidden) {
  overlayAnimation?.cancel();
  const timing = active && motionTiming(overlay, '--motion-drawer');
  overlayAnimation = timing ? overlay.animate([{ opacity: 0 }, { opacity: 1 }], timing) : null;
 }
 if (main) main.inert = active;
 for (const [id, open] of [
  ['drawer', rankDrawerOpen],
  ['settings-drawer', settingsOpen],
 ]) {
  const panel = $(id);
  if (active && open) {
   panel.setAttribute('role', 'dialog');
   panel.setAttribute('aria-modal', 'true');
  } else {
   panel.setAttribute('role', 'complementary');
   panel.removeAttribute?.('aria-modal');
  }
 }
 if (active && drawerScrollPosition === null) {
  drawerScrollPosition = window.scrollY;
  document.body.style.setProperty('--drawer-scroll-offset', -drawerScrollPosition + 'px');
  document.body.classList.add('drawer-modal');
 } else if (!active && drawerScrollPosition !== null) {
  const top = drawerScrollPosition;
  drawerScrollPosition = null;
  document.body.classList.remove('drawer-modal');
  document.body.style.setProperty('--drawer-scroll-offset', '');
  window.scrollTo({ top, behavior: 'instant' });
 }
}
$('close-rank-drawer').onclick = () => drawer(false);
$('close-settings-drawer').onclick = () => settingsDrawer(false);
drawer(false, false);
overlayDrawers?.addEventListener?.('change', syncDrawerOverlay);
for (const [id, direction, close] of [
 ['drawer', -1, drawer],
 ['settings-drawer', 1, settingsDrawer],
]) {
 const panel = $(id);
 let touch,
  suppressClick = false;
 panel.addEventListener('pointerdown', (event) => {
  touch = null;
  suppressClick = false;
  if (
   event.pointerType !== 'touch' ||
   !event.isPrimary ||
   event.target.closest('input,select,textarea,[contenteditable]')
  )
   return;
  touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
 });
 panel.addEventListener('pointerup', (event) => {
  if (touch?.id !== event.pointerId) return;
  const distance = direction * (event.clientX - touch.x),
   vertical = Math.abs(event.clientY - touch.y);
  touch = null;
  if (distance < 48 || distance < 1.6 * vertical) return;
  suppressClick = true;
  event.preventDefault();
  close(false);
 });
 panel.addEventListener('pointercancel', () => {
  touch = null;
 });
 panel.addEventListener(
  'click',
  (event) => {
   if (!suppressClick || event.detail === 0) return;
   suppressClick = false;
   event.preventDefault();
   event.stopImmediatePropagation();
  },
  true,
 );
}

document.addEventListener?.('keydown', (e) => {
 if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
 if (pickMode) {
  e.preventDefault();
  finishPlacePick();
  return;
 }
 if (settingsOpen && (!rankDrawerOpen || lastOpenedDrawer === 'settings')) settingsDrawer(false);
 else if (rankDrawerOpen) drawer(false);
});

function showDataTime(key, value) {
 const date = value ? new Date(value) : null;
 const target = $(sourceTimeIds[key]);
 if (!date || isNaN(date)) {
  target.hidden = true;
  target.textContent = '';
  target.removeAttribute?.('datetime');
  return;
 }
 const clock = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
 const kind = mobileImport ? '本机保存' : '文件修改';
 const stamp = dateInputValue(date).replaceAll('-', '/') + ' ' + clock;
 target.hidden = false;
 target.innerHTML =
  '<span class="source-time-kind">' + kind + '</span><span class="source-time-value">' + stamp + '</span>';
 target.title = kind + ' ' + stamp;
 target.setAttribute('aria-label', kind + ' ' + stamp);
 target.setAttribute('datetime', date.toISOString());
}
async function updateDataTimes(keys = Object.keys(sourceTimeIds)) {
 try {
  const response = await fetch('api/meta', { cache: 'no-store' });
  if (!response.ok) return;
  const times = await response.json();
  for (const key of keys) showDataTime(key, times[key]);
 } catch {}
}
async function requireSourceResponse(response) {
 if (response.ok) return;
 const detail = await response.json().catch(() => null);
 throw Object.assign(Error(detail?.error || '读取失败（' + response.status + '）'), {
  status: response.status,
 });
}
async function calendarTextVersion(text) {
 try {
  if (globalThis.crypto?.subtle && typeof TextEncoder === 'function') {
   const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
   return '"' + [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('') + '"';
  }
 } catch {}
 return '';
}
async function fetchCalendar() {
 const response = await fetch('api/calendar', { cache: 'no-store' });
 const version = response.headers?.get?.('ETag');
 if (version) calendarSourceVersion = version;
 await requireSourceResponse(response);
 const modified = response.headers?.get('Last-Modified');
 if (modified) showDataTime('calendar', modified);
 const text = await response.text();
 calendarSourceText = text;
 if (!version) calendarSourceVersion = await calendarTextVersion(text);
 return text;
}
async function readCalendar(keepRange = false) {
 load(await fetchCalendar(), keepRange);
}
async function reloadSource(key) {
 if (key === 'calendar') await readCalendar(true);
 if (key === 'places') {
  await readCSV();
  refresh();
 }
 if (key === 'blacklist') {
  await readConfigFiles();
  $('blacklist-error').textContent = '';
  renderBlacklist();
  runtime.timelineKey = '';
  refresh();
 }
 await updateDataTimes([key]);
}
const sourceStatusIds = {
 calendar: 'meta-status',
 places: 'place-reload-status',
 blacklist: 'config-reload-status',
};
const sourceLabels = { calendar: '日历', places: '地点表', blacklist: '配置' };
const calendarImportGuidance = '请重新导出 ICS。';
const cleanCalendarImportReason = (message) =>
 String(message || '日历无效')
  .replace(/[，,。.\s]*请重新导出 ICS。?$/, '')
  .replace(/[。.\s]+$/, '')
  .trim();
const calendarImportReason = (message) => {
 const reason = cleanCalendarImportReason(message);
 return /日历没有有效事件|没有有效事件|未读到有效事件/.test(reason) ? '未读到有效事件' : reason;
};
const calendarImportDetail = (message, { kept = false } = {}) => {
 const reason = calendarImportReason(message);
 return kept ? reason + '，已保留原日历。' + calendarImportGuidance : reason + '。' + calendarImportGuidance;
};
const isCalendarValidationError = (error) =>
 Boolean(error?.calendarValidation) ||
 /没有有效事件|未读到有效事件|VEVENT|日历文件格式无效/.test(String(error?.message || ''));
const sourceHelp = {
 calendar: calendarImportGuidance,
 places: '请检查 place.csv 是否为 UTF-8 CSV，并包含 location、lat、lon 列。',
 blacklist: '请检查 config.json 的 JSON 格式和排除规则。',
};
const loadedSources = new Set(),
 sourceProblems = new Map();
function renderSourceAlert() {
 const message = [...sourceProblems]
  .filter(([key]) => key !== 'calendar' || loadedSources.has(key))
  .map(([key, label]) => sourceLabels[key] + '：' + label + '。');
 $('data-source-alert').hidden = !message.length;
 $('data-source-alert-text').textContent = message.join('');
}
function sourceErrorHelp(key, error) {
 if (error.status >= 500) return '服务暂时不可用，请稍后重试。';
 if (error.status !== 404) return sourceHelp[key];
 return mobileImport ? '请先选择并导入文件。' : '请把对应文件放入 atlas-data 后重新读取。';
}
function reportSource(key, error, detail) {
 const state = $('source-' + key + '-state'),
  status = $(sourceStatusIds[key]);
 sourceProblems.delete(key);
 if (!error) {
  loadedSources.add(key);
  state.hidden = true;
  state.textContent = mobileImport ? '已导入' : '已读取';
  status.textContent = '';
  if (key === 'blacklist') $('blacklist-summary').textContent = (rules.blacklist?.length || 0) + '条规则';
  if (key === 'places') $('referenceinfo').textContent = reference.places.length + '条';
 } else if (mobileImport && error.status === 404 && !loadedSources.has(key)) {
  state.hidden = false;
  state.removeAttribute?.('data-tone');
  state.textContent = key === 'calendar' ? '未导入' : '未导入（可选）';
  status.textContent = detail || '';
  if (key === 'blacklist') $('blacklist-summary').textContent = '';
  if (key === 'places') $('referenceinfo').textContent = '';
 } else {
  state.hidden = false;
  state.setAttribute('data-tone', 'error');
  const label = error.status === 404 ? '文件缺失' : '读取失败';
  const hasSavedView = loadedSources.has(key);
  state.textContent = hasSavedView ? label + '，仍显示上次数据' : label;
  status.textContent = detail || sourceErrorHelp(key, error);
  if (!hasSavedView && key === 'blacklist') $('blacklist-summary').textContent = '';
  if (!hasSavedView && key === 'places') $('referenceinfo').textContent = '';
  sourceProblems.set(key, state.textContent);
 }
 renderSourceAlert();
}
function openDataSettings() {
 if (!settingsOpen) settingsDrawer(true, false);
 $('settings-data-tab').click();
 $('settings-data-tab').focus?.({ preventScroll: true });
}
$('inspect-data-sources').onclick = openDataSettings;
if (!mobileSource) {
 const entry = $('data-package-action');
 entry.hidden = false;
 entry.onclick = async () => {
  const dialog = document.createElement('dialog');
  dialog.className = 'atlas-dialog data-package-dialog';
  dialog.setAttribute('aria-labelledby', 'export-package-title');
  dialog.innerHTML =
   '<header class="atlas-dialog-head"><h2 id="export-package-title">导出数据包</h2><button class="round-control dialog-action" type="button" aria-label="关闭">' +
   entityIcon('dialog-close') +
   '</button></header><p>用同一可信 Wi-Fi 下的手机扫码，下载后在手机版的「设置 → 数据 → 导入数据包」中打开。</p><p role="status">正在生成二维码…</p><label hidden>局域网地址 <select></select></label><img hidden alt="手机取包二维码" width="240" height="240"><a hidden>打开取包页</a><div class="dialog-actions"><button type="button" data-save-package>下载到电脑</button></div><p role="status" data-package-download-status></p>';
  const status = dialog.querySelector('[role="status"]');
  const select = dialog.querySelector('select');
  const image = dialog.querySelector('img');
  const link = dialog.querySelector('a');
  const controller = new AbortController();
  let expiry;
  const save = dialog.querySelector('[data-save-package]');
  const downloadStatus = dialog.querySelector('[data-package-download-status]');
  save.onclick = async () => {
   save.disabled = true;
   downloadStatus.textContent = '正在生成压缩数据包…';
   try {
    const response = await fetch('api/mobile-package', {
     method: 'POST',
     headers: { 'X-Atlas-Write': '1' },
     signal: controller.signal,
    });
    if (!response.ok) throw Error((await response.json()).error || '无法下载数据包。');
    const blob = await response.blob();
    if (!dialog.open) return;
    const download = document.createElement('a');
    const url = URL.createObjectURL(blob);
    download.href = url;
    download.download =
     /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] ||
     'calendar-atlas.json.gz';
    dialog.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    downloadStatus.textContent = '已交给浏览器下载。可将文件保存到 iCloud Drive。';
   } catch (error) {
    if (dialog.open) downloadStatus.textContent = '下载失败：' + error.message;
   } finally {
    save.disabled = false;
   }
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclose = () => {
   controller.abort();
   clearTimeout(expiry);
   dialog.remove();
  };
  document.body.append(dialog);
  dialog.showModal();
  try {
   const response = await fetch('api/mobile-share', {
    method: 'POST',
    headers: { 'X-Atlas-Write': '1' },
    signal: controller.signal,
   });
   const { links, expires, error } = await response.json();
   if (!response.ok) throw Error(error || '无法创建下载链接。');
   if (!dialog.open) return;
   const displayLink = () => {
    const selected = links[select.selectedIndex];
    image.src = selected.qr;
    link.href = selected.url;
   };
   for (const { url } of links) select.add(new Option(new URL(url).host));
   select.onchange = displayLink;
   select.parentElement.hidden = links.length < 2;
   displayLink();
   image.hidden = link.hidden = false;
   link.target = '_blank';
   link.rel = 'noreferrer';
   status.textContent = '链接5分钟后失效。';
   expiry = setTimeout(
    () => {
     status.textContent = '链接已失效，请关闭后重新导出。';
     image.hidden = link.hidden = select.parentElement.hidden = true;
    },
    Math.max(0, expires - Date.now()),
   );
  } catch (error) {
   if (dialog.open) status.textContent = '导出失败：' + error.message;
  }
 };
}

const busySources = new Set();
async function updateSource(key, button, file) {
 if (busySources.has(key)) return;
 const status = $(sourceStatusIds[key]);
 const previousStatus = status.textContent;
 const { route } = importTypes[key];
 const syncing = !mobileSource && button.id === 'outlook-calendar-sync';
 const label = syncing
  ? '从 Outlook 更新'
  : file
    ? '导入' + sourceLabels[key]
    : '重新读取' + sourceLabels[key];
 if (
  syncing &&
  typeof globalThis.confirm === 'function' &&
  !globalThis.confirm(
   '将读取 Windows 经典版 Outlook 的默认日历，替换本地 atlas-data/calendar.ics（替换前自动备份到 atlas-data/.backups/）。此操作只更新本地日历，不会改动 Outlook。是否继续？',
  )
 )
  return;
 const controls = document.querySelectorAll('[data-meta="' + key + '"],[data-upload-source="' + key + '"]');
 busySources.add(key);
 for (const control of controls) control.disabled = true;
 status.textContent = label + '中…';
 let syncResult,
  reloading = false;
 try {
  if (syncing) {
   const response = await fetch('api/calendar/outlook-sync', {
    method: 'POST',
    headers: { 'X-Atlas-Write': '1' },
   });
   const result = await response.json();
   if (!response.ok) throw Error(result.error || 'Outlook 日历导出失败');
   syncResult = result;
  } else if (file) {
   const text = await file.text();
   if (route === 'calendar') {
    parseCalendarData(text);
    if (calendarSourceText.trim()) {
     const knownPlaces = new Set([
      ...baseCoords.keys(),
      ...(reference.places || []).map((place) => normalizePlace(place.location)),
     ]);
     const diff = compareCalendars(calendarSourceText, text, (name) => knownPlaces.has(normalizePlace(name)));
     const counts = calendarImportSummary(diff);
     if (!counts.added && !counts.changed && !counts.missing) {
      status.textContent = '日历没有变化，未写入。';
      showSourceToast('日历没有变化');
      return;
     }
     status.textContent = '正在核对日历差异…';
     if (!(await showCalendarImportDialog(diff))) {
      status.textContent = previousStatus;
      return;
     }
    }
    const result = mobileImport
     ? await fetch('api/calendar', {
        method: 'PUT',
        headers: calendarSourceVersion ? { 'X-Atlas-Version': calendarSourceVersion } : undefined,
        body: text,
       })
     : await fetch('api/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Atlas-Write': '1' },
        body: JSON.stringify({ version: calendarSourceVersion || undefined, text }),
       });
    await requireSourceResponse(result);
   } else {
    const result = await fetch('api/' + route, { method: 'PUT', body: text });
    await requireSourceResponse(result);
   }
  }
  reloading = true;
  await reloadSource(key);
  reportSource(key);
  if (syncing) showSourceToast('已从 Outlook 更新本地日历');
  else if (file) {
   const detail =
    key === 'calendar'
     ? ' · ' + ($('calendar-source-count')?.textContent || '')
     : key === 'places'
       ? ' · ' + (reference.places?.length || 0) + '个地点'
       : '';
   showSourceToast(sourceLabels[key] + '已导入' + detail);
  }
 } catch (error) {
  if (reloading) {
   const detail = syncResult
    ? '已从 Outlook 更新本地日历，但页面未能加载。请点击「重新读取」。'
    : file
      ? mobileImport
        ? '文件已保存，但页面未能加载。请刷新页面，无需再次导入。'
        : '文件已保存，但页面未能加载。请点击「重新读取」。'
      : key === 'calendar' && isCalendarValidationError(error)
        ? calendarImportDetail(error.message, { kept: true })
        : label + '失败：' + error.message + '。' + sourceErrorHelp(key, error);
   reportSource(key, error, detail);
  } else {
   if (key === 'calendar' && (file || isCalendarValidationError(error))) {
    status.textContent =
     label +
     '失败：' +
     calendarImportDetail(error.message, { kept: loadedSources.has(key) || source.length > 0 });
   } else {
    const help = syncing
     ? '请打开经典版 Outlook，确认默认日历可用后重试。也可导出 ICS 并手动选择。'
     : sourceErrorHelp(key, error);
    status.textContent = label + '失败：' + error.message + '。' + help;
   }
  }
 } finally {
  busySources.delete(key);
  for (const control of controls) control.disabled = false;
 }
}
function showSourceToast(message) {
 toast.show(message);
}
for (const button of document.querySelectorAll('[data-meta]')) {
 button.onclick = () => updateSource(button.dataset.meta, button);
}
if (mobileImport)
 for (const button of document.querySelectorAll('[data-upload-source]')) {
  const key = button.dataset.uploadSource;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = importTypes[key].accept;
  input.hidden = true;
  input.onchange = () => {
   const file = input.files[0];
   input.value = '';
   if (file) void updateSource(key, button, file);
  };
  button.after(input);
  button.onclick = () => input.click();
 }

function progressTarget() {
 return document.querySelector('#annual-review[open]') ? $('annual-status') : $('mapnotice');
}
async function fetchJsonWithProgress(url, label, showProgress = true) {
 const response = await fetch(url);
 if (!response.ok) throw Error(label + '读取失败');
 const total = Number(response.headers?.get?.('Content-Length')) || 0;
 if (!showProgress) return response.json();
 const target = progressTarget();
 if (!response.body || typeof response.body.getReader !== 'function') {
  const data = await response.json();
  if (target) target.textContent = '';
  return data;
 }
 const reader = response.body.getReader(),
  chunks = [];
 let received = 0;
 while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  chunks.push(value);
  received += value.length;
  if (target)
   target.textContent =
    '正在加载' +
    label +
    '… ' +
    (total
     ? Math.round((received / total) * 100) +
       '%（' +
       Math.round(received / 1024) +
       'KB / ' +
       Math.round(total / 1024) +
       'KB）'
     : '已加载 ' + Math.round(received / 1024) + 'KB');
 }
 const bytes = new Uint8Array(received);
 let offset = 0;
 for (const chunk of chunks) {
  bytes.set(chunk, offset);
  offset += chunk.length;
 }
 const data = JSON.parse(new TextDecoder().decode(bytes));
 if (target) target.textContent = '';
 return data;
}
function decodeTopo(data, objectName) {
 if (data?.type !== 'Topology') return Promise.resolve(data);
 const fallback = () => topoFeature(data, data.objects[objectName]);
 if (typeof Worker !== 'function') return Promise.resolve(fallback());
 return new Promise((resolve) => {
  let worker;
  let settled = false;
  const done = (value) => {
   if (settled) return;
   settled = true;
   worker?.terminate();
   resolve(value);
  };
  try {
   worker = new Worker(new URL('./ui/topo-worker.js', import.meta.url), { type: 'module' });
   worker.onmessage = (event) => (event.data?.ok ? done(event.data.result) : done(fallback()));
   worker.onerror = () => done(fallback());
   worker.postMessage({ data, object: objectName });
  } catch {
   done(fallback());
  }
 });
}
async function loadCityBoundaries(showProgress = true) {
 if (runtime.cityBoundaries) return;
 cityBoundaryRequest ??= fetchJsonWithProgress('data/city-boundaries.topo.json', '城市边界', showProgress)
  .then(async (data) => {
   const decoded = await decodeTopo(data, 'boundaries');
   runtime.cityBoundaries = decoded;
   cityIndex = decoded.features.map((f) => f.properties);
   setupDomesticGaz();
  })
  .finally(() => {
   cityBoundaryRequest = null;
  });
 await cityBoundaryRequest;
}
let chinaRequest, worldRequest, cityIndexRequest;
function loadCityIndex() {
 if (cityIndex.length) return Promise.resolve();
 cityIndexRequest ??= fetch('data/city-index.json')
  .then((response) => {
   if (!response.ok) throw Error('城市索引读取失败');
   return response.json();
  })
  .then((data) => {
   if (runtime.cityBoundaries) return;
   cityIndex = data;
   setupDomesticGaz();
  })
  .finally(() => {
   cityIndexRequest = null;
  });
 return cityIndexRequest;
}
function loadChina() {
 if (runtime.china) return Promise.resolve(runtime.china);
 chinaRequest ??= fetch('data/china.topo.json')
  .then((response) => {
   if (!response.ok) throw Error('全国底图读取失败');
   return response.json();
  })
  .then(async (data) => {
   runtime.china = await decodeTopo(data, 'china');
   setupDomesticGaz();
   return data;
  })
  .finally(() => {
   chinaRequest = null;
  });
 return chinaRequest;
}
let mainMapRequest = 0;
let visibleMapView;
const mapViewports = new Map();
function placeShanghaiViewport(view, destination, viewport) {
 if (
  !viewport ||
  !viewport.center ||
  !['place', 'shanghai'].includes(view) ||
  !['place', 'shanghai'].includes(destination)
 )
  return null;
 const { lat, lng } = viewport.center;
 const [latitude, longitude] = view === 'place' && viewport.gcj02 ? gcjToWgs(lat, lng) : [lat, lng];
 if (
  !Number.isFinite(latitude) ||
  !Number.isFinite(longitude) ||
  latitude < 30.55 ||
  latitude > 31.95 ||
  longitude < 120.75 ||
  longitude > 122.15
 )
  return null;
 return viewport.zoom >= 8 ? { center: [latitude, longitude], zoom: viewport.zoom } : null;
}
function showMapFeedback(message = '', retry = false) {
 $('map-view-status').textContent = message;
 $('map-retry').hidden = !retry;
 $('map-view-feedback').hidden = !message;
}
$('map-retry').onclick = () => void loadMainMap();

async function loadMainMap() {
 const selector = $('level');
 const selection = selector.selectedOptions?.[0]?.textContent;
 if (selection) $('map-view-title').textContent = selection;
 if ($('map-body').hidden) return;

 const request = ++mainMapRequest;
 if (!map) {
  showMapFeedback('正在加载地图…');
  try {
   await ensureLeaflet(true);
   if (request !== mainMapRequest || $('map-body').hidden) return;
   if (!map) initializeMap();
  } catch (error) {
   if (request === mainMapRequest) showMapFeedback('地图加载失败，请重试', true);
   console.error(error);
   return;
  }
 }
 const level = mapLevel();
 const view = selector.value;
 const changedView = visibleMapView !== view;
 const previousView = visibleMapView;
 if (changedView && previousView) {
  mapViewports.set(previousView, {
   center: map.getCenter(),
   zoom: map.getZoom(),
   gcj02: previousView === 'place' && Boolean(activePlaceBasemap?.gcj02),
  });
 }
 visibleMapView = view;
 const current = () => request === mainMapRequest && !$('map-body').hidden && mapLevel() === level;
 const shared = changedView
  ? placeShanghaiViewport(previousView, view, mapViewports.get(previousView))
  : null;
 const saved = shared || mapViewports.get(view);
 const loading = [];
 const requireLayer = (ready, name, load) => {
  if (!ready) loading.push({ name, promise: load() });
 };
 if (view === 'place') {
  requireLayer(runtime.china, '全国边界', loadChina);
  requireLayer(cityIndex.length, '城市索引', loadCityIndex);
 } else if (view === 'shanghai') {
  requireLayer(runtime.cityBoundaries, '上海区界', () => loadCityBoundaries(false));
  requireLayer(shanghaiLandmarks, '上海轨交、道路及地标', loadShanghaiLandmarks);
 } else if (view === 'country') {
  requireLayer(runtime.world, '国家和地区边界', () => loadWorld(false));
 } else {
  requireLayer(runtime.china, '全国边界', loadChina);
  requireLayer(level !== 'city' || cityIndex.length, '城市索引', loadCityIndex);
  requireLayer(level !== 'city' || runtime.cityBoundaries, '城市边界', () => loadCityBoundaries(false));
 }
 const pending = view === 'place' ? '' : loading.map((layer) => layer.name).join('、');
 $('map').classList.toggle('is-loading', Boolean(pending) && view !== 'shanghai');
 showMapFeedback(
  pending ? '正在加载' + pending + '…' + (level === 'city' ? '（先显示可定位点位）' : '') : '',
 );
 if (changedView && view === 'shanghai' && !saved) showShanghaiCenter();
 renderMapResults();
 if (changedView) {
  if (saved) {
   let center = saved.center;
   if (view === 'place' && Boolean(saved.gcj02) !== Boolean(activePlaceBasemap?.gcj02)) {
    const lat = center.lat ?? center[0],
     lng = center.lng ?? center[1];
    if (shared || isMainland(lat, lng)) center = saved.gcj02 ? gcjToWgs(lat, lng) : wgsToGcj(lat, lng);
   }
   map.setView(center, saved.zoom, { animate: false });
  } else if (view !== 'shanghai') fitPoints();
 }
 if (!loading.length) return;

 const results = await Promise.allSettled(
  loading.map((layer) =>
   layer.promise.then(() => {
    if (!current()) return;
    cache.clear();
    renderMapResults();
   }),
  ),
 );
 if (request !== mainMapRequest) return;
 $('map').classList.remove('is-loading');
 if (!current()) return;
 if (!saved && changedView && view !== 'place' && view !== 'shanghai') fitPoints();
 const failed = loading
  .filter((layer, index) => results[index].status === 'rejected')
  .map((layer) => layer.name);
 showMapFeedback(
  failed.length ? '无法加载' + failed.join('、') + '。' + (level === 'city' ? '保留可用点位。' : '') : '',
  failed.length > 0,
 );
}
let annualAvailableYears = [];
const annualData = createAnnualData({
 $,
 ensureTimelineYears,
 ensureTimeline,
 expand,
 applyRules,
 getSource: () => source,
 getTimelineEvents: () => timelineEvents,
 getYearBounds: () => ({ yearMin, yearMax }),
 getRules: () => rules,
 getChina: () => runtime.china,
 getCityBoundaries: () => runtime.cityBoundaries,
 getBaseCoords: () => baseCoords,
 pos,
 getAvailableYears: () => annualAvailableYears,
 activityStats,
});
const annualYears = () => annualData.annualYears();
const renderAnnualYearSelect = (year, custom) => annualData.renderAnnualYearSelect(year, custom);
const reviewEvents = (from, to, includeOverlapping) => annualData.reviewEvents(from, to, includeOverlapping);
const reviewPeriod = (from, to, custom) => annualData.reviewPeriod(from, to, custom);
const annualVisits = (names) => annualData.annualVisits(names);
const annualReport = annualData.annualReport;

function setupDesktopTypography() {
 if (mobileSource) return;
 const size = $('ui-font-size');
 size.innerHTML = Array.from({ length: 7 }, (_, i) => {
  const value = 12 + i;
  return '<option value="' + value + '">' + value + ' px</option>';
 }).join('');
 const savedSize = Number(store.get(STORAGE_KEYS.uiFontSize));
 size.value = Number.isInteger(savedSize) && savedSize >= 12 && savedSize <= 18 ? String(savedSize) : '15';
 const apply = () => {
  document.body.style.setProperty('--app-font-size', size.value + 'px');
  scheduleSectionTools();
 };
 size.onchange = () => {
  store.set(STORAGE_KEYS.uiFontSize, size.value);
  apply();
 };
 apply();
 $('desktop-typography').hidden = false;
}
let trips, loadingTrips;
async function setupTrips() {
 const [{ createTrips }] = await Promise.all([import('./ui/trips.js'), ensureLeaflet()]);
 return createTrips({
  toast,
  openPlace: (name, trigger) => placeInsights.showPlace(name, { trigger, history: true }),
  openPartner: (name, trigger) => openPartnerDetails(name, { trigger }),
  onDialogOpen: () => ensureTripHistory(),
  onDialogClose: () => {
   syncTripHistoryOnClose();
   tripReturnSource = null;
  },
  $,
  E,
  entityIcon,
  basemapOptions,
  basemaps,
  store,
  L,
  pos,
  validCoord,
  showMapHint,
  isMapTouch,
  stopVisitEvent,
  createMapLayerMenu: (...args) => createMapLayerMenu(...args),
  setupSlidingTabs,
  ensureTimeline,
  loadChina,
  eventKey,
  rememberFootprintPosition,
  restoreFootprintPosition,
  openReportPreview: (...args) => openReportPreview(...args),
  prepareReportPreview: (...args) => prepareReportPreview(...args),
  getPalette: () => palettes[runtime.currentTheme],
  getTimelineEvents: () => timelineEvents,
  getChina: () => runtime.china,
 });
}
async function openTrips(...args) {
 if (!trips) {
  try {
   trips = await (loadingTrips ??= setupTrips());
  } catch {
   loadingTrips = null;
   toast.show('行程加载失败，请重试');
   return;
  }
 }
 return trips.openTrips(...args);
}
$('trips').onclick = () => openTrips();
const clearTripExportMap = () => trips?.clearTripExportMap();

setupDesktopTypography();
setupSplitter();
let shanghaiLandmarks, shanghaiLandmarkRequest, shanghaiBase, shanghaiLayerControl, domesticLayerControl;
const createMapLayerMenu = createLayerMenuFactory({ getDraw: () => draw });
function initializeMap() {
 // Leaflet 1.7 can restore an animated zoom's old target after setView resets the map.
 // Leaflet 1.9 prepends a flag glyph to its attribution prefix; keep only the credit text.
 if (globalThis.L?.Control?.Attribution?.prototype?.options)
  globalThis.L.Control.Attribution.prototype.options.prefix =
   '<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">Leaflet</a>';
 map = L.map('map', { preferCanvas: true, zoomAnimation: false, attributionControl: false }).setView(
  [32, 108],
  4,
 );

 if (observesMapSize)
  new ResizeObserver(([{ contentRect }]) => {
   if (contentRect.width && contentRect.height) map.invalidateSize({ animate: false });
  }).observe($('map'));
 L.control.scale({ imperial: false }).addTo(map);

 map.createPane(regionLabelPane);
 map.createPane(shanghaiClusterPane);

 map.on('dragstart zoomstart', clearTouchPreview);
 map.on('zoomend', updatePlaceMarkerSize);
 updatePlaceMarkerSize();
 mapPlace = createMapPlace({
  $,
  L,
  map,
  E,
  regionLabelPane,
  markerNames,
  getPoints: () => runtime.points,
  getSelectedPlace: () => selectedMapPlace,
  getPlaceLayerOptions: () => placeLayerOptions,
  getActivePlaceBasemap: () => activePlaceBasemap,
  displayPoint,
  validCoord,
  bindMapVisit,
  setMapFilter,
  placeMarkerGlyph,
  placeClusterIcon,
  placeVisitIcon,
  getTouchPreview: () => touchPreview,
  showTouchMapAction,
  clearTouchPreview,
  isMapTouch,
  stopVisitEvent,
  getMapLevel: () => mapLevel(),
  redraw: () => draw(),
 });

 const visitClusters = mapPlace.visitClusters;
 const placeClusterOptions = mapPlace.placeClusterOptions;

 map.on('click', (event) => {
  clearTouchPreview();
  finishPlacePick(event.latlng);
 });

 const mapLabels = createMapLabels({
  map,
  getChina: () => runtime.china,
  getPoints: () => runtime.points,
  getRegionLabels: () => regionLabels,
  getOverviewLayers: () => overviewLayers,
  labelPoint,
  capitalCoord,
  colors,
  regionLabelPane,
 });
 const renderProvinceLabels = mapLabels.renderProvinceLabels;
 const renderCapitals = mapLabels.renderCapitals;

 regionLabelsUi = createRegionLabels({
  map,
  labelPoint,
  renderProvinceLabels,
  renderShanghaiFeatureLabels,
  syncShanghaiStations,
  clearRegionLabels,
  mapRegionFeatures,
  mapLevel,
  zhCountry,
  regionLabelPane,
  getWorld: () => runtime.world,
  getCityBoundaries: () => runtime.cityBoundaries,
  getPoints: () => runtime.points,
  getRegionLabels: () => regionLabels,
 });

 mapOverview = createMapOverview({
  $,
  map,
  L,
  colors,
  mapLevel,
  getChina: () => runtime.china,
  getWorld: () => runtime.world,
  getCityBoundaries: () => runtime.cityBoundaries,
  getPoints: () => runtime.points,
  getPlaceToggles: () => placeToggles,
  getThemeKey: () => runtime.currentTheme,
  getAllCityBorders: () => runtime.allCityBorders,
  getHighlightCityProvinces: () => runtime.highlightCityProvinces,
  setOverviewLevel: (value) => {
   runtime.overviewLevel = value;
  },
  getOverviewLayers: () => overviewLayers,
  setBoundaryLayer: (value) => {
   boundaryLayer = value;
  },
  getTiles: () => tiles,
  clearMarkers: () => mapPlace.clearMarkers(),
  clearOverview,
  renderCapitals,
  renderRegionLabels,
  drawShanghaiOverview: (...args) => drawShanghaiOverview(...args),
  mapRegionFeatures,
  shortRegionName,
  validCoord,
  bindMapVisit,
  setMapFilter,
 });

 map.on('zoom', (event) => {
  if (event.pinch && mapLevel() !== 'place') $('map').classList.add('vector-pinching');
 });

 map.on('moveend', finishRegionZoom);
 $('map').addEventListener('touchcancel', finishRegionZoom);

 const placeLayerMenu = L.control({ position: 'topright' });
 placeLayerMenu.onAdd = () => {
  placeToggles = createMapLayerMenu(
   'place-layer-control',
   [
    ['heatmap', '热力图'],
    ['aggregate', '聚合'],
   ],
   (name) => placeLayerOptions[name],
   (name, checked) => {
    placeLayerOptions[name] = checked;
    if (name === 'aggregate') store.setJSON(STORAGE_KEYS.placeAggregate, checked);
   },
  );
  const basemap = $('place-basemap-control');
  basemap.classList.add('map-basemap-control');
  placeToggles.append?.(basemap);
  basemap.hidden = false;
  return placeToggles;
 };
 placeLayerMenu.addTo(map);
 const domesticLayerMenu = L.control({ position: 'topright' });
 domesticLayerMenu.onAdd = () => {
  domesticLayerControl = createMapLayerMenu(
   'domestic-layer-control',
   [
    ['all-boundaries', '全部边界'],
    ['highlight-provinces', '高亮省份'],
   ],
   (key) => (key === 'all-boundaries' ? runtime.allCityBorders : runtime.highlightCityProvinces),
   (name, checked) => {
    if (name === 'highlight-provinces') runtime.highlightCityProvinces = checked;
    else {
     runtime.allCityBorders = checked;
     if (checked && !runtime.cityBoundaries) void loadMainMap();
    }
   },
  );
  return domesticLayerControl;
 };
 domesticLayerMenu.addTo(map);
 const shanghaiToggles = L.control({ position: 'topright' });
 shanghaiToggles.onAdd = () => {
  shanghaiLayerControl = createMapLayerMenu(
   'shanghai-layer-control',
   [
    ['metro', '轨道交通'],
    ['roads', '主要道路'],
    ['boundaries', '区行政边界'],
    ['landmarks', '主要地标'],
    ['aggregate', '聚合地点'],
   ],
   (name) => shanghaiLayerOptions[name],
   (name, checked) => {
    shanghaiLayerOptions[name] = checked;
    store.set(STORAGE_KEYS.shanghaiLayers, JSON.stringify(shanghaiLayerOptions));
   },
  );
  return shanghaiLayerControl;
 };
 shanghaiToggles.addTo(map);
 const mainLayerMenus = [placeToggles, domesticLayerControl, shanghaiLayerControl];
 document.addEventListener?.('pointerdown', (event) => {
  for (const menu of mainLayerMenus) if (menu.open && !menu.contains(event.target)) menu.open = false;
 });

 mapShanghai = createMapShanghai({
  $,
  map,
  L,
  E,
  colors,
  getNightMode: () => runtime.nightMode,
  getChina: () => runtime.china,
  getCityBoundaries: () => runtime.cityBoundaries,
  getShanghaiLandmarks: () => shanghaiLandmarks,
  getShanghaiBase: () => shanghaiBase,
  setShanghaiBase: (value) => {
   shanghaiBase = value;
  },
  setOverviewLevel: (value) => {
   runtime.overviewLevel = value;
  },
  getOverviewLayers: () => overviewLayers,
  setBoundaryLayer: (value) => {
   boundaryLayer = value;
  },
  shanghaiAttribution,
  createShanghaiStations,
  regionLabelPane,
  shanghaiClusterPane,
  counts,
  annualVisits,
  visitClusters,
  placeClusterOptions,
  placeVisitIcon,
  placeMarkerGlyph,
  markerNames,
  bindMapVisit,
  setEntityFilter,
  renderRegionLabels,
  showPlaceLabels: (records, group) => mapPlace.showPlaceLabels(records, group, false),
 });
}

async function loadShanghaiLandmarks() {
 if (shanghaiLandmarks) return;
 shanghaiLandmarkRequest ??= fetch('data/shanghai-landmarks.json')
  .then(async (response) => {
   if (!response.ok) throw Error('上海地图数据读取失败');
   shanghaiLandmarks = await response.json();
  })
  .finally(() => {
   shanghaiLandmarkRequest = null;
  });
 await shanghaiLandmarkRequest;
}
const shanghaiAttribution =
 '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">' +
 mapAttribution +
 '</a>';
const shanghaiStationZoom = 14;
function shortMetroLine(name) {
 return name.replace(/号线$/, '');
}
function createShanghaiStations(data) {
 const routes = new Map(data.metro.map((line) => [line.ref, line]));
 return L.layerGroup(
  data.stations.flatMap(({ name, platforms }) =>
   platforms.map(({ ref, coordinates: [lon, lat] }) => {
    const { name: lineName, color } = routes.get(ref);
    return L.circleMarker([lat, lon], {
     radius: 3,
     className: 'shanghai-station-dot',
     color,
     weight: 1,
     fillColor: '#fff',
     fillOpacity: 1,
    }).bindTooltip(E(name) + ' · ' + E(shortMetroLine(lineName)), { direction: 'top', offset: [0, -4] });
   }),
  ),
 );
}
function syncShanghaiStations() {
 const stations = shanghaiBase?.stations;
 if (!stations) return;
 const visible =
  mapLevel() === 'shanghai' &&
  shanghaiLayerOptions.metro &&
  (map.getZoom() >= shanghaiStationZoom || mapScaleDistance(map) < 1000);
 if (visible && !map.hasLayer(stations)) {
  stations.addTo(map);
 }
 if (!visible && map.hasLayer(stations)) stations.remove();
}
function renderShanghaiFeatureLabels(placed, size, decorationsOnly = false) {
 const zoom = map.getZoom();
 if (!shanghaiLandmarks || !Number.isFinite(zoom)) return;
 if (shanghaiLayerOptions.metro && zoom >= shanghaiStationZoom && shanghaiBase) {
  shanghaiBase.stations.eachLayer((marker) => {
   const { x, y } = map.latLngToContainerPoint(marker.getLatLng());
   if (x >= 0 && x <= size.x && y >= 0 && y <= size.y) placed.push({ x, y, w: 8, h: 8 });
  });
 }
 const available = (box) => canPlaceMapLabel(box, size, placed);
 function addLabel(name, point, angle, box, className, color) {
  placed.push(box);
  const icon = L.divIcon({
   className: 'shanghai-feature-label ' + className,
   html:
    '<span style="transform:translate(-50%,-50%) rotate(' +
    angle +
    'deg)' +
    (color && /^#[0-9a-f]{3,8}$/i.test(color) ? ';color:' + color : '') +
    '">' +
    E(name) +
    '</span>',
   iconSize: [0, 0],
   iconAnchor: [0, 0],
  });
  regionLabels.push(
   L.marker(map.containerPointToLatLng(point), {
    pane: regionLabelPane,
    icon,
    interactive: false,
    keyboard: false,
   }).addTo(map),
  );
 }
 const scale = mapScaleDistance(map);
 const frame = $('map').getBoundingClientRect();
 const obstacleSelector = decorationsOnly
  ? '.visit-marker, .place-cluster, .region-label, .station-label span'
  : '.visit-marker, .place-cluster, .close-place-label.is-selected';
 for (const item of $('map').querySelectorAll(obstacleSelector)) {
  const rect = item.getBoundingClientRect();
  placed.push({
   x: (rect.left + rect.right) / 2 - frame.left,
   y: (rect.top + rect.bottom) / 2 - frame.top,
   w: rect.width,
   h: rect.height,
  });
 }
 if (!decorationsOnly && shanghaiLayerOptions.metro && scale < 1600) {
  const shown = new Map();
  const stations = shanghaiLandmarks.stations
   .map((station) => ({ ...station, lines: new Set(station.platforms.map((platform) => platform.ref)).size }))
   .sort((a, b) => b.lines - a.lines);
  for (const { name, platforms, lines } of stations) {
   if (scale >= 1000 && lines < 2) continue;
   for (const {
    coordinates: [lon, lat],
   } of platforms) {
    const { x, y } = map.latLngToContainerPoint([lat, lon]);
    if (shown.get(name)?.some((p) => Math.hypot(p.x - x, p.y - y) < 48)) continue;
    const w = measureMapLabel(name, 12, 6),
     h = 14;
    const options = [
     { x: x + w / 2 + 8, y, w, h },
     { x: x - w / 2 - 8, y, w, h },
     { x, y: y - 12, w, h },
     { x, y: y + 12, w, h },
    ];
    const box = options.find(available);
    if (!box) continue;
    addLabel(name, [box.x, box.y], 0, box, 'station-label');
    if (!shown.has(name)) shown.set(name, []);
    shown.get(name).push({ x, y });
   }
  }
 }
 if (!decorationsOnly) return;
 if (shanghaiLayerOptions.landmarks && scale < 1800) {
  for (const {
   name,
   coordinates: [lon, lat],
  } of shanghaiLandmarks.landmarks) {
   const { x, y } = map.latLngToContainerPoint([lat, lon]);
   const box = { x, y: y - 13, w: measureMapLabel(name, 11, 6), h: 13 };
   if (available(box)) addLabel(name, [x, y - 13], 0, box, 'landmark-label');
  }
 }
 if (zoom >= 13)
  for (const { name, lines } of shanghaiLandmarks.rivers) addLineLabel(name, lines, 'river-label');
 if (scale >= 700) return;
 if (shanghaiLayerOptions.metro) {
  for (const { name, color, lines, sharedLines, branching } of shanghaiLandmarks.metro) {
   if (branching) {
    for (const line of lines) addLineLabel(shortMetroLine(name), [line], 'rail-label', color);
   } else if (!addLineLabel(shortMetroLine(name), lines, 'rail-label', color)) {
    addLineLabel(shortMetroLine(name), sharedLines, 'rail-label', color);
   }
  }
 }
 if (shanghaiLayerOptions.roads) {
  const features = shanghaiLandmarks.features;
  for (const { name, lines } of [
   ...features.filter((f) => f.crossing),
   ...features.filter((f) => !f.crossing),
  ]) {
   addLineLabel(name, lines, 'road-label');
  }
 }
 function addLineLabel(name, lines, className, color) {
  const w = measureMapLabel(name, 11, 4),
   h = 13;
  let best,
   distance = Infinity;
  for (const line of lines) {
   let prev = map.latLngToContainerPoint([line[0][1], line[0][0]]);
   for (let i = 1; i < line.length; i++) {
    const [lon, lat] = line[i];
    const next = map.latLngToContainerPoint([lat, lon]);
    const dx = next.x - prev.x,
     dy = next.y - prev.y;
    const from = prev;
    prev = next;
    const length = Math.hypot(dx, dy);
    if (length < 10) continue;
    const t = Math.max(
     0.15,
     Math.min(0.85, ((size.x / 2 - from.x) * dx + (size.y / 2 - from.y) * dy) / length ** 2),
    );
    const x = from.x + t * dx,
     y = from.y + t * dy;
    const box = {
     x,
     y,
     w: (w * Math.abs(dx) + h * Math.abs(dy)) / length,
     h: (w * Math.abs(dy) + h * Math.abs(dx)) / length,
    };
    const score = Math.hypot(x - size.x / 2, y - size.y / 2);
    if (score >= distance || !available(box)) continue;
    const angle = (((Math.atan2(dy, dx) * 180) / Math.PI + 270) % 180) - 90;
    best = { x, y, angle, box };
    distance = score;
   }
  }
  if (best) addLabel(name, [best.x, best.y], best.angle, best.box, className, color);
  return Boolean(best);
 }
}
const drawShanghaiOverview = () => mapShanghai.drawShanghaiOverview();
let annualDrilldownState = null;
function annualShareOptions(report, privacyInput) {
 const privacy = {
  hidePartners: Boolean(privacyInput?.hidePartners),
  hidePlaces: Boolean(privacyInput?.hidePlaces),
 };
 if (!privacy.hidePlaces && !privacy.hidePartners) return privacy;
 const extraPlaces = [],
  extraPartners = [];
 if (privacy.hidePlaces) {
  const names = new Set();
  const add = (value) => {
   if (typeof value === 'string' && value.trim()) names.add(value.trim());
  };
  const addPairs = (list) => {
   for (const row of list || []) {
    if (Array.isArray(row)) add(row[0]);
    else if (row && typeof row === 'object')
     for (const key of ['name', 'label', 'city', 'location']) add(row[key]);
    else add(row);
   }
  };
  addPairs(report.top);
  addPairs(report.details?.places?.top);
  addPairs(report.details?.places?.newSamples);
  addPairs(report.footprints?.cities);
  addPairs(report.footprints?.unlocatedCities);
  addPairs(report.footprints?.overseas);
  for (const point of report.shanghaiPoints || []) add(point?.name);
  for (const name of report.newPlaces || []) add(name);
  for (const name of report.insights?.revisits || []) add(name);
  add(report.farthestPlace?.name);
  for (const key of ['comparedNew', 'historicalFirst', 'comparedMissing'])
   for (const name of report.yoyChanges?.places?.[key] || []) add(name);
  for (const name of names) {
   const row = baseCoords.get(normalizePlace(name));
   if (row?.aliases) extraPlaces.push(...splitLabels(row.aliases));
  }
 }
 if (privacy.hidePartners) {
  for (const [primary, aliases] of Object.entries(rules.partnerAliases || {}))
   extraPartners.push(primary, ...(Array.isArray(aliases) ? aliases : [aliases]));
  for (const row of report.details?.partners || [])
   if (Array.isArray(row) && row[0]) extraPartners.push(row[0]);
 }
 return { ...privacy, extraPlaces, extraPartners };
}
function showAnnualPlace(name, options) {
 const overlay = $('annual-review');
 if (overlay?.open) annualPlaceScroll = overlay.scrollTop;
 placeInsights.showPlace(name, options);
}
const partnerDetailUi = createPartnerDetail({
 $,
 allCountedRows,
 currentCountedRows,
 showAnnualPlace,
 showEventDetails,
 eventDetail,
 filterFromEventDetail,
 setEntityFilter,
 canEdit: () => !mobileSource,
 getPartnerAliases: () => rules.partnerAliases || {},
 savePartnerAliases: (next, options) => persistPartnerAliases(next, options),
});
const { openPartnerDetails } = partnerDetailUi;
const annualDetailPanel = createAnnualDetailPanel({
 $,
 reviewEvents,
 annualRowsForDay,
 annualRowsForMonth,
 getBaseCoords: () => baseCoords,
 getAnnualView: () => annualView,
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
});
const {
 setAnnualTitle,
 annualMonthMetricValues,
 annualDetailSource,
 annualMonthBarEntries,
 annualMonthBarValue,
 setupAnnualMonths,
 setupAnnualDetail,
} = annualDetailPanel;
const annualCards = createAnnualCards({
 $,
 entityIcon,
 getAnnualReviewMetric: () => annualDetailPanel.getReviewMetric(),
 formatMemoryDay,
 formatMemoryDistance,
 annualDetailSource,
 openAnnualEventList,
 openAnnualDay,
 openAnnualRowList,
 openPartnerDetails,
 showAnnualPlace,
});
const { reviewStatCards, reviewHighlights, annualOverviewHtml, annualYoyHtml } = annualCards;

function annualRowsForDay(day, rows) {
 const unique = new Map();
 for (const row of rows || []) {
  if (!row || row.day !== day || unique.has(row.event)) continue;
  unique.set(row.event, row);
 }
 return [...unique.values()];
}
function annualRowsForMonth(year, month, rows) {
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
     showEventDetails(item.event, button, { day: item.day, ...(source ? { source } : {}) });
    };
   }
  },
 };
}
function openAnnualEventList(title, entries, trigger, rows, period, source) {
 openAnnualDrilldown(annualInlineEventsView(title, entries, rows, period, source), { trigger });
}
function openAnnualRowList(title, entries, trigger, rows, period, source) {
 openAnnualEventList(title, entries, trigger, rows, period, source);
}
function syncAnnualYearExpanded() {
 const active = annualDrilldownState?.trigger;
 const attr = active?.hasAttribute?.('data-annual-year')
  ? 'data-annual-year'
  : active?.hasAttribute?.('data-annual-overview-year')
    ? 'data-annual-overview-year'
    : '';
 const value = attr ? active.getAttribute(attr) : '';
 for (const button of $('annual-body')?.querySelectorAll?.(
  '[data-annual-year], [data-annual-overview-year]',
 ) || []) {
  const expanded = Boolean(attr && button.hasAttribute(attr) && button.getAttribute(attr) === value);
  button.setAttribute('aria-expanded', String(expanded));
 }
}
function openAnnualYearRecords(year, trigger, rows, period) {
 if (annualDrilldownState?.trigger === trigger) {
  closeAnnualDrilldown();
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
  annualDetailSource(period, rows, null, null, year),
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
  annualDetailSource(period, rows, null, day),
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
  source || annualDetailSource(period, rows, month, null, year),
 );
}
function bindAnnualDayCells(root, rows, period) {
 for (const cell of root?.querySelectorAll?.('[data-annual-year-month]') || []) {
  const [year, month] = cell.dataset.annualYearMonth.split('-').map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month)) continue;
  const openCell = () =>
   openAnnualMonth(
    year,
    month - 1,
    cell,
    rows,
    period,
    annualDetailSource(period, rows, month - 1, null, year),
   );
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
}
function bindAnnualYoyDetails(root, report, period, rows, previousRows = []) {
 const changes = report.yoyChanges;
 if (!changes) return;
 for (const button of root?.querySelectorAll?.('[data-yoy-detail]') || []) {
  button.onclick = () => {
   const kind = button.dataset.yoyDetail;
   const source = annualDetailSource(period, rows);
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
  const action = annualCards.annualMemoryActions[Number(card.dataset.memoryAction)];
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
function setAnnualTriggerActive(trigger, active) {
 if (!trigger?.classList) return;
 trigger.classList.toggle('annual-trigger-active', active);
 if (active) {
  if (trigger.matches?.('button, [role="button"]')) trigger.setAttribute('aria-expanded', 'true');
 } else if (trigger.hasAttribute('aria-expanded')) {
  trigger.setAttribute('aria-expanded', 'false');
 }
}
function removeAnnualInlineHost(panel) {
 const host = panel?.closest?.('tr.annual-inline-row');
 if (!host) return;
 panel.remove();
 const td = host.querySelector('td');
 if (!td || !td.children.length) host.remove();
}
function placeAnnualInlinePanel(panel, trigger) {
 removeAnnualInlineHost(panel);
 if (!trigger?.closest) {
  $('annual-body')?.append(panel);
  return;
 }
 const tableRow = trigger.closest('tr');
 if (tableRow?.parentElement) {
  const host = document.createElement('tr');
  host.className = 'annual-inline-row';
  const cell = document.createElement('td');
  cell.colSpan = tableRow.children?.length || 5;
  host.append(cell);
  cell.append(panel);
  tableRow.insertAdjacentElement('afterend', host);
  return;
 }
 const memory = trigger.closest('.annual-memory-item[data-memory-action]');
 if (memory?.parentElement) {
  memory.insertAdjacentElement('afterend', panel);
  return;
 }
 const yearBar = trigger.closest('.annual-year-bar');
 if (yearBar) {
  (yearBar.closest('.annual-year-bars') || yearBar.parentElement)?.insertAdjacentElement('afterend', panel);
  return;
 }
 const heat = trigger.closest('.annual-heatmap-panel');
 if (heat) {
  heat.insertAdjacentElement('afterend', panel);
  return;
 }
 if (trigger.matches?.('.annual-row, .annual-partner-row') && trigger.parentElement) {
  trigger.insertAdjacentElement('afterend', panel);
  return;
 }
 const categoryGroup = trigger.closest('.annual-category-rank, .annual-bar-more');
 if (categoryGroup && trigger.hasAttribute('data-annual-category')) {
  categoryGroup.insertAdjacentElement('afterend', panel);
  return;
 }
 const row = trigger.closest('li');
 if (row?.parentElement) {
  row.insertAdjacentElement('afterend', panel);
  return;
 }
 const mod = trigger.closest(
  '.annual-module, .annual-overview-panel, .annual-memory-panel, .annual-summary, .annual-year-distribution, .annual-first-places',
 );
 const yoy = trigger.closest?.('#annual-yoy');
 if (yoy) {
  yoy.insertAdjacentElement('afterend', panel);
  return;
 }
 const body = mod?.querySelector(':scope > .annual-module-body') || mod;
 if (body) body.append(panel);
 else $('annual-body')?.append(panel);
}
function renderAnnualDrilldown() {
 const state = annualDrilldownState;
 if (!state?.view) return;
 const body = $('annual-drilldown-body');
 if (body) {
  body.innerHTML = state.view.html || '';
  body.hidden = false;
  state.view.bind?.(body);
 }
}
function openAnnualDrilldown(view, { trigger = document.activeElement } = {}) {
 if (!view) return;
 const panel = $('annual-drilldown');
 if (!panel) return;
 if (annualDrilldownState?.trigger === trigger) {
  closeAnnualDrilldown();
  return;
 }
 if (annualDrilldownState) closeAnnualDrilldown({ restoreFocus: false, restoreScroll: false });
 annualDrilldownState = { view, trigger, scrollTop: $('annual-review')?.scrollTop ?? 0 };
 setAnnualTriggerActive(trigger, true);
 panel.classList.add('annual-inline-detail');
 panel.hidden = false;
 placeAnnualInlinePanel(panel, trigger);
 const body = $('annual-body');
 if (body) body.hidden = false;
 const overlay = $('annual-review');
 if (overlay) overlay.dataset.annualView = 'overview';
 renderAnnualDrilldown();
 syncAnnualYearExpanded();
}
function closeAnnualDrilldown({ restoreFocus = true, restoreScroll = true } = {}) {
 const state = annualDrilldownState;
 if (!state) return;
 annualDrilldownState = null;
 setAnnualTriggerActive(state.trigger, false);
 const overlay = $('annual-review');
 const panel = $('annual-drilldown');
 if (panel) {
  const panelBody = $('annual-drilldown-body');
  removeAnnualInlineHost(panel);
  panel.hidden = true;
  panel.classList.remove('annual-inline-detail');
  if (panelBody) panelBody.innerHTML = '';
  if (overlay?.append && panel.parentElement !== overlay) overlay.append(panel);
 }
 const body = $('annual-body');
 if (body) body.hidden = false;
 if (overlay) overlay.dataset.annualView = 'overview';
 syncAnnualYearExpanded();
 if (
  restoreScroll &&
  overlay &&
  Number.isFinite(state.scrollTop) &&
  Math.abs(overlay.scrollTop - state.scrollTop) > 0.5
 )
  overlay.scrollTop = state.scrollTop;
 if (restoreFocus) {
  const target = state.trigger?.isConnected
   ? state.trigger
   : $('annual-body')?.querySelector('[data-annual-stat]');
  target?.focus?.({ preventScroll: true });
 }
}
function annualDrilldownBack() {
 closeAnnualDrilldown();
}
let annualMapResize;
let annualRenderer;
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
 annualMapResize?.disconnect();
 const previous = mapRefresh ? annualView : null;
 const previousShanghaiView = annualView?.shanghaiView === 'center' ? 'center' : 'city';
 const overlay = $('annual-review');
 const keepDrilldown = mapRefresh && Boolean(annualDrilldownState);
 const yoyWasOpen = mapRefresh && Boolean($('annual-yoy')?.open);
 if (!keepDrilldown) closeAnnualDrilldown({ restoreFocus: false });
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
 $('annual-status').textContent = '';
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
 if (annualNotice) $('annual-status').textContent = annualNotice;
 if (!period) {
  $('annual-body').innerHTML = '<p class="annual-note">开始日期须早于或等于结束日期。</p>';
  $('annual-export').disabled = true;
  $('annual-export').onclick = null;
  restoreAnnualScroll(overlay, scrollSnapshot);
  return;
 }
 if (!$('annual-map-retry').hidden)
  $('annual-status').textContent = '地图加载失败，仍可导出数据洞察；全国足迹与上海足迹暂不可用。联网后重试。';
 const mapsReady = Boolean(annualRenderer && runtime.china && runtime.cityBoundaries && shanghaiLandmarks);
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
  shanghaiLandmarks?.features?.some((feature) => feature.name === '内环高架'),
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
 if (!source.length) {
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
 if (mountMapsOnly) {
  const marker = '<div id="annual-footprint"';
  const at = annualBodyHtml.indexOf(marker);
  const mapHtml = at >= 0 ? annualBodyHtml.slice(at) : '';
  if (mapHtml) {
   const existing = $('annual-footprint');
   if (existing) existing.outerHTML = mapHtml;
   else $('annual-body').insertAdjacentHTML('beforeend', mapHtml);
  }
 } else {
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
      await import('./lib/share-card.js');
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
   $('annual-status').textContent =
    '地图加载失败，仍可导出数据洞察；全国足迹与上海足迹暂不可用。联网后重试。';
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
 if (overseasEntries.length && !runtime.world) {
  void loadWorld(false)
   .then(() => {
    if (overlay.open && annualView?.mapsReady) annualView.refreshMaps?.();
   })
   .catch(() => {});
 }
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
  return drawShanghaiMap(target, runtime.cityBoundaries, shanghaiLandmarks, report.shanghaiPoints, {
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
  if (typeof ResizeObserver !== 'function') return;
  annualMapResize = new ResizeObserver(() => {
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
  annualMapResize.observe(mapsEl || nationalMap);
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
   ({ box }) => box && lx >= box.left - 1 && lx <= box.right + 1 && ly >= box.top - 1 && ly <= box.bottom + 1,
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
     await import('./lib/share-card.js');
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
      shanghaiLandmarks,
      mapPoints,
      {
       ...shanghaiOptions,
       view: 'center',
       districtLabels: (shanghai.districtLabels = []),
       detailDotRadius: 5.6,
      },
     );
     drawShanghaiMap(shanghai.locator, runtime.cityBoundaries, shanghaiLandmarks, mapPoints, {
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
const reportPreview = createReportPreview({ $, clearTripExportMap });
const { openReportPreview, prepareReportPreview } = reportPreview;

let annualOpenRequest = 0;
let annualHistoryPushed = false;
let tripHistoryPushed = false;
let overlayHistoryClosing = null;
let overlayHistorySwitching = false;
const historyBase = () => (history.state && typeof history.state === 'object' ? { ...history.state } : {});
function pushAnnualHistory() {
 if (annualHistoryPushed || !mobileNavigation?.matches) return;
 ensureAnnualHistory();
}
function ensureAnnualHistory() {
 if (!mobileNavigation?.matches) return;
 if (history.state?.atlasAnnual) {
  annualHistoryPushed = true;
  return;
 }
 if (history.state?.atlasTrip) {
  const rest = { ...history.state };
  delete rest.atlasTrip;
  delete rest.atlasTripSource;
  delete rest.atlasTripPane;
  history.replaceState({ ...rest, atlasAnnual: true }, '');
  tripHistoryPushed = false;
  annualHistoryPushed = true;
  return;
 }
 history.pushState({ ...historyBase(), atlasAnnual: true }, '');
 annualHistoryPushed = true;
}
function ensureTripHistory() {
 if (!mobileNavigation?.matches) return;
 if (history.state?.atlasTrip) {
  tripHistoryPushed = true;
  return;
 }
 const source = tripReturnSource?.type || 'page';
 const pane = tripReturnSource?.pane || document.body.dataset.mobilePane || 'home';
 if (history.state?.atlasAnnual) {
  const rest = { ...history.state };
  delete rest.atlasAnnual;
  history.replaceState({ ...rest, atlasTrip: true, atlasTripSource: source, atlasTripPane: pane }, '');
  annualHistoryPushed = false;
  tripHistoryPushed = true;
  return;
 }
 history.pushState({ ...historyBase(), atlasTrip: true, atlasTripSource: source, atlasTripPane: pane }, '');
 tripHistoryPushed = true;
}
function syncAnnualHistoryOnClose() {
 if (overlayHistorySwitching || !annualHistoryPushed) return;
 annualHistoryPushed = false;
 if (history.state?.atlasAnnual) {
  overlayHistoryClosing = 'annual';
  history.back();
 }
}
function syncTripHistoryOnClose() {
 if (overlayHistorySwitching || !tripHistoryPushed) return;
 tripHistoryPushed = false;
 if (history.state?.atlasTrip) {
  overlayHistoryClosing = 'trip';
  history.back();
 }
}
const dialogOpenOrder = [];
function closeTripChildDialog() {
 const parent = dialogOpenOrder.indexOf($('trip-dialog'));
 if (parent >= 0) {
  for (let i = dialogOpenOrder.length - 1; i > parent; i--) {
   const dialog = dialogOpenOrder[i];
   if (!dialog.open || !dialog.isConnected) continue;
   dialog.close();
   return true;
  }
 }
 for (const id of [
  'report-preview-dialog',
  'event-detail-dialog',
  'partner-detail-dialog',
  'place-detail-dialog',
  'editor',
 ]) {
  const dialog = $(id);
  if (dialog?.open) {
   dialog.close();
   return true;
  }
 }
 return false;
}
function closeAnnualChildDialog() {
 const parent = dialogOpenOrder.indexOf($('annual-review'));
 if (parent < 0) return false;
 for (let i = dialogOpenOrder.length - 1; i > parent; i--) {
  const dialog = dialogOpenOrder[i];
  if (!dialog.open || !dialog.isConnected) continue;
  dialog.close();
  return true;
 }
 return false;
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
 const inlinePanel = annualDrilldownState ? $('annual-drilldown') : null;
 const inlineTrigger = annualDrilldownState?.trigger || null;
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
 if (inlinePanel && annualDrilldownState) {
  const nextTrigger = inlineTrigger ? replacement(inlineTrigger) : null;
  if (nextTrigger) {
   setAnnualTriggerActive(annualDrilldownState.trigger, false);
   annualDrilldownState.trigger = nextTrigger;
   setAnnualTriggerActive(nextTrigger, true);
   placeAnnualInlinePanel(inlinePanel, nextTrigger);
  } else if (body?.append) {
   setAnnualTriggerActive(annualDrilldownState.trigger, false);
   body.append(inlinePanel);
  }
  inlinePanel.hidden = false;
 }
 if (annualDrilldownState?.trigger && !annualDrilldownState.trigger.isConnected) {
  annualDrilldownState.trigger =
   replacement(annualDrilldownState.trigger) || $('annual-body').querySelector('[data-annual-stat]');
 }
 if (inBody) {
  (
   replacement(active) ||
   $('annual-body').querySelector('[data-annual-stat][aria-pressed="true"]') ||
   $('annual-title-choice')
  )?.focus({ preventScroll: true });
 }
 if (inInlinePanel && annualDrilldownState) active.focus({ preventScroll: true });
 if (annualView.renderPreview) reportPreview.refreshAnnualPreview();
}
async function loadAnnualMaps(request) {
 const overlay = $('annual-review');
 const retry = $('annual-map-retry');
 const status = $('annual-status');
 const current = () => overlay.open && request === annualOpenRequest;
 retry.hidden = true;
 status.textContent = '正在加载地图边界…';
 const coreLoads = await Promise.allSettled([
  loadChina(),
  loadCityBoundaries(false),
  loadShanghaiLandmarks(),
  import('./lib/annual-review.js').then((renderer) => {
   annualRenderer = renderer;
  }),
 ]);
 if (!current()) return;
 const failed = () => {
  status.textContent = '地图加载失败，仍可导出数据洞察；全国足迹与上海足迹暂不可用。联网后重试。';
  retry.hidden = false;
  if (!annualView?.mapsReady) refreshAnnualData();
  return;
 };
 if (coreLoads.some(({ status }) => status === 'rejected')) {
  failed();
  return;
 }
 if (annualView?.needsWorld && !runtime.world) {
  status.textContent = '正在加载地图边界…';
  try {
   await loadWorld(false);
  } catch {
   if (!current()) return;
   failed();
   return;
  }
  if (!current()) return;
 }
 status.textContent = '';
 if (!annualView?.mapsReady) refreshAnnualData();
 else annualView.refreshMaps?.();
}
$('annual-map-retry').onclick = () => void loadAnnualMaps(annualOpenRequest);
function annualStateInputs() {
 return {
  source,
  rules,
  yearMin,
  yearMax,
  timelineEvents,
  split: $('split-trip-days').checked,
  merge: $('merge-same-day').checked,
  recurring: $('recurring').checked,
  exclude: $('exclude').checked,
  visibleDay: visibleDayKey(),
  baseCoords,
  china: runtime.china,
  cityBoundaries: runtime.cityBoundaries,
  shanghaiLandmarks,
  world: runtime.world,
  mapOptions: JSON.stringify(reviewMapOptions),
 };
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
  !annualDrilldownState &&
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
  pushAnnualHistory();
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
 $('annual-status').textContent = '正在加载地图边界…';
 $('annual-map-retry').hidden = true;
 rememberFootprintPosition();
 overlay.showModal();
 pushAnnualHistory();
 overlay.scrollTop = 0;
 $('annual').setAttribute('aria-pressed', 'true');
 const mapLoad = loadAnnualMaps(request);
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
   if (!annualView?.mapsReady) $('annual-status').textContent = '正在加载地图边界…';
   if (overlay.open && request === annualOpenRequest) focusAnnualEntry();
  }
 } finally {
  if (request === annualOpenRequest) body.setAttribute('aria-busy', 'false');
 }
 await mapLoad;
}
$('annual').onclick = openAnnualReview;
for (const type of ['gesturestart', 'gesturechange'])
 $('annual-review').addEventListener(type, (event) => event.preventDefault(), { passive: false });
$('annual-review').addEventListener('click', (event) => {
 const state = annualDrilldownState;
 if (!state || state.trigger?.contains(event.target) || event.target.closest('#annual-drilldown')) return;
 closeAnnualDrilldown({ restoreFocus: false, restoreScroll: false });
});
$('annual-review').addEventListener('cancel', (event) => {
 if (!annualDrilldownState) return;
 event.preventDefault();
 annualDrilldownBack();
});
window.addEventListener('popstate', () => {
 if (overlayHistoryClosing) {
  overlayHistoryClosing = null;
  if ($('trip-dialog').open) {
   if (!history.state?.atlasTrip) {
    tripHistoryPushed = false;
    ensureTripHistory();
   }
  } else if ($('annual-review').open) {
   if (!history.state?.atlasAnnual) {
    annualHistoryPushed = false;
    ensureAnnualHistory();
   }
  }
  return;
 }
 const trip = $('trip-dialog');
 if (trip?.open) {
  if (!tripHistoryPushed) {
   if (history.state?.atlasTrip) tripHistoryPushed = true;
   else return;
  }
  if (history.state?.atlasTrip) return;
  const hadChild = closeTripChildDialog();
  if (hadChild) {
   tripHistoryPushed = false;
   ensureTripHistory();
   return;
  }
  tripHistoryPushed = false;
  trip.close();
  return;
 }
 const overlay = $('annual-review');
 if (!overlay?.open) {
  annualHistoryPushed = false;
  return;
 }
 if (!annualHistoryPushed) return;
 if (history.state?.atlasAnnual) return;
 let handled = closeAnnualChildDialog();
 if (!handled && annualDrilldownState) {
  annualDrilldownBack();
  handled = true;
 }
 if (handled) {
  ensureAnnualHistory();
  return;
 }
 annualHistoryPushed = false;
 overlay.close();
});
$('annual-close').onclick = () => $('annual-review').close();
$('annual-review').onclose = () => {
 if ($('annual-review').open) return;
 closeAnnualDrilldown({ restoreFocus: false });
 annualCollapsedModules.clear();
 restoreFootprintPosition();
 $('annual').setAttribute('aria-pressed', 'false');
 annualMapResize?.disconnect();
 syncAnnualHistoryOnClose();
};
const mobileNavigation = globalThis.matchMedia?.(
 '(max-width: 650px), (max-height: 540px) and (orientation: landscape) and (pointer: coarse)',
);
// Keep a mobile entry until dismissal even if the viewport widens.
mobileNavigation?.addEventListener?.('change', () => {
 if ($('annual-review').open) pushAnnualHistory();
 if ($('trip-dialog').open) ensureTripHistory();
});
let placePageScroll = 0;
function focusPaneResult(pane) {
 if (pane === 'home') {
  const empty =
   $('events')?.querySelector('.empty button.primary') || $('events')?.querySelector('.empty button');
  if (empty) {
   empty.focus?.({ preventScroll: true });
   return;
  }
  const title = $('eventtitle');
  if (title) {
   if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
   title.focus?.({ preventScroll: true });
  }
  return;
 }
 const id =
  pane === 'places'
   ? 'places-title'
   : pane === 'trips'
     ? 'trip-title'
     : pane === 'annual'
       ? 'annual-title'
       : null;
 const title = id ? $(id) : null;
 if (title) {
  if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
  title.focus?.({ preventScroll: true });
 }
}
function setMobilePane(pane) {
 if (!mobileNavigation?.matches) return;
 if (document.body.dataset.mobilePane === 'places' && pane !== 'places') placePageScroll = window.scrollY;
 document.body.dataset.mobilePane = pane;
 for (const button of document.querySelectorAll(
  '.mobile-nav[data-mobile-view="home"] [data-mobile-target]',
 )) {
  if (button.dataset.mobileTarget === pane) button.setAttribute('aria-current', 'page');
  else button.removeAttribute('aria-current');
 }
}
let footprintPosition;
function rememberFootprintPosition() {
 if (!mobileNavigation?.matches || footprintPosition) return;
 footprintPosition = { page: window.scrollY, events: $('eventlist-body').scrollTop };
}
function restoreFootprintPosition() {
 if (
  !footprintPosition ||
  $('trip-dialog').open ||
  $('annual-review').open ||
  document.body.dataset.mobilePane === 'places'
 )
  return;
 const { page, events } = footprintPosition;
 footprintPosition = null;
 $('eventlist-body').scrollTop = events;
 if (window.scrollY !== page) window.scrollTo({ top: page, behavior: 'instant' });
}
const mobileViews = [
 ['home', '事件', 'home'],
 ['places', '地点', 'place'],
 ['trips', '行程', 'trip'],
 ['annual', '回顾', 'history'],
];
for (const nav of document.querySelectorAll('[data-mobile-view]')) {
 const current = nav.dataset.mobileView;
 nav.innerHTML = mobileViews
  .map(
   ([view, label, icon]) =>
    '<button type="button" data-mobile-target="' +
    view +
    '"' +
    (view === current ? ' aria-current="page"' : '') +
    (view === 'home'
     ? ''
     : ' aria-controls="' +
       (view === 'trips' ? 'trip-dialog' : view === 'places' ? 'places' : 'annual-review') +
       '"') +
    '>' +
    entityIcon(icon) +
    '<span>' +
    label +
    '</span></button>',
  )
  .join('');
 nav.onclick = (event) => {
  const target = event.target.closest('[data-mobile-target]')?.dataset.mobileTarget;
  if (!target) return;
  const keyboard = event.detail === 0;
  if (target === 'home' || target === 'places') {
   if (current === 'trips') $('trip-dialog').close();
   if (current === 'annual') $('annual-review').close();
   if (target === 'home') {
    setMobilePane('home');
    restoreFootprintPosition();
   } else openPlacesInsights();
   if (keyboard) focusPaneResult(target);
   return;
  }
  if (target === current) return;
  if (current === 'trips') {
   overlayHistorySwitching = true;
   $('trip-dialog').close();
   overlayHistorySwitching = false;
  }
  if (current === 'annual') {
   overlayHistorySwitching = true;
   $('annual-review').close();
   overlayHistorySwitching = false;
  }
  if (target === 'trips')
   void openTrips(undefined, { resume: true }).then(() => keyboard && focusPaneResult('trips'));
  else void openAnnualReview().then(() => keyboard && focusPaneResult('annual'));
 };
}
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
const savedViews = createSavedViews({
 $,
 E,
 entityIcon,
 range: () => runtime.selectedRange,
 filters: () => runtime.activeCriteria,
 draft: () => ({ query: $('search').value.trim(), criterion: runtime.draftCriterion }),
 recentRange: recentTimeRange,
 notify: toast.show,
 matchRegion: (scope, id, name) => matchesRegion(scope, id, pos(name)),
 apply: (range, criteria) => {
  setMobilePane('home');
  changeFilters('已应用常用筛选', () => {
   runtime.selectedRange = normalizeDateRange(range);
   runtime.activeCriteria = criteria;
   $('search').value = '';
  });
 },
});
createCommandPalette({
 $,
 extraCommands: () => savedViews.commands(),
 openAnnualReview,
 openTrips,
 openSettings: () => $('toggle-settings').click(),
 openRank: () => {
  if (!rankDrawerOpen) drawer(true);
 },
 openPlaces: () => openPlacesInsights(),
 toggleNight: () => setNightPreference(runtime.nightMode ? 'day' : 'night'),
 applyTheme: (key) => applyTheme(key),
 setTimeRange,
 expandTimeline: () => setSectionCollapsed('timeline', false),
 setEntityFilter: (field, name) => setEntityFilter(field, name),
 getYears: () => {
  const { min, max } = annualYears();
  const years = [];
  for (let year = max; year >= min && years.length < 12; year--) years.push(year);
  return years;
 },
 getPlaces: () => [...new Set(reference.places.map((place) => place.location))],
 getThemes: () => Object.entries(palettes).map(([key, value]) => [key, value.name]),
 clearFilters: resetFilters,
 focusSearch,
 notify: (message) => toast.show(message),
});

function setupDialogDocking() {
 if (typeof document === 'undefined' || typeof MutationObserver !== 'function' || !document.body) return;
 const mainIds = new Set(['trip-dialog', 'annual-review']);
 const overlayIds = new Set(['report-preview-dialog']);
 const isDockable = (dialog) =>
  Boolean(
   dialog?.tagName === 'DIALOG' &&
   dialog.classList?.contains('atlas-dialog') &&
   !mainIds.has(dialog.id) &&
   !overlayIds.has(dialog.id) &&
   !dialog.classList.contains('report-preview-dialog'),
  );
 const openOrder = dialogOpenOrder;
 const clearDialog = (dialog) => {
  dialog.classList.remove('is-docked-right');
  dialog.style.removeProperty('--dock-left');
  dialog.style.removeProperty('--dock-top');
 };
 const clearAll = () => {
  for (const dialog of document.querySelectorAll('dialog.atlas-dialog.is-docked-right')) clearDialog(dialog);
 };
 const mainDialog = () => {
  const annual = $('annual-review');
  if (annual?.open) return annual;
  const trip = $('trip-dialog');
  return trip?.open ? trip : null;
 };
 let frame = 0;
 const layout = () => {
  frame = 0;
  for (let index = openOrder.length - 1; index >= 0; index--) {
   const dialog = openOrder[index];
   if (!dialog?.open || !dialog.isConnected) {
    openOrder.splice(index, 1);
    if (dialog) clearDialog(dialog);
   }
  }
  for (const dialog of document.querySelectorAll('dialog.atlas-dialog.is-docked-right')) {
   if (!dialog.open || !isDockable(dialog)) clearDialog(dialog);
  }
  const main = mainDialog();
  if (!main || mobileNavigation?.matches || !openOrder.length) {
   clearAll();
   return;
  }
  clearAll();
  const mainRect = main.getBoundingClientRect();
  const gap = 12;
  const margin = 12;
  const left = Math.round(mainRect.right + gap);
  const availableWidth = window.innerWidth - left - margin;
  const top = Math.max(margin, Math.round(mainRect.top));
  const availableHeight = window.innerHeight - top - margin;
  if (availableWidth <= 0 || availableHeight <= 0) return;
  const measured = [];
  let usedHeight = 0;
  let fits = true;
  for (const dialog of openOrder) {
   if (!isDockable(dialog)) continue;
   const rect = dialog.getBoundingClientRect();
   if (!rect.width || !rect.height) continue;
   if (rect.width > availableWidth) fits = false;
   usedHeight += rect.height + (measured.length ? gap : 0);
   measured.push({ dialog, height: rect.height });
  }
  if (!measured.length || !fits || usedHeight > availableHeight) return;
  let y = top;
  for (const { dialog, height } of measured) {
   dialog.classList.add('is-docked-right');
   dialog.style.setProperty('--dock-left', left + 'px');
   dialog.style.setProperty('--dock-top', Math.round(y) + 'px');
   y += height + gap;
  }
 };
 const schedule = () => {
  if (frame) return;
  frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(layout) : setTimeout(layout, 0);
 };
 const syncOrder = (dialog) => {
  if (!dialog || dialog.tagName !== 'DIALOG') return;
  const index = openOrder.indexOf(dialog);
  if (index >= 0) openOrder.splice(index, 1);
  if (dialog.open) openOrder.push(dialog);
  if (!dialog.open || !isDockable(dialog)) clearDialog(dialog);
  schedule();
 };
 for (const dialog of document.querySelectorAll('dialog.atlas-dialog')) {
  if (dialog.open) syncOrder(dialog);
 }
 const observer = new MutationObserver((mutations) => {
  let changed = false;
  for (const mutation of mutations) {
   if (
    mutation.type === 'attributes' &&
    mutation.attributeName === 'open' &&
    mutation.target?.tagName === 'DIALOG'
   ) {
    syncOrder(mutation.target);
    changed = true;
   } else if (mutation.type === 'childList') {
    for (const node of mutation.addedNodes || []) {
     if (node?.nodeType !== 1) continue;
     if (node.tagName === 'DIALOG' && node.open) {
      syncOrder(node);
      changed = true;
     } else if (node.querySelectorAll) {
      for (const dialog of node.querySelectorAll('dialog.atlas-dialog')) {
       if (dialog.open) {
        syncOrder(dialog);
        changed = true;
       }
      }
     }
    }
   }
  }
  if (changed) schedule();
 });
 observer.observe(document.body, {
  subtree: true,
  attributes: true,
  attributeFilter: ['open'],
  childList: true,
 });
 globalThis.addEventListener?.('resize', schedule, { passive: true });
 globalThis.visualViewport?.addEventListener?.('resize', schedule, { passive: true });
 if (typeof ResizeObserver === 'function') {
  const resizeObserver = new ResizeObserver(schedule);
  for (const id of mainIds) {
   const dialog = $(id);
   if (dialog) resizeObserver.observe(dialog);
  }
 }
}
setupDialogDocking();

setupShortcuts();

async function startAtlas() {
 let placesReady = false;
 const placeRequest = Promise.allSettled([
  readCSV().then(() => {
   placesReady = true;
  }),
 ]);
 const [config, calendar] = await Promise.allSettled([readConfigFiles(), fetchCalendar()]);
 const placesReadyAtFirstRender = placesReady;
 renderBlacklist();
 let calendarError = calendar.status === 'rejected' ? calendar.reason : null;
 if (calendar.status === 'fulfilled') {
  try {
   load(calendar.value, false, true);
  } catch (error) {
   calendarError = error;
  }
 }
 reportSource('calendar', calendarError);
 const [places] = await placeRequest;
 placeSourcePending = false;
 placeInsights.invalidate();
 if (!calendarError && !placesReadyAtFirstRender) refresh({ deferPanels: true });
 reportSource('places', places.status === 'rejected' ? places.reason : null);
 reportSource('blacklist', config.status === 'rejected' ? config.reason : null);
 if (calendarError) {
  const message =
   calendarError.status === 404
    ? mobileImport
      ? '导入 ICS 日历后即可查看时间分布。'
      : '请把 calendar.ics 放到 atlas-data，然后重新读取。'
    : calendarError.status
      ? sourceErrorHelp('calendar', calendarError)
      : calendarError.message || sourceErrorHelp('calendar', calendarError);
  $('events').innerHTML = emptyState({
   icon: 'calendar-day',
   text: message,
   action:
    '<button type="button" class="primary" data-retry-calendar>重试读取</button><button type="button" data-open-source-settings>打开数据设置</button>',
   role: 'status',
  });
  $('events')
   .querySelector('[data-retry-calendar]')
   ?.addEventListener('click', () => {
    document.querySelector('[data-meta="calendar"]')?.click();
   });
  $('events').querySelector('[data-open-source-settings]')?.addEventListener('click', openDataSettings);
  draw();
 }
 if (!mobileSource || mobileImport) void updateDataTimes();
}
if (globalThis.L?.markerClusterGroup) initializeMap();
await startAtlas();
if (mobileImport) {
 try {
  const response = await fetch('api/package-result', { method: 'POST' });
  if (response.ok) {
   const result = await response.json();
   if (result) {
    const parts = [];
    if (result.updated.length) parts.push('已导入 ' + result.updated.join('、'));
    if (result.unchanged.length) parts.push(result.unchanged.join('、') + '无变化');
    if (result.skipped.length) parts.push('已跳过' + result.skipped.join('、') + '，保留原数据');
    if (parts.length) showSourceToast(parts.join('，'));
   }
  }
 } catch {}
}
if (
 document.body?.classList?.contains?.('drawer-closed') &&
 !globalThis.matchMedia?.('(max-width: 650px)').matches
)
 setTimeout(() => openPlacesInsights(), 1000);
(() => {
 const level = new URLSearchParams(globalThis.location?.search).get('level');
 if (['place', 'shanghai', 'domestic', 'country'].includes(level)) {
  $('level').value = level;
  if ($('map-body').hidden) setSectionCollapsed('map', false);
  else void loadMainMap();
 } else if (!$('map-body').hidden) {
  setTimeout(loadMainMap, 0);
 }
})();
(() => {
 try {
  const ay = new URLSearchParams(location.search).get('annual');
  if (ay)
   setTimeout(() => {
    openAnnualReview();
   }, 500);
 } catch {}
})();

// 导出地点范围数据，供 tests/runtime-test.mjs 直接校验「当前范围」与「全部范围」两种口径；
// 浏览器页面只依赖模块的副作用，不使用这些导出。
export { getLibraryPlaces, rangePlaceCounts };
