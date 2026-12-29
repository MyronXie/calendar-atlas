import assert from 'node:assert/strict';

// Partner scroll list geometry and focus return.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runPartnerScroll(ctx) {
 const {browser,origin,syntheticReviewIcs} = ctx;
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
}
