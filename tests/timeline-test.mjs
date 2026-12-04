import assert from 'node:assert/strict';import {periodCounts,addMatches,barHeights,timelineCountLayout,monthlyColumns,frequencyBuckets,dateConditionGroups,hourGroups,dateBucketGroups,heatmapMonths} from '../lib/timeline.js';const es=[{start:new Date(2020,0,1)},{start:new Date(2020,1,1)},{start:new Date(2021,0,1)}];let rows=addMatches(periodCounts(es,false,2020,2021),[es[0]],false,2020);assert.deepEqual(rows,[{index:2020,total:2,matched:1},{index:2021,total:1,matched:0}]);rows=addMatches(periodCounts(es,true,2020*12,2021*12+11),[es[0]],true,2020*12);assert.equal(rows[0].matched,1);assert.equal(rows[0].total,1);assert.equal(rows[1].matched,0);assert.equal(rows[1].total,1);assert.deepEqual(barHeights(0,0,100),{total:0,matched:0});assert.equal(barHeights(1,1,10000).total,7);assert.equal(barHeights(1,1,10000).matched,7);assert.ok(barHeights(1000,1,1000).matched>82/1000);assert.ok(barHeights(1000,1,1000).matched<=82*.101);console.log('Timeline denominators, highlights and minimum heights: passed');


import {calendarEventYears,parseCalendar} from '../lib/core.js';
const calendarRecords=(...events)=>parseCalendar([
 'BEGIN:VCALENDAR','VERSION:2.0',...events.flatMap((fields,index)=>[
  'BEGIN:VEVENT','UID:bound-'+index,...fields,'END:VEVENT',
 ]),'END:VCALENDAR','',
].join('\r\n'));
const referenceDay=new Date(2026,5,1);
assert.deepEqual(calendarEventYears(calendarRecords(
 ['DTSTART;VALUE=DATE:20180301'],
 ['DTSTART;VALUE=DATE:20201231','DTEND;VALUE=DATE:20210101'],
 ['DTSTART;VALUE=DATE:20291201','STATUS:CANCELLED'],
),referenceDay),[2018,2020]);
assert.deepEqual(calendarEventYears(calendarRecords(
 ['DTSTART;VALUE=DATE:20191231','DTEND;VALUE=DATE:20200102','RRULE:FREQ=YEARLY;COUNT=3'],
),referenceDay),[2019,2022]);
assert.deepEqual(calendarEventYears(calendarRecords(
 ['DTSTART;VALUE=DATE:20200101','RRULE:FREQ=YEARLY'],
),referenceDay),[2020,2026]);

const large=timelineCountLayout(82,53,14);
assert.deepEqual(large,{total:{bottom:85},hit:{bottom:16},dated:{bottom:55}});
assert.deepEqual(timelineCountLayout(82,0,80).hit,{bottom:67,inside:true});
assert.deepEqual(timelineCountLayout(90,40,35).dated,{bottom:51});
const tight=timelineCountLayout(7,7,7);
assert.ok(!tight.dated);
assert.ok(tight.total.bottom-tight.hit.bottom>=12);
assert.deepEqual(timelineCountLayout(70,70,70),{total:{bottom:73},hit:{bottom:57,inside:true}});

const from=new Date(2026,0,1),to=new Date(2027,11,31,23,59);
const february={start:new Date(2026,1,2,12)},sameMonth={start:new Date(2027,1,2,12)};
const overlapping={start:new Date(2025,11,31,12),end:new Date(2026,0,2,12)};
const aggregate=unit=>frequencyBuckets([overlapping,february,sameMonth],[february,sameMonth],[february],unit,from,to);
assert.deepEqual(aggregate('year').map(({total,scoped,matched})=>[total,scoped,matched]),[[1,0,0],[1,1,1],[1,1,0]]);
assert.deepEqual(aggregate('month')[1],{value:2,label:'2',title:'2月',total:2,scoped:2,matched:1});
assert.equal(aggregate('weekday').find(row=>row.title==='周一').matched,1);
assert.deepEqual(aggregate('date')[1],{value:2,label:'2',title:'2日',total:2,scoped:2,matched:1});

const dateConditionLabels=criteria=>dateConditionGroups(criteria).map(group=>group.label);
const facet=(scope,...values)=>values.map(value=>({scope,value:String(value)}));
const span=(from,to)=>Array.from({length:to-from+1},(_,i)=>from+i);
assert.deepEqual(dateConditionLabels([...facet('date',23),...facet('weekday',6,5),...facet('month',7),...facet('year',2012,2014)]),
 ['2012年','2014年','7月','双休日','23日']);
assert.deepEqual(dateConditionLabels([...facet('year',...span(2012,2020),2023),...facet('month',4,5,6),...facet('weekday',1,2,3,4)]),
 ['2012~2020年','2023年','二季度','周二~五']);
assert.deepEqual(dateConditionLabels([...facet('month',12,1,2,3,4,5)]),['1~5月','12月']);
assert.deepEqual(dateConditionLabels([...facet('month',12,1,2,6,7,8),...facet('date',...span(1,10),...span(21,31))]),['夏季','冬季','上旬','下旬']);
const night=hourGroups.find(group=>group.label==='深夜');
assert.deepEqual(dateConditionLabels(facet('hour',...night.hours,...span(5,11),15)),['清晨','上午','15时','深夜']);
assert.deepEqual([...new Set(hourGroups.flatMap(group=>group.hours))].sort((a,b)=>a-b),span(0,23));
const untimed={...overlapping,allDay:true};
const hours=frequencyBuckets([untimed,february],[february],[], 'hour',from,to);
assert.equal(hours.length,24);
assert.equal(hours.reduce((total,row)=>total+row.total,0),1);
assert.equal(hours[12].scoped,1);

assert.deepEqual(dateBucketGroups('month').map(group=>group.label),['一季度','二季度','三季度','四季度']);
assert.deepEqual(dateBucketGroups('weekday')[1].values,[5,6]);
assert.deepEqual(dateBucketGroups('date')[2].values,span(21,31));
assert.deepEqual(dateBucketGroups('year'),[]);

assert.deepEqual(dateConditionGroups(facet('hour',...night.hours)).map(({scope,label,values})=>[scope,label,values]),
 [['hour','深夜',[0,1,2,3,4,22,23]]]);

const monthly=monthlyColumns(53,2025*12+10,2026*12+3);
assert.equal(monthly.columnWidth,50/6);
assert.equal(monthly.yearGap,3);
assert.deepEqual(monthly.groups.map(({year,left,width})=>[year,left,width]),[[2025,0,50/3],[2026,50/3+3,100/3]]);
const dense=monthlyColumns(18,2025*12,2026*12+11);
assert.equal(dense.columnWidth,.75);
assert.equal(dense.yearGap,0);
assert.equal(dense.groups[1].left,9);

const leapMonths=heatmapMonths(2024);
assert.equal(leapMonths[1].days.length,29);
assert.equal(leapMonths[2].days.length,31);
assert.equal(heatmapMonths(2025)[1].days.length,28);
assert.equal(leapMonths[1].days.at(-1),'2024-02-29');
