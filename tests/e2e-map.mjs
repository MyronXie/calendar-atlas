import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const require=createRequire(import.meta.url);

const repoRoot=fileURLToPath(new URL('../',import.meta.url));
const shotsEnabled=process.env.ATLAS_SCREENSHOTS==='1';
const shotsDir=shotsEnabled
 ? path.join(repoRoot,'temps','browser-shots',new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.platform+'-map')
 : null;
if(shotsDir) await fs.mkdir(shotsDir,{recursive:true});
async function capture(page,name){
 if(!shotsDir)return;
 await page.evaluate(()=>document.fonts?.ready);
 const {width,height}=page.viewportSize()||{width:0,height:0};
 const file=path.join(shotsDir,process.platform+'-'+width+'x'+height+'-'+name+'.png');
 await page.screenshot({path:file,animations:'disabled',caret:'hide'});
 console.log('screenshot: '+path.relative(repoRoot,file).replaceAll('\\','/'));
}
async function guardExternal(page){
 if(!shotsEnabled)return;
 const transparentPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=','base64');
 await page.route('**/*',route=>{
  const request=route.request();
  const host=new URL(request.url()).hostname;
  if(['127.0.0.1','localhost'].includes(host))return route.continue();
  if(request.resourceType()==='image')return route.fulfill({status:200,contentType:'image/png',body:transparentPng});
  return route.abort();
 });
}

// Place toolbar: #places-view toggles 总览 (overview) and 聚焦 (the original 分类);
// #places-search toggles the standalone #insight-search input; matches reuse the single .places-list; #places-scope toggles current/all.
const placeViewPressed=(p)=>p.locator('#places-view').getAttribute('aria-pressed');
async function setPlaceView(p,focus){
 const pressed=(await placeViewPressed(p))==='true';
 if(pressed!==focus)await p.locator('#places-view').click();
}
const placeSearchExpanded=(p)=>p.locator('#places-search').getAttribute('aria-expanded');
async function setPlaceSearch(p,open){
 const expanded=(await placeSearchExpanded(p))==='true';
 if(expanded!==open)await p.locator('#places-search').click();
}

// Deterministic synthetic ICS for long-span overview coverage (no real data).
function syntheticSpanIcs(startYear,endYear,bigYear,bigCount){
 const pad=value=>String(value).padStart(2,'0');
 const stamp=(year,month,day)=>String(year)+pad(month)+pad(day);
 const rows=[];
 const pushEvent=(year,month,day,uid)=>{
  const next=new Date(Date.UTC(year,month-1,day+1));
  rows.push('BEGIN:VEVENT','UID:'+uid,
   'DTSTART;VALUE=DATE:'+stamp(year,month,day),
   'DTEND;VALUE=DATE:'+stamp(next.getUTCFullYear(),next.getUTCMonth()+1,next.getUTCDate()),
   'SUMMARY:Synthetic span','LOCATION:Museum','END:VEVENT');
 };
 for(let year=startYear;year<=endYear;year++){
  const count=year===bigYear?bigCount:4;
  for(let index=0;index<count;index++){
   const month=(index%12)+1;
   const day=Math.min(5+Math.floor(index/12),28);
   pushEvent(year,month,day,'span-'+year+'-'+index);
  }
 }
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic tests//EN',...rows,'END:VCALENDAR'].join('\r\n');
}

// A synthetic year with twelve distinct activity categories and twelve partners
// so the review detail bar counts (five narrow / eight wide) and month labels
// can be asserted without touching real data.
function syntheticReviewIcs(){
 const pad=value=>String(value).padStart(2,'0');
 const events=[
  ['生日','A01'],['婚礼','A02'],['聚餐','A03'],['看电影','A04'],['话剧','A05'],['脱口秀','A06'],
  ['桌游','A07'],['剧本杀','A08'],['演唱会','A09'],['迪士尼乐园','A10'],['看展','A11'],['散步','A12'],
 ];
 const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic tests//EN'];
 events.forEach(([title,partner],index)=>{
  const month=index+1;
  const next=new Date(Date.UTC(2024,month,11));
  rows.push('BEGIN:VEVENT','UID:review-'+index,
   'DTSTART;VALUE=DATE:2024'+pad(month)+'10',
   'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
   'SUMMARY:'+title,
   'LOCATION:Park',
   'DESCRIPTION:Partner: '+partner,
   'END:VEVENT');
 });
 // A single earlier-year event gives the default year a real year-over-year
 // baseline so the review can exercise the change note in the detail head.
 rows.push('BEGIN:VEVENT','UID:review-prev','DTSTART;VALUE=DATE:20220615','DTEND;VALUE=DATE:20220616','SUMMARY:往年回顾','LOCATION:Park','DESCRIPTION:Partner: A01','END:VEVENT');
 rows.push('END:VCALENDAR');
 return rows.join('\r\n');
}

async function freePort(){
 return new Promise((resolve,reject)=>{
  const server=net.createServer();
  server.listen(0,'127.0.0.1',()=>{
   const {port}=server.address();
   server.close(()=>resolve(port));
  });
  server.on('error',reject);
 });
}

const port=await freePort();
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'atlas-e2e-'));
await fs.copyFile(fileURLToPath(new URL('./fixtures/config.json',import.meta.url)),path.join(tmp,'config.json'));
const places=path.join(tmp,'place.csv');
await fs.writeFile(places,[
 'location,adcode,lat,lon,datum,type,valid,aliases,business_area',
 'Museum,320508,31.3,120.6,wgs84,art,no',
 'Park,330402,30.75,120.75,wgs84,food,,Synthetic alias,测试商圈',
 'Test city,,35.68,139.69,wgs84,other,',
 'District stop,310115,31.22,121.54,wgs84,other,',
].join('\n'));
const calendar=path.join(tmp,'calendar.ics');
const fixture=await fs.readFile(new URL('./fixtures/fixture.ics',import.meta.url),'utf8');
await fs.writeFile(calendar,fixture.replace('Place: Museum;Park','Place: Museum;Park;Test city;District stop'));

const child=spawn(process.execPath,[fileURLToPath(new URL('../server/server.mjs',import.meta.url))],{
 env:{...process.env,PORT:String(port),ATLAS_DATA_DIR:tmp,
  PLACES_PATH:places,
  CALENDAR_PATH:calendar},
 stdio:['ignore','ignore','inherit'],
});

async function waitServer(){
 for(let i=0;i<80;i++){
  try{const r=await fetch('http://127.0.0.1:'+port+'/api/health');if(r.ok)return;}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 throw new Error('server did not start');
}

let browser;
try{
 await waitServer();
 browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 if(shotsEnabled){
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date(2026,5,14,12));
  await guardExternal(page);
 }
 await page.addInitScript({path:require.resolve('axe-core/axe.min.js')});
 const errors=[];
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 page.on('pageerror',e=>errors.push(String(e)));
 let releasePlaces;
 const placesGate=new Promise(resolve=>{releasePlaces=resolve;});
 await page.route('**/api/places',async route=>{
  await placesGate;
  await route.continue();
 });
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#eventtitle',{timeout:15000});
 await page.waitForFunction(()=>/^\d+ 件$/.test(document.querySelector('#event-count')?.textContent||''),null,{timeout:15000});
 await page.waitForFunction(()=>{
  const live=document.querySelector('#filter-status')?.textContent;
  const count=document.querySelector('#event-count')?.textContent.match(/^\d+/)?.[0];
  const days=document.querySelector('#timeline-day-count')?.textContent.match(/^\d+/)?.[0];
  return live==='共 '+count+' 件事件，涉及 '+days+' 天';
 });
 const placesLoaded=page.waitForResponse('**/api/places');
 releasePlaces();
 await placesLoaded;

 // --- Accessibility scan on the initial screen ---
 const axeResult=await page.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}));
 const serious=axeResult.violations.filter(v=>v.impact==='serious'||v.impact==='critical');
 console.log('axe: '+axeResult.violations.map(v=>v.id+':'+v.impact).join(', ')||'axe: none');
 assert.equal(serious.length,0,'serious/critical a11y violations: '+serious.map(v=>v.id).join(','));

 // --- Titles use the same totals and hits as the timeline cards ---
 const readEventCount=async()=>{
  const text=await page.textContent('#event-count');
  const match=/^(\d+)/.exec(text||'');
  return match?Number(match[1]):NaN;
 };
 const initialEvents=await readEventCount();
 assert.equal(await page.evaluate(()=>Boolean(window.L)),false,'Leaflet must not start with the list');
 assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource')
  .filter(r=>['/lib/annual-review.js','/ui/trips.js','/vendor/leaflet.js','/vendor/leaflet.markercluster.js'].includes(new URL(r.name).pathname))
  .map(r=>r.name)),[]);
 assert.equal(await page.locator('#event-count').textContent(),initialEvents+' 件');
 assert.equal(await page.locator('#timeline-stats').count(),0);
 if(await page.locator('#timeline-body').isHidden())await page.click('#collapse-timeline');
 const mode=page.locator('#timeline-mode');
 assert.equal(await mode.evaluate(el=>el.getBoundingClientRect().right<=el.closest('.timeline-head').getBoundingClientRect().right),true);
 assert.ok(await page.locator('#timeline-mode-heatmap svg').isVisible());
 await page.locator('#timeline-mode-heatmap').click();
 assert.ok(await page.locator('#timeline-day-chart').isVisible());
 const january=page.locator('[data-day="2026-01-01"]');
 await january.focus();
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');
 assert.match(await page.textContent('#heat-current'),/2026\/01\/02/);
 await page.click('#heat-back');
 assert.match(await page.textContent('#heat-current'),/2026\/01\/01/);
 assert.equal(await readEventCount(),initialEvents,'previews never change filters');
 await page.keyboard.press('Escape');
 assert.ok(await page.locator('#heat-day').isHidden());
 const firstGridCell=await january.elementHandle();
 await january.tap();
 await page.click('#heat-view');
 await page.locator('[data-event-day="2026-01-01"][aria-pressed="true"]').waitFor();
 await page.evaluate(()=>document.querySelector('#unselect').click());
 assert.ok(await firstGridCell.evaluate(node=>node.isConnected),'filter updates reuse the heatmap');
 await page.locator('#timeline-mode-overview').click();
 await page.click('#collapse-timeline');
 assert.ok(await mode.isHidden());
 await page.click('#collapse-timeline');
 const capTop=()=>mode.evaluate(el=>el.getBoundingClientRect().top-el.closest('header, .timeline-head').getBoundingClientRect().top);
 const overviewModeInset=await capTop();
 await page.locator('#timeline-mode-focus').click();
 assert.equal(await capTop(),overviewModeInset);
 assert.ok(await page.locator('#timeline-clear-dates').isHidden());
 assert.ok(await page.locator('#unselect').isHidden());
 assert.ok(await page.locator('#timeline-mode-focus svg').isVisible());
 assert.ok(await page.locator('#map-height').evaluate(input=>Number(input.max)<400));
 const chartSize = await page.evaluate(async()=>{
  const input=document.querySelector('#timeline-height');
  const plot=document.querySelector('#day-frequency-bars');
  const original=input.value;
  const set=value=>{input.value=value;input.dispatchEvent(new Event('input'));};
  set('110');
  const short=plot.clientHeight;
  set('180');
  const tall=plot.clientHeight;
  set(original);
  return [short,tall];
 });
 assert.equal(chartSize[1]-chartSize[0],70);
 assert.equal(await page.locator('#timeline-clear-dates').getAttribute('aria-label'),'清除');
 assert.equal(await page.locator('#timeline-clear-dates use').getAttribute('href'),'#icon-trash');
 await page.locator('#timeline-mode-overview').click();
 await page.click('#timeline-range');
 await page.click('#timeline-all');
 await page.locator('#timeline-range-form button[type="submit"]').click();
 assert.equal((await page.locator('#timeline-day-count').textContent()).trim(),'2 天');
 const personFilter=page.locator('#events [data-filter-person]').first();
 assert.ok(await personFilter.count(),'fixture must contain a visible person filter');
 {
  const titleNumberFont=s=>page.evaluate(sel=>{
   const el=document.querySelector(sel);
   if(!el)return null;
   const hit=el.querySelector('.count-hit, .count-total');
   return parseFloat(getComputedStyle(hit||el).fontSize);
  },s);
  const titleSelectors=['#timeline-day-count','#event-count','#places-count'];
  const fontsBefore=await Promise.all(titleSelectors.map(titleNumberFont));
  await personFilter.click();
  await page.waitForFunction(()=>{
   const count=document.querySelector('#event-count .count-hit')?.textContent;
   return Number(count)===document.querySelectorAll('#events .event').length;
  });
  const filteredEvents=await readEventCount();
  const renderedRows=await page.locator('#events .event').count();
  assert.ok(filteredEvents<initialEvents,'filtering by person should reduce event count');
  assert.equal(filteredEvents,renderedRows,'numeric counter must settle to the filtered row count');
  const live=await page.textContent('#filter-status');
 assert.equal(live,'共 '+filteredEvents+' 件事件，涉及 1 天','live region should announce result count');
  assert.equal(await page.locator('#event-count').textContent(),'1 / 2 件');
  assert.equal((await page.locator('#timeline-day-count').textContent()).trim(),'1 / 2 天');
  const fontsAfter=await Promise.all(titleSelectors.map(titleNumberFont));
  assert.deepEqual(fontsAfter,fontsBefore,'title number font sizes stay equal before/after filtering');
  await page.locator('#showsearch').focus();
  await page.keyboard.press('/');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'search');
  assert.ok(await page.locator('#event-filters').isVisible());
  await page.click('#saved-views');
  await page.fill('#view-name','合成条件');
  await page.click('#save-view button[type=submit]');
  await page.evaluate(()=>document.querySelector('#unselect').click());
  await page.locator('#app-toast button').click();
  assert.equal(await readEventCount(),filteredEvents,'undo restores the previous filters');
  await page.evaluate(()=>document.querySelector('#unselect').click());
  await page.click('#saved-views');
  await page.evaluate(()=>{
   const save=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){
    if(k==='atlas-saved-views-v1')throw new DOMException('quota','QuotaExceededError');
    return save.call(this,k,v);
   };
   window.restoreStorage=()=>{Storage.prototype.setItem=save;};
  });
  await page.fill('#view-name','保留输入');
  await page.click('#save-view button[type=submit]');
  assert.ok(await page.locator('#saved-dialog').isVisible());
  assert.equal(await page.inputValue('#view-name'),'保留输入');
  assert.match(await page.textContent('#saved-dialog'),/保存失败/);
  await page.evaluate(()=>window.restoreStorage());
  await page.locator('[data-view-open]').first().click();
  assert.equal(await readEventCount(),filteredEvents,'saved filters survive clearing');
  await page.locator('#showsearch').click();
  assert.ok(await page.locator('#event-filters').isHidden());
  assert.equal(await page.locator('#event-count').textContent(),'1 / 2 件');
 }

 await page.evaluate(()=>document.querySelector('#unselect').click());

 // --- Place insights tab ---
 let releaseBoundaries;
 const boundaries=new Promise(resolve=>{releaseBoundaries=resolve;});
 const cityRequest=page.waitForResponse('**/data/city-boundaries.topo.json').catch(()=>null);
 const renameCities=rows=>{
  for(const row of rows)if([320500,330400].includes(Number(row.adcode)))row.name='测试同名市';
 };
 await page.route('**/data/city-index.json',async route=>{
  await boundaries;
  const response=await route.fetch();
  const index=await response.json();
  renameCities(index);
  await route.fulfill({response,json:index});
 });
 await page.route(/\/data\/(china|world|city-boundaries)\.topo\.json$/,async route=>{
  await boundaries;
  if(route.request().url().endsWith('city-boundaries.topo.json')){
   const response=await route.fetch();
   const topology=await response.json();
   renameCities(topology.objects.boundaries.geometries.map(({properties})=>properties));
   await route.fulfill({response,json:topology});
  }else await route.continue();
 });
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
 await page.waitForSelector('#places .places-item',{timeout:10000});
 // New four-button toolbar replaces the old 总览/聚焦/分类 level tabs.
 assert.equal(await page.locator('#places-levels').count(),0,'level tabs are removed');
 assert.deepEqual(await page.locator('#places-header-controls > *').evaluateAll(nodes=>nodes.map(node=>node.id||node.tagName.toLowerCase())),
  ['places-scope','places-sort-picker','places-view','places-search'],'header controls render in order');
 assert.deepEqual(await page.locator('#places-scope > span').allTextContents(),['当前'],'scope shows 当前 by default');
 assert.equal(await page.locator('#places-scope').getAttribute('aria-pressed'),'false','default scope is current');
 assert.ok(await page.locator('#places-scope svg').isVisible(),'scope carries an icon');
 assert.deepEqual(await page.locator('#places-view > span').allTextContents(),['总览'],'default view is overview');
 assert.equal(await page.locator('#places-view').getAttribute('aria-pressed'),'false','overview is unpressed');
 assert.ok(await page.locator('#places-view svg').isVisible(),'view carries an icon');
 assert.equal(await page.locator('#places-sort-picker #insight-sort').count(),1,'sort picker keeps the dynamic select');
 assert.equal(await page.locator('#places-search').getAttribute('aria-expanded'),'false','search starts collapsed');
 assert.equal(await page.locator('#insight-search').count(),0,'search input is hidden until the search button is pressed');
 assert.ok(await page.locator('#places-search svg').isVisible(),'search carries an icon');
 // Scope and view each swap between two distinct line icons; all four states differ.
 const iconUse=(loc)=>loc.locator('svg use').first().getAttribute('href');
 const scopeCurrentIcon=await iconUse(page.locator('#places-scope'));
 const viewOverviewIcon=await iconUse(page.locator('#places-view'));
 await page.locator('#places-scope').click();
 await page.waitForFunction(()=>document.querySelector('#places-scope')?.getAttribute('aria-pressed')==='true');
 const scopeAllIcon=await iconUse(page.locator('#places-scope'));
 await page.locator('#places-view').click();
 await page.waitForFunction(()=>document.querySelector('#places-view')?.getAttribute('aria-pressed')==='true');
 const viewFocusIcon=await iconUse(page.locator('#places-view'));
 const stateIcons=[scopeCurrentIcon,scopeAllIcon,viewOverviewIcon,viewFocusIcon].map(value=>String(value||''));
 assert.ok(stateIcons.every(Boolean),'scope and view states each reference an icon');
 assert.equal(new Set(stateIcons).size,4,'scope current/all and view overview/focus use four different icons');
 await page.locator('#places-view').click();
 await page.waitForFunction(()=>document.querySelector('#places-view')?.getAttribute('aria-pressed')==='false');
 await page.locator('#places-scope').click();
 await page.waitForFunction(()=>document.querySelector('#places-scope')?.getAttribute('aria-pressed')==='false');
 const mobileIcons=await page.locator('#places-header-controls > *').evaluateAll(nodes=>nodes.map(node=>{
  const box=node.getBoundingClientRect();
  return {id:node.id,icon:Boolean(node.querySelector('svg')),left:box.left,top:box.top,height:box.height};
 }));
 assert.deepEqual(mobileIcons.map(item=>item.id),['places-scope','places-sort-picker','places-view','places-search'],'mobile shows the four controls in order');
 assert.ok(mobileIcons.every(item=>item.icon&&item.height>0),'every mobile control shows its icon');
 for(let index=1;index<mobileIcons.length;index++)assert.ok(mobileIcons[index].left>=mobileIcons[index-1].left,'mobile icons run left-to-right');
 assert.ok(Math.max(...mobileIcons.map(item=>item.height))<=48,'mobile toolbar stays a single row');
 assert.ok(await page.locator('.places-item').count()>0,'place insights should list places');
 await page.evaluate(()=>{
  const body=document.querySelector('#places-body');
  const scroller=body.querySelector('.places-scroll');
  window.placeScroller=scroller;
  body.style.minHeight='1200px';
  window.scrollTo({top:180,behavior:'instant'});
 });
 assert.equal(await page.evaluate(()=>window.scrollY),180);
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]');
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 await page.waitForFunction(()=>window.scrollY===180,null,{timeout:4000});
 assert.equal(await page.evaluate(()=>window.placeScroller===document.querySelector('#places-body .places-scroll')),true);
 await page.evaluate(()=>{document.querySelector('#places-body').style.minHeight='';});
 releaseBoundaries();
 const categoryRoot = page.getByRole('combobox',{name:'分类方式'});
 const chooseCategory = async key => {
  await setPlaceView(page,true); // 聚焦 = 原分类
  if (await categoryRoot.inputValue() === key) {
   await page.locator('.places-category-root').click();
   return;
  }
  await categoryRoot.focus();
  await categoryRoot.selectOption(key);
  assert.equal(await categoryRoot.evaluate(select=>select===document.activeElement),false);
 };
 await setPlaceView(page,true);
 assert.equal(await categoryRoot.inputValue(),'country');
 assert.deepEqual(await categoryRoot.locator('option').allTextContents(),['国家','所有城市','地点类型','营业状态','商圈']);
 // Grouped view only offers name/count sorting in both directions.
 const groupSort=await page.locator('#places-sort-picker #insight-sort option').evaluateAll(opts=>opts.map(opt=>opt.value));
 assert.deepEqual([...groupSort].sort(),['count-asc','count-desc','name-asc','name-desc'],'group view sorts only by name or count');
 await chooseCategory('city');
 assert.equal(await categoryRoot.inputValue(),'city');
 const cityButton=code=>page.locator('[data-insight-region-drill="cn:'+code+'"]');
 await cityButton('320500').waitFor({timeout:10000});
 await cityButton('330400').waitFor({timeout:10000});
 assert.match(await cityButton('320500').textContent(),/测试同名市.*江苏省/);
 assert.match(await cityButton('330400').textContent(),/测试同名市.*浙江省/);
 await cityButton('320500').click();
 assert.ok(await page.locator('[data-insight-open="Museum"]').isVisible());
 assert.equal(await page.locator('[data-insight-open="Park"]').count(),0);
 await page.locator('[data-region-crumb="0"]').click();
 assert.ok(await page.locator('[data-insight-open="Museum"]').isVisible());
 await page.locator('.places-category-root').click();
 assert.equal(await categoryRoot.inputValue(),'city');
 assert.ok(await cityButton('330400').isVisible());
 await page.click('[data-insight-region-locate="cn:330400"]');
 assert.ok(await cityRequest,'city boundary response for map location');
 await page.locator('.region-highlight-label').filter({hasText:'测试同名市'}).waitFor();
 assert.equal(await page.locator('.region-highlight-label').count(),1,'one city boundary is highlighted');
 assert.equal(await page.locator('#map-title').textContent(),'地图·全国');
 await page.click('[data-insight-region-filter="cn:330400"]');
 await page.waitForFunction(()=>/^共 1 件事件，涉及 \d+ 天$/.test(document.querySelector('#filter-status')?.textContent||''));
 assert.equal(await page.locator('#events [data-event-detail]').filter({hasText:'Changed'}).count(),0);
 await page.locator('#places-filter').tap();
 assert.match(await page.locator('#place-filter-chips').textContent(),/测试同名市（浙江省）/);
 assert.ok(await page.locator('#place-filter-chips button.filter-recent').isVisible());
 assert.ok(await page.locator('#filter-dock-expand').isHidden());
 await page.locator('#places-filter').tap();
 assert.equal(await page.locator('#filter-summary.is-expanded').count(),0);
 const dock=page.locator('#filter-summary');
 const expand=page.locator('#filter-dock-expand');
 await dock.evaluate(el=>{el.style.maxWidth='115px';});
 await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
 await expand.waitFor();
 const dockBounds=await dock.boundingBox();
 const arrowBounds=await expand.boundingBox();
 assert.ok(Math.abs(dockBounds.x-arrowBounds.x)<=2 && arrowBounds.y+arrowBounds.height<dockBounds.y);
 await expand.press('Enter');
 assert.equal(await expand.getAttribute('aria-expanded'),'true');
 await expand.press('Enter');
 assert.equal(await expand.getAttribute('aria-expanded'),'false');
 await dock.evaluate(el=>{el.style.maxWidth='';});
 await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
 await page.evaluate(()=>document.querySelector('#unselect').click());
 await page.waitForFunction(count=>{
  const live=document.querySelector('#filter-status')?.textContent;
  const days=document.querySelector('#timeline-day-count')?.textContent.match(/^(\d+)/)?.[1];
  return live==='共 '+count+' 件事件，涉及 '+days+' 天';
 },initialEvents);
 await setPlaceView(page,false); // back to 总览 (sorted place list)
 assert.deepEqual(await page.locator('#places-view > span').allTextContents(),['总览'],'view shows overview text');
 assert.equal(await page.locator('#places-levels').count(),0,'level tabs stay removed');
 assert.ok(await page.locator('#places-view svg').isVisible(),'view keeps its icon');
 const readPlaceHeading = () => page.locator('.places-head').evaluate(header=>{
  const title=header.querySelector('#collapse-places');
  return {height:header.getBoundingClientRect().height,
   inset:title.getBoundingClientRect().top-header.getBoundingClientRect().top};
 });
 const expandedHeading=await readPlaceHeading();
 await page.locator('#collapse-places').click();
 assert.ok(await page.locator('#places-header-controls').isHidden());
  const collapsedHeading=await readPlaceHeading();
  assert.equal(collapsedHeading.inset,expandedHeading.inset,'title stays aligned when controls collapse');
  assert.ok(expandedHeading.height<=48,'expanded heading stays a single row no taller than 48px');
  assert.ok(collapsedHeading.height<=48,'collapsed heading stays a single row no taller than 48px');
  assert.ok(Math.abs(collapsedHeading.height-expandedHeading.height)<=1,'collapsing keeps the single-row heading height unchanged');
  await page.locator('#collapse-places').click();
 assert.ok(await page.locator('#places-header-controls').isVisible());
  assert.deepEqual(await readPlaceHeading(),expandedHeading);
 const fullSort=await page.locator('#places-sort-picker #insight-sort option').evaluateAll(opts=>opts.map(opt=>opt.value));
 assert.deepEqual([...fullSort].sort(),['count-asc','count-desc','first-asc','first-desc','last-asc','last-desc','name-asc','name-desc'],'place list keeps the full sort set');
 await page.selectOption('#insight-sort','count-asc');
 assert.notEqual(await page.locator('[data-insight-open]').first().getAttribute('data-insight-open'),'Museum');
 await page.selectOption('#insight-sort','count-desc');
 assert.equal(await page.locator('[data-insight-open]').first().getAttribute('data-insight-open'),'Museum');
 await page.selectOption('#insight-sort','last-desc');
 const eventCountBeforePlaceStatus=await readEventCount();
 await chooseCategory('businessArea');
 await page.locator('[data-insight-region-level="businessArea"][data-insight-region-drill="测试商圈"]').click();
 assert.match(await page.locator('[aria-label="分类路径"]').textContent(),/商圈.*测试商圈/);
 assert.ok(await page.locator('[data-insight-open="Park"]').isVisible());
 assert.equal(await readEventCount(),eventCountBeforePlaceStatus);
 await chooseCategory('state');
 assert.equal(await page.locator('[data-insight-region-level="type"]').count(),0);
 await page.click('[data-insight-region-level="state"][data-insight-region-drill="closed"]');
 assert.match(await page.locator('[aria-label="分类路径"]').textContent(),/营业状态.*已停业/);
 assert.ok(await page.locator('[data-insight-open="Museum"]').isVisible());
 assert.equal(await page.locator('[data-insight-open="Park"]').count(),0);
 assert.equal(await readEventCount(),eventCountBeforePlaceStatus,'place status only filters the place list');
 await chooseCategory('type');
 await page.click('[data-insight-region-level="type"][data-insight-region-drill="food"]');
 assert.equal(await page.locator('#places-view').getAttribute('aria-pressed'),'true','keeps the focus view when drilling a type');
 assert.match(await page.locator('[aria-label="分类路径"]').textContent(),/地点类型.*餐饮/);
 assert.ok(await page.locator('[data-insight-open="Park"]').isVisible());
 assert.ok(await page.locator('#places-filter').isHidden());
 await chooseCategory('country');
 await page.locator('[data-insight-region-level="country"][data-insight-region-drill]').filter({hasText:'日本'}).click();
 assert.ok(await page.locator('[data-insight-open="Test city"]').isVisible());
 await page.locator('[data-region-crumb="0"]').click();
 assert.ok(await page.locator('[data-insight-open="Test city"]').isVisible());
 await setPlaceView(page,false);
 await chooseCategory('country');
 await page.locator('[data-insight-region-level="country"][data-insight-region-drill]').filter({hasText:'中国'}).click();
 await page.click('[data-insight-region-drill="cn:320000"]');
 assert.equal(await page.locator('[data-region-crumb="1"]').textContent(),'江苏省');
 assert.doesNotMatch(await cityButton('320500').textContent(),/江苏省/);
 await page.click('[data-region-crumb="0"]');
 await page.click('[data-insight-region-drill="cn:310000"]');
 await page.click('[data-insight-region-level="district"][data-insight-region-drill="cn:310115"]');
 assert.ok(await page.locator('[data-insight-open="District stop"]').isVisible());
 assert.ok(await page.locator('#places-filter').isHidden());
 await chooseCategory('type');
 assert.equal(await categoryRoot.inputValue(),'type');
 assert.equal(await page.locator('.places-crumb-current').count(),0);
 await setPlaceView(page,false);
 assert.equal(await page.locator('#insight-state').count(),0);
 assert.match(await page.locator('#places-count').textContent(),/^\d+ 个$/);
 const positionBeforeFocus = await page.locator('#collapse-places').boundingBox();
 const controlsBeforeFocus = await page.locator('#places-header-controls').boundingBox();
 await setPlaceView(page,true);
 const positionAfterFocus = await page.locator('#collapse-places').boundingBox();
 const controlsAfterFocus = await page.locator('#places-header-controls').boundingBox();
 for (const axis of ['x','y']) {
  assert.ok(Math.abs(positionBeforeFocus[axis]-positionAfterFocus[axis])<1,'title stays put when switching view '+axis);
  assert.ok(Math.abs(controlsBeforeFocus[axis]-controlsAfterFocus[axis])<1,'controls stay put when switching view '+axis);
 }
 assert.equal(await page.locator('[data-insight-open]').count(),0,'focus classification shows region rows, not place rows');
 await setPlaceView(page,false);
 const eventsBeforeSearch=await readEventCount();
 const rangeBeforeSearch=await page.locator('#timeline-range-label').textContent();
 // Search is independent: expanding it must not replace or clear the current overview/focus list.
 const overviewRows=page.locator('.places-list [data-insight-open]');
 await overviewRows.first().waitFor();
 const overviewCountBefore=await overviewRows.count();
 assert.ok(overviewCountBefore>0,'overview lists places before search');
 await setPlaceSearch(page,true);
 assert.equal(await page.locator('#places-search').getAttribute('aria-expanded'),'true','search expands');
 await page.locator('#insight-search').waitFor();
 assert.equal(await page.locator('.places-search-bar #insight-search').count(),1,'search input sits in its own bar');
 assert.equal(await page.locator('.places-list [data-insight-open]').count(),overviewCountBefore,'expanding search keeps the overview list');
 assert.ok(await page.locator('.places-list [data-insight-open="Museum"]').isVisible(),'overview rows stay visible after expanding search');
 assert.equal(await page.locator('.place-search-scope').count(),0,'empty query shows no search results');
 await page.locator('#insight-search').evaluate(input=>{
  if (parseFloat(getComputedStyle(input).fontSize)<16) throw Error('Mobile search font is below 16px');
  input.value='测试商圈';
  input.dispatchEvent(new InputEvent('input',{isComposing:true}));
  input.dispatchEvent(new CompositionEvent('compositionend',{data:'测试商圈'}));
 });
 const results=page.locator('.places-list');
 await results.locator('[data-insight-open="Park"]').waitFor();
 assert.ok(await results.locator('[data-insight-open="Park"]').isVisible(),'whole-library search finds Park by business area');
 assert.equal(await page.locator('.places-search-results').count(),0,'search results reuse the single places list');
 assert.equal(await page.locator('.place-search-scope').count(),1,'matched query shows the cross-library scope label');
 assert.ok((await results.locator('[data-insight-open]').count())>=1,'search results render the matched rows');
 assert.equal(await page.locator('.places-list [data-insight-open="Museum"]').count(),0,'overview rows are gone while searching');
 // Alias match: highlight only the matched field fragment, never the whole primary name.
 await page.locator('#insight-search').fill('synthetic alias');
 await results.locator('[data-insight-open="Park"]').waitFor();
 assert.equal((await results.locator('[data-insight-open="Park"] mark.place-search-hit').textContent()).trim().toLowerCase(),'synthetic alias','mark wraps only the matched alias text');
 assert.ok((await results.locator('[data-insight-open="Park"]').textContent()).includes('Park'),'matched place keeps its primary name');
 assert.equal(await results.locator('mark.place-search-hit').evaluateAll(marks=>marks.filter(mark=>mark.textContent.trim()==='Park').length),0,'the primary name is not fully marked');
 assert.ok(await results.locator('[data-insight-filter="Park"]').isVisible(),'result rows keep the filter action');
 assert.deepEqual(await results.locator('[data-insight-filter="Park"]').evaluate(button=>
  [button.offsetWidth,button.offsetHeight]),[32,32]);
 // Partial main-name match highlights just the typed fragment, not the whole name.
 await page.locator('#insight-search').fill('Muse');
 await results.locator('[data-insight-open="Museum"]').waitFor();
 assert.equal((await results.locator('[data-insight-open="Museum"] mark.place-search-hit').first().textContent()).trim().toLowerCase(),'muse','partial match marks only the typed fragment');
 assert.equal(await readEventCount(),eventsBeforeSearch,'search never edits global filters');
 assert.equal(await page.locator('#timeline-range-label').textContent(),rangeBeforeSearch,'search never edits the date range');
 assert.ok(await page.locator('#places-filter').isHidden());
 await page.evaluate(()=>{
  const input=document.querySelector('#insight-search');
  window.insightInput=input;
  input.value='park';
  input.setSelectionRange(2,2);
  input.dispatchEvent(new Event('input'));
 });
 assert.equal(await page.evaluate(()=>document.activeElement===window.insightInput&&window.insightInput.selectionStart===2),true,'typing keeps focus and caret in the search box');
 // Clear button empties the query, keeps focus and leaves the original list untouched.
 await page.locator('#insight-search-clear').click();
 assert.equal(await page.locator('#insight-search').inputValue(),'','clear empties the query');
 assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('#insight-search')),true,'clear keeps focus on the search box');
 assert.equal(await page.locator('.place-search-scope').count(),0,'cleared query drops the search results');
 assert.equal(await page.locator('.places-list [data-insight-open]').count(),overviewCountBefore,'clearing search restores the overview list');
 assert.ok(await page.locator('.places-list [data-insight-open="Museum"]').isVisible(),'overview rows reappear after clearing search');
 // Closing search restores the original overview list and drops the standalone input.
 await setPlaceSearch(page,false);
 assert.equal(await page.locator('#places-search').getAttribute('aria-expanded'),'false','search collapses');
 assert.equal(await page.locator('#insight-search').count(),0,'closing search removes the input');
 // Expanding search over the focus view keeps the focus region rows intact.
 await setPlaceView(page,true);
 const focusRegions=page.locator('[data-insight-region-drill]');
 await focusRegions.first().waitFor();
 const focusCountBefore=await focusRegions.count();
 assert.ok(focusCountBefore>0,'focus view shows region rows');
 await setPlaceSearch(page,true);
 await page.locator('#insight-search').waitFor();
 assert.equal(await focusRegions.count(),focusCountBefore,'expanding search keeps the focus region rows');
 await page.locator('#insight-search').fill('Park');
 await page.locator('.places-list [data-insight-open="Park"]').waitFor();
 assert.equal(await focusRegions.count(),0,'typing shows search hits instead of the focus region rows');
 await setPlaceSearch(page,false);
 assert.equal(await page.locator('.place-search-scope').count(),0,'closing search drops the results panel');
 assert.equal(await focusRegions.count(),focusCountBefore,'closing search restores the focus list');
 await setPlaceView(page,false);
 await page.locator('.places-list [data-insight-open="Museum"]').waitFor();
 assert.ok(await page.locator('.places-list [data-insight-open="Museum"]').isVisible(),'closing search restores the overview list');
 await page.locator('button[data-insight-open]').first().press('Enter');
 await page.waitForSelector('#place-detail-dialog[open]',{timeout:5000});
 assert.ok((await page.locator('#place-detail-title').textContent()).trim().length>0,'place detail should show title');
 await capture(page,'place-detail');
 const buttonSizes = (dialog) => page.locator(dialog+' .detail-dialog-actions button:visible').evaluateAll(
  buttons=>buttons.map(button=>[button.offsetWidth,button.offsetHeight]));
 const placeButtonSizes=await buttonSizes('#place-detail-dialog');
 const record=page.locator('#place-detail-dialog [data-insight-event]').first();
 const recordTitle=await record.textContent();
 await page.locator('#place-detail-dialog .places-event time').first().click();
 assert.ok(await page.locator('#event-detail-dialog').isHidden());
 const originalRange=await page.locator('#timeline-range-label').textContent();
 await record.click();
 assert.equal(await page.locator('#event-detail-title').textContent(),recordTitle);
 await capture(page,'event-detail');
 for (const size of [...placeButtonSizes,...await buttonSizes('#event-detail-dialog')]) {
  assert.deepEqual(size,[36,36]);
 }
 assert.equal(await page.locator('#event-detail-view-day').locator('xpath=ancestor::dd/preceding-sibling::dt[1]').textContent(),'时间');
 const flatAction = page.locator('#event-detail-view-day');
 assert.deepEqual(await flatAction.evaluate(button=>{
  const style=getComputedStyle(button);
  return [style.backgroundColor,style.borderTopColor];
 }),['rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)']);
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await flatAction.locator('svg').evaluate(icon=>getComputedStyle(icon).transitionDuration),'0s');
 if(!shotsEnabled) await page.emulateMedia({reducedMotion:'no-preference'});

 assert.equal(await page.locator('#timeline-range-label').textContent(),originalRange);
 assert.equal(await page.locator('#place-detail-dialog').evaluate(dialog=>dialog.open),true);
 await page.click('#event-detail-close');
 await page.click('#place-detail-close');
 await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
 await page.waitForSelector('#places .places-item',{timeout:5000});
 await setPlaceView(page,false);
 await page.locator('#places [data-insight-open]').first().click();
 await page.waitForSelector('#place-detail-dialog[open]');
 await page.locator('#place-detail-dialog [data-insight-filter]').first().click();
 await page.waitForFunction(()=>document.body.dataset.mobilePane==='home');
 assert.equal(await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]').getAttribute('aria-current'),'page');
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]');
 await page.waitForFunction(()=>document.body.dataset.mobilePane==='home');

 // --- Theme switch day/night ---
 await page.click('#toggle-settings');
 await page.waitForFunction(()=>document.querySelector('#settings-drawer')?.getAttribute('aria-hidden')==='false',null,{timeout:10000});
 await page.click('[data-settings-panel="appearance"]');
 await page.click('#theme-list-details summary');
 await page.waitForSelector('[data-color-choice="night"]',{timeout:5000});
 const nightChoice=page.locator('[data-color-choice="night"]').first();
 assert.ok(await nightChoice.count(),'night theme option should exist');
 await nightChoice.click();
 await page.waitForFunction(()=>document.body.dataset.colorMode==='night',null,{timeout:5000});
 const dayChoice=page.locator('[data-color-choice="day"]').first();
 await dayChoice.click();
 await page.waitForFunction(()=>document.body.dataset.colorMode==='day',null,{timeout:5000});
 await page.click('#close-settings-drawer');

 // --- Command palette ---
 await page.keyboard.press('Control+k');
 await page.waitForSelector('.command-palette:not([hidden]) .cp-panel',{timeout:10000});
 assert.ok(await page.locator('#cp-list [role="option"]').count()>0,'command palette should list commands');
 await page.locator('.cp-input').fill('2024-02');
 assert.match(await page.textContent('#cp-list'),/跳到 2024-02/);
 await page.keyboard.press('Tab');
 assert.ok(await page.locator('.cp-input').evaluate(el=>el===document.activeElement));
 await page.locator('.cp-input').fill('合成条件');
 assert.match(await page.textContent('#cp-list'),/常用筛选/);
 const inspectA11y=async selector=>{
  const violations=await page.evaluate(async scope=>(await axe.run(document.querySelector(scope),{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}})).violations.map(v=>v.id),selector);
  assert.deepEqual(violations,[],selector+' accessibility '+violations);
 };
 await inspectA11y('.command-palette');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>{const el=document.querySelector('.command-palette');return !el||el.hidden;},null,{timeout:5000});

 // --- Annual export image ---
 let releaseLandmarks;
 const landmarksGate=new Promise(resolve=>{releaseLandmarks=resolve;});
 await page.route('**/data/shanghai-landmarks.json',async route=>{
  await landmarksGate;
  await route.fulfill({contentType:'application/json',body:'invalid JSON'});
 });
 await page.evaluate(()=>document.getElementById('annual').click());
 await page.locator('#annual-body .annual-stats').waitFor();
 await page.locator('#annual-months button').first().waitFor();
 await page.locator('#annual-months button').first().click();
 assert.deepEqual(await page.locator('#annual-month-stats use').evaluateAll(icons=>icons.map(icon=>icon.getAttribute('href'))),
  ['#icon-event'],'month summary follows the selected metric');
 assert.equal(await page.locator('#annual-months').getAttribute('aria-describedby'),'annual-detail-unit');
 assert.equal(await page.locator('#annual-month-title').evaluate(title=>title.closest('.annual-month-head').contains(document.querySelector('#annual-month-stats'))),true);
 assert.equal(await page.locator('#annual-review').evaluate(dialog=>getComputedStyle(dialog).touchAction),'pan-y');
 assert.equal(await page.locator('#annual-body canvas').count(),0);
 releaseLandmarks();
 await page.locator('#annual-map-retry').waitFor();
 const selectedYear = await page.locator('#annual-year-select').inputValue();
 await page.unroute('**/data/shanghai-landmarks.json');
 await page.locator('#annual-map-retry').click();
 assert.equal(await page.locator('#annual-year-select').inputValue(),selectedYear);
 await page.waitForSelector('#annual-body canvas',{timeout:20000});
 await page.waitForFunction(()=>{const button=document.querySelector('#annual-export');return button&&!button.disabled;},null,{timeout:20000});
 assert.equal(await page.locator('.annual-stat').count(),4);
 assert.equal(await page.locator('#annual-maps').getAttribute('data-annual-map-view'),'china','map starts on the national view');
 assert.ok(await page.locator('.annual-map-panel[data-annual-map-panel="china"] #annual-map').isVisible(),'national canvas is visible');
 assert.equal(await page.locator('.annual-map-panel[data-annual-map-panel="shanghai"]').isVisible(),false,'shanghai panel is hidden initially');
 await page.locator('[data-annual-map="shanghai"]').click();
 assert.equal(await page.locator('#annual-maps').getAttribute('data-annual-map-view'),'shanghai','map switch shows the shanghai view');
 assert.ok(await page.locator('.annual-map-panel[data-annual-map-panel="shanghai"] #annual-shanghai-map').isVisible(),'shanghai canvas is visible after switching');
 assert.equal(await page.locator('.annual-map-panel[data-annual-map-panel="china"]').isVisible(),false,'national panel is hidden while shanghai shows');
 await page.locator('[data-annual-map="china"]').click();
 assert.equal(await page.locator('#annual-maps').getAttribute('data-annual-map-view'),'china','map switch returns to the national view');
 const expenseButton=page.locator('.annual-panel-head #annual-metro-edit');
 assert.ok(await expenseButton.isVisible());
 const expenseInput=page.locator('#annual-metro-expense');
 await expenseButton.press('Enter');
 await expenseInput.fill('123.45');
 await expenseInput.press('Enter');
 assert.equal(await expenseButton.textContent(),'地铁 123.45 元');
 await expenseButton.press('Enter');
 await expenseInput.fill('88');
 await expenseInput.press('Escape');
 assert.equal(await expenseButton.textContent(),'地铁 123.45 元');
 assert.ok(await expenseButton.evaluate(node=>node===document.activeElement));
 assert.equal(await page.locator('.annual-bar-stem').first().evaluate(node=>getComputedStyle(node).backgroundColor),
  await page.locator('.annual-month-bar:not(.active) i').first().evaluate(node=>getComputedStyle(node).backgroundColor));
 await inspectA11y('#annual-review');
  await capture(page,'annual-review');
  assert.equal(await page.locator('#annual-new').count(),0);
  // Event/partner views render vertical bars; days reuse the shared monthly
  // chart and places show the ranking plus first-record/revisit drilldowns.
  for(const key of ['events','days','partners','places']){
   await page.locator('[data-annual-stat="'+key+'"]').click();
   assert.equal(await page.locator('.annual-stat[aria-pressed="true"]').count(),1);
   assert.ok(await page.locator('#annual-detail').isVisible());
   assert.equal(await page.locator('#annual-detail').getAttribute('data-metric'),key);
   const meta={events:['事件详情','件'],days:['天数详情','天'],places:['地点详情','个'],partners:['同伴详情','位']}[key];
   assert.equal(await page.locator('#annual-detail-title').textContent(),meta[0]);
   assert.equal(await page.locator('#annual-detail-unit').textContent(),'单位：'+meta[1]);
   assert.equal(await page.locator('#annual-summary').getAttribute('data-metric'),key);
   assert.equal(await page.locator('#annual-month-unit').count(),0);
   const changeEl=page.locator('#annual-detail .annual-detail-head .annual-detail-change');
   assert.equal(await changeEl.count(),1,key+' change note lives in the detail head');
   const changeText=(await changeEl.textContent()).trim();
   assert.ok(key==='events'?changeText===''||/与上年|比上年/.test(changeText):changeText==='',key+' shows the right change note');
   assert.equal(await changeEl.isVisible(),changeText!=='',key+' change note visibility follows its text');
   const headOrder=await page.locator('#annual-detail .annual-detail-head').evaluate(head=>[...head.children].map(child=>child.id||child.className));
   assert.deepEqual(headOrder,['annual-detail-heading','annual-detail-change'],key+' unifies the metric heading and change note');
   if(key==='days'){
    assert.equal(await page.locator('#annual-detail .annual-bars').count(),0,key+' reuses the shared monthly chart');
    assert.match((await page.locator('#annual-detail .annual-detail-note').textContent())||'',/周末 \d+ 天 · 周一至周五 \d+ 天/,key+' shows the weekend/weekday split');
    assert.equal(await page.locator('#annual-months .annual-month-bar').count(),12,'shared monthly chart keeps twelve months');
    continue;
   }
   if(key==='places'){
    assert.equal(await page.locator('#annual-detail .annual-bars').count(),0,key+' keeps no chart');
    assert.equal(await page.locator('#annual-detail .annual-detail-row').count(),0,key+' does not double-render place rows');
    const topRows=page.locator('#annual-top-places .annual-row');
    assert.ok(await topRows.count()>0,key+' ranking lives in the unified detail');
    const firstPlace=topRows.first();
    const placeName=(await firstPlace.locator('.annual-name').textContent()).trim();
    await firstPlace.click();
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-drilldown-title').textContent(),placeName);
    assert.equal(await page.locator('#place-detail-dialog').evaluate(dialog=>dialog.open),false,'annual place detail stays inline');
    assert.ok(await page.locator('#annual-place-open-main').isVisible());
    await page.locator('#annual-drilldown-back').click();
    await page.locator('#annual-body').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-drilldown').isVisible(),false);
    const firstRecord=page.locator('#annual-detail #annual-new');
    assert.equal(await firstRecord.count(),1,key+' shows one first-record button');
    assert.match(await firstRecord.textContent(),/首次记录 \d+ 个 · 占 \d+(?:\.\d+)?%/,'first-record button carries the percentage');
    await firstRecord.click();
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.ok(await page.locator('#annual-drilldown .annual-drill-row').count()>0,'first-record list is an inline drilldown');
    await page.locator('#annual-drilldown .annual-drill-row').first().click();
    assert.ok(await page.locator('#annual-place-open-main').isVisible(),'place detail pushes inside the same drilldown');
    await page.locator('#annual-drilldown-back').click();
    await page.locator('#annual-drilldown .annual-drill-row').first().waitFor();
    await page.locator('#annual-drilldown-back').click();
    await page.locator('#annual-body').waitFor({state:'visible'});
    if(await page.locator('#annual-detail #annual-revisits').count()){
     assert.match(await page.locator('#annual-detail #annual-revisits').textContent(),/重访 \d+ 个（其中首次 \d+）/,'revisit button carries the first-revisit count');
     const boxes=await page.locator('#annual-detail .annual-detail-more').evaluateAll(nodes=>nodes.map(node=>{const rect=node.getBoundingClientRect();return {top:rect.top,bottom:rect.bottom};}));
     assert.ok(boxes.length<2||boxes[1].top>=boxes[0].bottom,'place buttons keep vertical spacing');
    }
    continue;
   }
   assert.equal(await page.locator('#annual-detail .annual-detail-row').count(),0,key+' uses vertical bars');
   const bars=page.locator('#annual-detail .annual-bar');
   if(!await bars.count())continue;
   const values=await page.locator('#annual-detail .annual-bar-value').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim()));
   assert.equal(values.length,await bars.count(),key+' shows a value over every bar');
   assert.ok(values.every(value=>/^\d+$/.test(value)),key+' bar values are numeric');
   const labels=await page.locator('#annual-detail .annual-bar-label').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim()));
   assert.ok(await bars.count()<=8,key+' shows no more than eight bars');
   const srLabels=await page.locator('#annual-detail .annual-bar .sr-only').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim()));
   assert.equal(srLabels.length,await bars.count(),key+' bars keep a full screen-reader label');
   assert.ok(srLabels.every((label,index)=>label===labels[index]+' '+values[index]),key+' bars announce the full name and count');
   assert.equal(await page.locator('#annual-detail .annual-bar [title]').count(),0,key+' bars drop native titles');
   assert.equal(await page.locator('#annual-detail .annual-bar .annual-bar-tip').count(),0,key+' bars drop tooltips');
   assert.equal(await page.locator('#annual-detail .annual-bar-btn').count(),0,key+' bars are not buttons');
   const size=await page.locator('#annual-detail .annual-bars').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth}));
   assert.ok(size.scroll<=size.client+1,key+' bars must not overflow horizontally');
   if(key==='partners'&&await page.locator('#annual-detail .annual-mini-switch-group').count()){
    await page.locator('#annual-detail [data-partner-view="months"]').click();
    assert.ok(await page.locator('#annual-partner-body .annual-bar').count(),'shared-month view shows bars');
    assert.equal(await page.locator('#annual-detail [data-partner-view="months"]').getAttribute('aria-pressed'),'true');
    await page.locator('#annual-detail [data-partner-view="count"]').click();
    assert.ok(await page.locator('#annual-partner-body .annual-bar').count(),'count view restores the partner ranking');
   }
  }
  await page.locator('[data-annual-stat="events"]').click();
 await page.click('#annual-export');
 await page.waitForSelector('#report-preview-dialog[open] #report-preview-image canvas',{timeout:20000});
 const layout=page.locator('#report-preview-layout');
 const previewReady=async (reportPage,width,height,label='')=>reportPage.waitForFunction(([w,h,label])=>{
  const preview=document.querySelector('#report-preview-image canvas');
  return preview?.width===w&&preview.height===h&&!document.querySelector('#report-preview-save').disabled&&(!label||(preview.getAttribute('aria-label')||'').includes(label));
 },[width,height,label]);
 const canvasInfo=async()=>page.evaluate(()=>{
  const canvas=document.querySelector('#report-preview-image canvas');
  const data=canvas.getContext('2d').getImageData(0,0,Math.min(canvas.width,40),Math.min(canvas.height,40)).data;
  let opaque=0;
  for(let i=3;i<data.length;i+=4)if(data[i])opaque++;
  return {width:canvas.width,height:canvas.height,opaque};
 });
 // Annual preview drops the layout dropdown and switches the three square exports inline.
 assert.equal(await layout.isHidden(),true,'annual preview hides the layout dropdown');
 assert.deepEqual(await layout.evaluate(select=>[...select.options].map(option=>option.value)),[],'annual preview has no layout options');
 assert.match(await page.locator('#report-preview-position').textContent(),/1 \/ 3/);
 await previewReady(page,1080,1080,'数据洞察');
 const featured=await canvasInfo();
 assert.ok(featured.width>0&&featured.height>0&&featured.opaque>0,'featured card canvas should be non-empty');
 const previewBox=await page.locator('#report-preview-image canvas').boundingBox();
 await page.mouse.click(previewBox.x+previewBox.width*0.82,previewBox.y+previewBox.height*0.5);
 await previewReady(page,1080,1080,'全国足迹');
 assert.match(await page.locator('#report-preview-position').textContent(),/2 \/ 3/);
 for(const name of ['national','shanghai']){
  if(name==='shanghai'){
   await page.locator('#report-preview-image').focus();
   await page.keyboard.press('ArrowRight');
   await previewReady(page,1080,1080,'上海足迹');
   assert.match(await page.locator('#report-preview-position').textContent(),/3 \/ 3/);
  }
  const card=await canvasInfo();
  assert.ok(card.width>0&&card.height>0&&card.opaque>0,name+' square map card should be non-empty');
 }
 await page.locator('#report-preview-image').focus();
 await page.keyboard.press('ArrowRight');
 await previewReady(page,1080,1080,'数据洞察');
 assert.match(await page.locator('#report-preview-position').textContent(),/1 \/ 3/);
 await page.click('#report-preview-close');
 await page.click('#annual-close');

 // --- Map levels / labels / scale ---
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
 if(await page.locator('#map-body').isHidden())await page.click('#collapse-map');
 await page.waitForFunction(()=>document.querySelector('#map-body')&&!document.querySelector('#map-body').hidden);
 await page.selectOption('#level','domestic');
 const unit=page.getByRole('combobox',{name:'全国统计单位'});
 await unit.selectOption('city');
 await page.locator('.domestic-layer-control summary').click();
 await page.locator('.domestic-layer-control summary').press('Escape');
 assert.equal(await page.locator('.domestic-layer-control').evaluate(el=>el.open),false);
 await unit.selectOption('province');
 assert.equal(await page.locator('.domestic-layer-control').isHidden(),true);

 await page.selectOption('#level','shanghai');
 assert.equal(await page.locator('#map-title').textContent(),'地图·上海');
 await page.waitForFunction(()=>document.querySelectorAll('.region-label,.shanghai-feature-label').length>0);
 const shLabels=await page.$$eval('.region-label,.shanghai-feature-label',els=>els.map(el=>el.textContent.trim()));
 console.log('shanghai labels: '+shLabels.length+' -> '+shLabels.slice(0,12).join(' | '));
 const shanghaiScale=page.locator('#map .leaflet-control-scale-line');
 await page.locator('#map .leaflet-control-zoom-out').click();
 await page.waitForFunction(()=>document.querySelector('#map .leaflet-control-scale-line')?.textContent==='50 km');
 assert.equal(await page.locator('#map .leaflet-control-zoom-out').getAttribute('aria-disabled'),'true');
 const shanghaiLayers=page.locator('.shanghai-layer-control');
 await shanghaiLayers.locator('summary').click();
 await shanghaiLayers.getByLabel('轨道交通').check();
 if(await shanghaiLayers.evaluate(menu=>menu.open))await shanghaiLayers.locator('summary').click();
 for(let i=0;i<6;i++){
  const oldScale=await shanghaiScale.textContent();
  await page.locator('#map .leaflet-control-zoom-in').click();
  await page.waitForFunction(old=>document.querySelector('#map .leaflet-control-scale-line')?.textContent!==old,oldScale);
 }
 await page.locator('#map .shanghai-feature-label.station-label span').first().waitFor();
 const previousShanghaiScale=await shanghaiScale.textContent();
 assert.match(previousShanghaiScale,/^(?:500|300|200|100) m$/);
 await page.selectOption('#level','place');
 await page.waitForFunction(scale=>document.querySelector('#map .leaflet-control-scale-line')?.textContent===scale,previousShanghaiScale);
 await page.locator('#map .leaflet-control-zoom-in').click();
 const sharedScale=await page.locator('#map .leaflet-control-scale-line').textContent();
 assert.notEqual(sharedScale,previousShanghaiScale);
 await page.selectOption('#level','shanghai');
 await page.waitForFunction(scale=>document.querySelector('#map .leaflet-control-scale-line')?.textContent===scale,sharedScale);


 await page.selectOption('#level','country');
 assert.equal(await page.locator('#map-title').textContent(),'地图·国家 / 地区');
 await page.waitForFunction((previous)=>{
  const labels=[...document.querySelectorAll('.region-label')].map(el=>el.textContent.trim());
  return labels.includes('中国')&&!labels.some(label=>previous.includes(label));
 },shLabels);
 const countryLabels=await page.$$eval('.region-label',els=>els.map(el=>el.textContent.trim()));
 console.log('country labels: '+countryLabels.length+' -> '+countryLabels.slice(0,12).join(' | '));
 assert.ok(shLabels.length>0,'shanghai level should render district labels');
 assert.ok(!countryLabels.some(t=>shLabels.includes(t)),'country level must not keep Shanghai district labels: '+countryLabels.join(','));
 assert.ok(countryLabels.length<10,'country level should only label visited countries + China: '+countryLabels.join(','));
 assert.ok(countryLabels.some(t=>t==='中国'),'country level should label China');
 assert.equal(await page.locator('.leaflet-control-scale').count(),1,'exactly one scale control expected');
 await page.selectOption('#level','shanghai');
 await page.waitForFunction(scale=>document.querySelector('#map .leaflet-control-scale-line')?.textContent===scale,sharedScale);
 await inspectA11y('#map');
 assert.equal(errors.length,0,'no console/page errors: '+errors.join(' | '));

 // --- Mobile report headings and state across primary tabs ---
 const reports=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 const tripFixtures=[['20260104','20260107','测试甲之旅'],['20250104','20250107','测试乙之旅']]
  .flatMap(([start,end,title])=>['BEGIN:VEVENT','UID:'+start,'DTSTART;VALUE=DATE:'+start,
   'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:Museum',
   'DESCRIPTION:Day 1\\nPlace: Museum\\nDay 2\\nPlace: Park','END:VEVENT']).join('\r\n');
 await reports.route('**/api/calendar',route=>route.fulfill({
  contentType:'text/calendar',body:fixture.replace('END:VCALENDAR',tripFixtures+'\r\nEND:VCALENDAR'),
 }));
 await reports.goto('http://127.0.0.1:'+port+'/');
 await reports.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
 const reportTab=(view,target)=>reports.locator('[data-mobile-view="'+view+'"] [data-mobile-target="'+target+'"]');
 await reportTab('home','trips').click();
 const tripHeading=reports.locator('#trip-choice-title');
 await tripHeading.waitFor();
 assert.equal(await tripHeading.textContent(),'测试甲之旅');
 await reports.locator('[data-trip-day="1"]').waitFor();
 await reports.locator('#trip-choice').selectOption({index:1});
 const chosenTrip=await reports.locator('#trip-title').textContent();
 assert.equal(chosenTrip,'测试乙之旅');
 assert.equal(await tripHeading.textContent(),chosenTrip);
 assert.equal(await reports.locator('#trip-choice').evaluate(el=>getComputedStyle(el).opacity),'0');
 await reports.locator('[data-trip-day="1"]').click();
 const visibleStop=reports.locator('[data-trip-place]').first();
 await reports.locator('[data-trip-open]').first().click();
 await reports.locator('#place-detail-dialog[open]').waitFor();
 await reports.locator('#place-detail-close').click();
 assert.equal(await visibleStop.getAttribute('aria-pressed'),'true');
 await visibleStop.click();
 assert.equal(await visibleStop.getAttribute('aria-pressed'),'false');
 await reports.locator('#app-toast button').click();
 assert.equal(await visibleStop.getAttribute('aria-pressed'),'true');
 await reports.locator('#trip-share').click();
 await reports.locator('#report-preview-layout').selectOption('card');
 await previewReady(reports,1080,1350);
 const downloadPromise=reports.waitForEvent('download');
 await reports.locator('#report-preview-save').click();
 assert.match((await downloadPromise).suggestedFilename(),/-分享卡\.png$/);
 await reports.locator('#report-preview-close').click();
 // Multi-day day headings stick to the trip list's own scroll container and hand off to the next date.
 await reports.locator('[data-trip-day="1"]').click();
 assert.equal(await reports.locator('#trip-locations .trip-group').count(),1,'single day shows one day group');
 assert.equal(await reports.locator('#trip-locations .trip-group > summary').first().evaluate(el=>getComputedStyle(el).position),'sticky','single day heading stays sticky');
 await reports.locator('[data-trip-day="-1"]').click();
 await reports.waitForFunction(()=>document.querySelectorAll('#trip-locations .trip-group').length>=2);
 const tripSticky=await reports.evaluate(()=>{
  const list=document.querySelector('#trip-locations');
  const groups=[...list.querySelectorAll('.trip-group')];
  for(const group of groups){
   const fill=document.createElement('div');
   fill.className='e2e-trip-fill';
   fill.style.height='800px';
   group.append(fill);
  }
  const firstSummary=groups[0].querySelector('summary');
  const stickyStyle=getComputedStyle(firstSummary);
  list.scrollTop=120;
  const firstTop=firstSummary.getBoundingClientRect().top-list.getBoundingClientRect().top;
  list.scrollTop=groups[0].offsetHeight+60;
  const secondSummary=groups[1].querySelector('summary');
  const secondTop=secondSummary.getBoundingClientRect().top-list.getBoundingClientRect().top;
  const previousBottom=firstSummary.getBoundingClientRect().bottom-list.getBoundingClientRect().top;
  const result={position:stickyStyle.position,top:stickyStyle.top,firstTop,secondTop,previousBottom,groups:groups.length};
  list.scrollTop=0;
  for(const fill of list.querySelectorAll('.e2e-trip-fill')) fill.remove();
  return result;
 });
 assert.equal(tripSticky.position,'sticky','trip day headings use sticky positioning');
 assert.equal(tripSticky.top,'0px','trip day headings stick to the top of the trip list');
 assert.ok(Math.abs(tripSticky.firstTop)<2,'the first day heading stays pinned while its day scrolls');
 assert.ok(Math.abs(tripSticky.secondTop)<2,'the next day heading takes over at the top');
 assert.ok(tripSticky.previousBottom<=1,'the finished day heading scrolls out instead of overlapping');
 // Restore the previous single-day selection so resuming later keeps day 1 active.
 await reports.locator('[data-trip-day="1"]').click();
 await reportTab('trips','annual').click();
 const review=reports.locator('#annual-review');
 const heading=review.locator('.report-page-heading');
 await review.locator('#annual-body canvas').first().waitFor();
 assert.equal(await heading.locator('.mobile-report-title').textContent(),'回顾');
 assert.ok(await heading.locator('#annual-year-select').isVisible());
 assert.ok(await heading.locator('#annual-prev').isVisible());
 assert.equal(await review.locator('.annual-legend, .annual-map-head .annual-map-credit').count(),0);
 assert.ok(await review.locator('.annual-map-source a').isVisible());
 assert.equal(await heading.locator('#annual-export use').getAttribute('href'),'#icon-activity-picture');
 assert.equal(await reports.locator('#report-preview-save use').getAttribute('href'),'#icon-download');
 await heading.locator('#annual-prev').click();
 assert.equal(await heading.locator('#annual-year-select').inputValue(),'2025');
 await heading.locator('#annual-next').click();
 assert.equal(await heading.locator('#annual-year-select').inputValue(),'2026');
 await heading.locator('#annual-prev').click();
 const restingTop=(await heading.boundingBox()).y;
 await review.evaluate(el=>{el.scrollTop=160;});
 const reviewPosition=await review.evaluate(el=>el.scrollTop);
 assert.ok(reviewPosition>0);
 assert.ok(Math.abs((await heading.boundingBox()).y-restingTop)<2);
 await heading.locator('#annual-next').click();
 assert.equal(await review.evaluate(el=>el.scrollTop),reviewPosition);
 await heading.locator('#annual-year-select').selectOption('2025');
 assert.equal(await review.evaluate(el=>el.scrollTop),reviewPosition);
 await reportTab('annual','trips').click();
 await reports.locator('#trip-title').filter({hasText:chosenTrip}).waitFor();
 assert.equal(await reports.locator('[data-trip-day="1"]').getAttribute('aria-pressed'),'true');
 await reportTab('trips','annual').click();
 await reports.waitForFunction(()=>document.querySelector('#annual-body')?.getAttribute('aria-busy')==='false');
 assert.equal(await review.locator('#annual-year-select').inputValue(),String(await reports.evaluate(()=>new Date().getFullYear())));
 await reports.setViewportSize({width:320,height:700});
 const yearBox=await heading.locator('#annual-year-select').boundingBox();
 const actionBox=await heading.locator('#annual-export').boundingBox();
 assert.ok(yearBox.x+yearBox.width<=actionBox.x && Math.abs(yearBox.y-actionBox.y)<10);
 assert.ok(await reports.locator('.report-download-label').evaluate(el=>getComputedStyle(el).display==='none'));
 await reportTab('annual','places').click();
 assert.equal(await reportTab('home','places').getAttribute('aria-current'),'page');
 await reports.setViewportSize({width:844,height:390});
 await reportTab('home','home').click();
 assert.equal(await reportTab('home','home').getAttribute('aria-current'),'page');
 await reports.close();

 // Restrict the period, then use the independent cross-library search to reach an old place without changing filters.
 const narrow=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,reducedMotion:'reduce'});
 await narrow.clock.setFixedTime(new Date(2026,5,14,12));
 await narrow.goto('http://127.0.0.1:'+port+'/');
 await narrow.locator('#events .event').first().waitFor();
 await capture(narrow,'narrow-320');
 await narrow.keyboard.press('/');
 assert.equal(await narrow.evaluate(()=>document.activeElement.id),'search');
 await narrow.click('#saved-views');
 assert.ok((await narrow.locator('#save-view button.primary').boundingBox()).height>=44);
 await narrow.keyboard.press('Escape');
 await narrow.click('#showsearch');
 const go=view=>narrow.locator('[data-mobile-view="home"] [data-mobile-target="'+view+'"]').click();
 await narrow.click('#timeline-range');
 await narrow.fill('#from','2026-01-03');
 await narrow.fill('#to','2026-01-03');
 await narrow.click('#timeline-range-form button[type=submit]');
 await go('places');
 assert.ok(await narrow.locator('#places-filter').isHidden(),'place filter stays hidden in the current scope');
 // Search spans the whole library even while the calendar only covers a single day.
 await setPlaceSearch(narrow,true);
 assert.equal(await narrow.locator('#places-search').getAttribute('aria-expanded'),'true','search expands');
 await narrow.fill('#insight-search','Park');
 const result=narrow.locator('.places-list [data-insight-open="Park"]');
 await result.waitFor();
 assert.match(await result.textContent(),/次/,'cross-scope search row shows the visit count');
 assert.doesNotMatch(await result.textContent(),/范围外/,'the row no longer shows an out-of-range label');
 assert.ok(await result.locator('.place-meta').evaluate(el=>el.scrollWidth<=el.clientWidth),'scope and date fit');
 await result.click();
 assert.match(await narrow.locator('[data-visit-scope="0"]').textContent(),/当前(结果|范围) 0 次/);
 assert.equal(await narrow.locator('[data-visit-scope="1"]').getAttribute('aria-pressed'),'true');
 await narrow.locator('[data-visit-scope="0"]').click();
 assert.equal(await narrow.locator('[data-insight-event]').count(),0);
 await narrow.locator('[data-visit-scope="1"]').click();
 assert.equal(await narrow.locator('[data-insight-event]').count(),1);
 await narrow.click('#place-detail-close');
 await narrow.click('.places-list [data-insight-filter="Park"]');
 await go('home');
 await narrow.click('[data-suggest-filter]');
 await narrow.locator('#events .event').first().waitFor();
 await narrow.click('#app-toast button');
 await narrow.locator('[data-reset-event-filters]').waitFor();
 await narrow.click('[data-reset-event-filters]');
 await narrow.locator('#events .event').first().waitFor();
 assert.equal(await narrow.evaluate(()=>document.documentElement.scrollWidth),320);
 await narrow.close();

 // --- Place scope: current vs all, record-state categories, meta layout, narrow fit ---
 {
  const scopePage=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const scopeErrors=[];
  scopePage.on('console',m=>{if(m.type()==='error')scopeErrors.push(m.text());});
  scopePage.on('pageerror',e=>scopeErrors.push(String(e)));
  await scopePage.clock.setFixedTime(new Date(2026,5,14,12));
  // Synthetic extras: one place only in the library, one visited long ago, one hidden by rules.
  const scopeExtra=[
   ['BEGIN:VEVENT','UID:scope-history','DTSTART:20180303T100000Z','SUMMARY:历史访问','LOCATION:历史地点','END:VEVENT'],
   ['BEGIN:VEVENT','UID:scope-filtered','DTSTART:20210502T100000Z','SUMMARY:过滤访问','LOCATION:Synthetic excluded place','END:VEVENT'],
  ].map(event=>event.join('\r\n')).join('\r\n');
  const scopeCalendar=fixture.replace('END:VCALENDAR',scopeExtra+'\r\nEND:VCALENDAR');
  await scopePage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:scopeCalendar}));
  await scopePage.route('**/api/places',async route=>{
   const response=await route.fetch();
   const data=await response.json();
   data.places=data.places||[];
   for(const [location,lat,lon] of [
    ['历史地点','31.5','121.5'],
    ['Library only place','35.6','139.7'],
    ['Synthetic excluded place','31.2','121.2'],
   ])
    data.places.push({location,address:'',adcode:'',lat,lon,datum:'wgs84',type:'other',valid:'',aliases:'',business_area:''});
   await route.fulfill({response,json:data});
  });
  await scopePage.goto('http://127.0.0.1:'+port+'/');
  await scopePage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
  await scopePage.click('#timeline-range');
  await scopePage.waitForSelector('#timeline-range-dialog[open]');
  await scopePage.fill('#from','2026-01-01');
  await scopePage.fill('#to','2026-01-03');
  await scopePage.click('#timeline-range-form button[type=submit]');
  await scopePage.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
  await scopePage.waitForSelector('#places .places-item',{timeout:10000});
  const scope=scopePage.locator('#places-scope');
  await scope.waitFor();
  // Fixed contract: native two-state button, current is the default, first of the header controls.
  assert.equal(await scope.evaluate(el=>el.tagName),'BUTTON','#places-scope is a native button');
  assert.equal(await scope.getAttribute('type'),'button','scope button has type=button');
  assert.equal(await scope.getAttribute('aria-pressed'),'false','current scope is unpressed by default');
  assert.equal((await scope.textContent()).trim(),'当前','scope button shows the current state');
  assert.equal(await scope.getAttribute('aria-label'),'地点范围：当前范围','scope button carries the full current label');
  assert.ok(await scopePage.locator('#places-filter').isHidden(),'place filter is hidden by default');
  assert.equal(await scopePage.evaluate(()=>document.querySelector('#places-scope').parentElement?.id),'places-header-controls','scope lives in the header controls');
  assert.equal(await scopePage.evaluate(()=>document.querySelector('#places-header-controls')?.firstElementChild?.id),'places-scope','scope is the first header control');
  assert.equal(await scopePage.locator('.places-head #places-scope').count(),1,'scope sits in the places title area');
  assert.ok(await scope.isVisible(),'scope is visible beside the title');
  await scopePage.locator('#collapse-places').click();
  assert.ok(await scope.isHidden(),'scope collapses together with the other header controls');
  await scopePage.locator('#collapse-places').click();
  assert.ok(await scope.isVisible(),'scope returns when the toolbar reopens');
  // Place rows drop the right-side counter; the second line carries city · count · first · last.
  assert.equal(await scopePage.locator('#places .place-visits').count(),0,'right-side place-visits is removed');
  const museumMeta=scopePage.locator('[data-insight-open="Museum"] .place-meta');
  await museumMeta.waitFor();
  const museumText=await museumMeta.innerText();
  assert.match(museumText,/次/,'place meta shows the visit count');
  assert.match(museumText,/'\d{2}\/\d{2}\/\d{2}/,'place meta shows two-digit apostrophe dates');
  assert.doesNotMatch(museumText,/范围外/,'place meta no longer shows an out-of-range label');
  // Highlight follows sortOrder: count, then first, then last.
  const emphasis=meta=>meta.evaluate(el=>{
   const weight=node=>{const value=getComputedStyle(node).fontWeight;return value==='bold'?700:(Number(value)||400);};
   const cls=node=>typeof node.className==='string'?node.className:'';
   const bold=node=>node.tagName==='B'||node.tagName==='STRONG'||weight(node)>=600||/(^|\s)(is-bold|is-active|is-current|active|current|emphasis)(\s|$)/.test(cls(node));
   const texts=[];
   for(const node of el.querySelectorAll('*')){
    const text=node.textContent.trim();
    if(text&&bold(node))texts.push(text);
   }
   const dates=[...new Set(el.textContent.match(/'?\d{2}\/\d{2}\/\d{2}/g)||[])];
   return {bold:texts,dates,text:el.textContent};
  });
  await scopePage.selectOption('#insight-sort','count-desc');
  const emCount=await emphasis(museumMeta);
  assert.ok(emCount.bold.some(text=>/\d+\s*次/.test(text)),'count fragment is emphasised under count sort: '+JSON.stringify(emCount));
  const dateKey=value=>value.replace(/^'/,'');
  await scopePage.selectOption('#insight-sort','first-desc');
  const emFirst=await emphasis(museumMeta);
  const firstDates=[...emFirst.dates.map(dateKey)].sort();
  assert.ok(emFirst.bold.some(text=>firstDates[0]&&text.includes(firstDates[0])),'first date is emphasised under first sort: '+JSON.stringify(emFirst));
  await scopePage.selectOption('#insight-sort','last-desc');
  const emLast=await emphasis(museumMeta);
  const lastDates=[...emLast.dates.map(dateKey)].sort();
  assert.ok(emLast.bold.some(text=>lastDates.at(-1)&&text.includes(lastDates.at(-1))),'last date is emphasised under last sort: '+JSON.stringify(emLast));
  // Current scope only follows the calendar, so library-only/history/filtered places stay hidden.
  for(const name of ['Library only place','历史地点','Synthetic excluded place'])
   assert.equal(await scopePage.locator('[data-insight-open="'+name+'"]').count(),0,'current scope hides '+name);
  await setPlaceView(scopePage,true);
  const categorySelect=scopePage.locator('.places-category');
  await categorySelect.waitFor();
  assert.ok(!(await categorySelect.locator('option').allTextContents()).includes('记录状态'),'current scope has no record-state category');
  // Switching to all scope must not disturb the calendar, and must add the whole library.
  await setPlaceView(scopePage,false);
  const eventsBefore=await scopePage.locator('#event-count').textContent();
  const rangeBefore=await scopePage.locator('#timeline-range-label').textContent();
  await scope.click();
  await scopePage.waitForFunction(()=>document.querySelector('#places-scope')?.getAttribute('aria-pressed')==='true');
  assert.equal((await scope.textContent()).trim(),'全部','scope button shows the all state');
  assert.equal(await scope.getAttribute('aria-label'),'地点范围：全部范围','scope button carries the full all label');
  assert.ok(await scopePage.locator('#places-filter').isHidden(),'place filter stays hidden in the all scope');
  assert.equal(await scopePage.locator('#event-count').textContent(),eventsBefore,'scope switch keeps the calendar event count');
  assert.equal(await scopePage.locator('#timeline-range-label').textContent(),rangeBefore,'scope switch keeps the date range');
  for(const name of ['Library only place','历史地点']) assert.ok(await scopePage.locator('[data-insight-open="'+name+'"]').isVisible(),'all scope lists '+name);
  const noneMeta=scopePage.locator('[data-insight-open="Library only place"] .place-meta');
  assert.match(await noneMeta.innerText(),/暂无记录|已过滤/,'zero-record rows show a state instead of a date');
  assert.doesNotMatch(await noneMeta.innerText(),/'\d{2}\/\d{2}\/\d{2}/,'zero-record rows have no fabricated date');
  // All scope offers the record-state category as four labelled, independent buckets.
  await setPlaceView(scopePage,true);
  await categorySelect.waitFor();
  const allCategories=await categorySelect.locator('option').allTextContents();
  assert.ok(allCategories.includes('记录状态'),'all scope offers the record-state category');
  assert.ok(allCategories.includes('营业状态'),'business status remains an independent category');
  await categorySelect.selectOption('recordState');
  const stateButtons=scopePage.locator('[data-insight-region-level="recordState"]');
  await stateButtons.first().waitFor();
  const buckets=await stateButtons.evaluateAll(buttons=>buttons.map(button=>({state:button.dataset.insightRegionDrill,text:button.textContent.replace(/\s+/g,'')})));
  for(const [state,label] of Object.entries({recorded:'有记录',history:'历史记录',filtered:'已过滤',none:'暂无记录'})){
   const bucket=buckets.find(row=>row.state===state);
   assert.ok(bucket,'record-state bucket '+state+' exists');
   assert.ok(bucket.text.includes(label),'bucket '+state+' is labelled '+label+': '+bucket.text);
  }
  const drillState=async state=>{
   const button=scopePage.locator('[data-insight-region-level="recordState"][data-insight-region-drill="'+state+'"]');
   if(!(await button.count()))return false;
   await button.click();
   await scopePage.waitForTimeout(60);
   return true;
  };
  const resetCategory=async()=>{if(await scopePage.locator('.places-category-root').count())await scopePage.locator('.places-category-root').click();};
  await drillState('recorded');
  assert.ok(await scopePage.locator('[data-insight-open="Museum"]').isVisible(),'recorded bucket lists in-range places');
  assert.equal(await scopePage.locator('[data-insight-open="Library only place"]').count(),0,'recorded bucket excludes zero-record places');
  await resetCategory();
  await drillState('history');
  assert.ok(await scopePage.locator('[data-insight-open="历史地点"]').isVisible(),'history bucket lists out-of-range places');
  assert.equal(await scopePage.locator('[data-insight-open="Museum"]').count(),0,'history bucket excludes in-range places');
  await resetCategory();
  await drillState('filtered');
  assert.ok(await scopePage.locator('[data-insight-open="Synthetic excluded place"]').isVisible(),'filtered bucket lists rule-excluded places');
  await resetCategory();
  await drillState('none');
  assert.ok(await scopePage.locator('[data-insight-open="Library only place"]').isVisible(),'none bucket lists library-only places');
  await resetCategory();
  // Returning to the current scope must drop the all-only record-state category.
  await scope.click();
  await scopePage.waitForFunction(()=>document.querySelector('#places-scope')?.getAttribute('aria-pressed')==='false');
  await setPlaceView(scopePage,true);
  await categorySelect.waitFor();
  assert.ok(!(await categorySelect.locator('option').allTextContents()).includes('记录状态'),'returning to current drops the record-state category');
  // Narrow screen must not overflow and must keep the scope menu usable.
  await setPlaceView(scopePage,false);
  await scopePage.setViewportSize({width:320,height:700});
  await scopePage.waitForTimeout(80);
  assert.ok(await scope.isVisible(),'scope stays usable at 320px');
  assert.equal(await scopePage.evaluate(()=>document.documentElement.scrollWidth),320,'320px layout has no horizontal overflow');
  const narrowMeta=scopePage.locator('[data-insight-open="Museum"] .place-meta');
  assert.ok(await narrowMeta.evaluate(el=>el.scrollWidth<=el.clientWidth),'place meta fits at 320px');
  const narrowHeading=await scopePage.locator('.places-head').evaluate(header=>{
   const headerRect=header.getBoundingClientRect();
   const title=header.querySelector('#collapse-places');
   const controls=[title,...header.querySelectorAll('#places-scope, #places-sort-picker, #places-view, #places-search')].filter(el=>el.getBoundingClientRect().height>0);
   const centers=controls.map(el=>{const rect=el.getBoundingClientRect();return rect.top+rect.height/2;});
   return {height:headerRect.height,
    centerSpread:Math.max(...centers)-Math.min(...centers),
    titleOverflow:title.scrollWidth-title.clientWidth,
    headerOverflow:header.scrollWidth-header.clientWidth};
  });
  assert.ok(narrowHeading.height<=48,'320px place heading stays a single row no taller than 48px');
  assert.ok(narrowHeading.centerSpread<=2,'320px title and scope controls keep their centres vertically aligned');
  assert.ok(narrowHeading.headerOverflow<=0,'320px place heading has no horizontal overflow');
  assert.ok(narrowHeading.titleOverflow<=0,'320px place title has no horizontal overflow');
  const fourDigit=await scopePage.locator('.places-head').evaluate(header=>{
   const count=header.querySelector('#places-count'), filter=header.querySelector('#places-filter'), controls=header.querySelector('#places-header-controls');
   const title=header.querySelector('#collapse-places');
   const original=count.innerHTML, hidden=filter.hidden;
   count.innerHTML='<span class="count-hit">1024</span> / <span class="count-total">1054</span> 个';
   filter.hidden=false;
   const boxes=[count,filter,controls].map(el=>el.getBoundingClientRect());
   const result={ordered:boxes.every((box,i)=>!i||box.left>=boxes[i-1].right),
    height:header.getBoundingClientRect().height,
    overflow:header.scrollWidth-header.clientWidth,
    titleText:title.textContent.trim(),
    titleVisible:title.getBoundingClientRect().height>0&&getComputedStyle(title).visibility!=='hidden'};
   count.innerHTML=original;filter.hidden=hidden;
   return result;
  });
  assert.ok(fourDigit.ordered,'four-digit filtered count, filter hint and controls stay left-to-right');
  assert.ok(fourDigit.height<=48,'four-digit filtered count keeps the 320px heading on one row');
  assert.ok(fourDigit.overflow<=0,'four-digit filtered count does not overflow the 320px heading');
  assert.match(fourDigit.titleText,/地点/,'the 地点 title stays visible while a filter is active at 320px');
  assert.ok(fourDigit.titleVisible,'the place title remains on screen when filtered at 320px');
  // Settings must no longer duplicate the place library list.
  assert.equal(await scopePage.locator('#settings-drawer .place-library-row').count(),0,'settings place rows are removed');
  assert.equal(await scopePage.locator('#settings-drawer #place-list-search').count(),0,'settings place search is removed');
  assert.equal(await scopePage.locator('#settings-drawer #place-list-status').count(),0,'settings place status filter is removed');
  assert.equal(await scopePage.locator('#settings-drawer [data-source="places"]').count(),1,'settings keeps the places read entry');
  assert.equal(scopeErrors.length,0,'place scope page had no console/page errors: '+scopeErrors.join(' | '));
  await scopePage.close();
 }

 // Keep the same server and fixture across a fresh navigation and reload.
 const timing = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 const origin = 'http://127.0.0.1:' + port + '/';
 for (const phase of ['cold', 'warm']) {
  const started = performance.now();
  const record = {};
  if (phase === 'cold') await timing.goto(origin,{waitUntil:'commit'});
  else await timing.reload({waitUntil:'commit'});
  await timing.locator('#events [data-event-detail]').first().waitFor();
  record.events = Math.round(performance.now()-started);
  const placeStart = performance.now();
  await timing.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
  await timing.locator('#places [data-insight-open]').first().waitFor();
  record.places = Math.round(performance.now()-placeStart);
  const annualStart = performance.now();
  await timing.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"]').click();
  await timing.locator('#annual-body .annual-stats').waitFor();
  record.summary = Math.round(performance.now()-annualStart);
  await timing.locator('#annual-body canvas').first().waitFor();
  record.maps = Math.round(performance.now()-annualStart);
  console.log('atlas timing '+phase+' (ms): '+JSON.stringify(record));
  await timing.locator('[data-annual-stat="places"]').click();
  const place = timing.locator('[data-annual-place]').first();
  await place.click();
  await timing.locator('#annual-drilldown').waitFor({state:'visible'});
  assert.equal(await timing.locator('#place-detail-dialog').evaluate(dialog=>dialog.open),false,'annual place detail stays inline');
  await timing.locator('#annual-drilldown-back').click();
  assert.equal(await place.evaluate(button=>document.activeElement===button),true);
 }
 await timing.locator('#annual-close').click();
 await timing.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]').click();
 const rowPlace = timing.locator('#events [data-filter-place]').first();
 await rowPlace.press('Enter');
 await timing.locator('#place-detail-close').click();
 assert.equal(await rowPlace.evaluate(button=>button===document.activeElement),true);
 const eventButton = timing.locator('#events [data-event-detail]').first();
 await eventButton.click();
 assert.ok(await timing.locator('#event-detail-view-day').isVisible());
 const eventPlace = timing.locator('#event-detail-data [data-event-place]').first();
 assert.equal(await eventPlace.evaluate(el=>el.tagName),'BUTTON');
 const eventPlaceName = await eventPlace.textContent();
 await eventPlace.click();
 assert.equal(await timing.locator('#place-detail-title').textContent(), eventPlaceName);
 await timing.locator('#place-detail-close').click();
 assert.equal(await eventPlace.evaluate(button=>document.activeElement===button),true);
 await timing.locator('#event-detail-close').click();
 const socialEvent = timing.locator('#events [data-event-detail]').filter({hasText:/^Test$/});
 await socialEvent.click();
 const partner = timing.locator('#event-detail-data button[title^="筛选同伴"]').first();
 const partnerName = await partner.textContent();
 await partner.press('Enter');
 assert.ok(await timing.locator('#event-detail-dialog').isHidden());
 assert.match(await timing.locator('#activefilters').textContent(),new RegExp(partnerName));
 await socialEvent.click();
 await timing.locator('#event-detail-data button[title^="筛选商圈"]').click();
 assert.match(await timing.locator('#place-filter-chips').textContent(),/测试商圈/);
 await timing.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
 await setPlaceSearch(timing,true);
 const localPlaceSearch=timing.locator('#insight-search');
 await localPlaceSearch.fill('Park');
 await timing.locator('#filter-dock-clear').click();
 assert.equal(await localPlaceSearch.inputValue(),'Park');
 assert.ok(await timing.locator('.places-list [data-insight-open="Park"]').isVisible());
 assert.ok(await timing.locator('#filter-summary').isHidden());
 await timing.close();

 // Verify which elements move when each pane is scrolled on mobile and in split view.
 for (const viewport of [{width:390,height:844},{width:1500,height:950}]) {
  const layout = await browser.newPage({viewport});
  await guardExternal(layout);
  if(shotsEnabled) await layout.clock.setFixedTime(new Date(2026,5,14,12));
  await layout.goto(origin);
  await layout.locator('#events [data-event-detail]').first().waitFor();
  if(viewport.width<=1000) await capture(layout,'home');
  const split = viewport.width > 1000;
  const verifyScroll = (pane, sectionBody, toggle, scroller, heading) =>
   layout.evaluate(({pane,sectionBody,toggle,scroller,heading,split}) => {
    const root = document.querySelector(pane);
    const section = document.querySelector(sectionBody);
    if (!section.hidden) document.querySelector(toggle).click();
    const list = document.querySelector(scroller);
    const header = document.querySelector(heading);
    const spacer = document.createElement('div');
    spacer.style.height = '1200px';
    list.append(spacer);
    if (split) root.scrollTop = 300;
    else window.scrollTo(0,300);
    const sticky = getComputedStyle(header).position==='sticky' &&
     Math.abs(header.getBoundingClientRect().top -
      (split ? root.getBoundingClientRect().top + parseFloat(getComputedStyle(root).paddingTop) : parseFloat(getComputedStyle(header).top))) < 2;
    if (!sticky) throw Error(JSON.stringify({pane,split,position:getComputedStyle(header).position,
     stickyTop:getComputedStyle(header).top,top:header.getBoundingClientRect().top,
     rootTop:root.getBoundingClientRect().top,rootScroll:root.scrollTop,windowScroll:window.scrollY,
     rootOverflow:getComputedStyle(root).overflowY,width:document.querySelector('main').clientWidth}));
    if (split) root.scrollTop = 0;
    else window.scrollTo(0,0);
    document.querySelector(toggle).click();
    const fixedHeader = section.previousElementSibling;
    const before = fixedHeader.getBoundingClientRect().top;
    list.scrollTop = 220;
    const independent = list.scrollTop > 0 && Math.abs(fixedHeader.getBoundingClientRect().top-before)<2;
    spacer.remove();
    list.scrollTop = 0;
    return {sticky,independent};
   },{pane,sectionBody,toggle,scroller,heading,split});
  assert.deepEqual(await verifyScroll('.home-overview','#timeline-body','#collapse-timeline','#eventlist-body','#event-sticky'),
   {sticky:true,independent:true});
  if (!split) await layout.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
  await layout.locator('#places [data-insight-open]').first().waitFor();
  if(split) await capture(layout,'wide-split');
  assert.deepEqual(await verifyScroll('.places-pane','#map-body','#collapse-map','.places-scroll','.places-head'),
   {sticky:true,independent:true});
  const gaps = await layout.evaluate(split=>{
   const gap = (upper, lower) => {
    const first = document.querySelector(upper).getBoundingClientRect();
    const second = document.querySelector(lower).getBoundingClientRect();
    return second.top-first.bottom;
   };
   return {places:gap('.places-pane > .map-card','#places'),
    events:split ? gap('.timeline-main','.home-overview > .events') : null};
  },split);
  assert.ok(gaps.places > 0);
  if (split) assert.ok(Math.abs(gaps.places-gaps.events)<1,JSON.stringify(gaps));
  if (!split) {
   await layout.locator('[data-insight-open="Museum"]').click();
   const locate = layout.locator('#place-detail-dialog [data-insight-locate="Museum"]');
   assert.equal(await locate.locator('xpath=ancestor::dd/preceding-sibling::dt[1]').textContent(),'地址');
   await locate.click();
   const scale = layout.locator('#map .leaflet-control-scale-line');
   await scale.waitFor();
   await layout.locator('#map .leaflet-control-zoom-in').click();
   await layout.locator('#map .close-place-label').filter({hasText:'Museum'}).waitFor();
  }
  if (split) {
   const toolbar=layout.locator('.app-toolbar');
   const label=layout.locator('#timeline-range-label');
   const dateText=await label.textContent();
   await label.evaluate(el=>{el.textContent='2020 年 1 月至 2026 年 12 月 · 合成时间范围 '.repeat(5);});
   await layout.setViewportSize({width:1450,height:950});
   await layout.waitForFunction(()=>document.querySelector('.app-toolbar').classList.contains('reports-at-end'));
   const aligned=await toolbar.evaluate(root=>{
    const reports=root.querySelector('.toolbar-reports').getBoundingClientRect();
    const settings=root.querySelector('#toggle-settings').getBoundingClientRect();
    return settings.left-reports.right<16;
   });
   assert.equal(aligned,true);
   await label.evaluate((el,text)=>{el.textContent=text;},dateText);
   await layout.setViewportSize(viewport);
   await layout.waitForFunction(()=>!document.querySelector('.app-toolbar').classList.contains('reports-at-end'));
  }
  await layout.close();
 }
 {
  const failureMap=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  let releaseLandmarks;
  const delayedLandmarks=new Promise(resolve=>{releaseLandmarks=resolve;});
  let attempts=0,rejectLandmarks=true;
  await failureMap.route('**/data/shanghai-landmarks.json',async route=>{
   attempts++;
   if(rejectLandmarks){await route.fulfill({status:503,body:''});return;}
   await delayedLandmarks;
   await route.continue();
  });
  try{
   await failureMap.goto(origin);
   await failureMap.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
   await failureMap.locator('#collapse-map').click();
   const setSearch=value=>failureMap.locator('#search').evaluate((input,text)=>{
    input.value=text;
    input.dispatchEvent(new Event('input',{bubbles:true}));
   },value);
   await setSearch('nothingmatchesmaptest');
   await failureMap.locator('#map-empty').waitFor();
   await setSearch('');
   await failureMap.locator('#map-empty').waitFor({state:'hidden'});
   const resetResults=failureMap.locator('#reset');
   await resetResults.waitFor({state:'visible'});
  if(await resetResults.getAttribute('aria-label')==='显示全部标记') await resetResults.click();
   await failureMap.waitForFunction(()=>{
    const map=document.querySelector('#map');
    if(!map)return false;
    const bounds=map.getBoundingClientRect();
    for(const marker of document.querySelectorAll('#map .visit-marker, #map .place-cluster')){
     const box=marker.getBoundingClientRect();
     if(!box.width||!box.height)continue;
     const x=box.left+box.width/2,y=box.top+box.height/2;
     if(x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom)continue;
     if(x<0||x>window.innerWidth||y<0||y>window.innerHeight)continue;
     const hit=document.elementFromPoint(x,y);
     if(!(hit===marker||marker.contains(hit)))continue;
     document.querySelectorAll('[data-e2e-map-point]').forEach(node=>node.removeAttribute('data-e2e-map-point'));
     marker.setAttribute('data-e2e-map-point','');
     return true;
    }
    return false;
   },null,{timeout:15000});
   const mapPoint=failureMap.locator('[data-e2e-map-point]');
   await mapPoint.tap();
   await failureMap.locator('#map-touch-confirm').waitFor();
   assert.match(await failureMap.locator('#map-touch-confirm').textContent(),/查看详情|放大查看|展开重叠地点/);
   await failureMap.locator('#map-touch-cancel').click();
   await failureMap.locator('#map-touch-actions').waitFor({state:'hidden'});

   await failureMap.locator('#level').selectOption('shanghai');
   await failureMap.locator('#map-retry').waitFor();
   assert.match(await failureMap.locator('#map-view-status').textContent(),/上海轨交、道路及地标/);
   await failureMap.locator('#map .region-label').first().waitFor();
   rejectLandmarks=false;
   await failureMap.locator('#map-retry').click();
   await failureMap.locator('#level').selectOption('country');
   await failureMap.locator('#map .region-label').filter({hasText:/^中国$/}).waitFor();
   releaseLandmarks();
   await failureMap.locator('#map-view-feedback').waitFor({state:'hidden'});
   await failureMap.locator('#level').selectOption('shanghai');
   await failureMap.locator('#map-view-feedback').waitFor({state:'hidden'});
   assert.ok(attempts>=2,'Shanghai resource must be retried');
  }finally{
   releaseLandmarks();
   await failureMap.close();
  }
 }

  // --- Mobile timeline-range dialog on the places pane (synthetic fixture) ---
  {
   const draft = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
   try {
    await draft.goto(origin);
    await draft.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    await draft.click('#timeline-range');
    await draft.click('#timeline-all');
    await draft.locator('#timeline-range-form button[type="submit"]').click();
    await draft.waitForFunction(()=>document.querySelector('#timeline-range-dialog')?.open===false);
    await draft.locator('#events [data-event-detail]').first().waitFor();
    await draft.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
    await draft.waitForFunction(()=>document.body.dataset.mobilePane==='places');
    await draft.locator('#places [data-insight-open]').first().waitFor({timeout:10000});
    const rangeButton = draft.locator('#timeline-range');
    assert.equal(await rangeButton.isVisible(),true,'range button must stay visible on the places pane');
    await rangeButton.click();
    const rangeDialog = draft.locator('#timeline-range-dialog');
    await rangeDialog.waitFor({state:'visible'});
    assert.equal(await rangeDialog.evaluate(dialog=>dialog.open),true,'range dialog opens on the places pane');
    for (const selector of ['#from','#to','#timeline-range-form button[type="submit"]','#timeline-range-close','#timeline-range-cancel']) {
     assert.equal(await draft.locator(selector).isVisible(),true,selector+' should be visible in the range dialog');
    }
    const submitBox = await draft.locator('#timeline-range-form button[type="submit"]').boundingBox();
    assert.ok(submitBox && submitBox.width>0 && submitBox.height>0,'range submit must be clickable');
    await draft.locator('#timeline-range-close').click();
    await rangeDialog.waitFor({state:'hidden'});
    assert.equal(await rangeDialog.evaluate(dialog=>dialog.open),false,'close button dismisses the range dialog');
    await draft.locator('#places [data-insight-open]').first().click();
    await draft.waitForSelector('#place-detail-dialog[open]',{timeout:10000});
    await draft.locator('#place-detail-close').click();
    await rangeDialog.waitFor({state:'hidden'});
    await rangeButton.click();
    await rangeDialog.waitFor({state:'visible'});
    await draft.fill('#from','2026-01-01');
    await draft.fill('#to','2026-01-31');
    await draft.locator('#timeline-range-form button[type="submit"]').click();
    await rangeDialog.waitFor({state:'hidden'});
    assert.equal((await draft.locator('#timeline-range-label').textContent()).trim(),'2026/01/01~2026/01/31','confirmed range is applied');
   } finally {
    await draft.close();
   }
  }

  // --- Long-span overview + period preview on a synthetic 2003-2022 calendar ---
  {
   const spanIcs = syntheticSpanIcs(2003,2022,2019,120);
   const span = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await span.route('**/api/calendar',(route)=>route.fulfill({contentType:'text/calendar',body:spanIcs}));
    await span.goto(origin);
    await span.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    if (await span.locator('#timeline-body').isHidden()) await span.click('#collapse-timeline');
    await span.click('#timeline-range');
    await span.fill('#from','2003-01-01');
    await span.fill('#to','2022-12-31');
    await span.locator('#timeline-range-form button[type="submit"]').click();
    await span.waitForFunction(()=>document.querySelector('#timeline-range-dialog')?.open===false);
    await span.locator('#timeline-mode-overview').click();
    await span.waitForFunction(()=>document.querySelectorAll('#yearbars .year-bar').length===240,null,{timeout:15000});
    await span.waitForFunction(()=>{
     const bands=document.querySelectorAll('#timeline-year-bands .timeline-year-band');
     const counts=[...document.querySelectorAll('#timeline-year-bands .timeline-year-count')];
     return bands.length===20 && counts.some(count=>!count.hasAttribute('hidden')&&count.textContent.trim().length>=3);
    },null,{timeout:15000});

    // A long span must never clip a visible three-digit yearly count or let neighbours collide.
    const bands = await span.evaluate(()=>[...document.querySelectorAll('#timeline-year-bands .timeline-year-band')].map(band=>{
     const count=band.querySelector('.timeline-year-count');
     const countRect=count.getBoundingClientRect();
     const bandRect=band.getBoundingClientRect();
     return {total:band.getAttribute('data-year-total'),hidden:count.hasAttribute('hidden'),
      text:count.textContent.trim(),left:countRect.left,right:countRect.right,width:countRect.width,
      bandWidth:bandRect.width,clientWidth:count.clientWidth,scrollWidth:count.scrollWidth};
    }));
    assert.equal(bands.length,20,'twenty synthetic years should render one band each');
    const bigYear = bands.find(band=>band.total==='120');
    assert.ok(bigYear,'2019 should carry a three-digit total');
    assert.equal(bigYear.hidden,false,'a three-digit yearly count should stay visible when it fits');
    assert.equal(bigYear.text,'120');
    const visible = bands.filter(band=>!band.hidden).sort((a,b)=>a.left-b.left);
    const triple = visible.filter(band=>band.text.length>=3);
    assert.ok(triple.length>=1,'at least one three-digit yearly count is visible');
    for (const band of triple) {
     assert.ok(band.width>0,'yearly count is rendered');
     assert.ok(band.width<=band.bandWidth+1,'three-digit count '+band.text+' must not be clipped ('+band.width+' > '+band.bandWidth+')');
     assert.ok(band.scrollWidth<=band.clientWidth+1,'three-digit count text must not be truncated');
    }
    for (let index=1;index<visible.length;index++) {
     assert.ok(visible[index].left>=visible[index-1].right-1,'adjacent yearly counts must not overlap: '+visible[index-1].text+' / '+visible[index].text);
    }

    const readRange=async()=>(await span.locator('#timeline-range-label').textContent()).trim();
    const waitRange=(expected)=>span.waitForFunction(value=>document.querySelector('#timeline-range-label')?.textContent===value,expected,{timeout:15000});
    const periodVisible=()=>span.locator('#overview-period').waitFor({state:'visible'});
    const mayBar = span.locator('#yearbars .year-bar[data-period="24232"]');
    const rangeBefore = await readRange();
    await mayBar.click();
    await periodVisible();
    assert.match((await span.locator('#overview-current').textContent()).trim(),/2019\/05/,'month preview labels the year and month');
    assert.match((await span.locator('#overview-current').textContent()).trim(),/10\s*件/,'month preview counts the month total');
    assert.equal((await span.locator('#overview-view').textContent()).trim(),'查看当月');
    assert.equal(await readRange(),rangeBefore,'previewing a month must not change the range');
    await span.locator('#overview-close').click();
    await span.locator('#overview-period').waitFor({state:'hidden'});
    assert.equal(await readRange(),rangeBefore,'closing the month preview must not change the range');

    await mayBar.focus();
    await span.keyboard.press('Enter');
    await periodVisible();
    assert.equal(await span.locator('#overview-view').evaluate(button=>button===document.activeElement),true,'keyboard preview focuses the view button');
    await span.keyboard.press('Escape');
    await span.locator('#overview-period').waitFor({state:'hidden'});
    assert.equal(await readRange(),rangeBefore,'Escape keeps the range unchanged');

    await mayBar.click();
    await periodVisible();
    await span.locator('#overview-view').click();
    await waitRange('2019/05/01~2019/05/31');
    assert.equal(await span.locator('#overview-period').isHidden(),true,'viewing a month dismisses the preview');

    const monthRange = await readRange();
    const yearSpan = span.locator('#timeline-month-axis span[data-axis-year="2019"]');
    await yearSpan.click();
    await periodVisible();
    assert.match((await span.locator('#overview-current').textContent()).trim(),/2019年/,'year preview labels the year');
    assert.match((await span.locator('#overview-current').textContent()).trim(),/120\s*件/,'year preview counts the yearly total');
    assert.equal((await span.locator('#overview-view').textContent()).trim(),'查看当年');
    assert.equal(await readRange(),monthRange,'previewing a year must not change the range');
    await span.locator('#overview-close').click();
    await span.locator('#overview-period').waitFor({state:'hidden'});
    assert.equal(await readRange(),monthRange,'closing the year preview must not change the range');

    await yearSpan.focus();
    await span.keyboard.press('Enter');
    await periodVisible();
    await span.locator('#overview-view').click();
    await waitRange('2019/01/01~2019/12/31');

    // Heatmap keyboard behaviour must survive alongside the overview preview.
    await span.locator('#timeline-mode-heatmap').click();
    const dayCell = span.locator('#timeline-day-grid [data-day="2019-01-05"]');
    await dayCell.waitFor({timeout:10000});
    await dayCell.focus();
    await dayCell.press('Enter');
    await span.waitForFunction(()=>/2019\/01\/05/.test(document.querySelector('#heat-current')?.textContent||''),null,{timeout:5000});
    assert.match((await span.locator('#heat-current').textContent()).trim(),/件/,'heatmap keyboard preview shows a day count');
    await span.keyboard.press('Escape');
    await span.locator('#heat-day').waitFor({state:'hidden'});
   } finally {
    await span.close();
   }
  }

  // --- Review detail bars: five narrow / eight wide, twelve months, no overflow ---
  {
   const review=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await review.route('**/api/calendar',(route)=>route.fulfill({contentType:'text/calendar',body:syntheticReviewIcs()}));
    await review.goto(origin);
    await review.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    await review.evaluate(()=>document.getElementById('annual').click());
    await review.locator('#annual-body .annual-stats').waitFor();
    // The app defaults to the local current year; this synthetic year has data in 2024.
    await review.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
    await review.locator('#annual-year-select').selectOption('2024');
    await review.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='12',null,{timeout:15000});
    // Wait for the map pass to settle so a late re-render does not close the detail.
    await review.waitForFunction(()=>{const b=document.querySelector('#annual-export');const retry=document.querySelector('#annual-map-retry');return (b&&!b.disabled)||(retry&&!retry.hidden);},null,{timeout:20000});
    const readBars=async()=>({
     count:await review.locator('#annual-detail .annual-bar').count(),
     values:await review.locator('#annual-detail .annual-bar-value').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim())),
     labels:await review.locator('#annual-detail .annual-bar-label').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim())),
     size:await review.locator('#annual-detail .annual-bars').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth})),
    });
    const categoryLabels=new Set(['生日','婚礼','餐饮','电影','话剧','脱口秀','桌游','剧本杀','现场音乐','游乐园','看展','散步']);
    await review.locator('[data-annual-stat="events"]').click();
    let bars=await readBars();
    assert.equal(bars.count,5,'narrow screen shows the first five category bars');
    assert.equal(new Set(bars.labels).size,bars.count,'category bars are distinct');
    assert.ok(bars.labels.every(label=>categoryLabels.has(label)),'category bars use activity labels');
    assert.ok(bars.values.every(value=>/^\d+$/.test(value)),'category bars show numeric values');
    assert.ok(bars.size.scroll<=bars.size.client+1,'narrow category bars must not overflow horizontally');

    await review.locator('[data-annual-stat="days"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'day view reuses the shared monthly chart instead of a duplicate');
    assert.match(await review.locator('#annual-detail .annual-detail-note').textContent(),/周末 \d+ 天 · 周一至周五 \d+ 天/,'day view shows the weekend/weekday split');
    assert.equal(await review.locator('#annual-months .annual-month-bar').count(),12,'shared monthly chart keeps twelve months on a narrow screen');

    await review.locator('[data-annual-stat="partners"]').click();
    bars=await readBars();
    assert.equal(bars.count,5,'narrow screen shows the first five partner bars');
    assert.ok(bars.values.every(value=>/^\d+$/.test(value)),'partner bars show numeric values');

    await review.locator('[data-annual-stat="places"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'places keep no chart on a narrow screen');
    assert.equal(await review.locator('#annual-detail .annual-detail-row').count(),0,'places no longer repeat the annual top rows');
    assert.ok(await review.locator('#annual-detail .annual-detail-more').count()>=1,'places show first-record and/or revisit buttons');
    if(await review.locator('#annual-detail #annual-new').count())
     assert.match(await review.locator('#annual-detail #annual-new').textContent(),/首次记录 \d+ 个 · 占 \d+(?:\.\d+)?%/,'first-record button carries the percentage');
    if(await review.locator('#annual-detail #annual-revisits').count())
     assert.match(await review.locator('#annual-detail #annual-revisits').textContent(),/重访 \d+ 个（其中首次 \d+）/,'revisit button carries the first-revisit count');

    await review.locator('#annual-export').click();
    const mobilePreview=review.locator('#report-preview-image');
    await mobilePreview.locator('canvas').waitFor({timeout:20000});
    const box=await mobilePreview.boundingBox();
    for(const [side,label] of [[0.8,'全国足迹'],[0.2,'数据洞察']]){
     await review.touchscreen.tap(box.x+box.width*side,box.y+box.height/2);
     await previewReady(review,1080,1080,label);
    }
    const touchSession=await review.context().newCDPSession(review);
    const touch=(type,x)=>touchSession.send('Input.dispatchTouchEvent',{
     type,touchPoints:x?[{x:box.x+box.width*x,y:box.y+box.height/2}]:[],
    });
    await touch('touchStart',0.85);
    for(const x of [0.75,0.6,0.45,0.3,0.15])await touch('touchMove',x);
    await touch('touchEnd');
    await previewReady(review,1080,1080,'全国足迹');
    await review.touchscreen.tap(box.x+box.width*0.8,box.y+box.height/2);
    await previewReady(review,1080,1080,'上海足迹');
    await touchSession.detach();
    await review.locator('#report-preview-close').click();
    assert.equal(await review.locator('.annual-stat').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    await review.setViewportSize({width:1280,height:900});
    await review.locator('[data-annual-stat="events"]').click();
    bars=await readBars();
    assert.equal(bars.count,8,'wide screen shows the first eight category bars');
    assert.equal(new Set(bars.labels).size,bars.count,'wide category bars are distinct');
    assert.ok(bars.size.scroll<=bars.size.client+1,'wide category bars do not overflow');
    // Wide desktop preview shows all three annual cards side by side and
    // downloads the active card rather than a fixed/default layout.
    await review.locator('#annual-export').click();
    await review.waitForSelector('#report-preview-dialog.annual-grid #report-preview-image .annual-slide-card',{timeout:20000});
    const slideCards=review.locator('#report-preview-image .annual-slide-card');
    assert.equal(await slideCards.count(),3,'wide preview renders all three annual cards together');
    const slideBoxes=await slideCards.evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {left:box.left,right:box.right,width:box.width};
    }));
    assert.ok(slideBoxes.every(box=>box.width>=300),'each side-by-side card keeps a readable width');
    assert.ok(slideBoxes.every((box,index)=>index===0||box.left>=slideBoxes[index-1].right-1),'cards sit side by side without overlap');
    await slideCards.nth(1).click();
    await review.waitForFunction(()=>document.querySelectorAll('#report-preview-image .annual-slide-card')[1]?.getAttribute('aria-pressed')==='true');
    assert.match(await review.locator('#report-preview-position').textContent(),/2 \/ 3/);
    await slideCards.nth(1).press('ArrowRight');
    assert.equal(await slideCards.nth(2).getAttribute('aria-pressed'),'true');
    await review.keyboard.press('ArrowLeft');
    assert.equal(await slideCards.nth(1).getAttribute('aria-pressed'),'true');
    const previewDownload=review.waitForEvent('download');
    await review.locator('#report-preview-save').click();
    assert.match((await previewDownload).suggestedFilename(),/-全国足迹\.png$/,'download follows the selected national slide');
    await review.locator('#report-preview-close').click();

    await review.setViewportSize({width:320,height:700});
    await review.locator('[data-annual-stat="days"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'the narrowest day view reuses the shared monthly chart');
    const months=review.locator('#annual-months');
    assert.deepEqual(await months.locator('button strong').allTextContents(),Array(12).fill('1'),'one active day in each synthetic month');
    assert.ok(await months.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'all twelve months fit at 320px');
    assert.match(await review.locator('#annual-detail .annual-detail-note').textContent(),/周末 \d+ 天 · 周一至周五 \d+ 天/,'narrowest day view shows the weekend/weekday split');
    await review.locator('[data-annual-stat="events"]').click();
    const head=await review.locator('#annual-detail .annual-detail-head').evaluate(node=>{
     const heading=node.querySelector('.annual-detail-heading');
     const change=node.querySelector('.annual-detail-change');
     const title=node.querySelector('#annual-detail-title');
     const unit=node.querySelector('#annual-detail-unit');
     const box=el=>el.getBoundingClientRect();
     const h=box(heading),c=box(change),t=box(title),u=box(unit),n=box(node);
     return {headingRight:h.right,headingBottom:h.bottom,changeLeft:c.left,changeTop:c.top,changeRight:c.right,changeBottom:c.bottom,titleRight:t.right,unitRight:u.right,nodeLeft:n.left,nodeRight:n.right,changeVisible:getComputedStyle(change).display!=='none'&&c.width>0,scroll:node.scrollWidth,client:node.clientWidth};
    });
    assert.ok(head.changeVisible,'320px events view keeps the year-over-year note visible');
    assert.ok(head.headingRight<=head.changeLeft+1||head.headingBottom<=head.changeTop+1,'heading and change do not overlap at 320px');
    assert.ok(head.changeRight<=head.nodeRight+1&&head.changeLeft>=head.nodeLeft-1,'change stays inside the detail head at 320px');
    assert.ok(head.titleRight<=head.nodeRight+1&&head.unitRight<=head.nodeRight+1,'title and unit stay inside the detail head at 320px');
    assert.ok(head.scroll<=head.client+1,'detail head does not overflow horizontally at 320px');
   } finally {
    await review.close();
   }
  }

  console.log('e2e map ok; country labels='+countryLabels.slice(0,8).join(','));
}finally{
 await browser?.close();
 child.kill();
 await fs.rm(tmp,{recursive:true,force:true});
}
