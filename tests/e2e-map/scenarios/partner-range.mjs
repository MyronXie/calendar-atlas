import assert from 'node:assert/strict';

// Partner time range across years and widths (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runPartnerRange(ctx) {
 const {browser,origin} = ctx;
   const crossYearIcs=[
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic partner range//EN',
    ['BEGIN:VEVENT','UID:partner-cross-1','DTSTART;VALUE=DATE:20231231','DTEND;VALUE=DATE:20240101','SUMMARY:跨年同行一','LOCATION:合成地点甲','DESCRIPTION:Partner: 跨年同伴','END:VEVENT'].join('\r\n'),
    ['BEGIN:VEVENT','UID:partner-cross-2','DTSTART;VALUE=DATE:20240102','DTEND;VALUE=DATE:20240103','SUMMARY:跨年同行二','LOCATION:合成地点乙','DESCRIPTION:Partner: 跨年同伴','END:VEVENT'].join('\r\n'),
    ['BEGIN:VEVENT','UID:partner-same-1','DTSTART;VALUE=DATE:20240101','DTEND;VALUE=DATE:20240102','SUMMARY:单日同行','LOCATION:合成地点丙','DESCRIPTION:Partner: 单日同伴','END:VEVENT'].join('\r\n'),
    'END:VCALENDAR',
   ].join('\r\n');
   for(const width of [390,320]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,reducedMotion:'reduce'});
    try {
     await page.clock.setFixedTime(new Date(2024,0,2,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:crossYearIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('range');
     await page.locator('#annual-range-from').fill('2023-12-31');
     await page.locator('#annual-range-to').fill('2024-01-02');
     await page.locator('#annual-range-to').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===2,null,{timeout:15000});
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');return b&&!b.disabled;},null,{timeout:20000});
     await page.locator('[data-annual-stat="partners"]').click();
     await page.locator('[data-annual-partner="跨年同伴"]').click();
      const crossTitle=page.locator('#partner-events-title');
      await crossTitle.waitFor();
      assert.equal((await crossTitle.textContent()).trim(),'相关事件：2 件','partner event title drops the trailing time range');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2023/12/31 至 2024/01/02','cross-year partner range keeps both years in the unified summary');
      assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'相关地点：2 个','partner places show the distinct place total');
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库'],'partner dialog offers only current and full-library scopes');
      assert.equal(await page.locator('#partner-detail-body [data-partner-scope="current"]').getAttribute('aria-pressed'),'true','partner dialog defaults to current scope');
      assert.deepEqual((await page.locator('#partner-events-list time').allTextContents()).map(text=>text.trim()),['\x2724/01/02','\x2723/12/31'],'partner event rows use the right single quote with two-digit years');
     const layout=await page.evaluate(()=>{
      const head=document.querySelector('.partner-detail-section-head');
      const title=head.querySelector('h4'),list=head.nextElementSibling;
      const box=node=>{const rect=node.getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom};};
      const titleBox=box(title),listBox=box(list),dialogBox=box(document.querySelector('#partner-detail-dialog'));
      return {
       fits:title.scrollWidth<=title.clientWidth+1&&head.scrollWidth<=head.clientWidth+1,
       inside:titleBox.left>=dialogBox.left-1&&titleBox.right<=dialogBox.right+1,
       noOverlap:titleBox.bottom<=listBox.top+1,
       wraps:getComputedStyle(title).whiteSpace!=='nowrap',
       dialogFits:document.querySelector('#partner-detail-dialog').scrollWidth<=document.querySelector('#partner-detail-dialog').clientWidth+1,
      };
     });
     assert.ok(layout.fits&&layout.inside&&layout.noOverlap&&layout.wraps&&layout.dialogFits,'cross-year partner time stays readable without clipping or overlap at '+width+'px');
     await page.locator('#partner-detail-close').click();
     await page.locator('[data-annual-partner="单日同伴"]').click();
      const singleTitle=page.locator('#partner-events-title');
      await singleTitle.waitFor();
      assert.equal((await singleTitle.textContent()).trim(),'相关事件：1 件','single-day partner event title keeps the real count');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2024/01/01 至 2024/01/01','single-day partner range uses the unified four-digit range line');
     assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'相关地点：1 个');
     await page.locator('#partner-detail-close').click();
    } finally {
     await page.close();
    }
   }
}
