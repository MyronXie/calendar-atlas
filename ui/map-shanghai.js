// Shanghai sub-map: district/water/road/metro/landmark layers + visit markers.
import { shanghaiDistricts, shanghaiMetroLayers } from '../lib/annual-review.js';
import { gcjToWgs } from '../lib/geo.js';
import { shanghaiLayerOptions } from './state.js';

export function createMapShanghai(deps) {
 const {
  $,
  map,
  L,
  E,
  colors,
  getNightMode,
  getCityBoundaries,
  getShanghaiLandmarks,
  getShanghaiBase,
  setShanghaiBase,
  setOverviewLevel,
  getOverviewLayers,
  setBoundaryLayer,
  shanghaiAttribution,
  createShanghaiStations,
  regionLabelPane,
  shanghaiClusterPane,
  counts,
  annualVisits,
  visitClusters,
  placeClusterOptions,
  placeVisitIcon,
  placeMarkerGlyph,
  markerNames,
  bindMapVisit,
  setEntityFilter,
  renderRegionLabels,
  showPlaceLabels,
 } = deps;

 function drawShanghaiOverview() {
  const cityBoundaries = getCityBoundaries(),
   shanghaiLandmarks = getShanghaiLandmarks();
  setOverviewLevel('shanghai');
  $('map').classList.add('shanghai-overview');
  map.setMinZoom(8);
  map.setMaxZoom(18);
  let shanghaiBase = getShanghaiBase();
  if (
   !shanghaiBase ||
   shanghaiBase.cityBoundaries !== cityBoundaries ||
   shanghaiBase.shanghaiLandmarks !== shanghaiLandmarks
  ) {
   const features = cityBoundaries ? shanghaiDistricts(cityBoundaries) : [];
   const districts = { type: 'FeatureCollection', features };
   const districtOptions = {
    coordsToLatLng: ([lon, lat]) => L.latLng(...gcjToWgs(lat, lon)),
    interactive: false,
   };
   const land = L.geoJSON(districts, { ...districtOptions, style: { stroke: false, fillOpacity: 1 } });
   const borders = L.geoJSON(districts, {
    ...districtOptions,
    style: { weight: 0.8, dashArray: '4 4', fill: false },
   });
   const toLatLng = (lines) => lines.map((line) => line.map(([lon, lat]) => [lat, lon]));
   const { waterAreas, features: landmarks } = shanghaiLandmarks || { waterAreas: [], features: [] };
   const water = L.layerGroup(
    waterAreas.map((rings) =>
     L.polygon(toLatLng(rings), {
      color: '#a7bdcc',
      weight: 0.5,
      fillColor: '#a7bdcc',
      fillOpacity: 1,
      interactive: false,
     }),
    ),
    { attribution: shanghaiAttribution },
   );
   const roads = L.featureGroup(
    landmarks
     .filter(({ kind, crossing }) => kind === 'road' && !crossing)
     .map(({ lines }) => L.polyline(toLatLng(lines), { weight: 2.1, opacity: 0.9, interactive: false })),
   );
   const crossings = L.featureGroup(
    landmarks
     .filter(({ crossing }) => crossing)
     .map(({ name, lines, crossing }) =>
      L.polyline(toLatLng(lines), {
       weight: 2.1,
       opacity: 0.9,
       dashArray: crossing === 'tunnel' ? '3 3' : null,
      }).bindTooltip(E(name), { sticky: true }),
     ),
   );
   const metro = L.layerGroup(
    (shanghaiLandmarks ? shanghaiMetroLayers(shanghaiLandmarks) : []).map(
     ({ name, color, lines, shared, railway, dashArray }) => {
      const striped = shared || railway;
      return L.polyline(toLatLng(lines), {
       color,
       weight: striped ? 2.1 : 1.65,
       opacity: striped ? 1 : 0.85,
       lineCap: striped ? 'butt' : 'round',
       dashArray,
      }).bindTooltip(E(name.replace(/号线$/, '')), { sticky: true });
     },
    ),
   );
   const stations = shanghaiLandmarks ? createShanghaiStations(shanghaiLandmarks) : L.layerGroup();
   const symbols = {
    airport: '✈',
    station: '<span class="shanghai-rail-station-symbol" aria-hidden="true"></span>',
    attraction: '◆',
   };
   const landmarksLayer = L.layerGroup(
    (shanghaiLandmarks?.landmarks || []).map(({ name, kind, coordinates: [lon, lat] }) => {
     const icon = L.divIcon({
      className: 'shanghai-landmark-icon ' + kind,
      html: symbols[kind],
      iconSize: [13, 13],
      iconAnchor: [6.5, 6.5],
     });
     return L.marker([lat, lon], { pane: regionLabelPane, icon }).bindTooltip(E(name), {
      direction: 'right',
     });
    }),
   );
   shanghaiBase = {
    land,
    borders,
    water,
    roads,
    crossings,
    metro,
    stations,
    landmarks: landmarksLayer,
    cityBoundaries,
    shanghaiLandmarks,
   };
   setShanghaiBase(shanghaiBase);
  }
  const { land, borders, water, roads, crossings, metro, landmarks } = shanghaiBase;
  const theme = colors();
  const waterColor = getNightMode() ? '#27414e' : '#a7bdcc';
  land.setStyle({ fillColor: theme.soft });
  water.eachLayer((layer) => layer.setStyle({ color: waterColor, fillColor: waterColor }));
  borders.setStyle({ color: theme.mid });
  roads.setStyle({ color: theme.mid });
  crossings.setStyle({ color: theme.mid });
  const layers = [land];
  if (shanghaiLayerOptions.boundaries) layers.push(borders);
  layers.push(water);
  if (shanghaiLayerOptions.roads) layers.push(roads, crossings);
  if (shanghaiLayerOptions.metro) layers.push(metro);
  if (shanghaiLayerOptions.landmarks) layers.push(landmarks);
  for (const layer of layers) layer.addTo(map);
  const overviewLayers = getOverviewLayers();
  overviewLayers.push(...layers);
  setBoundaryLayer(land);
  const places = new Map(counts('places'));
  const mapPlaces = annualVisits(places.keys()).shanghaiPoints;
  const visits = shanghaiLayerOptions.aggregate
   ? visitClusters({
      ...placeClusterOptions,
      maxClusterRadius: (zoom) => (zoom <= 12 ? 44 : zoom <= 14 ? 36 : 26),
      clusterPane: shanghaiClusterPane,
     })
   : L.layerGroup();
  const markers = [];
  const labels = [];
  for (const { name, lat, lon } of mapPlaces) {
   const count = places.get(name);
   const marker = L.marker([lat, lon], { icon: placeVisitIcon(placeMarkerGlyph(name)) });
   markerNames.set(marker, name);
   bindMapVisit(
    marker,
    name + ' · ' + count + ' 次',
    () => setEntityFilter('places', name),
    () => ({ name, count, names: new Set([name]) }),
   );
   markers.push(marker);
   labels.push({ marker, name, count });
  }
  if (shanghaiLayerOptions.aggregate) visits.addLayers(markers);
  else for (const marker of markers) visits.addLayer(marker);
  visits.addTo(map);
  overviewLayers.push(visits);
  showPlaceLabels(labels, visits);
  renderRegionLabels();
 }
 return { drawShanghaiOverview };
}
