// Calendar replacement preview dialog. Safe DOM text rendering and linear
// summaries over the existing compareCalendars result.
export function calendarImportSummary(diff = {}) {
 return {
  added: diff.added?.length || 0,
  changed: diff.changed?.length || 0,
  missing: diff.missing?.length || 0,
  conflicts: diff.warnings?.length || 0,
  unmatched: diff.unmatched?.length || 0,
 };
}

const calendarRowDate = (row) => String(row?.start || '').slice(0, 10);
const calendarRowTitle = (row) => String(row?.title || '未命名事件');

export function calendarImportDetailLines(diff = {}, limit = 5) {
 const lines = [];
 const addRows = (label, rows, describe) => {
  const list = rows || [];
  list.slice(0, limit).forEach((row) => lines.push(label + '：' + describe(row)));
  if (list.length > limit) lines.push(label + '：另有 ' + (list.length - limit) + ' 项未列出');
 };
 addRows('新增', diff.added, (row) => calendarRowTitle(row) + ' · ' + calendarRowDate(row));
 addRows('变更', diff.changed, (row) => calendarRowTitle(row) + ' · ' + calendarRowDate(row));
 addRows('缺失', diff.missing, (row) => calendarRowTitle(row) + ' · ' + calendarRowDate(row));
 const warnings = diff.warnings || [];
 warnings.slice(0, limit).forEach((warning) => {
  if (warning.type === 'duplicate-uid') {
   lines.push(
    '冲突（同 UID 多主事件）：保留首条非例外事件「' +
     String(warning.keptTitle || '未命名事件') +
     '」，另有 ' +
     Number(warning.droppedCount || 0) +
     ' 条不导入',
   );
  } else {
   lines.push(
    '冲突（疑似重复，仅提醒）：' +
     String(warning.title || '未命名事件') +
     ' · ' +
     Number(warning.count || 0) +
     ' 条同标题、起止与地点',
   );
  }
 });
 if (warnings.length > limit) lines.push('冲突：另有 ' + (warnings.length - limit) + ' 项未列出');
 const unmatched = diff.unmatched || [];
 if (unmatched.length) {
  const names = unmatched.slice(0, limit);
  lines.push(
   '未收录地点：' + names.join('、') + (unmatched.length > limit ? ' 等 ' + unmatched.length + ' 处' : ''),
  );
 }
 return lines;
}

export function showCalendarImportDialog(
 diff = {},
 { title = '确认替换日历', document: doc = globalThis.document } = {},
) {
 return new Promise((resolve) => {
  const dialog = doc.createElement('dialog');
  dialog.id = 'calendar-import-dialog';
  dialog.className = 'atlas-dialog calendar-import-dialog';
  dialog.setAttribute('aria-labelledby', 'calendar-import-title');
  const form = doc.createElement('form');
  const header = doc.createElement('header');
  header.className = 'atlas-dialog-head';
  const heading = doc.createElement('h2');
  heading.id = 'calendar-import-title';
  heading.textContent = title;
  header.append(heading);
  const counts = calendarImportSummary(diff);
  const summary = doc.createElement('p');
  summary.id = 'calendar-import-summary';
  summary.textContent =
   '新增 ' +
   counts.added +
   ' 项 · 变更 ' +
   counts.changed +
   ' 项 · 缺失 ' +
   counts.missing +
   ' 项 · 冲突 ' +
   counts.conflicts +
   ' 项' +
   (counts.unmatched ? ' · 未收录地点 ' + counts.unmatched + ' 处' : '');
  const details = doc.createElement('details');
  details.className = 'calendar-import-details';
  const detailsSummary = doc.createElement('summary');
  detailsSummary.textContent = '查看具体变化';
  details.append(detailsSummary);
  const lines = calendarImportDetailLines(diff);
  if (lines.length) {
   const list = doc.createElement('ul');
   for (const line of lines) {
    const item = doc.createElement('li');
    item.textContent = line;
    list.append(item);
   }
   details.append(list);
  }
  const actions = doc.createElement('div');
  actions.className = 'dialog-actions';
  const cancel = doc.createElement('button');
  cancel.id = 'calendar-import-cancel';
  cancel.type = 'button';
  cancel.textContent = '取消';
  const confirm = doc.createElement('button');
  confirm.id = 'calendar-import-confirm';
  confirm.type = 'submit';
  confirm.className = 'primary';
  confirm.textContent = '确认替换';
  actions.append(cancel, confirm);
  form.append(header, summary, details, actions);
  dialog.append(form);
  const previousFocus = doc.activeElement;
  doc.body.append(dialog);
  let settled = false;
  const remove = () => {
   if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
   else dialog.remove?.();
  };
  const finish = (value) => {
   if (settled) return;
   settled = true;
   if (typeof dialog.close === 'function' && dialog.open) dialog.close();
   else remove();
   previousFocus?.focus?.({ preventScroll: true });
   resolve(value);
  };
  cancel.onclick = () => finish(false);
  dialog.oncancel = (event) => {
   event?.preventDefault?.();
   finish(false);
  };
  dialog.onclose = () => {
   if (!settled) {
    settled = true;
    remove();
    previousFocus?.focus?.({ preventScroll: true });
    resolve(false);
   } else remove();
  };
  form.onsubmit = (event) => {
   event?.preventDefault?.();
   finish(true);
  };
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  confirm.focus?.({ preventScroll: true });
 });
}
