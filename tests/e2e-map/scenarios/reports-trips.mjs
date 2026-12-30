import assert from 'node:assert/strict';

// Mobile report headings, trips and narrow layout (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runReportsTrips(ctx) {
 const {browser,capture,fixture,guardExternal,port,previewReady,setPlaceSearch} = ctx;
 // --- Mobile report headings and state across primary tabs ---
 const reports=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 const longTripTitle='长标题用来确认窄屏行程标题完整可读之旅';
 const tripFixtures=[['20260104','20260107','测试甲之旅'],['20250104','20250107','测试乙之旅'],['20240104','20240107',longTripTitle],['20230110','20230111','测试单日之旅']]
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
 const tripHeader=await reports.evaluate(()=>{
  const box=selector=>{const node=document.querySelector(selector);if(!node)return null;const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,center:r.x+r.width/2,right:r.right};};
  return {drawer:box('#toggle-drawer'),homeSettings:box('#toggle-settings'),share:box('#trip-share'),settings:box('#trip-settings'),prev:box('#trip-prev'),next:box('#trip-next'),title:box('.trip-title-choice'),dialog:box('#trip-dialog')};
 });
 assert.ok(tripHeader.share&&tripHeader.drawer&&Math.abs(tripHeader.share.x-tripHeader.drawer.x)<=1,'trip share sits at the home ranking left position');
 assert.ok(tripHeader.settings&&tripHeader.homeSettings&&Math.abs(tripHeader.settings.right-tripHeader.homeSettings.right)<=1,'trip settings reuses the right-side app settings position');
 assert.ok(Math.abs(tripHeader.title.center-tripHeader.dialog.center)<=3,'trip title stays centered on mobile');
 for(const key of ['share','settings','prev','next']){
  assert.ok(tripHeader[key]&&tripHeader[key].w>=44&&tripHeader[key].h>=44,key+' trip control meets the ~44px touch target');
 }
 await reports.locator('#trip-settings').tap();
 await reports.waitForFunction(()=>document.body.classList.contains('settings-open'));
 const tripSettingsOpen=await reports.evaluate(()=>{
  const drawer=document.querySelector('#settings-drawer'),close=document.querySelector('#close-settings-drawer'),scrim=document.querySelector('#drawer-scrim'),dialog=document.querySelector('#trip-dialog');
  const drawerStyle=getComputedStyle(drawer),drawerBox=drawer.getBoundingClientRect();
  const hit=document.elementFromPoint(Math.max(4,drawerBox.left/2),innerHeight/2);
  return {
   insideDrawer:drawer.parentElement===dialog,insideClose:close.parentElement===dialog,insideScrim:scrim.parentElement===dialog,
   visible:drawerStyle.visibility==='visible'&&drawerBox.width>0,focusInside:drawer.contains(document.activeElement),
   expanded:document.querySelector('#trip-settings').getAttribute('aria-expanded'),
   transition:drawerStyle.transitionDuration,animating:drawer.getAnimations().some(animation=>animation.constructor.name==='CSSTransition'),
   scrimVisible:scrim.checkVisibility&&scrim.checkVisibility(),scrimBackground:getComputedStyle(scrim).backgroundColor,
   scrimHit:hit?.id||hit?.className||hit?.tagName,
   blocked:[...dialog.children].filter(child=>child!==drawer&&child!==close&&child!==scrim).every(child=>child.inert),
  };
 });
 assert.equal(tripSettingsOpen.insideDrawer&&tripSettingsOpen.insideClose&&tripSettingsOpen.insideScrim,true,'trip settings opens the drawer and mask inside the trip page top layer');
 assert.equal(tripSettingsOpen.visible&&tripSettingsOpen.focusInside&&tripSettingsOpen.expanded,'true','trip settings opens the full app settings drawer above the trip page');
 assert.equal(tripSettingsOpen.transition,'0.18s','trip settings reuses the drawer slide transition');
 assert.equal(tripSettingsOpen.animating,true,'trip settings animates open instead of appearing instantly');
 assert.equal(tripSettingsOpen.scrimVisible&&tripSettingsOpen.scrimBackground==='rgba(28, 47, 36, 0.4)',true,'trip settings shows the shared semi-transparent mask above the trip page');
 assert.equal(tripSettingsOpen.scrimHit,'drawer-scrim','trip settings mask blocks clicks on the trip page behind it');
 assert.equal(tripSettingsOpen.blocked,true,'trip page controls stay inert while settings are open');
 await reports.locator('[data-settings-panel="appearance"]').click();
 assert.ok(await reports.locator('#settings-drawer [data-content="appearance"]').isVisible(),'settings tabs remain operable from the trip header');
 await reports.locator('#close-settings-drawer').click();
 await reports.waitForFunction(()=>!document.body.classList.contains('settings-open'));
 await reports.waitForFunction(()=>document.querySelector('#settings-drawer').parentElement===document.body&&document.querySelector('#drawer-scrim').parentElement===document.body);
 const tripSettingsClosed=await reports.evaluate(()=>{
  const dialog=document.querySelector('#trip-dialog'),drawer=document.querySelector('#settings-drawer');
  return {dialogOpen:dialog.open,drawerInBody:drawer.parentElement===document.body,closeInBody:document.querySelector('#close-settings-drawer').parentElement===document.body,scrimInBody:document.querySelector('#drawer-scrim').parentElement===document.body,scrimHidden:document.querySelector('#drawer-scrim').hidden,focus:document.activeElement?.id,expanded:document.querySelector('#trip-settings').getAttribute('aria-expanded'),contentInteractive:[...dialog.children].every(child=>!child.inert),drawerHidden:getComputedStyle(drawer).visibility==='hidden'};
 });
 assert.deepEqual(tripSettingsClosed,{dialogOpen:true,drawerInBody:true,closeInBody:true,scrimInBody:true,scrimHidden:true,focus:'trip-settings',expanded:'false',contentInteractive:true,drawerHidden:true},'closing trip settings returns to the trip page with focus and interaction restored');
 await reports.locator('#trip-share').click();
 await reports.locator('#report-preview-dialog[open]').waitFor();
 await reports.locator('#report-preview-close').waitFor();
 await reports.locator('#report-preview-close').click();
 await reports.locator('#report-preview-dialog').waitFor({state:'hidden'});
 assert.equal(await reports.evaluate(()=>document.activeElement?.id),'trip-share','closing trip preview restores focus to the share button');
 await reportTab('trips','home').tap();
 await reports.locator('#trip-dialog').waitFor({state:'hidden'});
 await reports.locator('#events').waitFor();
 await reportTab('home','trips').tap();
 await reports.locator('[data-trip-day="1"]').waitFor();
 await earlier.tap();
 assert.equal(await tripHeading.textContent(),'测试乙之旅');
 await earlier.tap();
 assert.equal(await tripHeading.textContent(),longTripTitle);
 assert.ok(await earlier.isEnabled()&&await later.isEnabled());
 await earlier.tap();
 assert.equal(await tripHeading.textContent(),'测试单日之旅');
 assert.ok(await earlier.isDisabled()&&await later.isEnabled());
 await later.tap();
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
 const singleIndex=await reports.locator('#trip-choice option').evaluateAll(options=>options.findIndex(option=>option.textContent.startsWith('测试单日之旅')));
 assert.ok(singleIndex>=0,'single-day trip is selectable');
 await reports.locator('#trip-choice').selectOption({index:singleIndex});
 const singleTrip=await reports.evaluate(()=>{
  const list=document.querySelector('#trip-locations');
  const summary=document.querySelector('#trip-summary');
  const group=list.querySelector('.trip-group');
  const summaryStyle=group?getComputedStyle(group.querySelector('summary')):null;
  const stop=list.querySelector('.trip-stop');
  const name=stop?.querySelector('.detail-text-action')?.getBoundingClientRect();
  const eye=stop?.querySelector('.trip-place-toggle')?.getBoundingClientRect();
  const label=group?.querySelector('.trip-group-label')?.textContent.trim();
  const count=group?.querySelector('.trip-group-count')?.textContent.trim();
   return {heading:document.querySelector('#trip-choice-title').textContent,summaryHidden:summary.hidden,summaryText:summary.textContent.trim(),groups:list.querySelectorAll('.trip-group').length,label,count,sticky:summaryStyle?.position,summaryLabelX:group?.querySelector('.trip-group-label')?.getBoundingClientRect().x,stopNameX:name?.x,eyeW:eye?.width,eyeH:eye?.height,rowH:stop?.getBoundingClientRect().height};
 });
 assert.equal(singleTrip.heading,'测试单日之旅');
 assert.equal(singleTrip.summaryHidden,true,'single-day trip does not repeat a date container without partners');
 assert.equal(singleTrip.summaryText,'');
 assert.equal(singleTrip.groups,1);
 assert.equal(singleTrip.label,'1月10日（周二）','single-day heading omits the day ordinal');
 assert.equal(singleTrip.count,'2个地点');
 assert.equal(singleTrip.sticky,'sticky');
 assert.ok(singleTrip.eyeW>=44&&singleTrip.eyeH>=44,'trip eye toggle meets the ~44px touch target');
 assert.ok(
   singleTrip.rowH>=44&&Math.abs(singleTrip.stopNameX-singleTrip.summaryLabelX)<=1,
  'trip place rows align with the day summary inset '+
    JSON.stringify({rowH:singleTrip.rowH,stopNameX:singleTrip.stopNameX,summaryLabelX:singleTrip.summaryLabelX,eyeW:singleTrip.eyeW,eyeH:singleTrip.eyeH}),
 );
 await reports.locator('#trip-choice').selectOption({index:1});
 await reports.locator('[data-trip-day="1"]').click();
 await reportTab('trips','annual').click();
 await reports.waitForFunction(()=>document.querySelector('#annual-year-select')?.disabled===false,null,{timeout:15000});
 const annualFocus=await reports.evaluate(()=>({id:document.activeElement?.id, selectFocused:document.activeElement===document.querySelector('#annual-year-select'), pressed:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length}));
 assert.ok(annualFocus.id==='annual-title-choice'||annualFocus.id==='annual-review','review opens on a non-interactive title container or the dialog');
 assert.equal(annualFocus.selectFocused,false,'year select is not auto-focused on open');
 assert.equal(annualFocus.pressed,0,'review opens on the overview without a selected metric tab');
 const review=reports.locator('#annual-review');
 const heading=review.locator('.report-page-heading');
 const annualHeader=await reports.evaluate(()=>{
  const box=selector=>{const node=document.querySelector(selector);if(!node)return null;const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,center:r.x+r.width/2,right:r.right};};
  return {drawer:box('#toggle-drawer'),homeSettings:box('#toggle-settings'),share:box('#annual-export'),settings:box('#annual-settings'),prev:box('#annual-prev'),next:box('#annual-next'),title:box('#annual-year-select'),year:box('.annual-year'),dialog:box('#annual-review')};
 });
 assert.ok(annualHeader.share&&annualHeader.drawer&&Math.abs(annualHeader.share.x-annualHeader.drawer.x)<=1,'annual share sits at the home ranking left position');
 assert.ok(annualHeader.settings&&annualHeader.homeSettings&&Math.abs(annualHeader.settings.right-annualHeader.homeSettings.right)<=1,'annual settings reuses the right-side app settings position');
 assert.ok(Math.abs(annualHeader.year.center-annualHeader.dialog.center)<=3,'annual title stays centered on mobile');
 for(const key of ['share','settings','prev','next']){
  assert.ok(annualHeader[key]&&annualHeader[key].w>=44&&annualHeader[key].h>=44,key+' annual control meets the ~44px touch target');
 }
 await reports.locator('#annual-settings').tap();
 await reports.waitForFunction(()=>document.body.classList.contains('settings-open'));
 const annualSettingsOpen=await reports.evaluate(()=>{
  const drawer=document.querySelector('#settings-drawer'),close=document.querySelector('#close-settings-drawer'),scrim=document.querySelector('#drawer-scrim'),dialog=document.querySelector('#annual-review');
  const drawerStyle=getComputedStyle(drawer),drawerBox=drawer.getBoundingClientRect();
  const hit=document.elementFromPoint(Math.max(4,drawerBox.left/2),innerHeight/2);
  return {
   insideDrawer:drawer.parentElement===dialog,insideClose:close.parentElement===dialog,insideScrim:scrim.parentElement===dialog,
   visible:drawerStyle.visibility==='visible'&&drawerBox.width>0,focusInside:drawer.contains(document.activeElement),
   expanded:document.querySelector('#annual-settings').getAttribute('aria-expanded'),
   transition:drawerStyle.transitionDuration,animating:drawer.getAnimations().some(animation=>animation.constructor.name==='CSSTransition'),
   scrimVisible:scrim.checkVisibility&&scrim.checkVisibility(),scrimBackground:getComputedStyle(scrim).backgroundColor,
   scrimHit:hit?.id||hit?.className||hit?.tagName,
   blocked:[...dialog.children].filter(child=>child!==drawer&&child!==close&&child!==scrim).every(child=>child.inert),
  };
 });
 assert.equal(annualSettingsOpen.insideDrawer&&annualSettingsOpen.insideClose&&annualSettingsOpen.insideScrim,true,'annual settings opens the drawer and mask inside the annual page top layer');
 assert.equal(annualSettingsOpen.visible&&annualSettingsOpen.focusInside&&annualSettingsOpen.expanded,'true','annual settings opens the full app settings drawer above the annual page');
 assert.equal(annualSettingsOpen.transition,'0.18s','annual settings reuses the drawer slide transition');
 assert.equal(annualSettingsOpen.animating,true,'annual settings animates open instead of appearing instantly');
 assert.equal(annualSettingsOpen.scrimVisible&&annualSettingsOpen.scrimBackground==='rgba(28, 47, 36, 0.4)',true,'annual settings shows the shared semi-transparent mask above the annual page');
 assert.equal(annualSettingsOpen.scrimHit,'drawer-scrim','annual settings mask blocks clicks on the annual page behind it');
 assert.equal(annualSettingsOpen.blocked,true,'annual page controls stay inert while settings are open');
 await reports.keyboard.press('Escape');
 await reports.waitForFunction(()=>!document.body.classList.contains('settings-open'));
 await reports.waitForFunction(()=>document.querySelector('#settings-drawer').parentElement===document.body&&document.querySelector('#drawer-scrim').parentElement===document.body);
 const annualSettingsClosed=await reports.evaluate(()=>{
  const dialog=document.querySelector('#annual-review'),drawer=document.querySelector('#settings-drawer');
  return {dialogOpen:dialog.open,drawerInBody:drawer.parentElement===document.body,closeInBody:document.querySelector('#close-settings-drawer').parentElement===document.body,scrimInBody:document.querySelector('#drawer-scrim').parentElement===document.body,scrimHidden:document.querySelector('#drawer-scrim').hidden,focus:document.activeElement?.id,expanded:document.querySelector('#annual-settings').getAttribute('aria-expanded'),contentInteractive:[...dialog.children].every(child=>!child.inert),drawerHidden:getComputedStyle(drawer).visibility==='hidden'};
 });
 assert.deepEqual(annualSettingsClosed,{dialogOpen:true,drawerInBody:true,closeInBody:true,scrimInBody:true,scrimHidden:true,focus:'annual-settings',expanded:'false',contentInteractive:true,drawerHidden:true},'Escape closes annual settings only and returns focus and interaction to the annual page');
 await reports.locator('#annual-export').click();
 await reports.locator('#report-preview-dialog[open]').waitFor();
 await previewReady(reports,1080,1080,'数据洞察');
 assert.match(await reports.locator('#report-preview-position').textContent(),/数据洞察/,'annual header share opens the annual data insight preview');
 await reports.locator('#report-preview-close').click();
 await reports.locator('#report-preview-dialog').waitFor({state:'hidden'});
 assert.equal(await reports.evaluate(()=>document.activeElement?.id),'annual-export','closing annual preview restores focus to the share button');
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
 const settingsBox=await heading.locator('#annual-settings').boundingBox();
 assert.ok(actionBox.x+actionBox.width<=yearBox.x && yearBox.x+yearBox.width<=settingsBox.x && Math.abs(yearBox.y-actionBox.y)<12,'320px review header keeps share left, title center and settings right');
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
   const buttons=[...el.querySelectorAll('.visit-scope button')].map(button=>button.getBoundingClientRect().height);
   const rangeStyle=getComputedStyle(el.querySelector('.places-detail-range'));
   return {direction:getComputedStyle(el).flexDirection,rangeCenter:range.left+range.width/2,boxCenter:box.left+box.width/2,
    below:range.left>=group.right-1,wrapped:range.top>=group.bottom-1&&Math.abs(range.left-group.left)<=1,
    overlap:range.left<group.right-1&&range.right>group.left+1&&range.top<group.bottom-1&&range.bottom>group.top+1,overflow:dialog.scrollWidth-dialog.clientWidth,
    summaryHeight:box.height,scopeHeight:group.height,rangeHeight:range.height,buttons,
    rangeFontSize:rangeStyle.fontSize,rangeWeight:rangeStyle.fontWeight,rangeBackground:rangeStyle.backgroundColor,
    rangeBorder:rangeStyle.borderTopWidth,rangePadding:rangeStyle.padding,
    inside:group.left>=box.left-1&&group.right<=box.right+1&&range.left>=box.left-1&&range.right<=box.right+1&&range.top>=box.top-1&&range.bottom<=box.bottom+1};
  });
  assert.equal(detailSummary.direction,'row','detail summary keeps scope and range on one compact row');
  assert.ok(detailSummary.wrapped,'320px time range wraps below the scope buttons without hugging the right edge');
  assert.ok(!detailSummary.below,'320px time range is not squeezed to the right of the scope buttons');
  assert.ok(!detailSummary.overlap,'range and scope buttons do not overlap at 320px');
  assert.ok(detailSummary.overflow<=0,'place detail has no horizontal overflow at 320px');
  assert.ok(detailSummary.scopeHeight<=38&&detailSummary.buttons.every(height=>height>=32&&height<=34)&&detailSummary.rangeHeight>=20&&detailSummary.rangeHeight<=24,'320px place popup controls stay compact');
  assert.equal(detailSummary.rangeFontSize,'15px','320px place time range uses normal body text size');
  assert.equal(detailSummary.rangeWeight,'600','320px place time range uses bold plain text');
  assert.equal(detailSummary.rangeBackground,'rgba(0, 0, 0, 0)','320px place time range has no capsule background');
  assert.equal(detailSummary.rangeBorder,'0px','320px place time range has no capsule border');
  assert.equal(detailSummary.rangePadding,'0px','320px place time range has no capsule padding');
  assert.ok(detailSummary.summaryHeight<=74&&detailSummary.inside,'320px popup summary contains the wrapped range inside the dialog');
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

 // Day tabs: a five-day trip shows overview and all five dates at 320/390 without clipping,
 // while longer trips keep horizontal scrolling, readable tab widths and auto-located selection.
 const tripBlock=(uid,start,end,title,places)=>['BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,
  'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:'+places[0],
  'DESCRIPTION:'+places.map((place,index)=>(index?'\\n':'')+'Day '+(index+1)+'\\nPlace: '+place).join(''),'END:VEVENT'].join('\r\n');
 const tabTrips=[
  tripBlock('tabs-five','20260501','20260506','测试五日之旅',['Museum','Park','Museum','Park','Museum']),
  tripBlock('tabs-cross','20251229','20260103','测试跨年五日之旅',['Museum','Park','Museum','Park','Museum']),
  tripBlock('tabs-long','20260601','20260611','测试十日之旅',Array.from({length:10},(_,index)=>index%2?'Park':'Museum')),
 ].join('\r\n');
 const tabsFixture=fixture.replace('END:VCALENDAR',tabTrips+'\r\nEND:VCALENDAR');
 const tabsPage=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await tabsPage.clock.setFixedTime(new Date(2026,5,14,12));
 await guardExternal(tabsPage);
 await tabsPage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:tabsFixture}));
 await tabsPage.goto('http://127.0.0.1:'+port+'/');
 await tabsPage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
 await tabsPage.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="trips"]').click();
 await tabsPage.locator('#trip-dialog[open]').waitFor();
 await tabsPage.locator('#trip-locations .trip-group').first().waitFor();
 const readTabs=()=>tabsPage.evaluate(()=>{
  const nav=document.querySelector('#trip-day-nav'),tabs=document.querySelector('#trip-day-tabs');
  const navRect=nav.getBoundingClientRect();
  const buttons=[...tabs.querySelectorAll('button')].map(button=>{
   const rect=button.getBoundingClientRect();
   const short=button.querySelector('.trip-date-short')?.getBoundingClientRect();
   return {label:button.getAttribute('aria-label')||button.textContent.trim(),active:button.classList.contains('active'),
    pressed:button.getAttribute('aria-pressed'),left:rect.left,right:rect.right,width:rect.width,
    inside:rect.left>=navRect.left-1&&rect.right<=navRect.right+1,
    clipped:button.scrollWidth>button.clientWidth+1||Boolean(short&&short.width&&(short.left<rect.left-0.5||short.right>rect.right+0.5))};
  });
  const active=buttons.find(button=>button.active);
  const indicator=getComputedStyle(tabs,'::before');
  return {clientWidth:nav.clientWidth,scrollWidth:nav.scrollWidth,scrollLeft:nav.scrollLeft,buttons,active,
   overlap:buttons.slice(1).some((button,index)=>buttons[index].right>button.left+0.5),
   indicatorWidth:parseFloat(indicator.width),indicatorTransform:indicator.transform};
 });
 const chooseTrip=async prefix=>{
  const index=await tabsPage.locator('#trip-choice option').evaluateAll((options,prefix)=>options.findIndex(option=>option.textContent.startsWith(prefix)),prefix);
  assert.ok(index>=0,prefix+' is selectable');
  await tabsPage.locator('#trip-choice').selectOption({index});
  await tabsPage.waitForFunction(prefix=>document.querySelector('#trip-choice-title')?.textContent===prefix,prefix);
  await tabsPage.waitForTimeout(160);
 };
 await chooseTrip('测试五日之旅');
 let tabState=await readTabs();
 assert.equal(tabState.buttons.length,6,'five-day trip shows overview and five dates');
 assert.ok(tabState.scrollWidth<=tabState.clientWidth+1,'five-day tabs fit at 390');
 assert.ok(tabState.buttons.every(button=>button.inside&&!button.clipped),'all five dates are fully visible at 390');
 assert.ok(!tabState.overlap,'five-day tabs do not overlap');
 assert.ok(tabState.active?.inside&&tabState.active.pressed==='true','selected overview stays visible');
 await tabsPage.locator('#trip-day-tabs button').last().click();
 await tabsPage.waitForTimeout(160);
 tabState=await readTabs();
 assert.ok(tabState.active?.label.includes('第5天')&&tabState.active.label.includes('5月5日'),'fifth day is selectable');
 assert.ok(tabState.active.inside&&tabState.active.pressed==='true','selected fifth day stays visible');
 assert.ok(Math.abs(tabState.indicatorWidth-tabState.active.width)<=1.5,'selected indicator covers the active day tab');
 assert.notEqual(tabState.indicatorTransform,'matrix(1, 0, 0, 1, 0, 0)','selected indicator moves to the active day tab');
 await chooseTrip('测试跨年五日之旅');
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth<=tabState.clientWidth+1&&tabState.buttons.every(button=>button.inside&&!button.clipped),'double-digit month and day tabs fit fully at 390');
 assert.ok(tabState.buttons.some(button=>button.label.includes('12月29日'))&&tabState.buttons.some(button=>button.label.includes('1月2日')),'cross-year double-digit dates render');
 await tabsPage.locator('#trip-day-tabs button').nth(1).click();
 await tabsPage.waitForTimeout(140);
 tabState=await readTabs();
 assert.ok(tabState.active?.label.includes('12月29日')&&tabState.active.inside&&tabState.active.pressed==='true','double-digit day tab stays selected and visible');
 await chooseTrip('测试十日之旅');
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth>tabState.clientWidth+1,'long trip keeps horizontal scrolling');
 assert.ok(tabState.buttons.every(button=>button.width>=62),'long trip tabs keep readable minimum width');
 const lastLongTab=tabState.buttons.length-1;
 assert.ok(!tabState.buttons[lastLongTab].inside,'last long-trip day starts offscreen');
 await tabsPage.locator('#trip-day-tabs button').last().click();
 await tabsPage.waitForTimeout(180);
 tabState=await readTabs();
 assert.ok(tabState.scrollLeft>0,'selecting the last long-trip day auto-scrolls the tab bar');
 assert.equal(tabState.buttons[lastLongTab].active,true);
 assert.ok(tabState.buttons[lastLongTab].inside&&tabState.buttons[lastLongTab].pressed==='true','auto-located selected day is fully visible');
 await chooseTrip('测试五日之旅');
 await chooseTrip('测试十日之旅');
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth>tabState.clientWidth+1&&tabState.buttons.every(button=>button.width>=62),'switching trips preserves long-trip scrolling and tab width');
 await tabsPage.setViewportSize({width:320,height:700});
 await tabsPage.waitForTimeout(160);
 await chooseTrip('测试五日之旅');
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth<=tabState.clientWidth+1,'five-day tabs fit at 320');
 assert.ok(tabState.buttons.every(button=>button.inside&&!button.clipped),'all five dates are fully visible at 320');
 assert.ok(!tabState.overlap,'320px tabs do not overlap');
 await tabsPage.locator('#trip-day-tabs button').last().click();
 await tabsPage.waitForTimeout(150);
 tabState=await readTabs();
 assert.ok(tabState.active?.label.includes('第5天')&&tabState.active.inside&&tabState.active.pressed==='true','selected fifth day stays visible at 320');
 await chooseTrip('测试跨年五日之旅');
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth<=tabState.clientWidth+1&&tabState.buttons.every(button=>button.inside&&!button.clipped),'double-digit month and day tabs fit fully at 320');
 await tabsPage.emulateMedia({colorScheme:'dark'});
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth<=tabState.clientWidth+1&&tabState.buttons.every(button=>button.inside&&!button.clipped),'five-day tabs stay fully visible in dark mode at 320');
 await tabsPage.emulateMedia({colorScheme:'light'});
 await tabsPage.setViewportSize({width:1280,height:900});
 await tabsPage.waitForTimeout(180);
 await chooseTrip('测试五日之旅');
 tabState=await readTabs();
 assert.equal(tabState.buttons.length,6,'desktop five-day trip keeps overview and five dates');
 assert.ok(tabState.buttons.every(button=>button.inside)&&!tabState.overlap,'desktop five-day tabs stay fully visible without overlap');
 await chooseTrip('测试十日之旅');
 tabState=await readTabs();
 assert.ok(tabState.scrollWidth>tabState.clientWidth+1&&tabState.buttons.every(button=>button.width>=72),'desktop long trip keeps scrolling and readable width');
 await tabsPage.close();
}
