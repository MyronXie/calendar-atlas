import assert from 'node:assert/strict';

// Annual review detail bars and layouts (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runReviewBars(ctx) {
 const {browser,origin,previewReady,syntheticReviewIcs} = ctx;
   const review=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await review.route('**/api/calendar',(route)=>route.fulfill({contentType:'text/calendar',body:syntheticReviewIcs()}));
    await review.goto(origin);
    await review.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    await review.evaluate(()=>document.getElementById('annual').click());
    await review.locator('#annual-body .annual-stats').waitFor();
    assert.equal(await review.locator('#annual-peak, .annual-summary-lead').count(),0,'first render has no text summary');
    assert.equal(await review.locator('#annual-detail').isVisible(),false,'first render stays on the overview');
    const mobileHeaderCheck=await review.evaluate(()=>{
     const header=document.querySelector('#annual-review .report-page-heading').getBoundingClientRect();
     const select=document.querySelector('#annual-year-select').getBoundingClientRect();
     const choice=document.querySelector('#annual-review .annual-title-choice').getBoundingClientRect();
     const display=document.querySelector('#annual-title-display');
     const displayRect=display.getBoundingClientRect();
     const hit=document.elementFromPoint(displayRect.left+Math.min(displayRect.width/2,40),displayRect.top+displayRect.height/2);
     return {
      headerCenter:(header.left+header.right)/2, selectCenter:(select.left+select.right)/2,
      selectOpacity:getComputedStyle(document.querySelector('#annual-year-select')).opacity,
      selectCovers:Math.abs(select.left-choice.left)<1&&Math.abs(select.top-choice.top)<1&&Math.abs(select.width-choice.width)<1&&Math.abs(select.height-choice.height)<1,
      displayText:display.textContent, displayVisible:displayRect.width>0, titleHit:hit?.id||'',
      closeDisplay:getComputedStyle(document.querySelector('#annual-close')).display,
      activeId:document.activeElement?.id||'', selectFocused:document.activeElement===document.querySelector('#annual-year-select'),
      pressed:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length,
      accidentalFocus:document.querySelectorAll('.annual-stat:focus-visible').length,
     };
    });
    assert.ok(Math.abs(mobileHeaderCheck.headerCenter-mobileHeaderCheck.selectCenter)<1.5,'mobile year selector is centered in the title bar');
    assert.equal(mobileHeaderCheck.closeDisplay,'none','mobile review hides the close button');
    assert.ok(mobileHeaderCheck.displayVisible&&/年度回顾/.test(mobileHeaderCheck.displayText),'mobile title is a static centered title');
    assert.equal(mobileHeaderCheck.selectOpacity,'0','mobile title hides the native select appearance');
    assert.ok(mobileHeaderCheck.selectCovers,'native year select covers the whole title');
    assert.equal(mobileHeaderCheck.titleHit,'annual-year-select','clicking the title opens the native year menu');
    assert.ok(mobileHeaderCheck.activeId==='annual-title-choice'||mobileHeaderCheck.activeId==='annual-review','mobile review lands focus on a non-interactive title container or the dialog');
    assert.equal(mobileHeaderCheck.selectFocused,false,'mobile review does not auto-focus the year select');
    assert.equal(mobileHeaderCheck.pressed,0,'mobile review opens on the unselected overview');
    assert.equal(mobileHeaderCheck.accidentalFocus,0,'event main tab is not accidentally highlighted');
    assert.equal(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'mobile review pushes a history entry');
    // The app defaults to the local current year; this synthetic year has data in 2024.
    await review.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
    await review.locator('#annual-year-select').selectOption('2024');
    await review.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='12',null,{timeout:15000});
    // Wait for the map pass to settle so a late re-render does not close the detail.
    await review.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
    const readBars=async()=>({
     count:await review.locator('#annual-detail .annual-bar').count(),
     values:await review.locator('#annual-detail .annual-bar-value').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim())),
     labels:await review.locator('#annual-detail .annual-bar-label').evaluateAll(nodes=>nodes.map(node=>node.textContent.trim())),
     size:await review.locator('#annual-detail .annual-bars').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth})),
    });
    const readCategories=async()=>({
     items:await review.locator('#annual-detail .annual-category-item').evaluateAll(nodes=>nodes.filter(node=>getComputedStyle(node).display!=='none').map(node=>{
      const icon=node.querySelector('.annual-category-icon'),name=node.querySelector('.annual-category-name'),value=node.querySelector('.annual-category-value');
      const iconBox=icon?.getBoundingClientRect(),nameBox=name?.getBoundingClientRect(),valueBox=value?.getBoundingClientRect();
      const nameStyle=name?getComputedStyle(name):null;
      const nameLineHeight=nameStyle?parseFloat(nameStyle.lineHeight):0;
      const nameLines=name&&nameBox&&nameLineHeight?Math.round(nameBox.height/nameLineHeight):0;
      return {
       rank:Number(node.dataset.categoryRank),
       top:node.classList.contains('is-top'),
       size:parseFloat(getComputedStyle(node).fontSize),
       name:name?.textContent.trim()||'',
       title:name?.getAttribute('title')||'',
       nameLines,
       whiteSpace:nameStyle?.whiteSpace||'',
       nameRight:nameBox?.right??0,valueLeft:valueBox?.left??0,iconRight:iconBox?.right??0,
       value:value?.textContent.trim()||'',
       sr:node.querySelector('.sr-only')?.textContent.trim()||'',
       icon:Boolean(node.querySelector('.annual-category-icon use')),
       fits:node.scrollWidth<=node.clientWidth+1,
       left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,
       boxTop:node.getBoundingClientRect().top,boxBottom:node.getBoundingClientRect().bottom,
       iconCenter:iconBox?iconBox.top+iconBox.height/2:0,
       nameCenter:nameBox?nameBox.top+nameBox.height/2:0,
       valueCenter:valueBox?valueBox.top+valueBox.height/2:0,
       nameColor:nameStyle?.color||'',
       nameWeight:nameStyle?.fontWeight||'',
       valueWeight:value?getComputedStyle(value).fontWeight:'',
      };
     })),
     rest:await review.locator('#annual-detail .annual-bar-more-item').evaluateAll(nodes=>nodes.map(node=>{
      const style=getComputedStyle(node),rect=node.getBoundingClientRect(),icon=node.querySelector('svg');
      return {
       rank:Number(node.dataset.categoryRank),
       cls:node.className,
       top:node.classList.contains('is-top'),
       text:node.innerText.trim(),
       title:node.getAttribute('title')||'',
       aria:node.getAttribute('aria-label')||'',
       icon:node.querySelector('use')?.getAttribute('href')||'',
       fontSize:style.fontSize,
       fontWeight:style.fontWeight,
       color:style.color,
       background:style.backgroundColor,
       padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft].join(' '),
       width:+rect.width.toFixed(2),
       height:+rect.height.toFixed(2),
       iconWidth:icon?+icon.getBoundingClientRect().width.toFixed(2):0,
       iconHeight:icon?+icon.getBoundingClientRect().height.toFixed(2):0,
       fits:node.scrollWidth<=node.clientWidth+1,
      };
     })),
     order:await review.locator('#annual-detail [data-annual-category]').evaluateAll(nodes=>nodes.map(node=>({
      rank:Number(node.dataset.categoryRank),
      top:node.classList.contains('is-top'),
      text:node.innerText.replace(/\s+/g,' ').trim(),
      title:node.getAttribute('title')||node.querySelector('.annual-category-name')?.getAttribute('title')||'',
      aria:node.getAttribute('aria-label')||node.querySelector('.sr-only')?.textContent.trim()||'',
     }))),
     bars:await review.locator('#annual-detail .annual-bars, #annual-detail .annual-bar, #annual-detail .annual-bar-stem').count(),
     size:await review.locator('#annual-detail .annual-category-rank').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth})),
     gap:await review.locator('#annual-detail .annual-category-row').first().evaluate(node=>parseFloat(getComputedStyle(node).columnGap)),
     rowGap:await review.locator('#annual-detail .annual-category-rank').evaluate(node=>parseFloat(getComputedStyle(node).rowGap)),
      moreMargin:await review.locator('#annual-detail .annual-bar-more').count()
       ? await review.locator('#annual-detail .annual-bar-more').evaluate(node=>parseFloat(getComputedStyle(node).marginTop))
       : 0,
      restLayout:await review.locator('#annual-detail .annual-bar-more').count()
       ? await review.locator('#annual-detail .annual-bar-more').evaluate(node=>{
         const style=getComputedStyle(node),box=node.getBoundingClientRect();
         const items=[...node.querySelectorAll('.annual-bar-more-item')].map(item=>item.getBoundingClientRect());
         const lines=[];
         for(const item of items){
          const line=lines.find(entry=>Math.abs(entry.top-item.top)<1);
          if(line){line.left=Math.min(line.left,item.left);line.right=Math.max(line.right,item.right);}
          else lines.push({top:item.top,left:item.left,right:item.right});
         }
         return {
          display:style.display,justify:style.justifyContent,width:box.width,left:box.left,right:box.right,
          parentWidth:node.parentElement?.clientWidth||0,
          lines:lines.map(line=>({center:(line.left+line.right)/2,span:line.right-line.left})),
          center:(box.left+box.right)/2,
         };
        })
       : null,
      deep:await review.evaluate(()=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
     }),
    });
    const assertCategoryRank=async(expectedTotal,label)=>{
     const rank=await readCategories();
     const expectedTop=Math.min(3,expectedTotal);
     assert.equal(rank.items.length,expectedTop,label+' keeps only the top three featured categories');
     assert.deepEqual(rank.items.map(item=>item.rank),rank.items.map((_,index)=>index+1),label+' keeps the original category order');
     assert.ok(rank.items.every((item,index)=>item.top===(index<3)),label+' emphasizes only the first three');
     assert.ok(rank.items.every(item=>item.icon&&item.name&&/^\d+$/.test(item.value)&&item.sr===item.name+' '+item.value&&item.fits),label+' category rows show icon, name, count and full accessible label without overflow');
     assert.ok(rank.items.every(item=>item.title===item.name),label+' category names keep full title hints');
     assert.ok(rank.items.every(item=>item.nameColor===rank.deep),label+' featured category names use the deep text colour');
     assert.ok(rank.items.every(item=>item.nameWeight==='700'&&item.valueWeight==='400'),label+' featured category names are bold while counts keep regular weight');
     assert.ok(rank.items.every(item=>item.nameLines>=1&&item.whiteSpace==='normal'),label+' category names can wrap instead of truncating');
     assert.ok(rank.items.every(item=>Math.abs(item.iconCenter-item.nameCenter)<=1.5&&Math.abs(item.valueCenter-item.nameCenter)<=1.5),label+' category icon, name and value align vertically on one row');
     assert.ok(rank.items.every(item=>item.iconRight<=item.nameRight+1&&item.nameRight<=item.valueLeft+1),label+' category icon, name and value do not overlap');
     assert.ok(rank.items.every((item,index)=>rank.items.slice(index+1).every(other=>
      item.boxBottom<=other.boxTop+1||item.right<=other.left+1||other.boxBottom<=item.boxTop+1||other.right<=item.left+1)),label+' category items never overlap');
     assert.equal(rank.rest.length,Math.max(0,expectedTotal-expectedTop),label+' keeps the remainder compact');
     assert.deepEqual(rank.rest.map(item=>item.rank),Array.from({length:Math.max(0,expectedTotal-expectedTop)},(_,index)=>index+4),label+' keeps ranks 4 and later in their original order');
     assert.ok(rank.rest.every(item=>item.text===item.title.match(/\d+$/)?.[0]&&item.title===item.aria&&/\d+$/.test(item.title)&&/[^\d]/.test(item.title)&&item.icon.startsWith('#icon-activity-')&&item.fits),label+' compact categories show only the icon and count while keeping full labels');
     assert.ok(rank.rest.every(item=>!item.top&&!item.cls.includes('annual-category-item')),label+' ranks four and later are not featured');
     if(rank.rest.length>1){
      const base=rank.rest[0];
      for(const key of ['fontSize','fontWeight','color','background','padding','height','iconWidth','iconHeight'])
       assert.ok(rank.rest.every(item=>item[key]===base[key]),label+' ranks four to eight match rank nine and later for '+key);
      assert.ok(rank.rest.slice(0,5).every(item=>item.rank>=4&&item.rank<=8),label+' covers ranks four through eight consistently');
     }
     const expectedOrder=Array.from({length:expectedTotal},(_,index)=>index+1);
     assert.deepEqual(rank.order.map(item=>item.rank),expectedOrder,label+' keeps every category in original rank order');
     assert.ok(rank.order.slice(0,expectedTop).every(item=>item.top&&item.title&&item.aria),label+' top category labels stay complete');
     assert.equal(rank.bars,0,label+' category ranking keeps no bar chart or proportional stems');
     assert.ok(rank.size.scroll<=rank.size.client+1,label+' category ranking does not overflow horizontally');
     assert.ok(rank.gap>=10,label+' category columns keep breathing room');
     assert.ok(rank.rowGap<=1,label+' category rows add no extra vertical gap');
     if(rank.rest.length)assert.ok(rank.moreMargin<=4,label+' compact remainder sits close to the top row');
     if(rank.rest.length){
      assert.equal(rank.restLayout.justify,'center',label+' remainder categories center horizontally instead of left aligning');
      assert.ok(Math.abs(rank.restLayout.width-rank.restLayout.parentWidth)<=1,label+' remainder categories span the ranking width');
      assert.ok(rank.restLayout.lines.every(line=>Math.abs(line.center-rank.restLayout.center)<=1.5),label+' every remainder line is horizontally centered');
     }
     return rank;
    };
    let bars;
    const overview=review.locator('#annual-overview');
    assert.ok(await overview.isVisible());
    const mobileHead=await review.locator('#annual-overview-table thead').evaluate(thead=>({
     text:thead.innerText.trim(),
     labels:[...thead.querySelectorAll('th')].map(th=>th.innerText.trim()),
    }));
    assert.equal(mobileHead.text.includes('月份'),false,'mobile overview header drops 月份');
    assert.deepEqual(mobileHead.labels,['','事件','天数','地点','同伴'],'mobile overview keeps metric headers with an empty corner');
    assert.deepEqual(
     (await review.locator('#annual-overview-table tbody th').allTextContents()).map(text=>text.trim()),
     Array.from({length:12},(_,index)=>(index+1)+'月'),
     'mobile overview keeps distinct month row labels',
    );
    assert.equal(await review.locator('.annual-stat[aria-pressed=true]').count(),0);
    assert.equal(await review.locator('#annual-detail').isVisible(),false);
    assert.equal(await overview.locator('tbody tr').count(),12);
    assert.deepEqual(await overview.locator('tbody tr').first().locator('td').allTextContents(),['1','1','1','1']);
    const mobileOverview=await review.evaluate(()=>{
     const body=document.querySelector('#annual-body');
     const stats=body.querySelector('.annual-stats');
     const memory=body.querySelector('#annual-overview .annual-memory-panel'), table=body.querySelector('#annual-overview-table');
     const box=el=>el.getBoundingClientRect();
     const rows=[...table.querySelectorAll('tbody tr')];
     const cols=['events','days','places','partners'].map(col=>{
      const cells=rows.map(row=>row.querySelector('[data-annual-col="'+col+'"]'));
      const values=cells.map(cell=>Number(cell.querySelector('.annual-overview-value').textContent));
      const max=Math.max(0,...values);
      return {
       nonzero:values.filter(value=>value>0).length,
       bars:cells.filter(cell=>cell.querySelector('.annual-overview-bar')).length,
       peaks:cells.filter(cell=>cell.classList.contains('is-peak')).length,
       expectedPeaks:values.filter(value=>value>0&&value===max).length,
      };
     });
     const overviewNode=document.querySelector('#annual-overview');
     return {
      statsBottom:box(stats).bottom, memoryTop:box(memory).top,
      memoryBeforeTable:Boolean(memory.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING),
      tableFits:table.scrollWidth<=table.clientWidth+1, overviewFits:overviewNode.scrollWidth<=overviewNode.clientWidth+1,
      cols,
     };
    });
    assert.ok(mobileOverview.memoryTop>=mobileOverview.statsBottom-1,'mobile memories follow the four tabs');
    assert.ok(mobileOverview.memoryTop-mobileOverview.statsBottom<=24,'mobile overview has no extra summary gap');
    assert.ok(mobileOverview.memoryBeforeTable,'mobile overview puts memories before the monthly table');
    assert.ok(mobileOverview.tableFits&&mobileOverview.overviewFits,'mobile overview fits 390px');
    assert.ok(mobileOverview.cols.every(col=>col.bars===col.nonzero&&col.peaks===col.expectedPeaks),'mobile overview bars and peak bold follow each column');
    const footprintMemory=review.locator('.annual-memory-item[data-memory-theme="activity"]').filter({hasText:'单日足迹之最'});
    assert.equal(await footprintMemory.locator('.annual-memory-label').textContent(),'单日足迹之最');
    assert.equal(await footprintMemory.locator('.annual-memory-value').textContent(),'1个地点');
    assert.equal(await footprintMemory.locator('.annual-memory-name').textContent(),'1月10日');
    const mobileChrome=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review'), header=dialog.querySelector('.report-page-heading');
     const toolbar=document.querySelector('.app-toolbar');
     return {
      dialogBg:getComputedStyle(dialog).backgroundColor, bodyBg:getComputedStyle(document.body).backgroundColor,
      headerBg:getComputedStyle(header).backgroundColor, toolbarBg:getComputedStyle(toolbar).backgroundColor,
      headerBorder:parseFloat(getComputedStyle(header).borderBottomWidth),
     };
    });
    assert.equal(mobileChrome.dialogBg,mobileChrome.bodyBg,'mobile review uses the mobile page canvas');
    assert.equal(mobileChrome.headerBg,mobileChrome.toolbarBg,'mobile review header uses the real toolbar surface');
    assert.ok(mobileChrome.headerBorder>0,'mobile review header keeps the toolbar divider');
    await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const spacer=document.createElement('div');
     spacer.id='test-scroll-spacer';spacer.style.height='900px';
     document.querySelector('#annual-body').append(spacer);
     dialog.scrollTop=320;
    });
    const stickyMobile=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats').getBoundingClientRect();
     return {scrollTop:dialog.scrollTop, headerBottom:header.bottom, statsTop:stats.top, headerZ:Number(getComputedStyle(dialog.querySelector('.report-page-heading')).zIndex), statsZ:Number(getComputedStyle(dialog.querySelector('.annual-stats')).zIndex)};
    });
    assert.ok(stickyMobile.scrollTop>0,'mobile review scrolls inside the dialog');
    assert.ok(Math.abs(stickyMobile.statsTop-stickyMobile.headerBottom)<2,'four tabs stick under the mobile title bar');
    assert.ok(stickyMobile.statsZ<stickyMobile.headerZ,'sticky tabs stay below the title bar');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await review.locator('#annual-detail').isVisible(),'sticky tabs remain clickable while scrolled');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await overview.isVisible());
    await review.evaluate(()=>{document.querySelector('#test-scroll-spacer')?.remove();document.querySelector('#annual-review').scrollTop=0;});
    assert.equal(await overview.locator('#annual-metro-expense, .annual-expense-card').count(),0,'overview no longer renders the metro expense item');
    for(const key of ['events','places','days']){
     const stat=review.locator('[data-annual-stat="'+key+'"]');
     await stat.press('Enter');
     assert.equal(await overview.isVisible(),false);
     assert.equal(await review.locator('#annual-peak').count(),0,'overview keeps no text summary for a metric detail');
     const expectedModules={events:3,places:2,days:2}[key];
     assert.equal(await review.locator('#annual-detail .annual-module').count(),expectedModules,key+' keeps each module in its own box');
     assert.equal(await review.locator('#annual-detail .annual-detail-head, #annual-detail .annual-detail-change').count(),0,key+' drops visible detail heading and year-over-year note');
     assert.equal(await review.locator('#annual-detail').getAttribute('aria-labelledby'),'annual-detail-title',key+' keeps the accessible region name');
     assert.ok(await review.locator('#annual-detail-unit').evaluate(node=>node.classList.contains('sr-only')),key+' keeps the unit hint screen-reader only');
     assert.equal((await review.locator('#annual-month-title').textContent()).trim(),'月度分布',key+' monthly chart title is unified');
     if(key==='days'){
      const yearHeat=review.locator('#annual-detail .annual-year-heatmap');
      assert.ok(await yearHeat.isVisible(),'days show the full-year heatmap');
      assert.ok(await yearHeat.locator('.annual-heatmap-cell:not(.is-blank)').count()>=366,'leap year heatmap keeps every day');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-02-29"]').count(),1,'leap day is present');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-01-10"] .annual-heatmap-count').textContent(),'1件');
      assert.equal(await yearHeat.locator('.annual-heatmap-year').count(),12,'every month boundary is labeled');
      assert.equal(await yearHeat.locator('.annual-year-week-number').count(),53,'2024 shows its 53 actual week columns');
      assert.equal(await yearHeat.locator('.annual-year-week-number').first().textContent(),'01','the first week column starts at 01');
      assert.equal(await yearHeat.locator('.annual-year-week-number').last().textContent(),'53','the last week column uses the actual count');
      assert.deepEqual(
       await yearHeat.locator('.annual-year-week-number').allTextContents(),
       Array.from({length:53},(_,index)=>String(index+1).padStart(2,'0')),
       'week numbers run continuously across both bands',
      );
      assert.equal(await yearHeat.locator('.annual-year-band').nth(0).locator('.annual-year-week-number').last().textContent(),'26');
      assert.equal(await yearHeat.locator('.annual-year-band').nth(1).locator('.annual-year-week-number').first().textContent(),'27');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-02-01"]').evaluate(node=>node.classList.contains('is-month-top')),true,'a mid-week month start draws a top dashed boundary');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-02-01"]').evaluate(node=>node.classList.contains('is-month-left')),true,'a mid-week month start draws a side dashed boundary');
      assert.equal(await yearHeat.locator('[data-heat-date="2024-03-01"]').evaluate(node=>node.classList.contains('is-month-top')),true,'a month end mid-week keeps its boundary');
      assert.equal(await yearHeat.locator('.annual-year-band').nth(1).locator('[data-heat-date="2024-07-01"]').evaluate(node=>node.classList.contains('is-month-left')),true,'the half-year band split keeps the July boundary');
      assert.equal(await yearHeat.locator('.annual-year-weeks .annual-heatmap-cell.is-month-top, .annual-year-weeks .annual-heatmap-cell.is-month-left').count()>20,true,'month boundaries follow actual calendar edges');
      const boundaryLines=await yearHeat.locator('[data-heat-date="2024-02-01"]').evaluate(cell=>{
       const weeks=cell.closest('.annual-year-weeks');
       const box=cell.getBoundingClientRect();
       const neighbor=date=>weeks.querySelector('[data-heat-date="'+date+'"]').getBoundingClientRect();
       const above=neighbor('2024-01-31'),below=neighbor('2024-02-02');
       const previous=neighbor('2024-01-25'),next=neighbor('2024-02-08');
       const top=getComputedStyle(cell,'::before');
       const left=getComputedStyle(cell,'::after');
       const cellStyle=getComputedStyle(cell);
       return {
        rowGap:box.top-above.bottom,columnGap:box.left-previous.right,
        topStyle:top.borderTopStyle,leftStyle:left.borderLeftStyle,
        topCenter:box.top+parseFloat(cellStyle.borderTopWidth)+parseFloat(top.top)+parseFloat(top.borderTopWidth)/2,
        leftCenter:box.left+parseFloat(cellStyle.borderLeftWidth)+parseFloat(left.left)+parseFloat(left.borderLeftWidth)/2,
        topEnd:box.right-parseFloat(cellStyle.borderRightWidth)-parseFloat(top.right),
        leftEnd:box.bottom-parseFloat(cellStyle.borderBottomWidth)-parseFloat(left.bottom),
        topMid:(box.top+above.bottom)/2,leftMid:(box.left+previous.right)/2,
        rightMid:(box.right+next.left)/2,bottomMid:(box.bottom+below.top)/2,
        cellTop:cellStyle.borderTopStyle,cellLeft:cellStyle.borderLeftStyle,
       };
      });
      assert.ok(boundaryLines.rowGap>=4&&boundaryLines.columnGap>=1&&boundaryLines.columnGap<=2,'month separators keep a visible row gap while narrowing the horizontal week gap');
      assert.equal(boundaryLines.topStyle,'dashed','month top separator is dashed');
      assert.equal(boundaryLines.leftStyle,'dashed','month side separator is dashed');
      assert.ok(Math.abs(boundaryLines.topCenter-boundaryLines.topMid)<0.25&&Math.abs(boundaryLines.leftCenter-boundaryLines.leftMid)<0.25,'separator stroke centers bisect the actual gaps between adjacent cells');
      assert.ok(Math.abs(boundaryLines.topEnd-boundaryLines.rightMid)<0.25&&Math.abs(boundaryLines.leftEnd-boundaryLines.bottomMid)<0.25,'separator ends meet at the actual gap centers for turning corners');
      assert.equal(boundaryLines.cellTop,'solid','month separators do not replace the cell border');
      assert.equal(boundaryLines.cellLeft,'solid','month side separators do not press the cell edge');
      const yearLegend=await yearHeat.locator('.annual-heatmap-legend').textContent();
      assert.match(yearLegend,/1件/);
      assert.doesNotMatch(yearLegend,/2–3|4–6|7件以上/,'legend drops fixed count buckets');
      assert.equal(await yearHeat.locator('.annual-heatmap-table').count(),0,'compact year heatmap avoids twelve detailed month tables');
      assert.equal(await yearHeat.locator('.annual-year-band').count(),2,'leap year splits into two compact bands');
      assert.equal(await yearHeat.locator('.annual-year-weekdays').first().locator('span').count(),7,'weekdays run as rows');
      assert.ok((await yearHeat.locator('.annual-year-weeks').first().evaluate(node=>getComputedStyle(node).gridAutoFlow)).includes('column'),'weeks run as columns');
      assert.equal(await yearHeat.locator('time').count(),0,'compact year layer avoids repeated per-day labels');
      assert.ok(await yearHeat.locator('.annual-heatmap-cell.is-blank').count()>0,'week grid keeps blank padding cells');
      assert.ok(await yearHeat.locator('.annual-year-weeks .annual-heatmap-count.sr-only').count()>=366,'per-day counts remain queryable');
      assert.ok(await yearHeat.evaluate(node=>node.getBoundingClientRect().height)<360,'mobile year heatmap stays compact');
      assert.ok(await yearHeat.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'mobile year heatmap has no horizontal overflow');
      assert.equal(await review.locator('#annual-detail .annual-side-hint').count(),0,'days drop the redundant right-side count');
     }
     if(key==='events'){
      const selectedTab=await review.evaluate(()=>{
       const nav=document.querySelector('.mobile-nav[data-mobile-view="annual"] [aria-current="page"]');
       const label=document.querySelector('.annual-stat[aria-pressed="true"] .annual-stat-label');
       return {navColor:getComputedStyle(nav).color, labelColor:getComputedStyle(label).color, navWeight:getComputedStyle(nav).fontWeight, labelWeight:getComputedStyle(label).fontWeight};
      });
      assert.equal(selectedTab.labelColor,selectedTab.navColor,'selected metric tab text matches the mobile nav selected tab');
      assert.equal(selectedTab.labelWeight,selectedTab.navWeight,'selected metric tab weight matches the mobile nav selected tab');
     }
     const january=review.locator('#annual-months button').first();
     await january.press('Enter');
     const detail=review.locator('#annual-month-detail');
     if(key==='days'){
      assert.equal(await detail.locator('thead th').count(),7);
      assert.equal(await detail.locator('[data-heat-date="2024-01-10"] .annual-heatmap-count').count(),0,'month heatmap hides visible event counts');
      assert.match(await detail.locator('[data-heat-date="2024-01-10"] .sr-only').textContent(),/2024年1月10日，1件事件/,'month heatmap keeps accessible counts');
      await review.locator('#annual-months button').nth(1).click();
      assert.equal(await detail.locator('[data-heat-date]').count(),29);
     }else{
      const kind=key.slice(0,-1);
      const row=detail.locator('[data-annual-month-'+kind+']').first();
      await row.press('Enter');
      await review.locator('#'+kind+'-detail-dialog[open]').waitFor({timeout:5000});
      assert.equal(await review.locator('#'+kind+'-detail-title').textContent(),kind==='place'?'Park':'生日');
      await review.locator('#'+kind+'-detail-close').click();
      await review.waitForFunction(el=>el===document.activeElement,await row.elementHandle(),{timeout:3000});
      assert.equal(await january.getAttribute('aria-pressed'),'true');
      await january.click();
      assert.equal(await detail.isVisible(),false);
     }
     await stat.click();
     assert.ok(await overview.isVisible());
    }
    const categoryLabels=new Set(['生日','婚礼','餐饮','电影','话剧','脱口秀','桌游','剧本杀','现场音乐','游乐园','看展','散步']);
    await review.locator('[data-annual-stat="events"]').click();
    const mobileRank=await assertCategoryRank(12,'mobile');
    assert.equal(new Set(mobileRank.items.map(item=>item.name)).size,mobileRank.items.length,'mobile category rows are distinct');
    assert.ok(mobileRank.items.every(item=>categoryLabels.has(item.name)),'mobile category rows use activity labels');
    // Category expansion sits directly under its own category, before the next one.
    for(const rank of [1,3,4,8,9]){
     const trigger=review.locator(`#annual-detail [data-category-rank="${rank}"]`);
     if(await review.locator('#annual-drilldown').isVisible()){
      await review.locator('#annual-detail .annual-trigger-active').click();
      await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden===true);
     }
     await trigger.scrollIntoViewIfNeeded();
     await trigger.click();
     await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden===false);
     const placement=await review.evaluate(rank=>{
      const trigger=document.querySelector(`#annual-detail [data-category-rank="${rank}"]`);
      const panel=document.querySelector('#annual-drilldown');
      const all=[...document.querySelectorAll('#annual-detail [data-annual-category]')];
      const next=all[all.indexOf(trigger)+1]||null;
      const triggerBox=trigger.getBoundingClientRect(),panelBox=panel.getBoundingClientRect(),nextBox=next?.getBoundingClientRect()||null;
      return {
       prevIsTrigger:panel.previousElementSibling===trigger,
       below:panelBox.top>=triggerBox.bottom-0.5,
       beforeNext:next?Boolean(panel.compareDocumentPosition(next)&Node.DOCUMENT_POSITION_FOLLOWING)&&nextBox.top>=panelBox.bottom-0.5:true,
       aria:trigger.getAttribute('aria-expanded'),
       activeCount:document.querySelectorAll('#annual-detail .annual-trigger-active').length,
       expandedCount:document.querySelectorAll('#annual-detail [data-annual-category][aria-expanded="true"]').length,
       events:panel.querySelectorAll('[data-annual-inline-event]').length,
       focusRank:Number(document.activeElement?.dataset?.categoryRank),
      };
     },rank);
     assert.ok(placement.prevIsTrigger&&placement.below&&placement.beforeNext,'rank '+rank+' event list expands directly below its category before the next one');
     assert.equal(placement.aria,'true','rank '+rank+' trigger reports expanded');
     assert.equal(placement.activeCount,1,'rank '+rank+' keeps one highlighted trigger');
     assert.equal(placement.expandedCount,1,'rank '+rank+' keeps one expanded trigger');
     assert.ok(placement.events>0,'rank '+rank+' lists its events');
     assert.equal(placement.focusRank,rank,'rank '+rank+' keeps focus on its trigger');
    }
    const rank1=review.locator('#annual-detail [data-category-rank="1"]');
    const rank4=review.locator('#annual-detail [data-category-rank="4"]');
    await review.locator('#annual-detail .annual-trigger-active').click();
    await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden===true);
    await rank1.click();
    await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.previousElementSibling?.dataset?.categoryRank==='1');
    await rank4.click();
    await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.previousElementSibling?.dataset?.categoryRank==='4');
    const switched=await review.evaluate(()=>({
     active:[...document.querySelectorAll('#annual-detail .annual-trigger-active')].map(node=>Number(node.dataset.categoryRank)),
     expanded:[...document.querySelectorAll('#annual-detail [data-annual-category][aria-expanded="true"]')].map(node=>Number(node.dataset.categoryRank)),
     previousRank:Number(document.querySelector('#annual-drilldown').previousElementSibling?.dataset?.categoryRank),
     focusRank:Number(document.activeElement?.dataset?.categoryRank),
     background:getComputedStyle(document.querySelector('#annual-drilldown')).backgroundColor,
     nested:getComputedStyle(document.querySelector('#annual-drilldown .annual-inline-events')).backgroundColor,
    }));
    assert.deepEqual(switched.active,[4],'switching categories moves the highlighted trigger');
    assert.deepEqual(switched.expanded,[4],'switching categories collapses the previous trigger');
    assert.equal(switched.previousRank,4,'switching categories moves the event list under the new category');
    assert.equal(switched.focusRank,4,'switching categories keeps focus on the new category');
    assert.equal(switched.background,'rgb(255, 255, 255)','light review inline detail list uses a white surface');
    assert.notEqual(switched.nested,switched.background,'nested event list uses a subtly distinct light surface');
    await rank4.focus();
    await review.keyboard.press('Escape');
    await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden===true);
    const closedCategory=await review.evaluate(()=>({
     focusRank:Number(document.activeElement?.dataset?.categoryRank),
     expanded:document.querySelectorAll('#annual-detail [data-annual-category][aria-expanded="true"]').length,
     active:document.querySelectorAll('#annual-detail .annual-trigger-active').length,
     hidden:document.querySelector('#annual-drilldown').hidden,
    }));
    assert.deepEqual(closedCategory,{focusRank:4,expanded:0,active:0,hidden:true},'Escape closes the category list and returns focus with aria reset');
    const firstMonthButton=review.locator('#annual-months .annual-month-bar').first();
    if(await firstMonthButton.getAttribute('aria-pressed')!=='true')await firstMonthButton.click();
    await review.locator('#annual-month-detail .annual-month-row').first().waitFor();
    const lightMonthSurface=await review.evaluate(()=>({
     detail:getComputedStyle(document.querySelector('#annual-month-detail')).backgroundColor,
     events:getComputedStyle(document.querySelector('#annual-month-detail .annual-month-events')).backgroundColor,
     text:getComputedStyle(document.querySelector('#annual-month-detail .annual-month-row')).color,
     focusTarget:document.querySelector('#annual-month-detail .annual-month-event-title')?.getAttribute('aria-label')||'',
    }));
    assert.equal(lightMonthSurface.detail,'rgb(255, 255, 255)','light month detail list uses a white surface');
    assert.notEqual(lightMonthSurface.events,lightMonthSurface.detail,'light month detail nests a very light neutral list surface');
    assert.ok(lightMonthSurface.focusTarget,'month detail event titles keep their accessible names');
    const janEventRow=review.locator('#annual-month-detail .annual-month-row').first();
    const janTitleBox=await janEventRow.locator('[data-annual-month-event]').boundingBox();
    const janDateWidth=await janEventRow.locator('time').evaluate(node=>node.getBoundingClientRect().width);
    await review.locator('#annual-months button').nth(11).click();
    const decEventRow=review.locator('#annual-month-detail .annual-month-row').first();
    const decTitleBox=await decEventRow.locator('[data-annual-month-event]').boundingBox();
    const decDateWidth=await decEventRow.locator('time').evaluate(node=>node.getBoundingClientRect().width);
    assert.ok(Math.abs(janTitleBox.x-decTitleBox.x)<0.5,'short and long dates keep event titles at the same start');
    assert.ok(Math.abs(janDateWidth-decDateWidth)<0.5,'event date column keeps a uniform width');
    await review.locator('#annual-months button').nth(11).click();
    const restCategories=review.locator('#annual-detail .annual-bar-more');
    assert.ok(await restCategories.isVisible(),'categories beyond the top three keep a concise data list');
    assert.equal((await review.locator('#annual-detail .annual-side-module h4').first().textContent()).trim(),'类别排行','category ranking uses the concise heading');
    assert.equal(await restCategories.locator('.annual-bar-more-item').count(),12-mobileRank.items.length,'remaining categories include every category outside the top three');
    assert.doesNotMatch(await restCategories.textContent(),/其余/,'truncated categories drop the redundant lead-in');
    const eventsModuleText=await review.locator('#annual-detail .annual-side-module').first().textContent();
    const eventsAccessibleText=eventsModuleText+' '+mobileRank.rest.map(item=>item.aria).join(' ');
    assert.ok([...categoryLabels].every(label=>eventsAccessibleText.includes(label)),'all category names remain represented in visible labels or hints');
    const performance=review.locator('#annual-detail .annual-performance-panel');
    assert.ok(await performance.isVisible(),'events show an independent performance panel');
    assert.equal(await performance.locator('h4').textContent(),'演出活动');
    assert.deepEqual(await performance.locator('.annual-performance-item time').allTextContents(),['5月10日','6月10日','9月10日']);
    assert.deepEqual(await performance.locator('.annual-performance-title').allTextContents(),['话剧','脱口秀','演唱会']);
    assert.equal(await performance.locator('.annual-performance-meta').count(),0,'performance rows drop visible type and reason text');
    assert.deepEqual(await performance.locator('.annual-performance-title').evaluateAll(nodes=>nodes.map(node=>node.dataset.performanceCategory)),['话剧','脱口秀','现场音乐'],'performance categories use existing activity labels');
    assert.deepEqual(await performance.locator('.annual-performance-title use').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href'))),['#icon-activity-drama','#icon-activity-talk','#icon-activity-music'],'category icons distinguish performance kinds');
    assert.ok((await performance.locator('.annual-performance-title').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')))).every(label=>/5月10日|6月10日|9月10日/.test(label)&&/话剧|脱口秀|现场音乐/.test(label)&&/查看事件详情/.test(label)),'performance titles keep accessible date, category and action');
    const performanceSummary=performance.locator('.annual-performance-summary');
    assert.equal(await performanceSummary.locator('.annual-performance-stat').count(),3,'performance heading summarises every performed category');
    const performanceSummaryItems=await performanceSummary.locator('.annual-performance-stat').evaluateAll(nodes=>nodes.map(node=>({
      count:node.querySelector('b')?.textContent||'',
      icon:node.querySelector('use')?.getAttribute('href')||'',
      aria:node.getAttribute('aria-label')||'',
      title:node.getAttribute('title')||'',
    })));
    assert.ok(performanceSummaryItems.every(item=>/^\d+$/.test(item.count)&&item.icon.startsWith('#icon-activity-')&&/\d+次$/.test(item.aria)&&item.aria===item.title),'performance summary pairs type icons and counts with full labels');
    const performanceHeadBox=await performance.locator('.annual-side-head').boundingBox();
    const performanceSummaryBox=await performanceSummary.boundingBox();
    assert.ok(performanceHeadBox&&performanceSummaryBox&&performanceSummaryBox.x+performanceSummaryBox.width>=performanceHeadBox.x+performanceHeadBox.width-2,'performance summary sits at the right edge of the heading');
    const reviewNameStyles=await review.evaluate(()=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const deep=getComputedStyle(probe).color;
      probe.remove();
      const read=selector=>[...document.querySelectorAll(selector)].filter(node=>node.getClientRects().length).map(node=>{
        const style=getComputedStyle(node);
        return {color:style.color,weight:style.fontWeight,size:style.fontSize,text:node.textContent.trim()};
      });
      const event=getComputedStyle(document.querySelector('.event-row-title'));
      const titleNode=document.querySelector('.annual-performance-title');
      const title=titleNode?getComputedStyle(titleNode):null;
      return {
       deep,
       event:{color:event.color,weight:event.fontWeight,size:event.fontSize,lineHeight:event.lineHeight,family:event.fontFamily},
       performanceTitle:title?{color:title.color,weight:title.fontWeight,size:title.fontSize,lineHeight:title.lineHeight,family:title.fontFamily}:null,
       performance:read('.annual-performance-name'),memories:read('.annual-memory-name'),
      };
    });
    assert.ok(reviewNameStyles.performance.length>0&&reviewNameStyles.performance.every(item=>item.color===reviewNameStyles.event.color&&item.weight===reviewNameStyles.event.weight&&item.size===reviewNameStyles.event.size),'mobile performance names match the homepage event typography');
    assert.ok(reviewNameStyles.performanceTitle,'performance title button keeps computed typography');
    for(const key of ['color','weight','size','lineHeight','family'])
     assert.equal(reviewNameStyles.performanceTitle[key],reviewNameStyles.event[key],'performance title button matches the homepage event tab for '+key);
    assert.ok(reviewNameStyles.memories.every(item=>item.color===reviewNameStyles.deep&&item.weight==='400'),'review memory names use the deeper homepage colour with normal weight');
    const performanceTitle=performance.locator('.annual-performance-title').first();
    await performanceTitle.click();
    await review.waitForSelector('#event-detail-dialog[open]');
    assert.equal(await review.locator('#event-detail-title').textContent(),'话剧');
    await review.locator('#event-detail-close').click();
    await review.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    assert.ok(await performanceTitle.evaluate(node=>node===document.activeElement),'performance title regains focus after closing the event dialog');

    await review.locator('[data-annual-stat="days"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'day view reuses the shared monthly chart instead of a duplicate');
    assert.equal(await review.locator('#annual-detail .annual-week-bar').count(),0,'weekday bars are replaced by the full-year heatmap');
    assert.ok(await review.locator('#annual-detail .annual-year-heatmap').isVisible(),'day view shows the full-year heatmap');
    assert.ok(await review.locator('#annual-detail .annual-year-heatmap .annual-heatmap-cell:not(.is-blank)').count()>=366,'day view keeps every date of the leap year');
    assert.equal(await review.locator('#annual-detail .annual-year-heatmap [data-heat-date="2024-02-29"]').count(),1,'day view includes the leap day');
    assert.equal(await review.locator('#annual-months .annual-month-bar').count(),12,'shared monthly chart keeps twelve months on a narrow screen');

    await review.locator('[data-annual-stat="partners"]').click();
    await review.waitForSelector('#annual-partner-body [data-annual-partner]');
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'partner ranking drops the old bar chart');
    assert.ok(await review.locator('#annual-partner-body [data-annual-partner]').count()>=1,'partner ranking lists every partner row directly');
    const partnerTexts=await review.locator('#annual-partner-body [data-annual-partner]').evaluateAll(nodes=>nodes.map(node=>node.innerText.replace(/\s+/g,' ').trim()));
    assert.ok(partnerTexts.length>=1&&partnerTexts.every(text=>/^\S+ \d+$/.test(text)&&!text.includes('同行')),'partner capsules keep a single name and count line');

    await review.locator('[data-annual-stat="places"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'places keep no chart on a narrow screen');
    assert.equal(await review.locator('#annual-detail .annual-detail-row').count(),0,'places no longer repeat the annual top rows');
    const topPlaceStyle=await review.locator('#annual-top-places .annual-row .annual-name').first().evaluate(node=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const deep=getComputedStyle(probe).color;
      probe.remove();
      const style=getComputedStyle(node);
      return {color:style.color,weight:style.fontWeight,deep};
    });
    assert.equal(topPlaceStyle.weight,'400','top-place ranking uses normal text weight');
    assert.equal(topPlaceStyle.color,topPlaceStyle.deep,'top-place names use the deeper homepage name colour');
    const topPlaceMarks=await review.locator('#annual-top-places .annual-row').evaluateAll(nodes=>nodes.map(node=>{
      const medal=node.querySelector('.annual-rank-medal'),number=node.querySelector('.annual-rank-number');
      return {
        rank:Number(node.dataset.annualPlace)+1,
        medal:medal?.getAttribute('data-annual-medal')||'',
        medalText:medal?.textContent.trim()||'',
        number:number?.getAttribute('data-annual-rank')||'',
        numberText:number?.textContent.trim()||'',
        before:getComputedStyle(node,'::before').content,
        after:getComputedStyle(node,'::after').content,
      };
    }));
    assert.ok(topPlaceMarks.length>=1,'places list ranks its top places');
    const medalRanks=topPlaceMarks.slice(0,3).map(item=>item.medal);
    assert.deepEqual(medalRanks,medalRanks.map((_,index)=>String(index+1)),'top three places show gold, silver and bronze medals');
    assert.deepEqual(topPlaceMarks.slice(0,3).map(item=>item.medalText),medalRanks,'medals carry their rank digits');
    assert.ok(topPlaceMarks.slice(3,5).every((item,index)=>item.number===String(index+4)&&item.numberText===String(index+4)),'ranks four and five use rank number markers');
    assert.ok(topPlaceMarks.every(item=>item.before==='none'&&item.after==='none'),'top-place rows drop percentage bars');
    const firstRecord=review.locator('#annual-detail .annual-first-places');
    assert.ok(await firstRecord.isVisible(),'places show the first-record list inline');
    assert.match((await review.locator('#annual-detail #annual-new').textContent()).replace(/\s+/g,' ').trim(),/^首次记录 · \d+个$/,'first-record heading keeps its count');
    assert.ok(await firstRecord.locator('[data-annual-new-place]').count()>0,'first-record list keeps place rows');
    const compactFirstList=await firstRecord.locator('.places-list').evaluate(node=>({
     rows:node.querySelectorAll('.places-item').length,client:node.clientHeight,scroll:node.scrollHeight,
    }));
    assert.ok(compactFirstList.rows<5&&compactFirstList.client<205&&compactFirstList.scroll<=compactFirstList.client+1,'small first-record lists size to their rows without empty viewport space');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>getComputedStyle(node).fontWeight),'400','first-record place names use normal body weight');
    assert.equal(await firstRecord.locator('.places-text b').first().evaluate(node=>{
      const probe=document.createElement('span');
      probe.style.color='var(--deep)';
      document.body.append(probe);
      const deep=getComputedStyle(probe).color;
      probe.remove();
      return getComputedStyle(node).color===deep;
    }),true,'first-record place names use the deeper homepage colour');
    assert.equal(await firstRecord.locator('.place-meta').count(),0,'first-record rows keep only place names');
    assert.equal(await firstRecord.evaluate(node=>Boolean(node.closest('.annual-module'))),false,'first-record list has one frame without nesting');
    assert.equal(await review.locator('#annual-revisits').count(),0);
    const readFirstRecordSpacing=()=>review.evaluate(()=>{
     const read=node=>{
      const style=getComputedStyle(node);
      return {
       padding:['paddingTop','paddingRight','paddingBottom','paddingLeft'].map(key=>style[key]).join(' '),
       margin:['marginTop','marginRight','marginBottom','marginLeft'].map(key=>style[key]).join(' '),
       border:['borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'].map(key=>style[key]).join(' '),
       radius:style.borderTopLeftRadius,
      };
     };
     const first=document.querySelector('.annual-first-places');
     const reference=[...document.querySelectorAll('#annual-detail .annual-module, #annual-footprint .annual-module, .annual-module')]
      .find(node=>node!==first&&node.getClientRects().length);
     return {first:read(first),reference:reference?read(reference):null};
    });
    const mobileFirstSpacing=await readFirstRecordSpacing();
    assert.ok(mobileFirstSpacing.reference,'first-record spacing has a visible module reference');
    for(const key of ['padding','margin','border','radius'])
     assert.equal(mobileFirstSpacing.first[key],mobileFirstSpacing.reference[key],'mobile first-record module matches other modules for '+key+' spacing');
    assert.equal(await review.locator('[data-annual-map-panel="global"]').count(),0,'pure domestic year keeps no empty global footprint card');
    assert.equal(await review.locator('#annual-global-map').count(),0);
    const mapCards=await review.locator('#annual-maps .annual-map-panel').evaluateAll(nodes=>nodes.map(node=>({
     panel:node.dataset.annualMapPanel, visible:node.checkVisibility(),
     border:parseFloat(getComputedStyle(node).borderTopWidth), client:node.clientWidth, scroll:node.scrollWidth,
    })));
    assert.deepEqual(mapCards.map(card=>card.panel),['china','shanghai'],'places show national and shanghai maps as two cards');
    assert.ok(mapCards.every(card=>card.visible&&card.border>0&&card.scroll<=card.client+1),'both map cards stay visible framed boxes');
    const chinaToggle=review.locator('[data-annual-map-panel="china"] .annual-module-toggle');
    assert.equal(await chinaToggle.count(),1,'national footprint module exposes a collapse toggle');
    await chinaToggle.click();
    await review.waitForFunction(()=>{
     const panel=document.querySelector('[data-annual-map-panel="china"]');
     return panel?.querySelector('.annual-module-toggle')?.getAttribute('aria-expanded')==='false'&&panel.querySelector('.annual-module-body')?.hidden===true;
    });
    const collapsedLegend=await review.evaluate(()=>{
     const panel=document.querySelector('[data-annual-map-panel="china"]');
     const head=panel.querySelector('.annual-map-head');
     const legend=panel.querySelector('.annual-map-key');
     const panelBox=panel.getBoundingClientRect(),legendBox=legend?.getBoundingClientRect();
     return {
      inHead:Boolean(legend&&head?.contains(legend)),
      visible:Boolean(legend&&legend.checkVisibility()&&legendBox.width>0&&legendBox.height>0),
      text:legend?.textContent.trim()||'',
      inside:Boolean(legendBox&&legendBox.left>=panelBox.left-1&&legendBox.right<=panelBox.right+1&&legendBox.top>=panelBox.top-1&&legendBox.bottom<=panelBox.bottom+1),
      bodyHidden:panel.querySelector('.annual-module-body')?.hidden,
     };
    });
    assert.ok(collapsedLegend.bodyHidden,'collapsed national map hides the map body');
    assert.ok(collapsedLegend.inHead&&collapsedLegend.visible&&collapsedLegend.inside,'collapsed national map keeps its legend visible inside the module header');
    assert.match(collapsedLegend.text,/到访/,'collapsed legend keeps its visit label');
    await chinaToggle.click();
    await review.waitForFunction(()=>{
     const panel=document.querySelector('[data-annual-map-panel="china"]');
     return panel?.querySelector('.annual-module-toggle')?.getAttribute('aria-expanded')==='true'&&panel.querySelector('.annual-module-body')?.hidden===false;
    });
    assert.ok(await review.locator('[data-annual-map-panel="china"] .annual-map-key').isVisible(),'expanding the national map keeps the legend visible');
    const nationalCanvas=review.locator('#annual-map');
    const nationalCheck=await nationalCanvas.evaluate(node=>{
     const rect=node.getBoundingClientRect();
     const info=node._annualInfo||node._footprintInfo;
     const labels=(info?.labels||[]).map(label=>({name:label.name,secondLine:label.secondLine,box:label.box}));
     const overlaps=labels.some((a,index)=>labels.slice(index+1).some(b=>
      a.box.left<b.box.right&&a.box.right>b.box.left&&a.box.top<b.box.bottom&&a.box.bottom>b.box.top));
     return {
      cssWidth:rect.width,cssHeight:rect.height,width:node.width,height:node.height,
      logicalWidth:node._logicalWidth,logicalHeight:node._logicalHeight,
      labels,overlaps,
      inside:labels.every(({box})=>box.left>=0&&box.top>=0&&box.right<=info.width&&box.bottom<=info.height),
     };
    });
    assert.ok(Math.abs(nationalCheck.cssWidth-nationalCheck.cssHeight)<1,'national map frame stays 1:1');
    assert.equal(nationalCheck.width,nationalCheck.height,'national canvas backing stays square');
    assert.equal(nationalCheck.logicalWidth,nationalCheck.logicalHeight,'national map projection uses a square logical frame');
    assert.ok(nationalCheck.labels.some(label=>label.name==='嘉兴'&&label.secondLine==='1–12月 · 12天'),'national map keeps PNG city months and days');
    assert.ok(nationalCheck.labels.every(label=>label.secondLine&&/[月天]/.test(label.secondLine)),'national map adds month and day labels without fabricating missing data');
    assert.ok(nationalCheck.inside&&!nationalCheck.overlaps,'national map labels stay inside the frame without overlapping');
    const nationalTooltip=await nationalCanvas.evaluate(node=>{
     const marker=node._annualInfo?.markers?.find(item=>item.name==='嘉兴');
     if(!marker)return {visible:false,text:''};
     const rect=node.getBoundingClientRect();
     const x=rect.left+(node.clientLeft||0)+marker.x*node.clientWidth/(node._logicalWidth||node.width);
     const y=rect.top+(node.clientTop||0)+marker.y*node.clientHeight/(node._logicalHeight||node.height);
     node.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,pointerType:'mouse',bubbles:true}));
     const tip=document.querySelector('#annual-map-tooltip');
     const result={visible:Boolean(tip&&!tip.hidden),text:tip?.textContent||''};
     node.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse',bubbles:true}));
     return result;
    });
    assert.ok(nationalTooltip.visible&&/嘉兴/.test(nationalTooltip.text)&&/月/.test(nationalTooltip.text),'national tooltip hit-tests the resized projection');
    const shanghaiPanel=review.locator('[data-annual-map-panel="shanghai"]');
    const shanghaiSwitch=shanghaiPanel.locator('.annual-map-switch');
    assert.equal(await review.locator('.annual-map-switch').count(),1,'only Shanghai carries the citywide/core switch');
    assert.deepEqual(await shanghaiSwitch.locator('button').allTextContents(),['全市','核心']);
    assert.deepEqual(
     await shanghaiSwitch.locator('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-pressed'))),
     ['true','false'],
     'Shanghai starts on citywide',
    );
    const shanghaiCanvas=shanghaiPanel.locator('#annual-shanghai-map');
    assert.equal(await shanghaiPanel.locator('canvas').count(),1,'Shanghai renders a single canvas without a placeholder');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'city');
    assert.equal(await shanghaiCanvas.evaluate(node=>node.width===node.height&&node.width>=552),true,'citywide map stays square with high-DPI backing');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['崇明','聚合'],'city view keeps only Chongming and aggregate');
    assert.equal(await shanghaiPanel.locator('#annual-include-chongming').isChecked(),true);
    assert.equal(await shanghaiPanel.locator('#annual-inner-ring').count(),0,'city view drops the ineffective inner-ring option');
    const cityToggleBoxes=await shanghaiPanel.locator('.annual-map-toggle').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {text:node.textContent.trim(),left:box.left,right:box.right};
    }));
    assert.ok(cityToggleBoxes[0].left<cityToggleBoxes[1].left,'Chongming sits left and aggregate sits right in the city view');
    await shanghaiSwitch.locator('[data-shanghai-map-view="center"]').tap();
    assert.deepEqual(
     await shanghaiSwitch.locator('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-pressed'))),
     ['false','true'],
     'touch switches Shanghai to the core view',
    );
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center');
    assert.equal(await shanghaiPanel.locator('canvas').count(),1,'switching keeps a single valid Shanghai map');
    assert.equal(await shanghaiCanvas.evaluate(node=>node.width===node.height),true,'core map keeps the square inner-ring frame');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['内环','聚合'],'core view swaps inner-ring into the left slot and keeps aggregate on the right');
    assert.equal(await shanghaiPanel.locator('#annual-include-chongming').count(),0);
    const centerToggleBoxes=await shanghaiPanel.locator('.annual-map-toggle').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {text:node.textContent.trim(),left:box.left,right:box.right};
    }));
    assert.ok(Math.abs(centerToggleBoxes[0].left-cityToggleBoxes[0].left)<1,'inner-ring occupies Chongming\'s left slot in the core view');
    assert.ok(centerToggleBoxes[0].left<centerToggleBoxes[1].left,'inner-ring sits left and aggregate sits right in the core view');
    const coreBeforeToggle=await shanghaiCanvas.evaluate(node=>({png:node.toDataURL(),markers:node._annualMarkers?.length||0}));
    await shanghaiPanel.locator('#annual-inner-ring').click();
    const coreAfterToggle=await shanghaiCanvas.evaluate(node=>({png:node.toDataURL(),markers:node._annualMarkers?.length||0}));
    assert.notEqual(coreAfterToggle.png,coreBeforeToggle.png,'inner-ring option redraws the core map');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center','inner-ring toggle keeps the core view');
    assert.equal(coreAfterToggle.markers,coreBeforeToggle.markers,'inner-ring toggle keeps core markers in sync');
    await shanghaiSwitch.locator('[data-shanghai-map-view="center"]').focus();
    await review.keyboard.press('ArrowLeft');
    assert.deepEqual(
     await shanghaiSwitch.locator('button').evaluateAll(nodes=>nodes.map(node=>[node.textContent,node.getAttribute('aria-pressed'),node===document.activeElement])),
     [['全市','true',true],['核心','false',false]],
     'keyboard arrows switch back to citywide and keep focus on the control',
    );
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'city');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['崇明','聚合']);
    assert.equal(await shanghaiPanel.locator('#annual-include-chongming').isChecked(),true,'returning to citywide restores its option state');
    assert.equal(await shanghaiPanel.locator('#annual-inner-ring').count(),0,'returning to citywide drops the core-only inner-ring option');
    await shanghaiSwitch.locator('[data-shanghai-map-view="center"]').click();
    assert.equal(await shanghaiPanel.locator('#annual-inner-ring').isChecked(),true,'returning to core keeps its inner-ring state');
    await review.locator('#annual-aggregate-shanghai').click();
    assert.equal(await shanghaiPanel.locator('canvas').count(),1,'map redraw keeps exactly one Shanghai canvas');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center','map redraw preserves the selected Shanghai view');
    await review.locator('#annual-aggregate-shanghai').click();
    await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const panel=dialog.querySelector('.annual-map-panel[data-annual-map-panel="china"]');
     if(panel){
      const dialogRect=dialog.getBoundingClientRect();
      const header=dialog.querySelector('.report-page-heading')?.getBoundingClientRect();
      const stats=dialog.querySelector('.annual-stats')?.getBoundingClientRect();
      const reference=Math.max(header?.bottom??dialogRect.top,stats?.bottom??dialogRect.top)-dialogRect.top-10;
      const top=panel.getBoundingClientRect().top-dialogRect.top+dialog.scrollTop;
      dialog.scrollTop=Math.max(0,top-reference);
     }
    });
    const readPersisted=()=>review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const detail=dialog.querySelector('#annual-detail');
     const anchor=dialog.querySelector('.annual-map-panel[data-annual-map-panel="china"]');
     return {
      year:dialog.dataset.year,
      metric:detail?.dataset.metric||'',
      pressed:dialog.querySelector('[data-annual-stat="places"]')?.getAttribute('aria-pressed')||'',
      scrollTop:dialog.scrollTop,
      anchorTop:anchor?anchor.getBoundingClientRect().top-dialog.getBoundingClientRect().top:null,
      hasMap:Boolean(dialog.querySelector('#annual-map')),
     };
    });
    const persistedBefore=await readPersisted();
    assert.ok(persistedBefore.scrollTop>0,'scrolled places page starts below the top');
    await review.locator('#annual-aggregate-shanghai').evaluate(node=>node.click());
    const scrollAfterRedraw=await review.evaluate(()=>document.querySelector('#annual-review').scrollTop);
    assert.ok(Math.abs(scrollAfterRedraw-persistedBefore.scrollTop)<1,'map redraw keeps the review scroll position');
    await review.locator('#annual-aggregate-shanghai').evaluate(node=>node.click());
    await review.locator('#annual-prev').click();
    await review.waitForFunction(()=>document.querySelector('#annual-review').dataset.year==='2022');
    const persistedPrev=await readPersisted();
    assert.equal(persistedPrev.metric,'places','year button keeps the places detail');
    assert.equal(persistedPrev.pressed,'true','year button keeps the places tab selected');
    assert.ok(persistedPrev.scrollTop>0,'year button keeps the scroll position');
    assert.ok(persistedPrev.hasMap,'maps stay ready after switching year');
    if(persistedBefore.anchorTop!=null&&persistedPrev.anchorTop!=null)
     assert.ok(Math.abs(persistedBefore.anchorTop-persistedPrev.anchorTop)<5,'switching year keeps the map module offset');
    await review.locator('#annual-year-select').selectOption('2024');
    await review.waitForFunction(()=>document.querySelector('#annual-review').dataset.year==='2024');
    const persistedBack=await readPersisted();
    assert.equal(persistedBack.metric,'places','selecting a year keeps the places detail');
    assert.equal(persistedBack.pressed,'true','selecting a year keeps the places tab selected');
    assert.ok(persistedBack.scrollTop>0,'selecting a year keeps the scroll position');
    if(persistedBefore.anchorTop!=null&&persistedBack.anchorTop!=null)
     assert.ok(Math.abs(persistedBefore.anchorTop-persistedBack.anchorTop)<5,'switching back keeps the map module offset');
    assert.equal(await shanghaiCanvas.getAttribute('data-view'),'center','switching year keeps the selected Shanghai view');
    assert.deepEqual(await shanghaiPanel.locator('.annual-map-toggle').allTextContents(),['内环','聚合'],'core view stays scoped after switching year');
    await shanghaiSwitch.locator('[data-shanghai-map-view="city"]').evaluate(node=>node.click());
    await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const panel=dialog.querySelector('[data-annual-map-panel="shanghai"]');
     const dialogRect=dialog.getBoundingClientRect();
     const header=dialog.querySelector('.report-page-heading')?.getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats')?.getBoundingClientRect();
     const reference=Math.max(header?.bottom??dialogRect.top,stats?.bottom??dialogRect.top)-dialogRect.top-10;
     const top=panel.getBoundingClientRect().top-dialogRect.top+dialog.scrollTop;
     dialog.scrollTop=Math.max(0,top-reference);
    });
    const scrollState=()=>review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const panel=dialog.querySelector('[data-annual-map-panel="shanghai"]');
     return {scrollTop:dialog.scrollTop,anchorTop:panel.getBoundingClientRect().top-dialog.getBoundingClientRect().top};
    });
    const beforeChongming=await scrollState();
    assert.ok(beforeChongming.scrollTop>0,'Shanghai panel starts scrolled into view');
    await review.locator('#annual-include-chongming').evaluate(node=>node.click());
    const afterChongming=await scrollState();
    assert.ok(Math.abs(afterChongming.scrollTop-beforeChongming.scrollTop)<2,'Chongming redraw keeps the review scroll position');
    if(beforeChongming.anchorTop!=null&&afterChongming.anchorTop!=null)
     assert.ok(Math.abs(beforeChongming.anchorTop-afterChongming.anchorTop)<5,'Chongming redraw keeps the Shanghai panel offset');
    await review.locator('#annual-include-chongming').evaluate(node=>node.click());

    await review.locator('#annual-export').click();
    const mobilePreview=review.locator('#report-preview-image');
    await mobilePreview.locator('canvas').waitFor({timeout:20000});
    const box=await mobilePreview.boundingBox();
    for(const [side,label] of [[0.8,'全国足迹'],[0.2,'数据洞察']]){
     await review.touchscreen.tap(box.x+box.width*side,box.y+box.height/2);
     await previewReady(review,1080,1080,label);
    }
    const touchSession=await review.context().newCDPSession(review);
    const touch=(type,x)=>touchSession.send('Input.dispatchTouchEvent',{
     type,touchPoints:x?[{x:box.x+box.width*x,y:box.y+box.height/2}]:[],
    });
    await touch('touchStart',0.85);
    for(const x of [0.75,0.6,0.45,0.3,0.15])await touch('touchMove',x);
    await touch('touchEnd');
    await previewReady(review,1080,1080,'全国足迹');
    await review.touchscreen.tap(box.x+box.width*0.8,box.y+box.height/2);
    await previewReady(review,1080,1080,'上海足迹');
    await touchSession.detach();
    await review.evaluate(()=>history.back());
    await review.waitForSelector('#report-preview-dialog[open]',{state:'detached'});
    assert.equal(await review.evaluate(()=>document.activeElement.id),'annual-export');
    assert.equal(await review.locator('.annual-stat').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    await review.setViewportSize({width:1280,height:900});
    await review.waitForFunction(()=>{
     const canvas=document.querySelector('#annual-map');
     if(!canvas||!canvas._annualInfo)return false;
     const box=canvas.getBoundingClientRect();
     return box.width>0&&Math.abs(box.width-box.height)<1&&Math.abs(canvas.width-canvas.height)<1;
    },null,{timeout:10000});
    const desktopNational=await review.locator('#annual-map').evaluate(node=>{
     const rect=node.getBoundingClientRect();
     return {
      cssWidth:rect.width,cssHeight:rect.height,width:node.width,height:node.height,
      labels:node._annualInfo?.labels?.map(label=>({name:label.name,secondLine:label.secondLine}))||[],
     };
    });
    assert.ok(Math.abs(desktopNational.cssWidth-desktopNational.cssHeight)<1,'desktop national map stays 1:1');
    assert.equal(desktopNational.width,desktopNational.height,'desktop national canvas backing stays square');
    assert.ok(desktopNational.cssWidth>nationalCheck.cssWidth,'desktop national map grows with its container');
    assert.ok(desktopNational.labels.some(label=>label.name==='嘉兴'&&label.secondLine==='1–12月 · 12天'),'desktop national map keeps month/day labels after resize');
    const desktopHeaderCheck=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const select=document.querySelector('#annual-year-select').getBoundingClientRect();
     return {headerCenter:(header.left+header.right)/2, selectCenter:(select.left+select.right)/2, closeDisplay:getComputedStyle(document.querySelector('#annual-close')).display};
    });
    assert.ok(Math.abs(desktopHeaderCheck.headerCenter-desktopHeaderCheck.selectCenter)<1.5,'desktop year selector is centered in the title bar');
    assert.notEqual(desktopHeaderCheck.closeDisplay,'none','desktop review keeps the close button');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=320;});
    const stickyDesktop=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats').getBoundingClientRect();
     const headerZ=Number(getComputedStyle(dialog.querySelector('.annual-head')).zIndex)||Number(getComputedStyle(dialog.querySelector('.report-page-heading')).zIndex)||0;
     return {scrollTop:dialog.scrollTop, headerBottom:header.bottom, statsTop:stats.top, headerZ, statsZ:Number(getComputedStyle(dialog.querySelector('.annual-stats')).zIndex)};
    });
    assert.ok(stickyDesktop.scrollTop>0,'desktop review scrolls inside the dialog');
    assert.ok(Math.abs(stickyDesktop.statsTop-stickyDesktop.headerBottom)<2,'four tabs stick under the desktop title bar');
    assert.ok(stickyDesktop.statsZ<stickyDesktop.headerZ,'desktop sticky tabs stay below the header');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=0;});
    const desktopFirstSpacing=await readFirstRecordSpacing();
    assert.ok(desktopFirstSpacing.reference,'desktop first-record spacing has a visible module reference');
    for(const key of ['padding','margin','border','radius'])
     assert.equal(desktopFirstSpacing.first[key],desktopFirstSpacing.reference[key],'desktop first-record module matches other modules for '+key+' spacing');
    await review.locator('[data-annual-stat="events"]').click();
    const wideRank=await assertCategoryRank(12,'wide desktop');
    assert.equal(new Set(wideRank.items.map(item=>item.name)).size,wideRank.items.length,'wide category rows are distinct');
    // Wide desktop preview shows all three annual cards side by side and
    // downloads the active card rather than a fixed/default layout.
    await review.locator('#annual-export').click();
    await review.waitForSelector('#report-preview-dialog.annual-grid #report-preview-image .annual-slide-card',{timeout:20000});
    const slideCards=review.locator('#report-preview-image .annual-slide-card');
    assert.equal(await slideCards.count(),3,'wide preview renders all three annual cards together');
    const slideBoxes=await slideCards.evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {left:box.left,right:box.right,width:box.width};
    }));
    assert.ok(slideBoxes.every(box=>box.width>=300),'each side-by-side card keeps a readable width');
    assert.ok(slideBoxes.every((box,index)=>index===0||box.left>=slideBoxes[index-1].right-1),'cards sit side by side without overlap');
    await slideCards.nth(1).click();
    await review.waitForFunction(()=>document.querySelectorAll('#report-preview-image .annual-slide-card')[1]?.getAttribute('aria-pressed')==='true');
     assert.equal(await review.locator('#report-preview-position').textContent(),'全国足迹 2/3');
    await slideCards.nth(1).press('ArrowRight');
    assert.equal(await slideCards.nth(2).getAttribute('aria-pressed'),'true');
    await review.keyboard.press('ArrowLeft');
    assert.equal(await slideCards.nth(1).getAttribute('aria-pressed'),'true');
    const previewDownload=review.waitForEvent('download');
    await review.locator('#report-preview-save').click();
    assert.match((await previewDownload).suggestedFilename(),/-全国足迹\.png$/,'download follows the selected national slide');
    await review.locator('#report-preview-close').click();

    await review.setViewportSize({width:320,height:700});
    const narrowHeaderCheck=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const select=document.querySelector('#annual-year-select').getBoundingClientRect();
     const display=document.querySelector('#annual-title-display');
     return {headerCenter:(header.left+header.right)/2, selectCenter:(select.left+select.right)/2, closeDisplay:getComputedStyle(document.querySelector('#annual-close')).display, selectOpacity:getComputedStyle(document.querySelector('#annual-year-select')).opacity, displayText:display.textContent};
    });
    assert.ok(Math.abs(narrowHeaderCheck.headerCenter-narrowHeaderCheck.selectCenter)<1.5,'320px year selector stays centered in the title bar');
    assert.equal(narrowHeaderCheck.closeDisplay,'none','320px review hides the close button');
    assert.equal(narrowHeaderCheck.selectOpacity,'0','320px title hides the native select appearance');
    assert.match(narrowHeaderCheck.displayText,/年度回顾/,'320px static year title stays readable');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await overview.isVisible());
    assert.ok(await overview.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'overview fits at 320px');
    assert.ok(await review.locator('#annual-overview .annual-memory-panel').isVisible(),'overview memories return with the overview');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=220;});
    const stickyNarrow=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const header=dialog.querySelector('.report-page-heading').getBoundingClientRect();
     const stats=dialog.querySelector('.annual-stats').getBoundingClientRect();
     return {scrollTop:dialog.scrollTop, headerBottom:header.bottom, statsTop:stats.top, headerZ:Number(getComputedStyle(dialog.querySelector('.report-page-heading')).zIndex), statsZ:Number(getComputedStyle(dialog.querySelector('.annual-stats')).zIndex)};
    });
    assert.ok(stickyNarrow.scrollTop>0,'320px review scrolls inside the dialog');
    assert.ok(Math.abs(stickyNarrow.statsTop-stickyNarrow.headerBottom)<2,'320px tabs stick under the title bar');
    assert.ok(stickyNarrow.statsZ<stickyNarrow.headerZ,'320px sticky tabs stay below the header');
    await review.evaluate(()=>{document.querySelector('#annual-review').scrollTop=0;});
    await review.locator('[data-annual-stat="days"]').click();
    assert.equal(await review.locator('#annual-detail .annual-bars').count(),0,'the narrowest day view reuses the shared monthly chart');
    const narrowYearHeat=review.locator('#annual-detail .annual-year-heatmap');
    assert.ok(await narrowYearHeat.isVisible(),'320px day view keeps the full-year heatmap');
    assert.ok(await narrowYearHeat.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'full-year heatmap fits at 320px');
    assert.ok(await narrowYearHeat.locator('.annual-heatmap-cell:not(.is-blank)').count()>=366,'320px year heatmap keeps every date');
    assert.equal(await narrowYearHeat.locator('.annual-heatmap-table').count(),0,'320px year heatmap stays compact without month tables');
    assert.ok(await narrowYearHeat.evaluate(node=>node.getBoundingClientRect().height)<320,'320px year heatmap stays compact');
    const narrowWeeks=await narrowYearHeat.locator('.annual-year-week-number').evaluateAll(nodes=>nodes.map(node=>{
     const rect=node.getBoundingClientRect();
     return {text:node.textContent,visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top};
    }));
    assert.equal(narrowWeeks.length,53,'320px keeps all actual week columns');
    assert.ok(narrowWeeks.filter(week=>week.visible).length<53,'320px shows week labels every other column');
    assert.equal(narrowWeeks[0].visible&&narrowWeeks[narrowWeeks.length-1].visible,true,'first and last week labels stay readable at 320px');
    const visibleNarrowWeeks=narrowWeeks.filter(week=>week.visible);
    for(let index=1;index<visibleNarrowWeeks.length;index++){
     if(Math.abs(visibleNarrowWeeks[index].top-visibleNarrowWeeks[index-1].top)<2)
      assert.ok(visibleNarrowWeeks[index].left>=visibleNarrowWeeks[index-1].right-1,'320px visible week labels do not overlap');
    }
    const narrowMonthCenters=await narrowYearHeat.evaluate(panel=>{
     return [...panel.querySelectorAll('.annual-year-band')].flatMap(band=>{
      const bandBox=band.getBoundingClientRect();
      const cells=[...band.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
      return [...band.querySelectorAll('.annual-year-month')].map(label=>{
       const text=label.textContent.trim();
       const month=Number(text.match(/(\d+)月$/)?.[1]||0);
       const monthCells=cells.filter(cell=>Number(cell.dataset.heatDate.slice(5,7))===month);
       const left=Math.min(...monthCells.map(cell=>cell.getBoundingClientRect().left));
       const right=Math.max(...monthCells.map(cell=>cell.getBoundingClientRect().right));
       const rect=label.getBoundingClientRect();
       return {
        text,center:(rect.left+rect.right)/2,expected:(left+right)/2,left:rect.left,right:rect.right,top:rect.top,
        within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1,
       };
      });
     });
    });
    assert.equal(narrowMonthCenters.length,12,'320px keeps twelve month labels');
    assert.ok(narrowMonthCenters.every(item=>Math.abs(item.center-item.expected)<1.5&&item.within),'320px month labels center over actual spans');
    for(let index=1;index<narrowMonthCenters.length;index++){
     if(Math.abs(narrowMonthCenters[index].top-narrowMonthCenters[index-1].top)<2)
      assert.ok(narrowMonthCenters[index].left>=narrowMonthCenters[index-1].right-1,'320px month labels do not overlap');
    }
    assert.equal((await review.locator('#annual-month-title').textContent()).trim(),'月度分布','320px monthly title stays unified');
    const months=review.locator('#annual-months');
    assert.deepEqual(await months.locator('button strong').allTextContents(),Array(12).fill('1'),'one active day in each synthetic month');
    assert.ok(await months.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'all twelve months fit at 320px');
    await months.locator('button').first().click();
    assert.ok(await review.locator('#annual-month-detail .annual-heatmap-panel').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'calendar fits at 320px');
    assert.equal(await review.locator('#annual-detail .annual-week-bar').count(),0,'weekday bars stay removed at 320px');
    await review.locator('[data-annual-stat="events"]').click();
    const detailModules=await review.locator('#annual-detail .annual-module').evaluateAll(nodes=>nodes.map(node=>{
     const box=node.getBoundingClientRect();
     return {id:node.id, visible:node.checkVisibility(), border:parseFloat(getComputedStyle(node).borderTopWidth), width:box.width, client:node.clientWidth, scroll:node.scrollWidth};
    }));
    assert.equal(detailModules.length,3,'320px events view frames monthly distribution, ranking and performance separately');
    assert.equal(detailModules[0].id,'annual-summary','320px frames the monthly distribution');
    assert.ok(detailModules.every(module=>module.visible&&module.border>0&&module.width>0&&module.scroll<=module.client+1),'framed detail modules fit at 320px');
    const compactDetail=await review.locator('#annual-detail .annual-detail-body').evaluate(body=>{
     const columns=getComputedStyle(body).gridTemplateColumns;
     return {tracks:columns==='none'?1:columns.trim().split(/\s+/).length, overflow:body.scrollWidth>body.clientWidth+1};
    });
    assert.equal(compactDetail.tracks,1,'320px detail cards fall back to a single column');
    assert.equal(compactDetail.overflow,false,'320px detail cards do not overflow horizontally');
    const narrowRank=await assertCategoryRank(12,'320px');
    assert.equal(narrowRank.items.length,3,'320px keeps ranks one to three featured categories');
    const narrowRest=review.locator('#annual-detail .annual-bar-more');
    assert.doesNotMatch(await narrowRest.textContent(),/其余/,'320px drops the remaining-category lead-in');
    const narrowRestItems=await narrowRest.locator('.annual-bar-more-item').evaluateAll(nodes=>nodes.map(node=>({
     text:node.innerText.trim(),
     title:node.getAttribute('title')||'',
     icon:Boolean(node.querySelector('use')),
     rank:Number(node.dataset.categoryRank),
    })));
    assert.equal(narrowRestItems.length,12-narrowRank.items.length,'320px keeps the remaining category data compact');
    assert.ok(narrowRestItems.every(item=>item.text===item.title.match(/\d+$/)?.[0]&&item.icon),'320px compact categories show only the icon and count');
    assert.deepEqual(narrowRestItems.map(item=>item.rank),Array.from({length:9},(_,index)=>index+4),'320px keeps ranks four to twelve in original order');
    assert.ok(await review.locator('#annual-detail .annual-performance-panel').isVisible(),'320px keeps the performance panel');
    assert.equal(await review.locator('#annual-detail .annual-detail-head, #annual-detail .annual-detail-change').count(),0,'320px drops visible detail heading and year-over-year note');
    assert.equal(await review.locator('#annual-detail').getAttribute('aria-labelledby'),'annual-detail-title','320px keeps the accessible detail name');
    assert.equal(await review.locator('#annual-detail-title').textContent(),'事件详情');
    assert.equal(await review.locator('#annual-detail-unit').textContent(),'单位：件');
    assert.ok(await review.locator('#annual-detail-unit').evaluate(node=>node.classList.contains('sr-only')),'320px keeps the unit hint screen-reader only');
    assert.equal(await review.locator('#annual-detail').evaluate(node=>/比(?:上年|上年同期)(?:多|少)|与上年(?:同期)?持平/.test(node.innerText)),false,'320px keeps no year-over-year copy');
    assert.ok(await review.locator('#annual-detail .annual-category-item').first().evaluate(node=>node.matches('button')&&parseFloat(getComputedStyle(node).borderTopWidth)>0),'category entries are framed button capsules');
    await review.locator('[data-annual-stat="events"]').click();
    assert.ok(await overview.isVisible());
    assert.ok(await overview.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'overview cards fit at 320px');
    assert.ok(await review.locator('#annual-overview-table').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'monthly overview table fits at 320px');
    await review.emulateMedia({colorScheme:'dark'});
    await review.waitForFunction(()=>document.body.dataset.colorMode==='night',null,{timeout:5000});
    const darkOverview=await review.evaluate(()=>{
     const dialog=document.querySelector('#annual-review');
     const value=document.querySelector('.annual-overview-num.is-peak .annual-overview-value');
     const bar=document.querySelector('.annual-overview-bar');
     const rgb=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number);
     const dialogBg=rgb(getComputedStyle(dialog).backgroundColor);
     const valueInk=rgb(getComputedStyle(value).color);
     const barBg=getComputedStyle(bar).backgroundColor;
     return {darkBg:dialogBg.reduce((a,b)=>a+b,0)<160, lightInk:valueInk.reduce((a,b)=>a+b,0)>420, barVisible:barBg!=='rgba(0, 0, 0, 0)'&&barBg!=='transparent'};
    });
    assert.ok(darkOverview.darkBg&&darkOverview.lightInk&&darkOverview.barVisible,'dark overview keeps canvas, numbers and bars readable');
    const darkMetrics=await review.evaluate(()=>{
     const resolve=value=>{
      const probe=document.createElement('span');
      probe.style.color=value;
      document.body.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
     };
     const rgb=color=>(color.match(/\d+(?:\.\d+)?/g)||[]).slice(0,3).map(Number);
     const luminance=color=>{
      const [r,g,b]=rgb(color).map(value=>{
       const channel=value/255;
       return channel<=0.03928?channel/12.92:((channel+0.055)/1.055)**2.4;
      });
      return 0.2126*r+0.7152*g+0.0722*b;
     };
     const contrast=(a,b)=>{
      const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
      return (values[0]+0.05)/(values[1]+0.05);
     };
     const surface=resolve('var(--surface, #161b18)');
     return ['events','days','places','partners'].map(name=>{
      const stat=document.querySelector('.annual-stat[data-annual-stat="'+name+'"]');
      const primary=resolve('var(--metric-'+name+')');
      const tab=getComputedStyle(stat.querySelector('b')).color;
      return {
       name,primary,tab,
       glyph:getComputedStyle(stat.querySelector('.annual-stat-glyph')).color,
       contrast:contrast(tab,surface),
      };
     });
    });
    assert.equal(new Set(darkMetrics.map(item=>item.primary)).size,4,'dark theme keeps four distinct metric hues');
    for(const item of darkMetrics){
     assert.equal(item.tab,item.primary,item.name+' dark tab number uses its primary colour');
     assert.equal(item.glyph,item.primary,item.name+' dark tab glyph follows the metric colour');
     assert.ok(item.contrast>=4.5,item.name+' dark tab number keeps readable contrast');
    }
    await review.locator('[data-annual-stat="events"]').click();
    await review.waitForSelector('.annual-performance-title');
    const darkPerformance=await review.evaluate(()=>{
     const read=node=>{
      const style=getComputedStyle(node);
      return {color:style.color,weight:style.fontWeight,size:style.fontSize,lineHeight:style.lineHeight,family:style.fontFamily};
     };
     const title=document.querySelector('.annual-performance-title'),event=document.querySelector('.event-row-title');
     return title&&event?{title:read(title),event:read(event)}:null;
    });
    assert.ok(darkPerformance,'dark review exposes the performance title and homepage event typography');
    assert.deepEqual(darkPerformance.title,darkPerformance.event,'dark performance title matches the homepage event tab typography');
    const darkMonthButton=review.locator('#annual-months .annual-month-bar').first();
    if(await darkMonthButton.getAttribute('aria-pressed')!=='true')await darkMonthButton.click();
    await review.locator('#annual-month-detail .annual-month-row').first().waitFor();
    const darkCategory=review.locator('#annual-detail [data-category-rank="4"]');
    await darkCategory.click();
    await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden===false);
    const darkSurfaces=await review.evaluate(()=>{
     const sum=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number).reduce((a,b)=>a+b,0);
     const detail=document.querySelector('#annual-month-detail');
     const events=document.querySelector('#annual-month-detail .annual-month-events');
     const row=document.querySelector('#annual-month-detail .annual-month-row');
     const panel=document.querySelector('#annual-drilldown');
     const nested=document.querySelector('#annual-drilldown .annual-inline-events');
     return {
      detailBg:getComputedStyle(detail).backgroundColor,
      eventsBg:getComputedStyle(events).backgroundColor,
      rowInk:getComputedStyle(row).color,
      panelBg:getComputedStyle(panel).backgroundColor,
      nestedBg:getComputedStyle(nested).backgroundColor,
      panelInk:getComputedStyle(panel.querySelector('[data-annual-inline-event]')).color,
     };
    });
    assert.ok(darkSurfaces.detailBg!=='rgb(255, 255, 255)'&&darkSurfaces.detailBg!=='rgba(0, 0, 0, 0)','dark month detail keeps a themed dark surface');
    assert.notEqual(darkSurfaces.eventsBg,darkSurfaces.detailBg,'dark month detail keeps nested hierarchy');
    assert.notEqual(darkSurfaces.nestedBg,darkSurfaces.panelBg,'dark inline list keeps nested hierarchy');
    assert.ok((darkSurfaces.rowInk.match(/\d+/g)||[]).slice(0,3).map(Number).reduce((a,b)=>a+b,0)>420,'dark month detail text stays readable');
    assert.ok((darkSurfaces.panelInk.match(/\d+/g)||[]).slice(0,3).map(Number).reduce((a,b)=>a+b,0)>420,'dark inline event text stays readable');
    await darkCategory.click();
    await review.waitForFunction(()=>document.querySelector('#annual-drilldown')?.hidden===true);
    await review.locator('[data-annual-stat="places"]').click();
    await review.waitForSelector('.annual-first-places [data-annual-new-place]');
    await review.locator('.annual-first-places [data-annual-new-place]').first().click();
    await review.waitForSelector('#place-detail-dialog[open]');
    const darkPopup=await review.evaluate(()=>{
     const dialog=document.querySelector('#place-detail-dialog');
     const summary=dialog.querySelector('.places-detail-summary');
     const scope=dialog.querySelector('.visit-scope');
     const range=dialog.querySelector('.places-detail-range');
     const buttons=[...dialog.querySelectorAll('.visit-scope button')];
     const box=node=>node.getBoundingClientRect();
     const summaryBox=box(summary),scopeBox=box(scope),rangeBox=box(range);
     return {
      scopeHeight:scopeBox.height,buttons:buttons.map(button=>({text:button.textContent.trim(),height:box(button).height,pressed:button.getAttribute('aria-pressed')})),
      rangeHeight:rangeBox.height,rangeText:range.textContent.trim(),
      rangeFontSize:getComputedStyle(range).fontSize,rangeWeight:getComputedStyle(range).fontWeight,
      rangeColor:getComputedStyle(range).color,borderColor:getComputedStyle(range).borderTopColor,
      rangeBackground:getComputedStyle(range).backgroundColor,
      rangePadding:getComputedStyle(range).padding,
      rangeGap:rangeBox.left-scopeBox.right,rangeRightGap:summaryBox.right-rangeBox.right,
      wrapped:rangeBox.top>=scopeBox.bottom-1&&Math.abs(rangeBox.left-scopeBox.left)<=1,
      fits:rangeBox.left>=summaryBox.left-1&&rangeBox.right<=summaryBox.right+1&&scopeBox.left>=summaryBox.left-1&&scopeBox.right<=summaryBox.right+1,
      overflow:dialog.scrollWidth-dialog.clientWidth,
     };
    });
    assert.ok(darkPopup.scopeHeight<=38&&darkPopup.buttons.every(button=>button.height>=32&&button.height<=34),'dark popup scope controls stay compact');
    assert.ok(darkPopup.rangeHeight>=20&&darkPopup.rangeHeight<=24&&darkPopup.fits&&darkPopup.overflow<=0,'dark popup time range stays compact inside the summary');
    assert.deepEqual(darkPopup.buttons.map(button=>[button.text,button.pressed]),[['当前','true'],['全库','false']],'dark popup keeps accessible current and full-library scope states');
    assert.equal(darkPopup.rangeFontSize,'15px','dark popup range uses normal body text size');
    assert.equal(darkPopup.rangeWeight,'600','dark popup range keeps bold plain text');
    assert.equal(darkPopup.rangeBackground,'rgba(0, 0, 0, 0)','dark popup range stays plain text without a capsule surface');
    assert.equal(darkPopup.rangePadding,'0px','dark popup range keeps no capsule padding');
    assert.equal(darkPopup.wrapped,true,'320px dark popup range wraps below the scope pill without touching the right edge');
    assert.notEqual(darkPopup.rangeColor,'rgb(0, 0, 0)','dark popup range text follows the dark theme');
    await review.locator('#place-detail-close').click();
    await review.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    await review.locator('[data-annual-stat="events"]').click();
    const chip=review.locator('#annual-detail .annual-bar-more-item').first();
    await review.mouse.move(4,4);
    await chip.focus();
    const focusedChip=await chip.evaluate(node=>{
     const style=getComputedStyle(node);
     return { outlineWidth:style.outlineWidth, outlineColor:style.outlineColor, background:style.backgroundColor };
    });
    assert.ok(focusedChip.outlineWidth!=='0px'&&focusedChip.outlineColor!=='rgba(0, 0, 0, 0)','category chip keeps a visible keyboard focus ring');
    await chip.hover();
    const hoveredChip=await chip.evaluate(node=>getComputedStyle(node).backgroundColor);
    assert.notEqual(hoveredChip,focusedChip.background,'category chip keeps a visible hover state');
    await review.locator('[data-annual-stat="events"]').click();
    await review.waitForFunction(()=>document.querySelector('#annual-overview')?.hidden===false);
    await review.locator('#annual-year-select').selectOption('range');
    await review.locator('#annual-range-from').fill('2023-12-31');
    await review.locator('#annual-range-to').fill('2024-01-31');
    await review.locator('#annual-range-to').dispatchEvent('change');
    await review.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===2);
    const crossYear=await review.evaluate(()=>{
     const rows=[...document.querySelectorAll('#annual-overview-table tbody tr')];
     const cells=row=>[...row.querySelectorAll('.annual-overview-num')];
     return {
      labels:rows.map(row=>row.querySelector('th').innerText.replace(/\s+/g,' ').trim()),
      zeroClean:cells(rows[0]).every(cell=>cell.classList.contains('is-zero')&&!cell.querySelector('.annual-overview-bar')&&!cell.classList.contains('is-peak')),
      activeBars:cells(rows[1]).every(cell=>cell.querySelector('.annual-overview-bar')&&cell.classList.contains('is-peak')),
     };
    });
    assert.deepEqual(crossYear.labels,['2023年','2024年'],'cross-year overview lists one item per natural year');
    assert.ok(crossYear.zeroClean&&crossYear.activeBars,'cross-year overview keeps zero years clean and nonzero peaks visible');
    assert.equal(await review.locator('#annual-months, #annual-month-detail, #annual-year-detail, .annual-overview-collapse').count(),0,'custom overview removes duplicate monthly chart, month detail and twelve-month table');
    assert.equal(await review.locator('#annual-year-distribution').isVisible(),false,'overview uses its own yearly summary without duplicating the detail year chart');
    await review.locator('#annual-year-select').selectOption('2026');
    await review.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===12&&document.querySelector('#annual-overview-table tbody tr th')?.textContent.includes('1月'));
    const emptyOverview=await review.evaluate(()=>{
     const table=document.querySelector('#annual-overview-table');
     const nums=[...table.querySelectorAll('.annual-overview-num')];
     return {allZero:nums.every(cell=>cell.classList.contains('is-zero')), bars:table.querySelectorAll('.annual-overview-bar').length, peaks:table.querySelectorAll('.is-peak').length, summaryText:document.querySelector('#annual-peak, .annual-summary-lead')?.innerText.trim()||''};
    });
    assert.ok(emptyOverview.allZero&&emptyOverview.bars===0&&emptyOverview.peaks===0,'empty and future months draw no bars or peaks');
    assert.equal(emptyOverview.summaryText,'','empty year adds no replacement summary copy');
    await review.locator('[data-annual-stat="days"]').click();
    await review.waitForFunction(()=>document.querySelector('#annual-detail .annual-year-heatmap'));
    const currentHeat=await review.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
     const today=new Date();
     const key=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
     const todayCell=cells.find(cell=>cell.dataset.heatDate===key);
     return {
      today:key, todayFound:Boolean(todayCell), todayFuture:todayCell?.classList.contains('is-future')||false,
      future:panel.querySelectorAll('.annual-heatmap-cell.is-future').length,
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
     };
    });
    assert.ok(currentHeat.todayFound&&!currentHeat.todayFuture,'today stays a normal in-range day');
    assert.match(currentHeat.legend,/未来/,'full-year heatmap legend explains future days');
    if(currentHeat.future) assert.ok(currentHeat.future>0,'days after today stay marked in the current year');
    await review.locator('[data-annual-stat="days"]').click();
    assert.ok(await overview.isVisible());
    // Mobile back closes a child dialog first, then the independent review
    // page; the bottom navigation also leaves without mask or scroll lock.
    await review.locator('#annual-year-select').selectOption('2024');
    await review.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='12',null,{timeout:15000});
    await review.locator('[data-annual-stat="events"]').click();
    await review.locator('#annual-months button').first().click();
    const backEvent=review.locator('#annual-month-detail [data-annual-month-event]').first();
    await review.setViewportSize({width:390,height:844});
    await backEvent.click();
    const placeTrigger=review.locator('#event-detail-dialog [data-event-place]').first();
    await placeTrigger.tap();
    await review.waitForSelector('#place-detail-dialog[open]');
    await review.evaluate(()=>history.back());
    await review.waitForSelector('#place-detail-dialog[open]',{state:'detached'});
    assert.ok(await placeTrigger.evaluate(node=>node===document.activeElement));
    assert.equal(await review.locator('#event-detail-dialog[open]').count(),1);
    await review.waitForSelector('#event-detail-dialog[open]');
    await review.evaluate(()=>history.back());
    await review.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open,null,{timeout:5000});
    assert.equal(await review.locator('#annual-review').evaluate(dialog=>dialog.open),true,'browser back closes the child dialog before the review');
    assert.equal(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'review keeps its history entry after closing a child');
    await review.evaluate(()=>history.back());
    await review.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
    await review.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
    assert.equal(await review.locator('dialog[open]').count(),0,'leaving the review closes every dialog');
    assert.notEqual(await review.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','leaving the review does not lock page scroll');
    assert.notEqual(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'review history entry is consumed by back');
    await review.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"]').click();
    await review.locator('#annual-body .annual-stats').waitFor();
    assert.equal(await review.evaluate(()=>history.state?.atlasAnnual===true),true,'reopened review pushes history again');
    const reopenedFocus=await review.evaluate(()=>({id:document.activeElement?.id||'',selectFocused:document.activeElement===document.querySelector('#annual-year-select')}));
    assert.ok(reopenedFocus.id==='annual-title-choice'||reopenedFocus.id==='annual-review','reopened review lands focus on a non-interactive title container or the dialog');
    assert.equal(reopenedFocus.selectFocused,false,'reopened review does not auto-focus the year select');
    await review.locator('.mobile-nav[data-mobile-view="annual"] [data-mobile-target="home"]').click();
    await review.waitForFunction(()=>!document.querySelector('#annual-review')?.open,null,{timeout:5000});
    await review.waitForFunction(()=>history.state?.atlasAnnual!==true,null,{timeout:5000});
    assert.equal(await review.locator('dialog[open]').count(),0,'navigation leave closes the review');
    await review.setViewportSize({width:1280,height:844});
    await review.click('#annual');
    await review.waitForSelector('#annual-review[open]');
    for(const width of [390,1280,390,1280]){
     await review.setViewportSize({width,height:844});
     await review.waitForFunction(()=>history.state?.atlasAnnual===true);
    }
    await review.evaluate(()=>history.back());
    await review.waitForFunction(()=>!document.querySelector('#annual-review').open);
    assert.notEqual(await review.evaluate(()=>history.state?.atlasAnnual),true);
    await review.setViewportSize({width:390,height:844});
    assert.notEqual(await review.evaluate(()=>getComputedStyle(document.body).overflow),'hidden','navigation leave restores page scroll');
   } finally {
    await review.close();
   }
}
