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

const child=spawn(process.execPath,[fileURLToPath(new URL('../server/server.mjs',import.meta.url))],{
 env:{...process.env,PORT:String(port),ATLAS_DATA_DIR:tmp,
  PLACES_PATH:fileURLToPath(new URL('./fixtures/place.csv',import.meta.url)),
  CALENDAR_PATH:fileURLToPath(new URL('./fixtures/fixture.ics',import.meta.url))},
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
 const page=await browser.newPage({viewport:{width:390,height:844}});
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

 // --- Event / place counts + count-up settles to filtered length ---
 const readEventCount=async()=>{
  const text=await page.textContent('#eventtitle');
  const match=/事件\s*·\s*(\d+)/.exec(text||'');
  return match?Number(match[1]):NaN;
 };
 const initialEvents=await readEventCount();
 const personFilter=page.locator('#events [data-filter-person]').first();
 assert.ok(await personFilter.count(),'fixture must contain a visible person filter');
 {
  await personFilter.click();
  await page.waitForFunction(()=>{
   const count=document.querySelector('#eventtitle')?.textContent.match(/\d+$/)?.[0];
   return Number(count)===document.querySelectorAll('#events .event').length;
  });
  const filteredEvents=await readEventCount();
  const renderedRows=await page.locator('#events .event').count();
  assert.ok(filteredEvents<initialEvents,'filtering by person should reduce event count');
  assert.equal(filteredEvents,renderedRows,'numeric counter must settle to the filtered row count');
  const live=await page.textContent('#filter-status');
  assert.equal(live,'共 '+filteredEvents+' 条事件','live region should announce result count');
 }

 // --- Place insights tab ---
 await page.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
 await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
 await page.waitForSelector('#places-insights .insight-item',{timeout:10000});
 assert.equal(await page.locator('.insight-levels button').count(),3,'place insights level tabs');
 assert.ok(await page.locator('.insight-item').count()>0,'place insights should list places');
 await page.selectOption('#insight-sort','last');
 const eventCountBeforePlaceStatus=await readEventCount();
 await page.selectOption('#insight-state','closed');
 assert.equal(await readEventCount(),eventCountBeforePlaceStatus,'place status only filters the place list');
 await page.selectOption('#insight-state','all');
 await page.click('#places-insights-search');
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
 await page.click('#collapse-map');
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
