// Partner detail dialog: scope models, related rows and open/close wiring.
import { escape as E } from '../lib/core.js';
import { formatUtcFullDate, formatUtcShortStamp } from '../lib/date-format.js';
import { criterion, matchesCriterionText } from '../lib/filters.js';
import { occurrenceCounts } from '../lib/travel.js';
import { emptyState } from './empty.js';
import { detailEventRow, detailPlaceRow } from './event-rows.js';
import { detailScopeSummaryHtml, focusVisitScope, visitScopeSwitcherHtml } from './place-insights.js';

export function createPartnerDetail({
 $,
 allCountedRows,
 currentCountedRows,
 showAnnualPlace,
 showEventDetails,
 eventDetail,
 filterFromEventDetail,
 setEntityFilter,
}) {
 function partnerDetailModel(name, rows, mergeSameDay = false) {
  const matched = [];
  const match = criterion('person', name);
  for (const row of rows || []) {
   if (!row || !Number.isFinite(row.day)) continue;
   const partners = row.event?.partners;
   if (
    !Array.isArray(partners) ||
    !partners.some((partner) => matchesCriterionText(match, 'person', partner))
   )
    continue;
   matched.push(row);
  }
  const days = new Set();
  const events = [];
  for (const row of matched) {
   days.add(row.day);
   events.push({ event: row.event, day: row.day });
  }
  const counts = occurrenceCounts(matched, () => [name], mergeSameDay);
  const placeCounts = occurrenceCounts(matched, (row) => row.places || [], mergeSameDay);
  const places = [...placeCounts.entries()]
   .filter(([place]) => place)
   .map(([place, count], index) => ({ name: place, count, index }))
   .sort(
    (a, b) =>
     b.count - a.count ||
     a.name.localeCompare(b.name, 'zh-CN') ||
     (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
     a.index - b.index,
   );
  const orderedDays = [...days].sort((a, b) => a - b);
  const eventStart = (event) => {
   const value = event?.start == null ? NaN : +new Date(event.start);
   return Number.isFinite(value) ? value : 0;
  };
  return {
   name,
   count: counts.get(name) || 0,
   places,
   events: events.sort((a, b) => b.day - a.day || eventStart(b.event) - eventStart(a.event)),
   first: orderedDays[0] ?? null,
   last: orderedDays[orderedDays.length - 1] ?? null,
  };
 }
 function partnerPlaceRowHtml(place, index) {
  return detailPlaceRow({
   leadHtml: '<span class="partner-place-count">' + E(place.count + ' 次') + '</span>',
   title: place.name,
   attribute: 'data-partner-place',
   value: index,
   controls: 'place-detail-dialog',
   ariaLabel: place.name + '，查看地点详情',
   escape: E,
  });
 }
 function partnerEventRowHtml({ event, day }, index) {
  const title = event?.title || '事件';
  return detailEventRow({
   timeText: formatUtcShortStamp(day),
   title,
   attribute: 'data-partner-event',
   value: index,
   ariaLabel: title + '，查看事件详情',
   escape: E,
  });
 }
 function partnerDetailHtml(model, scopeHtml = '') {
  const rangeStart = model.first != null ? formatUtcFullDate(model.first) : '';
  const rangeEnd = model.last != null ? formatUtcFullDate(model.last) : '';
  const rangeText = rangeStart && rangeEnd ? rangeStart + ' 至 ' + rangeEnd : '';

  const placesHtml = model.places.length
   ? model.places.map((place, index) => partnerPlaceRowHtml(place, index)).join('')
   : emptyState({ icon: 'place', text: '没有共同地点' });
  const eventsHtml = model.events.length
   ? model.events.map((item, index) => partnerEventRowHtml(item, index)).join('')
   : emptyState({ icon: 'event', text: '没有共同事件' });
  return (
   '<div class="places-scroll">' +
   detailScopeSummaryHtml(scopeHtml, E(rangeText || '—')) +
   '<section class="places-detail-events partner-detail-section" aria-labelledby="partner-events-title">' +
   '<div class="partner-detail-section-head"><h4 class="places-related-heading" id="partner-events-title">' +
   '<strong>相关事件：</strong>' +
   E(model.events.length + ' 件') +
   '</h4></div>' +
   '<div class="places-events" id="partner-events-list" data-partner-list="events">' +
   eventsHtml +
   '</div></section>' +
   '<section class="places-detail-events partner-detail-section" aria-labelledby="partner-places-title">' +
   '<div class="partner-detail-section-head"><h4 class="places-related-heading" id="partner-places-title">' +
   '<strong>相关地点：</strong>' +
   E(model.places.length + ' 个') +
   '</h4></div>' +
   '<div class="places-events" id="partner-places-list" data-partner-list="places">' +
   placesHtml +
   '</div></section></div>'
  );
 }
 let partnerDetailTrigger = null;
 let partnerDetailName = '';
 let partnerDetailScope = null;
 let partnerDetailScopeKey = 'current';
 function partnerScopeSource() {
  if (partnerDetailScopeKey === 'all') return { rows: allCountedRows() };
  return partnerDetailScope ? { rows: partnerDetailScope.rows || [] } : null;
 }
 function partnerDetailModels(name, mergeSameDay) {
  const currentRows = partnerDetailScope ? partnerDetailScope.rows || [] : currentCountedRows();
  return {
   current: partnerDetailModel(name, currentRows, mergeSameDay),
   all: partnerDetailModel(name, allCountedRows(), mergeSameDay),
  };
 }
 function partnerScopeSwitcherHtml(activeKey) {
  return visitScopeSwitcherHtml(activeKey, {
   className: 'visit-scope partner-visit-scope',
   label: '共同范围',
   attribute: 'data-partner-scope',
   keyAttribute: '',
  });
 }
 function renderPartnerDetailBody(model, { preserveScroll = false } = {}) {
  const dialog = $('partner-detail-dialog');
  const body = $('partner-detail-body');
  const readScroll = () => ({
   dialog: dialog?.scrollTop ?? 0,
   events: body.querySelector?.('[data-partner-list="events"]')?.scrollTop ?? 0,
   places: body.querySelector?.('[data-partner-list="places"]')?.scrollTop ?? 0,
  });
  const previous = preserveScroll ? readScroll() : null;
  body.innerHTML = partnerDetailHtml(model, partnerScopeSwitcherHtml(partnerDetailScopeKey));
  for (const button of body.querySelectorAll?.('[data-partner-scope]') || []) {
   button.onclick = () => {
    const key = button.dataset.partnerScope;
    if (!key || key === partnerDetailScopeKey) return;
    partnerDetailScopeKey = key;
    const models = partnerDetailModels(partnerDetailName, Boolean($('merge-same-day')?.checked));
    renderPartnerDetailBody(models[key] || models.current, { preserveScroll: true });
    focusVisitScope(body, 'data-partner-scope');
   };
  }
  for (const button of body.querySelectorAll?.('[data-partner-place]') || []) {
   button.onclick = () => {
    const place = model.places[Number(button.dataset.partnerPlace)];
    if (!place) return;
    const source = partnerScopeSource();
    if (source) showAnnualPlace(place.name, { trigger: button, source });
    else showAnnualPlace(place.name, { trigger: button });
   };
  }
  for (const button of body.querySelectorAll?.('[data-partner-event]') || []) {
   button.onclick = () => {
    const item = model.events[Number(button.dataset.partnerEvent)];
    if (!item?.event) return;
    const source = partnerScopeSource();
    showEventDetails(item.event, button, { day: item.day, ...(source ? { source } : {}) });
   };
  }
  const restoreScroll = () => {
   const events = body.querySelector?.('[data-partner-list="events"]');
   const places = body.querySelector?.('[data-partner-list="places"]');
   if (events) events.scrollTop = previous?.events ?? 0;
   if (places) places.scrollTop = previous?.places ?? 0;
   if (dialog) dialog.scrollTop = previous?.dialog ?? 0;
  };
  restoreScroll();
 }
 function openPartnerDetails(name, { trigger = null, source = null } = {}) {
  const dialog = $('partner-detail-dialog');
  if (!dialog || typeof name !== 'string' || !name) return;
  const eventDialog = $('event-detail-dialog');
  const nested = dialog.open && eventDialog?.open;
  if (nested) eventDetail.close({ restoreFocus: false });
  const wasOpen = Boolean(dialog.open);
  const samePartner = wasOpen && partnerDetailName === name;
  if (source) {
   const rows = Array.isArray(source.rows) ? source.rows : source.ranges?.[0]?.rows || [];
   partnerDetailScope = { rows };
  } else if (!wasOpen) {
   partnerDetailScope = null;
  }
  partnerDetailScopeKey = 'current';
  const mergeSameDay = Boolean($('merge-same-day')?.checked);
  const models = partnerDetailModels(name, mergeSameDay);
  partnerDetailName = name;
  if (!nested) partnerDetailTrigger = trigger;
  $('partner-detail-title').textContent = name;
  renderPartnerDetailBody(models.current, { preserveScroll: samePartner });
  if (!wasOpen) dialog.showModal();
  else if (nested) $('partner-detail-filter')?.focus?.({ preventScroll: true });
 }
 $('partner-detail-close').onclick = () => $('partner-detail-dialog').close();
 $('partner-detail-filter').onclick = () => {
  if (!partnerDetailName) return;
  filterFromEventDetail(() => setEntityFilter('partners', partnerDetailName));
 };
 $('partner-detail-dialog').onclose = () => {
  if ($('partner-detail-dialog').open) return;
  partnerDetailName = '';
  partnerDetailScope = null;
  partnerDetailScopeKey = 'current';
  if (partnerDetailTrigger?.isConnected) partnerDetailTrigger.focus({ preventScroll: true });
  partnerDetailTrigger = null;
 };
 return {
  openPartnerDetails,
  get trigger() {
   return partnerDetailTrigger;
  },
  set trigger(value) {
   partnerDetailTrigger = value;
  },
 };
}
