import { criterion, criterionDisplay } from '../lib/filters.js';
import { store, STORAGE_KEYS } from './state.js';

export function createSavedViews({
 $,
 E,
 entityIcon,
 range,
 filters,
 recentRange,
 apply,
 matchRegion,
 notify,
 draft,
}) {
 const key = STORAGE_KEYS.savedViews;
 const dialog = $('saved-dialog'),
  list = $('saved-list'),
  input = $('view-name'),
  summary = $('save-view-summary'),
  previewRow = $('save-view-preview-row'),
  previewCheck = $('save-view-preview'),
  previewWord = $('save-view-preview-word');
 // Only these criterion kinds are understood by lib/filters.js; anything else would make
 // refresh() throw when a damaged entry is restored.
 const CRITERION_KINDS = new Set([
  'event',
  'group',
  'place',
  'person',
  'placeType',
  'placeGroup',
  'businessArea',
  'activity',
  'time',
  'eventDay',
  'keyword',
 ]);
 const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
 const formatRange = (rangeValue) => {
  if (!Array.isArray(rangeValue) || rangeValue.length !== 2) return '';
  const [from, to] = rangeValue;
  const [ay, am, ad] = String(from).split('-').map(Number);
  const [by, bm, bd] = String(to).split('-').map(Number);
  if (from === to) return am + '月' + ad + '日';
  if (ay === by && am === bm) return am + '月' + ad + '–' + bd + '日';
  if (ay === by) return am + '月' + ad + '日–' + bm + '月' + bd + '日';
  return ay + '年' + am + '月' + ad + '日–' + by + '年' + bm + '月' + bd + '日';
 };
 const describe = (c) => {
  if (!c) return '';
  const display = criterionDisplay(c);
  return [display.label, display.value].filter(Boolean).join(' ');
 };
 const criteriaSummary = (criteria) => {
  const parts = (criteria || []).map(describe).filter(Boolean);
  if (!parts.length) return '仅范围';
  return parts.slice(0, 2).join(' · ') + (parts.length > 2 ? ' · 另' + (parts.length - 2) + '项' : '');
 };
 const snapshotCriterion = ({ kind, value, label, scope, partial, folded }) => ({
  kind,
  value,
  label,
  scope,
  partial,
  folded,
 });
 const cleanCriterion = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.kind !== 'string' || !CRITERION_KINDS.has(raw.kind)) return null;
  if (typeof raw.value !== 'string' || !raw.value) return null;
  const clean = { kind: raw.kind, value: raw.value };
  if (typeof raw.scope === 'string' && raw.scope) clean.scope = raw.scope;
  if (typeof raw.label === 'string') clean.label = raw.label;
  if (raw.partial === true) clean.partial = true;
  if (raw.folded === true) clean.folded = true;
  // A grouped region without its scope cannot rebuild matchPlace() on restore.
  if (clean.kind === 'placeGroup' && !clean.scope) return null;
  return clean;
 };
 // Damaged localStorage must never stop the dialog from opening: drop bad views/criteria,
 // but keep the rolling ("近一年") or fixed range plus each criterion's region scope.
 const read = () => {
  const saved = store.getJSON(key, []);
  if (!Array.isArray(saved)) return [];
  const views = [];
  for (const row of saved) {
   if (!row || typeof row !== 'object' || typeof row.name !== 'string') continue;
   const name = row.name.trim();
   if (!name) continue;
   const recent = row.recent === true || row.recent === 1 || row.recent === 'true';
   const range =
    Array.isArray(row.range) && row.range.length === 2 && row.range.every(isDate) ? row.range.slice() : null;
   if (!range && !recent) continue;
   const criteria = Array.isArray(row.criteria) ? row.criteria.map(cleanCriterion).filter(Boolean) : [];
   views.push({ name, criteria, range, recent });
  }
  return views;
 };
 function restore(view) {
  try {
   const entries = view.criteria.map(({ kind, value, scope, label, partial, folded }) => {
    const extra = { scope, label, partial, folded };
    if (kind === 'placeGroup') extra.matchPlace = (name) => matchRegion(scope, value, name);
    return criterion(kind, value, extra);
   });
   if (dialog.open) dialog.close();
   apply(view.recent ? recentRange() : view.range.slice(), entries);
  } catch {
   notify('无法打开该常用筛选，数据可能已损坏。');
  }
 }
 function persist(views) {
  const ok = store.setJSON(key, views);
  $('saved-error').textContent = ok ? '' : '保存失败，请检查浏览器存储空间和权限后重试。';
  return ok;
 }
 function focusItem(index, empty = false) {
  if (!dialog.open) return;
  if (empty) {
   input.focus?.({ preventScroll: true });
   return;
  }
  const target =
   list.querySelector('[data-view-open="' + index + '"]') || list.querySelector('[data-view-open]');
  (target || input).focus?.({ preventScroll: true });
 }
 function render(focus = null) {
  const views = read();
  list.innerHTML = views
   .map(
    ({ name, range, recent, criteria }, i) =>
     '<div><button type="button" data-view-open="' +
     i +
     '"><b>' +
     E(name) +
     '</b><small><span class="date-nowrap">' +
     E(recent ? '近一年' : range ? formatRange(range) : '') +
     '</span> · ' +
     E(criteriaSummary(criteria)) +
     '</small></button><button type="button" class="round-control" aria-label="删除 ' +
     E(name) +
     '" data-view-remove="' +
     i +
     '">' +
     entityIcon('trash') +
     '</button></div>',
   )
   .join('');
  list.onclick = (event) => {
   const open = event.target.closest('[data-view-open]');
   if (open) return restore(views[Number(open.dataset.viewOpen)]);
   const remove = event.target.closest('[data-view-remove]');
   if (!remove) return;
   const index = Number(remove.dataset.viewRemove);
   const removed = views[index];
   const remaining = views.filter((_, i) => i !== index);
   if (!persist(remaining)) return;
   const nextIndex = remaining.length ? Math.min(index, remaining.length - 1) : null;
   render(nextIndex === null ? { empty: true } : { index: nextIndex });
   notify('已删除常用筛选', {
    undo: () => {
     const next = read();
     next.splice(index, 0, removed);
     if (!persist(next)) return;
     render({ index: Math.min(index, next.length - 1) });
    },
   });
  };
  if (focus?.empty) focusItem(0, true);
  else if (focus && Number.isFinite(focus.index))
   focusItem(Math.max(0, Math.min(focus.index, views.length - 1)));
 }
 function renderSaveSummary() {
  if (!summary) return;
  const draftInfo = draft?.() || {};
  const active = filters();
  const draftCriterion = draftInfo.criterion || null;
  const canPreview = Boolean(
   draftInfo.query && draftCriterion && !active.some((item) => item.id === draftCriterion.id),
  );
  if (previewRow) previewRow.hidden = !canPreview;
  if (!canPreview && previewCheck) previewCheck.checked = false;
  if (previewWord) previewWord.textContent = canPreview ? draftInfo.query : '';
  const includePreview = Boolean(canPreview && previewCheck?.checked && draftCriterion);
  const criteria = [...active, ...(includePreview ? [draftCriterion] : [])];
  const rangeText = $('view-recent')?.checked
   ? '近一年（' + formatRange(range()) + '）'
   : formatRange(range());
  summary.textContent = rangeText + ' · ' + criteriaSummary(criteria);
 }
 if ($('view-recent')) $('view-recent').onchange = renderSaveSummary;
 if (previewCheck) previewCheck.onchange = renderSaveSummary;
 function currentPreviewCriterion() {
  const draftInfo = draft?.() || {};
  return previewCheck?.checked && draftInfo.criterion ? draftInfo.criterion : null;
 }
 function show() {
  if (!range().length) return;
  render();
  $('saved-error').textContent = '';
  input.value = '';
  $('view-recent').checked = range().join() === recentRange().join();
  if (previewCheck) previewCheck.checked = false;
  renderSaveSummary();
  dialog.showModal();
 }
 $('saved-views').onclick = show;
 $('save-view').onsubmit = (event) => {
  event.preventDefault();
  const name = input.value.trim();
  if (!name) return;
  const active = filters();
  const previewCriterion = currentPreviewCriterion();
  const criteria = [
   ...active,
   ...(previewCriterion && !active.some((item) => item.id === previewCriterion.id) ? [previewCriterion] : []),
  ].map(snapshotCriterion);
  if (criteria.some((c) => c.kind === 'placeGroup' && !c.scope)) {
   notify('请先移除临时点位组，再保存筛选。');
   return;
  }
  const views = read();
  if (views.some((view) => view.name === name)) {
   notify('此名称已使用，请换一个名称。');
   return;
  }
  if (!persist([{ name, criteria, range: range(), recent: $('view-recent').checked }, ...views])) return;
  dialog.close();
  notify('已保存常用筛选');
 };
 return {
  commands: () => [
   { label: '常用筛选', hint: '管理', run: show },
   ...read().map((view) => ({ label: view.name, hint: '常用筛选', run: () => restore(view) })),
  ],
 };
}
