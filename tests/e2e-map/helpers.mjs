import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';

// Shared browser helpers and deterministic synthetic fixtures for tests/e2e-map.mjs.
export function createCaptureHelpers({repoRoot,shotsDir,shotsEnabled}){
async function capture(page,name){
 if(!shotsDir)return;
 await page.evaluate(()=>document.fonts?.ready);
 const {width,height}=page.viewportSize()||{width:0,height:0};
 const file=path.join(shotsDir,process.platform+'-'+width+'x'+height+'-'+name+'.png');
 await page.screenshot({path:file,animations:'disabled',caret:'hide'});
 console.log('screenshot: '+path.relative(repoRoot,file).replaceAll('\\','/'));
}
async function captureCanvas(page,selector,name){
 if(!shotsDir)return;
 const base64=await page.locator(selector).first().evaluate(canvas=>canvas.toDataURL('image/png').split(',')[1]);
 const file=path.join(shotsDir,process.platform+'-1080x1080-'+name+'.png');
 await fs.writeFile(file,Buffer.from(base64,'base64'));
 console.log('canvas: '+path.relative(repoRoot,file).replaceAll('\\','/'));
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
 return {capture,captureCanvas,guardExternal};
}

// Place toolbar: #places-view toggles 总览 (overview) and 聚焦 (the original 分类);
// #places-search toggles the standalone #insight-search input; matches reuse the single .places-list; #places-scope toggles current/all.
export const placeViewPressed=(p)=>p.locator('#places-view').getAttribute('aria-pressed');
export async function setPlaceView(p,focus){
 const pressed=(await placeViewPressed(p))==='true';
 if(pressed!==focus)await p.locator('#places-view').click();
}
export const placeSearchExpanded=(p)=>p.locator('#places-search').getAttribute('aria-expanded');
export async function setPlaceSearch(p,open){
 const expanded=(await placeSearchExpanded(p))==='true';
 if(expanded!==open)await p.locator('#places-search').click();
}

// Deterministic synthetic ICS for long-span overview coverage (no real data).
export function syntheticSpanIcs(startYear,endYear,bigYear,bigCount){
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
// so the category ranking (eight featured / compact remainder), partner bar
// counts and month labels can be asserted without touching real data.
// A synthetic year with twelve distinct activity categories and twelve partners
// so the category ranking (eight featured / compact remainder), partner bar
// counts and month labels can be asserted without touching real data.
export function syntheticReviewIcs(){
 const pad=value=>String(value).padStart(2,'0');
 const events=[
  ['生日','A01'],['婚礼','A02'],['聚餐','A03'],['看电影','A04'],['话剧','A05'],['脱口秀','A06'],
  ['桌游','A07'],['剧本杀','A08'],['演唱会','A09'],['迪士尼乐园','A10'],['看展','A11'],['散步','A12'],
 ];
 const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic tests//EN'];
 events.forEach(([title,partner],index)=>{
  const month=index+1;
  // Each synthetic month event is a single all-day occurrence on the 10th.
  const next=new Date(Date.UTC(2024,month-1,11));
  rows.push('BEGIN:VEVENT','UID:review-'+index,
   'DTSTART;VALUE=DATE:2024'+pad(month)+'10',
   'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
   'SUMMARY:'+title,
   'LOCATION:Park',
   'DESCRIPTION:Partner: '+partner,
   'END:VEVENT');
 });
 // A single earlier-year event gives the default year a real year-over-year
 // baseline (the page hides that comparison while the PNG may still use it).
 rows.push('BEGIN:VEVENT','UID:review-prev','DTSTART;VALUE=DATE:20220615','DTEND;VALUE=DATE:20220616','SUMMARY:往年回顾','LOCATION:Museum','DESCRIPTION:Partner: A01','END:VEVENT');
 rows.push('END:VCALENDAR');
 return rows.join('\r\n');
}

export async function freePort(){
 return new Promise((resolve,reject)=>{
  const server=net.createServer();
  server.listen(0,'127.0.0.1',()=>{
   const {port}=server.address();
   server.close(()=>resolve(port));
  });
  server.on('error',reject);
 });
}

export async function waitServer(port){
 for(let i=0;i<80;i++){
  try{const r=await fetch('http://127.0.0.1:'+port+'/api/health');if(r.ok)return;}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 throw new Error('server did not start');
}

export async function previewReady(reportPage,width,height,label=''){
 return reportPage.waitForFunction(([w,h,label])=>{
  const preview=document.querySelector('#report-preview-image canvas');
  return preview?.width===w&&preview.height===h&&!document.querySelector('#report-preview-save').disabled&&(!label||(preview.getAttribute('aria-label')||'').includes(label));
 },[width,height,label]);
}
