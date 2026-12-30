// Pure range filtering, event rows and per-day derivations for refresh().
// app.js supplies the cached range query and DOM-backed matcher helpers;
// this module only returns values and never writes runtime state.
import { frequencyBuckets } from '../lib/timeline.js';
import { eventListDays, isTrip, tripItinerary, tripDayPlaces } from '../lib/travel.js';

export function overviewPeriodRange(kind, value) {
 if (kind === 'year') return [value + '-01-01', value + '-12-31'];
 const year = Math.floor(value / 12),
  month = (value % 12) + 1,
  last = new Date(year, month, 0).getDate(),
  prefix = year + '-' + String(month).padStart(2, '0');
 return [prefix + '-01', prefix + '-' + String(last).padStart(2, '0')];
}

export function createRangeView({
 rangeEvents,
 formatRangeLabel,
 searchEventCriterion,
 createEventMatcher,
 getPlaceType,
 rankValues,
 dateInputValue,
}) {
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

 function derive({ selectedRange, activeCriteria, query }) {
  // Overview spans the full calendar. Use its month only while both date chips
  // remain intact, so editing either chip restores normal range filtering.
  const periodDates = activeCriteria.filter(
   (c) => c.kind === 'time' && (c.scope === 'year' || c.scope === 'month'),
  );
  const monthPreview =
   periodDates.length === 2 && periodDates.every((c) => c.overviewMonth)
    ? periodDates[0].overviewMonth
    : null;
  const [start, end] = monthPreview ? overviewPeriodRange('month', monthPreview) : selectedRange;
  const from = new Date(start + 'T00:00:00'),
   to = new Date(end + 'T23:59:59.999');
  const rangeLabel = formatRangeLabel(...selectedRange);
  const result = rangeEvents(from, to);
  const chosenDates = activeCriteria.filter((c) => c.kind === 'time');
  let nextActiveCriteria = activeCriteria;
  for (const unit of new Set(chosenDates.map((c) => c.scope))) {
   if (monthPreview && (unit === 'year' || unit === 'month')) continue;
   const values = new Set(chosenDates.filter((c) => c.scope === unit).map((c) => Number(c.value)));
   const available = frequencyBuckets(result.events, null, null, unit, from, to);
   if (available.length && available.every(({ value }) => values.has(value))) {
    nextActiveCriteria = nextActiveCriteria.filter((c) => c.kind !== 'time' || c.scope !== unit);
   }
  }
  const draftCriterion = query ? searchEventCriterion(query, result.events) : null;
  const appliedCriteria =
   draftCriterion && !nextActiveCriteria.some((c) => c.id === draftCriterion.id)
    ? [...nextActiveCriteria, draftCriterion]
    : nextActiveCriteria;
  const dates = appliedCriteria.filter((c) => c.kind === 'time');
  const others = appliedCriteria.filter((c) => c.kind !== 'time' && c.kind !== 'eventDay');
  const selectedDays = new Set(appliedCriteria.filter((c) => c.kind === 'eventDay').map((c) => c.value));
  const dayFilter = selectedDays.size > 0;
  const matchesDate = dates.length ? createEventMatcher(dates, getPlaceType()) : null;
  const scoped = matchesDate ? result.events.filter((event) => matchesDate(event)) : result.events;
  const matches = others.length ? createEventMatcher(others, getPlaceType(), rankValues) : null;
  const matchedDays = new Map();
  const matchesDay = (row) => !dayFilter || selectedDays.has(dateInputValue(row.day));
  const eventRows = scoped.flatMap((event) => {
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
  const filtered = matches || dayFilter ? [...new Set(eventRows.map((row) => row.event))] : scoped;
  const filteredView = {
   events: result.events,
   scoped: dates.length ? scoped : null,
   matched: others.length || dates.length || dayFilter ? filtered : null,
   from,
   to,
   matchedDays,
   rangeResult: result,
  };
  eventRows.sort((a, b) => b.day - a.day || Number(b.allDay) - Number(a.allDay) || b.start - a.start);
  return {
   activeCriteria: nextActiveCriteria,
   draftCriterion,
   appliedCriteria,
   dates,
   others,
   selectedDays,
   dayFilter,
   from,
   to,
   rangeLabel,
   result,
   scoped,
   matchedDays,
   eventRows,
   filtered,
   filteredView,
  };
 }

 return { derive, cachedEventListDays };
}
