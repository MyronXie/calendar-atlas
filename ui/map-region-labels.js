// Region labels for province/country/city/shanghai map levels (layout + Leaflet markers).
import { escape as E, validCoord } from '../lib/core.js';
import { shortRegionName, gcjToWgs } from '../lib/geo.js';
import { shanghaiDistricts } from '../lib/annual-review.js';
import { CAPITALS, MUNI } from './map-geometry.js';
import { shanghaiLayerOptions } from './state.js';

export function createRegionLabels({
 map,
 labelPoint,
 renderProvinceLabels,
 renderShanghaiFeatureLabels,
 syncShanghaiStations,
 clearRegionLabels,
 cityFeatures,
 mapLevel,
 zhCountry,
 regionLabelPane,
 getWorld,
 getCityBoundaries,
 getPoints,
 getRegionLabels,
}) {
 function renderRegionLabels() {
  const world = getWorld(),
   cityBoundaries = getCityBoundaries(),
   points = getPoints(),
   regionLabels = getRegionLabels();
  if (typeof window === 'undefined') return;
  syncShanghaiStations();
  clearRegionLabels();
  const level = mapLevel();
  if (level === 'place' || (level === 'country' && !world) || (level === 'shanghai' && !cityBoundaries))
   return;
  const size = map.getSize();
  if (level === 'province') {
   renderProvinceLabels(size);
   return;
  }
  const src =
   level === 'shanghai'
    ? shanghaiLayerOptions.boundaries
      ? shanghaiDistricts(cityBoundaries)
      : []
    : level === 'country'
      ? world.features
      : cityFeatures();
  const lit = new Set(
   (typeof points !== 'undefined' ? points : []).filter((p) => p && p.count > 0).map((p) => p.name),
  );
  const capName = (f) => {
   const pr = f.properties || {};
   return CAPITALS[pr.province] === pr.name || MUNI.includes(pr.name);
  };
  let entries = src
   .map((f) => {
    const pr = f.properties || {};
    const raw = level === 'country' ? pr.name || pr.ADMIN || pr.NAME : pr.name;
    const name = level === 'country' ? zhCountry(pr) : raw;
    if (!name) return null;
    return {
     f,
     name,
     lit: lit.has(name) || lit.has(raw),
     cap: level === 'city' && capName(f),
     adcode: pr.adcode || 0,
    };
   })
   .filter(Boolean);
  const fnames = new Set(src.map((f) => f.properties.name));
  if (level === 'city') {
   for (const q of typeof points !== 'undefined' ? points : []) {
    if (!q || !q.count || !q.name || fnames.has(q.name) || !validCoord(q)) continue;
    entries.push({ f: null, name: q.name, pt: [+q.lat, +q.lon], lit: true, cap: false, adcode: 0 });
   }
  }
  const sp = (n) => n === '南昌市' || n === '南昌';
  entries.sort((a, b) => {
   if (a.lit !== b.lit) return a.lit ? -1 : 1;
   if (level === 'city') {
    const sa = sp(a.name),
     sb = sp(b.name);
    if (a.lit) {
     if (sa !== sb) return sa ? -1 : 1;
     if (a.cap !== b.cap) return a.cap ? -1 : 1;
     return a.adcode - b.adcode;
    }
    if (a.cap !== b.cap) return a.cap ? -1 : 1;
    return a.adcode - b.adcode;
   }
   return 0;
  });
  if (level === 'city') entries = entries.filter((e) => e.lit);
  if (level === 'country') entries = entries.filter((e) => e.lit || /^中国/.test(e.name));
  const placed = [];
  for (const en of entries) {
   const { f, name } = en;
   let c = f ? labelPoint(f) : en.pt;
   let bounds = null;
   if (level === 'shanghai') {
    if (c) c = gcjToWgs(...c);
   } else
    try {
     bounds = L.geoJSON(f).getBounds();
    } catch {}
   if (!c && bounds && bounds.isValid()) c = bounds.getCenter();
   if (!c) continue;
   const pt = map.latLngToContainerPoint(c);
   if (pt.x < 0 || pt.y < 0 || pt.x > size.x || pt.y > size.y) continue;
   const allowSmall = level === 'shanghai' || en.lit || en.cap || /香港|澳门/.test(name);
   if (!allowSmall && bounds && bounds.isValid()) {
    const nw = map.latLngToContainerPoint(bounds.getNorthWest()),
     se = map.latLngToContainerPoint(bounds.getSouthEast());
    if (Math.abs(se.x - nw.x) < 20 || Math.abs(se.y - nw.y) < 11) continue;
   }
   const text = shortRegionName(name);
   const font = level === 'shanghai' ? 13 : 12,
    w = text.length * (font + 1) + 8;
   if (placed.some((p) => Math.abs(p.x - pt.x) < (p.w + w) / 2 && Math.abs(p.y - pt.y) < 16)) continue;
   placed.push({ x: pt.x, y: pt.y, w });
   const cls = 'region-label' + (en.lit && level === 'city' ? ' visited-label' : !en.lit ? ' unlit' : '');
   const mk = L.marker(c, {
    pane: regionLabelPane,
    icon: L.divIcon({
     className: cls,
     html: E(text),
     iconSize: [w, font + 4],
     iconAnchor: [w / 2, (font + 4) / 2],
    }),
    interactive: false,
    keyboard: false,
   }).addTo(map);
   regionLabels.push(mk);
  }
  if (level === 'shanghai') renderShanghaiFeatureLabels(placed, size);
 }
 return { renderRegionLabels };
}
