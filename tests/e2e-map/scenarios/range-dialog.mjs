import assert from 'node:assert/strict';

// Mobile timeline-range dialog on the places pane (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runRangeDialog(ctx) {
 const {browser,origin} = ctx;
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
