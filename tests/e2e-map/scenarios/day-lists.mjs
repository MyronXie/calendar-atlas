import assert from 'node:assert/strict';

// Review day lists, month entries and compact overview (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runDayLists(ctx) {
 const {browser,capture,origin,shotsEnabled} = ctx;
   const record=(uid,start,end,title,location,partner='')=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:'+location,
    ...(partner?['DESCRIPTION:Partner: '+partner]:[]),
    'END:VEVENT',
   ].join('\r\n');
   const reviewIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic day list//EN',
    record('base-2021','20211231','20220101','基准旧事件','Park'),
    record('y22-a','20220310','20220311','二二事件甲','Park','P01'),
    record('y22-b','20220510','20220511','二二事件乙','District stop'),
    record('y23-a','20230210','20230211','二三年事件甲','Park','P01'),
    record('y23-b','20230210','20230211','二三年事件乙','District stop'),
    record('y23-c','20230410','20230411','二三年事件丙','Park','P01'),
    record('y23-d','20230610','20230611','二三年事件丁','District stop'),
    record('day-a','20240110','20240111','一月事件甲','Park','P01'),
    record('day-b','20240110','20240111','一月事件乙','Park','P01'),
    record('day-c','20240110','20240111','一月事件丙','Park','P01'),
    ...Array.from({length:20},(_,index)=>record('day-extra-'+index,'20240110','20240111','一月事件补充'+index,'Park','P'+String((index%12)+1).padStart(2,'0'))),
    record('feb-one','20240215','20240216','二月单条','Park','P02'),
    record('trip-day','20240120','20240122','跨天之旅','Park','P01'),
   'END:VCALENDAR'].join('\r\n');
   for(const [width,height,touch] of [[402,874,true],[874,402,true],[1536,900,false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:reviewIcs}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.textContent.includes('1月'),null,{timeout:15000});
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
     const layout=await page.evaluate(()=>{
      const overview=document.querySelector('#annual-overview');
      const memory=overview.querySelector('.annual-memory-panel');
      const table=overview.querySelector('#annual-overview-table');
      const list=overview.querySelector('.annual-memory-list');
      const style=getComputedStyle(list);
      const grid=getComputedStyle(overview);
      const m=memory.getBoundingClientRect(), t=table.getBoundingClientRect(), o=overview.getBoundingClientRect();
      const firstRow=overview.querySelector('#annual-overview-table tbody tr');
      const rowBox=firstRow.getBoundingClientRect();
      const barBox=firstRow.querySelector('.annual-overview-bar')?.getBoundingClientRect();
      return {
       columns:style.gridTemplateColumns.split(' ').filter(Boolean).length,
       gridColumns:grid.gridTemplateColumns.split(' ').filter(Boolean).length,
       tableLeft:t.left-m.left,
       tableShare:t.width/o.width,
       tableTop:t.top-m.top,
       memoryLeft:m.left,
       tableRight:t.right,
       rowHeight:rowBox.height,
       barHeight:barBox?.height||0,
       expenseCards:overview.querySelectorAll('.annual-expense-card').length,
      };
     });
     if(width>=1000){
      assert.equal(layout.gridColumns,2,'desktop overview splits table and memories into two columns');
      assert.ok(layout.tableLeft<0,'month table sits left of the memories on desktop');
      assert.ok(layout.tableShare>=0.48&&layout.tableShare<=0.51,'month table and memories split the desktop overview evenly');
      assert.equal(layout.columns,2,'desktop memories display two columns');
      assert.ok(Math.abs(layout.tableTop)<=2,'desktop table and memories share the first row');
      assert.ok(layout.memoryLeft>=layout.tableRight-1,'desktop memories sit to the right of the table');
      assert.ok(layout.rowHeight>34.5&&layout.rowHeight<38.5,'desktop overview rows compress their height');
      assert.ok(Math.abs(layout.barHeight-25.52)<0.2,'desktop overview bars keep their height');
     }else{
      assert.equal(layout.columns,2,'mobile memories use two columns');
      assert.equal(layout.gridColumns,1,'mobile overview stays single column');
     }
     assert.equal(layout.expenseCards,0,'overview no longer renders the metro expense card');
     if(shotsEnabled)await capture(page,'3a-overview');
     // Day list from a single-day memory.
     const busyMemory=page.locator('.annual-memory-item[data-memory-action]').filter({hasText:'单日事件之最'});
     await busyMemory.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),23);
     const dayRows=page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title');
     assert.equal(await dayRows.count(),23,'single-day memory opens the full day list');
     await dayRows.first().click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.ok(['一月事件甲','一月事件乙','一月事件丙'].includes((await page.locator('#event-detail-title').textContent()).trim()));
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await busyMemory.evaluate(node=>node===document.activeElement),'closing the day list returns focus to the memory card');
     // Monthly table rows expand in place, including a single-event month.
     await page.locator('[data-annual-overview-month="2024-01"]').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),24);
     assert.equal(await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').count(),24,'cross-day trip counts once in the month list');
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     const febMonth=page.locator('[data-annual-overview-month="2024-02"]');
     await febMonth.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     assert.equal(await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').count(),1);
     const singleRow=page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').first();
     await singleRow.click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.equal((await page.locator('#event-detail-title').textContent()).trim(),'二月单条','single event month opens the event directly');
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     assert.ok(await singleRow.evaluate(node=>node===document.activeElement),'closing the event restores focus to its inline row');
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await febMonth.evaluate(node=>node===document.activeElement),'closing the inline list restores focus to its month entry');
     // Month calendar: recorded days are buttons, zero days are disabled, and cross-day second day is included.
     await page.locator('[data-annual-stat="days"]').click();
     await page.waitForSelector('#annual-detail .annual-year-heatmap');
     assert.ok(await page.locator('.annual-year-heatmap [data-heat-date="2024-01-10"]').evaluate(node=>node.dataset.annualDay==='2024-01-10'&&node.getAttribute('role')==='button'),'recorded year cell opens a day list');
     assert.equal(await page.locator('.annual-year-heatmap [data-heat-date="2024-01-11"]').evaluate(node=>node.hasAttribute('data-annual-day')||node.getAttribute('role')==='button'),false,'zero year cell is not clickable');
     await page.locator('#annual-months button').first().click();
     await page.waitForSelector('#annual-month-detail:not([hidden])');
     const recorded=page.locator('#annual-month-detail [data-heat-date="2024-01-10"]');
     const zero=page.locator('#annual-month-detail [data-heat-date="2024-01-11"]');
     assert.ok(await recorded.evaluate(node=>node.dataset.annualDay==='2024-01-10'&&node.getAttribute('role')==='button'),'recorded month cell is clickable');
     assert.equal(await zero.evaluate(node=>node.hasAttribute('data-annual-day')||node.getAttribute('role')==='button'),false,'zero month cell stays disabled');
     await recorded.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),23);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.equal(await page.locator('#annual-month-detail').isVisible(),true,'returning keeps the month calendar open');
     assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','returning keeps the selected month');
     const secondDay=page.locator('#annual-month-detail [data-heat-date="2024-01-21"]');
     await secondDay.click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),1);
     await page.locator('#annual-drilldown .annual-inline-events .annual-month-event-title').first().click();
     await page.waitForSelector('#event-detail-dialog[open]');
     assert.equal((await page.locator('#event-detail-title').textContent()).trim(),'跨天之旅','cross-day trip appears on its second day and opens directly');
     await page.locator('#event-detail-close').click();
     await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await secondDay.evaluate(node=>node===document.activeElement),'single day event restores focus to its calendar cell');
     // Metric switch aligns the subview top below the sticky tabs, then restores the overview anchor and month.
     await page.locator('[data-annual-stat="days"]').click();
     await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','closing a metric preserves the selected month');
     await page.evaluate(()=>{
      const body=document.querySelector('#annual-body');
      if(!document.querySelector('#test-scroll-spacer')){
       const spacer=document.createElement('div');spacer.id='test-scroll-spacer';spacer.style.height='900px';body.append(spacer);
      }
      document.querySelector('#annual-review').scrollTop=360;
     });
     const beforeAnchor=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(beforeAnchor>0,'overview scrolls before entering a metric');
     const metricButton=page.locator('[data-annual-stat="events"]');
     await metricButton.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>!document.querySelector('#annual-detail')?.hidden);
     if(shotsEnabled)await capture(page,'3a-subview');
     const subviewTop=await page.evaluate(()=>{
      const overlay=document.querySelector('#annual-review');
      const detail=document.querySelector('#annual-detail');
      const stats=overlay.querySelector('.annual-stats');
      const header=overlay.querySelector('.report-page-heading');
      const overlayRect=overlay.getBoundingClientRect();
      let reference=overlayRect.top+1;
      if(header)reference=Math.max(reference,header.getBoundingClientRect().bottom);
      const statsRect=stats.getBoundingClientRect();
      if(statsRect.bottom>reference&&statsRect.top<overlayRect.bottom)reference=Math.max(reference,statsRect.bottom);
      return {top:detail.getBoundingClientRect().top-reference};
     });
     assert.ok(subviewTop.top>=-2&&subviewTop.top<=16,'metric chart top stays visible below the sticky tabs: '+JSON.stringify(subviewTop));
     assert.equal(await page.locator('#annual-months button').first().getAttribute('aria-pressed'),'true','switching metrics preserves the selected month');
     assert.equal(await page.locator('#annual-overview').isVisible(),false,'metric view hides the overview panels');
     assert.equal(await page.locator('#annual-detail').isVisible(),true,'metric view shows its subview');
     await page.waitForSelector('#annual-month-detail .annual-month-events');
     const innerList=page.locator('#annual-month-detail .annual-month-events');
     const innerMax=await innerList.evaluate(el=>el.scrollHeight-el.clientHeight);
     assert.ok(innerMax>=135,'month event list can scroll internally: '+innerMax);
     await innerList.evaluate(el=>{el.scrollTop=135;});
     const innerBefore=await innerList.evaluate(el=>el.scrollTop);
     assert.ok(innerBefore>0,'month event list scrolled before metric switch');
     await page.evaluate(()=>{
      const overlay=document.querySelector('#annual-review');
      overlay.scrollTop=Math.min(300,Math.max(0,overlay.scrollHeight-overlay.clientHeight));
     });
     const outerBefore=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(outerBefore>0,'active metric can scroll the outer review');
     const placesTab=page.locator('[data-annual-stat="places"]');
     await placesTab.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-detail')?.dataset.metric==='places');
     const outerPlaces=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(outerPlaces-outerBefore)<=2,'switching metrics keeps the outer scroll: '+outerBefore+' -> '+outerPlaces);
     assert.ok(await placesTab.evaluate(node=>node===document.activeElement),'switching metrics keeps focus on the metric tab');
     const eventsTab=page.locator('[data-annual-stat="events"]');
     await eventsTab.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-detail')?.dataset.metric==='events');
     await page.waitForSelector('#annual-month-detail .annual-month-events');
     const innerAfter=await page.locator('#annual-month-detail .annual-month-events').evaluate(el=>el.scrollTop);
     assert.ok(Math.abs(innerAfter-innerBefore)<=2,'returning metric restores the month list inner scroll: '+innerBefore+' -> '+innerAfter);
     const outerEvents=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(outerEvents-outerBefore)<=2,'returning metric restores the outer scroll: '+outerBefore+' -> '+outerEvents);
     assert.ok(await eventsTab.evaluate(node=>node===document.activeElement),'returning metric keeps focus on its tab');
     const janMonth=page.locator('#annual-months button').first();
     await janMonth.evaluate(node=>{node.focus({preventScroll:true});node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-month-detail')?.hidden===true);
     await janMonth.evaluate(node=>{node.focus({preventScroll:true});node.click();});
     await page.waitForFunction(()=>document.querySelector('#annual-month-detail')?.hidden===false);
     await page.waitForSelector('#annual-month-detail .annual-month-events');
     const innerReopen=await page.locator('#annual-month-detail .annual-month-events').evaluate(el=>el.scrollTop);
     assert.ok(Math.abs(innerReopen-innerBefore)<=2,'reopening the month restores the month list inner scroll: '+innerBefore+' -> '+innerReopen);
     const outerReopen=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(outerReopen-outerBefore)<=2,'reopening the month keeps the outer scroll: '+outerBefore+' -> '+outerReopen);
     assert.ok(await janMonth.evaluate(node=>node===document.activeElement),'month bar keeps focus after reopen');
     await metricButton.evaluate(node=>{node.focus();node.click();});
     await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     const restored=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
     assert.ok(Math.abs(restored-beforeAnchor)<=4,'closing a metric restores the overview scroll anchor');
     assert.ok(await metricButton.evaluate(node=>node===document.activeElement),'closing a metric restores focus to its tab');
     assert.equal(await page.locator('#annual-overview').isVisible(),true,'closing a metric shows the overview again');
     assert.equal(await page.locator('#annual-detail').isVisible(),false,'closing a metric hides the subview');
     await page.evaluate(()=>{document.querySelector('#test-scroll-spacer')?.remove();document.querySelector('#annual-review').scrollTop=0;});
      // Empty period keeps custom range controls, guidance and one zero year row.
      await page.locator('#annual-year-select').selectOption('range');
      await page.locator('#annual-range-from').fill('2024-01-12');
      await page.locator('#annual-range-to').fill('2024-01-15');
      await page.locator('#annual-range-to').dispatchEvent('change');
      await page.waitForSelector('.annual-empty-period');
      assert.match(await page.locator('.annual-empty-period').textContent(),/所选时段暂无记录/);
      assert.equal(await page.locator('.annual-overview-collapse, #annual-months, #annual-month-detail, #annual-year-detail').count(),0,'custom empty period keeps no monthly chart or month table');
      assert.equal(await page.locator('#annual-overview-table tbody tr').count(),1,'custom empty period keeps one zero year row');
      assert.deepEqual(await page.locator('#annual-overview-table tbody th').allInnerTexts(),['2024年'],'custom empty year row shows the touched natural year');
      assert.ok(await page.locator('#annual-overview-table .annual-overview-num').evaluateAll(nodes=>nodes.every(node=>node.classList.contains('is-zero'))),'custom empty year row stays clean zeros');
      await page.locator('[data-annual-overview-year="2024"]').click();
      await page.locator('#annual-drilldown').waitFor({state:'visible'});
      assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),0);
      assert.match(await page.locator('#annual-drilldown').textContent(),/暂无记录/);
      await page.locator('.annual-trigger-active').click();
      await page.locator('#annual-drilldown').waitFor({state:'hidden'});
     // Loaded empty Shanghai panel keeps a foldable 0-place summary.
     if(width>=1000){
      await page.locator('[data-annual-stat="places"]').click();
      await page.waitForSelector('#annual-footprint:not([hidden])');
      await page.waitForSelector('[data-annual-map-panel="shanghai"]',{state:'attached',timeout:20000});
      const shanghai=page.locator('[data-annual-map-panel="shanghai"]');
      assert.equal(await shanghai.evaluate(node=>node.tagName),'DETAILS','empty Shanghai map uses a foldable panel');
      assert.match((await shanghai.locator('summary').textContent()).replace(/\s+/g,' ').trim(),/^上海足迹 · 0个地点$/);
      const emptyHeadingStyle=await page.evaluate(()=>{
       const read=host=>{
        const heading=host.matches('summary, .annual-module-toggle, .section-heading')?host:host.querySelector('summary, .annual-module-toggle, .section-heading');
        const arrow=heading?.querySelector('.section-chevron');
        if(!heading)return null;
        const style=getComputedStyle(heading),arrowStyle=arrow?getComputedStyle(arrow):null;
        return {
         fontSize:style.fontSize,fontWeight:style.fontWeight,color:style.color,gap:style.gap,
         paddingTop:style.paddingTop,paddingBottom:style.paddingBottom,
         arrowColor:arrowStyle?.color||'',arrowWidth:arrowStyle?.width||'',arrowHeight:arrowStyle?.height||'',
         leadsWithArrow:heading.firstElementChild?.classList.contains('section-chevron')||false,
         ariaExpanded:heading.getAttribute('aria-expanded'),
        };
       };
       return {
        empty:read(document.querySelector('[data-annual-map-panel="shanghai"]')),
        event:read(document.querySelector('#collapse-places')),
       };
      });
      assert.ok(emptyHeadingStyle.empty&&emptyHeadingStyle.empty.leadsWithArrow,'empty Shanghai title keeps the leading arrow');
      for(const key of ['fontSize','fontWeight','color','gap','paddingTop','paddingBottom','arrowColor','arrowWidth','arrowHeight'])
       assert.equal(emptyHeadingStyle.empty[key],emptyHeadingStyle.event[key],'empty Shanghai title matches the event drawer '+key);
      await shanghai.locator('summary').click();
      assert.equal(await shanghai.evaluate(node=>node.open),false,'empty Shanghai panel folds manually');
      await shanghai.locator('summary').click();
      assert.equal(await shanghai.evaluate(node=>node.open),true,'empty Shanghai panel unfolds manually');
     }
     // --- 3B: year-over-year comparison and complete partner list ---
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2024'&&document.querySelector('#annual-overview-table tbody tr'));
     if(await page.locator('#annual-overview').evaluate(node=>node.hidden)){
      const activeStat=page.locator('.annual-stat[aria-pressed="true"]');
      if(await activeStat.count())await activeStat.evaluate(node=>{node.focus({preventScroll:true});node.click();});
     }
     await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
     const readYoy=()=>page.locator('#annual-yoy').evaluate(details=>{
      const result={basis:details.dataset.yoyBasis,open:details.open};
      for(const row of details.querySelectorAll('tr[data-yoy-metric]')){
       const change=row.querySelector('[data-yoy-change]');
       result[row.dataset.yoyMetric]={
        previous:row.querySelector('[data-yoy-previous]').textContent.trim(),
        current:row.querySelector('[data-yoy-current]').textContent.trim(),
        change:change.textContent.trim(),
        direction:change.dataset.yoyChange,
        aria:change.getAttribute('aria-label'),
       };
      }
      return result;
     });
     const yoy2024=await readYoy();
     assert.equal(yoy2024.open,false,'year comparison starts collapsed');
     assert.equal(yoy2024.basis,'same-period','unfinished current year compares with the same period last year');
     assert.match(await page.locator('#annual-yoy summary').textContent(),/年度对比/);
     assert.doesNotMatch(await page.locator('#annual-yoy summary').textContent(),/较上年同期/);
     assert.deepEqual({events:[yoy2024.events.previous,yoy2024.events.current,yoy2024.events.change],days:[yoy2024.days.previous,yoy2024.days.current,yoy2024.days.change],places:[yoy2024.places.previous,yoy2024.places.current,yoy2024.places.change],partners:[yoy2024.partners.previous,yoy2024.partners.current,yoy2024.partners.change]},{events:['4','25','+21'],days:['3','4','+1'],places:['2','1','-1'],partners:['1','12','+11']},'current-year four metrics match the overview and same-period baseline');
     assert.equal(yoy2024.events.aria,'事件比上年同期增加 21');
     assert.equal(yoy2024.places.aria,'地点比上年同期减少 1');
      await page.locator('#annual-yoy summary').click();
      assert.equal(await page.locator('#annual-yoy').evaluate(node=>node.open),true,'year comparison expands');
      assert.equal(await page.locator('.annual-yoy-table tbody tr').count(),4,'expanded comparison lists four metric rows');
      assert.equal(await page.locator('#annual-past-today, #past-today, .annual-yoy-submodule').count(),0,'past-today module is removed while year comparison remains');
      assert.equal(await page.locator('#annual-yoy .annual-yoy-breakdown, #annual-yoy [data-yoy-detail], #annual-yoy .annual-yoy-note').count(),0,'year comparison removes extra change items and drilldown entries');
      assert.doesNotMatch(await page.locator('#annual-yoy').innerText(),/新增地点|重访地点|共同活动变化|类型变化/,'year comparison keeps only the four basic metrics');
      const annualType=await page.evaluate(()=>{
       const summary=document.querySelector('#annual-yoy summary');
       const heading=document.querySelector('#annual-overview-title');
       const chevron=summary?.querySelector('.annual-yoy-chevron');
       const style=summary?getComputedStyle(summary):null;
       const headingStyle=heading?getComputedStyle(heading):null;
       return {
        summarySize:style?.fontSize||'',headingSize:headingStyle?.fontSize||'',
        gap:style?.gap||'',
        chevronWidth:chevron?getComputedStyle(chevron).width:'',
        chevronHeight:chevron?getComputedStyle(chevron).height:'',
        timeout:summary?.querySelector('.annual-yoy-chevron')?getComputedStyle(chevron).transitionDuration:'',
        arrowFirst:summary?.firstElementChild?.classList.contains('annual-yoy-chevron')||false,
        arrowLeft:chevron&&summary?chevron.getBoundingClientRect().left-summary.getBoundingClientRect().left:null,
        titleLeft:summary?.querySelector('.annual-yoy-title')?summary.querySelector('.annual-yoy-title').getBoundingClientRect().left-summary.getBoundingClientRect().left:null,
       };
      });
      assert.equal(annualType.summarySize,annualType.headingSize,'year comparison reuses the review module heading size');
      assert.equal(annualType.gap,'7px','year comparison reuses the drawer heading spacing');
      assert.equal(annualType.chevronWidth,'16px');
      assert.equal(annualType.chevronHeight,'16px');
      assert.equal(annualType.arrowFirst,true,'year comparison arrow sits before the title');
      assert.ok(annualType.arrowLeft<=14&&annualType.titleLeft>annualType.arrowLeft,'year comparison arrow stays on the left of its title');
      if(shotsEnabled)await capture(page,'3b-yoy');
     await page.locator('#annual-yoy summary').click();
     assert.equal(await page.locator('#annual-yoy').evaluate(node=>node.open),false,'year comparison collapses again');
     await page.locator('#annual-year-select').selectOption('2023');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2023'&&document.querySelector('#annual-yoy')?.dataset.yoyBasis==='year');
     const yoy2023=await readYoy();
     assert.equal(yoy2023.basis,'year','finished historical year compares with the whole previous year');
     assert.doesNotMatch(await page.locator('#annual-yoy summary').textContent(),/较上年全年/);
     assert.deepEqual({events:[yoy2023.events.previous,yoy2023.events.current,yoy2023.events.change],days:[yoy2023.days.previous,yoy2023.days.current,yoy2023.days.change],places:[yoy2023.places.previous,yoy2023.places.current,yoy2023.places.change],partners:[yoy2023.partners.previous,yoy2023.partners.current,yoy2023.partners.change]},{events:['2','4','+2'],days:['2','3','+1'],places:['2','2','持平'],partners:['1','1','持平']},'whole-year baseline exposes gains and flat zero-change metrics');
     assert.equal(yoy2023.places.direction,'flat');
     assert.equal(yoy2023.partners.direction,'flat');
     assert.equal(yoy2023.places.aria,'地点与上年全年持平');
     await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForSelector('#annual-partner-body [data-annual-partner]');
      assert.equal(await page.locator('#annual-partner-body [data-annual-partner]').count(),1,'single partner ranking lists its one row');
      assert.equal(await page.locator('#annual-partner-body .annual-bar').count(),0,'partner ranking no longer renders the old bar chart');
      assert.equal(await page.locator('[data-annual-partners-all]').count(),0,'partner ranking has no complete-list entry');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
      await page.locator('#annual-year-select').selectOption('2021');
      await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2021'&&document.querySelector('#annual-overview-table tbody tr'));
      assert.equal(await page.locator('#annual-yoy').count(),0,'insufficient history hides the comparison');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-detail')?.hidden);
      assert.equal(await page.locator('#annual-partner-body [data-annual-partner]').count(),0,'zero partners render no rows');
      assert.match(await page.locator('#annual-partner-body').textContent(),/没有同伴记录/,'zero partners keep the empty state');
      assert.equal(await page.locator('[data-annual-partners-all]').count(),0,'zero partners have no complete-list entry');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
      await page.locator('#annual-year-select').selectOption('range');
      await page.locator('#annual-range-from').fill('2023-01-01');
      await page.locator('#annual-range-to').fill('2024-12-31');
      await page.locator('#annual-range-to').dispatchEvent('change');
      await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.textContent.includes('2023年'));
      assert.equal(await page.locator('#annual-yoy').count(),0,'cross-year custom period hides the comparison');
      await page.locator('#annual-year-select').selectOption('2024');
      await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2024'&&document.querySelector('#annual-overview-table tbody tr'));
      await page.locator('[data-annual-stat="partners"]').click();
      const partnerRows=page.locator('#annual-partner-body [data-annual-partner]');
      await partnerRows.first().waitFor();
      assert.equal(await partnerRows.count(),12,'partner ranking lists every partner directly at '+width);
      assert.equal(await page.locator('#annual-partner-body .annual-bar').count(),0,'direct partner rows replace the old bar chart');
      assert.equal(await page.locator('[data-annual-partners-all]').count(),0,'direct partner rows remove the old complete-list button');
      assert.equal(await page.locator('#annual-partner-search').count(),0,'partner ranking drops the old search box');
      assert.equal(await page.locator('[data-partner-sort]').count(),0,'partner ranking drops the old sort controls');
      assert.equal(await page.locator('[data-partner-view]').count(),0,'partner ranking drops the count/month switcher');
      assert.equal(await partnerRows.first().getAttribute('data-annual-partner'),'P01','count sort puts the most frequent partner first');
      for(const text of await partnerRows.allTextContents())assert.match(text.trim(),/^\S+ \d+$/,'partner row exposes a single name and count line');
      if(shotsEnabled)await capture(page,'3b-partner-list');
      const statsBefore=await page.locator('#annual-body .annual-stat b').allTextContents();
      await page.locator('#annual-review').evaluate(node=>{node.scrollTop=120;});
      const listScroll=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
      const firstPartnerRow=partnerRows.first();
      await firstPartnerRow.evaluate(node=>{node.focus({preventScroll:true});node.click();});
      await page.waitForSelector('#partner-detail-dialog[open]');
      assert.equal((await page.locator('#partner-detail-title').textContent()).trim(),'P01');
      assert.match(await page.locator('#partner-detail-body').textContent(),/相关事件：7件/);
      assert.deepEqual((await page.locator('#partner-detail-body [data-partner-scope]').allTextContents()).map(text=>text.trim()),['当前','全库']);
      assert.equal(await page.locator('#partner-detail-body [data-partner-scope="current"]').getAttribute('aria-pressed'),'true');
      await page.locator('#partner-detail-close').click();
      await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
      assert.ok(await firstPartnerRow.evaluate(node=>node===document.activeElement),'closing partner detail returns focus to its ranking row');
      assert.equal(await partnerRows.count(),12,'partner ranking stays populated behind the detail');
      const scrollAfterDetail=await page.locator('#annual-review').evaluate(node=>node.scrollTop);
      assert.ok(Math.abs(scrollAfterDetail-listScroll)<=2,'closing partner detail keeps the ranking scroll: '+listScroll+' -> '+scrollAfterDetail);
      assert.deepEqual(await page.locator('#annual-body .annual-stat b').allTextContents(),statsBefore,'opening partner detail leaves the four main metrics untouched');
      if(shotsEnabled)await capture(page,'3b-partner-ranking');

    }finally{await page.close();}
   }
   // Empty library shows the database-empty message instead of the period-empty guidance.
   {
    const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Synthetic empty//EN\r\nEND:VCALENDAR'}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='读取失败',null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>document.querySelector('#annual-body')?.textContent.includes('暂无日历记录'),null,{timeout:15000});
     assert.equal(await page.locator('.annual-empty-period').count(),0,'empty library does not reuse the empty-period guidance');
     assert.equal(await page.locator('#annual-metro-expense, .annual-expense-card').count(),0,'empty library has no metro expense control');
    }finally{await page.close();}
   }
   // Same-range map refresh keeps an open memory drilldown; changing year clears it.
   for(const [width,height,touch] of [[402,874,true],[874,402,true]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    let releaseMaps;
    const mapGate=new Promise(resolve=>{releaseMaps=resolve;});
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     const dualIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic year switch//EN',
      record('old-a','20230110','20230111','旧年事件甲','Park'),
      record('old-b','20230110','20230111','旧年事件乙','Park'),
      record('new-a','20240110','20240111','新年事件甲','Park'),
      record('new-b','20240110','20240111','新年事件乙','Park'),
      'END:VCALENDAR'].join('\r\n');
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:dualIcs}));
     await page.route('**/data/shanghai-landmarks.json',async route=>{await mapGate;await route.continue();});
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2023');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2023'&&document.querySelector('#annual-overview-table tbody tr'),null,{timeout:15000});
     const memory=page.locator('.annual-memory-item[role="button"]').filter({hasText:'单日事件之最'});
     await memory.focus();
     await page.keyboard.press('Enter');
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     assert.equal(await page.locator('#annual-drilldown-close').count(),0);
     releaseMaps();
     await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
     assert.equal(await page.locator('#annual-drilldown').isVisible(),true,'same-range map refresh keeps the open memory list at '+width);
     assert.equal(await page.locator('#annual-drilldown-close').count(),0);
     assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),2);
     await page.locator('.annual-trigger-active').click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden);
     assert.ok(await memory.evaluate(node=>node===document.activeElement),'closing the memory list returns focus to its refreshed card at '+width);
     await page.locator('[data-annual-overview-month]').first().click();
     await page.waitForFunction(()=>document.querySelector('#annual-drilldown')&&!document.querySelector('#annual-drilldown').hidden);
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-year-select')?.value==='2024'&&!document.querySelector('#annual-overview')?.hidden);
     assert.equal(await page.locator('#annual-drilldown').isVisible(),false,'switching year clears the old drilldown at '+width);
     assert.equal(await page.locator('#annual-body').isVisible(),true,'switching year restores the new year overview at '+width);
    }finally{await page.close();}
   }
   // 320px guard: comparison table and full partner list avoid horizontal overflow.
   {
    const longName='超长合成同伴名称'.repeat(6)+'尾号ABC';
    const page=await browser.newPage({viewport:{width:320,height:700},hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:reviewIcs.replaceAll('Partner: P01','Partner: '+longName)}));
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-overview-table tbody tr')?.textContent.includes('1月'));
     await page.locator('#annual-yoy summary').click();
     const yoyFits=await page.evaluate(()=>{
      const dialog=document.querySelector('#annual-review'), yoy=document.querySelector('#annual-yoy');
      return {dialog:dialog.scrollWidth<=dialog.clientWidth+1,yoy:yoy.scrollWidth<=yoy.clientWidth+1,table:document.querySelector('.annual-yoy-table').scrollWidth<=document.querySelector('.annual-yoy-table').clientWidth+1};
     });
     assert.ok(yoyFits.dialog&&yoyFits.yoy&&yoyFits.table,'320px year comparison fits without horizontal overflow');
      await page.locator('[data-annual-stat="partners"]').click();
      await page.waitForSelector('#annual-partner-body [data-annual-partner]');
      const listFits=await page.evaluate(()=>{
       const dialog=document.querySelector('#annual-review'), list=document.querySelector('#annual-partner-body'), row=list.querySelector('.annual-partner-chip'), name=row.querySelector('.annual-partner-name');
       const range=document.createRange();
       range.selectNodeContents(name);
       const rowBox=row.getBoundingClientRect(), listBox=list.getBoundingClientRect(), dialogBox=dialog.getBoundingClientRect();
       return {
        dialog:dialog.scrollWidth<=dialog.clientWidth+1,
        list:list.scrollWidth<=list.clientWidth+1,
        row:rowBox.left>=listBox.left-1&&rowBox.right<=listBox.right+1&&rowBox.right<=dialogBox.right+1,
        rowHeight:rowBox.height,
        lineHeight:parseFloat(getComputedStyle(row).lineHeight),
        overflow:getComputedStyle(row).overflow,
        ellipsis:getComputedStyle(row).textOverflow,
        whiteSpace:getComputedStyle(row).whiteSpace,
        text:name.textContent,
        lines:range.getClientRects().length,
       };
      });
      assert.ok(listFits.dialog&&listFits.list&&listFits.row,'320px partner capsules fit without horizontal overflow');
      assert.equal(listFits.text,longName,'long partner name stays complete');
      assert.ok(listFits.rowHeight<=listFits.lineHeight+12,'long partner capsule stays on one line');
      assert.equal(listFits.whiteSpace,'nowrap','partner capsule keeps a single line');
      assert.equal(listFits.ellipsis,'ellipsis','long partner name truncates cleanly on one line');
    }finally{await page.close();}
   }
}
