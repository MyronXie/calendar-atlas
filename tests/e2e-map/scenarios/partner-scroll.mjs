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
      const scope=summary.querySelector('.visit-scope'), scopeBox=scope?.getBoundingClientRect();
      const buttons=[...(scope?.querySelectorAll('button')||[])].map(button=>{
       const rect=button.getBoundingClientRect();
       return {text:button.textContent.trim(),height:rect.height,pressed:button.getAttribute('aria-pressed')};
      });
      const rows=[...list.querySelectorAll('.places-event')];
      const visible=rows.filter(row=>{const b=row.getBoundingClientRect();return b.top>=lbox.top-1&&b.bottom<=lbox.bottom+1;}).length;
      const first=rows[0]?.getBoundingClientRect();
      const rangeStyle=getComputedStyle(range);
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
       summaryHeight:sbox.height,
       scopeHeight:scopeBox?.height||0,
       scopeDisplay:scope?getComputedStyle(scope).display:'',
       scopeLabel:scope?.getAttribute('aria-label')||'',
       buttons,
       rangeHeight:rbox.height,
       rangeFontSize:rangeStyle.fontSize,
       rangeWeight:rangeStyle.fontWeight,
       rangeBackground:rangeStyle.backgroundColor,
       rangeBorder:rangeStyle.borderTopWidth,
       rangePadding:rangeStyle.padding,
       summaryWidth:sbox.width,
       sameRow:Boolean(scopeBox&&rbox.top<scopeBox.bottom-1&&rbox.bottom>scopeBox.top+1),
       rangeGap:scopeBox?Math.round((rbox.left-scopeBox.right)*10)/10:0,
       rangeRightGap:sbox.right-rbox.right,
       rangeLeft:rbox.left,
       summaryLeft:sbox.left,
       controlsInside:Boolean(scopeBox&&scopeBox.left>=sbox.left-1&&scopeBox.right<=sbox.right+1&&scopeBox.top>=sbox.top-1&&scopeBox.bottom<=sbox.bottom+1&&rbox.left>=sbox.left-1&&rbox.right<=sbox.right+1&&rbox.top>=sbox.top-1&&rbox.bottom<=sbox.bottom+1),
       controlsOverlap:Boolean(scopeBox&&rbox.left<scopeBox.right-1&&rbox.right>scopeBox.left+1&&rbox.top<scopeBox.bottom-1&&rbox.bottom>scopeBox.top+1),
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
    assert.ok(partner.scopeDisplay.includes('grid')&&partner.scopeLabel&&partner.buttons.length===2&&partner.buttons.every(button=>button.height>=32&&button.height<=34),'partner scope switch stays compact with both accessible buttons at '+width+'x'+height);
    assert.ok(partner.scopeHeight<=38&&partner.rangeHeight>=20&&partner.rangeHeight<=24,'partner popup controls stay compact at '+width+'x'+height);
    assert.equal(partner.rangeFontSize,'15px','partner time range uses normal body text size at '+width+'x'+height);
    assert.equal(partner.rangeWeight,'600','partner time range uses bold plain text at '+width+'x'+height);
    assert.equal(partner.rangeBackground,'rgba(0, 0, 0, 0)','partner time range has no capsule background at '+width+'x'+height);
    assert.equal(partner.rangeBorder,'0px','partner time range has no capsule border at '+width+'x'+height);
    assert.equal(partner.rangePadding,'0px','partner time range has no capsule padding at '+width+'x'+height);
    if(width===320){
     assert.equal(partner.sameRow,false,'partner time range wraps below at 320px instead of overflowing');
     assert.ok(Math.abs(partner.rangeLeft-partner.summaryLeft)<=1,'wrapped partner time range stays left aligned at 320px');
    }else{
     assert.ok(partner.sameRow,'partner time range stays on the scope row at '+width+'x'+height);
     assert.ok(partner.rangeGap>=6&&partner.rangeGap<=10,'partner time range sits immediately beside the scope pill at '+width+'x'+height);
     assert.ok(partner.rangeRightGap>=20,'partner time range does not hug the right edge at '+width+'x'+height);
    }
    assert.ok(partner.controlsInside&&!partner.controlsOverlap,'partner scope and range fit inside the summary without overlap at '+width+'x'+height);
    assert.match(partner.rangeText,/^2024\/06\/01 至 2024\/06\/27$/,'partner summary keeps the shared-day count and unified range');
    const placesTitle=page.locator('#partner-places-title');
    assert.match(await placesTitle.textContent(),/^相关地点：1个$/,'partner popup shows the distinct place total');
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
    assert.ok(place.scopeDisplay.includes('grid')&&place.scopeLabel&&place.buttons.length===2&&place.buttons.every(button=>button.height>=32&&button.height<=34),'place scope switch stays compact with both accessible buttons at '+width+'x'+height);
    assert.ok(place.scopeHeight<=38&&place.rangeHeight>=20&&place.rangeHeight<=24,'place popup controls stay compact at '+width+'x'+height);
    assert.equal(place.rangeFontSize,'15px','place time range uses normal body text size at '+width+'x'+height);
    assert.equal(place.rangeWeight,'600','place time range uses bold plain text at '+width+'x'+height);
    assert.equal(place.rangeBackground,'rgba(0, 0, 0, 0)','place time range has no capsule background at '+width+'x'+height);
    assert.equal(place.rangeBorder,'0px','place time range has no capsule border at '+width+'x'+height);
    assert.equal(place.rangePadding,'0px','place time range has no capsule padding at '+width+'x'+height);
    if(width===320){
     assert.equal(place.sameRow,false,'place time range wraps below at 320px instead of overflowing');
     assert.ok(Math.abs(place.rangeLeft-place.summaryLeft)<=1,'wrapped place time range stays left aligned at 320px');
    }else{
     assert.ok(place.sameRow,'place time range stays on the scope row at '+width+'x'+height);
     assert.ok(place.rangeGap>=6&&place.rangeGap<=10,'place time range sits immediately beside the scope pill at '+width+'x'+height);
     assert.ok(place.rangeRightGap>=20,'place time range does not hug the right edge at '+width+'x'+height);
    }
    assert.ok(place.controlsInside&&!place.controlsOverlap,'place scope and range fit inside the summary without overlap at '+width+'x'+height);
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
  {
   const pagingIcs=syntheticReviewIcs().replace('END:VCALENDAR',Array.from({length:55},(_,index)=>{
    const id=index+1,day=String(1+(id%27)).padStart(2,'0');
    const place='分页地点'+String(id).padStart(2,'0');
    return ['BEGIN:VEVENT','UID:partner-paging-'+id,'DTSTART:202406'+day+'T120000Z',
     'SUMMARY:分页事件'+id,'LOCATION:'+place,'DESCRIPTION:Partner: 分页同伴','END:VEVENT'].join('\r\n');
   }).join('\r\n')+'\r\nEND:VCALENDAR');
   const page=await browser.newPage({viewport:{width:390,height:800},hasTouch:true,isMobile:true});
   page.setDefaultTimeout(8000);
   try{
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:pagingIcs}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    await page.evaluate(()=>document.getElementById('annual').click());
    await page.locator('[data-annual-stat="partners"]').tap();
    const entry=page.locator('[data-annual-partner="分页同伴"]');
    await entry.waitFor();
    await entry.tap();
    await page.waitForSelector('#partner-detail-dialog[open]');
    const readPaging=()=>page.evaluate(()=>{
     const dialog=document.querySelector('#partner-detail-dialog');
     const events=document.querySelector('#partner-events-list');
     const places=document.querySelector('#partner-places-list');
     const eventMore=events.querySelector('[data-partner-more="events"]');
     const placeMore=places.querySelector('[data-partner-more="places"]');
     return {
      dialogHeight:dialog.getBoundingClientRect().height,
      overflow:dialog.scrollWidth-dialog.clientWidth,
      events:events.querySelectorAll('[data-partner-event]').length,
      places:places.querySelectorAll('[data-partner-place]').length,
      eventMoreInside:eventMore?.parentElement===events,
      placeMoreInside:placeMore?.parentElement===places,
      eventMoreText:eventMore?.textContent.trim()||'',
      placeMoreText:placeMore?.textContent.trim()||'',
      sectionMore:document.querySelectorAll('#partner-detail-body .partner-detail-section > [data-partner-more]').length,
      eventScroll:events.scrollTop,
      placeScroll:places.scrollTop,
     };
    });
    const before=await readPaging();
    assert.equal(before.events,50,'first event page renders only 50 rows');
    assert.equal(before.places,50,'first related-place page renders only 50 rows');
    assert.equal(before.eventMoreInside,true,'event load-more sits inside the event list');
    assert.equal(before.placeMoreInside,true,'place load-more sits inside the place list');
    assert.equal(before.sectionMore,0,'load-more buttons add no section rows outside the lists');
    assert.equal(before.eventMoreText,'加载更多事件（剩余 5）');
    assert.equal(before.placeMoreText,'加载更多地点（剩余 5）');
    assert.equal(before.overflow<=0,true,'paged partner popup has no horizontal overflow');
    await page.locator('#partner-events-list').evaluate(node=>{node.scrollTop=node.scrollHeight;});
    const eventScroll=await page.locator('#partner-events-list').evaluate(node=>node.scrollTop);
    assert.ok(eventScroll>0,'event list scrolls to its load-more row');
    await page.locator('[data-partner-more="events"]').tap();
    await page.waitForFunction(()=>document.querySelectorAll('#partner-events-list [data-partner-event]').length===55);
    const afterEvents=await readPaging();
    assert.equal(afterEvents.eventMoreInside,false,'exhausted event load-more is removed from the list');
    assert.ok(Math.abs(afterEvents.dialogHeight-before.dialogHeight)<=1,'event loading does not grow the dialog height');
    assert.ok(afterEvents.eventScroll>=eventScroll-1,'event loading preserves the scroll position');
    await page.locator('#partner-places-list').evaluate(node=>{node.scrollTop=node.scrollHeight;});
    const placeScroll=await page.locator('#partner-places-list').evaluate(node=>node.scrollTop);
    await page.locator('[data-partner-more="places"]').tap();
    await page.waitForFunction(()=>document.querySelectorAll('#partner-places-list [data-partner-place]').length===55);
    const afterPlaces=await readPaging();
    assert.equal(afterPlaces.places,55,'place load-more appends the remaining related places');
    assert.equal(afterPlaces.placeMoreInside,false,'exhausted place load-more is removed from the list');
    assert.ok(Math.abs(afterPlaces.dialogHeight-before.dialogHeight)<=1,'place loading does not grow the dialog height');
    assert.ok(afterPlaces.placeScroll>=placeScroll-1,'place loading preserves the scroll position');
    const lastPlace=page.locator('#partner-places-list [data-partner-place]').last();
    await lastPlace.scrollIntoViewIfNeeded();
    assert.ok(await lastPlace.evaluate(node=>{
     const list=node.closest('#partner-places-list').getBoundingClientRect(),box=node.getBoundingClientRect();
     return box.top>=list.top-1&&box.bottom<=list.bottom+1;
    }),'last related place stays reachable after paging');
   }finally{await page.close();}
  }
}
