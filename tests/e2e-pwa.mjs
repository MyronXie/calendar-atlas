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
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#events',{timeout:15000});
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:15000});

 // Offline: the app shell must still load from the service worker cache.
 await context.setOffline(true);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForSelector('#events',{timeout:15000});
 assert.match(await page.title(),/日历足迹/,'offline shell title');
 assert.equal(errors.length,0,'no page errors offline: '+errors.join(' | '));
 console.log('pwa offline ok');
}finally{
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
 await fs.rm(fixtureRoot,{recursive:true,force:true});
}
