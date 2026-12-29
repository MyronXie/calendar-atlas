import assert from 'node:assert/strict';
import {compareCalendars} from '../lib/calendar-import.js';
import {eventListDays,isTrip,occurrenceCounts,occurrenceDays,tripDateRange,tripDayPlaces,tripDetails,tripItinerary,tripSelectLabel,tripShareFilename} from '../lib/travel.js';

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
