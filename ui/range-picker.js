// Time-range calendar dialog: month/year calendar, range selection and keyboard navigation.
// Extracted from app.js; wired through createRangePicker() to keep shared state in the caller.
export function createRangePicker({
 $,
 getSource,
 getSelectedRange,
 getDateBounds,
 getMinDate,
 normalizeRange,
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
 let rangeClampNotice = false;
 let rangeYearBounds, rangeAnimation;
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
  const { min, max } = currentBounds();
  const [firstYear, lastYear] = rangeYearBounds;
  const year = Number(date.slice(0, 4));
  const visibleYear = Math.min(lastYear, Math.max(firstYear, year));
  let target = String(visibleYear).padStart(4, '0') + date.slice(4);
  if (min && target < min) target = min;
  if (max && target > max) target = max;
  date = target;
  rangeMonth = date.slice(0, 7);
  setRangeCalendarLevel(false);
  const month = Number(rangeMonth.slice(5));
  const labelYear = Number(rangeMonth.slice(0, 4));
  const first = new Date(rangeMonth + '-01T00:00:00Z');
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const length = (next - first) / 86400000;
  const label = labelYear + '年' + month + '月';
  rangeMonthLabel.textContent = label;
  rangeMonthLabel.setAttribute('aria-label', label + '，选择年份');
  rangePrev.disabled =
   (Boolean(min) && rangeMonth <= min.slice(0, 7)) || (labelYear === firstYear && month === 1);
  rangeNext.disabled =
   (Boolean(max) && rangeMonth >= max.slice(0, 7)) || (labelYear === lastYear && month === 12);
  const inset = (first.getUTCDay() + 6) % 7;
  rangeDays.innerHTML =
   '<span aria-hidden="true"></span>'.repeat(inset) +
   Array.from({ length }, (_, index) => {
    const day = index + 1,
     key = rangeMonth + '-' + String(day).padStart(2, '0');
    const outside = Boolean((min && key < min) || (max && key > max));
    return (
     '<button type="button" data-range-day="' +
     key +
     '"' +
     (outside ? ' disabled aria-disabled="true"' : '') +
     ' tabindex="' +
     (key === date && !outside ? '0' : '-1') +
     '" aria-label="' +
     labelYear +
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
  rangeClampNotice = false;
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
  let day = rangeDayFromEvent(event);
  if (!day || !withinBounds(day)) return;
  if (rangeAnchor) {
   fillRangeFields([rangeAnchor, day].sort(), day);
   rangeDays.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  } else {
   day = clampDay(day);
   rangeAnchor = day;
   const status = $('range-draft-status');
   status.textContent = '已选 ' + day.replaceAll('-', '/') + '，请选择另一端日期。';
   status.hidden = false;
   paintRangeDays();
  }
 };
 rangeDays.onpointerover = (event) => {
  if (!rangeAnchor || event.pointerType !== 'mouse') return;
  const day = rangeDayFromEvent(event);
  paintRangeDays(day && withinBounds(day) ? day : '');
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
  const { min, max } = currentBounds();
  let key = next.toISOString().slice(0, 10);
  if (min && key < min) key = min;
  if (max && key > max) key = max;
  if (key.slice(0, 7) !== rangeMonth) renderRangeMonth(key, true);
  else rangeDays.querySelector('[data-range-day="' + key + '"]')?.focus({ preventScroll: true });
 };
 function showRangeError(invalid) {
  const error = $('timeline-range-error');
  error.hidden = !invalid;
  error.textContent = invalid ? '开始日期须早于或等于结束日期。' : '';
  for (const field of rangeFields) field.setAttribute('aria-invalid', String(invalid));
 }
 function currentBounds() {
  const value = getDateBounds?.();
  if (value) return { min: value.min || '', max: value.max || '' };
  return { min: getMinDate?.() || '', max: '' };
 }
 function boundsLabel() {
  const { min, max } = currentBounds();
  const format = (value) => value.replaceAll('-', '/');
  if (min && max) return format(min) + '~' + format(max);
  if (min) return format(min) + ' 起';
  if (max) return format(max) + ' 止';
  return '';
 }
 function showRangeNotice(clamped) {
  const status = $('range-draft-status');
  const label = boundsLabel();
  if (!label) {
   status.textContent = '';
   status.hidden = true;
   return;
  }
  status.textContent = (clamped ? '已调整到有效范围：' : '有效范围：') + label;
  status.hidden = false;
 }
 function withinBounds(day) {
  const { min, max } = currentBounds();
  return Boolean(day) && !(min && day < min) && !(max && day > max);
 }
 function clampDay(day) {
  const { min, max } = currentBounds();
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
 }
 function clampRangeFallback(range) {
  const { min, max } = currentBounds();
  const [start = '', end = ''] = Array.isArray(range) ? range : [];
  if (!min && !max) return [start, end];
  const clamp = (value) => {
   if (!value) return '';
   if (min && value < min) return min;
   if (max && value > max) return max;
   return value;
  };
  let from = clamp(start),
   to = clamp(end);
  if (from && to && from > to) {
   if (min && end && end < min) {
    from = min;
    to = min;
   } else if (max && start && start > max) {
    from = max;
    to = max;
   }
  }
  return [from, to];
 }
 function clampRange(range) {
  return (normalizeRange || clampRangeFallback)(range);
 }
 function clampRangeFields() {
  const [from, to] = rangeFields;
  const [start, end] = clampRange([from.value || '', to.value || '']);
  let changed = false;
  if (from.value !== start) {
   from.value = start;
   changed = true;
  }
  if (to.value !== end) {
   to.value = end;
   changed = true;
  }
  return changed;
 }
 function fillRangeFields(range, visibleDate = range[1]) {
  const [start, end] = clampRange(range);
  [rangeFields[0].value, rangeFields[1].value] = [start, end];
  if (!visibleDate || visibleDate < start) visibleDate = start;
  resetRangeDraft();
  showRangeError(false);
  renderRangeMonth(visibleDate);
 }
 $('timeline-range').onclick = () => {
  const selected = getSelectedRange();
  if (!selected.length) return;
  const currentSource = getSource();
  const years = calendarEventYears(currentSource);
  const bounds = currentBounds();
  const first = bounds.min ? Number(bounds.min.slice(0, 4)) : years[0];
  const last = bounds.max ? Number(bounds.max.slice(0, 4)) : years[1];
  rangeYearBounds = first <= last ? [first, last] : years;
  fillRangeFields(selected);
  showRangeNotice(false);
  rangeDialog.showModal();
  $('timeline-range-cancel').focus?.({ preventScroll: true });
 };
 $('timeline-range-cancel').onclick = () => rangeDialog.close();
 $('timeline-range-close').onclick = () => rangeDialog.close();
 for (const field of rangeFields)
  field.oninput = () => {
   resetRangeDraft();
   showRangeError(false);
   if (/^\d{4}-\d{2}-\d{2}$/.test(field.value)) {
    const before = field.value;
    if (clampRangeFields()) rangeClampNotice = true;
    if (/^\d{4}-\d{2}-\d{2}$/.test(field.value)) renderRangeMonth(field.value);
    else if (field.value !== before) paintRangeDays();
    showRangeNotice(rangeClampNotice);
   } else {
    paintRangeDays();
    showRangeNotice(false);
   }
  };
 const syncFieldMin = () => {
  if (clampRangeFields()) rangeClampNotice = true;
  showRangeError(false);
  const visible = rangeFields[1].value || rangeFields[0].value;
  if (rangeClampNotice && /^\d{4}-\d{2}-\d{2}$/.test(visible)) renderRangeMonth(visible);
  showRangeNotice(rangeClampNotice);
 };
 for (const field of rangeFields) {
  field.onchange = syncFieldMin;
  field.onblur = syncFieldMin;
 }
 $('timeline-range-form').onsubmit = (event) => {
  event.preventDefault();
  if (clampRangeFields()) rangeClampNotice = true;
  if (rangeAnchor) {
   if (rangeClampNotice) showRangeNotice(true);
   (rangeYears.hidden ? rangeDays.querySelector('[tabindex="0"]') : rangeMonthLabel)?.focus({
    preventScroll: true,
   });
   return;
  }
  showRangeNotice(rangeClampNotice);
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
