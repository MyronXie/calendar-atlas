// Event-list row HTML builders (title, chips, note highlight, entity links, day heading).
// Pure string builders; shared criteria state is read through getters.
const escapeHtml = (value) =>
 String(value ?? '').replace(
  /[&<>"']/g,
  (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
 );

export function escapeRegExp(value) {
 return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function highlightMatches(text, values, { className = 'filter-highlight', escape = escapeHtml } = {}) {
 const raw = String(text ?? '');
 const needles = (Array.isArray(values) ? values : [values])
  .map((value) => String(value ?? ''))
  .filter(Boolean);
 if (!needles.length) return escape(raw);
 const alternatives = [...new Set(needles)].sort((a, b) => b.length - a.length).map(escapeRegExp);
 let html = '';
 let start = 0;
 for (const match of raw.matchAll(new RegExp(alternatives.join('|'), 'gi'))) {
  if (!match[0].length) continue;
  html +=
   escape(raw.slice(start, match.index)) +
   '<mark class="' +
   escape(className) +
   '">' +
   escape(match[0]) +
   '</mark>';
  start = match.index + match[0].length;
 }
 return html + escape(raw.slice(start));
}

// Shared row builders for related-event/place lists and monthly/inline record lists.
// Callers keep their own date formatter, container class, list wrapper and click delegation.
export function detailEventRow({
 tag = 'div',
 rowClass = 'places-event',
 timeText = '',
 datetime = '',
 title = '',
 titleClass = 'detail-text-action',
 attribute = '',
 value = '',
 ariaLabel = '',
 escape = escapeHtml,
} = {}) {
 const time = datetime
  ? '<time datetime="' + escape(datetime) + '">' + escape(timeText) + '</time>'
  : '<time>' + escape(timeText) + '</time>';
 const data = attribute ? ' ' + attribute + '="' + escape(value) + '"' : '';
 return (
  '<' +
  tag +
  ' class="' +
  rowClass +
  '">' +
  time +
  '<button type="button" class="' +
  titleClass +
  '"' +
  data +
  ' aria-haspopup="dialog" aria-controls="event-detail-dialog"' +
  (ariaLabel ? ' aria-label="' + escape(ariaLabel) + '"' : '') +
  '>' +
  escape(title) +
  '</button></' +
  tag +
  '>'
 );
}

export function detailPlaceRow({
 rowClass = 'places-event',
 leadHtml = '',
 title = '',
 titleClass = 'detail-text-action',
 attribute = '',
 value = '',
 controls = 'place-detail-dialog',
 ariaLabel = '',
 escape = escapeHtml,
} = {}) {
 return (
  '<div class="' +
  rowClass +
  '">' +
  leadHtml +
  '<button type="button" class="' +
  titleClass +
  '"' +
  (attribute ? ' ' + attribute + '="' + escape(value) + '"' : '') +
  ' aria-haspopup="dialog" aria-controls="' +
  controls +
  '"' +
  (ariaLabel ? ' aria-label="' + escape(ariaLabel) + '"' : '') +
  '>' +
  escape(title) +
  '</button></div>'
 );
}

export function detailChipButton({
 className = 'annual-month-chip',
 attribute = '',
 value = '',
 controls = '',
 text = '',
 ariaLabel = '',
 escape = escapeHtml,
} = {}) {
 return (
  '<button type="button" class="' +
  className +
  '"' +
  (attribute ? ' ' + attribute + '="' + escape(value) + '"' : '') +
  (controls ? ' aria-haspopup="dialog" aria-controls="' + controls + '"' : '') +
  (ariaLabel ? ' aria-label="' + escape(ariaLabel) + '"' : '') +
  '>' +
  escape(text) +
  '</button>'
 );
}

export function createEventRows({
 E,
 entityIcon,
 eventParts,
 criterion,
 matchesCriterionDate,
 filterHighlights,
 getAppliedCriteria,
}) {
 function eventTitleText(title) {
  const { group, name } = eventParts(title);
  const mark = (kind, value, text) =>
   filterHighlights(kind, value) ? '<mark class="filter-highlight">' + E(text) + '</mark>' : E(text);
  if (!group) return mark('event', name, title);
  const separator = title.search(/[\]】]/) + 1;
  return mark('group', group, title.slice(0, separator)) + mark('event', name, title.slice(separator));
 }
 function filterChip(attribute, label, value, icon = '', draft = false) {
  return (
   '<button type="button"' +
   (draft ? ' class="is-draft"' : '') +
   ' ' +
   attribute +
   ' aria-label="' +
   E(label) +
   '">' +
   (icon ? entityIcon(icon) : '') +
   '<strong>' +
   E(value) +
   '</strong>' +
   entityIcon('dialog-close', 'filter-chip-dismiss') +
   '</button>'
  );
 }
 function highlightNote(text, values) {
  return highlightMatches(text, values, { className: 'filter-highlight', escape: E });
 }
 function eventEntities(names, kind, index, visible, expanded = false, matchedNames = null) {
  const isPlace = kind === 'place';
  const wrapper =
   'event-entities ' + (isPlace ? 'event-places' : 'event-people') + (expanded ? ' is-expanded' : '');
  const hidden = visible ? '' : ' hidden';
  if (!names.length) return '<div class="' + wrapper + '"' + hidden + '></div>';
  const activeCriteria = getAppliedCriteria();
  const links = names
   .map((name) => {
    const matched = Boolean(matchedNames && matchedNames.has(name));
    return (
     '<button class="entitylink' +
     (matched || filterHighlights(kind, name) ? ' filter-highlight' : '') +
     '" data-filter-' +
     kind +
     '="' +
     E(name) +
     '" aria-pressed="' +
     activeCriteria.some((c) => c.id === criterion(kind, name).id) +
     '"' +
     (kind === 'person' ? ' aria-haspopup="dialog" aria-controls="partner-detail-dialog"' : '') +
     (matched ? ' data-place-match="1"' : '') +
     '>' +
     E(name) +
     '</button>'
    );
   })
   .join('');
  const listId = isPlace ? ' id="eventplaces-' + index + '"' : '';
  const icon = entityIcon(kind, 'event-entity-icon');
  const more =
   isPlace && names.length > 1
    ? '<button type="button" class="event-action event-places-more" data-place-toggle="' +
      index +
      '" aria-controls="eventplaces-' +
      index +
      '" aria-expanded="' +
      expanded +
      '" aria-label="' +
      (expanded ? '收起地点' : '展开更多地点') +
      '" title="' +
      (expanded ? '收起地点' : '展开更多地点') +
      '"' +
      (expanded ? '' : ' hidden') +
      '>' +
      (expanded ? entityIcon('chevron') : '+1') +
      '</button>'
    : '';
  return (
   '<div class="' +
   wrapper +
   '"' +
   hidden +
   '>' +
   icon +
   '<div class="event-entity-list"' +
   listId +
   '>' +
   links +
   '</div>' +
   more +
   '</div>'
  );
 }
 function dateField(date, unit, value, allDay = false) {
  return getAppliedCriteria().some((c) => c.scope === unit && matchesCriterionDate(c, date, allDay))
   ? '<mark class="date-filter-highlight">' + value + '</mark>'
   : value;
 }
 function eventDayHeading(day, selected) {
  const date = new Date(day + 'T00:00:00');
  const [year, month, number] = day.split('-');
  const showYear =
   date.getFullYear() !== new Date().getFullYear() || getAppliedCriteria().some((c) => c.scope === 'year');
  const time =
   (showYear ? dateField(date, 'year', year) + ' 年 ' : '') +
   dateField(date, 'month', Number(month)) +
   ' 月 ' +
   dateField(date, 'date', Number(number)) +
   ' 日' +
   '<span class="event-weekday">' +
   dateField(date, 'weekday', '周' + '日一二三四五六'[date.getDay()]) +
   '</span>';
  return (
   '<h2 class="event-day' +
   (selected ? ' is-filtered' : '') +
   '"><button type="button" class="event-day-select" data-event-day="' +
   day +
   '" aria-pressed="' +
   selected +
   '">' +
   '<time datetime="' +
   day +
   '">' +
   time +
   '</time></button></h2>'
  );
 }
 return { eventTitleText, filterChip, highlightNote, eventEntities, dateField, eventDayHeading };
}
