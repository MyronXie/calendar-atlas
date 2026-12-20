import assert from 'node:assert/strict';

// share-card.js draws onto a real canvas at runtime. Node has no canvas, so we
// install a minimal recording canvas as `document.createElement('canvas')` and
// inspect the labels/rectangles it receives.
function cardCanvas() {
 const canvas = { images: [], texts: [], rects: [], width: 0, height: 0, getContext: () => ctx };
 const ctx = {
  fillStyle: '',
  font: '',
  textAlign: '',
  textBaseline: '',
  imageSmoothingQuality: '',
  _rect: null,
  beginPath() {
   this._rect = null;
  },
  roundRect(x, y, width, height) {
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
   canvas.texts.push({ text, x, y, font: this.font });
  },
  measureText(text) {
   return { width: String(text).length * 12 };
  },
  drawImage(image, x, y, width, height) {
   canvas.images.push({ image, x, y, width, height });
  },
 };
 return canvas;
}

globalThis.document = { createElement: () => cardCanvas() };
const { drawAnnualCard } = await import('../lib/share-card.js');

const palette = { deep: '#243b3a', soft: '#e8efe9', accent: '#2f7d6d' };
const map = { width: 400, height: 400 };
const base = {
 heading: '2025 年度回顾',
 dates: '2025年1月1日 – 2025年12月31日',
 coverage: '2 个省份 · 3 个城市',
 top: [['甲地', 3], ['乙地', 2], ['丙地', 1]],
 stats: [['事件', 9], ['天数', 7], ['地点', 5]],
};

// Off: both the annual full image and the 4:5 card only carry three numbers.
const three = drawAnnualCard({ ...base }, map, palette);
assert.equal(three.width, 1080, 'card keeps the 4:5 width');
assert.equal(three.height, 1350, 'card keeps the 4:5 height');
let labels = three.texts.map((entry) => entry.text);
for (const label of ['事件', '天数', '地点']) assert.ok(labels.includes(label), 'three-card label: ' + label);
assert.ok(!labels.includes('同伴'), 'companion count stays hidden by default');
assert.equal(three.rects.filter((rect) => rect.height === 124).length, 3, 'three stat cells');

// On: the same card draws the companion count as the fourth cell. Only the
// numeric count is drawn, never a companion name.
const four = drawAnnualCard(
 { ...base, stats: [...base.stats, ['同伴', 3]] },
 map,
 palette,
);
labels = four.texts.map((entry) => entry.text);
for (const label of ['事件', '天数', '地点', '同伴']) assert.ok(labels.includes(label), 'four-card label: ' + label);
assert.ok(labels.includes('3'), 'companion count value is drawn');
assert.equal(four.rects.filter((rect) => rect.height === 124).length, 4, 'four stat cells');

delete globalThis.document;
console.log('Share card companion toggle: passed');
