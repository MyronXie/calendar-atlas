import { shortRegionName } from './geo.js';
import { smallCountryGeometry } from './small-country-geometry.js';
import { highlightLabelColor, palettes } from './appearance.js';
import {
 cityKey,
 layoutMapLabels,
 shanghaiDistricts,
 shanghaiCoreDistricts,
 shanghaiCoreAnchors,
 shanghaiCorePlaces,
 shanghaiMapPlaces,
 shanghaiMetroLayers,
 projectionY,
 polygons,
 project,
 wgsPoint,
 projectPolygons,
 formatVisitMonths,
 reportCrossesYears,
 reportIncludeYear,
 annualV3Palette,
 nationalKey,
 v3OverseasText,
 v3DrawShanghaiTopLabels,
 strokeMapLeader,
} from './map-shared.js';
import { countryNames, countryNamesByEnglish, canonCountry } from './country-names.js';
export {
 cityKey,
 mapAttribution,
 layoutMapLabels,
 shanghaiName,
 shanghaiDistricts,
 shanghaiCoreDistricts,
 shanghaiCoreAnchors,
 shanghaiCorePlaces,
 shanghaiViewDistricts,
 shanghaiMapPlaces,
 shanghaiMetroLayers,
} from './map-shared.js';

const projectedPaths = (feature, convert = project) => projectPolygons(polygons(feature), convert);
const southChinaSeaOutline = (feature) => feature.properties.adcode === '100000_JD';
const southChinaSeaPoint = (lon, lat) => lat < 17.65 || (lon > 116.5 && lon < 117 && lat > 20.5 && lat < 21);
const withoutSouthChinaSea = (feature) =>
 southChinaSeaOutline(feature)
  ? []
  : polygons(feature).filter((poly) => poly[0].some(([lon, lat]) => !southChinaSeaPoint(lon, lat)));

function mapBounds(shapes) {
 let west = Infinity,
  south = Infinity,
  east = -Infinity,
  north = -Infinity;
 for (const paths of shapes)
  for (const poly of paths)
   for (const ring of poly)
    for (const [x, y] of ring) {
     west = Math.min(west, x);
     east = Math.max(east, x);
     south = Math.min(south, y);
     north = Math.max(north, y);
    }
 return [west, south, east, north];
}

function mapFrame(ctx, [west, south, east, north], { x = 0, y = 0, width, height, padding = 0 }) {
 const scale = Math.min((width - 2 * padding) / (east - west), (height - 2 * padding) / (north - south));
 const pixelX = (lon) => x + width / 2 + (lon - (west + east) / 2) * scale;
 const pixelY = (lat) => y + height / 2 - (lat - (north + south) / 2) * scale;
 function trace(paths) {
  ctx.beginPath();
  for (const poly of paths)
   for (const ring of poly) {
    for (let i = 0; i < ring.length; i++) {
     const [x, y] = ring[i];
     const px = pixelX(x),
      py = pixelY(y);
     if (i === 0) ctx.moveTo(px, py);
     else ctx.lineTo(px, py);
    }
    ctx.closePath();
   }
 }
 function traceLines(lines) {
  ctx.beginPath();
  for (const line of lines) {
   for (let i = 0; i < line.length; i++) {
    const [x, y] = line[i];
    if (i === 0) ctx.moveTo(pixelX(x), pixelY(y));
    else ctx.lineTo(pixelX(x), pixelY(y));
   }
  }
 }
 return { trace, traceLines, pixelX, pixelY, point: (lon, lat) => [pixelX(lon), pixelY(projectionY(lat))] };
}

const mapFont = 'system-ui,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
function worldFeatureCountryName(feature) {
 const props = feature?.properties || {};
 const code = String(props['ISO3166-1-Alpha-2'] || props.ISO_A2 || props.iso_a2 || '').toUpperCase();
 if (code && countryNames[code]) return countryNames[code];
 for (const raw of [props.name, props.NAME, props.ADMIN, props.NAME_ZH]) {
  if (!raw) continue;
  if (countryNamesByEnglish[raw]) return countryNamesByEnglish[raw];
  const canonical = canonCountry(raw);
  if (countryNamesByEnglish[canonical]) return countryNamesByEnglish[canonical];
  if (canonical) return canonical;
 }
 return '';
}
const detailByCountry = new Map(
 Object.entries(smallCountryGeometry).map(([code, geometry]) => [countryNames[code], geometry]),
);
function overseasLocatorGroups(report, world) {
 const entries = Array.isArray(report?.footprints?.overseas) ? report.footprints.overseas : [];
 const features = Array.isArray(world?.features) ? world.features : [];
 if (!entries.length) return [];
 const byCountry = new Map();
 for (const entry of entries) {
  const raw = String(entry?.country || '').trim();
  if (!raw) continue;
  const target = canonCountry(raw);
  if (!target || target === '中国') continue;
  if (byCountry.has(target)) {
   byCountry.get(target).entries.push(entry);
   continue;
  }
  const feature = features.find(
   (item) => String(item?.properties?.name || '').trim() === raw || worldFeatureCountryName(item) === target,
  );
  const detail = detailByCountry.get(target);
  byCountry.set(target, {
   country: target,
   feature: detail ? { geometry: detail } : feature,
   detail,
   entries: [entry],
  });
 }
 return [...byCountry.values()].filter((group) => group.feature).map(prepareCountry);
}
const bboxArea = (box) => Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1]);
const bboxGap = (a, b) => Math.max(0, Math.max(a[0] - b[2], b[0] - a[2]), Math.max(a[1] - b[3], b[1] - a[3]));
// A country's tiny outlying islands or overseas territories can make its
// bounding box many times larger than the mainland. Keep the main cluster so
// the locator spends its pixels on the recognizable outline instead.
function compactCountryShapes(shapes, points) {
 if (shapes.length <= 1) return shapes;
 const boxes = shapes
  .map((polygon) => ({ polygon, box: mapBounds([[polygon]]) }))
  .sort((a, b) => bboxArea(b.box) - bboxArea(a.box));
 const main = boxes[0];
 const span = Math.max(main.box[2] - main.box[0], main.box[3] - main.box[1], 0.5);
 const gap = span * 0.15;
 const minimumArea = bboxArea(main.box) * 0.01;
 const kept = [main];
 for (const point of points) {
  const box = [...point, ...point];
  const nearest = boxes.reduce((best, item) =>
   bboxGap(item.box, box) < bboxGap(best.box, box) ? item : best,
  );
  if (!kept.includes(nearest)) kept.push(nearest);
 }
 const rest = boxes.filter((item) => !kept.includes(item) && bboxArea(item.box) >= minimumArea);
 let changed = true;
 while (changed) {
  changed = false;
  for (let index = rest.length - 1; index >= 0; index--) {
   const item = rest[index];
   if (kept.some((keptItem) => bboxGap(item.box, keptItem.box) <= gap)) {
    kept.push(item);
    rest.splice(index, 1);
    changed = true;
   }
  }
 }
 return kept.map((item) => item.polygon);
}
// Standalone overseas page maps unwrap longitudes across the international date
// line and keep the main landmass cluster, so countries with far-flung islands
// or territories (Russia, Fiji, New Zealand, Kiribati, USA) still fill the frame.
function antimeridianCountryShapes(feature) {
 const shapes = projectPolygons(polygons(feature))
  .map((polygon) =>
   polygon.map((ring) => {
    const unwrapped = [];
    let previous = null;
    for (const [lon, lat] of ring) {
     if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
     let x = lon;
     if (previous !== null) {
      while (x - previous > 180) x -= 360;
      while (x - previous < -180) x += 360;
     }
     unwrapped.push([x, lat]);
     previous = x;
    }
    return unwrapped;
   }),
  )
  .filter((polygon) => polygon.length && polygon[0].length >= 3);
 if (!shapes.length) return [];
 const boxes = shapes.map((polygon) => ({ polygon, box: mapBounds([[polygon]]) }));
 const anchor = boxes.reduce((best, item) => (bboxArea(item.box) > bboxArea(best.box) ? item : best));
 const anchorLon = (anchor.box[0] + anchor.box[2]) / 2;
 return boxes.map(({ polygon, box }) => {
  const center = (box[0] + box[2]) / 2;
  const shift = center - anchorLon > 180 ? -360 : anchorLon - center > 180 ? 360 : 0;
  return shift ? polygon.map((ring) => ring.map(([lon, lat]) => [lon + shift, lat])) : polygon;
 });
}
function prepareCountry(group) {
 const all = antimeridianCountryShapes(group.feature);
 if (!all.length) return { ...group, shapes: [] };
 const [west, , east] = mapBounds([all]);
 const center = (west + east) / 2;
 const unique = new Map();
 const { months, days } = overseasVisitStats(group.entries);
 for (const entry of group.entries) {
  if (entry.precision && entry.precision !== 'exact') continue;
  for (const p of Array.isArray(entry.points) ? entry.points : [entry]) {
   if (
    !p ||
    (p.precision && p.precision !== 'exact') ||
    !Number.isFinite(p.lon) ||
    Math.abs(p.lon) > 180 ||
    !Number.isFinite(p.lat) ||
    Math.abs(p.lat) >= 90
   )
    continue;
   const x = p.lon + 360 * Math.round((center - p.lon) / 360);
   unique.set(x + ',' + p.lat, [x, projectionY(p.lat)]);
  }
 }
 const points = [...unique.values()];
 const shapes = group.detail ? all : compactCountryShapes(all, points);
 const [w, s, e, n] = mapBounds([shapes, [[points]]]);
 const dx = Math.max((e - w) * 0.04, 1e-7),
  dy = Math.max((n - s) * 0.04, 1e-7);
 return {
  ...group,
  shapes,
  points,
  bounds: [w - dx, s - dy, e + dx, n + dy],
  months,
  days,
 };
}
function overseasVisitStats(entries) {
 const months = new Map();
 const days = new Set();
 let hasDays = false;
 let summedDays = 0;
 for (const entry of entries) {
  for (const month of Array.isArray(entry?.months) ? entry.months : []) {
   const year = Number(month?.year);
   const monthNumber = Number(month?.month);
   if (!Number.isInteger(year) || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12)
    continue;
   months.set(year * 12 + monthNumber - 1, { year, month: monthNumber });
  }
  if (Array.isArray(entry?.dayList)) {
   hasDays = true;
   for (const day of entry.dayList) {
    const value = Number(day);
    if (Number.isFinite(value)) days.add(value);
   }
  } else if (Number.isFinite(entry?.days)) {
   hasDays = true;
   summedDays += entry.days;
  }
 }
 return {
  months: [...months.values()].sort((a, b) => a.year - b.year || a.month - b.month),
  days: hasDays ? days.size + summedDays : null,
 };
}
function unmatchedOverseasGroups(report, matched) {
 const entries = Array.isArray(report?.footprints?.overseas) ? report.footprints.overseas : [];
 const covered = new Set(matched.map((group) => group.country));
 const byCountry = new Map();
 for (const entry of entries) {
  const raw = String(entry?.country || '').trim();
  if (!raw) continue;
  const target = canonCountry(raw);
  if (!target || target === '中国' || covered.has(target)) continue;
  if (!byCountry.has(target))
   byCountry.set(target, {
    country: target,
    entries: [],
    shapes: [],
    bounds: null,
    detail: null,
    points: [],
   });
  byCountry.get(target).entries.push(entry);
 }
 return [...byCountry.values()].map((group) => ({ ...group, ...overseasVisitStats(group.entries) }));
}
function overseasGroupDetail(report, group) {
 return [
  formatVisitMonths(group.months, { includeYear: reportIncludeYear(report, group.months) }),
  Number.isFinite(group.days) ? group.days + '天' : '',
 ]
  .filter(Boolean)
  .join(' · ');
}
function fitLocatorTextSize(ctx, text, maxWidth, maxSize, minSize, weight) {
 let size = Math.max(minSize, Math.round(maxSize));
 ctx.font = `${weight} ${size}px ${mapFont}`;
 while (size > minSize && ctx.measureText(text).width > maxWidth) {
  size -= 1;
  ctx.font = `${weight} ${size}px ${mapFont}`;
 }
 return size;
}
function fitLocatorLines(ctx, text, maxWidth, maxSize, minSize, weight) {
 const clean = String(text ?? '');
 if (!clean) return { size: Math.round(maxSize), lines: [] };
 let size = fitLocatorTextSize(ctx, clean, maxWidth, maxSize, minSize, weight);
 let lines = [clean];
 if (ctx.measureText(clean).width > maxWidth) {
  lines = wrapLocatorText(ctx, clean, maxWidth, size, weight);
  while (lines.length > 2 && size > minSize) {
   size -= 1;
   ctx.font = `${weight} ${size}px ${mapFont}`;
   lines = wrapLocatorText(ctx, clean, maxWidth, size, weight);
  }
 }
 return { size, lines };
}
function fitLocatorSameLine(ctx, nameText, detailText, maxWidth, nameMax, detailMax, minName, minDetail) {
 const name = String(nameText || '');
 const detail = String(detailText || '');
 let nameSize = Math.max(minName, Math.round(nameMax));
 let detailSize = Math.max(minDetail, Math.round(detailMax));
 const measure = () => {
  ctx.font = `700 ${nameSize}px ${mapFont}`;
  const nameW = ctx.measureText(name).width;
  let detailW = 0;
  if (detail) {
   ctx.font = `600 ${detailSize}px ${mapFont}`;
   detailW = ctx.measureText(detail).width;
  }
  const gap = detail ? Math.max(4, Math.round(nameSize * 0.22)) : 0;
  return { nameW, detailW, gap, total: nameW + gap + detailW };
 };
 let measured = measure();
 while (measured.total > maxWidth && (nameSize > minName || detailSize > minDetail)) {
  if (nameSize > minName) nameSize -= 1;
  if (detailSize > minDetail) detailSize -= 1;
  measured = measure();
 }
 while (measured.total > maxWidth && (nameSize > 8 || detailSize > 8)) {
  if (nameSize > 8) nameSize -= 1;
  if (detailSize > 8) detailSize -= 1;
  measured = measure();
 }
 return {
  nameSize,
  detailSize: detail ? detailSize : 0,
  nameW: measured.nameW,
  detailW: measured.detailW,
  gap: measured.gap,
  overflow: measured.total > maxWidth,
 };
}
function drawVisitPoints(ctx, frame, group, radius) {
 return group.points.map(([lon, y]) => {
  const x = frame.pixelX(lon),
   py = frame.pixelY(y);
  ctx.beginPath();
  ctx.arc(x, py, radius, 0, 2 * Math.PI);
  ctx.fillStyle = '#DF482C';
  ctx.fill();
  ctx.lineWidth = Math.max(1, radius * 0.32);
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  return { x, y: py };
 });
}
function wrapLocatorText(ctx, value, maxWidth, size, weight) {
 ctx.font = weight + ' ' + size + 'px ' + mapFont;
 const items = String(value).split('、').filter(Boolean);
 const lines = [];
 let line = '';
 const pushText = (text) => {
  for (const token of Array.from(text)) {
   if (line && ctx.measureText(line + token).width > maxWidth) {
    lines.push(line);
    line = '';
   }
   line += token;
  }
 };
 items.forEach((item, index) => {
  const token = item + (index < items.length - 1 ? '、' : '');
  if (line && ctx.measureText(line + token).width > maxWidth) {
   lines.push(line);
   line = '';
  }
  if (line || ctx.measureText(token).width <= maxWidth) line += token;
  else pushText(token);
 });
 if (line) lines.push(line);
 if (lines.length > 4) {
  ctx.font = weight + ' ' + size + 'px ' + mapFont;
  let last = lines[3];
  while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
  lines.splice(4, lines.length - 4, last + '…');
 }
 return lines.length ? lines : [''];
}
function buildOverseasLocatorPlan(
 ctx,
 report,
 world,
 width,
 height,
 { margin = 16, maxWidth = 360, minWidth = 260, maxSingleMapHeight = 176 } = {},
) {
 const text = v3OverseasText(report);
 if (!text) return null;
 const matchedGroups = overseasLocatorGroups(report, world).filter((group) => group.shapes.length);
 if (!matchedGroups.length) return null;
 const matched = [...matchedGroups, ...unmatchedOverseasGroups(report, matchedGroups)];
 const multi = matched.length > 1;
 const pad = 12,
  titleSize = 22,
  titleTop = pad,
  mapTop = titleTop + titleSize + 7;
 const panelW = Math.min(maxWidth, Math.max(minWidth, Math.round(width * 0.34)));
 const innerW = panelW - pad * 2;
 const maxMapAreaH = Math.max(72, height - margin * 2 - pad * 2 - titleSize - 7 - 7 + 2);
 const titleNote = multi ? '各国独立比例' : '';
 const makeLabel = (group, cellWidth, nameMax, detailMax) => {
  const textPad = multi ? 7 : 10;
  const maxTextWidth = Math.max(24, cellWidth - textPad * 2);
  const nameText = group.country || '';
  const detailText = overseasGroupDetail(report, group);
  const pair = fitLocatorSameLine(
   ctx,
   nameText,
   detailText,
   maxTextWidth,
   nameMax,
   detailMax,
   multi ? 11 : 18,
   multi ? 9 : 13,
  );
  const topPad = multi ? 8 : 11;
  const bottomPad = multi ? 5 : 6;
  if (!pair.overflow) {
   const lineH = Math.max(
    Math.round(pair.nameSize * 1.2),
    detailText ? Math.round(pair.detailSize * 1.25) : 0,
   );
   return {
    name: { size: pair.nameSize, lines: [nameText] },
    detail: { size: pair.detailSize, lines: detailText ? [detailText] : [] },
    nameText,
    detailText,
    sameLine: true,
    lineH,
    gap: pair.gap,
    nameLineH: lineH,
    detailLineH: lineH,
    topPad,
    between: 0,
    bottomPad,
    labelH: topPad + lineH + bottomPad,
   };
  }
  const name = fitLocatorLines(ctx, nameText, maxTextWidth, pair.nameSize, multi ? 11 : 18, 700);
  const detail = fitLocatorLines(ctx, detailText, maxTextWidth, pair.detailSize, multi ? 9 : 13, 600);
  const nameLineH = Math.round(name.size * 1.2);
  const detailLineH = detail.lines.length ? Math.round(detail.size * 1.25) : 0;
  const between = detail.lines.length ? (multi ? 1 : 2) : 0;
  const labelH =
   topPad + name.lines.length * nameLineH + between + detail.lines.length * detailLineH + bottomPad;
  return {
   name,
   detail,
   nameText,
   detailText,
   sameLine: false,
   lineH: Math.max(nameLineH, detailLineH),
   gap: 0,
   nameLineH,
   detailLineH,
   topPad,
   between,
   bottomPad,
   labelH,
  };
 };
 const cells = [];
 let mapAreaH = 0;
 if (!multi) {
  const group = matched[0];
  const bounds = group.bounds;
  const aspect = Math.max(
   0.25,
   Math.min(4.2, (bounds[2] - bounds[0]) / Math.max(0.0001, bounds[3] - bounds[1])),
  );
  const maxHeaderH = Math.max(36, maxMapAreaH - 72);
  let nameMax = 32,
   detailMax = 26,
   labelPlan;
  for (;;) {
   labelPlan = makeLabel(group, innerW, nameMax, detailMax);
   if (labelPlan.labelH <= maxHeaderH || (nameMax <= 20 && detailMax <= 14)) break;
   nameMax -= 1;
   detailMax -= 1;
  }
  let mapH = Math.max(54, Math.min(maxSingleMapHeight, maxMapAreaH - labelPlan.labelH));
  if (mapH * aspect > innerW - 8) mapH = (innerW - 8) / aspect;
  mapH = Math.max(54, mapH);
  const cellH = labelPlan.labelH + mapH + 6;
  mapAreaH = cellH;
  cells.push({
   group,
   x: 0,
   y: 0,
   width: innerW,
   height: cellH,
   bounds,
   label: group.country,
   detail: labelPlan.detailText,
   labelPlan,
  });
 } else {
  const count = matched.length;
  const cols = count === 2 ? 2 : count <= 4 ? 2 : count <= 9 ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const cellGap = count === 2 ? 8 : 6;
  const cellW = (innerW - cellGap * (cols - 1)) / cols;
  const baseH = count === 2 ? 156 : count <= 4 ? 132 : count <= 6 ? 114 : count <= 9 ? 98 : 88;
  let cellH = baseH;
  if (rows * cellH + cellGap * (rows - 1) > maxMapAreaH)
   cellH = Math.max(58, Math.floor((maxMapAreaH - cellGap * (rows - 1)) / rows));
  const allowedLabelH = Math.max(26, cellH - 34);
  let nameMax = 22,
   detailMax = 23,
   labels;
  for (;;) {
   labels = matched.map((group) => makeLabel(group, cellW, nameMax, detailMax));
   const maxLabelH = Math.max(...labels.map((label) => label.labelH));
   if (maxLabelH <= allowedLabelH || (nameMax <= 12 && detailMax <= 10)) break;
   nameMax = Math.max(12, nameMax - 1);
   detailMax = Math.max(10, detailMax - 1);
  }
  const availableCellH = Math.max(58, Math.floor((maxMapAreaH - cellGap * (rows - 1)) / rows));
  const requiredH = Math.max(...labels.map((label) => label.labelH)) + 34;
  if (requiredH > cellH) cellH = Math.min(availableCellH, requiredH);
  mapAreaH = rows * cellH + cellGap * (rows - 1);
  matched.forEach((group, index) => {
   const col = index % cols,
    row = Math.floor(index / cols);
   const labelPlan = labels[index];
   cells.push({
    group,
    x: col * (cellW + cellGap),
    y: row * (cellH + cellGap),
    width: cellW,
    height: cellH,
    bounds: group.bounds,
    label: group.country,
    detail: labelPlan.detailText,
    labelPlan,
   });
  });
 }
 const panelH = mapTop + mapAreaH + pad - 2;
 return {
  text,
  matched,
  multi,
  pad,
  panelW,
  panelH,
  titleTop,
  titleSize,
  mapTop,
  lines: [],
  cells,
  mapAreaH,
  titleNote,
  margin,
 };
}
function roundLocatorRect(ctx, x, y, width, height, radius) {
 ctx.beginPath();
 if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, width, height, radius);
 else if (typeof ctx.rect === 'function') ctx.rect(x, y, width, height);
 else {
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x, y + height);
  ctx.closePath();
 }
}
function drawOverseasLocatorPlan(ctx, plan, panelX, panelY, palette) {
 const { pad, panelW, panelH, titleSize, mapTop, cells, multi, titleNote } = plan;
 ctx.save();
 roundLocatorRect(ctx, panelX, panelY, panelW, panelH, 14);
 ctx.fillStyle = palette.surface || '#FFFFFF';
 ctx.fill();
 ctx.strokeStyle = palette.line || '#8CBDB0';
 ctx.lineWidth = 1;
 ctx.stroke();
 ctx.font = `700 ${titleSize}px ${mapFont}`;
 ctx.textAlign = 'left';
 ctx.textBaseline = 'top';
 ctx.fillStyle = palette.dark || palette.navy || '#063E3C';
 ctx.fillText('境外足迹', panelX + pad, panelY + plan.titleTop);
 if (titleNote) {
  let noteSize = 13;
  const noteRoom = Math.max(60, panelW - pad * 2 - titleSize * 4 - 10);
  ctx.font = `600 ${noteSize}px ${mapFont}`;
  while (noteSize > 10 && ctx.measureText(titleNote).width > noteRoom) {
   noteSize -= 1;
   ctx.font = `600 ${noteSize}px ${mapFont}`;
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
  ctx.fillText(titleNote, panelX + panelW - pad, panelY + plan.titleTop + 7);
  ctx.textAlign = 'left';
 }
 const mapBaseY = panelY + mapTop;
 for (const cell of cells) {
  const cellX = panelX + pad + cell.x,
   cellY = mapBaseY + cell.y;
  roundLocatorRect(ctx, cellX, cellY, cell.width, cell.height, 8);
  ctx.fillStyle = palette.soft || '#E0F0E9';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const labelX = cellX + (multi ? 7 : 10);
  if (cell.labelPlan.sameLine) {
   const centerY = cellY + cell.labelPlan.topPad + cell.labelPlan.lineH / 2;
   ctx.textBaseline = 'middle';
   ctx.lineJoin = 'round';
   ctx.strokeStyle = palette.surface || '#FFFFFF';
   ctx.font = `700 ${cell.labelPlan.name.size}px ${mapFont}`;
   ctx.lineWidth = Math.max(2.5, Math.round(cell.labelPlan.name.size * 0.16));
   ctx.strokeText?.(cell.labelPlan.nameText, labelX, centerY);
   ctx.fillStyle = palette.dark || palette.navy || '#063E3C';
   ctx.fillText(cell.labelPlan.nameText, labelX, centerY);
   if (cell.labelPlan.detailText) {
    const detailX = labelX + ctx.measureText(cell.labelPlan.nameText).width + cell.labelPlan.gap;
    ctx.font = `600 ${cell.labelPlan.detail.size}px ${mapFont}`;
    ctx.lineWidth = Math.max(2, Math.round(cell.labelPlan.detail.size * 0.16));
    ctx.strokeText?.(cell.labelPlan.detailText, detailX, centerY);
    ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
    ctx.fillText(cell.labelPlan.detailText, detailX, centerY);
   }
   ctx.textBaseline = 'top';
  } else {
   let headerY = cellY + cell.labelPlan.topPad;
   ctx.font = `700 ${cell.labelPlan.name.size}px ${mapFont}`;
   ctx.fillStyle = palette.dark || palette.navy || '#063E3C';
   cell.labelPlan.name.lines.forEach((line) => {
    ctx.fillText(line, labelX, headerY);
    headerY += cell.labelPlan.nameLineH;
   });
   if (cell.labelPlan.detail.lines.length) {
    headerY += cell.labelPlan.between;
    ctx.font = `600 ${cell.labelPlan.detail.size}px ${mapFont}`;
    ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
    cell.labelPlan.detail.lines.forEach((line) => {
     ctx.fillText(line, labelX, headerY);
     headerY += cell.labelPlan.detailLineH;
    });
   }
  }
  const credit = cell.group.detail === smallCountryGeometry.SG ? 'SG: URA · ODbL' : '';
  const creditSize = multi ? 13 : 16;
  const mapX = cellX + 4,
   mapY = cellY + cell.labelPlan.labelH + 2,
   mapW = cell.width - 8,
   mapH = cell.height - cell.labelPlan.labelH - 6 - (credit ? creditSize + 4 : 0);
  if (mapW <= 4 || mapH <= 4) continue;
  if (!cell.group.shapes?.length || !cell.bounds) {
   ctx.font = `600 ${Math.max(10, Math.min(14, Math.round(mapH * 0.28)))}px ${mapFont}`;
   ctx.textAlign = 'center';
   ctx.textBaseline = 'middle';
   ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
   ctx.fillText('暂无地图边界', mapX + mapW / 2, mapY + mapH / 2);
   ctx.textAlign = 'left';
   ctx.textBaseline = 'top';
   continue;
  }
  const frame = mapFrame(ctx, cell.bounds, {
   x: mapX,
   y: mapY,
   width: mapW,
   height: mapH,
   padding: multi ? 4 : 6,
  });
  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();
  frame.trace(cell.group.shapes);
  ctx.fillStyle = palette.accent;
  ctx.fill('evenodd');
  ctx.strokeStyle = palette.paper || '#F0FAF6';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  cell.markers = drawVisitPoints(ctx, frame, cell.group, multi ? 2.8 : 4);
  ctx.restore();
  if (credit) {
   ctx.save();
   ctx.font = `600 ${creditSize}px ${mapFont}`;
   ctx.textAlign = 'right';
   ctx.textBaseline = 'bottom';
   ctx.fillStyle = palette.muted || palette.iceInk || '#4A6B66';
   ctx.fillText(credit, mapX + mapW - 3, cellY + cell.height - 4, mapW - 6);
   ctx.restore();
  }
 }
 ctx.restore();
}
function boxOverlap(a, b) {
 return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}
function chooseLocatorCorner(panelW, panelH, width, height, obstacles = [], margin = 16) {
 const candidates = [
  ['top-left', margin, margin],
  ['top-right', width - margin - panelW, margin],
  ['bottom-left', margin, height - margin - panelH],
  ['bottom-right', width - margin - panelW, height - margin - panelH],
 ];
 let best = null;
 for (const [corner, x, y] of candidates) {
  if (x < 4 || y < 4 || x + panelW > width - 4 || y + panelH > height - 4) continue;
  const box = { left: x, top: y, right: x + panelW, bottom: y + panelH };
  let score = 0;
  for (const item of obstacles) {
   if (!item?.box || !boxOverlap(box, item.box)) continue;
   const overlapX = Math.min(box.right, item.box.right) - Math.max(box.left, item.box.left);
   const overlapY = Math.min(box.bottom, item.box.bottom) - Math.max(box.top, item.box.top);
   score += (item.hard ? 100000 : 0) + (item.weight ?? 1) * (100 + overlapX * overlapY);
  }
  if (!best || score < best.score - 0.01) best = { corner, x, y, box, score };
 }
 return (
  best || {
   corner: 'top-left',
   x: margin,
   y: margin,
   box: { left: margin, top: margin, right: margin + panelW, bottom: margin + panelH },
   score: 0,
  }
 );
}
function placeOverseasLocator(ctx, report, world, palette, width, height, obstacles = [], options = {}) {
 const plan = buildOverseasLocatorPlan(ctx, report, world, width, height, options);
 if (!plan) return null;
 const choice = chooseLocatorCorner(plan.panelW, plan.panelH, width, height, obstacles, options.margin ?? 16);
 drawOverseasLocatorPlan(ctx, plan, choice.x, choice.y, palette);
 return {
  box: {
   left: choice.x - 2,
   top: choice.y - 2,
   right: choice.x + plan.panelW + 2,
   bottom: choice.y + plan.panelH + 2,
  },
  drawBox: choice.box,
  corner: choice.corner,
  score: choice.score,
  countries: plan.matched.map((group) => group.country),
  cells: plan.cells.map((cell) => ({
   country: cell.group.country,
   bounds: cell.bounds,
   markers: cell.markers || [],
   box: [choice.x + plan.pad + cell.x, choice.y + plan.mapTop + cell.y, cell.width, cell.height],
  })),
  panel: { width: plan.panelW, height: plan.panelH },
  lines: [],
 };
}
function mapLabelLayout(ctx, labels, view, { fontSize, offset = 0, maxShift = 100, obstacles = [] }) {
 ctx.font = `600 ${fontSize}px ${mapFont}`;
 ctx.textAlign = 'center';
 ctx.textBaseline = 'middle';
 return layoutMapLabels(
  labels.map((label) => ({
   ...label,
   w: ctx.measureText(label.name).width + 9,
   h: fontSize + 5,
  })),
  view,
  { offset, maxShift, obstacles },
 );
}
function cityLabelSize(width) {
 return Math.max(14, Math.min(24, Math.round(width * 0.032 + 4)));
}

function drawMapLabelLayout(ctx, drawn, { leaders = false, halo = '#fff' } = {}) {
 if (leaders)
  for (const {
   x,
   y,
   anchor: [ax, ay],
   color,
  } of drawn) {
   ctx.beginPath();
   ctx.moveTo(ax, ay);
   ctx.lineTo(x, y);
   strokeMapLeader(ctx, color, 1);
   ctx.beginPath();
   ctx.arc(ax, ay, 2.7, 0, 2 * Math.PI);
   ctx.fillStyle = color;
   ctx.fill();
  }
 for (const { name, x, y, color } of drawn) {
  ctx.lineWidth = leaders ? 2 : 3;
  ctx.strokeStyle = halo;
  ctx.strokeText(name, x, y);
  ctx.fillStyle = color;
  ctx.fillText(name, x, y);
 }
}
function drawMapLabels(
 ctx,
 labels,
 view,
 { fontSize, leaders = false, offset = 0, maxShift = 100, halo = '#fff', obstacles = [] },
) {
 const drawn = mapLabelLayout(ctx, labels, view, { fontSize, offset, maxShift, obstacles });
 drawMapLabelLayout(ctx, drawn, { leaders, halo });
 return drawn;
}
function labelObstacles(drawn, weight, pad = 3) {
 return drawn.map((label) => ({
  box: {
   left: Math.min(label.left, label.anchor[0]) - pad,
   right: Math.max(label.right, label.anchor[0]) + pad,
   top: Math.min(label.top, label.anchor[1]) - pad,
   bottom: Math.max(label.bottom, label.anchor[1]) + pad,
  },
  weight,
 }));
}

const nationalPaths = new WeakMap();
function annualPaths(feature, includeSouthChinaSea) {
 let cached = nationalPaths.get(feature);
 if (!cached) {
  cached = {};
  nationalPaths.set(feature, cached);
 }
 return (cached[includeSouthChinaSea] ??= projectPolygons(
  includeSouthChinaSea ? polygons(feature) : withoutSouthChinaSea(feature),
 ));
}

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
 const markerRadius = interactive ? Math.max(3.4, Math.min(5.4, width * 0.0062)) : 5.2;
 for (const city of located) {
  ctx.beginPath();
  ctx.arc(city.x, city.y, markerRadius, 0, 2 * Math.PI);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = interactive ? Math.max(1.4, markerRadius * 0.34) : 1.8;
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
 const baseNameSize = interactive ? cityLabelSize(width) : 34;
 const baseSecondSize = interactive ? Math.max(11, Math.round(baseNameSize * 0.76)) : 26;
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
      if (spot.distance > 7) {
       leaderSegments.push({ x1: item.city.x, y1: item.city.y, x2: spot.ax, y2: spot.ay });
      }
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
    const anchor = anchorFor(item.city, box);
    if (anchor.distance > 7)
     leaderSegments.push({ x1: item.city.x, y1: item.city.y, x2: anchor.ax, y2: anchor.ay });
   }
   const placedPad = interactive ? 2 : 8;
   placed.push({
    left: box.left - placedPad,
    top: box.top - placedPad,
    right: box.right + placedPad,
    bottom: box.bottom + placedPad,
   });
   result.push({ city: item.city, layout, box, leader });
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
 let labels = placeLabels(null);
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
    .map(({ box, city, leader }) => {
     if (leader === false) return null;
     const ax = Math.max(box.left, Math.min(box.right, city.x));
     const ay = Math.max(box.top, Math.min(box.bottom, city.y));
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
  if (overseasBox) labels = placeLabels(overseasBox);
 }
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
 // Keep exported leaders behind every city label without moving the labels.
 if (!interactive) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  for (const { box } of labels) {
   ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top);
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
  const { box, city } = label;
  if (label.leader === false) continue;
  const ax = Math.max(box.left, Math.min(box.right, city.x));
  const ay = Math.max(box.top, Math.min(box.bottom, city.y));
  if (Math.hypot(ax - city.x, ay - city.y) <= 7) continue;
  ctx.beginPath();
  ctx.moveTo(city.x, city.y);
  ctx.lineTo(ax, ay);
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
  point: base.point,
  frameBounds: base.frameBounds,
  markers: located.map((city) => ({
   name: city.name,
   x: city.x,
   y: city.y,
   monthsText: city.monthText,
   days: city.days,
   secondLine: city.secondLine,
  })),
  labels: labels.map((label) => ({
   name: label.city.name,
   x: label.city.x,
   y: label.city.y,
   box: label.box,
   secondLine: label.city.secondLine,
   leader: label.leader !== false,
   direct: label.leader === false,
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
   const ranked = [...samples].sort((a, b) => b.count - a.count);
   ranked.slice(0, 10).forEach((p, index) => {
    p.rank = index + 1;
    p.highlighted = index < 5;
    p.radius = index < 3 ? 8 : index < 5 ? 7 : radius;
   });
  } else {
   // Page maps rank the places visible in the current view, keeping the
   // existing review order for ties and marking only the local top five.
   const order = new Map([...topPlaces].map((name, index) => [name, index]));
   const ranked = [...samples].sort(
    (a, b) =>
     b.count - a.count ||
     (order.has(a.name) ? order.get(a.name) : Infinity) -
      (order.has(b.name) ? order.get(b.name) : Infinity) ||
     a.name.localeCompare(b.name, 'zh-CN'),
   );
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
