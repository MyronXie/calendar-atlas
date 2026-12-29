// Event/date filter state helpers, search visibility and the shared filter dock.
// The factory receives UI callbacks from app.js so no module-scope app state is
// duplicated or allowed to go stale.
import { runtime } from './runtime.js';
import { collapsedSections } from './state.js';
import { criterion, criterionDisplay, criterionGroup, toggleCriterion } from '../lib/filters.js';
import { dateConditionGroups } from '../lib/timeline.js';
import { regionLabel } from '../lib/admin-regions.js';
import { scrollBehavior } from './motion.js';

export const rankKinds = {
 places: 'place',
 partners: 'person',
 groups: 'group',
 activities: 'activity',
 areas: 'businessArea',
};

export function createEventFilters({
 $,
 E,
 filterChip,
 updateFilterHint,
 scheduleSectionTools,
 dateCriterion,
 refresh,
 fitPoints,
 toast,
 mapLevel,
 filterPlaceRegion,
 setMobilePane,
 setSectionCollapsed,
 beforeFocusSearch = () => {},
}) {
 let renderedDateCriteria;
 let searchOpen = false;
 let highlightedFilterGroup;

 function renderDateConditions(criteria, addedIds) {
  const signature = JSON.stringify(criteria.map((c) => c.id));
  if (signature === renderedDateCriteria) return [];
  renderedDateCriteria = signature;
  const chips = $('timeline-date-conditions');
  const groups = dateConditionGroups(criteria);
  chips.hidden = !groups.length;
  const indicator = $('timeline-range-indicator'),
   wasHidden = indicator.hidden;
  updateFilterHint(
   'timeline-range-indicator',
   groups.map((group) => group.label),
  );
  if (indicator.hidden !== wasHidden) scheduleSectionTools();
  chips.innerHTML = groups
   .map(({ label }, index) =>
    filterChip('data-remove-date="' + index + '"', '移除日期筛选：' + label, label, 'calendar-day'),
   )
   .join('');
  const added = [];
  for (const button of chips.querySelectorAll('[data-remove-date]')) {
   const index = Number(button.dataset.removeDate),
    { scope, values } = groups[index];
   if (values.some((value) => addedIds.has(dateCriterion(scope, value).id))) added.push(button);
   button.onclick = () => {
    runtime.activeCriteria = runtime.activeCriteria.filter(
     (c) => c.kind !== 'time' || c.scope !== scope || !values.includes(Number(c.value)),
    );
    refresh();
    fitPoints();
    (
     chips.querySelector('[data-remove-date="' + index + '"]') ||
     chips.querySelector('[data-remove-date="' + (index - 1) + '"]') ||
     (!$('timeline-range-indicator').hidden ? $('timeline-range-indicator') : $('timeline-range'))
    ).focus?.({ preventScroll: true });
   };
  }
  return added;
 }

 function changeFilters(message, apply) {
  const prev = {
   range: runtime.selectedRange.slice(),
   criteria: runtime.activeCriteria.slice(),
   query: $('search').value,
   scope: $('searchscope').value,
   top: $('eventlist-body').scrollTop,
   y: window.scrollY,
  };
  apply();
  refresh();
  fitPoints();
  const signature = () =>
   JSON.stringify([
    runtime.selectedRange,
    runtime.activeCriteria.map((c) => c.id),
    $('search').value,
    $('searchscope').value,
   ]);
  const view = signature();
  toast.show(message, {
   undo: () => {
    if (view !== signature()) {
     toast.show('筛选已更改');
     return;
    }
    runtime.activeCriteria = prev.criteria;
    runtime.selectedRange = prev.range;
    $('search').value = prev.query;
    $('searchscope').value = prev.scope;
    refresh();
    fitPoints();
    $('eventlist-body').scrollTop = prev.top;
    window.scrollTo?.({ top: prev.y, behavior: 'instant' });
   },
  });
 }

 function resetFilters() {
  changeFilters('已清除全部筛选', () => {
   runtime.activeCriteria = [];
   $('search').value = '';
  });
 }

 function applyCriterion(c) {
  runtime.activeCriteria = toggleCriterion(runtime.activeCriteria, c);
  refresh();
  fitPoints();
 }

 function setEntityFilter(field, name) {
  applyCriterion(criterion(rankKinds[field], name));
 }

 function setEntityFilters(filters) {
  const next = filters.map(([kind, name]) => criterion(kind, name));
  const ids = new Set(next.map((item) => item.id));
  const allActive = next.every((item) => runtime.activeCriteria.some((active) => active.id === item.id));
  runtime.activeCriteria = allActive
   ? runtime.activeCriteria.filter((item) => !ids.has(item.id))
   : [...runtime.activeCriteria.filter((item) => !ids.has(item.id)), ...next];
  refresh();
  fitPoints();
 }

 function setMapFilter(p) {
  const level = mapLevel();
  if (['country', 'province', 'city'].includes(level)) {
   filterPlaceRegion(level, p.regionKey, regionLabel(level, p));
   return;
  }
  const names = [...p.names];
  applyCriterion(
   names.length === 1 ? criterion('place', names[0]) : criterion('placeGroup', p.name, { values: names }),
  );
 }

 function syncSearchClear(input = $('search'), button = $('event-search-clear')) {
  if (button) button.hidden = !input.value;
 }

 function clearSearchDraft(focusTarget) {
  $('search').value = '';
  refresh();
  focusTarget.focus?.({ preventScroll: true });
 }

 function flashFilterTarget(target) {
  if (!target) return;
  target.classList.add('filter-recent');
  setTimeout(() => target.classList.remove('filter-recent'), 950);
 }

 function revealFilterChips(chips) {
  if (!chips.length) return;
  const row = $('filter-dock-items') || $('filter-summary'),
   chip = chips.at(-1);
  const bounds = row.getBoundingClientRect(),
   target = chip.getBoundingClientRect();
  const left = Math.min(0, target.left - bounds.left - 4),
   right = Math.max(0, target.right - bounds.right + 4);
  if (left || right) row.scrollBy?.({ left: left || right, behavior: scrollBehavior() });
  for (const target of chips) flashFilterTarget(target);
 }

 function applySearchVisibility() {
  const collapsed = Boolean(collapsedSections.eventlist);
  const visible = !collapsed && searchOpen;
  $('event-filters').hidden = !visible;
  $('unselect').hidden = !runtime.activeCriteria.some((c) => c.kind !== 'time') && !$('search').value.trim();
  $('timeline-clear-dates').hidden = !runtime.activeCriteria.some((c) => c.kind === 'time');
  const button = $('showsearch');
  if (button) button.setAttribute('aria-pressed', String(searchOpen));
  syncSearchClear();
 }

 function focusSearch() {
  beforeFocusSearch();
  setMobilePane('home');
  setSectionCollapsed('eventlist', false);
  searchOpen = true;
  applySearchVisibility();
  $('search').focus?.();
 }

 function updateFilterDockOverflow() {
  const summary = $('filter-summary');
  const expand = $('filter-dock-expand');
  const items = $('filter-dock-items');
  if (!summary || !expand || !items || typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
   const expanded = summary.classList.contains('is-expanded');
   expand.hidden = summary.hidden || (!expanded && items.scrollWidth <= items.clientWidth + 2);
  });
 }

 function setFilterDockExpanded(expanded) {
  $('filter-summary').classList.toggle('is-expanded', expanded);
  if (!expanded) highlightedFilterGroup = null;
  const button = $('filter-dock-expand');
  button.setAttribute('aria-expanded', String(expanded));
  button.setAttribute('aria-label', expanded ? '收起筛选' : '展开筛选');
  button.title = expanded ? '收起筛选' : '展开筛选';
  updateFilterDockOverflow();
 }

 function updatePlaceFilterDock() {
  const container = $('place-filter-chips');
  if (!container) return;
  const labels = new Map();
  for (const c of runtime.activeCriteria) {
   if (criterionGroup(c.kind) !== 'place') continue;
   const label = criterionDisplay(c).value;
   if (!label) continue;
   if (!labels.has(label)) labels.set(label, {});
   const entry = labels.get(label);
   (entry.criteria ??= new Set()).add(c.id);
  }
  const filterButton = $('places-filter');
  if (filterButton) {
   // 「全部范围」展示整份地点库，不受当前范围的地点筛选影响：标题旁的筛选提示与它的浮动说明
   // 一并隐藏；切回「当前范围」时按已启用的地点筛选恢复（updateFilterHint 会同步收起浮动层）。
   const allScope = $('places-scope')?.getAttribute('aria-pressed') === 'true';
   const names = allScope ? [] : [...labels.keys()];
   updateFilterHint('places-filter', names);
   filterButton.setAttribute('aria-label', names.length ? '地点筛选：' + names.join('、') : '查看地点筛选');
  }
  container.innerHTML = [...labels.keys()]
   .map((label) =>
    filterChip('data-place-filter-remove="' + E(label) + '"', '移除地点筛选：' + label, label, 'place'),
   )
   .join('');
  container.querySelectorAll('[data-place-filter-remove]').forEach((button) => {
   button.onclick = () => {
    const label = button.dataset.placeFilterRemove;
    const index = [...labels.keys()].indexOf(label);
    const { criteria } = labels.get(label);
    if (criteria) runtime.activeCriteria = runtime.activeCriteria.filter((c) => !criteria.has(c.id));
    refresh();
    fitPoints();
    const remaining = container.querySelectorAll('[data-place-filter-remove]');
    (remaining[index] || remaining[index - 1] || $('places-view') || $('collapse-places')).focus({
     preventScroll: true,
    });
   };
  });
  const hasEvent = Boolean($('activefilters')?.innerHTML);
  const hasDate = $('timeline-date-conditions') && !$('timeline-date-conditions').hidden;
  $('filter-summary').hidden = !labels.size && !hasEvent && !hasDate;
  if ($('filter-summary').hidden) setFilterDockExpanded(false);
  else updateFilterDockOverflow();
 }

 function bind() {
  const eventSearchClear = $('event-search-clear');
  if (eventSearchClear) eventSearchClear.onclick = () => clearSearchDraft($('search'));
  const showSearchButton = $('showsearch');
  showSearchButton.onclick = () => {
   if (!searchOpen) return focusSearch();
   searchOpen = false;
   applySearchVisibility();
   showSearchButton.focus?.({ preventScroll: true });
  };
  applySearchVisibility();
  const filterSummary = $('filter-summary');
  if (filterSummary) {
   filterSummary.classList.add('filter-dock');
   if (typeof document.body.append === 'function') document.body.append(filterSummary);
  }
  $('filter-dock-expand').onclick = () => {
   setFilterDockExpanded(!$('filter-summary').classList.contains('is-expanded'));
  };
  globalThis.addEventListener?.('resize', updateFilterDockOverflow, { passive: true });
  $('filter-dock-clear').onclick = () => {
   const restoreFocus = document.activeElement === $('filter-dock-clear');
   resetFilters();
   if (restoreFocus) {
    const id = document.body.dataset.mobilePane === 'places' ? 'collapse-places' : 'collapse-eventlist';
    $(id).focus?.({ preventScroll: true });
   }
  };
 }

 return {
  renderDateConditions,
  changeFilters,
  resetFilters,
  applyCriterion,
  setEntityFilter,
  setEntityFilters,
  setMapFilter,
  syncSearchClear,
  clearSearchDraft,
  revealFilterChips,
  applySearchVisibility,
  focusSearch,
  updatePlaceFilterDock,
  updateFilterDockOverflow,
  setFilterDockExpanded,
  bind,
  get highlightedFilterGroup() {
   return highlightedFilterGroup;
  },
  set highlightedFilterGroup(value) {
   highlightedFilterGroup = value;
  },
 };
}
