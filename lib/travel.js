import { details } from './core.js';
import { eventParts } from './filters.js';
import { normalizePlace } from './organize.js';

const dayMs = 86400000;
const dayRangeCache = new WeakMap();
const dayOf = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
const isoDay = (day) => new Date(day).toISOString().slice(0, 10);
const dayNumber = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

export function isTrip(event) {
 const title = event.title || '';
 if (typeof title === 'string' && !title.includes('之旅')) return false;
 return /之旅(?:\s|$|[（(])/u.test(title);
}

function heading(line, first, last) {
 // 标题允许「【9/15】」或「【9/15】 出差」：以【】开头时取括号内文字作为日期标签，
 // 】之后的说明文字忽略；括号内不是纯日期（如「【01-02 临时安排】」）仍按无法归位处理。
 const raw = line.trim().replace(/^行程\s*[:：]\s*/, '');
 const bracket = /^【([^】]*)】/.exec(raw);
 const label = (bracket ? bracket[1] : raw).trim();
 const n = /^(?:day\s*(\d+)|第\s*([\d一二三四五六七八九十]+)\s*天)(?:\s|$|[：:])(?:.*)$/i.exec(label);
 if (n) {
  const number = Number(n[1] || n[2]) || dayNumber[n[2]];
  const day = first + (number - 1) * dayMs;
  return number > 0 && day <= last ? day : null;
 }
 const m =
  /^(?:(\d{4})[年/.-])?(\d{1,2})[月/.-](\d{1,2})日?(?:\s*(?:[（(]?(?:星期|周)[一二三四五六日天][）)]?)?\s*)$/.exec(
   label,
  );
 if (!m) {
  // A date-like heading we can't place must not inherit the preceding day.
  return /^(?:day\s*\d|第[\d一二三四五六七八九十]+天|\d{1,4}[年/.月-]\d)/i.test(label) ? null : undefined;
 }
 const firstYear = new Date(first).getUTCFullYear();
 const lastYear = new Date(last).getUTCFullYear();
 const candidates = [];
 for (let year = m[1] ? Number(m[1]) : firstYear; year <= (m[1] ? Number(m[1]) : lastYear); year++) {
  const date = Date.UTC(year, Number(m[2]) - 1, Number(m[3]));
  const value = new Date(date);
  if (
   date >= first &&
   date <= last &&
   value.getUTCMonth() + 1 === Number(m[2]) &&
   value.getUTCDate() === Number(m[3])
  )
   candidates.push(date);
 }
 return candidates.length === 1 ? candidates[0] : null;
}

function resolveHeading(event, line, first, last) {
 const source = sourceDayRange(event);
 if (!source) return heading(line, first, last);
 const sourceDay = heading(line, source.first, source.last);
 if (sourceDay === undefined || sourceDay === null) return sourceDay;
 const day = sourceDay + source.offset;
 return day >= first && day <= last ? day : null;
}

function dayRange(event) {
 const hit = dayRangeCache.get(event);
 if (hit) return hit;
 const first = dayOf(event.start);
 const last = dayOf(event.end > event.start ? new Date(+event.end - 1) : event.start);
 const range = [first, last];
 dayRangeCache.set(event, range);
 return range;
}

// Source-timezone wall dates for events parsed from an explicit TZID or
// VTIMEZONE. Trip headings are written in the source calendar, so resolve them
// there and map each source day to the displayed local day by calendar offset.
function sourceDayRange(event) {
 const source = event?.sourceDays;
 if (!source?.start || !source?.end) return null;
 const first = Date.parse(source.start + 'T00:00:00Z');
 const last = Date.parse(source.end + 'T00:00:00Z');
 if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return null;
 return { first, last, offset: dayRange(event)[0] - first };
}

export function tripDates(event) {
 const [first, last] = dayRange(event);
 return { start: isoDay(first), end: isoDay(last) };
}

// Calendar list segments use local midnights. The event end is exclusive.
export function eventListDays(event, from, to) {
 const start = new Date(Math.max(+event.start, +from));
 const last = new Date(Math.min(+(event.end > event.start ? new Date(+event.end - 1) : event.start), +to));
 if (start > last) return [];
 const day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
 const days = [];
 for (let date = day; date <= last;) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const segmentStart = new Date(Math.max(+date, +event.start));
  const allDay = event.allDay || (+segmentStart === +date && event.end >= next);
  const end = event.end >= next ? new Date(+next - 1) : event.end;
  days.push({ event, day: date, start: segmentStart, end, allDay });
  date = next;
 }
 return days;
}

export function tripPlace(event) {
 const { name } = eventParts(event.title);
 return name.replace(/之旅(?:\s|$|[（(]).*$/u, '').trim() || name;
}

const compactTripEnd = (start, end) => (start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end);

export function tripSelectLabel(event) {
 const { start, end } = tripDates(event);
 return String(event.title || tripPlace(event)).trim() + ' · ' + tripDateRange(start, end);
}

export function* occurrenceDays(events, from, to, splitTrips, keepOverlappingEvents = false, matchedDays) {
 const firstDay = dayOf(from),
  lastDay = dayOf(to);
 for (const event of events) {
  const matching = matchedDays?.get(event);
  if (matching) {
   if (splitTrips && isTrip(event)) {
    for (const { day, places } of matching) yield { day: dayOf(day), event, places };
   } else if (!splitTrips && isTrip(event)) {
    yield {
     day: dayOf(matching[0].day),
     event,
     places: [...new Set(matching.flatMap((row) => row.places))],
    };
   } else {
    // Ordinary multi-day events cover every matching day; place and partner
    // tallies stay anchored once per occurrence.
    const anchor = dayOf(matching[0].day);
    const places = [...new Set(matching.flatMap((row) => row.places))];
    for (const row of matching) {
     const day = dayOf(row.day);
     yield {
      day,
      event,
      places: day === anchor ? places : [],
      ...(day === anchor ? {} : { partners: [] }),
     };
    }
   }
   continue;
  }
  const [first, last] = dayRange(event);
  if (!splitTrips && isTrip(event)) {
   // With splitting off a trip is filed under its start date, so a trip that
   // starts before the requested range stays out of this range.
   if (first >= firstDay && first <= lastDay) yield { day: first, event, places: event.places };
   continue;
  }
  if (splitTrips && isTrip(event) && first !== last) {
   const itinerary = tripItinerary(event);
   for (let day = Math.max(first, firstDay); day <= Math.min(last, lastDay); day += dayMs) {
    yield { day, event, places: tripDayPlaces(itinerary, isoDay(day)) };
   }
   continue;
  }
  // Ordinary events (and single-day trips) are listed whenever they overlap
  // the range. Every covered day is an active day, while places and partners
  // count once per occurrence on its first in-range day.
  const start = Math.max(first, firstDay),
   end = Math.min(last, lastDay);
  for (let day = start; day <= end; day += dayMs) {
   yield {
    day,
    event,
    places: day === start ? event.places : [],
    ...(day === start ? {} : { partners: [] }),
   };
  }
 }
}

// Partner names attached to an occurrence row. Coverage-only days of a
// multi-day event carry an empty array so one occurrence counts once.
export function rowPartners(row) {
 return row?.partners ?? row?.event?.partners ?? [];
}

export function occurrenceCounts(rows, namesFor, mergeSameDay) {
 const counts = new Map(),
  seenByName = new Map();
 for (const row of rows) {
  for (const name of new Set(namesFor(row))) {
   if (mergeSameDay) {
    if (!seenByName.has(name)) seenByName.set(name, new Set());
    const dates = seenByName.get(name);
    if (dates.has(row.day)) continue;
    dates.add(row.day);
   }
   counts.set(name, (counts.get(name) || 0) + 1);
  }
 }
 return counts;
}

export function tripDateRange(start, end) {
 return start === end ? start : start + ' 至 ' + compactTripEnd(start, end);
}

export function tripShareFilename(place, start, end) {
 const safePlace = place.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
 return safePlace + '_' + start + (start === end ? '' : '_' + compactTripEnd(start, end));
}

// Resolve headings against the original span before clipping, including trips across New Year.
export function tripThrough(event, cutoff) {
 const [first, last] = dayRange(event),
  limit = dayOf(cutoff);
 const future = new Set(),
  kept = new Set();
 let hidden = false;
 const note = (event.note || '')
  .split('\n')
  .filter((line) => {
   const next = resolveHeading(event, line, first, last);
   if (next !== undefined) hidden = next !== null && next > limit;
   if (/^\s*Place\s*[:：]/i.test(line)) {
    for (const name of details({ description: line }).places) (hidden ? future : kept).add(name);
   }
   return !hidden;
  })
  .join('\n');
 const places = (event.places || []).filter((name) => !future.has(name) || kept.has(name));
 return { ...event, note, places };
}

export function tripDetails(event) {
 const [first, last] = dayRange(event);
 const start = isoDay(first),
  end = isoDay(last);
 if (first === last)
  return { start, end, days: [{ label: start, number: 1, places: [...(event.places || [])] }] };
 const groups = new Map(),
  assigned = new Set();
 const allowed = new Set(event.places || []);
 let day = null;
 const add = (key, place) => {
  if (!groups.has(key)) groups.set(key, []);
  const names = groups.get(key);
  if (!names.includes(place)) names.push(place);
  assigned.add(place);
 };
 for (const line of (event.note || '').split('\n')) {
  const next = resolveHeading(event, line, first, last);
  if (next !== undefined) {
   day = next;
   if (day !== null && !groups.has(day)) groups.set(day, []);
   continue;
  }
  if (!/^\s*Place\s*[:：]/i.test(line)) continue;
  for (const place of details({ description: line }).places) if (allowed.has(place)) add(day, place);
 }
 for (const place of event.places || []) if (!assigned.has(place)) add(null, place);
 const days = [...groups]
  .filter(([key]) => key !== null)
  .sort(([a], [b]) => a - b)
  .map(([key, places]) => ({ label: isoDay(key), number: (key - first) / dayMs + 1, places }));
 if (groups.has(null)) days.push({ label: '日期待确认', number: null, places: groups.get(null) });
 return { start, end, days };
}

// Normalise alias/whitespace variants so one place is never counted twice,
// keeping the first display name.
function uniquePlaceNames(names) {
 const seen = new Set(),
  out = [];
 for (const name of names || []) {
  const key = normalizePlace(name);
  if (!key || seen.has(key)) continue;
  seen.add(key);
  out.push(name);
 }
 return out;
}

// Split a trip into dated days plus the places that have no date heading (only
// LOCATION field or 「日期待确认」). Shared by the calendar rows and the
// occurrence tally so both apply the same first-day fill rule.
export function tripItinerary(event) {
 const parsed = tripDetails(event);
 const days = new Map();
 for (const day of parsed.days) if (day.number !== null) days.set(day.label, day.places);
 const assigned = new Set([...days.values()].flat());
 const undated = (event.places || []).filter((name) => !assigned.has(name));
 return { start: parsed.start, days, undated };
}

// Places for one itinerary day. Undated places attach only to the trip's first
// day; when the requested range excludes it they are left out, so a cross-year
// trip never leaks them onto an arbitrary day of the new period.
export function tripDayPlaces(itinerary, label) {
 const base = itinerary.days.get(label) || [];
 return uniquePlaceNames(label === itinerary.start ? [...base, ...itinerary.undated] : base);
}
