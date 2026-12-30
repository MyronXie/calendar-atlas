import {runtimeCalendar} from './fixtures/runtime-calendar.mjs';
import {execFileSync} from 'node:child_process';
import {createSources} from '../ui/sources.js';
import {styleFiles} from '../tools/assets-manifest.mjs';
import {fileURLToPath} from 'node:url';
const fixtures=new URL('./fixtures/',import.meta.url);
import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {parseCSV} from '../server/csv-store.mjs';
class Element{
 contains(node){return node===this||this.children.some(child=>child===node||child.contains?.(node));}
 constructor(){this.value='';this.checked=true;this.style={setProperty(name,value){this[name]=value;}};this.classList={toggle(){},add(){},remove(){}};this.children=[];this.dataset={};this.elements={};this.min=0;this.max=0;}set innerHTML(s){this.html=s;this.queryCache={};}get innerHTML(){return this.html||'';}querySelectorAll(selector){if(!['[data-annual-partner]','[data-annual-month-partner]','[data-partner-scope]','[data-visit-scope]','[data-partner-place]','[data-partner-event]','[data-partner-more]','[data-period]','[data-frequency-bucket]','[data-remove-date]','[data-event-day]','[data-clear-event-day]','[data-filter-place]','[data-filter-person]','[data-rank-name]','[data-edit-rank]','[data-rank-toggle]','[data-edit]','[data-event-detail]','[data-remove-filter]','[data-rule-toggle]','[data-rule-delete]','[data-rule-edit]','[data-theme-choice]','[data-shanghai-map-view]'].includes(selector))return [];this.queryCache||={};if(this.queryCache[selector])return this.queryCache[selector];const attr=selector.slice(1,-1),key=attr.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase());const decode=x=>x.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');return this.queryCache[selector]=[...this.innerHTML.matchAll(new RegExp(attr+'="([^"]*)"','g'))].map(m=>{const el=new Element();el.dataset[key]=decode(m[1]);return el;});}querySelector(){return null;}showModal(){this.open=true;}close(){this.open=false;}removeAttribute(k){if(this.attributes)delete this.attributes[k];}setAttribute(k,v){this.attributes||={};this.attributes[k]=v;}getAttribute(k){if(this.attributes&&Object.hasOwn(this.attributes,k))return this.attributes[k];if(k.startsWith('data-')){const key=k.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase());if(this.dataset&&Object.hasOwn(this.dataset,key))return this.dataset[key];}return this[k]??null;}addEventListener(type,handler){this.listeners||={};this.listeners[type]=handler;}setPointerCapture(){}getBoundingClientRect(){return {width:900,height:490,left:0,top:0};}}
const shanghaiInputs=['metro','roads','boundaries','landmarks','aggregate'].map(name=>Object.assign(new Element(),{name}));
const shanghaiControl=new Element();
const placeInputs=['heatmap','aggregate'].map(name=>Object.assign(new Element(),{name}));
const placeControl=new Element();
placeControl.querySelectorAll=()=>placeInputs;
const mapOptions={};
const domesticControl=new Element(),borderRow=new Element();
const borderInput=Object.assign(new Element(),{name:'all-boundaries',closest:()=>borderRow});
const highlightRow=new Element();
const highlightInput=Object.assign(new Element(),{name:'highlight-provinces',closest:()=>highlightRow});
const domesticRadios=['province','city'].map(value=>Object.assign(new Element(),{name:'domestic-view',type:'radio',value}));
domesticControl.querySelector=()=>borderInput;
domesticControl.querySelectorAll=selector=>selector==='input'?[...domesticRadios,borderInput,highlightInput]:
 selector==='input[type="checkbox"]'?[borderInput,highlightInput]:domesticRadios;
shanghaiControl.querySelectorAll=()=>shanghaiInputs;
const leafletControl=()=>({addTo(){this.onAdd();}});
leafletControl.scale=()=>dummy();
const reloadCalendarButton=Object.assign(new Element(),{dataset:{meta:'calendar'}});
const emptyCalendar='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
const emptyStartup=process.argv.includes('--empty-startup');
const fixtureNow=new Date();
const fixtureDay=daysAgo=>{const date=new Date(fixtureNow);date.setUTCDate(date.getUTCDate()-daysAgo);return date.toISOString().slice(0,10).replaceAll('-','/');};
const reviewRange=fixtureDay(5)+' 至 '+fixtureDay(3);
let calendarContent=emptyStartup?emptyCalendar:runtimeCalendar(fixtureNow);
const reloadPlacesButton=Object.assign(new Element(),{dataset:{meta:'places'}});
const rankTabs=['places','partners','groups'].map(tab=>{const e=new Element();e.dataset.tab=tab;return e;});const savedStorage=new Map();const mapClicks=[];const icons=[];const els=new Map();const dummy=()=>new Proxy({},{get:(t,p)=>p==='getBounds'?()=>({isValid:()=>true}):()=>dummy()});const mapViews=[],mapFits=[];const testMap=new Proxy(dummy(),{get(target,key){if(key==='setView')return (...args)=>{mapViews.push(args);return testMap;};if(key==='fitBounds')return (...args)=>{mapFits.push(args);return testMap;};if(key==='getSize')return ()=>({x:900,y:550});if(key==='getZoom')return ()=>9;if(key==='options')return mapOptions;return target[key];}});globalThis.L={map:(id,options)=>{assert.equal(options.zoomAnimation,false);return testMap;},tileLayer:()=>dummy(),control:leafletControl,DomUtil:{create(tag,className){return className.includes('shanghai-layer-control')?shanghaiControl:className.includes('domestic-layer-control')?domesticControl:placeControl;}},DomEvent:{disableClickPropagation(){},disableScrollPropagation(){}},markerClusterGroup:()=>dummy(),layerGroup:()=>dummy(),marker:()=>{const m=dummy();return new Proxy(m,{get:(t,p)=>p==='on'?(event,cb)=>{if(event==='click')mapClicks.push(cb);return m;}:m[p]});},divIcon:o=>{icons.push(o.html);return dummy()},heatLayer:()=>dummy(),geoJSON:()=>dummy(),circleMarker:()=>dummy(),featureGroup:()=>dummy()};globalThis.document={getElementById(id){if(!els.has(id))els.set(id,new Element());if(id==='editform'&&!els.get(id).elements.address)for(const key of ['location','address','lat','lon','datum','country','province','city','type','labels','business_area','valid'])els.get(id).elements[key]=new Element();return els.get(id);},querySelectorAll(selector){return selector==='[data-panel]'?rankTabs:selector==='[data-meta]'?[reloadPlacesButton,reloadCalendarButton]:[];},querySelector(){return null;},elementFromPoint(){return null;},body:new Element()};globalThis.localStorage={getItem:key=>savedStorage.get(key)||null,setItem(key,value){savedStorage.set(key,value);},removeItem(key){savedStorage.delete(key);}};const windowListeners={};globalThis.window={scrollY:0,scrollX:0,pageYOffset:0,pageXOffset:0,innerWidth:1200,innerHeight:800,devicePixelRatio:1,visualViewport:{offsetLeft:0,offsetTop:0,width:1200,height:800,addEventListener(){},removeEventListener(){}},addEventListener(type,handler){(windowListeners[type]||=[]).push(handler);},removeEventListener(type,handler){const list=windowListeners[type];if(!list)return;const i=list.indexOf(handler);if(i>=0)list.splice(i,1);},scrollTo(options){const top=typeof options==='number'?options:options?.top,left=typeof options==='number'?0:options?.left;if(Number.isFinite(top))this.scrollY=this.pageYOffset=top;if(Number.isFinite(left))this.scrollX=this.pageXOffset=left;},scrollBy(options){const top=typeof options==='number'?options:options?.top,left=typeof options==='number'?0:options?.left;if(Number.isFinite(top))this.scrollY=this.pageYOffset=Math.max(0,this.scrollY+top);if(Number.isFinite(left))this.scrollX=this.pageXOffset=this.scrollX+left;}};for(const [id,value] of [['datum','wgs84'],['level','place'],['placestate','all']]){els.set(id,new Element());els.get(id).value=value;}
let mockConfig=null,mockSaveCount=0,chinaRequests=0;globalThis.fetch=async(input,options)=>{if(input==='data/china.topo.json')chinaRequests++;if(input==='api/config'){const {readConfig}=await import('../server/config-store.mjs');mockConfig||=await readConfig(fileURLToPath(fixtures));if(options?.method==='POST'){const body=JSON.parse(options.body);mockConfig={...mockConfig,blacklist:body.blacklist,eventRules:body.blacklist.filter(r=>r.type==='event'),placeRules:body.blacklist.filter(r=>r.type==='place'),version:'mock-'+(++mockSaveCount)};}return {ok:true,json:async()=>structuredClone(mockConfig)};}if(input==='api/places'){const text=await fs.readFile(new URL('place.csv',fixtures),'utf8');return {ok:true,json:async()=>({...parseCSV(text),version:'test-version',file:'place.csv'})};}if(input==='api/calendar')return {ok:true,text:async()=>calendarContent};const file=new URL('../'+input,import.meta.url);const text=await fs.readFile(file,'utf8');return {ok:true,text:async()=>text,json:async()=>JSON.parse(text)};};
const appApi = await import('../app.js');
const el=id=>document.getElementById(id);
const coreStartup=process.argv.includes('--core');
if(emptyStartup){
 assert.equal(el('source-calendar-state').textContent,'读取失败');
 for(const id of ['from','to','annual-range-from','annual-range-to']){
  assert.equal(el(id).min,'');
  assert.equal(el(id).max,'');
 }
 calendarContent=runtimeCalendar(fixtureNow);
 await reloadCalendarButton.onclick();
 assert.equal(el('source-calendar-state').textContent,'已读取');
 assert.equal(el('calendar-source-count').textContent,'8条原始日历记录');
 process.exit(0);
}
execFileSync(process.execPath,[fileURLToPath(import.meta.url),'--empty-startup'],{stdio:'inherit'});
const readFixture=globalThis.fetch;
{
 const reference={places:[]};
 const applied=[];
 const sources=createSources({
  reference,requireSourceResponse:async()=>{},setCsvVersion:()=>{},
  setupReference:()=>applied.push(reference.places[0].location),
 });
 let release;
 const delayed=new Promise(resolve=>{release=resolve;});
 const response=location=>({json:async()=>({places:[{location}]})});
 try{
  globalThis.fetch=()=>delayed;
  const startup=sources.readCSV();
  globalThis.fetch=async()=>response('新地点');
  await sources.readCSV();
  release(response('旧地点'));
  await startup;
  assert.deepEqual(applied,['新地点'],'a delayed startup table cannot roll back a newer place resolver');
 }finally{
  globalThis.fetch=readFixture;
 }
}
try{
 globalThis.fetch=(input,options)=>input==='api/places'
  ?Promise.resolve(new Response(JSON.stringify({error:'测试地点表缺失'}),{status:404}))
  :readFixture(input,options);
 await reloadPlacesButton.onclick();
 assert.equal(el('source-places-state').textContent,'文件缺失，仍显示上次数据');
 assert.equal(el('data-source-alert').hidden,false);
}finally{
 globalThis.fetch=readFixture;
}
await reloadPlacesButton.onclick();
assert.equal(el('source-places-state').textContent,'已读取');
assert.equal(el('data-source-alert').hidden,true);
assert.equal(el('calendar-source-count').textContent,'8条原始日历记录');
assert.equal(el('theme-current').textContent,'苔绿');
el('rank-by-area').checked=false;
el('rank-by-group').checked=false;
const waitForPanels=()=>new Promise(resolve=>setTimeout(resolve,140));
const rangeText=()=>el('timeline-range-label').textContent;
function selectMode(focus){
 const button=el(focus?'timeline-mode-focus':'timeline-mode-overview');
 button.onclick();
}
const getTimeRange=()=>{
 el('timeline-range').onclick();
 const range=[el('from').value,el('to').value];
 el('timeline-range-cancel').onclick();
 return range;
};
function editTimeRange(start,end){
 el('timeline-range').onclick();
 el('from').value=start;
 el('to').value=end;
 el('timeline-range-form').onsubmit({preventDefault(){}});
}
assert.ok(!els.get('status')?.textContent,'Application must load');assert.ok(el('map-body').hidden);assert.ok(el('map-tools').hidden);assert.ok(el('timeline-body').hidden);assert.equal(el('toggle-drawer').attributes['aria-expanded'],'false');assert.equal(chinaRequests,0);assert.ok(el('timeline-range-indicator').hidden);await el('collapse-map').onclick();assert.equal(chinaRequests,1);el('toggle-drawer').onclick();assert.ok(icons.some(h=>h.includes('visit-marker-face')&&h.includes('<use href=')));assert.ok(!icons.some(h=>h.includes('>1</span>')));assert.ok(els.get('events').innerHTML.includes('<article class="event">'));assert.ok(!els.get('events').innerHTML.includes('<summary>'));const ev=els.get('events');const dateButton=ev.querySelectorAll('[data-event-day]')[0];assert.ok(dateButton);const originalDates=getTimeRange();
if(coreStartup){
 assert.equal(el('source-calendar-state').textContent,'已读取','startup loads the calendar source');
 assert.match(el('event-count').textContent,/^\d+件$/,'startup renders the shared event count');
 assert.match(el('timeline-range-label').textContent,/^\d{4}\/\d{2}\/\d{2}~\d{4}\/\d{2}\/\d{2}$/,'startup wires the timeline range controller');
 assert.equal(chinaRequests,1,'startup map data stays lazy until the map is expanded');
 console.log(JSON.stringify({appStartupControllers:'passed',testDataOnly:true}));
 process.exit(0);
}
dateButton.onclick();
assert.match(ev.innerHTML,/event-day is-filtered/);
assert.equal(el('timeline-date-conditions').innerHTML,'');
assert.match(el('activefilters').innerHTML,/移除日期筛选/);
assert.ok(!el('filter-summary').hidden);
assert.ok(el('timeline-range-indicator').hidden);
assert.ok(!el('event-filter-indicator').hidden);
assert.deepEqual(getTimeRange(),originalDates);
assert.ok(el('timeline-body').hidden);
ev.querySelectorAll('[data-filter-place]')[0].onclick();
assert.equal(el('place-detail-dialog').open,true);
el('place-detail-dialog').close();
ev.querySelectorAll('[data-event-day]')[0].onclick();
assert.ok(!ev.innerHTML.includes('event-day is-filtered'));
el('unselect').onclick();
rankTabs[0].onclick();
assert.match(rangeText(),/^\d{4}\/\d{2}\/\d{2}~\d{4}\/\d{2}\/\d{2}$/);
selectMode(false);
el('collapse-timeline').onclick();
editTimeRange(...originalDates);
els.get('showplaces').onclick();assert.ok(ev.innerHTML.includes('class="event-entities event-places" hidden'));els.get('showpeople').onclick();assert.ok(ev.innerHTML.includes('class="event-entities event-people" hidden'));els.get('showplaces').onclick();els.get('showpeople').onclick();const place=ev.querySelectorAll('[data-filter-place]')[0];assert.ok(place);place.onclick();assert.equal(el('place-detail-dialog').open,true);el('place-detail-dialog').close();const person=ev.querySelectorAll('[data-filter-person]')[0];assert.ok(person);person.onclick();assert.equal(el('partner-detail-dialog').open,true,'event list partner opens the partner popup');assert.equal(els.get('activefilters').innerHTML,'','opening the partner popup does not filter');el('partner-detail-filter').onclick();assert.equal(el('partner-detail-dialog').open,false,'partner popup filter button closes the popup');assert.ok(els.get('activefilters').innerHTML.includes('#icon-person'));els.get('unselect').onclick();assert.ok(els.get('activefilters').innerHTML==='');mapClicks[0]();assert.equal(el('place-detail-dialog').open,true);el('place-detail-dialog').close();const ranked=els.get('ranking').querySelectorAll('[data-rank-name]')[0];assert.ok(ranked);ranked.onclick();const matching=ev.querySelectorAll('[data-filter-place]').find(x=>x.dataset.filterPlace===ranked.dataset.rankName);assert.ok(matching);matching.onclick();assert.equal(el('place-detail-dialog').open,true);el('place-detail-dialog').close();els.get('search').value='nonexistent-fixture-search-8251';els.get('search').oninput();assert.ok(els.get('activefilters').innerHTML.includes('data-remove-draft'));assert.ok(els.get('events').innerHTML.includes('无事件'));els.get('unselect').onclick();assert.equal(els.get('search').value,'');assert.ok(!els.get('events').innerHTML.includes('data-place='));assert.ok(!ev.innerHTML.includes('data-filter-event'));const addEvent=ev.querySelectorAll('[data-event-detail]')[0];assert.ok(addEvent);addEvent.onclick();assert.ok(el('event-detail-dialog').open);el('event-detail-filter').onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));const person2=els.get('events').querySelectorAll('[data-filter-person]')[0];if(person2){person2.onclick();assert.equal(el('partner-detail-dialog').open,true);assert.ok(!els.get('activefilters').innerHTML.includes('#icon-person'),'partner click opens the popup without directly filtering');el('partner-detail-filter').onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));assert.ok(els.get('activefilters').innerHTML.includes('#icon-person'));}const removeIndex=els.get('activefilters').innerHTML.includes('#icon-group')?'1':'0';const remove=els.get('activefilters').querySelectorAll('[data-remove-filter]').find(x=>x.dataset.removeFilter===removeIndex);remove.onclick();assert.ok(!els.get('activefilters').innerHTML.includes('#icon-event'));els.get('unselect').onclick();els.get('searchscope').value='event';els.get('search').value='fixture-search-999';els.get('searchform').onsubmit({preventDefault(){}});assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));assert.equal(els.get('search').value,'');els.get('unselect').onclick();assert.equal(document.getElementById('placelist').innerHTML,'');
els.get('toggle-settings').onclick();
els.get('toggle-settings').onclick();
const overviewBars=el('yearbars');
const originalOverviewRange=rangeText();
assert.ok(overviewBars.querySelectorAll('[data-period]').every(bar=>!bar.onclick));
assert.equal(overviewBars.onpointerdown,undefined);
assert.ok(overviewBars.innerHTML.includes('bar-number barcount'));
assert.match(overviewBars.innerHTML,/data-timeline-hint="\d{4}-\d{2}" data-hint-hit="" data-hint-dates="" aria-label="[^"]+，全部 \d+条"/);
assert.ok(overviewBars.querySelectorAll('[data-period]').every(bar=>!bar.onclick));
assert.equal(rangeText(),originalOverviewRange);
el('timeline-mode-heatmap').onclick();
assert.ok(!el('timeline-day-chart').hidden);assert.equal((el('timeline-day-grid').innerHTML.match(/tabindex="0"/g)||[]).length,1);
el('timeline-mode-overview').onclick();
assert.ok(el('timeline-day-chart').hidden);
el('timeline-range').onclick();
const pickRangeDay=date=>el('range-days').onclick({target:{closest:()=>({dataset:{rangeDay:date}})}});
pickRangeDay('2026-01-10');
assert.equal(el('range-draft-status').hidden,false);
assert.equal(rangeText(),originalOverviewRange);
el('range-month-label').onclick();
assert.equal(el('range-days').hidden,true);
assert.equal(el('range-years').hidden,false);
assert.equal(el('range-draft-status').hidden,false);
const visibleMonth=el('range-month-label').attributes['aria-label'];
assert.match(visibleMonth,/返回月历/);
el('range-years').onclick({target:{closest:()=>({dataset:{rangeYear:'2023'}})}});
assert.equal(el('range-years').hidden,true);
assert.match(el('range-month-label').textContent,/^2023年/);
assert.equal(el('range-draft-status').hidden,false);
pickRangeDay('2023-01-03');
assert.equal(el('range-draft-status').hidden,true);
assert.deepEqual([el('from').value,el('to').value],['2023-01-03','2026-01-10']);
assert.equal(rangeText(),originalOverviewRange);
el('timeline-all').onclick();
assert.equal(rangeText(),originalOverviewRange);
const allRange=[el('from').value,el('to').value];
el('timeline-range-form').onsubmit({preventDefault(){}});
assert.equal(rangeText(),allRange.map(value=>value.replaceAll('-','/')).join('~'));
const overviewRange=rangeText();
{
 const may=new Element();
 may.dataset.period=String(2023*12+4);
 may.hasAttribute=name=>name==='data-period';
 overviewBars.listeners.click({target:{closest:()=>may}});
 el('overview-view').onclick();
 assert.equal(rangeText(),overviewRange);
 assert.match(el('timeline-date-conditions').innerHTML,/2023年/);
 assert.match(el('timeline-date-conditions').innerHTML,/5月/);
 el('timeline-clear-dates').onclick();
 assert.equal(rangeText(),overviewRange);
 assert.equal(el('timeline-clear-dates').hidden,true);
}
selectMode(true);
assert.equal(el('timeline-mode-focus').attributes['aria-pressed'],'true');
const monthBars=el('day-frequency-bars');
function dragMonths(from,to,cancel=false){
 const column=value=>monthBars.querySelectorAll('[data-frequency-bucket]').find(bar=>Number(bar.dataset.frequencyBucket)===value);
 const point=(value)=>({clientX:(value-.5)*75,clientY:50,pointerId:1});
 monthBars.onpointerdown({...point(from),target:{closest:()=>column(from)},isPrimary:true,button:0});
 monthBars.onpointermove(point(to));
 if(cancel)monthBars.onpointercancel();
 else monthBars.onpointerup(point(to));
}
dragMonths(5,3,true);
assert.ok(el('timeline-range-indicator').hidden);
dragMonths(3,5);
assert.match(el('timeline-date-conditions').innerHTML,/春季/);
assert.equal(rangeText(),overviewRange);
el('timeline-clear-dates').onclick();
assert.ok(el('timeline-range-indicator').hidden);
selectMode(false);
const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
assert.ok(!html.includes('生活的经纬'));
assert.ok(!html.includes('YOUR PERSONAL'));
assert.ok(html.includes('id="yearbars"'));
assert.ok(!html.includes('id="timeline-overview-year"'));
assert.ok(html.indexOf('id="collapse-timeline"')<html.indexOf('id="collapse-map"'));
assert.ok(!html.includes('id="brushselection"'));
assert.ok(overviewBars.innerHTML.includes('data-period='));
assert.deepEqual(placeInputs.map(input=>input.checked),[false,true]);placeInputs[0].checked=true;placeControl.listeners.change({target:placeInputs[0]});assert.ok(!els.get('provider').disabled);placeInputs[0].checked=false;placeControl.listeners.change({target:placeInputs[0]});placeInputs[1].checked=false;placeControl.listeners.change({target:placeInputs[1]});els.get('level').value='domestic';els.get('level').onchange();domesticControl.listeners.change({target:domesticRadios[1]});els.get('level').value='country';els.get('level').onchange();assert.ok(els.get('provider').disabled);els.get('level').value='place';els.get('level').onchange();assert.ok(!els.get('provider').disabled);assert.ok(!html.includes('data-settings-panel="manage"'));assert.ok(!html.includes('id="partner"'));assert.ok(!html.includes('id="region"'));assert.ok(!html.includes('data-panel="pending"'));assert.ok(html.indexOf('id="search"')>html.indexOf('<section class="events">'));assert.ok(!html.includes('data-settings-panel="filters"'));assert.equal(document.getElementById('blacklist-rows').innerHTML,'');els.get('rule-list-details').open=true;els.get('rule-list-details').ontoggle();const rulesPanel=els.get('blacklist-rows');const beforeRules=rulesPanel.querySelectorAll('[data-rule-delete]').length;const toggle=rulesPanel.querySelectorAll('[data-rule-toggle]')[0];assert.ok(toggle);toggle.checked=false;await toggle.onchange();assert.ok(rulesPanel.innerHTML.includes('blacklist-row off'));await rulesPanel.querySelectorAll('[data-rule-delete]')[0].onclick();assert.equal(rulesPanel.querySelectorAll('[data-rule-delete]').length,beforeRules-1);const form=els.get('blacklist-form');for(const k of ['type','match_type','value','reason','enabled'])form.elements[k]=new Element();els.get('add-blacklist').onclick();form.elements.value.value='Synthetic blacklist rule';form.elements.enabled.checked=true;await form.onsubmit({preventDefault(){},target:form});assert.equal(rulesPanel.querySelectorAll('[data-rule-delete]').length,beforeRules);assert.ok(!html.includes('未核验'));assert.ok(!html.includes('id="eventrules"'));els.get('collapse-map').onclick();assert.equal(els.get('map-body').hidden,true);els.get('collapse-map').onclick();assert.equal(els.get('map-body').hidden,false);els.get('collapse-timeline').onclick();assert.equal(els.get('timeline-body').hidden,true);els.get('collapse-timeline').onclick();assert.equal(els.get('timeline-body').hidden,false);els.get('collapse-eventlist').onclick();assert.equal(els.get('eventlist-body').hidden,true);els.get('collapse-eventlist').onclick();assert.equal(els.get('eventlist-body').hidden,false);assert.equal(document.getElementById('theme-options').innerHTML,'');assert.ok(html.indexOf('id="merge-same-day"')<html.indexOf('data-content="appearance"'));els.get('theme-list-details').open=true;els.get('theme-list-details').ontoggle();const blue=els.get('theme-options').querySelectorAll('[data-theme-choice]').find(x=>x.dataset.themeChoice==='blue');assert.ok(blue);blue.onclick();assert.equal(document.body.attributes['data-theme'],'blue');assert.match(els.get('theme-preview').innerHTML,/日间配色.*夜间配色/);assert.ok(!els.get('ranking').innerHTML.includes('已有坐标'));assert.ok(!els.get('placelist').innerHTML.includes('历史记录保留'));assert.ok(!html.includes('id="yearlabel"'));assert.ok(!html.includes('id="view-map"'));assert.ok(!html.includes('id="heat"'));assert.ok(!html.includes('id="heatmap"'));assert.ok(!html.includes('id="aggregate"'));assert.ok(html.indexOf('id="level"')<html.indexOf('id="reset"'));assert.match(html,/<div id="place-basemap-control" hidden>.*?<select id="provider"/);assert.ok(html.indexOf('id="showplaces"')>html.indexOf('id="control-params"'));els.get('toggle-settings').onclick();assert.equal(els.get('settings-drawer').attributes['aria-hidden'],'false');assert.equal(els.get('settings-drawer').inert,false);els.get('toggle-settings').onclick();assert.equal(els.get('settings-drawer').attributes['aria-hidden'],'true');assert.equal(els.get('settings-drawer').inert,true);assert.ok(!html.includes('settings-backdrop'));assert.ok(!els.get('yearbars').innerHTML.includes('bar-matched'));els.get('search').value='fixture-test-nonexistent';els.get('search').oninput();await waitForPanels();assert.ok(els.get('yearbars').innerHTML.includes('bar-matched'));els.get('unselect').onclick();const values=[...els.get('yearbars').innerHTML.matchAll(/data-total="(\d+)" data-matched="(\d+)"/g)];assert.ok(values.length>0);assert.ok(values.every(m=>+m[2]<=+m[1]));console.log(JSON.stringify({rightSettingsDrawer:'passed',filteredTimeline:'passed',sectionDrawers:'passed',themeSwitch:'passed',compactLists:'passed',blacklistUI:'passed',appRuntime:'passed',yearRange:'passed',monthRange:'passed',leapYear:'passed',compactEvents:'passed',placeManagement:'passed',histogramDrag:'passed',adminLevels:'passed',timeOnlyNotes:'passed',entityFilters:'passed',columnVisibility:'passed',fittedMonthBars:'passed',sharedRankEntityFilters:'passed',keywordSummary:'passed',drawerLayout:'passed',mapCriteria:'passed',multipleCriteria:'passed',searchScopes:'passed'}));

// Verify actual rank buttons in each tab without changing active criteria or frequencies.
el('timeline-range').onclick();el('timeline-all').onclick();el('timeline-range-form').onsubmit({preventDefault(){}});assert.ok(el('timeline-range-indicator').hidden);els.get('unselect').onclick();
el('rank-manage').onclick();
for(const tab of rankTabs){
 tab.onclick();const pane=els.get('ranking'),before=pane.querySelectorAll('[data-rank-name]').map(e=>e.dataset.rankName);assert(before.length>0);const name=before[0],original=pane.innerHTML;
 const criteria=els.get('activefilters').innerHTML;
 pane.querySelectorAll('[data-rank-toggle]')[0].onclick();
 assert(pane.innerHTML.includes('class="rank-divider">不参与排名'));assert.equal(pane.querySelectorAll('[data-rank-name]').at(-1).dataset.rankName,name);assert.equal(els.get('activefilters').innerHTML,criteria);
 const getCounts=html=>[...html.matchAll(/data-rank-name="([^"]*)"[\s\S]*?<b>(\d+)<\/b>/g)].map(m=>m[1]+'='+m[2]).sort();
 assert.deepEqual(getCounts(pane.innerHTML),getCounts(original));
 const stored=JSON.parse(savedStorage.get('atlas-rank-hidden-v1'));assert.equal(stored[tab.dataset.tab].length,1);
 pane.querySelectorAll('[data-rank-toggle]').find(e=>e.dataset.rankToggle===name).onclick();
 assert.deepEqual(pane.querySelectorAll('[data-rank-name]').map(e=>e.dataset.rankName),before);assert(!pane.innerHTML.includes('rank-divider'));
}
assert(!html.includes('id="editname"'));assert(!html.includes('name="emoji"'));
rankTabs[0].onclick();const gear=els.get('ranking').querySelectorAll('[data-edit-rank]')[0];assert(!gear);
const editor=els.get('editform');assert(!Object.hasOwn(editor.elements,'emoji'));editor.elements.address.value='上海市闵行区测试地址';for(const k of ['country','province','city'])editor.elements[k].value='';
editor.elements.address.listeners.input();assert.equal(editor.elements.country.value,'中国');assert.equal(editor.elements.province.value,'上海市');assert.equal(editor.elements.city.value,'上海市');editor.elements.city.value='自定义城市';editor.elements.city.listeners.input();editor.elements.address.value='江苏省苏州市姑苏区测试地址';editor.elements.address.listeners.input();assert.equal(editor.elements.province.value,'江苏省');assert.equal(editor.elements.city.value,'自定义城市');
console.log('All three ranking number controls, separator, counts, persistence, restoration and single-name editor: passed');

const annualContext=new Proxy({measureText:text=>({width:String(text).length*12})},{get:(ctx,key)=>ctx[key]??(()=>{})});
for(const id of ['annual-map','annual-shanghai-map']){
 document.getElementById(id).getContext=()=>annualContext;
}
document.getElementById('annual-close').focus=()=>{};
const annualMonthButtons=Array.from({length:12},()=>new Element());
el('annual-months').querySelectorAll=selector=>selector==='[data-annual-month]'?annualMonthButtons:[];
const annualStatButtons=Array.from({length:4},()=>new Element());
['events','days','places','partners'].forEach((key,index)=>{annualStatButtons[index].dataset.annualStat=key;});
const baseQuerySelectorAll=document.querySelectorAll;
document.querySelectorAll=selector=>selector==='#annual-body [data-annual-stat]'?annualStatButtons:baseQuerySelectorAll(selector);
await document.getElementById('annual').onclick();
const annualBody=document.getElementById('annual-body').innerHTML;
assert.ok(annualBody.includes('id="annual-shanghai-map"'));
assert.equal((annualBody.match(/class="annual-stat"/g)||[]).length,4);
assert.ok(annualBody.includes('id="annual-detail"'));
assert.equal((annualBody.match(/class="annual-stat"[^>]*aria-pressed="true"/g)||[]).length,0,'进入回顾时四项均未选');
assert.ok(annualBody.includes('id="annual-overview"'));
assert.ok(annualBody.includes('class="annual-overview-table"'),'总览使用语义表格');
assert.ok(!annualBody.includes('<th scope="col">月份</th>')&&annualBody.includes('class="annual-overview-corner"'),'月度概览去掉多余的月份表头并保留列结构');
assert.ok(annualBody.includes('<time datetime="2026-01">1月</time>'),'月度概览保留可辨识的行标');
assert.equal((annualBody.match(/<tr><th scope="row">/g)||[]).length,12,'标准年度总览列齐12个月');
assert.ok(annualBody.includes('data-annual-month-event')===false,'初始总览不显示分项明细');
assert.equal(el('annual-detail').hidden,true);
assert.equal(el('annual-overview').hidden,false);
assert.equal(el('annual-footprint').hidden,true);
assert.ok(!annualBody.includes('id="annual-metro-expense"')&&!annualBody.includes('annual-expense-card'),'年度记忆不再渲染地铁费用项');
assert.ok(annualBody.includes('data-memory-theme="time"')||annualBody.includes('data-memory-theme="activity"'));
assert.ok(!annualBody.includes('annual-detail-collapse'),'指标详情始终在同页显示');
assert.ok(!annualBody.includes('annual-year-distribution'),'标准年度不显示年度分布');
 assert.ok(!annualBody.includes('class="annual-summary-lead"')&&!annualBody.includes('id="annual-peak"'),'年度摘要文字描述区已移除');
 assert.ok(annualBody.indexOf('class="annual-stats')<annualBody.indexOf('id="annual-overview"'),'年度记忆紧接四项导航下方');
assert.ok(annualBody.indexOf('class="annual-memory-panel"')<annualBody.indexOf('id="annual-overview-table"'),'总览先显示年度记忆再显示月度概览');
assert.ok(annualBody.includes('id="annual-maps"'),'年度地图容器存在');
assert.ok(!annualBody.includes('data-annual-map-panel="global"'),'纯国内回顾不渲染全球足迹空框');
assert.ok(annualBody.includes('data-shanghai-map-view="city"')&&annualBody.includes('data-shanghai-map-view="center"'),'上海地图提供全市/核心切换');
assert.ok(annualBody.includes('class="annual-map-panel annual-module" data-annual-map-panel="china"')&&annualBody.includes('class="annual-map-panel annual-module" data-annual-map-panel="shanghai"'),'全国/上海为两个独立地图卡片');
assert.ok(!annualBody.includes('annual-detail-head')&&!annualBody.includes('annual-detail-change')&&annualBody.includes('id="annual-detail-title" class="sr-only"'),'移除可见分项标题和同比提示并保留无障碍名称');
assert.ok(!/新地点 \d+个/.test(annualBody),'新地点入口移入地点详情，不再作为孤立提示');
assert.ok(!/常同行同伴|地点类型|最长连续天数/.test(annualBody));
assert.ok(annualBody.includes('id="annual-summary"')&&annualBody.includes('data-metric="events"'),'年度摘要指标配色容器存在');
assert.match(annualBody,/class="annual-stat-label">.*?地点<\/span>/,'统计标签带主题图标');
assert.ok(annualBody.includes('class="annual-memory-panel"')&&annualBody.includes('annual-memory-list'),'年度记忆模块存在且不再重复特色活动');
const memoryItemCount=(annualBody.match(/class="annual-memory-item/g)||[]).length;
assert.ok(memoryItemCount>=2&&(annualBody.match(/class="annual-memory-label/g)||[]).length===memoryItemCount,'年度记忆每条都有统一标签槽');
assert.equal((annualBody.match(/class="annual-memory-value/g)||[]).length,memoryItemCount,'年度记忆每条都有统一数值槽');
assert.equal((annualBody.match(/class="annual-memory-name/g)||[]).length,memoryItemCount,'年度记忆每条都有统一详情槽');
assert.ok(!annualBody.includes('地铁费用')&&!annualBody.includes('annual-expense'),'年度记忆不包含地铁费用项与关联空位');
assert.ok(annualBody.includes('class="annual-map-key"'),'全国地图图例存在');
assert.equal((annualBody.match(/class="annual-month-bar"[^>]+><strong[^>]*>\d+<\/strong>/g)||[]).length,12);
const june=annualMonthButtons[5];
const december=annualMonthButtons[11];
annualStatButtons[0].onclick();
assert.equal(annualStatButtons[0].attributes['aria-pressed'],'true','选中事件指标');
assert.equal(el('annual-detail').hidden,false);
assert.equal(el('annual-overview').hidden,true,'选中分项时隐藏总览');
assert.equal(el('annual-detail-title').textContent,'事件详情');
assert.equal(el('annual-month-title').textContent,'月度分布','四个分项月柱标题统一');
assert.ok(el('annual-metric-side').innerHTML.includes('类别排行')&&!el('annual-metric-side').innerHTML.includes('事件类别排行'),'类别排行使用精简标题');
const eventsSide=el('annual-metric-side').innerHTML;
if(eventsSide.includes('annual-bar-more')){
 assert.ok(!eventsSide.includes('其余'),'其余类别去掉多余引导文字');
 assert.ok(eventsSide.includes('annual-bar-more-item')&&eventsSide.includes('annual-bar-more-icon')&&eventsSide.includes('aria-label="'),'其余类别保留图标、数值、提示与读屏名称');
}
assert.ok(el('annual-metric-side').innerHTML.includes('annual-performance-panel')&&!el('annual-metric-side').innerHTML.includes('annual-performance-meta'),'演出活动不再显示类型和理由文字');
june.onpointerenter({pointerType:'mouse'});
assert.equal(june.attributes['aria-pressed'],'false');
june.onclick();
el('annual-months').onpointerleave();
assert.equal(june.attributes['aria-pressed'],'true');
const eventDetailHtml=el('annual-month-detail').innerHTML;
assert.match(eventDetailHtml,/6月事件明细/);
assert.ok(!eventDetailHtml.includes('data-annual-month-close')&&!eventDetailHtml.includes('annual-month-detail-head')&&!/·\s*\d+\s*件/.test(eventDetailHtml),'明细不再有标题数量行和收起按钮');
assert.equal(el('annual-footprint').hidden,true);
june.onclick();
assert.equal(el('annual-month-detail').innerHTML,'');
assert.equal(el('annual-month-detail').hidden,true);
december.onclick();
const decemberEvents=el('annual-month-detail').innerHTML;
assert.match(decemberEvents,/12月事件明细/);
assert.ok(decemberEvents.includes('data-annual-month-event="0"'),'事件行可点击打开已有弹窗');
assert.ok(decemberEvents.includes('aria-haspopup="dialog"')&&decemberEvents.includes('aria-controls="event-detail-dialog"'));
assert.ok(decemberEvents.includes('class="annual-month-event-title detail-text-action"'),'只有事件标题是触发弹窗的按钮');
annualStatButtons[1].onclick();
assert.equal(el('annual-detail-title').textContent,'天数详情');
assert.equal(el('annual-detail-unit').textContent,'单位：天');
const annualDaysHtml=el('annual-metric-side').innerHTML;
assert.ok(annualDaysHtml.includes('class="annual-heatmap-panel annual-year-heatmap"'),'天数为活跃热力图');
assert.ok(annualDaysHtml.includes('>活跃热力图</h4>')&&!annualDaysHtml.includes('全年活跃日'),'侧栏标题统一为活跃热力图');
assert.ok(!annualDaysHtml.includes('活跃热力图热力图'),'活跃热力图名称不与热力图重复');
assert.ok(annualDaysHtml.includes('data-heat-date="2026-12-31"'),'全年热力图按实际日期连续呈现');
assert.ok(!annualDaysHtml.includes('annual-week-bar'),'不再显示旧周构成');
assert.ok(annualDaysHtml.includes('class="annual-year-weeks"')&&annualDaysHtml.includes('class="annual-year-weekdays"'),'全年热力图按周为列、星期为行');
assert.match(annualDaysHtml,/class="annual-heatmap-year annual-year-month" style="grid-column:\d+ \/ \d+"/,'月份名跨越实际周列区间');
assert.ok(!annualDaysHtml.includes('annual-heatmap-table'),'全年层不再重复十二张详表');
const heatmapHtml=el('annual-month-detail').innerHTML;
assert.match(heatmapHtml,/活跃日/);
assert.ok(heatmapHtml.includes('class="annual-heatmap-table"')&&heatmapHtml.includes('data-heat-date="2026-12-'),'天数明细为月历热力图');
assert.ok(heatmapHtml.includes('周一</th>')&&heatmapHtml.includes('周日</th>'),'热力图按周一至周日排列');
assert.ok(!heatmapHtml.includes('annual-heatmap-count'),'按月热力图只显示日期，不再显示可见件数');
assert.ok(heatmapHtml.includes('class="sr-only">')&&heatmapHtml.includes('件事件')&&heatmapHtml.includes('无记录'),'热力图保留读屏数量和状态');
assert.ok(heatmapHtml.includes('is-level-'),'热力图按当日事件数着色');
assert.equal(el('annual-summary').attributes['data-metric'],'days');
annualStatButtons[2].onclick();
assert.equal(el('annual-footprint').hidden,false);
assert.equal(el('annual-detail-title').textContent,'地点详情');
assert.ok(el('annual-month-detail').innerHTML.includes('annual-month-detail-title')&&el('annual-month-detail').innerHTML.includes('地点'));
assert.ok(el('annual-month-detail').innerHTML.includes('data-annual-month-place="0"'),'地点行可点击打开已有弹窗');
assert.ok(el('annual-month-detail').innerHTML.includes('aria-controls="place-detail-dialog"'));
assert.doesNotMatch(el('annual-metric-side').innerHTML,/重访/);
assert.match(el('annual-metric-side').innerHTML,/常去地点/);
assert.doesNotMatch(el('annual-metric-side').innerHTML,/全年常去地点|Top 5/,'地点标题不再带全年或 Top 5');
const annualMonthPlaces=el('annual-top-places');
assert.ok((annualMonthPlaces.innerHTML.match(/class="annual-row"/g)||[]).length<=5);
annualStatButtons[3].onclick();
assert.equal(el('annual-footprint').hidden,true);
assert.ok(el('annual-month-detail').innerHTML.includes('同伴'));
assert.equal(el('annual-detail-title').textContent,'同伴详情');
assert.ok(el('annual-metric-side').innerHTML.includes('annual-partner-body')||el('annual-metric-side').innerHTML.includes('empty'));
for(const [container,selector] of [
 ['annual-metric-side','[data-annual-partner]'],
 ['annual-month-detail','[data-annual-month-partner]'],
]){
 const entry=el(container).querySelectorAll(selector)[0];
 entry.onclick();
 assert.equal(el('partner-detail-dialog').open,true);
 let partnerBody=el('partner-detail-body');
 assert.doesNotMatch(partnerBody.innerHTML,/共同月份|首次同行|最近同行|去重地点数/,'old five-row summary and separate partner tags are removed');
  assert.ok(partnerBody.innerHTML.indexOf('相关事件：')<partnerBody.innerHTML.indexOf('相关地点：'),'common time comes before common places');
  assert.match(partnerBody.innerHTML,/data-partner-scope="current" aria-pressed="true">当前<\/button>/,container+' defaults to current');
  assert.deepEqual(partnerBody.querySelectorAll('[data-partner-scope]').map(button=>button.dataset.partnerScope),['current','all']);
  assert.match(partnerBody.innerHTML,/data-partner-scope="all" aria-pressed="false">全库<\/button>/);
  assert.ok(partnerBody.innerHTML.includes('places-detail-range">'+reviewRange+'</p>'),'ranking and month inherit review rows');
 assert.match(partnerBody.innerHTML,/相关地点：<\/strong>2个<\/h4>/);
 assert.equal(partnerBody.querySelectorAll('[data-partner-place]').length,2);
 assert.equal(partnerBody.querySelectorAll('[data-partner-event]').length,3,'review partner detail stays inside its period');
 assert.equal(partnerBody.querySelectorAll('[data-partner-more]').length,0);
 assert.match(partnerBody.innerHTML,/partner-place-count">2次<\/span>/,'common places show co-occurrence counts on the left');
 partnerBody.querySelectorAll('[data-partner-scope]').find(button=>button.dataset.partnerScope==='all').onclick();
 partnerBody=el('partner-detail-body');
 assert.match(partnerBody.innerHTML,/places-detail-range">\d{4}\/\d{2}\/\d{2} 至 \d{4}\/\d{2}\/\d{2}<\/p>/,'switching to all uses full history');
 assert.equal(partnerBody.querySelectorAll('[data-partner-event]').length,8,'all-history partner popup renders its eight records');
 assert.match(partnerBody.innerHTML,/data-partner-scope="all" aria-pressed="true">全库<\/button>/);
 assert.equal(partnerBody.querySelectorAll('[data-partner-more]').length,0);
 partnerBody=el('partner-detail-body');
 partnerBody.querySelectorAll('[data-partner-scope]').find(button=>button.dataset.partnerScope!=='all').onclick();
 assert.ok(el('partner-detail-body').innerHTML.includes('places-detail-range">'+reviewRange+'</p>'),'returning to the review range restores the source rows');
 assert.equal(typeof el('partner-detail-filter').onclick,'function');
 el('partner-detail-close').onclick();
 assert.equal(el('partner-detail-dialog').open,false);
}
annualStatButtons[3].onclick();
assert.equal(annualStatButtons[3].attributes['aria-pressed'],'false','再点同一项回到总览');
assert.equal(el('annual-detail').hidden,true);
assert.equal(el('annual-overview').hidden,false);
assert.equal(el('annual-month-detail').hidden,false,'回到总览保留已选月份状态');
annualStatButtons[0].onclick();
assert.equal(el('annual-detail-title').textContent,'事件详情');
assert.equal(el('annual-detail-unit').textContent,'单位：件');
assert.ok(annualBody.includes('全国足迹'));
assert.match(annualBody,/上海足迹<\/span> <span aria-hidden="true">·<\/span> <span class="header-count">\d+个地点<\/span>/);
assert.match(annualBody,/全国足迹<\/span> <span aria-hidden="true">·<\/span> <span class="header-count">\d+个省份 · \d+个城市<\/span>/);
assert.ok(!annualBody.includes('annual-map-source'),'地图下方不再显示页面署名');
assert.ok(!annualBody.includes('个国家/地区'),'全国足迹去掉国家/地区统计');
assert.ok(!annualBody.includes('指定事件范围总结'));
assert.equal(document.getElementById('annual-export').disabled,false);
const feeKey='atlas-metro-expense:2026-年度回顾';
localStorage.setItem(feeKey,'38.50');
assert.ok(!els.has('annual-metro-expense')&&!annualBody.includes('annual-metro-expense'),'地铁费用输入已从年度回顾移除');
assert.ok(!document.getElementById('annual-body').innerHTML.includes('annual-expense'),'年度回顾无地铁费用残留容器');
assert.equal(localStorage.getItem(feeKey),'38.50','已有地铁费用持久化数据不被删除');
const annualYear=document.getElementById('annual-year-select');
const annualDialog=document.getElementById('annual-review');
const startRange=document.getElementById('annual-range-from'),endRange=document.getElementById('annual-range-to');

const calendar=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas test//EN'];
for(const [i,stamp] of ['20251230T235900','20251231T000000','20260101T235959','20260102T000000'].entries()){
 calendar.push('BEGIN:VEVENT','UID:range-'+i,'DTSTAMP:20260101T000000Z','DTSTART:'+stamp,'SUMMARY:范围测试','DESCRIPTION:Partner: '+(i===1?'同伴甲；同伴甲乙':'同伴甲'),'END:VEVENT');
}
calendar.push('END:VCALENDAR');
calendarContent=calendar.join('\r\n')+'\r\n';
await reloadCalendarButton.onclick();
const previousDates=getTimeRange();
selectMode(true);
editTimeRange('2025-12-31','2026-01-01');
assert.ok(el('timeline-chart').hidden);
assert.equal(rangeText(),'2025/12/31~2026/01/01');
assert.equal(el('event-count').textContent,'2件');
assert.equal(el('timeline-day-count').textContent,'2天');
const jan=el('day-frequency-bars').querySelectorAll('[data-frequency-bucket]').find(bar=>bar.dataset.frequencyBucket==='1');
jan.onclick();
assert.match(el('timeline-date-conditions').innerHTML,/>1月</);
assert.equal(el('timeline-range-indicator').dataset.hint,'1月');
assert.equal(el('activefilters').innerHTML,'');
selectMode(false);
assert.match(el('event-count').innerHTML,/count-hit">1<\/span> \/ <span class="count-total">2<\/span>/);
selectMode(true);
assert.match(el('event-count').innerHTML,/count-hit">1<\/span> \/ <span class="count-total">2<\/span>/);
el('search').value='synthetic-no-match';
el('search').oninput();
assert.match(el('events').innerHTML,/无事件/);
await waitForPanels();
assert.match(el('event-count').innerHTML,/count-hit">0<\/span> \/ <span class="count-total">2<\/span>/);
assert.match(el('day-frequency-bars').innerHTML,/data-hint-hit="0" data-hint-dates="1" aria-label="[^"]+，筛选命中 0条，日期范围 1条，全部 1条"/);

assert.equal(el('event-filter-indicator').dataset.hint,'synthetic-no-match');
el('unselect').onclick();
assert.match(el('timeline-date-conditions').innerHTML,/>1月</);
assert.equal(el('timeline-range-indicator').dataset.hint,'1月');
el('search').value='synthetic-no-match';
el('search').oninput();
el('timeline-date-conditions').querySelectorAll('[data-remove-date]')[0].onclick();
assert.ok(el('timeline-date-conditions').hidden);
assert.ok(el('timeline-range-indicator').hidden);
assert.match(el('event-count').innerHTML,/count-hit">0<\/span> \/ <span class="count-total">2<\/span>/);
assert.equal(el('search').value,'synthetic-no-match');
el('search').value='';
editTimeRange('2026-01-01','2025-12-31');
assert.equal(el('timeline-range-error').hidden,false);
assert.equal(el('timeline-range-error').textContent,'开始日期须早于或等于结束日期。','range error uses the shared wording');
assert.equal(rangeText(),'2025/12/31~2026/01/01');
el('timeline-range-cancel').onclick();
editTimeRange(...previousDates);
selectMode(false);
assert.ok(el('timeline-focus').hidden);
annualDialog.close();
await document.getElementById('annual').onclick();
assert.ok(!els.has('annual-metro-expense')&&!document.getElementById('annual-body').innerHTML.includes('annual-metro-expense'),'重新打开回顾仍不渲染地铁费用');
assert.equal(localStorage.getItem(feeKey),'38.50','持久化费用在重开回顾后保留');
annualStatButtons[0].onclick();
assert.equal(annualStatButtons[0].attributes['aria-pressed'],'true');
assert.match(annualYear.innerHTML,/^<option value="range">自选日期<\/option><option value="2026">2026年<\/option>/);
assert.equal(annualYear.value,'2026');
annualYear.value='range';
annualYear.onchange({target:annualYear});
assert.equal(document.getElementById('annual-title').textContent,'时段回顾');
assert.equal(document.getElementById('annual-title-display').textContent,'时段回顾');
assert.equal(annualStatButtons.filter(button=>button.attributes?.['aria-pressed']==='true').length,1,'切换范围保留当前分项');
assert.equal(annualStatButtons[0].attributes['aria-pressed'],'true');
assert.equal(el('annual-detail').hidden,false);
assert.equal(el('annual-overview').hidden,true);
annualStatButtons[0].onclick();
assert.equal(el('annual-overview').hidden,false);
startRange.value='2025-12-31';endRange.value='2026-01-01';endRange.onchange();
const scopedBody=document.getElementById('annual-body').innerHTML;
assert.match(scopedBody,/<b>2<\/b><span class="annual-stat-label">.*?事件<\/span>/);
assert.ok(scopedBody.includes('annual-stats-range'));
assert.ok(!scopedBody.includes('地铁费用')&&!scopedBody.includes('新地点'));
 assert.equal((scopedBody.match(/<tr><th scope="row">/g)||[]).length,2,'跨年范围总览按自然年分行');
 assert.ok(scopedBody.includes('2025年')&&scopedBody.includes('2026年'),'跨年范围不混同不同年份');
 assert.ok(scopedBody.includes('id="annual-overview-title">年度概览</h3>'),'自选范围主页按年度汇总');
 assert.ok(!scopedBody.includes('月度分布（逐年汇总）')&&!scopedBody.includes('id="annual-months"')&&!scopedBody.includes('id="annual-month-detail"'),'自选范围移除重复月度图与逐月统计');
 assert.ok(scopedBody.includes('id="annual-year-distribution"')&&scopedBody.includes('<h3 id="annual-year-title">年度分布</h3>'),'自定义时段显示年度分布');
assert.match(el('annual-years').innerHTML,/aria-label="2025年，\d+个事件".*aria-label="2026年，\d+个事件"/,'年度分布按自然年递增并沿用事件单位');
assert.match(el('annual-years').innerHTML,/annual-year-label" aria-hidden="true">'25</,'年度柱使用两位缩写年份');
assert.match(el('annual-years').innerHTML,/title="2025年，\d+个事件"/,'年度柱悬浮保留完整年份');
assert.match(document.getElementById('annual-status').textContent,/有效范围：\d{4}\/\d{2}\/\d{2}~\d{4}\/\d{2}\/\d{2}/,'年度自选显示有效范围');
assert.ok(scopedBody.includes('id="annual-map"')&&scopedBody.includes('id="annual-shanghai-map"'));
annualStatButtons[3].onclick();
assert.match(el('annual-years').innerHTML,/aria-label="2025年，\d+位同伴".*aria-label="2026年，\d+位同伴"/,'切换分项更新年度分布数值与单位');
const scopedPartners=el('annual-metric-side').querySelectorAll('[data-annual-partner]');
scopedPartners.find(button=>button.dataset.annualPartner==='同伴甲').onclick();
assert.match(el('partner-detail-body').innerHTML,/places-detail-range">2025\/12\/31 至 2026\/01\/01<\/p>/,'ranking partner detail inherits the selected review period');
assert.equal(el('partner-detail-body').querySelectorAll('[data-partner-event]').length,2);
assert.ok(el('partner-detail-body').innerHTML.includes('data-partner-scope="current" aria-pressed="true">当前</button>'));
assert.ok(el('partner-detail-body').innerHTML.includes('data-partner-scope="all" aria-pressed="false">全库</button>'));
el('partner-detail-body').querySelectorAll('[data-partner-scope]').find(button=>button.dataset.partnerScope==='all').onclick();
assert.match(el('partner-detail-body').innerHTML,/places-detail-range">2025\/12\/30 至 2026\/01\/02<\/p>/,'all scope keeps the complete partner history');
assert.equal(el('partner-detail-body').querySelectorAll('[data-partner-event]').length,4);
el('partner-detail-close').onclick();
scopedPartners.find(button=>button.dataset.annualPartner==='同伴甲乙').onclick();
assert.equal(el('partner-detail-body').querySelectorAll('[data-partner-event]').length,1);
 assert.ok(el('partner-detail-body').innerHTML.includes('places-detail-range">2025/12/31 至 2025/12/31</p>'),'same-day partner range is not repeated');
el('partner-detail-close').onclick();
 assert.match(el('annual-body').innerHTML,/data-annual-overview-year="2025".*data-annual-overview-year="2026"/,'主页年度项按自然年递增且可直接展开记录');
 assert.ok(!scopedBody.includes('data-annual-month=')&&!scopedBody.includes('annual-year-detail'),'自选范围不再渲染月份柱或年份逐月统计表');
 annualStatButtons[3].onclick();
 startRange.value='2025-12-20';endRange.value='2025-12-25';endRange.onchange();
 assert.ok(document.getElementById('annual-body').innerHTML.includes('annual-year-distribution'),'单年自定义时段也显示年度分布');
 assert.ok(document.getElementById('annual-body').innerHTML.includes('annual-overview-year-link'),'单年自定义时段主页只显示一个年度项');
assert.match(document.getElementById('annual-status').textContent,/有效范围：/);
startRange.value='2025-12-31';endRange.value='2026-01-01';endRange.onchange();
assert.ok(document.getElementById('annual-body').innerHTML.includes('annual-year-distribution'),'跨年自定义时段恢复年度分布');
endRange.value='2025-12-30';endRange.onchange();
assert.ok(document.getElementById('annual-body').innerHTML.includes('开始日期须早于或等于结束日期。'));
assert.equal(document.getElementById('annual-export').disabled,true);
endRange.value='2026-01-01';endRange.onchange();
assert.equal(document.getElementById('annual-export').disabled,false);
annualStatButtons[1].onclick();
const rangeDaysHtml=el('annual-metric-side').innerHTML;
assert.ok(rangeDaysHtml.includes('annual-month-year-grid'),'custom activity heatmap becomes a 12-month by year matrix');
assert.equal((rangeDaysHtml.match(/data-heat-state="outside"/g)||[]).length,22,'out-of-range months stay distinct from zero months');
assert.equal((rangeDaysHtml.match(/data-heat-state="active"/g)||[]).length,2,'cross-year same month stays separate by year');
assert.match(rangeDaysHtml,/data-heat-year="2025"[^>]*data-heat-month="12"[^>]*data-heat-state="active"/,'the December 2025 cell keeps its own year-month');
assert.match(rangeDaysHtml,/data-heat-year="2026"[^>]*data-heat-month="1"[^>]*data-heat-state="active"/,'the January 2026 cell keeps its own year-month');
annualYear.value='2026';
annualYear.onchange({target:annualYear});
assert.ok(!els.has('annual-metro-expense')&&!document.getElementById('annual-body').innerHTML.includes('annual-metro-expense'),'切换年份后仍不渲染地铁费用');
assert.equal(annualStatButtons.filter(button=>button.attributes?.['aria-pressed']==='true').length,1,'切换年份保留当前分项');
assert.equal(annualStatButtons[1].attributes['aria-pressed'],'true');

assert.match(html,/<option value="place">地点<\/option><option value="shanghai">上海<\/option><option value="domestic">全国<\/option>/);
const metroColors=[];
L.layerGroup=()=>dummy();
L.polyline=(lines,options)=>{if(/^#[\da-f]{6}$/i.test(options.color))metroColors.push(options.color);return dummy();};
L.polygon=()=>dummy();
const mainShanghaiDistricts=[];
L.geoJSON=(data,options)=>{
 if(options?.coordsToLatLng)mainShanghaiDistricts.push(data.features.map(f=>f.properties.name));
 return dummy();
};
document.getElementById('level').value='shanghai';
const beforeShanghaiFits=mapFits.length;
await document.getElementById('level').onchange();
assert.deepEqual(mapViews.at(-1)?.[0],[31.23,121.47]);
assert.equal(mapViews.at(-1)?.[1],9);
assert.equal(mapFits.length,beforeShanghaiFits);
assert.equal(shanghaiControl.hidden,false);
assert.deepEqual(shanghaiInputs.map(i=>i.checked),[false,true,true,false,true]);
const metroInput=shanghaiInputs[0];
metroInput.checked=true;
shanghaiControl.listeners.change({target:metroInput});
assert.deepEqual(JSON.parse(savedStorage.get('atlas-shanghai-layers')),{boundaries:true,roads:true,metro:true,landmarks:false,aggregate:true});
assert.equal(mapFits.length,beforeShanghaiFits);
document.getElementById('reset').onclick();
assert.ok(mapFits.length>beforeShanghaiFits);
assert.ok(mainShanghaiDistricts[0].includes('崇明区'));
assert.ok(metroColors.includes('#E4002B')&&metroColors.includes('#97D700'));
assert.ok(document.getElementById('provider').disabled);
const afterShanghaiFits=mapFits.length;
const focusVisitedCities=document.getElementById('annual-focus-visited');
const includeSouthChinaSea=document.getElementById('annual-include-south-china-sea');
const includeChongming=document.getElementById('annual-include-chongming');
const annualViewButtons=()=>el('annual-body').querySelectorAll('[data-shanghai-map-view]');
includeSouthChinaSea.checked=false;includeSouthChinaSea.onchange();
focusVisitedCities.checked=true;focusVisitedCities.onchange();
assert.ok(includeSouthChinaSea.disabled);
includeChongming.checked=false;includeChongming.onchange();
annualViewButtons().find(button=>button.dataset.shanghaiMapView==='center').onclick();
const innerRing=document.getElementById('annual-inner-ring');
innerRing.checked=true;innerRing.onchange();
assert.deepEqual(JSON.parse(localStorage.getItem('atlas-review-map-options')),{focusVisitedCities:true,includeSouthChinaSea:false,includeChongming:false,innerRing:true,aggregateShanghai:false});
assert.equal(mapFits.length,afterShanghaiFits);
assert.equal(mainShanghaiDistricts.length,2);
annualDialog.close();
await document.getElementById('annual').onclick();
assert.equal(includeChongming.checked,false);
assert.equal(includeSouthChinaSea.checked,false);
assert.ok(includeSouthChinaSea.disabled);
focusVisitedCities.checked=false;focusVisitedCities.onchange();
assert.equal(includeSouthChinaSea.disabled,false);
assert.equal(includeSouthChinaSea.checked,false);
const shanghaiViewButtons=annualViewButtons();
assert.deepEqual(shanghaiViewButtons.map(button=>button.dataset.shanghaiMapView),['city','center']);
const shanghaiTogglesEl=el('annual-shanghai-toggles'),shanghaiEastEl=el('annual-shanghai-east-toggles');
assert.ok(shanghaiTogglesEl.innerHTML.includes('annual-include-chongming'),'city view keeps Chongming in the left slot');
assert.ok(shanghaiEastEl.innerHTML.includes('annual-aggregate-shanghai'),'city view puts aggregate in the right slot');
assert.ok(!shanghaiTogglesEl.innerHTML.includes('annual-inner-ring')&&!shanghaiEastEl.innerHTML.includes('annual-inner-ring'),'city view omits the ineffective inner-ring option');
shanghaiViewButtons.find(button=>button.dataset.shanghaiMapView==='center').onclick();
assert.equal(el('annual-shanghai-map').dataset.view,'center');
assert.ok(!shanghaiTogglesEl.innerHTML.includes('annual-include-chongming'),'core view omits the out-of-scope Chongming option');
assert.ok(shanghaiTogglesEl.innerHTML.includes('annual-inner-ring')&&shanghaiEastEl.innerHTML.includes('annual-aggregate-shanghai'),'core view swaps inner-ring into the left slot and keeps aggregate on the right');
assert.equal(el('annual-inner-ring').checked,true,'core view restores its persisted inner-ring state');
assert.match(el('annual-shanghai-map').getAttribute('aria-label'),/核心/);
shanghaiViewButtons.find(button=>button.dataset.shanghaiMapView==='city').onclick();
assert.equal(el('annual-shanghai-map').dataset.view,'city');
assert.ok(shanghaiTogglesEl.innerHTML.includes('annual-include-chongming')&&shanghaiEastEl.innerHTML.includes('annual-aggregate-shanghai'));
assert.equal(el('annual-include-chongming').checked,false,'city view restores its persisted option state');
assert.ok(!shanghaiTogglesEl.innerHTML.includes('annual-inner-ring'),'returning to city drops the core-only inner-ring option');

const tripCalendar=[
 'BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:synthetic-dated-trip','DTSTAMP:20260101T000000Z',
 'DTSTART:20260404T103000','DTEND:20260406T223000','SUMMARY:合成之旅','LOCATION:未分配测试地点',
 'DESCRIPTION:Day 1\\nPlace: 测试公园旧称\\nDay 2\\nPlace: 测试博物馆乙','END:VEVENT','END:VCALENDAR','',
].join('\r\n');
calendarContent=tripCalendar;
await reloadCalendarButton.onclick();
editTimeRange('2026-04-04','2026-04-06');
const tripList=el('events');
assert.deepEqual(tripList.querySelectorAll('[data-filter-place]').map(el=>el.dataset.filterPlace),['测试博物馆乙','测试公园甲','未分配测试地点']);
assert.equal(tripList.querySelectorAll('[data-event-detail]').length,3);
tripList.querySelectorAll('[data-filter-place]')[1].onclick();
assert.equal(el('place-detail-dialog').open,true);
el('place-detail-dialog').close();
assert.deepEqual(tripList.querySelectorAll('[data-event-day]').map(el=>el.dataset.eventDay),['2026-04-06','2026-04-05','2026-04-04']);
el('unselect').onclick();
tripList.querySelectorAll('[data-event-day]').find(button=>button.dataset.eventDay==='2026-04-05').onclick();
assert.match(el('event-count').innerHTML,/count-hit">1<\/span> \/ <span class="count-total">\d+/);
assert.equal(tripList.querySelectorAll('[data-filter-place]')[0].dataset.filterPlace,'测试博物馆乙');
assert.match(el('activefilters').innerHTML,/2026\/04\/05/);
el('unselect').onclick();
// First-day filter keeps the LOCATION-only place; the last day must not backfill it.
tripList.querySelectorAll('[data-event-day]').find(button=>button.dataset.eventDay==='2026-04-04').onclick();
assert.ok([...tripList.querySelectorAll('[data-filter-place]')].some(el=>el.dataset.filterPlace==='未分配测试地点'),'first-day filter counts the LOCATION-only place');
el('unselect').onclick();
tripList.querySelectorAll('[data-event-day]').find(button=>button.dataset.eventDay==='2026-04-06').onclick();
assert.ok(![...tripList.querySelectorAll('[data-filter-place]')].some(el=>el.dataset.filterPlace==='未分配测试地点'),'last-day filter must not backfill the LOCATION-only place');
el('unselect').onclick();
// The LOCATION-only place now shows on the first day, so place and keyword search
// find it consistently with the unfiltered list instead of dropping the row.
el('searchscope').value='place';
el('search').value='未分配测试地点';
el('search').oninput();
assert.equal(tripList.querySelectorAll('[data-event-detail]').length,1,'place search finds the first-day LOCATION place');
el('unselect').onclick();
el('searchscope').value='all';
el('search').value='未分配测试地点';
el('search').oninput();
assert.equal(tripList.querySelectorAll('[data-event-detail]').length,1,'keyword search finds the first-day LOCATION place');
el('unselect').onclick();
el('searchscope').value='event';

// --- Regression: place dates must come only from the imported calendar ---
// A 10-column place table (no date columns) and a legacy 12-column table whose
// firstShown/lastShown hold deliberately wrong dates must yield identical
// calendar-derived first/last; removing or replacing calendar events must recompute.
const placeHeaders10 = ['location','address','adcode','lat','lon','valid','type','labels','aliases','business_area'];
const placeRow = (location,address,lat,lon,type,labels) =>
 [location,address,'',lat,lon,'',type,labels,'',''].join(',');
const placesCsv10 = '\uFEFF' + [
 placeHeaders10.join(','),
 placeRow('合成公园','合成地址一号','31.20','121.40','out','户外'),
 placeRow('合成博物馆','合成地址二号','39.90','116.40','art','文化'),
].join('\r\n') + '\r\n';
const placesCsv12 = '\uFEFF' + [
 [...placeHeaders10,'firstShown','lastShown'].join(','),
 placeRow('合成公园','合成地址一号','31.20','121.40','out','户外') + ',90/01/01,91/12/31',
 placeRow('合成博物馆','合成地址二号','39.90','116.40','art','文化') + ',90/01/01,91/12/31',
].join('\r\n') + '\r\n';
const syntheticCalendar = (parkDays, museumDay = '20191102') => {
 const events = [];
 parkDays.forEach((day,index)=>events.push(['UID:synth-park-'+index,'DTSTART:'+day+'T100000Z','SUMMARY:合成公园到访','LOCATION:合成公园']));
 if (museumDay) events.push(['UID:synth-museum','DTSTART:'+museumDay+'T100000Z','SUMMARY:合成博物馆到访','LOCATION:合成博物馆']);
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas synthetic regression//EN',
  ...events.flatMap(([uid,start,summary,location])=>['BEGIN:VEVENT',uid,'DTSTAMP:20260101T000000Z',start,summary,location,'END:VEVENT']),
  'END:VCALENDAR',''].join('\r\n');
};
async function loadPlacesCsv(csv) {
 const savedFetch = globalThis.fetch;
 globalThis.fetch = (input,options) => input==='api/places'
  ? Promise.resolve({ok:true,json:async()=>({...parseCSV(csv),version:'synthetic-'+csv.length,file:'place.csv'})})
  : savedFetch(input,options);
 try { await reloadPlacesButton.onclick(); } finally { globalThis.fetch = savedFetch; }
}
const placeRange = (name) => {
 const chip = [...el('events').querySelectorAll('[data-filter-place]')].find(button=>button.dataset.filterPlace===name);
 assert.ok(chip, 'expected a place chip for '+name);
 chip.onclick();
 assert.equal(el('place-detail-dialog').open,true);
 const html = el('place-detail-body').innerHTML;
 assert.ok(html.includes('data-insight-event='),'place detail lists related events');
 assert.match(html,/data-insight-event="\d+"[^>]*aria-haspopup="dialog"[^>]*aria-controls="event-detail-dialog"[^>]*aria-label="[^"]+，查看事件详情"/,'place event rows share dialog associations and accessible names');
 el('place-detail-dialog').close();
 const match = /(\d{4}\/\d{2}\/\d{2}) 至 (\d{4}\/\d{2}\/\d{2})/.exec(html);
 assert.ok(match, 'expected a date range in place detail, got: '+html.slice(0,160));
 return [match[1], match[2] || match[1]];
};
el('search').value='';
el('search').oninput();
el('unselect').onclick();
calendarContent = syntheticCalendar(['20200315','20210620']);
await reloadCalendarButton.onclick();
editTimeRange('2019-01-01','2022-12-31');
await loadPlacesCsv(placesCsv10);
const range10 = placeRange('合成公园');
assert.deepEqual(range10,['2020/03/15','2021/06/20'],'10-column place table uses calendar dates');
await loadPlacesCsv(placesCsv12);
assert.deepEqual(placeRange('合成公园'),range10,'legacy 12-column table with bogus firstShown/lastShown must match');
assert.deepEqual(placeRange('合成博物馆'),['2019/11/02','2019/11/02'],'second place dates come from calendar');
calendarContent = syntheticCalendar(['20200315']);
await reloadCalendarButton.onclick();
assert.deepEqual(placeRange('合成公园'),['2020/03/15','2020/03/15'],'removing the latest event updates last date');
calendarContent = syntheticCalendar(['20200315','20221107']);
await reloadCalendarButton.onclick();
editTimeRange('2019-01-01','2022-12-31');
assert.deepEqual(placeRange('合成公园'),['2020/03/15','2022/11/07'],'replacing calendar events updates dates');
assert.deepEqual(placeRange('合成博物馆'),['2019/11/02','2019/11/02'],'other place dates unaffected by another place');
console.log(JSON.stringify({placeDatesFromCalendar:'passed',tenVsTwelveColumns:'passed',eventRemovalRecompute:'passed',eventReplaceRecompute:'passed',testDataOnly:true}));

// --- 地点范围：当前范围 / 全部范围，以及记录状态四态与别名 ---
// app.js 通过 getLibraryPlaces() 给地点面板「全部范围」提供数据：Map<主名,{count,first,last,recordState}>。
// 记录状态按“当前日期范围（忽略临时关键词）+ 完整日历 + 排除规则前后”判定，次数和首次/最近日期
// 取完整日历（与 getPlaces 的日期格式一致）。rangePlaceCounts() 是「当前范围」数据，只含范围内
// 且符合事件筛选与规则的地点。两者对比即验证范围切换：当前范围窄，全部范围含整库与库外记录。
const scopeHeaders = ['location','address','adcode','lat','lon','valid','type','labels','aliases','business_area'];
const scopeCsv = '\uFEFF' + [
 scopeHeaders.join(','),
 ['有记录地点甲','合成地址A','','31.10','121.10','no','out','户外','记录别名子',''].join(','),
 ['历史地点乙','合成地址B','','31.20','121.20','','art','文化','',''].join(','),
 ['Synthetic excluded place','合成地址C','','31.30','121.30','','other','','',''].join(','),
 ['空白地点丁','合成地址D','','31.40','121.40','','other','','',''].join(','),
].join('\r\n') + '\r\n';
const scopeCalendar = (events) => ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas place scope//EN',
 ...events.flatMap(([uid,start,summary,location])=>['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20260101T000000Z','DTSTART:'+start,'SUMMARY:'+summary,'LOCATION:'+location,'END:VEVENT']),
 'END:VCALENDAR',''].join('\r\n');
const scopeEvents = [
 ['scope-recorded','20210501T100000Z','记录访问','记录别名子'],
 ['scope-history','20180303T100000Z','历史访问','历史地点乙'],
 ['scope-filtered','20210502T100000Z','过滤访问','Synthetic excluded place'],
];
// first/last 与 getPlaces 一致，是以 UTC 毫秒表示的一天；按 UTC 取年月日格式化。
const fmtDay = (day) => {
 if (day == null) return null;
 const date = new Date(day);
 return date.getUTCFullYear() + '/' + String(date.getUTCMonth() + 1).padStart(2, '0') + '/' + String(date.getUTCDate()).padStart(2, '0');
};
el('search').value='';
el('search').oninput();
el('unselect').onclick();
el('exclude').checked = true;
calendarContent = scopeCalendar(scopeEvents);
await reloadCalendarButton.onclick();
editTimeRange('2019-01-01','2022-12-31');
await loadPlacesCsv(scopeCsv);
const library = appApi.getLibraryPlaces();
const recordStates = Object.fromEntries([...library].map(([name,info])=>[name,info.recordState]));
assert.deepEqual(recordStates, {
 '有记录地点甲':'recorded',
 '历史地点乙':'history',
 'Synthetic excluded place':'filtered',
 '空白地点丁':'none',
}, 'all scope resolves each library place to exactly one record state');
// 当前范围只保留当前日期范围内有记录的地点；全部范围保留整库和无记录地点。
assert.deepEqual([...appApi.rangePlaceCounts().keys()].sort(), ['有记录地点甲'], 'current scope only has in-range places');
assert.ok(library.has('空白地点丁'), 'all scope keeps library places that have no records');
assert.ok(!library.has('记录别名子'), 'calendar alias is folded into the primary place name');
// 当前范围内有记录：次数与首次/最近日期取完整日历；营业状态（停业）与记录状态彼此独立。
assert.equal(library.get('有记录地点甲').count, 1);
assert.equal(fmtDay(library.get('有记录地点甲').first), '2021/05/01');
assert.equal(fmtDay(library.get('有记录地点甲').last), '2021/05/01');
// 历史记录：完整日历中有记录但全部落在当前范围外，仍给出真实次数与日期。
assert.equal(library.get('历史地点乙').count, 1);
assert.equal(fmtDay(library.get('历史地点乙').last), '2018/03/03');
// 已过滤 / 暂无记录：没有记录次数，也不编造日期。
assert.equal(library.get('Synthetic excluded place').count, 0);
assert.equal(library.get('Synthetic excluded place').first, null);
assert.equal(library.get('空白地点丁').last, null);
// 空日历（没有任何地点记录）时仍返回整库，记录状态全部为 none，保证空日历也能看地点。
calendarContent = scopeCalendar([['scope-noplace','20210601T100000Z','无地点事件','']]);
await reloadCalendarButton.onclick();
const emptyStates = [...appApi.getLibraryPlaces().values()].map((info)=>info.recordState);
assert.ok(emptyStates.length >= 4 && emptyStates.every((state)=>state==='none'), 'empty calendar still lists library places as none');
calendarContent = scopeCalendar(scopeEvents);
await reloadCalendarButton.onclick();
console.log(JSON.stringify({placeScopeCurrentVsAll:'passed',recordStatesFour:'passed',aliasToPrimary:'passed',emptyCalendarLibrary:'passed',testDataOnly:true}));

// --- 同伴详情：当前日历范围、真实身份、同日合并与同次数拼音排序 ---
{
 const partnerCalendar = (events) => ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas partner detail//EN',
  ...events.flatMap(([uid,start,summary,location,description])=>['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20260101T000000Z','DTSTART:'+start,'SUMMARY:'+summary,'LOCATION:'+location,'DESCRIPTION:'+description,'END:VEVENT']),
  'END:VCALENDAR',''].join('\r\n');
 el('search').value='';
 el('search').oninput();
 el('unselect').onclick();
 el('exclude').checked=false;
 el('merge-same-day').checked=true;
 el('split-trip-days').checked=true;
 calendarContent = partnerCalendar([
  ['partner-a1','20210501T100000Z','共同事件一','场地','Partner: 同伴甲；同伴乙'],
  ['partner-a2','20210501T100000Z','共同事件二','波地','Partner: 同伴甲'],
  ['partner-b1','20210502T100000Z','共同事件三','场地','Partner: 同伴甲；同伴甲乙\\nPlace: 阿地；安地；暗地'],
  ['partner-b2','20210503T100000Z','相似姓名事件','阿地','Partner: 同伴甲乙'],
  ['partner-empty','20210504T100000Z','无地点事件','','Partner: 同伴空'],
 ]);
 await reloadCalendarButton.onclick();
 editTimeRange('2019-01-01','2022-12-31');
 const partnerChip = [...el('events').querySelectorAll('[data-filter-person]')].find(button=>button.dataset.filterPerson==='同伴甲');
 assert.ok(partnerChip,'expected a partner link for 同伴甲');
 partnerChip.onclick();
 assert.equal(el('partner-detail-dialog').open,true);
 let partnerHtml = el('partner-detail-body').innerHTML;
 assert.match(partnerHtml,/places-detail-range">2021\/05\/01 至 2021\/05\/02<\/p>/,'same-day occurrences merge into one partner count');
 assert.equal((partnerHtml.match(/data-partner-event=/g)||[]).length,3,'similar names are matched by real identity only');
 assert.ok(!partnerHtml.includes('相似姓名事件'));
 const placeOrder = [...partnerHtml.matchAll(/data-partner-place="\d+"[^>]*>([^<]+)<\/button>/g)].map(match=>match[1]);
 assert.deepEqual(placeOrder,['场地','阿地','安地','暗地','波地'],'places sort by count descending then Chinese pinyin ascending, stably for homophones');
 assert.match(partnerHtml,/相关地点：<\/strong>5个<\/h4>/);
 el('partner-detail-close').onclick();
 el('merge-same-day').checked=false;
 partnerChip.onclick();
 assert.match(el('partner-detail-body').innerHTML,/places-detail-range">2021\/05\/01 至 2021\/05\/02<\/p>/,'same-day occurrences count separately when same-day merge is off');
 el('partner-detail-close').onclick();
 el('merge-same-day').checked=true;
 const emptyChip = [...el('events').querySelectorAll('[data-filter-person]')].find(button=>button.dataset.filterPerson==='同伴空');
 assert.ok(emptyChip,'expected partner without places');
 emptyChip.onclick();
 const emptyHtml = el('partner-detail-body').innerHTML;
 assert.match(emptyHtml,/places-detail-range">2021\/05\/04 至 2021\/05\/04<\/p>/,'single event shows its real day without inventing a range');
 assert.match(emptyHtml,/相关地点：<\/strong>0个<\/h4>/,'empty places show the real zero total');
 assert.ok(emptyHtml.includes('没有共同地点'),'empty places keep their empty message');
 assert.ok(emptyHtml.includes('class="empty"')&&emptyHtml.includes('empty-icon'),'empty places use the shared empty state');
 assert.equal((emptyHtml.match(/data-partner-event=/g)||[]).length,1,'events stay listed even when places are empty');
 el('partner-detail-close').onclick();
 console.log(JSON.stringify({partnerIdentityRangeAndSorting:'passed',testDataOnly:true}));
}

// --- 同伴详情滚动列表：完整行、无重复、重开与换人隔离 ---
{
 const partnerCalendar = (events) => ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas partner pagination//EN',
  ...events.flatMap(([uid,start,summary,location,description])=>['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20260101T000000Z','DTSTART:'+start,'SUMMARY:'+summary,'LOCATION:'+location,'DESCRIPTION:'+description,'END:VEVENT']),
  'END:VCALENDAR',''].join('\r\n');
 el('search').value='';
 el('search').oninput();
 el('unselect').onclick();
 el('exclude').checked=false;
 el('merge-same-day').checked=true;
 el('split-trip-days').checked=true;
 const bulk=[];
 for(let i=0;i<13;i++){
  bulk.push(['bulk-'+i,'202105'+String(1+i).padStart(2,'0')+'T100000Z','分页事件'+i,'共同场地'+(i+1),'Partner: 同伴甲'+(i<12?'；同伴乙':'')]);
 }
 for(let i=0;i<10;i++){
  bulk.push(['limit-'+i,'202205'+String(1+i).padStart(2,'0')+'T100000Z','上限事件'+i,'上限场地'+(i+1),'Partner: 同伴丙']);
 }
 calendarContent = partnerCalendar(bulk);
 await reloadCalendarButton.onclick();
 editTimeRange('2019-01-01','2022-12-31');
 const chips = name => el('events').querySelectorAll('[data-filter-person]').filter(button=>button.dataset.filterPerson===name);
 const body=el('partner-detail-body');
 const chipA=chips('同伴甲')[0];
 assert.ok(chipA,'expected the over-limit partner link');
 chipA.onclick();
 assert.equal(el('partner-detail-dialog').open,true);
 assert.match(body.innerHTML,/places-detail-range">2021\/05\/01 至 2021\/05\/13<\/p>/,'initial count shows the full event total');
 assert.match(body.innerHTML,/相关地点：<\/strong>13个<\/h4>/,'initial count shows the full place total');
 const checkRows=(events,places)=>{
  assert.deepEqual(body.querySelectorAll('[data-partner-event]').map(button=>Number(button.dataset.partnerEvent)),Array.from({length:events},(_,i)=>i));
  assert.deepEqual(body.querySelectorAll('[data-partner-place]').map(button=>Number(button.dataset.partnerPlace)),Array.from({length:places},(_,i)=>i));
  assert.equal(body.querySelectorAll('[data-partner-more]').length,0);
 };
 checkRows(13,13);
 el('partner-detail-close').onclick();
 chipA.onclick();
 checkRows(13,13);
 body.querySelectorAll('[data-partner-event]')[0].onclick();
 assert.equal(el('event-detail-dialog').open,true,'event detail opens above the partner popup');
 const chipB=chips('同伴乙')[0];
 assert.ok(chipB,'expected the second partner link');
 chipB.onclick();
 assert.equal(el('partner-detail-dialog').open,true,'nested partner click keeps the partner popup open');
 assert.equal(el('event-detail-dialog').open,false,'nested partner click closes the event detail');
 assert.equal(el('partner-detail-title').textContent,'同伴乙');
 assert.match(body.innerHTML,/places-detail-range">2021\/05\/01 至 2021\/05\/12<\/p>/,'new partner shows its own full count and time range');
 checkRows(12,12);
 assert.ok(!body.innerHTML.includes('分页事件12'),'previous partner rows do not leak into the new popup');
 el('partner-detail-close').onclick();
 const chipC=chips('同伴丙')[0];
 assert.ok(chipC,'expected the exact-limit partner link');
 chipC.onclick();
 assert.match(body.innerHTML,/places-detail-range">2022\/05\/01 至 2022\/05\/10<\/p>/);
 assert.match(body.innerHTML,/相关地点：<\/strong>10个<\/h4>/);
 checkRows(10,10);
 el('partner-detail-close').onclick();
 console.log(JSON.stringify({partnerScrollingAndIsolation:'passed',testDataOnly:true}));
}

// --- 并行 UI 对接：index.html 的地点工具栏与设置列表移除 ---
// #places-header-controls 直接子元素依次为 button#places-scope、label#places-sort-picker、
// button#places-view、button#places-search；#places-levels 已移除；#places-filter 留在标题数量旁。
const indexHtml = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8');
{
 const controlsOpen = indexHtml.indexOf('id="places-header-controls"');
 assert.ok(controlsOpen > 0, 'index.html must contain #places-header-controls');
 const controlsHtml = indexHtml.slice(controlsOpen, indexHtml.indexOf('</header>', controlsOpen));
 const order = [...controlsHtml.matchAll(/id="(places-scope|places-sort-picker|places-view|places-search)"/g)].map(m => m[1]);
 assert.deepEqual(order, ['places-scope', 'places-sort-picker', 'places-view', 'places-search'], 'header controls render in order');
 assert.ok(!indexHtml.includes('id="places-levels"'), 'place level tabs are removed');
 for (const name of ['search', 'sort', 'target', 'expand', 'eye', 'activity-compass']) {
  const symbol = new RegExp('<symbol id="icon-' + name + '"[^>]*>').exec(indexHtml)?.[0] || '';
  assert.match(symbol, /viewBox="0 0 24 24"/, name + ' icon keeps the shared 24px viewBox');
  assert.match(symbol, /stroke-width="1\.8"/, name + ' icon uses the shared toolbar stroke width');
 }
 const innerOf = (id) => {
  const m = new RegExp('<button[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</button>').exec(indexHtml);
  return m ? m[1] : '';
 };
 const tagOf = (id) => {
  const m = new RegExp('<button[^>]*id="' + id + '"[^>]*>').exec(indexHtml);
  return m ? m[0] : '';
 };
 const hrefOf = (id) => {
  const m = /<use[^>]*href="([^"]+)"/.exec(innerOf(id));
  return m ? m[1] : '';
 };
 const scopeTag = tagOf('places-scope');
 assert.match(scopeTag, /type="button"/, 'places scope is a native button');
 assert.match(scopeTag, /aria-pressed="false"/, 'scope starts in the current (unpressed) state');
 assert.ok(/<use[^>]*href="#icon-[^"]+"/.test(innerOf('places-scope')), 'scope icon is a swappable sprite reference');
 assert.equal(innerOf('places-scope').replace(/<[^>]*>/g, '').trim(), '当前', 'scope shows the current state text');
 const viewTag = tagOf('places-view');
 assert.match(viewTag, /type="button"/, 'places view is a native button');
 assert.match(viewTag, /aria-pressed="false"/, 'view starts in overview (unpressed)');
 assert.ok(/<use[^>]*href="#icon-[^"]+"/.test(innerOf('places-view')), 'view icon is a swappable sprite reference');
 assert.equal(innerOf('places-view').replace(/<[^>]*>/g, '').trim(), '总览', 'view shows overview text');
 assert.ok(hrefOf('places-scope') && hrefOf('places-view') && hrefOf('places-scope') !== hrefOf('places-view'), 'scope and view start on different state icons');
 assert.ok(/<use[^>]*href="#icon-[^"]+"/.test(innerOf('places-search')), 'search carries its own sprite icon');
 const searchTag = tagOf('places-search');
 assert.match(searchTag, /type="button"/, 'places search is a native button');
 assert.match(searchTag, /aria-expanded="false"/, 'search starts collapsed');
 assert.match(indexHtml, /<label[^>]*id="places-sort-picker"[^>]*>/, 'sort picker is a label');
 const countIndex = indexHtml.indexOf('id="places-count"');
 const filterIndex = indexHtml.indexOf('id="places-filter"');
 assert.ok(countIndex > 0 && filterIndex > countIndex && filterIndex < controlsOpen, 'filter hint stays beside the title count, left of the toolbar');
 assert.match(indexHtml, /<button[^>]*id="places-filter"[^>]*hidden/, 'filter hint starts hidden');
  const styleCss = (await Promise.all(styleFiles.map(file=>fs.readFile(new URL('../'+file, import.meta.url), 'utf8')))).join('\n');
 assert.ok(styleCss.includes('#search::-webkit-search-cancel-button'), 'event search hides the native cancel glyph');
 assert.match(indexHtml, /<span class="event-search-field"><input id="search"[^>]*><button[^>]*type="button"[^>]*id="event-search-clear"[^>]*hidden/, 'event search × is a native hidden button inside the search field');
 console.log(JSON.stringify({placesToolbarContract:'passed',settingsPlaceListPresent:indexHtml.includes('place-list-details')}));
 assert.ok(!indexHtml.includes('place-list-details'));
}

// Clear both submitted and draft keywords while keeping unrelated conditions.
{
 el('timeline-current').onclick();
 const independentDate=el('timeline-date-conditions').innerHTML;
 assert.ok(independentDate.length>0,'date filter is active before searching');
 const beforeSearch=el('activefilters').innerHTML;
 el('searchscope').value='event';
 el('search').value='stacked-clear-fixture';
 el('search').oninput();
 el('searchform').onsubmit({preventDefault(){},isComposing:false});
 const stacked=el('activefilters').innerHTML;
 assert.notEqual(stacked,beforeSearch,'submitted search adds a chip');
 el('search').value='draft-only';
 el('search').oninput();
 assert.equal(el('event-search-clear').hidden,false,'non-empty draft shows the clear button');
 assert.ok(el('activefilters').innerHTML.includes('data-remove-draft'),'typing shows the draft preview');
 el('event-search-clear').onclick();
 assert.equal(el('search').value,'','clear empties the event search input');
 assert.equal(el('activefilters').innerHTML,stacked,'clear preserves submitted search and independent filters');
 assert.equal(el('timeline-date-conditions').innerHTML,independentDate,'clear preserves the date filter');
 assert.equal(el('event-search-clear').hidden,true,'clear hides the clear button');
 console.log(JSON.stringify({eventSearchClear:'passed',testDataOnly:true}));
}

// --- 日期上下限：两组起止控件共用真实日历有效事件的本地最早与最晚日期 ---
{
 const minCalendar = (events) =>
  ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas date bounds//EN',
   ...events.flatMap(([uid,start,summary,extra=[]])=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20260101T000000Z',start,'SUMMARY:'+summary,...extra,'END:VEVENT',
   ]),
   'END:VCALENDAR',''].join('\r\n');
 const validMin = [
  ['min-all','DTSTART;VALUE=DATE:20220610','最早全天'],
  ['min-next','DTSTART:20220611T010000','次日事件'],
  ['min-cross','DTSTART:20220612T100000','跨日事件',['DTEND:20220614T100000']],
  ['min-future','DTSTART:20990101T100000','未来事件'],
  ['min-cancel','DTSTART:20210101T100000','已取消事件',['STATUS:CANCELLED']],
  ['min-cancel-late','DTSTART:20230101T100000','已取消晚事件',['STATUS:CANCELLED']],
 ];
 calendarContent = minCalendar(validMin);
 await reloadCalendarButton.onclick();
 for (const id of ['from','to','annual-range-from','annual-range-to']) {
  assert.equal(el(id).min, '2022-06-10', id+' exposes the earliest valid local date as min');
  assert.equal(el(id).attributes?.min, '2022-06-10', id+' mirrors min in its attribute');
  assert.equal(el(id).max, '2022-06-14', id+' exposes the latest valid local date as max');
  assert.equal(el(id).attributes?.max, '2022-06-14', id+' mirrors max in its attribute');
 }
 el('search').value='synthetic-no-date-min';
 el('search').oninput();
 assert.equal(el('from').min,'2022-06-10','active event filters never raise the calendar min');
 assert.equal(el('from').max,'2022-06-14','active event filters never lower the calendar max');
 el('unselect').onclick();
 editTimeRange('2022-06-09','2022-06-20');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-10','2022-06-14'],'start below min and end above max clamp to the real event bounds');
 assert.match(el('range-draft-status').textContent,/已调整到有效范围：2022\/06\/10~2022\/06\/14/,'clamping the range shows visible bounds feedback');
 assert.equal(el('range-draft-status').hidden,false);
 assert.equal(rangeText(),'2022/06/10~2022/06/14','applied range uses the clamped start and end dates');
 editTimeRange('2022-06-10','2022-06-10');
 assert.equal(rangeText(),'2022/06/10~2022/06/10','the exact min date remains selectable');
 editTimeRange('2022-06-14','2022-06-14');
 assert.equal(rangeText(),'2022/06/14~2022/06/14','the exact max date remains selectable');
 editTimeRange('2022-06-01','2022-06-05');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-10','2022-06-10'],'a wholly early range never inverts start and end');
 editTimeRange('2023-01-01','2023-02-01');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-14','2022-06-14'],'a wholly late range never inverts start and end');
 editTimeRange('2022-06-11','2023-01-01');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-11','2022-06-14'],'a late end clamps to max while a valid start stays');
 editTimeRange('2023-01-01','2022-06-10');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-14','2022-06-14'],'clamping a late start never inverts the range');
 assert.equal(el('timeline-range-error').hidden,true);
 el('timeline-range').onclick();
 el('from').value='2022-06-01';
 el('to').value='2022-06-20';
 el('from').onchange();
 assert.deepEqual([el('from').value,el('to').value],['2022-06-10','2022-06-14'],'editing start earlier commits the min date and clamps the end');
 assert.match(el('range-draft-status').textContent,/已调整到有效范围：2022\/06\/10~2022\/06\/14/,'change clamping shows visible bounds feedback');
 el('from').value='2022-06-01';
 el('from').onblur();
 assert.equal(el('from').value,'2022-06-10','blurring start earlier commits the min date');
 el('from').value='2022-06-10';
 el('to').value='2023-01-01';
 el('to').oninput();
 assert.deepEqual([el('from').value,el('to').value],['2022-06-10','2022-06-14'],'typing or pasting a late end clamps on input');
 el('from').value='2022-06-20';
 el('to').value='2022-06-01';
 el('to').onchange();
 assert.deepEqual([el('from').value,el('to').value],['2022-06-10','2022-06-10'],'clamping end below min does not invert the range');
 el('from').value='2022-06-11';
 el('to').value='2022-06-11';
 el('from').onchange();
 const juneDays=el('range-days').innerHTML;
 assert.match(juneDays,/data-range-day="2022-06-09"[^>]*disabled aria-disabled="true"/,'calendar days before min are disabled');
 assert.match(juneDays,/data-range-day="2022-06-15"[^>]*disabled aria-disabled="true"/,'calendar days after max are disabled');
 assert.ok(!/data-range-day="2022-06-10"[^>]*disabled/.test(juneDays),'the min date stays selectable');
 assert.ok(!/data-range-day="2022-06-14"[^>]*disabled/.test(juneDays),'the max date stays selectable');
 assert.equal(el('range-month-prev').disabled,true,'previous month is disabled in the min month');
 assert.equal(el('range-month-next').disabled,true,'next month is disabled in the max month');
 pickRangeDay('2022-06-11');
 pickRangeDay('2023-01-03');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-11','2022-06-11'],'out-of-range calendar day is disabled and ignored');
 assert.equal(el('range-draft-status').hidden,false,'ignored out-of-range day keeps the anchor prompt');
 let keyPrevented=0;
 el('range-days').onkeydown({key:'ArrowLeft',altKey:false,ctrlKey:false,metaKey:false,target:{closest:()=>({dataset:{rangeDay:'2022-06-10'}})},preventDefault(){keyPrevented++;}});
 assert.equal(keyPrevented,1);
 assert.deepEqual([el('from').value,el('to').value],['2022-06-11','2022-06-11'],'arrow keys never select a date before min');
 pickRangeDay('2022-06-13');
 assert.deepEqual([el('from').value,el('to').value],['2022-06-11','2022-06-13'],'in-range calendar selection completes a clamped range');
 el('timeline-range-cancel').onclick();
 el('timeline-range').onclick();
 assert.equal(el('range-draft-status').hidden,false,'opening the range dialog shows a status hint');
 assert.match(el('range-draft-status').textContent,/有效范围：2022\/06\/10~2022\/06\/14/,'opening shows the effective date bounds');
 el('timeline-range-cancel').onclick();
 await document.getElementById('annual').onclick();
 assert.equal(startRange.min,'2022-06-10','annual custom start shares the same min');
 assert.equal(startRange.max,'2022-06-14','annual custom start shares the same max');
 assert.equal(endRange.max,'2022-06-14','annual custom end shares the same max');
 annualYear.value='range';
 annualYear.onchange({target:annualYear});
 assert.match(document.getElementById('annual-status').textContent,/有效范围：2022\/06\/10~2022\/06\/14/,'annual custom open shows the effective bounds');
 assert.ok(document.getElementById('annual-body').innerHTML.includes('annual-year-distribution'),'single-year custom period keeps its yearly summary');
 startRange.value='2022-06-01';
 endRange.value='2022-06-20';
 startRange.onchange();
 assert.deepEqual([startRange.value,endRange.value],['2022-06-10','2022-06-14'],'annual custom range clamps both ends on change');
 assert.match(document.getElementById('annual-status').textContent,/^有效范围：2022\/06\/10~2022\/06\/14/,'annual custom change shows visible clamp feedback');
 assert.equal(document.getElementById('annual-title').textContent,'时段回顾');
 startRange.value='2022-06-01';
 endRange.value='2022-06-05';
 endRange.onblur();
 assert.deepEqual([startRange.value,endRange.value],['2022-06-10','2022-06-10'],'annual custom early range clamps without inversion');
 startRange.value='2022-06-10';
 endRange.value='2023-01-01';
 endRange.oninput();
 assert.deepEqual([startRange.value,endRange.value],['2022-06-10','2022-06-14'],'annual custom pasted late end clamps on input');
 startRange.value='2023-01-01';
 endRange.value='2022-06-11';
 startRange.onchange();
 assert.deepEqual([startRange.value,endRange.value],['2022-06-14','2022-06-14'],'annual custom late start clamps without inversion');
 annualDialog.close();
 calendarContent = minCalendar([['fresh','DTSTART:20230305T100000','新日历事件']]);
 await reloadCalendarButton.onclick();
 assert.equal(el('from').min,'2023-03-05','reloading a calendar refreshes the shared min');
 assert.equal(el('from').max,'2023-03-05','reloading a calendar refreshes the shared max');
 assert.equal(el('annual-range-from').min,'2023-03-05','annual min refreshes with the calendar');
 assert.equal(el('annual-range-from').max,'2023-03-05','annual max refreshes with the calendar');
 assert.equal(rangeText(),'2023/03/05~2023/03/05','restored range is clamped to the refreshed bounds');
 for(const invalid of [emptyCalendar,'not an ICS',minCalendar([
  ['valid','DTSTART:20240101T080000','部分有效'],
  ['invalid','DTSTART:broken','损坏日期'],
 ])]){
  calendarContent=invalid;
  await reloadCalendarButton.onclick();
  assert.equal(el('source-calendar-state').textContent,'读取失败，仍显示上次数据');
  for(const id of ['from','to','annual-range-from','annual-range-to']){
   assert.equal(el(id).min,'2023-03-05');
   assert.equal(el(id).max,'2023-03-05');
  }
  assert.equal(rangeText(),'2023/03/05~2023/03/05');
 }
 try{
  globalThis.fetch=(input,options)=>input==='api/calendar'
   ?Promise.resolve(new Response('{}',{status:503})):readFixture(input,options);
  await reloadCalendarButton.onclick();
  assert.match(el('meta-status').textContent,/稍后重试/);
  assert.doesNotMatch(el('meta-status').textContent,/重新导出/);
 }finally{globalThis.fetch=readFixture;}
 el('search').value='新日历事件';el('search').oninput();
 assert.match(el('events').innerHTML,/新日历事件/);
 el('unselect').onclick();
 await el('annual').onclick();
 assert.match(annualYear.innerHTML,/value="2023"/);
 annualDialog.close();
 calendarContent = minCalendar(validMin);
 await reloadCalendarButton.onclick();
 assert.equal(el('source-calendar-state').textContent,'已读取');
 assert.equal(el('from').min,'2022-06-10','reloading valid data restores min');
 assert.equal(el('from').max,'2022-06-14','reloading valid data restores max');
 for(const original of ['20250101','20300101']){
  calendarContent=minCalendar([
   ['series','DTSTART:20240101T100000','系列',['RRULE:FREQ=YEARLY;COUNT=10']],
   ['series','DTSTART:20230228T100000','改期',['RECURRENCE-ID:'+original+'T100000']],
   ['series','DTSTART:20210201T100000','取消',['RECURRENCE-ID:20260101T100000','STATUS:CANCELLED']],
  ]);
  await reloadCalendarButton.onclick();
  assert.equal(el('from').min,'2023-02-28');
  assert.equal(startRange.min,'2023-02-28');
  await el('annual').onclick();
  assert.match(annualYear.innerHTML,/value="2023"/);
  assert.doesNotMatch(annualYear.innerHTML,/value="2021"/);
  annualYear.value='2023';annualYear.onchange({target:annualYear});
  assert.match(el('annual-body').innerHTML,/aria-label="事件 1，/);
  annualDialog.close();
 }
 calendarContent=minCalendar([
  ['future','DTSTART:20990101T100000','未来系列',['RRULE:FREQ=YEARLY;COUNT=2']],
  ['future','DTSTART:20231231T220000','提前',['RECURRENCE-ID:20990101T100000','DTEND:20240101T020000']],
 ]);
 await reloadCalendarButton.onclick();
 assert.equal(el('from').min,'2023-12-31');
 assert.equal(el('from').max,'2024-01-01');
 calendarContent = minCalendar([['future-only','DTSTART:20990101T100000','只有未来事件']]);
 await reloadCalendarButton.onclick();
 for (const id of ['from','to','annual-range-from','annual-range-to']) {
  assert.equal(el(id).min,'',id+' future events never become the lower bound');
  assert.equal(el(id).max,'',id+' future events never become an upper bound');
  assert.equal(el(id).attributes?.min,undefined,id+' future-only data clears min attributes');
  assert.equal(el(id).attributes?.max,undefined,id+' future-only data clears max attributes');
 }
 assert.equal(el('annual-range-from').min,'','annual control also ignores future-only data');
 console.log(JSON.stringify({calendarDateBounds:'passed',testDataOnly:true}));
}

// --- Range, calendar and option changes invalidate cached occurrence/list-day data ---
{
 const cacheCalendar = events => ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas cache regression//EN',
  ...events.flatMap(([uid,start,end,summary,location,description])=>[
   'BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20260101T000000Z','DTSTART:'+start,
   ...(end?['DTEND:'+end]:[]),'SUMMARY:'+summary,'LOCATION:'+location,'DESCRIPTION:'+description,'END:VEVENT',
 ]),'END:VCALENDAR',''].join('\r\n');
 el('search').value='';el('search').oninput();el('unselect').onclick();
 for(const chip of el('timeline-date-conditions').querySelectorAll('[data-remove-date]')||[]) chip.onclick();
 for(const chip of el('activefilters').querySelectorAll('[data-remove-filter]')||[]) chip.onclick();
 el('exclude').checked=false;el('merge-same-day').checked=true;el('split-trip-days').checked=true;
 calendarContent=cacheCalendar([
  ['cache-trip','20230201T100000Z','20230204T100000Z','缓存之旅（合成）','缓存地点','Partner: 缓存同伴\nPlace: 缓存地点'],
  ['cache-normal','20230201T090000Z','20230201T110000Z','缓存日常','缓存地点','Partner: 缓存同伴'],
  ['cache-march','20230301T100000Z','20230301T120000Z','缓存三月','缓存地点','Partner: 缓存同伴'],
 ]);
 await reloadCalendarButton.onclick();
 editTimeRange('2023-01-01','2023-12-31');
 assert.equal(el('event-count').textContent,'3件');
 assert.equal(el('timeline-day-count').textContent,'5天','split trips count every covered day');
 el('search').value='缓存';el('search').oninput();
 assert.match(el('filter-status').textContent,/共3件事件，涉及5天/);
 editTimeRange('2023-02-01','2023-02-03');
 assert.match(el('filter-status').textContent,/共2件事件，涉及3天/);
 el('search').value='';el('search').oninput();
 assert.equal(el('event-count').textContent,'2件','range change invalidates the cached full-range rows');
 el('split-trip-days').checked=false;el('split-trip-days').onchange();
 assert.equal(el('timeline-day-count').textContent,'1天','split toggle uses its own occurrence cache');
 assert.equal(el('event-count').textContent,'2件');
 el('split-trip-days').checked=true;el('split-trip-days').onchange();
 assert.equal(el('timeline-day-count').textContent,'3天','turning split back on restores covered days');
 el('search').value='缓存三月';el('search').oninput();
 assert.match(el('filter-status').textContent,/共0件事件，涉及0天/,'condition changes refresh cached matches');
 el('search').value='';el('search').oninput();el('unselect').onclick();
 calendarContent=cacheCalendar([
  ['cache-new','20230202T090000Z','20230202T110000Z','缓存新事件','缓存地点','Partner: 缓存同伴'],
 ]);
 await reloadCalendarButton.onclick();
 assert.equal(el('event-count').textContent,'1件','calendar reload invalidates cached rows and stats');
 assert.match(el('events').innerHTML,/缓存新事件/);
 el('search').value='缓存新事件';el('search').oninput();
 assert.match(el('filter-status').textContent,/共1件事件，涉及1天/);
 el('search').value='';el('search').oninput();el('unselect').onclick();
 console.log(JSON.stringify({cacheInvalidation:'passed',testDataOnly:true}));
}
