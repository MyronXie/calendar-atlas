// Timeline bar markup and hover/focus hint labels shared by the overview,
// focus, day-heat and gesture controllers. The factory reads the live chart
// height and frequency element instead of caching layout values.
import { escape as E } from '../lib/core.js';
import { barHeights, timelineCountLayout } from '../lib/timeline.js';

export function createTimelineView({ frequencyBars, getChartHeight }) {
 function timelineHintRows(total, matched, scoped) {
  return [
   ['hit', '筛选命中', matched],
   ['dates', '日期范围', scoped],
   ['total', '全部', total],
  ].filter(([, , count]) => count !== null && count !== undefined);
 }

 function hintLabel(label, total, matched, scoped) {
  return (
   label +
   '，' +
   timelineHintRows(total, matched, scoped)
    .map(([, name, count]) => name + ' ' + count + '条')
    .join('，')
  );
 }

 function timelineHintAttributes(label, total, matched, scoped) {
  return (
   'data-timeline-hint="' +
   E(label) +
   '" data-hint-hit="' +
   (matched ?? '') +
   '" data-hint-dates="' +
   (scoped ?? '') +
   '" aria-label="' +
   E(hintLabel(label, total, matched, scoped)) +
   '"'
  );
 }

 function timelineBar({ total, inRange, scoped, matched, peak, label, shortLabel }) {
  // The filter chart reserves room for labels that can move above the tallest bar.
  const plot = Math.max(
   1,
   frequencyBars.clientHeight ? frequencyBars.clientHeight - 28 : getChartHeight() - (label ? 46 : 54),
  );
  const range = barHeights(total, inRange, peak, plot),
   dates = barHeights(total, scoped ?? 0, peak, plot),
   hit = barHeights(total, matched ?? 0, peak, plot);
  const distinctDate = scoped !== total && scoped !== matched;
  const layout = timelineCountLayout(range.total, distinctDate ? dates.matched : 0, hit.matched);
  const count = (value, className, position) =>
   position
    ? '<span class="bar-number ' +
      className +
      (position.inside ? ' inside' : '') +
      '" style="--count-digits:' +
      String(value).length +
      ';bottom:' +
      position.bottom +
      'px" aria-hidden="true">' +
      value +
      '</span>'
    : '';
  return (
   '<span class="bar-stack" style="height:' +
   range.total +
   'px;--range-height:' +
   range.matched +
   'px;--scoped-height:' +
   dates.matched +
   'px;--matched-height:' +
   hit.matched +
   'px">' +
   '<i class="bar-original"></i><i class="bar-range"></i>' +
   (scoped === null ? '' : '<i class="bar-scoped"></i>') +
   (matched === null ? '' : '<i class="bar-matched"></i>') +
   (total
    ? count(total, 'barcount', layout.total) +
      count(scoped, 'bar-date-count', layout.dated) +
      count(matched, 'bar-match-count', layout.hit)
    : '') +
   '</span>' +
   (label
    ? '<span class="bar-label"><span class="year-full">' +
      label +
      '</span><span class="year-short" aria-hidden="true">' +
      shortLabel +
      '</span></span>'
    : '')
  );
 }

 return { timelineHintRows, hintLabel, timelineHintAttributes, timelineBar };
}
