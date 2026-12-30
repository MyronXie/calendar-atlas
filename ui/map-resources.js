// Shared lazy map-resource loaders for the main map and the annual overlay.
// Each request is reused while in flight, cleared on failure so retry works,
// and city boundaries take priority over the lightweight city index.
import { feature as topoFeature } from '../vendor/topojson-client.mjs';

export function createMapResources({
 runtime,
 getProgressTarget = () => null,
 setupGaz = () => {},
 setupDomesticGaz = () => {},
 clearGeoCache = () => {},
}) {
 let chinaRequest = null,
  worldRequest = null,
  cityBoundaryRequest = null,
  cityIndexRequest = null,
  shanghaiLandmarkRequest = null,
  cityIndex = [],
  shanghaiLandmarks = null;

 async function fetchJsonWithProgress(url, label, showProgress = true) {
  const response = await fetch(url);
  if (!response.ok) throw Error(label + '读取失败');
  const total = Number(response.headers?.get?.('Content-Length')) || 0;
  if (!showProgress) return response.json();
  const target = getProgressTarget();
  if (!response.body || typeof response.body.getReader !== 'function') {
   const data = await response.json();
   if (target) target.textContent = '';
   return data;
  }
  const reader = response.body.getReader(),
   chunks = [];
  let received = 0;
  while (true) {
   const { done, value } = await reader.read();
   if (done) break;
   chunks.push(value);
   received += value.length;
   if (target)
    target.textContent =
     '正在加载' +
     label +
     '… ' +
     (total
      ? Math.round((received / total) * 100) +
        '%（' +
        Math.round(received / 1024) +
        'KB / ' +
        Math.round(total / 1024) +
        'KB）'
      : '已加载 ' + Math.round(received / 1024) + 'KB');
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
   bytes.set(chunk, offset);
   offset += chunk.length;
  }
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (target) target.textContent = '';
  return data;
 }

 function decodeTopo(data, objectName) {
  if (data?.type !== 'Topology') return Promise.resolve(data);
  const fallback = () => topoFeature(data, data.objects[objectName]);
  if (typeof Worker !== 'function') return Promise.resolve(fallback());
  return new Promise((resolve) => {
   let worker;
   let settled = false;
   const done = (value) => {
    if (settled) return;
    settled = true;
    worker?.terminate();
    resolve(value);
   };
   try {
    worker = new Worker(new URL('./topo-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => (event.data?.ok ? done(event.data.result) : done(fallback()));
    worker.onerror = () => done(fallback());
    worker.postMessage({ data, object: objectName });
   } catch {
    done(fallback());
   }
  });
 }

 async function loadWorld(showProgress = true) {
  if (runtime.world) return;
  worldRequest ??= fetchJsonWithProgress('data/world.topo.json', '国家边界', showProgress)
   .then(async (data) => {
    runtime.world = await decodeTopo(data, 'world');
    setupGaz();
    clearGeoCache();
   })
   .finally(() => {
    worldRequest = null;
   });
  return worldRequest;
 }

 async function loadCityBoundaries(showProgress = true) {
  if (runtime.cityBoundaries) return;
  cityBoundaryRequest ??= fetchJsonWithProgress('data/city-boundaries.topo.json', '城市边界', showProgress)
   .then(async (data) => {
    const decoded = await decodeTopo(data, 'boundaries');
    runtime.cityBoundaries = decoded;
    cityIndex = decoded.features.map((f) => f.properties);
    setupDomesticGaz();
   })
   .finally(() => {
    cityBoundaryRequest = null;
   });
  await cityBoundaryRequest;
 }

 function loadCityIndex() {
  if (cityIndex.length) return Promise.resolve();
  cityIndexRequest ??= fetch('data/city-index.json')
   .then((response) => {
    if (!response.ok) throw Error('城市索引读取失败');
    return response.json();
   })
   .then((data) => {
    if (runtime.cityBoundaries) return;
    cityIndex = data;
    setupDomesticGaz();
   })
   .finally(() => {
    cityIndexRequest = null;
   });
  return cityIndexRequest;
 }

 function loadChina() {
  if (runtime.china) return Promise.resolve(runtime.china);
  chinaRequest ??= fetch('data/china.topo.json')
   .then((response) => {
    if (!response.ok) throw Error('全国底图读取失败');
    return response.json();
   })
   .then(async (data) => {
    runtime.china = await decodeTopo(data, 'china');
    setupDomesticGaz();
    return data;
   })
   .finally(() => {
    chinaRequest = null;
   });
  return chinaRequest;
 }

 async function loadShanghaiLandmarks() {
  if (shanghaiLandmarks) return;
  shanghaiLandmarkRequest ??= fetch('data/shanghai-landmarks.json')
   .then(async (response) => {
    if (!response.ok) throw Error('上海地图数据读取失败');
    shanghaiLandmarks = await response.json();
   })
   .finally(() => {
    shanghaiLandmarkRequest = null;
   });
  await shanghaiLandmarkRequest;
 }

 return {
  loadChina,
  loadCityIndex,
  loadCityBoundaries,
  loadWorld,
  loadShanghaiLandmarks,
  fetchJsonWithProgress,
  decodeTopo,
  getCityIndex: () => cityIndex,
  getShanghaiLandmarks: () => shanghaiLandmarks,
 };
}
