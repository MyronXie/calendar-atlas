// Command palette (Ctrl/Cmd+K): jump to years/months, open views, switch themes,
// filter places and focus search. Static markup is built lazily on first open so
// importing the module never touches the DOM.
export function createCommandPalette(deps) {
 const {
  extraCommands,
  openAnnualReview,
  openTrips,
  openSettings,
  openRank,
  openPlaces,
  toggleNight,
  applyTheme,
  setTimeRange,
  expandTimeline,
  setEntityFilter,
  getYears,
  getPlaces,
  getThemes,
  clearFilters,
  focusSearch,
  notify,
 } = deps;
 let pinyin;
 let root,
  input,
  listEl,
  commands = [],
  filtered = [],
  active = 0,
  built = false,
  opened = false,
  previousFocus = null;
 const esc = (value) =>
  String(value ?? '').replace(
   /[&<>"']/g,
   (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );

 function build() {
  if (built) return;
  built = true;
  root = document.createElement('dialog');
  root.setAttribute('aria-label', '命令面板');
  root.oncancel = (event) => {
   event.preventDefault();
   close();
  };
  root.className = 'command-palette';
  root.hidden = true;
  root.innerHTML =
   '<div class="cp-scrim" data-cp-close></div>' +
   '<div class="cp-panel">' +
   '<button type="button" class="round-control dialog-action cp-close" data-cp-close aria-label="关闭" title="关闭"><svg class="control-icon" width="18" height="18" aria-hidden="true"><use href="#icon-dialog-close"/></svg></button>' +
   '<input class="cp-input" type="text" role="combobox" aria-expanded="true" aria-controls="cp-list" aria-autocomplete="list" aria-label="命令、年月或地点" placeholder="命令、2025-03 或地点…">' +
   '<ul class="cp-list" id="cp-list" role="listbox" aria-label="命令列表"></ul>' +
   '<p class="cp-hint">↑↓ 选择 · Enter 执行 · Esc 关闭</p></div>';
  document.body.append(root);
  input = root.querySelector('.cp-input');
  listEl = root.querySelector('.cp-list');
  input.addEventListener('input', () => {
   active = 0;
   renderList(input.value);
   if (/[a-z]{2}/i.test(input.value) && !pinyin) {
    import('./fuzzy.js').then(async (mod) => {
     await mod.ensureFuzzy();
     pinyin = mod.matchPinyin;
     if (opened) renderList(input.value);
    });
   }
  });
  input.addEventListener('keydown', onKey);
  listEl.addEventListener('click', (event) => {
   const li = event.target.closest('[data-cp-index]');
   if (!li) return;
   const item = filtered[Number(li.dataset.cpIndex)];
   if (item) run(item);
  });
  root.addEventListener('pointerdown', (event) => {
   if (event.target.closest('[data-cp-close]') || event.target === root) close();
  });
  root.addEventListener('click', (event) => {
   if (event.target.closest?.('.cp-close')) close();
  });
 }

 function buildCommands() {
  const list = [...(extraCommands?.() || [])];
  list.push({
   label: '打开年度回顾',
   keywords: 'annual review 年度 回顾',
   run: () => openAnnualReview(),
  });
  list.push({ label: '打开行程', keywords: 'trip 行程 旅行', run: () => openTrips() });
  list.push({ label: '打开设置', keywords: 'settings 设置 数据', run: () => openSettings() });
  list.push({ label: '打开排行', keywords: 'rank 排行 榜', run: () => openRank?.() });
  list.push({ label: '打开地点', keywords: 'places 地点 洞察', run: () => openPlaces?.() });
  list.push({
   label: '切换日/夜模式',
   hint: '外观',
   keywords: 'night dark theme 夜晚 日间 主题',
   run: () => toggleNight(),
  });
  list.push({ label: '搜索事件', keywords: 'search 搜索', run: () => focusSearch() });
  list.push({ label: '清除全部筛选', keywords: 'clear 清除 筛选', run: () => clearFilters() });
  if (getThemes)
   for (const [key, name] of getThemes())
    list.push({
     label: '主题：' + name,
     hint: '配色',
     keywords: 'theme 主题 ' + name,
     run: () => applyTheme(key),
    });
  if (getYears)
   for (const year of getYears())
    list.push({
     label: '查看 ' + year + ' 年',
     hint: '时间范围',
     keywords: 'year ' + year,
     run: () => {
      expandTimeline?.();
      setTimeRange(year + '-01-01', year + '-12-31');
     },
    });
  const now = new Date().getFullYear();
  for (let month = 1; month <= 12; month++) {
   const mm = String(month).padStart(2, '0');
   const last = String(new Date(now, month, 0).getDate()).padStart(2, '0');
   list.push({
    label: '跳到 ' + now + ' 年 ' + month + ' 月',
    hint: '时间范围',
    keywords: 'month ' + now + ' ' + month,
    run: () => {
     expandTimeline?.();
     setTimeRange(now + '-' + mm + '-01', now + '-' + mm + '-' + last);
    },
   });
  }
  if (getPlaces)
   for (const place of getPlaces())
    list.push({
     label: '筛选地点：' + place,
     place,
     keywords: 'place 地点 ' + place,
     run: () => setEntityFilter('places', place),
    });
  return list;
 }

 function renderList(query) {
  const q = String(query || '')
   .trim()
   .toLowerCase();
  filtered = (
   q
    ? commands.filter(
       (item) =>
        (item.label + ' ' + (item.keywords || '')).toLowerCase().includes(q) ||
        (item.place && pinyin?.(item.place, q)),
      )
    : commands
  ).slice(0, 80);
  const month = /^(\d{4})[年/.-](0?[1-9]|1[0-2])月?$/.exec(q);
  if (month && Number(month[1]) >= 1000) {
   const key = month[1] + '-' + month[2].padStart(2, '0');
   filtered.unshift({
    label: '跳到 ' + key,
    hint: '时间范围',
    run: () => {
     expandTimeline?.();
     setTimeRange(key + '-01', key + '-' + new Date(+month[1], +month[2], 0).getDate());
    },
   });
  }
  if (active >= filtered.length) active = Math.max(0, filtered.length - 1);
  listEl.innerHTML = filtered.length
   ? filtered
      .map(
       (item, index) =>
        '<li role="option" id="cp-opt-' +
        index +
        '" data-cp-index="' +
        index +
        '" aria-selected="' +
        (index === active) +
        '"' +
        (index === active ? ' class="active"' : '') +
        '>' +
        '<span class="cp-label">' +
        esc(item.label) +
        '</span><span class="cp-hint-text">' +
        esc(item.hint || '') +
        '</span></li>',
      )
      .join('')
   : '<li class="cp-empty">没有匹配的命令</li>';
  input.setAttribute('aria-activedescendant', filtered.length ? 'cp-opt-' + active : '');
 }

 function highlight() {
  const options = listEl.querySelectorAll('[data-cp-index]');
  for (const option of options) {
   const on = Number(option.dataset.cpIndex) === active;
   option.setAttribute('aria-selected', String(on));
   option.classList.toggle('active', on);
  }
  listEl.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' });
  input.setAttribute('aria-activedescendant', 'cp-opt-' + active);
 }

 function onKey(event) {
  if (event.isComposing) return;
  if (event.key === 'Tab') {
   event.preventDefault();
   input.focus();
   return;
  }
  if (event.key === 'Escape') {
   event.preventDefault();
   close();
   return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
   if (!filtered.length) return;
   event.preventDefault();
   active = (active + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length;
   highlight();
   return;
  }
  if (event.key === 'Enter') {
   const item = filtered[active];
   if (item) {
    event.preventDefault();
    run(item);
   }
  }
 }

 function run(item) {
  close();
  try {
   item.run();
  } catch {
   notify?.('命令执行失败');
  }
 }

 function open() {
  build();
  previousFocus = document.activeElement;
  commands = buildCommands();
  root.hidden = false;
  root.showModal?.();
  opened = true;
  input.value = '';
  active = 0;
  renderList('');
  if (typeof requestAnimationFrame === 'function')
   requestAnimationFrame(() => {
    if (opened) input.focus();
   });
  else input.focus();
 }

 function close() {
  if (!built) return;
  const restore = opened ? previousFocus : null;
  previousFocus = null;
  root.close?.();
  root.hidden = true;
  opened = false;
  if (restore?.isConnected) restore.focus({ preventScroll: true });
 }

 function toggle() {
  opened ? close() : open();
 }

 document.addEventListener?.('keydown', (event) => {
  if (
   (event.metaKey || event.ctrlKey) &&
   !event.altKey &&
   !event.shiftKey &&
   String(event.key).toLowerCase() === 'k'
  ) {
   event.preventDefault();
   if (opened || !document.querySelector('dialog[open]')) toggle();
   return;
  }
  if (opened && event.key === 'Escape') {
   event.preventDefault();
   close();
  }
 });

 return { open, close, toggle };
}
