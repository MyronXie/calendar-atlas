import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimelineView } from '../../ui/timeline-view.js';

test('timeline hint rows and attributes keep counts and escape labels', () => {
 const frequencyBars = { clientHeight: 0 };
 const view = createTimelineView({ frequencyBars, getChartHeight: () => 200 });
 assert.deepEqual(view.timelineHintRows(10, 4, 6), [
  ['hit', '筛选命中', 4],
  ['dates', '日期范围', 6],
  ['total', '全部', 10],
 ]);
 assert.deepEqual(view.timelineHintRows(10, null, null), [['total', '全部', 10]]);
 assert.equal(view.hintLabel('2026年', 10, 4, 6), '2026年，筛选命中 4条，日期范围 6条，全部 10条');
 const attrs = view.timelineHintAttributes('2026<年', 10, 4, null);
 assert.match(attrs, /data-timeline-hint="2026&lt;年"/);
 assert.match(attrs, /data-hint-hit="4"/);
 assert.match(attrs, /data-hint-dates=""/);
});

test('timeline bar uses the live chart height and honors null scoped/matched values', () => {
 const frequencyBars = { clientHeight: 0 };
 let height = 200;
 const view = createTimelineView({ frequencyBars, getChartHeight: () => height });
 const bar = view.timelineBar({
  total: 10,
  inRange: 8,
  scoped: null,
  matched: null,
  peak: 10,
  label: '2026年',
  shortLabel: '26',
 });
 assert.match(bar, /class="bar-stack"/);
 assert.match(bar, /year-full">2026年</);
 assert.match(bar, /year-short" aria-hidden="true">26</);
 assert.ok(!bar.includes('bar-scoped'));
 assert.ok(!bar.includes('bar-matched'));
 const tall = view.timelineBar({
  total: 10,
  inRange: 8,
  scoped: 6,
  matched: 4,
  peak: 10,
  label: '',
  shortLabel: '',
 });
 height = 300;
 const taller = view.timelineBar({ total: 10, inRange: 8, scoped: 6, matched: 4, peak: 10, label: '', shortLabel: '' });
 assert.match(tall, /bar-scoped/);
 assert.match(tall, /bar-matched/);
 assert.notEqual(tall, taller, 'bar heights follow the live chart height');
});
