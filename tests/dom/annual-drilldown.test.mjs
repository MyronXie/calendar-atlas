import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(`
 <dialog id="annual-review" open>
  <div id="annual-body">
   <button id="stat-places" data-annual-stat="places">地点</button>
   <button id="year-2024" data-annual-year="2024" aria-expanded="false">2024</button>
   <button id="overview-2024" data-annual-overview-year="2024" aria-expanded="false">2024 总览</button>
   <ol class="annual-category-rank">
    <li class="annual-category-row annual-category-row-top">
     <button id="cat-1" data-annual-category="甲" data-category-rank="1" aria-expanded="false">甲</button>
     <button id="cat-2" data-annual-category="乙" data-category-rank="2" aria-expanded="false">乙</button>
    </li>
   </ol>
   <div class="annual-bar-more">
    <button id="cat-4" data-annual-category="丁" data-category-rank="4" aria-expanded="false">丁</button>
    <button id="cat-5" data-annual-category="戊" data-category-rank="5" aria-expanded="false">戊</button>
   </div>
   <div id="annual-drilldown" hidden>
    <div id="annual-drilldown-body"></div>
   </div>
  </div>
 </dialog>
`);

const { createAnnualDrilldown } = await import('../../ui/annual-drilldown.js');
const $ = (id) => document.getElementById(id);
const drilldown = createAnnualDrilldown({ $ });

test('annual drilldown opens inline, marks expanded trigger and toggles on same trigger', () => {
 const trigger = $('year-2024');
 const view = { html: '<p id="drilldown-content">明细</p>', bind(root) { view.bound = root; } };
 drilldown.open(view, { trigger });
 assert.equal(drilldown.hasOpen(), true);
 assert.equal(drilldown.state.trigger, trigger);
 assert.equal($('annual-drilldown').hidden, false);
 assert.equal($('annual-drilldown').classList.contains('annual-inline-detail'), true);
 assert.equal($('drilldown-content').textContent, '明细');
 assert.equal(view.bound, $('annual-drilldown-body'));
 assert.equal(trigger.getAttribute('aria-expanded'), 'true');
 assert.equal($('overview-2024').getAttribute('aria-expanded'), 'false');
 drilldown.open(view, { trigger });
 assert.equal(drilldown.hasOpen(), false);
 assert.equal($('annual-drilldown').hidden, true);
 assert.equal(trigger.getAttribute('aria-expanded'), 'false');
});

test('annual drilldown swaps triggers, restores focus and scroll, and closes on back', () => {
 $('annual-review').scrollTop = 120;
 const places = $('stat-places');
 const year = $('year-2024');
 const view = { html: '<button id="inner">明细</button>' };
 drilldown.open(view, { trigger: places });
 assert.equal($('annual-drilldown').hidden, false);
 $('inner').focus();
 $('annual-review').scrollTop = 0;
 drilldown.close();
 assert.equal(drilldown.hasOpen(), false);
 assert.equal($('annual-review').scrollTop, 120);
 assert.equal(document.activeElement, places);
 assert.equal(places.classList.contains('annual-trigger-active'), false);
 assert.equal($('annual-drilldown-body').innerHTML, '');

 drilldown.open(view, { trigger: places });
 drilldown.open(view, { trigger: year });
 assert.equal(drilldown.state.trigger, year);
 assert.equal(places.getAttribute('aria-expanded'), 'false');
 assert.equal(year.getAttribute('aria-expanded'), 'true');
 drilldown.back();
 assert.equal(drilldown.hasOpen(), false);
 assert.equal($('annual-drilldown').hidden, true);
});

test('category drilldown inserts inline after its trigger and before the next category', () => {
 const panel = $('annual-drilldown');
 const cat1 = $('cat-1');
 const cat2 = $('cat-2');
 const cat4 = $('cat-4');
 const cat5 = $('cat-5');
 const view = { html: '<p>类别明细</p>' };
 drilldown.open(view, { trigger: cat1 });
 assert.equal(panel.previousElementSibling, cat1, 'top category list follows its trigger');
 assert.equal(panel.nextElementSibling, cat2, 'top category list stays before the next category');
 assert.equal(cat1.getAttribute('aria-expanded'), 'true');
 cat4.focus();
 drilldown.open(view, { trigger: cat4 });
 assert.equal(panel.previousElementSibling, cat4, 'compact category list follows its trigger');
 assert.equal(panel.nextElementSibling, cat5, 'compact category list stays before the next category');
 assert.equal(cat1.getAttribute('aria-expanded'), 'false', 'previous category collapses on switch');
 assert.equal(cat4.getAttribute('aria-expanded'), 'true', 'new category reports expanded');
 assert.equal(document.activeElement, cat4, 'switching keeps focus on the clicked category');
 drilldown.close();
 assert.equal(panel.hidden, true);
 assert.equal(cat4.getAttribute('aria-expanded'), 'false');
 assert.equal(panel.parentElement, document.querySelector('#annual-review'), 'closed category list returns to the review overlay');
});
