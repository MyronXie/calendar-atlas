// 日期格式 helper 的口径锁定：本地 Date 与 UTC 日历日分开，跨时区/跨日不漂移。
// 全部使用合成日期，不读取真实日历或地点数据。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {
  utcDayToLocalDate,
  formatLocalShortDate,
  formatLocalFullDate,
  formatLocalShortStamp,
  formatUtcShortDate,
  formatUtcShortStamp,
  formatUtcFullDate,
} from '../lib/date-format.js';
import {fmtDate} from '../lib/place-dates.js';
import {todayStr} from '../tools/place-common.mjs';

// --- 本地口径：入参是本地 Date（如地点列表重建出的本地零点） ---
const localDay = new Date(2024, 5, 1, 0, 30);
assert.equal(formatLocalShortDate(localDay), '24/06/01');
assert.equal(formatLocalFullDate(localDay), '2024/06/01');
assert.equal(formatLocalShortStamp(localDay), "'24/06/01");
assert.equal(fmtDate(localDay), '24/06/01', 'lib/place-dates.js fmtDate 复用本地短日期');
assert.equal(todayStr(localDay), '24/06/01', '地点工具今天复用本地短日期');
assert.equal(fmtDate(localDay), formatLocalShortDate(localDay));
assert.equal(todayStr(localDay), formatLocalShortDate(localDay));
for (const empty of [null, undefined, '', '2024-06-01', 0, NaN, new Date('invalid')]) {
  assert.equal(formatLocalShortDate(empty), '', 'invalid local short input');
  assert.equal(formatLocalFullDate(empty), '', 'invalid local full input');
  assert.equal(formatLocalShortStamp(empty), '', 'invalid local stamp input');
}

// --- UTC 口径：入参是 UTC 日历日毫秒序号或等价 Date（如回顾 rows[].day） ---
const utcDay = Date.UTC(2024, 5, 1);
assert.equal(formatUtcShortDate(utcDay), '24/06/01');
assert.equal(formatUtcShortDate(new Date(utcDay)), '24/06/01');
assert.equal(formatUtcShortStamp(utcDay), "'24/06/01");
assert.equal(formatUtcFullDate(utcDay), '2024/06/01');
assert.equal(formatUtcShortDate(0), '70/01/01');
assert.equal(formatUtcShortStamp(0), "'70/01/01");
assert.equal(formatUtcFullDate(0), '1970/01/01');
for (const empty of [null, undefined, '', 'not-a-date', NaN, new Date('invalid')]) {
  assert.equal(formatUtcShortDate(empty), '', 'invalid utc short input');
  assert.equal(formatUtcShortStamp(empty), '', 'invalid utc stamp input');
  assert.equal(formatUtcFullDate(empty), '', 'invalid utc full input');
}

// --- UTC 日历日 → 本地零点，本地格式化结果与 UTC 口径显示同一天 ---
const localFromUtc = utcDayToLocalDate(utcDay);
assert.ok(localFromUtc instanceof Date);
assert.deepEqual(
  [localFromUtc.getFullYear(), localFromUtc.getMonth() + 1, localFromUtc.getDate(), localFromUtc.getHours()],
  [2024, 6, 1, 0],
);
assert.equal(formatLocalShortStamp(localFromUtc), formatUtcShortStamp(utcDay));
assert.equal(formatLocalFullDate(localFromUtc), formatUtcFullDate(utcDay));
for (const empty of [null, undefined, '', 'not-a-date', NaN, new Date('invalid')]) {
  assert.equal(utcDayToLocalDate(empty), null, 'invalid day is null');
}

// --- 跨时区：在纽约（UTC-4）与上海（UTC+8）下，两种口径各自稳定 ---
const moduleUrl = new URL('../lib/date-format.js', import.meta.url).href;
const script = `const m = await import(${JSON.stringify(moduleUrl)});
const utc = Date.UTC(2024, 5, 1);
const local = new Date(2024, 5, 1);
const converted = m.utcDayToLocalDate(utc);
console.log(JSON.stringify({
  utcShort: m.formatUtcShortDate(utc),
  utcStamp: m.formatUtcShortStamp(utc),
  utcFull: m.formatUtcFullDate(utc),
  localFromUtc: m.formatLocalShortStamp(converted),
  localDate: m.formatLocalShortDate(local),
  rawUtcMidnightLocal: m.formatLocalShortDate(new Date(utc)),
  convertedParts: [converted.getFullYear(), converted.getMonth() + 1, converted.getDate(), converted.getHours()],
}));`;
const runInZone = (zone) => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    env: {...process.env, TZ: zone},
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, zone + ' child failed: ' + (result.stderr || ''));
  return JSON.parse(result.stdout.trim());
};
const newYork = runInZone('America/New_York');
const shanghai = runInZone('Asia/Shanghai');
for (const [zone, actual] of [
  ['America/New_York', newYork],
  ['Asia/Shanghai', shanghai],
]) {
  assert.equal(actual.utcShort, '24/06/01', zone + ' UTC short date stays UTC');
  assert.equal(actual.utcStamp, "'24/06/01", zone + ' UTC short stamp stays UTC');
  assert.equal(actual.utcFull, '2024/06/01', zone + ' UTC full date stays UTC');
  assert.equal(actual.localFromUtc, "'24/06/01", zone + ' occurrence day converts to same local day');
  assert.equal(actual.localDate, '24/06/01', zone + ' local Date formats its own day');
  assert.deepEqual(actual.convertedParts, [2024, 6, 1, 0], zone + ' converted date is local midnight');
}
// 直接把 UTC 零点当成本地 Date 展示会在西半球退前一天，因此本地口径不能被 UTC 口径替换。
assert.equal(newYork.rawUtcMidnightLocal, '24/05/31');
assert.equal(shanghai.rawUtcMidnightLocal, '24/06/01');

// --- 调用点守卫：重复实现已移除，UI 与数据逻辑统一导入共享 helper ---
const app = fs.readFileSync('app.js', 'utf8');
const annualReviewView = fs.readFileSync('ui/annual-review-view.js', 'utf8');
assert.ok(
 app.includes("from './lib/date-format.js'") || annualReviewView.includes("from '../lib/date-format.js'"),
 'annual view imports shared date helper',
);
assert.ok(!app.includes('function dialogShortDate'), 'app.js local dialogShortDate removed');
assert.ok(!app.includes('function annualReviewDate'), 'app.js local annualReviewDate removed');

const insights = fs.readFileSync('ui/place-insights.js', 'utf8');
assert.ok(insights.includes("from '../lib/date-format.js'"), 'place-insights imports shared date helper');
for (const name of ['function formatDialogShortDate', 'function compactStamp', 'function formatFullDate', 'function occurrenceDate']) {
  assert.ok(!insights.includes(name), 'place-insights duplicate removed: ' + name);
}

console.log(JSON.stringify({
  localDates: 'passed',
  utcDates: 'passed',
  timezoneIsolation: 'passed',
  callSites: 'passed',
  testDataOnly: true,
}));
