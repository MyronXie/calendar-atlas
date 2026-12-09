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
}) {
 let trigger;
 function show(event, triggerEl, { onViewDay } = {}) {
  const dialog = $('event-detail-dialog');
  trigger = triggerEl;
  const activity = eventActivity(event);
  const source = activity ? [activity.source, activity.place].filter(Boolean).join(' · ') : '';
  const note = displayEventNote(event.note);
  const day = dateInputValue(event.start);
  const endDay = event.end > event.start ? dateInputValue(event.end) : day;
  const time = event.allDay
   ? day + ' · 全天'
   : day +
     ' ' +
     eventClock(event.start) +
     (event.end > event.start ? ' 至 ' + (endDay === day ? '' : endDay + ' ') + eventClock(event.end) : '');
  const rows = [
   ['时间', time],
   ['活动类型', activity ? activity.label + '（' + source + '）' : '未识别'],
   ['地点', event.places.join('、')],
   ['商圈', [...new Set(rankValues(event, 'businessArea'))].join('、')],
   ['同伴', event.partners.join('、')],
   ['备注', note],
  ];
  $('event-detail-title').textContent = event.title;
  const viewDay = $('event-detail-view-day');
  viewDay.hidden = !onViewDay;
  viewDay.onclick = onViewDay
   ? () => {
      trigger = null;
      dialog.close();
      onViewDay(event);
     }
   : null;
  const tripButton = $('event-detail-trip');
  tripButton.hidden = !isTrip(event);
  tripButton.onclick = tripButton.hidden
   ? null
   : () => {
      trigger = null;
      dialog.close();
      void openTrips(event);
     };
  $('event-detail-data').innerHTML = rows
   .filter(([, value]) => value)
   .map(([label, value]) => '<dt>' + E(label) + '</dt><dd>' + E(value) + '</dd>')
   .join('');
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
