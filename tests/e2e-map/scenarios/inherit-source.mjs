import assert from 'node:assert/strict';

// Review details inherit source rows (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runInheritSource(ctx) {
 const {browser,origin} = ctx;
   const nextDay=(date)=>{
    const [year,month,day]=date.split('-').map(Number);
    return new Date(Date.UTC(year,month-1,day+1)).toISOString().slice(0,10).replaceAll('-','');
   };
   const record=(uid,date,title)=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+date.replaceAll('-',''),'DTEND;VALUE=DATE:'+nextDay(date),
    'SUMMARY:'+title,'LOCATION:Park','DESCRIPTION:Partner: Alpha','END:VEVENT',
   ].join('\r\n');
   const scopeIcs=[
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic scope rows//EN',
    record('scope-2021-01','2021-01-10','二一新年'),
    record('scope-2022-01','2022-01-10','二二新年'),
    record('scope-2022-06','2022-06-15','二二往年'),
    record('scope-2024-01','2024-01-10','二四生日'),
    record('scope-2024-02','2024-02-15','二四往年'),
    'END:VCALENDAR',
   ].join('\r\n');
   for(const [width,height,touch] of [[402,874,true],[874,402,true],[1536,900,false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try {
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:scopeIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2022');
     await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='2',null,{timeout:15000});
     assert.equal(await page.locator('#annual-peak, .annual-summary-lead').count(),0,'review has no text summary block at '+width+'x'+height);
     const selectMonth=async(index)=>{
      const bar=page.locator('#annual-months .annual-month-bar').nth(index);
      await bar.waitFor();
      if((await bar.getAttribute('aria-pressed'))!=='true')await bar.click();
      await page.waitForSelector('#annual-month-detail');
     };
     // Whole-period partner ranking: 2022 rows, not the 2024 rows shown by the main page.
     await page.locator('[data-annual-stat="partners"]').click();
      const rankingPartner=page.locator('#annual-partner-body [data-annual-partner="Alpha"]');
      await rankingPartner.waitFor();
      await rankingPartner.click();
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：2 件','ranking partner default keeps the review event count');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/01/10 至 2022/06/15','ranking partner default uses the whole review period');
      assert.equal((await page.locator('#partner-places-title').textContent()).trim(),'相关地点：1 个');
      assert.deepEqual((await page.locator('#partner-events-list [data-partner-event]').allTextContents()).map(text=>text.trim()),['二二往年','二二新年']);
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('[data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-partner-scope="all"]').click();
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：5 件','partner detail can switch to all history');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2021/01/10 至 2024/02/15');
      assert.equal(await page.locator('[data-partner-scope="all"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-partner-scope="current"]').click();
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/01/10 至 2022/06/15','partner detail can return to the review period');
      const nestedEvent=page.locator('#partner-events-list [data-partner-event]').first();
      await nestedEvent.click();
      await page.waitForSelector('#event-detail-dialog[open]');
      await page.locator('#event-detail-data [data-event-partner]').first().click();
      await page.waitForFunction(()=>document.querySelector('#partner-detail-dialog')?.open&&!document.querySelector('#event-detail-dialog')?.open);
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/01/10 至 2022/06/15','nested partner keeps the review source');
      assert.equal(await page.locator('[data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
     await page.locator('#partner-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
     // The close event restores focus asynchronously after open becomes false.
     await page.waitForFunction(()=>document.activeElement?.matches('#annual-partner-body [data-annual-partner="Alpha"]'));
     // Selected month partner and place details use only the same natural month.
     await page.locator('[data-annual-stat="events"]').click();
     await selectMonth(5);
     await page.locator('[data-annual-stat="partners"]').click();
      await page.locator('#annual-month-detail [data-annual-month-partner]').first().click();
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：1 件','month partner detail keeps the selected-month count');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/06/15 至 2022/06/15','month partner detail uses the selected month only');
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('[data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-partner-scope="all"]').click();
      assert.equal((await page.locator('#partner-events-title').textContent()).trim(),'相关事件：5 件');
      await page.locator('[data-partner-scope="current"]').click();
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2022/06/15 至 2022/06/15','month partner detail can return to current month intersection');
      await page.locator('#partner-detail-close').click();
      await page.locator('[data-annual-stat="places"]').click();
      await selectMonth(5);
      await page.locator('#annual-month-detail [data-annual-month-place]').first().click();
      await page.waitForSelector('#place-detail-dialog[open]');
      assert.deepEqual((await page.locator('#place-detail-body [data-visit-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('[data-visit-scope-key="current"]').getAttribute('aria-pressed'),'true');
      assert.deepEqual((await page.locator('#place-detail-body [data-insight-event]').allTextContents()).map(text=>text.trim()),['二二往年']);
      assert.equal((await page.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'2022/06/15 至 2022/06/15','place dialog shows count and four-digit range under the scope buttons');
      assert.deepEqual((await page.locator('#place-detail-body .places-event time').allTextContents()).map(text=>text.trim()),['\x2722/06/15'],'place event row uses the right single quote with two-digit year');
      await page.locator('[data-visit-scope-key="all"]').click();
      assert.deepEqual((await page.locator('#place-detail-body [data-insight-event]').allTextContents()).map(text=>text.trim()),['二四往年','二四生日','二二往年','二二新年','二一新年']);
      assert.equal((await page.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'2021/01/10 至 2024/02/15');
      await page.locator('[data-visit-scope-key="current"]').click();
      assert.equal((await page.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'2022/06/15 至 2022/06/15');
     await page.locator('#place-detail-close').click();
     // Cross-year custom range: yearly rows and the month-by-year heatmap open
     // their in-range records in place; monthly bars and month tables stay gone.
     await page.locator('#annual-year-select').selectOption('range');
     await page.locator('#annual-range-from').fill('2021-01-01');
     await page.locator('#annual-range-to').fill('2022-12-31');
     await page.locator('#annual-range-to').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='3',null,{timeout:15000});
     assert.equal(await page.locator('#annual-overview-table tbody tr').count(),2,'cross-year custom overview lists two natural years');
     assert.equal(await page.locator('#annual-months, #annual-month-detail, #annual-year-detail').count(),0,'cross-year custom review removes monthly bars and month tables');
     if(await page.locator('#annual-overview').evaluate(node=>node.hidden)){
      await page.locator('.annual-stat[aria-pressed="true"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     }
     await page.locator('[data-annual-overview-year="2021"]').click();
     await page.locator('#annual-drilldown').waitFor({state:'visible'});
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     assert.match(await page.locator('#annual-drilldown').textContent(),/二一新年/,'custom year records stay inside the selected year');
     await page.locator('.annual-trigger-active').click();
     await page.locator('#annual-drilldown').waitFor({state:'hidden'});
     await page.locator('[data-annual-stat="partners"]').click();
      await page.locator('#annual-partner-body [data-annual-partner="Alpha"]').click();
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-detail-body .places-detail-range').textContent()).trim(),'2021/01/10 至 2022/06/15','cross-year ranking partner uses the complete review period');
     await page.locator('#partner-detail-close').click();
     await page.locator('[data-annual-stat="days"]').click();
     await page.locator('#annual-detail .annual-year-heatmap').waitFor();
     const janCell=page.locator('.annual-month-heatmap-cell[data-annual-year-month="2021-01"]');
     assert.equal(await janCell.count(),1,'cross-year active heatmap keeps the 2021 January cell');
     await janCell.click();
     await page.locator('#annual-drilldown').waitFor({state:'visible'});
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     assert.match(await page.locator('#annual-drilldown').textContent(),/二一新年/);
     await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').first().click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.equal((await page.locator('#event-detail-title').textContent()).trim(),'二一新年');
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     await page.locator('.annual-trigger-active').click();
     await page.locator('#annual-drilldown').waitFor({state:'hidden'});
     assert.ok(await janCell.evaluate(node=>node===document.activeElement),'closing month matrix records restores focus to its cell');
     // Single-value matrix legend, landscape header icon and collapsible heatmap title.
     await page.locator('#annual-range-from').fill('2024-01-01');
     await page.locator('#annual-range-to').fill('2024-02-29');
     await page.locator('#annual-range-to').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelectorAll('#annual-detail .annual-year-heatmap .annual-month-heatmap-cell[data-heat-state="active"]').length===2);
     const singleLegend=await page.evaluate(()=>{
      const legend=document.querySelector('#annual-detail .annual-year-heatmap .annual-heatmap-legend');
      const scale=[...legend.querySelectorAll('span')].filter(span=>/\d+ 天/.test(span.textContent)).map(span=>span.textContent.trim());
      return {text:legend.textContent,scale,strength:[...legend.querySelectorAll('i.is-level-active')].map(node=>node.style.getPropertyValue('--heat-strength'))};
     });
     assert.deepEqual(singleLegend.scale,['1 天'],'a one-day maximum renders a single legend value');
     assert.equal((singleLegend.text.match(/1 天/g)||[]).length,1,'single-value legend never duplicates 1 天');
     assert.deepEqual(singleLegend.strength,['100%'],'the single legend swatch uses the full heat strength');
     const headerCheck=await page.evaluate(()=>{
      const button=document.querySelector('#annual-export'),text=button.querySelector('.control-text'),icon=button.querySelector('svg');
      const box=node=>{const rect=node.getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height};};
      const buttonBox=box(button),iconBox=box(icon);
      return {
       aria:button.getAttribute('aria-label'),
       title:button.getAttribute('title'),
       textDisplay:getComputedStyle(text).display,
       text: button.textContent.trim(),
       iconVisible:iconBox.width>0&&iconBox.height>0,
       iconInside:iconBox.left>=buttonBox.left-1&&iconBox.right<=buttonBox.right+1&&iconBox.top>=buttonBox.top-1&&iconBox.bottom<=buttonBox.bottom+1,
       overflow:getComputedStyle(button).overflow,
       closeAria:document.querySelector('#annual-close').getAttribute('aria-label'),
      };
     });
     assert.equal(headerCheck.aria,'预览年度回顾图片');
     assert.equal(headerCheck.title,'预览年度回顾图片');
     assert.equal(headerCheck.iconVisible,true);
     assert.equal(headerCheck.iconInside,true,'preview icon stays inside the circular button');
     assert.equal(headerCheck.closeAria,'关闭');
     if(width===1536){
      assert.notEqual(headerCheck.textDisplay,'none','desktop keeps the visible preview label');
      assert.equal(headerCheck.text,'预览');
     }else{
      assert.equal(headerCheck.textDisplay,'none',width===874?'landscape hides the preview label below the icon':'portrait hides the preview label');
      assert.equal(headerCheck.overflow,'hidden','compact icon button clips any hidden label');
     }
     const heatToggle=page.locator('#annual-detail .annual-module-toggle').filter({hasText:'活跃热力图'});
     assert.equal(await heatToggle.count(),1,'heatmap title is a collapsible module button');
     assert.equal(await heatToggle.getAttribute('aria-expanded'),'true');
     assert.match(await heatToggle.getAttribute('aria-controls'),/^annual-module-body-/);
     await heatToggle.focus();
     await page.keyboard.press('Enter');
     await page.waitForFunction(()=>[...document.querySelectorAll('#annual-detail .annual-module-toggle')].find(node=>node.textContent.includes('活跃热力图'))?.getAttribute('aria-expanded')==='false');
     assert.equal(await page.locator('#annual-detail .annual-year-heatmap').isVisible(),false,'keyboard Enter collapses the heatmap body');
     await page.keyboard.press('Space');
     await page.waitForFunction(()=>[...document.querySelectorAll('#annual-detail .annual-module-toggle')].find(node=>node.textContent.includes('活跃热力图'))?.getAttribute('aria-expanded')==='true');
     assert.equal(await page.locator('#annual-detail .annual-year-heatmap').isVisible(),true,'keyboard Space expands the heatmap body');
    } finally {
     await page.close();
    }
   }
}
