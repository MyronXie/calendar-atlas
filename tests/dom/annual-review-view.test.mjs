import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';
import { annualRowsForDay, annualRowsForMonth, createAnnualReviewView } from '../../ui/annual-review-view.js';

setupDom(`
 <div id="root">
  <button id="overview-march" data-annual-overview-month="2024-03">3月</button>
  <button id="year-button" data-annual-year-month="2024-03">3月格子</button>
  <button id="day-cell" class="annual-heatmap-cell" data-annual-day="2024-03-01">1日</button>
  <button id="yoy-places" data-yoy-detail="places">新增地点</button>
  <div id="memory" class="annual-memory-item" data-memory-action="0">回忆</div>
  <div id="inline-root"></div>
 </div>
`);

const $ = (id) => document.getElementById(id);
const row = {
 day: Date.UTC(2024, 2, 1),
 event: { title: '合成事件', start: new Date(2024, 2, 1, 10).getTime() },
 places: ['外滩'],
};
const period = {
 start: new Date(2024, 0, 1),
 end: new Date(2024, 11, 31),
 custom: false,
};

test('annual view row helpers keep one row per event for day and month', () => {
 const rows = [row, { ...row }, { ...row, day: Date.UTC(2024, 2, 2) }];
 assert.equal(annualRowsForDay(row.day, rows).length, 1);
 assert.equal(annualRowsForMonth(2024, 2, rows).length, 1);
 assert.equal(annualRowsForMonth(2024, 1, rows).length, 0);
});

test('annual view binds overview/day/yoy/memory events and opens inline drilldown views', () => {
 const opened = [];
 const shown = [];
 const memory = [];
 let state = null;
 const drilldown = {
  get state() {
   return state;
  },
  open(view, { trigger }) {
   state = { view, trigger };
   opened.push({ view, trigger });
  },
  close() {
   state = null;
  },
 };
 const view = createAnnualReviewView({
  $,
  drilldown,
  getAnnualDetailSource: () => (period, rows, month, day, year) => ({ period, rows, month, day, year }),
  eventActivity: () => 'meal',
  getShowEventDetails: () => (...args) => shown.push(args),
  getMemoryActions: () => [() => memory.push('run')],
 });
 const root = $('root');
 view.bindAnnualOverviewMonths(root, [row], period);
 $('overview-march').onclick();
 assert.equal(opened.at(-1).trigger, $('overview-march'));
 assert.match(opened.at(-1).view.title, /3月 · 1件/);
 $('inline-root').innerHTML = opened.at(-1).view.html;
 opened.at(-1).view.bind($('inline-root'));
 document.querySelector('[data-annual-inline-event]').click();
 assert.equal(shown.length, 1);
 assert.equal(shown[0][0], row.event);
 assert.deepEqual(shown[0][2].source, { period, rows: [row], month: 2, day: null, year: 2024 });

 view.bindAnnualDayCells(root, [row], period);
 $('day-cell').onkeydown({ key: 'Enter', preventDefault() {} });
 assert.equal(opened.at(-1).trigger, $('day-cell'));
 assert.match(opened.at(-1).view.title, /1件/);

 view.bindAnnualYoyDetails(root, { yoyChanges: { places: { comparedNew: ['外滩'] } } }, period, [row]);
 $('yoy-places').onclick();
 assert.equal(opened.at(-1).trigger, $('yoy-places'));
 assert.match(opened.at(-1).view.title, /^新增地点/);
 assert.match(opened.at(-1).view.html, /合成事件/);

 view.bindAnnualMemories(root);
 $('memory').onclick();
 assert.deepEqual(memory, ['run']);
});
