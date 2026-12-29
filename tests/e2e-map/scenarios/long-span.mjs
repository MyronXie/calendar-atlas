import assert from 'node:assert/strict';

// Long-span overview and period preview (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runLongSpan(ctx) {
 const {browser,origin,syntheticSpanIcs} = ctx;
   const spanIcs = syntheticSpanIcs(2003,2022,2019,120);
   const span = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
   try {
    await span.route('**/api/calendar',(route)=>route.fulfill({contentType:'text/calendar',body:spanIcs}));
    await span.goto(origin);
    await span.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    if (await span.locator('#timeline-body').isHidden()) await span.click('#collapse-timeline');
    await span.click('#timeline-range');
    await span.fill('#from','2003-01-01');
    await span.fill('#to','2022-12-31');
    await span.locator('#timeline-range-form button[type="submit"]').click();
    await span.waitForFunction(()=>document.querySelector('#timeline-range-dialog')?.open===false);
    await span.locator('#timeline-mode-overview').click();
    await span.waitForFunction(()=>document.querySelectorAll('#yearbars .year-bar').length===240,null,{timeout:15000});
    await span.waitForFunction(()=>{
     const bands=document.querySelectorAll('#timeline-year-bands .timeline-year-band');
     const counts=[...document.querySelectorAll('#timeline-year-bands .timeline-year-count')];
     return bands.length===20 && counts.some(count=>!count.hasAttribute('hidden')&&count.textContent.trim().length>=3);
    },null,{timeout:15000});

    // A long span must never clip a visible three-digit yearly count or let neighbours collide.
    const bands = await span.evaluate(()=>[...document.querySelectorAll('#timeline-year-bands .timeline-year-band')].map(band=>{
     const count=band.querySelector('.timeline-year-count');
     const countRect=count.getBoundingClientRect();
     const bandRect=band.getBoundingClientRect();
     return {total:band.getAttribute('data-year-total'),hidden:count.hasAttribute('hidden'),
      text:count.textContent.trim(),left:countRect.left,right:countRect.right,width:countRect.width,
      bandWidth:bandRect.width,clientWidth:count.clientWidth,scrollWidth:count.scrollWidth};
    }));
    assert.equal(bands.length,20,'twenty synthetic years should render one band each');
    const bigYear = bands.find(band=>band.total==='120');
    assert.ok(bigYear,'2019 should carry a three-digit total');
    assert.equal(bigYear.hidden,false,'a three-digit yearly count should stay visible when it fits');
    assert.equal(bigYear.text,'120');
    const visible = bands.filter(band=>!band.hidden).sort((a,b)=>a.left-b.left);
    const triple = visible.filter(band=>band.text.length>=3);
    assert.ok(triple.length>=1,'at least one three-digit yearly count is visible');
    for (const band of triple) {
     assert.ok(band.width>0,'yearly count is rendered');
     assert.ok(band.width<=band.bandWidth+1,'three-digit count '+band.text+' must not be clipped ('+band.width+' > '+band.bandWidth+')');
     assert.ok(band.scrollWidth<=band.clientWidth+1,'three-digit count text must not be truncated');
    }
    for (let index=1;index<visible.length;index++) {
     assert.ok(visible[index].left>=visible[index-1].right-1,'adjacent yearly counts must not overlap: '+visible[index-1].text+' / '+visible[index].text);
    }

    const readRange=async()=>(await span.locator('#timeline-range-label').textContent()).trim();
    const waitRange=(expected)=>span.waitForFunction(value=>document.querySelector('#timeline-range-label')?.textContent===value,expected,{timeout:15000});
    const periodVisible=()=>span.locator('#overview-period').waitFor({state:'visible'});
    const mayBar = span.locator('#yearbars .year-bar[data-period="24232"]');
    const rangeBefore = await readRange();
    await mayBar.click();
    await periodVisible();
    assert.match((await span.locator('#overview-current').textContent()).trim(),/2019\/05/,'month preview labels the year and month');
    assert.match((await span.locator('#overview-current').textContent()).trim(),/10\s*件/,'month preview counts the month total');
    assert.equal((await span.locator('#overview-view').textContent()).trim(),'查看当月');
    assert.equal(await readRange(),rangeBefore,'previewing a month must not change the range');
    await span.locator('#overview-close').click();
    await span.locator('#overview-period').waitFor({state:'hidden'});
    assert.equal(await readRange(),rangeBefore,'closing the month preview must not change the range');

    await mayBar.focus();
    await span.keyboard.press('Enter');
    await periodVisible();
    assert.equal(await span.locator('#overview-view').evaluate(button=>button===document.activeElement),true,'keyboard preview focuses the view button');
    await span.keyboard.press('Escape');
    await span.locator('#overview-period').waitFor({state:'hidden'});
    assert.equal(await readRange(),rangeBefore,'Escape keeps the range unchanged');

    await mayBar.click();
    await periodVisible();
    await span.locator('#overview-view').click();
    assert.equal(await readRange(),rangeBefore,'month selection keeps the original range');
    assert.match(await span.locator('#timeline-date-conditions').textContent(),/2019年/);
    assert.match(await span.locator('#timeline-date-conditions').textContent(),/5月/);
    await span.locator('#timeline-mode-focus').click();
    await span.locator('#timeline-clear-dates').click();
    await span.locator('#timeline-mode-overview').click();
    assert.equal(await readRange(),rangeBefore);
    assert.equal(await span.locator('#overview-period').isHidden(),true,'viewing a month dismisses the preview');

    const monthRange = await readRange();
    const yearSpan = span.locator('#timeline-month-axis span[data-axis-year="2019"]');
    await yearSpan.click();
    await periodVisible();
    assert.match((await span.locator('#overview-current').textContent()).trim(),/2019年/,'year preview labels the year');
    assert.match((await span.locator('#overview-current').textContent()).trim(),/120\s*件/,'year preview counts the yearly total');
    assert.equal((await span.locator('#overview-view').textContent()).trim(),'查看当年');
    assert.equal(await readRange(),monthRange,'previewing a year must not change the range');
    await span.locator('#overview-close').click();
    await span.locator('#overview-period').waitFor({state:'hidden'});
    assert.equal(await readRange(),monthRange,'closing the year preview must not change the range');

    await yearSpan.focus();
    await span.keyboard.press('Enter');
    await periodVisible();
    await span.locator('#overview-view').click();
    await waitRange('2019/01/01~2019/12/31');

    // Heatmap keyboard behaviour must survive alongside the overview preview.
    await span.locator('#timeline-mode-heatmap').click();
    const dayCell = span.locator('#timeline-day-grid [data-day="2019-01-05"]');
    await dayCell.waitFor({timeout:10000});
    await dayCell.focus();
    await dayCell.press('Enter');
    await span.waitForFunction(()=>/2019\/01\/05/.test(document.querySelector('#heat-current')?.textContent||''),null,{timeout:5000});
    assert.match((await span.locator('#heat-current').textContent()).trim(),/件/,'heatmap keyboard preview shows a day count');
    await span.keyboard.press('Escape');
    await span.locator('#heat-day').waitFor({state:'hidden'});
   } finally {
    await span.close();
   }
}
