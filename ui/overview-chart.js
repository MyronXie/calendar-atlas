// Month overview bar chart (render + resize fitting). Day heatmap stays in app.js.
import { periodCounts, addMatches, monthlyColumns, barHeights } from '../lib/timeline.js';
import { collapsedSections } from './state.js';

const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthLabel = (index) => Math.floor(index / 12) + '-' + String((index % 12) + 1).padStart(2, '0');
// 11px tabular-nums digits advance ~7px; add a little room for the stroke halo.
const YEAR_COUNT_DIGIT_WIDTH = 7;
const YEAR_COUNT_PADDING = 4;
const yearCountSpan = (total) =>
 String(Math.max(0, Math.round(total))).length * YEAR_COUNT_DIGIT_WIDTH + YEAR_COUNT_PADDING;

// Smallest track width whose columns all reach `minColumn`. Groups are always whole
// 12-month years, so give every year the width its widest count needs plus the year
// gap, and settle the gap feedback in one correction pass instead of looping.
function widthForMinColumn(minColumn, min, max) {
 const count = max - min + 1;
 const years = count / 12;
 let yearGap = years > 1 ? 3 : 0;
 let width = Math.ceil(minColumn * count) + yearGap * (years - 1);
 let layout = monthlyColumns(width, min, max);
 if (layout.yearGap !== yearGap) {
  width = Math.ceil(minColumn * count) + layout.yearGap * (years - 1);
  layout = monthlyColumns(width, min, max);
 }
 return { width, layout };
}

export function createOverviewChart(deps) {
 const {
  $,
  getFilteredView,
  isFocus,
  ensureTimeline,
  timelineMonthBounds,
  getSelectedRange,
  getTimelineEvents,
  overviewBars,
  timelineHintAttributes,
  timelineBar,
  hideFloatingHint,
  getHintOwner,
  renderDailyOverview,
  getOverviewUnit,
 } = deps;
 let overviewBounds, monthlyOverview;
 let lastBandsHtml = null;
 let lastAxisHtml = null;
 let alignedSelectionKey = null;
 let lastScrollable = false;

 function renderOverviewChart() {
  if (collapsedSections.timeline || isFocus() || !getFilteredView()) return;
  ensureTimeline();
  const daily = getOverviewUnit() === 'day';
  $('timeline-overview-scroll').hidden = daily;
  $('timeline-day-chart').hidden = !daily;
  if (daily) {
   renderDailyOverview();
   return;
  }
  const filteredView = getFilteredView(),
   timelineEvents = getTimelineEvents(),
   selectedRange = getSelectedRange();
  const monthBounds = timelineMonthBounds();
  const min = Math.floor(monthBounds[0] / 12) * 12;
  const max = Math.floor(monthBounds[1] / 12) * 12 + 11;
  overviewBounds = [min, max];
  const [a, b] = selectedRange.map(monthIndex);
  const periods = periodCounts(timelineEvents, true, min, max);
  addMatches(periods, filteredView.events, true, min, 'inRange');
  const hasDates = Boolean(filteredView.scoped);
  if (hasDates) addMatches(periods, filteredView.scoped, true, min, 'scoped');
  const hasMatches = Boolean(filteredView.matched);
  if (hasMatches) addMatches(periods, filteredView.matched, true, min);
  const peak = Math.max(1, ...periods.map((p) => p.total));
  const totals = periodCounts(timelineEvents, false, Math.floor(min / 12), Math.floor(max / 12));
  monthlyOverview = {
   totals: new Map(totals.map((row) => [row.index, row.total])),
   peak: Math.max(0, ...totals.map((row) => row.total)),
  };
  const hintOwner = getHintOwner();
  if (hintOwner && overviewBars.contains?.(hintOwner)) hideFloatingHint();
  overviewBars.innerHTML = periods
   .map(({ index, total, inRange = 0, scoped = 0, matched }) => {
    const date = monthLabel(index);
    const hit = hasMatches ? matched : null;
    const selected = index >= a && index <= b;
    const dates = hasDates ? scoped : null;
    const counts = timelineHintAttributes(date, total, hit, dates);
    return (
     '<div tabindex="0" role="button" class="year-bar ' +
     (selected ? 'selected ' : '') +
     (index > min && index % 12 === 0 ? 'year-start' : '') +
     '" data-period="' +
     index +
     '" data-total="' +
     total +
     '" data-matched="' +
     (hit ?? 0) +
     '" ' +
     counts +
     '>' +
     timelineBar({ total, inRange, scoped: dates, matched: hit, peak }) +
     '</div>'
    );
   })
   .join('');
  fitOverviewChart();
 }
 function fitOverviewChart() {
  if (getOverviewUnit() === 'day' || !overviewBounds) return;
  const scroll = $('timeline-overview-scroll');
  const track = $('timeline-track');
  const bands = $('timeline-year-bands');
  const axis = $('timeline-month-axis');
  if (!scroll || !track || !bands || !axis) return;
  // Measure the scroll container, not the track: a track min-width must not feed back
  // into the next measurement (that is what stops the chart from shrinking again).
  const available = (scroll.clientWidth || overviewBars.getBoundingClientRect().width) - 1;
  if (available <= 0) return;
  const [min, max] = overviewBounds;
  const base = monthlyColumns(available, min, max);
  // Reserve enough room for each year's count text (leftmost/rightmost included) so
  // three- and four-digit totals never need to be clipped or overlap a neighbour.
  let minColumn = 0;
  for (const group of base.groups) {
   const total = monthlyOverview.totals.get(group.year) || 0;
   minColumn = Math.max(minColumn, yearCountSpan(total) / 12);
  }
  let layout = base;
  let trackMinWidth = '';
  let scrollable = false;
  if (minColumn > 0 && base.columnWidth + 0.001 < minColumn) {
   const fitted = widthForMinColumn(minColumn, min, max);
   layout = fitted.layout;
   trackMinWidth = fitted.width + 'px';
   scrollable = true;
  }
  const variables = {
   '--month-width': layout.columnWidth + 'px',
   '--count-column': String(layout.columnWidth),
   '--month-year-gap': layout.yearGap + 'px',
  };
  for (const [name, value] of Object.entries(variables)) track.style.setProperty(name, value);
  const readable = layout.columnWidth >= 18;
  track.classList.toggle('readable-counts', readable);
  if (track.style.minWidth !== trackMinWidth) track.style.minWidth = trackMinWidth;
  track.classList.toggle('is-scrollable', scrollable);
  const [a, b] = getSelectedRange().map(monthIndex);
  // On first scrollable layout and whenever the selection changes, land with the
  // selected range's last year fully in view. Later manual scrolls, redraws and
  // resizes keep their position so the chart is not yanked back.
  const selectionKey = a + ':' + b;
  if (scrollable && (selectionKey !== alignedSelectionKey || !lastScrollable)) {
   const viewport = scroll.clientWidth || scroll.getBoundingClientRect().width || 0;
   const groups = layout.groups;
   const first = groups[0];
   const last = groups[groups.length - 1];
   const targetYear = Math.floor(b / 12);
   const target =
    groups.find((group) => group.year === targetYear) || (targetYear < first.year ? first : last);
   if (viewport > 0 && target) {
    const trackWidth = last.left + last.width;
    const maxScroll = Math.max(0, trackWidth - viewport);
    const left = Math.min(maxScroll, Math.max(0, target.left + target.width - viewport));
    scroll.scrollLeft = left;
   }
   alignedSelectionKey = selectionKey;
  }
  lastScrollable = scrollable;
  const annualPlotHeight = overviewBars.clientHeight - 16;
  const bandsHtml = layout.groups
   .map(({ year, left, width: span }) => {
    const total = monthlyOverview.totals.get(year) || 0;
    const height = barHeights(total, total, monthlyOverview.peak, annualPlotHeight).total;
    const fits = span + 0.5 >= yearCountSpan(total);
    return (
     '<div class="timeline-year-band" data-year-total="' +
     total +
     '" style="left:' +
     left +
     'px;width:' +
     span +
     'px;height:' +
     height +
     'px"><span class="timeline-year-count"' +
     (fits ? '' : ' hidden') +
     '>' +
     total +
     '</span></div>'
    );
   })
   .join('');
  if (bandsHtml !== lastBandsHtml) {
   bands.innerHTML = bandsHtml;
   lastBandsHtml = bandsHtml;
  }
  const axisHtml = layout.groups
   .map(({ year, start, end, left, width: span }) => {
    const total = monthlyOverview.totals.get(year) || 0;
    const selected = a < end && b >= start;
    const label = span >= 38 ? year : '&#39;' + String(year).slice(-2);
    const name = year + '年 · ' + total + ' 条事件';
    return (
     '<span data-axis-year="' +
     year +
     '" data-year-total="' +
     total +
     '" role="button" tabindex="0" aria-label="' +
     name +
     '" class="' +
     (selected ? 'selected-year' : '') +
     '" title="' +
     name +
     '" style="left:' +
     (left + span / 2) +
     'px;width:' +
     span +
     'px">' +
     label +
     '</span>'
    );
   })
   .join('');
  if (axisHtml !== lastAxisHtml) {
   const active = document.activeElement;
   const focusYear =
    active && axis.contains && axis.contains(active) ? active.getAttribute('data-axis-year') : null;
   axis.innerHTML = axisHtml;
   lastAxisHtml = axisHtml;
   if (focusYear) {
    const next = axis.querySelector('[data-axis-year="' + focusYear + '"]');
    if (next) next.focus({ preventScroll: true });
   }
  }
 }
 // Watch the real available width so widening the window can shrink the chart back.
 if (typeof ResizeObserver === 'function') {
  const scroll = $('timeline-overview-scroll');
  if (scroll) new ResizeObserver(fitOverviewChart).observe(scroll);
 }
 return { renderOverviewChart, fitOverviewChart };
}
