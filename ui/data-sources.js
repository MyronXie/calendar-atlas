// Data-source status reporting, file timestamps and the desktop data-package
// dialog. Live source state (rules/reference) stays in app.js and is read
// through getters so imports and reloads always see the current values.
import { entityIcon } from './control.js';
import { createFocusReturn } from './dialog.js';

export const sourceTimeIds = {
 calendar: 'cal-version',
 places: 'place-version',
 blacklist: 'blacklist-version',
};

export async function openDataPackageDialog() {
 const dialog = document.createElement('dialog');
 dialog.className = 'atlas-dialog data-package-dialog';
 dialog.setAttribute('aria-labelledby', 'export-package-title');
 dialog.innerHTML =
  '<header class="atlas-dialog-head"><h2 id="export-package-title">导出数据包</h2><button class="round-control dialog-action" type="button" aria-label="关闭">' +
  entityIcon('dialog-close') +
  '</button></header><p>用同一可信 Wi-Fi 下的手机扫码，下载后在手机版的「设置 → 数据 → 导入数据包」中打开。</p><p role="status">正在生成二维码…</p><label hidden>局域网地址 <select></select></label><img hidden alt="手机取包二维码" width="240" height="240"><a hidden>打开取包页</a><div class="dialog-actions"><button type="button" data-save-package>下载到电脑</button></div><p role="status" data-package-download-status></p>';
 const status = dialog.querySelector('[role="status"]');
 const select = dialog.querySelector('select');
 const image = dialog.querySelector('img');
 const link = dialog.querySelector('a');
 const controller = new AbortController();
 let expiry;
 const save = dialog.querySelector('[data-save-package]');
 const downloadStatus = dialog.querySelector('[data-package-download-status]');
 save.onclick = async () => {
  save.disabled = true;
  downloadStatus.textContent = '正在生成压缩数据包…';
  try {
   const response = await fetch('api/mobile-package', {
    method: 'POST',
    headers: { 'X-Atlas-Write': '1' },
    signal: controller.signal,
   });
   if (!response.ok) throw Error((await response.json()).error || '无法下载数据包。');
   const blob = await response.blob();
   if (!dialog.open) return;
   const download = document.createElement('a');
   const url = URL.createObjectURL(blob);
   download.href = url;
   download.download =
    /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] ||
    'calendar-atlas.json.gz';
   dialog.append(download);
   download.click();
   download.remove();
   setTimeout(() => URL.revokeObjectURL(url), 60000);
   downloadStatus.textContent = '已交给浏览器下载。可将文件保存到 iCloud Drive。';
  } catch (error) {
   if (dialog.open) downloadStatus.textContent = '下载失败：' + error.message;
  } finally {
   save.disabled = false;
  }
 };
 dialog.querySelector('button').onclick = () => dialog.close();
 const focusReturn = createFocusReturn();
 dialog.onclose = () => {
  controller.abort();
  clearTimeout(expiry);
  dialog.remove();
  focusReturn.restore();
 };
 document.body.append(dialog);
 focusReturn.capture();
 dialog.showModal();
 try {
  const response = await fetch('api/mobile-share', {
   method: 'POST',
   headers: { 'X-Atlas-Write': '1' },
   signal: controller.signal,
  });
  const { links, expires, error } = await response.json();
  if (!response.ok) throw Error(error || '无法创建下载链接。');
  if (!dialog.open) return;
  const displayLink = () => {
   const selected = links[select.selectedIndex];
   image.src = selected.qr;
   link.href = selected.url;
  };
  for (const { url } of links) select.add(new Option(new URL(url).host));
  select.onchange = displayLink;
  select.parentElement.hidden = links.length < 2;
  displayLink();
  image.hidden = link.hidden = false;
  link.target = '_blank';
  link.rel = 'noreferrer';
  status.textContent = '链接5分钟后失效。';
  expiry = setTimeout(
   () => {
    status.textContent = '链接已失效，请关闭后重新导出。';
    image.hidden = link.hidden = select.parentElement.hidden = true;
   },
   Math.max(0, expires - Date.now()),
  );
 } catch (error) {
  if (dialog.open) status.textContent = '导出失败：' + error.message;
 }
}

export function createDataSources({ $, mobileImport, getRules, getReference, dateInputValue }) {
 const sourceStatusIds = {
  calendar: 'meta-status',
  places: 'place-reload-status',
  blacklist: 'config-reload-status',
 };
 const sourceLabels = { calendar: '日历', places: '地点表', blacklist: '配置' };
 const calendarImportGuidance = '请重新导出 ICS。';
 const cleanCalendarImportReason = (message) =>
  String(message || '日历无效')
   .replace(/[，,。.\s]*请重新导出 ICS。?$/, '')
   .replace(/[。.\s]+$/, '')
   .trim();
 const calendarImportReason = (message) => {
  const reason = cleanCalendarImportReason(message);
  return /日历没有有效事件|没有有效事件|未读到有效事件/.test(reason) ? '未读到有效事件' : reason;
 };
 const calendarImportDetail = (message, { kept = false } = {}) => {
  const reason = calendarImportReason(message);
  return kept ? reason + '，已保留原日历。' + calendarImportGuidance : reason + '。' + calendarImportGuidance;
 };
 const isCalendarValidationError = (error) =>
  Boolean(error?.calendarValidation) ||
  /没有有效事件|未读到有效事件|VEVENT|日历文件格式无效/.test(String(error?.message || ''));
 const sourceHelp = {
  calendar: calendarImportGuidance,
  places: '请检查 place.csv 是否为 UTF-8 CSV，并包含 location、lat、lon 列。',
  blacklist: '请检查 config.json 的 JSON 格式和排除规则。',
 };
 const loadedSources = new Set(),
  sourceProblems = new Map();

 function showDataTime(key, value) {
  const date = value ? new Date(value) : null;
  const target = $(sourceTimeIds[key]);
  if (!date || isNaN(date)) {
   target.hidden = true;
   target.textContent = '';
   target.removeAttribute?.('datetime');
   return;
  }
  const clock = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  const kind = mobileImport ? '本机保存' : '文件修改';
  const stamp = dateInputValue(date).replaceAll('-', '/') + ' ' + clock;
  target.hidden = false;
  target.innerHTML =
   '<span class="source-time-kind">' + kind + '</span><span class="source-time-value">' + stamp + '</span>';
  target.title = kind + ' ' + stamp;
  target.setAttribute('aria-label', kind + ' ' + stamp);
  target.setAttribute('datetime', date.toISOString());
 }

 async function updateDataTimes(keys = Object.keys(sourceTimeIds)) {
  try {
   const response = await fetch('api/meta', { cache: 'no-store' });
   if (!response.ok) return;
   const times = await response.json();
   for (const key of keys) showDataTime(key, times[key]);
  } catch {}
 }

 async function requireSourceResponse(response) {
  if (response.ok) return;
  const detail = await response.json().catch(() => null);
  throw Object.assign(Error(detail?.error || '读取失败（' + response.status + '）'), {
   status: response.status,
  });
 }

 async function calendarTextVersion(text) {
  try {
   if (globalThis.crypto?.subtle && typeof TextEncoder === 'function') {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return '"' + [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('') + '"';
   }
  } catch {}
  return '';
 }

 function renderSourceAlert() {
  const message = [...sourceProblems]
   .filter(([key]) => key !== 'calendar' || loadedSources.has(key))
   .map(([key, label]) => sourceLabels[key] + '：' + label + '。');
  $('data-source-alert').hidden = !message.length;
  $('data-source-alert-text').textContent = message.join('');
 }

 function sourceErrorHelp(key, error) {
  if (error.status >= 500) return '服务暂时不可用，请稍后重试。';
  if (error.status !== 404) return sourceHelp[key];
  return mobileImport ? '请先选择并导入文件。' : '请把对应文件放入 atlas-data 后重新读取。';
 }

 function reportSource(key, error, detail) {
  const state = $('source-' + key + '-state'),
   status = $(sourceStatusIds[key]);
  sourceProblems.delete(key);
  if (!error) {
   loadedSources.add(key);
   state.hidden = true;
   state.textContent = mobileImport ? '已导入' : '已读取';
   status.textContent = '';
   if (key === 'blacklist') {
    const rules = getRules();
    $('blacklist-summary').textContent = (rules.blacklist?.length || 0) + '条规则';
   }
   if (key === 'places') $('referenceinfo').textContent = (getReference().places?.length || 0) + '条';
  } else if (mobileImport && error.status === 404 && !loadedSources.has(key)) {
   state.hidden = false;
   state.removeAttribute?.('data-tone');
   state.textContent = key === 'calendar' ? '未导入' : '未导入（可选）';
   status.textContent = detail || '';
   if (key === 'blacklist') $('blacklist-summary').textContent = '';
   if (key === 'places') $('referenceinfo').textContent = '';
  } else {
   state.hidden = false;
   state.setAttribute('data-tone', 'error');
   const label = error.status === 404 ? '文件缺失' : '读取失败';
   const hasSavedView = loadedSources.has(key);
   state.textContent = hasSavedView ? label + '，仍显示上次数据' : label;
   status.textContent = detail || sourceErrorHelp(key, error);
   if (!hasSavedView && key === 'blacklist') $('blacklist-summary').textContent = '';
   if (!hasSavedView && key === 'places') $('referenceinfo').textContent = '';
   sourceProblems.set(key, state.textContent);
  }
  renderSourceAlert();
 }

 return {
  sourceTimeIds,
  sourceStatusIds,
  sourceLabels,
  calendarImportGuidance,
  cleanCalendarImportReason,
  calendarImportReason,
  calendarImportDetail,
  isCalendarValidationError,
  loadedSources,
  showDataTime,
  updateDataTimes,
  requireSourceResponse,
  calendarTextVersion,
  renderSourceAlert,
  sourceErrorHelp,
  reportSource,
 };
}
