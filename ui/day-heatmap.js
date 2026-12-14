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
  hintLabel,
  hideFloatingHint,
  getHintOwner,
  dateInputValue,
 } = deps;

 let base, cells, years;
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
  if (base?.events !== timelineEvents || base.first !== yearMin || base.last !== lastYear) {
   count(timelineEvents, 'total');
   base = {
    events: timelineEvents,
    first: yearMin,
    last: lastYear,
    totals: new Map([...days].map(([date, value]) => [date, value.total])),
   };
  }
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
  const cell = (date, node) => {
   const total = base.totals.get(date) || 0;
   const { inRange = 0, scoped: dateCount = 0, matched: matchCount = 0 } = days.get(date) || {};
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
   const hit = matched ? String(matchCount) : '',
    scope = scoped ? String(dateCount) : '';
   if (node) {
    const data = node.dataset;
    if (data.layer !== level) data.layer = level;
    if (data.strength !== String(strength)) data.strength = String(strength);
    if (data.total === String(total) && data.hintHit === hit && data.hintDates === scope) return;
    data.total = String(total);
    data.hintHit = hit;
    data.hintDates = scope;
    node.setAttribute(
     'aria-label',
     hintLabel(date.replaceAll('-', '/'), total, matched ? matchCount : null, scoped ? dateCount : null),
    );
    return;
   }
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
  const selectedYear = (year) => year >= Number(range[0].slice(0, 4)) && year <= Number(range[1].slice(0, 4));
  if (cells?.length && cells[0].dataset.day === firstDay && cells[cells.length - 1].dataset.day === lastDay) {
   for (const title of years)
    title.classList.toggle('selected-year', selectedYear(Number(title.textContent)));
   for (const node of cells) cell(node.dataset.day, node);
   return;
  }
  grid.innerHTML = Array.from({ length: lastYear - yearMin + 1 }, (_, index) => {
   const year = yearMin + index;
   const selected = selectedYear(year);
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
       calendarDays.map((date) => cell(date)).join('') +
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
  cells = grid.querySelectorAll('.timeline-day-cell');
  years = grid.querySelectorAll('.timeline-heat-year h3');
  if (restoreFocus) grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  else if (atLatest) grid.scrollLeft = grid.scrollWidth;
 }
 return { renderDailyOverview };
}
