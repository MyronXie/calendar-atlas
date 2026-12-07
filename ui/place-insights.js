export function createPlaceInsights({
 $,
 E,
 entityIcon,
 emptyState,
 getSource,
 getPlaces,
 getAllPlaces,
 getBaseCoords,
 normalizePlace,
 pos,
 details,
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
 canEdit,
 isMobile,
}) {
 const PAGE = 25;
 const EVENTS_PER_PAGE = 10;
 let level = 'place';
 let state = 'all';
 let query = '';
 let sort = 'count';
 let dir = 'desc';
 let regionFilter = null;
 let detailName = null;
 let modalDetailName = null;
 let searchOpen = false;
 let placeLimit = PAGE;
 let eventLimit = EVENTS_PER_PAGE;
 let cachedRange = null;
 let cachedAll = null;

 const LEVELS = [
  ['country', '国家'],
  ['province', '省份'],
  ['city', '城市'],
  ['place', '地点'],
 ];
 const SORT_ORDER = ['count', 'name', 'first', 'last'];
 const SORT_LABELS = { count: '到访次数', name: '地点名称', first: '首次到访', last: '最近到访' };
 const STATE_ORDER = ['all', 'open', 'closed'];
 const STATE_LABELS = { all: '全部', open: '营业中', closed: '已停业' };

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

 function collect(all = false) {
  const cached = all ? cachedAll : cachedRange;
  if (cached) return cached;
  const counts = new Map(all ? getAllPlaces() : getPlaces());
  const rows = [];
  for (const [name, count] of counts) {
   const raw = getBaseCoords().get(normalizePlace(name)) || {};
   if (isExcluded && isExcluded(name, raw)) continue;
   const geo = pos(name) || {};
   const pick = (key) => raw[key] || geo[key] || '';
   rows.push({
    name,
    count,
    country: pick('country'),
    province: pick('province'),
    city: pick('city'),
    address: raw.address || '',
    type: raw.type || '',
    valid: raw.valid,
    lat: raw.lat || geo.lat,
    lon: raw.lon || geo.lon,
    precision: geo.precision || '',
    first: null,
    last: null,
   });
  }
  const byName = new Map(rows.map((row) => [normalizePlace(row.name), row]));
  for (const event of getSource()) {
   const date = event.startDate?.toJSDate();
   if (!date) continue;
   for (const name of details(event).places || []) {
    const row = byName.get(normalizePlace(name));
    if (!row) continue;
    if (!row.first || date < row.first) row.first = date;
    if (!row.last || date > row.last) row.last = date;
   }
  }
  if (all) cachedAll = rows;
  else cachedRange = rows;
  return rows;
 }

 function invalidate() {
  cachedRange = null;
  cachedAll = null;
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
  return true;
 }

 function match(text) {
  if (!query) return true;
  if (fuzzyMatch) return fuzzyMatch(text, query);
  return text.toLowerCase().includes(query);
 }

 function relatedEvents(name) {
  const key = normalizePlace(name);
  return getSource()
   .map((event, index) => ({ event, index }))
   .filter(({ event }) => (details(event).places || []).some((place) => normalizePlace(place) === key))
   .sort(({ event: a }, { event: b }) => (b.startDate?.toJSDate() || 0) - (a.startDate?.toJSDate() || 0));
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
     level = 'place';
     regionFilter = { key: button.dataset.insightRegionLevel, value: button.dataset.insightRegionDrill };
     detailName = null;
     placeLimit = PAGE;
     render();
     $('places-insights-body').querySelector('[data-insight-level="place"]')?.focus();
    }),
  );
  root
   .querySelectorAll('[data-insight-event]')
   .forEach((button) => (button.onclick = () => openEvent(Number(button.dataset.insightEvent))));
  root.querySelectorAll('[data-insight-more-events]').forEach(
   (button) =>
    (button.onclick = () => {
     const scroller = root.querySelector('.insight-scroll');
     const top = scroller?.scrollTop || 0;
     eventLimit += EVENTS_PER_PAGE;
     if ($('place-detail-dialog')?.open && modalDetailName) {
      renderDetail(collect(), modalDetailName, $('place-detail-body'), true);
     } else {
      render();
     }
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

 function renderDetail(rows, name, target = $('places-insights-body'), modal = false) {
  const allRows = collect(true);
  const row = allRows.find((item) => item.name === name) || {
   name,
   count: 0,
   address: '',
   valid: '',
   lat: '',
   lon: '',
  };
  const events = relatedEvents(name);
  const shown = events.slice(0, eventLimit);
  const eventsHtml = shown.length
   ? shown
      .map(
       ({ event, index }) =>
        '<button type="button" class="insight-event" data-insight-event="' +
        index +
        '"><time>' +
        E(formatFullDate(event.startDate?.toJSDate())) +
        '</time><span>' +
        E(event.summary || '') +
        '</span></button>',
      )
      .join('')
   : '<div class="empty">没有相关事件</div>';
  const coords =
   row.lat !== '' && row.lon !== '' && row.lat != null && row.lon != null
    ? String(row.lat) + ', ' + String(row.lon)
    : '';
  const countParts = [E(row.count + ' 次')];
  if (row.first)
   countParts.push(
    '<span class="insight-date">' +
     entityIcon('calendar-day', 'insight-date-icon') +
     E(formatFullDate(row.first)) +
     '</span>',
   );
  if (row.last)
   countParts.push(
    '<span class="insight-date">' +
     entityIcon('history', 'insight-date-icon') +
     E(formatFullDate(row.last)) +
     '</span>',
   );
  const counts = countParts.join(' · ');
  target.innerHTML =
   '<div class="insight-scroll"><h3 class="insight-detail-title">' +
   glyph(name, row.type) +
   E(name) +
   lockIcon(row) +
   '</h3>' +
   (row.address
    ? '<p class="insight-detail-line">' + entityIcon('place') + '<span>' + E(row.address) + '</span></p>'
    : '') +
   (coords
    ? '<p class="insight-detail-line">' +
      entityIcon('activity-compass') +
      '<span>' +
      E(coords) +
      '</span></p>'
    : '') +
   '<p class="insight-detail-line">' +
   counts +
   '</p>' +
   '<section class="insight-section"><div class="insight-events">' +
   eventsHtml +
   (events.length > eventLimit
    ? '<button type="button" class="insight-more" data-insight-more-events>加载更多事件（剩余 ' +
      (events.length - eventLimit) +
      '）</button>'
    : '') +
   '</div></section></div>';
  bindActions(target);
  if (!modal) bindScroller(target);
 }

 function renderRegionRows(groups, key) {
  return (
   groups
    .map((row) => {
     const parent = key === 'city' ? row.province : key === 'province' ? row.country : '';
     let title =
      '<span class="insight-region-title">' +
      (key === 'country' ? countryFlag?.(row.name) + ' ' : '') +
      '<b>' +
      E(row.name) +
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
      '</small></span></button><div class="insight-actions">' +
      iconButton('region-locate', row.name, 'target', '定位', key) +
      '</div></div>'
     );
    })
    .join('') || '<div class="empty">没有匹配区域</div>'
  );
 }

 function render() {
  const body = $('places-insights-body');
  const rows = collect();
  $('places-insights-title').textContent = '地点';
  if (detailName) {
   renderDetail(rows, detailName);
   return;
  }
  if (!rows.length) {
   body.innerHTML = emptyState({ icon: 'place', text: '还没有地点记录' });
   return;
  }
  const counts = {
   country: new Set(rows.map((row) => row.country).filter(Boolean)).size,
   province: new Set(rows.map((row) => row.province).filter(Boolean)).size,
   city: new Set(rows.map((row) => row.city).filter(Boolean)).size,
   place: rows.length,
  };
  const hasRegion = rows.some(
   (row) => row.country && row.country !== '中国' && row.country.startsWith('中国'),
  );
  const placeFilteredRows =
   level === 'place'
    ? rows
       .filter((row) => matchesState(row))
       .filter((row) => !regionFilter || row[regionFilter.key] === regionFilter.value)
       .filter((row) => match([row.name, row.country, row.province, row.city].join(' ')))
    : [];
  counts.place = level === 'place' ? placeFilteredRows.length : rows.length;
  const tabs = LEVELS.map(
   ([key, label]) =>
    '<button type="button" data-insight-level="' +
    key +
    '" aria-pressed="' +
    (level === key) +
    '"><span>' +
    (key === 'country' && hasRegion ? '国家/地区' : label) +
    '</span>' +
    (key === 'place' ? '<b class="insight-count">' + counts.place + '</b>' : '') +
    '</button>',
  ).join('');
  let content = '';
  if (level === 'place') {
   const visible = sortRows(
    rows
     .filter((row) => matchesState(row))
     .filter((row) => !regionFilter || row[regionFilter.key] === regionFilter.value)
     .filter((row) => match([row.name, row.country, row.province, row.city].join(' '))),
   );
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
      '</small></span></button><div class="insight-actions">' +
      (row.precision === 'exact' ? iconButton('locate', row.name, 'target', '定位') : '') +
      iconButton('filter', row.name, 'filter', '筛选') +
      (canEdit() ? iconButton('edit', row.name, 'edit', '编辑') : '') +
      '</div></div>',
    )
    .join('');
   if (visible.length > placeLimit)
    content +=
     '<button type="button" class="insight-more" data-insight-more-places>加载更多地点（剩余 ' +
     (visible.length - placeLimit) +
     '）</button>';
  } else {
   let groups = group(rows, level);
   if (query) groups = groups.filter((row) => match(row.name));
   content = renderRegionRows(groups, level);
  }
  const activeRegion =
   regionFilter && level === 'place'
    ? '<div class="insight-filterbar"><span class="insight-filter-current">' +
      entityIcon('filter') +
      E(regionFilter.value) +
      '(' +
      E(LEVELS.find(([key]) => key === regionFilter.key)?.[1] || '') +
      ')</span><button type="button" class="insight-clear-filter" data-insight-clear-region aria-label="清除筛选">' +
      entityIcon('dialog-close') +
      '</button></div>'
    : '';
  body.innerHTML =
   '<div class="insight-head"><div class="insight-topline"><div class="insight-levels" role="group" aria-label="地点层级">' +
   tabs +
   '</div></div><div class="insight-controls">' +
   (searchOpen
    ? '<input id="insight-search" type="search" aria-label="搜索当前层级" placeholder="搜索当前层级" value="' +
      E(query) +
      '">' +
      (level === 'place'
       ? '<div class="insight-sort-group"><button type="button" class="insight-sort-cycle" data-insight-sort-cycle>' +
         SORT_LABELS[sort] +
         '</button><button type="button" class="insight-sort-dir" data-insight-dir aria-label="切换正序/逆序">' +
         (dir === 'asc' ? '↑' : '↓') +
         '</button></div><button type="button" class="insight-state-cycle" data-insight-state-cycle aria-label="切换营业状态">' +
         STATE_LABELS[state] +
         '</button>'
       : '')
    : '') +
   '</div>' +
   activeRegion +
   '</div><div class="insight-scroll"><div class="insight-list">' +
   content +
   '</div></div>';
  const search = $('insight-search');
  if (search) {
   search.oninput = () => {
    query = search.value.trim().toLowerCase();
    placeLimit = PAGE;
    render();
    const next = $('insight-search');
    next.focus();
    next.setSelectionRange(next.value.length, next.value.length);
   };
  }
  body.querySelector('[data-insight-sort-cycle]')?.addEventListener('click', () => {
   sort = SORT_ORDER[(SORT_ORDER.indexOf(sort) + 1) % SORT_ORDER.length];
   render();
  });
  body.querySelector('[data-insight-state-cycle]')?.addEventListener('click', () => {
   state = STATE_ORDER[(STATE_ORDER.indexOf(state) + 1) % STATE_ORDER.length];
   placeLimit = PAGE;
   render();
  });
  body.querySelector('[data-insight-dir]')?.addEventListener('click', () => {
   dir = dir === 'asc' ? 'desc' : 'asc';
   render();
  });
  body.querySelectorAll('[data-insight-level]').forEach(
   (button) =>
    (button.onclick = () => {
     level = button.dataset.insightLevel;
     regionFilter = null;
     detailName = null;
     placeLimit = PAGE;
     render();
     body.querySelector('[data-insight-level="' + level + '"]')?.focus();
    }),
  );
  body.querySelectorAll('[data-insight-open]').forEach(
   (element) =>
    (element.onclick = () => {
     const name = element.dataset.insightOpen;
     eventLimit = EVENTS_PER_PAGE;
     modalDetailName = name;
     renderDetail(rows, name, $('place-detail-body'), true);
     $('place-detail-dialog').showModal();
    }),
  );
  body.querySelectorAll('[data-insight-clear-region]').forEach(
   (button) =>
    (button.onclick = () => {
     regionFilter = null;
     placeLimit = PAGE;
     render();
    }),
  );
  bindActions(body);
  bindScroller(body);
 }

 function toggleSearch() {
  searchOpen = !searchOpen;
  render();
  if (searchOpen) $('insight-search')?.focus();
 }

 function clearDetail() {
  detailName = null;
  modalDetailName = null;
 }

 return { render, invalidate, toggleSearch, clearDetail };
}
