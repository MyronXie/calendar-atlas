import assert from 'node:assert/strict';

// Desktop cold-start place controls (full tier).
// Extracted from the former monolithic tests/e2e-map.mjs; behavior and ordering are unchanged.
export async function runDesktopCold(ctx) {
 const {browser,origin} = ctx;
   const page=await browser.newPage({viewport:{width:1536,height:900},reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   try {
    await page.clock.setFixedTime(new Date(2024,11,31,12));
    await page.addInitScript(()=>{
     const native=window.setTimeout.bind(window);
     window.__heldAtlasTimeouts=[];
     window.setTimeout=(fn,delay,...args)=>
      delay===1000?(window.__heldAtlasTimeouts.push(()=>fn(...args)),0):native(fn,delay,...args);
    });
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#timeline-range')?.disabled===false,null,{timeout:15000});
    assert.equal(await page.locator('#places-body').evaluate(node=>node.children.length),0,'desktop place overview loads lazily');
    await page.locator('#places-search').click();
    await page.waitForFunction(()=>document.querySelector('#places-search')?.getAttribute('aria-expanded')==='true'&&document.querySelector('#insight-search'));
    assert.equal(await page.locator('#places-scope').isDisabled(),true,'scope stays read-only full-library while place search is open');
    await page.locator('#places-view').click();
    assert.equal(await page.locator('#places-view').getAttribute('aria-pressed'),'true','first overview click responds');
    await page.evaluate(()=>{for(const fn of window.__heldAtlasTimeouts.splice(0))fn();});
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#places-search').getAttribute('aria-expanded'),'true','delayed open does not toggle search again');
    assert.equal(await page.locator('#places-view').getAttribute('aria-pressed'),'true','delayed open does not toggle view again');
    await page.locator('#places-search').click();
    await page.waitForFunction(()=>document.querySelector('#places-search')?.getAttribute('aria-expanded')==='false');
    await page.locator('#places-scope').click();
    assert.equal(await page.locator('#places-scope').getAttribute('aria-pressed'),'true','first scope click responds after closing search');
   } finally {
    await page.close();
   }
}
