import { runtime } from './runtime.js';
import { visibleDayKey } from '../lib/visibility.js';
import { calendarCancelled, exceptionsByInstant } from '../lib/core.js';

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
  const max = new Date().getFullYear();
  let min = max;
  for (const event of getSource()) {
   if (calendarCancelled(event)) continue;
   const year = event.startDate?.toJSDate().getFullYear();
   if (Number.isFinite(year)) min = Math.min(min, year);
   if (!event.isRecurring()) continue;
   // An instance may move before the first year of its series.
   for (const item of exceptionsByInstant(event).values()) {
    if (calendarCancelled(item)) continue;
    const movedYear = item.startDate?.toJSDate().getFullYear();
    if (Number.isFinite(movedYear)) min = Math.min(min, movedYear);
   }
  }
  setYearMin(min);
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
   visibleDayKey(),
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
