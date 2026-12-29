// Annual-review data layer: period resolution, event selection, visit/stat aggregation.
// Rendering stays in app.js; shared mutable state is read through getters.
import { normalizePlace } from '../lib/organize.js';
import { shortRegionName, containsPoint } from '../lib/geo.js';
import { cityKey, shanghaiName, shanghaiMapPlaces, polygons, wgsPoint } from '../lib/map-shared.js';
import { occurrenceCounts, occurrenceDays, rowPartners } from '../lib/travel.js';
import { reviewMapOptions } from './state.js';
import { canonCountry } from '../lib/country-names.js';
import { classifyActivity } from '../lib/activity.js';
import { annualCategoryLabel, annualYearSummaries } from './annual-insights.js';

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
  const now = getNow().getFullYear();
  ensureTimelineYears();
  const { yearMin, yearMax } = getYearBounds();
  const source = getSource();
  return source.length
   ? { min: Math.min(now, yearMin), max: Math.max(now, yearMax) }
   : { min: now, max: now };
 }
 function renderAnnualYearSelect(year, custom) {
  const select = $('annual-year-select');
  select.innerHTML =
   '<option value="range">自选日期</option>' +
   getAvailableYears()
    .map((value) => '<option value="' + value + '">' + value + '年</option>')
    .join('');
  select.value = custom ? 'range' : String(year);
 }
 function reviewEvents(from, to) {
  ensureTimelineYears();
  const { yearMin, yearMax } = getYearBounds();
  // Any event that overlaps the selected window is listed in both the home
  // page and the review; the occurrence rows clip it to in-range days.
  const inRange = (event) => event.start <= to && (event.start >= from || event.end > from);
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
  const heading = custom ? '时段回顾' : start.getFullYear() + ' 年度回顾';
  const filename = custom ? '时段回顾_' + from + '_' + to : start.getFullYear() + '-年度回顾';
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
 function placeInfo(name, provinceNames, baseCoords) {
  const row = baseCoords.get(normalizePlace(name));
  const position = pos(name);
  const region = { country: row?.country, province: row?.province, city: row?.city, ...position };
  const province = provinceNames.find(
   (n) => n === region.province || shortRegionName(n) === shortRegionName(region.province),
  );
  const country = normalizePlace(canonCountry(region.country || (province ? '中国' : '')));
  // Overseas is decided from the canonical country (falling back to a matched
  // domestic province), never from missing coordinates or missing districts.
  const foreign = Boolean(country && country !== '中国');
  const shanghaiAddress = /^(?:中国\s*)?(?:上海市|上海(?=\s|[^\s]{1,6}区))/.test(row?.address?.trim() || '');
  const inShanghai =
   (!country || country === '中国') &&
   (province === shanghaiName ||
    (!province &&
     (shortRegionName(region.city) === shortRegionName(shanghaiName) ||
      /^31\d{4}$/.test(row?.adcode || '') ||
      shanghaiAddress)));
  return { row, position, region, province, country, foreign, inShanghai };
 }
 let shanghaiBoundarySource;
 let shanghaiDistrictShapes = [];
 function shanghaiShapes(boundaries) {
  if (shanghaiBoundarySource !== boundaries) {
   shanghaiBoundarySource = boundaries;
   shanghaiDistrictShapes = (boundaries?.features || [])
    .filter((feature) => feature.properties?.province === shanghaiName)
    .map((feature) => ({
     full: feature.properties.name,
     name: shortRegionName(feature.properties.name),
     rings: polygons(feature).map((poly) => poly.map((ring) => ring.map(wgsPoint))),
    }));
  }
  return shanghaiDistrictShapes;
 }
 function shanghaiDistrictStats(points, boundaries, baseCoords, unlocated) {
  const shapes = shanghaiShapes(boundaries);
  const counts = new Map();
  let unclassified = 0;
  for (const point of points || []) {
   const { name, lon, lat } = point;
   const row = baseCoords.get(normalizePlace(name));
   const text = String((row?.address || '') + ' ' + (row?.location || name || ''));
   // An explicit district in the address corrects points just across a
   // generalised boundary; otherwise fall back to boundary geometry and then to
   // a unique short district name.
   let hit = shapes.find((shape) => shape.full && text.includes(shape.full));
   if (!hit && Number.isFinite(lon) && Number.isFinite(lat))
    hit = shapes.find((shape) => containsPoint(shape.rings, lon, lat));
   if (!hit) {
    const shortMatches = shapes.filter((shape) => shape.name && text.includes(shape.name));
    if (shortMatches.length === 1) hit = shortMatches[0];
   }
   if (!hit) {
    unclassified++;
    continue;
   }
   counts.set(hit.name, (counts.get(hit.name) || 0) + 1);
  }
  const districts = [...counts]
   .map(([name, count]) => ({ name, count }))
   .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
  return {
   total: (points || []).length,
   districts,
   unclassified,
   unlocated: Number(unlocated) || 0,
  };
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
   const { position, region, province, country, foreign, inShanghai } = placeInfo(
    name,
    provinceNames,
    baseCoords,
   );
   if (country) visits.countries.add(country);
   if (inShanghai) {
    if (position?.precision === 'exact')
     visits.shanghaiPoints.push({ name, lat: position.lat, lon: position.lon });
    else visits.shanghaiUnlocated++;
   }
   if (foreign || !province) continue;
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
 let historyProvincesCache = null;
 // Provinces visited by real records before the period starts. Future plans
 // (events after today) are never treated as history, and the current period's
 // own records still take precedence when the map is painted.
 function historicalProvincesBefore(start, splitTrips) {
  const events = getTimelineEvents();
  const now = getNow();
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const endTime = Math.min(+start - 1, +todayEnd);
  const { yearMin } = getYearBounds();
  const china = getChina(),
   boundaries = getCityBoundaries(),
   baseCoords = getBaseCoords();
  const cached = historyProvincesCache;
  if (
   cached &&
   cached.events === events &&
   cached.yearMin === yearMin &&
   cached.endTime === endTime &&
   cached.split === splitTrips &&
   cached.china === china &&
   cached.boundaries === boundaries &&
   cached.baseCoords === baseCoords
  )
   return cached.provinces;
  const provinces = new Set();
  const from = new Date(yearMin, 0, 1);
  if (endTime >= +from) {
   const to = new Date(endTime);
   const historyEvents = reviewEvents(from, to, splitTrips).filter((event) => event.start <= todayEnd);
   const places = new Set();
   for (const row of occurrenceDays(historyEvents, from, to, splitTrips)) {
    for (const name of row.places) places.add(name);
   }
   for (const province of annualVisits(places).provinces) provinces.add(province);
  }
  historyProvincesCache = {
   events,
   yearMin,
   endTime,
   split: splitTrips,
   china,
   boundaries,
   baseCoords,
   provinces,
  };
  return provinces;
 }
 // Per-city and overseas footprints derived from the same occurrence rows as the
 // report totals, so every month shown on a share map comes from an actual row.
 function annualFootprints(rows) {
  const china = getChina(),
   cityBoundaries = getCityBoundaries(),
   baseCoords = getBaseCoords();
  const provinceNames = (china?.features || []).map((f) => f.properties.name).filter(Boolean);
  const cityMap = new Map(),
   overseasMap = new Map(),
   unknown = new Set(),
   infoCache = new Map();
  for (const row of rows) {
   const date = new Date(row.day);
   const year = date.getUTCFullYear(),
    month = date.getUTCMonth() + 1;
   if (!Number.isInteger(year) || !Number.isInteger(month)) continue;
   const monthId = year * 12 + (month - 1);
   for (const name of new Set(row.places || [])) {
    let info = infoCache.get(name);
    if (!info) {
     info = placeInfo(name, provinceNames, baseCoords);
     infoCache.set(name, info);
    }
    const { region, position, province, country, foreign } = info;
    if (!foreign && province) {
     if (!region.city && !provinceCities.has(province)) {
      unknown.add(name);
      continue;
     }
     let cityName,
      key,
      feature = null;
     if (provinceCities.has(province)) {
      cityName = province;
      key = cityKey(province, province);
     } else {
      feature = cityFeature(cityBoundaries, province, region.city);
      cityName = feature?.properties.name || region.city;
      key = cityKey(province, cityName);
     }
     let entry = cityMap.get(key);
     if (!entry) {
      entry = {
       key,
       province,
       city: cityName,
       name: shortRegionName(cityName),
       months: new Map(),
       days: new Set(),
       events: new Set(),
       firstDay: Infinity,
       lastDay: -Infinity,
       point: null,
       points: new Map(),
       feature,
      };
      cityMap.set(key, entry);
     }
     if (!entry.feature && feature) entry.feature = feature;
     if (
      position?.precision === 'exact' &&
      Number.isFinite(position.lat) &&
      Math.abs(position.lat) < 90 &&
      Number.isFinite(position.lon) &&
      Math.abs(position.lon) <= 180
     ) {
      if (!entry.point) entry.point = { lon: position.lon, lat: position.lat };
      entry.points.set(position.lon + ',' + position.lat, { lon: position.lon, lat: position.lat });
     }
     entry.months.set(monthId, { year, month });
     entry.days.add(row.day);
     entry.events.add(row.event);
     if (row.day < entry.firstDay) entry.firstDay = row.day;
     if (row.day > entry.lastDay) entry.lastDay = row.day;
     continue;
    }
    if (foreign) {
     const countryName = String(country || region.country || '').trim();
     if (!countryName) {
      unknown.add(name);
      continue;
     }
     const placeName = String(region.city || region.province || '').trim();
     const key = countryName + '|' + placeName;
     let entry = overseasMap.get(key);
     if (!entry) {
      entry = {
       key,
       country: countryName,
       name: placeName,
       label: [countryName, placeName && placeName !== countryName ? shortRegionName(placeName) : '']
        .filter(Boolean)
        .join('·'),
       months: new Map(),
       days: new Set(),
       events: new Set(),
       firstDay: Infinity,
       lastDay: -Infinity,
      };
      overseasMap.set(key, entry);
      entry.points = new Map();
     }
     if (
      position?.precision === 'exact' &&
      Number.isFinite(position.lon) &&
      Math.abs(position.lon) <= 180 &&
      Number.isFinite(position.lat) &&
      Math.abs(position.lat) < 90
     ) {
      entry.points.set(position.lon + ',' + position.lat, { lon: position.lon, lat: position.lat });
     }
     entry.months.set(monthId, { year, month });
     entry.days.add(row.day);
     entry.events.add(row.event);
     if (row.day < entry.firstDay) entry.firstDay = row.day;
     if (row.day > entry.lastDay) entry.lastDay = row.day;
     continue;
    }
    unknown.add(name);
   }
  }
  const firstMonth = (entry) =>
   entry.months.length ? entry.months[0].year * 12 + entry.months[0].month - 1 : Infinity;
  const cities = [],
   unlocatedCities = [];
  for (const entry of cityMap.values()) {
   let center = entry.feature?.properties?.center || entry.feature?.properties?.centroid;
   if (!Array.isArray(center) || !Number.isFinite(+center[0]) || !Number.isFinite(+center[1])) {
    const provinceFeature = (china?.features || []).find(
     (feature) =>
      feature.properties?.name === entry.province ||
      shortRegionName(feature.properties?.name) === shortRegionName(entry.province),
    );
    center = provinceFeature?.properties?.center || provinceFeature?.properties?.centroid;
   }
   let lon = null,
    lat = null;
   if (Array.isArray(center) && Number.isFinite(+center[0]) && Number.isFinite(+center[1])) {
    lon = +center[0];
    lat = +center[1];
   } else if (entry.point) {
    lon = entry.point.lon;
    lat = entry.point.lat;
   }
   const months = [...entry.months.values()].sort((a, b) => a.year - b.year || a.month - b.month);
   const item = {
    key: entry.key,
    province: entry.province,
    city: entry.city,
    name: entry.name,
    months,
    days: entry.days.size,
    events: entry.events.size,
    firstDay: Number.isFinite(entry.firstDay) ? entry.firstDay : null,
    lastDay: Number.isFinite(entry.lastDay) ? entry.lastDay : null,
    lon,
    lat,
    points: [...entry.points.values()],
   };
   if (Number.isFinite(lon) && Number.isFinite(lat)) cities.push(item);
   else unlocatedCities.push(item);
  }
  const byFirstVisit = (a, b) => {
   const aDay = Number.isFinite(a.firstDay) ? a.firstDay : Infinity;
   const bDay = Number.isFinite(b.firstDay) ? b.firstDay : Infinity;
   if (aDay !== bDay) return aDay - bDay;
   return (
    firstMonth(a) - firstMonth(b) ||
    String(a.name || a.label || '').localeCompare(String(b.name || b.label || ''), 'zh-CN') ||
    String(a.key || '').localeCompare(String(b.key || ''), 'zh-CN')
   );
  };
  cities.sort(byFirstVisit);
  unlocatedCities.sort(byFirstVisit);
  const overseas = [...overseasMap.values()]
   .map((entry) => ({
    key: entry.key,
    country: entry.country,
    points: [...entry.points.values()],
    name: entry.name,
    label: entry.label,
    months: [...entry.months.values()].sort((a, b) => a.year - b.year || a.month - b.month),
    days: entry.days.size,
    dayList: [...entry.days].sort((a, b) => a - b),
    events: entry.events.size,
    firstDay: Number.isFinite(entry.firstDay) ? entry.firstDay : null,
    lastDay: Number.isFinite(entry.lastDay) ? entry.lastDay : null,
   }))
   .sort(byFirstVisit);
  return { cities, unlocatedCities, overseas, unknownPlaces: unknown.size };
 }
 let annualEntries = [];
 let annualGlobalInputs = null;
 function annualInputs(period) {
  const splitTrips = $('split-trip-days').checked;
  const mergeSameDay = $('merge-same-day').checked;
  const recurring = $('recurring').checked;
  const exclude = $('exclude').checked;
  const source = getSource();
  ensureTimelineYears();
  const { yearMin, yearMax } = getYearBounds();
  const inTimeline = period.start >= new Date(yearMin, 0, 1) && period.end < new Date(yearMax + 1, 0, 1);
  if (inTimeline) ensureTimeline();
  return {
   start: +period.start,
   end: +period.end,
   custom: Boolean(period.custom),
   splitTrips,
   mergeSameDay,
   recurring,
   exclude,
   source,
   events: inTimeline ? getTimelineEvents() : source,
   rules: getRules(),
   baseCoords: getBaseCoords(),
  };
 }
 function sameAnnualInputs(a, b) {
  return Boolean(
   a &&
   b &&
   a.start === b.start &&
   a.end === b.end &&
   a.custom === b.custom &&
   a.splitTrips === b.splitTrips &&
   a.mergeSameDay === b.mergeSameDay &&
   a.recurring === b.recurring &&
   a.exclude === b.exclude &&
   a.source === b.source &&
   a.events === b.events &&
   a.rules === b.rules &&
   a.baseCoords === b.baseCoords,
  );
 }
 function sameGlobalInputs(a, b) {
  return Boolean(
   a &&
   b &&
   a.splitTrips === b.splitTrips &&
   a.mergeSameDay === b.mergeSameDay &&
   a.recurring === b.recurring &&
   a.exclude === b.exclude &&
   a.source === b.source &&
   a.events === b.events &&
   a.rules === b.rules &&
   a.baseCoords === b.baseCoords,
  );
 }
 function mapInputsSnapshot() {
  return {
   china: getChina(),
   cityBoundaries: getCityBoundaries(),
   baseCoords: getBaseCoords(),
   includeChongming: Boolean(reviewMapOptions.includeChongming),
  };
 }
 function sameMapInputs(a, b) {
  return Boolean(
   a &&
   b &&
   a.china === b.china &&
   a.cityBoundaries === b.cityBoundaries &&
   a.baseCoords === b.baseCoords &&
   a.includeChongming === b.includeChongming,
  );
 }
 function attachAnnualMaps(entry, period) {
  const mapInputs = mapInputsSnapshot();
  if (entry.report && sameMapInputs(entry.mapInputs, mapInputs)) return entry.report;
  const { summary, rows, places } = entry;
  const { start } = period;
  const splitTrips = entry.inputs.splitTrips;
  const visits = annualVisits(places.keys());
  const historyProvinces = new Set(
   [...historicalProvincesBefore(start, splitTrips)].filter((province) => !visits.provinces.has(province)),
  );
  const cityBoundaries = getCityBoundaries();
  const shanghaiPoints = shanghaiMapPlaces(
   cityBoundaries,
   visits.shanghaiPoints,
   reviewMapOptions.includeChongming,
  ).map((point) => ({ ...point, count: Math.max(1, Number(places.get(point.name)) || 1) }));
  const footprints = annualFootprints(rows);
  const shanghaiStats = shanghaiDistrictStats(
   shanghaiPoints,
   cityBoundaries,
   getBaseCoords(),
   visits.shanghaiUnlocated,
  );
  const report = {
   ...summary,
   farthestPlace: farthestFromTop(summary.top[0]?.[0], places),
   visits: { ...visits, historyProvinces },
   footprints,
   shanghaiPoints,
   shanghaiStats,
   shanghaiCoverage: shanghaiPoints.length + '个地点',
   shanghaiNote: visits.shanghaiUnlocated ? visits.shanghaiUnlocated + '个地点缺少精确坐标' : '',
   coverage:
    (visits.countries.size > 1 ? visits.countries.size + '个国家/地区 · ' : '') +
    visits.provinces.size +
    '个省份 · ' +
    visits.cities.size +
    '个城市',
   domesticCoverage: visits.provinces.size + '个省份 · ' + visits.cities.size + '个城市',
  };
  entry.report = report;
  entry.mapInputs = mapInputs;
  return report;
 }
 function annualResult(period, withMaps = true) {
  const inputs = annualInputs(period);
  if (!sameGlobalInputs(annualGlobalInputs, inputs)) {
   annualEntries = [];
   annualGlobalInputs = inputs;
  }
  const cached = annualEntries.find((entry) => sameAnnualInputs(entry.inputs, inputs));
  if (cached)
   return {
    report: withMaps ? attachAnnualMaps(cached, period) : cached.summary,
    rows: cached.rows,
    previousRows: cached.yoyPreviousRows || [],
   };
  const { start, end, custom } = period;
  const splitTrips = inputs.splitTrips;
  const candidates = reviewEvents(start, end, splitTrips);
  const rows = [...occurrenceDays(candidates, start, end, splitTrips)];
  // Unique events are inferred from the occurrence rows that fall inside the
  // period. A trip starting before `start` exposes only its valid in-range days,
  // so it still counts as one event and is anchored to its first valid month; a
  // cross-boundary non-trip yields no row and is therefore not counted.
  const eventAnchors = new Map();
  for (const row of rows) {
   const anchor = eventAnchors.get(row.event);
   if (anchor === undefined || row.day < anchor) eventAnchors.set(row.event, row.day);
  }
  const evs = [...eventAnchors.keys()];
  const mergeSameDay = inputs.mergeSameDay;
  const places = occurrenceCounts(rows, (row) => row.places, mergeSameDay);
  const months = Array(12).fill(0);
  for (const anchor of eventAnchors.values()) months[new Date(anchor).getUTCMonth()]++;
  const monthlyRows = Array.from({ length: 12 }, () => []);
  for (const row of rows) monthlyRows[new Date(row.day).getUTCMonth()].push(row);
  const monthDetails = monthlyRows.map((monthRows) => {
   const monthPlaces = occurrenceCounts(monthRows, (row) => row.places, mergeSameDay);
   return {
    days: new Set(monthRows.map((row) => row.day)).size,
    places: monthPlaces.size,
    partners: new Set(monthRows.flatMap((row) => rowPartners(row))).size,
   };
  });
  const monthYears = custom
   ? (() => {
      const years = [];
      for (let year = start.getFullYear(); year <= end.getFullYear(); year++) years.push(year);
      const buckets = new Map(
       years.map((year) => [
        year,
        {
         rows: Array.from({ length: 12 }, () => []),
         days: Array.from({ length: 12 }, () => new Set()),
         months: Array(12).fill(0),
        },
       ]),
      );
      for (const row of rows) {
       const date = new Date(row.day);
       const bucket = buckets.get(date.getUTCFullYear());
       if (!bucket) continue;
       bucket.rows[date.getUTCMonth()].push(row);
       bucket.days[date.getUTCMonth()].add(row.day);
      }
      for (const anchor of eventAnchors.values()) {
       const date = new Date(anchor);
       const bucket = buckets.get(date.getUTCFullYear());
       if (!bucket) continue;
       bucket.months[date.getUTCMonth()]++;
      }
      return years.map((year) => {
       const bucket = buckets.get(year);
       return {
        year,
        months: bucket.months,
        monthDetails: bucket.rows.map((monthRows, month) => ({
         days: bucket.days[month].size,
         places: occurrenceCounts(monthRows, (row) => row.places, mergeSameDay).size,
         partners: new Set(monthRows.flatMap((row) => rowPartners(row))).size,
        })),
       };
      });
     })()
   : null;
  const yearSummaries = custom
   ? annualYearSummaries(rows, period, mergeSameDay).years.map(({ records, ...year }) => year)
   : null;
  const stats = activityStats(evs, rows, places);
  // The four primary numbers are also backed by one structured breakdown each, so
  // the live inline summary and a future PNG can share the same aggregation.
  let categoriesCache = null;
  const partners = reviewPartners(rows, mergeSameDay);
  // One occurrence can supply several rows for a day. Count its object once per date.
  const dailyEvents = new Map();
  for (const { day, event } of rows) {
   if (!dailyEvents.has(day)) dailyEvents.set(day, new Set());
   dailyEvents.get(day).add(event);
  }
  // The memory feature highlights the day with the most distinct valid places
  // under the same per-day occurrence rows used by the rest of the review.
  // Names are normalised so the same place on several events counts once; days
  // without any place are ignored and ties resolve to the earliest date.
  const dailyPlaces = new Map();
  for (const { day, places: rowPlaces } of rows) {
   let names = dailyPlaces.get(day);
   if (!names) dailyPlaces.set(day, (names = new Set()));
   for (const name of rowPlaces || []) {
    const key = normalizePlace(name);
    if (key) names.add(key);
   }
  }
  let mostPlacesDay = null;
  for (const [day, names] of dailyPlaces) {
   if (!names.size) continue;
   if (
    !mostPlacesDay ||
    names.size > mostPlacesDay.count ||
    (names.size === mostPlacesDay.count && day < mostPlacesDay.day)
   )
    mostPlacesDay = { day, count: names.size };
  }
  const activeDaySet = dailyEvents.keys();
  const activeDays = dailyEvents.size;
  // Top-level insights: revisit detection needs both a different date and a
  // different event, so a multi-day trip (same event, several rows) is not a
  // revisit; weekend days are the deduplicated active days on Sat/Sun; shared
  // months reuse the occurrence-row partner口径 as reviewPartners.
  const revisits = reviewRevisits(rows);
  const weekendDays = reviewWeekendDays(activeDaySet);
  const sharedMonths = reviewSharedMonths(rows);
  const dayMonths = monthDetails.map((detail) => detail.days);
  let delta = null,
   deltaBasis = null,
   yearComparison = null,
   yoyChanges = null,
   yoyPreviousRows = null,
   newPlaces = [],
   newRevisits = null,
   newPlaceFirst = new Map(),
   newPlaceSamples = [];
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
   newPlaceSamples = newPlaces
    .map((name) => ({ name, first: newPlaceFirst.get(name) }))
    .sort((a, b) => b.first - a.first)
    .slice(0, 3);
   // A place newly recorded this period can still be revisited when it was
   // visited on more than one day by more than one event; custom periods never
   // compute new places, so their newRevisits stays null.
   newRevisits = revisits.filter((name) => newPlaceSet.has(name)).length;
   // The comparison period uses the same口径 as the current one: unique events
   // that keep at least one valid occurrence row inside its window, so a trip
   // crossing into it is still counted once.
   const earlierSummary = (from, to) => {
    const earlierRows = [...occurrenceDays(reviewEvents(from, to, splitTrips), from, to, splitTrips)];
    return {
     rows: earlierRows,
     events: new Set(earlierRows.map((row) => row.event)).size,
     places: occurrenceCounts(earlierRows, (row) => row.places, mergeSameDay),
    };
   };
   const previousStart = previousReviewYear(start);
   let comparisonRange = null;
   if (getTimelineEvents().some((event) => event.start <= previousStart)) {
    const now = getNow();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    if (end <= now) {
     // A finished year compares with the whole previous year.
     comparisonRange = { from: previousStart, to: previousReviewYear(end), basis: 'year' };
    } else if (!evs.some((event) => event.start > todayEnd)) {
     // An unfinished current year without future events only compares with the
     // previous year up to the same day, never with a full year or future events.
     comparisonRange = { from: previousStart, to: previousReviewYear(todayEnd), basis: 'same-period' };
    }
   }
   if (comparisonRange) {
    const previous = earlierSummary(comparisonRange.from, comparisonRange.to);
    delta = evs.length - previous.events;
    deltaBasis = comparisonRange.basis;
    const previousRows = previous.rows;
    yoyPreviousRows = previousRows;
    yearComparison = {
     basis: deltaBasis,
     previous: {
      events: previous.events,
      days: new Set(previousRows.map((row) => row.day)).size,
      places: previous.places.size,
      partners: new Set(previousRows.flatMap((row) => rowPartners(row))).size,
     },
     current: {
      events: evs.length,
      days: new Set(rows.map((row) => row.day)).size,
      places: places.size,
      partners: new Set(rows.flatMap((row) => rowPartners(row))).size,
     },
    };
    const previousRevisits = reviewRevisits(previousRows);
    const companionEvents = (events) =>
     events.filter((event) => Array.isArray(event?.partners) && event.partners.length > 0);
    const previousCategories = reviewCategories(
     companionEvents([...new Set(previousRows.map((row) => row.event))]),
    );
    const currentCategoryMap = new Map(reviewCategories(companionEvents(evs)));
    const previousCategoryMap = new Map(previousCategories);
    const activityChanges = [...new Set([...currentCategoryMap.keys(), ...previousCategoryMap.keys()])]
     .map((label) => {
      const current = currentCategoryMap.get(label) || 0;
      const prior = previousCategoryMap.get(label) || 0;
      return { label, current, previous: prior, delta: current - prior };
     })
     .sort(
      (a, b) => b.current - a.current || b.previous - a.previous || a.label.localeCompare(b.label, 'zh-CN'),
     );
    const previousRevisitSet = new Set(previousRevisits);
    const currentRevisitSet = new Set(revisits);
    const previousPlaceSet = new Set(previous.places.keys());
    yoyChanges = {
     places: {
      historicalFirst: [...newPlaces],
      comparedNew: [...places.keys()]
       .filter((name) => !previousPlaceSet.has(name))
       .sort((a, b) => a.localeCompare(b, 'zh-CN')),
      comparedMissing: [...previous.places.keys()]
       .filter((name) => !places.has(name))
       .sort((a, b) => a.localeCompare(b, 'zh-CN')),
     },
     revisits: {
      current: [...revisits].sort((a, b) => a.localeCompare(b, 'zh-CN')),
      previous: [...previousRevisits].sort((a, b) => a.localeCompare(b, 'zh-CN')),
      added: [...currentRevisitSet]
       .filter((name) => !previousRevisitSet.has(name))
       .sort((a, b) => a.localeCompare(b, 'zh-CN')),
      removed: [...previousRevisitSet]
       .filter((name) => !currentRevisitSet.has(name))
       .sort((a, b) => a.localeCompare(b, 'zh-CN')),
      delta: currentRevisitSet.size - previousRevisitSet.size,
     },
     activities: activityChanges,
    };
   }
  }
  const needsWorldProvinces = (getChina()?.features || [])
   .map((feature) => feature.properties?.name)
   .filter(Boolean);
  const placeNeedsWorld = (name) => {
   const info = placeInfo(name, needsWorldProvinces, getBaseCoords());
   if (info.foreign) return true;
   if (info.country || !info.position || info.position.precision !== 'exact') return false;
   const row = info.row || {};
   if (row.province || row.city || row.adcode) return false;
   const china = getChina();
   if (china?.features?.length) {
    const { lon, lat } = info.position;
    return !china.features.some((feature) => containsPoint(polygons(feature), lon, lat));
   }
   // Without the domestic boundary, exact coordinates that lack any domestic
   // administrative metadata may be an overseas point (for example Tokyo).
   return true;
  };
  const summary = {
   ...period,
   needsWorld: [...places.keys()].some(placeNeedsWorld),
   delta,
   deltaBasis,
   comparison: yearComparison,
   yoyChanges,
   newPlaces,
   newPlaceFirst,
   months,
   monthDetails,
   monthYears,
   yearSummaries,
   mostPlacesDay,
   stats,
   insights: { revisits, newRevisits, weekendDays, sharedMonths },
   details: {
    get categories() {
     return (categoriesCache ??= reviewCategories(evs));
    },
    days: { months: dayMonths, total: activeDays },
    places: { top: reviewTopPlaces(places), newCount: newPlaces.length, newSamples: newPlaceSamples },
    partners,
   },
   monthTitle: custom ? '年度汇总' : '月度分布',
   top: reviewTopPlaces(places),
  };
  const entry = { inputs, summary, rows, places, yoyPreviousRows, report: null, mapInputs: null };
  annualEntries = [entry, ...annualEntries].slice(0, 2);
  return {
   report: withMaps ? attachAnnualMaps(entry, period) : summary,
   rows,
   previousRows: yoyPreviousRows || [],
  };
 }
 function annualStats(period, withMaps = true) {
  return annualResult(period, withMaps).report;
 }
 function annualReport(period, withMaps = true) {
  return annualResult(period, withMaps);
 }
 // Reuse the activity classifier and the place resolver so category ranking keeps
 // the same note/title/place precedence as the rest of the app.
 function reviewCategories(events) {
  const counts = new Map();
  for (const event of events) {
   const activity = classifyActivity(event, (name) => getBaseCoords().get(normalizePlace(name)));
   if (!activity) continue;
   // Annual highlights fold mahjong into board games without changing the
   // shared activity classifier used by the rest of the app.
   const label = annualCategoryLabel(activity);
   counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
 }
 // Partner tally reuses occurrence rows so multi-day/overlapping counting matches
 // the shared place tally, including the merge-same-day option.
 function reviewPartners(rows, mergeSameDay) {
  return [...occurrenceCounts(rows, (row) => rowPartners(row), mergeSameDay)].sort((a, b) => b[1] - a[1]);
 }
 // A revisit is the same main place name seen on at least two distinct days by
 // at least two distinct events. Requiring both conditions keeps a multi-day
 // trip (one event spread over several dates) out of the revisit list.
 function reviewRevisits(rows) {
  const daysByName = new Map(),
   eventsByName = new Map();
  for (const row of rows) {
   for (const name of new Set(row.places)) {
    if (!daysByName.has(name)) {
     daysByName.set(name, new Set());
     eventsByName.set(name, new Set());
    }
    daysByName.get(name).add(row.day);
    eventsByName.get(name).add(row.event);
   }
  }
  return [...daysByName.keys()].filter(
   (name) => daysByName.get(name).size >= 2 && eventsByName.get(name).size >= 2,
  );
 }
 // Weekend days are the deduplicated active days whose (UTC-anchored) date is a
 // Saturday or Sunday, matching how occurrence rows anchor their day.
 function reviewWeekendDays(activeDaySet) {
  let count = 0;
  for (const day of activeDaySet) {
   const weekday = new Date(day).getUTCDay();
   if (weekday === 0 || weekday === 6) count++;
  }
  return count;
 }
 // Shared months reuse the occurrence-row partner口径: for each partner tally
 // the distinct calendar year-months in which they co-occurred, descending.
 function reviewSharedMonths(rows) {
  const monthsByName = new Map();
  for (const row of rows) {
   const date = new Date(row.day);
   const monthKey = date.getUTCFullYear() * 12 + date.getUTCMonth();
   for (const name of new Set(rowPartners(row))) {
    if (!monthsByName.has(name)) monthsByName.set(name, new Set());
    monthsByName.get(name).add(monthKey);
   }
  }
  return [...monthsByName].map(([name, months]) => [name, months.size]).sort((a, b) => b[1] - a[1]);
 }
 // Keep the ranking's tie order. Never substitute an approximate city centre.
 function farthestFromTop(origin, places) {
  if (!origin || places.size < 2) return null;
  const valid = (p) =>
   p?.precision === 'exact' &&
   Number.isFinite(p.lat) &&
   Math.abs(p.lat) <= 90 &&
   Number.isFinite(p.lon) &&
   Math.abs(p.lon) <= 180;
  const a = pos(origin);
  if (!valid(a)) return null;
  const rad = Math.PI / 180;
  let farthest = null;
  for (const name of places.keys()) {
   if (name === origin) continue;
   const b = pos(name);
   if (!valid(b)) continue;
   const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
   const km = 2 * 6371.0088 * Math.asin(Math.sqrt(Math.min(1, h)));
   if (!farthest || km > farthest.km) farthest = { name, km };
  }
  return farthest;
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
  annualReport,
  reviewTopPlaces,
 };
}
