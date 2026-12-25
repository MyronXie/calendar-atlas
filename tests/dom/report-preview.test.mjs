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

const layout = $('report-preview-layout');
const position = $('report-preview-position');
const image = $('report-preview-image');
const options = () => Array.from(layout.options, o => o.value);
const result = label => ({ canvas: document.createElement('canvas'), label, filename: label });
const render = () => prepareReportPreview(async (_, key) => result(key), () => '失败');
const open = () => openReportPreview('回顾 PNG 预览', false, render);
function pointer(type, x, y) {
 const e = new Event('pointer' + type);
 Object.assign(e, { pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y });
 image.dispatchEvent(e);
}
function swipe(x, y = 0) {
 pointer('down', 100, 100);
 pointer('move', 100+x, 100+y);
 pointer('up', 100+x, 100+y);
}
test('annual preview has three square layouts, with a resettable position indicator', async () => {
 await open();
 assert.deepEqual(options(), ['card','national','shanghai']);
 assert.match(position.textContent, /1 \/ 3/);
 assert.equal(layout.options[0].textContent,'数据洞察');
 layout.value = 'national';
 await layout.onchange();
 assert.match(position.textContent, /2 \/ 3/);
 await open();
 assert.equal(layout.value,'card');
});
test('horizontal swipes wrap and vertical gestures, taps and cancelled gestures do not change slides', async () => {
 await open();
 swipe(5); swipe(60, 100);
 pointer('down',200,50); pointer('cancel',20,50); pointer('up',20,50);
 assert.equal(layout.value,'card');
 swipe(80);
 assert.equal(layout.value,'shanghai');
 swipe(-80);
 assert.equal(layout.value,'card');
 swipe(-80); swipe(-80);
 assert.equal(layout.value,'shanghai');
});
test('late render never replaces the selected slide',async()=>{
 await open();
 let resolve;
 const slow = prepareReportPreview(()=>new Promise(r=>{resolve=r;}),()=> '失败');
 while(!resolve) await new Promise(r=>setTimeout(r,5));
 layout.value='national';
 await layout.onchange();
 resolve(result('stale'));
 await slow;
 assert.equal(image.querySelector('canvas').getAttribute('aria-label'),'national');
 assert.equal($('report-preview-save').disabled,false);
});
test('trip layout options and touch controls remain independent',async()=>{
 await openReportPreview('行程 PNG 预览',true,render);
 assert.deepEqual(options(),['full','card']);
 swipe(-90);
 assert.equal(layout.value,'full');
 assert.ok(position.hidden);
 assert.equal($('trip-share-options').hidden,false);
});
