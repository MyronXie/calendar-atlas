import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

// Late place table report and download files (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runLatePlaceTable(ctx) {
 const {browser,capture,origin,previewReady,shotsDir} = ctx;
  const aliasIcs=['BEGIN:VCALENDAR','VERSION:2.0',...['测试公园甲','测试公园旧称'].flatMap((name,i)=>[
   'BEGIN:VEVENT','UID:alias-'+i,'DTSTART;VALUE=DATE:20240610','DTEND;VALUE=DATE:20240611',
   'SUMMARY:散步'+i,'LOCATION:'+name,'END:VEVENT',
  ]),'END:VCALENDAR'].join('\r\n');
  for(const timing of ['late','month','preview','range','early','failed']){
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
    await page.waitForFunction(()=>document.querySelector('#event-count').textContent==='2件');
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
    if(timing==='month'){
     const month=page.locator('[data-annual-month="5"]');
     const place=page.locator('#annual-month-detail [data-annual-month-place="0"]');
     await month.click();
     await place.evaluate(node=>{window.originalMonthPlaceTrigger=node;});
     await place.click();
     await page.locator('#place-detail-dialog[open]').waitFor();
     release();
     await loaded();
     await page.waitForFunction(()=>{
      const current=document.querySelector('#annual-month-detail [data-annual-month-place="0"]');
      return current&&current!==window.originalMonthPlaceTrigger&&current.textContent.includes('测试公园');
     });
     await page.click('#place-detail-close');
     assert.equal(await month.getAttribute('aria-pressed'),'true','annual refresh keeps the month selected');
     await page.waitForFunction(()=>document.activeElement===document.querySelector('#annual-month-detail [data-annual-month-place="0"]'));
     continue;
    }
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
    if(timing!=='range')assert.equal((await page.textContent('#annual-new')).replace(/\s+/g,' ').trim(),'首次记录 · 1个');
    if(timing==='range'){
     assert.equal(await page.locator('[data-annual-month], #annual-months, #annual-month-detail').count(),0,'custom places view removes the monthly chart and month detail');
     assert.match(await page.locator('#annual-years .annual-year-bar').getAttribute('aria-label'),/^2024年，1个地点$/,'custom places view keeps June in its natural-year summary');
    }else{
     assert.ok(await page.locator('[data-annual-month]').evaluateAll(nodes=>nodes.some(node=>/(^|年)6月，1 /.test(node.getAttribute('aria-label')||''))),'June keeps its real place count in the monthly chart');
    }
    assert.equal(await page.textContent('#annual-top-places .annual-name'),'测试公园');
    assert.match(await page.textContent('[data-annual-map-panel="china"] h3'),/1个省份 · 1个城市/);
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
}
