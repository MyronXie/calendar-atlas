import {runtimeCalendar} from './fixtures/runtime-calendar.mjs';
import {fileURLToPath} from 'node:url';
const fixtures=new URL('./fixtures/',import.meta.url);
import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {parseCSV} from '../server/csv-store.mjs';
class Element{constructor(){this.value='';this.checked=true;this.style={setProperty(name,value){this[name]=value;}};this.classList={toggle(){},add(){},remove(){}};this.children=[];this.dataset={};this.elements={};this.min=0;this.max=0;}set innerHTML(s){this.html=s;this.queryCache={};}get innerHTML(){return this.html||'';}querySelectorAll(selector){if(!['[data-period]','[data-frequency-bucket]','[data-remove-date]','[data-event-day]','[data-clear-event-day]','[data-filter-place]','[data-filter-person]','[data-rank-name]','[data-edit-rank]','[data-rank-toggle]','[data-edit]','[data-event-detail]','[data-remove-filter]','[data-rule-toggle]','[data-rule-delete]','[data-rule-edit]','[data-theme-choice]'].includes(selector))return [];this.queryCache||={};if(this.queryCache[selector])return this.queryCache[selector];const attr=selector.slice(1,-1),key=attr.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase());const decode=x=>x.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');return this.queryCache[selector]=[...this.innerHTML.matchAll(new RegExp(attr+'="([^"]*)"','g'))].map(m=>{const el=new Element();el.dataset[key]=decode(m[1]);return el;});}querySelector(){return null;}showModal(){this.open=true;}close(){this.open=false;}removeAttribute(k){if(this.attributes)delete this.attributes[k];}setAttribute(k,v){this.attributes||={};this.attributes[k]=v;}getAttribute(k){return this.attributes&&Object.hasOwn(this.attributes,k)?this.attributes[k]:(this[k]??null);}addEventListener(type,handler){this.listeners||={};this.listeners[type]=handler;}setPointerCapture(){}getBoundingClientRect(){return {width:900,height:490,left:0,top:0};}}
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
let calendarContent=runtimeCalendar();
const reloadPlacesButton=Object.assign(new Element(),{dataset:{meta:'places'}});
const rankTabs=['places','partners','groups'].map(tab=>{const e=new Element();e.dataset.tab=tab;return e;});const savedStorage=new Map();const mapClicks=[];const icons=[];const els=new Map();const dummy=()=>new Proxy({},{get:(t,p)=>p==='getBounds'?()=>({isValid:()=>true}):()=>dummy()});const mapViews=[],mapFits=[];const testMap=new Proxy(dummy(),{get(target,key){if(key==='setView')return (...args)=>{mapViews.push(args);return testMap;};if(key==='fitBounds')return (...args)=>{mapFits.push(args);return testMap;};if(key==='getSize')return ()=>({x:900,y:550});if(key==='getZoom')return ()=>9;if(key==='options')return mapOptions;return target[key];}});globalThis.L={map:(id,options)=>{assert.equal(options.zoomAnimation,false);return testMap;},tileLayer:()=>dummy(),control:leafletControl,DomUtil:{create(tag,className){return className.includes('shanghai-layer-control')?shanghaiControl:className.includes('domestic-layer-control')?domesticControl:placeControl;}},DomEvent:{disableClickPropagation(){},disableScrollPropagation(){}},markerClusterGroup:()=>dummy(),layerGroup:()=>dummy(),marker:()=>{const m=dummy();return new Proxy(m,{get:(t,p)=>p==='on'?(event,cb)=>{if(event==='click')mapClicks.push(cb);return m;}:m[p]});},divIcon:o=>{icons.push(o.html);return dummy()},heatLayer:()=>dummy(),geoJSON:()=>dummy(),circleMarker:()=>dummy(),featureGroup:()=>dummy()};globalThis.document={getElementById(id){if(!els.has(id))els.set(id,new Element());if(id==='editform'&&!els.get(id).elements.address)for(const key of ['location','address','lat','lon','datum','country','province','city','type','labels','business_area','valid'])els.get(id).elements[key]=new Element();return els.get(id);},querySelectorAll(selector){return selector==='[data-panel]'?rankTabs:selector==='[data-meta]'?[reloadPlacesButton,reloadCalendarButton]:[];},querySelector(){return null;},elementFromPoint(){return null;},body:new Element()};globalThis.localStorage={getItem:key=>savedStorage.get(key)||null,setItem(key,value){savedStorage.set(key,value);},removeItem(key){savedStorage.delete(key);}};const windowListeners={};globalThis.window={scrollY:0,scrollX:0,pageYOffset:0,pageXOffset:0,innerWidth:1200,innerHeight:800,devicePixelRatio:1,visualViewport:{offsetLeft:0,offsetTop:0,width:1200,height:800,addEventListener(){},removeEventListener(){}},addEventListener(type,handler){(windowListeners[type]||=[]).push(handler);},removeEventListener(type,handler){const list=windowListeners[type];if(!list)return;const i=list.indexOf(handler);if(i>=0)list.splice(i,1);},scrollTo(options){const top=typeof options==='number'?options:options?.top,left=typeof options==='number'?0:options?.left;if(Number.isFinite(top))this.scrollY=this.pageYOffset=top;if(Number.isFinite(left))this.scrollX=this.pageXOffset=left;},scrollBy(options){const top=typeof options==='number'?options:options?.top,left=typeof options==='number'?0:options?.left;if(Number.isFinite(top))this.scrollY=this.pageYOffset=Math.max(0,this.scrollY+top);if(Number.isFinite(left))this.scrollX=this.pageXOffset=this.scrollX+left;}};for(const [id,value] of [['datum','wgs84'],['level','place'],['placestate','all']]){els.set(id,new Element());els.get(id).value=value;}
let mockConfig=null,mockSaveCount=0,chinaRequests=0;globalThis.fetch=async(input,options)=>{if(input==='data/china.topo.json')chinaRequests++;if(input==='api/config'){const {readConfig}=await import('../server/config-store.mjs');mockConfig||=await readConfig(fileURLToPath(fixtures));if(options?.method==='POST'){const body=JSON.parse(options.body);mockConfig={...mockConfig,blacklist:body.blacklist,eventRules:body.blacklist.filter(r=>r.type==='event'),placeRules:body.blacklist.filter(r=>r.type==='place'),version:'mock-'+(++mockSaveCount)};}return {ok:true,json:async()=>structuredClone(mockConfig)};}if(input==='api/places'){const text=await fs.readFile(new URL('place.csv',fixtures),'utf8');return {ok:true,json:async()=>({...parseCSV(text),version:'test-version',file:'place.csv'})};}if(input==='api/calendar')return {ok:true,text:async()=>calendarContent};const file=new URL('../'+input,import.meta.url);const text=await fs.readFile(file,'utf8');return {ok:true,text:async()=>text,json:async()=>JSON.parse(text)};};
const appApi = await import('../app.js');
const el=id=>document.getElementById(id);
const readFixture=globalThis.fetch;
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
assert.equal(el('calendar-source-count').textContent,'8 条原始日历记录');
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
els.get('showplaces').onclick();assert.ok(ev.innerHTML.includes('class="event-entities event-places" hidden'));els.get('showpeople').onclick();assert.ok(ev.innerHTML.includes('class="event-entities event-people" hidden'));els.get('showplaces').onclick();els.get('showpeople').onclick();const place=ev.querySelectorAll('[data-filter-place]')[0];assert.ok(place);place.onclick();assert.equal(el('place-detail-dialog').open,true);el('place-detail-dialog').close();const person=ev.querySelectorAll('[data-filter-person]')[0];assert.ok(person);person.onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-person'));els.get('unselect').onclick();assert.ok(els.get('activefilters').innerHTML==='');mapClicks[0]();assert.equal(el('place-detail-dialog').open,true);el('place-detail-dialog').close();const ranked=els.get('ranking').querySelectorAll('[data-rank-name]')[0];assert.ok(ranked);ranked.onclick();const matching=ev.querySelectorAll('[data-filter-place]').find(x=>x.dataset.filterPlace===ranked.dataset.rankName);assert.ok(matching);matching.onclick();assert.equal(el('place-detail-dialog').open,true);el('place-detail-dialog').close();els.get('search').value='nonexistent-fixture-search-8251';els.get('search').oninput();assert.ok(els.get('activefilters').innerHTML.includes('data-remove-draft'));assert.ok(els.get('events').innerHTML.includes('无事件'));els.get('unselect').onclick();assert.equal(els.get('search').value,'');assert.ok(!els.get('events').innerHTML.includes('data-place='));assert.ok(!ev.innerHTML.includes('data-filter-event'));const addEvent=ev.querySelectorAll('[data-event-detail]')[0];assert.ok(addEvent);addEvent.onclick();assert.ok(el('event-detail-dialog').open);el('event-detail-filter').onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));const person2=els.get('events').querySelectorAll('[data-filter-person]')[0];if(person2){person2.onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));assert.ok(els.get('activefilters').innerHTML.includes('#icon-person'));}const removeIndex=els.get('activefilters').innerHTML.includes('#icon-group')?'1':'0';const remove=els.get('activefilters').querySelectorAll('[data-remove-filter]').find(x=>x.dataset.removeFilter===removeIndex);remove.onclick();assert.ok(!els.get('activefilters').innerHTML.includes('#icon-event'));els.get('unselect').onclick();els.get('searchscope').value='event';els.get('search').value='fixture-search-999';els.get('searchform').onsubmit({preventDefault(){}});assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));assert.equal(els.get('search').value,'');els.get('unselect').onclick();assert.equal(document.getElementById('placelist').innerHTML,'');
els.get('toggle-settings').onclick();
els.get('toggle-settings').onclick();
const overviewBars=el('yearbars');
const originalOverviewRange=rangeText();
assert.ok(overviewBars.querySelectorAll('[data-period]').every(bar=>!bar.onclick));
assert.equal(overviewBars.onpointerdown,undefined);
assert.ok(overviewBars.innerHTML.includes('bar-number barcount'));
assert.match(overviewBars.innerHTML,/data-timeline-hint="\d{4}-\d{2}" data-hint-hit="" data-hint-dates="" aria-label="[^"]+，全部 \d+ 条"/);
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
assert.ok(annualBody.includes('aria-pressed="true" aria-controls="annual-detail"'),'默认选中事件指标');
assert.ok(!annualBody.includes('annual-detail-collapse'),'指标详情始终在同页显示');
assert.ok(annualBody.includes('class="annual-summary-lead"'),'年度摘要峰值区存在');
assert.match(annualBody,/class="annual-summary-lead"><h2>[^<]+<\/h2><p>[^<]+<\/p>/);
assert.ok(annualBody.includes('id="annual-maps"')&&annualBody.includes('data-annual-map-view="china"'),'地图两态容器默认全国');
assert.ok(annualBody.includes('class="annual-map-switch"')&&annualBody.includes('data-annual-map="china"')&&annualBody.includes('data-annual-map="shanghai"'),'全国/上海两态按钮');
assert.ok(annualBody.includes('data-annual-map-panel="china"')&&annualBody.includes('data-annual-map-panel="shanghai"'),'地图面板两态');
assert.ok(!/新地点 \d+ 个/.test(annualBody),'新地点入口移入地点详情，不再作为孤立提示');
assert.ok(!/常同行同伴|地点类型|最长连续天数/.test(annualBody));
assert.ok(annualBody.includes('id="annual-summary"')&&annualBody.includes('data-metric="events"'),'年度摘要指标配色容器存在');
assert.match(annualBody,/class="annual-stat-label">.*?地点<\/span>/,'统计标签带主题图标');
assert.ok(annualBody.includes('class="annual-memory-panel"')&&annualBody.includes('annual-memory-list'),'年度记忆模块存在且不再重复特色活动');
assert.ok(annualBody.includes('class="annual-map-key"'),'全国地图图例存在');
assert.equal((annualBody.match(/class="annual-month-bar"[^>]+><strong[^>]*>\d+<\/strong>/g)||[]).length,12);
const annualMonthStats=el('annual-month-stats');
const june=annualMonthButtons[5];
june.onpointerenter({pointerType:'mouse'});
assert.match(annualMonthStats.innerHTML,/6 月：.*#icon-event.*<b>\d+<\/b><span class="annual-month-unit">件<\/span>/);
assert.equal(june.attributes['aria-pressed'],'false');
june.onclick();
el('annual-months').onpointerleave();
assert.match(annualMonthStats.innerHTML,/6 月：.*#icon-event/);
assert.equal(june.attributes['aria-pressed'],'true');
june.onclick();
annualStatButtons[1].onclick();
assert.equal(el('annual-detail-title').textContent,'天数详情');
assert.equal(el('annual-detail-unit').textContent,'单位：天');
assert.match(el('annual-metric-side').innerHTML,/周末 \d+ 天 · 周一至周五 \d+ 天/);
assert.equal(el('annual-summary').attributes['data-metric'],'days');
annualStatButtons[2].onclick();
assert.equal(el('annual-detail-title').textContent,'地点详情');
assert.match(el('annual-metric-side').innerHTML,/全年常去地点 Top 5/);
const annualMonthPlaces=el('annual-top-places');
assert.ok((annualMonthPlaces.innerHTML.match(/class="annual-row"/g)||[]).length<=5);
annualStatButtons[3].onclick();
assert.equal(el('annual-detail-title').textContent,'同伴详情');
assert.ok(el('annual-metric-side').innerHTML.includes('annual-partner-body')||el('annual-metric-side').innerHTML.includes('empty'));
annualStatButtons[0].onclick();
assert.equal(el('annual-detail-title').textContent,'事件详情');
assert.equal(el('annual-detail-unit').textContent,'单位：件');
assert.ok(annualBody.includes('id="annual-metro-edit"'));
assert.ok(annualBody.includes('全国足迹：'));
assert.match(annualBody,/上海足迹：<span><strong>\d+<\/strong> 个地点/);
assert.match(annualBody,/全国足迹：<span>(?:<strong>\d+<\/strong> 个国家\/地区 · )?<strong>\d+<\/strong> 个省份 · <strong>\d+<\/strong> 个城市/);
assert.ok(!annualBody.includes('指定事件范围总结'));
assert.equal(document.getElementById('annual-export').disabled,false);
const annualExpense=document.getElementById('annual-metro-expense');
const editExpense=document.getElementById('annual-metro-edit');
annualExpense.focus=()=>{};
assert.equal(editExpense.textContent,'填写地铁费用');
assert.equal(annualExpense.hidden,true);
editExpense.onclick();
assert.equal(annualExpense.hidden,false);
annualExpense.value='38.50';annualExpense.onblur();
assert.equal(annualExpense.hidden,true);
assert.equal(editExpense.textContent,'地铁 38.50 元');
const annualYear=document.getElementById('annual-year-select');
const annualDialog=document.getElementById('annual-review');
const startRange=document.getElementById('annual-range-from'),endRange=document.getElementById('annual-range-to');

const calendar=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas test//EN'];
for(const [i,stamp] of ['20251230T235900','20251231T000000','20260101T235959','20260102T000000'].entries()){
 calendar.push('BEGIN:VEVENT','UID:range-'+i,'DTSTAMP:20260101T000000Z','DTSTART:'+stamp,'SUMMARY:范围测试','END:VEVENT');
}
calendar.push('END:VCALENDAR');
calendarContent=calendar.join('\r\n')+'\r\n';
await reloadCalendarButton.onclick();
const previousDates=getTimeRange();
selectMode(true);
editTimeRange('2025-12-31','2026-01-01');
assert.ok(el('timeline-chart').hidden);
assert.equal(rangeText(),'2025/12/31~2026/01/01');
assert.equal(el('event-count').textContent,'2 件');
assert.equal(el('timeline-day-count').textContent,'2 天');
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
assert.match(el('day-frequency-bars').innerHTML,/data-hint-hit="0" data-hint-dates="1" aria-label="[^"]+，筛选命中 0 条，日期范围 1 条，全部 1 条"/);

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
editTimeRange('2026-01-03','2026-01-01');
assert.equal(el('timeline-range-error').hidden,false);
assert.equal(rangeText(),'2025/12/31~2026/01/01');
el('timeline-range-cancel').onclick();
editTimeRange(...previousDates);
selectMode(false);
assert.ok(el('timeline-focus').hidden);
annualDialog.close();
await document.getElementById('annual').onclick();
assert.equal(editExpense.textContent,'地铁 38.50 元');
assert.match(annualYear.innerHTML,/^<option value="range">自选日期<\/option><option value="2026">2026年<\/option>/);
assert.equal(annualYear.value,'2026');
annualYear.value='range';
annualYear.onchange({target:annualYear});
assert.equal(document.getElementById('annual-title').textContent,'时段回顾');
startRange.value='2025-12-31';endRange.value='2026-01-01';endRange.onchange();
const scopedBody=document.getElementById('annual-body').innerHTML;
assert.match(scopedBody,/<b>2<\/b><span class="annual-stat-label">.*?事件<\/span>/);
assert.ok(scopedBody.includes('annual-stats-range'));
assert.ok(!scopedBody.includes('地铁费用')&&!scopedBody.includes('新地点'));
assert.ok(scopedBody.includes('月度分布（不同年份的同一月份合并统计）'));
assert.ok(scopedBody.includes('id="annual-map"')&&scopedBody.includes('id="annual-shanghai-map"'));
endRange.value='2025-12-30';endRange.onchange();
assert.ok(document.getElementById('annual-body').innerHTML.includes('结束日期须不早于开始日期'));
assert.equal(document.getElementById('annual-export').disabled,true);
endRange.value='2026-01-01';endRange.onchange();
assert.equal(document.getElementById('annual-export').disabled,false);
annualYear.value='2026';
annualYear.onchange({target:annualYear});
assert.equal(editExpense.textContent,'地铁 38.50 元');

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
const innerRing=document.getElementById('annual-inner-ring');
includeSouthChinaSea.checked=false;includeSouthChinaSea.onchange();
focusVisitedCities.checked=true;focusVisitedCities.onchange();
assert.ok(includeSouthChinaSea.disabled);
includeChongming.checked=false;includeChongming.onchange();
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
assert.equal(innerRing.checked,true);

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
 el('place-detail-dialog').close();
 const match = /(\d{4}\/\d{2}\/\d{2})(?:~(\d{4}\/\d{2}\/\d{2}))?/.exec(html);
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
 const styleCss = await fs.readFile(new URL('../style.css', import.meta.url), 'utf8');
 assert.ok(styleCss.includes('#search::-webkit-search-cancel-button'), 'event search hides the native cancel glyph');
 assert.match(indexHtml, /<span class="event-search-field"><input id="search"[^>]*><button[^>]*type="button"[^>]*id="event-search-clear"[^>]*hidden/, 'event search × is a native hidden button inside the search field');
 console.log(JSON.stringify({placesToolbarContract:'passed',settingsPlaceListPresent:indexHtml.includes('place-list-details')}));
 assert.ok(!indexHtml.includes('place-list-details'));
}

// 事件搜索框右侧单一清除按钮：只清空当前输入并回焦，保留已叠加条件。
{
 el('searchscope').value='event';
 el('search').value='stacked-clear-fixture';
 el('search').oninput();
 el('searchform').onsubmit({preventDefault(){},isComposing:false});
 const stacked=el('activefilters').innerHTML;
 assert.ok(stacked.length>0,'stacked criterion is applied before testing clear');
 el('search').value='draft-only';
 el('search').oninput();
 assert.ok(el('activefilters').innerHTML.includes('data-remove-draft'),'typing shows the draft preview');
 el('event-search-clear').onclick();
 assert.equal(el('search').value,'','clear empties the event search input');
 assert.equal(el('activefilters').innerHTML,stacked,'clear keeps the stacked criterion and drops only the draft');
 assert.equal(el('event-search-clear').hidden,true,'clear hides the clear button');
 console.log(JSON.stringify({eventSearchClear:'passed',testDataOnly:true}));
}
