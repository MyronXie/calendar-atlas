import assert from 'node:assert/strict';
import {compareCalendars} from '../lib/calendar-import.js';
import {parseCalendarData,expand} from '../lib/core.js';
import {eventListDays,isTrip,occurrenceCounts,occurrenceDays,rowPartners,tripDateRange,tripDayPlaces,tripDetails,tripItinerary,tripSelectLabel,tripShareFilename} from '../lib/travel.js';

const calendar=(...records)=>['BEGIN:VCALENDAR','VERSION:2.0',...records,'END:VCALENDAR'].join('\r\n');
const entry=(uid,title,location,note='',stamp='20260401T100000Z')=>[
 'BEGIN:VEVENT','UID:'+uid,'DTSTART:20260405T100000Z','DTSTAMP:'+stamp,'SUMMARY:'+title,
 'LOCATION:'+location,'DESCRIPTION:'+note,'END:VEVENT'
].join('\r\n');
const old=calendar(entry('updated','Synthetic trip','Test park'),entry('missing','Old event','Test park'),
 entry('same','Other event','Test park'));
const next=calendar(entry('updated','Synthetic trip','Test park','Place: Test museum\\nPartner: Tester'),
 entry('new','New event','Unknown place'),entry('same','Other event','Test park','','20260402T100000Z'));
const preview=compareCalendars(old,next,name=>['Test park','Test museum'].includes(name));
assert.deepEqual(preview.added.map(row=>row.title),['New event']);
assert.deepEqual(preview.missing.map(row=>row.title),['Old event']);
assert.equal(preview.changed.length,1);
assert.deepEqual(preview.changed[0].addedPlaces,['Test museum']);
assert.deepEqual(preview.changed[0].addedPartners,['Tester']);
assert.deepEqual(preview.unmatched,['Unknown place']);
assert.throws(()=>compareCalendars(old,calendar(),()=>true));

const zone=(id,offset)=>[
 'BEGIN:VTIMEZONE','TZID:'+id,'BEGIN:STANDARD','DTSTART:19700101T000000',
 'TZOFFSETFROM:'+offset,'TZOFFSETTO:'+offset,'END:STANDARD','END:VTIMEZONE',
].join('\r\n');
const zonedEvent=entry('zoned','New year event','Test park')
 .replace('DTSTART:20260405T100000Z','DTSTART;TZID=Test/Shift:20260101T010000');
const unrelated=entry('utc','UTC event','Test park');
const east=calendar(zone('Test/Shift','+0800'),zonedEvent,unrelated);
const west=calendar(zone('Test/Shift','-0500'),zonedEvent,unrelated);
const startInstant=text=>parseCalendarData(text).events[0].startDate.toJSDate().toISOString();
assert.equal(startInstant(east),'2025-12-31T17:00:00.000Z');
assert.equal(startInstant(west),'2026-01-01T06:00:00.000Z');
const zoneDiff=compareCalendars(east,west,()=>true);
assert.deepEqual([zoneDiff.added.length,zoneDiff.changed.length,zoneDiff.missing.length],[0,1,0]);
assert.equal(zoneDiff.changed[0].title,'New year event');
assert.equal(startInstant(east),'2025-12-31T17:00:00.000Z','comparison does not leak the incoming time zone');
assert.equal(compareCalendars(east,east,()=>true).changed.length,0);
const respelledZone=[
 'begin:vtimezone','TZID:Test/Shift','begin:standard','TZOFFSETTO:+0800',
 'TZNAME:Synthetic east','TZOFFSETFROM:+0800','DTSTART:19700101T000000',
 'end:standard','end:vtimezone',
].join('\n');
const equivalent=calendar(unrelated,zonedEvent,zone('Test/Unused','-0500'),respelledZone)
 .replaceAll('\r\n','\n').replace('TZID:Test/Shift','TZID:Test/\n Shift');
assert.equal(compareCalendars(east,equivalent,()=>true).changed.length,0,'folding, property order, labels and unused zones do not change events');
for(const field of ['RDATE','EXDATE']){
 const recurring=unrelated.replace('END:VEVENT',[
  'RRULE:FREQ=DAILY;COUNT=2',field+';TZID=Test/Shift:20260406T100000,20260407T100000','END:VEVENT',
 ].join('\r\n'));
 const before=calendar(zone('Test/Shift','+0800'),recurring);
 const after=calendar(zone('Test/Shift','-0500'),recurring);
 assert.equal(compareCalendars(before,after,()=>true).changed.length,1,field+' counts as a zone reference');
}

// Same-UID duplicate main events are detected before dedupe; the current rule
// keeps the first non-exception main event and the preview matches that rule.
const duplicateMain=calendar(
 'BEGIN:VEVENT\r\nUID:same-main\r\nDTSTART:20260405T100000Z\r\nSUMMARY:First main\r\nLOCATION:Test park\r\nEND:VEVENT',
 'BEGIN:VEVENT\r\nUID:same-main\r\nDTSTART:20260406T100000Z\r\nSUMMARY:Second main\r\nLOCATION:Test park\r\nEND:VEVENT',
);
const duplicateParsed=parseCalendarData(duplicateMain);
assert.equal(duplicateParsed.events.length,1,'same UID keeps one main event');
assert.equal(duplicateParsed.events[0].summary,'First main','current rule keeps the first non-exception main');
const duplicateWarning=duplicateParsed.warnings.find(item=>item.type==='duplicate-uid');
assert.ok(duplicateWarning,'same-UID duplicate main warning is reported');
assert.equal(duplicateWarning.count,2);
assert.equal(duplicateWarning.droppedCount,1);
assert.equal(duplicateWarning.keptTitle,'First main');
const duplicatePreview=compareCalendars('',duplicateMain,()=>true);
assert.equal(duplicatePreview.added.length,1,'preview shows the retained main event only');
assert.equal(duplicatePreview.duplicateUids.length,1);

// Legal RECURRENCE-ID moved/cancelled instances are not duplicate mains; a
// different UID with the same title, start/end and place is only a suspected
// duplicate reminder and both events remain.
const legalRecurrence=calendar(
 'BEGIN:VEVENT\r\nUID:legal-series\r\nDTSTART:20260405T100000Z\r\nDTEND:20260405T110000Z\r\nRRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:Legal series\r\nEND:VEVENT',
 'BEGIN:VEVENT\r\nUID:legal-series\r\nRECURRENCE-ID:20260406T100000Z\r\nDTSTART:20260407T100000Z\r\nDTEND:20260407T110000Z\r\nSUMMARY:Legal series\r\nEND:VEVENT',
 'BEGIN:VEVENT\r\nUID:legal-series\r\nRECURRENCE-ID:20260405T100000Z\r\nSTATUS:CANCELLED\r\nSUMMARY:Legal series\r\nEND:VEVENT',
);
assert.deepEqual(parseCalendarData(legalRecurrence).warnings,[],'legal recurrence exceptions are not reported as duplicates');
const recurrenceWithZone=legalRecurrence
 .replace('DTEND:20260405T110000Z','DTEND;TZID=Test/Shift:20260405T110000')
 .replace('RECURRENCE-ID:20260406T100000Z','RECURRENCE-ID;TZID=Test/Shift:20260406T100000')
 .replace('RECURRENCE-ID:20260405T100000Z','RECURRENCE-ID;TZID=Test/Shift:20260405T100000');
const zonedDiff=compareCalendars(
 recurrenceWithZone.replace('END:VCALENDAR',zone('Test/Shift','+0800')+'\r\nEND:VCALENDAR'),
 recurrenceWithZone.replace('END:VCALENDAR',zone('Test/Shift','-0500')+'\r\nEND:VCALENDAR'),
 ()=>true,
);
assert.deepEqual([zonedDiff.added.length,zonedDiff.changed.length,zonedDiff.missing.length],[0,3,0],
 'end times and recurrence IDs affect the retained main, moved and cancelled rows without changing their identity');
assert.deepEqual(zonedDiff.warnings,[]);
const suspected=calendar(
 entry('suspected-a','Same title','Test park'),
 entry('suspected-b','Same title','Test park'),
);
const suspectedParsed=parseCalendarData(suspected);
assert.equal(suspectedParsed.events.length,2,'suspected duplicates are never auto-merged or deleted');
const suspectedWarning=suspectedParsed.warnings.find(item=>item.type==='suspected-duplicate');
assert.ok(suspectedWarning,'different UIDs with same title/start/end/place are reported');
assert.equal(suspectedWarning.count,2);
assert.deepEqual(suspectedWarning.places,['Test park']);
const suspectedPreview=compareCalendars('',suspected,()=>true);
assert.equal(suspectedPreview.added.length,2);
assert.equal(suspectedPreview.suspectedDuplicates.length,1);

const trip={
 title:'[测试组]合成之旅',start:new Date(2026,3,4,20),end:new Date(2026,3,8,22),
 places:['未知地点','地点甲','地点乙','地点丙','地点丁'],
 note:'Partner：测试同伴\nPlace：未知地点\n【4/5】\nPlace：地点甲；地点乙\nDay 3\nPlace：地点丙\n【4月8日】\nPlace：地点丁；排除地点',
};
assert.ok(isTrip(trip));
assert.equal(tripSelectLabel({...trip,partners:['甲','乙']}),'[测试组]合成之旅 · 2026-04-04 至 04-08');
assert.equal(tripDateRange('2026-09-24','2026-09-27'),'2026-09-24 至 09-27');
assert.equal(tripDateRange('2025-12-31','2026-01-01'),'2025-12-31 至 2026-01-01');
assert.equal(tripShareFilename('北京','2026-09-24','2026-09-27'),'北京_2026-09-24_09-27');
assert.equal(tripShareFilename('北京/天津','2025-12-31','2026-01-01'),'北京_天津_2025-12-31_2026-01-01');
assert.equal(tripShareFilename('北京','2026-09-27','2026-09-27'),'北京_2026-09-27');
assert.equal(tripSelectLabel({...trip,title:'【测试组】合成之旅（跨年）',start:new Date(2025,11,31),end:new Date(2026,0,2,12)}),
 '【测试组】合成之旅（跨年） · 2025-12-31 至 2026-01-02');
assert.deepEqual(tripDetails(trip),{
 start:'2026-04-04',end:'2026-04-08',
 days:[
  {label:'2026-04-05',number:2,places:['地点甲','地点乙']},
  {label:'2026-04-06',number:3,places:['地点丙']},
  {label:'2026-04-08',number:5,places:['地点丁']},
  {label:'日期待确认',number:null,places:['未知地点']},
 ]
});
assert.equal(tripDetails({ ...trip,allDay:true,end:new Date(2026,3,8)}).end,'2026-04-07');
const newYear=tripDetails({
 ...trip,start:new Date(2025,11,31),end:new Date(2026,0,2),
 places:['地点甲','地点乙','地点丙'],
 note:'【12-31】\nPlace：地点甲\n【01-01】\nPlace：地点乙\n【01-02 临时安排】\nPlace：地点丙',
});
assert.deepEqual(newYear.days.map(({label,number})=>[label,number]),[
 ['2025-12-31',1],['2026-01-01',2],['日期待确认',null],
]);
// 日期标题行写成「【9/15】 + 说明文字」时应取括号内日期，忽略 】后的说明
const spacedHeadingTrip={
 title:'合成出差之旅',start:new Date(2025,8,15,12),end:new Date(2025,8,19),
 places:['甲机场','乙机场','丙酒店','丁大厦','戊公园'],
 note:'【9/15】 出差\nPlace：甲机场 乙机场 丙酒店 丁大厦\n【9/17】个人行程\nPlace：戊公园\n【9/18】展示日\nPlace：丁大厦',
};
assert.deepEqual(tripDetails(spacedHeadingTrip).days.map(({label,number})=>[label,number]),[
 ['2025-09-15',1],['2025-09-17',3],['2025-09-18',4],
]);
assert.deepEqual(tripDetails(spacedHeadingTrip).days.map(d=>d.places),[
 ['甲机场','乙机场','丙酒店','丁大厦'],['戊公园'],['丁大厦'],
]);
// 括号内含非日期说明（【9/16 临时安排】）仍归“日期待确认”，不继承前一天
assert.deepEqual(tripDetails({
 ...trip,start:new Date(2025,8,15),end:new Date(2025,8,17),
 places:['地点甲','地点乙'],
 note:'【9/15】\nPlace：地点甲\n【9/16 临时安排】\nPlace：地点乙',
}).days.map(({label,number})=>[label,number]),[['2025-09-15',1],['日期待确认',null]]);
assert.deepEqual(tripDetails({
 ...trip,start:new Date(2026,3,5),end:new Date(2026,3,6),allDay:true,
 places:['地点乙','地点甲'],
}).days,[{label:'2026-04-05',number:1,places:['地点乙','地点甲']}]);
assert.equal(tripDetails({...trip,end:new Date(2026,3,5)}).end,'2026-04-04');

const shortEvent={title:'同日活动',start:new Date(2026,3,5,8),end:new Date(2026,3,5,9),partners:['甲'],places:['地点甲']};
const repeatedTrip={...trip,partners:['甲'],note:'【4/5】\nPlace：地点甲\n【4/6】\nPlace：地点甲；地点丙'};
const events=[shortEvent,{...shortEvent,start:new Date(2026,3,5,10)},repeatedTrip];
const getRows=(split,from=new Date(2026,3,4),to=new Date(2026,3,8,23))=>[...occurrenceDays(events,from,to,split)];
const people=(rows,merge)=>occurrenceCounts(rows,row=>row.event.partners,merge).get('甲');
const places=(rows,merge)=>occurrenceCounts(rows,row=>row.places,merge);
assert.equal(people(getRows(false),false),3);
assert.equal(people(getRows(false),true),2);
assert.equal(people(getRows(true),false),7);
assert.equal(people(getRows(true),true),5);
assert.equal(places(getRows(true),false).get('地点甲'),4);
assert.equal(places(getRows(true),true).get('地点甲'),2);
assert.equal(places(getRows(true),true).get('未知地点'),1);
const tail=getRows(true,new Date(2026,3,6),new Date(2026,3,8,23));
assert.equal(tail.length,3);
assert.equal(people(tail,true),3);
assert.equal(places(tail,true).get('地点甲'),1);
assert.equal(places(tail,true).has('未知地点'),false);

const localDate=(day,hour=0,minute=0)=>new Date(2026,8,day,hour,minute);
const crossDay={start:localDate(4,10,30),end:localDate(6,22),allDay:false};
const show=({day,start,end,allDay})=>[day.getDate(),allDay,start.getHours(),start.getMinutes(),end.getHours(),end.getMinutes()];
const fragments=eventListDays(crossDay,localDate(4),localDate(7));
assert.deepEqual(fragments.map(show),[
 [4,false,10,30,23,59],[5,true,0,0,23,59],[6,false,0,0,22,0],
]);
assert(fragments.every(row=>row.event===crossDay));
assert.deepEqual(eventListDays(crossDay,localDate(5),localDate(5,23,59)).map(row=>row.day.getDate()),[5]);
assert.deepEqual(eventListDays({...crossDay,end:localDate(6)},localDate(4),localDate(7)).map(row=>row.day.getDate()),[4,5]);
assert.deepEqual(eventListDays({start:localDate(4),end:localDate(6),allDay:true},localDate(4),localDate(7))
 .map(({day,allDay})=>[day.getDate(),allDay]),[[4,true],[5,true]]);

// Shared first-day fill rule: places that only come from the LOCATION field or
// 「日期待确认」 are attached to the trip's first day for both the calendar rows
// and the occurrence tally.
const fmtLabel=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
const locationTrip={
 title:'合成首日之旅',start:new Date(2026,3,4),end:new Date(2026,3,7),
 places:['旧地','甲地','乙地'],
 note:'【4/5】\nPlace：甲地\n【4/6】\nPlace：乙地',
};
const locationItinerary=tripItinerary(locationTrip);
assert.deepEqual(tripDayPlaces(locationItinerary,'2026-04-04'),['旧地'],'LOCATION-only place fills the first day');
assert.deepEqual(tripDayPlaces(locationItinerary,'2026-04-05'),['甲地']);
assert.deepEqual(tripDayPlaces(locationItinerary,'2026-04-06'),['乙地']);
assert.deepEqual(tripDayPlaces(locationItinerary,'2026-04-07'),[],'empty day stays empty');
const aliasTrip={...locationTrip,places:['旧地','旧 地','甲地','乙地']};
assert.deepEqual(tripDayPlaces(tripItinerary(aliasTrip),'2026-04-04'),['旧地'],'alias-normalised duplicates collapse to one');
const calendarRows=(from,to)=>eventListDays(locationTrip,from,to)
 .map(row=>({...row,places:tripDayPlaces(locationItinerary,fmtLabel(row.day))}));
const fullRows=calendarRows(new Date(2026,3,4),new Date(2026,3,6,23,59));
assert.deepEqual(fullRows.map(row=>[fmtLabel(row.day),row.places]),[
 ['2026-04-04',['旧地']],['2026-04-05',['甲地']],['2026-04-06',['乙地']],
]);
// A range that starts after the first day must not backfill the LOCATION place.
const tailRows=calendarRows(new Date(2026,3,5),new Date(2026,3,6,23,59));
assert.ok(tailRows.every(row=>!row.places.includes('旧地')),'no first-day fill when the range excludes it');
// matchedDays built from those rows keeps keyword/location filters and the
// unfiltered view on the same place set, so no place silently drops out.
const firstDayMatched=new Map([[locationTrip,fullRows.filter(row=>row.places.includes('旧地'))]]);
const firstDayRows=[...occurrenceDays([locationTrip],new Date(2026,3,4),new Date(2026,3,6,23,59),true,false,firstDayMatched)];
assert.equal(occurrenceCounts(firstDayRows,row=>row.places,false).get('旧地'),1,'the first-day filter still counts the LOCATION place');
const lastDayMatched=new Map([[locationTrip,tailRows.filter(row=>fmtLabel(row.day)==='2026-04-06')]]);
const lastDayRows=[...occurrenceDays([locationTrip],new Date(2026,3,5),new Date(2026,3,6,23,59),true,false,lastDayMatched)];
assert.equal(occurrenceCounts(lastDayRows,row=>row.places,false).has('旧地'),false,'the last-day filter does not backfill the LOCATION place');

// Ordinary multi-day events overlap into the range, anchor once on the first
// in-range day, and contribute every covered day as an active day while places
// and partners count once per occurrence instance.
const multiDay={title:'合成多日会议',start:new Date(2026,0,30,10),end:new Date(2026,1,2,10),places:['甲地','乙地'],partners:['丙','丁']};
const multiRange=[new Date(2026,1,1),new Date(2026,1,2,23,59)];
const multiRows=[...occurrenceDays([multiDay],...multiRange,true)];
assert.deepEqual(multiRows.map(row=>[fmtLabel(new Date(row.day)),row.places]),[
 ['2026-02-01',['甲地','乙地']],['2026-02-02',[]],
],'overlapping ordinary multi-day events cover each in-range day, anchored to the first in-range day');
assert.equal(new Set(multiRows.map(row=>row.event)).size,1,'one occurrence instance counts once');
assert.equal(occurrenceCounts(multiRows,row=>row.places,true).get('甲地'),1,'places count once per occurrence');
assert.equal(occurrenceCounts(multiRows,row=>rowPartners(row),true).get('丙'),1,'partners count once per occurrence');
assert.equal([...occurrenceDays([multiDay],...multiRange,false)].length,2,'the trip split switch does not change ordinary multi-day rows');
const adjacentEnd={...shortEvent,start:new Date(2026,0,30,10),end:new Date(2026,0,31,23,59,59,999)};
const adjacentStart={...shortEvent,start:new Date(2026,1,3,0),end:new Date(2026,1,3,1)};
assert.equal([...occurrenceDays([adjacentEnd],...multiRange,true)].length,0,'an event ending before the range is not pulled in');
assert.equal([...occurrenceDays([adjacentStart],...multiRange,true)].length,0,'an event starting after the range is not pulled in');
const allDayMulti={title:'全天多日',start:new Date(2026,1,1),end:new Date(2026,1,3),allDay:true,places:['甲地'],partners:[]};
assert.deepEqual([...occurrenceDays([allDayMulti],...multiRange,true)].map(row=>fmtLabel(new Date(row.day))),[
 '2026-02-01','2026-02-02',
],'all-day end is exclusive');
const allDayTail={title:'全天跨入',start:new Date(2026,0,31),end:new Date(2026,1,2),allDay:true,places:['甲地'],partners:[]};
assert.deepEqual([...occurrenceDays([allDayTail],...multiRange,true)].map(row=>[fmtLabel(new Date(row.day)),row.places]),[
 ['2026-02-01',['甲地']],
]);
const crossYearOrdinary={title:'跨年普通',start:new Date(2025,11,31,20),end:new Date(2026,0,2,8),places:['甲地'],partners:['丙']};
assert.deepEqual([...occurrenceDays([crossYearOrdinary],new Date(2026,0,1),new Date(2026,0,2,23,59),true)].map(row=>fmtLabel(new Date(row.day))),[
 '2026-01-01','2026-01-02',
],'cross-year ordinary events clip to in-range days');

// Recurring exceptions contribute independent occurrences: cancelled instances
// disappear and a moved instance counts once at its new instant.
const seriesCalendar=['BEGIN:VCALENDAR','VERSION:2.0',
 'BEGIN:VEVENT','UID:series','DTSTART:20260101T100000Z','DTEND:20260101T120000Z','RRULE:FREQ=DAILY;COUNT=3','SUMMARY:重复事件','END:VEVENT',
 'BEGIN:VEVENT','UID:series','RECURRENCE-ID:20260102T100000Z','DTSTART:20260110T100000Z','DTEND:20260110T120000Z','SUMMARY:改期事件','END:VEVENT',
 'BEGIN:VEVENT','UID:series','RECURRENCE-ID:20260103T100000Z','STATUS:CANCELLED','SUMMARY:重复事件','END:VEVENT',
 'END:VCALENDAR'].join('\r\n');
const seriesEvents=parseCalendarData(seriesCalendar).events;
const seriesRows=[...occurrenceDays(expand(seriesEvents,new Date(2026,0,1),new Date(2026,0,12)).events,new Date(2026,0,1),new Date(2026,0,12,23,59),true)];
assert.deepEqual(seriesRows.map(row=>[fmtLabel(new Date(row.day)),row.event.title]).sort(),[
 ['2026-01-01','重复事件'],['2026-01-10','改期事件'],
],'recurring exceptions are independent occurrences without double counting cancelled instances');

// Source-timezone wall dates map trip headings onto displayed local days.
const zonedTrip={title:'纽约之旅',start:new Date(2026,0,1,9),end:new Date(2026,0,2,15),
 places:['机场','时代广场','中央公园'],note:'【12/31】\nPlace：时代广场\n【1/1】\nPlace：中央公园',
 sourceDays:{start:'2025-12-31',end:'2026-01-02'}};
assert.deepEqual(tripDetails(zonedTrip).days,[
 {label:'2026-01-01',number:1,places:['时代广场']},
 {label:'2026-01-02',number:2,places:['中央公园']},
 {label:'日期待确认',number:null,places:['机场']},
],'source-calendar headings map to displayed local days without date-pending places');
const dstTrip={...zonedTrip,start:new Date(2026,2,8,9),end:new Date(2026,2,11,8),
 places:['甲地','乙地'],note:'【3/7】\nPlace：甲地\n【3/8】\nPlace：乙地',
 sourceDays:{start:'2026-03-07',end:'2026-03-10'}};
assert.deepEqual(tripDetails(dstTrip).days.map(day=>day.places),[
 ['甲地'],['乙地'],
],'calendar-day mapping stays stable across a DST transition');
const noZoneTrip={title:'无时区之旅',start:new Date(2026,0,1,9),end:new Date(2026,0,2,15),
 places:['甲地','乙地'],note:'【12/31】\nPlace：甲地\n【1/1】\nPlace：乙地'};
assert.deepEqual(tripDetails(noZoneTrip).days.map(day=>[day.label,day.places]),[
 ['2026-01-01',['乙地']],['日期待确认',['甲地']],
],'without a reliable source zone, out-of-span headings remain pending');
const ambiguousTrip={...zonedTrip,sourceDays:{start:'2024-12-31',end:'2026-01-02'}};
assert.ok(tripDetails(ambiguousTrip).days.some(day=>day.label==='日期待确认'&&day.places.length),'ambiguous multi-year headings remain pending');
const nyCalendar=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:ny-trip',
 'DTSTART;TZID=America/New_York:20251231T200000','DTEND;TZID=America/New_York:20260102T020000',
 'SUMMARY:纽约之旅','DESCRIPTION:【12/31】\\nPlace：时代广场\\n【1/1】\\nPlace：中央公园','LOCATION:机场',
 'END:VEVENT','END:VCALENDAR'].join('\r\n');
const nyEvent=expand(parseCalendarData(nyCalendar).events,new Date(2025,11,25),new Date(2026,0,10)).events[0];
const nyDays=tripDetails(nyEvent).days.filter(day=>day.label!=='日期待确认');
assert.ok(nyDays[0].places.includes('时代广场'),'12/31 heading lands on the first displayed day');
assert.ok(nyDays[1].places.includes('中央公园'),'1/1 heading lands on the second displayed day');
