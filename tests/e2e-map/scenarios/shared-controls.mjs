import assert from 'node:assert/strict';

// Shared controls across viewport and theme combinations.
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runSharedControls(ctx) {
 const {browser,controlSizes,origin,setPlaceSearch} = ctx;
  for(const width of [1366,390])for(const colorScheme of ['light','dark']){
   const p=await browser.newPage({viewport:{width,height:844},colorScheme,hasTouch:width<500});
   try{
    p.setDefaultTimeout(15000);
    p.setDefaultNavigationTimeout(30000);
    await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
    await p.goto(origin,{waitUntil:'domcontentloaded'});
    await p.locator('#showsearch').waitFor();
    for(const reducedMotion of ['no-preference','reduce']){
     await p.emulateMedia({reducedMotion});
     const counts=await p.evaluate(()=>{
      const toggle=document.querySelector('#toggle-drawer');
      toggle.click();toggle.click();toggle.click();
      const tabs=document.querySelectorAll('[data-panel]');
      tabs[1].click();tabs[0].click();tabs[2].click();
      const animations=sel=>document.querySelector(sel).getAnimations().filter(a=>a.constructor.name==='Animation').length;
      const result=[animations('[data-content="rank"]'),animations('#drawer-scrim')];
      toggle.click();
      return result;
     });
     assert.deepEqual(counts,reducedMotion==='reduce'?[0,0]:[1,width<500?1:0]);
    }
    const sizes=await p.evaluate(()=>{
     const result=[];
     for(const id of ['event-detail','partner-detail','place-detail','trip','report-preview']){
      const b=document.getElementById(id+'-close'),d=b.closest('dialog');
      d.showModal();
      result.push([id,b.offsetWidth,b.offsetHeight,b.querySelector('svg').getBoundingClientRect().width]);
      d.close();
     }
     return result;
    });
    for(const [id,...size] of sizes){
     const mobileTrip=id==='trip'&&width<=650;
     const mobilePreview=id==='report-preview'&&width<=650;
     assert.deepEqual(size,mobileTrip?[0,0,0]:mobilePreview?[44,44,18]:[36,36,18],id+' close at '+width);
    }
    const hit=sel=>p.locator(sel).evaluate(b=>{
     const r=b.getBoundingClientRect();
     return [r.width,r.height,b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    });
    await p.click('#showsearch');
    assert.ok(await p.isHidden('#event-search-clear'));
    await p.fill('#search','Test');await p.press('#search','Enter');
    await p.fill('#search','draft');
    const box=await hit('#event-search-clear');
    assert.deepEqual(box,[32,36,true]);
    await p.click('#event-search-clear');
    assert.match(await p.locator('#filter-dock-items').textContent(),/Test/);
    // Hold each independent refresh until a real result is focused.
    const pending=new Map();
    if(width===390){
     for(const file of ['pinyin-pro.mjs','city-index.json','world.topo.json']){
      let receive;
      pending.set(file,new Promise(resolve=>{receive=resolve;}));
      await p.route('**/'+file,route=>receive(route),{times:1});
     }
    }
    await p.reload({waitUntil:'domcontentloaded'});
    await p.locator('#showsearch').waitFor();
    if(width<500)await p.click('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]');
    await p.locator('#insight-sort').waitFor({state:'attached'});
    await setPlaceSearch(p,true);
    assert.ok(await p.isHidden('#insight-search-clear'));
    const more=p.locator('[data-insight-more-search]');
    const rows=p.locator('#places-body .places-item .places-main');
    if(width===390){
     const scroll=()=>p.evaluate(()=>window.scrollY);
     const refresh=async(file,target)=>{
      const old=await rows.first().elementHandle();
      const before=await scroll(),count=await rows.count();
      const route=await Promise.race([
       pending.get(file),
       new Promise((_,reject)=>setTimeout(()=>reject(Error('Missing '+file)),15000).unref()),
      ]);
      await route.continue();
      await p.waitForFunction(row=>!row.isConnected,old);
      assert.equal(await rows.count(),count,file+' keeps loaded pages');
      assert.equal(await scroll(),before,file+' keeps scroll');
      assert.ok(await target.evaluate(el=>el===document.activeElement),file+' preserves focus');
     };
     await p.fill('#insight-search','Probe26x');
     await more.focus();
     await more.scrollIntoViewIfNeeded();
     assert.ok(await scroll()>0);
     if(colorScheme==='light')await refresh('pinyin-pro.mjs',more);
     await more.press('Enter');
     const last=rows.nth(25);
     await last.waitFor();
     const key=await last.getAttribute('data-insight-open');
     if(colorScheme==='dark')await refresh('pinyin-pro.mjs',last);
     await refresh('city-index.json',last);
     assert.equal(await last.getAttribute('data-insight-open'),key);
     const outside=p.locator('#places-search');
     await outside.focus();
     await refresh('world.topo.json',outside);
    }
    for(const total of controlSizes){
     await p.fill('#insight-search','Probe'+total+'x');
     await p.locator('#insight-search-clear').click({trial:true});
     assert.deepEqual(await hit('#insight-search-clear'),box,width+' '+colorScheme+' '+total);
     assert.equal(await rows.count(),25);
     for(let n=25;n<total;n+=25){
      await more.focus();
      const top=()=>p.locator('#places-body .places-scroll').evaluate(el=>el.scrollTop);
      const before=await top();
      await more.press('Enter');
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(await rows.count(),Math.min(total,n+25),[width,colorScheme,total,n].join(' '));
      const target=n+25<total?more:rows.nth(n);
      assert.ok(await target.evaluate(el=>el===document.activeElement),[width,total,n,await p.evaluate(()=>document.activeElement.outerHTML.slice(0,90))].join(' '));
      assert.equal(await top(),before);
     }
     assert.equal(await more.count(),0);
    }
    await p.click('#insight-search-clear');
    assert.ok(await p.isHidden('#insight-search-clear'));
    assert.equal(await p.evaluate(()=>document.activeElement.id),'insight-search');
    await setPlaceSearch(p,false);
    const ordinary=p.locator('[data-insight-more-places]');
    await ordinary.focus();
    await p.keyboard.press('Enter');
    assert.ok(await ordinary.evaluate(el=>el===document.activeElement));
    await p.locator('#places-search').focus();
    await ordinary.evaluate(el=>el.click());
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await p.evaluate(()=>document.activeElement.id),'places-search');
   }finally{await p.close()}
  }
  // Event and place page drawers share the disclosure motion: keyboard,
  // aria-expanded, focus, reduced motion and rapid reverse toggles stay stable.
  for(const width of [1366,390])for(const reducedMotion of ['no-preference','reduce']){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<500,reducedMotion});
   page.setDefaultTimeout(15000);
   try{
    await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('#timeline-range').waitFor();
    const probe=async(selector,bodySelector,label)=>{
     const toggle=page.locator(selector);
     const body=page.locator(bodySelector);
     await toggle.focus();
     const initial=await toggle.getAttribute('aria-expanded');
     const collapsing=initial==='true';
     await page.keyboard.press('Enter');
     const mid=await page.evaluate(([sel,body])=>{
      const node=document.querySelector(body);
      return {
       expanded:document.querySelector(sel).getAttribute('aria-expanded'),
       hidden:node.hidden,
       animations:node.getAnimations({subtree:true}).filter(a=>a.constructor.name==='Animation').length,
       focus:document.activeElement?.id,
      };
     },[selector,bodySelector]);
     assert.equal(mid.expanded,String(!collapsing),label+' aria-expanded toggles immediately');
     assert.equal(mid.focus,selector.slice(1),label+' keeps focus on the toggle');
     if(reducedMotion==='reduce'){
      assert.equal(mid.animations,0,label+' skips animation with reduced motion');
      assert.equal(mid.hidden,collapsing,label+' switches immediately with reduced motion');
     }else{
      assert.equal(mid.animations,1,label+' runs one height animation');
      assert.equal(mid.hidden,false,label+' stays visible while the collapse animation runs');
     }
     await page.waitForTimeout(230);
     const settled=await page.evaluate(([sel,body])=>({
      expanded:document.querySelector(sel).getAttribute('aria-expanded'),
      hidden:document.querySelector(body).hidden,
      animations:document.querySelector(body).getAnimations({subtree:true}).filter(a=>a.constructor.name==='Animation').length,
      focus:document.activeElement?.id,
     }),[selector,bodySelector]);
     assert.equal(settled.expanded,String(!collapsing),label+' settled aria-expanded');
     assert.equal(settled.hidden,collapsing,label+' settled visibility');
     assert.equal(settled.animations,0,label+' animation finishes cleanly');
     assert.equal(settled.focus,selector.slice(1),label+' keeps focus after settling');
     // Rapid reverse toggles: only one animation stays active and the logical
     // state returns to the starting state without leaving inline height.
     await toggle.focus();
     await page.keyboard.press('Space');
     await page.waitForTimeout(60);
     await page.keyboard.press('Space');
     const rapid=await page.evaluate(([sel,body])=>{
      const node=document.querySelector(body);
      return {
       expanded:document.querySelector(sel).getAttribute('aria-expanded'),
       hidden:node.hidden,
       animations:node.getAnimations({subtree:true}).filter(a=>a.constructor.name==='Animation').length,
       focus:document.activeElement?.id,
      };
     },[selector,bodySelector]);
     assert.equal(rapid.expanded,String(!collapsing),label+' rapid reverse returns to the settled state');
     assert.equal(rapid.focus,selector.slice(1),label+' rapid reverse keeps focus');
     assert.equal(rapid.animations,reducedMotion==='reduce'?0:1,label+' rapid reverse keeps one animation');
     await page.waitForTimeout(230);
     const after=await page.evaluate(([sel,body])=>{
      const node=document.querySelector(body);
      return {hidden:node.hidden,animations:node.getAnimations({subtree:true}).length,height:node.style.height||'',overflow:node.style.overflow||''};
     },[selector,bodySelector]);
     assert.equal(after.hidden,collapsing,label+' rapid reverse settles to the starting visibility');
     assert.equal(after.animations,0,label+' rapid reverse leaves no running animation');
     assert.equal(after.height+after.overflow,'',label+' rapid reverse clears inline animation styles');
     // Restore initial state for the next probe.
     if(await toggle.getAttribute('aria-expanded')!==initial){
      await toggle.click();
      await page.waitForTimeout(230);
     }
    };
    await probe('#collapse-timeline','#timeline-body','timeline drawer');
    await probe('#collapse-eventlist','#eventlist-body','event drawer');
    if(width<500)await page.locator('.mobile-nav[data-mobile-view="home"] [data-mobile-target="places"]').click();
    if(width<500)await page.waitForFunction(()=>document.body.dataset.mobilePane==='places');
    await probe('#collapse-places','#places-body','places drawer');
   }finally{await page.close()}
  }
  console.log('shared controls ok: 4 viewport/theme combinations, 25/26/50/51/60 places');
}
