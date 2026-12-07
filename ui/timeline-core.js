import { runtime } from './runtime.js';

export function createTimelineCore({
 $,
 getSource,
 getRules,
 getCsvVersion,
 isTrip,
 applyRules,
 expand,
 getYearMin,
 setYearMin,
 getYearMax,
 setYearMax,
 getTimelineEvents,
 setTimelineEvents,
}) {
 function ensureTimelineYears() {
  if (!runtime.timelineYearsDirty) return;
  let min = Infinity,
   max = new Date().getFullYear();
  const splitTrips = $('split-trip-days').checked;
  for (const event of getSource()) {
   const year = event.startDate?.toJSDate().getFullYear();
   if (Number.isFinite(year)) {
    min = Math.min(min, year);
    max = Math.max(max, year);
   }
   if (splitTrips && isTrip({ title: event.summary })) {
    try {
     const end = event.endDate?.toJSDate();
     const last = new Date(+end - 1).getFullYear();
     if (last > max) max = last;
    } catch {}
   }
  }
  setYearMin(Number.isFinite(min) ? min : max);
  setYearMax(max);
  runtime.timelineYearsDirty = false;
 }

 function timelineMonthBounds() {
  const byTripDays = $('split-trip-days').checked;
  let first = Infinity,
   last = -Infinity;
  // Reuse the caller-provided event list indirectly via ensureTimeline state.
  for (const event of getTimelineEvents()) {
   const start = event.start;
   first = Math.min(first, start.getFullYear() * 12 + start.getMonth());
   const end = byTripDays && isTrip(event) && event.end > start ? new Date(+event.end - 1) : start;
   last = Math.max(last, end.getFullYear() * 12 + end.getMonth());
  }
  return [
   Number.isFinite(first) ? first : getYearMin() * 12,
   Number.isFinite(last) ? last : getYearMax() * 12 + 11,
  ];
 }

 function ensureTimeline() {
  ensureTimelineYears();
  const recurring = $('recurring').checked,
   exclude = $('exclude').checked;
  const key = JSON.stringify([
   getSource().length,
   getYearMin(),
   getYearMax(),
   recurring,
   exclude,
   getRules(),
   getCsvVersion(),
  ]);
  if (key === runtime.timelineKey) return;
  setTimelineEvents(
   applyRules(
    expand(
     getSource(),
     new Date(getYearMin(), 0, 1),
     new Date(getYearMax(), 11, 31, 23, 59, 59, 999),
     recurring,
    ).events,
    getRules(),
    exclude,
    new Set(),
   ).events,
  );
  runtime.timelineKey = key;
 }

 return { ensureTimelineYears, timelineMonthBounds, ensureTimeline };
}
