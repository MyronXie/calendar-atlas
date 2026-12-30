import { shortRegionName } from './geo.js';
import { highlightLabelColor, palettes } from './appearance.js';
import {
 shanghaiDistricts,
 shanghaiCoreDistricts,
 shanghaiCoreAnchors,
 shanghaiCorePlaces,
 shanghaiMapPlaces,
 shanghaiMetroLayers,
  projectionY,
  project,
  wgsPoint,
  shanghaiPlaceComparator,
  v3DrawShanghaiTopLabels,
} from './map-shared.js';
import { projectedPaths, mapBounds, mapFrame, drawMapLabels } from './annual-map-geometry.js';

export function drawShanghaiMap(
 canvas,
 boundaries,
 landmarks,
 places,
 {
  includeChongming = true,
  innerRing = false,
  aggregate = false,
  topPlaces = new Set(),
  palette = palettes.green,
  stacked = false,
  view = 'both',
  pixelRatio = 1,
  quietBase = false,
  showLabels = true,
  districtLabels = null,
  cityDotRadius = 4.8,
  detailDotRadius = 5.2,
  v3 = false,
  square = false,
 } = {},
) {
 const panelWidth = v3 && view === 'center' ? 590 : 552;
 const panelHeight = square ? panelWidth : 547,
  gap = 16;
 const single = view === 'city' || view === 'center';
 const width = single ? panelWidth : stacked ? panelWidth : panelWidth * 2 + gap;
 const height = single ? panelHeight : stacked ? panelHeight * 2 + gap : panelHeight;
 canvas.width = Math.round(width * pixelRatio);
 canvas.height = Math.round(height * pixelRatio);
 canvas._logicalWidth = width;
 canvas._logicalHeight = height;
 const ctx = canvas.getContext('2d');
 if (pixelRatio !== 1 && typeof ctx.scale === 'function') ctx.scale(pixelRatio, pixelRatio);
 const districts = shanghaiDistricts(boundaries, includeChongming).map((f) => ({
  name: shortRegionName(f.properties.name),
  center: wgsPoint(f.properties.centroid || f.properties.center),
  paths: projectedPaths(f, (coordinate) => project(wgsPoint(coordinate))),
 }));
 const water = landmarks.waterAreas.map((rings) => rings.map((ring) => ring.map(project)));
 const rivers = (landmarks.rivers || []).map((river) => ({
  name: river.name,
  lines: (river.lines || []).map((line) => line.map(project)),
 }));
 const lines = landmarks.features.map((feature) => ({
  ...feature,
  lines: feature.lines.map((line) => line.map(project)),
 }));
 const metro = shanghaiMetroLayers(landmarks).map((layer) => ({
  ...layer,
  paths: layer.lines.map((line) => line.map(project)),
 }));
 const main = { x: 0, y: 0, width: panelWidth, height: panelHeight, padding: 16 };
 const zoom = single
  ? { x: 0, y: 0, width: panelWidth, height: panelHeight, padding: 0 }
  : {
     x: stacked ? 0 : panelWidth + gap,
     y: stacked ? panelHeight + gap : 0,
     width: panelWidth,
     height: panelHeight,
     padding: 0,
    };
 const ring = innerRing ? landmarks.features.find((f) => f.name === '内环高架')?.lines : null;
 const [west, south, east, north] = ring?.length
  ? mapBounds([ring.map((line) => [line])]).map((edge, i) => edge + (i < 2 ? -0.003 : 0.003))
  : [121.325, 31.105, 121.63, 31.347];
 const zoomBounds = [west, projectionY(south), east, projectionY(north)];
 const markers = [];
 canvas._annualTopLabels = [];
 const frequencyRadius = (point, base, highlighted = topPlaces.has(point.name)) => {
  if (v3) return base + (highlighted ? 1.6 : 0);
  const count = Math.max(1, Number(point.count) || 1);
  const scale = count >= 4 ? 1.55 : count >= 2 ? 1.25 : 1;
  return base * scale + (highlighted ? 1.2 : 0);
 };
 ctx.fillStyle = palette.surface || '#fff';
 ctx.fillRect(0, 0, width, height);
 function base(frame, viewport, detail) {
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(viewport.x, viewport.y, viewport.width, viewport.height);
  if (!v3) return;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.line || '#D3E4EF';
  for (const { paths } of districts) {
   frame.trace(paths);
   ctx.fillStyle = palette.soft || '#E7F1F7';
   ctx.fill('evenodd');
   ctx.stroke();
  }
  ctx.fillStyle = palette.water || '#D5E8F3';
  for (const rings of water) {
   frame.trace([rings]);
   ctx.fill('evenodd');
  }
  if (!detail && view === 'city') return;
  for (const { name, crossing, lines: segments } of lines) {
   if (!detail && !crossing && !['延安高架', '外环高速', '中环路', '内环高架', '南北高架'].includes(name))
    continue;
   frame.traceLines(segments);
   ctx.strokeStyle = '#DDE9F1';
   ctx.lineWidth = detail ? 1.1 : 0.9;
   if (crossing === 'tunnel') ctx.setLineDash([3, 3]);
   ctx.stroke();
   if (crossing === 'tunnel') ctx.setLineDash([]);
  }
  for (const { color, paths, dashArray } of metro) {
   ctx.globalAlpha = 0.46;
   ctx.setLineDash(dashArray || []);
   frame.traceLines(paths);
   ctx.strokeStyle = color;
   ctx.lineWidth = detail ? 2.4 : 2.0;
   ctx.stroke();
   ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
 }
 function land(frame, viewport, detail, quiet) {
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(viewport.x, viewport.y, viewport.width, viewport.height);
  if (quiet) {
   ctx.lineJoin = 'round';
   ctx.lineWidth = 1;
   ctx.strokeStyle = palette.line || palette.mid || '#d7dfd9';
   for (const { paths } of districts) {
    frame.trace(paths);
    ctx.fillStyle = palette.soft;
    ctx.fill('evenodd');
    ctx.stroke();
   }
   ctx.fillStyle = '#d7e3ea';
   for (const rings of water) {
    frame.trace([rings]);
    ctx.fill('evenodd');
   }
   return;
  }
  ctx.fillStyle = palette.soft;
  ctx.strokeStyle = palette.mid;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([3, 3]);
  for (const { paths } of districts) {
   frame.trace(paths);
   ctx.fill('evenodd');
   ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#a7bdcc';
  for (const rings of water) {
   frame.trace([rings]);
   ctx.fill('evenodd');
  }
 }
 function foreground(frame, viewport, detail, quiet) {
  if (quiet) {
   for (const { name, crossing, lines: segments } of lines) {
    if (!detail && !crossing && !['延安高架', '外环高速', '中环路', '内环高架', '南北高架'].includes(name))
     continue;
    frame.traceLines(segments);
    ctx.strokeStyle = '#d8dfda';
    ctx.lineWidth = detail ? 1.1 : 0.9;
    if (crossing === 'tunnel') ctx.setLineDash([3, 3]);
    ctx.stroke();
    if (crossing === 'tunnel') ctx.setLineDash([]);
   }
   for (const { color, paths, dashArray } of metro) {
    // Restore enough metro colour to read the network without competing
    // with the footprint dots and labels.
    ctx.globalAlpha = 0.38;
    ctx.setLineDash(dashArray || []);
    frame.traceLines(paths);
    ctx.strokeStyle = color;
    ctx.lineWidth = detail ? 1.85 : 1.45;
    ctx.stroke();
    ctx.setLineDash([]);
   }
   ctx.globalAlpha = 1;
   return;
  }
  for (const { name, crossing, lines: segments } of lines) {
   if (!detail && !crossing && !['延安高架', '外环高速', '中环路', '内环高架', '南北高架'].includes(name))
    continue;
   frame.traceLines(segments);
   if (crossing !== 'tunnel') {
    ctx.strokeStyle = '#f7f7f7';
    ctx.lineWidth = detail ? 4.5 : 2.9;
    ctx.stroke();
   }
   ctx.strokeStyle = '#a1a1a1';
   ctx.lineWidth = detail ? 2 : 1.2;
   if (crossing === 'tunnel') ctx.setLineDash([4, 3]);
   ctx.stroke();
   if (crossing === 'tunnel') ctx.setLineDash([]);
  }
  for (const { color, paths, shared, railway, dashArray } of metro) {
   ctx.globalAlpha = shared || railway ? 1 : 0.86;
   ctx.setLineDash(dashArray || []);
   frame.traceLines(paths);
   ctx.strokeStyle = color;
   ctx.lineWidth = detail ? 2 : 2.55;
   ctx.stroke();
   ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
 }
 function dots(frame, viewport, points, radius) {
  const cluster = !v3 && aggregate;
  const samples = [];
  for (const point of points) {
   const { name, lat, lon } = point;
   const [x, y] = frame.point(lon, lat);
   if (
    x < viewport.x ||
    x > viewport.x + viewport.width ||
    y < viewport.y ||
    y > viewport.y + viewport.height
   )
    continue;
   samples.push({
    name,
    x,
    y,
    count: Math.max(1, Number(point.count) || 1),
    radius: v3 || locator ? frequencyRadius(point, radius) : 0,
    highlighted: topPlaces.has(name),
   });
  }
  if (locator) {
   // Nested translucent kernels keep sparse points distinct while dense
   // neighbourhoods accumulate warmer colour. Draw exact positions last.
   if (ctx.createRadialGradient)
    for (const p of samples) {
     const heat = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 40);
     heat.addColorStop(0, 'rgba(216,44,9,.56)');
     heat.addColorStop(0.35, 'rgba(245,92,12,.36)');
     heat.addColorStop(0.7, 'rgba(255,178,26,.22)');
     heat.addColorStop(1, 'rgba(255,210,64,0)');
     ctx.fillStyle = heat;
     ctx.fillRect(p.x - 40, p.y - 40, 80, 80);
    }
   for (const p of samples) {
    p.radius = 7;
    p.highlighted = false;
   }
  } else if (v3) {
   const ranked = [...samples].sort(shanghaiPlaceComparator(topPlaces));
   const seen = new Set();
   for (const sample of ranked) {
    const duplicate = seen.has(sample.name);
    if (!duplicate) seen.add(sample.name);
    const rank = duplicate ? null : seen.size;
    if (rank && rank <= 5) sample.rank = rank;
    sample.highlighted = rank ? rank <= 5 : topPlaces.has(sample.name);
    sample.radius = rank
     ? rank <= 3
       ? 8
       : rank <= 5
         ? 7
         : radius
     : topPlaces.has(sample.name)
       ? 8
       : radius;
   }
  } else {
   // Page maps rank the places visible in the current view, keeping the
   // existing review order for ties and marking only the local top five.
   const ranked = [...samples].sort(shanghaiPlaceComparator(topPlaces));
   const seen = new Set();
   for (const sample of ranked) {
    if (seen.has(sample.name)) {
     sample.highlighted = topPlaces.has(sample.name);
     sample.radius = frequencyRadius(sample, radius, sample.highlighted);
     continue;
    }
    seen.add(sample.name);
    if (seen.size <= 5) sample.rank = seen.size;
    sample.highlighted = topPlaces.has(sample.name);
    sample.radius = frequencyRadius(sample, radius, sample.highlighted);
   }
  }
  // Larger / highlighted dots are drawn later so smaller dots and labels are
  // not buried beneath a bigger neighbour.
  samples.sort(
   (a, b) =>
    Number(a.highlighted) - Number(b.highlighted) ||
    b.radius - a.radius ||
    a.name.localeCompare(b.name, 'zh-CN'),
  );
  const preserved = new Set(samples.filter((point) => point.rank).map((point) => point.name));
  const localMarkers = [];
  const clusters = new Map();
  if (cluster) {
   const distance = 24;
   for (const point of samples) {
    if (preserved.has(point.name)) continue;
    const col = Math.floor(point.x / distance),
     row = Math.floor(point.y / distance);
    let match = null,
     best = distance;
    for (let i = col - 1; i <= col + 1; i++)
     for (let j = row - 1; j <= row + 1; j++) {
      for (const group of clusters.get(i + ':' + j) || []) {
       const gap = Math.hypot(group[0].x - point.x, group[0].y - point.y);
       if (gap < best) {
        match = group;
        best = gap;
       }
      }
     }
    if (match) match.push(point);
    else {
     const key = col + ':' + row;
     if (!clusters.has(key)) clusters.set(key, []);
     clusters.get(key).push([point]);
    }
   }
  }
  const groups = samples.filter((point) => !cluster || preserved.has(point.name)).map((point) => [point]);
  if (cluster) groups.unshift(...[...clusters.values()].flat().sort((a, b) => a.length - b.length));
  for (const group of groups) {
   const [first] = group;
   const count = group.length;
   if (count > 1) {
    const x = group.reduce((sum, point) => sum + point.x, 0) / count;
    const y = group.reduce((sum, point) => sum + point.y, 0) / count;
    const names = group.map((point) => point.name);
    const fill = palette.accent;
    const size = count >= 100 ? 17 : count >= 10 ? 14 : 12;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = palette.surface || '#fff';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = highlightLabelColor({ highlight: fill, dark: palette.dark });
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(count), x, y);
    ctx.restore();
    const marker = { names, x, y, radius: size, count: group.length };
    markers.push(marker);
    localMarkers.push(marker);
    continue;
   }
   const { name, x, y } = first;
   const highlighted = first.highlighted;
   ctx.beginPath();
   ctx.arc(x, y, first.radius, 0, 2 * Math.PI);
   ctx.fillStyle = highlighted ? palette.highlight : palette.accent;
   ctx.fill();
   // The citywide locator sits over warm density heat, so its exact dots
   // use the theme's dark ink outline instead of a pale halo.
   ctx.strokeStyle = locator ? palette.dark || palette.navy || '#552411' : '#fff';
   ctx.lineWidth = 2.2;
   ctx.stroke();
   const marker = {
    name,
    x,
    y,
    radius: first.radius,
    count: first.count,
    ...(first.rank ? { rank: first.rank } : {}),
   };
   markers.push(marker);
   localMarkers.push(marker);
  }
  return localMarkers;
 }
 const cityBounds = mapBounds(districts.map(({ paths }) => paths));
 const locator = v3 && view === 'city';
 let insetBounds = cityBounds;
 let cityPoints = places;
 if (locator) {
  // Exclude broken coordinates and distant placeholders before computing
  // the fit. Keep the same filtered points for both density and markers.
  cityPoints = places.filter(({ lon, lat }) => {
   if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) >= 90)
    return false;
   const [x, y] = project([lon, lat]);
   return x >= cityBounds[0] && x <= cityBounds[2] && y >= cityBounds[1] && y <= cityBounds[3];
  });
  const valid = cityPoints.map((p) => project([p.lon, p.lat]));
  if (valid.length) {
   const [x0, y0, x1, y1] = mapBounds([[[valid]]]);
   const x = (x0 + x1) / 2,
    y = (y0 + y1) / 2;
   // Limit zoom for a single point or coincident locations.
   const dx = Math.max(0.035, (x1 - x0) / 2),
    dy = Math.max(0.035, (y1 - y0) / 2);
   insetBounds = [x - dx, y - dy, x + dx, y + dy];
  }
 }
 if (!v3) cityPoints = shanghaiMapPlaces(boundaries, places, includeChongming);
 const city = mapFrame(ctx, insetBounds, locator ? { ...main, padding: 42 } : main);
 const center = mapFrame(ctx, zoomBounds, zoom);
 function mapLabel(
  frame,
  name,
  coordinate,
  color = v3 ? '#9FB4C4' : palette.muted || palette.dark || '#454545',
 ) {
  const [x, y] = frame.point(...coordinate);
  return { name, x, y, color };
 }
 function drawTopLabels(mapRect, viewMarkers) {
  if (!showLabels || v3) return;
  if (!viewMarkers.some((marker) => marker.rank)) {
   canvas._annualTopLabels = [];
   return;
  }
  const translated = viewMarkers.map((marker) => ({
   ...marker,
   x: marker.x - mapRect.x,
   y: marker.y - mapRect.y,
  }));
  const result = v3DrawShanghaiTopLabels(ctx, translated, {
   mapRect,
   logicalWidth: mapRect.width,
   logicalHeight: mapRect.height,
   labelScale: panelWidth / 1032,
   limit: 5,
   onlyRanked: true,
   reserveCredit: false,
   theme: {
    navy: palette.dark,
    coral: palette.highlight || palette.accent,
    accent: palette.accent,
   },
   halo: palette.surface || palette.canvas || '#fff',
   textColor: palette.dark,
  });
  canvas._annualTopLabels = result.labels;
 }
 if (view !== 'center') {
  ctx.save();
  ctx.beginPath();
  ctx.rect(main.x, main.y, main.width, main.height);
  ctx.clip();
  if (v3) {
   base(city, main, false);
   if (locator) {
    // Reuse the locator's own projection for the Huangpu River and metro
    // network, drawn beneath the heat layer and exact dots at a weight that
    // stays visible when the small inset is scaled down on the card.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const river = rivers.find((item) => item.name === '黄浦江');
    if (river?.lines.length) {
     city.traceLines(river.lines);
     ctx.globalAlpha = 0.9;
     ctx.strokeStyle = palette.river || '#7DB8CE';
     ctx.lineWidth = 4.2;
     ctx.stroke();
    }
    for (const { color, paths, dashArray } of metro) {
     ctx.globalAlpha = 0.58;
     ctx.setLineDash(dashArray || []);
     city.traceLines(paths);
     ctx.strokeStyle = color;
     ctx.lineWidth = 3.2;
     ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.restore();
   }
   const [left, top] = city.point(west, north),
    [right, bottom] = city.point(east, south);
   ctx.strokeStyle = '#757575';
   ctx.lineWidth = 1.2;
   ctx.setLineDash([5, 4]);
   if (!locator) ctx.strokeRect(left, top, right - left, bottom - top);
   ctx.setLineDash([]);
   dots(city, main, cityPoints, cityDotRadius);
   const outskirts = new Set(['崇明', '宝山', '嘉定', '青浦', '松江', '金山', '奉贤', '浦东', '闵行']);
   const leftLabels = districts
    .filter((d) => outskirts.has(d.name))
    .map((d) => mapLabel(city, d.name, d.center));
   if (showLabels && !locator)
    drawMapLabels(ctx, leftLabels, main, { fontSize: 16, maxShift: 40, halo: 'rgba(243,249,253,0.72)' });
  } else {
   land(city, main, false, quietBase);
   const outskirts = new Set(['崇明', '宝山', '嘉定', '青浦', '松江', '金山', '奉贤', '浦东', '闵行']);
   const leftLabels = districts
    .filter((d) => outskirts.has(d.name))
    .map((d) => mapLabel(city, d.name, d.center));
   if (showLabels)
    drawMapLabels(ctx, leftLabels, main, {
     fontSize: stacked ? 20 : 18,
     maxShift: 40,
     halo: palette.surface,
    });
   foreground(city, main, false, quietBase);
   const [left, top] = city.point(west, north),
    [right, bottom] = city.point(east, south);
   ctx.strokeStyle = '#757575';
   ctx.lineWidth = 1.2;
   ctx.setLineDash([5, 4]);
   ctx.strokeRect(left, top, right - left, bottom - top);
   ctx.setLineDash([]);
   const viewMarkers = dots(city, main, cityPoints, cityDotRadius);
   drawTopLabels(main, viewMarkers);
  }
  ctx.restore();
 }

 if (view !== 'city') {
  ctx.save();
  ctx.beginPath();
  ctx.rect(zoom.x, zoom.y, zoom.width, zoom.height);
  ctx.clip();
  if (v3) {
   let detailView = zoom;
   if (innerRing && ring?.length) {
    ctx.fillStyle = palette.surface || '#f1f1f1';
    ctx.fillRect(zoom.x, zoom.y, zoom.width, zoom.height);
    const [lx, ty] = center.point(west, north),
     [rx, by] = center.point(east, south);
    detailView = { x: lx, y: ty, width: rx - lx, height: by - ty };
    ctx.beginPath();
    ctx.rect(detailView.x, detailView.y, detailView.width, detailView.height);
    ctx.clip();
   }
   base(center, zoom, true);
   const centerPlaces = places.filter(
    (p) => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north,
   );
   dots(center, zoom, centerPlaces, detailDotRadius);
   const rightLabels = [];
   for (const d of districts) {
    const [lon, lat] = shanghaiCoreAnchors[d.name] || d.center;
    if (
     shanghaiCoreDistricts.has(d.name) &&
     (!innerRing || (lon >= west && lon <= east && lat >= south && lat <= north))
    ) {
     rightLabels.push(mapLabel(center, d.name, [lon, lat]));
    }
   }
   if (showLabels && districtLabels) {
    districtLabels.push(
     ...rightLabels.filter(
      (p) =>
       p.x >= detailView.x &&
       p.x <= detailView.x + detailView.width &&
       p.y >= detailView.y &&
       p.y <= detailView.y + detailView.height,
     ),
    );
   } else if (showLabels)
    drawMapLabels(ctx, rightLabels, detailView, {
     fontSize: 15,
     maxShift: 50,
     halo: 'rgba(243,249,253,0.72)',
    });
  } else {
   let detailView = zoom;
   if (innerRing && ring?.length) {
    ctx.fillStyle = palette.surface || '#f1f1f1';
    ctx.fillRect(zoom.x, zoom.y, zoom.width, zoom.height);
    const [lx, ty] = center.point(west, north),
     [rx, by] = center.point(east, south);
    detailView = { x: lx, y: ty, width: rx - lx, height: by - ty };
    ctx.beginPath();
    ctx.rect(detailView.x, detailView.y, detailView.width, detailView.height);
    ctx.clip();
   }
   land(center, zoom, true, quietBase);
   const centerPlaces = shanghaiCorePlaces(boundaries, places).filter(
    (p) => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north,
   );
   const rightLabels = [];
   for (const d of districts) {
    const [lon, lat] = shanghaiCoreAnchors[d.name] || d.center;
    if (
     shanghaiCoreDistricts.has(d.name) &&
     (!innerRing || (lon >= west && lon <= east && lat >= south && lat <= north))
    ) {
     rightLabels.push(mapLabel(center, d.name, [lon, lat]));
    }
   }
   if (showLabels)
    drawMapLabels(ctx, rightLabels, detailView, {
     fontSize: stacked ? 20 : 18,
     maxShift: 50,
     halo: palette.surface,
    });
   foreground(center, zoom, true, quietBase);
   const viewMarkers = dots(center, zoom, centerPlaces, detailDotRadius);
   drawTopLabels(innerRing && ring?.length ? detailView : zoom, viewMarkers);
  }
  ctx.restore();
 }
 return markers;
}
