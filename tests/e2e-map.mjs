import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {safePath} from '../tools/static-server.mjs';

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
 // baseline (the page hides that comparison while the PNG may still use it).
 rows.push('BEGIN:VEVENT','UID:review-prev','DTSTART;VALUE=DATE:20220615','DTEND;VALUE=DATE:20220616','SUMMARY:往年回顾','LOCATION:Museum','DESCRIPTION:Partner: A01','END:VEVENT');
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
 'location,adcode,lat,lon,datum,type,valid,aliases,business_area'+(process.argv.includes('--footprint-preview')?',country,city':''),
 'Museum,320508,31.3,120.6,wgs84,art,no',
 'Park,330402,30.75,120.75,wgs84,food,,Synthetic alias;合成绿园,测试商圈',
 'Test city,,35.68,139.69,wgs84,other,',
 ...(process.argv.includes('--footprint-preview')?[
  'West,,1.31,103.72,wgs84,other,,,,新加坡,新加坡','East,,1.38,103.94,wgs84,other,,,,新加坡,新加坡',
  'City1,330102,30.25,120.17,wgs84,other','City2,330203,29.87,121.55,wgs84,other',
  'City3,330502,30.87,120.1,wgs84,other','City4,330602,30,120.58,wgs84,other',
  'City5,320508,31.3,120.6,wgs84,other','City6,320211,31.55,120.3,wgs84,other',
  'City7,320402,31.77,119.95,wgs84,other','City8,320102,32.05,118.8,wgs84,other',
  'City9,320612,32.06,120.86,wgs84,other',
 ]:[]),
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
 const origin = 'http://127.0.0.1:' + port + '/';
 const previewReady=async (reportPage,width,height,label='')=>reportPage.waitForFunction(([w,h,label])=>{
  const preview=document.querySelector('#report-preview-image canvas');
  return preview?.width===w&&preview.height===h&&!document.querySelector('#report-preview-save').disabled&&(!label||(preview.getAttribute('aria-label')||'').includes(label));
 },[width,height,label]);
 if(process.argv.includes('--footprint-preview')){
  const page=await browser.newPage({viewport:{width:320,height:800},deviceScaleFactor:3,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  await page.clock.setFixedTime(new Date(2024,11,31,12));
  const stops=['West','East','Park',...Array.from({length:9},(_,i)=>'City'+(i+1))];
  const ics=syntheticReviewIcs().replaceAll('LOCATION:Park',()=> 'LOCATION:'+stops.shift());
  await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
  await page.evaluate(()=>document.querySelector('#annual').click());
  await page.locator('[data-annual-stat="places"]').click();
  await page.waitForFunction(()=>document.querySelector('#annual-map')?._annualInfo?.labels.length);
  await page.locator('#annual-global-map').waitFor();
  assert.match(await page.locator('.annual-overseas-places').textContent(),/新加坡/);
  const hits=await page.locator('#annual-map').evaluate(node=>{
   const rect=node.getBoundingClientRect();
   return node._annualInfo.labels.map(({name,secondLine,box,x,y})=>{
    const actual=[[x,y,'pointermove','mouse'],[box.right-0.5,box.top+0.5,'pointerup','touch']].map(([u,v,type,pointerType])=>{
    node.dispatchEvent(new PointerEvent(type,{pointerType,clientX:rect.left+node.clientLeft+u*node.clientWidth/node._logicalWidth,
     clientY:rect.top+node.clientTop+v*node.clientHeight/node._logicalHeight}));
    const tip=document.querySelector('#annual-map-tooltip');
    return !tip.hidden&&tip.textContent;
    });
    return {expected:name+'\n'+secondLine,actual};
   });
  });
  assert.equal(hits.length,10);
  for(const {expected,actual} of hits)assert.deepEqual(actual,[expected,expected]);
  // Compare the two red point clusters directly in the raster, independent of canvas scale.
  const points=node=>{
   const {width:w,height:h}=node,data=node.getContext('2d').getImageData(0,0,w,h).data;
   const groups=[];
   for(let x=0;x<w;x++)for(let y=0;y<h;y++){
    const i=(y*w+x)*4;
    if(data[i]!==223||data[i+1]!==72||data[i+2]!==44)continue;
    if(!groups.length||x>groups.at(-1).last+1)groups.push({x:0,y:0,n:0});
    const g=groups.at(-1);
    g.last=x;g.x+=x;g.y+=y;g.n++;
   }
   return groups.filter(g=>g.n>2).map(g=>[g.x/g.n,g.y/g.n]);
  };
  const globalPoints=await page.locator('#annual-global-map').evaluate(points);
  await page.locator('#annual-export').click();
  await page.locator('#report-preview-next').tap();
  await previewReady(page,1080,1080,'全国足迹');
  const canvas=page.locator('#report-preview-image canvas');
  const previewPoints=await canvas.evaluate(points);
  console.log({globalPoints,previewPoints,cityHits:hits.length});
  assert.equal(globalPoints.length,2);
  assert.equal(previewPoints.length,2);
  const slope=([[x,y],[u,v]])=>(y-v)/(u-x);
  assert.ok(slope(globalPoints)>0&&Math.abs(slope(globalPoints)-slope(previewPoints))<0.02);
  const pending=page.waitForEvent('download');
  await page.locator('#report-preview-save').click();
  const download=await pending;
  const png=await fs.readFile(await download.path());
  assert.equal(png.toString('base64'),await canvas.evaluate(node=>node.toDataURL().split(',')[1]));
  await page.close();
 }else if(process.argv.includes('--partner-scroll')){
  let index=0;
  const ics=syntheticReviewIcs().replace('END:VCALENDAR',Array.from({length:48},()=>{
   const id=++index;
   return ['BEGIN:VEVENT','UID:long-'+id,'DTSTART:202406'+String(1+id%27).padStart(2,'0')+'T120000Z',
    'SUMMARY:共同事件'+id,'LOCATION:合成地点'+id,'DESCRIPTION:Partner: 长列表同伴','END:VEVENT'].join('\r\n');
  }).join('\r\n')+'\r\nEND:VCALENDAR');
   for(const [width,height] of [[1280,800],[390,800],[320,800],[844,390],[320,568]]){
   const touch=width<720||height<=540;
   const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
   page.setDefaultTimeout(5000);
   await page.clock.setFixedTime(new Date(2024,11,31,12));
   await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
   await page.goto(origin);
   await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await page.evaluate(()=>document.querySelector('#annual').click());
   const fit=async selector=>{
    const node=page.locator(selector);
    await node.waitFor();
    assert.ok(await node.evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+' horizontal overflow');
   };
   await fit('#annual-overview');
   await fit('.annual-memory-panel');
   await page.locator('[data-annual-stat="places"]').click();
   await fit('.annual-first-places');
   assert.equal(await page.locator('.annual-first-places').count(),1);
   await page.locator('[data-annual-stat="partners"]').click();
   const entry=page.locator('[data-annual-partner="长列表同伴"]');
   await entry.press('Enter');
   const close=page.locator('#partner-detail-close');
   assert.equal(await page.locator('#partner-detail-filter').isVisible(),true,'partner popup reuses the header filter button');
   const partnerBody=page.locator('#partner-detail-body');
   const partnerText=await partnerBody.innerText();
   assert.ok(partnerText.indexOf('共同时间：')>=0&&partnerText.indexOf('共同时间：')<partnerText.indexOf('共同地点：'),'common time comes before common places');
    assert.doesNotMatch(partnerText,/首次同行|最近同行/,'partner popup drops the separate first/latest labels');
    const eventsTitle=page.locator('#partner-events-title');
    const placesTitle=page.locator('#partner-places-title');
    assert.match(await eventsTitle.textContent(),/^共同时间：\d+次，2024\/06\/\d{2}~2024\/06\/\d{2}$/,'partner popup shows the real count and one compact time range');
    assert.match(await placesTitle.textContent(),/^共同地点：48个$/,'partner popup shows the distinct place total with the requested punctuation');
    const titleLayout=await page.evaluate(()=>{
     const dialog=document.querySelector('#partner-detail-dialog');
     const head=document.querySelector('.partner-detail-section-head');
     const title=head.querySelector('h4');
     const list=head.nextElementSibling;
     const box=node=>{const rect=node.getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom};};
     const titleBox=box(title),listBox=box(list),dialogBox=box(dialog);
     return {
      fits:title.scrollWidth<=title.clientWidth+1,
      headFits:head.scrollWidth<=head.clientWidth+1,
      dialogFits:dialog.scrollWidth<=dialog.clientWidth+1,
      inside:titleBox.left>=dialogBox.left-1&&titleBox.right<=dialogBox.right+1,
      noOverlap:titleBox.bottom<=listBox.top+1,
      wraps:getComputedStyle(title).whiteSpace!=='nowrap',
     };
    });
   assert.ok(titleLayout.fits&&titleLayout.headFits&&titleLayout.dialogFits&&titleLayout.inside,'partner heading is not clipped or overflowing at '+width+'x'+height);
   assert.ok(titleLayout.noOverlap&&titleLayout.wraps,'partner heading may wrap naturally without overlapping the list at '+width+'x'+height);
   const initial=width<=360||height<=640?6:width<=650||height<=760?8:10;
   const outerLayout=()=>page.evaluate(()=>{
    const dialog=document.querySelector('#partner-detail-dialog');
    const body=document.querySelector('#partner-detail-body');
    const scroll=body.querySelector('.places-scroll');
    const head=dialog.querySelector('.atlas-dialog-head');
    const style=el=>getComputedStyle(el);
    const fits=el=>el.scrollHeight<=el.clientHeight+1;
    const dialogRect=dialog.getBoundingClientRect(),headRect=head.getBoundingClientRect();
    return {
     dialogFits:fits(dialog),
     bodyFits:fits(body),
     scrollFits:fits(scroll),
     dialogOverflow:style(dialog).overflowY,
     bodyOverflow:style(body).overflowY,
     scrollOverflow:style(scroll).overflowY,
     pageOverflow:style(document.body).overflow,
     headerInside:headRect.top>=dialogRect.top-1&&headRect.bottom<=dialogRect.bottom+1&&headRect.height>0,
     dialogInsideViewport:dialogRect.top>=0&&dialogRect.bottom<=innerHeight+1,
    };
   });
   const initialOuter=await outerLayout();
   assert.ok(initialOuter.dialogFits&&initialOuter.bodyFits&&initialOuter.scrollFits,'partner popup only scrolls its two lists at '+width+'x'+height);
   assert.ok(['hidden','clip'].includes(initialOuter.dialogOverflow)&&['hidden','clip'].includes(initialOuter.bodyOverflow)&&['hidden','clip'].includes(initialOuter.scrollOverflow),'partner popup outer layers never scroll at '+width+'x'+height);
   assert.equal(initialOuter.pageOverflow,'hidden','background does not scroll while the partner popup is open at '+width+'x'+height);
   assert.ok(initialOuter.headerInside&&initialOuter.dialogInsideViewport,'partner header and dialog stay inside the viewport at '+width+'x'+height);
   const body=partnerBody;
   const eventRows=body.locator('[data-partner-event]');
   const placeRows=body.locator('[data-partner-place]');
   const eventMore=body.locator('[data-partner-more="events"]');
   const placeMore=body.locator('[data-partner-more="places"]');
   const eventList=page.locator('#partner-events-list');
   const placeList=page.locator('#partner-places-list');
   assert.equal(await eventRows.count(),initial,'events start at the device limit at '+width+'px');
   assert.equal(await placeRows.count(),initial,'places start at the device limit at '+width+'px');
   assert.equal(await eventMore.isVisible(),true,'events show the load-remaining button at '+width+'px');
   assert.equal(await placeMore.isVisible(),true,'places show the load-remaining button at '+width+'px');
   assert.equal((await eventMore.textContent()).trim(),'加载剩余事件（剩余 '+(48-initial)+'）');
   assert.equal((await placeMore.textContent()).trim(),'加载剩余地点（剩余 '+(48-initial)+'）');
   for(const [kind,button] of [['events',eventMore],['places',placeMore]]){
    const buttonBox=await button.boundingBox();
    const dialogBox=await page.locator('#partner-detail-dialog').boundingBox();
    assert.ok(buttonBox&&dialogBox&&buttonBox.y>=dialogBox.y-1&&buttonBox.y+buttonBox.height<=dialogBox.y+dialogBox.height+1,kind+' load-remaining button is fully reachable inside the popup at '+width+'x'+height);
   }
   const firstEvent=await eventRows.first().innerText();
   const firstPlace=await placeRows.first().innerText();
   await eventMore.focus();
   await page.keyboard.press('Enter');
   assert.equal(await eventRows.count(),48,'events load the full remainder at '+width+'px');
   assert.equal(await placeRows.count(),initial,'loading events leaves the place section untouched at '+width+'px');
   assert.equal(await eventMore.count(),0,'events button hides once all events show at '+width+'px');
   assert.equal(await placeMore.isVisible(),true,'places button stays available after loading events at '+width+'px');
   const eventIndexes=await eventRows.evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.partnerEvent)));
   assert.deepEqual(eventIndexes,Array.from({length:48},(_,i)=>i),'events append without duplicates or reordering at '+width+'px');
   assert.equal(await eventRows.first().innerText(),firstEvent,'event order is preserved after loading at '+width+'px');
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.partnerEvent),String(initial),'events loading focuses the first revealed row at '+width+'px');
   const eventScrollBeforePlaces=await eventList.evaluate(node=>{node.scrollTop=80;return node.scrollTop;});
   assert.ok(eventScrollBeforePlaces>0);
   await placeMore.focus();
   await page.keyboard.press('Enter');
   assert.equal(await placeRows.count(),48,'places load the full remainder at '+width+'px');
   assert.equal(await placeMore.count(),0,'places button hides once all places show at '+width+'px');
   const placeIndexes=await placeRows.evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.partnerPlace)));
   assert.deepEqual(placeIndexes,Array.from({length:48},(_,i)=>i),'places append without duplicates or reordering at '+width+'px');
   assert.equal(await placeRows.first().innerText(),firstPlace,'place order is preserved after loading at '+width+'px');
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.partnerPlace),String(initial),'places loading focuses the first revealed row at '+width+'px');
   assert.equal(await eventList.evaluate(node=>node.scrollTop),eventScrollBeforePlaces,'loading places keeps the event list scroll at '+width+'px');
   const expandedText=await body.innerText();
   assert.match(expandedText,/共同地点：48个/,'place count stays full after loading at '+width+'px');
   assert.match(expandedText,/共同时间：\d+次，2024\/06\/\d{2}~2024\/06\/\d{2}/,'event count stays full after loading at '+width+'px');
   assert.equal(await body.locator('[data-partner-more]').count(),0,'all load-remaining buttons hide after loading at '+width+'px');
   const expandedOuter=await outerLayout();
   assert.ok(expandedOuter.dialogFits&&expandedOuter.bodyFits&&expandedOuter.scrollFits,'expanded partner popup only scrolls its two lists at '+width+'x'+height);
   assert.ok(['hidden','clip'].includes(expandedOuter.dialogOverflow)&&['hidden','clip'].includes(expandedOuter.bodyOverflow)&&['hidden','clip'].includes(expandedOuter.scrollOverflow),'expanded partner popup outer layers stay non-scrolling at '+width+'x'+height);
   assert.ok(expandedOuter.headerInside&&expandedOuter.dialogInsideViewport,'expanded partner header and dialog stay inside the viewport at '+width+'x'+height);
   const headerTop=await page.locator('#partner-detail-dialog > .atlas-dialog-head').evaluate(node=>node.getBoundingClientRect().top);
   for(const [kind,rows,list] of [['place',placeRows,placeList],['event',eventRows,eventList]]){
    const last=rows.last();
    await last.scrollIntoViewIfNeeded();
    const position=await last.evaluate(node=>{
     const list=node.closest('.places-events');
     const lastBox=node.getBoundingClientRect(),listBox=list.getBoundingClientRect();
     return {
      top:list.scrollTop,
      max:list.scrollHeight-list.clientHeight,
      reachable:lastBox.top>=listBox.top-1&&lastBox.bottom<=listBox.bottom+1,
      client:list.clientHeight,
      overflow:getComputedStyle(list).overflowY,
     };
    });
    console.log(width,kind,position);
    assert.ok(position.top>0&&Math.abs(position.top-position.max)<=2,kind+' last item reaches the bounded list end at '+width+'px');
    assert.ok(position.reachable,kind+' last item is visible when scrolled to the end at '+width+'px');
    assert.ok(position.client<=322&&['auto','scroll'].includes(position.overflow),kind+' list keeps a bounded scroll height at '+width+'px');
    await last.click();
    await page.locator('#'+kind+'-detail-close').click();
    assert.ok(await last.evaluate(node=>node===document.activeElement),kind+' closing the child popup returns focus to the last item at '+width+'px');
   }
   assert.equal(await eventRows.count(),48,'closing child popups keeps expanded events at '+width+'px');
   assert.equal(await placeRows.count(),48,'closing child popups keeps expanded places at '+width+'px');
   const headerAfterScroll=await page.locator('#partner-detail-dialog > .atlas-dialog-head').evaluate(node=>node.getBoundingClientRect().top);
   assert.ok(Math.abs(headerAfterScroll-headerTop)<1,'partner header stays fixed while the lists scroll at '+width+'x'+height);
   await eventRows.nth(5).click();
   await page.locator('#event-detail-dialog[open]').waitFor();
   const eventScroll=await eventList.evaluate(node=>{node.scrollTop=120;return node.scrollTop;});
   assert.ok(eventScroll>0);
   await page.locator('#event-detail-data [data-event-partner]').first().press('Enter');
   await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
   assert.equal(await page.locator('#partner-detail-dialog').isVisible(),true,'nested partner click keeps a single partner popup at '+width+'px');
   assert.equal(await page.locator('#partner-detail-title').textContent(),'长列表同伴');
   assert.equal(await eventRows.count(),48,'nested return keeps expanded events at '+width+'px');
   assert.equal(await placeRows.count(),48,'nested return keeps expanded places at '+width+'px');
   assert.equal(await body.locator('[data-partner-more]').count(),0,'nested return keeps both buttons hidden at '+width+'px');
   assert.equal(await eventList.evaluate(node=>node.scrollTop),eventScroll,'nested return keeps the expanded list scroll at '+width+'px');
   await placeRows.nth(3).click();
   await page.locator('#place-detail-dialog[open]').waitFor();
   const placeScroll=await placeList.evaluate(node=>{node.scrollTop=120;return node.scrollTop;});
   assert.ok(placeScroll>0);
   await page.locator('#place-detail-close').click();
   await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
   assert.equal(await placeRows.count(),48,'returning from place detail keeps expanded places at '+width+'px');
   assert.equal(await placeList.evaluate(node=>node.scrollTop),placeScroll,'returning from place detail keeps the list scroll at '+width+'px');
   await close.click();
   assert.ok(await entry.evaluate(node=>node===document.activeElement));
   await entry.press('Enter');
   await page.locator('#partner-detail-dialog[open]').waitFor();
   assert.equal(await eventRows.count(),initial,'reopening resets event expansion at '+width+'px');
   assert.equal(await placeRows.count(),initial,'reopening resets place expansion at '+width+'px');
   assert.equal(await eventMore.isVisible(),true,'reopening restores the events button at '+width+'px');
   assert.equal(await placeMore.isVisible(),true,'reopening restores the places button at '+width+'px');
   assert.equal(await eventList.evaluate(node=>node.scrollTop),0,'reopening resets event scroll at '+width+'px');
   assert.equal(await placeList.evaluate(node=>node.scrollTop),0,'reopening resets place scroll at '+width+'px');
   await close.click();
   assert.ok(await entry.evaluate(node=>node===document.activeElement));
   await page.close();
  }
 }else if(process.argv.includes('--count-motion')){
  const ics=syntheticReviewIcs().replace(/^SUMMARY:.*$/gm,'SUMMARY:生日');
  for(const [mode,width] of [['desktop',1280],['desktop',320],['desktop',390],['static',390]]){
   const probe=await browser.newPage({viewport:{width,height:844},hasTouch:width<720,reducedMotion:'no-preference',serviceWorkers:'block'});
   try{
    await probe.clock.setFixedTime(new Date(2024,11,31,12));
    if(mode==='static'){
     const root=path.join(repoRoot,'mobile');
     await probe.route(origin+'**',route=>route.fulfill({path:safePath(root,new URL(route.request().url()).pathname)}));
    }else await probe.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
    await probe.goto(origin);
    if(mode==='static'){
     await probe.locator('#atlas-import-card input[type=file]').setInputFiles({name:'review.ics',mimeType:'text/calendar',buffer:Buffer.from(ics)});
     await Promise.all([probe.waitForEvent('load'),probe.locator('#imp-go').click()]);
    }
    await probe.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:10000});
    const controls=selector=>probe.locator(selector).evaluateAll(buttons=>buttons.filter(b=>b.checkVisibility()).map(b=>{
     const svg=b.querySelector('svg');
     const ref=svg.querySelector('use').getAttribute('href');
     const box=svg.getBoundingClientRect();
     return [b.id||b.title,b.offsetWidth,b.offsetHeight,box.width,box.height,ref,document.querySelector(ref).getAttribute('stroke-width')];
    }));
    await probe.locator('#showsearch').waitFor({timeout:4000});
    const events=await controls('#event-display-options button');
    const nav=probe.locator('.mobile-nav[data-mobile-view="home"]');
    if(width<720)await nav.locator('[data-mobile-target="places"]').click();
    await probe.locator('#insight-sort').waitFor({state:'attached',timeout:5000});
    const places=await controls('#places-header-controls > *');
    await probe.locator('#places-scope').click();
    const all=await controls('#places-scope');
    console.log(mode,width,JSON.stringify({events,places,all}));
    assert.equal(all[0][5],'#icon-expand');
    assert.deepEqual(events[0].slice(1),places.find(([id])=>id==='places-search').slice(1));
    for(const icon of [...places,...all]){
     assert.deepEqual(icon.slice(3,5),events[0].slice(3,5));
     assert.equal(icon[6],events[0][6]);
    }
    await probe.locator('#places-scope').click();
    if(width!==390)continue;
    await nav.locator('[data-mobile-target="home"]').click();
    for(const [button,selector] of [['toggle-drawer','.rank-row b'],['annual','.annual-stat b']]){
     const result=await probe.evaluate(async ([button,selector])=>{
      const nodes=new Set(),frames=[];
      document.getElementById(button).click();
      const start=performance.now();
      while(performance.now()-start<2000){
       await new Promise(requestAnimationFrame);
       const node=document.querySelector(selector);
       if(!node?.getClientRects().length)continue;
       nodes.add(node);
       const value=node.textContent;
       if(frames.at(-1)?.[1]!==value)frames.push([Math.round(performance.now()-start),value]);
      }
      return {duration:getComputedStyle(document.documentElement).getPropertyValue('--motion-count'),reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,nodes:nodes.size,frames};
     },[button,selector]);
     console.log(mode,selector,JSON.stringify(result));
     assert.equal(result.reduced,false);
     assert.ok(result.frames.some(([,v])=>Number(v)>0&&Number(v)<12),mode+' '+selector+' animates');
     assert.equal(result.frames.at(-1)[1],'12');
     if(button==='annual'){
      await probe.locator('#annual-export:enabled').waitFor({timeout:8000});
      assert.equal(await probe.locator('.annual-stat[aria-pressed=true]').count(),0);
      assert.equal(result.nodes,1,'loading maps preserves the original counter');
      assert.ok(result.frames.every(([,v],i,frames)=>!i||Number(v)>=Number(frames[i-1][1])),'annual count never rolls back');
     }
     if(button==='toggle-drawer')await probe.evaluate(()=>document.getElementById('close-rank-drawer').click());
    }
    await probe.locator('[data-annual-stat="places"]').click();
    await probe.locator('#annual-months button').first().click();
    await probe.locator('[data-annual-month-place]').first().click({timeout:4000});
    console.log(mode,'place',JSON.stringify(await controls('#place-detail-dialog header button')));
   }finally{await probe.close();}
  }
 }else{
 if(!process.argv.includes('--annual-only')){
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
 assert.ok(await page.locator('#annual-peak').isVisible(),'summary title shows as the overview title');
 const overviewOrder=await page.locator('#annual-body').evaluate(body=>{
  const stats=body.querySelector('.annual-stats'), peak=body.querySelector('#annual-peak');
  const overview=body.querySelector('#annual-overview'), memory=overview.querySelector('.annual-memory-panel');
  const table=overview.querySelector('#annual-overview-table');
  const box=el=>el.getBoundingClientRect();
  return {
   statsBottom:box(stats).bottom, peakTop:box(peak).top, memoryTop:box(memory).top,
   memoryBeforeTable:Boolean(memory.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING),
  };
 });
 assert.ok(overviewOrder.peakTop>=overviewOrder.statsBottom-1,'overview title sits below the four tabs');
 assert.ok(overviewOrder.peakTop<overviewOrder.memoryTop,'overview memories follow the overview title');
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
 assert.equal(await page.locator('#annual-peak').isVisible(),false,'overview title hides while a metric is selected');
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
 assert.equal(await page.locator('.annual-bar-stem').first().evaluate(node=>getComputedStyle(node).backgroundColor),
  await page.locator('.annual-month-bar:not(.active) i').first().evaluate(node=>getComputedStyle(node).backgroundColor));
 await inspectA11y('#annual-review');
  await capture(page,'annual-review');
 assert.equal(await page.locator('#annual-months button[aria-pressed="true"]').count(),0,'returning from the overview clears the old expanded month');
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
   await month.focus();
   await month.press('Enter');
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
    assert.ok(await page.locator('#annual-month-detail .annual-heatmap-count').count()>0,'heatmap shows readable counts');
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
    assert.match(await page.locator('#annual-detail #annual-new').textContent(),/^首次记录 \d+ 个$/,'first-record heading drops the percentage');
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
   if(key==='partners'&&await page.locator('#annual-detail .annual-mini-switch-group').count()){
    await page.locator('#annual-detail [data-partner-view="months"]').click();
    assert.ok(await page.locator('#annual-partner-body .annual-bar').count(),'shared-month view shows bars');
    assert.equal(await page.locator('#annual-detail [data-partner-view="months"]').getAttribute('aria-pressed'),'true');
    await page.locator('#annual-detail [data-partner-view="count"]').click();
    assert.ok(await page.locator('#annual-partner-body .annual-bar').count(),'count view restores the partner ranking');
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
  assert.equal(await page.locator('#annual-close').evaluate(el=>getComputedStyle(el).display),'none','390px review hides the close button');
  assert.equal(await page.evaluate(()=>history.state?.atlasAnnual===true),true,'mobile review pushes a history entry');
  await page.evaluate(()=>history.back());
  await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
  await page.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
  assert.equal(await page.locator('dialog[open]').count(),0,'leaving the review closes every dialog');
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','leaving the review restores page scroll');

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
 const longTripTitle='长标题用来确认窄屏行程标题完整可读之旅';
 const tripFixtures=[['20260104','20260107','测试甲之旅'],['20250104','20250107','测试乙之旅'],['20240104','20240107',longTripTitle]]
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
 const tripRow=await reports.locator('.trip-title-choice').evaluate(el=>{
  const select=el.querySelector('#trip-choice'),title=el.querySelector('#trip-choice-title');
  const row=el.getBoundingClientRect(),selectBox=select.getBoundingClientRect(),titleBox=title.getBoundingClientRect();
  const hit=(x,y)=>document.elementFromPoint(x,y);
  return {covers:Math.abs(selectBox.left-row.left)<=1&&Math.abs(selectBox.top-row.top)<=1&&
    Math.abs(selectBox.width-row.width)<=1&&Math.abs(selectBox.height-row.height)<=1,
   textHit:hit(titleBox.left+Math.min(titleBox.width/2,40),titleBox.top+titleBox.height/2)?.id,
   arrowHit:hit(row.right-10,row.top+row.height/2)?.id,
   wrap:getComputedStyle(title).whiteSpace};
 });
 assert.ok(tripRow.covers,'trip select covers the whole title row');
 assert.deepEqual([tripRow.textHit,tripRow.arrowHit],['trip-choice','trip-choice'],'title text and arrow trigger the same select');
 assert.equal(await reports.locator('#trip-choice-toggle').count(),0,'height-only title toggle is cancelled');
 assert.notEqual(tripRow.wrap,'nowrap','long trip titles can wrap instead of being clipped');
 const longTripIndex=await reports.locator('#trip-choice option').evaluateAll(
  (options,title)=>options.findIndex(option=>option.textContent.startsWith(title)),longTripTitle);
 assert.ok(longTripIndex>=0,'long-title trip is selectable');
 await reports.locator('#trip-choice').selectOption({index:longTripIndex});
 assert.equal(await tripHeading.textContent(),longTripTitle);
 assert.ok(await tripHeading.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'long trip title stays readable without horizontal clipping');
 assert.equal(await reports.locator('.trip-title-choice.is-expanded').count(),0,'title row keeps its height without expansion state');
 await reports.locator('#trip-choice').selectOption({index:0});
 const tripChoice=reports.locator('#trip-choice');
 assert.ok(await tripChoice.locator('option').count()>=2);
 await tripChoice.focus();
 for(const [key,index,title] of [['ArrowDown',1,'测试乙之旅'],['ArrowUp',0,'测试甲之旅']]){
  assert.ok(await tripChoice.evaluate(select=>select===document.activeElement));
  await reports.keyboard.press(key);
  assert.equal(await tripChoice.evaluate(select=>select.selectedIndex),index);
  assert.equal(await tripHeading.textContent(),title);
  assert.equal(await reports.locator('#trip-title').textContent(),title);
 }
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
 await reports.waitForFunction(()=>document.querySelector('#annual-year-select')?.disabled===false,null,{timeout:15000});
 const annualFocus=await reports.evaluate(()=>({id:document.activeElement?.id, selectFocused:document.activeElement===document.querySelector('#annual-year-select'), pressed:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length}));
 assert.ok(annualFocus.id==='annual-title-choice'||annualFocus.id==='annual-review','review opens on a non-interactive title container or the dialog');
 assert.equal(annualFocus.selectFocused,false,'year select is not auto-focused on open');
 assert.equal(annualFocus.pressed,0,'review opens on the overview without a selected metric tab');
 const review=reports.locator('#annual-review');
 const heading=review.locator('.report-page-heading');
 await review.locator('[data-annual-stat="places"]').click();
 await review.locator('#annual-body canvas').first().waitFor();
 assert.equal(await heading.locator('.mobile-report-title').count(),0);
 assert.ok(await heading.locator('#annual-title-display').isVisible(),'static annual title is visible');
 assert.match(await heading.locator('#annual-title-display').textContent(),/年度回顾/);
 const titleChoiceBox=await heading.locator('.annual-title-choice').boundingBox();
 const yearSelectBox=await heading.locator('#annual-year-select').boundingBox();
 assert.ok(titleChoiceBox&&yearSelectBox&&Math.abs(titleChoiceBox.x-yearSelectBox.x)<1&&Math.abs(titleChoiceBox.width-yearSelectBox.width)<1&&Math.abs(titleChoiceBox.height-yearSelectBox.height)<1,'native select covers the static title');
 assert.equal(await heading.locator('#annual-year-select').evaluate(el=>getComputedStyle(el).opacity),'0','year select keeps no native dropdown appearance');
 assert.ok(await heading.locator('#annual-prev').isVisible());
 assert.equal(await review.locator('.annual-legend, .annual-map-head .annual-map-credit').count(),0);
 assert.ok(await review.locator('.annual-map-source a').isVisible());
 assert.equal(await heading.locator('#annual-export use').getAttribute('href'),'#icon-activity-picture');
 assert.equal(await reports.locator('#report-preview-save use').getAttribute('href'),'#icon-download');
 await heading.locator('#annual-prev').click();
 assert.equal(await heading.locator('#annual-year-select').inputValue(),'2025');
 assert.equal(await review.locator('#annual-detail').getAttribute('data-metric'),'places','year buttons keep the selected metric');
 await heading.locator('#annual-next').click();
 assert.equal(await heading.locator('#annual-year-select').inputValue(),'2026');
 assert.equal(await review.locator('#annual-detail').getAttribute('data-metric'),'places');
 await heading.locator('#annual-prev').click();
 assert.equal(await review.locator('#annual-detail').getAttribute('data-metric'),'places');
 const restingTop=(await heading.boundingBox()).y;
 await review.evaluate(el=>{el.scrollTop=160;});
 const readAnnualScroll=()=>review.evaluate(()=>{
  const dialog=document.querySelector('#annual-review');
  const anchor=dialog.querySelector('.annual-map-panel[data-annual-map-panel="china"]')||dialog.querySelector('#annual-footprint');
  return {
   scrollTop:dialog.scrollTop,
   metric:dialog.querySelector('#annual-detail')?.dataset.metric||'',
   anchorTop:anchor?anchor.getBoundingClientRect().top-dialog.getBoundingClientRect().top:null,
  };
 });
 const beforeSwitch=await readAnnualScroll();
 assert.ok(beforeSwitch.scrollTop>0);
 assert.ok(Math.abs((await heading.boundingBox()).y-restingTop)<2);
 await review.evaluate(el=>{
  const panel=el.querySelector('.annual-map-panel[data-annual-map-panel="china"]');
  if(panel){
   const dialogRect=el.getBoundingClientRect();
   const header=el.querySelector('.report-page-heading')?.getBoundingClientRect();
   const stats=el.querySelector('.annual-stats')?.getBoundingClientRect();
   const reference=Math.max(header?.bottom??dialogRect.top,stats?.bottom??dialogRect.top)-dialogRect.top-10;
   const top=panel.getBoundingClientRect().top-dialogRect.top+el.scrollTop;
   el.scrollTop=Math.max(0,top-reference);
  }
 });
 const beforeAnchorSwitch=await readAnnualScroll();
 assert.ok(beforeAnchorSwitch.scrollTop>0,'scrolled places page exposes the map module');
 await heading.locator('#annual-next').click();
 const afterNext=await readAnnualScroll();
 assert.equal(afterNext.metric,'places','year switch keeps the selected places view');
 assert.ok(afterNext.scrollTop>0,'year switch keeps the scroll position');
 if(beforeAnchorSwitch.anchorTop!=null&&afterNext.anchorTop!=null)
  assert.ok(Math.abs(beforeAnchorSwitch.anchorTop-afterNext.anchorTop)<4,'year switch keeps the same module offset');
 await heading.locator('#annual-year-select').selectOption('2025');
 const afterSelect=await readAnnualScroll();
 assert.equal(afterSelect.metric,'places','selecting a year keeps the selected places view');
 assert.ok(afterSelect.scrollTop>0,'selecting a year keeps the scroll position');
 if(beforeAnchorSwitch.anchorTop!=null&&afterSelect.anchorTop!=null)
  assert.ok(Math.abs(beforeAnchorSwitch.anchorTop-afterSelect.anchorTop)<4,'selecting a year keeps the same module offset');
 await reportTab('annual','trips').click();
 await reports.locator('#trip-title').filter({hasText:chosenTrip}).waitFor();
 assert.equal(await reports.locator('[data-trip-day="1"]').getAttribute('aria-pressed'),'true');
 await reportTab('trips','annual').click();
 await reports.waitForFunction(()=>document.querySelector('#annual-body')?.getAttribute('aria-busy')==='false');
 const reopenedFocus=await reports.evaluate(()=>({id:document.activeElement?.id, selectFocused:document.activeElement===document.querySelector('#annual-year-select')}));
 assert.ok(reopenedFocus.id==='annual-title-choice'||reopenedFocus.id==='annual-review','re-entering review lands on a non-interactive title container or the dialog');
 assert.equal(reopenedFocus.selectFocused,false,'re-entering review does not auto-focus the year select');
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
 assert.deepEqual(
  (await narrow.locator('[data-visit-scope]').allTextContents()).map(text=>text.trim()),
  ['当前 0 次','全部 1 次'],
  'scope controls use the shortened labels with real counts',
 );
 const detailSummary=await narrow.locator('.places-detail-summary').evaluate(el=>{
  const box=el.getBoundingClientRect(),range=el.querySelector('.places-detail-counts').getBoundingClientRect(),
   group=el.querySelector('.visit-scope').getBoundingClientRect(),dialog=el.closest('dialog');
  return {wrap:getComputedStyle(el).flexWrap,rangeLeft:range.left-box.left,groupRight:box.right-group.right,
   overlap:!(range.right<=group.left+1||range.bottom<=group.top+1),overflow:dialog.scrollWidth-dialog.clientWidth};
 });
 assert.equal(detailSummary.wrap,'wrap','detail summary wraps instead of squeezing on narrow screens');
 assert.ok(detailSummary.rangeLeft<=1,'time range stays left-aligned beside the scope buttons');
 assert.ok(detailSummary.groupRight<=1,'scope buttons stay right-aligned, wrapping when needed');
 assert.ok(!detailSummary.overlap,'range and scope buttons do not overlap at 320px');
 assert.ok(detailSummary.overflow<=0,'place detail has no horizontal overflow at 320px');
 const detailLabels=await narrow.locator('.place-detail-data dt').allTextContents();
 assert.ok(detailLabels.indexOf('坐标')>=0&&detailLabels.indexOf('商圈')>=0,'detail shows coordinates and business area');
 assert.ok(detailLabels.indexOf('坐标')<detailLabels.indexOf('商圈'),'coordinates precede business area');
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
  await scopePage.locator('[data-insight-open="Museum"]').click();
  await scopePage.waitForSelector('#place-detail-dialog[open]');
  const museumDetail=await scopePage.locator('#place-detail-dialog').evaluate(dialog=>({
   labels:[...dialog.querySelectorAll('.place-detail-data dt')].map(el=>el.textContent),
   values:[...dialog.querySelectorAll('.place-detail-data dd')].map(el=>el.textContent.trim()),
  }));
  assert.ok(museumDetail.labels.includes('坐标'),'located place shows coordinates');
  assert.ok(!museumDetail.labels.includes('商圈'),'missing business area is omitted');
  assert.ok(museumDetail.values.every(Boolean),'missing detail values leave no blank row');
  await scopePage.locator('#place-detail-close').click();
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
    assert.equal(await readRange(),rangeBefore,'month selection keeps the original range');
    assert.match(await span.locator('#timeline-date-conditions').textContent(),/2019年/);
    assert.match(await span.locator('#timeline-date-conditions').textContent(),/5月/);
    await span.locator('#timeline-mode-focus').click();
    await span.locator('#timeline-clear-dates').click();
    await span.locator('#timeline-mode-overview').click();
    assert.equal(await readRange(),rangeBefore);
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

  console.log('country labels='+countryLabels.slice(0,8).join(','));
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
    assert.ok(await review.locator('#annual-peak').isVisible(),'first render shows the overview title');
    assert.equal(await review.locator('#annual-detail').isVisible(),false,'first render stays on the overview');
    const mobileHeaderCheck=await review.evaluate(()=>{
     const header=document.querySelector('#annual-review .report-page-heading').getBoundingClientRect();
     const select=document.querySelector('#annual-year-select').getBoundingClientRect();
     const choice=document.querySelector('#annual-review .annual-title-choice').getBoundingClientRect();
     const display=document.querySelector('#annual-title-display');
     const displayRect=display.getBoundingClientRect();
     const hit=document.elementFromPoint(displayRect.left+Math.min(displayRect.width/2,40),displayRect.top+displayRect.height/2);
     return {
      headerCenter:(header.left+header.right)/2, selectCenter:(select.left+select.right)/2,
      selectOpacity:getComputedStyle(document.querySelector('#annual-year-select')).opacity,
      selectCovers:Math.abs(select.left-choice.left)<1&&Math.abs(select.top-choice.top)<1&&Math.abs(select.width-choice.width)<1&&Math.abs(select.height-choice.height)<1,
      displayText:display.textContent, displayVisible:displayRect.width>0, titleHit:hit?.id||'',
      closeDisplay:getComputedStyle(document.querySelector('#annual-close')).display,
      activeId:document.activeElement?.id||'', selectFocused:document.activeElement===document.querySelector('#annual-year-select'),
      pressed:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length,
      accidentalFocus:document.querySelectorAll('.annual-stat:focus-visible').length,
     };
    });
    assert.ok(Math.abs(mobileHeaderCheck.headerCenter-mobileHeaderCheck.selectCenter)<1.5,'mobile year selector is centered in the title bar');
    assert.equal(mobileHeaderCheck.closeDisplay,'none','mobile review hides the close button');
    assert.ok(mobileHeaderCheck.displayVisible&&/年度回顾/.test(mobileHeaderCheck.displayText),'mobile title is a static centered title');
    assert.equal(mobileHeaderCheck.selectOpacity,'0','mobile title hides the native select appearance');
    assert.ok(mobileHeaderCheck.selectCovers,'native year select covers the whole title');
    assert.equal(mobileHeaderCheck.titleHit,'annual-year-select','clicking the title opens the native year menu');
    assert.ok(mobileHeaderCheck.activeId==='annual-title-choice'||mobileHeaderCheck.activeId==='annual-review','mobile review lands focus on a non-interactive title container or the dialog');
    assert.equal(mobileHeaderCheck.selectFocused,false,'mobile review does not auto-focus the year select');
    assert.equal(mobileHeaderCheck.pressed,0,'mobile review opens on the unselected overview');
    assert.equal(mobileHeaderCheck.accidentalFocus,0,'event main tab is not accidentally highlighted');
    assert.equal(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'mobile review pushes a history entry');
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
    const overview=review.locator('#annual-overview');
    assert.ok(await overview.isVisible());
    const mobileHead=await review.locator('#annual-overview-table thead').evaluate(thead=>({
     text:thead.innerText.trim(),
     labels:[...thead.querySelectorAll('th')].map(th=>th.innerText.trim()),
    }));
    assert.equal(mobileHead.text.includes('月份'),false,'mobile overview header drops 月份');
    assert.deepEqual(mobileHead.labels,['','事件','天数','地点','同伴'],'mobile overview keeps metric headers with an empty corner');
    assert.deepEqual(
     (await review.locator('#annual-overview-table tbody th').allTextContents()).map(text=>text.trim()),
     Array.from({length:12},(_,index)=>(index+1)+'月'),
     'mobile overview keeps distinct month row labels',
    );
    assert.equal(await review.locator('.annual-stat[aria-pressed=true]').count(),0);
    assert.equal(await review.locator('#annual-detail').isVisible(),false);
    assert.equal(await overview.locator('tbody tr').count(),12);
    assert.deepEqual(await overview.locator('tbody tr').first().locator('td').allTextContents(),['1','1','1','1']);
    assert.ok((await review.locator('#annual-peak .annual-summary-lead h2').textContent()).trim(),'overview title is readable');
    const mobileOverview=await review.evaluate(()=>{
     const body=document.querySelector('#annual-body');
     const stats=body.querySelector('.annual-stats'), peak=body.querySelector('#annual-peak');
     const memory=body.querySelector('#annual-overview .annual-memory-panel'), table=body.querySelector('#annual-overview-table');
     const box=el=>el.getBoundingClientRect();
     const rows=[...table.querySelectorAll('tbody tr')];
     const cols=['events','days','places','partners'].map(col=>{
      const cells=rows.map(row=>row.querySelector('[data-annual-col="'+col+'"]'));
      const values=cells.map(cell=>Number(cell.querySelector('.annual-overview-value').textContent));
      const max=Math.max(0,...values);
      return {
       nonzero:values.filter(value=>value>0).length,
       bars:cells.filter(cell=>cell.querySelector('.annual-overview-bar')).length,
       peaks:cells.filter(cell=>cell.classList.contains('is-peak')).length,
       expectedPeaks:values.filter(value=>value>0&&value===max).length,
      };
     });
     const overviewNode=document.querySelector('#annual-overview');
     return {
      statsBottom:box(stats).bottom, peakTop:box(peak).top, memoryTop:box(memory).top,
      memoryBeforeTable:Boolean(memory.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING),
      tableFits:table.scrollWidth<=table.clientWidth+1, overviewFits:overviewNode.scrollWidth<=overviewNode.clientWidth+1,
      cols,
     };
    });
    assert.ok(mobileOverview.peakTop>=mobileOverview.statsBottom-1,'mobile overview title follows the four tabs');
    assert.ok(mobileOverview.peakTop<mobileOverview.memoryTop,'mobile memories follow the overview title');
    assert.ok(mobileOverview.memoryBeforeTable,'mobile overview puts memories before the monthly table');
    assert.ok(mobileOverview.tableFits&&mobileOverview.overviewFits,'mobile overview fits 390px');
    assert.ok(mobileOverview.cols.every(col=>col.bars===col.nonzero&&col.peaks===col.expectedPeaks),'mobile overview bars and peak bold follow each column');
    const footprintMemory=review.locator('.annual-memory-item[data-memory-theme="activity"]').filter({hasText:'单日足迹之最'});
    assert.equal(await footprintMemory.locator('.annual-memory-label').textContent(),'单日足迹之最');
    assert.equal(await footprintMemory.locator('.annual-memory-value').textContent(),'1 个地点');
    assert.equal(await footprintMemory.locator('.annual-memory-name').textContent(),'1月10日');
    const mobileChrome=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review'), header=dialog.querySelector('.report-page-heading');
     const toolbar=document.querySelector('.app-toolbar');
     return {
      dialogBg:getComputedStyle(dialog).backgroundColor, bodyBg:getComputedStyle(document.body).backgroundColor,
      headerBg:getComputedStyle(header).backgroundColor, toolbarBg:getComputedStyle(toolbar).backgroundColor,
      headerBorder:parseFloat(getComputedStyle(header).borderBottomWidth),
     };
    });
    assert.equal(mobileChrome.dialogBg,mobileChrome.bodyBg,'mobile review uses the mobile page canvas');
    assert.equal(mobileChrome.headerBg,mobileChrome.toolbarBg,'mobile review header uses the real toolbar surface');
    assert.ok(mobileChrome.headerBorder>0,'mobile review header keeps the toolbar divider');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=320;});
    const stickyMobile=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats').getBoundingClientRect();
     return {scrollTop:dialog.scrollTop, headerBottom:header.bottom, statsTop:stats.top, headerZ:Number(getComputedStyle(dialog.querySelector('.report-page-heading')).zIndex), statsZ:Number(getComputedStyle(dialog.querySelector('.annual-stats')).zIndex)};
    });
    assert.ok(stickyMobile.scrollTop>0,'mobile review scrolls inside the dialog');
    assert.ok(Math.abs(stickyMobile.statsTop-stickyMobile.headerBottom)<2,'four tabs stick under the mobile title bar');
    assert.ok(stickyMobile.statsZ<stickyMobile.headerZ,'sticky tabs stay below the title bar');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await review.locator('#annual-detail').isVisible(),'sticky tabs remain clickable while scrolled');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await overview.isVisible());
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=0;});
    const fare=overview.locator('#annual-metro-expense');
    await fare.fill('123.45');
    await fare.press('Enter');
    await fare.fill('-2');
    await fare.blur();
    assert.equal(await fare.inputValue(),'123.45');
    for(const key of ['events','places','days']){
     const stat=review.locator('[data-annual-stat="'+key+'"]');
     await stat.press('Enter');
     assert.equal(await overview.isVisible(),false);
     assert.equal(await review.locator('#annual-peak').isVisible(),false,'overview title hides for a metric detail');
     const expectedModules={events:3,places:2,days:2}[key];
     assert.equal(await review.locator('#annual-detail .annual-module').count(),expectedModules,key+' keeps each module in its own box');
     assert.equal(await review.locator('#annual-detail .annual-detail-head, #annual-detail .annual-detail-change').count(),0,key+' drops visible detail heading and year-over-year note');
     assert.equal(await review.locator('#annual-detail').getAttribute('aria-labelledby'),'annual-detail-title',key+' keeps the accessible region name');
     assert.ok(await review.locator('#annual-detail-unit').evaluate(node=>node.classList.contains('sr-only')),key+' keeps the unit hint screen-reader only');
     assert.equal((await review.locator('#annual-month-title').textContent()).trim(),'月度分布',key+' monthly chart title is unified');
     if(key==='days'){
      const yearHeat=review.locator('#annual-detail .annual-year-heatmap');
      assert.ok(await yearHeat.isVisible(),'days show the full-year heatmap');
      assert.ok(await yearHeat.locator('.annual-heatmap-cell:not(.is-blank)').count()>=366,'leap year heatmap keeps every day');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-02-29"]').count(),1,'leap day is present');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-01-10"] .annual-heatmap-count').textContent(),'1件');
      assert.equal(await yearHeat.locator('.annual-heatmap-year').count(),12,'every month boundary is labeled');
      assert.equal(await yearHeat.locator('.annual-year-week-number').count(),53,'2024 shows its 53 actual week columns');
      assert.equal(await yearHeat.locator('.annual-year-week-number').first().textContent(),'01','the first week column starts at 01');
      assert.equal(await yearHeat.locator('.annual-year-week-number').last().textContent(),'53','the last week column uses the actual count');
      assert.deepEqual(
       await yearHeat.locator('.annual-year-week-number').allTextContents(),
       Array.from({length:53},(_,index)=>String(index+1).padStart(2,'0')),
       'week numbers run continuously across both bands',
      );
      assert.equal(await yearHeat.locator('.annual-year-band').nth(0).locator('.annual-year-week-number').last().textContent(),'26');
      assert.equal(await yearHeat.locator('.annual-year-band').nth(1).locator('.annual-year-week-number').first().textContent(),'27');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-02-01"]').evaluate(node=>node.classList.contains('is-month-top')),true,'a mid-week month start draws a top dashed boundary');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-02-01"]').evaluate(node=>node.classList.contains('is-month-left')),true,'a mid-week month start draws a side dashed boundary');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-03-01"]').evaluate(node=>node.classList.contains('is-month-top')),true,'a month end mid-week keeps its boundary');
      assert.equal(await yearHeat.locator('.annual-year-band').nth(1).locator('[data-heat-date="2024-07-01"]').evaluate(node=>node.classList.contains('is-month-left')),true,'the half-year band split keeps the July boundary');
      assert.equal(await yearHeat.locator('.annual-year-weeks .annual-heatmap-cell.is-month-top, .annual-year-weeks .annual-heatmap-cell.is-month-left').count()>20,true,'month boundaries follow actual calendar edges');
      const yearLegend=await yearHeat.locator('.annual-heatmap-legend').textContent();
      assert.match(yearLegend,/1 件/);
      assert.doesNotMatch(yearLegend,/2–3|4–6|7 件以上/,'legend drops fixed count buckets');
      assert.equal(await yearHeat.locator('.annual-heatmap-table').count(),0,'compact year heatmap avoids twelve detailed month tables');
      assert.equal(await yearHeat.locator('.annual-year-band').count(),2,'leap year splits into two compact bands');
      assert.equal(await yearHeat.locator('.annual-year-weekdays').first().locator('span').count(),7,'weekdays run as rows');
      assert.ok((await yearHeat.locator('.annual-year-weeks').first().evaluate(node=>getComputedStyle(node).gridAutoFlow)).includes('column'),'weeks run as columns');
      assert.equal(await yearHeat.locator('time').count(),0,'compact year layer avoids repeated per-day labels');
      assert.ok(await yearHeat.locator('.annual-heatmap-cell.is-blank').count()>0,'week grid keeps blank padding cells');
      assert.ok(await yearHeat.locator('.annual-year-weeks .annual-heatmap-count.sr-only').count()>=366,'per-day counts remain queryable');
      assert.ok(await yearHeat.evaluate(node=>node.getBoundingClientRect().height)<360,'mobile year heatmap stays compact');
      assert.ok(await yearHeat.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'mobile year heatmap has no horizontal overflow');
      assert.equal(await review.locator('#annual-detail .annual-side-hint').count(),0,'days drop the redundant right-side count');
     }
     if(key==='events'){
      const selectedTab=await review.evaluate(()=>{
       const nav=document.querySelector('.mobile-nav[data-mobile-view="annual"] [aria-current="page"]');
       const label=document.querySelector('.annual-stat[aria-pressed="true"] .annual-stat-label');
       return {navColor:getComputedStyle(nav).color, labelColor:getComputedStyle(label).color, navWeight:getComputedStyle(nav).fontWeight, labelWeight:getComputedStyle(label).fontWeight};
      });
      assert.equal(selectedTab.labelColor,selectedTab.navColor,'selected metric tab text matches the mobile nav selected tab');
      assert.equal(selectedTab.labelWeight,selectedTab.navWeight,'selected metric tab weight matches the mobile nav selected tab');
     }
     const january=review.locator('#annual-months button').first();
     await january.press('Enter');
     const detail=review.locator('#annual-month-detail');
     if(key==='days'){
      assert.equal(await detail.locator('thead th').count(),7);
      assert.equal(await detail.locator('[data-heat-date="2024-01-10"] .annual-heatmap-count').textContent(),'1件');
      await review.locator('#annual-months button').nth(1).click();
      assert.equal(await detail.locator('[data-heat-date]').count(),29);
     }else{
      const kind=key.slice(0,-1);
      const row=detail.locator('[data-annual-month-'+kind+']').first();
      await row.press('Enter');
      await review.locator('#'+kind+'-detail-dialog[open]').waitFor({timeout:5000});
      assert.equal(await review.locator('#'+kind+'-detail-title').textContent(),kind==='place'?'Park':'生日');
      await review.locator('#'+kind+'-detail-close').click();
      await review.waitForFunction(el=>el===document.activeElement,await row.elementHandle(),{timeout:3000});
      assert.equal(await january.getAttribute('aria-pressed'),'true');
      await january.click();
      assert.equal(await detail.isVisible(),false);
     }
     await stat.click();
     assert.ok(await overview.isVisible());
    }
    const categoryLabels=new Set(['生日','婚礼','餐饮','电影','话剧','脱口秀','桌游','剧本杀','现场音乐','游乐园','看展','散步']);
    await review.locator('[data-annual-stat="events"]').click();
    let bars=await readBars();
    assert.equal(bars.count,6,'mobile width shows the first six category bars');
    assert.equal(new Set(bars.labels).size,bars.count,'category bars are distinct');
    assert.ok(bars.labels.every(label=>categoryLabels.has(label)),'category bars use activity labels');
    assert.ok(bars.values.every(value=>/^\d+$/.test(value)),'category bars show numeric values');
    assert.ok(bars.size.scroll<=bars.size.client+1,'narrow category bars must not overflow horizontally');
    await review.locator('#annual-months button').first().click();
    const janEventRow=review.locator('#annual-month-detail .annual-month-row').first();
    const janTitleBox=await janEventRow.locator('[data-annual-month-event]').boundingBox();
    const janDateWidth=await janEventRow.locator('time').evaluate(node=>node.getBoundingClientRect().width);
    await review.locator('#annual-months button').nth(11).click();
    const decEventRow=review.locator('#annual-month-detail .annual-month-row').first();
    const decTitleBox=await decEventRow.locator('[data-annual-month-event]').boundingBox();
    const decDateWidth=await decEventRow.locator('time').evaluate(node=>node.getBoundingClientRect().width);
    assert.ok(Math.abs(janTitleBox.x-decTitleBox.x)<0.5,'short and long dates keep event titles at the same start');
    assert.ok(Math.abs(janDateWidth-decDateWidth)<0.5,'event date column keeps a uniform width');
    await review.locator('#annual-months button').nth(11).click();
    const restCategories=review.locator('#annual-detail .annual-bar-more');
    assert.ok(await restCategories.isVisible(),'truncated categories keep a concise data list');
    assert.equal((await review.locator('#annual-detail .annual-side-module h4').first().textContent()).trim(),'类别排行','category ranking uses the concise heading');
    assert.equal(await restCategories.locator('.annual-bar-more-item').count(),6,'truncated categories keep all remaining entries');
    const restItems=await restCategories.locator('.annual-bar-more-item').evaluateAll(nodes=>nodes.map(node=>({
     text:node.innerText.trim(),
     title:node.getAttribute('title')||'',
     aria:node.getAttribute('aria-label')||'',
     icon:node.querySelector('use')?.getAttribute('href')||'',
    })));
    assert.ok(restItems.every(item=>/^\d+$/.test(item.text)),'remaining categories show only their numeric count');
    assert.ok(restItems.every(item=>item.title===item.aria&&/\d+$/.test(item.title)&&/[^\d]/.test(item.title)),'remaining category names stay in the hint and accessible name');
    assert.ok(restItems.every(item=>item.icon.startsWith('#icon-activity-')),'remaining categories keep their activity icons');
    assert.doesNotMatch(await restCategories.textContent(),/其余/,'truncated categories drop the redundant lead-in');
    const eventsModuleText=await review.locator('#annual-detail .annual-side-module').first().textContent();
    const eventsAccessibleText=eventsModuleText+' '+restItems.map(item=>item.aria).join(' ');
    assert.ok([...categoryLabels].every(label=>eventsAccessibleText.includes(label)),'all category names remain represented in visible labels or hints');
    const performance=review.locator('#annual-detail .annual-performance-panel');
    assert.ok(await performance.isVisible(),'events show an independent performance panel');
    assert.equal(await performance.locator('h4').textContent(),'演出活动');
    assert.deepEqual(await performance.locator('.annual-performance-item time').allTextContents(),['5月10日','6月10日','9月10日']);
    assert.deepEqual(await performance.locator('.annual-performance-title').allTextContents(),['话剧','脱口秀','演唱会']);
    assert.equal(await performance.locator('.annual-performance-meta').count(),0,'performance rows drop visible type and reason text');
    assert.deepEqual(await performance.locator('.annual-performance-title').evaluateAll(nodes=>nodes.map(node=>node.dataset.performanceCategory)),['话剧','脱口秀','现场音乐'],'performance categories use existing activity labels');
    assert.deepEqual(await performance.locator('.annual-performance-title use').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href'))),['#icon-activity-drama','#icon-activity-talk','#icon-activity-music'],'category icons distinguish performance kinds');
    assert.ok((await performance.locator('.annual-performance-title').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')))).every(label=>/5月10日|6月10日|9月10日/.test(label)&&/话剧|脱口秀|现场音乐/.test(label)&&/查看事件详情/.test(label)),'performance titles keep accessible date, category and action');
    const performanceTitle=performance.locator('.annual-performance-title').first();
    await performanceTitle.click();
    await review.waitForSelector('#event-detail-dialog[open]');
    assert.equal(await review.locator('#event-detail-title').textContent(),'话剧');
    await review.locator('#event-detail-close').click();
    await review.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    assert.ok(await performanceTitle.evaluate(node=>node===document.activeElement),'performance title regains focus after closing the event dialog');

    await review.locator('[data-annual-stat="days"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'day view reuses the shared monthly chart instead of a duplicate');
    assert.equal(await review.locator('#annual-detail .annual-week-bar').count(),0,'weekday bars are replaced by the full-year heatmap');
    assert.ok(await review.locator('#annual-detail .annual-year-heatmap').isVisible(),'day view shows the full-year heatmap');
    assert.ok(await review.locator('#annual-detail .annual-year-heatmap .annual-heatmap-cell:not(.is-blank)').count()>=366,'day view keeps every date of the leap year');
    assert.equal(await review.locator('#annual-detail .annual-year-heatmap [data-heat-date="2024-02-29"]').count(),1,'day view includes the leap day');
    assert.equal(await review.locator('#annual-months .annual-month-bar').count(),12,'shared monthly chart keeps twelve months on a narrow screen');

    await review.locator('[data-annual-stat="partners"]').click();
    bars=await readBars();
    assert.equal(bars.count,5,'narrow screen shows the first five partner bars');
    assert.ok(bars.values.every(value=>/^\d+$/.test(value)),'partner bars show numeric values');

    await review.locator('[data-annual-stat="places"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'places keep no chart on a narrow screen');
    assert.equal(await review.locator('#annual-detail .annual-detail-row').count(),0,'places no longer repeat the annual top rows');
    assert.equal(await review.locator('#annual-top-places .annual-row .annual-name').first().evaluate(node=>getComputedStyle(node).fontWeight),'600','top-place ranking keeps its own weight');
    const firstRecord=review.locator('#annual-detail .annual-first-places');
    assert.ok(await firstRecord.isVisible(),'places show the first-record list inline');
    assert.match(await review.locator('#annual-detail #annual-new').textContent(),/^首次记录 \d+ 个$/,'first-record heading drops the percentage');
    assert.ok(await firstRecord.locator('[data-annual-new-place]').count()>0,'first-record list keeps place rows');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>getComputedStyle(node).fontWeight),'400','first-record place names use normal body weight');
    assert.equal(await firstRecord.locator('.place-meta').count(),0,'first-record rows keep only place names');
    assert.equal(await firstRecord.evaluate(node=>Boolean(node.closest('.annual-module'))),false,'first-record list has one frame without nesting');
    assert.equal(await review.locator('#annual-revisits').count(),0);
    assert.equal(await review.locator('[data-annual-map-panel="global"]').count(),0,'pure domestic year keeps no empty global footprint card');
    assert.equal(await review.locator('#annual-global-map').count(),0);
    const mapCards=await review.locator('#annual-maps .annual-map-panel').evaluateAll(nodes=>nodes.map(node=>({
     panel:node.dataset.annualMapPanel, visible:node.checkVisibility(),
     border:parseFloat(getComputedStyle(node).borderTopWidth), client:node.clientWidth, scroll:node.scrollWidth,
    })));
    assert.deepEqual(mapCards.map(card=>card.panel),['china','shanghai'],'places show national and shanghai maps as two cards');
    assert.ok(mapCards.every(card=>card.visible&&card.border>0&&card.scroll<=card.client+1),'both map cards stay visible framed boxes');
    const nationalCanvas=review.locator('#annual-map');
    const nationalCheck=await nationalCanvas.evaluate(node=>{
     const rect=node.getBoundingClientRect();
     const info=node._annualInfo||node._footprintInfo;
     const labels=(info?.labels||[]).map(label=>({name:label.name,secondLine:label.secondLine,box:label.box}));
     const overlaps=labels.some((a,index)=>labels.slice(index+1).some(b=>
      a.box.left<b.box.right&&a.box.right>b.box.left&&a.box.top<b.box.bottom&&a.box.bottom>b.box.top));
     return {
      cssWidth:rect.width,cssHeight:rect.height,width:node.width,height:node.height,
      logicalWidth:node._logicalWidth,logicalHeight:node._logicalHeight,
      labels,overlaps,
      inside:labels.every(({box})=>box.left>=0&&box.top>=0&&box.right<=info.width&&box.bottom<=info.height),
     };
    });
    assert.ok(Math.abs(nationalCheck.cssWidth-nationalCheck.cssHeight)<1,'national map frame stays 1:1');
    assert.equal(nationalCheck.width,nationalCheck.height,'national canvas backing stays square');
    assert.equal(nationalCheck.logicalWidth,nationalCheck.logicalHeight,'national map projection uses a square logical frame');
    assert.ok(nationalCheck.labels.some(label=>label.name==='嘉兴'&&label.secondLine==='1–12月 · 12 天'),'national map keeps PNG city months and days');
    assert.ok(nationalCheck.labels.every(label=>label.secondLine&&/[月天]/.test(label.secondLine)),'national map adds month and day labels without fabricating missing data');
    assert.ok(nationalCheck.inside&&!nationalCheck.overlaps,'national map labels stay inside the frame without overlapping');
    const nationalTooltip=await nationalCanvas.evaluate(node=>{
     const marker=node._annualInfo?.markers?.find(item=>item.name==='嘉兴');
     if(!marker)return {visible:false,text:''};
     const rect=node.getBoundingClientRect();
     const x=rect.left+(node.clientLeft||0)+marker.x*node.clientWidth/(node._logicalWidth||node.width);
     const y=rect.top+(node.clientTop||0)+marker.y*node.clientHeight/(node._logicalHeight||node.height);
     node.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,pointerType:'mouse',bubbles:true}));
     const tip=document.querySelector('#annual-map-tooltip');
     const result={visible:Boolean(tip&&!tip.hidden),text:tip?.textContent||''};
     node.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse',bubbles:true}));
     return result;
    });
    assert.ok(nationalTooltip.visible&&/嘉兴/.test(nationalTooltip.text)&&/月/.test(nationalTooltip.text),'national tooltip hit-tests the resized projection');
    const shanghaiPanel=review.locator('[data-annual-map-panel="shanghai"]');
    const shanghaiSwitch=shanghaiPanel.locator('.annual-map-switch');
    assert.equal(await review.locator('.annual-map-switch').count(),1,'only Shanghai carries the citywide/core switch');
    assert.deepEqual(await shanghaiSwitch.locator('button').allTextContents(),['全市','核心']);
    assert.deepEqual(
     await shanghaiSwitch.locator('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-pressed'))),
     ['true','false'],
     'Shanghai starts on citywide',
    );
    const shanghaiCanvas=shanghaiPanel.locator('#annual-shanghai-map');
    assert.equal(await shanghaiPanel.locator('canvas').count(),1,'Shanghai renders a single canvas without a placeholder');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'city');
    assert.equal(await shanghaiCanvas.evaluate(node=>node.width===node.height&&node.width>=552),true,'citywide map stays square with high-DPI backing');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['崇明','聚合'],'city view keeps only Chongming and aggregate');
    assert.equal(await shanghaiPanel.locator('#annual-include-chongming').isChecked(),true);
    assert.equal(await shanghaiPanel.locator('#annual-inner-ring').count(),0,'city view drops the ineffective inner-ring option');
    const cityToggleBoxes=await shanghaiPanel.locator('.annual-map-toggle').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {text:node.textContent.trim(),left:box.left,right:box.right};
    }));
    assert.ok(cityToggleBoxes[0].left<cityToggleBoxes[1].left,'Chongming sits left and aggregate sits right in the city view');
    await shanghaiSwitch.locator('[data-shanghai-map-view="center"]').tap();
    assert.deepEqual(
     await shanghaiSwitch.locator('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-pressed'))),
     ['false','true'],
     'touch switches Shanghai to the core view',
    );
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center');
    assert.equal(await shanghaiPanel.locator('canvas').count(),1,'switching keeps a single valid Shanghai map');
    assert.equal(await shanghaiCanvas.evaluate(node=>node.width===node.height),true,'core map keeps the square inner-ring frame');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['内环','聚合'],'core view swaps inner-ring into the left slot and keeps aggregate on the right');
    assert.equal(await shanghaiPanel.locator('#annual-include-chongming').count(),0);
    const centerToggleBoxes=await shanghaiPanel.locator('.annual-map-toggle').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {text:node.textContent.trim(),left:box.left,right:box.right};
    }));
    assert.ok(Math.abs(centerToggleBoxes[0].left-cityToggleBoxes[0].left)<1,'inner-ring occupies Chongming\'s left slot in the core view');
    assert.ok(centerToggleBoxes[0].left<centerToggleBoxes[1].left,'inner-ring sits left and aggregate sits right in the core view');
    const coreBeforeToggle=await shanghaiCanvas.evaluate(node=>({png:node.toDataURL(),markers:node._annualMarkers?.length||0}));
    await shanghaiPanel.locator('#annual-inner-ring').click();
    const coreAfterToggle=await shanghaiCanvas.evaluate(node=>({png:node.toDataURL(),markers:node._annualMarkers?.length||0}));
    assert.notEqual(coreAfterToggle.png,coreBeforeToggle.png,'inner-ring option redraws the core map');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center','inner-ring toggle keeps the core view');
    assert.equal(coreAfterToggle.markers,coreBeforeToggle.markers,'inner-ring toggle keeps core markers in sync');
    await shanghaiSwitch.locator('[data-shanghai-map-view="center"]').focus();
    await review.keyboard.press('ArrowLeft');
    assert.deepEqual(
     await shanghaiSwitch.locator('button').evaluateAll(nodes=>nodes.map(node=>[node.textContent,node.getAttribute('aria-pressed'),node===document.activeElement])),
     [['全市','true',true],['核心','false',false]],
     'keyboard arrows switch back to citywide and keep focus on the control',
    );
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'city');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['崇明','聚合']);
    assert.equal(await shanghaiPanel.locator('#annual-include-chongming').isChecked(),true,'returning to citywide restores its option state');
    assert.equal(await shanghaiPanel.locator('#annual-inner-ring').count(),0,'returning to citywide drops the core-only inner-ring option');
    await shanghaiSwitch.locator('[data-shanghai-map-view="center"]').click();
    assert.equal(await shanghaiPanel.locator('#annual-inner-ring').isChecked(),true,'returning to core keeps its inner-ring state');
    await review.locator('#annual-aggregate-shanghai').click();
    assert.equal(await shanghaiPanel.locator('canvas').count(),1,'map redraw keeps exactly one Shanghai canvas');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center','map redraw preserves the selected Shanghai view');
    await review.locator('#annual-aggregate-shanghai').click();
    await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const panel=dialog.querySelector('.annual-map-panel[data-annual-map-panel="china"]');
     if(panel){
      const dialogRect=dialog.getBoundingClientRect();
      const header=dialog.querySelector('.report-page-heading')?.getBoundingClientRect();
      const stats=dialog.querySelector('.annual-stats')?.getBoundingClientRect();
      const reference=Math.max(header?.bottom??dialogRect.top,stats?.bottom??dialogRect.top)-dialogRect.top-10;
      const top=panel.getBoundingClientRect().top-dialogRect.top+dialog.scrollTop;
      dialog.scrollTop=Math.max(0,top-reference);
     }
    });
    const readPersisted=()=>review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const detail=dialog.querySelector('#annual-detail');
     const anchor=dialog.querySelector('.annual-map-panel[data-annual-map-panel="china"]');
     return {
      year:dialog.dataset.year,
      metric:detail?.dataset.metric||'',
      pressed:dialog.querySelector('[data-annual-stat="places"]')?.getAttribute('aria-pressed')||'',
      scrollTop:dialog.scrollTop,
      anchorTop:anchor?anchor.getBoundingClientRect().top-dialog.getBoundingClientRect().top:null,
      hasMap:Boolean(dialog.querySelector('#annual-map')),
     };
    });
    const persistedBefore=await readPersisted();
    assert.ok(persistedBefore.scrollTop>0,'scrolled places page starts below the top');
    await review.locator('#annual-aggregate-shanghai').evaluate(node=>node.click());
    const scrollAfterRedraw=await review.evaluate(()=>document.querySelector('#annual-review').scrollTop);
    assert.ok(Math.abs(scrollAfterRedraw-persistedBefore.scrollTop)<1,'map redraw keeps the review scroll position');
    await review.locator('#annual-aggregate-shanghai').evaluate(node=>node.click());
    await review.locator('#annual-prev').click();
    await review.waitForFunction(()=>document.querySelector('#annual-review').dataset.year==='2022');
    const persistedPrev=await readPersisted();
    assert.equal(persistedPrev.metric,'places','year button keeps the places detail');
    assert.equal(persistedPrev.pressed,'true','year button keeps the places tab selected');
    assert.ok(persistedPrev.scrollTop>0,'year button keeps the scroll position');
    assert.ok(persistedPrev.hasMap,'maps stay ready after switching year');
    if(persistedBefore.anchorTop!=null&&persistedPrev.anchorTop!=null)
     assert.ok(Math.abs(persistedBefore.anchorTop-persistedPrev.anchorTop)<5,'switching year keeps the map module offset');
    await review.locator('#annual-year-select').selectOption('2024');
    await review.waitForFunction(()=>document.querySelector('#annual-review').dataset.year==='2024');
    const persistedBack=await readPersisted();
    assert.equal(persistedBack.metric,'places','selecting a year keeps the places detail');
    assert.equal(persistedBack.pressed,'true','selecting a year keeps the places tab selected');
    assert.ok(persistedBack.scrollTop>0,'selecting a year keeps the scroll position');
    if(persistedBefore.anchorTop!=null&&persistedBack.anchorTop!=null)
     assert.ok(Math.abs(persistedBefore.anchorTop-persistedBack.anchorTop)<5,'switching back keeps the map module offset');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center','switching year keeps the selected Shanghai view');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['内环','聚合'],'core view stays scoped after switching year');
    await shanghaiSwitch.locator('[data-shanghai-map-view="city"]').evaluate(node=>node.click());
    await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const panel=dialog.querySelector('[data-annual-map-panel="shanghai"]');
     const dialogRect=dialog.getBoundingClientRect();
     const header=dialog.querySelector('.report-page-heading')?.getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats')?.getBoundingClientRect();
     const reference=Math.max(header?.bottom??dialogRect.top,stats?.bottom??dialogRect.top)-dialogRect.top-10;
     const top=panel.getBoundingClientRect().top-dialogRect.top+dialog.scrollTop;
     dialog.scrollTop=Math.max(0,top-reference);
    });
    const scrollState=()=>review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const panel=dialog.querySelector('[data-annual-map-panel="shanghai"]');
     return {scrollTop:dialog.scrollTop,anchorTop:panel.getBoundingClientRect().top-dialog.getBoundingClientRect().top};
    });
    const beforeChongming=await scrollState();
    assert.ok(beforeChongming.scrollTop>0,'Shanghai panel starts scrolled into view');
    await review.locator('#annual-include-chongming').evaluate(node=>node.click());
    const afterChongming=await scrollState();
    assert.ok(Math.abs(afterChongming.scrollTop-beforeChongming.scrollTop)<2,'Chongming redraw keeps the review scroll position');
    if(beforeChongming.anchorTop!=null&&afterChongming.anchorTop!=null)
     assert.ok(Math.abs(beforeChongming.anchorTop-afterChongming.anchorTop)<5,'Chongming redraw keeps the Shanghai panel offset');
    await review.locator('#annual-include-chongming').evaluate(node=>node.click());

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
    await review.waitForFunction(()=>{
     const canvas=document.querySelector('#annual-map');
     if(!canvas||!canvas._annualInfo)return false;
     const box=canvas.getBoundingClientRect();
     return box.width>0&&Math.abs(box.width-box.height)<1&&Math.abs(canvas.width-canvas.height)<1;
    },null,{timeout:10000});
    const desktopNational=await review.locator('#annual-map').evaluate(node=>{
     const rect=node.getBoundingClientRect();
     return {
      cssWidth:rect.width,cssHeight:rect.height,width:node.width,height:node.height,
      labels:node._annualInfo?.labels?.map(label=>({name:label.name,secondLine:label.secondLine}))||[],
     };
    });
    assert.ok(Math.abs(desktopNational.cssWidth-desktopNational.cssHeight)<1,'desktop national map stays 1:1');
    assert.equal(desktopNational.width,desktopNational.height,'desktop national canvas backing stays square');
    assert.ok(desktopNational.cssWidth>nationalCheck.cssWidth,'desktop national map grows with its container');
    assert.ok(desktopNational.labels.some(label=>label.name==='嘉兴'&&label.secondLine==='1–12月 · 12 天'),'desktop national map keeps month/day labels after resize');
    const desktopHeaderCheck=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const select=document.querySelector('#annual-year-select').getBoundingClientRect();
     return {headerCenter:(header.left+header.right)/2, selectCenter:(select.left+select.right)/2, closeDisplay:getComputedStyle(document.querySelector('#annual-close')).display};
    });
    assert.ok(Math.abs(desktopHeaderCheck.headerCenter-desktopHeaderCheck.selectCenter)<1.5,'desktop year selector is centered in the title bar');
    assert.notEqual(desktopHeaderCheck.closeDisplay,'none','desktop review keeps the close button');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=320;});
    const stickyDesktop=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats').getBoundingClientRect();
     const headerZ=Number(getComputedStyle(dialog.querySelector('.annual-head')).zIndex)||Number(getComputedStyle(dialog.querySelector('.report-page-heading')).zIndex)||0;
     return {scrollTop:dialog.scrollTop, headerBottom:header.bottom, statsTop:stats.top, headerZ, statsZ:Number(getComputedStyle(dialog.querySelector('.annual-stats')).zIndex)};
    });
    assert.ok(stickyDesktop.scrollTop>0,'desktop review scrolls inside the dialog');
    assert.ok(Math.abs(stickyDesktop.statsTop-stickyDesktop.headerBottom)<2,'four tabs stick under the desktop title bar');
    assert.ok(stickyDesktop.statsZ<stickyDesktop.headerZ,'desktop sticky tabs stay below the header');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=0;});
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
    const narrowHeaderCheck=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const select=document.querySelector('#annual-year-select').getBoundingClientRect();
     const display=document.querySelector('#annual-title-display');
     return {headerCenter:(header.left+header.right)/2, selectCenter:(select.left+select.right)/2, closeDisplay:getComputedStyle(document.querySelector('#annual-close')).display, selectOpacity:getComputedStyle(document.querySelector('#annual-year-select')).opacity, displayText:display.textContent};
    });
    assert.ok(Math.abs(narrowHeaderCheck.headerCenter-narrowHeaderCheck.selectCenter)<1.5,'320px year selector stays centered in the title bar');
    assert.equal(narrowHeaderCheck.closeDisplay,'none','320px review hides the close button');
    assert.equal(narrowHeaderCheck.selectOpacity,'0','320px title hides the native select appearance');
    assert.match(narrowHeaderCheck.displayText,/年度回顾/,'320px static year title stays readable');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await overview.isVisible());
    assert.ok(await overview.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'overview fits at 320px');
    assert.ok(await review.locator('#annual-peak').isVisible(),'overview title returns with the overview');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=220;});
    const stickyNarrow=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats').getBoundingClientRect();
     return {scrollTop:dialog.scrollTop, headerBottom:header.bottom, statsTop:stats.top, headerZ:Number(getComputedStyle(dialog.querySelector('.report-page-heading')).zIndex), statsZ:Number(getComputedStyle(dialog.querySelector('.annual-stats')).zIndex)};
    });
    assert.ok(stickyNarrow.scrollTop>0,'320px review scrolls inside the dialog');
    assert.ok(Math.abs(stickyNarrow.statsTop-stickyNarrow.headerBottom)<2,'320px tabs stick under the title bar');
    assert.ok(stickyNarrow.statsZ<stickyNarrow.headerZ,'320px sticky tabs stay below the header');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=0;});
    await review.locator('[data-annual-stat="days"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'the narrowest day view reuses the shared monthly chart');
    const narrowYearHeat=review.locator('#annual-detail .annual-year-heatmap');
    assert.ok(await narrowYearHeat.isVisible(),'320px day view keeps the full-year heatmap');
    assert.ok(await narrowYearHeat.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'full-year heatmap fits at 320px');
    assert.ok(await narrowYearHeat.locator('.annual-heatmap-cell:not(.is-blank)').count()>=366,'320px year heatmap keeps every date');
    assert.equal(await narrowYearHeat.locator('.annual-heatmap-table').count(),0,'320px year heatmap stays compact without month tables');
    assert.ok(await narrowYearHeat.evaluate(node=>node.getBoundingClientRect().height)<320,'320px year heatmap stays compact');
    const narrowWeeks=await narrowYearHeat.locator('.annual-year-week-number').evaluateAll(nodes=>nodes.map(node=>{
     const rect=node.getBoundingClientRect();
     return {text:node.textContent,visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top};
    }));
    assert.equal(narrowWeeks.length,53,'320px keeps all actual week columns');
    assert.ok(narrowWeeks.filter(week=>week.visible).length<53,'320px shows week labels every other column');
    assert.equal(narrowWeeks[0].visible&&narrowWeeks[narrowWeeks.length-1].visible,true,'first and last week labels stay readable at 320px');
    const visibleNarrowWeeks=narrowWeeks.filter(week=>week.visible);
    for(let index=1;index<visibleNarrowWeeks.length;index++){
     if(Math.abs(visibleNarrowWeeks[index].top-visibleNarrowWeeks[index-1].top)<2)
      assert.ok(visibleNarrowWeeks[index].left>=visibleNarrowWeeks[index-1].right-1,'320px visible week labels do not overlap');
    }
    const narrowMonthCenters=await narrowYearHeat.evaluate(panel=>{
     return [...panel.querySelectorAll('.annual-year-band')].flatMap(band=>{
      const bandBox=band.getBoundingClientRect();
      const cells=[...band.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
      return [...band.querySelectorAll('.annual-year-month')].map(label=>{
       const text=label.textContent.trim();
       const month=Number(text.match(/(\d+)月$/)?.[1]||0);
       const monthCells=cells.filter(cell=>Number(cell.dataset.heatDate.slice(5,7))===month);
       const left=Math.min(...monthCells.map(cell=>cell.getBoundingClientRect().left));
       const right=Math.max(...monthCells.map(cell=>cell.getBoundingClientRect().right));
       const rect=label.getBoundingClientRect();
       return {
        text,center:(rect.left+rect.right)/2,expected:(left+right)/2,left:rect.left,right:rect.right,top:rect.top,
        within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1,
       };
      });
     });
    });
    assert.equal(narrowMonthCenters.length,12,'320px keeps twelve month labels');
    assert.ok(narrowMonthCenters.every(item=>Math.abs(item.center-item.expected)<1.5&&item.within),'320px month labels center over actual spans');
    for(let index=1;index<narrowMonthCenters.length;index++){
     if(Math.abs(narrowMonthCenters[index].top-narrowMonthCenters[index-1].top)<2)
      assert.ok(narrowMonthCenters[index].left>=narrowMonthCenters[index-1].right-1,'320px month labels do not overlap');
    }
    assert.equal((await review.locator('#annual-month-title').textContent()).trim(),'月度分布','320px monthly title stays unified');
    const months=review.locator('#annual-months');
    assert.deepEqual(await months.locator('button strong').allTextContents(),Array(12).fill('1'),'one active day in each synthetic month');
    assert.ok(await months.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'all twelve months fit at 320px');
    await months.locator('button').first().click();
    assert.ok(await review.locator('#annual-month-detail .annual-heatmap-panel').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'calendar fits at 320px');
    assert.equal(await review.locator('#annual-detail .annual-week-bar').count(),0,'weekday bars stay removed at 320px');
    await review.locator('[data-annual-stat="events"]').click();
    const detailModules=await review.locator('#annual-detail .annual-module').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {id:node.id, visible:node.checkVisibility(), border:parseFloat(getComputedStyle(node).borderTopWidth), width:box.width, client:node.clientWidth, scroll:node.scrollWidth};
    }));
    assert.equal(detailModules.length,3,'320px events view frames monthly distribution, ranking and performance separately');
    assert.equal(detailModules[0].id,'annual-summary','320px frames the monthly distribution');
    assert.ok(detailModules.every(module=>module.visible&&module.border>0&&module.width>0&&module.scroll<=module.client+1),'framed detail modules fit at 320px');
    const compactDetail=await review.locator('#annual-detail .annual-detail-body').evaluate(body=>{
     const columns=getComputedStyle(body).gridTemplateColumns;
     return {tracks:columns==='none'?1:columns.trim().split(/\s+/).length, overflow:body.scrollWidth>body.clientWidth+1};
    });
    assert.equal(compactDetail.tracks,1,'320px detail cards fall back to a single column');
    assert.equal(compactDetail.overflow,false,'320px detail cards do not overflow horizontally');
    const narrowBars=await readBars();
    assert.equal(narrowBars.count,5,'320px shows five category bars without squeezing');
    assert.ok(narrowBars.size.scroll<=narrowBars.size.client+1,'320px category bars do not overflow');
    const narrowRest=review.locator('#annual-detail .annual-bar-more');
    assert.doesNotMatch(await narrowRest.textContent(),/其余/,'320px drops the remaining-category lead-in');
    const narrowRestItems=await narrowRest.locator('.annual-bar-more-item').evaluateAll(nodes=>nodes.map(node=>({
     text:node.innerText.trim(),
     title:node.getAttribute('title')||'',
     icon:Boolean(node.querySelector('use')),
    })));
    assert.equal(narrowRestItems.length,7,'320px keeps the remaining category data');
    assert.ok(narrowRestItems.every(item=>/^\d+$/.test(item.text)&&item.title.includes(' ')&&item.icon),'320px keeps compact icon-and-count entries with full names in hints');
    assert.ok(await review.locator('#annual-detail .annual-performance-panel').isVisible(),'320px keeps the performance panel');
    assert.equal(await review.locator('#annual-detail .annual-detail-head, #annual-detail .annual-detail-change').count(),0,'320px drops visible detail heading and year-over-year note');
    assert.equal(await review.locator('#annual-detail').getAttribute('aria-labelledby'),'annual-detail-title','320px keeps the accessible detail name');
    assert.equal(await review.locator('#annual-detail-title').textContent(),'事件详情');
    assert.equal(await review.locator('#annual-detail-unit').textContent(),'单位：件');
    assert.ok(await review.locator('#annual-detail-unit').evaluate(node=>node.classList.contains('sr-only')),'320px keeps the unit hint screen-reader only');
    assert.equal(await review.locator('#annual-detail').evaluate(node=>/比(?:上年|上年同期)(?:多|少)|与上年(?:同期)?持平/.test(node.innerText)),false,'320px keeps no year-over-year copy');
    assert.equal(await review.locator('#annual-detail .annual-bar').first().evaluate(node=>parseFloat(getComputedStyle(node).borderTopWidth)),0,'ranking entries are not individually framed');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await overview.isVisible());
    assert.ok(await overview.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'overview cards fit at 320px');
    assert.ok(await review.locator('#annual-overview-table').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'monthly overview table fits at 320px');
    await review.emulateMedia({colorScheme:'dark'});
    await review.waitForFunction(()=>document.body.dataset.colorMode==='night',null,{timeout:5000});
    const darkOverview=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const value=document.querySelector('.annual-overview-num.is-peak .annual-overview-value');
     const bar=document.querySelector('.annual-overview-bar');
     const rgb=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number);
     const dialogBg=rgb(getComputedStyle(dialog).backgroundColor);
     const valueInk=rgb(getComputedStyle(value).color);
     const barBg=getComputedStyle(bar).backgroundColor;
     return {darkBg:dialogBg.reduce((a,b)=>a+b,0)<160, lightInk:valueInk.reduce((a,b)=>a+b,0)>420, barVisible:barBg!=='rgba(0, 0, 0, 0)'&&barBg!=='transparent'};
    });
    assert.ok(darkOverview.darkBg&&darkOverview.lightInk&&darkOverview.barVisible,'dark overview keeps canvas, numbers and bars readable');
    const darkMetrics=await review.evaluate(()=>{
     const resolve=value=>{
      const probe=document.createElement('span');
      probe.style.color=value;
      document.body.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
     };
     const rgb=color=>(color.match(/\d+(?:\.\d+)?/g)||[]).slice(0,3).map(Number);
     const luminance=color=>{
      const [r,g,b]=rgb(color).map(value=>{
       const channel=value/255;
       return channel<=0.03928?channel/12.92:((channel+0.055)/1.055)**2.4;
      });
      return 0.2126*r+0.7152*g+0.0722*b;
     };
     const contrast=(a,b)=>{
      const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
      return (values[0]+0.05)/(values[1]+0.05);
     };
     const surface=resolve('var(--surface, #161b18)');
     return ['events','days','places','partners'].map(name=>{
      const stat=document.querySelector('.annual-stat[data-annual-stat="'+name+'"]');
      const primary=resolve('var(--metric-'+name+')');
      const tab=getComputedStyle(stat.querySelector('b')).color;
      return {
       name,primary,tab,
       glyph:getComputedStyle(stat.querySelector('.annual-stat-glyph')).color,
       contrast:contrast(tab,surface),
      };
     });
    });
    assert.equal(new Set(darkMetrics.map(item=>item.primary)).size,4,'dark theme keeps four distinct metric hues');
    for(const item of darkMetrics){
     assert.equal(item.tab,item.primary,item.name+' dark tab number uses its primary colour');
     assert.equal(item.glyph,item.primary,item.name+' dark tab glyph follows the metric colour');
     assert.ok(item.contrast>=4.5,item.name+' dark tab number keeps readable contrast');
    }
    await review.locator('#annual-year-select').selectOption('range');
    await review.locator('#annual-range-from').fill('2023-12-31');
    await review.locator('#annual-range-to').fill('2024-01-31');
    await review.locator('#annual-range-to').dispatchEvent('change');
    await review.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===2);
    const crossYear=await review.evaluate(()=>{
     const rows=[...document.querySelectorAll('#annual-overview-table tbody tr')];
     const cells=row=>[...row.querySelectorAll('.annual-overview-num')];
     return {
      labels:rows.map(row=>row.querySelector('th').innerText.replace(/\s+/g,' ').trim()),
      zeroClean:cells(rows[0]).every(cell=>cell.classList.contains('is-zero')&&!cell.querySelector('.annual-overview-bar')&&!cell.classList.contains('is-peak')),
      activeBars:cells(rows[1]).every(cell=>cell.querySelector('.annual-overview-bar')&&cell.classList.contains('is-peak')),
     };
    });
    assert.deepEqual(crossYear.labels,['2023年 12月','2024年 1月'],'cross-year overview labels both years');
    assert.ok(crossYear.zeroClean&&crossYear.activeBars,'cross-year overview keeps zero months clean and nonzero peaks visible');
    await review.locator('#annual-year-select').selectOption('2026');
    await review.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===12&&document.querySelector('#annual-overview-table tbody tr th')?.innerText.includes('1月'));
    const emptyOverview=await review.evaluate(()=>{
     const table=document.querySelector('#annual-overview-table');
     const nums=[...table.querySelectorAll('.annual-overview-num')];
     return {allZero:nums.every(cell=>cell.classList.contains('is-zero')), bars:table.querySelectorAll('.annual-overview-bar').length, peaks:table.querySelectorAll('.is-peak').length, note:document.querySelector('#annual-peak')?.innerText.trim()||''};
    });
    assert.ok(emptyOverview.allZero&&emptyOverview.bars===0&&emptyOverview.peaks===0,'empty and future months draw no bars or peaks');
    assert.match(emptyOverview.note,/暂无记录/,'empty year keeps a readable overview note');
    await review.locator('[data-annual-stat="days"]').click();
    await review.waitForFunction(()=>document.querySelector('#annual-detail .annual-year-heatmap'));
    const currentHeat=await review.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
     const today=new Date();
     const key=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
     const todayCell=cells.find(cell=>cell.dataset.heatDate===key);
     return {
      today:key, todayFound:Boolean(todayCell), todayFuture:todayCell?.classList.contains('is-future')||false,
      future:panel.querySelectorAll('.annual-heatmap-cell.is-future').length,
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
     };
    });
    assert.ok(currentHeat.todayFound&&!currentHeat.todayFuture,'today stays a normal in-range day');
    assert.match(currentHeat.legend,/未来/,'full-year heatmap legend explains future days');
    if(currentHeat.future) assert.ok(currentHeat.future>0,'days after today stay marked in the current year');
    await review.locator('[data-annual-stat="days"]').click();
    assert.ok(await overview.isVisible());
    // Mobile back closes a child dialog first, then the independent review
    // page; the bottom navigation also leaves without mask or scroll lock.
    await review.locator('#annual-year-select').selectOption('2024');
    await review.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='12',null,{timeout:15000});
    await review.locator('[data-annual-stat="events"]').click();
    await review.locator('#annual-months button').first().click();
    const backEvent=review.locator('#annual-month-detail [data-annual-month-event]').first();
    await backEvent.click();
    await review.waitForSelector('#event-detail-dialog[open]');
    await review.evaluate(()=>history.back());
    await review.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open,null,{timeout:5000});
    assert.equal(await review.locator('#annual-review').evaluate(dialog=>dialog.open),true,'browser back closes the child dialog before the review');
    assert.equal(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'review keeps its history entry after closing a child');
    await review.evaluate(()=>history.back());
    await review.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
    await review.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
    assert.equal(await review.locator('dialog[open]').count(),0,'leaving the review closes every dialog');
    assert.notEqual(await review.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','leaving the review does not lock page scroll');
    assert.notEqual(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'review history entry is consumed by back');
    await review.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"]').click();
    await review.locator('#annual-body .annual-stats').waitFor();
    assert.equal(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'reopened review pushes history again');
    const reopenedFocus=await review.evaluate(()=>({id:document.activeElement?.id||'',selectFocused:document.activeElement===document.querySelector('#annual-year-select')}));
    assert.ok(reopenedFocus.id==='annual-title-choice'||reopenedFocus.id==='annual-review','reopened review lands focus on a non-interactive title container or the dialog');
    assert.equal(reopenedFocus.selectFocused,false,'reopened review does not auto-focus the year select');
    await review.locator('.mobile-nav[data-mobile-view="annual"] [data-mobile-target="home"]').click();
    await review.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
    await review.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
    assert.equal(await review.locator('dialog[open]').count(),0,'navigation leave closes the review');
    assert.notEqual(await review.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','navigation leave restores page scroll');
   } finally {
    await review.close();
   }
  }

  // --- Annual heat scale extremes, month boundaries, overview gradient and
  // long monthly titles (390px and 320px) ---
  {
   const pad=value=>String(value).padStart(2,'0');
   const rgb=color=>(color.match(/\d+(?:\.\d+)?/g)||[]).slice(0,3).map(Number);
   const luminance=color=>{
    const [r,g,b]=rgb(color).map(value=>{
     const channel=value/255;
     return channel<=0.03928?channel/12.92:((channel+0.055)/1.055)**2.4;
    });
    return 0.2126*r+0.7152*g+0.0722*b;
   };
   const contrast=(a,b)=>{
    const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
    return (values[0]+0.05)/(values[1]+0.05);
   };
   const extraEvent=(id,day,title)=>{
    const y=Number(day.slice(0,4)),m=Number(day.slice(4,6)),d=Number(day.slice(6,8));
    const next=new Date(Date.UTC(y,m-1,d+1));
    return ['BEGIN:VEVENT','UID:scale-'+id,'DTSTART;VALUE=DATE:'+day,
     'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
     'SUMMARY:'+title,'LOCATION:Park','DESCRIPTION:Partner: A02','END:VEVENT'].join('\r\n');
   };
   const longEnglish='Supercalifragilisticexpialidocious2024AnnualReviewWrappingEvent';
   const longChinese='这是一个用于验证月度事件列表长标题自然换行与日期首行对齐的合成事件记录';
   const extra=[];
   let extraId=0;
   for(const [day,count] of [['20240111',2],['20240112',3],['20240113',4],['20240114',6],['20240115',7],['20240116',8],['20240211',2]]){
    for(let index=0;index<count;index++) extra.push(extraEvent(++extraId,day,'合成补充活动'+extraId));
   }
   extra.push(extraEvent(++extraId,'20240118',longEnglish));
   extra.push(extraEvent(++extraId,'20240119',longChinese));
   extra.push(extraEvent(++extraId,'20240121','话剧'+longEnglish));
   const scaleIcs=syntheticReviewIcs().replace('END:VCALENDAR',extra.join('\r\n')+'\r\nEND:VCALENDAR');
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:scaleIcs}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"]').tap();
    await page.locator('#annual-body .annual-stats').waitFor();
    const openedFocus=await page.evaluate(()=>({
     id:document.activeElement?.id||'',
     selectFocused:document.activeElement===document.querySelector('#annual-year-select'),
     statFocused:Boolean(document.activeElement?.classList?.contains('annual-stat')),
     selected:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length,
    }));
    assert.ok(openedFocus.id==='annual-title-choice'||openedFocus.id==='annual-review','touch entry lands focus on a non-interactive title container or dialog');
    assert.equal(openedFocus.selectFocused,false,'touch entry does not auto-focus the year select or open its menu');
    assert.equal(openedFocus.statFocused,false,'touch entry does not focus a metric tab');
    assert.equal(openedFocus.selected,0,'touch entry stays on the overview');
    const metricTheme=await page.evaluate(()=>{
     const resolve=value=>{
      const probe=document.createElement('span');
      probe.style.color=value;
      document.body.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
     };
     const surface=resolve('var(--surface, #fff)');
     return ['events','days','places','partners'].map(name=>{
      const stat=document.querySelector('.annual-stat[data-annual-stat="'+name+'"]');
      return {
       name,
       primary:resolve('var(--metric-'+name+')'),
       surface,
       tab:getComputedStyle(stat.querySelector('b')).color,
       glyph:getComputedStyle(stat.querySelector('.annual-stat-glyph')).color,
      };
     });
    });
    assert.equal(new Set(metricTheme.map(item=>item.primary)).size,4,'events, days, places and partners use four distinct metric hues');
    for(const item of metricTheme){
     assert.equal(item.tab,item.primary,item.name+' tab number always uses its own primary colour');
     assert.equal(item.glyph,item.primary,item.name+' tab glyph follows the metric colour');
     assert.ok(contrast(item.tab,item.surface)>=4.5,item.name+' tab number stays readable in the light theme');
    }
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'annual-year-select','the year select remains reachable by keyboard');
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const retry=document.querySelector('#annual-map-retry');return (b&&!b.disabled)||(retry&&!retry.hidden);},null,{timeout:20000});
    const overviewRamp=await page.evaluate(()=>{
     const table=document.querySelector('#annual-overview-table');
     const rows=[...table.querySelectorAll('tbody tr')];
     return ['events','days','places','partners'].map(col=>{
      const cells=rows.map(row=>row.querySelector('[data-annual-col="'+col+'"]'));
      const values=cells.map(cell=>Number(cell.querySelector('.annual-overview-value').textContent));
      const bars=cells.map(cell=>cell.querySelector('.annual-overview-bar'));
      return {
       col,values,
       strengths:bars.map(bar=>bar?Number(bar.dataset.barStrength):null),
       backgrounds:bars.map(bar=>bar?getComputedStyle(bar).backgroundColor:''),
       peaks:cells.filter(cell=>cell.classList.contains('is-peak')).length,
       expectedPeaks:values.filter(value=>value>0&&value===Math.max(...values)).length,
       peakBold:cells.filter(cell=>cell.classList.contains('is-peak')).every(cell=>getComputedStyle(cell).fontWeight==='700'),
       valueBackgrounds:cells.map(cell=>getComputedStyle(cell.querySelector('.annual-overview-value')).backgroundColor),
      };
     });
    });
    for(const col of overviewRamp){
     const positive=col.values.filter(value=>value>0);
     const min=Math.min(...positive),max=Math.max(...positive);
     assert.ok(positive.length>0,col.col+' keeps positive months');
     assert.equal(col.peaks,col.expectedPeaks,col.col+' keeps tied peaks bold');
     assert.equal(col.peakBold,true,col.col+' peak cells stay bold');
     col.values.forEach((value,index)=>{
      if(!value){assert.equal(col.strengths[index],null);return;}
      const expected=min===max?100:Math.round(20+80*(value-min)/(max-min));
      assert.equal(col.strengths[index],expected,col.col+' '+index+' month strength follows the linear value ramp');
      assert.notEqual(col.valueBackgrounds[index],'rgba(0, 0, 0, 0)',col.col+' number keeps a readable surface chip');
     });
     if(min<max){
      assert.equal(Math.max(...col.strengths.filter(value=>value!=null)),100,col.col+' positive maximum uses its primary colour');
      assert.equal(Math.min(...col.strengths.filter(value=>value!=null)),20,col.col+' positive minimum uses the light tint');
      assert.equal(new Set(col.backgrounds.filter(Boolean)).size>1,true,col.col+' intermediate values keep distinct shades');
     }else{
      assert.ok(col.strengths.filter(value=>value!=null).every(value=>value===100),col.col+' equal positive values use the primary colour consistently');
      assert.equal(col.peaks,col.values.filter(value=>value>0).length,col.col+' equal positive values are all peaks');
     }
    }
    assert.ok(new Set(overviewRamp[0].strengths.filter(value=>value!=null)).size>=3,'events overview exercises min, intermediate and max shades');
    assert.ok(new Set(overviewRamp[1].strengths.filter(value=>value!=null)).size>=3,'days overview exercises min, intermediate and max shades');
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    const yearScale=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
     const read=date=>{
      const cell=cells.find(node=>node.dataset.heatDate===date);
      return {
       count:Number(cell?.dataset.heatCount),
       strength:cell?.style.getPropertyValue('--heat-strength')||'',
       zero:cell?.classList.contains('is-level-0')||false,
       strong:cell?.classList.contains('is-strong')||false,
       background:cell?getComputedStyle(cell).backgroundColor:'',
      };
     };
     const legend=panel.querySelector('.annual-heatmap-legend');
     const weeks=[...panel.querySelectorAll('.annual-year-week-number')].map(node=>{
      const rect=node.getBoundingClientRect();
      return {text:node.textContent,current:node.classList.contains('is-current-week'),visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top};
     });
     return {
      days:['2024-01-10','2024-01-11','2024-01-12','2024-01-13','2024-01-14','2024-01-15','2024-01-16','2024-01-17'].map(date=>[date,read(date)]),
      legendText:legend.textContent,
      swatches:[...legend.querySelectorAll('i.is-level-active')].map(node=>({strength:node.style.getPropertyValue('--heat-strength'),background:getComputedStyle(node).backgroundColor})),
      weeks,
      weekCount:weeks.length,
     };
    });
    const expectedCounts=[1,2,3,4,6,7,8];
    assert.deepEqual(yearScale.days.slice(0,7).map(([,day])=>day.count),expectedCounts,'year heatmap keeps exact daily counts');
    assert.deepEqual(yearScale.days.slice(0,7).map(([,day])=>parseInt(day.strength,10)),[28,39,49,59,80,90,100],'each count gets a continuous stronger shade');
    assert.equal(yearScale.days[6][1].strong,true);
    assert.equal(yearScale.days[3][1].strong,false);
    assert.notEqual(yearScale.days[0][1].background,yearScale.days[6][1].background,'count 1 and the maximum render different shades');
    assert.equal(yearScale.days[7][1].count,0);
    assert.equal(yearScale.days[7][1].zero,true,'zero days stay distinct from active days');
    assert.equal(yearScale.days[7][1].strength,'');
    assert.equal(yearScale.legendText.includes('8 件'),true,'legend follows the actual maximum of eight');
    assert.doesNotMatch(yearScale.legendText,/2–3|4–6|7 件以上/,'legend drops fixed ranges');
    assert.equal(yearScale.swatches.length,8,'legend exposes every count up to the actual maximum');
    assert.equal(new Set(yearScale.swatches.map(item=>item.strength)).size,8,'legend shades advance with every count');
    assert.equal(new Set(yearScale.swatches.map(item=>item.background)).size,8,'legend shades are visually distinct');
    assert.equal(yearScale.weekCount,53);
    assert.equal(yearScale.weeks.filter(week=>week.visible).length<yearScale.weekCount,true,'narrow screen hides alternate week labels');
    const visibleWeeks=yearScale.weeks.filter(week=>week.visible);
    for(let index=1;index<visibleWeeks.length;index++){
     if(Math.abs(visibleWeeks[index].top-visibleWeeks[index-1].top)<2)
      assert.ok(visibleWeeks[index].left>=visibleWeeks[index-1].right-1,'visible week labels do not overlap');
    }
    const currentWeek=yearScale.weeks.find(week=>week.current);
    assert.ok(currentWeek&&currentWeek.visible&&currentWeek.text==='53','the current week stays labeled and visible');
    const monthCenters=await page.locator('#annual-detail .annual-year-heatmap').evaluate(panel=>{
     return [...panel.querySelectorAll('.annual-year-band')].flatMap(band=>{
      const bandBox=band.getBoundingClientRect();
      const cells=[...band.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
      return [...band.querySelectorAll('.annual-year-month')].map(label=>{
       const text=label.textContent.trim();
       const month=Number(text.match(/(\d+)月$/)?.[1]||0);
       const monthCells=cells.filter(cell=>Number(cell.dataset.heatDate.slice(5,7))===month);
       const left=Math.min(...monthCells.map(cell=>cell.getBoundingClientRect().left));
       const right=Math.max(...monthCells.map(cell=>cell.getBoundingClientRect().right));
       const rect=label.getBoundingClientRect();
       return {
        text,center:(rect.left+rect.right)/2,expected:(left+right)/2,left:rect.left,right:rect.right,top:rect.top,
        within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1,
       };
      });
     });
    });
    assert.equal(monthCenters.length,12,'full-year heatmap keeps twelve month labels');
    assert.ok(monthCenters.every(item=>Math.abs(item.center-item.expected)<1.5&&item.within),'month labels center over each month actual week span');
    for(let index=1;index<monthCenters.length;index++){
     if(Math.abs(monthCenters[index].top-monthCenters[index-1].top)<2)
      assert.ok(monthCenters[index].left>=monthCenters[index-1].right-1,'month labels do not overlap');
    }
    await page.locator('#annual-months button').first().click();
    await page.locator('#annual-month-detail .annual-heatmap-table').waitFor();
    const januaryScale=await page.evaluate(()=>{
     const detail=document.querySelector('#annual-month-detail');
     const legend=detail.querySelector('.annual-heatmap-legend');
     const cell=detail.querySelector('[data-heat-date="2024-01-16"]');
     return {
      swatches:legend.querySelectorAll('i.is-level-active').length,
      legendText:legend.textContent,
      strength:cell.style.getPropertyValue('--heat-strength'),
      strong:cell.classList.contains('is-strong'),
     };
    });
    assert.equal(januaryScale.swatches,8,'January month heatmap follows its visible maximum of eight');
    assert.equal(januaryScale.strength,'100%');
    assert.equal(januaryScale.strong,true);
    await page.locator('#annual-months button').nth(1).click();
    await page.waitForFunction(()=>document.querySelector('#annual-month-detail .annual-heatmap-table')&&document.querySelector('#annual-month-detail')?.textContent.includes('2 月'));
    const februaryScale=await page.evaluate(()=>{
     const detail=document.querySelector('#annual-month-detail');
     const legend=detail.querySelector('.annual-heatmap-legend');
     const read=date=>{
      const cell=detail.querySelector('[data-heat-date="'+date+'"]');
      return {strength:cell?.style.getPropertyValue('--heat-strength')||'',strong:cell?.classList.contains('is-strong')||false};
     };
     return {
      swatches:[...legend.querySelectorAll('i.is-level-active')].map(node=>node.parentElement.textContent.trim()),
      legendText:legend.textContent,
      day10:read('2024-02-10'),day11:read('2024-02-11'),
     };
    });
    assert.deepEqual(februaryScale.swatches,['1 件','2 件'],'a month whose maximum is below seven scales to that visible maximum');
    assert.equal(februaryScale.legendText.includes('7 件'),false);
    assert.equal(februaryScale.day10.strength,'59%');
    assert.equal(februaryScale.day11.strength,'100%');
    await page.locator('[data-annual-stat="events"]').click();
    await page.locator('#annual-months button').first().click();
    await page.locator('#annual-month-detail [data-annual-month-event]').first().waitFor();
    const perfFont=await page.evaluate(()=>{
     const title=document.querySelector('.annual-performance-title');
     return {
      size:parseFloat(getComputedStyle(title).fontSize),
      normal:parseFloat(getComputedStyle(document.body).fontSize),
      icon:Boolean(title.querySelector('.annual-performance-icon')),
     };
    });
    assert.equal(perfFont.size,perfFont.normal,'performance titles use normal event body text size');
    assert.equal(perfFont.icon,true,'performance titles keep their category icon');
    const readPerfIcon=()=>page.evaluate(title=>{
     const button=[...document.querySelectorAll('.annual-performance-title')].find(node=>node.textContent.includes(title));
     const icon=button?.querySelector('.annual-performance-icon');
     const name=button?.querySelector('.annual-performance-name');
     if(!icon||!name)return null;
     const range=document.createRange();
     range.selectNodeContents(name);
     const lines=[...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0);
     const iconBox=icon.getBoundingClientRect();
     return {
      lines:lines.length,
      iconCenter:iconBox.top+iconBox.height/2,
      firstLineCenter:lines[0].top+lines[0].height/2,
     };
    },'话剧'+longEnglish);
    const perfIcon390=await readPerfIcon();
    assert.ok(perfIcon390&&perfIcon390.lines>=2,'long performance titles wrap at 390px');
    assert.ok(Math.abs(perfIcon390.iconCenter-perfIcon390.firstLineCenter)<2.5,'performance icon aligns with the first wrapped title line at 390px');
    const readLongRow=()=>page.evaluate(title=>{
     const button=[...document.querySelectorAll('#annual-month-detail [data-annual-month-event]')].find(node=>node.textContent.includes(title));
     const row=button.closest('.annual-month-row');
     const time=row.querySelector('time');
     const range=document.createRange();
     range.selectNodeContents(button);
     const lines=[...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0);
     const rowBox=row.getBoundingClientRect(),buttonBox=button.getBoundingClientRect(),timeBox=time.getBoundingClientRect();
     const shortRow=[...document.querySelectorAll('#annual-month-detail .annual-month-row')].find(node=>node!==row);
     return {
      buttonX:buttonBox.left, timeWidth:timeBox.width, shortTimeWidth:shortRow?.querySelector('time')?.getBoundingClientRect().width||0,
      firstLineX:lines[0]?.left??null, lastLineX:lines[lines.length-1]?.left??null, lines:lines.length,
      topDiff:Math.abs(timeBox.top-buttonBox.top), rowHeight:rowBox.height, buttonBottom:buttonBox.bottom, rowBottom:rowBox.bottom,
      rowOverflow:row.scrollWidth>row.clientWidth+1, buttonOverflow:button.scrollWidth>button.clientWidth+1,
      linesRight:Math.max(...lines.map(rect=>rect.right)), buttonRight:buttonBox.right,
      detailOverflow:document.querySelector('#annual-month-detail').scrollWidth>document.querySelector('#annual-month-detail').clientWidth+1,
     };
    },longEnglish);
    const long390=await readLongRow();
    assert.ok(long390.lines>=2,'long continuous English title wraps to multiple lines at 390px');
    assert.ok(long390.topDiff<2,'date stays aligned with the first title line at 390px');
    assert.equal(long390.buttonBottom<=long390.rowBottom+1,true,'wrapped title stays inside its adaptive row at 390px');
    assert.equal(long390.rowOverflow||long390.buttonOverflow||long390.detailOverflow,false,'wrapped title never overflows horizontally at 390px');
    assert.ok(Math.abs(long390.firstLineX-long390.lastLineX)<1.5,'continuation lines share the title left edge at 390px');
    assert.ok(Math.abs(long390.timeWidth-long390.shortTimeWidth)<0.5,'long rows keep the fixed date column width');
    assert.ok(long390.linesRight<=long390.buttonRight+1,'wrapped lines stay within the title button');
    const longButton=page.locator('#annual-month-detail [data-annual-month-event]').filter({hasText:new RegExp('^'+longEnglish+'$')});
    await page.locator('#annual-month-detail .annual-month-row time').first().click();
    assert.equal(await page.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),false,'clicking the long-row date does not open the event dialog');
    await longButton.click();
    await page.waitForSelector('#event-detail-dialog[open]');
    assert.match(await page.locator('#event-detail-title').textContent(),/Supercalifragilistic/);
    await page.locator('#event-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    await page.setViewportSize({width:320,height:700});
    await page.waitForFunction(()=>document.querySelector('#annual-month-detail')?.clientWidth<300);
    const long320=await readLongRow();
    assert.ok(long320.lines>=2,'long English title still wraps at 320px');
    assert.ok(long320.topDiff<2,'date stays aligned with the first title line at 320px');
    assert.equal(long320.buttonBottom<=long320.rowBottom+1,true,'wrapped title stays inside its adaptive row at 320px');
    assert.equal(long320.rowOverflow||long320.buttonOverflow||long320.detailOverflow,false,'long title never overflows at 320px');
    assert.ok(Math.abs(long320.firstLineX-long320.lastLineX)<1.5,'continuation lines keep the title left edge at 320px');
    assert.ok(Math.abs(long320.timeWidth-long320.shortTimeWidth)<0.5,'long rows keep the fixed date column width at 320px');
    const perfIcon320=await readPerfIcon();
    assert.ok(perfIcon320&&perfIcon320.lines>=2,'long performance titles wrap at 320px');
    assert.ok(Math.abs(perfIcon320.iconCenter-perfIcon320.firstLineCenter)<2.5,'performance icon aligns with the first wrapped title line at 320px');
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2024-01-10');
    await page.locator('#annual-range-to').fill('2024-01-20');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    const customHeat=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const read=date=>{
      const cell=panel.querySelector('[data-heat-date="'+date+'"]');
      return {
       cls:cell?.className||'',
       countText:cell?.querySelector('.annual-heatmap-count')?.textContent||'',
       strength:cell?.style.getPropertyValue('--heat-strength')||'',
      };
     };
     return {
      outsideTotal:panel.querySelectorAll('.annual-heatmap-cell.is-outside').length,
      outside:read('2024-01-01'),
      zero:read('2024-01-17'),
      active:read('2024-01-16'),
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
     };
    });
    assert.ok(customHeat.outsideTotal>0,'custom year ranges keep outside days visible in the compact grid');
    assert.match(customHeat.outside.cls,/is-outside/,'days outside a custom range use the outside state');
    assert.equal(customHeat.outside.countText,'—');
    assert.match(customHeat.zero.cls,/is-level-0/, 'zero-record days inside the range stay separate from outside days');
    assert.equal(customHeat.zero.countText,'0');
    assert.equal(customHeat.active.strength,'100%');
    assert.match(customHeat.legend,/范围外/);
    await page.setViewportSize({width:1280,height:900});
    await page.locator('#annual-year-select').selectOption('2024');
    await page.waitForFunction(()=>document.querySelector('#annual-review').dataset.year==='2024');
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const retry=document.querySelector('#annual-map-retry');return (b&&!b.disabled)||(retry&&!retry.hidden);},null,{timeout:20000});
    for(const key of ['events','days','places','partners']){
     const stat=page.locator('[data-annual-stat="'+key+'"]');
     if((await stat.getAttribute('aria-pressed'))!=='true')await stat.click();
     await page.locator('#annual-detail').waitFor({state:'visible'});
     if(key==='days')await page.locator('#annual-detail .annual-year-heatmap').waitFor();
     const layout=await page.evaluate(key=>{
      const detail=document.querySelector('#annual-detail'),body=detail.querySelector('.annual-detail-body');
      const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const summary=detail.querySelector('#annual-summary'),side=detail.querySelector('#annual-metric-side');
      const cards=[...detail.querySelectorAll('.annual-module, .annual-first-places')].filter(node=>node.checkVisibility()&&!node.closest('.annual-map-panel')&&!node.closest('#annual-footprint'));
      const head=detail.querySelector('.annual-month-head h3');
      const probe=document.createElement('span');
      probe.style.color='var(--metric-'+key+')';
      document.body.append(probe);
      const primary=getComputedStyle(probe).color;
      probe.remove();
      return {
       tracks:getComputedStyle(body).gridTemplateColumns==='none'?[]:getComputedStyle(body).gridTemplateColumns.trim().split(/\s+/).map(parseFloat),
       overflow:detail.scrollWidth>detail.clientWidth+1,
       summary:rect(summary),side:rect(side),sideDisplay:getComputedStyle(side).display,
       cards:cards.map(node=>({...rect(node),id:node.id,className:node.className})),
       dotColor:head?getComputedStyle(head,'::before').backgroundColor:'',primary,
      };
     },key);
     assert.equal(layout.overflow,false,key+' wide detail has no horizontal overflow');
     assert.equal(layout.tracks.length,2,key+' wide detail uses two columns');
     assert.ok(Math.abs(layout.tracks[0]-layout.tracks[1])<1,key+' wide detail columns are equal width');
     assert.equal(layout.dotColor,layout.primary,key+' monthly chart marker follows its primary colour');
     if(key==='days'||key==='partners'){
      assert.ok(Math.abs(layout.summary.width-layout.side.width)<1,key+' summary and side card have equal widths');
      assert.ok(Math.abs(layout.summary.top-layout.side.top)<2,key+' summary and side card sit side by side');
      assert.ok(layout.summary.right<=layout.side.left+1,key+' reading order keeps the summary on the left');
      assert.notEqual(layout.sideDisplay,'contents',key+' side card keeps its own frame');
     }else if(key==='events'){
      const category=layout.cards.find(card=>/annual-side-module/.test(card.className));
      const performance=layout.cards.find(card=>/annual-performance-panel/.test(card.className));
      assert.ok(category&&performance,'events wide layout keeps category and performance cards');
      assert.ok(Math.abs(layout.summary.width-category.width)<1,'events summary and category cards have equal widths');
      assert.ok(Math.abs(layout.summary.top-category.top)<2&&layout.summary.right<=category.left+1,'events summary and category cards sit side by side in reading order');
      assert.ok(performance.top>=Math.max(layout.summary.bottom,category.bottom)-1,'events performance card follows the paired cards');
      assert.ok(performance.left<=layout.summary.left+1&&performance.right>=category.right-1,'unpaired performance card uses the full width');
     }else if(key==='places'){
      const top=layout.cards.find(card=>/annual-side-module/.test(card.className));
      const first=layout.cards.find(card=>/annual-first-places/.test(card.className));
      assert.ok(top,'places wide layout keeps the top-place card');
      assert.ok(Math.abs(layout.summary.width-top.width)<1,'places summary and top-place cards have equal widths');
      assert.ok(Math.abs(layout.summary.top-top.top)<2&&layout.summary.right<=top.left+1,'places summary and top-place cards sit side by side in reading order');
      if(first){
       assert.ok(first.top>=Math.max(layout.summary.bottom,top.bottom)-1,'places first-record card follows the paired cards');
       assert.ok(first.left<=layout.summary.left+1&&first.right>=top.right-1,'unpaired first-record card uses the full width');
      }
     }
     if(key==='days'){
      const wideHeat=await page.evaluate(()=>{
       const panel=document.querySelector('#annual-detail .annual-year-heatmap');
       const weeks=[...panel.querySelectorAll('.annual-year-week-number')].map(node=>{
        const rect=node.getBoundingClientRect();
        return {text:node.textContent.trim(),visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top};
       });
       const labels=[...panel.querySelectorAll('.annual-year-band')].flatMap(band=>{
        const bandBox=band.getBoundingClientRect();
        const cells=[...band.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
        return [...band.querySelectorAll('.annual-year-month')].map(label=>{
         const text=label.textContent.trim();
         const month=Number(text.match(/(\d+)月$/)?.[1]||0);
         const monthCells=cells.filter(cell=>Number(cell.dataset.heatDate.slice(5,7))===month);
         const left=Math.min(...monthCells.map(cell=>cell.getBoundingClientRect().left));
         const right=Math.max(...monthCells.map(cell=>cell.getBoundingClientRect().right));
         const rect=label.getBoundingClientRect();
         return {text,center:(rect.left+rect.right)/2,expected:(left+right)/2,within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1};
        });
       });
       return {weeks,labels,overflow:panel.scrollWidth>panel.clientWidth+1};
      });
      assert.equal(wideHeat.weeks.length,53,'1280 heatmap keeps all actual weeks');
      assert.equal(wideHeat.weeks.filter(week=>week.visible).length,53,'1280 heatmap shows every week label when space allows');
      for(let index=1;index<wideHeat.weeks.length;index++){
       if(Math.abs(wideHeat.weeks[index].top-wideHeat.weeks[index-1].top)<2)
        assert.ok(wideHeat.weeks[index].left>=wideHeat.weeks[index-1].right-1,'1280 week labels do not overlap');
      }
      assert.equal(wideHeat.labels.length,12,'1280 heatmap keeps twelve month labels');
      assert.ok(wideHeat.labels.every(label=>Math.abs(label.center-label.expected)<1.5&&label.within),'1280 month labels center over actual month spans');
      assert.equal(wideHeat.overflow,false,'1280 heatmap fits its side card');
     }
    }
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2024-12-31');
    await page.locator('#annual-range-to').fill('2025-01-01');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.innerText.includes('2024年'));
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    const crossYearWeek=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cell1=panel.querySelector('[data-heat-date="2024-12-31"]');
     const cell2=panel.querySelector('[data-heat-date="2025-01-01"]');
     const columnOf=cell=>{
      const wrap=cell.closest('.annual-year-weeks');
      return Math.floor([...wrap.children].indexOf(cell)/7);
     };
     const labels=[...panel.querySelectorAll('.annual-year-week-number')].map(node=>({text:node.textContent.trim(),current:node.classList.contains('is-current-week')}));
     return {
      col1:columnOf(cell1),col2:columnOf(cell2),
      week1:cell1.dataset.yearWeek,week2:cell2.dataset.yearWeek,
      aria1:cell1.getAttribute('aria-label')||'',aria2:cell2.getAttribute('aria-label')||'',
      labels,
      monthLabels:[...panel.querySelectorAll('.annual-year-month')].map(node=>node.textContent.trim()),
     };
    });
    assert.equal(crossYearWeek.col1,crossYearWeek.col2,'cross-year dates share one compact week column');
    assert.equal(crossYearWeek.week1,'53');
    assert.equal(crossYearWeek.week2,'01');
    assert.match(crossYearWeek.aria1,/2024年12月31日，第 53 周/);
    assert.match(crossYearWeek.aria2,/2025年1月1日，第 1 周/);
    const crossLabel=crossYearWeek.labels.find(label=>label.current);
    assert.ok(crossLabel&&crossLabel.text.includes('53')&&crossLabel.text.includes('01')&&!crossLabel.text.includes('54'),'cross-year week label keeps both year-relative numbers in one column');
    assert.equal(crossYearWeek.labels.filter(label=>label.text.includes('/')).length,1,'cross-year boundary stays one week column');
    assert.deepEqual(crossYearWeek.monthLabels,['2024年12月','2025年1月'],'cross-year month labels keep both years');
   } finally {
    await page.close();
   }
  }

  // --- Partner time range: cross-year, same-day and narrow widths ---
  {
   const crossYearIcs=[
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic partner range//EN',
    ['BEGIN:VEVENT','UID:partner-cross-1','DTSTART;VALUE=DATE:20231231','DTEND;VALUE=DATE:20240101','SUMMARY:跨年同行一','LOCATION:合成地点甲','DESCRIPTION:Partner: 跨年同伴','END:VEVENT'].join('\r\n'),
    ['BEGIN:VEVENT','UID:partner-cross-2','DTSTART;VALUE=DATE:20240102','DTEND;VALUE=DATE:20240103','SUMMARY:跨年同行二','LOCATION:合成地点乙','DESCRIPTION:Partner: 跨年同伴','END:VEVENT'].join('\r\n'),
    ['BEGIN:VEVENT','UID:partner-same-1','DTSTART;VALUE=DATE:20240101','DTEND;VALUE=DATE:20240102','SUMMARY:单日同行','LOCATION:合成地点丙','DESCRIPTION:Partner: 单日同伴','END:VEVENT'].join('\r\n'),
    'END:VCALENDAR',
   ].join('\r\n');
   for(const width of [390,320]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,reducedMotion:'reduce'});
    try {
     await page.clock.setFixedTime(new Date(2024,0,2,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:crossYearIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('range');
     await page.locator('#annual-range-from').fill('2023-12-31');
     await page.locator('#annual-range-to').fill('2024-01-02');
     await page.locator('#annual-range-to').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===2,null,{timeout:15000});
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');return b&&!b.disabled;},null,{timeout:20000});
     await page.locator('[data-annual-stat="partners"]').click();
     await page.locator('[data-annual-partner="跨年同伴"]').click();
     const crossTitle=page.locator('#partner-events-title');
     await crossTitle.waitFor();
     assert.equal((await crossTitle.textContent()).trim(),'共同时间：2次，2023/12/31~2024/01/02','cross-year partner time keeps both years once with the real total');
     assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'共同地点：2个','partner places show the distinct place total');
     const layout=await page.evaluate(()=>{
      const head=document.querySelector('.partner-detail-section-head');
      const title=head.querySelector('h4'),list=head.nextElementSibling;
      const box=node=>{const rect=node.getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom};};
      const titleBox=box(title),listBox=box(list),dialogBox=box(document.querySelector('#partner-detail-dialog'));
      return {
       fits:title.scrollWidth<=title.clientWidth+1&&head.scrollWidth<=head.clientWidth+1,
       inside:titleBox.left>=dialogBox.left-1&&titleBox.right<=dialogBox.right+1,
       noOverlap:titleBox.bottom<=listBox.top+1,
       wraps:getComputedStyle(title).whiteSpace!=='nowrap',
       dialogFits:document.querySelector('#partner-detail-dialog').scrollWidth<=document.querySelector('#partner-detail-dialog').clientWidth+1,
      };
     });
     assert.ok(layout.fits&&layout.inside&&layout.noOverlap&&layout.wraps&&layout.dialogFits,'cross-year partner time stays readable without clipping or overlap at '+width+'px');
     await page.locator('#partner-detail-close').click();
     await page.locator('[data-annual-partner="单日同伴"]').click();
     const singleTitle=page.locator('#partner-events-title');
     await singleTitle.waitFor();
     assert.equal((await singleTitle.textContent()).trim(),'共同时间：1次，2024/01/01','single-day partner time is not duplicated');
     assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'共同地点：1个');
     await page.locator('#partner-detail-close').click();
    } finally {
     await page.close();
    }
   }
  }

  // --- Overseas global footprint + long first-record list scroll boundary ---
  {
   const pad=value=>String(value).padStart(2,'0');
   const longOverseasIcs=syntheticReviewIcs().replace('END:VCALENDAR',[
    ...Array.from({length:48},(_,i)=>{
     const month=pad(1+(i%12)), day=pad(1+(i%28));
     const next=new Date(Date.UTC(2024,Number(month)-1,Number(day)+1));
     return ['BEGIN:VEVENT','UID:long-new-place-'+i,'DTSTART;VALUE=DATE:2024'+month+day,
      'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
      'SUMMARY:合成地点记录'+i,'LOCATION:合成新地点'+i,'END:VEVENT'].join('\r\n');
    }),
    ['BEGIN:VEVENT','UID:overseas-trip','DTSTART;VALUE=DATE:20240815','DTEND;VALUE=DATE:20240816',
     'SUMMARY:东京行程','LOCATION:Test city','END:VEVENT'].join('\r\n'),
   ].join('\r\n')+'\r\nEND:VCALENDAR');
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:longOverseasIcs}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    await page.evaluate(()=>document.getElementById('annual').click());
    await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
    await page.locator('#annual-year-select').selectOption('2024');
    await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='61',null,{timeout:15000});
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');return b&&!b.disabled;},null,{timeout:20000});
    await page.locator('[data-annual-stat="places"]').click();
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');return b&&!b.disabled;},null,{timeout:20000});
    const globalPanel=page.locator('[data-annual-map-panel="global"]');
    assert.equal(await globalPanel.count(),1,'overseas visits add a standalone global footprint card');
    assert.match(await globalPanel.locator('h3').textContent(),/^全球足迹：1 个国家\/地区 · 1 个地点$/);
    assert.match(await globalPanel.locator('.annual-overseas-places').textContent(),/日本/,'global card lists visited overseas places');
    assert.ok(await globalPanel.locator('#annual-global-map').isVisible(),'global footprint draws its own map canvas');
    const nationalPanel=page.locator('[data-annual-map-panel="china"]');
    assert.doesNotMatch(await nationalPanel.textContent(),/境外|国家\/地区/,'national footprint removes overseas and country labels');
    assert.match(await nationalPanel.locator('h3').textContent(),/^全国足迹：\d+ 个省份 · \d+ 个城市$/,'national footprint counts only domestic coverage');
    assert.deepEqual(
     await page.locator('#annual-maps .annual-map-panel').evaluateAll(nodes=>nodes.map(node=>node.dataset.annualMapPanel)),
     ['global','china','shanghai'],
     'global footprint sits above the national and Shanghai cards',
    );
    const firstRecord=page.locator('.annual-first-places');
    assert.match(await page.locator('#annual-new').textContent(),/^首次记录 \d+ 个$/,'first-record heading omits the percentage');
    assert.ok(await firstRecord.locator('[data-annual-new-place]').count()>=40,'long first-record list keeps every new place');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>getComputedStyle(node).fontWeight),'400','long first-record list keeps normal body weight');
    assert.equal(await firstRecord.locator('.place-meta').count(),0,'long first-record rows keep only place names');
    const listBox=await firstRecord.locator('.places-list').evaluate(node=>({scroll:node.scrollHeight,client:node.clientHeight}));
    assert.ok(listBox.scroll>listBox.client+50,'first-record list keeps its own bounded scroll area');
    const scrollEnd=await page.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const source=dialog.querySelector('.annual-map-source');
     const dialogRect=dialog.getBoundingClientRect();
     const actualBottom=source.getBoundingClientRect().bottom-dialogRect.top;
     const result={scrollHeight:dialog.scrollHeight,actualBottom};
     dialog.scrollTop=dialog.scrollHeight;
     result.scrollTop=dialog.scrollTop;
     result.bottomGap=dialogRect.bottom-source.getBoundingClientRect().bottom;
     return result;
    });
    assert.ok(scrollEnd.scrollHeight<=scrollEnd.actualBottom+120,'long inner list never extends the dialog scroll range into blank space: '+JSON.stringify(scrollEnd));
    assert.ok(scrollEnd.scrollTop>0,'places subview still scrolls normally');
    assert.ok(scrollEnd.bottomGap>=0&&scrollEnd.bottomGap<=160,'scrolling to the end lands on real content, not blank space: '+JSON.stringify(scrollEnd));
    const topRow=page.locator('#annual-top-places .annual-row').first();
    const topName=(await topRow.locator('.annual-name').textContent()).trim();
    const scrollBeforePopup=await page.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const row=document.querySelector('#annual-top-places .annual-row');
     const dialogRect=dialog.getBoundingClientRect();
     const rowTop=row.getBoundingClientRect().top-dialogRect.top+dialog.scrollTop;
     dialog.scrollTop=Math.max(60,rowTop-120);
     return dialog.scrollTop;
    });
    assert.ok(scrollBeforePopup>0,'places subview scrolls before opening a top place');
    await topRow.click();
    await page.waitForSelector('#place-detail-dialog[open]');
    assert.equal(await page.locator('#place-detail-title').textContent(),topName,'top place opens the existing place pop-up directly');
    assert.equal(await page.locator('#annual-drilldown').isVisible(),false,'top place skips the intermediate page');
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.open),true,'review stays open behind the place pop-up');
    await page.locator('#place-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.scrollTop),scrollBeforePopup,'closing the pop-up restores the places subview scroll');
    assert.ok(await topRow.evaluate(node=>node===document.activeElement),'closing the pop-up restores focus to its top row');
    const firstRecordRow=firstRecord.locator('[data-annual-new-place]').first();
    await firstRecordRow.click();
    await page.waitForSelector('#place-detail-dialog[open]');
    assert.equal(await page.locator('#annual-review').evaluate(dialog=>dialog.open),true,'first-record entry reuses the same place pop-up');
    await page.locator('#place-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.ok(await firstRecordRow.evaluate(node=>node===document.activeElement),'closing the first-record pop-up restores focus');
   } finally {
    await page.close();
   }
  }

  console.log(process.argv.includes('--annual-only')?'annual review ok':'e2e map ok');
 }
}finally{
 await browser?.close();
 child.kill();
 await fs.rm(tmp,{recursive:true,force:true});
}
