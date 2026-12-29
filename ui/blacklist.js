export function createBlacklist({
 $,
 E,
 entityIcon,
 emptyState,
 getRules,
 setRules,
 getConfigVersion,
 setConfigVersion,
 getMobileSource,
 pageSize,
 refresh,
 reportSource,
 updateDataTimes,
 toast,
 invalidateTimelineKey,
}) {
 let blacklistLimit = pageSize;
 let blacklistBusy = false;
 let blacklistEditing = -1;
 let blacklistEditVersion = '';

 function renderBlacklist() {
  const rules = getRules();
  const mobileSource = getMobileSource();
  const all = rules.blacklist || [],
   type = $('blacklist-type').value || 'all',
   q = $('blacklist-search').value.toLowerCase();
  $('blacklist-summary').textContent = all.length + ' 条规则';
  if (!$('rule-list-details').open) return;
  const visible = all
   .map((r, i) => ({ r, i }))
   .filter(
    ({ r }) =>
     (type === 'all' || r.type === type) &&
     (!q || [r.value, r.reason, r.type].join(' ').toLowerCase().includes(q)),
   );
  $('blacklist-more').hidden = visible.length <= blacklistLimit;
  $('blacklist-rows').innerHTML =
   visible
    .slice(0, blacklistLimit)
    .map(
     ({ r, i }) =>
      '<div class="blacklist-row ' +
      (r.enabled === '0' ? 'off' : '') +
      '"><label class="check"><input type="checkbox" data-rule-toggle="' +
      i +
      '" ' +
      (r.enabled !== '0' ? 'checked' : '') +
      (blacklistBusy || mobileSource ? ' disabled' : '') +
      ' aria-label="启用此规则"><span class="rule-type">' +
      (r.type === 'event' ? '事件' : '地点') +
      '</span></label><div class="rule-body"><b>' +
      E(r.value) +
      '</b><small>' +
      ({ contains: '包含关键词', exact: '完整名称', uid: '事件 UID' }[r.match_type] || r.match_type) +
      '</small></div><div class="rule-actions"><button data-rule-edit="' +
      i +
      '" ' +
      (blacklistBusy || mobileSource ? 'disabled' : '') +
      ' title="编辑规则" aria-label="编辑规则">' +
      entityIcon('edit') +
      '</button><button data-rule-delete="' +
      i +
      '" ' +
      (blacklistBusy || mobileSource ? 'disabled' : '') +
      ' title="删除规则" aria-label="删除规则">' +
      entityIcon('trash') +
      '</button></div></div>',
    )
    .join('') || emptyState({ icon: 'filter', text: '没有匹配规则' });
  $('blacklist-rows')
   .querySelectorAll('[data-rule-toggle]')
   .forEach(
    (el) =>
     (el.onchange = async () => {
      const rows = structuredClone(getRules().blacklist);
      rows[+el.dataset.ruleToggle].enabled = el.checked ? '1' : '0';
      await persistBlacklist(rows);
     }),
   );
  $('blacklist-rows')
   .querySelectorAll('[data-rule-edit]')
   .forEach((el) => (el.onclick = () => editBlacklist(+el.dataset.ruleEdit)));
  $('blacklist-rows')
   .querySelectorAll('[data-rule-delete]')
   .forEach(
    (el) =>
     (el.onclick = async () => {
      const rows = getRules().blacklist.filter((r, i) => i !== +el.dataset.ruleDelete);
      await persistBlacklist(rows);
     }),
   );
 }

 async function persistBlacklist(rows, version = getConfigVersion()) {
  if (blacklistBusy) return false;
  blacklistBusy = true;
  $('blacklist-error').textContent = '';
  renderBlacklist();
  try {
   const response = await fetch('api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Atlas-Write': '1' },
    body: JSON.stringify({ version, blacklist: rows }),
   });
   const data = await response.json();
   if (!response.ok) throw Error(data.error || '黑名单保存失败');
   setRules(data);
   setConfigVersion(data.version);
   invalidateTimelineKey();
   refresh();
   reportSource('blacklist');
   updateDataTimes(['blacklist']);
   toast.show('规则已保存');
   return true;
  } catch (error) {
   $('blacklist-error').textContent = error.message;
   return false;
  } finally {
   blacklistBusy = false;
   renderBlacklist();
  }
 }

 function editBlacklist(index = -1) {
  blacklistEditing = index;
  blacklistEditVersion = getConfigVersion();
  const rules = getRules();
  const r = rules.blacklist?.[index] || {
   type: $('blacklist-type').value === 'place' ? 'place' : 'event',
   enabled: '1',
   match_type: 'contains',
   value: '',
   reason: '',
  };
  const form = $('blacklist-form');
  for (const key of ['type', 'match_type', 'value', 'reason']) form.elements[key].value = r[key] || '';
  form.elements.enabled.checked = r.enabled !== '0';
  $('blacklist-editor-title').textContent = index < 0 ? '新增规则' : '编辑规则';
  $('blacklist-form-error').textContent = '';
  $('blacklist-editor').showModal();
 }

 $('blacklist-form').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  const r = {
   type: form.elements.type.value,
   enabled: form.elements.enabled.checked ? '1' : '0',
   match_type: form.elements.match_type.value,
   value: form.elements.value.value,
   reason: form.elements.reason.value,
  };
  if (r.type === 'place' && r.match_type === 'uid') {
   $('blacklist-form-error').textContent = 'UID 仅适用于事件';
   return;
  }
  $('save-blacklist').disabled = true;
  try {
   const rows = structuredClone(getRules().blacklist || []);
   if (blacklistEditing < 0) rows.push(r);
   else rows[blacklistEditing] = r;
   if (await persistBlacklist(rows, blacklistEditVersion)) $('blacklist-editor').close();
   else $('blacklist-form-error').textContent = $('blacklist-error').textContent;
  } finally {
   $('save-blacklist').disabled = false;
  }
 };
 $('cancel-blacklist').onclick = () => $('blacklist-editor').close();
 $('blacklist-editor-close').onclick = () => $('blacklist-editor').close();
 $('add-blacklist').onclick = () => editBlacklist();
 $('blacklist-type').onchange = $('blacklist-search').oninput = () => {
  blacklistLimit = pageSize;
  renderBlacklist();
 };
 $('blacklist-more').onclick = () => {
  blacklistLimit += pageSize;
  renderBlacklist();
 };

 return { renderBlacklist };
}
