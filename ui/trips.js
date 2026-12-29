// Trip dialog: day list, trip map, share/PNG export. Extracted from app.js.
// Owns trip-local state; shared app helpers are injected via createTrips(deps).
import { STORAGE_KEYS } from './state.js';
import { tripDayLabel, tripTabLabel, tripDayColor, tripDayBadge, tripDayKey } from './trip-format.js';
import {
 tripDetails,
 tripDates,
 tripDateRange,
 tripPlace,
 tripSelectLabel,
 tripShareFilename,
 isTrip,
} from '../lib/travel.js';

const tripExportSize = 420;

export function createTrips(deps) {
 const {
  $,
  E,
  entityIcon,
  basemapOptions,
  basemaps,
  store,
  L,
  pos,
  validCoord,
  showMapHint,
  toast,
  openPlace,
  openPartner,
  onDialogOpen,
  onDialogClose,
  isMapTouch,
  stopVisitEvent,
  createMapLayerMenu,
  setupSlidingTabs,
  ensureTimeline,
  loadChina,
  eventKey,
  rememberFootprintPosition,
  restoreFootprintPosition,
  openReportPreview,
  prepareReportPreview,
  getPalette,
  getTimelineEvents,
 } = deps;
 let tripEvents = [],
  tripMap,
  tripMarkers,
  tripRoutes,
  tripLayerControl,
  tripShareData,
  tripTileLayer;
 const tripHiddenPlaces = new Map();
 let tripExportView;
 let tripLinesEnabled = true;
 let tripView;

 function tripProviderKey() {
  const stored = store.get(STORAGE_KEYS.tripProvider);
  return Object.hasOwn(basemaps, stored) ? stored : 'osm';
 }
 function setTripProvider(key) {
  if (!Object.hasOwn(basemaps, key)) key = 'osm';
  store.set(STORAGE_KEYS.tripProvider, key);
  if (!tripMap) return;
  if (tripTileLayer) tripMap.removeLayer(tripTileLayer);
  const { url, options } = basemaps[key];
  tripTileLayer = L.tileLayer(url, { maxZoom: 18, ...options }).addTo(tripMap);
 }
 function updateTripLines() {
  if (!tripRoutes) return;
  if (tripLinesEnabled) tripRoutes.addTo(tripMap);
  else tripMap.removeLayer(tripRoutes);
 }
 function fitTripMap(map, points, padding, maxZoom) {
  map.invalidateSize({ pan: false, animate: false });
  map.fitBounds(
   points.map((point) => point.coord),
   { padding: [padding, padding], maxZoom, animate: false },
  );
 }
 const tripResize =
  typeof ResizeObserver === 'function'
   ? new ResizeObserver(() => {
      tripMap?.invalidateSize({ pan: false, animate: false });
     })
   : null;
 function addTripRoutes(lines, layer) {
  for (const { route, color } of lines) {
   L.polyline(route, {
    color,
    weight: 3,
    opacity: 0.82,
    dashArray: '7 5',
    className: 'trip-route-line',
    interactive: false,
   }).addTo(layer);
  }
 }
 function addTripPins(points, layer) {
  for (const { coord, badges, labels } of points) {
   const html = [...badges]
    .map(
     ([number, color]) =>
      '<span class="trip-pin-badge" style="background:' + color + '">' + number + '</span>',
    )
    .join('');
   const width = badges.size * 22 + (badges.size - 1) * 2;
   const names = [...labels];
   const icon = L.divIcon({
    className: 'trip-pin',
    html,
    iconSize: [width, 22],
    iconAnchor: [width / 2, 11],
   });
   const marker = L.marker(coord, { icon, title: names.join('、') });
   const hint = $('trip-point-hint'),
    container = $('trip-map');
   const show = (event) => {
    if (event.originalEvent) showMapHint(hint, container, event.originalEvent, names.join('\n'));
   };
   marker.on('mouseover mousemove', (event) => {
    if (!isMapTouch(event.originalEvent)) show(event);
   });
   marker.on('mouseout', () => {
    hint.hidden = true;
   });
   marker.on('click', (event) => {
    stopVisitEvent(event.originalEvent);
    show(event);
   });
   marker.addTo(layer);
  }
 }
 function renderTripDays(days, overview, hiddenByDay, single = false) {
  const list = $('trip-locations');
  const groups = days.map((day) => {
   const hiddenSet = hiddenByDay.get(tripDayKey(day));
   return {
    day,
    label: tripDayLabel(day, single),
    color: tripDayColor(day),
    locations: day.places.map((name) => {
     const position = pos(name);
     return {
      name,
      position,
      located: position?.precision === 'exact' && validCoord(position),
      hidden: Boolean(hiddenSet && hiddenSet.has(name)),
     };
    }),
   };
  });
  list.innerHTML = groups
   .map(({ day, label, color, locations }) => {
    const stops = locations
     .map(
      ({ name, located, hidden }) =>
       '<li class="trip-stop"><button class="detail-text-action" type="button" data-trip-open="' +
       E(name) +
       '" aria-haspopup="dialog" aria-controls="place-detail-dialog" aria-label="' +
       E(name + '，查看地点详情') +
       '" title="' +
       E(name + '，查看地点详情') +
       '">' +
       E(name) +
       '</button>' +
       (located
        ? '<button type="button" class="trip-place-toggle round-control" data-trip-place="' +
          E(name) +
          '" data-trip-day="' +
          E(tripDayKey(day)) +
          '" aria-pressed="' +
          !hidden +
          '" aria-label="' +
          E(name) +
          ' 在地图和分享图中显示" title="切换地图和分享图显示">' +
          entityIcon(hidden ? 'eye-off' : 'eye') +
          '</button>'
        : '<small title="地点缺少坐标，暂时无法在地图上显示">缺坐标</small>') +
       '</li>',
     )
     .join('');
    return (
     '<details class="trip-group" open><summary><span class="trip-group-label"><i style="background:' +
     color +
     '" aria-hidden="true"></i>' +
     E(label) +
     '</span>' +
     (locations.length ? '<small class="trip-group-count">' + locations.length + '个地点</small>' : '') +
     '</summary>' +
     (stops ? '<ol>' + stops + '</ol>' : '<p>暂无地点记录。</p>') +
     '</details>'
    );
   })
   .join('');
  list.scrollTop = 0;
  list.onclick = (event) => {
   const stop = event.target.closest('[data-trip-open]');
   if (stop) {
    const name = stop.dataset.tripOpen;
    const loc = groups
     .flatMap((group) => group.locations)
     .find((item) => item.name === name && item.located && !item.hidden);
    if (loc && tripMap) tripMap.panTo?.([loc.position.lat, loc.position.lon], { animate: false });
    openPlace?.(name, stop);
    return;
   }
   const button = event.target.closest('[data-trip-place]');
   if (!button) return;
   const { tripPlace: name, tripDay: dayKey } = button.dataset;
   let set = hiddenByDay.get(dayKey);
   if (!set) {
    set = new Set();
    hiddenByDay.set(dayKey, set);
   }
   const hidden = !set.has(name);
   const apply = (hidden) => {
    if (hidden) set.add(name);
    else set.delete(name);
    const group = groups.find((item) => tripDayKey(item.day) === dayKey);
    const location = group?.locations.find((item) => item.name === name);
    if (location) location.hidden = hidden;
    for (const control of list.querySelectorAll('[data-trip-place]')) {
     if (control.dataset.tripPlace === name && control.dataset.tripDay === dayKey) {
      control.setAttribute('aria-pressed', String(!hidden));
      control.innerHTML = entityIcon(hidden ? 'eye-off' : 'eye');
     }
    }
    renderTripMap(groups, overview, false);
   };
   apply(hidden);
   if (hidden)
    toast?.show('已从地图和分享图隐藏', {
     undo: () => {
      if (button.isConnected) apply(false);
     },
    });
  };
  renderTripMap(groups, overview, true);
 }
 function renderTripMap(groups, overview, refit) {
  const canvas = $('trip-map');
  $('trip-point-hint').hidden = true;
  tripMarkers?.clearLayers();
  tripRoutes?.clearLayers();
  const pointsByCoordinate = new Map(),
   lines = [];
  for (const { day, color, locations } of groups) {
   const route = [];
   for (const [index, { name, position, located, hidden }] of locations.entries()) {
    if (located && !hidden) {
     const coord = [position.lat, position.lon],
      key = coord.join(',');
     const number = overview ? (day.number ?? '?') : index + 1;
     if (!pointsByCoordinate.has(key))
      pointsByCoordinate.set(key, { coord, badges: new Map(), labels: new Set() });
     const point = pointsByCoordinate.get(key);
     point.badges.set(number, color);
     point.labels.add(overview ? tripDayBadge(day.number) + ' ' + name : name);
     route.push(coord);
    }
   }
   if (day.number !== null && route.length > 1) lines.push({ route, color, number: day.number });
  }
  const points = [...pointsByCoordinate.values()];
  const shareGroups = groups.map((group) => ({
   ...group,
   locations: group.locations.flatMap((location, index) =>
    location.hidden ? [] : [{ ...location, number: index + 1 }],
   ),
  }));
  const hiddenCount = groups.reduce(
   (sum, group) => sum + group.locations.filter((item) => item.hidden).length,
   0,
  );
  tripShareData = { groups: shareGroups, points, lines, overview, hiddenCount };
  updateTripShareControls();
  const hasLocations = groups.some((group) => group.locations.length);
  const hasLocatedStops = groups.some((group) => group.locations.some((location) => location.located));
  canvas.hidden = !points.length;
  $('trip-status').textContent = !hasLocations
   ? '暂无地点记录。'
   : points.length
     ? ''
     : hasLocatedStops
       ? '当前没有显示在地图上的地点。'
       : '地点缺少坐标，暂时无法在地图上显示。';
  if (!points.length) return;
  const initialize = !tripMap;
  if (initialize) {
   tripMap = L.map('trip-map', {
    zoomAnimation: false,
    fadeAnimation: false,
    scrollWheelZoom: false,
   }).setView(points[0].coord, 14);
   tripMap.on('click dragstart zoomstart', () => {
    $('trip-point-hint').hidden = true;
   });
   tripResize?.observe(canvas);
   tripRoutes = L.layerGroup();
   tripMarkers = L.layerGroup().addTo(tripMap);
   const layerMenu = L.control({ position: 'topright' });
   layerMenu.onAdd = () => {
    tripLayerControl = createMapLayerMenu(
     'trip-layer-control',
     [['routes', '连线']],
     () => tripLinesEnabled,
     (_, checked) => {
      tripLinesEnabled = checked;
     },
     updateTripLines,
    );
    const basemap = document.createElement('div');
    basemap.className = 'map-basemap-control';
    basemap.innerHTML =
     '<label for="trip-provider">底图</label><select id="trip-provider">' + basemapOptions + '</select>';
    const select = basemap.querySelector('select');
    select.value = tripProviderKey();
    select.onchange = () => setTripProvider(select.value);
    tripLayerControl.append(basemap);
    return tripLayerControl;
   };
   layerMenu.addTo(tripMap);
  }
  tripLayerControl.hidden = false;
  const routeOption = tripLayerControl.querySelector('[name="routes"]');
  if (routeOption) routeOption.disabled = !lines.length;
  addTripRoutes(lines, tripRoutes);
  updateTripLines();
  addTripPins(points, tripMarkers);
  if (initialize || refit) fitTripMap(tripMap, points, 24, 15);
  if (initialize) {
   setTripProvider(tripProviderKey());
  }
 }
 function renderTrip(event, previousView) {
  const title = $('trip-title'),
   summary = $('trip-summary'),
   tabs = $('trip-day-tabs');
  const nav = $('trip-day-nav');
  const index = $('trip-choice').selectedIndex;
  $('trip-prev').disabled = !event || index >= tripEvents.length - 1;
  $('trip-next').disabled = !event || index <= 0;
  $('trip-share').hidden = !event;
  title.textContent = event?.title || '旅游行程';
  $('trip-choice-title').textContent = event?.title || '行程';
  if (!event) {
   nav.hidden = true;
   summary.innerHTML = '';
   summary.hidden = true;
   tabs.innerHTML = '';
   renderTripDays([], true, new Map(), false);
   $('trip-status').textContent = '日历里没有识别到「××之旅」事件。';
   return;
  }
  const { start, end, days } = tripDetails(event);
  const key = eventKey(event);
  const overview = start !== end;
  const single = !overview;
  const dayIndex = overview ? days.findIndex((day) => tripDayKey(day) === previousView?.day) : -1;
  tripView = { key, day: dayIndex < 0 ? null : tripDayKey(days[dayIndex]) };
  if (!tripHiddenPlaces.has(key)) tripHiddenPlaces.set(key, new Map());
  const hiddenByDay = tripHiddenPlaces.get(key);
  summary.innerHTML =
   (overview ? '<span>' + E(tripDateRange(start, end)) + '</span>' : '') +
   (event.partners.length
    ? '<span class="trip-partners" aria-label="' +
      E('同伴：' + event.partners.join('、')) +
      '">' +
      entityIcon('person') +
      event.partners
       .map(
        (name) =>
         '<button type="button" class="detail-text-action trip-partner" data-trip-partner="' +
         E(name) +
         '" aria-haspopup="dialog" aria-controls="partner-detail-dialog" aria-label="' +
         E(name + '，查看同伴详情') +
         '" title="' +
         E(name + '，查看同伴详情') +
         '">' +
         E(name) +
         '</button>',
       )
       .join(' ') +
      '</span>'
    : '');
  summary.hidden = !summary.innerHTML;
  summary
   .querySelectorAll('[data-trip-partner]')
   .forEach((button) => (button.onclick = () => openPartner?.(button.dataset.tripPartner, button)));
  nav.hidden = !overview;
  tabs.classList.toggle('is-dense', days.length > 3);
  tabs.innerHTML = overview
   ? '<button type="button" data-trip-day="-1"' +
     (dayIndex < 0 ? ' class="active"' : '') +
     '>总览</button>' +
     days
      .map(
       (day, i) =>
        '<button type="button" data-trip-day="' +
        i +
        '"' +
        (i === dayIndex ? ' class="active"' : '') +
        ' aria-label="' +
        E(tripDayLabel(day, single)) +
        '">' +
        tripTabLabel(day) +
        '</button>',
      )
      .join('')
   : '';
  setupSlidingTabs(tabs.querySelectorAll('[data-trip-day]'), (button) => {
   const index = Number(button.dataset.tripDay);
   tripView.day = index === -1 ? null : tripDayKey(days[index]);
   renderTripDays(index === -1 ? days : [days[index]], index === -1, hiddenByDay, single);
   button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
   return $('trip-locations');
  });
  renderTripDays(dayIndex < 0 ? days : [days[dayIndex]], overview && dayIndex < 0, hiddenByDay, single);
  nav.scrollLeft = previousView?.dateScroll ?? 0;
  $('trip-locations').scrollTop = previousView?.listScroll ?? 0;
 }
 function clearTripExportMap() {
  tripExportView?.map.remove();
  tripExportView = null;
 }
 function prepareTripExportMap(data) {
  if (tripExportView?.data === data) return tripExportView;
  clearTripExportMap();
  const element = $('trip-export-map');
  element.style.width = element.style.height = tripExportSize + 'px';
  const map = L.map(element, {
   zoomAnimation: false,
   fadeAnimation: false,
   zoomControl: false,
   attributionControl: false,
   boxZoom: false,
   scrollWheelZoom: false,
   doubleClickZoom: false,
   dragging: false,
   touchZoom: false,
   keyboard: false,
   zoomSnap: 0.25,
  });
  const { url, options, exportCredit } = basemaps[tripProviderKey()];
  const view = { map, data, credit: exportCredit };
  tripExportView = view;
  fitTripMap(map, data.points, 28, 15);
  view.tiles = L.tileLayer(url, { maxZoom: 18, ...options, crossOrigin: true }).addTo(map);
  return view;
 }
 async function updateTripShareControls() {
  const data = tripShareData,
   event = tripEvents[Number($('trip-choice').value)];
  if (!$('report-preview-dialog').open || $('trip-share-options').hidden || !data || !event) return;
  const { groups, points, lines, overview } = data;
  const mapOption = $('trip-share-map'),
   lineOption = $('trip-share-lines');
  const showPlaces = $('trip-share-places').checked;
  mapOption.disabled = !showPlaces || !points.length;
  const showMap = !mapOption.disabled && mapOption.checked;
  lineOption.disabled = !showMap || !lines.length;
  const routes = !lineOption.disabled && lineOption.checked ? lines : [];
  const partners = $('trip-share-people').checked ? event.partners : [];
  await prepareReportPreview(
   async (current, layout) => {
    if (!showMap) clearTripExportMap();
    const view = showMap ? prepareTripExportMap(data) : null;
    const { drawTripShare, captureTripMap } = await import('../lib/trip-share.js');
    if (!current()) return;
    if (view) view.capture ??= captureTripMap(view.map, view.tiles, view.credit);
    const mapImage = view ? await view.capture : null;
    if (!current()) return;
    const { start, end } = tripDates(event);
    const dates = overview ? tripDateRange(start, end) : groups[0]?.day.label;
    const { dark: deep, muted, soft, accent } = getPalette();
    const title = tripPlace(event);
    const canvas = drawTripShare(
     {
      title,
      dates,
      partners,
      groups,
      points,
      lines: routes,
      overview,
      showPlaces,
      showMap,
      palette: { deep, muted, soft, accent },
      mapImage,
     },
     layout,
    );
    const selected = overview ? start : groups[0]?.day.label || start;
    const filename = tripShareFilename(title, selected, overview ? end : selected);
    return {
     canvas,
     filename: filename + (layout === 'card' ? '-分享卡' : ''),
     label: title + '行程分享图',
     notice:
      (data.hiddenCount ? '已隐藏' + data.hiddenCount + '站。' : '') +
      (showMap && !mapImage ? '底图暂不可用，已保留点位。' : ''),
    };
   },
   () => {
    clearTripExportMap();
    return showMap
     ? '未能生成带地图的预览。可取消「地图」后重新生成。'
     : '未能生成预览。请关闭导出预览，再从行程重新打开。';
   },
  );
 }
 let tripOpenRequest = 0;
 async function openTrips(selected, { resume = false } = {}) {
  const request = ++tripOpenRequest;
  ensureTimeline();
  tripEvents = getTimelineEvents().filter(isTrip);
  const previousView = resume && !selected ? tripView : null;
  let index = selected
   ? tripEvents.findIndex((event) => event.uid === selected.uid && +event.start === +selected.start)
   : tripEvents.findIndex((event) => eventKey(event) === previousView?.key);
  if (selected && index < 0) {
   tripEvents = [selected, ...tripEvents];
   index = 0;
  }
  index = Math.max(0, index);
  const choice = $('trip-choice');
  $('trip-prev').disabled = $('trip-next').disabled = true;
  choice.hidden = !tripEvents.length;
  choice.innerHTML = tripEvents
   .map((event, i) => '<option value="' + i + '">' + E(tripSelectLabel(event)) + '</option>')
   .join('');
  choice.value = String(index);
  $('trip-choice-title').textContent = tripEvents[index]?.title || '行程';
  const dialog = $('trip-dialog');
  rememberFootprintPosition();
  if (!dialog.open) {
   dialog.showModal();
   // The mobile page has no close button. Start on the page, leaving Tab to enter the picker.
   if (dialog.ownerDocument?.activeElement === choice) dialog.focus();
   onDialogOpen?.();
  }
  $('trips').setAttribute('aria-pressed', 'true');
  if (!deps.getChina?.() && tripEvents.length) {
   choice.disabled = true;
   $('trip-share').hidden = true;
   $('trip-day-nav').hidden = true;
   $('trip-status').textContent = '正在加载行程地点…';
   try {
    await loadChina();
   } catch {}
   if (!dialog.open || request !== tripOpenRequest) return;
  }
  choice.disabled = false;
  const event = tripEvents[index];
  renderTrip(event, event && eventKey(event) === previousView?.key ? previousView : null);
 }

 // Wire dialog controls.
 $('trip-share').onclick = () => {
  $('trip-share-people').checked = false;
  $('trip-share-lines').checked = tripLinesEnabled;
  openReportPreview('行程 PNG 预览', true, updateTripShareControls);
 };
 for (const id of ['trip-share-places', 'trip-share-map', 'trip-share-lines', 'trip-share-people'])
  $(id).onchange = updateTripShareControls;
 $('trip-choice').onchange = () => renderTrip(tripEvents[Number($('trip-choice').value)]);
 for (const [id, step] of [
  ['trip-prev', 1],
  ['trip-next', -1],
 ]) {
  $(id).onclick = () => {
   const choice = $('trip-choice');
   choice.selectedIndex += step;
   choice.dispatchEvent(new Event('change', { bubbles: true }));
  };
 }
 $('trip-close').onclick = () => $('trip-dialog').close();
 $('trip-dialog').onclose = () => {
  if ($('trip-dialog').open) return;
  if (tripView) {
   tripView.dateScroll = $('trip-day-nav').scrollLeft;
   tripView.listScroll = $('trip-locations').scrollTop;
  }
  restoreFootprintPosition();
  $('trips').setAttribute('aria-pressed', 'false');
  tripHiddenPlaces.clear();
  tripResize?.disconnect();
  if (tripMap) tripMap.remove();
  tripMap = tripMarkers = tripRoutes = tripLayerControl = tripShareData = tripTileLayer = null;
  onDialogClose?.();
 };

 return { openTrips, renderTrip, clearTripExportMap };
}
