import { matchesRegion, municipality, regionKey, regionLabel } from '../lib/admin-regions.js';

const nextRegionLevel = ({ key, id, name }) =>
 key === 'country' && id === regionKey('country', { country: '中国' })
  ? 'province'
  : key === 'province'
    ? municipality(name)
      ? 'district'
      : 'city'
    : 'place';

export function createPlaceInsights({
 $,
 E,
 entityIcon,
 emptyState,
 getPlaces,
 getTotalPlaces,
 hasActiveFilters,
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
 let allCities = false;
 let query = '';
 let sortOrder = 'count-desc';
 let modalDetailName = null;
 let searchOpen = false;
 let placeLimit = PAGE;
 let eventLimit = EVENTS_PER_PAGE;
 let cachedRange = null;
 let needsRender = true;

 const TAB_LEVELS = [
  ['place', '地点'],
  ['region', '地区'],
  ['type', '类型'],
 ];
 const REGION_LEVELS = ['country', 'province', 'city', 'district'];
 const SORT_OPTIONS = [
  ['count', '到访次数', '多到少', '少到多'],
  ['name', '地点名称', '倒序', '正序'],
  ['first', '首次到访', '新到旧', '旧到新'],
  ['last', '最近到访', '新到旧', '旧到新'],
 ];
 const STATE_LABELS = { open: '营业中', closed: '已停业', unlocated: '未定位' };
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
   '<button type="button" class="round-control places-icon-btn" title="' +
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
   '<span class="places-glyph" title="' +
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
   ? '<span class="places-lock" title="已停业" aria-label="已停业">' + entityIcon('lock') + '</span>'
   : '';
 }

 function collect() {
  if (cachedRange) return cachedRange;
  cachedRange = [];
  for (const [name, { count, first, last }] of getPlaces()) {
   const raw = getBaseCoords().get(normalizePlace(name)) || {};
   if (isExcluded(name, raw)) continue;
   const geo = pos(name) || {};
   const pick = (key) => geo[key] || raw[key] || '';
   cachedRange.push({
    name,
    count,
    first: occurrenceDate(first),
    last: occurrenceDate(last),
    country: pick('country'),
    province: pick('province'),
    city: pick('city'),
    district: geo.district || '',
    provinceCode: geo.provinceCode,
    cityCode: geo.cityCode,
    districtCode: geo.districtCode,
    searchTerms: [
     name,
     raw.address,
     raw.aliases,
     raw.labels,
     placeTypes?.[raw.type],
     pick('country'),
     pick('province'),
     pick('city'),
     geo.district,
    ].filter(Boolean),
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
  needsRender = true;
 }

 function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
   const name = row[key] || (key === 'district' ? '未识别区县' : '');
   if (!name) continue;
   const id = key === 'type' ? name : regionKey(key, row);
   let item = groups.get(id);
   if (!item) {
    item = { ...row, id, name, count: 0, places: 0 };
    groups.set(id, item);
   }
   item.count += row.count;
   item.places += 1;
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
 }

 function matchesState(row, status = state) {
  if (status === 'closed') return isClosed(row.valid);
  if (status === 'open') return !isClosed(row.valid);
  if (status === 'unlocated') return !row.located;
  return true;
 }

 function match(text) {
  if (!query) return true;
  return text.normalize('NFKC').toLowerCase().includes(query) || Boolean(fuzzyMatch?.(text, query));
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
  const [sort, dir] = sortOrder.split('-');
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

 function bindActions(root, groups = new Map()) {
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
      locateRegion(
       button.dataset.insightRegionLevel,
       button.dataset.insightRegionLocate,
       groups.get(button.dataset.insightRegionLocate).name,
      )),
   );
  root.querySelectorAll('[data-insight-region-drill]').forEach(
   (button) =>
    (button.onclick = () => {
     const key = button.dataset.insightRegionLevel;
     const value = button.dataset.insightRegionDrill;
     if (key === 'type' || key === 'state') {
      level = 'place';
      typeFilter = key === 'type' ? value : 'all';
      state = key === 'state' ? value : 'all';
     } else {
      const row = groups.get(value);
      const name = key === 'city' && allCities ? regionLabel(key, row, row.name) : row.name;
      const segment = { key, id: value, name };
      regionPath = [...regionPath, segment];
      level = nextRegionLevel(segment);
     }
     query = '';
     placeLimit = PAGE;
     render();
    }),
  );
  root.querySelectorAll('[data-insight-region-filter]').forEach((button) => {
   button.onclick = () => {
    const key = button.dataset.insightRegionLevel;
    const value = button.dataset.insightRegionFilter;
    if (key === 'type') filterType?.(value);
    else {
     const row = groups.get(value);
     filterRegion?.(key, value, regionLabel(key, row, row.name));
    }
   };
  });
  root.querySelectorAll('[data-insight-more-events]').forEach(
   (button) =>
    (button.onclick = () => {
     const scroller = root.querySelector('.places-scroll');
     const top = scroller?.scrollTop || 0;
     eventLimit += EVENTS_PER_PAGE;
     if (!$('place-detail-dialog')?.open || !modalDetailName) return;
     renderDetail(modalDetailName);
     root.querySelector('.places-detail-events').open = true;
     requestAnimationFrame(() => {
      const next = root.querySelector('.places-scroll') || $('place-detail-body');
      if (next) next.scrollTop = top;
     });
    }),
  );
  root.querySelectorAll('[data-insight-more-places]').forEach(
   (button) =>
    (button.onclick = () => {
     const scroller = root.querySelector('.places-scroll');
     const top = scroller?.scrollTop || 0;
     placeLimit += PAGE;
     render();
     requestAnimationFrame(() => {
      const next = $('places-body').querySelector('.places-scroll');
      if (next) next.scrollTop = top;
     });
    }),
  );
 }

 function bindScroller(root) {
  const scroller = root.querySelector('.places-scroll');
  const button = $('places-back-top');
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
        '<button type="button" class="places-event" data-insight-event="' +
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
   '<div class="places-scroll">' +
   '<dl class="event-detail-data place-detail-data">' +
   '<dt>类型</dt><dd>' +
   E(typeText) +
   '</dd>' +
   '<dt>地点</dt><dd>' +
   E(placeLine) +
   '</dd>' +
   '</dl>' +
   '<details class="places-detail-events" open>' +
   '<summary class="places-detail-counts">' +
   counts +
   '</summary>' +
   '<div class="places-events">' +
   eventsHtml +
   (events.length > eventLimit
    ? '<button type="button" class="places-more" data-insight-more-events>加载更多事件（剩余 ' +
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
     const parent = key === 'city' && allCities ? row.province || row.country : '';
     const rowLabel =
      key === 'type'
       ? TYPE_LABELS[row.name] || row.name
       : key === 'state'
         ? STATE_LABELS[row.name]
         : row.name;
     let title =
      '<span class="places-region-title">' +
      (key === 'country' ? countryFlag?.(row.name) + ' ' : '') +
      '<b>' +
      E(rowLabel) +
      '</b>';
     if (parent && parent !== row.name)
      title += ' <span class="places-region-parent">(' + E(parent) + ')</span>';
     title += '</span>';
     const detail = row.places + ' 个地点 · ' + row.count + ' 次';
     return (
      '<div class="places-item"><button type="button" class="places-main" data-insight-region-drill="' +
      E(row.id) +
      '" data-insight-region-level="' +
      key +
      '"><span class="places-text">' +
      title +
      '<small>' +
      detail +
      '</small></span></button>' +
      (key === 'state' || !row.id
       ? ''
       : '<div class="places-actions">' +
         (key === 'type' ? '' : iconButton('region-locate', row.id, 'target', '定位', key)) +
         iconButton('region-filter', row.id, 'filter', '筛选', key) +
         '</div>') +
      '</div>'
     );
    })
    .join('') || '<div class="empty">没有匹配区域</div>'
  );
 }

 function render({ resultsOnly = false, preserveScroll = false } = {}) {
  const body = $('places-body');
  const top = preserveScroll ? (body.querySelector('.places-scroll')?.scrollTop ?? 0) : 0;
  const rows = collect();
  needsRender = false;

  const pathRows = regionPath.reduce(
   (result, { key, id }) => result.filter((row) => matchesRegion(key, id, row)),
   rows,
  );
  const typeLabel =
   STATE_LABELS[state] || (typeFilter !== 'all' ? TYPE_LABELS[typeFilter] || typeFilter : '');
  const selectedTab = typeLabel
   ? 'type'
   : regionPath.length || REGION_LEVELS.includes(level)
     ? 'region'
     : level;
  const placeFilteredRows =
   level === 'place' || query
    ? pathRows
       .filter((row) => matchesState(row))
       .filter((row) => typeFilter === 'all' || row.type === typeFilter)
       .filter((row) => !query || row.searchTerms.some(match))
    : [];
  const totalPlaces = getTotalPlaces?.() || rows.length;
  $('places-title').innerHTML =
   '地点 · ' +
   (hasActiveFilters()
    ? '<span class="count-hit">' +
      rows.length +
      '</span> / <span class="count-total">' +
      totalPlaces +
      '</span>'
    : String(totalPlaces));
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
  let renderedGroups = new Map();
  if (level === 'place' || query) {
   const visible = sortRows(placeFilteredRows);
   content = visible
    .slice(0, placeLimit)
    .map(
     (row) =>
      '<div class="places-item"><button type="button" class="places-main" data-insight-open="' +
      E(row.name) +
      '"><span class="places-text"><b>' +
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
     '<button type="button" class="places-more" data-insight-more-places>加载更多地点（剩余 ' +
     (visible.length - placeLimit) +
     '）</button>';
  } else {
   const groups = group(pathRows, level);
   renderedGroups = new Map(groups.map((row) => [row.id, row]));
   content = renderRegionRows(groups, level);
   if (level === 'type') {
    const statuses = Object.keys(STATE_LABELS).map((id) => {
     const places = rows.filter((row) => matchesState(row, id));
     return { id, name: id, places: places.length, count: places.reduce((sum, row) => sum + row.count, 0) };
    });
    content =
     (groups.length ? content + '<hr class="places-type-divider">' : '') +
     renderRegionRows(statuses, 'state');
   }
  }
  const breadcrumb =
   selectedTab === 'region'
    ? '<div class="places-breadcrumb" aria-label="地区路径">' +
      '<button type="button" data-region-crumb="-1" aria-label="' +
      (allCities ? '切换到国家' : '切换到所有城市') +
      '">' +
      (allCities ? '所有城市' : '国家') +
      '</button>' +
      regionPath
       .map(
        (segment, index) =>
         '<span aria-hidden="true"> › </span><button type="button" data-region-crumb="' +
         index +
         '">' +
         E(segment.name) +
         '</button>',
       )
       .join('') +
      '</div>'
    : selectedTab === 'type'
      ? '<div class="places-breadcrumb" aria-label="类型路径">' +
        (typeLabel
         ? '<button type="button" data-type-crumb="-1">全部</button><span aria-hidden="true"> › </span><span aria-current="page" class="places-crumb-current">' +
           E(typeLabel) +
           '</span>'
         : '<button type="button" data-type-crumb="-1" aria-current="page">全部</button>') +
        '</div>'
      : '';
  const list = body.querySelector('.places-list');
  if (resultsOnly && list) {
   list.innerHTML = content || emptyState({ icon: 'place', text: '没有匹配地点' });
   list.parentElement.scrollTop = top;
   bindResults(list.parentElement, renderedGroups);
   onFiltersChanged?.();
   return;
  }
  $('places-search').setAttribute('aria-pressed', String(searchOpen));
  body.innerHTML =
   '<div class="places-toolbar"><div class="places-topline"><div class="places-levels" role="group" aria-label="地点层级">' +
   tabs +
   '</div>' +
   sortControl() +
   '</div>' +
   (searchOpen
    ? '<input id="insight-search" type="search" aria-label="搜索地点" placeholder="搜索名称、地址或别名" value="' +
      E(query) +
      '">'
    : '') +
   '</div>' +
   breadcrumb +
   '<div class="places-scroll"><div class="places-list">' +
   (content || emptyState({ icon: 'place', text: '没有匹配地点' })) +
   '</div></div>';
  const search = $('insight-search');
  if (search) {
   search.oninput = (event) => {
    if (event.isComposing) return;
    query = search.value.normalize('NFKC').trim().toLowerCase();
    const select = $('insight-sort');
    if (select) select.hidden = level !== 'place' && !query;
    placeLimit = PAGE;
    render({ resultsOnly: true });
   };
   search.oncompositionend = search.oninput;
  }
  $('insight-sort')?.addEventListener('change', (event) => {
   sortOrder = event.target.value;
   render({ resultsOnly: true });
  });
  body.querySelectorAll('[data-insight-level]').forEach(
   (button) =>
    (button.onclick = () => {
     const tab = button.dataset.insightLevel;
     if (tab === selectedTab) return;
     level = tab === 'region' ? 'country' : tab;
     regionPath = [];
     allCities = false;
     typeFilter = state = 'all';
     query = '';
     placeLimit = PAGE;
     render();
    }),
  );
  body.querySelectorAll('[data-region-crumb]').forEach((button) => {
   button.onclick = () => {
    const index = Number(button.dataset.regionCrumb);
    if (index < 0) {
     allCities = !allCities;
     regionPath = [];
     level = allCities ? 'city' : 'country';
    } else {
     regionPath = regionPath.slice(0, index + 1);
     level = nextRegionLevel(regionPath.at(-1));
    }
    query = '';
    placeLimit = PAGE;
    render();
   };
  });
  body.querySelectorAll('[data-type-crumb]').forEach((button) => {
   button.onclick = () => {
    typeFilter = state = 'all';
    query = '';
    level = 'type';
    placeLimit = PAGE;
    render();
   };
  });
  bindResults(body, renderedGroups);
  bindScroller(body);
  if (top) body.querySelector('.places-scroll').scrollTop = top;
  onFiltersChanged?.();
 }

 function clearFilters() {
  level = 'place';
  regionPath = [];
  allCities = false;
  state = 'all';
  typeFilter = 'all';
  query = '';
  placeLimit = PAGE;
  searchOpen = false;
  render();
 }

 function bindResults(root, groups) {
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
  bindActions(root, groups);
 }

 function sortControl() {
  return (
   '<select id="insight-sort" aria-label="地点排序"' +
   (level !== 'place' && !query ? ' hidden' : '') +
   '>' +
   SORT_OPTIONS.map(
    ([key, label, descending, ascending]) =>
     '<optgroup label="' +
     label +
     '">' +
     ['desc', 'asc']
      .map((direction, index) => {
       const value = key + '-' + direction;
       return (
        '<option value="' +
        value +
        '"' +
        (sortOrder === value ? ' selected' : '') +
        '>' +
        label +
        ' · ' +
        (index ? ascending : descending) +
        '</option>'
       );
      })
      .join('') +
     '</optgroup>',
   ).join('') +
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
  needsRender: () => needsRender,
  invalidate,
  toggleSearch,
  clearDetail,
  showPlace,
  clearFilters,
 };
}
