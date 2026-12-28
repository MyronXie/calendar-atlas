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
 savedViews: 'atlas-saved-views-v1',
 eventColumns: 'atlas-event-columns',
 rankHidden: 'atlas-rank-hidden-v1',
 reviewMapOptions: 'atlas-review-map-options',
 shanghaiLayers: 'atlas-shanghai-layers',
 placeAggregate: 'atlas-place-aggregate',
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
    return true;
   }
  } catch {}
  if (key !== STORAGE_KEYS.savedViews && !key.startsWith(STORAGE_KEYS.metroExpensePrefix))
   memory.set(key, text);
  return false;
 },
 remove(key) {
  try {
   const ls = area();
   if (ls) {
    ls.removeItem(key);
    memory.delete(key);
    return true;
   }
  } catch {}
  if (!key.startsWith(STORAGE_KEYS.metroExpensePrefix)) memory.delete(key);
  return false;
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
  return store.set(key, JSON.stringify(value));
 },
};
export const STORE_SCHEMA_KEY = 'atlas-store-schema';
export const STORE_SCHEMA = 2;
const JSON_PREF_KEYS = [
 STORAGE_KEYS.reviewMapOptions,
 STORAGE_KEYS.shanghaiLayers,
 STORAGE_KEYS.rankHidden,
 STORAGE_KEYS.countOptions,
 STORAGE_KEYS.eventColumns,
];
// One-time, idempotent migrations. Runs before the app reads any preferences.
export function runMigrations() {
 const current = Number(store.get(STORE_SCHEMA_KEY) || 0);
 if (current >= STORE_SCHEMA) return false;
 if (current < 2) {
  // Derive night preference from the legacy boolean key when the newer key is absent.
  if (store.get(STORAGE_KEYS.nightPref) == null) {
   const legacy = store.get(STORAGE_KEYS.night);
   if (legacy === '1') store.set(STORAGE_KEYS.nightPref, 'night');
   else if (legacy === '0') store.set(STORAGE_KEYS.nightPref, 'day');
  }
  // Drop malformed JSON preferences so they rehydrate from defaults instead of throwing.
  for (const key of JSON_PREF_KEYS) {
   const raw = store.get(key);
   if (raw == null) continue;
   try {
    JSON.parse(raw);
   } catch {
    store.remove(key);
   }
  }
 }
 store.set(STORE_SCHEMA_KEY, String(STORE_SCHEMA));
 return true;
}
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
 aggregate: true,
};
export const collapsedSections = { map: true, timeline: true, eventlist: false };
export const rankHidden = { places: [], partners: [], groups: [], activities: [], areas: [] };
