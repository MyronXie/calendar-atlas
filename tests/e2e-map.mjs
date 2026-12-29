import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readMode} from './mode.mjs';
import {createCaptureHelpers,placeViewPressed,setPlaceView,placeSearchExpanded,setPlaceSearch,syntheticSpanIcs,syntheticReviewIcs,freePort,waitServer,previewReady} from './e2e-map/helpers.mjs';
import {runFootprintPreview} from './e2e-map/scenarios/footprint-preview.mjs';
import {runMobileDrilldown} from './e2e-map/scenarios/mobile-drilldown.mjs';
import {runIjScopes} from './e2e-map/scenarios/ij-scopes.mjs';
import {runPartnerScroll} from './e2e-map/scenarios/partner-scroll.mjs';
import {runSharedControls} from './e2e-map/scenarios/shared-controls.mjs';
import {runAnnualPerf} from './e2e-map/scenarios/annual-perf.mjs';
import {runCountMotion} from './e2e-map/scenarios/count-motion.mjs';
import {runLayoutDates} from './e2e-map/scenarios/layout-dates.mjs';
import {runGhInline} from './e2e-map/scenarios/gh-inline.mjs';
import {runDialogsOnly} from './e2e-map/scenarios/dialogs-only.mjs';
import {runMobileShell} from './e2e-map/scenarios/mobile-shell.mjs';
import {runReportsTrips} from './e2e-map/scenarios/reports-trips.mjs';
import {runPlaceScope} from './e2e-map/scenarios/place-scope.mjs';
import {runLayoutScroll} from './e2e-map/scenarios/layout-scroll.mjs';
import {runMapFailure} from './e2e-map/scenarios/map-failure.mjs';
import {runRangeDialog} from './e2e-map/scenarios/range-dialog.mjs';
import {runLongSpan} from './e2e-map/scenarios/long-span.mjs';
import {runLatePlaceTable} from './e2e-map/scenarios/late-place-table.mjs';
import {runReviewBars} from './e2e-map/scenarios/review-bars.mjs';
import {runAnnualHeat} from './e2e-map/scenarios/annual-heat.mjs';
import {runPartnerRange} from './e2e-map/scenarios/partner-range.mjs';
import {runInheritSource} from './e2e-map/scenarios/inherit-source.mjs';
import {runDesktopCold} from './e2e-map/scenarios/desktop-cold.mjs';
import {runDayLists} from './e2e-map/scenarios/day-lists.mjs';
import {runOverseasFootprint} from './e2e-map/scenarios/overseas-footprint.mjs';
import {runTouchStress} from './e2e-map/scenarios/touch-stress.mjs';
import {runDesktopCore} from './e2e-map/scenarios/desktop-core.mjs';

const require=createRequire(import.meta.url);

const cliArgs=process.argv.slice(2);
if(cliArgs.includes('--help')||cliArgs.includes('-h')){
 console.log([
  'Usage: node tests/e2e-map.mjs [--core|--full] [special mode]',
  '  --core  基础回归（默认，npm run test:e2e）：手机 402 与桌面 1280 浅色，覆盖首页/筛选/时间线、',
  '          地点与同伴弹窗及范围切换、年度回顾总览与主要交互、分享预览基础流程、地图基础渲染与标注。',
  '  --full  扩展全量（npm run test:e2e:full）：包含全部极端/压力/多视口/日夜主题用例。',
  '  顺序：显式 --core/--full > 环境变量 ATLAS_E2E_MODE=core|full > 默认 core；同时传 --core 与 --full 会报错退出。',
  '  专项模式（与原专项覆盖一致，按需单独运行；--annual-only 未显式指定档位时保持原全量覆盖）：',
  '   --footprint-preview --mobile-drilldown --ij-scopes --partner-scroll --shared-controls',
  '   --annual-perf --count-motion --layout-dates --gh-inline --dialogs-only --mobile-shell --annual-only',
 ].join('\n'));
 process.exit(0);
}
const annualOnly=cliArgs.includes('--annual-only');
const e2eMode=readMode({
 argv:cliArgs,
 env:process.env,
 envVar:'ATLAS_E2E_MODE',
 suite:'e2e',
 defaultMode:annualOnly?'full':'core',
});
const runCore=e2eMode==='core';
console.log('e2e mode: '+e2eMode+' (default core; --core/--full > ATLAS_E2E_MODE; --help for options)');
const [{chromium},{safePath}]=await Promise.all([import('playwright'),import('../tools/static-server.mjs')]);
const startedAt=Date.now();
const elapsedSeconds=()=>((Date.now()-startedAt)/1000).toFixed(1)+'s';
const mark=label=>console.log('['+elapsedSeconds()+'] '+label);

const repoRoot=fileURLToPath(new URL('../',import.meta.url));
const shotsEnabled=process.env.ATLAS_SCREENSHOTS==='1';
const shotsDir=shotsEnabled
 ? path.join(repoRoot,'temps','browser-shots',new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.platform+'-map')
 : null;
if(shotsDir) await fs.mkdir(shotsDir,{recursive:true});
const {capture,captureCanvas,guardExternal}=createCaptureHelpers({repoRoot,shotsDir,shotsEnabled});

const port=await freePort();
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'atlas-e2e-'));
await fs.copyFile(fileURLToPath(new URL('./fixtures/config.json',import.meta.url)),path.join(tmp,'config.json'));
const controlSizes=[25,26,50,51,60];
const controlNames=process.argv.includes('--shared-controls')
 ? controlSizes.flatMap(n=>Array.from({length:n},(_,i)=>'Probe'+n+'x'+i)) : [];
const places=path.join(tmp,'place.csv');
const branchName=i=>'合成特长名字上海艺术广场东南西北分馆'+i;
await fs.writeFile(places,[
 'location,adcode,lat,lon,datum,type,valid,aliases,business_area'+(process.argv.includes('--footprint-preview')?',country,city':''),
 ...controlNames.map(name=>name+',320508,31.3,120.6,wgs84,art,'),
 'Museum,320508,31.3,120.6,wgs84,art,no',
 'Park,330402,30.75,120.75,wgs84,food,,Synthetic alias;合成绿园,测试商圈',
 'Test city,,35.68,139.69,wgs84,other,',
 ...(process.argv.includes('--footprint-preview')?[
  'West,,1.31,103.72,wgs84,other,,,,新加坡,新加坡','East,,1.38,103.94,wgs84,other,,,,新加坡,新加坡',
  'City1,330102,30.25,120.17,wgs84,other','City2,330203,29.87,121.55,wgs84,other',
  'City3,330502,30.87,120.1,wgs84,other','City4,330602,30,120.58,wgs84,other',
  'City5,320508,31.3,120.6,wgs84,other','City6,320211,31.55,120.3,wgs84,other',
  branchName(7)+',320402,31.77,119.95,wgs84,other',branchName(8)+',320102,32.05,118.8,wgs84,other',
  'City9,320612,32.06,120.86,wgs84,other',
 ]:[]),
  'District stop,310115,31.22,121.54,wgs84,other,',
  ...(shotsEnabled?Array.from({length:16},(_,i)=>{
   const coords=[[121.48,31.23],[121.44,31.19],[121.52,31.21],[121.45,31.27],[121.50,31.15],[121.56,31.29],[121.38,31.24],[121.41,31.12],[121.47,31.32],[121.53,31.18],[121.43,31.33],[121.58,31.14],[121.39,31.18],[121.60,31.25],[121.35,31.20],[121.55,31.33]][i];
   return '上海合成观景平台超长名称东南西北分馆'+(i+1)+','+(i%2?'310115':'310101')+','+coords[1]+','+coords[0]+',wgs84,other,,,';
  }):[]),
  ].join('\n'));
const calendar=path.join(tmp,'calendar.ics');
const fixture=await fs.readFile(new URL('./fixtures/fixture.ics',import.meta.url),'utf8');
await fs.writeFile(calendar,fixture.replace('Place: Museum;Park',['Place: Museum;Park;Test city;District stop',...controlNames].join(';')));

const child=spawn(process.execPath,[fileURLToPath(new URL('../server/server.mjs',import.meta.url))],{
 env:{...process.env,PORT:String(port),ATLAS_DATA_DIR:tmp,
  PLACES_PATH:places,
  CALENDAR_PATH:calendar},
 stdio:['ignore','ignore','inherit'],
});

let browser;
try{
 await waitServer(port);
 browser=await chromium.launch({channel:'msedge',headless:true});
 const origin = 'http://127.0.0.1:' + port + '/';
 const ctx={assert,fs,path,browser,origin,fixture,port,tmp,places,calendar,controlNames,controlSizes,branchName,runCore,annualOnly,e2eMode,cliArgs,repoRoot,shotsEnabled,shotsDir,capture,captureCanvas,guardExternal,placeViewPressed,setPlaceView,placeSearchExpanded,setPlaceSearch,syntheticSpanIcs,syntheticReviewIcs,freePort,waitServer,previewReady,mark,elapsedSeconds,startedAt,chromium,safePath,readMode,os,net,spawn,require};
 if(process.argv.includes('--footprint-preview')) await runFootprintPreview(ctx);
 else if(process.argv.includes('--mobile-drilldown')) await runMobileDrilldown(ctx);
 else if(process.argv.includes('--ij-scopes')) await runIjScopes(ctx);
 else if(process.argv.includes('--partner-scroll')) await runPartnerScroll(ctx);
 else if(process.argv.includes('--shared-controls')) await runSharedControls(ctx);
 else if(process.argv.includes('--annual-perf')) await runAnnualPerf(ctx);
 else if(process.argv.includes('--count-motion')) await runCountMotion(ctx);
 else if(process.argv.includes('--layout-dates')) await runLayoutDates(ctx);
 else if(process.argv.includes('--gh-inline')) await runGhInline(ctx);
 else if(process.argv.includes('--dialogs-only')) await runDialogsOnly(ctx);
 else if(process.argv.includes('--mobile-shell')) await runMobileShell(ctx);
 else{
 if(!process.argv.includes('--annual-only')){
 const page=await browser.newPage({viewport:{width:runCore?402:390,height:runCore?874:844},hasTouch:true});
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
 mark('initial screen ready');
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
  const personName=await personFilter.getAttribute('data-filter-person');
  await personFilter.click();
  await page.locator('#partner-detail-dialog[open]').waitFor();
  assert.equal(await page.locator('#partner-detail-title').textContent(),personName);
  assert.equal(await readEventCount(),initialEvents,'opening a partner leaves the list unchanged');
  await page.locator('#partner-detail-filter').click();
  await page.locator('#partner-detail-dialog').waitFor({state:'hidden'});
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
 mark('home/filter/timeline section done');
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
 assert.equal(scopeAllIcon,'#icon-expand','all scope uses the four-corner expand icon');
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
  input.dispatchEvent(new CompositionEvent('compositionstart'));
  input.value='合成绿园';
  input.dispatchEvent(new InputEvent('input',{isComposing:true}));
 });
 const results=page.locator('.places-list');
 assert.equal(await results.locator('[data-insight-open]').count(),overviewCountBefore,'composition keeps overview rows');
 assert.equal(await results.locator('.place-search-scope').count(),0);
 await page.locator('#insight-search').evaluate(input=>input.dispatchEvent(new CompositionEvent('compositionend',{data:input.value})));
 await results.locator('[data-insight-open="Park"]').waitFor();
 assert.equal(await results.locator('[data-insight-open="Park"] mark.place-search-hit').textContent(),'合成绿园');
 assert.equal(await page.locator('.places-search-results').count(),0,'search results reuse the single places list');
 assert.equal(await page.locator('.place-search-scope').count(),1,'matched query shows the cross-library scope label');
 assert.equal(await results.locator('[data-insight-open]').count(),1,'only Park matches the composed alias');
 assert.equal(await page.locator('.places-list [data-insight-open="Museum"]').count(),0,'overview rows are gone while searching');
 await page.locator('#insight-search').fill('测试商圈');
 assert.equal(await results.locator('[data-insight-open]').count(),0,'business areas use their dedicated filter');
 assert.match(await results.textContent(),/没有符合搜索词的地点/);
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
 mark('place insights section done');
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
 mark('theme section done');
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
 mark('command palette section done');
 let releaseLandmarks;
 const landmarksGate=new Promise(resolve=>{releaseLandmarks=resolve;});
 await page.route('**/data/shanghai-landmarks.json',async route=>{
  await landmarksGate;
  await route.fulfill({contentType:'application/json',body:'invalid JSON'});
 });
 await page.evaluate(()=>document.getElementById('annual').click());
 await page.locator('#annual-body .annual-stats').waitFor();
 await page.locator('#annual-overview-table').waitFor();
 assert.equal(await page.locator('#annual-overview-table tbody tr').count(),12,'overview lists all twelve months');
 const overviewHead=await page.locator('#annual-overview-table thead').evaluate(thead=>({
  text:thead.innerText.trim(),
  labels:[...thead.querySelectorAll('th')].map(th=>th.innerText.trim()),
 }));
 assert.equal(overviewHead.text.includes('月份'),false,'overview header drops the redundant 月份 label');
 assert.deepEqual(overviewHead.labels,['','事件','天数','地点','同伴'],'overview header keeps the four metric columns and an empty corner');
 assert.deepEqual(
  (await page.locator('#annual-overview-table tbody th').allTextContents()).map(text=>text.trim()),
  Array.from({length:12},(_,index)=>(index+1)+'月'),
  'every overview row keeps a distinct month label',
 );
 assert.equal(await page.locator('.annual-stat[aria-pressed="true"]').count(),0,'entering the review selects none of the four metrics');
 assert.equal(await page.locator('#annual-detail').isVisible(),false,'overview shows no metric detail');
 assert.ok(await page.locator('.annual-memory-panel').isVisible(),'overview keeps the annual memories');
 assert.ok(await page.locator('.annual-expense-card #annual-metro-expense').isVisible(),'metro expense is directly editable in the overview card');
 assert.equal(await page.locator('#annual-months').isVisible(),false,'monthly chart stays hidden until a metric is selected');
 assert.equal(await page.locator('#annual-year-distribution').count(),0,'standard years do not add the custom yearly distribution');
 assert.equal(await page.locator('#annual-peak, .annual-summary-lead').count(),0,'overview has no text summary between tabs and memories');
 const overviewOrder=await page.locator('#annual-body').evaluate(body=>{
  const stats=body.querySelector('.annual-stats');
  const overview=body.querySelector('#annual-overview'), memory=overview.querySelector('.annual-memory-panel');
  const table=overview.querySelector('#annual-overview-table');
  const box=el=>el.getBoundingClientRect();
  return {
   statsBottom:box(stats).bottom, memoryTop:box(memory).top,
   memoryBeforeTable:Boolean(memory.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING),
  };
 });
 assert.ok(overviewOrder.memoryTop>=overviewOrder.statsBottom-1,'overview memories sit directly below the four tabs');
 assert.ok(overviewOrder.memoryTop-overviewOrder.statsBottom<=24,'no text block or extra spacing remains between tabs and memories');
 assert.ok(overviewOrder.memoryBeforeTable,'annual memories come before the monthly overview');
 const overviewColumns=await page.locator('#annual-overview-table').evaluate(table=>{
  const rows=[...table.querySelectorAll('tbody tr')];
  return ['events','days','places','partners'].map(col=>{
   const cells=rows.map(row=>row.querySelector('[data-annual-col="'+col+'"]'));
   const values=cells.map(cell=>Number(cell.querySelector('.annual-overview-value').textContent));
   const max=Math.max(0,...values);
   return {
    nonzero:values.filter(value=>value>0).length,
    bars:cells.filter(cell=>cell.querySelector('.annual-overview-bar')).length,
    peaks:cells.filter(cell=>cell.classList.contains('is-peak')).length,
    expectedPeaks:values.filter(value=>value>0&&value===max).length,
    zeroClean:cells.filter(cell=>cell.classList.contains('is-zero')).every(cell=>!cell.querySelector('.annual-overview-bar')&&!cell.classList.contains('is-peak')),
    peakBold:cells.filter(cell=>cell.classList.contains('is-peak')).every(cell=>getComputedStyle(cell).fontWeight==='700'),
   };
  });
 });
 assert.ok(overviewColumns.every(col=>col.bars===col.nonzero&&col.peaks===col.expectedPeaks&&col.zeroClean&&col.peakBold),'overview bars scale per column and bold ties');
 await page.locator('[data-annual-stat="events"]').click();
 await page.locator('#annual-months button').first().waitFor();
 assert.equal(await page.locator('#annual-peak').count(),0,'overview keeps no text summary while a metric is selected');
 await page.locator('#annual-months button').first().click();
 assert.equal(await page.locator('#annual-month-detail').isVisible(),true);
 assert.equal(await page.locator('#annual-month-stats').count(),0,'monthly chart drops the duplicate top-right number');
 assert.equal(await page.locator('[data-annual-month-close]').count(),0,'month detail has no collapse button');
 assert.equal(await page.locator('.annual-month-detail-head').count(),0,'month detail has no redundant title/count row');
 assert.equal(await page.locator('#annual-months').getAttribute('aria-describedby'),'annual-detail-unit');
 assert.equal(await page.locator('#annual-month-detail').getAttribute('aria-labelledby'),'annual-month-detail-title');
 assert.equal(await page.locator('#annual-review').evaluate(dialog=>getComputedStyle(dialog).touchAction),'pan-y');
 assert.equal(await page.locator('#annual-body canvas').count(),0);
 releaseLandmarks();
 await page.locator('#annual-map-retry').waitFor();
 const selectedYear = await page.locator('#annual-year-select').inputValue();
 await page.unroute('**/data/shanghai-landmarks.json');
 await page.locator('#annual-map-retry').click();
 assert.equal(await page.locator('#annual-year-select').inputValue(),selectedYear);
 await page.locator('#annual-footprint').waitFor({state:'attached'});
 assert.equal(await page.locator('#annual-footprint').isVisible(),false);
 assert.equal(await page.locator('[data-annual-stat="events"]').getAttribute('aria-pressed'),'true','map retry keeps the selected metric');
 assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','map retry preserves January');
 await page.locator('[data-annual-stat="places"]').click();
 await page.waitForSelector('#annual-body canvas',{timeout:20000});
 await page.waitForFunction(()=>{const button=document.querySelector('#annual-export');return button&&!button.disabled;},null,{timeout:20000});
 assert.equal(await page.locator('.annual-stat').count(),4);
 assert.equal(await page.locator('[data-annual-map-panel="global"]').count(),1,'overseas visits add a standalone global footprint card');
 assert.equal(await page.locator('[data-annual-map-panel="china"] .annual-map-switch').count(),0,'national map keeps no view switch');
 assert.deepEqual(
  await page.locator('[data-shanghai-map-view]').evaluateAll(nodes=>nodes.map(node=>[node.textContent.trim(),node.getAttribute('aria-pressed')])),
  [['全市','true'],['核心','false']],
  'Shanghai defaults to citywide',
 );
 assert.doesNotMatch(await page.locator('[data-annual-map-panel="china"]').textContent(),/境外|国家\/地区/,'national footprint keeps only domestic statistics and legend labels');
 const mapCards=await page.locator('#annual-maps .annual-map-panel').evaluateAll(nodes=>nodes.map(node=>{
  const box=node.getBoundingClientRect();
  return {panel:node.dataset.annualMapPanel, visible:node.checkVisibility(), border:parseFloat(getComputedStyle(node).borderTopWidth), width:box.width};
 }));
 assert.deepEqual(mapCards.map(card=>card.panel),['global','china','shanghai'],'global, national and shanghai maps render as independent cards');
 assert.ok(mapCards.every(card=>card.visible&&card.border>0&&card.width>0),'map cards stay visible framed boxes');
 assert.ok(await page.locator('.annual-map-panel[data-annual-map-panel="global"] #annual-global-map').isVisible(),'global canvas is visible');
 assert.ok(await page.locator('.annual-map-panel[data-annual-map-panel="china"] #annual-map').isVisible(),'national canvas is visible');
 assert.ok(await page.locator('.annual-map-panel[data-annual-map-panel="shanghai"] #annual-shanghai-map').isVisible(),'shanghai canvas is visible');
 await page.locator('[data-annual-stat="events"]').click();
 assert.equal(await page.locator('#annual-footprint').isVisible(),false);
 await page.locator('[data-annual-stat="events"]').click();
 assert.equal(await page.locator('#annual-detail').isVisible(),false,'clicking the selected metric returns to the overview');
 assert.equal(await page.locator('#annual-overview').isVisible(),true);
 assert.equal(await page.locator('.annual-memory-panel').isVisible(),true);
 assert.equal(await page.locator('.annual-stat[aria-pressed="true"]').count(),0);
 assert.equal(await page.locator('#annual-months button[aria-pressed="true"]').count(),1,'returning from the overview preserves the selected month');
 assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','the selected month stays marked while the overview is shown');
 assert.equal(await page.locator('#annual-month-detail').isVisible(),false,'returning from the overview hides the old expanded month detail');
 const expenseInput=page.locator('.annual-expense-card #annual-metro-expense');
 assert.ok(await expenseInput.isVisible());
 await expenseInput.fill('-12');
 await expenseInput.blur();
 assert.match(await page.locator('#annual-status').textContent(),/非负数/);
 assert.equal(await expenseInput.inputValue(),'');
 await expenseInput.fill('123.45');
 await expenseInput.press('Enter');
 assert.equal(await expenseInput.inputValue(),'123.45');
 await expenseInput.fill('88');
 await expenseInput.press('Escape');
 assert.equal(await expenseInput.inputValue(),'123.45');
 assert.ok(await expenseInput.evaluate(node=>node===document.activeElement));
 await page.locator('[data-annual-stat="events"]').click();
 await page.locator('#annual-detail').waitFor({state:'visible'});
 await page.locator('#annual-months').evaluate(node=>Promise.all(node.getAnimations({subtree:true}).map(animation=>animation.finished)));
  assert.equal(await page.locator('#annual-detail .annual-bars, #annual-detail .annual-bar, #annual-detail .annual-bar-stem').count(),0,'event categories drop the bar chart and proportional stems');
  const eventCategoryColor=await page.evaluate(()=>{
   const icon=document.querySelector('.annual-category-item .annual-featured-icon');
   const probe=document.createElement('span');
   probe.style.color='var(--metric-events)';
   document.body.append(probe);
   const metric=getComputedStyle(probe).color;
   probe.remove();
   return {icon:icon?getComputedStyle(icon).color:'',metric};
  });
  assert.ok(eventCategoryColor.icon&&eventCategoryColor.icon===eventCategoryColor.metric,'event category icons keep the events metric colour');
 await inspectA11y('#annual-review');
  await capture(page,'annual-review');
 assert.equal(await page.locator('#annual-months button[aria-pressed="true"]').count(),1,'re-entering a metric preserves the selected month');
 assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','the preserved month stays selected');
 assert.equal(await page.locator('#annual-month-detail').isVisible(),true,'re-entering the metric restores the preserved month detail');
 assert.equal(await page.locator('#annual-new').count(),0);
  // Event/partner views render vertical bars; days reuse the shared monthly
  // chart and places show the ranking plus first-record drilldown.
  for(const key of ['days','partners','places','events']){
   await page.locator('[data-annual-stat="'+key+'"]').click();
   assert.equal(await page.locator('.annual-stat[aria-pressed="true"]').count(),1);
   assert.ok(await page.locator('#annual-detail').isVisible());
   assert.equal(await page.locator('#annual-detail').getAttribute('data-metric'),key);
   assert.equal(await page.locator('#annual-footprint').isVisible(),key==='places');
   const month=page.locator('.annual-month-bar').filter({has:page.locator('strong',{hasText:/[1-9]/})}).first();
   const monthCount=Number(await month.locator('strong').textContent());
   if((await month.getAttribute('aria-pressed'))!=='true'){
    await month.focus();
    await month.press('Enter');
   }
   assert.equal(await month.getAttribute('aria-pressed'),'true');
   assert.ok(await page.locator('#annual-month-detail').isVisible());
   assert.equal(await page.locator('[data-annual-month-close]').count(),0,'month detail has no collapse button');
   assert.equal(await page.locator('.annual-month-detail-head').count(),0,'month detail has no redundant title/count row');
   if(key==='events'){
    assert.equal(await page.locator('#annual-month-detail [data-annual-month-event]').count(),monthCount,'event detail lists the month events');
    const eventRow=page.locator('#annual-month-detail [data-annual-month-event]').first();
    assert.equal(await page.locator('#annual-month-detail .annual-month-row').first().evaluate(node=>node.tagName),'LI','event row itself is not a button');
    await page.locator('#annual-month-detail .annual-month-row time').first().click();
    assert.equal(await page.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),false,'clicking the date alone does not open the event dialog');
    await eventRow.click();
    await page.waitForSelector('#event-detail-dialog[open]');
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.open),true,'review stays open behind the event dialog');
    await page.locator('#event-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    assert.ok(await eventRow.evaluate(node=>node===document.activeElement),'closing the event dialog returns focus to its title button');
    assert.equal(await month.getAttribute('aria-pressed'),'true','closing the event dialog keeps the month expanded');
    assert.ok(await page.locator('#annual-month-detail').isVisible());
   }
   if(key==='days'){
    await page.locator('#annual-month-detail .annual-heatmap-table').first().waitFor();
    assert.equal(await page.locator('#annual-month-detail thead th').filter({hasText:/^(周一|周二|周三|周四|周五|周六|周日)$/}).count(),7,'heatmap columns run Monday to Sunday');
    assert.ok(await page.locator('#annual-month-detail .annual-heatmap-cell:not(.is-blank)').count()>=28,'heatmap keeps every day of the month');
    assert.equal(await page.locator('#annual-month-detail .annual-heatmap-cell:not(.is-blank):not(.is-level-0):not(.is-outside)').count(),monthCount,'heatmap shades every active day');
    assert.equal(await page.locator('#annual-month-detail .annual-heatmap-count').count(),0,'heatmap drops visible event counts');
    assert.ok(await page.locator('#annual-month-detail .annual-heatmap-inner time').first().evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=13),'monthly heatmap enlarges the day date');
    assert.match(await page.locator('#annual-month-detail .annual-heatmap-cell .sr-only').first().textContent(),/件事件|无记录|范围外/,'monthly heatmap keeps screen-reader counts');
    assert.ok(await page.locator('#annual-month-detail .annual-heatmap-legend').isVisible());
   }
   if(key==='places'){
    assert.equal(await page.locator('#annual-month-detail [data-annual-month-place]').count(),monthCount,'place detail lists the month places');
    const placeRow=page.locator('#annual-month-detail [data-annual-month-place]').first();
    const placeRowName=(await placeRow.textContent()).trim();
    await placeRow.click();
    await page.waitForSelector('#place-detail-dialog[open]');
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.open),true,'review stays open behind the place dialog');
    assert.equal(await page.locator('#place-detail-title').textContent(),placeRowName);
    await page.locator('#place-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.ok(await placeRow.evaluate(node=>node===document.activeElement),'closing the place dialog returns focus to its month row');
    assert.equal(await month.getAttribute('aria-pressed'),'true','closing the place dialog keeps the month expanded');
    assert.ok(await page.locator('#annual-month-detail').isVisible());
   }
   if(key==='partners'){
    assert.equal(await page.locator('#annual-month-detail .annual-month-chips li').count(),monthCount,'partner detail lists the month companions');
   }
   await month.focus();
   await month.press('Enter');
   assert.equal(await page.locator('#annual-month-detail').isVisible(),false);
   assert.ok(await month.evaluate(node=>node===document.activeElement));
   const meta={events:['事件详情','件'],days:['天数详情','天'],places:['地点详情','个'],partners:['同伴详情','位']}[key];
   assert.equal(await page.locator('#annual-detail-title').textContent(),meta[0]);
   assert.equal(await page.locator('#annual-detail-unit').textContent(),'单位：'+meta[1]);
   assert.ok(await page.locator('#annual-detail-unit').evaluate(node=>node.classList.contains('sr-only')),key+' keeps the unit hint screen-reader only');
   assert.equal(await page.locator('#annual-detail').getAttribute('aria-labelledby'),'annual-detail-title',key+' keeps an accessible region name');
   assert.equal(await page.locator('#annual-summary').getAttribute('data-metric'),key);
   assert.equal(await page.locator('#annual-month-unit').count(),0);
   assert.equal(await page.locator('#annual-detail .annual-detail-head, #annual-detail .annual-detail-change').count(),0,key+' drops visible detail heading and year-over-year note');
   assert.equal(await page.locator('#annual-detail').evaluate(node=>/比(?:上年|上年同期)(?:多|少)|与上年(?:同期)?持平/.test(node.innerText)),false,key+' keeps no year-over-year copy');
  const modules=await page.locator('#annual-detail .annual-module').evaluateAll(nodes=>nodes.map(node=>({
   id:node.id, border:parseFloat(getComputedStyle(node).borderTopWidth),
   background:getComputedStyle(node).backgroundColor, client:node.clientWidth, scroll:node.scrollWidth,
  })));
   const expectedModules={events:3,days:2,partners:2,places:2}[key];
   assert.equal(modules.length,expectedModules,key+' puts each module in its own box');
   assert.equal(modules[0].id,'annual-summary',key+' frames the monthly distribution');
   if(!['events','places'].includes(key))
    assert.equal(modules[1].id,'annual-metric-side',key+' frames its side module once');
   if(key==='events')
    assert.ok(await page.locator('#annual-detail .annual-performance-panel').isVisible(),'events show the separate performance panel');
   assert.ok(modules.every(module=>module.border>0&&module.background!=='rgba(0, 0, 0, 0)'&&module.scroll<=module.client+1),key+' frames each module without overflow');
   const entryBorders=await page.locator('#annual-detail .annual-bar, #annual-detail .annual-row').evaluateAll(nodes=>nodes.map(node=>parseFloat(getComputedStyle(node).borderTopWidth)));
   assert.ok(entryBorders.every(width=>width===0),key+' does not frame individual entries');
   if(key==='events'){
    assert.equal(await page.locator('#annual-detail .annual-bars, #annual-detail .annual-bar, #annual-detail .annual-bar-stem').count(),0,key+' category ranking drops bars and proportional lengths');
    const categoryRank=await page.locator('#annual-detail .annual-category-item').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     const card=node.closest('.annual-side-module').getBoundingClientRect();
     const name=node.querySelector('.annual-category-name');
     const value=node.querySelector('.annual-category-value');
     return {
      rank:Number(node.dataset.categoryRank),top:node.classList.contains('is-top'),
      size:parseFloat(getComputedStyle(node).fontSize),
      name:name?.textContent.trim()||'',value:value?.textContent.trim()||'',
      icon:Boolean(node.querySelector('.annual-category-icon use')),
      sr:node.querySelector('.sr-only')?.textContent.trim()||'',
      width:box.width,left:box.left,right:box.right,boxTop:box.top,boxBottom:box.bottom,
      within:box.left>=card.left-1&&box.right<=card.right+1&&box.width>0,
      fits:node.scrollWidth<=node.clientWidth+1,
     };
    }));
    assert.equal(categoryRank.length,1,key+' shows only the fixture activity category as a full row');
    assert.deepEqual(categoryRank.map(item=>item.rank),[1],key+' keeps the original ranking order');
    assert.equal(categoryRank[0].name,'餐饮',key+' uses the activity label derived from the fixture place type');
    assert.ok(categoryRank.every((item,index)=>item.top===(index<3)),key+' emphasizes ranks one to three');
    assert.ok(categoryRank.every(item=>item.icon&&item.name&&/^\d+$/.test(item.value)&&item.sr===item.name+' '+item.value),key+' featured categories show icon, name, count and full screen-reader label');
    assert.ok(categoryRank.every(item=>item.within&&item.fits),key+' featured categories fit the card without overlap');
    assert.equal(await page.locator('#annual-detail .annual-bar-more-item').count(),0,key+' keeps no compact remainder for a single fixture category');
    assert.ok(await page.locator('#annual-detail .annual-category-rank').evaluate(node=>node.scrollWidth<=node.clientWidth+1),key+' category ranking has no horizontal overflow');
    continue;
   }
   if(key==='days'){
    assert.equal(await page.locator('#annual-detail .annual-bars').count(),0,key+' reuses the shared monthly chart');
    assert.equal(await page.locator('#annual-detail .annual-week-bar').count(),0,key+' replaced the weekday bars');
    assert.ok(await page.locator('#annual-detail .annual-year-heatmap').isVisible(),key+' shows the full-year heatmap');
    assert.ok(await page.locator('#annual-detail .annual-year-heatmap .annual-heatmap-cell:not(.is-blank)').count()>=365,'full-year heatmap keeps every day');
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
    const reviewScrollBefore=await page.locator('#annual-review').evaluate(el=>el.scrollTop);
    await firstPlace.click();
    await page.waitForSelector('#place-detail-dialog[open]');
    assert.equal(await page.locator('#place-detail-title').textContent(),placeName,'top place opens the existing place pop-up');
    assert.equal(await page.locator('#annual-drilldown').isVisible(),false,'top place skips the intermediate drilldown page');
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.open),true,'review stays open behind the place pop-up');
    await page.locator('#place-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.ok(await firstPlace.evaluate(node=>node===document.activeElement),'closing the place pop-up returns focus to its top row');
    assert.equal(await page.locator('#annual-review').evaluate(el=>el.scrollTop),reviewScrollBefore,'closing the place pop-up restores the place section scroll');
    const firstRecord=page.locator('#annual-detail .annual-first-places');
    assert.equal(await firstRecord.count(),1,key+' shows one inline first-record list');
    assert.ok(await firstRecord.isVisible(),'first-record list stays inline in places');
    assert.match((await page.locator('#annual-detail #annual-new').textContent()).replace(/\s+/g,' ').trim(),/^首次记录 · \d+ 个$/,'first-record heading keeps its count');
    assert.equal(await firstRecord.locator('.place-meta').count(),0,'first-record rows show only place names without count, date or an empty subline');
    const firstRecordBox=await firstRecord.evaluate(node=>({
     border:parseFloat(getComputedStyle(node).borderTopWidth),
     nested:Boolean(node.closest('.annual-module')),
    }));
    assert.ok(firstRecordBox.border>0&&!firstRecordBox.nested,'first-record list has one frame without nesting');
    const firstRecordRow=firstRecord.locator('[data-annual-new-place]').first();
    assert.ok(await firstRecordRow.count()>0,'first-record list keeps place rows');
    await firstRecordRow.click();
    await page.waitForSelector('#place-detail-dialog[open]');
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.open),true,'review stays open behind the first-record place detail');
    await page.locator('#place-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.ok(await firstRecordRow.evaluate(node=>node===document.activeElement),'closing the place detail returns focus to its first-record row');
    assert.equal(await page.locator('#annual-revisits').count(),0);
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
    if(key==='partners'){
     assert.equal(await page.locator('#annual-detail .annual-mini-switch-group').count(),0,'partner ranking drops the count/month switcher');
    }
  }
 await page.click('#annual-export');
 await page.waitForSelector('#report-preview-dialog[open] #report-preview-image canvas',{timeout:20000});
 const layout=page.locator('#report-preview-layout');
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
 assert.equal(await page.locator('#report-preview-position').textContent(),'数据洞察 1/3');
 await previewReady(page,1080,1080,'数据洞察');
 const featured=await canvasInfo();
 assert.ok(featured.width>0&&featured.height>0&&featured.opaque>0,'featured card canvas should be non-empty');
 const previewBox=await page.locator('#report-preview-image canvas').boundingBox();
 await page.mouse.click(previewBox.x+previewBox.width*0.82,previewBox.y+previewBox.height*0.5);
 await previewReady(page,1080,1080,'全国足迹');
 assert.equal(await page.locator('#report-preview-position').textContent(),'全国足迹 2/3');
 for(const name of ['national','shanghai']){
  if(name==='shanghai'){
   await page.locator('#report-preview-image').focus();
   await page.keyboard.press('ArrowRight');
   await previewReady(page,1080,1080,'上海足迹');
   assert.equal(await page.locator('#report-preview-position').textContent(),'上海足迹 3/3');
  }
  const card=await canvasInfo();
  assert.ok(card.width>0&&card.height>0&&card.opaque>0,name+' square map card should be non-empty');
 }
 await page.locator('#report-preview-image').focus();
 await page.keyboard.press('ArrowRight');
 await previewReady(page,1080,1080,'数据洞察');
   assert.equal(await page.locator('#report-preview-position').textContent(),'数据洞察 1/3');
  await page.click('#report-preview-close');
  assert.equal(await page.locator('#annual-close').evaluate(el=>getComputedStyle(el).display),'none','390px review hides the close button');
  assert.equal(await page.evaluate(()=>history.state?.atlasAnnual===true),true,'mobile review pushes a history entry');
  await page.evaluate(()=>history.back());
  await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
  await page.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
  assert.equal(await page.locator('dialog[open]').count(),0,'leaving the review closes every dialog');
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','leaving the review restores page scroll');

 // --- Map levels / labels / scale ---
 mark('annual review section done');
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
  assert.equal(await page.locator('#map .leaflet-control-attribution').count(),0,'map attribution control moves out of the place tab');
  const mapCredit=await page.evaluate(()=>{
   const credit=document.getElementById('map-credit');
   const dataSection=credit?.closest('section[data-content="data"]');
   return {
    exists:Boolean(credit),
    lastChild:Boolean(credit&&dataSection&&dataSection.lastElementChild===credit),
    text:credit?.textContent||'',
    hrefs:[...(credit?.querySelectorAll('a')||[])].map(link=>link.getAttribute('href')||''),
    inData:Boolean(credit?.closest('section[data-content="data"]')),
   };
  });
  assert.equal(mapCredit.exists,true,'map copyright moves to the settings data section');
  assert.ok(mapCredit.lastChild&&mapCredit.inData,'map copyright sits at the bottom of the data settings section');
  assert.match(mapCredit.text,/© 360 地图/,'default basemap credit remains visible in settings');
  assert.ok(mapCredit.hrefs.some(href=>href.includes('openstreetmap.org'))&&mapCredit.hrefs.some(href=>href.includes('geoboundaries.org'))&&mapCredit.hrefs.some(href=>href.includes('data.gov.sg'))&&mapCredit.hrefs.some(href=>href.includes('leafletjs.com')),'moved copyright keeps attribution links');
 await page.selectOption('#level','shanghai');
 await page.waitForFunction(scale=>document.querySelector('#map .leaflet-control-scale-line')?.textContent===scale,sharedScale);
 await inspectA11y('#map');
 assert.equal(errors.length,0,'no console/page errors: '+errors.join(' | '));
 mark('map levels section done');

 if(!runCore) await runReportsTrips(ctx);

 // --- Place scope: current vs all, record-state categories, meta layout, narrow fit ---
 mark('scope section start');
 await runPlaceScope(ctx);

 // Keep the same server and fixture across a fresh navigation and reload.
 mark('timing section start');
 const timing = await browser.newPage({viewport:{width:runCore?402:390,height:runCore?874:844},hasTouch:true});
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
  await timing.locator('[data-annual-stat="places"]').click();
  await timing.locator('#annual-body canvas').first().waitFor();
  record.maps = Math.round(performance.now()-annualStart);
  console.log('atlas timing '+phase+' (ms): '+JSON.stringify(record));
  const place = timing.locator('[data-annual-place]').first();
  await place.click();
  await timing.locator('#place-detail-dialog[open]').waitFor();
  assert.equal(await timing.locator('#annual-drilldown').isVisible(),false,'annual top place opens the pop-up directly');
  await timing.locator('#place-detail-close').click();
  await timing.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
  assert.equal(await place.evaluate(button=>document.activeElement===button),true);
 }
 assert.equal(await timing.locator('#annual-close').evaluate(el=>getComputedStyle(el).display),'none','390px review hides the close button');
 await timing.locator('.mobile-nav[data-mobile-view="annual"] [data-mobile-target="home"]').click();
 await timing.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
 await timing.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
 assert.notEqual(await timing.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','navigation leave restores page scroll');
 await timing.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]').click();
 const rowPlace = timing.locator('#events [data-filter-place]').first();
 await rowPlace.press('Enter');
 await timing.locator('#place-detail-dialog[open]').waitFor();
 const timingPlaceAll = timing.locator('#place-detail-body [data-visit-scope-key="all"]');
 await timingPlaceAll.click();
 assert.equal(await timingPlaceAll.getAttribute('aria-pressed'),'true','place popup switches to all-library scope');
 await timing.locator('#place-detail-body [data-visit-scope-key="current"]').click();
 assert.equal(await timing.locator('#place-detail-body [data-visit-scope-key="current"]').getAttribute('aria-pressed'),'true','place popup returns to current scope');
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
  const partner = timing.locator('#event-detail-data [data-event-partner]').first();
  const partnerName = (await partner.textContent()).trim();
  await partner.press('Enter');
  await timing.locator('#partner-detail-dialog[open]').waitFor();
  assert.equal(await timing.locator('#event-detail-dialog').isVisible(),true,'event detail stays under the partner popup');
  assert.ok(!(await timing.locator('#activefilters').textContent()).includes(partnerName),'partner click opens the popup without filtering');
  assert.equal(await timing.locator('#partner-detail-title').textContent(),partnerName);
  const timingPartnerAll=timing.locator('#partner-detail-body [data-partner-scope="all"]');
  await timingPartnerAll.click();
  assert.equal(await timingPartnerAll.getAttribute('aria-pressed'),'true','partner popup switches to all-library scope');
  await timing.locator('#partner-detail-body [data-partner-scope="current"]').click();
  assert.equal(await timing.locator('#partner-detail-body [data-partner-scope="current"]').getAttribute('aria-pressed'),'true','partner popup returns to current scope');
  await timing.locator('#partner-detail-filter').press('Enter');
  await timing.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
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
 mark('timing section done');

 if(!runCore){
 // Verify which elements move when each pane is scrolled on mobile and in split view.
  await runLayoutScroll(ctx);
  await runMapFailure(ctx);

  // --- Mobile timeline-range dialog on the places pane (synthetic fixture) ---
   await runRangeDialog(ctx);

  // --- Long-span overview + period preview on a synthetic 2003-2022 calendar ---
   await runLongSpan(ctx);

  console.log('country labels='+countryLabels.slice(0,8).join(','));
 }
 }
 if(!runCore){
  // A late place table must update the open report and its actual downloadable files.
  await runLatePlaceTable(ctx);
  // --- Review detail bars: five narrow / eight wide, twelve months, no overflow ---
  await runReviewBars(ctx);

  // --- Annual heat scale extremes, month boundaries, overview gradient and
  // long monthly titles (390px and 320px) ---
  await runAnnualHeat(ctx);

  // --- Partner time range: cross-year, same-day and narrow widths ---
  await runPartnerRange(ctx);

  // --- Review details inherit the selected source rows across years and narrow/landscape widths ---
  await runInheritSource(ctx);

  // --- Desktop cold-start place controls respond on the first click without eager rendering ---
  await runDesktopCold(ctx);

  // --- Review day lists, month entries, anchors, empty states and compact overview ---
  await runDayLists(ctx);

  // --- Overseas global footprint + long first-record list scroll boundary ---
  await runOverseasFootprint(ctx);

  // --- K: touch stress for inline lists, async refreshes and dialog returns ---
  await runTouchStress(ctx);
  }

  if(runCore){
   // --- Desktop 1280 core smoke: home/filter/timeline, popups and scope, annual overview, preview, map ---
   await runDesktopCore(ctx);
  }

  console.log((process.argv.includes('--annual-only')?'annual review ok':'e2e map ok')+' ('+e2eMode+', '+elapsedSeconds()+')');
 }
}finally{
 await browser?.close();
 child.kill();
 await fs.rm(tmp,{recursive:true,force:true});
}
