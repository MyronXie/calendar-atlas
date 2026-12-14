// Lazy fuzzy / pinyin matching. The heavy dictionaries are loaded on demand via
// dynamic import so first paint and offline shell stay small.
let ready = null,
 pinyinFn = null,
 FuseCtor = null;
const cache = new Map();

export function ensureFuzzy() {
 ready ??= (async () => {
  const [py, fu] = await Promise.all([import('../vendor/pinyin-pro.mjs'), import('../vendor/fuse.mjs')]);
  pinyinFn = py.pinyin || py.default?.pinyin || null;
  FuseCtor = fu.default || fu.Fuse || null;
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
 const base = raw.toLowerCase();
 const { full, initials } = pinyinKeys(raw);
 const candidates = [base, full, initials].filter(Boolean);
 const key = { base, full, initials, fuse: null };
 if (FuseCtor && candidates.length)
  key.fuse = new FuseCtor(candidates, { threshold: 0.34, ignoreLocation: true, minMatchCharLength: 2 });
 cache.set(raw, key);
 return key;
}

export function matchPinyin(value, query) {
 if (!/^[a-z]{2,}$/i.test(query)) return false;
 const { full, initials } = keyOf(value);
 return full.includes(query) || initials.includes(query);
}
export function matchText(value, query) {
 if (!value || !query) return false;
 const q = String(query).trim().toLowerCase();
 if (q.length < 2) return false;
 const vk = keyOf(value),
  qk = keyOf(q);
 if (vk.base.includes(q)) return true;
 for (const p of [qk.base, qk.full, qk.initials]) {
  if (
   p &&
   (vk.full.includes(p) || vk.initials.includes(p) || vk.full.startsWith(p) || vk.initials.startsWith(p))
  )
   return true;
 }
 if (vk.fuse) {
  try {
   return vk.fuse.search(q).length > 0;
  } catch {
   return false;
  }
 }
 return false;
}
