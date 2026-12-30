import assert from 'node:assert/strict';
import { drawShanghaiMap } from '../lib/annual-shanghai-map.js';
import {
 ANNUAL_V3,
 mapAttribution,
 v3DrawMapIcon,
 v3DrawTitleIcon,
 v3DrawShanghaiTopLabels,
 measureAutospaceText,
 drawAutospaceText,
} from '../lib/map-shared.js';

// share-card.js draws onto a canvas at runtime. Node has no canvas, so install
// a minimal recording canvas and inspect the labels, rectangles and images.
function recorderCanvas() {
 const canvas = {
  images: [],
  texts: [],
  rects: [],
  arcs: [],
  lines: [],
  strokes: 0,
  strokeStyles: [],
  width: 0,
  height: 0,
  getContext: () => ctx,
 };
 const ctx = {
  fillStyle: '',
  strokeStyle: '',
  font: '',
  textAlign: '',
  textBaseline: '',
  lineWidth: 1,
  lineCap: '',
  globalAlpha: 1,
  imageSmoothingQuality: '',
  _rect: null,
  _path: [],
  beginPath() {
   this._rect = null;
   this._path = [];
  },
  roundRect(x, y, width, height) {
   this._rect = { x, y, width, height };
  },
  rect(x, y, width, height) {
   this._rect = { x, y, width, height };
  },
  fill() {
   if (this._rect) {
    canvas.rects.push({ color: this.fillStyle, ...this._rect });
    this._rect = null;
   }
  },
  save() {},
  restore() {},
  clip() {},
  fillRect(x, y, width, height) {
   canvas.rects.push({ color: this.fillStyle, x, y, width, height });
  },
  fillText(text, x, y) {
   canvas.texts.push({ text: String(text), x, y, font: this.font, align: this.textAlign, color: this.fillStyle });
  },
  strokeText(text, x, y) {
   canvas.texts.push({ text: String(text), x, y, font: this.font, align: this.textAlign, color: this.strokeStyle });
  },
  measureText(text) {
   return { width: Array.from(String(text)).length * 12 };
  },
  drawImage(image, ...args) {
   if (args.length >= 8) {
    const [sx, sy, sw, sh, dx, dy, dw, dh] = args;
    canvas.images.push({ image, sx, sy, sw, sh, x: dx, y: dy, width: dw, height: dh });
   } else {
    const [x, y, width, height] = args;
    canvas.images.push({ image, x, y, width, height });
   }
  },
  arc(x, y, radius) {
   canvas.arcs.push({ x, y, radius });
  },
  moveTo(x, y) {
   this._path.push({ x, y });
  },
  lineTo(x, y) {
   this._path.push({ x, y });
  },
  stroke() {
   if (this._path.length) canvas.lines.push(this._path);
   canvas.strokes += 1;
   canvas.strokeStyles.push(this.strokeStyle);
  },
  setLineDash() {},
  strokeRect() {},
  createRadialGradient: () => ({ addColorStop() {} }),
  closePath() {},
 };
 return canvas;
}

globalThis.document = { createElement: () => recorderCanvas() };
const { drawAnnualCard, redactAnnualShareReport, redactShareFilename, normalizeSharePrivacy, FEATURED_CARD_LAYOUT } =
 await import('../lib/share-card.js');

const palette = { deep: '#103e33', soft: '#e8efe9', accent: '#2f7d6d', canvas: '#f3f6f0', highlight: '#d16b3f' };
const nationalMap = { width: 976, height: 850 };
const shanghaiMain = { width: 1104, height: 1094 };
const shanghaiLocator = { width: 1104, height: 1094 };
const textWidth = (entry) => Array.from(entry.text).length * 12;
const fontSizeOf = (entry) => parseFloat(/(\d+(?:\.\d+)?)px/.exec(entry.font)?.[1] || '0');
// Autospace draws each Han/Latin boundary as adjacent left-aligned runs.
// Merge those runs back into the logical text lines for the assertions below.
const textEntriesOf = (canvas) => {
 const merged = [];
 for (const entry of canvas.texts) {
  const prev = merged[merged.length - 1];
  const size = fontSizeOf(entry);
  const delta = prev ? entry.x - prev._end : Infinity;
  if (
   prev &&
   entry.align === 'left' &&
   prev.align === 'left' &&
   entry.font === prev.font &&
   entry.color === prev.color &&
   entry.y === prev.y &&
   (Math.abs(delta) < 0.001 || Math.abs(delta - 0.125 * size) < 0.001)
  ) {
   prev.text += entry.text;
   prev._end = entry.x + textWidth(entry);
   prev.width = prev._end - prev.x;
   continue;
  }
  merged.push({
   ...entry,
   width: textWidth(entry),
   _end: entry.align === 'left' ? entry.x + textWidth(entry) : entry.x,
  });
 }
 return merged;
};
const labelsOf = (canvas) => textEntriesOf(canvas).map((entry) => entry.text);
const joined = (canvas) => labelsOf(canvas).join('\n');

// Canvas autospace mirrors the page's 0.125em Han <-> Latin/digit spacing.
{
 const runCtx = recorderCanvas().getContext('2d');
 runCtx.font = '500 34px sans-serif';
 const gapCount = (text) =>
  +(
   (measureAutospaceText(runCtx, text, 34) - Array.from(text).length * 12) /
   (0.125 * 34)
  ).toFixed(4);
 for (const [text, expected] of [
  ['2026年1月1日 – 2026年12月31日', 10],
  ['2026年1月1日', 5],
  ['2026年12月', 3],
  ['2026年度回顾', 1],
  ['Atlas · 2026年度回顾', 1],
  ['12次', 1],
  ['4个地点', 1],
  ['3月6日 · 4个地点', 4],
  ['9', 0],
  ['数据洞察', 0],
 ]) {
  assert.equal(gapCount(text), expected, 'autospace boundary count: ' + text);
 }
 const left = recorderCanvas();
 const lctx = left.getContext('2d');
 lctx.font = '500 34px sans-serif';
 lctx.textBaseline = 'top';
 lctx.textAlign = 'left';
 drawAutospaceText(lctx, '12次', 100, 50, 34);
 assert.deepEqual(
  left.texts.map(({ text, x }) => [text, x]),
  [
   ['12', 100],
   ['次', 100 + 24 + 4.25],
  ],
  'left-aligned autospace runs advance by run width plus 0.125em',
 );
 assert.equal(left.texts.map((entry) => entry.text).join(''), '12次', 'autospace never changes the string');
 const right = recorderCanvas();
 const rctx = right.getContext('2d');
 rctx.font = '500 34px sans-serif';
 rctx.textBaseline = 'top';
 rctx.textAlign = 'right';
 drawAutospaceText(rctx, '4个地点', 200, 50, 34);
 const rightWidth = measureAutospaceText(rctx, '4个地点', 34);
 const rightEnd =
  right.texts.at(-1).x + Array.from(right.texts.at(-1).text).length * 12;
 assert.ok(Math.abs(rightEnd - 200) < 0.001, 'right-aligned autospace ends at the anchor');
 assert.ok(
  Math.abs(right.texts[0].x - (200 - rightWidth)) < 0.001,
  'right-aligned autospace starts at anchor minus spaced width',
 );
 const center = recorderCanvas();
 const cctx = center.getContext('2d');
 cctx.font = '500 34px sans-serif';
 cctx.textBaseline = 'top';
 cctx.textAlign = 'center';
 drawAutospaceText(cctx, '12次', 300, 50, 34);
 const centerWidth = measureAutospaceText(cctx, '12次', 34);
 const centerEnd =
  center.texts.at(-1).x + Array.from(center.texts.at(-1).text).length * 12;
 assert.ok(
  Math.abs((center.texts[0].x + centerEnd) / 2 - 300) < 0.001,
  'center-aligned autospace is centred on its spaced width',
 );
 assert.ok(
  Math.abs(centerEnd - center.texts[0].x - centerWidth) < 0.001,
  'centred autospace keeps the full spaced width',
 );
}
const base = {
 heading: '2026 年度回顾',
 start: new Date(2026, 0, 1),
 end: new Date(2026, 11, 31),
 dates: '2026年1月1日 – 2026年12月31日',
 coverage: '2个省份 · 3个城市',
 top: [['甲地', 3], ['乙地', 2], ['丙地', 1]],
 stats: [
  ['事件', 9],
  ['天数', 7],
  ['地点', 5],
  ['同伴', 3],
 ],
 details: {
  places: { newCount: 3 },
  categories: [
   ['餐饮', 6],
   ['散步', 3],
   ['电影', 2],
   ['看展', 1],
   ['现场音乐', 1],
   ['未分类', 99],
  ],
 },
 insights: { revisits: ['甲地', '乙地', '丙地'], newRevisits: 2, weekendDays: 12, sharedMonths: [['某同伴', 3]] },
 visits: { cities: new Set(['甲市', '乙市', '丙市']) },
 months: [5, 10, 11, 5, 12, 8, 8, 9, 5, 17, 11, 6],
 monthDetails: [1, 2, 3, 3, 4, 5, 6, 7, 4, 3, 2, 1].map((places) => ({ places, days: 1 })),
 mostPlacesDay: { day: Date.UTC(2026,2,6), count: 4 },
 delta: 4,
 deltaBasis: 'year',
};

// ---- V3 featured card: 1080 square, deep sea blue, primary stats only ----
const featured = drawAnnualCard({ ...base }, nationalMap, palette, 'card');
assert.doesNotMatch(joined(featured),/最长连续活跃|单日事件之最|同行人数之最|最活跃月份|最常同行|地铁费用|事件明细|周一至周日活跃日/);
assert.equal(featured.width, 1080, 'all three V3 cards are 1080 square');
assert.equal(featured.height, 1080);
assert.ok(
 featured.rects.some((rect) => rect.color === ANNUAL_V3.deep && rect.width === 1080 && rect.height === 1080),
 'featured card uses the deep sea blue background',
);
let labels = labelsOf(featured);
assert.match(textEntriesOf(featured).find(t=>t.text==='9').font,/90px/);
assert.ok(!featured.texts.some(t=>t.y<330 && ['件','天','位','座','个'].includes(t.text)));

for (const expected of [
 'Atlas · 2026年度回顾',
 '数据洞察',
 '事件',
 '活跃天数',
 '地点',
 '同伴',
]) {
 assert.ok(labels.includes(expected), 'featured label: ' + expected);
}
for (const expected of ['9', '7', '5', '3']) {
 assert.ok(labels.includes(expected), 'featured value: ' + expected);
}
assert.equal(labels.filter((text) => text === '2026').length, 0, 'year lives in the V3 header, not a separate hero number');
{
 const brandRuns = featured.texts.filter(
  (entry) => entry.y === 52 && /^600 39px/.test(entry.font),
 );
 assert.equal(
  brandRuns.map((entry) => entry.text).join(''),
  'Atlas · 2026年度回顾',
  'header brand is split into adjacent autospace runs without inserting spaces',
 );
 const before = brandRuns.find((entry) => entry.text === '2026');
 const after = brandRuns.find((entry) => entry.text === '年度回顾');
 assert.ok(
  before &&
   after &&
   Math.abs(after.x - (before.x + textWidth(before) + 0.125 * 39)) < 0.001,
  'header brand adds 0.125em between the year digits and Chinese characters',
 );
}
assert.ok(featured.strokes > 20, 'linear icons and chart lines are drawn');
assert.ok(!joined(featured).includes('首次记录'), 'first-visit ratio ring is removed');
assert.ok(!joined(featured).includes('重访'), 'revisit block is removed');
assert.ok(!joined(featured).includes('首次'), 'no first-visit share language remains');
for (const name of ['乙地', '丙地', '某同伴']) {
 assert.ok(!joined(featured).includes(name), 'featured card omits other places and companion names: ' + name);
}

// A zero count is still a primary metric. Companion names stay private.
const noPartners = drawAnnualCard({
 ...base, stats: base.stats.map(([label,n])=>[label,label==='同伴'?0:n]),
},nationalMap,palette,'card');
const zeroIndex = labelsOf(noPartners).indexOf('同伴');
assert.ok(zeroIndex >= 0);
assert.equal(labelsOf(noPartners)[zeroIndex+1],'0');
assert.ok(!joined(noPartners).includes('某同伴'));

const custom = drawAnnualCard(
 {
  ...base,
  custom: true,
  heading: '时段回顾',
  dates: '2025年12月1日 – 2026年2月1日',
  start: new Date(2025, 11, 1),
  end: new Date(2026, 1, 1),
  delta: null,
  mostPlacesDay: { day: Date.UTC(2025, 11, 31), count: 5 },
  stats: base.stats,
  details: { ...base.details, places: { newCount: 0 } },
 },
 nationalMap,
 palette,
 'card',
);
const customLabels = labelsOf(custom);
assert.ok(customLabels.includes('时段据点') && !customLabels.includes('年度据点'));
assert.ok(!customLabels.includes('同月合计') && !customLabels.includes('月度统计'), 'custom monthly panel title is removed');
assert.ok(!customLabels.includes('时段记忆') && !customLabels.includes('年度记忆'), 'custom memory panel title is removed');
assert.ok(customLabels.includes('Atlas · 2025年12月1日 – 2026年2月1日时段回顾'), 'custom period header');
assert.ok(customLabels.includes('2025年12月31日') && customLabels.includes('5个地点'), 'custom memory day keeps its year and place count on separate lines');
assert.ok(!customLabels.includes('2025年12月31日 · 5个地点'), 'custom memory day does not repeat date and count on one line');

for (const hidden of ['新地点', '事件同比', '首次记录', '重访']) {
 assert.ok(!joined(custom).includes(hidden), 'custom hides unavailable metric: ' + hidden);
}

// Panel titles are removed from the PNG while their contents stay in place.
for (const title of ['月度统计','同月合计','特色活动','年度记忆','时段记忆']) {
 assert.ok(!labelsOf(featured).includes(title), 'featured card removes panel title: ' + title);
}
const statLabel = featured.texts.find(entry => entry.text === '事件' && /^650 35px/.test(entry.font));
assert.ok(statLabel && statLabel.y === 116, 'stats row shifts down to increase header spacing');
const monthlyLegend = featured.texts.filter(entry=>entry.y===304);
assert.deepEqual(monthlyLegend.map(({text,x,align})=>[text,x,align]),[
 ['事件',139,'left'],['天数',284,'left'],['地点',996,'right'],
],'line legends start at the left axis and the bar legend ends at the right axis');
for (const entry of monthlyLegend) assert.match(entry.font,/^600 30px/,'legend text uses 30px');
const monthLabels=textEntriesOf(featured).filter(t=>t.text==='1月'||t.text==='12月');
assert.equal(monthLabels.length,2,'first and last month labels are drawn');
for (const entry of monthLabels) {
 assert.match(entry.font,/^600 28px/,'month labels use 28px');
}
const axisTicks=textEntriesOf(featured).filter(t=>/^600 28px/.test(t.font)&&['20','15','10','5','8','6','4','2'].includes(t.text));
const leftTicks=axisTicks.filter(t=>['20','15','10','5'].includes(t.text));
const rightTicks=axisTicks.filter(t=>['8','6','4','2'].includes(t.text));
assert.ok(leftTicks.length>=4&&rightTicks.length>=4,'both axes expose tick labels');
assert.ok(leftTicks.every(t=>t.color!=='#4F93D1'),'left axis keeps neutral ink');
assert.ok(rightTicks.every(t=>t.color==='#4F93D1'),'right places axis uses the bar light blue at 28px');
 for (const expected of [
  '事件',
  '地点',
  '天数',
  '1月',
 '12月',
 '20',
 '15',
 '10',
 '5',
 '8',
 '6',
 '4',
 '2',
]) {
 assert.ok(labelsOf(featured).includes(expected), 'monthly chart label: ' + expected);
}
assert.ok(featured.rects.some(rect=>rect.color==='#4F93D1'),'places use medium blue columns');
assert.ok(featured.strokeStyles.includes('#FF8A6B'),'events use warm coral lines and icons');
assert.ok(!featured.strokeStyles.includes('#7CC8FF'),'events no longer reuse the blue places hue');
assert.ok(featured.strokeStyles.includes('#6DF2C5'),'active days keep green lines and icons');
assert.ok(featured.strokeStyles.includes('#4F93D1'),'places share the medium blue bar and icon colour');
assert.ok(featured.arcs.some(arc=>arc.radius===7),'event line has round markers');
assert.ok(!labels.includes('事件类别排行'));
const busyDays=drawAnnualCard({...base,monthDetails:[{days:31,places:1}]},nationalMap,palette,'card');
assert.ok(labelsOf(busyDays).includes('40'),'active days set the left axis when larger than events');
assert.ok(labelsOf(busyDays).includes('4'),'right axis remains independent');
assert.ok(labels.indexOf('现场音乐') < labels.indexOf('餐饮'));
// Labels and values are derived from distinct dates and month details.
for(const hidden of ['左轴','右轴','事件同比','周末活跃','新地点','城市','地点最多月份','最长连续活跃']) assert.ok(!labels.includes(hidden));
assert.ok(labelsOf(featured).every((text) => !text.includes('右轴')), 'right-axis legend hint is removed');
assert.ok(!labels.includes('活跃热力图'));
 for (const expected of [
  '餐饮',
 '散步',
 '电影',
 '看展',
 '现场音乐',
   '单日足迹之最', '3月6日', '4个地点', '年度据点', '甲地', '3次',
  ]) {
 assert.ok(labelsOf(featured).includes(expected), 'bottom module label: ' + expected);
}
assert.ok(!labelsOf(featured).includes('3月6日 · 4个地点'), 'memory day date and count are no longer duplicated on one line');
assert.ok(!labelsOf(featured).includes('最忙一天'), 'the old busiest-events label is gone');
assert.ok(!labelsOf(featured).includes('最忙行程'), 'the old memory label is gone');
assert.ok(!labelsOf(featured).includes('地点最多的一天'), 'the memory row uses the concise label');
assert.ok(!labelsOf(featured).includes('3月6日 · 4件'), 'the memory day now reports places, not events');
assert.ok(!labelsOf(featured).includes('观展'), 'only top five categories are drawn');
// Legacy rhythm layout maps onto the same featured card.
const legacy = drawAnnualCard({ ...base }, nationalMap, palette, 'rhythm');
assert.equal(legacy.width, 1080);
assert.equal(legacy.height, 1080);
assert.equal(joined(legacy), joined(featured));

// The Atlas header mark is a calendar outline combined with a location pin and
// inherits the colour passed by the active palette.
{
 const iconCanvas = recorderCanvas();
 v3DrawMapIcon(iconCanvas.getContext('2d'), 10, 20, 48, '#2F7D6D');
 assert.equal(iconCanvas.arcs.length, 2, 'calendar-pin icon draws the pin head and centre dot');
 assert.ok(iconCanvas.arcs.some((arc) => Math.abs(arc.radius - 48 * 0.15) < 0.01), 'pin head scale');
 assert.ok(iconCanvas.arcs.some((arc) => arc.radius > 0 && arc.radius < 3), 'solid pin dot');
 assert.ok(iconCanvas.strokes >= 3, 'calendar frame, rings/divider and pin outline are stroked');
 assert.ok(iconCanvas.strokeStyles.every((color) => color === '#2F7D6D'), 'icon follows its theme colour');
}
for (const kind of ['insights', 'national', 'shanghai']) {
 const titleIconCanvas = recorderCanvas();
 v3DrawTitleIcon(titleIconCanvas.getContext('2d'), kind, 10, 20, 44, '#2F7D6D', '#F0FAF6');
 assert.ok(titleIconCanvas.strokes >= 2, 'title icon is a vector mark: ' + kind);
 assert.ok(titleIconCanvas.strokeStyles.every((color) => color === '#2F7D6D'), 'title icon follows its theme colour');
 assert.ok(titleIconCanvas.arcs.length >= (kind === 'shanghai' ? 2 : 1), 'title icon has its round focal detail: ' + kind);
}

// Memory panel layout: larger item labels, balanced spacing, and the farthest
// place block ends on the left activity panel's last line with a safe margin.
{
 const farName = '超长合成地点名称'.repeat(8);
 const insightX = FEATURED_CARD_LAYOUT.insights.x;
 const insightW = FEATURED_CARD_LAYOUT.insights.width;
 const memoryCard = drawAnnualCard(
  { ...base, farthestPlace: { name: farName, km: 1234.5 } },
  nationalMap,
  palette,
  'card',
 );
 const texts = memoryCard.texts;
 const fontSize = (entry) => parseFloat(/(\d+(?:\.\d+)?)px/.exec(entry.font)[1]);
 const title = texts.find((entry) => entry.text === '年度记忆');
 const label = texts.find((entry) => entry.text === '年度据点');
 const far = texts.find((entry) => entry.text === '最远足迹');
 assert.ok(!title, 'memory panel title is removed');
 assert.ok(label && fontSize(label) >= 36, 'memory item labels are enlarged');
 assert.ok(far && fontSize(far) >= 36, 'farthest footprint label is enlarged');
 assert.ok(labelsOf(memoryCard).includes('1235公里'), 'farthest footprint distance is kept');
 const farIndex = texts.indexOf(far);
 const farLines = texts
  .slice(farIndex + 1)
  .filter((entry) => entry.align === 'left' && entry.x === insightX + 10 && /^500 /.test(entry.font));
 assert.equal(farLines.length, 2, 'long farthest place names wrap onto two lines');
 assert.equal(farLines.map((entry) => entry.text).join(''), farName, 'wrapped lines keep the full place name');
 for (const line of farLines) {
  assert.ok(line.x + line.text.length * 12 <= insightX + insightW - 10 + 0.01, 'wrapped name stays inside the panel padding');
 }
 const lastBottom = farLines.at(-1).y + fontSize(farLines.at(-1));
 const bottomY = 660;
 const bottomH = 404;
 const categoryTop = 20;
 const categoryRow = (bottomH - categoryTop * 2) / 5;
 const leftLastBottom = bottomY + categoryTop + 4.5 * categoryRow + 34 / 2;
 assert.ok(Math.abs(lastBottom - leftLastBottom) < 0.01, 'farthest name block bottom aligns with the left activity last row');
 assert.ok(bottomY + bottomH - lastBottom >= 14, 'farthest name block keeps a safe bottom margin');
 assert.ok(lastBottom <= bottomY + bottomH - 14, 'long memory names are never clipped by the card bottom');
 const nameLines = texts
  .filter((entry) => entry.x === insightX + 10 && entry.align === 'left' && /^500 /.test(entry.font))
  .sort((a, b) => a.y - b.y);
 for (let index = 1; index < nameLines.length; index++) {
  assert.ok(
   nameLines[index].y >= nameLines[index - 1].y + fontSize(nameLines[index - 1]),
   'wrapped place lines never collide across blocks',
  );
 }
 const dayLabel = texts.find((entry) => entry.text === '单日足迹之最');
 const dayLabelEntry = textEntriesOf(memoryCard).find((entry) => entry.text === '单日足迹之最');
 const dayValue = textEntriesOf(memoryCard).find((entry) => entry.text === '4个地点');
 const dayDate = textEntriesOf(memoryCard).find((entry) => entry.text === '3月6日');
 const headers = ['单日足迹之最', '年度据点', '最远足迹'].map((name) => textEntriesOf(memoryCard).find((entry) => entry.text === name));
 assert.ok(dayLabel && dayValue && dayDate && dayLabelEntry, 'memory day renders title, date and place count separately');
 assert.ok(!labelsOf(memoryCard).includes('3月6日 · 4个地点'), 'memory day never repeats date and count together');
 assert.ok(headers.every((entry) => entry && /^700 /.test(entry.font)), 'memory item titles share bold weight');
 assert.ok(/^800 /.test(dayValue.font) && /^500 /.test(dayDate.font), 'memory day value and date keep distinct weights');
 assert.equal(dayDate.x, insightX + 10, 'memory day date sits under the left title');
 assert.ok(dayDate.y >= dayLabel.y + fontSize(dayLabel), 'memory day date does not overlap its title');
 assert.ok(dayDate.y + fontSize(dayDate) < headers[1].y, 'memory day date stays above the next memory block');
 assert.ok(Math.abs(dayValue.x + dayValue.width - (insightX + insightW - 10)) < 0.01, 'memory day count aligns to the right panel edge');
 assert.ok(dayValue.x - (dayLabelEntry.x + dayLabelEntry.width) > 8, 'memory day title and value keep a readable gap');
 assert.ok(Math.abs((dayLabel.y + fontSize(dayLabel) / 2) - (dayValue.y + fontSize(dayValue) / 2)) <= 1,
  'memory day title and value share the first-line center');
 {
  const runs = memoryCard.texts.filter((entry) => entry.y === dayValue.y && entry.font === dayValue.font);
  const numeric = runs.find((entry) => entry.text === '4');
  const unit = runs.find((entry) => entry.text === '个地点');
  assert.ok(numeric && unit, 'memory day value keeps autospaced digit and unit runs');
  const gap = unit.x - (numeric.x + textWidth(numeric));
  assert.ok(Math.abs(gap - 0.125 * fontSize(dayValue)) < 0.01, 'memory day value keeps Han/number autospacing');
 }
 {
  const lines = memoryCard.texts.filter((entry) => entry.y === dayDate.y && entry.font === dayDate.font);
  assert.ok(lines.length >= 2, 'memory day date keeps autospaced runs');
  for (let i = 1; i < lines.length; i++) {
   assert.ok(lines[i].x >= lines[i - 1].x + textWidth(lines[i - 1]) - 0.01, 'memory day date runs never overlap');
  }
 }
 const leftFirstRowCenter = bottomY + categoryTop + 0.5 * categoryRow;
 const rightFirstRowTop = dayLabel.y;
 assert.ok(Math.abs(rightFirstRowTop - (leftFirstRowCenter - 34 / 2)) <= 2,
  'right memory first row aligns with the left activity first row');
const categoryName = texts.find((entry) => entry.text === '餐饮');
assert.ok(categoryName && fontSize(categoryName) <= 34 && /^700 /.test(categoryName.font),
  'activity names shrink and keep bold weight');
assert.ok(farLines.every((entry) => fontSize(entry) <= 34), 'memory place names shrink to make room');
}

// Overlong memory names stay within two lines and keep the branch number and suffix.
{
 const branchName='上海市黄浦区外滩滨江步道超长名称合成观景平台分馆7（东门店）'.repeat(4);
 const branchCard=drawAnnualCard({...base,top:[[branchName,2]],mostPlacesDay:null,details:{categories:[]}},nationalMap,palette,'card');
 const lines=textEntriesOf(branchCard).filter(entry=>entry.x===FEATURED_CARD_LAYOUT.insights.x+10&&entry.align==='left'&&/^500 /.test(entry.font)&&entry.text.includes('滨江步道'));
 assert.equal(lines.length,2,'overlong memory name uses at most two lines');
 assert.ok(lines.map(entry=>entry.text).join('').includes('…'),'overlong memory name uses a middle ellipsis');
 assert.ok(lines.map(entry=>entry.text).join('').endsWith('分馆7（东门店）'),'middle ellipsis preserves branch number and suffix');
}

// Without featured categories the memory blocks compact instead of stretching to the panel bottom.
{
 const compactCard=drawAnnualCard({...base,details:{categories:[]}},nationalMap,palette,'card');
 const fullCard=drawAnnualCard({...base},nationalMap,palette,'card');
 const secondY=canvas=>canvas.texts.find(entry=>entry.text==='年度据点').y;
 assert.ok(secondY(compactCard)<secondY(fullCard)-40,'empty featured activities compress memory whitespace');
}

// Memory panel: single-day best mirrors the two-line place blocks, titles are
// bold, and the narrower category column hands extra width to long/big values.
{
 const insightX=FEATURED_CARD_LAYOUT.insights.x;
 const insightW=FEATURED_CARD_LAYOUT.insights.width;
 const longTop='超长合成地点名称'.repeat(6);
 const longFar='另一段超长合成地点名称'.repeat(6);
 const card=drawAnnualCard({
  ...base,
  mostPlacesDay:{day:Date.UTC(2026,0,17),count:12},
  top:[[longTop,123456]],
  farthestPlace:{name:longFar,km:98765.4},
 },nationalMap,palette,'card');
 const entries=textEntriesOf(card);
 const day=entries.find(entry=>entry.text==='单日足迹之最');
 const dayValue=entries.find(entry=>entry.text==='12个地点');
 const dayDate=entries.find(entry=>entry.text==='1月17日');
 const top=entries.find(entry=>entry.text==='年度据点');
 const topValue=entries.find(entry=>entry.text==='123456次');
 const far=entries.find(entry=>entry.text==='最远足迹');
 const farValue=entries.find(entry=>entry.text==='98765公里');
 assert.ok(day&&dayValue&&dayDate&&top&&topValue&&far&&farValue,'big single-day, top-place and far values all render');
 for(const [label,value] of [[day,dayValue],[top,topValue],[far,farValue]]){
  assert.ok(/^700 /.test(label.font),'memory titles share bold weight: '+label.text);
  assert.ok(value.x>=label.x+label.width+8,label.text+' title never overlaps its value');
  assert.ok(value.x+value.width<=insightX+insightW-10+0.01,label.text+' value stays inside the right panel');
  assert.ok(Math.abs((label.y+fontSizeOf(label)/2)-(value.y+fontSizeOf(value)/2))<=1,label.text+' value shares the first-line center');
 }
 assert.equal(dayDate.x,insightX+10,'single-day date aligns under the title');
 assert.ok(dayDate.y>=day.y+fontSizeOf(day),'single-day date sits below the title line');
 assert.ok(dayDate.y+fontSizeOf(dayDate)<top.y,'single-day date never overlaps the next block');
 assert.ok(top.y<far.y,'memory blocks stay in order');
 const farLines=entries.filter(entry=>entry.x===insightX+10&&entry.align==='left'&&/^500 /.test(entry.font)&&entry.y>far.y);
 assert.ok(farLines.length===2,'long farthest place still wraps onto two lines');
 assert.ok(farLines.every(entry=>entry.x+entry.width<=insightX+insightW-10+0.01),'wrapped farthest lines stay inside the widened panel');
 assert.ok(FEATURED_CARD_LAYOUT.category.width<367&&FEATURED_CARD_LAYOUT.insights.width>640,'category column narrows while insights widens');
 assert.ok(FEATURED_CARD_LAYOUT.category.x+FEATURED_CARD_LAYOUT.category.width+16<=FEATURED_CARD_LAYOUT.insights.x,'the two bottom columns keep a gutter');
 const category=entries.find(entry=>entry.text==='现场音乐');
 const categoryCount=entries.find(entry=>entry.text==='1次'&&entry.y===category?.y);
 assert.ok(category&&categoryCount,'activity name and count both render in the narrower column');
 assert.ok(/^700 /.test(category.font),'featured activity names use bold weight');
 assert.ok(/^400 /.test(categoryCount.font),'featured activity counts keep regular weight');
 assert.ok(category.x===FEATURED_CARD_LAYOUT.category.x+58);
 assert.ok(category.x+category.width+8<=categoryCount.x,'activity names never overlap their counts');
 const privateCard=drawAnnualCard({
  ...base,
  mostPlacesDay:{day:Date.UTC(2026,0,17),count:12},
  top:[['秘密地点',3]],
  farthestPlace:{name:'秘密地点',km:12.3},
 },nationalMap,palette,'card',null,{hidePlaces:true});
 const privateLabels=labelsOf(privateCard);
 assert.ok(privateLabels.includes('单日足迹之最')&&privateLabels.includes('1月17日')&&privateLabels.includes('12个地点'),
  'place privacy keeps the safe single-day summary');
 assert.ok(!privateLabels.includes('年度据点')&&!privateLabels.includes('最远足迹'),'place privacy omits exact-place blocks');
 assert.ok(!privateLabels.some(text=>text.includes('秘密地点')),'place privacy hides the exact place name');
 assert.equal(privateLabels.filter(text=>text==='1月17日').length,1,'single-day date is not repeated');
 assert.equal(privateLabels.filter(text=>text==='12个地点').length,1,'single-day count is not repeated');
}

// ---- National card: light, no sidebar, maximized map, overseas inside map ----
const nationalReport = {
 ...base,
 coverage: '2个国家/地区 · 14个省份 · 16个城市',
 footprints: {
  cities: [
   {
    key: '上海市|上海市',
    name: '上海',
    months: [{ year: 2026, month: 1 }, { year: 2026, month: 3 }],
    days: 4,
    firstDay: Date.UTC(2026, 0, 3),
   },
  ],
  overseas: [
   {
    country: '日本',
    name: '东京都',
    label: '日本·东京都',
    months: [{ year: 2026, month: 7 }],
    days: 1,
    firstDay: Date.UTC(2026, 6, 18),
   },
  ],
  unlocatedCities: [],
 },
};
const national = drawAnnualCard(nationalReport, nationalMap, palette, 'national', null, {
 index: [{ number: 1, name: '上海' }],
});
assert.equal(national.width, 1080);
assert.equal(national.height, 1080);
assert.ok(
 national.rects.some((rect) => rect.color === '#F0FAF6' && rect.width === 1080 && rect.height === 1080),
 'national card uses the light V3 paper',
);
assert.ok(labelsOf(national).includes('全国足迹'));
assert.ok(labelsOf(national).includes('Atlas · 2026年度回顾'));
const nationalJoined = joined(national);
assert.ok(nationalJoined.replaceAll('\n','').includes('境外：日本·东京都（7月 · 1天）'), 'overseas included in the map key');
assert.ok(labelsOf(national).includes(mapAttribution));
assert.doesNotMatch(nationalJoined,/个省份|个城市/);
assert.ok(!nationalJoined.includes('ATLAS'), 'old brand bar is removed');
assert.ok(!nationalJoined.includes('时间索引'), 'V3 national card has no sidebar index');
assert.ok(!nationalJoined.includes('编号对应地图'), 'V3 national card has no badge numbering');
assert.ok(!nationalJoined.includes('上海'), 'map card does not duplicate city names outside the map image');
const natImage = national.images.find((entry) => entry.image === nationalMap);
assert.ok(natImage, 'national map is drawn');
const credit = national.texts.find(entry=>entry.text===mapAttribution);
assert.ok(credit.y>natImage.y && credit.y<natImage.y+natImage.height);
assert.ok(Math.abs(natImage.width - 1032) < 0.01, 'map is maximized to the full inner width');
assert.ok(natImage.height > 700, 'map uses most of the square');
assert.ok(natImage.y < 200, 'map starts directly below the header/subtitle');
const insetMap = { width: 2064, height: 1914, _overseasDrawn: true };
const nationalWithInset = drawAnnualCard(
 { ...nationalReport },
 insetMap,
 palette,
 'national',
);
assert.ok(!joined(nationalWithInset).includes('境外：'), 'map-drawn overseas overview replaces the duplicate text key');
assert.equal(nationalWithInset.images.filter(entry=>entry.image===insetMap).length,1,'the card embeds the same high-DPI map with its overseas points exactly once');

// National empty state keeps the placeholder and attribution.
const emptyNational = drawAnnualCard({ ...base, footprints: null }, null, palette, 'national');
assert.ok(labelsOf(emptyNational).includes('暂无全国地图'));
assert.ok(labelsOf(emptyNational).includes(mapAttribution));

// ---- Shanghai card: light, no subtitle/legend/bottom note, locator top-right, stats bottom-right ----
const longTopName = '上海市黄浦区外滩滨江步道超长名称合成观景平台（一号店）'.repeat(3);
const shanghaiReport = {
 ...base,
 shanghaiCoverage: '17个地点',
 shanghaiStats: {
  total: 17,
  districts: [
   { name: '徐汇', count: 5 },
   { name: '浦东', count: 4 },
   { name: '黄浦', count: 3 },
   { name: '静安', count: 2 },
   { name: '长宁', count: 1 },
   { name: '崇明', count: 1 },
  ],
  unclassified: 0,
  unlocated: 0,
 },
 top: [[longTopName, 5], ['乙地', 3], ['丁地', 1], ['戊地', 1]],
 shanghaiPoints: [{ name: longTopName, count: 3 }, { name: '乙地', count: 1 }],
};
const shanghai = drawAnnualCard(shanghaiReport, nationalMap, palette, 'shanghai', {
 main: shanghaiMain,
 locator: shanghaiLocator,
 markers: [
  { name: longTopName, x: 300, y: 300, radius: 7.2, count: 3, rank: 2 },
  { name: '乙地', x: 380, y: 360, radius: 5.6, count: 2, rank: 3 },
  { name: '丙地', x: 165, y: 210, radius: 5.6, count: 5, rank: 1 },
  { name: '丁地', x: 130, y: 90, radius: 5.6, count: 1, rank: 4 },
  // Stale marker ranks must not override the report's tie order.
  { name: '戊地', x: 210, y: 310, radius: 5.6, count: 1 },
  { name: '己地', x: 250, y: 120, radius: 5.6, count: 1, rank: 5 },
 ],
 logicalWidth: 552,
 logicalHeight: 547,
});
assert.equal(shanghai.width, 1080);
assert.equal(shanghai.height, 1080);
const shLabels = labelsOf(shanghai);
const shJoined = joined(shanghai);
assert.ok(shLabels.includes('丙地') && shLabels.includes('丁地'));
for(const n of ['1','2','3','4'])assert.ok(shLabels.includes(n));
assert.equal(shLabels[shLabels.indexOf('丙地')-1],'1');
for (const expected of ['上海足迹', 'Atlas · 2026年度回顾']) {
 assert.ok(shLabels.includes(expected), 'Shanghai card label: ' + expected);
}
assert.ok(!shJoined.includes('2个省份 · 3个城市'), 'Shanghai card has no subtitle');
for (const removed of ['17个地点  6个区', '区域排行', '徐汇', '到访频次', '1次', '2–3次', '4次+', '地铁', '常去地点 Top 5 中', '暂无图例']) {
 assert.ok(!shJoined.includes(removed), 'Shanghai card removed: ' + removed);
}
assert.ok(shLabels.includes(mapAttribution));
assert.equal(shLabels.filter((text) => text === '上海足迹').length, 1);
const mainImage = shanghai.images.find((entry) => entry.image === shanghaiMain);
const locImage = shanghai.images.find((entry) => entry.image === shanghaiLocator);
assert.ok(mainImage && locImage, 'centre map and city locator are both drawn');
assert.ok(mainImage.height > 800, 'centre map fills most of the card');
assert.ok(locImage.x + locImage.width > mainImage.x + mainImage.width - 12, 'locator hugs the top-right edge of the map');
assert.ok(locImage.y < mainImage.y + 20, 'locator hugs the top edge of the map');
const locatorBox = shanghai.rects.find(
 (rect) => rect.color === '#FFFFFF' && Math.abs(rect.width - (locImage.width + 12)) < 2,
);
assert.ok(locatorBox, 'locator has a white border card');
const statsBox = shanghai.rects.find(
 (rect) => rect.color === '#FFFFFF' && Math.abs(rect.width - 336) < 0.01 && Math.abs(rect.height - 300) < 0.01,
);
assert.ok(!statsBox, 'Shanghai map has no rankings panel');
assert.ok(labelsOf(shanghai).join('').includes('外滩滨江步道'), 'top place keeps the distinctive part of its name');
assert.ok(shJoined.includes('（一号店）'), 'long top place names wrap instead of truncating');
assert.ok(!shLabels.some(t=>/^[）)]/.test(t)), 'branch suffix stays together');
assert.ok(shJoined.includes('乙地'), 'second top place gets a label');
assert.ok(shLabels.includes('戊地') && !shLabels.includes('己地'), 'Shanghai export follows report tie order');
assert.equal((shanghai._topLabels || []).length, 5, 'Shanghai export keeps the page top-five label limit');
assert.ok(!shLabels.some((text) => text.endsWith('…')), 'V3 map labels never use ellipsis');
for (const label of shanghai._topLabels || []) {
 const { box, leaderEnd } = label;
 assert.ok(
  leaderEnd.x >= box.left && leaderEnd.x <= box.right && leaderEnd.y >= box.top && leaderEnd.y <= box.bottom,
  'Shanghai leader ends inside its label box: ' + label.name,
 );
}

// Compare the rendered page with the exported card at the fifth-place cutoff.
{
 const boundaries = { features: [{
  properties: { province: '上海市', name: '黄浦区', center: [121.48, 31.23] },
  geometry: { type: 'Polygon', coordinates: [[
   [121.38, 31.14], [121.58, 31.14], [121.58, 31.32], [121.38, 31.32], [121.38, 31.14],
  ]] },
 }] };
 const landmarks = { features: [], waterAreas: [], metro: [] };
 const points = ['A','B','C','D','F','E'].map((name, i) => ({
  name, count: Math.max(1, 5 - i), lon: 121.44 + (i % 3) * 0.04, lat: i < 3 ? 31.21 : 31.25,
 }));
 for (const fifth of ['E', 'F']) {
  const expected = ['A','B','C','D',fifth];
  const top = points.filter(p => p.name !== 'E' && p.name !== 'F').map(p => [p.name, p.count]);
  if (fifth === 'F') top.push(['F', 1]);
  const options = { view: 'center', topPlaces: new Set(top.map(([name]) => name)) };
  const page = recorderCanvas(), main = recorderCanvas();
  drawShanghaiMap(page, boundaries, landmarks, points, { ...options, square: true });
  const markers = drawShanghaiMap(main, boundaries, landmarks, points, { ...options, v3: true });
  const card = drawAnnualCard({ ...shanghaiReport, top, shanghaiPoints: points }, null, palette, 'shanghai', {
   main, markers, logicalWidth: main._logicalWidth, logicalHeight: main._logicalHeight,
  });
  assert.deepEqual(page._annualTopLabels.map(label => label.name), expected);
  assert.deepEqual(card._topLabels.map(label => label.name), expected);
 }
}

// Empty Shanghai state.
const noVisits = drawAnnualCard({ ...base, shanghaiPoints: [] }, null, palette, 'shanghai', null);
assert.ok(labelsOf(noVisits).includes('暂无上海足迹'));
assert.ok(!joined(noVisits).includes('暂无上海地图'));
const emptyShanghai = drawAnnualCard({ ...base, shanghaiStats: null }, null, palette, 'shanghai', null);
for (const expected of ['上海足迹', '暂无上海地图', mapAttribution]) {
 assert.ok(labelsOf(emptyShanghai).includes(expected), 'Shanghai empty label: ' + expected);
}
assert.ok(!joined(emptyShanghai).includes('暂无全市定位图'), 'empty Shanghai exposes only the main map placeholder');

// ---- Long text and empty data never throw or leak placeholders ----
const longHeading = '很长的年度回顾标题'.repeat(16);
const emptyReport = {
 heading: longHeading,
 coverage: '很长的覆盖区域描述'.repeat(10),
 stats: [],
 months: Array(12).fill(0),
 monthDetails: Array.from({ length: 12 }, () => ({ places: 0, days: 0 })),
  mostPlacesDay: null,
 top: [],
 details: { categories: [] },
 insights: { revisits: [], newRevisits: null, weekendDays: 0, sharedMonths: [] },
};
const empty = drawAnnualCard({ ...emptyReport }, null, palette, 'card');
assert.equal(empty.width, 1080);
assert.equal(empty.height, 1080);
const emptyLabels = labelsOf(empty);
 for (const expected of ['数据洞察', '事件', '地点', '暂无地点记录']) {
 assert.ok(emptyLabels.includes(expected), 'empty card label: ' + expected);
}
for (const removed of ['月度统计', '同月合计', '特色活动', '年度记忆', '时段记忆']) {
 assert.ok(!emptyLabels.includes(removed), 'empty card removes panel title: ' + removed);
}
assert.ok(emptyLabels.includes('暂无月度记录'));
assert.ok(emptyLabels.includes('暂无类别记录'));
assert.ok(!joined(empty).includes('NaN') && !joined(empty).includes('undefined'));
assert.ok(!emptyLabels.some((text) => text.includes('甲地')));

// ---- Export privacy: opt-in copy redaction, safe summaries, aliases and maps ----
{
 const privacyReport = {
  ...base,
  heading: '2026 甲地别名 年度回顾',
  filename: '甲地别名-秘密同伴-年度回顾',
  top: [['甲地', 3], ['乙地', 2]],
  farthestPlace: { name: '甲地', km: 12.3 },
  details: {
   ...base.details,
   partners: [['秘密同伴', 2]],
   categories: [['甲地秘密活动', 2], ['餐饮', 4]],
  },
  insights: { ...base.insights, sharedMonths: [['秘密同伴', 3]] },
  footprints: {
   cities: [{ name: '甲地', label: '甲地', lon: 1, lat: 2, months: [{ year: 2026, month: 1 }] }],
   unlocatedCities: [{ name: '乙地', label: '乙地', months: [{ year: 2026, month: 2 }] }],
   overseas: [
    {
     country: '日本',
     name: '东京都',
     label: '日本·东京都',
     months: [{ year: 2026, month: 7 }],
     days: 1,
    },
   ],
  },
  visits: {
   countries: new Set(['日本']),
   provinces: new Set(['甲省']),
   cities: new Set(['甲地']),
   cityPoints: new Map([['甲地', { lon: 1, lat: 2 }]]),
   shanghaiPoints: ['甲地'],
  },
  shanghaiPoints: [{ name: '甲地', count: 2 }],
  shanghaiNote: '甲地别名自由文本',
  placeAliases: { 甲地: ['甲地别名'] },
  partnerAliases: { 秘密同伴: ['小秘'] },
 };
 assert.equal(normalizeSharePrivacy({ index: [] }).hidePlaces, false);
 assert.deepEqual(normalizeSharePrivacy({ hidePartners: true, hidePlaces: true }), {
  hidePartners: true,
  hidePlaces: true,
 });
 const normal = drawAnnualCard({ ...privacyReport }, nationalMap, palette, 'card');
 assert.ok(joined(normal).includes('甲地'), 'normal export keeps places by default');
 assert.ok(joined(normal).includes('甲地秘密活动'), 'normal export keeps activity names by default');
 assert.equal(redactAnnualShareReport(privacyReport, {}), privacyReport, 'default returns the original report');
 assert.equal(
  redactShareFilename(privacyReport.filename, privacyReport, {}),
  privacyReport.filename,
  'default filename is unchanged',
 );

 const hidePartners = drawAnnualCard(
  { ...privacyReport },
  nationalMap,
  palette,
  'card',
  null,
  { hidePartners: true },
 );
 const hidePartnerText = joined(hidePartners);
 assert.ok(!hidePartnerText.includes('秘密同伴'), 'partner name hidden');
 assert.ok(!hidePartnerText.includes('小秘'), 'partner alias hidden');
 assert.ok(hidePartnerText.includes('甲地'), 'hiding partners alone keeps places');
 for (const count of ['9', '7', '5', '3']) {
  assert.ok(labelsOf(hidePartners).includes(count), 'safe summary count retained: ' + count);
 }
 assert.ok(
  !redactShareFilename(privacyReport.filename, privacyReport, { hidePartners: true }).includes(
   '秘密同伴',
  ),
 );

 const hidePlaces = drawAnnualCard(
  { ...privacyReport },
  nationalMap,
  palette,
  'card',
  null,
  { hidePlaces: true },
 );
 const hidePlaceText = joined(hidePlaces);
 for (const sensitive of ['甲地', '乙地', '甲地别名', '甲地秘密活动']) {
  assert.ok(!hidePlaceText.includes(sensitive), 'place/alias/category hidden: ' + sensitive);
 }
 for (const omitted of ['年度据点', '最远足迹']) {
  assert.ok(!hidePlaceText.includes(omitted), 'unmaskable exact-place block omitted: ' + omitted);
 }
 for (const count of ['9', '7', '5', '3']) {
  assert.ok(labelsOf(hidePlaces).includes(count), 'safe summary count stays: ' + count);
 }
 const safeOnly = redactAnnualShareReport(
  {
   ...privacyReport,
   shanghaiPoints: [],
   shanghaiNote: '甲地别名自由文本',
  },
  { hidePlaces: true },
 );
 assert.equal(safeOnly.shanghaiNote, '', 'unrecognized free text is omitted');
 const safeCountNote = redactAnnualShareReport(
  { ...privacyReport, shanghaiNote: '2个地点缺少精确坐标' },
  { hidePlaces: true },
 );
 assert.equal(safeCountNote.shanghaiNote, '2个地点缺少精确坐标', 'safe location-count note remains');
 assert.equal(privacyReport.top[0][0], '甲地', 'source report is never mutated');
 assert.equal(privacyReport.details.categories[0][0], '甲地秘密活动');
 assert.equal(privacyReport.footprints.overseas[0].name, '东京都');
 assert.ok(privacyReport.visits.cities.has('甲地'));

 const both = drawAnnualCard(
  { ...privacyReport },
  nationalMap,
  palette,
  'card',
  null,
  { hidePartners: true, hidePlaces: true },
 );
 const bothText = joined(both);
 for (const sensitive of ['甲地', '乙地', '甲地别名', '秘密同伴', '小秘']) {
  assert.ok(!bothText.includes(sensitive), 'combined privacy hides: ' + sensitive);
 }
 assert.ok(labelsOf(both).includes('同伴') && labelsOf(both).includes('9'));

 const nationalPrivate = drawAnnualCard(
  { ...privacyReport },
  nationalMap,
  palette,
  'national',
  null,
  { hidePlaces: true },
 );
 assert.ok(!joined(nationalPrivate).includes('东京都'), 'national overseas key hides exact city');
 assert.ok(!joined(nationalPrivate).includes('甲地别名'));

 const shanghaiPrivate = drawAnnualCard(
  { ...privacyReport },
  nationalMap,
  palette,
  'shanghai',
  {
   main: shanghaiMain,
   locator: shanghaiLocator,
   markers: [{ name: '甲地', x: 300, y: 300, radius: 6 }],
   logicalWidth: 552,
   logicalHeight: 547,
  },
  { hidePlaces: true },
 );
 assert.ok(!joined(shanghaiPrivate).includes('甲地'), 'Shanghai top labels hide exact place');
 assert.deepEqual(shanghaiPrivate._topLabels || [], [], 'Shanghai privacy export emits no marker labels');

 const privateFilename = redactShareFilename(privacyReport.filename, privacyReport, {
  hidePlaces: true,
  hidePartners: true,
 });
 for (const sensitive of ['甲地', '甲地别名', '秘密同伴']) {
  assert.ok(!privateFilename.includes(sensitive), 'filename hides: ' + sensitive);
 }

 // A sample where the place alias and partner name are actually painted:
 // hiding one category must mask only that name and keep the other text/counts.
 const drawnNames = {
  ...privacyReport,
  custom: true,
  heading: '秘密同伴的地点回顾',
  dates: '',
  top: [['甲地别名', 3], ['乙地', 2]],
  farthestPlace: { name: '甲地别名', km: 12.3 },
 };
 const normalDrawn = drawAnnualCard({ ...drawnNames }, nationalMap, palette, 'card');
 const normalDrawnText = joined(normalDrawn);
 assert.ok(normalDrawnText.includes('秘密同伴'), 'normal drawable text contains the partner name');
 assert.ok(normalDrawnText.includes('甲地别名'), 'normal drawable text contains the place alias');
 assert.ok(normalDrawnText.includes('3次') && normalDrawnText.includes('时段回顾'), 'normal drawable text keeps counts and labels');

 const drawnHidePartners = drawAnnualCard({ ...drawnNames }, nationalMap, palette, 'card', null, {
  hidePartners: true,
 });
 const drawnHidePartnersText = joined(drawnHidePartners);
 assert.ok(!drawnHidePartnersText.includes('秘密同伴'), 'partner-only hides the painted partner name');
 assert.ok(!drawnHidePartnersText.includes('小秘'), 'partner-only hides the partner alias');
 assert.ok(drawnHidePartnersText.includes('甲地别名'), 'partner-only keeps the painted place alias');
 assert.ok(drawnHidePartnersText.includes('3次'), 'partner-only keeps counts');

 const drawnHidePlaces = drawAnnualCard({ ...drawnNames }, nationalMap, palette, 'card', null, {
  hidePlaces: true,
 });
 const drawnHidePlacesText = joined(drawnHidePlaces);
 assert.ok(!drawnHidePlacesText.includes('甲地别名') && !drawnHidePlacesText.includes('甲地'), 'place-only hides the painted place alias');
 assert.ok(drawnHidePlacesText.includes('秘密同伴'), 'place-only keeps the painted partner name');
 assert.ok(drawnHidePlacesText.includes('时段回顾'), 'place-only keeps labels');
 for (const count of ['9', '7', '5', '3']) assert.ok(labelsOf(drawnHidePlaces).includes(count), 'place-only keeps summary count ' + count);

 const drawnHideBoth = drawAnnualCard({ ...drawnNames }, nationalMap, palette, 'card', null, {
  hidePartners: true,
  hidePlaces: true,
 });
 const drawnHideBothText = joined(drawnHideBoth);
 assert.ok(!drawnHideBothText.includes('甲地别名') && !drawnHideBothText.includes('秘密同伴'), 'combined privacy hides both painted names');
 assert.ok(drawnHideBothText.includes('时段回顾'), 'combined privacy keeps labels');
 for (const count of ['9', '7', '5', '3']) assert.ok(labelsOf(drawnHideBoth).includes(count), 'combined privacy keeps summary count ' + count);
}

console.log('Share card V3 layouts: passed');

// Realistic cluster of twelve places: keep the ten most frequent and avoid the inset.
const denseMarkers=Array.from({length:12},(_,i)=>({
 name:'样例地点'+i, count:20-i, x:290+50*Math.cos(i*2.31),y:273+38*Math.sin(i*2.31),radius:6,
}));
const denseResult=v3DrawShanghaiTopLabels(recorderCanvas().getContext('2d'),denseMarkers.reverse(),{
 mapRect:{x:24,y:105,width:1032,height:957},logicalWidth:590,logicalHeight:547,
 avoidRects:[{x:806,y:105,width:250,height:248}],
});
assert.equal(denseResult.labels.length,10);
assert.equal(denseResult.labels[0].size,32,'PNG top labels keep their original card proportion');
for(const [i,{box,name,rank}] of denseResult.labels.entries()){
 assert.equal(rank,i+1);
 assert.equal(name,'样例地点'+i);
 assert.ok(box.right<806 || box.top>353);
 for(const {box:b} of denseResult.labels.slice(0,i)){
  assert.ok(box.right<=b.left || box.left>=b.right || box.bottom<=b.top || box.top>=b.bottom);
  }
}

// Export labels extend leaders into the label box toward the glyphs without
// crossing text, and merge projected-coincident places to one representative.
{
 const markers=[
  {name:'重合代表',count:9,x:300,y:273,radius:6},
  {name:'重合副点甲',count:7,x:300.4,y:273.2,radius:6},
  {name:'重合副点乙',count:5,x:299.7,y:272.8,radius:6},
  {name:'相邻点',count:4,x:342,y:273,radius:6},
  {name:'长名称地点合成测试分馆东门店（一号店）'.repeat(2),count:3,x:220,y:330,radius:6},
 ];
 const canvas=recorderCanvas();
 const result=v3DrawShanghaiTopLabels(canvas.getContext('2d'),markers,{
  mapRect:{x:24,y:105,width:1032,height:957},logicalWidth:552,logicalHeight:547,
 });
 assert.equal(result.labels.filter(label=>label.name.includes('重合')).length,1,'coincident projected markers emit one representative label');
 const representative=result.labels.find(label=>label.name==='重合代表');
 assert.ok(representative?.merged,'representative label records its merged members');
 assert.deepEqual(representative.members,['重合代表','重合副点甲','重合副点乙']);
 assert.equal(representative.count,21,'merged label preserves combined place count');
 assert.ok(result.labels.some(label=>label.name==='相邻点'),'distinguishable adjacent point keeps its own label');
 assert.equal(result.labels.filter(label=>label.merged).length,1,'only coincident points merge');
 for(const label of result.labels){
  const {box,leaderEnd,lines,size,rank}=label;
  assert.ok(leaderEnd.x>box.left&&leaderEnd.x<box.right&&leaderEnd.y>box.top&&leaderEnd.y<box.bottom,
   'leader extends inside the label box: '+label.name);
  const textX=box.left+(rank<=5?54:10);
  const textTop=box.top+7;
  const distance=Math.min(...lines.map((line,index)=>{
   const rect={left:textX,top:textTop+index*(size+4),right:textX+line.length*12,bottom:textTop+index*(size+4)+size};
   return Math.hypot(
    Math.max(rect.left-leaderEnd.x,0,leaderEnd.x-rect.right),
    Math.max(rect.top-leaderEnd.y,0,leaderEnd.y-rect.bottom),
   );
  }));
  assert.ok(distance<=4,'leader stays close to actual glyphs: '+label.name);
 }
 assert.equal(canvas.lines.filter(path=>path.length===2).length,result.labels.length*2,'one outlined leader per exported label');
}
