import {annualLegend,cityKey,drawAnnualImage,drawAnnualMap,drawShanghaiMap,layoutMapLabels,mapAttribution,shanghaiDistricts,shanghaiMapPlaces,shanghaiMetroLayers,shanghaiName} from './lib/annual-review.js';
import {basemaps,darkBasemap} from './lib/basemaps.js';
import {periodCounts,addMatches,barHeights,timelineCountLayout,monthlyColumns,frequencyBuckets,dateBucket,dateBucketLabel,dateConditionGroups,dateBucketGroups,heatmapMonths} from './lib/timeline.js';
import {palettes,nightPalettes,resolveTheme,coordinateLabel,highlightLabelColor} from './lib/appearance.js';
import {criterion,toggleCriterion,createEventMatcher,matchesCriterionText,matchesCriterionDate,searchableEventNote,searchCriterion,criterionDisplay,eventParts,eventCriteria,rankSections,toggleRankHidden} from './lib/filters.js';
import {placeTypes,placeIndex,regionFromAddress,splitLabels} from './lib/place-categories.js';
import {parseCalendarData,calendarEventYears,expand,details,escape as E,validCoord,setPlaceResolver} from './lib/core.js';
import {applyRules,normalizePlace,isPlaceExcluded} from './lib/organize.js';
import {gcjToWgs,shortRegionName,geometryPolygons,containsPoint} from './lib/geo.js';
import {eventListDays,isTrip,occurrenceCounts,occurrenceDays,tripDates,tripDateRange,tripDetails,tripPlace,tripSelectLabel,tripShareFilename} from './lib/travel.js';
import {compact as normalize,search as searchName} from './lib/place-name.js';
import {activityIcon, classifyActivity} from './lib/activity.js';
const sourceTimeIds = {calendar:'cal-version', places:'place-version', blacklist:'blacklist-version'};
const mobileSource=document.documentElement?.dataset?.mobileSource;
if(globalThis.matchMedia?.('(pointer: coarse)').matches||globalThis.navigator?.maxTouchPoints>0){
 document.querySelector('meta[name="viewport"]')?.setAttribute('content','width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no');
 const blockPagePinch=event=>{
  if(event.touches&&event.touches.length<2)return;
  if(event.type==='touchmove'&&event.target.closest?.('#map,#trip-map'))return;
  if(event.cancelable)event.preventDefault();
 };
 for(const type of ['touchmove','gesturestart','gesturechange']){
  document.addEventListener(type,blockPagePinch,{passive:false});
 }
}
const mobileImport=mobileSource==='import';
if(/iPhone|iPod/.test(globalThis.navigator?.userAgent||''))document.documentElement?.classList.add('iphone-system-font');
const importTypes={
 calendar:{accept:'.ics,text/calendar',route:'calendar'},
 places:{accept:'.csv,text/csv',route:'places'},
 blacklist:{accept:'.json,application/json',route:'config'},
};
const reviewMapOptions={focusVisitedCities:false,includeSouthChinaSea:true,includeChongming:true,innerRing:false,aggregateShanghai:false};
const placeLayerOptions={heatmap:false,aggregate:true};
const shanghaiLayerOptions={boundaries:true,roads:true,metro:false,landmarks:false,aggregate:false};
try{
 const saved=JSON.parse(localStorage.getItem('atlas-review-map-options'));
 for(const key of Object.keys(reviewMapOptions)){
  if(typeof saved?.[key]==='boolean')reviewMapOptions[key]=saved[key];
 }
}catch{}
try{
 const saved=JSON.parse(localStorage.getItem('atlas-shanghai-layers'));
 for(const key of Object.keys(shanghaiLayerOptions)){
  if(typeof saved?.[key]==='boolean')shanghaiLayerOptions[key]=saved[key];
 }
}catch{}
const managementPageSize=20;
const $=id=>document.getElementById(id);let currentTheme=resolveTheme(localStorage.getItem('atlas-theme'));const nightQuery=typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: dark)'):null;let nightPref=(()=>{const saved=localStorage.getItem('atlas-night-pref');if(saved==='auto'||saved==='day'||saved==='night')return saved;const legacy=localStorage.getItem('atlas-night');return legacy==='1'?'night':legacy==='0'?'day':'auto';})();let nightMode=nightPref==='auto'?(nightQuery?nightQuery.matches:false):nightPref==='night';const colors=()=> (nightMode?nightPalettes:palettes)[currentTheme];const collapsedSections={map:true,timeline:true,eventlist:false};let activeCriteria=[];let searchOpen=false;let rankHidden={places:[],partners:[],groups:[],activities:[],areas:[]};try{const saved=JSON.parse(localStorage.getItem('atlas-rank-hidden-v1'));for(const k of Object.keys(rankHidden))if(Array.isArray(saved?.[k]))rankHidden[k]=saved[k].filter(n=>typeof n==='string');}catch{}let source=[],filtered=[],world,china,cities=[],tab='activities',limit=50,points=[];
const countOptionIds=['merge-same-day','split-trip-days','recurring'];
try{
 const saved=JSON.parse(localStorage.getItem('atlas-count-options'));
 for(const id of countOptionIds)if(typeof saved?.[id]==='boolean')$(id).checked=saved[id];
}catch{}
let countedRows,filteredView,panelRefreshTimer,eventRows=[];
let draftCriterion,appliedCriteria=[];
const cityBoundaryParts=new Map();
let allCityBorders=false,cityIndexRequest,cityBoundaries=null,cityBoundaryRequest,boundaryLayer=null,overviewLayers=[],regionLabels=[],overviewLevel='',timelineKey='',timelineEvents=[];
let highlightCityProvinces=false;
// Leaflet 1.7 can restore an animated zoom's old target after setView resets the map.
const map=L.map('map',{preferCanvas:true,zoomAnimation:false}).setView([32,108],4);let tiles=null;let csvVersion='',editingVersion='',placeLimit=managementPageSize,activePanel='data',settingsOpen=false;let markerLayer=null,heatLayer=null,placeToggles=null,reference={places:[]},rules={},configVersion='',blacklistBusy=false,blacklistEditing=-1,blacklistEditVersion='',baseCoords=new Map(),yearMin=2000,yearMax=2026,pickMode=false;
const observesMapSize=typeof ResizeObserver==='function';
if(observesMapSize)new ResizeObserver(([{contentRect}])=>{
 if(contentRect.width&&contentRect.height)map.invalidateSize({animate:false});
}).observe($('map'));
L.control.scale({imperial:false}).addTo(map);
const regionLabelPane='atlas-labels';
const shanghaiClusterPane='atlas-shanghai-clusters';
map.createPane(regionLabelPane);
map.createPane(shanghaiClusterPane);
const basemapOptions=Object.entries(basemaps).map(([key,{label}])=>'<option value="'+key+'">'+E(label)+'</option>').join('');
const placeBasemaps={...basemaps,mella:darkBasemap};
$('provider').innerHTML=basemapOptions+'<option value="mella">'+E(darkBasemap.label)+'</option>';
const savedProvider=localStorage.getItem('atlas-provider-v2');
let dayPlaceProvider=Object.hasOwn(placeBasemaps,savedProvider)?savedProvider:'qh360';
let nightPlaceProvider='mella';
$('provider').value=nightMode?nightPlaceProvider:dayPlaceProvider;
const aliases={'China':'中国','Japan':'日本','South Korea':'韩国','United Kingdom':'英国','United States of America':'美国','France':'法国','Germany':'德国','Italy':'意大利','Spain':'西班牙','Thailand':'泰国','Singapore':'新加坡','Malaysia':'马来西亚','Australia':'澳大利亚','Canada':'加拿大','Indonesia':'印度尼西亚','Vietnam':'越南','New Zealand':'新西兰','Switzerland':'瑞士','Netherlands':'荷兰','Portugal':'葡萄牙','Russia':'俄罗斯','India':'印度','United Arab Emirates':'阿联酋','Philippines':'菲律宾','Cambodia':'柬埔寨','Nepal':'尼泊尔'};
let gaz=[];
function setupGaz(){gaz=[];for(const f of world?.features||[]){const p=f.properties;const name=p.name||p.ADMIN||p.NAME;const coords=geometryPolygons(f.geometry).flat(2);let xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);gaz.push({terms:[name,aliases[name]].filter(Boolean),country:aliases[name]||name,lat:(Math.min(...ys)+Math.max(...ys))/2,lon:(Math.min(...xs)+Math.max(...xs))/2,precision:'country'});}for(const f of china?.features||[]){const p=f.properties;gaz.push({terms:[p.name,p.name.replace(/省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区/g,'')],country:'中国',province:p.name,city:['北京市','上海市','天津市','重庆市','香港特别行政区','澳门特别行政区'].includes(p.name)?p.name:'',lat:p.center?.[1],lon:p.center?.[0],precision:'province'});}for(const p of cities){gaz.push({terms:[p.name,p.name.replace(/市$/,'')],country:'中国',province:p.province,city:p.name,lat:p.center[1],lon:p.center[0],precision:'city'});}gaz=gaz.filter(p=>validCoord(p));}
const savedDatum=localStorage.getItem('atlas-datum-v2');
const defaultPlaceDatum=['wgs84','gcj02','bd09'].includes(savedDatum)?savedDatum:'gcj02';
function locate(name){const m=name.match(/(?:geo:)?(-?\d{1,2}\.\d{3,})\s*[,，;]\s*(-?\d{1,3}\.\d{3,})/i);if(m&&validCoord({lat:m[1],lon:m[2]}))return {...inferRegion(+m[1],+m[2]),lat:+m[1],lon:+m[2],precision:'exact'};const key=normalizePlace(name);const base=baseCoords.get(key);if(base){if(!validCoord(base)){const approx=lookup([base.city,base.province,base.country].filter(Boolean).join(' '))||lookup(name);return approx?{...approx,...Object.fromEntries(['country','province','city'].filter(k=>base[k]).map(k=>[k,base[k]]))}:null;}let p={lat:Number(base.lat),lon:Number(base.lon),precision:'exact'};[p.lat,p.lon]=toWgs(p.lat,p.lon,base.datum||defaultPlaceDatum);const inferred=base.country&&base.province&&base.city?{}:inferRegion(p.lat,p.lon);return {...inferred,...Object.fromEntries(['country','province','city'].filter(k=>base[k]).map(k=>[k,base[k]])),...p};}return lookup(name);}
function lookup(name){const s=normalize(name);let hits=gaz.filter(p=>p.terms.some(t=>{if(!t||t.length<2)return false;const term=normalize(t);if(s===term)return true;const official=/省$|市$|区$|县$|自治区$|特别行政区$/.test(t);return official&&s.startsWith(term);}));hits.sort((a,b)=>({city:3,province:2,country:1}[b.precision]-{city:3,province:2,country:1}[a.precision]));if(!hits.length)return null;const best=hits[0],peers=hits.filter(x=>x.precision===best.precision);if(peers.length>1){const qualified=peers.filter(x=>x.province&&s.includes(normalize(x.province.replace(/省|市/g,''))));if(qualified.length!==1)return null;return qualified[0];}return best;}
let cache=new Map();function pos(name){if(!cache.has(name))cache.set(name,locate(name));return cache.get(name);}
let timeMode='overview',overviewUnit='month',selectedRange=[],timelineYearsDirty=true;
const focusView=()=>timeMode==='focus';
const dateInputValue=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
function recentTimeRange(){
 const now=new Date(),from=new Date(now.getFullYear()-1,now.getMonth(),now.getDate()+1);
 return [dateInputValue(from),dateInputValue(now)];
}
function load(text,keepRange=false,startup=false){
 const {events:next,recordCount}=parseCalendarData(text);
 if(!next.some(event=>Number.isFinite(event.startDate?.toJSDate().getTime())))throw Error('没有有效事件');
 source=next;
 $('calendar-source-count').textContent=recordCount+' 条';
 $('timeline-range').disabled=false;
 if(!keepRange||!selectedRange.length){
  selectedRange=recentTimeRange();
  activeCriteria=[];
 }
 timelineKey='';
 timelineYearsDirty=true;
 refresh({deferPanels:startup});
 if(!keepRange&&!startup)fitPoints();
}
let rangeCache;
function rangeEvents(from,to){
 const recurring=$('recurring').checked, exclude=$('exclude').checked;
 const key=[+from,+to,recurring,exclude].join('|');
 if(rangeCache?.key!==key||rangeCache.source!==source||rangeCache.rules!==rules){
  const result=expand(source,from,to,recurring);
  rangeCache={key,source,rules,errors:result.errors,capped:result.capped,
   events:applyRules(result.events,rules,exclude).events};
 }
 return rangeCache;
}
function searchEventCriterion(value,events){
 const scope=$('searchscope').value||'all';
 const canonical=(scope==='all'||scope==='place')?baseCoords.get(normalizePlace(value))?.location||value:value;
 return searchCriterion(scope,canonical,events);
}
let previousFilterIds=new Set();
function refresh({timeline=true,deferPanels=false}={}){
 if(!selectedRange.length)return;
 applySearchVisibility();
 clearTimeout(panelRefreshTimer);
 const [start,end]=selectedRange;
 const from=new Date(start+'T00:00:00'),to=new Date(end+'T23:59:59.999');
 const rangeLabel=start.replaceAll('-','/')+'-'+end.replaceAll('-','/');
 setSectionTitle('timeline-range-label',rangeLabel);
 const result=rangeEvents(from,to);
 const chosenDates=activeCriteria.filter(c=>c.kind==='time');
 for(const unit of new Set(chosenDates.map(c=>c.scope))){
  const values=new Set(chosenDates.filter(c=>c.scope===unit).map(c=>Number(c.value)));
  const available=frequencyBuckets(result.events,null,null,unit,from,to);
  if(available.length&&available.every(({value})=>values.has(value))){
   activeCriteria=activeCriteria.filter(c=>c.kind!=='time'||c.scope!==unit);
  }
 }
 const draftRaw=$('search').value.trim();
 draftCriterion=draftRaw?searchEventCriterion(draftRaw,result.events):null;
 appliedCriteria=draftCriterion&&!activeCriteria.some(c=>c.id===draftCriterion.id)?[...activeCriteria,draftCriterion]:activeCriteria;
 const dates=appliedCriteria.filter(c=>c.kind==='time');
 const others=appliedCriteria.filter(c=>c.kind!=='time'&&c.kind!=='eventDay');
 const selectedDays=new Set(appliedCriteria.filter(c=>c.kind==='eventDay').map(c=>c.value));
 const dayFilter=selectedDays.size>0;
 $('timeline-range').setAttribute('aria-label','修改时间范围 '+rangeLabel);
 const matchesDate=dates.length?createEventMatcher(dates,placeType):null;
 const scoped=matchesDate?result.events.filter(event=>matchesDate(event)):result.events;
 const matches=others.length?createEventMatcher(others,placeType,rankValues):null;
 const matchedDays=new Map();
 const matchesDay=row=>!dayFilter||selectedDays.has(dateInputValue(row.day));
 eventRows=scoped.flatMap(event=>{
  if(!isTrip(event)){
   if(matches&&!matches(event))return [];
   const rows=eventListDays(event,from,to).filter(matchesDay).map(row=>({...row,places:event.places}));
   if(dayFilter&&rows.length)matchedDays.set(event,rows);
   return rows;
  }
  const itinerary=new Map(tripDetails(event).days.map(day=>[day.label,day.places]));
  const rows=eventListDays(event,from,to).map(row=>({...row,places:itinerary.get(dateInputValue(row.day))||[]}));
  if(!matches&&!dayFilter)return rows;
  const matching=rows.filter(row=>matchesDay(row)&&(!matches||matches(event,row.places)));
  if(matching.length&&(dayFilter||matching.length<rows.length||matches&&!matches(event,[])))matchedDays.set(event,matching);
  return matching;
 });
 filtered=matches||dayFilter?[...new Set(eventRows.map(row=>row.event))]:scoped;
 countedRows=null;
 filteredView={events:result.events,scoped:dates.length?scoped:null,matched:others.length||dayFilter?filtered:null,from,to,matchedDays};
 eventRows.sort((a,b)=>b.day-a.day||Number(b.allDay)-Number(a.allDay)||b.start-a.start);
 limit=50;
 $('status').textContent=result.errors||result.capped?'部分重复事件无法完整展开，请缩小时间范围。':'';
 const currentIds=new Set(activeCriteria.map(c=>c.id));
 const addedIds=new Set([...currentIds].filter(id=>!previousFilterIds.has(id)));
 previousFilterIds=currentIds;
 const newDateChips=renderDateConditions(dates,addedIds);
 renderEvents(selectedDays);
 const newEventChips=renderFilterChips(addedIds);
 revealFilterChips([...newDateChips,...newEventChips]);
 setSectionTitle('map-title','地点 · '+new Set(currentCountedRows().flatMap(row=>row.places)).size);
 if(deferPanels)panelRefreshTimer=setTimeout(()=>refreshVisiblePanels(timeline),110);
 else refreshVisiblePanels(timeline);
}
function renderTimePanel(timeline=true){
 if(collapsedSections.timeline||!filteredView)return;
 const {events,scoped,matched,from,to}=filteredView;
 renderTimeStats(events,scoped,matched,from,to);
 if(focusView())renderFocusChart();
 else if(timeline)renderOverviewChart();
}
function refreshVisiblePanels(timeline){
 renderTimePanel(timeline);
 if(rankDrawerOpen)renderRank();
 renderMapResults();
 if(settingsOpen&&activePanel==='data')renderPlaces();
}
function currentCountedRows(){
 if(!countedRows)countedRows=filteredView
  ?[...occurrenceDays(filtered,filteredView.from,filteredView.to,$('split-trip-days').checked,true,filteredView.matchedDays)]:[];
 return countedRows;
}
const rangeDialog=$('timeline-range-dialog');
const rangeFields=[$('from'),$('to')];
const rangeDays=$('range-days');
const rangeYears=$('range-years'),rangeMonthLabel=$('range-month-label');
const rangePrev=$('range-month-prev'),rangeNext=$('range-month-next');
const rangeYearPageSize=12;
let rangeMonth='',rangeAnchor='',rangeYearPage=0;
let rangeYearSource,rangeYearBounds,rangeAnimation;
function setRangeCalendarLevel(choosingYear){
 rangeYears.hidden=!choosingYear;
 rangeDays.hidden=$('range-weekdays').hidden=choosingYear;
 rangeMonthLabel.setAttribute('aria-expanded',String(choosingYear));
 for(const [button,direction] of [[rangePrev,'上'],[rangeNext,'下']]){
  button.setAttribute('aria-label',choosingYear?direction+'一组年份':direction+'个月');
 }
}
function paintRangeDays(candidate=''){
 const [start,end]=rangeFields.map(field=>field.value);
 const [first,last]=rangeAnchor?[rangeAnchor,candidate||rangeAnchor].sort():[start,end];
 const valid=Boolean(first&&last&&first<=last);
 for(const button of rangeDays.querySelectorAll('[data-range-day]')){
  const date=button.dataset.rangeDay;
  button.toggleAttribute('data-in-range',valid&&date>=first&&date<=last);
  button.toggleAttribute('data-start',valid&&date===first);
  button.toggleAttribute('data-end',valid&&date===last);
  button.setAttribute('aria-pressed',String(Boolean(start&&end&&date>=start&&date<=end)));
 }
}
function renderRangeMonth(date,focus=false){
 const year=Number(date.slice(0,4)),[firstYear,lastYear]=rangeYearBounds;
 const visibleYear=Math.min(lastYear,Math.max(firstYear,year));
 if(visibleYear!==year)date=String(visibleYear).padStart(4,'0')+date.slice(4,7)+'-01';
 rangeMonth=date.slice(0,7);
 setRangeCalendarLevel(false);
 const month=Number(rangeMonth.slice(5));
 const first=new Date(rangeMonth+'-01T00:00:00Z');
 const next=new Date(first);
 next.setUTCMonth(next.getUTCMonth()+1);
 const length=(next-first)/86400000;
 const label=visibleYear+'年'+month+'月';
 rangeMonthLabel.textContent=label;
 rangeMonthLabel.setAttribute('aria-label',label+'，选择年份');
 rangePrev.disabled=visibleYear===firstYear&&month===1;
 rangeNext.disabled=visibleYear===lastYear&&month===12;
 const inset=(first.getUTCDay()+6)%7;
 rangeDays.innerHTML='<span aria-hidden="true"></span>'.repeat(inset)
  +Array.from({length},(_,index)=>{
   const day=index+1,key=rangeMonth+'-'+String(day).padStart(2,'0');
   return '<button type="button" data-range-day="'+key+'" tabindex="'+(key===date?'0':'-1')
    +'" aria-label="'+visibleYear+'年'+month+'月'+day+'日">'+day+'</button>';
  }).join('');
 paintRangeDays(focus?date:'');
 if(focus)rangeDays.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
}
function renderRangeYears(page){
 rangeYearPage=page;
 setRangeCalendarLevel(true);
 const [firstYear,lastYear]=rangeYearBounds;
 const first=firstYear+page*rangeYearPageSize,last=Math.min(lastYear,first+rangeYearPageSize-1);
 const current=Number(rangeMonth.slice(0,4));
 const label=first===last?first+'年':first+'–'+last+'年';
 rangeMonthLabel.textContent=label;
 rangeMonthLabel.setAttribute('aria-label',label+'，返回月历');
 rangePrev.disabled=first===firstYear;
 rangeNext.disabled=last===lastYear;
 rangeYears.innerHTML=Array.from({length:last-first+1},(_,index)=>{
  const year=first+index;
  return '<button type="button" data-range-year="'+year+'" aria-pressed="'+(year===current)+'">'+year+'年</button>';
 }).join('');
}
rangeMonthLabel.onclick=()=>{
 if(!rangeYears.hidden){
  renderRangeMonth(rangeMonth+'-01');
  rangeAnimation=slideView(rangeDays,-8,rangeAnimation);
  return;
 }
 const current=Number(rangeMonth.slice(0,4));
 renderRangeYears(Math.floor((current-rangeYearBounds[0])/rangeYearPageSize));
 rangeAnimation=slideView(rangeYears,8,rangeAnimation);
 rangeYears.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
};
rangeYears.onclick=event=>{
 const year=event.target.closest('[data-range-year]')?.dataset.rangeYear;
 if(!year)return;
 renderRangeMonth(year.padStart(4,'0')+rangeMonth.slice(4)+'-01',true);
 rangeAnimation=slideView(rangeDays,-8,rangeAnimation);
};
function resetRangeDraft(){
 rangeAnchor='';
 $('range-draft-status').hidden=true;
}
function stepRangeMonth(offset){
 if(!rangeYears.hidden){
  renderRangeYears(rangeYearPage+offset);
  rangeAnimation=slideView(rangeYears,offset*8,rangeAnimation);
  return;
 }
 const month=new Date(rangeMonth+'-01T00:00:00Z');
 month.setUTCMonth(month.getUTCMonth()+offset);
 renderRangeMonth(month.toISOString().slice(0,10));
 rangeAnimation=slideView(rangeDays,offset*8,rangeAnimation);
}
function rangeDayFromEvent(event){
 return event.target.closest('[data-range-day]')?.dataset.rangeDay;
}
rangePrev.onclick=()=>stepRangeMonth(-1);
rangeNext.onclick=()=>stepRangeMonth(1);
rangeDays.onclick=event=>{
 const day=rangeDayFromEvent(event);
 if(!day)return;
 if(rangeAnchor){
  fillRangeFields([rangeAnchor,day].sort(),day);
  rangeDays.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
 }else{
  rangeAnchor=day;
  const status=$('range-draft-status');
  status.textContent='已选 '+day.replaceAll('-','/')+'，请选择另一端日期。';
  status.hidden=false;
  paintRangeDays();
 }
};
rangeDays.onpointerover=event=>{
 if(rangeAnchor&&event.pointerType==='mouse')paintRangeDays(rangeDayFromEvent(event));
};
rangeDays.onpointerleave=()=>{if(rangeAnchor)paintRangeDays();};
rangeDays.addEventListener('focusin',event=>{
 const day=rangeDayFromEvent(event);
 if(!day)return;
 const previous=rangeDays.querySelector('[tabindex="0"]');
 if(previous&&previous!==event.target)previous.tabIndex=-1;
 event.target.tabIndex=0;
 if(rangeAnchor)paintRangeDays(day);
});
rangeDays.onkeydown=event=>{
 const day=rangeDayFromEvent(event),offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
 if(!day||!offset||event.altKey||event.ctrlKey||event.metaKey)return;
 event.preventDefault();
 const next=new Date(day+'T00:00:00Z');
 next.setUTCDate(next.getUTCDate()+offset);
 if(next.getUTCFullYear()<rangeYearBounds[0]||next.getUTCFullYear()>rangeYearBounds[1])return;
 const key=next.toISOString().slice(0,10);
 if(key.slice(0,7)!==rangeMonth)renderRangeMonth(key,true);
 else rangeDays.querySelector('[data-range-day="'+key+'"]')?.focus({preventScroll:true});
};
function showRangeError(invalid){
 const error=$('timeline-range-error');
 error.hidden=!invalid;
 error.textContent=invalid?'起始日期须早于或等于终止日期。':'';
 for(const field of rangeFields)field.setAttribute('aria-invalid',String(invalid));
}
function fillRangeFields(range,visibleDate=range[1]){
 [rangeFields[0].value,rangeFields[1].value]=range;
 resetRangeDraft();
 showRangeError(false);
 renderRangeMonth(visibleDate);
}
$('timeline-range').onclick=()=>{
 if(!selectedRange.length)return;
 if(rangeYearSource!==source){
  rangeYearBounds=calendarEventYears(source);
  rangeYearSource=source;
 }
 fillRangeFields(selectedRange);
 rangeDialog.showModal();
 $('timeline-range-cancel').focus?.({preventScroll:true});
};
$('timeline-range-cancel').onclick=()=>rangeDialog.close();
for(const field of rangeFields)field.oninput=()=>{
 resetRangeDraft();
 showRangeError(false);
 if(/^\d{4}-\d{2}-\d{2}$/.test(field.value))renderRangeMonth(field.value);
 else paintRangeDays();
};
$('timeline-range-form').onsubmit=event=>{
 event.preventDefault();
 if(rangeAnchor){
  (rangeYears.hidden?rangeDays.querySelector('[tabindex="0"]'):rangeMonthLabel)?.focus({preventScroll:true});
  return;
 }
 const [start,end]=rangeFields.map(field=>field.value);
 if(!start||!end||new Date(start)>new Date(end)){
  showRangeError(true);
  return;
 }
 rangeDialog.close();
 setTimeRange(start,end);
};

function activityStats(events,rows,places=new Set(rows.flatMap(row=>row.places))){
 return [
  ['事件',events.length],
  ['天数',new Set(rows.map(row=>row.day)).size],
  ['地点',places.size],
  ['同伴',new Set(rows.flatMap(row=>row.event.partners)).size],
 ];
}
let renderedDateCriteria;
function renderDateConditions(criteria,addedIds){
 const signature=JSON.stringify(criteria.map(c=>c.id));
 if(signature===renderedDateCriteria)return [];
 renderedDateCriteria=signature;
 const chips=$('timeline-date-conditions');
 const groups=dateConditionGroups(criteria);
 chips.hidden=!groups.length;
 const indicator=$('timeline-range-indicator'),wasHidden=indicator.hidden;
 updateFilterHint('timeline-range-indicator',groups.map(group=>group.label));
 if(indicator.hidden!==wasHidden)scheduleSectionTools();
 chips.innerHTML=groups.map(({label},index)=>filterChip('data-remove-date="'+index+'"','移除日期条件：'+label,label)).join('');
 const added=[];
 for(const button of chips.querySelectorAll('[data-remove-date]')){
  const index=Number(button.dataset.removeDate),{scope,values}=groups[index];
  if(values.some(value=>addedIds.has(dateCriterion(scope,value).id)))added.push(button);
  button.onclick=()=>{
   activeCriteria=activeCriteria.filter(c=>c.kind!=='time'||c.scope!==scope||!values.includes(Number(c.value)));
   refresh();
   fitPoints();
   (chips.querySelector('[data-remove-date="'+index+'"]')||chips.querySelector('[data-remove-date]')||$('unselect')).focus?.({preventScroll:true});
  };
 }
 return added;
}
const timeStats=$('timeline-stats');
function renderTimeStats(events,scoped,matched,from,to){
 const split=$('split-trip-days').checked;
 const summaries=new Map();
 const summarize=records=>{
  if(!summaries.has(records)){
   const days=occurrenceDays(records,from,to,split,false,records===matched?filteredView.matchedDays:null);
   summaries.set(records,activityStats(records,[...days]));
  }
  return summaries.get(records);
 };
 const totals=summarize(events),dates=scoped?summarize(scoped):null,matches=matched?summarize(matched):null;
 const stats=timeStats;
 const focusedStat=document.activeElement?.dataset.statIndex;
 if(hintOwner&&stats.contains?.(hintOwner))hideFloatingHint();
 const weights=[];
 const separator='<span aria-hidden="true"> / </span>';
 stats.innerHTML=totals.map(([label,total],i)=>{
  const hit=matches?.[i][1],dated=dates?.[i][1];
  const count=(matches?'<strong class="timeline-stat-hit">'+hit+'</strong>'+separator:'')
   +(dates?(matches?'<span class="timeline-stat-extra">':'')+'<span class="timeline-stat-dates">'+dated+'</span>'+separator+(matches?'</span>':''):'')+total;
  const digits=[total,hit,dated].filter(n=>n!==undefined).map(String).join('/').length;
  weights.push('minmax(0,'+Math.max(5,digits)+'fr)');
  const icon=['event','calendar-day','place','person'][i];
  return '<div class="timeline-stat-cell"><dt aria-label="'+label+'">'+entityIcon(icon)+'<span>'+label+'：</span></dt><dd>'
   +'<button type="button" class="timeline-stat-button" data-stat-index="'+i+'" data-total="'+total+'" '
   +timelineHintAttributes(label,total,hit??null,dated??null)+'>'
   +'<span class="timeline-stat-number" aria-hidden="true">'+count+'</span></button></dd></div>';
 }).join('');
 stats.style.setProperty('--timeline-stat-columns',weights.join(' '));
 fitTimeStatValues();
 if(focusedStat!==undefined)stats.querySelector('[data-stat-index="'+focusedStat+'"]')?.focus({preventScroll:true});
}
let focusUnit='month';
const frequencyBars=$('day-frequency-bars');
const frequencyButtons=document.querySelectorAll('[data-frequency]');
const dateCriterion=(unit,value)=>criterion('time',String(value),{scope:unit,label:dateBucketLabel(value,unit)});
function renderFocusChart(){
 if(collapsedSections.timeline||!filteredView)return;
 const {events,scoped,matched,from,to}=filteredView;
 const rows=frequencyBuckets(events,scoped,matched,focusUnit,from,to);
 const bars=frequencyBars;
 if(hintOwner&&bars.contains?.(hintOwner))hideFloatingHint();
 const peak=Math.max(1,...rows.map(row=>row.total));
 const current=dateCriterion(focusUnit,dateBucket(new Date(),focusUnit));
 $('timeline-current').title='选择'+current.label;
 bars.innerHTML=rows.map(row=>{
  const {value,label,title,total,scoped,matched:hit}=row;
  const active=activeCriteria.some(c=>c.id===dateCriterion(focusUnit,value).id);
  const counts=timelineHintAttributes(title,total,matched?hit:null,filteredView.scoped?scoped:null);
  const shortLabel=focusUnit==='year'?'&#39;'+label.slice(-2):label;
  return '<button type="button" class="yearbar frequency-bar'+(active?' selected':'')+'" data-frequency-bucket="'+value
   +'" data-total="'+total+'" data-scoped="'+scoped+'" data-matched="'+hit+'" aria-pressed="'+active+'" '+counts+'>'
   +timelineBar({total,inRange:total,scoped:filteredView.scoped?scoped:null,matched:matched?hit:null,peak,label,shortLabel})+'</button>';
 }).join('');
 for(const bar of bars.querySelectorAll('[data-frequency-bucket]'))bar.onclick=()=>{
  const value=Number(bar.dataset.frequencyBucket);
  applyCriterion(dateCriterion(focusUnit,value));
  bars.querySelector('[data-frequency-bucket="'+value+'"]')?.focus({preventScroll:true});
 };
 renderDateGroups(rows.length);
 fitFrequencyChart();
}
function toggleTimelineButton(button,active){
 button.classList.toggle('active',active);
 button.setAttribute('aria-pressed',String(active));
}
setupSlidingTabs(frequencyButtons,button=>{
 focusUnit=button.dataset.frequency;
 renderFocusChart();
 return frequencyBars;
});
$('timeline-current').onclick=()=>{
 if(!selectedRange.length)return;
 activeCriteria=activeCriteria.filter(c=>c.kind!=='time'||c.scope!==focusUnit);
 activeCriteria.push(dateCriterion(focusUnit,dateBucket(new Date(),focusUnit)));
 refresh();
};
function clearDateConditions(){
 activeCriteria=activeCriteria.filter(c=>c.kind!=='time');
 refresh();
}
$('timeline-clear-dates').onclick=clearDateConditions;
function renderDateGroups(slots){
 const bar=$('focus-date-groups'),unit=focusUnit;
 const groups=dateBucketGroups(unit);
 bar.hidden=!groups.length;
 if(bar.hidden)return;
 bar.style.setProperty('--frequency-slots',slots);
 const selected=new Set(activeCriteria.filter(c=>c.kind==='time'&&c.scope===unit).map(c=>Number(c.value)));
 const parts=groups.flatMap(group=>group.ranges.map(([start,end])=>({group,start,end}))).sort((a,b)=>a.start-b.start);
 const offset=unit==='hour'||unit==='weekday'?1:0;
 bar.innerHTML=parts.map(({group,start,end})=>{
  const active=group.values.every(value=>selected.has(value));
  const edge=hour=>String(hour).padStart(2,'0')+':00';
  const [first,last]=group.ranges;
  const label=group.label+(unit==='hour'?' '+edge((last||first)[0])+'–'+edge(first[1]):'');
  return '<button type="button" style="grid-column:'+(start+offset)+' / '+(end+offset)+'" data-date-part="'+start
   +'" title="'+label+'" aria-label="'+label+'" aria-pressed="'+active+'">'+group.label+'</button>';
 }).join('');
 for(const button of bar.querySelectorAll('[data-date-part]'))button.onclick=()=>{
  const part=parts.find(item=>item.start===Number(button.dataset.datePart));
  const criteria=part.group.values.map(value=>dateCriterion(unit,value));
  const ids=new Set(criteria.map(c=>c.id));
  const remove=part.group.values.every(value=>selected.has(value));
  activeCriteria=activeCriteria.filter(c=>!ids.has(c.id));
  if(!remove)activeCriteria.push(...criteria);
  refresh();
  bar.querySelector('[data-date-part="'+part.start+'"]')?.focus({preventScroll:true});
 };
}
function fitFrequencyChart(){
 const {clientWidth:width,childElementCount:count}=frequencyBars;
 if(!width||!count)return;
 const compact=(width-4*(count-1))/count<29;
 frequencyBars.classList.toggle('compact-years',compact);
 const gap=compact?1:4;
 frequencyBars.style.setProperty('--count-column',String(Math.max(1,(width-gap*(count-1))/count)));
}
function fitTimeStatValues(){
 const stats=timeStats;
 if(!stats.clientWidth)return;
 const values=[...stats.querySelectorAll('.timeline-stat-number')];
 const extras=values.map(value=>value.querySelector('.timeline-stat-extra'));
 for(const value of values)value.style.fontSize='';
 for(const extra of extras)if(extra)extra.hidden=false;
 const available=values.map(value=>value.parentElement.clientWidth);
 const fullWidths=values.map(value=>value.getBoundingClientRect().width);
 for(const [i,extra] of extras.entries())if(extra)extra.hidden=fullWidths[i]>available[i];
 const sizes=values.map(value=>{
  const width=value.getBoundingClientRect().width,available=value.parentElement.clientWidth;
  return width>available?Math.floor(parseFloat(getComputedStyle(value).fontSize)*available/width*10)/10:null;
 });
 for(const [i,size] of sizes.entries())if(size!==null)values[i].style.fontSize=size+'px';
}
if(typeof ResizeObserver==='function'){
 new ResizeObserver(fitTimeStatValues).observe($('timeline-stats'));
 new ResizeObserver(fitFrequencyChart).observe($('day-frequency-bars'));
}
function placeType(name){return baseCoords.get(normalizePlace(name))?.type?.trim() || 'other';}
const rankKinds={places:'place',partners:'person',groups:'group',activities:'activity',areas:'businessArea'};
let activityCache=new WeakMap();
function eventActivity(event){
 if(!activityCache.has(event))activityCache.set(event,classifyActivity(event,name=>baseCoords.get(normalizePlace(name))));
 return activityCache.get(event);
}
function businessArea(name){
 return (baseCoords.get(normalizePlace(name))?.business_area??'').normalize('NFKC').trim();
}
function rankValues(event,kind,places=event.places){
 if(kind==='businessArea')return places.map(businessArea).filter(Boolean);
 const activity=eventActivity(event);
 return activity?[activity.label]:[];
}
function counts(field){
 const countsByName=field==='activities'?occurrenceCounts(filtered,event=>rankValues(event,'activity'),false)
  :field==='areas'?occurrenceCounts(
   filteredView?occurrenceDays(filtered,filteredView.from,filteredView.to,true,false,filteredView.matchedDays):[],
   ({places})=>places.map(businessArea).filter(Boolean),true)
  :field==='groups'?occurrenceCounts(filtered,event=>[eventParts(event.title).group].filter(Boolean),false)
  :occurrenceCounts(currentCountedRows(),({event,places})=>field==='places'?places:event.partners,$('merge-same-day').checked);
 return [...countsByName].sort((a,b)=>b[1]-a[1]);
}
function applyCriterion(c){activeCriteria=toggleCriterion(activeCriteria,c);refresh();fitPoints();}
function setEntityFilter(field,name){applyCriterion(criterion(rankKinds[field],name));}
function setMapFilter(p){const level=mapLevel();const names=['place','shanghai'].includes(level)?[...p.names]:[...new Set(source.flatMap(e=>details(e).places))].filter(n=>{const a=pos(n);return a&&(level==='city'?[a.country,a.province,a.city].join('|')===p.regionKey:a[level]===p.name);});applyCriterion(names.length===1?criterion('place',names[0]):criterion('placeGroup',p.name,{values:names}));}
function renderRank(){
 $('rank-place-options').hidden=tab!=='places';
 $('rank-companion-options').hidden=tab!=='partners';
 const field=tab==='places'&&$('rank-by-area').checked?'areas'
  :tab==='partners'&&$('rank-by-group').checked?'groups':tab;
 const kind=rankKinds[field],all=counts(field),sections=rankSections(all,rankHidden[field]),max=sections.visible[0]?.[1]||all[0]?.[1]||1;
 const ranking=$('ranking');
 const hiddenIcon='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="m3 3 18 18"/></svg>';
 const row=([name,count],index,hidden)=>{
  const selected=activeCriteria.some(c=>c.id===criterion(kind,name).id);
  const action=hidden?'恢复排行':'不参与排名';
  const icon=field==='activities'?activityIcon(name):null;
  return '<div class="rankrow'+(hidden?' rank-demoted':index<3?' rank-leading':'')+(selected?' selected':'')+'">'
   +'<button type="button" class="num"'+(!hidden&&index<3?' data-medal="'+(index+1)+'"':'')+' data-rank-toggle="'+E(name)+'" title="'+action
   +'" aria-label="'+E(name+'，'+(hidden?'不参与排名，':'第 '+(index+1)+' 名，')+action)
   +'" aria-pressed="'+hidden+'">'+(hidden?hiddenIcon:index+1)+'</button>'
   +'<button type="button" class="rank-filter" data-rank-name="'+E(name)+'" aria-pressed="'+selected
   +'"><span class="rank-label"><span class="rank-name">'+(icon?entityIcon(icon,'rank-activity-icon'):'')+E(name)
   +'</span><span class="rank-track" aria-hidden="true"><span style="width:'+Math.min(100,100*count/max)+'%"></span></span></span><b>'
   +count+'</b></button></div>';
 };
 ranking.innerHTML=all.length?sections.visible.map((r,i)=>row(r,i,false)).join('')
  +(sections.hidden.length?'<div class="rank-divider">不参与排名</div>'+sections.hidden.map((r,i)=>row(r,i,true)).join(''):'')
  :'<div class="empty">'+(field==='areas'?'此范围内没有已标注商圈的到访。'
   :field==='activities'?'此范围内没有识别到活动类型。':'此范围内没有记录')+'</div>';
 for(const button of ranking.querySelectorAll('[data-rank-name]')){
  button.onclick=()=>{
   setEntityFilter(field,button.dataset.rankName);
   if((field==='activities'||field==='areas')&&narrowDrawers?.matches)drawer(false);
  };
 }
 for(const button of ranking.querySelectorAll('[data-rank-toggle]')){
  button.onclick=()=>{
   const name=button.dataset.rankToggle,restoreFocus=document.activeElement===button;
   rankHidden[field]=toggleRankHidden(rankHidden[field],name);
   try{localStorage.setItem('atlas-rank-hidden-v1',JSON.stringify(rankHidden));}catch{}
   renderRank();
   if(restoreFocus)[...ranking.querySelectorAll('[data-rank-toggle]')].find(item=>item.dataset.rankToggle===name)?.focus({preventScroll:true});
  };
 }
}
$('rank-by-area').onchange=$('rank-by-group').onchange=renderRank;
const expandedEventPlaces=new Set();
const eventKey=event=>(event.uid||event.title)+'|'+event.start.toISOString();
const eventColumns={places:true,people:true};
const filterHighlights=(kind,value)=>appliedCriteria.some(c=>matchesCriterionText(c,kind,value));
function eventTitleText(title){
 const {group,name}=eventParts(title);
 const mark=(kind,value,text)=>filterHighlights(kind,value)?'<mark class="filter-highlight">'+E(text)+'</mark>':E(text);
 if(!group)return mark('event',name,title);
 const separator=title.search(/[\]】]/)+1;
 return mark('group',group,title.slice(0,separator))+mark('event',name,title.slice(separator));
}
const entityIcon=(kind,extraClass='')=>'<svg class="entity-icon '+extraClass+'" width="16" height="16" aria-hidden="true"><use href="#icon-'+kind+'"/></svg>';
function filterChip(attribute,label,value,icon=''){
 return '<button type="button" '+attribute+' aria-label="'+E(label)+'">'
  +(icon?entityIcon(icon):'')+'<strong>'+E(value)+'</strong>'+entityIcon('dialog-close','filter-chip-dismiss')+'</button>';
}
function highlightNote(text,values){
 const alternatives=[...new Set(values)].filter(Boolean).sort((a,b)=>b.length-a.length)
  .map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 if(!alternatives.length)return E(text);
 let html='',start=0;
 for(const match of text.matchAll(new RegExp(alternatives.join('|'),'gi'))){
  html+=E(text.slice(start,match.index))+'<mark class="filter-highlight">'+E(match[0])+'</mark>';
  start=match.index+match[0].length;
 }
 return html+E(text.slice(start));
}
function eventEntities(names,kind,index,visible,expanded=false,matchedNames=null){
 const isPlace=kind==='place';
 const wrapper='evententities '+(isPlace?'eventplaces':'eventpeople')+(expanded?' is-expanded':'');
 const hidden=visible?'':' hidden';
 if(!names.length)return '<div class="'+wrapper+'"'+hidden+'></div>';
 const links=names.map(name=>{
  const matched=Boolean(matchedNames&&matchedNames.has(name));
  return '<button class="entitylink'+(matched||filterHighlights(kind,name)?' filter-highlight':'')+'" data-filter-'+kind+'="'+E(name)+'" aria-pressed="'
   +activeCriteria.some(c=>c.id===criterion(kind,name).id)+'"'+(matched?' data-place-match="1"':'')+'>'+E(name)+'</button>';
 }).join('');
 const listId=isPlace?' id="eventplaces-'+index+'"':'';
 const icon=entityIcon(kind,'event-entity-icon');
 const more=isPlace&&names.length>1?'<button type="button" class="event-action event-places-more" data-place-toggle="'+index
  +'" aria-controls="eventplaces-'+index+'" aria-expanded="'+expanded+'" aria-label="'+(expanded?'收起地点':'展开更多地点')
  +'" title="'+(expanded?'收起地点':'展开更多地点')+'"'+(expanded?'':' hidden')+'>'+(expanded?entityIcon('chevron'):'+1')+'</button>':'';
 return '<div class="'+wrapper+'"'+hidden+'>'+icon+'<div class="event-entity-list"'+listId+'>'+links+'</div>'+more+'</div>';
}
let eventLayoutFrame=0;
function scheduleEventLayout(){
 if(eventLayoutFrame||typeof requestAnimationFrame!=='function')return;
 eventLayoutFrame=requestAnimationFrame(()=>{
  eventLayoutFrame=0;
  for(const group of $('events').querySelectorAll('.eventplaces:not([hidden])')){
   const list=group.querySelector('.event-entity-list'),button=group.querySelector('.event-places-more');
   if(!list||!button)continue;
   let expanded=group.classList.contains('is-expanded');
   const links=[...list.querySelectorAll('[data-filter-place]')];
   const lineHeight=parseFloat(getComputedStyle(list).lineHeight);
   const twoLines=(Number.isFinite(lineHeight)?lineHeight:24)*2;
   const bottom=list.getBoundingClientRect().top+twoLines;
   let hiddenCount=expanded?Number(button.dataset.placeExtra||0):links.filter(link=>link.getBoundingClientRect().bottom>bottom+1).length;
   if(!expanded){
    button.dataset.placeExtra=String(hiddenCount);
    // 命中的地点若被两行折叠遮住，自动展开
    if(hiddenCount&&links.some(link=>link.hasAttribute('data-place-match')&&link.getBoundingClientRect().bottom>bottom+1)){
     group.classList.add('is-expanded');
     expanded=true;
    }
   }
   for(const link of links)link.inert=!expanded&&link.getBoundingClientRect().bottom>bottom+1;
   if(expanded){
    button.hidden=false;
    button.innerHTML=entityIcon('chevron');
   }else if(hiddenCount===0){
    button.hidden=true;
   }else{
    button.hidden=false;
    button.textContent='+'+hiddenCount;
   }
   button.setAttribute('aria-expanded',String(expanded));
   button.setAttribute('aria-label',expanded?'收起地点':'展开其余 '+hiddenCount+' 个地点');
   button.title=expanded?'收起地点':'展开其余 '+hiddenCount+' 个地点';
  }
 });
}
if(typeof ResizeObserver==='function')new ResizeObserver(scheduleEventLayout).observe($('events'));
function updateToolbarHeight(){
 const toolbar=document.querySelector('.app-toolbar');
 if(toolbar)document.body.style.setProperty('--toolbar-height',toolbar.getBoundingClientRect().height+'px');
}
const toolbar=document.querySelector('.app-toolbar');
if(toolbar&&typeof ResizeObserver==='function')new ResizeObserver(updateToolbarHeight).observe(toolbar);
updateToolbarHeight();
let eventJumpFrame=0;
const toolbarBottom=()=>Math.max(0,document.querySelector('.app-toolbar')?.getBoundingClientRect().bottom||0);
function scheduleEventJump(){
 if(eventJumpFrame||typeof requestAnimationFrame!=='function')return;
 eventJumpFrame=requestAnimationFrame(()=>{
  eventJumpFrame=0;
  const button=$('events-back-top');
  if(button)button.hidden=window.scrollY<160;
 });
}
globalThis.addEventListener?.('scroll',scheduleEventJump,{passive:true});
globalThis.addEventListener?.('resize',scheduleEventJump);
function scrollToHeading(id){
 if(typeof window==='undefined')return;
 const heading=$(id);
 if(!heading)return;
 window.scrollBy({top:heading.getBoundingClientRect().top-toolbarBottom()-6,
  behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 heading.focus({preventScroll:true});
}
$('events-back-top').onclick=()=>{
 window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 scheduleEventJump();
};
function eventClock(date){
 return String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
}
function displayEventNote(note){
 return searchableEventNote(note).replace(/【\s*(?:\d{4}(?:年|[/.\-]))?\d{1,2}(?:月|[/.\-])\d{1,2}日?(?:\s*[（(]?(?:周|星期)[一二三四五六日天][）)]?)?\s*】/g,'')
  .replace(/^[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
}
let eventDetailTrigger,eventDetailAnimation;
function showEventDetails(event,trigger){
 const dialog=$('event-detail-dialog');
 eventDetailTrigger=trigger;
 const origin=trigger?.getBoundingClientRect();
 const activity=eventActivity(event);
 const source=activity?[activity.source,activity.place].filter(Boolean).join(' · '):'';
 const note=displayEventNote(event.note);
 const day=dateInputValue(event.start);
 const endDay=event.end>event.start?dateInputValue(event.end):day;
 const time=event.allDay?day+' · 全天':day+' '+eventClock(event.start)
  +(event.end>event.start?' 至 '+(endDay===day?'':endDay+' ')+eventClock(event.end):'');
 const rows=[
  ['时间',time],
  ['活动类型',activity?activity.label+'（'+source+'）':'未识别'],
  ['地点',event.places.join('、')],
  ['商圈', [...new Set(rankValues(event,'businessArea'))].join('、')],
  ['同伴',event.partners.join('、')],
  ['备注',note],
 ];
 $('event-detail-title').textContent=event.title;
 const tripButton=$('event-detail-trip');
 tripButton.hidden=!isTrip(event);
 tripButton.onclick=tripButton.hidden?null:()=>{eventDetailTrigger=null;dialog.close();void openTrips(event);};
 $('event-detail-data').innerHTML=rows.filter(([,value])=>value)
  .map(([label,value])=>'<dt>'+E(label)+'</dt><dd>'+E(value)+'</dd>').join('');
 $('event-detail-filter').onclick=()=>{
  eventDetailTrigger=null;
  dialog.close();
  activeCriteria=eventCriteria(activeCriteria,event.title);
  refresh();
  fitPoints();
  $('search').focus?.({preventScroll:true});
 };
 dialog.showModal();
 eventDetailAnimation?.cancel();
 if(origin&&dialog.animate&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
  const target=dialog.getBoundingClientRect();
  const x=origin.left+origin.width/2-target.left-target.width/2;
  const y=origin.top+origin.height/2-target.top-target.height/2;
  eventDetailAnimation=dialog.animate([{transform:'translate('+x*.16+'px,'+y*.16+'px) scale(.96)',opacity:.45},
   {transform:'none',opacity:1}],{duration:175,easing:'ease-out'});
 }
}
$('event-detail-close').onclick=()=>$('event-detail-dialog').close();
$('event-detail-dialog').onclose=()=>{
 if($('event-detail-dialog').open)return;
 eventDetailAnimation?.cancel();
 eventDetailAnimation=null;
 if(eventDetailTrigger?.isConnected)eventDetailTrigger.focus({preventScroll:true});
 eventDetailTrigger=null;
};
const eventRowKey=row=>eventKey(row.event)+'|'+row.day.toISOString();
function dateField(date,unit,value,allDay=false){
 return appliedCriteria.some(c=>c.scope===unit&&matchesCriterionDate(c,date,allDay))
  ?'<mark class="date-filter-highlight">'+value+'</mark>':value;
}
function eventDayHeading(day,selected){
 const date=new Date(day+'T00:00:00');
 const [year,month,number]=day.split('-');
 const label=date.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'});
 const time=dateField(date,'year',year)+'/'+dateField(date,'month',month)+'/'+dateField(date,'date',number)
  +'（'+dateField(date,'weekday','日一二三四五六'[date.getDay()])+'）';
 const clear=selected?'<button type="button" class="event-day-clear" data-clear-event-day="'+day+'" aria-label="清除'+label+'筛选">'
  +entityIcon('dialog-close')+'</button>':'';
 return '<h3 class="event-day'+(selected?' is-filtered':'')+'"><button type="button" class="event-day-select" data-event-day="'+day
  +'" aria-pressed="'+selected+'" aria-label="'+label+'筛选">'+(selected?entityIcon('filter'):'')+'<time datetime="'+day+'">'
  +time+'</time></button>'+clear+'</h3>';
}
function renderEvents(selectedDays=new Set(appliedCriteria.filter(c=>c.kind==='eventDay').map(c=>c.value))){
 const rows=eventRows,container=$('events');
 $('eventtitle').textContent='事件 · '+filtered.length;
 // 有地点/人物筛选且对应列被收起时，临时展开该列，保证匹配到的名称可见
 const forcePlaces=appliedCriteria.some(c=>['place','placeGroup','placeType','businessArea'].includes(c.kind)||c.kind==='keyword'&&c.scope==='place');
 const forcePeople=appliedCriteria.some(c=>c.kind==='person'||c.kind==='keyword'&&c.scope==='person');
 const showPlaces=eventColumns.places||forcePlaces,showPeople=eventColumns.people||forcePeople;
 container.classList.toggle('hide-places',!showPlaces);
 container.classList.toggle('hide-people',!showPeople);
 let previousDay='';
 container.innerHTML=rows.slice(0,limit).map(({event,start,end,allDay,places},i)=>{
  const key=eventRowKey(rows[i]);
  const day=dateInputValue(start);
  const heading=day===previousDay?'':eventDayHeading(day,selectedDays.has(day));
  previousDay=day;
  const startClock=eventClock(start);
  const hasEnd=!allDay&&end>start;
  const endClock=hasEnd?eventClock(end):'';
  const time=allDay?'全天':dateField(start,'hour',startClock,allDay);
  const timeLabel=allDay?day+' 全天':day+' '+startClock+(hasEnd?' 至 '+endClock:'');
  const endTime=hasEnd?'<time class="event-time-end" datetime="'+end.toISOString()+'">'+endClock+'</time>':'';
  const activity=eventActivity(event);
  const icon=activityIcon(activity?.label);
  const activitySelected=activity&&activeCriteria.some(c=>c.id===criterion('activity',activity.label).id);
  const activityMarker=icon?'<button type="button" class="event-activity-marker'+(filterHighlights('activity',activity.label)?' filter-highlight':'')
   +'" data-filter-activity="'+E(activity.label)+'" title="'+E(activity.label)+'" aria-label="'+E('筛选活动：'+activity.label)
   +'" aria-pressed="'+activitySelected+'">'+entityIcon(icon,'event-activity-icon')+'</button>':'';
  // 备注关键词命中：只检查说明性文字（忽略 Partner/Place 行），命中时高亮显示
  const noteText=displayEventNote(event.note);
  const noteMatches=noteText?appliedCriteria.filter(c=>c.kind==='keyword'&&matchesCriterionText(c,'note',noteText)):[];
  let noteHtml='';
  if(noteMatches.length){
   const note=highlightNote(noteText,noteMatches.map(c=>c.value));
   noteHtml='<div class="event-note">'+entityIcon('note','event-entity-icon')+'<span>'+note+'</span></div>';
  }
  // 地点命中（含关键字）：先标记，是否展开由布局测量决定，已能完整显示则不展开
  const matchedPlaces=new Set(places.filter(name=>appliedCriteria.some(c=>
   (c.kind==='place'||c.kind==='placeGroup')&&matchesCriterionText(c,'place',name)
   ||c.kind==='placeType'&&placeType(name)===c.value
   ||c.kind==='businessArea'&&searchName(businessArea(name))===searchName(c.value)
   ||c.kind==='keyword'&&matchesCriterionText(c,'place',name))));
  return heading+'<article class="event"><div class="eventrow"><div class="event-time" title="'+E(timeLabel)
   +'"><time datetime="'+(allDay?day:start.toISOString())+'">'+time+'</time>'+endTime+'</div>'
   +'<div class="event-details"><div class="eventname">'+activityMarker+'<button type="button" class="eventtitle" data-event-detail="'+i
   +'" aria-haspopup="dialog" aria-controls="event-detail-dialog">'+eventTitleText(event.title)+'</button></div>'
   +eventEntities(places,'place',i,showPlaces,expandedEventPlaces.has(key),matchedPlaces)
   +eventEntities(event.partners,'person',i,showPeople)
   +noteHtml
   +'</div></div></article>';
 }).join('')||([...selectedDays].map(day=>eventDayHeading(day,true)).join('')+(appliedCriteria.length
  ?'<div class="empty">当前筛选无事件 <button type="button" data-reset-event-filters>清除全部筛选</button></div>'
  :'<div class="empty">这个时段无事件 <button type="button" data-change-event-range>修改时间范围</button></div>'));
 $('more').hidden=rows.length<=limit;
 container.querySelectorAll('[data-place-toggle]').forEach(button=>button.onclick=()=>{
  const key=eventRowKey(rows[+button.dataset.placeToggle]),expanded=!expandedEventPlaces.has(key);
  if(expanded)expandedEventPlaces.add(key);
  else expandedEventPlaces.delete(key);
  button.closest('.eventplaces').classList.toggle('is-expanded',expanded);
  button.title=expanded?'收起地点':'展开地点';
  button.setAttribute('aria-expanded',String(expanded));
  button.setAttribute('aria-label',expanded?'收起地点':'展开地点');
  scheduleEventLayout();
 });
 function toggleDay(day){
  applyCriterion(criterion('eventDay',day));
  (container.querySelector('[data-event-day="'+day+'"]')||$('unselect')).focus?.({preventScroll:true});
 }
 container.querySelectorAll('[data-event-day]').forEach(button=>button.onclick=()=>toggleDay(button.dataset.eventDay));
 container.querySelectorAll('[data-clear-event-day]').forEach(button=>button.onclick=()=>toggleDay(button.dataset.clearEventDay));
 for(const [kind,field] of [['place','places'],['person','partners']]){
  const key=kind==='place'?'filterPlace':'filterPerson';
  container.querySelectorAll('[data-filter-'+kind+']').forEach(el=>el.onclick=()=>setEntityFilter(field,el.dataset[key]));
 }
 container.querySelectorAll('[data-event-detail]').forEach(el=>el.onclick=()=>showEventDetails(rows[+el.dataset.eventDetail].event,el));
 container.querySelectorAll('[data-filter-activity]').forEach(button=>button.onclick=()=>{
  setEntityFilter('activities',button.dataset.filterActivity);
  $('search').focus?.({preventScroll:true});
 });
 container.querySelector('[data-reset-event-filters]')?.addEventListener('click',()=>{
  activeCriteria=[];$('search').value='';refresh();fitPoints();$('unselect').focus?.({preventScroll:true});
 });
 container.querySelector('[data-change-event-range]')?.addEventListener('click',()=>$('timeline-range').click());
 scheduleEventLayout();
 scheduleEventJump();
}
function renderFilterChips(addedIds){
 const container=$('activefilters');
 const showsChip=c=>c.kind!=='time'&&c.kind!=='eventDay';
 const eventCriteria=appliedCriteria.filter(c=>c.kind!=='time');
 updateFilterHint('event-filter-indicator',eventCriteria.map(c=>criterionDisplay(c).value));
 const chip=(c,attribute)=>{
  const {label,icon,value}=criterionDisplay(c);
  const glyph=c.kind==='activity'?activityIcon(c.value)||icon:icon;
  const action=attribute==='data-remove-draft'?'清除预览：':'移除'+label+'筛选：';
  return filterChip(attribute,action+value,glyph?value:label+'：'+value,glyph);
 };
 container.innerHTML=activeCriteria.map((c,i)=>showsChip(c)?chip(c,'data-remove-filter="'+i+'"'):'').join('')
  +(draftCriterion&&!activeCriteria.some(c=>c.id===draftCriterion.id)?chip(draftCriterion,'data-remove-draft'):'');
 $('filter-summary').hidden=!container.innerHTML&&$('timeline-date-conditions').hidden;
 const added=[];
 for(const button of container.querySelectorAll('[data-remove-filter]')){
  const index=+button.dataset.removeFilter;
  if(addedIds.has(activeCriteria[index].id))added.push(button);
  button.onclick=()=>{
   activeCriteria.splice(index,1);
   refresh();
   fitPoints();
   (container.querySelector('[data-remove-filter="'+index+'"]')||container.querySelector('button')||$('unselect')).focus?.({preventScroll:true});
  };
 }
 container.querySelector('[data-remove-draft]')?.addEventListener('click',()=>{$('search').value='';refresh();$('unselect').focus?.({preventScroll:true});});
 return added;
}

let regionAuto={};
function fillAddressRegions(){const f=$('editform'),address=f.elements.address.value;if(!address.trim())return;let fallback={};if(world&&china&&validCoord({lat:f.elements.lat.value,lon:f.elements.lon.value})){const [lat,lon]=toWgs(+f.elements.lat.value,+f.elements.lon.value,f.elements.datum.value);fallback=inferRegion(lat,lon);}const inferred=regionFromAddress(address,cities,china?.features.map(f=>f.properties.name)||[],fallback);for(const k of ['country','province','city']){const value=inferred[k]||'';if(!f.elements[k].value||f.elements[k].value===regionAuto[k])f.elements[k].value=value;regionAuto[k]=value;}}
const isClosed=v=>String(v||'').toLowerCase()==='no';
function edit(name=''){editingVersion=csvVersion;regionAuto={};$('editerror').textContent='';const original=baseCoords.get(normalizePlace(name));const p=original||{};const form=$('editform');for(const k of ['address','country','province','city','lat','lon','type','labels','business_area'])form.elements[k].value=p[k]||(k==='type'?'other':'');form.elements.location.value=original?.location||name;form.elements.location.readOnly=Boolean(name);form.elements.valid.value=isClosed(p.valid)?'no':'';form.dataset.origValid=p.valid||'';form.elements.datum.value=p.datum||(original&&validCoord(p)&&isMainland(+p.lat,+p.lon)?defaultPlaceDatum:'wgs84');fillAddressRegions();$('editor').showModal();}
async function readCSV(){const response=await fetch('api/places',{cache:'no-store'});await requireSourceResponse(response);const data=await response.json();csvVersion=data.version;reference.places=data.places;setupReference();return data;}
async function writeCSV(updates,version=csvVersion){const r=await fetch('api/places',{method:'POST',headers:{'Content-Type':'application/json','X-Atlas-Write':'1'},body:JSON.stringify({version,updates})});const data=await r.json();if(!r.ok)throw Error(data.error||'CSV 保存失败');csvVersion=data.version;reference.places=data.places;setupReference();refresh();reportSource('places');updateDataTimes(['places']);}
for(const key of ['address','lat','lon','datum'])$('editform').elements[key].addEventListener('change',fillAddressRegions);$('editform').elements.address.addEventListener('input',fillAddressRegions);for(const key of ['country','province','city'])$('editform').elements[key].addEventListener('input',()=>{regionAuto[key]=null;});
$('editform').onsubmit=async e=>{e.preventDefault();const p=Object.fromEntries(new FormData(e.target));if(p.valid!=='no'){const ov=e.target.dataset.origValid||'';p.valid=(ov&&ov!=='no')?ov:'';}$('saveplace').disabled=true;$('editerror').textContent='';try{await writeCSV([p],editingVersion);$('editor').close();}catch(err){$('editerror').textContent=err.message;}finally{$('saveplace').disabled=false;}};
$('cancel').onclick=()=>$('editor').close();
function buildPoints(){
 const level=mapLevel(),byKey=new Map();
 const totals=occurrenceCounts(currentCountedRows(),({places})=>{
  const keys=[];
  for(const name of places){
   const p=pos(name);
   if(!p)continue;
   const label=level==='place'?name:p[level];
   if(!label)continue;
   const key=level==='city'?[p.country,p.province,p.city].join('|'):label;
   if(!byKey.has(key)){
    const center=level==='place'?p:gaz.find(x=>x[level]===label&&x.precision===level&&(level!=='city'||x.province===p.province))||p;
    byKey.set(key,{...center,name:label,regionKey:key,names:new Set()});
   }
   byKey.get(key).names.add(name);
   keys.push(key);
  }
  return keys;
 },$('merge-same-day').checked);
 points=[...byKey.values()].map(p=>({...p,count:totals.get(p.regionKey)}));
}
function renderMapResults(fit=false){
 if($('map-body').hidden)return;
 buildPoints();
 draw();
 if(fit)fitPoints();
}
function fitPoints(){
 if($('map-body').hidden)return;
 if(mapLevel()==='shanghai')return;
 if(mapLevel()!=='place'){fitOverview();return;}
 const good=points.filter(p=>validCoord(p));
 if(!good.length)return;
 const coarse=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches;
 map.fitBounds(good.map(p=>displayPoint(p.lat,p.lon)),{padding:[35,35],maxZoom:15,...(coarse?{animate:false}:{})});
}
const isDomesticLevel=level=>level==='city'||level==='province';
let domesticLevel='province';
function mapLevel(){const level=$('level').value;return level==='domestic'?domesticLevel:level;}
let touchedAt=-Infinity,touchPreview=null,ignoreTouchClickUntil=0;
function recordMapTouch(event){
 touchedAt=event.type==='touchstart'||event.pointerType==='touch'?Date.now():-Infinity;
 ignoreTouchClickUntil=0;
}
$('map').addEventListener('pointerdown',recordMapTouch,true);
$('map').addEventListener('touchstart',recordMapTouch,{capture:true,passive:true});
function isMapTouch(event){
 if(!event)return false;
 if(event.pointerType)return event.pointerType==='touch';
 if(typeof event.sourceCapabilities?.firesTouchEvents==='boolean')return event.sourceCapabilities.firesTouchEvents;
 return (event.detail!==0||event.type==='contextmenu')&&Date.now()-touchedAt<2000;
}
function stopVisitEvent(original){
 if(!original)return;
 original._stopped=true;
 original.stopPropagation?.();
}
function positionHint(hint,anchor,{sides=['top','bottom','right','left'],gap=8,container,sideTop=anchor.top,glide=false}={}){
 const frame=container?.getBoundingClientRect();
 const viewport=window.visualViewport;
 const left=Math.max(frame?.left??0,viewport?.offsetLeft??0)+6;
 const top=Math.max(frame?.top??0,viewport?.offsetTop??0)+6;
 const right=Math.min(frame?.right??Infinity,(viewport?.offsetLeft??0)+(viewport?.width??window.innerWidth))-6;
 const bottom=Math.min(frame?.bottom??Infinity,(viewport?.offsetTop??0)+(viewport?.height??window.innerHeight))-6;
 hint.style.maxHeight=Math.max(0,bottom-top)+'px';
 const {width,height}=hint.getBoundingClientRect();
 const center=(anchor.left+anchor.right-width)/2;
 const positions={top:[center,anchor.top-gap-height],bottom:[center,anchor.bottom+gap],right:[anchor.right+gap,sideTop],left:[anchor.left-gap-width,sideTop]};
 const side=sides.find(side=>{
  const [x,y]=positions[side];
  return side==='top'||side==='bottom'?y>=top&&y+height<=bottom:x>=left&&x+width<=right;
 });
 const [x,y]=positions[side??sides[0]];
 const dx=Math.max(left,Math.min(right-width,x))-(frame?.left??0);
 const dy=Math.max(top,Math.min(bottom-height,y))-(frame?.top??0);
 hint.style.left=(glide?0:dx)+'px';
 hint.style.top=(glide?0:dy)+'px';
 if(glide)hint.style.setProperty('--timeline-hint-position','translate('+dx+'px,'+dy+'px)');
}
const pointerAnchor=(x,y)=>({left:x,right:x,top:y,bottom:y});
function showMapHint(hint,container,event,label){
 hint.textContent=label;
 hint.hidden=false;
 positionHint(hint,pointerAnchor(event.clientX,event.clientY),{container,gap:isMapTouch(event)?22:8});
}
const mapPointHint=$('map-point-hint');
const markerNames=new WeakMap();
function clearTouchPreview(){
 touchPreview=null;
 mapPointHint.hidden=true;
}
const recentPlaceRows=names=>eventRows.filter(row=>row.places.some(place=>names.has(place))).slice(0,8);
function bindMapVisit(layer,text,action,visit){
 const container=$('map');
 const show=(event,message=text)=>{
  const original=event.originalEvent;
  if(original)showMapHint(mapPointHint,container,original,message);
 };
 layer.on('mouseover mousemove',event=>{if(!touchPreview&&!isMapTouch(event.originalEvent))show(event);});
 layer.on('mouseout',()=>{if(!touchPreview)clearTouchPreview();});
 layer.on('click',event=>{
  if(pickMode)return;
  const original=event?.originalEvent;
  if(isMapTouch(original)){
   stopVisitEvent(original);
   if(Date.now()<ignoreTouchClickUntil)return;
   const held=Number.isFinite(touchedAt)&&Date.now()-touchedAt>=500;
   if(touchPreview?.layer!==layer&&!held){
    clearTouchPreview();
    touchPreview={layer};
    const records=visit&&mobileNavigation?.matches&&recentPlaceRows(visit().names).length;
    show(event,text+(records?'\n再点查看记录':'\n再点筛选'));
    return;
   }
   if(visit&&mobileNavigation?.matches&&openPlaceSheet(visit(),action)){clearTouchPreview();return;}
  }
  clearTouchPreview();
  action();
 });
 layer.on('contextmenu',event=>{
  const original=event.originalEvent;
  if(pickMode||!isMapTouch(original))return;
  stopVisitEvent(original);
  original.preventDefault?.();
  ignoreTouchClickUntil=Date.now()+750;
  clearTouchPreview();
  if(!visit||!mobileNavigation?.matches||!openPlaceSheet(visit(),action))action();
 });
 layer.on('dblclick',event=>{
  if(isMapTouch(event.originalEvent))stopVisitEvent(event.originalEvent);
 });
 return nextText=>{
  text=nextText;
 };
}
map.on('dragstart zoomstart',clearTouchPreview);
const placeSheet=$('place-sheet'),placeSheetHandle=$('place-sheet-handle');
const placeSheetRecords=$('place-sheet-records');
const sheetReducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
let sheetAnimation,sheetGesture,skipSheetClick=false;
function settlePlaceSheet(expanded,{animate=true,from=placeSheet.getBoundingClientRect().top}={}){
 sheetAnimation?.cancel();
 placeSheet.style.transform='';
 placeSheetRecords.hidden=!expanded;
 placeSheetHandle.setAttribute('aria-expanded',String(expanded));
 placeSheetHandle.setAttribute('aria-label',expanded?'收起到访记录':'展开到访记录');
 placeSheet.scrollTop=0;
 if(!animate||sheetReducedMotion?.matches||!placeSheet.animate)return;
 const offset=from-placeSheet.getBoundingClientRect().top;
 if(Math.abs(offset)>1)sheetAnimation=placeSheet.animate([{transform:'translateY('+offset+'px)'},{transform:'none'}],
  {duration:220,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function openPlaceSheet({name,count,names},filter){
 if(placeSheet.open)return true;
 const recent=recentPlaceRows(names);
 if(!recent.length)return false;
 $('place-sheet-title').textContent=name;
 $('place-sheet-count').textContent='当前筛选下到访 '+count+' 次';
 $('place-sheet-filter').onclick=()=>{
  placeSheet.close();
  filter();
 };
 $('place-sheet-events').innerHTML=recent.map(({day,event})=>'<li><time datetime="'+dateInputValue(day)+'">'+dateInputValue(day)+'</time><span>'+E(event.title)+'</span></li>').join('');
 settlePlaceSheet(false,{animate:false});
 placeSheet.showModal();
 return true;
}
$('place-sheet-close').onclick=()=>placeSheet.close();
placeSheetHandle.onclick=()=>{
 if(!skipSheetClick)settlePlaceSheet(placeSheetRecords.hidden);
 skipSheetClick=false;
};
placeSheetHandle.onpointerdown=event=>{
 if(!event.isPrimary||event.button!==0)return;
 skipSheetClick=false;
 sheetAnimation?.cancel();
 sheetGesture={id:event.pointerId,start:event.clientY};
 placeSheetHandle.setPointerCapture(event.pointerId);
};
placeSheetHandle.onpointermove=event=>{
 if(sheetGesture?.id!==event.pointerId||sheetReducedMotion?.matches)return;
 const offset=event.clientY-sheetGesture.start;
 if(Math.abs(offset)<4)return;
 const travel=offset<0?Math.max(-18,offset*.22):Math.min(placeSheet.clientHeight,offset);
 placeSheet.style.transform='translateY('+travel+'px)';
};
placeSheetHandle.onpointerup=event=>{
 if(sheetGesture?.id!==event.pointerId)return;
 const change=event.clientY-sheetGesture.start;
 sheetGesture=null;
 skipSheetClick=Math.abs(change)>=8;
 if(!skipSheetClick){placeSheet.style.transform='';return;}
 requestAnimationFrame(()=>{
  if(!placeSheet.open)return;
  if(change>=34&&placeSheetRecords.hidden){placeSheet.close();return;}
  const expanded=Math.abs(change)<34?!placeSheetRecords.hidden:change<0;
  settlePlaceSheet(expanded);
 });
};
placeSheetHandle.onpointercancel=()=>{
 sheetGesture=null;
 settlePlaceSheet(!placeSheetRecords.hidden);
};
placeSheet.onclose=()=>{
 sheetGesture=null;
 skipSheetClick=false;
 sheetAnimation?.cancel();
 placeSheet.style.transform='';
};
placeSheet.onclick=event=>{
 if(event.target===placeSheet&&(event.clientY<placeSheet.getBoundingClientRect().top))placeSheet.close();
};
let hoverTip,hoverTarget,hoverText,hoverTimer,hoverPosition;
function hideHoverTip(){
 clearTimeout(hoverTimer);
 hoverTarget=null;
 hoverText='';
 if(hoverTip)hoverTip.hidden=true;
}
function positionHoverTip(){
 const {x,y}=hoverPosition;
 positionHint(hoverTip,pointerAnchor(x,y),{sides:['bottom','top','right','left'],gap:14});
}
document.addEventListener?.('pointermove',event=>{
 if(event.pointerType==='touch'||event.buttons){hideHoverTip();return;}
 if(event.target.closest?.('[data-timeline-hint]')){hideHoverTip();return;}
 const target=event.target.closest?.('[title],[data-hover-tip]');
 if(target?.hasAttribute('title')){
  target.dataset.hoverTip=target.getAttribute('title');
  target.removeAttribute('title');
 }
 const message=target?.dataset.hoverTip;
 if(!message){hideHoverTip();return;}
 hoverPosition={x:event.clientX,y:event.clientY};
 if(target===hoverTarget&&message===hoverText){
  if(hoverTip&&!hoverTip.hidden)positionHoverTip();
  return;
 }
 hideHoverTip();
 hoverTarget=target;
 hoverText=message;
 hoverTimer=setTimeout(()=>{
  if(!target.isConnected)return;
  if(!hoverTip){
   hoverTip=document.createElement('div');
   hoverTip.className='hover-tip';
   hoverTip.setAttribute('role','tooltip');
   document.body.append(hoverTip);
  }
  hoverTip.textContent=message;
  hoverTip.hidden=false;
  positionHoverTip();
 },250);
});
document.addEventListener?.('pointerout',event=>{
 if(hoverTarget&&!(event.relatedTarget instanceof Node&&hoverTarget.contains(event.relatedTarget)))hideHoverTip();
});
document.addEventListener?.('pointerdown',hideHoverTip);
document.addEventListener?.('scroll',hideHoverTip,true);
document.addEventListener?.('keydown',event=>{if(event.key==='Escape')hideHoverTip();});
let heatLibraryRequest;
function drawHeat(circles){
 if(typeof L.heatLayer==='function'){
  heatLayer=L.heatLayer(circles,{radius:28,blur:22,maxZoom:16,minOpacity:.25}).addTo(map);
  return;
 }
 if(heatLibraryRequest)return;
 const script=document.createElement('script');
 script.src='vendor/leaflet-heat.js';
 heatLibraryRequest=new Promise((resolve,reject)=>{
  script.onload=()=>typeof L.heatLayer==='function'?resolve():reject(Error('热力图组件不可用'));
  script.onerror=reject;
 });
 heatLibraryRequest.then(()=>{
  heatLibraryRequest=null;
  if(mapLevel()==='place'&&placeLayerOptions.heatmap)draw();
 }).catch(()=>{
  heatLibraryRequest=null;
  script.remove();
  if(mapLevel()==='place'&&placeLayerOptions.heatmap)$('mapnotice').textContent='热力图加载失败，可重新开启重试';
 });
 document.head.append(script);
}
const placeMarkers=new Map();
let clusteredPlaces;
const placeTypeIcons={
 food:'activity-food',fun:'activity-ticket',art:'activity-building',shop:'activity-shopping',
 out:'activity-compass',sport:'activity-run',trans:'activity-travel',stay:'lodging',edu:'learning',home:'home',
};
const placeLabelIcons={
 电影院:'activity-film',电影:'activity-film',剧场:'activity-stage',桌游:'activity-dice',电玩:'activity-gamepad',
 公园:'activity-compass',博物馆:'activity-building',美术馆:'activity-picture',游泳:'activity-wave',
 车站:'station',机场:'activity-travel',
};
function placeMarkerGlyph(name){
 const row=baseCoords.get(normalizePlace(name));
 const label=splitLabels(row?.labels).find(value=>Object.hasOwn(placeLabelIcons,value));
 if(label)return placeLabelIcons[label];
 return Object.hasOwn(placeTypeIcons,row?.type)?placeTypeIcons[row.type]:'place';
}
function placeClusterIcon(cluster){
 const count=cluster.getChildCount();
 const size=count>=100?44:count>=10?38:32;
 return L.divIcon({className:'place-cluster',iconSize:[size,size],html:'<span aria-label="'+count+' 个地点">'+count+'</span>'});
}
const placeClusterOptions={maxClusterRadius:45,showCoverageOnHover:false,zoomToBoundsOnClick:false,spiderfyOnMaxZoom:false,iconCreateFunction:placeClusterIcon};
function visitClusters(options){
 const group=L.markerClusterGroup(options);
 group.on('clusterclick',event=>{
  const cluster=event.layer,original=event.originalEvent;
  stopVisitEvent(original);
  if(original&&isMapTouch(original)&&touchPreview?.layer!==cluster){
   const members=cluster.getAllChildMarkers().map(marker=>markerNames.get(marker)).filter(Boolean);
   const remaining=members.length-8;
   touchPreview={layer:cluster};
   showMapHint(mapPointHint,$('map'),original,[cluster.getChildCount()+' 个地点 · 再点展开',...members.slice(0,8),
    remaining>0?'另有 '+remaining+' 个地点':''].filter(Boolean).join('\n'));
   return;
  }
  clearTouchPreview();
  if(map.getZoom()>=map.getMaxZoom())cluster.spiderfy();
  else cluster.zoomToBounds();
 });
 return group;
}
function placeVisitIcon(glyph,precision='exact'){
 return L.divIcon({className:'visit-marker '+(precision==='exact'?'exact':'approx'),
  html:'<span class="visit-marker-face">'+entityIcon(glyph)+'</span>',iconSize:[28,28],iconAnchor:[14,14]});
}
function updatePlaceMarkerSize(){
 const zoom=map.getZoom();
 $('map').dataset.markerSize=typeof zoom!=='number'?'standard':zoom<=7?'wide':zoom>12?'detail':'standard';
 // At Shanghai's latitude, 100 CSS pixels spans under 500 metres from zoom 15.
 $('map').dataset.shanghaiDetail=String(typeof zoom==='number'&&zoom>=15);
}
map.on('zoomend',updatePlaceMarkerSize);
updatePlaceMarkerSize();
function drawPlaceMarkers(heat){
 const {aggregate}=placeLayerOptions;
 const overlap=aggregate&&placeMarkers.size
  ?points.reduce((count,point)=>count+Number(placeMarkers.has(point.regionKey)),0):0;
 const largeChange=aggregate&&placeMarkers.size&&
  points.length+placeMarkers.size-2*overlap>Math.max(100,Math.min(points.length,placeMarkers.size)/2);
 if(!markerLayer||aggregate!==clusteredPlaces||largeChange){
  // Bulk range changes are cheaper to cluster off the map.
  if(markerLayer)map.removeLayer(markerLayer);
  markerLayer=aggregate?visitClusters(placeClusterOptions):L.layerGroup();
  placeMarkers.clear();
  clusteredPlaces=aggregate;
 }
 const gcj=Boolean(activePlaceBasemap?.gcj02);
 const visible=new Set(), additions=[], removals=[], circles=[];
 for(const point of points){
  if(!validCoord(point))continue;
  const key=point.regionKey;
  let record=placeMarkers.get(key);
  const coord=record?.gcj===gcj&&record.point.lat===point.lat&&record.point.lon===point.lon
   ?record.coord:displayPoint(point.lat,point.lon);
  const glyph=placeMarkerGlyph(point.name);
  if(!record){
   const marker=L.marker(coord,{icon:placeVisitIcon(glyph,point.precision)});
   markerNames.set(marker,point.name);
   record={marker,point};
   record.updateTooltip=bindMapVisit(marker,point.name+' · '+point.count+' 次',()=>setMapFilter(record.point),()=>record.point);
   placeMarkers.set(key,record);
   additions.push(marker);
  }else{
   if(coord[0]!==record.coord[0]||coord[1]!==record.coord[1])record.marker.setLatLng(coord);
   if(glyph!==record.glyph||point.precision!==record.point.precision)record.marker.setIcon(placeVisitIcon(glyph,point.precision));
   if(point.count!==record.point.count)record.updateTooltip(point.name+' · '+point.count+' 次');
  }
  Object.assign(record,{point,coord,glyph,gcj});
  visible.add(key);
  if(heat)circles.push([...coord,Math.min(1,Math.log2(point.count+1)/5)]);
 }
 for(const [key,record] of placeMarkers){
  if(visible.has(key))continue;
  removals.push(record.marker);
  placeMarkers.delete(key);
 }
 if(aggregate){
  if(removals.length)markerLayer.removeLayers(removals);
  if(additions.length)markerLayer.addLayers(additions);
 }else{
  for(const marker of removals)markerLayer.removeLayer(marker);
  for(const marker of additions)markerLayer.addLayer(marker);
 }
 if(heat)drawHeat(circles);
 if(!map.hasLayer(markerLayer))markerLayer.addTo(map);
}
function draw(){if($('map-body').hidden)return;clearTouchPreview();shanghaiLayerControl.hidden=mapLevel()!=='shanghai';
 domesticLayerControl.hidden=!isDomesticLevel(mapLevel());
 domesticLayerControl.querySelector('summary').textContent=domesticLevel==='city'?'图层 · 城市':'图层 · 省份';
 for(const radio of domesticLayerControl.querySelectorAll('input[type="radio"]'))radio.checked=radio.value===domesticLevel;
 for(const input of domesticLayerControl.querySelectorAll('input[type="checkbox"]'))input.closest('label').hidden=mapLevel()!=='city';
 placeToggles.hidden=mapLevel()!=='place';
 if(mapLevel()!=='place'){drawOverview();return;}
 map.options.zoomSnap=1;
 map.setMinZoom(0);
 map.setMaxZoom(18);
 overviewLevel='';
 clearOverview();
 if(!tiles||!map.hasLayer(tiles)||activePlaceBasemap!==preferredPlaceBasemap()||activePlaceNightMode!==nightMode)setProvider(false);
 $('provider').disabled=false;
 $('provider').style.display='';
 if(heatLayer)map.removeLayer(heatLayer);
 drawPlaceMarkers(placeLayerOptions.heatmap);
}
let restoreSettingsAfterPick=false;
function finishPlacePick(latlng){
 if(!pickMode)return;
 pickMode=false;
 $('map-pick').hidden=true;
 if(latlng){
  const {lat,lng}=latlng,form=$('editform');
  const [latitude,longitude]=activePlaceBasemap?.gcj02&&isMainland(lat,lng)?gcjToWgs(lat,lng):[lat,lng];
  form.elements.lat.value=latitude.toFixed(6);
  form.elements.lon.value=longitude.toFixed(6);
  form.elements.datum.value='wgs84';
  fillAddressRegions();
 }
 if(restoreSettingsAfterPick)settingsDrawer(true,false);
 $('editor').showModal();
 (latlng?$('saveplace'):$('pickpoint')).focus?.({preventScroll:true});
}
map.on('click',event=>{clearTouchPreview();finishPlacePick(event.latlng);});
$('cancel-map-pick').onclick=()=>finishPlacePick();
$('pickpoint').onclick=async()=>{
 const editor=$('editor'),button=$('pickpoint');
 button.disabled=true;
 try{
  $('level').value='place';
  if($('map-body').hidden)await setSectionCollapsed('map',false);
  else await loadMainMap();
 }finally{button.disabled=false;}
 if(!editor.open||$('map-body').hidden||mapLevel()!=='place')return;
 restoreSettingsAfterPick=settingsOpen;
 if(settingsOpen)settingsDrawer(false,false);
 if(rankDrawerOpen&&overlayDrawers?.matches)drawer(false,false);
 pickMode=true;
 editor.close();
 $('map-pick').hidden=false;
 $('map').focus?.({preventScroll:true});
 $('map').scrollIntoView?.({block:'center'});
};
$('reset').onclick=()=>{if(mapLevel()==='shanghai')fitOverview();else renderMapResults(true);};
$('level').onchange=()=>{
 if(pickMode)finishPlacePick();
 return loadMainMap();
};
$('exclude').onchange=refresh;
function previewSearch(event){if(!event?.isComposing)refresh({deferPanels:true});}
$('search').oninput=$('search').oncompositionend=$('searchscope').onchange=previewSearch;
$('searchform').onsubmit=event=>{
 event.preventDefault();
 if(event.isComposing)return;
 const value=$('search').value.trim();
 if(!value)return;
 const criterion=searchEventCriterion(value,rangeCache?.events||[]);
 if(!activeCriteria.some(item=>item.id===criterion.id))activeCriteria.push(criterion);
 $('search').value='';
 refresh();
 fitPoints();
};
function flashFilterTarget(target){
 if(!target)return;
 target.classList.add('filter-recent');
 setTimeout(()=>target.classList.remove('filter-recent'),950);
}
function revealFilterChips(chips){
 if(!chips.length)return;
 const row=$('filter-summary'),chip=chips.at(-1);
 const bounds=row.getBoundingClientRect(),target=chip.getBoundingClientRect();
 const left=Math.min(0,target.left-bounds.left-4),right=Math.max(0,target.right-bounds.right+4);
 const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 if(left||right)row.scrollBy?.({left:left||right,behavior:reduced?'instant':'smooth'});
 for(const target of chips)flashFilterTarget(target);
}
$('more').onclick=()=>{
 const list=$('eventlist-body'),winTop=window.scrollY,listTop=list.scrollTop;
 limit+=50;
 renderEvents();
 const restore=()=>{
  list.scrollTop=listTop;
  if(window.scrollY!==winTop)window.scrollTo({top:winTop,behavior:'instant'});
 };
 restore();
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(restore);
};
$('unselect').onclick=()=>{
 activeCriteria=activeCriteria.filter(c=>c.kind==='time');
 const search=$('search');
 search.value='';
 if(document.activeElement===search)$('unselect').focus?.({preventScroll:true});
 refresh();
};
function slideView(panel,offset,previous){
 previous?.cancel();
 if(!panel?.animate||panel.hidden||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const duration=parseFloat(getComputedStyle(panel).getPropertyValue('--motion-panel'));
 return panel.animate([
  {transform:'translateX('+offset+'px)',opacity:.78},{transform:'translateX(0)',opacity:1},
 ],{duration,easing:'ease-out'});
}
function setupSlidingTabs(controls,onSelect){
 const buttons=[...controls];
 const nav=buttons[0]?.parentElement;
 nav?.style.setProperty('--tab-count',String(buttons.length));
 const indicate=index=>nav?.style.setProperty('--active-tab',String(index));
 let activeIndex=Math.max(0,buttons.findIndex(button=>button.classList.contains?.('active')));
 let animation;
 buttons.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===activeIndex)));
 indicate(activeIndex);
 buttons.forEach((button,index)=>button.onclick=()=>{
  for(const item of buttons)toggleTimelineButton(item,item===button);
  indicate(index);
  const panel=onSelect(button,index);
  if(index!==activeIndex)animation=slideView(panel,Math.sign(index-activeIndex)*10,animation);
  activeIndex=index;
 });
}
setupSlidingTabs(document.querySelectorAll('[data-panel]'),button=>{
 tab=button.dataset.tab;
 renderRank();
 return $('drawer').querySelector('[data-content="rank"]');
});
setupSlidingTabs(document.querySelectorAll('[data-settings-panel]'),button=>{
 activePanel=button.dataset.settingsPanel;
 const panels=[...$('settings-drawer').querySelectorAll('[data-content]')];
 for(const panel of panels)panel.hidden=panel.dataset.content!==activePanel;
 if(activePanel==='data')renderPlaces();
 return panels.find(panel=>!panel.hidden);
});
try{
 const pref=JSON.parse(localStorage.getItem('atlas-event-columns')||'{}');
 for(const key of Object.keys(eventColumns))eventColumns[key]=pref[key]!==false;
}catch{}
for(const [id,key] of [['showplaces','places'],['showpeople','people']]){
 const button=$(id);
 button.setAttribute('aria-pressed',String(eventColumns[key]));
 button.onclick=()=>{
  eventColumns[key]=!eventColumns[key];
  button.setAttribute('aria-pressed',String(eventColumns[key]));
  try{localStorage.setItem('atlas-event-columns',JSON.stringify(eventColumns));}catch{}
  renderEvents();
 };
}
const showSearchButton=$('showsearch');
try{searchOpen=localStorage.getItem('atlas-event-search')==='1';}catch{}
function applySearchVisibility(){
 const collapsed=Boolean(collapsedSections.eventlist);
 const visible=!collapsed&&(searchOpen||activeCriteria.length>0);
 $('event-filters').hidden=!visible;
 const button=$('showsearch');
 if(button)button.setAttribute('aria-pressed',String(searchOpen));
}
showSearchButton.onclick=()=>{
 searchOpen=!searchOpen;
 try{localStorage.setItem('atlas-event-search',searchOpen?'1':'0');}catch{}
 applySearchVisibility();
 if(searchOpen)$('search').focus?.({preventScroll:true});
};
applySearchVisibility();


function setupReference(){
 baseCoords=placeIndex(reference.places,normalizePlace);
 setPlaceResolver(name=>baseCoords.get(normalizePlace(name))?.location||name);
 cache.clear();
 rangeCache=null;
 timelineKey='';
 activityCache=new WeakMap();
 $('referenceinfo').textContent=reference.places.length+' 条';
}
async function readConfigFiles(){const response=await fetch('api/config',{cache:'no-store'});await requireSourceResponse(response);const data=await response.json();rules=data;configVersion=data.version;}
let blacklistLimit=managementPageSize;
function renderBlacklist(){const all=rules.blacklist||[],type=$('blacklist-type').value||'all',q=$('blacklist-search').value.toLowerCase();$('blacklist-summary').textContent=all.length+' 条';if(!$('rule-list-details').open)return;const visible=all.map((r,i)=>({r,i})).filter(({r})=>(type==='all'||r.type===type)&&(!q||[r.value,r.reason,r.type].join(' ').toLowerCase().includes(q)));$('blacklist-more').hidden=visible.length<=blacklistLimit;
 $('blacklist-rows').innerHTML=visible.slice(0,blacklistLimit).map(({r,i})=>'<div class="blacklist-row '+(r.enabled==='0'?'off':'')+'"><label class="check"><input type="checkbox" data-rule-toggle="'+i+'" '+(r.enabled!=='0'?'checked':'')+(blacklistBusy||mobileSource?' disabled':'')+' aria-label="启用此规则"><span class="rule-type">'+(r.type==='event'?'事件':'地点')+'</span></label><div class="rule-body"><b>'+E(r.value)+'</b><small>'+({contains:'包含关键词',exact:'完整名称',uid:'事件 UID'}[r.match_type]||r.match_type)+'</small></div><div class="rule-actions"><button data-rule-edit="'+i+'" '+(blacklistBusy||mobileSource?'disabled':'')+' title="编辑规则" aria-label="编辑规则">'+entityIcon('edit')+'</button><button data-rule-delete="'+i+'" '+(blacklistBusy||mobileSource?'disabled':'')+' title="删除规则" aria-label="删除规则">'+entityIcon('trash')+'</button></div></div>').join('')||'<div class="empty">没有匹配规则</div>';$('blacklist-rows').querySelectorAll('[data-rule-toggle]').forEach(el=>el.onchange=async()=>{const rows=structuredClone(rules.blacklist);rows[+el.dataset.ruleToggle].enabled=el.checked?'1':'0';await persistBlacklist(rows);});$('blacklist-rows').querySelectorAll('[data-rule-edit]').forEach(el=>el.onclick=()=>editBlacklist(+el.dataset.ruleEdit));$('blacklist-rows').querySelectorAll('[data-rule-delete]').forEach(el=>el.onclick=async()=>{const rows=rules.blacklist.filter((r,i)=>i!==+el.dataset.ruleDelete);await persistBlacklist(rows);});}
async function persistBlacklist(rows,version=configVersion){if(blacklistBusy)return false;blacklistBusy=true;$('blacklist-error').textContent='';renderBlacklist();try{const response=await fetch('api/config',{method:'POST',headers:{'Content-Type':'application/json','X-Atlas-Write':'1'},body:JSON.stringify({version,blacklist:rows})});const d=await response.json();if(!response.ok)throw Error(d.error||'黑名单保存失败');rules=d;configVersion=d.version;timelineKey='';refresh();reportSource('blacklist');updateDataTimes(['blacklist']);return true;}catch(e){$('blacklist-error').textContent=e.message;return false;}finally{blacklistBusy=false;renderBlacklist();}}
function editBlacklist(index=-1){blacklistEditing=index;blacklistEditVersion=configVersion;const r=rules.blacklist?.[index]||{type:$('blacklist-type').value==='place'?'place':'event',enabled:'1',match_type:'contains',value:'',reason:''};const f=$('blacklist-form');for(const k of ['type','match_type','value','reason'])f.elements[k].value=r[k]||'';f.elements.enabled.checked=r.enabled!=='0';$('blacklist-editor-title').textContent=index<0?'新增规则':'编辑规则';$('blacklist-form-error').textContent='';$('blacklist-editor').showModal();}
$('blacklist-form').onsubmit=async e=>{e.preventDefault();const f=e.target;const r={type:f.elements.type.value,enabled:f.elements.enabled.checked?'1':'0',match_type:f.elements.match_type.value,value:f.elements.value.value,reason:f.elements.reason.value};if(r.type==='place'&&r.match_type==='uid'){$('blacklist-form-error').textContent='UID 仅适用于事件';return;}$('save-blacklist').disabled=true;try{const rows=structuredClone(rules.blacklist||[]);if(blacklistEditing<0)rows.push(r);else rows[blacklistEditing]=r;if(await persistBlacklist(rows,blacklistEditVersion))$('blacklist-editor').close();else $('blacklist-form-error').textContent=$('blacklist-error').textContent;}finally{$('save-blacklist').disabled=false;}};
$('cancel-blacklist').onclick=()=>$('blacklist-editor').close();$('add-blacklist').onclick=()=>editBlacklist();$('blacklist-type').onchange=$('blacklist-search').oninput=()=>{blacklistLimit=managementPageSize;renderBlacklist();};
$('blacklist-more').onclick=()=>{blacklistLimit+=managementPageSize;renderBlacklist();};
function ensureTimelineYears(){
 if(!timelineYearsDirty)return;
 let min=Infinity,max=new Date().getFullYear();
 const splitTrips=$('split-trip-days').checked;
 for(const event of source){
  const year=event.startDate?.toJSDate().getFullYear();
  if(Number.isFinite(year)){
   min=Math.min(min,year);
   max=Math.max(max,year);
  }
  if(splitTrips&&isTrip({title:event.summary})){
   try{
    const end=event.endDate?.toJSDate();
    const last=new Date(+end-1).getFullYear();
    if(last>max)max=last;
   }catch{}
  }
 }
 yearMin=Number.isFinite(min)?min:max;
 yearMax=max;
 timelineYearsDirty=false;
}
function timelineMonthBounds(){
 const byTripDays=$('split-trip-days').checked;
 let first=Infinity,last=-Infinity;
 for(const event of timelineEvents){
  const start=event.start;
  first=Math.min(first,start.getFullYear()*12+start.getMonth());
  const end=byTripDays&&isTrip(event)&&event.end>start?new Date(+event.end-1):start;
  last=Math.max(last,end.getFullYear()*12+end.getMonth());
 }
 return [Number.isFinite(first)?first:yearMin*12,Number.isFinite(last)?last:yearMax*12+11];
}
for(const id of countOptionIds)$(id).onchange=()=>{
 try{localStorage.setItem('atlas-count-options',JSON.stringify(Object.fromEntries(countOptionIds.map(id=>[id,$(id).checked]))));}catch{}
 if(!source.length)return;
 if(id==='split-trip-days')timelineYearsDirty=true;
 refresh({timeline:id!=='merge-same-day'});
};
function ensureTimeline(){
 ensureTimelineYears();
 const recurring=$('recurring').checked,exclude=$('exclude').checked;
 const key=JSON.stringify([source.length,yearMin,yearMax,recurring,exclude,rules,csvVersion]);
 if(key===timelineKey)return;
 timelineEvents=applyRules(expand(source,new Date(yearMin,0,1),new Date(yearMax,11,31,23,59,59,999),recurring).events,rules,exclude,new Set()).events;
 timelineKey=key;
}
function heightPreference(id,{min,max,fallback,apply}){
 const input=$(id),label=$(id+'-label'),handle=$(id+'-handle'),key='atlas-'+id;
 handle.setAttribute('aria-valuemin',String(min));
 handle.setAttribute('aria-valuemax',String(max));
 let stored=Number(localStorage.getItem(key));
 if(!Number.isFinite(stored)||stored<min||stored>max)stored=0;
 const update=(value,customized)=>{
  input.value=String(value);
  label.textContent=value+' px';
  handle.setAttribute('aria-valuenow',String(value));
  apply(value,customized);
 };
 update(stored||fallback(),Boolean(stored));
 input.oninput=()=>update(Number(input.value),true);
 input.onchange=()=>{
  stored=Number(input.value);
  localStorage.setItem(key,String(stored));
 };
 setupPanelHeightHandle(handle,input);
 return ()=>{if(!stored)update(fallback(),false);};
}
function setupPanelHeightHandle(handle,input){
 let drag;
 const setValue=value=>{
  const previous=input.value;
  input.value=String(value);
  if(input.value===previous)return false;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  return true;
 };
 const save=()=>input.dispatchEvent(new Event('change',{bubbles:true}));
 handle.addEventListener('pointerdown',event=>{
  if(drag||!event.isPrimary||event.button!==0)return;
  drag={id:event.pointerId,y:event.clientY,height:Number(input.value),changed:false};
  handle.focus({preventScroll:true});
  handle.setPointerCapture(event.pointerId);
  document.body.classList.add('height-dragging');
  event.preventDefault();
 });
 globalThis.addEventListener?.('pointermove',event=>{
  if(event.pointerId!==drag?.id)return;
  if(setValue(drag.height+event.clientY-drag.y))drag.changed=true;
 });
 const stop=event=>{
  if(event.pointerId!==drag?.id)return;
  if(drag.changed)save();
  drag=null;
  document.body.classList.remove('height-dragging');
 };
 globalThis.addEventListener?.('pointerup',stop);
 globalThis.addEventListener?.('pointercancel',stop);
 handle.addEventListener('keydown',event=>{
  if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
  event.preventDefault();
  const step=Number(input.step);
  if(setValue(Number(input.value)+(event.key==='ArrowDown'?step:-step)))save();
 });
}
let chartHeight;
heightPreference('timeline-height',{
 min:110,max:230,fallback:()=>150,
 apply(value){
  chartHeight=value;
  document.body.style.setProperty('--timeline-chart-height',value+'px');
 },
});
const chartHeightInput=$('timeline-height'),changeChartHeight=chartHeightInput.oninput;
chartHeightInput.oninput=()=>{
 changeChartHeight();
 if(focusView())renderFocusChart();
 else renderOverviewChart();
};
function defaultMapHeight(){
 if(typeof matchMedia!=='function')return 360;
 const viewport=window.innerHeight;
 const responsive=matchMedia('(max-width:650px)').matches?Math.max(170,viewport*.32):
  matchMedia('(max-width:1100px),(max-height:760px)').matches?Math.max(200,viewport*.4):Math.max(300,viewport*.58);
 return Math.max(170,Math.min(800,Math.round(responsive/10)*10));
}
const syncMapHeight=heightPreference('map-height',{
 min:170,max:800,fallback:defaultMapHeight,
 apply(value,customized){
  document.body.style.setProperty('--map-height',customized?value+'px':'');
  if(!observesMapSize&&!$('map-body').hidden)map.invalidateSize({animate:false});
 },
});
globalThis.addEventListener?.('resize',syncMapHeight,{passive:true});
function timelineHintRows(total,matched,scoped){
 return [
  ['hit','筛选命中',matched],
  ['dates','日期条件',scoped],
  ['total','总数',total],
 ].filter(([, ,count])=>count!==null);
}
function timelineHintAttributes(label,total,matched,scoped){
 const description=timelineHintRows(total,matched,scoped).map(([,name,count])=>name+' '+count+' 条').join('，');
 return 'data-timeline-hint="'+E(label)+'" data-hint-hit="'+(matched??'')+'" data-hint-dates="'+(scoped??'')
  +'" aria-label="'+E(label+'，'+description)+'"';
}
function timelineBar({total,inRange,scoped,matched,peak,label,shortLabel}){
 // The filter chart reserves room for labels that can move above the tallest bar.
 const plot=chartHeight-(label?46:54);
 const range=barHeights(total,inRange,peak,plot),dates=barHeights(total,scoped??0,peak,plot),hit=barHeights(total,matched??0,peak,plot);
 const distinctDate=scoped!==total&&scoped!==matched;
 const layout=timelineCountLayout(range.total,distinctDate?dates.matched:0,hit.matched);
 const count=(value,className,position)=>position?'<span class="bar-number '+className+(position.inside?' inside':'')
  +'" style="--count-digits:'+String(value).length+';bottom:'+position.bottom+'px" aria-hidden="true">'+value+'</span>':'';
 return '<span class="bar-stack" style="height:'+range.total+'px;--range-height:'+range.matched+'px;--scoped-height:'+dates.matched+'px;--matched-height:'+hit.matched+'px">'
  +'<i class="bar-original"></i><i class="bar-range"></i>'+(scoped===null?'':'<i class="bar-scoped"></i>')+(matched===null?'':'<i class="bar-matched"></i>')
  +(total?count(total,'barcount',layout.total)+count(scoped,'bar-date-count',layout.dated)+count(matched,'bar-match-count',layout.hit):'')
  +'</span>'+(label?'<span class="bar-label"><span class="year-full">'+label+'</span><span class="year-short" aria-hidden="true">'+shortLabel+'</span></span>':'');
}
const monthIndex=date=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
const monthLabel=index=>Math.floor(index/12)+'-'+String(index%12+1).padStart(2,'0');
const overviewBars=$('yearbars');
const dayGrid=$('timeline-day-grid');
let focusedOverviewDay='';
let overviewBounds;
let monthlyOverview;
function renderDailyOverview(){
 const lastYear=timelineEvents.reduce((last,event)=>
  Math.max(last,(event.end>event.start?new Date(+event.end-1):event.start).getFullYear()),yearMax);
 const days=new Map();
 const from=new Date(yearMin,0,1),to=new Date(lastYear,11,31,23,59,59,999);
 function record(day,field){
  const date=dateInputValue(day);
  if(!days.has(date))days.set(date,{total:0,inRange:0,scoped:0,matched:0});
  days.get(date)[field]++;
 }
 function count(records,field,start=from,finish=to){
  if(start>finish)return;
  for(const event of records)for(const row of eventListDays(event,start,finish))record(row.day,field);
 }
 const {events,scoped,matched}=filteredView;
 const rangeStart=new Date(Math.max(+from,+filteredView.from)),rangeEnd=new Date(Math.min(+to,+filteredView.to));
 count(timelineEvents,'total');
 count(events,'inRange',rangeStart,rangeEnd);
 if(scoped)count(scoped,'scoped',rangeStart,rangeEnd);
 if(matched)for(const row of eventRows)if(row.day>=from&&row.day<=to)record(row.day,'matched');
 const range=selectedRange;
 const grid=dayGrid;
 const restoreFocus=grid.contains?.(document.activeElement);
 if(hintOwner&&grid.contains?.(hintOwner))hideFloatingHint();
 const firstDay=dateInputValue(from),lastDay=dateInputValue(to);
 const preferredDay=focusedOverviewDay||dateInputValue(new Date());
 focusedOverviewDay=preferredDay<firstDay?firstDay:preferredDay>lastDay?lastDay:preferredDay;
 const atLatest=!grid.childElementCount||grid.scrollLeft>=grid.scrollWidth-grid.clientWidth-1;
 const cell=date=>{
  const {total=0,inRange=0,scoped:dateCount=0,matched:matchCount=0}=days.get(date)||{};
  const level=matchCount?'match':dateCount?'scope':inRange?(scoped?'range-dim':'range'):'base';
  const strength=Math.min(matchCount||dateCount||inRange||total,4);
  const counts=timelineHintAttributes(date.replaceAll('-','/'),total,matched?matchCount:null,scoped?dateCount:null);
  return '<span class="timeline-day-cell" data-day="'+date+'" data-layer="'+level+'" data-strength="'+strength
   +'" data-total="'+total+'" tabindex="'+(date===focusedOverviewDay?'0':'-1')
   +'" role="img" '+counts+'></span>';
 };
 grid.innerHTML=Array.from({length:lastYear-yearMin+1},(_,index)=>{
  const year=yearMin+index;
  const selected=year>=Number(range[0].slice(0,4))&&year<=Number(range[1].slice(0,4));
  return '<section class="timeline-heat-year" data-heat-year="'+year+'" aria-label="'+year+'年">'
   +'<div class="timeline-heat-months">'+heatmapMonths(year).map(({month,days:calendarDays})=>
    '<div class="timeline-heat-month" data-heat-month="'+month+'">'+calendarDays.map(cell).join('')+'</div>'
   ).join('')+'</div>'
   +'<h3'+(selected?' class="selected-year"':'')+'>'+year+'</h3></section>';
 }).join('');
 if(restoreFocus)grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
 else if(atLatest)grid.scrollLeft=grid.scrollWidth;
}
function renderOverviewChart(){
 if(collapsedSections.timeline||focusView()||!filteredView)return;
 ensureTimeline();
 const daily=overviewUnit==='day';
 $('timeline-overview-scroll').hidden=daily;
 $('timeline-day-chart').hidden=!daily;
 if(daily){
  renderDailyOverview();
  return;
 }
 const monthBounds=timelineMonthBounds();
 const min=Math.floor(monthBounds[0]/12)*12;
 const max=Math.floor(monthBounds[1]/12)*12+11;
 overviewBounds=[min,max];
 const [a,b]=selectedRange.map(monthIndex);
 const periods=periodCounts(timelineEvents,true,min,max);
 addMatches(periods,filteredView.events,true,min,'inRange');
 const hasDates=Boolean(filteredView.scoped);
 if(hasDates)addMatches(periods,filteredView.scoped,true,min,'scoped');
 const hasMatches=Boolean(filteredView.matched);
 if(hasMatches)addMatches(periods,filteredView.matched,true,min);
 const peak=Math.max(1,...periods.map(p=>p.total));
 const totals=periodCounts(timelineEvents,false,Math.floor(min/12),Math.floor(max/12));
 monthlyOverview={totals:new Map(totals.map(row=>[row.index,row.total])),peak:Math.max(0,...totals.map(row=>row.total))};
 if(hintOwner&&overviewBars.contains?.(hintOwner))hideFloatingHint();
 overviewBars.innerHTML=periods.map(({index,total,inRange=0,scoped=0,matched})=>{
  const date=monthLabel(index);
  const hit=hasMatches?matched:null;
  const selected=index>=a&&index<=b;
  const dates=hasDates?scoped:null;
  const counts=timelineHintAttributes(date,total,hit,dates);
  return '<div tabindex="0" role="img" class="yearbar '+(selected?'selected ':'')+(index>min&&index%12===0?'year-start':'')
   +'" data-period="'+index+'" data-total="'+total+'" data-matched="'+(hit??0)+'" '+counts+'>'
   +timelineBar({total,inRange,scoped:dates,matched:hit,peak})+'</div>';
 }).join('');
 fitOverviewChart();
}
function fitOverviewChart(){
 if(overviewUnit==='day')return;
 // Leave one pixel inside the clipping edge, including at fractional split-pane widths.
 const width=overviewBars.getBoundingClientRect().width-1;
 if(width<=0||!overviewBounds)return;
 const [min,max]=overviewBounds;
 const track=$('timeline-track');
 const {columnWidth,yearGap,groups}=monthlyColumns(width,min,max);
 track.style.setProperty('--month-width',columnWidth+'px');
 track.style.setProperty('--count-column',String(columnWidth));
 track.style.setProperty('--month-year-gap',yearGap+'px');
 track.classList.toggle('readable-counts',columnWidth>=18);
 const [a,b]=selectedRange.map(monthIndex);
 const annualPlotHeight=overviewBars.clientHeight-16;
 $('timeline-year-bands').innerHTML=groups.map(({year,left,width:span})=>{
  const total=monthlyOverview.totals.get(year)||0;
  const height=barHeights(total,total,monthlyOverview.peak,annualPlotHeight).total;
  return '<div class="timeline-year-band" data-year-total="'+total+'" style="left:'+left+'px;width:'+span+'px;height:'+height
   +'px"><span class="timeline-year-count">'+total+'</span></div>';
 }).join('');
 $('timeline-month-axis').innerHTML=groups.map(({year,start,end,left,width:span})=>{
  const total=monthlyOverview.totals.get(year)||0;
  const selected=a<end&&b>=start;
  const label=span>=38?year:'&#39;'+String(year).slice(-2);
  return '<span data-axis-year="'+year+'" data-year-total="'+total+'" class="'+(selected?'selected-year':'')
   +'" title="'+year+'年 · '+total+' 条事件" style="left:'+(left+span/2)+'px;width:'+span+'px">'+label+'</span>';
 }).join('');
}
if(typeof ResizeObserver==='function')new ResizeObserver(fitOverviewChart).observe(overviewBars);
function setTimeRange(start,end){
 selectedRange=[start,end];
 refresh();
}
function setTimeMode(mode){
 if(hintOwner?.dataset.timelineHint)hideFloatingHint();
 timeMode=mode;
 const focus=focusView();
 $('timeline-chart').hidden=focus;
 $('timeline-focus').hidden=!focus;
 $('overview-tools').hidden=focus;
 $('focus-tools').hidden=!focus;
 toggleTimelineButton($('timeline-mode-toggle'),focus);
 $('timeline-mode-label').textContent=focus?'筛选':'总览';
 $('timeline-mode-short').textContent=focus?'筛':'总';
 refresh();
 scheduleSectionTools();
}
$('timeline-mode-toggle').onclick=()=>setTimeMode(focusView()?'overview':'focus');
setupSlidingTabs([$('timeline-overview-month'),$('timeline-overview-day')],(_,index)=>{
 const unit=index===1?'day':'month';
 if(overviewUnit===unit)return;
 if(hintOwner?.dataset.timelineHint)hideFloatingHint();
 overviewUnit=unit;
 renderOverviewChart();
 return $(unit==='day'?'timeline-day-chart':'timeline-overview-scroll');
});
$('timeline-recent').onclick=()=>{
 if(!source.length)return;
 fillRangeFields(recentTimeRange());
};
$('timeline-all').onclick=()=>{
 if(!source.length)return;
 ensureTimeline();
 if(!timelineEvents.length)return;
 let first=Infinity,last=-Infinity;
 for(const event of timelineEvents){
  first=Math.min(first,+event.start);
  last=Math.max(last,event.end>event.start?+event.end-1:+event.start);
 }
 fillRangeFields([dateInputValue(new Date(first)),dateInputValue(new Date(Math.max(last,Date.now())))]);
};
let sectionLayoutPending=false;
function setSectionTitle(id,text){
 const element=$(id);
 if(element.textContent===text)return;
 element.textContent=text;
 scheduleSectionTools();
}
function scheduleSectionTools(){
 if(typeof requestAnimationFrame!=='function'){
  fitSectionTools();
  return;
 }
 if(sectionLayoutPending)return;
 sectionLayoutPending=true;
 requestAnimationFrame(()=>{
  sectionLayoutPending=false;
  fitSectionTools();
 });
}
const eventPanel=document.querySelector('.home-panels > .events');
function fitSectionTools(){
 if(eventPanel){
  eventPanel.parentElement.classList.toggle('compact-paired-actions',
   eventPanel.clientWidth<=590||globalThis.innerWidth<=650);
 }
 for(const id of ['timeline-header','map-header']){
  const header=$(id),title=header.querySelector('.header-title'),tools=header.querySelector('.header-tools');
  if(!title||!tools||tools.hidden)continue;
  const style=getComputedStyle(header);
  const available=header.getBoundingClientRect().width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  const remaining=available-title.getBoundingClientRect().width-parseFloat(style.columnGap);
  if(id==='timeline-header'){
   header.classList.remove('tools-on-next-line');
   header.classList.add('measuring-tools');
   delete header.dataset.toolSize;
   const fitsBesideTitle=tools.getBoundingClientRect().width<=remaining;
   if(!fitsBesideTitle&&tools.getBoundingClientRect().width>available){
    header.dataset.toolSize='icons';
    if(tools.getBoundingClientRect().width>available)header.dataset.toolSize='compact';
   }
   header.classList.remove('measuring-tools');
   header.classList.toggle('tools-on-next-line',!fitsBesideTitle);
  }else{
   header.classList.remove('compact-tools');
   header.classList.toggle('compact-tools',tools.getBoundingClientRect().width>remaining+.5);
  }
 }
}
if(typeof ResizeObserver==='function'){
 const widths=new Map();
 const observer=new ResizeObserver(entries=>{
  if(entries.every(entry=>widths.get(entry.target)===entry.contentRect.width))return;
  for(const {target,contentRect} of entries)widths.set(target,contentRect.width);
  scheduleSectionTools();
 });
 for(const id of ['timeline-header','map-header'])observer.observe($(id));
 if(eventPanel)observer.observe(eventPanel);
}

const floatingHint=$('floating-hint');
let hintOwner,hintLocked=false,hintTimer;
function hideFloatingHint(){
 clearTimeout(hintTimer);
 hintOwner?.removeAttribute?.('aria-describedby');
 hintOwner?.removeAttribute?.('data-timeline-peek');
 hintOwner=null;
 hintLocked=false;
 floatingHint.removeAttribute?.('data-timeline');
 floatingHint.removeAttribute?.('data-glide');
 floatingHint.hidden=true;
}
function showFloatingHint(owner,label,locked=false){
 hideFloatingHint();
 hintOwner=owner;
 hintLocked=locked;
 floatingHint.textContent=label;
 floatingHint.hidden=false;
 positionHint(floatingHint,owner.getBoundingClientRect(),{gap:locked?18:8});
 owner.setAttribute('aria-describedby','floating-hint');
}
function showTimelineHint(owner,locked=false,glide=false){
 const previous=hintOwner;
 const {timelineHint,total,hintHit,hintDates}=owner.dataset;
 const followsColumn=glide&&!floatingHint.hidden&&previous?.dataset.timelineHint&&previous.parentElement===owner.parentElement;
 if(followsColumn)previous.removeAttribute('data-timeline-peek');
 else hideFloatingHint();
 hintOwner=owner;
 hintLocked=locked;
 owner.setAttribute('data-timeline-peek','');
 floatingHint.setAttribute('data-timeline','');
 if(followsColumn)floatingHint.setAttribute('data-glide','');
 const rows=timelineHintRows(total,hintHit||null,hintDates||null);
 floatingHint.innerHTML='<strong class="timeline-hint-title">'+E(timelineHint)+'</strong>'+
  rows.map(([key,name,count])=>'<span class="timeline-hint-row" data-count="'+key+'"><span>'+name+
   '</span><b>'+E(count)+'</b></span>').join('');
 floatingHint.hidden=false;
 const anchor=owner.getBoundingClientRect();
 const stackTop=owner.querySelector('.bar-stack')?.getBoundingClientRect().top??anchor.top;
 positionHint(floatingHint,anchor,{sides:locked?['top','right','left','bottom']:['right','left','top','bottom'],
  gap:locked?18:8,sideTop:stackTop-8,glide:true});
}
function updateFilterHint(id,values){
 const indicator=$(id),description=values.join(' | ');
 if(hintOwner===indicator&&indicator.dataset.hint!==description)hideFloatingHint();
 indicator.dataset.hint=description;
 indicator.hidden=!description;
}
for(const indicator of [$('timeline-range-indicator'),$('event-filter-indicator'),...document.querySelectorAll('[data-help-id]')]){
 let touchGesture,longPressed=false;
 const clearTouch=()=>{clearTimeout(touchGesture?.timer);touchGesture=null;};
 const show=locked=>{
  const label=indicator.dataset.helpId?$(indicator.dataset.helpId).textContent:indicator.dataset.hint;
  if(label)showFloatingHint(indicator,label,locked);
 };
 indicator.addEventListener('focusin',()=>{if(indicator.matches(':focus-visible'))show(false);});
 indicator.onpointerenter=event=>{if(event.pointerType==='mouse')show(false);};
 indicator.onpointerleave=()=>{if(hintOwner===indicator&&!hintLocked)hideFloatingHint();};
 indicator.onblur=()=>{if(hintOwner===indicator)hideFloatingHint();};
 indicator.onpointerdown=event=>{
  clearTouch();
  longPressed=false;
  if(event.pointerType!=='touch')return;
  touchGesture={x:event.clientX,y:event.clientY,timer:setTimeout(()=>{
   longPressed=true;
   show(true);
  },430)};
 };
 indicator.onpointermove=event=>{
  if(touchGesture&&Math.hypot(event.clientX-touchGesture.x,event.clientY-touchGesture.y)>6)clearTouch();
 };
 indicator.onpointerup=clearTouch;
 indicator.onpointercancel=()=>{clearTouch();if(hintOwner===indicator)hideFloatingHint();};
 indicator.oncontextmenu=event=>{if(touchGesture||longPressed)event.preventDefault();};
 indicator.onclick=()=>{
  if(longPressed){longPressed=false;return;}
  if(hintOwner===indicator&&hintLocked)hideFloatingHint();
  else show(true);
 };
}
document.addEventListener?.('pointerdown',event=>{
 if(hintOwner&&!hintOwner.contains(event.target)&&statButtonAt(event.target)!==hintOwner)hideFloatingHint();
},true);
document.addEventListener?.('scroll',event=>{
 if(event.target===dayGrid&&hintOwner===document.activeElement&&hintOwner?.dataset.day){
  const {left,right}=hintOwner.getBoundingClientRect(),bounds=dayGrid.getBoundingClientRect();
  if(left>=bounds.left&&right<=bounds.right)showTimelineHint(hintOwner);
  else hideFloatingHint();
 }else hideFloatingHint();
},{capture:true,passive:true});
globalThis.addEventListener?.('resize',hideFloatingHint,{passive:true});
document.addEventListener?.('keydown',event=>{
 if(event.key==='Escape'&&hintOwner){
  hideFloatingHint();
  event.stopImmediatePropagation();
 }
},true);

function enableTimelineHold(chart){
 let gesture,handled;
 const stop=()=>{
  clearTimeout(gesture?.timer);
  gesture=null;
 };
 chart.addEventListener('pointerdown',event=>{
  stop();
  handled=null;
  if(event.pointerType!=='touch'||!event.isPrimary||!matchMedia('(orientation: portrait)').matches)return;
  const bar=event.target.closest('.yearbar');
  if(!bar)return;
  gesture={id:event.pointerId,x:event.clientX,y:event.clientY,timer:setTimeout(()=>{
   if(!bar.isConnected)return;
   handled=event.pointerId;
   showTimelineHint(bar);
   hintTimer=setTimeout(hideFloatingHint,2000);
  },460)};
 },true);
 chart.addEventListener('pointermove',event=>{
  if(gesture?.id!==event.pointerId)return;
  if(Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<5)return;
  stop();
  handled=null;
  hideFloatingHint();
 },true);
 chart.addEventListener('pointerup',stop,true);
 chart.addEventListener('pointercancel',()=>{
  stop();
  handled=null;
  hideFloatingHint();
 },true);
 chart.addEventListener('click',event=>{
  if(handled==null||event.detail===0)return;
  event.preventDefault();
  event.stopPropagation();
 },true);
 chart.addEventListener('contextmenu',event=>{
  if(gesture||handled!=null)event.preventDefault();
 });
}
function enableOverviewCountTap(chart,selector,scrub=false){
 let tap;
 const moved=event=>Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>8;
 chart.addEventListener('pointerdown',event=>{
  const item=event.target.closest(selector);
  tap=event.pointerType==='touch'&&event.isPrimary&&item
   ?{item,id:event.pointerId,x:event.clientX,y:event.clientY}:null;
 });
 chart.addEventListener('pointermove',event=>{
  if(tap?.id!==event.pointerId)return;
  if(!tap.scrubbing){
   if(!moved(event))return;
   const horizontal=Math.abs(event.clientX-tap.x)>Math.abs(event.clientY-tap.y);
   if(!scrub||horizontal!==(scrub==='horizontal')){tap=null;return;}
   tap.scrubbing=true;
  }
  const item=document.elementFromPoint(event.clientX,event.clientY)?.closest(selector);
  if(item&&chart.contains(item)&&item!==hintOwner)showTimelineHint(item,true);
 });
 chart.addEventListener('pointercancel',()=>{
  if(tap?.scrubbing&&hintOwner&&chart.contains(hintOwner))hideFloatingHint();
  tap=null;
 });
 chart.addEventListener('pointerup',event=>{
  if(!tap||tap.id!==event.pointerId)return;
  const {item,scrubbing}=tap, stationary=!moved(event);
  tap=null;
  if(!stationary||scrubbing)return;
  if(hintOwner===item)hideFloatingHint();
 else showTimelineHint(item,true);
 });
}
enableOverviewCountTap(overviewBars,'.yearbar','horizontal');
enableOverviewCountTap(dayGrid,'.timeline-day-cell','vertical');
function statButtonAt(target){
 return target.closest?.('.timeline-stat-cell')?.querySelector('[data-stat-index]');
}
timeStats.addEventListener('click',event=>{
 const item=statButtonAt(event.target);
 if(!item)return;
 if(hintOwner===item&&hintLocked)hideFloatingHint();
 else showTimelineHint(item,true);
});
for(const chart of [overviewBars,frequencyBars,dayGrid,timeStats]){
 chart.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse'||event.buttons)return;
  const item=chart===timeStats?statButtonAt(event.target):event.target.closest('[data-timeline-hint]');
  if(item&&item!==hintOwner)showTimelineHint(item,false,chart!==dayGrid);
  else if(!item&&hintOwner&&chart.contains(hintOwner)&&!hintLocked)hideFloatingHint();
 });
 chart.addEventListener('pointerleave',()=>{
  if(hintOwner&&chart.contains(hintOwner)&&!hintLocked)hideFloatingHint();
 });
 chart.addEventListener('pointerdown',event=>{
  if(event.pointerType==='mouse'&&hintOwner&&chart.contains(hintOwner))hideFloatingHint();
 });
 chart.addEventListener('focusin',event=>{
  if(event.target.dataset.timelineHint&&event.target.matches(':focus-visible'))showTimelineHint(event.target);
 });
 chart.addEventListener('focusout',event=>{
  if(hintOwner===event.target)hideFloatingHint();
 });
}
dayGrid.addEventListener('focusin',event=>{
 const cell=event.target.closest('.timeline-day-cell');
 if(!cell)return;
 const previous=dayGrid.querySelector('[tabindex="0"]');
 if(previous&&previous!==cell)previous.tabIndex=-1;
 cell.tabIndex=0;
 focusedOverviewDay=cell.dataset.day;
});
dayGrid.addEventListener('keydown',event=>{
 const cell=event.target.closest('.timeline-day-cell');
 if(!cell||event.altKey||event.ctrlKey||event.metaKey)return;
 const [year,month,day]=cell.dataset.day.split('-').map(Number);
 const offsets={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
 const offset=offsets[event.key];
 if(!offset)return;
 event.preventDefault();
 const [months,days]=offset;
 const monthEnd=new Date(year,month+months,0).getDate();
 const nextDay=dateInputValue(new Date(year,month-1+months,Math.min(day,monthEnd)+days));
 const next=dayGrid.querySelector('[data-day="'+nextDay+'"]');
 if(!next)return;
 next.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
 next.focus({preventScroll:true});
});
enableTimelineHold(frequencyBars);

let frequencyGesture,blockFrequencyClick=false;
function frequencyIndexAt(x,bars){
 const rect=frequencyBars.getBoundingClientRect();
 const hit=document.elementFromPoint(x,rect.top+rect.height/2)?.closest('[data-frequency-bucket]');
 const index=bars.indexOf(hit);
 if(index>=0)return index;
 return Math.max(0,Math.min(bars.length-1,Math.floor((x-rect.left)/rect.width*bars.length)));
}
function resetFrequencyGesture(){
 if(!frequencyGesture)return;
 for(const bar of frequencyGesture.bars)bar.classList.remove('frequency-preview');
 frequencyGesture=null;
}
frequencyBars.onpointerdown=event=>{
 if(!event.isPrimary||event.button!==0)return;
 blockFrequencyClick=false;
 const button=event.target.closest('[data-frequency-bucket]');
 if(!button)return;
 const bars=[...frequencyBars.querySelectorAll('[data-frequency-bucket]')];
 const start=bars.indexOf(button);
 if(start<0)return;
 frequencyGesture={id:event.pointerId,x:event.clientX,y:event.clientY,bars,start,dragged:false};
};
frequencyBars.onpointermove=event=>{
 const gesture=frequencyGesture;
 if(!gesture||event.pointerId!==gesture.id)return;
 if(!gesture.dragged){
  const dx=Math.abs(event.clientX-gesture.x),dy=Math.abs(event.clientY-gesture.y);
  if(dx<5||dx<dy)return;
  gesture.dragged=true;
  frequencyBars.setPointerCapture(event.pointerId);
 }
 const end=frequencyIndexAt(event.clientX,gesture.bars);
 for(const [index,bar] of gesture.bars.entries())bar.classList.toggle(
  'frequency-preview',index>=Math.min(gesture.start,end)&&index<=Math.max(gesture.start,end));
};
frequencyBars.onpointerup=event=>{
 const gesture=frequencyGesture;
 if(!gesture||event.pointerId!==gesture.id)return;
 resetFrequencyGesture();
 if(!gesture.dragged)return;
 blockFrequencyClick=true;
 const end=frequencyIndexAt(event.clientX,gesture.bars);
 const ids=new Set(activeCriteria.map(item=>item.id));
 const additions=gesture.bars.slice(Math.min(gesture.start,end),Math.max(gesture.start,end)+1)
  .map(bar=>dateCriterion(focusUnit,Number(bar.dataset.frequencyBucket))).filter(item=>!ids.has(item.id));
 if(additions.length){
  activeCriteria.push(...additions);
  refresh();
  fitPoints();
 }
};
frequencyBars.onpointercancel=resetFrequencyGesture;
frequencyBars.onlostpointercapture=event=>{
 if(event.target===frequencyBars)resetFrequencyGesture();
};
frequencyBars.addEventListener('click',event=>{
 if(!blockFrequencyClick||event.detail===0)return;
 blockFrequencyClick=false;
 event.preventDefault();
 event.stopPropagation();
},true);

function inferRegion(lat,lon){const contains=f=>containsPoint(geometryPolygons(f.geometry),lon,lat);const province=china?.features.find(contains);if(province){const p=province.properties;const city=(cityBoundaries||cityBoundaryParts.get(String(p.adcode).slice(0,2)))?.features.find(f=>f.properties.province===p.name&&contains(f));return {country:'中国',province:p.name,city:city?.properties.name||(['北京市','上海市','天津市','重庆市'].includes(p.name)?p.name:'')};}if(!world)return {};const f=world.features.find(contains);if(f){const name=f.properties.name||f.properties.ADMIN||f.properties.NAME;return {country:aliases[name]||name};}return {};}

function toWgs(lat,lon,datum){if(datum==='bd09'){const x=lon-.0065,y=lat-.006,z=Math.sqrt(x*x+y*y)-.00002*Math.sin(y*Math.PI*3000/180),theta=Math.atan2(y,x)-.000003*Math.cos(x*Math.PI*3000/180);lat=z*Math.sin(theta);lon=z*Math.cos(theta);datum='gcj02';}return datum==='gcj02'&&isMainland(lat,lon)?gcjToWgs(lat,lon):[lat,lon];}
function wgsToGcj(lat,lon){
 const [wgsLat,wgsLon]=gcjToWgs(lat,lon);
 return [lat*2-wgsLat,lon*2-wgsLon];
}
let activePlaceBasemap,activePlaceNightMode,darkTilesFailed=false;
function placeProviderKey(){
 const key=nightMode?nightPlaceProvider:dayPlaceProvider;
 return key==='mella'&&darkTilesFailed?(dayPlaceProvider==='mella'?'qh360':dayPlaceProvider):key;
}
const preferredPlaceBasemap=()=>placeBasemaps[placeProviderKey()];
function displayPoint(lat,lon){
 return mapLevel()==='place'&&activePlaceBasemap?.gcj02&&isMainland(lat,lon)?wgsToGcj(lat,lon):[lat,lon];
}
function setProvider(redraw=true){
 const provider=preferredPlaceBasemap(),previous=tiles&&map.hasLayer(tiles)?activePlaceBasemap:null;
 if(tiles)map.removeLayer(tiles);
 activePlaceBasemap=provider;
 activePlaceNightMode=nightMode;
 const layer=tiles=L.tileLayer(provider.url,{maxZoom:18,...provider.options,
  className:nightMode&&provider!==darkBasemap?'muted-night-tiles':''});
 $('provider').value=placeProviderKey();
 let loaded=false;
 layer.on('tileerror',()=>{
  if(tiles!==layer)return;
  if(provider===darkBasemap&&!loaded){
   darkTilesFailed=true;
   setProvider();
  }else $('mapnotice').textContent='底图加载失败。请检查网络，或从「底图」菜单切换供应商。';
 });
 layer.on('tileload',()=>{loaded=true;if(tiles===layer)$('mapnotice').textContent='';});
 if(previous&&Boolean(previous.gcj02)!==Boolean(provider.gcj02)){
  const {lat,lng}=map.getCenter();
  if(isMainland(lat,lng))map.setView(provider.gcj02?wgsToGcj(lat,lng):gcjToWgs(lat,lng),map.getZoom(),{animate:false});
 }
 if(mapLevel()==='place'&&!$('map-body').hidden)tiles.addTo(map);
 if(redraw)draw();
}
function clearRegionLabels(){for(const layer of regionLabels)map.removeLayer(layer);regionLabels=[];}
function clearOverview(keepLayer){
 shanghaiBase?.stations.remove();
 clearRegionLabels();
 for(const layer of overviewLayers)if(layer!==keepLayer)map.removeLayer(layer);
 overviewLayers=[];
 boundaryLayer=null;
 $('map').classList.remove('administrative','shanghai-overview');
}
function fitOverview(){
 const level=mapLevel(),bounds=boundaryLayer?.getBounds();
 if(level==='shanghai'){
  map.invalidateSize({pan:false});
  const size=map.getSize();
  if(bounds?.isValid()&&size.x>70&&size.y>70)map.fitBounds(bounds,{padding:[24,24],maxZoom:12,animate:false,reset:true});
  else showShanghaiCenter();
 }else if(level==='province'||level==='city'){
  map.fitBounds([[17.9,72.5],[54,135.2]],{padding:[16,14],animate:false});
 }else if(bounds?.isValid())map.fitBounds(bounds,{padding:[35,35],maxZoom:5});
 else map.setView([30,105],3);
}
async function enterShanghaiMap(){
 showShanghaiCenter();
 if(!cityBoundaries||!shanghaiLandmarks){
  drawOverview();
  $('mapnotice').textContent='正在加载上海地图…';
  try{await Promise.all([loadCityBoundaries(),loadShanghaiLandmarks()]);}
 catch{if(mapLevel()==='shanghai')$('mapnotice').textContent='上海地图数据读取失败。请检查网络，然后收起再展开地点面板。';return;}
 }
 if(mapLevel()!=='shanghai')return;
 draw();
}
function showShanghaiCenter(){
 map.options.zoomSnap=1;
 map.setMaxZoom(18);
 map.setMinZoom(7);
 // With Leaflet's standard 100 px scale at Shanghai's latitude, zoom 9 shows 20 km.
 map.setView([31.23,121.47],9,{animate:false,reset:true});
}
function renderProvinceLabels(size){
 if(!china)return;
 const labels=[];
 const visited=new Set(points.filter(p=>p.count>0).map(p=>p.name));
 for(const feature of china.features){
  const name=shortRegionName(feature.properties.name);
  const coord=name&&labelPoint(feature);
  if(!coord)continue;
  const {x,y}=map.latLngToContainerPoint(coord);
  if(x<0||y<0||x>size.x||y>size.y)continue;
  const compact=['香港','澳门','北京','天津','上海'].includes(name);
  const direction=name==='香港'?[[1,1],[1,0],[0,1],[-1,1]]:name==='澳门'?[[-1,1],[-1,0],[0,1],[1,1]]:undefined;
  labels.push({name,coord,x,y,w:name.length*12+7,h:17,offset:compact?22:0,directions:direction,visited:visited.has(feature.properties.name)});
 }
 labels.sort((a,b)=>a.offset-b.offset);
 const view={x:0,y:0,width:size.x,height:size.y};
 for(const {name,coord,x,y,w,h,visited,anchor:[ax,ay]} of layoutMapLabels(labels,view,{maxShift:124})){
  const position=map.containerPointToLatLng([x,y]);
  const shifted=x!==ax||y!==ay;
  if(shifted){
   const color=colors().dark;
   const ratio=1/Math.max(1,2*Math.abs(x-ax)/w,2*Math.abs(y-ay)/h);
   const endpoint=map.containerPointToLatLng([x+(ax-x)*ratio,y+(ay-y)*ratio]);
   regionLabels.push(L.polyline([coord,endpoint],{pane:regionLabelPane,color,weight:1,opacity:.68,interactive:false}).addTo(map));
   regionLabels.push(L.circleMarker(coord,{pane:regionLabelPane,radius:1.5,fillColor:color,fillOpacity:.9,stroke:false,interactive:false}).addTo(map));
  }
  const icon=L.divIcon({className:'region-label province-label'+(shifted?' province-callout':'')+(visited?' visited-label':''),
   html:E(name),iconSize:[w,h],iconAnchor:[w/2,h/2]});
  regionLabels.push(L.marker(position,{pane:regionLabelPane,icon,interactive:false,keyboard:false}).addTo(map));
 }
}
const CAPITALS={'北京市':'北京市','天津市':'天津市','河北省':'石家庄市','山西省':'太原市','内蒙古自治区':'呼和浩特市','辽宁省':'沈阳市','吉林省':'长春市','黑龙江省':'哈尔滨市','上海市':'上海市','江苏省':'南京市','浙江省':'杭州市','安徽省':'合肥市','福建省':'福州市','江西省':'南昌市','山东省':'济南市','河南省':'郑州市','湖北省':'武汉市','湖南省':'长沙市','广东省':'广州市','广西壮族自治区':'南宁市','海南省':'海口市','重庆市':'重庆市','四川省':'成都市','贵州省':'贵阳市','云南省':'昆明市','西藏自治区':'拉萨市','陕西省':'西安市','甘肃省':'兰州市','青海省':'西宁市','宁夏回族自治区':'银川市','新疆维吾尔自治区':'乌鲁木齐市','台湾省':'台北市','香港特别行政区':'香港','澳门特别行政区':'澳门'};const MUNI=['北京市','上海市','天津市','重庆市'];
let _regionNames=null;function zhCountry(pr){if(!pr)return '';const code=pr['ISO3166-1-Alpha-2']||pr.ISO_A2;try{if(code){_regionNames=_regionNames||new Intl.DisplayNames(['zh-CN'],{type:'region'});const n=_regionNames.of(String(code));if(n&&n!==code)return n;}}catch{}const raw=pr.name||pr.ADMIN||pr.NAME;return aliases[raw]||raw||'';}
const _labelPtCache=new WeakMap();
function labelPoint(f){if(f&&_labelPtCache.has(f))return _labelPtCache.get(f);let res=null;try{const polys=geometryPolygons(f.geometry);if(!polys.length)return null;let best=null,bestA=-1;for(const poly of polys){const r=poly[0];if(!r||!r.length)continue;let minx=1e9,maxx=-1e9,miny=1e9,maxy=-1e9;for(const pt of r){if(pt[0]<minx)minx=pt[0];if(pt[0]>maxx)maxx=pt[0];if(pt[1]<miny)miny=pt[1];if(pt[1]>maxy)maxy=pt[1];}const a=(maxx-minx)*(maxy-miny);if(a>bestA){bestA=a;best={poly,minx,maxx,miny,maxy};}}if(!best)return null;const outer=best.poly[0];const inside=(x,y)=>containsPoint([best.poly],x,y);let a=0,cx=0,cy=0;for(let i=0,j=outer.length-1;i<outer.length;j=i++){const x1=outer[j][0],y1=outer[j][1],x2=outer[i][0],y2=outer[i][1],cr=x1*y2-x2*y1;a+=cr;cx+=(x1+x2)*cr;cy+=(y1+y2)*cr;}const px=a?cx/(3*a):(best.minx+best.maxx)/2,py=a?cy/(3*a):(best.miny+best.maxy)/2;if(inside(px,py))res=[py,px];else{let best2=null,bd=Infinity;const N=24;for(let ix=0;ix<N;ix++)for(let iy=0;iy<N;iy++){const x=best.minx+(best.maxx-best.minx)*(ix+0.5)/N,y=best.miny+(best.maxy-best.miny)*(iy+0.5)/N;if(!inside(x,y))continue;const d=(x-px)*(x-px)+(y-py)*(y-py);if(d<bd){bd=d;best2=[y,x];}}res=best2||[py,px];}}catch{}if(f)_labelPtCache.set(f,res);return res;}
function renderRegionLabels(){if(typeof window==='undefined')return;syncShanghaiStations();clearRegionLabels();const level=mapLevel();if(level==='place'||level==='country'&&!world||level==='shanghai'&&!cityBoundaries)return;const size=map.getSize();if(level==='province'){renderProvinceLabels(size);return;}const src=level==='shanghai'?(shanghaiLayerOptions.boundaries?shanghaiDistricts(cityBoundaries):[]):level==='country'?world.features:cityFeatures();const lit=new Set((typeof points!=='undefined'?points:[]).filter(p=>p&&p.count>0).map(p=>p.name));const capName=f=>{const pr=f.properties||{};return CAPITALS[pr.province]===pr.name||MUNI.includes(pr.name);};let entries=src.map(f=>{const pr=f.properties||{};const raw=level==='country'?(pr.name||pr.ADMIN||pr.NAME):pr.name;const name=level==='country'?zhCountry(pr):raw;if(!name)return null;return {f,name,lit:lit.has(name)||lit.has(raw),cap:level==='city'&&capName(f),adcode:pr.adcode||0};}).filter(Boolean);const fnames=new Set(src.map(f=>f.properties.name));if(level==='city'){for(const q of (typeof points!=='undefined'?points:[])){if(!q||!q.count||!q.name||fnames.has(q.name)||!validCoord(q))continue;entries.push({f:null,name:q.name,pt:[+q.lat,+q.lon],lit:true,cap:false,adcode:0});}}const sp=n=>n==='南昌市'||n==='南昌';entries.sort((a,b)=>{if(a.lit!==b.lit)return a.lit?-1:1;if(level==='city'){const sa=sp(a.name),sb=sp(b.name);if(a.lit){if(sa!==sb)return sa?-1:1;if(a.cap!==b.cap)return a.cap?-1:1;return a.adcode-b.adcode;}if(a.cap!==b.cap)return a.cap?-1:1;return a.adcode-b.adcode;}return 0;});if(level==='city')entries=entries.filter(e=>e.lit);const placed=[];for(const en of entries){const{f,name}=en;let c=f?labelPoint(f):en.pt;let bounds=null;if(level==='shanghai'){if(c)c=gcjToWgs(...c);}else try{bounds=L.geoJSON(f).getBounds();}catch{}if(!c&&bounds&&bounds.isValid())c=bounds.getCenter();if(!c)continue;const pt=map.latLngToContainerPoint(c);if(pt.x<0||pt.y<0||pt.x>size.x||pt.y>size.y)continue;const allowSmall=level==='shanghai'||en.lit||en.cap||/香港|澳门/.test(name);if(!allowSmall&&bounds&&bounds.isValid()){const nw=map.latLngToContainerPoint(bounds.getNorthWest()),se=map.latLngToContainerPoint(bounds.getSouthEast());if(Math.abs(se.x-nw.x)<20||Math.abs(se.y-nw.y)<11)continue;}const text=shortRegionName(name);const font=level==='shanghai'?13:12,w=text.length*(font+1)+8;if(placed.some(p=>Math.abs(p.x-pt.x)<(p.w+w)/2&&Math.abs(p.y-pt.y)<16))continue;placed.push({x:pt.x,y:pt.y,w});const cls='region-label'+(en.lit&&level==='city'?' visited-label':!en.lit?' unlit':'');const mk=L.marker(c,{pane:regionLabelPane,icon:L.divIcon({className:cls,html:E(text),iconSize:[w,font+4],iconAnchor:[w/2,(font+4)/2]}),interactive:false,keyboard:false}).addTo(map);regionLabels.push(mk);}if(level==='shanghai')renderShanghaiFeatureLabels(placed,size);}
function capitalCoord(prov){if(MUNI.includes(prov)){const cf=(china?.features||[]).find(f=>f.properties.name===prov);return cf&&cf.properties.center?[cf.properties.center[1],cf.properties.center[0]]:null;}const cap=CAPITALS[prov];if(!cap||!cityBoundaries)return null;const f=cityBoundaries.features.find(x=>x.properties.name===cap&&x.properties.province===prov);return f&&f.properties.center?[f.properties.center[1],f.properties.center[0]]:null;}
function renderCapitals(level){if(!china)return;if(level==='province'){for(const pf of china.features){const prov=pf.properties.name;if(!prov||prov==='北京市')continue;const c=capitalCoord(prov);if(!c)continue;const mk=L.circleMarker(c,{pane:regionLabelPane,radius:3,color:'#fff',weight:1,fillColor:colors().accent,fillOpacity:1}).addTo(map);mk.bindTooltip(E(CAPITALS[prov]||prov),{className:'atlas-tooltip',direction:'top'});overviewLayers.push(mk);}}if(level==='province'||level==='country'){const bj=capitalCoord('北京市');if(bj){const star=L.marker(bj,{pane:regionLabelPane,icon:L.divIcon({className:'capital-star',html:'★',iconSize:[18,18],iconAnchor:[9,9]}),interactive:true}).addTo(map);star.bindTooltip('北京',{className:'atlas-tooltip',direction:'top'});overviewLayers.push(star);}}}
let cityOutlineLayer, cityOutlineStyle;
function drawOverview(){
 const level=mapLevel();
 const showCityOutlines=level==='city'&&allCityBorders&&cityBoundaries;
 if(tiles)map.removeLayer(tiles);
 if(markerLayer)map.removeLayer(markerLayer);
 if(heatLayer)map.removeLayer(heatLayer);
 clearOverview(showCityOutlines?cityOutlineLayer:null);
 $('provider').disabled=true;
 $('provider').style.display='none';
 placeToggles.hidden=true;
 $('mapnotice').textContent='';
 $('map').classList.add('administrative');
 if(level==='shanghai'){drawShanghaiOverview();return;}
 if(!china||level==='country'&&!world)return;
 map.options.zoomSnap=level==='city'||level==='province'?.25:1;
 map.setMinZoom(2);
 map.setMaxZoom(18);
 const theme=colors();
 const emphasizeProvinces=level==='city'&&highlightCityProvinces;
 const visitedProvinces=new Set(emphasizeProvinces?points.map(point=>point.province):[]);
 const background=L.geoJSON(level==='country'?world:china,{
  style:feature=>({
   stroke:!emphasizeProvinces,color:theme.mid,weight:.8,
   fillColor:visitedProvinces.has(feature.properties.name)?theme.mid:theme.soft,fillOpacity:1,
  }),
  interactive:false
 }).addTo(map);
 overviewLayers.push(background);
 if(showCityOutlines){
  const styleKey=JSON.stringify([currentTheme,...[...visitedProvinces].sort()]);
  const style=feature=>{
   const visited=visitedProvinces.has(feature.properties.province);
   return {color:visited?theme.soft:theme.mid,weight:visited?1.2:.5,fill:false};
  };
  if(!cityOutlineLayer){
   cityOutlineLayer=L.geoJSON(cityBoundaries,{
    style,onEachFeature:(f,l)=>l.bindTooltip(E(shortRegionName(f.properties.name)),{className:'atlas-tooltip',direction:'center'})
   });
  }else if(cityOutlineStyle!==styleKey)cityOutlineLayer.setStyle(style);
  cityOutlineStyle=styleKey;
  if(!map.hasLayer(cityOutlineLayer))cityOutlineLayer.addTo(map);
  cityOutlineLayer.bringToFront();
  overviewLayers.push(cityOutlineLayer);
 }else if(level==='city'&&allCityBorders){
  $('mapnotice').textContent='正在加载全部城市边界…';
 }
 const peak=Math.max(1,...points.map(p=>p.count)),used=[];
 const sourceFeatures=level==='country'?world.features:level==='province'?china.features:cityFeatures();
 for(const p of points){
  const f=sourceFeatures.find(f=>{
   const prop=f.properties,name=prop.name||prop.ADMIN||prop.NAME;
   if(level==='country')return zhCountry(prop)===p.name;
   if(level==='city')return name===p.name&&(!p.province||prop.province===p.province);
   return name===p.name;
  });
  const intensity=Math.sqrt(p.count/peak);
  const fillColor=theme.accent;
  const fillOpacity=emphasizeProvinces?.6+.35*intensity:.25+.65*intensity;
  let layer;
  if(f)layer=L.geoJSON(f,{style:{color:emphasizeProvinces?theme.soft:theme.accent,weight:1.2,fillColor,fillOpacity}});
  else if(validCoord(p))layer=L.circleMarker([p.lat,p.lon],{radius:8,fillColor,fillOpacity:emphasizeProvinces?.95:.8,color:level==='city'?theme.soft:'#fff',weight:1});
  if(!layer)continue;
  bindMapVisit(layer,shortRegionName(p.name)+' · '+p.count+' 次',()=>{
   setMapFilter(p);
   const bounds=layer.getBounds?.();
   if(bounds?.isValid())map.fitBounds(bounds,{padding:[45,45],maxZoom:level==='city'?10:level==='province'?7:5});
  },()=>p);
  layer.addTo(map);
  overviewLayers.push(layer);
  used.push(layer);
 }
 if(level==='city'&&(emphasizeProvinces||allCityBorders&&cityBoundaries)){
  const provinceLines=L.geoJSON(china,{
   style:{color:theme.accent,weight:1,opacity:.5,fill:false},
   interactive:false,
  }).addTo(map);
  overviewLayers.push(provinceLines);
 }
 boundaryLayer=used.length?L.featureGroup(used):null;
 const levelChanged=overviewLevel!==level&&!(isDomesticLevel(overviewLevel)&&isDomesticLevel(level));
 overviewLevel=level;
 if(levelChanged)fitOverview();
 renderCapitals(level);
 renderRegionLabels();
 if(level==='city')loadVisitedCityBoundaries();
}
$('provider').onchange=()=>{
 const key=$('provider').value;
 if(!Object.hasOwn(placeBasemaps,key))return;
 if(nightMode)nightPlaceProvider=key;
 else{
  dayPlaceProvider=key;
  localStorage.setItem('atlas-provider-v2',key);
 }
 darkTilesFailed=false;
 setProvider();
};
map.on('zoom',event=>{
 if(event.pinch&&mapLevel()!=='place')$('map').classList.add('vector-pinching');
});
function finishRegionZoom(){
 if(mapLevel()!=='place')renderRegionLabels();
 $('map').classList.remove('vector-pinching');
}
map.on('moveend',finishRegionZoom);
$('map').addEventListener('touchcancel',finishRegionZoom);
const narrowDrawers=typeof matchMedia==='function'?matchMedia('(max-width:1280px)'):null;
const overlayDrawers=typeof matchMedia==='function'?matchMedia('(max-width:650px)'):null;
let rankDrawerOpen=false, lastOpenedDrawer='rank', drawerResizeTimer, drawerScrollPosition=null;
function updateDrawerLayout(){
 syncDrawerOverlay();
 if(!observesMapSize){
  clearTimeout(drawerResizeTimer);
  drawerResizeTimer=setTimeout(()=>map.invalidateSize(),180);
 }
}
// 双栏分割条：可拖动调整时间/事件宽度；不持久化，单屏↔双屏切换后恢复平分
function setupSplitter(){
 const panel=document.querySelector('.home-panels'),handle=$('home-splitter'),mainEl=document.querySelector('main');
 if(!panel||!handle)return;
 const overview=panel.querySelector('.home-overview');
 let splitActive=false,pointerId=null,grabOffset=0;
 const stop=()=>{pointerId=null;document.body.classList.remove('split-dragging');};
 const update=()=>{
  const active=getComputedStyle(panel).display==='grid';
  if(active===splitActive)return;
  splitActive=active;
  if(!active){
   stop();
   panel.style.removeProperty('--split-left');
  }
 };
 const syncGutter=()=>panel.style.setProperty('--overview-scrollbar',(overview.offsetWidth-overview.clientWidth)+'px');
 if(typeof ResizeObserver==='function'){
  new ResizeObserver(update).observe(mainEl);
  new ResizeObserver(syncGutter).observe(overview);
 }
 syncGutter();
 window.addEventListener('resize',update);update();
 const setLeft=clientX=>{
  const rect=panel.getBoundingClientRect();
  const minimum=parseFloat(getComputedStyle(panel).getPropertyValue('--split-min'));
  const left=Math.max(minimum,Math.min(rect.width-minimum-handle.offsetWidth,clientX-rect.left));
  panel.style.setProperty('--split-left','min('+left+'px, calc(100% - var(--split-min) - var(--split-handle)))');
 };
 handle.addEventListener('pointerdown',event=>{
  if(!splitActive||pointerId!==null||event.button!==0)return;
  pointerId=event.pointerId;
  grabOffset=event.clientX-handle.getBoundingClientRect().left;
  handle.focus({preventScroll:true});
  handle.setPointerCapture(pointerId);
  document.body.classList.add('split-dragging');event.preventDefault();
 });
 window.addEventListener('pointermove',event=>{
  if(event.pointerId!==pointerId)return;
  if(event.buttons)setLeft(event.clientX-grabOffset);
  else stop();
 });
 const stopPointer=event=>{if(event.pointerId===pointerId)stop();};
 window.addEventListener('pointerup',stopPointer);
 window.addEventListener('pointercancel',stopPointer);
 window.addEventListener('blur',stop);
 handle.addEventListener('lostpointercapture',stopPointer);
 handle.addEventListener('keydown',event=>{
  if(!splitActive||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();
  const current=handle.getBoundingClientRect().left;
  setLeft(current+(event.key==='ArrowRight'?24:-24));
 });
}
function drawer(open,restoreFocus=true){
 if(open&&narrowDrawers?.matches&&settingsOpen)settingsDrawer(false,false);
 rankDrawerOpen=open;
 document.body.classList.toggle('drawer-closed',!open);
 $('drawer').inert=!open;
 $('drawer').setAttribute('aria-hidden',String(!open));
 $('toggle-drawer').setAttribute('aria-expanded',String(open));
 if(open){
  lastOpenedDrawer='rank';
  renderRank();
 }
 updateDrawerLayout();
 if(restoreFocus){
  const button=(open&&$('drawer').querySelector('.drawertabs .active'))||$('toggle-drawer');
  button.focus?.({preventScroll:true});
 }
}
$('toggle-drawer').onclick=()=>drawer(!rankDrawerOpen);
narrowDrawers?.addEventListener?.('change',event=>{
 if(event.matches&&rankDrawerOpen&&settingsOpen)drawer(false,false);
});
function renderPlaces(){
 if(!$('place-list-details').open)return;
 const query=$('placesearch').value.toLowerCase(),state=$('placestate').value||'all';
 const canonical=name=>baseCoords.get(normalizePlace(name))?.location||name;
 const eventPlaces=source.flatMap(event=>details(event).places);
 const pendingNames=state==='pending'?new Set(applyRules(source.map(event=>({
  ...details(event),uid:event.uid,start:event.startDate?.toJSDate()||new Date(0),
 })),rules,true).events.flatMap(event=>event.places.map(name=>normalizePlace(canonical(name))))):null;
 const names=[...new Set([...reference.places.map(place=>place.location),...eventPlaces.map(canonical)])];
 names.sort((a,b)=>a.localeCompare(b,'zh-CN'));
 const visible=names.map(name=>({name,row:baseCoords.get(normalizePlace(name))})).filter(({name,row})=>{
  const searchable=[name,row?.address,row?.type,placeTypes[row?.type],row?.labels,row?.aliases];
  if(query&&!searchable.join(' ').toLowerCase().includes(query))return false;
  const excluded=()=>isPlaceExcluded(row||{location:name},rules);
  switch(state){
   case 'closed': return isClosed(row?.valid);
   case 'pending': return pendingNames.has(normalizePlace(name))&&!excluded()&&pos(name)?.precision!=='exact';
   case 'exact': return pos(name)?.precision==='exact';
   default: return !excluded();
  }
 });
 const list=$('placelist');
 list.innerHTML=visible.slice(0,placeLimit).map(({name,row})=>{
  const type=row?.type&&(placeTypes[row.type]||row.type);
  const position=validCoord(row)?row:pos(name);
  const coordinates=coordinateLabel(position===row||position?.precision==='exact'?position:null);
  const tag=mobileSource?'div':'button';
  const edit=mobileSource?'':' type="button" data-edit="'+E(name)+'"';
  return '<'+tag+' class="placeitem"'+edit+' title="'+E(row?.address||name)+'">'
   +(type?'<span class="place-type type-icon" title="'+E(type)+'" aria-label="'+E(type)+'">'+entityIcon(placeMarkerGlyph(name))+'</span>':'')
   +'<b>'+E(name)+'</b>'
   +(isClosed(row?.valid)?'<span class="closed-badge" title="已停业" aria-label="已停业">'+entityIcon('lock')+'</span>':'')
   +'<span class="place-coordinates">'+E(coordinates)+'</span></'+tag+'>';
 }).join('')||'<div class="empty">无匹配地点</div>';
 list.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>edit(button.dataset.edit));
 $('placemore').hidden=visible.length<=placeLimit;
}
$('placesearch').oninput=$('placestate').onchange=()=>{placeLimit=managementPageSize;renderPlaces();};$('placemore').onclick=()=>{placeLimit+=managementPageSize;renderPlaces();};



function isMainland(lat,lon){if(!china||lon<72||lon>136||lat<17||lat>55)return false;return china.features.some(f=>!['香港特别行政区','澳门特别行政区','台湾省'].includes(f.properties.name)&&containsPoint(geometryPolygons(f.geometry),lon,lat));}

function applyTheme(key){
 currentTheme=resolveTheme(key);
 const theme=colors();
 $('theme-current').textContent=theme.name;
 document.body.setAttribute('data-color-mode',nightMode?'night':'day');
 document.body.style.setProperty('--surface',theme.surface||'#ffffff');
 const hitInk=highlightLabelColor(theme);
 document.body.style.setProperty('--bar-match-ink',hitInk);
 const selectedInk=highlightLabelColor({highlight:theme.accent,dark:theme.dark});
 document.body.style.setProperty('--selected-ink',selectedInk);
 document.body.style.setProperty('--bar-hit-edge',hitInk==='#fff'?theme.dark:theme.soft);
 document.body.style.setProperty('--bar-date-edge',selectedInk==='#fff'?theme.dark:theme.soft);
 for(const [tone,value] of Object.entries(theme)){
  if(tone!=='name')document.body.style.setProperty('--'+(tone==='dark'?'deep':tone),value);
 }
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme.canvas);
 document.body.setAttribute('data-theme',currentTheme);
 localStorage.setItem('atlas-theme',currentTheme);
 if(!collapsedSections.map)draw();
}
function renderThemeOptions(){
 const options=$('theme-options');
 options.innerHTML=['green','blue','purple','slate'].map(key=>{
  const {name,accent}=colorsForMode(key);
  return '<button type="button" data-theme-choice="'+key+'" aria-pressed="'+(key===currentTheme)+'">'+
   '<span class="theme-main-swatch" style="background:'+accent+'" aria-hidden="true"></span>'+E(name)+'</button>';
 }).join('');
 for(const button of options.querySelectorAll('[data-theme-choice]'))button.onclick=()=>{
  applyTheme(button.dataset.themeChoice);
  for(const option of options.querySelectorAll('[data-theme-choice]')){
   option.setAttribute('aria-pressed',String(option===button));
  }
  renderThemePreview(currentTheme);
 };
 renderThemePreview(currentTheme);
}
function renderThemePreview(key){
 const preview=$('theme-preview');
 const modes=[['auto',nightMode,'refresh','跟随系统'],['day',false,'sun','日间配色'],['night',true,'moon','夜间配色']];
 preview.innerHTML=modes.map(([mode,night,icon,label])=>{
  const theme=(night?nightPalettes:palettes)[key];
  const active=mode==='auto'?nightPref==='auto':nightPref===mode;
  const swatches=mode==='auto'?'':'<span class="theme-swatches" aria-hidden="true">'+[theme.canvas,theme.soft,theme.accent,theme.highlight].map(color=>
    '<i style="background:'+color+'"></i>').join('')+'</span>';
  return '<button type="button" class="theme-preview-card'+(mode==='auto'?' is-auto':'')+'" data-color-choice="'+mode+
   '" title="'+label+'" aria-label="'+label+'" aria-pressed="'+active+'">'+entityIcon(icon)+swatches+'</button>';
 }).join('');
 for(const button of preview.querySelectorAll('[data-color-choice]'))button.onclick=()=>{
  if(button.dataset.colorChoice===nightPref)return;
  setNightPreference(button.dataset.colorChoice);
 };
}
function colorsForMode(key,night=nightMode){return (night?nightPalettes:palettes)[key];}
function preferredNight(){return nightPref==='auto'?(nightQuery?nightQuery.matches:false):nightPref==='night';}
function syncModeUi(){
 for(const choice of $('theme-options').querySelectorAll('[data-theme-choice]')){
  const swatch=choice.querySelector('.theme-main-swatch');
  if(swatch)swatch.style.background=colorsForMode(choice.dataset.themeChoice).accent;
 }
}
function applyNightMode(){
 nightMode=preferredNight();
 darkTilesFailed=false;
 if(nightMode)nightPlaceProvider='mella';
 localStorage.setItem('atlas-night',nightMode?'1':'0');
 applyTheme(currentTheme);
 syncModeUi();
 renderThemePreview(currentTheme);
}
function setNightPreference(pref){
 nightPref=['auto','day','night'].includes(pref)?pref:'auto';
 localStorage.setItem('atlas-night-pref',nightPref);
 applyNightMode();
}
if(nightQuery){
 const onSystemThemeChange=()=>{if(nightPref==='auto')applyNightMode();};
 if(nightQuery.addEventListener)nightQuery.addEventListener('change',onSystemThemeChange);
 else if(nightQuery.addListener)nightQuery.addListener(onSystemThemeChange);
}
for(const [id,render] of [['rule-list-details',renderBlacklist],['theme-list-details',renderThemeOptions]]){
 $(id).ontoggle=()=>{if($(id).open)render();};
}
$('place-list-details').ontoggle=()=>{
 if(!$('place-list-details').open)return;
 renderPlaces();
 if(!china)void loadChina().then(renderPlaces).catch(()=>{});
};
function collapseSection(key){
 const closed=Boolean(collapsedSections[key]);
 $(key+'-body').hidden=closed;
 $('collapse-'+key).setAttribute('aria-expanded',String(!closed));
 if(key==='timeline')$('timeline-controls').hidden=closed;
 if(key==='eventlist'){
  $('event-display-options').hidden=closed;
  if(closed)$('event-filters').hidden=true;
  else applySearchVisibility();
 }
 if(key==='map'){
  $('map-tools').hidden=closed;
  if(!closed)map.invalidateSize({pan:false});
  else if(!$('map-title').textContent)$('map-title').textContent='地点';
 }
}
function setSectionCollapsed(key,closed){
 if(key==='map'&&closed&&pickMode)finishPlacePick();
 if(key==='timeline'&&closed&&hintOwner?.dataset.timelineHint)hideFloatingHint();
 collapsedSections[key]=closed;
 collapseSection(key);
 if(key==='map'&&!closed){
  scheduleSectionTools();
  return loadMainMap();
 }
 if(key==='timeline'&&!closed){
  renderTimePanel();
  scheduleSectionTools();
 }
}
for(const key of ['map','timeline','eventlist']){
 $('collapse-'+key).onclick=()=>setSectionCollapsed(key,!collapsedSections[key]);
 collapseSection(key);
}
applyTheme(currentTheme);

function settingsDrawer(open,restoreFocus=true){
 if(open&&narrowDrawers?.matches&&rankDrawerOpen)drawer(false,false);
 settingsOpen=open;
 if(open)lastOpenedDrawer='settings';
 if(open&&activePanel==='data')renderPlaces();
 document.body.classList.toggle('settings-open',open);
 $('settings-drawer').inert=!open;
 $('settings-drawer').setAttribute('aria-hidden',String(!open));
 $('toggle-settings').setAttribute('aria-expanded',String(open));
 updateDrawerLayout();
 if(restoreFocus){
  const button=(open&&$('settings-drawer').querySelector('.settings-tabs .active'))||$('toggle-settings');
  button.focus?.({preventScroll:true});
 }
}
$('toggle-settings').onclick=()=>settingsDrawer(!settingsOpen);
function syncDrawerOverlay(){
 const active=Boolean(overlayDrawers?.matches&&(rankDrawerOpen||settingsOpen));
 const overlay=$('drawer-scrim'),main=document.querySelector('main');
 overlay.hidden=!active;
 if(main)main.inert=active;
 for(const [id,open] of [['drawer',rankDrawerOpen],['settings-drawer',settingsOpen]]){
  const panel=$(id);
  if(active&&open){
   panel.setAttribute('role','dialog');
   panel.setAttribute('aria-modal','true');
  }else{
   panel.removeAttribute?.('role');
   panel.removeAttribute?.('aria-modal');
  }
 }
 if(active&&drawerScrollPosition===null){
  drawerScrollPosition=window.scrollY;
  document.body.style.setProperty('--drawer-scroll-offset',-drawerScrollPosition+'px');
  document.body.classList.add('drawer-modal');
 }else if(!active&&drawerScrollPosition!==null){
  const top=drawerScrollPosition;
  drawerScrollPosition=null;
  document.body.classList.remove('drawer-modal');
  document.body.style.setProperty('--drawer-scroll-offset','');
  window.scrollTo({top,behavior:'instant'});
 }
}
$('close-rank-drawer').onclick=()=>drawer(false);
$('close-settings-drawer').onclick=()=>settingsDrawer(false);
drawer(false,false);
overlayDrawers?.addEventListener?.('change',syncDrawerOverlay);
for(const [id,direction,close] of [['drawer',-1,drawer],['settings-drawer',1,settingsDrawer]]){
 const panel=$(id);
 let touch,suppressClick=false;
 panel.addEventListener('pointerdown',event=>{
  touch=null;
  suppressClick=false;
  if(event.pointerType!=='touch'||!event.isPrimary||event.target.closest('input,select,textarea,[contenteditable]'))return;
  touch={id:event.pointerId,x:event.clientX,y:event.clientY};
 });
 panel.addEventListener('pointerup',event=>{
  if(touch?.id!==event.pointerId)return;
  const distance=direction*(event.clientX-touch.x),vertical=Math.abs(event.clientY-touch.y);
  touch=null;
  if(distance<48||distance<1.6*vertical)return;
  suppressClick=true;
  event.preventDefault();
  close(false);
 });
 panel.addEventListener('pointercancel',()=>{touch=null;});
 panel.addEventListener('click',event=>{
  if(!suppressClick||event.detail===0)return;
  suppressClick=false;
  event.preventDefault();
  event.stopImmediatePropagation();
 },true);
}

document.addEventListener?.('keydown',e=>{
 if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
 if(pickMode){e.preventDefault();finishPlacePick();return;}
 if(settingsOpen&&(!rankDrawerOpen||lastOpenedDrawer==='settings'))settingsDrawer(false);
 else if(rankDrawerOpen)drawer(false);
});

function showDataTime(key,value){
 const date = value ? new Date(value) : null;
 const target=$(sourceTimeIds[key]);
 if(!date||isNaN(date)){
  target.hidden=true;
  target.textContent='';
  target.removeAttribute?.('datetime');
  return;
 }
 const clock=[date.getHours(),date.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
 target.hidden=false;
 target.textContent=dateInputValue(date).replaceAll('-','/')+' '+clock;
 target.setAttribute('datetime',date.toISOString());
}
async function updateDataTimes(keys=Object.keys(sourceTimeIds)){
 try{
  const response=await fetch('api/meta',{cache:'no-store'});
  if(!response.ok)return;
  const times=await response.json();
  for(const key of keys)showDataTime(key,times[key]);
 }catch{}
}
async function requireSourceResponse(response){
 if(response.ok)return;
 const detail=await response.json().catch(()=>null);
 throw Object.assign(Error(detail?.error||'读取失败（'+response.status+'）'),{status:response.status});
}
async function fetchCalendar(){
 const response=await fetch('api/calendar',{cache:'no-store'});
 await requireSourceResponse(response);
 const modified=response.headers?.get('Last-Modified');
 if(modified)showDataTime('calendar',modified);
 return response.text();
}
async function readCalendar(keepRange=false){
 load(await fetchCalendar(),keepRange);
}
async function reloadSource(key){
 if(key==='calendar')await readCalendar(true);
 if(key==='places'){
  await readCSV();
  refresh();
 }
 if(key==='blacklist'){
  await readConfigFiles();
  $('blacklist-error').textContent='';
  renderBlacklist();
  timelineKey='';
  refresh();
 }
 await updateDataTimes([key]);
}
const sourceStatusIds={calendar:'meta-status',places:'place-reload-status',blacklist:'config-reload-status'};
const sourceLabels={calendar:'日历',places:'地点表',blacklist:'配置'};
const sourceHelp={
 calendar:'请从日历应用重新导出 ICS，再选择文件。',
 places:'请检查 place.csv 是否为 UTF-8 CSV，并包含 location、lat、lon 列。',
 blacklist:'请检查 config.json 的 JSON 格式和排除规则。',
};
const loadedSources=new Set(),sourceProblems=new Map();
function renderSourceAlert(){
 const message=[...sourceProblems].filter(([key])=>key!=='calendar'||loadedSources.has(key))
  .map(([key,label])=>sourceLabels[key]+'：'+label+'。');
 $('data-source-alert').hidden=!message.length;
 $('data-source-alert-text').textContent=message.join('');
}
function sourceErrorHelp(key,error){
 if(error.status!==404)return sourceHelp[key];
 return mobileImport?'请先选择并导入文件。':'请把对应文件放入 atlas-data 后重新读取。';
}
function reportSource(key,error,detail){
 const state=$('source-'+key+'-state'),status=$(sourceStatusIds[key]);
 sourceProblems.delete(key);
 if(!error){
  loadedSources.add(key);
  state.hidden=true;
  state.textContent=mobileImport?'已导入':'已读取';
  status.textContent='';
 }else if(mobileImport&&error.status===404&&!loadedSources.has(key)){
  state.hidden=false;
  state.removeAttribute?.('data-tone');
  state.textContent=key==='calendar'?'未导入':'未导入（可选）';
  status.textContent=detail||'';
 }else{
  state.hidden=false;
  state.setAttribute('data-tone','error');
  const label=error.status===404?'文件缺失':'读取失败';
  const hasSavedView=loadedSources.has(key);
  state.textContent=hasSavedView?label+'，仍显示上次数据':label;
  status.textContent=detail||sourceErrorHelp(key,error);
  sourceProblems.set(key,state.textContent);
 }
 renderSourceAlert();
}
function openDataSettings(){
 if(!settingsOpen)settingsDrawer(true,false);
 $('settings-data-tab').click();
 $('settings-data-tab').focus?.({preventScroll:true});
}
$('inspect-data-sources').onclick=openDataSettings;
const busySources=new Set();
async function updateSource(key,button,file){
 if(busySources.has(key))return;
 const status=$(sourceStatusIds[key]);
 const {route}=importTypes[key];
 const syncing=!mobileSource&&button.id==='outlook-calendar-sync';
 const label=syncing?'Outlook 同步':file?'导入'+sourceLabels[key]:'重新读取'+sourceLabels[key];
 const controls=document.querySelectorAll('[data-meta="'+key+'"],[data-upload-source="'+key+'"]'
  );
 busySources.add(key);
 for(const control of controls)control.disabled=true;
 status.textContent=label+'中…';
 let syncResult,reloading=false;
 try{
  if(syncing){
   const response=await fetch('api/calendar/outlook-sync',{method:'POST',headers:{'X-Atlas-Write':'1'}});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Outlook 日历导出失败');
   syncResult=result;
  }else if(file){
   const result=await fetch('api/'+route,{method:'PUT',body:await file.text()});
   await requireSourceResponse(result);
  }
  reloading=true;
  await reloadSource(key);
  reportSource(key);
  if(syncing)showSourceToast('Outlook 日历已同步');
  else if(file)showSourceToast(sourceLabels[key]+'已导入');
 }catch(error){
  if(reloading){
   const detail=syncResult?'Outlook 已同步，页面读取失败。请点击「重新读取」。'
    :file?'文件已导入，页面读取失败。请点击「重新读取」。':label+'失败：'+error.message+'。'+sourceErrorHelp(key,error);
   reportSource(key,error,detail);
  }else{
   const help=syncing?'请打开经典版 Outlook，确认默认日历已同步后重试。也可导出 ICS 并手动选择。'
    :sourceErrorHelp(key,error);
   status.textContent=label+'失败：'+error.message+'。'+help;
  }
 }finally{
  busySources.delete(key);
  for(const control of controls)control.disabled=false;
 }
}
let sourceToastTimer;
function showSourceToast(message){
 const toast=$('app-toast');
 clearTimeout(sourceToastTimer);
 toast.textContent=message;
 sourceToastTimer=setTimeout(()=>{toast.textContent='';},3200);
}
for(const button of document.querySelectorAll('[data-meta]')){
 button.onclick=()=>updateSource(button.dataset.meta,button);
}
if(mobileImport)for(const button of document.querySelectorAll('[data-upload-source]')){
 const key=button.dataset.uploadSource;
 const input=document.createElement('input');
 input.type='file';
 input.accept=importTypes[key].accept;
 input.hidden=true;
 input.onchange=()=>{
  const file=input.files[0];
  input.value='';
  if(file)void updateSource(key,button,file);
 };
 button.after(input);
 button.onclick=()=>input.click();
}


function progressTarget(){return document.querySelector('#annual-review[open]')?$('annual-status'):$('mapnotice');}
async function fetchJsonWithProgress(url,label){
 const response=await fetch(url);
 if(!response.ok)throw Error(label+'读取失败');
 const total=Number(response.headers?.get?.('Content-Length'))||0;
 const target=progressTarget();
 if(!response.body||typeof response.body.getReader!=='function'){
  const data=await response.json(); if(target)target.textContent=''; return data;
 }
 const reader=response.body.getReader(),chunks=[]; let received=0;
 while(true){
  const {done,value}=await reader.read(); if(done)break;
  chunks.push(value); received+=value.length;
  if(target)target.textContent='正在加载'+label+'… '+(total?Math.round(received/total*100)+'%（'+Math.round(received/1024)+'KB / '+Math.round(total/1024)+'KB）':'已加载 '+Math.round(received/1024)+'KB');
 }
 const bytes=new Uint8Array(received); let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 const data=JSON.parse(new TextDecoder().decode(bytes));
 if(target)target.textContent='';
 return data;
}
async function loadCityBoundaries(){
 if(cityBoundaries)return;
 cityBoundaryRequest??=fetchJsonWithProgress('data/city-boundaries.json','城市边界').then(async data=>{
  cityBoundaries=data;
  cities=cityBoundaries.features.map(f=>f.properties).filter(p=>p.center);
  setupGaz();
  cache.clear();
 }).finally(()=>{cityBoundaryRequest=null;});
 await cityBoundaryRequest;
}
let chinaRequest,worldRequest;
function loadChina(){
 if(china)return Promise.resolve(china);
 chinaRequest??=fetch('data/china.json').then(response=>{
  if(!response.ok)throw Error('全国底图读取失败');
  return response.json();
 }).then(data=>{
  china=data;
  setupGaz();
  cache.clear();
  return data;
 }).finally(()=>{chinaRequest=null;});
 return chinaRequest;
}
async function loadMainMap(){
 if($('map-body').hidden)return;
 const level=mapLevel(),chinaWasReady=Boolean(china);
 if(level==='place'){
  renderMapResults(true);
  if(chinaWasReady)return;
 }else{
  draw();
  $('mapnotice').textContent='正在加载地图…';
 }
 try{
  if(level==='country'&&!world)worldRequest??=fetchJsonWithProgress('data/world.json','国家边界').then(data=>{
   world=data;
   setupGaz();
   cache.clear();
  }).finally(()=>{worldRequest=null;});
  await Promise.all([loadChina(),level==='country'?worldRequest:null]);
 }catch{
  if(!$('map-body').hidden&&mapLevel()===level)$('mapnotice').textContent='地图数据读取失败。请检查网络，然后收起再展开地点面板。';
  return;
 }
 if($('map-body').hidden||mapLevel()!==level)return;
 if(level==='shanghai')await enterShanghaiMap();
 else renderMapResults(true);
}
function cityFeatures(){
 return cityBoundaries?.features||[...cityBoundaryParts.values()].flatMap(part=>part.features);
}
let visitedCityRequest;
function loadVisitedCityBoundaries(){
 if(cityBoundaries||visitedCityRequest)return;
 const needIndex=!cities.length;
 const loadIndex=async()=>{
  if(!needIndex)return;
  cityIndexRequest??=fetch('data/city-index.json').then(async response=>{
   if(!response.ok)throw Error('城市索引读取失败');
   cities=await response.json();
   setupGaz();
   cache.clear();
  }).finally(()=>{cityIndexRequest=null;});
  await cityIndexRequest;
 };
 visitedCityRequest=(async()=>{
  await loadIndex();
  if(cityBoundaries||mapLevel()!=='city')return false;
  const names=new Set(counts('places').map(([name])=>pos(name)?.province));
  const codes=china.features.filter(f=>names.has(f.properties.name))
   .map(f=>String(f.properties.adcode).slice(0,2))
   .filter(code=>!cityBoundaryParts.has(code));
  await Promise.all(codes.map(async code=>{
   const response=await fetch('data/cities/'+code+'.json');
   if(response.status===404){cityBoundaryParts.set(code,{features:[]});return;}
   if(!response.ok)throw Error('已到访城市边界读取失败');
   cityBoundaryParts.set(code,await response.json());
  }));
  return needIndex||codes.length>0;
 })().then(changed=>{
  visitedCityRequest=null;
  if(changed){
   cache.clear();
   if(mapLevel()==='city'){buildPoints();drawOverview();}
  }
 }).catch(error=>{
  visitedCityRequest=null;
  if(mapLevel()==='city')$('mapnotice').textContent=error.message;
 });
}
function annualYears(){
 const now=new Date().getFullYear();
 ensureTimelineYears();
 return source.length?{min:yearMin,max:Math.max(now,yearMax)}:{min:now,max:now};
}
let annualAvailableYears=[];
function renderAnnualYearSelect(year,custom){
 const select=$('annual-year-select');
 select.innerHTML='<option value="range">跨年统计</option>'+
  annualAvailableYears.map(value=>'<option value="'+value+'">'+value+'年</option>').join('');
 select.value=custom?'range':String(year);
}
function reviewEvents(from,to,includeOverlapping=false){
 ensureTimelineYears();
 const inRange=event=>event.start<=to&&(event.start>=from||includeOverlapping&&event.end>from);
 if(from>=new Date(yearMin,0,1)&&to<new Date(yearMax+1,0,1)){
  ensureTimeline();
  return timelineEvents.filter(inRange);
 }
 const events=expand(source,from,to,$('recurring').checked).events;
 return applyRules(events,rules,$('exclude').checked).events.filter(inRange);
}
let tripEvents=[],tripMap,tripMarkers,tripRoutes,tripLayerControl,tripShareData,tripTileLayer;
const tripHiddenPlaces=new Map();
let tripExportView;
const tripExportSize=420;
let tripLinesEnabled=true;
const tripColors=['#3d664e','#315987','#874939','#695087','#856020','#2e6a71'];
function tripProviderKey(){
 const stored=localStorage.getItem('atlas-trip-provider');
 return Object.hasOwn(basemaps,stored)?stored:'osm';
}
function setTripProvider(key){
 if(!Object.hasOwn(basemaps,key))key='osm';
 localStorage.setItem('atlas-trip-provider',key);
 if(!tripMap)return;
 if(tripTileLayer)tripMap.removeLayer(tripTileLayer);
 const {url,options}=basemaps[key];
 tripTileLayer=L.tileLayer(url,{maxZoom:18,...options}).addTo(tripMap);
}
function setupDesktopTypography(){
 if(mobileSource)return;
 const size=$('ui-font-size');
 size.innerHTML=Array.from({length:7},(_,i)=>{
  const value=12+i;
  return '<option value="'+value+'">'+value+' px</option>';
 }).join('');
 const savedSize=Number(localStorage.getItem('atlas-ui-font-size'));
 size.value=Number.isInteger(savedSize)&&savedSize>=12&&savedSize<=18?String(savedSize):'15';
 const apply=()=>{
  document.body.style.setProperty('--app-font-size',size.value+'px');
  scheduleSectionTools();
 };
 size.onchange=()=>{
  localStorage.setItem('atlas-ui-font-size',size.value);
  apply();
 };
 apply();
 $('desktop-typography').hidden=false;
}
function tripDayLabel(day){
 if(day.number===null)return day.label;
 const [,month,date]=day.label.split('-').map(Number);
 const weekday='日一二三四五六'[new Date(day.label+'T00:00:00Z').getUTCDay()];
 return 'Day '+day.number+'：'+month+'月'+date+'日（'+weekday+'）';
}
function tripTabLabel(day){
 if(day.number===null)return E(day.label);
 const [,month,date]=day.label.split('-').map(Number);
 return '<span class="trip-date-long">'+month+'月'+date+'日</span><span class="trip-date-short">'+month+'/'+date+'</span>';
}
const tripDayColor=day=>day.number===null?'#6b6761':tripColors[(day.number-1)%tripColors.length];
function tripDayBadge(number){
 if(number===null)return '?';
 if(number<=20)return String.fromCharCode(0x245f+number);
 if(number<=35)return String.fromCharCode(0x323c+number);
 if(number<=50)return String.fromCharCode(0x328d+number);
 return '('+number+')';
}
function updateTripLines(){
 if(!tripRoutes)return;
 if(tripLinesEnabled)tripRoutes.addTo(tripMap);
 else tripMap.removeLayer(tripRoutes);
}
function fitTripMap(map,points,padding,maxZoom){
 map.invalidateSize({pan:false,animate:false});
 map.fitBounds(points.map(point=>point.coord),{padding:[padding,padding],maxZoom,animate:false});
}
const tripResize=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
 tripMap?.invalidateSize({pan:false,animate:false});
}):null;
function addTripRoutes(lines,layer){
 for(const {route,color} of lines){
  L.polyline(route,{color,weight:3,opacity:.82,dashArray:'7 5',className:'trip-route-line',interactive:false}).addTo(layer);
 }
}
function addTripPins(points,layer){
 for(const {coord,badges,labels} of points){
  const html=[...badges].map(([number,color])=>'<span class="trip-pin-badge" style="background:'+color+'">'+number+'</span>').join('');
  const width=badges.size*22+(badges.size-1)*2;
  const names=[...labels];
  const icon=L.divIcon({className:'trip-pin',html,iconSize:[width,22],iconAnchor:[width/2,11]});
  const marker=L.marker(coord,{icon,alt:names.join('、')});
  const hint=$('trip-point-hint'),container=$('trip-map');
  const show=event=>{
   if(event.originalEvent)showMapHint(hint,container,event.originalEvent,names.join('\n'));
  };
  marker.on('mouseover mousemove',event=>{if(!isMapTouch(event.originalEvent))show(event);});
  marker.on('mouseout',()=>{hint.hidden=true;});
  marker.on('click',event=>{stopVisitEvent(event.originalEvent);show(event);});
  marker.addTo(layer);
 }
}
function tripDayKey(day){return day.number===null?day.label:'#'+day.number;}
function renderTripDays(days,overview,hiddenByDay){
 const list=$('trip-locations');
 const groups=days.map(day=>{
  const hiddenSet=hiddenByDay.get(tripDayKey(day));
  return {day,label:tripDayLabel(day),color:tripDayColor(day),locations:day.places.map(name=>{
   const position=pos(name);
   return {name,position,located:position?.precision==='exact'&&validCoord(position),hidden:Boolean(hiddenSet&&hiddenSet.has(name))};
  })};
 });
 list.innerHTML=groups.map(({day,label,color,locations})=>{
  const stops=locations.map(({name,located,hidden})=>located
   ?'<li><button type="button" class="trip-place-toggle" title="切换地图显示" data-trip-place="'+E(name)+'" data-trip-day="'+E(tripDayKey(day))+'" aria-pressed="'+(!hidden)
    +'"><span>'+E(name)+'</span><small aria-hidden="true">已隐藏</small></button></li>'
   :'<li class="trip-place-unlocated">'+E(name)+' <small>未定位</small></li>').join('');
  return '<details class="trip-group" open><summary><i style="background:'+color+'" aria-hidden="true"></i>'+E(label)
   +'</summary>'+(stops?'<ol>'+stops+'</ol>':'<p>暂无地点记录。</p>')+'</details>';
 }).join('');
 list.scrollTop=0;
 list.onclick=event=>{
  const button=event.target.closest('[data-trip-place]');
  if(!button)return;
  const {tripPlace:name,tripDay:dayKey}=button.dataset;
  let set=hiddenByDay.get(dayKey);
  if(!set){set=new Set();hiddenByDay.set(dayKey,set);}
  const hidden=!set.has(name);
  if(hidden)set.add(name);else set.delete(name);
  const group=groups.find(item=>tripDayKey(item.day)===dayKey);
  const location=group?.locations.find(item=>item.name===name);
  if(location)location.hidden=hidden;
  for(const control of list.querySelectorAll('[data-trip-place]')){
   if(control.dataset.tripPlace===name&&control.dataset.tripDay===dayKey)control.setAttribute('aria-pressed',String(!hidden));
  }
  renderTripMap(groups,overview,false);
 };
 renderTripMap(groups,overview,true);
}
function renderTripMap(groups,overview,refit){
 const canvas=$('trip-map');
 $('trip-point-hint').hidden=true;
 tripMarkers?.clearLayers();
 tripRoutes?.clearLayers();
 const pointsByCoordinate=new Map(),lines=[];
 for(const {day,color,locations} of groups){
  const route=[];
  for(const [index,{name,position,located,hidden}] of locations.entries()){
   if(located&&!hidden){
    const coord=[position.lat,position.lon],key=coord.join(',');
    const number=overview?(day.number??'?'):index+1;
    if(!pointsByCoordinate.has(key))pointsByCoordinate.set(key,{coord,badges:new Map(),labels:new Set()});
    const point=pointsByCoordinate.get(key);
    point.badges.set(number,color);
    point.labels.add(overview?tripDayBadge(day.number)+' '+name:name);
    route.push(coord);
   }
  }
  if(day.number!==null&&route.length>1)lines.push({route,color,number:day.number});
 }
 const points=[...pointsByCoordinate.values()];
 const shareGroups=groups.map(group=>({...group,locations:group.locations
  .flatMap((location,index)=>location.hidden?[]:[{...location,number:index+1}])}));
 tripShareData={groups:shareGroups,points,lines,overview};
 updateTripShareControls();
 const hasLocations=groups.some(group=>group.locations.length);
 const hasLocatedStops=groups.some(group=>group.locations.some(location=>location.located));
 canvas.hidden=!points.length;
 $('trip-status').textContent=!hasLocations?'暂无地点记录。':points.length?''
  :hasLocatedStops?'当前没有显示在地图上的地点。':'暂无已定位的地点。';
 if(!points.length)return;
 const initialize=!tripMap;
 if(initialize){
  tripMap=L.map('trip-map',{zoomAnimation:false,fadeAnimation:false,scrollWheelZoom:false}).setView(points[0].coord,14);
  tripMap.on('click dragstart zoomstart',()=>{$('trip-point-hint').hidden=true;});
  tripResize?.observe(canvas);
  tripRoutes=L.layerGroup();
  tripMarkers=L.layerGroup().addTo(tripMap);
  const layerMenu=L.control({position:'topright'});
  layerMenu.onAdd=()=>{
   tripLayerControl=createMapLayerMenu('trip-layer-control',[['routes','连线']],()=>tripLinesEnabled,
    (_,checked)=>{tripLinesEnabled=checked;},updateTripLines);
   const basemap=document.createElement('div');
   basemap.className='map-basemap-control';
   basemap.innerHTML='<label for="trip-provider">底图</label><select id="trip-provider">'+basemapOptions+'</select>';
   const select=basemap.querySelector('select');
   select.value=tripProviderKey();
   select.onchange=()=>setTripProvider(select.value);
   tripLayerControl.append(basemap);
   return tripLayerControl;
  };
  layerMenu.addTo(tripMap);
 }
 tripLayerControl.hidden=false;
 const routeOption=tripLayerControl.querySelector('[name="routes"]');
 if(routeOption)routeOption.disabled=!lines.length;
 addTripRoutes(lines,tripRoutes);
 updateTripLines();
 addTripPins(points,tripMarkers);
 if(initialize||refit)fitTripMap(tripMap,points,24,15);
 if(initialize){
  setTripProvider(tripProviderKey());
 }
}
function renderTrip(event){
 const title=$('trip-title'),summary=$('trip-summary'),tabs=$('trip-day-tabs');
 const nav=$('trip-day-nav');
 $('trip-share').hidden=!event;
 title.textContent=event?.title||'旅游行程';
 if(!event){
  nav.hidden=true;
  summary.innerHTML='';
  tabs.innerHTML='';
  renderTripDays([],true,new Map());
  $('trip-status').textContent='日历里没有识别到「××之旅」事件。';
  return;
 }
 const {start,end,days}=tripDetails(event);
 const key=eventKey(event);
 if(!tripHiddenPlaces.has(key))tripHiddenPlaces.set(key,new Map());
 const hiddenByDay=tripHiddenPlaces.get(key);
 summary.innerHTML='<span>'+E(tripDateRange(start,end))+'</span>'
  +(event.partners.length?'<span class="trip-partners" aria-label="'+E('同伴：'+event.partners.join('、'))+'">'
   +entityIcon('person')+event.partners.map(name=>'<span>'+E(name)+'</span>').join(' ')+'</span>':'');
 const overview=start!==end;
 nav.hidden=!overview;
 tabs.innerHTML=overview?'<button type="button" data-trip-day="-1" class="active">总览</button>'
  +days.map((day,i)=>'<button type="button" data-trip-day="'+i+'" aria-label="'+E(tripDayLabel(day))+'">'+tripTabLabel(day)+'</button>').join(''):'';
 nav.scrollLeft=0;
 setupSlidingTabs(tabs.querySelectorAll('[data-trip-day]'),button=>{
  const index=Number(button.dataset.tripDay);
  renderTripDays(index===-1?days:[days[index]],index===-1,hiddenByDay);
  button.scrollIntoView({block:'nearest',inline:'nearest'});
  return $('trip-locations');
 });
 renderTripDays(days,overview,hiddenByDay);
}
function clearTripExportMap(){
 tripExportView?.map.remove();
 tripExportView=null;
}
function prepareTripExportMap(data){
 if(tripExportView?.data===data)return tripExportView;
 clearTripExportMap();
 const element=$('trip-export-map');
 element.style.width=element.style.height=tripExportSize+'px';
 const map=L.map(element,{zoomAnimation:false,fadeAnimation:false,zoomControl:false,attributionControl:false,boxZoom:false,
  scrollWheelZoom:false,doubleClickZoom:false,dragging:false,touchZoom:false,keyboard:false,zoomSnap:.25});
 const {url,options,exportCredit}=basemaps[tripProviderKey()];
 const view={map,data,credit:exportCredit};
 tripExportView=view;
 fitTripMap(map,data.points,28,15);
 view.tiles=L.tileLayer(url,{maxZoom:18,...options,crossOrigin:true}).addTo(map);
 return view;
}
async function updateTripShareControls(){
 const data=tripShareData,event=tripEvents[Number($('trip-choice').value)];
 if(!reportPreviewDialog.open||$('trip-share-options').hidden||!data||!event)return;
 const {groups,points,lines,overview}=data;
 const mapOption=$('trip-share-map'),lineOption=$('trip-share-lines');
 const showPlaces=$('trip-share-places').checked;
 mapOption.disabled=!showPlaces||!points.length;
 const showMap=!mapOption.disabled&&mapOption.checked;
 lineOption.disabled=!showMap||!lines.length;
 const routes=!lineOption.disabled&&lineOption.checked?lines:[];
 const partners=$('trip-share-people').checked?event.partners:[];
 await prepareReportPreview(async current=>{
  if(!showMap)clearTripExportMap();
  const view=showMap?prepareTripExportMap(data):null;
  const {drawTripShare,captureTripMap}=await import('./lib/trip-share.js');
  if(!current())return;
  if(view)view.capture??=captureTripMap(view.map,view.tiles,view.credit);
  const mapImage=view?await view.capture:null;
  if(!current())return;
  const {start,end}=tripDates(event);
  const dates=overview?tripDateRange(start,end):groups[0]?.day.label;
  const {dark:deep,muted,soft,accent}=palettes[currentTheme];
  const title=tripPlace(event);
  const canvas=drawTripShare({title,dates,partners,groups,points,lines:routes,overview,showPlaces,showMap,
   palette:{deep,muted,soft,accent},mapImage});
  const selected=overview?start:groups[0]?.day.label||start;
  const filename=tripShareFilename(title,selected,overview?end:selected);
  return {canvas,filename,label:title+'行程分享图',notice:showMap&&!mapImage?'底图暂不可用，已保留点位。':''};
 },()=>{
  clearTripExportMap();
  return showMap?'未能生成带地图的预览。可取消「地图」后重新生成。':
   '未能生成预览。请关闭导出预览，再从行程重新打开。';
 });
}
$('trip-share').onclick=()=>{
 $('trip-share-people').checked=false;
 $('trip-share-lines').checked=tripLinesEnabled;
 openReportPreview('行程 PNG 预览',true);
 updateTripShareControls();
};
for(const id of ['trip-share-places','trip-share-map','trip-share-lines','trip-share-people'])$(id).onchange=updateTripShareControls;
let tripOpenRequest=0;
async function openTrips(selected){
 const request=++tripOpenRequest;
 ensureTimeline();
 tripEvents=timelineEvents.filter(isTrip);
 let index=selected?tripEvents.findIndex(event=>event.uid===selected.uid&&+event.start===+selected.start):0;
 if(index<0){
  tripEvents=[selected,...tripEvents];
  index=0;
 }
 const choice=$('trip-choice');
 choice.hidden=!tripEvents.length;
 choice.innerHTML=tripEvents.map((event,i)=>'<option value="'+i+'">'+E(tripSelectLabel(event))+'</option>').join('');
 choice.value=String(index);
 const dialog=$('trip-dialog');
 rememberFootprintPosition();
 if(!dialog.open)dialog.showModal();
 $('trips').setAttribute('aria-pressed','true');
 if(!china&&tripEvents.length){
  choice.disabled=true;
  $('trip-share').hidden=true;
  $('trip-day-nav').hidden=true;
  $('trip-status').textContent='正在加载行程地点…';
  try{await loadChina();}catch{}
  if(!dialog.open||request!==tripOpenRequest)return;
 }
 choice.disabled=false;
 renderTrip(tripEvents[index]);
}
$('trips').onclick=()=>openTrips();
$('trip-choice').onchange=()=>renderTrip(tripEvents[Number($('trip-choice').value)]);
$('trip-close').onclick=()=>$('trip-dialog').close();
$('trip-dialog').onclose=()=>{
 if($('trip-dialog').open)return;
 restoreFootprintPosition();
 $('trips').setAttribute('aria-pressed','false');
 tripHiddenPlaces.clear();
 tripResize?.disconnect();
 if(tripMap)tripMap.remove();
 tripMap=tripMarkers=tripRoutes=tripLayerControl=tripShareData=tripTileLayer=null;
};
setupDesktopTypography();
setupSplitter();
const reviewDateFormat=date=>date.getFullYear()+'年'+(date.getMonth()+1)+'月'+date.getDate()+'日';
function reviewPeriod(from,to,custom){
 const start=new Date(from+'T00:00:00'),end=new Date(to+'T23:59:59.999');
 if(!from||!to||isNaN(start)||isNaN(end)||start>end)return null;
 const heading=custom?'跨年统计':start.getFullYear()+' 年度回顾';
 const filename=custom?'跨年统计_'+from+'_'+to:start.getFullYear()+'-年度回顾';
 return {start,end,heading,filename,custom,dates:custom?reviewDateFormat(start)+' – '+reviewDateFormat(end):''};
}
function previousReviewYear(date){
 const year=date.getFullYear()-1,month=date.getMonth();
 const day=Math.min(date.getDate(),new Date(year,month+1,0).getDate());
 return new Date(year,month,day,date.getHours(),date.getMinutes(),date.getSeconds(),date.getMilliseconds());
}
let shanghaiLandmarks,shanghaiLandmarkRequest,shanghaiBase,shanghaiLayerControl,domesticLayerControl;
function createMapLayerMenu(className,options,isChecked,onChange,redraw=draw){
 const control=L.DomUtil.create('details','leaflet-control map-layer-control '+className);
 control.hidden=true;
 control.innerHTML='<summary>图层</summary><div>'+options.map(([key,label,group])=>
  '<label><input type="'+(group?'radio':'checkbox')+'" name="'+(group||key)+'"'+
  (group?' value="'+key+'"':'')+'> '+label+'</label>').join('')+'</div>';
 const optionKey=input=>input.type==='radio'?input.value:input.name;
 for(const input of control.querySelectorAll('input'))input.checked=isChecked(optionKey(input));
 control.addEventListener('change',event=>{
  if(event.target.tagName==='SELECT')return;
  onChange(optionKey(event.target),event.target.checked);
  redraw();
 });
 L.DomEvent.disableClickPropagation(control);
 L.DomEvent.disableScrollPropagation(control);
 return control;
}
const placeLayerMenu=L.control({position:'topright'});
placeLayerMenu.onAdd=()=>{
 placeToggles=createMapLayerMenu('place-layer-control',[['heatmap','热力图'],['aggregate','聚合']],
  name=>placeLayerOptions[name],(name,checked)=>{placeLayerOptions[name]=checked;});
 const basemap=$('place-basemap-control');
 basemap.classList.add('map-basemap-control');
 placeToggles.append?.(basemap);
 basemap.hidden=false;
 return placeToggles;
};
placeLayerMenu.addTo(map);
const domesticLayerMenu=L.control({position:'topright'});
domesticLayerMenu.onAdd=()=>{
 domesticLayerControl=createMapLayerMenu('domestic-layer-control',
  [['province','按省份','domestic-view'],['city','按城市','domestic-view'],
   ['all-boundaries','全部边界'],['highlight-provinces','高亮到访省份']],
  key=>key==='all-boundaries'?allCityBorders:key==='highlight-provinces'?highlightCityProvinces:key===domesticLevel,
  (name,checked)=>{
   if(isDomesticLevel(name)){
    domesticLevel=name;
    buildPoints();
    return;
   }
   if(name==='highlight-provinces'){
    highlightCityProvinces=checked;
    return;
   }
   allCityBorders=checked;
   if(!checked||cityBoundaries)return;
   loadCityBoundaries().then(()=>{
    if(mapLevel()==='city'){buildPoints();draw();}
   }).catch(error=>{
    allCityBorders=false;
    domesticLayerControl.querySelector('[name="all-boundaries"]').checked=false;
    if(mapLevel()==='city')$('mapnotice').textContent=error.message;
   });
  });
 return domesticLayerControl;
};
domesticLayerMenu.addTo(map);
const shanghaiToggles=L.control({position:'topright'});
shanghaiToggles.onAdd=()=>{
 shanghaiLayerControl=createMapLayerMenu('shanghai-layer-control',
  [['metro','轨道交通'],['roads','主要道路'],['boundaries','区行政边界'],['landmarks','主要地标'],['aggregate','聚合地点']],
  name=>shanghaiLayerOptions[name],(name,checked)=>{
   shanghaiLayerOptions[name]=checked;
   localStorage.setItem('atlas-shanghai-layers',JSON.stringify(shanghaiLayerOptions));
  });
 return shanghaiLayerControl;
};
shanghaiToggles.addTo(map);
async function loadShanghaiLandmarks(){
 if(shanghaiLandmarks)return;
 shanghaiLandmarkRequest??=fetch('data/shanghai-landmarks.json').then(async response=>{
  if(!response.ok)throw Error('上海地图数据读取失败');
  shanghaiLandmarks=await response.json();
 }).finally(()=>{shanghaiLandmarkRequest=null;});
 await shanghaiLandmarkRequest;
}
const shanghaiAttribution='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">'+mapAttribution+'</a>';
const shanghaiLabelZoom=14,shanghaiStationZoom=14;
function createShanghaiStations(data){
 const routes=new Map(data.metro.map(line=>[line.ref,line]));
 return L.layerGroup(data.stations.flatMap(({name,platforms})=>platforms.map(({ref,coordinates:[lon,lat]})=>{
  const {name:lineName,color}=routes.get(ref);
  return L.circleMarker([lat,lon],{radius:3,color,weight:1,fillColor:'#fff',fillOpacity:1})
   .bindTooltip(E(name)+' · '+E(lineName),{direction:'top',offset:[0,-4]});
 })));
}
function syncShanghaiStations(){
 const stations=shanghaiBase?.stations;
 if(!stations)return;
 const zoom=map.getZoom();
 const visible=mapLevel()==='shanghai'&&shanghaiLayerOptions.metro&&zoom>=shanghaiStationZoom;
 if(visible&&!map.hasLayer(stations)){
  stations.addTo(map);
 }
 if(!visible&&map.hasLayer(stations))stations.remove();
}
function renderShanghaiFeatureLabels(placed,size){
 if(!shanghaiLandmarks)return;
 const zoom=map.getZoom();
 if(shanghaiLayerOptions.metro&&zoom>=shanghaiStationZoom&&shanghaiBase){
  shanghaiBase.stations.eachLayer(marker=>{
   const {x,y}=map.latLngToContainerPoint(marker.getLatLng());
   if(x>=0&&x<=size.x&&y>=0&&y<=size.y)placed.push({x,y,w:8,h:8});
  });
 }
 const available=({x,y,w,h})=>x>w/2+4&&x<size.x-w/2-4&&y>h/2+4&&y<size.y-h/2-4&&
  !placed.some(p=>Math.abs(p.x-x)<(p.w+w)/2+4&&Math.abs(p.y-y)<((p.h||16)+h)/2+2);
 function addLabel(name,point,angle,box,className){
  placed.push(box);
  const icon=L.divIcon({className:'shanghai-feature-label '+className,
   html:'<span style="transform:translate(-50%,-50%) rotate('+angle+'deg)">'+E(name)+'</span>',
   iconSize:[0,0],iconAnchor:[0,0]});
  regionLabels.push(L.marker(map.containerPointToLatLng(point),{pane:regionLabelPane,icon,interactive:false,keyboard:false}).addTo(map));
 }
 if(shanghaiLayerOptions.landmarks){
  for(const {name,coordinates:[lon,lat]} of shanghaiLandmarks.landmarks){
   const {x,y}=map.latLngToContainerPoint([lat,lon]);
   const box={x,y:y-13,w:name.length*11+6,h:13};
   if(available(box))addLabel(name,[x,y-13],0,box,'landmark-label');
  }
 }
 if(zoom>=13)for(const {name,lines} of shanghaiLandmarks.rivers)addLineLabel(name,lines,'river-label');
 if(zoom<shanghaiLabelZoom)return;
 if(shanghaiLayerOptions.metro){
  for(const {name,lines,sharedLines,branching} of shanghaiLandmarks.metro){
   if(branching){
    for(const line of lines)addLineLabel(name,[line],'rail-label');
   }else if(!addLineLabel(name,lines,'rail-label')){
    addLineLabel(name,sharedLines,'rail-label');
   }
  }
 }
 if(shanghaiLayerOptions.roads){
  const features=shanghaiLandmarks.features;
  for(const {name,lines} of [...features.filter(f=>f.crossing),...features.filter(f=>!f.crossing)]){
   addLineLabel(name,lines,'road-label');
  }
 }
 function addLineLabel(name,lines,className){
  const w=name.length*11+4,h=13;
  let best, distance=Infinity;
  for(const line of lines){
   let prev=map.latLngToContainerPoint([line[0][1],line[0][0]]);
   for(let i=1;i<line.length;i++){
    const [lon,lat]=line[i];
    const next=map.latLngToContainerPoint([lat,lon]);
    const dx=next.x-prev.x,dy=next.y-prev.y;
    const from=prev;
    prev=next;
    const length=Math.hypot(dx,dy);
    if(length<10)continue;
    const t=Math.max(.15,Math.min(.85,((size.x/2-from.x)*dx+(size.y/2-from.y)*dy)/length**2));
    const x=from.x+t*dx,y=from.y+t*dy;
    const box={x,y,w:(w*Math.abs(dx)+h*Math.abs(dy))/length,h:(w*Math.abs(dy)+h*Math.abs(dx))/length};
    const score=Math.hypot(x-size.x/2,y-size.y/2);
    if(score>=distance||!available(box))continue;
    const angle=(Math.atan2(dy,dx)*180/Math.PI+270)%180-90;
    best={x,y,angle,box};
    distance=score;
   }
  }
  if(best)addLabel(name,[best.x,best.y],best.angle,best.box,className);
  return Boolean(best);
 }
}
function drawShanghaiOverview(){
 if(!china||!cityBoundaries||!shanghaiLandmarks)return;
 overviewLevel='shanghai';
 $('map').classList.add('shanghai-overview');
 map.setMinZoom(7);
 map.setMaxZoom(18);
 if(!shanghaiBase){
  const features=shanghaiDistricts(cityBoundaries);
  const districts={type:'FeatureCollection',features};
  const districtOptions={coordsToLatLng:([lon,lat])=>L.latLng(...gcjToWgs(lat,lon)),interactive:false};
  const land=L.geoJSON(districts,{...districtOptions,style:{stroke:false,fillOpacity:1}});
  const borders=L.geoJSON(districts,{...districtOptions,style:{weight:.8,dashArray:'4 4',fill:false}});
  const toLatLng=lines=>lines.map(line=>line.map(([lon,lat])=>[lat,lon]));
  const {waterAreas,features:landmarks}=shanghaiLandmarks;
  const water=L.layerGroup(waterAreas.map(rings=>L.polygon(toLatLng(rings),{
    color:'#a7bdcc',weight:.5,fillColor:'#a7bdcc',fillOpacity:1,interactive:false
   })),{attribution:shanghaiAttribution});
  const roads=L.featureGroup(landmarks.filter(({kind,crossing})=>kind==='road'&&!crossing)
   .map(({lines})=>L.polyline(toLatLng(lines),{weight:2.1,opacity:.9,interactive:false})));
  const crossings=L.featureGroup(landmarks.filter(({crossing})=>crossing)
   .map(({name,lines,crossing})=>L.polyline(toLatLng(lines),{
    weight:2.1,opacity:.9,dashArray:crossing==='tunnel'?'3 3':null
   }).bindTooltip(E(name),{sticky:true})));
  const metro=L.layerGroup(shanghaiMetroLayers(shanghaiLandmarks).map(({name,color,lines,shared,railway,dashArray})=>{
   const striped=shared||railway;
   return L.polyline(toLatLng(lines),{
    color,weight:striped?2.1:1.65,opacity:striped?1:.85,lineCap:striped?'butt':'round',dashArray
   }).bindTooltip(E(name),{sticky:true});
  }));
  const stations=createShanghaiStations(shanghaiLandmarks);
  const symbols={airport:'✈',station:'<span class="shanghai-rail-station-symbol" aria-hidden="true"></span>',attraction:'◆'};
  const landmarksLayer=L.layerGroup(shanghaiLandmarks.landmarks.map(({name,kind,coordinates:[lon,lat]})=>{
   const icon=L.divIcon({className:'shanghai-landmark-icon '+kind,html:symbols[kind],iconSize:[13,13],iconAnchor:[6.5,6.5]});
   return L.marker([lat,lon],{pane:regionLabelPane,icon}).bindTooltip(E(name),{direction:'right'});
  }));
  shanghaiBase={land,borders,water,roads,crossings,metro,stations,landmarks:landmarksLayer};
 }
 const {land,borders,water,roads,crossings,metro,landmarks}=shanghaiBase;
 const theme=colors();
 const waterColor=nightMode?'#27414e':'#a7bdcc';
 land.setStyle({fillColor:theme.soft});
 water.eachLayer(layer=>layer.setStyle({color:waterColor,fillColor:waterColor}));
 borders.setStyle({color:theme.mid});
 roads.setStyle({color:theme.mid});
 crossings.setStyle({color:theme.mid});
 const layers=[land];
 if(shanghaiLayerOptions.boundaries)layers.push(borders);
 layers.push(water);
 if(shanghaiLayerOptions.roads)layers.push(roads,crossings);
 if(shanghaiLayerOptions.metro)layers.push(metro);
 if(shanghaiLayerOptions.landmarks)layers.push(landmarks);
 for(const layer of layers)layer.addTo(map);
 overviewLayers.push(...layers);
 boundaryLayer=land;
 const places=new Map(counts('places'));
 const mapPlaces=annualVisits(places.keys()).shanghaiPoints;
 const visits=shanghaiLayerOptions.aggregate
  ?visitClusters({...placeClusterOptions,maxClusterRadius:36,clusterPane:shanghaiClusterPane}):L.layerGroup();
 const markers=[];
 for(const {name,lat,lon} of mapPlaces){
  const count=places.get(name);
  const marker=L.marker([lat,lon],{icon:placeVisitIcon(placeMarkerGlyph(name))});
  markerNames.set(marker,name);
  bindMapVisit(marker,name+' · '+count+' 次',()=>setEntityFilter('places',name),()=>({name,count,names:new Set([name])}));
  markers.push(marker);
 }
 if(shanghaiLayerOptions.aggregate)visits.addLayers(markers);
 else for(const marker of markers)visits.addLayer(marker);
 visits.addTo(map);
 overviewLayers.push(visits);
 renderRegionLabels();
}
const provinceCities=new Set(['北京市','上海市','天津市','重庆市','香港特别行政区','澳门特别行政区']);
function annualVisits(names){
 const visits={countries:new Set(),provinces:new Set(),cities:new Set(),cityPoints:new Map(),shanghaiPoints:[],shanghaiUnlocated:0};
 const provinceNames=china.features.map(f=>f.properties.name).filter(Boolean);
 for(const name of names){
  const row=baseCoords.get(normalizePlace(name));
  const position=pos(name);
  const region={country:row?.country,province:row?.province,city:row?.city,...position};
  const province=provinceNames.find(n=>n===region.province||shortRegionName(n)===shortRegionName(region.province));
  const country=normalizePlace(region.country||(province?'中国':''));
  if(country)visits.countries.add(country);
  const shanghaiAddress=/^(?:中国\s*)?(?:上海市|上海(?=\s|[^\s]{1,6}区))/.test(row?.address?.trim()||'');
  const inShanghai=(!region.country||region.country==='中国')&&(province===shanghaiName||
   !province&&(shortRegionName(region.city)===shortRegionName(shanghaiName)||/^31\d{4}$/.test(row?.adcode||'')||shanghaiAddress));
  if(inShanghai){
   if(position?.precision==='exact')visits.shanghaiPoints.push({name,lat:position.lat,lon:position.lon});
   else visits.shanghaiUnlocated++;
  }
  if(!province||region.country&&region.country!=='中国')continue;
  visits.provinces.add(province);
  if(!region.city)continue;
  if(provinceCities.has(province)){
   visits.cities.add(cityKey(province,province));
   continue;
  }
  const candidates=cityBoundaries.features.filter(f=>f.properties.province===province);
  const feature=candidates.find(f=>f.properties.name===region.city)
   ||candidates.find(f=>f.properties.level==='city'&&shortRegionName(f.properties.name)===shortRegionName(region.city));
  const key=cityKey(province,feature?.properties.name||region.city);
  if(feature){
   visits.cities.add(key);
  }else if(position?.precision==='exact'){
   visits.cities.add(key);
   visits.cityPoints.set(key,position);
  }
 }
 return visits;
}
function annualStats(period){
 const {start,end,custom}=period;
 const splitTrips=$('split-trip-days').checked;
 const candidates=reviewEvents(start,end,splitTrips);
 const evs=candidates.filter(event=>event.start>=start);
 const rows=[...occurrenceDays(candidates,start,end,splitTrips)];
 const mergeSameDay=$('merge-same-day').checked;
 const places=occurrenceCounts(rows,row=>row.places,mergeSameDay);
 const months=Array(12).fill(0);
 for(const {start} of evs)months[start.getMonth()]++;
 const monthlyRows=Array.from({length:12},()=>[]);
 for(const row of rows)monthlyRows[new Date(row.day).getUTCMonth()].push(row);
 const monthDetails=monthlyRows.map(monthRows=>{
  const monthPlaces=occurrenceCounts(monthRows,row=>row.places,mergeSameDay);
  return {days:new Set(monthRows.map(row=>row.day)).size,places:monthPlaces.size,top:reviewTopPlaces(monthPlaces)};
 });
 const visits=annualVisits(places.keys());
 const shanghaiPoints=shanghaiMapPlaces(cityBoundaries,visits.shanghaiPoints,reviewMapOptions.includeChongming);
 const stats=activityStats(evs,rows,places);
 if(!custom){
  ensureTimeline();
  const earlierPlaces=new Set();
  for(const row of occurrenceDays(timelineEvents,new Date(yearMin,0,1),new Date(+start-1),splitTrips)){
   for(const name of row.places)earlierPlaces.add(name);
  }
  const newPlaces=[...places.keys()].filter(name=>!earlierPlaces.has(name)).length;
  const delta=evs.length-reviewEvents(previousReviewYear(start),previousReviewYear(end)).length;
  stats[0]=['事件',evs.length,'('+(delta>0?'+':'')+delta+')','较上年事件数变化'];
  stats[2]=['地点',places.size,'('+newPlaces+')','新到访地点'];
 }
 return {
  ...period,months,monthDetails,visits,shanghaiPoints,stats,
  monthTitle:start.getFullYear()!==end.getFullYear()?'月度分布（按月份汇总）':'月度分布',
  shanghaiCoverage:shanghaiPoints.length+' 个地点',
  shanghaiNote:visits.shanghaiUnlocated?visits.shanghaiUnlocated+' 个地点缺少精确坐标':'',
  coverage:(visits.countries.size>1?visits.countries.size+' 个国家/地区 · ':'')
   +visits.provinces.size+' 个省份 · '+visits.cities.size+' 个城市',
  top:reviewTopPlaces(places)
 };
}
function reviewTopPlaces(places){
 return [...places].sort((a,b)=>b[1]-a[1]).slice(0,5);
}
function setupAnnualMonths(report,highlight,palette,selected){
 const grid=$('annual-months'),title=$('annual-month-heading'),summary=$('annual-month-stats'),list=$('annual-month-places');
 const buttons=[...grid.querySelectorAll('[data-annual-month]')];
 const periodTitle=(report.custom?'统计范围':'全年')+'常去地点 Top 5';
 let shown;
 const show=month=>{
  if(month===shown)return;
  shown=month;
  for(const [index,button] of buttons.entries())button.classList.toggle('active',index===month);
  const detail=report.monthDetails[month];
  title.innerHTML=detail?(month+1)+' 月足迹':(highlight?'<i class="annual-top-dot" style="background:'+palette.highlight+'" aria-hidden="true"></i>':'')+periodTitle;
  summary.hidden=!detail;
  summary.textContent=detail?report.months[month]+' 个事件 · '+detail.days+' 天 · '+detail.places+' 个地点':'';
  list.innerHTML=(detail?.top??report.top).map(([name,total])=>'<div class="annual-row"><span class="annual-name" title="'+E(name)+'">'+E(name)+'</span><b>'+total+'</b></div>').join('')
   ||'<div class="empty">暂无地点记录</div>';
 };
 const sync=()=>{
  for(const [index,button] of buttons.entries())button.setAttribute('aria-pressed',String(index===selected));
  show(selected);
 };
 sync();
 grid.onpointerleave=()=>show(selected);
 grid.onfocusout=event=>{if(!grid.contains(event.relatedTarget))show(selected);};
 for(const [month,button] of buttons.entries()){
  button.onpointerenter=event=>{if(event.pointerType!=='touch')show(month);};
  button.onfocus=()=>{if(button.matches(':focus-visible'))show(month);};
  button.onclick=()=>{
   selected=selected===month?null:month;
   sync();
  };
  button.onkeydown=event=>{
   const next={ArrowLeft:month-1,ArrowRight:month+1,Home:0,End:11}[event.key];
   if(next===undefined)return;
   event.preventDefault();
   buttons[Math.max(0,Math.min(next,11))]?.focus();
  };
 }
 return ()=>selected;
}
function reviewStatCards(stats){
 return stats.map(([label,value,detail,help])=>'<div class="annual-stat"><b>'+value
  +(detail?' <small'+(help?' title="'+E(help)+'" aria-label="'+E(help+' '+detail)+'"':'')+'>'+E(detail)+'</small>':'')
  +'</b><span>'+E(label)+'</span></div>').join('');
}
function editMetroExpense(filename){
 const expense=$('annual-metro-expense'),button=$('annual-metro-edit'),key='atlas-metro-expense:'+filename;
 let amount='';
 try{amount=localStorage.getItem(key)||'';}catch{}
 const display=()=>{
  expense.hidden=true;
  button.hidden=false;
  button.textContent=amount||'—';
  button.setAttribute('aria-label',amount?'编辑地铁费用，当前 '+amount+' 元':'点击填写地铁费用');
 };
 display();
 button.onclick=()=>{
  button.hidden=true;
  expense.hidden=false;
  expense.value=amount;
  expense.focus();
 };
 expense.onblur=()=>{
  if(expense.hidden)return;
  if(expense.validity?.valid===false){
   $('annual-status').textContent='金额须为非负数且最多两位小数，已保留原值。';
  }else{
   amount=expense.value;
   $('annual-status').textContent='';
   try{if(amount)localStorage.setItem(key,amount);else localStorage.removeItem(key);}catch{}
  }
  display();
 };
 expense.onkeydown=event=>{
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  event.stopPropagation();
  event.preventDefault();
  if(event.key==='Escape')expense.value=amount;
  expense.blur();
  button.focus();
 };
 return ()=>amount;
}
let annualMapResize;
function renderAnnual(year,custom=$('annual-year-select').value==='range',selectedMonth=null){
 annualMapResize?.disconnect();
 const overlay=$('annual-review');
 overlay.dataset.year=year;
 const index=annualAvailableYears.indexOf(year);
 $('annual-prev').disabled=index>=annualAvailableYears.length-1;
 $('annual-next').disabled=index<=0;
 $('annual-prev').hidden=$('annual-next').hidden=custom;
 $('annual-range-controls').hidden=!custom;
 $('annual-title').textContent=custom?'跨年统计':year+' 年度回顾';
 renderAnnualYearSelect(year,custom);
 $('annual-status').textContent='';
 const period=custom?reviewPeriod($('annual-range-from').value,$('annual-range-to').value,true)
  :reviewPeriod(year+'-01-01',year+'-12-31',false);
 if(!period){
  $('annual-body').innerHTML='<p class="annual-note">请选择有效的起止日期，结束日期须不早于开始日期。</p>';
  $('annual-export').disabled=true;
  $('annual-export').onclick=null;
  return;
 }
 const report=annualStats(period);
 const topPlaces=new Set(report.top.map(([name])=>name));
 const highlight=report.shanghaiPoints.some(place=>topPlaces.has(place.name));
 const peak=Math.max(1,...report.months);
 const bars=report.months.map((v,i)=>{
  const label=String(v);
  return '<button type="button" class="annual-mbar" data-annual-month="'+i+'" aria-pressed="false" aria-controls="annual-month-detail" aria-label="'+(i+1)+'月，'+v+' 个事件">'
   +'<strong style="--month-count-digits:'+label.length+'">'+label+'</strong><i style="--month-ratio:'+v/peak+'"></i><span>'+(i+1)+'</span></button>';
 }).join('');
 const palette=colors();
 const toggle=(id,key,label,position='')=>'<label class="annual-map-toggle'+(position?' '+position:'')+'">'
  +'<input id="'+id+'" type="checkbox"'+(reviewMapOptions[key]?' checked':'')+'>'+label+'</label>';
 const emphasizeNumbers=text=>text.split(/(\d+)/).map((part,i)=>i%2?'<strong>'+part+'</strong>':E(part)).join('');
 $('annual-body').innerHTML='<div class="annual-map-head"><h3>全国足迹：<span>'+emphasizeNumbers(report.coverage)+'</span></h3>'
  +'<div class="annual-legend">'+annualLegend.map((label,i)=>'<span><i style="background:'+E([palette.soft,palette.mid,palette.accent][i])+'"></i>'+label+'</span>').join('')
  +'</div></div><div class="annual-map-frame"><canvas id="annual-map" role="img" aria-label="'+E('全国足迹，'+report.coverage)+'"></canvas>'
  +'<div class="annual-map-toggles">'+toggle('annual-include-south-china-sea','includeSouthChinaSea','南海诸岛')
  +toggle('annual-focus-visited','focusVisitedCities','聚焦到访')+'</div></div>'
  +'<div class="annual-map-head"><h3>上海足迹：<span>'+emphasizeNumbers(report.shanghaiCoverage)+'</span></h3><span class="annual-map-credit">'+shanghaiAttribution+'</span></div>'
  +'<div class="annual-map-frame"><canvas id="annual-shanghai-map" role="img" aria-label="'+E('上海足迹，'+report.shanghaiCoverage)+'"></canvas>'
  +'<div id="annual-shanghai-tooltip" class="map-point-hint" role="tooltip" hidden></div>'
  +'<div class="annual-map-toggles annual-shanghai-toggles">'+toggle('annual-include-chongming','includeChongming','崇明区')
  +toggle('annual-aggregate-shanghai','aggregateShanghai','聚合地点')+'</div>'
  +toggle('annual-inner-ring','innerRing','内环','annual-map-toggle-east')+'</div>'
  +(report.shanghaiNote?'<p class="annual-note">'+E(report.shanghaiNote)+'</p>':'')+'<div class="annual-stats'+(custom?' annual-stats-range':'')+'">'
  +reviewStatCards(report.stats)
  +(custom?'':'<div class="annual-stat annual-expense"><b><button id="annual-metro-edit" type="button">—</button>'
   +'<input id="annual-metro-expense" type="number" min="0" step="0.01" inputmode="decimal" aria-label="地铁费用（元）" hidden></b><span>地铁费用</span></div>')
  +'</div><section class="annual-summary"><h3 id="annual-month-title">'+report.monthTitle+'</h3>'
  +'<div id="annual-months" class="annual-months" role="group" aria-labelledby="annual-month-title">'+bars+'</div>'
  +'<div id="annual-month-detail" class="annual-month-detail"><div class="annual-month-detail-head" aria-live="polite"><h4 id="annual-month-heading"></h4>'
  +'<small id="annual-month-stats" hidden></small></div><div id="annual-month-places" class="annual-top-list"></div></div></section>';
 const selectedMonthValue=setupAnnualMonths(report,highlight,palette,selectedMonth);
 const nationalMap=$('annual-map'),shanghaiMap=$('annual-shanghai-map'),tooltip=$('annual-shanghai-tooltip');
 const isCompact=()=>nationalMap.clientWidth>0&&nationalMap.clientWidth<480;
 const labelSize=()=>nationalMap.clientWidth?Math.max(20,Math.min(46,Math.round(11200/nationalMap.clientWidth))):20;
 let compact=isCompact(),nationalFont=labelSize();
 const paintNational=(target,fontSize,colors=palette)=>{
  const {focusVisitedCities,includeSouthChinaSea}=reviewMapOptions;
  drawAnnualMap(target,china,cityBoundaries,report.visits,colors,
   focusVisitedCities||includeSouthChinaSea,focusVisitedCities,{fontSize});
 };
 const renderNational=()=>{
  $('annual-include-south-china-sea').disabled=reviewMapOptions.focusVisitedCities;
  paintNational(nationalMap,nationalFont);
 };
 const paintShanghai=(target,stacked,colors=palette)=>drawShanghaiMap(target,cityBoundaries,shanghaiLandmarks,report.shanghaiPoints,
  {includeChongming:reviewMapOptions.includeChongming,innerRing:reviewMapOptions.innerRing,aggregate:reviewMapOptions.aggregateShanghai,topPlaces,palette:colors,stacked});
 const renderShanghai=()=>{
  tooltip.hidden=true;
  shanghaiMap.parentElement?.classList.toggle('annual-shanghai-stacked',compact);
  return paintShanghai(shanghaiMap,compact);
 };
 renderNational();
 let markers=renderShanghai();
 if(typeof ResizeObserver==='function'){
  annualMapResize=new ResizeObserver(()=>{
   if(!overlay.open)return;
   const nextLayout=isCompact(),nextFont=labelSize();
   if(nextFont!==nationalFont){nationalFont=nextFont;renderNational();}
   if(nextLayout!==compact){compact=nextLayout;markers=renderShanghai();}
  });
  annualMapResize.observe(nationalMap);
 }
 for(const [id,key] of [['annual-focus-visited','focusVisitedCities'],['annual-include-south-china-sea','includeSouthChinaSea'],['annual-include-chongming','includeChongming'],['annual-inner-ring','innerRing'],['annual-aggregate-shanghai','aggregateShanghai']]){
  const control=$(id);
  control.checked=reviewMapOptions[key];
  control.onchange=()=>{
   if(control.disabled)return;
   reviewMapOptions[key]=control.checked;
   try{localStorage.setItem('atlas-review-map-options',JSON.stringify(reviewMapOptions));}catch{}
   if(key==='includeChongming'){
    renderAnnual(year,custom,selectedMonthValue());
    $(id).focus?.({preventScroll:true});
   }else if(key==='innerRing'||key==='aggregateShanghai')markers=renderShanghai();
   else renderNational();
  };
 }
 const showPlaceTooltip=event=>{
  const mapBounds=shanghaiMap.getBoundingClientRect();
  const localX=event.clientX-mapBounds.left-shanghaiMap.clientLeft;
  const localY=event.clientY-mapBounds.top-shanghaiMap.clientTop;
  const xScale=shanghaiMap.clientWidth/shanghaiMap.width,yScale=shanghaiMap.clientHeight/shanghaiMap.height;
  const hit=markers.map(point=>({point,distance:Math.hypot(point.x*xScale-localX,point.y*yScale-localY)}))
   .filter(item=>item.distance<=10).reduce((nearest,item)=>!nearest||item.distance<=nearest.distance?item:nearest,null)?.point;
  if(!hit){tooltip.hidden=true;return;}
  const names=hit.names??[hit.name];
  showMapHint(tooltip,shanghaiMap.parentElement,event,names.join('\n'));
 };
 shanghaiMap.onpointermove=event=>{if(event.pointerType!=='touch')showPlaceTooltip(event);};
 shanghaiMap.onpointerup=event=>{if(event.pointerType==='touch')showPlaceTooltip(event);};
 shanghaiMap.onpointerleave=event=>{if(event.pointerType!=='touch')tooltip.hidden=true;};
 const amount=custom?null:editMetroExpense(period.filename);
 $('annual-export').disabled=false;
 $('annual-export').onclick=()=>{
  const stats=amount?[...report.stats,['地铁费用',amount()]]:report.stats;
  const paper=palettes[currentTheme];
  openReportPreview(report.heading+' · PNG 预览');
  return prepareReportPreview(()=>{
   const national=!nightMode&&nationalFont===20?nationalMap:document.createElement('canvas');
   const shanghai=nightMode||compact?document.createElement('canvas'):shanghaiMap;
   if(national!==nationalMap)paintNational(national,20,paper);
   if(shanghai!==shanghaiMap)paintShanghai(shanghai,false,paper);
   const image=document.createElement('canvas');
   drawAnnualImage(image,{...report,stats,highlight},national,shanghai,paper);
   return {canvas:image,filename:report.filename,label:report.heading+'分享图'};
  },()=> '未能生成预览。请关闭预览后重试。');
 };
}
async function encodePng(image){
 const png=await new Promise(resolve=>image.toBlob(resolve,'image/png'));
 if(!png)throw Error('PNG 编码失败');
 return png;
}
function downloadImage(png,filename,dialog){
 const url=URL.createObjectURL(png);
 const link=document.createElement('a');
 link.download=filename+'.png';
 link.href=url;
 // A native modal makes the surrounding page inert.
 dialog.append(link);
 link.click();
 link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const reportPreviewDialog=$('report-preview-dialog'),reportPreviewImage=$('report-preview-image');
const reportPreviewSave=$('report-preview-save'),reportPreviewStatus=$('report-preview-status');
let reportPreviewRequest=0,preparedReport;
function openReportPreview(title,trip=false){
 $('report-preview-title').textContent=title;
 $('trip-share-options').hidden=!trip;
 reportPreviewDialog.showModal();
}
async function prepareReportPreview(render,errorMessage){
 const request=++reportPreviewRequest;
 const current=()=>reportPreviewDialog.open&&request===reportPreviewRequest;
 preparedReport=null;
 reportPreviewSave.disabled=true;
 reportPreviewStatus.textContent='正在生成预览…';
 reportPreviewImage.setAttribute('aria-busy','true');
 if(!reportPreviewImage.querySelector('canvas')){
  reportPreviewImage.innerHTML='<div class="loading-placeholder preview-placeholder" aria-hidden="true"></div>';
 }
 reportPreviewImage.hidden=false;
 try{
  if(typeof requestAnimationFrame==='function')await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  if(!current())return;
  const result=await render(current);
  if(!current())return;
  result.canvas.setAttribute('role','img');
  result.canvas.setAttribute('aria-label',result.label);
  reportPreviewImage.replaceChildren(result.canvas);
  reportPreviewImage.scrollTop=0;
  reportPreviewImage.hidden=false;
  preparedReport=result;
  reportPreviewSave.disabled=false;
  reportPreviewStatus.textContent=result.notice||'';
 }catch{
  if(!current())return;
  reportPreviewImage.replaceChildren();
  reportPreviewImage.hidden=true;
  reportPreviewStatus.textContent=errorMessage();
 }finally{
  if(current())reportPreviewImage.setAttribute('aria-busy','false');
 }
}
$('report-preview-close').onclick=()=>reportPreviewDialog.close();
reportPreviewDialog.onclose=()=>{
 if(reportPreviewDialog.open)return;
 ++reportPreviewRequest;
 preparedReport=null;
 clearTripExportMap();
 reportPreviewImage.replaceChildren();
 reportPreviewImage.hidden=true;
 reportPreviewImage.setAttribute('aria-busy','false');
 reportPreviewSave.disabled=true;
 reportPreviewStatus.textContent='';
};
reportPreviewSave.onclick=async()=>{
 const prepared=preparedReport;
 if(!prepared)return;
 const current=()=>reportPreviewDialog.open&&preparedReport===prepared;
 reportPreviewSave.disabled=true;
 reportPreviewStatus.textContent='正在生成 PNG…';
 try{
  const png=await encodePng(prepared.canvas);
  if(!current())return;
  downloadImage(png,prepared.filename,reportPreviewDialog);
  reportPreviewStatus.textContent='已生成 PNG。请在浏览器的下载列表查看。';
 }catch{
  if(current())reportPreviewStatus.textContent='浏览器未能保存 PNG。请关闭其他页面后重试，或用桌面浏览器导出。';
 }finally{
  if(current())reportPreviewSave.disabled=false;
 }
};
let annualOpenRequest=0;
async function openAnnualReview(){
 const overlay=$('annual-review');
 if(overlay.open)return;
 const request=++annualOpenRequest;
 const {min,max}=annualYears();
 const year=annualAvailableYears[0]??max;
 $('annual-range-controls').hidden=true;
 $('annual-title').textContent=year+' 年度回顾';
 if(!annualAvailableYears.length)annualAvailableYears=[year];
 renderAnnualYearSelect(year,false);
 const body=$('annual-body');
 body.setAttribute('aria-busy','true');
 body.innerHTML='<div class="annual-loading" aria-hidden="true"><div class="loading-placeholder annual-loading-title"></div>'
  +'<div class="loading-placeholder annual-loading-map"></div><div class="loading-placeholder annual-loading-title"></div>'
  +'<div class="loading-placeholder annual-loading-shanghai"></div></div>';
 for(const id of ['annual-prev','annual-next','annual-export','annual-year-select']){
  $(id).disabled=true;
  $(id).hidden=false;
 }
 $('annual-status').textContent='正在加载地图边界…';
 rememberFootprintPosition();
 overlay.showModal();
 $('annual').setAttribute('aria-pressed','true');
 try{
  await Promise.all([loadChina(),loadCityBoundaries(),loadShanghaiLandmarks()]);
  if(overlay.open&&request===annualOpenRequest){
   const from=new Date(min,0,1),to=new Date(max,11,31,23,59,59,999);
   const events=reviewEvents(from,to);
   const years=new Set();
   for(const {day} of occurrenceDays(events,from,to,$('split-trip-days').checked))years.add(new Date(day).getUTCFullYear());
   annualAvailableYears=[...years].sort((a,b)=>b-a);
   if(!annualAvailableYears.length)annualAvailableYears=[year];
   $('annual-year-select').disabled=false;
   renderAnnual(annualAvailableYears[0],false);
  }
 }catch{
  if(overlay.open&&request===annualOpenRequest){
   body.textContent='';
   $('annual-status').textContent='地图边界加载失败，请关闭后重试';
  }
 }finally{
  if(request===annualOpenRequest)body.setAttribute('aria-busy','false');
 }
}
$('annual').onclick=openAnnualReview;
$('annual-close').onclick=()=>$('annual-review').close();
$('annual-review').onclose=()=>{
 if($('annual-review').open)return;
 restoreFootprintPosition();
 $('annual').setAttribute('aria-pressed','false');
 annualMapResize?.disconnect();
};
const mobileNavigation=globalThis.matchMedia?.('(max-width:650px)');
let footprintPosition;
function rememberFootprintPosition(){
 if(!mobileNavigation?.matches||footprintPosition)return;
 footprintPosition={page:window.scrollY,events:$('eventlist-body').scrollTop};
}
function restoreFootprintPosition(){
 if(!footprintPosition||$('trip-dialog').open||$('annual-review').open)return;
 const {page,events}=footprintPosition;
 footprintPosition=null;
 $('eventlist-body').scrollTop=events;
 if(window.scrollY!==page)window.scrollTo({top:page,behavior:'instant'});
}
const mobileViews=[['home','足迹','home'],['trips','行程','trip'],['annual','回顾','history']];
for(const nav of document.querySelectorAll('[data-mobile-view]')){
 const current=nav.dataset.mobileView;
 nav.innerHTML=mobileViews.map(([view,label,icon])=>'<button type="button" data-mobile-target="'+view+'"'+
  (view===current?' aria-current="page"':'')+(view==='home'?'':' aria-controls="'+(view==='trips'?'trip-dialog':'annual-review')+'"')+
  '>'+entityIcon(icon)+'<span>'+label+'</span></button>').join('');
 nav.onclick=event=>{
  const target=event.target.closest('[data-mobile-target]')?.dataset.mobileTarget;
  if(!target||target===current)return;
  if(current==='trips')$('trip-dialog').close();
  if(current==='annual')$('annual-review').close();
  if(target==='home'){
   restoreFootprintPosition();
   document.querySelector('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]')?.focus({preventScroll:true});
  }else if(target==='trips')void openTrips();
  else void openAnnualReview();
 };
}
$('annual-year-select').onchange=event=>{
 const custom=event.target.value==='range';
 const year=custom?Number($('annual-review').dataset.year):Number(event.target.value);
 if(custom&&!$('annual-range-from').value){
  $('annual-range-from').value=Math.max(annualYears().min,year-1)+'-01-01';
  $('annual-range-to').value=year+'-12-31';
 }
 renderAnnual(year,custom);
};
$('annual-range-from').onchange=$('annual-range-to').onchange=()=>renderAnnual(Number($('annual-review').dataset.year));
for(const [id,step] of [['annual-prev',1],['annual-next',-1]]){
 $(id).onclick=()=>{
  const index=annualAvailableYears.indexOf(Number($('annual-review').dataset.year));
  const year=annualAvailableYears[index+step];
  if(year)renderAnnual(year,false);
 };
}
async function startAtlas(){
 const [config,places,calendar]=await Promise.allSettled([
  readConfigFiles(),readCSV(),fetchCalendar(),
 ]);
 renderBlacklist();
 let calendarError=calendar.status==='rejected'?calendar.reason:null;
 if(calendar.status==='fulfilled'){
  try{load(calendar.value,false,true);}catch(error){calendarError=error;}
 }
 reportSource('calendar',calendarError);
 reportSource('places',places.status==='rejected'?places.reason:null);
 reportSource('blacklist',config.status==='rejected'?config.reason:null);
 if(calendarError){
  const message=calendarError.status===404?(mobileImport?'导入 ICS 日历后即可查看时间分布。':'请把 calendar.ics 放到 atlas-data，然后重新读取。'):sourceHelp.calendar;
  $('events').innerHTML='<div class="empty" role="status">'+message+' <button type="button" data-open-source-settings>打开数据设置</button></div>';
  $('events').querySelector('[data-open-source-settings]')?.addEventListener('click',openDataSettings);
  draw();
 }
 if(!mobileSource||mobileImport)void updateDataTimes();
}
await startAtlas();
(()=>{
 const level=new URLSearchParams(globalThis.location?.search).get('level');
 if(['place','shanghai','domestic','country'].includes(level)){
  $('level').value=level;
  if($('map-body').hidden)setSectionCollapsed('map',false);
  else void loadMainMap();
 }else if(!$('map-body').hidden){
  setTimeout(loadMainMap,0);
 }
})();
(()=>{try{const ay=new URLSearchParams(location.search).get('annual');if(ay)setTimeout(()=>{const b=annualYears(),y=Number(ay)||new Date().getFullYear();openAnnualReview(Math.max(b.min,Math.min(b.max,y)));},500);}catch{}})();
