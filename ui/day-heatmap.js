// Day-level heatmap grid for the timeline overview (日视图).
import { heatmapMonths } from '../lib/timeline.js';
import { eventListDays } from '../lib/travel.js';

export function createDayHeatmap(deps) {
 const {
  getTimelineEvents,
  getYearBounds,
  getFilteredView,
  getEventRows,
  getSelectedRange,
  getFocusedDay,
  setFocusedDay,
  dayGrid,
  timelineHintAttributes,
  hideFloatingHint,
  getHintOwner,
  dateInputValue,
 } = deps;

 function renderDailyOverview() {
  const { yearMin, yearMax } = getYearBounds();
  const timelineEvents = getTimelineEvents(),
   filteredView = getFilteredView(),
   eventRows = getEventRows(),
   selectedRange = getSelectedRange();
  const lastYear = timelineEvents.reduce(
   (last, event) =>
    Math.max(last, (event.end > event.start ? new Date(+event.end - 1) : event.start).getFullYear()),
   yearMax,
  );
  const days = new Map();
  const from = new Date(yearMin, 0, 1),
   to = new Date(lastYear, 11, 31, 23, 59, 59, 999);
  function record(day, field) {
   const date = dateInputValue(day);
   if (!days.has(date)) days.set(date, { total: 0, inRange: 0, scoped: 0, matched: 0 });
   days.get(date)[field]++;
  }
  function count(records, field, start = from, finish = to) {
   if (start > finish) return;
   for (const event of records) for (const row of eventListDays(event, start, finish)) record(row.day, field);
  }
  const { events, scoped, matched } = filteredView;
  const rangeStart = new Date(Math.max(+from, +filteredView.from)),
   rangeEnd = new Date(Math.min(+to, +filteredView.to));
  count(timelineEvents, 'total');
  count(events, 'inRange', rangeStart, rangeEnd);
  if (scoped) count(scoped, 'scoped', rangeStart, rangeEnd);
  if (matched) for (const row of eventRows) if (row.day >= from && row.day <= to) record(row.day, 'matched');
  const range = selectedRange;
  const grid = dayGrid;
  const restoreFocus = grid.contains?.(document.activeElement);
  const hintOwner = getHintOwner();
  if (hintOwner && grid.contains?.(hintOwner)) hideFloatingHint();
  const firstDay = dateInputValue(from),
   lastDay = dateInputValue(to);
  const preferredDay = getFocusedDay() || dateInputValue(new Date());
  const focusedDay = preferredDay < firstDay ? firstDay : preferredDay > lastDay ? lastDay : preferredDay;
  setFocusedDay(focusedDay);
  const atLatest = !grid.childElementCount || grid.scrollLeft >= grid.scrollWidth - grid.clientWidth - 1;
  const cell = (date) => {
   const { total = 0, inRange = 0, scoped: dateCount = 0, matched: matchCount = 0 } = days.get(date) || {};
   const level = matchCount
    ? 'match'
    : dateCount
      ? 'scope'
      : inRange
        ? scoped
          ? 'range-dim'
          : 'range'
        : 'base';
   const strength = Math.min(matchCount || dateCount || inRange || total, 4);
   const counts = timelineHintAttributes(
    date.replaceAll('-', '/'),
    total,
    matched ? matchCount : null,
    scoped ? dateCount : null,
   );
   return (
    '<span class="timeline-day-cell" data-day="' +
    date +
    '" data-layer="' +
    level +
    '" data-strength="' +
    strength +
    '" data-total="' +
    total +
    '" tabindex="' +
    (date === focusedDay ? '0' : '-1') +
    '" role="img" ' +
    counts +
    '></span>'
   );
  };
  grid.innerHTML = Array.from({ length: lastYear - yearMin + 1 }, (_, index) => {
   const year = yearMin + index;
   const selected = year >= Number(range[0].slice(0, 4)) && year <= Number(range[1].slice(0, 4));
   return (
    '<section class="timeline-heat-year" data-heat-year="' +
    year +
    '" aria-label="' +
    year +
    '年">' +
    '<div class="timeline-heat-months">' +
    heatmapMonths(year)
     .map(
      ({ month, days: calendarDays }) =>
       '<div class="timeline-heat-month" data-heat-month="' +
       month +
       '">' +
       calendarDays.map(cell).join('') +
       '</div>',
     )
     .join('') +
    '</div>' +
    '<h3' +
    (selected ? ' class="selected-year"' : '') +
    '>' +
    year +
    '</h3></section>'
   );
  }).join('');
  if (restoreFocus) grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  else if (atLatest) grid.scrollLeft = grid.scrollWidth;
 }
 return { renderDailyOverview };
}
