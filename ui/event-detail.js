// Event-detail dialog. Extracted from app.js; the caller supplies shared helpers
// and the mutable criteria accessors so no globals leak into this module.
import { roundControlButton } from './control.js';
import { closeDialog, openDialog, restoreFocus } from './dialog.js';

export function createEventDetail({
 $,
 E,
 eventActivity,
 displayEventNote,
 dateInputValue,
 eventClock,
 isTrip,
 openTrips,
 filterEventTitle,
 rankValues,
 onViewDay,
 openPlace,
 openPartner,
 filterValue,
}) {
 let trigger;
 let eventSource = null;
 function show(event, triggerEl, { day: occurrenceDay, fromPlace, source = null } = {}) {
  const dialog = $('event-detail-dialog');
  if (dialog.open) closeDialog(dialog);
  trigger = triggerEl;
  eventSource = source;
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
  const trip = isTrip(event);
  const rows = [
   ['时间', time],
   ['类型', activity ? [activity.label] : '未识别', 'activities'],
   ['地点', event.places, fromPlace ? null : 'places'],
   ['商圈', [...new Set(rankValues(event, 'businessArea'))], 'areas'],
   ['同伴', event.partners, 'partners'],
   ['备注', note],
  ];
  $('event-detail-title').textContent = event.title;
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
            '<button type="button" class="detail-text-action" data-detail-action="' +
            index +
            '"' +
            (field === 'places'
             ? ' aria-haspopup="dialog" aria-controls="place-detail-dialog" data-event-place aria-label="' +
               E('查看地点详情：' + name) +
               '"'
             : field === 'partners'
               ? ' aria-haspopup="dialog" aria-controls="partner-detail-dialog" data-event-partner aria-label="' +
                 E('查看同伴详情：' + name) +
                 '" title="' +
                 E('查看同伴详情：' + name) +
                 '"'
               : ' title="' + E('筛选' + label + '：' + name) + '"') +
            '>' +
            E(name) +
            '</button>'
           );
          })
          .join('、');
    const control =
     label === '时间'
      ? ['view-day', '查看当天', 'target', '']
      : label === '类型' && trip
        ? ['trip', '查看行程详细', 'trip', 'trip-dialog']
        : null;
    const action = control
     ? roundControlButton({
        icon: control[2],
        label: control[1],
        className: 'round-control dialog-action',
        attrs:
         'id="event-detail-' +
         control[0] +
         '"' +
         (control[3] ? ' aria-haspopup="dialog" aria-controls="' + control[3] + '"' : ''),
       })
     : '';
    return (
     '<dt>' +
     E(label) +
     '</dt><dd>' +
     (action
      ? '<div class="detail-metadata-row"><span>' + content + '</span>' + action + '</div>'
      : content) +
     '</dd>'
    );
   })
   .join('');
  for (const button of detail.querySelectorAll('[data-detail-action]')) {
   button.onclick = () => {
    const { field, name } = actions[Number(button.dataset.detailAction)];
    if (field === 'places') openPlace(name, button, eventSource);
    else if (field === 'partners') openPartner(name, button, eventSource);
    else {
     trigger = null;
     dialog.close();
     filterValue(field, name);
    }
   };
  }
  $('event-detail-view-day').onclick = () => {
   trigger = null;
   dialog.close();
   onViewDay(occurrenceDay ?? day);
  };
  if (trip) {
   $('event-detail-trip').onclick = () => {
    trigger = null;
    dialog.close();
    void openTrips(event);
   };
  }
  $('event-detail-filter').onclick = () => {
   trigger = null;
   dialog.close();
   filterEventTitle(event.title);
  };
  openDialog(dialog);
 }
 $('event-detail-close').onclick = () => closeDialog($('event-detail-dialog'));
 $('event-detail-dialog').onclose = () => {
  if ($('event-detail-dialog').open) return;
  restoreFocus(trigger);
  trigger = null;
  eventSource = null;
 };
 function close({ restoreFocus = true } = {}) {
  const dialog = $('event-detail-dialog');
  if (!dialog.open) return;
  if (!restoreFocus) trigger = null;
  closeDialog(dialog);
 }
 return {
  show,
  close,
  get trigger() {
   return trigger;
  },
  set trigger(value) {
   trigger = value;
  },
 };
}
