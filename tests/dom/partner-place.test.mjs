import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDom} from './setup.mjs';
import {compact} from '../../lib/place-name.js';

const window=setupDom(`
 <dialog id="partner-detail-dialog"><h2 id="partner-detail-title"></h2>
  <button id="partner-detail-filter"></button><button id="partner-detail-close"></button>
  <button id="partner-detail-merge"></button><div id="partner-detail-body"></div></dialog>
 <dialog id="event-detail-dialog"></dialog>
 <dialog id="place-detail-dialog"><h2 id="place-detail-title"></h2>
  <div id="place-detail-actions"></div><div id="place-detail-body"></div></dialog>
`);
for(const dialog of document.querySelectorAll('dialog')){
 if(typeof dialog.showModal!=='function')dialog.showModal=function(){this.setAttribute('open','');};
 if(typeof dialog.close!=='function')dialog.close=function(){this.removeAttribute('open');};
}

const day=(year,month,date)=>Date.UTC(year,month-1,date);
const makeEvent=(title,partners,places,start)=>({title,partners,places,start,note:''});
const alicePark=makeEvent('Alice 公园',['Alice'],['公园'],new Date(2026,0,1,10));
const aliceCafe=makeEvent('Alice 咖啡馆',['Alice'],['咖啡馆'],new Date(2026,0,2,10));
const aliceOldPark=makeEvent('Alice 旧公园',['Alice'],['公园'],new Date(2025,5,1,10));
const bobPark=makeEvent('Bob 公园',['Bob'],['公园'],new Date(2026,0,3,10));
const rows=[
 {event:alicePark,day:day(2026,1,1),places:['公园']},
 // Coverage-only day of the same multi-day occurrence must not match a partner/place again.
 {event:alicePark,day:day(2026,1,2),places:[],partners:[]},
 {event:aliceCafe,day:day(2026,1,2),places:['咖啡馆']},
 {event:bobPark,day:day(2026,1,3),places:['公园']},
];
const allRows=[...rows,{event:aliceOldPark,day:day(2025,6,1),places:['公园']}];

test('partner detail common place opens the same partner and place rows in current and all scopes',async()=>{
 const {createPartnerDetail}=await import('../../ui/partner-detail.js');
 const opened=[];
 const ui=createPartnerDetail({
  $:id=>document.getElementById(id),
  allCountedRows:()=>allRows,
  currentCountedRows:()=>rows,
  showAnnualPlace:(name,options)=>opened.push({name,options}),
  showEventDetails(){},eventDetail:{close(){}},filterFromEventDetail(){},setEntityFilter(){},
 });
 ui.openPartnerDetails('Alice');
 const body=document.getElementById('partner-detail-body');
 const park=()=>[...body.querySelectorAll('[data-partner-place]')].find(button=>button.textContent==='公园');
 assert.equal(park().onclick!==undefined,true);
 park().onclick();
 assert.equal(opened.at(-1).name,'公园');
 assert.equal(opened.at(-1).options.source.partner,'Alice','place detail keeps the joint partner identity');
 assert.deepEqual(opened.at(-1).options.source.rows.map(row=>row.event.title).sort(),['Alice 公园','Alice 咖啡馆'],'current scope keeps only Alice occurrences without Bob or coverage-only rows');
 assert.deepEqual(opened.at(-1).options.source.allRows.map(row=>row.event.title).sort(),['Alice 公园','Alice 咖啡馆','Alice 旧公园'],'all scope keeps partner-filtered history');
 const scopeAll=body.querySelector('[data-partner-scope="all"]');
 scopeAll.onclick();
 park().onclick();
 assert.equal(opened.at(-1).options.source.rows.length,3,'all scope query includes all partner rows');
 assert.ok(!opened.at(-1).options.source.allRows.some(row=>row.event.partners.includes('Bob')),'other partners never leak into the intersection');
});

test('partner+place place detail keeps both scope intersections and applies a removable joint filter',async()=>{
 const {createPlaceInsights}=await import('../../ui/place-insights.js');
 const filtered=[];
 const historyFromRows=(name,sourceRows)=>{
  const records=sourceRows.filter(row=>(row.places||[]).includes(name));
  const days=records.map(row=>row.day);
  return {count:records.length,first:Math.min(...days),last:Math.max(...days),records};
 };
 const placeInsights=createPlaceInsights({
  syncSearchClear(){},
  $:id=>document.getElementById(id),
  E:value=>String(value??''),
  entityIcon:()=>'',
  emptyState:()=>'',
  getPlaces:()=>new Map(),
  getLibraryPlaces:()=>new Map(),
  getTotalPlaces:()=>0,
  hasActiveFilters:()=>false,
  getHistory:name=>({count:99,first:day(2026,1,1),last:day(2026,1,3),records:rows.filter(row=>(row.places||[]).includes(name))}),
  historyFromRows,
  isLoading:()=>false,
  hasExcludedMatch:()=>false,
  animateResults(){},
  getBaseCoords:()=>new Map(),
  normalizePlace:compact,
  pos:()=>null,
  isClosed:()=>false,
  placeTypes:{},
  isExcluded:()=>false,
  placeGlyph:()=>'',
  countryFlag:()=>'',
  coordinateLabel:()=>'',
  fuzzyMatch:()=>false,
  openEvent(){},
  locatePlace(){},
  locateRegion(){},
  filterPlace(){},
  filterPartnerPlace:(place,partner,event)=>filtered.push({place,partner,event}),
  filterRegion(){},
  filterType(){},
  filterBusinessArea(){},
  canEdit:()=>false,
  onFiltersChanged(){},
  clearFilters(){},
  openSourceSettings(){},
  editPlace(){},
 });
 const source={rows:[rows[0]],allRows:[allRows[0],allRows[4]],partner:'Alice'};
 placeInsights.showPlace('公园',{trigger:document.getElementById('place-detail-actions'),source});
 const body=document.getElementById('place-detail-body');
 const eventRows=()=>body.querySelectorAll('[data-insight-event]');
 assert.equal(eventRows().length,1,'current scope shows only Alice+公园 occurrences, not Bob or same-event coverage day');
 assert.equal(eventRows()[0].dataset.insightEvent,'0');
 const allScope=body.querySelector('[data-visit-scope-key="all"]');
 allScope.onclick();
 assert.equal(eventRows().length,2,'all scope keeps the partner constraint instead of using full-library history');
 const activeScope=body.querySelector('[data-visit-scope-key="all"]');
 assert.notEqual(activeScope,allScope,'the replacement scope button takes over');
 assert.equal(document.activeElement,activeScope,'focus follows the active place scope');
 const firstAllEvent=eventRows()[0];
 activeScope.click();
 assert.equal(eventRows()[0],firstAllEvent,'activating the selected scope leaves the detail intact');
 body.querySelector('[data-visit-scope-key="current"]').click();
 assert.equal(eventRows().length,1,'the replacement control switches back to the current intersection');
 assert.equal(document.activeElement.dataset.visitScopeKey,'current');
 const filterButton=document.getElementById('place-detail-actions').querySelector('[data-insight-filter]');
 filterButton.onclick({detail:0});
 assert.equal(filtered.length,1);
 assert.equal(filtered[0].place,'公园');
 assert.equal(filtered[0].partner,'Alice');
 assert.equal(filtered[0].event.detail,0,'keyboard activation is forwarded');
});

test('partner detail pages events at 50 rows, keeps full counts, resets on scope/partner and preserves nested return',async()=>{
 const {createPartnerDetail}=await import('../../ui/partner-detail.js');
 const openedEvents=[];
 const eventDialog=document.getElementById('event-detail-dialog');
 const ui=createPartnerDetail({
  $:id=>document.getElementById(id),
  allCountedRows:()=>allRowsForPaging,
  currentCountedRows:()=>rowsForPaging,
  showAnnualPlace(){},
  showEventDetails:(event,trigger,options)=>{
   openedEvents.push({event,trigger,options});
   eventDialog.open=true;
  },
  eventDetail:{close(){eventDialog.open=false;}},
  filterFromEventDetail(){},setEntityFilter(){},
 });
 const makeRows=(prefix,count,dayOffset=0,extraPlaces=false,partner='Alice')=>Array.from({length:count},(_,i)=>{
  const event=makeEvent(prefix+' '+i,[partner],extraPlaces?['公园','咖啡馆']:i%2?['公园']:['咖啡馆'],new Date(2026,0,1+i+dayOffset,10));
  return {event,day:day(2026,1,1+i+dayOffset),places:event.places};
 });
 const bobRows=makeRows('Bob',60,100,false,'Bob');
 const rowsForPaging=[...bobRows,...makeRows('分页事件',125)];
 const allRowsForPaging=[
  ...makeRows('全库事件',30,200,true),
  ...rowsForPaging,
 ];
 ui.openPartnerDetails('Alice');
 const body=document.getElementById('partner-detail-body');
 const eventButtons=()=>[...body.querySelectorAll('[data-partner-event]')];
 const more=()=>body.querySelector('[data-partner-more]');
 assert.equal(eventButtons().length,50,'first page renders only 50 event rows');
 assert.equal(more()?.textContent,'加载更多事件（剩余 75）');
 assert.match(body.innerHTML,/相关事件：<\/strong>125件<\/h4>/,'heading keeps full event count');
 assert.equal(body.querySelectorAll('[data-partner-place]').length,2,'common places cover the full model');
 assert.match(body.innerHTML,/partner-place-count">63次<\/span>/,'common place counts cover all rows');
 const firstRow=eventButtons()[0];
 more().focus();
 assert.equal(document.activeElement,more());
 more().onclick();
 assert.equal(eventButtons().length,100,'second page appends another 50 rows');
 assert.equal(eventButtons()[0],firstRow,'append keeps existing row nodes');
 assert.equal(more()?.textContent,'加载更多事件（剩余 25）');
 assert.equal(document.activeElement,more(),'focus stays on load-more while more remain');
 more().onclick();
 assert.equal(eventButtons().length,125,'final page loads the remaining rows');
 assert.equal(more(),null,'load-more disappears at the end');
 assert.deepEqual(eventButtons().map(button=>Number(button.dataset.partnerEvent)),Array.from({length:125},(_,i)=>i));
 assert.equal(document.activeElement,eventButtons()[100],'focus moves to the first newly appended row when exhausted');
 eventButtons()[60].onclick();
 assert.equal(openedEvents.length,1);
 assert.equal(openedEvents[0].options.day,day(2026,1,65),'paged event button keeps its model index');
 assert.equal(eventDialog.open,true);
 // Returning from a nested event detail for the same partner keeps pagination, scroll and focus target.
 const list=body.querySelector('[data-partner-list="events"]');
 list.scrollTop=87;
 eventDialog.open=true;
 ui.openPartnerDetails('Alice');
 assert.equal(eventDialog.open,false,'nested partner return closes the event detail');
 assert.equal(eventButtons().length,125,'same-partner nested return keeps loaded pages');
 assert.equal(body.querySelector('[data-partner-list="events"]').scrollTop,87,'nested return restores scroll');
 assert.equal(document.activeElement,document.getElementById('partner-detail-filter'),'nested return focuses the header filter');
 // Switching scope resets to the first page while all-scope counts cover full history.
 ui.openPartnerDetails('Alice');
 body.querySelector('[data-partner-scope="all"]').onclick();
 assert.equal(eventButtons().length,50,'scope switch resets paging to 50 rows');
 assert.equal(document.activeElement.dataset.partnerScope,'all','scope switch focuses the replacement control');
 assert.equal(body.querySelector('[data-partner-list="events"]').scrollTop,87,'scope switch retains event scroll');
 assert.match(body.innerHTML,/相关事件：<\/strong>155件<\/h4>/,'all scope keeps full all-history count');
 assert.equal(more()?.textContent,'加载更多事件（剩余 105）');
 // Switching partner resets paging as well.
 ui.openPartnerDetails('Bob');
 assert.equal(eventButtons().length,50,'new partner resets paging to 50 rows');
 assert.match(body.innerHTML,/相关事件：<\/strong>60件<\/h4>/);
 assert.equal(more()?.textContent,'加载更多事件（剩余 10）');
});

test('partner related events and places page inside their own list rows without extra sections',async()=>{
 const {createPartnerDetail}=await import('../../ui/partner-detail.js');
 const rows=Array.from({length:60},(_,i)=>{
  const place='分页地点'+i;
  const event=makeEvent('分页活动'+i,['Alice'],[place],new Date(2026,0,1+i,10));
  return {event,day:day(2026,1,1+i),places:[place]};
 });
 const ui=createPartnerDetail({
  $:id=>document.getElementById(id),
  allCountedRows:()=>rows,
  currentCountedRows:()=>rows,
  showAnnualPlace(){},
  showEventDetails(){},eventDetail:{close(){}},filterFromEventDetail(){},setEntityFilter(){},
 });
 ui.openPartnerDetails('Alice');
 const body=document.getElementById('partner-detail-body');
 const events=body.querySelector('#partner-events-list');
 const places=body.querySelector('#partner-places-list');
 const eventMore=()=>events.querySelector('[data-partner-more="events"]');
 const placeMore=()=>places.querySelector('[data-partner-more="places"]');
 assert.equal(events.querySelectorAll('[data-partner-event]').length,50,'events keep the first 50-row page');
 assert.equal(places.querySelectorAll('[data-partner-place]').length,50,'related places render their own first 50-row page');
 assert.equal(eventMore()?.textContent,'加载更多事件（剩余 10）');
 assert.equal(placeMore()?.textContent,'加载更多地点（剩余 10）');
 assert.equal(eventMore()?.parentElement,events,'event load-more sits inside the event list');
 assert.equal(placeMore()?.parentElement,places,'place load-more sits inside the place list');
 assert.equal(eventMore()?.previousElementSibling?.querySelector('[data-partner-event]')!==null,true,'event load-more follows the event rows');
 assert.equal(placeMore()?.previousElementSibling?.querySelector('[data-partner-place]')!==null,true,'place load-more follows the place rows');
 assert.equal(body.querySelectorAll('section > [data-partner-more]').length,0,'load-more buttons stay out of section height');
 events.scrollTop=31;
 eventMore().onclick();
 assert.equal(events.querySelectorAll('[data-partner-event]').length,60,'event load-more appends the remaining rows in place');
 assert.equal(eventMore(),null,'event load-more disappears once exhausted');
 assert.equal(events.scrollTop,31,'event load-more preserves the list scroll');
 places.scrollTop=27;
 placeMore().onclick();
 assert.equal(places.querySelectorAll('[data-partner-place]').length,60,'place load-more appends the remaining rows in place');
 assert.equal(placeMore(),null,'place load-more disappears once exhausted');
 assert.equal(places.scrollTop,27,'place load-more preserves the list scroll');
 body.querySelector('[data-partner-scope="all"]').onclick();
 assert.equal(body.querySelectorAll('#partner-places-list [data-partner-place]').length,50,'scope switch resets place paging');
});
