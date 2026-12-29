import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(`
 <dialog id="annual-review" open>
  <div id="annual-body">
   <button id="stat-places" data-annual-stat="places">地点</button>
   <button id="year-2024" data-annual-year="2024" aria-expanded="false">2024</button>
   <button id="overview-2024" data-annual-overview-year="2024" aria-expanded="false">2024 总览</button>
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
