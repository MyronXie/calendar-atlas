// 统一的名称规范化。不同场景对“同名”的宽严不同，集中在这里，避免各处各写一套。
//   search  —— 展示与搜索：保留空格，仅统一大小写与全半角。
//   compact —— 地点身份比较：去空白，用于 place.csv 去重、地点索引。
//   loose   —— 模糊匹配：连标点/符号一起去掉，用于地图候选名比对（照片/核验）。
const base = (s) => String(s ?? '').normalize('NFKC');
const cacheLimit = 50000;
function memoized(fn, limit) {
 const cache = new Map();
 return (s) => {
  const key = String(s ?? '');
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const value = fn(key);
  if (cache.size >= limit && !cache.has(key)) cache.clear();
  cache.set(key, value);
  return value;
 };
}
const searchMemo = memoized((s) => base(s).trim().toLowerCase(), cacheLimit);
const compactMemo = memoized(
 (s) => base(s).toLowerCase().replace(/\s+/g, '').trim(),
 Math.min(cacheLimit, 20000),
);
const looseMemo = memoized(
 (s) =>
  base(s)
   .toLowerCase()
   .replace(/[\p{P}\p{S}\s]/gu, ''),
 Math.min(cacheLimit, 10000),
);
export const search = searchMemo;
export const compact = compactMemo;
export const loose = looseMemo;
export const normalizePlace = compact;
