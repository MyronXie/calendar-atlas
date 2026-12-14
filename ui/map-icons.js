// Map marker/icon helpers (glyph choice, cluster icon, visit icon, marker size by zoom).
export function createMapIcons({ $, getMap, entityIcon, getBaseCoords, normalizePlace, splitLabels }) {
 const placeTypeIcons = {
  food: 'activity-food',
  fun: 'activity-ticket',
  art: 'activity-building',
  shop: 'activity-shopping',
  out: 'activity-compass',
  sport: 'activity-run',
  trans: 'activity-travel',
  stay: 'lodging',
  edu: 'learning',
  home: 'home',
 };
 const placeLabelIcons = {
  电影院: 'activity-film',
  电影: 'activity-film',
  剧场: 'activity-stage',
  桌游: 'activity-dice',
  电玩: 'activity-gamepad',
  公园: 'activity-compass',
  博物馆: 'activity-building',
  美术馆: 'activity-picture',
  游泳: 'activity-wave',
  车站: 'station',
  机场: 'activity-travel',
 };
 function placeMarkerGlyph(name) {
  const row = getBaseCoords().get(normalizePlace(name));
  const label = splitLabels(row?.labels).find((value) => Object.hasOwn(placeLabelIcons, value));
  if (label) return placeLabelIcons[label];
  return Object.hasOwn(placeTypeIcons, row?.type) ? placeTypeIcons[row.type] : 'place';
 }
 function placeClusterIcon(cluster) {
  const count = cluster.getChildCount();
  const size = count >= 100 ? 44 : count >= 10 ? 38 : 32;
  return L.divIcon({
   className: 'place-cluster',
   iconSize: [size, size],
   html: '<span aria-label="' + count + ' 个地点">' + count + '</span>',
  });
 }
 function placeVisitIcon(glyph, precision = 'exact') {
  return L.divIcon({
   className: 'visit-marker ' + (precision === 'exact' ? 'exact' : 'approx'),
   html: '<span class="visit-marker-face">' + entityIcon(glyph) + '</span>',
   iconSize: [28, 28],
   iconAnchor: [14, 14],
  });
 }
 function updatePlaceMarkerSize() {
  const zoom = getMap().getZoom();
  $('map').dataset.markerSize =
   typeof zoom !== 'number' ? 'standard' : zoom <= 7 ? 'wide' : zoom > 12 ? 'detail' : 'standard';
  $('map').dataset.shanghaiDetail = String(typeof zoom === 'number' && zoom >= 15);
 }
 return { placeMarkerGlyph, placeClusterIcon, placeVisitIcon, updatePlaceMarkerSize };
}
