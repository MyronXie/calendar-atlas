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
