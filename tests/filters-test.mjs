import assert from 'node:assert/strict';import {criterion,toggleCriterion,matchesFilters,searchCriterion,matchesCriterionText,criterionDisplay} from '../lib/filters.js';const e={title:'音乐节',places:['A','B'],partners:['甲','乙'],note:'周末安排'};let f=[];for(const c of [criterion('event','音乐节'),criterion('place','A'),criterion('person','甲'),criterion('person','乙')])f=toggleCriterion(f,c);assert.ok(matchesFilters(e,f));assert.ok(!matchesFilters({...e,partners:['甲']},f));assert.ok(!matchesFilters({...e,places:['B']},f));f=toggleCriterion(f,criterion('event','演唱会'));assert.ok(matchesFilters({...e,title:'演唱会'},f));for(const [scope,word,yes] of [['note','周末',true],['person','甲',true],['place','音乐节',false],['event','音乐节',true],['all','安排',true]])assert.equal(matchesFilters(e,[criterion('keyword',word,{scope})]),yes);assert.ok(matchesFilters(e,[criterion('placeGroup','区域',{values:['B','C']})]));assert.equal(toggleCriterion(f,f[0]).length,f.length-1);console.log(JSON.stringify({multiplePeopleAND:'passed',multiplePlacesAND:'passed',eventNamesOR:'passed',searchScopes:'passed',dedupAndRemove:'passed'}));

const taggedNote={...e,places:['博物馆'],partners:['甲'],note:'Partner：甲\r\nPlace: 博物馆\n需要提前预约'};
assert.ok(matchesFilters(taggedNote,[searchCriterion('note','提前预约',[])]));
assert.ok(!matchesFilters(taggedNote,[searchCriterion('note','博物馆',[])]));
assert.ok(!matchesFilters(taggedNote,[searchCriterion('note','甲',[])]));
assert.ok(matchesFilters(taggedNote,[searchCriterion('all','博物馆',[])]));

import {parseCalendar} from '../lib/core.js';
import {visibleEvents,expandVisible} from '../lib/visibility.js';
import {eventListDays,occurrenceDays} from '../lib/travel.js';
{
 const today=new Date(2025,11,31,9), tomorrow=new Date(2026,0,1), later=new Date(2025,11,31,23);
 const trip={...e,title:'合成之旅',start:new Date(2025,11,30),end:new Date(2026,0,3),
  allDay:true,note:'【12/30】\nPlace: A\n【1/1】\nPlace: B'};
 const source=[trip,{...e,start:later,end:tomorrow},{...e,start:tomorrow,end:tomorrow}];
 const view=visibleEvents(source,today);
 assert.equal(view.length,2);
 assert.equal(view[1],source[1],'today evening and exclusive midnight are retained');
 assert.equal(+view[0].end,+tomorrow);
 assert.deepEqual(view[0].places,['A']);
 assert.equal(eventListDays(view[0],trip.start,trip.end).length,2);
 assert.equal([...occurrenceDays([view[0]],trip.start,trip.end,true)].length,2);
 assert.equal(trip.end.getDate(),3);
 assert.deepEqual(visibleEvents(source,tomorrow)[0].places,['A','B']);
 const series=parseCalendar(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:fixture',
  'DTSTART:20251231T230000','DTEND:20260101T020000','RRULE:FREQ=DAILY;COUNT=2',
  'SUMMARY:fixture','END:VEVENT','END:VCALENDAR'].join('\r\n'));
 const expanded=now=>expandVisible(series,today,trip.end,true,now).events;
 assert.equal(expanded(today).length,1);
 assert.equal(+expanded(today)[0].end,+tomorrow);
 assert.equal(expanded(tomorrow).length,2,'re-expansion retains the next occurrence');
 assert.equal(expandVisible(series,tomorrow,trip.end,true,today).events.length,0);
}

const exact=searchCriterion('place','a',[e]);
assert.equal(exact.id,criterion('place','A').id);
assert.deepEqual(criterionDisplay(exact),{label:'地点',icon:'place',value:'A'});
assert.ok(!matchesFilters({...e,places:['Annex']},[exact]));
const partial=searchCriterion('person','张',[{...e,partners:['张三']}]);
assert.equal(partial.kind,'person');
assert.ok(matchesFilters({...e,partners:['张三']},[partial]));
assert.ok(matchesCriterionText(partial,'person','张三'));
assert.ok(!matchesCriterionText(partial,'place','张三'));
const title=searchCriterion('event','演唱',[{...e,title:'[演唱]音乐节'}]);
assert.ok(!matchesFilters({...e,title:'[演唱]音乐节'},[title]));
assert.equal(criterionDisplay(searchCriterion('all','周末',[e])).label,'关键词');

const accented={...e,title:'[展览]Pokémon'};
const pokemon=searchCriterion('event','Pokemon',[accented]);
assert.equal(pokemon.value,'Pokémon');
assert.ok(matchesFilters(accented,[pokemon]));
assert.ok(matchesFilters(accented,[searchCriterion('all','Pokemon',[accented])]));
const plain={...e,title:'Pokemon'};
const both=searchCriterion('event','Pokemon',[accented,plain]);
assert.ok(matchesFilters(accented,[both])&&matchesFilters(plain,[both]));
assert.ok(!matchesFilters(accented,[criterion('event','Pokemon')]));
const dated={...e,start:new Date(2026,3,4,12)};
const week=criterion('time','5',{scope:'weekday',label:'星期六'});
const year=criterion('time','2026',{scope:'year',label:'2026年'});
const months=[criterion('time','3',{scope:'month',label:'3月'}),criterion('time','4',{scope:'month',label:'4月'})];
assert.ok(matchesFilters(dated,[year,week,...months]));
assert.ok(!matchesFilters(dated,[year,week,months[0]]));
assert.ok(!matchesFilters(dated,[week,criterion('time','5',{scope:'date'})]));
assert.equal(criterionDisplay(year).icon,'event');
assert.equal(criterionDisplay(searchCriterion('all','周末',[])).icon,'search');

const noon=criterion('time','12',{scope:'hour'});
assert.ok(matchesFilters(dated,[noon,year]));
assert.ok(!matchesFilters({...dated,allDay:true},[noon]));
assert.ok(!matchesFilters(dated,[criterion('time','11',{scope:'hour'})]));

const region=criterion('placeGroup','cn:130100',{scope:'city',label:'同名市（甲省）',matchPlace:(name)=>name==='B'});
assert.ok(matchesFilters(e,[region]));
assert.ok(!matchesFilters({...e,places:['A']},[region]));
assert.equal(criterionDisplay(region).value,'同名市（甲省）');

// Exact partner identity keeps case variants separate until an alias merge is
// confirmed; free search still folds case/width and matches both people.
const aliceEvent={...e,title:'Alice 事件',partners:['Alice']};
const lowerEvent={...e,title:'alice 事件',partners:['alice']};
const exactAlice=criterion('person','Alice');
assert.notEqual(exactAlice.id,criterion('person','alice').id,'exact partner criteria keep distinct identities');
assert.ok(matchesFilters(aliceEvent,[exactAlice]));
assert.ok(!matchesFilters(lowerEvent,[exactAlice]),'clicking Alice does not include alice');
assert.ok(matchesFilters(lowerEvent,[criterion('person','alice')]));
const looseAlice=searchCriterion('person','Alice',[aliceEvent,lowerEvent]);
assert.equal(looseAlice.kind,'person');
assert.equal(looseAlice.folded,true,'free search for a case variant matches both people');
assert.ok(matchesFilters(aliceEvent,[looseAlice])&&matchesFilters(lowerEvent,[looseAlice]));
const uniqueAlice=searchCriterion('person','ALICE',[aliceEvent]);
assert.equal(uniqueAlice.folded,undefined);
assert.ok(matchesFilters(aliceEvent,[uniqueAlice]),'a unique case-folded match resolves to the original name');
assert.ok(!matchesFilters({...aliceEvent,partners:['alice']},[uniqueAlice]));
assert.equal(looseAlice.value,'Alice','the queried original name is preserved');
assert.ok(!matchesFilters({...aliceEvent,partners:['Aliceanne']},[searchCriterion('person','Alice',[aliceEvent])]));
assert.ok(matchesFilters({...aliceEvent,partners:['Alicia']},[searchCriterion('person','ali',[aliceEvent,lowerEvent])]));
