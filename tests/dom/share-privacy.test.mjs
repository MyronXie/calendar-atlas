import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

const window = setupDom(`
 <dialog id="report-preview-dialog">
  <h2 id="report-preview-title"></h2>
  <select id="report-preview-layout"></select>
  <fieldset id="trip-share-options" hidden>
   <label><input id="trip-share-people" type="checkbox">同伴</label>
   <label id="report-hide-partners-option" hidden><input id="report-hide-partners" type="checkbox">隐藏同伴姓名</label>
   <label id="report-hide-places-option" hidden><input id="report-hide-places" type="checkbox">隐藏精确地点</label>
  </fieldset>
  <button id="report-share" hidden></button>
  <button id="report-preview-save" disabled></button>
  <button id="report-preview-close"></button>
  <div id="report-preview-nav" hidden><button id="report-preview-prev">←</button><small id="report-preview-position"></small><button id="report-preview-next">→</button></div>
  <div id="report-preview-image" hidden></div>
  <small id="report-preview-status"></small>
 </dialog>
`);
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
const { openReportPreview, prepareReportPreview } = createReportPreview({ $, clearTripExportMap() {} });
const image = $('report-preview-image');
const status = $('report-preview-status');
const save = $('report-preview-save');
const hidePartners = $('report-hide-partners');
const hidePlaces = $('report-hide-places');

async function until(ready, description) {
 const deadline = Date.now() + 4000;
 while (!ready()) {
  if (Date.now() >= deadline) assert.fail('Timed out waiting for ' + description);
  await new Promise((resolve) => setTimeout(resolve, 5));
 }
}
function fakeCanvas(tag) {
 const canvas = document.createElement('canvas');
 canvas.dataset.tag = tag;
 canvas.toBlob = (callback) => callback(new Blob(['png'], { type: 'image/png' }));
 return canvas;
}
function closeDialog() {
 dialog.close();
 dialog.onclose?.();
}

test('annual privacy defaults off and reuses the shared preview fieldset', async () => {
 hidePartners.checked = true;
 hidePlaces.checked = true;
 await openReportPreview('回顾 PNG 预览', false, () =>
  prepareReportPreview(
   async (current, layout, privacy) => ({
    canvas: fakeCanvas(layout + JSON.stringify(privacy)),
    filename: layout + '.png',
    label: layout,
   }),
   () => '失败',
  ),
 );
 await until(() => image.querySelector('canvas'), 'first slide');
 assert.equal($('trip-share-options').hidden, false, 'annual preview shows the existing option fieldset');
 assert.equal($('report-hide-partners-option').hidden, false);
 assert.equal($('report-hide-places-option').hidden, false);
 assert.equal($('trip-share-people').closest('label').hidden, true, 'trip-only options hide for annual');
 assert.equal(hidePartners.checked, false, 'opening resets partner privacy to the normal export');
 assert.equal(hidePlaces.checked, false, 'opening resets place privacy to the normal export');
 closeDialog();
 await openReportPreview('行程 PNG 预览', true, () =>
  prepareReportPreview(
   async () => ({ canvas: fakeCanvas('trip'), filename: 'trip.png', label: 'trip' }),
   () => '失败',
  ),
 );
 assert.equal($('trip-share-options').hidden, false);
 assert.equal($('report-hide-partners-option').hidden, true);
 assert.equal($('report-hide-places-option').hidden, true);
 assert.equal($('trip-share-people').closest('label').hidden, false);
 closeDialog();
});

test('privacy toggles clear old images immediately, pass current flags and discard stale async results', async () => {
 const calls = [];
 const releases = [];
 let thirdReady;
 await openReportPreview('回顾 PNG 预览', false, () =>
  prepareReportPreview(
   (current, layout, privacy) => {
    calls.push({ layout, privacy });
    if (calls.length === 1)
     return Promise.resolve({
      canvas: fakeCanvas('old'),
      filename: 'old-normal.png',
      label: 'old',
     });
    if (calls.length === 2)
     return new Promise((resolve) => {
      releases.push(() =>
       resolve({ canvas: fakeCanvas('stale'), filename: 'stale.png', label: 'stale' }),
      );
     });
    return Promise.resolve({
     canvas: fakeCanvas('new'),
     filename: 'new-private.png',
     label: 'new',
    });
   },
   () => '失败',
  ),
 );
 await until(() => image.querySelector('canvas[data-tag="old"]'), 'normal export');
 assert.equal(calls[0].privacy.hidePartners, false);
 assert.equal(calls[0].privacy.hidePlaces, false);

 hidePlaces.checked = true;
 hidePlaces.dispatchEvent(new window.Event('change', { bubbles: true }));
 assert.equal(image.querySelector('canvas'), null, 'old image is removed immediately when privacy changes');
 assert.equal(save.disabled, true, 'stale result cannot be downloaded while regenerating');
 assert.match(status.textContent, /正在.*生成预览/);
 await until(() => calls.length >= 2, 'second render request');
 assert.equal(calls[1].privacy.hidePlaces, true);
 assert.equal(calls[1].privacy.hidePartners, false);

 hidePartners.checked = true;
 hidePartners.dispatchEvent(new window.Event('change', { bubbles: true }));
 assert.equal(image.querySelector('canvas'), null, 'second toggle again clears the visible slide');
 await until(() => image.querySelector('canvas[data-tag="new"]'), 'latest private export');
 assert.equal(calls.at(-1).privacy.hidePlaces, true);
 assert.equal(calls.at(-1).privacy.hidePartners, true);
 releases.forEach((release) => release());
 await new Promise((resolve) => setTimeout(resolve, 30));
 assert.equal(image.querySelectorAll('canvas').length, 1);
 assert.equal(image.querySelector('canvas').dataset.tag, 'new', 'stale render never replaces the latest private image');
 assert.equal(save.disabled, false);
 closeDialog();
});

test('wide preview renders all three cards with the same privacy flags and downloads the current result', async () => {
 window.innerWidth = 1440;
 const downloaded = [];
 const originalCreate = URL.createObjectURL;
 const originalRevoke = URL.revokeObjectURL;
 const originalClick = window.HTMLAnchorElement.prototype.click;
 URL.createObjectURL = () => 'blob:test';
 URL.revokeObjectURL = () => {};
 window.HTMLAnchorElement.prototype.click = function () {
  downloaded.push(this.download);
 };
 try {
  const calls = [];
  await openReportPreview('回顾 PNG 预览', false, () =>
   prepareReportPreview(
    async (current, layout, privacy) => {
     calls.push({ layout, privacy });
     return { canvas: fakeCanvas(layout), filename: 'safe-' + layout, label: layout };
    },
    () => '失败',
   ),
  );
  await until(() => image.querySelectorAll('.annual-slide-card canvas').length === 3, 'three cards');
  assert.deepEqual(calls.map((entry) => entry.layout), ['card', 'national', 'shanghai']);
  assert.ok(calls.every((entry) => !entry.privacy.hidePartners && !entry.privacy.hidePlaces));
  assert.equal(save.disabled, false);
  hidePlaces.checked = true;
  hidePlaces.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(
   () =>
    image.querySelectorAll('.annual-slide-card canvas').length === 3 &&
    image.querySelector('.annual-slide-card canvas')?.dataset.tag === 'card' &&
    calls.length === 6,
   'regenerated three cards',
  );
  const latest = calls.slice(-3);
  assert.deepEqual(latest.map((entry) => entry.layout), ['card', 'national', 'shanghai']);
  assert.ok(latest.every((entry) => entry.privacy.hidePlaces === true));
  await save.onclick();
  assert.deepEqual(downloaded, ['safe-card.png'], 'download uses the regenerated privacy result');
  closeDialog();
 } finally {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  window.HTMLAnchorElement.prototype.click = originalClick;
  window.innerWidth = 390;
 }
});
