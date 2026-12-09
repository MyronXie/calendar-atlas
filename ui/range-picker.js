// Time-range calendar dialog: month/year calendar, range selection and keyboard navigation.
// Extracted from app.js; wired through createRangePicker() to keep shared state in the caller.
export function createRangePicker({
 $,
 getSource,
 getSelectedRange,
 calendarEventYears,
 applyRange,
 slideView,
}) {
 const rangeDialog = $('timeline-range-dialog');
 const rangeFields = [$('from'), $('to')];
 const rangeDays = $('range-days');
 const rangeYears = $('range-years'),
  rangeMonthLabel = $('range-month-label');
 const rangePrev = $('range-month-prev'),
  rangeNext = $('range-month-next');
 const rangeYearPageSize = 12;
 let rangeMonth = '',
  rangeAnchor = '',
  rangeYearPage = 0;
 let rangeYearSource, rangeYearBounds, rangeAnimation;
 function setRangeCalendarLevel(choosingYear) {
  rangeYears.hidden = !choosingYear;
  rangeDays.hidden = $('range-weekdays').hidden = choosingYear;
  rangeMonthLabel.setAttribute('aria-expanded', String(choosingYear));
  for (const [button, direction] of [
   [rangePrev, '上'],
   [rangeNext, '下'],
  ]) {
   button.setAttribute('aria-label', choosingYear ? direction + '一组年份' : direction + '个月');
  }
 }
 function paintRangeDays(candidate = '') {
  const [start, end] = rangeFields.map((field) => field.value);
  const [first, last] = rangeAnchor ? [rangeAnchor, candidate || rangeAnchor].sort() : [start, end];
  const valid = Boolean(first && last && first <= last);
  for (const button of rangeDays.querySelectorAll('[data-range-day]')) {
   const date = button.dataset.rangeDay;
   button.toggleAttribute('data-in-range', valid && date >= first && date <= last);
   button.toggleAttribute('data-start', valid && date === first);
   button.toggleAttribute('data-end', valid && date === last);
   button.setAttribute('aria-pressed', String(Boolean(start && end && date >= start && date <= end)));
  }
 }
 function renderRangeMonth(date, focus = false) {
  const year = Number(date.slice(0, 4)),
   [firstYear, lastYear] = rangeYearBounds;
  const visibleYear = Math.min(lastYear, Math.max(firstYear, year));
  if (visibleYear !== year) date = String(visibleYear).padStart(4, '0') + date.slice(4, 7) + '-01';
  rangeMonth = date.slice(0, 7);
  setRangeCalendarLevel(false);
  const month = Number(rangeMonth.slice(5));
  const first = new Date(rangeMonth + '-01T00:00:00Z');
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const length = (next - first) / 86400000;
  const label = visibleYear + '年' + month + '月';
  rangeMonthLabel.textContent = label;
  rangeMonthLabel.setAttribute('aria-label', label + '，选择年份');
  rangePrev.disabled = visibleYear === firstYear && month === 1;
  rangeNext.disabled = visibleYear === lastYear && month === 12;
  const inset = (first.getUTCDay() + 6) % 7;
  rangeDays.innerHTML =
   '<span aria-hidden="true"></span>'.repeat(inset) +
   Array.from({ length }, (_, index) => {
    const day = index + 1,
     key = rangeMonth + '-' + String(day).padStart(2, '0');
    return (
     '<button type="button" data-range-day="' +
     key +
     '" tabindex="' +
     (key === date ? '0' : '-1') +
     '" aria-label="' +
     visibleYear +
     '年' +
     month +
     '月' +
     day +
     '日">' +
     day +
     '</button>'
    );
   }).join('');
  paintRangeDays(focus ? date : '');
  if (focus) rangeDays.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
 }
 function renderRangeYears(page) {
  rangeYearPage = page;
  setRangeCalendarLevel(true);
  const [firstYear, lastYear] = rangeYearBounds;
  const first = firstYear + page * rangeYearPageSize,
   last = Math.min(lastYear, first + rangeYearPageSize - 1);
  const current = Number(rangeMonth.slice(0, 4));
  const label = first === last ? first + '年' : first + '–' + last + '年';
  rangeMonthLabel.textContent = label;
  rangeMonthLabel.setAttribute('aria-label', label + '，返回月历');
  rangePrev.disabled = first === firstYear;
  rangeNext.disabled = last === lastYear;
  rangeYears.innerHTML = Array.from({ length: last - first + 1 }, (_, index) => {
   const year = first + index;
   return (
    '<button type="button" data-range-year="' +
    year +
    '" aria-pressed="' +
    (year === current) +
    '">' +
    year +
    '年</button>'
   );
  }).join('');
 }
 rangeMonthLabel.onclick = () => {
  if (!rangeYears.hidden) {
   renderRangeMonth(rangeMonth + '-01');
   rangeAnimation = slideView(rangeDays, -8, rangeAnimation);
   return;
  }
  const current = Number(rangeMonth.slice(0, 4));
  renderRangeYears(Math.floor((current - rangeYearBounds[0]) / rangeYearPageSize));
  rangeAnimation = slideView(rangeYears, 8, rangeAnimation);
  rangeYears.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
 };
 rangeYears.onclick = (event) => {
  const year = event.target.closest('[data-range-year]')?.dataset.rangeYear;
  if (!year) return;
  renderRangeMonth(year.padStart(4, '0') + rangeMonth.slice(4) + '-01', true);
  rangeAnimation = slideView(rangeDays, -8, rangeAnimation);
 };
 function resetRangeDraft() {
  rangeAnchor = '';
  $('range-draft-status').hidden = true;
 }
 function stepRangeMonth(offset) {
  if (!rangeYears.hidden) {
   renderRangeYears(rangeYearPage + offset);
   rangeAnimation = slideView(rangeYears, offset * 8, rangeAnimation);
   return;
  }
  const month = new Date(rangeMonth + '-01T00:00:00Z');
  month.setUTCMonth(month.getUTCMonth() + offset);
  renderRangeMonth(month.toISOString().slice(0, 10));
  rangeAnimation = slideView(rangeDays, offset * 8, rangeAnimation);
 }
 function rangeDayFromEvent(event) {
  return event.target.closest('[data-range-day]')?.dataset.rangeDay;
 }
 rangePrev.onclick = () => stepRangeMonth(-1);
 rangeNext.onclick = () => stepRangeMonth(1);
 rangeDays.onclick = (event) => {
  const day = rangeDayFromEvent(event);
  if (!day) return;
  if (rangeAnchor) {
   fillRangeFields([rangeAnchor, day].sort(), day);
   rangeDays.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  } else {
   rangeAnchor = day;
   const status = $('range-draft-status');
   status.textContent = '已选 ' + day.replaceAll('-', '/') + '，请选择另一端日期。';
   status.hidden = false;
   paintRangeDays();
  }
 };
 rangeDays.onpointerover = (event) => {
  if (rangeAnchor && event.pointerType === 'mouse') paintRangeDays(rangeDayFromEvent(event));
 };
 rangeDays.onpointerleave = () => {
  if (rangeAnchor) paintRangeDays();
 };
 rangeDays.addEventListener('focusin', (event) => {
  const day = rangeDayFromEvent(event);
  if (!day) return;
  const previous = rangeDays.querySelector('[tabindex="0"]');
  if (previous && previous !== event.target) previous.tabIndex = -1;
  event.target.tabIndex = 0;
  if (rangeAnchor) paintRangeDays(day);
 });
 rangeDays.onkeydown = (event) => {
  const day = rangeDayFromEvent(event),
   offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (!day || !offset || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const next = new Date(day + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + offset);
  if (next.getUTCFullYear() < rangeYearBounds[0] || next.getUTCFullYear() > rangeYearBounds[1]) return;
  const key = next.toISOString().slice(0, 10);
  if (key.slice(0, 7) !== rangeMonth) renderRangeMonth(key, true);
  else rangeDays.querySelector('[data-range-day="' + key + '"]')?.focus({ preventScroll: true });
 };
 function showRangeError(invalid) {
  const error = $('timeline-range-error');
  error.hidden = !invalid;
  error.textContent = invalid ? '起始日期须早于或等于终止日期。' : '';
  for (const field of rangeFields) field.setAttribute('aria-invalid', String(invalid));
 }
 function fillRangeFields(range, visibleDate = range[1]) {
  [rangeFields[0].value, rangeFields[1].value] = range;
  resetRangeDraft();
  showRangeError(false);
  renderRangeMonth(visibleDate);
 }
 $('timeline-range').onclick = () => {
  const selected = getSelectedRange();
  if (!selected.length) return;
  const currentSource = getSource();
  if (rangeYearSource !== currentSource) {
   rangeYearBounds = calendarEventYears(currentSource);
   rangeYearSource = currentSource;
  }
  fillRangeFields(selected);
  rangeDialog.showModal();
  $('timeline-range-cancel').focus?.({ preventScroll: true });
 };
 $('timeline-range-cancel').onclick = () => rangeDialog.close();
 $('timeline-range-close').onclick = () => rangeDialog.close();
 for (const field of rangeFields)
  field.oninput = () => {
   resetRangeDraft();
   showRangeError(false);
   if (/^\d{4}-\d{2}-\d{2}$/.test(field.value)) renderRangeMonth(field.value);
   else paintRangeDays();
  };
 $('timeline-range-form').onsubmit = (event) => {
  event.preventDefault();
  if (rangeAnchor) {
   (rangeYears.hidden ? rangeDays.querySelector('[tabindex="0"]') : rangeMonthLabel)?.focus({
    preventScroll: true,
   });
   return;
  }
  const [start, end] = rangeFields.map((field) => field.value);
  if (!start || !end || new Date(start) > new Date(end)) {
   showRangeError(true);
   return;
  }
  rangeDialog.close();
  applyRange(start, end);
 };
 return { fillRangeFields };
}
