import { shortRegionName } from './geo.js';
import {
 cityKey,
 project,
 formatVisitMonths,
 reportCrossesYears,
 reportIncludeYear,
 annualV3Palette,
 nationalKey,
 v3OverseasText,
 strokeMapLeader,
 textLeaderTarget,
 segmentHitsRect,
} from './map-shared.js';
import { canonCountry } from './country-names.js';
import {
 southChinaSeaPoint,
 mapBounds,
 mapFrame,
 mapFont,
 detailByCountry,
 overseasLocatorGroups,
 unmatchedOverseasGroups,
 overseasGroupDetail,
 fitLocatorLines,
 fitLocatorSameLine,
 drawVisitPoints,
 wrapLocatorText,
 roundLocatorRect,
 placeOverseasLocator,
 mapLabelLayout,
 cityLabelSize,
 drawMapLabels,
 labelObstacles,
 annualPaths,
} from './annual-map-geometry.js';

export function drawAnnualMap(
 canvas,
 provinces,
 boundaries,
 visits,
 palette,
 includeSouthChinaSea = true,
 focusVisitedCities = false,
 {
  fontSize = 20,
  width: mapWidth = 1120,
  height: mapHeight = 810,
  padding = 24,
  showLabels = true,
  showCityPoints = true,
  pixelRatio = 1,
  borderColor = null,
  overseas = null,
 } = {},
) {
 const width = mapWidth,
  height = mapHeight;
 canvas.width = Math.round(width * pixelRatio);
 canvas.height = Math.round(height * pixelRatio);
 const ctx = canvas.getContext('2d');
 if (pixelRatio !== 1 && typeof ctx.scale === 'function') ctx.scale(pixelRatio, pixelRatio);
 const prepared = provinces.features.map((feature) => ({
  name: feature.properties.name,
  center: feature.properties.center || feature.properties.centroid,
  paths: annualPaths(feature, includeSouthChinaSea),
 }));
 const litCities = (boundaries?.features || []).flatMap((feature) => {
  const { name, province, center, centroid } = feature.properties;
  const key = cityKey(province, name);
  return visits.cities.has(key)
   ? [
      {
       key,
       name,
       center: center || centroid,
       paths: annualPaths(feature, includeSouthChinaSea),
      },
     ]
   : [];
 });
 const cityPoints = [...visits.cityPoints].filter(
  ([, p]) => includeSouthChinaSea || !southChinaSeaPoint(p.lon, p.lat),
 );
 const historyProvinces = visits.historyProvinces instanceof Set ? visits.historyProvinces : new Set();
 const municipalityPaths = prepared
  .filter(({ name }) => visits.cities.has(cityKey(name, name)))
  .map(({ paths }) => paths);
 const focus = focusVisitedCities
  ? mapBounds([
     ...municipalityPaths,
     ...litCities.map(({ paths }) => paths),
     ...cityPoints.map(([, p]) => [[[project([p.lon, p.lat])]]]),
    ])
  : null;
 const hasFocus = Number.isFinite(focus?.[0]);
 const frameBounds = hasFocus ? focus : mapBounds(prepared.map(({ paths }) => paths));
 if (hasFocus) {
  for (const i of [0, 1]) {
   const extra = Math.max(0, 0.25 - (frameBounds[i + 2] - frameBounds[i])) / 2;
   frameBounds[i] -= extra;
   frameBounds[i + 2] += extra;
  }
 }
 const { trace, point, pixelX, pixelY } = mapFrame(ctx, frameBounds, { width, height, padding });
 const labels = new Map();
 function labelCity(key, name, center) {
  if (!center || (!includeSouthChinaSea && southChinaSeaPoint(...center))) return;
  const [x, y] = point(...center);
  labels.set(key, { name: shortRegionName(name), x, y, color: palette.dark });
 }
 ctx.fillStyle = palette.canvas;
 ctx.fillRect(0, 0, width, height);
 ctx.lineJoin = 'round';
 for (const { name, center, paths } of prepared) {
  if (!name) continue;
  trace(paths);
  const key = cityKey(name, name),
   visited = visits.cities.has(key);
  ctx.fillStyle = visited
   ? palette.accent
   : visits.provinces.has(name)
     ? palette.mid
     : historyProvinces.has(name)
       ? palette.history || palette.soft
       : palette.soft;
  ctx.fill('evenodd');
  if (visited && showLabels) labelCity(key, name, center);
 }
 for (const { key, name, center, paths } of litCities) {
  trace(paths);
  ctx.fillStyle = palette.accent;
  ctx.fill('evenodd');
  ctx.strokeStyle = borderColor || palette.soft;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  if (showLabels) labelCity(key, name, center);
 }
 ctx.strokeStyle = borderColor || palette.accent;
 ctx.lineWidth = 1.2;
 for (const { paths } of prepared) {
  trace(paths);
  ctx.stroke();
 }
 if (showCityPoints)
  for (const [key, { lat, lon }] of cityPoints) {
   ctx.beginPath();
   ctx.arc(...point(lon, lat), 4, 0, 2 * Math.PI);
   ctx.fillStyle = palette.accent;
   ctx.fill();
   ctx.strokeStyle = '#fff';
   ctx.stroke();
   if (showLabels) labelCity(key, key.split('|')[1], [lon, lat]);
  }
 const cityBoxes = [];
 for (const paths of [...municipalityPaths, ...litCities.map((city) => city.paths)]) {
  const [w, s, e, n] = mapBounds([paths]);
  cityBoxes.push({ left: pixelX(w), right: pixelX(e), top: pixelY(n), bottom: pixelY(s) });
 }
 const cityShapes = new Map();
 const pixelShapes = (paths) =>
  paths.map((poly) => poly.map((ring) => ring.map(([x, y]) => [pixelX(x), pixelY(y)])));
 for (const { name, paths } of prepared) {
  const key = cityKey(name, name);
  if (visits.cities.has(key)) cityShapes.set(key, pixelShapes(paths));
 }
 for (const { key, paths } of litCities) cityShapes.set(key, pixelShapes(paths));
 const labelList = [...labels.values()];
 let overseasInfo = null;
 let overseasBox = null;
 if (showLabels && overseas?.report && overseas?.world && v3OverseasText(overseas.report)) {
  const prelim = mapLabelLayout(
   ctx,
   labelList,
   { x: 0, y: 0, width, height },
   { fontSize, offset: 16, maxShift: fontSize > 20 ? 306 : 266 },
  );
  const highlightBoxes = cityBoxes.map((box) => ({ box, weight: 2.2 }));
  const pointBoxes = cityPoints.map(([, { lat, lon }]) => {
   const [x, y] = point(lon, lat);
   return { box: { left: x - 10, right: x + 10, top: y - 10, bottom: y + 10 }, weight: 9 };
  });
  const obstacles = [
   ...highlightBoxes,
   ...pointBoxes,
   ...labelObstacles(prelim, 5, 2),
   ...(overseas.creditBox ? [{ box: overseas.creditBox, weight: 100, hard: true }] : []),
  ];
  const placed = placeOverseasLocator(
   ctx,
   overseas.report,
   overseas.world,
   palette,
   width,
   height,
   obstacles,
   { margin: 16 },
  );
  if (placed) {
   overseasInfo = { ...placed, overview: true };
   canvas._overseasInfo = overseasInfo;
   canvas._overseasCorner = overseasInfo.corner;
   canvas._overseasCells = overseasInfo.cells;
   canvas._overseasPanel = overseasInfo.panel;
  }
  if (overseasInfo) overseasBox = overseasInfo.box;
 }
 if (showLabels)
  drawMapLabels(
   ctx,
   labelList,
   { x: 0, y: 0, width, height },
   {
    fontSize,
    leaders: true,
    offset: 16,
    maxShift: fontSize > 20 ? 306 : 266,
    halo: palette.surface,
    obstacles: overseasBox ? [overseasBox] : [],
   },
  );
 return { width, height, point, frameBounds, cityBoxes, cityShapes, overseas: overseasInfo };
}

// National footprint map used by the square card: light
// background, no sidebar or badge numbers, every visited city directly labelled
// with a leader line. The city polygon is the deepest blue, visited provinces
// are light blue and unvisited provinces are very pale.
export function drawNationalFootprintMap(
 canvas,
 provinces,
 boundaries,
 report,
 palette = annualV3Palette(),
 {
  width = 976,
  height = 850,
  includeSouthChinaSea = true,
  focusVisitedCities = true,
  pixelRatio = 1,
  fontSize = 18,
  world = null,
  interactive = false,
  showOverseas = true,
 } = {},
) {
 const visits = report?.visits || {
  countries: new Set(),
  provinces: new Set(),
  cities: new Set(),
  cityPoints: new Map(),
 };
 const base = drawAnnualMap(
  canvas,
  provinces,
  boundaries,
  visits,
  palette,
  includeSouthChinaSea,
  focusVisitedCities,
  {
   fontSize,
   width,
   height,
   padding: 24,
   showLabels: false,
   showCityPoints: false,
   pixelRatio,
   borderColor: palette.line || '#8CBDB0',
  },
 );
 const ctx = canvas.getContext('2d');
 canvas._logicalWidth = width;
 canvas._logicalHeight = height;
 const includeYear = reportCrossesYears(report);
 const hideCitySecondLine = !interactive && Boolean(report?.custom) && reportCrossesYears(report);
 const cities = Array.isArray(report?.footprints?.cities) ? report.footprints.cities : [];
 const located = [];
 const offMap = [];
 const monthsOnly = new Set(['上海', '南昌']);
 for (const city of cities) {
  if (!Number.isFinite(city?.lon) || !Number.isFinite(city?.lat)) continue;
  const [x, y] = base.point(city.lon, city.lat);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 8 || x > width - 8 || y < 8 || y > height - 8) {
   offMap.push(city);
   continue;
  }
  const name = city.name || shortRegionName(city.city || '');
  const monthText = formatVisitMonths(city.months, {
   includeYear: reportIncludeYear(report, city.months) || includeYear,
  });
  const days = Number.isFinite(city.days) ? city.days : null;
  const secondLine = hideCitySecondLine
   ? ''
   : !interactive && monthsOnly.has(name)
     ? monthText
     : [monthText, days !== null ? days + '天' : ''].filter(Boolean).join(' · ');
  located.push({ ...city, name, monthText, days, secondLine, x, y });
 }
  // Keep the page map visually aligned with the 1032px national PNG reference
  // at the actual CSS display width (not the device pixel ratio). The small
  // floors keep dots and labels legible on 320–390px screens.
  const referenceScale = width / 1032;
  const markerRadius = interactive ? Math.max(2.2, 5.2 * referenceScale) : 5.2;
  for (const city of located) {
  ctx.beginPath();
  ctx.arc(city.x, city.y, markerRadius, 0, 2 * Math.PI);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = interactive ? Math.max(1, markerRadius * (1.8 / 5.2)) : 1.8;
  ctx.stroke();
  }
 const overseasText = showOverseas ? v3OverseasText(report) : '';
 let exportPlaces = [];
 let exportPlaceRadius = 0;
 if (!interactive) {
  const raw = [];
  for (const city of located) {
   for (const point of Array.isArray(city.points) ? city.points : []) {
    if (!point || !Number.isFinite(point.lon) || !Number.isFinite(point.lat)) continue;
    if (!includeSouthChinaSea && southChinaSeaPoint(point.lon, point.lat)) continue;
    const [x, y] = base.point(point.lon, point.lat);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 2 || x > width - 2 || y < 2 || y > height - 2)
     continue;
    raw.push({ x, y });
   }
  }
  exportPlaceRadius = raw.length
   ? Math.round(Math.max(2.2, 3.6 - Math.min(1.4, Math.max(0, raw.length - 24) / 160)) * 100) / 100
   : 0;
  const spacing = Math.max(1.4, exportPlaceRadius * 0.55);
  const seen = [];
  const buckets = new Map();
  const cell = Math.max(2, exportPlaceRadius * 1.8);
  for (const point of raw) {
   const col = Math.floor(point.x / cell);
   const row = Math.floor(point.y / cell);
   let duplicate = false;
   for (let i = col - 1; i <= col + 1 && !duplicate; i++)
    for (let j = row - 1; j <= row + 1 && !duplicate; j++)
     for (const other of buckets.get(i + ':' + j) || [])
      if (Math.hypot(other.x - point.x, other.y - point.y) < spacing) {
       duplicate = true;
       break;
      }
   if (duplicate) continue;
   const key = col + ':' + row;
   if (!buckets.has(key)) buckets.set(key, []);
   buckets.get(key).push(point);
   seen.push(point);
  }
  exportPlaces = seen;
 }
  const baseNameSize = interactive ? Math.max(11, Math.round(34 * referenceScale)) : 34;
  const baseSecondSize = interactive ? Math.max(9, Math.round(26 * referenceScale)) : 26;
 const interactiveCaptions = interactive && !reportCrossesYears(report);
  const makeLayout = (city, small = false, factor = 1, secondLine = city.secondLine) => {
  const baseSmallName = interactive ? baseNameSize : 29;
  const baseSmallSecond = interactive ? baseSecondSize : 22;
  // Interactive page maps keep one uniform city-name size for the whole map;
  // crowded layouts adjust the shared layout/caption visibility instead.
  const useSmall = small && !interactive;
  const nameSize = Math.max(10, Math.round((useSmall ? baseSmallName : baseNameSize) * factor));
  const secondSize = Math.max(9, Math.round((useSmall ? baseSmallSecond : baseSecondSize) * factor));
  const nf = `750 ${nameSize}px ${mapFont}`;
  const sf = `650 ${secondSize}px ${mapFont}`;
  ctx.font = nf;
  const nameW = ctx.measureText(city.name).width;
  let secondW = 0;
  if (secondLine) {
   ctx.font = sf;
   secondW = ctx.measureText(secondLine).width;
  }
  const pad = interactive ? 3 : 11;
  const w = Math.ceil(Math.max(nameW, secondW)) + pad * 2;
  const h = secondLine
   ? Math.round(nameSize * 1.2) + Math.round(secondSize * 1.2) + (interactive ? 10 : 14)
   : Math.round(nameSize * 1.2) + (interactive ? 5 : 16);
  return { city, w, h, nameSize, secondSize, small, pad, nameFont: nf, secondFont: sf, secondLine };
  };
  const leaderGap = interactive ? (width < 500 ? 2 : 2.5) : 2.5;
  const glyphBoxesFor = (layout, box) => {
   const nameY = layout.secondLine
    ? box.top + 6
    : box.top + (layout.h - Math.round(layout.nameSize * 1.2)) / 2 - 1;
   ctx.font = layout.nameFont;
   const glyphs = [
    {
     left: box.left + layout.pad,
     right: box.left + layout.pad + ctx.measureText(layout.city.name).width,
     top: nameY,
     bottom: nameY + layout.nameSize,
    },
   ];
   if (layout.secondLine) {
    ctx.font = layout.secondFont;
    const secondY = box.top + 6 + Math.round(layout.nameSize * 1.2) + 2;
    glyphs.push({
     left: box.left + layout.pad,
     right: box.left + layout.pad + ctx.measureText(layout.secondLine).width,
     top: secondY,
     bottom: secondY + layout.secondSize,
    });
   }
   return glyphs;
  };
  const leaderTargetFor = (city, layout, box) => {
   const glyphs = glyphBoxesFor(layout, box);
   return { glyphs, target: textLeaderTarget({ x: city.x, y: city.y }, glyphs, box, leaderGap) };
  };
  const markerPad = interactive ? Math.max(6, markerRadius + 4) : 10;
 const markerObstacles = located.map((city) => ({
  left: city.x - markerPad,
  right: city.x + markerPad,
  top: city.y - markerPad,
  bottom: city.y + markerPad,
 }));
 const bounds = {
  left: 8,
  top: 8,
  right: width - 8,
  bottom: height - (interactive ? Math.min(46, Math.max(34, Math.round(width * 0.08))) : 8),
 };
 const dirs = Array.from({ length: 24 }, (_, index) => {
  const angle = -Math.PI / 2 + (index / 24) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle)];
 });
 const maxDistance = Math.min(128, Math.max(80, width * 0.24));
 const radii = interactive
  ? Array.from({ length: Math.floor(maxDistance / 3) }, (_, i) => 3 * (i + 1))
  : [14, 22, 32, 44, 58, 74, 92, 112, 134, 158, 184, 212, 242, 276, 312, 350, 390, 430];
 const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
 const credit = interactive ? null : { left: width - 450, right: width, top: height - 44, bottom: height };
 const maxComfortable = Math.max(175, Math.round(width * 0.22));
 const cityShapes = base.cityShapes;
 const pointInShapes = (x, y, shapes) => {
  let inside = false;
  for (const poly of shapes || []) {
   for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
     const [xi, yi] = ring[i];
     const [xj, yj] = ring[j];
     if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
   }
  }
  return inside;
 };
 const boxInsideCity = (box, shapes) => {
  const mx = (box.left + box.right) / 2;
  const my = (box.top + box.bottom) / 2;
  return [
   [box.left, box.top],
   [box.right, box.top],
   [box.right, box.bottom],
   [box.left, box.bottom],
   [mx, box.top],
   [mx, box.bottom],
   [box.left, my],
   [box.right, my],
   [mx, my],
  ].every(([x, y]) => pointInShapes(x, y, shapes));
 };
 const segmentIntersect = (a, b) => {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a.p1, a.p2, b.p1);
  const d2 = cross(a.p1, a.p2, b.p2);
  const d3 = cross(b.p1, b.p2, a.p1);
  const d4 = cross(b.p1, b.p2, a.p2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
 };
 const computeLabels = (reservedBox, interactiveOptions = null) => {
  const scale = interactiveOptions?.scale ?? 1;
  const showSecond = interactiveOptions?.showSecond ?? interactiveCaptions;
  const items = located
   .map((city) => ({
    city,
    layout: makeLayout(
     city,
     false,
     scale,
     interactive ? (showSecond ? city.secondLine : '') : city.secondLine,
    ),
   }))
   .sort(
    (a, b) =>
     Number(b.city.name === '上海') - Number(a.city.name === '上海') ||
     b.layout.w * b.layout.h - a.layout.w * a.layout.h ||
     a.city.name.localeCompare(b.city.name, 'zh-CN'),
   );
  const placed = [];
  const leaderSegments = [];
  const anchorFor = (city, box) => {
   const ax = Math.max(box.left, Math.min(box.right, city.x));
   const ay = Math.max(box.top, Math.min(box.bottom, city.y));
   return { ax, ay, distance: Math.hypot(ax - city.x, ay - city.y) };
  };
  const shapesFor = (city) =>
   cityShapes?.get(city.key) ||
   cityShapes?.get(cityKey(city.province || '', city.city || city.name || '')) ||
   null;
  const findDirectBox = (layout) => {
   if (interactive) return null;
   const shapes = shapesFor(layout.city);
   if (!shapes?.length) return null;
   const { city } = layout;
   const { w, h } = layout;
   const otherMarkers = located
    .filter((p) => p !== city)
    .map((p) => ({
     left: p.x - markerPad,
     right: p.x + markerPad,
     top: p.y - markerPad,
     bottom: p.y + markerPad,
    }));
   const offsets = [
    [0, 0],
    [0, -h * 0.25],
    [0, h * 0.25],
    [-w * 0.22, 0],
    [w * 0.22, 0],
    [-w * 0.42, 0],
    [w * 0.42, 0],
    [0, -h * 0.5],
    [0, h * 0.5],
   ];
   for (const [ox, oy] of offsets) {
    const cx = city.x + ox;
    const cy = city.y + oy;
    const box = { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
    if (
     box.left < bounds.left ||
     box.right > bounds.right ||
     box.top < bounds.top ||
     box.bottom > bounds.bottom
    )
     continue;
    if ((credit && overlap(box, credit)) || (reservedBox && overlap(box, reservedBox))) continue;
    if (otherMarkers.some((item) => overlap(box, item))) continue;
    if (placed.some((item) => overlap(box, item))) continue;
    if (!boxInsideCity(box, shapes)) continue;
    return box;
   }
   return null;
  };
  const findSpot = (layout, protectCities = true, limit = Infinity) => {
   // Fan leaders away from close neighbours before trying other directions.
   const city = layout.city;
   // Reserve the seaward side for Shanghai before placing the Yangtze delta labels.
   if (!interactive && city.name === '上海') {
    const left = city.x + 18;
    const top = city.y - layout.h / 2;
    const box = { left, top, right: left + layout.w, bottom: top + layout.h };
    if (
     box.right <= bounds.right &&
     top >= bounds.top &&
     box.bottom <= bounds.bottom &&
     ![credit, reservedBox, ...markerObstacles, ...placed].some((r) => r && overlap(box, r))
    ) {
     const anchor = anchorFor(city, box);
     return { box, ...anchor, crossings: 0, cost: anchor.distance };
    }
   }
   const neighbours = located.filter((p) => p !== city && Math.hypot(p.x - city.x, p.y - city.y) < 95);
   const away = ([dx, dy]) =>
    neighbours.reduce(
     (sum, p) =>
      sum + (dx * (city.x - p.x) + dy * (city.y - p.y)) / Math.max(1, Math.hypot(p.x - city.x, p.y - city.y)),
     0,
    );
   const order = neighbours.length ? [...dirs].sort((a, b) => away(b) - away(a)) : dirs;
   let best = null;
   for (const radius of radii) {
    if (radius > limit) break;
    for (const [dx, dy] of order) {
     const cx = layout.city.x + dx * radius;
     const cy = layout.city.y + dy * radius;
     const box = {
      left: cx - layout.w / 2,
      right: cx + layout.w / 2,
      top: cy - layout.h / 2,
      bottom: cy + layout.h / 2,
     };
     if (
      box.left < bounds.left ||
      box.right > bounds.right ||
      box.top < bounds.top ||
      box.bottom > bounds.bottom
     )
      continue;
     if ((credit && overlap(box, credit)) || (reservedBox && overlap(box, reservedBox))) continue;
     if (protectCities && base.cityBoxes.some((city) => overlap(box, city))) continue;
     if (markerObstacles.some((item) => overlap(box, item))) continue;
     if (placed.some((item) => overlap(box, item))) continue;
     if (interactive) return { box, ...anchorFor(city, box), crossings: 0, cost: 0 };
     const anchor = anchorFor(city, box);
     const crossings =
      anchor.distance > 7
       ? leaderSegments.filter((segment) =>
          segmentIntersect(
           { p1: [city.x, city.y], p2: [anchor.ax, anchor.ay] },
           { p1: [segment.x1, segment.y1], p2: [segment.x2, segment.y2] },
          ),
         ).length
       : 0;
     const cost = anchor.distance + crossings * 180;
     if (!best || cost < best.cost) best = { box, ...anchor, crossings, cost };
    }
   }
   return best;
  };
  const result = [];
  let complete = true;
  for (const item of items) {
   let layout = item.layout;
   let box;
   let leader = true;
   if (interactive) {
    const spot = findSpot(layout, false, maxDistance);
    if (!spot) {
     complete = false;
     break;
    }
    box = spot.box;
   } else {
    const directBox = findDirectBox(layout);
    if (directBox) {
     box = directBox;
     leader = false;
    } else {
     let spot = findSpot(layout) || findSpot(layout, false);
     if (spot && layout.secondLine && spot.distance > maxComfortable) {
      const simpleLayout = makeLayout(item.city, false, 1, '');
      const alt = findSpot(simpleLayout) || findSpot(simpleLayout, false);
      if (alt && alt.distance < spot.distance) {
       layout = simpleLayout;
       spot = alt;
      }
     }
     if (!spot) {
      const simpleLayout = makeLayout(item.city, false, 1, '');
      const alt = findSpot(simpleLayout) || findSpot(simpleLayout, false);
      if (alt) {
       layout = simpleLayout;
       spot = alt;
      }
     }
     if (!spot) {
      layout = makeLayout(item.city, true);
      spot = findSpot(layout, false);
     }
     if (spot) {
      box = spot.box;
     }
    }
   }
   if (!box) {
    const cx = Math.max(bounds.left + layout.w / 2, Math.min(bounds.right - layout.w / 2, item.city.x));
    const cy = Math.max(
     bounds.top + layout.h / 2,
     Math.min(bounds.bottom - layout.h / 2, item.city.y - layout.h / 2 - 18),
    );
    box = {
     left: cx - layout.w / 2,
     right: cx + layout.w / 2,
     top: cy - layout.h / 2,
     bottom: cy + layout.h / 2,
    };
   }
   const { glyphs, target } = leaderTargetFor(item.city, layout, box);
   if (
    !interactive &&
    leader &&
    Math.hypot(target.x - item.city.x, target.y - item.city.y) > 7
   ) {
    leaderSegments.push({ x1: item.city.x, y1: item.city.y, x2: target.x, y2: target.y });
   }
   const placedPad = interactive ? 2 : 8;
   placed.push({
    left: box.left - placedPad,
    top: box.top - placedPad,
    right: box.right + placedPad,
    bottom: box.bottom + placedPad,
   });
   result.push({ city: item.city, layout, box, leader, glyphs, target });
  }
  return interactive ? { labels: result, complete } : result;
 };
  const placeLabels = (reservedBox) => {
   if (!interactive) return computeLabels(reservedBox);
  const attempts = [];
  for (const scale of [1, 0.92, 0.84, 0.76, 0.7, 0.64, 0.56, 0.5]) {
   if (interactiveCaptions) attempts.push({ showSecond: true, scale });
  }
  for (const scale of [1, 0.92, 0.84, 0.76, 0.7, 0.64, 0.56, 0.5])
   attempts.push({ showSecond: false, scale });
  let fallback = null;
  for (const options of attempts) {
   const outcome = computeLabels(reservedBox, options);
   if (outcome.complete) return outcome.labels;
   if (!fallback && !options.showSecond) fallback = outcome;
  }
   return fallback?.labels || [];
  };
  const resolveLeaderConflicts = (initial, reservedForLabels) => {
   const current = initial.slice();
   const routePad = Math.max(0.9, Math.min(1.2, leaderGap - 0.8));
  const relocationLimit = Math.max(12, Math.min(20, width * 0.05));
  const minDirectionCosine = Math.SQRT1_2;
   const glyphRect = (glyph, pad = 0) => ({
    left: glyph.left - pad,
    right: glyph.right + pad,
    top: glyph.top - pad,
    bottom: glyph.bottom + pad,
   });
   const segmentHitsGlyphs = (from, to, glyphs, pad = 0) =>
    glyphs.some((glyph) => segmentHitsRect(from.x, from.y, to.x, to.y, glyphRect(glyph, pad)));
   const pathSegments = (label) => {
    if (label.leader === false || !label.target) return [];
    const path = label.leaderPath?.length >= 2 ? label.leaderPath : [label.city, label.target];
    return path.slice(1).map((point, index) => ({ from: path[index], to: point }));
   };
   const conflictsOf = (list) => {
    const glyphs = list.flatMap((label) => label.glyphs || []);
    return list.filter((label) => {
     const segments = pathSegments(label);
     return segments.length && segments.some(({ from, to }) => segmentHitsGlyphs(from, to, glyphs));
    });
   };
   const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
   const glyphDistance = (point, glyphs) =>
    Math.min(
     ...glyphs.map((glyph) =>
      Math.hypot(
       Math.max(glyph.left - point.x, 0, point.x - glyph.right),
       Math.max(glyph.top - point.y, 0, point.y - glyph.bottom),
      ),
     ),
    );
   const targetCandidates = (city, glyphs, box) => {
    const candidates = [];
    const seen = new Set();
    const add = (x, y) => {
     const point = {
      x: clamp(x, box.left, box.right),
      y: clamp(y, box.top, box.bottom),
     };
     if (glyphs.some((glyph) => point.x > glyph.left + 0.01 && point.x < glyph.right - 0.01 && point.y > glyph.top + 0.01 && point.y < glyph.bottom - 0.01))
      return;
     const gapDistance = glyphDistance(point, glyphs);
     if (gapDistance < Math.min(1.1, leaderGap * 0.55) || gapDistance > Math.hypot(leaderGap, leaderGap) + 1.2)
      return;
     const key = point.x.toFixed(4) + ':' + point.y.toFixed(4);
     if (seen.has(key)) return;
     seen.add(key);
     candidates.push({
      ...point,
      gapDistance,
      distance: Math.hypot(point.x - city.x, point.y - city.y),
     });
    };
    for (const glyph of glyphs) {
     const expanded = {
      left: glyph.left - leaderGap,
      right: glyph.right + leaderGap,
      top: glyph.top - leaderGap,
      bottom: glyph.bottom + leaderGap,
     };
     const cx = clamp(city.x, expanded.left, expanded.right);
     const cy = clamp(city.y, expanded.top, expanded.bottom);
     add(cx, expanded.top);
     add(cx, expanded.bottom);
     add(expanded.left, cy);
     add(expanded.right, cy);
     add(expanded.left, expanded.top);
     add(expanded.right, expanded.top);
     add(expanded.left, expanded.bottom);
     add(expanded.right, expanded.bottom);
    }
    return candidates.sort(
     (a, b) =>
      a.distance - b.distance ||
      Math.abs(a.gapDistance - leaderGap) - Math.abs(b.gapDistance - leaderGap),
    );
   };
   const findClearTarget = (city, glyphs, box, allGlyphs) => {
    for (const candidate of targetCandidates(city, glyphs, box)) {
     if (segmentHitsGlyphs(city, candidate, allGlyphs, routePad)) continue;
     return candidate;
    }
    return null;
   };
   const boxesFor = (label) => {
    const layout = label.layout;
    const city = label.city;
    const oldCx = (label.box.left + label.box.right) / 2;
    const oldCy = (label.box.top + label.box.bottom) / 2;
   const originalVector = { x: oldCx - city.x, y: oldCy - city.y };
    const others = current.filter((item) => item !== label);
    const otherBoxes = others.map((item) => ({
     left: item.box.left - 2,
     top: item.box.top - 2,
     right: item.box.right + 2,
     bottom: item.box.bottom + 2,
    }));
    const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const neighbours = located.filter((point) => point !== city && Math.hypot(point.x - city.x, point.y - city.y) < 95);
    const away = ([dx, dy]) =>
     neighbours.reduce(
      (sum, point) =>
       sum + (dx * (city.x - point.x) + dy * (city.y - point.y)) / Math.max(1, Math.hypot(point.x - city.x, point.y - city.y)),
      0,
     );
    const order = neighbours.length ? [...dirs].sort((a, b) => away(b) - away(a)) : dirs;
    const boxes = [];
    for (const radius of radii) {
     if (radius > maxDistance) break;
     for (const [dx, dy] of order) {
      const cx = city.x + dx * radius;
      const cy = city.y + dy * radius;
      const box = {
       left: cx - layout.w / 2,
       right: cx + layout.w / 2,
       top: cy - layout.h / 2,
       bottom: cy + layout.h / 2,
      };
     const movement = Math.hypot(cx - oldCx, cy - oldCy);
     if (movement > relocationLimit) continue;
     const candidateVector = { x: cx - city.x, y: cy - city.y };
     const originalLength = Math.hypot(originalVector.x, originalVector.y);
     const candidateLength = Math.hypot(candidateVector.x, candidateVector.y);
     if (
      originalLength > 1 &&
      candidateLength > 1 &&
      (originalVector.x * candidateVector.x + originalVector.y * candidateVector.y) /
       (originalLength * candidateLength) <
       minDirectionCosine
     )
      continue;
      if (
       box.left < bounds.left ||
       box.right > bounds.right ||
       box.top < bounds.top ||
       box.bottom > bounds.bottom
      )
       continue;
      if ((credit && overlaps(box, credit)) || (reservedForLabels && overlaps(box, reservedForLabels)))
       continue;
      if (markerObstacles.some((item) => overlaps(box, item))) continue;
      if (otherBoxes.some((item) => overlaps(box, item))) continue;
      boxes.push({
       box,
      movement,
       radius,
      });
     }
    }
    return boxes.sort((a, b) => a.movement - b.movement || a.radius - b.radius);
   };
   const otherPathsBlock = (label, glyphs) =>
    current.some(
     (other) =>
      other !== label &&
      pathSegments(other).some(({ from, to }) => segmentHitsGlyphs(from, to, glyphs, routePad)),
    );
   const tryAdjustTarget = (label) => {
    const others = current.filter((item) => item !== label);
    const allGlyphs = [...others.flatMap((item) => item.glyphs || []), ...(label.glyphs || [])];
    const target = findClearTarget(label.city, label.glyphs, label.box, allGlyphs);
    if (!target) return false;
    label.target = target;
    label.leaderPath = null;
    label.targetAdjusted = true;
    return true;
   };
   const tryRelocate = (label) => {
    const others = current.filter((item) => item !== label);
    const otherGlyphs = others.flatMap((item) => item.glyphs || []);
    for (const candidate of boxesFor(label)) {
     const glyphs = glyphBoxesFor(label.layout, candidate.box);
     const allGlyphs = [...otherGlyphs, ...glyphs];
     const target = findClearTarget(label.city, glyphs, candidate.box, allGlyphs);
     if (!target) continue;
     if (otherPathsBlock(label, glyphs)) continue;
     label.box = candidate.box;
     label.glyphs = glyphs;
     label.target = target;
     label.leaderPath = null;
     label.repositioned = true;
     return true;
    }
    return false;
   };
   const routeAroundGlyphs = (label) => {
    const allGlyphs = current.flatMap((item) => item.glyphs || []);
    const obstacles = allGlyphs.map((glyph) => glyphRect(glyph, routePad));
    const insideAny = (point) =>
     obstacles.some((rect) => point.x > rect.left && point.x < rect.right && point.y > rect.top && point.y < rect.bottom);
    let target = label.target;
    if (!target || insideAny(target)) {
     const fallback = targetCandidates(label.city, label.glyphs, label.box).find((point) => !insideAny(point));
     if (!fallback) return false;
     target = fallback;
     label.target = { x: fallback.x, y: fallback.y };
    }
    const start = { x: label.city.x, y: label.city.y };
    if (!segmentHitsGlyphs(start, target, allGlyphs)) {
     label.leaderPath = null;
     return true;
    }
    const points = [];
    const addPoint = (point) => {
     if (points.some((item) => Math.hypot(item.x - point.x, item.y - point.y) < 1e-6)) return;
     points.push(point);
    };
    addPoint(start);
    addPoint(target);
    for (const rect of obstacles) {
     for (const [x, y] of [
      [rect.left, rect.top],
      [rect.right, rect.top],
      [rect.left, rect.bottom],
      [rect.right, rect.bottom],
     ]) {
      const point = { x, y };
      if (!insideAny(point)) addPoint(point);
     }
    }
    for (const [x, y] of [
     [bounds.left + 1, bounds.top + 1],
     [bounds.right - 1, bounds.top + 1],
     [bounds.left + 1, bounds.bottom - 1],
     [bounds.right - 1, bounds.bottom - 1],
    ]) {
     const point = { x, y };
     if (!insideAny(point)) addPoint(point);
    }
    const visible = (a, b) =>
     !obstacles.some((rect) =>
      segmentHitsRect(a.x, a.y, b.x, b.y, {
       left: rect.left + 0.01,
       right: rect.right - 0.01,
       top: rect.top + 0.01,
       bottom: rect.bottom - 0.01,
      }),
     );
    const count = points.length;
    const distance = Array(count).fill(Infinity);
    const previous = Array(count).fill(-1);
    const visited = Array(count).fill(false);
    distance[0] = 0;
    for (let step = 0; step < count; step++) {
     let from = -1;
     let best = Infinity;
     for (let index = 0; index < count; index++) {
      if (!visited[index] && distance[index] < best) {
       best = distance[index];
       from = index;
      }
     }
     if (from < 0 || from === 1) break;
     visited[from] = true;
     for (let to = 0; to < count; to++) {
      if (visited[to] || to === from || !visible(points[from], points[to])) continue;
      const length = Math.hypot(points[to].x - points[from].x, points[to].y - points[from].y);
      if (distance[from] + length < distance[to]) {
       distance[to] = distance[from] + length;
       previous[to] = from;
      }
     }
    }
    if (!Number.isFinite(distance[1])) return false;
    const indices = [];
    for (let index = 1; index !== -1; index = previous[index]) indices.push(index);
    indices.reverse();
    const raw = indices.map((index) => points[index]);
    const simplified = [raw[0]];
    for (let index = 1; index < raw.length - 1; index++) {
     const a = simplified.at(-1);
     const b = raw[index];
     const c = raw[index + 1];
     const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
     const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
     if (Math.abs(cross) < 0.01 && dot >= 0) continue;
     simplified.push(b);
    }
    simplified.push(raw.at(-1));
    label.leaderPath = simplified;
    return true;
   };
   let pending = conflictsOf(current);
   for (let pass = 0; pass < current.length * 2 + 1 && pending.length; pass++) {
    let progressed = false;
    for (const label of pending) {
     if (tryAdjustTarget(label) || tryRelocate(label) || routeAroundGlyphs(label)) {
      progressed = true;
      break;
     }
    }
    if (!progressed) break;
    pending = conflictsOf(current);
   }
  const tryGeographicOrder = (a, b) => {
   if (!a.target || !b.target) return false;
   if (Math.hypot(a.x - b.x, a.y - b.y) > 42) return false;
   const lonDiff = Number(a.city.lon) - Number(b.city.lon);
   const latDiff = Number(a.city.lat) - Number(b.city.lat);
   if (!Number.isFinite(lonDiff) || !Number.isFinite(latDiff)) return false;
   const acx = (a.box.left + a.box.right) / 2;
   const bcx = (b.box.left + b.box.right) / 2;
   const acy = (a.box.top + a.box.bottom) / 2;
   const bcy = (b.box.top + b.box.bottom) / 2;
   const wrongX = Math.abs(lonDiff) >= 0.02 && lonDiff * (acx - bcx) < 0;
   const wrongY = Math.abs(latDiff) >= 0.02 && latDiff * (acy - bcy) > 0;
   if (!wrongX && !wrongY) return false;
   const makeBox = (label, cx, cy) => ({
    left: cx - label.layout.w / 2,
    right: cx + label.layout.w / 2,
    top: cy - label.layout.h / 2,
    bottom: cy + label.layout.h / 2,
   });
   const inside = (box) =>
    box.left >= bounds.left &&
    box.right <= bounds.right &&
    box.top >= bounds.top &&
    box.bottom <= bounds.bottom;
   const orderLimit = Math.max(relocationLimit, Math.min(42, width * 0.14));
   const step = Math.max(1.5, orderLimit / 18);
   const offsets = [0];
   for (let distance = step; distance <= orderLimit + 1e-6; distance += step)
    offsets.push(distance, -distance);
   const candidatesFor = (label, cx, cy) => {
    const list = [];
    for (const dx of wrongX ? offsets : [0]) {
     for (const dy of wrongY ? offsets : [0]) {
      const movement = Math.hypot(dx, dy);
      if (movement > orderLimit + 1e-6) continue;
      const box = makeBox(label, cx + dx, cy + dy);
      if (!inside(box)) continue;
      if (Math.hypot(cx + dx - label.city.x, cy + dy - label.city.y) > maxDistance) continue;
      if (markerObstacles.some((rect) => overlaps(box, rect))) continue;
      if (credit && overlaps(box, credit)) continue;
      if (reservedForLabels && overlaps(box, reservedForLabels)) continue;
      if (current.some((other) => other !== a && other !== b && overlaps(box, other.box))) continue;
      list.push({ box, cx: cx + dx, cy: cy + dy, movement });
     }
    }
    return list.sort((m, n) => m.movement - n.movement);
   };
   const candidateA = candidatesFor(a, acx, acy);
   const candidateB = candidatesFor(b, bcx, bcy);
   if (!candidateA.length || !candidateB.length) return false;
   const findBest = (validOrder) => {
    let best = null;
    for (const ca of candidateA) {
     if (best && ca.movement >= best.movement) break;
     for (const cb of candidateB) {
      const total = ca.movement + cb.movement;
      if (best && total >= best.movement) break;
      if (!validOrder(ca, cb)) continue;
      if (overlaps(ca.box, cb.box)) continue;
      best = { ca, cb, movement: total };
      break;
     }
    }
    return best;
   };
   const strictOrder = (ca, cb) =>
    (Math.abs(lonDiff) < 0.02 || lonDiff * (ca.cx - cb.cx) > 0) &&
    (Math.abs(latDiff) < 0.02 || latDiff * (ca.cy - cb.cy) < 0);
   const longitudeOrder = (ca, cb) =>
    Math.abs(lonDiff) >= 0.02
     ? lonDiff * (ca.cx - cb.cx) > 0
     : Math.abs(latDiff) < 0.02 || latDiff * (ca.cy - cb.cy) < 0;
   const minSeparation = Math.max(4, Math.min(a.layout.w, b.layout.w) * 0.25);
   const separatedLongitude = (ca, cb) =>
    longitudeOrder(ca, cb) && (Math.abs(lonDiff) < 0.02 || Math.abs(ca.cx - cb.cx) >= minSeparation);
   const best = findBest(strictOrder) || findBest(separatedLongitude) || findBest(longitudeOrder);
   if (!best) return false;
   const { ca, cb } = best;
   const previousA = { box: a.box, glyphs: a.glyphs, target: a.target, leaderPath: a.leaderPath };
   const previousB = { box: b.box, glyphs: b.glyphs, target: b.target, leaderPath: b.leaderPath };
   const glyphsA = glyphBoxesFor(a.layout, ca.box);
   const glyphsB = glyphBoxesFor(b.layout, cb.box);
   a.box = ca.box;
   a.glyphs = glyphsA;
   a.target = null;
   a.leaderPath = null;
   b.box = cb.box;
   b.glyphs = glyphsB;
   b.target = null;
   b.leaderPath = null;
   let ok = true;
   for (const label of [a, b]) {
    const allGlyphs = current.flatMap((item) => item.glyphs || []);
    const target = findClearTarget(label.city, label.glyphs, label.box, allGlyphs);
    if (target) {
     label.target = target;
     label.leaderPath = null;
    } else if (!routeAroundGlyphs(label)) {
     ok = false;
     break;
    }
   }
   if (ok) {
    const allGlyphs = current.flatMap((item) => item.glyphs || []);
    const othersClear = current.every(
     (label) =>
      label === a ||
      label === b ||
      pathSegments(label).every(({ from, to }) => !segmentHitsGlyphs(from, to, allGlyphs)),
    );
    ok = othersClear && !conflictsOf(current).length;
   }
   if (!ok) {
    Object.assign(a, previousA);
    Object.assign(b, previousB);
    return false;
   }
   a.orderAdjusted = true;
   b.orderAdjusted = true;
   return true;
  };
  for (let pass = 0; pass < 2; pass++) {
   let changed = false;
   for (let i = 0; i < current.length; i++) {
    for (let j = i + 1; j < current.length; j++) {
     if (tryGeographicOrder(current[i], current[j])) changed = true;
    }
   }
   if (!changed) break;
  }
  for (let pass = 0; pass < current.length * 2 + 1; pass++) {
   const remaining = conflictsOf(current);
   if (!remaining.length) break;
   let repaired = false;
   for (const label of remaining) {
    if (tryAdjustTarget(label) || tryRelocate(label) || routeAroundGlyphs(label)) {
     repaired = true;
     break;
    }
   }
   if (!repaired) break;
  }
  for (let pass = 0; pass < 2; pass++) {
   let changed = false;
   for (let i = 0; i < current.length; i++) {
    for (let j = i + 1; j < current.length; j++) {
     if (tryGeographicOrder(current[i], current[j])) changed = true;
    }
   }
   if (!changed) break;
  }
  for (let pass = 0; pass < current.length * 2 + 1; pass++) {
   const remaining = conflictsOf(current);
   if (!remaining.length) break;
   let repaired = false;
   for (const label of remaining) {
    if (tryAdjustTarget(label) || tryRelocate(label) || routeAroundGlyphs(label)) {
     repaired = true;
     break;
    }
   }
   if (!repaired) break;
  }
   return current;
  };
  let labels = placeLabels(null);
  let labelReservedBox = null;
 let overseasBox = null;
 let overseasOverview = false;
 let overseasCountries = [];
 let overseasCorner = null;
 let overseasCells = [];
 let overseasPanel = null;
 if (overseasText) {
  if (world || report.footprints.overseas.some((entry) => detailByCountry.has(canonCountry(entry.country)))) {
   const labelBoxes = labels.map(({ box }) => ({
    box: { left: box.left - 2, right: box.right + 2, top: box.top - 2, bottom: box.bottom + 2 },
    weight: 5,
   }));
   const leaderBoxes = labels
    .map(({ city, leader, target }) => {
     if (leader === false || !target) return null;
     const ax = target.x;
     const ay = target.y;
     if (Math.hypot(ax - city.x, ay - city.y) <= 7) return null;
     return {
      box: {
       left: Math.min(city.x, ax) - 2,
       right: Math.max(city.x, ax) + 2,
       top: Math.min(city.y, ay) - 2,
       bottom: Math.max(city.y, ay) + 2,
      },
      weight: 4,
     };
    })
    .filter(Boolean);
   const obstacles = [
    ...base.cityBoxes.map((box) => ({ box, weight: 2.2 })),
    ...markerObstacles.map((box) => ({ box, weight: 9 })),
    ...labelBoxes,
    ...leaderBoxes,
    ...(credit ? [{ box: credit, weight: 100, hard: true }] : []),
   ];
   const overview = placeOverseasLocator(ctx, report, world, palette, width, height, obstacles, {
    margin: 16,
   });
   if (overview) {
    overseasBox = overview.box;
    overseasOverview = true;
    overseasCountries = overview.countries;
    overseasCorner = overview.corner;
    overseasCells = overview.cells;
    overseasPanel = overview.panel;
   }
  }
  if (!overseasOverview) overseasBox = nationalKey(ctx, report, { x: 0, y: 0 }, true);
  canvas._overseasDrawn = true;
  canvas._overseasOverview = overseasOverview;
  canvas._overseasCorner = overseasCorner;
  canvas._overseasCells = overseasCells;
  canvas._overseasPanel = overseasPanel;
  canvas._overseasInfo = overseasBox
   ? {
      box: overseasBox,
      overview: overseasOverview,
      countries: overseasCountries,
      corner: overseasCorner,
      cells: overseasCells,
      panel: overseasPanel,
     }
   : null;
  if (overseasBox) {
   labelReservedBox = overseasBox;
   labels = placeLabels(overseasBox);
  }
 }
 labels = resolveLeaderConflicts(labels, labelReservedBox);
 if (!interactive && exportPlaces.length) {
  const pad = Math.max(2, exportPlaceRadius + 1.5);
  const blocked = [credit, overseasBox, ...labels.map((label) => label.box)].filter(Boolean).map((box) => ({
   left: box.left - pad,
   right: box.right + pad,
   top: box.top - pad,
   bottom: box.bottom + pad,
  }));
  const visible = exportPlaces.filter(
   (point) =>
    !blocked.some(
     (box) => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom,
    ),
  );
  ctx.save();
  ctx.fillStyle = palette.accent;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(0.8, exportPlaceRadius * 0.42);
  for (const point of visible) {
   ctx.beginPath();
   ctx.arc(point.x, point.y, exportPlaceRadius, 0, 2 * Math.PI);
   ctx.fill();
   ctx.stroke();
  }
  ctx.restore();
  exportPlaces = visible;
 }
  // Keep exported leaders out of the actual glyph boxes (not the larger
  // collision/hit frame), so a leader can approach the text gap while staying
  // masked from other city names, the attribution and the overseas panel.
  if (!interactive) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  for (const { glyphs } of labels) {
   for (const glyph of glyphs || []) {
    ctx.rect(glyph.left, glyph.top, glyph.right - glyph.left, glyph.bottom - glyph.top);
   }
  }
  if (credit) ctx.rect(credit.left, credit.top, credit.right - credit.left, credit.bottom - credit.top);
  if (overseasBox) {
   ctx.rect(
    overseasBox.left,
    overseasBox.top,
    overseasBox.right - overseasBox.left,
    overseasBox.bottom - overseasBox.top,
   );
  }
  ctx.clip('evenodd');
 }
 for (const label of labels) {
  const { city, target } = label;
  if (label.leader === false) continue;
  if (!target) continue;
  const ax = target.x;
  const ay = target.y;
 if (Math.hypot(ax - city.x, ay - city.y) <= 7) continue;
  ctx.beginPath();
  const path = label.leaderPath?.length >= 2 ? label.leaderPath : null;
  if (path) {
   ctx.moveTo(path[0].x, path[0].y);
   for (let index = 1; index < path.length; index++) ctx.lineTo(path[index].x, path[index].y);
  } else {
   ctx.moveTo(city.x, city.y);
   ctx.lineTo(ax, ay);
  }
  ctx.globalAlpha = 0.9;
  strokeMapLeader(ctx, palette.iceInk || '#236F95', interactive ? (width < 500 ? 1.5 : 2.2) : 2.8);
  ctx.globalAlpha = 1;
 }
 if (!interactive) ctx.restore();
 for (const label of labels) {
  const { city, layout, box } = label;
  ctx.lineWidth = interactive ? (width < 500 ? 2.5 : 3.5) : 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = interactive && palette.surface ? palette.surface : 'rgba(255,255,255,0.96)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const nf = layout.nameFont;
  const sf = layout.secondFont;
  const pad = layout.pad;
  if (layout.secondLine) {
   ctx.font = nf;
   ctx.fillStyle = palette.dark || '#0D2A44';
   ctx.strokeText?.(city.name, box.left + pad, box.top + 6);
   ctx.fillText(city.name, box.left + pad, box.top + 6);
   ctx.font = sf;
   ctx.fillStyle = (interactive && palette.muted) || palette.iceInk || '#236F95';
   ctx.strokeText?.(layout.secondLine, box.left + pad, box.top + 6 + Math.round(layout.nameSize * 1.2) + 2);
   ctx.fillText(layout.secondLine, box.left + pad, box.top + 6 + Math.round(layout.nameSize * 1.2) + 2);
  } else {
   ctx.font = nf;
   ctx.fillStyle = palette.dark || '#0D2A44';
   ctx.strokeText?.(
    city.name,
    box.left + pad,
    box.top + (layout.h - Math.round(layout.nameSize * 1.2)) / 2 - 1,
   );
   ctx.fillText(city.name, box.left + pad, box.top + (layout.h - Math.round(layout.nameSize * 1.2)) / 2 - 1);
  }
 }
 ctx.textAlign = 'left';
 ctx.textBaseline = 'alphabetic';
 const info = {
  width,
  height,
  markerRadius,
  nameSize: baseNameSize,
  secondSize: baseSecondSize,
  leaderGap,
  point: base.point,
  frameBounds: base.frameBounds,
  markers: located.map((city) => ({
   name: city.name,
   x: city.x,
   y: city.y,
   monthsText: city.monthText,
   days: city.days,
   secondLine: city.secondLine,
   radius: markerRadius,
  })),
  labels: labels.map((label) => ({
   name: label.city.name,
   x: label.city.x,
   y: label.city.y,
   box: label.box,
   secondLine: label.city.secondLine,
   fontSize: label.layout.nameSize,
   secondFontSize: label.layout.secondSize,
   leader: label.leader !== false,
   direct: label.leader === false,
   leaderEnd: label.leader === false ? null : label.target || null,
   leaderPath: label.leaderPath || null,
   repositioned: Boolean(label.repositioned),
   targetAdjusted: Boolean(label.targetAdjusted),
   orderAdjusted: Boolean(label.orderAdjusted),
   glyphBoxes: label.glyphs || [],
  })),
  index: [],
  direct: labels.filter((label) => label.leader === false).map((label) => label.city.name),
  offMap,
  totalCities: located.length,
  placeDots: interactive ? [] : exportPlaces.map((point) => ({ x: point.x, y: point.y })),
  placeDotRadius: interactive ? 0 : exportPlaceRadius,
  overseas: overseasBox
   ? {
      box: overseasBox,
      overview: overseasOverview,
      countries: overseasCountries,
      corner: overseasCorner,
      cells: overseasCells,
      panel: overseasPanel,
     }
   : null,
 };
 canvas._footprintInfo = info;
 return info;
}

// Interactive global footprint panel: a standalone overview of visited overseas
// countries/regions. It reuses the same report entries, world boundary matcher
// and projection as the annual PNG locator, without touching PNG data or options.
// Entries without coordinates or a matching world polygon stay listed by the
// caller; they are never dropped from the review.
export function drawOverseasFootprintMap(
 canvas,
 report,
 world,
 palette = annualV3Palette('national'),
 { width = 1120, height = 680, pixelRatio = 1, padding = 24, fontSize = 22 } = {},
) {
 canvas.width = Math.round(width * pixelRatio);
 canvas.height = Math.round(height * pixelRatio);
 const ctx = canvas.getContext('2d');
 if (pixelRatio !== 1 && typeof ctx.scale === 'function') ctx.scale(pixelRatio, pixelRatio);
 ctx.fillStyle = palette.canvas || '#F5FBF8';
 ctx.fillRect(0, 0, width, height);
 const entries = Array.isArray(report?.footprints?.overseas) ? report.footprints.overseas : [];
 const matchedGroups = overseasLocatorGroups(report, world).filter((group) => group.shapes.length);
 const groups = matchedGroups.length
  ? [...matchedGroups, ...unmatchedOverseasGroups(report, matchedGroups)]
  : [];
 if (!groups.length) {
  const fallback = v3OverseasText(report) || '暂无境外地图边界';
  const lines = wrapLocatorText(ctx, fallback, Math.max(120, width - padding * 2), fontSize, 600);
  ctx.font = `600 ${fontSize}px ${mapFont}`;
  ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineHeight = Math.round(fontSize * 1.4);
  const start = height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => ctx.fillText(line, width / 2, start + index * lineHeight));
  return {
   width,
   height,
   countries: [],
   cells: [],
   missing: entries.map((entry) => entry.label || entry.country || ''),
  };
 }
 // Unlike the national map this canvas is scaled to its CSS width after drawing.
 const displayWidth = canvas.clientWidth || width;
 const targetName = Math.round((cityLabelSize(displayWidth) * width) / displayWidth);
 const drawCountry = (group, cell) => {
  const { country: label, shapes, bounds } = group;
  const single = groups.length === 1;
  const detail = overseasGroupDetail(report, group);
  const available = Math.max(40, cell.width - 20);
  const minMap = single ? 120 : Math.min(64, cell.height * 0.4);
  const maxLabelH = Math.max(36, cell.height - minMap);
  let nameMax = Math.max(single ? 42 : 36, targetName);
  let detailMax = Math.round(nameMax * 0.76);
  let layout;
  for (;;) {
   const pair = fitLocatorSameLine(
    ctx,
    label || '',
    detail,
    available,
    nameMax,
    detailMax,
    single ? 20 : 12,
    single ? 14 : 9,
   );
   const topPad = single ? 12 : 8;
   const bottomPad = single ? 6 : 5;
   if (!pair.overflow) {
    const lineH = Math.max(Math.round(pair.nameSize * 1.2), detail ? Math.round(pair.detailSize * 1.25) : 0);
    layout = {
     sameLine: true,
     nameSize: pair.nameSize,
     detailSize: pair.detailSize,
     nameW: pair.nameW,
     gap: pair.gap,
     lineH,
     topPad,
     bottomPad,
     nameLineH: lineH,
     detailLineH: lineH,
     between: 0,
     labelH: topPad + lineH + bottomPad,
    };
   } else {
    const name = fitLocatorLines(ctx, label || '', available, pair.nameSize, single ? 20 : 12, 700);
    const detailFit = fitLocatorLines(ctx, detail, available, pair.detailSize, single ? 14 : 9, 600);
    const nameLineH = Math.round(name.size * 1.2);
    const detailLineH = detailFit.lines.length ? Math.round(detailFit.size * 1.25) : 0;
    const between = detailFit.lines.length ? (single ? 1 : 3) : 0;
    layout = {
     sameLine: false,
     name,
     detailFit,
     topPad,
     bottomPad,
     between,
     nameLineH,
     detailLineH,
     labelH:
      topPad + name.lines.length * nameLineH + between + detailFit.lines.length * detailLineH + bottomPad,
    };
    layout.nameSize = name.size;
    layout.detailSize = detailFit.size;
   }
   if (layout.labelH <= maxLabelH) break;
   if (nameMax <= (single ? 24 : 13) && detailMax <= (single ? 16 : 10)) break;
   nameMax = Math.max(single ? 24 : 13, nameMax - 2);
   detailMax = Math.max(single ? 16 : 10, detailMax - 1);
  }
  const labelH = layout.labelH;
  const mapRect = {
   x: cell.x,
   y: cell.y + labelH,
   width: cell.width,
   height: Math.max(20, cell.height - labelH),
  };
  ctx.save();
  ctx.fillStyle = palette.soft || '#E0F0E9';
  ctx.strokeStyle = palette.line || '#8CBDB0';
  ctx.lineWidth = 1;
  roundLocatorRect(ctx, cell.x, cell.y, cell.width, cell.height, 12);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const labelX = cell.x + 10;
  if (layout.sameLine) {
   const centerY = cell.y + layout.topPad + layout.lineH / 2;
   ctx.textBaseline = 'middle';
   ctx.lineJoin = 'round';
   ctx.lineWidth = Math.max(3, Math.round(layout.nameSize * 0.16));
   ctx.strokeStyle = palette.surface || '#FFFFFF';
   ctx.font = `700 ${layout.nameSize}px ${mapFont}`;
   ctx.strokeText?.(label || '', labelX, centerY);
   ctx.fillStyle = palette.dark || palette.navy || '#0D2A44';
   ctx.fillText(label || '', labelX, centerY);
   if (detail) {
    const detailX = labelX + layout.nameW + layout.gap;
    ctx.font = `600 ${layout.detailSize}px ${mapFont}`;
    ctx.lineWidth = Math.max(2, Math.round(layout.detailSize * 0.16));
    ctx.strokeText?.(detail, detailX, centerY);
    ctx.fillStyle = palette.muted || palette.iceInk || palette.dark || '#4A6B66';
    ctx.fillText(detail, detailX, centerY);
   }
   ctx.textBaseline = 'top';
  } else {
   let headerY = cell.y + layout.topPad;
   ctx.font = `700 ${layout.name.size}px ${mapFont}`;
   ctx.fillStyle = palette.dark || palette.navy || '#0D2A44';
   layout.name.lines.forEach((line) => {
    ctx.fillText(line, labelX, headerY);
    headerY += layout.nameLineH;
   });
   if (layout.detailFit.lines.length) {
    headerY += layout.between;
    ctx.font = `600 ${layout.detailFit.size}px ${mapFont}`;
    ctx.fillStyle = palette.muted || palette.iceInk || palette.dark || '#4A6B66';
    layout.detailFit.lines.forEach((line) => {
     ctx.fillText(line, labelX, headerY);
     headerY += layout.detailLineH;
    });
   }
  }
  let markers = [];
  if (shapes?.length && bounds) {
   const radius = Math.min(10, Math.max(3, Math.min(mapRect.width, mapRect.height) * 0.022));
   const frame = mapFrame(ctx, bounds, { ...mapRect, padding: radius * 1.3 + 3 });
   ctx.save();
   ctx.beginPath();
   ctx.rect(mapRect.x + 2, mapRect.y + 2, mapRect.width - 4, mapRect.height - 4);
   ctx.clip();
   frame.trace(shapes);
   ctx.fillStyle = palette.accent;
   ctx.fill('evenodd');
   ctx.strokeStyle = palette.paper || '#F0FAF6';
   ctx.lineWidth = 1.2;
   ctx.stroke();
   markers = drawVisitPoints(ctx, frame, group, radius);
   ctx.restore();
  } else {
   ctx.font = `600 ${Math.max(12, Math.min(22, Math.round(mapRect.height * 0.2)))}px ${mapFont}`;
   ctx.textAlign = 'center';
   ctx.textBaseline = 'middle';
   ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
   ctx.fillText('暂无地图边界', mapRect.x + mapRect.width / 2, mapRect.y + mapRect.height / 2);
  }
  ctx.restore();
  return {
   country: label,
   name: label,
   detail,
   bounds,
   markers,
   months: group.months,
   days: group.days,
   nameSize: layout.nameSize,
   detailSize: layout.detailSize,
   sameLine: layout.sameLine,
   labelLines: layout.sameLine ? 1 : layout.name.lines.length + layout.detailFit.lines.length,
   labelH,
   box: { x: cell.x, y: cell.y, width: cell.width, height: cell.height },
  };
 };
 const cells = [];
 if (groups.length === 1) {
  const cell = {
   x: padding,
   y: padding,
   width: width - padding * 2,
   height: height - padding * 2,
  };
  cells.push(drawCountry(groups[0], cell));
 } else {
  const cols = groups.length <= 4 ? 2 : 3;
  const rows = Math.ceil(groups.length / cols);
  const gap = 12;
  const cellW = (width - padding * 2 - gap * (cols - 1)) / cols;
  const cellH = (height - padding * 2 - gap * (rows - 1)) / rows;
  groups.forEach((group, index) => {
   const col = index % cols;
   const row = Math.floor(index / cols);
   const cell = {
    x: padding + col * (cellW + gap),
    y: padding + row * (cellH + gap),
    width: cellW,
    height: cellH,
   };
   cells.push(drawCountry(group, cell));
  });
 }
 if (groups.length > 1) {
  ctx.font = `600 15px ${mapFont}`;
  ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('各国独立比例', width - padding, height - 6);
 }
 return {
  width,
  height,
  countries: groups.map((group) => group.country),
  cells,
  missing: entries
   .filter((entry) => !groups.some((group) => group.country === canonCountry(entry.country || '')))
   .map((entry) => entry.label || entry.country || ''),
 };
}
