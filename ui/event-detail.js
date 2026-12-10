// Event-detail dialog. Extracted from app.js; the caller supplies shared helpers
// and the mutable criteria accessors so no globals leak into this module.
export function createEventDetail({
 $,
 E,
 eventActivity,
 displayEventNote,
 dateInputValue,
 eventClock,
 isTrip,
 openTrips,
 eventCriteria,
 getCriteria,
 setCriteria,
 refresh,
 fitPoints,
 rankValues,
 onViewDay,
 openPlace,
 filterValue,
}) {
 let trigger;
 function show(event, triggerEl, { day: occurrenceDay, fromPlace } = {}) {
  const dialog = $('event-detail-dialog');
  trigger = triggerEl;
  const activity = eventActivity(event);
  const note = displayEventNote(event.note);
  const day = dateInputValue(event.start);
  const endDay = event.end > event.start ? dateInputValue(event.end) : day;
  const lastAllDay = event.allDay && event.end > event.start ? dateInputValue(new Date(+event.end - 1)) : day;
  const time = event.allDay
   ? day + (lastAllDay === day ? '' : ' 至 ' + lastAllDay) + ' · 全天'
   : day +
     ' ' +
     eventClock(event.start) +
     (event.end > event.start ? ' 至 ' + (endDay === day ? '' : endDay + ' ') + eventClock(event.end) : '');
  const rows = [
   ['时间', time],
   ['活动类型', activity ? [activity.label] : '未识别', 'activities'],
   ['地点', event.places, fromPlace ? null : 'places'],
   ['商圈', [...new Set(rankValues(event, 'businessArea'))], 'areas'],
   ['同伴', event.partners, 'partners'],
   ['备注', note],
  ];
  $('event-detail-title').textContent = event.title;
  $('event-detail-view-day').onclick = () => {
   trigger = null;
   dialog.close();
   onViewDay(occurrenceDay ?? day);
  };
  const tripButton = $('event-detail-trip');
  tripButton.hidden = !isTrip(event);
  tripButton.onclick = tripButton.hidden
   ? null
   : () => {
      trigger = null;
      dialog.close();
      void openTrips(event);
     };
  const actions = [];
  const detail = $('event-detail-data');
  detail.innerHTML = rows
   .filter(([, value]) => value.length)
   .map(([label, value, field]) => {
    const content = !Array.isArray(value)
     ? E(value)
     : !field
       ? E(value.join('、'))
       : value
          .map((name) => {
           const index = actions.push({ field, name }) - 1;
           return (
            '<a class="detail-text-action" data-detail-action="' +
            index +
            '"' +
            (field === 'places'
             ? ' href="#place-detail-dialog" aria-haspopup="dialog" data-event-place'
             : ' href="#filter-summary" title="' + E('筛选' + label + '：' + name) + '"') +
            '>' +
            E(name) +
            '</a>'
           );
          })
          .join('、');
    return '<dt>' + E(label) + '</dt><dd>' + content + '</dd>';
   })
   .join('');
  for (const link of detail.querySelectorAll('[data-detail-action]')) {
   link.onclick = (click) => {
    click.preventDefault();
    const { field, name } = actions[Number(link.dataset.detailAction)];
    if (field === 'places') openPlace(name, link);
    else {
     trigger = null;
     dialog.close();
     filterValue(field, name);
    }
   };
  }
  $('event-detail-filter').onclick = () => {
   trigger = null;
   dialog.close();
   setCriteria(eventCriteria(getCriteria(), event.title));
   refresh();
   fitPoints();
   $('search').focus?.({ preventScroll: true });
  };
  dialog.showModal();
 }
 $('event-detail-close').onclick = () => $('event-detail-dialog').close();
 $('event-detail-dialog').onclose = () => {
  if ($('event-detail-dialog').open) return;
  if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  trigger = null;
 };
 return { show };
}
