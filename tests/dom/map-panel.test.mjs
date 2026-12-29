import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(`
 <div id="map"><div id="map-point-hint" hidden></div>
  <div id="map-touch-actions" hidden><p id="map-touch-summary"></p>
   <button id="map-touch-confirm"></button><button id="map-touch-cancel"></button></div>
 </div>
`);

const { createMapPanelInteractions } = await import('../../ui/map-panel.js');

test('map panel interactions classify touches and route visits through preview/confirm', () => {
 const opened = [];
 const interactions = createMapPanelInteractions({
  $: (id) => document.getElementById(id),
  getPickMode: () => false,
  finishRegionZoom: () => {},
  openPlace: (name) => opened.push(name),
 });
 assert.equal(interactions.isMapTouch({ pointerType: 'touch' }), true);
 assert.equal(interactions.isMapTouch({ pointerType: 'mouse' }), false);
 const handlers = {};
 const attrs = {};
 const layer = {
  on(event, callback) {
   handlers[event] = callback;
  },
  getElement: () => ({ setAttribute: (key, value) => (attrs[key] = value) }),
 };
 interactions.bindMapVisit(layer, '外滩 · 1次', () => {}, () => ({ name: '外滩' }));
 handlers.add();
 assert.equal(attrs['aria-label'], '外滩 · 1次，查看详情');
 handlers.click({ originalEvent: { pointerType: 'mouse' } });
 assert.deepEqual(opened, ['外滩']);
 handlers.click({ originalEvent: { pointerType: 'touch' } });
 assert.equal(document.getElementById('map-touch-actions').hidden, false);
 assert.equal(document.getElementById('map-touch-summary').textContent, '外滩 · 1次');
 document.getElementById('map-touch-confirm').onclick();
 assert.deepEqual(opened, ['外滩', '外滩']);
 assert.equal(document.getElementById('map-touch-actions').hidden, true);
 const hint = {
  style: { setProperty() {} },
  getBoundingClientRect: () => ({ width: 80, height: 20 }),
 };
 interactions.positionHint(hint, { left: 40, right: 60, top: 80, bottom: 90 });
 assert.match(hint.style.left, /px$/);
 assert.match(hint.style.top, /px$/);
});
