import assert from 'node:assert/strict';

// I/J place and partner scope dialogs.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runIjScopes(ctx) {
 const {browser,capture,origin} = ctx;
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
}
