// Event-list row HTML builders (title, chips, note highlight, entity links, day heading).
// Pure string builders; shared criteria state is read through getters.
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
 function filterChip(attribute, label, value, icon = '') {
  return (
   '<button type="button" ' +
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
  const alternatives = [...new Set(values)]
   .filter(Boolean)
   .sort((a, b) => b.length - a.length)
   .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!alternatives.length) return E(text);
  let html = '',
   start = 0;
  for (const match of text.matchAll(new RegExp(alternatives.join('|'), 'gi'))) {
   html += E(text.slice(start, match.index)) + '<mark class="filter-highlight">' + E(match[0]) + '</mark>';
   start = match.index + match[0].length;
  }
  return html + E(text.slice(start));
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
  const label = date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  const time =
   dateField(date, 'year', year) +
   '/' +
   dateField(date, 'month', month) +
   '/' +
   dateField(date, 'date', number) +
   '（' +
   dateField(date, 'weekday', '日一二三四五六'[date.getDay()]) +
   '）';
  const clear = selected
   ? '<button type="button" class="event-day-clear" data-clear-event-day="' +
     day +
     '" aria-label="清除' +
     label +
     '筛选">' +
     entityIcon('dialog-close') +
     '</button>'
   : '';
  return (
   '<h3 class="event-day' +
   (selected ? ' is-filtered' : '') +
   '"><button type="button" class="event-day-select" data-event-day="' +
   day +
   '" aria-pressed="' +
   selected +
   '" aria-label="' +
   label +
   '筛选">' +
   (selected ? entityIcon('filter') : '') +
   '<time datetime="' +
   day +
   '">' +
   time +
   '</time></button>' +
   clear +
   '</h3>'
  );
 }
 return { eventTitleText, filterChip, highlightNote, eventEntities, dateField, eventDayHeading };
}
