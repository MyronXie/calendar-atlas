// Lazy pinyin matching. The heavy dictionary is loaded on demand via dynamic
// import so first paint and offline shell stay small. Text matching is limited
// to contiguous tokens plus explicit pinyin/initial sequences.
let ready = null,
 pinyinFn = null;
const cache = new Map();

export function ensureFuzzy() {
 ready ??= (async () => {
  const py = await import('../vendor/pinyin-pro.mjs');
  pinyinFn = py.pinyin || py.default?.pinyin || null;
  cache.clear();
 })().catch(() => {
  ready = null;
 });
 return ready;
}

export function isReady() {
 return Boolean(pinyinFn);
}

function pinyinKeys(text) {
 const raw = String(text || '');
 let full = '',
  initials = '';
 if (pinyinFn && /[\u4e00-\u9fff]/.test(raw)) {
  try {
   full = pinyinFn(raw, { toneType: 'none', type: 'array' }).join('');
   initials = pinyinFn(raw, { pattern: 'first', toneType: 'none', type: 'array' }).join('');
  } catch {}
 }
 return { full, initials };
}

function keyOf(text) {
 const raw = String(text || '');
 if (cache.has(raw)) return cache.get(raw);
 const key = pinyinKeys(raw);
 cache.set(raw, key);
 return key;
}

export function matchPinyin(value, query) {
 if (!/^[a-z]{2,}$/i.test(query)) return false;
 const q = String(query).toLowerCase();
 const { full, initials } = keyOf(value);
 return full.includes(q) || initials.includes(q);
}
export function matchText(value, query) {
 if (!value || !query) return false;
 const tokens = String(query).normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
 if (!tokens.length) return false;
 const base = String(value).normalize('NFKC').toLowerCase();
 return tokens.every((token) => base.includes(token) || matchPinyin(value, token));
}
