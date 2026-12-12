// Annual-review data layer: period resolution, event selection, visit/stat aggregation.
// Rendering stays in app.js; shared mutable state is read through getters.
import { normalizePlace } from '../lib/organize.js';
import { shortRegionName } from '../lib/geo.js';
import { cityKey, shanghaiName, shanghaiMapPlaces } from '../lib/annual-review.js';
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
   const candidates = (cityBoundaries?.features || []).filter((f) => f.properties.province === province);
   const feature =
    candidates.find((f) => f.properties.name === region.city) ||
    candidates.find(
     (f) =>
      f.properties.level === 'city' && shortRegionName(f.properties.name) === shortRegionName(region.city),
    );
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
  if (!custom) {
   ensureTimeline();
   const { yearMin } = getYearBounds();
   const earlierPlaces = new Set();
   for (const row of occurrenceDays(
    getTimelineEvents(),
    new Date(yearMin, 0, 1),
    new Date(+start - 1),
    splitTrips,
   )) {
    for (const name of row.places) earlierPlaces.add(name);
   }
   const newPlaces = [...places.keys()].filter((name) => !earlierPlaces.has(name)).length;
   const delta = evs.length - reviewEvents(previousReviewYear(start), previousReviewYear(end)).length;
   stats[0] = ['事件', evs.length, '(' + (delta > 0 ? '+' : '') + delta + ')', '较上年事件数变化'];
   stats[2] = ['地点', places.size, '(' + newPlaces + ')', '新到访地点'];
  }
  const summary = {
   ...period,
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
