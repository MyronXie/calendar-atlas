import {runtimeCalendar} from './fixtures/runtime-calendar.mjs';
import {fileURLToPath} from 'node:url';
const fixtures=new URL('./fixtures/',import.meta.url);
import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {parseCSV} from '../server/csv-store.mjs';
class Element{constructor(){this.value='';this.checked=true;this.style={setProperty(name,value){this[name]=value;}};this.classList={toggle(){},add(){},remove(){}};this.children=[];this.dataset={};this.elements={};this.min=0;this.max=0;}set innerHTML(s){this.html=s;this.queryCache={};}get innerHTML(){return this.html||'';}querySelectorAll(selector){if(!['[data-period]','[data-frequency-bucket]','[data-remove-date]','[data-event-day]','[data-clear-event-day]','[data-filter-place]','[data-filter-person]','[data-rank-name]','[data-edit-rank]','[data-rank-toggle]','[data-edit]','[data-event-detail]','[data-remove-filter]','[data-rule-toggle]','[data-rule-delete]','[data-rule-edit]','[data-theme-choice]'].includes(selector))return [];this.queryCache||={};if(this.queryCache[selector])return this.queryCache[selector];const attr=selector.slice(1,-1),key=attr.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase());const decode=x=>x.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');return this.queryCache[selector]=[...this.innerHTML.matchAll(new RegExp(attr+'="([^"]*)"','g'))].map(m=>{const el=new Element();el.dataset[key]=decode(m[1]);return el;});}querySelector(){return null;}showModal(){this.open=true;}close(){this.open=false;}setAttribute(k,v){this.attributes||={};this.attributes[k]=v;}addEventListener(type,handler){this.listeners||={};this.listeners[type]=handler;}setPointerCapture(){}getBoundingClientRect(){return {width:900,height:490,left:0,top:0};}}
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
const reloadPlacesButton=Object.assign(new Element(),{dataset:{meta:'places'}});
const rankTabs=['places','partners','groups'].map(tab=>{const e=new Element();e.dataset.tab=tab;return e;});const savedStorage=new Map();const mapClicks=[];const icons=[];const els=new Map();const dummy=()=>new Proxy({},{get:(t,p)=>p==='getBounds'?()=>({isValid:()=>true}):()=>dummy()});const mapViews=[],mapFits=[];const testMap=new Proxy(dummy(),{get(target,key){if(key==='setView')return (...args)=>{mapViews.push(args);return testMap;};if(key==='fitBounds')return (...args)=>{mapFits.push(args);return testMap;};if(key==='getSize')return ()=>({x:900,y:550});if(key==='options')return mapOptions;return target[key];}});globalThis.L={map:(id,options)=>{assert.equal(options.zoomAnimation,false);return testMap;},tileLayer:()=>dummy(),control:leafletControl,DomUtil:{create(tag,className){return className.includes('shanghai-layer-control')?shanghaiControl:className.includes('domestic-layer-control')?domesticControl:placeControl;}},DomEvent:{disableClickPropagation(){},disableScrollPropagation(){}},markerClusterGroup:()=>dummy(),layerGroup:()=>dummy(),marker:()=>{const m=dummy();return new Proxy(m,{get:(t,p)=>p==='on'?(event,cb)=>{if(event==='click')mapClicks.push(cb);return m;}:m[p]});},divIcon:o=>{icons.push(o.html);return dummy()},heatLayer:()=>dummy(),geoJSON:()=>dummy(),circleMarker:()=>dummy(),featureGroup:()=>dummy()};globalThis.document={getElementById(id){if(!els.has(id))els.set(id,new Element());if(id==='editform'&&!els.get(id).elements.address)for(const key of ['location','address','lat','lon','datum','country','province','city','type','labels','business_area','valid'])els.get(id).elements[key]=new Element();return els.get(id);},querySelectorAll(selector){return selector==='[data-panel]'?rankTabs:selector==='[data-meta]'?[reloadPlacesButton]:[];},querySelector(){return null;},elementFromPoint(){return null;},body:new Element()};globalThis.localStorage={getItem:key=>savedStorage.get(key)||null,setItem(key,value){savedStorage.set(key,value);},removeItem(key){savedStorage.delete(key);}};for(const [id,value] of [['datum','wgs84'],['level','place'],['placestate','all']]){els.set(id,new Element());els.get(id).value=value;}
let mockConfig=null,mockSaveCount=0,chinaRequests=0;globalThis.fetch=async(input,options)=>{if(input==='data/china.json')chinaRequests++;if(input==='api/config'){const {readConfig}=await import('../server/config-store.mjs');mockConfig||=await readConfig(fileURLToPath(fixtures));if(options?.method==='POST'){const body=JSON.parse(options.body);mockConfig={...mockConfig,blacklist:body.blacklist,eventRules:body.blacklist.filter(r=>r.type==='event'),placeRules:body.blacklist.filter(r=>r.type==='place'),version:'mock-'+(++mockSaveCount)};}return {ok:true,json:async()=>structuredClone(mockConfig)};}if(input==='api/places'){const text=await fs.readFile(new URL('place.csv',fixtures),'utf8');return {ok:true,json:async()=>({...parseCSV(text),version:'test-version',file:'place.csv'})};}if(input==='api/calendar')return {ok:true,text:async()=>runtimeCalendar()};const file=new URL('../'+input,import.meta.url);const text=await fs.readFile(file,'utf8');return {ok:true,text:async()=>text,json:async()=>JSON.parse(text)};};
await import('../app.js');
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
el('rank-by-area').checked=false;
el('rank-by-group').checked=false;
const waitForPanels=()=>new Promise(resolve=>setTimeout(resolve,140));
const rangeText=()=>el('timeline-range-label').textContent;
function selectMode(focus){
 const button=el('timeline-mode-toggle');
 if((button.attributes?.['aria-pressed']==='true')!==focus)button.onclick();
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
assert.ok(!els.get('status').textContent,'Application must load');assert.ok(el('map-body').hidden);assert.ok(el('map-tools').hidden);assert.match(el('map-title').textContent,/^地点 · \d+$/);assert.ok(el('timeline-body').hidden);assert.equal(el('toggle-drawer').attributes['aria-expanded'],'false');assert.equal(chinaRequests,0);assert.ok(el('timeline-range-indicator').hidden);await el('collapse-map').onclick();assert.equal(chinaRequests,1);assert.match(el('map-title').textContent,/^地点 · \d+$/);el('toggle-drawer').onclick();assert.ok(icons.some(h=>h.includes('visit-marker-face')&&h.includes('<use href=')));assert.ok(!icons.some(h=>h.includes('>1</span>')));assert.ok(els.get('events').innerHTML.includes('<article class="event">'));assert.ok(!els.get('events').innerHTML.includes('<summary>'));const ev=els.get('events');const dateButton=ev.querySelectorAll('[data-event-day]')[0];assert.ok(dateButton);const originalDates=getTimeRange();
dateButton.onclick();
assert.match(ev.innerHTML,/event-day is-filtered/);
assert.equal(el('timeline-date-conditions').innerHTML,'');
assert.equal(el('activefilters').innerHTML,'');
assert.ok(el('timeline-range-indicator').hidden);
assert.ok(!el('event-filter-indicator').hidden);
assert.deepEqual(getTimeRange(),originalDates);
assert.ok(el('timeline-body').hidden);
ev.querySelectorAll('[data-clear-event-day]')[0].onclick();
assert.ok(!ev.innerHTML.includes('event-day is-filtered'));
rankTabs[0].onclick();
assert.match(rangeText(),/^\d{4}\/\d{2}\/\d{2}-\d{4}\/\d{2}\/\d{2}$/);
selectMode(false);
el('collapse-timeline').onclick();
editTimeRange(...originalDates);
els.get('showplaces').onclick();assert.ok(ev.innerHTML.includes('class="evententities eventplaces" hidden'));els.get('showpeople').onclick();assert.ok(ev.innerHTML.includes('class="evententities eventpeople" hidden'));els.get('showplaces').onclick();els.get('showpeople').onclick();const place=ev.querySelectorAll('[data-filter-place]')[0];assert.ok(place);place.onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-place'));els.get('unselect').onclick();const person=ev.querySelectorAll('[data-filter-person]')[0];assert.ok(person);person.onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-person'));els.get('unselect').onclick();assert.ok(els.get('activefilters').innerHTML==='');mapClicks[0]();assert.ok(els.get('activefilters').innerHTML.includes('#icon-place'));els.get('unselect').onclick();const ranked=els.get('ranking').querySelectorAll('[data-rank-name]')[0];assert.ok(ranked);ranked.onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-place'));const matching=ev.querySelectorAll('[data-filter-place]').find(x=>x.dataset.filterPlace===ranked.dataset.rankName);assert.ok(matching);matching.onclick();assert.ok(!els.get('activefilters').innerHTML.includes('#icon-place'));els.get('search').value='nonexistent-fixture-search-8251';els.get('search').oninput();assert.ok(els.get('activefilters').innerHTML.includes('data-remove-draft'));assert.ok(els.get('events').innerHTML.includes('无事件'));els.get('unselect').onclick();assert.equal(els.get('search').value,'');assert.ok(!els.get('events').innerHTML.includes('data-place='));assert.ok(!ev.innerHTML.includes('data-filter-event'));const addEvent=ev.querySelectorAll('[data-event-detail]')[0];assert.ok(addEvent);addEvent.onclick();assert.ok(el('event-detail-dialog').open);el('event-detail-filter').onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));const person2=els.get('events').querySelectorAll('[data-filter-person]')[0];if(person2){person2.onclick();assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));assert.ok(els.get('activefilters').innerHTML.includes('#icon-person'));}const removeIndex=els.get('activefilters').innerHTML.includes('#icon-group')?'1':'0';const remove=els.get('activefilters').querySelectorAll('[data-remove-filter]').find(x=>x.dataset.removeFilter===removeIndex);remove.onclick();assert.ok(!els.get('activefilters').innerHTML.includes('#icon-event'));els.get('unselect').onclick();els.get('searchscope').value='event';els.get('search').value='fixture-search-999';els.get('searchform').onsubmit({preventDefault(){}});assert.ok(els.get('activefilters').innerHTML.includes('#icon-event'));assert.equal(els.get('search').value,'');els.get('unselect').onclick();assert.equal(document.getElementById('placelist').innerHTML,'');
els.get('toggle-settings').onclick();
assert.equal(els.get('placelist').innerHTML,'');
els.get('place-list-details').open=true;
els.get('place-list-details').ontoggle();

assert.ok(els.get('placelist').innerHTML.includes('data-edit='));
els.get('toggle-settings').onclick();
const overviewBars=el('yearbars');
const originalOverviewRange=rangeText();
assert.ok(overviewBars.querySelectorAll('[data-period]').every(bar=>!bar.onclick));
assert.equal(overviewBars.onpointerdown,undefined);
assert.ok(overviewBars.innerHTML.includes('bar-number barcount'));
assert.ok(overviewBars.querySelectorAll('[data-period]').every(bar=>!bar.onclick));
assert.equal(rangeText(),originalOverviewRange);
el('timeline-overview-day').onclick();
assert.ok(!el('timeline-day-chart').hidden);assert.equal((el('timeline-day-grid').innerHTML.match(/tabindex="0"/g)||[]).length,1);
el('timeline-overview-month').onclick();
assert.ok(el('timeline-day-chart').hidden);
el('timeline-range').onclick();
el('timeline-all').onclick();
assert.equal(rangeText(),originalOverviewRange);
const allRange=[el('from').value,el('to').value];
el('timeline-range-form').onsubmit({preventDefault(){}});
assert.equal(rangeText(),allRange.map(value=>value.replaceAll('-','/')).join('-'));
const overviewRange=rangeText();
selectMode(true);
assert.equal(el('timeline-mode-label').textContent,'筛选');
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
assert.deepEqual(placeInputs.map(input=>input.checked),[false,true]);placeInputs[0].checked=true;placeControl.listeners.change({target:placeInputs[0]});assert.ok(!els.get('provider').disabled);placeInputs[0].checked=false;placeControl.listeners.change({target:placeInputs[0]});placeInputs[1].checked=false;placeControl.listeners.change({target:placeInputs[1]});els.get('level').value='domestic';els.get('level').onchange();domesticControl.listeners.change({target:domesticRadios[1]});els.get('level').value='country';els.get('level').onchange();assert.ok(els.get('provider').disabled);els.get('level').value='place';els.get('level').onchange();assert.ok(!els.get('provider').disabled);assert.ok(html.includes('data-settings-panel="manage"'));assert.ok(!html.includes('id="partner"'));assert.ok(!html.includes('id="region"'));assert.ok(!html.includes('data-panel="pending"'));assert.ok(html.indexOf('id="search"')>html.indexOf('<section class="events">'));assert.ok(html.indexOf('data-settings-panel="filters"')>html.indexOf('data-settings-panel="manage"'));assert.equal(document.getElementById('blacklist-rows').innerHTML,'');els.get('rule-list-details').open=true;els.get('rule-list-details').ontoggle();const rulesPanel=els.get('blacklist-rows');const beforeRules=rulesPanel.querySelectorAll('[data-rule-delete]').length;const toggle=rulesPanel.querySelectorAll('[data-rule-toggle]')[0];assert.ok(toggle);toggle.checked=false;await toggle.onchange();assert.ok(rulesPanel.innerHTML.includes('blacklist-row off'));await rulesPanel.querySelectorAll('[data-rule-delete]')[0].onclick();assert.equal(rulesPanel.querySelectorAll('[data-rule-delete]').length,beforeRules-1);const form=els.get('blacklist-form');for(const k of ['type','match_type','value','reason','enabled'])form.elements[k]=new Element();els.get('add-blacklist').onclick();form.elements.value.value='Synthetic blacklist rule';form.elements.enabled.checked=true;await form.onsubmit({preventDefault(){},target:form});assert.equal(rulesPanel.querySelectorAll('[data-rule-delete]').length,beforeRules);assert.ok(!html.includes('未核验'));assert.ok(!html.includes('id="eventrules"'));els.get('collapse-map').onclick();assert.equal(els.get('map-body').hidden,true);els.get('collapse-map').onclick();assert.equal(els.get('map-body').hidden,false);els.get('collapse-timeline').onclick();assert.equal(els.get('timeline-body').hidden,true);els.get('collapse-timeline').onclick();assert.equal(els.get('timeline-body').hidden,false);els.get('collapse-eventlist').onclick();assert.equal(els.get('eventlist-body').hidden,true);els.get('collapse-eventlist').onclick();assert.equal(els.get('eventlist-body').hidden,false);assert.equal(document.getElementById('theme-options').innerHTML,'');assert.ok(els.get('theme-current').innerHTML);els.get('theme-list-details').open=true;els.get('theme-list-details').ontoggle();const blue=els.get('theme-options').querySelectorAll('[data-theme-choice]').find(x=>x.dataset.themeChoice==='blue');assert.ok(blue);blue.onclick();assert.equal(document.body.attributes['data-theme'],'blue');assert.ok(!els.get('ranking').innerHTML.includes('已有坐标'));assert.ok(!els.get('placelist').innerHTML.includes('历史记录保留'));assert.ok(!html.includes('id="yearlabel"'));assert.ok(!html.includes('id="view-map"'));assert.ok(!html.includes('id="heat"'));assert.ok(!html.includes('id="heatmap"'));assert.ok(!html.includes('id="aggregate"'));assert.ok(html.indexOf('id="level"')<html.indexOf('id="provider"'));assert.ok(html.indexOf('id="provider"')<html.indexOf('id="reset"'));assert.ok(html.indexOf('id="showplaces"')<html.indexOf('id="eventlist-body"'));els.get('toggle-settings').onclick();assert.equal(els.get('settings-drawer').attributes['aria-hidden'],'false');assert.equal(els.get('settings-drawer').inert,false);els.get('toggle-settings').onclick();assert.equal(els.get('settings-drawer').attributes['aria-hidden'],'true');assert.equal(els.get('settings-drawer').inert,true);assert.ok(!html.includes('settings-backdrop'));assert.ok(!els.get('yearbars').innerHTML.includes('bar-matched'));els.get('search').value='fixture-test-nonexistent';els.get('search').oninput();await waitForPanels();assert.ok(els.get('yearbars').innerHTML.includes('bar-matched'));els.get('unselect').onclick();const values=[...els.get('yearbars').innerHTML.matchAll(/data-total="(\d+)" data-matched="(\d+)"/g)];assert.ok(values.length>0);assert.ok(values.every(m=>+m[2]<=+m[1]));console.log(JSON.stringify({rightSettingsDrawer:'passed',filteredTimeline:'passed',sectionDrawers:'passed',themeSwitch:'passed',compactLists:'passed',blacklistUI:'passed',appRuntime:'passed',yearRange:'passed',monthRange:'passed',leapYear:'passed',compactEvents:'passed',placeManagement:'passed',histogramDrag:'passed',adminLevels:'passed',timeOnlyNotes:'passed',entityFilters:'passed',columnVisibility:'passed',fittedMonthBars:'passed',sharedRankEntityFilters:'passed',keywordSummary:'passed',drawerLayout:'passed',mapCriteria:'passed',multipleCriteria:'passed',searchScopes:'passed'}));

// Verify actual rank buttons in each tab without changing active criteria or frequencies.
el('timeline-range').onclick();el('timeline-all').onclick();el('timeline-range-form').onsubmit({preventDefault(){}});assert.ok(el('timeline-range-indicator').hidden);els.get('unselect').onclick();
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
await document.getElementById('annual').onclick();
const annualBody=document.getElementById('annual-body').innerHTML;
assert.ok(annualBody.includes('id="annual-shanghai-map"'));
assert.equal((annualBody.match(/class="annual-stat\b/g)||[]).length,5);
assert.match(annualBody,/<small[^>]*>\(\d+\)<\/small>/);
assert.ok(!/常同行同伴|地点类型|最长连续天数/.test(annualBody));
assert.ok(annualBody.includes('<span>地点</span>'));
assert.equal((annualBody.match(/class="annual-mbar"[^>]+><strong>\d+<\/strong>/g)||[]).length,12);
assert.ok(annualBody.includes('常去地点 Top 5'));
assert.ok(annualBody.includes('<span>地铁费用</span>'));
assert.ok(annualBody.includes('全国足迹：'));
assert.match(annualBody,/上海足迹：<span><strong>\d+<\/strong> 个地点/);
assert.match(annualBody,/全国足迹：<span>(?:<strong>\d+<\/strong> 个国家\/地区 · )?<strong>\d+<\/strong> 个省份 · <strong>\d+<\/strong> 个城市/);
assert.ok(!annualBody.includes('指定事件范围总结'));
assert.ok((annualBody.match(/class="annual-row"/g)||[]).length<=5);
assert.equal(document.getElementById('annual-export').disabled,false);
const annualExpense=document.getElementById('annual-metro-expense');
const editExpense=document.getElementById('annual-metro-edit');
annualExpense.focus=()=>{};
assert.equal(editExpense.textContent,'—');
assert.equal(annualExpense.hidden,true);
editExpense.onclick();
assert.equal(annualExpense.hidden,false);
annualExpense.value='38.50';annualExpense.onblur();
assert.equal(annualExpense.hidden,true);
assert.equal(editExpense.textContent,'38.50');
const annualYear=document.getElementById('annual-year-select');
const annualDialog=document.getElementById('annual-review');
const startRange=document.getElementById('annual-range-from'),endRange=document.getElementById('annual-range-to');

const calendar=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Atlas test//EN'];
for(const [i,stamp] of ['20251230T235900','20251231T000000','20260101T235959','20260102T000000'].entries()){
 calendar.push('BEGIN:VEVENT','UID:range-'+i,'DTSTAMP:20260101T000000Z','DTSTART:'+stamp,'SUMMARY:范围测试','END:VEVENT');
}
calendar.push('END:VCALENDAR');
await document.getElementById('ics').onchange({target:{files:[{text:async()=>calendar.join('\r\n')+'\r\n',lastModified:1}],value:''}});
document.getElementById('calendar-preview-only').onclick();
const previousDates=getTimeRange();
selectMode(true);
editTimeRange('2025-12-31','2026-01-01');
assert.ok(el('timeline-chart').hidden);
assert.equal(rangeText(),'2025/12/31-2026/01/01');
assert.match(el('timeline-stats').innerHTML,/<dt>事件：<\/dt><dd><span class="timeline-stat-number">2</);
assert.match(el('timeline-stats').innerHTML,/<dt>天数：<\/dt><dd><span class="timeline-stat-number">2</);
const jan=el('day-frequency-bars').querySelectorAll('[data-frequency-bucket]').find(bar=>bar.dataset.frequencyBucket==='1');
jan.onclick();
assert.match(el('timeline-date-conditions').innerHTML,/>1月</);
assert.equal(el('timeline-range-indicator').dataset.hint,'1月');
assert.equal(el('activefilters').innerHTML,'');
selectMode(false);
assert.match(el('timeline-stats').innerHTML,/aria-label="日期条件 1，共 2"/);
selectMode(true);
assert.match(el('timeline-stats').innerHTML,/<dt>事件：<\/dt><dd aria-label="日期条件 1，共 2">/);
el('search').value='synthetic-no-match';
el('search').oninput();
assert.match(el('events').innerHTML,/无事件/);
await waitForPanels();
assert.match(el('timeline-stats').innerHTML,/aria-label="命中 0，日期条件 1，共 2"/);
assert.equal(el('map-title').textContent,'地点 · 0');
assert.equal(el('event-filter-indicator').dataset.hint,'synthetic-no-match');
el('unselect').onclick();
assert.match(el('timeline-date-conditions').innerHTML,/>1月</);
assert.equal(el('timeline-range-indicator').dataset.hint,'1月');
el('search').value='synthetic-no-match';
el('search').oninput();
el('timeline-date-conditions').querySelectorAll('[data-remove-date]')[0].onclick();
assert.ok(el('timeline-date-conditions').hidden);
assert.ok(el('timeline-range-indicator').hidden);
assert.match(el('timeline-stats').innerHTML,/aria-label="命中 0，共 2"/);
assert.equal(el('search').value,'synthetic-no-match');
el('search').value='';
editTimeRange('2026-01-03','2026-01-01');
assert.equal(el('timeline-range-error').hidden,false);
assert.equal(rangeText(),'2025/12/31-2026/01/01');
el('timeline-range-cancel').onclick();
editTimeRange(...previousDates);
selectMode(false);
assert.ok(el('timeline-focus').hidden);
annualDialog.close();
await document.getElementById('annual').onclick();
assert.equal(editExpense.textContent,'38.50');
assert.match(annualYear.innerHTML,/^<option value="range">跨年统计<\/option><option value="2026">2026年<\/option>/);
assert.equal(annualYear.value,'2026');
annualYear.value='range';
annualYear.onchange({target:annualYear});
assert.equal(document.getElementById('annual-title').textContent,'跨年统计');
startRange.value='2025-12-31';endRange.value='2026-01-01';endRange.onchange();
const scopedBody=document.getElementById('annual-body').innerHTML;
assert.match(scopedBody,/<b>2<\/b><span>事件<\/span>/);
assert.ok(scopedBody.includes('annual-stats-range'));
assert.ok(!scopedBody.includes('地铁费用')&&!scopedBody.includes('新地点'));
assert.ok(scopedBody.includes('月度分布（按月份汇总）'));
assert.ok(scopedBody.includes('id="annual-map"')&&scopedBody.includes('id="annual-shanghai-map"'));
endRange.value='2025-12-30';endRange.onchange();
assert.ok(document.getElementById('annual-body').innerHTML.includes('结束日期须不早于开始日期'));
assert.equal(document.getElementById('annual-export').disabled,true);
endRange.value='2026-01-01';endRange.onchange();
assert.equal(document.getElementById('annual-export').disabled,false);
annualYear.value='2026';
annualYear.onchange({target:annualYear});
assert.equal(editExpense.textContent,'38.50');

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
assert.deepEqual(shanghaiInputs.map(i=>i.checked),[false,true,true,false,false]);
const metroInput=shanghaiInputs[0];
metroInput.checked=true;
shanghaiControl.listeners.change({target:metroInput});
assert.deepEqual(JSON.parse(savedStorage.get('atlas-shanghai-layers')),{boundaries:true,roads:true,metro:true,landmarks:false,aggregate:false});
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
await el('ics').onchange({target:{files:[{text:async()=>tripCalendar,lastModified:1}],value:''}});
el('calendar-preview-only').onclick();
editTimeRange('2026-04-04','2026-04-06');
const tripList=el('events');
assert.deepEqual(tripList.querySelectorAll('[data-filter-place]').map(el=>el.dataset.filterPlace),['测试博物馆乙','测试公园甲']);
assert.equal(tripList.querySelectorAll('[data-event-detail]').length,3);
tripList.querySelectorAll('[data-filter-place]')[1].onclick();
assert.deepEqual(tripList.querySelectorAll('[data-event-day]').map(el=>el.dataset.eventDay),['2026-04-04']);
assert.equal(el('map-title').textContent,'地点 · 1');
el('unselect').onclick();
el('search').value='未分配测试地点';
el('search').oninput();
assert.equal(tripList.querySelectorAll('[data-event-detail]').length,0);
