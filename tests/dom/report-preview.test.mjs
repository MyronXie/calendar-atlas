import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

const html = [
 '<dialog id="report-preview-dialog">',
 '<h2 id="report-preview-title"></h2>',
 '<select id="report-preview-layout"><option value="full">完整</option><option value="card">4:5</option></select>',
 '<button id="report-share" hidden></button>',
 '<button id="report-preview-save" disabled></button>',
 '<button id="report-preview-close"></button>',
 '<fieldset id="trip-share-options" hidden><input id="trip-share-people" type="checkbox"></fieldset>',
 '<fieldset id="report-partner-options" hidden><input id="report-preview-partners" type="checkbox"></fieldset>',
 '<div id="report-preview-image"></div>',
 '<small id="report-preview-status"></small>',
 '</dialog>',
].join('');
setupDom(html);

const dialog = document.getElementById('report-preview-dialog');
dialog.showModal = function () {
 this.open = true;
};
dialog.close = function () {
 this.open = false;
};

const $ = (id) => document.getElementById(id);
const { createReportPreview } = await import('../../ui/report-preview.js');
const { openReportPreview, prepareReportPreview } = createReportPreview({
 $,
 clearTripExportMap() {},
});

const partnersToggle = $('report-preview-partners');
const partnerOptions = $('report-partner-options');
const tripOptions = $('trip-share-options');
const layout = $('report-preview-layout');

// The annual export reads this toggle while rendering, so reading it here ties
// the rendered preview to the same value the canvas uses.
function renderPreview() {
 return prepareReportPreview(
  async (current, layoutValue) => ({
   canvas: document.createElement('canvas'),
   filename: '合成',
   label: '合成图',
   notice: '',
   _layout: layoutValue,
   _partners: partnersToggle.checked,
  }),
  () => '预览失败',
 );
}

test('annual preview starts with the companion toggle hidden off', async () => {
 await openReportPreview('回顾 PNG 预览', false, renderPreview);
 assert.equal(partnerOptions.hidden, false, 'companion option is shown for the annual preview');
 assert.equal(tripOptions.hidden, true, 'trip options stay hidden for the annual preview');
 assert.equal(partnersToggle.checked, false, 'companion count defaults to off');
 assert.equal($('report-preview-save').disabled, false, 'a preview canvas is ready');
});

test('turning the companion count on re-renders and survives a layout switch', async () => {
 await openReportPreview('回顾 PNG 预览', false, renderPreview);
 partnersToggle.checked = true;
 await partnersToggle.onchange();
 assert.equal(partnersToggle.checked, true);
 layout.value = 'card';
 await layout.onchange();
 assert.equal(partnersToggle.checked, true, 'layout switch keeps the companion count on');
});

test('a new preview resets the companion toggle to off', async () => {
 await openReportPreview('回顾 PNG 预览', false, renderPreview);
 partnersToggle.checked = true;
 await partnersToggle.onchange();
 await openReportPreview('回顾 PNG 预览', false, renderPreview);
 assert.equal(partnersToggle.checked, false, 'each new preview starts off');
});

test('trip preview hides the annual toggle and leaves its own options alone', async () => {
 await openReportPreview('行程 PNG 预览', true, renderPreview);
 assert.equal(partnerOptions.hidden, true, 'annual companion option hidden for trips');
 assert.equal(tripOptions.hidden, false, 'trip options remain available');
 assert.equal(partnersToggle.onchange, null, 'annual toggle is not wired for trips');
 assert.equal(partnersToggle.checked, false);
});
