import assert from 'node:assert/strict';
import { ANNUAL_V3, mapAttribution, v3DrawMapIcon, v3DrawTitleIcon, v3DrawShanghaiTopLabels } from '../lib/map-shared.js';

// share-card.js draws onto a canvas at runtime. Node has no canvas, so install
// a minimal recording canvas and inspect the labels, rectangles and images.
function recorderCanvas() {
 const canvas = {
  images: [],
  texts: [],
  rects: [],
  arcs: [],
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
  beginPath() {
   this._rect = null;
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
   canvas.texts.push({ text: String(text), x, y, font: this.font, align: this.textAlign });
  },
  strokeText(text, x, y) {
   canvas.texts.push({ text: String(text), x, y, font: this.font, align: this.textAlign });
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
  moveTo() {},
  lineTo() {},
  stroke() {
   canvas.strokes += 1;
   canvas.strokeStyles.push(this.strokeStyle);
  },
  setLineDash() {},
  closePath() {},
 };
 return canvas;
}

globalThis.document = { createElement: () => recorderCanvas() };
const { drawAnnualCard } = await import('../lib/share-card.js');

const palette = { deep: '#103e33', soft: '#e8efe9', accent: '#2f7d6d', canvas: '#f3f6f0', highlight: '#d16b3f' };
const nationalMap = { width: 976, height: 850 };
const shanghaiMain = { width: 1104, height: 1094 };
const shanghaiLocator = { width: 1104, height: 1094 };
const labelsOf = (canvas) => canvas.texts.map((entry) => entry.text);
const joined = (canvas) => labelsOf(canvas).join('\n');
const base = {
 heading: '2026 年度回顾',
 start: new Date(2026, 0, 1),
 end: new Date(2026, 11, 31),
 dates: '2026年1月1日 – 2026年12月31日',
 coverage: '2 个省份 · 3 个城市',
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
assert.match(featured.texts.find(t=>t.text==='9').font,/90px/);
assert.ok(!featured.texts.some(t=>t.y<330 && ['件','天','位','座','个'].includes(t.text)));

for (const expected of [
 'Atlas · 2026 年度回顾',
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
assert.ok(customLabels.includes('同月合计') && !customLabels.includes('月度统计'));
assert.ok(customLabels.includes('Atlas · 2025年12月1日 – 2026年2月1日 时段回顾'), 'custom period header');
assert.ok(customLabels.includes('2025年12月31日 · 5个地点'), 'custom memory day keeps its year and place count');

for (const hidden of ['新地点', '事件同比', '首次记录', '重访']) {
 assert.ok(!joined(custom).includes(hidden), 'custom hides unavailable metric: ' + hidden);
}

// Events and days share the left axis while places use the right.
for (const [title, center] of [['月度统计',540],['特色活动',207.5],['年度记忆',736]]) {
 const heading = featured.texts.find(entry => entry.text === title);
 assert.equal(heading.align,'center',title+' centers its text');
 assert.equal(heading.x,center,title+' uses its own panel midpoint');
}
const monthlyLegend = featured.texts.filter(entry=>entry.y===286);
assert.deepEqual(monthlyLegend.map(({text,x,align})=>[text,x,align]),[
 ['事件',139,'left'],['天数',284,'left'],['地点',996,'right'],
],'line legends start at the left axis and the bar legend ends at the right axis');
for (const expected of [
 '月度统计',
 '天数',
 '事件',
 '地点',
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
assert.ok(!labels.includes('活跃热力图'));
for (const expected of [
 '特色活动',
 '餐饮',
 '散步',
 '电影',
 '看展',
 '现场音乐',
  '年度记忆', '单日足迹之最', '3月6日 · 4个地点', '年度据点', '甲地', '3次',
]) {
 assert.ok(labelsOf(featured).includes(expected), 'bottom module label: ' + expected);
}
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
 assert.ok(title && fontSize(title) >= 40, 'memory panel title is enlarged');
 assert.ok(label && fontSize(label) >= 36, 'memory item labels are enlarged');
 assert.ok(far && fontSize(far) >= 36, 'farthest footprint label is enlarged');
 assert.ok(texts.some((entry) => entry.text === '1235 公里'), 'farthest footprint distance is kept');
 const farIndex = texts.indexOf(far);
 const farLines = texts
  .slice(farIndex + 1)
  .filter((entry) => entry.align === 'left' && entry.x === 416 + 10 && /^500 /.test(entry.font));
 assert.equal(farLines.length, 2, 'long farthest place names wrap onto two lines');
 assert.equal(farLines.map((entry) => entry.text).join(''), farName, 'wrapped lines keep the full place name');
 for (const line of farLines) {
  assert.ok(line.x + line.text.length * 12 <= 416 + 640 - 10 + 0.01, 'wrapped name stays inside the panel padding');
 }
 const lastBottom = farLines.at(-1).y + fontSize(farLines.at(-1));
 const leftLastBottom = 648 + 76 + 4.5 * ((416 - 76) / 5) + 34 / 2;
 assert.ok(Math.abs(lastBottom - leftLastBottom) < 0.01, 'farthest name block bottom aligns with the left activity last row');
 assert.ok(648 + 416 - lastBottom >= 14, 'farthest name block keeps a safe bottom margin');
 const nameLines = texts
  .filter((entry) => entry.x === 416 + 10 && entry.align === 'left' && /^500 /.test(entry.font))
  .sort((a, b) => a.y - b.y);
 for (let index = 1; index < nameLines.length; index++) {
  assert.ok(
   nameLines[index].y >= nameLines[index - 1].y + fontSize(nameLines[index - 1]),
   'wrapped place lines never collide across blocks',
  );
 }
 const dayLabel = texts.find((entry) => entry.text === '单日足迹之最');
 const dayValue = texts.find((entry) => entry.text === '3月6日 · 4个地点');
 assert.ok(dayLabel && dayValue && dayValue.x - dayValue.text.length * 12 > dayLabel.x + dayLabel.text.length * 12 + 8,
  'memory day label and value keep a readable gap');
 const leftFirstRowCenter = 648 + 76 + 0.5 * ((416 - 76) / 5);
 const rightFirstRowTop = dayLabel.y;
 assert.ok(Math.abs(rightFirstRowTop - (leftFirstRowCenter - 34 / 2)) <= 2,
  'right memory first row aligns with the left activity first row');
 const categoryName = texts.find((entry) => entry.text === '餐饮');
 assert.ok(categoryName && fontSize(categoryName) <= 34 && /^500 /.test(categoryName.font),
  'activity names shrink and drop bolding');
 assert.ok(farLines.every((entry) => fontSize(entry) <= 34), 'memory place names shrink to make room');
}

// ---- National card: light, no sidebar, maximized map, overseas inside map ----
const nationalReport = {
 ...base,
 coverage: '2 个国家/地区 · 14 个省份 · 16 个城市',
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
assert.ok(labelsOf(national).includes('Atlas · 2026 年度回顾'));
const nationalJoined = joined(national);
assert.ok(nationalJoined.replaceAll('\n','').includes('境外：日本·东京都（7月 · 1 天）'), 'overseas included in the map key');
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
 shanghaiCoverage: '17 个地点',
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
 top: [[longTopName, 5], ['乙地', 3]],
 shanghaiPoints: [{ name: longTopName, count: 3 }, { name: '乙地', count: 1 }],
};
const shanghai = drawAnnualCard(shanghaiReport, nationalMap, palette, 'shanghai', {
 main: shanghaiMain,
 locator: shanghaiLocator,
 markers: [
  { name: longTopName, x: 300, y: 300, radius: 7.2, count: 3 },
  { name: '乙地', x: 380, y: 360, radius: 5.6, count: 2 },
  { name: '丙地', x: 165, y: 210, radius: 5.6, count: 5 },
  { name: '丁地', x: 130, y: 90, radius: 5.6, count: 1 },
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
for (const expected of ['上海足迹', 'Atlas · 2026 年度回顾']) {
 assert.ok(shLabels.includes(expected), 'Shanghai card label: ' + expected);
}
assert.ok(!shJoined.includes('2 个省份 · 3 个城市'), 'Shanghai card has no subtitle');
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
assert.ok(!shLabels.some((text) => text.endsWith('…')), 'V3 map labels never use ellipsis');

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
for (const expected of ['数据洞察', '月度统计', '事件', '地点', '特色活动', '年度记忆', '暂无地点记录']) {
 assert.ok(emptyLabels.includes(expected), 'empty card label: ' + expected);
}
assert.ok(emptyLabels.includes('暂无月度记录'));
assert.ok(emptyLabels.includes('暂无类别记录'));
assert.ok(!joined(empty).includes('NaN') && !joined(empty).includes('undefined'));
assert.ok(!emptyLabels.some((text) => text.includes('甲地')));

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
