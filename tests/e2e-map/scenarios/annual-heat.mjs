import assert from 'node:assert/strict';

// Annual heat scale, month boundaries and narrow heatmap (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runAnnualHeat(ctx) {
 const {browser,origin,syntheticReviewIcs} = ctx;
   const pad=value=>String(value).padStart(2,'0');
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
   const extraEvent=(id,day,title)=>{
    const y=Number(day.slice(0,4)),m=Number(day.slice(4,6)),d=Number(day.slice(6,8));
    const next=new Date(Date.UTC(y,m-1,d+1));
    return ['BEGIN:VEVENT','UID:scale-'+id,'DTSTART;VALUE=DATE:'+day,
     'DTEND;VALUE=DATE:'+next.getUTCFullYear()+pad(next.getUTCMonth()+1)+pad(next.getUTCDate()),
     'SUMMARY:'+title,'LOCATION:Park','DESCRIPTION:Partner: A02','END:VEVENT'].join('\r\n');
   };
   const longEnglish='Supercalifragilisticexpialidocious2024AnnualReviewWrappingEvent';
   const longChinese='这是一个用于验证月度事件列表长标题自然换行与日期首行对齐的合成事件记录';
   const extra=[];
   let extraId=0;
   for(const [day,count] of [['20240111',2],['20240112',3],['20240113',4],['20240114',6],['20240115',7],['20240116',8],['20240211',2]]){
    for(let index=0;index<count;index++) extra.push(extraEvent(++extraId,day,'合成补充活动'+extraId));
   }
   extra.push(extraEvent(++extraId,'20240118',longEnglish));
   extra.push(extraEvent(++extraId,'20240119',longChinese));
   extra.push(extraEvent(++extraId,'20240121','话剧'+longEnglish));
   const scaleIcs=syntheticReviewIcs().replace('END:VCALENDAR',extra.join('\r\n')+'\r\nEND:VCALENDAR');
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:scaleIcs}));
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="annual"]').tap();
    await page.locator('#annual-body .annual-stats').waitFor();
    const openedFocus=await page.evaluate(()=>({
     id:document.activeElement?.id||'',
     selectFocused:document.activeElement===document.querySelector('#annual-year-select'),
     statFocused:Boolean(document.activeElement?.classList?.contains('annual-stat')),
     selected:document.querySelectorAll('.annual-stat[aria-pressed="true"]').length,
    }));
    assert.ok(openedFocus.id==='annual-title-choice'||openedFocus.id==='annual-review','touch entry lands focus on a non-interactive title container or dialog');
    assert.equal(openedFocus.selectFocused,false,'touch entry does not auto-focus the year select or open its menu');
    assert.equal(openedFocus.statFocused,false,'touch entry does not focus a metric tab');
    assert.equal(openedFocus.selected,0,'touch entry stays on the overview');
    const metricTheme=await page.evaluate(()=>{
     const resolve=value=>{
      const probe=document.createElement('span');
      probe.style.color=value;
      document.body.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
     };
     const surface=resolve('var(--surface, #fff)');
     return ['events','days','places','partners'].map(name=>{
      const stat=document.querySelector('.annual-stat[data-annual-stat="'+name+'"]');
      return {
       name,
       primary:resolve('var(--metric-'+name+')'),
       surface,
       tab:getComputedStyle(stat.querySelector('b')).color,
       glyph:getComputedStyle(stat.querySelector('.annual-stat-glyph')).color,
      };
     });
    });
    assert.equal(new Set(metricTheme.map(item=>item.primary)).size,4,'events, days, places and partners use four distinct metric hues');
    for(const item of metricTheme){
     assert.equal(item.tab,item.primary,item.name+' tab number always uses its own primary colour');
     assert.equal(item.glyph,item.primary,item.name+' tab glyph follows the metric colour');
     assert.ok(contrast(item.tab,item.surface)>=4.5,item.name+' tab number stays readable in the light theme');
    }
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'annual-year-select','the year select remains reachable by keyboard');
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const footprint=document.querySelector('#annual-footprint');const retry=document.querySelector('#annual-map-retry');return b&&!b.disabled&&footprint&&(!retry||retry.hidden);},null,{timeout:20000});
    const overviewRamp=await page.evaluate(()=>{
     const table=document.querySelector('#annual-overview-table');
     const rows=[...table.querySelectorAll('tbody tr')];
     return ['events','days','places','partners'].map(col=>{
      const cells=rows.map(row=>row.querySelector('[data-annual-col="'+col+'"]'));
      const values=cells.map(cell=>Number(cell.querySelector('.annual-overview-value').textContent));
      const bars=cells.map(cell=>cell.querySelector('.annual-overview-bar'));
      return {
       col,values,
       strengths:bars.map(bar=>bar?Number(bar.dataset.barStrength):null),
       backgrounds:bars.map(bar=>bar?getComputedStyle(bar).backgroundColor:''),
       peaks:cells.filter(cell=>cell.classList.contains('is-peak')).length,
       expectedPeaks:values.filter(value=>value>0&&value===Math.max(...values)).length,
       peakBold:cells.filter(cell=>cell.classList.contains('is-peak')).every(cell=>getComputedStyle(cell).fontWeight==='700'),
       valueBackgrounds:cells.map(cell=>getComputedStyle(cell.querySelector('.annual-overview-value')).backgroundColor),
      };
     });
    });
    for(const col of overviewRamp){
     const positive=col.values.filter(value=>value>0);
     const min=Math.min(...positive),max=Math.max(...positive);
     assert.ok(positive.length>0,col.col+' keeps positive months');
     assert.equal(col.peaks,col.expectedPeaks,col.col+' keeps tied peaks bold');
     assert.equal(col.peakBold,true,col.col+' peak cells stay bold');
     col.values.forEach((value,index)=>{
      if(!value){assert.equal(col.strengths[index],null);return;}
      const expected=min===max?100:Math.round(20+80*(value-min)/(max-min));
      assert.equal(col.strengths[index],expected,col.col+' '+index+' month strength follows the linear value ramp');
      assert.notEqual(col.valueBackgrounds[index],'rgba(0, 0, 0, 0)',col.col+' number keeps a readable surface chip');
     });
     if(min<max){
      assert.equal(Math.max(...col.strengths.filter(value=>value!=null)),100,col.col+' positive maximum uses its primary colour');
      assert.equal(Math.min(...col.strengths.filter(value=>value!=null)),20,col.col+' positive minimum uses the light tint');
      assert.equal(new Set(col.backgrounds.filter(Boolean)).size>1,true,col.col+' intermediate values keep distinct shades');
     }else{
      assert.ok(col.strengths.filter(value=>value!=null).every(value=>value===100),col.col+' equal positive values use the primary colour consistently');
      assert.equal(col.peaks,col.values.filter(value=>value>0).length,col.col+' equal positive values are all peaks');
     }
    }
    assert.ok(new Set(overviewRamp[0].strengths.filter(value=>value!=null)).size>=3,'events overview exercises min, intermediate and max shades');
    assert.ok(new Set(overviewRamp[1].strengths.filter(value=>value!=null)).size>=3,'days overview exercises min, intermediate and max shades');
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    const yearScale=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
     const read=date=>{
      const cell=cells.find(node=>node.dataset.heatDate===date);
      return {
       count:Number(cell?.dataset.heatCount),
       strength:cell?.style.getPropertyValue('--heat-strength')||'',
       zero:cell?.classList.contains('is-level-0')||false,
       strong:cell?.classList.contains('is-strong')||false,
       background:cell?getComputedStyle(cell).backgroundColor:'',
      };
     };
     const legend=panel.querySelector('.annual-heatmap-legend');
     const weeks=[...panel.querySelectorAll('.annual-year-week-number')].map(node=>{
      const rect=node.getBoundingClientRect();
      const range=document.createRange();
      range.selectNodeContents(node);
      const textRect=range.getBoundingClientRect();
      return {text:node.textContent,current:node.classList.contains('is-current-week'),visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top,textLeft:textRect.left,textRight:textRect.right};
     });
     return {
      days:['2024-01-10','2024-01-11','2024-01-12','2024-01-13','2024-01-14','2024-01-15','2024-01-16','2024-01-17'].map(date=>[date,read(date)]),
      legendText:legend.textContent,
      swatches:[...legend.querySelectorAll('i.is-level-active')].map(node=>({strength:node.style.getPropertyValue('--heat-strength'),background:getComputedStyle(node).backgroundColor})),
      weeks,
      weekCount:weeks.length,
      outside:panel.querySelectorAll('.annual-heatmap-cell.is-outside').length,
      blank:panel.querySelectorAll('.annual-heatmap-cell.is-blank').length,
     };
    });
    const expectedCounts=[1,2,3,4,6,7,8];
    assert.deepEqual(yearScale.days.slice(0,7).map(([,day])=>day.count),expectedCounts,'year heatmap keeps exact daily counts');
    assert.deepEqual(yearScale.days.slice(0,7).map(([,day])=>parseInt(day.strength,10)),[30,40,50,60,80,90,100],'each count maps continuously between the shared period minimum and maximum');
    assert.equal(yearScale.days[6][1].strong,true);
    assert.equal(yearScale.days[3][1].strong,false);
    assert.notEqual(yearScale.days[0][1].background,yearScale.days[6][1].background,'count 1 and the maximum render different shades');
    assert.notEqual(yearScale.days[0][1].background,yearScale.days[7][1].background,'one active day is clearly darker than the zero fill');
    assert.equal(yearScale.days[7][1].count,0);
    assert.equal(yearScale.days[7][1].zero,true,'zero days stay distinct from active days');
    assert.equal(yearScale.days[7][1].strength,'');
    assert.equal(yearScale.legendText.includes('8 件'),true,'legend follows the actual maximum of eight');
    assert.doesNotMatch(yearScale.legendText,/2–3|4–6|7 件以上/,'legend drops fixed ranges');
    assert.equal(yearScale.swatches.length,8,'legend exposes every count up to the actual maximum');
    assert.equal(yearScale.outside,0,'full-year period has no out-of-range cells');
    assert.ok(yearScale.blank>0,'full-year grid keeps trailing blank padding cells');
    assert.doesNotMatch(yearScale.legendText,/范围外/,'full-year legend hides the out-of-range key when it never appears');
    assert.equal(new Set(yearScale.swatches.map(item=>item.strength)).size,8,'legend shades advance with every count');
    assert.equal(new Set(yearScale.swatches.map(item=>item.background)).size,8,'legend shades are visually distinct');
    assert.equal(yearScale.weekCount,53);
    const adjacentTextOverlaps=yearScale.weeks.map((week,index)=>{
     const prev=yearScale.weeks[index-1];
     return prev&&Math.abs(week.top-prev.top)<2&&week.textLeft<prev.textRight-0.01;
    });
    if(adjacentTextOverlaps.some(Boolean))
     assert.ok(yearScale.weeks.filter(week=>week.visible).length<yearScale.weekCount,'narrow screen hides alternate week labels when text overlaps');
    else
     assert.equal(yearScale.weeks.filter(week=>week.visible).length,yearScale.weekCount,'narrow screen shows every week label when text fits');
    const visibleWeeks=yearScale.weeks.filter(week=>week.visible);
    for(let index=1;index<visibleWeeks.length;index++){
     if(Math.abs(visibleWeeks[index].top-visibleWeeks[index-1].top)<2)
      assert.ok(visibleWeeks[index].textLeft>=visibleWeeks[index-1].textRight-0.01,'visible week labels do not overlap');
    }
    const currentWeek=yearScale.weeks.find(week=>week.current);
    assert.ok(currentWeek&&currentWeek.visible&&currentWeek.text==='53','the current week stays labeled and visible');
    const monthCenters=await page.locator('#annual-detail .annual-year-heatmap').evaluate(panel=>{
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
        text,title:label.getAttribute('title')||'',center:(rect.left+rect.right)/2,expected:(left+right)/2,left:rect.left,right:rect.right,top:rect.top,
        within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1,
       };
      });
     });
    });
    assert.equal(monthCenters.length,12,'full-year heatmap keeps twelve month labels');
    assert.ok(monthCenters.every(item=>/^\d{1,2}月$/.test(item.text)),'single-year month labels add no year');
    assert.ok(monthCenters.every(item=>item.title==='2024年'+Number(item.text.match(/(\d+)月/)[1])+'月'),'month label hover keeps the full year and month');
    assert.ok(monthCenters.every(item=>Math.abs(item.center-item.expected)<1.5&&item.within),'month labels center over each month actual week span');
    for(let index=1;index<monthCenters.length;index++){
     if(Math.abs(monthCenters[index].top-monthCenters[index-1].top)<2)
      assert.ok(monthCenters[index].left>=monthCenters[index-1].right-1,'month labels do not overlap');
    }
    await page.locator('#annual-months button').first().click();
    await page.locator('#annual-month-detail .annual-heatmap-table').waitFor();
    const januaryScale=await page.evaluate(()=>{
     const detail=document.querySelector('#annual-month-detail');
     const legend=detail.querySelector('.annual-heatmap-legend');
     const cell=detail.querySelector('[data-heat-date="2024-01-16"]');
     return {
      swatches:legend.querySelectorAll('i.is-level-active').length,
      legendText:legend.textContent,
      strength:cell.style.getPropertyValue('--heat-strength'),
      strong:cell.classList.contains('is-strong'),
     };
    });
    assert.equal(januaryScale.swatches,8,'January month heatmap follows the shared period range');
    assert.equal(januaryScale.strength,'100%');
    assert.equal(januaryScale.strong,true);
    await page.locator('#annual-months button').nth(1).click();
    await page.waitForFunction(()=>document.querySelector('#annual-month-detail .annual-heatmap-table')&&document.querySelector('#annual-month-detail')?.textContent.includes('2 月'));
    const februaryScale=await page.evaluate(()=>{
     const detail=document.querySelector('#annual-month-detail');
     const legend=detail.querySelector('.annual-heatmap-legend');
     const read=date=>{
      const cell=detail.querySelector('[data-heat-date="'+date+'"]');
      return {strength:cell?.style.getPropertyValue('--heat-strength')||'',strong:cell?.classList.contains('is-strong')||false};
     };
     return {
      swatches:[...legend.querySelectorAll('i.is-level-active')].map(node=>node.parentElement.textContent.trim()),
      legendText:legend.textContent,
      day10:read('2024-02-10'),day11:read('2024-02-11'),
     };
    });
    assert.deepEqual(februaryScale.swatches,['1 件','2 件','3 件','4 件','5 件','6 件','7 件','8 件'],'every month uses the same shared period scale');
    assert.equal(februaryScale.legendText.includes('7 件'),true);
    assert.equal(februaryScale.day10.strength,'30%');
    assert.equal(februaryScale.day11.strength,'40%');
    await page.locator('[data-annual-stat="events"]').click();
    await page.locator('#annual-months button').first().click();
    await page.locator('#annual-month-detail [data-annual-month-event]').first().waitFor();
    const perfFont=await page.evaluate(()=>{
     const title=document.querySelector('.annual-performance-title');
     return {
      size:parseFloat(getComputedStyle(title).fontSize),
      normal:parseFloat(getComputedStyle(document.body).fontSize),
      icon:Boolean(title.querySelector('.annual-performance-icon')),
     };
    });
    assert.equal(perfFont.size,perfFont.normal,'performance titles use normal event body text size');
    assert.equal(perfFont.icon,true,'performance titles keep their category icon');
    const readPerfIcon=()=>page.evaluate(title=>{
     const button=[...document.querySelectorAll('.annual-performance-title')].find(node=>node.textContent.includes(title));
     const icon=button?.querySelector('.annual-performance-icon');
     const name=button?.querySelector('.annual-performance-name');
     if(!icon||!name)return null;
     const range=document.createRange();
     range.selectNodeContents(name);
     const lines=[...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0);
     const iconBox=icon.getBoundingClientRect();
     return {
      lines:lines.length,
      iconCenter:iconBox.top+iconBox.height/2,
      firstLineCenter:lines[0].top+lines[0].height/2,
     };
    },'话剧'+longEnglish);
    const perfIcon390=await readPerfIcon();
    assert.ok(perfIcon390&&perfIcon390.lines>=2,'long performance titles wrap at 390px');
    assert.ok(Math.abs(perfIcon390.iconCenter-perfIcon390.firstLineCenter)<2.5,'performance icon aligns with the first wrapped title line at 390px');
    const readLongRow=()=>page.evaluate(title=>{
     const button=[...document.querySelectorAll('#annual-month-detail [data-annual-month-event]')].find(node=>node.textContent.includes(title));
     const row=button.closest('.annual-month-row');
     const time=row.querySelector('time');
     const range=document.createRange();
     range.selectNodeContents(button);
     const lines=[...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0);
     const rowBox=row.getBoundingClientRect(),buttonBox=button.getBoundingClientRect(),timeBox=time.getBoundingClientRect();
     const shortRow=[...document.querySelectorAll('#annual-month-detail .annual-month-row')].find(node=>node!==row);
     return {
      buttonX:buttonBox.left, timeWidth:timeBox.width, shortTimeWidth:shortRow?.querySelector('time')?.getBoundingClientRect().width||0,
      firstLineX:lines[0]?.left??null, lastLineX:lines[lines.length-1]?.left??null, lines:lines.length,
      topDiff:Math.abs(timeBox.top-buttonBox.top), rowHeight:rowBox.height, buttonBottom:buttonBox.bottom, rowBottom:rowBox.bottom,
      rowOverflow:row.scrollWidth>row.clientWidth+1, buttonOverflow:button.scrollWidth>button.clientWidth+1,
      linesRight:Math.max(...lines.map(rect=>rect.right)), buttonRight:buttonBox.right,
      detailOverflow:document.querySelector('#annual-month-detail').scrollWidth>document.querySelector('#annual-month-detail').clientWidth+1,
     };
    },longEnglish);
    const long390=await readLongRow();
    assert.ok(long390.lines>=2,'long continuous English title wraps to multiple lines at 390px');
    assert.ok(long390.topDiff<2,'date stays aligned with the first title line at 390px');
    assert.equal(long390.buttonBottom<=long390.rowBottom+1,true,'wrapped title stays inside its adaptive row at 390px');
    assert.equal(long390.rowOverflow||long390.buttonOverflow||long390.detailOverflow,false,'wrapped title never overflows horizontally at 390px');
    assert.ok(Math.abs(long390.firstLineX-long390.lastLineX)<1.5,'continuation lines share the title left edge at 390px');
    assert.ok(Math.abs(long390.timeWidth-long390.shortTimeWidth)<0.5,'long rows keep the fixed date column width');
    assert.ok(long390.linesRight<=long390.buttonRight+1,'wrapped lines stay within the title button');
    const longButton=page.locator('#annual-month-detail [data-annual-month-event]').filter({hasText:new RegExp('^'+longEnglish+'$')});
    await page.locator('#annual-month-detail .annual-month-row time').first().click();
    assert.equal(await page.locator('#event-detail-dialog').evaluate(dialog=>dialog.open),false,'clicking the long-row date does not open the event dialog');
    await longButton.click();
    await page.waitForSelector('#event-detail-dialog[open]');
    assert.match(await page.locator('#event-detail-title').textContent(),/Supercalifragilistic/);
    await page.locator('#event-detail-close').click();
    await page.waitForFunction(()=>!document.querySelector('#event-detail-dialog')?.open);
    await page.setViewportSize({width:320,height:700});
    await page.waitForFunction(()=>document.querySelector('#annual-month-detail')?.clientWidth<300);
    const long320=await readLongRow();
    assert.ok(long320.lines>=2,'long English title still wraps at 320px');
    assert.ok(long320.topDiff<2,'date stays aligned with the first title line at 320px');
    assert.equal(long320.buttonBottom<=long320.rowBottom+1,true,'wrapped title stays inside its adaptive row at 320px');
    assert.equal(long320.rowOverflow||long320.buttonOverflow||long320.detailOverflow,false,'long title never overflows at 320px');
    assert.ok(Math.abs(long320.firstLineX-long320.lastLineX)<1.5,'continuation lines keep the title left edge at 320px');
    assert.ok(Math.abs(long320.timeWidth-long320.shortTimeWidth)<0.5,'long rows keep the fixed date column width at 320px');
    const perfIcon320=await readPerfIcon();
    assert.ok(perfIcon320&&perfIcon320.lines>=2,'long performance titles wrap at 320px');
    assert.ok(Math.abs(perfIcon320.iconCenter-perfIcon320.firstLineCenter)<2.5,'performance icon aligns with the first wrapped title line at 320px');
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2024-01-10');
    await page.locator('#annual-range-to').fill('2024-01-20');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    assert.equal(await page.locator('#annual-year-distribution').count(),1,'a single-year custom period keeps its yearly summary');
    assert.equal(await page.locator('#annual-years .annual-year-bar').count(),1,'a single-year custom period renders its one year bar');
    assert.equal(await page.locator('#annual-years .annual-year-bar').first().getAttribute('data-annual-year'),'2024');
    const customHeat=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-month-heatmap-cell')];
     const cell=month=>{const node=cells.find(item=>item.dataset.heatYear==='2024'&&Number(item.dataset.heatMonth)===month);return {state:node?.dataset.heatState||'',count:node?.dataset.heatCount||'',aria:node?.getAttribute('aria-label')||'',title:node?.getAttribute('title')||'',className:node?.className||''};};
     return {
      outsideTotal:panel.querySelectorAll('.annual-month-heatmap-cell.is-outside').length,
      outside:cell(2),
      january:cell(1),
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
      headers:[...panel.querySelectorAll('.annual-month-year-head span')].map(node=>node.textContent.trim()),
     };
    });
    assert.equal(customHeat.outsideTotal,11,'only the touched month stays in range in a partial custom year');
    assert.match(customHeat.outside.className,/is-outside/,'months before or after the custom range use the outside state');
    assert.match(customHeat.outside.aria,/范围外/);
    assert.ok(customHeat.january.state==='active'||customHeat.january.state==='zero','the touched month stays distinct from outside months');
    assert.equal(customHeat.january.title,customHeat.january.aria);
    assert.match(customHeat.legend,/范围外/);
    assert.match(customHeat.legend,/无记录/);
    assert.deepEqual(customHeat.headers.slice(1),Array.from({length:12},(_,i)=>String(i+1)));
    await page.locator('[data-annual-stat="events"]').click();
    const sparseCategories=await page.evaluate(()=>{
     const module=document.querySelector('#annual-detail .annual-side-module');
     const items=[...module.querySelectorAll('.annual-category-item')];
     return {
      count:items.length,
      top:items.every(item=>item.classList.contains('is-top')),
      names:items.map(item=>item.querySelector('.annual-category-name')?.textContent.trim()||''),
      more:module.querySelectorAll('.annual-bar-more-item').length,
      bars:module.querySelectorAll('.annual-bars, .annual-bar, .annual-bar-stem').length,
      overflow:module.scrollWidth>module.clientWidth+1,
      sameRow:items.length<2||items.every(item=>Math.abs(item.getBoundingClientRect().top-items[0].getBoundingClientRect().top)<=1),
      fits:items.every(item=>item.scrollWidth<=item.clientWidth+1),
     };
    });
    assert.equal(sparseCategories.count,2,'fewer than three categories render only the actual categories');
    assert.equal(sparseCategories.top,true,'all categories under three use the top rank treatment');
    assert.ok(sparseCategories.names.length===2&&sparseCategories.names.every(Boolean),'sparse category rows keep their names');
    assert.equal(sparseCategories.more,0,'fewer than eight categories keep no compact remainder');
    assert.equal(sparseCategories.bars,0,'sparse categories keep no bar chart');
    assert.equal(sparseCategories.overflow,false,'sparse category rows fit the narrow card');
    assert.equal(sparseCategories.sameRow,true,'fewer categories share the actual row count');
    assert.equal(sparseCategories.fits,true,'sparse category rows keep their content inside');
    await page.setViewportSize({width:1280,height:900});
    await page.locator('#annual-year-select').selectOption('2024');
    await page.waitForFunction(()=>document.querySelector('#annual-review').dataset.year==='2024');
    await page.waitForFunction(()=>{const b=document.querySelector('#annual-export');const retry=document.querySelector('#annual-map-retry');return (b&&!b.disabled)||(retry&&!retry.hidden);},null,{timeout:20000});
    for(const key of ['events','days','places','partners']){
     const stat=page.locator('[data-annual-stat="'+key+'"]');
     if((await stat.getAttribute('aria-pressed'))!=='true')await stat.click();
     await page.locator('#annual-detail').waitFor({state:'visible'});
     if(key==='days')await page.locator('#annual-detail .annual-year-heatmap').waitFor();
     const layout=await page.evaluate(key=>{
      const detail=document.querySelector('#annual-detail'),body=detail.querySelector('.annual-detail-body');
      const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const summary=detail.querySelector('#annual-summary'),side=detail.querySelector('#annual-metric-side');
      const cards=[...detail.querySelectorAll('.annual-module, .annual-first-places')].filter(node=>node.checkVisibility()&&!node.closest('.annual-map-panel')&&!node.closest('#annual-footprint'));
      const head=detail.querySelector('.annual-month-head h3');
      return {
       tracks:getComputedStyle(body).gridTemplateColumns==='none'?[]:getComputedStyle(body).gridTemplateColumns.trim().split(/\s+/).map(parseFloat),
       overflow:detail.scrollWidth>detail.clientWidth+1,
       summary:rect(summary),side:rect(side),sideDisplay:getComputedStyle(side).display,
       cards:cards.map(node=>({...rect(node),id:node.id,className:node.className})),
       dotContent:head?getComputedStyle(head,'::before').content:'',
      };
     },key);
     assert.equal(layout.overflow,false,key+' wide detail has no horizontal overflow');
     assert.equal(layout.tracks.length,2,key+' wide detail uses two columns');
     assert.ok(Math.abs(layout.tracks[0]-layout.tracks[1])<1,key+' wide detail columns are equal width');
     assert.equal(layout.dotContent,'none',key+' monthly chart heading has no metric dot');
     if(key==='days'||key==='partners'){
      assert.ok(Math.abs(layout.summary.width-layout.side.width)<1,key+' summary and side card have equal widths');
      assert.ok(Math.abs(layout.summary.top-layout.side.top)<2,key+' summary and side card sit side by side');
      assert.ok(layout.summary.right<=layout.side.left+1,key+' reading order keeps the summary on the left');
      assert.notEqual(layout.sideDisplay,'contents',key+' side card keeps its own frame');
     }else if(key==='events'){
      const category=layout.cards.find(card=>/annual-side-module/.test(card.className));
      const performance=layout.cards.find(card=>/annual-performance-panel/.test(card.className));
      assert.ok(category&&performance,'events wide layout keeps category and performance cards');
      assert.ok(Math.abs(layout.summary.width-category.width)<1,'events summary and category cards have equal widths');
      assert.ok(Math.abs(layout.summary.top-category.top)<2&&layout.summary.right<=category.left+1,'events summary and category cards sit side by side in reading order');
      assert.ok(performance.top>=Math.max(layout.summary.bottom,category.bottom)-1,'events performance card follows the paired cards');
      assert.ok(performance.left<=layout.summary.left+1&&performance.right>=category.right-1,'unpaired performance card uses the full width');
     }else if(key==='places'){
      const top=layout.cards.find(card=>/annual-side-module/.test(card.className));
      const first=layout.cards.find(card=>/annual-first-places/.test(card.className));
      assert.ok(top,'places wide layout keeps the top-place card');
      assert.ok(Math.abs(layout.summary.width-top.width)<1,'places summary and top-place cards have equal widths');
     assert.ok(Math.abs(layout.summary.top-top.top)<2&&layout.summary.right<=top.left+1,'places summary and top-place cards sit side by side in reading order');
     if(first){
      assert.ok(Math.abs(first.width-top.width)<1,'first-record card matches the top-place card width at half page width');
      assert.ok(Math.abs(first.left-top.left)<1,'first-record card sits in the same column as the top-place card');
      assert.ok(first.top>=top.bottom-1,'first-record card sits below the top-place card');
      assert.ok(Math.abs((first.top-top.bottom)-10)<=2,'first-record card follows the top-place card with the shared column gap');
      const beforeDetail=await page.evaluate(()=>{
       const rect=node=>{const r=node.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
       return {
        summary:rect(document.querySelector('#annual-summary')),
        top:rect(document.querySelector('#annual-detail .annual-side-module')),
        first:rect(document.querySelector('.annual-first-places')),
       };
      });
      await page.locator('#annual-months button').first().click();
      await page.locator('#annual-month-detail').waitFor({state:'visible'});
      const withMonthDetail=await page.evaluate(()=>{
       const rect=node=>{const r=node.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
       return {
        summary:rect(document.querySelector('#annual-summary')),
        top:rect(document.querySelector('#annual-detail .annual-side-module')),
        first:rect(document.querySelector('.annual-first-places')),
       };
      });
      assert.ok(withMonthDetail.summary.height>beforeDetail.summary.height+10,'expanding monthly places grows only the monthly distribution column');
      assert.ok(Math.abs(withMonthDetail.first.top-beforeDetail.first.top)<=1.5,'first-record card does not move when monthly distribution grows');
      assert.ok(Math.abs((withMonthDetail.first.top-withMonthDetail.top.bottom)-10)<=2,'first-record card remains directly under top places');
      assert.ok(withMonthDetail.first.top<withMonthDetail.summary.bottom,'first-record card stays beside the taller monthly distribution instead of being pushed below it');
      await page.locator('#annual-months button').first().click();
      await page.locator('#annual-month-detail').waitFor({state:'hidden'});
     }
     }
     if(key==='days'){
      const wideHeat=await page.evaluate(()=>{
       const panel=document.querySelector('#annual-detail .annual-year-heatmap');
       const weeks=[...panel.querySelectorAll('.annual-year-week-number')].map(node=>{
        const rect=node.getBoundingClientRect();
        return {text:node.textContent.trim(),visible:getComputedStyle(node).visibility!=='hidden',left:rect.left,right:rect.right,top:rect.top};
       });
       const labels=[...panel.querySelectorAll('.annual-year-band')].flatMap(band=>{
        const bandBox=band.getBoundingClientRect();
        const cells=[...band.querySelectorAll('.annual-heatmap-cell[data-heat-date]')];
        return [...band.querySelectorAll('.annual-year-month')].map(label=>{
         const text=label.textContent.trim();
         const month=Number(text.match(/(\d+)月$/)?.[1]||0);
         const monthCells=cells.filter(cell=>Number(cell.dataset.heatDate.slice(5,7))===month);
         const left=Math.min(...monthCells.map(cell=>cell.getBoundingClientRect().left));
         const right=Math.max(...monthCells.map(cell=>cell.getBoundingClientRect().right));
         const rect=label.getBoundingClientRect();
         return {text,center:(rect.left+rect.right)/2,expected:(left+right)/2,within:rect.left>=bandBox.left-1&&rect.right<=bandBox.right+1};
        });
       });
       return {weeks,labels,overflow:panel.scrollWidth>panel.clientWidth+1};
      });
      assert.equal(wideHeat.weeks.length,53,'1280 heatmap keeps all actual weeks');
      assert.equal(wideHeat.weeks.filter(week=>week.visible).length,53,'1280 heatmap shows every week label when space allows');
      for(let index=1;index<wideHeat.weeks.length;index++){
       if(Math.abs(wideHeat.weeks[index].top-wideHeat.weeks[index-1].top)<2)
        assert.ok(wideHeat.weeks[index].left>=wideHeat.weeks[index-1].right-1,'1280 week labels do not overlap');
      }
      assert.equal(wideHeat.labels.length,12,'1280 heatmap keeps twelve month labels');
      assert.ok(wideHeat.labels.every(label=>Math.abs(label.center-label.expected)<1.5&&label.within),'1280 month labels center over actual month spans');
      assert.equal(wideHeat.overflow,false,'1280 heatmap fits its side card');
     }
    }
    await page.locator('#annual-year-select').selectOption('range');
    await page.locator('#annual-range-from').fill('2022-12-31');
    await page.locator('#annual-range-to').fill('2023-01-01');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelectorAll('#annual-overview-table tbody tr').length===2&&document.querySelector('#annual-overview-table tbody tr')?.innerText.includes('2022年'));
    if(await page.locator('#annual-overview').evaluate(node=>node.hidden)){
      await page.locator('.annual-stat[aria-pressed="true"]').click();
      await page.waitForFunction(()=>!document.querySelector('#annual-overview')?.hidden);
    }
    const customOverview=await page.evaluate(()=>({
      title:document.querySelector('#annual-overview-title')?.textContent.trim()||'',
      labels:[...document.querySelectorAll('#annual-overview-table tbody tr th')].map(node=>node.innerText.trim()),
      monthCharts:document.querySelectorAll('#annual-months, #annual-month-detail, #annual-year-detail').length,
      yearChartHidden:document.querySelector('#annual-year-distribution')?.hidden!==false,
    }));
    assert.equal(customOverview.title,'年度概览','custom homepage summarizes natural years');
    assert.deepEqual(customOverview.labels,['2022年','2023年'],'custom homepage renders one row per natural year');
    assert.equal(customOverview.monthCharts,0,'custom homepage drops the duplicate monthly chart and month tables');
    assert.equal(customOverview.yearChartHidden,true,'custom homepage keeps only its yearly overview table');
    await page.locator('[data-annual-overview-year="2022"]').click();
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-body').isVisible(),true,'year records expand in place without replacing the review page');
    assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),0);
    const overviewYearRecords=await page.evaluate(()=>{
      const panel=document.querySelector('#annual-drilldown');
      return {
        rows:panel.querySelectorAll('.annual-inline-events .annual-month-event-title').length,
        details:[...panel.querySelectorAll('.annual-month-row time')].map(node=>node.textContent.trim()),
        inOverview:Boolean(panel.closest('#annual-overview-table')),
        monthTableRows:panel.querySelectorAll('tr[data-year-month-row]').length,
      };
    });
    assert.equal(overviewYearRecords.rows,0,'a zero year expands an empty record list instead of a twelve-month table');
    assert.match(await page.locator('#annual-drilldown').textContent(),/暂无记录/,'empty year expansion explains there are no in-range records');
    assert.equal(overviewYearRecords.inOverview,true,'year records open inside the overview module');
    assert.equal(overviewYearRecords.monthTableRows,0,'year expansion no longer renders a twelve-month table');
    await page.locator('.annual-trigger-active').click();
    await page.locator('#annual-drilldown').waitFor({state:'hidden'});
    await page.locator('[data-annual-stat="days"]').click();
    await page.locator('#annual-detail .annual-year-heatmap').waitFor();
    assert.equal(await page.locator('#annual-months, #annual-month-detail').count(),0,'custom metric details drop the duplicate monthly chart and month detail');
    const customYears=await page.evaluate(()=>({
      title:document.querySelector('#annual-year-title')?.textContent.trim()||'',
      years:[...document.querySelectorAll('#annual-years .annual-year-bar')].map(node=>({
        year:node.dataset.annualYear,label:node.getAttribute('aria-label')||'',title:node.getAttribute('title')||'',
        short:node.querySelector('.annual-year-label')?.textContent.trim()||'',text:node.textContent.trim(),
        top:node.getBoundingClientRect().top,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,
      })),
      unit:document.querySelector('#annual-detail-unit')?.textContent||'',
    }));
    const customYearsFit=await page.locator('#annual-years').evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth}));
    assert.equal(customYears.title,'年度分布','custom metric details keep the yearly distribution as their only yearly summary');
    assert.deepEqual(customYears.years.map(item=>item.year),['2022','2023'],'yearly distribution lists natural years in ascending order');
    assert.ok(customYears.years.every(item=>item.label.startsWith(item.year+'年，')&&item.title===item.label),'yearly bars expose full years in aria and hover hints');
    assert.deepEqual(customYears.years.map(item=>item.short),["'22","'23"],'yearly bar labels shorten to two-digit years');
    assert.ok(customYears.years.every(item=>item.short==="'"+item.year.slice(-2)&&!item.text.includes(item.year+'年')),'visible yearly labels use the short year form');
    assert.ok(customYears.years.every(item=>Math.abs(item.top-customYears.years[0].top)<=1),'yearly bars share a single row');
    assert.ok(customYearsFit.scroll<=customYearsFit.client+1,'yearly bars fit the container without wrapping overflow');
    assert.match(await page.locator('#annual-years .annual-year-bar').first().getAttribute('aria-label'),/^2022年，\d+ 天$/,'yearly distribution switches units with the metric');
    const readMatrix=()=>page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-month-heatmap-cell')];
     const node=(y,m)=>cells.find(item=>Number(item.dataset.heatYear)===y&&Number(item.dataset.heatMonth)===m);
     return {
      years:[...panel.querySelectorAll('.annual-month-year-row:not(.annual-month-year-head) .annual-month-year-label')].map(el=>el.textContent.trim()),
      cellCount:cells.length,
      outside:panel.querySelectorAll('.annual-month-heatmap-cell.is-outside').length,
      zero:panel.querySelectorAll('.annual-month-heatmap-cell.is-level-0').length,
      active:panel.querySelectorAll('.annual-month-heatmap-cell.is-level-active').length,
      clipped:panel.querySelectorAll('.annual-month-heatmap-cell.is-clipped').length,
      monthHeaders:[...panel.querySelectorAll('.annual-month-year-head span')].slice(1).map(el=>el.textContent.trim()),
      cells:cells.map(el=>({year:Number(el.dataset.heatYear),month:Number(el.dataset.heatMonth),state:el.dataset.heatState||'',aria:el.getAttribute('aria-label')||''})),
      legend:panel.querySelector('.annual-heatmap-legend')?.textContent||'',
      scale:[...panel.querySelectorAll('.annual-heatmap-legend span')].filter(span=>/\d+ 天/.test(span.textContent)).map(span=>span.textContent.trim()),
     };
    });
    const crossYearMatrix=await readMatrix();
    assert.deepEqual(crossYearMatrix.years,["'22","'23"],'custom heatmap lists every touched natural year');
    assert.equal(crossYearMatrix.cellCount,24,'custom heatmap keeps 12 month columns per year');
    assert.equal(crossYearMatrix.outside,22,'out-of-range months remain separate from in-range months');
    assert.equal(crossYearMatrix.active+crossYearMatrix.zero,2,'the two in-range months are zero or active, never outside');
    const cellOf=(matrix,y,m)=>matrix.cells.find(cell=>cell.year===y&&cell.month===m)||{state:'',aria:''};
    assert.equal(cellOf(crossYearMatrix,2022,12).state,'zero');
    assert.equal(cellOf(crossYearMatrix,2023,1).state,'zero');
    assert.match(cellOf(crossYearMatrix,2022,12).aria,/2022年12月，0 个活跃日，无记录/);
    assert.match(cellOf(crossYearMatrix,2023,1).aria,/2023年1月，0 个活跃日，无记录/);
    assert.match(cellOf(crossYearMatrix,2022,11).aria,/2022年11月，范围外/);
    assert.match(crossYearMatrix.legend,/范围外/);
    assert.match(crossYearMatrix.legend,/无记录/);
    assert.deepEqual(crossYearMatrix.scale,[],'empty matrix legend shows no value swatch');
    assert.deepEqual(await page.locator('.annual-month-year-label[role="rowheader"]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['2022年','2023年']);
    assert.deepEqual(crossYearMatrix.monthHeaders,Array.from({length:12},(_,i)=>String(i+1)));
    await page.locator('#annual-range-from').fill('2022-12-01');
    await page.locator('#annual-range-to').fill('2023-01-31');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelectorAll('#annual-detail .annual-month-heatmap-cell').length===24);
    const fullMonthMatrix=await readMatrix();
    assert.equal(fullMonthMatrix.outside,22,'full-month cross-year range still marks untouched months outside');
    assert.equal(fullMonthMatrix.clipped,0,'full calendar months are not clipped at either edge');
    await page.locator('#annual-range-from').fill('2022-11-15');
    await page.locator('#annual-range-to').fill('2024-02-10');
    await page.locator('#annual-range-to').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelectorAll('#annual-detail .annual-month-year-row:not(.annual-month-year-head)').length===3);
    const multiYearMatrix=await readMatrix();
    assert.deepEqual(multiYearMatrix.years,["'22","'23","'24"]);
    assert.equal(multiYearMatrix.cellCount,36,'three touched years keep twelve month cells each');
    assert.equal(multiYearMatrix.outside,20,'untouched leading and trailing months are outside the range');
    assert.equal(multiYearMatrix.clipped,2,'the first and last partial months are clipped to the selected dates');
    assert.equal(multiYearMatrix.active+multiYearMatrix.zero,16,'every in-range month is either zero or active');
    assert.equal(multiYearMatrix.scale.length,2,'multi-level matrix legend keeps its minimum and maximum swatches');
    assert.notEqual(multiYearMatrix.scale[0],multiYearMatrix.scale[1],'multi-level legend values are distinct');
    const readYearBars=()=>page.evaluate(()=>{
     const bars=[...document.querySelectorAll('#annual-years .annual-year-bar')];
     const container=document.querySelector('#annual-years');
     return {
      bars:bars.map(node=>{const box=node.getBoundingClientRect(),label=node.querySelector('.annual-year-label');return {year:node.dataset.annualYear,short:label?.textContent.trim()||'',aria:node.getAttribute('aria-label')||'',title:node.getAttribute('title')||'',expanded:node.getAttribute('aria-expanded'),top:box.top,left:box.left,right:box.right,labelScroll:label?.scrollWidth||0,labelClient:label?.clientWidth||0};}),
      client:container?.clientWidth||0,scroll:container?.scrollWidth||0,
     };
    });
    const wideYears=await readYearBars();
    assert.equal(wideYears.bars.length,3,'multi-year custom period lists every natural year');
    assert.deepEqual(wideYears.bars.map(item=>item.short),["'22","'23","'24"],'multi-year labels abbreviate each natural year');
    assert.ok(wideYears.bars.every(item=>item.title===item.aria&&item.title.startsWith(item.year+'年，')),'year bars keep full years in hover and aria labels');
    assert.ok(wideYears.bars.every(item=>Math.abs(item.top-wideYears.bars[0].top)<=1),'1280 yearly bars share a single row');
    assert.ok(wideYears.scroll<=wideYears.client+1,'1280 yearly bars fit on one row without overflow');
    await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').click();
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-body').isVisible(),true,'year summary expands records in place without replacing the review page');
    const yearRecords=await page.evaluate(()=>{
      const panel=document.querySelector('#annual-drilldown');
      return {
        rows:panel.querySelectorAll('.annual-inline-events .annual-month-event-title').length,
        details:[...panel.querySelectorAll('.annual-month-row time')].map(node=>node.textContent.trim()),
        inYearDistribution:Boolean(panel.closest('#annual-year-distribution')),
        monthTable:panel.querySelectorAll('tr[data-year-month-row]').length,
        yearDetail:document.querySelectorAll('#annual-year-detail').length,
      };
    });
    assert.ok(yearRecords.rows>=1,'expanded year includes its in-range records');
    assert.ok(yearRecords.details.every(text=>text.startsWith("'24/")),'expanded year records only include that natural year');
    assert.equal(yearRecords.inYearDistribution,true,'year records expand inside the year distribution module');
    assert.equal(yearRecords.monthTable,0,'year expansion does not render a twelve-month statistics table');
    assert.equal(yearRecords.yearDetail,0,'the old twelve-month detail container is removed');
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').getAttribute('aria-expanded'),'true');
    await page.locator('.annual-trigger-active').click();
    await page.locator('#annual-drilldown').waitFor({state:'hidden'});
    assert.ok(await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').evaluate(node=>node===document.activeElement),'closing year records restores focus to its year bar');
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2024"]').getAttribute('aria-expanded'),'false');
    await page.locator('#annual-years .annual-year-bar[data-annual-year="2023"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('#annual-drilldown').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-drilldown [data-annual-inline-event]').count(),0);
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2023"]').getAttribute('aria-expanded'),'true');
    assert.match(await page.locator('#annual-drilldown').textContent(),/暂无记录/,'keyboard-opened empty year explains there are no in-range records');
    await page.locator('.annual-trigger-active').click();
    await page.locator('#annual-drilldown').waitFor({state:'hidden'});
    assert.equal(await page.locator('#annual-years .annual-year-bar[data-annual-year="2023"]').getAttribute('aria-expanded'),'false');
    await page.setViewportSize({width:320,height:700});
    await page.waitForFunction(()=>document.querySelectorAll('#annual-years .annual-year-bar').length===3);
    const narrowYears=await readYearBars();
    assert.equal(narrowYears.bars.length,3,'320 keeps all natural years in the yearly distribution');
    assert.ok(narrowYears.bars.every(item=>Math.abs(item.top-narrowYears.bars[0].top)<=1),'320 yearly bars share a single row');
    assert.ok(narrowYears.scroll<=narrowYears.client+1,'320 yearly bars fit without horizontal overflow');
    assert.ok(narrowYears.bars.every(item=>item.labelScroll<=item.labelClient+1),'320 short year labels are not clipped');
    assert.ok(narrowYears.bars.every((item,index)=>narrowYears.bars.slice(index+1).every(other=>item.right<=other.left+1||other.right<=item.left+1)),'320 yearly bars do not overlap');
    const narrowHeat=await page.evaluate(()=>{
     const panel=document.querySelector('#annual-detail .annual-year-heatmap');
     const cells=[...panel.querySelectorAll('.annual-month-heatmap-cell')];
     return {rows:panel.querySelectorAll('.annual-month-year-row').length,minHeight:Math.min(...cells.map(cell=>cell.getBoundingClientRect().height))};
    });
    assert.equal(narrowHeat.rows,4,'320 keeps the month header row plus three year rows');
    assert.ok(narrowHeat.minHeight>=24,'320 month cells keep a readable minimum height');
    await page.setViewportSize({width:1280,height:900});
   } finally {
    await page.close();
   }
}
