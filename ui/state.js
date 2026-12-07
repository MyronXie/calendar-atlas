// Centralised persistence for atlas-* preference keys.
// All reads/writes go through this module so storage failures stay contained and
// keys are easy to audit/migrate. Falls back to in-memory when storage is blocked.
const memory = new Map();
export const STORAGE_KEYS = {
 theme: 'atlas-theme',
 night: 'atlas-night',
 nightPref: 'atlas-night-pref',
 provider: 'atlas-provider-v2',
 datum: 'atlas-datum-v2',
 countOptions: 'atlas-count-options',
 eventColumns: 'atlas-event-columns',
 eventSearch: 'atlas-event-search',
 rankHidden: 'atlas-rank-hidden-v1',
 reviewMapOptions: 'atlas-review-map-options',
 shanghaiLayers: 'atlas-shanghai-layers',
 uiFontSize: 'atlas-ui-font-size',
 tripProvider: 'atlas-trip-provider',
 heightPrefix: 'atlas-',
 metroExpensePrefix: 'atlas-metro-expense:',
};
function area() {
 try {
  return globalThis.localStorage || null;
 } catch {
  return null;
 }
}
export const store = {
 get(key, fallback = null) {
  try {
   const ls = area();
   if (ls) {
    const value = ls.getItem(key);
    return value == null ? fallback : value;
   }
  } catch {}
  return memory.has(key) ? memory.get(key) : fallback;
 },
 set(key, value) {
  const text = String(value);
  try {
   const ls = area();
   if (ls) {
    ls.setItem(key, text);
    memory.delete(key);
    return;
   }
  } catch {}
  memory.set(key, text);
 },
 remove(key) {
  try {
   const ls = area();
   if (ls) ls.removeItem(key);
  } catch {}
  memory.delete(key);
 },
 getJSON(key, fallback = null) {
  const raw = store.get(key, null);
  if (raw == null) return fallback;
  try {
   return JSON.parse(raw);
  } catch {
   return fallback;
  }
 },
 setJSON(key, value) {
  store.set(key, JSON.stringify(value));
 },
};
// Shared runtime option objects (mutated in place by the UI, hydrated from storage in app.js).
export const reviewMapOptions = {
 focusVisitedCities: false,
 includeSouthChinaSea: true,
 includeChongming: true,
 innerRing: false,
 aggregateShanghai: false,
};
export const placeLayerOptions = { heatmap: false, aggregate: true };
export const shanghaiLayerOptions = {
 boundaries: true,
 roads: true,
 metro: false,
 landmarks: false,
 aggregate: false,
};
export const collapsedSections = { map: true, timeline: true, eventlist: false };
export const rankHidden = { places: [], partners: [], groups: [], activities: [], areas: [] };
