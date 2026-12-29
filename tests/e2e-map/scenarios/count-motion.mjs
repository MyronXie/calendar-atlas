import assert from 'node:assert/strict';
import path from 'node:path';

// Count-up motion and reduced-motion behavior.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runCountMotion(ctx) {
 const {browser,origin,repoRoot,safePath,syntheticReviewIcs} = ctx;
  const ics=syntheticReviewIcs().replace(/^SUMMARY:.*$/gm,'SUMMARY:生日');
  for(const [mode,width] of [['desktop',1280],['desktop',320],['desktop',390],['static',390]]){
   const probe=await browser.newPage({viewport:{width,height:844},hasTouch:width<720,reducedMotion:'no-preference',serviceWorkers:'block'});
   try{
    await probe.clock.setFixedTime(new Date(2024,11,31,12));
    if(mode==='static'){
     const root=path.join(repoRoot,'mobile');
     await probe.route(origin+'**',route=>route.fulfill({path:safePath(root,new URL(route.request().url()).pathname)}));
    }else await probe.route('**/api/calendar',route=>route.fulfill({contentType:'text/calendar',body:ics}));
    await probe.goto(origin);
    if(mode==='static'){
     await probe.locator('#atlas-import-card input[type=file]').setInputFiles({name:'review.ics',mimeType:'text/calendar',buffer:Buffer.from(ics)});
     await Promise.all([probe.waitForEvent('load'),probe.locator('#imp-go').click()]);
    }
    await probe.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:10000});
    const controls=selector=>probe.locator(selector).evaluateAll(buttons=>buttons.filter(b=>b.checkVisibility()).map(b=>{
     const svg=b.querySelector('svg');
     const ref=svg.querySelector('use').getAttribute('href');
     const box=svg.getBoundingClientRect();
     return [b.id||b.title,b.offsetWidth,b.offsetHeight,box.width,box.height,ref,document.querySelector(ref).getAttribute('stroke-width')];
    }));
    await probe.locator('#showsearch').waitFor({timeout:4000});
    const events=await controls('#event-display-options button');
    const nav=probe.locator('.mobile-nav[data-mobile-view="home"]');
    if(width<720)await nav.locator('[data-mobile-target="places"]').click();
    await probe.locator('#insight-sort').waitFor({state:'attached',timeout:5000});
    const places=await controls('#places-header-controls > *');
    await probe.locator('#places-scope').click();
    const all=await controls('#places-scope');
    console.log(mode,width,JSON.stringify({events,places,all}));
    assert.equal(all[0][5],'#icon-expand');
    assert.deepEqual(events[0].slice(1),places.find(([id])=>id==='places-search').slice(1));
    for(const icon of [...places,...all]){
     assert.deepEqual(icon.slice(3,5),events[0].slice(3,5));
     assert.equal(icon[6],events[0][6]);
    }
    await probe.locator('#places-scope').click();
    if(width!==390)continue;
    await nav.locator('[data-mobile-target="home"]').click();
    for(const [button,selector] of [['toggle-drawer','.rank-row b'],['annual','.annual-stat b']]){
     const result=await probe.evaluate(async ([button,selector])=>{
      const nodes=new Set(),frames=[];
      document.getElementById(button).click();
      const start=performance.now();
      while(performance.now()-start<2000){
       await new Promise(requestAnimationFrame);
       const node=document.querySelector(selector);
       if(!node?.getClientRects().length)continue;
       nodes.add(node);
       const value=node.textContent;
       if(frames.at(-1)?.[1]!==value)frames.push([Math.round(performance.now()-start),value]);
      }
      return {duration:getComputedStyle(document.documentElement).getPropertyValue('--motion-count'),reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,nodes:nodes.size,frames};
     },[button,selector]);
     console.log(mode,selector,JSON.stringify(result));
     assert.equal(result.reduced,false);
     assert.ok(result.frames.some(([,v])=>Number(v)>0&&Number(v)<12),mode+' '+selector+' animates');
     assert.equal(result.frames.at(-1)[1],'12');
     if(button==='annual'){
      await probe.locator('#annual-export:enabled').waitFor({timeout:8000});
      assert.equal(await probe.locator('.annual-stat[aria-pressed=true]').count(),0);
      assert.equal(result.nodes,1,'loading maps preserves the original counter');
      assert.ok(result.frames.every(([,v],i,frames)=>!i||Number(v)>=Number(frames[i-1][1])),'annual count never rolls back');
     }
     if(button==='toggle-drawer')await probe.evaluate(()=>document.getElementById('close-rank-drawer').click());
    }
    await probe.locator('[data-annual-stat="places"]').click();
    await probe.locator('#annual-months button').first().click();
    await probe.locator('[data-annual-month-place]').first().click({timeout:4000});
    console.log(mode,'place',JSON.stringify(await controls('#place-detail-dialog header button')));
   }finally{await probe.close();}
  }
}
