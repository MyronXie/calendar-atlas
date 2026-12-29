import assert from 'node:assert/strict';

// Overseas global footprint and first-record list (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runOverseasFootprint(ctx) {
 const {browser,origin,syntheticReviewIcs} = ctx;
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
