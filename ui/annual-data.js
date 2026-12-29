// Annual-review data layer: period resolution, event selection, visit/stat aggregation.
// Rendering stays in app.js; shared mutable state is read through getters.
import { normalizePlace } from '../lib/organize.js';
import { shortRegionName, containsPoint } from '../lib/geo.js';
import { cityKey, shanghaiName, shanghaiMapPlaces, polygons, wgsPoint } from '../lib/map-shared.js';
import { occurrenceDays } from '../lib/travel.js';
import { reviewMapOptions } from './state.js';
import { canonCountry } from '../lib/country-names.js';
import { createAnnualStats } from './annual-stats.js';

const provinceCities = new Set(['北京市', '上海市', '天津市', '重庆市', '香港特别行政区', '澳门特别行政区']);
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
 let needsWorldProvinceSource;
 let needsWorldProvinces = [];
 function placeNeedsWorld(name) {
  const china = getChina();
  if (needsWorldProvinceSource !== china) {
   needsWorldProvinceSource = china;
   needsWorldProvinces = (china?.features || []).map((feature) => feature.properties?.name).filter(Boolean);
  }
  const info = placeInfo(name, needsWorldProvinces, getBaseCoords());
  if (info.foreign) return true;
  if (info.country || !info.position || info.position.precision !== 'exact') return false;
  const row = info.row || {};
  if (row.province || row.city || row.adcode) return false;
  if (china?.features?.length) {
   const { lon, lat } = info.position;
   return !china.features.some((feature) => containsPoint(polygons(feature), lon, lat));
  }
  return true;
 }
 const stats = createAnnualStats({
  $,
  ensureTimelineYears,
  ensureTimeline,
  expand,
  applyRules,
  getSource,
  getTimelineEvents,
  getYearBounds,
  getRules,
  getBaseCoords,
  pos,
  getAvailableYears,
  activityStats,
  getNow,
  placeNeedsWorld,
 });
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
   const historyEvents = stats.reviewEvents(from, to, splitTrips).filter((event) => event.start <= todayEnd);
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
 function annualStats(period, withMaps = true) {
  return annualResult(period, withMaps).report;
 }
 function annualReport(period, withMaps = true) {
  return annualResult(period, withMaps);
 }
 function annualResult(period, withMaps = true) {
  const entry = stats.annualEntry(period);
  return {
   report: withMaps ? attachAnnualMaps(entry, period) : entry.summary,
   rows: entry.rows,
   previousRows: entry.yoyPreviousRows || [],
  };
 }
 return {
  annualYears: stats.annualYears,
  renderAnnualYearSelect: stats.renderAnnualYearSelect,
  reviewEvents: stats.reviewEvents,
  reviewPeriod: stats.reviewPeriod,
  previousReviewYear: stats.previousReviewYear,
  annualVisits,
  annualStats,
  annualReport,
  reviewTopPlaces: stats.reviewTopPlaces,
 };
}
