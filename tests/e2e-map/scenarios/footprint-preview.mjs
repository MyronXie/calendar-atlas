import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCSV } from '../../../lib/data-formats.js';

// Full-bleed footprint preview and 320px sheet.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runFootprintPreview(ctx) {
 const {branchName,browser,capture,origin,previewReady,shotsDir,shotsEnabled,syntheticReviewIcs} = ctx;
 {
  const delayed=await browser.newPage({viewport:{width:402,height:874},reducedMotion:'reduce'});
  delayed.setDefaultTimeout(10000);
  await delayed.addInitScript(()=>Object.defineProperty(navigator,'canShare',{value:undefined}));
  await delayed.clock.setFixedTime(new Date(2024,11,31,12));
  const ics=syntheticReviewIcs().replace('LOCATION:Museum','LOCATION:Paris stop');
  const world=Promise.withResolvers();
  await delayed.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
  const places=parseCSV([
   'location,adcode,lat,lon,datum,type,country,city',
   'Park,330402,30.75,120.75,wgs84,food,中国,嘉兴',
   'Paris stop,,48.8566,2.3522,wgs84,other,法国,巴黎',
  ].join('\n'));
  await delayed.route('**/api/places',route=>route.fulfill({json:{...places,version:'synthetic'}}));
  await delayed.route('**/data/world.topo.json',async route=>{
   await world.promise;
   await route.continue();
  });
  try {
   await delayed.goto(origin);
   await delayed.locator('#timeline-range:enabled').waitFor();
   await delayed.evaluate(()=>document.querySelector('#annual').click());
   await delayed.locator('#annual-map').waitFor({state:'attached'});
   assert.equal(await delayed.locator('#annual-year-select').inputValue(),'2024');
   await delayed.selectOption('#annual-year-select','2022');
   await delayed.locator('#annual-global-map').waitFor({state:'attached'});
   await delayed.click('#annual-export');
   await previewReady(delayed,1080,1080,'数据洞察');
   await delayed.click('#report-preview-next');
   await previewReady(delayed,1080,1080,'全国足迹');
   const image=delayed.locator('#report-preview-image canvas');
   // Hold a download that started while the national card was still using the fallback.
   await image.evaluate(canvas=>{
    const encode=canvas.toBlob.bind(canvas);
    canvas.toBlob=(callback,type)=>encode(blob=>{window.finishOldEncode=()=>callback(blob);},type);
    window.oldNationalCanvas=canvas;
   });
   const downloads=[];
   delayed.on('download',file=>downloads.push(file));
   await delayed.click('#report-preview-save');
   await delayed.waitForFunction(()=>window.finishOldEncode);
   await delayed.focus('#report-preview-next');
   world.resolve();
   await delayed.waitForFunction(()=>document.querySelector('#report-preview-image canvas')!==window.oldNationalCanvas);
   await previewReady(delayed,1080,1080,'全国足迹');
   assert.equal(await delayed.locator('#report-preview-position').textContent(),'全国足迹 2/3');
   assert.equal(await delayed.evaluate(()=>document.activeElement.id),'report-preview-next');
   assert.ok(await image.evaluate(canvas=>canvas.toDataURL()!==window.oldNationalCanvas.toDataURL()),
    'world geometry replaces the national card fallback pixels');
   await delayed.evaluate(()=>window.finishOldEncode());
   const pending=delayed.waitForEvent('download');
   await delayed.click('#report-preview-save');
   const file=await pending;
   const bytes=await fs.readFile(await file.path());
   assert.equal(downloads.length,1,'only the refreshed card downloads');
   assert.ok(file.suggestedFilename().endsWith('-全国足迹.png'));
   assert.equal(bytes.toString('base64'),await image.evaluate(canvas=>canvas.toDataURL().split(',')[1]));
  } finally {
   world.resolve();
   await delayed.close();
  }
 }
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
  assert.equal(await page.locator('#annual-metro-expense, .annual-expense-card').count(),0,'annual overview has no metro expense item');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='night');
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
  assert.match(globalAria,/1–2月 · 2天/,'global canvas aria-label keeps month and day detail');
  assert.match(await page.locator('#annual-global-map').getAttribute('title'),/1–2月 · 2天/,'global canvas title keeps month and day detail');
  assert.equal((await page.locator('[data-annual-map-panel="global"] h3').textContent()).replace(/\s+/g,' ').trim(),'全球足迹 · 1个国家','global heading keeps only the country count');
  const globalInfo=await page.locator('#annual-global-map').evaluate(node=>node._annualInfo);
  assert.deepEqual(globalInfo.countries,['新加坡']);
  assert.equal(globalInfo.cells[0].detail,'1–2月 · 2天','global country card shows months and deduplicated days');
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
  const firstCount=Number(firstCountText.match(/^首次记录 · (\d+)个$/)?.[1]);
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
  const glyphGuides=await page.evaluate(()=>{
   const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
   const segmentHits=(from,to,glyph)=>{
    const dx=to.x-from.x,dy=to.y-from.y;
    let t0=0,t1=1;
    for(const [p,q] of [[-dx,from.x-glyph.left],[dx,glyph.right-from.x],[-dy,from.y-glyph.top],[dy,glyph.bottom-from.y]]){
     if(p===0){if(q<0)return false;continue;}
     const t=q/p;
     if(p<0){if(t>t1)return false;if(t>t0)t0=t;}
     else{if(t<t0)return false;if(t<t1)t1=t;}
    }
    return t0<t1;
   };
   const read=(source,label,allGlyphs=[])=>{
    const glyphs=label.glyphBoxes||[];
    const end=label.leaderEnd;
    const box=label.box;
    const edge={x:clamp(source.x,box.left,box.right),y:clamp(source.y,box.top,box.bottom)};
    const distance=Math.min(...glyphs.map(glyph=>Math.hypot(
     Math.max(glyph.left-end.x,0,end.x-glyph.right),
     Math.max(glyph.top-end.y,0,end.y-glyph.bottom),
    )));
    const path=label.leaderPath?.length>=2?label.leaderPath:[{x:source.x,y:source.y},{x:end.x,y:end.y}];
    const segments=path.slice(1).map((point,index)=>({from:path[index],to:point}));
    return {
     name:label.name,inside:end.x>=box.left&&end.x<=box.right&&end.y>=box.top&&end.y<=box.bottom,
     glyphs:glyphs.length,distance,edgeDistance:Math.hypot(end.x-edge.x,end.y-edge.y),
     cross:segments.some(({from,to})=>glyphs.some(glyph=>segmentHits(from,to,glyph))),
     crossAll:segments.some(({from,to})=>allGlyphs.some(glyph=>segmentHits(from,to,glyph))),
     box,pathPoints:path.length,
    };
   };
   const national=document.querySelector('#annual-map');
   const shanghai=document.querySelector('#annual-shanghai-map');
   const info=national._annualInfo;
   const nationalGlyphs=info.labels.flatMap(label=>label.glyphBoxes||[]);
   return {
    national:{
     width:info.width,markerRadius:info.markerRadius,nameSize:info.nameSize,secondSize:info.secondSize,
     leaderGap:info.leaderGap,
     markerCount:info.markers.length,
     labels:info.labels.map(label=>({...read(label,label,nationalGlyphs),fontSize:label.fontSize,secondFontSize:label.secondFontSize,repositioned:Boolean(label.repositioned)})),
    },
    shanghai:{
     width:shanghai._logicalWidth,
     labels:(shanghai._annualTopLabels||[]).map(label=>({...read(label,label),size:label.size})),
    },
   };
  });
  assert.equal(glyphGuides.national.markerRadius,Math.max(2.2,5.2*glyphGuides.national.width/1032),'page national dot follows the PNG reference at actual display width');
  assert.equal(glyphGuides.national.nameSize,Math.max(11,Math.round(34*glyphGuides.national.width/1032)),'page national city font follows the PNG reference scale');
  assert.equal(glyphGuides.national.secondSize,Math.max(9,Math.round(26*glyphGuides.national.width/1032)),'page national detail font follows the PNG reference scale');
  for(const label of glyphGuides.national.labels){
   assert.ok(label.glyphs>0&&label.inside,'page national label exposes glyph bounds');
   assert.ok(label.distance<=Math.hypot(glyphGuides.national.leaderGap,glyphGuides.national.leaderGap)+0.01,'page national leader stays close to glyphs');
   assert.ok(label.edgeDistance>0.25||label.distance<glyphGuides.national.leaderGap,'page national leader targets glyph edge instead of the outer box');
   assert.ok(!label.cross,'page national leader never crosses its own text');
   assert.ok(!label.crossAll,'page national leader avoids every label glyph frame');
  }
  assert.equal(glyphGuides.national.markerCount,glyphGuides.national.labels.length,'page national keeps every marker when labels resolve conflicts');
  for(let i=0;i<glyphGuides.national.labels.length;i++)for(let j=i+1;j<glyphGuides.national.labels.length;j++){
   const a=glyphGuides.national.labels[i].box,b=glyphGuides.national.labels[j].box;
   assert.ok(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,'page national labels never overlap after conflict resolution');
  }
  for(const label of glyphGuides.shanghai.labels){
   assert.ok(label.glyphs>0&&label.inside,'page Shanghai label exposes glyph bounds');
   assert.ok(label.distance<=3,'page Shanghai leader keeps a small gap from glyphs');
   assert.ok(label.edgeDistance>0.5,'page Shanghai leader targets glyph edge instead of the outer box');
   assert.ok(!label.cross,'page Shanghai leader never crosses its own text');
  }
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
  const defaultCardUrl=await page.locator('#report-preview-image canvas').evaluate(node=>node.toDataURL());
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
  const defaultNationalUrl=await canvas.evaluate(node=>node.toDataURL());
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
  const defaultShanghaiUrl=await page.locator('#report-preview-image canvas').evaluate(node=>node.toDataURL());
  await saveSlide('shanghai-visited');
  const previewImage=await canvas.evaluate(node=>node.toDataURL());
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='night');
  assert.ok(await canvas.evaluate(node=>node.toDataURL())===previewImage,'theme changes keep the exported palette');
  // Privacy toggles regenerate all three cards: old pixels must differ from the
  // normal export, and the downloaded private PNGs match the regenerated canvas.
  assert.equal(await page.locator('#report-hide-partners, #report-hide-partners-option').count(),0,'ineffective partner-name toggle stays removed from the PNG preview');
  await page.locator('#report-hide-places').check();
  await previewReady(page,1080,1080,'上海足迹');
  const savePrivateSlide=async(name)=>{
   const pngPending=page.waitForEvent('download');
   await page.click('#report-preview-save');
   const file=await pngPending;
   const bytes=await fs.readFile(await file.path());
   assert.ok(bytes.toString('base64')===await canvas.evaluate(node=>node.toDataURL().split(',')[1]));
   if(shotsEnabled)await file.saveAs(path.join(shotsDir,name+'.png'));
  };
  assert.notEqual(await canvas.evaluate(node=>node.toDataURL()),defaultShanghaiUrl,'privacy changes Shanghai card pixels');
  await savePrivateSlide('shanghai-private');
  await page.click('#report-preview-prev');
  await previewReady(page,1080,1080,'全国足迹');
  const privateNationalUrl=await canvas.evaluate(node=>node.toDataURL());
  assert.notEqual(privateNationalUrl,defaultNationalUrl,'privacy changes national card pixels');
  await savePrivateSlide('national-private');
  await page.click('#report-preview-prev');
  await previewReady(page,1080,1080,'数据洞察');
  const privateCardUrl=await canvas.evaluate(node=>node.toDataURL());
  assert.notEqual(privateCardUrl,defaultCardUrl,'privacy changes insights card pixels');
  await savePrivateSlide('data-insights-private');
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
    const navCenters=await page.evaluate(()=>{
     const center=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return (r.top+r.bottom)/2;};
     const position=document.querySelector('#report-preview-position');
     return {prev:center('#report-preview-prev'),position:center('#report-preview-position'),next:center('#report-preview-next'),marginTop:getComputedStyle(position).marginTop};
    });
    assert.ok(Math.abs(navCenters.position-navCenters.prev)<=0.5&&Math.abs(navCenters.position-navCenters.next)<=0.5,'bottom 数据洞察 1/3 indicator centers vertically with the arrows: '+JSON.stringify(navCenters));
    assert.equal(navCenters.marginTop,'0px','bottom indicator removes the default small margin');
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
}
