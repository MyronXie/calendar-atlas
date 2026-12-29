import assert from 'node:assert/strict';

// Desktop 1280 core smoke flow.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runDesktopCore(ctx) {
 const {browser,mark,origin} = ctx;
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
