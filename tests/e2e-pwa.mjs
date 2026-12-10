import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {safePath,sendFile} from '../tools/static-server.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const fixtureRoot=await fs.mkdtemp(path.join(os.tmpdir(),'atlas-pwa-'));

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

let browser;
try{
 for(const name of ['app.js','index.html','style.css','package.json','assets','data','lib','server','tools','ui','vendor']){
  await fs.cp(path.join(root,name),path.join(fixtureRoot,name),{recursive:true});
 }
 execFileSync(process.execPath,[path.join(fixtureRoot,'tools/build-mobile.mjs'),'--data-less'],{cwd:fixtureRoot,stdio:'inherit'});
 browser=await chromium.launch({channel:'msedge',headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#events',{timeout:15000});
 const readScale=()=>page.evaluate(()=>({scale:window.visualViewport.scale,width:window.visualViewport.width}));
 assert.deepEqual(await readScale(),{scale:1,width:390});
 assert.match(await page.locator('meta[name="viewport"]').getAttribute('content'),/initial-scale=1,minimum-scale=1,maximum-scale=1/);
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:15000});
 const cityIndex=await page.evaluate(async()=>await (await fetch('data/city-index.json')).json());
 assert.equal(cityIndex.find(city=>city.adcode===310101).parent.adcode,310000);

 const upload=page.locator('[data-upload-source="calendar"] + input[type="file"]');
 await upload.setInputFiles(path.join(root,'tests','fixtures','fixture.ics'));
 await page.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='已导入');
 // Imported records must survive an offline reload alongside the cached app shell.
 await context.setOffline(true);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForSelector('#events',{timeout:15000});
 assert.equal(await page.evaluate(async()=>(await fetch('data/city-index.json')).ok),true);
 assert.match(await page.title(),/日历足迹/,'offline shell title');
 assert.deepEqual(await readScale(),{scale:1,width:390});
 await page.waitForSelector('#events [data-event-detail]',{timeout:15000});
 await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
 await page.locator('#places [data-insight-open]').first().click();
 await page.waitForSelector('#place-detail-dialog[open]',{timeout:10000});
 const records=page.locator('#place-detail-dialog details');
 if(await records.count() && !await records.evaluate(el=>el.open))await records.locator('summary').click();
 const record=page.locator('#place-detail-dialog [data-insight-event]').first();
 const title=await record.textContent();
 const visitDay=(await record.locator('xpath=preceding-sibling::time').textContent()).replaceAll('/','-');
 await record.click();
 assert.equal(await page.locator('#event-detail-title').textContent(),title);
 const locateDay=page.locator('#event-detail-view-day');
 assert.equal(await locateDay.locator('use').getAttribute('href'),'#icon-target');
 await locateDay.press('Enter');
 await page.locator('[data-event-day="'+visitDay+'"][aria-pressed="true"]').waitFor();
 assert.ok(await page.locator('#place-detail-dialog').isHidden());
 assert.equal(errors.length,0,'no page errors offline: '+errors.join(' | '));
 console.log('pwa offline ok');
}finally{
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
 await fs.rm(fixtureRoot,{recursive:true,force:true});
}
