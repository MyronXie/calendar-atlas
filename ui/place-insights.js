export function createPlaceInsights({
 $,
 E,
 entityIcon,
 emptyState,
 getPlaces,
 getHistory,
 getBaseCoords,
 normalizePlace,
 pos,
 placeTypes,
 placeGlyph,
 countryFlag,
 fuzzyMatch,
 openEvent,
 isClosed,
 isExcluded,
 locatePlace,
 locateRegion,
 filterPlace,
 editPlace,
 filterRegion,
 filterType,
 canEdit,
 onFiltersChanged,
}) {
 const PAGE = 25;
 const EVENTS_PER_PAGE = 10;
 let level = 'place';
 let state = 'all';
 let typeFilter = 'all';
 let regionPath = [];
 let regionBase = 'country';
 let query = '';
 let sort = 'count';
 let dir = 'desc';
 let modalDetailName = null;
 let searchOpen = false;
 let placeLimit = PAGE;
 let eventLimit = EVENTS_PER_PAGE;
 let cachedRange = null;

 const TAB_LEVELS = [
  ['region', '地区'],
  ['type', '类型'],
  ['place', '地点'],
 ];
 const REGION_LEVELS = ['country', 'province', 'city'];
 const SORT_LABELS = { count: '到访次数', name: '地点名称', first: '首次到访', last: '最近到访' };
 const STATE_LABELS = { all: '全部', open: '营业中', closed: '已停业', unlocated: '未定位' };
 const TYPE_LABELS = {
  all: '全部类型',
  ...Object.fromEntries(Object.entries(placeTypes || {}).map(([key, value]) => [key, value])),
 };

 function formatFullDate(date) {
  if (!date) return '';
  return (
   date.getFullYear() +
   '/' +
   String(date.getMonth() + 1).padStart(2, '0') +
   '/' +
   String(date.getDate()).padStart(2, '0')
  );
 }

 function iconButton(attr, value, icon, label, regionLevel) {
  return (
   '<button type="button" class="round-control insight-icon-btn" title="' +
   label +
   '" aria-label="' +
   label +
   '" data-insight-' +
   attr +
   '="' +
   E(value) +
   '"' +
   (regionLevel ? ' data-insight-region-level="' + regionLevel + '"' : '') +
   '>' +
   entityIcon(icon) +
   '</button>'
  );
 }

 function glyph(name, type) {
  return (
   '<span class="insight-glyph" title="' +
   E(placeTypes?.[type] || '地点') +
   '" aria-label="' +
   E(placeTypes?.[type] || '地点') +
   '">' +
   entityIcon(placeGlyph(name)) +
   '</span>'
  );
 }

 function lockIcon(row) {
  return isClosed(row.valid)
   ? '<span class="insight-lock" title="已停业" aria-label="已停业">' + entityIcon('lock') + '</span>'
   : '';
 }

 function collect() {
  if (cachedRange) return cachedRange;
  cachedRange = [];
  for (const [name, { count, first, last }] of getPlaces()) {
   const raw = getBaseCoords().get(normalizePlace(name)) || {};
   if (isExcluded(name, raw)) continue;
   const geo = pos(name) || {};
   const pick = (key) => raw[key] || geo[key] || '';
   cachedRange.push({
    name,
    count,
    first: occurrenceDate(first),
    last: occurrenceDate(last),
    country: pick('country'),
    province: pick('province'),
    city: pick('city'),
    type: raw.type || '',
    valid: raw.valid,
    precision: geo.precision || '',
    located: geo.lat != null && geo.lon != null,
   });
  }
  return cachedRange;
 }

 // Occurrence days are stored as UTC calendar dates, independent of the local timezone.
 function occurrenceDate(day) {
  const date = new Date(day);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
 }

 function invalidate() {
  cachedRange = null;
 }

 function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
   const name = row[key];
   if (!name) continue;
   let item = groups.get(name);
   if (!item) {
    item = { name, count: 0, places: 0, country: row.country, province: row.province, city: row.city };
    groups.set(name, item);
   }
   item.count += row.count;
   item.places += 1;
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
 }

 function matchesState(row) {
  if (state === 'closed') return isClosed(row.valid);
  if (state === 'open') return !isClosed(row.valid);
  if (state === 'unlocated') return !row.located;
  return true;
 }

 function match(text) {
  if (!query) return true;
  if (fuzzyMatch) return fuzzyMatch(text, query);
  return text.toLowerCase().includes(query);
 }

 function placeMeta(row) {
  return [
   row.city || row.province || row.country,
   row.count + ' 次',
   row.last ? '最近 ' + formatFullDate(row.last) : '',
  ]
   .filter(Boolean)
   .join(' · ');
 }

 function sortRows(rows) {
  const list = [...rows];
  const cmp = (a, b) => {
   if (sort === 'name') return a.name.localeCompare(b.name, 'zh-CN');
   if (sort === 'first') return (a.first?.getTime() || 0) - (b.first?.getTime() || 0);
   if (sort === 'last') return (a.last?.getTime() || 0) - (b.last?.getTime() || 0);
   return a.count - b.count;
  };
  list.sort(cmp);
  return dir === 'asc' ? list : list.reverse();
 }

 function bindActions(root) {
  root
   .querySelectorAll('[data-insight-locate]')
   .forEach((button) => (button.onclick = () => locatePlace(button.dataset.insightLocate)));
  root
   .querySelectorAll('[data-insight-filter]')
   .forEach((button) => (button.onclick = () => filterPlace(button.dataset.insightFilter)));
  root
   .querySelectorAll('[data-insight-edit]')
   .forEach((button) => (button.onclick = () => editPlace(button.dataset.insightEdit)));
  root
   .querySelectorAll('[data-insight-region-locate]')
   .forEach(
    (button) =>
     (button.onclick = () =>
      locateRegion(button.dataset.insightRegionLevel, button.dataset.insightRegionLocate)),
   );
  root.querySelectorAll('[data-insight-region-drill]').forEach(
   (button) =>
    (button.onclick = () => {
     const key = button.dataset.insightRegionLevel;
     const value = button.dataset.insightRegionDrill;
     if (key === 'type') {
      level = 'place';
      typeFilter = value;
      placeLimit = PAGE;
      render();
     } else if (key === 'country') {
      regionBase = 'country';
      regionPath = [{ key: 'country', value }];
      level = 'province';
      placeLimit = PAGE;
      render();
     } else if (key === 'province') {
      regionPath = [...regionPath, { key: 'province', value }];
      level = 'city';
      placeLimit = PAGE;
      render();
     } else {
      regionPath = [...regionPath, { key: 'city', value }];
      level = 'place';
      placeLimit = PAGE;
      render();
     }
    }),
  );
  root.querySelectorAll('[data-insight-region-filter]').forEach((button) => {
   button.onclick = () => {
    const key = button.dataset.insightRegionLevel;
    const value = button.dataset.insightRegionFilter;
    if (key === 'type') filterType?.(value);
    else filterRegion?.(key, value);
   };
  });
  root.querySelectorAll('[data-insight-more-events]').forEach(
   (button) =>
    (button.onclick = () => {
     const scroller = root.querySelector('.insight-scroll');
     const top = scroller?.scrollTop || 0;
     eventLimit += EVENTS_PER_PAGE;
     if (!$('place-detail-dialog')?.open || !modalDetailName) return;
     renderDetail(modalDetailName);
     root.querySelector('.insight-detail-events').open = true;
     requestAnimationFrame(() => {
      const next = root.querySelector('.insight-scroll') || $('place-detail-body');
      if (next) next.scrollTop = top;
     });
    }),
  );
  root.querySelectorAll('[data-insight-more-places]').forEach(
   (button) =>
    (button.onclick = () => {
     const scroller = root.querySelector('.insight-scroll');
     const top = scroller?.scrollTop || 0;
     placeLimit += PAGE;
     render();
     requestAnimationFrame(() => {
      const next = $('places-insights-body').querySelector('.insight-scroll');
      if (next) next.scrollTop = top;
     });
    }),
  );
 }

 function bindScroller(root) {
  const scroller = root.querySelector('.insight-scroll');
  const button = $('insight-back-top');
  if (!scroller || !button) return;
  button.hidden = true;
  scroller.onscroll = () => {
   button.hidden = scroller.scrollTop < 240;
  };
 }

 function renderDetail(name) {
  const target = $('place-detail-body');
  const row = getBaseCoords().get(normalizePlace(name)) || {};
  const geo = pos(name);
  const lat = row.lat === '' || row.lat == null ? geo?.lat : row.lat;
  const lon = row.lon === '' || row.lon == null ? geo?.lon : row.lon;
  const history = getHistory(name);
  const events = [...(history?.records || [])].sort((a, b) => b.day - a.day || b.event.start - a.event.start);
  const shown = events.slice(0, eventLimit);
  const eventsHtml = shown.length
   ? shown
      .map(
       ({ event, day }, index) =>
        '<button type="button" class="insight-event" data-insight-event="' +
        index +
        '"><time>' +
        E(formatFullDate(occurrenceDate(day))) +
        '</time><span>' +
        E(event.title) +
        '</span></button>',
      )
      .join('')
   : '<div class="empty">没有相关事件</div>';
  const coords = lat != null && lon != null ? String(lat) + ', ' + String(lon) : '';
  const placeLine = [row.address, coords ? '(' + coords + ')' : ''].filter(Boolean).join(' ') || '—';
  const typeText = placeTypes?.[row.type] || '地点';
  const first = history ? formatFullDate(occurrenceDate(history.first)) : '';
  const last = history ? formatFullDate(occurrenceDate(history.last)) : '';
  const rangeText = first && last ? (first === last ? first : first + '~' + last) : first || last;
  const counts = E('共' + (history?.count || 0) + '次' + (rangeText ? ': ' + rangeText : ''));
  $('place-detail-title').textContent = name;
  $('place-detail-actions').innerHTML =
   (geo?.precision === 'exact' ? iconButton('locate', name, 'target', '定位') : '') +
   iconButton('filter', name, 'filter', '筛选') +
   (canEdit() ? iconButton('edit', name, 'edit', '编辑') : '');
  bindActions($('place-detail-actions'));
  target.innerHTML =
   '<div class="insight-scroll">' +
   '<dl class="event-detail-data place-detail-data">' +
   '<dt>类型</dt><dd>' +
   E(typeText) +
   '</dd>' +
   '<dt>地点</dt><dd>' +
   E(placeLine) +
   '</dd>' +
   '</dl>' +
   '<details class="insight-detail-events" open>' +
   '<summary class="insight-detail-counts">' +
   counts +
   '</summary>' +
   '<div class="insight-events">' +
   eventsHtml +
   (events.length > eventLimit
    ? '<button type="button" class="insight-more" data-insight-more-events>加载更多事件（剩余 ' +
      (events.length - eventLimit) +
      '）</button>'
    : '') +
   '</div></details></div>';
  bindActions(target);
  for (const button of target.querySelectorAll('[data-insight-event]')) {
   button.onclick = () => openEvent(events[Number(button.dataset.insightEvent)], button);
  }
 }

 function renderRegionRows(groups, key) {
  return (
   groups
    .map((row) => {
     const parent = key === 'city' ? row.province : key === 'province' ? row.country : '';
     const rowLabel = key === 'type' ? TYPE_LABELS[row.name] || row.name : row.name;
     let title =
      '<span class="insight-region-title">' +
      (key === 'country' ? countryFlag?.(row.name) + ' ' : '') +
      '<b>' +
      E(rowLabel) +
      '</b>';
     if (parent && parent !== row.name && key !== 'province')
      title += ' <span class="insight-region-parent">(' + E(parent) + ')</span>';
     title += '</span>';
     const detail = row.places + ' 个地点 · ' + row.count + ' 次';
     return (
      '<div class="insight-item"><button type="button" class="insight-main" data-insight-region-drill="' +
      E(row.name) +
      '" data-insight-region-level="' +
      key +
      '"><span class="insight-text">' +
      title +
      '<small>' +
      detail +
      '</small></span></button>' +
      (key === 'type'
       ? ''
       : '<div class="insight-actions">' +
         iconButton('region-locate', row.name, 'target', '定位', key) +
         iconButton('region-filter', row.name, 'filter', '筛选', key) +
         '</div>') +
      (key === 'type'
       ? '<div class="insight-actions">' +
         iconButton('region-filter', row.name, 'filter', '筛选', key) +
         '</div>'
       : '') +
      '</div>'
     );
    })
    .join('') || '<div class="empty">没有匹配区域</div>'
  );
 }

 function render({ resultsOnly = false } = {}) {
  const body = $('places-insights-body');
  const rows = collect();

  const pathRows = regionPath.reduce(
   (result, segment) => result.filter((row) => row[segment.key] === segment.value),
   rows,
  );
  const selectedTab = regionPath.length || REGION_LEVELS.includes(level) ? 'region' : level;
  const placeFilteredRows =
   level === 'place'
    ? pathRows
       .filter((row) => matchesState(row))
       .filter((row) => typeFilter === 'all' || row.type === typeFilter)
       .filter((row) => match([row.name, row.country, row.province, row.city].join(' ')))
    : [];
  $('places-insights-title').textContent = '地点 · ' + rows.length;
  const tabs = TAB_LEVELS.map(
   ([key, label]) =>
    '<button type="button" data-insight-level="' +
    key +
    '" aria-pressed="' +
    (selectedTab === key) +
    '"><span>' +
    label +
    '</span></button>',
  ).join('');
  let content = '';
  if (level === 'place') {
   const visible = sortRows(placeFilteredRows);
   content = visible
    .slice(0, placeLimit)
    .map(
     (row) =>
      '<div class="insight-item"><button type="button" class="insight-main" data-insight-open="' +
      E(row.name) +
      '"><span class="insight-text"><b>' +
      glyph(row.name, row.type) +
      E(row.name) +
      lockIcon(row) +
      '</b><small>' +
      E(placeMeta(row)) +
      '</small></span></button></div>',
    )
    .join('');
   if (visible.length > placeLimit)
    content +=
     '<button type="button" class="insight-more" data-insight-more-places>加载更多地点（剩余 ' +
     (visible.length - placeLimit) +
     '）</button>';
  } else {
   let groups = group(level === 'type' ? rows : pathRows, level);
   if (query) groups = groups.filter((row) => match(row.name));
   content = renderRegionRows(groups, level);
  }
  const breadcrumb =
   selectedTab === 'region'
    ? '<div class="insight-breadcrumb" aria-label="地区路径">' +
      '<button type="button" data-region-crumb="-1">全部</button>' +
      '<button type="button" data-region-crumb="-2">所有城市</button>' +
      regionPath
       .map(
        (segment, index) =>
         '<span aria-hidden="true"> › </span><button type="button" data-region-crumb="' +
         index +
         '">' +
         E(segment.value) +
         '</button>',
       )
       .join('') +
      '</div>'
    : '';
  const list = body.querySelector('.insight-list');
  if (resultsOnly && list) {
   list.innerHTML = content || emptyState({ icon: 'place', text: '没有匹配地点' });
   list.parentElement.scrollTop = 0;
   bindResults(list.parentElement);
   onFiltersChanged?.();
   return;
  }
  $('places-insights-search').setAttribute('aria-pressed', String(searchOpen));
  body.innerHTML =
   '<div class="insight-head"><div class="insight-topline"><div class="insight-levels" role="group" aria-label="地点层级">' +
   tabs +
   '</div></div><div class="insight-controls">' +
   (searchOpen
    ? '<input id="insight-search" type="search" aria-label="搜索当前层级" placeholder="搜索当前层级" value="' +
      E(query) +
      '">'
    : '') +
   (level === 'place'
    ? selectControl('insight-sort', '排序', SORT_LABELS, sort) +
      '<button type="button" class="round-control" data-insight-dir aria-label="' +
      (dir === 'asc' ? '当前正序，切换逆序' : '当前逆序，切换正序') +
      '">' +
      (dir === 'asc' ? '↑' : '↓') +
      '</button>' +
      selectControl('insight-state', '营业状态', STATE_LABELS, state)
    : '') +
   '</div>' +
   '</div>' +
   breadcrumb +
   '<div class="insight-scroll"><div class="insight-list">' +
   (content || emptyState({ icon: 'place', text: '没有匹配地点' })) +
   '</div></div>';
  const search = $('insight-search');
  if (search) {
   search.oninput = (event) => {
    if (event.isComposing) return;
    query = search.value.trim().toLowerCase();
    placeLimit = PAGE;
    render({ resultsOnly: true });
   };
   search.oncompositionend = search.oninput;
  }
  $('insight-sort')?.addEventListener('change', (event) => {
   sort = event.target.value;
   placeLimit = PAGE;
   render({ resultsOnly: true });
  });
  $('insight-state')?.addEventListener('change', (event) => {
   state = event.target.value;
   placeLimit = PAGE;
   render({ resultsOnly: true });
  });
  body.querySelector('[data-insight-dir]')?.addEventListener('click', (event) => {
   dir = dir === 'asc' ? 'desc' : 'asc';
   event.currentTarget.textContent = dir === 'asc' ? '↑' : '↓';
   event.currentTarget.setAttribute(
    'aria-label',
    dir === 'asc' ? '当前正序，切换逆序' : '当前逆序，切换正序',
   );
   render({ resultsOnly: true });
  });
  body.querySelectorAll('[data-insight-level]').forEach(
   (button) =>
    (button.onclick = () => {
     const tab = button.dataset.insightLevel;
     if (tab === 'region') {
      level =
       regionBase === 'all-cities'
        ? 'city'
        : regionPath.length === 0
          ? 'country'
          : regionPath.length === 1
            ? 'province'
            : 'city';
     } else {
      level = tab;
      regionPath = [];
      regionBase = 'country';
     }
     placeLimit = PAGE;
     render();
    }),
  );
  body.querySelectorAll('[data-region-crumb]').forEach((button) => {
   button.onclick = () => {
    const index = Number(button.dataset.regionCrumb);
    if (index === -2) {
     regionBase = 'all-cities';
     regionPath = [];
     level = 'city';
     placeLimit = PAGE;
     render();
     return;
    }
    if (index === -1) {
     regionBase = 'country';
     regionPath = [];
     level = 'country';
     placeLimit = PAGE;
     render();
     return;
    }
    regionPath = regionPath.slice(0, index + 1);
    level = regionPath.length === 0 ? 'country' : regionPath.length === 1 ? 'province' : 'city';
    placeLimit = PAGE;
    render();
   };
  });
  bindResults(body);
  bindScroller(body);
  onFiltersChanged?.();
 }

 function filterLabels() {
  const labels = [];
  if (state === 'open') labels.push('营业中地点');
  else if (state === 'closed') labels.push('已停业地点');
  else if (state === 'unlocated') labels.push('未定位地点');
  if (typeFilter !== 'all') labels.push('类型：' + TYPE_LABELS[typeFilter]);
  if (query) labels.push('搜索：' + query);
  if (regionPath.length) labels.push('地区：' + regionPath.map(({ value }) => value).join(' / '));
  return labels;
 }

 function removeFilter(label) {
  if (label === '营业中地点' || label === '已停业地点' || label === '未定位地点') state = 'all';
  else if (label.startsWith('搜索：')) query = '';
  else if (label.startsWith('类型：')) typeFilter = 'all';
  else if (label === '地区：' + regionPath.map(({ value }) => value).join(' / ')) {
   regionPath = [];
   regionBase = 'country';
   level = 'country';
  } else return;
  placeLimit = PAGE;
  render();
 }

 function clearFilters() {
  level = 'place';
  regionPath = [];
  regionBase = 'country';
  state = 'all';
  typeFilter = 'all';
  query = '';
  placeLimit = PAGE;
  searchOpen = false;
  render();
 }

 function bindResults(root) {
  root.querySelectorAll('[data-insight-open]').forEach(
   (element) =>
    (element.onclick = () => {
     const name = element.dataset.insightOpen;
     eventLimit = EVENTS_PER_PAGE;
     modalDetailName = name;
     renderDetail(name);
     $('place-detail-dialog').showModal();
    }),
  );
  bindActions(root);
 }

 function selectControl(id, label, options, value) {
  return (
   '<select id="' +
   id +
   '" aria-label="' +
   label +
   '">' +
   Object.entries(options)
    .map(
     ([key, text]) =>
      '<option value="' + key + '"' + (value === key ? ' selected' : '') + '>' + text + '</option>',
    )
    .join('') +
   '</select>'
  );
 }

 function toggleSearch() {
  searchOpen = !searchOpen;
  if (!searchOpen) query = '';
  placeLimit = PAGE;
  render();
  if (searchOpen) $('insight-search')?.focus();
 }

 function clearDetail() {
  modalDetailName = null;
 }

 function showPlace(name) {
  modalDetailName = name;
  renderDetail(name);
  const dialog = $('place-detail-dialog');
  if (!dialog.open) dialog.showModal();
 }

 return {
  render,
  invalidate,
  toggleSearch,
  clearDetail,
  showPlace,
  filterLabels,
  removeFilter,
  clearFilters,
 };
}
