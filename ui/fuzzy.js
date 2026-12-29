// Lazy pinyin matching. The heavy dictionary is loaded on demand via dynamic
// import so first paint and offline shell stay small. Text matching is limited
// to contiguous tokens plus explicit pinyin/initial sequences.
let ready = null,
 pinyinFn = null;
const keyMemo = new Map(),
 textMemo = new Map(),
 queryMemo = new Map();
const bounded = (memo, limit, key, create) => {
 const hit = memo.get(key);
 if (hit !== undefined) return hit;
 const value = create();
 if (memo.size >= limit && !memo.has(key)) memo.clear();
 memo.set(key, value);
 return value;
};

export function ensureFuzzy() {
 ready ??= (async () => {
  const py = await import('../vendor/pinyin-pro.mjs');
  pinyinFn = py.pinyin || py.default?.pinyin || null;
  keyMemo.clear();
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
 return bounded(keyMemo, 20000, raw, () => pinyinKeys(raw));
}

export function matchPinyin(value, query) {
 if (!/^[a-z]{2,}$/i.test(query)) return false;
 const q = String(query).toLowerCase();
 const { full, initials } = keyOf(value);
 return full.includes(q) || initials.includes(q);
}
export function matchText(value, query) {
 if (!value || !query) return false;
 const q = String(query);
 const tokens = bounded(queryMemo, 5000, q, () =>
  q.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean),
 );
 if (!tokens.length) return false;
 const raw = String(value);
 const info = bounded(textMemo, 50000, raw, () => ({
  base: raw.normalize('NFKC').toLowerCase(),
  han: /[\u4e00-\u9fff]/.test(raw),
 }));
 return tokens.every((token) => info.base.includes(token) || (info.han && matchPinyin(raw, token)));
}
