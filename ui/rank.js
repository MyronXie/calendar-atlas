import { STORAGE_KEYS } from './state.js';
// Ranking drawer: computes counts and renders the rank list. All shared state is
// read through getters so this module stays free of app.js globals.
export function createRankDrawer({
 $,
 E,
 entityIcon,
 activityIcon,
 emptyState,
 countUpAll,
 store,
 criterion,
 counts,
 rankKinds,
 rankSections,
 toggleRankHidden,
 toast,
 getTab,
 getRankHidden,
 getActiveCriteria,
 isNarrow,
 setEntityFilter,
 closeDrawer,
}) {
 let managing = false;
 const manage = $('rank-manage');
 manage.onclick = () => {
  managing = !managing;
  manage.setAttribute('aria-pressed', String(managing));
  manage.setAttribute('aria-label', managing ? '完成管理' : '管理排名');
  render();
 };
 function render() {
  const tab = getTab(),
   rankHidden = getRankHidden(),
   activeCriteria = getActiveCriteria();
  $('rank-place-options').hidden = tab !== 'places';
  $('rank-companion-options').hidden = tab !== 'partners';
  const field =
   tab === 'places' && $('rank-by-area').checked
    ? 'areas'
    : tab === 'partners' && $('rank-by-group').checked
      ? 'groups'
      : tab;
  const kind = rankKinds[field],
   all = counts(field),
   sections = rankSections(all, rankHidden[field]),
   max = sections.visible[0]?.[1] || all[0]?.[1] || 1;
  const ranking = $('ranking');
  const hiddenIcon =
   '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="m3 3 18 18"/></svg>';
  const row = ([name, count], index, hidden) => {
   const selected = activeCriteria.some((c) => c.id === criterion(kind, name).id);
   const action = hidden ? '恢复排行' : '不参与排名';
   const icon = field === 'activities' ? activityIcon(name) : null;
   return (
    '<div class="rank-row' +
    (hidden ? ' rank-demoted' : index < 3 ? ' rank-leading' : '') +
    (selected ? ' selected' : '') +
    '">' +
    '<button type="button" class="num"' +
    (!hidden && index < 3 ? ' data-medal="' + (index + 1) + '"' : '') +
    (managing ? '' : ' disabled') +
    ' data-rank-toggle="' +
    E(name) +
    '" title="' +
    (managing ? action : '第 ' + (index + 1) + ' 名') +
    '" aria-label="' +
    E(name + '，' + (hidden ? '不参与排名' : '第 ' + (index + 1) + ' 名') + (managing ? '，' + action : '')) +
    '" aria-pressed="' +
    hidden +
    '">' +
    (hidden ? hiddenIcon : index + 1) +
    '</button>' +
    '<button type="button" class="rank-filter" data-rank-name="' +
    E(name) +
    '" aria-pressed="' +
    selected +
    '"><span class="rank-label"><span class="rank-name">' +
    (icon ? entityIcon(icon, 'rank-activity-icon') : '') +
    E(name) +
    '</span><span class="rank-track" aria-hidden="true"><span style="width:' +
    Math.min(100, (100 * count) / max) +
    '%"></span></span></span><b>' +
    count +
    '</b></button></div>'
   );
  };
  ranking.innerHTML = all.length
   ? sections.visible.map((r, i) => row(r, i, false)).join('') +
     (sections.hidden.length
      ? '<div class="rank-divider">不参与排名</div>' + sections.hidden.map((r, i) => row(r, i, true)).join('')
      : '')
   : emptyState({
      icon: field === 'areas' || field === 'activities' ? 'activity-compass' : 'rank',
      text:
       field === 'areas'
        ? '此范围内没有已标注商圈的到访。'
        : field === 'activities'
          ? '此范围内没有识别到活动类型。'
          : '此范围内没有记录',
     });
  for (const button of ranking.querySelectorAll('[data-rank-name]')) {
   button.onclick = () => {
    setEntityFilter(field, button.dataset.rankName);
    if ((field === 'activities' || field === 'areas') && isNarrow()) closeDrawer();
   };
  }
  for (const button of ranking.querySelectorAll('[data-rank-toggle]')) {
   button.onclick = () => {
    const name = button.dataset.rankToggle,
     restoreFocus = document.activeElement === button;
    if (!managing) return;
    const previous = rankHidden[field];
    rankHidden[field] = toggleRankHidden(rankHidden[field], name);
    try {
     store.set(STORAGE_KEYS.rankHidden, JSON.stringify(rankHidden));
    } catch {}
    render();
    toast?.show(previous.includes(name) ? '已恢复排名' : '已移出排名', {
     undo: () => {
      rankHidden[field] = previous;
      store.set(STORAGE_KEYS.rankHidden, JSON.stringify(rankHidden));
      render();
     },
    });
    if (restoreFocus)
     [...ranking.querySelectorAll('[data-rank-toggle]')]
      .find((item) => item.dataset.rankToggle === name)
      ?.focus({ preventScroll: true });
   };
  }
  countUpAll(ranking, '.rank-row b');
 }
 return {
  render,
  endManagement: () => {
   managing = false;
   manage.setAttribute('aria-pressed', 'false');
   manage.setAttribute('aria-label', '管理排名');
  },
 };
}
