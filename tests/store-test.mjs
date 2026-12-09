import assert from 'node:assert/strict';

// In-memory localStorage stand-in (set BEFORE importing the module).
const mem = new Map();
globalThis.localStorage = {
 getItem: (k) => (mem.has(k) ? mem.get(k) : null),
 setItem: (k, v) => mem.set(k, String(v)),
 removeItem: (k) => mem.delete(k),
};
const { store, STORAGE_KEYS, runMigrations, STORE_SCHEMA, STORE_SCHEMA_KEY } = await import('../ui/state.js');

// --- basic get/set/getJSON ---
store.set('a', '1');
assert.equal(store.get('a'), '1');
assert.equal(store.get('missing', 'd'), 'd');
store.setJSON('j', { x: 1 });
assert.deepEqual(store.getJSON('j'), { x: 1 });
mem.set('bad', '{not json');
assert.equal(store.getJSON('bad', 'fb'), 'fb');

// --- migration: legacy night -> nightPref, schema set, idempotent ---
mem.clear();
mem.set(STORAGE_KEYS.night, '1');
assert.equal(runMigrations(), true);
assert.equal(store.get(STORAGE_KEYS.nightPref), 'night');
assert.equal(Number(store.get(STORE_SCHEMA_KEY)), STORE_SCHEMA);
assert.equal(runMigrations(), false, 'second run is a no-op');

// --- migration drops malformed JSON prefs ---
mem.clear();
mem.set(STORAGE_KEYS.eventColumns, '{bad');
mem.set(STORE_SCHEMA_KEY, '0');
runMigrations();
assert.equal(store.get(STORAGE_KEYS.eventColumns), null, 'malformed JSON removed');

// --- localStorage throwing -> memory fallback ---
globalThis.localStorage = {
 getItem() {
  throw new Error('blocked');
 },
 setItem() {
  throw new Error('blocked');
 },
 removeItem() {
  throw new Error('blocked');
 },
};
store.set('m', 'v');
assert.equal(store.get('m'), 'v', 'memory fallback works when storage throws');

console.log(JSON.stringify({ store: 'passed', migration: 'passed', fallback: 'passed', testDataOnly: true }));
