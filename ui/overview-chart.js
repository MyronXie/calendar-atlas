// Month overview bar chart (render + resize fitting). Day heatmap stays in app.js.
import { periodCounts, addMatches, monthlyColumns, barHeights } from '../lib/timeline.js';
import { collapsedSections } from './state.js';

const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthLabel = (index) => Math.floor(index / 12) + '-' + String((index % 12) + 1).padStart(2, '0');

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
     '<div tabindex="0" role="img" class="year-bar ' +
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
  if (getOverviewUnit() === 'day') return;
  const width = overviewBars.getBoundingClientRect().width - 1;
  if (width <= 0 || !overviewBounds) return;
  const [min, max] = overviewBounds;
  const track = $('timeline-track');
  const { columnWidth, yearGap, groups } = monthlyColumns(width, min, max);
  track.style.setProperty('--month-width', columnWidth + 'px');
  track.style.setProperty('--count-column', String(columnWidth));
  track.style.setProperty('--month-year-gap', yearGap + 'px');
  track.classList.toggle('readable-counts', columnWidth >= 18);
  const [a, b] = getSelectedRange().map(monthIndex);
  const annualPlotHeight = overviewBars.clientHeight - 16;
  $('timeline-year-bands').innerHTML = groups
   .map(({ year, left, width: span }) => {
    const total = monthlyOverview.totals.get(year) || 0;
    const height = barHeights(total, total, monthlyOverview.peak, annualPlotHeight).total;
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
     (span < String(total).length * 7 + 3 ? ' hidden' : '') +
     '>' +
     total +
     '</span></div>'
    );
   })
   .join('');
  $('timeline-month-axis').innerHTML = groups
   .map(({ year, start, end, left, width: span }) => {
    const total = monthlyOverview.totals.get(year) || 0;
    const selected = a < end && b >= start;
    const label = span >= 38 ? year : '&#39;' + String(year).slice(-2);
    return (
     '<span data-axis-year="' +
     year +
     '" data-year-total="' +
     total +
     '" class="' +
     (selected ? 'selected-year' : '') +
     '" title="' +
     year +
     '年 · ' +
     total +
     ' 条事件" style="left:' +
     (left + span / 2) +
     'px;width:' +
     span +
     'px">' +
     label +
     '</span>'
    );
   })
   .join('');
 }
 return { renderOverviewChart, fitOverviewChart };
}
