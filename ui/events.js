// Event list rendering + active-filter chips. Shared state is read via getters so the
// module stays free of app.js globals; per-row HTML helpers are injected.

export function createEventsView(deps) {
 const {
  $,
  E,
  entityIcon,
  emptyState,
  eventTitleText,
  filterChip,
  highlightNote,
  eventEntities,
  dateField,
  eventDayHeading,
  eventRowKey,
  eventClock,
  dateInputValue,
  eventActivity,
  activityIcon,
  criterion,
  matchesCriterionText,
  placeType,
  businessArea,
  searchName,
  displayEventNote,
  filterHighlights,
  updateFilterHint,
  criterionDisplay,
  criterionGroup,
  scheduleEventLayout,
  scheduleEventJump,
  applyCriterion,
  setEntityFilter,
  showPlacePopup,
  refresh,
  fitPoints,
  showEventDetails,
  getEventRows,
  getFiltered,
  getAppliedCriteria,
  resetFilters,
  suggestFilters,
  getActiveCriteria,
  getEventColumns,
  getLimit,
  getDraftCriterion,
  getExpandedEventPlaces,
 } = deps;

 function renderEvents(
  selectedDays = new Set(
   getAppliedCriteria()
    .filter((c) => c.kind === 'eventDay')
    .map((c) => c.value),
  ),
  options = {},
 ) {
  const rows = getEventRows(),
   container = $('events'),
   filtered = getFiltered(),
   appliedCriteria = getAppliedCriteria(),
   activeCriteria = getActiveCriteria(),
   eventColumns = getEventColumns(),
   limit = getLimit(),
   expandedEventPlaces = getExpandedEventPlaces();
  const statusEl = $('filter-status');
  if (statusEl) {
   const dayCount = new Set(rows.map((row) => dateInputValue(row.day))).size;
   statusEl.textContent = '共 ' + filtered.length + ' 件事件，涉及 ' + dayCount + ' 天';
  }
  const forcePlaces = appliedCriteria.some(
   (c) =>
    ['place', 'placeGroup', 'placeType', 'businessArea'].includes(c.kind) ||
    (c.kind === 'keyword' && c.scope === 'place'),
  );
  const forcePeople = appliedCriteria.some(
   (c) => c.kind === 'person' || (c.kind === 'keyword' && c.scope === 'person'),
  );
  const showPlaces = eventColumns.places || forcePlaces,
   showPeople = eventColumns.people || forcePeople;
  const suggestion = !rows.length && appliedCriteria.length ? suggestFilters() : null;
  const onlyPreview = Boolean(getDraftCriterion()) && !activeCriteria.length;
  container.classList.toggle('hide-places', !showPlaces);
  container.classList.toggle('hide-people', !showPeople);
  const appendFrom = options.appendFrom;
  const sliceFrom = appendFrom == null ? 0 : appendFrom;
  let previousDay = options.previousDay != null ? options.previousDay : '';
  const rowsHtml = rows
   .slice(sliceFrom, limit)
   .map(({ event, start, end, allDay, places }, offset) => {
    const i = sliceFrom + offset;
    const key = eventRowKey(rows[i]);
    const day = dateInputValue(start);
    const heading = day === previousDay ? '' : eventDayHeading(day, selectedDays.has(day));
    previousDay = day;
    const startClock = eventClock(start);
    const hasEnd = !allDay && end > start;
    const endClock = hasEnd ? eventClock(end) : '';
    const time = allDay ? '全天' : dateField(start, 'hour', startClock, allDay);
    const timeLabel = allDay ? day + ' 全天' : day + ' ' + startClock + (hasEnd ? ' 至 ' + endClock : '');
    const endTime = hasEnd
     ? '<time class="event-time-end" datetime="' + end.toISOString() + '">' + endClock + '</time>'
     : '';
    const endDay = dateInputValue(end);
    const spanDays =
     !allDay && endDay !== day
      ? Math.round((Date.parse(endDay + 'T00:00:00Z') - Date.parse(day + 'T00:00:00Z')) / 86400000) + 1
      : 1;
    const spanLabel = spanDays > 1 ? '<small class="event-span">共 ' + spanDays + ' 天</small>' : '';
    const activity = eventActivity(event);
    const icon = activityIcon(activity?.label);
    const activitySelected =
     activity && activeCriteria.some((c) => c.id === criterion('activity', activity.label).id);
    const activityMarker = icon
     ? '<button type="button" class="event-activity-marker' +
       (filterHighlights('activity', activity.label) ? ' filter-highlight' : '') +
       '" data-filter-activity="' +
       E(activity.label) +
       '" title="' +
       E(activity.label) +
       '" aria-label="' +
       E('筛选活动：' + activity.label) +
       '" aria-pressed="' +
       activitySelected +
       '">' +
       entityIcon(icon, 'event-activity-icon') +
       '</button>'
     : '';
    const noteText = displayEventNote(event.note);
    const noteMatches = noteText
     ? appliedCriteria.filter((c) => c.kind === 'keyword' && matchesCriterionText(c, 'note', noteText))
     : [];
    let noteHtml = '';
    if (noteMatches.length) {
     const note = highlightNote(
      noteText,
      noteMatches.map((c) => c.value),
     );
     noteHtml =
      '<div class="event-note">' +
      entityIcon('note', 'event-entity-icon') +
      '<span>' +
      note +
      '</span></div>';
    }
    const matchedPlaces = new Set(
     places.filter((name) =>
      appliedCriteria.some(
       (c) =>
        ((c.kind === 'place' || c.kind === 'placeGroup') && matchesCriterionText(c, 'place', name)) ||
        (c.kind === 'placeType' && placeType(name) === c.value) ||
        (c.kind === 'businessArea' && searchName(businessArea(name)) === searchName(c.value)) ||
        (c.kind === 'keyword' && matchesCriterionText(c, 'place', name)),
      ),
     ),
    );
    return (
     heading +
     '<article class="event"><div class="event-row"><div class="event-time" title="' +
     E(timeLabel) +
     '"><time datetime="' +
     (allDay ? day : start.toISOString()) +
     '">' +
     time +
     '</time>' +
     endTime +
     spanLabel +
     '</div>' +
     '<div class="event-details"><div class="event-name">' +
     activityMarker +
     '<button type="button" class="event-row-title" data-event-detail="' +
     i +
     '" aria-haspopup="dialog" aria-controls="event-detail-dialog">' +
     eventTitleText(event.title) +
     '</button></div>' +
     eventEntities(places, 'place', i, showPlaces, expandedEventPlaces.has(key), matchedPlaces) +
     eventEntities(event.partners, 'person', i, showPeople) +
     noteHtml +
     '</div></div></article>'
    );
   })
   .join('');
  if (appendFrom != null) {
   // Keep the already-rendered rows (and their layout state) untouched; only add the
   // new page below them so the visible rows cannot shift.
   if (rowsHtml) container.insertAdjacentHTML('beforeend', rowsHtml);
  } else {
   container.innerHTML =
    rowsHtml ||
    [...selectedDays].map((day) => eventDayHeading(day, true)).join('') +
     (onlyPreview
      ? emptyState({
         icon: 'event',
         text: '没有匹配的事件',
         action: '<button type="button" data-clear-search>清空关键词</button>',
        })
      : appliedCriteria.length
        ? emptyState({
           icon: 'event',
           text: E(suggestion?.message || '当前筛选无事件'),
           action:
            (suggestion
             ? '<button type="button" class="primary" data-suggest-filter>' +
               E(suggestion.label) +
               '</button>'
             : '') +
            '<button type="button" data-reset-event-filters>清除全部筛选</button>' +
            '<small class="empty-note">保留统计范围</small>',
          })
        : emptyState({
           icon: 'event',
           text: '这个时段无事件',
           action: '<button type="button" data-change-event-range>修改时间范围</button>',
          }));
  }
  $('more').hidden = rows.length <= limit;
  $('more').textContent = '加载更多事件（剩余 ' + Math.max(0, rows.length - limit) + '）';
  container.querySelectorAll('[data-place-toggle]').forEach(
   (button) =>
    (button.onclick = () => {
     const key = eventRowKey(rows[+button.dataset.placeToggle]),
      expanded = !expandedEventPlaces.has(key);
     if (expanded) expandedEventPlaces.add(key);
     else expandedEventPlaces.delete(key);
     button.closest('.event-places').classList.toggle('is-expanded', expanded);
     button.title = expanded ? '收起地点' : '展开地点';
     button.setAttribute('aria-expanded', String(expanded));
     button.setAttribute('aria-label', expanded ? '收起地点' : '展开地点');
     scheduleEventLayout();
    }),
  );
  function toggleDay(day) {
   applyCriterion(criterion('eventDay', day));
   (container.querySelector('[data-event-day="' + day + '"]') || $('collapse-eventlist')).focus?.({
    preventScroll: true,
   });
  }
  container
   .querySelectorAll('[data-event-day]')
   .forEach((button) => (button.onclick = () => toggleDay(button.dataset.eventDay)));
  for (const [kind, field] of [
   ['place', 'places'],
   ['person', 'partners'],
  ]) {
   const key = kind === 'place' ? 'filterPlace' : 'filterPerson';
   container
    .querySelectorAll('[data-filter-' + kind + ']')
    .forEach(
     (el) =>
      (el.onclick =
       kind === 'place'
        ? () => showPlacePopup?.(el.dataset[key], el)
        : () => setEntityFilter(field, el.dataset[key])),
    );
  }
  container.querySelectorAll('[data-event-detail]').forEach(
   (el) =>
    (el.onclick = () => {
     const { event, day } = rows[Number(el.dataset.eventDetail)];
     showEventDetails(event, el, { day });
    }),
  );
  container.querySelectorAll('[data-filter-activity]').forEach(
   (button) =>
    (button.onclick = () => {
     setEntityFilter('activities', button.dataset.filterActivity);
     $('collapse-eventlist').focus?.({ preventScroll: true });
    }),
  );
  container.querySelector('[data-suggest-filter]')?.addEventListener('click', suggestion?.apply);
  container.querySelector('[data-reset-event-filters]')?.addEventListener('click', () => {
   resetFilters();
   $('showsearch').focus?.({ preventScroll: true });
  });
  container.querySelector('[data-clear-search]')?.addEventListener('click', () => {
   $('search').value = '';
   refresh({ deferPanels: true });
   $('search').focus?.({ preventScroll: true });
  });
  container
   .querySelector('[data-change-event-range]')
   ?.addEventListener('click', () => $('timeline-range').click());
  scheduleEventLayout();
  scheduleEventJump();
 }

 function renderFilterChips(addedIds) {
  const container = $('activefilters');
  const activeCriteria = getActiveCriteria(),
   draftCriterion = getDraftCriterion();
  const showsChip = (c) => criterionGroup(c.kind) === 'event';
  const eventCriteria = getAppliedCriteria().filter(showsChip);
  updateFilterHint(
   'event-filter-indicator',
   eventCriteria.map((c) => criterionDisplay(c).value),
  );
  const chip = (c, attribute) => {
   const { label, icon, value } = criterionDisplay(c);
   const glyph = c.kind === 'activity' ? activityIcon(c.value) || icon : icon;
   const draft = attribute === 'data-remove-draft';
   const action = draft ? '清除预览：' : '移除' + label + '筛选：';
   return filterChip(
    attribute,
    action + value,
    draft ? '预览' : glyph ? value : label + '：' + value,
    glyph,
    draft,
   );
  };
  container.innerHTML =
   activeCriteria.map((c, i) => (showsChip(c) ? chip(c, 'data-remove-filter="' + i + '"') : '')).join('') +
   (draftCriterion && !activeCriteria.some((c) => c.id === draftCriterion.id)
    ? chip(draftCriterion, 'data-remove-draft')
    : '');
  const added = [];
  const buttons = [...container.querySelectorAll('[data-remove-filter]')];
  for (const [position, button] of buttons.entries()) {
   const index = +button.dataset.removeFilter;
   if (addedIds.has(activeCriteria[index].id)) added.push(button);
   button.onclick = () => {
    activeCriteria.splice(index, 1);
    refresh();
    fitPoints();
    const remaining = container.querySelectorAll('[data-remove-filter]');
    (remaining[position] || remaining[position - 1] || $('showsearch')).focus?.({ preventScroll: true });
   };
  }
  container.querySelector('[data-remove-draft]')?.addEventListener('click', () => {
   $('search').value = '';
   refresh();
   $('showsearch').focus?.({ preventScroll: true });
  });
  return added;
 }

 return { renderEvents, renderFilterChips };
}
