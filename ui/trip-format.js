// Trip display formatting helpers (pure, unit-tested). Extracted from app.js.
export const tripColors = ['#3d664e', '#315987', '#874939', '#695087', '#856020', '#2e6a71'];
const escapeHtml = (value) =>
 String(value ?? '').replace(
  /[&<>"']/g,
  (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
 );

export function tripDayLabel(day, single = false) {
 if (day.number === null) return day.label;
 const [, month, date] = day.label.split('-').map(Number);
 const weekday = '日一二三四五六'[new Date(day.label + 'T00:00:00Z').getUTCDay()];
 const dateLabel = month + '月' + date + '日（周' + weekday + '）';
 return single ? dateLabel : '第' + day.number + '天 · ' + dateLabel;
}
export function tripTabLabel(day) {
 if (day.number === null) return escapeHtml(day.label);
 const [, month, date] = day.label.split('-').map(Number);
 return (
  '<span class="trip-date-long">' +
  month +
  '月' +
  date +
  '日</span><span class="trip-date-short">' +
  month +
  '/' +
  date +
  '</span>'
 );
}
export const tripDayColor = (day) =>
 day.number === null ? '#6b6761' : tripColors[(day.number - 1) % tripColors.length];
export function tripDayBadge(number) {
 if (number === null) return '?';
 if (number <= 20) return String.fromCharCode(0x245f + number);
 if (number <= 35) return String.fromCharCode(0x323c + number);
 if (number <= 50) return String.fromCharCode(0x328d + number);
 return '(' + number + ')';
}
export function tripDayKey(day) {
 return day.number === null ? day.label : '#' + day.number;
}
