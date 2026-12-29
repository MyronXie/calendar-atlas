import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(`
 <span id="source-calendar-state" hidden></span><span id="source-places-state" hidden></span>
 <span id="source-blacklist-state" hidden></span>
 <span id="meta-status"></span><span id="place-reload-status"></span><span id="config-reload-status"></span>
 <span id="cal-version" hidden></span><span id="place-version" hidden></span><span id="blacklist-version" hidden></span>
 <span id="blacklist-summary"></span><span id="referenceinfo"></span>
 <div id="data-source-alert" hidden><span id="data-source-alert-text"></span></div>
`);

const { createDataSources } = await import('../../ui/data-sources.js');

function makeSources() {
 const state = { rules: { blacklist: [{}, {}] }, reference: { places: [{ location: '外滩' }] } };
 const sources = createDataSources({
  $: (id) => document.getElementById(id),
  mobileImport: false,
  getRules: () => state.rules,
  getReference: () => state.reference,
  dateInputValue: (date) =>
   [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-'),
 });
 return { sources, state };
}

test('data source status reports live rules/reference values and keeps saved-view state', () => {
 const { sources, state } = makeSources();
 sources.reportSource('blacklist');
 assert.equal(sources.loadedSources.has('blacklist'), true);
 assert.equal(document.getElementById('source-blacklist-state').hidden, true);
 assert.equal(document.getElementById('blacklist-summary').textContent, '2条规则');
 sources.reportSource('calendar');
 sources.reportSource('places');
 assert.equal(document.getElementById('referenceinfo').textContent, '1条');
 state.reference.places = [{ location: '外滩' }, { location: '豫园' }];
 sources.reportSource('places');
 assert.equal(document.getElementById('referenceinfo').textContent, '2条', 'live reference getter is used');
 sources.reportSource('places', { status: 404 });
 assert.equal(document.getElementById('source-places-state').textContent, '文件缺失，仍显示上次数据');
 assert.equal(document.getElementById('referenceinfo').textContent, '2条', 'saved view stays visible on failure');
 assert.equal(document.getElementById('data-source-alert').hidden, false);
 assert.match(document.getElementById('data-source-alert-text').textContent, /地点表：文件缺失，仍显示上次数据。/);
 sources.reportSource('places');
 assert.equal(document.getElementById('data-source-alert').hidden, true);
});

test('data source helpers format import errors, missing files and metadata timestamps', async () => {
 const { sources } = makeSources();
 assert.equal(sources.calendarImportReason('日历没有有效事件，请重新导出 ICS。'), '未读到有效事件');
 assert.equal(
  sources.calendarImportDetail('没有有效事件，请重新导出 ICS。', { kept: true }),
  '未读到有效事件，已保留原日历。请重新导出 ICS。',
 );
 assert.equal(sources.isCalendarValidationError({ message: '缺少 VEVENT' }), true);
 assert.equal(sources.isCalendarValidationError({ message: '网络错误' }), false);
 assert.equal(sources.sourceErrorHelp('places', { status: 500 }), '服务暂时不可用，请稍后重试。');
 await assert.rejects(
  () => sources.requireSourceResponse({ ok: false, status: 409, json: async () => ({ error: '版本冲突' }) }),
  (error) => error.status === 409 && error.message === '版本冲突',
 );
 const originalFetch = globalThis.fetch;
 const modified = new Date(2026, 0, 2, 3, 4).toISOString();
 globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({ calendar: modified }),
 });
 try {
  await sources.updateDataTimes(['calendar']);
 } finally {
  globalThis.fetch = originalFetch;
 }
 const target = document.getElementById('cal-version');
 assert.equal(target.hidden, false);
 assert.match(target.innerHTML, /文件修改/);
 assert.match(target.textContent, /2026\/01\/02 03:04/);
 assert.equal(target.getAttribute('datetime'), modified);
});
