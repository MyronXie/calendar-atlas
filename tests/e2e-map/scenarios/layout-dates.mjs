import assert from 'node:assert/strict';

// Layout and date min/max bounds.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runLayoutDates(ctx) {
 const {browser,origin} = ctx;
  const pad=value=>String(value).padStart(2,'0');
  const layoutRows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic layout and dates//EN'];
  layoutRows.push(
   'BEGIN:VEVENT','UID:layout-earliest','DTSTART:20220609T160000Z','DTEND:20220609T170000Z','SUMMARY:最早本地日','LOCATION:Layout place 0','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-allday','DTSTART;VALUE=DATE:20220610','DTEND;VALUE=DATE:20220611','SUMMARY:最早全天','LOCATION:Layout place 1','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-cross','DTSTART:20220611T100000Z','DTEND:20220613T100000Z','SUMMARY:跨日事件','LOCATION:Layout place 2','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-cancelled','DTSTART:20210101T100000Z','STATUS:CANCELLED','SUMMARY:已取消旧事件','LOCATION:Layout place 3','END:VEVENT',
   'BEGIN:VEVENT','UID:layout-future','DTSTART:20300101T100000Z','SUMMARY:未来事件','LOCATION:Layout place 4','END:VEVENT',
  );
  for(let i=0;i<80;i++){
   const day=new Date(Date.UTC(2026,4,1+(i%45)));
   const date=day.getUTCFullYear()+pad(day.getUTCMonth()+1)+pad(day.getUTCDate());
   layoutRows.push('BEGIN:VEVENT','UID:layout-'+i,'DTSTART;VALUE=DATE:'+date,'DTEND;VALUE=DATE:'+date,'SUMMARY:合成布局事件 '+i,'LOCATION:Layout place '+(i%48),'DESCRIPTION:Partner: Layout partner '+(i%4),'END:VEVENT');
  }
  layoutRows.push('END:VCALENDAR');
  const layoutIcs=layoutRows.join('\r\n');
  const layoutPlaces=Array.from({length:48},(_,i)=>({
   location:'Layout place '+i,address:'合成地址 '+(i+1),adcode:'',lat:String(31.2+(i%8)*0.02),lon:String(121.4+(i%6)*0.02),datum:'wgs84',type:'other',valid:'',aliases:'',business_area:'',
  }));
  const routeLayout=async(p,getBody)=>{
   await p.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:getBody()}));
   await p.route('**/api/places',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.places=[...(data.places||[]),...layoutPlaces];
    await route.fulfill({response,json:data});
   });
  };
  const rootMetrics=p=>p.evaluate(()=>{
   const root=document.documentElement;
   window.scrollTo({top:99999,behavior:'instant'});
   const scrollY=window.scrollY;
   window.scrollTo({top:0,behavior:'instant'});
   const box=selector=>{
    const el=document.querySelector(selector);
    return el?{scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollTop:el.scrollTop}:null;
   };
   return {scrollHeight:root.scrollHeight,innerHeight,scrollY,overview:box('.home-overview'),placesPane:box('.places-pane'),eventList:box('#eventlist-body'),placesScroll:box('#places .places-scroll')};
  });
  const assertNoRootScroll=async(p,label)=>{
   const metrics=await rootMetrics(p);
   assert.ok(metrics.scrollHeight<=metrics.innerHeight+1,label+': desktop root scroll range stays within the viewport: '+JSON.stringify(metrics));
   assert.equal(metrics.scrollY,0,label+': desktop window cannot scroll into blank space');
   return metrics;
  };
  const page=await browser.newPage({viewport:{width:1440,height:900},timezoneId:'Asia/Shanghai'});
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date('2026-06-14T04:00:00Z'));
  let calendarBody=layoutIcs;
  await routeLayout(page,()=>calendarBody);
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
  await page.locator('#events .event').first().waitFor();
  await page.locator('#places [data-insight-open]').first().waitFor({timeout:12000});
  assert.equal(await page.locator('#from').getAttribute('min'),'2022-06-10','range start min uses the earliest valid event local date');
  assert.equal(await page.locator('#from').getAttribute('max'),'2026-06-14','range start max uses the latest valid event local date');
  assert.equal(await page.locator('#to').getAttribute('max'),'2026-06-14','range end max shares the same upper bound');
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),'2022-06-10','annual custom start shares the same min date');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),'2026-06-14','annual custom start shares the same max date');
  assert.equal(await page.locator('#annual-range-to').getAttribute('max'),'2026-06-14','annual custom end shares the same max date');
  const initial=await assertNoRootScroll(page,'initial desktop');
  assert.ok(initial.overview.scrollHeight>initial.overview.clientHeight+50,'long event content still scrolls inside the overview');
  assert.ok(initial.placesPane.scrollHeight>initial.placesPane.clientHeight+50,'long place list still scrolls inside the places pane');
  const placesPaneEnd=await page.evaluate(()=>{
   const pane=document.querySelector('.places-pane');
   const rows=[...document.querySelectorAll('#places [data-insight-open]')];
   const last=rows.at(-1);
   pane.scrollTop=pane.scrollHeight;
   const paneBox=pane.getBoundingClientRect(),lastBox=last.getBoundingClientRect();
   return {rows:rows.length,scrollTop:pane.scrollTop,max:pane.scrollHeight-pane.clientHeight,reachable:lastBox.top>=paneBox.top-1&&lastBox.bottom<=paneBox.bottom+1};
  });
  assert.ok(placesPaneEnd.rows>10&&placesPaneEnd.scrollTop>0,'place pane reaches its own scroll range');
  assert.ok(Math.abs(placesPaneEnd.scrollTop-placesPaneEnd.max)<=2&&placesPaneEnd.reachable,'place list reaches its last item without root overflow');
  await assertNoRootScroll(page,'after place pane scroll');
  await page.locator('#collapse-timeline').click();
  await page.waitForFunction(()=>!document.querySelector('#timeline-body').hidden);
  await page.waitForTimeout(250);
  const timelineExpanded=await assertNoRootScroll(page,'timeline expanded');
  assert.ok(timelineExpanded.eventList.scrollHeight>timelineExpanded.eventList.clientHeight+50,'timeline expansion gives the event list its own scroll');
  const eventEnd=await page.evaluate(()=>{
   const list=document.querySelector('#eventlist-body');
   const events=[...document.querySelectorAll('#events .event')];
   const last=events.at(-1);
   list.scrollTop=list.scrollHeight;
   const listBox=list.getBoundingClientRect(),lastBox=last.getBoundingClientRect();
   return {scrollTop:list.scrollTop,max:list.scrollHeight-list.clientHeight,reachable:lastBox.top>=listBox.top-1&&lastBox.bottom<=listBox.bottom+1};
  });
  assert.ok(eventEnd.scrollTop>0&&Math.abs(eventEnd.scrollTop-eventEnd.max)<=2&&eventEnd.reachable,'event list reaches its last item without root overflow');
  await assertNoRootScroll(page,'after event list scroll');
  await page.locator('#collapse-map').click();
  await page.waitForFunction(()=>!document.querySelector('#map-body').hidden);
  await page.waitForFunction(()=>document.querySelector('#map .leaflet-control-zoom-in'),null,{timeout:8000});
  const mapZoom=page.locator('#map .leaflet-control-zoom-in');
  assert.equal(await mapZoom.count(),1,'map zoom control stays available in the desktop split layout');
  await mapZoom.click();
  const bothExpanded=await assertNoRootScroll(page,'map expanded');
  assert.ok(bothExpanded.placesScroll.scrollHeight>bothExpanded.placesScroll.clientHeight+50,'map expansion gives the places list its own scroll');
  const placesEnd=await page.evaluate(()=>{
   const list=document.querySelector('#places .places-scroll');
   const rows=[...document.querySelectorAll('#places [data-insight-open]')];
   const last=rows.at(-1);
   list.scrollTop=list.scrollHeight;
   const listBox=list.getBoundingClientRect(),lastBox=last.getBoundingClientRect();
   return {scrollTop:list.scrollTop,max:list.scrollHeight-list.clientHeight,reachable:lastBox.top>=listBox.top-1&&lastBox.bottom<=listBox.bottom+1};
  });
  assert.ok(placesEnd.scrollTop>0&&Math.abs(placesEnd.scrollTop-placesEnd.max)<=2&&placesEnd.reachable,'places list reaches its last item without root overflow');
  await assertNoRootScroll(page,'after places list scroll');
  const anchoredScroll=await page.evaluate(()=>({
   events:document.querySelector('#eventlist-body').scrollTop,
   places:document.querySelector('#places .places-scroll').scrollTop,
  }));
  await page.locator('#places [data-insight-open]').last().click();
  await page.waitForSelector('#place-detail-dialog[open]');
  await page.locator('#place-detail-close').click();
  await page.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
  await assertNoRootScroll(page,'after place pop-up');
  assert.equal(await page.locator('#eventlist-body').evaluate(node=>node.scrollTop),anchoredScroll.events,'closing a place pop-up keeps the event list scroll');
  assert.equal(await page.locator('#places .places-scroll').evaluate(node=>node.scrollTop),anchoredScroll.places,'closing a place pop-up keeps the places list scroll');
  await page.locator('#annual').click();
  await page.waitForSelector('#annual-review[open]');
  await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat'));
  await page.evaluate(()=>{document.querySelector('#annual-review').scrollTop=260;});
  await page.locator('#annual-close').click();
  await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open);
  await assertNoRootScroll(page,'after annual review');
  assert.equal(await page.locator('#eventlist-body').evaluate(node=>node.scrollTop),anchoredScroll.events,'closing the annual review keeps the event list scroll');
  assert.equal(await page.locator('#places .places-scroll').evaluate(node=>node.scrollTop),anchoredScroll.places,'closing the annual review keeps the places list scroll');
  await page.setViewportSize({width:1440,height:500});
  await page.waitForTimeout(300);
  const shortWindow=await assertNoRootScroll(page,'short desktop window');
  assert.ok(shortWindow.eventList.scrollHeight>shortWindow.eventList.clientHeight+50,'short desktop window keeps the list scroll');
  await page.setViewportSize({width:1440,height:900});
  await page.waitForTimeout(200);
  for(const [label,options,checkMobile] of [
   ['mobile',{viewport:{width:390,height:844},hasTouch:true,isMobile:true},true],
   ['stacked zoomed desktop',{viewport:{width:1024,height:768}},false],
  ]){
   const other=await browser.newPage(options);
   other.setDefaultTimeout(8000);
   await other.clock.setFixedTime(new Date('2026-06-14T04:00:00Z'));
   await routeLayout(other,()=>layoutIcs);
   await other.goto(origin);
   await other.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await other.locator('#events .event').first().waitFor();
   const layout=await other.evaluate(()=>{
    const root=document.documentElement;
    window.scrollTo({top:99999,behavior:'instant'});
    const scrollY=window.scrollY;
    window.scrollTo({top:0,behavior:'instant'});
    const nav=document.querySelector('.mobile-nav[data-mobile-view="home"]');
    return {scrollHeight:root.scrollHeight,innerHeight,scrollY,navPosition:nav?getComputedStyle(nav).position:''};
   });
   assert.ok(layout.scrollHeight>layout.innerHeight+1,label+' keeps legitimate page scroll range');
   assert.ok(layout.scrollY>0,label+' can still scroll its page content');
   if(checkMobile) assert.equal(layout.navPosition,'fixed','mobile bottom navigation stays fixed');
   await other.close();
  }
  // Range start clamping, equal boundary, saved-view restore and refresh/empty updates.
  await page.locator('#timeline-range').click();
  await page.waitForSelector('#timeline-range-dialog[open]');
  await page.fill('#from','2024-01-01');
  await page.fill('#to','2024-12-31');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2024/01/01~2024/12/31');
  assert.equal(await page.locator('#from').getAttribute('min'),'2022-06-10','narrowing the current range never raises the calendar min');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-09');
  await page.fill('#to','2022-06-20');
  await page.locator('#from').dispatchEvent('change');
  assert.equal(await page.locator('#from').inputValue(),'2022-06-10','manual earlier start clamps to the min date');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2022/06/20');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-01');
  await page.fill('#to','2022-06-20');
  await page.locator('#from').blur();
  assert.equal(await page.locator('#from').inputValue(),'2022-06-10','blurring a typed earlier start clamps to the min date');
  await page.locator('#timeline-range-cancel').click();
  await page.locator('#timeline-range').click();
  await page.waitForSelector('#timeline-range-dialog[open]');
  assert.deepEqual((await page.locator('.timeline-range-fields label').allInnerTexts()).map(text=>text.trim()),['开始日期','结束日期'],'range dialog labels use the shared start/end wording');
  assert.match(await page.locator('#range-draft-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'opening the range dialog shows the effective bounds');
  assert.equal(await page.locator('[data-range-day="2022-06-09"]').isDisabled(),true,'calendar days before min are disabled');
  assert.equal(await page.locator('[data-range-day="2022-06-09"]').getAttribute('aria-disabled'),'true','out-of-range calendar days expose aria-disabled');
  assert.equal(await page.locator('#range-month-prev').isDisabled(),true,'previous month is disabled in the min month');
  assert.equal(await page.locator('[data-range-day="2022-06-11"]').isDisabled(),false,'in-range calendar days stay selectable');
  await page.locator('[data-range-day="2022-06-11"]').click();
  assert.match(await page.locator('#range-draft-status').textContent(),/已选 2022\/06\/11/,'first calendar endpoint shows the anchor prompt');
  await page.locator('[data-range-day="2022-06-11"]').focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.rangeDay),'2022-06-10','arrow key stops on the earliest selectable date');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.rangeDay),'2022-06-10','arrow key never focuses a date before min');
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2022-06-10','2022-06-20'],'keyboard navigation never selects an out-of-range date');
  await page.locator('[data-range-day="2022-06-13"]').click();
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2022-06-11','2022-06-13'],'in-range calendar endpoints fill the range');
  await page.locator('#timeline-range-cancel').click();
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-10');
  await page.fill('#to','2022-06-10');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2022/06/10');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-01');
  await page.fill('#to','2022-06-05');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2022/06/10');
  assert.equal(await page.locator('#timeline-range-error').isVisible(),false,'clamping a wholly early range keeps a valid start/end order');
  await page.locator('#timeline-range').click();
  await page.fill('#from','2022-06-10');
  await page.fill('#to','2030-01-01');
  assert.equal(await page.locator('#to').inputValue(),'2026-06-14','typing or pasting a late end clamps to the max date');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2026/06/14');
  await page.locator('#timeline-range').click();
  await page.fill('#to','2026-01-01');
  await page.fill('#from','2030-01-01');
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2026-06-14','2026-06-14'],'clamping a late start does not invert start and end');
  await page.locator('#timeline-range-form button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2026/06/14~2026/06/14');
  await page.locator('#timeline-range').click();
  await page.waitForSelector('#timeline-range-dialog[open]');
  assert.equal(await page.locator('[data-range-day="2026-06-20"]').isDisabled(),true,'calendar days after max are disabled');
  assert.equal(await page.locator('[data-range-day="2026-06-20"]').getAttribute('aria-disabled'),'true');
  assert.equal(await page.locator('#range-month-next').isDisabled(),true,'next month is disabled in the max month');
  assert.equal(await page.locator('[data-range-day="2026-06-14"]').isDisabled(),false,'the max date stays selectable');
  await page.locator('[data-range-day="2026-06-10"]').click();
  assert.match(await page.locator('#range-draft-status').textContent(),/已选 2026\/06\/10/,'calendar selection starts from an in-range day');
  await page.locator('[data-range-day="2026-06-13"]').click();
  assert.deepEqual([await page.locator('#from').inputValue(),await page.locator('#to').inputValue()],['2026-06-10','2026-06-13'],'upper calendar selection fills the range without inversion');
  await page.locator('#timeline-range-cancel').click();
  await page.locator('#annual').click();
  await page.waitForSelector('#annual-review[open]');
  await page.waitForFunction(()=>!document.querySelector('#annual-year-select')?.disabled);
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),'2022-06-10','annual custom start keeps the shared min');
  await page.locator('#annual-year-select').selectOption('range');
  await page.waitForFunction(()=>!document.querySelector('#annual-range-controls').hidden);
  assert.deepEqual((await page.locator('.annual-range-dates label').allInnerTexts()).map(text=>text.trim()),['开始日期','结束日期'],'annual custom labels use the shared start/end wording');
  const dateFieldStyles=await page.evaluate(()=>{
   const read=selector=>{
    const label=document.querySelector(selector),input=label?.querySelector('input');
    if(!label||!input)return null;
    const labelStyle=getComputedStyle(label),inputStyle=getComputedStyle(input);
    return {display:labelStyle.display,fontSize:labelStyle.fontSize,color:labelStyle.color,rowGap:labelStyle.rowGap,marginTop:labelStyle.marginTop,inputMarginTop:inputStyle.marginTop};
   };
   return {range:read('.timeline-range-fields label'),annual:read('.annual-range-dates label')};
  });
  assert.deepEqual(dateFieldStyles.annual,dateFieldStyles.range,'annual custom date labels reuse the range field typography and layout');
  assert.equal(dateFieldStyles.annual.inputMarginTop,'0px','date inputs do not stack an extra margin below the label gap');
  assert.match(await page.locator('#annual-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'annual custom mode shows the effective bounds');
  await page.locator('#annual-range-from').fill('2022-06-09');
  await page.locator('#annual-range-to').fill('2022-06-20');
  await page.locator('#annual-range-from').dispatchEvent('change');
  assert.equal(await page.locator('#annual-range-from').inputValue(),'2022-06-10','annual custom start clamps to the min date');
  assert.match(await page.locator('#annual-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'annual custom clamp keeps visible bounds feedback');
  await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stat[data-annual-stat="events"] b')?.textContent==='3');
  await page.locator('#annual-range-from').fill('2022-06-01');
  await page.locator('#annual-range-to').fill('2022-06-05');
  await page.locator('#annual-range-to').dispatchEvent('change');
  assert.deepEqual([await page.locator('#annual-range-from').inputValue(),await page.locator('#annual-range-to').inputValue()],['2022-06-10','2022-06-10'],'annual custom early range clamps without inversion');
  assert.match(await page.locator('#annual-status').textContent(),/有效范围：2022\/06\/10~2026\/06\/14/,'annual custom clamp feedback stays visible after change');
  assert.ok(!(await page.locator('#annual-body').innerText()).includes('请选择有效的起止日期'),'annual custom range still renders after clamping');
  await page.locator('#annual-range-from').fill('2022-06-01');
  await page.locator('#annual-range-to').fill('2030-01-01');
  await page.locator('#annual-range-to').dispatchEvent('input');
  assert.deepEqual([await page.locator('#annual-range-from').inputValue(),await page.locator('#annual-range-to').inputValue()],['2022-06-10','2026-06-14'],'annual custom pasted late range clamps to both bounds');
  await page.locator('#annual-close').click();
  await page.waitForFunction(()=>!document.querySelector('#annual-review')?.open);
  await page.evaluate(()=>localStorage.setItem('atlas-saved-views-v1',JSON.stringify([{name:'旧范围',range:['2021-01-01','2030-01-01'],criteria:[],recent:false}])));
  await page.evaluate(()=>document.getElementById('saved-views').click());
  await page.waitForSelector('#saved-dialog[open]');
  await page.locator('[data-view-open="0"]').click();
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2022/06/10~2026/06/14');
  assert.ok(!(await page.locator('#saved-dialog').evaluate(dialog=>dialog.open)),'saved view restores and closes with a clamped range');
  const refreshCalendar=async()=>{
   await page.waitForFunction(()=>{const button=document.querySelector('[data-meta="calendar"]');return button&&!button.disabled;});
   await page.evaluate(()=>document.querySelector('[data-meta="calendar"]').click());
  };
  const refreshedIcs=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic refreshed//EN','BEGIN:VEVENT','UID:refreshed','DTSTART;VALUE=DATE:20230305','DTEND;VALUE=DATE:20230306','SUMMARY:刷新后的最早事件','END:VEVENT','END:VCALENDAR'].join('\r\n');
  calendarBody=refreshedIcs;
  await refreshCalendar();
  await page.waitForFunction(()=>document.querySelector('#from')?.getAttribute('min')==='2023-03-05',null,{timeout:8000});
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),'2023-03-05','calendar refresh updates both start mins');
  assert.equal(await page.locator('#from').getAttribute('max'),'2023-03-05','calendar refresh updates the shared max');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),'2023-03-05','calendar refresh updates annual max');
  await page.waitForFunction(()=>document.querySelector('#timeline-range-label')?.textContent==='2023/03/05~2023/03/05');
  const emptyIcs=['BEGIN:VCALENDAR','VERSION:2.0','END:VCALENDAR'].join('\r\n');
  calendarBody=emptyIcs;
  await refreshCalendar();
  await page.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='读取失败，仍显示上次数据');
  for(const id of ['from','to','annual-range-from','annual-range-to']){
   assert.equal(await page.locator('#'+id).getAttribute('min'),'2023-03-05','rejected empty reload retains the prior lower bound');
   assert.equal(await page.locator('#'+id).getAttribute('max'),'2023-03-05','rejected empty reload retains the prior upper bound');
  }
  assert.equal(await page.locator('#timeline-range-label').textContent(),'2023/03/05~2023/03/05');
  calendarBody=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic future only//EN','BEGIN:VEVENT','UID:future-only','DTSTART;VALUE=DATE:20300101','DTEND;VALUE=DATE:20300102','SUMMARY:只有未来事件','END:VEVENT','END:VCALENDAR'].join('\r\n');
  await refreshCalendar();
  await page.waitForFunction(()=>!document.querySelector('#from')?.hasAttribute('min'),null,{timeout:8000});
  assert.equal(await page.locator('#annual-range-from').getAttribute('min'),null,'future-only data does not become a lower bound');
  assert.equal(await page.locator('#from').getAttribute('max'),null,'future-only data does not become an upper bound');
  assert.equal(await page.locator('#annual-range-from').getAttribute('max'),null,'future-only annual data clears both bounds');
  calendarBody=emptyIcs;
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#source-calendar-state')?.textContent==='读取失败');
  for(const id of ['from','to','annual-range-from','annual-range-to']){
   assert.equal(await page.locator('#'+id).getAttribute('min'),null,'empty startup has no lower bound');
   assert.equal(await page.locator('#'+id).getAttribute('max'),null,'empty startup has no upper bound');
  }
  await page.close();
  console.log('layout and date min ok');
}
