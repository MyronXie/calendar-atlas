// Map region labels: province label layout with leader lines, and province-capital markers.
import { escape as E } from '../lib/core.js';
import { shortRegionName } from '../lib/geo.js';
import { layoutMapLabels } from '../lib/annual-review.js';
import { CAPITALS } from './map-geometry.js';

let measurement;
export function measureMapLabel(text, size = 12, padding = 8) {
 measurement ??= globalThis.document?.createElement?.('canvas').getContext('2d');
 if (measurement) measurement.font = '600 ' + size + 'px system-ui';
 return Math.ceil(measurement?.measureText(text).width ?? Array.from(text).length * size) + padding;
}
export function canPlaceMapLabel({ x, y, w, h }, size, placed) {
 return (
  x >= w / 2 + 4 &&
  y >= h / 2 + 4 &&
  x <= size.x - w / 2 - 4 &&
  y <= size.y - h / 2 - 4 &&
  !placed.some(
   (box) => Math.abs(box.x - x) < (box.w + w) / 2 + 3 && Math.abs(box.y - y) < ((box.h || 16) + h) / 2 + 2,
  )
 );
}

export function createMapLabels({
 map,
 getChina,
 getPoints,
 getRegionLabels,
 getOverviewLayers,
 labelPoint,
 capitalCoord,
 colors,
 regionLabelPane,
}) {
 function renderProvinceLabels(size) {
  const china = getChina();
  if (!china) return;
  const points = getPoints(),
   regionLabels = getRegionLabels();
  const labels = [];
  const visited = new Set(points.filter((p) => p.count > 0).map((p) => p.name));
  for (const feature of china.features) {
   const name = shortRegionName(feature.properties.name);
   const coord = name && labelPoint(feature);
   if (!coord) continue;
   const { x, y } = map.latLngToContainerPoint(coord);
   if (x < 0 || y < 0 || x > size.x || y > size.y) continue;
   const compact = ['香港', '澳门', '北京', '天津', '上海'].includes(name);
   const direction =
    name === '香港'
     ? [
        [1, 1],
        [1, 0],
        [0, 1],
        [-1, 1],
       ]
     : name === '澳门'
       ? [
          [-1, 1],
          [-1, 0],
          [0, 1],
          [1, 1],
         ]
       : undefined;
   labels.push({
    name,
    coord,
    x,
    y,
    w: measureMapLabel(name, 12, 7),
    h: 17,
    offset: compact ? 22 : 0,
    directions: direction,
    visited: visited.has(feature.properties.name),
   });
  }
  labels.sort((a, b) => a.offset - b.offset);
  const view = { x: 0, y: 0, width: size.x, height: size.y };
  for (const {
   name,
   coord,
   x,
   y,
   w,
   h,
   visited,
   anchor: [ax, ay],
  } of layoutMapLabels(labels, view, { maxShift: 124 })) {
   const position = map.containerPointToLatLng([x, y]);
   const shifted = x !== ax || y !== ay;
   if (shifted) {
    const color = colors().dark;
    const ratio = 1 / Math.max(1, (2 * Math.abs(x - ax)) / w, (2 * Math.abs(y - ay)) / h);
    const endpoint = map.containerPointToLatLng([x + (ax - x) * ratio, y + (ay - y) * ratio]);
    regionLabels.push(
     L.polyline([coord, endpoint], {
      pane: regionLabelPane,
      color,
      weight: 1,
      opacity: 0.68,
      interactive: false,
     }).addTo(map),
    );
    regionLabels.push(
     L.circleMarker(coord, {
      pane: regionLabelPane,
      radius: 1.5,
      fillColor: color,
      fillOpacity: 0.9,
      stroke: false,
      interactive: false,
     }).addTo(map),
    );
   }
   const icon = L.divIcon({
    className:
     'region-label province-label' + (shifted ? ' province-callout' : '') + (visited ? ' visited-label' : ''),
    html: E(name),
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2],
   });
   regionLabels.push(
    L.marker(position, { pane: regionLabelPane, icon, interactive: false, keyboard: false }).addTo(map),
   );
  }
 }
 function renderCapitals(level) {
  const china = getChina();
  if (!china) return;
  const overviewLayers = getOverviewLayers();
  if (level === 'province') {
   for (const pf of china.features) {
    const prov = pf.properties.name;
    if (!prov || prov === '北京市') continue;
    const c = capitalCoord(prov);
    if (!c) continue;
    const mk = L.circleMarker(c, {
     pane: regionLabelPane,
     radius: 3,
     color: '#fff',
     weight: 1,
     fillColor: colors().accent,
     fillOpacity: 1,
    }).addTo(map);
    mk.bindTooltip(E(CAPITALS[prov] || prov), { className: 'atlas-tooltip', direction: 'top' });
    overviewLayers.push(mk);
   }
  }
  if (level === 'province' || level === 'country') {
   const bj = capitalCoord('北京市');
   if (bj) {
    const star = L.marker(bj, {
     pane: regionLabelPane,
     icon: L.divIcon({ className: 'capital-star', html: '★', iconSize: [18, 18], iconAnchor: [9, 9] }),
     interactive: true,
    }).addTo(map);
    star.bindTooltip('北京', { className: 'atlas-tooltip', direction: 'top' });
    overviewLayers.push(star);
   }
  }
 }
 return { renderProvinceLabels, renderCapitals };
}
