// Global event visibility: only local today and earlier events are shown.
// Future portions of cross-day events are clipped for view and aggregate
// calculations without modifying the stored or imported source data.
import { expand } from './core.js';
import { isTrip, tripThrough } from './travel.js';

export function visibleDayEnd(now = new Date()) {
 return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
}

export function visibleDayKey(now = new Date()) {
 return (
  now.getFullYear() +
  '-' +
  String(now.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(now.getDate()).padStart(2, '0')
 );
}

export function clipVisibleEvent(event, cutoff = visibleDayEnd()) {
 if (!event || !event.start || event.start > cutoff) return null;
 if (!(event.end > cutoff)) return event;
 // Preserve the exclusive midnight boundary, including on DST transitions.
 const end = new Date(+cutoff + 1);
 if (+event.end === +end) return event;
 return { ...(isTrip(event) ? tripThrough(event, cutoff) : event), end };
}

export function visibleEvents(events, now = new Date()) {
 const cutoff = visibleDayEnd(now);
 const visible = [];
 for (const event of events || []) {
  const clipped = clipVisibleEvent(event, cutoff);
  if (clipped) visible.push(clipped);
 }
 return visible;
}

export function expandVisible(events, from, to, recurring = true, now = new Date()) {
 const cutoff = visibleDayEnd(now);
 if (from > cutoff) return { events: [], capped: false, errors: 0 };
 const result = expand(events, from, to > cutoff ? cutoff : to, recurring);
 return { ...result, events: visibleEvents(result.events, now) };
}
