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

const cliArgs=process.argv.slice(2);
if(cliArgs.includes('--help')||cliArgs.includes('-h')){
 console.log([
  'Usage: node tests/e2e-map.mjs [--core|--full] [special mode]',
  '  --core  基础回归（默认 npm run test:e2e）：手机 402 与桌面 1280 浅色，覆盖首页/筛选/时间线、',
  '          地点与同伴弹窗及范围切换、年度回顾总览与主要交互、分享预览基础流程、地图基础渲染与标注。',
  '  --full  扩展全量（npm run test:e2e:full，默认直接运行）：包含全部极端/压力/多视口/日夜主题用例。',
  '  也可用环境变量 ATLAS_E2E_MODE=core|full 选择。',
  '  专项模式（与核心/全量分层独立，按需单独运行）：',
  '   --footprint-preview --mobile-drilldown --ij-scopes --partner-scroll --shared-controls',
  '   --annual-perf --count-motion --layout-dates --gh-inline --dialogs-only --mobile-shell --annual-only',
 ].join('\n'));
 process.exit(0);
}
const envE2eMode=(process.env.ATLAS_E2E_MODE||'').toLowerCase();
const e2eMode=cliArgs.includes('--core')||envE2eMode==='core'?'core':'full';
const runCore=e2eMode==='core';
console.log('e2e mode: '+e2eMode+' (use --full or --core to choose; --help for options)');
const startedAt=Date.now();
const elapsedSeconds=()=>((Date.now()-startedAt)/1000).toFixed(1)+'s';
const mark=label=>console.log('['+elapsedSeconds()+'] '+label);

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
// so the category ranking (eight featured / compact remainder), partner bar
// counts and month labels can be asserted without touching real data.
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
  const stops=['West','East','Park',...Array.from({length:6},(_,i)=>'City'+(i+1)),branchName(7),branchName(8),'District stop'];
  const ics=syntheticReviewIcs().replaceAll('LOCATION:Park',()=> 'LOCATION:'+stops.shift());
  await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
  await page.evaluate(()=>document.querySelector('#annual').click());
  await page.waitForSelector('#annual-export:enabled');
  const expense=page.locator('#annual-metro-expense');
  await expense.fill('12.30');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='night');
  assert.equal(await expense.inputValue(),'12.30');
  assert.ok(await expense.evaluate(node=>node===document.activeElement));
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='day');
  await page.locator('[data-annual-stat="places"]').click();
  await page.waitForFunction(()=>document.querySelector('#annual-map')?._annualInfo?.labels.length);
  await page.locator('#annual-global-map').waitFor();
  const branches=page.locator('#annual-top-places .annual-name').filter({hasText:'东南西北分馆'});
  await branches.first().evaluate(node=>node.scrollIntoView({block:'center'}));
  assert.deepEqual(await branches.allTextContents(),[branchName(8),branchName(7)]);
  assert.ok(await branches.evaluateAll(nodes=>nodes.every(node=>{
   const range=document.createRange();
   range.selectNodeContents(node.lastChild);
   return range.getBoundingClientRect().right<=node.getBoundingClientRect().right+1;
  })),'branch suffixes fit within each row');
  await capture(page,'branch-names');
  assert.equal(await page.locator('.annual-overseas-places').count(),0,'global footprint removes the duplicate place list');
  const globalAria=await page.locator('#annual-global-map').getAttribute('aria-label');
  assert.match(globalAria,/新加坡/,'global canvas aria-label keeps the visited country');
  assert.match(globalAria,/1–2月 · 2 天/,'global canvas aria-label keeps month and day detail');
  assert.match(await page.locator('#annual-global-map').getAttribute('title'),/1–2月 · 2 天/,'global canvas title keeps month and day detail');
  assert.equal((await page.locator('[data-annual-map-panel="global"] h3').textContent()).replace(/\s+/g,' ').trim(),'全球足迹 · 1 个国家','global heading keeps only the country count');
  const globalInfo=await page.locator('#annual-global-map').evaluate(node=>node._annualInfo);
  assert.deepEqual(globalInfo.countries,['新加坡']);
  assert.equal(globalInfo.cells[0].detail,'1–2月 · 2 天','global country card shows months and deduplicated days');
  assert.ok(globalInfo.cells[0].nameSize>33&&globalInfo.cells[0].detailSize>=26,'global single-country label uses enlarged fonts and month/day detail');
  assert.equal(globalInfo.cells[0].sameLine,true,'global country label keeps name and month/day detail on one line');
  assert.equal(globalInfo.cells[0].labelLines,1,'global country label occupies one line');
  const globalLabel=()=>page.locator('#annual-global-map').evaluate(node=>{
   const {nameSize,detailSize,sameLine}=node._annualInfo.cells[0];
   return {width:node.clientWidth,nameSize,detailSize,sameLine};
  });
  const narrowLabel=await globalLabel();
  await page.setViewportSize({width:1920,height:800});
  await page.waitForFunction(size=>document.querySelector('#annual-global-map')?._annualInfo?.cells[0]?.nameSize<size,narrowLabel.nameSize);
  const wideLabel=await globalLabel();
  assert.ok(wideLabel.width>narrowLabel.width&&wideLabel.detailSize<narrowLabel.detailSize&&wideLabel.sameLine,
   'the global map recalculates both logical font sizes when the canvas grows');
  await page.setViewportSize({width:320,height:800});
  await page.waitForFunction(size=>document.querySelector('#annual-global-map')?._annualInfo?.cells[0]?.nameSize===size,narrowLabel.nameSize);
  assert.deepEqual(await globalLabel(),narrowLabel,'returning to the original width restores the initial global label layout');
  assert.equal(await page.locator('.annual-map-source').count(),0,'map attribution text is removed from the review page');
  const firstList=page.locator('.annual-first-places .places-list');
  await firstList.waitFor();
  const firstCountText=(await page.locator('#annual-new').textContent()).replace(/\s+/g,' ').trim();
  const firstCount=Number(firstCountText.match(/^首次记录 · (\d+) 个$/)?.[1]);
  assert.ok(firstCount>5,'long first-record total keeps every entry');
  assert.equal(await page.locator('.annual-first-places [data-annual-new-place]').count(),firstCount,'first-record list never truncates its data');
  const firstBox=await firstList.evaluate(node=>({client:node.clientHeight,scroll:node.scrollHeight}));
  assert.ok(firstBox.client<=205&&firstBox.scroll>firstBox.client,'first-record viewport shows at most five rows and scrolls to the rest');
  await firstList.evaluate(node=>{node.scrollTop=node.scrollHeight;});
  assert.ok(await page.locator('.annual-first-places [data-annual-new-place]').last().evaluate(node=>{
   const list=node.closest('.places-list').getBoundingClientRect(),row=node.getBoundingClientRect();
   return row.bottom<=list.bottom+1&&row.top>=list.top-1;
  }),'last first-record entry is reachable in the five-row viewport');
  if(shotsEnabled)await capture(page,'first-record-scroll');
  const shanghaiLabels=async()=>page.locator('#annual-shanghai-map').evaluate(node=>({
   labels:(node._annualTopLabels||[]).map(label=>label.name),
   markers:(node._annualMarkers||[]).map(marker=>marker.name),
  }));
  assert.deepEqual(await shanghaiLabels(),{labels:['District stop'],markers:['District stop']},'city view labels its visible top place');
  if(shotsEnabled){
   await page.locator('#annual-map').evaluate(node=>node.scrollIntoView({block:'center'}));
   await capture(page,'single-year-footprint');
  }
  await page.locator('[data-shanghai-map-view="center"]').click();
  assert.deepEqual(await shanghaiLabels(),{labels:['District stop'],markers:['District stop']},'core view labels its visible top place without stale labels');
  const mapState=()=>page.evaluate(()=>({
   maps:['annual-map','annual-global-map','annual-shanghai-map'].map(id=>document.getElementById(id).toDataURL()),
   legend:[...document.querySelectorAll('.annual-map-key i')].map(node=>node.style.background),
   scroll:document.querySelector('#annual-review').scrollTop,
   focus:document.activeElement.dataset.shanghaiMapView,
   view:document.querySelector('#annual-shanghai-map').dataset.view,
  }));
  await page.locator('[data-shanghai-map-view="center"]').focus();
  const dayMaps=await mapState();
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='night');
  const nightMaps=await mapState();
  assert.ok(nightMaps.maps.every((url,i)=>url!==dayMaps.maps[i]),'all three maps repaint on a theme change');
  assert.notDeepEqual(nightMaps.legend,dayMaps.legend);
  assert.equal(nightMaps.scroll,dayMaps.scroll);
  assert.equal(nightMaps.focus,'center');
  assert.equal(nightMaps.view,'center');
  if(shotsEnabled)await capture(page,'night-dense');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='day');
  const restored=await mapState();
  assert.ok(restored.maps.every((url,i)=>url===dayMaps.maps[i]),'returning to day restores all map pixels');
  assert.deepEqual(restored.legend,dayMaps.legend);
  await page.evaluate(()=>document.querySelector('[data-color-choice="night"]').click());
  assert.ok((await mapState()).maps.every((url,i)=>url===nightMaps.maps[i]),'app night mode matches system night mode');
  await page.evaluate(()=>document.querySelector('[data-color-choice="auto"]').click());
  await page.locator('[data-shanghai-map-view="city"]').click();
  assert.deepEqual(await shanghaiLabels(),{labels:['District stop'],markers:['District stop']});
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
  await previewReady(page,1080,1080,'数据洞察');
  if(shotsEnabled){
   const pending=page.waitForEvent('download');
   await page.click('#report-preview-save');
   const file=await pending;
   await file.saveAs(path.join(shotsDir,'data-insights-long-names.png'));
  }
  for(const direction of ['prev','next']){
   const arrow=prefix=>page.locator('#'+prefix+direction+' svg').evaluate(svg=>[
    svg.querySelector('use').getAttribute('href'),getComputedStyle(svg).width,getComputedStyle(svg).height,
   ]);
   assert.deepEqual(await arrow('report-preview-'),await arrow('annual-'),'mobile preview matches the review arrow '+direction);
  }
  await page.locator('#report-preview-next').tap();
  await previewReady(page,1080,1080,'全国足迹');
  const canvas=page.locator('#report-preview-image canvas');
  const previewPoints=await canvas.evaluate(points);
  assert.equal(globalPoints.length,2);
  assert.equal(previewPoints.length,2);
  const slope=([[x,y],[u,v]])=>(y-v)/(u-x);
  assert.ok(slope(globalPoints)>0&&Math.abs(slope(globalPoints)-slope(previewPoints))<0.02);
  const pending=page.waitForEvent('download');
  await page.locator('#report-preview-save').click();
  const download=await pending;
  const png=await fs.readFile(await download.path());
  assert.equal(png.toString('base64'),await canvas.evaluate(node=>node.toDataURL().split(',')[1]));
  if(shotsEnabled)await download.saveAs(path.join(shotsDir,'national-dense-yangtze.png'));
  const saveSlide=async(name)=>{
   const pending=page.waitForEvent('download');
   await page.click('#report-preview-save');
   const file=await pending;
   assert.ok((await fs.readFile(await file.path())).toString('base64')===await canvas.evaluate(node=>node.toDataURL().split(',')[1]));
   if(shotsEnabled){
    await file.saveAs(path.join(shotsDir,name+'.png'));
    await capture(page,name+'-preview');
   }
  };
  await page.click('#report-preview-next');
  await previewReady(page,1080,1080,'上海足迹');
  await saveSlide('shanghai-visited');
  const previewImage=await canvas.evaluate(node=>node.toDataURL());
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='night');
  assert.ok(await canvas.evaluate(node=>node.toDataURL())===previewImage,'theme changes keep the exported palette');
  await page.click('#report-preview-close');
  await page.setViewportSize({width:390,height:844});
  await page.selectOption('#annual-year-select','2022');
  await page.locator('#annual-map').evaluate(node=>node.scrollIntoView({block:'center'}));
  await capture(page,'night-single');
  await page.click('#annual-export');
  await previewReady(page,1080,1080,'数据洞察');
  if(shotsEnabled){
   const pending=page.waitForEvent('download');
   await page.click('#report-preview-save');
   const file=await pending;
   await file.saveAs(path.join(shotsDir,'data-insights-no-featured-2022.png'));
  }
  await page.click('#report-preview-prev');
  await previewReady(page,1080,1080,'上海足迹');
  await saveSlide('shanghai-empty');
  await page.click('#report-preview-close');
  await page.selectOption('#annual-year-select','range');
  await page.fill('#annual-range-from','2022-06-15');
  await page.fill('#annual-range-to','2024-12-10');
  await page.locator('#annual-range-to').dispatchEvent('change');
  await page.waitForFunction(()=>document.querySelector('#annual-overview-title')?.textContent.includes('年度概览')&&document.querySelectorAll('#annual-overview-table tbody tr').length===3);
  assert.match(await page.textContent('.annual-memory-panel'),/时段据点/);
  await page.click('#annual-export');
  await previewReady(page,1080,1080,'数据洞察');
  await saveSlide('cross-year-insight');
  await page.setViewportSize({width:1600,height:980});
  await page.waitForSelector('#report-preview-dialog.annual-grid .annual-slide-card');
  await capture(page,'cross-year-desktop');
  await page.close();
  if(shotsEnabled){
   const shots=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
   shots.setDefaultTimeout(15000);
   await shots.clock.setFixedTime(new Date(2024,11,31,12));
   const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic shots//EN'];
   for(let i=0;i<16;i++){
    const month=String((i%12)+1).padStart(2,'0');
    const day=String(10+(i%15)).padStart(2,'0');
    const nextDay=String(+(day)+1).padStart(2,'0');
    rows.push('BEGIN:VEVENT','UID:shot-shanghai-'+i,'DTSTART;VALUE=DATE:2024'+month+day,'DTEND;VALUE=DATE:2024'+month+nextDay,'SUMMARY:合成上海足迹','LOCATION:上海合成观景平台超长名称东南西北分馆'+(i+1),'DESCRIPTION:','END:VEVENT');
   }
   rows.push('END:VCALENDAR');
   await shots.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:rows.join('\r\n')}));
   await shots.goto(origin);
   await shots.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await shots.evaluate(()=>document.querySelector('#annual').click());
   await shots.waitForSelector('#annual-export:enabled');
   await shots.click('#annual-export');
   await previewReady(shots,1080,1080);
   await shots.click('#report-preview-prev');
   await previewReady(shots,1080,1080);
   const pending=shots.waitForEvent('download');
   await shots.click('#report-preview-save');
   const file=await pending;
   await file.saveAs(path.join(shotsDir,'shanghai-dense-long-names.png'));
   await shots.close();
  }
  {
   const page=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   await page.clock.setFixedTime(new Date(2024,11,31,12));
   const stops=['West','East','Park',...Array.from({length:6},(_,i)=>'City'+(i+1)),branchName(7),branchName(8),'District stop'];
   const ics=syntheticReviewIcs().replaceAll('LOCATION:Park',()=> 'LOCATION:'+stops.shift());
   await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
   await page.goto(origin);
   await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await page.evaluate(()=>document.querySelector('#annual').click());
   await page.waitForSelector('#annual-export:enabled');
   const pngSignature=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
   await page.click('#annual-export');
   const saveDownload=async(kind,label)=>{
    const pending=page.waitForEvent('download');
    await page.click('#report-preview-save');
    const download=await pending;
    const bytes=await fs.readFile(await download.path());
    const name=download.suggestedFilename();
    assert.ok(bytes.subarray(0,8).equals(pngSignature),'downloaded '+kind+' is a valid PNG');
    if(shotsEnabled)await download.saveAs(path.join(shotsDir,kind+'-'+label+'.png'));
    return {name,bytes};
   };
   const labels=['数据洞察','全国足迹','上海足迹'];
   await previewReady(page,1080,1080,'数据洞察');
   assert.equal(await page.locator('#report-preview-position').textContent(),'数据洞察 1/3','page indicator includes the image name');
   if(shotsEnabled)await capture(page,'preview-402');
   for(let index=0;index<3;index++){
    const label=labels[index];
    if(index>0){
     await page.click('#report-preview-next');
     await previewReady(page,1080,1080,label);
     assert.equal(await page.locator('#report-preview-position').textContent(),label+' '+(index+1)+'/3');
    }
    const full=await saveDownload('full',label);
    assert.ok(full.name.endsWith('-'+label+'.png'),'full filename carries the layout name');
   }
   if(shotsEnabled){
    await page.setViewportSize({width:874,height:402});
    await previewReady(page,1080,1080,'上海足迹');
    await capture(page,'preview-874x402-shanghai');
    await page.setViewportSize({width:402,height:874});
    await previewReady(page,1080,1080,'上海足迹');
   }
   // Switching images keeps the page name and download target in sync.
   await page.click('#report-preview-next');
   await previewReady(page,1080,1080,'数据洞察');
   assert.equal(await page.locator('#report-preview-position').textContent(),'数据洞察 1/3');
   assert.equal(await page.locator('#report-preview-toolbar').count(),0,'removed privacy, batch and zoom toolbar stays absent');
   await page.setViewportSize({width:1536,height:900});
   await page.waitForSelector('#report-preview-dialog.annual-grid .annual-slide-card canvas');
   assert.equal(await page.locator('#report-preview-image .annual-slide-card').count(),3);
   if(shotsEnabled){
    await page.locator('#report-preview-image .annual-slide-card').nth(2).click();
    await page.waitForFunction(()=>{
     const card=document.querySelector('#report-preview-image .annual-slide-card[aria-pressed="true"]');
     const canvas=card?.querySelector('canvas');
     return card&&canvas&&canvas.width===1080&&canvas.height===1080&&(card.getAttribute('aria-label')||'').includes('上海足迹');
    });
    await capture(page,'preview-1536-shanghai');
   }
   await page.click('#report-preview-close');
   await page.close();
  }
  // Offline/map-failure state: data insights remains previewable and exportable.
  {
   const offline=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
   offline.setDefaultTimeout(15000);
   await offline.clock.setFixedTime(new Date(2024,11,31,12));
   const ics=syntheticReviewIcs();
   await offline.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
   await offline.route('**/data/china.topo.json',route=>route.abort());
   await offline.goto(origin);
   await offline.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await offline.evaluate(()=>document.querySelector('#annual').click());
   await offline.waitForSelector('#annual-map-retry:not([hidden])',{timeout:20000});
   await offline.waitForSelector('#annual-export:enabled');
   assert.match(await offline.locator('#annual-status').textContent(),/数据洞察/);
   assert.match(await offline.locator('#annual-status').textContent(),/不可用/);
   await offline.click('#annual-export');
   await previewReady(offline,1080,1080,'数据洞察');
   const pngSignature=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
   const pendingPng=offline.waitForEvent('download');
   await offline.click('#report-preview-save');
   const pngDownload=await pendingPng;
   const pngBytes=await fs.readFile(await pngDownload.path());
   assert.ok(pngBytes.subarray(0,8).equals(pngSignature),'offline data insights download is a valid PNG');
   assert.ok(pngDownload.suggestedFilename().endsWith('-数据洞察.png'));
   if(shotsEnabled){
    await pngDownload.saveAs(path.join(shotsDir,'offline-data-insights.png'));
    await capture(offline,'preview-offline-data-insights');
   }
   await offline.click('#report-preview-next');
   await offline.waitForSelector('.preview-failed-card',{timeout:15000});
   assert.match(await offline.locator('.preview-failed-card').textContent(),/全国足迹/);
   assert.match(await offline.locator('.preview-failed-card').textContent(),/地图加载失败/);
   assert.equal(await offline.locator('#report-preview-save').isDisabled(),true,'failed national preview cannot save a corrupt file');
   if(shotsEnabled)await capture(offline,'preview-offline-national-failed');
   await offline.click('#report-preview-prev');
   await previewReady(offline,1080,1080,'数据洞察');
   assert.equal(await offline.locator('#report-preview-save').isEnabled(),true,'single data insight save stays available offline');
   await offline.click('#report-preview-close');
   await offline.close();
  }

 }else if(process.argv.includes('--mobile-drilldown')){
  for(const [width,height] of [[402,874],[874,402]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   page.setDefaultTimeout(7000);
   let releaseMaps;
   const mapGate=new Promise(resolve=>{releaseMaps=resolve;});
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   try{
    await guardExternal(page);
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:syntheticReviewIcs()}));
    await page.route('**/data/shanghai-landmarks.json',async route=>{await mapGate;await route.continue();});
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false).catch(error=>{
     assert.deepEqual(errors,[],'app startup at '+width);
     throw error;
    });
    await page.locator('.mobile-nav [data-mobile-target=annual], #annual').filter({visible:true}).tap();
    const panel=page.locator('#annual-drilldown');
    const close=page.locator('.annual-trigger-active');
    const event=panel.locator('[data-annual-inline-event]').first();
    const eventDialog=page.locator('#event-detail-dialog');
    const memory=page.locator('.annual-memory-item[role="button"]').filter({hasText:'单日足迹之最'});
    const jan=page.locator('[data-annual-overview-month="2024-01"]');
    const feb=page.locator('[data-annual-overview-month="2024-02"]');
    const expectList=async(count)=>{
     await panel.waitFor();
     assert.equal(await page.locator('#annual-drilldown-title').count(),0);
     assert.equal(await panel.locator('[data-annual-inline-event]').count(),count);
    };
    await memory.tap();
    await expectList(1);
    assert.equal(await memory.getAttribute('aria-expanded'),'true');
    await event.tap();
    await eventDialog.waitFor();
    releaseMaps();
    await page.locator('#annual-footprint').waitFor({state:'attached'});
    await eventDialog.locator('#event-detail-close').tap();
    await eventDialog.waitFor({state:'hidden'});
    await expectList(1);
    assert.equal(await memory.getAttribute('aria-expanded'),'true','map refresh restores the expanded trigger');
    assert.ok(await panel.evaluate(node=>node.previousElementSibling?.matches('.annual-memory-item[data-memory-action]')),'map refresh keeps the list next to its memory card');
    await capture(page,'mobile-drilldown-memory-return');
    await close.tap();
    await panel.waitFor({state:'hidden'});

    for(let repeat=0;repeat<2;repeat++){
     await jan.tap();
     await expectList(1);
     await feb.tap();
     await expectList(1);
     await feb.tap();
     await panel.waitFor({state:'hidden'});
    }

    await page.locator('[data-annual-stat="days"]').tap();
    const day=page.locator('.annual-year-heatmap [data-annual-day="2024-01-10"]');
    await day.tap();
    await expectList(1);
    await page.locator('[data-annual-stat="partners"]').tap();
    await panel.waitFor({state:'hidden'});
    await page.locator('[data-annual-stat="days"]').tap();
    await day.tap();
    await expectList(1);
    await close.tap();
    await panel.waitFor({state:'hidden'});

    await page.locator('[data-annual-stat="partners"]').tap();
    const partnerDialog=page.locator('#partner-detail-dialog');
    for(const name of ['A01','A12']){
     await page.locator('#annual-partner-body [data-annual-partner="'+name+'"]').tap();
     await partnerDialog.waitFor();
     assert.match(await partnerDialog.locator('#partner-detail-title').innerText(),new RegExp(name));
     await partnerDialog.locator('#partner-detail-close').tap();
     await partnerDialog.waitFor({state:'hidden'});
    }

    await page.locator('[data-annual-stat="partners"]').tap();

    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2022-06-15');
    await page.locator('#annual-range-to').fill('2024-12-10');
    const oldYear=page.locator('[data-annual-overview-year="2022"]');
    const newYear=page.locator('[data-annual-overview-year="2024"]');
    await oldYear.tap();
    await expectList(1);
    await newYear.tap();
    await expectList(12);
    await newYear.tap();
    await panel.waitFor({state:'hidden'});

    await page.locator('[data-annual-stat="events"]').tap();
    const year=page.locator('[data-annual-year="2024"]');
    await year.tap();
    await expectList(12);
    await capture(page,'mobile-drilldown-distribution');
    await close.tap();
    await panel.waitFor({state:'hidden'});
    await page.locator('[data-annual-stat="days"]').tap();
    const month=page.locator('[data-annual-year-month="2024-01"]');
    await month.tap();
    await expectList(1);
    await close.tap();
    await panel.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
   }finally{
    releaseMaps();
    await page.close();
   }
  }
  console.log('mobile drilldown ok');
 }else if(process.argv.includes('--ij-scopes')){
  const days=['20231231',...Array.from({length:12},(_,i)=>'202401'+String(i+1).padStart(2,'0')),'20240201'];
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic scopes//EN',...days.flatMap((day,index)=>[
   'BEGIN:VEVENT','UID:scope-'+index,'DTSTART;VALUE=DATE:'+day,'SUMMARY:Synthetic event '+index,
   'LOCATION:Park','DESCRIPTION:Partner: ScopePartner','END:VEVENT',
  ]),'END:VCALENDAR'].join('\r\n');
  for(const [width,height] of [[402,874],[874,402],[1280,800]]){
   const touch=width!==1280;
   const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,colorScheme:process.env.ATLAS_TEST_COLOR||'light',reducedMotion:'reduce'});
   page.setDefaultTimeout(6500);
   const act=node=>touch?node.tap():node.click();
   const open=selector=>act(page.locator(selector).filter({visible:true}).first());
   const stamp=day=>day.replace(/(\d{4})(\d\d)(\d\d)/,'$1/$2/$3');
  let expectedEventGap=0;
  async function verify(kind,expected,label){
    const dialog=page.locator('#'+kind+'-detail-dialog[open]');
    const scope=dialog.locator('.visit-scope button');
    const range=dialog.locator('.places-detail-range');
    const list=dialog.locator(kind==='partner'?'#partner-events-list':'.places-detail-events .places-events');
    const read=async values=>{
     const summary=(values.length?stamp(values[0])+' 至 '+stamp(values.at(-1)):'—');
     assert.equal(await range.innerText(),summary,label+' '+kind+' '+width);
     assert.equal((await dialog.locator('.places-related-heading').first().textContent()).trim(),'相关事件：'+values.length+' 件');
     assert.deepEqual(await list.locator('time').allTextContents(),values.slice().reverse().map(day=>'\x27'+stamp(day).slice(2)));
     for(const title of await list.locator('button').allTextContents()) assert.match(title,/^Synthetic event \d+$/);
     assert.ok(await range.evaluate(node=>{
      const group=node.previousElementSibling;
      const box=node.getBoundingClientRect(), other=group.getBoundingClientRect();
      return getComputedStyle(node).textAlign==='right'&&box.left>=other.right-1&&Math.abs((box.top+box.bottom)-(other.top+other.bottom))<=4&&box.top>=0&&box.bottom<=innerHeight;
     }));
    };
    assert.deepEqual(await scope.allTextContents(),['当前','全库']);
    assert.equal(await scope.first().getAttribute('aria-pressed'),'true');
    await read(expected);
    const eventGap=await dialog.evaluate((node,kind)=>{
     const head=node.querySelector('.partner-detail-section-head');
     const list=node.querySelector(kind==='partner'?'#partner-events-list':'.places-detail-events .places-events');
     return head&&list?list.getBoundingClientRect().top-head.getBoundingClientRect().bottom:0;
    },kind);
    if(kind==='place')expectedEventGap=eventGap;
    else assert.ok(Math.abs(eventGap-expectedEventGap)<0.5,'place and partner popups use the same related-event spacing');
    assert.ok(eventGap>0,'related-event heading keeps breathing room above its list');
    await act(scope.last());
    await read(days);
    const geometry=await list.evaluate(node=>{
     const before=node.closest('dialog').querySelector('.places-detail-range').getBoundingClientRect().top;
     const box=node.getBoundingClientRect();
     const visible=[...node.children].filter(row=>row.getBoundingClientRect().bottom<=box.bottom+1).length;
     node.scrollTop=node.scrollHeight;
     return {visible,scroll:node.scrollTop,stable:Math.abs(node.closest('dialog').querySelector('.places-detail-range').getBoundingClientRect().top-before)<1};
    });
    assert.ok(geometry.visible>0&&geometry.visible<=8&&geometry.scroll>0&&geometry.stable,kind+' '+width+' '+JSON.stringify(geometry));
    if(label==='month')await capture(page,'ij-'+kind+'-month');
    await act(scope.first());
    await read(expected);
    await act(scope.last());
    await open('#'+kind+'-detail-close');
   }
   try{
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
    await page.route('**/api/places',async route=>{
     const response=await route.fetch();
     const data=await response.json();
     data.places.find(place=>place.location==='Park').address='合成地址测试'.repeat(55);
     await route.fulfill({response,json:data});
    });
    // Open an empty source through the same dialog entry functions used by review.
    await page.route('**/app.js',async route=>{
     const response=await route.fetch();
     const script=await response.text();
     await route.fulfill({response,body:script+`
globalThis.openEmptyScope = kind => kind === 'place'
 ? showAnnualPlace('Park', { source: { rows: [] } })
 : openPartnerDetails('ScopePartner', { source: { rows: [] } });
`});
    });
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    await open('#events [data-event-detail]');
    for(const kind of ['place','partner']){
     await open('#event-detail-dialog [data-event-'+kind+']');
     await verify(kind,days.slice(1),'home');
    }
    await open('#event-detail-close');
    await open('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"], #annual');
    await page.locator('#annual-year-select').selectOption('2024');
    await open('[data-annual-stat="places"]');
    await open('[data-annual-month="0"]');
    await open('[data-annual-month-place]');
    await verify('place',days.slice(1,-1),'month');
    await open('#annual-top-places [data-annual-place]');
    await verify('place',days.slice(1),'year ranking');
    await open('[data-annual-stat="partners"]');
    await open('[data-annual-month-partner]');
    await verify('partner',days.slice(1,-1),'month');
    await open('#annual-partner-body [data-annual-partner]');
    await verify('partner',days.slice(1),'year ranking');
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2023-12-31');
    await page.locator('#annual-range-to').fill('2024-01-03');
    await open('#annual-partner-body [data-annual-partner]');
    await verify('partner',days.slice(0,4),'cross-year');
    await open('[data-annual-stat="places"]');
    await open('#annual-top-places [data-annual-place]');
    await verify('place',days.slice(0,4),'cross-year');
    await page.locator('#annual-range-to').fill('2024-02-01');
    await open('#annual-top-places [data-annual-place]');
    await verify('place',days,'same range');
    await open('[data-annual-stat="partners"]');
    await open('#annual-partner-body [data-annual-partner]');
    await verify('partner',days,'same range');
    for(const kind of ['place','partner']){
     await page.evaluate(kind=>globalThis.openEmptyScope(kind),kind);
     await verify(kind,[],'empty source');
    }
   }finally{await page.close();}
  }
  console.log('I/J scope dialogs ok');
 }else if(process.argv.includes('--partner-scroll')){
  let index=0;
  const ics=syntheticReviewIcs().replace('END:VCALENDAR',Array.from({length:48},()=>{
   const id=++index;
   return ['BEGIN:VEVENT','UID:long-'+id,'DTSTART:202406'+String(1+id%27).padStart(2,'0')+'T120000Z',
    'SUMMARY:共同事件'+id,'LOCATION:合成地点1','DESCRIPTION:Partner: 长列表同伴','END:VEVENT'].join('\r\n');
  }).join('\r\n')+'\r\nEND:VCALENDAR');
   for(const [width,height] of [[1280,800],[390,800],[320,800],[844,390],[320,568]]){
   const touch=width<720||height<=540;
   const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
   page.setDefaultTimeout(8000);
   try{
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
    const press=async locator=>touch?locator.tap():locator.click();
    const readDialog=async(prefix)=>{
     return page.evaluate((prefix)=>{
      const dialog=document.querySelector('#'+prefix+'-detail-dialog'), body=document.querySelector('#'+prefix+'-detail-body'), summary=body.querySelector('.places-detail-summary'), range=body.querySelector('.places-detail-counts');
      const list=(prefix==='partner'?body.querySelector('#partner-events-list'):body.querySelector('.places-detail-events .places-events'));
      const dbox=dialog.getBoundingClientRect(), sbox=summary.getBoundingClientRect(), lbox=list.getBoundingClientRect(), rbox=range.getBoundingClientRect();
      const rows=[...list.querySelectorAll('.places-event')];
      const visible=rows.filter(row=>{const b=row.getBoundingClientRect();return b.top>=lbox.top-1&&b.bottom<=lbox.bottom+1;}).length;
      const first=rows[0]?.getBoundingClientRect();
      return {
       rows:rows.length,
       loadMore:body.querySelectorAll('[data-partner-more],[data-insight-more-events]').length,
       overflowY:getComputedStyle(list).overflowY,
       scrollable:list.scrollHeight>list.clientHeight+1,
       visible,
       rowHeight:first?.height||0,
       room:lbox.height,
       buttonsVisible:!!summary.querySelector('[data-visit-scope],[data-partner-scope]')?.getClientRects().length,
       rangeVisible:!!range.getClientRects().length,
       rangeText:range.textContent.trim(),
       summaryInside:sbox.top>=dbox.top-1&&sbox.bottom<=dbox.bottom+1,
       listInside:lbox.top>=sbox.bottom-1&&lbox.bottom<=dbox.bottom+1,
       dialogFits:dialog.scrollWidth<=dialog.clientWidth+1,
      };
     },prefix);
    };
    await fit('#annual-overview');
    await fit('.annual-memory-panel');
    await page.locator('[data-annual-stat="places"]').click();
    await fit('.annual-first-places');
    assert.equal(await page.locator('.annual-first-places').count(),1);
    await page.locator('[data-annual-stat="partners"]').click();
    const entry=page.locator('[data-annual-partner="长列表同伴"]');
    await entry.waitFor();
    await press(entry);
    await page.waitForSelector('#partner-detail-dialog[open]');
    assert.equal(await page.locator('#partner-detail-filter').isVisible(),true,'partner popup keeps the header filter button');
    const partner=await readDialog('partner');
    assert.equal(partner.rows,48,'partner dialog renders every shared event at '+width+'px');
    assert.equal(partner.loadMore,0,'partner dialog drops load-more buttons at '+width+'px');
    assert.equal(partner.overflowY,'auto','partner event list is vertically scrollable at '+width+'px');
    assert.ok(partner.scrollable,'partner event list overflows into a scroller at '+width+'px');
    assert.ok(partner.rows>partner.visible,'partner dialog shows only the visible slice at '+width+'px');
    const maxRows=height<=440?4:height<=600?5:8;
    assert.ok(partner.visible<=maxRows,'partner dialog keeps at most '+maxRows+' visible rows at '+width+'x'+height);
    assert.ok(partner.visible>=1,'partner dialog keeps at least one visible row at '+width+'x'+height);
    assert.ok(partner.buttonsVisible&&partner.rangeVisible&&partner.summaryInside,'partner scope buttons and range stay visible at '+width+'x'+height);
    assert.match(partner.rangeText,/^2024\/06\/01 至 2024\/06\/27$/,'partner summary keeps the shared-day count and unified range');
    const placesTitle=page.locator('#partner-places-title');
    assert.match(await placesTitle.textContent(),/^相关地点：1 个$/,'partner popup shows the distinct place total');
    await page.locator('#partner-events-list').evaluate(node=>{node.scrollTop=node.scrollHeight;});
    assert.ok(await page.locator('#partner-events-list').evaluate(node=>node.scrollTop>0),'partner event list scrolls to its end at '+width+'px');
    const placeEntry=page.locator('#partner-places-list [data-partner-place]').first();
    await press(placeEntry);
    await page.waitForSelector('#place-detail-dialog[open]');
    const place=await readDialog('place');
    assert.equal(place.rows,48,'place dialog renders every visit event at '+width+'px');
    assert.equal(place.loadMore,0,'place dialog drops load-more buttons at '+width+'px');
    assert.equal(place.overflowY,'auto','place event list is vertically scrollable at '+width+'px');
    assert.ok(place.scrollable,'place event list overflows into a scroller at '+width+'px');
    assert.ok(place.visible<=maxRows,'place dialog keeps at most '+maxRows+' visible rows at '+width+'x'+height);
    assert.ok(place.visible>=1,'place dialog keeps at least one visible row at '+width+'x'+height);
    assert.ok(place.buttonsVisible&&place.rangeVisible&&place.summaryInside&&place.listInside,'place buttons and range stay visible above the list at '+width+'x'+height);
    assert.match(place.rangeText,/^2024\/06\/01 至 2024\/06\/27$/,'place summary keeps the visit count and unified range');
    await page.locator('#place-detail-body [data-visit-scope-key="all"]').click();
    assert.equal(await page.locator('#place-detail-body [data-visit-scope-key="all"]').getAttribute('aria-pressed'),'true');
    await page.locator('#place-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    await page.waitForFunction(()=>document.activeElement?.matches('#partner-places-list [data-partner-place]'));
    await page.locator('#partner-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
    await page.waitForFunction(()=>document.activeElement?.matches('#annual-partner-body [data-annual-partner="长列表同伴"]'));
   }finally{await page.close();}
  }
}else if(process.argv.includes('--shared-controls')){
  for(const width of [1366,390])for(const colorScheme of ['light','dark']){
   const p=await browser.newPage({viewport:{width,height:844},colorScheme,hasTouch:width<500});
   try{
    p.setDefaultTimeout(15000);
    p.setDefaultNavigationTimeout(30000);
    await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
    await p.goto(origin,{waitUntil:'domcontentloaded'});
    await p.locator('#showsearch').waitFor();
    for(const reducedMotion of ['no-preference','reduce']){
     await p.emulateMedia({reducedMotion});
     const counts=await p.evaluate(()=>{
      const toggle=document.querySelector('#toggle-drawer');
      toggle.click();toggle.click();toggle.click();
      const tabs=document.querySelectorAll('[data-panel]');
      tabs[1].click();tabs[0].click();tabs[2].click();
      const animations=sel=>document.querySelector(sel).getAnimations().filter(a=>a.constructor.name==='Animation').length;
      const result=[animations('[data-content="rank"]'),animations('#drawer-scrim')];
      toggle.click();
      return result;
     });
     assert.deepEqual(counts,reducedMotion==='reduce'?[0,0]:[1,width<500?1:0]);
    }
    const sizes=await p.evaluate(()=>{
     const result=[];
     for(const id of ['event-detail','partner-detail','place-detail','trip','report-preview']){
      const b=document.getElementById(id+'-close'),d=b.closest('dialog');
      d.showModal();
      result.push([id,b.offsetWidth,b.offsetHeight,b.querySelector('svg').getBoundingClientRect().width]);
      d.close();
     }
     return result;
    });
    for(const [id,...size] of sizes){
     const mobileTrip=id==='trip'&&width<=650;
     assert.deepEqual(size,mobileTrip?[0,0,0]:[36,36,18],id+' close at '+width);
    }
    const hit=sel=>p.locator(sel).evaluate(b=>{
     const r=b.getBoundingClientRect();
     return [r.width,r.height,b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    });
    await p.click('#showsearch');
    assert.ok(await p.isHidden('#event-search-clear'));
    await p.fill('#search','Test');await p.press('#search','Enter');
    await p.fill('#search','draft');
    const box=await hit('#event-search-clear');
    assert.deepEqual(box,[32,36,true]);
    await p.click('#event-search-clear');
    assert.match(await p.locator('#filter-dock-items').textContent(),/Test/);
    // Hold each independent refresh until a real result is focused.
    const pending=new Map();
    if(width===390){
     for(const file of ['pinyin-pro.mjs','city-index.json','world.topo.json']){
      let receive;
      pending.set(file,new Promise(resolve=>{receive=resolve;}));
      await p.route('**/'+file,route=>receive(route),{times:1});
     }
    }
    await p.reload({waitUntil:'domcontentloaded'});
    await p.locator('#showsearch').waitFor();
    if(width<500)await p.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
    await p.locator('#insight-sort').waitFor({state:'attached'});
    await setPlaceSearch(p,true);
    assert.ok(await p.isHidden('#insight-search-clear'));
    const more=p.locator('[data-insight-more-search]');
    const rows=p.locator('#places-body .places-item .places-main');
    if(width===390){
     const scroll=()=>p.evaluate(()=>window.scrollY);
     const refresh=async(file,target)=>{
      const old=await rows.first().elementHandle();
      const before=await scroll(),count=await rows.count();
      const route=await Promise.race([
       pending.get(file),
       new Promise((_,reject)=>setTimeout(()=>reject(Error('Missing '+file)),15000).unref()),
      ]);
      await route.continue();
      await p.waitForFunction(row=>!row.isConnected,old);
      assert.equal(await rows.count(),count,file+' keeps loaded pages');
      assert.equal(await scroll(),before,file+' keeps scroll');
      assert.ok(await target.evaluate(el=>el===document.activeElement),file+' preserves focus');
     };
     await p.fill('#insight-search','Probe26x');
     await more.focus();
     await more.scrollIntoViewIfNeeded();
     assert.ok(await scroll()>0);
     if(colorScheme==='light')await refresh('pinyin-pro.mjs',more);
     await more.press('Enter');
     const last=rows.nth(25);
     await last.waitFor();
     const key=await last.getAttribute('data-insight-open');
     if(colorScheme==='dark')await refresh('pinyin-pro.mjs',last);
     await refresh('city-index.json',last);
     assert.equal(await last.getAttribute('data-insight-open'),key);
     const outside=p.locator('#places-search');
     await outside.focus();
     await refresh('world.topo.json',outside);
    }
    for(const total of controlSizes){
     await p.fill('#insight-search','Probe'+total+'x');
     await p.locator('#insight-search-clear').click({trial:true});
     assert.deepEqual(await hit('#insight-search-clear'),box,width+' '+colorScheme+' '+total);
     assert.equal(await rows.count(),25);
     for(let n=25;n<total;n+=25){
      await more.focus();
      const top=()=>p.locator('#places-body .places-scroll').evaluate(el=>el.scrollTop);
      const before=await top();
      await more.press('Enter');
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(await rows.count(),Math.min(total,n+25),[width,colorScheme,total,n].join(' '));
      const target=n+25<total?more:rows.nth(n);
      assert.ok(await target.evaluate(el=>el===document.activeElement),[width,total,n,await p.evaluate(()=>document.activeElement.outerHTML.slice(0,90))].join(' '));
      assert.equal(await top(),before);
     }
     assert.equal(await more.count(),0);
    }
    await p.click('#insight-search-clear');
    assert.ok(await p.isHidden('#insight-search-clear'));
    assert.equal(await p.evaluate(()=>document.activeElement.id),'insight-search');
    await setPlaceSearch(p,false);
    const ordinary=p.locator('[data-insight-more-places]');
    await ordinary.focus();
    await p.keyboard.press('Enter');
    assert.ok(await ordinary.evaluate(el=>el===document.activeElement));
    await p.locator('#places-search').focus();
    await ordinary.evaluate(el=>el.click());
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await p.evaluate(()=>document.activeElement.id),'places-search');
   }finally{await p.close()}
  }
  console.log('shared controls ok: 4 viewport/theme combinations, 25/26/50/51/60 places');
 }else if(process.argv.includes('--annual-perf')){
  const pad=value=>String(value).padStart(2,'0');
  const perfIcs=count=>{
   const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic annual perf//EN'];
   for(let i=0;i<count;i++){
    const year=2024+(i%2),month=(Math.floor(i/2)%12)+1,day=1+(Math.floor(i/24)%28);
    const date=year+pad(month)+pad(day);
    rows.push('BEGIN:VEVENT','UID:perf-'+i,'DTSTART:'+date+'T100000Z','DTEND:'+date+'T110000Z','SUMMARY:Perf event '+i,'LOCATION:Place '+(i%5),'DESCRIPTION:Partner: P'+(i%5),'END:VEVENT');
   }
   rows.push('END:VCALENDAR');
   return rows.join('\r\n');
  };
  const median=values=>{const sorted=[...values].sort((a,b)=>a-b),middle=sorted.length>>1;return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;};
  for(const count of [1000,10000]){
   const page=await browser.newPage({viewport:{width:1280,height:900}});
   try{
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:perfIcs(count)}));
    await page.clock.setFixedTime(new Date(2026,5,14,12));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:30000});
    await page.locator('#annual').click();
    await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stats'),null,{timeout:30000});
    const rounds=[];
    for(let round=0;round<5;round++){
     const year=round%2?2024:2025;
     const record=await page.evaluate(async year=>{
      const start=performance.now();
      const select=document.querySelector('#annual-year-select');
      select.value=String(year);
      select.dispatchEvent(new Event('change',{bubbles:true}));
      const sync=performance.now()-start;
      const first=await new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-start)));
      const second=await new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-start)));
      return {year,sync,first,second};
     },year);
     rounds.push(record);
    }
    const summary={count,medianSync:Math.round(median(rounds.map(r=>r.sync))*10)/10,medianSecond:Math.round(median(rounds.map(r=>r.second))*10)/10,rounds:rounds.map(r=>({sync:Math.round(r.sync*10)/10,second:Math.round(r.second*10)/10}))};
    console.log('annual perf '+JSON.stringify(summary));
    assert.ok(summary.medianSync>0&&summary.medianSync<2000,'annual year switch median stays bounded at '+count+' events');
    await page.locator('[data-annual-stat="events"]').click();
    await page.locator('#annual-detail').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-month-detail').isHidden(),true,'overview keeps month details hidden until a month is selected');
    await page.locator('#annual-months button').first().click();
    await page.locator('#annual-month-detail').waitFor({state:'visible'});
   }finally{await page.close();}
  }
  console.log('annual perf ok');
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
 }else if(process.argv.includes('--layout-dates')){
  const pad=value=>String(value).padStart(2,'0');
  const layoutRows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic layout and dates//EN'];
  layoutRows.push(
   'BEGIN:VEVENT','UID:layout-earliest','DTSTART:20220609T160000Z','DTEND:20220609T170000Z','SUMMARY:最早本地日','LOCATION:Layout place 0','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-allday','DTSTART;VALUE=DATE:20220610','DTEND;VALUE=DATE:20220611','SUMMARY:最早全天','LOCATION:Layout place 1','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-cross','DTSTART:20220611T100000Z','DTEND:20220613T100000Z','SUMMARY:跨日事件','LOCATION:Layout place 2','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-cancelled','DTSTART:20210101T100000Z','STATUS:CANCELLED','SUMMARY:已取消旧事件','LOCATION:Layout place 3','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-future','DTSTART:20300101T100000Z','SUMMARY:未来事件','LOCATION:Layout place 4','END:VEVENT',
  );
  for(let i=0;i<80;i++){
   const day=new Date(Date.UTC(2026,4,1+(i%45)));
   const date=day.getUTCFullYear()+pad(day.getUTCMonth()+1)+pad(day.getUTCDate());
   layoutRows.push('BEGIN:VEVENT','UID:layout-'+i,'DTSTART;VALUE=DATE:'+date,'DTEND;VALUE=DATE:'+date,'SUMMARY:合成布局事件 '+i,'LOCATION:Layout place '+(i%48),'DESCRIPTION:Partner: Layout partner '+(i%4),'END:VEVENT');
  }
  layoutRows.push('END:VCALENDAR');
  const layoutIcs=layoutRows.join('\r\n');
  const layoutPlaces=Array.from({length:48},(_,i)=>({
   location:'Layout place '+i,address:'合成地址 '+(i+1),adcode:'',lat:String(31.2+(i%8)*0.02),lon:String(121.4+(i%6)*0.02),datum:'wgs84',type:'other',valid:'',aliases:'',business_area:'',
  }));
  const routeLayout=async(p,getBody)=>{
   await p.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:getBody()}));
   await p.route('**/api/places',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.places=[...(data.places||[]),...layoutPlaces];
    await route.fulfill({response,json:data});
   });
  };
  const rootMetrics=p=>p.evaluate(()=>{
   const root=document.documentElement;
   window.scrollTo({top:99999,behavior:'instant'});
   const scrollY=window.scrollY;
   window.scrollTo({top:0,behavior:'instant'});
   const box=selector=>{
    const el=document.querySelector(selector);
    return el?{scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollTop:el.scrollTop}:null;
   };
   return {scrollHeight:root.scrollHeight,innerHeight,scrollY,overview:box('.home-overview'),placesPane:box('.places-pane'),eventList:box('#eventlist-body'),placesScroll:box('#places .places-scroll')};
  });
  const assertNoRootScroll=async(p,label)=>{
   const metrics=await rootMetrics(p);
   assert.ok(metrics.scrollHeight<=metrics.innerHeight+1,label+': desktop root scroll range stays within the viewport: '+JSON.stringify(metrics));
   assert.equal(metrics.scrollY,0,label+': desktop window cannot scroll into blank space');
   return metrics;
  };
  const page=await browser.newPage({viewport:{width:1440,height:900},timezoneId:'Asia/Shanghai'});
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date('2026-06-14T04:00:00Z'));
  let calendarBody=layoutIcs;
  await routeLayout(page,()=>calendarBody);
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
  await page.locator('#events .event').first().waitFor();
  await page.locator('#places [data-insight-open]').first().waitFor({timeout:12000});
  assert.equal(await page.locator('#from').getAttribute('min'),'2022-06-10','range start min uses the earliest valid event local date');
  assert.equal(await page.locator('#from').getAttribute('max'),'2026-06-14','range start max uses the latest valid event local date');
  assert.equal(await page.locator('#to').getAttribute('max'),'2026-06-14','range end max shares the same upper bound');
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),'2022-06-10','annual custom start shares the same min date');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),'2026-06-14','annual custom start shares the same max date');
  assert.equal(await page.locator('#annual-range-to').getAttribute('max'),'2026-06-14','annual custom end shares the same max date');
  const initial=await assertNoRootScroll(page,'initial desktop');
  assert.ok(initial.overview.scrollHeight>initial.overview.clientHeight+50,'long event content still scrolls inside the overview');
  assert.ok(initial.placesPane.scrollHeight>initial.placesPane.clientHeight+50,'long place list still scrolls inside the places pane');
  const placesPaneEnd=await page.evaluate(()=>{
   const pane=document.querySelector('.places-pane');
   const rows=[...document.querySelectorAll('#places [data-insight-open]')];
   const last=rows.at(-1);
   pane.scrollTop=pane.scrollHeight;
   const paneBox=pane.getBoundingClientRect(),lastBox=last.getBoundingClientRect();
   return {rows:rows.length,scrollTop:pane.scrollTop,max:pane.scrollHeight-pane.clientHeight,reachable:lastBox.top>=paneBox.top-1&&lastBox.bottom<=paneBox.bottom+1};
  });
  assert.ok(placesPaneEnd.rows>10&&placesPaneEnd.scrollTop>0,'place pane reaches its own scroll range');
  assert.ok(Math.abs(placesPaneEnd.scrollTop-placesPaneEnd.max)<=2&&placesPaneEnd.reachable,'place list reaches its last item without root overflow');
  await assertNoRootScroll(page,'after place pane scroll');
  await page.locator('#collapse-timeline').click();
  await page.waitForFunction(()=>!document.querySelector('#timeline-body').hidden);
  await page.waitForTimeout(250);
  const timelineExpanded=await assertNoRootScroll(page,'timeline expanded');
  assert.ok(timelineExpanded.eventList.scrollHeight>timelineExpanded.eventList.clientHeight+50,'timeline expansion gives the event list its own scroll');
  const eventEnd=await page.evaluate(()=>{
   const list=document.querySelector('#eventlist-body');
   const events=[...document.querySelectorAll('#events .event')];
   const last=events.at(-1);
   list.scrollTop=list.scrollHeight;
   const listBox=list.getBoundingClientRect(),lastBox=last.getBoundingClientRect();
   return {scrollTop:list.scrollTop,max:list.scrollHeight-list.clientHeight,reachable:lastBox.top>=listBox.top-1&&lastBox.bottom<=listBox.bottom+1};
  });
  assert.ok(eventEnd.scrollTop>0&&Math.abs(eventEnd.scrollTop-eventEnd.max)<=2&&eventEnd.reachable,'event list reaches its last item without root overflow');
  await assertNoRootScroll(page,'after event list scroll');
  await page.locator('#collapse-map').click();
  await page.waitForFunction(()=>!document.querySelector('#map-body').hidden);
  await page.waitForFunction(()=>document.querySelector('#map .leaflet-control-zoom-in'),null,{timeout:8000});
  const mapZoom=page.locator('#map .leaflet-control-zoom-in');
  assert.equal(await mapZoom.count(),1,'map zoom control stays available in the desktop split layout');
  await mapZoom.click();
  const bothExpanded=await assertNoRootScroll(page,'map expanded');
  assert.ok(bothExpanded.placesScroll.scrollHeight>bothExpanded.placesScroll.clientHeight+50,'map expansion gives the places list its own scroll');
  const placesEnd=await page.evaluate(()=>{
   const list=document.querySelector('#places .places-scroll');
   const rows=[...document.querySelectorAll('#places [data-insight-open]')];
   const last=rows.at(-1);
   list.scrollTop=list.scrollHeight;
   const listBox=list.getBoundingClientRect(),lastBox=last.getBoundingClientRect();
   return {scrollTop:list.scrollTop,max:list.scrollHeight-list.clientHeight,reachable:lastBox.top>=listBox.top-1&&lastBox.bottom<=listBox.bottom+1};
  });
  assert.ok(placesEnd.scrollTop>0&&Math.abs(placesEnd.scrollTop-placesEnd.max)<=2&&placesEnd.reachable,'places list reaches its last item without root overflow');
  await assertNoRootScroll(page,'after places list scroll');
  const anchoredScroll=await page.evaluate(()=>({
   events:document.querySelector('#eventlist-body').scrollTop,
   places:document.querySelector('#places .places-scroll').scrollTop,
  }));
  await page.locator('#places [data-insight-open]').last().click();
  await page.waitForSelector('#place-detail-dialog[open]');
  await page.locator('#place-detail-close').click();
  await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
  await assertNoRootScroll(page,'after place pop-up');
  assert.equal(await page.locator('#eventlist-body').evaluate(node=>node.scrollTop),anchoredScroll.events,'closing a place pop-up keeps the event list scroll');
  assert.equal(await page.locator('#places .places-scroll').evaluate(node=>node.scrollTop),anchoredScroll.places,'closing a place pop-up keeps the places list scroll');
  await page.locator('#annual').click();
  await page.waitForSelector('#annual-review[open]');
  await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat'));
  await page.evaluate(()=>{document.querySelector('#annual-review').scrollTop=260;});
  await page.locator('#annual-close').click();
  await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open);
  await assertNoRootScroll(page,'after annual review');
  assert.equal(await page.locator('#eventlist-body').evaluate(node=>node.scrollTop),anchoredScroll.events,'closing the annual review keeps the event list scroll');
  assert.equal(await page.locator('#places .places-scroll').evaluate(node=>node.scrollTop),anchoredScroll.places,'closing the annual review keeps the places list scroll');
  await page.setViewportSize({width:1440,height:500});
  await page.waitForTimeout(300);
  const shortWindow=await assertNoRootScroll(page,'short desktop window');
  assert.ok(shortWindow.eventList.scrollHeight>shortWindow.eventList.clientHeight+50,'short desktop window keeps the list scroll');
  await page.setViewportSize({width:1440,height:900});
  await page.waitForTimeout(200);
  for(const [label,options,checkMobile] of [
   ['mobile',{viewport:{width:390,height:844},hasTouch:true,isMobile:true},true],
   ['stacked zoomed desktop',{viewport:{width:1024,height:768}},false],
  ]){
   const other=await browser.newPage(options);
   other.setDefaultTimeout(8000);
   await other.clock.setFixedTime(new Date('2026-06-14T04:00:00Z'));
   await routeLayout(other,()=>layoutIcs);
   await other.goto(origin);
   await other.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await other.locator('#events .event').first().waitFor();
   const layout=await other.evaluate(()=>{
    const root=document.documentElement;
    window.scrollTo({top:99999,behavior:'instant'});
    const scrollY=window.scrollY;
    window.scrollTo({top:0,behavior:'instant'});
    const nav=document.querySelector('.mobile-nav[data-mobile-view="home"]');
    return {scrollHeight:root.scrollHeight,innerHeight,scrollY,navPosition:nav?getComputedStyle(nav).position:''};
   });
   assert.ok(layout.scrollHeight>layout.innerHeight+1,label+' keeps legitimate page scroll range');
   assert.ok(layout.scrollY>0,label+' can still scroll its page content');
   if(checkMobile) assert.equal(layout.navPosition,'fixed','mobile bottom navigation stays fixed');
   await other.close();
  }
  // Range start clamping, equal boundary, saved-view restore and refresh/empty updates.
  await page.locator('#timeline-range').click();
  await page.waitForSelector('#timeline-range-dialog[open]');
  await page.fill('#from','2024-01-01');
  await page.fill('#to','2024-12-31');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2024/01/01~2024/12/31');
  assert.equal(await page.locator('#from').getAttribute('min'),'2022-06-10','narrowing the current range never raises the calendar min');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-09');
  await page.fill('#to','2022-06-20');
  await page.locator('#from').dispatchEvent('change');
  assert.equal(await page.locator('#from').inputValue(),'2022-06-10','manual earlier start clamps to the min date');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2022/06/20');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-01');
  await page.fill('#to','2022-06-20');
  await page.locator('#from').blur();
  assert.equal(await page.locator('#from').inputValue(),'2022-06-10','blurring a typed earlier start clamps to the min date');
  await page.locator('#timeline-range-cancel').click();
  await page.locator('#timeline-range').click();
  await page.waitForSelector('#timeline-range-dialog[open]');
  assert.deepEqual((await page.locator('.timeline-range-fields label').allInnerTexts()).map(text=>text.trim()),['开始日期','结束日期'],'range dialog labels use the shared start/end wording');
  assert.match(await page.locator('#range-draft-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'opening the range dialog shows the effective bounds');
  assert.equal(await page.locator('[data-range-day="2022-06-09"]').isDisabled(),true,'calendar days before min are disabled');
  assert.equal(await page.locator('[data-range-day="2022-06-09"]').getAttribute('aria-disabled'),'true','out-of-range calendar days expose aria-disabled');
  assert.equal(await page.locator('#range-month-prev').isDisabled(),true,'previous month is disabled in the min month');
  assert.equal(await page.locator('[data-range-day="2022-06-11"]').isDisabled(),false,'in-range calendar days stay selectable');
  await page.locator('[data-range-day="2022-06-11"]').click();
  assert.match(await page.locator('#range-draft-status').textContent(),/已选 2022\/06\/11/,'first calendar endpoint shows the anchor prompt');
  await page.locator('[data-range-day="2022-06-11"]').focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.rangeDay),'2022-06-10','arrow key stops on the earliest selectable date');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.rangeDay),'2022-06-10','arrow key never focuses a date before min');
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2022-06-10','2022-06-20'],'keyboard navigation never selects an out-of-range date');
  await page.locator('[data-range-day="2022-06-13"]').click();
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2022-06-11','2022-06-13'],'in-range calendar endpoints fill the range');
  await page.locator('#timeline-range-cancel').click();
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-10');
  await page.fill('#to','2022-06-10');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2022/06/10');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-01');
  await page.fill('#to','2022-06-05');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2022/06/10');
  assert.equal(await page.locator('#timeline-range-error').isVisible(),false,'clamping a wholly early range keeps a valid start/end order');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-10');
  await page.fill('#to','2030-01-01');
  assert.equal(await page.locator('#to').inputValue(),'2026-06-14','typing or pasting a late end clamps to the max date');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2026/06/14');
  await page.locator('#timeline-range').click();
  await page.fill('#to','2026-01-01');
  await page.fill('#from','2030-01-01');
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2026-06-14','2026-06-14'],'clamping a late start does not invert start and end');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2026/06/14~2026/06/14');
  await page.locator('#timeline-range').click();
  await page.waitForSelector('#timeline-range-dialog[open]');
  assert.equal(await page.locator('[data-range-day="2026-06-20"]').isDisabled(),true,'calendar days after max are disabled');
  assert.equal(await page.locator('[data-range-day="2026-06-20"]').getAttribute('aria-disabled'),'true');
  assert.equal(await page.locator('#range-month-next').isDisabled(),true,'next month is disabled in the max month');
  assert.equal(await page.locator('[data-range-day="2026-06-14"]').isDisabled(),false,'the max date stays selectable');
  await page.locator('[data-range-day="2026-06-10"]').click();
  assert.match(await page.locator('#range-draft-status').textContent(),/已选 2026\/06\/10/,'calendar selection starts from an in-range day');
  await page.locator('[data-range-day="2026-06-13"]').click();
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2026-06-10','2026-06-13'],'upper calendar selection fills the range without inversion');
  await page.locator('#timeline-range-cancel').click();
  await page.locator('#annual').click();
  await page.waitForSelector('#annual-review[open]');
  await page.waitForFunction(()=>!document.querySelector('#annual-year-select')?.disabled);
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),'2022-06-10','annual custom start keeps the shared min');
  await page.locator('#annual-year-select').selectOption('range');
  await page.waitForFunction(()=>!document.querySelector('#annual-range-controls').hidden);
  assert.deepEqual((await page.locator('.annual-range-dates label').allInnerTexts()).map(text=>text.trim()),['开始日期','结束日期'],'annual custom labels use the shared start/end wording');
  const dateFieldStyles=await page.evaluate(()=>{
   const read=selector=>{
    const label=document.querySelector(selector),input=label?.querySelector('input');
    if(!label||!input)return null;
    const labelStyle=getComputedStyle(label),inputStyle=getComputedStyle(input);
    return {display:labelStyle.display,fontSize:labelStyle.fontSize,color:labelStyle.color,rowGap:labelStyle.rowGap,marginTop:labelStyle.marginTop,inputMarginTop:inputStyle.marginTop};
   };
   return {range:read('.timeline-range-fields label'),annual:read('.annual-range-dates label')};
  });
  assert.deepEqual(dateFieldStyles.annual,dateFieldStyles.range,'annual custom date labels reuse the range field typography and layout');
  assert.equal(dateFieldStyles.annual.inputMarginTop,'0px','date inputs do not stack an extra margin below the label gap');
  assert.match(await page.locator('#annual-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'annual custom mode shows the effective bounds');
  await page.locator('#annual-range-from').fill('2022-06-09');
  await page.locator('#annual-range-to').fill('2022-06-20');
  await page.locator('#annual-range-from').dispatchEvent('change');
  assert.equal(await page.locator('#annual-range-from').inputValue(),'2022-06-10','annual custom start clamps to the min date');
  assert.match(await page.locator('#annual-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'annual custom clamp keeps visible bounds feedback');
  await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat[data-annual-stat="events"] b')?.textContent==='3');
  await page.locator('#annual-range-from').fill('2022-06-01');
  await page.locator('#annual-range-to').fill('2022-06-05');
  await page.locator('#annual-range-to').dispatchEvent('change');
  assert.deepEqual([await page.locator('#annual-range-from').inputValue(),await page.locator('#annual-range-to').inputValue()],['2022-06-10','2022-06-10'],'annual custom early range clamps without inversion');
  assert.match(await page.locator('#annual-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'annual custom clamp feedback stays visible after change');
  assert.ok(!(await page.locator('#annual-body').innerText()).includes('请选择有效的起止日期'),'annual custom range still renders after clamping');
  await page.locator('#annual-range-from').fill('2022-06-01');
  await page.locator('#annual-range-to').fill('2030-01-01');
  await page.locator('#annual-range-to').dispatchEvent('input');
  assert.deepEqual([await page.locator('#annual-range-from').inputValue(),await page.locator('#annual-range-to').inputValue()],['2022-06-10','2026-06-14'],'annual custom pasted late range clamps to both bounds');
  await page.locator('#annual-close').click();
  await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open);
  await page.evaluate(()=>localStorage.setItem('atlas-saved-views-v1',JSON.stringify([{name:'旧范围',range:['2021-01-01','2030-01-01'],criteria:[],recent:false}])));
  await page.evaluate(()=>document.getElementById('saved-views').click());
  await page.waitForSelector('#saved-dialog[open]');
  await page.locator('[data-view-open="0"]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2026/06/14');
  assert.ok(!(await page.locator('#saved-dialog').evaluate(dialog=>dialog.open)),'saved view restores and closes with a clamped range');
  const refreshCalendar=async()=>{
   await page.waitForFunction(()=>{const button=document.querySelector('[data-meta="calendar"]');return button&&!button.disabled;});
   await page.evaluate(()=>document.querySelector('[data-meta="calendar"]').click());
  };
  const refreshedIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic refreshed//EN','BEGIN:VEVENT','UID:refreshed','DTSTART;VALUE=DATE:20230305','DTEND;VALUE=DATE:20230306','SUMMARY:刷新后的最早事件','END:VEVENT','END:VCALENDAR'].join('\r\n');
  calendarBody=refreshedIcs;
  await refreshCalendar();
  await page.waitForFunction(()=>document.querySelector('#from')?.getAttribute('min')==='2023-03-05',null,{timeout:8000});
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),'2023-03-05','calendar refresh updates both start mins');
  assert.equal(await page.locator('#from').getAttribute('max'),'2023-03-05','calendar refresh updates the shared max');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),'2023-03-05','calendar refresh updates annual max');
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2023/03/05~2023/03/05');
  calendarBody=['BEGIN:VCALENDAR','VERSION:2.0','END:VCALENDAR'].join('\r\n');
  await refreshCalendar();
  await page.waitForFunction(()=>!document.querySelector('#from')?.hasAttribute('min'),null,{timeout:8000});
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),null,'empty calendar clears stale min on both controls');
  assert.equal(await page.locator('#from').getAttribute('max'),null,'empty calendar clears stale max on calendar controls');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),null,'empty calendar clears stale max on annual controls');
  calendarBody=refreshedIcs;
  await refreshCalendar();
  await page.waitForFunction(()=>document.querySelector('#from')?.getAttribute('min')==='2023-03-05',null,{timeout:8000});
  calendarBody=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic future only//EN','BEGIN:VEVENT','UID:future-only','DTSTART;VALUE=DATE:20300101','DTEND;VALUE=DATE:20300102','SUMMARY:只有未来事件','END:VEVENT','END:VCALENDAR'].join('\r\n');
  await refreshCalendar();
  await page.waitForFunction(()=>!document.querySelector('#from')?.hasAttribute('min'),null,{timeout:8000});
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),null,'future-only data does not become a lower bound');
  assert.equal(await page.locator('#from').getAttribute('max'),null,'future-only data does not become an upper bound');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),null,'future-only annual data clears both bounds');
  await page.close();
  console.log('layout and date min ok');
 }else if(process.argv.includes('--gh-inline')){
  const name='合成超长同伴姓名'.repeat(9);
  const extra=[2023,2024].flatMap(year=>['BEGIN:VEVENT','UID:past-'+year,
   'DTSTART;VALUE=DATE:'+year+'1231','SUMMARY:Synthetic '+year,'LOCATION:Park',
   'DESCRIPTION:Partner: '+name,'END:VEVENT']).join('\r\n');
  const ics=syntheticReviewIcs().replace('END:VCALENDAR',extra+'\r\nEND:VCALENDAR');
  const stale=[];
  for(const [width,height] of [[375,812],[402,874],[874,402],[1280,800]]){
   const touch=width!==1280;
   const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,colorScheme:process.env.ATLAS_TEST_COLOR||'light',reducedMotion:'reduce'});
   page.setDefaultTimeout(7000);
   const tap=node=>touch?node.tap():node.click();
   const click=selector=>tap(page.locator(selector).filter({visible:true}).first());
   const panel=page.locator('#annual-drilldown');
   const sample=selectors=>page.evaluate(selectors=>Object.fromEntries(selectors.map(selector=>{
    const el=document.querySelector(selector);
    if(!el)return [selector,null];
    const css=getComputedStyle(el);
    return [selector,[css.fontSize,css.lineHeight,css.gap,css.paddingBlockStart,css.paddingBlockEnd]];
   })),selectors);
   try{
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    console.log(width,'home',await sample(['#collapse-timeline','#collapse-places','#collapse-timeline .heading-summary','#collapse-places .heading-summary']));
    await click('#collapse-timeline');
    assert.equal(await page.locator('#collapse-timeline').getAttribute('aria-expanded'),'true');
    await click('#collapse-timeline');
    assert.equal(await page.locator('#collapse-timeline').getAttribute('aria-expanded'),'false');
    await capture(page,'gh-home');
    const placesNav=page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').filter({visible:true});
    if(await placesNav.count())await tap(placesNav.first());
    const places=page.locator('#collapse-places');
    const placesExpanded=await places.getAttribute('aria-expanded');
    await tap(places);
    assert.equal(await places.getAttribute('aria-expanded'),String(placesExpanded!=='true'));
    await tap(places);
    assert.equal(await places.getAttribute('aria-expanded'),placesExpanded);
    await capture(page,'gh-places');
    if(await placesNav.count())await click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]');
    await click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"], #annual');
    await page.locator('#annual-footprint').waitFor({state:'attached'});
    const module=page.locator('.annual-memory-panel .annual-module-toggle');
    await tap(module);
    assert.equal(await module.getAttribute('aria-expanded'),'false');
    await tap(module);
    assert.equal(await module.getAttribute('aria-expanded'),'true');
    console.log(width,'annual',await sample(['#annual-title','#annual-overview-title .annual-module-toggle','#annual-memory-title .annual-module-toggle','#annual-yoy summary']));
    assert.equal(await page.locator('#annual-past-today, #past-today').count(),0,'past-today module is removed at '+width);
    assert.equal((await page.locator('#annual-body').innerText()).includes('往年今日'),false,'past-today wording is removed at '+width);
    async function verify(selector,label,anchor=selector){
     const trigger=page.locator(selector).first();
     await tap(trigger);
     await panel.waitFor();
     assert.equal(await trigger.getAttribute('aria-expanded'),'true');
     assert.ok(await trigger.evaluate(el=>el.classList.contains('annual-trigger-active')));
     assert.ok(await panel.evaluate((el,anchor)=>{
      const root=document.querySelector(anchor);
      return (root?.closest('tr')?.nextElementSibling?.contains(el)||root?.nextElementSibling===el||root===el.parentElement);
     },anchor),label+' inline position');
     const row=panel.locator('.annual-month-row').first();
     assert.equal(await row.locator('time').count(),1);
     assert.equal(await row.locator('button').count(),1);
     if(label==='year'){
      const columns=await row.evaluate(node=>{
       const time=node.querySelector('time'),button=node.querySelector('.annual-month-event-title');
       const rowBox=node.getBoundingClientRect(),timeBox=time.getBoundingClientRect(),buttonBox=button.getBoundingClientRect();
       const style=getComputedStyle(node);
       const gap=parseFloat(style.columnGap)||parseFloat(style.gap)||0;
       const inner=rowBox.width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
       const original=button.textContent;
       button.textContent='合成超长事件名称验证列宽与换行'.repeat(6);
       const timeAfter=time.getBoundingClientRect().width;
       const rowOverflow=node.scrollWidth>node.clientWidth+1;
       const buttonOverflow=button.scrollWidth>button.clientWidth+1;
       const lines=Math.round(button.getBoundingClientRect().height/parseFloat(getComputedStyle(button).lineHeight));
       button.textContent=original;
       return {
        text:time.textContent.trim(),timeWidth:timeBox.width,timeAfter,timeFont:parseFloat(getComputedStyle(time).fontSize),
        timeScroll:time.scrollWidth,timeClient:time.clientWidth,buttonWidth:buttonBox.width,buttonRight:buttonBox.right,rowRight:rowBox.right,
        inner,gap,rowOverflow,buttonOverflow,lines,
       };
      });
      assert.match(columns.text,/^'\d{2}\/\d{2}\/\d{2}$/,'custom period event rows use the short year date');
      assert.ok(columns.timeWidth<=columns.timeFont*5.6+1&&columns.timeWidth>=columns.timeFont*3,'time column is sized to the short date');
      assert.ok(columns.timeScroll<=columns.timeClient+1,'short date fits its column without clipping');
      assert.ok(columns.buttonWidth>=columns.inner-columns.timeWidth-columns.gap-2,'event title receives the remaining row width');
      assert.ok(columns.buttonRight<=columns.rowRight+1&&Math.abs(columns.timeAfter-columns.timeWidth)<0.5,'long event names never squeeze the time column');
      assert.ok(!columns.rowOverflow&&!columns.buttonOverflow&&columns.lines>=2,'long event names wrap within the remaining column');
     }
     const event=panel.locator('[data-annual-inline-event]').first();
     await tap(event);
     await page.locator('#event-detail-dialog[open]').waitFor();
     await click('#event-detail-close');
     await panel.waitFor();
     assert.ok(await event.evaluate(el=>el===document.activeElement));
     await capture(page,'gh-'+label);
     await tap(trigger);
     await panel.waitFor({state:'hidden'});
     assert.ok(await trigger.evaluate(el=>el===document.activeElement&&!el.classList.contains('annual-trigger-active')));
     if(await trigger.getAttribute('aria-expanded')!=='false')stale.push(width+' '+label);
    }
    await verify('.annual-memory-item[data-memory-action]','memory');
    await verify('[data-annual-overview-month="2024-01"]','month');
    await click('[data-annual-overview-month="2024-01"]');
    await click('#annual-memory-title .annual-module-toggle');
    await panel.waitFor({state:'hidden'});
    assert.equal(await module.getAttribute('aria-expanded'),'false','outside click closes the list and still folds the memory drawer');
    await tap(module);
    await page.locator('#annual-year-select').selectOption('2022');
    assert.equal(await page.locator('#annual-yoy').count(),0);
    assert.equal(await page.locator('#annual-past-today, #past-today').count(),0,'past-today stays absent without comparison');
    await page.locator('#annual-year-select').selectOption('2024');
    await click('[data-annual-stat="events"]');
    const labels=page.locator('#annual-detail .annual-category-item');
    const compactChips=page.locator('#annual-detail .annual-bar-more-item');
    const narrow=width<=650;
    assert.equal(await labels.count(),narrow?6:7,'category ranking shows up to rank 7, or ranks 1-6 on narrow screens ('+width+')');
    assert.equal(await compactChips.count()>0,true,'category ranking keeps compact remainder');
    assert.ok(await labels.evaluateAll((nodes,isNarrow)=>nodes.length&&nodes.every(node=>{
     const name=node.querySelector('.annual-category-name');
     return name?.innerText===node.dataset.annualCategory&&name.scrollWidth<=name.clientWidth+1&&
      getComputedStyle(name).textOverflow!=='ellipsis'&&/^\d+$/.test(node.querySelector('b').textContent.trim())&&
      node.scrollWidth<=node.clientWidth+1;
    }),narrow),'featured category capsules keep full names and counts');
    const categoryLayout=await page.evaluate(()=>{
     const rows=[...document.querySelectorAll('#annual-detail .annual-category-row')];
     const items=[...document.querySelectorAll('#annual-detail .annual-category-item')];
     const rank7=document.querySelector('#annual-detail .annual-category-item[data-category-rank="7"]');
     return {
      rows:rows.map(row=>({kind:row.classList.contains('annual-category-row-top')?'top':'second',justify:getComputedStyle(row).justifyContent,count:row.querySelectorAll('.annual-category-item').length})),
      top:items.filter(item=>item.classList.contains('is-top')).map(item=>Math.round(item.getBoundingClientRect().top)),
      second:items.filter(item=>!item.classList.contains('is-top')).map(item=>Math.round(item.getBoundingClientRect().top)),
      firstBottom:rows[0]?.getBoundingClientRect().bottom||0,
      secondTop:rows[1]?.getBoundingClientRect().top||0,
      rank7Display:rank7?getComputedStyle(rank7).display:'missing',
     };
    });
    assert.deepEqual(categoryLayout.rows.map(row=>row.kind),['top','second'],'category ranking renders two rows');
    assert.equal(categoryLayout.rows[0].count,3,'top three categories share one row');
    assert.equal(categoryLayout.rows[1].count,narrow?3:4,'second row keeps ranks 4-6 on narrow screens and 4-7 otherwise');
    assert.ok(categoryLayout.rows.every(row=>row.justify==='center'),'category rows are centered');
    assert.equal(new Set(categoryLayout.top).size,1,'top three categories share a baseline row');
    assert.equal(new Set(categoryLayout.second).size,1,'second-row categories share a baseline row');
    assert.ok(categoryLayout.firstBottom>=categoryLayout.top[0]&&categoryLayout.secondTop-categoryLayout.firstBottom<=1,'category rows add no extra vertical gap');
     assert.ok(narrow?(categoryLayout.rank7Display==='none'||categoryLayout.rank7Display==='missing'):categoryLayout.rank7Display!=='none'&&categoryLayout.rank7Display!=='missing','rank 7 is hidden on narrow screens and shown on wider screens');
    assert.ok(await compactChips.evaluateAll(nodes=>nodes.every(node=>{
     const text=node.innerText.trim();
     return !node.querySelector('.annual-category-name')&&/^\d+$/.test(text)&&node.querySelector('.annual-bar-more-icon use')&&
      node.title===node.getAttribute('aria-label')&&node.title.includes(text)&&/[^\d]/.test(node.title);
    })),'compact remainder capsules show only the icon and number while keeping full labels');
    const longNameWraps=await labels.first().evaluate(node=>{
     const name=node.querySelector('.annual-category-name'),original=name.textContent;
     name.textContent='合成超长类别名称'.repeat(9);
     const range=document.createRange();
     range.selectNodeContents(name);
     const fits=range.getClientRects().length>1&&node.scrollWidth<=node.clientWidth+1;
     name.textContent=original;
     return fits;
    });
    assert.ok(longNameWraps,'a long category name wraps inside its capsule');
    await capture(page,'category-names');
    const category=page.locator('[data-annual-category="生日"]');
    await tap(category);
    await panel.waitFor();
    assert.deepEqual(await panel.locator('[data-annual-inline-event]').allTextContents(),['生日']);
    const second=page.locator('[data-annual-category="婚礼"]');
    await tap(second);
    assert.deepEqual(await panel.locator('[data-annual-inline-event]').allTextContents(),['婚礼']);
    await click('#annual-drilldown [data-annual-inline-event]');
    await page.locator('#event-detail-dialog[open]').waitFor();
    await click('#event-detail-close');
    await panel.waitFor();
    await capture(page,'category-inline');
    await tap(second);
    await panel.waitFor({state:'hidden'});
    const compact=page.locator('.annual-bar-more [data-annual-category]').first();
    await tap(compact);
    await panel.waitFor();
    assert.equal(await panel.locator('[data-annual-inline-event]').count(),1);
    await tap(compact);
    await panel.waitFor({state:'hidden'});
    await click('[data-annual-stat="partners"]');
    const chips=page.locator('.annual-partner-chip');
    assert.deepEqual(await chips.evaluateAll(nodes=>nodes.map(node=>node.dataset.rankTier)),[...Array(3).fill('top'),...Array(5).fill('middle'),...Array(5).fill('rest')]);
    assert.ok(await chips.evaluateAll(nodes=>nodes.every(node=>{
     const box=node.getBoundingClientRect(),parent=node.parentElement.getBoundingClientRect();
     return box.left>=parent.left-1&&box.right<=parent.right+1;
    })),'partner capsules stay inside their rows');
    assert.ok(await chips.evaluateAll(nodes=>nodes.every(node=>{
     const text=node.innerText.replace(/\s+/g,' ').trim();
     return /^\S+ \d+$/.test(text)&&!text.includes('同行')&&!node.innerText.includes('\n')&&getComputedStyle(node).whiteSpace==='nowrap';
    })),'partner capsules stay on one line with name and count only');
    const partnerTop=page.locator('.annual-partner-top');
    assert.equal(await partnerTop.locator('.annual-partner-chip').count(),3,'top three partners share one row');
    assert.equal(await partnerTop.evaluate(node=>getComputedStyle(node).justifyContent),'center','top three partners are centered');
    assert.equal(await partnerTop.evaluate(node=>new Set([...node.children].map(child=>Math.round(child.getBoundingClientRect().top))).size),1,'top three partners share one baseline');
    assert.equal(await page.locator('.annual-partner-rows').evaluate(node=>getComputedStyle(node).flexWrap),'wrap','remaining partners wrap normally');
    await capture(page,'gh-partner-chips');
    const partner=page.locator('#annual-partner-body [data-annual-partner]').filter({hasText:'合成超长同伴姓名'}).first();
    assert.ok(await partner.evaluate(el=>{
     const box=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
     return el.getAttribute('aria-label').includes(el.dataset.annualPartner)&&box.left>=parent.left-1&&box.right<=parent.right+1&&!el.innerText.includes('\n');
    }));
    await tap(partner);
    await page.locator('#partner-detail-dialog[open]').waitFor();
    await capture(page,'gh-long-partner');
    await click('#partner-detail-close');
    await click('[data-annual-stat="partners"]');
    await click('[data-annual-stat="places"]');
    await page.locator('#annual-footprint').waitFor({state:'visible'});
    assert.equal(await page.locator('.annual-map-source').count(),0,'map attribution text is removed from the review page');
    const locationHeadings=await page.evaluate(()=>{
     const eventHeading=document.querySelector('#collapse-timeline');
     const eventStyle=getComputedStyle(eventHeading);
     const eventCount=eventHeading.querySelector('.header-count');
     const eventCountStyle=eventCount?getComputedStyle(eventCount):null;
     const eventArrow=eventHeading.querySelector('.section-chevron');
     const read=(selector)=>{
      const heading=document.querySelector(selector);
      const toggle=heading?.querySelector('.annual-module-toggle, summary');
      const count=heading?.querySelector('.header-count');
      const arrow=heading?.querySelector('.section-chevron');
      if(!toggle||!count)return {selector,text:heading?.textContent.trim()||'',missing:true};
      const style=getComputedStyle(toggle),countStyle=getComputedStyle(count),arrowStyle=arrow?getComputedStyle(arrow):null;
      return {
       selector,
       text:heading.textContent.replace(/\s+/g,' ').trim(),
       fontSize:style.fontSize,fontWeight:style.fontWeight,color:style.color,gap:style.gap,lineHeight:style.lineHeight,
       paddingTop:style.paddingTop,paddingBottom:style.paddingBottom,
       countColor:countStyle.color,countSize:countStyle.fontSize,countWeight:countStyle.fontWeight,
       arrowColor:arrowStyle?.color||'',arrowWidth:arrowStyle?.width||'',arrowHeight:arrowStyle?.height||'',
      };
     };
     return {
      event:{fontSize:eventStyle.fontSize,fontWeight:eventStyle.fontWeight,color:eventStyle.color,gap:eventStyle.gap,lineHeight:eventStyle.lineHeight,paddingTop:eventStyle.paddingTop,paddingBottom:eventStyle.paddingBottom,countColor:eventCountStyle?.color||'',countSize:eventCountStyle?.fontSize||'',countWeight:eventCountStyle?.fontWeight||'',arrowColor:eventArrow?getComputedStyle(eventArrow).color:'',arrowWidth:eventArrow?getComputedStyle(eventArrow).width:'',arrowHeight:eventArrow?getComputedStyle(eventArrow).height:''},
      titles:{
       firstRecord:read('#annual-new'),
       global:read('[data-annual-map-panel="global"] h3'),
       china:read('[data-annual-map-panel="china"] h3'),
       shanghai:read('[data-annual-map-panel="shanghai"] h3'),
      },
     };
    });
    if(!locationHeadings.titles.firstRecord.missing)assert.match(locationHeadings.titles.firstRecord.text,/^首次记录 · \d+ 个$/,'first-record title includes its count');
    assert.match(locationHeadings.titles.china.text,/^全国足迹 · \d+ 个省份 · \d+ 个城市$/,'national map title includes its counts');
    if(!locationHeadings.titles.shanghai.missing)assert.match(locationHeadings.titles.shanghai.text,/^上海足迹 · \d+ 个地点$/,'Shanghai map title includes its count');
    for(const title of Object.values(locationHeadings.titles).filter(title=>!title.missing)){
     assert.ok(!title.missing,'location title is a collapsible heading: '+title.selector);
     for(const key of ['fontSize','fontWeight','color','gap','lineHeight','paddingTop','paddingBottom','countColor','countSize','countWeight','arrowColor','arrowWidth','arrowHeight']){
      assert.equal(title[key],locationHeadings.event[key],title.selector+' heading matches the event drawer '+key);
     }
    }
    if(!locationHeadings.titles.global.missing){
     assert.match(locationHeadings.titles.global.text,/^全球足迹 · \d+ 个国家$/,'global map title includes its country count');
    }
    await capture(page,'location-titles');
    await click('[data-annual-stat="places"]');
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2023-12-31');
    await page.locator('#annual-range-to').fill('2024-12-31');
    await verify('[data-annual-overview-year="2023"]','year');
    for(const metric of ['events','days','places','partners']){
     await click('[data-annual-stat="'+metric+'"]');
     if(metric==='events'){
      const dates=await page.locator('.annual-performance-item time').allTextContents();
      assert.ok(dates.length&&dates.every(date=>/^'24\/\d{2}\/\d{2}$/.test(date)),'custom performance dates show a short year');
     }
     const chart=page.locator('#annual-year-distribution');
     await chart.waitFor();
     const bars=await chart.evaluate(node=>({
      bg:getComputedStyle(node).backgroundColor,
      values:[...node.querySelectorAll('.annual-year-bar')].map(button=>({value:Number(button.querySelector('strong').textContent),height:button.querySelector('i').getBoundingClientRect().height,color:getComputedStyle(button.querySelector('i')).backgroundColor})),
     }));
     assert.notEqual(bars.bg,'rgba(0, 0, 0, 0)');
     assert.ok(bars.values.some(bar=>bar.value>0&&bar.height>0));
     assert.ok(bars.values.every(bar=>bar.value>0?bar.height>0&&bar.color!=='rgba(0, 0, 0, 0)':bar.height===0));
     await capture(page,'year-bars-'+metric);
     await click('[data-annual-year="2024"]');
     await panel.waitFor();
     assert.match(await panel.locator('time').first().textContent(),/^'24\/\d{2}\/\d{2}$/);
     await click('[data-annual-year="2024"]');
     await panel.waitFor({state:'hidden'});
     if(metric==='days'){
      const matrix=page.locator('.annual-month-year-grid');
      assert.ok(await matrix.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.parentElement.scrollWidth<=node.parentElement.clientWidth+1));
      assert.deepEqual(await matrix.locator('.annual-month-year-head span').allTextContents(),['年'+String.fromCharCode(92)+'月',...Array.from({length:12},(_,i)=>String(i+1))]);
      assert.ok(await matrix.locator('.annual-month-year-head span').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).whiteSpace==='nowrap')));
      await click('[data-annual-year-month="2024-12"]');
      await panel.waitFor();
      assert.match(await panel.locator('time').first().textContent(),/^'24\/12\//);
      await capture(page,'year-month-grid');
      await click('[data-annual-year-month="2024-12"]');
     }
    }

   }finally{await page.close();}
  }
  assert.deepEqual(stale,[],'closed inline triggers must announce collapsed');
  console.log('G/H inline ok');
 }else if(process.argv.includes('--dialogs-only')){
  const tripFixtures=[['20260104','20260107','测试甲之旅'],['20250104','20250107','测试乙之旅']]
   .flatMap(([start,end,title])=>['BEGIN:VEVENT','UID:'+start,'DTSTART;VALUE=DATE:'+start,
    'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:Museum',
    'DESCRIPTION:Day 1\\nPlace: Museum\\nDay 2\\nPlace: Park','END:VEVENT']).join('\r\n');
  const wide=await browser.newPage({viewport:{width:1920,height:1200},reducedMotion:'reduce'});
  try{
   await wide.route('**/api/calendar',route=>route.fulfill({
    contentType:'text/calendar',body:fixture.replace('END:VCALENDAR',tripFixtures+'\r\nEND:VCALENDAR'),
   }));
   await wide.goto(origin);
   await wide.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await wide.locator('#trips').click();
   await wide.waitForSelector('#trip-dialog[open]');
   assert.ok(await wide.locator('#trip-prev').isHidden()&&await wide.locator('#trip-next').isHidden());
   await wide.locator('[data-trip-day="1"]').waitFor({timeout:10000});
   await wide.locator('[data-trip-day="1"]').click();
   const stop=wide.locator('#trip-locations [data-trip-open]').first();
   await stop.waitFor();
   const tripBox=await wide.locator('#trip-dialog').boundingBox();
   await stop.click();
   await wide.waitForSelector('#place-detail-dialog[open]');
   await wide.waitForFunction(()=>document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   const dockedPlace=await wide.locator('#place-detail-dialog').boundingBox();
   assert.ok(dockedPlace.x>=tripBox.x+tripBox.width+8,'trip child dialog docks to the right of the main window when space allows');
   assert.ok(Math.abs(dockedPlace.y-tripBox.y)<=2,'first docked dialog aligns with the main window top');
   assert.ok(dockedPlace.x+dockedPlace.width<=1912,'docked dialog stays inside the viewport');
   assert.equal(await wide.locator('#place-detail-dialog').evaluate(dialog=>getComputedStyle(dialog,'::backdrop').backgroundColor),'rgba(0, 0, 0, 0)','docked dialog backdrop keeps the main window visible');
   const eventButton=wide.locator('#place-detail-dialog [data-insight-event]').first();
   if(await eventButton.count()){
    await eventButton.click();
    await wide.waitForSelector('#event-detail-dialog[open]');
    await wide.waitForFunction(()=>document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
    const dockedEvent=await wide.locator('#event-detail-dialog').boundingBox();
    assert.ok(dockedEvent.y>=dockedPlace.y+dockedPlace.height+8,'later docked dialogs stack downward in opening order');
    assert.ok(Math.abs(dockedEvent.x-dockedPlace.x)<=2,'stacked docked dialogs share the right column');
    if(shotsEnabled)await capture(wide,'dock-right-stack');
    await wide.keyboard.press('Escape');
    await wide.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    await wide.waitForFunction(()=>document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'));
    await wide.keyboard.press('Escape');
    await wide.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.equal(await wide.locator('dialog.is-docked-right').count(),0,'closing nested dialogs clears docking');
    assert.ok(await stop.evaluate(node=>node===document.activeElement),'closing back to the trip restores focus to its stop');
   }
   await wide.locator('#trip-close').click();
   await wide.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
  }finally{await wide.close();}
  const annualPage=await browser.newPage({viewport:{width:1920,height:1200},reducedMotion:'reduce'});
  try{
   const longPlace='超长合成地点名称'.repeat(6);
   const longPlace2='另一个超长合成地点名称'.repeat(4);
   const extraEvents=[
    ['long-extra-1','20240110','20240111','聚餐','A03',longPlace],
    ['long-extra-2','20240111','20240112','散步','A01',longPlace],
    ['long-extra-3','20240112','20240113','散步','A01',longPlace2],
   ].map(([uid,start,end,title,partner,location])=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,
    'SUMMARY:'+title,'LOCATION:'+location,'DESCRIPTION:Partner: '+partner,'END:VEVENT',
   ].join('\r\n')).join('\r\n');
   const longIcs=syntheticReviewIcs().replaceAll('LOCATION:Park',()=> 'LOCATION:'+longPlace)
    .replace('END:VCALENDAR',extraEvents+'\r\nEND:VCALENDAR');
   await annualPage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:longIcs}));
   await annualPage.route('**/api/places',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.places.push(
     {location:longPlace,lat:'40',lon:'100',datum:'wgs84',type:'other',valid:'',adcode:'',aliases:'',business_area:''},
     {location:longPlace2,lat:'-33.8688',lon:'151.2093',datum:'wgs84',type:'other',valid:'',adcode:'',aliases:'',business_area:''},
    );
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   });
   await annualPage.goto(origin);
   await annualPage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await annualPage.evaluate(()=>document.getElementById('annual').click());
   await annualPage.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
   await annualPage.locator('#annual-year-select').selectOption('2024');
   await annualPage.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='15',null,{timeout:15000});
   await annualPage.waitForFunction(()=>{const button=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return button&&!button.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
   const memoryLayout=await annualPage.evaluate(()=>{
    const items=[...document.querySelectorAll('.annual-memory-panel .annual-memory-item')];
    return items.map(item=>{
     const label=item.querySelector('.annual-memory-label');
     const value=item.querySelector('.annual-memory-value');
     const name=item.querySelector('.annual-memory-name');
     const unit=item.querySelector('.annual-expense-unit');
     const rect=item.getBoundingClientRect(), style=getComputedStyle(item);
     return {
      theme:item.dataset.memoryTheme,label:label?.textContent.trim()||'',
      value:value?.querySelector('input')?.value||value?.textContent.trim()||'',
      children:[...item.children].map(child=>child.className),
      padding:style.padding,rowGap:style.rowGap,
      labelTop:label.getBoundingClientRect().top-rect.top,
      valueTop:value?value.getBoundingClientRect().top-rect.top:null,
      nameBottom:name?rect.bottom-name.getBoundingClientRect().bottom:null,
      valueCenter:value?value.getBoundingClientRect().top+value.getBoundingClientRect().height/2-rect.top:null,
      valueHeight:value?.getBoundingClientRect().height||0,
      nameHeight:name?.getBoundingClientRect().height||0,
      nameText:name?.textContent.trim()||'',
      valueSize:getComputedStyle(value||item).fontSize,
      unit:unit?.textContent||'',unitSize:unit?getComputedStyle(unit).fontSize:'',
     };
    });
   });
   assert.ok(memoryLayout.some(item=>item.label==='最长连续活跃'&&item.value==='3 天'),'longest active streak supplies the memory template');
   assert.ok(memoryLayout.some(item=>item.label==='最远足迹'&&item.nameText===longPlace2),'long farthest place name stays in the unified memory card');
   assert.ok(memoryLayout.some(item=>item.theme==='expense'&&item.unit==='元'),'metro expense keeps its unit');
   assert.ok(memoryLayout.every(item=>item.children.length===3&&/annual-memory-label/.test(item.children[0])&&/annual-memory-value/.test(item.children[1])&&/annual-memory-name/.test(item.children[2])),'every memory entry including metro expense shares label, value and detail structure');
   const standardMemories=memoryLayout.filter(item=>item.theme!=='expense');
   assert.ok(standardMemories.every(item=>item.padding===standardMemories[0].padding&&item.rowGap===standardMemories[0].rowGap),'memory entries share one padding and row gap');
   assert.ok(standardMemories.every(item=>Math.abs(item.labelTop-standardMemories[0].labelTop)<=0.5&&Math.abs(item.valueTop-standardMemories[0].valueTop)<=0.5&&Math.abs(item.nameBottom-standardMemories[0].nameBottom)<=0.5),'memory labels, values and detail lines align to the same top and bottom edges even with wrapped names');
   assert.ok(memoryLayout.filter(item=>item.theme!=='expense').every(item=>/[\d.]+\s*(天|件|位|个地点|公里|米)$/.test(item.value)),'memory values keep their data units');
   const expenseMemory=memoryLayout.find(item=>item.theme==='expense');
   assert.equal(expenseMemory.unitSize,expenseMemory.valueSize,'metro expense unit matches the value typography');
   const longMemory=memoryLayout.find(item=>item.nameText===longPlace2);
   assert.ok(longMemory&&longMemory.nameHeight>=30,'long far place name wraps two lines inside the unified memory card');
   if(shotsEnabled)await capture(annualPage,'annual-memory');
   await annualPage.locator('[data-annual-stat="events"]').click();
   await annualPage.locator('#annual-months .annual-month-bar').first().click();
   await annualPage.locator('#annual-month-detail [data-annual-month-event]').first().click();
   await annualPage.waitForSelector('#event-detail-dialog[open]');
   await annualPage.waitForFunction(()=>document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   const annualBox=await annualPage.locator('#annual-review').boundingBox();
   const firstDockedBox=await annualPage.locator('#event-detail-dialog').boundingBox();
   assert.ok(firstDockedBox.x>=annualBox.x+annualBox.width+8,'annual child dialog docks to the right of the review');
   await annualPage.locator('#event-detail-dialog [data-event-place]').first().click();
   await annualPage.waitForSelector('#place-detail-dialog[open]');
   await annualPage.waitForFunction(()=>document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   const secondDockedBox=await annualPage.locator('#place-detail-dialog').boundingBox();
   assert.ok(secondDockedBox.y>=firstDockedBox.y+firstDockedBox.height+8,'second docked dialog stacks below the first');
   await annualPage.setViewportSize({width:1440,height:900});
   await annualPage.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right')&&!document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   assert.equal(await annualPage.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),true,'narrow fallback keeps dialogs open');
   assert.equal(await annualPage.locator('#place-detail-dialog').evaluate(dialog=>dialog.open),true,'narrow fallback keeps nested dialogs open');
   await annualPage.setViewportSize({width:1920,height:1200});
   await annualPage.waitForFunction(()=>document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right')&&document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   await annualPage.keyboard.press('Escape');
   await annualPage.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
   assert.equal(await annualPage.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),true,'Escape closes only the topmost docked dialog');
   await annualPage.keyboard.press('Escape');
   await annualPage.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
   assert.equal(await annualPage.locator('#annual-review').evaluate(dialog=>dialog.open),true,'closing docked dialogs keeps the review open');
   const activeAfterEventClose=await annualPage.evaluate(()=>document.activeElement?.outerHTML?.slice(0,180));
   assert.ok(await annualPage.evaluate(()=>document.activeElement?.hasAttribute('data-annual-month-event')),'closing the event dialog restores focus to its month trigger '+activeAfterEventClose);
   await annualPage.setViewportSize({width:1920,height:800});
   await annualPage.waitForFunction(()=>{const dialog=document.querySelector('#annual-review');return dialog&&dialog.scrollHeight>dialog.clientHeight+1;},null,{timeout:10000});
   await annualPage.evaluate(()=>{document.querySelector('#annual-review').scrollTop=180;});
   const reviewScrollBefore=await annualPage.locator('#annual-review').evaluate(dialog=>dialog.scrollTop);
   assert.ok(reviewScrollBefore>0,'annual review scrolls before preview opens');
   await annualPage.locator('#annual-export').click();
   await annualPage.waitForSelector('#report-preview-dialog.annual-grid #report-preview-image .annual-slide-card',{timeout:20000});
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.classList.contains('is-docked-right'));
   const previewGrid=await annualPage.evaluate(()=>{
    const dialog=document.querySelector('#report-preview-dialog');
    const rect=dialog.getBoundingClientRect();
    const cards=[...dialog.querySelectorAll('.annual-slide-card')].map(node=>{
     const box=node.getBoundingClientRect();
     return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,width:box.width};
    });
    return {
     docked:dialog.classList.contains('is-docked-right'),
     dockLeft:dialog.style.getPropertyValue('--dock-left'),dockTop:dialog.style.getPropertyValue('--dock-top'),
     box:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height},
     cards,viewport:{width:innerWidth,height:innerHeight},
     reviewScroll:document.querySelector('#annual-review').scrollTop,
    };
   });
   assert.equal(previewGrid.docked,false,'report preview is excluded from right-side docking');
   assert.equal(previewGrid.dockLeft,'','preview clears any residual dock left offset');
   assert.equal(previewGrid.dockTop,'','preview clears any residual dock top offset');
   assert.ok(previewGrid.box.left>=0&&previewGrid.box.right<=previewGrid.viewport.width&&previewGrid.box.top>=0&&previewGrid.box.bottom<=previewGrid.viewport.height,'wide preview stays inside the viewport');
   assert.ok(Math.abs(previewGrid.box.left-(previewGrid.viewport.width-previewGrid.box.right))<=2,'wide preview stays horizontally centered');
   assert.ok(Math.abs(previewGrid.box.top-(previewGrid.viewport.height-previewGrid.box.bottom))<=2,'wide preview stays vertically centered');
   assert.equal(previewGrid.cards.length,3,'wide preview still renders three annual cards');
   assert.ok(previewGrid.cards.every(card=>card.width>=300&&card.left>=previewGrid.box.left-1&&card.right<=previewGrid.box.right+1&&card.top>=previewGrid.box.top-1&&card.bottom<=previewGrid.box.bottom+1&&card.right<=previewGrid.viewport.width-8),'all three preview cards stay fully visible inside the centered dialog');
   assert.ok(previewGrid.cards.every((card,index)=>index===0||card.left>=previewGrid.cards[index-1].right-1),'wide preview cards remain side by side');
   assert.equal(previewGrid.reviewScroll,reviewScrollBefore,'opening the preview preserves the review scroll position');
   const previewArrows=await annualPage.evaluate(()=>{
    const read=selector=>{
     const button=document.querySelector(selector),icon=button.querySelector('svg'),use=icon?.querySelector('use');
     const style=getComputedStyle(button),iconStyle=icon?getComputedStyle(icon):null,rect=button.getBoundingClientRect();
     return {
      classes:[...button.classList].sort(),label:button.getAttribute('aria-label'),href:use?.getAttribute('href')||'',
      text:button.textContent.trim(),width:rect.width,height:rect.height,color:style.color,background:style.backgroundColor,
      border:style.borderColor,radius:style.borderRadius,iconWidth:iconStyle?parseFloat(iconStyle.width):0,iconHeight:iconStyle?parseFloat(iconStyle.height):0,
      visible:button.checkVisibility(),
     };
    };
    return {
     previewPrev:read('#report-preview-prev'),previewNext:read('#report-preview-next'),
     annualPrev:read('#annual-prev'),annualNext:read('#annual-next'),
    };
   });
   for(const [previewKey,annualKey,href,label] of [
    ['previewPrev','annualPrev','#icon-left','上一张'],
    ['previewNext','annualNext','#icon-right','下一张'],
   ]){
    const preview=previewArrows[previewKey],annual=previewArrows[annualKey];
    assert.ok(preview.visible,'wide preview keeps '+(label==='上一张'?'previous':'next')+' arrow visible');
    assert.equal(preview.href,href,'preview arrow reuses the review title icon '+href);
    assert.equal(preview.text,'','preview arrow uses an icon instead of a text glyph');
    assert.deepEqual(preview.classes,annual.classes,'preview arrow reuses the annual title button classes');
    assert.ok(preview.classes.includes('round-control')&&preview.classes.includes('annual-nav'));
    assert.equal(preview.label,label);
    assert.ok(Math.abs(preview.width-annual.width)<0.5&&Math.abs(preview.height-annual.height)<0.5,'preview arrow matches the annual title button size');
    assert.equal(preview.iconWidth,16,'preview arrow icon matches the 16px review icon');
    assert.equal(preview.iconHeight,16,'preview arrow icon matches the 16px review icon height');
    assert.equal(preview.color,annual.color,'preview arrow inherits the annual title button colour');
    assert.equal(preview.background,annual.background,'preview arrow inherits the annual title button fill');
    assert.equal(preview.border,annual.border,'preview arrow inherits the annual title button border');
    assert.equal(preview.radius,annual.radius,'preview arrow inherits the annual title button radius');
   }
   if(shotsEnabled)await capture(annualPage,'wide-preview-grid');
   if(shotsEnabled)await captureCanvas(annualPage,'#report-preview-image .annual-slide-card:first-child canvas','long-text-data-insight');
   await annualPage.setViewportSize({width:900,height:700});
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.classList.contains('annual-grid')&&document.querySelectorAll('#report-preview-image > canvas').length===1,null,{timeout:20000});
   assert.equal(await annualPage.locator('#report-preview-next').isVisible(),true,'narrow preview keeps next-slide navigation');
   assert.equal(await annualPage.locator('#report-preview-save').isEnabled(),true,'narrow preview keeps download available');
   assert.equal(await annualPage.locator('#report-preview-position').textContent(),'数据洞察 1/3');
   await annualPage.locator('#report-preview-next').click();
   await annualPage.waitForFunction(()=>/全国足迹 2\/3/.test(document.querySelector('#report-preview-position')?.textContent||''));
   await annualPage.setViewportSize({width:1920,height:800});
   await annualPage.waitForSelector('#report-preview-dialog.annual-grid #report-preview-image .annual-slide-card',{timeout:20000});
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.classList.contains('is-docked-right'));
   await annualPage.keyboard.press('Escape');
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.open);
   assert.equal(await annualPage.locator('#annual-review').evaluate(dialog=>dialog.open),true,'closing the preview keeps the review open');
   assert.equal(await annualPage.locator('#annual-review').evaluate(dialog=>dialog.scrollTop),reviewScrollBefore,'closing the preview restores the review scroll position');
   assert.ok(await annualPage.locator('#annual-export').evaluate(node=>node===document.activeElement),'closing the preview restores focus to the export trigger');
   await annualPage.locator('[data-annual-stat="days"]').click();
   await annualPage.locator('#annual-detail .annual-year-heatmap').waitFor();
   await annualPage.evaluate(()=>document.querySelector('#annual-detail .annual-year-heatmap').scrollIntoView({block:'center'}));
   const readHeatmap=()=>annualPage.evaluate(()=>{
    const panel=document.querySelector('#annual-detail .annual-year-heatmap');
    const weeks=panel.querySelector('.annual-year-weeks');
    const firstCell=panel.querySelector('.annual-year-weeks .annual-heatmap-cell[data-heat-date]');
    const read=date=>{
     const cell=panel.querySelector('[data-heat-date="'+date+'"]');
     const style=cell?getComputedStyle(cell):null;
     return {background:style?.backgroundColor||'',strength:cell?.style.getPropertyValue('--heat-strength')||'',zero:cell?.classList.contains('is-level-0')||false};
    };
    return {
     zero:read('2024-02-29'),minimum:read('2024-02-10'),maximum:read('2024-01-10'),
     gap:parseFloat(getComputedStyle(weeks).columnGap),
     cellWidth:firstCell?.getBoundingClientRect().width||0,
     overflow:panel.scrollWidth>panel.clientWidth+1,
     weekCount:panel.querySelectorAll('.annual-year-week-number').length,
     monthLabels:panel.querySelectorAll('.annual-year-month').length,
    };
   });
   const dayHeat=await readHeatmap();
   assert.equal(dayHeat.minimum.strength,'30%','one active day uses the clearer minimum shade');
   assert.equal(dayHeat.maximum.strength,'100%');
   assert.equal(dayHeat.zero.zero,true,'zero days keep their own cell state');
   assert.equal(dayHeat.zero.strength,'');
   assert.notEqual(dayHeat.zero.background,dayHeat.minimum.background,'one active day is visibly darker than zero in the day theme');
   assert.notEqual(dayHeat.minimum.background,dayHeat.maximum.background,'day-theme heat shades increase with count');
   assert.equal(dayHeat.gap,2,'full-year heatmap narrows the horizontal gap between week columns');
   assert.ok(dayHeat.cellWidth>=11.5,'full-year heatmap widens each week cell at desktop width');
   assert.equal(dayHeat.overflow,false,'widened heatmap never overflows horizontally');
   assert.equal(dayHeat.weekCount,53,'widened heatmap keeps every week column');
   assert.equal(dayHeat.monthLabels,12,'widened heatmap keeps month alignment markers');
   const dayDistance=await annualPage.evaluate(()=>{
    const panel=document.querySelector('#annual-detail .annual-year-heatmap');
    const rgb=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number);
    const zero=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-29"]')).backgroundColor);
    const active=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-10"]')).backgroundColor);
    return Math.hypot(...zero.map((value,index)=>value-active[index]));
   });
   assert.ok(dayDistance>=30,'day-theme active minimum stands clearly apart from the zero fill');
   if(shotsEnabled)await capture(annualPage,'annual-heatmap-day');
   await annualPage.emulateMedia({colorScheme:'dark'});
   await annualPage.waitForFunction(()=>document.body.dataset.colorMode==='night');
   const nightHeat=await readHeatmap();
   assert.notEqual(nightHeat.zero.background,nightHeat.minimum.background,'one active day stands apart from zero in the night theme');
   assert.notEqual(nightHeat.minimum.background,nightHeat.maximum.background,'night-theme heat shades increase with count');
   const nightDistance=await annualPage.evaluate(()=>{
    const panel=document.querySelector('#annual-detail .annual-year-heatmap');
    const rgb=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number);
    const zero=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-29"]')).backgroundColor);
    const active=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-10"]')).backgroundColor);
    return Math.hypot(...zero.map((value,index)=>value-active[index]));
   });
   assert.ok(nightDistance>=30,'night-theme active minimum stays clearly separated from the zero fill');
   if(shotsEnabled)await capture(annualPage,'annual-heatmap-night');
   await annualPage.emulateMedia({colorScheme:'light'});
   await annualPage.waitForFunction(()=>document.body.dataset.colorMode==='day');
   await annualPage.locator('#annual-close').click();
  }finally{await annualPage.close();}
  console.log('dialogs ok');
 }else if(process.argv.includes('--mobile-shell')){
  for(const width of [390,1280]){
   const touch=width===390;
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:touch,isMobile:touch});
   try{
    await page.goto(origin);
    await page.waitForFunction(()=>!document.querySelector('#timeline-range').disabled);
    if(touch)await page.tap('.mobile-nav[data-mobile-view=home] [data-mobile-target=places]');
    for(const toggle of ['toggle-settings','toggle-drawer']){
     await page.click('#'+toggle);
     await page.keyboard.press('/');
     assert.equal(await page.evaluate(()=>document.activeElement.id),'search');
     assert.equal(await page.locator('#'+toggle).getAttribute('aria-expanded'),'false');
    }
    const search=page.locator('#search');
    const clear=page.locator('#event-search-clear');
    const chips=page.locator('#activefilters');
    const checkClear=async()=>{
     const before=await chips.textContent();
     const count=await page.textContent('#event-count');
     await search.fill('ZZ');
     if(touch)await clear.tap();else await clear.click();
     assert.equal(await chips.textContent(),before);
     assert.equal(await page.textContent('#event-count'),count);
     assert.ok(await clear.isHidden());
     assert.equal(await page.evaluate(()=>document.activeElement.id),'search');
    };
    await search.fill('Test');
    await search.press('Enter');
    await search.press('Enter');
    assert.match(await page.textContent('#event-count'),new RegExp('^1 / 2'));
    await checkClear();
    await page.click('#saved-views');
    await page.fill('#view-name','Test');
    await page.press('#view-name','/');
    assert.equal(await page.inputValue('#view-name'),'Test/');
    await page.click('#save-view button[type=submit]');
    await page.evaluate(()=>document.querySelector('#unselect').click());
    await page.click('#saved-views');
    await page.click('[data-view-open="0"]');
    assert.match(await page.textContent('#event-count'),new RegExp('^1 / 2'));
    await checkClear();
    await search.fill('Changed');
    await search.press('Enter');
    assert.match(await chips.textContent(),/Changed/);
    assert.match(await chips.textContent(),/Test/);
    await checkClear();
   }finally{await page.close();}
  }
  for(const [width,height] of [[390,844],[320,568]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   try{
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    const readHeaders=()=>page.evaluate(()=>{
     const read=selector=>{
      const header=document.querySelector(selector), style=getComputedStyle(header);
      const title=header.querySelector('.section-heading')||header.querySelector('.map-title-group');
      const chevron=title?.querySelector('.section-chevron');
      const controls=[...header.querySelectorAll('.places-header-controls > *, .event-display-options button, .map-tools button, .map-tools select')].filter(el=>el.checkVisibility());
      const rect=el=>{const r=el?.getBoundingClientRect();return r?{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}:null;};
      const iconStyle=el=>{if(!el)return null;const s=getComputedStyle(el);return {width:parseFloat(s.width),height:parseFloat(s.height),color:s.color,stroke:s.stroke};};
      return {
       header:rect(header),padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft],
       gap:style.columnGap,height:rect(header)?.height,title:rect(title),
       titleStyle:title?{gap:getComputedStyle(title).gap,fontSize:getComputedStyle(title).fontSize,color:getComputedStyle(title).color}:null,
       chevron:rect(chevron),chevronStyle:iconStyle(chevron),
       controls:controls.map(el=>({id:el.id||el.tagName,box:rect(el),icon:iconStyle(el.querySelector('svg'))})),
      };
     };
     return {map:read('#map-header'),places:read('.places-head'),events:read('.event-head')};
    });
    const assertTitleBar=(label,header,expectedColor)=>{
     assert.equal(header.height,44,label+' header stays 44px high at '+width+'px');
     assert.deepEqual(header.padding,['4px','12px','4px','12px'],label+' header uses the shared mobile padding at '+width+'px');
     assert.ok(header.title&&header.title.height===30,label+' title is vertically centered at '+width+'px');
     assert.ok(Math.abs(header.title.left-(header.header.left+12))<0.5,label+' title keeps the same inset from the card edge at '+width+'px');
     assert.ok(Math.abs(header.title.top-(header.header.top+7))<0.5,label+' title keeps the same vertical inset at '+width+'px');
     assert.equal(header.titleStyle.gap,'7px',label+' icon-to-title spacing matches at '+width+'px');
     assert.equal(header.titleStyle.fontSize,'18px',label+' title typography matches at '+width+'px');
     assert.deepEqual(header.chevronStyle&&[header.chevronStyle.width,header.chevronStyle.height],[16,16],label+' title icon is 16px at '+width+'px');
     assert.equal(header.chevronStyle.color,expectedColor,label+' title icon colour matches at '+width+'px');
    };
    const assertToolIcons=(label,header,expectedColor)=>{
     assert.ok(header.controls.length>0,label+' header renders visible tool icons at '+width+'px');
     for(const control of header.controls){
      if(!control.icon)continue;
      assert.ok(control.icon.width===18&&control.icon.height===18,label+' '+control.id+' icon is 18px at '+width+'px');
      assert.equal(control.icon.color,expectedColor,label+' '+control.id+' icon colour matches at '+width+'px');
     }
    };
    const homeHeaders=await readHeaders();
    const accent='rgb(77, 113, 71)';
    assertTitleBar('event',homeHeaders.events,accent);
    const eventToolColor=homeHeaders.events.controls[0].icon.color;
    assertToolIcons('event',homeHeaders.events,eventToolColor);
    assert.equal(await page.locator('#eventlist-body').isVisible(),true,'event list starts expanded');
    await page.locator('#collapse-eventlist').tap();
    await page.waitForFunction(()=>document.querySelector('#eventlist-body').hidden);
    assert.equal(await page.locator('#collapse-eventlist').getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#event-display-options').isHidden(),true,'event tools hide when the event section collapses');
    await page.locator('#collapse-eventlist').tap();
    await page.waitForFunction(()=>!document.querySelector('#eventlist-body').hidden);
    assert.equal(await page.locator('#collapse-eventlist').getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('#event-display-options').isVisible(),true,'event tools return when the event section expands');
    await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').tap();
    await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
    if(!(await page.locator('#map-body').isHidden()))await page.locator('#collapse-map').tap();
    await page.waitForFunction(()=>document.querySelector('#map-body').hidden);
    const placesHeaders=await readHeaders();
    assertTitleBar('map',placesHeaders.map,accent);
    assertTitleBar('places',placesHeaders.places,accent);
    assertToolIcons('places',placesHeaders.places,eventToolColor);
    assert.equal(placesHeaders.places.title.left-placesHeaders.places.header.left,placesHeaders.map.title.left-placesHeaders.map.header.left,'places title starts at the same left inset as the map title at '+width+'px');
    assert.equal(placesHeaders.places.title.top-placesHeaders.places.header.top,placesHeaders.map.title.top-placesHeaders.map.header.top,'places title sits on the same baseline as the map title at '+width+'px');
    assert.equal(await page.locator('#places-body').isVisible(),true,'place list starts expanded');
    await page.locator('#collapse-places').tap();
    await page.waitForFunction(()=>document.querySelector('#places-body').hidden);
    assert.equal(await page.locator('#collapse-places').getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#places-header-controls').isHidden(),true,'place tools hide when the place section collapses');
    await page.locator('#collapse-places').tap();
    await page.waitForFunction(()=>!document.querySelector('#places-body').hidden);
    assert.equal(await page.locator('#collapse-places').getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('#places-header-controls').isVisible(),true,'place tools return when the place section expands');
    const pickerTarget=await page.evaluate(()=>{
     const picker=document.querySelector('.map-title-picker').getBoundingClientRect();
     const points=[picker.left+12,picker.left+picker.width/2,picker.right-10].map(x=>{
      const hit=document.elementFromPoint(x,picker.top+picker.height/2);
      return {tag:hit?.tagName,id:hit?.id};
     });
     const select=document.querySelector('#level').getBoundingClientRect();
     return {picker:{left:picker.left,top:picker.top,width:picker.width,height:picker.height},select:{left:select.left,top:select.top,width:select.width,height:select.height},points};
    });
    assert.ok(pickerTarget.select.height>=36,'collapsed map level select fills the title row touch target');
    assert.ok(Math.abs(pickerTarget.select.left-pickerTarget.picker.left)<0.5&&Math.abs(pickerTarget.select.top-pickerTarget.picker.top)<0.5,'level select covers the title picker');
    assert.ok(pickerTarget.points.every(point=>point.tag==='SELECT'&&point.id==='level'),'touch points across the map title all target the level select');
    await page.evaluate(()=>{
     window.__levelTapCount=0;
     document.querySelector('#level').addEventListener('click',()=>{window.__levelTapCount++;});
    });
    await page.locator('#level').tap();
    const afterTap=await page.evaluate(()=>({
     active:document.activeElement?.id,
     taps:window.__levelTapCount,
     hidden:document.querySelector('#map-body').hidden,
     expanded:document.querySelector('#collapse-map').getAttribute('aria-expanded'),
    }));
    assert.equal(afterTap.active,'level','tapping the collapsed map title opens or focuses the native level menu');
    assert.ok(afterTap.taps>=1,'touch reaches the level select instead of the collapse button');
    assert.equal(afterTap.hidden,true,'opening the level menu does not expand the map section');
    assert.equal(afterTap.expanded,'false','tapping the level menu does not toggle the map collapse button');
    await page.locator('#level').selectOption('shanghai');
    await page.waitForFunction(()=>!document.querySelector('#map-body').hidden);
    assert.equal(await page.locator('#level').inputValue(),'shanghai','level option takes effect from the collapsed state');
    assert.match(await page.locator('#map-title').textContent(),/上海/,'map title reflects the chosen level');
    assert.equal(await page.locator('#collapse-map').getAttribute('aria-expanded'),'true','choosing a level expands the map');
    const expandedHeaders=await readHeaders();
    assertToolIcons('map',expandedHeaders.map,eventToolColor);
    const fourDigit=await page.locator('.places-head').evaluate(header=>{
     const count=header.querySelector('#places-count'),filter=header.querySelector('#places-filter'),controls=header.querySelector('#places-header-controls');
     const title=header.querySelector('#collapse-places');
     const original=count.innerHTML,hidden=filter.hidden;
     count.innerHTML='<span class="count-hit">1024</span> / <span class="count-total">1054</span> 个';
     filter.hidden=false;
     const boxes=[count,filter,controls].map(el=>el.getBoundingClientRect());
     const result={ordered:boxes.every((box,i)=>!i||box.left>=boxes[i-1].right-0.5),boxes:boxes.map(box=>({left:box.left,right:box.right,width:box.width})),titleWidth:title.getBoundingClientRect().width,titleOverflow:title.scrollWidth-title.clientWidth,height:header.getBoundingClientRect().height,overflow:header.scrollWidth-header.clientWidth,titleVisible:title.getBoundingClientRect().height>0};
     count.innerHTML=original;filter.hidden=hidden;
     return result;
    });
    assert.ok(fourDigit.ordered&&fourDigit.titleVisible,'four-digit count, filter hint and controls stay ordered with the place title at '+width+'px');
    assert.ok(fourDigit.height<=48&&fourDigit.overflow<=0,'four-digit count keeps the place heading on one row at '+width+'px');
    await page.locator('#collapse-map').tap();
    await page.waitForFunction(()=>document.querySelector('#map-body').hidden);
    if(shotsEnabled)await capture(page,'mobile-shell-'+width);
   }finally{await page.close();}
  }
  {
   const placeNames=Array.from({length:40},(_,i)=>'合成地点'+String(i+1).padStart(2,'0'));
   const pad=value=>String(value).padStart(2,'0');
   const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic mobile shell places//EN'];
   placeNames.forEach((name,index)=>{
    const day=1+(index%28);
    const next=new Date(Date.UTC(2024,0,day+1));
    rows.push('BEGIN:VEVENT','UID:place-month-'+index,'DTSTART;VALUE=DATE:2024'+pad(1)+pad(day),
     'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
     'SUMMARY:合成地点事件 '+index,'LOCATION:'+name,'END:VEVENT');
   });
   rows.push('BEGIN:VEVENT','UID:place-month-next','DTSTART;VALUE=DATE:20240201','DTEND;VALUE=DATE:20240202','SUMMARY:二月事件','LOCATION:二月地点','END:VEVENT','END:VCALENDAR');
   const annualIcs=rows.join('\r\n');
   const extraPlaces=[...placeNames,'二月地点'].map((name,index)=>({
    location:name,lat:String(30.7+(index%8)*0.03),lon:String(120.5+(index%9)*0.03),datum:'wgs84',type:'other',valid:'',adcode:'330402',aliases:'',business_area:'',
   }));
   for(const [width,height] of [[390,844],[320,568],[1280,900]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<=650,isMobile:width<=650,reducedMotion:'reduce'});
    try{
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:annualIcs}));
     await page.route('**/api/places',async route=>{
      const response=await route.fetch();
      const data=await response.json();
      data.places=[...(data.places||[]),...extraPlaces];
      await route.fulfill({response,json:data});
     });
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.locator('#annual-body .annual-stats').waitFor();
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='41',null,{timeout:15000});
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const retry=document.querySelector('#annual-map-retry');return (b&&!b.disabled)||(retry&&!retry.hidden);},null,{timeout:20000});
     await page.locator('[data-annual-stat="places"]').click();
     await page.locator('#annual-detail[data-metric="places"]').waitFor({state:'visible'});
     const readLayout=()=>page.evaluate(()=>{
      const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const summary=rect(document.querySelector('#annual-summary'));
      const top=rect(document.querySelector('#annual-detail .annual-side-module'));
      const first=rect(document.querySelector('.annual-first-places'));
      const list=document.querySelector('.annual-first-places .places-list');
      return {
       summary,top,first,
       scrollTop:document.querySelector('#annual-review')?.scrollTop||0,
       firstList:{clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,overflow:getComputedStyle(list).overflowY,count:list.children.length},
      };
     });
     const before=await readLayout();
     assert.ok(before.first.width>0,'first-record card renders for the synthetic places year');
     assert.ok(Math.abs(before.first.left-before.top.left)<=1,'first-record card shares the top-place column at '+width+'px');
     assert.ok(Math.abs(before.first.width-before.top.width)<=1,'first-record card matches the top-place width at '+width+'px');
     assert.ok(Math.abs((before.first.top-before.top.bottom)-10)<=2,'first-record card follows top places with the shared gap at '+width+'px');
     assert.equal(before.firstList.count,41,'first-record list keeps all new places at '+width+'px');
     assert.ok(before.firstList.scrollHeight>before.firstList.clientHeight+1,'first-record list scrolls after five rows at '+width+'px');
     assert.ok(before.firstList.clientHeight>=200&&before.firstList.clientHeight<=206,'first-record list shows five rows at '+width+'px');
     if(width<=650){
      assert.ok(before.summary.bottom<=before.top.top+1,'mobile order keeps monthly distribution above top places at '+width+'px');
      assert.ok(before.top.bottom<=before.first.top+1,'mobile order keeps top places above first records at '+width+'px');
     }
     await page.locator('#annual-months button').first().click();
     await page.locator('#annual-month-detail').waitFor({state:'visible'});
     const monthPlaces=await page.evaluate(()=>{
      const list=document.querySelector('#annual-month-detail .annual-month-chips[aria-label="地点"]');
      list.scrollTop=0;
      const listBox=list.getBoundingClientRect();
      const rows=new Map();
      for(const item of list.children){
       const box=item.getBoundingClientRect();
       const top=Math.round((box.top-listBox.top)*100)/100;
       rows.set(top,Math.max(rows.get(top)??0,Math.round((box.bottom-listBox.top)*100)/100));
      }
      const rowList=[...rows.entries()].sort((a,b)=>a[0]-b[0]).map(([top,bottom])=>({top,bottom}));
      const last=list.lastElementChild;
      list.scrollTop=list.scrollHeight;
      const lastBox=last.getBoundingClientRect(), scrolledBox=list.getBoundingClientRect();
      const result={
       count:list.children.length,rows:rowList,clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,
       overflow:getComputedStyle(list).overflowY,inlineMax:list.style.maxHeight||'',
       lastReachable:lastBox.bottom<=scrolledBox.bottom+1&&lastBox.top>=scrolledBox.top-1,
       scrollTop:list.scrollTop,
      };
      list.scrollTop=0;
      return result;
     });
     assert.equal(monthPlaces.count,40,'January place list contains every distinct place at '+width+'px');
     assert.ok(monthPlaces.rows.length>=6,'January place list has enough rows to scroll at '+width+'px');
     assert.ok(monthPlaces.rows[4].bottom<=monthPlaces.clientHeight+1,'fifth place row is fully visible at '+width+'px');
     assert.ok(monthPlaces.rows[5].top>=monthPlaces.clientHeight-0.5,'sixth place row is not partially clipped at '+width+'px');
     assert.ok(Math.abs(monthPlaces.clientHeight-monthPlaces.rows[4].bottom)<=1.5,'place list viewport ends exactly after the fifth row at '+width+'px');
     assert.ok(monthPlaces.scrollHeight>monthPlaces.clientHeight+1,'place list scrolls beyond the first five rows at '+width+'px');
     assert.ok(monthPlaces.scrollTop>0&&monthPlaces.lastReachable,'last monthly place remains reachable by scrolling at '+width+'px');
     assert.equal(monthPlaces.overflow,'auto','monthly place list owns its scroll at '+width+'px');
     const after=await readLayout();
     assert.ok(after.summary.height>before.summary.height+10,'monthly place detail enlarges the monthly distribution at '+width+'px');
     if(width>650){
      const beforeDocumentTop=before.first.top+(before.scrollTop||0),afterDocumentTop=after.first.top+(after.scrollTop||0);
      assert.ok(Math.abs(afterDocumentTop-beforeDocumentTop)<=1.5,'desktop first-record card stays anchored in document layout when monthly distribution grows at '+width+'px');
      assert.ok(Math.abs((after.first.top-after.top.bottom)-10)<=2,'desktop first-record card stays directly below top places at '+width+'px');
      assert.ok(after.first.top<after.summary.bottom,'desktop first-record card sits beside the taller monthly distribution at '+width+'px');
     }else{
      assert.ok(after.summary.bottom<=after.top.top+1&&after.top.bottom<=after.first.top+1,'mobile order stays distribution, top places, first records at '+width+'px');
     }
     if(shotsEnabled)await capture(page,'annual-places-five-rows-'+width);
     await page.locator('#annual-months button').nth(1).click();
     await page.waitForFunction(()=>document.querySelectorAll('#annual-month-detail [data-annual-month-place]').length===1);
     const smallMonth=await page.evaluate(()=>{
      const list=document.querySelector('#annual-month-detail .annual-month-chips[aria-label="地点"]');
      const item=list.firstElementChild.getBoundingClientRect(),box=list.getBoundingClientRect();
      return {count:list.children.length,inlineMax:list.style.maxHeight||'',clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,visible:item.top>=box.top-1&&item.bottom<=box.bottom+1};
     });
     assert.equal(smallMonth.count,1,'short month keeps its single place visible at '+width+'px');
     assert.ok(smallMonth.visible&&smallMonth.scrollHeight<=smallMonth.clientHeight+1&&smallMonth.inlineMax==='','short monthly place list grows naturally without scroll at '+width+'px');
    }finally{await page.close();}
   }
  }
  {
   const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:false,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   await page.clock.setFixedTime(new Date(2026,5,14,12));
   await page.goto(origin);
   await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await page.waitForSelector('#events .event');
   // Range Jan 1-3; date chip Jan 3 + place Park => zero result, remove-date recovery.
   await page.click('#timeline-range');
   await page.fill('#from','2026-01-01');
   await page.fill('#to','2026-01-03');
   await page.click('#timeline-range-form button[type=submit]');
   await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent.includes('2026/01/01'));
   await page.locator('[data-event-day="2026-01-03"]').click();
   await page.waitForFunction(()=>Boolean(document.querySelector('#activefilters [data-remove-filter]')));
   const placeScopeBefore=await page.locator('#places-scope').textContent();
   await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
   await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
   await page.click('#places-search');
   await page.waitForSelector('#places-scope:disabled');
   assert.equal((await page.locator('#places-scope').textContent()).trim(),'全库','place search shows a read-only full-library scope');
   assert.equal(await page.locator('#places-scope').getAttribute('aria-disabled'),null);
   await page.fill('#insight-search','Park');
   await page.waitForSelector('[data-insight-filter="Park"]');
   if(shotsEnabled)await capture(page,'g5-place-search-scope-402');
   await page.click('#places-search');
   await page.waitForFunction(label=>document.querySelector('#places-scope')?.textContent.trim()===label.trim()&&!document.querySelector('#places-scope')?.disabled,placeScopeBefore);
   await page.click('#places-search');
   await page.fill('#insight-search','Park');
   await page.waitForSelector('[data-insight-filter="Park"]');
   // Keyboard cross-page filter moves focus to the empty-state primary action.
   await page.locator('[data-insight-filter="Park"]').focus();
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.querySelector('#events')?.querySelector('[data-suggest-filter]'));
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-suggest-filter]'))),true,'keyboard filter switches page focus to the primary recovery action');
   assert.equal(await page.locator('[data-suggest-filter]').textContent(),'保留 Park，移除日期');
   assert.match(await page.locator('#events .empty').textContent(),/命中 1 件/);
   if(shotsEnabled){
    await capture(page,'g5-conflict-suggestion-402');
    await page.setViewportSize({width:874,height:402});
    await capture(page,'g5-conflict-suggestion-874x402');
    await page.setViewportSize({width:402,height:874});
   }
   await page.locator('[data-suggest-filter]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#events .event').length>0&&!document.querySelector('#activefilters [data-remove-filter]'));
   assert.match(await page.locator('#filter-summary').textContent(),/Park/);
   await page.locator('#app-toast button').click();
   await page.waitForFunction(()=>document.querySelector('[data-suggest-filter]')&&Boolean(document.querySelector('#activefilters [data-remove-filter]')));
   await page.locator('#events [data-reset-event-filters]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#events .event').length===2);
   // Saved views: real summary, optional preview word, only-range save, list summaries.
   await page.click('#showsearch');
   await page.fill('#search','Park');
   await page.waitForFunction(()=>document.querySelector('#event-search-clear')?.hidden===false);
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   assert.match(await page.locator('#save-view-summary').textContent(),/1 月 1–3 日/);
   assert.match(await page.locator('#save-view-summary').textContent(),/仅范围/);
   assert.match(await page.locator('#save-view-preview-row').textContent(),/加入预览 Park/);
   assert.equal(await page.locator('#save-view-preview').isChecked(),false);
   if(shotsEnabled)await capture(page,'g5-saved-summary-402');
   await page.fill('#view-name','仅范围快照');
   await page.click('#save-view button[type=submit]');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   assert.equal(await page.inputValue('#search'),'Park','saving only-range leaves the main search draft untouched');
   await page.click('#event-search-clear');
   await page.waitForFunction(()=>document.querySelector('#search')?.value==='');
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   assert.match(await page.locator('[data-view-open="0"] small').textContent(),/1 月 1–3 日/);
   assert.match(await page.locator('[data-view-open="0"] small').textContent(),/仅范围/);
   await page.click('#saved-dialog .atlas-dialog-head button');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   if(await page.locator('#search').isHidden())await page.click('#showsearch');
   await page.fill('#search','Park');
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   await page.check('#save-view-preview');
   assert.match(await page.locator('#save-view-summary').textContent(),/Park/);
   assert.doesNotMatch(await page.locator('#save-view-summary').textContent(),/仅范围/);
   await page.fill('#view-name','带预览');
   await page.click('#save-view button[type=submit]');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   assert.equal(await page.inputValue('#search'),'Park');
   await page.click('#event-search-clear');
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   assert.match(await page.locator('[data-view-open="0"] small').textContent(),/Park/);
   await page.locator('[data-view-open="0"]').click();
   await page.waitForFunction(()=>document.querySelector('#event-count')?.textContent==='1 / 2 件');
   // Deleting saved views restores adjacent focus, then name input for the last item; undo restores.
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   await page.locator('[data-view-remove="0"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===1);
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-view-open="0"]'))),true,'deleting a saved view focuses the adjacent item');
   await page.locator('#app-toast button').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===2);
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-view-open="0"]'))),true,'undo restores focus to the restored item');
   await page.locator('[data-view-remove="0"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===1);
   await page.locator('[data-view-remove="0"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===0);
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'view-name','deleting the last saved view returns focus to the name input');
   await page.locator('#app-toast button').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===1);
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-view-open="0"]'))),true);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   // Place search no-match empty state offers a clear-search recovery action.
   await page.waitForSelector('#events .event');
   await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
   await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
   if(await page.locator('#insight-search').isHidden())await page.click('#places-search');
   await page.fill('#insight-search','ZZZNoSuchPlace');
   await page.waitForSelector('[data-clear-place-search]');
   assert.match(await page.locator('#places-body').textContent(),/没有符合搜索词的地点/);
   await page.locator('[data-clear-place-search]').click();
   await page.waitForFunction(()=>document.querySelector('#insight-search')?.value==='');
   if(shotsEnabled){
    await page.setViewportSize({width:1536,height:900});
    await capture(page,'g5-place-search-scope-1536');
   }
   await page.close();
  }
  {
   const baseFixture=await fs.readFile(path.join(repoRoot,'tests','fixtures','fixture.ics'),'utf8');
   const tripIcs=baseFixture.replace('END:VCALENDAR',[
    'BEGIN:VEVENT','UID:synthetic-trip','DTSTART;VALUE=DATE:20260104','DTEND;VALUE=DATE:20260106',
    'SUMMARY:合成之旅','LOCATION:Museum',
    'DESCRIPTION:Partner: Alice\\, 超长同伴名称测试\\nDay 1\\nPlace: Museum\\nDay 2\\nPlace: Park',
    'END:VEVENT','END:VCALENDAR',
   ].join('\r\n'));
   const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:false,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   try{
    await page.clock.setFixedTime(new Date(2026,5,14,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:tripIcs}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    await page.waitForSelector('#events .event');
    // Enter trip from place search Park, preserving the search query and places tab under the dialog.
    await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
    await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
    await page.click('#places-search');
    await page.fill('#insight-search','Park');
    await page.locator('.places-list [data-insight-open="Park"]').click();
    await page.waitForSelector('#place-detail-dialog[open]');
    await page.locator('#place-detail-body [data-insight-event]').filter({hasText:'合成之旅'}).click();
    await page.waitForSelector('#event-detail-dialog[open]');
    await page.click('#event-detail-trip');
    await page.waitForSelector('#trip-dialog[open]');
    assert.equal(await page.evaluate(()=>history.state?.atlasTrip),true,'mobile trip borrows one temporary history entry');
    assert.equal(await page.evaluate(()=>history.state?.atlasTripSource),'place','trip history remembers the place source');
    const historyWithTrip=await page.evaluate(()=>history.length);
    assert.equal(await page.inputValue('#insight-search'),'Park','trip preserves the underlying place query');
    assert.equal(await page.evaluate(()=>document.body.dataset.mobilePane),'places','trip preserves the underlying mobile tab');
    const tripStateBefore=await page.evaluate(()=>({
     day:document.querySelector('#trip-day-tabs .active')?.textContent,
     list:document.querySelector('#trip-locations')?.scrollTop,
     map:Boolean(document.querySelector('#trip-map .leaflet-pane')),
     parts:[...document.querySelectorAll('[data-trip-partner]')].map(button=>button.textContent),
    }));
    assert.deepEqual(tripStateBefore.parts,['Alice','超长同伴名称测试'],'trip summary exposes partner names as buttons');
    assert.equal(tripStateBefore.map,true,'trip map stays present');
    // Partner names open the existing partner dialog; keyboard and pointer both work and Esc restores focus.
    const partnerButton=page.locator('[data-trip-partner]').filter({hasText:'Alice'});
    await partnerButton.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#partner-detail-dialog[open]');
    assert.equal(await page.locator('#partner-detail-title').textContent(),'Alice');
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-dialog').open),true,'partner details keep the trip open underneath');
    if(shotsEnabled)await capture(page,'g5b-trip-partner-402');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
    assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Alice','Esc returns focus to the original partner name');
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-locations')?.scrollTop),tripStateBefore.list,'partner details keep the underlying trip list scroll');
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-day-tabs .active')?.textContent),tripStateBefore.day,'partner details keep the trip day');
    // System back closes the child dialog first, then the trip on the next back.
    await partnerButton.click();
    await page.waitForSelector('#partner-detail-dialog[open]');
    await page.goBack();
    await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-dialog').open),true,'first back closes only the child dialog');
    assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Alice','back from child returns focus to the trip name');
    assert.equal(await page.evaluate(()=>history.state?.atlasTrip),true,'trip keeps its temporary history while closing a child');
    await page.goBack();
    await page.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
    assert.equal(await page.evaluate(()=>location.href),origin,'second back closes trip without leaving the document');
    assert.equal(await page.evaluate(()=>document.body.dataset.mobilePane),'places','returning from trip restores the source places tab');
    assert.equal(await page.inputValue('#insight-search'),'Park','returning from trip restores the place query');
    assert.ok(await page.locator('.places-list [data-insight-open="Park"]').isVisible(),'place results remain visible after returning');
    // Enter again and explicitly filter from partner details; only that action transfers to events.
    await page.locator('.mobile-nav:visible [data-mobile-target="trips"]').click();
    await page.waitForSelector('#trip-dialog[open]');
    await page.locator('[data-trip-partner]').filter({hasText:'Alice'}).click();
    await page.waitForSelector('#partner-detail-dialog[open]');
    if(shotsEnabled)await capture(page,'g5b-trip-partner-402');
    await page.locator('#partner-detail-filter').click();
    await page.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open&&!document.querySelector('#partner-detail-dialog')?.open);
    await page.waitForFunction(()=>document.body.dataset.mobilePane==='home');
    assert.match(await page.locator('#activefilters').textContent(),/Alice/,'partner filter explicitly transfers to events');
    // Repeated trip open/close stays bounded and bottom-nav home consumes the temporary entry.
    await page.evaluate(()=>document.querySelector('#unselect').click());
    const beforeLoop=await page.evaluate(()=>history.length);
    for(let i=0;i<10;i++){
     await page.locator('.mobile-nav:visible [data-mobile-target="trips"]').click();
     await page.waitForSelector('#trip-dialog[open]');
     await page.locator('#trip-dialog .mobile-nav [data-mobile-target="home"]').click();
     await page.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
    }
    await page.waitForFunction(()=>!history.state?.atlasTrip);
    const afterLoop=await page.evaluate(()=>history.length);
    assert.ok(afterLoop<=beforeLoop+1,'repeated trip switching does not grow history linearly ('+beforeLoop+' -> '+afterLoop+')');
    assert.ok(historyWithTrip<=beforeLoop+2,'single trip entry stays bounded');
    if(shotsEnabled){
     await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
     await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
     if(await page.locator('#insight-search').isHidden())await page.click('#places-search');
     await page.fill('#insight-search','Park');
     await page.locator('.places-list [data-insight-open="Park"]').click();
     await page.waitForSelector('#place-detail-dialog[open]');
     await page.locator('#place-detail-body [data-insight-event]').filter({hasText:'合成之旅'}).click();
     await page.waitForSelector('#event-detail-dialog[open]');
     await page.click('#event-detail-trip');
     await page.waitForSelector('#trip-dialog[open]');
     await page.locator('[data-trip-partner]').filter({hasText:'Alice'}).click();
     await page.waitForSelector('#partner-detail-dialog[open]');
     await page.setViewportSize({width:874,height:402});
     await capture(page,'g5b-trip-partner-874x402');
     await page.keyboard.press('Escape');
     await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
     await page.setViewportSize({width:1536,height:900});
     await capture(page,'g5b-trip-1536');
    }
   }finally{await page.close();}
   // Wide non-fullscreen trip keeps native dialog + Esc semantics without borrowing history.
   const widePage=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
   widePage.setDefaultTimeout(15000);
   try{
    await widePage.clock.setFixedTime(new Date(2026,5,14,12));
    await widePage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:tripIcs}));
    await widePage.goto(origin);
    await widePage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    const wideBefore=await widePage.evaluate(()=>history.length);
    await widePage.locator('#trips').click();
    await widePage.waitForSelector('#trip-dialog[open]');
    assert.notEqual(await widePage.evaluate(()=>history.state?.atlasTrip),true,'wide trip does not borrow mobile history');
    assert.equal(await widePage.evaluate(()=>history.length),wideBefore,'wide trip leaves history length unchanged');
    await widePage.keyboard.press('Escape');
    await widePage.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
   }finally{await widePage.close();}
   // Tile failure feedback sits in normal flow below the map, leaves the map center clickable, and disappears on recovery.
   const transparentPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=','base64');
   const mapPage=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
   mapPage.setDefaultTimeout(15000);
   try{
    let tilesFail=true;
    await mapPage.route('**/*',route=>{
     const request=route.request(),url=new URL(request.url());
     if(['127.0.0.1','localhost'].includes(url.hostname))return route.continue();
     if(request.resourceType()==='image'){
      if(tilesFail)return route.abort();
      return route.fulfill({status:200,contentType:'image/png',body:transparentPng});
     }
     return route.abort();
    });
    await mapPage.clock.setFixedTime(new Date(2026,5,14,12));
    await mapPage.goto(origin);
    await mapPage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    await mapPage.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
    await mapPage.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
    await mapPage.locator('#collapse-map').click();
    await mapPage.waitForSelector('#map-body:not([hidden])');
    await mapPage.waitForSelector('#map-tiles-feedback:not([hidden])',{timeout:15000});
    const feedback=await mapPage.evaluate(()=>{
     const node=document.querySelector('#map-tiles-feedback'),box=node.getBoundingClientRect();
     const map=document.querySelector('#map').getBoundingClientRect();
     const center=document.elementFromPoint(map.left+map.width/2,map.top+map.height/2);
     return {
      position:getComputedStyle(node).position,
      box:{x:box.x,y:box.y,width:box.width,height:box.height},
      map:{x:map.x,y:map.y,width:map.width,height:map.height,bottom:map.bottom},
      centerInMap:Boolean(center?.closest?.('#map')),
      status:node.querySelector('[role="status"]')?.textContent,
      text:node.textContent.replace(/\s+/g,' ').trim(),
     };
    });
    assert.equal(feedback.position,'static','tile failure feedback lives in normal document flow');
    assert.ok(feedback.box.y>=feedback.map.bottom-1,'tile failure feedback sits below the map instead of covering its center');
    assert.equal(feedback.centerInMap,true,'map center stays hit-testable while tiles fail');
    assert.equal(feedback.status,'底图未载入');
    assert.match(feedback.text,/重试/);
    assert.match(feedback.text,/切换/);
    assert.ok(feedback.box.x>=0&&feedback.box.x+feedback.box.width<=320,'tile failure feedback fits 320px');
    await mapPage.locator('#map-tiles-retry').focus();
    await mapPage.keyboard.press('Tab');
    assert.equal(await mapPage.evaluate(()=>document.activeElement?.id),'map-tiles-change','Tab reaches retry then change');
    const countBefore=await mapPage.locator('#event-count').textContent();
    if(shotsEnabled)await capture(mapPage,'g5b-map-failure-320');
    tilesFail=false;
    await mapPage.evaluate(()=>window.dispatchEvent(new Event('online')));
    await mapPage.waitForFunction(()=>document.querySelector('#map-tiles-feedback')?.hidden===true);
    assert.equal(await mapPage.locator('#event-count').textContent(),countBefore,'tile recovery keeps filters unchanged');
   }finally{await mapPage.close();}
  }
  console.log('mobile shell ok');
 }else{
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

 if(!runCore){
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
 const earlier=reports.locator('#trip-prev'),later=reports.locator('#trip-next');
 assert.ok(await later.isDisabled()&&await earlier.isEnabled());
 assert.ok(await reports.locator('#trip-close').isHidden());
 await reportTab('trips','home').tap();
 await reports.locator('#trip-dialog').waitFor({state:'hidden'});
 await reports.locator('#events').waitFor();
 await reportTab('home','trips').tap();
 await reports.locator('[data-trip-day="1"]').waitFor();
 await earlier.tap();
 assert.equal(await tripHeading.textContent(),'测试乙之旅');
 await earlier.tap();
 assert.ok(await earlier.isDisabled()&&await later.isEnabled());
 assert.equal(await tripHeading.textContent(),longTripTitle);
 await later.tap();
 await later.tap();
 assert.ok(await later.isDisabled());
 assert.equal(await reports.locator('[data-trip-day="-1"]').getAttribute('aria-pressed'),'true');
 await reports.setViewportSize({width:320,height:700});
 const tripBounds=await reports.evaluate(()=>{
  const box=selector=>document.querySelector(selector).getBoundingClientRect();
  return {bottom:box('#trip-locations').bottom,nav:box('#trip-dialog .mobile-nav').top,
   overflow:document.querySelector('#trip-dialog').scrollWidth>innerWidth};
 });
 assert.ok(!tripBounds.overflow&&tripBounds.bottom<tripBounds.nav);
 await reports.setViewportSize({width:390,height:844});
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
 const tripNameStyles=await reports.evaluate(()=>{
   const probe=document.createElement('span');
   probe.style.color='var(--deep)';
   document.body.append(probe);
   const deep=getComputedStyle(probe).color;
   probe.remove();
   const read=selector=>{
     const node=document.querySelector(selector);
     const style=node?getComputedStyle(node):null;
     return style?{color:style.color,weight:style.fontWeight,size:style.fontSize}:null;
   };
   return {
     deep,
     title:read('#trip-title'),
     choiceTitle:read('#trip-choice-title'),
     annualTitle:read('#annual-title-display'),
     stop:read('#trip-locations .trip-stop .detail-text-action'),
   };
 });
 assert.ok(tripNameStyles.annualTitle,'annual title style is available for comparison');
 for(const key of ['title','choiceTitle']){
   assert.ok(tripNameStyles[key]&&tripNameStyles[key].color===tripNameStyles.deep&&tripNameStyles[key].weight==='650',key+' trip title uses the shared heading colour and weight');
   assert.equal(tripNameStyles[key].weight,tripNameStyles.annualTitle.weight,key+' trip title weight matches the annual review title');
   assert.equal(tripNameStyles[key].size,tripNameStyles.annualTitle.size,key+' trip title size matches the shared heading font');
 }
 assert.ok(tripNameStyles.stop&&tripNameStyles.stop.color===tripNameStyles.deep&&tripNameStyles.stop.weight==='400','trip stop names use the deeper homepage colour with normal weight');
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
 assert.equal(await review.locator('.annual-map-source').count(),0,'map attribution text is removed from the review page');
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
   ['当前','全库'],
   'scope controls use only the two plain scope labels',
  );
  const detailSummary=await narrow.locator('.places-detail-summary').evaluate(el=>{
   const box=el.getBoundingClientRect(),range=el.querySelector('.places-detail-counts').getBoundingClientRect(),
    group=el.querySelector('.visit-scope').getBoundingClientRect(),dialog=el.closest('dialog');
   return {direction:getComputedStyle(el).flexDirection,rangeCenter:range.left+range.width/2,boxCenter:box.left+box.width/2,
    below:range.left>=group.right-1,overlap:range.left<group.right-1&&range.right>group.left+1&&range.top<group.bottom-1&&range.bottom>group.top+1,overflow:dialog.scrollWidth-dialog.clientWidth};
  });
  assert.equal(detailSummary.direction,'row','detail summary stacks the scope buttons above the range');
  assert.ok(detailSummary.below,'time range sits below the scope buttons');
  assert.ok(!detailSummary.overlap,'range and scope buttons do not overlap at 320px');
  assert.ok(detailSummary.overflow<=0,'place detail has no horizontal overflow at 320px');
 const detailLabels=await narrow.locator('.place-detail-data dt').allTextContents();
 assert.ok(detailLabels.indexOf('坐标')>=0&&detailLabels.indexOf('商圈')>=0,'detail shows coordinates and business area');
 assert.ok(detailLabels.indexOf('坐标')<detailLabels.indexOf('商圈'),'coordinates precede business area');
  assert.equal(await narrow.locator('[data-visit-scope="0"]').getAttribute('aria-pressed'),'true','main-page place dialog defaults to the calendar scope');
  assert.equal((await narrow.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'—','empty current scope shows count and an em dash');
  assert.equal(await narrow.locator('[data-insight-event]').count(),0);
  await narrow.locator('[data-visit-scope="1"]').click();
  assert.equal(await narrow.locator('[data-insight-event]').count(),1);
  assert.match((await narrow.locator('#place-detail-body .places-detail-counts').textContent()).trim(),/^\d{4}\/\d{2}\/\d{2} 至 \d{4}\/\d{2}\/\d{2}$/,'full-library scope shows the unified count and range');
  await narrow.locator('[data-visit-scope="0"]').click();
  assert.equal(await narrow.locator('[data-insight-event]').count(),0);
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
 }

 // --- Place scope: current vs all, record-state categories, meta layout, narrow fit ---
 mark('scope section start');
 {
  const scopePage=await browser.newPage({viewport:{width:runCore?402:390,height:runCore?874:844},hasTouch:true,reducedMotion:'reduce'});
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
  if(!runCore){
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
  }
  // Settings must no longer duplicate the place library list.
  assert.equal(await scopePage.locator('#settings-drawer .place-library-row').count(),0,'settings place rows are removed');
  assert.equal(await scopePage.locator('#settings-drawer #place-list-search').count(),0,'settings place search is removed');
  assert.equal(await scopePage.locator('#settings-drawer #place-list-status').count(),0,'settings place status filter is removed');
  assert.equal(await scopePage.locator('#settings-drawer [data-source="places"]').count(),1,'settings keeps the places read entry');
  assert.equal(scopeErrors.length,0,'place scope page had no console/page errors: '+scopeErrors.join(' | '));
 await scopePage.close();
 mark('scope section done');
 }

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
    assert.equal((await draft.locator('#timeline-range-label').textContent()).trim(),'2026/01/01~2026/01/03','confirmed range clamps to the latest valid event date');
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
 }
 if(!runCore){
  // A late place table must update the open report and its actual downloadable files.
  const aliasIcs=['BEGIN:VCALENDAR','VERSION:2.0',...['测试公园甲','测试公园旧称'].flatMap((name,i)=>[
   'BEGIN:VEVENT','UID:alias-'+i,'DTSTART;VALUE=DATE:20240610','DTEND;VALUE=DATE:20240611',
   'SUMMARY:散步'+i,'LOCATION:'+name,'END:VEVENT',
  ]),'END:VCALENDAR'].join('\r\n');
  for(const timing of ['late','preview','range','early','failed']){
   const page=await browser.newPage({viewport:{width:940,height:960},reducedMotion:'reduce'});
   let release;
   const gate=new Promise(resolve=>{release=resolve;});
   try{
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:aliasIcs}));
    await page.route('**/api/places',async route=>{
     await gate;
     if(timing==='failed')return route.fulfill({status:404,json:{error:'测试地点表缺失'}});
     await route.fulfill({json:{version:'alias-test',places:[{
      location:'测试公园',aliases:'测试公园甲;测试公园旧称',adcode:'330102',lat:'30.25',lon:'120.17',datum:'wgs84',type:'other',
     }]}});
    });
    if(timing==='early')release();
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#event-count').textContent==='2 件');
    const loaded=()=>page.waitForFunction(()=>document.querySelector('#source-places-state').textContent==='已读取');
    if(timing==='early')await loaded();
    const open=async()=>{
     await page.click('#annual');
     if(timing==='range')await page.selectOption('#annual-year-select','range');
     await page.click('[data-annual-stat="places"]');
     await page.waitForSelector('#annual-map');
     await page.waitForSelector('#annual-export:enabled');
    };
    await open();
    if(timing!=='early'){
     assert.equal(await page.locator('#annual-top-places .annual-name').count(),2);
     if(timing==='range'){
      await page.check('#annual-focus-visited');
      await page.locator('#annual-map').evaluate(node=>node.scrollIntoView({block:'center'}));
     }
     await page.focus('#annual-focus-visited');
     const readView=()=>page.evaluate(()=>({
      range:['annual-year-select','annual-range-from','annual-range-to'].map(id=>document.getElementById(id).value),
      metric:document.querySelector('.annual-stat[aria-pressed="true"]').dataset.annualStat,
      focus:document.activeElement.id,
      visited:document.querySelector('#annual-focus-visited').checked,
      mapTop:document.querySelector('#annual-map').getBoundingClientRect().top,
     }));
     const before=await readView();
     if(timing==='preview'){
      await page.click('#annual-export');
      await previewReady(page,1080,1080,'数据洞察');
      await page.click('#report-preview-next');
      await previewReady(page,1080,1080,'全国足迹');
     }
     release();
     if(timing==='failed'){
      await page.waitForFunction(()=>document.querySelector('#source-places-state').textContent.includes('缺失'));
      await page.click('#annual-export');
      await previewReady(page,1080,1080,'数据洞察');
      continue;
     }
     await loaded();
     if(timing==='range'){
      const after=await readView();
      assert.deepEqual(after.range,before.range);
      assert.equal(after.metric,'places');
      assert.equal(after.visited,true);
      assert.ok(Math.abs(before.mapTop-after.mapTop)<=1,'restore the map anchor after aliases collapse');
     }
     if(timing!=='preview')assert.equal(await page.evaluate(()=>document.activeElement.id),'annual-focus-visited');
    }
    await page.waitForFunction(()=>document.querySelector('[data-annual-stat="places"] b').textContent==='1');
    assert.deepEqual(await page.locator('.annual-stat b').allTextContents(),['2','1','1','0']);
    if(timing!=='range')assert.equal((await page.textContent('#annual-new')).replace(/\s+/g,' ').trim(),'首次记录 · 1 个');
    if(timing==='range'){
     assert.equal(await page.locator('[data-annual-month], #annual-months, #annual-month-detail').count(),0,'custom places view removes the monthly chart and month detail');
     assert.match(await page.locator('#annual-years .annual-year-bar').getAttribute('aria-label'),/^2024年，1 个地点$/,'custom places view keeps June in its natural-year summary');
    }else{
     assert.ok(await page.locator('[data-annual-month]').evaluateAll(nodes=>nodes.some(node=>/(^|年)6月，1 /.test(node.getAttribute('aria-label')||''))),'June keeps its real place count in the monthly chart');
    }
    assert.equal(await page.textContent('#annual-top-places .annual-name'),'测试公园');
    assert.match(await page.textContent('[data-annual-map-panel="china"] h3'),/1 个省份 · 1 个城市/);
    assert.deepEqual(await page.locator('#annual-map').evaluate(node=>node._annualInfo.markers.map(m=>[m.name,m.days])),[['杭州',1]]);
    if(timing==='early'||timing==='range')continue;
    const download=async(reopened)=>{
     const nationalFirst=timing==='preview'&&!reopened;
     if(!nationalFirst)await page.click('#annual-export');
     const files=[];
     for(const i of nationalFirst?[1,0]:[0,1]){
      await previewReady(page,1080,1080,i?'全国足迹':'数据洞察');
      const pending=page.waitForEvent('download');
      await page.click('#report-preview-save');
      const file=await pending;
      files[i]=await fs.readFile(await file.path());
      if(shotsDir)await file.saveAs(path.join(shotsDir,timing+'-'+(reopened?'reopen':'live')+'-'+file.suggestedFilename()));
      if(files.filter(Boolean).length===1)await page.click(nationalFirst?'#report-preview-prev':'#report-preview-next');
     }
     await page.click('#report-preview-close');
     return files;
    };
    const live=await download(false);
    await capture(page,'aliases-'+timing);
    await page.click('#annual-close');
    await open();
    const reopened=await download(true);
    for(const i of [0,1])assert.ok(live[i].equals(reopened[i]),timing+' PNG differs from reopened slide '+i);
   }finally{
    release();
    await page.close();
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
    assert.equal(await review.locator('#annual-peak, .annual-summary-lead').count(),0,'first render has no text summary');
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
    await review.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
    const readBars=async()=>({
     count:await review.locator('#annual-detail .annual-bar').count(),
     values:await review.locator('#annual-detail .annual-bar-value').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim())),
     labels:await review.locator('#annual-detail .annual-bar-label').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim())),
     size:await review.locator('#annual-detail .annual-bars').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth})),
    });
    const readCategories=async()=>({
     items:await review.locator('#annual-detail .annual-category-item').evaluateAll(nodes=>nodes.filter(node=>getComputedStyle(node).display!=='none').map(node=>{
      const icon=node.querySelector('.annual-category-icon'),name=node.querySelector('.annual-category-name'),value=node.querySelector('.annual-category-value');
      const iconBox=icon?.getBoundingClientRect(),nameBox=name?.getBoundingClientRect(),valueBox=value?.getBoundingClientRect();
      const nameStyle=name?getComputedStyle(name):null;
      const nameLineHeight=nameStyle?parseFloat(nameStyle.lineHeight):0;
      const nameLines=name&&nameBox&&nameLineHeight?Math.round(nameBox.height/nameLineHeight):0;
      return {
       rank:Number(node.dataset.categoryRank),
       top:node.classList.contains('is-top'),
       size:parseFloat(getComputedStyle(node).fontSize),
       name:name?.textContent.trim()||'',
       title:name?.getAttribute('title')||'',
       nameLines,
       whiteSpace:nameStyle?.whiteSpace||'',
       nameRight:nameBox?.right??0,valueLeft:valueBox?.left??0,iconRight:iconBox?.right??0,
       value:value?.textContent.trim()||'',
       sr:node.querySelector('.sr-only')?.textContent.trim()||'',
       icon:Boolean(node.querySelector('.annual-category-icon use')),
       fits:node.scrollWidth<=node.clientWidth+1,
       left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,
       boxTop:node.getBoundingClientRect().top,boxBottom:node.getBoundingClientRect().bottom,
       iconCenter:iconBox?iconBox.top+iconBox.height/2:0,
       nameCenter:nameBox?nameBox.top+nameBox.height/2:0,
       valueCenter:valueBox?valueBox.top+valueBox.height/2:0,
       nameColor:nameStyle?.color||'',
      };
     })),
     rest:await review.locator('#annual-detail .annual-bar-more-item').evaluateAll(nodes=>nodes.map(node=>({
      text:node.innerText.trim(),
      title:node.getAttribute('title')||'',
      aria:node.getAttribute('aria-label')||'',
      icon:node.querySelector('use')?.getAttribute('href')||'',
     }))),
     bars:await review.locator('#annual-detail .annual-bars, #annual-detail .annual-bar, #annual-detail .annual-bar-stem').count(),
     size:await review.locator('#annual-detail .annual-category-rank').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth})),
     gap:await review.locator('#annual-detail .annual-category-row').first().evaluate(node=>parseFloat(getComputedStyle(node).columnGap)),
     rowGap:await review.locator('#annual-detail .annual-category-rank').evaluate(node=>parseFloat(getComputedStyle(node).rowGap)),
     moreMargin:await review.locator('#annual-detail .annual-bar-more').count()
      ? await review.locator('#annual-detail .annual-bar-more').evaluate(node=>parseFloat(getComputedStyle(node).marginTop))
      : 0,
     deep:await review.evaluate(()=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
     }),
    });
    const assertCategoryRank=async(expectedTotal,label)=>{
     const rank=await readCategories();
     const viewport=review.viewportSize();
     const expectedFeatured=Math.min(viewport.width<=650?6:7,expectedTotal);
     assert.equal(rank.items.length,expectedFeatured,label+' keeps up to seven category rows, or six on narrow screens');
     assert.deepEqual(rank.items.map(item=>item.rank),rank.items.map((_,index)=>index+1),label+' keeps the original category order');
     assert.ok(rank.items.every((item,index)=>item.top===(index<3)),label+' emphasizes only the first three');
     if(rank.items.length>3)
      assert.ok(rank.items.slice(0,3).every(item=>item.size>rank.items[3].size),label+' top three use a larger font');
     assert.ok(rank.items.every(item=>item.icon&&item.name&&/^\d+$/.test(item.value)&&item.sr===item.name+' '+item.value&&item.fits),label+' category rows show icon, name, count and full accessible label without overflow');
     assert.ok(rank.items.every(item=>item.title===item.name),label+' category names keep full title hints');
     assert.ok(rank.items.slice(0,7).every(item=>item.nameColor===rank.deep),label+' first seven category names use the deep text colour');
     assert.ok(rank.items.every(item=>item.nameLines>=1&&item.whiteSpace==='normal'),label+' category names can wrap instead of truncating');
     assert.ok(rank.items.every(item=>Math.abs(item.iconCenter-item.nameCenter)<=1.5&&Math.abs(item.valueCenter-item.nameCenter)<=1.5),label+' category icon, name and value align vertically on one row');
     assert.ok(rank.items.every(item=>item.iconRight<=item.nameRight+1&&item.nameRight<=item.valueLeft+1),label+' category icon, name and value do not overlap');
     assert.ok(rank.items.every((item,index)=>rank.items.slice(index+1).every(other=>
      item.boxBottom<=other.boxTop+1||item.right<=other.left+1||other.boxBottom<=item.boxTop+1||other.right<=item.left+1)),label+' category items never overlap');
     assert.equal(rank.rest.length,Math.max(0,expectedTotal-expectedFeatured),label+' keeps the remainder compact');
     assert.ok(rank.rest.every(item=>item.text===item.title.match(/\d+$/)?.[0]&&item.title===item.aria&&/\d+$/.test(item.title)&&/[^\d]/.test(item.title)&&item.icon.startsWith('#icon-activity-')),label+' compact categories show only the icon and count while keeping full labels');
     assert.equal(rank.bars,0,label+' category ranking keeps no bar chart or proportional stems');
     assert.ok(rank.size.scroll<=rank.size.client+1,label+' category ranking does not overflow horizontally');
     assert.ok(rank.gap>=10,label+' category columns keep breathing room');
     assert.ok(rank.rowGap<=1,label+' category rows add no extra vertical gap');
     if(rank.rest.length)assert.ok(rank.moreMargin<=4,label+' compact remainder sits close to the second row');
     return rank;
    };
    let bars;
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
    const mobileOverview=await review.evaluate(()=>{
     const body=document.querySelector('#annual-body');
     const stats=body.querySelector('.annual-stats');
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
      statsBottom:box(stats).bottom, memoryTop:box(memory).top,
      memoryBeforeTable:Boolean(memory.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING),
      tableFits:table.scrollWidth<=table.clientWidth+1, overviewFits:overviewNode.scrollWidth<=overviewNode.clientWidth+1,
      cols,
     };
    });
    assert.ok(mobileOverview.memoryTop>=mobileOverview.statsBottom-1,'mobile memories follow the four tabs');
    assert.ok(mobileOverview.memoryTop-mobileOverview.statsBottom<=24,'mobile overview has no extra summary gap');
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
    await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const spacer=document.createElement('div');
     spacer.id='test-scroll-spacer';spacer.style.height='900px';
     document.querySelector('#annual-body').append(spacer);
     dialog.scrollTop=320;
    });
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
    await review.evaluate(()=>{document.querySelector('#test-scroll-spacer')?.remove();document.querySelector('#annual-review').scrollTop=0;});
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
     assert.equal(await review.locator('#annual-peak').count(),0,'overview keeps no text summary for a metric detail');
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
      const boundaryLines=await yearHeat.locator('[data-heat-date="2024-02-01"]').evaluate(cell=>{
       const weeks=cell.closest('.annual-year-weeks');
       const box=cell.getBoundingClientRect();
       const neighbor=date=>weeks.querySelector('[data-heat-date="'+date+'"]').getBoundingClientRect();
       const above=neighbor('2024-01-31'),below=neighbor('2024-02-02');
       const previous=neighbor('2024-01-25'),next=neighbor('2024-02-08');
       const top=getComputedStyle(cell,'::before');
       const left=getComputedStyle(cell,'::after');
       const cellStyle=getComputedStyle(cell);
       return {
        rowGap:box.top-above.bottom,columnGap:box.left-previous.right,
        topStyle:top.borderTopStyle,leftStyle:left.borderLeftStyle,
        topCenter:box.top+parseFloat(cellStyle.borderTopWidth)+parseFloat(top.top)+parseFloat(top.borderTopWidth)/2,
        leftCenter:box.left+parseFloat(cellStyle.borderLeftWidth)+parseFloat(left.left)+parseFloat(left.borderLeftWidth)/2,
        topEnd:box.right-parseFloat(cellStyle.borderRightWidth)-parseFloat(top.right),
        leftEnd:box.bottom-parseFloat(cellStyle.borderBottomWidth)-parseFloat(left.bottom),
        topMid:(box.top+above.bottom)/2,leftMid:(box.left+previous.right)/2,
        rightMid:(box.right+next.left)/2,bottomMid:(box.bottom+below.top)/2,
        cellTop:cellStyle.borderTopStyle,cellLeft:cellStyle.borderLeftStyle,
       };
      });
      assert.ok(boundaryLines.rowGap>=4&&boundaryLines.columnGap>=1&&boundaryLines.columnGap<=2,'month separators keep a visible row gap while narrowing the horizontal week gap');
      assert.equal(boundaryLines.topStyle,'dashed','month top separator is dashed');
      assert.equal(boundaryLines.leftStyle,'dashed','month side separator is dashed');
      assert.ok(Math.abs(boundaryLines.topCenter-boundaryLines.topMid)<0.25&&Math.abs(boundaryLines.leftCenter-boundaryLines.leftMid)<0.25,'separator stroke centers bisect the actual gaps between adjacent cells');
      assert.ok(Math.abs(boundaryLines.topEnd-boundaryLines.rightMid)<0.25&&Math.abs(boundaryLines.leftEnd-boundaryLines.bottomMid)<0.25,'separator ends meet at the actual gap centers for turning corners');
      assert.equal(boundaryLines.cellTop,'solid','month separators do not replace the cell border');
      assert.equal(boundaryLines.cellLeft,'solid','month side separators do not press the cell edge');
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
      assert.equal(await detail.locator('[data-heat-date="2024-01-10"] .annual-heatmap-count').count(),0,'month heatmap hides visible event counts');
      assert.match(await detail.locator('[data-heat-date="2024-01-10"] .sr-only').textContent(),/2024年1月10日，1 件事件/,'month heatmap keeps accessible counts');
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
    const mobileRank=await assertCategoryRank(12,'mobile');
    assert.equal(new Set(mobileRank.items.map(item=>item.name)).size,mobileRank.items.length,'mobile category rows are distinct');
    assert.ok(mobileRank.items.every(item=>categoryLabels.has(item.name)),'mobile category rows use activity labels');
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
    assert.ok(await restCategories.isVisible(),'categories beyond rank seven keep a concise data list');
    assert.equal((await review.locator('#annual-detail .annual-side-module h4').first().textContent()).trim(),'类别排行','category ranking uses the concise heading');
    assert.equal(await restCategories.locator('.annual-bar-more-item').count(),12-mobileRank.items.length,'remaining categories include every category outside the featured rows');
    assert.doesNotMatch(await restCategories.textContent(),/其余/,'truncated categories drop the redundant lead-in');
    const eventsModuleText=await review.locator('#annual-detail .annual-side-module').first().textContent();
    const eventsAccessibleText=eventsModuleText+' '+mobileRank.rest.map(item=>item.aria).join(' ');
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
    const performanceSummary=performance.locator('.annual-performance-summary');
    assert.equal(await performanceSummary.locator('.annual-performance-stat').count(),3,'performance heading summarises every performed category');
    const performanceSummaryItems=await performanceSummary.locator('.annual-performance-stat').evaluateAll(nodes=>nodes.map(node=>({
      count:node.querySelector('b')?.textContent||'',
      icon:node.querySelector('use')?.getAttribute('href')||'',
      aria:node.getAttribute('aria-label')||'',
      title:node.getAttribute('title')||'',
    })));
    assert.ok(performanceSummaryItems.every(item=>/^\d+$/.test(item.count)&&item.icon.startsWith('#icon-activity-')&&/\d+ 次$/.test(item.aria)&&item.aria===item.title),'performance summary pairs type icons and counts with full labels');
    const performanceHeadBox=await performance.locator('.annual-side-head').boundingBox();
    const performanceSummaryBox=await performanceSummary.boundingBox();
    assert.ok(performanceHeadBox&&performanceSummaryBox&&performanceSummaryBox.x+performanceSummaryBox.width>=performanceHeadBox.x+performanceHeadBox.width-2,'performance summary sits at the right edge of the heading');
    const reviewNameStyles=await review.evaluate(()=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const deep=getComputedStyle(probe).color;
      probe.remove();
      const read=selector=>[...document.querySelectorAll(selector)].filter(node=>node.getClientRects().length).map(node=>{
        const style=getComputedStyle(node);
        return {color:style.color,weight:style.fontWeight,size:style.fontSize,text:node.textContent.trim()};
      });
      const event=getComputedStyle(document.querySelector('.event-row-title'));
      return {deep,event:{color:event.color,weight:event.fontWeight,size:event.fontSize},performance:read('.annual-performance-name'),memories:read('.annual-memory-name')};
    });
    assert.ok(reviewNameStyles.performance.length>0&&reviewNameStyles.performance.every(item=>item.color===reviewNameStyles.event.color&&item.weight===reviewNameStyles.event.weight&&item.size===reviewNameStyles.event.size),'mobile performance names match the homepage event typography');
    assert.ok(reviewNameStyles.memories.every(item=>item.color===reviewNameStyles.deep&&item.weight==='400'),'review memory names use the deeper homepage colour with normal weight');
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
    await review.waitForSelector('#annual-partner-body [data-annual-partner]');
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'partner ranking drops the old bar chart');
    assert.ok(await review.locator('#annual-partner-body [data-annual-partner]').count()>=1,'partner ranking lists every partner row directly');
    const partnerTexts=await review.locator('#annual-partner-body [data-annual-partner]').evaluateAll(nodes=>nodes.map(node=>node.innerText.replace(/\s+/g,' ').trim()));
    assert.ok(partnerTexts.length>=1&&partnerTexts.every(text=>/^\S+ \d+$/.test(text)&&!text.includes('同行')),'partner capsules keep a single name and count line');

    await review.locator('[data-annual-stat="places"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'places keep no chart on a narrow screen');
    assert.equal(await review.locator('#annual-detail .annual-detail-row').count(),0,'places no longer repeat the annual top rows');
    const topPlaceStyle=await review.locator('#annual-top-places .annual-row .annual-name').first().evaluate(node=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const deep=getComputedStyle(probe).color;
      probe.remove();
      const style=getComputedStyle(node);
      return {color:style.color,weight:style.fontWeight,deep};
    });
    assert.equal(topPlaceStyle.weight,'400','top-place ranking uses normal text weight');
    assert.equal(topPlaceStyle.color,topPlaceStyle.deep,'top-place names use the deeper homepage name colour');
    const topPlaceMarks=await review.locator('#annual-top-places .annual-row').evaluateAll(nodes=>nodes.map(node=>{
      const medal=node.querySelector('.annual-rank-medal'),number=node.querySelector('.annual-rank-number');
      return {
        rank:Number(node.dataset.annualPlace)+1,
        medal:medal?.getAttribute('data-annual-medal')||'',
        medalText:medal?.textContent.trim()||'',
        number:number?.getAttribute('data-annual-rank')||'',
        numberText:number?.textContent.trim()||'',
        before:getComputedStyle(node,'::before').content,
        after:getComputedStyle(node,'::after').content,
      };
    }));
    assert.ok(topPlaceMarks.length>=1,'places list ranks its top places');
    const medalRanks=topPlaceMarks.slice(0,3).map(item=>item.medal);
    assert.deepEqual(medalRanks,medalRanks.map((_,index)=>String(index+1)),'top three places show gold, silver and bronze medals');
    assert.deepEqual(topPlaceMarks.slice(0,3).map(item=>item.medalText),medalRanks,'medals carry their rank digits');
    assert.ok(topPlaceMarks.slice(3,5).every((item,index)=>item.number===String(index+4)&&item.numberText===String(index+4)),'ranks four and five use rank number markers');
    assert.ok(topPlaceMarks.every(item=>item.before==='none'&&item.after==='none'),'top-place rows drop percentage bars');
    const firstRecord=review.locator('#annual-detail .annual-first-places');
    assert.ok(await firstRecord.isVisible(),'places show the first-record list inline');
    assert.match((await review.locator('#annual-detail #annual-new').textContent()).replace(/\s+/g,' ').trim(),/^首次记录 · \d+ 个$/,'first-record heading keeps its count');
    assert.ok(await firstRecord.locator('[data-annual-new-place]').count()>0,'first-record list keeps place rows');
    const compactFirstList=await firstRecord.locator('.places-list').evaluate(node=>({
     rows:node.querySelectorAll('.places-item').length,client:node.clientHeight,scroll:node.scrollHeight,
    }));
    assert.ok(compactFirstList.rows<5&&compactFirstList.client<205&&compactFirstList.scroll<=compactFirstList.client+1,'small first-record lists size to their rows without empty viewport space');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>getComputedStyle(node).fontWeight),'400','first-record place names use normal body weight');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const deep=getComputedStyle(probe).color;
      probe.remove();
      return getComputedStyle(node).color===deep;
    }),true,'first-record place names use the deeper homepage colour');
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
    await review.evaluate(()=>history.back());
    await review.waitForSelector('#report-preview-dialog[open]',{state:'detached'});
    assert.equal(await review.evaluate(()=>document.activeElement.id),'annual-export');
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
    const wideRank=await assertCategoryRank(12,'wide desktop');
    assert.equal(new Set(wideRank.items.map(item=>item.name)).size,wideRank.items.length,'wide category rows are distinct');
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
     assert.equal(await review.locator('#report-preview-position').textContent(),'全国足迹 2/3');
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
    assert.ok(await review.locator('#annual-overview .annual-memory-panel').isVisible(),'overview memories return with the overview');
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
    const narrowRank=await assertCategoryRank(12,'320px');
    assert.equal(narrowRank.items.length,6,'320px keeps ranks one to six featured categories');
    const narrowRest=review.locator('#annual-detail .annual-bar-more');
    assert.doesNotMatch(await narrowRest.textContent(),/其余/,'320px drops the remaining-category lead-in');
    const narrowRestItems=await narrowRest.locator('.annual-bar-more-item').evaluateAll(nodes=>nodes.map(node=>({
     text:node.innerText.trim(),
     title:node.getAttribute('title')||'',
     icon:Boolean(node.querySelector('use')),
    })));
    assert.equal(narrowRestItems.length,12-narrowRank.items.length,'320px keeps the remaining category data compact');
    assert.ok(narrowRestItems.every(item=>item.text===item.title.match(/\d+$/)?.[0]&&item.icon),'320px compact categories show only the icon and count');
    assert.ok(await review.locator('#annual-detail .annual-performance-panel').isVisible(),'320px keeps the performance panel');
    assert.equal(await review.locator('#annual-detail .annual-detail-head, #annual-detail .annual-detail-change').count(),0,'320px drops visible detail heading and year-over-year note');
    assert.equal(await review.locator('#annual-detail').getAttribute('aria-labelledby'),'annual-detail-title','320px keeps the accessible detail name');
    assert.equal(await review.locator('#annual-detail-title').textContent(),'事件详情');
    assert.equal(await review.locator('#annual-detail-unit').textContent(),'单位：件');
    assert.ok(await review.locator('#annual-detail-unit').evaluate(node=>node.classList.contains('sr-only')),'320px keeps the unit hint screen-reader only');
    assert.equal(await review.locator('#annual-detail').evaluate(node=>/比(?:上年|上年同期)(?:多|少)|与上年(?:同期)?持平/.test(node.innerText)),false,'320px keeps no year-over-year copy');
    assert.ok(await review.locator('#annual-detail .annual-category-item').first().evaluate(node=>node.matches('button')&&parseFloat(getComputedStyle(node).borderTopWidth)>0),'category entries are framed button capsules');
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
    assert.deepEqual(crossYear.labels,['2023年','2024年'],'cross-year overview lists one item per natural year');
    assert.ok(crossYear.zeroClean&&crossYear.activeBars,'cross-year overview keeps zero years clean and nonzero peaks visible');
    assert.equal(await review.locator('#annual-months, #annual-month-detail, #annual-year-detail, .annual-overview-collapse').count(),0,'custom overview removes duplicate monthly chart, month detail and twelve-month table');
    assert.equal(await review.locator('#annual-year-distribution').isVisible(),false,'overview uses its own yearly summary without duplicating the detail year chart');
    await review.locator('#annual-year-select').selectOption('2026');
    await review.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===12&&document.querySelector('#annual-overview-table tbody tr th')?.textContent.includes('1月'));
    const emptyOverview=await review.evaluate(()=>{
     const table=document.querySelector('#annual-overview-table');
     const nums=[...table.querySelectorAll('.annual-overview-num')];
     return {allZero:nums.every(cell=>cell.classList.contains('is-zero')), bars:table.querySelectorAll('.annual-overview-bar').length, peaks:table.querySelectorAll('.is-peak').length, summaryText:document.querySelector('#annual-peak, .annual-summary-lead')?.innerText.trim()||''};
    });
    assert.ok(emptyOverview.allZero&&emptyOverview.bars===0&&emptyOverview.peaks===0,'empty and future months draw no bars or peaks');
    assert.equal(emptyOverview.summaryText,'','empty year adds no replacement summary copy');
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
    await review.setViewportSize({width:390,height:844});
    await backEvent.click();
    const placeTrigger=review.locator('#event-detail-dialog [data-event-place]').first();
    await placeTrigger.tap();
    await review.waitForSelector('#place-detail-dialog[open]');
    await review.evaluate(()=>history.back());
    await review.waitForSelector('#place-detail-dialog[open]',{state:'detached'});
    assert.ok(await placeTrigger.evaluate(node=>node===document.activeElement));
    assert.equal(await review.locator('#event-detail-dialog[open]').count(),1);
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
    await review.setViewportSize({width:1280,height:844});
    await review.click('#annual');
    await review.waitForSelector('#annual-review[open]');
    for(const width of [390,1280,390,1280]){
     await review.setViewportSize({width,height:844});
     await review.waitForFunction(()=>history.state?.atlasAnnual===true);
    }
    await review.evaluate(()=>history.back());
    await review.waitForFunction(()=>!document.querySelector('#annual-review').open);
    assert.notEqual(await review.evaluate(()=>history.state?.atlasAnnual),true);
    await review.setViewportSize({width:390,height:844});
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
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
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
      const range=document.createRange();
      range.selectNodeContents(node);
      const textRect=range.getBoundingClientRect();
      return {text:node.textContent,current:node.classList.contains('is-current-week'),visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top,textLeft:textRect.left,textRight:textRect.right};
     });
     return {
      days:['2024-01-10','2024-01-11','2024-01-12','2024-01-13','2024-01-14','2024-01-15','2024-01-16','2024-01-17'].map(date=>[date,read(date)]),
      legendText:legend.textContent,
      swatches:[...legend.querySelectorAll('i.is-level-active')].map(node=>({strength:node.style.getPropertyValue('--heat-strength'),background:getComputedStyle(node).backgroundColor})),
      weeks,
      weekCount:weeks.length,
      outside:panel.querySelectorAll('.annual-heatmap-cell.is-outside').length,
      blank:panel.querySelectorAll('.annual-heatmap-cell.is-blank').length,
     };
    });
    const expectedCounts=[1,2,3,4,6,7,8];
    assert.deepEqual(yearScale.days.slice(0,7).map(([,day])=>day.count),expectedCounts,'year heatmap keeps exact daily counts');
    assert.deepEqual(yearScale.days.slice(0,7).map(([,day])=>parseInt(day.strength,10)),[30,40,50,60,80,90,100],'each count maps continuously between the shared period minimum and maximum');
    assert.equal(yearScale.days[6][1].strong,true);
    assert.equal(yearScale.days[3][1].strong,false);
    assert.notEqual(yearScale.days[0][1].background,yearScale.days[6][1].background,'count 1 and the maximum render different shades');
    assert.notEqual(yearScale.days[0][1].background,yearScale.days[7][1].background,'one active day is clearly darker than the zero fill');
    assert.equal(yearScale.days[7][1].count,0);
    assert.equal(yearScale.days[7][1].zero,true,'zero days stay distinct from active days');
    assert.equal(yearScale.days[7][1].strength,'');
    assert.equal(yearScale.legendText.includes('8 件'),true,'legend follows the actual maximum of eight');
    assert.doesNotMatch(yearScale.legendText,/2–3|4–6|7 件以上/,'legend drops fixed ranges');
    assert.equal(yearScale.swatches.length,8,'legend exposes every count up to the actual maximum');
    assert.equal(yearScale.outside,0,'full-year period has no out-of-range cells');
    assert.ok(yearScale.blank>0,'full-year grid keeps trailing blank padding cells');
    assert.doesNotMatch(yearScale.legendText,/范围外/,'full-year legend hides the out-of-range key when it never appears');
    assert.equal(new Set(yearScale.swatches.map(item=>item.strength)).size,8,'legend shades advance with every count');
    assert.equal(new Set(yearScale.swatches.map(item=>item.background)).size,8,'legend shades are visually distinct');
    assert.equal(yearScale.weekCount,53);
    const adjacentTextOverlaps=yearScale.weeks.map((week,index)=>{
     const prev=yearScale.weeks[index-1];
     return prev&&Math.abs(week.top-prev.top)<2&&week.textLeft<prev.textRight-0.01;
    });
    if(adjacentTextOverlaps.some(Boolean))
     assert.ok(yearScale.weeks.filter(week=>week.visible).length<yearScale.weekCount,'narrow screen hides alternate week labels when text overlaps');
    else
     assert.equal(yearScale.weeks.filter(week=>week.visible).length,yearScale.weekCount,'narrow screen shows every week label when text fits');
    const visibleWeeks=yearScale.weeks.filter(week=>week.visible);
    for(let index=1;index<visibleWeeks.length;index++){
     if(Math.abs(visibleWeeks[index].top-visibleWeeks[index-1].top)<2)
      assert.ok(visibleWeeks[index].textLeft>=visibleWeeks[index-1].textRight-0.01,'visible week labels do not overlap');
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
        text,title:label.getAttribute('title')||'',center:(rect.left+rect.right)/2,expected:(left+right)/2,left:rect.left,right:rect.right,top:rect.top,
        within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1,
       };
      });
     });
    });
    assert.equal(monthCenters.length,12,'full-year heatmap keeps twelve month labels');
    assert.ok(monthCenters.every(item=>/^\d{1,2}月$/.test(item.text)),'single-year month labels add no year');
    assert.ok(monthCenters.every(item=>item.title==='2024年'+Number(item.text.match(/(\d+)月/)[1])+'月'),'month label hover keeps the full year and month');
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
    assert.equal(januaryScale.swatches,8,'January month heatmap follows the shared period range');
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
    assert.deepEqual(februaryScale.swatches,['1 件','2 件','3 件','4 件','5 件','6 件','7 件','8 件'],'every month uses the same shared period scale');
    assert.equal(februaryScale.legendText.includes('7 件'),true);
    assert.equal(februaryScale.day10.strength,'30%');
    assert.equal(februaryScale.day11.strength,'40%');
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
    assert.equal(await page.locator('#annual-year-distribution').count(),1,'a single-year custom period keeps its yearly summary');
    assert.equal(await page.locator('#annual-years .annual-year-bar').count(),1,'a single-year custom period renders its one year bar');
    assert.equal(await page.locator('#annual-years .annual-year-bar').first().getAttribute('data-annual-year'),'2024');
    const customHeat=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-month-heatmap-cell')];
     const cell=month=>{const node=cells.find(item=>item.dataset.heatYear==='2024'&&Number(item.dataset.heatMonth)===month);return {state:node?.dataset.heatState||'',count:node?.dataset.heatCount||'',aria:node?.getAttribute('aria-label')||'',title:node?.getAttribute('title')||'',className:node?.className||''};};
     return {
      outsideTotal:panel.querySelectorAll('.annual-month-heatmap-cell.is-outside').length,
      outside:cell(2),
      january:cell(1),
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
      headers:[...panel.querySelectorAll('.annual-month-year-head span')].map(node=>node.textContent.trim()),
     };
    });
    assert.equal(customHeat.outsideTotal,11,'only the touched month stays in range in a partial custom year');
    assert.match(customHeat.outside.className,/is-outside/,'months before or after the custom range use the outside state');
    assert.match(customHeat.outside.aria,/范围外/);
    assert.ok(customHeat.january.state==='active'||customHeat.january.state==='zero','the touched month stays distinct from outside months');
    assert.equal(customHeat.january.title,customHeat.january.aria);
    assert.match(customHeat.legend,/范围外/);
    assert.match(customHeat.legend,/无记录/);
    assert.deepEqual(customHeat.headers.slice(1),Array.from({length:12},(_,i)=>String(i+1)));
    await page.locator('[data-annual-stat="events"]').click();
    const sparseCategories=await page.evaluate(()=>{
     const module=document.querySelector('#annual-detail .annual-side-module');
     const items=[...module.querySelectorAll('.annual-category-item')];
     return {
      count:items.length,
      top:items.every(item=>item.classList.contains('is-top')),
      names:items.map(item=>item.querySelector('.annual-category-name')?.textContent.trim()||''),
      more:module.querySelectorAll('.annual-bar-more-item').length,
      bars:module.querySelectorAll('.annual-bars, .annual-bar, .annual-bar-stem').length,
      overflow:module.scrollWidth>module.clientWidth+1,
      sameRow:items.length<2||items.every(item=>Math.abs(item.getBoundingClientRect().top-items[0].getBoundingClientRect().top)<=1),
      fits:items.every(item=>item.scrollWidth<=item.clientWidth+1),
     };
    });
    assert.equal(sparseCategories.count,2,'fewer than three categories render only the actual categories');
    assert.equal(sparseCategories.top,true,'all categories under three use the top rank treatment');
    assert.ok(sparseCategories.names.length===2&&sparseCategories.names.every(Boolean),'sparse category rows keep their names');
    assert.equal(sparseCategories.more,0,'fewer than eight categories keep no compact remainder');
    assert.equal(sparseCategories.bars,0,'sparse categories keep no bar chart');
    assert.equal(sparseCategories.overflow,false,'sparse category rows fit the narrow card');
    assert.equal(sparseCategories.sameRow,true,'fewer categories share the actual row count');
    assert.equal(sparseCategories.fits,true,'sparse category rows keep their content inside');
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
      return {
       tracks:getComputedStyle(body).gridTemplateColumns==='none'?[]:getComputedStyle(body).gridTemplateColumns.trim().split(/\s+/).map(parseFloat),
       overflow:detail.scrollWidth>detail.clientWidth+1,
       summary:rect(summary),side:rect(side),sideDisplay:getComputedStyle(side).display,
       cards:cards.map(node=>({...rect(node),id:node.id,className:node.className})),
       dotContent:head?getComputedStyle(head,'::before').content:'',
      };
     },key);
     assert.equal(layout.overflow,false,key+' wide detail has no horizontal overflow');
     assert.equal(layout.tracks.length,2,key+' wide detail uses two columns');
     assert.ok(Math.abs(layout.tracks[0]-layout.tracks[1])<1,key+' wide detail columns are equal width');
     assert.equal(layout.dotContent,'none',key+' monthly chart heading has no metric dot');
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
      assert.ok(Math.abs(first.width-top.width)<1,'first-record card matches the top-place card width at half page width');
      assert.ok(Math.abs(first.left-top.left)<1,'first-record card sits in the same column as the top-place card');
      assert.ok(first.top>=top.bottom-1,'first-record card sits below the top-place card');
      assert.ok(Math.abs((first.top-top.bottom)-10)<=2,'first-record card follows the top-place card with the shared column gap');
      const beforeDetail=await page.evaluate(()=>{
       const rect=node=>{const r=node.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
       return {
        summary:rect(document.querySelector('#annual-summary')),
        top:rect(document.querySelector('#annual-detail .annual-side-module')),
        first:rect(document.querySelector('.annual-first-places')),
       };
      });
      await page.locator('#annual-months button').first().click();
      await page.locator('#annual-month-detail').waitFor({state:'visible'});
      const withMonthDetail=await page.evaluate(()=>{
       const rect=node=>{const r=node.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
       return {
        summary:rect(document.querySelector('#annual-summary')),
        top:rect(document.querySelector('#annual-detail .annual-side-module')),
        first:rect(document.querySelector('.annual-first-places')),
       };
      });
      assert.ok(withMonthDetail.summary.height>beforeDetail.summary.height+10,'expanding monthly places grows only the monthly distribution column');
      assert.ok(Math.abs(withMonthDetail.first.top-beforeDetail.first.top)<=1.5,'first-record card does not move when monthly distribution grows');
      assert.ok(Math.abs((withMonthDetail.first.top-withMonthDetail.top.bottom)-10)<=2,'first-record card remains directly under top places');
      assert.ok(withMonthDetail.first.top<withMonthDetail.summary.bottom,'first-record card stays beside the taller monthly distribution instead of being pushed below it');
      await page.locator('#annual-months button').first().click();
      await page.locator('#annual-month-detail').waitFor({state:'hidden'});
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
    await page.locator('#annual-range-from').fill('2022-12-31');
    await page.locator('#annual-range-to').fill('2023-01-01');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===2&&document.querySelector('#annual-overview-table tbody tr')?.innerText.includes('2022年'));
    if(await page.locator('#annual-overview').evaluate(node=>node.hidden)){
      await page.locator('.annual-stat[aria-pressed="true"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
    }
    const customOverview=await page.evaluate(()=>({
      title:document.querySelector('#annual-overview-title')?.textContent.trim()||'',
      labels:[...document.querySelectorAll('#annual-overview-table tbody tr th')].map(node=>node.innerText.trim()),
      monthCharts:document.querySelectorAll('#annual-months, #annual-month-detail, #annual-year-detail').length,
      yearChartHidden:document.querySelector('#annual-year-distribution')?.hidden!==false,
    }));
    assert.equal(customOverview.title,'年度概览','custom homepage summarizes natural years');
    assert.deepEqual(customOverview.labels,['2022年','2023年'],'custom homepage renders one row per natural year');
    assert.equal(customOverview.monthCharts,0,'custom homepage drops the duplicate monthly chart and month tables');
    assert.equal(customOverview.yearChartHidden,true,'custom homepage keeps only its yearly overview table');
    await page.locator('[data-annual-overview-year="2022"]').click();
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-body').isVisible(),true,'year records expand in place without replacing the review page');
    assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),0);
    const overviewYearRecords=await page.evaluate(()=>{
      const panel=document.querySelector('#annual-drilldown');
      return {
        rows:panel.querySelectorAll('.annual-inline-events .annual-month-event-title').length,
        details:[...panel.querySelectorAll('.annual-month-row time')].map(node=>node.textContent.trim()),
        inOverview:Boolean(panel.closest('#annual-overview-table')),
        monthTableRows:panel.querySelectorAll('tr[data-year-month-row]').length,
      };
    });
    assert.equal(overviewYearRecords.rows,0,'a zero year expands an empty record list instead of a twelve-month table');
    assert.match(await page.locator('#annual-drilldown').textContent(),/暂无记录/,'empty year expansion explains there are no in-range records');
    assert.equal(overviewYearRecords.inOverview,true,'year records open inside the overview module');
    assert.equal(overviewYearRecords.monthTableRows,0,'year expansion no longer renders a twelve-month table');
    await page.locator('.annual-trigger-active').click();
    await page.locator('#annual-drilldown').waitFor({state:'hidden'});
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    assert.equal(await page.locator('#annual-months, #annual-month-detail').count(),0,'custom metric details drop the duplicate monthly chart and month detail');
    const customYears=await page.evaluate(()=>({
      title:document.querySelector('#annual-year-title')?.textContent.trim()||'',
      years:[...document.querySelectorAll('#annual-years .annual-year-bar')].map(node=>({
        year:node.dataset.annualYear,label:node.getAttribute('aria-label')||'',title:node.getAttribute('title')||'',
        short:node.querySelector('.annual-year-label')?.textContent.trim()||'',text:node.textContent.trim(),
        top:node.getBoundingClientRect().top,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,
      })),
      unit:document.querySelector('#annual-detail-unit')?.textContent||'',
    }));
    const customYearsFit=await page.locator('#annual-years').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth}));
    assert.equal(customYears.title,'年度分布','custom metric details keep the yearly distribution as their only yearly summary');
    assert.deepEqual(customYears.years.map(item=>item.year),['2022','2023'],'yearly distribution lists natural years in ascending order');
    assert.ok(customYears.years.every(item=>item.label.startsWith(item.year+'年，')&&item.title===item.label),'yearly bars expose full years in aria and hover hints');
    assert.deepEqual(customYears.years.map(item=>item.short),["'22","'23"],'yearly bar labels shorten to two-digit years');
    assert.ok(customYears.years.every(item=>item.short==="'"+item.year.slice(-2)&&!item.text.includes(item.year+'年')),'visible yearly labels use the short year form');
    assert.ok(customYears.years.every(item=>Math.abs(item.top-customYears.years[0].top)<=1),'yearly bars share a single row');
    assert.ok(customYearsFit.scroll<=customYearsFit.client+1,'yearly bars fit the container without wrapping overflow');
    assert.match(await page.locator('#annual-years .annual-year-bar').first().getAttribute('aria-label'),/^2022年，\d+ 天$/,'yearly distribution switches units with the metric');
    const readMatrix=()=>page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-month-heatmap-cell')];
     const node=(y,m)=>cells.find(item=>Number(item.dataset.heatYear)===y&&Number(item.dataset.heatMonth)===m);
     return {
      years:[...panel.querySelectorAll('.annual-month-year-row:not(.annual-month-year-head) .annual-month-year-label')].map(el=>el.textContent.trim()),
      cellCount:cells.length,
      outside:panel.querySelectorAll('.annual-month-heatmap-cell.is-outside').length,
      zero:panel.querySelectorAll('.annual-month-heatmap-cell.is-level-0').length,
      active:panel.querySelectorAll('.annual-month-heatmap-cell.is-level-active').length,
      clipped:panel.querySelectorAll('.annual-month-heatmap-cell.is-clipped').length,
      monthHeaders:[...panel.querySelectorAll('.annual-month-year-head span')].slice(1).map(el=>el.textContent.trim()),
      cells:cells.map(el=>({year:Number(el.dataset.heatYear),month:Number(el.dataset.heatMonth),state:el.dataset.heatState||'',aria:el.getAttribute('aria-label')||''})),
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
      scale:[...panel.querySelectorAll('.annual-heatmap-legend span')].filter(span=>/\d+ 天/.test(span.textContent)).map(span=>span.textContent.trim()),
     };
    });
    const crossYearMatrix=await readMatrix();
    assert.deepEqual(crossYearMatrix.years,["'22","'23"],'custom heatmap lists every touched natural year');
    assert.equal(crossYearMatrix.cellCount,24,'custom heatmap keeps 12 month columns per year');
    assert.equal(crossYearMatrix.outside,22,'out-of-range months remain separate from in-range months');
    assert.equal(crossYearMatrix.active+crossYearMatrix.zero,2,'the two in-range months are zero or active, never outside');
    const cellOf=(matrix,y,m)=>matrix.cells.find(cell=>cell.year===y&&cell.month===m)||{state:'',aria:''};
    assert.equal(cellOf(crossYearMatrix,2022,12).state,'zero');
    assert.equal(cellOf(crossYearMatrix,2023,1).state,'zero');
    assert.match(cellOf(crossYearMatrix,2022,12).aria,/2022年12月，0 个活跃日，无记录/);
    assert.match(cellOf(crossYearMatrix,2023,1).aria,/2023年1月，0 个活跃日，无记录/);
    assert.match(cellOf(crossYearMatrix,2022,11).aria,/2022年11月，范围外/);
    assert.match(crossYearMatrix.legend,/范围外/);
    assert.match(crossYearMatrix.legend,/无记录/);
    assert.deepEqual(crossYearMatrix.scale,[],'empty matrix legend shows no value swatch');
    assert.deepEqual(await page.locator('.annual-month-year-label[role="rowheader"]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['2022年','2023年']);
    assert.deepEqual(crossYearMatrix.monthHeaders,Array.from({length:12},(_,i)=>String(i+1)));
    await page.locator('#annual-range-from').fill('2022-12-01');
    await page.locator('#annual-range-to').fill('2023-01-31');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelectorAll('#annual-detail .annual-month-heatmap-cell').length===24);
    const fullMonthMatrix=await readMatrix();
    assert.equal(fullMonthMatrix.outside,22,'full-month cross-year range still marks untouched months outside');
    assert.equal(fullMonthMatrix.clipped,0,'full calendar months are not clipped at either edge');
    await page.locator('#annual-range-from').fill('2022-11-15');
    await page.locator('#annual-range-to').fill('2024-02-10');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelectorAll('#annual-detail .annual-month-year-row:not(.annual-month-year-head)').length===3);
    const multiYearMatrix=await readMatrix();
    assert.deepEqual(multiYearMatrix.years,["'22","'23","'24"]);
    assert.equal(multiYearMatrix.cellCount,36,'three touched years keep twelve month cells each');
    assert.equal(multiYearMatrix.outside,20,'untouched leading and trailing months are outside the range');
    assert.equal(multiYearMatrix.clipped,2,'the first and last partial months are clipped to the selected dates');
    assert.equal(multiYearMatrix.active+multiYearMatrix.zero,16,'every in-range month is either zero or active');
    assert.equal(multiYearMatrix.scale.length,2,'multi-level matrix legend keeps its minimum and maximum swatches');
    assert.notEqual(multiYearMatrix.scale[0],multiYearMatrix.scale[1],'multi-level legend values are distinct');
    const readYearBars=()=>page.evaluate(()=>{
     const bars=[...document.querySelectorAll('#annual-years .annual-year-bar')];
     const container=document.querySelector('#annual-years');
     return {
      bars:bars.map(node=>{const box=node.getBoundingClientRect(),label=node.querySelector('.annual-year-label');return {year:node.dataset.annualYear,short:label?.textContent.trim()||'',aria:node.getAttribute('aria-label')||'',title:node.getAttribute('title')||'',expanded:node.getAttribute('aria-expanded'),top:box.top,left:box.left,right:box.right,labelScroll:label?.scrollWidth||0,labelClient:label?.clientWidth||0};}),
      client:container?.clientWidth||0,scroll:container?.scrollWidth||0,
     };
    });
    const wideYears=await readYearBars();
    assert.equal(wideYears.bars.length,3,'multi-year custom period lists every natural year');
    assert.deepEqual(wideYears.bars.map(item=>item.short),["'22","'23","'24"],'multi-year labels abbreviate each natural year');
    assert.ok(wideYears.bars.every(item=>item.title===item.aria&&item.title.startsWith(item.year+'年，')),'year bars keep full years in hover and aria labels');
    assert.ok(wideYears.bars.every(item=>Math.abs(item.top-wideYears.bars[0].top)<=1),'1280 yearly bars share a single row');
    assert.ok(wideYears.scroll<=wideYears.client+1,'1280 yearly bars fit on one row without overflow');
    await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').click();
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-body').isVisible(),true,'year summary expands records in place without replacing the review page');
    const yearRecords=await page.evaluate(()=>{
      const panel=document.querySelector('#annual-drilldown');
      return {
        rows:panel.querySelectorAll('.annual-inline-events .annual-month-event-title').length,
        details:[...panel.querySelectorAll('.annual-month-row time')].map(node=>node.textContent.trim()),
        inYearDistribution:Boolean(panel.closest('#annual-year-distribution')),
        monthTable:panel.querySelectorAll('tr[data-year-month-row]').length,
        yearDetail:document.querySelectorAll('#annual-year-detail').length,
      };
    });
    assert.ok(yearRecords.rows>=1,'expanded year includes its in-range records');
    assert.ok(yearRecords.details.every(text=>text.startsWith("'24/")),'expanded year records only include that natural year');
    assert.equal(yearRecords.inYearDistribution,true,'year records expand inside the year distribution module');
    assert.equal(yearRecords.monthTable,0,'year expansion does not render a twelve-month statistics table');
    assert.equal(yearRecords.yearDetail,0,'the old twelve-month detail container is removed');
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').getAttribute('aria-expanded'),'true');
    await page.locator('.annual-trigger-active').click();
    await page.locator('#annual-drilldown').waitFor({state:'hidden'});
    assert.ok(await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').evaluate(node=>node===document.activeElement),'closing year records restores focus to its year bar');
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').getAttribute('aria-expanded'),'false');
    await page.locator('#annual-years .annual-year-bar[data-annual-year="2023"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),0);
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2023"]').getAttribute('aria-expanded'),'true');
    assert.match(await page.locator('#annual-drilldown').textContent(),/暂无记录/,'keyboard-opened empty year explains there are no in-range records');
    await page.locator('.annual-trigger-active').click();
    await page.locator('#annual-drilldown').waitFor({state:'hidden'});
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2023"]').getAttribute('aria-expanded'),'false');
    await page.setViewportSize({width:320,height:700});
    await page.waitForFunction(()=>document.querySelectorAll('#annual-years .annual-year-bar').length===3);
    const narrowYears=await readYearBars();
    assert.equal(narrowYears.bars.length,3,'320 keeps all natural years in the yearly distribution');
    assert.ok(narrowYears.bars.every(item=>Math.abs(item.top-narrowYears.bars[0].top)<=1),'320 yearly bars share a single row');
    assert.ok(narrowYears.scroll<=narrowYears.client+1,'320 yearly bars fit without horizontal overflow');
    assert.ok(narrowYears.bars.every(item=>item.labelScroll<=item.labelClient+1),'320 short year labels are not clipped');
    assert.ok(narrowYears.bars.every((item,index)=>narrowYears.bars.slice(index+1).every(other=>item.right<=other.left+1||other.right<=item.left+1)),'320 yearly bars do not overlap');
    const narrowHeat=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-month-heatmap-cell')];
     return {rows:panel.querySelectorAll('.annual-month-year-row').length,minHeight:Math.min(...cells.map(cell=>cell.getBoundingClientRect().height))};
    });
    assert.equal(narrowHeat.rows,4,'320 keeps the month header row plus three year rows');
    assert.ok(narrowHeat.minHeight>=24,'320 month cells keep a readable minimum height');
    await page.setViewportSize({width:1280,height:900});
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
      assert.equal((await crossTitle.textContent()).trim(),'相关事件：2 件','partner event title drops the trailing time range');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2023/12/31 至 2024/01/02','cross-year partner range keeps both years in the unified summary');
      assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'相关地点：2 个','partner places show the distinct place total');
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库'],'partner dialog offers only current and full-library scopes');
      assert.equal(await page.locator('#partner-detail-body [data-partner-scope="current"]').getAttribute('aria-pressed'),'true','partner dialog defaults to current scope');
      assert.deepEqual((await page.locator('#partner-events-list time').allTextContents()).map(text=>text.trim()),['\x2724/01/02','\x2723/12/31'],'partner event rows use the right single quote with two-digit years');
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
      assert.equal((await singleTitle.textContent()).trim(),'相关事件：1 件','single-day partner event title keeps the real count');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2024/01/01 至 2024/01/01','single-day partner range uses the unified four-digit range line');
     assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'相关地点：1 个');
     await page.locator('#partner-detail-close').click();
    } finally {
     await page.close();
    }
   }
  }

  // --- Review details inherit the selected source rows across years and narrow/landscape widths ---
  {
   const nextDay=(date)=>{
    const [year,month,day]=date.split('-').map(Number);
    return new Date(Date.UTC(year,month-1,day+1)).toISOString().slice(0,10).replaceAll('-','');
   };
   const record=(uid,date,title)=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+date.replaceAll('-',''),'DTEND;VALUE=DATE:'+nextDay(date),
    'SUMMARY:'+title,'LOCATION:Park','DESCRIPTION:Partner: Alpha','END:VEVENT',
   ].join('\r\n');
   const scopeIcs=[
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic scope rows//EN',
    record('scope-2021-01','2021-01-10','二一新年'),
    record('scope-2022-01','2022-01-10','二二新年'),
    record('scope-2022-06','2022-06-15','二二往年'),
    record('scope-2024-01','2024-01-10','二四生日'),
    record('scope-2024-02','2024-02-15','二四往年'),
    'END:VCALENDAR',
   ].join('\r\n');
   for(const [width,height,touch] of [[402,874,true],[874,402,true],[1536,900,false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try {
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:scopeIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2022');
     await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='2',null,{timeout:15000});
     assert.equal(await page.locator('#annual-peak, .annual-summary-lead').count(),0,'review has no text summary block at '+width+'x'+height);
     const selectMonth=async(index)=>{
      const bar=page.locator('#annual-months .annual-month-bar').nth(index);
      await bar.waitFor();
      if((await bar.getAttribute('aria-pressed'))!=='true')await bar.click();
      await page.waitForSelector('#annual-month-detail');
     };
     // Whole-period partner ranking: 2022 rows, not the 2024 rows shown by the main page.
     await page.locator('[data-annual-stat="partners"]').click();
      const rankingPartner=page.locator('#annual-partner-body [data-annual-partner="Alpha"]');
      await rankingPartner.waitFor();
      await rankingPartner.click();
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：2 件','ranking partner default keeps the review event count');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/01/10 至 2022/06/15','ranking partner default uses the whole review period');
      assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'相关地点：1 个');
      assert.deepEqual((await page.locator('#partner-events-list [data-partner-event]').allTextContents()).map(text=>text.trim()),['二二往年','二二新年']);
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('[data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-partner-scope="all"]').click();
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：5 件','partner detail can switch to all history');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2021/01/10 至 2024/02/15');
      assert.equal(await page.locator('[data-partner-scope="all"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-partner-scope="current"]').click();
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/01/10 至 2022/06/15','partner detail can return to the review period');
      const nestedEvent=page.locator('#partner-events-list [data-partner-event]').first();
      await nestedEvent.click();
      await page.waitForSelector('#event-detail-dialog[open]');
      await page.locator('#event-detail-data [data-event-partner]').first().click();
      await page.waitForFunction(()=>document.querySelector('#partner-detail-dialog')?.open&&!document.querySelector('#event-detail-dialog')?.open);
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/01/10 至 2022/06/15','nested partner keeps the review source');
      assert.equal(await page.locator('[data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
     await page.locator('#partner-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
     // The close event restores focus asynchronously after open becomes false.
     await page.waitForFunction(()=>document.activeElement?.matches('#annual-partner-body [data-annual-partner="Alpha"]'));
     // Selected month partner and place details use only the same natural month.
     await page.locator('[data-annual-stat="events"]').click();
     await selectMonth(5);
     await page.locator('[data-annual-stat="partners"]').click();
      await page.locator('#annual-month-detail [data-annual-month-partner]').first().click();
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：1 件','month partner detail keeps the selected-month count');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/06/15 至 2022/06/15','month partner detail uses the selected month only');
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('[data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-partner-scope="all"]').click();
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：5 件');
      await page.locator('[data-partner-scope="current"]').click();
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/06/15 至 2022/06/15','month partner detail can return to current month intersection');
      await page.locator('#partner-detail-close').click();
      await page.locator('[data-annual-stat="places"]').click();
      await selectMonth(5);
      await page.locator('#annual-month-detail [data-annual-month-place]').first().click();
      await page.waitForSelector('#place-detail-dialog[open]');
      assert.deepEqual((await page.locator('#place-detail-body [data-visit-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('[data-visit-scope-key="current"]').getAttribute('aria-pressed'),'true');
      assert.deepEqual((await page.locator('#place-detail-body [data-insight-event]').allTextContents()).map(text=>text.trim()),['二二往年']);
      assert.equal((await page.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'2022/06/15 至 2022/06/15','place dialog shows count and four-digit range under the scope buttons');
      assert.deepEqual((await page.locator('#place-detail-body .places-event time').allTextContents()).map(text=>text.trim()),['\x2722/06/15'],'place event row uses the right single quote with two-digit year');
      await page.locator('[data-visit-scope-key="all"]').click();
      assert.deepEqual((await page.locator('#place-detail-body [data-insight-event]').allTextContents()).map(text=>text.trim()),['二四往年','二四生日','二二往年','二二新年','二一新年']);
      assert.equal((await page.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'2021/01/10 至 2024/02/15');
      await page.locator('[data-visit-scope-key="current"]').click();
      assert.equal((await page.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'2022/06/15 至 2022/06/15');
     await page.locator('#place-detail-close').click();
     // Cross-year custom range: yearly rows and the month-by-year heatmap open
     // their in-range records in place; monthly bars and month tables stay gone.
     await page.locator('#annual-year-select').selectOption('range');
     await page.locator('#annual-range-from').fill('2021-01-01');
     await page.locator('#annual-range-to').fill('2022-12-31');
     await page.locator('#annual-range-to').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='3',null,{timeout:15000});
     assert.equal(await page.locator('#annual-overview-table tbody tr').count(),2,'cross-year custom overview lists two natural years');
     assert.equal(await page.locator('#annual-months, #annual-month-detail, #annual-year-detail').count(),0,'cross-year custom review removes monthly bars and month tables');
     if(await page.locator('#annual-overview').evaluate(node=>node.hidden)){
      await page.locator('.annual-stat[aria-pressed="true"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     }
     await page.locator('[data-annual-overview-year="2021"]').click();
     await page.locator('#annual-drilldown').waitFor({state:'visible'});
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     assert.match(await page.locator('#annual-drilldown').textContent(),/二一新年/,'custom year records stay inside the selected year');
     await page.locator('.annual-trigger-active').click();
     await page.locator('#annual-drilldown').waitFor({state:'hidden'});
     await page.locator('[data-annual-stat="partners"]').click();
      await page.locator('#annual-partner-body [data-annual-partner="Alpha"]').click();
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2021/01/10 至 2022/06/15','cross-year ranking partner uses the complete review period');
     await page.locator('#partner-detail-close').click();
     await page.locator('[data-annual-stat="days"]').click();
     await page.locator('#annual-detail .annual-year-heatmap').waitFor();
     const janCell=page.locator('.annual-month-heatmap-cell[data-annual-year-month="2021-01"]');
     assert.equal(await janCell.count(),1,'cross-year active heatmap keeps the 2021 January cell');
     await janCell.click();
     await page.locator('#annual-drilldown').waitFor({state:'visible'});
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     assert.match(await page.locator('#annual-drilldown').textContent(),/二一新年/);
     await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').first().click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.equal((await page.locator('#event-detail-title').textContent()).trim(),'二一新年');
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     await page.locator('.annual-trigger-active').click();
     await page.locator('#annual-drilldown').waitFor({state:'hidden'});
     assert.ok(await janCell.evaluate(node=>node===document.activeElement),'closing month matrix records restores focus to its cell');
     // Single-value matrix legend, landscape header icon and collapsible heatmap title.
     await page.locator('#annual-range-from').fill('2024-01-01');
     await page.locator('#annual-range-to').fill('2024-02-29');
     await page.locator('#annual-range-to').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelectorAll('#annual-detail .annual-year-heatmap .annual-month-heatmap-cell[data-heat-state="active"]').length===2);
     const singleLegend=await page.evaluate(()=>{
      const legend=document.querySelector('#annual-detail .annual-year-heatmap .annual-heatmap-legend');
      const scale=[...legend.querySelectorAll('span')].filter(span=>/\d+ 天/.test(span.textContent)).map(span=>span.textContent.trim());
      return {text:legend.textContent,scale,strength:[...legend.querySelectorAll('i.is-level-active')].map(node=>node.style.getPropertyValue('--heat-strength'))};
     });
     assert.deepEqual(singleLegend.scale,['1 天'],'a one-day maximum renders a single legend value');
     assert.equal((singleLegend.text.match(/1 天/g)||[]).length,1,'single-value legend never duplicates 1 天');
     assert.deepEqual(singleLegend.strength,['100%'],'the single legend swatch uses the full heat strength');
     const headerCheck=await page.evaluate(()=>{
      const button=document.querySelector('#annual-export'),text=button.querySelector('.control-text'),icon=button.querySelector('svg');
      const box=node=>{const rect=node.getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height};};
      const buttonBox=box(button),iconBox=box(icon);
      return {
       aria:button.getAttribute('aria-label'),
       title:button.getAttribute('title'),
       textDisplay:getComputedStyle(text).display,
       text: button.textContent.trim(),
       iconVisible:iconBox.width>0&&iconBox.height>0,
       iconInside:iconBox.left>=buttonBox.left-1&&iconBox.right<=buttonBox.right+1&&iconBox.top>=buttonBox.top-1&&iconBox.bottom<=buttonBox.bottom+1,
       overflow:getComputedStyle(button).overflow,
       closeAria:document.querySelector('#annual-close').getAttribute('aria-label'),
      };
     });
     assert.equal(headerCheck.aria,'预览年度回顾图片');
     assert.equal(headerCheck.title,'预览年度回顾图片');
     assert.equal(headerCheck.iconVisible,true);
     assert.equal(headerCheck.iconInside,true,'preview icon stays inside the circular button');
     assert.equal(headerCheck.closeAria,'关闭');
     if(width===1536){
      assert.notEqual(headerCheck.textDisplay,'none','desktop keeps the visible preview label');
      assert.equal(headerCheck.text,'预览');
     }else{
      assert.equal(headerCheck.textDisplay,'none',width===874?'landscape hides the preview label below the icon':'portrait hides the preview label');
      assert.equal(headerCheck.overflow,'hidden','compact icon button clips any hidden label');
     }
     const heatToggle=page.locator('#annual-detail .annual-module-toggle').filter({hasText:'活跃热力图'});
     assert.equal(await heatToggle.count(),1,'heatmap title is a collapsible module button');
     assert.equal(await heatToggle.getAttribute('aria-expanded'),'true');
     assert.match(await heatToggle.getAttribute('aria-controls'),/^annual-module-body-/);
     await heatToggle.focus();
     await page.keyboard.press('Enter');
     await page.waitForFunction(()=>[...document.querySelectorAll('#annual-detail .annual-module-toggle')].find(node=>node.textContent.includes('活跃热力图'))?.getAttribute('aria-expanded')==='false');
     assert.equal(await page.locator('#annual-detail .annual-year-heatmap').isVisible(),false,'keyboard Enter collapses the heatmap body');
     await page.keyboard.press('Space');
     await page.waitForFunction(()=>[...document.querySelectorAll('#annual-detail .annual-module-toggle')].find(node=>node.textContent.includes('活跃热力图'))?.getAttribute('aria-expanded')==='true');
     assert.equal(await page.locator('#annual-detail .annual-year-heatmap').isVisible(),true,'keyboard Space expands the heatmap body');
    } finally {
     await page.close();
    }
   }
  }

  // --- Desktop cold-start place controls respond on the first click without eager rendering ---
  {
   const page=await browser.newPage({viewport:{width:1536,height:900},reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   try {
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.addInitScript(()=>{
     const native=window.setTimeout.bind(window);
     window.__heldAtlasTimeouts=[];
     window.setTimeout=(fn,delay,...args)=>
      delay===1000?(window.__heldAtlasTimeouts.push(()=>fn(...args)),0):native(fn,delay,...args);
    });
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    assert.equal(await page.locator('#places-body').evaluate(node=>node.children.length),0,'desktop place overview loads lazily');
    await page.locator('#places-search').click();
    await page.waitForFunction(()=>document.querySelector('#places-search')?.getAttribute('aria-expanded')==='true'&&document.querySelector('#insight-search'));
    assert.equal(await page.locator('#places-scope').isDisabled(),true,'scope stays read-only full-library while place search is open');
    await page.locator('#places-view').click();
    assert.equal(await page.locator('#places-view').getAttribute('aria-pressed'),'true','first overview click responds');
    await page.evaluate(()=>{for(const fn of window.__heldAtlasTimeouts.splice(0))fn();});
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#places-search').getAttribute('aria-expanded'),'true','delayed open does not toggle search again');
    assert.equal(await page.locator('#places-view').getAttribute('aria-pressed'),'true','delayed open does not toggle view again');
    await page.locator('#places-search').click();
    await page.waitForFunction(()=>document.querySelector('#places-search')?.getAttribute('aria-expanded')==='false');
    await page.locator('#places-scope').click();
    assert.equal(await page.locator('#places-scope').getAttribute('aria-pressed'),'true','first scope click responds after closing search');
   } finally {
    await page.close();
   }
  }

  // --- Review day lists, month entries, anchors, empty states and compact overview ---
  {
   const record=(uid,start,end,title,location,partner='')=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:'+location,
    ...(partner?['DESCRIPTION:Partner: '+partner]:[]),
    'END:VEVENT',
   ].join('\r\n');
   const reviewIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic day list//EN',
    record('base-2021','20211231','20220101','基准旧事件','Park'),
    record('y22-a','20220310','20220311','二二事件甲','Park','P01'),
    record('y22-b','20220510','20220511','二二事件乙','District stop'),
    record('y23-a','20230210','20230211','二三年事件甲','Park','P01'),
    record('y23-b','20230210','20230211','二三年事件乙','District stop'),
    record('y23-c','20230410','20230411','二三年事件丙','Park','P01'),
    record('y23-d','20230610','20230611','二三年事件丁','District stop'),
    record('day-a','20240110','20240111','一月事件甲','Park','P01'),
    record('day-b','20240110','20240111','一月事件乙','Park','P01'),
    record('day-c','20240110','20240111','一月事件丙','Park','P01'),
    ...Array.from({length:20},(_,index)=>record('day-extra-'+index,'20240110','20240111','一月事件补充'+index,'Park','P'+String((index%12)+1).padStart(2,'0'))),
    record('feb-one','20240215','20240216','二月单条','Park','P02'),
    record('trip-day','20240120','20240122','跨天之旅','Park','P01'),
   'END:VCALENDAR'].join('\r\n');
   for(const [width,height,touch] of [[402,874,true],[874,402,true],[1536,900,false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:reviewIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.textContent.includes('1月'),null,{timeout:15000});
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
     const layout=await page.evaluate(()=>{
      const overview=document.querySelector('#annual-overview');
      const memory=overview.querySelector('.annual-memory-panel');
      const table=overview.querySelector('#annual-overview-table');
      const list=overview.querySelector('.annual-memory-list');
      const expense=overview.querySelector('.annual-expense-card');
      const style=getComputedStyle(list);
      const grid=getComputedStyle(overview);
      const m=memory.getBoundingClientRect(), t=table.getBoundingClientRect(), o=overview.getBoundingClientRect(), e=expense.getBoundingClientRect();
      const firstRow=overview.querySelector('#annual-overview-table tbody tr');
      const rowBox=firstRow.getBoundingClientRect();
      const barBox=firstRow.querySelector('.annual-overview-bar')?.getBoundingClientRect();
      return {
       columns:style.gridTemplateColumns.split(' ').filter(Boolean).length,
       gridColumns:grid.gridTemplateColumns.split(' ').filter(Boolean).length,
       tableLeft:t.left-m.left,
       tableShare:t.width/o.width,
       tableTop:t.top-m.top,
       memoryLeft:m.left,
       tableRight:t.right,
       rowHeight:rowBox.height,
       barHeight:barBox?.height||0,
       expenseHeight:e.height,
       expensePlaceholder:expense.querySelector('#annual-metro-expense')?.placeholder,
      };
     });
     if(width>=1000){
      assert.equal(layout.gridColumns,2,'desktop overview splits table and memories into two columns');
      assert.ok(layout.tableLeft<0,'month table sits left of the memories on desktop');
      assert.ok(layout.tableShare>=0.48&&layout.tableShare<=0.51,'month table and memories split the desktop overview evenly');
      assert.equal(layout.columns,2,'desktop memories display two columns');
      assert.ok(Math.abs(layout.tableTop)<=2,'desktop table and memories share the first row');
      assert.ok(layout.memoryLeft>=layout.tableRight-1,'desktop memories sit to the right of the table');
      assert.ok(layout.rowHeight>38&&layout.rowHeight<43,'desktop overview rows compress their height');
      assert.ok(Math.abs(layout.barHeight-28.52)<0.2,'desktop overview bars keep their height');
     }else{
      assert.equal(layout.columns,2,'mobile memories use two columns');
      assert.equal(layout.gridColumns,1,'mobile overview stays single column');
     }
     assert.equal(layout.expensePlaceholder,'0.00','compact metro expense keeps its input hint');
     assert.ok(layout.expenseHeight<64,'metro expense stays a compact single line');
     if(shotsEnabled)await capture(page,'3a-overview');
     // Day list from a single-day memory.
     const busyMemory=page.locator('.annual-memory-item[data-memory-action]').filter({hasText:'单日事件之最'});
     await busyMemory.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),23);
     const dayRows=page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title');
     assert.equal(await dayRows.count(),23,'single-day memory opens the full day list');
     await dayRows.first().click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.ok(['一月事件甲','一月事件乙','一月事件丙'].includes((await page.locator('#event-detail-title').textContent()).trim()));
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await busyMemory.evaluate(node=>node===document.activeElement),'closing the day list returns focus to the memory card');
     // Monthly table rows expand in place, including a single-event month.
     await page.locator('[data-annual-overview-month="2024-01"]').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),24);
     assert.equal(await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').count(),24,'cross-day trip counts once in the month list');
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     const febMonth=page.locator('[data-annual-overview-month="2024-02"]');
     await febMonth.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     assert.equal(await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').count(),1);
     const singleRow=page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').first();
     await singleRow.click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.equal((await page.locator('#event-detail-title').textContent()).trim(),'二月单条','single event month opens the event directly');
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     assert.ok(await singleRow.evaluate(node=>node===document.activeElement),'closing the event restores focus to its inline row');
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await febMonth.evaluate(node=>node===document.activeElement),'closing the inline list restores focus to its month entry');
     // Month calendar: recorded days are buttons, zero days are disabled, and cross-day second day is included.
     await page.locator('[data-annual-stat="days"]').click();
     await page.waitForSelector('#annual-detail .annual-year-heatmap');
     assert.ok(await page.locator('.annual-year-heatmap [data-heat-date="2024-01-10"]').evaluate(node=>node.dataset.annualDay==='2024-01-10'&&node.getAttribute('role')==='button'),'recorded year cell opens a day list');
     assert.equal(await page.locator('.annual-year-heatmap [data-heat-date="2024-01-11"]').evaluate(node=>node.hasAttribute('data-annual-day')||node.getAttribute('role')==='button'),false,'zero year cell is not clickable');
     await page.locator('#annual-months button').first().click();
     await page.waitForSelector('#annual-month-detail:not([hidden])');
     const recorded=page.locator('#annual-month-detail [data-heat-date="2024-01-10"]');
     const zero=page.locator('#annual-month-detail [data-heat-date="2024-01-11"]');
     assert.ok(await recorded.evaluate(node=>node.dataset.annualDay==='2024-01-10'&&node.getAttribute('role')==='button'),'recorded month cell is clickable');
     assert.equal(await zero.evaluate(node=>node.hasAttribute('data-annual-day')||node.getAttribute('role')==='button'),false,'zero month cell stays disabled');
     await recorded.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),23);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.equal(await page.locator('#annual-month-detail').isVisible(),true,'returning keeps the month calendar open');
     assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','returning keeps the selected month');
     const secondDay=page.locator('#annual-month-detail [data-heat-date="2024-01-21"]');
     await secondDay.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').first().click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.equal((await page.locator('#event-detail-title').textContent()).trim(),'跨天之旅','cross-day trip appears on its second day and opens directly');
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await secondDay.evaluate(node=>node===document.activeElement),'single day event restores focus to its calendar cell');
     // Metric switch aligns the subview top below the sticky tabs, then restores the overview anchor and month.
     await page.locator('[data-annual-stat="days"]').click();
     await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','closing a metric preserves the selected month');
     await page.evaluate(()=>{
      const body=document.querySelector('#annual-body');
      if(!document.querySelector('#test-scroll-spacer')){
       const spacer=document.createElement('div');spacer.id='test-scroll-spacer';spacer.style.height='900px';body.append(spacer);
      }
      document.querySelector('#annual-review').scrollTop=360;
     });
     const beforeAnchor=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(beforeAnchor>0,'overview scrolls before entering a metric');
     const metricButton=page.locator('[data-annual-stat="events"]');
     await metricButton.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>!document.querySelector('#annual-detail')?.hidden);
     if(shotsEnabled)await capture(page,'3a-subview');
     const subviewTop=await page.evaluate(()=>{
      const overlay=document.querySelector('#annual-review');
      const detail=document.querySelector('#annual-detail');
      const stats=overlay.querySelector('.annual-stats');
      const header=overlay.querySelector('.report-page-heading');
      const overlayRect=overlay.getBoundingClientRect();
      let reference=overlayRect.top+1;
      if(header)reference=Math.max(reference,header.getBoundingClientRect().bottom);
      const statsRect=stats.getBoundingClientRect();
      if(statsRect.bottom>reference&&statsRect.top<overlayRect.bottom)reference=Math.max(reference,statsRect.bottom);
      return {top:detail.getBoundingClientRect().top-reference};
     });
     assert.ok(subviewTop.top>=-2&&subviewTop.top<=16,'metric chart top stays visible below the sticky tabs: '+JSON.stringify(subviewTop));
     assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','switching metrics preserves the selected month');
     assert.equal(await page.locator('#annual-overview').isVisible(),false,'metric view hides the overview panels');
     assert.equal(await page.locator('#annual-detail').isVisible(),true,'metric view shows its subview');
     await page.waitForSelector('#annual-month-detail .annual-month-events');
     const innerList=page.locator('#annual-month-detail .annual-month-events');
     const innerMax=await innerList.evaluate(el=>el.scrollHeight-el.clientHeight);
     assert.ok(innerMax>=135,'month event list can scroll internally: '+innerMax);
     await innerList.evaluate(el=>{el.scrollTop=135;});
     const innerBefore=await innerList.evaluate(el=>el.scrollTop);
     assert.ok(innerBefore>0,'month event list scrolled before metric switch');
     await page.evaluate(()=>{
      const overlay=document.querySelector('#annual-review');
      overlay.scrollTop=Math.min(300,Math.max(0,overlay.scrollHeight-overlay.clientHeight));
     });
     const outerBefore=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(outerBefore>0,'active metric can scroll the outer review');
     const placesTab=page.locator('[data-annual-stat="places"]');
     await placesTab.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-detail')?.dataset.metric==='places');
     const outerPlaces=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(outerPlaces-outerBefore)<=2,'switching metrics keeps the outer scroll: '+outerBefore+' -> '+outerPlaces);
     assert.ok(await placesTab.evaluate(node=>node===document.activeElement),'switching metrics keeps focus on the metric tab');
     const eventsTab=page.locator('[data-annual-stat="events"]');
     await eventsTab.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-detail')?.dataset.metric==='events');
     await page.waitForSelector('#annual-month-detail .annual-month-events');
     const innerAfter=await page.locator('#annual-month-detail .annual-month-events').evaluate(el=>el.scrollTop);
     assert.ok(Math.abs(innerAfter-innerBefore)<=2,'returning metric restores the month list inner scroll: '+innerBefore+' -> '+innerAfter);
     const outerEvents=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(outerEvents-outerBefore)<=2,'returning metric restores the outer scroll: '+outerBefore+' -> '+outerEvents);
     assert.ok(await eventsTab.evaluate(node=>node===document.activeElement),'returning metric keeps focus on its tab');
     const janMonth=page.locator('#annual-months button').first();
     await janMonth.evaluate(node=>{node.focus({preventScroll:true});node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-month-detail')?.hidden===true);
     await janMonth.evaluate(node=>{node.focus({preventScroll:true});node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-month-detail')?.hidden===false);
     await page.waitForSelector('#annual-month-detail .annual-month-events');
     const innerReopen=await page.locator('#annual-month-detail .annual-month-events').evaluate(el=>el.scrollTop);
     assert.ok(Math.abs(innerReopen-innerBefore)<=2,'reopening the month restores the month list inner scroll: '+innerBefore+' -> '+innerReopen);
     const outerReopen=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(outerReopen-outerBefore)<=2,'reopening the month keeps the outer scroll: '+outerBefore+' -> '+outerReopen);
     assert.ok(await janMonth.evaluate(node=>node===document.activeElement),'month bar keeps focus after reopen');
     await metricButton.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     const restored=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(restored-beforeAnchor)<=4,'closing a metric restores the overview scroll anchor');
     assert.ok(await metricButton.evaluate(node=>node===document.activeElement),'closing a metric restores focus to its tab');
     assert.equal(await page.locator('#annual-overview').isVisible(),true,'closing a metric shows the overview again');
     assert.equal(await page.locator('#annual-detail').isVisible(),false,'closing a metric hides the subview');
     await page.evaluate(()=>{document.querySelector('#test-scroll-spacer')?.remove();document.querySelector('#annual-review').scrollTop=0;});
      // Empty period keeps custom range controls, guidance and one zero year row.
      await page.locator('#annual-year-select').selectOption('range');
      await page.locator('#annual-range-from').fill('2024-01-12');
      await page.locator('#annual-range-to').fill('2024-01-15');
      await page.locator('#annual-range-to').dispatchEvent('change');
      await page.waitForSelector('.annual-empty-period');
      assert.match(await page.locator('.annual-empty-period').textContent(),/所选时段暂无记录/);
      assert.equal(await page.locator('.annual-overview-collapse, #annual-months, #annual-month-detail, #annual-year-detail').count(),0,'custom empty period keeps no monthly chart or month table');
      assert.equal(await page.locator('#annual-overview-table tbody tr').count(),1,'custom empty period keeps one zero year row');
      assert.deepEqual(await page.locator('#annual-overview-table tbody th').allInnerTexts(),['2024年'],'custom empty year row shows the touched natural year');
      assert.ok(await page.locator('#annual-overview-table .annual-overview-num').evaluateAll(nodes=>nodes.every(node=>node.classList.contains('is-zero'))),'custom empty year row stays clean zeros');
      await page.locator('[data-annual-overview-year="2024"]').click();
      await page.locator('#annual-drilldown').waitFor({state:'visible'});
      assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),0);
      assert.match(await page.locator('#annual-drilldown').textContent(),/暂无记录/);
      await page.locator('.annual-trigger-active').click();
      await page.locator('#annual-drilldown').waitFor({state:'hidden'});
     // Loaded empty Shanghai panel keeps a foldable 0-place summary.
     if(width>=1000){
      await page.locator('[data-annual-stat="places"]').click();
      await page.waitForSelector('#annual-footprint:not([hidden])');
      await page.waitForSelector('[data-annual-map-panel="shanghai"]',{state:'attached',timeout:20000});
      const shanghai=page.locator('[data-annual-map-panel="shanghai"]');
      assert.equal(await shanghai.evaluate(node=>node.tagName),'DETAILS','empty Shanghai map uses a foldable panel');
      assert.match((await shanghai.locator('summary').textContent()).replace(/\s+/g,' ').trim(),/^上海足迹 · 0 个地点$/);
      const emptyHeadingStyle=await page.evaluate(()=>{
       const read=host=>{
        const heading=host.matches('summary, .annual-module-toggle, .section-heading')?host:host.querySelector('summary, .annual-module-toggle, .section-heading');
        const arrow=heading?.querySelector('.section-chevron');
        if(!heading)return null;
        const style=getComputedStyle(heading),arrowStyle=arrow?getComputedStyle(arrow):null;
        return {
         fontSize:style.fontSize,fontWeight:style.fontWeight,color:style.color,gap:style.gap,
         paddingTop:style.paddingTop,paddingBottom:style.paddingBottom,
         arrowColor:arrowStyle?.color||'',arrowWidth:arrowStyle?.width||'',arrowHeight:arrowStyle?.height||'',
         leadsWithArrow:heading.firstElementChild?.classList.contains('section-chevron')||false,
         ariaExpanded:heading.getAttribute('aria-expanded'),
        };
       };
       return {
        empty:read(document.querySelector('[data-annual-map-panel="shanghai"]')),
        event:read(document.querySelector('#collapse-places')),
       };
      });
      assert.ok(emptyHeadingStyle.empty&&emptyHeadingStyle.empty.leadsWithArrow,'empty Shanghai title keeps the leading arrow');
      for(const key of ['fontSize','fontWeight','color','gap','paddingTop','paddingBottom','arrowColor','arrowWidth','arrowHeight'])
       assert.equal(emptyHeadingStyle.empty[key],emptyHeadingStyle.event[key],'empty Shanghai title matches the event drawer '+key);
      await shanghai.locator('summary').click();
      assert.equal(await shanghai.evaluate(node=>node.open),false,'empty Shanghai panel folds manually');
      await shanghai.locator('summary').click();
      assert.equal(await shanghai.evaluate(node=>node.open),true,'empty Shanghai panel unfolds manually');
     }
     // --- 3B: year-over-year comparison and complete partner list ---
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2024'&&document.querySelector('#annual-overview-table tbody tr'));
     if(await page.locator('#annual-overview').evaluate(node=>node.hidden)){
      const activeStat=page.locator('.annual-stat[aria-pressed="true"]');
      if(await activeStat.count())await activeStat.evaluate(node=>{node.focus({preventScroll:true});node.click();});
     }
     await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     const readYoy=()=>page.locator('#annual-yoy').evaluate(details=>{
      const result={basis:details.dataset.yoyBasis,open:details.open};
      for(const row of details.querySelectorAll('tr[data-yoy-metric]')){
       const change=row.querySelector('[data-yoy-change]');
       result[row.dataset.yoyMetric]={
        previous:row.querySelector('[data-yoy-previous]').textContent.trim(),
        current:row.querySelector('[data-yoy-current]').textContent.trim(),
        change:change.textContent.trim(),
        direction:change.dataset.yoyChange,
        aria:change.getAttribute('aria-label'),
       };
      }
      return result;
     });
     const yoy2024=await readYoy();
     assert.equal(yoy2024.open,false,'year comparison starts collapsed');
     assert.equal(yoy2024.basis,'same-period','unfinished current year compares with the same period last year');
     assert.match(await page.locator('#annual-yoy summary').textContent(),/年度对比/);
     assert.doesNotMatch(await page.locator('#annual-yoy summary').textContent(),/较上年同期/);
     assert.deepEqual({events:[yoy2024.events.previous,yoy2024.events.current,yoy2024.events.change],days:[yoy2024.days.previous,yoy2024.days.current,yoy2024.days.change],places:[yoy2024.places.previous,yoy2024.places.current,yoy2024.places.change],partners:[yoy2024.partners.previous,yoy2024.partners.current,yoy2024.partners.change]},{events:['4','25','+21'],days:['3','4','+1'],places:['2','1','-1'],partners:['1','12','+11']},'current-year four metrics match the overview and same-period baseline');
     assert.equal(yoy2024.events.aria,'事件比上年同期增加 21');
     assert.equal(yoy2024.places.aria,'地点比上年同期减少 1');
      await page.locator('#annual-yoy summary').click();
      assert.equal(await page.locator('#annual-yoy').evaluate(node=>node.open),true,'year comparison expands');
      assert.equal(await page.locator('.annual-yoy-table tbody tr').count(),4,'expanded comparison lists four metric rows');
      assert.equal(await page.locator('#annual-past-today, #past-today, .annual-yoy-submodule').count(),0,'past-today module is removed while year comparison remains');
      const annualType=await page.evaluate(()=>{
       const summary=document.querySelector('#annual-yoy summary');
       const heading=document.querySelector('#annual-overview-title');
       const chevron=summary?.querySelector('.annual-yoy-chevron');
       const style=summary?getComputedStyle(summary):null;
       const headingStyle=heading?getComputedStyle(heading):null;
       return {
        summarySize:style?.fontSize||'',headingSize:headingStyle?.fontSize||'',
        gap:style?.gap||'',
        chevronWidth:chevron?getComputedStyle(chevron).width:'',
        chevronHeight:chevron?getComputedStyle(chevron).height:'',
        timeout:summary?.querySelector('.annual-yoy-chevron')?getComputedStyle(chevron).transitionDuration:'',
       };
      });
      assert.equal(annualType.summarySize,annualType.headingSize,'year comparison reuses the review module heading size');
      assert.equal(annualType.gap,'7px','year comparison reuses the drawer heading spacing');
      assert.equal(annualType.chevronWidth,'16px');
      assert.equal(annualType.chevronHeight,'16px');
      if(shotsEnabled)await capture(page,'3b-yoy');
     await page.locator('#annual-yoy summary').click();
     assert.equal(await page.locator('#annual-yoy').evaluate(node=>node.open),false,'year comparison collapses again');
     await page.locator('#annual-year-select').selectOption('2023');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2023'&&document.querySelector('#annual-yoy')?.dataset.yoyBasis==='year');
     const yoy2023=await readYoy();
     assert.equal(yoy2023.basis,'year','finished historical year compares with the whole previous year');
     assert.doesNotMatch(await page.locator('#annual-yoy summary').textContent(),/较上年全年/);
     assert.deepEqual({events:[yoy2023.events.previous,yoy2023.events.current,yoy2023.events.change],days:[yoy2023.days.previous,yoy2023.days.current,yoy2023.days.change],places:[yoy2023.places.previous,yoy2023.places.current,yoy2023.places.change],partners:[yoy2023.partners.previous,yoy2023.partners.current,yoy2023.partners.change]},{events:['2','4','+2'],days:['2','3','+1'],places:['2','2','持平'],partners:['1','1','持平']},'whole-year baseline exposes gains and flat zero-change metrics');
     assert.equal(yoy2023.places.direction,'flat');
     assert.equal(yoy2023.partners.direction,'flat');
     assert.equal(yoy2023.places.aria,'地点与上年全年持平');
     await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForSelector('#annual-partner-body [data-annual-partner]');
      assert.equal(await page.locator('#annual-partner-body [data-annual-partner]').count(),1,'single partner ranking lists its one row');
      assert.equal(await page.locator('#annual-partner-body .annual-bar').count(),0,'partner ranking no longer renders the old bar chart');
      assert.equal(await page.locator('[data-annual-partners-all]').count(),0,'partner ranking has no complete-list entry');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
      await page.locator('#annual-year-select').selectOption('2021');
      await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2021'&&document.querySelector('#annual-overview-table tbody tr'));
      assert.equal(await page.locator('#annual-yoy').count(),0,'insufficient history hides the comparison');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-detail')?.hidden);
      assert.equal(await page.locator('#annual-partner-body [data-annual-partner]').count(),0,'zero partners render no rows');
      assert.match(await page.locator('#annual-partner-body').textContent(),/没有同伴记录/,'zero partners keep the empty state');
      assert.equal(await page.locator('[data-annual-partners-all]').count(),0,'zero partners have no complete-list entry');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
      await page.locator('#annual-year-select').selectOption('range');
      await page.locator('#annual-range-from').fill('2023-01-01');
      await page.locator('#annual-range-to').fill('2024-12-31');
      await page.locator('#annual-range-to').dispatchEvent('change');
      await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.textContent.includes('2023年'));
      assert.equal(await page.locator('#annual-yoy').count(),0,'cross-year custom period hides the comparison');
      await page.locator('#annual-year-select').selectOption('2024');
      await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2024'&&document.querySelector('#annual-overview-table tbody tr'));
      await page.locator('[data-annual-stat="partners"]').click();
      const partnerRows=page.locator('#annual-partner-body [data-annual-partner]');
      await partnerRows.first().waitFor();
      assert.equal(await partnerRows.count(),12,'partner ranking lists every partner directly at '+width);
      assert.equal(await page.locator('#annual-partner-body .annual-bar').count(),0,'direct partner rows replace the old bar chart');
      assert.equal(await page.locator('[data-annual-partners-all]').count(),0,'direct partner rows remove the old complete-list button');
      assert.equal(await page.locator('#annual-partner-search').count(),0,'partner ranking drops the old search box');
      assert.equal(await page.locator('[data-partner-sort]').count(),0,'partner ranking drops the old sort controls');
      assert.equal(await page.locator('[data-partner-view]').count(),0,'partner ranking drops the count/month switcher');
      assert.equal(await partnerRows.first().getAttribute('data-annual-partner'),'P01','count sort puts the most frequent partner first');
      for(const text of await partnerRows.allTextContents())assert.match(text.trim(),/^\S+ \d+$/,'partner row exposes a single name and count line');
      if(shotsEnabled)await capture(page,'3b-partner-list');
      const statsBefore=await page.locator('#annual-body .annual-stat b').allTextContents();
      await page.locator('#annual-review').evaluate(node=>{node.scrollTop=120;});
      const listScroll=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
      const firstPartnerRow=partnerRows.first();
      await firstPartnerRow.evaluate(node=>{node.focus({preventScroll:true});node.click();});
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-detail-title').textContent()).trim(),'P01');
      assert.match(await page.locator('#partner-detail-body').textContent(),/相关事件：7 件/);
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('#partner-detail-body [data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('#partner-detail-close').click();
      await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
      assert.ok(await firstPartnerRow.evaluate(node=>node===document.activeElement),'closing partner detail returns focus to its ranking row');
      assert.equal(await partnerRows.count(),12,'partner ranking stays populated behind the detail');
      const scrollAfterDetail=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
      assert.ok(Math.abs(scrollAfterDetail-listScroll)<=2,'closing partner detail keeps the ranking scroll: '+listScroll+' -> '+scrollAfterDetail);
      assert.deepEqual(await page.locator('#annual-body .annual-stat b').allTextContents(),statsBefore,'opening partner detail leaves the four main metrics untouched');
      if(shotsEnabled)await capture(page,'3b-partner-ranking');

    }finally{await page.close();}
   }
   // Empty library shows the database-empty message instead of the period-empty guidance.
   {
    const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Synthetic empty//EN\r\nEND:VCALENDAR'}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='读取失败',null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>document.querySelector('#annual-body')?.textContent.includes('暂无日历记录'),null,{timeout:15000});
     assert.equal(await page.locator('.annual-empty-period').count(),0,'empty library does not reuse the empty-period guidance');
     assert.ok(await page.locator('#annual-metro-expense').isVisible(),'empty library keeps the existing expense control');
    }finally{await page.close();}
   }
   // Same-range map refresh keeps an open memory drilldown; changing year clears it.
   for(const [width,height,touch] of [[402,874,true],[874,402,true]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    let releaseMaps;
    const mapGate=new Promise(resolve=>{releaseMaps=resolve;});
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     const dualIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic year switch//EN',
      record('old-a','20230110','20230111','旧年事件甲','Park'),
      record('old-b','20230110','20230111','旧年事件乙','Park'),
      record('new-a','20240110','20240111','新年事件甲','Park'),
      record('new-b','20240110','20240111','新年事件乙','Park'),
      'END:VCALENDAR'].join('\r\n');
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:dualIcs}));
     await page.route('**/data/shanghai-landmarks.json',async route=>{await mapGate;await route.continue();});
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2023');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2023'&&document.querySelector('#annual-overview-table tbody tr'),null,{timeout:15000});
     const memory=page.locator('.annual-memory-item[role="button"]').filter({hasText:'单日事件之最'});
     await memory.focus();
     await page.keyboard.press('Enter');
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown-close').count(),0);
     releaseMaps();
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
     assert.equal(await page.locator('#annual-drilldown').isVisible(),true,'same-range map refresh keeps the open memory list at '+width);
     assert.equal(await page.locator('#annual-drilldown-close').count(),0);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),2);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await memory.evaluate(node=>node===document.activeElement),'closing the memory list returns focus to its refreshed card at '+width);
     await page.locator('[data-annual-overview-month]').first().click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2024'&&!document.querySelector('#annual-overview')?.hidden);
     assert.equal(await page.locator('#annual-drilldown').isVisible(),false,'switching year clears the old drilldown at '+width);
     assert.equal(await page.locator('#annual-body').isVisible(),true,'switching year restores the new year overview at '+width);
    }finally{await page.close();}
   }
   // 320px guard: comparison table and full partner list avoid horizontal overflow.
   {
    const longName='超长合成同伴名称'.repeat(6)+'尾号ABC';
    const page=await browser.newPage({viewport:{width:320,height:700},hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:reviewIcs.replaceAll('Partner: P01','Partner: '+longName)}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.textContent.includes('1月'));
     await page.locator('#annual-yoy summary').click();
     const yoyFits=await page.evaluate(()=>{
      const dialog=document.querySelector('#annual-review'), yoy=document.querySelector('#annual-yoy');
      return {dialog:dialog.scrollWidth<=dialog.clientWidth+1,yoy:yoy.scrollWidth<=yoy.clientWidth+1,table:document.querySelector('.annual-yoy-table').scrollWidth<=document.querySelector('.annual-yoy-table').clientWidth+1};
     });
     assert.ok(yoyFits.dialog&&yoyFits.yoy&&yoyFits.table,'320px year comparison fits without horizontal overflow');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForSelector('#annual-partner-body [data-annual-partner]');
      const listFits=await page.evaluate(()=>{
       const dialog=document.querySelector('#annual-review'), list=document.querySelector('#annual-partner-body'), row=list.querySelector('.annual-partner-chip'), name=row.querySelector('.annual-partner-name');
       const range=document.createRange();
       range.selectNodeContents(name);
       const rowBox=row.getBoundingClientRect(), listBox=list.getBoundingClientRect(), dialogBox=dialog.getBoundingClientRect();
       return {
        dialog:dialog.scrollWidth<=dialog.clientWidth+1,
        list:list.scrollWidth<=list.clientWidth+1,
        row:rowBox.left>=listBox.left-1&&rowBox.right<=listBox.right+1&&rowBox.right<=dialogBox.right+1,
        rowHeight:rowBox.height,
        lineHeight:parseFloat(getComputedStyle(row).lineHeight),
        overflow:getComputedStyle(row).overflow,
        ellipsis:getComputedStyle(row).textOverflow,
        whiteSpace:getComputedStyle(row).whiteSpace,
        text:name.textContent,
        lines:range.getClientRects().length,
       };
      });
      assert.ok(listFits.dialog&&listFits.list&&listFits.row,'320px partner capsules fit without horizontal overflow');
      assert.equal(listFits.text,longName,'long partner name stays complete');
      assert.ok(listFits.rowHeight<=listFits.lineHeight+12,'long partner capsule stays on one line');
      assert.equal(listFits.whiteSpace,'nowrap','partner capsule keeps a single line');
      assert.equal(listFits.ellipsis,'ellipsis','long partner name truncates cleanly on one line');
    }finally{await page.close();}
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
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
    await page.locator('[data-annual-stat="places"]').click();
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
    const globalPanel=page.locator('[data-annual-map-panel="global"]');
    assert.equal(await globalPanel.count(),1,'overseas visits add a standalone global footprint card');
    assert.match((await globalPanel.locator('h3').textContent()).replace(/\s+/g,' ').trim(),/^全球足迹 · 1 个国家$/,'global heading drops the place count');
    assert.equal(await globalPanel.locator('.annual-overseas-places').count(),0,'global card removes the duplicate place list');
    assert.match(await globalPanel.locator('#annual-global-map').getAttribute('aria-label'),/日本/,'global canvas aria-label keeps overseas details');
    assert.ok(await globalPanel.locator('#annual-global-map').isVisible(),'global footprint draws its own map canvas');
    const nationalPanel=page.locator('[data-annual-map-panel="china"]');
    assert.doesNotMatch(await nationalPanel.textContent(),/境外|国家\/地区/,'national footprint removes overseas and country labels');
    assert.match((await nationalPanel.locator('h3').textContent()).replace(/\s+/g,' ').trim(),/^全国足迹 · \d+ 个省份 · \d+ 个城市$/,'national footprint counts only domestic coverage');
    assert.deepEqual(
     await page.locator('#annual-maps .annual-map-panel').evaluateAll(nodes=>nodes.map(node=>node.dataset.annualMapPanel)),
     ['global','china','shanghai'],
     'global footprint sits above the national and Shanghai cards',
    );
    const firstRecord=page.locator('.annual-first-places');
    assert.match((await page.locator('#annual-new').textContent()).replace(/\s+/g,' ').trim(),/^首次记录 · \d+ 个$/,'first-record heading keeps its count');
    const firstTotal=Number((await page.locator('#annual-new').textContent()).replace(/\s+/g,' ').trim().match(/^首次记录 · (\d+) 个$/)?.[1]);
    assert.ok(firstTotal>=40,'first-record heading keeps the full count');
    assert.equal(await firstRecord.locator('[data-annual-new-place]').count(),firstTotal,'first-record list keeps every new place');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>getComputedStyle(node).fontWeight),'400','long first-record list keeps normal body weight');
    assert.equal(await firstRecord.locator('.place-meta').count(),0,'long first-record rows keep only place names');
    const firstList=firstRecord.locator('.places-list');
    const rowHeight=await firstRecord.locator('.places-item').first().evaluate(node=>node.getBoundingClientRect().height);
    const listBox=await firstList.evaluate(node=>({scroll:node.scrollHeight,client:node.clientHeight,overflow:getComputedStyle(node).overflowY}));
    assert.ok(Math.abs(listBox.client-rowHeight*5)<=2,'first-record viewport shows at most five rows');
    assert.ok(listBox.scroll>listBox.client+rowHeight,'first-record list scrolls vertically for further rows');
    assert.match(listBox.overflow,/auto|scroll/,'first-record list keeps an internal scroll container');
    await firstList.evaluate(node=>{node.scrollTop=node.scrollHeight;});
    assert.ok(await firstRecord.locator('[data-annual-new-place]').last().evaluate(node=>{
     const list=node.closest('.places-list').getBoundingClientRect(),row=node.getBoundingClientRect();
     return row.bottom<=list.bottom+1&&row.top>=list.top-1;
    }),'last first-record entry becomes reachable by scrolling the viewport');
    const scrollEnd=await page.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const source=dialog.querySelector('#annual-maps .annual-map-panel:last-child')||dialog.querySelector('#annual-footprint');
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

  // --- K: touch stress for inline lists, async refreshes and dialog returns ---
  {
   const record=(uid,start,end,title,location,partner='')=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:'+location,
    ...(partner?['DESCRIPTION:Partner: '+partner]:[]),
    'END:VEVENT',
   ].join('\r\n');
   const touchIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic touch stress//EN',
    record('t24-1','20240110','20240111','一月事件甲','Park','A'),
    record('t24-2','20240110','20240111','一月事件乙','Museum','B'),
    record('t24-3','20240215','20240216','二月事件','Park','A'),
    record('t24-4','20240320','20240321','三月事件','Museum','B'),
    record('t24-5','20240405','20240406','四月事件','Park','A'),
    record('t23-1','20230110','20230111','去年一月','Park','A'),
    record('t23-2','20230215','20230216','去年二月','Museum','B'),
    record('t22-12','20221231','20230101','去年年末甲','Park','A'),
    record('t23-12','20231231','20240101','去年年末乙','Museum','B'),
    'END:VCALENDAR'].join('\r\n');
   // Recreate the observed async-refresh race: open the year comparison and an
   // inline month list while the map assets are still loading.
   {
    const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    let releaseMaps;
    const mapGate=new Promise(resolve=>{releaseMaps=resolve;});
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:touchIcs}));
     await page.route('**/data/shanghai-landmarks.json',async route=>{await mapGate;await route.continue();});
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr'));
     await page.locator('#annual-yoy summary').tap();
     await page.waitForFunction(()=>document.querySelector('#annual-yoy')?.open===true);
     const jan=page.locator('[data-annual-overview-month="2024-01"]');
     await jan.tap();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     releaseMaps();
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
     assert.equal(await page.locator('#annual-yoy').evaluate(node=>node.open),true,'async map refresh preserves the open year comparison');
     assert.equal(await page.locator('#annual-drilldown').isVisible(),true,'inline month list stays visible after async refresh');
     assert.equal(await page.locator('#annual-drilldown-close').count(),0);
     assert.equal(await jan.evaluate(node=>node.classList.contains('annual-trigger-active')),true,'month trigger stays highlighted after async refresh');
     assert.equal(await page.locator('#annual-drilldown-title').count(),0);
     assert.equal(await page.locator('#annual-past-today, #past-today').count(),0,'past-today module is absent during async refresh');
     await page.locator('.annual-trigger-active').tap();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
    } finally {
     releaseMaps();
     await page.close();
    }
   }
   for(const [width,height] of [[402,874],[874,402]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:touchIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');return b&&!b.disabled;},null,{timeout:20000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr'));
     await page.waitForTimeout(350);
     const activeTriggers=()=>page.locator('.annual-trigger-active').count();
     const openInline=async(count)=>{
      await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
      assert.equal(await page.locator('#annual-drilldown-close').count(),0);
      assert.equal(await page.locator('#annual-drilldown-title').count(),0);
      const rows=await page.locator('#annual-drilldown [data-annual-inline-event]').count();
      if(count==null)assert.ok(rows>0);
      else assert.equal(rows,count);
      assert.equal(await activeTriggers(),1,'exactly one inline trigger is highlighted at '+width+'x'+height);
     };
     for(let cycle=0;cycle<2;cycle++){
      if(!(await page.locator('#annual-yoy').evaluate(node=>node.open)))await page.locator('#annual-yoy summary').tap();
      await page.waitForFunction(()=>document.querySelector('#annual-yoy')?.open===true);
      const jan=page.locator('[data-annual-overview-month="2024-01"]');
      await jan.tap();
      await openInline(2);
      assert.equal(await page.locator('#annual-drilldown .annual-month-row').count(),2,'January list shows both events');
      await jan.tap();
      await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
      assert.equal(await activeTriggers(),0,'tapping the active trigger again closes the list and clears the highlight');
      await jan.tap();
      await openInline(2);
      const feb=page.locator('[data-annual-overview-month="2024-02"]');
      await feb.tap();
      await openInline(1);
      assert.equal(await feb.evaluate(node=>node.classList.contains('annual-trigger-active')),true,'switching triggers moves the outline to the month row');
      assert.equal(await jan.evaluate(node=>node.classList.contains('annual-trigger-active')),false,'switching triggers clears the previous outline');
      assert.equal(await page.locator('tr.annual-inline-row').count(),1,'inline panel has a single row host');
      assert.equal(await feb.evaluate(node=>getComputedStyle(node).outlineStyle),'solid','active trigger keeps a visible outline');
      await feb.tap();
      await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
      await feb.tap();
      await openInline(1);
      assert.equal(await page.locator('#annual-drilldown .annual-month-row').count(),1);
      const eventButton=page.locator('#annual-drilldown .annual-month-event-title').first();
      await eventButton.tap();
      await page.waitForSelector('#event-detail-dialog[open]');
      await page.locator('#event-detail-close').tap();
      await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
      assert.equal(await page.locator('#annual-drilldown').isVisible(),true,'event dialog return keeps the inline list open');
      assert.ok(await eventButton.evaluate(node=>node===document.activeElement),'event dialog return restores focus to its inline row');
      await page.locator('.annual-trigger-active').tap();
      await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
      assert.ok(await feb.evaluate(node=>node===document.activeElement),'closing the inline list restores focus to its month trigger');
      assert.equal(await page.locator('#annual-overview').isVisible(),true);
      const memory=page.locator('.annual-memory-item[data-memory-action]').first();
      await memory.tap();
      await openInline();
      await page.locator('.annual-trigger-active').tap();
      await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
      assert.ok(await memory.evaluate(node=>node===document.activeElement),'closing a memory list restores focus to its card');
     }
     for(let cycle=0;cycle<2;cycle++){
      await page.locator('[data-annual-stat="partners"]').tap();
      const partnerRow=page.locator('#annual-partner-body [data-annual-partner="A"]');
      await partnerRow.waitFor();
      await partnerRow.tap();
      await page.waitForSelector('#partner-detail-dialog[open]');
      await page.locator('#partner-detail-body [data-partner-scope="all"]').tap();
      assert.equal(await page.locator('#partner-detail-body [data-partner-scope="all"]').getAttribute('aria-pressed'),'true');
      assert.match(await page.locator('#partner-detail-body .places-detail-range').textContent(),/^\d{4}\/\d{2}\/\d{2} 至 \d{4}\/\d{2}\/\d{2}$/);
      await page.locator('#partner-detail-body [data-partner-scope="current"]').tap();
      await page.locator('#partner-detail-close').tap();
      await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
      assert.ok(await partnerRow.evaluate(node=>node===document.activeElement),'partner dialog returns focus to its row');
      await page.locator('[data-annual-stat="places"]').tap();
      const placeRow=page.locator('#annual-top-places [data-annual-place]').first();
      await placeRow.waitFor();
      await placeRow.tap();
      await page.waitForSelector('#place-detail-dialog[open]');
      assert.equal(await page.locator('#place-detail-body [data-visit-scope-key="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('#place-detail-body [data-visit-scope-key="all"]').tap();
      await page.locator('#place-detail-close').tap();
      await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
      assert.ok(await placeRow.evaluate(node=>node===document.activeElement),'place dialog returns focus to its ranking row');
      await page.locator('[data-annual-stat="places"]').tap();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     }
     assert.deepEqual(errors,[],'touch stress produces no page errors at '+width+'x'+height);
    } finally {
     await page.close();
    }
   }
  }
  }

  if(runCore){
   // --- Desktop 1280 core smoke: home/filter/timeline, popups and scope, annual overview, preview, map ---
   mark('desktop core section start');
   const desktop=await browser.newPage({viewport:{width:1280,height:844},reducedMotion:'reduce'});
   const desktopErrors=[];
   desktop.on('pageerror',error=>desktopErrors.push(String(error)));
   try{
    await desktop.goto(origin);
    await desktop.locator('#events [data-event-detail]').first().waitFor();
    assert.ok(await desktop.locator('#events [data-event-detail]').count()>0,'desktop home lists events');
    assert.match(await desktop.locator('#event-count').textContent(),/^\d+ 件$/,'desktop event count shows the base total');
    if(await desktop.locator('#timeline-body').isHidden())await desktop.click('#collapse-timeline');
    await desktop.locator('#timeline-mode-heatmap').click();
    assert.ok(await desktop.locator('#timeline-day-chart').isVisible(),'desktop timeline day chart renders');
    await desktop.locator('#timeline-mode-overview').click();
    const desktopPerson=desktop.locator('#events [data-filter-person]').first();
    assert.ok(await desktopPerson.count(),'desktop fixture exposes a partner filter');
    const desktopPersonName=await desktopPerson.getAttribute('data-filter-person');
    await desktopPerson.click();
    await desktop.locator('#partner-detail-dialog[open]').waitFor();
    assert.equal(await desktop.locator('#partner-detail-title').textContent(),desktopPersonName,'desktop partner popup opens from the event list');
    const desktopPartnerAll=desktop.locator('#partner-detail-body [data-partner-scope="all"]');
    await desktopPartnerAll.click();
    assert.equal(await desktopPartnerAll.getAttribute('aria-pressed'),'true','desktop partner popup switches to all-library scope');
    await desktop.locator('#partner-detail-body [data-partner-scope="current"]').click();
    await desktop.locator('#partner-detail-filter').click();
    await desktop.locator('#partner-detail-dialog').waitFor({state:'hidden'});
    await desktop.waitForFunction(()=>/^\d+ \/ \d+ 件$/.test(document.querySelector('#event-count')?.textContent||''));
    await desktop.evaluate(()=>document.querySelector('#unselect')?.click());
    await desktop.waitForFunction(()=>/^\d+ 件$/.test(document.querySelector('#event-count')?.textContent||''));
    await desktop.locator('#places [data-insight-open]').first().waitFor();
    await desktop.locator('[data-insight-open="Museum"]').first().click();
    await desktop.locator('#place-detail-dialog[open]').waitFor();
    const desktopVisitAll=desktop.locator('#place-detail-body [data-visit-scope-key="all"]');
    await desktopVisitAll.click();
    assert.equal(await desktopVisitAll.getAttribute('aria-pressed'),'true','desktop place popup switches to all-library scope');
    await desktop.locator('#place-detail-body [data-visit-scope-key="current"]').click();
    assert.equal(await desktop.locator('#place-detail-body [data-visit-scope-key="current"]').getAttribute('aria-pressed'),'true','desktop place popup returns to current scope');
    await desktop.locator('#place-detail-close').click();
    await desktop.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    if(await desktop.locator('#map-body').isHidden())await desktop.click('#collapse-map');
    await desktop.waitForFunction(()=>document.querySelector('#map-body')&&!document.querySelector('#map-body').hidden);
    await desktop.selectOption('#level','shanghai');
    assert.equal(await desktop.locator('#map-title').textContent(),'地图·上海','desktop map switches to Shanghai');
    await desktop.waitForFunction(()=>document.querySelectorAll('.region-label,.shanghai-feature-label').length>0);
    assert.ok(await desktop.locator('#map .leaflet-control-scale-line').isVisible(),'desktop map scale renders');
    await desktop.click('#annual');
    await desktop.locator('#annual-body .annual-stats').waitFor();
    await desktop.locator('#annual-overview-table tbody tr').first().waitFor();
    assert.equal(await desktop.locator('#annual-overview-table tbody tr').count(),12,'desktop annual overview lists all twelve months');
    await desktop.locator('[data-annual-stat="events"]').click();
    await desktop.locator('#annual-months button').first().waitFor();
    assert.equal(await desktop.locator('#annual-months button').count(),12,'desktop annual metric keeps the shared monthly chart');
    await desktop.locator('#annual-months button').first().click();
    await desktop.locator('#annual-month-detail').waitFor({state:'visible'});
    await desktop.locator('#annual-export').click();
    await desktop.waitForSelector('#report-preview-dialog[open] #report-preview-image canvas',{timeout:20000});
    await desktop.waitForFunction(()=>{
     const cards=[...document.querySelectorAll('#report-preview-image .annual-slide-card canvas')];
     return cards.length===3&&cards.every(canvas=>canvas.width===1080&&canvas.height===1080)&&!document.querySelector('#report-preview-save').disabled;
    },null,{timeout:30000});
    assert.equal(await desktop.locator('#report-preview-image .annual-slide-card').count(),3,'desktop share preview renders three cards');
    const firstDesktopCard=desktop.locator('#report-preview-image .annual-slide-card').first();
    assert.equal(await firstDesktopCard.getAttribute('aria-pressed'),'true','desktop share preview starts on data insights');
    assert.match(await firstDesktopCard.getAttribute('aria-label'),/数据洞察/,'desktop share preview first card is data insights');
    await desktop.locator('#report-preview-close').click();
    await desktop.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.open);
    assert.equal(await desktop.locator('#annual-close').isVisible(),true,'desktop review keeps the close button');
    await desktop.locator('#annual-close').click();
    await desktop.waitForFunction(()=>!document.querySelector('#annual-review')?.open);
    assert.deepEqual(desktopErrors,[],'desktop core flow throws no page errors: '+desktopErrors.join(' | '));
    mark('desktop core section done');
   }finally{
    await desktop.close();
   }
  }

  console.log((process.argv.includes('--annual-only')?'annual review ok':'e2e map ok')+' ('+e2eMode+', '+elapsedSeconds()+')');
 }
}finally{
 await browser?.close();
 child.kill();
 await fs.rm(tmp,{recursive:true,force:true});
}
