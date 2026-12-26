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
 '<small id="report-preview-position" hidden></small>',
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
const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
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
 assert.match(position.textContent, /左右滑动/);
 assert.equal(activeLabel(), 'card');
 key('ArrowRight');
 await tick();
 assert.match(position.textContent, /2 \/ 3/);
 assert.equal(activeLabel(), 'national');
 await open();
 assert.match(position.textContent, /1 \/ 3/);
 assert.equal(activeLabel(), 'card');
});

test('swipes wrap, vertical gestures and taps do not switch, while mouse click and keys do', async () => {
 await open();
 swipe(5);
 swipe(60, 100);
 pointer('down', 200, 50);
 pointer('cancel', 20, 50);
 pointer('up', 20, 50);
 assert.equal(activeLabel(), 'card');
 swipe(80);
 await tick();
 assert.equal(activeLabel(), 'shanghai');
 swipe(-80);
 await tick();
 assert.equal(activeLabel(), 'card');
 swipe(-80);
 await tick();
 swipe(-80);
 await tick();
 assert.equal(activeLabel(), 'shanghai');
 // Touch tap keeps the old no-op behaviour, mouse click advances.
 pointer('down', 150, 150, 'touch');
 pointer('up', 150, 150, 'touch');
 click(image, 150);
 await tick();
 assert.equal(activeLabel(), 'shanghai');
 await open();
 click(image, 400);
 await tick();
 assert.equal(activeLabel(), 'national');
 key('End');
 await tick();
 assert.equal(activeLabel(), 'shanghai');
 key('Home');
 await tick();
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
 for (let i = 0; i < 20 && !release; i++) await tick(5);
 assert.ok(release, 'slow render started');
 key('ArrowRight');
 await tick(50);
 assert.equal(activeLabel(), 'national', 'newer render wins while the old one is pending');
 release();
 await slow;
 await tick(20);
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
 assert.equal(share.hidden, true, 'data insights preview does not expose the extra share button');
 click(cards[1]);
 await tick(40);
 assert.equal(cards[1].getAttribute('aria-pressed'), 'true');
 assert.equal(share.hidden, false, 'national map keeps native sharing');
 assert.ok(shares.length >= 0);
 await share.onclick();
 assert.deepEqual(shares, ['national.png']);
 click(cards[0]);
 await tick(40);
 assert.equal(share.hidden, true, 'returning to data insights hides sharing again');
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
 await tick(220);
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
 await tick();
 assert.equal(layout.value, 'full');
 assert.ok(position.hidden);
 assert.equal($('trip-share-options').hidden, false);
 layout.value = 'card';
 await layout.onchange();
 await tick(40);
 assert.equal(activeLabel(), 'card');
});
