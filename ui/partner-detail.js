// Partner detail dialog: scope models, related rows and open/close wiring.
import { escape as E } from '../lib/core.js';
import { formatUtcFullDate, formatUtcShortStamp } from '../lib/date-format.js';
import { criterion, matchesCriterionText } from '../lib/filters.js';
import { occurrenceCounts, rowPartners } from '../lib/travel.js';
import { mergePartnerAliases, removePartnerAlias } from '../lib/aliases.js';
import { emptyState } from './empty.js';
import { detailEventRow, detailPlaceRow } from './event-rows.js';
import { bindVisitScope, detailScopeSummaryHtml, visitScopeSwitcherHtml } from './detail-scope.js';
import { closeDialog, createFocusReturn, openDialog, restoreFocus } from './dialog.js';

export function createPartnerDetail({
 $,
 allCountedRows,
 currentCountedRows,
 showAnnualPlace,
 showEventDetails,
 eventDetail,
 filterFromEventDetail,
 setEntityFilter,
 canEdit = () => false,
 getPartnerAliases = () => ({}),
 savePartnerAliases = async () => {},
}) {
 const PARTNER_EVENT_PAGE = 50;
 const PARTNER_PLACE_PAGE = 50;
 function partnerDetailModel(name, rows, mergeSameDay = false) {
  const matched = [];
  const match = criterion('person', name);
  for (const row of rows || []) {
   if (!row || !Number.isFinite(row.day)) continue;
   const partners = rowPartners(row);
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
   rows: matched,
   first: orderedDays[0] ?? null,
   last: orderedDays[orderedDays.length - 1] ?? null,
  };
 }
 function partnerPlaceRowHtml(place, index) {
  return detailPlaceRow({
   leadHtml: '<span class="partner-place-count">' + E(place.count + '次') + '</span>',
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
 function partnerEventRowsHtml(model, start, end) {
  return model.events
   .slice(start, end)
   .map((item, offset) => partnerEventRowHtml(item, start + offset))
   .join('');
 }
 function partnerMoreHtml(model) {
  if (model.events.length <= partnerEventLimit) return '';
  return (
   '<button type="button" class="partner-more" data-partner-more="events" aria-controls="partner-events-list">加载更多事件（剩余 ' +
   E(model.events.length - partnerEventLimit) +
   '）</button>'
  );
 }
 function partnerPlaceMoreHtml(model) {
  if (model.places.length <= partnerPlaceLimit) return '';
  return (
   '<button type="button" class="partner-more" data-partner-more="places" aria-controls="partner-places-list">加载更多地点（剩余 ' +
   E(model.places.length - partnerPlaceLimit) +
   '）</button>'
  );
 }
 function partnerDetailHtml(model, scopeHtml = '') {
  const rangeStart = model.first != null ? formatUtcFullDate(model.first) : '';
  const rangeEnd = model.last != null ? formatUtcFullDate(model.last) : '';
  const rangeText = rangeStart && rangeEnd ? rangeStart + ' 至 ' + rangeEnd : '';

  const placesHtml = model.places.length
   ? model.places
      .slice(0, Math.min(partnerPlaceLimit, model.places.length))
      .map((place, index) => partnerPlaceRowHtml(place, index))
      .join('')
   : emptyState({ icon: 'place', text: '没有共同地点' });
  const eventsHtml = model.events.length
   ? partnerEventRowsHtml(model, 0, Math.min(partnerEventLimit, model.events.length))
   : emptyState({ icon: 'event', text: '没有共同事件' });
  return (
   '<div class="places-scroll">' +
   detailScopeSummaryHtml(scopeHtml, E(rangeText || '—')) +
   '<section class="places-detail-events partner-detail-section" aria-labelledby="partner-events-title">' +
   '<div class="partner-detail-section-head"><h4 class="places-related-heading" id="partner-events-title">' +
   '<strong>相关事件：</strong>' +
   E(model.events.length + '件') +
   '</h4></div>' +
   '<div class="places-events" id="partner-events-list" data-partner-list="events">' +
   eventsHtml +
   partnerMoreHtml(model) +
   '</div>' +
   '</section>' +
   '<section class="places-detail-events partner-detail-section" aria-labelledby="partner-places-title">' +
   '<div class="partner-detail-section-head"><h4 class="places-related-heading" id="partner-places-title">' +
   '<strong>相关地点：</strong>' +
   E(model.places.length + '个') +
   '</h4></div>' +
   '<div class="places-events" id="partner-places-list" data-partner-list="places">' +
   placesHtml +
   partnerPlaceMoreHtml(model) +
   '</div></section></div>'
  );
 }
 let partnerDetailTrigger = null;
 let partnerDetailName = '';
 let partnerDetailScope = null;
 let partnerDetailScopeKey = 'current';
 let partnerEventLimit = PARTNER_EVENT_PAGE;
 let partnerPlaceLimit = PARTNER_PLACE_PAGE;
 function partnerScopeSource() {
  if (partnerDetailScopeKey === 'all') return { rows: allCountedRows() };
  return partnerDetailScope ? { rows: partnerDetailScope.rows || [] } : null;
 }
 function partnerDetailModels(name, mergeSameDay) {
  const currentRows = partnerDetailScope ? partnerDetailScope.rows || [] : currentCountedRows();
  const current = partnerDetailModel(name, currentRows, mergeSameDay);
  let all = null;
  return {
   current,
   get all() {
    if (!all) {
     all = partnerDetailModel(name, allCountedRows(), mergeSameDay);
     all.allPartnerRows = all.rows;
     current.allPartnerRows = all.rows;
    }
    return all;
   },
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
  bindVisitScope(body, {
   attribute: 'data-partner-scope',
   onChange: (key) => {
    partnerDetailScopeKey = key;
    partnerEventLimit = PARTNER_EVENT_PAGE;
    partnerPlaceLimit = PARTNER_PLACE_PAGE;
    const models = partnerDetailModels(partnerDetailName, Boolean($('merge-same-day')?.checked));
    renderPartnerDetailBody(key === 'all' ? models.all : models.current, { preserveScroll: true });
   },
  });
  const bindPlaceButton = (button, model) => {
   button.onclick = () => {
    const place = model.places[Number(button.dataset.partnerPlace)];
    if (!place) return;
    const mergeSameDay = Boolean($('merge-same-day')?.checked);
    let allRows = model.allPartnerRows;
    if (!allRows) {
     allRows = partnerDetailModel(partnerDetailName, allCountedRows(), mergeSameDay).rows;
     model.allPartnerRows = allRows;
    }
    showAnnualPlace(place.name, {
     trigger: button,
     source: { rows: model.rows || [], allRows, partner: partnerDetailName },
    });
   };
  };
  const bindEventButton = (button, model) => {
   button.onclick = () => {
    const item = model.events[Number(button.dataset.partnerEvent)];
    if (!item?.event) return;
    const source = partnerScopeSource();
    showEventDetails(item.event, button, { day: item.day, ...(source ? { source } : {}) });
   };
  };
  for (const button of body.querySelectorAll?.('[data-partner-place]') || []) {
   bindPlaceButton(button, model);
  }
  for (const button of body.querySelectorAll?.('[data-partner-event]') || []) {
   bindEventButton(button, model);
  }
  const bindMore = (kind, model) => {
   const more = body.querySelector?.('[data-partner-more="' + kind + '"]');
   if (!more) return;
   more.onclick = () => {
    const list = body.querySelector?.(
     kind === 'events' ? '[data-partner-list="events"]' : '[data-partner-list="places"]',
    );
    if (!list) return;
    const hadFocus = document.activeElement === more;
    const items = kind === 'events' ? model.events : model.places;
    const page = kind === 'events' ? PARTNER_EVENT_PAGE : PARTNER_PLACE_PAGE;
    const previousLimit = kind === 'events' ? partnerEventLimit : partnerPlaceLimit;
    const nextLimit = Math.min(items.length, previousLimit + page);
    const scrollTop = list.scrollTop;
    const html =
     kind === 'events'
      ? partnerEventRowsHtml(model, previousLimit, nextLimit)
      : model.places
         .slice(previousLimit, nextLimit)
         .map((place, offset) => partnerPlaceRowHtml(place, previousLimit + offset))
         .join('');
    more.insertAdjacentHTML('beforebegin', html);
    const key = kind === 'events' ? 'partnerEvent' : 'partnerPlace';
    const fresh = [
     ...(list.querySelectorAll?.(kind === 'events' ? '[data-partner-event]' : '[data-partner-place]') || []),
    ].filter((button) => Number(button.dataset[key]) >= previousLimit);
    for (const button of fresh) {
     if (kind === 'events') bindEventButton(button, model);
     else bindPlaceButton(button, model);
    }
    if (kind === 'events') partnerEventLimit = nextLimit;
    else partnerPlaceLimit = nextLimit;
    list.scrollTop = scrollTop;
    if (items.length > nextLimit) {
     more.textContent =
      (kind === 'events' ? '加载更多事件（剩余 ' : '加载更多地点（剩余 ') + (items.length - nextLimit) + '）';
     if (hadFocus) more.focus?.({ preventScroll: true });
    } else {
     more.remove();
     if (hadFocus) fresh[0]?.focus?.({ preventScroll: true });
    }
   };
  };
  bindMore('events', model);
  bindMore('places', model);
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
  const previousName = partnerDetailName;
  const previousScopeKey = partnerDetailScopeKey;
  const previousScope = partnerDetailScope;
  if (source) {
   const rows = Array.isArray(source.rows) ? source.rows : source.ranges?.[0]?.rows || [];
   partnerDetailScope = { rows };
  } else if (!wasOpen) {
   partnerDetailScope = null;
  }
  partnerDetailScopeKey = 'current';
  if (
   !wasOpen ||
   name !== previousName ||
   partnerDetailScopeKey !== previousScopeKey ||
   partnerDetailScope !== previousScope ||
   Boolean(source)
  ) {
   partnerEventLimit = PARTNER_EVENT_PAGE;
   partnerPlaceLimit = PARTNER_PLACE_PAGE;
  }
  const mergeSameDay = Boolean($('merge-same-day')?.checked);
  const models = partnerDetailModels(name, mergeSameDay);
  partnerDetailName = name;
  if (!nested) partnerDetailTrigger = trigger;
  $('partner-detail-title').textContent = name;
  if (mergeButton) mergeButton.hidden = !canEdit();
  renderPartnerDetailBody(models.current, { preserveScroll: samePartner });
  if (!wasOpen) openDialog(dialog);
  else if (nested) $('partner-detail-filter')?.focus?.({ preventScroll: true });
 }
 $('partner-detail-close').onclick = () => closeDialog($('partner-detail-dialog'));
 const mergeButton = $('partner-detail-merge');
 if (mergeButton) mergeButton.onclick = () => openPartnerAliasDialog();
 $('partner-detail-filter').onclick = () => {
  if (!partnerDetailName) return;
  filterFromEventDetail(() => setEntityFilter('partners', partnerDetailName));
 };
 $('partner-detail-dialog').onclose = () => {
  if ($('partner-detail-dialog').open) return;
  partnerDetailName = '';
  partnerDetailScope = null;
  partnerDetailScopeKey = 'current';
  partnerEventLimit = PARTNER_EVENT_PAGE;
  partnerPlaceLimit = PARTNER_PLACE_PAGE;
  restoreFocus(partnerDetailTrigger);
  partnerDetailTrigger = null;
 };
 function openPartnerAliasDialog() {
  const name = partnerDetailName;
  if (!name || !canEdit()) return;
  const doc = document;
  const dialog = doc.createElement('dialog');
  dialog.id = 'partner-alias-dialog';
  dialog.className = 'atlas-dialog';
  dialog.setAttribute('aria-labelledby', 'partner-alias-title');
  const form = doc.createElement('form');
  const header = doc.createElement('header');
  header.className = 'atlas-dialog-head';
  const title = doc.createElement('h2');
  title.id = 'partner-alias-title';
  title.textContent = '同伴合并与别名 · ' + name;
  header.append(title);
  const description = doc.createElement('p');
  description.textContent = '已确认的别名会合并到当前同伴；保留原始日历内容，可移除别名或撤销最近一次更改。';
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  const aliasLabel = doc.createElement('label');
  aliasLabel.textContent = '当前别名';
  const aliasList = doc.createElement('div');
  aliasList.className = 'partner-alias-list';
  const mergeLabel = doc.createElement('label');
  mergeLabel.textContent = '把其他同伴合并到「' + name + '」';
  const mergeSelect = doc.createElement('select');
  mergeSelect.name = 'partner-alias-source';
  const sourceNames = new Set();
  for (const row of allCountedRows() || []) {
   if (!row || !Number.isFinite(row.day)) continue;
   for (const partner of rowPartners(row)) if (partner && partner !== name) sourceNames.add(partner);
  }
  for (const partner of [...sourceNames].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
   const option = doc.createElement('option');
   option.value = partner;
   option.textContent = partner;
   mergeSelect.append(option);
  }
  const actions = doc.createElement('div');
  actions.className = 'dialog-actions';
  const close = doc.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  const confirm = doc.createElement('button');
  confirm.type = 'submit';
  confirm.className = 'primary';
  confirm.textContent = '确认合并';
  confirm.disabled = !sourceNames.size;
  actions.append(close, confirm);
  form.append(header, description, status, aliasLabel, aliasList, mergeLabel, mergeSelect, actions);
  dialog.append(form);
  const focusReturn = createFocusReturn(doc);
  doc.body.append(dialog);
  focusReturn.capture();
  const renderAliases = () => {
   const aliases = getPartnerAliases()[name] || [];
   aliasList.replaceChildren();
   if (!aliases.length) {
    const empty = doc.createElement('span');
    empty.textContent = '暂无已确认别名';
    aliasList.append(empty);
    return;
   }
   for (const alias of aliases) {
    const row = doc.createElement('div');
    const text = doc.createElement('span');
    text.textContent = alias;
    const remove = doc.createElement('button');
    remove.type = 'button';
    remove.dataset.partnerAliasRemove = alias;
    remove.textContent = '移除';
    remove.onclick = async () => {
     status.textContent = '正在移除别名…';
     const previous = getPartnerAliases();
     try {
      const next = removePartnerAlias(previous, name, alias);
      await savePartnerAliases(next, { message: '已移除同伴别名', undo: previous });
      renderAliases();
      status.textContent = '已移除别名：' + alias;
     } catch (error) {
      status.textContent = error.message;
     }
    };
    row.append(text, remove);
    aliasList.append(row);
   }
  };
  const finish = () => {
   closeDialog(dialog);
   dialog.remove?.();
   focusReturn.restore();
  };
  close.onclick = finish;
  dialog.onclose = () => {
   dialog.remove?.();
   focusReturn.restore();
  };
  form.onsubmit = async (event) => {
   event.preventDefault();
   const source = mergeSelect.value;
   if (!source) {
    status.textContent = '请选择要合并的同伴';
    return;
   }
   status.textContent = '正在合并同伴别名…';
   const previous = getPartnerAliases();
   try {
    const next = mergePartnerAliases(previous, name, source);
    await savePartnerAliases(next, {
     message: '已将「' + source + '」合并到「' + name + '」',
     undo: previous,
    });
    finish();
   } catch (error) {
    status.textContent = error.message;
   }
  };
  renderAliases();
  openDialog(dialog);
 }
 return {
  openPartnerDetails,
  refresh() {
   if (!$('partner-detail-dialog')?.open || !partnerDetailName) return;
   partnerEventLimit = PARTNER_EVENT_PAGE;
   partnerPlaceLimit = PARTNER_PLACE_PAGE;
   const mergeSameDay = Boolean($('merge-same-day')?.checked);
   const models = partnerDetailModels(partnerDetailName, mergeSameDay);
   renderPartnerDetailBody(partnerDetailScopeKey === 'all' ? models.all : models.current);
  },
  get trigger() {
   return partnerDetailTrigger;
  },
  set trigger(value) {
   partnerDetailTrigger = value;
  },
 };
}
