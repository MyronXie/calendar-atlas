import assert from 'node:assert/strict';
import { createMapResources } from '../ui/map-resources.js';

const originalFetch = globalThis.fetch;
const deferred = () => {
 let resolve, reject;
 const promise = new Promise((res, rej) => {
  resolve = res;
  reject = rej;
 });
 return { promise, resolve, reject };
};
const jsonResponse = (data, ok = true) => ({ ok, headers: { get: () => null }, json: async () => data });
const nonTopology = (label) => ({ features: [{ properties: { name: label } }] });

function makeResources({ fetchImpl, progressTarget = null } = {}) {
 const runtime = { china: null, world: null, cityBoundaries: null, cities: [] };
 const calls = { gaz: 0, domestic: 0, cleared: 0 };
 const target = progressTarget || { textContent: '' };
 const resources = createMapResources({
  runtime,
  getProgressTarget: () => target,
  setupGaz: () => {
   calls.gaz++;
  },
  setupDomesticGaz: () => {
   calls.domestic++;
  },
  clearGeoCache: () => {
   calls.cleared++;
  },
 });
 globalThis.fetch = fetchImpl;
 return { runtime, calls, resources, target };
}

try {
 // Lazy China load: no request until called, concurrent calls share one request.
 {
  const gate = deferred();
  let requests = 0;
  const { runtime, calls, resources } = makeResources({
   fetchImpl: () => {
    requests++;
    return gate.promise;
   },
  });
  assert.equal(requests, 0, 'map resources stay lazy until requested');
  const first = resources.loadChina();
  const second = resources.loadChina();
  assert.equal(requests, 1, 'in-flight China loads are reused');
  assert.equal(first, second);
  const data = nonTopology('中国');
  gate.resolve(jsonResponse(data));
  assert.equal(await first, data);
  assert.equal(runtime.china, data);
  assert.equal(calls.domestic, 1);
  assert.equal(await resources.loadChina(), runtime.china, 'cached China load returns without refetching');
  assert.equal(requests, 1);
 }

 // China failure clears the in-flight request so the next call can retry.
 {
  let requests = 0;
  const { runtime, calls, resources } = makeResources({
   fetchImpl: async () => {
    requests++;
    if (requests === 1) throw Error('synthetic china failure');
    return jsonResponse(nonTopology('中国'));
   },
  });
  await assert.rejects(resources.loadChina(), /synthetic china failure/);
  assert.equal(runtime.china, null);
  assert.equal(calls.domestic, 0);
  const retried = await resources.loadChina();
  assert.equal(requests, 2, 'failed China load is retried');
  assert.equal(retried.features[0].properties.name, '中国');
  assert.equal(calls.domestic, 1);
 }

 // World load reuses in-flight work, reports progress, clears cache and retries failures.
 {
  const gate = deferred();
  let requests = 0;
  const { runtime, calls, resources, target } = makeResources({
   fetchImpl: () => {
    requests++;
    return requests === 1 ? Promise.reject(Error('synthetic world failure')) : gate.promise;
   },
  });
  await assert.rejects(resources.loadWorld(false), /synthetic world failure/);
  assert.equal(runtime.world, null);
  const first = resources.loadWorld(true);
  void resources.loadWorld(true);
  assert.equal(requests, 2);
  const data = nonTopology('世界');
  gate.resolve(jsonResponse(data));
  await first;
  assert.equal(runtime.world, data);
  assert.equal(calls.gaz, 1);
  assert.equal(calls.cleared, 1);
  assert.equal(target.textContent, '', 'progress target is cleared after JSON fallback');
  await resources.loadWorld(false);
  assert.equal(requests, 2, 'loaded world returns without refetching');
 }

 // City boundaries take priority over the lightweight city index in both orders.
 {
  const boundaryGate = deferred();
  const indexGate = deferred();
  const { runtime, calls, resources } = makeResources({
   fetchImpl: (url) => (url === 'data/city-index.json' ? indexGate.promise : boundaryGate.promise),
  });
  const index = resources.loadCityIndex();
  const boundaries = resources.loadCityBoundaries(false);
  assert.equal(resources.loadCityIndex(), index, 'in-flight city index is reused');
  void resources.loadCityBoundaries(false);
  await Promise.resolve();
  assert.equal(calls.domestic, 0, 'in-flight city boundary duplicates wait for the shared request');
  boundaryGate.resolve(jsonResponse({ features: [{ properties: { name: 'BoundaryCity' } }] }));
  await boundaries;
  assert.equal(runtime.cityBoundaries.features[0].properties.name, 'BoundaryCity');
  assert.equal(resources.getCityIndex()[0].name, 'BoundaryCity');
  assert.equal(calls.domestic, 1);
  indexGate.resolve(jsonResponse([{ name: 'IndexCity' }]));
  await index;
  assert.equal(resources.getCityIndex()[0].name, 'BoundaryCity', 'city index cannot overwrite loaded boundaries');
  assert.equal(calls.domestic, 1);
  assert.equal(await resources.loadCityIndex(), undefined, 'loaded city index resolves without refetching');
 }
 {
  const { runtime, calls, resources } = makeResources({
   fetchImpl: async (url) =>
    jsonResponse(url === 'data/city-index.json' ? [{ name: 'IndexCity' }] : { features: [{ properties: { name: 'BoundaryCity' } }] }),
  });
  await resources.loadCityIndex();
  assert.equal(resources.getCityIndex()[0].name, 'IndexCity');
  assert.equal(calls.domestic, 1);
  await resources.loadCityBoundaries(false);
  assert.equal(resources.getCityIndex()[0].name, 'BoundaryCity');
  assert.equal(runtime.cityBoundaries.features[0].properties.name, 'BoundaryCity');
  assert.equal(calls.domestic, 2);
 }

 // City boundary failure clears the request and retries; bad statuses keep old messages.
 {
  let requests = 0;
  const { resources } = makeResources({
   fetchImpl: async () => {
    requests++;
    return requests === 1
     ? { ok: false, headers: { get: () => null }, json: async () => ({}) }
     : jsonResponse({ features: [{ properties: { name: 'RetriedCity' } }] });
   },
  });
  await assert.rejects(resources.loadCityBoundaries(false), /城市边界读取失败/);
  await resources.loadCityBoundaries(false);
  assert.equal(requests, 2, 'failed city boundaries retry on the next call');
  assert.equal(resources.getCityIndex()[0].name, 'RetriedCity');
}

 // Shanghai landmarks reuse one in-flight request, clear on failure and expose the getter.
 {
  const gate = deferred();
  let requests = 0;
  const { resources } = makeResources({
   fetchImpl: () => {
    requests++;
    if (requests === 1) return Promise.resolve(jsonResponse(null, false));
    return gate.promise;
   },
  });
  await assert.rejects(resources.loadShanghaiLandmarks(), /上海地图数据读取失败/);
  const first = resources.loadShanghaiLandmarks();
  void resources.loadShanghaiLandmarks();
  assert.equal(requests, 2);
  const landmarks = { metro: [], stations: [], features: [] };
  gate.resolve(jsonResponse(landmarks));
  await first;
  assert.equal(resources.getShanghaiLandmarks(), landmarks);
  await resources.loadShanghaiLandmarks();
  assert.equal(requests, 2, 'loaded Shanghai landmarks return without refetching');
 }

 // decodeTopo returns non-topology data unchanged and decodes a valid empty topology via fallback.
 {
  const { resources } = makeResources({ fetchImpl: originalFetch });
  const plain = { features: [] };
  assert.equal(await resources.decodeTopo(plain, 'china'), plain);
  const decoded = await resources.decodeTopo(
   { type: 'Topology', objects: { china: { type: 'GeometryCollection', geometries: [] } }, arcs: [] },
   'china',
  );
  assert.deepEqual(decoded, { type: 'FeatureCollection', features: [] });
 }
} finally {
 globalThis.fetch = originalFetch;
}

console.log('map resources loading ok');
