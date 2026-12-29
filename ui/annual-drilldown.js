// Annual inline drilldown controller: single owner of the active drilldown
// panel, trigger state, inline row placement, scroll/focus restoration and
// year/month expanded state.
export function createAnnualDrilldown({ $ }) {
 let state = null;

 function setTriggerActive(trigger, active) {
  if (!trigger?.classList) return;
  trigger.classList.toggle('annual-trigger-active', active);
  if (active) {
   if (trigger.matches?.('button, [role="button"]')) trigger.setAttribute('aria-expanded', 'true');
  } else if (trigger.hasAttribute('aria-expanded')) {
   trigger.setAttribute('aria-expanded', 'false');
  }
 }

 function removeInlineHost(panel) {
  const host = panel?.closest?.('tr.annual-inline-row');
  if (!host) return;
  panel.remove();
  const td = host.querySelector('td');
  if (!td || !td.children.length) host.remove();
 }

 function placeInlinePanel(panel, trigger) {
  removeInlineHost(panel);
  if (!trigger?.closest) {
   $('annual-body')?.append(panel);
   return;
  }
  const tableRow = trigger.closest('tr');
  if (tableRow?.parentElement) {
   const host = document.createElement('tr');
   host.className = 'annual-inline-row';
   const cell = document.createElement('td');
   cell.colSpan = tableRow.children?.length || 5;
   host.append(cell);
   cell.append(panel);
   tableRow.insertAdjacentElement('afterend', host);
   return;
  }
  const memory = trigger.closest('.annual-memory-item[data-memory-action]');
  if (memory?.parentElement) {
   memory.insertAdjacentElement('afterend', panel);
   return;
  }
  const yearBar = trigger.closest('.annual-year-bar');
  if (yearBar) {
   (yearBar.closest('.annual-year-bars') || yearBar.parentElement)?.insertAdjacentElement('afterend', panel);
   return;
  }
  const heat = trigger.closest('.annual-heatmap-panel');
  if (heat) {
   heat.insertAdjacentElement('afterend', panel);
   return;
  }
  if (trigger.matches?.('.annual-row, .annual-partner-row') && trigger.parentElement) {
   trigger.insertAdjacentElement('afterend', panel);
   return;
  }
  const categoryGroup = trigger.closest('.annual-category-rank, .annual-bar-more');
  if (categoryGroup && trigger.hasAttribute('data-annual-category')) {
   categoryGroup.insertAdjacentElement('afterend', panel);
   return;
  }
  const row = trigger.closest('li');
  if (row?.parentElement) {
   row.insertAdjacentElement('afterend', panel);
   return;
  }
  const mod = trigger.closest(
   '.annual-module, .annual-overview-panel, .annual-memory-panel, .annual-summary, .annual-year-distribution, .annual-first-places',
  );
  const yoy = trigger.closest?.('#annual-yoy');
  if (yoy) {
   yoy.insertAdjacentElement('afterend', panel);
   return;
  }
  const body = mod?.querySelector(':scope > .annual-module-body') || mod;
  if (body) body.append(panel);
  else $('annual-body')?.append(panel);
 }

 function render() {
  if (!state?.view) return;
  const body = $('annual-drilldown-body');
  if (body) {
   body.innerHTML = state.view.html || '';
   body.hidden = false;
   state.view.bind?.(body);
  }
 }

 function syncYearExpanded() {
  const active = state?.trigger;
  const attr = active?.hasAttribute?.('data-annual-year')
   ? 'data-annual-year'
   : active?.hasAttribute?.('data-annual-overview-year')
     ? 'data-annual-overview-year'
     : '';
  const value = attr ? active.getAttribute(attr) : '';
  for (const button of $('annual-body')?.querySelectorAll?.(
   '[data-annual-year], [data-annual-overview-year]',
  ) || []) {
   const expanded = Boolean(attr && button.hasAttribute(attr) && button.getAttribute(attr) === value);
   button.setAttribute('aria-expanded', String(expanded));
  }
 }

 function open(view, { trigger = document.activeElement } = {}) {
  if (!view) return;
  const panel = $('annual-drilldown');
  if (!panel) return;
  if (state?.trigger === trigger) {
   close();
   return;
  }
  if (state) close({ restoreFocus: false, restoreScroll: false });
  state = { view, trigger, scrollTop: $('annual-review')?.scrollTop ?? 0 };
  setTriggerActive(trigger, true);
  panel.classList.add('annual-inline-detail');
  panel.hidden = false;
  placeInlinePanel(panel, trigger);
  const body = $('annual-body');
  if (body) body.hidden = false;
  const overlay = $('annual-review');
  if (overlay) overlay.dataset.annualView = 'overview';
  render();
  syncYearExpanded();
 }

 function close({ restoreFocus = true, restoreScroll = true } = {}) {
  if (!state) return;
  const previous = state;
  state = null;
  setTriggerActive(previous.trigger, false);
  const overlay = $('annual-review');
  const panel = $('annual-drilldown');
  if (panel) {
   const panelBody = $('annual-drilldown-body');
   removeInlineHost(panel);
   panel.hidden = true;
   panel.classList.remove('annual-inline-detail');
   if (panelBody) panelBody.innerHTML = '';
   if (overlay?.append && panel.parentElement !== overlay) overlay.append(panel);
  }
  const body = $('annual-body');
  if (body) body.hidden = false;
  if (overlay) overlay.dataset.annualView = 'overview';
  syncYearExpanded();
  if (
   restoreScroll &&
   overlay &&
   Number.isFinite(previous.scrollTop) &&
   Math.abs(overlay.scrollTop - previous.scrollTop) > 0.5
  )
   overlay.scrollTop = previous.scrollTop;
  if (restoreFocus) {
   const target = previous.trigger?.isConnected
    ? previous.trigger
    : $('annual-body')?.querySelector('[data-annual-stat]');
   target?.focus?.({ preventScroll: true });
  }
 }

 function back() {
  close();
 }

 return {
  open,
  close,
  back,
  render,
  syncYearExpanded,
  setTriggerActive,
  placeInlinePanel,
  hasOpen: () => Boolean(state),
  get state() {
   return state;
  },
 };
}
