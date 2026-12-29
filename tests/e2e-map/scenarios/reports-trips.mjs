import assert from 'node:assert/strict';

// Mobile report headings, trips and narrow layout (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runReportsTrips(ctx) {
 const {browser,capture,fixture,port,previewReady,setPlaceSearch} = ctx;
 // --- Mobile report headings and state across primary tabs ---
 const reports=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 const longTripTitle='长标题用来确认窄屏行程标题完整可读之旅';
 const tripFixtures=[['20260104','20260107','测试甲之旅'],['20250104','20250107','测试乙之旅'],['20240104','20240107',longTripTitle]]
  .flatMap(([start,end,title])=>['BEGIN:VEVENT','UID:'+start,'DTSTART;VALUE=DATE:'+start,
   'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:Museum',
   'DESCRIPTION:Day 1\\nPlace: Museum\\nDay 2\\nPlace: Park','END:VEVENT']).join('\r\n');
 await reports.route('**/api/calendar',route=>route.fulfill({
  contentType:'text/calendar',body:fixture.replace('END:VCALENDAR',tripFixtures+'\r\nEND:VCALENDAR'),
 }));
 await reports.goto('http://127.0.0.1:'+port+'/');
 await reports.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
 const reportTab=(view,target)=>reports.locator('[data-mobile-view="'+view+'"] [data-mobile-target="'+target+'"]');
 await reportTab('home','trips').click();
 const tripHeading=reports.locator('#trip-choice-title');
 await tripHeading.waitFor();
 assert.equal(await tripHeading.textContent(),'测试甲之旅');
 await reports.locator('[data-trip-day="1"]').waitFor();
 const earlier=reports.locator('#trip-prev'),later=reports.locator('#trip-next');
 assert.ok(await later.isDisabled()&&await earlier.isEnabled());
 assert.ok(await reports.locator('#trip-close').isHidden());
 await reportTab('trips','home').tap();
 await reports.locator('#trip-dialog').waitFor({state:'hidden'});
 await reports.locator('#events').waitFor();
 await reportTab('home','trips').tap();
 await reports.locator('[data-trip-day="1"]').waitFor();
 await earlier.tap();
 assert.equal(await tripHeading.textContent(),'测试乙之旅');
 await earlier.tap();
 assert.ok(await earlier.isDisabled()&&await later.isEnabled());
 assert.equal(await tripHeading.textContent(),longTripTitle);
 await later.tap();
 await later.tap();
 assert.ok(await later.isDisabled());
 assert.equal(await reports.locator('[data-trip-day="-1"]').getAttribute('aria-pressed'),'true');
 await reports.setViewportSize({width:320,height:700});
 const tripBounds=await reports.evaluate(()=>{
  const box=selector=>document.querySelector(selector).getBoundingClientRect();
  return {bottom:box('#trip-locations').bottom,nav:box('#trip-dialog .mobile-nav').top,
   overflow:document.querySelector('#trip-dialog').scrollWidth>innerWidth};
 });
 assert.ok(!tripBounds.overflow&&tripBounds.bottom<tripBounds.nav);
 await reports.setViewportSize({width:390,height:844});
 const tripRow=await reports.locator('.trip-title-choice').evaluate(el=>{
  const select=el.querySelector('#trip-choice'),title=el.querySelector('#trip-choice-title');
  const row=el.getBoundingClientRect(),selectBox=select.getBoundingClientRect(),titleBox=title.getBoundingClientRect();
  const hit=(x,y)=>document.elementFromPoint(x,y);
  return {covers:Math.abs(selectBox.left-row.left)<=1&&Math.abs(selectBox.top-row.top)<=1&&
    Math.abs(selectBox.width-row.width)<=1&&Math.abs(selectBox.height-row.height)<=1,
   textHit:hit(titleBox.left+Math.min(titleBox.width/2,40),titleBox.top+titleBox.height/2)?.id,
   arrowHit:hit(row.right-10,row.top+row.height/2)?.id,
   wrap:getComputedStyle(title).whiteSpace};
 });
 assert.ok(tripRow.covers,'trip select covers the whole title row');
 assert.deepEqual([tripRow.textHit,tripRow.arrowHit],['trip-choice','trip-choice'],'title text and arrow trigger the same select');
 assert.equal(await reports.locator('#trip-choice-toggle').count(),0,'height-only title toggle is cancelled');
 assert.notEqual(tripRow.wrap,'nowrap','long trip titles can wrap instead of being clipped');
 const longTripIndex=await reports.locator('#trip-choice option').evaluateAll(
  (options,title)=>options.findIndex(option=>option.textContent.startsWith(title)),longTripTitle);
 assert.ok(longTripIndex>=0,'long-title trip is selectable');
 await reports.locator('#trip-choice').selectOption({index:longTripIndex});
 assert.equal(await tripHeading.textContent(),longTripTitle);
 assert.ok(await tripHeading.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'long trip title stays readable without horizontal clipping');
 assert.equal(await reports.locator('.trip-title-choice.is-expanded').count(),0,'title row keeps its height without expansion state');
 await reports.locator('#trip-choice').selectOption({index:0});
 const tripChoice=reports.locator('#trip-choice');
 assert.ok(await tripChoice.locator('option').count()>=2);
 await tripChoice.focus();
 for(const [key,index,title] of [['ArrowDown',1,'测试乙之旅'],['ArrowUp',0,'测试甲之旅']]){
  assert.ok(await tripChoice.evaluate(select=>select===document.activeElement));
  await reports.keyboard.press(key);
  assert.equal(await tripChoice.evaluate(select=>select.selectedIndex),index);
  assert.equal(await tripHeading.textContent(),title);
  assert.equal(await reports.locator('#trip-title').textContent(),title);
 }
 await reports.locator('#trip-choice').selectOption({index:1});
 const chosenTrip=await reports.locator('#trip-title').textContent();
 assert.equal(chosenTrip,'测试乙之旅');
 assert.equal(await tripHeading.textContent(),chosenTrip);
 assert.equal(await reports.locator('#trip-choice').evaluate(el=>getComputedStyle(el).opacity),'0');
 await reports.locator('[data-trip-day="1"]').click();
 const visibleStop=reports.locator('[data-trip-place]').first();
 const tripNameStyles=await reports.evaluate(()=>{
   const probe=document.createElement('span');
   probe.style.color='var(--deep)';
   document.body.append(probe);
   const deep=getComputedStyle(probe).color;
   probe.remove();
   const read=selector=>{
     const node=document.querySelector(selector);
     const style=node?getComputedStyle(node):null;
     return style?{color:style.color,weight:style.fontWeight,size:style.fontSize}:null;
   };
   return {
     deep,
     title:read('#trip-title'),
     choiceTitle:read('#trip-choice-title'),
     annualTitle:read('#annual-title-display'),
     stop:read('#trip-locations .trip-stop .detail-text-action'),
   };
 });
 assert.ok(tripNameStyles.annualTitle,'annual title style is available for comparison');
 for(const key of ['title','choiceTitle']){
   assert.ok(tripNameStyles[key]&&tripNameStyles[key].color===tripNameStyles.deep&&tripNameStyles[key].weight==='650',key+' trip title uses the shared heading colour and weight');
   assert.equal(tripNameStyles[key].weight,tripNameStyles.annualTitle.weight,key+' trip title weight matches the annual review title');
   assert.equal(tripNameStyles[key].size,tripNameStyles.annualTitle.size,key+' trip title size matches the shared heading font');
 }
 assert.ok(tripNameStyles.stop&&tripNameStyles.stop.color===tripNameStyles.deep&&tripNameStyles.stop.weight==='400','trip stop names use the deeper homepage colour with normal weight');
 await reports.locator('[data-trip-open]').first().click();
 await reports.locator('#place-detail-dialog[open]').waitFor();
 await reports.locator('#place-detail-close').click();
 assert.equal(await visibleStop.getAttribute('aria-pressed'),'true');
 await visibleStop.click();
 assert.equal(await visibleStop.getAttribute('aria-pressed'),'false');
 await reports.locator('#app-toast button').click();
 assert.equal(await visibleStop.getAttribute('aria-pressed'),'true');
 await reports.locator('#trip-share').click();
 await reports.locator('#report-preview-layout').selectOption('card');
 await previewReady(reports,1080,1350);
 const downloadPromise=reports.waitForEvent('download');
 await reports.locator('#report-preview-save').click();
 assert.match((await downloadPromise).suggestedFilename(),/-分享卡\.png$/);
 await reports.locator('#report-preview-close').click();
 // Multi-day day headings stick to the trip list's own scroll container and hand off to the next date.
 await reports.locator('[data-trip-day="1"]').click();
 assert.equal(await reports.locator('#trip-locations .trip-group').count(),1,'single day shows one day group');
 assert.equal(await reports.locator('#trip-locations .trip-group > summary').first().evaluate(el=>getComputedStyle(el).position),'sticky','single day heading stays sticky');
 await reports.locator('[data-trip-day="-1"]').click();
 await reports.waitForFunction(()=>document.querySelectorAll('#trip-locations .trip-group').length>=2);
 const tripSticky=await reports.evaluate(()=>{
  const list=document.querySelector('#trip-locations');
  const groups=[...list.querySelectorAll('.trip-group')];
  for(const group of groups){
   const fill=document.createElement('div');
   fill.className='e2e-trip-fill';
   fill.style.height='800px';
   group.append(fill);
  }
  const firstSummary=groups[0].querySelector('summary');
  const stickyStyle=getComputedStyle(firstSummary);
  list.scrollTop=120;
  const firstTop=firstSummary.getBoundingClientRect().top-list.getBoundingClientRect().top;
  list.scrollTop=groups[0].offsetHeight+60;
  const secondSummary=groups[1].querySelector('summary');
  const secondTop=secondSummary.getBoundingClientRect().top-list.getBoundingClientRect().top;
  const previousBottom=firstSummary.getBoundingClientRect().bottom-list.getBoundingClientRect().top;
  const result={position:stickyStyle.position,top:stickyStyle.top,firstTop,secondTop,previousBottom,groups:groups.length};
  list.scrollTop=0;
  for(const fill of list.querySelectorAll('.e2e-trip-fill')) fill.remove();
  return result;
 });
 assert.equal(tripSticky.position,'sticky','trip day headings use sticky positioning');
 assert.equal(tripSticky.top,'0px','trip day headings stick to the top of the trip list');
 assert.ok(Math.abs(tripSticky.firstTop)<2,'the first day heading stays pinned while its day scrolls');
 assert.ok(Math.abs(tripSticky.secondTop)<2,'the next day heading takes over at the top');
 assert.ok(tripSticky.previousBottom<=1,'the finished day heading scrolls out instead of overlapping');
 // Restore the previous single-day selection so resuming later keeps day 1 active.
 await reports.locator('[data-trip-day="1"]').click();
 await reportTab('trips','annual').click();
 await reports.waitForFunction(()=>document.querySelector('#annual-year-select')?.disabled===false,null,{timeout:15000});
 const annualFocus=await reports.evaluate(()=>({id:document.activeElement?.id, selectFocused:document.activeElement===document.querySelector('#annual-year-select'), pressed:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length}));
 assert.ok(annualFocus.id==='annual-title-choice'||annualFocus.id==='annual-review','review opens on a non-interactive title container or the dialog');
 assert.equal(annualFocus.selectFocused,false,'year select is not auto-focused on open');
 assert.equal(annualFocus.pressed,0,'review opens on the overview without a selected metric tab');
 const review=reports.locator('#annual-review');
 const heading=review.locator('.report-page-heading');
 await review.locator('[data-annual-stat="places"]').click();
 await review.locator('#annual-body canvas').first().waitFor();
 assert.equal(await heading.locator('.mobile-report-title').count(),0);
 assert.ok(await heading.locator('#annual-title-display').isVisible(),'static annual title is visible');
 assert.match(await heading.locator('#annual-title-display').textContent(),/年度回顾/);
 const titleChoiceBox=await heading.locator('.annual-title-choice').boundingBox();
 const yearSelectBox=await heading.locator('#annual-year-select').boundingBox();
 assert.ok(titleChoiceBox&&yearSelectBox&&Math.abs(titleChoiceBox.x-yearSelectBox.x)<1&&Math.abs(titleChoiceBox.width-yearSelectBox.width)<1&&Math.abs(titleChoiceBox.height-yearSelectBox.height)<1,'native select covers the static title');
 assert.equal(await heading.locator('#annual-year-select').evaluate(el=>getComputedStyle(el).opacity),'0','year select keeps no native dropdown appearance');
 assert.ok(await heading.locator('#annual-prev').isVisible());
 assert.equal(await review.locator('.annual-legend, .annual-map-head .annual-map-credit').count(),0);
 assert.equal(await review.locator('.annual-map-source').count(),0,'map attribution text is removed from the review page');
 assert.equal(await heading.locator('#annual-export use').getAttribute('href'),'#icon-activity-picture');
 assert.equal(await reports.locator('#report-preview-save use').getAttribute('href'),'#icon-download');
 await heading.locator('#annual-prev').click();
 assert.equal(await heading.locator('#annual-year-select').inputValue(),'2025');
 assert.equal(await review.locator('#annual-detail').getAttribute('data-metric'),'places','year buttons keep the selected metric');
 await heading.locator('#annual-next').click();
 assert.equal(await heading.locator('#annual-year-select').inputValue(),'2026');
 assert.equal(await review.locator('#annual-detail').getAttribute('data-metric'),'places');
 await heading.locator('#annual-prev').click();
 assert.equal(await review.locator('#annual-detail').getAttribute('data-metric'),'places');
 const restingTop=(await heading.boundingBox()).y;
 await review.evaluate(el=>{el.scrollTop=160;});
 const readAnnualScroll=()=>review.evaluate(()=>{
  const dialog=document.querySelector('#annual-review');
  const anchor=dialog.querySelector('.annual-map-panel[data-annual-map-panel="china"]')||dialog.querySelector('#annual-footprint');
  return {
   scrollTop:dialog.scrollTop,
   metric:dialog.querySelector('#annual-detail')?.dataset.metric||'',
   anchorTop:anchor?anchor.getBoundingClientRect().top-dialog.getBoundingClientRect().top:null,
  };
 });
 const beforeSwitch=await readAnnualScroll();
 assert.ok(beforeSwitch.scrollTop>0);
 assert.ok(Math.abs((await heading.boundingBox()).y-restingTop)<2);
 await review.evaluate(el=>{
  const panel=el.querySelector('.annual-map-panel[data-annual-map-panel="china"]');
  if(panel){
   const dialogRect=el.getBoundingClientRect();
   const header=el.querySelector('.report-page-heading')?.getBoundingClientRect();
   const stats=el.querySelector('.annual-stats')?.getBoundingClientRect();
   const reference=Math.max(header?.bottom??dialogRect.top,stats?.bottom??dialogRect.top)-dialogRect.top-10;
   const top=panel.getBoundingClientRect().top-dialogRect.top+el.scrollTop;
   el.scrollTop=Math.max(0,top-reference);
  }
 });
 const beforeAnchorSwitch=await readAnnualScroll();
 assert.ok(beforeAnchorSwitch.scrollTop>0,'scrolled places page exposes the map module');
 await heading.locator('#annual-next').click();
 const afterNext=await readAnnualScroll();
 assert.equal(afterNext.metric,'places','year switch keeps the selected places view');
 assert.ok(afterNext.scrollTop>0,'year switch keeps the scroll position');
 if(beforeAnchorSwitch.anchorTop!=null&&afterNext.anchorTop!=null)
  assert.ok(Math.abs(beforeAnchorSwitch.anchorTop-afterNext.anchorTop)<4,'year switch keeps the same module offset');
 await heading.locator('#annual-year-select').selectOption('2025');
 const afterSelect=await readAnnualScroll();
 assert.equal(afterSelect.metric,'places','selecting a year keeps the selected places view');
 assert.ok(afterSelect.scrollTop>0,'selecting a year keeps the scroll position');
 if(beforeAnchorSwitch.anchorTop!=null&&afterSelect.anchorTop!=null)
  assert.ok(Math.abs(beforeAnchorSwitch.anchorTop-afterSelect.anchorTop)<4,'selecting a year keeps the same module offset');
 await reportTab('annual','trips').click();
 await reports.locator('#trip-title').filter({hasText:chosenTrip}).waitFor();
 assert.equal(await reports.locator('[data-trip-day="1"]').getAttribute('aria-pressed'),'true');
 await reportTab('trips','annual').click();
 await reports.waitForFunction(()=>document.querySelector('#annual-body')?.getAttribute('aria-busy')==='false');
 const reopenedFocus=await reports.evaluate(()=>({id:document.activeElement?.id, selectFocused:document.activeElement===document.querySelector('#annual-year-select')}));
 assert.ok(reopenedFocus.id==='annual-title-choice'||reopenedFocus.id==='annual-review','re-entering review lands on a non-interactive title container or the dialog');
 assert.equal(reopenedFocus.selectFocused,false,'re-entering review does not auto-focus the year select');
 assert.equal(await review.locator('#annual-year-select').inputValue(),String(await reports.evaluate(()=>new Date().getFullYear())));
 await reports.setViewportSize({width:320,height:700});
 const yearBox=await heading.locator('#annual-year-select').boundingBox();
 const actionBox=await heading.locator('#annual-export').boundingBox();
 assert.ok(yearBox.x+yearBox.width<=actionBox.x && Math.abs(yearBox.y-actionBox.y)<10);
 assert.ok(await reports.locator('.report-download-label').evaluate(el=>getComputedStyle(el).display==='none'));
 await reportTab('annual','places').click();
 assert.equal(await reportTab('home','places').getAttribute('aria-current'),'page');
 await reports.setViewportSize({width:844,height:390});
 await reportTab('home','home').click();
 assert.equal(await reportTab('home','home').getAttribute('aria-current'),'page');
 await reports.close();

 // Restrict the period, then use the independent cross-library search to reach an old place without changing filters.
 const narrow=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,reducedMotion:'reduce'});
 await narrow.clock.setFixedTime(new Date(2026,5,14,12));
 await narrow.goto('http://127.0.0.1:'+port+'/');
 await narrow.locator('#events .event').first().waitFor();
 await capture(narrow,'narrow-320');
 await narrow.keyboard.press('/');
 assert.equal(await narrow.evaluate(()=>document.activeElement.id),'search');
 await narrow.click('#saved-views');
 assert.ok((await narrow.locator('#save-view button.primary').boundingBox()).height>=44);
 await narrow.keyboard.press('Escape');
 await narrow.click('#showsearch');
 const go=view=>narrow.locator('[data-mobile-view="home"] [data-mobile-target="'+view+'"]').click();
 await narrow.click('#timeline-range');
 await narrow.fill('#from','2026-01-03');
 await narrow.fill('#to','2026-01-03');
 await narrow.click('#timeline-range-form button[type=submit]');
 await go('places');
 assert.ok(await narrow.locator('#places-filter').isHidden(),'place filter stays hidden in the current scope');
 // Search spans the whole library even while the calendar only covers a single day.
 await setPlaceSearch(narrow,true);
 assert.equal(await narrow.locator('#places-search').getAttribute('aria-expanded'),'true','search expands');
 await narrow.fill('#insight-search','Park');
 const result=narrow.locator('.places-list [data-insight-open="Park"]');
 await result.waitFor();
 assert.match(await result.textContent(),/次/,'cross-scope search row shows the visit count');
 assert.doesNotMatch(await result.textContent(),/范围外/,'the row no longer shows an out-of-range label');
 assert.ok(await result.locator('.place-meta').evaluate(el=>el.scrollWidth<=el.clientWidth),'scope and date fit');
 await result.click();
  assert.deepEqual(
   (await narrow.locator('[data-visit-scope]').allTextContents()).map(text=>text.trim()),
   ['当前','全库'],
   'scope controls use only the two plain scope labels',
  );
  const detailSummary=await narrow.locator('.places-detail-summary').evaluate(el=>{
   const box=el.getBoundingClientRect(),range=el.querySelector('.places-detail-counts').getBoundingClientRect(),
    group=el.querySelector('.visit-scope').getBoundingClientRect(),dialog=el.closest('dialog');
   return {direction:getComputedStyle(el).flexDirection,rangeCenter:range.left+range.width/2,boxCenter:box.left+box.width/2,
    below:range.left>=group.right-1,overlap:range.left<group.right-1&&range.right>group.left+1&&range.top<group.bottom-1&&range.bottom>group.top+1,overflow:dialog.scrollWidth-dialog.clientWidth};
  });
  assert.equal(detailSummary.direction,'row','detail summary stacks the scope buttons above the range');
  assert.ok(detailSummary.below,'time range sits below the scope buttons');
  assert.ok(!detailSummary.overlap,'range and scope buttons do not overlap at 320px');
  assert.ok(detailSummary.overflow<=0,'place detail has no horizontal overflow at 320px');
 const detailLabels=await narrow.locator('.place-detail-data dt').allTextContents();
 assert.ok(detailLabels.indexOf('坐标')>=0&&detailLabels.indexOf('商圈')>=0,'detail shows coordinates and business area');
 assert.ok(detailLabels.indexOf('坐标')<detailLabels.indexOf('商圈'),'coordinates precede business area');
  assert.equal(await narrow.locator('[data-visit-scope="0"]').getAttribute('aria-pressed'),'true','main-page place dialog defaults to the calendar scope');
  assert.equal((await narrow.locator('#place-detail-body .places-detail-counts').textContent()).trim(),'—','empty current scope shows count and an em dash');
  assert.equal(await narrow.locator('[data-insight-event]').count(),0);
  await narrow.locator('[data-visit-scope="1"]').click();
  assert.equal(await narrow.locator('[data-insight-event]').count(),1);
  assert.match((await narrow.locator('#place-detail-body .places-detail-counts').textContent()).trim(),/^\d{4}\/\d{2}\/\d{2} 至 \d{4}\/\d{2}\/\d{2}$/,'full-library scope shows the unified count and range');
  await narrow.locator('[data-visit-scope="0"]').click();
  assert.equal(await narrow.locator('[data-insight-event]').count(),0);
 await narrow.click('#place-detail-close');
 await narrow.click('.places-list [data-insight-filter="Park"]');
 await go('home');
 await narrow.click('[data-suggest-filter]');
 await narrow.locator('#events .event').first().waitFor();
 await narrow.click('#app-toast button');
 await narrow.locator('[data-reset-event-filters]').waitFor();
 await narrow.click('[data-reset-event-filters]');
 await narrow.locator('#events .event').first().waitFor();
 assert.equal(await narrow.evaluate(()=>document.documentElement.scrollWidth),320);
 await narrow.close();
}
