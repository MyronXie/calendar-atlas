import { smallCountryGeometry } from './small-country-geometry.js';
import {
 layoutMapLabels,
 projectionY,
 polygons,
 project,
 projectPolygons,
 formatVisitMonths,
 reportIncludeYear,
 v3OverseasText,
 strokeMapLeader,
 textLeaderTarget,
} from './map-shared.js';
import { countryNames, countryNamesByEnglish, canonCountry } from './country-names.js';

export const projectedPaths = (feature, convert = project) => projectPolygons(polygons(feature), convert);
export const southChinaSeaOutline = (feature) => feature.properties.adcode === '100000_JD';
export const southChinaSeaPoint = (lon, lat) =>
 lat < 17.65 || (lon > 116.5 && lon < 117 && lat > 20.5 && lat < 21);
export const withoutSouthChinaSea = (feature) =>
 southChinaSeaOutline(feature)
  ? []
  : polygons(feature).filter((poly) => poly[0].some(([lon, lat]) => !southChinaSeaPoint(lon, lat)));

export function mapBounds(shapes) {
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

export function mapFrame(ctx, [west, south, east, north], { x = 0, y = 0, width, height, padding = 0 }) {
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

export const mapFont = 'system-ui,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
export function worldFeatureCountryName(feature) {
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
export const detailByCountry = new Map(
 Object.entries(smallCountryGeometry).map(([code, geometry]) => [countryNames[code], geometry]),
);
export function overseasLocatorGroups(report, world) {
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
export const bboxArea = (box) => Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1]);
export const bboxGap = (a, b) =>
 Math.max(0, Math.max(a[0] - b[2], b[0] - a[2]), Math.max(a[1] - b[3], b[1] - a[3]));
// A country's tiny outlying islands or overseas territories can make its
// bounding box many times larger than the mainland. Keep the main cluster so
// the locator spends its pixels on the recognizable outline instead.
export function compactCountryShapes(shapes, points) {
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
export function antimeridianCountryShapes(feature) {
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
export function prepareCountry(group) {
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
export function overseasVisitStats(entries) {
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
export function unmatchedOverseasGroups(report, matched) {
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
export function overseasGroupDetail(report, group) {
 return [
  formatVisitMonths(group.months, { includeYear: reportIncludeYear(report, group.months) }),
  Number.isFinite(group.days) ? group.days + '天' : '',
 ]
  .filter(Boolean)
  .join(' · ');
}
export function fitLocatorTextSize(ctx, text, maxWidth, maxSize, minSize, weight) {
 let size = Math.max(minSize, Math.round(maxSize));
 ctx.font = `${weight} ${size}px ${mapFont}`;
 while (size > minSize && ctx.measureText(text).width > maxWidth) {
  size -= 1;
  ctx.font = `${weight} ${size}px ${mapFont}`;
 }
 return size;
}
export function fitLocatorLines(ctx, text, maxWidth, maxSize, minSize, weight) {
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
export function fitLocatorSameLine(
 ctx,
 nameText,
 detailText,
 maxWidth,
 nameMax,
 detailMax,
 minName,
 minDetail,
) {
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
export function drawVisitPoints(ctx, frame, group, radius) {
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
export function wrapLocatorText(ctx, value, maxWidth, size, weight) {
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
export function buildOverseasLocatorPlan(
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
export function roundLocatorRect(ctx, x, y, width, height, radius) {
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
export function drawOverseasLocatorPlan(ctx, plan, panelX, panelY, palette) {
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
export function boxOverlap(a, b) {
 return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}
export function chooseLocatorCorner(panelW, panelH, width, height, obstacles = [], margin = 16) {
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
export function placeOverseasLocator(
 ctx,
 report,
 world,
 palette,
 width,
 height,
 obstacles = [],
 options = {},
) {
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
export function mapLabelLayout(ctx, labels, view, { fontSize, offset = 0, maxShift = 100, obstacles = [] }) {
 ctx.font = `600 ${fontSize}px ${mapFont}`;
 ctx.textAlign = 'center';
 ctx.textBaseline = 'middle';
 return layoutMapLabels(
 labels.map((label) => ({
  ...label,
  fontSize,
  w: ctx.measureText(label.name).width + 9,
  h: fontSize + 5,
 })),
  view,
  { offset, maxShift, obstacles },
 );
}
export function cityLabelSize(width) {
 return Math.max(14, Math.min(24, Math.round(width * 0.032 + 4)));
}

export function drawMapLabelLayout(ctx, drawn, { leaders = false, halo = '#fff' } = {}) {
 if (leaders) {
  for (const {
   name,
   x,
   y,
   left,
   right,
   top,
   bottom,
   fontSize = 16,
   anchor: [ax, ay],
   color,
  } of drawn) {
   ctx.font = `600 ${fontSize}px ${mapFont}`;
   const width = ctx.measureText(name).width;
   const glyph = { left: x - width / 2, right: x + width / 2, top: y - fontSize / 2, bottom: y + fontSize / 2 };
   const target = textLeaderTarget({ x: ax, y: ay }, [glyph], { left, right, top, bottom }, 2);
   ctx.beginPath();
   ctx.moveTo(ax, ay);
   ctx.lineTo(target.x, target.y);
   strokeMapLeader(ctx, color, 1);
   ctx.beginPath();
   ctx.arc(ax, ay, 2.7, 0, 2 * Math.PI);
   ctx.fillStyle = color;
   ctx.fill();
  }
 }
 for (const { name, x, y, color } of drawn) {
  ctx.lineWidth = leaders ? 2 : 3;
  ctx.strokeStyle = halo;
  ctx.strokeText(name, x, y);
  ctx.fillStyle = color;
  ctx.fillText(name, x, y);
 }
}
export function drawMapLabels(
 ctx,
 labels,
 view,
 { fontSize, leaders = false, offset = 0, maxShift = 100, halo = '#fff', obstacles = [] },
) {
 const drawn = mapLabelLayout(ctx, labels, view, { fontSize, offset, maxShift, obstacles });
 drawMapLabelLayout(ctx, drawn, { leaders, halo });
 return drawn;
}
export function labelObstacles(drawn, weight, pad = 3) {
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

export const nationalPaths = new WeakMap();
export function annualPaths(feature, includeSouthChinaSea) {
 let cached = nationalPaths.get(feature);
 if (!cached) {
  cached = {};
  nationalPaths.set(feature, cached);
 }
 return (cached[includeSouthChinaSea] ??= projectPolygons(
  includeSouthChinaSea ? polygons(feature) : withoutSouthChinaSea(feature),
 ));
}
