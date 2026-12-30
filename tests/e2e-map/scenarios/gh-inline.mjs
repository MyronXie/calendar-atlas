import assert from 'node:assert/strict';

// G/H inline detail and long names.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runGhInline(ctx) {
 const {browser,capture,origin,syntheticReviewIcs} = ctx;
  const name='合成超长同伴姓名'.repeat(9);
  const extra=[2023,2024].flatMap(year=>['BEGIN:VEVENT','UID:past-'+year,
   'DTSTART;VALUE=DATE:'+year+'1231','SUMMARY:Synthetic '+year,'LOCATION:Park',
   'DESCRIPTION:Partner: '+name,'END:VEVENT']).join('\r\n');
  const ics=syntheticReviewIcs().replace('END:VCALENDAR',extra+'\r\nEND:VCALENDAR');
  const stale=[];
  for(const [width,height] of [[375,812],[402,874],[874,402],[1280,800]]){
   const touch=width!==1280;
   const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,colorScheme:process.env.ATLAS_TEST_COLOR||'light',reducedMotion:'reduce'});
   page.setDefaultTimeout(7000);
   const tap=node=>touch?node.tap():node.click();
   const click=selector=>tap(page.locator(selector).filter({visible:true}).first());
   const panel=page.locator('#annual-drilldown');
   const sample=selectors=>page.evaluate(selectors=>Object.fromEntries(selectors.map(selector=>{
    const el=document.querySelector(selector);
    if(!el)return [selector,null];
    const css=getComputedStyle(el);
    return [selector,[css.fontSize,css.lineHeight,css.gap,css.paddingBlockStart,css.paddingBlockEnd]];
   })),selectors);
   try{
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    console.log(width,'home',await sample(['#collapse-timeline','#collapse-places','#collapse-timeline .heading-summary','#collapse-places .heading-summary']));
    await click('#collapse-timeline');
    assert.equal(await page.locator('#collapse-timeline').getAttribute('aria-expanded'),'true');
    await click('#collapse-timeline');
    assert.equal(await page.locator('#collapse-timeline').getAttribute('aria-expanded'),'false');
    await capture(page,'gh-home');
    const placesNav=page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').filter({visible:true});
    if(await placesNav.count())await tap(placesNav.first());
    const places=page.locator('#collapse-places');
    const placesExpanded=await places.getAttribute('aria-expanded');
    await tap(places);
    assert.equal(await places.getAttribute('aria-expanded'),String(placesExpanded!=='true'));
    await tap(places);
    assert.equal(await places.getAttribute('aria-expanded'),placesExpanded);
    await capture(page,'gh-places');
    if(await placesNav.count())await click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="home"]');
    await click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"], #annual');
    await page.locator('#annual-footprint').waitFor({state:'attached'});
    const module=page.locator('.annual-memory-panel .annual-module-toggle');
    await tap(module);
    assert.equal(await module.getAttribute('aria-expanded'),'false');
    await tap(module);
    assert.equal(await module.getAttribute('aria-expanded'),'true');
    console.log(width,'annual',await sample(['#annual-title','#annual-overview-title .annual-module-toggle','#annual-memory-title .annual-module-toggle','#annual-yoy summary']));
    assert.equal(await page.locator('#annual-past-today, #past-today').count(),0,'past-today module is removed at '+width);
    assert.equal((await page.locator('#annual-body').innerText()).includes('往年今日'),false,'past-today wording is removed at '+width);
    async function verify(selector,label,anchor=selector){
     const trigger=page.locator(selector).first();
     await tap(trigger);
     await panel.waitFor();
     assert.equal(await trigger.getAttribute('aria-expanded'),'true');
     assert.ok(await trigger.evaluate(el=>el.classList.contains('annual-trigger-active')));
     assert.ok(await panel.evaluate((el,anchor)=>{
      const root=document.querySelector(anchor);
      return (root?.closest('tr')?.nextElementSibling?.contains(el)||root?.nextElementSibling===el||root===el.parentElement);
     },anchor),label+' inline position');
     const row=panel.locator('.annual-month-row').first();
     assert.equal(await row.locator('time').count(),1);
     assert.equal(await row.locator('button').count(),1);
     if(label==='year'){
      const columns=await row.evaluate(node=>{
       const time=node.querySelector('time'),button=node.querySelector('.annual-month-event-title');
       const rowBox=node.getBoundingClientRect(),timeBox=time.getBoundingClientRect(),buttonBox=button.getBoundingClientRect();
       const style=getComputedStyle(node);
       const gap=parseFloat(style.columnGap)||parseFloat(style.gap)||0;
       const inner=rowBox.width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
       const original=button.textContent;
       button.textContent='合成超长事件名称验证列宽与换行'.repeat(6);
       const timeAfter=time.getBoundingClientRect().width;
       const rowOverflow=node.scrollWidth>node.clientWidth+1;
       const buttonOverflow=button.scrollWidth>button.clientWidth+1;
       const lines=Math.round(button.getBoundingClientRect().height/parseFloat(getComputedStyle(button).lineHeight));
       button.textContent=original;
       return {
        text:time.textContent.trim(),timeWidth:timeBox.width,timeAfter,timeFont:parseFloat(getComputedStyle(time).fontSize),
        timeScroll:time.scrollWidth,timeClient:time.clientWidth,buttonWidth:buttonBox.width,buttonRight:buttonBox.right,rowRight:rowBox.right,
        inner,gap,rowOverflow,buttonOverflow,lines,
       };
      });
      assert.match(columns.text,/^'\d{2}\/\d{2}\/\d{2}$/,'custom period event rows use the short year date');
      assert.ok(columns.timeWidth<=columns.timeFont*5.6+1&&columns.timeWidth>=columns.timeFont*3,'time column is sized to the short date');
      assert.ok(columns.timeScroll<=columns.timeClient+1,'short date fits its column without clipping');
      assert.ok(columns.buttonWidth>=columns.inner-columns.timeWidth-columns.gap-2,'event title receives the remaining row width');
      assert.ok(columns.buttonRight<=columns.rowRight+1&&Math.abs(columns.timeAfter-columns.timeWidth)<0.5,'long event names never squeeze the time column');
      assert.ok(!columns.rowOverflow&&!columns.buttonOverflow&&columns.lines>=2,'long event names wrap within the remaining column');
     }
     const event=panel.locator('[data-annual-inline-event]').first();
     await tap(event);
     await page.locator('#event-detail-dialog[open]').waitFor();
     await click('#event-detail-close');
     await panel.waitFor();
     assert.ok(await event.evaluate(el=>el===document.activeElement));
     await capture(page,'gh-'+label);
     await tap(trigger);
     await panel.waitFor({state:'hidden'});
     assert.ok(await trigger.evaluate(el=>el===document.activeElement&&!el.classList.contains('annual-trigger-active')));
     if(await trigger.getAttribute('aria-expanded')!=='false')stale.push(width+' '+label);
    }
    await verify('.annual-memory-item[data-memory-action]','memory');
    await verify('[data-annual-overview-month="2024-01"]','month');
    await click('[data-annual-overview-month="2024-01"]');
    await click('#annual-memory-title .annual-module-toggle');
    await panel.waitFor({state:'hidden'});
    assert.equal(await module.getAttribute('aria-expanded'),'false','outside click closes the list and still folds the memory drawer');
    await tap(module);
    await page.locator('#annual-year-select').selectOption('2022');
    assert.equal(await page.locator('#annual-yoy').count(),0);
    assert.equal(await page.locator('#annual-past-today, #past-today').count(),0,'past-today stays absent without comparison');
    await page.locator('#annual-year-select').selectOption('2024');
    await click('[data-annual-stat="events"]');
    const labels=page.locator('#annual-detail .annual-category-item');
    const compactChips=page.locator('#annual-detail .annual-bar-more-item');
    const narrow=width<=650;
    assert.equal(await labels.count(),3,'category ranking shows only the top three featured categories at '+width);
    assert.equal(await compactChips.count(),9,'category ranking keeps ranks four to twelve compact at '+width);
    assert.ok(await labels.evaluateAll((nodes,isNarrow)=>nodes.length&&nodes.every(node=>{
     const name=node.querySelector('.annual-category-name');
     return name?.innerText===node.dataset.annualCategory&&name.scrollWidth<=name.clientWidth+1&&
      getComputedStyle(name).textOverflow!=='ellipsis'&&/^\d+$/.test(node.querySelector('b').textContent.trim())&&
      node.scrollWidth<=node.clientWidth+1;
    }),narrow),'top three category capsules keep full names and counts');
    const categoryLayout=await page.evaluate(()=>{
     const rows=[...document.querySelectorAll('#annual-detail .annual-category-row')];
     const items=[...document.querySelectorAll('#annual-detail .annual-category-item')];
     const compact=[...document.querySelectorAll('#annual-detail .annual-bar-more-item')];
     const style=node=>{
      const s=getComputedStyle(node),icon=node.querySelector('svg');
      return {
       rank:Number(node.dataset.categoryRank),fontSize:s.fontSize,fontWeight:s.fontWeight,color:s.color,
       background:s.backgroundColor,padding:[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].join(' '),
       height:+node.getBoundingClientRect().height.toFixed(2),
       iconWidth:icon?+icon.getBoundingClientRect().width.toFixed(2):0,
      };
     };
     const compactStyles=compact.map(style);
     const sample=compactStyles.filter(item=>[4,8,9].includes(item.rank));
     return {
      rows:rows.map(row=>({kind:row.classList.contains('annual-category-row-top')?'top':'other',justify:getComputedStyle(row).justifyContent,count:row.querySelectorAll('.annual-category-item').length})),
      top:items.filter(item=>item.classList.contains('is-top')).map(item=>Math.round(item.getBoundingClientRect().top)),
      firstBottom:rows[0]?.getBoundingClientRect().bottom||0,
      secondRows:document.querySelectorAll('#annual-detail .annual-category-row-second').length,
      compactCount:compact.length,
      compactRanks:compactStyles.map(item=>item.rank),
      compactSample:sample,
      topSize:parseFloat(getComputedStyle(items[0]).fontSize),
      compactSize:compact.length?parseFloat(getComputedStyle(compact[0]).fontSize):0,
     };
    });
    assert.deepEqual(categoryLayout.rows.map(row=>row.kind),['top'],'category ranking renders only the top-three row');
    assert.equal(categoryLayout.rows[0].count,3,'top three categories share one row');
    assert.ok(categoryLayout.rows.every(row=>row.justify==='center'),'top category row is centered');
    assert.equal(new Set(categoryLayout.top).size,1,'top three categories share a baseline row');
    assert.equal(categoryLayout.secondRows,0,'no separate second row remains for ranks four to seven');
    assert.deepEqual(categoryLayout.compactRanks,Array.from({length:9},(_,index)=>index+4),'compact chips keep ranks four to twelve in original order at '+width);
    assert.equal(categoryLayout.compactSample.length,3,'ranks four, eight and nine are present for style comparison');
    assert.ok(categoryLayout.compactSample.every(item=>['fontSize','fontWeight','color','background','padding','height','iconWidth'].every(key=>item[key]===categoryLayout.compactSample[0][key])),'ranks four to eight match rank nine and later in font, colour, background, size and markers');
    assert.ok(categoryLayout.topSize>categoryLayout.compactSize,'only the top three use the larger category type');
    assert.ok(await compactChips.evaluateAll(nodes=>nodes.every(node=>{
     const text=node.innerText.trim();
      return !node.querySelector('.annual-category-name')&&/^\d+$/.test(text)&&node.querySelector('.annual-bar-more-icon use')&&
      node.title===node.getAttribute('aria-label')&&node.title.includes(text)&&/[^\d]/.test(node.title)&&
      Number(node.dataset.categoryRank)>=4;
    })),'compact remainder capsules show only the icon and number while keeping full labels');
    const longNameWraps=await labels.first().evaluate(node=>{
     const name=node.querySelector('.annual-category-name'),original=name.textContent;
     name.textContent='合成超长类别名称'.repeat(9);
     const range=document.createRange();
     range.selectNodeContents(name);
     const fits=range.getClientRects().length>1&&node.scrollWidth<=node.clientWidth+1;
     name.textContent=original;
     return fits;
    });
    assert.ok(longNameWraps,'a long category name wraps inside its capsule');
    await capture(page,'category-names');
    const topCategory=page.locator('[data-category-rank="1"]');
    await tap(topCategory);
    await panel.waitFor();
    assert.ok(await panel.locator('[data-annual-inline-event]').count()>0,'top category lists its matching events');
    const topPlacement=await panel.evaluate(node=>{
     const trigger=document.querySelector('#annual-detail [data-category-rank="1"]');
     const next=document.querySelector('#annual-detail [data-category-rank="2"]');
     return {
      prevIsTrigger:node.previousElementSibling===trigger,
      below:node.getBoundingClientRect().top>=trigger.getBoundingClientRect().bottom-0.5,
      beforeNext:Boolean(node.compareDocumentPosition(next)&Node.DOCUMENT_POSITION_FOLLOWING)&&next.getBoundingClientRect().top>=node.getBoundingClientRect().bottom-0.5,
     };
    });
    assert.deepEqual(topPlacement,{prevIsTrigger:true,below:true,beforeNext:true},'top category list expands directly below its trigger before the next category');
    await tap(topCategory);
    await panel.waitFor({state:'hidden'});
    const category=page.locator('[data-annual-category="生日"]');
    await tap(category);
    await panel.waitFor();
    assert.deepEqual(await panel.locator('[data-annual-inline-event]').allTextContents(),['生日']);
    const compactPlacement=await panel.evaluate(node=>{
     const trigger=document.querySelector('#annual-detail [data-annual-category="生日"]');
     return {prevIsTrigger:node.previousElementSibling===trigger,below:node.getBoundingClientRect().top>=trigger.getBoundingClientRect().bottom-0.5};
    });
    assert.deepEqual(compactPlacement,{prevIsTrigger:true,below:true},'compact category list expands directly below its trigger');
    const second=page.locator('[data-annual-category="婚礼"]');
    await tap(second);
    assert.deepEqual(await panel.locator('[data-annual-inline-event]').allTextContents(),['婚礼']);
    await click('#annual-drilldown [data-annual-inline-event]');
    await page.locator('#event-detail-dialog[open]').waitFor();
    await click('#event-detail-close');
    await panel.waitFor();
    await capture(page,'category-inline');
    await tap(second);
    await panel.waitFor({state:'hidden'});
    const compact=page.locator('.annual-bar-more [data-annual-category]').first();
    await tap(compact);
    await panel.waitFor();
    assert.equal(await panel.locator('[data-annual-inline-event]').count(),1);
    await tap(compact);
    await panel.waitFor({state:'hidden'});
    await click('[data-annual-stat="partners"]');
    const chips=page.locator('.annual-partner-chip');
    assert.deepEqual(await chips.evaluateAll(nodes=>nodes.map(node=>node.dataset.rankTier)),[...Array(3).fill('top'),...Array(5).fill('middle'),...Array(5).fill('rest')]);
    assert.ok(await chips.evaluateAll(nodes=>nodes.every(node=>{
     const box=node.getBoundingClientRect(),parent=node.parentElement.getBoundingClientRect();
     return box.left>=parent.left-1&&box.right<=parent.right+1;
    })),'partner capsules stay inside their rows');
    assert.ok(await chips.evaluateAll(nodes=>nodes.every(node=>{
     const text=node.innerText.replace(/\s+/g,' ').trim();
     return /^\S+ \d+$/.test(text)&&!text.includes('同行')&&!node.innerText.includes('\n')&&getComputedStyle(node).whiteSpace==='nowrap';
    })),'partner capsules stay on one line with name and count only');
    const partnerTop=page.locator('.annual-partner-top');
    assert.equal(await partnerTop.locator('.annual-partner-chip').count(),3,'top three partners share one row');
    assert.equal(await partnerTop.evaluate(node=>getComputedStyle(node).justifyContent),'center','top three partners are centered');
    assert.equal(await partnerTop.evaluate(node=>new Set([...node.children].map(child=>Math.round(child.getBoundingClientRect().top))).size),1,'top three partners share one baseline');
    assert.equal(await page.locator('.annual-partner-rows').evaluate(node=>getComputedStyle(node).flexWrap),'wrap','remaining partners wrap normally');
    await capture(page,'gh-partner-chips');
    const partner=page.locator('#annual-partner-body [data-annual-partner]').filter({hasText:'合成超长同伴姓名'}).first();
    assert.ok(await partner.evaluate(el=>{
     const box=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
     return el.getAttribute('aria-label').includes(el.dataset.annualPartner)&&box.left>=parent.left-1&&box.right<=parent.right+1&&!el.innerText.includes('\n');
    }));
    await tap(partner);
    await page.locator('#partner-detail-dialog[open]').waitFor();
    await capture(page,'gh-long-partner');
    await click('#partner-detail-close');
    await click('[data-annual-stat="partners"]');
    await click('[data-annual-stat="places"]');
    await page.locator('#annual-footprint').waitFor({state:'visible'});
    assert.equal(await page.locator('.annual-map-source').count(),0,'map attribution text is removed from the review page');
    const locationHeadings=await page.evaluate(()=>{
     const eventHeading=document.querySelector('#collapse-timeline');
     const eventStyle=getComputedStyle(eventHeading);
     const eventCount=eventHeading.querySelector('.header-count');
     const eventCountStyle=eventCount?getComputedStyle(eventCount):null;
     const eventArrow=eventHeading.querySelector('.section-chevron');
     const read=(selector)=>{
      const heading=document.querySelector(selector);
      const toggle=heading?.querySelector('.annual-module-toggle, summary');
      const count=heading?.querySelector('.header-count');
      const arrow=heading?.querySelector('.section-chevron');
      if(!toggle||!count)return {selector,text:heading?.textContent.trim()||'',missing:true};
      const style=getComputedStyle(toggle),countStyle=getComputedStyle(count),arrowStyle=arrow?getComputedStyle(arrow):null;
      return {
       selector,
       text:heading.textContent.replace(/\s+/g,' ').trim(),
       fontSize:style.fontSize,fontWeight:style.fontWeight,color:style.color,gap:style.gap,lineHeight:style.lineHeight,
       paddingTop:style.paddingTop,paddingBottom:style.paddingBottom,
       countColor:countStyle.color,countSize:countStyle.fontSize,countWeight:countStyle.fontWeight,
       arrowColor:arrowStyle?.color||'',arrowWidth:arrowStyle?.width||'',arrowHeight:arrowStyle?.height||'',
      };
     };
     return {
      event:{fontSize:eventStyle.fontSize,fontWeight:eventStyle.fontWeight,color:eventStyle.color,gap:eventStyle.gap,lineHeight:eventStyle.lineHeight,paddingTop:eventStyle.paddingTop,paddingBottom:eventStyle.paddingBottom,countColor:eventCountStyle?.color||'',countSize:eventCountStyle?.fontSize||'',countWeight:eventCountStyle?.fontWeight||'',arrowColor:eventArrow?getComputedStyle(eventArrow).color:'',arrowWidth:eventArrow?getComputedStyle(eventArrow).width:'',arrowHeight:eventArrow?getComputedStyle(eventArrow).height:''},
      titles:{
       firstRecord:read('#annual-new'),
       global:read('[data-annual-map-panel="global"] h3'),
       china:read('[data-annual-map-panel="china"] h3'),
       shanghai:read('[data-annual-map-panel="shanghai"] h3'),
      },
     };
    });
    if(!locationHeadings.titles.firstRecord.missing)assert.match(locationHeadings.titles.firstRecord.text,/^首次记录 · \d+个$/,'first-record title includes its count');
    assert.match(locationHeadings.titles.china.text,/^全国足迹 · \d+个省份 · \d+个城市$/,'national map title includes its counts');
    if(!locationHeadings.titles.shanghai.missing)assert.match(locationHeadings.titles.shanghai.text,/^上海足迹 · \d+个地点$/,'Shanghai map title includes its count');
    for(const title of Object.values(locationHeadings.titles).filter(title=>!title.missing)){
     assert.ok(!title.missing,'location title is a collapsible heading: '+title.selector);
     for(const key of ['fontSize','fontWeight','color','gap','lineHeight','paddingTop','paddingBottom','countColor','countSize','countWeight','arrowColor','arrowWidth','arrowHeight']){
      assert.equal(title[key],locationHeadings.event[key],title.selector+' heading matches the event drawer '+key);
     }
    }
    if(!locationHeadings.titles.global.missing){
     assert.match(locationHeadings.titles.global.text,/^全球足迹 · \d+个国家$/,'global map title includes its country count');
    }
    await capture(page,'location-titles');
    await click('[data-annual-stat="places"]');
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2023-12-31');
    await page.locator('#annual-range-to').fill('2024-12-31');
    await verify('[data-annual-overview-year="2023"]','year');
    for(const metric of ['events','days','places','partners']){
     await click('[data-annual-stat="'+metric+'"]');
     if(metric==='events'){
      const dates=await page.locator('.annual-performance-item time').allTextContents();
      assert.ok(dates.length&&dates.every(date=>/^'24\/\d{2}\/\d{2}$/.test(date)),'custom performance dates show a short year');
     }
     const chart=page.locator('#annual-year-distribution');
     await chart.waitFor();
     const bars=await chart.evaluate(node=>({
      bg:getComputedStyle(node).backgroundColor,
      values:[...node.querySelectorAll('.annual-year-bar')].map(button=>({value:Number(button.querySelector('strong').textContent),height:button.querySelector('i').getBoundingClientRect().height,color:getComputedStyle(button.querySelector('i')).backgroundColor})),
     }));
     assert.notEqual(bars.bg,'rgba(0, 0, 0, 0)');
     assert.ok(bars.values.some(bar=>bar.value>0&&bar.height>0));
     assert.ok(bars.values.every(bar=>bar.value>0?bar.height>0&&bar.color!=='rgba(0, 0, 0, 0)':bar.height===0));
     await capture(page,'year-bars-'+metric);
     await click('[data-annual-year="2024"]');
     await panel.waitFor();
     assert.match(await panel.locator('time').first().textContent(),/^'24\/\d{2}\/\d{2}$/);
     await click('[data-annual-year="2024"]');
     await panel.waitFor({state:'hidden'});
     if(metric==='days'){
      const matrix=page.locator('.annual-month-year-grid');
      assert.ok(await matrix.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.parentElement.scrollWidth<=node.parentElement.clientWidth+1));
      assert.deepEqual(await matrix.locator('.annual-month-year-head span').allTextContents(),['年'+String.fromCharCode(92)+'月',...Array.from({length:12},(_,i)=>String(i+1))]);
      assert.ok(await matrix.locator('.annual-month-year-head span').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).whiteSpace==='nowrap')));
      await click('[data-annual-year-month="2024-12"]');
      await panel.waitFor();
      assert.match(await panel.locator('time').first().textContent(),/^'24\/12\//);
      await capture(page,'year-month-grid');
      await click('[data-annual-year-month="2024-12"]');
     }
    }

   }finally{await page.close();}
  }
  assert.deepEqual(stale,[],'closed inline triggers must announce collapsed');
  console.log('G/H inline ok');
}
