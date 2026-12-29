// Calendar date range helpers: local date input values, calendar bounds and clamping.
import { visibleDayKey } from '../lib/visibility.js';
import { runtime } from './runtime.js';

export function createDateRange({ $, calendarCancelled, exceptionsByInstant, getSource }) {
 const isFocusView = () => runtime.timeMode === 'focus';
 const dateInputValue = (date) =>
  date.getFullYear() +
  '-' +
  String(date.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(date.getDate()).padStart(2, '0');
 function calendarLocalDate(time) {
  if (!time) return null;
  const date = time.toJSDate?.();
  if (!date || !Number.isFinite(date.getTime())) return null;
  const value = time.isDate
   ? String(time.year).padStart(4, '0') +
     '-' +
     String(time.month).padStart(2, '0') +
     '-' +
     String(time.day).padStart(2, '0')
   : dateInputValue(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return { date, value };
 }
 let calendarBoundsCache = { source: null, day: '', min: '', max: '' };
 function calendarDateBounds(events = getSource()) {
  const today = visibleDayKey();
  if (calendarBoundsCache.source === events && calendarBoundsCache.day === today)
   return { min: calendarBoundsCache.min, max: calendarBoundsCache.max };
  let min = '',
   max = '';
  const addSpan = (startTime, endTime) => {
   const startInfo = calendarLocalDate(startTime);
   if (!startInfo || startInfo.value > today) return;
   let lastValue = startInfo.value;
   const endInfo = calendarLocalDate(endTime);
   if (endInfo && endInfo.date > startInfo.date) {
    const lastDay = dateInputValue(new Date(+endInfo.date - 1));
    if (/^\d{4}-\d{2}-\d{2}$/.test(lastDay) && lastDay > lastValue) lastValue = lastDay;
   }
   if (lastValue > today) lastValue = today;
   if (!min || startInfo.value < min) min = startInfo.value;
   if (!max || lastValue > max) max = lastValue;
  };
  for (const event of events) {
   if (!event?.startDate || calendarCancelled(event)) continue;
   const startInfo = calendarLocalDate(event.startDate);
   if (!startInfo) continue;
   if (!event.isRecurring?.()) {
    addSpan(event.startDate, event.endDate);
    continue;
   }
   try {
    // Check moved instances independently, even when the series starts in the future.
    const exceptions = exceptionsByInstant(event);
    for (const item of exceptions.values()) {
     if (!calendarCancelled(item)) addSpan(item.startDate, item.endDate);
    }
    if (startInfo.value > today) continue;
    const iterator = event.iterator();
    for (let attempts = 0; attempts < 100000; attempts++) {
     const next = iterator.next();
     if (!next) break;
     const nextInfo = calendarLocalDate(next);
     if (nextInfo && nextInfo.value > today) break;
     if (exceptions.size && exceptions.has(+next.toJSDate())) continue;
     const occurrence = event.getOccurrenceDetails(next);
     if (calendarCancelled(occurrence.item)) continue;
     addSpan(occurrence.startDate, occurrence.endDate);
    }
   } catch {
    addSpan(event.startDate, event.endDate);
   }
  }
  calendarBoundsCache = { source: events, day: today, min, max };
  return { min, max };
 }
 function calendarMinDate() {
  return calendarDateBounds().min;
 }
 function rangeBounds(bounds) {
  if (typeof bounds === 'string') return { min: bounds || '', max: '' };
  return { min: bounds?.min || '', max: bounds?.max || '' };
 }
 function clampDateRange(range, bounds) {
  const { min, max } = rangeBounds(bounds);
  const [start = '', end = ''] = Array.isArray(range) ? range : [];
  if (!min && !max) return [start, end];
  const clamp = (value) => {
   if (!value) return '';
   if (min && value < min) return min;
   if (max && value > max) return max;
   return value;
  };
  let from = clamp(start),
   to = clamp(end);
  if (from && to && from > to) {
   if (min && end && end < min) {
    from = min;
    to = min;
   } else if (max && start && start > max) {
    from = max;
    to = max;
   }
  }
  return [from, to];
 }
 function normalizeDateRange(range, bounds = calendarDateBounds()) {
  return clampDateRange(range, bounds);
 }
 function clampDateFields(fromField, toField, bounds = calendarDateBounds()) {
  if (!fromField || !toField) return false;
  const { min, max } = rangeBounds(bounds);
  if (!min && !max) return false;
  const [from, to] = clampDateRange([fromField.value || '', toField.value || ''], { min, max });
  let changed = false;
  if (fromField.value !== from) {
   fromField.value = from;
   changed = true;
  }
  if (toField.value !== to) {
   toField.value = to;
   changed = true;
  }
  return changed;
 }
 function syncCalendarMinDate() {
  const bounds = calendarDateBounds();
  for (const id of ['from', 'to', 'annual-range-from', 'annual-range-to']) {
   const field = $(id);
   if (!field) continue;
   for (const key of ['min', 'max']) {
    const value = bounds[key];
    if (value) {
     field[key] = value;
     field.setAttribute?.(key, value);
    } else {
     field[key] = '';
     field.removeAttribute?.(key);
    }
   }
  }
  clampDateFields($('from'), $('to'), bounds);
  clampDateFields($('annual-range-from'), $('annual-range-to'), bounds);
  return bounds.min;
 }
 function recentTimeRange() {
  const now = new Date(),
   from = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1);
  return [dateInputValue(from), dateInputValue(now)];
 }
 function formatRangeLabel(start, end) {
  return start.replaceAll('-', '/') + '~' + end.replaceAll('-', '/');
 }
 return {
  isFocusView,
  dateInputValue,
  calendarLocalDate,
  calendarDateBounds,
  calendarMinDate,
  rangeBounds,
  normalizeDateRange,
  clampDateFields,
  syncCalendarMinDate,
  recentTimeRange,
  formatRangeLabel,
 };
}
