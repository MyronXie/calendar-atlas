import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnnualMapController } from '../../ui/annual-map.js';

function harness(overrides = {}) {
 const overlay = { open: true };
 const retry = { hidden: false, onclick: null };
 const existing = { outerHTML: '' };
 const body = { inserted: [], insertAdjacentHTML: (where, html) => body.inserted.push([where, html]) };
 const calls = {
  statuses: [],
  pending: [],
  refreshed: 0,
  renderer: null,
  worldLoads: 0,
  chinaLoads: 0,
 };
 const state = { request: 1, view: { mapsReady: false, needsWorld: false }, world: null };
 const controller = createAnnualMapController({
  $: (id) =>
   ({ 'annual-review': overlay, 'annual-map-retry': retry, 'annual-footprint': existing, 'annual-body': body })[id] ||
   null,
  isOverlayOpen: () => overlay.open,
  getOpenRequest: () => state.request,
  getAnnualView: () => state.view,
  getWorld: () => state.world,
  setRenderer: (renderer) => {
   calls.renderer = renderer;
  },
  refreshAnnualData: () => calls.refreshed++,
  loadChina: async () => {
   calls.chinaLoads++;
  },
  loadCityBoundaries: async () => {},
  loadShanghaiLandmarks: async () => {},
  loadWorld: async () => {
   calls.worldLoads++;
   state.world = {};
  },
  loadRenderer: async () => ({ drawNationalFootprintMap() {} }),
  setStatus: (text, announceOnly) => calls.statuses.push([text, Boolean(announceOnly)]),
  setPending: (pending) => calls.pending.push(pending),
  ...overrides,
 });
 return { controller, overlay, retry, existing, body, calls, state };
}

test('annual map loader fetches core layers, renderer and world then refreshes maps', async () => {
 const { controller, retry, calls, state } = harness();
 state.view.needsWorld = true;
 await controller.loadMaps(1);
 assert.deepEqual(calls.statuses, [
  ['正在加载地图边界…', true],
  ['正在加载地图边界…', true],
  ['', false],
 ]);
 assert.deepEqual(calls.pending, [true, false]);
 assert.equal(calls.refreshed, 1);
 assert.ok(calls.renderer);
 assert.equal(calls.worldLoads, 1);
 assert.equal(retry.hidden, true);
 controller.bindRetry();
 assert.equal(typeof retry.onclick, 'function');
});

test('annual map loader ignores stale year/request responses and exposes retry failure', async () => {
 const stale = harness();
 stale.state.request = 2;
 await stale.controller.loadMaps(1);
 assert.equal(stale.calls.refreshed, 0, 'stale response does not refresh the current annual view');
 assert.deepEqual(stale.calls.pending, [true], 'stale response leaves pending state to the newer request');

 const failed = harness({
  loadChina: async () => {
   throw new Error('offline');
  },
 });
 await failed.controller.loadMaps(1);
 assert.equal(failed.retry.hidden, false);
 assert.match(failed.calls.statuses.at(-1)[0], /地图加载失败/);
 assert.equal(failed.calls.pending.at(-1), false);
 assert.equal(failed.calls.refreshed, 1);
});

test('annual world layer loads on demand and partial mounting replaces or appends footprint', async () => {
 const { controller, state, calls, existing, body } = harness();
 let ready = 0;
 controller.ensureWorld(() => ready++);
 await Promise.resolve();
 await Promise.resolve();
 assert.equal(calls.worldLoads, 1);
 assert.equal(ready, 0, 'world completion only refreshes maps that are already ready');
 state.view.mapsReady = true;
 controller.ensureWorld(() => ready++);
 assert.equal(calls.worldLoads, 1, 'cached world layer is reused');

 assert.equal(controller.mountFootprint('<section>summary</section><div id="annual-footprint">new</div>'), true);
 assert.match(existing.outerHTML, /id="annual-footprint"/);
 existing.outerHTML = '';
 assert.equal(controller.mountFootprint('<section>summary</section>'), false);
 assert.deepEqual(body.inserted, []);
});

test('annual map observer replaces the previous ResizeObserver and disconnects on close', () => {
 const original = globalThis.ResizeObserver;
 const created = [];
 globalThis.ResizeObserver = class {
  constructor(callback) {
   this.callback = callback;
   this.disconnected = 0;
   this.targets = [];
   created.push(this);
  }
  observe(target) {
   this.targets.push(target);
  }
  disconnect() {
   this.disconnected++;
  }
 };
 try {
  const { controller } = harness();
  const first = {};
  const second = {};
  controller.observe(first, () => {});
  assert.deepEqual(created[0].targets, [first]);
  controller.observe(second, () => {});
  assert.equal(created[0].disconnected, 1, 're-observing disconnects the previous observer');
  assert.deepEqual(created[1].targets, [second]);
  controller.disconnect();
  assert.equal(created[1].disconnected, 1);
  assert.equal(controller.observe(null, () => {}), null);
 } finally {
  if (original === undefined) delete globalThis.ResizeObserver;
  else globalThis.ResizeObserver = original;
 }
});
