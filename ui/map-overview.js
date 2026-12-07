// Overview administrative map rendering (country / province / city levels).
export function createMapOverview(deps) {
 const {
  $,
  map,
  L,
  colors,
  getChina,
  getWorld,
  getCityBoundaries,
  getPoints,
  getPlaceToggles,
  getThemeKey,
  getAllCityBorders,
  getHighlightCityProvinces,
  getOverviewLevel,
  setOverviewLevel,
  getOverviewLayers,
  setBoundaryLayer,
  clearMarkers,
  clearOverview,
  fitOverview,
  isDomesticLevel,
  renderCapitals,
  renderRegionLabels,
  drawShanghaiOverview,
  loadVisitedCityBoundaries,
  cityFeatures,
  shortRegionName,
  zhCountry,
  canonCountry,
  validCoord,
  bindMapVisit,
  setMapFilter,
  mapLevel,
 } = deps;
 let cityOutlineLayer, cityOutlineStyle;

 function drawOverview() {
  const level = mapLevel();
  const showCityOutlines = level === 'city' && getAllCityBorders() && getCityBoundaries();
  const tiles = deps.getTiles?.();
  if (tiles) map.removeLayer(tiles);
  clearMarkers();
  clearOverview(showCityOutlines ? cityOutlineLayer : null);
  $('provider').disabled = true;
  $('provider').style.display = 'none';
  getPlaceToggles().hidden = true;
  $('mapnotice').textContent = '';
  $('map').classList.add('administrative');
  if (level === 'shanghai') {
   drawShanghaiOverview();
   return;
  }
  const china = getChina(),
   world = getWorld(),
   cityBoundaries = getCityBoundaries(),
   points = getPoints();
  if (!china || (level === 'country' && !world)) return;
  map.options.zoomSnap = level === 'city' || level === 'province' ? 0.25 : 1;
  map.setMinZoom(2);
  map.setMaxZoom(18);
  const theme = colors();
  const emphasizeProvinces = level === 'city' && getHighlightCityProvinces();
  const visitedProvinces = new Set(emphasizeProvinces ? points.map((point) => point.province) : []);
  const background = L.geoJSON(level === 'country' ? world : china, {
   style: (feature) => ({
    stroke: !emphasizeProvinces,
    color: theme.mid,
    weight: 0.8,
    fillColor: visitedProvinces.has(feature.properties.name) ? theme.mid : theme.soft,
    fillOpacity: 1,
   }),
   interactive: false,
  }).addTo(map);
  const overviewLayers = getOverviewLayers();
  overviewLayers.push(background);
  if (showCityOutlines) {
   const styleKey = JSON.stringify([getThemeKey(), ...[...visitedProvinces].sort()]);
   const style = (feature) => {
    const visited = visitedProvinces.has(feature.properties.province);
    return { color: visited ? theme.soft : theme.mid, weight: visited ? 1.2 : 0.5, fill: false };
   };
   if (!cityOutlineLayer) {
    cityOutlineLayer = L.geoJSON(cityBoundaries, {
     style,
     onEachFeature: (f, l) =>
      l.bindTooltip(shortRegionName(f.properties.name), { className: 'atlas-tooltip', direction: 'center' }),
    });
   } else if (cityOutlineStyle !== styleKey) cityOutlineLayer.setStyle(style);
   cityOutlineStyle = styleKey;
   if (!map.hasLayer(cityOutlineLayer)) cityOutlineLayer.addTo(map);
   cityOutlineLayer.bringToFront();
   overviewLayers.push(cityOutlineLayer);
  } else if (level === 'city' && getAllCityBorders()) {
   $('mapnotice').textContent = '正在加载全部城市边界…';
  }
  const peak = Math.max(1, ...points.map((p) => p.count)),
   used = [];
  const sourceFeatures =
   level === 'country' ? world.features : level === 'province' ? china.features : cityFeatures();
  for (const p of points) {
   const f = sourceFeatures.find((f) => {
    const prop = f.properties,
     name = prop.name || prop.ADMIN || prop.NAME;
    if (level === 'country') return canonCountry(zhCountry(prop)) === canonCountry(p.name);
    if (level === 'city') return name === p.name && (!p.province || prop.province === p.province);
    return name === p.name;
   });
   const intensity = Math.sqrt(p.count / peak);
   const fillColor = theme.accent;
   const fillOpacity = emphasizeProvinces ? 0.6 + 0.35 * intensity : 0.25 + 0.65 * intensity;
   let layer;
   if (f)
    layer = L.geoJSON(f, {
     style: { color: emphasizeProvinces ? theme.soft : theme.accent, weight: 1.2, fillColor, fillOpacity },
    });
   else if (validCoord(p))
    layer = L.circleMarker([p.lat, p.lon], {
     radius: 8,
     fillColor,
     fillOpacity,
     color: level === 'city' ? theme.soft : '#fff',
     weight: 1,
    });
   if (!layer) continue;
   bindMapVisit(
    layer,
    shortRegionName(p.name) + ' · ' + p.count + ' 次',
    () => {
     setMapFilter(p);
     const bounds = layer.getBounds?.();
     if (bounds?.isValid())
      map.fitBounds(bounds, {
       padding: [45, 45],
       maxZoom: level === 'city' ? 10 : level === 'province' ? 7 : 5,
      });
    },
    () => p,
   );
   layer.addTo(map);
   overviewLayers.push(layer);
   used.push(layer);
  }
  if (level === 'city' && (emphasizeProvinces || (getAllCityBorders() && cityBoundaries))) {
   const provinceLines = L.geoJSON(china, {
    style: { color: theme.accent, weight: 1, opacity: 0.5, fill: false },
    interactive: false,
   }).addTo(map);
   overviewLayers.push(provinceLines);
  }
  setBoundaryLayer(used.length ? L.featureGroup(used) : null);
  const levelChanged =
   getOverviewLevel() !== level && !(isDomesticLevel(getOverviewLevel()) && isDomesticLevel(level));
  setOverviewLevel(level);
  if (levelChanged) fitOverview();
  renderCapitals(level);
  renderRegionLabels();
  if (level === 'city') loadVisitedCityBoundaries();
 }
 return { drawOverview };
}
