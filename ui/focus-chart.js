// Focus (frequency) chart + date-condition groups. Extracted from app.js.
import { criterion } from '../lib/filters.js';
import { frequencyBuckets, dateBucket, dateBucketLabel, dateBucketGroups } from '../lib/timeline.js';
import { collapsedSections } from './state.js';

export function createFocusChart(deps) {
 const {
  $,
  getFilteredView,
  getActiveCriteria,
  setActiveCriteria,
  applyCriterion,
  refresh,
  timelineBar,
  timelineHintAttributes,
  hideFloatingHint,
  getHintOwner,
  setupSlidingTabs,
  getSelectedRange,
 } = deps;
 let focusUnit = 'month';
 const frequencyBars = $('day-frequency-bars');
 const frequencyButtons = document.querySelectorAll('[data-frequency]');
 const dateCriterion = (unit, value) =>
  criterion('time', String(value), { scope: unit, label: dateBucketLabel(value, unit) });

 function renderFocusChart() {
  if (collapsedSections.timeline || !getFilteredView()) return;
  const filteredView = getFilteredView();
  const { events, scoped, matched, from, to } = filteredView;
  const rows = frequencyBuckets(events, scoped, matched, focusUnit, from, to);
  const bars = frequencyBars;
  const hintOwner = getHintOwner();
  if (hintOwner && bars.contains?.(hintOwner)) hideFloatingHint();
  const peak = Math.max(1, ...rows.map((row) => row.total));
  const current = dateCriterion(focusUnit, dateBucket(new Date(), focusUnit));
  $('timeline-current').title = '选择' + current.label;
  bars.innerHTML = rows
   .map((row) => {
    const { value, label, title, total, scoped, matched: hit } = row;
    const active = getActiveCriteria().some((c) => c.id === dateCriterion(focusUnit, value).id);
    const counts = timelineHintAttributes(
     title,
     total,
     matched ? hit : null,
     filteredView.scoped ? scoped : null,
    );
    const shortLabel = focusUnit === 'year' ? '&#39;' + label.slice(-2) : label;
    return (
     '<button type="button" class="year-bar frequency-bar' +
     (active ? ' selected' : '') +
     '" data-frequency-bucket="' +
     value +
     '" data-total="' +
     total +
     '" data-scoped="' +
     scoped +
     '" data-matched="' +
     hit +
     '" aria-pressed="' +
     active +
     '" ' +
     counts +
     '>' +
     timelineBar({
      total,
      inRange: total,
      scoped: filteredView.scoped ? scoped : null,
      matched: matched ? hit : null,
      peak,
      label,
      shortLabel,
     }) +
     '</button>'
    );
   })
   .join('');
  for (const bar of bars.querySelectorAll('[data-frequency-bucket]'))
   bar.onclick = () => {
    const value = Number(bar.dataset.frequencyBucket);
    applyCriterion(dateCriterion(focusUnit, value));
    bars.querySelector('[data-frequency-bucket="' + value + '"]')?.focus({ preventScroll: true });
   };
  renderDateGroups(rows.length);
  fitFrequencyChart();
 }
 function renderDateGroups(slots) {
  const bar = $('focus-date-groups'),
   unit = focusUnit;
  const groups = dateBucketGroups(unit);
  bar.hidden = !groups.length;
  if (bar.hidden) return;
  bar.style.setProperty('--frequency-slots', slots);
  const selected = new Set(
   getActiveCriteria()
    .filter((c) => c.kind === 'time' && c.scope === unit)
    .map((c) => Number(c.value)),
  );
  const parts = groups
   .flatMap((group) => group.ranges.map(([start, end]) => ({ group, start, end })))
   .sort((a, b) => a.start - b.start);
  const offset = unit === 'hour' || unit === 'weekday' ? 1 : 0;
  bar.innerHTML = parts
   .map(({ group, start, end }) => {
    const active = group.values.every((value) => selected.has(value));
    const edge = (hour) => String(hour).padStart(2, '0') + ':00';
    const [first, last] = group.ranges;
    const label =
     group.label + (unit === 'hour' ? ' ' + edge((last || first)[0]) + '–' + edge(first[1]) : '');
    return (
     '<button type="button" style="grid-column:' +
     (start + offset) +
     ' / ' +
     (end + offset) +
     '" data-date-part="' +
     start +
     '" title="' +
     label +
     '" aria-label="' +
     label +
     '" aria-pressed="' +
     active +
     '">' +
     group.label +
     '</button>'
    );
   })
   .join('');
  for (const button of bar.querySelectorAll('[data-date-part]'))
   button.onclick = () => {
    const part = parts.find((item) => item.start === Number(button.dataset.datePart));
    const criteria = part.group.values.map((value) => dateCriterion(unit, value));
    const ids = new Set(criteria.map((c) => c.id));
    const remove = part.group.values.every((value) => selected.has(value));
    const next = getActiveCriteria().filter((c) => !ids.has(c.id));
    if (!remove) next.push(...criteria);
    setActiveCriteria(next);
    refresh();
    bar.querySelector('[data-date-part="' + part.start + '"]')?.focus({ preventScroll: true });
   };
 }
 function fitFrequencyChart() {
  const { clientWidth: width, childElementCount: count } = frequencyBars;
  if (!width || !count) return;
  const compact = (width - 4 * (count - 1)) / count < 29;
  frequencyBars.classList.toggle('compact-years', compact);
  const gap = compact ? 1 : 4;
  frequencyBars.style.setProperty('--count-column', String(Math.max(1, (width - gap * (count - 1)) / count)));
 }
 function clearDateConditions() {
  setActiveCriteria(getActiveCriteria().filter((c) => c.kind !== 'time'));
  refresh();
 }
 setupSlidingTabs(frequencyButtons, (button) => {
  focusUnit = button.dataset.frequency;
  renderFocusChart();
  return frequencyBars;
 });
 $('timeline-current').onclick = () => {
  if (!getSelectedRange().length) return;
  const next = getActiveCriteria().filter((c) => c.kind !== 'time' || c.scope !== focusUnit);
  next.push(dateCriterion(focusUnit, dateBucket(new Date(), focusUnit)));
  setActiveCriteria(next);
  refresh();
 };
 $('timeline-clear-dates').onclick = clearDateConditions;

 return {
  renderFocusChart,
  fitFrequencyChart,
  dateCriterion,
  getFocusUnit: () => focusUnit,
  clearDateConditions,
 };
}
