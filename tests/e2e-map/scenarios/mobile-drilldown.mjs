import assert from 'node:assert/strict';

// Mobile annual drilldown in portrait and landscape.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runMobileDrilldown(ctx) {
 const {browser,capture,guardExternal,origin,syntheticReviewIcs} = ctx;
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
}
