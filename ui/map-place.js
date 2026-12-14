// Place-layer rendering: heatmap (lazy leaflet.heat), marker clustering, visit markers.
import { layoutMapLabels } from '../lib/map-shared.js';
import { measureMapLabel } from './map-labels.js';

export function mapScaleDistance(map) {
 if (!map.distance) return Infinity;
 const { x: width, y: height } = map.getSize();
 if (!Number.isFinite(width) || width < 100 || !height) return Infinity;
 const middle = height / 2;
 const meters = map.distance(
  map.containerPointToLatLng([0, middle]),
  map.containerPointToLatLng([100, middle]),
 );
 return Number.isFinite(meters) ? meters : Infinity;
}

export function createMapPlace(deps) {
 const {
  $,
  L,
  map,
  E,
  regionLabelPane,
  markerNames,
  getPoints,
  getSelectedPlace,
  getPlaceLayerOptions,
  getActivePlaceBasemap,
  displayPoint,
  validCoord,
  bindMapVisit,
  setMapFilter,
  placeMarkerGlyph,
  placeClusterIcon,
  placeVisitIcon,
  getTouchPreview,
  clearTouchPreview,
  showTouchMapAction,
  isMapTouch,
  stopVisitEvent,
  getMapLevel,
  redraw,
 } = deps;
 let heatLibraryRequest;
 const placeMarkers = new Map();
 let clusteredPlaces,
  markerLayer = null,
  heatLayer = null;

 let nameLayer,
  nameRecords = [],
  nameGroup;

 function renderPlaceLabels(phase = 'all') {
  if (phase !== 'ordinary') nameLayer?.clearLayers();
  if (!nameRecords.length) return;
  const distance = mapScaleDistance(map);
  const selectedName = getSelectedPlace();
  if (phase === 'ordinary' && distance >= 1000) return;
  const { x: width, y: height } = map.getSize();
  const root = $('map');
  const frame = root.getBoundingClientRect();
  const obstacles = [
   ...root.querySelectorAll(
    phase === 'selected'
     ? '.visit-marker, .place-cluster, .shanghai-station-dot'
     : '.visit-marker, .place-cluster, .shanghai-station-dot, .shanghai-feature-label span, .region-label:not(.close-place-label), .close-place-label.is-selected',
   ),
  ].map((item) => {
   const r = item.getBoundingClientRect();
   return {
    left: r.left - frame.left - 2,
    right: r.right - frame.left + 2,
    top: r.top - frame.top - 2,
    bottom: r.bottom - frame.top + 2,
   };
  });
  const labels = [];
  for (const { marker, name, count } of nameRecords) {
   const selected = name === selectedName;
   if ((phase === 'selected' && !selected) || (phase === 'ordinary' && selected)) continue;
   if (!selected && (distance >= 1000 || (distance >= 500 && count < 2))) continue;
   if (!selected && nameGroup?.getVisibleParent && nameGroup.getVisibleParent(marker) !== marker) continue;
   const { x, y } = map.latLngToContainerPoint(marker.getLatLng());
   if (x < 0 || y < 0 || x > width || y > height) continue;
   const title = selected ? name : name.replace(/\([^()]*\)|（[^（）]*）/g, '').trim() || name;
   const w = Math.min(selected ? 224 : 152, measureMapLabel(title, 12, 10));
   const h = 18;
   const candidates = [18, 24].flatMap((gap) => [
    [x + w / 2 + gap, y],
    [x - w / 2 - gap, y],
   ]);
   candidates.push([x, y - h / 2 - 18], [x, y + h / 2 + 18], [x, y - h / 2 - 25], [x, y + h / 2 + 25]);
   labels.push({ name: title, count, selected, x, y, w, h, candidates });
  }
  labels.sort(
   (a, b) =>
    Number(b.selected) - Number(a.selected) || b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'),
  );
  if (!nameLayer) nameLayer = L.layerGroup().addTo(map);
  const visibleLabels = distance >= 500 ? labels.slice(0, 6) : labels;
  for (const { name, x, y, w, h, selected } of layoutMapLabels(
   visibleLabels,
   { x: 0, y: 0, width, height },
   { obstacles },
  )) {
   L.marker(map.containerPointToLatLng([x, y]), {
    pane: regionLabelPane,
    interactive: false,
    keyboard: false,
    icon: L.divIcon({
     className: 'region-label close-place-label' + (selected ? ' is-selected' : ''),
     html: E(name),
     iconSize: [w, h],
     iconAnchor: [w / 2, h / 2],
    }),
   }).addTo(nameLayer);
  }
 }
 function showPlaceLabels(records, group, paint = true) {
  nameRecords = records;
  nameGroup = group;
  if (paint) renderPlaceLabels();
 }

 function drawHeat(circles) {
  if (typeof L.heatLayer === 'function') {
   heatLayer = L.heatLayer(circles, { radius: 28, blur: 22, maxZoom: 16, minOpacity: 0.25 }).addTo(map);
   return;
  }
  if (heatLibraryRequest) return;
  const script = document.createElement('script');
  script.src = 'vendor/leaflet-heat.js';
  heatLibraryRequest = new Promise((resolve, reject) => {
   script.onload = () => (typeof L.heatLayer === 'function' ? resolve() : reject(Error('热力图组件不可用')));
   script.onerror = reject;
  });
  heatLibraryRequest
   .then(() => {
    heatLibraryRequest = null;
    if (getMapLevel() === 'place' && getPlaceLayerOptions().heatmap) redraw();
   })
   .catch(() => {
    heatLibraryRequest = null;
    script.remove();
    if (getMapLevel() === 'place' && getPlaceLayerOptions().heatmap)
     $('mapnotice').textContent = '热力图加载失败，可重新开启重试';
   });
  document.head.append(script);
 }
 const placeClusterOptions = {
  maxClusterRadius: (zoom) => (zoom <= 12 ? 52 : zoom <= 14 ? 42 : 28),
  showCoverageOnHover: false,
  zoomToBoundsOnClick: false,
  spiderfyOnMaxZoom: false,
  iconCreateFunction: placeClusterIcon,
 };
 function visitClusters(options) {
  const group = L.markerClusterGroup(options);
  group.on('clusterclick', (event) => {
   const cluster = event.layer,
    original = event.originalEvent;
   stopVisitEvent(original);
   if (original && isMapTouch(original) && getTouchPreview()?.layer !== cluster) {
    const members = cluster
     .getAllChildMarkers()
     .map((marker) => markerNames.get(marker))
     .filter(Boolean);
    const remaining = members.length - 4;
    showTouchMapAction(
     cluster,
     [cluster.getChildCount() + ' 个地点', ...members.slice(0, 4), remaining > 0 ? '等' : '']
      .filter(Boolean)
      .join(' · '),
     map.getZoom() >= map.getMaxZoom() ? '展开重叠地点' : '放大查看',
     () => {
      if (map.getZoom() >= map.getMaxZoom()) cluster.spiderfy();
      else cluster.zoomToBounds();
     },
    );
    return;
   }
   clearTouchPreview();
   if (map.getZoom() >= map.getMaxZoom()) cluster.spiderfy();
   else cluster.zoomToBounds();
  });
  return group;
 }
 function drawPlaceMarkers(heat) {
  const { aggregate } = getPlaceLayerOptions();
  const points = getPoints();
  const overlap =
   aggregate && placeMarkers.size
    ? points.reduce((count, point) => count + Number(placeMarkers.has(point.regionKey)), 0)
    : 0;
  const largeChange =
   aggregate &&
   placeMarkers.size &&
   points.length + placeMarkers.size - 2 * overlap >
    Math.max(100, Math.min(points.length, placeMarkers.size) / 2);
  if (!markerLayer || aggregate !== clusteredPlaces || largeChange) {
   if (markerLayer) map.removeLayer(markerLayer);
   markerLayer = aggregate ? visitClusters(placeClusterOptions) : L.layerGroup();
   placeMarkers.clear();
   clusteredPlaces = aggregate;
  }
  const gcj = Boolean(getActivePlaceBasemap()?.gcj02);
  const visible = new Set(),
   additions = [],
   removals = [],
   circles = [];
  for (const point of points) {
   if (!validCoord(point)) continue;
   const key = point.regionKey;
   let record = placeMarkers.get(key);
   const coord =
    record?.gcj === gcj && record.point.lat === point.lat && record.point.lon === point.lon
     ? record.coord
     : displayPoint(point.lat, point.lon);
   const glyph = placeMarkerGlyph(point.name);
   if (!record) {
    const marker = L.marker(coord, { icon: placeVisitIcon(glyph, point.precision) });
    markerNames.set(marker, point.name);
    record = { marker, point };
    record.updateTooltip = bindMapVisit(
     marker,
     point.name + ' · ' + point.count + ' 次',
     () => setMapFilter(record.point),
     () => record.point,
    );
    placeMarkers.set(key, record);
    additions.push(marker);
   } else {
    if (coord[0] !== record.coord[0] || coord[1] !== record.coord[1]) record.marker.setLatLng(coord);
    if (glyph !== record.glyph || point.precision !== record.point.precision)
     record.marker.setIcon(placeVisitIcon(glyph, point.precision));
    if (point.count !== record.point.count) record.updateTooltip(point.name + ' · ' + point.count + ' 次');
   }
   record.marker
    .getElement?.()
    ?.setAttribute('aria-label', point.name + ' · ' + point.count + ' 次，查看详情');
   Object.assign(record, { point, coord, glyph, gcj });
   visible.add(key);
   if (heat) circles.push([...coord, Math.min(1, Math.log2(point.count + 1) / 5)]);
  }
  for (const [key, record] of placeMarkers) {
   if (visible.has(key)) continue;
   removals.push(record.marker);
   placeMarkers.delete(key);
  }
  if (aggregate) {
   if (removals.length) markerLayer.removeLayers(removals);
   if (additions.length) markerLayer.addLayers(additions);
  } else {
   for (const marker of removals) markerLayer.removeLayer(marker);
   for (const marker of additions) markerLayer.addLayer(marker);
  }
  if (heat) {
   if (heatLayer) {
    map.removeLayer(heatLayer);
    heatLayer = null;
   }
   drawHeat(circles);
  }
  if (!map.hasLayer(markerLayer)) markerLayer.addTo(map);
  showPlaceLabels(
   [...placeMarkers.values()].map(({ marker, point }) => ({ marker, name: point.name, count: point.count })),
   markerLayer,
  );
 }
 function clearMarkers() {
  showPlaceLabels([]);
  if (markerLayer) {
   map.removeLayer(markerLayer);
   markerLayer = null;
  }
  if (heatLayer) {
   map.removeLayer(heatLayer);
   heatLayer = null;
  }
 }
 return {
  drawPlaceMarkers,
  clearMarkers,
  visitClusters,
  placeClusterOptions,
  showPlaceLabels,
  renderPlaceLabels,
 };
}
