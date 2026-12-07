// Place-layer rendering: heatmap (lazy leaflet.heat), marker clustering, visit markers.
export function createMapPlace(deps) {
 const {
  $,
  L,
  map,
  mapPointHint,
  markerNames,
  getPoints,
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
  setTouchPreview,
  clearTouchPreview,
  showMapHint,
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
  maxClusterRadius: 45,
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
    const remaining = members.length - 8;
    setTouchPreview({ layer: cluster });
    showMapHint(
     mapPointHint,
     $('map'),
     original,
     [
      cluster.getChildCount() + ' 个地点 · 再点展开',
      ...members.slice(0, 8),
      remaining > 0 ? '另有 ' + remaining + ' 个地点' : '',
     ]
      .filter(Boolean)
      .join('\n'),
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
 }
 function clearMarkers() {
  if (markerLayer) {
   map.removeLayer(markerLayer);
   markerLayer = null;
  }
  if (heatLayer) {
   map.removeLayer(heatLayer);
   heatLayer = null;
  }
 }
 return { drawPlaceMarkers, clearMarkers, visitClusters, placeClusterOptions };
}
