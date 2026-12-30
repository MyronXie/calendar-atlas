import {gunzipSync,gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import {startMobileShare} from '../server/mobile-share.mjs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {readMode} from './mode.mjs';

const require=createRequire(import.meta.url);
const cliArgs=process.argv.slice(2);
if(cliArgs.includes('--help')||cliArgs.includes('-h')){
 console.log([
  'Usage: node tests/e2e-pwa.mjs [--core|--full]',
  '  --core  基础 PWA/离线流程（默认，npm run test:pwa，旧名 npm run test:e2e:pwa）：构建、首屏骨架、导入合成日历、离线外壳与地点详情。',
  '  --full  扩展全量（npm run test:pwa:full，旧名 npm run test:e2e:pwa:full）：另含首次导入失败矩阵、数据包更新矩阵、分享数据包、离线回顾与地图恢复。',
  '  顺序：显式 --core/--full > 环境变量 ATLAS_E2E_MODE=core|full > 默认 core；同时传 --core 与 --full 会报错退出。',
 ].join('\n'));
 process.exit(0);
}
const pwaMode=readMode({argv:cliArgs,env:process.env,envVar:'ATLAS_E2E_MODE',suite:'pwa'});
const runCore=pwaMode==='core';
console.log('pwa e2e mode: '+pwaMode);
const [{chromium},{safePath,sendFile}]=await Promise.all([import('playwright'),import('../tools/static-server.mjs')]);
const startedAt=Date.now();
const elapsedSeconds=()=>((Date.now()-startedAt)/1000).toFixed(1)+'s';
const root=fileURLToPath(new URL('../',import.meta.url));
const fixtureRoot=await fs.mkdtemp(path.join(os.tmpdir(),'atlas-pwa-'));
const shotsEnabled=process.env.ATLAS_SCREENSHOTS==='1';
const shotsDir=shotsEnabled
 ? path.join(root,'temps','browser-shots',new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.platform+'-pwa')
 : null;
if(shotsDir) await fs.mkdir(shotsDir,{recursive:true});
async function capture(page,name){
 if(!shotsDir)return;
 await page.evaluate(()=>document.fonts?.ready);
 const {width,height}=page.viewportSize()||{width:0,height:0};
 const file=path.join(shotsDir,process.platform+'-'+width+'x'+height+'-'+name+'.png');
 await page.screenshot({path:file,animations:'disabled',caret:'hide'});
 console.log('screenshot: '+path.relative(root,file).replaceAll('\\','/'));
}

async function freePort(){
 return new Promise((resolve,reject)=>{
  const server=net.createServer();
  server.listen(0,'127.0.0.1',()=>{const {port}=server.address();server.close(()=>resolve(port));});
  server.on('error',reject);
 });
}
const port=await freePort();
const mobileRoot=path.join(fixtureRoot,'mobile');
const server=http.createServer(async(req,res)=>{
 try{
  const file=await fs.realpath(safePath(mobileRoot,new URL(req.url,'http://x').pathname));
  await sendFile(res,file);
 }catch{res.writeHead(404).end('not found');}
});
await new Promise((resolve,reject)=>server.listen(port,'127.0.0.1',error=>error?reject(error):resolve()));

let browser,share;
try{
 for(const name of ['app.js','index.html','styles','package.json','assets','data','lib','server','tools','ui','vendor']){
  await fs.cp(path.join(root,name),path.join(fixtureRoot,name),{recursive:true});
 }
 execFileSync(process.execPath,[path.join(fixtureRoot,'tools/build-mobile.mjs'),'--data-less'],{cwd:fixtureRoot,stdio:'inherit'});
 browser=await chromium.launch({channel:'msedge',headless:true});
 const sample=await browser.newPage({viewport:{width:390,height:844},colorScheme:'dark'});
 await sample.goto(pathToFileURL(path.join(root,'tests/fixtures/ui-controls.html')).href);
 await sample.keyboard.press('Tab');
 const closeSample=sample.getByRole('button',{name:'关闭',exact:true});
 assert.equal(await closeSample.evaluate(el=>el.matches(':focus-visible')),true);
 const closeSize=await closeSample.boundingBox();
 assert.equal(closeSize.width,36);
 assert.equal(closeSize.height,36);
 assert.equal(await sample.getByRole('button',{name:'不可用'}).isDisabled(),true);
 assert.equal(await sample.getByRole('button',{name:'总览'}).getAttribute('aria-pressed'),'true');
 await sample.close();

 for(const [width,colorScheme] of [[390,'dark'],[1440,'light']]){
  const startup=await browser.newContext({viewport:{width,height:844},colorScheme,serviceWorkers:'block'});
  const shell=await startup.newPage();
  await shell.route('**/app.js',route=>route.abort());
  await shell.goto('http://127.0.0.1:'+port+'/');
  assert.equal(await shell.locator('#events .event-skeleton').isVisible(),true);
  assert.equal(await shell.locator('.mobile-nav[data-mobile-view="home"]').isVisible(),width===390);
  assert.equal(await shell.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),
   colorScheme==='dark'?'rgb(13, 16, 15)':'rgb(243, 246, 240)');
  await startup.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(String(error)));
 await page.addInitScript({path:require.resolve('axe-core/axe.min.js')});
 if(shotsEnabled) await page.clock.setFixedTime(new Date(2026,5,14,12));
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#events',{timeout:15000});
 const closeButtonNames=await page.evaluate(()=>{
  const ids=['timeline-range-close','editor-close','blacklist-editor-close','event-detail-close','trip-close','place-detail-close','partner-detail-close','report-preview-close','annual-close','close-rank-drawer','close-settings-drawer','map-touch-cancel'];
  return {
   named:ids.map(id=>({id,label:document.getElementById(id)?.getAttribute('aria-label')||''})),
   formCloses:[...document.querySelectorAll('dialog form[method="dialog"] button.dialog-action')].map(button=>button.getAttribute('aria-label')),
   iconCloses:[...document.querySelectorAll('button:is(.dialog-action, .drawer-close):has(use[href="#icon-dialog-close"])')].map(button=>button.getAttribute('aria-label')||''),
  };
 });
  for(const item of closeButtonNames.named) assert.equal(item.label,'关闭',item.id+' close button uses the shared accessible name');
  // Static shell: only the saved-views dialog still uses a form[method="dialog"] close button; the
  // removed #memories-dialog must not be restored just to satisfy a count.
  assert.equal(closeButtonNames.formCloses.length,1,'current dialog form close buttons: saved-views only');
  assert.ok(closeButtonNames.formCloses.every(label=>label==='关闭'),'dialog form close buttons all use 关闭');
  // 12 icon close controls across dialogs and drawers; every one must keep the shared 关闭 name.
  assert.equal(closeButtonNames.iconCloses.length,12,'current dialog/drawer icon close buttons');
  assert.ok(closeButtonNames.iconCloses.every(label=>label==='关闭'),'every icon close button across dialogs uses the shared 关闭 name');
 const readScale=()=>page.evaluate(()=>({scale:window.visualViewport.scale,width:window.visualViewport.width}));
 assert.deepEqual(await readScale(),{scale:1,width:390});
 assert.match(await page.locator('meta[name="viewport"]').getAttribute('content'),/initial-scale=1,minimum-scale=1,maximum-scale=1/);
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:15000});
 const cityIndex=await page.evaluate(async()=>await (await fetch('data/city-index.json')).json());
 assert.equal(cityIndex.find(city=>city.adcode===310101).parent.adcode,310000);

 // --- Accessibility scan: mobile first-import dialog (initial import card) ---
 await page.waitForSelector('#atlas-import-card[open]',{timeout:15000});
 await capture(page,'mobile-import');
 const importAxe=await page.evaluate(async()=>await axe.run(document.querySelector('#atlas-import-card'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}));
 const importSerious=importAxe.violations.filter(v=>v.impact==='serious'||v.impact==='critical');
 console.log('import axe: '+(importAxe.violations.map(v=>v.id+':'+v.impact).join(', ')||'none'));
 assert.equal(importSerious.length,0,'mobile import a11y violations: '+importSerious.map(v=>v.id).join(','));

 await page.click('#imp-package');
 const initial=page.getByRole('dialog',{name:'导入电脑数据包'});
 await initial.getByRole('button',{name:'关闭',exact:true}).click();
 assert.ok(await page.locator('#imp-calendar').isVisible());
 const partialBad=['BEGIN:VCALENDAR','VERSION:2.0',
  'BEGIN:VEVENT','UID:valid-first','DTSTART:20250101T100000','SUMMARY:Valid sentinel','END:VEVENT',
  'BEGIN:VEVENT','UID:broken-second','DTSTART:broken','SUMMARY:Secret sentinel','DESCRIPTION:Secret sentinel body','END:VEVENT',
  'END:VCALENDAR'].join('\r\n');
 const readFileState=(target,file)=>target.evaluate(file=>new Promise(resolve=>{
  const open=indexedDB.open('atlas-data');
  open.onsuccess=()=>{
   const store=open.result.transaction('files').objectStore('files');
   const keys=[file,'updatedAt:'+file,'sourceModifiedAt:'+file],out={};
   let pending=keys.length;
   for(const key of keys){
    const req=store.get(key);
    req.onsuccess=()=>{out[key]=req.result??null;if(--pending===0)resolve(out);};
   }
  };
 }),file);
 const readPageFileState=file=>readFileState(page,file);
 if(!runCore){
 // First import in a fresh context at 402x874 and 874x402: a partially broken calendar writes nothing.
 const firstContext=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true,deviceScaleFactor:3});
 try{
  const firstPage=await firstContext.newPage();
  await firstPage.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
  await firstPage.waitForSelector('#atlas-import-card[open]',{timeout:15000});
  await firstPage.locator('#atlas-import-card input[name="calendar.ics"]').setInputFiles({name:'partial-bad-first.ics',mimeType:'text/calendar',buffer:Buffer.from(partialBad)});
  await firstPage.click('#imp-go');
  await firstPage.waitForFunction(()=>/第 2 个 VEVENT 的 DTSTART 无效/.test(document.querySelector('#imp-msg')?.textContent||''));
  const firstImportMessage=await firstPage.locator('#imp-msg').textContent();
  assert.match(firstImportMessage,/导入失败：第 2 个 VEVENT 的 DTSTART 无效/);
  assert.match(firstImportMessage,/^导入失败：第 2 个 VEVENT 的 DTSTART 无效。请重新导出 ICS。$/);
  assert.doesNotMatch(firstImportMessage,/。。|请从日历应用/);
  assert.doesNotMatch(firstImportMessage,/Secret sentinel|Valid sentinel/);
  assert.equal(await firstPage.locator('#imp-go').isEnabled(),true,'failed first import can be retried');
  const emptyFileState=await readFileState(firstPage,'calendar.ics');
  assert.equal(emptyFileState['calendar.ics'],null,'failed first import writes no calendar');
  assert.equal(emptyFileState['updatedAt:calendar.ics'],null,'failed first import writes no updated time');
  const portraitMessage=await firstPage.locator('#imp-msg').boundingBox();
  assert.ok(portraitMessage&&portraitMessage.x>=0&&portraitMessage.x+portraitMessage.width<=402,'first import error fits 402x874');
  await firstPage.setViewportSize({width:874,height:402});
  const landscapeMessage=await firstPage.locator('#imp-msg').boundingBox();
  assert.ok(landscapeMessage&&landscapeMessage.x>=0&&landscapeMessage.x+landscapeMessage.width<=874,'first import error fits 874x402');
  await firstPage.locator('#atlas-import-card input[name="calendar.ics"]').setInputFiles({name:'empty.ics',mimeType:'text/calendar',buffer:Buffer.from('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n')});
  await firstPage.click('#imp-go');
  await firstPage.waitForFunction(()=>/未读到有效事件。请重新导出 ICS。/.test(document.querySelector('#imp-msg')?.textContent||''));
  assert.equal(await firstPage.locator('#imp-msg').textContent(),'导入失败：未读到有效事件。请重新导出 ICS。','first invalid import gives one reason and one action');
  assert.notEqual(await firstPage.locator('#source-calendar-state').textContent(),'已导入','failed first import does not create a loaded calendar state');
  assert.equal((await readFileState(firstPage,'calendar.ics'))['calendar.ics'],null,'empty invalid first import writes no calendar');
 }finally{await firstContext.close();}
 }
 const upload=page.locator('[data-upload-source="calendar"] + input[type="file"]');
 await upload.setInputFiles(path.join(root,'tests','fixtures','fixture.ics'));
 await page.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='已导入');
 const fixtureText=await fs.readFile(path.join(root,'tests','fixtures','fixture.ics'),'utf8');
 const oldFileState=await readPageFileState('calendar.ics');
 assert.equal(oldFileState['calendar.ics'],fixtureText);
 const oldEventCount=await page.locator('#events [data-event-detail]').count();
 assert.ok(oldEventCount>0,'fixture calendar renders events before the broken upload');
 await page.evaluate(()=>{document.querySelector('#meta-status').textContent='';});
 await upload.setInputFiles({name:'partial-bad.ics',mimeType:'text/calendar',buffer:Buffer.from(partialBad)});
 await page.waitForFunction(()=>/第 2 个 VEVENT 的 DTSTART 无效/.test(document.querySelector('#meta-status')?.textContent||''));
 const failureText=await page.locator('#meta-status').textContent();
 assert.match(failureText,/导入日历失败：第 2 个 VEVENT 的 DTSTART 无效/);
 assert.doesNotMatch(failureText,/Secret sentinel|Valid sentinel/,'import error does not leak event content');
 assert.equal(await page.locator('#source-calendar-state').textContent(),'已导入','failed import keeps the loaded state');
 assert.equal(await page.locator('#data-source-alert').isHidden(),true,'failed import shows one concise error');
 assert.equal(await page.locator('#events [data-event-detail]').count(),oldEventCount,'failed import keeps in-memory events');
 assert.deepEqual(await readPageFileState('calendar.ics'),oldFileState,'failed import keeps old bytes, version and updated time');
  assert.equal(await page.evaluate(async()=>await (await fetch('api/calendar')).text()),fixtureText);
  // A calendar with no usable events keeps the existing old calendar and reports one concise update error.
  await page.evaluate(()=>{document.querySelector('#meta-status').textContent='';});
  await upload.setInputFiles({name:'empty-no-events.ics',mimeType:'text/calendar',buffer:Buffer.from('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n')});
  await page.waitForFunction(()=>/未读到有效事件，已保留原日历。请重新导出 ICS。/.test(document.querySelector('#meta-status')?.textContent||''));
  const noEventsMessage=await page.locator('#meta-status').textContent();
  assert.match(noEventsMessage,/导入日历失败：未读到有效事件，已保留原日历。请重新导出 ICS。$/);
  assert.doesNotMatch(noEventsMessage,/。。|请从日历应用/);
  assert.equal(await page.locator('#source-calendar-state').textContent(),'已导入','empty invalid update keeps the loaded state');
  assert.deepEqual(await readPageFileState('calendar.ics'),oldFileState,'empty invalid update keeps old bytes');
  assert.equal(await page.locator('#data-source-alert').isHidden(),true,'invalid update shows one concise error');
 if(!runCore){
 // Exercise the native dialog stack on the imported synthetic calendar.
 await page.evaluate(()=>document.querySelector('#annual').click());
 const review=page.locator('#annual-review');
 await review.locator('[data-annual-stat="places"]').click({timeout:6000});
 const firstPlace=review.locator('[data-annual-new-place]').first();
 await firstPlace.press('Enter',{timeout:6000});
 assert.equal(await page.locator('#place-detail-dialog').isVisible(),true);
 await page.keyboard.press('Escape');
 await page.waitForFunction(node=>document.activeElement===node,await firstPlace.elementHandle(),{timeout:5000});
 await review.locator('[data-annual-stat="partners"]').click();
 const partner=review.locator('[data-annual-partner]').first();
 await partner.tap({timeout:6000});
 const partnerDialog=page.locator('#partner-detail-dialog');
 await partnerDialog.waitFor({timeout:4000});
 assert.match(await partnerDialog.innerText(),/2026\/01\/01/);
 assert.equal(await partnerDialog.locator('#partner-detail-filter').getAttribute('aria-label'),'筛选同伴');
 const partnerText=await partnerDialog.locator('#partner-detail-body').innerText();
 assert.ok(partnerText.indexOf('相关事件：')>=0&&partnerText.indexOf('相关事件：')<partnerText.indexOf('相关地点：'),'common events come before common places');
 assert.match(await partnerDialog.locator('#partner-events-title').textContent(),/^相关事件：\d+件$/);
 assert.match(await partnerDialog.locator('.places-detail-range').textContent(),/^2026\/01\/01 至 \d{4}\/\d{2}\/\d{2}$/);
 assert.deepEqual(await partnerDialog.locator('[data-partner-scope]').allTextContents(),['当前','全库']);
 assert.match(await partnerDialog.locator('#partner-places-title').textContent(),/^相关地点：\d+个$/);
 assert.equal(await partnerDialog.locator('[data-partner-more]').count(),0,'small partner lists show no load-more button');
 for(const kind of ['place','event']){
  const child=partnerDialog.locator('[data-partner-'+kind+']').first();
  await child.press('Enter',{timeout:4000});
  assert.equal(await page.locator('#'+kind+'-detail-dialog').isVisible(),true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(node=>document.activeElement===node,await child.elementHandle(),{timeout:5000});
 }
 await page.keyboard.press('Escape');
 await page.waitForFunction(node=>document.activeElement===node,await partner.elementHandle(),{timeout:5000});
 assert.equal(await review.locator('[data-partner-view="months"]').count(),0);
 await partner.press('Enter',{timeout:4000});
 assert.equal(await partnerDialog.isVisible(),true);
 assert.equal(await partnerDialog.locator('h2').textContent(),await partner.getAttribute('data-annual-partner'));
 await page.keyboard.press('Escape');
 await review.locator('[data-annual-month="0"]').click();
 await review.locator('[data-annual-month-partner]').first().tap({timeout:4000});
 await partnerDialog.locator('#partner-detail-close').click({timeout:4000});
 assert.equal(await review.locator('[data-annual-month="0"]').getAttribute('aria-pressed'),'true');
 assert.equal(await review.locator('#annual-close').evaluate(el=>getComputedStyle(el).display),'none','390px review hides the close button');
 assert.equal(await page.evaluate(()=>history.state?.atlasAnnual===true),true,'mobile review pushes a history entry');
 await page.evaluate(()=>history.back());
 await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
 await page.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
 assert.equal(await page.locator('#annual-review[open], #place-detail-dialog[open], #event-detail-dialog[open], #partner-detail-dialog[open]').count(),0,'leaving the review closes the review and child dialogs');
 await page.locator('#atlas-import-card #imp-close').click();
 await page.waitForFunction(()=>!document.querySelector('#atlas-import-card'));
 assert.equal(await page.locator('dialog[open]').count(),0,'original page is ready for further interaction');
 assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','leaving the review restores page scroll');
 const verifyPage=await context.newPage();
 try{
  await verifyPage.goto(page.url(),{waitUntil:'domcontentloaded'});
  await verifyPage.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='已导入',null,{timeout:15000});
  await verifyPage.waitForSelector('#events [data-event-detail]',{timeout:15000});
  assert.equal(await verifyPage.locator('#events [data-event-detail]').count(),oldEventCount,'reload keeps the old calendar after a rejected import');
  assert.equal(await verifyPage.evaluate(async()=>(await fetch('api/calendar')).text()),fixtureText);
 }finally{await verifyPage.close();}
 await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]').click();
 assert.equal(await page.evaluate(()=>document.body.dataset.mobilePane),'home');
 assert.ok(await page.locator('#events [data-event-detail]').first().isVisible(),'original page stays operable after leaving the review');
 await page.locator('#events [data-event-detail]').first().click();
 await page.waitForSelector('#event-detail-dialog[open]');
 const eventActionStyles=await page.evaluate(()=>{
  const probe=document.createElement('span');
  probe.style.color='var(--deep)';
  document.body.append(probe);
  const deep=getComputedStyle(probe).color;
  probe.remove();
  const nodes=[...document.querySelectorAll('#event-detail-dialog [data-detail-action]')];
  const styles=nodes.map(node=>getComputedStyle(node));
  return {deep,count:nodes.length,sameColor:styles.every(style=>style.color===deep),weights:[...new Set(styles.map(style=>style.fontWeight))]};
 });
 assert.ok(eventActionStyles.count>0,'event detail exposes text actions');
 assert.ok(eventActionStyles.sameColor,'event detail text actions use deep normal-weight text');
 assert.deepEqual(eventActionStyles.weights,['400'],'event detail text actions stay at normal weight');
 await page.locator('#event-detail-close').click();
 await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
 }else{
  await page.locator('#atlas-import-card #imp-close').click();
  await page.waitForFunction(()=>!document.querySelector('#atlas-import-card'));
 }
 if(!runCore){
 const data=path.join(fixtureRoot,'atlas-data');
 await fs.mkdir(data);
 await Promise.all([['fixture.ics','calendar.ics'],['place.csv','place.csv'],['config.json','config.json']]
  .map(([source,name])=>fs.copyFile(path.join(root,'tests','fixtures',source),path.join(data,name))));
 share=await startMobileShare(Object.fromEntries(['calendar.ics','place.csv','config.json']
  .map(name=>[name,path.join(data,name)])),['127.0.0.1']);
 const [{url:shareUrl,qr}]=share.links;
 assert.match(qr,/^data:image\/svg\+xml,/);
 assert.equal((await fetch(new URL('/',shareUrl))).status,404);
 const landing=await context.newPage();
 const landingResponse=await landing.goto(shareUrl);
 assert.match(landingResponse.headers()['content-type'],/^text\/html/);
 assert.equal(landingResponse.headers()['content-disposition'],undefined);
 const link=await landing.getByRole('link',{name:'下载数据包'}).getAttribute('href');
 assert.match(link,/^\.\/calendar-atlas-update-.*\.json\.gz$/);
 const download=await fetch(new URL(link,shareUrl));
 await landing.close();
 assert.equal(download.status,200);
 assert.equal(download.headers.get('cache-control'),'no-store');
 assert.match(download.headers.get('content-disposition'),/^attachment;/);
 assert.equal(download.headers.get('content-type'),'application/gzip');
 assert.equal(download.headers.get('content-encoding'),null);
 const compressed=Buffer.from(await download.arrayBuffer());
 const packageText=gunzipSync(compressed).toString('utf8');
 const pack=JSON.parse(packageText);
 assert.deepEqual(Object.keys(pack.files).sort(),['calendar.ics','config.json','place.csv']);
 assert.ok(Number.isFinite(Date.parse(pack.generatedAt)));
 for(const name of Object.keys(pack.files)){
  const stat=await fs.stat(path.join(data,name));
  assert.equal(pack.sourceModifiedAt[name],stat.mtime.toISOString());
 }
 share.stop();
 share=null;

 assert.equal(await page.locator('#data-package-action').textContent(),'导入数据包');
 await page.evaluate(()=>document.querySelector('#data-package-action').click());
 const importDialog=page.getByRole('dialog',{name:'导入电脑数据包'});
 const choose=async (data,gzip=false)=>importDialog.locator('input[type=file]').setInputFiles({
  name:'calendar-atlas-update.json'+(gzip?'.gz':''),mimeType:gzip?'application/gzip':'application/json',buffer:Buffer.from(data),
 });
 await choose(JSON.stringify({...pack,files:{...pack.files,'place.csv':'invalid'}}));
 await importDialog.getByRole('button',{name:'更新所选数据'}).click();
 await importDialog.getByText('更新失败：',{exact:false}).waitFor();
 assert.equal(await page.evaluate(async()=>(await fetch('api/config')).status),404,'invalid package writes nothing');
 await choose(compressed.subarray(0,16),true);
 await importDialog.getByText('无法读取数据包：',{exact:false}).waitFor();
 assert.equal(await importDialog.getByRole('button',{name:'更新所选数据'}).isDisabled(),true);
 await choose(gzipSync(Buffer.alloc(32*1024*1024+1,65)),true);
 await importDialog.getByText('解压后的数据包超过 32 MiB。',{exact:false}).waitFor();
 const stale=await context.newPage();
 await stale.goto(page.url());
 await stale.waitForSelector('#events [data-event-detail]');
 await choose(compressed,true);
 await importDialog.getByText('确认要更新的数据。').waitFor();
 await importDialog.getByText('日历（无变化）').waitFor();
 await importDialog.getByText('数据包生成时间：',{exact:false}).waitFor();
 const comparison=importDialog.locator('.package-source-row').filter({hasText:'日历（无变化）'}).locator('.package-file-times');
 const cells=await comparison.locator('span').evaluateAll(nodes=>nodes.map(node=>{
  const {x,y,right}=node.getBoundingClientRect();
  return {text:node.textContent,x,y,right};
 }));
 assert.deepEqual(cells.filter((_,i)=>i%2===0).map(cell=>cell.text),['包内修改时间','本机文件时间']);
 assert.equal(cells[1].x,cells[3].x);
 assert.ok(cells[1].y<cells[3].y&&cells[3].right<=390);
 assert.match(cells[1].text,/\d+:\d{2}:\d{2}/);
 assert.equal(await importDialog.locator('.package-source-row').filter({hasText:'地点（新增）'}).locator('.package-file-times span').count(),2);
 await importDialog.getByRole('checkbox',{name:'地点（新增）'}).uncheck();
 await Promise.all([page.waitForEvent('load'),importDialog.getByRole('button',{name:'更新所选数据'}).click()]);
 assert.equal(await page.evaluate(async()=>(await fetch('api/config')).status),200,'selected config imported');
 assert.equal(await page.evaluate(async()=>(await fetch('api/places')).status),404,'unchecked places skipped');
 await page.getByText('已导入 配置，日历无变化，已跳过地点，保留原数据',{exact:true}).waitFor();
 await page.evaluate(()=>document.querySelector('#data-package-action').click());
 const olderDate=new Date(Date.parse(pack.sourceModifiedAt['config.json'])-86400000).toISOString();
 await choose(JSON.stringify({
  ...pack,
  files:{'calendar.ics':pack.files['calendar.ics'],'config.json':pack.files['config.json']+' '},
  sourceModifiedAt:{...pack.sourceModifiedAt,'config.json':olderDate},
 }));
 const olderConfig=importDialog.getByRole('checkbox',{name:'配置（可能是旧版本）'});
 assert.equal(await olderConfig.isChecked(),false);
 assert.equal(await importDialog.getByRole('button',{name:'更新所选数据'}).isDisabled(),true);
 const configPack=(days)=>JSON.stringify({...pack,files:{'calendar.ics':pack.files['calendar.ics'],'config.json':pack.files['config.json']+' '.repeat(days+2)},
  sourceModifiedAt:{'config.json':new Date(Date.parse(pack.sourceModifiedAt['config.json'])+days*86400000).toISOString()}});
 await stale.evaluate(()=>document.querySelector('#data-package-action').click());
 const other=stale.getByRole('dialog',{name:'导入电脑数据包'});
 const pickOther=days=>other.locator('input[type=file]').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(configPack(days))});
 await pickOther(-1);
 await other.getByText('确认要更新的数据。').waitFor();
 assert.equal(await other.getByRole('checkbox').isChecked(),false);
 await pickOther(1);
 await other.getByText('配置（替换）').waitFor();
 await Promise.all([stale.waitForEvent('load'),other.getByRole('button',{name:'更新所选数据'}).click()]);
 await olderConfig.check();
 const commit=importDialog.getByRole('button',{name:'更新所选数据'});
 await commit.click();
 await importDialog.getByText(/已在其他页面更新/).waitFor({timeout:5000});
 assert.equal(await olderConfig.isChecked(),false);
 const savedSource=()=>page.evaluate(()=>new Promise(resolve=>{
  const open=indexedDB.open('atlas-data');
  open.onsuccess=()=>{
   const req=open.result.transaction('files').objectStore('files').get('config.json');
   req.onsuccess=()=>resolve(req.result);
  };
 }));
 assert.equal(await savedSource(),JSON.parse(configPack(1)).files['config.json']);
 await olderConfig.check();
 await Promise.all([page.waitForEvent('load'),commit.click()]);
 assert.equal(await savedSource(),JSON.parse(configPack(-1)).files['config.json']);
 await stale.close();
 await page.evaluate(()=>document.querySelector('#data-package-action').click());
 await choose(configPack(1));
 await importDialog.getByText('配置（替换）').waitFor();
 assert.equal(await importDialog.getByRole('button',{name:'更新所选数据'}).isEnabled(),true);
 await choose(JSON.stringify({format:pack.format,version:1,files:pack.files}));
 await importDialog.getByRole('checkbox',{name:'地点（新增）'}).waitFor();
 await importDialog.getByText('数据包生成时间：未知',{exact:true}).waitFor();
 assert.equal(await comparison.locator('span').nth(1).textContent(),'未知');
 await importDialog.getByRole('button',{name:'关闭',exact:true}).click();
 await page.evaluate(()=>document.querySelector('#data-package-action').click());
 const badPackDialog=page.getByRole('dialog',{name:'导入电脑数据包'});
 const badPackFiles=['calendar.ics','place.csv','config.json'];
 const beforeBadPack=await Promise.all(badPackFiles.map(readPageFileState));
 const badPack=JSON.stringify({
  format:pack.format,version:1,generatedAt:pack.generatedAt,sourceModifiedAt:pack.sourceModifiedAt,
  files:{'calendar.ics':partialBad,'place.csv':pack.files['place.csv'],'config.json':pack.files['config.json']},
 });
 await badPackDialog.locator('input[type=file]').setInputFiles({name:'partial-bad-package.json',mimeType:'application/json',buffer:Buffer.from(badPack)});
 await badPackDialog.getByText('确认要更新的数据。').waitFor();
 await badPackDialog.getByRole('button',{name:'更新所选数据'}).click();
 await badPackDialog.getByText('更新失败：第 2 个 VEVENT 的 DTSTART 无效',{exact:false}).waitFor();
 assert.doesNotMatch(await badPackDialog.locator('[role=status]').textContent(),/Secret sentinel|Valid sentinel/);
 assert.deepEqual(await Promise.all(badPackFiles.map(readPageFileState)),beforeBadPack,'invalid package writes none of the selected files');
 assert.equal(await page.evaluate(async()=>(await fetch('api/places')).status),404,'valid place in a failed package is not written');
 await badPackDialog.getByRole('button',{name:'关闭',exact:true}).click();
 }


 // Imported records must survive an offline reload alongside the cached app shell.
 await context.setOffline(true);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForSelector('#events',{timeout:15000});
 assert.equal(await page.evaluate(async()=>(await fetch('data/city-index.json')).ok),true);
 assert.match(await page.title(),/日历足迹/,'offline shell title');
 assert.deepEqual(await readScale(),{scale:1,width:390});
 await page.waitForSelector('#events [data-event-detail]',{timeout:15000});
 assert.equal(await page.locator('#events .event-skeleton').count(),0);
 const detailSizes=[];
 for(const id of ['event-detail','place-detail']){
  const dialog=page.locator('#'+id+'-dialog');
  await dialog.evaluate(el=>el.showModal());
  const close=page.locator('#'+id+'-close');
  const size=await close.boundingBox();
  detailSizes.push([size.width,size.height]);
  await dialog.evaluate(el=>el.close());
 }
 assert.deepEqual(detailSizes,[[36,36],[36,36]]);

 if(!runCore){
 // Offline annual review keeps data insights, preview/downloads the 1080 PNG and recovers maps consistently.
 await page.evaluate(async()=>{
  for(const key of await caches.keys()){
   const cache=await caches.open(key);
   for(const request of await cache.keys()){
    if(/data\/(china|city-boundaries|world)\.topo\.json$|data\/shanghai-landmarks\.json$/.test(new URL(request.url).pathname))await cache.delete(request);
   }
  }
 });
 await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"]').click();
 const offlineReview=page.locator('#annual-review');
 await page.waitForSelector('#annual-review[open]',{timeout:15000});
 await offlineReview.locator('.annual-stats').waitFor();
 await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const r=document.querySelector('#annual-map-retry');return (b&&!b.disabled)||(r&&!r.hidden);},null,{timeout:15000});
 await page.waitForFunction(()=>{const retry=document.querySelector('#annual-map-retry');const status=document.querySelector('#annual-status')?.textContent||'';return (retry&&!retry.hidden)||/不可用/.test(status);},null,{timeout:15000});
 const offlineStats=await offlineReview.locator('.annual-stat').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));
 const offlineAnnualStatus=await page.locator('#annual-status').textContent();
 assert.match(offlineAnnualStatus,/数据洞察/,'offline map failure keeps data insight export available');
 assert.match(offlineAnnualStatus,/不可用/,'offline map failure reports missing maps');
 assert.equal(await page.locator('#annual-map-retry').isHidden(),false,'offline map failure exposes retry');
 await page.locator('#annual-export').click();
 await page.waitForFunction(()=>{const canvas=document.querySelector('#report-preview-image canvas');return canvas&&canvas.width===1080&&canvas.height===1080;},null,{timeout:20000});
 const offlinePreview=page.waitForEvent('download');
 await page.locator('#report-preview-save').click();
 const offlinePng=await offlinePreview;
 assert.ok(offlinePng.suggestedFilename().endsWith('-数据洞察.png'));
 const offlinePngBytes=await fs.readFile(await offlinePng.path());
 assert.ok(offlinePngBytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])),'offline data insight downloads a PNG');
 await page.locator('#report-preview-close').click();
 await page.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.open);
 await context.setOffline(false);
 await page.locator('#annual-map-retry').click();
 await page.waitForFunction(()=>{const retry=document.querySelector('#annual-map-retry');const button=document.querySelector('#annual-export');return retry&&retry.hidden&&button&&!button.disabled;},null,{timeout:20000});
 assert.deepEqual(await offlineReview.locator('.annual-stat').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),offlineStats,'map recovery keeps the same annual insight numbers');
 await page.locator('.mobile-nav[data-mobile-view="annual"] [data-mobile-target="home"]').click();
 await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open);
 }
 await context.setOffline(true);

 await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
 await page.locator('#level').evaluate(el=>{el.value='shanghai';});
 if(await page.locator('#map-body').isHidden())await page.click('#collapse-map');
 await page.waitForFunction(()=>Boolean(window.L?.markerClusterGroup));
 await page.locator('#map.leaflet-container').waitFor();
 await page.locator('#places [data-insight-open]').first().click();
 await page.waitForSelector('#place-detail-dialog[open]',{timeout:10000});
 assert.equal(await page.locator('#place-detail-dialog details').count(),0);
 const record=page.locator('#place-detail-dialog [data-insight-event]').first();
 const title=await record.textContent();
 const visitLabel=await record.locator('xpath=preceding-sibling::time').textContent();
 assert.match(visitLabel,/^\x2726\/\d{2}\/\d{2}$/,'place visit date uses a right apostrophe and two-digit year');
 const visitDay='20'+visitLabel.slice(1).replaceAll('/','-');
 await record.click();
 assert.equal(await page.locator('#event-detail-title').textContent(),title);
 const textActionStyles=await page.evaluate(()=>{
  const probe=document.createElement('span');
  probe.style.color='var(--deep)';
  document.body.append(probe);
  const deep=getComputedStyle(probe).color;
  probe.remove();
  const node=document.querySelector('#place-detail-dialog .detail-text-action');
  const style=node?getComputedStyle(node):null;
  return {deep,color:style?.color||'',weight:style?.fontWeight||''};
 });
 assert.ok(textActionStyles.color===textActionStyles.deep&&textActionStyles.weight==='400','place detail text actions use deep normal-weight text');
 const locateDay=page.locator('#event-detail-view-day');
 assert.equal(await locateDay.locator('use').getAttribute('href'),'#icon-target');
 await locateDay.press('Enter');
 await page.locator('[data-event-day="'+visitDay+'"][aria-pressed="true"]').waitFor();
 assert.ok(await page.locator('#place-detail-dialog').isHidden());
 const yearBoundaryCalendar=offset=>[
  'BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VTIMEZONE','TZID:Test/Shift','BEGIN:STANDARD',
  'DTSTART:19700101T000000','TZOFFSETFROM:'+offset,'TZOFFSETTO:'+offset,'END:STANDARD','END:VTIMEZONE',
  'BEGIN:VEVENT','UID:year-boundary','DTSTART;TZID=Test/Shift:20260101T010000',
  'SUMMARY:Synthetic year boundary','END:VEVENT','END:VCALENDAR',
 ].join('\r\n');
 const uploadBoundary=offset=>upload.setInputFiles({
  name:'year-boundary.ics',mimeType:'text/calendar',buffer:Buffer.from(yearBoundaryCalendar(offset)),
 });
 const storedCalendar=()=>page.evaluate(async()=>await (await fetch('api/calendar')).text());
 await uploadBoundary('+0800');
 await page.locator('#calendar-import-confirm').click();
 await page.waitForFunction(async text=>(await (await fetch('api/calendar')).text())===text,yearBoundaryCalendar('+0800'));
 await uploadBoundary('-0500');
 await page.locator('#calendar-import-summary').getByText(/变更 1 项/).waitFor();
 assert.equal(await storedCalendar(),yearBoundaryCalendar('+0800'),'time zone update waits for confirmation');
 await page.locator('#calendar-import-confirm').click();
 await page.waitForFunction(async text=>(await (await fetch('api/calendar')).text())===text,yearBoundaryCalendar('-0500'));
 if(!runCore){
 // Two tabs share one IndexedDB store: the stale tab's write is rejected, an explicit
 // re-read sees the newer text and version, and the retried import succeeds.
 const syncCalendar=title=>['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:sync-shared','DTSTART:20260102T100000','SUMMARY:'+title,'END:VEVENT','END:VCALENDAR'].join('\r\n');
 const syncFetch=target=>target.evaluate(async()=>{
  const response=await fetch('api/calendar',{cache:'no-store'});
  return {text:await response.text(),etag:response.headers.get('ETag')};
 });
 const pickCalendar=async(target,title)=>{
  await target.locator('[data-upload-source="calendar"] + input[type="file"]').setInputFiles({name:title+'.ics',mimeType:'text/calendar',buffer:Buffer.from(syncCalendar(title))});
  await target.waitForSelector('#calendar-import-dialog[open]',{timeout:10000});
 };
 const syncContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3});
 try{
  const tabA=await syncContext.newPage(),tabB=await syncContext.newPage();
  await tabA.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
  await tabA.waitForSelector('#atlas-import-card[open]',{timeout:15000});
  await tabA.locator('#atlas-import-card input[name="calendar.ics"]').setInputFiles({name:'a.ics',mimeType:'text/calendar',buffer:Buffer.from(syncCalendar('Calendar A'))});
  await Promise.all([tabA.waitForEvent('load'),tabA.click('#imp-go')]);
  await tabA.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='已导入',null,{timeout:15000});
  await tabA.waitForSelector('#events [data-event-detail]',{timeout:15000});
  assert.match(await tabA.locator('#events').innerText(),/Calendar A/);
  // Warm tab A's snapshot before tab B writes a newer calendar.
  assert.match((await syncFetch(tabA)).text,/Calendar A/,'tab A starts from Calendar A');
  await tabB.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
  await tabB.waitForSelector('#events [data-event-detail]',{timeout:15000});
  await pickCalendar(tabB,'Calendar B');
  await tabB.locator('#calendar-import-confirm').click();
  await tabB.waitForFunction(async text=>(await (await fetch('api/calendar')).text())===text,syncCalendar('Calendar B'),{timeout:10000});
  const savedB=await readFileState(tabB,'calendar.ics');
  assert.equal(savedB['calendar.ics'],syncCalendar('Calendar B'));
  assert.match(savedB['updatedAt:calendar.ics'],/^\d{4}-/);
  // Tab A's stale-version write is rejected atomically; B's bytes and version stay.
  await pickCalendar(tabA,'Calendar C');
  await tabA.locator('#calendar-import-confirm').click();
  await tabA.waitForFunction(()=>/导入日历失败/.test(document.querySelector('#meta-status')?.textContent||''),null,{timeout:10000});
  assert.match(await tabA.locator('#meta-status').textContent(),/导入日历失败：.*(已更改|其他页面更新)/);
  assert.deepEqual(await readFileState(tabA,'calendar.ics'),savedB,'stale tab write keeps the newer calendar and version');
  assert.match(await tabA.locator('#events').innerText(),/Calendar A/,'stale tab keeps its old in-memory calendar until re-read');
  // Explicit no-store reads coalesce into one fresh IndexedDB transaction.
  await tabA.evaluate(()=>{
   window.__atlasReads=0;
   window.__atlasTransaction=IDBDatabase.prototype.transaction;
   IDBDatabase.prototype.transaction=function(...args){
    if((args[0]==='files'||(Array.isArray(args[0])&&args[0].includes('files')))&&(args[1]||'readonly')==='readonly')window.__atlasReads++;
    return window.__atlasTransaction.apply(this,args);
   };
  });
  const concurrent=await tabA.evaluate(async()=>{
   const [calendar,meta,again]=await Promise.all([
    fetch('api/calendar',{cache:'no-store'}).then(async response=>({text:await response.text(),etag:response.headers.get('ETag')})),
    fetch('api/meta',{cache:'no-store'}).then(response=>response.json()),
    fetch('api/calendar',{cache:'no-store'}).then(response=>response.text()),
   ]);
   return {calendar,meta,again,reads:window.__atlasReads};
  });
  assert.equal(concurrent.reads,1,'concurrent reads share one fresh IndexedDB transaction');
  assert.equal(concurrent.calendar.text,syncCalendar('Calendar B'),'explicit re-read gets the newer text');
  assert.equal(concurrent.calendar.etag,savedB['updatedAt:calendar.ics'],'explicit re-read gets the matching version');
  assert.equal(concurrent.again,syncCalendar('Calendar B'));
  assert.equal(concurrent.meta.calendar,savedB['updatedAt:calendar.ics'],'meta timestamp reflects the newer update');
  const freshRead=await tabA.evaluate(async()=>{
   window.__atlasReads=0;
   const response=await fetch('api/calendar',{cache:'no-store'});
   const result={text:await response.text(),etag:response.headers.get('ETag'),reads:window.__atlasReads};
   IDBDatabase.prototype.transaction=window.__atlasTransaction;
   return result;
  });
  assert.equal(freshRead.reads,1,'each explicit re-read reads current storage instead of a stale cache');
  assert.equal(freshRead.text,syncCalendar('Calendar B'));
  assert.equal(freshRead.etag,savedB['updatedAt:calendar.ics']);
  // UI explicit re-read updates visible events; the retried import then succeeds.
  await tabA.locator('#toggle-settings').click();
  await tabA.waitForFunction(()=>document.body.classList.contains('settings-open'));
  await tabA.locator('[data-meta="calendar"]:not(#outlook-calendar-sync)').evaluate(el=>el.click());
  await tabA.waitForFunction(()=>/Calendar B/.test(document.querySelector('#events')?.innerText||''),null,{timeout:10000});
  await tabA.locator('#close-settings-drawer').click();
  await tabA.waitForFunction(()=>!document.body.classList.contains('settings-open'));
  await pickCalendar(tabA,'Calendar C');
  assert.match(await tabA.locator('#calendar-import-summary').innerText(),/变更 1 项/);
  await tabA.locator('#calendar-import-confirm').click();
  await tabA.waitForFunction(async text=>(await (await fetch('api/calendar')).text())===text,syncCalendar('Calendar C'),{timeout:10000});
  await tabA.waitForFunction(()=>/Calendar C/.test(document.querySelector('#events')?.innerText||''),null,{timeout:10000});
  const savedC=await readFileState(tabA,'calendar.ics');
  assert.equal(savedC['calendar.ics'],syncCalendar('Calendar C'),'re-import after explicit re-read stores Calendar C');
  assert.notEqual(savedC['updatedAt:calendar.ics'],savedB['updatedAt:calendar.ics']);
  // Racing writers with the same version still commit at most one atomically.
  const versionC=savedC['updatedAt:calendar.ics'];
  const race=await Promise.all([
   tabA.evaluate(async ({text,version})=>(await fetch('api/calendar',{method:'PUT',headers:{'X-Atlas-Version':version},body:text})).status,{text:syncCalendar('Calendar D'),version:versionC}),
   tabB.evaluate(async ({text,version})=>(await fetch('api/calendar',{method:'PUT',headers:{'X-Atlas-Version':version},body:text})).status,{text:syncCalendar('Calendar E'),version:versionC}),
  ]);
  assert.deepEqual(race.sort(),[204,409],'concurrent same-version writes allow one winner and reject the other');
  const racedCalendar=await syncFetch(tabA);
  assert.match(racedCalendar.text,/Calendar [DE]/,'raced write keeps exactly one complete calendar');
  assert.notEqual(racedCalendar.etag,versionC,'raced write advances the version atomically');
 }finally{await syncContext.close();}

 // Controlled two-version PWA update: activation while nested dialogs or settings
 // are open waits for them and busy imports to finish, then reloads exactly once.
 const buildMobileWithMarker=async marker=>{
  const htmlFile=path.join(fixtureRoot,'index.html');
  const current=await fs.readFile(htmlFile,'utf8');
  const tag='<meta name="atlas-test-build" content="'+marker+'">';
  const next=current.includes('name="atlas-test-build"')?current.replace(/<meta name="atlas-test-build"[^>]*>/,tag):current.replace('</head>',tag+'</head>');
  await fs.writeFile(htmlFile,next);
  execFileSync(process.execPath,[path.join(fixtureRoot,'tools/build-mobile.mjs'),'--data-less'],{cwd:fixtureRoot,stdio:'inherit'});
 };
 const buildMarker=target=>target.evaluate(()=>document.querySelector('meta[name="atlas-test-build"]')?.content||'v1');
 const updateContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3});
 try{
  const updatePage=await updateContext.newPage();
  const updateErrors=[];
  let updateLoads=0;
  updatePage.on('pageerror',error=>updateErrors.push(String(error)));
  updatePage.on('load',()=>updateLoads++);
  const armUpdateCounter=()=>updatePage.evaluate(()=>{
   window.__swControllerChanges=0;
   navigator.serviceWorker.addEventListener('controllerchange',()=>window.__swControllerChanges++);
  });
  const triggerUpdate=async()=>{
   const oldKeys=await updatePage.evaluate(()=>caches.keys());
   await updatePage.evaluate(async()=>{const registration=await navigator.serviceWorker.ready;await registration.update();});
   await updatePage.waitForFunction(async old=>{
    const keys=await caches.keys();
    return window.__swControllerChanges>0&&keys.some(key=>!old.includes(key));
   },oldKeys,{timeout:15000});
  };
  await updatePage.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
  await updatePage.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:15000});
  await updatePage.waitForSelector('#atlas-import-card[open]',{timeout:15000});
  await updatePage.locator('#atlas-import-card input[name="calendar.ics"]').setInputFiles({name:'update.ics',mimeType:'text/calendar',buffer:Buffer.from(syncCalendar('Update Data'))});
  await Promise.all([updatePage.waitForEvent('load'),updatePage.click('#imp-go')]);
  await updatePage.waitForFunction(()=>/Update Data/.test(document.querySelector('#events')?.innerText||''),null,{timeout:15000});
  const savedUpdate=await readFileState(updatePage,'calendar.ics');
  assert.equal(savedUpdate['calendar.ics'],syncCalendar('Update Data'));
  // v2 activates while two nested dialogs are open; nothing reloads until both close.
  await buildMobileWithMarker('v2');
  await armUpdateCounter();
  await updatePage.locator('#events [data-event-detail]').first().click();
  await updatePage.waitForSelector('#event-detail-dialog[open]',{timeout:5000});
  await updatePage.evaluate(()=>document.querySelector('#place-detail-dialog').showModal());
  await updatePage.waitForFunction(()=>document.querySelectorAll('dialog[open]').length===2);
  const v2Loads=updateLoads;
  await triggerUpdate();
  await updatePage.waitForTimeout(400);
  assert.equal(updateLoads,v2Loads,'no reload while nested dialogs are open');
  assert.equal(await buildMarker(updatePage),'v1','page stays on the old shell until it is safe');
  await updatePage.evaluate(()=>document.querySelector('#place-detail-dialog').close());
  await updatePage.waitForTimeout(400);
  assert.equal(updateLoads,v2Loads,'closing the inner dialog still waits for the outer dialog');
  assert.equal(await buildMarker(updatePage),'v1');
  await Promise.all([updatePage.waitForEvent('load',{timeout:15000}),updatePage.locator('#event-detail-close').click()]);
  await updatePage.waitForFunction(()=>document.querySelector('meta[name="atlas-test-build"]')?.content==='v2',null,{timeout:10000});
  await updatePage.waitForFunction(()=>/Update Data/.test(document.querySelector('#events')?.innerText||''),null,{timeout:15000});
  assert.equal(updateLoads,v2Loads+1,'closing the last nested dialog triggers one update reload');
  assert.deepEqual(await readFileState(updatePage,'calendar.ics'),savedUpdate,'update reload keeps IndexedDB data');
  await updatePage.waitForTimeout(600);
  assert.equal(updateLoads,v2Loads+1,'update reload happens only once');
  // Offline reopen after the update still serves the new shell and keeps local data.
  await updateContext.setOffline(true);
  await updatePage.reload({waitUntil:'domcontentloaded'});
  await updatePage.waitForFunction(()=>document.querySelector('meta[name="atlas-test-build"]')?.content==='v2',null,{timeout:10000});
  await updatePage.waitForFunction(()=>/Update Data/.test(document.querySelector('#events')?.innerText||''),null,{timeout:15000});
  assert.deepEqual(await readFileState(updatePage,'calendar.ics'),savedUpdate,'offline reopen after update keeps local data');
  await updateContext.setOffline(false);
  // v3 activates while settings is open; closing settings waits for a busy import.
  await buildMobileWithMarker('v3');
  await armUpdateCounter();
  await updatePage.locator('#toggle-settings').click();
  await updatePage.waitForFunction(()=>document.body.classList.contains('settings-open'));
  const v3Loads=updateLoads;
  await triggerUpdate();
  await updatePage.waitForTimeout(400);
  assert.equal(updateLoads,v3Loads,'no reload while settings is open');
  assert.equal(await buildMarker(updatePage),'v2');
  await updatePage.evaluate(()=>{document.querySelector('[data-upload-source="calendar"]').disabled=true;});
  await updatePage.locator('#close-settings-drawer').click();
  await updatePage.waitForFunction(()=>!document.body.classList.contains('settings-open'));
  await updatePage.waitForTimeout(400);
  assert.equal(updateLoads,v3Loads,'no reload while a data import is still busy');
  assert.equal(await buildMarker(updatePage),'v2');
  await Promise.all([updatePage.waitForEvent('load',{timeout:15000}),updatePage.evaluate(()=>{document.querySelector('[data-upload-source="calendar"]').disabled=false;})]);
  await updatePage.waitForFunction(()=>document.querySelector('meta[name="atlas-test-build"]')?.content==='v3',null,{timeout:10000});
  await updatePage.waitForFunction(()=>/Update Data/.test(document.querySelector('#events')?.innerText||''),null,{timeout:15000});
  assert.equal(updateLoads,v3Loads+1,'finishing the busy import triggers one update reload');
  assert.deepEqual(await readFileState(updatePage,'calendar.ics'),savedUpdate,'settings update reload keeps IndexedDB data');
  await updatePage.waitForTimeout(600);
  assert.equal(updateLoads,v3Loads+1,'settings update reload happens only once');
  assert.deepEqual(updateErrors,[],'no page errors during controlled PWA updates');
 }finally{await updateContext.close();}
 }
 assert.equal(errors.length,0,'no page errors offline: '+errors.join(' | '));
 console.log((runCore?'pwa core ok':'pwa offline ok')+' ('+pwaMode+', '+elapsedSeconds()+')');
}finally{
 share?.stop();
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
 await fs.rm(fixtureRoot,{recursive:true,force:true});
}
