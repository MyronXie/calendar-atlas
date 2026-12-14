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
 getSearchPlaces,
 getRangePlaces,
 getTotalPlaces,
 hasActiveFilters,
 getHistory,
 isLoading,
 hasExcludedMatch,
 animateResults,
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
 filterBusinessArea,
 canEdit,
 onFiltersChanged,
}) {
 const PAGE = 25;
 const EVENTS_PER_PAGE = 10;
 let level = 'place';
 let state = 'all';
 let typeFilter = 'all';
 let businessAreaFilter = '';
 let regionPath = [];
 let classification;
 let query = '';
 let sortOrder = 'count-desc';
 let modalDetailName = null;
 let detailPeriod;
 let historySelected = false;
 let detailTrigger;
 let detailReturnFocus;
 let placeLimit = PAGE;
 let eventLimit = EVENTS_PER_PAGE;
 const cachedRows = new Map();
 let needsRender = true;

 const TAB_LEVELS = [
  ['place', '总览', 'place'],
  ['focus', '聚焦', 'search'],
  ['category', '分类', 'group'],
 ];
 const CLASSIFICATIONS = {
  country: '国家',
  city: '所有城市',
  type: '地点类型',
  state: '营业状态',
  businessArea: '商圈',
 };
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

 function collect(places) {
  if (cachedRows.has(places)) return cachedRows.get(places);
  const rows = [];
  for (const [name, { count, first, last }] of places) {
   const raw = getBaseCoords().get(normalizePlace(name)) || {};

   const geo = pos(name) || {};
   const pick = (key) => geo[key] || raw[key] || '';
   const businessArea = String(raw.business_area || '')
    .normalize('NFKC')
    .trim();
   rows.push({
    name,
    excluded: isExcluded(name, raw),
    count,
    first: occurrenceDate(first),
    last: occurrenceDate(last),
    country: pick('country'),
    province: pick('province'),
    city: pick('city'),
    address: raw.address?.trim(),
    district: geo.district || '',
    provinceCode: geo.provinceCode,
    cityCode: geo.cityCode,
    districtCode: geo.districtCode,
    searchTerms: [
     name,
     raw.address,
     raw.aliases,
     raw.labels,
     businessArea,
     placeTypes?.[raw.type],
     pick('country'),
     pick('province'),
     pick('city'),
     geo.district,
    ].filter(Boolean),
    type: raw.type || '',
    businessArea,
    valid: raw.valid,
    precision: geo.precision || '',
    located: geo.lat != null && geo.lon != null,
   });
  }
  cachedRows.set(places, rows);
  return rows;
 }

 // Occurrence days are stored as UTC calendar dates, independent of the local timezone.
 function occurrenceDate(day) {
  const date = new Date(day);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
 }

 // Two ranges are only the "same" when every occurrence matches. Identical counts and
 // first/last dates can hide different middle events, so compare the record multiset too.
 function recordKey({ event, day }) {
  const id = event?.uid || event?.title || '';
  const start = event?.start ? +new Date(event.start) : '';
  return id + '|' + start + '|' + day;
 }

 function sameHistory(a, b) {
  const countA = a?.count || 0,
   countB = b?.count || 0;
  if (countA !== countB) return false;
  const recordsA = a?.records || [],
   recordsB = b?.records || [];
  if (recordsA.length !== recordsB.length) return false;
  if (a?.first !== b?.first || a?.last !== b?.last) return false;
  if (!recordsA.length) return true;
  const signature = (records) => records.map(recordKey).sort().join('\u0001');
  return signature(recordsA) === signature(recordsB);
 }

 function invalidate() {
  cachedRows.clear();
  needsRender = true;
 }

 function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
   const name = row[key] || (key === 'district' ? '未识别区县' : '');
   if (!name) continue;
   const id = key === 'type' || key === 'businessArea' ? name : regionKey(key, row);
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

 // Compact date for phone-width rows: keep the full day, use a two-digit year when it
 // crosses a year so "最近 24/12/05" still fits without dropping the month or day.
 function shortDate(date) {
  if (!date) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() === new Date().getFullYear()
   ? month + '/' + day
   : String(date.getFullYear()).slice(-2) + '/' + month + '/' + day;
 }

 // Address text avoids repeating the province/city already contained in the raw address,
 // and keeps the natural province → city → district → street order.
 function joinedAddress(row, short) {
  const region = [
   ...new Set(
    [row.country === '中国' ? '' : row.country, row.province, row.city, row.district].filter(Boolean),
   ),
  ];
  const address = row.address || '';
  const first = region.findIndex((part) => address.includes(part));
  return region.slice(0, first < 0 ? region.length : first).join('') + address || short;
 }

 function placeMeta(row, focused) {
  const short = row.city || row.province || row.country || '';
  const full = joinedAddress(row, short);
  const stamp = row.last ? formatFullDate(row.last) : '';
  const recent = shortDate(row.last);
  const inRange = !focused || getPlaces().has(row.name);
  const mismatch = !inRange && getRangePlaces && getRangePlaces().has(row.name) ? '其他条件未命中' : '';
  const message = inRange ? '' : mismatch || '范围外';
  // Short visible wording for the phone list; the full sentence stays in title + sr-only.
  const briefHint = !message ? '' : message === '范围外' ? '范围外' : '条件不符';
  const brief = [briefHint || short, recent && '最近 ' + recent].filter(Boolean).join(' · ');
  const expanded = [message, full, recent && '最近 ' + stamp].filter(Boolean).join(' · ');
  return (
   '<small class="place-meta" title="' +
   E(expanded) +
   '"><span class="place-meta-brief" aria-hidden="true">' +
   E(brief) +
   '</span><span class="place-meta-full" aria-hidden="true">' +
   E(expanded) +
   '</span><span class="sr-only">' +
   E(expanded) +
   '</span></small>'
  );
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
     if (key === 'type' || key === 'state' || key === 'businessArea') {
      level = 'place';
      typeFilter = key === 'type' ? value : 'all';
      state = key === 'state' ? value : 'all';
      businessAreaFilter = key === 'businessArea' ? value : '';
     } else {
      const row = groups.get(value);
      const name = key === 'city' && classification === 'city' ? regionLabel(key, row, row.name) : row.name;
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
    else if (key === 'businessArea') filterBusinessArea?.(value);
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
  const local = detailPeriod ? getHistory(name, detailPeriod) : getPlaces().get(name);
  const all = getHistory(name);
  const same = sameHistory(local, all);
  const useAll = historySelected && !same;
  const history = useAll ? all : local;
  const scopeLabel = detailPeriod
   ? detailPeriod.custom
     ? '回顾范围'
     : detailPeriod.start.getFullYear() + ' 年'
   : '当前结果';
  const switcher = same
   ? ''
   : '<div class="visit-scope" role="group" aria-label="到访范围">' +
     [
      [scopeLabel, local],
      ['全部历史', all],
     ]
      .map(
       ([label, item], i) =>
        '<button type="button" data-visit-scope="' +
        i +
        '" aria-pressed="' +
        (Boolean(i) === useAll) +
        '">' +
        label +
        ' ' +
        (item?.count || 0) +
        ' 次</button>',
      )
      .join('') +
     '</div>';
  const events = [...(history?.records || [])].sort((a, b) => b.day - a.day || b.event.start - a.event.start);
  const shown = events.slice(0, eventLimit);
  const eventsHtml = shown.length
   ? shown
      .map(
       ({ event, day }, index) =>
        '<div class="places-event"><time>' +
        E(formatFullDate(occurrenceDate(day))) +
        '</time><button type="button" aria-haspopup="dialog" class="detail-text-action" data-insight-event="' +
        index +
        '">' +
        E(event.title) +
        '</button></div>',
      )
      .join('')
   : '<div class="empty">没有相关事件</div>';
  const coords = lat != null && lon != null ? String(lat) + ', ' + String(lon) : '';
  const typeText = placeTypes?.[row.type] || '地点';
  const metadata = [
   ['类型', typeText],
   ['地址', row.address || (geo?.precision === 'exact' ? '—' : '')],
   ['商圈', row.business_area],
   ['状态', isClosed(row.valid) ? '已停业' : ''],
   ['坐标', geo?.precision === 'exact' ? coords : ''],
  ];
  const first = history ? formatFullDate(occurrenceDate(history.first)) : '';
  const last = history ? formatFullDate(occurrenceDate(history.last)) : '';
  const rangeText = first && last ? (first === last ? first : first + '~' + last) : first || last;
  const counts = E('到访 ' + (history?.count || 0) + ' 次' + (rangeText ? ' · ' + rangeText : ''));
  $('place-detail-title').textContent = name;
  $('place-detail-actions').innerHTML =
   iconButton('filter', name, 'filter', '筛选') + (canEdit() ? iconButton('edit', name, 'edit', '编辑') : '');
  bindActions($('place-detail-actions'));
  target.innerHTML =
   '<div class="places-scroll">' +
   '<dl class="event-detail-data place-detail-data">' +
   metadata
    .filter(([, value]) => value)
    .map(([label, value]) => {
     const text = E(value);
     const content =
      label === '地址' && geo?.precision === 'exact'
       ? '<div class="detail-metadata-row"><span>' +
         text +
         '</span>' +
         iconButton('locate', name, 'target', '定位') +
         '</div>'
       : text;
     return '<dt>' + E(label) + '</dt><dd>' + content + '</dd>';
    })
    .join('') +
   '</dl>' +
   '<section class="places-detail-events">' +
   switcher +
   '<div class="places-detail-counts">' +
   (same ? counts : E(rangeText.replace('~', ' 至 '))) +
   '</div>' +
   '<div class="places-events">' +
   eventsHtml +
   (events.length > eventLimit
    ? '<button type="button" class="places-more" data-insight-more-events>加载更多事件（剩余 ' +
      (events.length - eventLimit) +
      '）</button>'
    : '') +
   '</div></section></div>';
  bindActions(target);
  for (const button of target.querySelectorAll('[data-visit-scope]')) {
   button.onclick = () => {
    const next = button.dataset.visitScope === '1';
    if (next === useAll) return;
    historySelected = next;
    eventLimit = EVENTS_PER_PAGE;
    renderDetail(name);
    target.querySelector('[aria-pressed="true"][data-visit-scope]')?.focus({ preventScroll: true });
   };
  }
  for (const button of target.querySelectorAll('[data-insight-event]')) {
   button.onclick = () => openEvent(events[Number(button.dataset.insightEvent)], button);
  }
 }

 function renderRegionRows(groups, key) {
  return (
   groups
    .map((row) => {
     const parent = key === 'city' && classification === 'city' ? row.province || row.country : '';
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
         (key === 'type' || key === 'businessArea'
          ? ''
          : iconButton('region-locate', row.id, 'target', '定位', key)) +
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
  const candidates = collect(getPlaces());
  const rows = candidates.filter((row) => !row.excluded);
  needsRender = false;

  const pathRows = regionPath.reduce(
   (result, { key, id }) => result.filter((row) => matchesRegion(key, id, row)),
   rows,
  );
  const typeLabel =
   businessAreaFilter ||
   STATE_LABELS[state] ||
   (typeFilter !== 'all' ? TYPE_LABELS[typeFilter] || typeFilter : '');
  const selectedTab = classification ? 'category' : level;
  const focused = level === 'focus';
  const showPlaces = level === 'place' || (focused && Boolean(query));
  const searchable = focused && query ? collect(getSearchPlaces()) : candidates;
  const placeFilteredRows = showPlaces
   ? (focused ? searchable.filter((row) => !row.excluded) : pathRows)
      .filter((row) => matchesState(row))
      .filter((row) => typeFilter === 'all' || row.type === typeFilter)
      .filter((row) => !businessAreaFilter || row.businessArea === businessAreaFilter)
      .filter((row) => !query || row.searchTerms.some(match))
   : [];
  const totalPlaces = getTotalPlaces?.() || rows.length;
  $('places-count').innerHTML = hasActiveFilters()
   ? '<span class="count-hit">' +
     rows.length +
     '</span> / <span class="count-total">' +
     totalPlaces +
     '</span> 个'
   : totalPlaces + ' 个';
  let content = '';
  let renderedGroups = new Map();
  if (showPlaces) {
   const visible = sortRows(placeFilteredRows);
   content = visible
    .slice(0, placeLimit)
    .map(
     (row) =>
      '<div class="places-item"><button type="button" class="places-main" data-insight-open="' +
      E(row.name) +
      '"><span class="places-text"><b>' +
      glyph(row.name, row.type) +
      (focused ? '<mark class="place-search-hit">' + E(row.name) + '</mark>' : E(row.name)) +
      lockIcon(row) +
      '</b>' +
      placeMeta(row, focused) +
      '</span><span class="place-visits">' +
      row.count +
      '<em>次</em></span></button>' +
      (focused ? iconButton('filter', row.name, 'filter', '筛选地点') : '') +
      '</div>',
    )
    .join('');
   if (focused && visible.length)
    content =
     '<div class="place-search-scope" role="status">全部历史 · ' + visible.length + ' 个地点</div>' + content;
   if (visible.length > placeLimit)
    content +=
     '<button type="button" class="places-more" data-insight-more-places>加载更多地点（剩余 ' +
     (visible.length - placeLimit) +
     '）</button>';
  } else if (!focused) {
   const groups =
    level === 'state'
     ? Object.keys(STATE_LABELS).map((id) => {
        const places = rows.filter((row) => matchesState(row, id));
        return {
         id,
         name: id,
         places: places.length,
         count: places.reduce((sum, row) => sum + row.count, 0),
        };
       })
     : group(pathRows, level);
   renderedGroups = new Map(groups.map((row) => [row.id, row]));
   content = renderRegionRows(groups, level);
  }
  const breadcrumb = classification
   ? '<div class="places-category-bar" aria-label="分类路径">' +
     '<span class="places-category-picker">' +
     entityIcon('chevron') +
     '<select class="places-category" aria-label="分类方式">' +
     Object.entries(CLASSIFICATIONS)
      .map(
       ([key, label]) =>
        '<option value="' +
        key +
        '"' +
        (key === classification ? ' selected' : '') +
        '>' +
        label +
        '</option>',
      )
      .join('') +
     '</select></span><div class="places-breadcrumb">' +
     '<button type="button" class="places-category-root">' +
     CLASSIFICATIONS[classification] +
     '</button>' +
     regionPath
      .map(
       ({ name }, index) =>
        '<span aria-hidden="true">›</span><button type="button" data-region-crumb="' +
        index +
        '">' +
        E(name) +
        '</button>',
      )
      .join('') +
     (typeLabel
      ? '<span aria-hidden="true">›</span><span class="places-crumb-current">' + E(typeLabel) + '</span>'
      : '') +
     '</div></div>'
   : '';
  const empty = () => {
   if (focused && !query) return '';
   const text = isLoading?.()
    ? '正在读取地点资料…'
    : query
      ? searchable.some((row) => row.excluded && row.searchTerms.some(match)) || hasExcludedMatch?.(match)
        ? '匹配的地点已被排除规则隐藏'
        : '没有符合搜索词的地点'
      : '没有匹配地点';
   return emptyState({ icon: 'place', text, role: 'status' });
  };
  const list = body.querySelector('.places-list');
  if ((resultsOnly || (preserveScroll && focused && $('insight-search'))) && list) {
   list.innerHTML = content || empty();
   list.parentElement.scrollTop = top;
   bindResults(list.parentElement, renderedGroups);
   onFiltersChanged?.();
   return;
  }
  const tabStrip = $('places-levels');
  if (!tabStrip.firstElementChild) {
   tabStrip.innerHTML = TAB_LEVELS.map(
    ([key, label, icon]) =>
     '<button type="button" data-insight-level="' +
     key +
     '" aria-label="' +
     label +
     '" title="' +
     label +
     '">' +
     entityIcon(icon) +
     '<span>' +
     label +
     '</span></button>',
   ).join('');
  }
  tabStrip.style.setProperty('--active-tab', String(TAB_LEVELS.findIndex(([key]) => key === selectedTab)));
  const sortPicker = $('places-sort-picker');
  sortPicker.querySelector('select')?.remove();
  sortPicker.insertAdjacentHTML('beforeend', sortControl());
  sortPicker.classList.toggle('is-unavailable', !showPlaces);
  body.innerHTML =
   (focused || breadcrumb
    ? '<div class="places-toolbar">' +
      (focused
       ? '<input id="insight-search" type="search" aria-label="搜索地点" placeholder="搜索名称、地址或别名" value="' +
         E(query) +
         '">'
       : breadcrumb) +
      '</div>'
    : '') +
   '<div class="places-scroll"><div class="places-list">' +
   (content || empty()) +
   '</div></div>';
  const search = $('insight-search');
  if (search) {
   const updateSearch = () => {
    query = search.value.normalize('NFKC').trim().toLowerCase();
    sortPicker.classList.toggle('is-unavailable', !query);
    placeLimit = PAGE;
    render({ resultsOnly: true });
   };
   search.addEventListener('input', (event) => {
    if (!event.isComposing) updateSearch();
   });
   search.addEventListener('compositionend', updateSearch);
  }
  $('insight-sort')?.addEventListener('change', (event) => {
   sortOrder = event.target.value;
   render({ resultsOnly: true });
  });
  const tabButtons = [...tabStrip.querySelectorAll('[data-insight-level]')];
  tabButtons.forEach((button, index) => {
   button.setAttribute('aria-pressed', String(button.dataset.insightLevel === selectedTab));
   button.onclick = (event) => {
    const tab = button.dataset.insightLevel;
    if (tab === selectedTab) return;
    classification = tab === 'category' ? 'country' : undefined;
    level = classification || tab;
    regionPath = [];
    typeFilter = state = 'all';
    businessAreaFilter = '';
    query = '';
    placeLimit = PAGE;
    render();
    const next = tabButtons[index];
    if (event.detail === 0 || event.pointerType !== 'touch') next?.focus({ preventScroll: true });
    animateResults?.(
     body.querySelector('.places-list'),
     Math.sign(index - TAB_LEVELS.findIndex(([key]) => key === selectedTab)) * 10,
    );
   };
   button.onkeydown = (event) => {
    const destination = {
     ArrowLeft: (index + tabButtons.length - 1) % tabButtons.length,
     ArrowRight: (index + 1) % tabButtons.length,
     Home: 0,
     End: tabButtons.length - 1,
    }[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    tabButtons[destination]?.click();
   };
  });
  const category = body.querySelector('.places-category');
  if (category) {
   const resetCategory = (root) => {
    classification = level = root;
    regionPath = [];
    typeFilter = state = 'all';
    businessAreaFilter = '';
    placeLimit = PAGE;
    render();
   };
   category.onchange = () => {
    category.blur();
    resetCategory(category.value);
   };
   body.querySelector('.places-category-root').onclick = () => {
    resetCategory(classification);
    body.querySelector('.places-category-root')?.focus({ preventScroll: true });
   };
  }
  for (const button of body.querySelectorAll('[data-region-crumb]')) {
   button.onclick = () => {
    const index = Number(button.dataset.regionCrumb);
    regionPath = regionPath.slice(0, index + 1);
    level = nextRegionLevel(regionPath.at(-1));
    placeLimit = PAGE;
    render();
    body.querySelector('[data-region-crumb="' + index + '"]')?.focus({ preventScroll: true });
   };
  }
  bindResults(body, renderedGroups);
  bindScroller(body);
  if (top) body.querySelector('.places-scroll').scrollTop = top;
  onFiltersChanged?.();
 }

 function bindResults(root, groups) {
  root
   .querySelectorAll('[data-insight-open]')
   .forEach(
    (element) =>
     (element.onclick = () =>
      showPlace(element.dataset.insightOpen, { trigger: element, history: level === 'focus' })),
   );
  bindActions(root, groups);
 }

 function sortControl() {
  return (
   '<select id="insight-sort" aria-label="地点排序">' +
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

 function clearDetail() {
  if ($('place-detail-dialog').open) return;
  modalDetailName = null;
  detailPeriod = undefined;
  (detailTrigger?.isConnected ? detailTrigger : detailReturnFocus?.())?.focus({ preventScroll: true });
  detailTrigger = detailReturnFocus = undefined;
 }

 function showPlace(name, { trigger, period, returnFocus, history = false } = {}) {
  historySelected = history;
  eventLimit = EVENTS_PER_PAGE;
  detailPeriod = period;
  detailTrigger = trigger;
  detailReturnFocus = returnFocus;
  modalDetailName = name;
  renderDetail(name);
  const dialog = $('place-detail-dialog');
  if (!dialog.open) dialog.showModal();
 }

 return {
  render,
  needsRender: () => needsRender,
  invalidate,
  clearDetail,
  showPlace,
 };
}
