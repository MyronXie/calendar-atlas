import assert from 'node:assert/strict';

// Dialogs-only regression.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runDialogsOnly(ctx) {
 const {browser,capture,captureCanvas,fixture,origin,shotsEnabled,syntheticReviewIcs} = ctx;
  const tripFixtures=[['20260104','20260107','测试甲之旅'],['20250104','20250107','测试乙之旅']]
   .flatMap(([start,end,title])=>['BEGIN:VEVENT','UID:'+start,'DTSTART;VALUE=DATE:'+start,
    'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'LOCATION:Museum',
    'DESCRIPTION:Day 1\\nPlace: Museum\\nDay 2\\nPlace: Park','END:VEVENT']).join('\r\n');
  const wide=await browser.newPage({viewport:{width:1920,height:1200},reducedMotion:'reduce'});
  try{
   await wide.route('**/api/calendar',route=>route.fulfill({
    contentType:'text/calendar',body:fixture.replace('END:VCALENDAR',tripFixtures+'\r\nEND:VCALENDAR'),
   }));
   await wide.goto(origin);
   await wide.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await wide.locator('#trips').click();
   await wide.waitForSelector('#trip-dialog[open]');
   assert.ok(await wide.locator('#trip-prev').isHidden()&&await wide.locator('#trip-next').isHidden());
   await wide.locator('[data-trip-day="1"]').waitFor({timeout:10000});
   await wide.locator('[data-trip-day="1"]').click();
   const stop=wide.locator('#trip-locations [data-trip-open]').first();
   await stop.waitFor();
   const tripBox=await wide.locator('#trip-dialog').boundingBox();
   await stop.click();
   await wide.waitForSelector('#place-detail-dialog[open]');
   await wide.waitForFunction(()=>document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   const dockedPlace=await wide.locator('#place-detail-dialog').boundingBox();
   assert.ok(dockedPlace.x>=tripBox.x+tripBox.width+8,'trip child dialog docks to the right of the main window when space allows');
   assert.ok(Math.abs(dockedPlace.y-tripBox.y)<=2,'first docked dialog aligns with the main window top');
   assert.ok(dockedPlace.x+dockedPlace.width<=1912,'docked dialog stays inside the viewport');
   assert.equal(await wide.locator('#place-detail-dialog').evaluate(dialog=>getComputedStyle(dialog,'::backdrop').backgroundColor),'rgba(0, 0, 0, 0)','docked dialog backdrop keeps the main window visible');
   const eventButton=wide.locator('#place-detail-dialog [data-insight-event]').first();
   if(await eventButton.count()){
    await eventButton.click();
    await wide.waitForSelector('#event-detail-dialog[open]');
    await wide.waitForFunction(()=>document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
    const dockedEvent=await wide.locator('#event-detail-dialog').boundingBox();
    assert.ok(dockedEvent.y>=dockedPlace.y+dockedPlace.height+8,'later docked dialogs stack downward in opening order');
    assert.ok(Math.abs(dockedEvent.x-dockedPlace.x)<=2,'stacked docked dialogs share the right column');
    if(shotsEnabled)await capture(wide,'dock-right-stack');
    await wide.keyboard.press('Escape');
    await wide.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    await wide.waitForFunction(()=>document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'));
    await wide.keyboard.press('Escape');
    await wide.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
    assert.equal(await wide.locator('dialog.is-docked-right').count(),0,'closing nested dialogs clears docking');
    assert.ok(await stop.evaluate(node=>node===document.activeElement),'closing back to the trip restores focus to its stop');
   }
   await wide.locator('#trip-close').click();
   await wide.waitForFunction(()=>!document.querySelector('#trip-dialog')?.open);
  }finally{await wide.close();}
  const annualPage=await browser.newPage({viewport:{width:1920,height:1200},reducedMotion:'reduce'});
  try{
   const longPlace='超长合成地点名称'.repeat(6);
   const longPlace2='另一个超长合成地点名称'.repeat(4);
   const extraEvents=[
    ['long-extra-1','20240110','20240111','聚餐','A03',longPlace],
    ['long-extra-2','20240111','20240112','散步','A01',longPlace],
    ['long-extra-3','20240112','20240113','散步','A01',longPlace2],
   ].map(([uid,start,end,title,partner,location])=>[
    'BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,
    'SUMMARY:'+title,'LOCATION:'+location,'DESCRIPTION:Partner: '+partner,'END:VEVENT',
   ].join('\r\n')).join('\r\n');
   const longIcs=syntheticReviewIcs().replaceAll('LOCATION:Park',()=> 'LOCATION:'+longPlace)
    .replace('END:VCALENDAR',extraEvents+'\r\nEND:VCALENDAR');
   await annualPage.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:longIcs}));
   await annualPage.route('**/api/places',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.places.push(
     {location:longPlace,lat:'40',lon:'100',datum:'wgs84',type:'other',valid:'',adcode:'',aliases:'',business_area:''},
     {location:longPlace2,lat:'-33.8688',lon:'151.2093',datum:'wgs84',type:'other',valid:'',adcode:'',aliases:'',business_area:''},
    );
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   });
   await annualPage.goto(origin);
   await annualPage.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false);
   await annualPage.evaluate(()=>document.getElementById('annual').click());
   await annualPage.waitForFunction(()=>{const select=document.querySelector('#annual-year-select');return select&&!select.disabled;},null,{timeout:15000});
   await annualPage.locator('#annual-year-select').selectOption('2024');
   await annualPage.waitForFunction(()=>document.querySelector('#annual-body .annual-stat b')?.textContent==='15',null,{timeout:15000});
   await annualPage.waitForFunction(()=>{const button=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return button&&!button.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
   const memoryLayout=await annualPage.evaluate(()=>{
    const items=[...document.querySelectorAll('.annual-memory-panel .annual-memory-item')];
    return items.map(item=>{
     const label=item.querySelector('.annual-memory-label');
     const value=item.querySelector('.annual-memory-value');
     const name=item.querySelector('.annual-memory-name');
     const unit=item.querySelector('.annual-expense-unit');
     const rect=item.getBoundingClientRect(), style=getComputedStyle(item);
     return {
      theme:item.dataset.memoryTheme,label:label?.textContent.trim()||'',
      value:value?.querySelector('input')?.value||value?.textContent.trim()||'',
      children:[...item.children].map(child=>child.className),
      padding:style.padding,rowGap:style.rowGap,
      labelTop:label.getBoundingClientRect().top-rect.top,
      valueTop:value?value.getBoundingClientRect().top-rect.top:null,
      nameBottom:name?rect.bottom-name.getBoundingClientRect().bottom:null,
      valueCenter:value?value.getBoundingClientRect().top+value.getBoundingClientRect().height/2-rect.top:null,
      valueHeight:value?.getBoundingClientRect().height||0,
      nameHeight:name?.getBoundingClientRect().height||0,
      nameText:name?.textContent.trim()||'',
      valueSize:getComputedStyle(value||item).fontSize,
      unit:unit?.textContent||'',unitSize:unit?getComputedStyle(unit).fontSize:'',
     };
    });
   });
   assert.ok(memoryLayout.some(item=>item.label==='最长连续活跃'&&item.value==='3 天'),'longest active streak supplies the memory template');
   assert.ok(memoryLayout.some(item=>item.label==='最远足迹'&&item.nameText===longPlace2),'long farthest place name stays in the unified memory card');
   assert.ok(memoryLayout.some(item=>item.theme==='expense'&&item.unit==='元'),'metro expense keeps its unit');
   assert.ok(memoryLayout.every(item=>item.children.length===3&&/annual-memory-label/.test(item.children[0])&&/annual-memory-value/.test(item.children[1])&&/annual-memory-name/.test(item.children[2])),'every memory entry including metro expense shares label, value and detail structure');
   const standardMemories=memoryLayout.filter(item=>item.theme!=='expense');
   assert.ok(standardMemories.every(item=>item.padding===standardMemories[0].padding&&item.rowGap===standardMemories[0].rowGap),'memory entries share one padding and row gap');
   assert.ok(standardMemories.every(item=>Math.abs(item.labelTop-standardMemories[0].labelTop)<=0.5&&Math.abs(item.valueTop-standardMemories[0].valueTop)<=0.5&&Math.abs(item.nameBottom-standardMemories[0].nameBottom)<=0.5),'memory labels, values and detail lines align to the same top and bottom edges even with wrapped names');
   assert.ok(memoryLayout.filter(item=>item.theme!=='expense').every(item=>/[\d.]+\s*(天|件|位|个地点|公里|米)$/.test(item.value)),'memory values keep their data units');
   const expenseMemory=memoryLayout.find(item=>item.theme==='expense');
   assert.equal(expenseMemory.unitSize,expenseMemory.valueSize,'metro expense unit matches the value typography');
   const longMemory=memoryLayout.find(item=>item.nameText===longPlace2);
   assert.ok(longMemory&&longMemory.nameHeight>=30,'long far place name wraps two lines inside the unified memory card');
   if(shotsEnabled)await capture(annualPage,'annual-memory');
   await annualPage.locator('[data-annual-stat="events"]').click();
   await annualPage.locator('#annual-months .annual-month-bar').first().click();
   await annualPage.locator('#annual-month-detail [data-annual-month-event]').first().click();
   await annualPage.waitForSelector('#event-detail-dialog[open]');
   await annualPage.waitForFunction(()=>document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   const annualBox=await annualPage.locator('#annual-review').boundingBox();
   const firstDockedBox=await annualPage.locator('#event-detail-dialog').boundingBox();
   assert.ok(firstDockedBox.x>=annualBox.x+annualBox.width+8,'annual child dialog docks to the right of the review');
   await annualPage.locator('#event-detail-dialog [data-event-place]').first().click();
   await annualPage.waitForSelector('#place-detail-dialog[open]');
   await annualPage.waitForFunction(()=>document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   const secondDockedBox=await annualPage.locator('#place-detail-dialog').boundingBox();
   assert.ok(secondDockedBox.y>=firstDockedBox.y+firstDockedBox.height+8,'second docked dialog stacks below the first');
   await annualPage.setViewportSize({width:1440,height:900});
   await annualPage.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right')&&!document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   assert.equal(await annualPage.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),true,'narrow fallback keeps dialogs open');
   assert.equal(await annualPage.locator('#place-detail-dialog').evaluate(dialog=>dialog.open),true,'narrow fallback keeps nested dialogs open');
   await annualPage.setViewportSize({width:1920,height:1200});
   await annualPage.waitForFunction(()=>document.querySelector('#event-detail-dialog')?.classList.contains('is-docked-right')&&document.querySelector('#place-detail-dialog')?.classList.contains('is-docked-right'),null,{timeout:5000});
   await annualPage.keyboard.press('Escape');
   await annualPage.waitForFunction(()=>!document.querySelector('#place-detail-dialog')?.open);
   assert.equal(await annualPage.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),true,'Escape closes only the topmost docked dialog');
   await annualPage.keyboard.press('Escape');
   await annualPage.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
   assert.equal(await annualPage.locator('#annual-review').evaluate(dialog=>dialog.open),true,'closing docked dialogs keeps the review open');
   const activeAfterEventClose=await annualPage.evaluate(()=>document.activeElement?.outerHTML?.slice(0,180));
   assert.ok(await annualPage.evaluate(()=>document.activeElement?.hasAttribute('data-annual-month-event')),'closing the event dialog restores focus to its month trigger '+activeAfterEventClose);
   await annualPage.setViewportSize({width:1920,height:800});
   await annualPage.waitForFunction(()=>{const dialog=document.querySelector('#annual-review');return dialog&&dialog.scrollHeight>dialog.clientHeight+1;},null,{timeout:10000});
   await annualPage.evaluate(()=>{document.querySelector('#annual-review').scrollTop=180;});
   const reviewScrollBefore=await annualPage.locator('#annual-review').evaluate(dialog=>dialog.scrollTop);
   assert.ok(reviewScrollBefore>0,'annual review scrolls before preview opens');
   await annualPage.locator('#annual-export').click();
   await annualPage.waitForSelector('#report-preview-dialog.annual-grid #report-preview-image .annual-slide-card',{timeout:20000});
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.classList.contains('is-docked-right'));
   const previewGrid=await annualPage.evaluate(()=>{
    const dialog=document.querySelector('#report-preview-dialog');
    const rect=dialog.getBoundingClientRect();
    const cards=[...dialog.querySelectorAll('.annual-slide-card')].map(node=>{
     const box=node.getBoundingClientRect();
     return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,width:box.width};
    });
    return {
     docked:dialog.classList.contains('is-docked-right'),
     dockLeft:dialog.style.getPropertyValue('--dock-left'),dockTop:dialog.style.getPropertyValue('--dock-top'),
     box:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height},
     cards,viewport:{width:innerWidth,height:innerHeight},
     reviewScroll:document.querySelector('#annual-review').scrollTop,
    };
   });
   assert.equal(previewGrid.docked,false,'report preview is excluded from right-side docking');
   assert.equal(previewGrid.dockLeft,'','preview clears any residual dock left offset');
   assert.equal(previewGrid.dockTop,'','preview clears any residual dock top offset');
   assert.ok(previewGrid.box.left>=0&&previewGrid.box.right<=previewGrid.viewport.width&&previewGrid.box.top>=0&&previewGrid.box.bottom<=previewGrid.viewport.height,'wide preview stays inside the viewport');
   assert.ok(Math.abs(previewGrid.box.left-(previewGrid.viewport.width-previewGrid.box.right))<=2,'wide preview stays horizontally centered');
   assert.ok(Math.abs(previewGrid.box.top-(previewGrid.viewport.height-previewGrid.box.bottom))<=2,'wide preview stays vertically centered');
   assert.equal(previewGrid.cards.length,3,'wide preview still renders three annual cards');
   assert.ok(previewGrid.cards.every(card=>card.width>=300&&card.left>=previewGrid.box.left-1&&card.right<=previewGrid.box.right+1&&card.top>=previewGrid.box.top-1&&card.bottom<=previewGrid.box.bottom+1&&card.right<=previewGrid.viewport.width-8),'all three preview cards stay fully visible inside the centered dialog');
   assert.ok(previewGrid.cards.every((card,index)=>index===0||card.left>=previewGrid.cards[index-1].right-1),'wide preview cards remain side by side');
   assert.equal(previewGrid.reviewScroll,reviewScrollBefore,'opening the preview preserves the review scroll position');
   const previewArrows=await annualPage.evaluate(()=>{
    const read=selector=>{
     const button=document.querySelector(selector),icon=button.querySelector('svg'),use=icon?.querySelector('use');
     const style=getComputedStyle(button),iconStyle=icon?getComputedStyle(icon):null,rect=button.getBoundingClientRect();
     return {
      classes:[...button.classList].sort(),label:button.getAttribute('aria-label'),href:use?.getAttribute('href')||'',
      text:button.textContent.trim(),width:rect.width,height:rect.height,color:style.color,background:style.backgroundColor,
      border:style.borderColor,radius:style.borderRadius,iconWidth:iconStyle?parseFloat(iconStyle.width):0,iconHeight:iconStyle?parseFloat(iconStyle.height):0,
      visible:button.checkVisibility(),
     };
    };
    return {
     previewPrev:read('#report-preview-prev'),previewNext:read('#report-preview-next'),
     annualPrev:read('#annual-prev'),annualNext:read('#annual-next'),
    };
   });
   for(const [previewKey,annualKey,href,label] of [
    ['previewPrev','annualPrev','#icon-left','上一张'],
    ['previewNext','annualNext','#icon-right','下一张'],
   ]){
    const preview=previewArrows[previewKey],annual=previewArrows[annualKey];
    assert.ok(preview.visible,'wide preview keeps '+(label==='上一张'?'previous':'next')+' arrow visible');
    assert.equal(preview.href,href,'preview arrow reuses the review title icon '+href);
    assert.equal(preview.text,'','preview arrow uses an icon instead of a text glyph');
    assert.deepEqual(preview.classes,annual.classes,'preview arrow reuses the annual title button classes');
    assert.ok(preview.classes.includes('round-control')&&preview.classes.includes('annual-nav'));
    assert.equal(preview.label,label);
    assert.ok(Math.abs(preview.width-annual.width)<0.5&&Math.abs(preview.height-annual.height)<0.5,'preview arrow matches the annual title button size');
    assert.equal(preview.iconWidth,16,'preview arrow icon matches the 16px review icon');
    assert.equal(preview.iconHeight,16,'preview arrow icon matches the 16px review icon height');
    assert.equal(preview.color,annual.color,'preview arrow inherits the annual title button colour');
    assert.equal(preview.background,annual.background,'preview arrow inherits the annual title button fill');
    assert.equal(preview.border,annual.border,'preview arrow inherits the annual title button border');
    assert.equal(preview.radius,annual.radius,'preview arrow inherits the annual title button radius');
   }
   if(shotsEnabled)await capture(annualPage,'wide-preview-grid');
   if(shotsEnabled)await captureCanvas(annualPage,'#report-preview-image .annual-slide-card:first-child canvas','long-text-data-insight');
   await annualPage.setViewportSize({width:900,height:700});
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.classList.contains('annual-grid')&&document.querySelectorAll('#report-preview-image > canvas').length===1,null,{timeout:20000});
   assert.equal(await annualPage.locator('#report-preview-next').isVisible(),true,'narrow preview keeps next-slide navigation');
   assert.equal(await annualPage.locator('#report-preview-save').isEnabled(),true,'narrow preview keeps download available');
   assert.equal(await annualPage.locator('#report-preview-position').textContent(),'数据洞察 1/3');
   await annualPage.locator('#report-preview-next').click();
   await annualPage.waitForFunction(()=>/全国足迹 2\/3/.test(document.querySelector('#report-preview-position')?.textContent||''));
   await annualPage.setViewportSize({width:1920,height:800});
   await annualPage.waitForSelector('#report-preview-dialog.annual-grid #report-preview-image .annual-slide-card',{timeout:20000});
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.classList.contains('is-docked-right'));
   await annualPage.keyboard.press('Escape');
   await annualPage.waitForFunction(()=>!document.querySelector('#report-preview-dialog')?.open);
   assert.equal(await annualPage.locator('#annual-review').evaluate(dialog=>dialog.open),true,'closing the preview keeps the review open');
   assert.equal(await annualPage.locator('#annual-review').evaluate(dialog=>dialog.scrollTop),reviewScrollBefore,'closing the preview restores the review scroll position');
   assert.ok(await annualPage.locator('#annual-export').evaluate(node=>node===document.activeElement),'closing the preview restores focus to the export trigger');
   await annualPage.locator('[data-annual-stat="days"]').click();
   await annualPage.locator('#annual-detail .annual-year-heatmap').waitFor();
   await annualPage.evaluate(()=>document.querySelector('#annual-detail .annual-year-heatmap').scrollIntoView({block:'center'}));
   const readHeatmap=()=>annualPage.evaluate(()=>{
    const panel=document.querySelector('#annual-detail .annual-year-heatmap');
    const weeks=panel.querySelector('.annual-year-weeks');
    const firstCell=panel.querySelector('.annual-year-weeks .annual-heatmap-cell[data-heat-date]');
    const read=date=>{
     const cell=panel.querySelector('[data-heat-date="'+date+'"]');
     const style=cell?getComputedStyle(cell):null;
     return {background:style?.backgroundColor||'',strength:cell?.style.getPropertyValue('--heat-strength')||'',zero:cell?.classList.contains('is-level-0')||false};
    };
    return {
     zero:read('2024-02-29'),minimum:read('2024-02-10'),maximum:read('2024-01-10'),
     gap:parseFloat(getComputedStyle(weeks).columnGap),
     cellWidth:firstCell?.getBoundingClientRect().width||0,
     overflow:panel.scrollWidth>panel.clientWidth+1,
     weekCount:panel.querySelectorAll('.annual-year-week-number').length,
     monthLabels:panel.querySelectorAll('.annual-year-month').length,
    };
   });
   const dayHeat=await readHeatmap();
   assert.equal(dayHeat.minimum.strength,'30%','one active day uses the clearer minimum shade');
   assert.equal(dayHeat.maximum.strength,'100%');
   assert.equal(dayHeat.zero.zero,true,'zero days keep their own cell state');
   assert.equal(dayHeat.zero.strength,'');
   assert.notEqual(dayHeat.zero.background,dayHeat.minimum.background,'one active day is visibly darker than zero in the day theme');
   assert.notEqual(dayHeat.minimum.background,dayHeat.maximum.background,'day-theme heat shades increase with count');
   assert.equal(dayHeat.gap,2,'full-year heatmap narrows the horizontal gap between week columns');
   assert.ok(dayHeat.cellWidth>=11.5,'full-year heatmap widens each week cell at desktop width');
   assert.equal(dayHeat.overflow,false,'widened heatmap never overflows horizontally');
   assert.equal(dayHeat.weekCount,53,'widened heatmap keeps every week column');
   assert.equal(dayHeat.monthLabels,12,'widened heatmap keeps month alignment markers');
   const dayDistance=await annualPage.evaluate(()=>{
    const panel=document.querySelector('#annual-detail .annual-year-heatmap');
    const rgb=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number);
    const zero=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-29"]')).backgroundColor);
    const active=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-10"]')).backgroundColor);
    return Math.hypot(...zero.map((value,index)=>value-active[index]));
   });
   assert.ok(dayDistance>=30,'day-theme active minimum stands clearly apart from the zero fill');
   if(shotsEnabled)await capture(annualPage,'annual-heatmap-day');
   await annualPage.emulateMedia({colorScheme:'dark'});
   await annualPage.waitForFunction(()=>document.body.dataset.colorMode==='night');
   const nightHeat=await readHeatmap();
   assert.notEqual(nightHeat.zero.background,nightHeat.minimum.background,'one active day stands apart from zero in the night theme');
   assert.notEqual(nightHeat.minimum.background,nightHeat.maximum.background,'night-theme heat shades increase with count');
   const nightDistance=await annualPage.evaluate(()=>{
    const panel=document.querySelector('#annual-detail .annual-year-heatmap');
    const rgb=color=>(color.match(/\d+/g)||[]).slice(0,3).map(Number);
    const zero=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-29"]')).backgroundColor);
    const active=rgb(getComputedStyle(panel.querySelector('[data-heat-date="2024-02-10"]')).backgroundColor);
    return Math.hypot(...zero.map((value,index)=>value-active[index]));
   });
   assert.ok(nightDistance>=30,'night-theme active minimum stays clearly separated from the zero fill');
   if(shotsEnabled)await capture(annualPage,'annual-heatmap-night');
   await annualPage.emulateMedia({colorScheme:'light'});
   await annualPage.waitForFunction(()=>document.body.dataset.colorMode==='day');
   await annualPage.locator('#annual-close').click();
  }finally{await annualPage.close();}
  console.log('dialogs ok');
}
