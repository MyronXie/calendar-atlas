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
const { openReportPreview, prepareReportPreview, refreshAnnualPreview } = createReportPreview({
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
  position.textContent === ['数据洞察', '全国足迹', '上海足迹'][index - 1] + ' ' + index + '/3' &&
  !dialog.classList.contains('annual-grid') &&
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
  assert.equal(position.textContent, '数据洞察 1/3');
 $('report-preview-prev').click();
 await slideReady('shanghai');
 $('report-preview-next').click();
 await slideReady('card');
 assert.equal(activeLabel(), 'card');
 key('ArrowRight');
 await slideReady('national');
  assert.equal(position.textContent, '全国足迹 2/3');
 assert.equal(activeLabel(), 'national');
 await open();
  assert.equal(position.textContent, '数据洞察 1/3');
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
  assert.equal(position.textContent,'上海足迹 3/3');
 // A new touch starts a fresh tap even after a swipe.
 pointer('down', 150, 150, 'touch');
 pointer('up', 150, 150, 'touch');
 await slideReady('card');
 // Some browsers skip click after a swipe, others deliver it late.
 click(image, 150);
  assert.equal(position.textContent,'数据洞察 1/3');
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
  assert.equal(position.textContent, '数据洞察 1/3');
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

test('late world data updates only the national grid card and reuses its PNG for sharing and saving', async (t) => {
 window.innerWidth = 1440;
 t.mock.method(globalThis.navigator, 'canShare', () => true);
 t.mock.method(globalThis.navigator, 'share', async () => {});
 const downloads = [];
 t.mock.method(URL, 'createObjectURL', () => 'blob:test');
 t.mock.method(window.HTMLAnchorElement.prototype, 'click', function () {
  downloads.push(this.download);
 });
 const rendered = [];
 let encodes = 0;
 const renderLayout = async (_, key) => {
  rendered.push(key);
  const slide = result(key);
  const encode = slide.canvas.toBlob;
  slide.canvas.toBlob = (callback) => {
   encodes++;
   encode(callback);
  };
  return slide;
 };
 await openReportPreview('回顾 PNG 预览', false,
  (changedLayout) => prepareReportPreview(renderLayout, () => '失败', changedLayout));
 const cards = [...image.querySelectorAll('[data-slide]')];
 const originalCanvases = cards.map(card => card.querySelector('canvas'));
 cards[1].focus();
 refreshAnnualPreview('national');
 assert.equal($('report-preview-save').disabled, false, 'the selected insights card remains downloadable');
 await until(() => cards[1].querySelector('canvas'), 'updated national card');
 assert.deepEqual(rendered, ['card', 'national', 'shanghai', 'national']);
 assert.equal(document.activeElement, cards[1]);
 assert.equal(position.textContent, '数据洞察 1/3');
 assert.equal(cards[0].querySelector('canvas'), originalCanvases[0]);
 assert.notEqual(cards[1].querySelector('canvas'), originalCanvases[1]);
 assert.equal(cards[2].querySelector('canvas'), originalCanvases[2]);
 click(cards[1]);
 await until(() => !share.hidden, 'updated national share');
 await share.onclick();
 await $('report-preview-save').onclick();
 assert.deepEqual(downloads, ['national.png']);
 assert.equal(encodes, 1);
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

test('share errors clear on retry, cancel and slide changes while late responses cannot overwrite newer work', async () => {
 window.innerWidth = 1440;
 const pending = [];
 Object.defineProperty(globalThis.navigator, 'share', {
  value: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  configurable: true,
 });
 Object.defineProperty(globalThis.navigator, 'canShare', { value: () => true, configurable: true });
 Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
 const notices = { card: '数据提示', national: '全国提示', shanghai: '上海提示' };
 const noticeRender = () =>
  prepareReportPreview(async (_, key) => ({ ...result(key), notice: notices[key] }), () => '失败');
 await openReportPreview('回顾 PNG 预览', false, noticeRender);
 assert.equal(dialog.classList.contains('annual-grid'), true);
 const cards = [...image.querySelectorAll('.annual-slide-card')];
 const status = $('report-preview-status');
 const startShare = async () => {
  const promise = share.onclick();
  return { promise, request: pending[pending.length - 1] };
 };
 click(cards[1]);
  await until(() => !share.hidden && position.textContent.startsWith('全国足迹 2/3'), 'national share ready');
 assert.equal(status.textContent, '全国提示', 'the image notice is shown by default');
 let shareAttempt = await startShare();
 shareAttempt.request.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
 await shareAttempt.promise;
 assert.equal(status.textContent, '分享不可用，请下载 PNG。');
 shareAttempt = await startShare();
 assert.equal(status.textContent, '全国提示', 'retrying share clears the previous error immediately');
 shareAttempt.request.resolve();
 await shareAttempt.promise;
 assert.equal(status.textContent, '全国提示', 'successful retry keeps the image notice');
 shareAttempt = await startShare();
 shareAttempt.request.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
 await shareAttempt.promise;
 assert.equal(status.textContent, '分享不可用，请下载 PNG。');
 shareAttempt = await startShare();
 shareAttempt.request.reject(Object.assign(new Error('cancel'), { name: 'AbortError' }));
 await shareAttempt.promise;
 assert.equal(status.textContent, '全国提示', 'cancelling clears the previous share error');
 shareAttempt = await startShare();
 shareAttempt.request.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
 await shareAttempt.promise;
 assert.equal(status.textContent, '分享不可用，请下载 PNG。');
 click(cards[2]);
  await until(() => !share.hidden && position.textContent.startsWith('上海足迹 3/3'), 'shanghai share ready');
 assert.equal(status.textContent, '上海提示', 'switching images clears the share error and shows the new notice');
 shareAttempt = await startShare();
 click(cards[0]);
  await until(() => position.textContent.startsWith('数据洞察 1/3') && share.hidden, 'card selected');
 assert.equal(status.textContent, '数据提示');
 shareAttempt.request.reject(Object.assign(new Error('late'), { name: 'NotAllowedError' }));
 await shareAttempt.promise;
 assert.equal(status.textContent, '数据提示', 'a late failure cannot overwrite a newer slide');
 click(cards[1]);
  await until(() => !share.hidden && position.textContent.startsWith('全国足迹 2/3'), 'national share ready again');
 shareAttempt = await startShare();
 click(cards[0]);
  await until(() => position.textContent.startsWith('数据洞察 1/3') && share.hidden, 'card selected again');
 shareAttempt.request.resolve();
 await shareAttempt.promise;
 assert.equal(status.textContent, '数据提示', 'a late success cannot overwrite a newer slide');
});

test('failed map slides show clear states while data insight stays previewable and savable offline', async () => {
 window.innerWidth = 1440;
 const renderWithMapFailure = () =>
  prepareReportPreview(async (_, key) => {
   if (key !== 'card') throw new Error('地图加载失败，无法生成' + (key === 'national' ? '全国足迹' : '上海足迹') + '。');
   return result(key);
  }, () => '失败');
 await openReportPreview('回顾 PNG 预览', false, renderWithMapFailure);
 const cards = [...image.querySelectorAll('.annual-slide-card')];
 assert.equal(cards.length, 3);
 assert.equal(cards[0].querySelector('canvas') !== null, true, 'data insights still renders when maps fail');
 assert.ok(cards[1].classList.contains('is-failed') && cards[2].classList.contains('is-failed'));
 assert.match(cards[1].textContent, /全国足迹/);
 assert.match(cards[1].textContent, /地图加载失败/);
 assert.equal(cards[1].getAttribute('aria-label'), '全国足迹，生成失败');
 assert.equal($('report-preview-save').disabled, false);
 click(cards[1]);
  assert.equal($('report-preview-save').disabled, true, 'failed slide cannot be saved as a broken file');
  assert.match($('report-preview-status').textContent, /全国足迹/);
  assert.match($('report-preview-status').textContent, /地图加载失败/);
  const downloads = [];
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = () => {
   return 'blob:test';
  };
 URL.revokeObjectURL = () => {};
 const linkClick = window.HTMLAnchorElement.prototype.click;
 window.HTMLAnchorElement.prototype.click = function () {
  downloads.push(this.download);
  };
  try {
   click(cards[0]);
   await until(() => $('report-preview-save').disabled === false, 'data insight selected');
   await $('report-preview-save').onclick();
   assert.deepEqual(downloads, ['card.png'], 'single data insight save works offline');
   window.innerWidth = 390;
  dialog.close();
  dialog.onclose();
  await openReportPreview('回顾 PNG 预览', false, renderWithMapFailure);
  key('ArrowRight');
  await until(() => activeLabel() === undefined && image.querySelector('.preview-failed-card'), 'single failed slide');
  assert.match(image.textContent, /全国足迹/);
  assert.match(image.textContent, /地图加载失败/);
  assert.equal($('report-preview-save').disabled, true);
  key('ArrowLeft');
  await until(() => activeLabel() === 'card' && image.querySelector('canvas'), 'back to data insight');
  assert.equal($('report-preview-save').disabled, false);
 } finally {
  window.HTMLAnchorElement.prototype.click = linkClick;
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
 }
});
