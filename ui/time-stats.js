// Time-panel statistics strip: totals / date-condition / matched counts and auto font sizing.
export function createTimeStats({
 $,
 entityIcon,
 occurrenceDays,
 activityStats,
 timelineHintAttributes,
 hideFloatingHint,
 getHintOwner,
 getFilteredView,
}) {
 function fitTimeStatValues() {
  const stats = $('timeline-stats');
  if (!stats.clientWidth) return;
  const values = [...stats.querySelectorAll('.timeline-stat-number')];
  const extras = values.map((value) => value.querySelector('.timeline-stat-extra'));
  for (const value of values) value.style.fontSize = '';
  for (const extra of extras) if (extra) extra.hidden = false;
  const available = values.map((value) => value.parentElement.clientWidth);
  const fullWidths = values.map((value) => value.getBoundingClientRect().width);
  for (const [i, extra] of extras.entries()) if (extra) extra.hidden = fullWidths[i] > available[i];
  const sizes = values.map((value) => {
   const width = value.getBoundingClientRect().width,
    available = value.parentElement.clientWidth;
   return width > available
    ? Math.floor(((parseFloat(getComputedStyle(value).fontSize) * available) / width) * 10) / 10
    : null;
  });
  for (const [i, size] of sizes.entries()) if (size !== null) values[i].style.fontSize = size + 'px';
 }
 function renderTimeStats(events, scoped, matched, from, to) {
  const split = $('split-trip-days').checked;
  const summaries = new Map();
  const summarize = (records) => {
   if (!summaries.has(records)) {
    const days = occurrenceDays(
     records,
     from,
     to,
     split,
     false,
     records === matched ? getFilteredView()?.matchedDays : null,
    );
    summaries.set(records, activityStats(records, [...days]));
   }
   return summaries.get(records);
  };
  const totals = summarize(events),
   dates = scoped ? summarize(scoped) : null,
   matches = matched ? summarize(matched) : null;
  const stats = $('timeline-stats');
  const focusedStat = document.activeElement?.dataset.statIndex;
  const hintOwner = getHintOwner();
  if (hintOwner && stats.contains?.(hintOwner)) hideFloatingHint();
  const weights = [];
  const separator = '<span aria-hidden="true"> / </span>';
  stats.innerHTML = totals
   .map(([label, total], i) => {
    const hit = matches?.[i][1],
     dated = dates?.[i][1];
    const count =
     (matches ? '<strong class="timeline-stat-hit">' + hit + '</strong>' + separator : '') +
     (dates
      ? (matches ? '<span class="timeline-stat-extra">' : '') +
        '<span class="timeline-stat-dates">' +
        dated +
        '</span>' +
        separator +
        (matches ? '</span>' : '')
      : '') +
     total;
    const digits = [total, hit, dated]
     .filter((n) => n !== undefined)
     .map(String)
     .join('/').length;
    weights.push('minmax(0,' + Math.max(5, digits) + 'fr)');
    const icon = ['event', 'calendar-day', 'place', 'person'][i];
    return (
     '<div class="timeline-stat-cell"><dt aria-label="' +
     label +
     '">' +
     entityIcon(icon) +
     '<span>' +
     label +
     '：</span></dt><dd>' +
     '<button type="button" class="timeline-stat-button" data-stat-index="' +
     i +
     '" data-total="' +
     total +
     '" ' +
     timelineHintAttributes(label, total, hit ?? null, dated ?? null) +
     '>' +
     '<span class="timeline-stat-number" aria-hidden="true">' +
     count +
     '</span></button></dd></div>'
    );
   })
   .join('');
  stats.style.setProperty('--timeline-stat-columns', weights.join(' '));
  fitTimeStatValues();
  if (focusedStat !== undefined)
   stats.querySelector('[data-stat-index="' + focusedStat + '"]')?.focus({ preventScroll: true });
 }
 return { renderTimeStats, fitTimeStatValues };
}
