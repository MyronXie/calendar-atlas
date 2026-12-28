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
 syncSearchClear,
 $,
 E,
 entityIcon,
 emptyState,
 getPlaces,
 getLibraryPlaces,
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
 let view = 'overview';
 let searchOpen = false;
 let state = 'all';
 let scope = 'current';
 let recordStateFilter = 'all';
 let typeFilter = 'all';
 let businessAreaFilter = '';
 let regionPath = [];
 let classification;
 let query = '';
 let queryText = '';
 let sortOrder = 'count-desc';
 let modalDetailName = null;
 let detailPeriod;
 let historySelected = false;
 let detailTrigger;
 let detailReturnFocus;
 let placeLimit = PAGE;
 let searchLimit = PAGE;
 let searchScroll = null;
 let eventLimit = EVENTS_PER_PAGE;
 const cachedRows = new Map();
 let needsRender = true;

 const CLASSIFICATIONS = {
  country: '国家',
  city: '所有城市',
  type: '地点类型',
  recordState: '记录状态',
  state: '营业状态',
  businessArea: '商圈',
 };
 const SORT_OPTIONS = [
  ['count', '到访次数', '多到少', '少到多'],
  ['name', '地点名称', '倒序', '正序'],
  ['first', '首次记录', '新到旧', '旧到新'],
  ['last', '最近记录', '新到旧', '旧到新'],
 ];
 const STATE_LABELS = { open: '营业中', closed: '已停业', unlocated: '未定位' };
 const RECORD_STATE_LABELS = {
  recorded: '有记录',
  history: '历史记录',
  filtered: '已过滤',
  none: '暂无记录',
 };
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
  // first/last 来自日历逐日记录（placeSummaries），不使用地点主库的 firstShown/lastShown。
  for (const [name, info] of places) rows.push(buildRow(name, info));
  cachedRows.set(places, rows);
  return rows;
 }

 function buildRow(name, info = {}) {
  const raw = getBaseCoords().get(normalizePlace(name)) || {};
  const geo = pos(name) || {};
  const pick = (key) => geo[key] || raw[key] || '';
  const businessArea = String(raw.business_area || '')
   .normalize('NFKC')
   .trim();
  return {
   name,
   excluded: isExcluded(name, raw),
   count: info.count,
   first: occurrenceDate(info.first),
   last: occurrenceDate(info.last),
   recordState: info.recordState,
   country: pick('country'),
   province: pick('province'),
   city: pick('city'),
   address: raw.address?.trim(),
   aliases: raw.aliases || '',
   labels: raw.labels || '',
   district: geo.district || '',
   provinceCode: geo.provinceCode,
   cityCode: geo.cityCode,
   districtCode: geo.districtCode,
   searchTerms: [name, raw.address, raw.aliases].filter(Boolean),
   type: raw.type || '',
   businessArea,
   valid: raw.valid,
   precision: geo.precision || '',
   located: geo.lat != null && geo.lon != null,
  };
 }

 function placeRowHtml(row, { attributes = '', nameOnly = false } = {}) {
  return (
   '<div class="places-item"><button type="button" class="places-main"' +
   (attributes ? ' ' + attributes : '') +
   '><span class="places-text"><b>' +
   glyph(row.name, row.type) +
   E(row.name) +
   lockIcon(row) +
   '</b>' +
   (nameOnly ? '' : placeMeta(row)) +
   '</span></button></div>'
  );
 }

 // Occurrence days are stored as UTC calendar dates, independent of the local timezone.
 function occurrenceDate(day) {
  if (day == null || day === '') return null;
  const date = new Date(day);
  if (Number.isNaN(date.getTime())) return null;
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

 // 范围切换只改变数据来源与分类，不触碰日历、地图和排行；同时收起下钻层级并重置分页，
 // 以免当前范围独有的“记录状态”分类残留在切换后的列表里。
 function applyScope(next) {
  const value = next === 'all' ? 'all' : 'current';
  if (value === scope) return;
  scope = value;
  placeLimit = PAGE;
  regionPath = [];
  recordStateFilter = 'all';
  if (scope !== 'all' && classification === 'recordState') {
   classification = undefined;
   level = 'place';
   view = 'overview';
  } else if (classification) {
   level = classification;
  }
  render();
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

 // 第二行：城市 · 次数 · 首次到访图标 + 两位年份日期 · 最近到访图标 + 两位年份日期。
 // 片段按当前排序键加粗；零记录（仅全部范围）显示记录状态而不是编造日期。
 function compactStamp(date) {
  if (!date) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return "'" + String(date.getFullYear()).slice(-2) + '/' + month + '/' + day;
 }

 function placeMeta(row) {
  const city = row.city || row.province || row.country || '';
  const count = row.count || 0;
  const sortKey = sortOrder.split('-')[0];
  const mark = (key) => (sortKey === key ? ' is-active' : '');
  const recordState = row.recordState || (count > 0 ? 'recorded' : 'none');
  const zeroLabel = RECORD_STATE_LABELS[recordState] || '暂无记录';
  const firstStamp = row.first ? compactStamp(row.first) : '';
  const lastStamp = row.last ? compactStamp(row.last) : '';
  const sameDate = Boolean(firstStamp && lastStamp && firstStamp === lastStamp);
  const icon = (kind) =>
   '<svg class="place-meta-icon" width="12" height="12" aria-hidden="true"><use href="#icon-' +
   kind +
   '"/></svg>';
  const sep = '<span class="place-meta-sep" aria-hidden="true">·</span>';
  const segments =
   count > 0
    ? [
       city ? '<span class="place-meta-city">' + E(city) + '</span>' : '',
       '<span class="place-meta-count' + mark('count') + '">' + count + ' 次</span>',
       sameDate
        ? '<span class="place-meta-date' +
          (sortKey === 'first' || sortKey === 'last' ? ' is-active' : '') +
          '">' +
          icon('calendar-day') +
          firstStamp +
          '</span>'
        : firstStamp
          ? '<span class="place-meta-date' +
            mark('first') +
            '">' +
            icon('calendar-day') +
            '首次 ' +
            firstStamp +
            '</span>'
          : '',
       !sameDate && lastStamp
        ? '<span class="place-meta-date' +
          mark('last') +
          '">' +
          icon('history') +
          '最近 ' +
          lastStamp +
          '</span>'
        : '',
      ]
    : [
       city ? '<span class="place-meta-city">' + E(city) + '</span>' : '',
       '<span class="place-meta-none">' + E(zeroLabel) + '</span>',
      ];
  const visible = segments.filter(Boolean).join(sep);
  const address = row.address ? joinedAddress(row, city) : '';
  const fullText = [
   city,
   count > 0 ? count + ' 次' : zeroLabel,
   firstStamp ? '首次 ' + formatFullDate(row.first) : '',
   lastStamp ? '最近 ' + formatFullDate(row.last) : '',
   address,
  ]
   .filter(Boolean)
   .join(' · ');
  return (
   '<small class="place-meta" title="' +
   E(fullText) +
   '"><span class="place-meta-line" aria-hidden="true">' +
   visible +
   '</span><span class="sr-only">' +
   E(fullText) +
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

 function bindActions(root, groups = new Map(), search = false) {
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
     if (key === 'type' || key === 'state' || key === 'businessArea' || key === 'recordState') {
      level = 'place';
      typeFilter = key === 'type' ? value : 'all';
      state = key === 'state' ? value : 'all';
      businessAreaFilter = key === 'businessArea' ? value : '';
      recordStateFilter = key === 'recordState' ? value : 'all';
     } else {
      const row = groups.get(value);
      const name = key === 'city' && classification === 'city' ? regionLabel(key, row, row.name) : row.name;
      const segment = { key, id: value, name };
      regionPath = [...regionPath, segment];
      level = nextRegionLevel(segment);
     }
     query = '';
     queryText = '';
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
     const target = $('place-detail-body');
     const list = target.querySelector('.places-events');
     const rows = target.querySelectorAll('.places-events .places-event');
     const anchorIndex = rows.length - 1;
     const anchorTop = rows[anchorIndex] ? rows[anchorIndex].getBoundingClientRect().top : null;
     const scrollTop = list ? list.scrollTop : 0;
     eventLimit += EVENTS_PER_PAGE;
     if (!$('place-detail-dialog')?.open || !modalDetailName) return;
     const muted = new Map();
     const mute = (el) => {
      if (!el?.style || muted.has(el)) return;
      muted.set(el, el.style.overflowAnchor);
      el.style.overflowAnchor = 'none';
     };
     const unmute = () => {
      for (const [el, value] of muted) el.style.overflowAnchor = value;
      muted.clear();
     };
     mute(scrollableAncestor(rows[anchorIndex] || list));
     renderDetail(modalDetailName);
     const settleScroll = () => {
      const next = $('place-detail-body').querySelector('.places-events');
      if (!next) return;
      mute(next);
      const anchor = $('place-detail-body').querySelectorAll('.places-events .places-event')[anchorIndex];
      const delta = anchor && anchorTop != null ? anchor.getBoundingClientRect().top - anchorTop : 0;
      if (Math.abs(delta) >= 0.5) next.scrollTop += delta;
      else if (anchorTop == null) next.scrollTop = scrollTop;
     };
     // Focus is only recovered when it was actually lost; delayed frames never re-focus.
     const wasLost = focusWasLost();
     settleScroll();
     if (wasLost) {
      const more = $('place-detail-body').querySelector('[data-insight-more-events]');
      const current = $('place-detail-body').querySelectorAll('.places-events .places-event');
      if (more && !more.hidden) more.focus?.({ preventScroll: true });
      else {
       const fresh = current[anchorIndex + 1];
       (fresh?.querySelector('[data-insight-event]') || fresh)?.focus?.({ preventScroll: true });
      }
     }
     if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
       settleScroll();
       requestAnimationFrame(() => {
        settleScroll();
        unmute();
       });
      });
     } else {
      unmute();
     }
    }),
  );
  const moreSelector = search ? '[data-insight-more-search]' : '[data-insight-more-places]';
  root.querySelectorAll(moreSelector).forEach(
   (button) =>
    (button.onclick = () => {
     const body = $('places-body');
     const rows = body.querySelectorAll('.places-list .places-item');
     const anchorIndex = rows.length - 1;
     const scroller = rows[anchorIndex] ? scrollableAncestor(rows[anchorIndex]) : null;
     const scrollStart = scroller ? scroller.scrollTop : window.scrollY;
     const muted = new Map();
     const mute = (el) => {
      if (!el?.style || muted.has(el)) return;
      muted.set(el, el.style.overflowAnchor);
      el.style.overflowAnchor = 'none';
     };
     const unmute = () => {
      for (const [el, value] of muted) el.style.overflowAnchor = value;
      muted.clear();
     };
     mute(scroller || document.documentElement);
     if (search) searchLimit += PAGE;
     else placeLimit += PAGE;
     render({ resultsOnly: search, preserveScroll: true });
     const settleScroll = () => {
      const anchor = $('places-body').querySelectorAll('.places-list .places-item')[anchorIndex];
      const host = scroller && scroller.isConnected ? scroller : anchor ? scrollableAncestor(anchor) : null;
      mute(host || document.documentElement);
      if (host) host.scrollTop = scrollStart;
      else window.scrollTo(0, scrollStart);
     };
     // Focus is only recovered when it was actually lost; delayed frames never re-focus.
     const wasLost = focusWasLost();
     settleScroll();
     if (wasLost) {
      const more = $('places-body').querySelector(moreSelector);
      const current = $('places-body').querySelectorAll('.places-list .places-item');
      if (more && !more.hidden) more.focus?.({ preventScroll: true });
      else {
       const fresh = current[anchorIndex + 1];
       (fresh?.querySelector('.places-main') || fresh)?.focus?.({ preventScroll: true });
      }
     }
     if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
       settleScroll();
       requestAnimationFrame(() => {
        settleScroll();
        unmute();
       });
      });
     } else {
      unmute();
     }
    }),
  );
 }

 // Nearest ancestor that really scrolls (the places pane, an inner .places-scroll,
 // the detail event list or the window), so pagination can restore the right one.
 function scrollableAncestor(el) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
   const style = getComputedStyle(node);
   if (node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(style.overflowY)) return node;
  }
  return null;
 }

 // True only when nothing meaningful still holds focus (e.g. the old "加载更多" node
 // was replaced), so pagination restores focus without ever stealing it.
 function focusWasLost() {
  const active = document.activeElement;
  return !active || active === document.body || active === document.documentElement || !active.isConnected;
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
   : '当前';
  const switcher = same
   ? ''
   : '<div class="visit-scope" role="group" aria-label="到访范围">' +
     [
      [scopeLabel, local],
      ['全部', all],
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
  const coords =
   lat != null && lon != null && String(lat).trim() && String(lon).trim()
    ? String(lat).trim() + ', ' + String(lon).trim()
    : '';
  const typeText = placeTypes?.[row.type] || '地点';
  const metadata = [
   ['类型', typeText],
   ['地址', row.address || (geo?.precision === 'exact' ? '—' : '')],
   ['坐标', geo?.precision === 'exact' ? coords : ''],
   ['状态', isClosed(row.valid) ? '已停业' : ''],
   ['商圈', String(row.business_area || '').trim()],
  ];
  const first = history ? formatFullDate(occurrenceDate(history.first)) : '';
  const last = history ? formatFullDate(occurrenceDate(history.last)) : '';
  const rangeText = first && last ? (first === last ? first : first + '~' + last) : first || last;
  const counts = E('到访 ' + (history?.count || 0) + ' 次' + (rangeText ? ' · ' + rangeText : ''));
  const summary =
   '<div class="places-detail-summary">' +
   '<div class="places-detail-counts">' +
   (same ? counts : E(rangeText.replace('~', ' 至 '))) +
   '</div>' +
   switcher +
   '</div>';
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
   summary +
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
         : key === 'recordState'
           ? RECORD_STATE_LABELS[row.name]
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
      (key === 'state' || key === 'recordState' || !row.id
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

 // 四个标题工具按钮只改自身属性或内部 span 文本，图标由 HTML 提供。范围按钮 aria-pressed
 // 表示「全部范围」，视图按钮 aria-pressed 表示「聚焦（旧分类）」，搜索按钮 aria-expanded 表示
 // 独立搜索框是否展开。
 function setButtonLabel(button, text) {
  if (!button) return;
  const span = button.querySelector('span');
  if (span) span.textContent = text;
  else button.textContent = text;
 }

 // 范围与视图按钮在两种状态间切换各自的线绘图标：只改 <use href> 与 aria，不动布局。
 function setButtonIcon(button, icon) {
  const use = button?.querySelector('use');
  if (!use) return;
  const href = '#icon-' + icon;
  if (use.getAttribute('href') === href) return;
  use.setAttribute('href', href);
  if (use.hasAttribute('xlink:href')) use.setAttribute('xlink:href', href);
 }

 function updateScopeButton() {
  const button = $('places-scope');
  if (!button) return;
  const isAllScope = scope === 'all';
  const desc = '地点范围：' + (isAllScope ? '全部范围' : '当前范围');
  setButtonLabel(button, isAllScope ? '全部' : '当前');
  setButtonIcon(button, isAllScope ? 'expand' : 'target');
  button.setAttribute('aria-pressed', String(isAllScope));
  button.setAttribute('aria-label', desc);
  button.title = desc;
  button.onclick = () => applyScope(isAllScope ? 'current' : 'all');
 }

 function updateViewButton() {
  const button = $('places-view');
  if (!button) return;
  const focused = view === 'focus';
  const desc = '地点视图：' + (focused ? '聚焦' : '总览');
  setButtonLabel(button, focused ? '聚焦' : '总览');
  setButtonIcon(button, focused ? 'activity-compass' : 'eye');
  button.setAttribute('aria-pressed', String(focused));
  button.setAttribute('aria-label', desc);
  button.title = desc;
  button.onclick = () => setView(focused ? 'overview' : 'focus');
 }

 function updateSearchButton() {
  const button = $('places-search');
  if (!button) return;
  button.setAttribute('aria-expanded', String(searchOpen));
  const desc = searchOpen ? '关闭地点搜索' : '搜索地点';
  button.setAttribute('aria-label', desc);
  button.title = desc;
  button.onclick = () => setSearchOpen(!searchOpen);
 }

 // 总览显示地点明细，聚焦进入原分类；两者都在各自范围内保留分页与下钻。
 function setView(next) {
  const value = next === 'focus' ? 'focus' : 'overview';
  if (value === view) return;
  view = value;
  if (!searchOpen) {
   query = '';
   queryText = '';
  }
  placeLimit = PAGE;
  regionPath = [];
  typeFilter = 'all';
  state = 'all';
  businessAreaFilter = '';
  recordStateFilter = 'all';
  if (view === 'focus') {
   classification = classification || 'country';
   level = classification;
  } else {
   classification = undefined;
   level = 'place';
  }
  render();
  animateResults?.($('places-body')?.querySelector('.places-list'), value === 'focus' ? 10 : -10);
 }

 // 搜索独立于范围与分类：展开只在原列表上方插入搜索栏，命中直接复用唯一的 .places-list
 // 展示，不重建原视图状态；关闭时清空关键词并回到原视图的下钻、排序、分页与滚动。
 function setSearchOpen(next) {
  const value = Boolean(next);
  if (value === searchOpen) return;
  const hadQuery = Boolean(query);
  searchOpen = value;
  if (searchOpen) searchLimit = PAGE;
  else {
   query = '';
   queryText = '';
  }
  updateSearchButton();
  const body = $('places-body');
  if (!body?.querySelector('.places-search-slot')) render();
  else if (!searchOpen && hadQuery) render({ resultsOnly: true });
  else syncSearchUI();
  if (!searchOpen && hadQuery) restoreSearchScroll();
  if (searchOpen) $('insight-search')?.focus?.({ preventScroll: true });
  else $('places-search')?.focus?.({ preventScroll: true });
 }

 function searchBarHtml() {
  return (
   '<div class="places-search-bar">' +
   '<input id="insight-search" type="search" aria-label="搜索地点" placeholder="搜索名称、地址或别名" value="' +
   E(queryText) +
   '" autocomplete="off">' +
   '<button type="button" id="insight-search-clear" class="round-control places-search-clear" aria-label="清空搜索" title="清空搜索">' +
   entityIcon('dialog-close') +
   '</button>' +
   '</div>'
  );
 }

 // 与搜索框提示中的名称、地址、别名保持一致。
 function searchFields(row) {
  return [
   { label: '名称', value: row.name },
   { label: '别名', value: row.aliases },
   { label: '地址', value: row.address },
  ].filter((field) => field.value);
 }

 // 只标记真正命中的片段（不会把整个主名一起标）；中文在 NFKC 下长度不变，按原文不区分大小写匹配。
 function highlightFragment(text, needle) {
  const raw = String(text ?? '');
  if (!needle) return E(raw);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let pattern;
  try {
   pattern = new RegExp(escaped, 'gi');
  } catch {
   return E(raw);
  }
  let out = '';
  let last = 0;
  let hit = false;
  let found;
  while ((found = pattern.exec(raw))) {
   if (!found[0].length) {
    pattern.lastIndex += 1;
    continue;
   }
   hit = true;
   out += E(raw.slice(last, found.index)) + '<mark class="place-search-hit">' + E(found[0]) + '</mark>';
   last = found.index + found[0].length;
  }
  return hit ? out + E(raw.slice(last)) : E(raw);
 }

 function searchResultItem(row) {
  const fields = searchFields(row)
   .filter((field) => field.label !== '名称' && match(field.value))
   .map(
    (field) =>
     '<small class="place-search-field"><span class="place-search-field-label">' +
     E(field.label) +
     '：</span>' +
     highlightFragment(field.value, query) +
     '</small>',
   )
   .join('');
  return (
   '<div class="places-item"><button type="button" class="places-main" data-insight-open="' +
   E(row.name) +
   '"><span class="places-text"><b>' +
   glyph(row.name, row.type) +
   highlightFragment(row.name, query) +
   lockIcon(row) +
   '</b>' +
   placeMeta(row) +
   fields +
   '</span></button>' +
   iconButton('filter', row.name, 'filter', '筛选地点') +
   '</div>'
  );
 }

 // 跨全库搜索直接复用唯一的 .places-list 展示命中；空词时由 render 显示原总览／聚焦。
 function searchListHtml() {
  const library = collect(getLibraryPlaces?.() ?? new Map());
  const matched = library.filter((row) => !row.excluded && row.searchTerms.some(match));
  if (!matched.length) {
   const hidden =
    library.some((row) => row.excluded && row.searchTerms.some(match)) || hasExcludedMatch?.(match);
   return emptyState({
    icon: 'place',
    text: hidden ? '匹配的地点已被排除规则隐藏' : '没有符合搜索词的地点',
    role: 'status',
   });
  }
  const visible = sortRows(matched).slice(0, searchLimit);
  return (
   '<div class="place-search-scope" role="status">全部地点库 · ' +
   matched.length +
   ' 个地点</div>' +
   visible.map(searchResultItem).join('') +
   (matched.length > searchLimit
    ? '<button type="button" class="places-more" data-insight-more-search>加载更多搜索结果（剩余 ' +
      (matched.length - searchLimit) +
      '）</button>'
    : '')
  );
 }

 // 进入搜索前记住原列表的滚动位置，清空或关闭搜索后回到原视图的滚动位置。
 function captureSearchScroll() {
  const scroller = $('places-body')?.querySelector('.places-scroll');
  if (scroller) searchScroll = scroller.scrollTop;
 }
 function restoreSearchScroll() {
  const scroller = $('places-body')?.querySelector('.places-scroll');
  if (scroller && searchScroll != null) scroller.scrollTop = searchScroll;
  searchScroll = null;
 }

 function attachSearchInput() {
  const input = $('insight-search');
  if (!input) return;
  const update = () => {
   const hadQuery = Boolean(query);
   syncSearchClear(input, clear);
   queryText = input.value;
   query = queryText.normalize('NFKC').trim().toLowerCase();
   searchLimit = PAGE;
   if (!hadQuery && query) captureSearchScroll();
   render({ resultsOnly: true });
   if (hadQuery && !query) restoreSearchScroll();
  };
  input.addEventListener('input', (event) => {
   if (!event.isComposing) update();
  });
  input.addEventListener('compositionend', update);
  input.addEventListener('keydown', (event) => {
   if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    setSearchOpen(false);
   }
  });
  const clear = $('insight-search-clear');
  if (clear)
   clear.onclick = () => {
    const hadQuery = Boolean(query);
    input.value = '';
    syncSearchClear(input, clear);
    queryText = '';
    query = '';
    searchLimit = PAGE;
    render({ resultsOnly: true });
    if (hadQuery) restoreSearchScroll();
    input.focus({ preventScroll: true });
   };
 }

 // 仅管理原列表上方的搜索栏，不触碰 .places-scroll。
 function syncSearchUI() {
  const body = $('places-body');
  const slot = body?.querySelector('.places-search-slot');
  if (!slot) return;
  if (!searchOpen) {
   slot.innerHTML = '';
   slot.hidden = true;
   return;
  }
  slot.hidden = false;
  if (!slot.querySelector('.places-search-bar')) {
   slot.innerHTML = searchBarHtml();
   attachSearchInput();
  } else {
   // 重绘时保留用户输入的原文；正在输入（含中文组合）时以输入框自身为准，避免打断。
   const existing = slot.querySelector('#insight-search');
   if (existing && document.activeElement !== existing && existing.value !== queryText)
    existing.value = queryText;
  }
  syncSearchClear($('insight-search'), $('insight-search-clear'));
 }

 // 分组列表只允许按名称/次数排序，实际使用分组聚合后的次数；具体地点沿用完整排序。
 function sortGroups(groups) {
  const [sort, dir] = sortOrder.split('-');
  const label = (row) =>
   STATE_LABELS[row.name] || RECORD_STATE_LABELS[row.name] || TYPE_LABELS[row.name] || row.name;
  const list = [...groups];
  list.sort((a, b) =>
   sort === 'name' ? String(label(a)).localeCompare(String(label(b)), 'zh-CN') : a.count - b.count,
  );
  return dir === 'asc' ? list : list.reverse();
 }

 function render({ resultsOnly = false, preserveScroll = false } = {}) {
  updateScopeButton();
  updateViewButton();
  updateSearchButton();
  const body = $('places-body');
  const top = preserveScroll ? (body.querySelector('.places-scroll')?.scrollTop ?? 0) : 0;
  const allScope = scope === 'all';
  const candidates = collect(allScope ? (getLibraryPlaces?.() ?? new Map()) : getPlaces());
  const rows = allScope ? candidates : candidates.filter((row) => !row.excluded);
  needsRender = false;

  const focusMode = view === 'focus';
  const pathRows = regionPath.reduce(
   (result, { key, id }) => result.filter((row) => matchesRegion(key, id, row)),
   rows,
  );
  const typeLabel =
   businessAreaFilter ||
   (recordStateFilter !== 'all' ? RECORD_STATE_LABELS[recordStateFilter] : '') ||
   STATE_LABELS[state] ||
   (typeFilter !== 'all' ? TYPE_LABELS[typeFilter] || typeFilter : '');
  const showGroups = focusMode && level !== 'place';
  if (showGroups) {
   const sortKey = sortOrder.split('-')[0];
   if (sortKey !== 'count' && sortKey !== 'name') sortOrder = 'count-desc';
  }
  const showPlaces = !showGroups;
  const totalPlaces = allScope ? rows.length : getTotalPlaces?.() || rows.length;
  $('places-count').innerHTML =
   !allScope && hasActiveFilters()
    ? '<span class="count-hit">' +
      rows.length +
      '</span> / <span class="count-total">' +
      totalPlaces +
      '</span> 个'
    : totalPlaces + ' 个';
  let content = '';
  let renderedGroups = new Map();
  if (showGroups) {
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
     : level === 'recordState'
       ? Object.keys(RECORD_STATE_LABELS).map((id) => {
          const places = rows.filter((row) => row.recordState === id);
          return {
           id,
           name: id,
           places: places.length,
           count: places.reduce((sum, row) => sum + row.count, 0),
          };
         })
       : group(pathRows, level);
   const ordered = sortGroups(groups);
   renderedGroups = new Map(ordered.map((row) => [row.id, row]));
   content = renderRegionRows(ordered, level);
  } else if (showPlaces) {
   const source = pathRows
    .filter((row) => matchesState(row))
    .filter((row) => typeFilter === 'all' || row.type === typeFilter)
    .filter((row) => !businessAreaFilter || row.businessArea === businessAreaFilter)
    .filter((row) => recordStateFilter === 'all' || row.recordState === recordStateFilter);
   const visible = sortRows(source);
   content = visible
    .slice(0, placeLimit)
    .map((row) => placeRowHtml(row, { attributes: 'data-insight-open="' + E(row.name) + '"' }))
    .join('');
   if (visible.length > placeLimit)
    content +=
     '<button type="button" class="places-more" data-insight-more-places>加载更多地点（剩余 ' +
     (visible.length - placeLimit) +
     '）</button>';
  }
  const breadcrumb =
   focusMode && classification
    ? '<div class="places-category-bar" aria-label="分类路径">' +
      '<span class="places-category-picker">' +
      entityIcon('chevron') +
      '<select class="places-category" aria-label="分类方式">' +
      Object.entries(CLASSIFICATIONS)
       .filter(([key]) => key !== 'recordState' || allScope)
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
  const empty = () =>
   emptyState({
    icon: 'place',
    text: isLoading?.() ? '正在读取地点资料…' : '没有匹配地点',
    role: 'status',
   });
  const list = body.querySelector('.places-list');
  const searchActive = Boolean(searchOpen && query);
  if (resultsOnly && list) {
   // Dictionary and boundary updates can replace a focused search row after pagination.
   const active = document.activeElement;
   const action =
    searchActive && preserveScroll && list.contains(active)
     ? ['data-insight-open', 'data-insight-filter', 'data-insight-more-search'].find((attr) =>
        active.hasAttribute(attr),
       )
     : null;
   list.innerHTML = searchActive ? searchListHtml() : content || empty();
   list.parentElement.scrollTop = top;
   bindResults(list, searchActive ? new Map() : renderedGroups, { search: searchActive });
   if (action && focusWasLost()) {
    const target = [...list.querySelectorAll('[' + action + ']')].find(
     (button) => button.getAttribute(action) === active.getAttribute(action),
    );
    target?.focus({ preventScroll: true });
   }
   syncSearchUI();
   onFiltersChanged?.();
   return;
  }
  const sortPicker = $('places-sort-picker');
  if (sortPicker) {
   sortPicker.querySelector('select')?.remove();
   sortPicker.insertAdjacentHTML('beforeend', sortControl(showGroups));
   sortPicker.classList.toggle('is-unavailable', !showPlaces && !showGroups);
  }
  const toolbarParts = [];
  if (breadcrumb) toolbarParts.push(breadcrumb);
  body.innerHTML =
   (toolbarParts.length ? '<div class="places-toolbar">' + toolbarParts.join('') + '</div>' : '') +
   '<div class="places-search-slot"></div>' +
   '<div class="places-scroll"><div class="places-list">' +
   (searchActive ? searchListHtml() : content || empty()) +
   '</div></div>';
  $('insight-sort')?.addEventListener('change', (event) => {
   sortOrder = event.target.value;
   render({ resultsOnly: true });
  });
  body.onkeydown = (event) => {
   if (event.key === 'Escape' && searchOpen) {
    event.preventDefault();
    setSearchOpen(false);
   }
  };
  const category = body.querySelector('.places-category');
  if (category) {
   const resetCategory = (root) => {
    classification = level = root;
    regionPath = [];
    typeFilter = state = 'all';
    recordStateFilter = 'all';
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
  // 只绑定原列表，避免搜索面板的结果按钮被默认列表逻辑重复绑定或覆盖。
  bindResults(body.querySelector('.places-list') || body, searchActive ? new Map() : renderedGroups, {
   search: searchActive,
  });
  bindScroller(body);
  if (top) body.querySelector('.places-scroll').scrollTop = top;
  syncSearchUI();
  onFiltersChanged?.();
 }

 function bindResults(root, groups, { search = false } = {}) {
  root
   .querySelectorAll('[data-insight-open]')
   .forEach(
    (element) =>
     (element.onclick = () =>
      showPlace(element.dataset.insightOpen, { trigger: element, history: scope === 'all' || search })),
   );
  bindActions(root, groups, search);
 }

 function sortControl(groupsOnly = false) {
  const options = groupsOnly
   ? SORT_OPTIONS.filter(([key]) => key === 'count' || key === 'name')
   : SORT_OPTIONS;
  return (
   '<select id="insight-sort" aria-label="地点排序">' +
   options
    .map(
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
    )
    .join('') +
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
  if (dialog.open) dialog.close();
  dialog.showModal();
 }

 return {
  render,
  needsRender: () => needsRender,
  invalidate,
  clearDetail,
  showPlace,
  placeRow: buildRow,
  placeRowHtml,
 };
}
