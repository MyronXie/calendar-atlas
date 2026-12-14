// Annual-review data layer: period resolution, event selection, visit/stat aggregation.
// Rendering stays in app.js; shared mutable state is read through getters.
import { normalizePlace } from '../lib/organize.js';
import { shortRegionName } from '../lib/geo.js';
import { cityKey, shanghaiName, shanghaiMapPlaces } from '../lib/map-shared.js';
import { occurrenceCounts, occurrenceDays } from '../lib/travel.js';
import { reviewMapOptions } from './state.js';
import { canonCountry } from '../lib/country-names.js';

const provinceCities = new Set(['北京市', '上海市', '天津市', '重庆市', '香港特别行政区', '澳门特别行政区']);
const reviewDateFormat = (date) =>
 date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';

export function createAnnualData({
 $,
 ensureTimelineYears,
 ensureTimeline,
 expand,
 applyRules,
 getSource,
 getTimelineEvents,
 getYearBounds,
 getRules,
 getChina,
 getCityBoundaries,
 getBaseCoords,
 pos,
 getAvailableYears,
 activityStats,
 getNow = () => new Date(),
}) {
 function annualYears() {
  const now = new Date().getFullYear();
  ensureTimelineYears();
  const { yearMin, yearMax } = getYearBounds();
  const source = getSource();
  return source.length ? { min: yearMin, max: Math.max(now, yearMax) } : { min: now, max: now };
 }
 function renderAnnualYearSelect(year, custom) {
  const select = $('annual-year-select');
  select.innerHTML =
   '<option value="range">跨年统计</option>' +
   getAvailableYears()
    .map((value) => '<option value="' + value + '">' + value + '年</option>')
    .join('');
  select.value = custom ? 'range' : String(year);
 }
 function reviewEvents(from, to, includeOverlapping = false) {
  ensureTimelineYears();
  const { yearMin, yearMax } = getYearBounds();
  const inRange = (event) =>
   event.start <= to && (event.start >= from || (includeOverlapping && event.end > from));
  if (from >= new Date(yearMin, 0, 1) && to < new Date(yearMax + 1, 0, 1)) {
   ensureTimeline();
   return getTimelineEvents().filter(inRange);
  }
  const events = expand(getSource(), from, to, $('recurring').checked).events;
  return applyRules(events, getRules(), $('exclude').checked).events.filter(inRange);
 }
 function reviewPeriod(from, to, custom) {
  const start = new Date(from + 'T00:00:00'),
   end = new Date(to + 'T23:59:59.999');
  if (!from || !to || isNaN(start) || isNaN(end) || start > end) return null;
  const heading = custom ? '跨年统计' : start.getFullYear() + ' 年度回顾';
  const filename = custom ? '跨年统计_' + from + '_' + to : start.getFullYear() + '-年度回顾';
  return {
   start,
   end,
   heading,
   filename,
   custom,
   dates: custom ? reviewDateFormat(start) + ' – ' + reviewDateFormat(end) : '',
  };
 }
 function previousReviewYear(date) {
  const year = date.getFullYear() - 1,
   month = date.getMonth();
  const day = Math.min(date.getDate(), new Date(year, month + 1, 0).getDate());
  return new Date(
   year,
   month,
   day,
   date.getHours(),
   date.getMinutes(),
   date.getSeconds(),
   date.getMilliseconds(),
  );
 }
 // Reuse the history scan until its inputs change. Building the set of places
 // visited before `start` is the expensive part of a review render.
 let earlierPlacesCache = null;
 function earlierPlaces(yearMin, start, splitTrips) {
  const events = getTimelineEvents();
  const startTime = +start;
  const cached = earlierPlacesCache;
  if (
   cached &&
   cached.events === events &&
   cached.yearMin === yearMin &&
   cached.start === startTime &&
   cached.split === splitTrips
  )
   return cached.places;
  const places = new Set();
  for (const row of occurrenceDays(events, new Date(yearMin, 0, 1), new Date(startTime - 1), splitTrips)) {
   for (const name of row.places) places.add(name);
  }
  earlierPlacesCache = { events, yearMin, start: startTime, split: splitTrips, places };
  return places;
 }
 let boundarySource;
 const cityIndex = new Map();
 function cityFeature(source, province, name) {
  if (boundarySource !== source) {
   boundarySource = source;
   cityIndex.clear();
   for (const feature of source?.features || []) {
    const p = feature.properties;
    cityIndex.set(cityKey(p.province, p.name), feature);
    if (p.level === 'city') cityIndex.set(cityKey(p.province, '~' + shortRegionName(p.name)), feature);
   }
  }
  return (
   cityIndex.get(cityKey(province, name)) || cityIndex.get(cityKey(province, '~' + shortRegionName(name)))
  );
 }
 function annualVisits(names) {
  const visits = {
   countries: new Set(),
   provinces: new Set(),
   cities: new Set(),
   cityPoints: new Map(),
   shanghaiPoints: [],
   shanghaiUnlocated: 0,
  };
  const china = getChina(),
   cityBoundaries = getCityBoundaries(),
   baseCoords = getBaseCoords();
  const provinceNames = (china?.features || []).map((f) => f.properties.name).filter(Boolean);
  for (const name of names) {
   const row = baseCoords.get(normalizePlace(name));
   const position = pos(name);
   const region = { country: row?.country, province: row?.province, city: row?.city, ...position };
   const province = provinceNames.find(
    (n) => n === region.province || shortRegionName(n) === shortRegionName(region.province),
   );
   const country = normalizePlace(canonCountry(region.country || (province ? '中国' : '')));
   if (country) visits.countries.add(country);
   const shanghaiAddress = /^(?:中国\s*)?(?:上海市|上海(?=\s|[^\s]{1,6}区))/.test(row?.address?.trim() || '');
   const inShanghai =
    (!region.country || region.country === '中国') &&
    (province === shanghaiName ||
     (!province &&
      (shortRegionName(region.city) === shortRegionName(shanghaiName) ||
       /^31\d{4}$/.test(row?.adcode || '') ||
       shanghaiAddress)));
   if (inShanghai) {
    if (position?.precision === 'exact')
     visits.shanghaiPoints.push({ name, lat: position.lat, lon: position.lon });
    else visits.shanghaiUnlocated++;
   }
   if (!province || (region.country && region.country !== '中国')) continue;
   visits.provinces.add(province);
   if (!region.city) continue;
   if (provinceCities.has(province)) {
    visits.cities.add(cityKey(province, province));
    continue;
   }
   const feature = cityFeature(cityBoundaries, province, region.city);
   const key = cityKey(province, feature?.properties.name || region.city);
   if (feature) {
    visits.cities.add(key);
   } else if (position?.precision === 'exact') {
    visits.cities.add(key);
    visits.cityPoints.set(key, position);
   }
  }
  return visits;
 }
 function annualStats(period, withMaps = true) {
  const { start, end, custom } = period;
  const splitTrips = $('split-trip-days').checked;
  const candidates = reviewEvents(start, end, splitTrips);
  const evs = candidates.filter((event) => event.start >= start);
  const rows = [...occurrenceDays(candidates, start, end, splitTrips)];
  const mergeSameDay = $('merge-same-day').checked;
  const places = occurrenceCounts(rows, (row) => row.places, mergeSameDay);
  const months = Array(12).fill(0);
  for (const { start } of evs) months[start.getMonth()]++;
  const monthlyRows = Array.from({ length: 12 }, () => []);
  for (const row of rows) monthlyRows[new Date(row.day).getUTCMonth()].push(row);
  const monthDetails = monthlyRows.map((monthRows) => {
   const monthPlaces = occurrenceCounts(monthRows, (row) => row.places, mergeSameDay);
   return {
    days: new Set(monthRows.map((row) => row.day)).size,
    places: monthPlaces.size,
   };
  });
  const stats = activityStats(evs, rows, places);
  let delta = null,
   deltaBasis = null,
   newPlaces = [],
   newPlaceFirst = new Map();
  if (!custom) {
   ensureTimeline();
   const { yearMin } = getYearBounds();
   const earlier = earlierPlaces(yearMin, start, splitTrips);
   newPlaces = [...places.keys()].filter((name) => !earlier.has(name));
   // First occurrence inside the period for the new places, reused by the
   // "首次地点" dialog so it does not rescan the period just to sort the list.
   const newPlaceSet = new Set(newPlaces);
   for (const row of rows) {
    for (const name of new Set(row.places)) {
     if (!newPlaceSet.has(name)) continue;
     const first = newPlaceFirst.get(name);
     if (first === undefined || row.day < first) newPlaceFirst.set(name, row.day);
    }
   }
   const previousStart = previousReviewYear(start);
   if (getTimelineEvents().some((event) => event.start <= previousStart)) {
    const now = getNow();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    if (end <= now) {
     // A finished year compares with the whole previous year.
     delta = evs.length - reviewEvents(previousStart, previousReviewYear(end)).length;
     deltaBasis = 'year';
    } else if (!evs.some((event) => event.start > todayEnd)) {
     // An unfinished current year without future events only compares with the
     // previous year up to the same day, never with a full year or future events.
     delta = evs.length - reviewEvents(previousStart, previousReviewYear(todayEnd)).length;
     deltaBasis = 'same-period';
    }
   }
  }
  const summary = {
   ...period,
   delta,
   deltaBasis,
   newPlaces,
   newPlaceFirst,
   months,
   monthDetails,
   stats,
   monthTitle: start.getFullYear() !== end.getFullYear() ? '月度分布（按月份汇总）' : '月度分布',
   top: reviewTopPlaces(places),
  };
  if (!withMaps) return summary;
  const visits = annualVisits(places.keys());
  const cityBoundaries = getCityBoundaries();
  const shanghaiPoints = shanghaiMapPlaces(
   cityBoundaries,
   visits.shanghaiPoints,
   reviewMapOptions.includeChongming,
  );
  return {
   ...summary,
   visits,
   shanghaiPoints,
   shanghaiCoverage: shanghaiPoints.length + ' 个地点',
   shanghaiNote: visits.shanghaiUnlocated ? visits.shanghaiUnlocated + ' 个地点缺少精确坐标' : '',
   coverage:
    (visits.countries.size > 1 ? visits.countries.size + ' 个国家/地区 · ' : '') +
    visits.provinces.size +
    ' 个省份 · ' +
    visits.cities.size +
    ' 个城市',
  };
 }
 function reviewTopPlaces(places) {
  return [...places].sort((a, b) => b[1] - a[1]).slice(0, 5);
 }
 return {
  annualYears,
  renderAnnualYearSelect,
  reviewEvents,
  reviewPeriod,
  previousReviewYear,
  annualVisits,
  annualStats,
  reviewTopPlaces,
 };
}
