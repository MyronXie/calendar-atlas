import assert from 'node:assert/strict';
import { createAnnualData } from '../ui/annual-data.js';
import { reviewMapOptions } from '../ui/state.js';
import { redactAnnualShareReport } from '../lib/share-card.js';

const day = (year, month, date) => new Date(year, month - 1, date);
const mkEvent = (title, start, end, places = [], partners = [], note = '') => ({
 title,
 start,
 end,
 places,
 partners,
 note,
});

function harness(events, { yearMin, yearMax, now, split = true, merge = false, china = null, boundaries = null, baseCoords = new Map(), positions = new Map() } = {}) {
 const flags = { 'split-trip-days': split, 'merge-same-day': merge };
 const source = [];
 const rules = {};
 return createAnnualData({
  $: (id) => ({ checked: Boolean(flags[id]), value: '' }),
  ensureTimelineYears() {},
  ensureTimeline() {},
  expand() {
   throw new Error('unexpected expand');
  },
  applyRules(list) {
   return { events: list };
  },
  getSource() {
   return source;
  },
  getTimelineEvents() {
   return events;
  },
  getYearBounds() {
   return { yearMin, yearMax };
  },
  getRules() {
   return rules;
  },
  getChina() {
   return china;
  },
  getCityBoundaries() {
   return boundaries;
  },
  getBaseCoords() {
   return baseCoords;
  },
  pos(name) {
   return positions.get(name) || null;
  },
  getAvailableYears() {
   return [];
  },
  activityStats(evs, rows, places) {
   return [
    ['事件', evs.length],
    ['天数', new Set(rows.map((row) => row.day)).size],
    ['地点', places.size],
    ['同伴', new Set(rows.flatMap((row) => row.partners ?? row.event.partners)).size],
   ];
  },
  getNow: () => now,
 });
}

// Cross-year multi-day events, duplicate names in one event, leap day, zero
// previous-year base, custom periods, previous decrease and privacy export.
{
 const events = [
  mkEvent('历史', day(2022, 5, 1), day(2022, 5, 2), ['旧地'], ['旧伴']),
  mkEvent('闰日', day(2024, 2, 29), day(2024, 3, 1), ['甲', '甲'], ['阿明', '阿明'], '活动：桌游'),
  mkEvent('跨年', day(2024, 12, 31), day(2025, 1, 3), ['甲', '乙'], ['阿明', 'A'], '【12/31】\nPlace：甲\n【1/1】\nPlace：乙'),
  mkEvent('新年重复', day(2025, 1, 1), day(2025, 1, 2), ['甲'], ['阿明', 'A'], '活动：桌游'),
  mkEvent('上期消失', day(2024, 6, 1), day(2024, 6, 2), ['私密地点'], ['私密同伴']),
 ];
 const data = harness(events, { yearMin: 2022, yearMax: 2025, now: day(2025, 6, 15), split: true });
 const previousLeap = data.previousReviewYear(day(2024, 2, 29));
 assert.equal(previousLeap.getFullYear(), 2023);
 assert.equal(previousLeap.getMonth(), 1);
 assert.equal(previousLeap.getDate(), 28);
 const period = data.reviewPeriod('2024-01-01', '2024-12-31', false);
 const before = data.annualReport(period, false);
 const after = data.annualReport(period, true);
 const report = before.report;
 assert.equal(report.stats.find(([label]) => label === '事件')[1], 3, '2024 includes leap day, cross-year trip and disappearing event');
 assert.equal(report.months[1], 1, 'leap day is anchored to February');
 assert.equal(report.monthDetails[1].days, 1);
 assert.equal(report.deltaBasis, 'year');
 assert.equal(report.comparison.previous.events, 0, 'previous 2023 has zero events while 2022 history still enables comparison');
 assert.equal(report.comparison.previous.days, 0);
 assert.equal(report.comparison.previous.places, 0);
 assert.equal(report.delta, 3);
 assert.deepEqual(report.details.partners, [['阿明', 2], ['A', 1], ['私密同伴', 1]], 'duplicate partner names in one event count once');
 assert.deepEqual(report.farthestPlace, after.report.farthestPlace, 'farthest place is identical before and after map attachment');
 assert.deepEqual(report.stats, after.report.stats);
 assert.deepEqual(report.months, after.report.months);
 assert.equal(after.report, data.annualReport(period, true).report, 'map attachment reuses the cached report entry');

 const custom = data.annualReport(data.reviewPeriod('2024-12-31', '2025-01-02', true), false).report;
 assert.equal(custom.comparison, null, 'custom periods never compare');
 assert.deepEqual(custom.newPlaces, [], 'custom periods never list new places');
 assert.equal(custom.stats.find(([label]) => label === '事件')[1], 2);
 assert.equal(custom.stats.find(([label]) => label === '天数')[1], 3);
 assert.equal(custom.monthDetails[11].days, 1);
 assert.equal(custom.monthDetails[0].days, 2);
 assert.deepEqual(custom.monthYears.map((item) => [item.year, item.months[11], item.months[0]]), [
  [2024, 1, 0],
  [2025, 0, 1],
 ]);

 const single = data.reviewPeriod('2024-02-29', '2024-02-29', true);
 assert.equal(single.heading, '时段回顾');
 assert.equal(single.dates, '2024年2月29日 – 2024年2月29日');
 const safe = redactAnnualShareReport(
  { ...report, top: [['私密地点', 2]], details: { partners: [['私密同伴', 2]] }, newPlaces: ['私密地点'] },
  { hidePlaces: true, hidePartners: true },
 );
 const safeJson = JSON.stringify(safe);
 assert.ok(!safeJson.includes('私密地点'), 'privacy export removes hidden place names');
 assert.ok(!safeJson.includes('私密同伴'), 'privacy export removes hidden partner names');
}

// Previous-period activity and place decreases stay in the YoY detail payload.
{
 const events = [
  mkEvent('历史', day(2023, 1, 1), day(2023, 1, 2), ['旧地'], ['旧伴']),
  mkEvent('去年桌游一', day(2024, 2, 1), day(2024, 2, 2), ['常去', '上期独有'], ['同伴'], '活动：桌游'),
  mkEvent('去年桌游二', day(2024, 3, 1), day(2024, 3, 2), ['常去'], ['同伴'], '活动：桌游'),
  mkEvent('今年桌游', day(2025, 2, 1), day(2025, 2, 2), ['常去'], ['同伴'], '活动：桌游'),
 ];
 const data = harness(events, { yearMin: 2023, yearMax: 2025, now: day(2026, 6, 15), split: false });
 const report = data.annualStats(data.reviewPeriod('2025-01-01', '2025-12-31', false), false);
 assert.ok(report.yoyChanges.activities.some((item) => item.label === '桌游' && item.previous === 2 && item.current === 1 && item.delta === -1), 'previous activity decreases are retained');
 assert.deepEqual(report.yoyChanges.places.comparedMissing, ['上期独有']);
}

// Map preparation: overseas coordinates stay in overseas footprints and do not
// alter the map-free aggregation; summary fields remain identical after attach.
{
 const baseCoords = new Map([
  ['东京', { country: '日本', province: '东京都', city: '东京都' }],
  ['甲', { country: '中国', province: '上海市', city: '上海市' }],
  ['乙', { country: '中国', province: '浙江省', city: '杭州市' }],
 ]);
 const positions = new Map([
  ['东京', { precision: 'exact', lat: 35.6762, lon: 139.6503 }],
  ['甲', { precision: 'exact', lat: 31.2304, lon: 121.4737 }],
  ['乙', { precision: 'exact', lat: 30.2741, lon: 120.1551 }],
 ]);
 const events = [
  mkEvent('上海', day(2026, 1, 10), day(2026, 1, 11), ['甲', '乙'], ['同伴']),
  mkEvent('东京', day(2026, 7, 15), day(2026, 7, 16), ['东京'], ['同伴']),
 ];
 const data = harness(events, {
  yearMin: 2026,
  yearMax: 2026,
  now: day(2026, 12, 25),
  split: false,
  china: {
   features: [{ properties: { name: '上海市' } }, { properties: { name: '浙江省' } }],
  },
  boundaries: { features: [] },
  baseCoords,
  positions,
 });
 const period = data.reviewPeriod('2026-01-01', '2026-12-31', false);
 const before = data.annualReport(period, false).report;
 const after = data.annualReport(period, true).report;
 assert.equal(before.needsWorld, true, 'overseas place requires the on-demand world layer');
 assert.deepEqual(after.footprints.overseas, [
  {
   key: '日本|东京都',
   country: '日本',
   points: [{ lon: 139.6503, lat: 35.6762 }],
   name: '东京都',
   label: '日本·东京都',
   months: [{ year: 2026, month: 7 }],
   days: 1,
   dayList: [Date.UTC(2026, 6, 15)],
   events: 1,
   firstDay: Date.UTC(2026, 6, 15),
   lastDay: Date.UTC(2026, 6, 15),
  },
 ]);
 assert.deepEqual(after.farthestPlace, before.farthestPlace);
 assert.deepEqual(after.stats, before.stats);
 assert.deepEqual(after.details.places.top, before.details.places.top);
 assert.equal(after.coverage, '2个国家/地区 · 2个省份 · 2个城市');
 assert.equal(after, data.annualReport(period, true).report, 'unchanged map inputs reuse the attached map report');
 const includeChongming = reviewMapOptions.includeChongming;
 try {
  reviewMapOptions.includeChongming = !includeChongming;
  const changed = data.annualReport(period, true).report;
  assert.notEqual(changed, after, 'map-layer option changes invalidate the attached map report');
  assert.deepEqual(changed.stats, before.stats, 'map invalidation does not recompute summary statistics');
 } finally {
  reviewMapOptions.includeChongming = includeChongming;
 }
}
