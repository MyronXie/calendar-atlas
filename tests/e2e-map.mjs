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
 'location,adcode,lat,lon,datum,type,valid,aliases',
 'Museum,320508,31.3,120.6,wgs84,art,no',
 'Park,330402,30.75,120.75,wgs84,food,,Synthetic alias',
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
 await page.addInitScript({path:require.resolve('axe-core/axe.min.js')});
 const errors=[];
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#eventtitle',{timeout:15000});
 await page.waitForFunction(()=>/事件\s*·\s*\d+/.test(document.querySelector('#eventtitle')?.textContent||''),null,{timeout:15000});
 await page.waitForFunction(()=>{
  const live=document.querySelector('#filter-status')?.textContent;
  const count=document.querySelector('#eventtitle')?.textContent.match(/\d+$/)?.[0];
  return live==='共 '+count+' 条事件';
 });

 // --- Accessibility scan on the initial screen ---
 const axeResult=await page.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}));
 const serious=axeResult.violations.filter(v=>v.impact==='serious'||v.impact==='critical');
 console.log('axe: '+axeResult.violations.map(v=>v.id+':'+v.impact).join(', ')||'axe: none');
 assert.equal(serious.length,0,'serious/critical a11y violations: '+serious.map(v=>v.id).join(','));

 // --- Titles use the same totals and hits as the timeline cards ---
 const readEventCount=async()=>{
  const text=await page.textContent('#eventtitle');
  const match=/事件\s*·\s*(\d+)/.exec(text||'');
  return match?Number(match[1]):NaN;
 };
 const initialEvents=await readEventCount();
 assert.equal(await page.locator('#eventtitle').textContent(),'事件 · '+initialEvents);
 assert.equal(await page.locator('#timeline-stats').count(),0);
 if(await page.locator('#timeline-body').isHidden())await page.click('#collapse-timeline');
 const mode=page.locator('#timeline-mode-toggle');
 assert.equal(await page.locator('#collapse-timeline').evaluate(el=>el.getBoundingClientRect().top < document.querySelector('#overview-tools').getBoundingClientRect().top),true);
 assert.equal(await mode.evaluate(el=>el.getBoundingClientRect().top < document.querySelector('#overview-tools').getBoundingClientRect().top),true);
 await page.click('#collapse-timeline');
 assert.ok(await mode.isHidden());
 await page.click('#collapse-timeline');
 await mode.click();
 assert.equal(await page.locator('#timeline-clear-dates').getAttribute('aria-label'),'清除');
 assert.equal(await page.locator('#timeline-clear-dates use').getAttribute('href'),'#icon-trash');
 await mode.click();
 await page.click('#timeline-range');
 await page.click('#timeline-all');
 await page.locator('#timeline-range-form button[type="submit"]').click();
 assert.equal((await page.locator('#timeline-day-count').textContent()).trim(),'· 2 天');
 const personFilter=page.locator('#events [data-filter-person]').first();
 assert.ok(await personFilter.count(),'fixture must contain a visible person filter');
 {
  await personFilter.click();
  await page.waitForFunction(()=>{
   const count=document.querySelector('#eventtitle .count-hit')?.textContent;
   return Number(count)===document.querySelectorAll('#events .event').length;
  });
  const filteredEvents=await readEventCount();
  const renderedRows=await page.locator('#events .event').count();
  assert.ok(filteredEvents<initialEvents,'filtering by person should reduce event count');
  assert.equal(filteredEvents,renderedRows,'numeric counter must settle to the filtered row count');
  const live=await page.textContent('#filter-status');
  assert.equal(live,'共 '+filteredEvents+' 条事件','live region should announce result count');
  assert.equal(await page.locator('#eventtitle').textContent(),'事件 · 1 / 2');
  assert.equal((await page.locator('#timeline-day-count').textContent()).trim(),'· 1 / 2 天');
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
 await page.waitForSelector('#places-insights .insight-item',{timeout:10000});
 assert.equal(await page.locator('.insight-levels button').count(),3,'place insights level tabs');
 assert.ok(await page.locator('.insight-item').count()>0,'place insights should list places');
 await page.evaluate(()=>{
  const body=document.querySelector('#places-insights-body');
  const scroller=body.querySelector('.insight-scroll');
  window.placeScroller=scroller;
  body.style.minHeight='1200px';
  window.scrollTo({top:180,behavior:'instant'});
 });
 assert.equal(await page.evaluate(()=>window.scrollY),180);
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]');
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 assert.equal(await page.evaluate(()=>window.placeScroller===document.querySelector('#places-insights-body .insight-scroll')&&window.scrollY===180),true);
 await page.evaluate(()=>{document.querySelector('#places-insights-body').style.minHeight='';});
 releaseBoundaries();
 assert.ok(await cityRequest,'background boundary response');
 await page.click('[data-insight-level="region"]');
 assert.equal(await page.locator('[data-region-crumb="-1"]').textContent(),'国家');
 await page.click('[data-region-crumb="-1"]');
 assert.equal(await page.locator('[data-region-crumb="-1"]').textContent(),'所有城市');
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
 await page.click('[data-region-crumb="-1"]');
 await page.click('[data-region-crumb="-1"]');
 await page.click('[data-insight-region-locate="cn:330400"]');
 await page.locator('.region-highlight-label').filter({hasText:'测试同名市'}).waitFor();
 assert.equal(await page.locator('.region-highlight-label').count(),1,'one city boundary is highlighted');
 assert.equal(await page.locator('#map-title').textContent(),'地图');
 await page.click('[data-insight-region-filter="cn:330400"]');
 await page.waitForFunction(()=>document.querySelector('#filter-status')?.textContent==='共 1 条事件');
 assert.equal(await page.locator('#events [data-event-detail]').filter({hasText:'Changed'}).count(),0);
 await page.locator('#places-insights-filter').tap();
 assert.match(await page.locator('#floating-hint').textContent(),/测试同名市（浙江省）/);
 assert.ok(await page.locator('#floating-hint').isVisible());
 await page.locator('#places-insights-filter').tap();
 assert.ok(await page.locator('#floating-hint').isHidden());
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
 await page.waitForFunction(count=>document.querySelector('#filter-status')?.textContent==='共 '+count+' 条事件',initialEvents);
 await page.click('[data-insight-level="place"]');
 assert.deepEqual(await page.locator('.insight-levels button').allTextContents(),['地点','地区','类型']);
 assert.equal(await page.locator('#insight-sort').evaluate(select=>{
  const tab=select.previousElementSibling.getBoundingClientRect(), sort=select.getBoundingClientRect();
  return sort.left>=tab.right && Math.abs(sort.top-tab.top)<8;
 }),true);
 await page.selectOption('#insight-sort','count-asc');
 assert.notEqual(await page.locator('[data-insight-open]').first().getAttribute('data-insight-open'),'Museum');
 await page.selectOption('#insight-sort','count-desc');
 assert.equal(await page.locator('[data-insight-open]').first().getAttribute('data-insight-open'),'Museum');
 await page.selectOption('#insight-sort','last-desc');
 const eventCountBeforePlaceStatus=await readEventCount();
 await page.click('[data-insight-level="type"]');
 assert.ok(await page.locator('.insight-type-divider').isVisible());
 await page.click('[data-insight-region-level="state"][data-insight-region-drill="closed"]');
 assert.match(await page.locator('[aria-label="类型路径"]').textContent(),/全部.*已停业/);
 assert.ok(await page.locator('[data-insight-open="Museum"]').isVisible());
 assert.equal(await page.locator('[data-insight-open="Park"]').count(),0);
 assert.equal(await readEventCount(),eventCountBeforePlaceStatus,'place status only filters the place list');
 await page.click('[data-type-crumb="-1"]');
 await page.click('[data-insight-region-level="type"][data-insight-region-drill="food"]');
 assert.equal(await page.locator('[data-insight-level="type"]').getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('[aria-label="类型路径"]').textContent(),/全部.*餐饮/);
 assert.ok(await page.locator('[data-insight-open="Park"]').isVisible());
 assert.ok(await page.locator('#places-insights-filter').isHidden());
 await page.click('[data-insight-level="region"]');
 await page.locator('[data-insight-region-level="country"][data-insight-region-drill]').filter({hasText:'日本'}).click();
 assert.ok(await page.locator('[data-insight-open="Test city"]').isVisible());
 await page.locator('[data-region-crumb="0"]').click();
 assert.ok(await page.locator('[data-insight-open="Test city"]').isVisible());
 await page.click('[data-insight-level="place"]');
 await page.click('[data-insight-level="region"]');
 await page.locator('[data-insight-region-level="country"][data-insight-region-drill]').filter({hasText:'中国'}).click();
 await page.click('[data-insight-region-drill="cn:320000"]');
 assert.equal(await page.locator('[data-region-crumb="1"]').textContent(),'江苏省');
 assert.doesNotMatch(await cityButton('320500').textContent(),/江苏省/);
 await page.click('[data-region-crumb="0"]');
 await page.click('[data-insight-region-drill="cn:310000"]');
 await page.click('[data-insight-region-level="district"][data-insight-region-drill="cn:310115"]');
 assert.ok(await page.locator('[data-insight-open="District stop"]').isVisible());
 assert.ok(await page.locator('#places-insights-filter').isHidden());
 await page.click('[data-insight-level="type"]');
 assert.equal(await page.locator('[aria-label="类型路径"]').count(),0);
 await page.click('[data-insight-level="place"]');
 assert.equal(await page.locator('#insight-state').count(),0);
 assert.match(await page.locator('#places-insights-title').textContent(),/^地点 · \d+$/);
 await page.click('#places-insights-search');
 await page.locator('#insight-search').fill('synthetic alias');
 assert.ok(await page.locator('[data-insight-open="Park"]').isVisible());
 assert.equal(await page.locator('[data-insight-open="Museum"]').count(),0);
 assert.ok(await page.locator('#places-insights-filter').isHidden());
 await page.evaluate(()=>{
  const input=document.querySelector('#insight-search');
  window.insightInput=input;
  input.value='park';
  input.setSelectionRange(2,2);
  input.dispatchEvent(new Event('input'));
 });
 assert.equal(await page.evaluate(()=>document.activeElement===window.insightInput&&window.insightInput.selectionStart===2),true);
 await page.click('#places-insights-search');
 await page.locator('button[data-insight-open]').first().press('Enter');
 await page.waitForSelector('#place-detail-dialog[open]',{timeout:5000});
 assert.ok((await page.locator('#place-detail-title').textContent()).trim().length>0,'place detail should show title');
 const record=page.locator('#place-detail-dialog [data-insight-event]').first();
 const recordTitle=await record.locator('span').textContent();
 const originalRange=await page.locator('#timeline-range-label').textContent();
 await record.click();
 assert.equal(await page.locator('#event-detail-title').textContent(),recordTitle);
 assert.equal(await page.locator('#timeline-range-label').textContent(),originalRange);
 assert.equal(await page.locator('#place-detail-dialog').evaluate(dialog=>dialog.open),true);
 await page.click('#event-detail-close');
 await page.click('#place-detail-close');
 await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
 await page.waitForSelector('#places-insights .insight-item',{timeout:5000});
 await page.locator('[data-insight-level="place"]').click();
 await page.locator('#places-insights [data-insight-open]').first().click();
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
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>{const el=document.querySelector('.command-palette');return !el||el.hidden;},null,{timeout:5000});

 // --- Annual export image ---
 await page.evaluate(()=>document.getElementById('annual').click());
 await page.waitForSelector('#annual-body canvas',{timeout:20000});
 await page.waitForFunction(()=>{const button=document.querySelector('#annual-export');return button&&!button.disabled;},null,{timeout:20000});
 await page.click('#annual-export');
 await page.waitForSelector('#report-preview-dialog[open] #report-preview-image canvas',{timeout:20000});
 const exported=await page.evaluate(()=>{
  const canvas=document.querySelector('#report-preview-image canvas');
  const data=canvas.getContext('2d').getImageData(0,0,Math.min(canvas.width,40),Math.min(canvas.height,40)).data;
  let opaque=0;
  for(let i=3;i<data.length;i+=4)if(data[i])opaque++;
  return {width:canvas.width,height:canvas.height,opaque};
 });
 assert.ok(exported.width>0&&exported.height>0&&exported.opaque>0,'annual export canvas should be non-empty');
 await page.click('#report-preview-close');
 await page.click('#annual-close');

 // --- Map levels / labels / scale ---
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
 if(await page.locator('#map-body').isHidden())await page.click('#collapse-map');
 await page.waitForFunction(()=>document.querySelector('#map-body')&&!document.querySelector('#map-body').hidden);
 await page.selectOption('#level','shanghai');
 await page.waitForFunction(()=>document.querySelectorAll('.region-label,.shanghai-feature-label').length>0);
 const shLabels=await page.$$eval('.region-label,.shanghai-feature-label',els=>els.map(el=>el.textContent.trim()));
 console.log('shanghai labels: '+shLabels.length+' -> '+shLabels.slice(0,12).join(' | '));

 await page.selectOption('#level','country');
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
 assert.equal(await page.$$eval('.leaflet-control-scale',els=>els.length),1,'exactly one scale control expected');
 assert.equal(errors.length,0,'no console/page errors: '+errors.join(' | '));

 console.log('e2e map ok; country labels='+countryLabels.slice(0,8).join(','));
}finally{
 await browser?.close();
 child.kill();
 await fs.rm(tmp,{recursive:true,force:true});
}
