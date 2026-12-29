import assert from 'node:assert/strict';

// Touch stress for inline lists and dialogs (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runTouchStress(ctx) {
 const {browser,origin} = ctx;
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
