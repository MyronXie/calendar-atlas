import assert from 'node:assert/strict';

// Annual switching performance probe.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runAnnualPerf(ctx) {
 const {browser,origin} = ctx;
  const pad=value=>String(value).padStart(2,'0');
  const perfIcs=count=>{
   const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Synthetic annual perf//EN'];
   for(let i=0;i<count;i++){
    const year=2024+(i%2),month=(Math.floor(i/2)%12)+1,day=1+(Math.floor(i/24)%28);
    const date=year+pad(month)+pad(day);
    rows.push('BEGIN:VEVENT','UID:perf-'+i,'DTSTART:'+date+'T100000Z','DTEND:'+date+'T110000Z','SUMMARY:Perf event '+i,'LOCATION:Place '+(i%5),'DESCRIPTION:Partner: P'+(i%5),'END:VEVENT');
   }
   rows.push('END:VCALENDAR');
   return rows.join('\r\n');
  };
  const median=values=>{const sorted=[...values].sort((a,b)=>a-b),middle=sorted.length>>1;return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;};
  for(const count of [1000,10000]){
   const page=await browser.newPage({viewport:{width:1280,height:900}});
   try{
    await page.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:perfIcs(count)}));
    await page.clock.setFixedTime(new Date(2026,5,14,12));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:30000});
    await page.locator('#annual').click();
    await page.waitForFunction(()=>document.querySelector('#annual-body .annual-stats'),null,{timeout:30000});
    const rounds=[];
    for(let round=0;round<5;round++){
     const year=round%2?2024:2025;
     const record=await page.evaluate(async year=>{
      const start=performance.now();
      const select=document.querySelector('#annual-year-select');
      select.value=String(year);
      select.dispatchEvent(new Event('change',{bubbles:true}));
      const sync=performance.now()-start;
      const first=await new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-start)));
      const second=await new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-start)));
      return {year,sync,first,second};
     },year);
     rounds.push(record);
    }
    const summary={count,medianSync:Math.round(median(rounds.map(r=>r.sync))*10)/10,medianSecond:Math.round(median(rounds.map(r=>r.second))*10)/10,rounds:rounds.map(r=>({sync:Math.round(r.sync*10)/10,second:Math.round(r.second*10)/10}))};
    console.log('annual perf '+JSON.stringify(summary));
    assert.ok(summary.medianSync>0&&summary.medianSync<2000,'annual year switch median stays bounded at '+count+' events');
    await page.locator('[data-annual-stat="events"]').click();
    await page.locator('#annual-detail').waitFor({state:'visible'});
    assert.equal(await page.locator('#annual-month-detail').isHidden(),true,'overview keeps month details hidden until a month is selected');
    await page.locator('#annual-months button').first().click();
    await page.locator('#annual-month-detail').waitFor({state:'visible'});
   }finally{await page.close();}
  }
  console.log('annual perf ok');
}
