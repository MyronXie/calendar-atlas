import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(`
 <div id="root">
  <button data-annual-month-event="0" id="event-button">事件</button>
  <div id="scroll-box" style="height:20px;overflow:auto"><div style="height:80px">内容</div></div>
 </div>
`);

const {
 annualMonthRows,
 createAnnualDetailSource,
 annualMonthDetailHtml,
 annualMonthDetailRangeKey,
 annualFocusDescriptor,
 annualFocusTarget,
 annualDetailScrollState,
 restoreAnnualDetailScroll,
 annualMonthBarEntries,
} = await import('../../ui/annual-detail-helpers.js');

const rows = [
 { day: Date.UTC(2024, 2, 1), title: '<合成>', places: ['外滩'] },
 { day: Date.UTC(2024, 3, 1), title: '四月', places: [] },
];
const day = (year, month, date) => new Date(year, month, date);

test('annual detail source and month rows keep day/month/year slicing exact', () => {
 assert.equal(annualMonthRows(rows, 2).length, 1);
 assert.equal(annualMonthRows(rows, 3).length, 1);
 const source = createAnnualDetailSource({
  annualRowsForDay: (value, list) => list.filter((row) => row.day === value),
  annualRowsForMonth: (year, month, list) =>
   list.filter((row) => {
    const date = new Date(row.day);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month;
   }),
 });
 assert.equal(source({}, rows, null, rows[0].day, null).rows.length, 1);
 assert.equal(source({}, rows, 2, null, 2024).rows.length, 1);
 assert.equal(source({}, rows, null, null, 2024).rows.length, 2);
});

test('month detail html escapes titles, keeps chips and renders empty states', () => {
 const details = {
  events: [[{ day: rows[0].day, title: '<合成>' }]],
  places: [['外滩'], []],
  partners: [['小赵'], []],
 };
 const html = annualMonthDetailHtml(0, 'events', details, false, {});
 assert.match(html, /annual-month-event-title/);
 assert.match(html, /&lt;合成&gt;/);
 assert.doesNotMatch(html, /<合成>/);
 assert.match(annualMonthDetailHtml(0, 'places', details, false, {}), /data-annual-month-place="0"/);
 assert.match(annualMonthDetailHtml(0, 'partners', details, false, {}), /data-annual-month-partner="0"/);
 assert.match(annualMonthDetailHtml(1, 'events', details, false, {}), /该月没有事件记录/);
});

test('detail focus/scroll restoration and range key survive rerender', () => {
 const root = document.getElementById('root');
 const button = document.getElementById('event-button');
 const box = document.getElementById('scroll-box');
 box.scrollTop = 30;
 root.scrollTop = 12;
 button.focus();
 const descriptor = annualFocusDescriptor(root);
 assert.deepEqual(descriptor, { attribute: 'data-annual-month-event', value: '0' });
 assert.equal(annualFocusTarget(root, descriptor), button);
 const state = annualDetailScrollState(root);
 assert.equal(state.rootTop, 12);
 const saved = state.scrolls.find((item) => item.top === 30);
 assert.ok(saved, 'scrollable descendant top is recorded');
 root.scrollTop = 0;
 box.scrollTop = 0;
 restoreAnnualDetailScroll(root, state);
 assert.equal(root.scrollTop, 12);
 assert.equal(box.scrollTop, 30);
 assert.equal(annualMonthDetailRangeKey({ custom: false, start: day(2024, 0, 1), end: day(2024, 11, 31, 23, 59, 59) }), 'year:2024-01-01:2024-12-31');
 assert.equal(annualMonthDetailRangeKey({ custom: true, start: day(2024, 11, 31), end: day(2025, 0, 2) }), 'range:2024-12-31:2025-01-02');
});

test('month bar entries split cross-year custom ranges and keep normal years', () => {
 const normal = annualMonthBarEntries({}, { custom: false, start: day(2024, 0, 1), end: day(2024, 11, 31) });
 assert.equal(normal.length, 12);
 assert.deepEqual([normal[0].year, normal[0].month, normal[11].month], [2024, 0, 11]);
 const custom = annualMonthBarEntries(
  { monthYears: [{ year: 2024 }, { year: 2025 }] },
  { custom: true, start: day(2024, 11, 20), end: day(2025, 1, 5) },
 );
 assert.deepEqual(custom.map((entry) => [entry.year, entry.month]), [[2024, 11], [2025, 0], [2025, 1]]);
});

test('a refreshed monthly panel keeps the selected month and binds only the latest occurrence rows', async () => {
 const { createAnnualMonthPanel } = await import('../../ui/annual-month-panel.js');
 const $ = (id) => document.getElementById(id);
 document.body.insertAdjacentHTML('beforeend', '<section id="annual-review"></section>');
 const overlay = $('annual-review');
 const mount = () => {
  overlay.innerHTML = '<input id="split-trip-days" type="checkbox"><div id="annual-summary"><div id="annual-months">' +
   '<button data-annual-month="0"><strong></strong><i></i></button>' +
   '<button data-annual-month="1"><strong></strong><i></i></button>' +
   '</div><div id="annual-month-detail" hidden></div></div>';
 };
 const opened = [];
 const source = createAnnualDetailSource({
  annualRowsForMonth: (year, month, list) => list.filter((row) => {
   const date = new Date(row.day);
   return date.getUTCFullYear() === year && date.getUTCMonth() === month;
  }),
 });
 const panel = createAnnualMonthPanel({
  $,
  getReviewMetric: () => 'events',
  annualDetailSource: source,
  bindAnnualDayCells() {},
  showEventDetails: (event, trigger, options) => opened.push({ event, trigger, options }),
 });
 const period = { custom: false, start: day(2024, 0, 1), end: day(2024, 11, 31) };
 const report = { months: [1, 1] };
 const january = { day: Date.UTC(2024, 0, 1), event: { title: '一月' }, places: ['公园'] };
 const february = { day: Date.UTC(2024, 1, 1), event: { title: '二月' }, places: ['博物馆'] };
 mount();
 const selected = panel.setupAnnualMonths(report, null, period, [january, february]);
 overlay.querySelector('[data-annual-month="1"]').click();
 assert.equal(selected(), 1);
 panel.setMetric('places');
 assert.match($('annual-month-detail').textContent, /博物馆/);
 const replacement = { ...february, event: { title: '刷新后的二月' } };
 mount();
 const current = panel.setupAnnualMonths(report, selected(), period, [january, replacement]);
 assert.equal(current(), 1);
 assert.equal(overlay.querySelector('[data-annual-month="1"]').getAttribute('aria-pressed'), 'true');
 const trigger = overlay.querySelector('[data-annual-month-event]');
 trigger.click();
 assert.equal(opened.length, 1);
 assert.equal(opened[0].event, replacement.event);
 assert.equal(opened[0].trigger, trigger);
 assert.deepEqual(opened[0].options.source.rows, [replacement]);
 current.reset();
 assert.equal($('annual-month-detail').hidden, true);
 overlay.remove();
});
