// Annual map lifecycle: boundary/world loading, stale-request guards, partial
// footprint mounting, retry wiring and the single ResizeObserver.
export function createAnnualMapController({
 $,
 isOverlayOpen,
 getOpenRequest,
 getAnnualView,
 getWorld,
 setRenderer,
 refreshAnnualData,
 loadChina,
 loadCityBoundaries,
 loadShanghaiLandmarks,
 loadWorld,
 loadRenderer,
 setStatus,
 setPending,
}) {
 let resizeObserver = null;

 async function loadMaps(request) {
  const overlay = $('annual-review');
  const retry = $('annual-map-retry');
  const current = () => overlay.open && request === getOpenRequest();
  retry.hidden = true;
  setPending(true);
  setStatus('正在加载地图边界…', true);
  const coreLoads = await Promise.allSettled([
   loadChina(),
   loadCityBoundaries(false),
   loadShanghaiLandmarks(),
   loadRenderer().then((renderer) => {
    setRenderer(renderer);
   }),
  ]);
  if (!current()) return;
  const failed = () => {
   setStatus('地图加载失败，仍可导出数据洞察；全国足迹与上海足迹暂不可用。联网后重试。');
   retry.hidden = false;
   setPending(false);
   if (!getAnnualView()?.mapsReady) refreshAnnualData();
   return;
  };
  if (coreLoads.some(({ status }) => status === 'rejected')) {
   failed();
   return;
  }
  if (getAnnualView()?.needsWorld && !getWorld()) {
   setStatus('正在加载地图边界…', true);
   try {
    await loadWorld(false);
   } catch {
    if (!current()) return;
    failed();
    return;
   }
   if (!current()) return;
  }
  setStatus('');
  if (!getAnnualView()?.mapsReady) refreshAnnualData();
  else getAnnualView()?.refreshMaps?.();
  setPending(false);
 }

 function bindRetry() {
  $('annual-map-retry').onclick = () => void loadMaps(getOpenRequest());
 }

 function ensureWorld(onReady) {
  if (getWorld()) return;
  void loadWorld(false)
   .then(() => {
    if (isOverlayOpen() && getAnnualView()?.mapsReady) onReady?.();
   })
   .catch(() => {});
 }

 function mountFootprint(html) {
  const marker = '<div id="annual-footprint"';
  const at = html.indexOf(marker);
  const mapHtml = at >= 0 ? html.slice(at) : '';
  if (!mapHtml) return false;
  const existing = $('annual-footprint');
  if (existing) existing.outerHTML = mapHtml;
  else $('annual-body').insertAdjacentHTML('beforeend', mapHtml);
  return true;
 }

 function observe(target, onResize) {
  disconnect();
  if (typeof ResizeObserver !== 'function' || !target) return null;
  resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(target);
  return resizeObserver;
 }

 function disconnect() {
  resizeObserver?.disconnect();
  resizeObserver = null;
 }

 return { loadMaps, bindRetry, ensureWorld, mountFootprint, observe, disconnect };
}
