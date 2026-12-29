import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(`
 <select id="searchscope"><option value="all">全部</option><option value="event">事件</option></select>
 <input id="search"><button id="event-search-clear" hidden></button><button id="showsearch"></button>
 <div id="event-filters"></div><button id="unselect"></button><button id="timeline-clear-dates"></button>
 <div id="filter-summary" hidden><div id="filter-dock-items"></div><button id="filter-dock-expand"></button><button id="filter-dock-clear"></button></div>
 <div id="place-filter-chips"></div><button id="places-filter"></button><button id="places-scope"></button>
 <div id="timeline-date-conditions" hidden></div><button id="timeline-range-indicator" hidden></button><button id="timeline-range"></button>
 <div id="activefilters"></div><button id="places-view"></button><button id="collapse-places"></button><button id="collapse-eventlist"></button>
 <div id="eventlist-body"></div>
`);

const { createEventFilters } = await import('../../ui/event-filters.js');
const { runtime } = await import('../../ui/runtime.js');

function makeFilters() {
 const calls = { refresh: 0, fit: 0, hints: [], toasts: [], panes: [], sections: [] };
 const filters = createEventFilters({
  $: (id) => document.getElementById(id),
  E: (value) => String(value ?? ''),
  filterChip: (attrs, label, value, icon) =>
   '<button type="button" ' + attrs + ' data-icon="' + icon + '">' + value + '</button>',
  updateFilterHint: (id, values) => {
   calls.hints.push([id, values]);
   document.getElementById(id).hidden = !values.join(' | ');
  },
  scheduleSectionTools: () => {},
  dateCriterion: (scope, value) => ({ id: 'time:' + scope + ':' + value }),
  refresh: () => {
   calls.refresh++;
   calls.onRefresh?.();
  },
  fitPoints: () => calls.fit++,
  toast: { show: (message, options) => calls.toasts.push({ message, options }) },
  mapLevel: () => 'place',
  filterPlaceRegion: () => {},
  setMobilePane: (pane) => calls.panes.push(pane),
  setSectionCollapsed: (key, closed) => calls.sections.push([key, closed]),
 });
 return { filters, calls };
}

test('date condition chips render once and remove their date criteria with focus return', () => {
 runtime.activeCriteria = [];
 const { filters, calls } = makeFilters();
 const criteria = [{ id: 'time:month:1', kind: 'time', scope: 'month', value: '1' }];
 const added = filters.renderDateConditions(criteria, new Set(['time:month:1']));
 const chips = document.getElementById('timeline-date-conditions');
 const button = chips.querySelector('[data-remove-date]');
 assert.ok(button, 'date condition chip exists');
 assert.equal(added.length, 1);
 assert.equal(added[0], button);
 assert.equal(chips.hidden, false);
 assert.deepEqual(calls.hints.at(-1)[0], 'timeline-range-indicator');
 filters.renderDateConditions(criteria, new Set());
 assert.equal(chips.querySelector('[data-remove-date]'), button, 'unchanged criteria skip DOM churn');
 assert.equal(calls.hints.length, 1);
 runtime.activeCriteria = criteria;
 calls.onRefresh = () => {
  chips.innerHTML = '';
 };
 button.onclick();
 assert.deepEqual(runtime.activeCriteria, []);
 assert.equal(calls.refresh, 1);
 assert.equal(calls.fit, 1);
 assert.ok(document.activeElement === document.getElementById('timeline-range-indicator'));
});

test('filter changes refetch, toast an undo, and restore state only while unchanged', () => {
 runtime.selectedRange = ['2026-01-01', '2026-01-31'];
 runtime.activeCriteria = [];
 document.getElementById('search').value = '';
 document.getElementById('searchscope').value = 'all';
 const { filters, calls } = makeFilters();
 filters.changeFilters('已清除事件和地点筛选', () => {
  runtime.activeCriteria = [];
  document.getElementById('search').value = '';
 });
 assert.equal(calls.refresh, 1);
 assert.equal(calls.toasts.length, 1);
 const undo = calls.toasts[0].options.undo;
 runtime.activeCriteria = [{ id: 'p:1', kind: 'place', value: '外滩' }];
 filters.changeFilters('已应用常用筛选', () => {});
 runtime.activeCriteria = [];
 calls.toasts.at(-1).options.undo();
 assert.equal(calls.toasts.at(-1).message, '筛选已更改');
 undo();
 assert.deepEqual(runtime.activeCriteria, []);
});

test('filter dock and place chips share criteria updates and search visibility', () => {
 runtime.activeCriteria = [{ id: 'p:1', kind: 'place', value: '外滩' }];
 const { filters, calls } = makeFilters();
 filters.bind();
 assert.equal(document.getElementById('event-filters').hidden, true, 'search starts closed');
 document.getElementById('showsearch').onclick();
 assert.equal(document.getElementById('event-filters').hidden, false);
 assert.equal(document.getElementById('showsearch').getAttribute('aria-pressed'), 'true');
 assert.deepEqual(calls.panes, ['home']);
 assert.deepEqual(calls.sections, [['eventlist', false]]);
 filters.updatePlaceFilterDock();
 const chips = document.getElementById('place-filter-chips');
 assert.match(chips.innerHTML, /外滩/);
 assert.equal(document.getElementById('filter-summary').hidden, false);
 chips.querySelector('[data-place-filter-remove]').onclick();
 assert.deepEqual(runtime.activeCriteria, []);
 assert.equal(calls.refresh, 1);
 assert.equal(calls.fit, 1);
 filters.syncSearchClear();
 assert.equal(document.getElementById('event-search-clear').hidden, true);
});
