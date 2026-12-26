import { criterion } from '../lib/filters.js';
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
}) {
 const key = STORAGE_KEYS.savedViews;
 const dialog = $('saved-dialog'),
  list = $('saved-list'),
  input = $('view-name');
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
 function render() {
  const views = read();
  list.innerHTML = views
   .map(
    ({ name, range, recent, criteria }, i) =>
     '<div><button type="button" data-view-open="' +
     i +
     '"><b>' +
     E(name) +
     '</b><small>' +
     E(recent ? '近一年' : range ? range.join(' 至 ') : '') +
     ' · ' +
     criteria.length +
     ' 个条件</small></button><button type="button" class="round-control" aria-label="删除 ' +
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
   if (!persist(views.filter((_, i) => i !== index))) return;
   render();
   notify('已删除常用筛选', {
    undo: () => {
     const next = read();
     next.splice(index, 0, removed);
     if (!persist(next)) return;
     render();
    },
   });
  };
 }
 function show() {
  if (!range().length) return;
  render();
  $('saved-error').textContent = '';
  input.value = '';
  $('view-recent').checked = range().join() === recentRange().join();
  dialog.showModal();
 }
 $('saved-views').onclick = show;
 $('save-view').onsubmit = (event) => {
  event.preventDefault();
  const name = input.value.trim();
  if (!name) return;
  if (filters().some((c) => c.kind === 'placeGroup' && !c.scope)) {
   notify('请先移除临时点位组，再保存筛选。');
   return;
  }
  const views = read();
  if (views.some((view) => view.name === name)) {
   notify('此名称已使用，请换一个名称。');
   return;
  }
  const criteria = filters().map(({ kind, value, label, scope, partial, folded }) => ({
   kind,
   value,
   label,
   scope,
   partial,
   folded,
  }));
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
