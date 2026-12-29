import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

// Mobile shell startup and map fallbacks.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runMobileShell(ctx) {
 const {browser,capture,origin,repoRoot,shotsEnabled} = ctx;
  for(const width of [390,1280]){
   const touch=width===390;
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:touch,isMobile:touch});
   try{
    await page.goto(origin);
    await page.waitForFunction(()=>!document.querySelector('#timeline-range').disabled);
    if(touch)await page.tap('.mobile-nav[data-mobile-view=home] [data-mobile-target=places]');
    for(const toggle of ['toggle-settings','toggle-drawer']){
     await page.click('#'+toggle);
     await page.keyboard.press('/');
     assert.equal(await page.evaluate(()=>document.activeElement.id),'search');
     assert.equal(await page.locator('#'+toggle).getAttribute('aria-expanded'),'false');
    }
    const search=page.locator('#search');
    const clear=page.locator('#event-search-clear');
    const chips=page.locator('#activefilters');
    const checkClear=async()=>{
     const before=await chips.textContent();
     const count=await page.textContent('#event-count');
     await search.fill('ZZ');
     if(touch)await clear.tap();else await clear.click();
     assert.equal(await chips.textContent(),before);
     assert.equal(await page.textContent('#event-count'),count);
     assert.ok(await clear.isHidden());
     assert.equal(await page.evaluate(()=>document.activeElement.id),'search');
    };
    await search.fill('Test');
    await search.press('Enter');
    await search.press('Enter');
    assert.match(await page.textContent('#event-count'),new RegExp('^1 / 2'));
    await checkClear();
    await page.click('#saved-views');
    await page.fill('#view-name','Test');
    await page.press('#view-name','/');
    assert.equal(await page.inputValue('#view-name'),'Test/');
    await page.click('#save-view button[type=submit]');
    await page.evaluate(()=>document.querySelector('#unselect').click());
    await page.click('#saved-views');
    await page.click('[data-view-open="0"]');
    assert.match(await page.textContent('#event-count'),new RegExp('^1 / 2'));
    await checkClear();
    await search.fill('Changed');
    await search.press('Enter');
    assert.match(await chips.textContent(),/Changed/);
    assert.match(await chips.textContent(),/Test/);
    await checkClear();
   }finally{await page.close();}
  }
  for(const [width,height] of [[390,844],[320,568]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   try{
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    const readHeaders=()=>page.evaluate(()=>{
     const read=selector=>{
      const header=document.querySelector(selector), style=getComputedStyle(header);
      const title=header.querySelector('.section-heading')||header.querySelector('.map-title-group');
      const chevron=title?.querySelector('.section-chevron');
      const controls=[...header.querySelectorAll('.places-header-controls > *, .event-display-options button, .map-tools button, .map-tools select')].filter(el=>el.checkVisibility());
      const rect=el=>{const r=el?.getBoundingClientRect();return r?{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}:null;};
      const iconStyle=el=>{if(!el)return null;const s=getComputedStyle(el);return {width:parseFloat(s.width),height:parseFloat(s.height),color:s.color,stroke:s.stroke};};
      return {
       header:rect(header),padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft],
       gap:style.columnGap,height:rect(header)?.height,title:rect(title),
       titleStyle:title?{gap:getComputedStyle(title).gap,fontSize:getComputedStyle(title).fontSize,color:getComputedStyle(title).color}:null,
       chevron:rect(chevron),chevronStyle:iconStyle(chevron),
       controls:controls.map(el=>({id:el.id||el.tagName,box:rect(el),icon:iconStyle(el.querySelector('svg'))})),
      };
     };
     return {map:read('#map-header'),places:read('.places-head'),events:read('.event-head')};
    });
    const assertTitleBar=(label,header,expectedColor)=>{
     assert.equal(header.height,44,label+' header stays 44px high at '+width+'px');
     assert.deepEqual(header.padding,['4px','12px','4px','12px'],label+' header uses the shared mobile padding at '+width+'px');
     assert.ok(header.title&&header.title.height===30,label+' title is vertically centered at '+width+'px');
     assert.ok(Math.abs(header.title.left-(header.header.left+12))<0.5,label+' title keeps the same inset from the card edge at '+width+'px');
     assert.ok(Math.abs(header.title.top-(header.header.top+7))<0.5,label+' title keeps the same vertical inset at '+width+'px');
     assert.equal(header.titleStyle.gap,'7px',label+' icon-to-title spacing matches at '+width+'px');
     assert.equal(header.titleStyle.fontSize,'18px',label+' title typography matches at '+width+'px');
     assert.deepEqual(header.chevronStyle&&[header.chevronStyle.width,header.chevronStyle.height],[16,16],label+' title icon is 16px at '+width+'px');
     assert.equal(header.chevronStyle.color,expectedColor,label+' title icon colour matches at '+width+'px');
    };
    const assertToolIcons=(label,header,expectedColor)=>{
     assert.ok(header.controls.length>0,label+' header renders visible tool icons at '+width+'px');
     for(const control of header.controls){
      if(!control.icon)continue;
      assert.ok(control.icon.width===18&&control.icon.height===18,label+' '+control.id+' icon is 18px at '+width+'px');
      assert.equal(control.icon.color,expectedColor,label+' '+control.id+' icon colour matches at '+width+'px');
     }
    };
    const homeHeaders=await readHeaders();
    const accent='rgb(77, 113, 71)';
    assertTitleBar('event',homeHeaders.events,accent);
    const eventToolColor=homeHeaders.events.controls[0].icon.color;
    assertToolIcons('event',homeHeaders.events,eventToolColor);
    assert.equal(await page.locator('#eventlist-body').isVisible(),true,'event list starts expanded');
    await page.locator('#collapse-eventlist').tap();
    await page.waitForFunction(()=>document.querySelector('#eventlist-body').hidden);
    assert.equal(await page.locator('#collapse-eventlist').getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#event-display-options').isHidden(),true,'event tools hide when the event section collapses');
    await page.locator('#collapse-eventlist').tap();
    await page.waitForFunction(()=>!document.querySelector('#eventlist-body').hidden);
    assert.equal(await page.locator('#collapse-eventlist').getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('#event-display-options').isVisible(),true,'event tools return when the event section expands');
    await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').tap();
    await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
    if(!(await page.locator('#map-body').isHidden()))await page.locator('#collapse-map').tap();
    await page.waitForFunction(()=>document.querySelector('#map-body').hidden);
    const placesHeaders=await readHeaders();
    assertTitleBar('map',placesHeaders.map,accent);
    assertTitleBar('places',placesHeaders.places,accent);
    assertToolIcons('places',placesHeaders.places,eventToolColor);
    assert.equal(placesHeaders.places.title.left-placesHeaders.places.header.left,placesHeaders.map.title.left-placesHeaders.map.header.left,'places title starts at the same left inset as the map title at '+width+'px');
    assert.equal(placesHeaders.places.title.top-placesHeaders.places.header.top,placesHeaders.map.title.top-placesHeaders.map.header.top,'places title sits on the same baseline as the map title at '+width+'px');
    assert.equal(await page.locator('#places-body').isVisible(),true,'place list starts expanded');
    await page.locator('#collapse-places').tap();
    await page.waitForFunction(()=>document.querySelector('#places-body').hidden);
    assert.equal(await page.locator('#collapse-places').getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#places-header-controls').isHidden(),true,'place tools hide when the place section collapses');
    await page.locator('#collapse-places').tap();
    await page.waitForFunction(()=>!document.querySelector('#places-body').hidden);
    assert.equal(await page.locator('#collapse-places').getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('#places-header-controls').isVisible(),true,'place tools return when the place section expands');
    const pickerTarget=await page.evaluate(()=>{
     const picker=document.querySelector('.map-title-picker').getBoundingClientRect();
     const points=[picker.left+12,picker.left+picker.width/2,picker.right-10].map(x=>{
      const hit=document.elementFromPoint(x,picker.top+picker.height/2);
      return {tag:hit?.tagName,id:hit?.id};
     });
     const select=document.querySelector('#level').getBoundingClientRect();
     return {picker:{left:picker.left,top:picker.top,width:picker.width,height:picker.height},select:{left:select.left,top:select.top,width:select.width,height:select.height},points};
    });
    assert.ok(pickerTarget.select.height>=36,'collapsed map level select fills the title row touch target');
    assert.ok(Math.abs(pickerTarget.select.left-pickerTarget.picker.left)<0.5&&Math.abs(pickerTarget.select.top-pickerTarget.picker.top)<0.5,'level select covers the title picker');
    assert.ok(pickerTarget.points.every(point=>point.tag==='SELECT'&&point.id==='level'),'touch points across the map title all target the level select');
    await page.evaluate(()=>{
     window.__levelTapCount=0;
     document.querySelector('#level').addEventListener('click',()=>{window.__levelTapCount++;});
    });
    await page.locator('#level').tap();
    const afterTap=await page.evaluate(()=>({
     active:document.activeElement?.id,
     taps:window.__levelTapCount,
     hidden:document.querySelector('#map-body').hidden,
     expanded:document.querySelector('#collapse-map').getAttribute('aria-expanded'),
    }));
    assert.equal(afterTap.active,'level','tapping the collapsed map title opens or focuses the native level menu');
    assert.ok(afterTap.taps>=1,'touch reaches the level select instead of the collapse button');
    assert.equal(afterTap.hidden,true,'opening the level menu does not expand the map section');
    assert.equal(afterTap.expanded,'false','tapping the level menu does not toggle the map collapse button');
    await page.locator('#level').selectOption('shanghai');
    await page.waitForFunction(()=>!document.querySelector('#map-body').hidden);
    assert.equal(await page.locator('#level').inputValue(),'shanghai','level option takes effect from the collapsed state');
    assert.match(await page.locator('#map-title').textContent(),/上海/,'map title reflects the chosen level');
    assert.equal(await page.locator('#collapse-map').getAttribute('aria-expanded'),'true','choosing a level expands the map');
    const expandedHeaders=await readHeaders();
    assertToolIcons('map',expandedHeaders.map,eventToolColor);
    const fourDigit=await page.locator('.places-head').evaluate(header=>{
     const count=header.querySelector('#places-count'),filter=header.querySelector('#places-filter'),controls=header.querySelector('#places-header-controls');
     const title=header.querySelector('#collapse-places');
     const original=count.innerHTML,hidden=filter.hidden;
     count.innerHTML='<span class="count-hit">1024</span> / <span class="count-total">1054</span> 个';
     filter.hidden=false;
     const boxes=[count,filter,controls].map(el=>el.getBoundingClientRect());
     const result={ordered:boxes.every((box,i)=>!i||box.left>=boxes[i-1].right-0.5),boxes:boxes.map(box=>({left:box.left,right:box.right,width:box.width})),titleWidth:title.getBoundingClientRect().width,titleOverflow:title.scrollWidth-title.clientWidth,height:header.getBoundingClientRect().height,overflow:header.scrollWidth-header.clientWidth,titleVisible:title.getBoundingClientRect().height>0};
     count.innerHTML=original;filter.hidden=hidden;
     return result;
    });
    assert.ok(fourDigit.ordered&&fourDigit.titleVisible,'four-digit count, filter hint and controls stay ordered with the place title at '+width+'px');
    assert.ok(fourDigit.height<=48&&fourDigit.overflow<=0,'four-digit count keeps the place heading on one row at '+width+'px');
    await page.locator('#collapse-map').tap();
    await page.waitForFunction(()=>document.querySelector('#map-body').hidden);
    if(shotsEnabled)await capture(page,'mobile-shell-'+width);
   }finally{await page.close();}
  }
  {
   const placeNames=Array.from({length:40},(_,i)=>'合成地点'+String(i+1).padStart(2,'0'));
   const pad=value=>String(value).padStart(2,'0');
   const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic mobile shell places//EN'];
   placeNames.forEach((name,index)=>{
    const day=1+(index%28);
    const next=new Date(Date.UTC(2024,0,day+1));
    rows.push('BEGIN:VEVENT','UID:place-month-'+index,'DTSTART;VALUE=DATE:2024'+pad(1)+pad(day),
     'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
     'SUMMARY:合成地点事件 '+index,'LOCATION:'+name,'END:VEVENT');
   });
   rows.push('BEGIN:VEVENT','UID:place-month-next','DTSTART;VALUE=DATE:20240201','DTEND;VALUE=DATE:20240202','SUMMARY:二月事件','LOCATION:二月地点','END:VEVENT','END:VCALENDAR');
   const annualIcs=rows.join('\r\n');
   const extraPlaces=[...placeNames,'二月地点'].map((name,index)=>({
    location:name,lat:String(30.7+(index%8)*0.03),lon:String(120.5+(index%9)*0.03),datum:'wgs84',type:'other',valid:'',adcode:'330402',aliases:'',business_area:'',
   }));
   for(const [width,height] of [[390,844],[320,568],[1280,900]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<=650,isMobile:width<=650,reducedMotion:'reduce'});
    try{
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:annualIcs}));
     await page.route('**/api/places',async route=>{
      const response=await route.fetch();
      const data=await response.json();
      data.places=[...(data.places||[]),...extraPlaces];
      await route.fulfill({response,json:data});
     });
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.locator('#annual-body .annual-stats').waitFor();
     await page.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
     await page.locator('#annual-year-select').selectOption('2024');
     await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='41',null,{timeout:15000});
     // Wait for the annual maps to finish mounting (or fail with the retry action)
     // before measuring layout: export is intentionally usable while maps load,
     // and a late footprint can resize the centered dialog between measurements.
     await page.waitForFunction(()=>{const retry=document.querySelector('#annual-map-retry');return Boolean(document.querySelector('#annual-footprint'))||Boolean(retry&&!retry.hidden);},null,{timeout:20000});
     await page.locator('[data-annual-stat="places"]').click();
     await page.locator('#annual-detail[data-metric="places"]').waitFor({state:'visible'});
     const readLayout=()=>page.evaluate(()=>{
      const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const summary=rect(document.querySelector('#annual-summary'));
      const top=rect(document.querySelector('#annual-detail .annual-side-module'));
      const first=rect(document.querySelector('.annual-first-places'));
      const list=document.querySelector('.annual-first-places .places-list');
      return {
       summary,top,first,
       scrollTop:document.querySelector('#annual-review')?.scrollTop||0,
        firstList:{clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,overflow:getComputedStyle(list).overflowY,count:list.children.length},
      };
     });
     const before=await readLayout();
     assert.ok(before.first.width>0,'first-record card renders for the synthetic places year');
     assert.ok(Math.abs(before.first.left-before.top.left)<=1,'first-record card shares the top-place column at '+width+'px');
     assert.ok(Math.abs(before.first.width-before.top.width)<=1,'first-record card matches the top-place width at '+width+'px');
     assert.ok(Math.abs((before.first.top-before.top.bottom)-10)<=2,'first-record card follows top places with the shared gap at '+width+'px');
     assert.equal(before.firstList.count,41,'first-record list keeps all new places at '+width+'px');
     assert.ok(before.firstList.scrollHeight>before.firstList.clientHeight+1,'first-record list scrolls after five rows at '+width+'px');
     assert.ok(before.firstList.clientHeight>=200&&before.firstList.clientHeight<=206,'first-record list shows five rows at '+width+'px');
     const firstWrap=await page.evaluate(()=>{
      const list=document.querySelector('.annual-first-places .places-list');
      const items=[...list.querySelectorAll('.places-item')];
      const first=items[0],second=items[1];
      const b=first.querySelector('.places-text b');
      const text=first.querySelector('.places-text');
      const node=[...b.childNodes].find(child=>child.nodeType===3);
      const original=node?.nodeValue||'';
      const baseline={rowHeight:first.getBoundingClientRect().height,clientHeight:list.clientHeight};
      if(node)node.nodeValue='合成超长混合地点名称 A1 Art Center 西馆二层多功能展厅与公共参与空间';
      const box=first.getBoundingClientRect(),nextBox=second.getBoundingClientRect();
      const bBox=b.getBoundingClientRect(),textBox=text.getBoundingClientRect();
      const result={
       baseline,
       rowHeight:box.height,
       nextGap:nextBox.top-box.bottom,
       fits:bBox.bottom<=box.bottom+1,
       noOverflow:b.scrollWidth<=b.clientWidth+1&&list.scrollWidth<=list.clientWidth+1,
       textWidth:textBox.width,
       itemWidth:box.width,
       count:list.children.length,
      };
      if(node)node.nodeValue=original;
      result.restoredHeight=first.getBoundingClientRect().height;
      return result;
     });
     assert.ok(firstWrap.baseline.rowHeight<=42&&firstWrap.baseline.rowHeight>=40,'single-line first-record rows stay compact at '+width+'px');
     assert.ok(firstWrap.rowHeight>firstWrap.baseline.rowHeight+10,'long mixed first-record names grow the row naturally at '+width+'px');
     assert.ok(firstWrap.fits,'wrapped first-record names stay inside their row at '+width+'px');
     assert.ok(firstWrap.nextGap>=-0.5,'wrapped first-record rows never overlap the next place at '+width+'px');
     assert.ok(firstWrap.noOverflow,'first-record names never overflow horizontally at '+width+'px');
     assert.ok(firstWrap.textWidth>=firstWrap.itemWidth-16,'first-record names use the full available width at '+width+'px');
     assert.equal(firstWrap.count,41,'long names keep every first-record place reachable at '+width+'px');
     assert.ok(Math.abs(firstWrap.restoredHeight-firstWrap.baseline.rowHeight)<=0.5,'short first-record rows return to their baseline height at '+width+'px');
     if(width<=650){
      assert.ok(before.summary.bottom<=before.top.top+1,'mobile order keeps monthly distribution above top places at '+width+'px');
      assert.ok(before.top.bottom<=before.first.top+1,'mobile order keeps top places above first records at '+width+'px');
     }
     await page.locator('#annual-months button').first().click();
     await page.locator('#annual-month-detail').waitFor({state:'visible'});
     const monthPlaces=await page.evaluate(()=>{
      const list=document.querySelector('#annual-month-detail .annual-month-chips[aria-label="地点"]');
      list.scrollTop=0;
      const listBox=list.getBoundingClientRect();
      const rows=new Map();
      for(const item of list.children){
       const box=item.getBoundingClientRect();
       const top=Math.round((box.top-listBox.top)*100)/100;
       rows.set(top,Math.max(rows.get(top)??0,Math.round((box.bottom-listBox.top)*100)/100));
      }
      const rowList=[...rows.entries()].sort((a,b)=>a[0]-b[0]).map(([top,bottom])=>({top,bottom}));
      const last=list.lastElementChild;
      list.scrollTop=list.scrollHeight;
      const lastBox=last.getBoundingClientRect(), scrolledBox=list.getBoundingClientRect();
      const result={
       count:list.children.length,rows:rowList,clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,
       overflow:getComputedStyle(list).overflowY,inlineMax:list.style.maxHeight||'',
       lastReachable:lastBox.bottom<=scrolledBox.bottom+1&&lastBox.top>=scrolledBox.top-1,
       scrollTop:list.scrollTop,
      };
      list.scrollTop=0;
      return result;
     });
     assert.equal(monthPlaces.count,40,'January place list contains every distinct place at '+width+'px');
     assert.ok(monthPlaces.rows.length>=6,'January place list has enough rows to scroll at '+width+'px');
     assert.ok(monthPlaces.rows[4].bottom<=monthPlaces.clientHeight+1,'fifth place row is fully visible at '+width+'px');
     assert.ok(monthPlaces.rows[5].top>=monthPlaces.clientHeight-0.5,'sixth place row is not partially clipped at '+width+'px');
     assert.ok(Math.abs(monthPlaces.clientHeight-monthPlaces.rows[4].bottom)<=1.5,'place list viewport ends exactly after the fifth row at '+width+'px');
     assert.ok(monthPlaces.scrollHeight>monthPlaces.clientHeight+1,'place list scrolls beyond the first five rows at '+width+'px');
     assert.ok(monthPlaces.scrollTop>0&&monthPlaces.lastReachable,'last monthly place remains reachable by scrolling at '+width+'px');
     assert.equal(monthPlaces.overflow,'auto','monthly place list owns its scroll at '+width+'px');
     const after=await readLayout();
     assert.ok(after.summary.height>before.summary.height+10,'monthly place detail enlarges the monthly distribution at '+width+'px');
     if(width>650){
      const beforeDocumentTop=before.first.top+(before.scrollTop||0),afterDocumentTop=after.first.top+(after.scrollTop||0);
      assert.ok(Math.abs(afterDocumentTop-beforeDocumentTop)<=1.5,'desktop first-record card stays anchored in document layout when monthly distribution grows at '+width+'px');
      assert.ok(Math.abs((after.first.top-after.top.bottom)-10)<=2,'desktop first-record card stays directly below top places at '+width+'px');
      assert.ok(after.first.top<after.summary.bottom,'desktop first-record card sits beside the taller monthly distribution at '+width+'px');
     }else{
      assert.ok(after.summary.bottom<=after.top.top+1&&after.top.bottom<=after.first.top+1,'mobile order stays distribution, top places, first records at '+width+'px');
     }
     if(shotsEnabled)await capture(page,'annual-places-five-rows-'+width);
     await page.locator('#annual-months button').nth(1).click();
     await page.waitForFunction(()=>document.querySelectorAll('#annual-month-detail [data-annual-month-place]').length===1);
     const smallMonth=await page.evaluate(()=>{
      const list=document.querySelector('#annual-month-detail .annual-month-chips[aria-label="地点"]');
      const item=list.firstElementChild.getBoundingClientRect(),box=list.getBoundingClientRect();
      return {count:list.children.length,inlineMax:list.style.maxHeight||'',clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,visible:item.top>=box.top-1&&item.bottom<=box.bottom+1};
     });
     assert.equal(smallMonth.count,1,'short month keeps its single place visible at '+width+'px');
     assert.ok(smallMonth.visible&&smallMonth.scrollHeight<=smallMonth.clientHeight+1&&smallMonth.inlineMax==='','short monthly place list grows naturally without scroll at '+width+'px');
    }finally{await page.close();}
   }
  }
  {
   const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:false,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   await page.clock.setFixedTime(new Date(2026,5,14,12));
   await page.goto(origin);
   await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await page.waitForSelector('#events .event');
   // Range Jan 1-3; date chip Jan 3 + place Park => zero result, remove-date recovery.
   await page.click('#timeline-range');
   await page.fill('#from','2026-01-01');
   await page.fill('#to','2026-01-03');
   await page.click('#timeline-range-form button[type=submit]');
   await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent.includes('2026/01/01'));
   await page.locator('[data-event-day="2026-01-03"]').click();
   await page.waitForFunction(()=>Boolean(document.querySelector('#activefilters [data-remove-filter]')));
   const placeScopeBefore=await page.locator('#places-scope').textContent();
   await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
   await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
   await page.click('#places-search');
   await page.waitForSelector('#places-scope:disabled');
   assert.equal((await page.locator('#places-scope').textContent()).trim(),'全库','place search shows a read-only full-library scope');
   assert.equal(await page.locator('#places-scope').getAttribute('aria-disabled'),null);
   await page.fill('#insight-search','Park');
   await page.waitForSelector('[data-insight-filter="Park"]');
   if(shotsEnabled)await capture(page,'g5-place-search-scope-402');
   await page.click('#places-search');
   await page.waitForFunction(label=>document.querySelector('#places-scope')?.textContent.trim()===label.trim()&&!document.querySelector('#places-scope')?.disabled,placeScopeBefore);
   await page.click('#places-search');
   await page.fill('#insight-search','Park');
   await page.waitForSelector('[data-insight-filter="Park"]');
   // Keyboard cross-page filter moves focus to the empty-state primary action.
   await page.locator('[data-insight-filter="Park"]').focus();
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.querySelector('#events')?.querySelector('[data-suggest-filter]'));
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-suggest-filter]'))),true,'keyboard filter switches page focus to the primary recovery action');
   assert.equal(await page.locator('[data-suggest-filter]').textContent(),'保留 Park，移除日期');
   assert.match(await page.locator('#events .empty').textContent(),/命中 1件/);
   if(shotsEnabled){
    await capture(page,'g5-conflict-suggestion-402');
    await page.setViewportSize({width:874,height:402});
    await capture(page,'g5-conflict-suggestion-874x402');
    await page.setViewportSize({width:402,height:874});
   }
   await page.locator('[data-suggest-filter]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#events .event').length>0&&!document.querySelector('#activefilters [data-remove-filter]'));
   assert.match(await page.locator('#filter-summary').textContent(),/Park/);
   await page.locator('#app-toast button').click();
   await page.waitForFunction(()=>document.querySelector('[data-suggest-filter]')&&Boolean(document.querySelector('#activefilters [data-remove-filter]')));
   await page.locator('#events [data-reset-event-filters]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#events .event').length===2);
   // Saved views: real summary, optional preview word, only-range save, list summaries.
   await page.click('#showsearch');
   await page.fill('#search','Park');
   await page.waitForFunction(()=>document.querySelector('#event-search-clear')?.hidden===false);
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
    assert.match(await page.locator('#save-view-summary').textContent(),/1月1–3日/);
   assert.match(await page.locator('#save-view-summary').textContent(),/仅范围/);
   assert.match(await page.locator('#save-view-preview-row').textContent(),/加入预览 Park/);
   assert.equal(await page.locator('#save-view-preview').isChecked(),false);
   if(shotsEnabled)await capture(page,'g5-saved-summary-402');
   await page.fill('#view-name','仅范围快照');
   await page.click('#save-view button[type=submit]');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   assert.equal(await page.inputValue('#search'),'Park','saving only-range leaves the main search draft untouched');
   await page.click('#event-search-clear');
   await page.waitForFunction(()=>document.querySelector('#search')?.value==='');
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
    assert.match(await page.locator('[data-view-open="0"] small').textContent(),/1月1–3日/);
   assert.match(await page.locator('[data-view-open="0"] small').textContent(),/仅范围/);
   await page.click('#saved-dialog .atlas-dialog-head button');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   if(await page.locator('#search').isHidden())await page.click('#showsearch');
   await page.fill('#search','Park');
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   await page.check('#save-view-preview');
   assert.match(await page.locator('#save-view-summary').textContent(),/Park/);
   assert.doesNotMatch(await page.locator('#save-view-summary').textContent(),/仅范围/);
   await page.fill('#view-name','带预览');
   await page.click('#save-view button[type=submit]');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   assert.equal(await page.inputValue('#search'),'Park');
   await page.click('#event-search-clear');
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   assert.match(await page.locator('[data-view-open="0"] small').textContent(),/Park/);
   await page.locator('[data-view-open="0"]').click();
   await page.waitForFunction(()=>document.querySelector('#event-count')?.textContent==='1 / 2件');
   // Deleting saved views restores adjacent focus, then name input for the last item; undo restores.
   await page.click('#saved-views');
   await page.waitForSelector('#saved-dialog[open]');
   await page.locator('[data-view-remove="0"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===1);
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-view-open="0"]'))),true,'deleting a saved view focuses the adjacent item');
   await page.locator('#app-toast button').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===2);
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-view-open="0"]'))),true,'undo restores focus to the restored item');
   await page.locator('[data-view-remove="0"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===1);
   await page.locator('[data-view-remove="0"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===0);
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'view-name','deleting the last saved view returns focus to the name input');
   await page.locator('#app-toast button').click();
   await page.waitForFunction(()=>document.querySelectorAll('#saved-list [data-view-open]').length===1);
   assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.matches('[data-view-open="0"]'))),true);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#saved-dialog')?.open);
   // Place search no-match empty state offers a clear-search recovery action.
   await page.waitForSelector('#events .event');
   await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
   await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
   if(await page.locator('#insight-search').isHidden())await page.click('#places-search');
   await page.fill('#insight-search','ZZZNoSuchPlace');
   await page.waitForSelector('[data-clear-place-search]');
   assert.match(await page.locator('#places-body').textContent(),/没有符合搜索词的地点/);
   await page.locator('[data-clear-place-search]').click();
   await page.waitForFunction(()=>document.querySelector('#insight-search')?.value==='');
   if(shotsEnabled){
    await page.setViewportSize({width:1536,height:900});
    await capture(page,'g5-place-search-scope-1536');
   }
   await page.close();
  }
  {
   const baseFixture=await fs.readFile(path.join(repoRoot,'tests','fixtures','fixture.ics'),'utf8');
   const tripIcs=baseFixture.replace('END:VCALENDAR',[
    'BEGIN:VEVENT','UID:synthetic-trip','DTSTART;VALUE=DATE:20260104','DTEND;VALUE=DATE:20260106',
    'SUMMARY:合成之旅','LOCATION:Museum',
    'DESCRIPTION:Partner: Alice\\, 超长同伴名称测试\\nDay 1\\nPlace: Museum\\nDay 2\\nPlace: Park',
    'END:VEVENT','END:VCALENDAR',
   ].join('\r\n'));
   const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:false,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   try{
    await page.clock.setFixedTime(new Date(2026,5,14,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:tripIcs}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    await page.waitForSelector('#events .event');
    // Enter trip from place search Park, preserving the search query and places tab under the dialog.
    await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
    await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
    await page.click('#places-search');
    await page.fill('#insight-search','Park');
    await page.locator('.places-list [data-insight-open="Park"]').click();
    await page.waitForSelector('#place-detail-dialog[open]');
    await page.locator('#place-detail-body [data-insight-event]').filter({hasText:'合成之旅'}).click();
    await page.waitForSelector('#event-detail-dialog[open]');
    await page.click('#event-detail-trip');
    await page.waitForSelector('#trip-dialog[open]');
    assert.equal(await page.evaluate(()=>history.state?.atlasTrip),true,'mobile trip borrows one temporary history entry');
    assert.equal(await page.evaluate(()=>history.state?.atlasTripSource),'place','trip history remembers the place source');
    const historyWithTrip=await page.evaluate(()=>history.length);
    assert.equal(await page.inputValue('#insight-search'),'Park','trip preserves the underlying place query');
    assert.equal(await page.evaluate(()=>document.body.dataset.mobilePane),'places','trip preserves the underlying mobile tab');
    const tripStateBefore=await page.evaluate(()=>({
     day:document.querySelector('#trip-day-tabs .active')?.textContent,
     list:document.querySelector('#trip-locations')?.scrollTop,
     map:Boolean(document.querySelector('#trip-map .leaflet-pane')),
     parts:[...document.querySelectorAll('[data-trip-partner]')].map(button=>button.textContent),
    }));
    assert.deepEqual(tripStateBefore.parts,['Alice','超长同伴名称测试'],'trip summary exposes partner names as buttons');
    assert.equal(tripStateBefore.map,true,'trip map stays present');
    // Partner names open the existing partner dialog; keyboard and pointer both work and Esc restores focus.
    const partnerButton=page.locator('[data-trip-partner]').filter({hasText:'Alice'});
    await partnerButton.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#partner-detail-dialog[open]');
    assert.equal(await page.locator('#partner-detail-title').textContent(),'Alice');
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-dialog').open),true,'partner details keep the trip open underneath');
    if(shotsEnabled)await capture(page,'g5b-trip-partner-402');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
    assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Alice','Esc returns focus to the original partner name');
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-locations')?.scrollTop),tripStateBefore.list,'partner details keep the underlying trip list scroll');
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-day-tabs .active')?.textContent),tripStateBefore.day,'partner details keep the trip day');
    // System back closes the child dialog first, then the trip on the next back.
    await partnerButton.click();
    await page.waitForSelector('#partner-detail-dialog[open]');
    await page.goBack();
    await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
    assert.equal(await page.evaluate(()=>document.querySelector('#trip-dialog').open),true,'first back closes only the child dialog');
    assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Alice','back from child returns focus to the trip name');
    assert.equal(await page.evaluate(()=>history.state?.atlasTrip),true,'trip keeps its temporary history while closing a child');
    await page.goBack();
    await page.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
    assert.equal(await page.evaluate(()=>location.href),origin,'second back closes trip without leaving the document');
    assert.equal(await page.evaluate(()=>document.body.dataset.mobilePane),'places','returning from trip restores the source places tab');
    assert.equal(await page.inputValue('#insight-search'),'Park','returning from trip restores the place query');
    assert.ok(await page.locator('.places-list [data-insight-open="Park"]').isVisible(),'place results remain visible after returning');
    // Enter again and explicitly filter from partner details; only that action transfers to events.
    await page.locator('.mobile-nav:visible [data-mobile-target="trips"]').click();
    await page.waitForSelector('#trip-dialog[open]');
    await page.locator('[data-trip-partner]').filter({hasText:'Alice'}).click();
    await page.waitForSelector('#partner-detail-dialog[open]');
    if(shotsEnabled)await capture(page,'g5b-trip-partner-402');
    await page.locator('#partner-detail-filter').click();
    await page.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open&&!document.querySelector('#partner-detail-dialog')?.open);
    await page.waitForFunction(()=>document.body.dataset.mobilePane==='home');
    assert.match(await page.locator('#activefilters').textContent(),/Alice/,'partner filter explicitly transfers to events');
    // Repeated trip open/close stays bounded and bottom-nav home consumes the temporary entry.
    await page.evaluate(()=>document.querySelector('#unselect').click());
    const beforeLoop=await page.evaluate(()=>history.length);
    for(let i=0;i<10;i++){
     await page.locator('.mobile-nav:visible [data-mobile-target="trips"]').click();
     await page.waitForSelector('#trip-dialog[open]');
     await page.locator('#trip-dialog .mobile-nav [data-mobile-target="home"]').click();
     await page.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
    }
    await page.waitForFunction(()=>!history.state?.atlasTrip);
    const afterLoop=await page.evaluate(()=>history.length);
    assert.ok(afterLoop<=beforeLoop+1,'repeated trip switching does not grow history linearly ('+beforeLoop+' -> '+afterLoop+')');
    assert.ok(historyWithTrip<=beforeLoop+2,'single trip entry stays bounded');
    if(shotsEnabled){
     await page.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
     await page.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
     if(await page.locator('#insight-search').isHidden())await page.click('#places-search');
     await page.fill('#insight-search','Park');
     await page.locator('.places-list [data-insight-open="Park"]').click();
     await page.waitForSelector('#place-detail-dialog[open]');
     await page.locator('#place-detail-body [data-insight-event]').filter({hasText:'合成之旅'}).click();
     await page.waitForSelector('#event-detail-dialog[open]');
     await page.click('#event-detail-trip');
     await page.waitForSelector('#trip-dialog[open]');
     await page.locator('[data-trip-partner]').filter({hasText:'Alice'}).click();
     await page.waitForSelector('#partner-detail-dialog[open]');
     await page.setViewportSize({width:874,height:402});
     await capture(page,'g5b-trip-partner-874x402');
     await page.keyboard.press('Escape');
     await page.waitForFunction(()=>!document.querySelector('#partner-detail-dialog')?.open);
     await page.setViewportSize({width:1536,height:900});
     await capture(page,'g5b-trip-1536');
    }
   }finally{await page.close();}
   // Wide non-fullscreen trip keeps native dialog + Esc semantics without borrowing history.
   const widePage=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
   widePage.setDefaultTimeout(15000);
   try{
    await widePage.clock.setFixedTime(new Date(2026,5,14,12));
    await widePage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:tripIcs}));
    await widePage.goto(origin);
    await widePage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    const wideBefore=await widePage.evaluate(()=>history.length);
    await widePage.locator('#trips').click();
    await widePage.waitForSelector('#trip-dialog[open]');
    assert.notEqual(await widePage.evaluate(()=>history.state?.atlasTrip),true,'wide trip does not borrow mobile history');
    assert.equal(await widePage.evaluate(()=>history.length),wideBefore,'wide trip leaves history length unchanged');
    await widePage.keyboard.press('Escape');
    await widePage.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
   }finally{await widePage.close();}
   // Tile failure feedback sits in normal flow below the map, leaves the map center clickable, and disappears on recovery.
   const transparentPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=','base64');
   const mapPage=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
   mapPage.setDefaultTimeout(15000);
   try{
    let tilesFail=true;
    await mapPage.route('**/*',route=>{
     const request=route.request(),url=new URL(request.url());
     if(['127.0.0.1','localhost'].includes(url.hostname))return route.continue();
     if(request.resourceType()==='image'){
      if(tilesFail)return route.abort();
      return route.fulfill({status:200,contentType:'image/png',body:transparentPng});
     }
     return route.abort();
    });
    await mapPage.clock.setFixedTime(new Date(2026,5,14,12));
    await mapPage.goto(origin);
    await mapPage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
    await mapPage.locator('.mobile-nav:visible [data-mobile-target="places"]').click();
    await mapPage.waitForFunction(()=>!document.querySelector('#places-body')?.hidden);
    await mapPage.locator('#collapse-map').click();
    await mapPage.waitForSelector('#map-body:not([hidden])');
    await mapPage.waitForSelector('#map-tiles-feedback:not([hidden])',{timeout:15000});
    const feedback=await mapPage.evaluate(()=>{
     const node=document.querySelector('#map-tiles-feedback'),box=node.getBoundingClientRect();
     const map=document.querySelector('#map').getBoundingClientRect();
     const center=document.elementFromPoint(map.left+map.width/2,map.top+map.height/2);
     return {
      position:getComputedStyle(node).position,
      box:{x:box.x,y:box.y,width:box.width,height:box.height},
      map:{x:map.x,y:map.y,width:map.width,height:map.height,bottom:map.bottom},
      centerInMap:Boolean(center?.closest?.('#map')),
      status:node.querySelector('[role="status"]')?.textContent,
      text:node.textContent.replace(/\s+/g,' ').trim(),
     };
    });
    assert.equal(feedback.position,'static','tile failure feedback lives in normal document flow');
    assert.ok(feedback.box.y>=feedback.map.bottom-1,'tile failure feedback sits below the map instead of covering its center');
    assert.equal(feedback.centerInMap,true,'map center stays hit-testable while tiles fail');
    assert.equal(feedback.status,'底图未载入');
    assert.match(feedback.text,/重试/);
    assert.match(feedback.text,/切换/);
    assert.ok(feedback.box.x>=0&&feedback.box.x+feedback.box.width<=320,'tile failure feedback fits 320px');
    await mapPage.locator('#map-tiles-retry').focus();
    await mapPage.keyboard.press('Tab');
    assert.equal(await mapPage.evaluate(()=>document.activeElement?.id),'map-tiles-change','Tab reaches retry then change');
    const countBefore=await mapPage.locator('#event-count').textContent();
    if(shotsEnabled)await capture(mapPage,'g5b-map-failure-320');
    tilesFail=false;
    await mapPage.evaluate(()=>window.dispatchEvent(new Event('online')));
    await mapPage.waitForFunction(()=>document.querySelector('#map-tiles-feedback')?.hidden===true);
    assert.equal(await mapPage.locator('#event-count').textContent(),countBefore,'tile recovery keeps filters unchanged');
   }finally{await mapPage.close();}
  }
  // A late annual-map response must not move the already-visible annual dialog,
  // summary, stats, focus or scroll position on desktop or mobile.
  {
   const places=[
    ['外滩','31.240','121.490','中国','上海市','上海市','310000'],
    ['豫园','31.227','121.492','中国','上海市','上海市','310000'],
    ['人民广场','31.233','121.474','中国','上海市','上海市','310000'],
    ['陆家嘴','31.240','121.500','中国','上海市','上海市','310000'],
    ['徐家汇','31.196','121.437','中国','上海市','上海市','310000'],
    ['静安寺','31.223','121.445','中国','上海市','上海市','310000'],
    ['东京塔','35.659','139.745','日本','东京都','东京',''],
    ['大阪城','34.688','135.526','日本','大阪府','大阪',''],
   ];
   const annualIcs=[
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic late annual maps//EN',
    ...places.flatMap(([name],index)=>[
     'BEGIN:VEVENT','UID:late-map-'+index,'DTSTART;VALUE=DATE:2024'+String(index+1).padStart(2,'0')+'10',
     'DTEND;VALUE=DATE:2024'+String(index+1).padStart(2,'0')+'11','SUMMARY:合成年度事件 '+index,'LOCATION:'+name,'END:VEVENT',
    ]),
    'END:VCALENDAR',
   ].join('\r\n');
   const placeRows=places.map(([location,lat,lon,country,province,city,adcode])=>({
    location,lat,lon,country,province,city,adcode,datum:'wgs84',type:'other',valid:'',aliases:'',business_area:'',
   }));
   for(const [width,height] of [[1280,900],[390,844],[320,568]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<=650,isMobile:width<=650});
    page.setDefaultTimeout(15000);
    try{
     let releaseMaps;
     const mapGate=new Promise(resolve=>{releaseMaps=resolve;});
     await page.clock.setFixedTime(new Date(2024,11,31,12));
     await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:annualIcs}));
     await page.route('**/api/places',async route=>{
      const response=await route.fetch();
      const data=await response.json();
      data.places=[...(data.places||[]),...placeRows];
      await route.fulfill({response,json:data});
     });
     await page.route('**/data/shanghai-landmarks.json',async route=>{await mapGate;await route.continue();});
     await page.goto(origin);
     await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
     await page.evaluate(()=>document.getElementById('annual').click());
     await page.waitForFunction(()=>document.querySelector('#annual-review')?.open&&document.querySelector('#annual-body .annual-stats'));
     // Let the native dialog open and any finite entrance animations finish
     // before recording the visible baseline; the map request remains pending.
     await page.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const dialog=document.querySelector('#annual-review');
      const animations=dialog.getAnimations?.({subtree:true})||[];
      await Promise.all(animations.filter(a=>a.effect?.getTiming?.().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));
     });
     const stats=page.locator('#annual-body [data-annual-stat="places"]');
     await stats.focus();
     await stats.click();
     await page.waitForSelector('#annual-detail[data-metric="places"]');
     await page.waitForSelector('.annual-first-places');
     const read=()=>page.evaluate(()=>{
      const rect=node=>{const r=node?.getBoundingClientRect();return r?{top:r.top,bottom:r.bottom,height:r.height}:null;};
      const dialog=document.querySelector('#annual-review');
      const active=document.activeElement;
      return {
       dialog:rect(dialog),stats:rect(document.querySelector('#annual-body .annual-stats')),
       summary:rect(document.querySelector('#annual-summary')),
       first:rect(document.querySelector('.annual-first-places')),
       overview:rect(document.querySelector('#annual-overview')),
       footprint:Boolean(document.querySelector('#annual-footprint')),
       retry:Boolean(document.querySelector('#annual-map-retry')&&!document.querySelector('#annual-map-retry').hidden),
       scrollTop:dialog.scrollTop,
       active:active?.id||active?.getAttribute?.('data-annual-stat')||active?.tagName||'',
      };
     });
     const before=await read();
     assert.equal(before.footprint,false,'map footprint is still pending before release');
     if(shotsEnabled)await capture(page,'annual-late-before-'+width);
     releaseMaps();
     await page.waitForFunction(()=>Boolean(document.querySelector('#annual-footprint'))||Boolean(document.querySelector('#annual-map-retry')&&!document.querySelector('#annual-map-retry').hidden));
     await page.waitForFunction(()=>document.querySelector('#annual-status')?.textContent==='');
     await page.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const dialog=document.querySelector('#annual-review');
      const animations=dialog.getAnimations?.({subtree:true})||[];
      await Promise.all(animations.filter(a=>a.effect?.getTiming?.().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));
     });
     const after=await read();
     if(shotsEnabled)await capture(page,'annual-late-after-'+width);
     assert.ok(after.footprint||after.retry,'annual maps settle into footprint or retry state');
     assert.ok(Math.abs(after.dialog.top-before.dialog.top)<=1.5,'late annual maps keep the dialog top stable at '+width+'px: '+before.dialog.top+' -> '+after.dialog.top);
     assert.ok(Math.abs(after.stats.top-before.stats.top)<=1.5,'late annual maps keep the stats top stable at '+width+'px: '+before.stats.top+' -> '+after.stats.top);
     assert.ok(Math.abs(after.summary.top-before.summary.top)<=1.5,'late annual maps keep the summary top stable at '+width+'px: '+before.summary.top+' -> '+after.summary.top);
     if(before.first)assert.ok(Math.abs(after.first.top-before.first.top)<=1.5,'late annual maps keep the first-record card stable at '+width+'px: '+before.first.top+' -> '+after.first.top);
     assert.equal(after.scrollTop,before.scrollTop,'late annual maps keep the annual scroll position at '+width+'px');
     assert.equal(after.active,before.active,'late annual maps keep focus at '+width+'px');
    }finally{await page.close();}
   }
  }
  console.log('mobile shell ok');
}
