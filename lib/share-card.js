const width = 1080;
const height = 1350;
const margin = 52;
const inner = width - margin * 2;
const fontFamily = 'system-ui, "Microsoft YaHei", "PingFang SC", sans-serif';

function card(title, dates, category, palette) {
 const canvas = document.createElement('canvas');
 canvas.width = width;
 canvas.height = height;
 const ctx = canvas.getContext('2d');
 const dark = palette.dark || palette.deep;
 function rectangle(x, y, w, h, color, radius = 24) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = color;
  ctx.fill();
 }
 function text(value, x, y, size, limit, { color = dark, weight = 500 } = {}) {
  ctx.font = weight + ' ' + size + 'px ' + fontFamily;
  const string = String(value ?? '');
  let fitted = string;
  if (ctx.measureText(string).width > limit) {
   const chars = Array.from(string);
   while (chars.length && ctx.measureText(chars.join('') + '…').width > limit) chars.pop();
   fitted = chars.join('') + '…';
  }
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  ctx.fillText(fitted, x, y);
 }
 function picture(image, x, y, w, h) {
  rectangle(x, y, w, h, palette.soft);
  const scale = Math.min(w / image.width, h / image.height);
  ctx.save();
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
   image,
   x + (w - image.width * scale) / 2,
   y + (h - image.height * scale) / 2,
   image.width * scale,
   image.height * scale,
  );
  ctx.restore();
 }
 rectangle(0, 0, width, height, palette.soft, 0);
 rectangle(24, 24, width - 48, height - 48, '#fff', 36);
 rectangle(margin, 57, 8, 37, palette.accent, 4);
 text('日历足迹  ·  ' + category, margin + 24, 60, 27, inner - 24, { weight: 700 });
 text(title, margin, 111, 60, inner, { weight: 750 });
 if (dates) text(dates, margin, 193, 30, inner);
 return { canvas, text, rectangle, picture };
}

export function drawTripCard({ title, dates, partners, groups, showPlaces, palette }, map) {
 const subtitle = [dates, partners.join('、')].filter(Boolean).join('  ·  ');
 const { canvas, text, picture } = card(title, subtitle, '行程', palette);
 if (map) picture(map, margin, 251, inner, inner);
 else if (showPlaces) {
  const names = groups.flatMap(({ locations }) => locations.map(({ name }) => name));
  text(names.length ? '暂无地图坐标' : '暂无地点记录', margin, 275, 32, inner);
 }
 return canvas;
}

export function drawAnnualCard(report, nationalMap, palette) {
 const { canvas, text, rectangle, picture } = card(report.heading, report.dates, '回顾', palette);
 const gap = 12;
 const stats = (report.stats || []).slice(0, 4);
 const cell = (inner - gap * (stats.length - 1)) / Math.max(stats.length, 1);
 stats.forEach(([label, value], index) => {
  const x = margin + index * (cell + gap);
  rectangle(x, 239, cell, 124, palette.soft);
  text(value, x + 20, 250, 48, cell - 40, { weight: 750 });
  text(label, x + 20, 312, 28, cell - 40);
 });
 text('全国足迹', margin, 395, 39, inner, { weight: 700 });
 text(report.coverage, margin, 450, 28, inner);
 picture(nationalMap, margin, 498, inner, 529);
 text('常去地点 Top 3', margin, 1060, 37, inner, { weight: 700 });
 if (!report.top.length) text('暂无地点记录', margin, 1122, 28, inner);
 report.top.slice(0, 3).forEach(([name, count], index) => {
  const y = 1119 + index * 62;
  rectangle(margin, y, inner, 51, palette.soft, 15);
  text(index + 1, margin + 19, y + 9, 27, 43, { weight: 700 });
  text(name, margin + 78, y + 9, 29, inner - 238);
  text(count + ' 次', width - margin - 126, y + 9, 27, 106, { weight: 700 });
 });
 return canvas;
}
