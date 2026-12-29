import assert from 'node:assert/strict';

// Place scope, record-state categories and detail layout.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runPlaceScope(ctx) {
 const {browser,fixture,mark,port,runCore,setPlaceView} = ctx;
  const scopePage=await browser.newPage({viewport:{width:runCore?402:390,height:runCore?874:844},hasTouch:true,reducedMotion:'reduce'});
  const scopeErrors=[];
  scopePage.on('console',m=>{if(m.type()==='error')scopeErrors.push(m.text());});
  scopePage.on('pageerror',e=>scopeErrors.push(String(e)));
  await scopePage.clock.setFixedTime(new Date(2026,5,14,12));
  // Synthetic extras: one place only in the library, one visited long ago, one hidden by rules.
  const scopeExtra=[
   ['BEGIN:VEVENT','UID:scope-history','DTSTART:20180303T100000Z','SUMMARY:历史访问','LOCATION:历史地点','END:VEVENT'],
   ['BEGIN:VEVENT','UID:scope-filtered','DTSTART:20210502T100000Z','SUMMARY:过滤访问','LOCATION:Synthetic excluded place','END:VEVENT'],
  ].map(event=>event.join('\r\n')).join('\r\n');
  const scopeCalendar=fixture.replace('END:VCALENDAR',scopeExtra+'\r\nEND:VCALENDAR');
  await scopePage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:scopeCalendar}));
  await scopePage.route('**/api/places',async route=>{
   const response=await route.fetch();
   const data=await response.json();
   data.places=data.places||[];
   for(const [location,lat,lon] of [
    ['历史地点','31.5','121.5'],
    ['Library only place','35.6','139.7'],
    ['Synthetic excluded place','31.2','121.2'],
   ])
    data.places.push({location,address:'',adcode:'',lat,lon,datum:'wgs84',type:'other',valid:'',aliases:'',business_area:''});
   await route.fulfill({response,json:data});
  });
  await scopePage.goto('http://127.0.0.1:'+port+'/');
  await scopePage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
  await scopePage.click('#timeline-range');
  await scopePage.waitForSelector('#timeline-range-dialog[open]');
  await scopePage.fill('#from','2026-01-01');
  await scopePage.fill('#to','2026-01-03');
  await scopePage.click('#timeline-range-form button[type=submit]');
  await scopePage.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
  await scopePage.waitForSelector('#places .places-item',{timeout:10000});
  const scope=scopePage.locator('#places-scope');
  await scope.waitFor();
  // Fixed contract: native two-state button, current is the default, first of the header controls.
  assert.equal(await scope.evaluate(el=>el.tagName),'BUTTON','#places-scope is a native button');
  assert.equal(await scope.getAttribute('type'),'button','scope button has type=button');
  assert.equal(await scope.getAttribute('aria-pressed'),'false','current scope is unpressed by default');
  assert.equal((await scope.textContent()).trim(),'当前','scope button shows the current state');
  assert.equal(await scope.getAttribute('aria-label'),'地点范围：当前范围','scope button carries the full current label');
  assert.ok(await scopePage.locator('#places-filter').isHidden(),'place filter is hidden by default');
  assert.equal(await scopePage.evaluate(()=>document.querySelector('#places-scope').parentElement?.id),'places-header-controls','scope lives in the header controls');
  assert.equal(await scopePage.evaluate(()=>document.querySelector('#places-header-controls')?.firstElementChild?.id),'places-scope','scope is the first header control');
  assert.equal(await scopePage.locator('.places-head #places-scope').count(),1,'scope sits in the places title area');
  assert.ok(await scope.isVisible(),'scope is visible beside the title');
  await scopePage.locator('#collapse-places').click();
  assert.ok(await scope.isHidden(),'scope collapses together with the other header controls');
  await scopePage.locator('#collapse-places').click();
  assert.ok(await scope.isVisible(),'scope returns when the toolbar reopens');
  // Place rows drop the right-side counter; the second line carries city · count · first · last.
  assert.equal(await scopePage.locator('#places .place-visits').count(),0,'right-side place-visits is removed');
  const museumMeta=scopePage.locator('[data-insight-open="Museum"] .place-meta');
  await museumMeta.waitFor();
  const museumText=await museumMeta.innerText();
  assert.match(museumText,/次/,'place meta shows the visit count');
  assert.match(museumText,/'\d{2}\/\d{2}\/\d{2}/,'place meta shows two-digit apostrophe dates');
  assert.doesNotMatch(museumText,/范围外/,'place meta no longer shows an out-of-range label');
  await scopePage.locator('[data-insight-open="Museum"]').click();
  await scopePage.waitForSelector('#place-detail-dialog[open]');
  const museumDetail=await scopePage.locator('#place-detail-dialog').evaluate(dialog=>({
   labels:[...dialog.querySelectorAll('.place-detail-data dt')].map(el=>el.textContent),
   values:[...dialog.querySelectorAll('.place-detail-data dd')].map(el=>el.textContent.trim()),
  }));
  assert.ok(museumDetail.labels.includes('坐标'),'located place shows coordinates');
  assert.ok(!museumDetail.labels.includes('商圈'),'missing business area is omitted');
  assert.ok(museumDetail.values.every(Boolean),'missing detail values leave no blank row');
  await scopePage.locator('#place-detail-close').click();
  // Highlight follows sortOrder: count, then first, then last.
  const emphasis=meta=>meta.evaluate(el=>{
   const weight=node=>{const value=getComputedStyle(node).fontWeight;return value==='bold'?700:(Number(value)||400);};
   const cls=node=>typeof node.className==='string'?node.className:'';
   const bold=node=>node.tagName==='B'||node.tagName==='STRONG'||weight(node)>=600||/(^|\s)(is-bold|is-active|is-current|active|current|emphasis)(\s|$)/.test(cls(node));
   const texts=[];
   for(const node of el.querySelectorAll('*')){
    const text=node.textContent.trim();
    if(text&&bold(node))texts.push(text);
   }
   const dates=[...new Set(el.textContent.match(/'?\d{2}\/\d{2}\/\d{2}/g)||[])];
   return {bold:texts,dates,text:el.textContent};
  });
  await scopePage.selectOption('#insight-sort','count-desc');
  const emCount=await emphasis(museumMeta);
  assert.ok(emCount.bold.some(text=>/\d+\s*次/.test(text)),'count fragment is emphasised under count sort: '+JSON.stringify(emCount));
  const dateKey=value=>value.replace(/^'/,'');
  await scopePage.selectOption('#insight-sort','first-desc');
  const emFirst=await emphasis(museumMeta);
  const firstDates=[...emFirst.dates.map(dateKey)].sort();
  assert.ok(emFirst.bold.some(text=>firstDates[0]&&text.includes(firstDates[0])),'first date is emphasised under first sort: '+JSON.stringify(emFirst));
  await scopePage.selectOption('#insight-sort','last-desc');
  const emLast=await emphasis(museumMeta);
  const lastDates=[...emLast.dates.map(dateKey)].sort();
  assert.ok(emLast.bold.some(text=>lastDates.at(-1)&&text.includes(lastDates.at(-1))),'last date is emphasised under last sort: '+JSON.stringify(emLast));
  // Current scope only follows the calendar, so library-only/history/filtered places stay hidden.
  for(const name of ['Library only place','历史地点','Synthetic excluded place'])
   assert.equal(await scopePage.locator('[data-insight-open="'+name+'"]').count(),0,'current scope hides '+name);
  await setPlaceView(scopePage,true);
  const categorySelect=scopePage.locator('.places-category');
  await categorySelect.waitFor();
  assert.ok(!(await categorySelect.locator('option').allTextContents()).includes('记录状态'),'current scope has no record-state category');
  // Switching to all scope must not disturb the calendar, and must add the whole library.
  await setPlaceView(scopePage,false);
  const eventsBefore=await scopePage.locator('#event-count').textContent();
  const rangeBefore=await scopePage.locator('#timeline-range-label').textContent();
  await scope.click();
  await scopePage.waitForFunction(()=>document.querySelector('#places-scope')?.getAttribute('aria-pressed')==='true');
  assert.equal((await scope.textContent()).trim(),'全部','scope button shows the all state');
  assert.equal(await scope.getAttribute('aria-label'),'地点范围：全部范围','scope button carries the full all label');
  assert.ok(await scopePage.locator('#places-filter').isHidden(),'place filter stays hidden in the all scope');
  assert.equal(await scopePage.locator('#event-count').textContent(),eventsBefore,'scope switch keeps the calendar event count');
  assert.equal(await scopePage.locator('#timeline-range-label').textContent(),rangeBefore,'scope switch keeps the date range');
  for(const name of ['Library only place','历史地点']) assert.ok(await scopePage.locator('[data-insight-open="'+name+'"]').isVisible(),'all scope lists '+name);
  const noneMeta=scopePage.locator('[data-insight-open="Library only place"] .place-meta');
  assert.match(await noneMeta.innerText(),/暂无记录|已过滤/,'zero-record rows show a state instead of a date');
  assert.doesNotMatch(await noneMeta.innerText(),/'\d{2}\/\d{2}\/\d{2}/,'zero-record rows have no fabricated date');
  // All scope offers the record-state category as four labelled, independent buckets.
  await setPlaceView(scopePage,true);
  await categorySelect.waitFor();
  const allCategories=await categorySelect.locator('option').allTextContents();
  assert.ok(allCategories.includes('记录状态'),'all scope offers the record-state category');
  assert.ok(allCategories.includes('营业状态'),'business status remains an independent category');
  await categorySelect.selectOption('recordState');
  const stateButtons=scopePage.locator('[data-insight-region-level="recordState"]');
  await stateButtons.first().waitFor();
  const buckets=await stateButtons.evaluateAll(buttons=>buttons.map(button=>({state:button.dataset.insightRegionDrill,text:button.textContent.replace(/\s+/g,'')})));
  for(const [state,label] of Object.entries({recorded:'有记录',history:'历史记录',filtered:'已过滤',none:'暂无记录'})){
   const bucket=buckets.find(row=>row.state===state);
   assert.ok(bucket,'record-state bucket '+state+' exists');
   assert.ok(bucket.text.includes(label),'bucket '+state+' is labelled '+label+': '+bucket.text);
  }
  const drillState=async state=>{
   const button=scopePage.locator('[data-insight-region-level="recordState"][data-insight-region-drill="'+state+'"]');
   if(!(await button.count()))return false;
   await button.click();
   await scopePage.waitForTimeout(60);
   return true;
  };
  const resetCategory=async()=>{if(await scopePage.locator('.places-category-root').count())await scopePage.locator('.places-category-root').click();};
  await drillState('recorded');
  assert.ok(await scopePage.locator('[data-insight-open="Museum"]').isVisible(),'recorded bucket lists in-range places');
  assert.equal(await scopePage.locator('[data-insight-open="Library only place"]').count(),0,'recorded bucket excludes zero-record places');
  await resetCategory();
  await drillState('history');
  assert.ok(await scopePage.locator('[data-insight-open="历史地点"]').isVisible(),'history bucket lists out-of-range places');
  assert.equal(await scopePage.locator('[data-insight-open="Museum"]').count(),0,'history bucket excludes in-range places');
  await resetCategory();
  await drillState('filtered');
  assert.ok(await scopePage.locator('[data-insight-open="Synthetic excluded place"]').isVisible(),'filtered bucket lists rule-excluded places');
  await resetCategory();
  await drillState('none');
  assert.ok(await scopePage.locator('[data-insight-open="Library only place"]').isVisible(),'none bucket lists library-only places');
  await resetCategory();
  // Returning to the current scope must drop the all-only record-state category.
  await scope.click();
  await scopePage.waitForFunction(()=>document.querySelector('#places-scope')?.getAttribute('aria-pressed')==='false');
  await setPlaceView(scopePage,true);
  await categorySelect.waitFor();
  assert.ok(!(await categorySelect.locator('option').allTextContents()).includes('记录状态'),'returning to current drops the record-state category');
  if(!runCore){
  // Narrow screen must not overflow and must keep the scope menu usable.
  await setPlaceView(scopePage,false);
  await scopePage.setViewportSize({width:320,height:700});
  await scopePage.waitForTimeout(80);
  assert.ok(await scope.isVisible(),'scope stays usable at 320px');
  assert.equal(await scopePage.evaluate(()=>document.documentElement.scrollWidth),320,'320px layout has no horizontal overflow');
  const narrowMeta=scopePage.locator('[data-insight-open="Museum"] .place-meta');
  assert.ok(await narrowMeta.evaluate(el=>el.scrollWidth<=el.clientWidth),'place meta fits at 320px');
  const narrowHeading=await scopePage.locator('.places-head').evaluate(header=>{
   const headerRect=header.getBoundingClientRect();
   const title=header.querySelector('#collapse-places');
   const controls=[title,...header.querySelectorAll('#places-scope, #places-sort-picker, #places-view, #places-search')].filter(el=>el.getBoundingClientRect().height>0);
   const centers=controls.map(el=>{const rect=el.getBoundingClientRect();return rect.top+rect.height/2;});
   return {height:headerRect.height,
    centerSpread:Math.max(...centers)-Math.min(...centers),
    titleOverflow:title.scrollWidth-title.clientWidth,
    headerOverflow:header.scrollWidth-header.clientWidth};
  });
  assert.ok(narrowHeading.height<=48,'320px place heading stays a single row no taller than 48px');
  assert.ok(narrowHeading.centerSpread<=2,'320px title and scope controls keep their centres vertically aligned');
  assert.ok(narrowHeading.headerOverflow<=0,'320px place heading has no horizontal overflow');
  assert.ok(narrowHeading.titleOverflow<=0,'320px place title has no horizontal overflow');
  const fourDigit=await scopePage.locator('.places-head').evaluate(header=>{
   const count=header.querySelector('#places-count'), filter=header.querySelector('#places-filter'), controls=header.querySelector('#places-header-controls');
   const title=header.querySelector('#collapse-places');
   const original=count.innerHTML, hidden=filter.hidden;
   count.innerHTML='<span class="count-hit">1024</span> / <span class="count-total">1054</span> 个';
   filter.hidden=false;
   const boxes=[count,filter,controls].map(el=>el.getBoundingClientRect());
   const result={ordered:boxes.every((box,i)=>!i||box.left>=boxes[i-1].right),
    height:header.getBoundingClientRect().height,
    overflow:header.scrollWidth-header.clientWidth,
    titleText:title.textContent.trim(),
    titleVisible:title.getBoundingClientRect().height>0&&getComputedStyle(title).visibility!=='hidden'};
   count.innerHTML=original;filter.hidden=hidden;
   return result;
  });
  assert.ok(fourDigit.ordered,'four-digit filtered count, filter hint and controls stay left-to-right');
  assert.ok(fourDigit.height<=48,'four-digit filtered count keeps the 320px heading on one row');
  assert.ok(fourDigit.overflow<=0,'four-digit filtered count does not overflow the 320px heading');
  assert.match(fourDigit.titleText,/地点/,'the 地点 title stays visible while a filter is active at 320px');
  assert.ok(fourDigit.titleVisible,'the place title remains on screen when filtered at 320px');
  }
  // Settings must no longer duplicate the place library list.
  assert.equal(await scopePage.locator('#settings-drawer .place-library-row').count(),0,'settings place rows are removed');
  assert.equal(await scopePage.locator('#settings-drawer #place-list-search').count(),0,'settings place search is removed');
  assert.equal(await scopePage.locator('#settings-drawer #place-list-status').count(),0,'settings place status filter is removed');
  assert.equal(await scopePage.locator('#settings-drawer [data-source="places"]').count(),1,'settings keeps the places read entry');
  assert.equal(scopeErrors.length,0,'place scope page had no console/page errors: '+scopeErrors.join(' | '));
 await scopePage.close();
 mark('scope section done');
}
