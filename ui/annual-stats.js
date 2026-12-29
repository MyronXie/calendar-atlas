// Annual-review statistics layer: period/event selection, YoY comparison,
// occurrence-row aggregation and cache. Map data preparation stays in annual-data.
import { normalizePlace } from '../lib/organize.js';
import { occurrenceCounts, occurrenceDays, rowPartners } from '../lib/travel.js';
import { classifyActivity } from '../lib/activity.js';
import { annualCategoryLabel, annualYearSummaries } from './annual-insights.js';

const reviewDateFormat = (date) =>
 date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';

export function createAnnualStats({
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
 getNow = () => new Date(),
 placeNeedsWorld,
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
 function annualEntry(period) {
  const inputs = annualInputs(period);
  if (!sameGlobalInputs(annualGlobalInputs, inputs)) {
   annualEntries = [];
   annualGlobalInputs = inputs;
  }
  const cached = annualEntries.find((entry) => sameAnnualInputs(entry.inputs, inputs));
  if (cached) return cached;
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
  const top = reviewTopPlaces(places);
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
   farthestPlace: farthestFromTop(top[0]?.[0], places),
   insights: { revisits, newRevisits, weekendDays, sharedMonths },
   details: {
    get categories() {
     return (categoriesCache ??= reviewCategories(evs));
    },
    days: { months: dayMonths, total: activeDays },
    places: { top, newCount: newPlaces.length, newSamples: newPlaceSamples },
    partners,
   },
   monthTitle: custom ? '年度汇总' : '月度分布',
   top,
  };
  const entry = { inputs, summary, rows, places, yoyPreviousRows, report: null, mapInputs: null };
  annualEntries = [entry, ...annualEntries].slice(0, 2);
  return entry;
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
  annualEntry,
  reviewTopPlaces,
 };
}
