import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cityKey,drawAnnualMap,drawNationalFootprintMap,drawOverseasFootprintMap,drawShanghaiMap,mapAttribution,layoutMapLabels,shanghaiDistricts,shanghaiCoreDistricts,shanghaiCorePlaces,shanghaiViewDistricts,shanghaiMapPlaces,shanghaiMetroLayers} from '../lib/annual-review.js';
import {formatVisitMonths,formatVisitDay,footprintEntryText,footprintIndexEntries,footprintIndexLayout,annualPalette,annualV3Palette,drawShanghaiLegend,v3DrawShanghaiTopLabels} from '../lib/map-shared.js';
import {containsPoint,gcjToWgs} from '../lib/geo.js';
import {palettes} from '../lib/appearance.js';
import {createMapGeometry} from '../ui/map-geometry.js';
import {annualCompactCalendarHeatmap,annualCompactHeatmap,annualDayHeatmap,annualExtraMemories,annualHeatLevel,annualHeatRange,annualHeatScaleStrength,annualHeatStrength,annualMonthDetail,annualMonthDetails,annualMonthHeatmaps,annualMonthLabel,annualMonthYearHeatmap,annualOverviewRows,annualPeriodHeatmaps,annualPerformanceEvents,annualWeekdayCounts,annualYearMetricValues,annualYearMonthSummary,annualYearSummaries} from '../ui/annual-insights.js';
import {createAnnualCards} from '../ui/annual-cards.js';
import {resolveVisitScopeOptions} from '../ui/place-insights.js';

{
 const a={title:'甲',partners:['林','叶']},b={title:'乙',partners:['林']};
 const rows=[
  {event:a,day:Date.UTC(2024,0,1),places:['公园']},
  {event:b,day:Date.UTC(2024,0,1),places:['公园']},
  {event:a,day:Date.UTC(2024,0,2),places:['公园']},
  {event:{title:'丙'},day:Date.UTC(2025,0,4),places:['车站']},
 ];
 const months=annualMonthDetails(rows,true);
 assert.deepEqual(months.events[0].map(item=>item.title),['甲','乙','丙']);
 assert.equal(months.days[0].length,3);
 assert.deepEqual(months.places[0],['公园','车站']);
 assert.deepEqual(new Set(months.partners[0]),new Set(['林','叶']));
 assert.deepEqual(months.events[1],[]);
 assert.equal(months.events[0][0].event,a,'month events keep their stable event identity for same-title rows');
 assert.deepEqual(annualWeekdayCounts(rows).counts,[1,1,0,0,0,1,0]);
 assert.deepEqual(annualExtraMemories(rows).map(item=>[item.theme,item.label,item.value,item.name]),[
  ['time','最长连续活跃','2天','1月1日–2日'],
  ['time','最活跃月份','2件','1月'],
  ['activity','单日事件之最','2件','1月1日'],
  ['companions','同行人数之最','2位','甲'],
  ['companions','最常同行','2天','林'],
 ]);
 assert.deepEqual(annualExtraMemories(rows.slice(-1)),[]);
}

// Monthly memory compares natural year-months, lists ties, and never invents a peak for uniform or empty periods.
{
 const mk=(title,day)=>({event:{title},day,places:[]});
 const cross=[mk('2023甲',Date.UTC(2023,0,3)),mk('2024甲',Date.UTC(2024,0,5)),mk('2024乙',Date.UTC(2024,0,8))];
 assert.deepEqual(
  annualExtraMemories(cross,true).filter(item=>item.label==='最活跃月份').map(item=>[item.value,item.name]),
  [['2件','2024年1月']],
  'cross-year memory compares natural year-months instead of summing January across years',
 );
 const tied=[mk('一月甲',Date.UTC(2024,0,2)),mk('一月乙',Date.UTC(2024,0,4)),mk('二月甲',Date.UTC(2024,1,6)),mk('二月乙',Date.UTC(2024,1,8))];
 assert.deepEqual(
  annualExtraMemories(tied).filter(item=>item.label==='最活跃月份').map(item=>[item.value,item.name]),
  [['2件','1月、2月']],
  'tied natural months are both listed in chronological order',
 );
 const uniform=Array.from({length:12},(_,month)=>mk('每月'+month,Date.UTC(2024,month,5)));
 assert.deepEqual(annualExtraMemories(uniform),[],'uniform single-event months yield no active-month claim');
 assert.deepEqual(annualExtraMemories([]),[],'empty periods yield no memories');
}

// Monthly overview: standard years always list twelve rows, empty/future
// months stay zero, and cross-year custom ranges keep each year apart while
// reusing the distinct-event, day, place and partner definitions.
{
 const first={title:'跨年',partners:['甲']};
 const second={title:'同月',partners:['甲','乙']};
 const rows=[
  {event:first,day:Date.UTC(2025,11,31),places:['A']},
  {event:second,day:Date.UTC(2026,0,1),places:['A','B']},
  {event:second,day:Date.UTC(2026,0,1),places:['B']},
  {event:second,day:Date.UTC(2026,0,2),places:['B']},
 ];
 const standard=annualOverviewRows(rows,{start:new Date(2026,0,1),end:new Date(2026,11,31,23,59,59),custom:false},false);
 assert.equal(standard.length,12,'standard year keeps all twelve month rows');
 assert.deepEqual(standard.map(row=>row.month),[0,1,2,3,4,5,6,7,8,9,10,11]);
 assert.deepEqual(standard[0],{year:2026,month:0,events:1,days:2,places:2,partners:2});
 assert.deepEqual(standard.slice(1).map(row=>[row.events,row.days,row.places,row.partners]),Array(11).fill([0,0,0,0]),'empty and future months stay zero');
 const cross=annualOverviewRows(rows,{start:new Date(2025,11,15),end:new Date(2026,0,5,23,59,59),custom:true},false);
 assert.deepEqual(cross.map(row=>[row.year,row.month,row.events,row.days,row.places,row.partners]),[
  [2025,11,1,1,1,1],
  [2026,0,1,2,2,2],
 ],'cross-year custom range never merges the same month across years');
 const long=annualOverviewRows(rows,{start:new Date(2025,11,1),end:new Date(2026,11,31,23,59,59),custom:true},false);
 assert.equal(long.length,13);
 assert.deepEqual([long[0].year,long[0].month,long[11].year,long[11].month,long[12].year,long[12].month],[2025,11,2026,10,2026,11]);
 const empty=annualOverviewRows([],{start:new Date(2026,0,1),end:new Date(2026,11,31,23,59,59),custom:false},false);
 assert.equal(empty.length,12);
 assert.ok(empty.every(row=>!row.events&&!row.days&&!row.places&&!row.partners));
}

// Yearly distribution for custom periods: every natural year in the range in
// ascending order, with events anchored once to their earliest in-period day,
// distinct active days, yearly occurrence-counted places and distinct partners.
{
 const cross={title:'跨年',partners:['甲']};
 const sameYear={title:'次年',partners:['乙']};
 const rows=[
  {event:cross,day:Date.UTC(2024,11,31),places:['A','B']},
  {event:cross,day:Date.UTC(2025,0,1),places:['B']},
  {event:sameYear,day:Date.UTC(2025,0,1),places:['B']},
  {event:sameYear,day:Date.UTC(2025,0,2),places:[]},
  {event:{title:'范围外'},day:Date.UTC(2020,0,1),places:['X']},
 ];
 const values=annualYearMetricValues(rows,{start:new Date(2024,11,15),end:new Date(2025,0,5,23,59,59),custom:true},false);
 assert.deepEqual(values.years,[2024,2025]);
 assert.deepEqual(values.events,[1,1],'a cross-year event counts once under its earliest in-period year');
 assert.deepEqual(values.days,[1,2]);
 assert.deepEqual(values.places,[2,1]);
 assert.deepEqual(values.partners,[1,2],'partners are distinct names per natural year');
 const empty=annualYearMetricValues([],{start:new Date(2025,0,1),end:new Date(2025,11,31,23,59,59),custom:true},false);
 assert.deepEqual(empty,{years:[2025],events:[0],days:[0],places:[0],partners:[0]},'empty single-year custom periods keep one zeroed year');
 const long=annualYearMetricValues(rows,{start:new Date(2023,11,1),end:new Date(2025,2,1,23,59,59),custom:true},false);
 assert.deepEqual(long.years,[2023,2024,2025],'custom ranges list each touched natural year in ascending order');
 assert.deepEqual(long.events,[0,1,1]);
}

// Custom monthly summary and year-by-year activity matrix: cross-year same
// month stays separate, partial first/last months clip to the range, leap day
// counts normally, empty periods distinguish zero months from outside months,
// and standard years keep the existing monthly overview unchanged.
{
 const dec24={title:'24年12月',partners:['甲']};
 const jan25={title:'25年1月',partners:['乙']};
 const dec25={title:'25年12月',partners:['甲','乙']};
 const rows=[
  {event:dec24,day:Date.UTC(2024,11,31),places:['A']},
  {event:jan25,day:Date.UTC(2025,0,2),places:['B']},
  {event:dec25,day:Date.UTC(2025,11,5),places:['A']},
  {event:dec25,day:Date.UTC(2025,11,6),places:['A','C']},
  {event:{title:'范围外'},day:Date.UTC(2023,11,31),places:['X']},
 ];
 const crossPeriod={start:new Date(2024,11,1),end:new Date(2025,11,31,23,59,59),custom:true};
 const summary=annualYearMonthSummary(rows,crossPeriod,false);
 const y24=summary.years.find(item=>item.year===2024),y25=summary.years.find(item=>item.year===2025);
 assert.equal(y24.months.length,12,'each touched year keeps twelve month rows');
 assert.equal(y24.months[11].events,1);
 assert.equal(y24.months[11].days,1);
 assert.equal(y25.months[0].events,1,'January 2025 is counted in its own year');
 assert.equal(y25.months[11].events,1,'December 2025 is not merged with December 2024');
 assert.equal(y25.months[11].days,2);
 assert.equal(y25.months[11].places,2);
 assert.equal(y25.months[11].partners,2);
 assert.equal(y24.months[0].outside,true,'months before the range start are outside');
 assert.equal(y25.months[10].zero,true,'in-range months without records stay zero');
 const matrix=annualMonthYearHeatmap(rows,crossPeriod);
 assert.deepEqual(matrix.years.map(year=>year.year),[2024,2025]);
 const cellOf=(year,month)=>matrix.years.find(item=>item.year===year).cells[month];
 assert.equal(cellOf(2024,11).state,'active');
 assert.equal(cellOf(2024,11).count,1);
 assert.equal(cellOf(2025,11).count,2,'same month in different years keeps its own count');
 assert.equal(cellOf(2024,0).state,'outside');
 assert.equal(cellOf(2025,1).state,'zero','in-range months without records stay zero rather than outside');
 const partialPeriod={start:new Date(2024,2,15),end:new Date(2024,4,10,23,59,59),custom:true};
 const partialRows=[
  {event:{title:'三月早'},day:Date.UTC(2024,2,10),places:['A']},
  {event:{title:'三月内'},day:Date.UTC(2024,2,20),places:['A']},
  {event:{title:'五月外'},day:Date.UTC(2024,4,11),places:['A']},
 ];
 const partial=annualYearMonthSummary(partialRows,partialPeriod,false).years[0].months;
 assert.equal(partial[2].clipped,true,'the first partial month is clipped to the range');
 assert.equal(partial[2].events,1,'days before the range start are excluded');
 assert.equal(partial[2].days,1);
 assert.equal(partial[3].zero,true,'a full middle month without records is an in-range zero');
 assert.equal(partial[4].clipped,true);
 assert.equal(partial[4].events,0,'days after the range end are excluded');
 assert.equal(partial[1].outside,true);
 const leapRows=[
  {event:{title:'闰日'},day:Date.UTC(2024,1,29),places:['A']},
  {event:{title:'闰日前'},day:Date.UTC(2024,1,28),places:['A']},
 ];
 const leap=annualYearMonthSummary(leapRows,{start:new Date(2024,1,1),end:new Date(2024,1,29,23,59,59),custom:true},false).years[0].months[1];
 assert.equal(leap.days,2,'leap day February 29 is counted inside the selected year-month');
 assert.equal(leap.clipped,false);
 const leapDetail=annualMonthDetail([{event:{title:'闰日'},day:Date.UTC(2024,1,29),places:['A']}],1,false,2024);
 assert.equal(leapDetail.events.length,1,'year-specific month detail keeps the leap day');
 assert.equal(annualMonthDetail([{event:{title:'次年'},day:Date.UTC(2025,1,1),places:['A']}],1,false,2024).events.length,0);
 const emptyPeriod={start:new Date(2024,0,1),end:new Date(2024,0,31,23,59,59),custom:true};
 const emptyMatrix=annualMonthYearHeatmap([],emptyPeriod);
 assert.equal(emptyMatrix.years.length,1);
 assert.equal(emptyMatrix.years[0].cells[0].state,'zero');
 assert.equal(emptyMatrix.years[0].cells[0].count,0);
 assert.equal(emptyMatrix.years[0].cells[1].state,'outside');
 const standard=annualMonthYearHeatmap(rows,{start:new Date(2025,0,1),end:new Date(2025,11,31,23,59,59),custom:false});
 assert.ok(standard,'standard yearly helper remains callable');
 const yearly=annualYearSummaries(rows,crossPeriod,false);
 assert.deepEqual(yearly.years.map(item=>item.year),[2024,2025]);
 const yearly24=yearly.years.find(item=>item.year===2024),yearly25=yearly.years.find(item=>item.year===2025);
 assert.equal(yearly24.events,1);
 assert.equal(yearly24.places,1);
 assert.equal(yearly24.partners,1);
 assert.deepEqual(yearly24.records.map(item=>item.title),['24年12月']);
 assert.equal(yearly25.events,2,'events anchored in different natural years count separately');
 assert.equal(yearly25.days,3);
 assert.equal(yearly25.places,3,'natural-year places count distinct places across that year');
 assert.equal(yearly25.partners,2);
 assert.deepEqual(yearly25.records.map(item=>[item.title,new Date(item.day).toISOString().slice(0,10)]),[
  ['25年1月','2025-01-02'],
  ['25年12月','2025-12-05'],
 ],'year records stay ordered inside the selected year');
 const yearlyPartial=annualYearSummaries(partialRows,partialPeriod,false).years[0];
 assert.equal(yearlyPartial.events,1,'partial years exclude records outside the selected dates');
 assert.equal(yearlyPartial.days,1);
 assert.deepEqual(yearlyPartial.records.map(item=>item.title),['三月内']);
 const yearlyEmpty=annualYearSummaries([],emptyPeriod,false).years[0];
 assert.equal(yearlyEmpty.year,2024);
 assert.equal(yearlyEmpty.events,0);
 assert.equal(yearlyEmpty.days,0);
 assert.equal(yearlyEmpty.places,0);
 assert.equal(yearlyEmpty.partners,0);
 assert.deepEqual(yearlyEmpty.records,[],'empty periods keep a zero year with no records');
}

// Scope resolution shared by places and partners: the entry's actual range
// wins, equivalent scopes collapse, full-library and current labels stay clear.
{
 const rowsA=[{day:1,event:{title:'A'}}],rowsB=[{day:2,event:{title:'B'}}];
 const resolved=resolveVisitScopeOptions(
  [
   {key:'month',label:'2024 年 1 月',rows:rowsA},
   {key:'period',label:'2024 年',rows:rowsA},
   {key:'all',label:'全库',rows:rowsA},
  ],
  {defaultKey:'month',same:(a,b)=>a.rows===b.rows||JSON.stringify(a.rows)===JSON.stringify(b.rows)},
 );
 assert.equal(resolved.options.length,1,'equivalent month, period and full-library scopes collapse');
 assert.equal(resolved.options[0].label,'2024 年 1 月');
 assert.equal(resolved.activeKey,'month','the entry date stays the active scope');
 const distinct=resolveVisitScopeOptions(
  [
   {key:'month',label:'2024 年 1 月',rows:rowsA},
   {key:'period',label:'2024 年',rows:rowsA.concat(rowsB)},
   {key:'all',label:'全库',rows:rowsA.concat(rowsB)},
  ],
  {defaultKey:'month',same:(a,b)=>JSON.stringify(a.rows)===JSON.stringify(b.rows)},
 );
 assert.deepEqual(distinct.options.map(option=>option.label),['2024 年 1 月','2024 年'],'period and all-library collapse but month stays distinct');
 assert.equal(distinct.activeKey,'month');
 assert.equal(distinct.options.some(option=>option.label==='全库'),false,'equivalent full-library scope is removed');
}

// Full-year annual heatmap: continuous months, distinct activity per day,
// leap day, out-of-range days and future days remain distinguishable.
{
 const a={title:'甲'},b={title:'乙'},c={title:'丙'};
 const rows=[
  {event:a,day:Date.UTC(2024,0,1),places:[]},
  {event:a,day:Date.UTC(2024,0,1),places:[]},
  {event:b,day:Date.UTC(2024,0,1),places:[]},
  {event:c,day:Date.UTC(2024,1,29),places:[]},
 ];
 const year={start:new Date(2024,0,1),end:new Date(2024,11,31,23,59,59),custom:false};
 const charts=annualPeriodHeatmaps(rows,year,new Date(2024,0,15));
 assert.equal(charts.length,12);
 assert.equal(charts[0].month,0);
 assert.equal(charts[0].cells[0].count,2,'same event on one day counts once');
 assert.equal(charts[0].cells[0].level,1,'period maximum normalizes to the deepest shade');
 assert.equal(charts[0].cells[0].intensity,1);
 assert.equal(charts[0].cells[0].future,false);
 assert.equal(charts[0].cells[15].future,true,'future days stay marked');
 assert.equal(charts[0].cells[15].count,0);
 assert.equal(charts[0].cells[15].level,0);
 assert.equal(charts[0].cells[15].intensity,0);
 assert.equal(charts[1].cells[28].day,29,'leap day stays on the calendar');
 assert.equal(charts[1].cells[28].future,true);
 const past=annualPeriodHeatmaps(rows,year,new Date(2024,11,31));
 assert.equal(past[1].cells[28].count,1);
 assert.equal(past[1].cells[28].future,false);
 assert.equal(past[1].cells[28].level,0,'minimum positive counts sit at the low end of the shared scale');
 assert.equal(past[1].cells[28].strength,30,'minimum positive days remain visibly shaded');
 assert.equal(past[0].minCount,1,'every month shares the period minimum');
 assert.equal(past[0].maxCount,2,'every month shares the period maximum');
 const custom=annualPeriodHeatmaps(rows,{start:new Date(2023,11,31),end:new Date(2024,0,1,23,59,59),custom:true},new Date(2024,11,31));
 assert.deepEqual(custom.map(chart=>[chart.year,chart.month]),[[2023,11],[2024,0]]);
 assert.equal(custom[0].cells[30].inRange,true);
 assert.equal(custom[0].cells[0].inRange,false);
 assert.equal(custom[0].cells[0].future,false);
}

// Compact year heatmap: Monday-first weeks are columns and weekdays rows,
// with distinct counts per day, leap day, future days and cross-year ranges.
{
 const a={title:'甲'},b={title:'乙'},c={title:'丙'};
 const rows=[
  {event:a,day:Date.UTC(2024,0,1),places:[]},
  {event:a,day:Date.UTC(2024,0,1),places:[]},
  {event:b,day:Date.UTC(2024,0,1),places:[]},
  {event:c,day:Date.UTC(2024,1,29),places:[]},
 ];
 const year={start:new Date(2024,0,1),end:new Date(2024,11,31,23,59,59),custom:false};
 const compact=annualCompactHeatmap(rows,year,new Date(2024,0,15));
 assert.ok(compact.weeks.length>=53);
 assert.equal(compact.weeks[0][0].date,'2024-01-01');
 assert.equal(compact.weeks[0][0].count,2);
 assert.equal(compact.weeks[0][0].future,false);
 assert.ok(compact.weeks.flat().every(day=>!day||day.dayNum>=1));
 const leap=compact.days.find(day=>day.date==='2024-02-29');
 assert.ok(leap&&leap.future,'leap day stays visible and marked future against a January today');
 const past=annualCompactHeatmap(rows,year,new Date(2024,11,31));
 assert.equal(past.days.find(day=>day.date==='2024-02-29').count,1);
 assert.equal(past.days.find(day=>day.date==='2024-02-29').future,false);
 const cross=annualCompactHeatmap(rows,{start:new Date(2023,11,31),end:new Date(2024,0,1),custom:true},new Date(2024,11,31));
 assert.deepEqual(cross.days.map(day=>day.date),['2023-12-31','2024-01-01']);
 assert.equal(cross.days[0].count,0);
 assert.equal(cross.days[1].count,2);
 const calendar=annualCompactCalendarHeatmap(rows,{start:new Date(2023,11,31),end:new Date(2024,0,1),custom:true},new Date(2024,11,31));
 assert.ok(calendar.days.some(day=>!day.inRange),'custom ranges keep touched-month outside days visible');
 assert.ok(calendar.days.filter(day=>!day.inRange).every(day=>day.count===0&&day.intensity===0));
 assert.equal(calendar.days.find(day=>day.date==='2023-12-31').inRange,true);
 assert.equal(calendar.days.find(day=>day.date==='2024-01-01').count,2);
 assert.equal(calendar.maxCount,2);
 assert.ok(calendar.weeks.flat().filter(Boolean).some(day=>!day.inRange));
 assert.deepEqual(annualMonthLabel(2012,8,true),{text:'2012年9月',title:'2012年9月'},'multi-year half-year starts use a four-digit year and month');
 assert.deepEqual(annualMonthLabel(2005,0,true),{text:'2005年1月',title:'2005年1月'},'older years keep four digits');
 assert.deepEqual(annualMonthLabel(2024,0,false),{text:'1月',title:'2024年1月'},'single-year month labels omit the year but keep a full hover date');
}

// Range clipping changes the visible columns, but keeps calendar week numbers.
{
 const now=new Date(2025,11,31);
 const rows=[15,7,8,9].flatMap((count,i)=>Array.from({length:count},()=>({
  event:{},day:Date.UTC(2024,6,29+i),places:[],
 })));
 const range=annualCompactHeatmap(rows,{start:new Date(2024,6,30),end:new Date(2024,7,1),custom:true},now);
 assert.equal(range.maxCount,9);
 assert.equal(range.minCount,7);
 assert.deepEqual(range.days.map(day=>day.intensity),[0,0.5,1]);
 const [a,b,c]=range.days.map(day=>day.strength);
 assert.ok(a<b&&b<c);
 assert.equal(a,30);
 assert.equal(b,65);
 assert.equal(c,100);
 const full=annualCompactHeatmap(rows,{start:new Date(2024,0,1),end:new Date(2024,11,31),custom:false},now);
 assert.equal(full.maxCount,15);
 assert.equal(full.weeks[30][1].date,'2024-07-30');
 assert.equal(range.weeks[0][1].weekNumber,31);
 assert.equal(range.weeks[0][1].weekNumber,full.weeks[30][1].weekNumber);
 assert.equal(full.weeks[8][3].date,'2024-02-29');
 assert.equal(full.weeks[8][3].weekNumber,9);
 const cross=annualCompactHeatmap(rows,{start:new Date(2024,11,31),end:new Date(2025,0,6),custom:true},now);
 assert.deepEqual(cross.days.map(day=>day.weekNumber),[53,1,1,1,1,1,2]);
}

// Shared min/max colour scale for day heatmaps across the selected period.
{
 const event=(name)=>({title:name});
 const a=event('甲'),b=event('乙'),c=event('丙'),d=event('丁');
 const rows=[
  {event:a,day:Date.UTC(2024,0,1)},
  {event:b,day:Date.UTC(2024,0,1)},
  {event:a,day:Date.UTC(2024,1,1)},
  {event:a,day:Date.UTC(2024,2,1)},
  {event:b,day:Date.UTC(2024,2,1)},
  {event:c,day:Date.UTC(2024,2,1)},
  {event:d,day:Date.UTC(2024,2,2)},
 ];
 const year={start:new Date(2024,0,1),end:new Date(2024,11,31,23,59,59),custom:false};
 const january=annualMonthHeatmaps(rows,0,year)[0];
 const february=annualMonthHeatmaps(rows,1,year)[0];
 const march=annualMonthHeatmaps(rows,2,year)[0];
 assert.deepEqual({min:january.minCount,max:january.maxCount},{min:1,max:3},'all months share the period day-count range');
 assert.equal(january.cells[0].strength,65,'middle count maps between the shared minimum and maximum');
 assert.equal(february.cells[0].strength,march.cells[1].strength,'equal day counts in different months share one colour');
 assert.equal(march.cells[0].strength,100,'period maximum reaches the deepest shade');
 assert.equal(march.cells[1].strength,30,'period minimum reaches the lightest active shade');
 const empty=annualMonthHeatmaps([],0,year);
 assert.equal(empty[0].cells.every(cell=>cell.level===0&&cell.strength===0),true,'empty periods stay unshaded without NaN');
 const sameDay={start:new Date(2024,0,1),end:new Date(2024,0,1,23,59,59),custom:true};
 const equal=annualMonthHeatmaps(rows,0,sameDay)[0];
 assert.equal(equal.cells[0].level,1);
 assert.equal(equal.cells[0].strength,100,'equal positive counts use one consistent strongest shade');
}

// Performance list uses existing explicit activity labels, keeps each event
// once at its earliest valid day, and drops generic non-performance activities.
{
 const lookups={
  '通用剧场':{location:'通用剧场',type:'art',labels:'演出场馆'},
 };
 const event=(title,places=[])=>({title,places,partners:[]});
 const musical=event('音乐剧《猫》');
 const rows=[
  {event:musical,day:Date.UTC(2024,4,2),places:[]},
  {event:musical,day:Date.UTC(2024,4,3),places:[]},
  {event:event('周末演唱会'),day:Date.UTC(2024,8,10),places:[]},
  {event:event('开放麦'),day:Date.UTC(2024,5,1),places:[]},
  {event:event('经典话剧'),day:Date.UTC(2024,3,10),places:[]},
  {event:event('开放日',['通用剧场']),day:Date.UTC(2024,2,5),places:['通用剧场']},
  {event:event('看电影'),day:Date.UTC(2024,1,1),places:[]},
 ];
 const events=annualPerformanceEvents(rows,(name)=>lookups[name],false);
 assert.deepEqual(events.map(item=>[item.label,item.event.title,item.dateText,item.source]),[
  ['现场演出','开放日','3月5日','地点类型'],
  ['话剧','经典话剧','4月10日','事件标题'],
  ['音乐剧','音乐剧《猫》','5月2日','事件标题'],
  ['脱口秀','开放麦','6月1日','事件标题'],
  ['现场音乐','周末演唱会','9月10日','事件标题'],
 ]);
 assert.equal(events.filter(item=>item.event.title==='音乐剧《猫》').length,1,'multi-day event appears once');
 assert.equal(annualPerformanceEvents(rows,(name)=>lookups[name],true)[1].dateText,'2024年4月10日');
}

// Calendar heatmap: Monday-first offset, distinct events per day, out-of-range
// days kept on the grid, and separate calendars for two years sharing a month.
{
 const event={title:'活动',partners:[]};
 const rows=[
  {event,day:Date.UTC(2026,0,1),places:[]},
  {event,day:Date.UTC(2026,0,1),places:[]},
  {event,day:Date.UTC(2026,0,2),places:[]},
  {event:{title:'第二件'},day:Date.UTC(2026,0,2),places:[]},
  {event,day:Date.UTC(2026,0,25),places:[]},
 ];
 const year={start:new Date(2026,0,1),end:new Date(2026,11,31,23,59,59),custom:false};
 const [jan]=annualMonthHeatmaps(rows,0,year);
 assert.equal(jan.year,2026);
 assert.equal(jan.month,0);
 assert.equal(jan.offset,3,'2026-01-01 is a Thursday, three blanks before Monday');
 assert.equal(jan.cells.length,31);
 assert.deepEqual([jan.cells[0].count,jan.cells[0].level,jan.cells[0].inRange],[1,0,true]);
 assert.deepEqual([jan.cells[1].count,jan.cells[1].level],[2,1]);
 assert.deepEqual([jan.cells[2].count,jan.cells[2].level],[0,0]);
 assert.ok(jan.cells.every(cell=>cell.inRange));
 const partial={start:new Date(2026,0,10),end:new Date(2026,0,20,23,59,59),custom:true};
 const [windowed]=annualMonthHeatmaps(rows,0,partial);
 assert.equal(windowed.cells.filter(cell=>cell.inRange).length,11);
 assert.equal(windowed.cells[8].inRange,false,'days before the custom range stay visible as out-of-range');
 assert.equal(windowed.cells[20].inRange,false,'days after the custom range stay visible as out-of-range');
 assert.equal(windowed.cells[24].count,0,'out-of-range rows are not counted');
 const twoYears={start:new Date(2025,0,1),end:new Date(2026,11,31,23,59,59),custom:true};
 const both=annualMonthHeatmaps(rows,0,twoYears);
 assert.deepEqual(both.map(chart=>chart.year),[2025,2026]);
 const outside={start:new Date(2026,2,1),end:new Date(2026,3,30,23,59,59),custom:true};
 assert.deepEqual(annualMonthHeatmaps(rows,0,outside),[]);
 const levels=[1,2,3,4,6,7].map(count=>annualHeatLevel(count,7));
 assert.ok(levels.every((level,index)=>index===0||level>levels[index-1]),'every count advances continuously');
 assert.equal(annualHeatLevel(0,7),0);
 assert.equal(annualHeatLevel(7,7),1);
 const strengths=[1,2,3,4,6,7].map(count=>annualHeatStrength(annualHeatLevel(count,7)));
 assert.equal(new Set(strengths).size,6,'each count gets a distinct shade');
 assert.ok(strengths.every((value,index)=>index===0||value>strengths[index-1]));
 assert.equal(annualHeatStrength(0),0,'zero stays unshaded');
 assert.ok(strengths[0]>=30,'one active day is clearly darker than the zero state');
 const directRange=annualHeatRange(rows,{start:new Date(2026,0,1),end:new Date(2026,0,31),custom:false});
 const directStrengths=[0,1,2,4,8].map(count=>annualHeatScaleStrength(count,{min:1,max:8}));
 assert.equal(directStrengths[0],0,'zero count maps to the separate zero fill');
 assert.ok(directStrengths.slice(1).every(value=>value>=30));
 assert.ok(directStrengths.slice(1).every((value,index,list)=>index===0||value>list[index-1]),'positive counts advance monotonically');
 assert.ok(directRange.max>=1);
 assert.equal(annualHeatLevel(3,3),1,'a maximum below seven still reaches the deepest shade');
 assert.equal(annualHeatLevel(1,7),levels[0]);
 assert.equal(annualDayHeatmap(rows,2026,0,Date.UTC(2026,0,1),Date.UTC(2026,0,31)).total,31);
}

const rings=[[[0,0],[6,0],[6,6],[0,6],[0,0]],[[2,2],[2,4],[4,4],[4,2],[2,2]]];
const polygon={geometry:{type:'Polygon',coordinates:rings}};
const geometry=createMapGeometry({getChina:()=>null,getCityBoundaries:()=>null});
const anchor=geometry.labelPoint(polygon);
assert.ok(containsPoint([rings],anchor[1],anchor[0]),'label belongs to the polygon, outside its hole');
assert.equal(geometry.labelPoint(polygon),anchor,'label point is cached by feature');


const markerObstacle = {left:66,right:94,top:34,bottom:66};
const closeLabels = layoutMapLabels([
 {name:'preferred',x:64,y:50,w:30,h:16,candidates:[[82,50],[37,50]]},
 {name:'lower priority',x:64,y:50,w:30,h:16,candidates:[[37,50]]},
],{x:0,y:0,width:150,height:100},{obstacles:[markerObstacle]});
assert.deepEqual(closeLabels.map(label=>[label.name,label.x]),[['preferred',37]]);

const {feature}=await import('../vendor/topojson-client.mjs');
const loadMap = async name => {
 const file=name==='city-boundaries'?'city-boundaries.topo.json':name==='china'?'china.topo.json':name+'.json';
 const data=JSON.parse(await readFile(new URL('../data/' + file,import.meta.url),'utf8'));
 return data.type==='Topology'?feature(data,data.objects.boundaries||data.objects.china):data;
};
const [provinces,boundaries,landmarks] = await Promise.all(['china','city-boundaries','shanghai-landmarks'].map(loadMap));
assert.ok(containsPoint(landmarks.waterAreas,121.43344,31.25018),'苏州河内的已知点');
assert.ok(!containsPoint(landmarks.waterAreas,121.43344,31.25118),'苏州河旁的陆地点');
const sharedMetro=shanghaiMetroLayers(landmarks).filter(f=>f.shared);
assert.deepEqual(sharedMetro.map(f=>[f.color,f.dashArray]),[['#FFD100',undefined],['#5F259F',[6,6]]]);
assert.deepEqual(sharedMetro[0].lines,sharedMetro[1].lines);
assert.equal(sharedMetro[0].lines.length,1);
const airportLine=landmarks.metro.find(line=>line.ref==='市域机场线');
assert.equal(airportLine.name,'机场联络线');
assert.equal(airportLine.lines.length,1);
assert.ok(airportLine.lines.some(line=>line.some(([lon,lat])=>lon<121.33&&lat>31.19)));
assert.ok(airportLine.lines.some(line=>line.some(([lon])=>lon>121.79)));
const jinshan=shanghaiMetroLayers(landmarks).filter(line=>line.name==='金山铁路');
assert.deepEqual(jinshan.map(line=>[line.color,line.dashArray]),[['#fff',undefined],['#252525',[6,6]]]);
assert.equal(jinshan[0].lines.length,1);
assert.equal(new Set(landmarks.stations.map(station=>station.name)).size,landmarks.stations.length);
assert.deepEqual(landmarks.stations.find(station=>station.name==='上海南站').platforms.map(p=>p.ref),['1','3','15','金山铁路']);
assert.equal(landmarks.stations.filter(station=>station.platforms.some(p=>p.ref==='金山铁路')).length,9);
for(const [name,crossing] of [['南浦大桥','bridge'],['杨浦大桥','bridge'],['军工路隧道','tunnel'],['上中路隧道','tunnel']]){
  const feature=landmarks.features.find(f=>f.name===name);
  assert.equal(feature?.crossing,crossing,name);
  assert.ok(feature.lines.some(line=>line.slice(1).some(([lon,lat],i)=>{
    const [prevLon,prevLat]=line[i];
    return containsPoint(landmarks.waterAreas,(lon+prevLon)/2,(lat+prevLat)/2);
  })),name+' crosses mapped water');
}
const palette = palettes.green;

function recordingCanvas() {
 const canvas = {images:[],texts:[],strokeTexts:[],rects:[],strokes:[],widths:[],alphas:[],fills:[],gradients:[],order:[],pathCount:0,arcs:[],clips:[],pathRects:[],clipPaths:[],getContext:()=>ctx};
  const ctx = {
    globalAlpha:1,
    scale(){},
    beginPath(){canvas.pathRects=[];}, moveTo(){canvas.pathCount++;}, lineTo(){}, closePath(){}, fill(){canvas.fills.push(this.fillStyle);canvas.order.push({type:'fill',color:this.fillStyle});},
    stroke(){canvas.strokes.push(this.strokeStyle);canvas.widths.push(this.lineWidth);canvas.alphas.push(this.globalAlpha??1);canvas.order.push({type:'stroke',color:this.strokeStyle,width:this.lineWidth});},
    strokeText(text,x,y){canvas.strokeTexts.push({text:String(text),x,y,font:this.font,color:this.strokeStyle,width:this.lineWidth});},
    strokeRect(){}, arc(x,y,r){canvas.arcs.push({x,y,r});}, rect(x,y,width,height){canvas.pathRects.push({x,y,width,height});}, setLineDash(){}, clip(rule){canvas.clips.push(rule);canvas.clipPaths.push({rule,rects:[...canvas.pathRects]});}, save(){}, restore(){},
  fillRect(x,y,width,height){canvas.rects.push({color:this.fillStyle,x,y,width,height});},
  createRadialGradient(){
   const gradient={stops:[],addColorStop(offset,color){this.stops.push([offset,color]);}};
   canvas.gradients.push(gradient);
   return gradient;
  },
    measureText(text){return {width:String(text).length * 12};},
    fillText(text,x,y){canvas.texts.push({text,x,y,font:this.font,color:this.fillStyle,align:this.textAlign});canvas.order.push({type:'text',text:String(text),font:this.font,color:this.fillStyle});},
    drawImage(image,...args){
      if(args.length>=8){
        const [sx,sy,sw,sh,x,y,width,height]=args;
        canvas.images.push({image,sx,sy,sw,sh,x,y,width,height});
      }else{
        const [x,y,width,height]=args;
        canvas.images.push({image,x,y,width,height});
      }
    },
  };
  return canvas;
}

const boxAnchor=(x,y,box)=>({
 x:Math.max(box.left,Math.min(box.right,x)),
 y:Math.max(box.top,Math.min(box.bottom,y)),
});
const glyphDistance=(point,glyphs)=>Math.min(...glyphs.map(glyph=>Math.hypot(
 Math.max(glyph.left-point.x,0,point.x-glyph.right),
 Math.max(glyph.top-point.y,0,point.y-glyph.bottom),
)));
const segmentHitsRect=(x1,y1,x2,y2,rect)=>{
 const dx=x2-x1,dy=y2-y1;
 let t0=0,t1=1;
 for(const [p,q] of [[-dx,x1-rect.left],[dx,rect.right-x1],[-dy,y1-rect.top],[dy,rect.bottom-y1]]){
  if(p===0){if(q<0)return false;continue;}
  const t=q/p;
  if(p<0){if(t>t1)return false;if(t>t0)t0=t;}
  else{if(t<t0)return false;if(t<t1)t1=t;}
 }
 return t0<t1;
};
function assertLeaderHitsTextBoundary(label, gap) {
 const {box,x,y,leaderEnd,glyphBoxes}=label;
 assert.ok(leaderEnd&&leaderEnd.x>=box.left&&leaderEnd.x<=box.right&&leaderEnd.y>=box.top&&leaderEnd.y<=box.bottom,
  'leader stays inside the label box: '+label.name);
 const glyphs=glyphBoxes||[];
 assert.ok(glyphs.length>0,'label exposes its laid-out glyph boxes: '+label.name);
 assert.ok(glyphDistance(leaderEnd,glyphs)<=Math.hypot(gap,gap)+0.01,
  'leader stops beside the laid-out glyph edge with a small gap: '+label.name);
 const edge=boxAnchor(x,y,box);
 assert.ok(Math.hypot(leaderEnd.x-edge.x,leaderEnd.y-edge.y)>0.25,
  'leader targets text instead of the outer collision/click box: '+label.name);
 for(const glyph of glyphs){
  assert.ok(!segmentHitsRect(x,y,leaderEnd.x,leaderEnd.y,glyph),
   'leader never crosses its own glyph box: '+label.name);
 }
}

const nationalMap = recordingCanvas();
const cityNames=['上海市','北京市','天津市'];
drawAnnualMap(nationalMap,provinces,boundaries,{
  provinces:new Set([...cityNames,'湖北省','云南省']),
  cities:new Set([...cityNames.map(name=>cityKey(name,name)),cityKey('湖北省','神农架林区'),cityKey('云南省','西双版纳傣族自治州')]),
  cityPoints:new Map()
},palette);
const nationalNames=nationalMap.texts.map(({text})=>text);
for(const name of ['北京','天津','上海','神农架','西双版纳'])assert.ok(nationalNames.includes(name),name);
assert.ok(!nationalNames.some(name=>/市$|林区$|自治州$/.test(name)));
const nationalWithoutSouthChinaSea=recordingCanvas();
drawAnnualMap(nationalWithoutSouthChinaSea,provinces,boundaries,{
  provinces:new Set([...cityNames,'湖北省','云南省']),
  cities:new Set([...cityNames.map(name=>cityKey(name,name)),cityKey('湖北省','神农架林区'),cityKey('云南省','西双版纳傣族自治州')]),
  cityPoints:new Map()
},palette,false);
assert.ok(nationalWithoutSouthChinaSea.pathCount<nationalMap.pathCount);
const seaVisits={provinces:new Set(),cities:new Set(),cityPoints:new Map([
  ['海南省|西沙',{lon:112.34,lat:16.83}],['广东省|东沙',{lon:116.72,lat:20.7}],
  ['海南省|海口',{lon:110.3,lat:20.01}]
])};
const seaOn=recordingCanvas(),seaOff=recordingCanvas();
drawAnnualMap(seaOn,provinces,boundaries,seaVisits,palette,true);
drawAnnualMap(seaOff,provinces,boundaries,seaVisits,palette,false);
assert.deepEqual(seaOn.texts.map(t=>t.text),['西沙','东沙','海口']);
assert.deepEqual(seaOff.texts.map(t=>t.text),['海口']);
const visits={provinces:new Set(['上海市']),cities:new Set([cityKey('上海市','上海市')]),cityPoints:new Map()};
const crop=recordingCanvas(),full=recordingCanvas();
drawAnnualMap(full,provinces,boundaries,visits,palette,true,false);
drawAnnualMap(crop,provinces,boundaries,visits,palette,true,true);
assert.deepEqual(crop.texts.map(t=>t.text),['上海']);
assert.equal(crop.pathCount,full.pathCount);
assert.ok(crop.fills.includes(palette.soft));
assert.notDeepEqual(crop.texts,full.texts);
const emptyCrop=recordingCanvas(),emptyFull=recordingCanvas();
const emptyVisits={provinces:new Set(),cities:new Set(),cityPoints:new Map()};
drawAnnualMap(emptyCrop,provinces,boundaries,emptyVisits,palette,true,true);
drawAnnualMap(emptyFull,provinces,boundaries,emptyVisits,palette,true,false);
assert.equal(emptyCrop.pathCount,emptyFull.pathCount);
const shanghaiMap = recordingCanvas();
const chongming=shanghaiDistricts(boundaries).find(f=>f.properties.adcode===310151);
const [lon,lat]=chongming.properties.center;
const [wgsLat,wgsLon]=gcjToWgs(lat,lon);
const places = [
  {name:'中心点位',lon:121.475,lat:31.229},
  {name:'外围点位',lon:121.210,lat:31.389},
  {name:'崇明点位',lon:wgsLon,lat:wgsLat},
  {name:'环外点位',lon:121.375,lat:31.229},
];
const dots = drawShanghaiMap(shanghaiMap,boundaries,landmarks,places);
assert.equal(dots.filter(p=>p.name==='中心点位').length,2);
assert.equal(dots.filter(p=>p.name==='外围点位').length,1);
assert.ok(dots.every(({x,y})=>x>0&&x<shanghaiMap.width&&y>0&&y<shanghaiMap.height));
const clusteredShanghai=recordingCanvas();
const clusters=drawShanghaiMap(clusteredShanghai,boundaries,landmarks,[
 ...places.map((point,index)=>({...point,count:12-index})),
 {name:'高分点位',lon:121.45,lat:31.25,count:8},
 {name:'附近甲',lon:121.4752,lat:31.2292,count:1},
 {name:'附近乙',lon:121.4754,lat:31.2294,count:1},
],{aggregate:true});
assert.ok(clusters.some(marker=>marker.names?.includes('附近甲')&&marker.names.includes('附近乙')));
assert.ok(clusters.some(marker=>marker.name==='中心点位'),'view top places stay unclustered');
assert.ok(clusters.some(marker=>marker.name==='外围点位'));
assert.ok(clusteredShanghai.texts.some(({text})=>text==='2'));
const stackedShanghai=recordingCanvas();
const stackedDots=drawShanghaiMap(stackedShanghai,boundaries,landmarks,places,{stacked:true});
assert.ok(stackedShanghai.height>stackedShanghai.width);
const stackedCenter=stackedDots.filter(p=>p.name==='中心点位');
assert.equal(stackedCenter.length,2);
assert.ok(stackedCenter[0].y<stackedShanghai.height/2&&stackedCenter[1].y>stackedShanghai.height/2);
assert.ok(stackedShanghai.texts.some(({font})=>font.includes('20px')),'stacked Shanghai district labels shrink slightly');
const shanghaiDistrictText=stackedShanghai.texts.filter(({text})=>['崇明','静安','浦东'].includes(text));
assert.ok(shanghaiDistrictText.length>=3&&shanghaiDistrictText.every(({font})=>!/2[1-9]px/.test(font)),'Shanghai district names keep the smaller size');
assert.ok(shanghaiDistrictText.every(({color})=>color===palette.muted),'Shanghai district names use the lighter muted colour');
const shanghaiPlaceText=stackedShanghai.texts.find(({text})=>text==='中心点位');
if(shanghaiPlaceText)assert.notEqual(shanghaiPlaceText.color,palette.muted,'place labels stay readable against lighter district names');
assert.ok(shanghaiMap.rects.some(r=>r.color===palette.canvas));
assert.ok(shanghaiMap.fills.includes(palette.soft));
assert.ok(shanghaiMap.fills.includes('#a7bdcc'));
const shanghaiNames=shanghaiMap.texts.map(({text})=>text);
for(const name of ['崇明','静安','浦东'])assert.ok(shanghaiNames.includes(name),name);
for(const hidden of ['全市','中心城区','黄浦江','苏州河','南北高架','延安高架','世纪大道'])assert.ok(!shanghaiNames.includes(hidden),hidden);
assert.ok(!shanghaiNames.some(name=>name.endsWith('区')&&name!=='中心城区'));
assert.ok(shanghaiMap.strokes.includes('#a1a1a1'));
assert.equal(landmarks.metro.length,22);
for(const {color,lines,sharedLines} of landmarks.metro){
  assert.match(color,/^#[0-9a-f]{6}$/i);
  assert.ok(lines.length||sharedLines.length);
  assert.ok(shanghaiMap.strokes.includes(color),color);
}
assert.ok(shanghaiMap.fills.includes(palette.accent));
assert.ok(shanghaiMap.strokes.some((color,i)=>color===landmarks.metro[0].color&&shanghaiMap.widths[i]===2));
const mainlandPlaces=shanghaiMapPlaces(boundaries,places,false);
assert.ok(!mainlandPlaces.some(p=>p.name==='崇明点位'));
const shanghaiWithoutChongming=recordingCanvas();
drawShanghaiMap(shanghaiWithoutChongming,boundaries,landmarks,mainlandPlaces,{includeChongming:false});
assert.ok(!shanghaiWithoutChongming.texts.some(t=>t.text==='崇明'));
const shanghaiInnerRing=recordingCanvas();
const innerDots=drawShanghaiMap(shanghaiInnerRing,boundaries,landmarks,places,{
  innerRing:true,topPlaces:new Set(['中心点位']),palette:palettes.purple,
});
assert.equal(dots.filter(p=>p.name==='环外点位').length,2);
assert.equal(innerDots.filter(p=>p.name==='环外点位').length,1);
assert.equal(innerDots.filter(p=>p.name==='中心点位').length,2);
assert.ok(shanghaiInnerRing.fills.includes(palettes.purple.highlight));
assert.ok(shanghaiInnerRing.fills.includes(palettes.purple.accent));
assert.ok(shanghaiInnerRing.texts.some(t=>t.text==='中心点位'),'visible top place label is drawn on the page map');
const clusteredDots=drawShanghaiMap(recordingCanvas(),boundaries,landmarks,[
 ...places.map((point,index)=>({...point,count:12-index})),
 {name:'高分点位',lon:121.45,lat:31.25,count:8},
 ...['附近甲','附近乙'].map(name=>({...places.find(p=>p.name==='中心点位'),name,count:1})),
],{aggregate:true,topPlaces:new Set(['中心点位'])});
assert.equal(clusteredDots.filter(p=>p.name==='中心点位').length,2);
assert.ok(clusteredDots.some(p=>p.names?.includes('附近甲')&&p.names.includes('附近乙')));
assert.ok(!clusteredDots.some(p=>p.names?.includes('中心点位')));

// ---------- month formatting and footprint index helpers ----------
assert.equal(formatVisitMonths([]), '');
assert.equal(formatVisitMonths([{year:2026,month:1},{year:2026,month:3},{year:2026,month:4},{year:2026,month:12}]), '1、3–4、12月');
assert.equal(formatVisitMonths([{year:2025,month:12},{year:2026,month:1},{year:2026,month:2},{year:2026,month:5}]), '2025.12–2026.2、2026.5');
assert.equal(formatVisitMonths([{year:2026,month:2},{year:2026,month:1},{year:2026,month:1}]), '1–2月');
assert.equal(formatVisitMonths([{year:2026,month:1},{year:2026,month:3}]), '1、3月','gaps are never filled as a range');
assert.equal(formatVisitMonths([{year:2026,month:1}],{includeYear:true}), '2026.1');
assert.equal(formatVisitMonths([{year:2026,month:13},{year:'x',month:1}]), '','invalid month entries are ignored');
assert.equal(formatVisitDay(Date.UTC(2026,0,3)), '1月3日');
assert.equal(formatVisitDay(Date.UTC(2025,11,20),{includeYear:true}), '2025.12.20');
assert.equal(formatVisitDay(null), '');
const crossEntries=footprintIndexEntries({
 start:new Date(2025,11,1),end:new Date(2026,1,28),custom:true,
 footprints:{
  overseas:[{country:'日本',name:'东京都',months:[{year:2025,month:12},{year:2026,month:1}],days:2,events:2,firstDay:Date.UTC(2025,11,20)}],
  unlocatedCities:[{name:'某地',months:[{year:2026,month:2}],days:1,events:1,firstDay:Date.UTC(2026,1,10)}],
 },
},{
 index:[
  {number:2,name:'杭州',months:[{year:2026,month:1}],days:2,events:2,firstDay:Date.UTC(2026,0,15)},
  {number:1,name:'上海',months:[{year:2026,month:1}],days:3,events:2,firstDay:Date.UTC(2026,0,5)},
 ],
});
assert.deepEqual(crossEntries.map(footprintEntryText),[
 '境外 · 日本·东京都 · 2025.12–2026.1 · 2天',
 '上海 · 2026.1 · 3天',
 '杭州 · 2026.1 · 2天',
 '未定位 · 某地 · 2026.2 · 1天',
]);
assert.deepEqual(crossEntries.map(entry=>entry.firstDayText),[
 '2025.12.20','2026.1.5','2026.1.15','2026.2.10',
],'time index sorts all entries by first visit date and keeps cross-year days');
const narrowLayout=footprintIndexLayout(crossEntries,{width:332,maxHeight:740});
assert.equal(narrowLayout.cols,1);
assert.equal(narrowLayout.twoLine,true);
assert.ok(narrowLayout.panelHeight<=740);

// ---------- Shanghai single-view, quiet base and high-resolution options ----------
const centerOnly=recordingCanvas();
const centerMarkers=drawShanghaiMap(centerOnly,boundaries,landmarks,places,{
 view:'center',showLabels:false,quietBase:true,pixelRatio:2,
});
assert.equal(centerOnly.width,1104);
assert.equal(centerOnly.height,1094);
assert.ok(centerMarkers.some(p=>p.name==='中心点位'));
assert.ok(centerMarkers.some(p=>p.name==='环外点位'));
assert.ok(!centerMarkers.some(p=>p.name==='外围点位'));
assert.equal(centerOnly.texts.length,0,'centre-only quiet map hides labels');
assert.ok(!centerOnly.strokes.includes('#a1a1a1'),'quiet base drops dark road strokes');
assert.ok(!centerOnly.strokes.includes('#f7f7f7'),'quiet base drops white road casings');
assert.ok(centerOnly.fills.includes('#d7e3ea'),'quiet base still paints water');
const scopePlaces=[
 ...places,
 {name:'宝山点位',lon:121.335,lat:31.305},
 {name:'嘉定点位',lon:121.325,lat:31.235},
];
assert.ok(shanghaiCoreDistricts.has('浦东')&&shanghaiCoreDistricts.has('闵行')&&!shanghaiCoreDistricts.has('崇明')&&!shanghaiCoreDistricts.has('宝山'));
assert.ok(shanghaiViewDistricts(boundaries,'center').every(feature=>!['崇明区','宝山区','嘉定区'].includes(feature.properties.name)),'core district scope comes from the shared core definition');
assert.ok(shanghaiViewDistricts(boundaries,'city').some(feature=>feature.properties.name==='崇明区'),'city district scope keeps every Shanghai district');
const corePlaces=shanghaiCorePlaces(boundaries,scopePlaces);
assert.ok(corePlaces.some(point=>point.name==='中心点位')&&corePlaces.some(point=>point.name==='环外点位'));
assert.ok(!corePlaces.some(point=>['崇明点位','外围点位','宝山点位','嘉定点位'].includes(point.name)),'core point filter excludes every out-of-core district, not only Chongming');
const centerScopeCanvas=recordingCanvas();
const centerScopeMarkers=drawShanghaiMap(centerScopeCanvas,boundaries,landmarks,scopePlaces,{view:'center',showLabels:false});
assert.ok(centerScopeMarkers.some(point=>point.name==='中心点位')&&centerScopeMarkers.some(point=>point.name==='环外点位'));
assert.ok(!centerScopeMarkers.some(point=>['崇明点位','外围点位','宝山点位','嘉定点位'].includes(point.name)),'interactive core map markers stay inside the core scope');
assert.ok(centerScopeCanvas.texts.every(label=>!['崇明','宝山','嘉定'].includes(label.text)),'core labels never include out-of-scope districts');
const cityScopeCanvas=recordingCanvas();
const cityScopeMarkers=drawShanghaiMap(cityScopeCanvas,boundaries,landmarks,scopePlaces,{view:'city'});
assert.ok(cityScopeMarkers.some(point=>point.name==='中心点位')&&cityScopeMarkers.some(point=>point.name==='崇明点位')&&cityScopeMarkers.some(point=>point.name==='宝山点位'),'city map keeps its original candidate points');
assert.ok(cityScopeCanvas.texts.some(label=>label.text==='崇明'),'city map keeps outlying district labels');
const pngCenterCanvas=recordingCanvas();
const pngCenterMarkers=drawShanghaiMap(pngCenterCanvas,boundaries,landmarks,scopePlaces,{view:'center',v3:true,showLabels:false});
assert.ok(pngCenterMarkers.some(point=>point.name==='宝山点位'),'v3 PNG centre map keeps its existing data selection');
const insetMarkers=drawShanghaiMap(recordingCanvas(),boundaries,landmarks,[
 ...Array.from({length:7},(_,i)=>({...places[0],name:'合成'+i})),places[2],
],{view:'city',v3:true,showLabels:false});
assert.equal(insetMarkers.length,8,'locator preserves coincident points without aggregation');
assert.ok(insetMarkers.every(p=>p.radius===7 && p.name));
const inset = points => drawShanghaiMap(recordingCanvas(),boundaries,landmarks,points,{view:'city',v3:true,showLabels:false});
assert.deepEqual(inset([]),[]);
assert.deepEqual(inset([{name:'无效',lon:NaN,lat:0},{name:'占位',lon:0,lat:0}]),[]);
for (const p of inset([places[0],places[0]])) {
 assert.ok(Math.abs(p.x-276)<0.01 && Math.abs(p.y-273.5)<0.01);
}
assert.equal(inset([places[0]]).length,1);
assert.ok(insetMarkers.every(p=>p.x>=41 && p.x<=511 && p.y>=41 && p.y<=506));
const locatorCanvas=recordingCanvas();
const locatorPalette=annualV3Palette('shanghai');
const locatorMarkers=drawShanghaiMap(locatorCanvas,boundaries,landmarks,places,{
 view:'city',v3:true,showLabels:false,palette:locatorPalette,
});
assert.ok(locatorMarkers.length>0,'locator draws its valid points');
assert.equal(locatorCanvas.gradients.length,locatorMarkers.length,'density heat stays behind every locator point');
assert.ok(locatorCanvas.gradients.every(gradient=>gradient.stops.length===4));
const locatorDotStrokes=locatorCanvas.strokes.slice(-locatorMarkers.length);
assert.ok(locatorDotStrokes.every(color=>color===locatorPalette.dark),'every locator dot uses the dark theme outline');
const locatorRiverIndex=locatorCanvas.strokes.indexOf(locatorPalette.river);
assert.ok(locatorRiverIndex>=0,'locator draws the Huangpu River with the same city projection');
assert.ok(locatorCanvas.widths[locatorRiverIndex]>=4,'locator river stays visible at small size');
const locatorMetroIndex=locatorCanvas.strokes.findIndex(
 (color,index)=>landmarks.metro.some(layer=>layer.color===color)&&locatorCanvas.alphas[index]>=0.5,
);
assert.ok(locatorMetroIndex>=0,'locator draws metro lines with enhanced visibility');
assert.equal(locatorCanvas.widths[locatorMetroIndex],3.2,'locator metro lines are 1px wider without changing the main map');
assert.ok(locatorMetroIndex<locatorRiverIndex+2||locatorCanvas.strokes.indexOf(locatorPalette.dark)>locatorMetroIndex,
 'locator reference lines are drawn beneath the exact dots and heat');
const cityOnly=recordingCanvas();
const cityMarkers=drawShanghaiMap(cityOnly,boundaries,landmarks,places,{view:'city'});
assert.equal(cityOnly.width,552);
assert.equal(cityOnly.height,547);
assert.ok(cityMarkers.some(p=>p.name==='崇明点位')&&cityMarkers.some(p=>p.name==='外围点位'));
assert.ok(cityOnly.texts.some(t=>t.text==='崇明'));
assert.ok(!cityOnly.texts.some(t=>t.text==='黄浦'),'city locator leaves core labels to the centre map');
const quietMetroIndex=centerOnly.strokes.findIndex(color=>landmarks.metro.some(layer=>layer.color===color));
assert.ok(quietMetroIndex>=0,'quiet base still draws metro lines');
assert.ok(centerOnly.alphas[quietMetroIndex]>=0.34&&centerOnly.alphas[quietMetroIndex]<=0.45,'quiet base restores moderate metro colour');
assert.ok(centerOnly.widths[quietMetroIndex]>=1.4,'quiet base metro strokes are readable but subordinate');

// Visit-frequency sizing and the compact map legend
const weightedCanvas=recordingCanvas();
const weightedMarkers=drawShanghaiMap(weightedCanvas,boundaries,landmarks,[
 {name:'中心点位',lon:121.475,lat:31.229,count:1},
 {name:'环外点位',lon:121.375,lat:31.229,count:5},
 {name:'边缘点位',lon:121.52,lat:31.24,count:3},
],{view:'center'});
const singleVisit=weightedMarkers.find(p=>p.name==='中心点位');
const mediumVisit=weightedMarkers.find(p=>p.name==='边缘点位');
const manyVisits=weightedMarkers.find(p=>p.name==='环外点位');
assert.equal(singleVisit.count,1);
assert.equal(manyVisits.count,5);
assert.ok(singleVisit.radius<mediumVisit.radius&&mediumVisit.radius<manyVisits.radius,'dot radius follows visit-frequency tiers');
const topWeightedCanvas=recordingCanvas();
const topWeightedMarkers=drawShanghaiMap(topWeightedCanvas,boundaries,landmarks,[
 {name:'中心点位',lon:121.475,lat:31.229,count:1},
 {name:'环外点位',lon:121.375,lat:31.229,count:1},
],{view:'center',topPlaces:new Set(['中心点位'])});
assert.ok(topWeightedMarkers.find(p=>p.name==='中心点位').radius>topWeightedMarkers.find(p=>p.name==='环外点位').radius,'Top 5 places stay slightly larger even at one visit');
const legendCanvas=recordingCanvas();
const legend=drawShanghaiLegend(legendCanvas.getContext(),{x:52,y:100,colors:annualPalette(palette),showFrequency:true,showTop:true,showMetro:true});
assert.ok(legend.width>0&&legend.height>=24);
const legendTexts=legendCanvas.texts.map(t=>t.text);
for(const expected of ['到访频次','1次','2–3次','4次+','常去地点','地铁']){
 assert.ok(legendTexts.includes(expected),'Shanghai legend label: '+expected);
}
const metroOnlyCanvas=recordingCanvas();
drawShanghaiLegend(metroOnlyCanvas.getContext(),{colors:annualPalette(palette),showFrequency:false});
assert.ok(!metroOnlyCanvas.texts.some(t=>t.text==='到访频次'));
assert.ok(metroOnlyCanvas.texts.some(t=>t.text==='地铁'));
assert.equal(legendCanvas.strokes.filter(color=>['#E4002B','#FFD100','#5F259F'].includes(color)).length,3,'legend shows a compact metro colour sample');

// ---------- National footprint map: direct city + months, no numbering, cross-year, empty ----------
const provinceCenter=(name)=>provinces.features.find(f=>f.properties.name===name).properties.center;
const cityCenter=(name)=>boundaries.features.find(f=>f.properties.level==='city'&&f.properties.name===name).properties.center;
const footprintCities=[
 {key:cityKey('上海市','上海市'),province:'上海市',city:'上海市',name:'上海',lon:provinceCenter('上海市')[0],lat:provinceCenter('上海市')[1],months:[{year:2026,month:1},{year:2026,month:3},{year:2026,month:4}],days:8,events:5,firstDay:Date.UTC(2026,0,3)},
 {key:cityKey('浙江省','杭州市'),province:'浙江省',city:'杭州市',name:'杭州',lon:cityCenter('杭州市')[0],lat:cityCenter('杭州市')[1],months:[{year:2026,month:3}],days:2,events:2,firstDay:Date.UTC(2026,2,5)},
 {key:cityKey('四川省','成都市'),province:'四川省',city:'成都市',name:'成都',lon:cityCenter('成都市')[0],lat:cityCenter('成都市')[1],months:[{year:2026,month:11}],days:3,events:3,firstDay:Date.UTC(2026,10,11)},
];
const footprintVisits={
 provinces:new Set(footprintCities.map(c=>c.province)),
 cities:new Set(footprintCities.map(c=>c.key)),
 cityPoints:new Map(),
};
const footprintReport={
 visits:footprintVisits,
 footprints:{
  cities:footprintCities,
  overseas:[{country:'日本',name:'东京都',label:'日本·东京都',months:[{year:2026,month:7}],days:1,events:1,firstDay:Date.UTC(2026,6,18)}],
  unlocatedCities:[],
 },
 start:new Date(2026,0,1),end:new Date(2026,11,31),
};
const footprintCanvas=recordingCanvas();
const footprintInfo=drawNationalFootprintMap(footprintCanvas,provinces,boundaries,footprintReport,palette,{
 width:976,height:550,focusVisitedCities:true,
});
assert.equal(footprintCanvas.width,976);
assert.equal(footprintCanvas.height,550);
assert.equal(footprintInfo.labels.length,3);
assert.ok(footprintCanvas.texts.some(t=>t.text==='上海'&&Number.isFinite(t.y)));
assert.equal(footprintInfo.index.length,0);
assert.equal(footprintInfo.labels.find(d=>d.name==='上海').secondLine,'1、3–4月');
const nanchang=drawNationalFootprintMap(recordingCanvas(),provinces,boundaries,{
 ...footprintReport,footprints:{cities:[{...footprintCities[1],name:'南昌',lon:cityCenter('南昌市')[0],lat:cityCenter('南昌市')[1]}]},
},palette,{width:976,height:550});
assert.equal(nanchang.labels[0].secondLine,'3月');
assert.equal(footprintInfo.labels.find(d=>d.name==='杭州').secondLine,'3月 · 2天');
assert.equal(footprintInfo.labels.find(d=>d.name==='成都').secondLine,'11月 · 3天');
assert.equal(footprintInfo.placeDots.length,0,'cities without place points keep the plain fallback');
assert.equal(footprintInfo.placeDotRadius,0);
for(const {box} of footprintInfo.labels){
 assert.ok(box.left>=0&&box.right<=976&&box.top>=0&&box.bottom<=550);
}
const crossFootprint=recordingCanvas();
const crossFootprintInfo=drawNationalFootprintMap(crossFootprint,provinces,boundaries,{
 visits:footprintVisits,
 footprints:{
  cities:[{...footprintCities[1],months:[{year:2025,month:12},{year:2026,month:1},{year:2026,month:3}],days:4,firstDay:Date.UTC(2025,11,20)}],
  overseas:[],unlocatedCities:[],
 },
 start:new Date(2025,11,1),end:new Date(2026,1,28),custom:true,
},palette,{width:976,height:550,focusVisitedCities:true,maxDirect:4});
assert.equal(crossFootprintInfo.labels[0].secondLine,'','cross-year custom PNG hides the city date row');
assert.ok(crossFootprint.texts.some(t=>t.text==='杭州'),'cross-year custom PNG still labels the city name');
assert.ok(!crossFootprint.texts.some(t=>/2025|2026|月 · /.test(t.text)),'cross-year custom PNG city labels show only names and points');
const singleCustomCanvas=recordingCanvas();
const singleCustomInfo=drawNationalFootprintMap(singleCustomCanvas,provinces,boundaries,{
 ...footprintReport,
 custom:true,
 start:new Date(2026,0,1),
 end:new Date(2026,2,31),
},palette,{width:976,height:550,focusVisitedCities:true});
assert.equal(singleCustomInfo.labels.find(label=>label.name==='杭州').secondLine,'3月 · 2天','single-year custom PNG keeps city dates and days');
assert.ok(singleCustomCanvas.texts.some(t=>t.text==='3月 · 2天'));
{
 // Dense Yangtze delta map: city names whose full label fits inside their real
 // city polygon drop the leader; Ningbo and Shaoxing are the representative cases.
 const deltaNames=['杭州市','宁波市','绍兴市','嘉兴市','湖州市','苏州市','无锡市'];
 const deltaCities=deltaNames.map((name)=>{
  const feature=boundaries.features.find(item=>item.properties.level==='city'&&item.properties.name===name);
  const center=feature.properties.center||feature.properties.centroid;
  const province=feature.properties.province;
  return {
   key:cityKey(province,name),province,city:name,name:name.replace(/市$/,''),
   lon:center[0],lat:center[1],months:[{year:2026,month:3}],days:2,events:1,firstDay:Date.UTC(2026,2,1),
  };
 });
 const deltaCanvas=recordingCanvas();
 const deltaInfo=drawNationalFootprintMap(deltaCanvas,provinces,boundaries,{
  visits:{provinces:new Set(deltaCities.map(city=>city.province)),cities:new Set(deltaCities.map(city=>city.key)),cityPoints:new Map()},
  footprints:{cities:deltaCities,overseas:[],unlocatedCities:[]},
  start:new Date(2026,0,1),end:new Date(2026,11,31),
 },palette,{width:1032,height:957,focusVisitedCities:true,showOverseas:false});
 assert.ok(deltaInfo.direct.includes('宁波')&&deltaInfo.direct.includes('绍兴'),'Ningbo and Shaoxing labels sit inside their real city regions without leaders');
 for(const label of deltaInfo.labels.filter(label=>label.direct)){
  assert.equal(label.leader,false,'direct city label has no leader flag');
 }
 for(const {box} of deltaInfo.labels){
  assert.ok(box.left>=0&&box.right<=1032&&box.top>=0&&box.bottom<=957,'dense delta labels stay inside the map');
 }
}
const emptyFootprint=recordingCanvas();
const emptyFootprintInfo=drawNationalFootprintMap(emptyFootprint,provinces,boundaries,{
 visits:{provinces:new Set(),cities:new Set(),cityPoints:new Map()},
 footprints:{cities:[],overseas:[],unlocatedCities:[]},
},palette,{width:976,height:550,focusVisitedCities:false});
assert.equal(emptyFootprintInfo.direct.length,0);
assert.equal(emptyFootprintInfo.index.length,0);
assert.equal(emptyFootprint.texts.length,0);
{
 const sh=provinceCenter('上海市'), hz=cityCenter('杭州市');
 const points=Array.from({length:24},(_,i)=>({
  lon:sh[0]+((i%6)-2.5)*0.16,
  lat:sh[1]+(Math.floor(i/6)-1.5)*0.11,
 }));
 const pointCities=[
  {...footprintCities[0],points},
  {...footprintCities[1],points:[{lon:hz[0],lat:hz[1]},{lon:hz[0]+0.04,lat:hz[1]+0.04},{lon:hz[0],lat:hz[1]}]},
  {...footprintCities[2],points:[]},
 ];
 const dotReport={...footprintReport,footprints:{...footprintReport.footprints,cities:pointCities}};
 const dotCanvas=recordingCanvas();
 const dotInfo=drawNationalFootprintMap(dotCanvas,provinces,boundaries,dotReport,palette,{
  width:976,height:550,focusVisitedCities:true,
 });
 assert.ok(dotInfo.placeDots.length>0,'export national map draws actual place dots');
 assert.ok(dotCanvas.clips.includes('evenodd'),'national PNG leaders are masked out of city label boxes');
 {
  const clip=dotCanvas.clipPaths.find(entry=>entry.rule==='evenodd');
  const covers=(box)=>clip.rects.some(rect=>Math.abs(rect.x-box.left)<0.01&&Math.abs(rect.y-box.top)<0.01&&Math.abs(rect.width-(box.right-box.left))<0.01&&Math.abs(rect.height-(box.bottom-box.top))<0.01);
  assert.ok(dotInfo.labels.every(label=>label.glyphBoxes.length>0&&label.glyphBoxes.every(covers)),'national PNG leader mask covers every laid-out city glyph');
  assert.ok(dotInfo.labels.some(label=>label.glyphBoxes.some(glyph=>glyph.left>label.box.left+0.01&&glyph.right<label.box.right-0.01)),
   'leader mask follows glyph boxes rather than masking the whole collision frame');
  assert.ok(covers({left:976-450,right:976,top:550-44,bottom:550}),'national PNG leader mask covers the attribution box');
  if(dotInfo.overseas?.box) assert.ok(covers(dotInfo.overseas.box),'national PNG leader mask covers the overseas panel');
 }
 assert.ok(dotInfo.labels.filter(label=>label.leader).length>0,'national PNG draws at least one leader');
 for(const label of dotInfo.labels.filter(label=>label.leader))assertLeaderHitsTextBoundary(label,dotInfo.leaderGap);
 assert.ok(dotInfo.labels.filter(label=>label.secondLine).every(label=>label.glyphBoxes.length===2),'multi-line national PNG labels expose separate glyph boxes per line');
 assert.ok(dotInfo.placeDotRadius>=2.2&&dotInfo.placeDotRadius<=3.6,'place dot radius stays in the compact 2.2–3.6px range');
 assert.ok(dotCanvas.arcs.some(arc=>arc.r===dotInfo.placeDotRadius),'place dots use the controlled export radius');
 const blocked=[...dotInfo.labels.map(label=>label.box),{left:976-450,right:976,top:550-44,bottom:550}];
 if(dotInfo.overseas?.box) blocked.push(dotInfo.overseas.box);
 for(const dot of dotInfo.placeDots){
  assert.ok(blocked.every(box=>dot.x<box.left||dot.x>box.right||dot.y<box.top||dot.y>box.bottom),
   'place dots stay clear of city names, attribution and overseas panel');
 }
 const densePoints=Array.from({length:320},(_,i)=>({
  lon:sh[0]+((i%20)-9.5)*0.05,
  lat:sh[1]+(Math.floor(i/20)-7.5)*0.035,
 }));
 const denseInfo=drawNationalFootprintMap(recordingCanvas(),provinces,boundaries,{
  ...footprintReport,
  footprints:{...footprintReport.footprints,cities:[{...footprintCities[0],points:densePoints}]},
 },palette,{width:976,height:550,focusVisitedCities:true});
 assert.ok(denseInfo.placeDotRadius<dotInfo.placeDotRadius,'dense place dots shrink their radius');
 const pageDotCanvas=recordingCanvas();
 const pageDotInfo=drawNationalFootprintMap(pageDotCanvas,provinces,boundaries,dotReport,palette,{
  width:360,height:360,pixelRatio:2,interactive:true,showOverseas:false,
 });
 assert.equal(pageDotInfo.placeDots.length,0,'interactive page national map keeps its existing rendering');
 assert.equal(pageDotInfo.placeDotRadius,0);
 assert.ok(!pageDotCanvas.clips.includes('evenodd'),'interactive leader paths retain their original rendering');
}
// Overseas footprints: a local world-data inset replaces the plain text key,
// draws only visited foreign countries (never China) and falls back cleanly.
{
 const box=(w,s,e,n)=>[[[w,s],[e,s],[e,n],[w,n],[w,s]]];
 const worldFeature=(name,iso,rings)=>({
  type:'Feature',properties:{name,'ISO3166-1-Alpha-2':iso},
  geometry:{type:'MultiPolygon',coordinates:rings},
 });
 const world={features:[
  worldFeature('China','CN',[box(73,18,135,53)]),
  worldFeature('Japan','JP',[box(129,31,146,46)]),
  worldFeature('Thailand','TH',[box(97,5,106,21)]),
 ]};
 const nationalPalette=annualV3Palette('national');
 const singleReport={
  ...footprintReport,
  footprints:{...footprintReport.footprints,overseas:[footprintReport.footprints.overseas[0]]},
 };
 const singleCanvas=recordingCanvas();
 const single=drawNationalFootprintMap(singleCanvas,provinces,boundaries,singleReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world,
 });
 assert.equal(single.overseas.overview,true,'overseas world overview is drawn');
 assert.deepEqual(single.overseas.countries,['日本'],'only the visited foreign country is shown');
 assert.ok(singleCanvas.texts.some(t=>t.text==='境外足迹'));
 const singleNameText=singleCanvas.texts.find(t=>t.text==='日本');
 const singleDetailText=singleCanvas.texts.find(t=>t.text==='7月 · 1天');
 assert.ok(singleNameText&&singleDetailText,'single-country panel shows the country name and month/day detail');
 assert.ok(Math.abs(singleDetailText.y-singleNameText.y)<0.01,'single-country name and month/day share one line');
 assert.ok(singleCanvas.texts.some(t=>t.text==='日本'&&t.color===nationalPalette.dark),'PNG label draws a dark fill');
 assert.ok(singleCanvas.strokeTexts.some(t=>t.text==='日本'&&t.color===nationalPalette.surface),'PNG label adds a white stroke layer');
 assert.ok(Number(/(\d+)px/.exec(singleNameText.font)?.[1])>=30,'single-country name font is enlarged');
 assert.ok(Number(/(\d+)px/.exec(singleDetailText.font)?.[1])>=24,'single-country detail font is enlarged');
 assert.ok(!singleCanvas.texts.some(t=>t.text.includes('（7月')),'standalone caption text is removed');
 assert.ok(!singleCanvas.texts.some(t=>t.text.includes('中国')),'the overseas inset never draws China');
 assert.equal(singleCanvas._overseasDrawn,true);
 assert.equal(singleCanvas._overseasOverview,true);
 const multiCanvas=recordingCanvas();
 const multi=drawNationalFootprintMap(multiCanvas,provinces,boundaries,{
  ...footprintReport,
  footprints:{...footprintReport.footprints,overseas:[
   ...footprintReport.footprints.overseas,
   {country:'泰国',name:'曼谷',label:'泰国·曼谷',months:[{year:2026,month:8}],days:2,events:1,firstDay:Date.UTC(2026,7,1)},
  ]},
 },nationalPalette,{width:976,height:550,focusVisitedCities:true,world});
 assert.deepEqual(multi.overseas.countries,['日本','泰国'],'multi-country overview keeps all visited countries');
 assert.equal(multi.overseas.cells.length,2,'multi-country locator uses separate cells');
  assert.ok(multiCanvas.texts.some(t=>t.text==='各国独立比例'),'multi-country cells label their independent scale');
 const multiJapanName=multiCanvas.texts.find(t=>t.text==='日本');
 const multiJapanDetail=multiCanvas.texts.find(t=>t.text==='7月 · 1天');
 const multiThaiName=multiCanvas.texts.find(t=>t.text==='泰国');
 const multiThaiDetail=multiCanvas.texts.find(t=>t.text==='8月 · 2天');
 assert.ok(multiJapanName&&multiJapanDetail&&multiThaiName&&multiThaiDetail,'multi-country cells keep each country name and detail line');
 assert.ok(Math.abs(multiJapanDetail.y-multiJapanName.y)<0.01&&Math.abs(multiThaiDetail.y-multiThaiName.y)<0.01,'multi-country labels keep name and detail on one line');
 assert.ok(Number(/(\d+)px/.exec(multiJapanName.font)?.[1])>13,'multi-country name font is enlarged');
 assert.ok(Number(/(\d+)px/.exec(multiJapanDetail.font)?.[1])>20,'multi-country detail font is enlarged');
 assert.ok(!multiCanvas.texts.some(t=>t.text.includes('（7月')||t.text.includes('·东京都')),'no duplicate summary caption remains below the panel');
 const fourWorld={features:[...world.features,worldFeature('Korea','KR',[box(124,33,131,43)]),worldFeature('Malaysia','MY',[box(99,1,119,7)])]};
 const fourReport={...footprintReport,footprints:{...footprintReport.footprints,overseas:[
  ...footprintReport.footprints.overseas,
  {country:'泰国',name:'曼谷',label:'泰国·曼谷',months:[{year:2026,month:8}],days:2,events:1,firstDay:Date.UTC(2026,7,1)},
  {country:'韩国',name:'首尔',label:'韩国·首尔',months:[{year:2026,month:9}],days:3,dayList:[Date.UTC(2026,8,1),Date.UTC(2026,8,2),Date.UTC(2026,8,3)]},
  {country:'马来西亚',name:'吉隆坡',label:'马来西亚·吉隆坡',months:[{year:2026,month:10}],days:1,dayList:[Date.UTC(2026,9,1)]},
 ]}};
 const fourCanvas=recordingCanvas();
 const four=drawOverseasFootprintMap(fourCanvas,fourReport,fourWorld,nationalPalette);
 assert.equal(four.cells.length,4);
 assert.ok(four.cells.every(cell=>cell.sameLine&&cell.nameSize>=36&&cell.detailSize>=27),'dense overseas cells keep name and enlarged month/day detail on one line');
 const fourJapan=fourCanvas.texts.find(t=>t.text==='7月 · 1天');
 assert.ok(fourJapan&&Number(/(\d+)px/.exec(fourJapan.font)?.[1])>=22,'dense overseas detail text keeps the larger font');
 const fourInsetCanvas=recordingCanvas();
 const fourInset=drawNationalFootprintMap(fourInsetCanvas,provinces,boundaries,fourReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world:fourWorld,
 });
 assert.equal(fourInset.overseas.cells.length,4);
 const fourInsetJapan=fourInsetCanvas.texts.find(t=>t.text==='7月 · 1天');
 assert.ok(fourInsetJapan&&Number(/(\d+)px/.exec(fourInsetJapan.font)?.[1])>=22,'shared PNG locator keeps larger detail fonts for four countries');
  const o=multi.overseas.box;
 for(const {box:labelBox} of multi.labels){
  assert.ok(labelBox.right<=o.left||labelBox.left>=o.right||labelBox.bottom<=o.top||labelBox.top>=o.bottom,
   'domestic city labels avoid the overseas inset');
 }
 const fallbackCanvas=recordingCanvas();
 const fallback=drawNationalFootprintMap(fallbackCanvas,provinces,boundaries,singleReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world:null,
 });
 assert.equal(fallback.overseas.overview,false,'missing world data falls back to the text key');
 assert.ok(fallbackCanvas.texts.some(t=>t.text.includes('境外：')),'fallback keeps the overseas text');
 assert.equal(fallbackCanvas._overseasOverview,false);
 const partialReport={
  ...footprintReport,
  footprints:{...footprintReport.footprints,overseas:[
   ...footprintReport.footprints.overseas,
   {country:'泰国',name:'曼谷',label:'泰国·曼谷',months:[{year:2026,month:8}],days:2,events:1,firstDay:Date.UTC(2026,7,1)},
  ]},
 };
 const partialCanvas=recordingCanvas();
 const partial=drawNationalFootprintMap(partialCanvas,provinces,boundaries,partialReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world:{features:[world.features[1]]},
 });
 assert.equal(partial.overseas.overview,true);
 assert.deepEqual(partial.overseas.countries,['日本','泰国'],'unmatched countries stay in the overview without losing data');
 assert.ok(partialCanvas.texts.some(t=>t.text==='泰国')&&partialCanvas.texts.some(t=>t.text==='8月 · 2天'),'unmatched country keeps its two-line label');
 assert.equal(crossFootprintInfo.overseas,null,'no overseas records draw no locator');
 const remoteWorld={features:[worldFeature('日本','JP',[box(130,31,142,45),box(150,24,154,26)])]};
 const remoteCanvas=recordingCanvas();
 const remote=drawNationalFootprintMap(remoteCanvas,provinces,boundaries,singleReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world:remoteWorld,
 });
 assert.equal(remote.overseas.cells.length,1);
 assert.ok(remote.overseas.cells[0].bounds[2]<148,'compact fit drops a remote outlying island from bounds');
 const northwest=boundaries.features.find(feature=>{
  const center=feature.properties.center||feature.properties.centroid;
  return feature.properties.level==='city'&&center&&center[0]<95&&center[1]>35;
 });
 assert.ok(northwest,'synthetic northwest city exists');
 const northwestCenter=northwest.properties.center||northwest.properties.centroid;
 const northwestKey=cityKey(northwest.properties.province,northwest.properties.name);
 const cornerReport={
  visits:{
   provinces:new Set([northwest.properties.province]),
   cities:new Set([northwestKey]),
   cityPoints:new Map(),
  },
  footprints:{
   cities:[{
    key:northwestKey,province:northwest.properties.province,city:northwest.properties.name,
    name:'西北角',lon:northwestCenter[0],lat:northwestCenter[1],
    months:[{year:2026,month:5}],days:1,events:1,firstDay:Date.UTC(2026,4,1),
   }],
   overseas:[footprintReport.footprints.overseas[0]],
   unlocatedCities:[],
  },
  start:new Date(2026,0,1),end:new Date(2026,11,31),
 };
 const cornerCanvas=recordingCanvas();
 const crowded=drawNationalFootprintMap(cornerCanvas,provinces,boundaries,cornerReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:false,world,
 });
 assert.equal(crowded.overseas.overview,true);
 assert.notEqual(crowded.overseas.corner,'top-left','a crowded top-left corner is avoided automatically');
 const cornerBox=crowded.overseas.box;
 for(const {box:labelBox} of crowded.labels){
  assert.ok(labelBox.right<=cornerBox.left||labelBox.left>=cornerBox.right||labelBox.bottom<=cornerBox.top||labelBox.top>=cornerBox.bottom,
   'labels follow the automatically chosen locator corner');
 }
 const pageCanvas=recordingCanvas();
 const pageMap=drawAnnualMap(pageCanvas,provinces,boundaries,cornerReport.visits,nationalPalette,true,false,{
  width:1120,height:810,fontSize:20,overseas:{report:cornerReport,world},
 });
 assert.equal(pageMap.overseas?.overview,true,'annual page national map also draws the compact overseas inset');
 assert.notEqual(pageMap.overseas.corner,'top-left','annual page map avoids the crowded corner');
 assert.ok(pageCanvas.texts.some(t=>t.text==='境外足迹'));
 assert.ok(pageCanvas.texts.some(t=>t.text.includes('日本')));
 assert.ok(!pageCanvas.texts.some(t=>t.text==='中国'),'annual page inset never labels China');
 const globalWorld={features:[
  ...world.features,
  worldFeature('Fiji','FJ',[[[[179,-18],[-179,-18],[-179,-16],[179,-16],[179,-18]]]]),
 ]};
 const globalCanvas=recordingCanvas();
 const globalMap=drawOverseasFootprintMap(globalCanvas,{
  ...footprintReport,
  footprints:{...footprintReport.footprints,overseas:[
   ...footprintReport.footprints.overseas,
   {country:'泰国',name:'曼谷',label:'泰国·曼谷',months:[{year:2026,month:8}],days:2,events:1,firstDay:Date.UTC(2026,7,1)},
  ]},
 },globalWorld,nationalPalette);
 assert.deepEqual(globalMap.countries,['日本','泰国'],'standalone global map lists visited countries in report order');
 assert.equal(globalMap.cells.length,2);
 assert.ok(globalCanvas.texts.some(t=>t.text==='日本')&&globalCanvas.texts.some(t=>t.text==='泰国'));
 assert.ok(globalCanvas.texts.some(t=>t.text==='各国独立比例'));
 assert.equal(globalMap.cells[0].detail,'7月 · 1天','single-year country card keeps months and deduplicated days');
 assert.equal(globalMap.cells[1].detail,'8月 · 2天');
 assert.ok(globalCanvas.texts.some(t=>t.text==='7月 · 1天')&&globalCanvas.texts.some(t=>t.text==='8月 · 2天'));
 const globalJapanName=globalCanvas.texts.find(t=>t.text==='日本');
 const globalJapanDetail=globalCanvas.texts.find(t=>t.text==='7月 · 1天');
 assert.ok(Math.abs(globalJapanDetail.y-globalJapanName.y)<0.01,'global country labels put name and detail on one line');
 assert.ok(globalCanvas.strokeTexts.some(t=>t.text==='日本'&&t.color==='#FFFFFF'),'global country labels add a white stroke');
 assert.ok(Number(/(\d+)px/.exec(globalJapanName.font)?.[1])>21,'multi-country global name font is enlarged');
 assert.ok(Number(/(\d+)px/.exec(globalJapanDetail.font)?.[1])>15,'multi-country global detail font is enlarged');
 assert.ok(!globalCanvas.texts.some(t=>t.text.includes('（7月')),'global map has no duplicate caption text');
 assert.equal(globalCanvas.texts.filter(t=>t.text==='日本').length,1,'country name is filled once inside its card');
 assert.equal(globalCanvas.texts.filter(t=>t.text==='泰国').length,1);
 const fijiReport={...footprintReport,footprints:{...footprintReport.footprints,overseas:[
  {country:'斐济',name:'苏瓦',label:'斐济·苏瓦',months:[{year:2026,month:7}],days:1,events:1,firstDay:Date.UTC(2026,6,1)},
 ]}};
 const fijiCanvas=recordingCanvas();
 const fijiMap=drawOverseasFootprintMap(fijiCanvas,fijiReport,globalWorld,nationalPalette);
 assert.equal(fijiMap.countries[0],'斐济');
 assert.ok(fijiMap.cells[0].bounds[2]-fijiMap.cells[0].bounds[0]<20,'international date line pieces unwrap into one compact frame: '+JSON.stringify(fijiMap.cells[0].bounds));
 const withPoints=(entry,points)=>({...entry,points});
 const sg=withPoints({...singleReport.footprints.overseas[0],country:'新加坡',label:'新加坡',name:'新加坡'},[
  {lon:103.65,lat:1.31},{lon:104.04,lat:1.38},{lon:103.65,lat:1.31},
  {lon:103,lat:1,precision:'country'},{lon:null,lat:1},{lon:190,lat:1},
 ]);
 const visitsReport=(...overseas)=>({...footprintReport,footprints:{...footprintReport.footprints,overseas}});
 const sgCanvas=recordingCanvas();
 const [sgPage]=drawOverseasFootprintMap(sgCanvas,visitsReport(sg),world,nationalPalette).cells;
 assert.ok(sgCanvas.pathCount>=12,'separate Singapore islands survive the bundled geometry');
 assert.ok(sgPage.bounds[2]-sgPage.bounds[0]<0.55);
 assert.equal(sgPage.markers.length,2);
 assert.ok(sgPage.markers[1].x-sgPage.markers[0].x>650,'Singapore fills the available width');
 const sgNameText=sgCanvas.texts.find(t=>t.text==='新加坡');
 const sgDetailText=sgCanvas.texts.find(t=>t.text==='7月 · 1天');
 assert.ok(sgNameText&&sgDetailText,'single-country global map draws name and detail');
 assert.ok(Math.abs(sgDetailText.y-sgNameText.y)<0.01,'single-country global name and detail share one line');
 assert.ok(sgCanvas.strokeTexts.some(t=>t.text==='新加坡'&&t.color==='#FFFFFF'),'single-country global labels add a white stroke');
 assert.ok(!sgCanvas.texts.some(t=>t.text.includes('SG: URA')),'Singapore attribution is moved out of the global canvas');
 assert.ok(Number(/(\d+)px/.exec(sgNameText.font)?.[1])>33,'single-country global name font is enlarged');
 assert.ok(Number(/(\d+)px/.exec(sgDetailText.font)?.[1])>=26,'single-country global detail font is enlarged');
 const mobileGlobal=recordingCanvas();
 mobileGlobal.clientWidth=264;
 const [mobileCell]=drawOverseasFootprintMap(mobileGlobal,visitsReport(sg),world,nationalPalette).cells;
 const scale=mobileGlobal.clientWidth/mobileGlobal.width;
 assert.ok(mobileCell.sameLine&&Math.abs(mobileCell.nameSize*scale-14)<1&&Math.abs(mobileCell.detailSize*scale-11)<1,
  'global labels match national map CSS pixels on narrow screens');
 const insetCanvas=recordingCanvas();
 const inset=drawNationalFootprintMap(insetCanvas,provinces,boundaries,visitsReport(sg),nationalPalette,{
  width:1032,height:957,pixelRatio:2,world,
 }).overseas.cells[0];
 assert.deepEqual(inset.bounds,sgPage.bounds);
 assert.equal(inset.markers.length,2);
 const slope=({markers:[a,b]})=>(a.y-b.y)/(b.x-a.x);
 assert.ok(Math.abs(slope(inset)-slope(sgPage))<1e-8,'page and PNG preserve the same projected aspect');
 assert.ok(drawNationalFootprintMap(recordingCanvas(),provinces,boundaries,visitsReport(sg),nationalPalette,{
  width:320,height:320,world,showOverseas:false,
 }).overseas===null,'domestic-only map never overlays overseas visits');
 const [x,y,w,h]=inset.box;
 const sgCredit=insetCanvas.texts.filter(t=>t.text==='SG: URA · ODbL');
 assert.equal(sgCredit.length,1);
 assert.match(sgCredit[0].font,/^600 16px/,'overseas mini-map attribution is enlarged');
 assert.ok(sgCredit[0].align==='right'&&sgCredit[0].x>x+w-10&&sgCredit[0].x<x+w&&sgCredit[0].y>y+h-10&&sgCredit[0].y<y+h,
  'Singapore credit stays in the lower right of its own inset');
 assert.ok(inset.markers.every(p=>p.y<sgCredit[0].y-14),'credit has a dedicated strip below visit markers');
 assert.ok(inset.markers.every(p=>p.x>x+4&&p.x<x+w-4&&p.y>y+4&&p.y<y+h-4));
 const island=withPoints(singleReport.footprints.overseas[0],[{lon:153,lat:25}]);
 const mixed=drawOverseasFootprintMap(recordingCanvas(),visitsReport(sg,island),remoteWorld,nationalPalette);
 assert.deepEqual(mixed.cells.map(c=>c.markers.length),[2,1]);
 assert.ok(mixed.cells[1].bounds[2]>154,'visited offshore island is retained');
 assert.equal(globalMap.cells[0].markers.length,0,'missing coordinates never become country centroids');
 const [dateline]=drawOverseasFootprintMap(recordingCanvas(),visitsReport(withPoints(fijiReport.footprints.overseas[0],
  [{lon:179.9,lat:-17},{lon:-179.9,lat:-17}])),globalWorld,nationalPalette).cells;
 assert.ok(dateline.bounds[2]-dateline.bounds[0]<3);
 assert.equal(dateline.markers.length,2);
 assert.ok(dateline.markers.every(p=>p.x>24&&p.x<1096&&p.y>24&&p.y<656));
 const fallbackGlobalCanvas=recordingCanvas();
  const fallbackGlobal=drawOverseasFootprintMap(fallbackGlobalCanvas,singleReport,null,nationalPalette);
  assert.equal(fallbackGlobal.countries.length,0,'missing world data keeps the panel without fabricating a map');
  assert.ok(fallbackGlobalCanvas.texts.some(t=>t.text.includes('日本')),'missing world data falls back to the overseas place text');
  const japanDayA=Date.UTC(2026,1,10),japanDayB=Date.UTC(2026,1,20);
  const japanReport={
   ...footprintReport,
   footprints:{
    ...footprintReport.footprints,
    overseas:[
     {country:'日本',name:'东京都',label:'日本·东京都',months:[{year:2026,month:2}],days:1,dayList:[japanDayA]},
     {country:'日本',name:'大阪府',label:'日本·大阪府',months:[{year:2026,month:2}],days:2,dayList:[japanDayA,japanDayB]},
    ],
   },
  };
  const japanCanvas=recordingCanvas();
  const japanMap=drawOverseasFootprintMap(japanCanvas,japanReport,globalWorld,nationalPalette,{pixelRatio:2});
  assert.equal(japanCanvas.width,2240);
  assert.equal(japanCanvas.height,1360);
  assert.deepEqual(japanMap.countries,['日本']);
  assert.equal(japanMap.cells[0].detail,'2月 · 2天','same-country places deduplicate their visited days');
  assert.ok(japanCanvas.texts.some(t=>t.text==='2月 · 2天'));
  assert.equal(japanCanvas.texts.filter(t=>t.text==='日本').length,1,'country header is not duplicated outside the map');
  const crossGlobalReport={
   start:new Date(2018,11,1),
   end:new Date(2019,1,28),
   custom:true,
   footprints:{
    cities:[],unlocatedCities:[],
    overseas:[
     {country:'日本',name:'东京都',label:'日本·东京都',months:[{year:2019,month:2}],days:1,dayList:[Date.UTC(2019,1,10)]},
     {country:'日本',name:'大阪府',label:'日本·大阪府',months:[{year:2019,month:2}],days:2,dayList:[Date.UTC(2019,1,10),Date.UTC(2019,1,11)]},
    ],
   },
  };
  const crossGlobalCanvas=recordingCanvas();
  const crossGlobal=drawOverseasFootprintMap(crossGlobalCanvas,crossGlobalReport,globalWorld,nationalPalette);
  assert.deepEqual(crossGlobal.countries,['日本']);
  assert.equal(crossGlobal.cells[0].detail,'2019.2 · 2天','cross-year country header uses the existing year.month format');
  assert.ok(crossGlobalCanvas.texts.some(t=>t.text==='2019.2 · 2天'));
 }
const seaFootprint=recordingCanvas(),noSeaFootprint=recordingCanvas();
drawNationalFootprintMap(seaFootprint,provinces,boundaries,footprintReport,palette,{width:976,height:550,includeSouthChinaSea:true});
drawNationalFootprintMap(noSeaFootprint,provinces,boundaries,footprintReport,palette,{width:976,height:550,includeSouthChinaSea:false});
assert.ok(noSeaFootprint.pathCount<seaFootprint.pathCount,'南海诸岛层选项仍生效');
const hiFootprint=recordingCanvas();
drawNationalFootprintMap(hiFootprint,provinces,boundaries,footprintReport,palette,{width:976,height:550,pixelRatio:2});
assert.equal(hiFootprint.width,1952);
assert.equal(hiFootprint.height,1100);

// ---- Responsive page national map: square, larger labels, months/days, no overlap ----
for(const count of [1,3]){
 const night=recordingCanvas();
 const report={...footprintReport,footprints:{...footprintReport.footprints,cities:footprintCities.slice(0,count)}};
 drawNationalFootprintMap(night,provinces,boundaries,report,{...palette,surface:'#161b18',dark:'#edf2ee'},{
  width:320,height:320,interactive:true,showOverseas:false,
 });
 assert.ok(night.strokeTexts.length>0);
 assert.ok(night.strokeTexts.every(t=>t.color==='#161b18'),'interactive city outlines follow the night surface');
}
const pageFootprintCanvas=recordingCanvas();
const pageFootprint=drawNationalFootprintMap(pageFootprintCanvas,provinces,boundaries,footprintReport,palette,{
 width:360,
 height:360,
pixelRatio:2,
includeSouthChinaSea:true,
focusVisitedCities:false,
interactive:true,
showOverseas:false,
});
assert.equal(pageFootprintCanvas.width,720);
assert.equal(pageFootprintCanvas.height,720);
assert.equal(pageFootprint.labels.length,3);
assert.ok(pageFootprint.labels.every(label=>label.box.left>=0&&label.box.top>=0&&label.box.right<=360&&label.box.bottom<=360));
for(const [index,label] of pageFootprint.labels.entries()){
 for(const other of pageFootprint.labels.slice(index+1)){
  assert.ok(
   label.box.right<=other.box.left||label.box.left>=other.box.right||label.box.bottom<=other.box.top||label.box.top>=other.box.bottom,
   'page national labels never overlap: '+label.name+' / '+other.name,
  );
 }
}
assert.equal(pageFootprint.labels.find(label=>label.name==='杭州').secondLine,'3月 · 2天');
assert.equal(pageFootprint.labels.find(label=>label.name==='成都').secondLine,'11月 · 3天');
assert.ok(pageFootprintCanvas.texts.some(entry=>entry.text==='11月 · 3天'),'sparse captions show dates');
for(const caption of ['成都','11月 · 3天']){
 assert.ok(pageFootprintCanvas.strokeTexts.some(t=>t.text===caption&&t.width<=3),'thin national text outline: '+caption);
}
function assertOutlinedLeader(canvas){
 const i=canvas.strokes.indexOf('rgba(255,255,255,0.85)');
 assert.ok(i>=0&&canvas.widths[i]>canvas.widths[i+1],'leader has a wider light stroke beneath its color');
}
assertOutlinedLeader(pageFootprintCanvas);
assert.ok(pageFootprintCanvas.texts.some(entry=>entry.text==='杭州'&&/^750 1\dpx/.test(entry.font)),'page national names use enlarged text');
const pageNameFonts=[...new Set(pageFootprintCanvas.texts.filter(entry=>pageFootprint.labels.some(label=>label.name===entry.text)).map(entry=>entry.font))];
assert.equal(pageNameFonts.length,1,'all city names in one page map share one font size');
assert.ok(!pageFootprintCanvas.texts.some(entry=>entry.text.includes('日本')||entry.text==='境外足迹'),'page national map keeps overseas separate');
assert.equal(pageFootprint.nameSize,12,'360px page national label follows the 1032px PNG scale');
assert.equal(pageFootprint.secondSize,9,'360px page national caption follows the 1032px PNG scale');
assert.equal(pageFootprint.markerRadius,2.2,'360px page national dot keeps the small-screen floor');
assert.equal(pageFootprint.leaderGap,2);
for(const label of pageFootprint.labels)assertLeaderHitsTextBoundary(label,pageFootprint.leaderGap);
for(const [width,pixelRatio] of [[320,1],[320,3],[360,2],[825,2]]){
 const canvas=recordingCanvas();
 const map=drawNationalFootprintMap(canvas,provinces,boundaries,footprintReport,palette,{
  width,height:width,pixelRatio,interactive:true,focusVisitedCities:true,showOverseas:false,
 });
 const expectedName=Math.max(11,Math.round(34*width/1032));
 const expectedSecond=Math.max(9,Math.round(26*width/1032));
 const expectedMarker=Math.max(2.2,5.2*width/1032);
 assert.equal(map.nameSize,expectedName,'page national name follows actual display width '+width+'@'+pixelRatio);
 assert.equal(map.secondSize,expectedSecond,'page national caption follows actual display width '+width+'@'+pixelRatio);
 assert.ok(Math.abs(map.markerRadius-expectedMarker)<1e-9,'page national dot follows actual display width '+width+'@'+pixelRatio);
 assert.equal(map.leaderGap,width<500?2:2.5);
 assert.equal(canvas.width,width*pixelRatio,'high-resolution canvas keeps logical sizes on the pixel grid');
 assert.ok(canvas.texts.some(entry=>entry.text==='杭州'&&entry.font.startsWith(`750 ${expectedName}px `)));
 assert.ok(map.markers.every(marker=>marker.radius===map.markerRadius));
 for(const label of map.labels){
  assert.equal(label.fontSize,expectedName);
  assert.equal(label.secondFontSize,expectedSecond);
  assertLeaderHitsTextBoundary(label,map.leaderGap);
 }
}
const crossPageCanvas=recordingCanvas();
const crossPage=drawNationalFootprintMap(crossPageCanvas,provinces,boundaries,{
 ...footprintReport,
 visits:footprintVisits,
 footprints:{
  cities:[{...footprintCities[1],months:[{year:2025,month:12},{year:2026,month:1},{year:2026,month:3}],days:4,firstDay:Date.UTC(2025,11,20)}],
  overseas:[],unlocatedCities:[],
 },
 start:new Date(2025,11,1),end:new Date(2026,1,28),custom:true,
},palette,{width:360,height:360,pixelRatio:2,focusVisitedCities:false,interactive:true,showOverseas:false});
assert.equal(crossPage.labels.length,1);
assert.equal(crossPage.labels[0].name,'杭州');
assert.equal(crossPage.labels[0].secondLine,'2025.12–2026.1、2026.3 · 4天','cross-year details remain available to the tooltip');
assert.ok(crossPageCanvas.texts.some(entry=>entry.text==='杭州'));
assert.ok(!crossPageCanvas.texts.some(entry=>/2025|2026|月 · /.test(entry.text)),'cross-year page map labels only city names');
assert.deepEqual([crossPage.labels[0].x,crossPage.labels[0].y],[crossPage.markers[0].x,crossPage.markers[0].y]);
{
 const box=crossPage.labels[0].box;
 const x=(box.left+box.right)/2,y=(box.top+box.bottom)/2;
 assert.equal(crossPage.labels.find(({box:labelBox})=>x>=labelBox.left&&x<=labelBox.right&&y>=labelBox.top&&y<=labelBox.bottom)?.name,'杭州','cross-year label keeps real hit coordinates');
}
for(const extra of [[],['南京','南通','扬州','镇江']]){
 const cities=['杭州','宁波','嘉兴','湖州','绍兴','苏州','无锡','常州',...extra].map((name,i)=>{
  const province=i<5?'浙江省':'江苏省',city=name+'市';
  const [lon,lat]=cityCenter(city);
  return {...footprintCities[1],name,city,province,key:cityKey(province,city),lon,lat,
   months:[{year:2026,month:i+1}],days:i+2,firstDay:Date.UTC(2026,i,1)};
 });
 const canvas=recordingCanvas();
 const map=drawNationalFootprintMap(canvas,provinces,boundaries,{
  ...footprintReport,footprints:{cities,overseas:[],unlocatedCities:[]},
  visits:{provinces:new Set(cities.map(c=>c.province)),cities:new Set(cities.map(c=>c.key)),cityPoints:new Map()},
 },palette,{width:320,height:320,pixelRatio:3,focusVisitedCities:false,interactive:true,showOverseas:false});
 assert.deepEqual([canvas.width,canvas.height,canvas._logicalWidth,canvas._logicalHeight],[960,960,320,320]);
 assert.equal(map.markers.length,cities.length);
 assert.equal(map.labels.length,cities.length);
 assert.ok(!canvas.texts.some(t=>t.text.includes('月 · ')),'dense captions retain details only in tooltips');
 const denseFonts=[...new Set(canvas.texts.filter(t=>cities.some(city=>city.name===t.text)).map(t=>t.font))];
 assert.equal(denseFonts.length,1,'dense page map still uses one uniform city-name size');
 for(const [i,city] of cities.entries()){
  const marker=map.markers.find(m=>m.name===city.name);
  const label=map.labels.find(l=>l.name===city.name);
  assert.deepEqual([marker.x,marker.y],map.point(city.lon,city.lat));
  assert.deepEqual([label.x,label.y],[marker.x,marker.y]);
  assert.equal(label.secondLine,(i+1)+'月 · '+(i+2)+'天');
  assert.equal(marker.secondLine,label.secondLine);
  const b=label.box;
  assert.ok(Math.hypot((b.left+b.right)/2-marker.x,(b.top+b.bottom)/2-marker.y)<=80,city.name+' stays local');
  assert.ok(b.left>=0&&b.top>=0&&b.right<=320&&b.bottom<=320,city.name+' inside logical canvas');
  for(const other of map.labels){
   if(other===label) continue;
   const o=other.box;
   assert.ok(b.right<=o.left||o.right<=b.left||b.bottom<=o.top||o.bottom<=b.top,city.name+' overlaps '+other.name);
  }
  const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;
  assert.equal(map.labels.find(({box})=>x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom)?.name,city.name);
  const covering=map.labels.find(({box})=>marker.x>=box.left&&marker.x<=box.right&&marker.y>=box.top&&marker.y<=box.bottom);
  assert.ok(!covering||covering.name===city.name,city.name+' marker intercepted by '+covering?.name);
 }
}

// Dense 18-city page map: conflict-only label placement/endpoint routing keeps
// leaders clear of every glyph frame without hiding names, shrinking type or
// changing points/hit boxes; sparse layouts stay untouched.
{
 const denseNames=['上海市','杭州市','宁波市','绍兴市','嘉兴市','湖州市','苏州市','无锡市','常州市','南京市','南通市','北京市','成都市','广州市','哈尔滨市','乌鲁木齐市','拉萨市','三亚市'];
 const denseCities=denseNames.map((fullName,index)=>{
  const feature=boundaries.features.find(item=>item.properties.name===fullName)||provinces.features.find(item=>item.properties.name===fullName);
  assert.ok(feature,'dense city fixture: '+fullName);
  const center=feature.properties.center||feature.properties.centroid;
  const province=feature.properties.province||feature.properties.name;
  return {
   key:cityKey(province,fullName),province,city:fullName,name:fullName.replace(/市$/,''),
   lon:center[0],lat:center[1],months:[{year:2026,month:(index%12)+1}],days:index+1,events:index+1,firstDay:Date.UTC(2026,index%12,1),
  };
 });
 const denseReport={
  ...footprintReport,
  visits:{provinces:new Set(denseCities.map(city=>city.province)),cities:new Set(denseCities.map(city=>city.key)),cityPoints:new Map()},
  footprints:{cities:denseCities,overseas:[],unlocatedCities:[]},
 };
 for(const [width,pixelRatio] of [[334,1],[334,2],[264,1],[264,3],[820,2]]){
  const canvas=recordingCanvas();
  const map=drawNationalFootprintMap(canvas,provinces,boundaries,denseReport,palette,{
   width,height:width,pixelRatio,includeSouthChinaSea:true,focusVisitedCities:true,interactive:true,showOverseas:false,
  });
  assert.equal(map.markers.length,18,'dense page map keeps every point at '+width+'@'+pixelRatio);
  assert.equal(map.labels.length,18,'dense page map keeps every label at '+width+'@'+pixelRatio);
  assert.equal(new Set(map.labels.map(label=>label.name)).size,18,'dense page map labels are never hidden or merged');
  assert.equal(map.nameSize,Math.max(11,Math.round(34*width/1032)));
  assert.equal(map.secondSize,Math.max(9,Math.round(26*width/1032)));
  assert.equal(canvas.width,width*pixelRatio);
  const glyphs=map.labels.flatMap(label=>label.glyphBoxes);
  for(let i=0;i<map.labels.length;i++){
   const label=map.labels[i];
   assert.ok(label.box.left>=0&&label.box.top>=0&&label.box.right<=width&&label.box.bottom<=width,'dense labels stay inside the frame');
   assert.ok(label.leaderEnd&&label.glyphBoxes.length,'dense labels keep a text-edge endpoint and glyph bounds');
   assert.ok(glyphDistance(label.leaderEnd,label.glyphBoxes)<=Math.hypot(map.leaderGap,map.leaderGap)+0.6,
    'dense leader stays close to its own text: '+label.name);
   const path=label.leaderPath?.length>=2?label.leaderPath:[{x:label.x,y:label.y},label.leaderEnd];
   for(let p=1;p<path.length;p++){
    for(const glyph of glyphs){
     assert.ok(!segmentHitsRect(path[p-1].x,path[p-1].y,path[p].x,path[p].y,glyph),
      'dense leader avoids every glyph frame: '+label.name+' @ '+width+'@'+pixelRatio+
       ' path='+JSON.stringify(label.leaderPath)+' end='+JSON.stringify(label.leaderEnd)+
       ' box='+JSON.stringify(label.box)+' moved='+label.repositioned+' adjusted='+label.targetAdjusted+
       ' city='+JSON.stringify({x:label.x,y:label.y})+' glyphs='+JSON.stringify(label.glyphBoxes)+
       ' hit='+JSON.stringify(glyph)+' seg='+JSON.stringify([path[p-1],path[p]]));
    }
   }
   for(let j=i+1;j<map.labels.length;j++){
    const other=map.labels[j];
    assert.ok(label.box.right<=other.box.left||label.box.left>=other.box.right||label.box.bottom<=other.box.top||label.box.top>=other.box.bottom,
     'dense labels never overlap: '+label.name+' / '+other.name);
   }
   const marker=map.markers.find(item=>item.name===label.name);
   assert.deepEqual([label.x,label.y],[marker.x,marker.y],'dense leaders still start at the unchanged point');
  }
 }
 const sparseCanvas=recordingCanvas();
 const sparse=drawNationalFootprintMap(sparseCanvas,provinces,boundaries,footprintReport,palette,{
  width:334,height:334,pixelRatio:2,interactive:true,focusVisitedCities:true,showOverseas:false,
 });
 assert.equal(sparse.labels.length,3);
 assert.ok(sparse.labels.every(label=>!label.repositioned&&!label.targetAdjusted&&!label.leaderPath),
  'conflict-free sparse layout keeps its original straight leaders');
 for(const label of sparse.labels)assertLeaderHitsTextBoundary(label,sparse.leaderGap);
}
{
 const southernCities=[
  ['广东省','深圳市','深圳',114.06,22.54],
  ['香港特别行政区','香港特别行政区','香港',114.18,22.32],
  ['广东省','广州市','广州',113.26,23.13],
  ['广东省','珠海市','珠海',113.58,22.27],
  ['广东省','东莞市','东莞',113.75,23.02],
  ['广东省','惠州市','惠州',114.42,23.11],
  ['海南省','三亚市','三亚',109.5,18.25],
  ['海南省','海口市','海口',110.35,20.02],
 ].map(([province,city,name,lon,lat],index)=>({
  key:cityKey(province,city),province,city,name,lon,lat,
  months:[{year:2026,month:(index%12)+1}],days:index+2,events:index+1,firstDay:Date.UTC(2026,index%12,1),
 }));
 const southernReport={
  ...footprintReport,
  visits:{provinces:new Set(southernCities.map(city=>city.province)),cities:new Set(southernCities.map(city=>city.key)),cityPoints:new Map()},
  footprints:{cities:southernCities,overseas:[],unlocatedCities:[]},
 };
 for(const [width,pixelRatio] of [[264,1],[334,2],[786,1]]){
  const canvas=recordingCanvas();
  const map=drawNationalFootprintMap(canvas,provinces,boundaries,southernReport,palette,{
   width,height:width,pixelRatio,includeSouthChinaSea:true,focusVisitedCities:true,interactive:true,showOverseas:false,
  });
  assert.equal(map.labels.length,8,'southern dense map keeps every city label at '+width);
  const shenzhen=map.labels.find(label=>label.name==='深圳');
  const hongkong=map.labels.find(label=>label.name==='香港');
  assert.ok(shenzhen&&hongkong,'southern map keeps Shenzhen and Hong Kong labels');
  const centerX=label=>(label.box.left+label.box.right)/2;
  const centerY=label=>(label.box.top+label.box.bottom)/2;
  assert.ok(centerX(shenzhen)<centerX(hongkong),
   'Shenzhen label stays west of Hong Kong label at '+width+': '+centerX(shenzhen).toFixed(1)+' / '+centerX(hongkong).toFixed(1));
  for(const label of map.labels){
   assert.ok(Math.hypot(centerX(label)-label.x,centerY(label)-label.y)<=170,
    'southern labels stay near their points at '+width+': '+label.name);
   const path=label.leaderPath?.length>=2?label.leaderPath:[{x:label.x,y:label.y},label.leaderEnd];
   const length=path.slice(1).reduce((sum,point,index)=>sum+Math.hypot(point.x-path[index].x,point.y-path[index].y),0);
   assert.ok(length<=260,'southern leaders stay short at '+width+': '+label.name+' '+length.toFixed(1));
  }
  const glyphs=map.labels.flatMap(label=>label.glyphBoxes);
  for(const [index,label] of map.labels.entries()){
   assert.ok(label.box.left>=0&&label.box.top>=0&&label.box.right<=width&&label.box.bottom<=width);
   const path=label.leaderPath?.length>=2?label.leaderPath:[{x:label.x,y:label.y},label.leaderEnd];
   for(let p=1;p<path.length;p++)for(const glyph of glyphs)
    assert.ok(!segmentHitsRect(path[p-1].x,path[p-1].y,path[p].x,path[p].y,glyph),
     'southern leader avoids every glyph frame: '+label.name+' at '+width);
   for(const other of map.labels.slice(index+1))
    assert.ok(label.box.right<=other.box.left||label.box.left>=other.box.right||label.box.bottom<=other.box.top||label.box.top>=other.box.bottom,
     'southern labels never overlap: '+label.name+' / '+other.name);
  }
 }
 {
  const canvas=recordingCanvas();
  const map=drawNationalFootprintMap(canvas,provinces,boundaries,southernReport,palette,{
   width:1032,height:957,pixelRatio:2,focusVisitedCities:true,interactive:false,showOverseas:false,fontSize:18,
  });
  assert.equal(map.labels.length,8,'national PNG export keeps every city label');
  const shenzhen=map.labels.find(label=>label.name==='深圳');
  const hongkong=map.labels.find(label=>label.name==='香港');
  const centerX=label=>(label.box.left+label.box.right)/2;
  assert.ok(shenzhen&&hongkong,'national PNG export keeps Shenzhen and Hong Kong labels');
  assert.ok(centerX(shenzhen)<centerX(hongkong),'national PNG export keeps Shenzhen west of Hong Kong using the page direction rules');
  const glyphs=map.labels.flatMap(label=>label.glyphBoxes);
  for(const [index,label] of map.labels.entries()){
   assert.ok(label.box.left>=0&&label.box.top>=0&&label.box.right<=1032&&label.box.bottom<=957);
   assert.ok(label.leaderEnd&&label.glyphBoxes.length&&label.glyphBoxes.every(glyph=>glyphs.includes(glyph)),'national PNG export keeps glyph bounds for every label');
   assert.ok(glyphDistance(label.leaderEnd,label.glyphBoxes)<=Math.hypot(map.leaderGap,map.leaderGap)+1.2,'national PNG export leader ends beside its glyphs');
   const path=label.leaderPath?.length>=2?label.leaderPath:[{x:label.x,y:label.y},label.leaderEnd];
   for(let p=1;p<path.length;p++)for(const glyph of glyphs)
    assert.ok(!segmentHitsRect(path[p-1].x,path[p-1].y,path[p].x,path[p].y,glyph),
     'national PNG export leader avoids every glyph frame: '+label.name);
   for(const other of map.labels.slice(index+1))
    assert.ok(label.box.right<=other.box.left||label.box.left>=other.box.right||label.box.bottom<=other.box.top||label.box.top>=other.box.bottom,
     'national PNG export labels never overlap: '+label.name+' / '+other.name);
  }
 }
}
const squareShanghai=recordingCanvas();
drawShanghaiMap(squareShanghai,boundaries,landmarks,places,{view:'center',innerRing:true,square:true,pixelRatio:2});
assert.equal(squareShanghai.width,1104);
assert.equal(squareShanghai.height,1104,'page inner-ring map stays square while preserving its projection');

// ---------- Shanghai page maps: district layering, view Top 5, toggles and redraw ----------
{
 const top5Places=[
  {name:'榜首地点',lon:121.475,lat:31.229,count:7},
  {name:'次席地点',lon:121.37,lat:31.23,count:6},
  {name:'第三地点',lon:121.52,lat:31.24,count:5},
  {name:'第四地点',lon:121.44,lat:31.30,count:4},
  {name:'第五地点',lon:121.33,lat:31.30,count:3},
  {name:'第六地点',lon:121.50,lat:31.18,count:2},
  {name:'第七地点',lon:121.40,lat:31.20,count:1},
 ];
 const cityLayer=recordingCanvas();
 const cityLayerMarkers=drawShanghaiMap(cityLayer,boundaries,landmarks,top5Places,{
  view:'city',topPlaces:new Set(top5Places.map(point=>point.name)),
 });
 assert.equal(cityLayer._annualTopLabels.length,5,'page city view labels its visible top five places');
 assertOutlinedLeader(cityLayer);
 assert.deepEqual(new Set(cityLayer._annualTopLabels.map(label=>label.name)),new Set(top5Places.slice(0,5).map(point=>point.name)));
 assert.ok(cityLayer._annualTopLabels.every((label,index)=>label.rank===index+1));
 const cityTopLabelText=cityLayer.texts.find(entry=>entry.text==='榜首地点');
 const cityTopLabelSize=Number(/(\d+)px/.exec(cityTopLabelText?.font||'')?.[1]);
 assert.ok(cityTopLabelSize>=13&&cityTopLabelSize<=18,'page top place labels shrink to the PNG relative size');
 assert.ok(Math.abs(cityTopLabelSize/552-32/1032)<0.003,'page top label ratio follows the 1080 card PNG');
 const cityBadgeText=cityLayer.texts.find(entry=>entry.text==='1'&&/800/.test(entry.font));
 assert.ok(cityBadgeText&&Number(/(\d+)px/.exec(cityBadgeText.font)?.[1])<=14,'page top label ranking badge shrinks with the label');
 const cityDistrict=cityLayer.order.findIndex(entry=>entry.type==='text'&&entry.text==='崇明');
 const cityFill=cityLayer.order.findIndex(entry=>entry.type==='fill'&&entry.color===palette.soft);
 const cityBoundary=cityLayer.order.findIndex(entry=>entry.type==='stroke'&&entry.color===palette.mid);
 const cityMetro=cityLayer.order.findIndex(entry=>entry.type==='stroke'&&entry.color===landmarks.metro[0].color);
 const cityDot=cityLayer.order.findIndex(entry=>entry.type==='fill'&&entry.color===palette.highlight);
 const cityTop=cityLayer.order.findIndex(entry=>entry.type==='text'&&entry.text==='榜首地点');
 assert.ok(cityDistrict>=0&&cityFill>=0&&cityBoundary>=0&&cityMetro>=0&&cityDot>=0&&cityTop>=0);
 assert.ok(cityFill<cityDistrict&&cityBoundary<cityDistrict,'district names sit above district fill and boundaries');
 assert.ok(cityDistrict<cityMetro&&cityDistrict<cityDot,'foreground metro and places can cover district names');
 assert.ok(cityMetro<cityTop&&cityDot<cityTop,'top place labels sit above the foreground');
 assert.ok(cityLayer._annualTopLabels.every(label=>label.box.left>=0&&label.box.right<=552&&label.box.top>=0&&label.box.bottom<=547));
 for(const label of cityLayer._annualTopLabels){
  assert.ok(label.glyphBoxes?.length,'page Shanghai labels expose laid-out glyph boxes');
  const boxEdge=boxAnchor(label.x,label.y,label.box);
  assert.ok(Math.hypot(label.leaderEnd.x-boxEdge.x,label.leaderEnd.y-boxEdge.y)>0.5,
   'page Shanghai leader targets the text edge instead of the outer label box: '+label.name);
  assert.ok(glyphDistance(label.leaderEnd,label.glyphBoxes)<=Math.hypot(2.5,2.5),
   'page Shanghai leader keeps a small gap from the glyphs: '+label.name);
  assert.ok(label.glyphBoxes.every(glyph=>!segmentHitsRect(
   label.x,label.y,label.leaderEnd.x,label.leaderEnd.y,glyph)),'page Shanghai leader never crosses its own text');
 }
 assert.ok(cityLayerMarkers.filter(marker=>marker.rank).length===5);
 const centerLayer=recordingCanvas();
 const centerLayerMarkers=drawShanghaiMap(centerLayer,boundaries,landmarks,top5Places,{
  view:'center',topPlaces:new Set(top5Places.map(point=>point.name)),
 });
 assert.equal(centerLayer._annualTopLabels.length,5,'page core view also labels its visible top five places');
 const centerDistrict=centerLayer.order.findIndex(entry=>entry.type==='text'&&entry.text==='黄浦');
 const centerMetro=centerLayer.order.findIndex(entry=>entry.type==='stroke'&&entry.color===landmarks.metro[0].color);
 const centerDot=centerLayer.order.findIndex(entry=>entry.type==='fill'&&entry.color===palette.highlight);
 const centerTop=centerLayer.order.findIndex(entry=>entry.type==='text'&&entry.text==='榜首地点');
 assert.ok(centerDistrict>=0&&centerMetro>=0&&centerDot>=0&&centerTop>=0);
 assert.ok(centerDistrict<centerMetro&&centerDistrict<centerDot,'core district names also sit below foreground layers');
 assert.ok(centerMetro<centerTop&&centerDot<centerTop);
 assert.ok(centerLayerMarkers.length>=5);
 const twoCanvas=recordingCanvas();
 drawShanghaiMap(twoCanvas,boundaries,landmarks,top5Places.slice(0,2),{view:'city'});
 assert.equal(twoCanvas._annualTopLabels.length,2,'fewer than five visible places show only the actual count');
 const aggregateCanvas=recordingCanvas();
 const aggregateMarkers=drawShanghaiMap(aggregateCanvas,boundaries,landmarks,[
  ...top5Places,
  {name:'聚合甲',lon:121.41,lat:31.21,count:1},
  {name:'聚合乙',lon:121.4102,lat:31.2102,count:1},
 ],{view:'city',topPlaces:new Set(top5Places.map(point=>point.name)),aggregate:true});
 assert.deepEqual(new Set(aggregateCanvas._annualTopLabels.map(label=>label.name)),new Set(top5Places.slice(0,5).map(point=>point.name)));
 assert.ok(aggregateMarkers.some(marker=>marker.names?.includes('聚合甲')&&marker.names.includes('聚合乙')),'aggregation still clusters lower-ranked places');
 assert.equal(aggregateMarkers.filter(marker=>marker.name&&top5Places.slice(0,5).some(point=>point.name===marker.name)).length,5,'top five visible places stay individual markers');
 const sameNameCanvas=recordingCanvas();
 drawShanghaiMap(sameNameCanvas,boundaries,landmarks,[
  {name:'同名地点',lon:121.475,lat:31.229,count:3},
  {name:'同名地点',lon:121.48,lat:31.235,count:2},
  {name:'另一地点',lon:121.40,lat:31.25,count:1},
 ],{view:'city'});
 assert.equal(sameNameCanvas._annualTopLabels.filter(label=>label.name==='同名地点').length,1,'same-name places produce one top label');
 assert.equal(sameNameCanvas._annualTopLabels.filter(label=>label.name==='另一地点').length,1);
 const chongmingPoint={...places[2],name:'崇明热点',count:9};
 const chongmingOn=recordingCanvas(),chongmingOff=recordingCanvas();
 const onMarkers=drawShanghaiMap(chongmingOn,boundaries,landmarks,[...top5Places.slice(0,3),chongmingPoint],{view:'city',includeChongming:true});
 const offMarkers=drawShanghaiMap(chongmingOff,boundaries,landmarks,[...top5Places.slice(0,3),chongmingPoint],{view:'city',includeChongming:false});
 assert.ok(onMarkers.some(marker=>marker.name==='崇明热点'));
 assert.ok(onMarkers.some(marker=>marker.name==='榜首地点'));
 assert.ok(!offMarkers.some(marker=>marker.name==='崇明热点'),'Chongming toggle removes its marker from the city map');
 assert.ok(!chongmingOff._annualTopLabels.some(label=>label.name==='崇明热点'));
 assert.ok(chongmingOff._annualTopLabels.some(label=>label.name==='榜首地点'));
 const innerOn=recordingCanvas(),innerOff=recordingCanvas();
 const innerOnMarkers=drawShanghaiMap(innerOn,boundaries,landmarks,top5Places,{view:'center',innerRing:true});
 const innerOffMarkers=drawShanghaiMap(innerOff,boundaries,landmarks,top5Places,{view:'center',innerRing:false});
 assert.ok(innerOffMarkers.some(marker=>marker.name==='环外点位')||innerOffMarkers.some(marker=>marker.name==='第四地点'));
 assert.ok(!innerOn._annualTopLabels.some(label=>label.name==='宝山点位'||label.name==='外围点位'));
 assert.ok(innerOn._annualTopLabels.length>0&&innerOn._annualTopLabels.length<=5);
 assert.ok(innerOnMarkers.every(marker=>marker.name!=='宝山点位'&&marker.name!=='外围点位'&&marker.name!=='崇明点位'));
 const redrawCanvas=recordingCanvas();
 drawShanghaiMap(redrawCanvas,boundaries,landmarks,[
  {name:'环内点',lon:121.475,lat:31.229,count:5},
  {name:'环外点',lon:121.375,lat:31.229,count:4},
 ],{view:'center',innerRing:false});
 assert.ok(redrawCanvas._annualTopLabels.some(label=>label.name==='环外点'));
 const redrawMarkers=drawShanghaiMap(redrawCanvas,boundaries,landmarks,[
  {name:'环内点',lon:121.475,lat:31.229,count:5},
  {name:'环外点',lon:121.375,lat:31.229,count:4},
 ],{view:'center',innerRing:true});
 assert.ok(!redrawMarkers.some(marker=>marker.name==='环外点'),'inner-ring redraw drops out-of-range markers');
 assert.ok(!redrawCanvas._annualTopLabels.some(label=>label.name==='环外点'),'inner-ring redraw leaves no stale top labels');
 assert.deepEqual(redrawCanvas._annualTopLabels.map(label=>label.name),['环内点']);
 const highDpi=recordingCanvas();
 const highDpiMarkers=drawShanghaiMap(highDpi,boundaries,landmarks,top5Places,{
  view:'city',pixelRatio:2,topPlaces:new Set(top5Places.map(point=>point.name)),
 });
 assert.deepEqual([highDpi.width,highDpi.height,highDpi._logicalWidth,highDpi._logicalHeight],[1104,1094,552,547]);
 assert.deepEqual(highDpiMarkers.map(marker=>[marker.name,marker.x,marker.y]),cityLayerMarkers.map(marker=>[marker.name,marker.x,marker.y]));
 assert.ok(highDpi._annualTopLabels.every(label=>label.box.left>=0&&label.box.right<=552&&label.box.top>=0&&label.box.bottom<=547));
 assert.equal(highDpi._annualTopLabels.length,cityLayer._annualTopLabels.length);
 const jinganPlaces=[
  {name:'上海静安大悦城',lon:121.455,lat:31.235,count:12},
  {name:'静安寺',lon:121.445,lat:31.223,count:11},
  {name:'南京西路',lon:121.46,lat:31.23,count:10},
  {name:'人民广场',lon:121.475,lat:31.232,count:9},
  {name:'徐家汇',lon:121.437,lat:31.196,count:8},
  {name:'闵行观测点',lon:121.38,lat:31.11,count:7},
  {name:'陆家嘴',lon:121.506,lat:31.239,count:6},
 ];
 const jinganCanvas=recordingCanvas();
 const jinganMarkers=drawShanghaiMap(jinganCanvas,boundaries,landmarks,jinganPlaces,{
  view:'city',topPlaces:new Set(jinganPlaces.slice(0,5).map(point=>point.name)),
 });
 const jinganLabels=jinganCanvas._annualTopLabels;
 assert.equal(jinganLabels.length,5,'crowded Jing\'an top labels keep all five visible places');
 const ownMarker=name=>jinganMarkers.find(marker=>marker.name===name);
 for(const [index,label] of jinganLabels.entries()){
  const marker=ownMarker(label.name);
  assert.ok(marker,'Jing\'an label keeps its point: '+label.name);
  const boxCenter={x:(label.box.left+label.box.right)/2,y:(label.box.top+label.box.bottom)/2};
  const leaderDistance=Math.hypot(label.leaderEnd.x-label.x,label.leaderEnd.y-label.y);
  assert.ok(leaderDistance<=110,'Jing\'an label stays near its point: '+label.name+' distance='+leaderDistance.toFixed(1));
  assert.ok(Math.hypot(boxCenter.x-label.x,boxCenter.y-label.y)<=170,
   'Jing\'an label box stays in its local area: '+label.name);
  assert.ok(label.box.left>=0&&label.box.right<=552&&label.box.top>=0&&label.box.bottom<=547);
  for(const other of jinganLabels.slice(index+1))
   assert.ok(label.box.right<=other.box.left||label.box.left>=other.box.right||label.box.bottom<=other.box.top||label.box.top>=other.box.bottom,
    'Jing\'an top labels never overlap: '+label.name+' / '+other.name);
 }
 const joy=jinganLabels.find(label=>label.name==='上海静安大悦城');
 const joyMarker=ownMarker('上海静安大悦城');
 const minhangMarker=ownMarker('闵行观测点');
 if(minhangMarker){
  const joyCenter={x:(joy.box.left+joy.box.right)/2,y:(joy.box.top+joy.box.bottom)/2};
  assert.ok(Math.hypot(joyCenter.x-joyMarker.x,joyCenter.y-joyMarker.y)<Math.hypot(joyCenter.x-minhangMarker.x,joyCenter.y-minhangMarker.y),
   'Jing\'an Joy City label stays closer to Jing\'an than to Minhang');
 }
 const pngMain=recordingCanvas();
 const pngMarkers=drawShanghaiMap(pngMain,boundaries,landmarks,jinganPlaces,{
  view:'center',v3:true,districtLabels:[],detailDotRadius:5.6,pixelRatio:2,
 });
 assert.equal(pngMain._logicalWidth,590,'Shanghai PNG centre canvas keeps its projection width');
 assert.equal(pngMain._logicalHeight,547,'Shanghai PNG centre canvas keeps its projection height');
 const drawScale=Math.min(1032/pngMain.width,960/pngMain.height);
 const drawWidth=pngMain.width*drawScale,drawHeight=pngMain.height*drawScale;
 const mapRect={x:24+(1032-drawWidth)/2,y:105+(960-drawHeight)/2,width:drawWidth,height:drawHeight};
 const pngLabelCanvas=recordingCanvas();
 const pngLabelResult=v3DrawShanghaiTopLabels(pngLabelCanvas.getContext('2d'),pngMarkers,{
  mapRect,logicalWidth:pngMain._logicalWidth,logicalHeight:pngMain._logicalHeight,districtLabels:[],
  avoidRects:[{x:mapRect.x+mapRect.width-244,y:mapRect.y-2,width:250,height:250}],onlyRanked:true,limit:5,labelScale:1,
 });
 assert.equal(pngLabelResult.labels.length,5,'Shanghai PNG export labels only the same top five place ranks as the page');
 assert.deepEqual(pngLabelResult.labels.map(label=>label.name),jinganPlaces.slice(0,5).map(place=>place.name));
 const pngScale=mapRect.width/pngMain._logicalWidth;
 for(const [index,label] of pngLabelResult.labels.entries()){
  const marker=pngMarkers.find(point=>point.name===label.name);
  assert.ok(marker,label.name+' PNG label keeps its marker');
  const expected={x:mapRect.x+marker.x*pngScale,y:mapRect.y+marker.y*pngScale};
  assert.ok(Math.abs(label.x-expected.x)<0.01&&Math.abs(label.y-expected.y)<0.01,'Shanghai PNG label leader starts at its projected marker: '+label.name);
  const cx=(label.box.left+label.box.right)/2,cy=(label.box.top+label.box.bottom)/2;
  assert.ok(Math.hypot(cx-expected.x,cy-expected.y)<=170,'Shanghai PNG label stays near its marker: '+label.name);
  assert.ok(label.box.left>=mapRect.x&&label.box.right<=mapRect.x+mapRect.width&&label.box.top>=mapRect.y&&label.box.bottom<=mapRect.y+mapRect.height);
  assert.ok(label.leaderEnd.x>=label.box.left&&label.leaderEnd.x<=label.box.right&&label.leaderEnd.y>=label.box.top&&label.leaderEnd.y<=label.box.bottom);
  for(const other of pngLabelResult.labels.slice(index+1))
   assert.ok(label.box.right<=other.box.left||label.box.left>=other.box.right||label.box.bottom<=other.box.top||label.box.top>=other.box.bottom,
    'Shanghai PNG labels never overlap: '+label.name+' / '+other.name);
 }
}

// ---------- Aggregation: same-period vs whole-year deltas (synthetic data) ----------
const {createAnnualData}=await import('../ui/annual-data.js');
const day=(year,month,date)=>new Date(year,month-1,date);
const mkEvent=(year,month,date,places=[],partners=[])=>({
 start:day(year,month,date),end:day(year,month,date+1),places,partners,title:'合成事件',
});
function annualHarness(events,{
 yearMin,yearMax,now,split=false,merge=false,
 china=null,boundaries:mapBoundaries=null,baseCoords=new Map(),positions=new Map(),
}={}){
 const flags={'split-trip-days':split,'merge-same-day':merge};
 const $=id=>({checked:Boolean(flags[id]),value:''});
 return createAnnualData({
  $,
  ensureTimelineYears(){},
  ensureTimeline(){},
  expand(){throw new Error('unexpected expand outside timeline range');},
  applyRules(list){return {events:list};},
  getSource(){return [];},
  getTimelineEvents(){return events;},
  getYearBounds(){return {yearMin,yearMax};},
  getRules(){return {};},
  getChina(){return china;},
  getCityBoundaries(){return mapBoundaries;},
  getBaseCoords(){return baseCoords;},
  pos(name){return positions.get(name)||null;},
  getAvailableYears(){return [];},
  activityStats(evs,rows,places){
   return [
    ['事件',evs.length],
    ['天数',new Set(rows.map(row=>row.day)).size],
    ['地点',places.size],
    ['同伴',new Set(rows.flatMap(row=>row.event.partners)).size],
   ];
  },
  getNow:()=>now,
 });
}

// Unfinished current year without future events: compare with the previous
// year's same cutoff, not with the whole previous year.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2023,5,1,['甲']),
  mkEvent(2024,1,10,['甲']),
  mkEvent(2024,3,5,['甲']),
  mkEvent(2024,12,20,['甲']), // after the same-period cutoff, must be ignored
  mkEvent(2025,1,10,['甲']),
  mkEvent(2025,3,5,['甲']),
  mkEvent(2025,6,1,['甲']),
  mkEvent(2025,6,15,['甲']), // today still counts, it is not a future event
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const period=data.reviewPeriod('2025-01-01','2025-12-31',false);
 const report=data.annualStats(period,false);
 assert.equal(report.stats.find(([label])=>label==='事件')[1],4,'current-year events are not truncated');
 assert.equal(report.deltaBasis,'same-period');
 assert.equal(report.delta,2,'4 this year vs 2 before the same cutoff last year');
 assert.deepEqual(report.comparison,{
  basis:'same-period',
  previous:{events:2,days:2,places:1,partners:0},
  current:{events:4,days:4,places:1,partners:0},
 },'all four metrics use the same same-period baseline');
}

// A finished year still compares with the whole previous year.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2022,5,1,['甲']),
  mkEvent(2023,1,1,['甲']),
  mkEvent(2023,6,1,['甲']),
  mkEvent(2024,1,1,['甲']),
  mkEvent(2024,6,1,['甲']),
  mkEvent(2024,12,20,['甲']),
 ];
 const data=annualHarness(events,{yearMin:2022,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2024-01-01','2024-12-31',false),false);
 assert.equal(report.stats.find(([label])=>label==='事件')[1],3);
 assert.equal(report.deltaBasis,'year');
 assert.equal(report.delta,1,'3 whole-year events vs 2 the year before');
 assert.deepEqual(report.comparison,{
  basis:'year',
  previous:{events:2,days:2,places:1,partners:0},
  current:{events:3,days:3,places:1,partners:0},
 },'finished year compares all four metrics against the whole previous year');
}

// Comparison totals include places and partners with the same occurrence-row口径.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2022,5,1,['甲'],['A']),
  mkEvent(2023,5,1,['甲'],['A']),
  mkEvent(2024,1,1,['甲'],['A']),
  mkEvent(2024,5,1,['乙'],['A','B']),
  mkEvent(2025,1,1,['甲'],['A']),
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2024-01-01','2024-12-31',false),false);
 assert.equal(report.deltaBasis,'year');
 assert.deepEqual(report.comparison,{
  basis:'year',
  previous:{events:1,days:1,places:1,partners:1},
  current:{events:2,days:2,places:2,partners:2},
 },'comparison counts places and distinct partners from the same review rows');
}

// A current year with a scheduled future event is not compared at all, so it can
// never be mixed with future data.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2023,5,1,['甲']),
  mkEvent(2024,1,10,['甲']),
  mkEvent(2025,1,10,['乙']), // a genuinely new place
  mkEvent(2025,7,1,['乙']), // future
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(report.delta,null);
 assert.equal(report.deltaBasis,null);
 assert.equal(report.comparison,null,'future events hide the comparison');
 assert.equal(report.newPlaces.length,1,'new places are still reported');
}

// Cross-year custom periods never compare with another period.
{
 const now=day(2025,6,15);
 const events=[mkEvent(2024,6,1,['甲']),mkEvent(2024,12,1,['乙'])];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2024-06-01','2024-08-01',true),false);
 assert.equal(report.delta,null);
 assert.equal(report.deltaBasis,null);
 assert.equal(report.comparison,null,'custom periods hide the comparison');
 assert.deepEqual(report.newPlaces,[]);
}

// Insufficient history (data only starts after the previous year begins) hides
// the comparison instead of reporting a misleading jump.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2024,2,1,['甲']), // earliest data is already inside the previous year
  mkEvent(2025,1,10,['甲']),
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(report.delta,null);
 assert.equal(report.deltaBasis,null);
 assert.equal(report.comparison,null,'insufficient history hides the comparison');
}

// Split-by-day: a cross-year trip and an overlapping ordinary multi-day event
// are each counted once from their valid in-range rows, anchored to their first
// in-range day/month. An ordinary event still counts once per occurrence while
// every covered in-range day is an active day.
const crossYearTrip={
 title:'跨年之旅',start:day(2025,12,31),end:day(2026,1,3),
 places:['丙地','甲地','乙地'],partners:['同伴'],
 note:'【12/31】\nPlace：丙地\n【1/1】\nPlace：甲地\n【1/2】\nPlace：乙地',
};
const crossYearStray={
 title:'跨界普通事件',start:day(2025,12,31),end:day(2026,1,3),places:['辛地'],partners:['路人'],
};
{
 const now=day(2026,6,15);
 const data=annualHarness([crossYearTrip,crossYearStray],{yearMin:2025,yearMax:2026,now,split:true});
 const report=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),false);
  assert.equal(
   report.stats.find(([label])=>label==='事件')[1],
   2,
   'the cross-year trip and overlapping non-trip each count once',
  );
  assert.deepEqual(report.details.categories,[['旅行',1]],'the cross-in trip still ranks under its category');
  assert.deepEqual(report.months.slice(0,3),[2,0,0],'both events are anchored to their first January day');
  assert.equal(report.stats.find(([label])=>label==='天数')[1],2,'only the two January days count');
  assert.equal(report.stats.find(([label])=>label==='地点')[1],3,'places count once per occurrence and stay anchored in January');
  assert.equal(report.stats.find(([label])=>label==='同伴')[1],2);
  const custom=data.annualStats(data.reviewPeriod('2026-01-01','2026-03-31',true),false);
  assert.equal(custom.stats.find(([label])=>label==='事件')[1],2,'custom ranges use the same口径');
  assert.deepEqual(custom.months.slice(0,3),[2,0,0]);
  // Without splitting, the trip follows its start date and belongs to 2025.
  const off=annualHarness([crossYearTrip,crossYearStray],{yearMin:2025,yearMax:2026,now,split:false});
  const offReport=off.annualStats(off.reviewPeriod('2026-01-01','2026-12-31',false),false);
  assert.equal(offReport.stats.find(([label])=>label==='事件')[1],1,'without splitting the trip stays under its start year while the ordinary event still overlaps into 2026');
}

// Year-over-year uses the same rows-based口径, so a trip crossing into the
// previous year is counted once there too.
{
 const now=day(2027,6,15);
 const previousTrip={
  title:'跨年之旅',start:day(2024,12,31),end:day(2025,1,3),places:['戊地'],partners:['同伴'],note:'',
 };
 const currentTrip={
  title:'跨年之旅',start:day(2025,12,31),end:day(2026,1,3),places:['己地'],partners:['同伴'],note:'',
 };
 const data=annualHarness([previousTrip,currentTrip],{yearMin:2024,yearMax:2026,now,split:true});
 const report=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),false);
 assert.equal(report.stats.find(([label])=>label==='事件')[1],1);
 assert.equal(report.deltaBasis,'year');
 assert.equal(report.delta,-1,'the previous year counts its own cross-in trip with the same口径');
}

// New-place first dates are derived from the same occurrence rows, so the
// dialog does not need a second scan, and the counts stay unchanged.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2023,5,1,['甲']),
  mkEvent(2024,1,10,['甲']),
  mkEvent(2025,2,1,['丙']),
  mkEvent(2025,3,5,['乙']),
  mkEvent(2025,6,1,['甲']),
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(new Set(report.newPlaces),new Set(['乙','丙']));
 assert.equal(report.newPlaceFirst.get('丙'),Date.UTC(2025,1,1));
 assert.equal(report.newPlaceFirst.get('乙'),Date.UTC(2025,2,5));
 assert.ok(!report.newPlaceFirst.has('甲'),'existing place is not a new-place entry');
}

// ---------- Structured breakdown behind the inline summary (synthetic data) ----------
const withNote=(event,note)=>({...event,note});
{
 const now=day(2025,12,31);
 const events=[
  mkEvent(2025,1,5,['甲','乙'],['小赵']),
  withNote(mkEvent(2025,1,20,['甲'],['小赵']),'活动：桌游'),
  withNote(mkEvent(2025,2,2,['丙'],['小钱']),'活动：桌游'),
  withNote(mkEvent(2025,2,3,['甲'],['小赵','小钱']),'活动：看电影'),
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(report.details.categories,[['桌游',2],['电影',1]],'categories count events and reuse the activity classifier');
 assert.equal(report.details.days.total,4,'active days are deduplicated across the period');
 assert.deepEqual(report.details.days.months.slice(0,3),[2,2,0],'active days are grouped by calendar month');
 assert.equal(report.details.places.top[0][0],'甲');
 assert.equal(report.details.places.top[0][1],3);
 assert.equal(report.details.places.newCount,3,'every place first recorded this year is new');
 assert.deepEqual(report.details.places.newSamples.map(({name})=>name),['丙','甲','乙'],'new-place samples are newest first');
 assert.equal(report.details.places.newSamples[0].first,Date.UTC(2025,1,2));
 assert.deepEqual(report.details.partners,[['小赵',3],['小钱',2]],'partners are tallied per occurrence row');
 assert.doesNotThrow(()=>JSON.stringify(report.details),'the structured summary is JSON serialisable for a future PNG');
}

// Annual highlights merge mahjong into board games without changing the shared
// activity classifier or other breakdown statistics.
{
 const now=day(2025,12,31);
 const events=[
  withNote(mkEvent(2025,1,5,['甲']),'活动：桌游'),
  withNote(mkEvent(2025,1,6,['乙']),'活动：打麻将'),
  withNote(mkEvent(2025,1,7,['丙']),'活动：看电影'),
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(report.details.categories,[['桌游',2],['电影',1]],'mahjong folds into board games in annual highlights');
 assert.equal(report.details.days.total,3,'unrelated day totals stay unchanged');
 const {classifyActivity}=await import('../lib/activity.js');
 assert.equal(classifyActivity(events[1],()=>null).label,'打麻将','the shared classifier keeps its original label');
}

// Custom periods keep the same breakdown but never compare or list new places.
{
 const now=day(2025,12,31);
 const events=[mkEvent(2025,1,5,['甲'],['小赵']),mkEvent(2025,3,8,['乙'],['小钱'])];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-03-31',true),false);
 assert.equal(report.details.places.newCount,0);
 assert.deepEqual(report.details.places.newSamples,[]);
 assert.equal(report.details.days.total,2);
 assert.deepEqual(report.details.days.months.slice(0,4),[1,0,1,0],'custom ranges map rows to calendar months');
 assert.deepEqual(report.details.partners,[['小赵',1],['小钱',1]]);
}

// An empty period still exposes the same shape so the UI can render empty states.
{
 const data=annualHarness([],{yearMin:2024,yearMax:2025,now:day(2025,1,1)});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(report.details.categories,[]);
 assert.equal(report.details.days.total,0);
 assert.deepEqual(report.details.places.top,[]);
 assert.equal(report.details.places.newCount,0);
 assert.deepEqual(report.details.places.newSamples,[]);
 assert.deepEqual(report.details.partners,[]);
}

// ---------- Top-level insights: revisits, weekend days, shared months ----------
// A revisit needs a different date *and* a different event for the same main
// name; a place first recorded this period can also be a new revisit; weekend
// days are the deduplicated Sat/Sun active days; shared months count distinct
// year-months per partner, descending.
{
 const now=day(2025,12,31);
 const events=[
  mkEvent(2024,6,1,['老地方']), // history makes 老地方 old, but not a new place
  mkEvent(2025,1,4,['老地方','新聚点'],['小赵']), // Sat
  mkEvent(2025,1,5,['新聚点'],['小赵','小钱']), // Sun
  mkEvent(2025,1,10,['老地方'],['小钱']), // Fri
  mkEvent(2025,2,1,['老地方'],['小赵']), // Sat
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(new Set(report.insights.revisits),new Set(['老地方','新聚点']));
 assert.equal(report.insights.weekendDays,3,'Jan 4, Jan 5 and Feb 1 are the only deduplicated weekend active days');
 assert.deepEqual(report.insights.sharedMonths,[['小赵',2],['小钱',1]],'partners rank by distinct shared year-months');
 assert.equal(report.insights.newRevisits,1,'新聚点 is both a new place and a revisit, 老地方 is old');
}

// A multi-day trip is one event spread over several dates, so it is not a
// revisit; two events on the same day are also not a revisit (needs both).
{
 const now=day(2025,12,31);
 const trip={
  title:'丁地之旅',start:day(2025,3,8),end:day(2025,3,10),places:['丁地'],partners:[],
  note:'【3/8】\nPlace：丁地\n【3/9】\nPlace：丁地',
 };
 const data=annualHarness([
  trip,
  mkEvent(2025,4,5,['同日地']),
  mkEvent(2025,4,5,['同日地']),
 ],{yearMin:2024,yearMax:2025,now,split:true});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.ok(!report.insights.revisits.includes('丁地'),'a multi-day trip stays one event');
 assert.ok(!report.insights.revisits.includes('同日地'),'two same-day events do not revisit');
 assert.deepEqual(report.insights.revisits,[]);
}

// Custom periods still compute revisits but never derive new revisits.
{
 const now=day(2025,12,31);
 const data=annualHarness([
  mkEvent(2025,1,4,['甲地']),
  mkEvent(2025,2,8,['甲地']),
 ],{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-03-31',true),false);
 assert.deepEqual(report.insights.revisits,['甲地']);
 assert.equal(report.insights.newRevisits,null,'custom periods never compute new revisits');
}

// Shared months distinguish the same calendar month across different years.
{
 const now=day(2026,6,15);
 const data=annualHarness([
  mkEvent(2025,12,20,['戊地'],['小周']),
  mkEvent(2026,1,20,['戊地'],['小周']),
 ],{yearMin:2025,yearMax:2026,now});
 const report=data.annualStats(data.reviewPeriod('2025-12-01','2026-01-31',true),false);
assert.deepEqual(report.insights.sharedMonths,[['小周',2]],'2025-12 and 2026-01 are separate months');
}

// ---------- Footprints + Shanghai district statistics from real occurrence rows ----------
{
 const {reviewMapOptions}=await import('../ui/state.js');
 const districtPosition=(name)=>{
  const feature=boundaries.features.find(f=>f.properties.province==='上海市'&&f.properties.name===name);
  const [lon,lat]=feature.properties.center;
  const [wgsLat,wgsLon]=gcjToWgs(lat,lon);
  return {precision:'exact',lat:wgsLat,lon:wgsLon};
 };
 const baseCoords=new Map([
  ['黄浦点',{country:'中国',province:'上海市',city:'上海市',address:'上海市黄浦区合成路1号'}],
  ['徐汇点',{country:'中国',province:'上海市',city:'上海市',address:'上海市徐汇区合成路2号'}],
  ['浦东点',{country:'中国',province:'上海市',city:'上海市',address:'上海市浦东新区合成路3号'}],
  ['崇明点',{country:'中国',province:'上海市',city:'上海市',address:'上海市崇明区合成路4号'}],
  ['兜底点',{country:'中国',province:'上海市',city:'上海市',address:'上海市黄浦区兜底路5号'}],
  ['杭州点',{country:'中国',province:'浙江省',city:'杭州市',address:'浙江省杭州市合成路6号'}],
  ['东京点',{country:'日本',province:'东京都',city:'东京都',address:'日本东京都涩谷区合成街7号'}],
 ]);
 const positions=new Map([
  ['黄浦点',districtPosition('黄浦区')],
  ['徐汇点',districtPosition('徐汇区')],
  ['浦东点',districtPosition('浦东新区')],
  ['崇明点',districtPosition('崇明区')],
  ['兜底点',{precision:'exact',lat:0,lon:0}],
  ['杭州点',{precision:'exact',lat:30.2741,lon:120.1551}],
  ['东京点',{precision:'exact',lat:35.6762,lon:139.6503}],
 ]);
 const events=[
  mkEvent(2025,12,20,['黄浦点']), // earlier baseline only
  mkEvent(2026,1,10,['黄浦点','徐汇点']),
  mkEvent(2026,3,5,['徐汇点','杭州点']),
  mkEvent(2026,4,20,['浦东点','杭州点']),
  mkEvent(2026,7,15,['东京点']),
  mkEvent(2026,9,9,['兜底点','崇明点']),
 ];
 const now=day(2026,12,25);
 const options={yearMin:2025,yearMax:2026,now,china:provinces,boundaries,baseCoords,positions};
 const data=annualHarness(events,options);
 const annual=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),true);
 const shanghai=annual.footprints.cities.find(city=>city.name==='上海');
 const hangzhou=annual.footprints.cities.find(city=>city.name==='杭州');
 assert.ok(shanghai&&hangzhou,'cities are resolved from the real boundary centres');
 assert.deepEqual(shanghai.months.map(item=>[item.year,item.month]),[[2026,1],[2026,3],[2026,4],[2026,9]],'months come only from in-period rows');
 assert.equal(shanghai.days,4);
 assert.equal(hangzhou.days,2);
 assert.equal(shanghai.firstDay,Date.UTC(2026,0,10),'first visited day comes from the first in-period occurrence row');
 assert.equal(shanghai.lastDay,Date.UTC(2026,8,9));
 assert.equal(hangzhou.firstDay,Date.UTC(2026,2,5));
 assert.ok(Number.isFinite(shanghai.lon)&&Number.isFinite(shanghai.lat));
 assert.ok(shanghai.points.length>=4,'domestic city footprints keep actual place coordinates');
 assert.ok(hangzhou.points.some(point=>point.lon===120.1551&&point.lat===30.2741),'domestic place points follow the current period rows');
 assert.equal(annual.footprints.overseas.length,1);
 assert.equal(annual.footprints.overseas[0].label,'日本·东京都','overseas place is kept out of domestic map points');
 assert.deepEqual(annual.footprints.overseas[0].points,[{lon:139.6503,lat:35.6762}]);
 const sameCity=annualHarness([mkEvent(2026,7,15,['东京点','东京乙','东京概略']),mkEvent(2026,7,16,['东京点'])],{
  ...options,baseCoords:new Map([...baseCoords,['东京乙',baseCoords.get('东京点')],['东京概略',baseCoords.get('东京点')]]),
  positions:new Map([...positions,['东京乙',{precision:'exact',lat:35.7,lon:139.8}],['东京概略',{precision:'city',lat:35.6,lon:139.7}]]),
 });
 const sameCityVisits=sameCity.annualStats(sameCity.reviewPeriod('2026-01-01','2026-12-31',false),true).footprints.overseas;
 assert.equal(sameCityVisits.length,1);
 assert.equal(sameCityVisits[0].days,2);
 assert.deepEqual(sameCityVisits[0].points,[{lon:139.6503,lat:35.6762},{lon:139.8,lat:35.7}]);
 assert.deepEqual(annual.footprints.overseas[0].months.map(item=>item.month),[7]);
 assert.equal(annual.footprints.overseas[0].firstDay,Date.UTC(2026,6,15));
 assert.equal(annual.shanghaiPoints.find(point=>point.name==='徐汇点').count,2,'place frequency follows the visit count');
 assert.equal(annual.shanghaiPoints.find(point=>point.name==='黄浦点').count,1);
 assert.equal(annual.shanghaiStats.total,5);
 assert.equal(annual.shanghaiStats.unclassified,0);
 assert.deepEqual(
  Object.fromEntries(annual.shanghaiStats.districts.map(item=>[item.name,item.count])),
  {黄浦:2,徐汇:1,浦东:1,崇明:1},
  'district counts use point-in-polygon with an address fallback',
 );
 // The includeChongming layer option removes Chongming from the card's stats.
 const previous=reviewMapOptions.includeChongming;
 try{
  reviewMapOptions.includeChongming=false;
  const mainland=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),true);
  assert.equal(mainland.shanghaiStats.total,4);
  assert.ok(!mainland.shanghaiStats.districts.some(item=>item.name==='崇明'));
  assert.equal(mainland.footprints.cities.find(city=>city.name==='上海').months.length,4,'footprints stay independent of map visibility');
 }finally{
  reviewMapOptions.includeChongming=previous;
 }
 // Cross-year custom period keeps both years on the same city's months.
 const crossEvents=[
  mkEvent(2025,12,20,['黄浦点']),
  mkEvent(2026,1,10,['黄浦点']),
  mkEvent(2026,1,20,['杭州点']),
 ];
 const crossData=annualHarness(crossEvents,options);
 const crossReport=crossData.annualStats(crossData.reviewPeriod('2025-12-01','2026-01-31',true),true);
 const crossShanghai=crossReport.footprints.cities.find(city=>city.name==='上海');
 assert.deepEqual(crossShanghai.months.map(item=>[item.year,item.month]),[[2025,12],[2026,1]]);
 assert.equal(crossShanghai.firstDay,Date.UTC(2025,11,20));
 assert.equal(crossShanghai.lastDay,Date.UTC(2026,0,10));
 assert.equal(formatVisitMonths(crossShanghai.months,{includeYear:true}),'2025.12–2026.1');
 // Unknown places never invent coordinates or districts.
 const unknownData=annualHarness([mkEvent(2026,5,1,['未知地'])],options);
 const unknownReport=unknownData.annualStats(unknownData.reviewPeriod('2026-01-01','2026-12-31',false),true);
 assert.equal(unknownReport.footprints.cities.length,0);
 assert.equal(unknownReport.footprints.overseas.length,0);
 assert.equal(unknownReport.footprints.unknownPlaces,1);
 assert.equal(unknownReport.shanghaiStats.total,0);
 const scopedCoords=new Map([
  ['仅国家',{country:'日本'}],
  ['别名中国',{country:'China',province:'浙江省',city:'杭州市'}],
  ['三无地点',{}],
  ['缺坐标日本',{country:'日本',address:'日本东京都合成区'}],
 ]);
 const scopedPositions=new Map([
  ['别名中国',{precision:'exact',lat:30.2741,lon:120.1551}],
 ]);
 const scopedData=annualHarness(
  [mkEvent(2026,7,1,['仅国家','别名中国','三无地点','缺坐标日本'])],
  {yearMin:2026,yearMax:2026,now:day(2026,12,25),china:provinces,boundaries,baseCoords:scopedCoords,positions:scopedPositions},
 );
 const scopedReport=scopedData.annualStats(scopedData.reviewPeriod('2026-01-01','2026-12-31',false),true);
 assert.ok(scopedReport.footprints.overseas.some(entry=>entry.country==='日本'),'explicit overseas country stays overseas without coordinates');
 assert.ok(scopedReport.footprints.overseas.every(entry=>entry.points.length===0));
 assert.ok(!scopedReport.footprints.overseas.some(entry=>entry.label.includes('三无地点')),'missing country and region is not guessed as overseas');
 assert.ok(!scopedReport.footprints.overseas.some(entry=>entry.country==='中国'),'China aliases are normalized before the domestic check');
 assert.ok(scopedReport.visits.provinces.has('浙江省'),'China alias with a domestic province stays domestic');
 assert.ok(!scopedReport.visits.provinces.has('东京都'),'overseas province never leaks into the national map');
 assert.equal(scopedReport.coverage,scopedReport.domesticCoverage.replace(/^/,'2个国家/地区 · '),'PNG coverage keeps countries while the interactive domestic coverage drops them');
 const emptyData=annualHarness([],options);
 const emptyReport=emptyData.annualStats(emptyData.reviewPeriod('2026-01-01','2026-12-31',false),true);
 assert.deepEqual(emptyReport.footprints,{cities:[],unlocatedCities:[],overseas:[],unknownPlaces:0});
 assert.deepEqual(emptyReport.shanghaiStats,{total:0,districts:[],unclassified:0,unlocated:0});
}

// Historical provinces: real records before the period start paint a pale
// middle fill, future plans never count, and current-period visits win.
{
 const baseCoords=new Map([
  ['沪点',{country:'中国',province:'上海市',city:'上海市'}],
  ['京点',{country:'中国',province:'北京市',city:'北京市'}],
  ['川点',{country:'中国',province:'四川省',city:'成都市'}],
  ['浙点',{country:'中国',province:'浙江省',city:'杭州市'}],
 ]);
 const positions=new Map([
  ['沪点',{precision:'exact',lat:31.23,lon:121.47}],
  ['京点',{precision:'exact',lat:39.9,lon:116.4}],
  ['川点',{precision:'exact',lat:30.67,lon:104.07}],
  ['浙点',{precision:'exact',lat:30.27,lon:120.15}],
 ]);
 const now=day(2026,12,25);
 const events=[
  mkEvent(2026,6,1,['川点']),
  mkEvent(2026,12,24,['京点']),
  mkEvent(2026,12,26,['浙点']), // future plan after today, before 2027 start
  mkEvent(2027,1,10,['川点']),
  mkEvent(2027,2,1,['沪点']),
 ];
 const data=annualHarness(events,{yearMin:2026,yearMax:2027,now,china:provinces,boundaries,baseCoords,positions});
 const report=data.annualStats(data.reviewPeriod('2027-01-01','2027-12-31',false),true);
 assert.deepEqual(report.visits.provinces,new Set(['四川省','上海市']),'current period statistics stay unchanged');
 assert.deepEqual(report.visits.historyProvinces,new Set(['北京市']),'history excludes future plans and current-period provinces');
 const historyCanvas=recordingCanvas();
 const nationalPalette=annualV3Palette('national');
 drawAnnualMap(historyCanvas,provinces,boundaries,report.visits,nationalPalette,true,false);
 assert.equal(historyCanvas.fills.filter(color=>color===nationalPalette.history).length,1,'only the historical non-current province uses the pale history fill');
 assert.ok(historyCanvas.fills.includes(nationalPalette.mid),'current visited province stays highlighted');
 assert.ok(historyCanvas.fills.includes(nationalPalette.accent),'current visited city stays the deepest fill');
 assert.ok(historyCanvas.fills.includes(nationalPalette.soft),'never-visited provinces keep the base fill');
 const priorityCanvas=recordingCanvas();
 drawAnnualMap(priorityCanvas,provinces,boundaries,{
  ...report.visits,historyProvinces:new Set(['四川省','北京市']),
 },nationalPalette,true,false);
 assert.equal(priorityCanvas.fills.filter(color=>color===nationalPalette.history).length,1,'current province overrides history fill');
}

// The memory day counts distinct valid places per daily occurrence row:
// repeated names on several events count once, days without places are ignored,
// and a tie resolves to the earliest date.
{
 const data=annualHarness([
  mkEvent(2025,6,9,['甲']),
  mkEvent(2025,6,9,['甲','乙']), // 2 distinct places
  mkEvent(2025,6,10,['丙','丁','戊']), // 3 distinct places
  mkEvent(2025,6,10,['丙']), // duplicate place does not add to the day
  mkEvent(2025,6,11,[]), // no-place day never becomes the memory day
  mkEvent(2025,6,13,['丁','戊','丙']), // ties at 3, later date loses
 ],{yearMin:2025,yearMax:2025,now:day(2025,6,11)});
 const report=data.annualStats(data.reviewPeriod('2025-06-09','2025-06-15',true),false);
 assert.deepEqual(report.mostPlacesDay,{day:Date.UTC(2025,5,10),count:3});
 assert.equal(report.monthDetails[5].places,5);
}

{
 const events=[mkEvent(2026,1,1,['甲','乙']),mkEvent(2026,1,2,['甲','丙'])];
 const positions=new Map([['甲',{precision:'exact',lat:0,lon:0}],['乙',{precision:'exact',lat:0,lon:1}],['丙',{precision:'exact',lat:99,lon:0}]]);
 const data=annualHarness(events,{yearMin:2026,yearMax:2026,now:day(2026,12,25),china:provinces,boundaries,positions});
 const run=()=>data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),true);
 const far=run().farthestPlace;
 assert.equal(far.name,'乙');
 assert.ok(Math.abs(far.km-111.195)<0.001);
 assert.equal(
  data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),false).farthestPlace.name,
  '乙',
  'summary without maps still exposes the farthest place for the memory card',
 );
 positions.delete('甲');
 assert.equal(run().farthestPlace,null);
}

// Normalised spelling variants of one place dedupe inside a day; ties pick the
// earliest day in the selected period; periods without any place return null.
{
 const events=[
  mkEvent(2026,4,9,['甲','甲 ','Ａ']),
  mkEvent(2026,4,9,['a']),
  mkEvent(2026,4,6,['甲','乙']),
  mkEvent(2026,4,7,[]),
 ];
 const data=annualHarness(events,{yearMin:2026,yearMax:2026,now:day(2026,12,25)});
 const run=(a,b)=>data.annualStats(data.reviewPeriod(a,b,true),false).mostPlacesDay;
 assert.deepEqual(run('2026-04-01','2026-04-30'),{day:Date.UTC(2026,3,6),count:2});
 assert.deepEqual(run('2026-04-07','2026-04-30'),{day:Date.UTC(2026,3,9),count:2});
 assert.equal(run('2026-05-01','2026-05-31'),null);
}

// Split-trip daily rows feed the same distinct-place count as ordinary days.
{
 const trip={
  title:'丁地之旅',start:day(2026,5,1),end:day(2026,5,3),places:['甲','乙','丙'],partners:[],
  note:'【5/1】\nPlace：甲\n【5/2】\nPlace：乙；丙',
 };
 const data=annualHarness([trip,mkEvent(2026,5,1,['甲','丁'])],{
  yearMin:2026,yearMax:2026,now:day(2026,12,25),split:true,
 });
 const report=data.annualStats(data.reviewPeriod('2026-05-01','2026-05-31',true),false);
 assert.deepEqual(report.mostPlacesDay,{day:Date.UTC(2026,4,1),count:2});
}

// A single open shares occurrence rows, stats and map-late work; input changes invalidate it.
{
 const events=[mkEvent(2026,1,1,['甲','乙']),mkEvent(2026,1,2,['甲']),mkEvent(2026,1,3,['丙'])];
 const flags={'split-trip-days':false,'merge-same-day':false};
 const rules={};
 const source=[];
 const baseCoords=new Map();
 let currentEvents=events;
 const data=createAnnualData({
  $:id=>({checked:Boolean(flags[id]),value:''}),
  ensureTimelineYears(){},ensureTimeline(){},
  expand(){throw new Error('unexpected expand');},
  applyRules(list){return {events:list};},
  getSource(){return source;},
  getTimelineEvents(){return currentEvents;},
  getYearBounds(){return {yearMin:2026,yearMax:2026};},
  getRules(){return rules;},
  getChina(){return null;},getCityBoundaries(){return null;},getBaseCoords(){return baseCoords;},
  pos(){return null;},
  getAvailableYears(){return [];},
  activityStats(evs,rows,places){return [['事件',evs.length],['天数',new Set(rows.map(r=>r.day)).size],['地点',places.size],['同伴',0]];},
  getNow:()=>day(2026,12,25),
 });
 const period=data.reviewPeriod('2026-01-01','2026-12-31',false);
 const first=data.annualReport(period,false);
 const repeated=data.annualReport(period,false);
 assert.equal(repeated.rows,first.rows,'same review inputs reuse occurrence rows');
 assert.equal(repeated.report,first.report,'same review inputs reuse stats');
 const withMaps=data.annualReport(period,true);
 assert.equal(withMaps.rows,first.rows,'map arrival reuses occurrence rows');
 assert.ok(Object.hasOwn(withMaps.report,'visits'),'map arrival extends the same summary');
 flags['merge-same-day']=true;
 const merged=data.annualReport(period,false);
 assert.notEqual(merged.report,first.report,'option change invalidates the review cache');
 currentEvents=[mkEvent(2026,2,1,['甲'])];
 const replaced=data.annualReport(period,false);
 assert.equal(replaced.report.stats.find(([label])=>label==='事件')[1],1,'event replacement invalidates the review cache');
 const all=annualMonthDetails(first.rows,false);
 const single=annualMonthDetail(first.rows,0,false);
 assert.deepEqual(single.events.map(item=>item.day),all.events[0].map(item=>item.day));
 assert.deepEqual(single.places,all.places[0]);
 assert.deepEqual(single.partners,all.partners[0]);
 assert.deepEqual(single.days,all.days[0]);
}

// ---------- Year-over-year comparison: four metrics only ----------
{
 const now=day(2026,6,15);
 const events=[
  mkEvent(2022,5,1,['旧游']), // history makes 旧游 not historically first
  withNote(mkEvent(2024,1,10,['常去','甲'],['常去']),'活动：桌游'),
  withNote(mkEvent(2024,2,10,['常去','上期重访'],['常去','上期重访']),'活动：桌游'),
  withNote(mkEvent(2024,3,10,['常去','上期重访'],['常去']),'活动：看电影'),
  withNote(mkEvent(2024,4,10,['常去'],[]),'活动：桌游'), // solo: never part of shared activity changes
  withNote(mkEvent(2025,1,10,['常去','今年重访','甲'],['Alice']),'活动：桌游'),
  // Multiple/alias partner names on one event count once for the activity.
  withNote(mkEvent(2025,2,10,['常去','今年重访','今年新地'],['Alice','alice','常去']),'活动：桌游'),
  withNote(mkEvent(2025,3,10,['常去','旧游'],['常去','旧游']),'活动：桌游'),
  withNote(mkEvent(2025,4,10,['常去'],[]),'活动：看电影'), // solo: excluded even though the label decreased
 ];
 const data=annualHarness(events,{yearMin:2022,yearMax:2025,now});
 const result=data.annualReport(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 const report=result.report;
 assert.equal(report.comparison.basis,'year');
 assert.equal(report.comparison.previous.events,4);
 assert.equal(report.comparison.current.events,4);
 assert.equal(report.yoyChanges,undefined,'extra YoY change groups are removed');
 assert.equal(result.previousRows,undefined,'previous-period rows are no longer exported for removed drilldowns');
 const cards=createAnnualCards({
  $:()=>({value:'15'}),entityIcon:(name,cls)=>'<svg class="'+cls+'"></svg>',getAnnualReviewMetric:()=>null,
  formatMemoryDay:()=>'',formatMemoryDistance:()=>'',annualDetailSource:()=>null,
  openAnnualEventList(){},openAnnualDay(){},openAnnualRowList(){},openPartnerDetails(){},showAnnualPlace(){},
 });
 const html=cards.annualYoyHtml(report);
 assert.match(html,/^<details id="annual-yoy" class="annual-yoy" data-yoy-basis="year"><summary><svg class="section-chevron annual-yoy-chevron"><\/svg><span class="annual-yoy-title">年度对比<\/span><\/summary>/,'comparison arrow sits before the title');
 assert.equal((html.match(/<tr data-yoy-metric=/g)||[]).length,4,'comparison keeps its four metric rows');
 assert.doesNotMatch(html,/data-yoy-detail|annual-yoy-breakdown|annual-yoy-note|新增地点|重访地点|共同活动变化|类型变化/,'extra change items and drilldown entries are removed');
 assert.doesNotMatch(html,/%|NaN|Infinity|undefined/,'no meaningless ratios or invalid numbers');
 assert.equal(report.custom,false);
}

// Zero previous base: show absolute changes only, never divide by zero.
{
 const now=day(2026,6,15);
 const events=[
  mkEvent(2023,1,1,['历史地']),
  mkEvent(2025,2,1,['新地']),
  mkEvent(2025,2,2,['新地']),
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(report.comparison.previous.events,0,'previous period may have a zero base');
 assert.equal(report.comparison.current.events,2);
 assert.equal(report.yoyChanges,undefined,'no extra change payload');
 const cards=createAnnualCards({
  $:()=>({value:'15'}),entityIcon:()=>'',getAnnualReviewMetric:()=>null,
  formatMemoryDay:()=>'',formatMemoryDistance:()=>'',annualDetailSource:()=>null,
  openAnnualEventList(){},openAnnualDay(){},openAnnualRowList(){},openPartnerDetails(){},showAnnualPlace(){},
 });
 const html=cards.annualYoyHtml(report);
 assert.doesNotMatch(html,/%|NaN|Infinity|undefined/,'zero baseline never prints percentages or NaN');
 assert.equal((html.match(/<tr data-yoy-metric=/g)||[]).length,4,'zero baseline still shows the four metric rows');
 assert.doesNotMatch(html,/新增地点|重访地点|共同活动变化|data-yoy-detail/);
}

// Same-period rule across a leap day compares Jan 1-Feb 29 with Jan 1-Feb 28.
{
 const events=[
  mkEvent(2022,12,1,['史地']),
  mkEvent(2023,2,28,['旧地']),
  mkEvent(2023,3,1,['旧地']),
  mkEvent(2024,2,29,['新地']),
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2024,now:day(2024,2,29)});
 const report=data.annualStats(data.reviewPeriod('2024-01-01','2024-12-31',false),false);
 assert.equal(report.comparison.basis,'same-period');
 assert.equal(report.comparison.previous.events,1,'Feb 28 prior year is included and Mar 1 is excluded');
 assert.equal(report.comparison.current.events,1,'leap day counts in the current period');
 assert.equal(report.yoyChanges,undefined);
}

// Custom ranges keep the existing rule: no YoY comparison.
{
 const now=day(2025,12,31);
 const data=annualHarness([
  mkEvent(2024,1,1,['甲']),
  mkEvent(2025,1,1,['甲']),
 ],{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-03-31',true),false);
 assert.equal(report.comparison,null,'custom period has no comparison');
 assert.equal(report.yoyChanges,undefined,'custom period has no YoY detail changes');
 const cards=createAnnualCards({
  $:()=>({value:'15'}),entityIcon:()=>'',getAnnualReviewMetric:()=>null,
  formatMemoryDay:()=>'',formatMemoryDistance:()=>'',annualDetailSource:()=>null,
  openAnnualEventList(){},openAnnualDay(){},openAnnualRowList(){},openPartnerDetails(){},showAnnualPlace(){},
 });
 assert.equal(cards.annualYoyHtml(report),'','custom period renders no comparison block');
}

// Map staging boundary: domestic-only periods do not need the world layer,
// while a period containing an overseas place does.
{
 const domesticBase=new Map([['甲',{location:'甲',country:'中国'}]]);
 const domesticData=annualHarness([mkEvent(2025,1,1,['甲'])],{
  yearMin:2025,yearMax:2025,now:day(2025,12,25),baseCoords:domesticBase,
 });
 const domestic=domesticData.annualStats(domesticData.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(domestic.needsWorld,false,'domestic-only periods can skip the world map layer');
 const overseasBase=new Map([
  ['甲',{location:'甲',country:'中国'}],
  ['海外点',{location:'海外点',country:'日本'}],
 ]);
 const overseasData=annualHarness([
  mkEvent(2025,1,1,['甲']),
  mkEvent(2025,2,1,['海外点']),
 ],{yearMin:2025,yearMax:2025,now:day(2025,12,25),baseCoords:overseasBase});
 const overseas=overseasData.annualStats(overseasData.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(overseas.needsWorld,true,'periods with overseas places still request the world layer');
 const coordinateBase=new Map([
  ['坐标海外点',{location:'坐标海外点',lat:'35.68',lon:'139.69',datum:'wgs84'}],
 ]);
 const coordinateData=annualHarness([mkEvent(2025,3,1,['坐标海外点'])],{
  yearMin:2025,yearMax:2025,now:day(2025,12,25),baseCoords:coordinateBase,
  positions:new Map([['坐标海外点',{lat:35.68,lon:139.69,precision:'exact'}]]),
 });
 const coordinateReport=coordinateData.annualStats(
  coordinateData.reviewPeriod('2025-01-01','2025-12-31',false),
  false,
 );
 assert.equal(
  coordinateReport.needsWorld,
  true,
  'coordinate-only overseas points still request the world layer before world inference',
 );
}
