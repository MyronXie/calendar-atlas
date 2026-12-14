// Both plugins use Leaflet's global. Defer execution, even when offline assets are cached.
const requests = new Map();
function loadScript(src, ready) {
 if (ready()) return Promise.resolve();
 if (requests.has(src)) return requests.get(src);
 const task = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = src;
  script.onload = () => (ready() ? resolve() : reject(new Error(src)));
  script.onerror = () => reject(new Error(src));
  document.head.append(script);
 }).catch((error) => {
  requests.delete(src);
  throw error;
 });
 requests.set(src, task);
 return task;
}
export async function ensureLeaflet(clusters = false) {
 await loadScript('vendor/leaflet.js', () => globalThis.L?.map);
 if (clusters) await loadScript('vendor/leaflet.markercluster.js', () => globalThis.L?.markerClusterGroup);
}
