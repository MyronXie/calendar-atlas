import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {parseCalendar,parseCalendarData,expand,details,validCoord,escape} from '../lib/core.js';
const fixture=await fs.readFile(new URL('./fixtures/fixture.ics',import.meta.url),'utf8');
assert.equal(parseCalendarData(fixture).recordCount,2);
const es=parseCalendar(fixture);assert.equal(es.length,1);assert.deepEqual(details(es[0]).partners,['Alice','Bob']);assert.deepEqual(details(es[0]).places,['Test city','Museum','Park']);const out=expand(es,new Date('2026-01-01'),new Date('2026-01-05'));assert.equal(out.events.length,2);assert.equal(out.events[0].title,'Changed');assert.equal(out.events[0].start.toISOString(),'2026-01-03T12:00:00.000Z');assert.equal(expand(es,new Date('2026-01-01'),new Date('2026-01-05'),false).events.length,1);assert.equal(expand(es,new Date('2026-01-01T10:30Z'),new Date('2026-01-01T10:45Z')).events.length,1);assert.equal(validCoord({lat:91,lon:20}),false);assert.equal(validCoord({lat:'',lon:''}),false);assert.equal(escape('<script>'),'&lt;script&gt;');
const modified=expand(es,new Date('2026-01-01'),new Date('2026-01-05'));
modified.events[0].places.push('Temporary place');
modified.events[0].start.setUTCFullYear(2030);
const expandedAgain=expand(es,new Date('2026-01-01'),new Date('2026-01-05'));
assert.deepEqual(expandedAgain.events,out.events);

const separateSeries=[
 'BEGIN:VEVENT','UID:separate-series','DTSTART:20260101T100000Z','DTEND:20260101T110000Z',
 'RRULE:FREQ=DAILY;COUNT=3','SUMMARY:Independent event','END:VEVENT','END:VCALENDAR',
].join('\r\n');
const early=fixture.replace('20260103T120000Z','20251231T230000Z').replace('20260103T130000Z','20260101T000000Z');
const both=parseCalendar(early.replace('END:VCALENDAR',early.slice(early.indexOf('BEGIN:VEVENT')).replaceAll('UID:fixture','UID:other').replace('SUMMARY:Changed','STATUS:CANCELLED')));
const moved=(from,to)=>expand(both,new Date(from),new Date(to)).events.filter(e=>e.title==='Changed');
assert.equal(moved('2025-12-31','2025-12-31T23:00Z').length,1);
assert.equal(moved('2025-12-31','2026-01-04').length,1);
assert.equal(moved('2026-01-01','2026-01-04').length,0);
assert.equal(expand(both,new Date('2026-01-03'),new Date('2026-01-04')).events.length,0);
assert.equal(expand(es,new Date('2026-01-03T12:00Z'),new Date('2026-01-03T12:30Z')).events.length,1);
const cancelled=fixture.replace('COUNT=3','COUNT=4').replace(/DTSTART:20260103[^]*?SUMMARY:Changed/,'STATUS:CANCELLED');
const remaining=expand(parseCalendar(cancelled),new Date('2026-01-03'),new Date('2026-01-05'));
assert.equal(remaining.errors,0);
assert.deepEqual(remaining.events.map(e=>e.start.toISOString()),['2026-01-04T10:00:00.000Z']);
const late=fixture.replace('20260103T120000Z','20260201T120000Z').replace('20260103T130000Z','20260201T130000Z');
assert.equal(expand(parseCalendar(late),new Date('2026-02-01'),new Date('2026-02-02')).events.length,1);
const zoned=early.replace('BEGIN:VEVENT',[
 'BEGIN:VTIMEZONE','TZID:TestEast','BEGIN:STANDARD','DTSTART:19700101T000000',
 'TZOFFSETFROM:+0800','TZOFFSETTO:+0800','END:STANDARD','END:VTIMEZONE','BEGIN:VEVENT',
].join('\r\n')).replace('DTSTART:20260101T100000Z','DTSTART;TZID=TestEast:20260101T180000')
 .replace('DTEND:20260101T110000Z','DTEND;TZID=TestEast:20260101T190000');
for(const end of ['2026-01-01','2026-01-04']){
 const range=expand(parseCalendar(zoned),new Date('2025-12-31'),new Date(end));
 assert.equal(range.errors,0);
 assert.equal(range.events.filter(e=>e.title==='Changed').length,1);
 assert.ok(!range.events.some(e=>e.start.toISOString()==='2026-01-03T10:00:00.000Z'));
}
const parallelCalendar=fixture.replace('END:VCALENDAR',separateSeries);
const parallel=expand(parseCalendar(parallelCalendar),new Date('2026-01-01'),new Date('2026-01-05'));
assert.equal(parallel.events.filter(event=>event.title==='Changed').length,1);
assert.equal(parallel.events.filter(event=>event.title==='Independent event').length,3);

// Validation: every VEVENT and exception is read before a candidate is accepted.
const makeCalendar=(...records)=>['BEGIN:VCALENDAR','VERSION:2.0',...records.flatMap(fields=>['BEGIN:VEVENT',...fields,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
for(const [fields,expected] of [
 [['UID:bad','DTSTART:broken','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 DTSTART 无效/],
 [['UID:bad','DTSTART:20260101T100000Z','DTEND:broken','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 DTEND 无效/],
 [['UID:bad','DTSTART:20260101T100000Z','DURATION:broken','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 DURATION 无效/],
 [['UID:bad','DTSTART:20251301T100000','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 DTSTART 无效/],
 [['UID:bad','DTSTART:20260101T100000Z','RRULE:FREQ=DAILY;UNTIL=broken','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 RRULE 无效/],
 [['UID:bad','DTSTART:20260101T100000Z','RRULE:FREQ=NONSENSE','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 RRULE 无效/],
 [['UID:bad','DTSTART:20260101T100000Z','RRULE:FREQ=DAILY;COUNT=abc','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 RRULE 无效/],
 [['UID:bad','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 缺少 DTSTART/],
 [['UID:bad','DTSTART;TZID=Custom/Unknown:20260101T100000','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 DTSTART 时区无法解析/],
 [['UID:bad','DTSTART:20260101T100000Z','RRULE:FREQ=DAILY;COUNT=2','EXDATE:broken','SUMMARY:Secret sentinel'],/第 1 个 VEVENT 的 EXDATE 无效/],
]){
 assert.throws(()=>parseCalendarData(makeCalendar(fields)),error=>{
  assert.match(error.message,expected);
  assert.doesNotMatch(error.message,/Secret sentinel/);
  return true;
 });
}
const mixed=makeCalendar(
 ['UID:valid','DTSTART:20250101T100000Z','SUMMARY:Valid sentinel'],
 ['UID:broken','DTSTART:broken','SUMMARY:Secret sentinel'],
);
assert.throws(()=>parseCalendarData(mixed),/第 2 个 VEVENT 的 DTSTART 无效/);
const recidBroken=makeCalendar(
 ['UID:series','DTSTART:20260101T100000Z','RRULE:FREQ=DAILY;COUNT=2','SUMMARY:Valid sentinel'],
 ['UID:series','RECURRENCE-ID:broken','DTSTART:20260102T120000Z','SUMMARY:Secret sentinel'],
);
assert.throws(()=>parseCalendarData(recidBroken),/第 2 个 VEVENT 的 RECURRENCE-ID 无效/);
assert.throws(()=>parseCalendarData('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n'),/日历没有有效事件/);

// Legal cancellations without DTSTART, missing end times, all-day, floating and UTC times still parse.
const legal=parseCalendar(makeCalendar(
 ['UID:series','DTSTART:20250101T100000Z','RRULE:FREQ=DAILY;COUNT=3','SUMMARY:Series'],
 ['UID:series','RECURRENCE-ID:20250102T100000Z','STATUS:CANCELLED','SUMMARY:Series'],
 ['UID:series','RECURRENCE-ID:20250103T100000Z','DTSTART:20250104T100000Z','SUMMARY:Moved'],
 ['UID:all-day','DTSTART;VALUE=DATE:20250105','SUMMARY:Day'],
 ['UID:floating','DTSTART:20250106T100000','SUMMARY:Floating'],
 ['UID:utc','DTSTART:20250107T100000Z','SUMMARY:UTC'],
));
const legalStarts=expand(legal,new Date('2025-01-01'),new Date('2025-01-10'));
assert.equal(legalStarts.errors,0);
assert.deepEqual(legalStarts.events.map(event=>[event.title,event.start.toISOString()]).sort(),[
 ['Floating',new Date(2025,0,6,10).toISOString()],
 ['Moved','2025-01-04T10:00:00.000Z'],
 ['Day',legal.find(event=>event.uid==='all-day').startDate.toJSDate().toISOString()],
 ['Series','2025-01-01T10:00:00.000Z'],
 ['UTC','2025-01-07T10:00:00.000Z'],
].sort());
assert.equal(legal.find(event=>event.uid==='all-day').startDate.isDate,true);
assert.equal(legal.find(event=>event.uid==='utc').endDate.toJSDate().toISOString(),'2025-01-07T10:00:00.000Z');

// Timezone isolation: explicit VTIMEZONE wins, known IANA names follow DST, and candidates cannot pollute each other.
const zonedEvent=(line,zone='')=>parseCalendar(['BEGIN:VCALENDAR','VERSION:2.0',zone,'BEGIN:VEVENT','UID:tz',line,'SUMMARY:TZ','END:VEVENT','END:VCALENDAR'].filter(Boolean).join('\r\n'))[0];
const fixedNewYork=['BEGIN:VTIMEZONE','TZID:America/New_York','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:-0500','TZOFFSETTO:-0500','END:STANDARD','END:VTIMEZONE'].join('\r\n');
const nyWinter='DTSTART;TZID=America/New_York:20251231T200000';
const nySummer='DTSTART;TZID=America/New_York:20250701T120000';
const firstWinter=zonedEvent(nyWinter);
assert.equal(firstWinter.startDate.toJSDate().toISOString(),'2026-01-01T01:00:00.000Z','unknown IANA TZID uses winter offset and crosses the year');
assert.equal(zonedEvent(nySummer).startDate.toJSDate().toISOString(),'2025-07-01T16:00:00.000Z','unknown IANA TZID uses daylight saving offset in summer');
for(const [line,expected] of [
 ['DTSTART;TZID=America/New_York:20250309T013000','2025-03-09T06:30:00.000Z'],
 ['DTSTART;TZID=America/New_York:20250309T033000','2025-03-09T07:30:00.000Z'],
 ['DTSTART;TZID=America/New_York:20251102T003000','2025-11-02T04:30:00.000Z'],
 ['DTSTART;TZID=America/New_York:20251102T023000','2025-11-02T07:30:00.000Z'],
])assert.equal(zonedEvent(line).startDate.toJSDate().toISOString(),expected,line+' follows DST transitions');
const beforeFixed=expand([firstWinter],new Date('2026-01-01'),new Date('2026-01-02')).events[0].start.toISOString();
const explicitSummer=zonedEvent(nySummer,fixedNewYork);
assert.equal(explicitSummer.startDate.toJSDate().toISOString(),'2025-07-01T17:00:00.000Z','in-file VTIMEZONE stays authoritative over IANA rules');
assert.equal(zonedEvent(nyWinter,fixedNewYork).startDate.toJSDate().toISOString(),'2026-01-01T01:00:00.000Z');
assert.equal(expand([firstWinter],new Date('2026-01-01'),new Date('2026-01-02')).events[0].start.toISOString(),beforeFixed,'old parsed events keep their zone after another calendar is parsed');
assert.equal(zonedEvent(nyWinter).startDate.toJSDate().toISOString(),'2026-01-01T01:00:00.000Z','A to B to A returns the same instant');
assert.throws(()=>zonedEvent('DTSTART;TZID=Custom/Unknown:20260101T100000'),/时区无法解析/);
assert.equal(zonedEvent(nyWinter).startDate.toJSDate().toISOString(),'2026-01-01T01:00:00.000Z','a failed candidate does not pollute later parsing');
const utcExdate=parseCalendar(makeCalendar(
 ['UID:utc-series','DTSTART;TZID=America/New_York:20251231T200000','RRULE:FREQ=DAILY;COUNT=3','EXDATE:20260102T010000Z','SUMMARY:NY series'],
 ['UID:utc-series','RECURRENCE-ID;TZID=America/New_York:20260102T200000','DTSTART:20260103T120000Z','STATUS:CANCELLED','SUMMARY:NY series'],
));
const utcExpanded=expand(utcExdate,new Date('2025-12-31'),new Date('2026-01-06'));
assert.equal(utcExpanded.errors,0);
assert.deepEqual(utcExpanded.events.map(event=>event.start.toISOString()),['2026-01-01T01:00:00.000Z']);
