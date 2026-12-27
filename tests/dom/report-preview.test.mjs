import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

const html = [
 '<dialog id="report-preview-dialog">',
 '<h2 id="report-preview-title"></h2>',
 '<select id="report-preview-layout"></select>',
 '<button id="report-share" hidden></button>',
 '<button id="report-preview-save" disabled></button>',
 '<button id="report-preview-close"></button>',
 '<fieldset id="trip-share-options" hidden><input id="trip-share-people" type="checkbox"></fieldset>',
 '<div id="report-preview-nav" hidden><button id="report-preview-prev">←</button><small id="report-preview-position"></small><button id="report-preview-next">→</button></div>',
 '<div id="report-preview-image"></div>',
 '<small id="report-preview-status"></small>',
 '</dialog>',
].join('');
const window = setupDom(html);

const dialog = document.getElementById('report-preview-dialog');
dialog.showModal = function () {
 this.open = true;
};
dialog.close = function () {
 this.open = false;
};
window.innerWidth = 390;

const $ = (id) => document.getElementById(id);
const { createReportPreview } = await import('../../ui/report-preview.js');
const { openReportPreview, prepareReportPreview } = createReportPreview({
 $,
 clearTripExportMap() {},
});

const layout = $('report-preview-layout');
const position = $('report-preview-position');
const image = $('report-preview-image');
const share = $('report-share');
const options = () => Array.from(layout.options, (o) => o.value);
async function until(ready, description) {
 const deadline = Date.now() + 3000;
 while (!ready()) {
  if (Date.now() >= deadline) assert.fail('Timed out waiting for ' + description + ': ' + position.textContent + ', ' + activeLabel());
  await new Promise(resolve => setTimeout(resolve, 5));
 }
}
function slideReady(label) {
 const index = ['card', 'national', 'shanghai'].indexOf(label) + 1;
 return until(() => activeLabel() === label && image.getAttribute('aria-busy') === 'false' &&
  position.textContent.startsWith(index + ' / 3') && !dialog.classList.contains('annual-grid') &&
  !$('report-preview-save').disabled, label);
}
const result = (label) => {
 const canvas = document.createElement('canvas');
 canvas.toBlob = (callback) => callback(new Blob(['png-' + label], { type: 'image/png' }));
 return { canvas, label, filename: label };
};
const render = () => prepareReportPreview(async (_, key) => result(key), () => '失败');
const open = () => openReportPreview('回顾 PNG 预览', false, render);
const activeLabel = () => image.querySelector('canvas')?.getAttribute('aria-label');
function pointer(type, x, y, pointerType = 'mouse') {
 const e = new Event('pointer' + type);
 Object.assign(e, { pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, pointerType });
 image.dispatchEvent(e);
}
function swipe(x, y = 0, pointerType = 'mouse') {
 pointer('down', 100, 100, pointerType);
 pointer('move', 100 + x, 100 + y, pointerType);
 pointer('up', 100 + x, 100 + y, pointerType);
}
function key(key) {
 image.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
}
function click(target, x = 400) {
 target.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: x }));
}

test('annual preview removes the layout dropdown and keeps a resettable position indicator', async () => {
 await open();
 assert.equal(layout.hidden, true, 'annual preview hides the trip layout dropdown');
 assert.deepEqual(options(), [], 'annual preview no longer builds layout options');
 assert.match(position.textContent, /1 \/ 3/);
 assert.equal(position.textContent, '1 / 3');
 $('report-preview-prev').click();
 await slideReady('shanghai');
 $('report-preview-next').click();
 await slideReady('card');
 assert.equal(activeLabel(), 'card');
 key('ArrowRight');
 await slideReady('national');
 assert.match(position.textContent, /2 \/ 3/);
 assert.equal(activeLabel(), 'national');
 await open();
 assert.match(position.textContent, /1 \/ 3/);
 assert.equal(activeLabel(), 'card');
});

test('swipes wrap, vertical gestures do not switch, taps advance, while mouse click and keys do', async (t) => {
 t.mock.method(globalThis,'requestAnimationFrame',callback=>setTimeout(()=>callback(Date.now()),45));
 await open();
 swipe(5);
 swipe(60, 100);
 pointer('down', 200, 50);
 pointer('cancel', 20, 50);
 pointer('up', 20, 50);
 assert.equal(activeLabel(), 'card');
 swipe(80);
 await slideReady('shanghai');
 assert.equal(activeLabel(), 'shanghai');
 swipe(-80);
 await slideReady('card');
 assert.equal(activeLabel(), 'card');
 swipe(-80);
 await slideReady('national');
 swipe(-80);
 await slideReady('shanghai');
 assert.equal(activeLabel(), 'shanghai');
 click(image,400);
 assert.match(position.textContent,/3 \/ 3/);
 // A new touch starts a fresh tap even after a swipe.
 pointer('down', 150, 150, 'touch');
 pointer('up', 150, 150, 'touch');
 await slideReady('card');
 // Some browsers skip click after a swipe, others deliver it late.
 click(image, 150);
 assert.match(position.textContent,/1 \/ 3/);
 await slideReady('card');
 assert.equal(activeLabel(), 'card');
 await open();
 click(image, 400);
 await slideReady('national');
 assert.equal(activeLabel(), 'national');
 key('End');
 await slideReady('shanghai');
 assert.equal(activeLabel(), 'shanghai');
 key('Home');
 await slideReady('card');
 assert.equal(activeLabel(), 'card');
});

test('late render never replaces a newer selected slide', async () => {
 await open();
 let release;
 const slow = prepareReportPreview(
  () => new Promise((resolve) => {
   release = () => resolve(result('stale'));
  }),
  () => '失败',
 );
 await until(() => release, 'slow render start');
 assert.ok(release, 'slow render started');
 key('ArrowRight');
 await slideReady('national');
 assert.equal(activeLabel(), 'national', 'newer render wins while the old one is pending');
 release();
 await slow;
 await slideReady('national');
 assert.equal(activeLabel(), 'national', 'stale render cannot replace the active slide');
 assert.equal($('report-preview-save').disabled, false);
});

test('wide desktop renders three cards side by side and switching updates download and share targets', async () => {
 window.innerWidth = 1440;
 const shares = [];
 Object.defineProperty(globalThis.navigator, 'share', {
  value: async ({ files }) => shares.push(files[0].name),
  configurable: true,
 });
 Object.defineProperty(globalThis.navigator, 'canShare', { value: () => true, configurable: true });
 Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
 const downloads = [];
 const originalCreate = URL.createObjectURL;
 const originalRevoke = URL.revokeObjectURL;
 URL.createObjectURL = () => 'blob:test';
 URL.revokeObjectURL = () => {};
 await open();
 assert.equal(dialog.classList.contains('annual-grid'), true);
 const cards = [...image.querySelectorAll('.annual-slide-card')];
 assert.equal(cards.length, 3, 'all three annual layouts are rendered together on wide screens');
 assert.equal(cards[0].getAttribute('aria-pressed'), 'true');
 assert.deepEqual(
  cards.map((card) => card.getAttribute('aria-label')),
  ['数据洞察，选择此图', '全国足迹，选择此图', '上海足迹，选择此图'],
 );
 assert.ok(cards.every((card) => card.querySelector('canvas').getAttribute('aria-hidden') === 'true'));
 assert.equal(cards[0].querySelector('canvas').getAttribute('aria-label'), null);
 assert.equal($('report-preview-save').getAttribute('aria-label'), '下载数据洞察 PNG');
 assert.equal(position.textContent, '1 / 3');
 assert.equal(share.hidden, true, 'data insights preview does not expose the extra share button');
 click(cards[1]);
 await until(() => !share.hidden, 'map share');
 assert.equal(cards[1].getAttribute('aria-pressed'), 'true');
 assert.equal($('report-preview-save').getAttribute('aria-label'), '下载全国足迹 PNG');
 assert.equal(share.hidden, false, 'national map keeps native sharing');
 cards[1].dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
 assert.equal(cards[2].getAttribute('aria-pressed'),'true');
 cards[2].dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
 await until(() => !share.hidden, 'keyboard selection share');
 await share.onclick();
 assert.deepEqual(shares, ['national.png']);
 click(cards[0]);
 await until(() => share.hidden, 'hidden share');
 assert.equal(share.hidden, true, 'returning to data insights hides sharing again');
 assert.equal($('report-preview-save').getAttribute('aria-label'), '下载数据洞察 PNG');
 // Saving downloads the currently active slide.
 const linkClick = window.HTMLAnchorElement.prototype.click;
 window.HTMLAnchorElement.prototype.click = function () {
  downloads.push(this.download);
 };
 await $('report-preview-save').onclick();
 window.HTMLAnchorElement.prototype.click = linkClick;
 assert.deepEqual(downloads, ['card.png']);
 // Narrowing the viewport returns to a single active slide and keeps the selection.
 window.innerWidth = 390;
 window.dispatchEvent(new window.Event('resize'));
 await slideReady('card');
 assert.equal(dialog.classList.contains('annual-grid'), false);
 assert.equal(image.querySelectorAll('canvas').length, 1);
 assert.equal(activeLabel(), 'card');
 URL.createObjectURL = originalCreate;
 URL.revokeObjectURL = originalRevoke;
});

test('trip layout options and touch controls remain independent', async () => {
 window.innerWidth = 390;
 await openReportPreview('行程 PNG 预览', true, render);
 assert.equal(layout.hidden, false);
 assert.deepEqual(options(), ['full', 'card']);
 swipe(-90);

 assert.equal(layout.value, 'full');
 assert.ok($('report-preview-nav').hidden);
 assert.equal($('trip-share-options').hidden, false);
 layout.value = 'card';
 await layout.onchange();

 assert.equal(activeLabel(), 'card');
});
